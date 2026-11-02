import SignatureCard from "../components/SignatureCard.jsx";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import qrcode from "../lib/qrcode.mjs";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { twoStepApi } from "../lib/twoStepApi.js";
import SignOutEverywhere from "../components/SignOutEverywhere.jsx";
import ChangePassword from "../components/ChangePassword.jsx";
import "./StaffDashboard.css";

// Account security (2026-10-06): turn two-step sign-in on or off, and
// (coordinator / platform admin) clear a colleague's if their phone is lost.

// Official store pages for the authenticator apps (2026-10-21). Google Authenticator is the simplest; avoid the
// look-alike "Authenticator" apps advertised above it in the store, which carry ads and in-app purchases.
const AUTH_APPS = [
  { name: "Google Authenticator", android: "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2", iphone: "https://apps.apple.com/app/google-authenticator/id388497605" },
  { name: "Microsoft Authenticator", android: "https://play.google.com/store/apps/details?id=com.azure.authenticator", iphone: "https://apps.apple.com/app/microsoft-authenticator/id983156458" },
];
function AuthenticatorLinks() {
  return (
    <span style={{ display: "block", marginTop: 4 }}>
      {AUTH_APPS.map((a, i) => (
        <span key={a.name} style={{ display: "block" }}>
          {a.name}{i === 0 ? " (recommended)" : ""}:{" "}
          <a href={a.android} target="_blank" rel="noreferrer">Android (Google Play)</a>
          {" · "}
          <a href={a.iphone} target="_blank" rel="noreferrer">iPhone (App Store)</a>
        </span>
      ))}
      <span className="dash-sub" style={{ display: "block", margin: "2px 0 0" }}>
        In the store, choose the one made by Google LLC or Microsoft Corporation, not the sponsored look-alikes above them.
      </span>
    </span>
  );
}

function qrSvg(text) {
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
  } catch {
    return "";
  }
}

// The security cards on their own (2026-10-21), so the Platform admin page can show them in its
// "Security & settings" tab. The /staff/security page below is this panel inside the staff page frame.
export function SecurityPanel() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [status, setStatus] = useState(null);
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(null);
  const [saved, setSaved] = useState(false);
  const [offPassword, setOffPassword] = useState("");
  const [offCode, setOffCode] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!staff) navigate("/staff/login");
  }, [staff, navigate]);

  function load() {
    twoStepApi.status().then(setStatus).catch((e) => setError(e.message));
  }
  useEffect(load, []);

  async function run(fn) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const start = () => run(async () => setSetup(await twoStepApi.setup()));
  const confirm = (e) => {
    e.preventDefault();
    run(async () => {
      const { recoveryCodes } = await twoStepApi.enable(code);
      setRecovery(recoveryCodes);
      setSetup(null);
      setCode("");
      load();
    });
  };
  const turnOff = (e) => {
    e.preventDefault();
    run(async () => {
      await twoStepApi.disable(offPassword, offCode);
      setOffPassword("");
      setOffCode("");
      setNotice("Two-step sign-in is now off.");
      load();
    });
  };
  const resetOther = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await twoStepApi.adminReset(resetEmail);
      setResetEmail("");
      setNotice(`Two-step sign-in was cleared for ${r.name}. They can sign in with their password and set it up again.`);
    });
  };

  function copy(text) {
    try {
      navigator.clipboard.writeText(text);
      setNotice("Copied.");
    } catch {
      setNotice("Could not copy. Select the text and copy it by hand.");
    }
  }
  function downloadCodes() {
    const blob = new Blob([`Varsitor recovery codes for ${staff.email}\nEach code works once.\n\n${recovery.join("\n")}\n`], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "varsitor-recovery-codes.txt";
    a.click();
  }

  if (!staff) return null;
  const spaced = setup ? setup.secret.replace(/(.{4})/g, "$1 ").trim() : "";

  return (
    <div style={{ maxWidth: 680, display: "flex", flexDirection: "column", gap: 14 }}>
      <span className="eyebrow">Account security</span>
      {error && <div className="error-box">{error}</div>}
      {notice && <p className="dash-notice">{notice}</p>}

      {recovery && (
        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Two-step sign-in is on. Save your recovery codes.</h2>
          <p className="dash-sub">
            If you lose your phone, each of these codes lets you sign in once. They are shown only now. Keep them somewhere safe, away from this device.
          </p>
          <pre className="mono" style={{ fontSize: 15, lineHeight: 1.8, background: "var(--surface-2)", padding: 12, borderRadius: 8 }}>{recovery.join("\n")}</pre>
          <div className="row">
            <button className="btn" onClick={() => copy(recovery.join("\n"))}>Copy codes</button>
            <button className="btn" onClick={downloadCodes}>Download as a file</button>
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, fontSize: 14 }}>
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I have saved these codes
          </label>
          <button className="btn primary" style={{ marginTop: 10 }} disabled={!saved} onClick={() => { setRecovery(null); setSaved(false); }}>
            Done
          </button>
        </div>
      )}

      {!recovery && status && !status.enabled && !setup && (
        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Two-step sign-in is off</h2>
          <p className="dash-sub">
            Besides your password, you also enter a 6-digit code from an app on your phone. Even if someone learns your password, they cannot sign in
            without your phone.{status.recommended ? " Your role can see sensitive records, so we strongly recommend turning it on." : ""}
          </p>
          <p className="dash-sub" style={{ marginTop: 0 }}>
            First install a free authenticator app on your phone:
            <AuthenticatorLinks />
          </p>
          <button className="btn primary" disabled={busy} onClick={start}>Set up two-step sign-in</button>
        </div>
      )}

      {!recovery && setup && (
        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Set up two-step sign-in</h2>
          <ol style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}>
            <li>
              On your phone, install a free authenticator app:
              <AuthenticatorLinks />
            </li>
            <li>
              In the app, add an account and scan this picture.
              <div style={{ width: 200, maxWidth: "100%", margin: "10px 0", background: "#fff", padding: 6, borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: qrSvg(setup.uri) }} />
              Using the phone you are on now? <a href={setup.uri}>Open it in your authenticator app</a>.
            </li>
            <li>
              Cannot scan? Choose &ldquo;enter a setup key&rdquo; in the app and type this key (account: your email, type: time-based):
              <div className="mono" style={{ fontSize: 15, margin: "6px 0", wordBreak: "break-all" }}>{spaced}</div>
              <button className="btn tiny" type="button" onClick={() => copy(setup.secret)}>Copy key</button>
            </li>
            <li>Type the 6-digit code the app shows now, then press Turn on.</li>
          </ol>
          <form onSubmit={confirm} className="row" style={{ marginTop: 6 }}>
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={7} style={{ flex: 1 }} />
            <button className="btn primary" type="submit" disabled={busy || code.trim().length < 6}>Turn on</button>
            <button className="btn" type="button" onClick={() => { setSetup(null); setCode(""); }}>Cancel</button>
          </form>
        </div>
      )}

      {!recovery && status && status.enabled && (
        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Two-step sign-in is on</h2>
          <p className="dash-sub">
            {status.enabledAt ? `Turned on ${new Date(status.enabledAt).toLocaleDateString()}. ` : ""}
            Recovery codes left: {status.recoveryCodesLeft}.
            {status.recoveryCodesLeft <= 2 ? " You are running low. Turn two-step sign-in off and on again to get a fresh set." : ""}
          </p>
          <form onSubmit={turnOff} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
            <span className="dash-sub">To turn it off, enter your password and a current code.</span>
            <input type="password" value={offPassword} onChange={(e) => setOffPassword(e.target.value)} autoComplete="current-password" placeholder="Password" />
            <input value={offCode} onChange={(e) => setOffCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code or recovery code" />
            <button className="btn danger" type="submit" disabled={busy || !offPassword || !offCode.trim()}>Turn off</button>
          </form>
        </div>
      )}

      {status && status.canResetOthers && (
        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Help a colleague who lost their phone</h2>
          <p className="dash-sub">
            This clears their two-step sign-in so they can sign in with their password and set it up again. The action is recorded in the audit log.
          </p>
          <form onSubmit={resetOther} className="row">
            <input type="email" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} placeholder="their@email" style={{ flex: 1 }} />
            <button className="btn" type="submit" disabled={busy || !resetEmail.trim()}>Clear their two-step</button>
          </form>
        </div>
      )}

      <ChangePassword />
      <SignOutEverywhere />
    </div>
  );
}

export default function SecuritySettings() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  useEffect(() => {
    if (!staff) navigate("/staff/login");
  }, [staff, navigate]);

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  if (!staff) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.isPlatformAdmin ? "Platform admin" : staff.institutionName}</span>
        </div>
        {staff.isPlatformAdmin ? (
          <a className="btn" href="/platform-admin">Back</a>
        ) : (
          <StaffNav />
        )}
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div style={{ maxWidth: 680, margin: "0 auto", padding: "20px 16px 60px" }}>
        <SecurityPanel />
        {!staff.isPlatformAdmin && <SignatureCard />}
      </div>
    </div>
  );
}
