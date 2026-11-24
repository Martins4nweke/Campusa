// Public page (2026-11-24): Jesse's statistical validation. The benchmarks run live on the server each time the page
// loads (cached a few minutes), comparing Jesse with metafor, the reference R package for meta-analysis. Citable:
// authors link to it from their methods section.
import { useEffect, useState } from "react";
import "./JesseValidation.css";

const BASE = import.meta.env.VITE_API_URL || "/api";
const STATUS = { same: ["✓", "Identical at metafor's printed precision"], near: ["≈", "Within metafor's convergence tolerance (last digit)"], differs: ["✕", "Differs"] };
const METHODS = [
  ["Between-study variance", "REML, DerSimonian-Laird, Paule-Mandel", "Viechtbauer 2005; DerSimonian & Laird 1986; Paule & Mandel 1982"],
  ["Confidence interval", "Wald (z), or Hartung-Knapp with the modification that it is never narrower than the standard interval", "Hartung & Knapp 2001; Knapp & Hartung 2003; Röver et al. 2015"],
  ["Prediction interval", "t distribution with k − 2 df", "Higgins, Thompson & Spiegelhalter 2009"],
  ["Several comparisons per study", "Three-level REML model (comparisons within studies); I² by level", "Cheung 2014"],
  ["Meta-regression", "Mixed-effects (REML), two- and three-level", "Thompson & Higgins 2002"],
  ["Small-study effects", "Egger's regression test; multilevel version with SE as a moderator", "Egger et al. 1997; Rodgers & Pustejovsky 2021"],
  ["Crossover trials", "Paired MD and SMD with the within-participant correlation (reported, or imputed and varied)", "Cochrane Handbook 23.2.7"],
  ["Missing statistics", "SD from SE, CI, t and p; mean and SD from medians", "Cochrane Handbook 6.5.2; Wan et al. 2014; Luo et al. 2018"],
];
const HISTORY = [
  ["1.1", "24 November 2026", "Crossover (paired) effects; three-level models; per-comparison moderators; assumed-correlation sensitivity; R (metafor) script export for every analysis; this validation page."],
  ["1.0", "November 2026", "First release: random-effects and fixed-effect pooling, subgroups, meta-regression, leave-one-out, funnel plots and Egger's test, harmonisation, GRADE."],
];

export default function JesseValidation() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    document.title = "Jesse: statistical validation · Varsitor";
    fetch(`${BASE}/public/jesse/validation`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("The validation could not be run just now."))))
      .then(setD)
      .catch((e) => setErr(e.message));
  }, []);
  const url = `${window.location.origin}/jesse/validation`;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const version = d?.version || "1.1";
  return (
    <main className="jv">
      <header className="jv-head">
        <div className="jv-kicker">Varsitor · Jesse, a review workspace</div>
        <h1>Statistical validation</h1>
        <p className="jv-lead">
          Jesse's meta-analysis engine is compared with <a href="https://www.metafor-project.org/" target="_blank" rel="noreferrer">metafor</a>, the reference R package for meta-analysis (Viechtbauer 2010). The comparisons below are not stored results: they run live on Jesse's current engine each time this page loads.
        </p>
        {d && (
          <div className={"jv-summary" + (d.differs ? " bad" : "")}>
            <b>
              {d.same} of {d.total}
            </b>{" "}
            values identical to metafor{d.near ? `, ${d.near} within metafor's convergence tolerance` : ""}
            {d.differs ? `, ${d.differs} different` : ""}.{" "}
            <span>
              Jesse {d.version} · run {new Date(d.ranAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
        )}
        {err && <p className="jv-err">{err}</p>}
      </header>

      <section className="jv-card">
        <h2>How to cite</h2>
        <p className="jv-cite">
          Jesse (version {version}) [computer software]. Varsitor; 2026. Statistical validation available from {url} (accessed {today}).
        </p>
        <p>A sentence for the methods section:</p>
        <p className="jv-cite">
          Analyses were conducted in Jesse {version} (Varsitor), whose results agree with the metafor package for R (Viechtbauer 2010; validation at {url}); an R script reproducing each analysis with metafor is provided in the supplementary material.
        </p>
        <p className="jv-small">Every analysis in Jesse can be exported as an R script (Analysis tab › R code), so reviewers and readers can rerun it in R.</p>
      </section>

      {d?.benchmarks.map((b) => (
        <section key={b.key} className="jv-card">
          <h2>{b.title}</h2>
          <p className="jv-small">
            <b>Data:</b> {b.data}
            <br />
            <b>metafor:</b> <code>{b.metafor}</code>
          </p>
          <table className="jv-table">
            <thead>
              <tr>
                <th>Quantity</th>
                <th>metafor</th>
                <th>Jesse (unrounded)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r) => (
                <tr key={r.name} className={r.status}>
                  <td>{r.name}</td>
                  <td className="num">{r.metafor}</td>
                  <td className="num">{r.jesse}</td>
                  <td title={STATUS[r.status][1]} className="st">
                    {STATUS[r.status][0]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {d && (
        <p className="jv-small jv-legend">
          ✓ identical when Jesse's value is rounded to the decimals metafor prints · ≈ differs only in metafor's last printed digit, by less than 0.0001: metafor stops iterating once the estimate changes by less than 10⁻⁵ (its default), Jesse at 10⁻¹⁰ · ✕ differs
        </p>
      )}

      <section className="jv-card">
        <h2>Reproducing a published review</h2>
        <p>
          A systematic review and meta-analysis of ambient heat and exercise (27 crossover studies, 35 outcomes; manuscript under review) was re-run in Jesse from its supplementary data files, using Jesse's Excel upload. Jesse reproduced the review's split of 22 pooled and 13 narratively synthesised outcomes. Eleven of the 20 published pooled estimates were identical to three decimals, each under the model the authors used for that outcome (two- or three-level); the others differed by amounts traced to individual data rows or modelling choices. Four of the published meta-regression slopes on the temperature contrast (muscle temperature, blood lactate, carbohydrate and fat oxidation) were identical. The three-level benchmark above comes from that review.
        </p>
      </section>

      <section className="jv-card">
        <h2>Methods implemented</h2>
        <table className="jv-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>Method</th>
              <th>Reference</th>
            </tr>
          </thead>
          <tbody>
            {METHODS.map(([a, m, r]) => (
              <tr key={a}>
                <td>{a}</td>
                <td>{m}</td>
                <td>{r}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {d?.rCode && (
        <section className="jv-card">
          <h2>Check it yourself in R</h2>
          <p className="jv-small">The BCG benchmarks use a dataset included with metafor:</p>
          <pre className="jv-code">{d.rCode}</pre>
        </section>
      )}

      <section className="jv-card">
        <h2>Version history</h2>
        <table className="jv-table">
          <tbody>
            {HISTORY.map(([v, when, what]) => (
              <tr key={v}>
                <td>
                  <b>{v}</b>
                </td>
                <td>{when}</td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="jv-foot">
        Viechtbauer W. Conducting meta-analyses in R with the metafor package. J Stat Softw. 2010;36(3):1-48. · <a href="/">Varsitor</a>
      </footer>
    </main>
  );
}
