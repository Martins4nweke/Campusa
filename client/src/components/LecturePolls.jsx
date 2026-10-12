import { useEffect, useRef, useState } from "react";
import { RoomEvent } from "livekit-client";
import { useParticipants, useRoomContext } from "@livekit/components-react";

// Quick polls for live lectures (hybrid or online). NOT graded and NOT stored:
// like the lecture chat, they travel over LiveKit's data channel and disappear
// when the lecture ends. They are completely separate from quizzes and exams.
//
//   lecturer -> everyone   topic "poll"       { t: "open", id, q, opts }  /  { t: "close", id, q, opts, counts }
//   student  -> lecturer   topic "poll-vote"  { id, i }
// A student's identity comes from LiveKit (set by the server when the token
// was issued), so nobody can answer as someone else.

const enc = new TextEncoder();
const dec = new TextDecoder();
const MAX_OPTIONS = 5;

const box = {
  background: "var(--surface)",
  color: "var(--ink)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  boxShadow: "var(--shadow)",
  padding: 10,
  fontSize: 13,
};

function Bars({ opts, counts, mine }) {
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
      {opts.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0;
        return (
          <div key={i}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
              <span style={{ fontWeight: mine === i ? 700 : 400, wordBreak: "break-word" }}>
                {o}
                {mine === i ? " (your answer)" : ""}
              </span>
              <span style={{ whiteSpace: "nowrap" }}>
                {counts[i]} ({pct}%)
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 4, background: "var(--surface-2)", marginTop: 2 }}>
              <div style={{ width: `${pct}%`, height: "100%", borderRadius: 4, background: "var(--signal, #2563eb)" }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Lecturer tool, placed inside the lecturer panel.
export function LecturerPolls() {
  const room = useRoomContext();
  const participants = useParticipants();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [poll, setPoll] = useState(null); // { id, q, opts, open }
  const [votes, setVotes] = useState({}); // identity -> { i, name }
  const [error, setError] = useState(null);
  const pollRef = useRef(null);
  pollRef.current = poll;

  const studentCount = participants.filter((p) => String(p.identity).startsWith("student-")).length;
  const counts = poll ? poll.opts.map((_, i) => Object.values(votes).filter((v) => v.i === i).length) : [];

  function send(msg, ids) {
    return Promise.resolve(
      room.localParticipant.publishData(enc.encode(JSON.stringify(msg)), {
        reliable: true,
        topic: "poll",
        ...(ids ? { destinationIdentities: ids } : {}),
      })
    ).catch(() => {});
  }

  useEffect(() => {
    const onData = (payload, participant, kind, topic) => {
      if (topic !== "poll-vote" || !participant) return;
      try {
        const { id, i } = JSON.parse(dec.decode(payload));
        const cur = pollRef.current;
        if (!cur || !cur.open || cur.id !== id || !Number.isInteger(i) || i < 0 || i >= cur.opts.length) return;
        setVotes((v) => ({ ...v, [participant.identity]: { i, name: participant.name || "Student" } }));
      } catch {
        /* not a vote */
      }
    };
    // Someone who joins while a poll is open gets it too.
    const onJoin = (participant) => {
      const cur = pollRef.current;
      if (cur && cur.open && String(participant.identity).startsWith("student-")) {
        send({ t: "open", id: cur.id, q: cur.q, opts: cur.opts }, [participant.identity]);
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantConnected, onJoin);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  function start() {
    const question = q.trim();
    const options = opts.map((o) => o.trim()).filter(Boolean);
    if (!question) return setError("Type the question first.");
    if (options.length < 2) return setError("Give at least two answers.");
    setError(null);
    const p = { id: Date.now().toString(36), q: question.slice(0, 200), opts: options.slice(0, MAX_OPTIONS).map((o) => o.slice(0, 80)), open: true };
    setPoll(p);
    setVotes({});
    send({ t: "open", id: p.id, q: p.q, opts: p.opts });
  }

  function close() {
    if (!poll) return;
    setPoll({ ...poll, open: false });
    send({ t: "close", id: poll.id, q: poll.q, opts: poll.opts, counts });
  }

  function reset() {
    setPoll(null);
    setVotes({});
    setQ("");
    setOpts(["", ""]);
  }

  const names = Object.values(votes).map((v) => v.name);

  return (
    <div style={{ marginTop: 8 }}>
      <button className="btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide poll" : poll && poll.open ? "Poll running" : "Quick poll"}
      </button>
      {open && (
        <div style={{ ...box, marginTop: 8, background: "var(--surface-2)" }}>
          {!poll && (
            <>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Question" maxLength={200} style={{ width: "100%", boxSizing: "border-box" }} />
              {opts.map((o, i) => (
                <input
                  key={i}
                  value={o}
                  onChange={(e) => setOpts((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={`Answer ${i + 1}`}
                  maxLength={80}
                  style={{ width: "100%", boxSizing: "border-box", marginTop: 4 }}
                />
              ))}
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                {opts.length < MAX_OPTIONS && (
                  <button className="btn" style={{ padding: "4px 8px", fontSize: 11 }} onClick={() => setOpts((p) => [...p, ""])}>
                    Add answer
                  </button>
                )}
                <button className="btn primary" style={{ padding: "4px 10px", fontSize: 11 }} onClick={start}>
                  Start poll
                </button>
              </div>
              <p style={{ margin: "6px 0 0", color: "var(--ink-soft)", fontSize: 11 }}>
                Not graded and not saved. Students who joined on their phone or online can answer.
              </p>
            </>
          )}
          {poll && (
            <>
              <strong>{poll.q}</strong>
              <div style={{ color: "var(--ink-soft)", fontSize: 12, marginTop: 2 }}>
                Answered: {names.length} of {studentCount} students joined
              </div>
              <Bars opts={poll.opts} counts={counts} mine={-1} />
              {names.length > 0 && (
                <p style={{ margin: "6px 0 0", color: "var(--ink-soft)", fontSize: 11, wordBreak: "break-word" }}>Answered: {names.join(", ")}</p>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                {poll.open ? (
                  <button className="btn primary" style={{ padding: "4px 10px", fontSize: 11 }} onClick={close}>
                    Close and show results
                  </button>
                ) : (
                  <button className="btn" style={{ padding: "4px 10px", fontSize: 11 }} onClick={reset}>
                    New poll
                  </button>
                )}
              </div>
            </>
          )}
          {error && <div className="error-box" style={{ marginTop: 6 }}>{error}</div>}
        </div>
      )}
    </div>
  );
}

// Student side: shows the open poll over the lecture, then the results.
export function StudentPoll() {
  const room = useRoomContext();
  const participants = useParticipants();
  const [poll, setPoll] = useState(null); // { id, q, opts, counts? , closed }
  const [mine, setMine] = useState(null);
  const [error, setError] = useState(null);
  const pollRef = useRef(null);
  pollRef.current = poll;

  useEffect(() => {
    const onData = (payload, participant, kind, topic) => {
      if (topic !== "poll" || !participant || !String(participant.identity).startsWith("staff-")) return;
      try {
        const m = JSON.parse(dec.decode(payload));
        if (m.t === "open" && Array.isArray(m.opts)) {
          if (!pollRef.current || pollRef.current.id !== m.id) setMine(null);
          setError(null);
          setPoll({ id: m.id, q: String(m.q || ""), opts: m.opts.map(String), closed: false });
        } else if (m.t === "close" && Array.isArray(m.opts) && Array.isArray(m.counts)) {
          setPoll({ id: m.id, q: String(m.q || ""), opts: m.opts.map(String), counts: m.counts.map((n) => Number(n) || 0), closed: true });
        }
      } catch {
        /* not a poll message */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => room.off(RoomEvent.DataReceived, onData);
  }, [room]);

  if (!poll) return null;

  function vote(i) {
    const staff = participants.filter((p) => String(p.identity).startsWith("staff-")).map((p) => p.identity);
    if (!staff.length) return setError("The lecturer is not connected right now.");
    setMine(i);
    setError(null);
    Promise.resolve(
      room.localParticipant.publishData(enc.encode(JSON.stringify({ id: poll.id, i })), {
        reliable: true,
        topic: "poll-vote",
        destinationIdentities: staff,
      })
    ).catch(() => setError("Your answer could not be sent. Try again."));
  }

  return (
    <div style={{ ...box, position: "absolute", zIndex: 6, bottom: 12, left: "50%", transform: "translateX(-50%)", width: "min(92%, 420px)" }}>
      <strong style={{ wordBreak: "break-word" }}>{poll.q}</strong>
      {!poll.closed ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
          {poll.opts.map((o, i) => (
            <button key={i} className={`btn ${mine === i ? "primary" : ""}`} style={{ textAlign: "left", padding: "8px 10px" }} onClick={() => vote(i)}>
              {o}
            </button>
          ))}
          <span style={{ color: "var(--ink-soft)", fontSize: 11 }}>
            {mine === null ? "Tap your answer." : "Answer sent. You can change it until the lecturer closes the poll."} Not graded.
          </span>
        </div>
      ) : (
        <>
          <Bars opts={poll.opts} counts={poll.counts} mine={mine === null ? -1 : mine} />
          <button className="btn" style={{ marginTop: 8, padding: "4px 10px", fontSize: 11 }} onClick={() => setPoll(null)}>
            Close
          </button>
        </>
      )}
      {error && <div className="error-box" style={{ marginTop: 6 }}>{error}</div>}
    </div>
  );
}
