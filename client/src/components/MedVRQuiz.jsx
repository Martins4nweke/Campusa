// Live class quiz inside the 3D lab. The lecturer picks a topic and asks a question; students answer on their own
// screens; the lecturer sees how many chose each option, then reveals the answer (shown in 3D with its card).
//
// Messages ride the lecture room as data on their own topic. Students accept ask / reveal / close only from the
// lecturer (token role, set by the server); the lecturer takes an answer from any participant, one per person
// (the sender's identity, which the browser cannot fake). The right answer is not in the "ask" packet.

import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent } from "livekit-client";
import { fromLecturerOnly, participantRole, publishSafe } from "../medvr/core/transports/livekit";
import { QUIZ_TOPICS, makeQuestion } from "../medvr/core/atlasQuiz";

export const QUIZ_TOPIC = "medvr-quiz";
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
const dec = (b) => {
  try {
    return JSON.parse(new TextDecoder().decode(b));
  } catch {
    return null;
  }
};

const card = { background: "var(--paper)", color: "var(--ink)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow)", padding: 12, display: "flex", flexDirection: "column", gap: 8 };
const optBtn = (state) => ({
  textAlign: "left",
  padding: "10px 12px",
  borderRadius: 10,
  fontSize: 15,
  lineHeight: 1.3,
  cursor: "pointer",
  color: "var(--ink)",
  border: `2px solid ${state === "right" ? "#1f8a4c" : state === "wrong" ? "#c0392b" : state === "chosen" ? "var(--verify, #2a8f6a)" : "var(--border)"}`,
  background: state === "right" ? "rgba(31,138,76,0.14)" : state === "wrong" ? "rgba(192,57,43,0.12)" : state === "chosen" ? "var(--verify-soft, rgba(42,143,106,0.12))" : "var(--paper)",
});

// ---------------- Lecturer ----------------

export function LecturerQuiz({ room, limb: labLimb, onShow, onClose }) {
  const [topic, setTopic] = useState("mixed");
  const [limbSel, setLimbSel] = useState("auto"); // auto = the region the lab is showing
  const [q, setQ] = useState(null);
  const [phase, setPhase] = useState("idle"); // idle | draft | open | revealed
  const [answers, setAnswers] = useState({}); // identity -> option index
  const [folded, setFolded] = useState(false);
  const [classSize, setClassSize] = useState(0);
  const seen = useRef(new Set());
  const qRef = useRef(null);
  const phaseRef = useRef("idle");
  qRef.current = q;
  phaseRef.current = phase;

  const limb = limbSel === "auto" ? (labLimb === "upper-limb" || labLimb === "lower-limb" ? labLimb : undefined) : limbSel === "both" ? undefined : limbSel;

  const send = useCallback((o) => publishSafe(room, enc(o), QUIZ_TOPIC), [room]);
  const sendAsk = useCallback((qq) => send({ t: "ask", id: qq.id, prompt: qq.prompt, options: qq.options, hide: !!qq.hideName }), [send]);

  useEffect(() => {
    const countStudents = () => setClassSize([...room.remoteParticipants.values()].filter((p) => participantRole(p) === "student").length);
    countStudents();
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== QUIZ_TOPIC || !participant) return;
      const m = dec(payload);
      if (!m) return;
      const cur = qRef.current;
      if (m.t === "ans" && cur && m.id === cur.id && phaseRef.current === "open" && Number.isInteger(m.i) && m.i >= 0 && m.i < cur.options.length) {
        setAnswers((a) => ({ ...a, [participant.identity]: m.i }));
      } else if (m.t === "want" && cur && (phaseRef.current === "open" || phaseRef.current === "revealed")) {
        // A student who has just joined (or reconnected) asks for the question on screen.
        sendAsk(cur);
        if (phaseRef.current === "revealed") send({ t: "reveal", id: cur.id, answer: cur.answer, explain: cur.explain });
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, countStudents);
    room.on(RoomEvent.ParticipantDisconnected, countStudents);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantConnected, countStudents);
      room.off(RoomEvent.ParticipantDisconnected, countStudents);
    };
  }, [room, send, sendAsk]);

  // Closing the panel (or the lab) clears the question from every student's screen.
  useEffect(() => () => void publishSafe(room, enc({ t: "close" }), QUIZ_TOPIC), [room]);

  function next() {
    let nq = makeQuestion(topic, { limb, skip: seen.current });
    if (!nq) {
      seen.current = new Set(); // all asked: start again
      nq = makeQuestion(topic, { limb, skip: seen.current });
    }
    if (!nq) return;
    seen.current.add(nq.id);
    if (phase === "open" || phase === "revealed") send({ t: "close" });
    setAnswers({});
    setQ(nq);
    setPhase("draft");
  }
  function ask() {
    if (!q) return;
    setAnswers({});
    setPhase("open");
    sendAsk(q);
    if (q.hideName && q.show) onShow?.(q.show, { hide: true });
  }
  function reveal() {
    if (!q) return;
    setPhase("revealed");
    send({ t: "reveal", id: q.id, answer: q.answer, explain: q.explain });
    if (q.reveal) onShow?.(q.reveal, { hide: false });
  }
  function clear() {
    send({ t: "close" });
    setPhase("idle");
    setQ(null);
    setAnswers({});
  }

  const counts = q ? q.options.map((_, i) => Object.values(answers).filter((v) => v === i).length) : [];
  const total = Object.keys(answers).length;
  let commonWrong = null;
  if (q && phase === "revealed") {
    let best = -1;
    counts.forEach((c, i) => {
      if (i !== q.answer && c > 0 && c > best) {
        best = c;
        commonWrong = { text: q.options[i], n: c };
      }
    });
  }
  const sel = { padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--paper)", color: "var(--ink)", fontSize: 13 };

  if (folded) {
    return (
      <div style={{ position: "fixed", right: 12, bottom: 84, zIndex: 40 }}>
        <button type="button" className="btn primary" onClick={() => setFolded(false)}>
          Quiz{phase === "open" ? ` · ${total}${classSize ? `/${classSize}` : ""} answered` : ""}
        </button>
      </div>
    );
  }
  return (
    <div style={{ ...card, position: "fixed", right: 12, bottom: 84, zIndex: 40, width: "min(440px, calc(100vw - 24px))", maxHeight: "72vh", overflowY: "auto" }} role="dialog" aria-label="Class quiz">
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <strong style={{ flex: 1, fontSize: 15 }}>Class quiz</strong>
        <button type="button" className="btn" onClick={() => setFolded(true)} title="Make this small so you can see the 3D view">Hide</button>
        <button type="button" className="btn" onClick={() => { clear(); onClose?.(); }}>Close</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <select value={topic} onChange={(e) => setTopic(e.target.value)} style={sel} aria-label="Quiz topic" title={QUIZ_TOPICS.find((t) => t.id === topic)?.hint}>
          {QUIZ_TOPICS.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <select value={limbSel} onChange={(e) => setLimbSel(e.target.value)} style={sel} aria-label="Which limb">
          <option value="auto">Region on screen</option>
          <option value="upper-limb">Upper limb</option>
          <option value="lower-limb">Lower limb</option>
          <option value="both">Both limbs</option>
        </select>
        <button type="button" className="btn" onClick={next}>{q ? "Next question" : "Make a question"}</button>
      </div>
      {!q && <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)" }}>{QUIZ_TOPICS.find((t) => t.id === topic)?.hint}. Make a question, look at it, then send it to the class.</p>}
      {q && (
        <>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{q.prompt}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {q.options.map((o, i) => {
              const right = i === q.answer;
              const pct = total ? Math.round((counts[i] / total) * 100) : 0;
              return (
                <div key={o} style={{ position: "relative", ...optBtn(phase === "revealed" ? (right ? "right" : counts[i] ? "wrong" : "") : ""), cursor: "default", overflow: "hidden", padding: "7px 10px", fontSize: 14 }}>
                  {phase !== "draft" && <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, background: "rgba(42,143,106,0.18)" }} aria-hidden />}
                  <span style={{ position: "relative", display: "flex", gap: 8, alignItems: "baseline" }}>
                    <span style={{ flex: 1 }}>{String.fromCharCode(65 + i)}. {o}</span>
                    {phase === "draft" && right && <span style={{ fontSize: 12, color: "#1f8a4c" }} title="Only you can see this">✓ answer</span>}
                    {phase !== "draft" && <span style={{ fontSize: 13, fontWeight: 600 }}>{counts[i]}</span>}
                  </span>
                </div>
              );
            })}
          </div>
          {phase === "open" && (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)" }}>
              {total} of {classSize || "?"} answered{q.hideName ? " · the muscle is lit up in 3D" : ""}
            </p>
          )}
          {phase === "revealed" && (
            <p style={{ margin: 0, fontSize: 13 }}>
              {total ? `${counts[q.answer]} of ${total} right (${Math.round((counts[q.answer] / total) * 100)}%).` : "Nobody answered."}
              {commonWrong ? ` Commonest wrong answer: ${commonWrong.text} (${commonWrong.n}).` : ""} {q.explain}
            </p>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {phase === "draft" && <button type="button" className="btn primary" onClick={ask}>Ask the class</button>}
            {phase === "open" && <button type="button" className="btn primary" onClick={reveal}>Reveal answer</button>}
            {phase === "revealed" && <button type="button" className="btn primary" onClick={next}>Next question</button>}
            {(phase === "open" || phase === "revealed") && <button type="button" className="btn" onClick={clear}>Clear from screens</button>}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- Student ----------------

export function StudentQuiz({ room, onHideName }) {
  const [q, setQ] = useState(null); // { id, prompt, options, hide }
  const [chosen, setChosen] = useState(null);
  const [rev, setRev] = useState(null); // { answer, explain }
  const [folded, setFolded] = useState(false);
  const qRef = useRef(null);
  qRef.current = q;

  useEffect(() => {
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== QUIZ_TOPIC || !fromLecturerOnly(participant)) return;
      const m = dec(payload);
      if (!m) return;
      if (m.t === "ask" && Array.isArray(m.options) && typeof m.prompt === "string") {
        if (qRef.current?.id !== m.id) {
          setChosen(null);
          setRev(null);
          setFolded(false);
        }
        setQ({ id: String(m.id), prompt: m.prompt.slice(0, 400), options: m.options.slice(0, 6).map((o) => String(o).slice(0, 200)), hide: !!m.hide });
        onHideName?.(!!m.hide);
      } else if (m.t === "reveal" && qRef.current && m.id === qRef.current.id) {
        setRev({ answer: Number(m.answer), explain: String(m.explain || "").slice(0, 500) });
        onHideName?.(false);
      } else if (m.t === "close") {
        setQ(null);
        setChosen(null);
        setRev(null);
        onHideName?.(false);
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    // Ask for the question on screen (a student who joins late, or whose phone reconnected).
    const want = () => publishSafe(room, enc({ t: "want" }), QUIZ_TOPIC);
    want();
    room.on(RoomEvent.Connected, want);
    room.on(RoomEvent.Reconnected, want);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, want);
      room.off(RoomEvent.Reconnected, want);
      onHideName?.(false);
    };
  }, [room, onHideName]);

  function pick(i) {
    if (rev || !q) return;
    setChosen(i);
    publishSafe(room, enc({ t: "ans", id: q.id, i }), QUIZ_TOPIC);
  }

  if (!q) return null;
  if (folded) {
    return (
      <div style={{ position: "fixed", left: 12, bottom: 12, zIndex: 40 }}>
        <button type="button" className="btn primary" onClick={() => setFolded(false)}>
          Question{chosen == null && !rev ? " · not answered" : ""}
        </button>
      </div>
    );
  }
  return (
    <div style={{ ...card, position: "fixed", left: 8, right: 8, bottom: 8, zIndex: 40, maxWidth: 560, margin: "0 auto", maxHeight: "62vh", overflowY: "auto" }} role="dialog" aria-label="Quiz question">
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <strong style={{ flex: 1, fontSize: 14 }}>Question from your lecturer</strong>
        <button type="button" className="btn" onClick={() => setFolded(true)} title="Make this small so you can see the 3D view">Hide</button>
      </div>
      <p style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{q.prompt}</p>
      <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
        {q.options.map((o, i) => {
          const state = rev ? (i === rev.answer ? "right" : i === chosen ? "wrong" : "") : i === chosen ? "chosen" : "";
          return (
            <button key={i} type="button" style={optBtn(state)} onClick={() => pick(i)} aria-pressed={i === chosen} disabled={!!rev}>
              {String.fromCharCode(65 + i)}. {o}
            </button>
          );
        })}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)" }}>
        {rev
          ? `${chosen == null ? "You did not answer. " : chosen === rev.answer ? "Correct. " : "Not this time. "}${rev.explain}`
          : chosen == null
          ? "Tap your answer. You can change it until the lecturer shows the answer."
          : "Answer sent. You can still change it."}
      </p>
    </div>
  );
}
