import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Programme adverts (Admissions HOD, 2026-10-04). Up to 3 programmes are
// featured at the top of the application portal (top right on a laptop,
// under the welcome panel on a phone), rotating in the order set here.
// Each advert switches itself on and off between its show-from and
// show-until dates, and is hidden while its programme isn't accepting
// applications. See server routes/programmeAdverts.js.

const API_BASE = import.meta.env.VITE_API_URL || "/api";

const STATUS = {
  live: { label: "Live", color: "#2f7d4f" },
  scheduled: { label: "Scheduled", color: "#b7791f" },
  ended: { label: "Ended", color: "var(--ink-soft)" },
  paused: { label: "Hidden — programme closed to applications", color: "var(--ink-soft)" },
};

const BLANK = {
  programmeId: "",
  schoolName: "",
  mark: "",
  headline: "",
  ribbon: "Now admitting",
  description: "",
  facts: ["", "", "", ""],
  applyBy: "",
  buttonText: "",
  showFrom: "",
  showUntil: "",
};

function draftFrom(ad) {
  if (!ad) return { ...BLANK, facts: [...BLANK.facts] };
  const facts = [...(ad.facts || [])];
  while (facts.length < 4) facts.push("");
  return {
    programmeId: ad.programmeId,
    schoolName: ad.schoolName || "",
    mark: ad.mark || "",
    headline: ad.headline || "",
    ribbon: ad.ribbon || "",
    description: ad.description || "",
    facts,
    applyBy: ad.applyBy || "",
    buttonText: ad.buttonText || "",
    showFrom: ad.showFrom || "",
    showUntil: ad.showUntil || "",
  };
}

function formatDate(d) {
  if (!d) return null;
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function showingText(ad) {
  const from = formatDate(ad.showFrom);
  const until = formatDate(ad.showUntil);
  if (from && until) return `${from} – ${until}`;
  if (from) return `From ${from}`;
  if (until) return `Until ${until}`;
  return "Until applications close";
}

export default function ProgrammeAdverts() {
  const [data, setData] = useState(null);
  const [programmes, setProgrammes] = useState([]);
  const [editing, setEditing] = useState(null); // advert id, "new", or null
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function load() {
    staffApi.listAdverts().then(setData).catch((err) => setError(err.message));
    staffApi.getAdmissionSetup().then((r) => setProgrammes(r.programmes || [])).catch(() => {});
  }
  useEffect(load, []);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function open(ad) {
    setError(null);
    setEditing(ad ? ad.id : "new");
    setDraft(draftFrom(ad));
  }

  function pickProgramme(id) {
    const p = programmes.find((x) => x.id === id);
    setDraft((d) => ({
      ...d,
      programmeId: id,
      headline: d.headline || (p ? p.degreeAwarded || p.name : ""),
      buttonText: d.buttonText || (p ? `Apply for ${p.degreeAwarded || p.name}`.slice(0, 30) : ""),
    }));
  }

  async function run(fn, msg) {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      setData(res);
      if (msg) flash(msg);
      return res;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    const payload = { ...draft, facts: draft.facts.map((f) => f.trim()).filter(Boolean) };
    const res =
      editing === "new"
        ? await run(() => staffApi.createAdvert(payload), "Advert added to the application portal.")
        : await run(() => staffApi.updateAdvert(editing, payload), "Advert saved.");
    if (res) {
      if (editing === "new" && res.createdId) setEditing(res.createdId);
      else setEditing(null);
    }
  }

  async function remove(ad) {
    if (!window.confirm(`Remove the advert for ${ad.programmeName}?`)) return;
    const res = await run(() => staffApi.deleteAdvert(ad.id), "Advert removed.");
    if (res) setEditing(null);
  }

  async function uploadImage(ad, file) {
    if (!file) return;
    await run(() => staffApi.uploadAdvertImage(ad.id, file), "Banner image uploaded.");
  }

  const adverts = data?.adverts || [];
  const max = data?.max || 3;
  const current = editing && editing !== "new" ? adverts.find((a) => a.id === editing) : null;
  const programmesSorted = [...programmes].sort((a, b) => (a.level || "").localeCompare(b.level || "") || (a.name || "").localeCompare(b.name || ""));

  return (
    <CollapsibleSection
      title={`Programme adverts${data ? ` (${adverts.length} of ${max})` : ""}`}
      subtitle={`Feature up to ${max} programmes at the top of the application portal. With more than one, they rotate in the order below.`}
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!data ? (
        <p className="dash-sub">Loading…</p>
      ) : (
        <>
          {adverts.length > 0 && (
            <div style={{ overflow: "auto", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 12 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Programme</th>
                    <th>Headline</th>
                    <th>Showing</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {adverts.map((ad, i) => (
                    <tr key={ad.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {i + 1}{" "}
                        {i > 0 && (
                          <button type="button" className="btn tiny" aria-label="Move up" disabled={busy} onClick={() => run(() => staffApi.moveAdvert(ad.id, "up"))}>↑</button>
                        )}{" "}
                        {i < adverts.length - 1 && (
                          <button type="button" className="btn tiny" aria-label="Move down" disabled={busy} onClick={() => run(() => staffApi.moveAdvert(ad.id, "down"))}>↓</button>
                        )}
                      </td>
                      <td>
                        {ad.programmeName}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{ad.programmeLevel === "postgraduate" ? "Postgraduate" : "Undergraduate"}</div>
                      </td>
                      <td>
                        {[ad.mark, ad.headline].filter(Boolean).join(" — ")}
                        {ad.schoolName && <div className="dash-sub" style={{ marginBottom: 0 }}>{ad.schoolName}</div>}
                      </td>
                      <td>{showingText(ad)}</td>
                      <td><strong style={{ color: STATUS[ad.status]?.color }}>{STATUS[ad.status]?.label || ad.status}</strong></td>
                      <td>
                        <button type="button" className={`btn tiny${editing === ad.id ? " primary" : ""}`} onClick={() => (editing === ad.id ? setEditing(null) : open(ad))}>
                          {editing === ad.id ? "Close" : "Edit"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {adverts.length === 0 && editing !== "new" && (
            <p className="dash-sub">No adverts yet. Feature a programme you want more applicants for, such as a new MBA or a programme with places left.</p>
          )}

          {!editing && adverts.length < max && (
            <button type="button" className="btn primary" onClick={() => open(null)}>+ Add an advert</button>
          )}

          {editing && draft && (
            <form onSubmit={save} className="admission-newprog">
              <strong>{editing === "new" ? "New advert" : `Edit advert ${adverts.findIndex((a) => a.id === editing) + 1}`}</strong>
              <div className="fee-grid" style={{ marginTop: 10 }}>
                <label className="fee-field" style={{ gridColumn: "span 2" }}>
                  <span>Programme</span>
                  <select required value={draft.programmeId} onChange={(e) => pickProgramme(e.target.value)}>
                    <option value="">Choose…</option>
                    {programmesSorted.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.degreeAwarded || p.name} ({p.level === "postgraduate" ? "Postgraduate" : "Undergraduate"}){p.acceptingApplications ? "" : " — closed to applications"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="fee-field" style={{ gridColumn: "span 2" }}>
                  <span>School or institute running it (optional)</span>
                  <input value={draft.schoolName} maxLength={60} placeholder="e.g. St Luke Business School" onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Short mark — big text, up to 6 letters</span>
                  <input value={draft.mark} maxLength={6} placeholder="e.g. MBA" onChange={(e) => setDraft({ ...draft, mark: e.target.value })} />
                </label>
                <label className="fee-field" style={{ gridColumn: "span 2" }}>
                  <span>Headline</span>
                  <input required value={draft.headline} maxLength={80} placeholder="e.g. Master of Business Administration" onChange={(e) => setDraft({ ...draft, headline: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Ribbon</span>
                  <input value={draft.ribbon} maxLength={24} placeholder="e.g. Now admitting" onChange={(e) => setDraft({ ...draft, ribbon: e.target.value })} />
                </label>
                <label className="fee-field" style={{ gridColumn: "1 / -1" }}>
                  <span>Short description ({draft.description.length} / 160)</span>
                  <textarea rows={2} maxLength={160} value={draft.description} placeholder="One or two sentences on why to choose this programme." onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                </label>
                {draft.facts.map((f, i) => (
                  <label key={i} className="fee-field">
                    <span>Key fact {i + 1}{i === 3 ? " (optional)" : ""}</span>
                    <input
                      value={f}
                      maxLength={60}
                      placeholder={["Study mode: Weekends", "Duration: 18 months", "Starts: January 2027", "Tuition: ₦1,850,000"][i]}
                      onChange={(e) => setDraft({ ...draft, facts: draft.facts.map((x, k) => (k === i ? e.target.value : x)) })}
                    />
                  </label>
                ))}
                <label className="fee-field">
                  <span>Apply by (optional)</span>
                  <input type="date" value={draft.applyBy} onChange={(e) => setDraft({ ...draft, applyBy: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Button text</span>
                  <input value={draft.buttonText} maxLength={30} placeholder="e.g. Apply for the MBA" onChange={(e) => setDraft({ ...draft, buttonText: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Show from (optional)</span>
                  <input type="date" value={draft.showFrom} onChange={(e) => setDraft({ ...draft, showFrom: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Show until (optional)</span>
                  <input type="date" value={draft.showUntil} onChange={(e) => setDraft({ ...draft, showUntil: e.target.value })} />
                </label>
              </div>
              <p className="dash-sub" style={{ marginTop: 8 }}>
                Write each key fact as “Label: value” — for example “Duration: 18 months”. It shows as a small label over the value.
              </p>

              {current && (
                <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                  <strong style={{ fontSize: 13.5 }}>Banner image (optional):</strong>
                  {current.imagePath ? (
                    <>
                      <img src={`${API_BASE}${current.imagePath}`} alt="" style={{ height: 44, borderRadius: 4, border: "1px solid var(--border)" }} />
                      <button type="button" className="btn tiny" disabled={busy} onClick={() => run(() => staffApi.removeAdvertImage(current.id), "Banner image removed.")}>Remove image</button>
                    </>
                  ) : (
                    <span className="dash-sub" style={{ marginBottom: 0 }}>None — the coloured band with the short mark is shown.</span>
                  )}
                  <label className="btn tiny" style={{ cursor: "pointer" }}>
                    {current.imagePath ? "Replace image" : "Upload image"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { uploadImage(current, e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <span className="dash-sub" style={{ marginBottom: 0 }}>JPEG, PNG or WebP, up to 2 MB, wide (about 3:1).</span>
                </div>
              )}
              {editing === "new" && <p className="dash-sub">You can add a banner image after saving.</p>}

              <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : editing === "new" ? "Add advert" : "Save advert"}</button>
                <button type="button" className="btn" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                {current && (
                  <button type="button" className="btn" disabled={busy} onClick={() => remove(current)}>Remove advert</button>
                )}
              </div>
            </form>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
