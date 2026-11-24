// Jesse package 4 (2026-11-24): the meta-analysis engine. Pure functions on per-study estimates (yi) and their
// sampling variances (vi), so any effect measure works the same way (MD, SMD, log RR/OR/HR/IRR, RD, logit proportion,
// Fisher's z, log rate, means, standardised mean change). Checked against the published results for the BCG vaccine
// trials (Colditz et al. 1994; metafor's dat.bcg) - see the package's test script.
//  pool          fixed effect; random effects with REML, DerSimonian-Laird or Paule-Mandel tau²; Hartung-Knapp;
//                prediction interval; Q, I², H², tau²
//  subgroups     a pooled estimate per subgroup and the test for subgroup differences
//  metaReg       mixed-effects meta-regression (REML), one or more moderators
//  leaveOneOut, cumulative, egger (small-study effects)
import { pt, qt } from "./harmonise.js";

// ---------------- distributions
export function pnorm(x) {
  // Abramowitz & Stegun 7.1.26 via erfc with a rational Chebyshev refinement (W. J. Cody); error < 1e-14 is not needed,
  // this is accurate to about 1e-7, plenty for p-values.
  const t = 1 / (1 + 0.5 * Math.abs(x) / Math.SQRT2);
  const y = t * Math.exp(-(x * x) / 2 - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? 1 - y / 2 : y / 2;
}
function lgamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -t + Math.log((2.5066282746310005 * ser) / x);
}
// Upper tail of chi-square (regularised incomplete gamma).
export function pchisqUpper(x, df) {
  if (!(x > 0)) return 1;
  const a = df / 2;
  const z = x / 2;
  if (z < a + 1) {
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < 500; n++) {
      term *= z / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
    }
    return 1 - sum * Math.exp(-z + a * Math.log(z) - lgamma(a));
  }
  let b = z + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-z + a * Math.log(z) - lgamma(a)) * h;
}
const Z = 1.959963984540054;
const sum = (a) => a.reduce((s, x) => s + x, 0);

// ---------------- tau² estimators
function fixedPart(y, v, tau2) {
  const w = v.map((x) => 1 / (x + tau2));
  const sw = sum(w);
  const mu = sum(y.map((yi, i) => w[i] * yi)) / sw;
  return { w, sw, mu };
}
function tau2DL(y, v) {
  const k = y.length;
  const { w, sw, mu } = fixedPart(y, v, 0);
  const Q = sum(y.map((yi, i) => w[i] * (yi - mu) ** 2));
  const c = sw - sum(w.map((x) => x * x)) / sw;
  return Math.max(0, (Q - (k - 1)) / c);
}
function tau2PM(y, v) {
  const k = y.length;
  const gen = (t) => {
    const { w, mu } = fixedPart(y, v, t);
    return sum(y.map((yi, i) => w[i] * (yi - mu) ** 2)) - (k - 1);
  };
  if (gen(0) <= 0) return 0;
  let lo = 0;
  let hi = Math.max(1, ...y.map((x) => x * x)) * 10;
  while (gen(hi) > 0 && hi < 1e8) hi *= 10;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) {
    const m = (lo + hi) / 2;
    if (gen(m) > 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
function tau2REML(y, v) {
  let t = tau2DL(y, v);
  for (let i = 0; i < 1000; i++) {
    const { w, sw, mu } = fixedPart(y, v, t);
    const sw2 = sum(w.map((x) => x * x));
    const next = Math.max(0, sum(y.map((yi, j) => w[j] ** 2 * ((yi - mu) ** 2 - v[j]))) / sw2 + 1 / sw);
    if (Math.abs(next - t) < 1e-12) return next;
    t = next;
  }
  return t;
}
export const TAU2 = { REML: tau2REML, DL: tau2DL, PM: tau2PM };

// ---------------- pooling
// opts: { method: "REML"|"DL"|"PM"|"FE", hk: bool }
export function pool(y, v, opts = {}) {
  const k = y.length;
  if (k < 1) return null;
  const method = ["REML", "DL", "PM", "FE"].includes(opts.method) ? opts.method : "REML";
  const random = method !== "FE";
  const tau2 = random && k > 1 ? TAU2[method](y, v) : 0;
  const { w, sw, mu } = fixedPart(y, v, tau2);
  // heterogeneity (always from the fixed-effect weights)
  const fe = fixedPart(y, v, 0);
  const Q = sum(y.map((yi, i) => fe.w[i] * (yi - fe.mu) ** 2));
  const df = k - 1;
  const s2 = df > 0 ? (df * fe.sw) / (fe.sw ** 2 - sum(fe.w.map((x) => x * x))) : NaN; // "typical" within-study variance
  const I2 = df > 0 ? (random ? tau2 / (tau2 + s2) : Math.max(0, (Q - df) / Q)) : NaN;
  const H2 = df > 0 ? (random ? (tau2 + s2) / s2 : Q / df) : NaN;
  let se = Math.sqrt(1 / sw);
  let crit = Z;
  let dist = "z";
  const hk = !!opts.hk && random && k > 1;
  if (hk) {
    // Hartung-Knapp with the modification that the interval is never narrower than the standard random-effects one
    // (q truncated at 1; Knapp & Hartung 2003; Röver, Knapp & Friede 2015)
    const q = Math.max(1, sum(y.map((yi, i) => w[i] * (yi - mu) ** 2)) / df);
    se = Math.sqrt(q / sw);
    crit = qt(0.975, df);
    dist = "t";
  }
  const stat = mu / se;
  const p = dist === "t" ? 2 * (1 - pt(Math.abs(stat), df)) : 2 * (1 - pnorm(Math.abs(stat)));
  let piLo = null;
  let piHi = null;
  if (random && k >= 3) {
    const tc = qt(0.975, k - 2);
    const half = tc * Math.sqrt(tau2 + se * se);
    piLo = mu - half;
    piHi = mu + half;
  }
  return {
    k,
    method,
    hk,
    est: mu,
    se,
    lo: mu - crit * se,
    hi: mu + crit * se,
    stat,
    dist,
    df: dist === "t" ? df : null,
    p,
    tau2,
    tau: Math.sqrt(tau2),
    Q,
    Qdf: df,
    Qp: df > 0 ? pchisqUpper(Q, df) : null,
    I2,
    H2,
    piLo,
    piHi,
    weights: w.map((x) => (100 * x) / sw),
  };
}

// ---------------- subgroups (a separate tau² within each subgroup; test of subgroup differences on the subgroup estimates)
export function subgroups(y, v, labels, opts = {}) {
  const groups = new Map();
  labels.forEach((g, i) => {
    const key = g == null || g === "" ? "Not recorded" : String(g);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  const res = [...groups.entries()].map(([label, idx]) => ({ label, idx, ...pool(idx.map((i) => y[i]), idx.map((i) => v[i]), opts) }));
  const usable = res.filter((g) => g.k >= 1 && Number.isFinite(g.se) && g.se > 0);
  let test = null;
  if (usable.length > 1) {
    const w = usable.map((g) => 1 / g.se ** 2);
    const m = sum(usable.map((g, i) => w[i] * g.est)) / sum(w);
    const Qb = sum(usable.map((g, i) => w[i] * (g.est - m) ** 2));
    test = { Q: Qb, df: usable.length - 1, p: pchisqUpper(Qb, usable.length - 1) };
  }
  return { groups: res, test };
}

// ---------------- meta-regression (REML), X without the intercept column (added here)
function inv(M) {
  const n = M.length;
  const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-14) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c];
    for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++)
      if (r !== c) {
        const f = A[r][c];
        for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j];
      }
  }
  return A.map((r) => r.slice(n));
}
function wls(y, v, X, tau2) {
  const k = y.length;
  const p = X[0].length;
  const w = v.map((x) => 1 / (x + tau2));
  const XtWX = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => sum(X.map((r, i) => w[i] * r[a] * r[b]))));
  const Vb = inv(XtWX);
  if (!Vb) return null;
  const XtWy = Array.from({ length: p }, (_, a) => sum(X.map((r, i) => w[i] * r[a] * y[i])));
  const b = Vb.map((r) => sum(r.map((x, j) => x * XtWy[j])));
  const fit = X.map((r) => sum(r.map((x, j) => x * b[j])));
  const res = y.map((yi, i) => yi - fit[i]);
  return { w, Vb, b, res, k, p };
}
export function metaReg(y, v, Xraw, opts = {}) {
  const X = Xraw.map((r) => [1, ...r]);
  const k = y.length;
  const p = X[0].length;
  if (k <= p) return { error: `Meta-regression needs more studies than coefficients (${k} studies, ${p} coefficients).` };
  // P matrix pieces for REML Fisher scoring
  const Pmat = (t) => {
    const f = wls(y, v, X, t);
    if (!f) return null;
    const W = f.w;
    // P = W - W X Vb X' W
    const P = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? W[i] : 0) - W[i] * W[j] * sum(X[i].map((xa, a) => sum(X[j].map((xb, bb) => xa * f.Vb[a][bb] * xb))))));
    return { P, f };
  };
  const f0 = wls(y, v, X, 0);
  if (!f0) return { error: "The moderator has no variation (or moderators are collinear)." };
  let t = tau2DL(y, v); // starting value; REML Fisher scoring below
  for (let it = 0; it < 500; it++) {
    const m = Pmat(t);
    if (!m) break;
    const Py = m.P.map((r) => sum(r.map((x, j) => x * y[j])));
    const PPy = m.P.map((r) => sum(r.map((x, j) => x * Py[j])));
    const yPPy = sum(y.map((yi, i) => yi * PPy[i]));
    const trP = sum(m.P.map((r, i) => r[i]));
    const trPP = sum(m.P.map((r, i) => sum(r.map((x, j) => x * m.P[j][i]))));
    const next = Math.max(0, t + (yPPy - trP) / trPP);
    if (Math.abs(next - t) < 1e-10) {
      t = next;
      break;
    }
    t = next;
  }
  const f = wls(y, v, X, t);
  const fe = wls(y, v, X, 0);
  const QE = sum(fe.res.map((r, i) => fe.w[i] * r * r));
  let Vb = f.Vb;
  let dist = "z";
  let dfr = null;
  if (opts.hk) {
    const s2 = sum(f.res.map((r, i) => f.w[i] * r * r)) / (k - p);
    Vb = Vb.map((r) => r.map((x) => x * s2));
    dist = "t";
    dfr = k - p;
  }
  const coef = f.b.map((b, j) => {
    const se = Math.sqrt(Vb[j][j]);
    const stat = b / se;
    const crit = dist === "t" ? qt(0.975, dfr) : Z;
    return { est: b, se, stat, p: dist === "t" ? 2 * (1 - pt(Math.abs(stat), dfr)) : 2 * (1 - pnorm(Math.abs(stat))), lo: b - crit * se, hi: b + crit * se };
  });
  // omnibus test of the moderators
  const idx = coef.map((_, j) => j).slice(1);
  const sub = inv(idx.map((a) => idx.map((b) => Vb[a][b])));
  const bb = idx.map((j) => f.b[j]);
  const QM = sub ? sum(bb.map((x, a) => sum(bb.map((y2, b2) => x * sub[a][b2] * y2)))) : NaN;
  const tau2RE = tau2REML(y, v);
  return {
    k,
    tau2: t,
    coef,
    dist,
    df: dfr,
    QE,
    QEdf: k - p,
    QEp: pchisqUpper(QE, k - p),
    QM,
    QMdf: p - 1,
    QMp: dist === "t" ? null : pchisqUpper(QM, p - 1),
    R2: tau2RE > 0 ? Math.max(0, (tau2RE - t) / tau2RE) : null,
  };
}

// ---------------- sensitivity and small-study effects
export function leaveOneOut(y, v, opts) {
  return y.map((_, i) => ({ omitted: i, ...pool(y.filter((_, j) => j !== i), v.filter((_, j) => j !== i), opts) }));
}
export function cumulative(y, v, order, opts) {
  const idx = [...order];
  return idx.map((_, n) => ({ added: idx[n], ...pool(idx.slice(0, n + 1).map((i) => y[i]), idx.slice(0, n + 1).map((i) => v[i]), opts) }));
}
// Egger's regression test: standardised effect on precision (ordinary least squares); intercept = asymmetry.
export function egger(y, v) {
  const k = y.length;
  if (k < 3) return null;
  const se = v.map(Math.sqrt);
  const Y = y.map((yi, i) => yi / se[i]);
  const X = se.map((s) => 1 / s);
  const mx = sum(X) / k;
  const my = sum(Y) / k;
  const sxx = sum(X.map((x) => (x - mx) ** 2));
  const slope = sum(X.map((x, i) => (x - mx) * (Y[i] - my))) / sxx;
  const intercept = my - slope * mx;
  const resid = Y.map((yy, i) => yy - intercept - slope * X[i]);
  const s2 = sum(resid.map((r) => r * r)) / (k - 2);
  const seInt = Math.sqrt(s2 * (1 / k + (mx * mx) / sxx));
  const t = intercept / seInt;
  return { intercept, se: seInt, t, df: k - 2, p: 2 * (1 - pt(Math.abs(t), k - 2)) };
}
