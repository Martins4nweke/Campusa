import { useEffect, useState } from "react";
import { logoSrc } from "../lib/useInstitutionLogo.js";

// University logo on the login pages (2026-10-04, Uchay). A login page is
// shared by every university on the platform, so it shows a logo only
// when it knows which university it is: a university's own login link
// (?u=DUFUHS), the university remembered with "Remember me" on this
// device, the institution a student types, or - for staff - the
// university whose official email domain matches the email being typed.
// Never on the home page or for the platform admin.

const BASE = import.meta.env.VITE_API_URL || "/api";
const memo = new Map(); // SHORT -> { name, shortName, logoUrl } | null

const STAFF_UNIVERSITY_KEY = "campusa_staff_university";

// College address (2026-12-18). gateway.campusa.co.za -> GATEWAY (VITE_TENANT_ROOTS lists our root addresses,
// comma-separated, default campusa.co.za). A college's own address (portal.college.edu.za) is looked up on the server.
const TENANT_ROOTS = String(import.meta.env.VITE_TENANT_ROOTS || "campusa.co.za").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const NOT_A_COLLEGE = new Set(["www", "app", "api", "admin"]);
function slugFromHost() {
  try {
    const h = window.location.hostname.toLowerCase();
    for (const root of TENANT_ROOTS) {
      if (!h.endsWith("." + root)) continue;
      const label = h.slice(0, -(root.length + 1));
      return /^[a-z0-9-]{2,40}$/.test(label) && !NOT_A_COLLEGE.has(label) ? label.toUpperCase() : "";
    }
  } catch { /* no window */ }
  return "";
}
function customHost() {
  try {
    const h = window.location.hostname.toLowerCase();
    if (!h || slugFromHost()) return "";
    if (h === "localhost" || /^[0-9.]+$/.test(h) || h.endsWith(".vercel.app") || h.endsWith(".onrender.com")) return "";
    if (TENANT_ROOTS.some((r) => h === r || h === "www." + r)) return "";
    return h;
  } catch {
    return "";
  }
}
export function collegeHost() {
  return customHost();
}
export function onCollegeAddress() {
  return !!(slugFromHost() || customHost());
}

// College address (2026-12-18). gateway.campusa.co.za -> GATEWAY (VITE_TENANT_ROOTS lists our root addresses,
// comma-separated, default campusa.co.za). A college's own address (portal.college.edu.za) is looked up on the server.
const TENANT_ROOTS = String(import.meta.env.VITE_TENANT_ROOTS || "campusa.co.za").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const NOT_A_COLLEGE = new Set(["www", "app", "api", "admin"]);
function slugFromHost() {
  try {
    const h = window.location.hostname.toLowerCase();
    for (const root of TENANT_ROOTS) {
      if (!h.endsWith("." + root)) continue;
      const label = h.slice(0, -(root.length + 1));
      return /^[a-z0-9-]{2,40}$/.test(label) && !NOT_A_COLLEGE.has(label) ? label.toUpperCase() : "";
    }
  } catch { /* no window */ }
  return "";
}
function customHost() {
  try {
    const h = window.location.hostname.toLowerCase();
    if (!h || slugFromHost()) return "";
    if (h === "localhost" || /^[0-9.]+$/.test(h) || h.endsWith(".vercel.app") || h.endsWith(".onrender.com")) return "";
    if (TENANT_ROOTS.some((r) => h === r || h === "www." + r)) return "";
    return h;
  } catch {
    return "";
  }
}
export function onCollegeAddress() {
  return !!(slugFromHost() || customHost());
}

// The ?u= on a university's own login link.
export function universityFromLink() {
  try {
    const u = new URLSearchParams(window.location.search).get("u");
    if (u && /^[A-Za-z0-9_-]{2,40}$/.test(u)) return u.toUpperCase();
    return slugFromHost();
  } catch {
    return "";
  }
}

// The ?d= on a department's own login link (for an institution that brands by department).
export function departmentFromLink() {
  try {
    const d = new URLSearchParams(window.location.search).get("d");
    return d && /^[A-Za-z0-9_-]{2,40}$/.test(d) ? d.toUpperCase() : "";
  } catch {
    return "";
  }
}

// Staff: remembered only when "Remember my email" is ticked.
export function rememberedStaffUniversity() {
  try {
    return localStorage.getItem(STAFF_UNIVERSITY_KEY) || "";
  } catch {
    return "";
  }
}
export function setRememberedStaffUniversity(short) {
  try {
    if (short) localStorage.setItem(STAFF_UNIVERSITY_KEY, short);
    else localStorage.removeItem(STAFF_UNIVERSITY_KEY);
  } catch {
    /* storage unavailable */
  }
}

// Which lookup to use: the university short name when known, otherwise
// the domain of the email being typed (staff).
function lookupFor(short, email, dept) {
  const key = String(short || "").trim().toUpperCase();
  const d = String(dept || "").trim().toUpperCase();
  if (key && d && /^[A-Z0-9_-]{2,40}$/.test(key) && /^[A-Z0-9_-]{2,40}$/.test(d)) return { key: `d:${key}:${d}`, path: `/login-brand-dept/${encodeURIComponent(key)}/${encodeURIComponent(d)}` };
  if (key && /^[A-Z0-9_-]{2,40}$/.test(key)) return { key: `s:${key}`, path: `/login-brand/${encodeURIComponent(key)}` };
  const host = customHost();
  if (host) return { key: `h:${host}`, path: `/login-brand-host/${encodeURIComponent(host)}` };
  const m = String(email || "").trim().toLowerCase().match(/^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/);
  if (m) return { key: `d:${m[1]}`, path: `/login-brand-domain/${encodeURIComponent(m[1])}` };
  return null;
}

function useLoginBrand(short, email, dept) {
  const lookup = lookupFor(short, email, dept);
  const key = lookup ? lookup.key : "";
  const [brand, setBrand] = useState(() => (key && memo.has(key) ? memo.get(key) : null));

  useEffect(() => {
    if (!lookup) {
      setBrand(null);
      return undefined;
    }
    if (memo.has(key)) {
      setBrand(memo.get(key));
      return undefined;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      fetch(`${BASE}${lookup.path}`)
        .then((r) => (r.ok ? r.json() : { found: false }))
        .then((d) => {
          const value = d && d.found ? { name: d.name, parent: d.parent || "", shortName: d.shortName, logoUrl: d.logoPath ? logoSrc(d.logoPath) : null, tagline: d.tagline || "", primary: d.primary || "", accent: d.accent || "" } : null;
          memo.set(key, value);
          if (!cancelled) setBrand(value);
        })
        .catch(() => {
          if (!cancelled) setBrand(null);
        });
    }, 400); // typing: wait until they pause
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return brand;
}

// short: university short name (link / remembered / typed by a student).
// email: staff email being typed - used only when there's no short name.
export default function LoginLogo({ short, email, dept }) {
  const brand = useLoginBrand(short, email, dept);
  const [failed, setFailed] = useState(null);
  // The college's main colour replaces the accent colour while its login page is open.
  const primary = brand ? brand.primary : "";
  useEffect(() => {
    if (!primary) return undefined;
    const root = document.documentElement;
    const before = [root.style.getPropertyValue("--signal"), root.style.getPropertyValue("--signal-soft")];
    root.style.setProperty("--signal", primary);
    root.style.setProperty("--signal-soft", `color-mix(in srgb, ${primary} 16%, white)`);
    return () => {
      root.style.setProperty("--signal", before[0]);
      root.style.setProperty("--signal-soft", before[1]);
      if (!before[0]) root.style.removeProperty("--signal");
      if (!before[1]) root.style.removeProperty("--signal-soft");
    };
  }, [primary]);
  if (!brand) return null;
  const showImg = brand.logoUrl && failed !== brand.logoUrl;
  return (
    <div className="login-logo">
      {showImg && <img src={brand.logoUrl} alt={`${brand.name} logo`} onError={() => setFailed(brand.logoUrl)} />}
      <span>{brand.name}</span>
      {brand.parent && <small style={{ display: "block", fontSize: 12, opacity: 0.7 }}>Part of {brand.parent}</small>}
      {brand.tagline && <small style={{ display: "block", fontSize: 13, opacity: 0.8 }}>{brand.tagline}</small>}
      {onCollegeAddress() && <small style={{ display: "block", fontSize: 11, opacity: 0.55, marginTop: 4 }}>Powered by Campusa</small>}
    </div>
  );
}
