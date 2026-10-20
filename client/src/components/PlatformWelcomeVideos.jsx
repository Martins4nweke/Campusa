import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}

const LANGUAGE_NAMES = { en: "English", yo: "Yoruba", ig: "Igbo", ha: "Hausa", fr: "French", pcm: "Nigerian Pidgin", sw: "Swahili", ar: "Arabic", pt: "Portuguese" };
const STATUS = { queued: "Waiting", working: "Being made", done: "Ready", failed: "Failed" };

// Platform admin: have VideoScript make an institution's welcome videos (its names, logo and languages), filmed
// on VideoScript's demo copy of Varsitor, never on this site. Off until the server settings name VideoScript.
export default function PlatformWelcomeVideos({ institutions = [] }) {
  const [institutionId, setInstitutionId] = useState("");
  const [info, setInfo] = useState(null);
  const [languages, setLanguages] = useState(["en"]);
  const [colours, setColours] = useState({ use: false, background: "#0B2540", accent: "#F2B705" });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await call("GET", `/platform-admin/welcome-videos${institutionId ? `?institutionId=${institutionId}` : ""}`));
    } catch (err) {
      setError(err.message);
    }
  }, [institutionId]);
  useEffect(() => {
    load();
  }, [load]);

  async function make() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const body = { institutionId, languages, ...(colours.use ? { background: colours.background, accent: colours.accent } : {}) };
      const d = await call("POST", "/platform-admin/welcome-videos", body);
      setNotice(`Ordered ${d.orders.length} video${d.orders.length === 1 ? "" : "s"}. VideoScript makes them one after another; this list updates when you press Refresh.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function download(orderId, language) {
    setError(null);
    try {
      const res = await fetch(`${BASE}/platform-admin/welcome-videos/${orderId}/download?language=${language}`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not download.");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `welcome-video.${language}.mp4`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err.message);
    }
  }

  const toggleLang = (l) => setLanguages((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : cur.length >= 5 ? cur : [...cur, l]));

  return (
    <div className="card builder-card">
      <span className="eyebrow">Welcome videos</span>
      <p className="dash-sub">
        VideoScript makes the tutorial videos again for one institution: its name, short name and logo, in the languages you choose.
        They are filmed on VideoScript's demo copy of Varsitor, never on this site, so the institution's real data is never touched.
      </p>
      {error && <div className="error-box">{error}</div>}
      {notice && <div className="dash-sub" style={{ fontWeight: 600 }}>{notice}</div>}
      {info && !info.configured && (
        <p className="dash-sub">
          Not set up yet. Add VIDEOSCRIPT_URL, VIDEOSCRIPT_API_KEY, VIDEOSCRIPT_SIGNING_SECRET and VIDEOSCRIPT_VIDEOS to the server settings, then restart the server.
        </p>
      )}
      {info?.configured && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <select value={institutionId} onChange={(e) => setInstitutionId(e.target.value)} aria-label="Institution">
            <option value="">Choose an institution…</option>
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>{i.name}{i.short_name ? ` (${i.short_name})` : ""}</option>
            ))}
          </select>
          <div className="dash-sub" style={{ margin: 0 }}>
            Tutorials: {info.videos.join(", ")}{info.auto ? " · made automatically (in English) when you add an institution" : ""}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
            {info.languages.map((l) => (
              <label key={l} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <input type="checkbox" checked={languages.includes(l)} onChange={() => toggleLang(l)} /> {LANGUAGE_NAMES[l] || l}
              </label>
            ))}
          </div>
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={colours.use} onChange={(e) => setColours({ ...colours, use: e.target.checked })} /> Use the institution's colours
            {colours.use && (
              <>
                <input type="color" aria-label="Background colour" value={colours.background} onChange={(e) => setColours({ ...colours, background: e.target.value })} />
                <input type="color" aria-label="Accent colour" value={colours.accent} onChange={(e) => setColours({ ...colours, accent: e.target.value })} />
              </>
            )}
          </label>
          <p className="dash-sub" style={{ margin: 0 }}>The institution's logo (set by its coordinator) is used automatically when it has one.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn primary" type="button" disabled={busy || !institutionId || !languages.length} onClick={make}>
              {busy ? "Ordering…" : "Make welcome videos"}
            </button>
            {institutionId && <button className="btn" type="button" onClick={load}>Refresh</button>}
          </div>

          {institutionId && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
              {info.orders.length === 0 && <p className="dash-sub">No welcome videos for this institution yet.</p>}
              {info.orders.map((o) => (
                <div key={o.orderId} style={{ borderTop: "1px solid var(--line, #ddd)", paddingTop: 8 }}>
                  <strong>{o.video.replace(/\.json$/, "")}</strong> · {STATUS[o.status] || o.status} · {o.languages.map((l) => LANGUAGE_NAMES[l] || l).join(", ")}
                  <div className="dash-sub" style={{ margin: 0 }}>
                    Ordered {new Date(o.createdAt).toLocaleString()}
                    {o.error ? ` · ${o.error}` : ""}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    {o.watchUrl && (
                      <>
                        <a href={o.watchUrl} target="_blank" rel="noreferrer">Watch</a>
                        <button className="btn" type="button" onClick={() => navigator.clipboard?.writeText(o.watchUrl).then(() => setNotice("Watch link copied. Send it to the institution."))}>Copy watch link</button>
                      </>
                    )}
                    {o.readyLanguages.map((l) => (
                      <button key={l} className="btn" type="button" onClick={() => download(o.orderId, l)}>Download {LANGUAGE_NAMES[l] || l}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
