// Jesse (2026-11-24): duplicates on the Import tab. How many were removed (and how), and possible duplicates the
// automatic check (same DOI, or same title + year) can't catch, for the lead to confirm one pair at a time.
import { useEffect, useState } from "react";
import { reviewApi } from "../lib/reviewApi.js";
import "./ReviewDups.css";

const n = (x) => Number(x || 0).toLocaleString();
const short = (a) => {
  const l = String(a || "").split(/;\s*/).filter(Boolean);
  return l.length ? l.slice(0, 3).join(", ") + (l.length > 3 ? " et al." : "") : "(no authors)";
};

export function DuplicatesPanel({ mode, p, changed }) {
  const [sum, setSum] = useState(null);
  const [found, setFound] = useState(null);
  const [keep, setKeep] = useState({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const loadSum = () => reviewApi.dupSummary(mode, p.id).then(setSum).catch((e) => setErr(e.message));
  useEffect(() => {
    loadSum();
  }, [changed]); // eslint-disable-line react-hooks/exhaustive-deps

  const find = async () => {
    setErr("");
    setMsg("");
    setBusy("find");
    try {
      const r = await reviewApi.dupPossible(mode, p.id);
      setFound(r);
      setKeep(Object.fromEntries(r.pairs.map((x) => [`${x.a.id}-${x.b.id}`, x.keep])));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const drop = (gone) => setFound((f) => ({ ...f, total: f.total - 1, pairs: f.pairs.filter((x) => !gone(x)) }));
  const merge = async (x) => {
    const k = keep[`${x.a.id}-${x.b.id}`];
    const d = k === x.a.id ? x.b.id : x.a.id;
    setErr("");
    setBusy(`${x.a.id}-${x.b.id}`);
    try {
      await reviewApi.dupMerge(mode, p.id, k, d);
      drop((y) => y.a.id === d || y.b.id === d);
      setMsg(`Record ${d} set aside as a duplicate of record ${k}.`);
      loadSum();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const separate = async (x) => {
    setErr("");
    setBusy(`${x.a.id}-${x.b.id}`);
    try {
      await reviewApi.dupSeparate(mode, p.id, x.a.id, x.b.id);
      drop((y) => y === x);
      setMsg(`Records ${x.a.id} and ${x.b.id} kept as separate studies.`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };

  const Rec = ({ r, pair }) => {
    const id = `${pair.a.id}-${pair.b.id}`;
    return (
      <label className={"dp-rec" + (keep[id] === r.id ? " keep" : "")}>
        <span className="dp-pick">
          <input type="radio" name={id} checked={keep[id] === r.id} onChange={() => setKeep({ ...keep, [id]: r.id })} /> Keep this one
        </span>
        <b>{r.title || "(no title)"}</b>
        <span className="thx-small">{[short(r.authors), r.year, r.journal].filter(Boolean).join(" · ")}</span>
        <span className="thx-small">
          {r.doi ? `DOI ${r.doi}` : "No DOI"} · from {r.source || "?"} · record {r.id}
        </span>
        <span className={"rv-tag" + (r.screened ? " wait" : "")}>{r.stage}</span>
      </label>
    );
  };

  return (
    <section className="thx-card">
      <strong>Duplicates</strong>
      {sum && (
        <div className="dp-sum">
          <p>
            <b>{n(sum.total)}</b> duplicate{sum.total === 1 ? "" : "s"} removed from <b>{n(sum.identified)}</b> records identified, leaving <b>{n(sum.unique)}</b> to screen. This is the number in the PRISMA flow diagram (“Duplicate records removed”).
          </p>
          <ul className="thx-small">
            <li>
              {n(sum.automatic)} found automatically at import (same DOI, or same title and year): {n(sum.acrossSources)} across databases, {n(sum.withinFile)} within the same file
            </li>
            <li>{n(sum.byTeam)} marked by the review team</li>
            {sum.putBack > 0 && <li>{n(sum.putBack)} put back as separate studies after checking</li>}
          </ul>
          <p className="thx-small">The list of removed records, each with the record it duplicates, is in Records › Duplicates removed (and can be exported).</p>
        </div>
      )}
      <div className="thx-actions">
        <button className="btn" disabled={!!busy} onClick={find}>
          {busy === "find" ? "Checking…" : found ? "Check again" : "Find possible duplicates"}
        </button>
        <span className="thx-small">Catches what the automatic check misses: typos, a subtitle in one database only, a title cut short, a preprint and its published version, or a wrong DOI. Nothing is merged until you confirm.</span>
      </div>
      {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
      {err && <p className="thx-err">{err}</p>}
      {found &&
        (!found.pairs.length ? (
          <p className="thx-small">
            No possible duplicates among the {n(found.checked)} records{found.separate ? ` (${n(found.separate)} pair${found.separate === 1 ? "" : "s"} already marked as separate studies)` : ""}.
          </p>
        ) : (
          <>
            <p className="thx-small">
              {n(found.total)} pair{found.total === 1 ? "" : "s"} to check{found.total > found.pairs.length ? ` (the first ${n(found.pairs.length)} shown; check again after these)` : ""}. Choose the record to keep: by default, the one further on in screening, then the one with a DOI.
            </p>
            {found.pairs.map((x) => {
              const id = `${x.a.id}-${x.b.id}`;
              return (
                <div className="dp-pair" key={id}>
                  <div className="dp-head">
                    <span className={"rv-tag " + (x.level === "very likely" ? "exc" : "wait")}>{x.level}</span>
                    {x.reasons.map((r) => (
                      <span className="thx-small dp-why" key={r}>
                        {r}
                      </span>
                    ))}
                  </div>
                  <div className="dp-two">
                    <Rec r={x.a} pair={x} />
                    <Rec r={x.b} pair={x} />
                  </div>
                  {x.blocked ? (
                    <p className="thx-small">Both records already have screening votes, so neither can be set aside here. If they are the same report, exclude one at screening with the reason “duplicate”.</p>
                  ) : null}
                  <div className="thx-actions">
                    <button className="btn primary small" disabled={!!busy || x.blocked} onClick={() => merge(x)}>
                      Same report: set the other aside
                    </button>
                    <button className="btn small" disabled={!!busy} onClick={() => separate(x)}>
                      Not duplicates
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        ))}
    </section>
  );
}
