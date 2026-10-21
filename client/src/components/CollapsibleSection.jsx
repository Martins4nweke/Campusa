import { useEffect, useRef, useState } from "react";

// Shared collapsible card section (see varsitor-pending-corrections.md
// "T1. Styling pass" — "use hide, view before full table"). Every list/
// table section on a role dashboard (Registrar, HOD, Dean, Accounts)
// opens collapsed behind a "View"/"Hide" toggle next to its heading,
// instead of always showing the full table — keeps a long dashboard
// scannable, since most of these lists are only checked occasionally.
// `defaultOpen` lets a genuinely primary section (e.g. the one queue a
// role visits every time) start expanded; everything else defaults shut.
export default function CollapsibleSection({ title, subtitle, defaultOpen = false, children, className = "" }) {
  const [open, setOpen] = useState(defaultOpen);
  // A queue whose items arrive after the page opens (defaultOpen={list.length > 0}) opens then too,
  // unless the person has already pressed View/Hide themselves (2026-10-21).
  const touched = useRef(false);
  useEffect(() => {
    if (defaultOpen && !touched.current) setOpen(true);
  }, [defaultOpen]);
  return (
    <div className={`card builder-card ${className}`}>
      <div className="builder-exam-head" style={{ marginBottom: open ? 10 : 0 }}>
        <span className="eyebrow">{title}</span>
        <button className="btn tiny" onClick={() => { touched.current = true; setOpen((o) => !o); }}>{open ? "Hide" : "View"}</button>
      </div>
      {open && (
        <>
          {subtitle && <p className="dash-sub" style={{ marginBottom: 8 }}>{subtitle}</p>}
          {children}
        </>
      )}
    </div>
  );
}
