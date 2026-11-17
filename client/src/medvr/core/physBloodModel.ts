// Physiology P6, blood cells, immunity and clotting: the model (no three.js). Guyton and Hall, 12th ed., chapters 32 to 36, gives
// facts and normal values only; every curve here is computed by these functions (owner's copyright rule, 16 Nov 2026).
//   1. erythro    red cell mass, haematocrit and EPO over weeks (feedback with a delay), for altitude, bleeding, deficiencies and more
//   2. visc       blood viscosity against haematocrit, and the oxygen delivery it allows at a fixed driving pressure
//   3. wbc        the white cell differential in health and in common conditions
//   4. inflam     bacteria, neutrophils and macrophages in a tissue hour by hour
//   5. antibody   the antibody level after a first and a second exposure
//   6. allergy    mast cell release, its effects and what each treatment changes
//   7. groups     ABO and Rh: which red cells a recipient can receive, and the groups children can inherit
//   8. platelets, clotting  bleeding time, and the clotting tests (PT, aPTT, INR) from factor levels
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---- 1. red cells -----------------------------------------------------------------------------------------------------------
// Guyton ch. 32: red cells live about 120 days; erythropoietin from the kidney (about 90%) rises when tissues get too little
// oxygen and speeds the marrow, new cells appearing about 5 days later. Teaching values: the strength of the response, its
// ceiling (2.5 times normal production, which gives the 3 to 4 weeks a bleed takes to recover), how large each condition is.
export const HB0 = 15, HCT0 = 0.45, LIFE = 120, DELAY = 5, PMAX = 2.5, HCT_MAX = 0.7;
export type EryCond = 'normal' | 'altitude' | 'bleed' | 'iron' | 'b12' | 'aplastic' | 'haemolysis' | 'kidney' | 'vera';
export const ERY_NAME: Record<EryCond, string> = { normal: 'Normal', altitude: 'Living at altitude', bleed: 'A bleed (30% of red cells lost)', iron: 'Iron deficiency', b12: 'Vitamin B12 or folate lack', aplastic: 'Marrow failure (aplastic)', haemolysis: 'Red cells destroyed early (haemolysis)', kidney: 'Kidney failure (little EPO)', vera: 'Polycythaemia vera (marrow runs on its own)' };
/** Arterial oxygen saturation at an altitude (m): a teaching curve, 0.975 at sea level. */
export const satAt = (alt: number) => clamp(0.975 - 0.075 * Math.pow(Math.max(0, alt) / 3000, 1.2), 0.6, 0.975);
/** mcv = the relative size of each red cell (small in iron lack, large in B12 or folate lack). */
export type Ery = { day: number[]; hct: number[]; hb: number[]; epo: number[]; prod: number[]; cao2: number[]; mass: number[]; mcv: number };
export function erythro(p: { cond?: EryCond; alt?: number; days?: number } = {}): Ery {
  const cond = p.cond ?? 'normal', days = Math.round(p.days ?? 120), alt = cond === 'altitude' ? (p.alt ?? 4000) : 0, sat = satAt(alt);
  const cap = { iron: 0.8, b12: 0.7, aplastic: 0.1 }[cond as 'iron'] ?? PMAX;
  const life = cond === 'haemolysis' ? 40 : cond === 'b12' ? 0.85 * LIFE : LIFE;
  const hbCell0 = cond === 'iron' ? 0.8 : 1, mcv = cond === 'iron' ? 0.8 : cond === 'b12' ? 1.2 : 1;
  const epoGain = cond === 'kidney' ? 0.08 : 1, refO2 = 1.34 * HB0 * 0.975;
  let M = cond === 'bleed' ? 0.7 : 1;
  const hist: number[] = Array(DELAY).fill(1);
  const out: Ery = { day: [], hct: [], hb: [], epo: [], prod: [], cao2: [], mass: [], mcv };
  for (let d = 0; d <= days; d++) {
    const hbCell = 1 - (1 - hbCell0) * Math.min(1, d / 60), hb = HB0 * M * hbCell, cao2 = 1.34 * hb * sat, s = refO2 / cao2;
    const epo = Math.min(300, epoGain * Math.exp(8 * (s - 1)));
    let want = Math.min(PMAX, Math.pow(epo, 0.5)); if (cond === 'vera') want = Math.max(want, 1.8);
    const pm = Math.min(cap, want); hist.push(pm);
    const arriving = hist.shift() as number, hct = HCT0 * M;
    out.day.push(d); out.hct.push(hct); out.hb.push(hb); out.epo.push(epo); out.prod.push(arriving); out.cao2.push(cao2); out.mass.push(M);
    const prod = hct >= HCT_MAX ? 0 : arriving;
    M = Math.max(0.02, M + prod / LIFE - M / life);
  }
  return out;
}

// ---- 2. viscosity and oxygen delivery -----------------------------------------------------------------------------------------
// Guyton ch. 14 and 32: blood is about 3 times as viscous as water at a normal haematocrit, and up to about 10 times at 0.6 to 0.7.
// A smooth curve through those two facts (teaching curve), plasma alone about 1.7.
export const visc = (h: number) => 1.7 * Math.exp(-1.343 * h + 6.26 * h * h);
/** Oxygen delivered per minute at one driving pressure, relative to a haematocrit of 0.45: oxygen carried (haematocrit) × flow (1 ÷ viscosity). */
export const o2Delivery = (h: number) => (h / visc(h)) / (HCT0 / visc(HCT0));
export const bestHct = () => { let b = 0.1, v = 0; for (let h = 0.1; h <= 0.7; h += 0.005) { const x = o2Delivery(h); if (x > v) { v = x; b = h; } } return b; };

// ---- 3. white cells -----------------------------------------------------------------------------------------------------------
// Guyton ch. 33: about 7,000 per microlitre; neutrophils 62%, eosinophils 2.3%, basophils 0.4%, monocytes 5.3%, lymphocytes 30%.
export type WbcCond = 'normal' | 'bacterial' | 'viral' | 'allergy' | 'chronic' | 'steroid' | 'agranulocytosis' | 'leukaemia';
export const WBC_NAME: Record<WbcCond, string> = { normal: 'Normal', bacterial: 'Bacterial infection', viral: 'Viral infection', allergy: 'Allergy or a worm infection', chronic: 'Long-standing infection (for example tuberculosis)', steroid: 'On steroid medicine', agranulocytosis: 'Agranulocytosis (marrow stops making granulocytes)', leukaemia: 'Leukaemia (white cell cancer)' };
export const WBC_TYPES = ['neutrophils', 'eosinophils', 'basophils', 'monocytes', 'lymphocytes'] as const;
const WBC: Record<WbcCond, { total: number; pct: number[] }> = {
  normal: { total: 7000, pct: [62, 2.3, 0.4, 5.3, 30] },
  bacterial: { total: 16000, pct: [82, 0.5, 0.3, 5, 12] },
  viral: { total: 6500, pct: [35, 2, 0.4, 8, 55] },
  allergy: { total: 9000, pct: [50, 15, 1, 5, 29] },
  chronic: { total: 9500, pct: [55, 2, 0.4, 12, 30] },
  steroid: { total: 12000, pct: [80, 0.3, 0.2, 3, 16] },
  agranulocytosis: { total: 2200, pct: [4, 0.5, 0.1, 15, 80] },
  leukaemia: { total: 70000, pct: [15, 1, 0.5, 3, 80] },
};
export function wbc(cond: WbcCond) { const w = WBC[cond]; const norm = w.pct.reduce((a, b) => a + b, 0); const counts = w.pct.map((x) => (w.total * x) / norm); return { total: w.total, pct: w.pct.map((x) => (100 * x) / norm), counts }; }
/** Days a white cell lives in the blood and then in the tissues (Guyton ch. 33, as hours and days). */
export const WBC_LIFE: Record<(typeof WBC_TYPES)[number], string> = { neutrophils: 'about 4 to 8 hours in the blood, then 4 to 5 days in the tissues', eosinophils: 'hours in the blood, days in the tissues', basophils: 'hours in the blood, days in the tissues', monocytes: 'about 10 to 20 hours in the blood, then months as tissue macrophages', lymphocytes: 'weeks to months; many recirculate between blood and lymph' };

// ---- 4. inflammation -----------------------------------------------------------------------------------------------------------
// Guyton ch. 33: tissue macrophages answer first, neutrophils arrive within hours and the blood neutrophil count rises several-fold, new
// macrophages come over the next days; dead neutrophils and bacteria form pus. Teaching values: every rate below.
export type Inflam = { hour: number[]; bact: number[]; neut: number[]; mac: number[]; pus: number[]; cyt: number[]; clearHour: number | null; peakN: number; peakNHour: number };
export function inflam(p: { dose?: number; neutCap?: number; macCap?: number; abx?: number; hours?: number } = {}): Inflam {
  const dose = clamp(p.dose ?? 0.1, 0.01, 0.8), nCap = clamp(p.neutCap ?? 1, 0.05, 1.5), mCap = clamp(p.macCap ?? 1, 0.05, 1.5), abx = clamp(p.abx ?? 0, 0, 1), H = Math.round(p.hours ?? 96), dt = 0.1;
  let B = dose, N = 0, Mc = 0.2, pus = 0, clear: number | null = null, peakN = 0, peakNHour = 0;
  const o: Inflam = { hour: [], bact: [], neut: [], mac: [], pus: [], cyt: [], clearHour: null, peakN: 0, peakNHour: 0 };
  for (let k = 0; k <= H / dt; k++) {
    const t = k * dt;
    if (Math.abs(t - Math.round(t)) < 1e-9) {
      o.hour.push(t); o.bact.push(B); o.neut.push(N); o.mac.push(Mc); o.pus.push(pus); o.cyt.push(clamp(B / (B + 0.05) * 0.7 + N * 0.05, 0, 1));
      if (N > peakN) { peakN = N; peakNHour = t; } if (clear === null && t > 3 && B < 0.02) clear = t;
    }
    const c = B / (B + 0.05), grow = 0.35 * (1 - abx * 0.8);
    const dB = grow * B * (1 - B) - 0.15 * N * B - 0.3 * Mc * B;
    const dN = 1.2 * nCap * c * (1 - N / (6 * nCap)) - 0.1 * N;
    const dM = 0.06 * mCap * c * (1 - Mc / 3) - 0.005 * Mc;
    pus += (0.1 * N * 0.8 + 0.2 * B) * dt - pus * 0.01 * dt;
    B = clamp(B + dB * dt, 0, 1); N = Math.max(0, N + dN * dt); Mc = Math.max(0, Mc + dM * dt);
  }
  o.clearHour = clear; o.peakN = peakN; o.peakNHour = peakNHour; return o;
}

// ---- 5. antibodies --------------------------------------------------------------------------------------------------------------
// Guyton ch. 34: after a first exposure antibodies appear after several days and rise for a couple of weeks; after a second exposure the
// response is faster, larger and lasts longer, because memory cells already wait. The shapes below (delay, rise, height, decay) are
// teaching values for that description, not measurements; a second dose too soon finds little memory and acts like a first.
export type Ab = { day: number[]; ab: number[]; memory: number[]; peaks: { day: number; height: number }[] };
const readiness = (gap: number) => clamp((gap - 7) / 14, 0, 1);
export function antibody(p: { doses?: number[]; days?: number } = {}): Ab {
  const days = Math.round(p.days ?? 120), doses = (p.doses && p.doses.length ? p.doses : [0]).slice().sort((x, y) => x - y).slice(0, 4);
  const shapes = doses.map((t0, i) => {
    const r = i === 0 ? 0 : readiness(t0 - doses[i - 1]), n = Math.min(i, 2);
    const lerp = (a1: number, a2: number) => a1 + (a2 - a1) * r;
    return { t0, lag: lerp(5, 1.5), rise: lerp(9, 4), height: lerp(1, n >= 2 ? 12 : 8), half: lerp(20, n >= 2 ? 90 : 60), r };
  });
  const o: Ab = { day: [], ab: [], memory: [], peaks: [] };
  for (let d = 0; d <= days; d++) {
    let v = 0, mem = 0;
    for (const s of shapes) {
      const t = d - s.t0; if (t < 0) continue;
      const tp = s.lag + s.rise, up = t <= s.lag ? 0 : 1 - Math.exp(-3 * Math.min(t - s.lag, s.rise) / s.rise);
      v += s.height * up * (t > tp ? Math.exp(-Math.LN2 * (t - tp) / s.half) : 1);
      mem = Math.max(mem, clamp(t / 20, 0, 1) * Math.min(1, 0.5 + 0.25 * shapes.indexOf(s)));
    }
    o.day.push(d); o.ab.push(v); o.memory.push(mem);
  }
  for (const s of shapes) o.peaks.push({ day: s.t0 + s.lag + s.rise, height: s.height });
  return o;
}

// ---- 6. allergy ----------------------------------------------------------------------------------------------------------------------
// Guyton ch. 34: allergens react with IgE already bound to mast cells and basophils (made after an earlier exposure), which release
// histamine and other mediators: itching and swelling, airway narrowing, widened vessels and a fall in pressure. Teaching values throughout.
export type Allergy = { release: number; skin: number; airway: number; pressure: number; spo2: number; grade: 'none' | 'mild' | 'moderate' | 'severe' };
export function allergy(p: { sens?: number; dose?: number; antihist?: boolean; adrenaline?: boolean; steroid?: boolean } = {}): Allergy {
  const sens = clamp(p.sens ?? 0.8, 0, 1), dose = clamp(p.dose ?? 0.5, 0, 1);
  const release = clamp(((sens * dose) / (dose + 0.3)) * 1.3, 0, 1);
  const ah = p.antihist ? 1 : 0, ep = p.adrenaline ? 1 : 0, st = p.steroid ? 1 : 0;
  const skin = clamp(release * (1 - 0.55 * ah - 0.4 * ep - 0.1 * st), 0, 1);
  const airway = clamp(Math.pow(release, 1.3) * (1 - 0.15 * ah - 0.7 * ep - 0.1 * st), 0, 1);
  const pressure = clamp(Math.pow(release, 1.6) * (1 - 0.1 * ah - 0.7 * ep - 0.05 * st), 0, 1);
  const worst = Math.max(airway, pressure);
  return { release, skin, airway, pressure, spo2: 98 - 22 * airway, grade: worst > 0.55 ? 'severe' : worst > 0.25 ? 'moderate' : skin > 0.1 ? 'mild' : 'none' };
}

// ---- 7. blood groups -----------------------------------------------------------------------------------------------------------------
// Guyton ch. 35: red cells carry A and/or B antigens (O carries neither); plasma carries the agglutinins against the antigens the
// person lacks; the Rh (D) antigen sets Rh positive or negative, and anti-D appears only after an exposure.
export type Abo = 'O' | 'A' | 'B' | 'AB';
export type Grp = { abo: Abo; rh: boolean };
export const ABO: Abo[] = ['O', 'A', 'B', 'AB'];
export const hasA = (g: Abo) => g === 'A' || g === 'AB', hasB = (g: Abo) => g === 'B' || g === 'AB';
export const gname = (g: Grp) => g.abo + (g.rh ? '+' : '−');
/** Does the recipient's plasma clump the donor's red cells? Reasons are listed. */
export function reaction(donor: Grp, rec: Grp, sensitised = false) {
  const why: string[] = [];
  if (hasA(donor.abo) && !hasA(rec.abo)) why.push('anti-A in the recipient\'s plasma meets A on the donor cells');
  if (hasB(donor.abo) && !hasB(rec.abo)) why.push('anti-B in the recipient\'s plasma meets B on the donor cells');
  if (donor.rh && !rec.rh) why.push(sensitised ? 'anti-D from an earlier exposure meets D on the donor cells' : 'no anti-D yet, but the first Rh positive transfusion makes it (the next one reacts)');
  const clump = why.filter((w) => !w.startsWith('no anti-D'));
  return { clumps: clump.length > 0, anyA: why.some((w) => w.startsWith('anti-A')), anyB: why.some((w) => w.startsWith('anti-B')), anyD: why.some((w) => w.includes('anti-D')), sensitises: donor.rh && !rec.rh && !sensitised, why };
}
/** Genes: O, A, B (A and B each dominate O). Returns the chances of each group for a child of two parents of given genotypes. */
export type Gene = 'OO' | 'AO' | 'AA' | 'BO' | 'BB' | 'AB';
export const GENES: Gene[] = ['OO', 'AO', 'AA', 'BO', 'BB', 'AB'];
export const phenotype = (g: string): Abo => (g.includes('A') && g.includes('B') ? 'AB' : g.includes('A') ? 'A' : g.includes('B') ? 'B' : 'O');
export function child(p1: Gene, p2: Gene) {
  const out: Record<Abo, number> = { O: 0, A: 0, B: 0, AB: 0 };
  for (const a of p1) for (const b of p2) out[phenotype(a + b)] += 0.25;
  return out;
}

// ---- 8. platelets and clotting -----------------------------------------------------------------------------------------------------------
// Guyton ch. 36: a cut vessel narrows, platelets stick and form a plug, then fibrin makes a clot; bleeding time about 1 to 6 minutes and
// prothrombin time about 12 seconds in health. Tests (PT: extrinsic and common pathway; aPTT: intrinsic and common) lengthen as factors
// fall. Teaching values: the weights below and the aPTT of about 30 seconds.
export const PLT0 = 250; // thousand per microlitre, a typical count
export function bleedingTime(plt = PLT0, fn = 1) {
  const eff = clamp((plt / PLT0) * fn, 0.001, 1.5);
  return clamp(2.5 / Math.pow(Math.min(1, eff), 0.9) * (eff > 1 ? 0.95 : 1), 1.5, 30);
}
export type Fac = 'f1' | 'f2' | 'f5' | 'f7' | 'f8' | 'f9' | 'f10' | 'f11' | 'f12';
export const FAC_NAME: Record<Fac, string> = { f1: 'I fibrinogen', f2: 'II prothrombin', f5: 'V', f7: 'VII', f8: 'VIII', f9: 'IX', f10: 'X', f11: 'XI', f12: 'XII' };
export const FACS: Fac[] = ['f12', 'f11', 'f9', 'f8', 'f7', 'f10', 'f5', 'f2', 'f1'];
export type Clot = 'normal' | 'vitk' | 'warfarin' | 'heparin' | 'haemA' | 'haemB' | 'liver' | 'platelet' | 'aspirin';
export const CLOT_NAME: Record<Clot, string> = { normal: 'Normal', vitk: 'Vitamin K lack', warfarin: 'Warfarin', heparin: 'Heparin', haemA: 'Haemophilia A (factor VIII low)', haemB: 'Haemophilia B (factor IX low)', liver: 'Severe liver disease', platelet: 'Low platelets', aspirin: 'Aspirin (platelets work poorly)' };
const PTW: Partial<Record<Fac, number>> = { f7: 0.4, f10: 0.2, f5: 0.1, f2: 0.2, f1: 0.1 };
const APW: Partial<Record<Fac, number>> = { f12: 0.12, f11: 0.14, f9: 0.14, f8: 0.18, f10: 0.1, f5: 0.08, f2: 0.12, f1: 0.12 };
export function clotting(cond: Clot, dose = 1) {
  const lv: Record<Fac, number> = { f1: 100, f2: 100, f5: 100, f7: 100, f8: 100, f9: 100, f10: 100, f11: 100, f12: 100 };
  let hep = 0, plt = PLT0, fn = 1;
  if (cond === 'vitk' || cond === 'warfarin') { const k = cond === 'warfarin' ? clamp(dose, 0, 1.5) : 1; lv.f7 = 100 * Math.exp(-1.6 * k); lv.f9 = 100 * Math.exp(-1.0 * k); lv.f10 = 100 * Math.exp(-1.1 * k); lv.f2 = 100 * Math.exp(-0.9 * k); }
  if (cond === 'haemA') lv.f8 = 5; if (cond === 'haemB') lv.f9 = 5;
  if (cond === 'liver') for (const f of ['f1', 'f2', 'f5', 'f7', 'f9', 'f10', 'f11'] as Fac[]) lv[f] = 30;
  if (cond === 'heparin') hep = clamp(dose, 0, 1.5);
  if (cond === 'platelet') plt = 30; if (cond === 'aspirin') fn = 0.4;
  const t = (w: Partial<Record<Fac, number>>, base: number) => { let s = 0, w0 = 0; for (const f of Object.keys(w) as Fac[]) { s += (w[f] as number) * (100 / lv[f]); w0 += w[f] as number; } return (base * s) / w0; };
  const pt = t(PTW, 12) * (1 + 0.15 * hep), aptt = t(APW, 30) * (1 + 2.2 * hep);
  return { lv, pt, aptt, inr: pt / 12, plt, bt: bleedingTime(plt, fn), hep };
}
