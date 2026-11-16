// Physiology P2, muscle (Guyton and Hall, 12th ed., ch. 6 to 8, for facts and normal values only; all wording, drawings
// and graphs are Ossevia's own).
//   mode 'sliding'  a real biceps and one drawn sarcomere: calcium and ATP drive the cross-bridge cycle; the sarcomere
//                   length sets the filament overlap and so the active force (computed from the filament lengths).
//   mode 'twitch'   a real soleus or gastrocnemius: stimulus rate; twitches sum into a fused tetanus; slow and fast fibres.
//   mode 'smooth'   a real brachial artery and a drawn cross-section: calcium–calmodulin, tone, radius and flow, and the
//                   slow, long smooth muscle contraction beside a skeletal twitch.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { dots, scatter } from './physCell';
import { LOWER, UPPER, fitInto, loadReal } from './physNerve';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const HIDDEN = 'Answer hidden until the reveal';
const lerpHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();
const tint = (g: THREE.Group, hex: number) => g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.color) m.color.setHex(hex); });

export async function buildPhysMuscle(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'sliding')) {
    case 'twitch': return buildTwitch(base, preset);
    case 'smooth': return buildSmooth(base, preset);
    default: return buildSliding(base, preset);
  }
}
/** redraw.now() re-runs the update once a real model has loaded (its colour and size are set by the update). */
function asset(root: THREE.Group, labels: THREE.Object3D[], start: PlayValues, update: (v: PlayValues, anim: number | undefined) => Readout[], redraw?: { now: () => void }): BuiltAsset {
  let values = start, anim: number | undefined, out: Readout[] = [];
  const run = () => { out = update(values, anim); };
  if (redraw) redraw.now = run;
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; run(); },
    animate(t) { anim = t <= 0 ? undefined : t; run(); },
    readouts: () => out,
  };
}

// ---- sliding filaments and the sarcomere's length–tension ------------------------------------------------------------
// Filament lengths (teaching values close to human muscle): thick 1.6 µm with a 0.2 µm bare zone, thin 1.0 µm from each Z
// disc. The active force follows the overlap: full between 2.0 and 2.2 µm, none beyond 3.6 µm.
const THICK = 1.6, BARE = 0.2, THIN = 1.0;
export function activeForce(L: number) {
  if (L >= 2 * THIN + THICK) return 0;
  if (L >= 2 * THIN + BARE) return (2 * THIN + THICK - L) / (THICK - BARE);
  if (L >= 2 * THIN) return 1;
  if (L >= THICK) return 1 - (0.2 * (2 * THIN - L)) / (2 * THIN - THICK); // thin filaments overlap each other
  return Math.max(0, (0.8 * (L - 1.27)) / (THICK - 1.27)); // thick filaments meet the Z discs
}
const passiveForce = (L: number) => (L > 2.6 ? 0.45 * ((L - 2.6) / 1.0) ** 2 : 0);
const CYCLE = [
  'Cross-bridge step 1: calcium has bound troponin and moved tropomyosin aside; the cocked myosin head binds actin',
  'Cross-bridge step 2: the power stroke: the head tilts, pulling the thin filament towards the centre, and lets go of ADP and phosphate',
  'Cross-bridge step 3: a new ATP binds the head, which lets go of actin',
  'Cross-bridge step 4: the ATP is split and the head is cocked again, ready for the next stroke',
];
function buildSliding(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const redraw = { now: () => {} };
  const real = new THREE.Group(); root.add(real);
  void loadReal(`${UPPER(base)}/muscle.glb`, (n) => /head of biceps brachii$/.test(n), 0xdc2626, 0.95).then((g) => { fitInto(g, V(-0.2, 0, 0), 0.22); real.add(g); redraw.now(); });
  const S = 0.07, CX = 0.06; // scene metres per µm, sarcomere centre
  const zMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
  const zL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.11, 0.05), zMat), zR = zL.clone();
  const mLine = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
  root.add(zL, zR, mLine);
  const thinMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9 }), thickMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed });
  const thickY = [-0.03, 0, 0.03], thinY = [-0.045, -0.015, 0.015, 0.045];
  const thick = thickY.map((y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, THICK * S, 10), thickMat); m.rotation.z = Math.PI / 2; m.position.set(CX, y, 0); root.add(m); return m; });
  void thick;
  const thinL = thinY.map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, THIN * S, 8), thinMat); m.rotation.z = Math.PI / 2; root.add(m); return m; });
  const thinR = thinY.map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, THIN * S, 8), thinMat); m.rotation.z = Math.PI / 2; root.add(m); return m; });
  // myosin heads: on each thick filament, both halves, outside the bare zone
  const headGeo = new THREE.BoxGeometry(0.006, 0.0025, 0.0025), headMat = new THREE.MeshStandardMaterial({ color: 0xa855f7 });
  const heads: { m: THREE.Mesh; x: number; y: number; side: number; up: number }[] = [];
  for (const y of thickY) for (const side of [-1, 1]) for (let i = 0; i < 6; i++) for (const up of [-1, 1]) {
    const x = side * (BARE / 2 + ((i + 0.5) / 6) * (THICK / 2 - BARE / 2)) * S;
    const m = new THREE.Mesh(headGeo, headMat); root.add(m); heads.push({ m, x, y, side, up });
  }
  const tags = { real: nameTag('#b91c1c'), z: nameTag('#0f172a'), thick: nameTag('#6d28d9'), thin: nameTag('#0369a1'), band: nameTag('#334155') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const caOn = v.ca === 'high', atpOn = v.atp !== 'off';
    const L0 = clamp(Number(v.len ?? 2.2), 1.4, 3.8);
    const contracting = caOn && atpOn, rigor = !atpOn;
    const ph = anim === undefined ? 0 : anim % 4;
    const L = contracting && anim !== undefined ? Math.max(1.6, L0 - 0.35 * Math.min(1, ph / 3)) : L0; // playing: the sarcomere shortens
    const half = (L / 2) * S;
    zL.position.set(CX - half, 0, 0); zR.position.set(CX + half, 0, 0); mLine.position.set(CX, 0, 0);
    thinY.forEach((y, i) => { thinL[i].position.set(CX - half + (THIN * S) / 2, y, 0); thinR[i].position.set(CX + half - (THIN * S) / 2, y, 0); });
    thinMat.color.setHex(caOn ? 0x38bdf8 : 0x0369a1);
    // a head is attached when calcium is up (or in rigor), it sits under a thin filament, and its cycle step says so
    const step = contracting && anim !== undefined ? Math.floor((ph * 4) % 4) : 0;
    for (const h of heads) {
      const xAbs = CX + h.x, thinEnd = h.side < 0 ? CX - half + THIN * S : CX + half - THIN * S;
      const under = h.side < 0 ? xAbs <= thinEnd : xAbs >= thinEnd;
      const bound = under && (rigor || (contracting && (step === 0 || step === 1)));
      const tilt = bound ? (rigor || step === 1 ? 0.9 : 0.35) : 0.1;
      h.m.position.set(xAbs, h.y + h.up * (bound ? 0.0105 : 0.0075), 0);
      h.m.rotation.z = h.up * h.side * -tilt;
      (h.m.material as THREE.MeshStandardMaterial).color.setHex(bound ? 0xa855f7 : 0xd8b4fe);
    }
    const F = activeForce(L), Fp = passiveForce(L);
    tint(real, lerpHex(0xf87171, 0xb91c1c, contracting ? F : 0));
    real.scale.set(1, contracting ? 1 - 0.04 * F : 1, 1);
    tags.real.set(V(-0.2, -0.12, 0), 'Biceps brachii (real model): millions of sarcomeres in series');
    tags.z.set(V(CX - half, 0.07, 0), 'Z disc');
    tags.thick.set(V(CX + 0.02, -0.065, 0), 'Thick filament: myosin and its heads');
    tags.thin.set(V(CX - half + 0.02, 0.07, 0), caOn ? 'Thin filament: actin, binding sites uncovered by calcium' : 'Thin filament: actin, binding sites covered by tropomyosin');
    tags.band.set(V(CX, -0.09, 0), `Sarcomere ${L.toFixed(2)} µm`);
    const pts: [number, number][] = [], pp: [number, number][] = [];
    for (let x = 1.3; x <= 3.8001; x += 0.025) { pts.push([x, activeForce(x) * 100]); pp.push([x, passiveForce(x) * 100]); }
    const out: Readout[] = [];
    out.push({ label: 'State', value: rigor ? 'Rigor: without ATP the heads cannot let go, so the muscle locks (as in rigor mortis)' : contracting ? 'Contracting: heads cycle and the thin filaments slide towards the centre' : 'Relaxed: tropomyosin covers actin\'s binding sites, so the heads cannot bind' });
    if (contracting && anim !== undefined) out.push({ label: 'Now', value: CYCLE[step] });
    out.push({ label: 'Bands', value: `A band (thick filaments) ${THICK.toFixed(1)} µm, always the same; I band ${Math.max(0, L - THICK).toFixed(2)} µm; H zone ${Math.max(0, L - 2 * THIN).toFixed(2)} µm. The filaments do not shorten: they slide` });
    out.push({ label: 'Active force at this length', value: show ? `${Math.round(F * 100)}% of the maximum${L >= 2 * THIN && L <= 2 * THIN + BARE ? ' (best overlap)' : L > 2 * THIN + BARE ? ': fewer heads reach actin' : ': the filaments crowd each other'}` : HIDDEN, bar: show ? { share: F, color: '#7c3aed' } : undefined });
    out.push({ label: 'Passive tension (stretch of the connective tissue and titin)', value: show ? `${Math.round(Fp * 100)}% of the maximum active force` : HIDDEN });
    if (show) out.push({ label: 'Force against sarcomere length', value: 'Computed from the filament overlap', curve: {
      title: 'Active and passive force against sarcomere length', x: 'Sarcomere length (µm)', y: '% of maximum', xMin: 1.3, xMax: 3.8, yMin: 0, yMax: 110,
      series: [{ label: 'Active', color: '#7c3aed', points: pts }, { label: 'Passive', color: '#94a3b8', points: pp, dashed: true }], at: [L, F * 100], marks: [{ x: 2.0, label: '2.0' }, { x: 2.2, label: '2.2' }] } });
    out.push({ label: 'Guyton values', value: 'Calcium released from the sarcoplasmic reticulum binds troponin C, tropomyosin moves off actin\'s active sites, and myosin heads walk along actin using ATP; a sarcomere makes its greatest force at about 2.0 to 2.2 µm, when every head can reach actin, and less when stretched or shortened; without ATP the heads stay bound (rigor)' });
    out.push({ label: 'On this view', value: 'The biceps is a real Z-Anatomy model; the sarcomere is drawn, and its force curve is computed from teaching filament lengths (thick 1.6 µm with a 0.2 µm bare zone, thin 1.0 µm), with a teaching passive curve' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { ca: 'low', atp: 'on', len: 2.2, ...preset }, update, redraw);
}

// ---- twitch, summation and tetanus; slow and fast fibres -------------------------------------------------------------
const MUS: Record<string, { name: string; dur: number; kind: string; mesh: RegExp }> = {
  soleus: { name: 'Soleus', dur: 0.2, kind: 'Mostly slow (type I, slow oxidative) fibres: red with myoglobin, many mitochondria and capillaries, slow to tire; small motor units for long, steady work (standing)', mesh: /^Soleus muscle$/ },
  gastroc: { name: 'Gastrocnemius', dur: 1 / 15, kind: 'Many fast (type II) fibres: paler, more glycolytic, stronger and quicker but tire sooner; large motor units for jumping and sprinting', mesh: /head of gastrocnemius$/ },
};
const HILL_N = 2.5, HILL_K = Math.pow(4, 1 / 2.5); // teaching values: summed twitches saturate (Hill curve); one twitch alone makes 20%
const g1 = (t: number, tp: number) => (t <= 0 ? 0 : (t / tp) * Math.exp(1 - t / tp));
export function forceTrain(dur: number, rate: number, T = 1, trainEnd = 0.65) {
  const tp = dur / 4.9, stims: number[] = [];
  for (let t = 0.05; t < trainEnd; t += 1 / rate) stims.push(t);
  const pts: [number, number][] = [];
  for (let i = 0; i <= T * 500; i++) { const t = i / 500; let s = 0; for (const t0 of stims) s += g1(t - t0, tp); pts.push([t, s ** HILL_N / (s ** HILL_N + HILL_K ** HILL_N)]); }
  // ripple over the last stimulus period of the train
  const last = stims[stims.length - 1] ?? 0.05, seg = pts.filter((p) => p[0] >= last && p[0] < last + 1 / rate);
  const mx = Math.max(...seg.map((p) => p[1])), mn = Math.min(...seg.map((p) => p[1]));
  return { pts, stims, peak: Math.max(...pts.map((p) => p[1])), trainPeak: Math.max(...pts.filter((p) => p[0] <= trainEnd + 0.05).map((p) => p[1])), ripple: stims.length > 1 ? (mx - mn) / Math.max(mx, 1e-9) : 1 };
}
const FUSE = new Map<string, number>();
export function fusionRate(key: string) {
  if (!FUSE.has(key)) { let r = 1; for (; r <= 200; r++) if (forceTrain(MUS[key].dur, r).ripple < 0.05) break; FUSE.set(key, r); }
  return FUSE.get(key)!;
}
function buildTwitch(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const redraw = { now: () => {} };
  const sol = new THREE.Group(), gas = new THREE.Group(); root.add(sol, gas);
  void loadReal(`${LOWER(base)}/muscle.glb`, (n) => MUS.soleus.mesh.test(n), 0xdc2626, 0.95).then((g) => { fitInto(g, V(-0.06, 0, 0), 0.26); sol.add(g); redraw.now(); });
  void loadReal(`${LOWER(base)}/muscle.glb`, (n) => MUS.gastroc.mesh.test(n), 0xdc2626, 0.95).then((g) => { fitInto(g, V(0.08, 0, 0), 0.26); gas.add(g); redraw.now(); });
  const pulses = dots(0xfacc15, 1, 0.008); root.add(pulses.object);
  const tags = { sol: nameTag('#b91c1c'), gas: nameTag('#b91c1c'), stim: nameTag('#a16207') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const key = String(v.muscle) in MUS ? String(v.muscle) : 'soleus', M = MUS[key];
    const rate = clamp(Number(v.rate ?? 10), 1, 100);
    const r = forceTrain(M.dur, rate), single = forceTrain(M.dur, 1, 1, 0.06);
    const t = anim === undefined ? 0.62 : (anim % 2) / 2;
    const i = clamp(Math.round(t * 500), 0, r.pts.length - 1), F = r.pts[i][1];
    const on = key === 'soleus' ? sol : gas, off = key === 'soleus' ? gas : sol;
    tint(on, lerpHex(0xfca5a5, 0x991b1b, F)); tint(off, 0xe2e8f0);
    on.scale.set(1, 1 - 0.05 * F, 1); off.scale.set(1, 1, 1);
    const firing = r.stims.some((s) => t >= s && t < s + 0.012);
    pulses.set(firing ? [V(key === 'soleus' ? -0.06 : 0.08, 0.14, 0.03)] : []);
    tags.sol.set(V(-0.09, -0.15, 0), key === 'soleus' ? 'Soleus (real model): stimulated' : 'Soleus');
    tags.gas.set(V(0.11, -0.15, 0), key === 'gastroc' ? 'Gastrocnemius (real model): stimulated' : 'Gastrocnemius');
    tags.stim.set(V(key === 'soleus' ? -0.06 : 0.08, 0.16, 0.03), `Nerve impulses: ${rate} per second`);
    const fuse = fusionRate(key);
    const kind = r.stims.length <= 1 || rate < 3 ? 'Separate twitches' : r.ripple < 0.05 ? 'Fused (complete) tetanus' : r.ripple < 0.8 ? 'Summation: unfused tetanus (force ripples)' : 'Twitches that just begin to add';
    const out: Readout[] = [];
    out.push({ label: 'Muscle', value: `${M.name}: one twitch lasts about ${M.dur < 0.1 ? '1/15' : '1/5'} s` });
    out.push({ label: 'Pattern', value: show ? kind : HIDDEN });
    out.push({ label: 'Greatest force during the train', value: show ? `${Math.round(r.trainPeak * 100)}% of the maximum (one twitch alone: ${Math.round(single.peak * 100)}%)` : HIDDEN, bar: show ? { share: r.trainPeak, color: '#b91c1c' } : undefined });
    out.push({ label: 'Rate for a fused tetanus in this muscle', value: show ? `About ${fuse} per second` : HIDDEN });
    out.push({ label: 'Fibres', value: M.kind });
    if (show) out.push({ label: 'Force against time', value: 'A train of impulses for 0.6 s', curve: {
      title: `${M.name} force against time during a train of impulses, beside a single twitch`, x: 'Time (s)', y: '% of maximum', xMin: 0, xMax: 1, yMin: 0, yMax: 105,
      series: [{ label: 'Single twitch', color: '#94a3b8', points: single.pts.map(([a, b]) => [a, b * 100] as [number, number]), dashed: true }, { label: `${rate} per second`, color: '#b91c1c', points: r.pts.map(([a, b]) => [a, b * 100] as [number, number]) }], at: [t, F * 100] } });
    out.push({ label: 'Guyton values', value: 'A twitch lasts under 1/50 s in eye muscles, about 1/15 s in the gastrocnemius and about 1/5 s in the soleus; as the rate rises each contraction starts before the last has ended, the forces add (summation) and finally fuse into a smooth tetanus; every muscle mixes slow and fast fibres, in proportions that suit its work' });
    out.push({ label: 'On this view', value: 'The soleus and gastrocnemius are real Z-Anatomy models. The force is computed from summed twitches that saturate; the twitch shape, the saturation curve and a single twitch at 20% of the maximum are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { muscle: 'soleus', rate: 10, ...preset }, update, redraw);
}

// ---- smooth muscle ---------------------------------------------------------------------------------------------------
const TONE: Record<string, { name: string; tone: number; what: string }> = {
  rest: { name: 'Resting tone', tone: 0.35, what: 'Some calcium is always present, so the vessel keeps a steady partial contraction' },
  na: { name: 'Noradrenaline (sympathetic nerves)', tone: 0.85, what: 'Alpha receptors raise calcium inside the cells: more cross-bridges, the vessel narrows' },
  no: { name: 'Nitric oxide (from the lining)', tone: 0.1, what: 'Nitric oxide raises cyclic GMP, which lowers calcium and speeds myosin dephosphorylation: the vessel widens' },
};
const radiusOf = (tone: number) => 1 - 0.3 * tone;
const smoothCurve = (t: number) => { const x = (t - 0.075) / 0.5; return x <= 0 ? 0 : x * Math.exp(1 - x); };
function buildSmooth(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const redraw = { now: () => {} };
  const art = new THREE.Group(); root.add(art);
  void loadReal(`${UPPER(base)}/artery.glb`, (n) => n === 'Brachial artery', 0xdc2626, 0.95).then((g) => { fitInto(g, V(-0.17, 0, 0), 0.24); art.add(g); redraw.now(); });
  const C = V(0.07, 0, 0);
  const wall = new THREE.Mesh(new THREE.TorusGeometry(1, 0.28, 16, 48), new THREE.MeshStandardMaterial({ color: 0xf87171 }));
  wall.position.copy(C); root.add(wall);
  const cells = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xb91c1c })); root.add(m); return m; });
  const blood = dots(0xdc2626, 30, 0.0035); root.add(blood.object);
  const tags = { art: nameTag('#b91c1c'), wall: nameTag('#991b1b'), lumen: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const S = TONE[String(v.stim)] ?? TONE.rest;
    // playing: the change happens over the smooth muscle time course (onset after about 0.1 s, full after about 0.5 s)
    const t = anim === undefined ? 1 : (anim % 4) / 4 * 3;
    const k = anim === undefined ? 1 : clamp((t - 0.075) / 0.5, 0, 1);
    const tone = TONE.rest.tone + (S.tone - TONE.rest.tone) * k;
    const rf = radiusOf(tone), r0 = radiusOf(TONE.rest.tone), flow = (rf / r0) ** 4;
    const R = 0.06 * rf;
    wall.scale.set(R, R, R);
    cells.forEach((m, i) => { const a = (i / 12) * Math.PI * 2; m.position.set(C.x + Math.cos(a) * R, C.y + Math.sin(a) * R, 0.3 * R + 0.002); m.scale.set(0.018 * (1 - 0.2 * tone), 0.0045 * (1 + 0.4 * tone), 0.004); m.rotation.z = a + Math.PI / 2; });
    blood.set(scatter(Math.round(clamp(14 * flow, 2, 30)), C, V(R * 1.1, R * 1.1, 0.01), anim ?? 0, 4).filter((p) => p.distanceTo(C) < R * 0.7));
    tint(art, lerpHex(0xfca5a5, 0x991b1b, tone));
    tags.art.set(V(-0.17, -0.14, 0), 'Brachial artery (real model)');
    tags.wall.set(V(C.x + R + 0.02, C.y + 0.03, 0), 'Smooth muscle cells wrapped round the wall');
    tags.lumen.set(V(C.x, C.y - R - 0.03, 0), show ? `Radius ${Math.round((rf / r0) * 100)}% of resting` : 'Radius');
    const sk: [number, number][] = [], sm: [number, number][] = [];
    for (let i = 0; i <= 300; i++) { const x = i / 100; sk.push([x, g1(x, (1 / 15) / 4.9) * 100]); sm.push([x, smoothCurve(x) * 100]); }
    const out: Readout[] = [];
    out.push({ label: 'Stimulus', value: `${S.name}: ${S.what}` });
    out.push({ label: 'How smooth muscle contracts', value: 'Calcium binds calmodulin; calcium–calmodulin switches on myosin light-chain kinase, which phosphorylates the myosin heads so they can cycle on actin; myosin phosphatase reverses it. There is no troponin, and actin is anchored to dense bodies instead of Z discs' });
    out.push({ label: 'Vessel radius and flow', value: show ? `Radius ${Math.round((rf / r0) * 100)}% of resting; flow ${Math.round(flow * 100)}% (flow follows the fourth power of the radius)` : HIDDEN, tone: show && flow < 0.6 ? 'warn' : undefined, bar: show ? { share: clamp(flow / 2.5, 0, 1), color: '#dc2626' } : undefined });
    out.push({ label: 'Holding the tone', value: 'In the latch state heads stay attached for long periods, so tone is held with very little ATP' });
    if (show) out.push({ label: 'Time course: smooth against skeletal muscle', value: 'One contraction of each, scaled to the same peak', curve: {
      title: 'Force against time for one smooth muscle contraction and one skeletal muscle twitch', x: 'Time (s)', y: '% of peak', xMin: 0, xMax: 3, yMin: 0, yMax: 105,
      series: [{ label: 'Skeletal twitch (gastrocnemius)', color: '#94a3b8', points: sk }, { label: 'Smooth muscle', color: '#b91c1c', points: sm }], at: [t, smoothCurve(t) * 100] } });
    out.push({ label: 'Guyton values', value: 'Smooth muscle starts to contract 50 to 100 ms after it is excited, reaches full force about 0.5 s later and relaxes over 1 to 2 s, about 30 times as long as a skeletal twitch; it can hold the same tension with 1/10 to 1/300 of the energy' });
    out.push({ label: 'On this view', value: 'The brachial artery is a real Z-Anatomy model; the cross-section and cells are drawn. Teaching values: the tone levels, the radius change (up to 30%) and the contraction curve; flow from Poiseuille\'s law' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { stim: 'rest', ...preset }, update, redraw);
}
