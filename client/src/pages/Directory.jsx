// College directory (2026-12-18): the public page at campusa.co.za where a visitor searches for a college and
// goes to its own address (gateway.campusa.co.za). Only colleges marked is_listed appear. Nothing here is specific to one college.
import { useEffect, useState } from "react";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import "./Directory.css";

const BASE = import.meta.env.VITE_API_URL || "/api";
const PROVINCES = ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "Northern Cape", "North West", "Western Cape"];
const safeHex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(v || "") ? v : d);
// On campusa.co.za a card goes to the college's own address; anywhere else (localhost, a Vercel preview) it opens the preview link.
const onPlatformHost = () => { const roots = String(import.meta.env.VITE_TENANT_ROOTS || "campusa.co.za").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean); const h = window.location.hostname.toLowerCase(); return roots.some((r) => h === r || h === "www." + r); };
const linkFor = (c) => (onPlatformHost() ? c.url : "/?college=" + encodeURIComponent(c.shortName));

export default function Directory() {
  const [q, setQ] = useState("");
  const [province, setProvince] = useState("");
  const [list, setList] = useState(null); // null = loading
  const [failed, setFailed] = useState(false);

  useEffect(() => { document.title = "Campusa – find your college"; }, []);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (province) qs.set("province", province);
      fetch(BASE + "/directory?" + qs.toString())
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad"))))
        .then((d) => { if (!cancelled) { setList(Array.isArray(d.colleges) ? d.colleges : []); setFailed(false); } })
        .catch(() => { if (!cancelled) { setFailed(true); setList([]); } });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, province]);

  return (
    <div className="dir">
      <header className="dir-header">
        <div className="dir-wrap dir-header-row">
          <a className="dir-brand" href="/">Campusa</a>
          <nav aria-label="Account">
            <a href="/signin">Sign in</a>
          </nav>
        </div>
      </header>

      <section className="dir-hero">
        <div className="dir-wrap">
          <h1>Find your college</h1>
          <p>Search by college name, city or programme, then apply online and track your application.</p>
          <form className="dir-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="College, city or programme (e.g. engineering)"
              aria-label="Search colleges"
            />
            <select value={province} onChange={(e) => setProvince(e.target.value)} aria-label="Province">
              <option value="">All provinces</option>
              {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </form>
        </div>
      </section>

      <main className="dir-wrap dir-results" aria-live="polite">
        {list === null && <p className="dir-note">Loading colleges…</p>}
        {failed && <p className="dir-note">We couldn’t load the college list. Please check your connection and try again.</p>}
        {list && !failed && list.length === 0 && <p className="dir-note">No colleges match your search yet.</p>}
        <div className="dir-grid">
          {(list || []).map((c) => (
            <a className="dir-card" key={c.shortName} href={linkFor(c)} style={{ "--dir-primary": safeHex(c.primary, "#1f2b45"), "--dir-accent": safeHex(c.accent, "#f0b627") }}>
              <div className="dir-card-top">
                {c.logoPath ? <img src={logoSrc(c.logoPath)} alt="" /> : <span className="dir-initial" aria-hidden="true">{(c.name || "?").charAt(0)}</span>}
                <div>
                  <h2>{c.name}</h2>
                  {(c.city || c.province) && <p className="dir-loc">{[c.city, c.province].filter(Boolean).join(", ")}</p>}
                </div>
              </div>
              {c.tagline && <p className="dir-tagline">{c.tagline}</p>}
              {c.programmes && c.programmes.length > 0 && (
                <ul className="dir-tags">{c.programmes.map((p) => <li key={p}>{p}</li>)}</ul>
              )}
              <span className="dir-visit">Visit college site →</span>
            </a>
          ))}
        </div>
      </main>

      <footer className="dir-footer">
        <div className="dir-wrap"><span>© {new Date().getFullYear()} Campusa</span> · <a href="/terms">Terms</a></div>
      </footer>
    </div>
  );
}
