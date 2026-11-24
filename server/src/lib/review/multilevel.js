// Jesse (2026-11-24): three-level random-effects meta-analysis (REML), for outcomes where a study contributes more than
// one comparison (e.g. several exercise intensities, subgroups or conditions from one crossover cohort). Effect sizes
// are nested in studies: sigma2[0] between studies, sigma2[1] between comparisons within a study (Cheung 2014; the
// same model as metafor::rma.mv(yi, vi, random = ~ 1 | study/comparison)). With moderators it is a multilevel
// meta-regression; with SE as the moderator it is the multilevel Egger test (Rodgers & Pustejovsky 2021).
import { pnorm, pchisqUpper, pool } from "./meta.js";
import { qt, pt } from "./harmonise.js";

const Z = 1.959963984540054;
const sum = (a) => a.reduce((s, x) => s + x, 0);
function chol(A) {
  const n = A.length;
  const L = A.map(() => Array(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (s <= 0) return null;
        L[i][i] = Math.sqrt(s);
      } else L[i][j] = s / L[j][j];
    }
  return L;
}
function invSym(A) {
  const n = A.length;
  const L = chol(A);
  if (!L) return null;
  // inverse via forward/back substitution on identity columns
  const inv = A.map(() => Array(n).fill(0));
  for (let c = 0; c < n; c++) {
    const z = Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = i === c ? 1 : 0;
      for (let k = 0; k < i; k++) s -= L[i][k] * z[k];
      z[i] = s / L[i][i];
    }
    const x = Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = z[i];
      for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k];
      x[i] = s / L[i][i];
    }
    for (let i = 0; i < n; i++) inv[i][c] = x[i];
  }
  let logdet = 0;
  for (let i = 0; i < n; i++) logdet += 2 * Math.log(L[i][i]);
  return { inv, logdet };
}
// Generalised least squares pieces for given variance components.
function gls(y, v, X, groups, s1, s2) {
  const p = X[0].length;
  const XtSX = Array.from({ length: p }, () => Array(p).fill(0));
  const XtSy = Array(p).fill(0);
  let ytSy = 0;
  let logdet = 0;
  const wdiag = Array(y.length).fill(0);
  for (const idx of groups) {
    const m = idx.length;
    const S = idx.map((i, a) => idx.map((j, b) => (a === b ? v[i] + s2 : 0) + s1));
    const r = invSym(S);
    if (!r) return null;
    logdet += r.logdet;
    for (let a = 0; a < m; a++) {
      wdiag[idx[a]] = r.inv[a][a];
      for (let b = 0; b < m; b++) {
        const w = r.inv[a][b];
        const ia = idx[a];
        const ib = idx[b];
        ytSy += y[ia] * w * y[ib];
        for (let c = 0; c < p; c++) {
          XtSy[c] += X[ia][c] * w * y[ib];
          for (let d = 0; d < p; d++) XtSX[c][d] += X[ia][c] * w * X[ib][d];
        }
      }
    }
  }
  const V = invSym(XtSX);
  if (!V) return null;
  const b = V.inv.map((row) => sum(row.map((x, j) => x * XtSy[j])));
  const rss = ytSy - sum(b.map((x, j) => x * XtSy[j]));
  return { b, Vb: V.inv, logdetXtSX: V.logdet, logdet, rss, wdiag };
}
// Nelder-Mead minimiser (2 parameters).
function nelderMead(f, x0, { iter = 2000, tol = 1e-12 } = {}) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((x, j) => (i === j ? x + (Math.abs(x) > 1e-3 ? 0.25 * x : 0.05) : x)))].map((x) => ({ x, f: f(x) }));
  for (let it = 0; it < iter; it++) {
    S.sort((a, b) => a.f - b.f);
    if (Math.abs(S[n].f - S[0].f) < tol && it > 50) break;
    const c = Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i].x[j] / n;
    const pt2 = (t) => c.map((cj, j) => cj + t * (S[n].x[j] - cj));
    const r = { x: pt2(-1) };
    r.f = f(r.x);
    if (r.f < S[0].f) {
      const e = { x: pt2(-2) };
      e.f = f(e.x);
      S[n] = e.f < r.f ? e : r;
    } else if (r.f < S[n - 1].f) S[n] = r;
    else {
      const k = { x: pt2(r.f < S[n].f ? -0.5 : 0.5) };
      k.f = f(k.x);
      if (k.f < Math.min(r.f, S[n].f)) S[n] = k;
      else S = S.map((s, i) => (i === 0 ? s : { x: s.x.map((xj, j) => S[0].x[j] + 0.5 * (xj - S[0].x[j])), f: NaN })).map((s) => (Number.isNaN(s.f) ? { ...s, f: f(s.x) } : s));
    }
  }
  S.sort((a, b) => a.f - b.f);
  return S[0];
}

// y, v: effects and sampling variances; cluster: study id per effect; Xmods: rows of moderator values (no intercept).
// opts.test: "z" (default, as metafor) or "t" (df = k - p).
export function rmaML(y, v, cluster, Xmods = null, opts = {}) {
  const k = y.length;
  const X = y.map((_, i) => [1, ...(Xmods ? Xmods[i] : [])]);
  const p = X[0].length;
  if (k <= p) return { error: `Needs more results than coefficients (${k} results, ${p} coefficients).` };
  const ids = [...new Set(cluster)];
  const groups = ids.map((id) => cluster.map((c, i) => (c === id ? i : -1)).filter((i) => i >= 0));
  const nll = (t) => {
    const s1 = t[0] * t[0];
    const s2 = t[1] * t[1];
    const g = gls(y, v, X, groups, s1, s2);
    if (!g) return 1e12;
    return 0.5 * (g.logdet + g.logdetXtSX + g.rss);
  };
  // starting values: DerSimonian-Laird-like total, split; several starts to find boundary solutions too
  const fe = gls(y, v, X, groups.map((gr) => gr), 0, 0);
  const vbar = sum(v) / k;
  const tot = Math.max(1e-4 * vbar, (fe ? fe.rss / Math.max(1, k - p) - 1 : 1) * vbar);
  const st = Math.sqrt(Math.max(tot, 1e-8));
  let best = null;
  for (const x0 of [
    [st / Math.SQRT2, st / Math.SQRT2],
    [st, 1e-4 * st],
    [1e-4 * st, st],
    [st * 2, st * 2],
  ]) {
    const r = nelderMead(nll, x0);
    if (!best || r.f < best.f) best = r;
  }
  const sigma2 = best.x.map((t) => t * t).map((s) => (s < 1e-10 ? 0 : s));
  const g = gls(y, v, X, groups, sigma2[0], sigma2[1]);
  const df = k - p;
  const useT = opts.test === "t";
  const crit = useT ? qt(0.975, df) : Z;
  const coef = g.b.map((b, j) => {
    const se = Math.sqrt(g.Vb[j][j]);
    const stat = b / se;
    return { est: b, se, stat, p: useT ? 2 * (1 - pt(Math.abs(stat), df)) : 2 * (1 - pnorm(Math.abs(stat))), lo: b - crit * se, hi: b + crit * se };
  });
  // residual heterogeneity (fixed-effect weights), as metafor's QE
  const w = v.map((x) => 1 / x);
  const XtWX = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => sum(X.map((r, i) => w[i] * r[a] * r[b]))));
  const XtWXi = invSym(XtWX).inv;
  const bfe = XtWXi.map((row) => sum(row.map((x, j) => x * sum(X.map((r, i) => w[i] * r[j] * y[i])))));
  const QE = sum(y.map((yi, i) => w[i] * (yi - sum(X[i].map((x, j) => x * bfe[j]))) ** 2));
  // I² for multilevel models (Cheung 2014; as in the metafor FAQ): typical sampling variance from tr(P)
  let trP = 0;
  for (let i = 0; i < k; i++) {
    let h = 0;
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) h += X[i][a] * XtWXi[a][b] * X[i][b];
    trP += w[i] - w[i] * w[i] * h;
  }
  const typical = (k - p) / trP;
  const total = sigma2[0] + sigma2[1];
  const I2 = total / (total + typical);
  const I2levels = sigma2.map((s) => s / (total + typical));
  const sw = sum(g.wdiag);
  return { k, studies: ids.length, p, coef, sigma2, tau2: total, I2, I2levels, QE, QEdf: df, QEp: df > 0 ? pchisqUpper(QE, df) : null, dist: useT ? "t" : "z", df: useT ? df : null, crit, weights: g.wdiag.map((x) => (100 * x) / sw), Vb: g.Vb };
}

// Pooled estimate in the same shape as meta.js pool(), so the screens and GRADE work unchanged.
export function poolML(y, v, cluster, opts = {}) {
  const r = rmaML(y, v, cluster, null, { test: opts.hk ? "t" : "z" });
  if (r.error) return null;
  const c = r.coef[0];
  const half = r.crit * Math.sqrt(c.se * c.se + r.tau2);
  return {
    k: r.k,
    studies: r.studies,
    method: "REML",
    multilevel: true,
    hk: !!opts.hk,
    est: c.est,
    se: c.se,
    lo: c.lo,
    hi: c.hi,
    stat: c.stat,
    dist: r.dist,
    df: r.df,
    p: c.p,
    tau2: r.tau2,
    tau: Math.sqrt(r.tau2),
    sigma2: r.sigma2,
    Q: r.QE,
    Qdf: r.QEdf,
    Qp: r.QEp,
    I2: r.I2,
    I2levels: r.I2levels,
    H2: null,
    piLo: r.k >= 3 ? c.est - half : null,
    piHi: r.k >= 3 ? c.est + half : null,
    weights: r.weights,
  };
}
export function metaRegML(y, v, cluster, Xmods, opts = {}) {
  const r = rmaML(y, v, cluster, Xmods, { test: opts.hk ? "t" : "z" });
  if (r.error) return r;
  const r0 = rmaML(y, v, cluster, null, {});
  const idx = r.coef.map((_, j) => j).slice(1);
  const sub = idx.length === 1 ? [[1 / r.Vb[1][1]]] : null;
  const QM = sub ? (r.coef[1].est ** 2) * sub[0][0] : NaN;
  return { k: r.k, studies: r.studies, multilevel: true, tau2: r.tau2, sigma2: r.sigma2, coef: r.coef, dist: r.dist, df: r.df, QE: r.QE, QEdf: r.QEdf, QEp: r.QEp, QM, QMdf: idx.length, QMp: r.dist === "z" ? pchisqUpper(QM, idx.length) : r.coef[1].p, R2: r0.tau2 > 0 ? Math.max(0, (r0.tau2 - r.tau2) / r0.tau2) : null };
}
// Multilevel Egger test: SE as a moderator in the three-level model; the slope tests small-study effects.
export function eggerML(y, v, cluster) {
  if (y.length < 3) return null;
  const r = rmaML(y, v, cluster, v.map((x) => [Math.sqrt(x)]), {});
  if (r.error) return null;
  const s = r.coef[1];
  return { intercept: s.est, se: s.se, t: s.stat, df: null, p: s.p, multilevel: true };
}

// Subgroups when studies contribute several comparisons: a three-level model within each subgroup; test of
// subgroup differences on the subgroup estimates (as meta.js subgroups()).
export function subgroupsML(y, v, labels, cl, opts) {
  const groups = new Map();
  labels.forEach((g, i) => {
    const key = g == null || g === "" ? "Not recorded" : String(g);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  const res = [...groups.entries()].map(([label, idx]) => {
    const yy = idx.map((i) => y[i]);
    const vv = idx.map((i) => v[i]);
    const cc = idx.map((i) => cl[i]);
    const r = new Set(cc).size < cc.length ? poolML(yy, vv, cc, opts) : pool(yy, vv, opts);
    return { label, idx, ...r };
  });
  const ok = res.filter((g) => g.k >= 1 && Number.isFinite(g.est) && g.se > 0);
  const w = ok.map((g) => 1 / g.se ** 2);
  const mu = ok.reduce((a, g, i) => a + w[i] * g.est, 0) / w.reduce((a, b) => a + b, 0);
  const Q = ok.reduce((a, g, i) => a + w[i] * (g.est - mu) ** 2, 0);
  const df = ok.length - 1;
  return { groups: res, test: df > 0 ? { Q, df, p: pchisqUpper(Q, df) } : null };
}
