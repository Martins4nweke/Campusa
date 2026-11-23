// Platform admin > Journals (2026-11-23): this month's OpenAI spend on reading journals' guidelines, the monthly cap,
// and corrections people suggested for everyone (approve to replace the journal's saved requirements).
import { useEffect, useState } from "react";
import { manuscriptApi } from "../lib/manuscriptApi.js";

export default function JournalsPanel() {
  const [d, setD] = useState(null);
  const [cap, setCap] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const load = () => manuscriptApi.admin().then((x) => (setD(x), setCap(String(x.cap ?? 20))));
  useEffect(() => {
    load();
  }, []);
  if (!d) return <p className="dash-sub">Loading…</p>;
  if (d.error) return <p className="dash-error">{d.error}</p>;
  return (
    <>
      <div className="card builder-card">
        <span className="eyebrow">Journal guidelines reading (OpenAI)</span>
        <p className="dash-sub">
          Each new journal's author guidelines are read once with OpenAI and shared by everyone. Manuscripts are never sent to OpenAI. When this month's
          spend reaches the cap, new journals wait until next month; journals already read keep working.
        </p>
        <p style={{ fontSize: 15 }}>
          This month: <b>${Number(d.spend.usd).toFixed(2)}</b> for {d.spend.calls} {d.spend.calls === 1 ? "reading" : "readings"} · cap <b>${Number(d.cap).toFixed(2)}</b>
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span>Monthly cap (US$)</span>
          <input type="number" min={0} step={1} value={cap} onChange={(e) => setCap(e.target.value)} style={{ width: 100 }} />
          <button className="btn tiny" onClick={async () => (await manuscriptApi.setCap(Number(cap)), setMsg("Cap saved."), load())}>
            Save
          </button>
          {msg && <span className="dash-sub">{msg}</span>}
        </div>
      </div>
      <div className="card builder-card">
        <span className="eyebrow">Index lists for the journal finder</span>
        <p className="dash-sub">
          Upload each list as Excel or CSV (any layout: every ISSN in each row is read). A new upload replaces the old list. Without a list, people see "not
          known yet" and can press "Check" (one web search, counted in the budget above). Where to get them: Scopus source list (Elsevier, free download),
          DHET accredited journals lists (DHET website, combine the lists in one file), Web of Science master journal list (Clarivate, free sign-in), AJOL
          journal list.
        </p>
        {msg && <p className="dash-sub">{msg}</p>}
        {(d.lists || []).map((l) => (
          <div key={l.key} className="question-row">
            <b style={{ width: 130 }}>{l.label}</b>
            <span className="dash-sub" style={{ flex: 1, marginBottom: 0 }}>
              {l.rows ? `${l.rows.toLocaleString("en")} ISSNs · ${l.file_name} · ${new Date(l.uploaded_at).toLocaleDateString("en-GB")}` : "No list uploaded"}
            </span>
            <label className="btn tiny">
              {busy === l.key ? "Uploading…" : l.rows ? "Replace" : "Upload"}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  setBusy(l.key);
                  try {
                    const r = await manuscriptApi.uploadList(l.key, f);
                    setMsg(`${l.label}: ${r.rows.toLocaleString("en")} ISSNs saved.`);
                    load();
                  } catch (x) {
                    setMsg(x.message);
                  } finally {
                    setBusy("");
                  }
                }}
              />
            </label>
          </div>
        ))}
      </div>
      <div className="card builder-card">
        <span className="eyebrow">Corrections waiting for approval ({d.suggestions.length})</span>
        {!d.suggestions.length && <p className="dash-sub">None.</p>}
        {d.suggestions.map((s) => (
          <div key={s.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <b>{s.name}</b>
            <span className="dash-sub" style={{ marginBottom: 0 }}>
              From {s.owner_name} ({s.owner_kind}) · {new Date(s.created_at).toLocaleDateString("en-GB")}
              {s.note ? ` · "${s.note}"` : ""}
            </span>
            <Diff a={s.current} b={s.requirements} />
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn tiny primary" onClick={async () => (await manuscriptApi.decide(s.id, "approve"), load())}>
                Approve for everyone
              </button>
              <button className="btn tiny" onClick={async () => (await manuscriptApi.decide(s.id, "reject"), load())}>
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="card builder-card">
        <span className="eyebrow">Recently read journals</span>
        {d.journals.map((j) => (
          <div key={j.id} className="question-row">
            <span style={{ flex: 1 }}>{j.name}</span>
            <span className="dash-sub" style={{ marginBottom: 0 }}>
              {j.read_status} · {j.checks_count} checks{j.read_at ? ` · read ${new Date(j.read_at).toLocaleDateString("en-GB")}` : ""}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

// What the suggestion changes, field by field (top-level and the first article type).
function Diff({ a, b }) {
  const rows = [];
  const show = (v) => (v == null || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v));
  for (const k of Object.keys(b || {})) {
    if (k === "articleTypes") {
      const x = a?.articleTypes?.[0] || {}, y = b.articleTypes?.[0] || {};
      for (const f of Object.keys(y)) if (JSON.stringify(x[f]) !== JSON.stringify(y[f])) rows.push([`${y.name}: ${f}`, show(x[f]), show(y[f])]);
    } else if (JSON.stringify(a?.[k]) !== JSON.stringify(b[k])) rows.push([k, show(a?.[k]), show(b[k])]);
  }
  if (!rows.length) return <span className="dash-sub">No differences.</span>;
  return (
    <table style={{ fontSize: 13, borderCollapse: "collapse" }}>
      <tbody>
        {rows.map(([k, x, y]) => (
          <tr key={k}>
            <td style={{ padding: "2px 8px 2px 0", color: "var(--ink-soft)" }}>{k}</td>
            <td style={{ padding: "2px 8px", textDecoration: "line-through", opacity: 0.6 }}>{x}</td>
            <td style={{ padding: "2px 8px" }}>{y}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
