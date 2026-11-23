// Journal finder (2026-11-23), inside the manuscript checker: journals that publish on a topic, filtered by indexing,
// impact factor, acceptance rate, publishing model and fee. "Use this journal" continues with its guidelines.
import { useMemo, useState } from "react";
import { manuscriptApi } from "../lib/manuscriptApi.js";

const IDX = [
  ["scopus", "Scopus"],
  ["pubmed", "PubMed"],
  ["wos", "Web of Science"],
  ["doaj", "DOAJ"],
  ["dhet", "DHET"],
  ["ajol", "AJOL"],
];
const SORTS = { topic: "Topic match", cited: "Citations per paper", fee: "Lowest fee" };
const verify = (k, j) => {
  const i = j.issns[0] || j.issn || "";
  const n = encodeURIComponent(j.name);
  return {
    scopus: `https://www.scopus.com/sources.uri`,
    pubmed: `https://www.ncbi.nlm.nih.gov/nlmcatalog/?term=${i}`,
    wos: `https://mjl.clarivate.com/search-results?issn=${i}`,
    doaj: `https://doaj.org/search/journals?source=${encodeURIComponent(JSON.stringify({ query: { query_string: { query: i, default_operator: "AND" } } }))}`,
    dhet: null,
    ajol: `https://www.ajol.info/index.php/index/search/search?query=${n}`,
    scholar: `https://scholar.google.com/scholar?q=source:%22${n}%22`,
  }[k];
};
const fee = (j) => (j.apcStated ? { amount: j.apcStated.amount, currency: j.apcStated.currency || "" } : j.apcUsd != null ? { amount: j.apcUsd, currency: "USD" } : null);
const feeUsd = (j) => (j.apcStated?.currency === "USD" ? j.apcStated.amount : j.apcUsd);

export default function JournalFinder({ mode, onPick, busy }) {
  const [topic, setTopic] = useState("");
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [idx, setIdx] = useState(new Set());
  const [ifMin, setIfMin] = useState("");
  const [ifMax, setIfMax] = useState("");
  const [accMin, setAccMin] = useState("");
  const [unknownOk, setUnknownOk] = useState(true);
  const [model, setModel] = useState("any");
  const [feeMax, setFeeMax] = useState("");
  const [sort, setSort] = useState("topic");
  const [checking, setChecking] = useState("");

  const shown = useMemo(() => {
    if (!list) return null;
    const keep = [], maybe = [];
    for (const j of list) {
      if (model === "oa" && !j.isOa) continue;
      if (model === "sub" && j.isOa) continue;
      if (model === "free" && !(j.isOa && feeUsd(j) === 0)) continue;
      if (feeMax !== "" && feeUsd(j) != null && feeUsd(j) > Number(feeMax)) continue;
      const iv = j.impactFactor?.value;
      if ((ifMin !== "" || ifMax !== "") && iv == null && !unknownOk) continue;
      if (iv != null && ((ifMin !== "" && iv < Number(ifMin)) || (ifMax !== "" && iv > Number(ifMax)))) continue;
      if (accMin !== "" && j.acceptanceRate == null && !unknownOk) continue;
      if (accMin !== "" && j.acceptanceRate != null && j.acceptanceRate < Number(accMin)) continue;
      if (idx.size) {
        const st = [...idx].map((k) => j.index[k].status);
        if (st.includes("yes")) keep.push(j);
        else if (st.includes("unknown")) maybe.push(j);
        continue;
      }
      keep.push(j);
    }
    const by = { topic: (a, b) => b.onTopic - a.onTopic, cited: (a, b) => (b.citedness ?? -1) - (a.citedness ?? -1), fee: (a, b) => (feeUsd(a) ?? 1e9) - (feeUsd(b) ?? 1e9) }[sort];
    return { keep: keep.sort(by), maybe: maybe.sort(by) };
  }, [list, idx, ifMin, ifMax, accMin, unknownOk, model, feeMax, sort]);

  const search = async (e) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      setList((await manuscriptApi.find(mode, topic)).journals);
    } catch (x) {
      setErr(x.message);
    } finally {
      setLoading(false);
    }
  };
  const check = async (j) => {
    setChecking(j.openalexId);
    setErr("");
    try {
      const n = await manuscriptApi.checkIndexing(mode, j);
      setList((l) => l.map((x) => (x.openalexId === j.openalexId ? n : x)));
    } catch (x) {
      setErr(x.message);
    } finally {
      setChecking("");
    }
  };

  const Row = (j) => (
    <li key={j.openalexId} className="jf-row">
      <div className="jf-main">
        <div className="jf-name">{j.name}</div>
        <div className="thx-small">
          {[j.publisher, j.issn && `ISSN ${j.issn}`, `${j.onTopic} articles on this topic in 5 years`].filter(Boolean).join(" · ")}
        </div>
        <div className="jf-badges">
          {IDX.map(([k, label]) => {
            const x = j.index[k];
            const url = verify(k, j);
            const t = x.status === "yes" ? "✓" : x.status === "no" ? "✕" : "?";
            const tip = x.status === "unknown" ? `${label}: not known yet` : `${label}: ${x.status}${x.detail ? ` (${x.detail})` : ""}${x.how === "search" ? " - from a web search, verify" : ""}`;
            return url ? (
              <a key={k} className={"jf-b " + x.status} href={x.url || url} target="_blank" rel="noreferrer" title={tip + " - open to verify"}>
                {t} {label}
              </a>
            ) : (
              <span key={k} className={"jf-b " + x.status} title={tip}>
                {t} {label}
              </span>
            );
          })}
          <a className="jf-b soft" href={verify("scholar", j)} target="_blank" rel="noreferrer" title="Google Scholar indexes almost every journal with articles online - open to verify">
            Google Scholar: likely
          </a>
        </div>
        <div className="jf-facts">
          <span>{j.isOa ? (feeUsd(j) === 0 ? "Open access, no fee" : "Open access") : "Subscription / hybrid"}</span>
          {fee(j) && fee(j).amount > 0 && <span>Fee {fee(j).currency} {Number(fee(j).amount).toLocaleString("en")}</span>}
          <span>
            {j.impactFactor ? <b>Impact factor {j.impactFactor.value}{j.impactFactor.year ? ` (${j.impactFactor.year})` : ""}</b> : j.impactFactorOther ? <em className="jf-warn">"{j.impactFactorOther}" is not a Clarivate impact factor</em> : "Impact factor: not known yet"}
          </span>
          {j.acceptanceRate != null && <span>Acceptance {j.acceptanceRate}%</span>}
          {j.citedness != null && <span title="OpenAlex: citations in a year to the journal's articles of the 2 years before. This is not the official impact factor.">{j.citedness} citations per paper (OpenAlex)</span>}
        </div>
      </div>
      <div className="jf-act">
        <button className="btn primary" disabled={!!busy} onClick={() => onPick(j)}>
          Use this journal
        </button>
        {!j.checked && ["wos", "scopus", "ajol"].some((k) => j.index[k].status === "unknown") && (
          <button className="btn" disabled={!!checking} onClick={() => check(j)} title="One web search for Web of Science, Scopus and AJOL. The answer is saved for everyone.">
            {checking === j.openalexId ? "Checking…" : "Check WoS / Scopus / AJOL"}
          </button>
        )}
      </div>
    </li>
  );

  return (
    <div className="jf">
      <form className="thx-actions" onSubmit={search}>
        <input className="ms-q" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Your topic or title, e.g. hypertension physical activity Nigeria" aria-label="Topic" />
        <button className="btn primary" disabled={topic.trim().length < 3 || loading}>
          {loading ? "Finding journals…" : "Find journals"}
        </button>
      </form>
      {err && <p className="thx-err">{err}</p>}
      {list && (
        <>
          <div className="jf-filters">
            <div className="jf-fg">
              <span>Indexed in (any of)</span>
              <div>
                {IDX.map(([k, label]) => (
                  <label key={k} className="thx-tick">
                    <input type="checkbox" checked={idx.has(k)} onChange={(e) => setIdx((s) => { const n = new Set(s); e.target.checked ? n.add(k) : n.delete(k); return n; })} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="thx-f">
              <span>Impact factor from</span>
              <input type="number" min={0} step="0.1" value={ifMin} onChange={(e) => setIfMin(e.target.value)} placeholder="any" />
            </label>
            <label className="thx-f">
              <span>to</span>
              <input type="number" min={0} step="0.1" value={ifMax} onChange={(e) => setIfMax(e.target.value)} placeholder="any" />
            </label>
            <label className="thx-f">
              <span>Acceptance rate at least (%)</span>
              <input type="number" min={0} max={100} value={accMin} onChange={(e) => setAccMin(e.target.value)} placeholder="any" />
            </label>
            <label className="thx-f">
              <span>Publishing model</span>
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                <option value="any">Any</option>
                <option value="oa">Open access</option>
                <option value="free">Open access, no fee</option>
                <option value="sub">Subscription / hybrid</option>
              </select>
            </label>
            <label className="thx-f">
              <span>Fee at most (US$)</span>
              <input type="number" min={0} step={100} value={feeMax} onChange={(e) => setFeeMax(e.target.value)} placeholder="any" />
            </label>
            <label className="thx-f">
              <span>Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.entries(SORTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {(ifMin !== "" || ifMax !== "" || accMin !== "") && (
              <label className="thx-tick">
                <input type="checkbox" checked={unknownOk} onChange={(e) => setUnknownOk(e.target.checked)} />
                <span>Also show journals whose impact factor or acceptance rate isn't known yet</span>
              </label>
            )}
          </div>
          <p className="thx-small">
            Impact factors and acceptance rates come from each journal's own page, so they show once someone has used that journal here. Only Clarivate impact
            factors are shown. ✓ yes · ✕ no · ? not known yet; click a badge to verify it.
          </p>
          <ul className="jf-list">{shown.keep.map(Row)}</ul>
          {!shown.keep.length && <p className="thx-small">No journal matches all the filters. Loosen one of them.</p>}
          {shown.maybe.length > 0 && (
            <>
              <strong className="jf-sub">Not yet confirmed for the indexes you chose ({shown.maybe.length})</strong>
              <ul className="jf-list">{shown.maybe.map(Row)}</ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
