import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(method, path, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken()}`, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}

// Platform admin: add, edit, hide and delete the tutorial videos each role sees.
export default function PlatformTutorials() {
  const [items, setItems] = useState([]);
  const [audiences, setAudiences] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", topic: "", linkUrl: "", audiences: [], isPublic: false, showOnHome: false });
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await call("GET", "/platform-admin/tutorials");
      setItems(d.tutorials);
      setAudiences(d.audiences);
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const label = (k) => (audiences.find((a) => a[0] === k) || [k, k])[1];
  const toggleAud = (k) => setForm((f) => ({ ...f, audiences: f.audiences.includes(k) ? f.audiences.filter((x) => x !== k) : [...f.audiences, k] }));

  async function add(e) {
    e.preventDefault();
    setError(null);
    const file = fileRef.current?.files?.[0];
    const fd = new FormData();
    fd.append("title", form.title);
    fd.append("description", form.description);
    fd.append("topic", form.topic);
    fd.append("audiences", form.audiences.join(","));
    fd.append("isPublic", String(form.isPublic));
    fd.append("showOnHome", String(form.showOnHome));
    if (file) fd.append("video", file);
    else fd.append("linkUrl", form.linkUrl);
    setBusy(true);
    try {
      await call("POST", "/platform-admin/tutorials", fd);
      setForm({ title: "", description: "", topic: "", linkUrl: "", audiences: [], isPublic: false, showOnHome: false });
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function patch(t, body) {
    setError(null);
    try {
      await call("PATCH", `/platform-admin/tutorials/${t.id}`, body);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
  async function remove(t) {
    if (!window.confirm(`Delete "${t.title}"? This cannot be undone.`)) return;
    setError(null);
    try {
      await call("DELETE", `/platform-admin/tutorials/${t.id}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card builder-card">
      <span className="eyebrow">Tutorial videos</span>
      <p className="dash-sub">
        Add a how-to video and choose who sees it. Upload a file (MP4 or WebM, up to 200 MB) or paste a YouTube or Vimeo link.
        Each person sees only the videos for their role. "Public" videos also show before sign-in, on the help and apply pages (for applicants).
        "Show on the home page" puts a video on Varsitor's front page, for universities considering Varsitor.
      </p>
      {error && <div className="error-box">{error}</div>}

      <form onSubmit={add} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <input placeholder="Title (e.g. How to take an exam)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        <input placeholder="Short description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <input placeholder="Topic (e.g. Exams, Admission) - groups videos" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input ref={fileRef} type="file" accept="video/mp4,video/webm" />
          <span className="dash-sub" style={{ margin: 0 }}>or</span>
          <input style={{ flex: 1, minWidth: 220 }} placeholder="https://youtu.be/..." value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} />
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
          {audiences.map(([k, name]) => (
            <label key={k} style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input type="checkbox" checked={form.audiences.includes(k)} onChange={() => toggleAud(k)} /> {name}
            </label>
          ))}
          <label style={{ display: "flex", gap: 4, alignItems: "center", fontWeight: 600 }}>
            <input type="checkbox" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} /> Public (before sign-in)
          </label>
          <label style={{ display: "flex", gap: 4, alignItems: "center", fontWeight: 600 }}>
            <input type="checkbox" checked={form.showOnHome} onChange={(e) => setForm({ ...form, showOnHome: e.target.checked })} /> Show on the home page
          </label>
        </div>
        <div>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Uploading..." : "Add tutorial"}</button>
        </div>
      </form>

      <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        {items.length === 0 && <p className="dash-sub">No tutorials yet.</p>}
        {items.map((t) => (
          <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid var(--line, #ddd)", paddingTop: 8 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <strong>{t.title}</strong> {t.hidden && <em className="dash-sub">(hidden)</em>}
              <div className="dash-sub" style={{ margin: 0 }}>
                {t.topic} - {t.kind === "file" ? "uploaded file" : "link"} - {t.audiences.map(label).join(", ") || "no audience"}
                {t.isPublic ? " - public" : ""}
                {t.showOnHome ? " - on the home page" : ""}
              </div>
            </div>
            <button type="button" className="btn tiny" onClick={() => patch(t, { hidden: !t.hidden })}>{t.hidden ? "Show" : "Hide"}</button>
            <button type="button" className="btn tiny" onClick={() => patch(t, { isPublic: !t.isPublic })}>{t.isPublic ? "Make private" : "Make public"}</button>
            <button type="button" className="btn tiny" onClick={() => patch(t, { showOnHome: !t.showOnHome })}>{t.showOnHome ? "Remove from home page" : "Show on home page"}</button>
            <button type="button" className="btn tiny" onClick={() => remove(t)}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}