import { useEffect, useRef, useState } from "react";
import { playValues } from "../medvr/core/types";

// Playable concepts in the 3D lab: the model tier, the controls (sliders, switches, choices), the live numbers
// measured on the model, and predict-then-reveal.
// Who drives: in a live lecture only the lecturer changes the controls and asks or reveals a prediction; students
// see the same numbers, answer the prediction on their own screen and can still turn and zoom the model.
// In Study everyone drives their own lab, and must choose an answer before the reveal.

const TIER = {
  real: { text: "Real model", bg: "var(--verify-soft, #dcfce7)", fg: "var(--verify, #15803d)" },
  simplified: { text: "Simplified model", bg: "var(--watch-soft, #fef3c7)", fg: "var(--watch, #b45309)" },
};
const TONE = { ok: "var(--verify, #15803d)", warn: "var(--watch, #b45309)", bad: "var(--flag, #b91c1c)" };

export function TierPill({ concept }) {
  const t = concept?.play && TIER[concept.play.tier];
  if (!t) return null;
  return (
    <span title={concept.play.tierNote} style={{ fontSize: 11.5, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: t.bg, color: t.fg, whiteSpace: "nowrap" }}>
      {t.text}
    </span>
  );
}

function rangeOf(ctl, values) {
  const r = ctl.rangeBy?.ranges?.[String(values[ctl.rangeBy.control])];
  return r ? { min: r[0], max: r[1] } : { min: ctl.min ?? 0, max: ctl.max ?? 100 };
}

const label = { fontSize: 12.5, color: "var(--ink-soft)", display: "flex", justifyContent: "space-between", gap: 8 };
const chipBtn = (on, off) => ({
  border: "1px solid var(--border)",
  borderRadius: 999,
  padding: "4px 10px",
  fontSize: 12.5,
  cursor: off ? "default" : "pointer",
  background: on ? "var(--verify)" : "var(--paper)",
  color: on ? "#fff" : "var(--ink)",
  opacity: off && !on ? 0.6 : 1,
});

// A small graph under a number: one or more lines, the current point, and short marks (e.g. the end of range).
function Curve({ c }) {
  const W = 260, H = 110, L = 30, R = 8, T = 8, B = 26;
  const y0 = c.yMin ?? 0;
  const sx = (x) => L + ((x - c.xMin) / (c.xMax - c.xMin || 1)) * (W - L - R);
  const sy = (y) => H - B - ((Math.min(c.yMax, Math.max(y0, y)) - y0) / (c.yMax - y0 || 1)) * (H - B - T);
  const tick = (a, b) => [a, (a + b) / 2, b].map((v) => Math.round(v * 10) / 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={c.title} style={{ flexBasis: "100%", marginTop: 4, maxWidth: 340 }}>
      <line x1={L} y1={T} x2={L} y2={H - B} stroke="var(--border)" />
      <line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke="var(--border)" />
      {tick(c.xMin, c.xMax).map((x) => (
        <text key={`x${x}`} x={sx(x)} y={H - B + 10} fontSize="8.5" textAnchor="middle" fill="var(--ink-soft)">
          {x}
        </text>
      ))}
      {tick(y0, c.yMax).map((y) => (
        <text key={`y${y}`} x={L - 3} y={sy(y) + 3} fontSize="8.5" textAnchor="end" fill="var(--ink-soft)">
          {y}
        </text>
      ))}
      <text x={(L + W - R) / 2} y={H - 3} fontSize="9" textAnchor="middle" fill="var(--ink-soft)">
        {c.x}
      </text>
      <text x={9} y={(T + H - B) / 2} fontSize="9" textAnchor="middle" fill="var(--ink-soft)" transform={`rotate(-90 9 ${(T + H - B) / 2})`}>
        {c.y}
      </text>
      {(c.marks || []).map((m) => (
        <g key={`m${m.label}`}>
          <line x1={sx(m.x)} y1={T} x2={sx(m.x)} y2={H - B} stroke="var(--ink-soft)" strokeDasharray="2 2" strokeWidth="0.8" />
          <text x={sx(m.x) + 2} y={T + 7} fontSize="8" fill="var(--ink-soft)">
            {m.label}
          </text>
        </g>
      ))}
      {c.series.map((s) => (
        <polyline key={s.label} points={s.points.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="1.8" strokeDasharray={s.dashed ? "4 3" : undefined} />
      ))}
      {c.series.length > 1 &&
        c.series.map((s, i) => (
          <text key={`k${s.label}`} x={W - R} y={T + 8 + i * 10} fontSize="8.5" textAnchor="end" fill={s.color}>
            {s.label}
          </text>
        ))}
      {c.at && <circle cx={sx(c.at[0])} cy={sy(c.at[1])} r="3.6" fill="var(--ink)" stroke="#fff" strokeWidth="1.2" />}
    </svg>
  );
}

export default function PlayPanel({ concept, state, viewerRef, canDrive, study }) {
  const play = concept?.play;
  const [readouts, setReadouts] = useState([]);
  const [myAnswer, setMyAnswer] = useState({}); // "<concept>:<question>" -> option index (this screen only)
  const [noteOpen, setNoteOpen] = useState(false);
  const tween = useRef(0);

  // live numbers: read from the model a few times a second (they change while it plays)
  useEffect(() => {
    if (!play) return undefined;
    const tick = () => {
      const r = viewerRef.current?.readouts?.() || [];
      setReadouts((old) => (JSON.stringify(old) === JSON.stringify(r) ? old : r));
    };
    tick();
    const t = setInterval(tick, 180);
    return () => clearInterval(t);
  }, [play, viewerRef, concept?.id]);
  useEffect(() => () => cancelAnimationFrame(tween.current), []);

  if (!play) return null;
  const values = playValues(concept, state);
  const v = viewerRef.current;
  const set = (patch) => {
    if (!canDrive || !v) return;
    cancelAnimationFrame(tween.current);
    v.update({ play: { ...playValues(concept, v.getState()), ...patch }, ...(v.getState().playing ? { playing: false } : {}) });
  };
  const changeChoice = (ctl, val) => {
    const patch = { [ctl.id]: val };
    // a slider whose range follows this choice goes back to 0 (inside the new range)
    for (const c of play.controls) if (c.rangeBy?.control === ctl.id) patch[c.id] = 0;
    set(patch);
  };

  // move numeric controls smoothly to their reveal values (about 1.6 s), others at once
  const moveTo = (target) => {
    if (!v) return;
    cancelAnimationFrame(tween.current);
    const from = playValues(concept, v.getState());
    const now = { ...from };
    for (const [k, val] of Object.entries(target)) if (typeof val !== "number") now[k] = val;
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / 1600);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const next = { ...now };
      for (const [key, val] of Object.entries(target)) if (typeof val === "number") next[key] = Math.round((Number(from[key]) + (val - Number(from[key])) * e) * 10) / 10;
      v.update({ play: next, playing: false });
      if (k < 1) tween.current = requestAnimationFrame(step);
    };
    step();
  };

  const q = state?.predict && play.predict?.[state.predict.i];
  const qKey = q ? `${concept.id}:${state.predict.i}` : "";
  const mine = q ? myAnswer[qKey] : undefined;
  const ask = (i) => {
    const pq = play.predict[i];
    setMyAnswer((m) => ({ ...m, [`${concept.id}:${i}`]: undefined }));
    v?.update({ predict: { i, revealed: false }, playing: false, play: { ...playValues(concept, v.getState()), ...(pq.setup || {}) } });
  };
  const reveal = () => {
    v?.update({ predict: { i: state.predict.i, revealed: true } });
    if (q.reveal) setTimeout(() => moveTo(q.reveal), 50);
  };
  const close = () => v?.update({ predict: undefined });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setNoteOpen((o) => !o)} style={{ border: "none", background: "none", color: "var(--ink-soft)", fontSize: 12, cursor: "pointer", padding: 0, textDecoration: "underline" }}>
          {noteOpen ? "Hide the note" : "About this model"}
        </button>
      </div>
      {noteOpen && <p style={{ margin: 0, fontSize: 12, color: "var(--ink-soft)" }}>{play.tierNote}</p>}

      {q && (
        <div style={{ border: "1px solid var(--watch)", background: "var(--watch-soft)", borderRadius: 8, padding: 8, display: "flex", flexDirection: "column", gap: 6 }} aria-live="polite">
          <strong style={{ fontSize: 13 }}>Predict first</strong>
          <span style={{ fontSize: 13 }}>{q.question}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {q.options.map((o, i) => {
              const revealed = state.predict.revealed;
              const right = revealed && i === q.answer;
              const wrongMine = revealed && i === mine && i !== q.answer;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={revealed}
                  onClick={() => setMyAnswer((m) => ({ ...m, [qKey]: i }))}
                  style={{
                    textAlign: "left",
                    fontSize: 12.5,
                    padding: "5px 8px",
                    borderRadius: 6,
                    cursor: revealed ? "default" : "pointer",
                    border: `1.5px solid ${right ? TONE.ok : wrongMine ? TONE.bad : mine === i ? "var(--ink)" : "var(--border)"}`,
                    background: right ? "#dcfce7" : wrongMine ? "#fee2e2" : "var(--paper)",
                    color: "var(--ink)",
                  }}
                >
                  {mine === i ? "● " : "○ "}
                  {o}
                  {right ? " ✓" : wrongMine ? " ✗" : ""}
                </button>
              );
            })}
          </div>
          {state.predict.revealed ? (
            <>
              <span style={{ fontSize: 12.5 }}>
                {mine === undefined ? "" : mine === q.answer ? "You were right. " : "Not this time. "}
                {q.explain}
              </span>
              {canDrive && (
                <button type="button" className="btn" style={{ fontSize: 12.5, padding: "4px 10px", alignSelf: "flex-start" }} onClick={close}>
                  Close the question
                </button>
              )}
            </>
          ) : canDrive ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" className="btn primary" style={{ fontSize: 12.5, padding: "4px 10px" }} disabled={study && mine === undefined} onClick={reveal}>
                Reveal and play
              </button>
              <button type="button" className="btn" style={{ fontSize: 12.5, padding: "4px 10px" }} onClick={close}>
                Cancel
              </button>
              {study && mine === undefined && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Choose an answer first.</span>}
            </div>
          ) : (
            <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>{mine === undefined ? "Choose your answer. The lecturer will reveal it." : "Answer chosen. Wait for the reveal."}</span>
          )}
        </div>
      )}
      {!q && canDrive && play.predict?.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>Predict:</span>
          {play.predict.map((pq, i) => (
            <button key={pq.question} type="button" style={chipBtn(false)} title={pq.question} onClick={() => ask(i)}>
              Question {i + 1}
            </button>
          ))}
        </div>
      )}

      {play.controls.map((ctl) => {
        const val = values[ctl.id];
        if (ctl.showWhen && String(values[ctl.showWhen.control]) !== ctl.showWhen.value) return null; // stage 83
        // stage 63b: say plainly when a control changes the numbers only, or acts only with another setting
        const note = [ctl.needs, ctl.numbersOnly ? "Changes the numbers only, not the model." : ""].filter(Boolean).join(" ");
        const help = [ctl.help, note].filter(Boolean).join(" ");
        if (ctl.kind === "slider") {
          const { min, max } = rangeOf(ctl, values);
          const num = Math.min(max, Math.max(min, Number(val) || 0));
          return (
            <label key={ctl.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={label}>
                <span>{ctl.label}</span>
                <strong style={{ color: "var(--ink)" }}>
                  {Math.round(num)}
                  {ctl.unit || ""}
                </strong>
              </span>
              <input type="range" min={min} max={max} step={ctl.step || 1} value={num} disabled={!canDrive} onChange={(e) => set({ [ctl.id]: Number(e.target.value) })} aria-label={ctl.label} />
              {help && <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>{help}</span>}
            </label>
          );
        }
        if (ctl.kind === "toggle") {
          return (
            <div key={ctl.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <button type="button" style={{ ...chipBtn(val === true, !canDrive), alignSelf: "flex-start" }} aria-pressed={val === true} disabled={!canDrive} onClick={() => set({ [ctl.id]: !(val === true) })}>
                {val === true ? "✓ " : ""}
                {ctl.label}
              </button>
              {help && <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>{help}</span>}
            </div>
          );
        }
        return (
          <div key={ctl.id} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={label}>{ctl.label}</span>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {ctl.options.map((o) => (
                <button key={o.value} type="button" style={chipBtn(val === o.value, !canDrive)} aria-pressed={val === o.value} disabled={!canDrive} onClick={() => changeChoice(ctl, o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
            {help && <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>{help}</span>}
          </div>
        );
      })}
      {!canDrive && play.controls.length > 0 && <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>The lecturer moves this model; the numbers follow on your screen.</span>}

      {q && !state.predict.revealed && readouts.length > 0 && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>The numbers and arrows appear after the reveal.</span>}
      {readouts.length > 0 && !(q && !state.predict.revealed) && (
        <dl style={{ margin: 0, display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, borderTop: "1px solid var(--border)", paddingTop: 6 }} aria-live="off">
          {readouts.map((r) => (
            <div key={r.label} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 10 }}>
              <dt style={{ color: "var(--ink-soft)" }}>{r.label}</dt>
              {String(r.value).length > 48 || String(r.value).includes("\n") ? (
                // stage D0: words (a dissection step, an identify list) read as a paragraph under the label, not as a number
                <dd style={{ margin: 0, flexBasis: "100%", textAlign: "left", fontWeight: 400, lineHeight: 1.45, whiteSpace: "pre-line", color: r.tone ? TONE[r.tone] : "var(--ink)" }}>{r.value}</dd>
              ) : (
                <dd style={{ margin: 0, marginLeft: "auto", textAlign: "right", fontWeight: 600, color: r.tone ? TONE[r.tone] : "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{r.value}</dd>
              )}
              {r.curve && <Curve c={r.curve} />}
              {r.bar && (
                <div style={{ flexBasis: "100%", height: 8, borderRadius: 3, background: "var(--border)" }} aria-hidden="true">
                  <div style={{ width: `${Math.round(Math.min(1, Math.max(0, r.bar.share)) * 100)}%`, height: "100%", borderRadius: 3, background: r.bar.color }} />
                </div>
              )}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
