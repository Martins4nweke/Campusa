// Physiology P2, nerve (Guyton and Hall, 12th ed., ch. 5 and 7, for facts and normal values only; all wording, drawings
// and graphs are Ossevia's own).
//   mode 'ap'          the action potential from the Hodgkin–Huxley equations (sped up to a millisecond spike and shown on
//                      Guyton's nerve scale: rest −90 mV, peak about +35 mV), with the sodium and potassium gates.
//   mode 'refractory'  two stimuli: the interval and the strength of the second; the strength needed against the interval.
//   mode 'conduction'  a real median nerve and a drawn axon: diameter and myelin set the conduction speed.
//   mode 'nmj'         the neuromuscular junction in five steps; myasthenia gravis, curare, neostigmine and botulinum toxin;
//                      the end-plate potential over a train of impulses.
// Shared with later stages: hhRun, hhThreshold, toDisplayMv, loadReal, fitInto, ionChannel.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { bakeWorld } from './kineBody';
import { PCOL, physArrow } from './physFoundation';
import { CCOL, chargeRows, dots, membrane, scatter, voltMeter } from './physCell';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sgn = (x: number, d = 0) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`;
const HIDDEN = 'Answer hidden until the reveal';

// ---- real models (Z-Anatomy, from the atlas) -------------------------------------------------------------------------
/** The meshes of one atlas file whose names pass the test, merged into a group with one material. Empty if not found. */
export async function loadReal(url: string, keep: (name: string) => boolean, color: number, opacity = 0.9): Promise<THREE.Group> {
  const g = new THREE.Group();
  try {
    const gl = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    gl.scene.updateMatrixWorld(true);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.9 });
    gl.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      if (keep(name)) { const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld), mat); m.name = name; g.add(m); }
    });
  } catch { /* no model (for example in tests): the drawing carries on without it */ }
  return g;
}
/** Scale and move a group so its bounding box is `height` tall and centred on `centre`. */
export function fitInto(g: THREE.Group, centre: THREE.Vector3, height: number) {
  const box = new THREE.Box3().setFromObject(g);
  if (box.isEmpty()) return;
  const size = box.getSize(V()), c = box.getCenter(V());
  const s = height / Math.max(size.y, 1e-6);
  for (const m of g.children) { m.position.sub(c).multiplyScalar(s).add(centre); m.scale.multiplyScalar(s); }
}
export const UPPER = (base: string) => `${base}/upper-limb`;
export const LOWER = (base: string) => `${base}/lower-limb`;

// ---- Hodgkin–Huxley nerve --------------------------------------------------------------------------------------------
// The classic squid-axon equations (Hodgkin and Huxley 1952; rest −65 mV on their scale), with the gates sped up 3.8 times
// (as at about 18.5 °C) so the spike lasts under a millisecond. Shown on Guyton's large-nerve scale: rest −90 mV, peak
// about +35 mV (a teaching rescale of the voltage only).
const PHI = 3.8, DT = 0.005, PULSE = 0.5;
export const toDisplayMv = (v: number) => -90 + 1.33 * (v + 65);
export type HH = { t: number[]; v: number[]; m: number[]; h: number[]; n: number[]; gna: number[]; gk: number[]; ina: number[]; ik: number[] };
/** stims: [start ms, amplitude µA/cm²] pulses of 0.5 ms; every 10th step is kept (0.05 ms). */
export function hhRun(stims: [number, number][], T: number, gnaScale = 1, gkScale = 1): HH {
  let v = -65, m = 0.0529, h = 0.5961, n = 0.3177;
  const out: HH = { t: [], v: [], m: [], h: [], n: [], gna: [], gk: [], ina: [], ik: [] };
  const N = Math.round(T / DT);
  for (let i = 0; i <= N; i++) {
    const t = i * DT;
    let I = 0; for (const [t0, a] of stims) if (t >= t0 && t < t0 + PULSE) I += a;
    const am = Math.abs(v + 40) < 1e-6 ? 1 : (0.1 * (v + 40)) / (1 - Math.exp(-(v + 40) / 10)), bm = 4 * Math.exp(-(v + 65) / 18);
    const ah = 0.07 * Math.exp(-(v + 65) / 20), bh = 1 / (1 + Math.exp(-(v + 35) / 10));
    const an = Math.abs(v + 55) < 1e-6 ? 0.1 : (0.01 * (v + 55)) / (1 - Math.exp(-(v + 55) / 10)), bn = 0.125 * Math.exp(-(v + 65) / 80);
    const gna = 120 * gnaScale * m * m * m * h, gk = 36 * gkScale * n * n * n * n;
    const ina = gna * (v - 50), ik = gk * (v + 77);
    if (i % 10 === 0) { out.t.push(t); out.v.push(toDisplayMv(v)); out.m.push(m); out.h.push(h); out.n.push(n); out.gna.push(gna); out.gk.push(gk); out.ina.push(ina); out.ik.push(ik); }
    m += DT * PHI * (am * (1 - m) - bm * m); h += DT * PHI * (ah * (1 - h) - bh * h); n += DT * PHI * (an * (1 - n) - bn * n);
    v += DT * (I - ina - ik - 0.3 * (v + 54.4));
  }
  return out;
}
const SPIKE_MV = toDisplayMv(-20);
export const spikeCount = (r: HH) => { let c = 0; for (let i = 1; i < r.v.length; i++) if (r.v[i - 1] < SPIKE_MV && r.v[i] >= SPIKE_MV) c++; return c; };
let TH: number | undefined;
/** The smallest 0.5 ms pulse that fires the resting nerve (µA/cm²), found by halving. */
export function hhThreshold() {
  if (TH === undefined) {
    let lo = 0, hi = 60;
    for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (spikeCount(hhRun([[1, mid]], 4)) > 0) hi = mid; else lo = mid; }
    TH = hi;
  }
  return TH;
}

/** A drawn ion channel across a vertical membrane at x = 0: a pore, an outer activation gate and (for sodium) an inner
 *  inactivation ball. open, inact: 0..1. */
export function ionChannel(color: number, inactivating: boolean) {
  const g = new THREE.Group();
  const pore = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.026, 18, 1, true), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
  pore.rotation.z = Math.PI / 2;
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
  const gate = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.014, 0.014), gateMat);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 12, 10), new THREE.MeshStandardMaterial({ color: 0x9f1239 }));
  g.add(pore, gate); if (inactivating) g.add(ball);
  return {
    object: g,
    set(open: number, inact = 0) {
      const o = clamp(open, 0, 1);
      gate.position.set(-0.015, 0.012 * o, 0); gate.rotation.z = o * 1.2; // the outer gate swings open
      ball.position.set(0.02 - 0.0075 * clamp(inact, 0, 1), -0.01 * (1 - clamp(inact, 0, 1)), 0); // the ball plugs the pore when inactivated
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
export async function buildPhysNerve(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'ap')) {
    case 'refractory': return buildRefractory(preset);
    case 'conduction': return buildConduction(base, preset);
    case 'nmj': return buildNmj(preset);
    default: return buildAp(preset);
  }
}
function asset(root: THREE.Group, labels: THREE.Object3D[], start: PlayValues, update: (v: PlayValues, anim: number | undefined) => Readout[]): BuiltAsset {
  let values = start, anim: number | undefined, out: Readout[] = [];
  const run = () => { out = update(values, anim); };
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; run(); },
    animate(t) { anim = t <= 0 ? undefined : t; run(); },
    readouts: () => out,
  };
}

/** The membrane scene shared by the action potential and the refractory periods. */
function nerveMembrane() {
  const root = new THREE.Group();
  const mem = membrane(0.2, 0.08, 0.35); mem.size(0.016); root.add(mem.object);
  const na = [0, 1, 2, 3].map((i) => { const c = ionChannel(CCOL.na, true); c.object.position.set(0, 0.075 - i * 0.05, 0.012); root.add(c.object); return c; });
  const k = [0, 1, 2, 3].map((i) => { const c = ionChannel(CCOL.k, false); c.object.position.set(0, 0.05 - i * 0.05, -0.022); root.add(c.object); return c; });
  const naIn = dots(CCOL.na, 16, 0.0035), kOut = dots(CCOL.k, 16, 0.0035), bgNa = dots(CCOL.na, 36, 0.0025), bgK = dots(CCOL.k, 36, 0.0025);
  root.add(naIn.object, kOut.object, bgNa.object, bgK.object);
  bgNa.set(scatter(34, V(-0.09, 0, 0), V(0.1, 0.2, 0.07), 0, 11)); bgK.set(scatter(34, V(0.09, 0, 0), V(0.1, 0.2, 0.07), 0, 12));
  const charges = chargeRows(); root.add(charges.object);
  const meter = voltMeter(); meter.object.position.set(0.17, -0.1, 0); root.add(meter.object);
  const tags = { na: nameTag('#b45309'), k: nameTag('#6d28d9'), meter: nameTag('#0f172a'), out: nameTag('#0369a1'), inn: nameTag('#1d4ed8'), stim: nameTag('#b91c1c') };
  for (const t of Object.values(tags)) root.add(t.object);
  const stimArrow = physArrow(PCOL.bad, 0.004); root.add(stimArrow.object);
  return {
    root, labels: Object.values(tags).map((x) => x.object),
    show(r: HH, i: number, stimOn: boolean, t: number, label = true) {
      const mm = r.m[i], hh = r.h[i], nn = r.n[i], vm = r.v[i];
      na.forEach((c, j) => c.set(clamp((mm * mm * mm) / 0.45 - j * 0.15, 0, 1), 1 - hh)); // several channels: the first open first
      k.forEach((c, j) => c.set(clamp((nn ** 4) / 0.3 - j * 0.15, 0, 1)));
      const nNa = Math.round(clamp(-r.ina[i] / 80, 0, 1) * 14), nK = Math.round(clamp(r.ik[i] / 60, 0, 1) * 14);
      const pa: THREE.Vector3[] = [], pk: THREE.Vector3[] = [];
      for (let j = 0; j < nNa; j++) { const ph = (t * 3 + j / Math.max(1, nNa)) % 1; pa.push(V(-0.05 + 0.1 * ph, 0.075 - (j % 4) * 0.05, 0.012)); }
      for (let j = 0; j < nK; j++) { const ph = (t * 3 + j / Math.max(1, nK)) % 1; pk.push(V(0.05 - 0.1 * ph, 0.05 - (j % 4) * 0.05, -0.022)); }
      naIn.set(pa); kOut.set(pk);
      charges.set(vm, 0.012); meter.set(vm);
      stimArrow.set(V(0.13, 0.11, 0), V(0.03, 0.09, 0), stimOn);
      tags.na.set(V(-0.06, 0.1, 0.02), 'Sodium channels: outer gate opens fast, inner ball closes them');
      tags.k.set(V(-0.06, -0.12, -0.02), 'Potassium channels: open slowly');
      tags.meter.set(meter.top(vm).add(V(0.19, -0.1, 0)), label ? `Inside ${sgn(vm)} mV` : '');
      tags.out.set(V(-0.09, -0.13, 0), 'Outside');
      tags.inn.set(V(0.09, -0.13, 0), 'Inside');
      tags.stim.set(V(0.13, 0.11, 0), stimOn ? 'Stimulus' : '');
    },
  };
}

// ---- the action potential --------------------------------------------------------------------------------------------
const BLOCK: Record<string, { name: string; gna: number; gk: number; what: string }> = {
  none: { name: 'No drug', gna: 1, gk: 1, what: '' },
  la: { name: 'Local anaesthetic (half the sodium channels blocked)', gna: 0.5, gk: 1, what: 'With half the sodium channels blocked a normal stimulus fails: the sodium current cannot outrun the potassium current. A much stronger one fires a smaller spike' },
  ttx: { name: 'Tetrodotoxin (all sodium channels blocked)', gna: 0, gk: 1, what: 'No sodium current at all: the membrane only follows the stimulus' },
};
const HH_CACHE = new Map<string, HH>();
function cached(key: string, f: () => HH) { let r = HH_CACHE.get(key); if (!r) { r = f(); HH_CACHE.set(key, r); if (HH_CACHE.size > 60) HH_CACHE.delete(HH_CACHE.keys().next().value as string); } return r; }
function buildAp(preset: PlayValues): BuiltAsset {
  const scene = nerveMembrane();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const th = hhThreshold();
    const stim = clamp(Number(v.stim ?? 1.5), 0, 3), B = BLOCK[String(v.block)] ?? BLOCK.none;
    const T = 6;
    const r = cached(`ap|${stim}|${v.block}`, () => hhRun([[1, stim * th]], T, B.gna, B.gk));
    const fired = spikeCount(r) > 0;
    const tNow = anim === undefined ? clamp(Number(v.at ?? 2.05), 0, T) : ((anim % 5) / 5) * T;
    const i = clamp(Math.round(tNow / 0.05), 0, r.t.length - 1);
    scene.show(r, i, tNow >= 1 && tNow < 1 + PULSE, anim ?? 0, show);
    const vm = r.v[i], dv = i > 0 ? vm - r.v[i - 1] : 0;
    const peak = Math.max(...r.v), above = r.t.filter((_, j) => r.v[j] > -60);
    const phase = tNow < 1 ? 'At rest: a few channels open, the pump keeps the gradients'
      : !fired ? 'Local response only: too few sodium channels opened to set off a spike'
      : Math.abs(vm - peak) < 4 ? 'Peak (overshoot): the inside is briefly positive; sodium channels are starting to inactivate and potassium channels to open'
      : dv > 0.3 && vm > -80 ? 'Rising phase (depolarisation): sodium channels open, sodium rushes in, which opens more'
      : vm > -80 && dv <= 0.3 ? 'Falling phase (repolarisation): sodium channels close (inactivate) and potassium channels open, potassium leaves'
      : vm < -91 ? 'After-hyperpolarisation: potassium channels are still open, so the inside is briefly more negative than at rest'
      : 'Back near rest';
    const vPts = r.t.map((t, j) => [t, r.v[j]] as [number, number]);
    const gPts = (a: number[]) => r.t.map((t, j) => [t, a[j]] as [number, number]);
    const out: Readout[] = [];
    out.push({ label: 'Stimulus', value: `${stim.toFixed(1)} × threshold for 0.5 ms${B !== BLOCK.none ? `; ${B.name}` : ''}` });
    out.push({ label: 'Response', value: show ? (fired ? (B === BLOCK.la ? 'A smaller action potential: with half the sodium channels blocked it needs a much stronger stimulus and rises less' : 'An action potential: all or none, the same size whatever the stimulus above threshold') : B !== BLOCK.none && stim >= 1 ? B.what : 'No action potential: below threshold, only a small local change') : HIDDEN, tone: show && !fired ? 'warn' : undefined });
    out.push({ label: `At ${tNow.toFixed(2)} ms`, value: show ? `${sgn(vm)} mV. ${phase}` : HIDDEN });
    if (show && fired) out.push({ label: 'Peak and length', value: `Peak ${sgn(peak)} mV; about ${(above.length ? above[above.length - 1] - above[0] : 0).toFixed(1)} ms above −60 mV` });
    if (show) out.push({ label: 'Membrane voltage', value: 'Inside, against time', curve: {
      title: 'Membrane voltage against time after a stimulus', x: 'Time (ms)', y: 'mV', xMin: 0, xMax: T, yMin: -110, yMax: 50,
      series: [{ label: 'Membrane voltage', color: '#2563eb', points: vPts }], at: [r.t[i], vm], marks: [{ x: 1, label: 'Stimulus' }] } });
    if (show) out.push({ label: 'Channel opening (conductance)', value: 'Sodium opens first and fast, then shuts; potassium opens later and slowly', curve: {
      title: 'Sodium and potassium conductance against time', x: 'Time (ms)', y: 'mS/cm²', xMin: 0, xMax: T, yMin: 0, yMax: Math.max(5, ...r.gna, ...r.gk) * 1.05,
      series: [{ label: 'Sodium', color: '#d97706', points: gPts(r.gna) }, { label: 'Potassium', color: '#7c3aed', points: gPts(r.gk) }], at: [r.t[i], r.gna[i]] } });
    out.push({ label: 'Guyton values', value: 'Large nerve fibre: rest about −90 mV; a rise of 15 to 30 mV sets off the spike; it overshoots to about +35 mV; voltage-gated sodium channels open and then inactivate within a fraction of a millisecond, and the slower potassium channels repolarise the membrane' });
    out.push({ label: 'On this view', value: 'Computed from the Hodgkin–Huxley equations (squid axon, gates sped up 3.8 times), with the voltage rescaled to Guyton\'s large nerve (rest −90, peak about +35 mV). The channels and ions are drawn' });
    return out;
  };
  return asset(scene.root, scene.labels, { stim: 1.5, block: 'none', at: 2.05, ...preset }, update);
}

// ---- refractory periods ----------------------------------------------------------------------------------------------
const FIRST = 1.5; // the first stimulus, × threshold
let NEED: [number, number][] | undefined;
/** The strength (× threshold) a second stimulus needs to fire a second spike, for intervals 0.5 to 10 ms (cached). 20 = never. */
export function neededCurve() {
  if (!NEED) {
    const th = hhThreshold(); NEED = [];
    for (let gap = 0.5; gap <= 10.001; gap += 0.25) {
      const fires = (s: number) => spikeCount(hhRun([[1, FIRST * th], [1 + gap, s * th]], 1 + gap + 3)) >= 2;
      if (!fires(20)) { NEED.push([gap, 20]); continue; }
      let lo = 0.3, hi = 20;
      for (let k = 0; k < 11; k++) { const mid = (lo + hi) / 2; if (fires(mid)) hi = mid; else lo = mid; }
      NEED.push([gap, hi]);
    }
  }
  return NEED;
}
const needAt = (gap: number) => { const c = neededCurve(); let best = c[0]; for (const p of c) if (Math.abs(p[0] - gap) < Math.abs(best[0] - gap)) best = p; return best[1]; };
function buildRefractory(preset: PlayValues): BuiltAsset {
  const scene = nerveMembrane();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const th = hhThreshold();
    const gap = clamp(Number(v.gap ?? 3), 0.5, 10), s2 = clamp(Number(v.s2 ?? 1.5), 0.5, 8);
    const T = Math.min(15, 1 + gap + 4);
    const r = cached(`rf|${gap}|${s2}`, () => hhRun([[1, FIRST * th], [1 + gap, s2 * th]], T));
    const two = spikeCount(r) >= 2;
    const tNow = anim === undefined ? clamp(1 + gap + 0.3, 0, T) : ((anim % 6) / 6) * T;
    const i = clamp(Math.round(tNow / 0.05), 0, r.t.length - 1);
    const stimOn = (tNow >= 1 && tNow < 1 + PULSE) || (tNow >= 1 + gap && tNow < 1 + gap + PULSE);
    scene.show(r, i, stimOn, anim ?? 0, show);
    const need = needAt(gap), absEnd = (neededCurve().find((p) => p[1] < 20) ?? [10, 20])[0], relEnd = (neededCurve().find((p) => p[1] <= 1.05) ?? [10, 1])[0];
    const zone = need >= 20 ? 'absolute' : need > 1.05 ? 'relative' : 'recovered';
    const out: Readout[] = [];
    out.push({ label: 'Second stimulus', value: `${gap.toFixed(1)} ms after the first, ${s2.toFixed(1)} × threshold` });
    out.push({ label: 'Second action potential', value: show ? (two ? 'Yes' : 'No') : HIDDEN, tone: show && !two ? 'warn' : undefined });
    out.push({ label: 'Which period', value: show ? (zone === 'absolute' ? 'Absolute refractory period: no stimulus, however strong, can fire the nerve (the sodium channels are inactivated)'
      : zone === 'relative' ? `Relative refractory period: a stronger stimulus works (here at least ${need.toFixed(1)} × threshold), because some sodium channels have recovered and potassium channels are still open`
      : 'Recovered: a normal threshold stimulus works again') : HIDDEN });
    out.push({ label: 'In this model', value: show ? `Absolute period up to about ${absEnd.toFixed(1)} ms; relative period up to about ${relEnd.toFixed(1)} ms` : HIDDEN });
    if (show) out.push({ label: 'Strength needed against interval', value: 'The dot is your second stimulus: above the line it fires', curve: {
      title: 'Strength a second stimulus needs, against the interval after the first', x: 'Interval (ms)', y: '× threshold', xMin: 0.5, xMax: 10, yMin: 0, yMax: 8,
      series: [{ label: 'Strength needed', color: '#dc2626', points: neededCurve().map(([g, s]) => [g, Math.min(s, 8)] as [number, number]) }], at: [gap, s2] } });
    if (show) out.push({ label: 'Membrane voltage', value: 'Both stimuli', curve: {
      title: 'Membrane voltage with two stimuli', x: 'Time (ms)', y: 'mV', xMin: 0, xMax: T, yMin: -110, yMax: 50,
      series: [{ label: 'Membrane voltage', color: '#2563eb', points: r.t.map((t, j) => [t, r.v[j]] as [number, number]) }], at: [r.t[i], r.v[i]], marks: [{ x: 1, label: '1st' }, { x: 1 + gap, label: '2nd' }] } });
    out.push({ label: 'Guyton values', value: 'During the absolute refractory period no second spike can be started, because the sodium channels are inactivated; in large myelinated fibres it lasts about 1/2500 s (0.4 ms), which caps firing near 2500 impulses a second. In the relative period a stronger stimulus is needed' });
    out.push({ label: 'On this view', value: 'Computed from the Hodgkin–Huxley equations (sped up 3.8 times), so its refractory times are longer than a large mammalian fibre\'s; the shape of the curve, not the milliseconds, is the point' });
    return out;
  };
  return asset(scene.root, scene.labels, { gap: 3, s2: 1.5, ...preset }, update);
}

// ---- conduction: myelin and fibre size -------------------------------------------------------------------------------
const speedOf = (d: number, my: string) => my === 'myel' ? Math.min(120, 6 * d) : my === 'demyel' ? Math.min(120, 6 * d) * 0.25 : Math.sqrt(d);
function fibreClass(d: number, my: string) {
  if (my !== 'myel' && my !== 'demyel') return 'C fibre (unmyelinated): slow, burning pain, warmth, and the sympathetic fibres to vessels and glands';
  if (d >= 12) return 'Aα: motor fibres to skeletal muscle and the fastest fibres from muscle spindles';
  if (d >= 6) return 'Aβ: touch, pressure and vibration';
  if (d >= 3) return 'Aγ or Aδ: motor fibres to muscle spindles, or sharp pain and cold';
  return 'B or small Aδ: autonomic fibres before the ganglion, or sharp pain';
}
function buildConduction(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const nerve = new THREE.Group(); root.add(nerve);
  void loadReal(`${UPPER(base)}/nerve.glb`, (n) => n === 'Median nerve', 0xfacc15, 0.95).then((g) => { fitInto(g, V(-0.15, 0, 0), 0.22); nerve.add(g); });
  const L = 0.26, X0 = -0.08, NODES = 8;
  const axon = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, L, 24), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
  axon.rotation.z = Math.PI / 2; axon.position.set(X0 + L / 2, 0, 0); root.add(axon);
  const sheaths = Array.from({ length: NODES }, (_, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, (L / NODES) * 0.86, 24), new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.9 }));
    m.rotation.z = Math.PI / 2; m.position.set(X0 + (i + 0.5) * (L / NODES), 0, 0); root.add(m); return m;
  });
  const pulse = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 10, 30), new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d }));
  pulse.rotation.y = Math.PI / 2; root.add(pulse);
  const tags = { nerve: nameTag('#a16207'), axon: nameTag('#0f172a'), node: nameTag('#475569'), pulse: nameTag('#b91c1c') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const d = clamp(Number(v.diam ?? 15), 0.2, 20), my = String(v.myelin ?? 'myel'), dist = clamp(Number(v.dist ?? 1), 0.1, 1.2);
    const vel = speedOf(d, my), lat = (dist / vel) * 1000;
    const r = 0.003 + 0.0006 * d; axon.scale.set(r, 1, r);
    sheaths.forEach((m, i) => { m.visible = my !== 'unmyel'; const thin = my === 'demyel' && i % 3 !== 0; m.scale.set(r * (thin ? 1.15 : 1.6), 1, r * (thin ? 1.15 : 1.6)); (m.material as THREE.MeshStandardMaterial).opacity = thin ? 0.35 : 0.9; });
    pulse.scale.setScalar(r * 2);
    // the impulse: jumps node to node in a myelinated fibre, creeps along a bare one; the playing speed grows with the real speed
    const rate = 0.15 + 0.35 * Math.log10(1 + vel);
    const ph = anim === undefined ? 0.45 : (anim * rate) % 1;
    const x = my === 'unmyel' ? X0 + ph * L : X0 + Math.round(ph * NODES) * (L / NODES);
    pulse.position.set(x, 0, 0);
    tags.nerve.set(V(-0.15, -0.12, 0), 'Median nerve (real model): thousands of fibres');
    tags.axon.set(V(X0 + L / 2, 0.06, 0), `One drawn fibre: ${d} µm across, ${my === 'myel' ? 'myelinated' : my === 'demyel' ? 'myelin damaged' : 'unmyelinated'}`);
    tags.node.set(V(X0 + L / NODES, -0.05, 0), my === 'unmyel' ? '' : 'Node of Ranvier: the only place the impulse is regenerated');
    tags.pulse.set(pulse.position.clone().add(V(0, -0.03, 0)), show ? `Impulse: ${vel < 10 ? vel.toFixed(1) : vel.toFixed(0)} m/s` : 'Impulse');
    const pm: [number, number][] = [], pu: [number, number][] = [];
    for (let x2 = 0.2; x2 <= 20.001; x2 += 0.2) { pm.push([x2, speedOf(x2, 'myel')]); pu.push([x2, speedOf(x2, 'unmyel')]); }
    const out: Readout[] = [];
    out.push({ label: 'Conduction speed', value: show ? `${vel < 10 ? vel.toFixed(1) : vel.toFixed(0)} m/s${my === 'demyel' ? ' (slowed; where the myelin is badly damaged the impulse can fail: conduction block)' : ''}` : HIDDEN, tone: show && my === 'demyel' ? 'warn' : undefined });
    out.push({ label: `Time to travel ${dist} m`, value: show ? `${lat < 10 ? lat.toFixed(1) : lat.toFixed(0)} ms` : HIDDEN });
    out.push({ label: 'Kind of fibre', value: fibreClass(d, my) });
    out.push({ label: 'Why myelin speeds it up', value: my === 'unmyel' ? 'Every patch of membrane must fire in turn' : 'Myelin insulates the axon, so the current spreads to the next node and the impulse jumps from node to node (saltatory conduction), using less energy' });
    if (show) out.push({ label: 'Speed against fibre diameter', value: 'Myelinated: about 6 m/s for each µm; unmyelinated: rises only with the square root', curve: {
      title: 'Conduction speed against fibre diameter, myelinated and unmyelinated', x: 'Diameter (µm)', y: 'm/s', xMin: 0, xMax: 20, yMin: 0, yMax: 125,
      series: [{ label: 'Myelinated', color: '#2563eb', points: pm }, { label: 'Unmyelinated', color: '#94a3b8', points: pu }], at: [d, vel] } });
    out.push({ label: 'Guyton values', value: 'Conduction ranges from about 0.25 m/s in the smallest unmyelinated fibres to about 100 m/s in the largest myelinated ones; nodes of Ranvier lie about every 1 to 3 mm, and saltatory conduction both speeds conduction and saves energy' });
    out.push({ label: 'On this view', value: 'The median nerve is a real Z-Anatomy model; the fibre, its myelin and the impulse are drawn. Speeds: 6 m/s per µm for myelinated fibres (Hursh 1939, up to 120 m/s), √diameter for bare fibres, and a quarter of normal once myelin is damaged (teaching values)' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { diam: 15, myelin: 'myel', dist: 1, ...preset }, update);
}

// ---- neuromuscular junction ------------------------------------------------------------------------------------------
const NMJ_STEPS = [
  'Step 1: the action potential reaches the nerve terminal',
  'Step 2: voltage-gated calcium channels open and calcium enters the terminal',
  'Step 3: calcium makes vesicles fuse with the membrane and release acetylcholine into the cleft',
  'Step 4: acetylcholine opens the receptor channels of the muscle (nicotinic receptors): sodium flows in, the end-plate potential',
  'Step 5: the end-plate potential fires a muscle action potential; acetylcholinesterase breaks the acetylcholine down',
];
const NMJ: Record<string, { name: string; release: number; recept: number; esterase: number; what: string }> = {
  normal: { name: 'Normal', release: 1, recept: 1, esterase: 1, what: 'A large end-plate potential, about three times what is needed' },
  mg: { name: 'Myasthenia gravis', release: 1, recept: 0.4, esterase: 1, what: 'Antibodies have destroyed many receptors: the end-plate potential is small and fails as release runs down with repeated impulses (fatigue)' },
  neo: { name: 'Neostigmine (anticholinesterase)', release: 1, recept: 1, esterase: 1.5, what: 'Acetylcholine is broken down more slowly, so it acts longer and the end-plate potential grows' },
  mgneo: { name: 'Myasthenia gravis treated with neostigmine', release: 1, recept: 0.4, esterase: 1.5, what: 'Longer-acting acetylcholine makes up for the lost receptors: transmission holds' },
  curare: { name: 'Curare-like blocker (as in anaesthesia)', release: 1, recept: 0.2, esterase: 1, what: 'The drug sits on the receptors without opening them: the muscle is paralysed' },
  botox: { name: 'Botulinum toxin', release: 0.05, recept: 1, esterase: 1, what: 'The toxin stops vesicles releasing acetylcholine: the muscle is paralysed for weeks to months' },
};
const EPP0 = 60, EPP_TH = 20; // mV: teaching values (Guyton: end-plate potential about 50 to 75 mV, safety factor about 3)
export const eppOf = (st: string, k: number) => { const S = NMJ[st] ?? NMJ.normal; const run = 1 - 0.25 * (1 - Math.exp(-(k - 1) / 1.5)); return Math.min(90, EPP0 * S.release * run * S.recept * S.esterase); };
function buildNmj(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const term = new THREE.Mesh(new THREE.SphereGeometry(0.06, 32, 20), new THREE.MeshStandardMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55, depthWrite: false }));
  term.scale.set(1.5, 0.75, 0.8); term.position.set(0, 0.07, 0); root.add(term);
  const axonStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
  axonStalk.position.set(0, 0.15, 0); root.add(axonStalk);
  const muscle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.09), new THREE.MeshStandardMaterial({ color: 0xf87171 }));
  muscle.position.set(0, -0.06, 0); root.add(muscle);
  const folds = Array.from({ length: 7 }, (_, i) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.09), new THREE.MeshStandardMaterial({ color: 0xffffff })); f.position.set(-0.075 + i * 0.025, -0.035, 0); root.add(f); return f; });
  void folds;
  const recept = Array.from({ length: 12 }, (_, i) => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.01, 10), new THREE.MeshStandardMaterial({ color: 0x0ea5e9 })); r.position.set(-0.088 + i * 0.016, -0.025, 0.03); root.add(r); return r; });
  const ves = dots(0xffffff, 14, 0.007), ach = dots(0x16a34a, 40, 0.0025), ca = dots(CCOL.ca, 10, 0.003), naIn = dots(CCOL.na, 14, 0.003);
  root.add(ves.object, ach.object, ca.object, naIn.object);
  const wave = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.064, 0.094), new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, transparent: true, opacity: 0.8 }));
  root.add(wave);
  const ap = physArrow(PCOL.bad, 0.004); root.add(ap.object);
  const tags = { term: nameTag('#a16207'), cleft: nameTag('#15803d'), rec: nameTag('#0369a1'), mus: nameTag('#b91c1c'), step: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const st = String(v.state) in NMJ ? String(v.state) : 'normal', S = NMJ[st];
    const k = clamp(Math.round(Number(v.imp ?? 1)), 1, 10);
    const epp = eppOf(st, k), fires = epp >= EPP_TH;
    let step = clamp(Math.round(Number(v.step ?? 4)) - 1, 0, 4), u = 1;
    if (anim !== undefined) { const ph = (anim % 7.5) / 1.5; step = Math.floor(ph); u = ph - step; }
    const tt = anim ?? 0;
    recept.forEach((r, i) => { r.visible = i < Math.round(12 * S.recept) || st === 'curare'; (r.material as THREE.MeshStandardMaterial).color.setHex(st === 'curare' ? 0x64748b : 0x0ea5e9); });
    const vp: THREE.Vector3[] = []; for (let i = 0; i < 12; i++) vp.push(V(-0.06 + (i % 6) * 0.024, 0.085 - Math.floor(i / 6) * 0.022 - (step >= 2 && i < 4 && S.release > 0.5 ? 0.03 * Math.min(1, step === 2 ? u : 1) : 0), 0));
    ves.set(vp);
    ca.set(step >= 1 ? scatter(8, V(0, 0.045 + (step === 1 ? 0.02 * (1 - u) : 0), 0), V(0.14, 0.02, 0.05), tt, 5) : []);
    const nA = step >= 2 ? Math.round(36 * S.release) : 0;
    ach.set(step >= 2 && step <= 4 ? scatter(nA, V(0, -0.012, 0), V(0.18, 0.012, 0.07), tt, 7) : []);
    naIn.set(step >= 3 && epp > 2 ? scatter(Math.round(clamp(epp / 60, 0, 1) * 12), V(0, -0.045, 0.035), V(0.16, 0.02, 0.01), tt, 9) : []);
    wave.visible = step === 4 && fires && show; wave.position.set(-0.13 + 0.26 * (anim === undefined ? 0.5 : u), -0.06, 0);
    ap.set(V(0, 0.22, 0), V(0, 0.12, 0), step === 0);
    tags.term.set(V(0.09, 0.1, 0), 'Motor nerve terminal with vesicles of acetylcholine');
    tags.cleft.set(V(-0.13, -0.012, 0), 'Synaptic cleft');
    tags.rec.set(V(0.11, -0.025, 0.03), st === 'curare' ? 'Receptors occupied by the blocker' : `Acetylcholine receptors (${Math.round(S.recept * 100)}% of normal)`);
    tags.mus.set(V(-0.1, -0.1, 0), show ? (fires ? 'Muscle fibre: fires' : 'Muscle fibre: does not fire') : 'Muscle fibre');
    tags.step.set(V(0, 0.2, 0), `Step ${step + 1} of 5`);
    const train: [number, number][] = [], thr: [number, number][] = [];
    for (let j = 1; j <= 10; j++) { train.push([j, eppOf(st, j)]); thr.push([j, EPP_TH]); }
    const out: Readout[] = [];
    out.push({ label: 'Now', value: NMJ_STEPS[step] });
    out.push({ label: 'Condition', value: `${S.name}${st === 'normal' ? '' : `: ${S.what}`}` });
    out.push({ label: `End-plate potential, impulse ${k} of a 3-per-second train`, value: show ? `${epp.toFixed(0)} mV (${(epp / EPP_TH).toFixed(1)} × the ${EPP_TH} mV needed)` : HIDDEN, tone: show ? (fires ? 'ok' : 'bad') : undefined, bar: show ? { share: clamp(epp / 90, 0, 1), color: fires ? '#16a34a' : '#dc2626' } : undefined });
    out.push({ label: 'Muscle action potential', value: show ? (fires ? 'Yes: the fibre contracts' : 'No: transmission fails') : HIDDEN });
    if (show) out.push({ label: 'End-plate potential over the train', value: train.every(([, e]) => e >= EPP_TH) ? 'Release falls over the first few impulses, then levels off; transmission holds all through the train' : train[0][1] >= EPP_TH ? 'The first impulses get through, then the falling release drops below the line: the decrement seen in myasthenia gravis' : 'Every impulse fails', curve: {
      title: 'End-plate potential for each impulse of a train, with the level needed to fire the muscle', x: 'Impulse number', y: 'mV', xMin: 1, xMax: 10, yMin: 0, yMax: 95,
      series: [{ label: 'End-plate potential', color: '#16a34a', points: train }, { label: 'Needed to fire', color: '#dc2626', points: thr, dashed: true }], at: [k, epp] } });
    out.push({ label: 'Guyton values', value: 'Each impulse releases about 125 vesicles of acetylcholine; the end-plate potential (about 50 to 75 mV) is normally about three times what is needed (the safety factor); acetylcholinesterase removes acetylcholine within milliseconds; in myasthenia gravis antibodies damage the receptors, and anticholinesterases such as neostigmine help' });
    out.push({ label: 'On this view', value: 'A drawn junction. Teaching values: a 60 mV end-plate potential, 20 mV needed, the run-down of release (to 75%), and the receptor and drug factors' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { state: 'normal', imp: 1, step: 4, ...preset }, update);
}
