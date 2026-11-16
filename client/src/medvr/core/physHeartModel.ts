// Physiology P3: Ossevia's own computed heart (no drawing, no three.js), shared by the heart views in physHeart.ts.
// Facts and normal values are benchmarked against Guyton and Hall, 12th ed., ch. 9 to 13, 21 and 23; every curve here is
// computed from these equations, not taken from a figure.
//   beat()        one steady-state heartbeat: a time-varying elastance left ventricle, a compliant left atrium filled from
//                 the lung veins, mitral and aortic valves (narrowed or leaking on request), and a two-element aorta
//                 (windkessel). Gives pressures, volumes, flows, valve events, heart sounds and the summary numbers.
//   ecgStrip()    a synthetic ECG (lead II) for a rhythm, summed from P, QRS and T waves placed beat by beat.
//   cardiacAp()   ventricular and sinus-node action potentials (shapes set by phase, timed by the heart rate).
//   coronary()    phasic left and right coronary flow, a stenosis and the metabolic demand (autoregulation).

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---- the beat --------------------------------------------------------------------------------------------------------
export type BeatIn = { hr?: number; fill?: number; rs?: number; emax?: number; avNarrow?: number; mvNarrow?: number; ar?: number; mr?: number; pr?: number };
export type Beat = {
  rr: number; dt: number; t: number[]; plv: number[]; pao: number[]; pla: number[]; vlv: number[]; qa: number[]; qm: number[]; act: number[];
  edv: number; esv: number; sv: number; fwd: number; regurg: number; ef: number; sys: number; dia: number; map: number; co: number;
  lvedp: number; laMean: number; laMax: number; avGrad: number; mvGrad: number; work: number;
  s1: number; s2: number; aoOpen: number; mvOpen: number; qrs: number;
};
const V0 = 10, EMAX = 3.5, EDA = 0.25, EDB = 0.036, RS = 1.2, CAO = 1.3, RAV = 0.004, RMV = 0.006, CLA = 3, RPV = 0.04, VLA0 = 20;
const BEAT_CACHE = new Map<string, Beat>();
export function beat(p: BeatIn = {}): Beat {
  const key = JSON.stringify(p);
  const hit = BEAT_CACHE.get(key); if (hit) return hit;
  const hr = clamp(p.hr ?? 72, 25, 220), rr = 60 / hr, k = Math.sqrt(rr / 0.833);
  const Tp = 0.17 * k, Tr = 0.13 * k, pr = p.pr ?? 0.16, qrs = pr + 0.02; // ventricles start just after the R wave
  const emax = EMAX * (p.emax ?? 1), rs = RS * (p.rs ?? 1), rav = RAV * (p.avNarrow ?? 1), rmv = RMV * (p.mvNarrow ?? 1);
  const ar = 0.006 * (p.ar ?? 0), mr = 0.02 * (p.mr ?? 0), fill = p.fill ?? 9;
  const dt = 0.0005, beats = 8, N = Math.round((beats * rr) / dt);
  let V = 110, Pao = 90, Vla = 50;
  const o: Beat = { rr, dt: 0.002, t: [], plv: [], pao: [], pla: [], vlv: [], qa: [], qm: [], act: [], edv: 0, esv: 0, sv: 0, fwd: 0, regurg: 0, ef: 0, sys: 0, dia: 0, map: 0, co: 0, lvedp: 0, laMean: 0, laMax: 0, avGrad: 0, mvGrad: 0, work: 0, s1: 0, s2: 0, aoOpen: 0, mvOpen: 0, qrs };
  let fwd = 0, back = 0, prevQm = 0, prevQa = 0, mvGradSum = 0, mvGradN = 0, work = 0, prevV = V;
  for (let i = 0; i < N; i++) {
    const t = i * dt, tb = t % rr, tv = (tb - qrs + rr) % rr;
    const e = tv < Tp ? 0.5 * (1 - Math.cos((Math.PI * tv) / Tp)) : tv < Tp + Tr ? 0.5 * (1 + Math.cos((Math.PI * (tv - Tp)) / Tr)) : 0;
    const ta = tb - 0.04, ea = ta >= 0 && ta < 0.1 ? Math.sin((Math.PI * ta) / 0.1) ** 2 : 0; // atrial contraction after the P wave
    const Pla = (Vla - VLA0) / CLA + 5 * ea;
    const Plv = e * emax * (V - V0) + (1 - e) * EDA * (Math.exp(EDB * (V - V0)) - 1);
    const Qm = Pla > Plv ? (Pla - Plv) / rmv : -((Plv - Pla) * mr) / rmv;
    const Qa = Plv > Pao ? (Plv - Pao) / rav : -((Pao - Plv) * ar) / rav;
    const Qpv = (fill - Pla) / RPV;
    V += dt * (Qm - Qa); Pao += dt * (Qa - Pao / rs) / CAO; Vla += dt * (Qpv - Qm);
    if (i >= N - Math.round(rr / dt)) {
      if (Qa > 0) fwd += Qa * dt;
      if (Qm < 0) back += -Qm * dt; if (Qa < 0) back += -Qa * dt;
      if (Qm > 0 && Plv < Pla) { mvGradSum += Pla - Plv; mvGradN++; }
      work += Plv * (V - prevV);
      // valve events (the last beat): S1 when mitral forward flow stops, S2 when aortic forward flow stops
      if (prevQm > 0 && Qm <= 0 && tb > 0.05 && tb < qrs + 0.12) o.s1 = tb; // the last mitral closure before ejection
      if (prevQa <= 0 && Qa > 0) o.aoOpen = tb;
      if (prevQa > 0 && Qa <= 0) o.s2 = tb;
      if (prevQm <= 0 && Qm > 0 && tb > qrs + 0.1) o.mvOpen = tb;
      if (i % 4 === 0) { o.t.push(tb); o.plv.push(Plv); o.pao.push(Pao); o.pla.push(Pla); o.vlv.push(V); o.qa.push(Qa); o.qm.push(Qm); o.act.push(e); }
    }
    prevQm = Qm; prevQa = Qa; prevV = V;
  }
  // the samples run from one beat-time to the next; order them by time within the beat
  o.s1 = Math.max(o.s1, qrs + 0.01); // S1 marks the start of ventricular contraction
  const idx = o.t.map((_, i) => i).sort((a, b) => o.t[a] - o.t[b]);
  for (const kk of ['t', 'plv', 'pao', 'pla', 'vlv', 'qa', 'qm', 'act'] as const) { const src = o[kk]; o[kk] = idx.map((i) => src[i]); }
  o.edv = Math.max(...o.vlv); o.esv = Math.min(...o.vlv); o.sv = o.edv - o.esv; o.fwd = fwd; o.regurg = back; o.ef = o.sv / o.edv;
  o.sys = Math.max(...o.pao); o.dia = Math.min(...o.pao); o.map = o.pao.reduce((a, b) => a + b, 0) / o.pao.length; o.co = (fwd * hr) / 1000;
  o.lvedp = o.plv[o.t.findIndex((x) => x >= qrs - 0.005)] ?? 0; o.laMean = o.pla.reduce((a, b) => a + b, 0) / o.pla.length; o.laMax = Math.max(...o.pla);
  o.avGrad = Math.max(0, ...o.plv.map((v, i) => (o.qa[i] > 0 ? v - o.pao[i] : 0)));
  o.mvGrad = mvGradN ? mvGradSum / mvGradN : 0; o.work = -work; // mmHg·mL round the loop
  BEAT_CACHE.set(key, o); if (BEAT_CACHE.size > 120) BEAT_CACHE.delete(BEAT_CACHE.keys().next().value as string);
  return o;
}
export const at = (b: Beat, tb: number) => clamp(Math.round(((tb % b.rr) + b.rr) % b.rr / b.dt), 0, b.t.length - 1);
export const mmHgmL_J = 1.333e-4;
export const ESPVR = (v: number, emaxMul = 1) => EMAX * emaxMul * (v - V0);
export const EDPVR = (v: number) => EDA * (Math.exp(EDB * (v - V0)) - 1);
export function phaseOf(b: Beat, tb: number) {
  const t = ((tb % b.rr) + b.rr) % b.rr;
  if (t >= b.s1 && t < b.aoOpen) return 'Isovolumic contraction: both valves shut, pressure rises fast';
  if (t >= b.aoOpen && t < b.s2) return 'Ejection: the aortic valve is open and blood leaves';
  if (t >= b.s2 && t < b.mvOpen) return 'Isovolumic relaxation: both valves shut, pressure falls';
  if (t >= b.mvOpen && t < b.mvOpen + 0.12) return 'Rapid filling: the mitral valve has opened';
  if (t >= 0.04 && t < 0.14) return 'Atrial contraction: the atria top up the ventricle';
  if (t >= 0.14 && t < b.s1) return 'End of diastole: the ventricle is full and its contraction is starting';
  return 'Slow filling (diastasis)';
}

// ---- the ECG ---------------------------------------------------------------------------------------------------------
type Ev = { kind: 'P' | 'QRS' | 'T' | 'F'; t: number; amp?: number; wide?: number; neg?: boolean };
const g = (x: number, c: number, w: number) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));
function qrsAt(x: number, t0: number, amp = 1, wide = 1) {
  return amp * (-0.1 * g(x, t0 - 0.02 * wide, 0.008 * wide) + 1.2 * g(x, t0, 0.01 * wide) - 0.25 * g(x, t0 + 0.022 * wide, 0.01 * wide));
}
export const qtOf = (rr: number) => 0.4 * Math.sqrt(rr); // QT shortens with rate (Bazett-type teaching rule)
export type Rhythm = 'sinus' | 'tachy' | 'brady' | 'af' | 'flutter' | 'av1' | 'wenck' | 'chb' | 'pvc' | 'vt' | 'vf';
export const RHYTHMS: Record<Rhythm, { name: string }> = {
  sinus: { name: 'Normal sinus rhythm' }, tachy: { name: 'Sinus tachycardia' }, brady: { name: 'Sinus bradycardia' },
  af: { name: 'Atrial fibrillation' }, flutter: { name: 'Atrial flutter (2 to 1)' }, av1: { name: 'First-degree heart block' },
  wenck: { name: 'Second-degree heart block (Wenckebach)' }, chb: { name: 'Complete (third-degree) heart block' },
  pvc: { name: 'Ventricular ectopic beats' }, vt: { name: 'Ventricular tachycardia' }, vf: { name: 'Ventricular fibrillation' },
};
const rnd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
/** Events of a rhythm over T seconds. hr sets sinus rhythms; pr the PR interval. */
export function rhythmEvents(r: Rhythm, T: number, hr = 75, pr = 0.16, wide = 1): Ev[] {
  const ev: Ev[] = [];
  const sinus = (rate: number, prI: number) => { for (let t = 0.2; t < T; t += 60 / rate) { ev.push({ kind: 'P', t }); ev.push({ kind: 'QRS', t: t + prI, wide }); ev.push({ kind: 'T', t: t + prI + qtOf(60 / rate) - 0.08 + 0.04 * (wide - 1), amp: wide > 1.2 ? -0.8 : 1 }); } };
  switch (r) {
    case 'sinus': sinus(hr, pr); break;
    case 'tachy': sinus(125, 0.14); break;
    case 'brady': sinus(45, 0.17); break;
    case 'av1': sinus(70, 0.32); break;
    case 'af': { let t = 0.25, i = 0; while (t < T) { ev.push({ kind: 'QRS', t }); ev.push({ kind: 'T', t: t + 0.28, amp: 0.6 }); t += 0.42 + 0.5 * rnd(i++, 3); } break; }
    case 'flutter': { for (let t = 0.1; t < T; t += 0.2) ev.push({ kind: 'F', t }); for (let t = 0.27; t < T; t += 0.4) { ev.push({ kind: 'QRS', t }); ev.push({ kind: 'T', t: t + 0.26, amp: 0.5 }); } break; }
    case 'wenck': { const prs = [0.16, 0.26, 0.32]; let t = 0.2, i = 0; while (t < T) { ev.push({ kind: 'P', t }); const k = i % 4; if (k < 3) { ev.push({ kind: 'QRS', t: t + prs[k] }); ev.push({ kind: 'T', t: t + prs[k] + 0.3 }); } t += 0.8; i++; } break; }
    case 'chb': { for (let t = 0.15; t < T; t += 0.75) ev.push({ kind: 'P', t }); for (let t = 0.5; t < T; t += 60 / 35) { ev.push({ kind: 'QRS', t, wide: 2.4, amp: 0.9 }); ev.push({ kind: 'T', t: t + 0.42, amp: -0.7 }); } break; }
    case 'pvc': { let t = 0.2, i = 0; while (t < T) { if (i % 4 === 3) { const e = t - 0.3; ev.push({ kind: 'QRS', t: e, wide: 2.6, amp: 1.1, neg: true }); ev.push({ kind: 'T', t: e + 0.36, amp: 0.9 }); t += 0.8 * 1.25; } else { ev.push({ kind: 'P', t }); ev.push({ kind: 'QRS', t: t + 0.16 }); ev.push({ kind: 'T', t: t + 0.46 }); t += 0.8; } i++; } break; }
    case 'vt': { for (let t = 0.15; t < T; t += 60 / 180) { ev.push({ kind: 'QRS', t, wide: 2.8, amp: 1.2 }); ev.push({ kind: 'T', t: t + 0.18, amp: -0.8 }); } break; }
    case 'vf': break;
  }
  return ev;
}
export function ecgValue(r: Rhythm, ev: Ev[], x: number) {
  let y = 0;
  for (const e of ev) {
    if (Math.abs(x - e.t) > 0.5) continue;
    if (e.kind === 'P') y += 0.15 * g(x, e.t + 0.045, 0.018);
    else if (e.kind === 'QRS') y += (e.neg ? -1 : 1) * qrsAt(x, e.t + 0.03 * (e.wide ?? 1), e.amp ?? 1, e.wide ?? 1);
    else if (e.kind === 'T') y += 0.3 * (e.amp ?? 1) * g(x, e.t, 0.045);
    else if (e.kind === 'F') { const u = (x - e.t) / 0.2; if (u >= 0 && u < 1) y += -0.2 * (u < 0.8 ? u / 0.8 : (1 - u) / 0.2) + 0.08; }
  }
  if (r === 'af') y += 0.05 * Math.sin(x * 37) * Math.sin(x * 23 + 1) + 0.03 * Math.sin(x * 51 + 2);
  if (r === 'vf') y += (0.45 + 0.25 * Math.sin(x * 1.3)) * (Math.sin(x * 29) + 0.6 * Math.sin(x * 41 + 1) + 0.4 * Math.sin(x * 17 + 2)) / 2;
  return y;
}
export function ecgStrip(r: Rhythm, T = 6, hr = 75, pr = 0.16, step = 0.004, wide = 1) {
  const ev = rhythmEvents(r, T, hr, pr, wide), pts: [number, number][] = [];
  for (let x = 0; x <= T + 1e-9; x += step) pts.push([x, ecgValue(r, ev, x)]);
  const q = ev.filter((e) => e.kind === 'QRS').map((e) => e.t), p = ev.filter((e) => e.kind === 'P').map((e) => e.t);
  const rrs = q.slice(1).map((t, i) => t - q[i]);
  const vRate = rrs.length ? 60 / (rrs.reduce((a, b) => a + b, 0) / rrs.length) : 0;
  const aRate = r === 'flutter' ? 300 : r === 'af' ? 400 : p.length > 1 ? 60 / ((p[p.length - 1] - p[0]) / (p.length - 1)) : 0;
  const irregular = rrs.length > 2 && Math.max(...rrs) - Math.min(...rrs) > 0.12;
  return { pts, ev, vRate, aRate, irregular };
}
/** One lead's QRS for a mean frontal axis (degrees): the projection of the mean vector onto the lead. */
export const LEADS: [string, number][] = [['I', 0], ['II', 60], ['III', 120], ['aVR', -150], ['aVL', -30], ['aVF', 90]];
export const leadNet = (axis: number, lead: number, mag = 1.5) => mag * Math.cos(((axis - lead) * Math.PI) / 180);

// ---- cardiac action potentials ---------------------------------------------------------------------------------------
/** Ventricular muscle: rest −90, upstroke to +20, notch, plateau, repolarisation. t in s since the upstroke. */
export function ventricularAp(t: number, rr: number) {
  const apd = 0.3 * Math.sqrt(rr / 0.833); // the plateau shortens at fast rates
  if (t < 0) return -90;
  if (t < 0.002) return -90 + 110 * (t / 0.002);
  if (t < 0.012) return 20 - 15 * ((t - 0.002) / 0.01);
  if (t < apd - 0.08) return 5 - 12 * ((t - 0.012) / (apd - 0.092));
  if (t < apd) { const u = (t - (apd - 0.08)) / 0.08; return -7 - 83 * (0.5 - 0.5 * Math.cos(Math.PI * u)); }
  return -90;
}
export function ventricularPhase(t: number, rr: number) {
  const apd = 0.3 * Math.sqrt(rr / 0.833);
  if (t < 0 || t >= apd) return { n: 4, text: 'Phase 4, rest: potassium leak channels hold it near −90 mV', ions: { na: 0, ca: 0, k: 0.3 } };
  if (t < 0.002) return { n: 0, text: 'Phase 0, upstroke: fast sodium channels open', ions: { na: 1, ca: 0, k: 0 } };
  if (t < 0.012) return { n: 1, text: 'Phase 1, notch: sodium channels close, a brief potassium outflow', ions: { na: 0.1, ca: 0.3, k: 0.6 } };
  if (t < apd - 0.08) return { n: 2, text: 'Phase 2, plateau: slow calcium (L-type) channels let calcium in while potassium leaves slowly', ions: { na: 0, ca: 0.8, k: 0.4 } };
  return { n: 3, text: 'Phase 3, repolarisation: calcium channels close and potassium channels open fully', ions: { na: 0, ca: 0.1, k: 1 } };
}
/** Sinus node: slow diastolic depolarisation from about −60 to threshold (−40), a calcium upstroke, repolarisation. */
export function sinusAp(t: number, rr: number, mdp = -60) {
  const up = 0.05, rep = 0.15, dia = Math.max(0.05, rr - up - rep), tt = ((t % rr) + rr) % rr;
  if (tt < dia) return mdp + (-40 - mdp) * (tt / dia);
  if (tt < dia + up) return -40 + 50 * ((tt - dia) / up);
  return 10 - (10 - mdp) * ((tt - dia - up) / rep);
}
export function sinusPhase(t: number, rr: number) {
  const up = 0.05, rep = 0.15, dia = Math.max(0.05, rr - up - rep), tt = ((t % rr) + rr) % rr;
  if (tt < dia) return { text: 'Slow depolarisation: sodium leaks in (the "funny" current), then calcium channels begin to open', ions: { na: 0.5, ca: 0.2, k: 0.1 } };
  if (tt < dia + up) return { text: 'Upstroke: slow calcium channels open (there are no working fast sodium channels at this voltage)', ions: { na: 0, ca: 1, k: 0 } };
  return { text: 'Repolarisation: potassium channels open', ions: { na: 0, ca: 0, k: 1 } };
}
/** Heart rate from the autonomic drive (0..1 each). */
export const hrFromTone = (symp: number, vagal: number) => clamp(100 + 110 * symp - 70 * vagal, 25, 210);

// ---- coronary flow ---------------------------------------------------------------------------------------------------
// Left coronary flow is squeezed in systole (driving pressure = aortic − 0.9 × LV pressure); right flow much less (× 0.3).
// Demand: the arterioles dilate to deliver what the muscle needs, down to a quarter of their resting resistance. A stenosis
// adds resistance that grows with the fourth power of the narrowing.
export function coronary(b: Beat, demand: number, stenosis: number) {
  const RL = 23, RR = 105; // mmHg·s/mL at rest (teaching values giving about 225 mL/min in all)
  const drive = (k: number) => b.t.map((_, i) => Math.max(0, b.pao[i] - k * b.plv[i]));
  const dL = drive(0.9), dR = drive(0.3);
  const meanL = dL.reduce((a, c) => a + c, 0) / dL.length, meanR = dR.reduce((a, c) => a + c, 0) / dR.length;
  const restL = meanL / RL; // mL/s
  const need = restL * demand;
  const s = clamp(stenosis, 0, 0.99), rSten = 0.0009 * RL * (1 / Math.pow(1 - s, 4) - 1); // a 70% narrowing limits exercise flow, 90% resting flow
  const rMin = RL / 4.5;
  const maxL = meanL / (rMin + rSten);
  const gotL = Math.min(need, maxL);
  const scale = gotL / Math.max(1e-6, restL);
  const lca = b.t.map((t, i) => [t, (dL[i] / RL) * scale * 60] as [number, number]);
  const rca = b.t.map((t, i) => [t, (dR[i] / RR) * Math.min(demand, 4.5) * 60] as [number, number]);
  return { lca, rca, restTotal: (restL + meanR / RR) * 60, leftNow: gotL * 60, leftNeed: need * 60, leftMax: maxL * 60, ischaemic: maxL < need * 0.98 };
}
