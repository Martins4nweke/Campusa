// Msiri (2026-11-23), Tools > Msiri: randomisation for clinical trials. Package 1: set up the trial, generate and lock
// the allocation sequence on the server (secret seed, reproducible, verifiable), the sealed-envelope kit, the planned
// balance, the audit trail and the CONSORT 8-10 write-up. Package 2: the team (invitation codes, roles), live central
// randomisation (and recording envelopes opened offline), participants, emergency unblinding, kit list, live balance.
// What each person sees depends on their role (the server enforces it; the tabs only follow).
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { msiriApi } from "../lib/msiriApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";

const METHODS = [
  ["simple", "Simple", "Each participant is allocated like a weighted coin toss. Fine for large trials (over about 200); small trials can end up unbalanced."],
  ["block", "Permuted blocks", "Allocations come in shuffled blocks, so group sizes stay close all the time. Random block sizes stop recruiters guessing the last allocations of a block."],
  ["stratified", "Stratified blocks", "A separate block list for each combination of important factors (e.g. site × sex), so the groups are balanced on them. Keep strata few: many small strata defeat the purpose."],
  ["minimisation", "Minimisation", "Each new participant goes to the arm that keeps the groups most alike on several factors at once (Pocock-Simon), with a random element so it can't be predicted. Best for small trials with many factors. Central web randomisation only."],
  ["cluster", "Cluster", "Whole groups (clinics, schools, villages) are allocated, not individuals: every participant in a cluster gets that cluster's arm. All clusters are allocated at once. Remember the design effect in the sample size (Study planner)."],
];
const DESIGNS = {
  parallel: { label: "Parallel groups", arms: [{ name: "Intervention", ratio: 1 }, { name: "Control", ratio: 1 }] },
  crossover: { label: "Crossover (AB/BA)", arms: [{ name: "Sequence AB (A first, then B)", ratio: 1 }, { name: "Sequence BA (B first, then A)", ratio: 1 }] },
  factorial: { label: "Factorial 2×2", arms: [{ name: "A and B", ratio: 1 }, { name: "A only", ratio: 1 }, { name: "B only", ratio: 1 }, { name: "Neither (control)", ratio: 1 }] },
};
const TABS = [
  ["setup", "Setup"],
  ["randomise", "Randomise"],
  ["participants", "Participants"],
  ["team", "Team"],
  ["kits", "Kits"],
  ["envelopes", "Envelopes"],
  ["balance", "Balance"],
  ["audit", "Audit"],
  ["write", "Write-up"],
];
// Tabs each role sees (the server checks every action again).
const TABS_FOR = {
  statistician: ["setup", "randomise", "participants", "team", "kits", "envelopes", "balance", "audit", "write"],
  pi: ["randomise", "participants", "team", "balance", "audit", "write"],
  recruiter: ["randomise", "participants"],
  pharmacist: ["participants", "kits"],
  assessor: ["participants"],
  monitor: ["participants", "balance", "audit"],
};
const ROLE_SHORT = { pi: "PI", recruiter: "Recruiter", pharmacist: "Pharmacist", assessor: "Assessor", monitor: "Monitor" };
const day = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function Msiri({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [list, setList] = useState(null);
  const [trial, setTrial] = useState(null);
  const [tab, setTab] = useState("setup");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [nw, setNw] = useState({ title: "", shortName: "", registryId: "" });
  const [joinCode, setJoinCode] = useState("");

  const loadList = () => msiriApi.trials(mode).then((d) => setList(d.trials)).catch((e) => setErr(e.message));
  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
    else loadList();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;
  const run = async (label, fn) => {
    setErr("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const open = (id) =>
    run("open", async () => {
      const t = await msiriApi.trial(mode, id);
      setTrial(t);
      setTab((TABS_FOR[t.role] || TABS_FOR.statistician)[0]);
    });

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{who.institutionName}</span>
          <span className="dash-exam-name mono">{who.fullName}</span>
        </div>
        {mode === "staff" ? <StaffNav /> : <StudentNav />}
        <div className="dash-header-right">
          <button
            className="btn"
            onClick={() => {
              mode === "staff" ? clearSession() : clearStudentSession();
              navigate(mode === "staff" ? "/staff/login" : "/student/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="subx thx">
        <span className="subx-kicker">
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › Msiri
          {trial && (
            <>
              {" "}
              ›{" "}
              <button type="button" className="linkish" onClick={() => (setTrial(null), loadList())}>
                Your trials
              </button>
            </>
          )}
        </span>
        <h1 className="thx-h">{trial ? trial.shortName || trial.title : "Msiri"}</h1>
        <p className="thx-small">
          {trial ? [trial.title !== trial.shortName && trial.shortName ? trial.title : null, trial.registryId, `You: ${trial.roleName || "Trial statistician"}`].filter(Boolean).join(" · ") : "Msiri version 1.0 · Randomisation for clinical trials: random sequence generation and allocation concealment."}
        </p>
        {err && <p className="thx-err">{err}</p>}

        {!trial && (
          <>
            <section className="thx-card">
              <strong>New trial</strong>
              <div className="thx-row">
                <label className="thx-f" style={{ flex: 3 }}>
                  <span>Trial title</span>
                  <input value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="Aerobic exercise for adults with hypertension: a randomised controlled trial" />
                </label>
                <label className="thx-f">
                  <span>Short name</span>
                  <input value={nw.shortName} onChange={(e) => setNw({ ...nw, shortName: e.target.value })} placeholder="HEART-PA" />
                </label>
                <label className="thx-f">
                  <span>Registry ID (optional)</span>
                  <input value={nw.registryId} onChange={(e) => setNw({ ...nw, registryId: e.target.value })} placeholder="PACTR202611000123" />
                </label>
              </div>
              <div className="thx-actions">
                <button className="btn primary" disabled={!nw.title.trim() || !!busy} onClick={() => run("new", async () => (setTrial(await msiriApi.create(mode, nw)), setTab("setup"), setNw({ title: "", shortName: "", registryId: "" })))}>
                  Create trial
                </button>
              </div>
            </section>
            <section className="thx-card">
              <strong>Join a trial</strong>
              <p className="thx-small">Invited as a recruiter, pharmacist, assessor, PI or monitor? Enter the code the trial statistician gave you.</p>
              <div className="thx-actions">
                <input className="ms-q" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="MSR-XXXX-XXXX" aria-label="Invitation code" />
                <button className="btn" disabled={joinCode.trim().length < 8 || !!busy} onClick={() => run("join", async () => { const r = await msiriApi.join(mode, joinCode); setJoinCode(""); setTrial(await msiriApi.trial(mode, r.trialId)); setTab("randomise"); })}>
                  Join
                </button>
              </div>
            </section>
            {list?.length > 0 && (
              <section className="thx-card">
                <strong>Your trials</strong>
                <ul className="thx-history">
                  {list.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => open(t.id)}>
                        <b>{t.role && t.role !== "statistician" ? ROLE_SHORT[t.role] : t.status === "draft" ? "Draft" : "Locked"}</b>
                        <span>{t.shortName || t.title}</span>
                        <em>
                          {[t.registryId, t.role === "statistician" ? METHODS.find((m) => m[0] === t.settings.method)?.[1] : null, t.settings.arms.map((a) => a.name).join(" vs "), t.role !== "statistician" ? "invited" : `created ${day(t.createdAt)}`].filter(Boolean).join(" · ")}
                        </em>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {trial && (
          <>
            <div className="jf-tabs" role="tablist">
              {TABS.filter(([k]) => (TABS_FOR[trial.role || "statistician"] || []).includes(k) && !(k === "envelopes" && ["minimisation", "cluster"].includes(trial.settings.method))).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  {l}
                </button>
              ))}
            </div>
            {tab === "setup" && <Setup mode={mode} trial={trial} setTrial={setTrial} run={run} busy={busy} />}
            {tab === "randomise" && <Randomise mode={mode} trial={trial} onDone={() => msiriApi.trial(mode, trial.id).then(setTrial)} />}
            {tab === "participants" && <Participants mode={mode} trial={trial} />}
            {tab === "team" && <Team mode={mode} trial={trial} />}
            {tab === "kits" && <Kits mode={mode} trial={trial} run={run} busy={busy} />}
            {tab === "envelopes" && <Envelopes mode={mode} trial={trial} run={run} busy={busy} />}
            {tab === "balance" && <Balance trial={trial} />}
            {tab === "audit" && <Audit mode={mode} trial={trial} />}
            {tab === "write" && <WriteUp trial={trial} />}
          </>
        )}
      </div>
    </div>
  );
}

function Setup({ mode, trial, setTrial, run, busy }) {
  const locked = trial.status !== "draft";
  const [s, setS] = useState(trial.settings);
  const [meta, setMeta] = useState({ title: trial.title, shortName: trial.shortName || "", registryId: trial.registryId || "" });
  const [ver, setVer] = useState(null);
  const unit = s.arms.reduce((a, x) => a + (Number(x.ratio) || 0), 0) || 1;
  const sizes = [1, 2, 3, 4, 5, 6].map((k) => k * unit).filter((x) => x >= 2 && x <= 60);
  const up = (p) => setS((o) => ({ ...o, ...p }));
  const save = () => msiriApi.save(mode, trial.id, { ...meta, settings: s });
  const cells = s.method === "stratified" ? s.strata.reduce((n, f) => n * Math.max(1, f.levels.length), 1) : 1;

  if (locked)
    return (
      <section className="thx-card">
        <div className="thx-top">
          <strong>Sequence locked</strong>
          <span className="thx-pill confirmed">Locked {day(trial.generatedAt)}</span>
        </div>
        <ul className="sp-list">
          <li>
            Method: {METHODS.find((m) => m[0] === s.method)?.[1]}
            {["block", "stratified"].includes(s.method) ? `, block sizes ${s.blockSizes.join(", ")} (chosen at random)` : ""}
            {s.method === "minimisation" ? `, probability ${s.probability}` : ""}
            {s.method === "cluster" ? `, ${s.clusters.length} clusters` : ""}
          </li>
          <li>Arms: {s.arms.map((a) => `${a.name} (${a.ratio})`).join(" : ")}</li>
          {s.method === "stratified" && <li>Strata: {s.strata.map((f) => `${f.name} (${f.levels.join(", ")})`).join(" × ")}</li>}
          {s.method === "minimisation" && <li>Factors: {s.strata.map((f) => `${f.name} (${f.levels.join(", ")})${f.weight && f.weight !== 1 ? ` weight ${f.weight}` : ""}`).join("; ")}</li>}
          <li>Concealment: {s.concealment === "envelopes" ? "sealed envelopes" : s.concealment === "both" ? "central web randomisation, envelopes for offline sites" : "central web randomisation"}{s.blinded ? `; kit codes ${s.kitPrefix}-xxxxx (blinded)` : ""}</li>
          <li className="mono" style={{ fontSize: 12 }}>Seed SHA-256: {trial.seedHash}</li>
          <li className="mono" style={{ fontSize: 12 }}>Sequence SHA-256: {trial.sequenceHash}</li>
        </ul>
        <p className="thx-small">The seed itself is secret: it's only in the confidential sequence file, for the trial statistician. The fingerprints above let anyone check later that nothing was changed.</p>
        {ver && (
          <p className={ver.fromSeed && ver.stored && ver.audit.ok ? "thx-note" : "thx-err"}>
            {ver.fromSeed && ver.stored ? "✓ The sequence regenerates exactly from its seed and matches what is stored." : "✕ The sequence does not match its seed."}{" "}
            {ver.replay ? (ver.replay.ok ? `✓ All ${ver.replay.participants} minimisation allocations replay exactly from the seed.` : `✕ Allocation of ${ver.replay.firstMismatch} doesn't replay.`) : ""} {ver.audit.ok ? `✓ Audit trail intact (${ver.audit.entries} entries).` : `✕ Audit trail broken at entry ${ver.audit.brokenAt}.`}
          </p>
        )}
        <div className="thx-actions bottom">
          <button className="btn" disabled={!!busy} onClick={() => run("verify", async () => setVer(await msiriApi.verify(mode, trial.id)))}>
            Verify sequence and audit trail
          </button>
          <button className="btn" disabled={!!busy} onClick={() => run("csv", () => msiriApi.sequence(mode, trial.id))} title="For the trial statistician only. Logged in the audit trail.">
            Download sequence (confidential CSV)
          </button>
          <button
            className="btn"
            disabled={!!busy}
            onClick={() => {
              const reason = window.prompt("Why discard this sequence? (Only possible before anyone is randomised. The reason goes in the audit trail.)");
              if (reason) run("unlock", async () => setTrial(await msiriApi.unlock(mode, trial.id, reason)));
            }}
          >
            Discard sequence…
          </button>
        </div>
      </section>
    );

  return (
    <>
      <section className="thx-card">
        <strong>Trial</strong>
        <div className="thx-row">
          <label className="thx-f" style={{ flex: 3 }}>
            <span>Title</span>
            <input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
          </label>
          <label className="thx-f">
            <span>Short name</span>
            <input value={meta.shortName} onChange={(e) => setMeta({ ...meta, shortName: e.target.value })} />
          </label>
          <label className="thx-f">
            <span>Registry ID</span>
            <input value={meta.registryId} onChange={(e) => setMeta({ ...meta, registryId: e.target.value })} placeholder="PACTR / NCT / ISRCTN" />
          </label>
        </div>
        <div className="sp-q">
          <div>Design</div>
          <div className="sp-chips">
            {Object.entries(DESIGNS).map(([k, d]) => (
              <button key={k} type="button" className={"sp-chip" + (s.design === k ? " on" : "")} onClick={() => up({ design: k, arms: d.arms.map((a) => ({ ...a })), blockSizes: k === "factorial" ? [4, 8] : [4, 6] })}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="thx-card">
        <strong>Random sequence generation</strong>
        <div className="sp-q">
          <div>Method</div>
          <div className="sp-chips">
            {METHODS.map(([k, l]) => (
              <button key={k} type="button" className={"sp-chip" + (s.method === k ? " on" : "")} onClick={() =>
                  up({
                    method: k,
                    strata: (k === "stratified" || k === "minimisation") && !s.strata.length ? [{ name: "Site", levels: ["Site 1", "Site 2"], weight: 1 }] : s.strata,
                    blockSizes: ["simple", "minimisation", "cluster"].includes(k) ? [] : s.blockSizes.length ? s.blockSizes : [2 * unit, 3 * unit].filter((x) => x <= 60),
                    concealment: k === "minimisation" || k === "cluster" ? "central" : s.concealment,
                    blinded: k === "cluster" ? false : s.blinded,
                    probability: s.probability || 0.8,
                    clusters: s.clusters || [],
                  })
                }>
                {l}
              </button>
            ))}
          </div>
          <p className="thx-small">{METHODS.find((m) => m[0] === s.method)?.[2]}</p>
        </div>

        <div className="sp-h">Arms and allocation ratio</div>
        {s.arms.map((a, i) => (
          <div key={i} className="thx-row">
            <label className="thx-f" style={{ flex: 3 }}>
              <span>Arm {i + 1}</span>
              <input value={a.name} onChange={(e) => up({ arms: s.arms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            </label>
            <label className="thx-f">
              <span>Ratio</span>
              <input type="number" min={1} max={10} value={a.ratio} onChange={(e) => up({ arms: s.arms.map((x, j) => (j === i ? { ...x, ratio: Math.max(1, Math.min(10, Number(e.target.value) || 1)) } : x)) })} />
            </label>
            {s.arms.length > 2 && (
              <button type="button" className="btn tiny" style={{ alignSelf: "flex-end" }} onClick={() => up({ arms: s.arms.filter((_, j) => j !== i) })}>
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="thx-actions">
          {s.arms.length < 12 && (
            <button type="button" className="btn tiny" onClick={() => up({ arms: [...s.arms, { name: `Arm ${s.arms.length + 1}`, ratio: 1 }] })}>
              + Add an arm
            </button>
          )}
          <span className="thx-small">Ratio {s.arms.map((a) => a.ratio).join(" : ")}</span>
        </div>

        {["block", "stratified"].includes(s.method) && (
          <div className="sp-q">
            <div>Block sizes (Msiri picks one at random for each block)</div>
            <div className="sp-chips">
              {sizes.map((b) => (
                <button key={b} type="button" className={"sp-chip" + (s.blockSizes.includes(b) ? " on" : "")} onClick={() => up({ blockSizes: s.blockSizes.includes(b) ? s.blockSizes.filter((x) => x !== b) : [...s.blockSizes, b].sort((x, y) => x - y) })}>
                  {b}
                </button>
              ))}
            </div>
            <p className="thx-small">Block sizes must be multiples of {unit} (the sum of the ratio). Choose two or three sizes so recruiters can't predict the end of a block.</p>
          </div>
        )}

        {(s.method === "stratified" || s.method === "minimisation") && (
          <>
            <div className="sp-h">{s.method === "minimisation" ? "Factors to balance on" : "Stratification factors"}</div>
            {s.strata.map((f, i) => (
              <div key={i} className="thx-row">
                <label className="thx-f">
                  <span>Factor</span>
                  <input value={f.name} onChange={(e) => up({ strata: s.strata.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Site" />
                </label>
                {s.method === "minimisation" && (
                  <label className="thx-f" style={{ maxWidth: 90 }}>
                    <span>Weight</span>
                    <input type="number" min={0.5} max={5} step={0.5} value={f.weight ?? 1} onChange={(e) => up({ strata: s.strata.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) || 1 } : x)) })} />
                  </label>
                )}
                <label className="thx-f" style={{ flex: 3 }}>
                  <span>Levels (comma-separated)</span>
                  <input value={f.levels.join(", ")} onChange={(e) => up({ strata: s.strata.map((x, j) => (j === i ? { ...x, levels: e.target.value.split(",").map((l) => l.trim()).filter(Boolean) } : x)) })} placeholder="Enugu, Abakaliki, Uburu" />
                </label>
                <button type="button" className="btn tiny" style={{ alignSelf: "flex-end" }} onClick={() => up({ strata: s.strata.filter((_, j) => j !== i) })}>
                  Remove
                </button>
              </div>
            ))}
            <div className="thx-actions">
              {s.strata.length < (s.method === "minimisation" ? 8 : 4) && (
                <button type="button" className="btn tiny" onClick={() => up({ strata: [...s.strata, { name: "", levels: [] }] })}>
                  + Add a factor
                </button>
              )}
              {s.method === "stratified" ? (
                <span className={"thx-small" + (cells > 16 ? " thx-err" : "")}>
                  {cells} {cells === 1 ? "stratum" : "strata"}
                  {cells > 16 ? ": that's a lot for a small trial; consider fewer factors, or minimisation." : ""}
                </span>
              ) : (
                <span className="thx-small">Give a factor a higher weight to balance it more strongly.</span>
              )}
            </div>
          </>
        )}

        {s.method === "minimisation" && (
          <div className="sp-q">
            <div>Probability of assigning the arm that best balances the groups</div>
            <div className="sp-chips">
              {[0.7, 0.75, 0.8, 0.85, 0.9].map((p) => (
                <button key={p} type="button" className={"sp-chip" + (s.probability === p ? " on" : "")} onClick={() => up({ probability: p })}>
                  {p}
                </button>
              ))}
            </div>
            <p className="thx-small">0.8 is usual. The random element (here {Math.round((1 - (s.probability || 0.8)) * 100)}%) stops anyone predicting the next allocation; deterministic minimisation (1.0) is not recommended.</p>
          </div>
        )}
        {s.method === "cluster" && (
          <label className="thx-f">
            <span>Clusters, one per line: name, and optionally a group to balance within (e.g. "Clinic A, Urban")</span>
            <textarea
              rows={6}
              value={(s.clusters || []).map((c) => (c.group ? `${c.name}, ${c.group}` : c.name)).join("\n")}
              onChange={(e) => up({ clusters: e.target.value.split("\n").map((l) => { const [name, ...g] = l.split(","); return { name: (name || "").trim(), group: g.join(",").trim() }; }).filter((c) => c.name) })}
              placeholder={"Inanda Clinic A, Urban\nInanda Clinic B, Urban\nNdwedwe Clinic, Rural\n…"}
            />
            <span className="thx-small" style={{ marginTop: 4 }}>
              {(s.clusters || []).length} clusters{(s.clusters || []).some((c) => c.group) ? `, ${new Set(s.clusters.map((c) => c.group)).size} groups` : ""}. At least 4-6 clusters per arm is recommended.
            </span>
          </label>
        )}
        {s.method !== "cluster" && <div className="thx-row">
          <label className="thx-f">
            <span>Planned sample size</span>
            <input type="number" min={2} value={s.plannedN ?? ""} onChange={(e) => up({ plannedN: e.target.value ? Number(e.target.value) : null })} placeholder="e.g. 150" />
          </label>
          <label className="thx-f">
            <span>{s.method === "minimisation" ? "Most participants per arm" : `List length ${s.method === "stratified" ? "per stratum" : ""}`}</span>
            <input type="number" min={4} max={5000} value={s.listLength} onChange={(e) => up({ listLength: Number(e.target.value) || 0 })} />
          </label>
        </div>}
        {s.method !== "cluster" && <p className="thx-small">
          {s.method === "stratified"
            ? "Each stratum gets its own list. Make each list long enough for the most participants a single stratum could take (often the planned sample size), so no stratum runs out."
            : s.method === "minimisation"
              ? "How many could ever go to one arm (with blinding, this is the number of kits labelled per arm). The planned sample size is a safe choice."
              : "Make the list at least as long as the planned sample size, with some spare."}
        </p>}
      </section>

      <section className="thx-card">
        <strong>Allocation concealment</strong>
        {["minimisation", "cluster"].includes(s.method) ? (
          <p className="thx-small">{s.method === "minimisation" ? "Minimisation works only with central web randomisation: each allocation depends on everyone randomised before." : "All clusters are allocated at once when you lock; recruiters see a cluster's arm only when they register a participant in it."}</p>
        ) : (
        <div className="sp-chips">
          {[
            ["central", "Central web randomisation"],
            ["envelopes", "Sealed envelopes"],
            ["both", "Both (envelopes for offline sites)"],
          ].map(([k, l]) => (
            <button key={k} type="button" className={"sp-chip" + (s.concealment === k ? " on" : "")} onClick={() => up({ concealment: k })}>
              {l}
            </button>
          ))}
        </div>
        )}
        <p className="thx-small">Central web randomisation is the strongest: recruiters can't see or change the list. Envelopes must be sequentially numbered, opaque and sealed, and filled by someone not involved in recruitment.</p>
        {s.method !== "cluster" && <label className="thx-tick">
          <input type="checkbox" checked={s.blinded} onChange={(e) => up({ blinded: e.target.checked })} />
          <span>Blinded: give each allocation a kit code instead of the arm name (for identical-looking drugs, devices or sham)</span>
        </label>}
        {s.blinded && (
          <label className="thx-f" style={{ maxWidth: 200 }}>
            <span>Kit code prefix</span>
            <input value={s.kitPrefix} maxLength={6} onChange={(e) => up({ kitPrefix: e.target.value.toUpperCase() })} />
          </label>
        )}
        <div className="thx-actions bottom">
          <button className="btn" disabled={!!busy} onClick={() => run("save", async () => setTrial(await save()))}>
            Save
          </button>
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => {
              if (window.confirm("Generate and lock the sequence? After this the settings can't change (you can discard the sequence only before anyone is randomised)."))
                run("gen", async () => {
                  await save();
                  setTrial(await msiriApi.generate(mode, trial.id));
                });
            }}
          >
            {busy === "gen" ? "Generating…" : "Generate and lock sequence"}
          </button>
        </div>
      </section>
    </>
  );
}

function Envelopes({ mode, trial, run, busy }) {
  if (trial.status === "draft") return <section className="thx-card"><p className="thx-note soft">Generate the sequence on the Setup tab first.</p></section>;
  return (
    <section className="thx-card">
      <strong>Sealed envelope kit (SNOSE)</strong>
      <p className="thx-small">For sites without internet, or as a backup. Sequentially numbered, opaque, sealed envelopes, prepared by someone who takes no part in recruitment or assessment.</p>
      <ol className="sp-list">
        <li>The independent person prints the <b>allocation cards</b>, wraps each in foil or carbon paper and seals it in an opaque envelope.</li>
        <li>They stick the matching <b>label</b> on each envelope (same number) and give the envelopes to the site in number order{trial.settings.method === "stratified" ? ", one stack per stratum" : ""}.</li>
        <li>The recruiter confirms eligibility and consent, writes the participant ID, date, time and signature on the next envelope, then opens it.</li>
        <li>Each opening is written in the <b>envelope log</b>. Opened envelopes are kept for monitoring.</li>
      </ol>
      <div className="thx-actions bottom">
        <button className="btn" disabled={!!busy} onClick={() => run("l", () => msiriApi.envelopes(mode, trial.id, "labels"))}>
          Envelope labels (PDF)
        </button>
        <button className="btn" disabled={!!busy} onClick={() => run("c", () => msiriApi.envelopes(mode, trial.id, "cards"))}>
          Allocation cards (PDF, confidential)
        </button>
        <button className="btn" disabled={!!busy} onClick={() => run("g", () => msiriApi.envelopes(mode, trial.id, "log"))}>
          Envelope log (PDF)
        </button>
      </div>
      <p className="thx-small">Every download is recorded in the audit trail.</p>
    </section>
  );
}

function Balance({ trial }) {
  const arms = trial.settings.arms;
  if (trial.clusters)
    return (
      <section className="thx-card">
        <strong>Clusters</strong>
        <p className="thx-small">{trial.randomised} participants registered.</p>
        <table className="sp-table">
          <thead>
            <tr>
              <th>Cluster</th>
              {trial.clusters.some((c) => c.arm) && <th>Arm</th>}
              <th>Participants</th>
            </tr>
          </thead>
          <tbody>
            {trial.clusters.map((c) => (
              <tr key={c.name}>
                <td>{c.label}</td>
                {trial.clusters.some((x) => x.arm) && <td>{c.arm}</td>}
                <td>{c.participants}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  if (trial.margins)
    return (
      <section className="thx-card">
        <strong>Balance on the minimisation factors</strong>
        <p className="thx-small">{trial.randomised} randomised. Minimisation keeps each factor level close to even across the arms.</p>
        <table className="sp-table">
          <thead>
            <tr>
              <th>Factor</th>
              <th>Level</th>
              {arms.map((a) => (
                <th key={a.name}>{a.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trial.margins.map((m) => (
              <tr key={m.factor + m.level}>
                <td>{m.factor}</td>
                <td>{m.level}</td>
                {m.arms.map((n, i) => (
                  <td key={i}>{n}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  if (!trial.counts?.length) return <section className="thx-card"><p className="thx-note soft">Generate the sequence on the Setup tab first.</p></section>;
  const strata = [...new Map(trial.counts.map((c) => [c.stratum, c.stratum_label])).entries()];
  const get = (st, a, k) => trial.counts.find((c) => c.stratum === st && c.arm === a)?.[k] || 0;
  if (!trial.counts.some((c) => c.arm != null))
    return (
      <section className="thx-card">
        <strong>Participants randomised</strong>
        <p className="thx-small">{trial.randomised} randomised so far. Totals only: this trial is blinded.</p>
        <table className="sp-table">
          <tbody>
            {trial.counts.map((c) => (
              <tr key={c.stratum}>
                <td>{c.stratum_label}</td>
                <td>{c.used}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  return (
    <section className="thx-card">
      <strong>{trial.role === "statistician" ? "Planned and used allocations" : "Participants randomised"}</strong>
      <p className="thx-small">
        {trial.randomised} randomised so far.{" "}
        {trial.role === "statistician" ? "Each cell shows the planned list (whole blocks) and how many have been used." : trial.counts.some((c) => c.arm != null) ? "By arm, for monitoring." : "Totals only: this trial is blinded."}
      </p>
      <div className="sp-tablewrap">
        <table className="sp-table">
          <thead>
            <tr>
              <th>Stratum</th>
              {arms.map((a) => (
                <th key={a.name}>{a.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {strata.map(([st, label]) => (
              <tr key={st}>
                <td>{label}</td>
                {arms.map((a, i) => (
                  <td key={i}>{trial.role === "statistician" ? `${get(st, i, "used")} of ${get(st, i, "n")}` : get(st, i, "used")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Audit({ mode, trial }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    msiriApi.audit(mode, trial.id).then(setD).catch(() => setD({ entries: [], check: { ok: false } }));
  }, [trial.id, trial.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <section className="thx-card">Loading…</section>;
  return (
    <section className="thx-card">
      <div className="thx-top">
        <strong>Audit trail</strong>
        <span className={"thx-pill " + (d.check.ok ? "confirmed" : "returned")}>{d.check.ok ? `Chain intact · ${d.check.entries} entries` : "Chain broken: contact the platform admin"}</span>
      </div>
      <p className="thx-small">Every action is recorded and linked to the one before by a SHA-256 hash, so any later change to the record would show.</p>
      <ul className="thx-history">
        {d.entries.map((e) => (
          <li key={e.id}>
            <div className="ms-audit">
              <b>{e.action}</b>
              <span>
                {day(e.at)} · {e.actor_name}
              </span>
              <em className="mono">#{e.id} · {e.hash.slice(0, 12)}…</em>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WriteUp({ trial }) {
  const [tense, setTense] = useState("future");
  const [copied, setCopied] = useState(false);
  const s = trial.settings;
  const w = (f, p) => (tense === "past" ? p : f);
  const ratio = s.arms.map((a) => a.ratio).join(":");
  const arms = s.arms.map((a) => a.name.toLowerCase()).join(" or ");
  const method =
    s.method === "simple"
      ? "simple randomisation"
      : s.method === "block"
        ? `permuted block randomisation with randomly varying block sizes of ${s.blockSizes.join(", ")}`
        : s.method === "stratified"
          ? `stratified permuted block randomisation with randomly varying block sizes of ${s.blockSizes.join(", ")}, stratified by ${s.strata.map((f) => f.name.toLowerCase()).join(" and ")}`
          : s.method === "minimisation"
            ? `minimisation (Pocock and Simon) on ${s.strata.map((f) => f.name.toLowerCase()).join(", ")}, with a random element: the arm that minimises imbalance ${w("will be", "was")} assigned with probability ${s.probability}`
            : `cluster randomisation of ${(s.clusters || []).length} ${"[clinics/schools]"}${(s.clusters || []).some((c) => c.group) ? ", balanced within cluster groups (" + [...new Set(s.clusters.map((c) => c.group).filter(Boolean))].join(", ") + ")" : ""}; all clusters ${w("will be", "were")} allocated at the same time, before participant recruitment`;
  const conceal =
    s.concealment === "envelopes"
      ? `Allocation ${w("will be", "was")} concealed using sequentially numbered, opaque, sealed envelopes prepared by [an independent person not involved in recruitment], opened only after the participant's details ${w("have been", "had been")} written on the envelope.`
      : `Allocation ${w("will be", "was")} concealed by central web-based randomisation (Msiri version 1.0): the recruiter ${w("enters", "entered")} each participant after confirming eligibility and consent, and only then ${w("is", "was")} the allocation revealed; recruiters ${w("have", "had")} no access to the sequence.${s.concealment === "both" ? ` At sites without internet access, sequentially numbered, opaque, sealed envelopes prepared from the same sequence by [an independent person] ${w("will be", "were")} used.` : ""}`;
  const paras = [
    ["8a. Sequence generation", `The random allocation sequence ${w("will be", "was")} generated by [name/role, e.g. the trial statistician, who ${w("is", "was")} not involved in recruitment] using Msiri version 1.0 (Varsitor), a cryptographically secure random number generator (HMAC-SHA256) with a recorded seed, so that the sequence can be reproduced and verified.`],
    ["8b. Type of randomisation", `${s.method === "cluster" ? "Clusters" : "Participants"} ${w("will be", "were")} randomly allocated in a ${ratio} ratio to ${arms} using ${method}.${["block", "stratified"].includes(s.method) ? " Varying the block size prevents recruiters from predicting the next allocation." : ""}${s.method === "minimisation" ? ` Minimisation ${w("is", "was")} chosen to achieve balance on several prognostic factors in a small sample; the random element prevents prediction of the next allocation.` : ""}${s.method === "cluster" ? ` The design effect from clustering ${w("is", "was")} accounted for in the sample size calculation [ICC = x].` : ""}`],
    ["9. Allocation concealment", conceal + (s.blinded ? ` Allocations ${w("will be", "were")} identified only by kit codes, and the code list ${w("will be", "was")} held by [the trial pharmacist / statistician].` : "")],
    ["10. Implementation", `[Name/role] ${w("will generate", "generated")} the allocation sequence, [name/role] ${w("will enrol", "enrolled")} participants, and [name/role] ${w("will assign", "assigned")} participants to interventions.`],
  ];
  const all = paras.map(([, t]) => t).join(" ");
  return (
    <section className="thx-card">
      <div className="thx-top">
        <strong>How to write it (CONSORT items 8-10)</strong>
        <div className="sp-chips">
          <button type="button" className={"sp-chip" + (tense === "future" ? " on" : "")} onClick={() => setTense("future")}>
            Protocol / proposal
          </button>
          <button type="button" className={"sp-chip" + (tense === "past" ? " on" : "")} onClick={() => setTense("past")}>
            Manuscript
          </button>
        </div>
      </div>
      {paras.map(([h, t]) => (
        <div key={h}>
          <div className="sp-h">{h}</div>
          <p className="sp-para">{t}</p>
        </div>
      ))}
      <div className="sp-h">Reference</div>
      <p className="sp-para">Msiri version 1.0 [software]. Varsitor; 2026.</p>
      <div className="thx-actions">
        <button className="btn tiny" onClick={() => navigator.clipboard?.writeText(all).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
          {copied ? "Copied" : "Copy all"}
        </button>
        <span className="thx-small">Replace the [brackets] with your own details.</span>
      </div>
    </section>
  );
}

function Randomise({ mode, trial, onDone }) {
  const S = trial.settings;
  const blank = { participant: "", levels: {}, eligible: false, consent: false, envelopeNo: "", useEnvelope: false };
  const [f, setF] = useState(blank);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (trial.status !== "locked") return <section className="thx-card"><p className="thx-note soft">The trial statistician must generate and lock the sequence before anyone can be randomised.</p></section>;
  const strata = S.method === "stratified" || S.method === "minimisation" ? S.strata : [];
  const isCluster = S.method === "cluster";
  const siteName = strata.find((x) => /^(site|centre|center|clinic|hospital)s?$/i.test(x.name))?.name;
  const ok = f.participant.trim() && f.eligible && f.consent && strata.every((x) => f.levels[x.name]) && (!isCluster || f.cluster) && (!f.useEnvelope || f.envelopeNo.trim());
  const go = async () => {
    if (!window.confirm(`Randomise ${f.participant.trim()}? This can't be undone or repeated.`)) return;
    setErr("");
    setBusy(true);
    try {
      setRes(await msiriApi.randomise(mode, trial.id, { participant: f.participant.trim(), levels: f.levels, cluster: f.cluster, eligible: f.eligible, consent: f.consent, envelopeNo: f.useEnvelope ? f.envelopeNo.trim() : null }));
      setF(blank);
      onDone();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {res && (
        <section className="thx-card sp-rec msiri-result" aria-live="polite">
          <span className="sp-kick">
            {res.envelope ? `Envelope ${res.envelope} recorded` : "Allocated"} · {day(res.at)} · by {res.by}
          </span>
          <div className="msiri-alloc">{res.kit ? `Kit ${res.kit}` : res.arm}</div>
          <p className="thx-small">
            {res.participant} · {res.stratum}. This allocation can't be changed. It's recorded in the audit trail.
          </p>
          {res.warning && <p className="thx-err">{res.warning}</p>}
          <div className="thx-actions">
            <button className="btn" onClick={() => setRes(null)}>
              Randomise the next participant
            </button>
          </div>
        </section>
      )}
      {!res && (
        <section className="thx-card">
          <strong>{isCluster ? "Register a participant in a cluster" : "Randomise a participant"}</strong>
          <div className="thx-row">
            <label className="thx-f">
              <span>Participant ID</span>
              <input value={f.participant} onChange={(e) => setF({ ...f, participant: e.target.value })} placeholder="ENU-042" />
            </label>
            {isCluster && (
              <label className="thx-f">
                <span>Cluster</span>
                <select value={f.cluster || ""} onChange={(e) => setF({ ...f, cluster: e.target.value })}>
                  <option value="">Choose…</option>
                  {S.clusters
                    .filter((c) => !(trial.role === "recruiter" && trial.sites?.length && !trial.sites.includes(c.name)))
                    .map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {strata.map((x) => (
              <label key={x.name} className="thx-f">
                <span>{x.name}</span>
                <select value={f.levels[x.name] || ""} onChange={(e) => setF({ ...f, levels: { ...f.levels, [x.name]: e.target.value } })}>
                  <option value="">Choose…</option>
                  {x.levels
                    .filter((l) => !(x.name === siteName && trial.role === "recruiter" && trial.sites?.length && !trial.sites.includes(l)))
                    .map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                </select>
              </label>
            ))}
          </div>
          <label className="thx-tick">
            <input type="checkbox" checked={f.eligible} onChange={(e) => setF({ ...f, eligible: e.target.checked })} />
            <span>The participant meets all the eligibility criteria</span>
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
            <span>Written informed consent has been signed</span>
          </label>
          {S.concealment !== "central" && (
            <>
              <label className="thx-tick">
                <input type="checkbox" checked={f.useEnvelope} onChange={(e) => setF({ ...f, useEnvelope: e.target.checked })} />
                <span>Record a sealed envelope already opened at an offline site</span>
              </label>
              {f.useEnvelope && (
                <label className="thx-f" style={{ maxWidth: 220 }}>
                  <span>Envelope number</span>
                  <input value={f.envelopeNo} onChange={(e) => setF({ ...f, envelopeNo: e.target.value })} placeholder="S01-007" />
                </label>
              )}
            </>
          )}
          {err && <p className="thx-err">{err}</p>}
          <div className="thx-actions bottom">
            <button className="btn primary" disabled={!ok || busy} onClick={go}>
              {busy ? "Randomising…" : f.useEnvelope ? "Record envelope" : isCluster ? "Register" : "Randomise"}
            </button>
            <span className="thx-small">The allocation appears only after you randomise. It can't be changed afterwards.</span>
          </div>
        </section>
      )}
    </>
  );
}

function Participants({ mode, trial }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState({});
  const load = () => msiriApi.participants(mode, trial.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [trial.id, trial.randomised]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <section className="thx-card">{err || "Loading…"}</section>;
  const S = trial.settings;
  const canUnblind = S.blinded && ["pi", "statistician"].includes(trial.role);
  const showArm = d.participants.some((p) => p.arm) || (!S.blinded && trial.role !== "assessor");
  return (
    <section className="thx-card">
      <strong>Participants ({d.participants.length})</strong>
      {trial.role === "assessor" && <p className="thx-small">You're a blinded outcome assessor: allocations are never shown to you.</p>}
      {err && <p className="thx-err">{err}</p>}
      <div className="sp-tablewrap">
        <table className="sp-table">
          <thead>
            <tr>
              <th>Participant</th>
              <th>Stratum</th>
              <th>Randomised</th>
              {S.blinded && trial.role !== "assessor" && <th>Kit</th>}
              {showArm && <th>Arm</th>}
              {canUnblind && <th>Emergency</th>}
            </tr>
          </thead>
          <tbody>
            {d.participants.map((p) => (
              <tr key={p.participant}>
                <td>{p.participant}</td>
                <td>{p.stratum}</td>
                <td>
                  {day(p.at)} · {p.by}
                  {p.via === "envelope" ? ` · envelope ${p.envelope}` : ""}
                </td>
                {S.blinded && trial.role !== "assessor" && <td>{p.kit}</td>}
                {showArm && <td>{shown[p.participant] || p.arm || ""}</td>}
                {canUnblind && (
                  <td>
                    {p.unblinded || shown[p.participant] ? (
                      <span className="thx-small">Unblinded{p.unblinded ? ` ${day(p.unblinded.at)}` : ""}</span>
                    ) : (
                      <button
                        className="btn tiny"
                        onClick={async () => {
                          const reason = window.prompt(`Emergency unblinding of ${p.participant}. Give the clinical reason (recorded in the audit trail):`);
                          if (!reason) return;
                          try {
                            const r = await msiriApi.unblind(mode, trial.id, p.participant, reason);
                            setShown((x) => ({ ...x, [p.participant]: r.arm }));
                            alert(`${p.participant} is in: ${r.arm}`);
                          } catch (e) {
                            setErr(e.message);
                          }
                        }}
                      >
                        Unblind…
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!d.participants.length && <p className="thx-small">Nobody has been randomised yet.</p>}
    </section>
  );
}

function Team({ mode, trial }) {
  const [d, setD] = useState(null);
  const [inv, setInv] = useState({ role: "recruiter", sites: [], note: "" });
  const [err, setErr] = useState("");
  const [made, setMade] = useState(null);
  const load = () => msiriApi.team(mode, trial.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [trial.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <section className="thx-card">{err || "Loading…"}</section>;
  const site = trial.settings.method === "cluster" ? { name: "Cluster", levels: (trial.settings.clusters || []).map((c) => c.name) } : (trial.settings.strata || []).find((x) => /^(site|centre|center|clinic|hospital)s?$/i.test(x.name));
  const mine = (trial.role || "statistician") === "statistician";
  return (
    <>
      {mine && (
        <section className="thx-card">
          <strong>Invite someone</strong>
          <p className="thx-small">Each invitation is a one-person code. They sign in to Varsitor, open Tools › Msiri and enter it under "Join a trial".</p>
          <div className="thx-row">
            <label className="thx-f">
              <span>Role</span>
              <select value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}>
                {Object.entries(d.roles)
                  .filter(([k]) => k !== "statistician")
                  .map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
              </select>
            </label>
            <label className="thx-f" style={{ flex: 2 }}>
              <span>Name or note</span>
              <input value={inv.note} onChange={(e) => setInv({ ...inv, note: e.target.value })} placeholder="Nurse Adaeze, Enugu" />
            </label>
          </div>
          {inv.role === "recruiter" && site && (
            <div className="sp-q">
              <div className="thx-small">Sites this recruiter may randomise at (none ticked = all)</div>
              <div className="sp-chips">
                {site.levels.map((l) => (
                  <button key={l} type="button" className={"sp-chip" + (inv.sites.includes(l) ? " on" : "")} onClick={() => setInv({ ...inv, sites: inv.sites.includes(l) ? inv.sites.filter((x) => x !== l) : [...inv.sites, l] })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="thx-small">{ROLE_HELP[inv.role]}</p>
          {err && <p className="thx-err">{err}</p>}
          <div className="thx-actions">
            <button
              className="btn primary"
              onClick={async () => {
                try {
                  const r = await msiriApi.invite(mode, trial.id, inv.role, inv.sites, inv.note);
                  setMade(r.code);
                  setInv({ role: inv.role, sites: [], note: "" });
                  load();
                } catch (e) {
                  setErr(e.message);
                }
              }}
            >
              Create invitation code
            </button>
            {made && (
              <span className="msiri-code">
                {made}{" "}
                <button className="btn tiny" onClick={() => navigator.clipboard?.writeText(made)}>
                  Copy
                </button>
              </span>
            )}
          </div>
        </section>
      )}
      <section className="thx-card">
        <strong>Team</strong>
        <ul className="thx-history">
          <li>
            <div className="ms-audit">
              <b>Trial statistician</b>
              <span>Created the trial; sets up and holds the sequence.</span>
            </div>
          </li>
          {d.team.map((m) => (
            <li key={m.id}>
              <div className="ms-audit">
                <b>
                  {d.roles[m.role]}
                  {m.sites?.length ? ` · ${m.sites.join(", ")}` : ""}
                </b>
                <span>
                  {m.revoked_at ? `Access removed ${day(m.revoked_at)}` : m.joined_at ? `${m.member_name}, joined ${day(m.joined_at)}` : `Not joined yet${m.invite_code ? ` · code ${m.invite_code}` : ""}`}
                  {m.note ? ` · ${m.note}` : ""}
                </span>
                {mine && !m.revoked_at && (
                  <em>
                    <button
                      className="linkish"
                      onClick={async () => {
                        if (window.confirm("Remove this person's access to the trial?")) {
                          await msiriApi.revoke(mode, trial.id, m.id);
                          load();
                        }
                      }}
                    >
                      Remove access
                    </button>
                  </em>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
const ROLE_HELP = {
  pi: "Principal investigator: randomises, sees the team and audit trail, and can unblind a participant in an emergency (reason required). Stays blinded otherwise.",
  recruiter: "Recruiter: randomises participants (only at the sites ticked) and sees kit codes, or the arm in open-label trials. Never sees the list.",
  pharmacist: "Pharmacist: downloads the kit list (kit code to arm) to label packs and dispense. Doesn't randomise.",
  assessor: "Outcome assessor: sees the participant list but never the allocation, so outcome assessment stays blinded.",
  monitor: "Monitor / DSMB: sees numbers by arm and the audit trail for safety monitoring. Doesn't randomise.",
};

function Kits({ mode, trial, run, busy }) {
  if (!trial.settings.blinded) return <section className="thx-card"><p className="thx-note soft">This trial is open-label, so there are no kit codes.</p></section>;
  if (trial.status !== "locked") return <section className="thx-card"><p className="thx-note soft">The kit list appears once the sequence is locked.</p></section>;
  return (
    <section className="thx-card">
      <strong>Kit list</strong>
      <p className="thx-small">
        Which arm each kit code belongs to, for labelling identical packs and dispensing. Keep it away from recruiters and assessors. Every download is recorded in the audit
        trail.
      </p>
      <div className="thx-actions">
        <button className="btn primary" disabled={!!busy} onClick={() => run("kits", () => msiriApi.kits(mode, trial.id))}>
          Download kit list (confidential CSV)
        </button>
      </div>
    </section>
  );
}
