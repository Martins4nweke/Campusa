import { useEffect, useMemo, useRef, useState } from "react";
import { useRoomContext } from "@livekit/components-react";
import { MedVRViewer } from "../medvr/core/viewer";
import { LecturerSync, StudentSync } from "../medvr/core/sync";
import { liveKitTransport, fromLecturerOnly } from "../medvr/core/transports/livekit";
import { LAYER_KEYS, LAYER_LABELS, defaultLayers } from "../medvr/core/types";
import { STATUS_LABELS, effectiveStatus, matchConcept, validatePack } from "../medvr/core/conceptPack";
import { strokeShoulderPack } from "../medvr/packs/strokeShoulderPack";
import { demoRegistry } from "../medvr/packs/procedural";

// MedVR 3D lab inside a live lecture (loaded only when opened, so it costs nothing until used).
// The lecturer drives the view; students follow it, or explore on their own and rejoin.
// Only small view messages travel over LiveKit (topic "medvr"); the 3D content is built on each device.
// Students accept MedVR messages only from the lecturer (role set by the server in the LiveKit token).

const PACKS = [strokeShoulderPack];
const PACK = PACKS[0];
const PACK_ISSUES = validatePack(PACK);

const panel = {
  position: "absolute",
  top: 8,
  right: 8,
  bottom: 8,
  width: "min(560px, calc(100% - 16px))",
  zIndex: 15,
  display: "flex",
  flexDirection: "column",
  gap: 10,
  background: "var(--surface)",
  color: "var(--ink)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  boxShadow: "var(--shadow)",
  padding: 12,
  overflowY: "auto",
  fontSize: 14,
};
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
});
const label = { fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--ink-soft)" };
const statusPill = {
  display: "inline-block",
  fontSize: 12,
  fontWeight: 600,
  padding: "2px 10px",
  borderRadius: 999,
  background: "var(--signal-soft)",
  color: "var(--ink)",
};

function captionFor(concept, state) {
  if (!concept || !state) return "";
  const on = LAYER_KEYS.filter((k) => state.layers[k] && concept.layers[k]?.caption);
  const top = on[on.length - 1];
  return top ? concept.layers[top].caption : concept.title;
}

function Evidence({ concept, state }) {
  const [open, setOpen] = useState(false);
  if (!concept || !state) return null;
  const claims = concept.claims.filter((c) => state.layers[c.layer]);
  return (
    <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
      <button type="button" className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={{ fontSize: 13 }}>
        Evidence ({claims.length}) <span style={{ ...statusPill, marginLeft: 6 }}>{STATUS_LABELS[effectiveStatus(concept)]}</span>
      </button>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          {claims.length === 0 && <p className="dash-sub">Switch on a layer to see the claims and sources behind it.</p>}
          {claims.map((cl) => (
            <p key={cl.id} style={{ margin: 0 }}>
              <strong>{LAYER_LABELS[cl.layer]}:</strong> {cl.text}
              <span style={{ display: "block", fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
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

export default function MedVRLab({ role, identity, onClose, onHide }) {
  const room = useRoomContext();
  const stageRef = useRef(null);
  const viewerRef = useRef(null);
  const syncRef = useRef(null);
  const [state, setState] = useState(null);
  const [following, setFollowing] = useState(true);
  const [phrase, setPhrase] = useState("");
  const [phraseNote, setPhraseNote] = useState("");
  const [error, setError] = useState(PACK_ISSUES.length ? "This concept pack failed its checks and can't be shown." : null);
  const isLecturer = role === "lecturer";
  const byId = useMemo(() => new Map(PACK.concepts.map((c) => [c.id, c])), []);
  const concept = state ? byId.get(state.conceptId) : null;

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
          { conceptId: first.id, layers: defaultLayers(), opacity: 1, playing: false, camera: first.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] } },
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
      camera: c.camera || { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
    };
    for (const k of LAYER_KEYS) if (!c.layers[k]) next.layers[k] = false;
    v.setState(next, { concept: c }).catch(() => setError("This concept could not be loaded."));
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

  return (
    <section style={panel} aria-label="3D lab">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <strong style={{ flex: 1, minWidth: 0 }}>3D lab</strong>
        {concept && <span style={statusPill}>{STATUS_LABELS[effectiveStatus(concept)]}</span>}
        {isLecturer ? (
          <button type="button" className="btn" onClick={onClose}>Close for everyone</button>
        ) : (
          <button type="button" className="btn" onClick={() => onHide?.(false)}>Minimise</button>
        )}
      </div>
      {error ? (
        <p style={{ color: "var(--flag)", margin: 0 }}>{error}</p>
      ) : (
        <div
          ref={stageRef}
          style={{ position: "relative", width: "100%", aspectRatio: "4 / 3", maxWidth: "100%", borderRadius: 10, overflow: "hidden", background: "#0f1f22", touchAction: "none", flexShrink: 0 }}
        />
      )}
      <p style={{ margin: 0, color: "var(--ink-soft)", minHeight: 20 }}>
        {concept ? captionFor(concept, state) : isLecturer ? "Loading..." : "Waiting for the lecturer's view..."}
      </p>

      {!isLecturer && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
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
      )}

      {isLecturer && (
        <>
          <div style={label}>Concept</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {PACK.concepts.map((c) => (
              <button key={c.id} type="button" style={chip(state?.conceptId === c.id)} aria-pressed={state?.conceptId === c.id} onClick={() => showConcept(c)}>
                {c.title}
              </button>
            ))}
          </div>
          <div style={label}>Layers</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {LAYER_KEYS.map((k, i) => {
              const has = !!concept?.layers[k];
              const on = !!state?.layers[k] && has;
              return (
                <button
                  key={k}
                  type="button"
                  style={chip(on, !has)}
                  aria-pressed={on}
                  disabled={!has}
                  title={has ? "" : "This concept has no content for this layer"}
                  onClick={() => toggleLayer(k)}
                >
                  {i + 1} {LAYER_LABELS[k]}
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={togglePlay} aria-pressed={!!state?.playing}>
              {state?.playing ? "Pause movement" : "Play movement"}
            </button>
            <label htmlFor="medvr-opacity" style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 180px", color: "var(--ink-soft)", fontSize: 13 }}>
              Anatomy opacity
              <input
                id="medvr-opacity"
                type="range"
                min="15"
                max="100"
                value={Math.round((state?.opacity ?? 1) * 100)}
                onChange={(e) => viewerRef.current?.update({ opacity: Number(e.target.value) / 100 })}
                style={{ flex: 1 }}
              />
            </label>
          </div>
          <form onSubmit={trigger} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              id="medvr-phrase"
              className="input"
              value={phrase}
              onChange={(e) => {
                setPhrase(e.target.value);
                setPhraseNote("");
              }}
              placeholder='e.g. "a clot in the middle cerebral artery"'
              aria-label="Type a phrase to pick the matching concept"
              style={{ flex: "1 1 200px", minWidth: 0, padding: "6px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--paper)", color: "var(--ink)" }}
            />
            <button type="submit" className="btn">Show</button>
          </form>
          {phraseNote && <p className="dash-sub" style={{ margin: 0, fontSize: 12 }}>{phraseNote}</p>}
          <p className="dash-sub" style={{ margin: 0, fontSize: 12 }}>
            Students see what you show. Placeholder models; every concept is labelled Illustrative until reviewed.
          </p>
        </>
      )}
      <Evidence concept={concept} state={state} />
      {PACK.credits?.length > 0 && (
        <p style={{ margin: 0, fontSize: 11.5, color: "var(--ink-soft)" }}>
          {PACK.credits.map((c) => (
            <span key={c.text} style={{ display: "block" }}>
              {c.text} Licence:{" "}
              {c.url ? (
                <a href={c.url} target="_blank" rel="noreferrer">{c.licence}</a>
              ) : (
                c.licence
              )}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
