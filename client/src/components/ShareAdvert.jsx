import { useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Share row under the "Link to send to intending students" box (Admissions HOD).
// Copy link and Open stay in AdmissionSetup.jsx exactly as they were; this adds
// Email (sent from the server, with both logos), WhatsApp, Facebook and X.
// The link is always the one passed in: the application portal for all programmes.

function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export default function ShareAdvert({ link, institutionName, closeDate }) {
  const [showEmail, setShowEmail] = useState(false);
  const [emails, setEmails] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const closes = longDate(closeDate);
  const text =
    `Apply to ${institutionName}. Create your applicant account, choose your programme and submit your documents` +
    (closes ? `. Applications close ${closes}.` : ".");

  function openShare(url) {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  const shareWhatsApp = () => openShare(`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`);
  const shareFacebook = () => openShare(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`);
  const shareX = () => openShare(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`);

  async function sendEmails(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await staffApi.emailAdmissionLink(emails, note);
      setResult(res);
      if (res.failed === 0 && (res.skipped || []).length === 0) {
        setEmails("");
        setNote("");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span className="dash-sub" style={{ margin: 0 }}>Share:</span>
        <button type="button" className="btn" onClick={() => setShowEmail((v) => !v)} aria-expanded={showEmail}>Email</button>
        <button type="button" className="btn" onClick={shareWhatsApp}>WhatsApp</button>
        <button type="button" className="btn" onClick={shareFacebook}>Facebook</button>
        <button type="button" className="btn" onClick={shareX}>X</button>
      </div>

      {showEmail && (
        <form onSubmit={sendEmails} style={{ display: "grid", gap: 8 }}>
          <label className="fee-field">
            <span>Email addresses (up to 10, separated by commas, spaces or new lines)</span>
            <textarea rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="name@example.com, another@example.com" required />
          </label>
          <label className="fee-field">
            <span>Short note (optional)</span>
            <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Added above the invitation in the email" />
          </label>
          <div className="dash-sub" style={{ marginBottom: 0 }}>
            The email carries the Varsitor and university logos and this same application link. Replies come to you.
          </div>
          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <button className="btn primary" type="submit" disabled={busy || !emails.trim()}>{busy ? "Sending…" : "Send email"}</button>
          </div>
          {error && <p className="dash-error" style={{ margin: 0 }}>{error}</p>}
          {result && (
            <div className="dash-sub" style={{ marginBottom: 0 }}>
              <strong>{result.sent} sent{result.failed ? `, ${result.failed} failed` : ""}.</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {result.results.map((r) => (
                  <li key={r.email}>{r.email}: {r.status === "sent" ? "sent" : "failed (check the address and try again)"}</li>
                ))}
                {(result.skipped || []).map((s) => (
                  <li key={s.email}>{s.email}: skipped ({s.reason})</li>
                ))}
              </ul>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
