import { useEffect, useMemo, useRef, useState } from "react";
import { Track } from "livekit-client";
import { VideoTrack, useRoomContext, useTracks } from "@livekit/components-react";
import { MedVRViewer } from "../medvr/core/viewer";
import { LecturerSync, StudentSync } from "../medvr/core/sync";
import { liveKitTransport, fromLecturerOnly, participantRole } from "../medvr/core/transports/livekit";
import { LAYER_KEYS, LAYER_LABELS, defaultLayers } from "../medvr/core/types";
import { STATUS_LABELS, effectiveStatus, matchConcept, validatePack } from "../medvr/core/conceptPack";
import { SuggestionGate, suggestFromSpeech } from "../medvr/core/voice";
import { startServiceVoice } from "./medvrVoiceService.js";
import { strokeShoulderPack } from "../medvr/packs/strokeShoulderPack";
import { demoRegistry } from "../medvr/packs/procedural";

// MedVR 3D lab inside a live lecture (loaded only when opened, so it costs nothing until used).
// Layout: the 3D model fills the lecture area; a side column holds the lecturer's camera (small), the
// caption, the colour key and the evidence; the controls sit in one toolbar under the model. Arrow labels
// are placed in the margins of the model view, never on muscle or bone.
// The lecturer drives the view; students follow it, or explore on their own and rejoin.
// Only small view messages travel over LiveKit (topic "medvr"); the 3D content is built on each device.
// Students accept MedVR messages only from the lecturer (role set by the server in the LiveKit token).

const PACKS = [strokeShoulderPack];
const PACK = PACKS[0];
const PACK_ISSUES = validatePack(PACK);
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
        .catch(() => {
          failures = 3; // not set up, refused or no microphone: use the browser for the rest of this lecture
          goBrowser();
        });
    };
    goService();
    return () => {
      cancelled = true;
      if (stop) stop();
    };
  }, [enabled, lectureId, terms]);
  return status;
}

// Words the speech service should expect (vocabulary hints): every concept's trigger phrases.
const VOICE_TERMS = [...new Set(PACK.concepts.flatMap((c) => c.triggers))];

const VOICE_NOTE = {
  connecting: "Connecting to the speech service...",
  service: "Listening to your microphone only, through Varsitor's speech service; students are not listened to. Suggestions appear here, only for you.",
  browser: "Listening to your microphone only. Your speech is turned into text by your browser's speech service (Google or Microsoft); students are not listened to. Suggestions appear here, only for you.",
  unsupported: "Voice needs Chrome or Edge. In this browser, type a phrase in the box below instead.",
  blocked: "The browser did not allow speech recognition. Allow the microphone for this site, then switch voice on again.",
};

function captionFor(concept, state) {
  if (!concept || !state) return "";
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

// What the arrow colours mean, always visible beside the model.
function ColourKey() {
  const row = { display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 };
  const swatch = (c, dashed) => (
    <span
      aria-hidden="true"
      style={{ width: 22, height: 0, borderTop: `3px ${dashed ? "dashed" : "solid"} ${c}`, flexShrink: 0 }}
    />
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={sectionLabel}>Arrow key</div>
      <div style={row}>{swatch("#dc2626")} Load (weight of the arm)</div>
      <div style={row}>{swatch("#16a34a")} Support holding the head</div>
      <div style={row}>{swatch("#94a3b8", true)} Support that is lost</div>
      <div style={row}>{swatch("#9b5de5")} Movement of the head</div>
    </div>
  );
}

function Evidence({ concept, state }) {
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

export default function MedVRLab({ role, identity, lectureId, onClose, onHide }) {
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
  const isLecturer = role === "lecturer"; // declared before the voice hook, which needs it
  const [myLabels, setMyLabels] = useState(undefined); // student's own choice; undefined = follow the lecturer
  // Voice (lecturer only, Suggest mode): what was heard, and one pending suggestion to accept or dismiss.
  const [voiceOn, setVoiceOn] = useState(false);
  const [heard, setHeard] = useState("");
  const [suggestion, setSuggestion] = useState(null);
  const gateRef = useRef(new SuggestionGate());
  const stateRef = useRef(null);
  stateRef.current = state;
  const voiceStatus = useVoice(
    isLecturer && voiceOn,
    (phrase) => {
      setHeard(phrase.trim());
      const s = suggestFromSpeech(PACK, phrase, stateRef.current);
      if (s && gateRef.current.allow(s)) setSuggestion(s);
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
  const byId = useMemo(() => new Map(PACK.concepts.map((c) => [c.id, c])), []);
  const concept = state ? byId.get(state.conceptId) : null;
  const labelsOn = state?.labels !== false;

  // Narrow screens (phones): stack the side column under the model.
  useEffect(() => {
    const el = shellRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setCompact(el.clientWidth < 760));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!stageRef.current || PACK_ISSUES.length) return undefined;
    let viewer;
    try {
      viewer = new MedVRViewer(stageRef.current, { registry: demoRegistry });
    } catch {
      setError("3D isn't available in this browser (WebGL is switched off or not supported).");
      return undefined;
    }
    viewerRef.current = viewer;
    const offs = [];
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
          {
            conceptId: first.id,
            layers: { ...defaultLayers(), ...(first.defaultLayers || {}) },
            opacity: 1,
            playing: false,
            labels: true,
            camera: first.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
          },
          { concept: first }
        )
        .catch(() => setError("This concept could not be loaded."));
      offs.push(() => {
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
      viewer.dispose();
      viewerRef.current = null;
      syncRef.current = null;
    };
  }, [room, isLecturer, identity, byId, onHide]);

  function showConcept(c, layers) {
    const v = viewerRef.current;
    if (!v) return;
    const next = {
      conceptId: c.id,
      layers: { ...defaultLayers(), ...(c.defaultLayers || {}), ...(layers || {}) },
      opacity: 1,
      playing: false,
      labels: labelsOn,
      camera: c.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
    };
    for (const k of LAYER_KEYS) if (!c.layers[k]) next.layers[k] = false;
    v.setState(next, { concept: c }).catch(() => setError("This concept could not be loaded."));
  }

  function acceptSuggestion() {
    const s = suggestion;
    const v = viewerRef.current;
    setSuggestion(null);
    if (!s || !v || !state) return;
    if (s.kind === "concept") showConcept(s.concept, s.layers);
    else if (s.kind === "layer") v.update({ layers: { ...state.layers, [s.layer]: s.on } });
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
    const start = !state.playing;
    v.update({ playing: start, layers: start && concept?.layers.physiology ? { ...state.layers, physiology: true } : state.layers });
  }

  function trigger(e) {
    e.preventDefault();
    const text = phrase.trim();
    if (!text) {
      setPhraseNote("Type a phrase first.");
      return;
    }
    const c = matchConcept(PACK, text);
    if (!c) {
      setPhraseNote("No concept in this pack matches that, so the view stays as it is.");
      return;
    }
    const pathology = /(clot|block|occlu|sublux|after stroke|hemipleg)/i.test(text);
    showConcept(c, { medicine: pathology && !!c.layers.medicine, physiotherapy: pathology && !!c.layers.physiotherapy });
    setPhraseNote(`Showing "${c.title}".`);
  }

  const shell = {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    bottom: CONTROL_BAR,
    zIndex: 15,
    display: "grid",
    gridTemplateColumns: compact ? "minmax(0, 1fr)" : "minmax(0, 1fr) 240px",
    gridTemplateRows: compact ? "auto 420px auto auto" : "auto minmax(0, 1fr) auto",
    gap: 8,
    background: "var(--surface)",
    color: "var(--ink)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    boxShadow: "var(--shadow)",
    padding: 10,
    fontSize: 14,
    overflow: compact ? "auto" : "hidden",
  };

  const header = (
    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
      <strong>3D lab</strong>
      <span style={{ flex: 1, minWidth: 0, color: "var(--ink-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {concept ? concept.title : ""}
      </span>
      {concept && <span style={statusPill}>{STATUS_LABELS[effectiveStatus(concept)]}</span>}
      {isLecturer && (
        <button type="button" className={voiceOn ? "btn primary" : "btn"} aria-pressed={voiceOn} onClick={() => setVoiceOn((v) => !v)}>
          {voiceOn ? "Voice on" : "Voice off"}
        </button>
      )}
      {isLecturer && (
        <button type="button" className="btn" aria-pressed={labelsOn} onClick={() => viewerRef.current?.update({ labels: !labelsOn })}>
          {labelsOn ? "Hide labels" : "Show labels"}
        </button>
      )}
      {!isLecturer && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            const next = !(myLabels ?? labelsOn);
            setMyLabels(next);
            viewerRef.current?.setLocalLabels(next);
          }}
        >
          {(myLabels ?? labelsOn) ? "Hide labels" : "Show labels"}
        </button>
      )}
      {isLecturer ? (
        <button type="button" className="btn" onClick={onClose}>Close for everyone</button>
      ) : (
        <button type="button" className="btn" onClick={() => onHide?.(false)}>Minimise</button>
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
              <button type="button" className="btn" onClick={() => setSuggestion(null)}>Dismiss</button>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: listening || voiceStatus === "connecting" ? "var(--ink-soft)" : "var(--flag)" }}>
              {listening && heard ? `Last heard: "${heard.slice(-90)}"` : VOICE_NOTE[voiceStatus] || ""}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const stage = error ? (
    <p style={{ color: "var(--flag)", margin: 0 }}>{error}</p>
  ) : (
    <div ref={stageRef} style={{ position: "relative", width: "100%", height: "100%", minHeight: 0, borderRadius: 10, overflow: "hidden", background: "#0f1f22", touchAction: "none" }} />
  );

  const side = (
    <aside style={{ display: "flex", flexDirection: compact ? "row" : "column", flexWrap: compact ? "wrap" : "nowrap", gap: 10, minWidth: 0, minHeight: compact ? "auto" : 0, overflowY: compact ? "visible" : "auto" }}>
      <LecturerCamera compact={compact} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minWidth: compact ? 200 : 0 }}>
        <p style={{ margin: 0, color: "var(--ink-soft)", fontSize: 13 }}>
          {concept ? captionFor(concept, state) : isLecturer ? "Loading..." : "Waiting for the lecturer's view..."}
        </p>
        <ColourKey />
        <Evidence concept={concept} state={state} />
        {PACK.credits?.length > 0 && (
          <p style={{ margin: 0, fontSize: 11, color: "var(--ink-soft)" }}>
            {PACK.credits.map((c) => (
              <span key={c.text} style={{ display: "block" }}>
                {c.text} Licence: {c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.licence}</a> : c.licence}
              </span>
            ))}
          </p>
        )}
      </div>
    </aside>
  );

  const toolbar = isLecturer ? (
    <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }} role="group" aria-label="Concepts">
        {PACK.concepts.map((c) => (
          <button key={c.id} type="button" style={chip(state?.conceptId === c.id)} aria-pressed={state?.conceptId === c.id} onClick={() => showConcept(c)}>
            {c.title}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {LAYER_KEYS.map((k, i) => {
          const has = !!concept?.layers[k];
          const on = !!state?.layers[k] && has;
          return (
            <button key={k} type="button" style={chip(on, !has)} aria-pressed={on} disabled={!has} title={has ? "" : "This concept has no content for this layer"} onClick={() => toggleLayer(k)}>
              {i + 1} {LAYER_LABELS[k]}
            </button>
          );
        })}
        <button type="button" className="btn" onClick={togglePlay} aria-pressed={!!state?.playing}>
          {state?.playing ? "Pause movement" : "Play movement"}
        </button>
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
            placeholder='Type a phrase, e.g. "hemiplegic shoulder"'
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
        }}
        disabled={following}
      >
        {following ? "Following the lecturer" : "Rejoin the lecturer's view"}
      </button>
      <span className="dash-sub" style={{ fontSize: 12 }}>Drag the model to explore on your own.</span>
    </div>
  );

  return (
    <section ref={shellRef} style={shell} aria-label="3D lab">
      {header}
      {stage}
      {side}
      {toolbar}
    </section>
  );
}
