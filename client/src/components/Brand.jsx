import { useState } from "react";
import { useInstitutionLogo } from "../lib/useInstitutionLogo.js";

// The institution's own logo, shown small next to the platform's own
// Campusa wordmark — never replacing it. This is a multi-tenant platform,
// so the logo belongs to one university and only appears AFTER sign-in, on
// that university's own pages. The home page and the login pages (even if
// someone is still signed in from before) and the platform admin pages show
// just the Campusa mark. An institution that hasn't uploaded a logo also
// shows just the Campusa mark.
const isPublicPage = () =>
  typeof window !== "undefined" && (window.location.pathname === "/" || /login/i.test(window.location.pathname));

export default function Brand({ size = 22 }) {
  const onPublicPage = isPublicPage();
  const logoUrl = useInstitutionLogo({ enabled: !onPublicPage });
  const [failed, setFailed] = useState(null); // the src that failed to load, if any

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <path d="M21.79 9.11A9 9 0 1 0 21.79 22.89" stroke="var(--signal)" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="25.2" cy="16" r="2.6" fill="var(--signal)" />
        {/* Campusa mark: open C ring with a dot */}
      </svg>
      <span style={{ fontFamily: "var(--serif)", fontWeight: 700, fontSize: size * 0.8 }}>Campusa</span>
      {logoUrl && failed !== logoUrl && (
        <>
          <span style={{ width: 1, height: size * 1.3, background: "var(--border)", margin: "0 2px" }} />
          {/* Sized to match the two-line institution name block beside it
              (2026-09-29, Uchay: "too small... should increase in height
              and width"). The negative right margin pulls the institution
              name in close — the page header's usual 20px gap becomes
              ~8px, so the logo sits right beside "Kingsford University"
              without touching it. */}
          <img
            src={logoUrl}
            alt=""
            onError={() => setFailed(logoUrl)}
            style={{
              height: Math.min(Math.round(size * 2), 44),
              maxWidth: Math.round(size * 2.6),
              objectFit: "contain",
              marginRight: -12,
            }}
          />
        </>
      )}
    </div>
  );
}
