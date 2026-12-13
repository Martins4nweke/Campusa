// Timetable (2026-11-25), Tools > Timetable (staff): course outlines and the department timetable.
//  Home: the HOD's timetables (new, open) and the course outlines this person can make or read.
//  Timetable: Courses (imported from the department; remove, add, edit on the timetable), Settings (term dates, days,
//  hours, venues), Timetable (placed automatically without clashes; click a session to move it), Report (held,
//  upcoming and missed lectures per course and per lecturer). "Add to the department" makes the Classroom lectures.
//  Outline: weekly topics made here or read from a Word file or pasted text; lecturers for the course and each week.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, staffApi } from "../lib/staffApi.js";
import { ttApi, DAYS, hhmm, toMin, when } from "../lib/timetableApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";
import "./Timetable.css";

export default function Timetable() {
  const navigate = useNavigate();
  const who = getStoredStaff();
  const [me, setMe] = useState(null);
  const [view, setView] = useState({ kind: "home" });
  const [err, setErr] = useState("");
  const load = () => ttApi.me().then(setMe).catch((e) => setErr(e.message));
  useEffect(() => {
    if (!who) navigate("/staff/login");
    else {
      load();
      const p = new URLSearchParams(window.location.search);
      if (p.get("outline")) setView({ kind: "outline", id: p.get("outline") });
      if (p.get("t")) setView({ kind: "tt", id: p.get("t") });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;
  const home = () => (setView({ kind: "home" }), load());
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
          <button className="btn" onClick={() => (clearSession(), navigate("/staff/login"))}>
            Sign out
          </button>
        </div>
      </header>
      <div className="subx thx tt-wide">
        <span className="subx-kicker">
          <Link to="/staff/tools">Tools</Link> ›{" "}
          {view.kind === "home" ? (
            "Timetable"
          ) : (
            <button type="button" className="linkish" onClick={home}>
              Timetable
            </button>
          )}
        </span>
        {err && <p className="thx-err">{err}</p>}
        {view.kind === "home" && <Home me={me} open={setView} reload={load} />}
        {view.kind === "tt" && <Editor id={view.id} switchTo={(nid) => setView({ kind: "tt", id: nid })} back={home} openOutline={(id) => setView({ kind: "outline", id, from: view.id })} />}
        {view.kind === "outline" && <Outline cid={view.id} back={() => (view.from ? setView({ kind: "tt", id: view.from }) : home())} />}
      </div>
    </div>
  );
}

// A lecturer's own timetable on screen: the sessions of the courses they take, day by day (every lecturer sees this, whether or not they manage a timetable).
const DAYN = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
function MyTimetable({ open }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    ttApi.my().then(setData).catch((e) => setErr(e.message));
  }, []);
  if (err) return <p className="thx-err">{err}</p>;
  if (!data) return null;
  const rows = [];
  for (const it of data.items) for (const s of it.slots) rows.push({ ...s, courseId: it.courseId, hasFile: it.hasFile, code: it.code, title: it.title, level: it.level, external: it.external, weeks: it.weeks, coordinator: it.coordinator });
  rows.sort((a, b) => a.day - b.day || a.start - b.start);
  return (
    <section className="tt-my" style={{ margin: "14px 0 18px" }}>
      <h2 className="thx-h" style={{ fontSize: 18, margin: "0 0 6px" }}>My timetable</h2>
      {!rows.length ? (
        <p className="thx-small">You have no scheduled lectures yet. They appear here once your department adds its timetable.</p>
      ) : (
        <table className="thx-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Day</th>
              <th>Time</th>
              <th>Course</th>
              <th>Level</th>
              <th>Your weeks</th>
              <th>Coordinator</th>
              <th>Venue</th>
              <th>Outline</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, k) => (
              <tr key={k}>
                <td>{DAYN[r.day] || ""}</td>
                <td>
                  {clock(r.start)}-{clock(r.start + r.len)}
                </td>
                <td>
                  <b>{r.code}</b> {r.title}
                </td>
                <td>{r.level ? `${r.level} level` : ""}</td>
                <td>{r.weeks || ""}</td>
                <td>{r.coordinator || ""}</td>
                <td>{r.venue || ""}</td>
                <td>
                  <div className="tt-ol">
                    <button className="tt-obtn" title="Read the outline" onClick={() => open({ kind: "outline", id: r.courseId })}>
                      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="8" r="2" fill="currentColor" /></svg>
                      View
                    </button>
                    {r.hasFile && (
                      <button className="tt-obtn tt-obtn-dl" title="Download the outline (Word file)" onClick={() => ttApi.outlineFile(r.courseId).catch((e) => setErr(e.message))}>
                        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2v8m0 0L5 7m3 3l3-3M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        Download
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data.makeUps?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <h3 className="thx-h" style={{ fontSize: 15, margin: "0 0 4px" }}>My make-up lectures</h3>
          <p className="thx-small" style={{ margin: "0 0 6px" }}>A lecture lost to a holiday is made up in the same week. Each make-up is a real lecture: it appears under Your coming lectures and you get its reminders.</p>
          <table className="thx-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Course</th>
                <th>Holiday</th>
                <th>Lost on</th>
                <th>Made up on</th>
              </tr>
            </thead>
            <tbody>
              {data.makeUps.map((m, k) => {
                const fd = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
                return (
                  <tr key={k}>
                    <td><b>{m.code}</b> {m.title}</td>
                    <td>{m.holiday}</td>
                    <td>{fd(m.lostDate)} (week {m.week})</td>
                    <td style={m.ok ? { fontWeight: 600 } : { color: "#9b1c1c" }}>{m.ok ? `${fd(m.date)}, ${clock(m.start)}-${clock(m.start + m.len)}` : "Agree a time with your students"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Every lecturer can print their own timetable (the courses they teach on timetables the department has added).
function MyPdf() {
  const [err, setErr] = useState("");
  return (
    <div style={{ margin: "10px 0" }}>
      <button className="btn small" onClick={() => ttApi.myPdf().then(() => setErr("")).catch((e) => setErr(e.message))}>
        Download my timetable (PDF)
      </button>
      {err && <p className="thx-err">{err}</p>}
    </div>
  );
}

// The HOD names a timetable coordinator, who can then make and update the department's timetable and course outlines.
function Coordinator({ d, showName, reload }) {
  const [err, setErr] = useState("");
  const label = showName ? ` for ${d.name}` : "";
  if (!d.canName)
    return (
      <p className="thx-small" style={{ margin: "10px 0 0" }}>
        {d.coordinator ? `You are the timetable coordinator${label}, named by the HOD.` : ""}
      </p>
    );
  return (
    <div className="tt-coord">
      <label className="thx-f" style={{ maxWidth: 360 }}>
        <span>Timetable coordinator{label} (can make and update the timetable and course outlines)</span>
        <select
          value={d.coordinator?.id || ""}
          onChange={async (e) => {
            setErr("");
            try {
              await ttApi.setCoordinator(d.id, e.target.value || null);
              reload();
            } catch (x) {
              setErr(x.message);
            }
          }}
        >
          <option value="">Nobody (only you, the HOD)</option>
          {d.staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {err && <p className="thx-err">{err}</p>}
    </div>
  );
}

function Home({ me, open, reload }) {
  const [nw, setNw] = useState({ departmentId: "", term: "", sessionId: "", programmeId: "" });
  const [sessFilter, setSessFilter] = useState(""); // the Course outlines list: one session, or all
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (me) setNw({ departmentId: me.departments[0]?.id || "", term: me.session?.current_term || "", sessionId: me.session?.id || "", programmeId: "" });
  }, [me]);
  const [count, setCount] = useState(null); // how many courses a new timetable would bring in
  useEffect(() => {
    if (!nw.departmentId) return undefined;
    let live = true;
    const h = setTimeout(() => ttApi.importCount(nw).then((x) => live && setCount(x)).catch(() => live && setCount(null)), 250);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [nw.departmentId, nw.sessionId, nw.term, nw.programmeId]);
  if (!me) return <p className="thx-small">Loading…</p>;
  const progs = (me.programmes || []).filter((p) => p.department_id === nw.departmentId);
  const sessName = (me.sessions || []).find((x) => x.id === nw.sessionId)?.name || "";
  // a timetable for this department, session and semester that already exists: open it instead of making a second one
  const dup = me.timetables.find((x) => x.department_id === nw.departmentId && (x.session || "") === sessName && String(x.term || "").toLowerCase() === nw.term.trim().toLowerCase() && (x.programme_id || "") === (nw.programmeId || ""));
  const create = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await ttApi.create(nw.departmentId, nw.term, "", nw.sessionId, nw.programmeId);
      open({ kind: "tt", id: r.id });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 className="thx-h">Timetable</h1>
      <p className="thx-small">Course outlines with lecturers for each topic, and the department timetable. Adding a timetable to the department schedules every lecture in Classroom, so lecturers and students see them on their overview.</p>
      <MyTimetable open={open} />
      <MyPdf />
      {me.departments.length > 0 && (
        <section className="thx-card">
          <strong>Department timetables</strong>
          {me.timetables.length === 0 && <p className="thx-small">None yet. Start one: the department's courses for {me.session ? me.session.name : "the current session"} are brought in for you to check.</p>}
          {me.timetables.length > 0 && (
            <table className="thx-table tt-list">
              <tbody>
                {me.timetables.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <button className="linkish" onClick={() => open({ kind: "tt", id: t.id })}>
                        <b>{t.title}</b>
                      </button>
                    </td>
                    <td className="thx-small">{t.courses} courses</td>
                    <td>
                      <span className={"tt-tag " + (t.status === "published" ? "ok" : "")}>{t.status === "published" ? "In the department" : "Draft"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {me.departments.map((d) => (
            <Coordinator key={d.id} d={d} showName={me.departments.length > 1} reload={reload} />
          ))}
          <div className="thx-row" style={{ alignItems: "flex-end" }}>
            {me.departments.length > 1 && (
              <label className="thx-f">
                <span>Department</span>
                <select value={nw.departmentId} onChange={(e) => setNw({ ...nw, departmentId: e.target.value, programmeId: "" })}>
                  {me.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {progs.length > 0 && (
              <label className="thx-f" style={{ maxWidth: 220 }}>
                <span>Programme</span>
                <select value={nw.programmeId} onChange={(e) => setNw({ ...nw, programmeId: e.target.value })}>
                  <option value="">All programmes</option>
                  {progs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(me.sessions || []).length > 1 && (
              <label className="thx-f" style={{ maxWidth: 200 }}>
                <span>Session</span>
                <select
                  value={nw.sessionId}
                  onChange={(e) => {
                    const x = me.sessions.find((y) => y.id === e.target.value);
                    setNw({ ...nw, sessionId: e.target.value, term: x?.is_current ? x.current_term || nw.term : nw.term });
                  }}
                >
                  {me.sessions.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                      {x.is_current ? " (current)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="thx-f" style={{ maxWidth: 200 }}>
              <span>Semester / term</span>
              <input list="tt-terms" value={nw.term} onChange={(e) => setNw({ ...nw, term: e.target.value })} placeholder="First" />
              <datalist id="tt-terms">
                <option value="First" />
                <option value="Second" />
              </datalist>
            </label>
            <div className="thx-actions">
              <button className="btn primary" disabled={busy || !nw.departmentId} onClick={create}>
                {busy ? "Bringing in courses…" : "New timetable"}
              </button>
            </div>
          </div>
          {count && (
            <p className="thx-small">
              {count.count} course{count.count === 1 ? "" : "s"} will come in
              {count.noProgramme > 0 ? `; ${count.noProgramme} of them have no programme set, so they come into every programme's timetable` : ""}.
            </p>
          )}
          {dup && (
            <p className="thx-small">
              You already have a timetable for {sessName || "this session"}{nw.term ? `, ${nw.term} semester` : ""}:{" "}
              <button className="linkish" onClick={() => open({ kind: "tt", id: dup.id })}>
                open it
              </button>
              . Starting another brings the courses in again.
            </p>
          )}
          {err && <p className="thx-err">{err}</p>}
        </section>
      )}
      <section className="thx-card">
        <strong>Course outlines</strong>
        <p className="thx-small">Weekly topics, and the lecturer for each. Make them here or upload the outline (Word). When the timetable is added to the department, each week's lecture takes its topic and lecturer.</p>
        {!me.courses.length && <p className="thx-small">No courses yet: outlines are made by a course's coordinator or the HOD.</p>}
        {(() => {
          const names = [...new Set(me.courses.map((c) => c.session).filter(Boolean))];
          return names.length > 1 ? (
            <label className="thx-small">
              The same course appears once for each session it has run in. Show:{" "}
              <select value={sessFilter} onChange={(e) => setSessFilter(e.target.value)}>
                <option value="">All sessions</option>
                {names.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          ) : null;
        })()}
        <div className="tt-outlines">
          {me.courses.filter((c) => !sessFilter || c.session === sessFilter).map((c) => (
            <button key={c.id} className="tt-ocard" onClick={() => open({ kind: "outline", id: c.id })}>
              <b>{c.code}</b>
              <span>{c.title}</span>
              <small className="thx-small">{[c.session, c.term].filter(Boolean).join(" · ")}</small>
              <em className={c.weeks ? "ok" : ""}>{c.weeks ? `${c.weeks} weeks of topics` : "No outline yet"}</em>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- timetable editor
// The steps in the order the timetable is made: choose the courses, set the dates and hours, place them, add them to the department.
const STEPS = [
  ["courses", "Courses"],
  ["settings", "Settings"],
  ["grid", "Timetable"],
  ["add", "Add to the department"],
];
const HINTS = {
  courses: "Choose the courses and their lecturers.",
  settings: "Dates, teaching days and hours, and the break.",
  grid: "Place the courses on the grid, then drag to adjust.",
  add: "Check what will happen, then add the timetable.",
};
function Editor({ id, back, openOutline, switchTo }) {
  const [t, setT] = useState(null);
  const [tab, setTab] = useState("courses");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [unplaced, setUnplaced] = useState([]);
  const [rs, setRs] = useState(null); // clash resolver: { preview, undo, applied }
  const [withMoves, setWithMoves] = useState(false);
  const [showReview, setShowReview] = useState(false); // the "needs your attention" list
  const [wl, setWl] = useState(null); // workload balance: { preview, undo, applied }
  const [printOpen, setPrintOpen] = useState(false); // the Print (PDF) choices: every week at once, or one week
  const [printWeek, setPrintWeek] = useState(1);
  const [progFrom, setProgFrom] = useState(1); // the progress report: from this week ...
  const [progTo, setProgTo] = useState(0); // ... to this week (0 = the last week)
  const [others, setOthers] = useState([]); // the timetables of the department (other sessions or semesters), to switch between
  const [wlWhole, setWlWhole] = useState(false); // optional: finish whole courses for the heaviest-loaded lecturer
  useEffect(() => {
    setT(null);
    setDirty(false);
    setErr("");
    ttApi.get(id).then(setT).catch((e) => setErr(e.message));
    try {
      ttApi.me().then((m) => setOthers(m.timetables || [])).catch(() => {});
    } catch (e) {
      /* the list of other timetables is a convenience only */
    }
  }, [id]);
  if (!t) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const fin = !!t.finalised; // final (locked): nothing on the timetable can be changed until a coordinator unlocks it
  const up = (patch) => (fin ? setErr("This timetable is final (locked). Press Unlock first if it has to change.") : (setT({ ...t, ...patch }), setDirty(true)));
  const printPdf = (query) => {
    setPrintOpen(false);
    return run("pdf", async () => (dirty && setT(await ttApi.save(id, { title: t.title, settings: t.settings, items: t.items })), setDirty(false), await ttApi.pdf(id, query)));
  };
  const run = async (label, fn) => {
    setErr("");
    setMsg("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const save = () => run("save", async () => (setT(await ttApi.save(id, { title: t.title, settings: t.settings, items: t.items })), setDirty(false), setMsg("Saved.")));
  const auto = (relaxLecturers = false) =>
    run("auto", async () => {
      const r = await ttApi.auto(id, { settings: t.settings, items: t.items, relaxLecturers: relaxLecturers === true });
      setT(r);
      setDirty(false);
      setUnplaced(r.unplaced || []);
      setTab("grid");
      const off = (r.offDays || []).map((o) => `${(r.items.find((i) => i.key === o.key) || {}).code || o.key} (on ${o.days.map((d) => DAYS[d].slice(0, 3)).join("/")}; asked for ${o.wanted.map((d) => DAYS[d].slice(0, 3)).join("/")})`);
      const offTxt = off.length ? ` Not on a day its lecturers asked for (the day was full): ${off.join(", ")}.` : "";
      setMsg((!r.unplaced?.length && r.clashes?.length ? `Every session has a time. ${r.clashes.length} clash${r.clashes.length === 1 ? "" : "es"} to settle by hand: see below.` : r.unplaced?.length ? `${r.unplaced.length} session${r.unplaced.length === 1 ? "" : "s"} couldn't be placed: see below.` : "Every session placed without clashes. Sessions you moved by hand stayed where they were.") + offTxt);
    });
  // Resolve clashes: preview first (nothing changes), then apply on the coordinator's say-so, with undo.
  const resolvePreview = (moves = withMoves) =>
    run("resolve", async () => {
      if (dirty) (setT(await ttApi.save(id, { title: t.title, settings: t.settings, items: t.items })), setDirty(false));
      setRs({ preview: await ttApi.resolve(id, { allowMoves: moves }), undo: null, applied: false });
      setTab("grid");
    });
  const resolveApply = () =>
    run("resolve", async () => {
      const r = await ttApi.resolve(id, { allowMoves: withMoves, apply: true });
      setT(r.timetable);
      setRs({ preview: r, undo: r.undo, applied: true });
      setMsg(r.republish ? "Done. The timetable is already added to the department: press \"Update the department's lectures\" to send the new lecturers." : "Done. Nothing is sent to students until you add the timetable to the department.");
    });
  const resolveUndo = () =>
    run("resolve", async () => {
      setT(await ttApi.resolveUndo(id, rs.undo));
      setRs(null);
      setMsg("Undone: lecturers and times are back as they were.");
    });
  // Workload balance: see everyone's hours, set a weekly cap for senior academics, then accept some, all or none of the suggested hand-overs.
  const wlOpen = (body = {}) =>
    run("workload", async () => {
      if (dirty) (setT(await ttApi.save(id, { title: t.title, settings: t.settings, items: t.items })), setDirty(false));
      const r = await ttApi.workload(id, { whole: wlWhole, ...body });
      setWl({ preview: r, undo: null, applied: false });
      if (body.caps || body.targets) setT(await ttApi.get(id));
    });
  const wlApply = (moves, relieve = []) =>
    run("workload", async () => {
      const r = await ttApi.workload(id, { apply: true, moves, relieve, whole: wlWhole });
      setT(r.timetable);
      setWl({ preview: r, undo: r.undo, applied: true });
      setMsg(r.republish ? "Done. The timetable is already added to the department: press \"Update the department's lectures\" to send the new lecturers." : `Done: ${r.changed} week${r.changed === 1 ? "" : "s"} handed over${r.relievedDone ? `, ${r.relievedDone} lecturer${r.relievedDone === 1 ? "" : "s"} taken off a course` : ""}.`);
    });
  const wlKeep = () =>
    run("workload", async () => {
      const r = await ttApi.workload(id, { keep: true });
      setT(r.timetable);
      setWl(null);
      setMsg("Kept as it is. You will be told again only if the workload changes.");
    });
  const wlUndo = () =>
    run("workload", async () => {
      setT(await ttApi.resolveUndo(id, wl.undo));
      setWl(null);
      setMsg("Undone: the lecturers are back as they were.");
    });
  const publish = (allowClashes = false, noOutline) =>
    run("publish", async () => {
      if (dirty) setT(await ttApi.save(id, { title: t.title, settings: t.settings, items: t.items }));
      try {
        const r = await ttApi.publish(id, allowClashes, noOutline);
        setT(r);
        setDirty(false);
        setMsg(
          `${pub ? "Updated" : "Added to the department"}: ${r.created} lectures scheduled${r.updated ? `, ${r.updated} changed` : ""}${r.removed ? `, ${r.removed} removed` : ""}${r.kept ? ` (${r.kept} already held kept as they were)` : ""}. ${r.alerted ? `Lecturers and students of ${r.alerted} course${r.alerted === 1 ? "" : "s"} were alerted. ` : "Nothing changed for anyone, so no alerts were sent. "}${r.reminders ? `${r.reminders} reminders set for the coming week.` : ""}`
        );
      } catch (e) {
        if (e.status === 409 && e.needOutline) {
          const list = e.needOutline.join(", ");
          if (window.confirm(`These courses have no outline yet (no weekly topics or lecturers), so they cannot be scheduled: ${list}.\n\nOK: add the other courses, and leave these out.\nCancel: stop, so you can add their outlines first.`)) return publish(allowClashes, "skip");
          setMsg(`Not added yet. Open ${list} under Course outlines to add the weekly topics and lecturers, then add the timetable to the department.`);
          return;
        }
        if (e.status === 409 && /clash/.test(e.message) && window.confirm(`${e.message}\n\nAdd it to the department anyway?`)) return publish(true, noOutline);
        throw e;
      }
    });
  const unpublish = () =>
    window.confirm("Remove this timetable from the department? Its lectures that haven't happened yet are removed from Classroom; lectures already held stay.") &&
    run("unpublish", async () => {
      const r = await ttApi.unpublish(id);
      setT(await ttApi.get(id));
      setMsg(`Removed from the department; ${r.removed} upcoming lectures removed.`);
    });
  const remove = () => window.confirm("Delete this draft timetable?") && run("remove", async () => (await ttApi.remove(id), back()));
  const pub = t.status === "published";
  const finalise = () =>
    window.confirm("Finalise this timetable? Nothing on it (days, times, settings, courses) can be changed after this, and Place automatically and Resolve clashes are switched off, until a coordinator unlocks it. Lecturers can still update their outlines, and you can still print it and update the department.") &&
    run("final", async () => (setT(await ttApi.finalise(id)), setMsg("The timetable is final and locked.")));
  const unlock = () =>
    window.confirm("Unlock this timetable? It can then be changed, and Place automatically can move courses again. Finalise it again when you are done.") &&
    run("final", async () => (setT(await ttApi.unlock(id)), setMsg("Unlocked: the timetable can be changed again.")));
  // The attention list, kept in step with what is on screen: a fix disappears as soon as it is made (the server's list only refreshes on save).
  const liveReview = (t.review || []).filter((r) => {
    const it = r.courseId ? t.items.find((x) => x.courseId === r.courseId) : null;
    if (r.id === "start") return !t.settings.startDate;
    if (r.id === "holidays") return !(t.settings.holidays || []).length;
    if (r.id === "weeks") return t.settings.weeks < r.need;
    if (r.area === "Outline" && r.courseId) return !!it && !it.external && !t.outlines[r.courseId];
    if (r.area === "Timetable" && it) {
      const placed = (it.slots || []).reduce((a, s) => a + (s.len || 0), 0) / 60;
      return r.level === "info" ? !!it.external : !(placed + 0.01 >= (it.hoursPerWeek || 0) && placed > 0);
    }
    return true;
  });
  const goReview = (r) => {
    if (r.area === "Settings") return setTab("settings");
    if ((r.area === "Outline" || r.area === "Lecturers") && r.courseId) return (dirty ? window.confirm("Leave without saving the timetable?") : true) && openOutline(r.courseId);
    if (r.area === "Timetable" || r.area === "Clash") return setTab("grid");
    return setTab("courses");
  };
  const notSched = t.items.filter((it) => it.courseId && !it.external && !t.outlines[it.courseId]).length;
  const at = tab === "report" ? STEPS.length - 1 : Math.max(0, STEPS.findIndex(([k]) => k === tab));
  const go = (d) => setTab(STEPS[Math.min(STEPS.length - 1, Math.max(0, at + d))][0]);
  const mine = others.find((o) => o.id === id);
  const sameDept = mine ? others.filter((o) => o.department_id === mine.department_id) : [];
  const goTo = (nid) => {
    if (nid === id) return;
    if (dirty && !window.confirm("Leave this timetable? Your unsaved changes will be lost.")) return;
    switchTo(nid);
  };
  // Place automatically and Print sit in the week bar of the timetable step
  const tools = (
    <>
                <button className="btn small" disabled={!!busy || fin} onClick={() => auto(false)} title={fin ? "The timetable is final (locked): unlock it first" : undefined}>
                {busy === "auto" ? "Placing…" : "Place automatically"}
              </button>
              <button className="btn small" disabled={!!busy || fin} onClick={() => resolvePreview()} title={fin ? "The timetable is final (locked): unlock it first" : "Share out the weeks of team-taught courses so no lecturer is in two places at once"}>
                {busy === "resolve" ? "Working…" : "Resolve clashes"}
              </button>
                <span className="tt-printwrap">
                  <button className="btn small" disabled={!!busy} onClick={() => setPrintOpen(!printOpen)}>
                    {busy === "pdf" ? "Making PDF…" : "Print (PDF) ▾"}
                  </button>
                  {printOpen && (
                    <div className="tt-printmenu">
                      <button className="btn small" onClick={() => printPdf("")}>
                        Every level: grid + who takes each session, week by week
                      </button>
                      {(() => {
                        const lv = [...new Set((t.items || []).map((x) => (x.level ? String(parseInt(x.level) || x.level) : "other")))].sort((a, b) => (parseInt(a) || 9999) - (parseInt(b) || 9999));
                        return lv.length > 1 ? (
                          <span className="tt-printone">
                            One level only:
                            {lv.map((l) => (
                              <button key={l} className="btn small" onClick={() => printPdf(`?level=${encodeURIComponent(l)}`)}>
                                {l === "other" ? "Other" : l}
                              </button>
                            ))}
                          </span>
                        ) : null;
                      })()}
                      <button className="btn small" onClick={() => printPdf("?layout=weeks")}>
                        Every week: one page per level per week
                      </button>
                      {t.status === "published" &&
                        (() => {
                          const last = t.settings.weeks;
                          const to = Math.min(last, progTo || last);
                          const from = Math.min(progFrom, to);
                          const pick = (a, b) => (setProgFrom(a), setProgTo(b));
                          return (
                            <div className="tt-progbox">
                              <b>Progress report: held and missed</b>
                              <span className="tt-printone">
                                Weeks
                                <input type="number" min="1" max={last} value={from} onChange={(e) => pick(Math.min(last, Math.max(1, Number(e.target.value) || 1)), Math.max(to, Math.min(last, Math.max(1, Number(e.target.value) || 1))))} />
                                to
                                <input type="number" min="1" max={last} value={to} onChange={(e) => pick(Math.min(from, Math.min(last, Math.max(1, Number(e.target.value) || 1))), Math.min(last, Math.max(1, Number(e.target.value) || 1)))} />
                              </span>
                              <span className="tt-printone">
                                <button className="btn small" onClick={() => pick(1, 1)}>
                                  Week 1 only
                                </button>
                                <button className="btn small" onClick={() => pick(1, Math.min(2, last))}>
                                  Weeks 1 and 2
                                </button>
                                <button className="btn small" onClick={() => pick(1, last)}>
                                  All weeks
                                </button>
                              </span>
                              <button className="btn small primary" onClick={() => printPdf(`?layout=progress&from=${from}&to=${to}`)}>
                                Print progress report ({from === 1 && to === last ? "all weeks" : from === to ? `week ${from}` : `weeks ${from}-${to}`})
                              </button>
                            </div>
                          );
                        })()}
                      <span className="tt-printone">
                        <button className="btn small" onClick={() => printPdf(`?week=${printWeek}`)}>
                          Only week
                        </button>
                        <input type="number" min="1" max={t.settings.weeks} value={printWeek} onChange={(e) => setPrintWeek(Math.min(t.settings.weeks, Math.max(1, Number(e.target.value) || 1)))} />
                      </span>
                    </div>
                  )}
                </span>
    </>
  );
  return (
    <>
      <div className="tt-headrow">
        <input className="tt-title" value={t.title} readOnly={fin} onChange={(e) => up({ title: e.target.value })} aria-label="Timetable title" />
        <span className="tt-tags">
          <span className={"tt-tag " + (pub ? "ok" : "")}>{pub ? `In the department · ${t.lectures} lectures scheduled` : "Draft"}</span>
          {fin && (
            <span className="tt-tag ok" title="Nothing can be changed until a coordinator unlocks it">
              Final (locked){t.finalised.byName ? ` by ${t.finalised.byName}` : ""} · {new Date(t.finalised.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            </span>
          )}
          {notSched > 0 && <span className="tt-tag warn" title="These courses have no outline, so no lectures are made for them">{notSched} no outline</span>}
        </span>
        {sameDept.length > 1 && (
          <label className="tt-switch">
            <span className="thx-small">Switch to</span>
            <select value={id} onChange={(e) => goTo(e.target.value)}>
              {sameDept.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.programme ? `${o.programme} · ` : ""}
                  {o.session ? `${o.session} · ` : ""}
                  {o.term || "All semesters"}
                  {o.status === "published" ? " (in the department)" : " (draft)"}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className={"btn small" + (tab === "report" ? " primary" : "")} onClick={() => setTab("report")}>
          Report
        </button>
        {fin ? (
          <button className="btn small" disabled={!!busy} onClick={unlock} title="Only a coordinator (the HOD, the timetable coordinator or an institution coordinator) can unlock">
            {busy === "final" ? "Working…" : "Unlock"}
          </button>
        ) : (
          <button className="btn small primary" disabled={!!busy || dirty} onClick={finalise} title={dirty ? "Save your changes first" : "Lock the timetable so it cannot be changed by mistake"}>
            {busy === "final" ? "Working…" : "Finalise"}
          </button>
        )}
        {dirty ? (
          <button className="btn small" disabled={!!busy} onClick={save}>
            {busy === "save" ? "Saving…" : "Save changes"}
          </button>
        ) : (
          <span className="tt-saved">✓ Saved</span>
        )}
      </div>
      <div className="tt-sticky">
        <div className="tt-steps" role="tablist">
          {STEPS.map(([k, l], i) => (
            <Fragment key={k}>
              {i > 0 && <span className={"tt-sarrow" + (i <= at ? " on" : "")} aria-hidden="true">›</span>}
              <button role="tab" aria-selected={tab === k} className={"tt-step" + (i <= at ? " reached" : "") + (tab === k ? " cur" : "")} onClick={() => setTab(k)}>
                <span className="tt-n">{i < at ? "✓" : i + 1}</span>
                {k === "add" ? (pub ? "Update the department" : "Add to the department") : l}
              </button>
            </Fragment>
          ))}
          <span className="tt-grow" />
          {tab !== "report" && at > 0 && (
            <button className="btn small" onClick={() => go(-1)}>
              ‹ Back
            </button>
          )}
          {tab !== "report" && at < STEPS.length - 1 && (
            <button className="btn small" onClick={() => go(1)}>
              Next ›
            </button>
          )}
        </div>
        {tab !== "report" && tab !== "grid" && (
          <div className="tt-strip">
            <span className="thx-small tt-hint">{HINTS[tab]}</span>
          </div>
        )}
      </div>
      {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
      {err && <p className="thx-err">{err}</p>}
      {liveReview.length > 0 && tab !== "settings" && (
        <ReviewPanel review={liveReview} open={showReview} toggle={() => setShowReview((v) => !v)} go={goReview} workload={() => wlOpen()} />
      )}
      {t.workload?.flagged?.length > 0 && !t.workload.kept && !wl && (
        <section className="thx-card" style={{ borderLeft: "4px solid #b45309", marginBottom: 10 }}>
          <strong>Workload alert.</strong>{" "}
          <span className="thx-small">
            {t.workload.list.filter((g) => t.workload.flagged.includes(g.id)).slice(0, 3).map((g) => `${g.name} ${g.hours} h`).join(", ")}
            {t.workload.flagged.length > 3 ? ` and ${t.workload.flagged.length - 3} more` : ""} carry much more than the least-loaded lecturer ({t.workload.least} h).
          </span>
          <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
            <button className="btn small primary" disabled={!!busy} onClick={() => wlOpen()}>
              Review
            </button>
            <button className="btn small" disabled={!!busy} onClick={wlKeep}>
              Keep as it is
            </button>
          </div>
        </section>
      )}
      {wl && <WorkloadPanel wl={wl} busy={!!busy} caps={(caps) => wlOpen({ caps })} targets={(targets) => wlOpen({ targets })} whole={wlWhole} setWhole={(v) => { setWlWhole(v); wlOpen({ whole: v }); }} apply={wlApply} keep={wlKeep} undo={wlUndo} close={() => setWl(null)} />}
      {tab === "courses" && <Courses t={t} up={up} reloadAfterOutlines={async () => { try { const f = await ttApi.get(id); setT((x) => ({ ...x, outlines: f.outlines, names: { ...x.names, ...f.names }, clashes: f.clashes, review: f.review, workload: f.workload, items: [...x.items, ...f.items.filter((i) => i.courseId && !x.items.some((y) => y.courseId === i.courseId))], deptNames: f.deptNames, deptChoice: f.deptChoice })); setShowReview(true); } catch {} }} reimport={() => run("import", async () => { const r = await ttApi.reimport(id); setT(r); setMsg(r.added ? `${r.added} course${r.added === 1 ? "" : "s"} added.` : "Every department course is already on the timetable."); })} openOutline={(cid) => (dirty ? window.confirm("Leave without saving the timetable?") : true) && openOutline(cid)} />}
      {tab === "settings" && <Settings s={t.settings} set={(s) => up({ settings: s })} names={t.names || {}} items={t.items || []} />}
      {rs && tab === "grid" && <ResolvePanel rs={rs} t={t} busy={!!busy} withMoves={withMoves} setWithMoves={(v) => (setWithMoves(v), resolvePreview(v))} apply={resolveApply} undo={resolveUndo} close={() => setRs(null)} />}
      {tab === "grid" && <Grid tools={tools} t={t} up={up} unplaced={unplaced} relax={() => auto(true)} busy={!!busy} pub={pub} apply={() => publish(false)} />}
      {tab === "add" &&
        (() => {
          const ready = t.items.length - notSched;
          const label = pub ? "Update the department's lectures" : "Add to the department";
          return (
            <section className="thx-card tt-add">
              <h3 style={{ margin: "0 0 6px" }}>{label}</h3>
              <p className="thx-small">
                {ready} course{ready === 1 ? " has" : "s have"} an outline:{" "}
                {pub ? "their lectures are updated for the lecturers and students (lectures already held stay as they are)." : "their lectures will be created for the lecturers and students."}
              </p>
              {notSched > 0 && (
                <p className="thx-small" style={{ color: "#9b1c1c" }}>
                  {notSched} course{notSched === 1 ? " has" : "s have"} no outline: skipped until you upload one under Course outlines.
                </p>
              )}
              {unplaced.length > 0 && <p className="thx-small" style={{ color: "#9b1c1c" }}>{unplaced.length} session{unplaced.length === 1 ? " has" : "s have"} no time yet. Go back to step 3 to place {unplaced.length === 1 ? "it" : "them"}.</p>}
              {(t.clashes || []).filter((c) => c.weeks !== 0).length > 0 && <p className="thx-small" style={{ color: "#9b1c1c" }}>{t.clashes.filter((c) => c.weeks !== 0).length} clash{t.clashes.filter((c) => c.weeks !== 0).length === 1 ? "" : "es"} on the grid. You will be asked before they are added.</p>}
              <div className="tt-addrow">
                <button className="btn primary" disabled={!!busy} onClick={() => publish(false)}>
                  {busy === "publish" ? "Scheduling lectures…" : label}
                </button>
                <details className="tt-more">
                <summary aria-label="More">⋯</summary>
                <div>
                  <button
                    type="button"
                    className="btn small danger-text"
                    disabled={!!busy}
                    onClick={(e) => (e.currentTarget.closest("details").open = false, pub ? unpublish() : remove())}
                  >
                    {pub ? "Remove from department" : "Delete this draft"}
                  </button>
                </div>
              </details>
              </div>
            </section>
          );
        })()}
      {tab === "report" && <Report id={id} published={pub} />}
    </>
  );
}

function StaffPicker({ department, onPick, placeholder = "Add a lecturer…" }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const h = setTimeout(() => ttApi.staff(q, department).then((d) => setList(d.staff)).catch(() => {}), 200);
    return () => clearTimeout(h);
  }, [q, open, department]);
  return (
    <span className="tt-pick">
      <input value={q} placeholder={placeholder} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 200)} onChange={(e) => setQ(e.target.value)} />
      {open && list.length > 0 && (
        <span className="tt-pick-list">
          {list.map((s) => (
            <button key={s.id} type="button" onMouseDown={() => (onPick(s), setQ(""), setOpen(false))}>
              {s.name}
              {s.dept ? <em> · {s.dept}</em> : null}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function BulkOutlines({ t, close, done }) {
  const [files, setFiles] = useState([]);
  const [res, setRes] = useState(null);
  const [map, setMap] = useState({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(null);
  const withCourse = t.items.filter((i) => i.courseId);
  const check = async (fs, m = map) => {
    setErr("");
    setBusy("read");
    try {
      setRes((await ttApi.bulkOutlines(t.id, fs, m, false)).results);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const save = async () => {
    setErr("");
    setBusy("save");
    try {
      const r = await ttApi.bulkOutlines(t.id, files, map, true);
      setRes(r.results);
      setSaved(r);
      done && done();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const ready = (res || []).filter((r) => r.status === "ok").length;
  const label = { ok: "Ready", nomatch: "Not matched", duplicate: "Duplicate", noweeks: "No weeks found", noaccess: "No access", error: "Can't read" };
  return (
    <section className="thx-card" style={{ borderLeft: "4px solid #154f3b", marginTop: 12 }}>
      <strong>Upload many outlines</strong>
      <p className="thx-small">Choose every Word outline together, or one .zip of them. Each is matched to a course on this timetable by the "CODE: Title" line at the top of the file. Nothing is saved until you press Save.</p>
      {!saved && (
        <input
          type="file"
          accept=".docx,.zip"
          multiple
          disabled={!!busy}
          onChange={(e) => {
            const fs = [...(e.target.files || [])];
            setFiles(fs);
            setMap({});
            setSaved(null);
            if (fs.length) check(fs, {});
          }}
        />
      )}
      {busy === "read" && <p className="thx-small">Reading…</p>}
      {res && !saved && (
        <div style={{ position: "sticky", top: 0, background: "#fff7e6", border: "1px solid #e0b252", borderRadius: 6, padding: "6px 10px", margin: "6px 0", zIndex: 2, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <strong className="thx-small">Not saved yet.</strong>
          <span className="thx-small">{ready} of {res.length} outline{res.length === 1 ? " is" : "s are"} ready.</span>
          <button className="btn small primary" disabled={!!busy || !ready} onClick={save}>
            {busy === "save" ? "Saving…" : `Save ${ready} outline${ready === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
      {err && <p className="thx-err">{err}</p>}
      {res && (
        <div className="tt-scroll">
          <table className="thx-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Course</th>
                <th>Weeks</th>
                <th>Lecturers found</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {res.map((r) => (
                <tr key={r.fileName}>
                  <td className="thx-small">{r.fileName}</td>
                  <td>
                    {r.status === "nomatch" ? (
                      <select
                        value={map[r.fileName] || ""}
                        onChange={(e) => {
                          const m = { ...map, [r.fileName]: e.target.value };
                          setMap(m);
                          check(files, m);
                        }}
                      >
                        <option value="">Choose the course…</option>
                        {withCourse.map((i) => (
                          <option key={i.key} value={i.courseId}>
                            {i.code} · {i.title}
                          </option>
                        ))}
                      </select>
                    ) : (
                      r.code || ""
                    )}
                  </td>
                  <td>{r.weeks || ""}</td>
                  <td>{r.weeks ? `${r.matched} of ${r.weeks} weeks` : ""}</td>
                  <td style={{ color: r.saved || r.status === "ok" ? "#154f3b" : "#9b1c1c" }}>
                    {r.saved ? (r.willAdd ? "Saved and added to the timetable" : "Saved") : r.status === "ok" ? (r.willAdd ? "Ready, not saved yet (course will be added)" : "Ready, not saved yet") : label[r.status] || r.status}
                    {r.issues.length > 0 && <div className="thx-small">{r.issues.join(" ")}</div>}
                    {r.coordinator && <div className="thx-small">Coordinator: {r.coordinator.name}{r.coordinator.change ? (r.saved ? " (set)" : " (will be set)") : " (no change)"}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {saved && <p className="thx-small" style={{ color: "#154f3b" }}>Saved {saved.saved} outline{saved.saved === 1 ? "" : "s"}. The Word files are kept for lecturers and students to download.{saved.republish ? ' The timetable is already added to the department: press "Update the department\'s lectures" to send the topics and lecturers.' : ""}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {res && !saved && (
          <button className="btn small primary" disabled={!!busy || !ready} onClick={save}>
            {busy === "save" ? "Saving…" : `Save ${ready} outline${ready === 1 ? "" : "s"}`}
          </button>
        )}
        <button className="btn small" disabled={!!busy} onClick={close}>
          {saved ? "Close" : "Cancel"}
        </button>
      </div>
    </section>
  );
}

function Courses({ t, up, reimport, openOutline, reloadAfterOutlines }) {
  const [names, setNames] = useState(t.names || {});
  const [add, setAdd] = useState("");
  const [bulk, setBulk] = useState(false);
  const [found, setFound] = useState([]);
  useEffect(() => setNames((n) => ({ ...t.names, ...n })), [t.names]);
  useEffect(() => {
    if (add.trim().length < 2) return setFound([]);
    const h = setTimeout(() => ttApi.courses(add, t.sessionId, t.term).then((d) => setFound(d.courses)).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [add]);
  const set = (k, patch) => up({ items: t.items.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
  const addCourse = (c) => {
    if (c && t.items.some((x) => x.courseId === c.id)) return;
    up({ items: [...t.items, c ? { key: `c${c.id.slice(0, 8)}`, courseId: c.id, code: c.code, title: c.title, level: c.level, lecturers: [], hoursPerWeek: c.credit_units || 2, sessionHours: null, venue: "", labelDept: !!c.dept_solo && !!c.dept && !!t.department?.short_code && c.dept !== t.department.short_code, slots: [] } : { key: `x${Date.now().toString(36)}`, courseId: null, code: "", title: "", level: null, lecturers: [], hoursPerWeek: 2, sessionHours: null, venue: "", slots: [] }] });
    setAdd("");
    setFound([]);
  };
  return (
    <section className="thx-card">
      <div className="tt-chead">
        <strong>Courses on this timetable</strong>
        <span className="thx-small">{t.items.length} course{t.items.length === 1 ? "" : "s"}</span>
      </div>
      <details className="tt-how">
        <summary className="thx-small">How this works</summary>
        <p className="thx-small">Brought in from the department's courses. Changes here apply to this timetable only (the course records stay as they are). Hours a week: contact hours, split into sessions of the length in Settings unless you choose one. Lecturers allocated here join the course team when the timetable is added to the department.</p>
      </details>
      <div className="tt-scroll">
        <table className="thx-table tt-courses">
          <thead>
            <tr>
              <th>Code</th>
              <th>Title</th>
              <th>Level</th>
              <th title="Contact hours a week">Hrs/wk</th>
              <th>Session</th>
              <th>Lecturers</th>
              <th>Venue</th>
              <th>Outline</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {t.items.map((it, k) => (
              <tr key={it.key}>
                <td>
                  <input value={it.code} onChange={(e) => set(k, { code: e.target.value })} style={{ width: `calc(${Math.max(8, String(it.code || "").length)}ch + 18px)` }} />
                </td>
                <td>
                  <textarea className="tt-in-title" rows={Math.max(1, Math.ceil(String(it.title || "").length / 30))} value={it.title} onChange={(e) => set(k, { title: e.target.value.replace(/\n/g, " ") })} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} aria-label="Course title" />
                </td>
                <td>
                  <input type="number" min="100" step="100" value={it.level ?? ""} onChange={(e) => set(k, { level: e.target.value ? Number(e.target.value) : null })} style={{ width: 58 }} />
                </td>
                <td>
                  <input type="number" min="0" max="12" step="0.5" value={it.hoursPerWeek} onChange={(e) => set(k, { hoursPerWeek: Number(e.target.value) })} style={{ width: 54 }} />
                </td>
                <td>
                  <select value={it.sessionHours || ""} onChange={(e) => set(k, { sessionHours: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Default</option>
                    <option value="1">1 h</option>
                    <option value="2">2 h</option>
                    <option value="3">3 h</option>
                  </select>
                </td>
                <td>
                  <div className="tt-chips">
                    {it.lecturers.map((s) => (
                      <span key={s} className="tt-chip">
                        {names[s] || "…"}
                        <button type="button" aria-label="Remove" onClick={() => set(k, { lecturers: it.lecturers.filter((x) => x !== s) })}>
                          ×
                        </button>
                      </span>
                    ))}
                    <StaffPicker department={t.departmentId} onPick={(s) => (setNames({ ...names, [s.id]: s.name }), set(k, { lecturers: [...new Set([...it.lecturers, s.id])] }))} placeholder="Add…" />
                  </div>
                  {it.courseId && (
                    <label className="thx-small" style={{ display: "block", marginTop: 4 }} title="For a course another department teaches and runs (for example General Studies): it is placed and printed with that department's name, with no outline and no lectures made here">
                      <input type="checkbox" checked={!!it.external} onChange={(e) => set(k, { external: e.target.checked, labelDept: e.target.checked ? true : it.labelDept })} /> Taught by another department: no outline needed
                    </label>
                  )}
                  {it.courseId && !it.external && t.deptNames?.[it.courseId] && ((t.deptChoice || []).includes(it.courseId) || it.labelDept) && (
                    <label className="thx-small" style={{ display: "block", marginTop: 4 }} title="Print and show the department's name where the lecturer's name would go">
                      <input type="checkbox" checked={!!it.labelDept} onChange={(e) => set(k, { labelDept: e.target.checked })} /> Show "{t.deptNames[it.courseId]}" instead of lecturer names
                    </label>
                  )}
                </td>
                <td>
                  <input value={it.venue} onChange={(e) => set(k, { venue: e.target.value })} placeholder="Any" style={{ width: 72 }} list="tt-venues" />
                </td>
                <td>
                  {it.courseId ? (
                    <button className="linkish" onClick={() => openOutline(it.courseId)}>
                      {t.outlines[it.courseId] ? `${t.outlines[it.courseId]} weeks` : "Make"}
                    </button>
                  ) : (
                    <span className="thx-small">—</span>
                  )}
                </td>
                <td>
                  <button className="tt-x" title="Remove this course from the timetable" aria-label={`Remove ${it.code}`} onClick={() => up({ items: t.items.filter((_, j) => j !== k) })}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="tt-venues">
          {t.settings.venues.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        {(() => {
          const bare = t.items.filter((it) => it.courseId && !it.external && !t.outlines[it.courseId]).map((it) => it.code);
          return bare.length ? (
            <p className="thx-small" style={{ color: "#9b1c1c", margin: "8px 0 0" }}>
              Not scheduled yet, no outline: {bare.join(", ")}. They stay on this plan, but no lectures are made for them, and once the timetable is added to the department they are left out of the printed timetable and of everyone's own timetable. Open the Outline column ("Make") to add their weekly topics and lecturers.
            </p>
          ) : null;
        })()}
      </div>
      <div className="thx-row" style={{ alignItems: "flex-end" }}>
        <label className="thx-f" style={{ position: "relative" }}>
          <span>Add a course (any department, e.g. a service course)</span>
          <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Code or title" />
          {found.length > 0 && (
            <span className="tt-pick-list">
              {found.map((c) => (
                <button key={c.id} type="button" onClick={() => addCourse(c)}>
                  {c.code} · {c.title}
                  {c.dept ? <em> · {c.dept}</em> : null}
                </button>
              ))}
            </span>
          )}
        </label>
        <div className="thx-actions">
          <button className="btn small" onClick={() => addCourse(null)}>
            Add another item
          </button>
          <button className="btn small" onClick={reimport}>
            Bring in missing department courses
          </button>
          <button className="btn small" onClick={() => setBulk(true)}>
            Upload many outlines
          </button>
        </div>
      </div>
      {bulk && <BulkOutlines t={t} close={() => setBulk(false)} done={reloadAfterOutlines} />}
      <p className="thx-small">"Another item" (e.g. a general studies course run elsewhere) shows on the timetable but has no Classroom lectures.</p>
    </section>
  );
}

function Settings({ s, set, names = {}, items = [] }) {
  const [hol, setHol] = useState("");
  const [holName, setHolName] = useState("");
  const f = (k, v) => set({ ...s, [k]: v });
  return (
    <section className="thx-card">
      <strong>Term and teaching hours</strong>
      <div className="thx-row">
        <label className="thx-f">
          <span>Teaching starts</span>
          <input type="date" value={s.startDate} onChange={(e) => f("startDate", e.target.value)} />
        </label>
        <label className="thx-f" style={{ maxWidth: 160 }}>
          <span>Teaching weeks (longest)</span>
          <input type="number" min="1" max="30" value={s.weeks} onChange={(e) => f("weeks", Number(e.target.value))} />
          <small className="thx-small">Used only for a course with no outline. A course with an outline runs for the weeks in its outline (12 weeks gives 12 weeks of lectures).</small>
        </label>
        <label className="thx-f">
          <span>Time zone</span>
          <input value={s.timezone} onChange={(e) => f("timezone", e.target.value)} />
        </label>
      </div>
      <div className="thx-f">
        <span>Teaching days</span>
        <div className="tt-days">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <label key={d} className="thx-tick">
              <input type="checkbox" checked={s.days.includes(d)} onChange={(e) => f("days", e.target.checked ? [...s.days, d].sort() : s.days.filter((x) => x !== d))} /> {DAYS[d].slice(0, 3)}
            </label>
          ))}
        </div>
        {s.days.includes(6) && (
          <label className="thx-tick" style={{ marginTop: 6 }}>
            <input type="checkbox" checked={!!s.practicalOnlySaturday} onChange={(e) => f("practicalOnlySaturday", e.target.checked)} /> Keep Saturday for practical sessions only (no lectures are placed on it)
          </label>
        )}
      </div>
      <div className="thx-f">
        <span>Clinical day</span>
        <small className="thx-small">The day each lecturer teaches on. Place automatically tries the course coordinator's day first, then the other lecturers' days, then their second clinical days. It is a strong preference, not a rule: when a day is full, the course goes to another day, first thing in the morning, and you are told which.</small>
        <div className="tt-days" style={{ flexWrap: "wrap", gap: 8 }}>
          {[...new Set(items.filter((i) => !i.external && !i.practical).flatMap((i) => i.lecturers || []))]
            .filter((id) => names[id])
            .sort((a, b) => String(names[a]).localeCompare(String(names[b])))
            .map((id) => (
              <label key={id} className="thx-f" style={{ minWidth: 190, flex: "0 0 auto" }}>
                <span>{names[id]}</span>
                <select value={(s.preferredDays || {})[id] || ""} onChange={(e) => { const pd = { ...(s.preferredDays || {}) }; if (e.target.value) pd[id] = Number(e.target.value); else delete pd[id]; f("preferredDays", pd); }}>
                  <option value="">No preference</option>
                  {[1, 2, 3, 4, 5].map((d) => (
                    <option key={d} value={d}>{DAYS[d]}</option>
                  ))}
                </select>
                <select value={(s.secondDays || {})[id] || ""} onChange={(e) => { const sd = { ...(s.secondDays || {}) }; if (e.target.value) sd[id] = Number(e.target.value); else delete sd[id]; f("secondDays", sd); }} style={{ marginTop: 4 }}>
                  <option value="">No second day</option>
                  {[1, 2, 3, 4, 5].map((d) => (
                    <option key={d} value={d}>Second: {DAYS[d]}</option>
                  ))}
                </select>
              </label>
            ))}
        </div>
      </div>
      <label className="thx-tick" style={{ marginTop: 6 }}>
        <input type="checkbox" checked={s.makeUp !== false} onChange={(e) => f("makeUp", e.target.checked)} /> Make up a lecture lost to a holiday in the same week (another day at the first hour of the morning, else any free hour; where nothing is free it is listed for the lecturer and students to fix)
      </label>
      <div className="thx-row">
        {[
          ["dayStart", "Day starts"],
          ["dayEnd", "Day ends"],
          ["breakStart", "Break from"],
          ["breakEnd", "Break to"],
        ].map(([k, l]) => (
          <label key={k} className="thx-f" style={{ maxWidth: 150 }}>
            <span>{l}</span>
            <input type="time" value={s[k]} onChange={(e) => f(k, e.target.value)} />
          </label>
        ))}
        <label className="thx-f" style={{ maxWidth: 170 }}>
          <span>Sessions start every</span>
          <select value={s.slotMinutes} onChange={(e) => f("slotMinutes", Number(e.target.value))}>
            <option value="60">hour</option>
            <option value="30">half hour</option>
          </select>
        </label>
        <label className="thx-f" style={{ maxWidth: 170 }}>
          <span>Usual session length</span>
          <select value={s.sessionHours} onChange={(e) => f("sessionHours", Number(e.target.value))}>
            <option value="1">1 hour</option>
            <option value="2">2 hours</option>
            <option value="3">3 hours</option>
          </select>
        </label>
      </div>
      <label className="thx-f">
        <span>Venues (comma-separated; leave empty if rooms aren't assigned on the timetable)</span>
        <input value={s.venues.join(", ")} onChange={(e) => f("venues", e.target.value.split(",").map((x) => x.trimStart()))} placeholder="LT1, LT2, Physiotherapy lab" />
      </label>
      <div className="thx-f">
        <span>Holidays and days without lectures</span>
        <div className="tt-chips">
          {s.holidays.map((h) => (
            <span key={h} className="tt-chip">
              {new Date(`${h}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
              {(s.holidayNames || {})[h] ? ` · ${s.holidayNames[h]}` : ""}
              <button type="button" aria-label="Remove" onClick={() => set({ ...s, holidays: s.holidays.filter((x) => x !== h), holidayNames: Object.fromEntries(Object.entries(s.holidayNames || {}).filter(([k]) => k !== h)) })}>
                ×
              </button>
            </span>
          ))}
          <input type="date" value={hol} onChange={(e) => setHol(e.target.value)} />
          <input value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="Name (optional), e.g. Good Friday" maxLength={60} style={{ minWidth: 190 }} />
          <button className="btn small" disabled={!hol} onClick={() => (set({ ...s, holidays: [...new Set([...s.holidays, hol])].sort(), holidayNames: holName.trim() ? { ...(s.holidayNames || {}), [hol]: holName.trim() } : s.holidayNames || {} }), setHol(""), setHolName(""))}>
            Add
          </button>
        </div>
      </div>
      <div className="thx-f">
        <span>Reminders before each lecture (sent to the course's students and lecturers, in the app and by push)</span>
        <div className="tt-days">
          {[
            [2880, "2 days"],
            [1440, "1 day"],
            [180, "3 hours"],
            [60, "1 hour"],
            [15, "15 minutes"],
            [0, "At the start"],
          ].map(([m, l]) => (
            <label key={m} className="thx-tick">
              <input type="checkbox" checked={(s.reminders || []).includes(m)} disabled={!(s.reminders || []).includes(m) && (s.reminders || []).length >= 3} onChange={(e) => f("reminders", e.target.checked ? [...(s.reminders || []), m] : (s.reminders || []).filter((x) => x !== m))} /> {l}
            </label>
          ))}
        </div>
        <label className="thx-tick">
          <input type="checkbox" checked={!!s.reminderEmail} onChange={(e) => f("reminderEmail", e.target.checked)} /> Also email them (each person can still switch reminders off for a course)
        </label>
      </div>
      <p className="thx-small">Save, then "Place automatically". Lectures are created for every teaching week from the start date, skipping holidays, when the timetable is added to the department. Up to 3 reminders; they're set a week ahead and move with the lecture if its time changes.</p>
    </section>
  );
}

const COLORS = ["#dcefe5", "#fbefd5", "#e3ecfa", "#f6e1e7", "#e9e4f7", "#e0f2f1", "#fde8d8", "#eef3d6"];
// Who takes a session in a given week (the same rule as the server's, used for publishing and printing): the lecturer the outline names for
// that week, else the lecturers in turn; with more than one session a week they share them, the longest session to the week's lecturer.
function sessionLecturer(item, slot, week, outlineLecturerId) {
  // Revised 2026-11-26: one lecturer for each week's topic, the one the course outline names for that week (the sessions are not split
  // between lecturers); where the outline names nobody, the course's lecturers take the weeks in turn. This replaces the comment above.
  if (outlineLecturerId) return outlineLecturerId;
  const L = item.lecturers || [];
  return L.length ? L[(week - 1) % L.length] : null;
}
const isoPlus = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (iso) => isoPlus(iso, 1 - (new Date(`${iso}T00:00:00Z`).getUTCDay() || 7));

function ReviewPanel({ review, open, toggle, go, workload }) {
  const fix = review.filter((r) => r.level === "fix").length;
  const col = { fix: "#9b1c1c", check: "#b45309", info: "#154f3b" };
  const word = { fix: "Fix", check: "Check", info: "Note" };
  return (
    <section className="thx-card" style={{ borderLeft: `4px solid ${fix ? "#9b1c1c" : "#b45309"}`, marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <strong>Needs your attention ({review.length})</strong>
        <span className="thx-small">{fix ? `${fix} must be fixed before the lectures are right.` : "Nothing blocks the lectures; these are worth a check."}</span>
        <button className="btn small" onClick={toggle}>{open ? "Hide" : "Show what and why"}</button>
      </div>
      {open && (
        <div className="tt-scroll">
          <table className="thx-table">
            <thead><tr><th></th><th>Area</th><th>Course</th><th>Why</th><th>What to do</th><th></th></tr></thead>
            <tbody>
              {review.map((r, i) => (
                <tr key={i}>
                  <td style={{ color: col[r.level], fontWeight: 600 }}>{word[r.level]}</td>
                  <td>{r.area}</td>
                  <td>{r.course}</td>
                  <td className="thx-small">{r.why}</td>
                  <td className="thx-small">{r.how}</td>
                  <td>{r.area === "Workload" ? <button className="btn small" onClick={workload}>Review</button> : <button className="btn small" onClick={() => go(r)}>Go</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function WorkloadPanel({ wl, busy, caps, targets, whole, setWhole, apply, keep, undo, close }) {
  const p = wl.preview;
  const [off, setOff] = useState(() => new Set()); // suggestions the coordinator turned off
  const [relieve, setRelieve] = useState(() => new Set()); // optional: lecturers to take off a course completely (courseId|staffId)
  const key = (m) => `${m.courseId}|${m.week}`;
  const chosen = p.moves.filter((m) => !off.has(key(m)));
  const capOf = (id) => p.caps?.find((c) => c.id === id)?.hours || "";
  const setCap = (id, v) => {
    const next = Object.fromEntries((p.caps || []).map((c) => [c.id, c.hours]));
    if (!v) delete next[id];
    else next[id] = Number(v);
    caps(next);
  };
  const targetOf = (id) => p.targets?.find((c) => c.id === id)?.hours || "";
  const setTarget = (id, v) => {
    const next = Object.fromEntries((p.targets || []).map((c) => [c.id, c.hours]));
    if (!v) delete next[id];
    else next[id] = Number(v);
    targets(next);
  };
  const list = wl.applied ? p.after.list : p.before.list;
  // the courses a lecturer would join, to take the hours they asked for
  const joins = [...new Set(chosen.filter((m) => m.join).map((m) => `${m.code}|${m.toName}`))].map((k) => k.split("|"));
  return (
    <section className="thx-card" style={{ borderLeft: "4px solid #154f3b", marginBottom: 10 }}>
      <strong>{wl.applied ? "Workload: handed over" : "Workload: lecturers' teaching hours this semester"}</strong>
      <p className="thx-small">
        Lecturers come from each course's outline; this only compares the hours they give and offers optional adjustments. Courses without an outline are not counted. A lecturer is flagged when well above the least-loaded one. For a senior academic with other duties, enter the most lecture hours a week they can take (for example 2): they are then not compared with the others and are never given more than that.
      </p>
      <div className="tt-scroll">
        <table className="thx-table">
          <thead>
            <tr>
              <th>Lecturer</th>
              <th>Hours</th>
              <th>Weeks</th>
              <th>Courses</th>
              <th title="Hours divided by the teaching weeks">Average hours a week</th>
              <th title="The most lecture hours they have in any one week">Busiest week</th>
              <th title="Type the hours a week you want this lecturer to carry. The system takes them from the lecturers carrying the most.">Wanted hours a week</th>
              <th>Most hours a week (senior)</th>
            </tr>
          </thead>
          <tbody>
            {list.map((g) => (
              <tr key={g.id} style={{ background: (wl.applied ? p.after : p.before).flagged.includes(g.name) ? "#fdf3e3" : undefined }}>
                <td>{g.name}</td>
                <td>{g.hours}</td>
                <td>{g.weeks}</td>
                <td>{g.courses}</td>
                <td>{g.perWeek ?? ""}</td>
                <td>{g.peak ?? ""}</td>
                <td>
                  <input type="number" min="1" max="30" step="0.5" style={{ width: 70 }} defaultValue={targetOf(g.id)} placeholder={String(g.perWeek ?? "")} disabled={busy || wl.applied} onBlur={(e) => String(e.target.value) !== String(targetOf(g.id)) && setTarget(g.id, e.target.value)} />
                </td>
                <td>
                  <input type="number" min="1" max="20" style={{ width: 70 }} defaultValue={capOf(g.id)} placeholder="no cap" disabled={busy || wl.applied} onBlur={(e) => String(e.target.value) !== String(capOf(g.id)) && setCap(g.id, e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.noOutline?.length > 0 && (
        <p className="thx-small">Not counted (no outline yet): {p.noOutline.join(", ")}. Hours come from the lecturers each outline names for each week.</p>
      )}
      {!wl.applied && p.stuck?.length > 0 && (
        <p className="thx-small" style={{ color: "#9b1c1c" }}>
          Over the weekly cap with nobody else on the course to take it: {[...new Set(p.stuck.map((x) => `${x.name} (${x.code}, week ${x.week})`))].slice(0, 6).join("; ")}
          {p.stuck.length > 6 ? ` and ${p.stuck.length - 6} more` : ""}. Add another lecturer to those courses to free the weeks.
        </p>
      )}
      {!wl.applied && (
        <>
          <strong className="thx-small">{p.moves.length ? `Suggested hand-overs (${chosen.length} of ${p.moves.length} chosen)` : "No hand-over is suggested: nobody on the same course can take more without a clash."}</strong>
          {p.moves.length > 0 && (
            <div style={{ maxHeight: 220, overflow: "auto", margin: "4px 0" }}>
              {p.moves.map((m) => (
                <label key={key(m)} className="thx-small" style={{ display: "block" }}>
                  <input type="checkbox" checked={!off.has(key(m))} onChange={() => setOff((o) => { const n = new Set(o); n.has(key(m)) ? n.delete(key(m)) : n.add(key(m)); return n; })} /> {m.code}, week {m.week}: {m.fromName} → {m.toName} ({m.hours} h){m.why === "cap" ? " · over the weekly cap" : m.why === "target" ? " · to reach the hours wanted" : ""}{m.join ? " · joins the course team" : ""}
                </label>
              ))}
            </div>
          )}
          {joins.length > 0 && <p className="thx-small"><b>Courses to assign:</b> {[...new Set(joins.map(([code, who]) => `${who} to ${code}`))].join("; ")}. She joins each course's team when you apply; check she can teach it.</p>}
          {p.short?.length > 0 && <p className="thx-small" style={{ color: "#9b1c1c" }}>{p.short.map((x) => `${x.name}: ${Math.round((x.got / p.span) * 10) / 10} h a week of ${Math.round((x.wanted / p.span) * 10) / 10} wanted`).join("; ")}. Reaching it would make the lecturers giving up hours lighter than them, or clash with their other lectures.</p>}
          <label className="thx-small" style={{ display: "block" }}><input type="checkbox" checked={!!whole} disabled={busy} onChange={(e) => setWhole(e.target.checked)} /> Optional: finish one whole course for a heavily loaded lecturer before starting the next (so they can be relieved of a course completely)</label>
          {p.relieved?.length > 0 && (
            <div className="thx-small" style={{ margin: "4px 0" }}>
              <b>Optional: take off a course completely.</b> These lecturers would have none of their weeks left in the course:
              {p.relieved.map((r) => (
                <label key={`${r.courseId}|${r.who}`} style={{ display: "block" }}>
                  <input type="checkbox" checked={relieve.has(`${r.courseId}|${r.who}`)} onChange={() => setRelieve((o) => { const n = new Set(o); const k = `${r.courseId}|${r.who}`; n.has(k) ? n.delete(k) : n.add(k); return n; })} /> Also take {r.name} off {r.code}'s course team
                </label>
              ))}
            </div>
          )}
          <p className="thx-small">After applying the ticked ones: {p.after.flagged.length ? `${p.after.flagged.join(", ")} still above the others (nobody else on their courses can take more).` : "nobody is far above the least-loaded lecturer."} Nothing changes until you press Apply.</p>
        </>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!wl.applied && (
          <button className="btn small primary" disabled={busy || !chosen.length} onClick={() => apply(chosen.map((m) => ({ courseId: m.courseId, week: m.week, to: m.to, join: !!m.join })), [...relieve].map((k) => { const [courseId, staffId] = k.split("|"); return { courseId, staffId }; }))}>
            {busy ? "Working…" : `Apply ${chosen.length} hand-over${chosen.length === 1 ? "" : "s"}`}
          </button>
        )}
        {!wl.applied && (
          <button className="btn small" disabled={busy} onClick={keep}>
            Keep as it is
          </button>
        )}
        {wl.applied && wl.undo && (
          <button className="btn small" disabled={busy} onClick={undo}>
            Undo
          </button>
        )}
        <button className="btn small" disabled={busy} onClick={close}>
          Close
        </button>
      </div>
    </section>
  );
}

function ResolvePanel({ rs, t, busy, withMoves, setWithMoves, apply, undo, close }) {
  const p = rs.preview;
  const byKey = Object.fromEntries(t.items.map((x) => [x.key, x]));
  const slotText = (x) => `${DAYS[x.day]} ${hhmm(x.start)}`;
  const moves = rs.applied ? p.slotChanges : p.slotChanges.length ? p.slotChanges : p.suggestions;
  const byCourse = new Map();
  for (const c of p.weekChanges) byCourse.set(c.code, [...(byCourse.get(c.code) || []), c]);
  const shareText = (a) => a.map((x) => `${x.name} ${x.weeks}`).join(", ");
  return (
    <section className="thx-card" style={{ borderLeft: "4px solid #154f3b" }}>
      <strong>{rs.applied ? "Clashes resolved" : "Resolve clashes: preview"}</strong>
      <p className="thx-small">
        Lecturer overlaps: {p.before.clashes} week{p.before.clashes === 1 ? "" : "s"} before, {p.after.clashes} after
        {rs.applied ? "." : ". Nothing has changed yet."}
      </p>
      {byCourse.size > 0 && (
        <>
          <p className="thx-small">
            <b>Who teaches which week</b> ({p.weekChanges.length} change{p.weekChanges.length === 1 ? "" : "s"} in {byCourse.size} course{byCourse.size === 1 ? "" : "s"}). Weeks each lecturer teaches, before → after:
          </p>
          <ul className="thx-small">
            {p.shares.map((s) => (
              <li key={s.code}>
                <b>{s.code}</b>: {shareText(s.before)} → {shareText(s.after)}
              </li>
            ))}
          </ul>
        </>
      )}
      {moves.length > 0 && (
        <>
          <p className="thx-small">
            <b>{rs.applied || p.slotChanges.length ? "Sessions moved" : "Suggested move"}</b> (needed for what weekly assignment cannot fix):
          </p>
          <ul className="thx-small">
            {moves.map((m, n) => (
              <li key={n}>
                {m.code} {slotText(m.from)} → {slotText(m.to)}
                {m.with ? ` (swaps with ${m.with.code})` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
      {!rs.applied && (p.suggestions.length > 0 || p.slotChanges.length > 0) && (
        <label className="thx-small" style={{ display: "block", margin: "6px 0" }}>
          <input type="checkbox" checked={withMoves} disabled={busy} onChange={(e) => setWithMoves(e.target.checked)} /> Also move sessions as suggested (sessions you fixed by hand never move)
        </label>
      )}
      {p.remaining.length > 0 && (
        <>
          <p className="thx-small">
            <b>Still to settle by hand</b> ({p.remaining.length}):
          </p>
          <ul className="thx-small">
            {p.remaining.map((x, n) => (
              <li key={n}>
                {x.a} and {x.b}: {x.lecturer} in week{x.weeks.length === 1 ? "" : "s"} {x.weeks.join(", ")}
              </li>
            ))}
          </ul>
        </>
      )}
      {p.noOutline?.length > 0 && <p className="thx-small">No outline yet, so their weeks could not be shared out: {p.noOutline.join(", ")}.</p>}
      {p.fixedCourses?.length > 0 && <p className="thx-small">Not changed (you don't manage them): {p.fixedCourses.join(", ")}.</p>}
      {!p.weekChanges.length && !moves.length && !p.remaining.length && <p className="thx-small">There is nothing to resolve.</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {!rs.applied && (p.weekChanges.length > 0 || p.slotChanges.length > 0) && (
          <button className="btn small primary" disabled={busy} onClick={apply}>
            {busy ? "Working…" : "Apply these changes"}
          </button>
        )}
        {rs.applied && rs.undo && (
          <button className="btn small" disabled={busy} onClick={undo}>
            Undo
          </button>
        )}
        <button className="btn small" disabled={busy} onClick={close}>
          Close
        </button>
      </div>
    </section>
  );
}

function Grid({ tools, t, up, unplaced, relax, busy, pub, apply }) {
  const s = t.settings;
  const [sel, setSel] = useState(null); // { k, j }
  const navigate = useNavigate();
  // My own lecture for each session once the timetable is added to the department: Start (or Join) from the block, at any time.
  const [mine, setMine] = useState({});
  const [startErr, setStartErr] = useState("");
  useEffect(() => {
    if (t.status !== "published") return setMine({});
    ttApi.myLectures(t.id).then((r) => setMine(r.lectures || {})).catch(() => setMine({}));
  }, [t.id, t.status, t.lectures]);
  async function startLecture(l) {
    setStartErr("");
    try {
      if (l.status !== "live") await staffApi.startLecture(l.id);
      navigate(`/staff/classroom/live/${l.id}`);
    } catch (e) {
      setStartErr(e.message);
    }
  }
  const start = toMin(s.dayStart), end = toMin(s.dayEnd);
  const H = 54; // px per hour
  const groups = useMemo(() => {
    const m = new Map();
    t.items.forEach((it, k) => {
      const g = it.level ? `${it.level} level` : "Other";
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(k);
    });
    return [...m.entries()].sort((a, b) => (a[0] === "Other" ? 1 : b[0] === "Other" ? -1 : parseInt(a[0]) - parseInt(b[0])));
  }, [t.items]);
  const clashOf = (key, j) => t.clashes.filter((c) => (c.a.key === key && c.a.slot === j) || (c.b.key === key && c.b.slot === j));
  const setSlot = (k, j, patch) => up({ items: t.items.map((it, a) => (a === k ? { ...it, slots: it.slots.map((x, b) => (b === j ? { ...x, ...patch, locked: true } : x)) } : it)) });
  const times = [];
  for (let m = start; m < end; m += s.slotMinutes) times.push(m);
  const it = sel && t.items[sel.k];
  const slot = it && it.slots[sel.j];
  const byKey = Object.fromEntries(t.items.map((x) => [x.key, x]));
  // Drag a session to another day or time, or the break to another hour (with the mouse). The change goes into the timetable;
  // once the timetable is in the department, "Update the department now" (offered right after the move) moves the lectures
  // that have not been held yet for the lecturers and students concerned. Touch screens: tap a session and use the panel below.
  const [ghost, setGhost] = useState(null);
  const [moved, setMoved] = useState(null); // { text, bare, items, settings }
  const drag = useRef(null);
  // Show one lecturer's sessions: the rest fade (they can still be moved). "Me" comes first when I am on the timetable.
  const [who, setWho] = useState("");
  const [week, setWeek] = useState(1); // the week shown: each session names the lecturer who takes it that week
  const stored = getStoredStaff() || {};
  const meId = stored.id || stored.staffId || null;
  const people = [...new Set(t.items.flatMap((x) => x.lecturers || []))]
    .map((id) => ({ id, name: t.names?.[id] || "A lecturer" }))
    .sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.name.localeCompare(b.name)));
  const teaches = (x) => !who || (x.lecturers || []).includes(who);
  // The lecturers' surnames on a scheduled course: "Ekowa, Nweke", or "Nweke +2" for three or more. A first initial is added when two
  // lecturers on the timetable share a surname.
  const plain = (n) => String(n || "").replace(/\b(dr|prof|professor|mr|mrs|ms|miss|engr|barr|pharm)\.?(\s+|$)/gi, "").trim();
  const surnameOf = (n) => plain(n).split(/\s+/).pop() || "";
  const allNames = Object.values(t.names || {});
  // a lecturer's surname: the one set in the timetable settings (for names kept surname-first), else the last word of the name
  const surOf = (id) => (s.surnames || {})[id] || surnameOf((t.names || {})[id]);
  const lecShort = (x) => {
    if ((x.labelDept || x.external) && x.labelText) return x.labelText;
    if ((x.labelDept || x.external) && t.deptNames?.[x.courseId]) return t.deptNames[x.courseId];
    const ids = (x.lecturers || []).filter((id) => t.names?.[id]);
    const f = (id) => (Object.keys(t.names || {}).filter((k) => surOf(k) === surOf(id)).length > 1 ? `${plain(t.names[id])[0]}. ` : "") + surOf(id);
    return ids.length > 2 ? `${f(ids[0])} +${ids.length - 1}` : ids.map(f).join(", ");
  };
  const shortOf = (id) => (Object.keys(t.names || {}).filter((k) => surOf(k) === surOf(id)).length > 1 ? `${plain(t.names[id])[0]}. ` : "") + surOf(id);
  const lecId = (x, sl) => sessionLecturer(x, sl, week, t.outlineLecturers?.[x.courseId]?.[week]);
  const lecWeek = (x, sl) => {
    if ((x.labelDept || x.external) && x.labelText) return x.labelText;
    if ((x.labelDept || x.external) && t.deptNames?.[x.courseId]) return t.deptNames[x.courseId];
    const id = lecId(x, sl);
    return id && t.names?.[id] ? shortOf(id) : "";
  };
  const teachesNow = (x, sl) => !who || lecId(x, sl) === who;
  // a week with no lectures (a term holiday) and the date the week starts
  const heldNow = (sl) => {
    if (!s.startDate) return true;
    const date = isoPlus(mondayOf(s.startDate), 7 * (week - 1) + sl.day - 1);
    return date >= s.startDate && !(s.holidays || []).includes(date);
  };
  // the date of a day in the week shown, and the name of the holiday on it (the grid headers show both)
  const dayIso = (d) => (s.startDate ? isoPlus(mondayOf(s.startDate), 7 * (week - 1) + d - 1) : "");
  const dayLabel = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
  const holOn = (iso) => (iso && (s.holidays || []).includes(iso) ? (s.holidayNames || {})[iso] || "Holiday" : "");
  // a day before the first teaching day (the Monday of a week that starts on a Tuesday): nothing is held, so nothing is drawn
  const preStart = (sl) => !!s.startDate && isoPlus(mondayOf(s.startDate), 7 * (week - 1) + sl.day - 1) < s.startDate;
  // how each lecture has gone once the timetable is added to the department: held, missed (not started an hour after its time), coming up
  const slotNo = (x, sl) => [...x.slots].sort((a, b) => a.day - b.day || a.start - b.start).findIndex((y) => y.day === sl.day && y.start === sl.start && y.len === sl.len);
  const stNow = (x, sl) => (t.progress || {})[`${x.key}|${week}|${slotNo(x, sl)}`] || "";
  const wk = { held: 0, missed: 0, upcoming: 0 };
  for (const x of t.items) for (const sl of x.slots) if (heldNow(sl)) wk[{ held: "held", live: "held", missed: "missed", upcoming: "upcoming" }[stNow(x, sl)] || "none"] += 1;
  const weekFrom = s.startDate ? new Date(`${isoPlus(mondayOf(s.startDate), 7 * (week - 1))}T00:00:00Z`).toUTCString().slice(5, 11) : "";
  const whoItems = who ? t.items.filter(teaches) : [];
  const whoSessions = whoItems.reduce((n, x) => n + x.slots.length, 0);
  const whoHours = whoItems.reduce((n, x) => n + x.slots.reduce((m, sl) => m + sl.len / 60, 0), 0);
  const noClick = useRef(false);
  const [ask, setAsk] = useState(null); // a drop that needs an answer: { kind: "break" | "session", ... }
  const grab = (e, info) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    if (e.target.closest && e.target.closest(".tt-start")) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { ...info, x0: e.clientX, y0: e.clientY, offY: e.clientY - r.top, grid: e.currentTarget.closest(".tt-grid"), on: false, to: null };
    if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const dragMove = (e) => {
    const d = drag.current;
    if (!d || (!d.on && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6)) return;
    d.on = true;
    const cols = [...d.grid.querySelectorAll(".tt-col")];
    let ci = cols.findIndex((c) => e.clientX >= c.getBoundingClientRect().left && e.clientX <= c.getBoundingClientRect().right);
    if (ci < 0) ci = e.clientX < cols[0].getBoundingClientRect().left ? 0 : cols.length - 1;
    const raw = start + ((e.clientY - cols[ci].getBoundingClientRect().top - d.offY) / H) * 60;
    const st = Math.min(Math.max(start + Math.round((raw - start) / s.slotMinutes) * s.slotMinutes, start), Math.max(start, end - d.len));
    d.to = { day: s.days[ci], start: st };
    setGhost({ kind: d.kind, g: d.g, k: d.k, j: d.j, len: d.len, ...d.to });
  };
  // The break and the sessions: dropping the break over placed sessions (or a session into the break) asks what to do.
  const brk = s.breakStart ? [toMin(s.breakStart), toMin(s.breakEnd)] : null;
  const overlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
  const short = (d, m) => `${DAYS[d].slice(0, 3)} ${hhmm(m)}`;
  // the nearest free place for a session, on its own day first: not in the break, not with another course of its level,
  // a lecturer it shares, or the same venue
  const nearest = (items, k, j, bk) => {
    const me = items[k];
    const sl = me.slots[j];
    const busy = (day, st) => {
      if (st < start || st + sl.len > end) return true;
      if (bk && overlap(st, st + sl.len, bk[0], bk[1])) return true;
      return items.some((o, a) =>
        o.slots.some((x, b) => {
          if ((a === k && b === j) || x.day !== day || !overlap(st, st + sl.len, x.start, x.start + x.len)) return false;
          const venue = x.venue || o.venue;
          return (o.level != null && o.level === me.level) || (o.lecturers || []).some((l) => (me.lecturers || []).includes(l)) || (!!venue && venue === (sl.venue || me.venue));
        })
      );
    };
    const days = [...s.days].sort((p, q) => Math.abs(p - sl.day) - Math.abs(q - sl.day) || p - q);
    for (const day of days)
      for (let off = 0; off <= end - start; off += s.slotMinutes)
        for (const st of off ? [sl.start + off, sl.start - off] : [sl.start]) if (!busy(day, st)) return { day, start: st };
    return null;
  };
  const moveSession = (k, j, to) => {
    const x = t.items[k];
    const sl = x.slots[j];
    setMoved({ text: `${x.code || x.title} moved from ${short(sl.day, sl.start)} to ${short(to.day, to.start)}`, bare: !!x.courseId && !t.outlines[x.courseId], items: t.items, settings: t.settings });
    setSlot(k, j, { day: to.day, start: to.start });
  };
  const keepBreak = (a) => {
    setMoved({ text: `Break moved from ${a.prev.breakStart} to ${a.settings.breakStart}, for every level`, bare: false, items: a.items, settings: a.prev });
    up({ settings: a.settings });
    setAsk(null);
  };
  const clearBreak = (a) => {
    const items = a.items.map((x) => ({ ...x, slots: x.slots.map((y) => ({ ...y })) }));
    const bk = [toMin(a.settings.breakStart), toMin(a.settings.breakEnd)];
    const done = [], stuck = [];
    a.hits.forEach(({ k, j }) => {
      const from = items[k].slots[j];
      const to = nearest(items, k, j, bk);
      if (!to) return stuck.push(items[k].code || items[k].title);
      done.push(`${items[k].code || items[k].title} ${short(from.day, from.start)} to ${short(to.day, to.start)}`);
      items[k].slots[j] = { ...from, day: to.day, start: to.start, locked: true };
    });
    setMoved({
      text: `Break moved from ${a.prev.breakStart} to ${a.settings.breakStart}, for every level. Moved out of the break: ${done.join("; ") || "none"}${stuck.length ? `. No free time found for ${stuck.join(", ")}, so ${stuck.length === 1 ? "it still overlaps" : "they still overlap"} the break` : ""}`,
      bare: false,
      items: a.items,
      settings: a.prev,
    });
    up({ items, settings: a.settings });
    setAsk(null);
  };
  const dragEnd = (e) => {
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    if (!d || !d.on || !d.to || e.type === "pointercancel") return;
    noClick.current = true;
    setTimeout(() => (noClick.current = false), 80);
    if (d.kind === "s") {
      const sl = t.items[d.k].slots[d.j];
      if (sl.day === d.to.day && sl.start === d.to.start) return;
      if (brk && overlap(d.to.start, d.to.start + d.len, brk[0], brk[1])) return setAsk({ kind: "session", k: d.k, j: d.j, to: d.to });
      moveSession(d.k, d.j, d.to);
    } else {
      if (d.to.start === toMin(s.breakStart)) return;
      const nb = [d.to.start, d.to.start + d.len];
      const settings = { ...s, breakStart: hhmm(nb[0]), breakEnd: hhmm(nb[1]) };
      const hits = [];
      t.items.forEach((x, k) => x.slots.forEach((sl, j) => s.days.includes(sl.day) && overlap(sl.start, sl.start + sl.len, nb[0], nb[1]) && hits.push({ k, j })));
      const a = { kind: "break", settings, hits, items: t.items, prev: t.settings };
      if (hits.length) setAsk(a);
      else keepBreak(a);
    }
  };
  // a shared lecturer is only a clash in the weeks both courses give them: 0 weeks means the weekly lecturers already avoid it
  const real = t.clashes.filter((c) => c.weeks !== 0);
  const dragProps = (info) => ({ onPointerDown: (e) => grab(e, info), onPointerMove: dragMove, onPointerUp: dragEnd, onPointerCancel: dragEnd });
  return (
    <>
      {real.length > 0 && (
        <section className="thx-card tt-warn">
          <strong>
            {real.length} clash{real.length === 1 ? "" : "es"}
          </strong>
          <ul>
            {real.slice(0, 12).map((c, n) => (
              <li key={n}>
                {byKey[c.a.key]?.code} and {c.ext ? `${c.ext.code} in "${c.ext.title}"` : byKey[c.b.key]?.code}, {DAYS[c.day]} {hhmm(c.start)}: {c.why.join(", ")}
                {c.weeks > 0 ? ` (happens in ${c.weeks} week${c.weeks === 1 ? "" : "s"})` : ""}
                {c.ext && c.ext.lecturers?.length > 0 ? ` (${c.ext.lecturers.map((id) => t.names?.[id]).filter(Boolean).join(", ")})` : ""}
              </li>
            ))}
          </ul>
          <p className="thx-small">Click a session to move it, or "Place automatically" (sessions you moved stay where you put them). Saved changes show the clash list again.</p>
        </section>
      )}
      {(t.load?.lecturers || []).some((l) => l.hours > t.load.free) && (
        <section className="thx-card tt-warn">
          <strong>Some lecturers are down for more hours than the week has</strong>
          <p className="thx-small">
            The timetable has {Math.round(t.load.free)} teaching hours a week. A lecturer cannot be in two places at once, so these courses cannot all be placed. Under "Courses", take a lecturer off the courses they do not teach.
          </p>
          <ul className="thx-small">
            {t.load.lecturers
              .filter((l) => l.hours > t.load.free)
              .map((l) => (
                <li key={l.id}>
                  <b>{t.names?.[l.id] || "A lecturer"}</b>: {l.hours} hours a week on {l.courses.length} courses ({l.courses.slice(0, 12).join(", ")}
                  {l.courses.length > 12 ? ", ..." : ""})
                </li>
              ))}
          </ul>
        </section>
      )}
      {(() => {
        // only what is still to do: make-ups not yet made as lectures, and those nobody could fit (the lecturer and students agree a time)
        const todo = [...(t.makeUps?.made || []).filter((m) => !m.applied).map((m) => ({ ...m, ok: true })), ...(t.makeUps?.fix || []).map((m) => ({ ...m, ok: false }))].sort((a, b) => a.lostDate.localeCompare(b.lostDate) || a.key.localeCompare(b.key));
        if (!todo.length) return null;
        const fd = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
        const pt = (x) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
        const open = todo.filter((m) => m.ok).length;
        return (
          <section className="thx-card">
            <strong>{open ? `Lectures lost to holidays: ${open} make-up${open === 1 ? "" : "s"} to add` : "Lectures lost to holidays: to agree with the students"} ({todo.length})</strong>
            <p className="thx-small">
              {open ? `Each is made up in the same week, on another day at ${t.settings.dayStart} where that hour is free, otherwise at any free hour. Press Update the department's lectures to make them. ` : ""}
              Those in red have no free hour that week: the lecturer and the students agree a time. Make-ups already added are not listed again.
            </p>
            <ul className="thx-small">
              {todo.map((m) => (
                <li key={`${m.key}|${m.slotIndex}|${m.week}`} style={m.ok ? undefined : { color: "#9b1c1c" }}>
                  <b>{byKey[m.key]?.code || m.key}</b> (week {m.week}, {(m.who || []).map((x) => (t.names || {})[x]).filter(Boolean).join(", ") || "lecturer"}): lost on {fd(m.lostDate)} ({m.holiday})
                  {m.ok ? ` → made up ${fd(m.date)}, ${pt(m.start)}-${pt(m.start + m.len)}` : " → no free hour that week: the lecturer and the students fix a time"}
                </li>
              ))}
            </ul>
          </section>
        );
      })()}
      {unplaced.length > 0 && (
        <section className="thx-card tt-warn">
          <strong>Couldn't be placed ({unplaced.length})</strong>
          <ul className="thx-small">
            {[...new Map(unplaced.map((u) => [u.key, u])).values()].map((u) => {
              const n = unplaced.filter((x) => x.key === u.key).length;
              return (
                <li key={u.key}>
                  <b>{byKey[u.key]?.code || u.key}</b> ({n === 1 ? `${u.len / 60} h` : `${n} sessions`}):{" "}
                  {u.lecturer >= u.level && u.lecturer > 0
                    ? `${u.lecturerNames?.length ? u.lecturerNames.join(", ") : "its lecturer"} is already teaching in every free hour`
                    : u.level > 0
                    ? "the other courses of the same level fill every free hour"
                    : u.venue > 0
                    ? "the venue is taken in every free hour"
                    : "no free hour is left"}
                  .
                </li>
              );
            })}
          </ul>
          <p className="thx-small">Fix it by taking a lecturer off courses they do not teach, adding a teaching day or hours or a venue, or reducing hours. Or place the rest now and settle the overlaps by hand: they show as clashes.</p>
          <button className="btn small" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={relax}>
            Place the rest anyway (lecturers may overlap)
          </button>
        </section>
      )}
      {startErr && <p className="thx-small" style={{ color: "#9b1c1c" }}>{startErr}</p>}
      <div className="tt-float">
      {ask && ask.kind === "break" && (
        <section className="thx-card tt-moved">
          <span>
            <b>
              The break {ask.settings.breakStart}-{ask.settings.breakEnd} covers {ask.hits.length} session{ask.hits.length === 1 ? "" : "s"}:
            </b>{" "}
            {ask.hits.slice(0, 6).map(({ k, j }) => `${t.items[k].code || t.items[k].title} (${short(t.items[k].slots[j].day, t.items[k].slots[j].start)})`).join(", ")}
            {ask.hits.length > 6 ? ", ..." : ""}. Move them out of the break, to the nearest time with no clash for the level, lecturer or venue?
          </span>
          <div className="thx-actions">
            <button className="btn small primary" onClick={() => clearBreak(ask)}>
              Yes, move them
            </button>
            <button className="btn small" onClick={() => keepBreak(ask)}>
              No, leave them (clashes)
            </button>
            <button className="btn small" onClick={() => setAsk(null)}>
              Cancel
            </button>
          </div>
        </section>
      )}
      {ask && ask.kind === "session" && (
        <section className="thx-card tt-moved">
          <span>
            <b>
              {t.items[ask.k].code || t.items[ask.k].title} on {short(ask.to.day, ask.to.start)} would sit in the break ({s.breakStart}-{s.breakEnd}).
            </b>{" "}
            Put it there anyway? It will show as a clash.
          </span>
          <div className="thx-actions">
            <button className="btn small" onClick={() => (moveSession(ask.k, ask.j, ask.to), setAsk(null))}>
              Yes, put it there
            </button>
            <button className="btn small primary" onClick={() => setAsk(null)}>
              No, leave it where it was
            </button>
          </div>
        </section>
      )}
      {moved && (
        <section className="thx-card tt-moved">
          <span>
            <b>{moved.text}.</b>{" "}
            {moved.bare
              ? "It has no outline yet, so there are no lectures to move."
              : pub
              ? "Lectures not held yet move for the lecturers and students concerned once you update the department (clashes are checked first)."
              : "Save, then add the timetable to the department to put it in Classroom."}
          </span>
          <div className="thx-actions">
            {pub && !moved.bare && (
              <button className="btn small primary" disabled={busy} onClick={() => (setMoved(null), apply())}>
                Update the department now
              </button>
            )}
            <button className="btn small" onClick={() => (up({ items: moved.items, settings: moved.settings }), setMoved(null))}>
              Undo
            </button>
            <button className="btn small" onClick={() => setMoved(null)}>
              {pub && !moved.bare ? "Later" : "Done"}
            </button>
          </div>
        </section>
      )}
      </div>
      <div className="tt-weekbar">
        <button className="btn small" aria-label="Previous week" disabled={week <= 1} onClick={() => setWeek(week - 1)}>
          ‹
        </button>
        <select className="tt-weeksel" aria-label="Go to week" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
          {Array.from({ length: s.weeks }, (_, k) => (
            <option key={k + 1} value={k + 1}>
              Week {k + 1} of {s.weeks}
            </option>
          ))}
        </select>
        {weekFrom && <span className="thx-small">from {weekFrom}</span>}
        <button className="btn small" aria-label="Next week" disabled={week >= s.weeks} onClick={() => setWeek(week + 1)}>
          ›
        </button>
        {t.status === "published" && (
          <span className="tt-weeksum">
            <b className="held">{wk.held} held</b>
            <b className="missed">{wk.missed} missed</b>
            <span>{wk.upcoming} coming</span>
          </span>
        )}
        <span className="tt-grow" />
        {people.length > 0 && (
          <label className="tt-showsel">
            <span className="thx-small">Show</span>
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === meId ? `Me (${p.name})` : p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {tools}
      </div>
      {who && people.length > 0 && (
        <p className="thx-small tt-whonote">
          {whoItems.length} course{whoItems.length === 1 ? "" : "s"}, {whoSessions} session{whoSessions === 1 ? "" : "s"}, {Math.round(whoHours * 10) / 10} hours a week. The other courses are faded.
        </p>
      )}
      <p className="thx-small tt-dragtip">Drag a session to another day or time, or the break to another hour; a moved session stays fixed when you place automatically. Each session shows the lecturer the course outline names for that week.</p>
      {t.items.some((it) => it.courseId && !t.outlines[it.courseId]) && (
        <p className="thx-small tt-barekey">
          <i /> Hatched = not scheduled yet: the course has no outline. It stays placed here, but no lectures are made for it, and it is left out of the printed timetable and of everyone's own timetable until its outline is added.
        </p>
      )}
      {groups.map(([g, ks]) => (
        <section key={g} className="thx-card">
          <strong>{g}</strong>
          <div className="tt-grid" style={{ gridTemplateColumns: `56px repeat(${s.days.length}, minmax(120px, 1fr))` }}>
            <div />
            {s.days.map((d) => (
              <div key={d} className={"tt-dayh" + (holOn(dayIso(d)) ? " hol" : "")} title={holOn(dayIso(d)) ? `${holOn(dayIso(d))}: no lectures` : ""}>
                {DAYS[d]}
                {dayIso(d) && (
                  <small>
                    {dayLabel(dayIso(d))}
                    {holOn(dayIso(d)) ? ` · ${holOn(dayIso(d))}` : dayIso(d) < s.startDate ? " · before start" : ""}
                  </small>
                )}
              </div>
            ))}
            <div className="tt-times" style={{ height: ((end - start) / 60) * H }}>
              {times.map((m) => (
                <span key={m} style={{ top: ((m - start) / 60) * H }}>
                  {hhmm(m)}
                </span>
              ))}
            </div>
            {s.days.map((d) => (
              <div key={d} className={"tt-col" + (holOn(dayIso(d)) ? " hol" : "")} style={{ height: ((end - start) / 60) * H }}>
                {times.map((m) => (
                  <i key={m} style={{ top: ((m - start) / 60) * H }} />
                ))}
                {s.breakStart && (
                  <b
                    className={"tt-break" + (ghost && ghost.kind === "b" ? " dragging" : "")}
                    title="Drag to move the break"
                    style={{ top: ((toMin(s.breakStart) - start) / 60) * H, height: ((toMin(s.breakEnd) - toMin(s.breakStart)) / 60) * H }}
                    {...dragProps({ kind: "b", g, k: -1, j: -1, len: toMin(s.breakEnd) - toMin(s.breakStart) })}
                  >
                    break
                  </b>
                )}
                {ghost && ghost.g === g && (ghost.kind === "b" || ghost.day === d) && (
                  <div className={"tt-ghost" + (ghost.kind === "b" ? " brk" : "")} style={{ top: ((ghost.start - start) / 60) * H, height: (ghost.len / 60) * H - 3 }}>
                    {ghost.kind === "b" ? `break ${hhmm(ghost.start)}–${hhmm(ghost.start + ghost.len)}` : `${t.items[ghost.k].code || ""} ${hhmm(ghost.start)}–${hhmm(ghost.start + ghost.len)}`}
                  </div>
                )}
                {ks.flatMap((k) =>
                  t.items[k].slots
                    .map((sl, j) => ({ sl, j }))
                    .filter(({ sl }) => sl.day === d)
                    .map(({ sl, j }) => {
                      const cl = clashOf(t.items[k].key, j);
                      const bare = !!t.items[k].courseId && !t.items[k].external && !t.outlines[t.items[k].courseId];
                      if (preStart(sl)) return null;
                      return (
                        <button
                          key={`${k}-${j}`}
                          className={"tt-block" + (bare ? " bare" : "") + (cl.length ? " clash" : "") + (sel && sel.k === k && sel.j === j ? " on" : "") + (ghost && ghost.kind === "s" && ghost.k === k && ghost.j === j ? " dragging" : "") + (heldNow(sl) ? "" : " off") + (stNow(t.items[k], sl) ? ` st-${stNow(t.items[k], sl)}` : "") + (!who ? "" : teachesNow(t.items[k], sl) ? " picked" : " faded")}
                          style={{ top: ((sl.start - start) / 60) * H, height: (sl.len / 60) * H - 3, background: COLORS[k % COLORS.length] }}
                          title={[cl.map((c) => c.why.join(", ")).join("; "), bare ? "" : heldNow(sl) ? (t.names?.[lecId(t.items[k], sl)] ? `Week ${week}: ${t.names[lecId(t.items[k], sl)]}` : "") : `No lecture in week ${week} (holiday)`, bare ? "" : (t.items[k].lecturers || []).length > 1 ? `Course lecturers: ${(t.items[k].lecturers || []).map((id) => t.names?.[id]).filter(Boolean).join(", ")}` : ""].filter(Boolean).join(" · ")}
                          onClick={() => (noClick.current ? null : setSel({ k, j }))}
                          {...dragProps({ kind: "s", g, k, j, len: sl.len })}
                        >
                          <b>{t.items[k].code || t.items[k].title}</b>
                          <span>
                            {hhmm(sl.start)}–{hhmm(sl.start + sl.len)}
                            {sl.venue || t.items[k].venue ? ` · ${sl.venue || t.items[k].venue}` : ""}
                            {sl.locked ? " · fixed" : ""}
                            {!bare && sl.len <= 60 && heldNow(sl) && lecWeek(t.items[k], sl) ? ` · ${lecWeek(t.items[k], sl)}` : ""}
                          </span>
                          {bare && <span className="tt-bare-note">Not scheduled yet: no outline</span>}
                          {!bare && sl.len > 60 && heldNow(sl) && lecWeek(t.items[k], sl) && <span className="tt-lec">{lecWeek(t.items[k], sl)}</span>}
                          {!bare && heldNow(sl) && stNow(t.items[k], sl) && <span className={"tt-st " + stNow(t.items[k], sl)}>{{ held: "Held", live: "Live now", missed: "Missed", upcoming: "Coming up" }[stNow(t.items[k], sl)]}</span>}
                          {!bare && mine[`${t.items[k].key}|${j}`] && (
                            <span
                              role="button"
                              tabIndex={0}
                              className="tt-start"
                              title={`${mine[`${t.items[k].key}|${j}`].title}`}
                              onClick={(e) => (e.stopPropagation(), startLecture(mine[`${t.items[k].key}|${j}`]))}
                              onKeyDown={(e) => e.key === "Enter" && (e.stopPropagation(), startLecture(mine[`${t.items[k].key}|${j}`]))}
                            >
                              {mine[`${t.items[k].key}|${j}`].status === "live" ? "Join" : "Start"}
                            </span>
                          )}
                        </button>
                      );
                    })
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {slot && (
        <section className="thx-card tt-edit">
          <strong>
            {it.code} · {it.title}
          </strong>
          <div className="thx-row" style={{ alignItems: "flex-end" }}>
            <label className="thx-f">
              <span>Day</span>
              <select value={slot.day} onChange={(e) => setSlot(sel.k, sel.j, { day: Number(e.target.value) })}>
                {s.days.map((d) => (
                  <option key={d} value={d}>
                    {DAYS[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="thx-f">
              <span>Starts</span>
              <select value={slot.start} onChange={(e) => setSlot(sel.k, sel.j, { start: Number(e.target.value) })}>
                {times.map((m) => (
                  <option key={m} value={m}>
                    {hhmm(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="thx-f">
              <span>Length</span>
              <select value={slot.len} onChange={(e) => setSlot(sel.k, sel.j, { len: Number(e.target.value) })}>
                {[30, 60, 90, 120, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {m / 60} h
                  </option>
                ))}
              </select>
            </label>
            <label className="thx-f">
              <span>Venue</span>
              <input value={slot.venue} onChange={(e) => setSlot(sel.k, sel.j, { venue: e.target.value })} list="tt-venues2" placeholder={it.venue || "Any"} />
              <datalist id="tt-venues2">
                {s.venues.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
            <label className="thx-tick">
              <input type="checkbox" checked={slot.locked} onChange={(e) => up({ items: t.items.map((x, a) => (a === sel.k ? { ...x, slots: x.slots.map((y, b) => (b === sel.j ? { ...y, locked: e.target.checked } : y)) } : x)) })} /> Keep here when placing automatically
            </label>
            <div className="thx-actions">
              <button className="btn small danger-text" onClick={() => (up({ items: t.items.map((x, a) => (a === sel.k ? { ...x, slots: x.slots.filter((_, b) => b !== sel.j) } : x)) }), setSel(null))}>
                Remove this session
              </button>
              <button className="btn small" onClick={() => setSel(null)}>
                Done
              </button>
            </div>
          </div>
          <p className="thx-small">Save to check for clashes again.</p>
        </section>
      )}
    </>
  );
}

function Report({ id, published }) {
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (published) ttApi.report(id).then(setR).catch((e) => setErr(e.message));
  }, [id, published]);
  if (!published) return <section className="thx-card"><p className="thx-small">The report starts once the timetable is added to the department: held, upcoming and missed lectures for each course and lecturer.</p></section>;
  if (!r) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const T = ({ rows, first, label }) => (
    <table className="thx-table">
      <thead>
        <tr>
          <th>{label}</th>
          <th>Scheduled</th>
          <th>Held</th>
          <th>Upcoming</th>
          <th>Missed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => (
          <tr key={x.k}>
            <td>{first(x)}</td>
            <td>{x.total}</td>
            <td>{x.held}</td>
            <td>{x.upcoming}</td>
            <td className={x.missed ? "tt-bad" : ""}>{x.missed}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      <section className="thx-card">
        <strong>By course</strong>
        <T rows={r.courses} label="Course" first={(x) => `${x.code} · ${x.title}`} />
      </section>
      <section className="thx-card">
        <strong>By lecturer</strong>
        <T rows={r.lecturers} label="Lecturer" first={(x) => x.name} />
        <p className="thx-small">Missed: the lecture's time passed more than an hour ago and it was never started in Classroom.</p>
      </section>
      {r.missed.length > 0 && (
        <section className="thx-card">
          <strong>Missed lectures</strong>
          <ul className="tt-missed">
            {r.missed.map((m) => (
              <li key={m.id}>
                <b>{m.code}</b> {m.title} · {when(m.scheduled_at, m.tz)} · {m.lecturer || "—"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- course outline
function Outline({ cid, back }) {
  const [o, setO] = useState(null);
  const [weeks, setWeeks] = useState([]);
  const [lecturers, setLecturers] = useState([]); // [{ id, name }]
  const [src, setSrc] = useState({ source: "made", fileName: null });
  const [file, setFile] = useState(null); // the Word file chosen this visit, attached when the outline is saved
  const [paste, setPaste] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    ttApi
      .outline(cid)
      .then((d) => {
        setO(d);
        setWeeks(d.weeks.length ? d.weeks : Array.from({ length: 13 }, (_, k) => ({ week: k + 1, topic: "", lecturerId: null })));
        setLecturers(d.team.map((x) => ({ id: x.id, name: x.name })));
        setSrc({ source: d.source || "made", fileName: d.fileName });
      })
      .catch((e) => setErr(e.message));
  }, [cid]);
  if (!o) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const edit = o.canEdit;
  const setW = (k, patch) => setWeeks(weeks.map((w, j) => (j === k ? { ...w, ...patch } : w)));
  const read = async (file) => {
    setErr("");
    setNote("");
    setBusy("read");
    try {
      const r = await ttApi.readOutline(cid, file, file ? null : paste);
      const people = new Map([...lecturers, ...r.people].map((p) => [p.id, p]));
      const add = [...new Set(r.weeks.map((w) => w.lecturerId).filter(Boolean))].filter((id) => !lecturers.some((l) => l.id === id)).map((id) => people.get(id)).filter(Boolean);
      setLecturers([...lecturers, ...add]);
      setWeeks(r.weeks.map((w) => ({ week: w.week, topic: w.topic, lecturerId: w.lecturerId })));
      setSrc({ source: "uploaded", fileName: r.fileName });
      setFile(file || null);
      setNote(`${r.weeks.length} weeks read${r.unmatched.length ? `. Not matched to a staff member (choose them below): ${r.unmatched.join(", ")}` : ""}. Check the topics, then save.`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const save = async () => {
    setErr("");
    setMsg("");
    setBusy("save");
    try {
      const r = await ttApi.saveOutline(cid, { weeks: weeks.filter((w) => w.topic.trim()), lecturers: lecturers.map((l) => l.id), ...src });
      let kept = "";
      if (file) {
        // keep the uploaded Word file so the course's lecturers and its students can download it
        await ttApi.saveOutlineFile(cid, file);
        setFile(null);
        setO((x) => ({ ...x, hasFile: true }));
        kept = " The uploaded Word file is kept; the course's lecturers and students can download it.";
      }
      setMsg(`Saved: ${r.weeks} weeks.${kept}${r.lecturesUpdated ? ` ${r.lecturesUpdated} scheduled lectures took the new topics and lecturers.` : ""} The lecturers are on the course team.`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <h1 className="thx-h">
        {o.course.code}: {o.course.title}
      </h1>
      <p className="thx-small">
        Course outline{o.updatedAt ? ` · last saved ${new Date(o.updatedAt).toLocaleDateString("en-GB")}${o.updatedBy ? ` by ${o.updatedBy}` : ""}` : ""}
        {o.fileName ? ` · from ${o.fileName}` : ""}
        {o.hasFile && (
          <>
            {" · "}
            <button className="linkish" onClick={() => ttApi.outlineFile(cid).catch((e) => setErr(e.message))}>
              Download the uploaded file (Word)
            </button>
          </>
        )}
        {!edit && " · read only (the coordinator or HOD makes changes)"}
      </p>
      <section className="thx-card">
        <strong>Lecturers for this course</strong>
        <div className="tt-chips">
          {lecturers.map((l) => (
            <span key={l.id} className="tt-chip">
              {l.name}
              {edit && !o.team.some((x) => x.id === l.id && x.role === "coordinator") && (
                <button type="button" aria-label="Remove" onClick={() => setLecturers(lecturers.filter((x) => x.id !== l.id))}>
                  ×
                </button>
              )}
            </span>
          ))}
          {edit && <StaffPicker department={o.course.departmentId} onPick={(s) => !lecturers.some((l) => l.id === s.id) && setLecturers([...lecturers, { id: s.id, name: s.name }])} />}
        </div>
        <p className="thx-small">Saving adds them to the course team as co-lecturers, so they can run their lectures in Classroom. Taking someone off the team is done in the course's team settings.</p>
      </section>
      {edit && (
        <section className="thx-card">
          <strong>Upload the outline</strong>
          <p className="thx-small">
            No outline file yet?{" "}
            <button className="linkish" onClick={() => ttApi.template(cid).catch((e) => setErr(e.message))}>
              Download the outline template (Word)
            </button>
            : fill in its schedule table (Week, Topic, Lecturer(s)) and upload it here. It comes filled with anything already saved.
          </p>
          <div className="thx-row" style={{ alignItems: "flex-end" }}>
            <label className="thx-f">
              <span>Word file (.docx) with a schedule table: Week, Topic and, if you have it, Lecturer(s)</span>
              <input type="file" accept=".docx" disabled={!!busy} onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
            </label>
          </div>
          <details>
            <summary className="thx-small">Or paste the weekly schedule</summary>
            <textarea className="tt-paste" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Week 1: Introduction to kinesiology\nWeek 2: Joint mechanics\n(or copy the table from Word)"} />
            <button className="btn small" disabled={!paste.trim() || !!busy} onClick={() => read(null)}>
              Read it
            </button>
          </details>
          {note && <p className="thx-small" style={{ color: "#7d5a00" }}>{note}</p>}
        </section>
      )}
      <section className="thx-card">
        <strong>Weekly topics</strong>
        <table className="thx-table tt-weeks">
          <thead>
            <tr>
              <th>Week</th>
              <th>Topic</th>
              <th>Lecturer</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, k) => (
              <tr key={k}>
                <td>
                  <input type="number" min="1" max="30" value={w.week} disabled={!edit} onChange={(e) => setW(k, { week: Number(e.target.value) })} style={{ width: 56 }} />
                </td>
                <td>
                  <input value={w.topic} disabled={!edit} onChange={(e) => setW(k, { topic: e.target.value })} placeholder="Topic" style={{ width: "100%" }} />
                </td>
                <td>
                  <select value={w.lecturerId || ""} disabled={!edit} onChange={(e) => setW(k, { lecturerId: e.target.value || null })}>
                    <option value="">Course lecturers in turn</option>
                    {lecturers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {edit && (
                    <button className="btn small danger-text" onClick={() => setWeeks(weeks.filter((_, j) => j !== k))}>
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {edit && (
          <div className="thx-actions">
            <button className="btn small" onClick={() => setWeeks([...weeks, { week: (weeks[weeks.length - 1]?.week || 0) + 1, topic: "", lecturerId: null }])}>
              Add a week
            </button>
            <span style={{ flex: 1 }} />
            <button className="btn small" onClick={back}>
              Back
            </button>
            <button className="btn primary" disabled={!!busy} onClick={save}>
              {busy === "save" ? "Saving…" : "Save outline"}
            </button>
          </div>
        )}
        {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
        {err && <p className="thx-err">{err}</p>}
      </section>
    </>
  );
}
