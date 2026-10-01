import { useState } from "react";

// A titled sub-section with its own View/Hide toggle — used inside a
// CollapsibleSection card to fold away parts of it (2026-09-29, "hide
// then expand"). Uncontrolled by default; pass open/onToggle to control
// it from outside (e.g. to open it from a button elsewhere).
export default function Disclosure({ title, defaultOpen = false, open: controlledOpen, onToggle, children }) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (fn) => (onToggle ? onToggle(fn(open)) : setOwnOpen(fn));
  return (
    <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: 14 }}>{title}</strong>
        <button type="button" className="btn tiny" onClick={() => setOpen((o) => !o)}>{open ? "Hide" : "View"}</button>
      </div>
      {open && <div style={{ marginTop: 10 }}>{children}</div>}
    </div>
  );
}
