import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RoomEvent, Track } from "livekit-client";
import { VideoTrack, useRoomContext, useTracks } from "@livekit/components-react";
import { MedVRViewer } from "../medvr/core/viewer";
import { LecturerSync, StudentSync } from "../medvr/core/sync";
import { liveKitTransport, fromLecturerOnly, participantRole } from "../medvr/core/transports/livekit";
import { ATLAS_SYSTEMS, ATLAS_SYSTEM_LABELS, LAYER_KEYS, LAYER_LABELS, defaultLayers, playValues } from "../medvr/core/types";
import { answerAtlas, factFor, factRegion, musclesOf } from "../medvr/core/atlasQuery";
import { detailFor } from "../medvr/core/atlasDetails";
import { LESIONS } from "../medvr/core/atlasLesions";
import { MUSCLE_FACTS } from "../medvr/core/atlasFacts";
import { MUSCLE_MOTIONS } from "../medvr/core/atlasMotion";
import { checkNote, reportTap } from "../lib/noteCheckApi.js";
import { STATUS_LABELS, effectiveStatus, matchConcept, matchedPhrases, matchPattern, noteParts, presetValues, validatePack, weakMatch } from "../medvr/core/conceptPack";
import { SuggestionGate, describePack, suggestFromSpeech, suggestionFromIntent } from "../medvr/core/voice";
import { interpretSpeech, startServiceVoice } from "./medvrVoiceService.js";
import { getStudyLiveCode } from "../lib/studyVoice.js";
import { DocumentPicker, DocumentView, nameVariants, sentenceSpans, STUDY_ID } from "./MedVRDocument.jsx";
import * as studyNotes from "../lib/studyNotes.js";
import SplitHandle, { clampSplit } from "./SplitHandle.jsx";
import { LecturerQuiz, StudentQuiz } from "./MedVRQuiz.jsx";
import PlayPanel, { TierPill } from "./MedVRPlay.jsx";
import { strokeShoulderPack } from "../medvr/packs/strokeShoulderPack";
import { anatomyAtlasPack } from "../medvr/packs/anatomyAtlasPack";
import { demoRegistry } from "../medvr/packs/procedural";
import { kinesiologyPack, kineRegistry } from "../medvr/packs/kinesiologyPack";
import { BUILD, builtLabel } from "../lib/appVersion";

// Ossevia 3D lab inside a live lecture (loaded only when opened, so it costs nothing until used).
// Layout: the 3D model fills the lecture area; a side column holds the lecturer's camera (small), the
// caption, the colour key and the evidence; the controls sit in one toolbar under the model. Arrow labels
// are placed in the margins of the model view, never on muscle or bone.
// Side by side: the lecturer's slides (shared screen) or whiteboard on the left, the 3D lab on the right,
// for everyone (students on narrow phones get the slides above the model). The lecturer's own whiteboard
// is moved into the left half by LectureMeet so it can still be drawn on.
// The lecturer drives the view; students follow it, or explore on their own and rejoin.
// Only small view messages travel over LiveKit (topic "medvr"); the 3D content is built on each device.
// Students accept Ossevia messages only from the lecturer (role set by the server in the LiveKit token).

// All packs are shown together: their concepts in one list, their sources and credits merged.
// The shelves are listed by group (the words before " · "), in this order; within a group, in the order the concepts come.
const SHELF_GROUPS = ["Anatomy", "Dissection", "Physiology", "Biomechanics", "Kinesiology", "Neurology", "Cardiorespiratory", "Electrophysical agents", "Clinical rehabilitation"];
function shelvesInOrder(concepts) {
  const themes = [...new Set(concepts.map((c) => c.theme))]; // a shelf with only linked concepts (alsoOn) is not listed
  const rank = (t) => { const g = String(t || "").split(" · ")[0]; const i = SHELF_GROUPS.findIndex((x) => g === x || g.startsWith(x + " ")); return i < 0 ? SHELF_GROUPS.length : i; };
  return themes.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([t]) => t);
}
const PACKS = [strokeShoulderPack, anatomyAtlasPack, kinesiologyPack];
/** Stage 63a: a part's chip label, e.g. "Crutch gaits: Four-point". */
function partLabel(part) {
  const c = part.concept;
  const opts = Object.entries(presetValues(c, part.text) || {})
    .map(([k, v]) => {
      const ctl = (c.play?.controls || []).find((x) => x.id === k && x.kind === "choice");
      return ctl?.options?.find((o) => o.value === v)?.label;
    })
    .filter(Boolean);
  return opts.length ? `${c.title}: ${opts.join(", ")}` : c.title;
}

const PACK = {
  ...strokeShoulderPack,
  id: "medvr-lab",
  title: "Ossevia",
  concepts: PACKS.flatMap((p) => p.concepts),
  sources: PACKS.flatMap((p) => p.sources).filter((src, i, all) => all.findIndex((x) => x.id === src.id) === i),
  credits: [...new Map(PACKS.flatMap((p) => p.credits || []).map((c) => [c.text, c])).values()], // each source once
};
const PACK_ISSUES = PACKS.flatMap((p) => validatePack(p));
const PACK_FOR_INTERPRETER = describePack(PACK);
const CONTROL_BAR = 76; // keep LiveKit's microphone / leave bar usable below the lab

const chip = (on, off) => ({
  border: "1px solid var(--border)",
  borderRadius: 999,
  padding: "5px 12px",
  fontSize: 13,
  fontWeight: 500,
  cursor: off ? "not-allowed" : "pointer",
  opacity: off ? 0.45 : 1,
  background: on ? "var(--verify)" : "var(--paper)",
  color: on ? "#fff" : "var(--ink)",
  whiteSpace: "nowrap",
});
const sectionLabel = { fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--ink-soft)" };
// Header buttons are a little smaller, so the header stays on one line beside the slides.
const hb = { fontSize: 13, padding: "5px 11px", whiteSpace: "nowrap" };
const zoomBtn = {
  width: 34,
  height: 34,
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.25)",
  background: "rgba(10,22,24,0.72)",
  color: "#fff",
  fontSize: 18,
  lineHeight: "30px",
  cursor: "pointer",
  padding: 0,
};
const statusPill = {
  display: "inline-block",
  fontSize: 12,
  fontWeight: 600,
  padding: "2px 10px",
  borderRadius: 999,
  background: "var(--signal-soft)",
  color: "var(--ink)",
  whiteSpace: "nowrap",
};

// Speech to text on the lecturer's microphone only. First choice: Varsitor's speech service (better with
// medical terms; the pack's terms are sent as vocabulary hints). If it is not set up or keeps failing, the
// browser's own recognition (Chrome, Edge) is used instead. Both are restarted until voice is switched off.
function startBrowserVoice(onPhrase, onBlocked) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let stopped = false;
  const rec = new SR();
  rec.continuous = true;
  rec.interimResults = false;
  rec.lang = navigator.language && navigator.language.startsWith("en") ? navigator.language : "en-GB";
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onPhrase(e.results[i][0].transcript);
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      stopped = true;
      onBlocked();
    }
  };
  rec.onend = () => {
    if (stopped) return;
    try {
      rec.start();
    } catch {
      /* already restarting */
    }
  };
  try {
    rec.start();
  } catch {
    return null;
  }
  return () => {
    stopped = true;
    rec.onend = null;
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
  };
}

function useVoice(enabled, onPhrase, lectureId, terms) {
  const [status, setStatus] = useState("off"); // off | connecting | service | browser | unsupported | blocked
  const [why, setWhy] = useState(""); // why Varsitor's speech service could not be used (shown to the lecturer)
  const onPhraseRef = useRef(onPhrase);
  onPhraseRef.current = onPhrase;
  useEffect(() => {
    if (!enabled) {
      setStatus("off");
      return undefined;
    }
    let cancelled = false;
    let stop = null;
    let failures = 0;
    const phrase = (t) => onPhraseRef.current(t);
    const goBrowser = () => {
      if (cancelled) return;
      stop = startBrowserVoice(phrase, () => setStatus("blocked"));
      setStatus(stop ? "browser" : "unsupported");
    };
    const goService = () => {
      if (cancelled) return;
      if (!lectureId || failures >= 3) return goBrowser();
      setStatus("connecting");
      startServiceVoice({
        lectureId,
        terms,
        onPhrase: phrase,
        onEnded: () => {
          // Sessions end after a while: reconnect quietly while voice is on.
          failures += 1;
          if (!cancelled) setTimeout(goService, 1000);
        },
      })
        .then((s) => {
          if (cancelled) return s();
          failures = 0;
          stop = s;
          setStatus("service");
        })
        .catch((e) => {
          failures = 3; // not set up, refused or no microphone: use the browser for the rest of this lecture
          setWhy(e?.message || "");
          goBrowser();
        });
    };
    goService();
    return () => {
      cancelled = true;
      if (stop) stop();
    };
  }, [enabled, lectureId, terms]);
  return { status, why };
}

// Words the speech service should expect (vocabulary hints): every concept's trigger phrases.
// Hard-to-hear neuroanatomy words go first, so they are always among the hints.
const NEURO_TERMS = ["thalamus", "hypothalamus", "putamen", "caudate nucleus", "globus pallidus", "lentiform nucleus", "amygdala", "hippocampus", "corpus callosum", "internal capsule", "cerebellum", "pons", "medulla oblongata", "midbrain", "insula", "precentral gyrus", "postcentral gyrus", "cingulate gyrus", "fornix", "circle of Willis", "Broca's area", "Wernicke's area", "pituitary", "pineal gland", "substantia nigra", "olfactory", "oculomotor", "trochlear", "trigeminal", "abducens", "vestibulocochlear", "glossopharyngeal", "vagus", "hypoglossal", "brachial plexus", "lumbosacral plexus"];
const VOICE_TERMS = [
  ...new Set([
    ...NEURO_TERMS,
    ...PACK.concepts.flatMap((c) => c.triggers),
    ...MUSCLE_FACTS.map((f) => f.label.split(/ \(|,| and /)[0]),
    ...MUSCLE_FACTS.flatMap((f) => f.nerves),
  ]),
];

// ---- Anatomy atlas helpers ----
const ATLAS_INDEX = new Map(); // "base/region" -> Promise<index>
function loadAtlasIndex(atlas) {
  const key = `${atlas.base}/${atlas.region}`;
  if (!ATLAS_INDEX.has(key)) {
    ATLAS_INDEX.set(
      key,
      fetch(`${key}/index.json`)
        .then((r) => r.json())
        .catch(() => {
          ATLAS_INDEX.delete(key);
          return null;
        })
    );
  }
  return ATLAS_INDEX.get(key);
}
const ATLAS_CONCEPTS = PACK.concepts.filter((c) => c.atlas);
// Outside the atlas, only clear anatomy questions ("nerve to deltoid") open it, so stroke teaching is not interrupted.
const ATLAS_QUESTION = /\b(nerve|nerves|innervat\w*|artery|arteries|blood supply|vein|veins|origin|insertion|attach\w*|course of)\b/i;
// "Show the action of biceps", "play deltoid", "how does supraspinatus move": play the muscle's movement.
const ACTION_WORDS = /\b(actions?|movements?|moves?|moving|play|contracts?|contraction|what does .* do|function)\b/i;
// Muscle names as said ("biceps", "deltoid", "tibialis anterior"), so "play biceps" reaches the atlas from any view.
const MUSCLE_WORDS = new RegExp(
  "\\b(" +
    [...new Set(MUSCLE_FACTS.map((f) => f.label.toLowerCase().split(/ \(|,| and /)[0].split(" ")[0]))]
      .filter((w) => w.length > 4)
      .join("|") +
    ")",
  "i"
);
// While a muscle's movement plays, the camera frames the moving joint in a three-quarter view from the outer
// side, where flexion-extension and abduction-adduction both show.
const MOTION_FRAME = {
  shoulder: ["Scapula", "Humerus", "Radius", "Ulna"],
  elbow: ["Humerus", "Radius", "Ulna", "Third metacarpal bone"],
  forearm: ["Humerus", "Radius", "Ulna", "Third metacarpal bone"],
  wrist: ["Radius", "Ulna", "Lunate bone", "Third metacarpal bone", "Proximal phalanx of third finger of hand"],
  hip: ["Hip bone", "Femur", "Tibia"],
  knee: ["Femur", "Tibia", "Fibula", "Talus"],
  ankle: ["Tibia", "Fibula", "Talus", "Calcaneus", "First metatarsal bone"],
  scapula: ["Scapula", "Clavicle", "Humerus"],
  jaw: ["Mandible", "Zygomatic bone (right)"],
  neck: ["Occipital bone", "Vertebra C7", "Mandible", "Frontal bone"],
  eye: ["Sclera (right)", "Sclera (left)"],
  hyoid: ["Hyoid bone", "Thyroid cartilage", "Mandible"],
  face: ["Frontal bone", "Mandible", "Maxilla (right)", "Maxilla (left)"],
  breathe: ["Manubrium of sternum", "Xiphoid process", "Diaphragm", "First rib (right)", "Tenth rib (left)"],
  abdomen: ["Vertebra L1", "Vertebra L5", "Hip bone (right)", "Hip bone (left)", "Twelfth rib (right)", "Twelfth rib (left)"],
  pelvis: ["Hip bone (right)", "Hip bone (left)", "Sacrum", "Coccyx"],
  hand: ["Lunate bone", "First metacarpal bone", "Fifth metacarpal bone", "Distal phalanx of third finger of hand", "Distal phalanx of first finger of hand"],
  foot: ["Talus", "First metatarsal bone", "Fifth metatarsal bone", "Distal phalanx of first finger of foot", "Distal phalanx of fifth finger of foot"],
};
const frameKey = (dof) => (dof === "contract" ? "face" : /^(fingers|thumb|f\d)\./.test(dof) ? "hand" : /^toe/.test(dof) ? "foot" : dof.split(".")[0]);
// Joints named in a note, and which movements belong to them (for "the joint and the muscles that move it").
const NOTE_JOINTS = [
  { say: /\b(glenohumeral|shoulder) joint\b/i, name: "glenohumeral joint", label: "Shoulder joint", dofs: /^shoulder\./, region: "upper-limb" },
  { say: /\belbow( joint)?\b/i, name: "elbow joint", label: "Elbow joint", dofs: /^(elbow|forearm)\./, region: "upper-limb" },
  { say: /\b(wrist|radiocarpal)( joint)?\b/i, name: "wrist joint", label: "Wrist joint", dofs: /^wrist\./, region: "upper-limb" },
  { say: /\bhip( joint)?\b/i, name: "hip joint", label: "Hip joint", dofs: /^hip\./, region: "lower-limb" },
  { say: /\bknee( joint)?\b/i, name: "knee joint", label: "Knee joint", dofs: /^knee\./, region: "lower-limb" },
  { say: /\b(ankle|talocrural)( joint)?\b/i, name: "ankle joint", label: "Ankle joint", dofs: /^ankle\./, region: "lower-limb" },
];
/** The muscles that move a joint, grouped by movement: { "abduction": ["Deltoid", "Supraspinatus"], ... }. */
function jointMovers(dofs) {
  const by = new Map();
  for (const f of MUSCLE_FACTS) {
    for (const m of MUSCLE_MOTIONS[f.id]?.motions || []) {
      if (!Object.keys(m.to).some((k) => dofs.test(k))) continue;
      const move = m.label.replace(/\s*\(.*$/, "").replace(/ of the (shoulder|hip|ankle|wrist|forearm|foot)$/, "").replace(/^(shoulder|hip|knee|elbow|wrist) /, "");
      const name = f.label.replace(/\s*\(.*$/, "");
      if (!by.has(move)) by.set(move, []);
      if (!by.get(move).some((x) => x.id === f.id)) by.get(move).push({ id: f.id, name });
    }
  }
  return by;
}

const motionOf = (factId) => (factId && MUSCLE_MOTIONS[factId]?.motions.length ? factId : undefined);

// Joint and bony-landmark words also bring the atlas: "the glenohumeral joint is a ball and socket joint".
const LANDMARK_WORDS = /\b(asis|psis|aiis|piis|landmarks?|trochanters?|tuberosity|tubercle|epicondyles?|condyle|malleol\w*|iliac (crest|spine)|ischial|acromion|olecranon|coracoid|styloid|linea aspera|sternal angle|jugular notch|xiphoid|mastoid|protuberance|spine of (the )?scapula|inferior angle|sustentaculum|promontory|sacral hiatus|pubic (tubercle|crest|symphysis))\b/i;
const JOINT_WORDS = /\b(joints?|ligaments?|capsule|labrum|glenoid|humeral head|head of (the )?humerus|meniscus|menisci|cruciate|acetabulum)\b/i;
// Brain and spinal words also open the atlas from a non-atlas view (unless a lesson view matches them better).
const NEURO_WORDS = /\b(brain|cerebr\w*|cortex|lobe|lobes|gyrus|gyri|sulcus|thalam\w*|hypothalamus|pituitary|hypophysis|pineal|capsule|ventricles?|cerebell\w*|brainstem|brain stem|midbrain|pons|medulla|hippocamp\w*|amygdal\w*|basal ganglia|basal nuclei|caudate|putamen|globus pallidus|corpus callosum|fornix|insula|circle of willis|cranial nerves?|cn \w+|broca\w*|wernicke\w*|limbic|spinal cord|plexus|vagus|trigeminal|optic|olfactory|substantia nigra|facial nerve|bells? palsy|skull|mandible|masseter|temporalis|mastication|sternocleidomastoid|carotid|jugular|larynx|tongue|tmj|heart|cardiac|atri\w*|ventric\w*|valves?|mitral|tricuspid|coronary|aort\w*|vena cava|lungs?|pulmonary|bronch\w*|trachea|pleura\w*|diaphragm|phrenic|intercostals?|ribs?|sternum|thora\w*|chest|azygos|oesophagus|esophagus|mediastinum|pericardi\w*|liver|hepat\w*|stomach|gastr\w*|intestin\w*|bowel|colon|duoden\w*|jejun\w*|ileum|caecum|cecum|appendix|pancrea\w*|spleen|splenic|kidneys?|renal|ureters?|suprarenal|adrenal|gallbladder|bil(e|iary)|portal|coeliac|celiac|mesenteric|abdom\w*|rectus abdominis|obliques?|transversus|psoas|iliacus|quadratus lumborum|lumbar plexus|inguinal|pelvis|pelvic|perine\w*|levator ani|coccygeus|puborectalis|bladder|urethra|rectum|anal|prostate|seminal|ductus deferens|vas deferens|penis|pudendal|sacral plexus|iliac|sacrum|coccyx|piriformis|obturator internus|uterus|uterine|womb|cervix|ovar\w*|fallopian|fundus|dermatomes?|sensory map|skin|cutaneous|numb\w*|myotomes?|radiculopath\w*|palsy|palsies|wrist drop|foot drop|finger drop|claw hand|ape hand|winged scapula|winging|benediction|carpal tunnel|tarsal tunnel|cubital tunnel|guyon\w*|erbs?|klumpkes?|meralgia|trendelenburg|nerve (injury|lesion|palsy)|root (level|lesion|exam\w*)|key (sensory|muscles?)|reflex(es)?|jerk|(test|examine) (c[2-8]|t1[0-2]|t[1-9]|l[1-5]|s[1-5])|trigeminal|bulbospongiosus|bulbocavernosus|ischiocavernosus|clitoris|vagina\w*|vulva|vestibul\w*|bartholin\w*)\b/i;

const ATLAS_COLOURS = [
  ["#dccfb3", "Bone"],
  ["#a8302b", "Muscle"],
  ["#9eb8cc", "Ligament"],
  ["#f2cf40", "Nerve"],
  ["#d91f1f", "Artery"],
  ["#3359cc", "Vein"],
  ["#db2626", "Origin (on bone)"],
  ["#2659db", "Insertion (on bone)"],
];
function AtlasKey({ inline, legend }) {
  const entries = legend || ATLAS_COLOURS;
  return (
    <div style={{ display: "flex", flexDirection: inline ? "row" : "column", flexWrap: "wrap", gap: inline ? "4px 10px" : 4 }}>
      {!inline && <div style={sectionLabel}>Colours</div>}
      {entries.map(([c, t]) => (
        <span key={t} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: inline ? 12 : 12.5 }}>
          <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: c, flexShrink: 0 }} />
          {t}
        </span>
      ))}
      <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>A moving dot follows a traced nerve or vessel from its trunk.</span>
    </div>
  );
}

const VOICE_NOTE = {
  connecting: "Connecting to the speech service...",
  service: "Listening to you only (Varsitor's speech service). Suggestions appear here, only for you.",
  browser: "Listening to you only (your browser's speech service, Google or Microsoft). Suggestions appear here, only for you.",
  unsupported: "Voice needs Chrome or Edge. In this browser, type a phrase in the box below instead.",
  blocked: "The browser did not allow speech recognition. Allow the microphone for this site, then switch voice on again.",
};

function captionFor(concept, state, localCaption) {
  if (!concept || !state) return "";
  if (concept.atlas) return localCaption || state.atlas?.caption || concept.layers.anatomy?.caption || concept.title;
  const on = LAYER_KEYS.filter((k) => state.layers[k] && concept.layers[k]?.caption);
  const top = on[on.length - 1];
  return top ? concept.layers[top].caption : concept.title;
}

// The lecturer's camera, small, so students still see the lecturer while the model fills the screen.
function LecturerCamera({ compact }) {
  const cams = useTracks([Track.Source.Camera]);
  const ref = cams.find((r) => participantRole(r.participant) === "lecturer");
  const box = {
    width: "100%",
    aspectRatio: "4 / 3",
    maxWidth: compact ? 140 : "100%",
    borderRadius: 8,
    overflow: "hidden",
    background: "#1b2a2d",
    color: "#c9d8d6",
    fontSize: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    alignSelf: "flex-start",
  };
  if (!ref) return <div style={box}>Lecturer's camera is off</div>;
  return (
    <div style={box}>
      <VideoTrack trackRef={ref} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </div>
  );
}

// What the colours mean in this view, read from the arrows and measures the model is showing now (each view has
// its own: a muscle force, its parts, a load...). Names of bones and muscles are on the model, so they are not here.
function ViewKey({ inline, viewerRef, conceptId }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const tick = () => {
      const l = viewerRef.current?.legend?.() || [];
      setItems((old) => (JSON.stringify(old) === JSON.stringify(l) ? old : l));
    };
    tick();
    const t = setInterval(tick, 400);
    return () => clearInterval(t);
  }, [viewerRef, conceptId]);
  if (!items.length) return null;
  const row = { display: "flex", alignItems: "center", gap: inline ? 5 : 8, fontSize: inline ? 12 : 12.5, lineHeight: 1.3 };
  const swatch = (c, dashed, kind) => (
    <span
      aria-hidden="true"
      style={kind === "tag"
        ? { width: 9, height: 9, borderRadius: 9, background: c, flexShrink: 0, margin: "0 6px" }
        : { width: 22, height: 0, borderTop: `${kind === "measure" ? 2 : 3}px ${dashed || kind === "measure" ? "dashed" : "solid"} ${c}`, flexShrink: 0 }}
    />
  );
  return (
    <div style={{ display: "flex", flexDirection: inline ? "row" : "column", flexWrap: "wrap", gap: inline ? "4px 12px" : 5, alignItems: inline ? "center" : "stretch" }}>
      {!inline && <div style={sectionLabel}>Colour key</div>}
      {items.map((it) => (
        <div key={`${it.color}|${it.text}|${it.ghost}`} style={row}>{swatch(it.color, it.ghost, it.kind)} <span>{it.text}{it.ghost ? " (lost)" : ""}</span></div>
      ))}
    </div>
  );
}

// The key for the real-joint views (roll, slide, spin and the contact points).
function JointKey({ inline }) {
  const row = { display: "flex", alignItems: "center", gap: inline ? 5 : 8, fontSize: inline ? 12 : 12.5 };
  const swatch = (c, dashed) => <span aria-hidden="true" style={{ width: 22, height: 0, borderTop: `3px ${dashed ? "dashed" : "solid"} ${c}`, flexShrink: 0 }} />;
  const spot = (c) => <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 9, background: c, flexShrink: 0, margin: "0 6px" }} />;
  return (
    <div style={{ display: "flex", flexDirection: inline ? "row" : "column", flexWrap: "wrap", gap: inline ? "4px 12px" : 5, alignItems: inline ? "center" : "stretch" }}>
      {!inline && <div style={sectionLabel}>Key</div>}
      <div style={row}>{swatch("#16a34a")} Roll</div>
      <div style={row}>{swatch("#2563eb")} Slide (glide)</div>
      <div style={row}>{swatch("#dc2626", true)} {inline ? "Slide lost" : "Slide that is lost"}</div>
      <div style={row}>{swatch("#7c3aed")} {inline ? "Axis, spin" : "Axis of the movement, spin"}</div>
      <div style={row}>{spot("#f97316")} {inline ? "Moving surface" : "Points of the moving bone that touch"}</div>
      <div style={row}>{spot("#0ea5e9")} {inline ? "Fixed contact" : "Contact on the fixed bone"}</div>
    </div>
  );
}
const isJointView = (c) => !!c?.layers?.anatomy?.assets?.some((a) => a.kind === "procedural" && a.key === "kine-joint");

// The lecturer's shared screen (PowerPoint) or whiteboard, shown on the left beside the model.
function useLecturerShare() {
  const shares = useTracks([Track.Source.ScreenShare]);
  return shares.find((r) => r.publication && (r.participant.isLocal ? true : participantRole(r.participant) === "lecturer")) || null;
}

// The strip under the note: the 3D views mentioned on the page in view (lecturer only; one tap shows one).
function NoteViews({ views: given, onRun, message, tools }) {
  const views = given?.key ? given : { key: null, label: "", items: [], busy: false };
  // The strip's height is the lecturer's to set: drag the bar under it (or use the up and down keys); it scrolls inside.
  const [h, setH] = useState(() => {
    try {
      const v = Number(window.localStorage.getItem("medvr-strip-h"));
      return v >= 40 && v <= 400 ? v : 120;
    } catch {
      return 120;
    }
  });
  const setHeight = (v, final) => {
    const n = Math.min(400, Math.max(40, Math.round(v)));
    setH(n);
    if (final) {
      try {
        window.localStorage.setItem("medvr-strip-h", String(n));
      } catch {
        /* just not remembered */
      }
    }
  };
  const top = useRef(null);
  if (!views.key && !message) return null;
  const chip = { fontSize: 12, padding: "3px 9px", borderRadius: 999, border: "1px solid var(--border)", background: "var(--paper)", color: "var(--ink)", cursor: "pointer", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  return (
    <>
    <div ref={top} style={{ display: "flex", alignItems: "center", alignContent: "flex-start", gap: 6, flexWrap: "wrap", padding: "5px 8px", background: "var(--surface)", height: h, flex: "none", overflowY: "auto" }} aria-label="3D views in this part of the note">
      {message && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", width: "100%" }}>{message}</span>}
      {tools && (
        <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", width: "100%" }}>
          {tools.lastTap && <button type="button" style={chip} title="This tap opened the wrong thing: tell the platform team" onClick={tools.onNotUseful}>Not useful</button>}
          <button type="button" style={chip} disabled={tools.check.busy} title="Claude looks for underlines that open something unrelated. It only reports; nothing is changed." onClick={tools.onCheck}>{tools.check.busy ? "Checking..." : "Check this note"}</button>
          {tools.check.error && <span style={{ fontSize: 12, color: "var(--danger, #b00020)" }}>{tools.check.error}</span>}
          {tools.check.flags && !tools.check.flags.length && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Checked {tools.check.checked} sentences: nothing looks wrong.</span>}
          {tools.check.flags?.length > 0 && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>{tools.check.flags.length} to look at (sent to the platform team):</span>}
          {(tools.check.flags || []).map((f) => (
            <span key={`${f.i}|${f.part}`} style={{ fontSize: 12, width: "100%", color: "var(--ink)" }} title={f.sentence}>
              <strong>"{f.part}"</strong> opens {f.opens}: {f.problem}
            </span>
          ))}
        </span>
      )}
      {views.key && <span style={{ fontSize: 12, color: "var(--ink-soft)", whiteSpace: "nowrap" }}>In 3D ({views.label}):</span>}
      {views.key && views.busy && !views.items.length && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>reading...</span>}
      {views.key && !views.busy && !views.items.length && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>nothing to show on this page</span>}
      {[
        ["Parts", views.items.filter((it) => !it.rel)],
        ["How they connect", views.items.filter((it) => it.rel)],
      ].map(([title, list]) =>
        list.length ? (
          <span key={title} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", width: "100%" }}>
            <span style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: 0.4 }}>{title}</span>
            {list.map((it) => (
              <button
                key={it.label}
                type="button"
                style={it.rel ? { ...chip, border: "1px solid var(--verify)", background: "var(--verify-soft)", fontWeight: 600 } : chip}
                title={`Show ${it.title || it.label}`}
                onClick={() => onRun(it)}
              >
                {it.label}
              </button>
            ))}
          </span>
        ) : null
      )}
    </div>
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Drag to change how tall the strip is"
      tabIndex={0}
      title="Drag to make the strip taller or shorter (double-tap to reset)"
      style={{ flex: "none", height: 14, cursor: "row-resize", touchAction: "none", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--surface)", borderBottom: "1px solid var(--border)" }}
      onDoubleClick={() => setHeight(120, true)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") setHeight(h - 20, true);
        else if (e.key === "ArrowDown") setHeight(h + 20, true);
        else return;
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        const y0 = top.current?.getBoundingClientRect().top;
        if (y0 == null) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const move = (ev) => setHeight(ev.clientY - y0, false);
        const up = (ev) => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          setHeight(ev.clientY - y0, true);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        e.preventDefault();
      }}
    >
      <span style={{ width: 56, height: 5, borderRadius: 3, background: "var(--verify, #2a8f6a)" }} />
    </div>
    </>
  );
}

function SharePane({ style, isLecturer, boardOn, share, docState, onDoc, lectureId, attendanceId, onPageText, noteViews, onNoteView, noteMessage, onNoteTap, knownSentences, docCtlRef, noteTools }) {
  // The lecturer's own whiteboard sits here itself (moved by LectureMeet), so it can be drawn on.
  if (isLecturer && boardOn) return null;
  const box = { ...style, zIndex: 15, borderRadius: 12, overflow: "hidden", background: "#111", border: "1px solid var(--border)", boxShadow: "var(--shadow)" };
  // A lecture document (PDF, pictures, Word or notes) takes the pane; the lecturer picks it in the strip on top.
  const picker = isLecturer ? <DocumentPicker lectureId={lectureId} current={docState} onPick={onDoc} /> : null;
  if (docState?.id) {
    return (
      <div style={{ ...box, display: "flex", flexDirection: "column" }}>
        {picker}
        {isLecturer && <NoteViews views={noteViews} onRun={onNoteView} message={noteMessage} tools={noteTools} />}
        <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
          <DocumentView docState={docState} lectureId={lectureId} attendanceId={attendanceId} isLecturer={isLecturer} onChange={onDoc} onPageText={isLecturer ? onPageText : undefined} onNoteTap={isLecturer ? onNoteTap : undefined} known={isLecturer ? knownSentences : undefined} controlRef={isLecturer ? docCtlRef : undefined} />
        </div>
      </div>
    );
  }
  if (isLecturer) {
    return (
      <div style={{ ...box, display: "flex", flexDirection: "column" }}>
        {picker}
        <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
          {share ? (
            <VideoTrack trackRef={share} style={{ width: "100%", height: "100%", objectFit: "contain", background: "#111" }} />
          ) : (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#d5dedd", fontSize: 14, lineHeight: 1.5 }}>
              Choose a document above (PDF, Word, pictures or pasted notes), share your screen with the button at the bottom, or open the Whiteboard.
            </div>
          )}
        </div>
      </div>
    );
  }
  if (!share) {
    return (
      <div style={{ ...box, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#d5dedd", fontSize: 14, lineHeight: 1.5 }}>
        {isLecturer
          ? "Your slides or whiteboard will show here. Share your PowerPoint window with the share-screen button at the bottom, or open the Whiteboard."
          : "The lecturer isn't sharing slides or a whiteboard right now."}
      </div>
    );
  }
  return (
    <div style={box}>
      <VideoTrack trackRef={share} style={{ width: "100%", height: "100%", objectFit: "contain", background: "#111" }} />
      {!isLecturer && (
        <div style={{ position: "absolute", right: 8, bottom: 8, width: 132 }}>
          <LecturerCamera compact />
        </div>
      )}
    </div>
  );
}

function Evidence({ concept, state, extra }) {
  const [open, setOpen] = useState(false);
  if (!concept || !state) return null;
  const claims = concept.claims.filter((c) => state.layers[c.layer]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <button type="button" className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={{ fontSize: 13, textAlign: "left" }}>
        {open ? "Hide evidence" : `Evidence (${claims.length})`}
      </button>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
          {claims.length === 0 && <p className="dash-sub" style={{ margin: 0 }}>Switch on a layer to see the claims and sources behind it.</p>}
          {extra}
          {claims.map((cl) => (
            <p key={cl.id} style={{ margin: 0 }}>
              <strong>{LAYER_LABELS[cl.layer]}:</strong> {cl.text}
              <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                {cl.sourceIds
                  .map((id) => PACK.sources.find((s) => s.id === id))
                  .filter(Boolean)
                  .map((s) => `${s.citation} [${s.locator || "locator to confirm"}]`)
                  .join(" · ")}{" "}
                · {STATUS_LABELS[cl.status]}, awaiting review
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** The muscle card: what a student needs about one muscle, on the 3D view. */
function MuscleCard({ fact, detail, small, onToggle, onPlay, note, onClose }) {
  const name = fact.label;
  const row = (label, text) =>
    text ? (
      <div style={{ marginTop: 6 }}>
        <div style={{ fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "#9fc3c9", fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>{text}</div>
      </div>
    ) : null;
  const box = {
    position: "absolute", left: 8, top: 8, zIndex: 3, width: small ? "auto" : "min(300px, calc(100% - 120px))", maxHeight: "calc(100% - 70px)", overflowY: "auto",
    background: "rgba(8,20,22,0.9)", color: "#f2efe8", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 10, padding: small ? "6px 10px" : "10px 12px",
    fontFamily: "system-ui, sans-serif", boxShadow: "0 4px 18px rgba(0,0,0,0.35)",
  };
  const iconBtn = { background: "transparent", border: "none", color: "#cfe3e6", fontSize: 15, cursor: "pointer", padding: "0 4px", lineHeight: 1 };
  return (
    <div style={box} role="dialog" aria-label={`${name}: muscle card`}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <strong style={{ fontSize: 14, flex: 1 }}>{name}</strong>
        <button type="button" style={iconBtn} onClick={onToggle} title={small ? "Open the card" : "Make the card smaller"} aria-label={small ? "Open the card" : "Make the card smaller"}>
          {small ? "▾" : "▴"}
        </button>
        <button type="button" style={iconBtn} onClick={onClose} title="Close the card" aria-label="Close the card">
          ✕
        </button>
      </div>
      {!small && (
        <>
          {row("Origin", detail?.origin)}
          {row("Insertion", detail?.insertion)}
          {row("Nerve supply", `${fact.nerveText} (${fact.roots})`)}
          {row("Blood supply", fact.arteryText)}
          {row("Main actions", detail?.actions)}
          {onPlay ? (
            <button type="button" className="btn primary" style={{ marginTop: 10, padding: "6px 12px", fontSize: 13 }} onClick={onPlay}>
              ▶ Play movement
            </button>
          ) : note ? (
            <div style={{ marginTop: 8, fontSize: 12, color: "#cfe3e6" }}>Movement: {note}</div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The lesion card: what goes wrong, and how to recognise and test it. */
function LesionCard({ lesion, small, onToggle, onPlay, onClose }) {
  const row = (label, text, colour) =>
    text ? (
      <div style={{ marginTop: 6 }}>
        <div style={{ fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: colour || "#9fc3c9", fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>{text}</div>
      </div>
    ) : null;
  const box = {
    position: "absolute", left: 8, top: 8, zIndex: 3, width: small ? "auto" : "min(330px, calc(100% - 120px))", maxHeight: "calc(100% - 70px)", overflowY: "auto",
    background: "rgba(8,20,22,0.92)", color: "#f2efe8", border: "1px solid rgba(255,90,80,0.45)", borderRadius: 10, padding: small ? "6px 10px" : "10px 12px",
    fontFamily: "system-ui, sans-serif", boxShadow: "0 4px 18px rgba(0,0,0,0.35)",
  };
  const iconBtn = { background: "transparent", border: "none", color: "#cfe3e6", fontSize: 15, cursor: "pointer", padding: "0 4px", lineHeight: 1 };
  return (
    <div style={box} role="dialog" aria-label={`${lesion.title}: lesion card`}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <strong style={{ fontSize: 14, flex: 1 }}>{lesion.title}</strong>
        <button type="button" style={iconBtn} onClick={onToggle} title={small ? "Open the card" : "Make the card smaller"} aria-label={small ? "Open the card" : "Make the card smaller"}>
          {small ? "▾" : "▴"}
        </button>
        {onClose && (
          <button type="button" style={iconBtn} onClick={onClose} title="Close the card" aria-label="Close the card">
            ✕
          </button>
        )}
      </div>
      {!small && (
        <>
          {row("Site and cause", lesion.site)}
          {row("Weak or paralysed (grey)", lesion.weakText, "#b9bcc2")}
          {row("Sensory loss (red)", lesion.sensoryText, "#ff8a80")}
          {row("Reflexes", lesion.reflexes)}
          {row("Signs", lesion.signs)}
          {row("Bedside test", lesion.test)}
          {row("Nerve or root?", lesion.tellApart)}
          {onPlay && (
            <button type="button" className="btn primary" style={{ marginTop: 10, padding: "6px 12px", fontSize: 13 }} onClick={onPlay}>
              ▶ Show {lesion.pose ? lesion.pose.label.toLowerCase() : "deformity"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// Can this browser draw 3D at all? (WebGL can be switched off by the user, by policy, or after the graphics process crashed)
function webglWorks() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
const errorWords = (e) => String((e && e.message) || e || "unknown error").slice(0, 200);

export default function MedVRLab({ role, identity, lectureId, attendanceId, onClose, onHide, side: lecturerSide = false, onSideChange, split: splitProp = 50, onSplitChange, boardOn = false, docState = null, onDoc }) {
  const room = useRoomContext();
  const shellRef = useRef(null);
  const stageRef = useRef(null);
  const viewerRef = useRef(null);
  const syncRef = useRef(null);
  const [state, setState] = useState(null);
  const [following, setFollowing] = useState(true);
  const [phrase, setPhrase] = useState("");
  const [phraseNote, setPhraseNote] = useState("");
  const [compact, setCompact] = useState(false);
  const [areaWide, setAreaWide] = useState(true); // the whole lecture area, for side by side vs stacked
  // More room for the model: hide the controls (and side panel), or fill the whole screen.
  const [controlsOpen, setControlsOpen] = useState(true);
  // Stage 83: where the explanation panel sits beside the 3D (right or below) and its size; each person's own choice,
  // kept on this device.
  const [panel, setPanelState] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem("ossevia-explain-panel") || "null");
      if (v && (v.at === "right" || v.at === "below")) return { at: v.at, w: Number(v.w) || 240, h: Number(v.h) || 220 };
    } catch {
      /* no storage: the default */
    }
    return { at: "right", w: 240, h: 220 };
  });
  const setPanel = (patch) =>
    setPanelState((old) => {
      const next = { ...old, ...patch };
      next.w = Math.min(640, Math.max(200, Math.round(next.w)));
      next.h = Math.min(520, Math.max(140, Math.round(next.h)));
      try {
        localStorage.setItem("ossevia-explain-panel", JSON.stringify(next));
      } catch {
        /* not kept */
      }
      return next;
    });
  const [panelDrag, setPanelDrag] = useState(null); // while the panel's header is dragged: the drop area under the pointer
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const on = () => setFullScreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  function toggleFullScreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else shellRef.current?.requestFullscreen?.().catch(() => {});
  }
  const isLecturer = role === "lecturer"; // declared before the voice hook, which needs it
  const [myLabels, setMyLabels] = useState(undefined); // student's own choice; undefined = follow the lecturer
  // Voice (lecturer only, Suggest mode): what was heard, and one pending suggestion to accept or dismiss.
  const [voiceOn, setVoiceOn] = useState(false);
  const [heard, setHeard] = useState("");
  const [suggestion, setSuggestion] = useState(null);
  const gateRef = useRef(new SuggestionGate());
  const stateRef = useRef(null);
  stateRef.current = state;
  // The speech interpreter reads each sentence in context (what came before, what is on screen); the simple
  // word rules are used when it is slow or not set up.
  const recentRef = useRef([]);
  const interpreterRef = useRef(true);
  const [thinking, setThinking] = useState(false);
  async function interpret(said) {
    const before = recentRef.current.slice(-3);
    recentRef.current = [...before, said].slice(-4);
    const rules = suggestFromSpeech(PACK, said, stateRef.current);
    if (!interpreterRef.current) return rules;
    setThinking(true);
    const { intent, unavailable } = await interpretSpeech({
      lectureId,
      said,
      recent: before,
      current: stateRef.current ? { conceptId: stateRef.current.conceptId, layers: stateRef.current.layers, playing: stateRef.current.playing } : null,
      concepts: PACK_FOR_INTERPRETER,
    });
    setThinking(false);
    if (unavailable) interpreterRef.current = false;
    if (!intent) return rules;
    return suggestionFromIntent(PACK, intent, said, stateRef.current);
  }
  const { status: voiceStatus, why: voiceWhy } = useVoice(
    isLecturer && voiceOn,
    (phrase) => {
      const said = phrase.trim();
      setHeard(said);
      askAtlas(said)
        .then((a) => a || interpret(said))
        .then((s) => {
          if (s && gateRef.current.allow(s)) setSuggestion(s);
        });
    },
    lectureId,
    VOICE_TERMS
  );
  const listening = voiceStatus === "service" || voiceStatus === "browser";
  // A suggestion that is not taken fades after 12 seconds.
  useEffect(() => {
    if (!suggestion) return undefined;
    const t = setTimeout(() => setSuggestion(null), 12000);
    return () => clearTimeout(t);
  }, [suggestion]);
  const [error, setError] = useState(PACK_ISSUES.length ? "This concept pack failed its checks and can't be shown." : null);
  const [viewerTry, setViewerTry] = useState(0); // "Try again" starts the viewer afresh without reloading the page
  // Stage 80: when the browser takes the graphics card away, the 3D restarts by itself and puts the same view back.
  const [restarting, setRestarting] = useState(false);
  const lastViewRef = useRef(null); // the view when the 3D last stopped (put back when it starts again)
  const lossesRef = useRef([]); // times the graphics card was taken away in the last two minutes
  const byId = useMemo(() => new Map(PACK.concepts.map((c) => [c.id, c])), []);
  // Ossevia Study: phrases a lecturer linked to 3D views with "Make 3D-ready" (kept with the note). They win over word matching.
  const [docViews, setDocViews] = useState([]);
  const viewsRef = useRef([]);
  useEffect(() => {
    if (lectureId !== STUDY_ID || !docState?.id) {
      viewsRef.current = [];
      setDocViews([]);
      return undefined;
    }
    let dead = false;
    const load = () =>
      studyNotes.getViews(docState.id).then((v) => {
        if (dead) return;
        viewsRef.current = v;
        setDocViews(v);
      }).catch(() => {});
    load();
    window.addEventListener("medvr-views-changed", load);
    return () => {
      dead = true;
      window.removeEventListener("medvr-views-changed", load);
    };
  }, [lectureId, docState?.id]);
  const explicitFor = (sentence) => {
    const t = sentence.toLowerCase();
    const v = viewsRef.current.find((x) => x.phrase && t.includes(x.phrase.toLowerCase()));
    return v ? byId.get(v.conceptId) : undefined;
  };
  const concept = state ? byId.get(state.conceptId) : null;
  const labelsOn = state?.labels !== false;

  // ---- Anatomy atlas ----
  const [atlasIndex, setAtlasIndex] = useState(null);
  const atlasIndexRef = useRef(null);
  atlasIndexRef.current = atlasIndex;
  const [myPick, setMyPick] = useState(null); // a student's own tapped structure (caption)
  const [myCard, setMyCard] = useState(null); // a student's own muscle card (fact id)
  const [cardSmall, setCardSmall] = useState(false);
  const atlasSpec = concept?.atlas;
  // The muscle in focus in the atlas, and whether its movement can be played.
  const atlasFact = atlasSpec && state?.atlas?.focus?.length ? factFor(state.atlas.focus[0], atlasSpec.region) : null;
  const atlasMotion = motionOf(state?.atlas?.action) || motionOf(atlasFact?.id);
  useEffect(() => {
    if (!atlasSpec) return undefined;
    let live = true;
    loadAtlasIndex(atlasSpec).then((idx) => live && setAtlasIndex(idx));
    return () => {
      live = false;
    };
  }, [atlasSpec]);

  // "nerve to deltoid", "blood supply of biceps", "origin of supraspinatus", "course of the median nerve".
  // Answers come from the atlas of the current region, or switch to the region that has the muscle.
  async function askAtlas(text, { any = false } = {}) {
    const cur = stateRef.current;
    const here = cur ? byId.get(cur.conceptId) : null;
    if (!here?.atlas && !any) {
      const wantsMove = ACTION_WORDS.test(text) && MUSCLE_WORDS.test(text);
      if (!ATLAS_QUESTION.test(text) && !NEURO_WORDS.test(text) && !JOINT_WORDS.test(text) && !LANDMARK_WORDS.test(text) && !wantsMove) return null;
      const lesson = matchConcept(PACK, text);
      // e.g. "MCA stroke": switch to the stroke lesson, not the atlas. When the lesson already on screen is the
      // one named, the atlas may still show the parts being described (humeral head, glenoid cavity...).
      if (lesson && !lesson.atlas && lesson.id !== cur?.conceptId) return null;
    }
    const order = here?.atlas ? [here, ...ATLAS_CONCEPTS.filter((c) => c.id !== here.id)] : ATLAS_CONCEPTS;
    for (let target of order) {
      for (let hop = 0; hop < 2 && target; hop++) {
        const idx = await loadAtlasIndex(target.atlas);
        if (!idx) break;
        const ans = answerAtlas(text, idx);
        if (!ans) break;
        if (ans.region) {
          target = ATLAS_CONCEPTS.find((c) => c.atlas.region === ans.region);
          continue;
        }
        const other = target.id !== cur?.conceptId;
        const fact = ans.view?.focus?.length ? factFor(ans.view.focus[0], target.atlas.region) : null;
        const examPlay = ans.view?.exam && /\b(myotome|play|move|movement|moving)\b/i.test(text) ? motionOf(`myotome-${ans.view.exam}`) : undefined;
        const play = examPlay || (ACTION_WORDS.test(text) && !ans.view?.exam ? motionOf(fact?.id) : undefined);
        const note = ACTION_WORDS.test(text) && fact && !play ? MUSCLE_MOTIONS[fact.id]?.note : undefined;
        return {
          kind: "atlas",
          conceptId: other ? target.id : undefined,
          view: note ? { ...ans.view, caption: `${fact.label}: ${note}` } : ans.view,
          look: ans.look,
          play,
          heard: text.slice(0, 80),
          text: `Show ${ans.understood}${play ? " moving" : ""}${other ? ` (${target.title.replace("Atlas: ", "atlas, ")})` : ""}?`,
        };
      }
      if (!any && here?.atlas && target === here && !ATLAS_QUESTION.test(text) && !NEURO_WORDS.test(text) && !JOINT_WORDS.test(text)) return null; // plain words: stay in this region
    }
    return null;
  }

  // ---- The note takes the lead: the 3D views mentioned on the page (or part) of the document in view ----
  const [pageText, setPageText] = useState(null); // { key, label, text } from the document beside the model
  const [noteViews, setNoteViews] = useState({ key: null, label: "", items: [], busy: false });
  const [knownSentences, setKnownSentences] = useState(() => new Map()); // sentences of the page in view that have a 3D view -> the parts to underline (stage 63a)
  const [noteMessage, setNoteMessage] = useState("");
  const noteMsgTimer = useRef(null);
  const docCtlRef = useRef(null); // the note's search: { find(name) } (lecturer only)
  const say = (t, ms = 6000) => {
    setNoteMessage(t);
    clearTimeout(noteMsgTimer.current);
    if (t) noteMsgTimer.current = setTimeout(() => setNoteMessage(""), ms);
  };
  // "Not useful" (the last tap opened the wrong thing) and "Check this note" (Claude flags underlines that look wrong).
  const [lastTap, setLastTap] = useState(null);
  const [noteCheck, setNoteCheck] = useState({ busy: false, flags: null, checked: 0, error: "" });
  const noteTools = isLecturer
    ? {
        lastTap,
        check: noteCheck,
        onNotUseful: () => {
          const st = stateRef.current;
          const c = st ? byId.get(st.conceptId) : null;
          const opened = [c?.title, ...(st?.atlas?.focus || []).slice(0, 3)].filter(Boolean).join(": ");
          reportTap({ sentence: lastTap.sentence, tapped: lastTap.word, opened }).then(() => say("Thank you: reported to the platform team.", 4000)).catch((e) => say(e.message, 4000));
          setLastTap(null);
        },
        onCheck: async () => {
          setNoteCheck({ busy: true, flags: null, checked: 0, error: "" });
          try {
            const items = [];
            for (const [sentence, underline] of [...knownSentences.entries()].slice(0, 50)) {
              const concept = new Map(noteParts(PACK, sentence).parts.map((p) => [p.text.toLowerCase(), p.concept.title]));
              const parts = [];
              for (const u of [...new Set(underline)].slice(0, 8)) {
                let opens = concept.get(u.toLowerCase());
                if (!opens) {
                  const a = await askAtlas(u, { any: true });
                  opens = a ? a.text.replace(/^Show /, "").replace(/\?$/, "") : "a 3D anatomy view";
                }
                parts.push({ text: u, opens });
              }
              if (parts.length) items.push({ i: items.length + 1, sentence, parts });
            }
            if (!items.length) throw new Error("There is nothing underlined on this page to check.");
            const r = await checkNote(items);
            setNoteCheck({ busy: false, flags: r.flags, checked: r.checked, error: "" });
          } catch (e) {
            setNoteCheck({ busy: false, flags: null, checked: 0, error: e.message });
          }
        },
      }
    : null;
  useEffect(() => {
    if (!isLecturer || !pageText?.text) {
      setNoteViews({ key: null, label: "", items: [], busy: false });
      return undefined;
    }
    let live = true;
    setNoteViews((v) => ({ ...v, key: pageText.key, label: pageText.label, busy: true }));
    (async () => {
      const items = [];
      const seen = new Set();
      // Short labels: no "(atlas, upper limb)" ending or bracketed detail; skip one whose parts are all shown already.
      const add = (raw, run) => {
        const label = raw
          .replace(/\s*\((atlas|[^)]*,\s*[^)]*)\)\s*$/i, "")
          .replace(/\s*\([^)]*\)/g, "")
          .replace(/\s+/g, " ")
          .trim();
        if (!label) return;
        if (run.rel) {
          // Relationships: once each.
          if (seen.has("rel:" + label.toLowerCase())) return;
          seen.add("rel:" + label.toLowerCase());
        } else {
          const parts = label.toLowerCase().split(/,\s*|\s*↔\s*/);
          if (parts.every((x) => seen.has(x))) return;
          parts.forEach((x) => seen.add(x));
        }
        items.push({ label: label.charAt(0).toUpperCase() + label.slice(1), title: raw, run, rel: !!run.rel });
      };
      // One sentence at a time, in the order of the page, so the strip follows the teaching.
      // Lines of a PDF are joined first (a sentence often runs over two lines), then cut at sentence ends and bullets.
      // Blocks of the note are cut apart first (a heading does not run into the sentence after it).
      const sentences = pageText.text
        .split(/\n\s*\n/)
        .flatMap((par) => sentenceSpans(par.replace(/\s*\n\s*/g, " ")).map((x) => x.t.replace(/\s+/g, " ")))
        .slice(0, 120);
      const knownNow = new Map();
      for (const sentence of sentences) {
        if (!live || items.length >= 36) break;
        const linked = explicitFor(sentence);
        const a = await askAtlas(sentence, { any: true });
        // Stage 79: a sentence that names structures and opens a concept only through one general word ("lying",
        // "power") shows the structures, not the concept.
        const found = linked || matchConcept(PACK, sentence);
        // A concept found only through one short general word ("work", "compare", "power") counts only for a short heading ("Gait"), not inside a long sentence.
        const lesson = !linked && found && weakMatch(PACK, found, sentence) && (a || sentence.trim().split(/\s+/).length > 3) ? undefined : found;
        // Stage 63a: a sentence naming several concepts, or one concept with different settings, gets one chip per part.
        const np = linked ? { parts: [], multi: false } : noteParts(PACK, sentence);
        if (np.multi) for (const part of np.parts) add(partLabel(part), { kind: "concept", concept: part.concept, heard: sentence, start: part.values });
        else if (lesson && (linked || !lesson.atlas)) add(lesson.title, { kind: "concept", concept: lesson, heard: sentence });
        const underline = np.parts.map((part) => part.text);
        // The words that name the concept are underlined, not the whole sentence (a lesson opened by an explicit link keeps the whole sentence).
        if (!linked && !np.multi && lesson && !lesson.atlas) underline.push(...matchedPhrases(lesson, sentence));
        if (lesson || a || np.parts.length) knownNow.set(sentence, underline);
        if (!a) continue;
        // The parts named in this sentence: one view each sentence, joined with ↔ when it links different kinds
        // of structure (a nerve with a muscle, an artery with a bone...).
        const spec = (a.conceptId ? byId.get(a.conceptId) : byId.get(stateRef.current?.conceptId))?.atlas;
        const idx = spec ? await loadAtlasIndex(spec) : null;
        const named = a.text
          .replace(/^Show /, "")
          .replace(/\?$/, "")
          .replace(/\s*\((atlas|[^)]*,\s*[^)]*)\)\s*$/i, "")
          .replace(/\s+(and nerve supply|and blood supply|attachments|moving)\s*$/i, "")
          .split(/,\s*/);
        // ↔ only between different kinds of structure named together (a nerve with a bone, an artery with a nerve).
        const kindOf = (n) => {
          const bare = n.replace(/\s*\(.*$/, "").toLowerCase();
          if (MUSCLE_FACTS.some((f) => f.label.toLowerCase().startsWith(bare))) return "muscle";
          return idx?.structures.find((x) => x.name.replace(/ \((left|right)\)$/, "").toLowerCase() === bare)?.system || "other";
        };
        const kinds = new Set(named.map(kindOf));
        // the names of the structures, as the sentence writes them, are underlined too
        for (const n of named) {
          const v = nameVariants(n.replace(/\s*\(.*$/, "")).find((x) => sentence.toLowerCase().includes(x.toLowerCase()));
          if (v) underline.push(v);
        }
        // A structure or a clinical picture the sentence names in other words ("Bell's palsy" for the facial nerve): the words that
        // open it, tried the way a tap tries them (the word with its neighbour, then the word alone), are underlined, so a sentence
        // with two useful things underlines each of them and a tap on either opens its own.
        if (!linked && (!underline.length || (lesson && !lesson.atlas))) {
          const NOISE = /^(that|with|this|from|have|been|were|when|which|their|there|them|then|than|also|into|what|your|will|would|should|could|about|after|before|other|these|those|while|where|does|doing|done|being|some|such|only|very|more|most|much|many|each|both|here)$/i;
          const ws = [...sentence.matchAll(/[A-Za-z][A-Za-z'’-]*/g)].map((m) => ({ w: m[0], s: m.index, e: m.index + m[0].length }));
          // (words already underlined for the concept are not probed again)
          const taken = underline.map((u) => { const at = sentence.toLowerCase().indexOf(u.toLowerCase()); return at < 0 ? null : [at, at + u.length]; }).filter(Boolean);
          const free = (i, j) => !taken.some(([x, y]) => ws[i].s < y && x < ws[j].e);
          for (let i = 0, probes = 0; i < ws.length && probes < 36 && live; i++) {
            if (ws[i].w.length < 5 || NOISE.test(ws[i].w) || !free(i, i)) continue;
            const tries = [];
            // two words are tried together only when plain space lies between them ("angle (degrees" is not a name)
            if (i + 1 < ws.length && ws[i + 1].w.length >= 4 && !NOISE.test(ws[i + 1].w) && /^\s+$/.test(sentence.slice(ws[i].e, ws[i + 1].s))) tries.push([i, i + 1]);
            tries.push([i, i]);
            for (let [x, y] of tries) {
              probes++;
              let q = sentence.slice(ws[x].s, ws[y].e);
              if (await askAtlas(q, { any: true })) {
                // "rhomboids retract": when the first word opens the same thing alone, the verb after it is not part of the name
                if (y > x && (await askAtlas(ws[x].w, { any: true }))) {
                  q = ws[x].w;
                  y = x;
                }
                underline.push(q);
                taken.push([ws[x].s, ws[y].e]);
                i = y;
                break;
              }
            }
          }
        }
        // Every chip remembers its own body region, so it opens the same view whatever is on screen when it is tapped.
        const regionId = a.conceptId || stateRef.current?.conceptId;
        add(kinds.size > 1 && named.length > 1 ? named.join(" ↔ ") : named.join(", "), { ...a, conceptId: regionId });
        if (!idx || !spec || !live) continue;
        const inRegion = (view) => ({ kind: "atlas", conceptId: regionId, view, heard: sentence.slice(0, 80) });
        // Joints in another body region named in the same sentence ("the knee and the elbow"): one chip each, in its own region.
        for (const j of NOTE_JOINTS) {
          if (!j.say.test(sentence) || j.region === spec.region) continue;
          const other = ATLAS_CONCEPTS.find((c) => c.atlas.region === j.region);
          const oidx = other && (await loadAtlasIndex(other.atlas));
          const ans = oidx && answerAtlas(j.name, oidx);
          if (ans?.view && !ans.region) add(j.label, { kind: "atlas", conceptId: other.id, view: ans.view, look: ans.look, heard: sentence.slice(0, 80) });
        }
        // Each muscle with its nerve, its artery and its attachments, together.
        const facts = [...new Set((a.view?.focus || []).map((n) => factFor(n, spec.region)).filter(Boolean))].slice(0, 3);
        for (const f of facts) {
          const r = answerAtlas(`nerve and blood supply and origin and insertion of ${f.label.replace(/\s*\(.*$/, "")}`, idx);
          const nerve = (f.nerves[0] || f.nerveText).split(/[.;(]| and /)[0].trim().toLowerCase();
          if (r?.view) add(`${f.label.replace(/\s*\(.*$/, "")} ↔ ${nerve}`, { ...inRegion(r.view), rel: true });
        }
        // Each nerve named, with the muscles it supplies.
        for (const n of named) {
          const st = idx.structures.find((x) => x.system === "nerve" && x.name.replace(/ \((left|right)\)$/, "").toLowerCase() === n.toLowerCase());
          if (!st) continue;
          const r = answerAtlas(`course of the ${n}`, idx);
          if (r?.view && /supplies/.test(r.view.caption || "")) add(`${n} → the muscles it supplies`, { ...inRegion(r.view), rel: true });
        }
        // A joint named, with the muscles that move it (grouped by movement in the caption), in the joint's own region.
        for (const j of NOTE_JOINTS) {
          if (!j.say.test(sentence)) continue;
          const jc = ATLAS_CONCEPTS.find((c) => c.atlas.region === j.region);
          const jidx = jc && (await loadAtlasIndex(jc.atlas));
          if (!jidx) continue;
          const jr = answerAtlas(j.name, jidx);
          if (!jr?.view || jr.region) continue;
          const movers = jointMovers(j.dofs);
          if (!movers.size) continue;
          const muscles = [...new Set([...movers.values()].flat().map((x) => x.id))]
            .map((id) => MUSCLE_FACTS.find((f) => f.id === id))
            .filter((f) => f && f.region === factRegion(j.region))
            .flatMap((f) => musclesOf(f, jidx));
          const caption = `${j.label}: ` + [...movers.entries()].map(([move, list]) => `${move}: ${list.map((x) => x.name.toLowerCase()).join(", ")}`).join("; ");
          add(`${j.label} ↔ the muscles that move it`, {
            kind: "atlas",
            conceptId: jc.id,
            view: { systems: ["bone", "muscle", "ligament"], focus: [...new Set([...jr.view.focus, ...muscles])], trace: [], attach: [], caption: caption.slice(0, 200) },
            heard: sentence.slice(0, 80),
            rel: true,
          });
        }
      }
      if (live) {
        setNoteViews({ key: pageText.key, label: pageText.label, items, busy: false });
        setKnownSentences(knownNow);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageText?.key, pageText?.text, isLecturer, docViews]);
  // Lecturer taps a sentence in the note: the 3D lab shows what it names (the same as the first chip in the strip).
  async function tapSentence(sentence, at) {
    setLastTap({ sentence, word: at?.word || "" });
    const linkedView = explicitFor(sentence);
    if (linkedView) {
      runNoteView({ label: linkedView.title, run: { kind: "concept", concept: linkedView } });
      say("");
      return;
    }
    // Stage 63a: a sentence split into parts opens the part tapped; between parts, a structure tapped, else the first part.
    const np = noteParts(PACK, sentence);
    if (np.multi) {
      const off = at?.offset;
      const hit = typeof off === "number" ? np.parts.find((p) => off >= p.s - 1 && off <= p.e + 1) : undefined;
      if (hit) {
        runNoteView({ label: hit.concept.title, run: { kind: "concept", concept: hit.concept, heard: sentence, start: hit.values } });
        say("");
        return;
      }
      if (at?.word && at.word.length >= 4) {
        for (const q of [at.prev && `${at.prev} ${at.word}`, at.next && `${at.word} ${at.next}`, at.word].filter(Boolean)) {
          const hitA = await askAtlas(q, { any: true });
          if (hitA) {
            applyAtlas(hitA);
            say("");
            return;
          }
        }
      }
      // A word that is not part of any underlined idea opens nothing (it used to open the first part, which looked like a wrong answer).
      say(`Tap an underlined part: this sentence has ${np.parts.length} parts.`, 5000);
      return;
    }
    // One concept named in the sentence, and the tap is on its words: it opens that concept (as with several parts), not
    // whatever the nearest atlas word opens.
    if (np.parts.length === 1 && typeof at?.offset === "number" && at.offset >= np.parts[0].s - 1 && at.offset <= np.parts[0].e + 1) {
      const one = np.parts[0];
      runNoteView({ label: one.concept.title, run: { kind: "concept", concept: one.concept, heard: sentence, start: one.values } });
      say("");
      return;
    }
    // A sentence that describes what a playable view shows ("the tibia rolls and slides forwards on the femur") opens
    // that view, whichever word was tapped: the bone's name alone would only open the plain atlas.
    const described = matchPattern(PACK, sentence);
    if (described?.play && !described.atlas) {
      runNoteView({ label: described.title, run: { kind: "concept", concept: described, heard: sentence } });
      say("");
      return;
    }
    // A sentence may name several structures ("Levator scapulae and the rhomboids ..."): the word tapped goes
    // first, with its neighbour (two-word names), and the whole sentence only when those show nothing.
    if (at?.word && at.word.length >= 4) {
      const tries = [at.prev && `${at.prev} ${at.word}`, at.next && `${at.word} ${at.next}`, at.word].filter(Boolean);
      for (const q of tries) {
        const hit = await askAtlas(q, { any: true });
        if (hit) {
          applyAtlas(hit);
          say("");
          return;
        }
      }
    }
    const linked = explicitFor(sentence);
    let lesson = linked || matchConcept(PACK, sentence);
    // Stage 79: anatomy first. A concept found only through one general word gives way to the structures the sentence names.
    let a = null;
    if (lesson && !linked && weakMatch(PACK, lesson, sentence)) {
      a = await askAtlas(sentence, { any: true });
      if (a || sentence.trim().split(/\s+/).length > 3) lesson = undefined;
    }
    if (lesson && (linked || !lesson.atlas)) {
      runNoteView({ label: lesson.title, run: { kind: "concept", concept: lesson, heard: sentence } });
      say("");
      return;
    }
    if (!a) a = await askAtlas(sentence, { any: true });
    if (a) {
      applyAtlas(a);
      const shownRegion = byId.get(a.conceptId || stateRef.current?.conceptId)?.atlas?.region;
      const elsewhere = NOTE_JOINTS.filter((j) => j.say.test(sentence) && j.region !== shownRegion).map((j) => j.label);
      say(elsewhere.length ? `This sentence also names ${elsewhere.join(", ")} (another part of the body): tap it in the strip to show it.` : "", 8000);
    } else say("No 3D view for that sentence.", 3000);
  }
  function runNoteView(item) {
    const r = item.run;
    if (r.kind === "concept") {
      const pathology = /(clot|block|occlu|sublux|after stroke|hemipleg)/i.test(item.label);
      showConcept(r.concept, pathology ? { medicine: !!r.concept.layers.medicine, physiotherapy: !!r.concept.layers.physiotherapy } : undefined, undefined, r.heard, r.start);
    } else applyAtlas(r);
  }

  function frameMotion(factId) {
    const v = viewerRef.current;
    const a = v?.atlas();
    const m = MUSCLE_MOTIONS[factId]?.motions[0];
    if (!a || !m) return;
    a.ensure(["bone"]).then(() => {
      const dof = Object.keys({ ...m.to, ...(m.from || {}) })[0] || "";
      const trunk = atlasSpec?.region === "abdomen" ? "abdomen" : atlasSpec?.region === "pelvis" || atlasSpec?.region === "pelvis-female" ? "pelvis" : null;
      const names = MOTION_FRAME[trunk && dof === "contract" ? trunk : frameKey(dof)];
      if (!names) return;
      const c = a.sphereOf(names)?.center;
      const lat = c && c.x < 0 ? -1 : 1; // the limb's outer side
      // Jaw: close, from the side (the mouth opening and closing shows best); limbs: three-quarter view
      // from the outer side, so every plane of movement shows.
      const key = trunk && dof === "contract" ? trunk : frameKey(dof);
      const side = key === "jaw" || key === "hyoid"; // the mouth and the swallow show best from the side
      const look = key === "pelvis" ? [-0.35, 0.55, 0.75] : key === "abdomen" ? [-0.35, 0.1, 0.95] : key === "breathe" ? [-0.95, 0.1, 0.3] : key === "eye" ? [0.12, 0.1, 1] : key === "face" ? [lat * 0.45, 0.1, 0.9] : side ? [lat * 0.92, 0.08, 0.38] : [lat * 0.75, 0.2, 0.65];
      v.frameStructures(names, look, key === "pelvis" ? 1.0 : key === "abdomen" ? 1.0 : key === "breathe" ? 0.9 : key === "eye" ? 1.3 : key === "face" ? 0.95 : side ? 1.15 : 1.45); // room for the part as it moves
    });
  }

  function playMuscle(factId) {
    const v = viewerRef.current;
    if (!v || !motionOf(factId)) return;
    v.update({ playing: true, atlas: { ...v.getState().atlas, action: factId } });
    frameMotion(factId);
  }

  function applyAtlas(s) {
    const v = viewerRef.current;
    if (!v) return;
    const focusOn = (viewer) => {
      const a = viewer.atlas();
      const names = s.view.focus || [];
      if (!a || !names.length) return;
      a.ensure([...(s.view.systems || []), ...(s.view.attach?.length ? ["attach"] : [])]).then(() => {
        if (s.play) return frameMotion(s.play);
        // A bony landmark: close in on the point, looking at it face on.
        // A root examined: the dermatome, key muscles and key sensory point together.
        if (s.view.landmarks?.length && (s.view.lesion || names.some((n) => / dermatome/.test(n)))) return viewer.frameStructures([...names, ...s.view.landmarks], s.look);
        if (s.view.landmarks?.length) return viewer.frameStructures(s.view.landmarks, s.look || a.landmarkLook(s.view.landmarks), 1.1);
        viewer.frameStructures(names, s.look);
      });
    };
    // A new focus stops the previous muscle's movement; "play biceps" starts this one's.
    const startPlay = () => s.play && v.update({ playing: true, atlas: { ...v.getState().atlas, action: s.play } });
    if (s.conceptId && s.conceptId !== v.getState().conceptId) {
      const c = byId.get(s.conceptId);
      if (c) showConcept(c, undefined, s.view).then(() => {
        focusOn(v);
        startPlay();
      });
      return;
    }
    const cur = v.getState();
    const systems = [...new Set([...(cur.atlas?.systems || []), ...(s.view.systems || [])])];
    v.update({ playing: !!s.play, atlas: { ...(cur.atlas || {}), ...s.view, systems, action: s.play, landmarks: s.view.landmarks || [], card: undefined, exam: s.view.exam, lesion: s.view.lesion, weak: s.view.weak || [], numb: s.view.numb || [], lesionSite: s.view.lesionSite } });
    focusOn(v);
  }

  // A quiz view: the muscle lit up with no name (question), or the answer with its caption (reveal).
  async function quizShow(phrase, { hide }) {
    const a = await askAtlas(phrase, { any: true });
    if (!a?.view) return;
    applyAtlas(hide ? { ...a, view: { ...a.view, labels: "off", caption: "Which muscle is lit up?", attach: [], trace: [] } } : a);
  }

  function setAtlas(patch) {
    const v = viewerRef.current;
    const cur = stateRef.current;
    if (!v || !cur?.atlas) return;
    v.update({ atlas: { ...cur.atlas, ...patch } });
  }

  // Tap a structure: its name (and, for a muscle, its nerve supply and attachments) for everyone when the
  // lecturer taps; only on their own screen when a student taps.
  function handlePick(name) {
    if (!isLecturer && quizHide.current) return; // a question is open: the name is the answer
    const v = viewerRef.current;
    const cur = stateRef.current;
    const c = cur ? byId.get(cur.conceptId) : null;
    if (!v || !c?.atlas || !name) return;
    const st = atlasIndexRef.current?.structures.find((x) => x.name === name);
    const muscle = st?.system === "muscle";
    const f = muscle ? factFor(name, c.atlas.region) : null;
    const sysName = (c.atlas.systemLabels?.[st?.system] || ATLAS_SYSTEM_LABELS[st?.system] || "").toLowerCase();
    const caption = f ? `${name}: ${f.nerveText} (${f.roots})` : `${name}${st?.added ? " (added by Ossevia, reviewed)" : ""} (${sysName})`;
    const view = { focus: [name], attach: muscle ? [name] : [], trace: [], caption, landmarks: [] };
    if (isLecturer && docCtlRef.current) {
      // The note scrolls to where this structure is named (again: the next place). Students' notes do not move.
      docCtlRef.current
        .find(name)
        .then((r) => {
          if (!r) return;
          if (!r.total) say(`“${name.replace(/\s*\((left|right)\)$/i, "")}” is not named in the note.`, 3500);
          else say(`In the note: “${r.term}” (${r.i} of ${r.total}). Tap the structure again for the next place.`, 6000);
        })
        .catch(() => {});
    }
    if (isLecturer) v.update({ playing: false, atlas: { ...(cur.atlas || { systems: [] }), ...view, action: undefined, card: f?.id, exam: undefined, lesion: undefined, weak: [], numb: [], lesionSite: undefined } });
    else {
      v.setLocalAtlas(view);
      setMyPick(caption);
      setMyCard(f?.id || null);
    }
  }
  const pickRef = useRef(handlePick);
  pickRef.current = handlePick;
  const [mySide, setMySide] = useState(undefined); // student's own choice; undefined = follow the lecturer
  // Class quiz: the lecturer's panel, and (students) whether the structure on screen is the question, so tapping it
  // does not give the answer away.
  const [quizOn, setQuizOn] = useState(false);
  const quizHide = useRef(false);
  const onQuizHide = useCallback((h) => {
    quizHide.current = h;
  }, []);
  const share = useLecturerShare();
  const hasShare = !!share;
  const sideOn = isLecturer ? lecturerSide : (mySide ?? state?.side === true);
  const sideOnRef0 = useRef(false);
  sideOnRef0.current = sideOn;
  // How wide the note or slides are beside the model: the lecturer drags the divider (the width is kept by the
  // lecture page, so it is the same for the board and the note too); students follow.
  const lecturerSplit = clampSplit(splitProp);
  const split = clampSplit(isLecturer ? lecturerSplit : state?.split ?? 50);
  const splitSent = useRef(0);
  function changeSplit(v, final) {
    const n = clampSplit(v);
    onSplitChange?.(n, final);
    const now = Date.now();
    if (viewerRef.current && (final || now - splitSent.current > 120)) {
      splitSent.current = now;
      viewerRef.current.update({ split: n });
    }
  }
  // Stacked (slides above the model) only for students on narrow screens; lecturers get side by side.
  const stacked = sideOn && !isLecturer && !areaWide;

  // Lecturer: show the slides beside the model as soon as a share or the whiteboard is running.
  const hadShareRef = useRef(false);
  useEffect(() => {
    if (!isLecturer) return;
    const any = hasShare || boardOn || !!docState?.id;
    if (any && !hadShareRef.current) onSideChange?.(true);
    hadShareRef.current = any;
  }, [isLecturer, hasShare, boardOn, docState?.id, onSideChange]);
  // Lecturer: students follow the side-by-side choice.
  useEffect(() => {
    if (!isLecturer || !viewerRef.current || !stateRef.current) return;
    if ((stateRef.current.side === true) !== lecturerSide) viewerRef.current.update({ side: lecturerSide });
    if (sideOnRef0.current && stateRef.current.split !== lecturerSplit) viewerRef.current.update({ split: lecturerSplit });
  }, [isLecturer, lecturerSide, lecturerSplit, state]);

  // Narrow screens (phones): stack the side column under the model.
  const sideOnRef = useRef(sideOn);
  sideOnRef.current = sideOn;
  useEffect(() => {
    const el = shellRef.current;
    if (!el) return undefined;
    const area = el.parentElement;
    const ro = new ResizeObserver(() => {
      setCompact(el.clientWidth < 560 || (!sideOnRef.current && el.clientWidth < 760));
      if (area) setAreaWide(area.clientWidth >= 900);
    });
    ro.observe(el);
    if (area) ro.observe(area);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!stageRef.current || PACK_ISSUES.length) return undefined;
    let viewer;
    try {
      viewer = new MedVRViewer(stageRef.current, { registry: { ...demoRegistry, ...kineRegistry } });
    } catch (e) {
      // say which problem it is (stage 58e): WebGL switched off in the browser, or an error while the lab starts
      console.error("3D lab: the viewer could not start", e);
      setError(
        webglWorks()
          ? `The 3D lab hit an error while starting: ${errorWords(e)}. Press Try again; if it keeps happening, send this message to the platform team.`
          : "3D is switched off in this browser (WebGL). Close every browser window and open the browser again. If that does not help, switch on hardware acceleration in the browser's settings, or try another browser.",
      );
      return undefined;
    }
    viewerRef.current = viewer;
    const back = lastViewRef.current && byId.get(lastViewRef.current.conceptId) ? lastViewRef.current : null;
    lastViewRef.current = null;
    let lostTimer;
    const offs = [
      viewer.onPick((name) => pickRef.current(name)),
      // Stage 80: the graphics card was taken away. Chrome usually gives it back within a moment; if not, start the
      // 3D afresh with the same view. Several times in two minutes: say what to do instead of trying again and again.
      viewer.onContextLost((lost) => {
        clearTimeout(lostTimer);
        if (!lost) {
          setRestarting(false);
          return;
        }
        setRestarting(true);
        const now = Date.now();
        lossesRef.current = [...lossesRef.current.filter((t) => now - t < 120000), now];
        lostTimer = setTimeout(() => {
          setRestarting(false);
          if (lossesRef.current.length > 3) {
            setError("The computer's graphics card stopped the 3D several times. Close other tabs that play video or 3D, then press Try again. If it keeps happening, close every Chrome window and open Chrome again.");
            return;
          }
          setViewerTry((n) => n + 1);
        }, 2500);
      }),
      () => clearTimeout(lostTimer),
    ];
    if (isLecturer) {
      const sync = new LecturerSync(liveKitTransport(room), identity || "lecturer");
      syncRef.current = sync;
      offs.push(
        viewer.onChange((s) => {
          sync.publish(s);
          setState(s);
        })
      );
      const first = PACK.concepts[0];
      viewer
        .setState(
          back || {
            conceptId: first.id,
            layers: { ...defaultLayers(), ...(first.defaultLayers || {}) },
            opacity: 1,
            playing: false,
            labels: true,
            side: lecturerSide,
            split: lecturerSplit,
            camera: first.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
          },
          { concept: back ? byId.get(back.conceptId) : first }
        )
        .catch((e) => {
          console.error("3D lab: the lesson could not be loaded", e);
          setError(`This lesson could not be loaded: ${errorWords(e)}. Press Try again.`);
        });
      // Students who join or reconnect after the lab opened get the current view: when anyone joins, and every 15 s.
      const resend = () => sync.resend();
      const soon = () => setTimeout(resend, 1500); // a moment after someone joins, when they can receive
      room.on(RoomEvent.ParticipantConnected, soon);
      room.on(RoomEvent.Reconnected, resend);
      const beat = setInterval(resend, 15000);
      offs.push(() => {
        room.off(RoomEvent.ParticipantConnected, soon);
        room.off(RoomEvent.Reconnected, resend);
        clearInterval(beat);
        sync.close();
        sync.dispose();
      });
    } else {
      const sync = new StudentSync(
        liveKitTransport(room, { acceptFrom: fromLecturerOnly }),
        identity || "student",
        (s) => {
          const c = byId.get(s.conceptId);
          if (!c) return;
          viewer.setState(s, { remote: true, concept: c }).then(() => setState(s)).catch(() => {});
        },
        () => onHide?.(true)
      );
      syncRef.current = sync;
      if (back) viewer.setState(back, { remote: true, concept: byId.get(back.conceptId) }).then(() => setState(back)).catch(() => {});
      offs.push(
        viewer.onChange(() => {
          if (sync.following) {
            sync.explore();
            setFollowing(false);
          }
        }),
        () => sync.dispose()
      );
    }
    return () => {
      offs.forEach((f) => f());
      if (viewer.getState().conceptId) lastViewRef.current = viewer.getState(); // stage 80: put this view back if the 3D starts again
      viewer.dispose();
      viewerRef.current = null;
      syncRef.current = null;
    };
  }, [room, isLecturer, identity, byId, onHide, viewerTry]);

  // A view opened by the lecturer plays its movement once (one cycle, about 5 s; students see it too), then
  // rests until the lecturer presses Play. The physiology layer is put back as it was afterwards.
  const MOVE_ONCE_MS = 5030; // one abduction cycle in the shoulder models (2π / 1.25 s)
  const autoRef = useRef(null);
  function stopAutoPlay() {
    if (autoRef.current) clearTimeout(autoRef.current);
    autoRef.current = null;
  }
  function playOnce(c) {
    const v = viewerRef.current;
    stopAutoPlay();
    if (!isLecturer || !v || !c.layers.physiology) return;
    const before = v.getState();
    if (before.conceptId !== c.id || before.playing) return;
    const hadPhysiology = before.layers.physiology;
    v.update({ playing: true, layers: { physiology: true } });
    autoRef.current = setTimeout(() => {
      autoRef.current = null;
      const s = v.getState();
      if (s.conceptId !== c.id || !s.playing) return;
      v.update({ playing: false, playT: 0, layers: { physiology: hadPhysiology } });
    }, MOVE_ONCE_MS);
  }
  useEffect(() => stopAutoPlay, []);

  function showConcept(c, layers, atlasView, heard, startValues) {
    const v = viewerRef.current;
    if (!v) return Promise.resolve();
    stopAutoPlay();
    const next = {
      conceptId: c.id,
      layers: { ...defaultLayers(), ...(c.defaultLayers || {}), ...(layers || {}) },
      opacity: 1,
      playing: false,
      labels: labelsOn,
      side: isLecturer ? lecturerSide : state?.side,
      split: isLecturer ? lecturerSplit : state?.split,
      camera: c.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
      ...(c.atlas ? { atlas: { systems: c.atlas.systems, labels: "key", ...(atlasView || {}) } } : {}),
    };
    if (atlasView?.systems) next.atlas.systems = [...new Set([...c.atlas.systems, ...atlasView.systems])];
    for (const k of LAYER_KEYS) if (!c.layers[k]) next.layers[k] = false;
    return v
      .setState(next, { concept: c })
      .then(() => {
        // The sentence may choose the start values ("open-chain" starts with the tibia moving).
        const start = startValues && Object.keys(startValues).length ? startValues : presetValues(c, heard);
        if (start) v.update({ play: { ...playValues(c, v.getState()), ...start } });
        playOnce(c);
      })
      .catch((e) => {
        console.error("3D lab: the lesson could not be loaded", e);
        setError(`This lesson could not be loaded: ${errorWords(e)}. Press Try again.`);
      });
  }

  function acceptSuggestion() {
    const s = suggestion;
    const v = viewerRef.current;
    setSuggestion(null);
    if (!s || !v || !state) return;
    if (s.kind === "atlas") return applyAtlas(s);
    if (s.kind === "concept") showConcept(s.concept, s.layers);
    else if (s.kind === "layer") v.update({ layers: { ...state.layers, [s.layer]: s.on } });
    else if (s.kind === "layers") v.update({ layers: { ...state.layers, ...s.patch }, ...(s.play ? { playing: true } : {}) });
    else v.update({ playing: true, layers: { ...state.layers, physiology: true } });
  }

  function toggleLayer(k) {
    const v = viewerRef.current;
    if (!v || !state) return;
    v.update({ layers: { ...state.layers, [k]: !state.layers[k] } });
  }

  function togglePlay() {
    const v = viewerRef.current;
    if (!v || !state) return;
    stopAutoPlay(); // pressing Play or Pause takes over from the automatic play
    const start = !state.playing;
    if (concept?.atlas) {
      // Atlas: play the actions of the muscle in focus.
      if (start && !atlasMotion) return;
      if (start) playMuscle(atlasMotion);
      else v.update({ playing: false });
      return;
    }
    v.update({ playing: start, layers: start && concept?.layers.physiology ? { ...state.layers, physiology: true } : state.layers });
  }

  function resetMovement() {
    stopAutoPlay();
    viewerRef.current?.resetMovement();
  }

  // Typed phrases go through the same interpreter as speech, and are applied straight away.
  async function trigger(e) {
    e.preventDefault();
    const text = phrase.trim();
    if (!text) {
      setPhraseNote("Type a phrase first.");
      return;
    }
    setPhraseNote("Finding the right view...");
    const a = await askAtlas(text);
    if (a) {
      applyAtlas(a);
      setPhraseNote(a.text.replace(/^Show /, "Showing ").replace(/\?$/, "."));
      return;
    }
    let s = await interpret(text);
    if (!s) {
      // Typed on purpose: fall back to the closest concept by name even if it is already on screen.
      const c = matchConcept(PACK, text);
      if (c && c.id !== stateRef.current?.conceptId) {
        const pathology = /(clot|block|occlu|sublux|after stroke|hemipleg)/i.test(text);
        s = { kind: "concept", concept: c, layers: { medicine: pathology && !!c.layers.medicine, physiotherapy: pathology && !!c.layers.physiotherapy } };
      }
    }
    if (!s) {
      setPhraseNote("Nothing to change for that: the view already fits, or no concept in this pack matches.");
      return;
    }
    const v = viewerRef.current;
    const cur = stateRef.current;
    if (s.kind === "concept") showConcept(s.concept, s.layers);
    else if (v && cur && s.kind === "layer") v.update({ layers: { ...cur.layers, [s.layer]: s.on } });
    else if (v && cur && s.kind === "layers") v.update({ layers: { ...cur.layers, ...s.patch }, ...(s.play ? { playing: true } : {}) });
    else if (v && cur) v.update({ playing: true, layers: { ...cur.layers, physiology: true } });
    setPhraseNote(s.kind === "concept" ? `Showing "${s.concept.title}".` : "Done.");
  }

  // Where the slides and the lab sit: side by side (slides left), stacked (slides on top), or the lab alone.
  const HALF = `calc(${split}% + 4px)`;
  const sharePlace = stacked
    ? { position: "absolute", top: 8, left: 8, right: 8, height: "34%" }
    : { position: "absolute", top: 8, left: 8, right: `calc(${100 - split}% + 4px)`, bottom: CONTROL_BAR };
  const labPlace = !sideOn
    ? { top: 8, left: 8, right: 8 }
    : stacked
      ? { top: "calc(34% + 16px)", left: 8, right: 8 }
      : { top: 8, left: HALF, right: 8 };
  // Beside the slides the lab is one column: model, a short info row, then the controls.
  const single = sideOn || compact || !controlsOpen;
  const below = !single && panel.at === "below"; // stage 83: the explanation runs across under the 3D
  const shell = {
    position: "absolute",
    ...labPlace,
    bottom: CONTROL_BAR,
    zIndex: 15,
    display: "grid",
    gridTemplateColumns: single || below ? "minmax(0, 1fr)" : `minmax(0, 1fr) 6px ${panel.w}px`,
    gridTemplateRows: !controlsOpen
      ? "auto minmax(0, 1fr)"
      : sideOn
        ? "auto minmax(200px, 1fr) auto"
        : compact
          ? "auto minmax(320px, 60vh) auto auto"
          : below
            ? `auto minmax(200px, 1fr) 6px ${panel.h}px auto`
            : "auto minmax(260px, 1fr) auto",
    columnGap: single || below ? 8 : 4,
    rowGap: below ? 4 : 8,
    gap: 8,
    background: "var(--surface)",
    color: "var(--ink)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    boxShadow: "var(--shadow)",
    padding: 10,
    fontSize: 14,
    // Beside the slides, the model stays put and only the controls under it scroll (see below).
    overflow: compact && !sideOn && controlsOpen ? "auto" : "hidden",
    ...(fullScreen ? { inset: 0, top: 0, left: 0, right: 0, bottom: 0, borderRadius: 0, border: "none" } : {}),
  };

  const header = (
    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
      <strong>3D lab</strong>
      {/* stage 98: which version this is, so a phone that is behind can be spotted at a glance */}
      <span style={{ fontSize: 11, color: "var(--ink-soft)", whiteSpace: "nowrap" }} title={`Version ${BUILD}`}>
        v. {builtLabel()}
      </span>
      <span style={{ flex: 1, minWidth: 0, color: "var(--ink-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {concept ? concept.title : ""}
      </span>
      {concept && <span style={statusPill}>{STATUS_LABELS[effectiveStatus(concept)]}</span>}
      <TierPill concept={concept} />
      {isLecturer && (
        <button
          type="button"
          className="btn primary"
          style={hb}
          onClick={togglePlay}
          aria-pressed={!!state?.playing}
          disabled={concept?.atlas ? !atlasMotion && !state?.playing : !concept?.layers.physiology}
          title={
            concept?.atlas
              ? atlasMotion
                ? `Play the actions of ${MUSCLE_FACTS.find((f) => f.id === atlasMotion)?.label || "this muscle"}`
                : "Tap or name a muscle, then Play shows its movement"
              : concept?.layers.physiology
                ? ""
                : "This view has no movement"
          }
        >
          {state?.playing ? "❚❚ Pause" : (state?.playT ?? 0) > 0 ? "▶ Carry on" : "▶ Play movement"}
        </button>
      )}
      {isLecturer && (state?.playing || (state?.playT ?? 0) > 0) && (
        <button type="button" className="btn" style={hb} onClick={resetMovement} title="Stop and put the model back where the movement starts">
          ↺ Reset
        </button>
      )}
      {isLecturer && (
        <button type="button" className={quizOn ? "btn primary" : "btn"} style={hb} aria-pressed={quizOn} onClick={() => setQuizOn((v) => !v)} title="Ask the class a question; they answer on their own screens">
          Quiz
        </button>
      )}
      {isLecturer && !(identity === "study" && !getStudyLiveCode()) && (
        <button type="button" className={voiceOn ? "btn primary" : "btn"} style={hb} aria-pressed={voiceOn} onClick={() => setVoiceOn((v) => !v)}>
          {voiceOn ? "Voice on" : "Voice off"}
        </button>
      )}
      {isLecturer && (
        <button type="button" className="btn" style={hb} aria-pressed={sideOn} onClick={() => onSideChange?.(!sideOn)} title="Show your slides or whiteboard on the left, for everyone">
          {sideOn ? "3D only" : "Slides & notes"}
        </button>
      )}
      {isLecturer && sideOn && !stacked && (
        <span role="group" aria-label="Width of the note" style={{ display: "inline-flex", gap: 2 }}>
          {[["3D wide", 36], ["Equal", 50], ["Note wide", 70]].map(([label, v]) => (
            <button key={label} type="button" className="btn" style={hb} aria-pressed={Math.abs(split - v) < 4} onClick={() => changeSplit(v, true)} title={`Note ${v}% of the width`}>
              {label}
            </button>
          ))}
        </span>
      )}
      {!isLecturer && (state?.side || mySide) && (
        <button type="button" className="btn" style={hb} onClick={() => setMySide(!sideOn)}>
          {sideOn ? "3D only" : "Slides & notes"}
        </button>
      )}
      {isLecturer && (
        <button type="button" className="btn" style={hb} aria-pressed={labelsOn} onClick={() => viewerRef.current?.update({ labels: !labelsOn })}>
          {labelsOn ? "Hide labels" : "Show labels"}
        </button>
      )}
      {!isLecturer && (
        <button
          type="button"
          className="btn"
          style={hb}
          onClick={() => {
            const next = !(myLabels ?? labelsOn);
            setMyLabels(next);
            viewerRef.current?.setLocalLabels(next);
          }}
        >
          {(myLabels ?? labelsOn) ? "Hide labels" : "Show labels"}
        </button>
      )}
      <button type="button" className="btn" style={hb} aria-pressed={!controlsOpen} onClick={() => setControlsOpen((v) => !v)} title="Hide the controls to make the model bigger">
        {controlsOpen ? "Hide controls" : "Show controls"}
      </button>
      {identity === "study" ? null : isLecturer ? (
        <button type="button" className="btn" style={hb} onClick={onClose} title="Closes the 3D lab for everyone">Close</button>
      ) : (
        <button type="button" className="btn" style={hb} onClick={() => onHide?.(false)}>Minimise</button>
      )}
      {isLecturer && voiceOn && (
        <div style={{ flexBasis: "100%", display: "flex", flexDirection: "column", gap: 6 }} aria-live="polite">
          {suggestion ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: "var(--watch-soft)", border: "1px solid var(--watch)", borderRadius: 8, padding: "6px 10px" }}>
              <span style={{ fontSize: 13 }}>
                Heard "<em>{suggestion.heard}</em>". {suggestion.text}
              </span>
              <span style={{ flex: 1 }} />
              <button type="button" className="btn primary" onClick={acceptSuggestion}>Show</button>
              <button type="button" className="btn" style={hb} onClick={() => setSuggestion(null)}>Dismiss</button>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: listening || voiceStatus === "connecting" ? "var(--ink-soft)" : "var(--flag)" }}>
              {listening && heard ? `Last heard: "${heard.slice(-90)}"${thinking ? " · working out the view..." : ""}` : VOICE_NOTE[voiceStatus] || ""}
              {voiceStatus === "browser" && voiceWhy ? ` Varsitor's speech service: ${voiceWhy}` : ""}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const lesion = atlasSpec && state?.atlas?.lesion ? LESIONS.find((l) => l.id === state.atlas.lesion) : null;
  // The muscle card: the lecturer's (shared) or, for a student, the one they tapped themselves.
  const cardId = isLecturer ? state?.atlas?.card : myCard || state?.atlas?.card;
  const cardFact = atlasSpec && cardId ? MUSCLE_FACTS.find((f) => f.id === cardId && f.region === factRegion(atlasSpec.region)) || MUSCLE_FACTS.find((f) => f.id === cardId) : null;
  const stage = error ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start", maxWidth: 640 }}>
      <p style={{ color: "var(--flag)", margin: 0, fontSize: 13.5 }}>{error}</p>
      {!PACK_ISSUES.length && (
        <button type="button" className="btn" style={{ fontSize: 13 }} onClick={() => { setError(null); setViewerTry((n) => n + 1); }}>
          Try again
        </button>
      )}
    </div>
  ) : (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 0 }}>
      <div ref={stageRef} style={{ position: "absolute", inset: 0, borderRadius: 10, overflow: "hidden", background: "#0f1f22", touchAction: "none" }} />
      {restarting && (
        <div role="status" style={{ position: "absolute", inset: 0, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,31,34,0.88)", color: "#fff", fontSize: 14, zIndex: 3 }}>
          3D is restarting…
        </div>
      )}
      <div style={{ position: "absolute", left: "50%", bottom: 8, transform: "translateX(-50%)", display: "flex", gap: 4, zIndex: 2 }} role="group" aria-label="Zoom">
        {[
          ["+", "Zoom in", () => viewerRef.current?.zoomBy(0.7)],
          ["−", "Zoom out", () => viewerRef.current?.zoomBy(1.4)],
          ["⤢", "Fit the whole model", () => (concept?.atlas ? viewerRef.current?.frameAtlas() : concept?.camera && viewerRef.current?.flyTo(concept.camera))],
          [fullScreen ? "✕" : "⛶", fullScreen ? "Leave full screen" : "Full screen", toggleFullScreen],
        ].map(([t, label, fn]) => (
          <button key={label} type="button" onClick={fn} title={label} aria-label={label} style={zoomBtn}>
            {t}
          </button>
        ))}
      </div>
      {concept?.atlas && (isLecturer ? state?.atlas?.focus?.length > 0 || state?.atlas?.attach?.length > 0 || state?.atlas?.landmarks?.length > 0 : !!myPick) && (
        // Beside the names (they sit at the sides): one tap brings every structure back and fits the whole model.
        <button
          type="button"
          onClick={restoreAll}
          title="Show every structure again, as at the start"
          style={{ ...zoomBtn, position: "absolute", top: 8, right: 8, zIndex: 3, width: "auto", padding: "0 12px", fontSize: 13, fontWeight: 600 }}
        >
          ↺ Show all
        </button>
      )}
      {lesion && !cardFact && (
        <LesionCard
          lesion={lesion}
          small={cardSmall}
          onToggle={() => setCardSmall((x) => !x)}
          onPlay={isLecturer && motionOf(`lesion-${lesion.id}`) ? () => playMuscle(`lesion-${lesion.id}`) : null}
          onClose={isLecturer ? () => setAtlas({ lesion: undefined }) : null}
        />
      )}
      {cardFact && (
        <MuscleCard
          fact={cardFact}
          detail={detailFor(cardFact.id)}
          small={cardSmall}
          onToggle={() => setCardSmall((x) => !x)}
          onPlay={isLecturer && motionOf(cardFact.id) ? () => playMuscle(cardFact.id) : null}
          note={!motionOf(cardFact.id) ? MUSCLE_MOTIONS[cardFact.id]?.note : null}
          onClose={() => (isLecturer ? setAtlas({ card: undefined }) : setMyCard(null))}
        />
      )}
    </div>
  );

  function restoreAll() {
    const v = viewerRef.current;
    if (!v) return;
    if (isLecturer) {
      const cur = stateRef.current;
      if (cur?.atlas) v.update({ playing: false, atlas: { ...cur.atlas, focus: [], trace: [], attach: [], caption: undefined, action: undefined, landmarks: [], card: undefined, exam: undefined, lesion: undefined, weak: [], numb: [], lesionSite: undefined } });
    } else {
      v.setLocalAtlas(undefined);
      setMyPick(null);
      setMyCard(null);
    }
    setTimeout(() => v.frameAtlas(), 150);
  }

  // One muscle in focus: one tap for its nerve, blood supply or attachments (lecturer).
  const focusFact = atlasSpec && state?.atlas?.focus?.length ? factFor(state.atlas.focus[0], atlasSpec.region) : null;
  const ask = (q) => askAtlas(q).then((a) => a && applyAtlas(a));
  // A root examined: play its myotome (the key movement).
  const examLvl = state?.atlas?.exam;
  const myotome = examLvl ? motionOf(`myotome-${examLvl}`) : undefined;
  const examActions =
    isLecturer && examLvl ? (
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {myotome ? (
          <button type="button" className="btn primary" style={hb} onClick={() => playMuscle(myotome)} title={MUSCLE_MOTIONS[myotome].motions[0].label}>
            ▶ Play {examLvl} myotome
          </button>
        ) : (
          <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>{examLvl}: no limb movement to show for this level</span>
        )}
      </div>
    ) : null;
  const atlasActions =
    isLecturer && !examLvl && focusFact ? (
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn" style={hb} onClick={() => ask(`nerve to ${focusFact.label.split(" (")[0]}`)}>Nerve supply</button>
        <button type="button" className="btn" style={hb} onClick={() => ask(`blood supply of ${focusFact.label.split(" (")[0]}`)}>Blood supply</button>
        <button type="button" className="btn" style={hb} onClick={() => ask(`origin and insertion of ${focusFact.label.split(" (")[0]}`)}>Origin and insertion</button>
        {motionOf(focusFact.id) ? (
          <button type="button" className="btn primary" style={hb} onClick={() => playMuscle(focusFact.id)}>
            ▶ Movement
          </button>
        ) : MUSCLE_MOTIONS[focusFact.id]?.note ? (
          <span style={{ fontSize: 12, color: "var(--ink-soft)", alignSelf: "center" }}>{focusFact.label.split(" (")[0]}: {MUSCLE_MOTIONS[focusFact.id].note}</span>
        ) : null}
      </div>
    ) : null;
  const atlasSystems = atlasSpec && state?.atlas ? (
    <>
        {ATLAS_SYSTEMS.filter((k) => (k !== "organ" || atlasSpec.organs) && ((k !== "skin" && k !== "dermatome" && k !== "cutaneous") || atlasSpec.skin)).map((k) => {
          const on = state.atlas.systems.includes(k);
          return (
            <button key={k} type="button" style={chip(on)} aria-pressed={on} onClick={() => setAtlas({ systems: on ? state.atlas.systems.filter((x) => x !== k) : [...state.atlas.systems, k] })}>
              {atlasSpec.systemLabels?.[k] || ATLAS_SYSTEM_LABELS[k]}
            </button>
          );
        })}
    </>
  ) : null;
  const atlasExtras = atlasSpec && state?.atlas ? (
    <>
        {atlasSpec.limbControls !== false && <button type="button" style={chip(!!state.atlas.peel)} aria-pressed={!!state.atlas.peel} onClick={() => setAtlas({ peel: !state.atlas.peel })} title="Hide the outer (superficial) muscles to show the deep ones">
          Peel outer muscles
        </button>}
        {atlasSpec.limbControls !== false && atlasSpec.region !== "spine" && (
          <button
            type="button"
            style={chip(!!state.atlas.both)}
            aria-pressed={!!state.atlas.both}
            title="Show the left side too (a mirror image of the right)"
            onClick={() => {
              setAtlas({ both: !state.atlas.both });
              setTimeout(() => viewerRef.current?.frameAtlas(), 150);
            }}
          >
            Both sides
          </button>
        )}
        <span style={{ fontSize: 13, color: "var(--ink-soft)", marginLeft: 4 }}>Names:</span>
        {[["off", "Off"], ["key", "Main"], ["all", "All"]].map(([m, t]) => (
          <button key={m} type="button" style={chip((state.atlas.labels || "key") === m)} aria-pressed={(state.atlas.labels || "key") === m} onClick={() => setAtlas({ labels: m })}>
            {t}
          </button>
        ))}
        {(state.atlas.focus?.length > 0 || state.atlas.attach?.length > 0) && (
          <button type="button" className="btn" style={hb} onClick={() => setAtlas({ focus: [], trace: [], attach: [], caption: undefined, landmarks: [], card: undefined, exam: undefined, lesion: undefined, weak: [], numb: [], lesionSite: undefined })}>
            Clear focus
          </button>
        )}
    </>
  ) : null;

  const credits = PACK.credits?.length > 0 && (
    <p style={{ margin: 0, fontSize: 11, color: "var(--ink-soft)" }}>
      {PACK.credits.map((c) => (
        <span key={c.text} style={{ display: "block" }}>
          {c.url ? (
            <a href={c.url} target="_blank" rel="noreferrer">
              {c.text}
            </a>
          ) : (
            c.text
          )}
          . Licence: {c.licenceUrl ? <a href={c.licenceUrl} target="_blank" rel="noreferrer">{c.licence}</a> : c.licence}
        </span>
      ))}
      <span style={{ display: "block" }}>
        The 3D model files are shared under CC BY-SA 4.0:{" "}
        <a href="/medvr/MODELS-LICENCE.txt" target="_blank" rel="noreferrer">
          model licences and changes
        </a>
        . This does not apply to the Varsitor software.
      </span>
    </p>
  );
  // the short clinical implication for the concept on screen ("In the clinic"), under the caption
  const clinicalNote = concept?.clinical && !concept.atlas ? (
    <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--ink)", background: "var(--paper)", border: "1px solid var(--border)", borderLeft: "3px solid #0f766e", borderRadius: 6, padding: "5px 8px" }}>
      <strong style={{ color: "#0f766e" }}>In the clinic: </strong>
      {concept.clinical}
    </p>
  ) : null;
  const playPanel = concept?.play ? <PlayPanel concept={concept} state={state} viewerRef={viewerRef} canDrive={isLecturer} study={identity === "study"} /> : null;
  const side = sideOn ? (
    <aside style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <p style={{ margin: 0, color: "var(--ink-soft)", fontSize: 12.5 }}>
        {concept ? captionFor(concept, state, myPick) : isLecturer ? "Loading..." : "Waiting for the lecturer's view..."}
      </p>
      {clinicalNote}
      {examActions}
      {atlasActions}
      {playPanel}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {atlasSpec ? <AtlasKey inline legend={atlasSpec.legend} /> : isJointView(concept) ? <JointKey inline /> : <ViewKey inline viewerRef={viewerRef} conceptId={concept?.id} />}
        <Evidence concept={concept} state={state} extra={credits} />
      </div>
    </aside>
  ) : (
    <aside style={{ display: "flex", flexDirection: compact ? "row" : "column", flexWrap: compact ? "wrap" : "nowrap", gap: 10, minWidth: 0, minHeight: compact ? "auto" : 0, overflowY: compact ? "visible" : "auto" }}>
      {identity !== "study" && <LecturerCamera compact={compact} />}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minWidth: compact ? 200 : 0 }}>
        <p style={{ margin: 0, color: "var(--ink-soft)", fontSize: 13 }}>
          {concept ? captionFor(concept, state, myPick) : isLecturer ? "Loading..." : "Waiting for the lecturer's view..."}
        </p>
        {clinicalNote}
        {examActions}
        {atlasActions}
        {playPanel}
        {atlasSpec ? <AtlasKey legend={atlasSpec.legend} /> : isJointView(concept) ? <JointKey /> : <ViewKey viewerRef={viewerRef} conceptId={concept?.id} />}
        <Evidence concept={concept} state={state} />
        {credits}
      </div>
    </aside>
  );

  const toolbar = isLecturer ? (
    <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--ink-soft)" }}>
          View
          <select
            value={state?.conceptId || ""}
            onChange={(e) => {
              const c = byId.get(e.target.value);
              if (c) showConcept(c);
            }}
            style={{ maxWidth: 260, padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--paper)", color: "var(--ink)", fontSize: 13 }}
          >
            {shelvesInOrder(PACK.concepts).map((theme) => (
              <optgroup key={theme} label={theme}>
                {[...PACK.concepts.filter((c) => c.theme === theme), ...PACK.concepts.filter((c) => c.theme !== theme && (c.alsoOn || []).includes(theme))].map((c) => (
                  <option key={c.id} value={c.id}>{c.theme === theme ? c.title : `${c.title} (from ${String(c.theme).split(" · ")[0]})`}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {atlasSystems}
        {!atlasSpec && LAYER_KEYS.map((k, i) => {
          const has = !!concept?.layers[k];
          const on = !!state?.layers[k] && has;
          return (
            <button key={k} type="button" style={chip(on, !has)} aria-pressed={on} disabled={!has} title={has ? "" : "This concept has no content for this layer"} onClick={() => toggleLayer(k)}>
              {i + 1} {LAYER_LABELS[k]}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {atlasExtras}
        <label htmlFor="medvr-opacity" style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--ink-soft)", fontSize: 13, flex: "0 1 200px" }}>
          Opacity
          <input
            id="medvr-opacity"
            type="range"
            min="15"
            max="100"
            value={Math.round((state?.opacity ?? 1) * 100)}
            onChange={(e) => viewerRef.current?.update({ opacity: Number(e.target.value) / 100 })}
            style={{ flex: 1, minWidth: 60 }}
          />
        </label>
        <form onSubmit={trigger} style={{ display: "flex", gap: 6, flex: "1 1 240px", minWidth: 0 }}>
          <input
            id="medvr-phrase"
            value={phrase}
            onChange={(e) => {
              setPhrase(e.target.value);
              setPhraseNote("");
            }}
            placeholder={atlasSpec ? 'Ask, e.g. "nerve to deltoid", "origin of biceps"' : 'Type a phrase, e.g. "hemiplegic shoulder"'}
            aria-label="Type a phrase to pick the matching concept"
            style={{ flex: 1, minWidth: 0, padding: "6px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--paper)", color: "var(--ink)" }}
          />
          <button type="submit" className="btn">Show</button>
        </form>
      </div>
      {phraseNote && <p className="dash-sub" style={{ margin: 0, fontSize: 12 }}>{phraseNote}</p>}
    </div>
  ) : (
    <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button
        type="button"
        className={following ? "btn" : "btn primary"}
        onClick={() => {
          syncRef.current?.follow();
          setFollowing(true);
          viewerRef.current?.setLocalAtlas(undefined);
          setMyPick(null);
          setMyCard(null);
        }}
        disabled={following}
      >
        {following ? "Following the lecturer" : "Rejoin the lecturer's view"}
      </button>
      {myPick && (
        <button
          type="button"
          className="btn"
          style={hb}
          onClick={() => {
            viewerRef.current?.setLocalAtlas(undefined);
            setMyPick(null);
            setMyCard(null);
          }}
        >
          Clear my selection
        </button>
      )}
      <span className="dash-sub" style={{ fontSize: 12 }}>
        {atlasSpec ? "Drag to turn the model; tap any structure to see its name." : "Drag the model to explore on your own."}
      </span>
    </div>
  );

  return (
    <>
      {sideOn && (
        <SharePane
          style={sharePlace}
          isLecturer={isLecturer}
          boardOn={boardOn}
          share={share}
          docState={docState}
          onDoc={onDoc}
          lectureId={lectureId}
          attendanceId={attendanceId}
          onPageText={setPageText}
          noteViews={noteViews}
          onNoteView={runNoteView}
          noteMessage={noteMessage}
          noteTools={noteTools}
          onNoteTap={tapSentence}
          knownSentences={knownSentences}
          docCtlRef={docCtlRef}
        />
      )}
      {sideOn && isLecturer && !fullScreen && <SplitHandle split={split} onChange={changeSplit} bottom={CONTROL_BAR} />}
      {isLecturer && quizOn && <LecturerQuiz room={room} limb={atlasSpec?.region} onShow={quizShow} onClose={() => setQuizOn(false)} />}
      {!isLecturer && <StudentQuiz room={room} onHideName={onQuizHide} />}
      <section ref={shellRef} style={shell} aria-label="3D lab">
        {header}
        {/* stage 83b: the 3D always sits in this same box. Swapping the box on and off (opening notes, Hide controls)
            made React build a new, empty 3D area while the viewer kept drawing into the old one */}
        <div style={{ minWidth: 0, minHeight: 0, position: "relative", ...(single ? {} : { gridColumn: 1, gridRow: 2 }) }}>{stage}</div>
        {controlsOpen && !single && (
          // stage 83: the bar between the 3D and the explanation: drag to resize
          <div
            role="separator"
            aria-orientation={below ? "horizontal" : "vertical"}
            aria-label={below ? "Drag to make the explanation taller or shorter" : "Drag to make the explanation wider or narrower"}
            tabIndex={0}
            title="Drag to resize (double-click: back to the usual size)"
            style={{ gridColumn: below ? 1 : 2, gridRow: below ? 3 : 2, cursor: below ? "row-resize" : "col-resize", background: "var(--border)", borderRadius: 3, touchAction: "none" }}
            onDoubleClick={() => setPanel(below ? { h: 220 } : { w: 240 })}
            onKeyDown={(e) => {
              const d = e.key === "ArrowLeft" || e.key === "ArrowUp" ? 20 : e.key === "ArrowRight" || e.key === "ArrowDown" ? -20 : 0;
              if (!d) return;
              e.preventDefault();
              setPanel(below ? { h: panel.h + d } : { w: panel.w + d });
            }}
            onPointerDown={(e) => {
              const box = shellRef.current?.getBoundingClientRect();
              if (!box) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const move = (ev) => setPanel(below ? { h: box.bottom - ev.clientY - 60 } : { w: box.right - ev.clientX - 12 });
              const up = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
            }}
          />
        )}
        {panelDrag && (
          // stage 83: while the explanation's header is dragged, the two places it can go
          <>
            {[["right", { top: 52, right: 12, bottom: CONTROL_BAR, width: "24%" }, "Explanation on the right"], ["below", { left: 12, right: 12, bottom: 60, height: "30%" }, "Explanation below"]].map(([at, pos, words]) => (
              <div key={at} style={{ position: "absolute", ...pos, zIndex: 30, borderRadius: 10, border: `2px ${panelDrag === at ? "solid" : "dashed"} var(--signal, #b4842a)`, background: "rgba(180,132,42,0.18)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, pointerEvents: "none" }}>
                {words}
              </div>
            ))}
          </>
        )}
        {controlsOpen &&
          (sideOn ? (
            <div style={{ gridColumn: "1 / -1", maxHeight: "42vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, minHeight: 0 }}>
              {side}
              {toolbar}
            </div>
          ) : single ? (
            <>
              {side}
              {toolbar}
            </>
          ) : (
            <>
              <div style={{ gridColumn: below ? 1 : 3, gridRow: below ? 4 : 2, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                {/* stage 83: the explanation's header: drag it to the right or below; the button moves it without dragging */}
                <div
                  style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--ink-soft)", cursor: "grab", touchAction: "none", userSelect: "none", borderBottom: "1px solid var(--border)", paddingBottom: 4 }}
                  title="Drag to move the explanation to the right of the 3D or below it"
                  onPointerDown={(e) => {
                    if (e.target.closest("button")) return;
                    const box = shellRef.current?.getBoundingClientRect();
                    if (!box) return;
                    e.preventDefault();
                    let over = null;
                    setPanelDrag("none");
                    const move = (ev) => {
                      const x = (ev.clientX - box.left) / box.width, y = (ev.clientY - box.top) / box.height;
                      over = y > 0.62 ? "below" : x > 0.7 ? "right" : null;
                      setPanelDrag(over || "none");
                    };
                    const up = () => {
                      window.removeEventListener("pointermove", move);
                      window.removeEventListener("pointerup", up);
                      setPanelDrag(null);
                      if (over) setPanel({ at: over });
                    };
                    window.addEventListener("pointermove", move);
                    window.addEventListener("pointerup", up);
                  }}
                >
                  <span aria-hidden="true">⋮⋮</span>
                  <span style={{ flex: 1 }}>Explanation</span>
                  <button type="button" className="btn" style={{ fontSize: 12, padding: "2px 8px" }} onClick={() => setPanel({ at: below ? "right" : "below" })}>
                    {below ? "Move to the right" : "Move below"}
                  </button>
                </div>
                {below && <style>{".ossevia-below aside > div { display: block !important; columns: 2 280px; column-gap: 18px; } .ossevia-below aside > div > * { break-inside: avoid; margin: 0 0 10px; }"}</style>}
                <div className={below ? "ossevia-below" : undefined} style={below ? { minHeight: 0, overflowY: "auto" } : { minHeight: 0, flex: 1, display: "flex", flexDirection: "column" }}>{side}</div>
              </div>
              {toolbar}
            </>
          ))}
      </section>
    </>
  );
}
