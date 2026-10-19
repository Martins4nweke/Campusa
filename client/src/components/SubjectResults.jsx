import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import SubjectResultTable, { SummaryLine } from "./SubjectResultTable.jsx";

// The owning department's view of a subject offering's results: one sheet per home programme, worked out
// from the scores with that programme's rules. "Confirm" sends the sheet to the programme's head of
// department; the approvers can send it back with a note, which brings it back here.
export default function SubjectResults({ offering, setError, setNotice }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState({});

  const load = async () => {
    setError(null);
    try { setData(await staffApi.subjectResults(offering.id)); } catch (err) { setError(err.message); setData(null); }
  };
  useEffect(() => { if (open) load(); /* eslint-disable-next-line */ }, [open, offering.id, offering.courses.length, offering.scoresEntered]);

  const confirm = async (p, keepSnapshot) => {
    const waiting = p.summary.incomplete;
    const msg = `Send ${p.programmeName} results to the programme's head of department?` +
      (waiting ? ` ${waiting} student${waiting === 1 ? " is" : "s are"} still Incomplete and will go on as Incomplete.` : "") +
      " Their scores will be locked until an approver sends them back.";
    if (!window.confirm(msg)) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await staffApi.subjectConfirm(offering.id, { programmeIds: [p.programmeId], keepSnapshot });
      setNotice(r.confirmed.length ? `${p.programmeName}: confirmed and sent on.` : (r.skipped[0]?.reason || "Nothing to send."));
      await load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>Results</div>
      {!open ? (
        <button className="btn tiny" onClick={() => setOpen(true)}>Review and confirm results</button>
      ) : (
        <div>
          <button className="btn tiny" onClick={() => setOpen(false)}>Close</button>
          {data && data.programmes.some((p) => p.sent) && <button className="btn tiny" style={{ marginLeft: 6 }} onClick={() => staffApi.subjectSheetsAll(offering.id).catch((e) => setError(e.message))}>All result sheets (PDF)</button>}
          {data && data.programmes.length === 0 && <p className="dash-sub">No students from Professional programmes are on this subject yet.</p>}
          {data && data.programmes.map((p) => (
            <div key={p.programmeId} className="card" style={{ marginTop: 8, padding: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <b>{p.programmeName}</b>
                <span className="dash-sub" style={{ margin: 0 }}>{p.stageLabel}</span>
              </div>
              <SummaryLine summary={p.summary} />
              {p.status === "returned" && p.returnNote && <p className="dash-notice">Sent back{p.returnedFrom ? "" : ""}: {p.returnNote}</p>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                <button className="btn tiny" onClick={() => setShown((x) => ({ ...x, [p.programmeId]: !x[p.programmeId] }))}>{shown[p.programmeId] ? "Hide sheet" : "Show sheet"}</button>
                {p.resultId && p.sent && <button className="btn tiny" onClick={() => staffApi.subjectSheet(p.resultId).catch((e) => setError(e.message))}>Result sheet (PDF)</button>}
                {!p.sent && <button className="btn tiny primary" disabled={busy} onClick={() => confirm(p, false)}>{p.status === "returned" ? "Confirm again (current rules)" : "Confirm and send on"}</button>}
                {!p.sent && p.status === "returned" && p.hasSnapshot && <button className="btn tiny" disabled={busy} onClick={() => confirm(p, true)}>Confirm again under the earlier rules</button>}
              </div>
              {p.status === "returned" && <p className="dash-sub" style={{ margin: "4px 0 0" }}>Correct the scores above first. "Current rules" uses the programme's settings today; "earlier rules" keeps the ones saved when this was first confirmed.</p>}
              {p.sent && p.snapshotTakenAt && <p className="dash-sub" style={{ margin: "4px 0 0" }}>Rules saved with this result on {new Date(p.snapshotTakenAt).toLocaleDateString()}; later changes to the programme's settings do not alter it.</p>}
              {shown[p.programmeId] && <div style={{ marginTop: 6 }}><SubjectResultTable lines={p.lines} /></div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
