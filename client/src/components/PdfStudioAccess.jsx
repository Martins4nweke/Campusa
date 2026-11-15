import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const day = (d) => (d ? new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "No end date");

// Platform admin: who outside Varsitor may use the Kraist PDF Editor browser extension.
// (Approving a whole Varsitor institution is on the Institutions tab.)
export default function PdfStudioAccess() {
  const [data, setData] = useState({ grants: [], accounts: [] });
  const [kind, setKind] = useState("email");
  const [value, setValue] = useState("");
  const [label, setLabel] = useState("");
  const [months, setMonths] = useState("12");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await call("/platform-admin/pdf-studio"));
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function grant(e, preset) {
    e?.preventDefault();
    const body = preset || { kind, value, label, months: Number(months) || 0 };
    setBusy(true); setError(null); setNotice(null);
    try {
      await call("/platform-admin/pdf-studio/grants", "POST", body);
      setNotice(`Access granted to ${body.value}${body.months ? ` for ${body.months} month${body.months === 1 ? "" : "s"}` : " with no end date"}.`);
      if (!preset) { setValue(""); setLabel(""); }
      await load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function remove(g) {
    if (!window.confirm(`Remove Kraist PDF Editor access for ${g.value}?`)) return;
    setBusy(true); setError(null); setNotice(null);
    try { await call(`/platform-admin/pdf-studio/grants/${g.id}`, "DELETE"); setNotice(`Removed ${g.value}.`); await load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <div>
      <h2>Kraist PDF Editor access (outside Varsitor)</h2>
      <p className="dash-sub">
        Staff and students of an institution you approve on the Institutions tab already have Kraist PDF Editor. Use this page for everyone else:
        a person (by email) or a whole institution (by email domain) who has paid you or whom you want to give free access.
        They create their own Kraist PDF Editor account in the extension; this page decides who is let in, and until when.
      </p>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}

      <form className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }} onSubmit={grant}>
        <label>Grant to
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="email">One person (email)</option>
            <option value="domain">Whole institution (email domain)</option>
          </select>
        </label>
        <label>{kind === "email" ? "Email address" : "Email domain"}
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "email" ? "name@example.com" : "ux.ac.za"} required />
        </label>
        <label>Name / note
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. University of X, paid by transfer" />
        </label>
        <label>Months
          <input type="number" min="0" max="120" value={months} onChange={(e) => setMonths(e.target.value)} style={{ width: 90 }} title="0 = no end date" />
        </label>
        <button className="btn primary" type="submit" disabled={busy}>Grant access</button>
      </form>
      <p className="dash-sub">0 months means no end date. Granting the same email or domain again renews it.</p>

      <h3>Granted ({data.grants.length})</h3>
      {data.grants.length === 0 ? <p className="dash-sub">Nobody yet.</p> : (
        <table className="table">
          <thead><tr><th>Who</th><th>Type</th><th>Note</th><th>Ends</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.grants.map((g) => (
              <tr key={g.id}>
                <td>{g.kind === "domain" ? `@${g.value}` : g.value}</td>
                <td>{g.kind === "domain" ? "Institution" : "Person"}</td>
                <td>{g.label || ""}</td>
                <td>{day(g.expires_at)}</td>
                <td>{g.active ? "Active" : "Expired"}</td>
                <td>
                  <button className="btn" type="button" disabled={busy} onClick={() => grant(null, { kind: g.kind, value: g.value, label: g.label, months: 12 })}>Renew 12 months</button>{" "}
                  <button className="btn danger" type="button" disabled={busy} onClick={() => remove(g)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>People who signed up in the extension ({data.accounts.length})</h3>
      {data.accounts.length === 0 ? <p className="dash-sub">Nobody has signed up yet.</p> : (
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Email confirmed</th><th>Access</th><th /></tr></thead>
          <tbody>
            {data.accounts.map((a) => (
              <tr key={a.id}>
                <td>{a.full_name}</td>
                <td>{a.email}</td>
                <td>{a.email_verified ? "Yes" : "No"}</td>
                <td>{a.has_access ? `Yes - ${a.via}${a.until ? `, until ${day(a.until)}` : ""}` : "No"}</td>
                <td>
                  {!a.has_access && (
                    <button className="btn primary" type="button" disabled={busy} onClick={() => grant(null, { kind: "email", value: a.email, label: a.full_name, months: Number(months) || 0 })}>
                      Grant {Number(months) ? `${months} mo` : "(no end)"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
