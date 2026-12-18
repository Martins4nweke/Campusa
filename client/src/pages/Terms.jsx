// Terms of use (2026-11-17). A plain first version written for the owner's lawyer to check before relying on it.
// OPERATOR: put the registered business name here once it is registered.
import Brand from "../components/Brand.jsx";
import "./FrontDoor.css";

const OPERATORS = { campusa: "Campusa", ossevia: "DivineTech" }; // put the registered business names here once registered
const UPDATED = "18 December 2026";

// product "ossevia": the standalone Ossevia site (Nigeria and South Africa, individuals as well as institutions).
export default function Terms({ product = "campusa" }) {
  const oss = product === "ossevia";
  const NAME = oss ? "Ossevia" : "Campusa";
  const OPERATOR = OPERATORS[oss ? "ossevia" : "campusa"];
  return (
    <main className="terms">
      <a href="/" aria-label={`${NAME} home`}>
        {oss ? <b style={{ fontSize: 22 }}>Ossevia</b> : <Brand size={24} />}
      </a>
      <h1>Terms of use</h1>
      <p className="terms-date">Last updated {UPDATED}</p>

      <h2>1. Who can use {NAME}</h2>
      {oss ? (
        <p>
          Ossevia is currently offered only to lecturers, students and institutions in Nigeria and South Africa. When you create an account you
          confirm that you live or study or work in one of these countries. Students may also join a live lecture with a link or code their
          lecturer gave them.
        </p>
      ) : (
      <p>
        Campusa is currently offered only to universities, colleges and other educational institutions established in South Africa, and to their staff,
        students, applicants and invited guests. {OPERATOR} adds each institution itself; an institution cannot sign itself up. People outside an
        institution may use Campusa only through a link or code that the institution gave them (for example a meeting, exam or application link).
      </p>
      )}

      <h2>2. Accounts</h2>
      <p>
        {oss
          ? "Keep your password private and do not let anyone else use your account. An account may be used on at most two devices, and never by two people."
          : "Staff and students sign in with the accounts their institution set up. Keep your password private and do not let anyone else use your account. Your institution decides who has an account and what each person can do."}
      </p>

      <h2>3. Acceptable use</h2>
      <p>
        Use {NAME} only for teaching, learning{oss ? "" : ", examinations, administration and meetings"}. Do not cheat in an examination, share exam
        content without permission, upload anything unlawful or harmful, try to break into accounts or systems, or copy or resell {NAME}.
      </p>

      {!oss && <>
      <h2>4. Examinations</h2>
      <p>
        During an online examination Campusa may check that the examinee is present (through the camera) and ask the examinee to share the screen,
        as set by the institution. The examinee is told this before the exam starts. Decisions about results and misconduct are made by the
        institution, not by {OPERATOR}.
      </p>
      </>}

      <h2>5. Your information</h2>
      <p>
        {oss
          ? `${OPERATOR} processes personal information to provide Ossevia, in line with the Nigeria Data Protection Act 2023 and, for people in South Africa, the Protection of Personal Information Act 2013 (POPIA).`
          : `${OPERATOR} processes personal information on behalf of each institution, to provide Campusa to it, and in line with the Protection of Personal Information Act 2013 (POPIA). Questions about your records should go first to your institution.`}
      </p>

      <h2>6. Content</h2>
      <p>
        Notes, documents, recordings and questions belong to the institution or person who added them. {OPERATOR} uses them only to run {NAME} for
        that institution. {NAME} itself, its software and its name belong to {OPERATOR}.
      </p>

      <h2>7. Availability</h2>
      <p>
        {OPERATOR} works to keep {NAME} available and reliable but cannot promise that it will never be interrupted, for example by network or
        power problems outside its control.
      </p>

      <h2>8. Liability</h2>
      <p>
        To the extent the law allows, {OPERATOR} is not liable for indirect or consequential losses, and its total liability to an institution is
        limited to the fees that institution paid in the twelve months before the claim. Each institution's agreement with {OPERATOR} may set
        different terms.
      </p>

      <h2>9. Law</h2>
      <p>These terms are governed by the laws of the Republic of South Africa, and the courts of South Africa decide any dispute.</p>

      <h2>10. Changes</h2>
      <p>{OPERATOR} may update these terms. The date above shows the latest version. Continuing to use {NAME} after a change means accepting it.</p>
    </main>
  );
}
