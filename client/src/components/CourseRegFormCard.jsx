import { useCallback, useEffect, useState } from "react";
import { studentApi } from "../lib/studentApi.js";

// Student's course registration form (2026-11-02): print it, send it to the HOD to be stamped, then download the stamped copy.
export default function CourseRegFormCard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false); // preparing the PDF
  const [note, setNote] = useState(""); // "waking up, trying again" / "sent" messages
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

  // A network failure ("Failed to fetch": the server could not be reached, e.g. waking up or restarting) is tried once
  // more after a few seconds; a real answer from the server (an error message) is shown as it is (2026-11-05).
  const isNetwork = (e) => e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(e?.message || ""));
  const OFFLINE = "Couldn't reach Varsitor just now. Check your connection and try again in a minute.";
  async function withRetry(fn) {
    try {
      return await fn();
    } catch (e) {
      if (!isNetwork(e)) throw e;
      setNote("The server is waking up, trying again…");
      await new Promise((r) => setTimeout(r, 4000));
      try { return await fn(); } catch (e2) { throw isNetwork(e2) ? new Error(OFFLINE) : e2; }
    }
  }
  async function open(download) {
    setErr(""); setNote(""); setOpening(true);
    // Open the tab now, while the click still counts, and show a message in it until the form is ready.
    let tab = null;
    if (!download) {
      try {
        tab = window.open("", "_blank");
        if (tab) tab.document.write('<title>Course registration form</title><p style="font:16px system-ui,sans-serif;margin:40px;color:#444">Preparing your form…</p>');
      } catch { tab = null; }
    }
    try {
      await withRetry(() => studentApi.regFormPdf(download, tab));
      setNote("");
    } catch (e) {
      if (tab && !tab.closed) tab.close();
      setNote("");
      setErr(e.message);
    } finally {
      setOpening(false);
    }
  }
  async function send() {
    setBusy(true);
    setErr(""); setNote("");
    try {
      await withRetry(() => studentApi.regFormRequest());
      await load();
      setNote("Sent to your HOD ✓");
    } catch (e) {
      setNote("");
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
      {note && <p className="dash-notice">{note}</p>}
      {data.missing && <p className="dash-sub">{data.missing}</p>}
      {st === "pending_hod" && <p className="dash-notice">Sent to your HOD on {new Date(data.form.requestedAt).toLocaleDateString()}. It will be available to download here once it is stamped.</p>}
      {st === "rejected" && <p className="error-box">Your HOD returned the form: {data.form.note || "please check your courses and send it again."}</p>}
      {st === "stamped" && <p className="dash-notice">Stamped by your HOD on {new Date(data.form.stampedAt).toLocaleDateString()}.</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {st === "stamped" ? (
          <button className="btn primary" type="button" disabled={opening} onClick={() => open(true)}>{opening ? "Preparing your form…" : "Download stamped form"}</button>
        ) : (
          <>
            <button className="btn" type="button" disabled={!data.ready || opening} onClick={() => open(false)}>{opening ? "Preparing your form…" : "View / print form"}</button>
            <button className="btn primary" type="button" disabled={!data.ready || busy || st === "pending_hod"} onClick={send}>
              {busy ? "Sending..." : st === "pending_hod" ? "Waiting for HOD" : "Send to HOD for stamping"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}