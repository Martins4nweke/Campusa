import { useEffect, useState } from "react";

const BASE = import.meta.env.VITE_API_URL || "/api";

// Tutorial videos for one audience (staff, student, applicant, or public before sign-in).
// `path` is the API address to read; `token` is that audience's sign-in token (none for public).
export default function TutorialsView({ path, token }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch(`${BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Couldn't load the tutorials.");
        return data;
      })
      .then((data) => alive && setItems(data.tutorials || []))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [path, token]);

  if (error) return <div className="error-box">{error}</div>;
  if (!items) return <p className="dash-sub">Loading tutorials...</p>;
  if (!items.length) return <p className="dash-sub">No tutorial videos have been added for you yet. Check back soon.</p>;

  const topics = [];
  for (const t of items) {
    let g = topics.find((x) => x.name === t.topic);
    if (!g) topics.push((g = { name: t.topic, list: [] }));
    g.list.push(t);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {topics.map((g) => (
        <section key={g.name}>
          <span className="eyebrow">{g.name}</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12, marginTop: 8 }}>
            {g.list.map((t) => {
              const open = openId === t.id;
              return (
                <div key={t.id} className="card builder-card" style={{ gridColumn: open ? "1 / -1" : undefined }}>
                  <h3 style={{ fontSize: 16, margin: 0 }}>{t.title}</h3>
                  {t.description && <p className="dash-sub" style={{ margin: "4px 0 8px" }}>{t.description}</p>}
                  {open ? (
                    <>
                      {t.kind === "file" && t.url && (
                        <video controls preload="metadata" src={t.url} style={{ width: "100%", maxHeight: "70vh", background: "#000", borderRadius: 8 }} />
                      )}
                      {t.kind === "link" && t.embedUrl && (
                        <div style={{ position: "relative", paddingTop: "56.25%" }}>
                          <iframe
                            src={t.embedUrl}
                            title={t.title}
                            allow="fullscreen; picture-in-picture"
                            allowFullScreen
                            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, borderRadius: 8 }}
                          />
                        </div>
                      )}
                      {t.kind === "link" && !t.embedUrl && t.url && (
                        <a className="btn" href={t.url} target="_blank" rel="noopener noreferrer">Open video</a>
                      )}
                      {!t.url && <p className="dash-sub">This video can't be played right now. Try again shortly.</p>}
                      <div style={{ marginTop: 8 }}>
                        <button type="button" className="btn tiny" onClick={() => setOpenId(null)}>Close</button>
                      </div>
                    </>
                  ) : (
                    <button type="button" className="btn tiny primary" onClick={() => setOpenId(t.id)}>Watch</button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// A small "watch how-to videos" link for pages seen before sign-in. Shows only when the
// platform admin has marked at least one tutorial public.
export function PublicTutorialsLink() {
  const [any, setAny] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(`${BASE}/public/tutorials`)
      .then((r) => (r.ok ? r.json() : { tutorials: [] }))
      .then((d) => alive && setAny((d.tutorials || []).length > 0))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!any) return null;
  return (
    <p className="apply-hero-note">
      <a href="/help">Watch the how-to videos</a>
    </p>
  );
}