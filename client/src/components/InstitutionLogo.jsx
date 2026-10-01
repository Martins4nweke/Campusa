import { useState } from "react";
import { useInstitutionLogo } from "../lib/useInstitutionLogo.js";

// Standalone institution logo (2026-09-29, your follow-up: "Department
// appearing on every page but University logo should appear there") —
// used on the OTHER side of a department-scoped page's header (opposite
// the Department name), in place of the institution's name as plain text.
// Renders nothing if the institution hasn't uploaded a logo yet, same as
// Brand.jsx's own small mark — there's no placeholder box holding space
// open.
export default function InstitutionLogo({ height = 26 }) {
  const logoUrl = useInstitutionLogo();
  const [failed, setFailed] = useState(null);
  if (!logoUrl || failed === logoUrl) return null;
  return (
    <img
      src={logoUrl}
      alt=""
      onError={() => setFailed(logoUrl)}
      style={{ height, maxWidth: height * 3, objectFit: "contain" }}
    />
  );
}
