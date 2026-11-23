// Public certificate check (2026-11-23). Anyone (an external examiner, a postgraduate school, an employer) scans the
// QR code on a certificate of format compliance, or types its code, and sees whether it is genuine and still valid.
// Only what is printed on the certificate is shown: no marks, no files.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { thesisApi } from "../lib/thesisApi.js";
import "./Thesis.css";

const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function VerifyCertificate() {
  const { code: codeParam } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeParam || "");
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!codeParam) return;
    setBusy(true);
    setErr("");
    thesisApi
      .verify(codeParam)
      .then(setRes)
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  }, [codeParam]);

  return (
    <div className="thv">
      <div className="thv-box">
        <Brand size={20} />
        <h1>Check a certificate</h1>
        <p className="thx-small">Enter the code printed on a Varsitor certificate, for example TC-8K4M-2QX7 (thesis) or MC-8K4M-2QX7 (manuscript).</p>
        <form
          className="thv-form"
          onSubmit={(e) => {
            e.preventDefault();
            const c = code.trim().toUpperCase();
            if (!/^(TC|MC)-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)) {
              setErr("Codes look like TC-8K4M-2QX7 or MC-8K4M-2QX7.");
              return;
            }
            navigate(`/verify/${c}`);
          }}
        >
          <input value={code} onChange={(e) => (setCode(e.target.value), setErr(""))} placeholder="TC-8K4M-2QX7" aria-label="Certificate code" maxLength={14} />
          <button className="btn primary">Check</button>
        </form>
        {err && <p className="thx-err">{err}</p>}
        {busy && <p className="thx-small">Checking…</p>}
        {res && !res.found && <div className="thv-status no">No certificate has this code. Check it was typed correctly.</div>}
        {res?.found && (
          <>
            <div className={"thv-status " + (res.valid ? "ok" : "no")}>
              {res.valid ? "✓ Genuine and valid" : "This certificate is no longer valid. The final submission was withdrawn or replaced by a newer one."}
            </div>
            <dl>
              <dt>Certificate</dt>
              <dd>{res.code}</dd>
              <dt>{res.work[0].toUpperCase() + res.work.slice(1)}</dt>
              <dd>{res.title || "(title not recorded)"}</dd>
              <dt>Student</dt>
              <dd>{res.student}</dd>
              <dt>{res.kind === "manuscript" ? "Journal" : "Department"}</dt>
              <dd>
                {res.department}
                {res.institution ? `, ${res.institution}` : ""}
              </dd>
              <dt>Format rules</dt>
              <dd>{res.rules}</dd>
              <dt>Issued</dt>
              <dd>{day(res.issuedAt)}</dd>
            </dl>
            <p className="thx-small">
              {res.kind === "manuscript"
                ? "Issued by Varsitor, not by the journal. It confirms that the manuscript met the journal's author guidelines as read on that date, not acceptance or quality."
                : `The certificate confirms that the ${res.work} met the department's format rules and that the final file was confirmed by the department. It says nothing about the content or the grade.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
