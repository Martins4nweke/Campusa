import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { examinerApi, getStoredExaminer, clearSession } from "../lib/examinerApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";

// Platform-admin console for institution billing (see DECISIONS.md
// "Institution billing"). Only reachable by the seeded platform-admin
// account (examiners.is_platform_admin) — the server rejects every
// /platform-admin/* route with a 403 for anyone else, and this page
// mirrors that gate client-side so a non-admin who lands here (or
// whose session lapsed) sees a clear message instead of a broken page.
// Deliberately not linked from ExaminerNav — a coordinator/lecturer
// shouldn't see this in their regular nav.
export default function PlatformAdmin() {
  const navigate = useNavigate();
  const examiner = getStoredExaminer();

  const [institutions, setInstitutions] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);

  const [noteDrafts, setNoteDrafts] = useState({}); // institutionId -> draft note text
  const [savingId, setSavingId] = useState(null);

  const [showNewInstitution, setShowNewInstitution] = useState(false);
  const [newInstitution, setNewInstitution] = useState({ name: "", shortName: "", emailDomain: "" });
  const [creating, setCreating] = useState(false);

  // ---- Platform admins (promote/revoke by email) ----
  const [admins, setAdmins] = useState([]);
  const [adminsLoading, setAdminsLoading] = useState(true);
  const [promoteForm, setPromoteForm] = useState({ email: "", fullName: "", password: "" });
  const [promoting, setPromoting] = useState(false);
  const [revokingId, setRevokingId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    examinerApi
      .listInstitutions()
      .then(({ institutions: rows }) => {
        setInstitutions(rows);
        setNoteDrafts((prev) => {
          const next = { ...prev };
          for (const row of rows) {
            if (!(row.id in next)) next[row.id] = row.billing_note || "";
          }
          return next;
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const loadAdmins = useCallback(() => {
    setAdminsLoading(true);
    examinerApi
      .listPlatformAdmins()
      .then(({ admins: rows }) => setAdmins(rows))
      .catch((err) => setError(err.message))
      .finally(() => setAdminsLoading(false));
  }, []);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    if (!examiner.isPlatformAdmin) {
      setError("Platform admin access required.");
      setLoading(false);
      return;
    }
    load();
    loadAdmins();
    // `examiner` is deliberately excluded: getStoredExaminer() re-parses
    // localStorage on every call and returns a new object each time, so
    // including it here would re-fire this effect on every render (it
    // never actually changes within one page load) — same pattern as
    // ExaminerDashboard.jsx's equivalent effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function signOut() {
    clearSession();
    navigate("/examiner/login");
  }

  async function toggleBilling(inst) {
    const nextStatus = inst.billing_status === "locked" ? "active" : "locked";
    setSavingId(inst.id);
    setError(null);
    setNotice(null);
    try {
      await examinerApi.updateInstitutionBilling(inst.id, nextStatus, noteDrafts[inst.id] ?? inst.billing_note ?? "");
      setNotice(`${inst.name} is now ${nextStatus}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  async function saveNote(inst) {
    setSavingId(inst.id);
    setError(null);
    setNotice(null);
    try {
      await examinerApi.updateInstitutionBilling(inst.id, inst.billing_status, noteDrafts[inst.id] ?? "");
      setNotice(`Note saved for ${inst.name}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  async function createInstitution(e) {
    e.preventDefault();
    if (!newInstitution.name.trim()) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const { institution } = await examinerApi.createInstitution({
        name: newInstitution.name.trim(),
        shortName: newInstitution.shortName.trim() || undefined,
        emailDomain: newInstitution.emailDomain.trim() || undefined,
      });
      setNotice(`Created ${institution.name}.`);
      setNewInstitution({ name: "", shortName: "", emailDomain: "" });
      setShowNewInstitution(false);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function promoteAdmin(e) {
    e.preventDefault();
    if (!promoteForm.email.trim()) return;
    setPromoting(true);
    setError(null);
    setNotice(null);
    try {
      const { examiner: promoted, created } = await examinerApi.promotePlatformAdmin({
        email: promoteForm.email.trim(),
        fullName: promoteForm.fullName.trim() || undefined,
        password: promoteForm.password || undefined,
      });
      setNotice(created ? `Created and promoted ${promoted.email}.` : `Promoted ${promoted.email}.`);
      setPromoteForm({ email: "", fullName: "", password: "" });
      loadAdmins();
    } catch (err) {
      setError(err.message);
    } finally {
      setPromoting(false);
    }
  }

  async function revokeAdmin(admin) {
    if (!window.confirm(`Revoke platform-admin access for ${admin.email}?`)) return;
    setRevokingId(admin.id);
    setError(null);
    setNotice(null);
    try {
      await examinerApi.revokePlatformAdmin(admin.id);
      setNotice(`Revoked platform-admin access for ${admin.email}.`);
      loadAdmins();
    } catch (err) {
      setError(err.message);
    } finally {
      setRevokingId(null);
    }
  }

  if (!examiner || !examiner.isPlatformAdmin) {
    return (
      <div className="dash-shell">
        <header className="dash-header">
          <Brand size={22} />
          <div className="dash-header-mid">
            <span className="dash-institution">Platform admin</span>
          </div>
        </header>
        <div style={{ padding: 22 }}>
          <div className="error-box">{error || "Platform admin access required."}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={22} />
        <div className="dash-header-mid">
          <span className="dash-institution">Platform admin</span>
          <span className="dash-exam-name mono">Institution billing</span>
        </div>
        <div className="dash-header-right">
          <span>{examiner.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div className="builder-body">
        <main className="builder-main" style={{ gridColumn: "1 / -1" }}>
          <div className="card builder-card">
            <span className="eyebrow">Institutions</span>
            <p className="dash-sub">
              Manual/offline billing — collect payment outside the app, then mark an institution active or
              locked here. Locking blocks login/join for that institution's examiners and students; nothing is
              deleted, and access resumes immediately once unlocked. An exempt institution (e.g. DUFUHS, the
              pilot) is never locked out regardless of billing status.
            </p>

            {loading ? (
              <p className="dash-sub">Loading…</p>
            ) : (
              <div className="question-list">
                {institutions.map((inst) => (
                  <div key={inst.id} className="question-row" style={{ flexWrap: "wrap", gap: 10 }}>
                    <div style={{ minWidth: 220 }}>
                      <strong>{inst.name}</strong>
                      {inst.short_name && <span className="dash-sub" style={{ marginLeft: 6, marginBottom: 0 }}>({inst.short_name})</span>}
                      <div className="dash-sub" style={{ marginBottom: 0 }}>
                        {inst.email_domain ? `@${inst.email_domain}` : "no self-registration domain"} ·{" "}
                        {inst.examiner_count} examiner(s) · {inst.course_count} course(s)
                      </div>
                      <div className="dash-sub" style={{ marginBottom: 0 }}>
                        {inst.billing_updated_at
                          ? `Billing updated ${new Date(inst.billing_updated_at).toLocaleString()}`
                          : "Billing never updated"}
                      </div>
                    </div>

                    <span className={`chip-plain ${inst.is_exempt ? "" : inst.billing_status === "locked" ? "draft" : "kind-main"}`}>
                      {inst.is_exempt ? "exempt" : inst.billing_status}
                    </span>

                    <input
                      type="text"
                      placeholder="Billing note (e.g. Paid via transfer 2026-09-22, invoice #114)"
                      value={noteDrafts[inst.id] ?? ""}
                      onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [inst.id]: e.target.value }))}
                      style={{ flex: "1 1 260px", minWidth: 200 }}
                      disabled={inst.is_exempt}
                    />

                    <div className="row" style={{ gap: 6 }}>
                      <button
                        className="btn"
                        type="button"
                        onClick={() => saveNote(inst)}
                        disabled={inst.is_exempt || savingId === inst.id}
                      >
                        Save note
                      </button>
                      <button
                        className={`btn ${inst.billing_status === "locked" ? "primary" : "danger"}`}
                        type="button"
                        onClick={() => toggleBilling(inst)}
                        disabled={inst.is_exempt || savingId === inst.id}
                        title={inst.is_exempt ? "Exempt institutions can't be locked" : undefined}
                      >
                        {savingId === inst.id
                          ? "Saving…"
                          : inst.billing_status === "locked"
                            ? "Mark active"
                            : "Lock access"}
                      </button>
                    </div>
                  </div>
                ))}
                {institutions.length === 0 && <p className="dash-sub">No institutions yet.</p>}
              </div>
            )}
          </div>

          <div className="card builder-card">
            <span className="eyebrow">Onboard a new institution</span>
            <p className="dash-sub">
              Self-registration only matches an EXISTING institution by email domain — it can't create one.
              This is how a second, paying institution gets onto the platform in the first place.
            </p>
            {!showNewInstitution ? (
              <button className="btn" onClick={() => setShowNewInstitution(true)}>+ New institution</button>
            ) : (
              <form onSubmit={createInstitution} className="new-exam-form">
                <input
                  type="text"
                  placeholder="Institution name"
                  value={newInstitution.name}
                  onChange={(e) => setNewInstitution((v) => ({ ...v, name: e.target.value }))}
                  required
                />
                <input
                  type="text"
                  placeholder="Short name (e.g. ABC)"
                  value={newInstitution.shortName}
                  onChange={(e) => setNewInstitution((v) => ({ ...v, shortName: e.target.value }))}
                />
                <input
                  type="text"
                  placeholder="Email domain for self-registration (e.g. abcuni.edu.ng) — optional"
                  value={newInstitution.emailDomain}
                  onChange={(e) => setNewInstitution((v) => ({ ...v, emailDomain: e.target.value }))}
                />
                <button className="btn primary" type="submit" disabled={creating} style={{ width: "100%", justifyContent: "center" }}>
                  {creating ? "Creating…" : "Create institution"}
                </button>
              </form>
            )}
          </div>

          <div className="card builder-card">
            <span className="eyebrow">Platform admins</span>
            <p className="dash-sub">
              Promote any email to platform admin — the seeded account isn't the only way in anymore. Works for an
              email with no matching institution domain (e.g. a personal address): if no examiner account exists
              yet, one is created and tied to a fallback institution purely to satisfy the schema, since the
              is_platform_admin flag — not institution membership — is what actually grants access. If an
              account already exists for that email, this just flips the flag on it.
            </p>

            {adminsLoading ? (
              <p className="dash-sub">Loading…</p>
            ) : (
              <div className="question-list">
                {admins.map((admin) => (
                  <div key={admin.id} className="question-row" style={{ flexWrap: "wrap", gap: 10 }}>
                    <div style={{ minWidth: 220, flex: "1 1 auto" }}>
                      <strong>{admin.full_name}</strong>
                      <div className="dash-sub" style={{ marginBottom: 0 }}>
                        {admin.email} · admin since {new Date(admin.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      className="btn danger"
                      type="button"
                      onClick={() => revokeAdmin(admin)}
                      disabled={revokingId === admin.id}
                      title={admin.email === examiner.email ? "You can revoke your own access too, as long as at least one admin remains" : undefined}
                    >
                      {revokingId === admin.id ? "Revoking…" : "Revoke"}
                    </button>
                  </div>
                ))}
                {admins.length === 0 && <p className="dash-sub">No platform admins found.</p>}
              </div>
            )}

            <form onSubmit={promoteAdmin} className="new-exam-form" style={{ marginTop: 14 }}>
              <input
                type="email"
                placeholder="Email (e.g. name@gmail.com)"
                value={promoteForm.email}
                onChange={(e) => setPromoteForm((v) => ({ ...v, email: e.target.value }))}
                required
              />
              <input
                type="text"
                placeholder="Full name (required only if creating a new account)"
                value={promoteForm.fullName}
                onChange={(e) => setPromoteForm((v) => ({ ...v, fullName: e.target.value }))}
              />
              <input
                type="password"
                placeholder="Password (required only if creating a new account)"
                value={promoteForm.password}
                onChange={(e) => setPromoteForm((v) => ({ ...v, password: e.target.value }))}
              />
              <button className="btn primary" type="submit" disabled={promoting} style={{ width: "100%", justifyContent: "center" }}>
                {promoting ? "Promoting…" : "Promote to platform admin"}
              </button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
