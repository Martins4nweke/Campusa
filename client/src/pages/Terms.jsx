// Terms of use (2026-11-17). A plain first version written for the owner's lawyer to check before relying on it.
// OPERATOR: put the registered business name here once it is registered.
import Brand from "../components/Brand.jsx";
import "./FrontDoor.css";

const OPERATOR = "Varsitor";
const UPDATED = "17 November 2026";

export default function Terms() {
  return (
    <main className="terms">
      <a href="/" aria-label="Varsitor home">
        <Brand size={24} />
      </a>
      <h1>Terms of use</h1>
      <p className="terms-date">Last updated {UPDATED}</p>

      <h2>1. Who can use Varsitor</h2>
      <p>
        Varsitor is currently offered only to universities, colleges and other educational institutions established in Nigeria, and to their staff,
        students, applicants and invited guests. {OPERATOR} adds each institution itself; an institution cannot sign itself up. People outside an
        institution may use Varsitor only through a link or code that the institution gave them (for example a meeting, exam or application link).
      </p>

      <h2>2. Accounts</h2>
      <p>
        Staff and students sign in with the accounts their institution set up. Keep your password private and do not let anyone else use your
        account. Your institution decides who has an account and what each person can do.
      </p>

      <h2>3. Acceptable use</h2>
      <p>
        Use Varsitor only for your institution's teaching, examinations, administration and meetings. Do not cheat in an examination, share exam
        content without permission, upload anything unlawful or harmful, try to break into accounts or systems, or copy or resell Varsitor.
      </p>

      <h2>4. Examinations</h2>
      <p>
        During an online examination Varsitor may check that the examinee is present (through the camera) and ask the examinee to share the screen,
        as set by the institution. The examinee is told this before the exam starts. Decisions about results and misconduct are made by the
        institution, not by {OPERATOR}.
      </p>

      <h2>5. Your information</h2>
      <p>
        {OPERATOR} processes personal information on behalf of each institution, to provide Varsitor to it, and in line with the Nigeria Data
        Protection Act 2023. Questions about your records should go first to your institution.
      </p>

      <h2>6. Content</h2>
      <p>
        Notes, documents, recordings and questions belong to the institution or person who added them. {OPERATOR} uses them only to run Varsitor for
        that institution. Varsitor itself, its software and its name belong to {OPERATOR}.
      </p>

      <h2>7. Availability</h2>
      <p>
        {OPERATOR} works to keep Varsitor available and reliable but cannot promise that it will never be interrupted, for example by network or
        power problems outside its control.
      </p>

      <h2>8. Liability</h2>
      <p>
        To the extent the law allows, {OPERATOR} is not liable for indirect or consequential losses, and its total liability to an institution is
        limited to the fees that institution paid in the twelve months before the claim. Each institution's agreement with {OPERATOR} may set
        different terms.
      </p>

      <h2>9. Law</h2>
      <p>These terms are governed by the laws of the Federal Republic of Nigeria, and the courts of Nigeria decide any dispute.</p>

      <h2>10. Changes</h2>
      <p>{OPERATOR} may update these terms. The date above shows the latest version. Continuing to use Varsitor after a change means accepting it.</p>
    </main>
  );
}
