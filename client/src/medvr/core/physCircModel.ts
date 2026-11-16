// Physiology P4: Ossevia's own computed circulation (no drawing, no three.js), shared by the views in physCirc.ts.
// Facts and normal values are benchmarked against Guyton and Hall, 12th ed., ch. 14 to 22 and 24; every curve here is
// computed from these equations, never taken from a figure (owner's copyright rule, 16 Nov 2026).
//   poiseuille()     flow, resistance and Reynolds number of one vessel, two in series or two in parallel.
//   pressureProfile() mean and pulsatile pressure from the aorta to the right atrium (and the foot when standing).
//   windkessel()     the heart model's own ejection fed into an aorta of chosen stiffness: pulse pressure.
//   capillary()      the four Starling forces along one capillary.
//   oedema()         interstitial fluid steady state: filtration, lymph flow and protein washout (the safety factors).
//   localFlow()      muscle blood flow: metabolism, autoregulation, reactive hyperaemia.
//   circ()           the whole circulation: the heart model's cardiac output curve (beat() from physHeartModel.ts, not
//                    changed) meeting a venous return curve (mean systemic filling pressure, resistance to venous return),
//                    with the baroreceptor reflex closing the loop. Used by the baroreceptor, cardiac output and venous
//                    return, heart failure and shock views.
//   renal()          long-term pressure control: renal output curves, the salt intake line and their crossing point.
import { beat, hrFromTone } from './physHeartModel';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- 1. Poiseuille ----------------------------------------------------------------------------------------------------
/** Blood viscosity relative to water from the haematocrit: a teaching fit through Guyton's anchors (about 3 at a
 *  haematocrit of 40%, about 10 at 70%; plasma about 1.5). */
export const viscosityOf = (hct: number) => 1.5 + 25.8 * Math.pow(clamp(hct, 0, 0.8), 3.1);
export type Arr = 'one' | 'series' | 'parallel';
export function poiseuille(p: { dp?: number; r?: number; len?: number; hct?: number; arr?: Arr }) {
  const dp = p.dp ?? 10, r = (p.r ?? 1) / 1000, L = (p.len ?? 10) / 100, eta = viscosityOf(p.hct ?? 0.42) * 0.001;
  const R1 = (8 * eta * L) / (Math.PI * r ** 4); // Pa·s/m³ for one vessel
  const toUnits = (R: number) => R / 133.32 / 6e7; // → mmHg per mL/min
  const arr = p.arr ?? 'one', R = arr === 'series' ? 2 * R1 : arr === 'parallel' ? R1 / 2 : R1;
  const Q = (dp * 133.32) / R; // m³/s
  const qEach = arr === 'parallel' ? Q / 2 : Q; // through each vessel
  const v = qEach / (Math.PI * r * r); // mean velocity, m/s
  const re = (1050 * v * 2 * r) / eta;
  return { flow: Q * 6e7, R: toUnits(R), R1: toUnits(R1), v, re, eta: eta * 1000, peak: 2 * v };
}

// ---- 2. Pressures round the circulation --------------------------------------------------------------------------------
// Seven systemic segments (Guyton's cross-sectional areas, cm²) with teaching shares of the systemic resistance; the share
// for the arterioles is the largest. Heights: the path into the foot of a standing person, cm below the heart.
export const SEG = [
  { key: 'aorta', name: 'Aorta', area: 2.5, r: 0.03, damp: 1, vol: 'arteries', h: [0, 30] },
  { key: 'art', name: 'Small arteries', area: 20, r: 0.12, damp: 0.85, vol: 'arteries', h: [30, 110] },
  { key: 'arteriole', name: 'Arterioles', area: 40, r: 0.5, damp: 0.25, vol: 'microcirculation', h: [110, 117] },
  { key: 'cap', name: 'Capillaries', area: 2500, r: 0.25, damp: 0.02, vol: 'microcirculation', h: [117, 117] },
  { key: 'venule', name: 'Venules', area: 250, r: 0.04, damp: 0, vol: 'veins', h: [117, 110] },
  { key: 'vein', name: 'Small veins', area: 80, r: 0.04, damp: 0, vol: 'veins', h: [110, 30] },
  { key: 'cava', name: 'Venae cavae', area: 8, r: 0.02, damp: 0, vol: 'veins', h: [30, 0] },
] as const;
export const VOLSHARE: Record<string, number> = { arteries: 13, microcirculation: 7, veins: 64, lungs: 9, heart: 7 };
export const MMHG_PER_CM = 0.772; // blood (density 1.05) — so 117 cm below the heart is about +90 mmHg
export type Posture = 'lying' | 'standing' | 'walking';
/** Pressure at fraction x (0 = aortic valve, 1 = right atrium) of the systemic path. */
export function pressureProfile(p: { tone?: number; posture?: Posture; hr?: number }) {
  const tone = p.tone ?? 1, posture = p.posture ?? 'lying';
  const rs = SEG.reduce((a, s) => a + s.r * (s.key === 'arteriole' ? tone : 1), 0);
  const b = beat({ rs, hr: p.hr ?? 72 });
  const pra = 0, drop = b.map - pra, pulse = b.sys - b.dia;
  const pts: { x: number; mean: number; hi: number; lo: number; seg: number }[] = [];
  let cum = 0;
  SEG.forEach((s, i) => {
    const share = (s.r * (s.key === 'arteriole' ? tone : 1)) / rs;
    const next = SEG[i + 1];
    for (let k = 0; k <= 10; k++) {
      const f = k / 10, x = (i + f) / SEG.length;
      const meanFlow = b.map - drop * (cum + share * f);
      const damp = lerp(s.damp, next ? next.damp : 0, f);
      const hcm = lerp(s.h[0], s.h[1], f);
      const hydro = posture === 'lying' ? 0 : MMHG_PER_CM * hcm;
      // walking: the calf pump and the venous valves empty the leg veins, so the venous column is broken up
      const venous = i >= 4 || (i === 3 && f > 0.5);
      const pumped = posture === 'walking' && venous ? Math.min(hydro, 0.2 * hydro) : hydro;
      const add = posture === 'walking' && !venous ? hydro : pumped;
      pts.push({ x, mean: meanFlow + add, hi: meanFlow + add + (pulse * damp * 2) / 3, lo: meanFlow + add - (pulse * damp) / 3, seg: i });
    }
    cum += share;
  });
  const at = (x: number) => { const j = clamp(Math.round(x * (pts.length - 1)), 0, pts.length - 1); return pts[j]; };
  const segOf = (x: number) => SEG[clamp(Math.floor(x * SEG.length), 0, SEG.length - 1)];
  const flowMlS = (b.co * 1000) / 60; // mL/s
  const velocity = (seg: (typeof SEG)[number]) => flowMlS / seg.area; // cm/s
  return { b, pts, at, segOf, velocity, rs, co: b.co };
}
/** Guyton's pulmonary circuit values, scaled with the output (pulmonary artery 25/8, capillaries 7, left atrium 2). */
export const pulmonary = (co: number) => { const k = co / 5; return { pa: [2 + 23 * k, 2 + 6 * k] as [number, number], paMean: 2 + 14 * k, cap: 2 + 5 * k, la: 2 }; };

// ---- 3. Compliance and pulse pressure ---------------------------------------------------------------------------------
const CAO = 1.3, RS = 1.2; // the heart model's own aorta (mL/mmHg) and resistance (mmHg·s/mL)
export function windkessel(p: { comp?: number; sv?: number; hr?: number }) {
  const k = clamp(p.comp ?? 1, 0.15, 2), hr = p.hr ?? 72;
  const b = beat({ hr });
  const q0 = b.qa.map((q) => Math.max(0, q));
  const sv0 = q0.reduce((a, q) => a + q * b.dt, 0), scale = (p.sv ?? sv0) / sv0;
  const C = CAO * k, n = q0.length;
  let P = 90; const out: number[] = new Array(n).fill(0);
  for (let beatN = 0; beatN < 14; beatN++) for (let i = 0; i < n; i++) {
    for (let sub = 0; sub < 4; sub++) P += (b.dt / 4) * (q0[i] * scale - P / RS) / C;
    if (beatN === 13) out[i] = P;
  }
  const sys = Math.max(...out), dia = Math.min(...out), map = out.reduce((a, x) => a + x, 0) / n;
  return { t: b.t, p: out, sys, dia, map, pp: sys - dia, sv: sv0 * scale, C, pwv: 4 / Math.sqrt(k), rr: b.rr, hr };
}
/** Arteries and veins: a straight-line volume–pressure relation each (teaching values: veins hold about three times the
 *  volume and are about 8 times as distensible, so about 24 times as compliant; Guyton's ratio). */
export const VESSEL_C = { arteries: 750 / 100 * 0.25, veins: 750 / 100 * 0.25 * 24 };

// ---- 4. Starling forces along a capillary -----------------------------------------------------------------------------
/** Capillary pressure falls from the arterial to the venous end; the shape (exponent 1.74, a teaching value) puts the mean
 *  at Guyton's 17.3 mmHg for 30 → 10. */
export const KF = 6.67; // mL/min per mmHg, whole body (Guyton)
export function capillary(p: { pa?: number; pv?: number; pip?: number; pif?: number; piif?: number }) {
  const pa = p.pa ?? 30, pv = p.pv ?? 10, pip = p.pip ?? 28, pif = p.pif ?? -3, piif = p.piif ?? 8;
  const pc = (x: number) => pv + (pa - pv) * Math.pow(1 - clamp(x, 0, 1), 1.74);
  const net = (x: number) => pc(x) - pif - (pip - piif);
  const meanPc = pv + (pa - pv) / 2.74;
  const meanNet = meanPc - pif - (pip - piif);
  let turn = -1; for (let i = 0; i <= 200; i++) { if (net(i / 200) <= 0) { turn = i / 200; break; } }
  return { pa, pv, pip, pif, piif, pc, net, meanPc, meanNet, filtration: KF * meanNet, turn };
}

// ---- 5. Oedema and lymph: the interstitial steady state ----------------------------------------------------------------
// Lymph flow rises steeply as the interstitial pressure rises from about −6 towards 0 and levels off above about +2
// (teaching curve: 2 mL/min at −3, about 22 times that at the plateau). Protein that leaks out leaves with the lymph, so
// more lymph flow washes the interstitial protein out. Interstitial volume barely changes while the pressure is
// negative and climbs steeply once it is positive (free fluid: oedema).
const LMAX = 60, LC = -0.717, LW = 0.68;
export const lymphFlow = (pif: number, cap = 1) => (cap * LMAX) / (1 + Math.exp(-(pif - LC) / LW));
export const isfVolume = (pif: number) => (pif <= 0 ? 11 + 0.25 * (pif + 3) : 11.75 + 8 * (1 - Math.exp(-pif / 2.5)));
export function oedema(p: { venous?: number; pip?: number; leak?: number; lymph?: number }) {
  const venous = p.venous ?? 0, pip = p.pip ?? 28, leak = clamp(p.leak ?? 1, 1, 6), cap = clamp(((p.lymph ?? 100) / 100) ** 2, 0.0025, 1);
  const pc = 17.3 + 0.8 * venous; // capillary pressure follows venous pressure closely (teaching share 0.8)
  const kf = KF * leak, sigma = 1 / Math.sqrt(leak); // a leaky wall lets protein through: its reflection falls
  const Jp = 1 * leak; // protein leak, in units that give 8 mmHg at a lymph flow of 2 mL/min when normal
  const piifOf = (L: number) => Math.min(pip * 0.9, (8 * Jp * 2) / Math.max(0.05, L));
  const solve = (pcap: number) => {
    let lo = -8, hi = 8;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2, L = lymphFlow(m, cap), f = kf * (pcap - m - sigma * (pip - piifOf(L)));
      if (f > L) lo = m; else hi = m;
    }
    const pif = (lo + hi) / 2, L = lymphFlow(pif, cap);
    return { pif, L, piif: piifOf(L) };
  };
  const s = solve(pc);
  // the capillary pressure at which the interstitial pressure would reach 0 (the start of free fluid)
  let lo = 0, hi = 120;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (solve(m).pif < 0) lo = m; else hi = m; }
  const pcEdge = (lo + hi) / 2;
  const vol = isfVolume(s.pif), vol0 = isfVolume(-3);
  return { pc, pif: s.pif, lymph: s.L, piif: s.piif, sigma, kf, vol, extra: vol - vol0, margin: pcEdge - pc, pcEdge, oedema: s.pif > 0.05, cap };
}

// ---- 6. Local control of blood flow (skeletal muscle, per 100 g) ------------------------------------------------------
export const MUSCLE_REST = 3.5; // mL/min/100 g (Guyton 3 to 4)
const QMAX_AT100 = 80; // fully dilated muscle at 100 mmHg (Guyton 50 to 80 in strenuous exercise)
/** Steady flow at arterial pressure p for metabolism m (× rest). auto = false: tone held where it was at 100 mmHg. */
export function localFlow(p: number, m: number, auto = true) {
  const target = (P: number) => MUSCLE_REST * m * (1 + 0.15 * (P - 100) / 100);
  let q: number;
  if (!auto) q = target(100) * Math.max(0, (p - 20) / 80);
  else if (p < 70) q = target(70) * Math.max(0, (p - 20) / 50);
  else if (p > 175) q = target(175) * (p / 175) ** 1.5;
  else q = target(p);
  return Math.min(q, (QMAX_AT100 * Math.max(0, p - 20)) / 80);
}
/** Reactive hyperaemia after an occlusion of T seconds: the extra flow about repays the flow missed. */
export function hyperaemia(T: number, m = 1) {
  const q0 = MUSCLE_REST * m, peak = Math.min(7, 1 + 3 * Math.pow(T / 60, 0.3)), tau = T / (peak - 1);
  const at = (t: number) => (t < 0 ? q0 : t < T ? 0 : q0 * (1 + (peak - 1) * Math.exp(-(t - T) / tau)));
  return { q0, peak: peak * q0, tau, at, debt: q0 * T / 60 };
}

// ---- 7. The whole circulation ------------------------------------------------------------------------------------------
// The heart: beat() with hr, emax and rs set by the autonomic drive; its filling ("fill", the lung-vein pressure) is the
// right atrial pressure plus 9 mmHg (a teaching offset standing for the lungs). The vessels: venous return
// = (Pmsf − Pra) / RVR, levelling off when the right atrial pressure falls below −2 mmHg (the great veins collapse).
// Pmsf = 7 mmHg × (blood volume − unstressed volume) / 1000 mL. The unstressed volume is 4000 mL at rest; sympathetic
// venoconstriction shrinks it (maximal drive: 2500 mL, so Pmsf rises about 2.5 times, Guyton ch. 20); venodilation
// (venCap, mL) enlarges it.
export const S0 = 0.15, VG0 = 0.6, LUNG = 9, VU = 4000, COLLAPSE = -2;
export type Drive = { s: number; v: number };
export type CircIn = { vol?: number; heart?: number; rs?: number; venCap?: number; rvr?: number; hrFix?: number };
type Pt = { pra: number; co: number; map: number; sys: number; dia: number; sv: number; edv: number; hr: number };
const PRAS = [-12, -10.5, -9, -7.5, -6, -3, 0, 3, 6, 10, 16, 24];
const CURVES = new Map<string, Pt[]>();
export function heartSet(d: Drive, inp: CircIn) {
  const s = clamp(d.s, 0, 1), v = clamp(d.v, 0, 1);
  return {
    hr: inp.hrFix ?? Math.min(190, Math.round(hrFromTone(s, v) * 2) / 2), // about 180 to 200 at most (Guyton ch. 9)
    emax: Math.round((inp.heart ?? 1) * (1 + 0.9 * (s - S0)) * 40) / 40,
    rs: Math.round((inp.rs ?? 1) * Math.max(0.3, 1 + 0.5 * (s - S0)) * 40) / 40,
  };
}
export function coCurve(d: Drive, inp: CircIn): Pt[] {
  const h = heartSet(d, inp), key = `${h.hr}|${h.emax}|${h.rs}`;
  const hit = CURVES.get(key); if (hit) return hit;
  // Mean pressure is worked out here as output × resistance + right atrial pressure (beat() starts each run from a
  // normal aortic pressure, so at very low outputs its own mean lags behind); beat() still gives the pulse pressure.
  const pts = PRAS.map((pra) => {
    const b = beat({ hr: h.hr, emax: h.emax, rs: h.rs, fill: pra + LUNG });
    const map = Math.max(0, (b.co * 1000 / 60) * RS * h.rs + pra), k = Math.min(1, map / Math.max(1, b.map));
    return { pra, co: b.co, map, sys: map + (b.sys - b.map) * k, dia: Math.max(pra, map - (b.map - b.dia) * k), sv: b.sv, edv: b.edv, hr: h.hr };
  });
  CURVES.set(key, pts); if (CURVES.size > 600) CURVES.delete(CURVES.keys().next().value as string);
  return pts;
}
const interp = (pts: Pt[], pra: number): Pt => {
  const x = clamp(pra, PRAS[0], PRAS[PRAS.length - 1]);
  let i = 0; while (i < pts.length - 2 && pts[i + 1].pra < x) i++;
  const a = pts[i], b = pts[i + 1], f = (x - a.pra) / (b.pra - a.pra);
  const L = (k: keyof Pt) => lerp(a[k], b[k], f);
  return { pra: x, co: Math.max(0, L('co')), map: L('map'), sys: L('sys'), dia: L('dia'), sv: L('sv'), edv: L('edv'), hr: a.hr };
};
export const unstressed = (d: Drive, inp: CircIn) => VU - 1765 * (clamp(d.s, 0, 1) - S0) + (inp.venCap ?? 0);
export const pmsfOf = (d: Drive, inp: CircIn) => Math.max(0, (7 * ((inp.vol ?? 5000) - unstressed(d, inp))) / 1000);
let RVR0 = 0;
export function rvr0() { if (!RVR0) RVR0 = 7 / interp(coCurve({ s: S0, v: VG0 }, {}), 0).co; return RVR0; }
/** The collapse point moves toward 0 as the filling pressure falls, so no filling pressure means no return. */
export const venousReturn = (pra: number, pmsf: number, rvr: number) => Math.max(0, (pmsf - Math.max(pra, COLLAPSE * Math.min(1, pmsf / 7))) / rvr);
export type Eq = Pt & { pmsf: number; rvr: number; fill: number; s: number; v: number; vol: number };
/** Where the cardiac output curve meets the venous return curve, for a given autonomic drive. */
export function equilibrium(d: Drive, inp: CircIn): Eq {
  const pts = coCurve(d, inp), pmsf = pmsfOf(d, inp), rvr = rvr0() * (inp.rvr ?? 1);
  let lo = PRAS[0], hi = PRAS[PRAS.length - 1];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (interp(pts, m).co < venousReturn(m, pmsf, rvr)) lo = m; else hi = m; }
  const e = interp(pts, (lo + hi) / 2);
  return { ...e, pmsf, rvr, fill: e.pra + LUNG, s: d.s, v: d.v, vol: inp.vol ?? 5000 };
}
// The baroreceptor reflex: firing rises with the pressure in the carotid sinus and aortic arch (a sigmoid, most sensitive
// near the normal mean pressure); less firing → more sympathetic and less vagal drive. Gains are teaching values chosen to
// give a gain of about −2 to −3 for small changes (Guyton ch. 1: about −2), to hold the pressure better than the output
// in blood loss, and to leave a 10% loss with little effect (Guyton ch. 24).
let MAP0 = 0;
export function map0() { if (!MAP0) MAP0 = equilibrium({ s: S0, v: VG0 }, {}).map; return MAP0; }
export const firing = (p: number) => 1 / (1 + Math.exp(-(p - map0()) / 50));
export const KS = 1.0, KV = 0.6;
export const driveOf = (u: number): Drive => ({ s: clamp(S0 + KS * u, 0, 1), v: clamp(VG0 - KV * u, 0, 1) });
/** The drive the brainstem asks for at a mean pressure p (u: −1..1 from the baroreceptors, positive = more sympathetic),
 *  plus the CNS ischaemic response below 60 mmHg (up to 2 more at 20 mmHg; Guyton ch. 18: strongest at 15 to 20 mmHg). */
export const wantedDrive = (p: number, sense = 0, cns = true) => 2 * (0.5 - firing(p + sense)) + (cns ? 2 * clamp((60 - p) / 40, 0, 1) : 0);
/** The equilibrium for reflex output u, interpolated between drive steps of 0.05 so a time course needs few new curves. */
export function eqU(u: number, inp: CircIn): Eq {
  const q = 0.05, a = Math.floor(u / q) * q, f = (u - a) / q;
  const e0 = equilibrium(driveOf(a), inp); if (f < 1e-6) return e0;
  const e1 = equilibrium(driveOf(a + q), inp), L = (x: number, y: number) => lerp(x, y, f);
  return { ...e0, pra: L(e0.pra, e1.pra), co: L(e0.co, e1.co), map: L(e0.map, e1.map), sys: L(e0.sys, e1.sys), dia: L(e0.dia, e1.dia), sv: L(e0.sv, e1.sv), edv: L(e0.edv, e1.edv), hr: Math.round(L(e0.hr, e1.hr)), pmsf: L(e0.pmsf, e1.pmsf), fill: L(e0.fill, e1.fill), s: L(e0.s, e1.s), v: L(e0.v, e1.v) };
}
/** u: reflex output. sense: how much the sinus pressure differs from the mean pressure (pressing on the carotid sinus). */
export function reflexSteady(inp: CircIn, opts: { sense?: number; on?: boolean; uMax?: number } = {}) {
  if (opts.on === false) return { u: 0, eq: eqU(0, inp) };
  let lo = -1, hi = opts.uMax ?? 2.2;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2, e = eqU(m, inp);
    if (wantedDrive(e.map, opts.sense ?? 0) > m) lo = m; else hi = m;
  }
  const u = (lo + hi) / 2;
  return { u, eq: eqU(u, inp) };
}
/** One step toward the reflex steady state from u (used for time courses). */
export function reflexStep(inp: CircIn, u: number, k: number, sense = 0, uMax = 2.2) {
  const e = eqU(u, inp), want = clamp(wantedDrive(e.map, sense), -1, uMax);
  return { u: u + (want - u) * k, eq: e };
}
/** Cardiac output curve and venous return curve as points, for a graph. */
export function curves(d: Drive, inp: CircIn) {
  const pts = coCurve(d, inp), pmsf = pmsfOf(d, inp), rvr = rvr0() * (inp.rvr ?? 1);
  const co: [number, number][] = [], vr: [number, number][] = [];
  for (let x = -6; x <= 16.001; x += 0.5) { co.push([x, interp(pts, x).co]); if (x <= pmsf + 0.25) vr.push([x, venousReturn(x, pmsf, rvr)]); }
  return { co, vr, pmsf };
}

// ---- 8. Long-term pressure control by the kidneys -----------------------------------------------------------------------
// Renal output of salt and water against arterial pressure (× normal intake). Acute curve: output ≈ ((P − 50)/50)^1.7
// (zero near 50 mmHg, 6 to 7 times normal at 200). Chronic curves (teaching): output = 2^((P − P0)/k); with the
// renin–angiotensin system working the curve is very steep (k small): salt hardly moves the pressure.
export const KIDNEY: Record<string, { name: string; p0: number; k: number }> = {
  normal: { name: 'Normal kidneys, renin–angiotensin system working', p0: 100, k: 3 },
  fixed: { name: 'Angiotensin cannot change (held at its usual level)', p0: 100, k: 12 },
  ace: { name: 'ACE inhibitor (angiotensin kept low)', p0: 90, k: 10 },
  mass: { name: 'Two thirds of the kidney tissue lost', p0: 100, k: 16 },
  shift: { name: 'Kidneys that need a higher pressure (narrowed renal arteries, aldosterone excess)', p0: 130, k: 3 },
};
export const acuteOutput = (p: number) => (p <= 50 ? 0 : Math.pow((p - 50) / 50, 1.7));
export const chronicOutput = (p: number, kid = 'normal') => { const K = KIDNEY[kid] ?? KIDNEY.normal; return Math.pow(2, (p - K.p0) / K.k); };
export const renalPressure = (intake: number, kid = 'normal') => { const K = KIDNEY[kid] ?? KIDNEY.normal; return K.p0 + K.k * Math.log2(Math.max(0.05, intake)); };
/** Day-by-day course after a change: the pressure moves to the new crossing point with a time constant of about 2 days;
 *  raising the peripheral resistance alone lifts the pressure at once, then the kidneys excrete until it is back. */
export function renalCourse(p: { intake?: number; kidney?: string; tpr?: number }) {
  const before = renalPressure(1, p.kidney), after = renalPressure(p.intake ?? 1, p.kidney), tpr = p.tpr ?? 1;
  const pts: [number, number][] = [];
  for (let d = -2; d <= 14.001; d += 0.25) {
    if (d < 0) { pts.push([d, before]); continue; }
    const salt = after + (before - after) * Math.exp(-d / 2);
    const resist = tpr === 1 ? 0 : before * (tpr - 1) * 0.9 * Math.exp(-d / 1.5); // the jump, then pressure natriuresis
    pts.push([d, salt + resist]);
  }
  return { before, after, pts };
}

// ---- 9. Heart failure: seconds (reflexes) to days (the kidneys keep salt and water) ------------------------------------
// The kidneys keep salt and water while the mean pressure is below normal (renal output 2^((P − P0)/3) of intake, the steep
// chronic curve of section 8) and lose it when above; each day the blood volume changes by up to 500 mL. With a heart that
// is not too weak the volume settles where the pressure is normal again (compensated failure); with a very weak heart the
// pressure never gets back, so the volume keeps rising (decompensated). Lung capillary pressure ≈ lung-vein pressure + 1;
// above about 28 mmHg fluid floods the lungs (Guyton ch. 22 and 38). Teaching rates; the shape follows Guyton ch. 22.
export type FailTreat = 'none' | 'inotrope' | 'diuretic';
export const VOL_MAX = 8000;
export function failureCourse(p: { heart?: number; treat?: FailTreat; treatDay?: number; days?: number }) {
  const heart = p.heart ?? 0.4, days = p.days ?? 14, td = p.treatDay ?? 7, treat = p.treat ?? 'none';
  const P0 = map0();
  const pts: { day: number; vol: number; map: number; co: number; pra: number; lung: number; hr: number; u: number }[] = [];
  const push = (day: number, vol: number, r: { u: number; eq: Eq }) => pts.push({ day, vol, map: r.eq.map, co: r.eq.co, pra: r.eq.pra, lung: r.eq.fill + 1, hr: r.eq.hr, u: r.u });
  push(-1, 5000, reflexSteady({}));
  const acute = reflexSteady({ heart }, { on: false }); push(0, 5000, acute);
  let vol = 5000;
  for (let d = 0; d <= days; d += 0.5) {
    const on = d >= td && treat !== 'none';
    const h = on && treat === 'inotrope' ? Math.min(1, heart * 1.6) : heart;
    const r = reflexSteady({ heart: h, vol });
    if (d > 0) push(d, vol, r);
    const out = Math.pow(2, (r.eq.map - P0) / 3);
    vol = clamp(vol + 0.5 * (clamp(500 * (1 - out), -500, 500) - (on && treat === 'diuretic' ? 700 : 0)), 4200, VOL_MAX);
  }
  const last = pts[pts.length - 1], prev = pts[pts.length - 3];
  return { pts, acute: acute.eq, last, decompensated: last.vol >= VOL_MAX - 50 || last.vol - prev.vol > 60, lungFlood: last.lung > 28 };
}

// ---- 10. Haemorrhagic shock: minutes to hours -------------------------------------------------------------------------
// Compensation: the reflexes (seconds), fluid drawn in from the tissues and kept by the kidneys (an hour or more: 0.25% of
// the deficit a minute here). Deterioration: when the mean pressure is low the heart muscle is under-perfused and weakens
// (damage grows faster the lower the pressure, and once it passes about half it feeds itself: irreversible), the vasomotor
// centre fails below about 40 mmHg, and damaged capillaries leak plasma. Teaching rates chosen so that, as in Guyton ch. 24,
// a 10% loss does little, about 30% recovers on its own, about 40% goes on to death in hours unless blood is given in
// time, and transfusion after the irreversible point fails.
// Other causes change the circulation in their own way (teaching sizes, Guyton ch. 24): burns lose plasma, so the blood
// thickens (higher resistance to venous return); a weak heart (cardiogenic); septic shock widens arterioles and veins and
// lets plasma leak, while arteriovenous shunting lowers the resistance to venous return; anaphylaxis pools blood in widened
// veins and leaks plasma; neurogenic shock loses vasomotor tone altogether, so the veins slacken and no reflex can act.
export type ShockCause = 'haemorrhage' | 'plasma' | 'cardiogenic' | 'septic' | 'anaphylactic' | 'neurogenic';
export function shockStart(cause: ShockCause, loss: number, sev: number): { inp: CircIn; reflex: boolean } {
  const L = clamp(loss, 0, 60) / 100, k = clamp(sev, 0, 1);
  switch (cause) {
    case 'plasma': return { inp: { vol: 5000 * (1 - L), rvr: 1 + 1.5 * L }, reflex: true };
    case 'cardiogenic': return { inp: { heart: 1 - 0.9 * k }, reflex: true };
    case 'septic': return { inp: { vol: 5000 - 500 * k, rs: 1 - 0.55 * k, venCap: 1000 * k, rvr: 1 - 0.3 * k }, reflex: true };
    case 'anaphylactic': return { inp: { vol: 5000 - 600 * k, rs: 1 - 0.5 * k, venCap: 1300 * k }, reflex: true };
    case 'neurogenic': return { inp: { venCap: 250 * k }, reflex: false };
    default: return { inp: { vol: 5000 * (1 - L) }, reflex: true };
  }
}
export function shockCourse(p: { cause?: ShockCause; loss?: number; sev?: number; minutes?: number; reflex?: boolean; transfuse?: number }) {
  const cause = p.cause ?? 'haemorrhage', T = p.minutes ?? 240, tx = p.transfuse ?? -1;
  const st = shockStart(cause, p.loss ?? 30, p.sev ?? 0.65), base = st.inp, reflexOn = p.reflex !== false && st.reflex;
  let vol = base.vol ?? 5000, u = reflexOn ? 0 : -S0 / KS, dmg = 0, vmf = 0, deadAt = -1, irrevAt = -1;

  const pts: { t: number; map: number; co: number; hr: number; vol: number; heart: number; vmf: number; u: number }[] = [];
  const e0 = reflexSteady({}).eq; pts.push({ t: -5, map: e0.map, co: e0.co, hr: e0.hr, vol: 5000, heart: 1, vmf: 0, u: 0 });
  for (let t = 0; t <= T; t += 2) {
    if (tx >= 0 && t === Math.round(tx / 2) * 2) vol = Math.max(vol, 5000 + (base.venCap ?? 0));
    const heart = Math.max(0.05, Math.round((base.heart ?? 1) * (1 - dmg) * 20) / 20);
    const inp: CircIn = { ...base, vol, heart };
    if (deadAt >= 0) { pts.push({ t, map: 0, co: 0, hr: 0, vol, heart, vmf, u }); continue; }
    // the reflexes settle within seconds, so each 2-minute step uses their steady state; vasomotor failure caps them
    const r = reflexOn ? reflexSteady(inp, { uMax: 2.2 * (1 - vmf) }) : { u, eq: eqU(u, inp) };
    u = r.u;
    const e = r.eq;
    pts.push({ t, map: e.map, co: e.co, hr: e.hr, vol, heart, vmf, u });
    if (e.map < 25 || e.co < 1.3) { deadAt = t; continue; } // too little flow to keep the brain and heart alive
    // the heart's own blood supply fails below about 58 mmHg, and sooner when the output is very low (teaching values)
    const low = clamp(Math.max((58 - e.map) / 58, (2.4 - e.co) / 4), 0, 1);
    dmg = clamp(dmg + 2 * (0.04 * low * (1 + 4 * dmg) + (dmg > 0.45 ? 0.006 : 0)), 0, 1);
    if (dmg > 0.45 && irrevAt < 0) irrevAt = t;
    if (e.map < 40) vmf = clamp(vmf + 2 * 0.01 * (40 - e.map) / 40, 0, 0.9);
    vol += 2 * (0.0025 * Math.max(0, 5000 - vol) * (1 - dmg) - 0.004 * dmg * vol - (cause === 'septic' || cause === 'anaphylactic' ? 1.5 * (p.sev ?? 0.65) : 0));
  }
  const end = pts[pts.length - 1];
  const stage: 'nonprogressive' | 'progressive' | 'irreversible' = irrevAt >= 0 ? 'irreversible' : deadAt >= 0 || dmg > 0.1 ? 'progressive' : 'nonprogressive';
  return { pts, deadAt, irrevAt, stage, end };
}

// ---- 11. The baroreceptor reflex second by second ---------------------------------------------------------------------
// Standing up pools blood in the legs (teaching 400 mL, given as extra venous capacity); a bleed of 500 mL (10%);
// pressing on the carotid sinus makes it read 40 mmHg higher than the real pressure. The reflex acts within a second or two
// and settles in about 10 to 20 s (time constant 4 s here; Guyton ch. 18).
export type BaroEvent = 'stand' | 'bleed' | 'press' | 'transfuse';
export function baroCourse(p: { event?: BaroEvent; reflex?: boolean; seconds?: number }) {
  const ev = p.event ?? 'stand', on = p.reflex !== false, T = p.seconds ?? 60, t0 = 5;
  const inpOf = (t: number): CircIn => (t < t0 ? {} : ev === 'stand' ? { venCap: 400 } : ev === 'bleed' ? { vol: 4500 } : ev === 'transfuse' ? { vol: 6000 } : {});
  const senseOf = (t: number) => (ev === 'press' && t >= t0 && t < t0 + 30 ? 40 : 0);
  let u = reflexSteady({}).u;
  const pts: { t: number; map: number; co: number; hr: number; pra: number; u: number; firing: number }[] = [];
  for (let t = 0; t <= T; t += 1) {
    const inp = inpOf(t), e = eqU(u, inp);
    pts.push({ t, map: e.map, co: e.co, hr: e.hr, pra: e.pra, u, firing: firing(e.map + senseOf(t)) });
    if (on) u += (clamp(wantedDrive(e.map, senseOf(t), false), -1, 2.2) - u) * 0.22;
  }
  return { pts, t0, before: pts[0], low: pts.reduce((a, x) => (Math.abs(x.map - pts[0].map) > Math.abs(a.map - pts[0].map) ? x : a), pts[0]), end: pts[pts.length - 1] };
}
