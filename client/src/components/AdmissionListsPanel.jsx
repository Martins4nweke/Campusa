import { Fragment, useEffect, useMemo, useState } from "react";
import CollapsibleSection from "./CollapsibleSection.jsx";
import { admissionListsApi } from "../lib/admissionListsApi.js";
import "./AdmissionLists.css";

// Admission lists (2026-10-04, Uchay): every session's list of candidates
// the Registrar has approved, newest session first. Inside a session:
// Batch A, then Batch B ..., with one continuous serial number. Search by
// name, matric number or session/year. The Admissions HOD can tick
// students (or take a whole batch / session) and send them a message;
// the Registrar/VC sees the same lists read-only.

function fmtDate(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
}

const STATUS_CLASS = {
  offered: "st-offered",
  accepted: "st-accepted",
  fees_paid: "st-fees",
  with_hod: "st-hod",
  admitted: "st-admitted",
  withdrawn: "st-withdrawn",
};

export default function AdmissionListsPanel({ defaultOpen = false }) {
  const [sessions, setSessions] = useState(null);
  const [canMessage, setCanMessage] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [compose, setCompose] = useState(null); // { kind: "selected" | "batch" | "session", batchNo?, label }
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    admissionListsApi
      .sessions()
      .then(({ sessions: list, canMessage: cm }) => {
        setSessions(list);
        setCanMessage(!!cm);
        if (list[0]) setSessionId(list[0].id);
      })
      .catch((err) => setError(err.message));
  }, []);

  // Debounced search box.
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!sessionId && !search) {
      setRows([]);
      return;
    }
    setRows(null);
    setSelected(new Set());
    admissionListsApi
      .rows({ sessionId, q: search })
      .then(({ rows: list, truncated: tr }) => {
        setRows(list);
        setTruncated(!!tr);
      })
      .catch((err) => setError(err.message));
  }, [sessionId, search]);

  const session = (sessions || []).find((s) => s.id === sessionId) || null;
  const searching = !!search;

  // Rows grouped by session, then batch.
  const groups = useMemo(() => {
    const bySession = new Map();
    for (const r of rows || []) {
      if (!bySession.has(r.sessionId)) bySession.set(r.sessionId, { id: r.sessionId, name: r.sessionName, batches: new Map() });
      const s = bySession.get(r.sessionId);
      if (!s.batches.has(r.batchNo)) s.batches.set(r.batchNo, { no: r.batchNo, letter: r.batch, rows: [] });
      s.batches.get(r.batchNo).rows.push(r);
    }
    return [...bySession.values()].map((s) => ({ ...s, batches: [...s.batches.values()] }));
  }, [rows]);

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleMany(list) {
    setSelected((prev) => {
      const next = new Set(prev);
      const all = list.every((r) => next.has(r.id));
      for (const r of list) {
        if (all) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  function openCompose(c) {
    setCompose(c);
    setNotice(null);
    setError(null);
  }

  async function send(e) {
    e.preventDefault();
    if (!compose) return;
    setBusy(true);
    setError(null);
    try {
      const payload = { subject: subject.trim(), body: body.trim() };
      if (compose.kind === "selected") payload.candidateIds = [...selected];
      else {
        payload.sessionId = compose.sessionId;
        if (compose.kind === "batch") payload.batchNo = compose.batchNo;
      }
      const r = await admissionListsApi.message(payload);
      const how =
        r.portal === "conversation"
          ? "It's in their Messages, and they can reply."
          : r.portal === "announcement"
            ? `${r.portalCount} with a portal account see it in their Announcements, signed “From Admission Office”.`
            : "None of them has a portal account yet.";
      const mail = r.mailerConfigured ? ` Email is going out to ${r.emailCount}.` : " Email isn't set up on this server, so no emails were sent.";
      setNotice(`Sent to ${r.sentTo} (${r.scope}). ${how}${mail}`);
      setSubject("");
      setBody("");
      setCompose(null);
      if (compose.kind === "selected") setSelected(new Set());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const colCount = (canMessage ? 1 : 0) + (searching ? 9 : 7);

  return (
    <CollapsibleSection
      title="Admission lists"
      subtitle="Everyone the Registrar has approved for admission, by session. Batch A is the first set released, Batch B the next, and the serial number runs on across batches."
      defaultOpen={defaultOpen}
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}

      {sessions && sessions.length === 0 ? (
        <p className="dash-sub">No admission list yet — students appear here once the Registrar approves their offers.</p>
      ) : (
        <>
          <div className="al-controls">
            <label>
              <span>Session</span>
              <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                <option value="">All sessions (search)</option>
                {(sessions || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} admission list ({s.total})</option>
                ))}
              </select>
            </label>
            <label className="al-search">
              <span>Search</span>
              <input
                type="search"
                placeholder="Name, matric number or session (e.g. 2025)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>

          {session && !searching && (
            <div className="al-summary">
              <h3>{session.name} Admission List</h3>
              <span>
                {session.total} on the list · {session.admitted} admitted · {session.batches} batch{session.batches === 1 ? "" : "es"}
              </span>
              {canMessage && (
                <button type="button" className="btn tiny" onClick={() => openCompose({ kind: "session", sessionId: session.id, label: `everyone on the ${session.name} list` })}>
                  Message whole session
                </button>
              )}
            </div>
          )}

          {canMessage && selected.size > 0 && !compose && (
            <div className="al-selbar">
              <strong>{selected.size} selected</strong>
              <button type="button" className="btn primary tiny" onClick={() => openCompose({ kind: "selected", label: `${selected.size} selected student${selected.size === 1 ? "" : "s"}` })}>
                Message selected
              </button>
              <button type="button" className="btn tiny" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          )}

          {compose && (
            <form className="al-compose" onSubmit={send}>
              <div className="al-compose-head">
                <strong>Message to {compose.label}</strong>
                <span>Signed “From Admission Office”. Also emailed to each student.</span>
              </div>
              <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="Subject, e.g. Resumption date and registration" />
              <textarea rows={5} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder="Write your message…" />
              <div className="row" style={{ gap: 8 }}>
                <button className="btn primary" type="submit" disabled={busy || subject.trim().length < 2 || body.trim().length < 2}>
                  {busy ? "Sending…" : "Send message"}
                </button>
                <button className="btn" type="button" disabled={busy} onClick={() => setCompose(null)}>Cancel</button>
              </div>
            </form>
          )}

          {rows === null && <p className="dash-sub">Loading…</p>}
          {rows && rows.length === 0 && (searching || sessionId) && <p className="dash-sub">{searching ? "Nobody matches that search." : "Nobody on this list yet."}</p>}
          {rows && !sessionId && !searching && <p className="dash-sub">Type a name, matric number or session to search every admission list.</p>}

          {rows && rows.length > 0 && (
            <div className="al-table-wrap">
              <table className="data-table al-table">
                <thead>
                  <tr>
                    {canMessage && <th className="al-check" aria-label="Select" />}
                    <th className="al-sn">S/N</th>
                    {searching && <th>Session</th>}
                    {searching && <th>Batch</th>}
                    <th>Name</th>
                    <th>Programme</th>
                    <th>Department</th>
                    <th>Matric number</th>
                    <th>Status</th>
                    <th>Added</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <Fragment key={g.id}>
                      {searching && groups.length > 1 && (
                        <tr className="al-session-row"><td colSpan={colCount}>{g.name} Admission List</td></tr>
                      )}
                      {g.batches.map((b) => (
                        <Fragment key={`${g.id}-${b.no}`}>
                          {!searching && (
                            <tr className="al-batch-row">
                              <td colSpan={colCount}>
                                <div>
                                  {canMessage && (
                                    <input
                                      type="checkbox"
                                      aria-label={`Select all of Batch ${b.letter}`}
                                      checked={b.rows.every((r) => selected.has(r.id))}
                                      onChange={() => toggleMany(b.rows)}
                                    />
                                  )}
                                  <strong>Batch {b.letter}</strong>
                                  <span>
                                    S/N {b.rows[0].sn}–{b.rows[b.rows.length - 1].sn} · {b.rows.length} student{b.rows.length === 1 ? "" : "s"} · released {fmtDate(b.rows[0].addedAt)}
                                  </span>
                                  {canMessage && (
                                    <button
                                      type="button"
                                      className="btn tiny"
                                      onClick={() => openCompose({ kind: "batch", sessionId: g.id, batchNo: b.no, label: `Batch ${b.letter} of ${g.name}` })}
                                    >
                                      Message Batch {b.letter}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                          {b.rows.map((r) => (
                            <tr key={r.id} className={selected.has(r.id) ? "al-selected" : ""}>
                              {canMessage && (
                                <td className="al-check">
                                  <input type="checkbox" aria-label={`Select ${r.fullName}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                                </td>
                              )}
                              <td className="al-sn mono">{r.sn}</td>
                              {searching && <td>{r.sessionName}</td>}
                              {searching && <td>{r.batch}</td>}
                              <td>
                                {r.fullName}
                                {!r.hasAccount && r.status !== "withdrawn" && <span className="al-noacct" title="No portal account yet — email only">email only</span>}
                              </td>
                              <td>{r.programme || "—"}</td>
                              <td>{r.department}</td>
                              <td className="mono">{r.matricNumber || "—"}</td>
                              <td><span className={`al-status ${STATUS_CLASS[r.status] || ""}`}>{r.statusLabel}</span></td>
                              <td className="al-date">{fmtDate(r.addedAt)}</td>
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {truncated && <p className="dash-sub">Showing the first 500 matches — narrow the search to see more.</p>}
        </>
      )}
    </CollapsibleSection>
  );
}
