import { useCallback, useEffect, useState } from "react";
import { studentApi } from "../lib/studentApi.js";

// Student's course registration form (2026-11-02): print it, send it to the HOD to be stamped, then download the stamped copy.
export default function CourseRegFormCard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await studentApi.regForm());
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function open(download) {
    setErr("");
    try {
      await studentApi.regFormPdf(download);
    } catch (e) {
      setErr(e.message);
    }
  }
  async function send() {
    setBusy(true);
    setErr("");
    try {
      await studentApi.regFormRequest();
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data) return err ? <p className="error-box">{err}</p> : null;
  if (data.unavailable) return null;
  const st = data.form?.status;
  return (
    <div className="card" style={{ padding: 16, marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>Course registration form</h3>
      <p className="dash-sub" style={{ marginTop: 0 }}>
        {data.period.session} {data.period.term} · {data.courses.length} course{data.courses.length === 1 ? "" : "s"} registered
        {data.courses.some((c) => c.status) && ` (${data.courses.filter((c) => c.status !== "E").length} compulsory, ${data.courses.filter((c) => c.status === "E").length} elective)`}
      </p>
      {err && <p className="error-box">{err}</p>}
      {data.missing && <p className="dash-sub">{data.missing}</p>}
      {st === "pending_hod" && <p className="dash-notice">Sent to your HOD on {new Date(data.form.requestedAt).toLocaleDateString()}. It will be available to download here once it is stamped.</p>}
      {st === "rejected" && <p className="error-box">Your HOD returned the form: {data.form.note || "please check your courses and send it again."}</p>}
      {st === "stamped" && <p className="dash-notice">Stamped by your HOD on {new Date(data.form.stampedAt).toLocaleDateString()}.</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {st === "stamped" ? (
          <button className="btn primary" type="button" onClick={() => open(true)}>Download stamped form</button>
        ) : (
          <>
            <button className="btn" type="button" disabled={!data.ready} onClick={() => open(false)}>View / print form</button>
            <button className="btn primary" type="button" disabled={!data.ready || busy || st === "pending_hod"} onClick={send}>
              {busy ? "Sending..." : st === "pending_hod" ? "Waiting for HOD" : "Send to HOD for stamping"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}