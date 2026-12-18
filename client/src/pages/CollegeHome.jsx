// College front page (2026-12-18): the public page a college gets at its own address (gateway.campusa.co.za).
// Built from the college's brand profile (name, tagline, colours, logo) and its saved front page content.
// Campusa appears only as a small "Powered by" line. Nothing here is specific to one college.
// Redesign (2026-12-18): one Log in menu (Student / Staff), one Apply button, a link to the college's own website,
// no repeated cards, a skip link, and no claim about entry requirements the college has not written itself.
import { useEffect, useState } from "react";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import { universityFromLink, collegeHost } from "../components/LoginLogo.jsx";
import "./CollegeHome.css";

const BASE = import.meta.env.VITE_API_URL || "/api";

// Which college: ?college=GATEWAY (a preview link), else the address (subdomain), else the college's own domain.
function lookupPath() {
  try {
    const q = new URLSearchParams(window.location.search).get("college");
    const short = q && /^[A-Za-z0-9_-]{2,40}$/.test(q) ? q.toUpperCase() : universityFromLink();
    if (short) return `/login-brand/${encodeURIComponent(short)}`;
    const host = collegeHost();
    return host ? `/login-brand-host/${encodeURIComponent(host)}` : "";
  } catch {
    return "";
  }
}

const safeHex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(v || "") ? v : d);
const phoneHref = (p) => `tel:${String(p).replace(/[^+0-9]/g, "")}`;
const waHref = (p) => `https://wa.me/${String(p).replace(/[^0-9]/g, "")}`;

export default function CollegeHome({ fallback = null }) {
  const [brand, setBrand] = useState(undefined); // undefined = loading, null = not found
  useEffect(() => {
    const path = lookupPath();
    if (!path) { setBrand(null); return undefined; }
    let cancelled = false;
    fetch(`${BASE}${path}`)
      .then((r) => (r.ok ? r.json() : { found: false }))
      .then((d) => { if (!cancelled) setBrand(d && d.found ? d : null); })
      .catch(() => { if (!cancelled) setBrand(null); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (brand && brand.name) document.title = brand.name;
  }, [brand]);

  if (brand === undefined) return <div className="ch-loading" aria-busy="true" />;
  if (!brand) return fallback;

  const c = brand.content || {};
  // index.html has <base href="/">, which would turn #contact into /#contact and drop ?college=. Keep the page's own path and query.
  const here = window.location.pathname + window.location.search;
  const short = brand.shortName || "";
  const q = short ? `?u=${encodeURIComponent(short.toUpperCase())}` : "";
  const applyHref = `/apply/${encodeURIComponent(short)}`;
  const style = { "--ch-primary": safeHex(brand.primary, "#1f2b45"), "--ch-accent": safeHex(brand.accent, "#f0b627") };
  const logo = brand.logoPath ? logoSrc(brand.logoPath) : null;
  const k = c.contact || {};
  const site = c.website || "";
  const programmes = Array.isArray(c.programmes) ? c.programmes : [];
  const headline = c.headline || brand.tagline || brand.name;

  return (
    <div className="ch" style={style}>
      <a className="ch2-skip" href={here + "#main"}>Skip to content</a>
      <header className="ch-header">
        <div className="ch-wrap ch-header-row">
          <a className="ch-name" href={here + "#top"}>
            {logo && <img src={logo} alt="" />}
            <span>{brand.name}</span>
          </a>
          <nav className="ch-nav" aria-label="College">
            {programmes.length > 0 && <a href={here + "#programmes"}>Programmes</a>}
            <a href={here + "#apply"}>Apply</a>
            <a href={here + "#fees"}>Fees</a>
            <a href={here + "#contact"}>Contact</a>
            {site && <a href={site} rel="noopener">Our website</a>}
          </nav>
          <details className="ch2-login">
            <summary className="ch-btn accent small">Log in</summary>
            <div className="ch2-menu">
              <a href={`/student/login${q}`}>Student login</a>
              <a href={`/staff/login${q}`}>Staff login</a>
            </div>
          </details>
        </div>
      </header>

      <section className="ch-hero" id="top">
        <div className="ch-wrap">
          {c.location && <p className="ch-loc">{c.location}</p>}
          <h1>{headline}</h1>
          <p className="ch-intro">{c.intro || "Apply online and track your application."}</p>
          <div className="ch-actions">
            <a className="ch-btn accent" href={applyHref}>Apply online</a>
            {site && <a className="ch-btn outline" href={site} rel="noopener">Visit our website</a>}
          </div>
        </div>
      </section>

      <main id="main">
        {programmes.length > 0 && (
          <section className="ch-wrap ch-section" id="programmes">
            <h2>Programmes</h2>
            <div className="ch-grid">
              {programmes.map((p) => (
                <article className="ch-box" key={p.name}>
                  <h3>{p.name}</h3>
                  {p.detail && <p className="ch-detail">{p.detail}</p>}
                  <ul>{(p.items || []).map((i) => <li key={i}>{i}</li>)}</ul>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="ch-wrap ch-section" id="apply">
          <h2>How to apply</h2>
          <ol className="ch-steps">
            <li><b>Choose a programme.</b> {c.requirementsText || "Check the entry requirements for your chosen programme with the college."}</li>
            <li><b>Apply online.</b> Fill in your details and upload a certified copy of your ID and your certificates. <a href={applyHref}>Start your application</a>.</li>
            <li><b>Track your application.</b> Sign in to see where your application stands.</li>
          </ol>
        </section>

        <section className="ch-wrap ch-section" id="enrolled">
          <h2>Once you are enrolled</h2>
          <div className="ch-grid">
            <article className="ch-box"><h3>Live and recorded lectures</h3><p className="ch-detail">Join classes online and watch recordings later.</p></article>
            <article className="ch-box"><h3>Timetable and courses</h3><p className="ch-detail">See your timetable and course material in one place.</p></article>
            <article className="ch-box"><h3>Messages</h3><p className="ch-detail">Get announcements and message your lecturers.</p></article>
            <article className="ch-box"><h3>Tests and exams</h3><p className="ch-detail">Write your tests and exams online.</p></article>
          </div>
        </section>

        <section className="ch-wrap ch-section" id="fees">
          <h2>Fees</h2>
          <p>{c.feesText || "Fee information and payment options are available from the college. Please get in touch for a fee quote."}</p>
        </section>

        <section className="ch-wrap ch-section" id="contact">
          <h2>Contact</h2>
          <ul className="ch-contact">
            {k.address && <li>{k.address}</li>}
            {(k.phones || []).map((p) => <li key={p}><a href={phoneHref(p)}>{p}</a></li>)}
            {k.whatsapp && <li>WhatsApp: <a href={waHref(k.whatsapp)}>{k.whatsapp}</a></li>}
            {k.email && <li><a href={`mailto:${k.email}`}>{k.email}</a></li>}
          </ul>
        </section>
      </main>

      <footer className="ch-footer">
        <div className="ch-wrap">
          <span>© {new Date().getFullYear()} {brand.name}</span>
          <span className="ch2-foot">
            {site && <><a href={site} rel="noopener">Our website</a> · </>}
            <a href={`/staff/login${q}`}>Staff login</a> · <a href="/terms">Terms</a> · Powered by Campusa
          </span>
        </div>
      </footer>
    </div>
  );
}
