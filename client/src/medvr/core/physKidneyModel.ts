// Physiology P5: body fluids and kidneys, the model (no three.js). Guyton and Hall, 12th ed., chapters 25 to 31, gives facts
// and normal values only; every curve here is computed by these functions (owner's copyright rule, 16 Nov 2026).
//   1. glomerulus      Starling filtration along a glomerular capillary, with afferent, efferent and peritubular resistances
//   2. autoregulation  afferent tone set by tubuloglomerular feedback and the myogenic response
//   3. tubule          segment-by-segment handling of water and solutes (what is left at the end of each segment)
//   4. clearance       excretion ÷ plasma concentration; glucose transport maximum with splay
//   5. countercurrent  a stepwise loop-of-Henle multiplier, vasa recta washout, urea, ADH and the collecting duct
//   6. water balance   osmoreceptors, ADH and thirst, hour by hour
//   7. RAAS            salt and potassium intake, renin, angiotensin II, aldosterone, plasma potassium, pressure (P4 kidneys)
//   8. acid–base       Henderson–Hasselbalch, primary disorders and their compensation
//   9. diuretics       where each class acts in the tubule model and what follows
import { renalPressure } from './physCircModel';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---- 1. the glomerulus ----------------------------------------------------------------------------------------------------
// Guyton ch. 26: renal blood flow about 1100 mL/min, GFR about 125 mL/min, filtration fraction about 0.2; glomerular
// pressure about 60, Bowman's capsule about 18, plasma colloid osmotic pressure about 28 rising to about 36 along the
// capillary (average about 32), net filtration about 10 mmHg, filtration coefficient about 12.5 mL/min per mmHg.
// Resistances (mmHg per mL/min of blood) are set so that the normal pressures and flows come out.
export const HCT = 0.45, PV = 4, PROT0 = 7.4;
export const RA0 = (100 - 60) / 1100, RE0 = (60 - 18) / 975, RP0 = (18 - PV) / 975;
/** Plasma colloid osmotic pressure (mmHg) from protein (g/dL): the Landis–Pappenheimer polynomial. */
export const oncotic = (c: number) => 2.1 * c + 0.16 * c * c + 0.009 * c * c * c;
export type GlomIn = { pa?: number; ra?: number; re?: number; pb?: number; prot?: number; kf?: number };
export type Glom = { gfr: number; rbf: number; rpf: number; ff: number; pg: number; pb: number; piA: number; piE: number; piMean: number; nfp: number; along: [number, number][] };
export const KF = 20; // calibrated so the normal settings give a GFR of about 125 mL/min
function filter(pg: number, pb: number, rpf: number, prot: number, kf: number) {
  const n = 40, along: [number, number][] = [];
  let F = rpf, gfr = 0, piSum = 0;
  for (let i = 0; i < n; i++) {
    const pi = oncotic((prot * rpf) / Math.max(1, F)), net = pg - pb - pi, j = Math.max(0, Math.min(F * 0.95, ((kf / n) * net)));
    along.push([(i + 0.5) / n, net]); piSum += pi; gfr += j; F -= j;
  }
  return { gfr, piE: oncotic((prot * rpf) / Math.max(1, F)), piMean: piSum / n, along };
}
export function glomerulus(p: GlomIn = {}): Glom {
  const pa = p.pa ?? 100, ra = RA0 * (p.ra ?? 1), re = RE0 * (p.re ?? 1), pb = p.pb ?? 18, prot = p.prot ?? PROT0, kf = KF * (p.kf ?? 1);
  // unknown blood flow Q: Pg = Pa − Q·Ra and Pg − (Q − GFR)·(Re + Rp) = Pv; solve by bisection on Q
  let lo = 1, hi = 5000, f = filter(60, pb, 600, prot, kf), pg = 60;
  for (let i = 0; i < 50; i++) {
    const Q = (lo + hi) / 2; pg = pa - Q * ra; f = filter(pg, pb, Q * (1 - HCT), prot, kf);
    const resid = pg - (Q - f.gfr) * (re + RP0) - PV;
    if (resid > 0) lo = Q; else hi = Q;
  }
  const Q = (lo + hi) / 2, rpf = Q * (1 - HCT);
  return { gfr: f.gfr, rbf: Q, rpf, ff: f.gfr / rpf, pg, pb, piA: oncotic(prot), piE: f.piE, piMean: f.piMean, nfp: pg - pb - f.piMean, along: f.along };
}

// ---- 2. autoregulation --------------------------------------------------------------------------------------------------
// Guyton ch. 26: GFR and renal blood flow stay nearly constant from about 75 to 160 mmHg (tubuloglomerular feedback via the
// macula densa, plus the myogenic response). Here the afferent resistance is set to hold the GFR near 125 mL/min, within
// limits (0.4 to 2.6 times normal: teaching values); without autoregulation it stays fixed.
export const RA_MIN = 0.4, RA_MAX = 2.6;
export function autoregulate(pa: number, on = true, angII = false): { ra: number; g: Glom } {
  if (!on) return { ra: 1, g: glomerulus({ pa }) };
  const target = 125 * (1 + 0.0006 * (pa - 100)), re = angII && pa < 90 ? 1 + (90 - pa) / 60 : 1;
  let lo = RA_MIN, hi = RA_MAX;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (glomerulus({ pa, ra: m, re }).gfr > target) lo = m; else hi = m; }
  const ra = (lo + hi) / 2; return { ra, g: glomerulus({ pa, ra, re }) };
}

// ---- 3. the tubule ---------------------------------------------------------------------------------------------------------
// Per day at a GFR of 180 L/day (125 mL/min). Shares reabsorbed of what each segment receives are teaching values set to
// match Guyton ch. 27: about 65% of filtered sodium and water in the proximal tubule, about 25% of sodium (and 15% of
// water, in the thin descending limb) in the loop, about 5% of sodium in the early distal tubule, the rest finely set in the
// collecting ducts by aldosterone; water there set by ADH. Glucose and amino acids are taken up wholly in the proximal tubule;
// about half the urea is reabsorbed; creatinine is a little secreted; PAH is mostly secreted.
export const SEGMENTS = [
  { id: 'glom', name: 'Glomerulus and Bowman\'s capsule', x0: 0, x1: 0.06 },
  { id: 'pt', name: 'Proximal tubule', x0: 0.06, x1: 0.32 },
  { id: 'tdl', name: 'Thin descending limb', x0: 0.32, x1: 0.46 },
  { id: 'tal', name: 'Thin and thick ascending limb', x0: 0.46, x1: 0.62 },
  { id: 'dct', name: 'Early distal tubule', x0: 0.62, x1: 0.74 },
  { id: 'cd', name: 'Late distal tubule and collecting duct', x0: 0.74, x1: 1 },
] as const;
export type SegId = (typeof SEGMENTS)[number]['id'];
export const SUBST: Record<string, { name: string; unit: string; plasma: number; perL: number }> = {
  water: { name: 'Water', unit: 'L', plasma: 1, perL: 1 },
  na: { name: 'Sodium', unit: 'mEq', plasma: 142, perL: 142 },
  k: { name: 'Potassium', unit: 'mEq', plasma: 4.2, perL: 4.2 },
  hco3: { name: 'Bicarbonate', unit: 'mEq', plasma: 24, perL: 24 },
  glucose: { name: 'Glucose', unit: 'g', plasma: 100, perL: 1.0 },
  urea: { name: 'Urea', unit: 'g', plasma: 26, perL: 0.26 },
  creat: { name: 'Creatinine', unit: 'g', plasma: 1.1, perL: 0.011 },
  inulin: { name: 'Inulin', unit: 'g', plasma: 1, perL: 0.01 },
};
export type Block = { pt?: number; tal?: number; dct?: number; enac?: number; aldo?: number; ca?: number; osm?: number };
export type TubIn = { adh?: number; aldo?: number; gfr?: number; glucose?: number; block?: Block; kIntake?: number };
export type TubOut = {
  gfr: number; left: Record<string, number[]>; urine: Record<string, number>; filtered: Record<string, number>;
  feNa: number; urineL: number; urineOsm: number; kSecr: number; caFe: number; hco3Fe: number; distalNa: number;
};
export const TM_GLU = 375; // mg/min
/** Glucose reabsorbed (mg/min) for a filtered load L, with splay near the transport maximum. */
export const gluReabs = (L: number, tm = TM_GLU, th = 0.99) => ((L + tm) - Math.sqrt(Math.max(0, (L + tm) * (L + tm) - 4 * th * L * tm))) / (2 * th);
export function tubule(p: TubIn = {}): TubOut {
  const b = p.block ?? {}, adh = clamp(p.adh ?? 0.6, 0, 1), aldo = clamp(p.aldo ?? 1, 0.02, 6), gfrMin = p.gfr ?? 125, G = (gfrMin * 1440) / 1000;
  const glu = p.glucose ?? 100;
  const filtered: Record<string, number> = {}; for (const [k, s] of Object.entries(SUBST)) filtered[k] = G * s.perL * (k === 'glucose' ? glu / 100 : 1);
  const left: Record<string, number[]> = {}; for (const k of Object.keys(SUBST)) left[k] = [filtered[k]];
  const step = (k: string, frac: number) => { const a = left[k][left[k].length - 1]; left[k].push(a * (1 - clamp(frac, -5, 1))); };
  // proximal tubule (osmotic diuretics and carbonic anhydrase inhibitors act here)
  const ptNa = 0.65 * (1 - 0.35 * (b.pt ?? 0)) * (1 - 0.25 * (b.osm ?? 0));
  step('na', ptNa); step('water', 0.65 * (1 - 0.35 * (b.pt ?? 0)) * (1 - 0.45 * (b.osm ?? 0))); step('k', 0.65); step('hco3', 0.85 * (1 - 0.75 * (b.pt ?? 0)));
  const gMin = (filtered.glucose * 1e3) / 1440, gRe = gluReabs(gMin); step('glucose', gMin > 0 ? gRe / gMin : 1);
  step('urea', 0.5); step('creat', -0.1); step('inulin', 0);
  // thin descending limb: water only (pulled out by the medulla; less when the gradient is washed out)
  const grad = medulla({ adh, pump: 1 - 0.9 * (b.tal ?? 0) }).tipNaCl / 700;
  step('water', 0.43 * clamp(grad, 0.2, 1.2) * (1 - 0.3 * (b.osm ?? 0))); for (const k of ['na', 'k', 'hco3', 'glucose', 'urea', 'creat', 'inulin']) step(k, 0);
  // ascending limbs: Na–K–2Cl in the thick limb (loop diuretics); about 70% of the sodium that arrives here
  const tal = 0.71 * (1 - 0.95 * (b.tal ?? 0)); step('na', tal); step('k', 0.9 * (1 - 0.9 * (b.tal ?? 0))); step('hco3', 0.6); step('water', 0); for (const k of ['glucose', 'urea', 'creat', 'inulin']) step(k, 0);
  // early distal tubule: Na–Cl co-transport (thiazides); can take up more when more arrives, up to a limit
  const naD = left.na[left.na.length - 1], dctTake = Math.min(naD * 0.5 * (1 - 0.9 * (b.dct ?? 0)), 0.08 * filtered.na * (1 - 0.9 * (b.dct ?? 0)));
  step('na', naD > 0 ? dctTake / naD : 0); step('water', 0); step('k', 0); step('hco3', 0.4); for (const k of ['glucose', 'urea', 'creat', 'inulin']) step(k, 0);
  // late distal tubule and collecting duct: ENaC sodium uptake set by aldosterone (amiloride blocks the channel,
  // spironolactone the aldosterone effect); potassium secretion rises with aldosterone, sodium delivery and flow
  const aldoEff = aldo * (1 - 0.85 * (b.aldo ?? 0)), naCd = left.na[left.na.length - 1];
  const cdShare = clamp(0.9 * Math.pow(aldoEff, 0.15) * (1 - 0.35 * (b.enac ?? 0)), 0, 0.97);
  const cdTake = Math.min(naCd * cdShare, 0.05 * filtered.na);
  step('na', naCd > 0 ? cdTake / naCd : 0);
  const kIn = p.kIntake ?? 1, delivery = naCd / (filtered.na * 0.1);
  const kSecr = 85 * kIn * Math.sqrt(aldoEff) * Math.pow(clamp(delivery, 0.1, 6), 0.35) * (1 - 0.85 * (b.enac ?? 0));
  const kNow = left.k[left.k.length - 1]; left.k.push(kNow + kSecr);
  { const h = left.hco3[left.hco3.length - 1]; left.hco3.push(h - Math.min(h * 0.95, 0.04 * filtered.hco3)); } step('glucose', 0); step('creat', 0); step('inulin', 0);
  step('urea', 0.05 + 0.15 * adh); // inner medullary collecting duct urea uptake with ADH (urea recycling)
  // water: the collecting duct fluid equilibrates with the interstitium as far as ADH allows
  const osmLoad = 2 * left.na[left.na.length - 1] + 2 * left.k[left.k.length - 1] + (left.urea[left.urea.length - 1] / 60) * 1000 + (left.glucose[left.glucose.length - 1] / 180) * 1000 + 40;
  const u = urineOsm(adh, medulla({ adh, pump: 1 - 0.9 * (b.tal ?? 0) }).tip);
  const urineL = clamp(osmLoad / u, 0.3, 0.6 * left.water[left.water.length - 1]);
  left.water.push(urineL);
  const urine: Record<string, number> = {}; for (const k of Object.keys(SUBST)) urine[k] = left[k][left[k].length - 1];
  const caFe = 0.01 * (1 + 2.5 * (b.tal ?? 0)) * (1 - 0.6 * (b.dct ?? 0));
  return { gfr: gfrMin, left, urine, filtered, feNa: urine.na / filtered.na, urineL, urineOsm: osmLoad / urineL, kSecr, caFe, hco3Fe: urine.hco3 / filtered.hco3, distalNa: naCd };
}

// ---- 4. clearance -------------------------------------------------------------------------------------------------------
// Clearance = urine excretion rate ÷ plasma concentration. Guyton ch. 27: inulin clearance equals GFR (125 mL/min);
// creatinine slightly more (a little is secreted); PAH about 585 mL/min (about 90% extracted, so effective renal plasma
// flow); glucose normally zero, appearing in the urine above a plasma level of about 200 mg/dL (threshold), with a
// transport maximum of about 375 mg/min; sodium about 1 mL/min; urea about half the GFR.
export const CLEAR_SUBST = ['inulin', 'creat', 'pah', 'urea', 'glucose', 'na', 'k'] as const;
export const CLEAR_NAME: Record<string, string> = { inulin: 'Inulin', creat: 'Creatinine', pah: 'PAH (para-aminohippuric acid)', urea: 'Urea', glucose: 'Glucose', na: 'Sodium', k: 'Potassium' };
export function clearance(sub: string, p: { gfr?: number; glucose?: number; adh?: number } = {}) {
  const gfr = p.gfr ?? 125, glu = p.glucose ?? 100;
  if (sub === 'pah') { const rpf = 650 * (gfr / 125); return { c: 0.9 * rpf, filtered: gfr, excreted: 0.9 * rpf, ratio: (0.9 * rpf) / gfr, note: 'filtered and secreted' }; }
  if (sub === 'glucose') {
    const load = (gfr * glu) / 100, re = gluReabs(load), ex = Math.max(0, load - re);
    return { c: ex / (glu / 100), filtered: load, excreted: ex, ratio: ex / Math.max(1e-9, load), note: ex > 1 ? 'above the threshold: glucose spills into the urine' : 'all reabsorbed' };
  }
  const t = tubule({ gfr, adh: p.adh, glucose: glu });
  const key = sub === 'creat' ? 'creat' : sub;
  const ratio = t.urine[key] / t.filtered[key];
  return { c: ratio * gfr, filtered: t.filtered[key], excreted: t.urine[key], ratio, note: ratio > 1.02 ? 'filtered and secreted' : ratio < 0.98 ? 'filtered and partly reabsorbed' : 'filtered only' };
}

// ---- 5. the countercurrent multiplier ------------------------------------------------------------------------------------
// A stepwise model: the thick ascending limb pumps NaCl until its fluid is 200 mOsm/kg below the interstitium (Guyton
// ch. 28), the descending limb equilibrates with the interstitium, fluid moves on, and the process repeats until steady.
// Vasa recta flow washes some solute away; urea, recycled with ADH, adds to the inner medulla. Guyton: about 1200 mOsm/kg
// at the tip of the papilla with ADH (up to about 1400), urea about 40 to 50% of it; urine from about 50 to 1200 mOsm/kg.
export function medulla(p: { adh?: number; pump?: number; vasa?: number } = {}) {
  const n = 8, S = 200 * clamp(p.pump ?? 1, 0, 1.3), w = 0.04 * clamp(p.vasa ?? 1, 0.3, 4), adh = clamp(p.adh ?? 0.6, 0, 1);
  const D = new Array(n).fill(300), A = new Array(n).fill(300);
  for (let it = 0; it < 400; it++) {
    for (let k = 0; k < n; k++) { const m = (D[k] + A[k]) / 2; D[k] = m + S / 2; A[k] = m - S / 2; D[k] -= w * (D[k] - 300); }
    const bottom = D[n - 1];
    for (let k = n - 1; k > 0; k--) D[k] = D[k - 1]; D[0] = 300;
    for (let k = 0; k < n - 1; k++) A[k] = A[k + 1]; A[n - 1] = bottom;
  }
  // urea recycling needs water drawn out of the collecting duct by the NaCl gradient, so it shrinks when the gradient does
  const saltK = clamp((D[n - 1] - 300) / 612, 0, 1.3);
  const urea = D.map((_, k) => (k >= n / 2 ? 520 * adh * saltK * ((k - n / 2 + 1) / (n / 2)) : 0) / clamp(p.vasa ?? 1, 0.5, 3));
  const inter = D.map((d, k) => d + urea[k]);
  return { nacl: D, asc: A, urea, inter, tipNaCl: D[n - 1], tip: inter[n - 1], earlyDistal: Math.max(60, A[0] - 40) };
}
/** Urine osmolality: dilute (about 50 mOsm/kg) without ADH, nearly the papillary tip with full ADH. */
export const urineOsm = (adh: number, tip: number) => 50 + (Math.max(60, tip * 0.98) - 50) * Math.pow(clamp(adh, 0, 1), 0.7);

// ---- 6. water balance: osmoreceptors, ADH and thirst ---------------------------------------------------------------------
// Total body water about 42 L for 70 kg (P0); plasma osmolality about 282 to 290 mOsm/L, sodium about 142 mEq/L (Guyton
// ch. 25 and 29). ADH secretion rises steeply above about 285 (from zero to its maximum over about 4 mOsm/L, a 1 to 2% change); thirst starts when sodium rises about 2 mEq/L above normal
// (osmolality about 293). Solute excretion about 600 mOsm a day; drinking about 2.2 L and losses through skin, lungs and
// stool about 1.2 L a day at rest.
// Teaching curves and rates; an event happens at hour 1.
export type WaterEvent = 'none' | 'drink' | 'sweat' | 'nowater' | 'siadh' | 'di' | 'saline';
export function waterCourse(p: { event?: WaterEvent; thirst?: boolean; hours?: number }) {
  const ev = p.event ?? 'drink', thirstOn = p.thirst !== false, T = p.hours ?? 48, dt = 0.25;
  let tbw = 42, osm = 42 * 287, drunk = 0; // plasma sodium shown as (osmolality − 3) ÷ 2
  const pts: { t: number; na: number; osm: number; adh: number; uOsm: number; uFlow: number; tbw: number; thirst: number }[] = [];
  for (let t = -1; t <= T + 1e-9; t += dt) {
    const pOsm = osm / tbw;
    let adh = clamp((pOsm - 285.4) / 4, 0, 1);
    if (ev === 'siadh' && t >= 1) adh = 1; if (ev === 'di' && t >= 1) adh = 0.02;
    const thirst = thirstOn ? clamp((pOsm - 293) / 6, 0, 1) : 0;
    const uO = urineOsm(adh, 1200), soluteRate = 25 + (ev === 'saline' && t >= 1 && t < 2 ? 0 : 0); // mOsm/h
    const uFlow = clamp(soluteRate / uO, 0.02, 1.2); // L/h
    pts.push({ t, na: (pOsm - 3) / 2, osm: pOsm, adh, uOsm: uO, uFlow, tbw, thirst });
    let intake = 0.09 + thirst * 0.8 * (ev === 'nowater' && t >= 1 ? 0 : 1); // L/h
    if (ev === 'nowater' && t >= 1) intake = 0;
    if (ev === 'drink' && t >= 1 && drunk < 1) { const d = Math.min(1 - drunk, 2 * dt); intake += d / dt; drunk += d; }
    let lossW = 0.05 * (ev === 'sweat' && t >= 1 && t < 3 ? 0 : 1), lossOsm = 0; // skin, lungs and stool: about 1.2 L/day
    if (ev === 'sweat' && t >= 1 && t < 3) { lossW += 1; lossOsm += 1 * 100; } // 2 L of sweat at about 100 mOsm/L over 2 h
    if (ev === 'saline' && t >= 1 && t < 2) { intake += 1; osm += 1 * 308 * dt; } // 1 L of 0.9% saline over 1 h
    tbw += (intake - uFlow - lossW) * dt; osm -= (soluteRate + lossOsm) * dt; osm += 25 * dt; // solute eaten roughly matches what is excreted
  }
  return { pts, ev };
}

// ---- 7. sodium, potassium and the renin–angiotensin–aldosterone system ---------------------------------------------------
// Guyton ch. 19, 29 and 30: high salt intake suppresses renin, angiotensin II and aldosterone so that sodium excretion
// rises to match with little change in pressure or ECF volume; aldosterone raises sodium reabsorption and potassium
// secretion in the collecting ducts, and is itself raised strongly by plasma potassium; potassium excretion normally
// matches intake (about 92 mEq a day) with plasma K kept near 4.2 mEq/L. Teaching curves.
export type RaasCond = 'normal' | 'ace' | 'conn' | 'addison' | 'stenosis';
export const RAAS_NAME: Record<RaasCond, string> = { normal: 'Normal', ace: 'ACE inhibitor', conn: 'Aldosterone excess (Conn\'s syndrome)', addison: 'Aldosterone lacking (Addison\'s disease)', stenosis: 'Narrowed renal artery (one kidney)' };
export function raas(p: { salt?: number; kIntake?: number; cond?: RaasCond }) {
  const salt = clamp(p.salt ?? 1, 0.05, 8), kIn = clamp(p.kIntake ?? 1, 0.2, 4), cond = p.cond ?? 'normal';
  let renin = Math.pow(salt, -0.75) * (cond === 'stenosis' ? 3 : 1) * (cond === 'conn' ? 0.15 : 1) * (cond === 'addison' ? 3.5 : 1);
  if (cond === 'ace') renin *= 2.5;
  const angII = renin * (cond === 'ace' ? 0.12 : 1);
  let K = 4.2, aldo = 1;
  for (let i = 0; i < 60; i++) {
    aldo = cond === 'conn' ? 6 : cond === 'addison' ? 0.15 : Math.pow(angII, 0.6) * Math.exp(1.6 * (K - 4.2));
    const excr = 92 * Math.pow(K / 4.2, 3) * Math.sqrt(clamp(aldo, 0.02, 8)) * Math.pow(salt, 0.12);
    K = clamp(K * Math.pow((92 * kIn) / excr, 0.25), 1.8, 8.5);
  }
  const kidney = cond === 'ace' ? 'ace' : cond === 'conn' || cond === 'stenosis' ? 'shift' : 'normal';
  let map = renalPressure(salt, kidney); if (cond === 'conn') map = 100 + (map - 100) * 0.55; if (cond === 'addison') map = 78 + 3 * Math.log2(salt);
  const ecf = 15 * (1 + 0.02 * Math.log2(salt) * (cond === 'ace' ? 2.5 : 1) + (cond === 'conn' ? 0.08 : 0) - (cond === 'addison' ? 0.18 : 0));
  return { salt, kIn, cond, renin, angII, aldo, k: K, map, ecf, naExcr: 150 * salt, kExcr: 92 * kIn };
}

// ---- 8. acid–base -----------------------------------------------------------------------------------------------------------
// pH = 6.1 + log10(HCO3 ÷ (0.03 × PCO2)) (Guyton ch. 30: normal pH 7.4, PCO2 40 mmHg, HCO3 24 mEq/L). Compensation:
// metabolic disorders by breathing within minutes to hours (expected PCO2 in metabolic acidosis about 1.5 × HCO3 + 8);
// respiratory disorders by the kidneys over 2 to 5 days (HCO3 up about 1 per 10 mmHg acutely and about 3.5 chronically
// in acidosis; down about 2 and 5 in alkalosis). These are the standard clinical rules, used as teaching values.
export type AbDisorder = 'normal' | 'metAcid' | 'metAlk' | 'respAcid' | 'respAlk';
export const AB_NAME: Record<AbDisorder, string> = { normal: 'Normal', metAcid: 'Metabolic acidosis', metAlk: 'Metabolic alkalosis', respAcid: 'Respiratory acidosis', respAlk: 'Respiratory alkalosis' };
export const ph = (hco3: number, pco2: number) => 6.1 + Math.log10(hco3 / (0.03 * pco2));
export function acidBase(p: { disorder?: AbDisorder; sev?: number; comp?: 'none' | 'acute' | 'full' }) {
  const d = p.disorder ?? 'normal', s = clamp(p.sev ?? 0.5, 0, 1), comp = p.comp ?? 'full';
  let hco3 = 24, pco2 = 40;
  if (d === 'metAcid') { hco3 = 24 - 16 * s; pco2 = comp === 'none' ? 40 : 40 + (Math.min(40, 1.5 * hco3 + 8) - 40) * (comp === 'acute' ? 0.6 : 1); }
  if (d === 'metAlk') { hco3 = 24 + 18 * s; pco2 = comp === 'none' ? 40 : Math.min(55, 40 + 0.7 * (hco3 - 24) * (comp === 'acute' ? 0.6 : 1)); }
  if (d === 'respAcid') { pco2 = 40 + 40 * s; hco3 = 24 + ((pco2 - 40) / 10) * (comp === 'none' ? 0 : comp === 'acute' ? 1 : 3.5); }
  if (d === 'respAlk') { pco2 = 40 - 22 * s; hco3 = 24 - ((40 - pco2) / 10) * (comp === 'none' ? 0 : comp === 'acute' ? 2 : 5); }
  const pH = ph(hco3, pco2), h = Math.pow(10, 9 - pH);
  // the kidney's net acid excretion (mEq/day): about 80 normally; rises several-fold in chronic acidosis, mostly as ammonium
  const acidEx = clamp(80 + (7.4 - pH) * 2500 * (comp === 'full' ? 1 : comp === 'acute' ? 0.4 : 0), -150, 500);
  const vent = 40 / pco2;
  return { d, hco3, pco2, pH, h, acidEx, nh4: clamp(40 + (acidEx - 80) * 0.75, 0, 450), vent, urinePh: clamp(6 - (acidEx - 80) / 120, 4.5, 8) };
}

// ---- 9. diuretics ---------------------------------------------------------------------------------------------------------
// Guyton ch. 31: osmotic diuretics (mannitol) hold water in the tubule; carbonic anhydrase inhibitors (acetazolamide) block
// proximal bicarbonate uptake (mild diuresis, acidosis); loop diuretics (furosemide) block Na–K–2Cl in the thick ascending
// limb (up to about 20 to 30% of filtered sodium lost, the medullary gradient falls, potassium and calcium lost); thiazides
// block Na–Cl in the early distal tubule (about 5 to 10%, calcium kept); amiloride blocks the collecting-duct sodium channel
// and spironolactone the aldosterone receptor (about 1 to 2%, potassium kept). Each is a block of the tubule model above.
export type Diuretic = 'none' | 'osmotic' | 'acetazolamide' | 'loop' | 'thiazide' | 'amiloride' | 'spironolactone';
export const DIURETIC: Record<Diuretic, { name: string; site: SegId | null; block: Block }> = {
  none: { name: 'None', site: null, block: {} },
  osmotic: { name: 'Osmotic (mannitol)', site: 'pt', block: { osm: 1 } },
  acetazolamide: { name: 'Carbonic anhydrase inhibitor (acetazolamide)', site: 'pt', block: { pt: 1 } },
  loop: { name: 'Loop diuretic (furosemide)', site: 'tal', block: { tal: 1 } },
  thiazide: { name: 'Thiazide (hydrochlorothiazide)', site: 'dct', block: { dct: 1 } },
  amiloride: { name: 'Sodium-channel blocker (amiloride)', site: 'cd', block: { enac: 1 } },
  spironolactone: { name: 'Aldosterone antagonist (spironolactone)', site: 'cd', block: { aldo: 1 } },
};
export function diuretic(d: Diuretic, dose = 1, adh = 0.6) {
  const b = DIURETIC[d] ?? DIURETIC.none, block: Block = {};
  for (const [k, v] of Object.entries(b.block)) (block as Record<string, number>)[k] = (v as number) * clamp(dose, 0, 1);
  const t = tubule({ adh, block }), base = tubule({ adh });
  const tip = medulla({ adh, pump: 1 - 0.9 * (block.tal ?? 0) }).tip;
  return { d, t, base, tip, kChange: t.urine.k - base.urine.k, caChange: t.caFe / base.caFe };
}
