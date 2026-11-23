import { useEffect, useState, useCallback } from "react";
import PlatformUsage from "../components/PlatformUsage.jsx";
import PlatformCosts from "../components/PlatformCosts.jsx";
import { useNavigate, useLocation } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import PlatformSurveys from "../components/PlatformSurveys.jsx";
import PlatformTutorials from "../components/PlatformTutorials.jsx";
import PlatformWelcomeVideos from "../components/PlatformWelcomeVideos.jsx";
import PasswordInput from "../components/PasswordInput.jsx";
import PlatformComms from "../components/PlatformComms.jsx";
import NotificationBell from "../components/NotificationBell.jsx";
import OfficeTabs, { useOfficeTab } from "../components/OfficeTabs.jsx";
import { SecurityPanel } from "./SecuritySettings.jsx";
import PdfStudioAccess from "../components/PdfStudioAccess.jsx";
import MedvrAccessPanel from "../components/MedvrAccessPanel.jsx";
import MeetingsSettingsPanel from "../components/MeetingsSettingsPanel.jsx";
import ResearchStudyPanel from "../components/ResearchStudyPanel.jsx";
import { PlatformLookPanel } from "../components/LookAndFeel.jsx"; // look and feel A/B/C (2026-11-23)
import JournalsPanel from "../components/JournalsPanel.jsx"; // manuscript checker budget and corrections (2026-11-23)
import ToolLocksPanel from "../components/ToolLocksPanel.jsx"; // turn tools on/off for everyone (2026-11-23)

// Arranged in tabs like the office pages (2026-10-21). Every section is unchanged; each tab shows one group.
const PLATFORM_TABS = [
  { key: "institutions", label: "Institutions" },
  { key: "people", label: "Admins & coordinators" },
  { key: "messages", label: "Messages & announcements" },
  { key: "videos", label: "Tutorials & videos" },
  { key: "surveys", label: "Surveys" },
  { key: "usage", label: "Usage" },
  { key: "costs", label: "Costs" },
  { key: "pdfstudio", label: "Kraist PDF Editor" },
  { key: "medvr", label: "3D lab access" },
  { key: "meetings", label: "Meetings" },
  { key: "research", label: "Research study" },
  { key: "security", label: "Security & settings" },
  { key: "looks", label: "Look and feel" },
  { key: "journals", label: "Journals" },
  { key: "tools", label: "Tools" },
];
const PLATFORM_TAB_KEYS = PLATFORM_TABS.map((t) => t.key);
// Older links (and the bell) use ?tab=announcements for the announcements side of Messages.
function commsStartFrom(search) {
  return new URLSearchParams(search).get("tab") === "announcements" ? "announcements" : "messages";
}

// Platform-admin console for institution billing (see DECISIONS.md
// "Institution billing"). Only reachable by the seeded platform-admin
// account (staff.is_platform_admin) — the server rejects every
// /platform-admin/* route with a 403 for anyone else, and this page
// mirrors that gate client-side so a non-admin who lands here (or
// whose session lapsed) sees a clear message instead of a broken page.
// Deliberately not linked from StaffNav — a coordinator/lecturer
// shouldn't see this in their regular nav. Its own tabs include
// "Security & settings" (two-step sign-in, change password).
export default function PlatformAdmin() {
  const navigate = useNavigate();
  const location = useLocation();
  const staff = getStoredStaff();
  const [tab, setTab] = useOfficeTab("platform-admin", PLATFORM_TAB_KEYS, "institutions");
  const [commsStart, setCommsStart] = useState(() => commsStartFrom(window.location.search));

  // A link to this page with ?tab=… (from the bell, or typed) opens that tab, also when the page is already open.
  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get("tab");
    if (wanted === "announcements") {
      setCommsStart("announcements");
      setTab("messages");
    } else if (wanted === "messages") {
      setCommsStart("messages");
      setTab("messages");
    } else if (PLATFORM_TAB_KEYS.includes(wanted)) {
      setTab(wanted);
    }
  }, [location.search, setTab]);

  const [institutions, setInstitutions] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);

  const [noteDrafts, setNoteDrafts] = useState({}); // institutionId -> draft note text
  const [savingId, setSavingId] = useState(null);
  const [retentionDrafts, setRetentionDrafts] = useState({}); // institutionId -> { snapshotRetentionDays, flaggedHoldBufferDays }
  const [savingRetentionId, setSavingRetentionId] = useState(null);

  const [showNewInstitution, setShowNewInstitution] = useState(false);
  const [newInstitution, setNewInstitution] = useState({ name: "", shortName: "", emailDomain: "" });
  const [creating, setCreating] = useState(false);

  // ---- Platform admins (promote/revoke by email) ----
  const [admins, setAdmins] = useState([]);
  const [adminsLoading, setAdminsLoading] = useState(true);
  const [promoteForm, setPromoteForm] = useState({ email: "", fullName: "", password: "" });
  const [promoting, setPromoting] = useState(false);
  const [revokingId, setRevokingId] = useState(null);

  // ---- Institution Coordinators (promote/revoke by email, scoped to
  // one institution — see DECISIONS.md "Institution Coordinator
  // assignment UI") ----
  const [coordinators, setCoordinators] = useState([]);
  const [coordinatorsLoading, setCoordinatorsLoading] = useState(true);
  const [coordinatorForm, setCoordinatorForm] = useState({ institutionId: "", email: "", fullName: "", password: "" });
  const [coordinatorPromoting, setCoordinatorPromoting] = useState(false);
  const [coordinatorRevokingId, setCoordinatorRevokingId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    staffApi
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
        setRetentionDrafts((prev) => {
          const next = { ...prev };
          for (const row of rows) {
            if (!(row.id in next)) {
              next[row.id] = {
                snapshotRetentionDays: String(row.snapshot_retention_days),
                flaggedHoldBufferDays: String(row.flagged_hold_buffer_days),
              };
            }
          }
          return next;
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const loadAdmins = useCallback(() => {
    setAdminsLoading(true);
    staffApi
      .listPlatformAdmins()
      .then(({ admins: rows }) => setAdmins(rows))
      .catch((err) => setError(err.message))
      .finally(() => setAdminsLoading(false));
  }, []);

  const loadCoordinators = useCallback(() => {
    setCoordinatorsLoading(true);
    staffApi
      .listInstitutionCoordinators()
      .then(({ coordinators: rows }) => setCoordinators(rows))
      .catch((err) => setError(err.message))
      .finally(() => setCoordinatorsLoading(false));
  }, []);

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    if (!staff.isPlatformAdmin) {
      setError("Platform admin access required.");
      setLoading(false);
      return;
    }
    load();
    loadAdmins();
    loadCoordinators();
    // `staff` is deliberately excluded: getStoredStaff() re-parses
    // localStorage on every call and returns a new object each time, so
    // including it here would re-fire this effect on every render (it
    // never actually changes within one page load) — same pattern as
    // StaffDashboard.jsx's equivalent effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  async function toggleBilling(inst) {
    const nextStatus = inst.billing_status === "locked" ? "active" : "locked";
    setSavingId(inst.id);
    setError(null);
    setNotice(null);
    try {
      await staffApi.updateInstitutionBilling(inst.id, nextStatus, noteDrafts[inst.id] ?? inst.billing_note ?? "");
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
      await staffApi.updateInstitutionBilling(inst.id, inst.billing_status, noteDrafts[inst.id] ?? "");
      setNotice(`Note saved for ${inst.name}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  // Kraist PDF Editor browser extension: approve or remove it for one institution (routes/pdfstudio.js).
  async function togglePdfStudio(inst) {
    const next = !inst.pdf_studio_enabled;
    setSavingId(inst.id);
    setError(null);
    setNotice(null);
    try {
      await staffApi.setInstitutionPdfStudio(inst.id, next);
      setNotice(`Kraist PDF Editor ${next ? "approved for" : "removed from"} ${inst.name}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  // Retention settings (see DECISIONS.md "Proctoring media retention:
  // platform-admin settings UI") — previously only changeable by hand-
  // editing the database; the purge job (jobs/purgeRetention.js) reads
  // these two columns straight off the institutions table, so saving
  // here takes effect on the very next scheduled purge run, nothing else
  // to restart or redeploy.
  async function saveRetention(inst) {
    const draft = retentionDrafts[inst.id];
    if (!draft) return;
    setSavingRetentionId(inst.id);
    setError(null);
    setNotice(null);
    try {
      const { institution } = await staffApi.updateInstitutionRetention(
        inst.id,
        Number(draft.snapshotRetentionDays),
        Number(draft.flaggedHoldBufferDays)
      );
      setNotice(`Retention settings saved for ${institution.name}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRetentionId(null);
    }
  }

  async function createInstitution(e) {
    e.preventDefault();
    if (!newInstitution.name.trim()) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        name: newInstitution.name.trim(),
        shortName: newInstitution.shortName.trim() || undefined,
        emailDomain: newInstitution.emailDomain.trim() || undefined,
        country: "NG", // Nigeria only for now (2026-11-17)
      };
      let institution;
      try {
        ({ institution } = await staffApi.createInstitution(body));
      } catch (err) {
        // An email domain that is not .ng: ask once more, then send with the confirmation.
        if (!/Nigerian \(\.ng\) address/.test(err.message || "") || !window.confirm(`${err.message}\n\nCreate it anyway?`)) throw err;
        ({ institution } = await staffApi.createInstitution({ ...body, confirmDomain: true }));
      }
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
      const { staff: promoted, created } = await staffApi.promotePlatformAdmin({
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
      await staffApi.revokePlatformAdmin(admin.id);
      setNotice(`Revoked platform-admin access for ${admin.email}.`);
      loadAdmins();
    } catch (err) {
      setError(err.message);
    } finally {
      setRevokingId(null);
    }
  }

  // Institution Coordinator assignment (see PLATFORM_BLUEPRINT.md §1) —
  // same promote-by-email, create-if-missing shape as promoteAdmin
  // above, just scoped to a chosen institutionId.
  async function assignCoordinator(e) {
    e.preventDefault();
    if (!coordinatorForm.institutionId || !coordinatorForm.email.trim()) return;
    setCoordinatorPromoting(true);
    setError(null);
    setNotice(null);
    try {
      const { staff: assigned, created } = await staffApi.assignInstitutionCoordinator({
        institutionId: coordinatorForm.institutionId,
        email: coordinatorForm.email.trim(),
        fullName: coordinatorForm.fullName.trim() || undefined,
        password: coordinatorForm.password || undefined,
      });
      setNotice(created ? `Created and assigned ${assigned.email} as institution coordinator.` : `Assigned ${assigned.email} as institution coordinator.`);
      setCoordinatorForm({ institutionId: coordinatorForm.institutionId, email: "", fullName: "", password: "" });
      loadCoordinators();
    } catch (err) {
      setError(err.message);
    } finally {
      setCoordinatorPromoting(false);
    }
  }

  async function revokeCoordinator(coordinator) {
    if (!window.confirm(`Revoke institution-coordinator access for ${coordinator.email}?`)) return;
    setCoordinatorRevokingId(coordinator.id);
    setError(null);
    setNotice(null);
    try {
      await staffApi.revokeInstitutionCoordinator(coordinator.id);
      setNotice(`Revoked institution-coordinator access for ${coordinator.email}.`);
      loadCoordinators();
    } catch (err) {
      setError(err.message);
    } finally {
      setCoordinatorRevokingId(null);
    }
  }

  if (!staff || !staff.isPlatformAdmin) {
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
          <span className="dash-exam-name mono">Varsitor platform</span>
        </div>
        <div style={{ marginLeft: "auto" }}>
          <NotificationBell />
        </div>
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div className="builder-body">
        <main className="builder-main" style={{ gridColumn: "1 / -1", minWidth: 0 }}>
          <OfficeTabs tabs={PLATFORM_TABS} value={tab} onChange={setTab} />

          {tab === "surveys" && <PlatformSurveys />}
          {tab === "videos" && (
            <>
              <PlatformTutorials />
              <PlatformWelcomeVideos institutions={institutions} />
            </>
          )}
          {tab === "usage" && <PlatformUsage />}
          {tab === "costs" && <PlatformCosts />}
          {tab === "pdfstudio" && <PdfStudioAccess />}
          {tab === "medvr" && <MedvrAccessPanel />}
          {tab === "meetings" && <MeetingsSettingsPanel />}
          {tab === "research" && <ResearchStudyPanel />}
          {tab === "messages" && <PlatformComms key={commsStart} initialTab={commsStart} />}
          {tab === "security" && <SecurityPanel />}
          {tab === "looks" && <PlatformLookPanel />}
          {tab === "journals" && <JournalsPanel />}
          {tab === "tools" && <ToolLocksPanel />}

          {tab === "institutions" && (
          <>
          <div className="card builder-card">
            <span className="eyebrow">Institutions</span>
            <p className="dash-sub">
              Manual/offline billing — collect payment outside the app, then mark an institution active or
              locked here. Locking blocks login/join for that institution's staff and students; nothing is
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
                        {inst.staff_count} staff(s) · {inst.course_count} course(s)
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

                    <div className="row" style={{ gap: 8, alignItems: "center", flexBasis: "100%" }}>
                      <span className={`chip-plain ${inst.pdf_studio_enabled ? "kind-main" : ""}`}>
                        Kraist PDF Editor: {inst.pdf_studio_enabled ? "approved" : "not approved"}
                      </span>
                      <button
                        className={`btn ${inst.pdf_studio_enabled ? "danger" : "primary"}`}
                        type="button"
                        onClick={() => togglePdfStudio(inst)}
                        disabled={savingId === inst.id}
                      >
                        {inst.pdf_studio_enabled ? "Remove Kraist PDF Editor" : "Approve Kraist PDF Editor"}
                      </button>
                      <span className="dash-sub" style={{ marginBottom: 0 }}>
                        Lets this institution's staff use the Kraist PDF Editor browser extension for peer-review and galley-proof work.
                      </span>
                    </div>

                    <div className="row" style={{ gap: 8, alignItems: "flex-end", flexBasis: "100%" }}>
                      <label className="mini-label">
                        Snapshot retention (days)
                        <input
                          type="number"
                          min={1}
                          max={3650}
                          value={retentionDrafts[inst.id]?.snapshotRetentionDays ?? ""}
                          onChange={(e) =>
                            setRetentionDrafts((prev) => ({
                              ...prev,
                              [inst.id]: { ...prev[inst.id], snapshotRetentionDays: e.target.value },
                            }))
                          }
                          style={{ width: 90 }}
                        />
                      </label>
                      <label className="mini-label">
                        Flagged-dispute hold buffer (days)
                        <input
                          type="number"
                          min={0}
                          max={3650}
                          value={retentionDrafts[inst.id]?.flaggedHoldBufferDays ?? ""}
                          onChange={(e) =>
                            setRetentionDrafts((prev) => ({
                              ...prev,
                              [inst.id]: { ...prev[inst.id], flaggedHoldBufferDays: e.target.value },
                            }))
                          }
                          style={{ width: 90 }}
                        />
                      </label>
                      <button
                        className="btn"
                        type="button"
                        onClick={() => saveRetention(inst)}
                        disabled={savingRetentionId === inst.id}
                      >
                        {savingRetentionId === inst.id ? "Saving…" : "Save retention"}
                      </button>
                      <span className="dash-sub" style={{ marginBottom: 0, flexBasis: "100%" }}>
                        Proctoring media (face/screen snapshots, voice-evidence clips) for this institution is
                        deleted {retentionDrafts[inst.id]?.snapshotRetentionDays || inst.snapshot_retention_days} days
                        after an exam's appeal window closes — unless a flag is still under dispute, in which case
                        it's held until {retentionDrafts[inst.id]?.flaggedHoldBufferDays || inst.flagged_hold_buffer_days}{" "}
                        days after that dispute is resolved. The appeal window itself is set per exam, in that exam's
                        settings.
                      </span>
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
                <label style={{ display: "block", fontSize: 13, color: "var(--muted, #5f6b66)" }}>
                  Country
                  <input type="text" value="Nigeria" readOnly disabled title="Varsitor is offered only to institutions in Nigeria for now" style={{ marginTop: 4 }} />
                  <span style={{ display: "block", fontSize: 12, marginTop: 2 }}>Only Nigeria for now.</span>
                </label>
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

          </>
          )}

          {tab === "people" && (
          <>
          <div className="card builder-card">
            <span className="eyebrow">Platform admins</span>
            <p className="dash-sub">
              Promote any email to platform admin — the seeded account isn't the only way in anymore. Works for an
              email with no matching institution domain (e.g. a personal address): if no staff account exists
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
                      title={admin.email === staff.email ? "You can revoke your own access too, as long as at least one admin remains" : undefined}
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
              <PasswordInput
               
                placeholder="Password (required only if creating a new account)"
                value={promoteForm.password}
                onChange={(e) => setPromoteForm((v) => ({ ...v, password: e.target.value }))}
              />
              <button className="btn primary" type="submit" disabled={promoting} style={{ width: "100%", justifyContent: "center" }}>
                {promoting ? "Promoting…" : "Promote to platform admin"}
              </button>
            </form>
          </div>

          <div className="card builder-card">
            <span className="eyebrow">Institution coordinators</span>
            <p className="dash-sub">
              Assign one Institution Coordinator per institution — full write access within that institution (faculties,
              departments, academic sessions, VC/Registrar/Accounts/Dean assignment), scoped to it, same promote-by-email,
              create-if-missing pattern as platform admins above.
            </p>

            {coordinatorsLoading ? (
              <p className="dash-sub">Loading…</p>
            ) : (
              <div className="question-list">
                {coordinators.map((c) => {
                  const inst = institutions.find((i) => i.id === c.institution_id);
                  return (
                    <div key={c.id} className="question-row" style={{ flexWrap: "wrap", gap: 10 }}>
                      <div style={{ minWidth: 220, flex: "1 1 auto" }}>
                        <strong>{c.full_name}</strong>
                        <div className="dash-sub" style={{ marginBottom: 0 }}>
                          {c.email} · {inst ? `${inst.short_name} — ${inst.name}` : "institution unknown"} · since{" "}
                          {new Date(c.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        className="btn danger"
                        type="button"
                        onClick={() => revokeCoordinator(c)}
                        disabled={coordinatorRevokingId === c.id}
                      >
                        {coordinatorRevokingId === c.id ? "Revoking…" : "Revoke"}
                      </button>
                    </div>
                  );
                })}
                {coordinators.length === 0 && <p className="dash-sub">No institution coordinators assigned yet.</p>}
              </div>
            )}

            <form onSubmit={assignCoordinator} className="new-exam-form" style={{ marginTop: 14 }}>
              <select
                required
                value={coordinatorForm.institutionId}
                onChange={(e) => setCoordinatorForm((v) => ({ ...v, institutionId: e.target.value }))}
              >
                <option value="">Institution…</option>
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>{inst.short_name} — {inst.name}</option>
                ))}
              </select>
              <input
                type="email"
                placeholder="Email (e.g. name@institution.edu)"
                value={coordinatorForm.email}
                onChange={(e) => setCoordinatorForm((v) => ({ ...v, email: e.target.value }))}
                required
              />
              <input
                type="text"
                placeholder="Full name (required only if creating a new account)"
                value={coordinatorForm.fullName}
                onChange={(e) => setCoordinatorForm((v) => ({ ...v, fullName: e.target.value }))}
              />
              <PasswordInput
               
                placeholder="Password (required only if creating a new account)"
                value={coordinatorForm.password}
                onChange={(e) => setCoordinatorForm((v) => ({ ...v, password: e.target.value }))}
              />
              <button className="btn primary" type="submit" disabled={coordinatorPromoting} style={{ width: "100%", justifyContent: "center" }}>
                {coordinatorPromoting ? "Assigning…" : "Assign as institution coordinator"}
              </button>
            </form>
          </div>
          </>
          )}
        </main>
      </div>
    </div>
  );
}
