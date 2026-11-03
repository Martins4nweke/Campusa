import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { BRAND_CHANGED, brandApi, setMineCache } from "../lib/departmentBrand.js";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import "./StaffDashboard.css";
import "../components/DepartmentBrandBar.css";

// Set each department's display name and logo, and who belongs to it. For the institution admin and department heads.
function DepartmentCard({ dept, onChange }) {
  const [name, setName] = useState(dept.displayName || "");
  const [email, setEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [members, setMembers] = useState(dept.members || []);
  const [logo, setLogo] = useState(dept.logoPath);

  async function run(fn, done) {
    setBusy(true);
    setErr("");
    setNote("");
    try {
      await fn();
      if (done) setNote(done);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="deptb-card">
      <h2 style={{ margin: 0, fontSize: 18 }}>{dept.name} <span className="deptb-muted">({dept.code})</span></h2>
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}

      <label className="deptb-muted" htmlFor={`n-${dept.id}`}>Name shown to people (leave empty to use "{dept.name}")</label>
      <div className="deptb-row">
        <input id={`n-${dept.id}`} type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={busy} onClick={() => run(async () => { await brandApi.rename(dept.id, name); onChange(); }, "Name saved.")}>Save name</button>
      </div>

      <div className="deptb-row">
        {logo ? <img className="deptb-logo" src={logoSrc(logo)} alt="" /> : <span className="deptb-muted">No logo yet.</span>}
        <label className="btn">
          {logo ? "Replace logo" : "Upload logo"}
          <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) run(async () => { const r = await brandApi.uploadLogo(dept.id, f); setLogo(r.logoPath); onChange(); }, "Logo uploaded."); }} />
        </label>
        {logo && <button className="btn" disabled={busy} onClick={() => run(async () => { await brandApi.removeLogo(dept.id); setLogo(null); onChange(); }, "Logo removed.")}>Remove logo</button>}
      </div>

      <strong style={{ fontSize: 14 }}>People in this department</strong>
      <ul className="deptb-people">
        {members.length === 0 && <li className="deptb-muted">Nobody yet.</li>}
        {members.map((m) => (
          <li key={m.id}>
            <span className="grow">{m.name} <span className="deptb-muted">{m.email}</span></span>
            {m.home ? <span className="deptb-tag">home department</span> : <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await brandApi.member(dept.id, m.email, false); setMembers(r.members); }, `${m.name} was taken out of this department.`)}>Remove</button>}
          </li>
        ))}
      </ul>
      <div className="deptb-row">
        <input type="email" placeholder="Add a person by e-mail (any address)" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="text" placeholder="Full name (only for someone new)" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button className="btn" disabled={busy || !email.trim()} onClick={() => run(async () => { const r = await brandApi.member(dept.id, email, true, newName); setMembers(r.members); setEmail(""); setNewName(""); }, "Added. New people were sent a welcome e-mail; their first password is varsitor.")}>Add to department</button>
      </div>
    </section>
  );
}

export default function DepartmentBrand() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = () => brandApi.manage().then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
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
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">Department branding</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <div className="deptb">
        <h1>Department branding</h1>
        <p className="deptb-muted">Each department can have its own name and logo, shown in the page header, on meetings and in e-mails. The colours stay Varsitor's. A person can belong to more than one department.</p>
        {err && <p className="error-box">{err}</p>}
        {data && !data.enabled && <p className="dash-notice">Department branding is not switched on for this institution.</p>}
        {data && data.enabled && data.departments.length === 0 && <p className="dash-notice">You do not manage any department.</p>}
        {data && data.enabled && data.departments.map((d) => <DepartmentCard key={d.id} dept={d} onChange={() => { setMineCache(staff.id, null); window.dispatchEvent(new Event(BRAND_CHANGED)); }} />)}
        {!data && !err && <p className="deptb-muted">Loading...</p>}
        {data && data.enabled && data.departments.length > 0 && (
          <p className="deptb-muted">Sign-in link for a department: add <code>?u=SHORTNAME&amp;d=CODE</code> to the staff sign-in address, for example <code>{window.location.origin}/staff/login?u={String(data.institutionShort || "CHURCH")}&amp;d={data.departments[0].code}</code></p>
        )}
      </div>
    </div>
  );
}