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

const STAFF_UNIVERSITY_KEY = "varsitor_staff_university";

// The ?u= on a university's own login link.
export function universityFromLink() {
  try {
    const u = new URLSearchParams(window.location.search).get("u");
    return u && /^[A-Za-z0-9_-]{2,40}$/.test(u) ? u.toUpperCase() : "";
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
          const value = d && d.found ? { name: d.name, parent: d.parent || "", shortName: d.shortName, logoUrl: d.logoPath ? logoSrc(d.logoPath) : null } : null;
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
  if (!brand) return null;
  const showImg = brand.logoUrl && failed !== brand.logoUrl;
  return (
    <div className="login-logo">
      {showImg && <img src={brand.logoUrl} alt={`${brand.name} logo`} onError={() => setFailed(brand.logoUrl)} />}
      <span>{brand.name}</span>
      {brand.parent && <small style={{ display: "block", fontSize: 12, opacity: 0.7 }}>Part of {brand.parent}</small>}
    </div>
  );
}
