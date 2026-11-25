// Thesis format rules for a department (2026-11-23). The HOD, or the thesis (PG) coordinator the HOD names, sets the
// rules for each programme: from a template, another programme's rules, or a correctly formatted sample thesis
// (its settings are read and filled in for review). Saved as a draft; "Publish" makes a new numbered version that
// students check against and download as a PDF. The second tab lists students' final submissions: the coordinator
// opens each report, confirms that the handed-in copy is the same file, and confirms or returns it.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { thesisApi } from "../lib/thesisApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";

const CATALOG = {
  certification: "Certification",
  declaration: "Declaration of originality",
  ai_declaration: "AI use declaration",
  ethics_statement: "Ethics approval statement",
  similarity_statement: "Similarity (Turnitin) statement",
  dedication: "Dedication",
  acknowledgements: "Acknowledgements",
  abstract: "Abstract",
  toc: "Table of contents",
  list_tables: "List of tables",
  list_figures: "List of figures",
  abbreviations: "List of abbreviations",
};
const TABS = [
  ["page", "Page"],
  ["text", "Text and language"],
  ["front", "Front pages"],
  ["chapters", "Chapters"],
  ["captions", "Tables and figures"],
  ["refs", "References"],
  ["appendices", "Appendices"],
  ["similarity", "Similarity"],
];
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const clone = (o) => JSON.parse(JSON.stringify(o));

export default function ThesisRules() {
  const navigate = useNavigate();
  const who = getStoredStaff();
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [view, setView] = useState("rules");
  const [selId, setSelId] = useState("");

  useEffect(() => {
    if (!who) navigate("/staff/login");
  }, [who, navigate]);
  const load = () =>
    thesisApi
      .overview("staff")
      .then((d) => {
        // Only the HOD and the thesis coordinator the HOD names set rules: everyone else goes to the checker.
        if (d.department && !d.me?.canManage) {
          navigate("/staff/thesis-check", { replace: true });
          return;
        }
        setOv(d);
        setSelId((cur) => (cur && d.sets.some((s) => s.id === cur) ? cur : d.sets[0]?.id || ""));
      })
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{who.institutionName}</span>
          <span className="dash-exam-name mono">{who.fullName}</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <button
            className="btn"
            onClick={() => {
              clearSession();
              navigate("/staff/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="subx thx wide">
        <span className="subx-kicker">
          <Link to="/staff/tools">Tools</Link> › <Link to="/staff/thesis-check">Thesis format checker</Link> › Department
        </span>
        <h1 className="thx-h">Thesis rules{ov?.department ? ` · ${ov.department.name}` : ""}</h1>
        {err && <p className="thx-err">{err}</p>}
        {msg && <p className="thx-note ok">{msg}</p>}
        {!ov && !err && <p className="dash-sub">Loading…</p>}
        {ov && !ov.department && <p className="thx-note">You aren't in a department yet.</p>}
        {ov?.department && !ov.me.canManage && (
          <p className="thx-note">
            Only the HOD or the thesis coordinator can set the department's thesis rules.
            {ov.coordinator ? ` Your thesis coordinator is ${ov.coordinator.name}.` : ""} You can still <Link to="/staff/thesis-check">check a file</Link>.
          </p>
        )}
        {ov?.department && ov.me.canManage && (
          <>
            <Coordinator ov={ov} reload={load} setErr={setErr} />
            <div className="thx-tabs" role="tablist">
              <button role="tab" aria-selected={view === "rules"} className={view === "rules" ? "on" : ""} onClick={() => setView("rules")}>
                Rules
              </button>
              <button role="tab" aria-selected={view === "subs"} className={view === "subs" ? "on" : ""} onClick={() => setView("subs")}>
                Final submissions
              </button>
            </div>
            {view === "rules" ? (
              <RulesView ov={ov} selId={selId} setSelId={setSelId} reload={load} setErr={setErr} setMsg={setMsg} />
            ) : (
              <Submissions setErr={setErr} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Coordinator({ ov, reload, setErr }) {
  if (!ov.me.isHod) return <p className="thx-small">You're the department's thesis coordinator, named by the HOD.</p>;
  return (
    <div className="thx-coord">
      <span>Thesis (PG) coordinator, who can also set these rules and confirm final submissions:</span>
      <select
        value={ov.coordinator?.id || ""}
        onChange={async (e) => {
          setErr("");
          try {
            await thesisApi.setCoordinator(e.target.value || null);
            reload();
          } catch (x) {
            setErr(x.message);
          }
        }}
      >
        <option value="">Nobody (only you, the HOD)</option>
        {ov.staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}

// ------------------------------------------------------------------ rules
function RulesView({ ov, selId, setSelId, reload, setErr, setMsg }) {
  const [adding, setAdding] = useState(!ov.sets.length);
  return (
    <div className="thx-cols">
      <aside className="thx-sets">
        {ov.sets.map((s) => (
          <button key={s.id} className={"thx-set" + (s.id === selId && !adding ? " on" : "")} onClick={() => (setSelId(s.id), setAdding(false))}>
            <b>{s.label}</b>
            <span>{s.version ? `v${s.version}${s.unpublishedChanges ? " · unpublished changes" : ""}` : "Not published yet"}</span>
          </button>
        ))}
        <button className={"thx-set add" + (adding ? " on" : "")} onClick={() => setAdding(true)}>
          + New rules
        </button>
      </aside>
      <div className="thx-main">
        {adding ? (
          <NewSet
            ov={ov}
            setErr={setErr}
            onMade={async (id) => {
              await reload();
              setSelId(id);
              setAdding(false);
            }}
          />
        ) : selId ? (
          <Editor key={selId} id={selId} ov={ov} reload={reload} setErr={setErr} setMsg={setMsg} onRemoved={() => (setSelId(""), reload())} />
        ) : null}
      </div>
    </div>
  );
}

function NewSet({ ov, setErr, onMade }) {
  const [label, setLabel] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [from, setFrom] = useState(ov.templates[0]?.key || "vancouver");
  const [work, setWork] = useState("dissertation");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="thx-card"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr("");
        setBusy(true);
        try {
          const r = await thesisApi.createSet({ label, programmeId: programmeId || null, from, work });
          onMade(r.id);
        } catch (x) {
          setErr(x.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <strong>New thesis rules</strong>
      <p className="thx-small">One set of rules per kind of work, for example "BSc project", "MSc dissertation", "PhD thesis".</p>
      <label className="thx-f">
        <span>Name</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="MSc dissertation" required maxLength={80} />
      </label>
      <label className="thx-f">
        <span>Programme (students on it get these rules first)</span>
        <select value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}>
          <option value="">Any programme in the department</option>
          {ov.programmes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="thx-f">
        <span>Called a</span>
        <input value={work} onChange={(e) => setWork(e.target.value)} list="thx-works" maxLength={40} />
        <datalist id="thx-works">
          <option value="thesis" />
          <option value="dissertation" />
          <option value="mini-thesis" />
          <option value="project" />
          <option value="research report" />
        </datalist>
      </label>
      <label className="thx-f">
        <span>Start from</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {ov.templates.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
          {ov.sets.map((s) => (
            <option key={s.id} value={"copy:" + s.id}>
              A copy of "{s.label}"
            </option>
          ))}
        </select>
      </label>
      <p className="thx-small">You can then upload a correctly formatted sample thesis to fill in the settings from it.</p>
      <div className="thx-actions">
        <button className="btn primary" disabled={busy}>
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
    </form>
  );
}

function Editor({ id, ov, reload, setErr, setMsg, onRemoved }) {
  const [data, setData] = useState(null);
  const [rules, setRules] = useState(null);
  const [label, setLabel] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [tab, setTab] = useState("page");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState(null);
  const [saved, setSaved] = useState("");
  const sampleRef = useRef(null);

  const loadSet = () =>
    thesisApi
      .getSet(id)
      .then((d) => {
        setData(d);
        setRules(d.draft);
        setLabel(d.label);
        setProgrammeId(d.programmeId || "");
        setSaved(JSON.stringify([d.draft, d.label, d.programmeId || ""]));
      })
      .catch((e) => setErr(e.message));
  useEffect(() => {
    loadSet();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = useMemo(() => rules && saved !== JSON.stringify([rules, label, programmeId]), [rules, label, programmeId, saved]);
  if (!data || !rules) return <p className="dash-sub">Loading…</p>;

  const up = (fn) =>
    setRules((r) => {
      const n = clone(r);
      fn(n);
      return n;
    });
  const run = async (what, fn) => {
    setErr("");
    setMsg("");
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const save = () =>
    run("Saving…", async () => {
      const r = await thesisApi.saveSet(id, { rules, label, programmeId: programmeId || null });
      setRules(r.rules);
      setSaved(JSON.stringify([r.rules, label, programmeId]));
      reload();
    });
  const nextV = (data.version || 0) + 1;

  return (
    <div className="thx-card">
      <div className="thx-top">
        <div className="thx-what">
          <input className="thx-title-in" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Name" maxLength={80} />
          <span>
            {data.version ? `Published v${data.version} by ${data.publishedBy}, ${day(data.publishedAt)}` : "Not published yet: students can't use these rules until you publish them."}
            {dirty ? " · unsaved changes" : data.unpublishedChanges && data.version ? " · saved changes not yet published" : ""}
          </span>
        </div>
        <div className="thx-actions">
          <button className="btn" disabled={!!busy} onClick={() =>
              run("Making PDF…", async () => {
                if (dirty) {
                  const r = await thesisApi.saveSet(id, { rules, label, programmeId: programmeId || null });
                  setRules(r.rules);
                  setSaved(JSON.stringify([r.rules, label, programmeId]));
                  reload();
                }
                await thesisApi.rulesPdf("staff", id, true);
              })
            }>
            Preview student PDF
          </button>
          <button className="btn" disabled={!!busy || !dirty} onClick={save}>
            {busy === "Saving…" ? busy : "Save draft"}
          </button>
          <button
            className="btn primary"
            disabled={!!busy || (!dirty && !data.unpublishedChanges)}
            onClick={() => {
              if (!window.confirm(`Publish these rules as version ${nextV}? Students' next checks will use them.`)) return;
              run("Publishing…", async () => {
                if (dirty) await thesisApi.saveSet(id, { rules, label, programmeId: programmeId || null });
                await thesisApi.publish(id);
                setMsg(`Version ${nextV} of "${label}" is published. Students now check against it and download it as a PDF.`);
                await loadSet();
                reload();
              });
            }}
          >
            {busy === "Publishing…" ? busy : `Publish v${nextV}`}
          </button>
        </div>
      </div>

      <div className="thx-from">
        <span>Fill in from:</span>
        <label className="thx-chip">
          {busy === "Reading the sample…" ? busy : "Upload a sample thesis (.docx)"}
          <input
            ref={sampleRef}
            type="file"
            accept=".docx"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              run("Reading the sample…", async () => {
                const r = await thesisApi.learn(id, f, rules);
                setRules(r.rules);
                setNotes(r.notes);
              });
            }}
          />
        </label>
        <label className="thx-f inline">
          <span>Programme</span>
          <select value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}>
            <option value="">Any programme</option>
            {ov.programmes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {notes && (
        <div className="thx-note soft">
          <b>Read from the sample: check each tab, then save.</b>
          <ul>
            {notes.map((n, k) => (
              <li key={k}>{n}</li>
            ))}
          </ul>
          <button className="btn small" onClick={() => setNotes(null)}>
            Got it
          </button>
        </div>
      )}

      <div className="thx-edit">
        <nav className="thx-nav">
          {TABS.map(([k, t]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {t}
            </button>
          ))}
        </nav>
        <div className="thx-pane">
          {tab === "page" && <PageTab r={rules} up={up} />}
          {tab === "text" && <TextTab r={rules} up={up} />}
          {tab === "front" && <FrontTab r={rules} up={up} />}
          {tab === "chapters" && <ChaptersTab r={rules} up={up} />}
          {tab === "captions" && <CaptionsTab r={rules} up={up} />}
          {tab === "refs" && <RefsTab r={rules} up={up} />}
          {tab === "appendices" && <AppendixTab r={rules} up={up} />}
          {tab === "similarity" && <SimilarityTab r={rules} up={up} />}
        </div>
      </div>
      <div className="thx-actions bottom">
        <button
          className="btn danger-text"
          onClick={() => {
            if (!window.confirm(`Remove "${data.label}"? Students will no longer see these rules. Past reports are kept.`)) return;
            run("", async () => {
              await thesisApi.removeSet(id);
              onRemoved();
            });
          }}
        >
          Remove these rules
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ form pieces
const Num = ({ label, value, onChange, step = 1, min = 0, max, suffix }) => (
  <label className="thx-f">
    <span>{label}</span>
    <span className="thx-num">
      <input type="number" value={value ?? ""} step={step} min={min} max={max} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
      {suffix && <em>{suffix}</em>}
    </span>
  </label>
);
const Sel = ({ label, value, onChange, options }) => (
  <label className="thx-f">
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  </label>
);
const Tick = ({ label, checked, onChange }) => (
  <label className="thx-tick">
    <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{label}</span>
  </label>
);
const ALIGNS = [
  ["justify", "Justified"],
  ["left", "Left"],
  ["center", "Centred"],
  ["right", "Right"],
];
const NUMFMTS = [
  ["lowerRoman", "i, ii, iii"],
  ["upperRoman", "I, II, III"],
  ["decimal", "1, 2, 3"],
];

function PageTab({ r, up }) {
  const cm = r.terms.unit === "cm";
  const show = (v) => Math.round((cm ? v * 2.54 : v) * 100) / 100;
  const set = (side) => (v) => up((n) => (n.page.margins[side] = v == null ? n.page.margins[side] : cm ? v / 2.54 : v));
  return (
    <>
      <div className="thx-row">
        <Sel label="Paper" value={r.page.size} onChange={(v) => up((n) => (n.page.size = v))} options={[["A4", "A4"], ["Letter", "Letter (US)"]]} />
        <Sel label="Measure in" value={r.terms.unit} onChange={(v) => up((n) => (n.terms.unit = v))} options={[["in", "inches"], ["cm", "centimetres"]]} />
      </div>
      <div className="thx-row">
        {["top", "bottom", "left", "right"].map((s) => (
          <Num key={s} label={`${s[0].toUpperCase() + s.slice(1)} margin${s === "left" ? " (binding)" : ""}`} value={show(r.page.margins[s])} step={cm ? 0.1 : 0.05} onChange={set(s)} suffix={cm ? "cm" : "in"} />
        ))}
      </div>
      <Tick label="Landscape pages allowed for wide tables and figures" checked={r.page.allowLandscape} onChange={(v) => up((n) => (n.page.allowLandscape = v))} />
      <h4>Length (optional)</h4>
      <div className="thx-row">
        <Num label="At least" value={r.page.limit?.minPages} min={1} onChange={(v) => up((n) => (n.page.limit = { ...(n.page.limit || { scope: "main" }), minPages: v || null }))} suffix="pages" />
        <Num label="At most" value={r.page.limit?.maxPages} min={1} onChange={(v) => up((n) => (n.page.limit = { ...(n.page.limit || { scope: "main" }), maxPages: v || null }))} suffix="pages" />
        <Sel
          label="Counted"
          value={r.page.limit?.scope || "main"}
          onChange={(v) => up((n) => (n.page.limit = { ...(n.page.limit || {}), scope: v }))}
          options={[["main", "From Chapter One to the end of the references"], ["all", "The whole document"]]}
        />
      </div>
      <p className="thx-small">Leave both empty for no limit. Pages are estimated from the file; a file within 3% of a limit gets advice to check the page count in Word rather than a fail.</p>
      <div className="thx-row">
        <Sel label="Front pages numbered" value={r.page.pageNumbers.front} onChange={(v) => up((n) => (n.page.pageNumbers.front = v))} options={NUMFMTS} />
        <Sel label="Chapters numbered (from 1)" value={r.page.pageNumbers.main} onChange={(v) => up((n) => (n.page.pageNumbers.main = v))} options={NUMFMTS} />
        <Sel
          label="Page number position"
          value={r.page.pageNumbers.position}
          onChange={(v) => up((n) => (n.page.pageNumbers.position = v))}
          options={[["bottom-center", "Bottom centre"], ["bottom-right", "Bottom right"], ["bottom-left", "Bottom left"], ["top-center", "Top centre"], ["top-right", "Top right"], ["top-left", "Top left"]]}
        />
      </div>
    </>
  );
}

function TextTab({ r, up }) {
  return (
    <>
      <div className="thx-row">
        <label className="thx-f">
          <span>Body font</span>
          <input value={r.text.body.font} list="thx-fonts" onChange={(e) => up((n) => (n.text.body.font = e.target.value))} />
          <datalist id="thx-fonts">
            {["Times New Roman", "Arial", "Calibri", "Cambria", "Georgia", "Book Antiqua", "Garamond", "Century Gothic"].map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </label>
        <Num label="Size" value={r.text.body.size} step={0.5} min={6} onChange={(v) => up((n) => (n.text.body.size = v ?? 12))} suffix="pt" />
        <Sel label="Line spacing" value={String(r.text.body.spacing)} onChange={(v) => up((n) => (n.text.body.spacing = Number(v)))} options={[["1", "Single"], ["1.15", "1.15"], ["1.5", "1.5 lines"], ["2", "Double"]]} />
        <Sel label="Alignment" value={r.text.body.align} onChange={(v) => up((n) => (n.text.body.align = v))} options={ALIGNS} />
      </div>
      <table className="thx-table">
        <thead>
          <tr>
            <th>Headings</th>
            <th>Size (pt)</th>
            <th>Bold</th>
            <th>CAPITALS</th>
            <th>Alignment</th>
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3].map((l) => (
            <tr key={l}>
              <td>Level {l}{l === 1 ? " (chapter titles)" : l === 2 ? " (2.1)" : " (2.1.1)"}</td>
              <td>
                <input type="number" step={0.5} value={r.text.headings[l].size} onChange={(e) => up((n) => (n.text.headings[l].size = Number(e.target.value)))} />
              </td>
              <td>
                <input type="checkbox" checked={r.text.headings[l].bold} onChange={(e) => up((n) => (n.text.headings[l].bold = e.target.checked))} />
              </td>
              <td>
                <input type="checkbox" checked={r.text.headings[l].caps} onChange={(e) => up((n) => (n.text.headings[l].caps = e.target.checked))} />
              </td>
              <td>
                <select value={r.text.headings[l].align} onChange={(e) => up((n) => (n.text.headings[l].align = e.target.value))}>
                  {ALIGNS.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="thx-row">
        <Num label="Table text from" value={r.text.tables.size} step={0.5} onChange={(v) => up((n) => (n.text.tables.size = v ?? 10))} suffix="pt" />
        <Num label="to" value={r.text.tables.sizeMax} step={0.5} onChange={(v) => up((n) => (n.text.tables.sizeMax = v ?? 12))} suffix="pt" />
        <Sel label="Reference list spacing" value={String(r.text.references.spacing)} onChange={(v) => up((n) => (n.text.references.spacing = Number(v)))} options={[["1", "Single"], ["1.5", "1.5 lines"], ["2", "Double"]]} />
      </div>
      <div className="thx-row">
        <label className="thx-f">
          <span>The work is called a</span>
          <input value={r.terms.work} onChange={(e) => up((n) => (n.terms.work = e.target.value))} list="thx-works2" />
          <datalist id="thx-works2">
            {["thesis", "dissertation", "mini-thesis", "project", "research report"].map((w) => (
              <option key={w} value={w} />
            ))}
          </datalist>
        </label>
        <Sel
          label="Chapter labels"
          value={r.terms.chapterLabel}
          onChange={(v) => up((n) => (n.terms.chapterLabel = v))}
          options={[["CHAPTER ONE", "CHAPTER ONE"], ["Chapter One", "Chapter One"], ["CHAPTER 1", "CHAPTER 1"], ["Chapter 1", "Chapter 1"], ["1", "1 Introduction (number only)"]]}
        />
        <Sel label="Spelling" value={r.terms.spelling} onChange={(v) => up((n) => (n.terms.spelling = v))} options={[["UK", "UK English"], ["US", "US English"], ["any", "Don't check"]]} />
      </div>
    </>
  );
}

function FrontTab({ r, up }) {
  const missing = Object.keys(CATALOG).filter((k) => !r.front.sections.some((s) => s.key === k));
  const move = (i, d) => up((n) => n.front.sections.splice(i + d, 0, n.front.sections.splice(i, 1)[0]));
  return (
    <>
      <Tick label="Must be in this order" checked={r.front.order} onChange={(v) => up((n) => (n.front.order = v))} />
      <ol className="thx-list">
        {r.front.sections.map((s, i) => (
          <li key={s.key + i} className={s.key === "ai_declaration" ? "hl" : ""}>
            <div className="thx-li">
              <span className="thx-move">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                  ↑
                </button>
                <button type="button" disabled={i === r.front.sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                  ↓
                </button>
              </span>
              <input value={s.title} disabled={s.key === "title_page"} onChange={(e) => up((n) => (n.front.sections[i].title = e.target.value))} />
              <Tick label="Required" checked={s.required} onChange={(v) => up((n) => (n.front.sections[i].required = v))} />
              {s.key !== "title_page" && (
                <button type="button" className="thx-x" onClick={() => up((n) => n.front.sections.splice(i, 1))} aria-label="Remove">
                  ✕
                </button>
              )}
            </div>
            {s.key === "title_page" && <p className="thx-small">Checked for: the degree statement, a registration number, and the month and year.</p>}
            {s.key === "ai_declaration" && (
              <label className="thx-f">
                <span>What students must state (shown in the rules PDF and to students who leave it out)</span>
                <textarea rows={3} value={s.wording || ""} onChange={(e) => up((n) => (n.front.sections[i].wording = e.target.value))} />
              </label>
            )}
            {s.key === "abstract" && (
              <div className="thx-row">
                <Num label="Most words" value={r.abstract.maxWords} onChange={(v) => up((n) => (n.abstract.maxWords = v || 0))} />
                <Num label="Keywords from" value={r.abstract.keywords.min} onChange={(v) => up((n) => (n.abstract.keywords.min = v || 0))} />
                <Num label="to" value={r.abstract.keywords.max} onChange={(v) => up((n) => (n.abstract.keywords.max = v || 0))} />
                <Tick label="Structured (Background, Aim, Methods, Results, Conclusion)" checked={r.abstract.structured} onChange={(v) => up((n) => (n.abstract.structured = v))} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="thx-row">
        <select
          value=""
          onChange={(e) => {
            const k = e.target.value;
            if (!k) return;
            up((n) => n.front.sections.push(k === "custom" ? { key: "custom", title: "New section", aliases: [], required: true } : { key: k, title: CATALOG[k], aliases: [], required: true }));
          }}
        >
          <option value="">+ Add a section…</option>
          {missing.map((k) => (
            <option key={k} value={k}>
              {CATALOG[k]}
            </option>
          ))}
          <option value="custom">Another section (type its title)</option>
        </select>
      </div>
      <h4>Ethics</h4>
      <Tick label="Ethics approval must be stated" checked={r.integrity.ethics.required} onChange={(v) => up((n) => (n.integrity.ethics.required = v))} />
      <Tick label="With the committee's approval (reference) number" checked={r.integrity.ethics.numberRequired} onChange={(v) => up((n) => (n.integrity.ethics.numberRequired = v))} />
      <Tick label="And the approval letter as an appendix" checked={r.integrity.ethics.appendixRequired} onChange={(v) => up((n) => (n.integrity.ethics.appendixRequired = v))} />
    </>
  );
}

function ChaptersTab({ r, up }) {
  return (
    <>
      <div className="thx-row">
        <Sel label="Heading numbering" value={r.chapters.numbering} onChange={(v) => up((n) => (n.chapters.numbering = v))} options={[["decimal", "By chapter: 2.1, 2.1.1"], ["none", "Not checked"]]} />
        <Tick label="Check the required sections in each chapter" checked={r.chapters.subsectionsRequired} onChange={(v) => up((n) => (n.chapters.subsectionsRequired = v))} />
      </div>
      {r.chapters.list.map((c, i) => (
        <details key={i} className="thx-chap" open={i === 0}>
          <summary>
            Chapter {c.n}: {c.title} <span>{c.subsections.filter((s) => s.required).length} required sections</span>
          </summary>
          <div className="thx-row">
            <label className="thx-f">
              <span>Title</span>
              <input value={c.title} onChange={(e) => up((n) => (n.chapters.list[i].title = e.target.value))} />
            </label>
            <Num label="Fewest words" value={c.minWords} onChange={(v) => up((n) => (n.chapters.list[i].minWords = v || null))} />
            <Num label="Most words" value={c.maxWords} onChange={(v) => up((n) => (n.chapters.list[i].maxWords = v || null))} />
          </div>
          <p className="thx-small">Each section needs its own heading. "Also accepted" lists other wordings (separate them with commas).</p>
          {c.subsections.map((s, j) => (
            <div key={j} className="thx-li sub">
              <input value={s.title} onChange={(e) => up((n) => (n.chapters.list[i].subsections[j].title = e.target.value))} aria-label="Section" />
              <input
                className="alias"
                value={s.aliases.filter((a) => a !== s.title.toLowerCase()).join(", ")}
                placeholder="Also accepted"
                onChange={(e) => up((n) => (n.chapters.list[i].subsections[j].aliases = [s.title.toLowerCase(), ...e.target.value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)]))}
              />
              <Tick label="Required" checked={s.required} onChange={(v) => up((n) => (n.chapters.list[i].subsections[j].required = v))} />
              <button type="button" className="thx-x" onClick={() => up((n) => n.chapters.list[i].subsections.splice(j, 1))} aria-label="Remove">
                ✕
              </button>
            </div>
          ))}
          <div className="thx-actions">
            <button type="button" className="btn small" onClick={() => up((n) => n.chapters.list[i].subsections.push({ title: "New section", aliases: [], required: true }))}>
              + Section
            </button>
            <button type="button" className="btn small danger-text" onClick={() => up((n) => (n.chapters.list.splice(i, 1), n.chapters.list.forEach((x, k) => (x.n = k + 1))))}>
              Remove chapter
            </button>
          </div>
        </details>
      ))}
      <button type="button" className="btn small" onClick={() => up((n) => n.chapters.list.push({ n: n.chapters.list.length + 1, title: "New chapter", minWords: null, maxWords: null, subsections: [] }))}>
        + Chapter
      </button>
    </>
  );
}

function CaptionsTab({ r, up }) {
  const C = r.captions;
  return (
    <>
      <div className="thx-row">
        <label className="thx-f">
          <span>Table captions start</span>
          <input value={C.table.label} onChange={(e) => up((n) => (n.captions.table.label = e.target.value))} />
        </label>
        <Sel label="Placed" value={C.table.position} onChange={(v) => up((n) => (n.captions.table.position = v))} options={[["above", "Above the table"], ["below", "Below the table"]]} />
      </div>
      <div className="thx-row">
        <label className="thx-f">
          <span>Figure captions start</span>
          <input value={C.figure.label} onChange={(e) => up((n) => (n.captions.figure.label = e.target.value))} />
        </label>
        <Sel label="Placed" value={C.figure.position} onChange={(v) => up((n) => (n.captions.figure.position = v))} options={[["below", "Below the figure"], ["above", "Above the figure"]]} />
      </div>
      <div className="thx-row">
        <Sel label="Numbering" value={C.numbering} onChange={(v) => up((n) => (n.captions.numbering = v))} options={[["chapter", "By chapter: Table 2.1"], ["continuous", "Through the document: Table 3"]]} />
        <Sel label="After the number" value={C.separator} onChange={(v) => up((n) => (n.captions.separator = v))} options={[[":", "Table 2.1: Title"], [".", "Table 2.1. Title"], [" -", "Table 2.1 - Title"], ["none", "Table 2.1 Title"]]} />
      </div>
      <Tick label="Every table and figure must be mentioned in the text" checked={C.mentionedInText} onChange={(v) => up((n) => (n.captions.mentionedInText = v))} />
      <Tick label='A source line is needed under each ("Source: …")' checked={C.sourceRequired} onChange={(v) => up((n) => (n.captions.sourceRequired = v))} />
    </>
  );
}

function RefsTab({ r, up }) {
  const rec = r.references.recency;
  return (
    <>
      <div className="thx-row">
        <Sel label="Style" value={r.references.style} onChange={(v) => up((n) => (n.references.style = v))} options={[["APA7", "APA 7th edition"], ["Vancouver", "Vancouver (numbered)"], ["Harvard", "Harvard"]]} />
        <Tick label="Hanging indent in the list" checked={r.text.references.hanging} onChange={(v) => up((n) => (n.text.references.hanging = v))} />
      </div>
      <Tick label="Every citation must be in the list, and every listed source cited" checked={r.references.crossCheck} onChange={(v) => up((n) => (n.references.crossCheck = v))} />
      <Tick label="Require recent sources" checked={!!rec} onChange={(v) => up((n) => (n.references.recency = v ? { years: 10, percent: 70 } : null))} />
      {rec && (
        <div className="thx-row">
          <Num label="At least" value={rec.percent} max={100} onChange={(v) => up((n) => (n.references.recency.percent = v ?? 70))} suffix="%" />
          <Num label="from the last" value={rec.years} min={1} onChange={(v) => up((n) => (n.references.recency.years = v ?? 10))} suffix="years" />
        </div>
      )}
    </>
  );
}

function AppendixTab({ r, up }) {
  return (
    <>
      <p className="thx-small">Appendices every {r.terms.work} must include. Varsitor looks for these words in the appendix headings.</p>
      {r.appendices.required.map((a, i) => (
        <div key={i} className="thx-li sub">
          <input value={a.title} onChange={(e) => up((n) => (n.appendices.required[i].title = e.target.value))} aria-label="Appendix" />
          <input
            className="alias"
            value={a.aliases.filter((x) => x !== a.title.toLowerCase()).join(", ")}
            placeholder="Also accepted"
            onChange={(e) => up((n) => (n.appendices.required[i].aliases = [a.title.toLowerCase(), ...e.target.value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)]))}
          />
          <button type="button" className="thx-x" onClick={() => up((n) => n.appendices.required.splice(i, 1))} aria-label="Remove">
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => up((n) => n.appendices.required.push({ title: "New appendix", aliases: [] }))}>
        + Appendix
      </button>
    </>
  );
}

function SimilarityTab({ r, up }) {
  const s = r.similarity;
  return (
    <>
      <p className="thx-note soft">
        Varsitor doesn't read Turnitin reports. Tick this only if your department collects Turnitin reports itself: the rules PDF then tells students to
        hand one in. Comparing with past theses in the department comes in a later update.
      </p>
      <Tick label="Students must hand in a Turnitin report (collected by the department)" checked={s.turnitinRequired} onChange={(v) => up((n) => (n.similarity.turnitinRequired = v))} />
      {s.turnitinRequired && (
        <>
          <div className="thx-row">
            <Num label="Highest similarity" value={s.max} max={100} onChange={(v) => up((n) => (n.similarity.max = v ?? 20))} suffix="%" />
            <Num label="Report no older than" value={s.maxAgeDays} min={1} onChange={(v) => up((n) => (n.similarity.maxAgeDays = v ?? 30))} suffix="days" />
          </div>
          <label className="thx-f">
            <span>Excluded from the percentage</span>
            <input value={s.exclude} onChange={(e) => up((n) => (n.similarity.exclude = e.target.value))} />
          </label>
        </>
      )}
      <Tick label="Compare with past theses in this department" checked={s.library.on} onChange={(v) => up((n) => (n.similarity.library.on = v))} />
      {s.library.on && <Num label="Flag a match with one past thesis over" value={s.library.flagOver} max={100} onChange={(v) => up((n) => (n.similarity.library.flagOver = v ?? 10))} suffix="%" />}
    </>
  );
}

// ------------------------------------------------------------------ final submissions
function Submissions({ setErr }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const load = () =>
    thesisApi
      .submissions()
      .then((d) => setList(d.submissions))
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <p className="dash-sub">Loading…</p>;
  if (open) return <Submission id={open} setErr={setErr} onBack={() => (setOpen(null), load())} />;
  const waiting = list.filter((s) => !s.review).length;
  return (
    <section className="thx-card">
      <strong>Final submissions{waiting ? ` · ${waiting} to confirm` : ""}</strong>
      <p className="thx-small">Students submit a checked file as final once nothing is left to must-fix. Open one to see its report, confirm that the copy handed in is the same file, then confirm it or return it.</p>
      {!list.length && <p className="thx-small">No final submissions yet.</p>}
      <ul className="thx-history">
        {list.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => setOpen(s.id)}>
              <b>{s.score}%</b>
              <span>
                {s.student} · {s.matric}
              </span>
              <em>
                {s.label} v{s.version} · {s.fileName} · submitted {day(s.finalAt)}
              </em>
              <i className={"thx-pill " + (s.review?.status || "final")}>{s.review?.status === "confirmed" ? "Confirmed" : s.review?.status === "returned" ? "Returned" : "To confirm"}</i>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Submission({ id, setErr, onBack }) {
  const [s, setS] = useState(null);
  const [verify, setVerify] = useState(null); // { same, report?, fileName? }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    thesisApi.submission(id).then(setS).catch((e) => setErr(e.message));
  }, [id, setErr]);
  if (!s) return <p className="dash-sub">Loading…</p>;
  const act = async (what, fn) => {
    setErr("");
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const review = (status) =>
    act(status, async () => {
      await thesisApi.reviewSubmission(id, status, note);
      onBack();
    });
  const r = s.report;
  return (
    <section className="thx-card">
      <button className="btn small" onClick={onBack}>
        ← All final submissions
      </button>
      <div className="thx-top">
        <div className="thx-what">
          <strong>
            {s.student} · {s.matric}
          </strong>
          <span>
            {s.fileName} · {s.label} v{s.version} · checked {day(s.checkedAt)}, submitted {day(s.finalAt)}
          </span>
        </div>
        <div className="thx-actions">
          <button className="btn" onClick={() => act("pdf", () => thesisApi.submissionPdf(id))}>
            Download report (PDF)
          </button>
        </div>
      </div>
      <div className="thx-metrics">
        <div className="thx-metric">
          <span>Compliance</span>
          <b>{r.score}%</b>
        </div>
        <div className="thx-metric">
          <span>Must fix</span>
          <b className="must">{r.counts.must}</b>
        </div>
        <div className="thx-metric">
          <span>Auto-fixable</span>
          <b className="format">{r.counts.format}</b>
        </div>
        <div className="thx-metric">
          <span>Advice</span>
          <b>{r.counts.advice}</b>
        </div>
      </div>
      {r.groups.some((g) => g.items.length) && (
        <ul className="thx-items compact">
          {r.groups.flatMap((g) =>
            g.items.map((it, k) => (
              <li key={g.key + k} className={"thx-item " + it.level}>
                <span className="thx-ico" aria-hidden="true">
                  {it.level === "must" ? "✕" : it.level === "format" ? "!" : "i"}
                </span>
                <div>
                  <div className="thx-t">{it.title}</div>
                  <div className="thx-w">{it.where.map((w) => w.label + (w.page ? `, about page ${w.page}` : "")).join(" · ")}</div>
                </div>
                <span className={"thx-tag " + it.level}>{g.label}</span>
              </li>
            ))
          )}
        </ul>
      )}

      <div className="thx-final">
        <div>
          <strong>Is the copy handed in the same file?</strong>
          <span>Upload the Word file the student handed in. Varsitor compares its fingerprint with the file that was checked; a different file is checked again.</span>
        </div>
        <label className="btn">
          {busy === "verify" ? "Comparing…" : "Upload handed-in copy"}
          <input
            type="file"
            accept=".docx"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) act("verify", async () => setVerify(await thesisApi.verifySubmission(id, f)));
            }}
          />
        </label>
      </div>
      {verify?.same && <p className="thx-note ok">Same file. The copy handed in is exactly the file the student checked and submitted.</p>}
      {verify && !verify.same && (
        <p className="thx-note">
          Different file. "{verify.fileName}" isn't the file the student checked. Checked again against the same rules: {verify.report.score}% compliant,{" "}
          {verify.report.counts.must} must fix, {verify.report.counts.format} auto-fixable.
        </p>
      )}

      {s.review && (
        <p className={"thx-note " + (s.review.status === "confirmed" ? "ok" : "")}>
          {s.review.status === "confirmed" ? "Confirmed" : "Returned"} by {s.review.by} on {day(s.review.at)}
          {s.review.note ? `: ${s.review.note}` : "."}
        </p>
      )}
      <label className="thx-f">
        <span>Note to the student (needed when returning)</span>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Chapter 3 still needs the sample size calculation." />
      </label>
      <div className="thx-actions">
        <button className="btn primary" disabled={!!busy} onClick={() => review("confirmed")}>
          Confirm submission
        </button>
        <button className="btn" disabled={!!busy} onClick={() => review("returned")}>
          Return to student
        </button>
        {s.review && (
          <button className="btn" disabled={!!busy} onClick={() => review("clear")}>
            Undo decision
          </button>
        )}
        {s.review?.status === "confirmed" && s.must === 0 && (
          <button className="btn" disabled={!!busy} onClick={() => act("cert", () => thesisApi.certificate("staff", id))}>
            Download certificate
          </button>
        )}
      </div>
    </section>
  );
}
