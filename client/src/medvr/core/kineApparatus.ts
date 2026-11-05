// Apparatus and tissues (stage 58b): simple drawings with live numbers. Every formula is stated on screen.
//   mode 'springs'   two springs in series or in parallel carrying a weight: stiffness, stretch, stored energy.
//   mode 'stress'    stretching a tendon or ligament: the stress-strain curve (toe, linear, micro-failure, failure).
//   mode 'creep'     viscoelasticity: creep under a constant load, or stress relaxation at a constant length.
//   mode 'friction'  pushing a block (or a patient on a sliding board): static and sliding friction.
//   mode 'work'      lifting a weight: work, potential energy and power.
//   mode 'momentum'  landing from a drop: momentum, impulse, and why bending the knees lowers the force.
//   mode 'ball'      catching or throwing a medicine ball: momentum, impulse, work and energy.
//   mode 'recoil'    the Achilles tendon as a spring: energy stored on landing and returned at push-off.
// These are drawings (Simplified model): the tissue values are teaching values within published ranges, said so on
// screen. Sources: Nordin and Frankel 2012; Butler et al. 1978; Hall 2019; LeVeau 2011; Alexander and Bennet-Clark
// 1977; Simoneau et al. 2001.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { V, forceArrow, line, sm, tag, dot } from './kineJointParts';
import { nameTag } from './kineMarks';

const G = 9.81;
export type ApparatusMode = 'springs' | 'stress' | 'creep' | 'friction' | 'work' | 'momentum' | 'ball' | 'recoil';

// tissue teaching values (Nordin and Frankel 2012; Butler et al. 1978): toe end, linear end, peak, failure (strain),
// stiffness in the linear region (MPa), a typical cross-section (mm²)
const TISSUE = {
  tendon: { label: 'Tendon', toe: 0.02, lin: 0.05, peak: 0.08, fail: 0.1, E: 1200, area: 65, areaName: 'an Achilles tendon (about 65 mm²)' },
  ligament: { label: 'Ligament', toe: 0.03, lin: 0.07, peak: 0.11, fail: 0.14, E: 300, area: 44, areaName: 'an anterior cruciate ligament (about 44 mm²)' },
};
type TissueKey = keyof typeof TISSUE;
function stressAt(t: (typeof TISSUE)[TissueKey], e: number) {
  const st = (t.E * t.toe) / 2, sl = st + t.E * (t.lin - t.toe), sp = sl + t.E * (t.peak - t.lin) * 0.5;
  if (e <= 0) return 0;
  if (e <= t.toe) return (t.E / (2 * t.toe)) * e * e; // toe: the crimp straightens, stiffness rises
  if (e <= t.lin) return st + t.E * (e - t.toe); // linear: the fibres are straight and stretch elastically
  if (e <= t.peak) { const u = (e - t.lin) / (t.peak - t.lin); return sl + (sp - sl) * (2 * u - u * u); } // micro-failure: curve flattens
  if (e <= t.fail) return sp * (1 - (e - t.peak) / (t.fail - t.peak)); // failure: fibres rupture
  return 0;
}
function regionOf(t: (typeof TISSUE)[TissueKey], e: number) {
  if (e <= t.toe) return { name: 'Toe region', plain: 'The wavy (crimped) fibres are straightening: little force stretches the tissue.', tone: 'ok' as const };
  if (e <= t.lin) return { name: 'Linear (elastic) region', plain: 'The fibres are straight and stretch like a spring: take the load off and the tissue returns to its length.', tone: 'ok' as const };
  if (e <= t.peak) return { name: 'Micro-failure (plastic) region', plain: 'Some fibres are tearing: the tissue will not return fully to its length (a sprain or strain).', tone: 'warn' as const };
  if (e <= t.fail) return { name: 'Failure', plain: 'Most fibres have torn: a complete rupture.', tone: 'bad' as const };
  return { name: 'Ruptured', plain: 'The tissue has torn through and carries no force.', tone: 'bad' as const };
}
// friction teaching values (static, sliding)
const SURFACE: Record<string, { label: string; us: number; uk: number }> = {
  dry: { label: 'Rubber sole on a dry floor', us: 0.8, uk: 0.6 },
  wet: { label: 'Rubber sole on a wet tiled floor', us: 0.35, uk: 0.25 },
  socks: { label: 'Socks on a polished floor', us: 0.25, uk: 0.2 },
  board: { label: 'Sliding (transfer) board', us: 0.2, uk: 0.15 },
};

export async function buildApparatus(preset: PlayValues = {}): Promise<BuiltAsset> {
  const root = new THREE.Group();
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const steel = mat(0x94a3b8, { metalness: 0.4, roughness: 0.4 }), iron = mat(0x475569, { metalness: 0.3, roughness: 0.5 });
  const tissueM = mat(0xe8b48a), muscleM = mat(0xc2410c), boneM = mat(0xe9dfc9, { roughness: 0.75 }), floorM = mat(0x64748b, { roughness: 0.95 });
  const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

  // a coil spring drawn as a tube between two points
  function makeSpring(color: number) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat(color, { metalness: 0.5, roughness: 0.35 }));
    return {
      mesh,
      set(a: THREE.Vector3, b: THREE.Vector3, coils = 9, r = 0.012, tube = 0.0018) {
        const axis = b.clone().sub(a), len = axis.length();
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis.clone().normalize());
        const pts: THREE.Vector3[] = [];
        const n = coils * 16;
        for (let i = 0; i <= n; i++) {
          const f = i / n, ang = f * coils * Math.PI * 2;
          const end = f < 0.04 || f > 0.96; // straight ends
          pts.push(V(end ? 0 : Math.cos(ang) * r, f * len, end ? 0 : Math.sin(ang) * r).applyQuaternion(q).add(a));
        }
        mesh.geometry.dispose();
        mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, tube, 6, false);
      },
    };
  }

  // ---- all the drawing parts, shown or hidden by mode ----
  const parts: Record<string, THREE.Object3D> = {};
  const add = (k: string, o: THREE.Object3D) => { parts[k] = o; root.add(o); return o; };
  const ceiling = add('ceiling', box(0.24, 0.012, 0.06, steel));
  ceiling.position.set(0, 0.24, 0);
  const sp1 = makeSpring(0x0ea5e9), sp2 = makeSpring(0xf97316);
  add('sp1', sp1.mesh); add('sp2', sp2.mesh);
  const plate = add('plate', box(0.12, 0.008, 0.04, steel)), plate2 = add('plate2', box(0.05, 0.008, 0.04, steel));
  const weight = add('weight', box(0.06, 0.05, 0.06, iron));
  const floor = add('floor', box(0.6, 0.01, 0.2, floorM));
  floor.position.set(0, -0.2, 0);
  const clampT = add('clampT', box(0.08, 0.025, 0.05, steel)), clampB = add('clampB', box(0.08, 0.025, 0.05, steel));
  const strip = add('strip', box(0.04, 1, 0.012, tissueM)), stripLow = add('stripLow', box(0.04, 1, 0.012, tissueM));
  const fibres: THREE.Line[] = [];
  const fibreG = add('fibres', new THREE.Group());
  for (let i = 0; i < 5; i++) {
    const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x7c2d12 }));
    fibres.push(l);
    fibreG.add(l);
  }
  const gauge = add('gauge', box(0.02, 1, 0.02, mat(0x16a34a)));
  const gaugeBack = add('gaugeBack', box(0.03, 0.2, 0.01, mat(0x1e293b)));
  const block = add('block', box(0.12, 0.08, 0.08, mat(0x2563eb)));
  const pole = add('pole', box(0.008, 0.36, 0.008, steel));
  const startMark = add('startMark', box(0.06, 0.003, 0.03, mat(0x16a34a))), endMark = add('endMark', box(0.06, 0.003, 0.03, mat(0xdc2626)));
  const body = add('body', box(0.1, 0.12, 0.07, mat(0x2563eb)));
  const legSpring = makeSpring(0x0f766e);
  add('legSpring', legSpring.mesh);
  const ball = add('ball', new THREE.Mesh(new THREE.SphereGeometry(0.045, 32, 20), mat(0x7c2d12, { roughness: 0.8 })));
  const handL = add('handL', box(0.03, 0.08, 0.05, mat(0xd6a77a))), handR = add('handR', box(0.03, 0.08, 0.05, mat(0xd6a77a)));
  const calf = add('calf', new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), muscleM));
  calf.scale.set(0.8, 1.6, 0.8);
  const heel = add('heel', box(0.05, 0.035, 0.07, boneM)), foot = add('foot', box(0.17, 0.025, 0.07, boneM));
  const tendon = makeSpring(0xe8b48a);
  add('tendon', tendon.mesh);

  const arrows = { a: forceArrow('#dc2626', 0.003), b: forceArrow('#334155', 0.003), c: forceArrow('#16a34a', 0.003), d: forceArrow('#0ea5e9', 0.003) };
  for (const a of Object.values(arrows)) root.add(a.object, a.label);
  const tags = { a: tag('#0f766e'), b: tag('#7c3aed'), c: tag('#b45309') };
  for (const t of Object.values(tags)) root.add(t.object);
  // stage 58e: what each drawn part stands for, named on the drawing
  const names = { n1: nameTag('#0ea5e9'), n2: nameTag('#f97316'), n3: nameTag() };
  for (const t of Object.values(names)) root.add(t.object);
  const guide = line('#94a3b8', 0.7);
  root.add(guide);
  const mark = dot('#7c3aed', 0.004);
  root.add(mark);

  let values: PlayValues = {
    mode: 'springs', arrange: 'series', k1: 10, k2: 10, kg: 5,
    tissue: 'tendon', strain: 3, test: 'creep', time: 5,
    surface: 'dry', mass: 70, push: 300, lift: 10, height: 100, secs: 2,
    drop: 40, give: 10, ballKg: 3, speed: 6, action: 'catch', armPush: 50,
    timesBW: 5, stiff: 200, phase: 50, ...preset,
  };
  let out: Readout[] = [];
  let anim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cmT = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const L = (n: number, full = 600) => (n < 0.3 ? 0 : 0.03 + 0.12 * Math.sqrt(Math.min(n, full * 4) / full));

  function hideAll() {
    for (const o of Object.values(parts)) o.visible = false;
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of Object.values(names)) t.set(V(), '', false);
    guide.visible = mark.visible = false;
  }
  const show = (...ks: string[]) => ks.forEach((k) => (parts[k].visible = true));

  // ---------- springs in series or parallel ----------
  function springs(r: Readout[], answer: boolean) {
    const series = values.arrange !== 'parallel';
    const k1 = Math.max(1, num('k1', 10)), k2 = Math.max(1, num('k2', 10)); // N per cm
    const kg = anim !== undefined ? 10 * anim : Math.max(0, num('kg', 5));
    const F = kg * G;
    const k = series ? 1 / (1 / k1 + 1 / k2) : k1 + k2;
    const x = F / k; // cm
    const L0 = 0.08, top = 0.234;
    show('ceiling', 'sp1', 'sp2', 'weight');
    let wTop: number;
    if (series) {
      const x1 = F / k1, x2 = F / k2;
      const j = top - (L0 + x1 / 100);
      sp1.set(V(0, top, 0), V(0, j, 0));
      show('plate2');
      plate2.position.set(0, j - 0.004, 0);
      sp2.set(V(0, j - 0.008, 0), V(0, j - 0.008 - L0 - x2 / 100, 0));
      wTop = j - 0.008 - L0 - x2 / 100;
      r.push({ label: 'Arrangement', value: 'In series: one spring hangs from the other, so each carries the whole weight' });
      r.push({ label: 'Combined stiffness, 1 ÷ k = 1 ÷ k₁ + 1 ÷ k₂', value: `${k.toFixed(1)} N per cm (softer than either spring)` });
      r.push({ label: 'Each spring carries the whole weight', value: `Blue ${N(F)} stretches ${x1.toFixed(1)} cm; orange ${N(F)} stretches ${x2.toFixed(1)} cm` });
    } else {
      const j = top - (L0 + x / 100);
      sp1.set(V(-0.04, top, 0), V(-0.04, j, 0));
      sp2.set(V(0.04, top, 0), V(0.04, j, 0));
      show('plate');
      plate.position.set(0, j - 0.004, 0);
      wTop = j - 0.008;
      r.push({ label: 'Arrangement', value: 'In parallel: side by side, so they stretch the same amount and share the weight' });
      r.push({ label: 'Combined stiffness, k = k₁ + k₂', value: `${k.toFixed(1)} N per cm (stiffer than either spring)` });
      r.push({ label: 'The weight is shared in proportion to stiffness', value: `Blue carries ${N((k1 * x))}, orange ${N((k2 * x))}` });
    }
    weight.position.set(0, wTop - 0.025, 0);
    names.n1.set(series ? V(0, top - 0.03, 0) : V(-0.04, top - 0.03, 0), `Blue spring (stiffness ${k1} N per cm)`);
    names.n2.set(series ? V(0, wTop + 0.03, 0) : V(0.04, top - 0.03, 0), `Orange spring (stiffness ${k2} N per cm)`);
    names.n3.set(V(-0.03, wTop - 0.025, 0), `Load: ${kg.toFixed(1)} kg weight`);
    weight.scale.setScalar(0.6 + Math.min(1, kg / 10) * 0.6);
    arrows.b.set(V(0.07, wTop - 0.025, 0), V(0, -L(F, 100), 0), `Weight: ${kg.toFixed(1)} kg (${N(F)})`, answer && F > 0.3);
    r.push({ label: 'Stiffness of each spring', value: `Blue k₁ = ${k1} N/cm, orange k₂ = ${k2} N/cm` });
    r.push({ label: 'Total stretch = weight ÷ combined stiffness', value: answer ? `${N(F)} ÷ ${k.toFixed(1)} = ${x.toFixed(1)} cm` : 'Reveal to see' });
    r.push({ label: 'Energy stored = ½ × force × stretch', value: answer ? `${(0.5 * F * (x / 100)).toFixed(2)} J` : '–' });
    const kS = 1 / (1 / k1 + 1 / k2), kP = k1 + k2;
    const xMax = Math.max(1, (10 * G) / Math.min(kS, k1, k2));
    const pts = (kk: number): [number, number][] => [[0, 0], [xMax, kk * xMax]];
    r.push({ label: 'Force against stretch', value: `${k.toFixed(1)} N/cm`, curve: {
      title: 'Force against stretch for each spring and the two combinations', x: 'Stretch (cm)', y: 'Force (N)', xMin: 0, xMax, yMin: 0, yMax: Math.max(10 * G * 1.1, 1),
      series: [{ label: 'Blue', color: '#0ea5e9', points: pts(k1), dashed: true }, { label: 'Orange', color: '#f97316', points: pts(k2), dashed: true },
        { label: 'In series', color: '#334155', points: pts(kS), dashed: !series }, { label: 'In parallel', color: '#7c3aed', points: pts(kP), dashed: series }],
      at: answer ? [x, F] : undefined } });
    r.push({ label: 'In exercise', value: 'Two elastic bands used side by side (parallel) feel twice as stiff; one band tied to the end of another (series) feels softer and stretches further' });
  }

  // ---------- stress-strain ----------
  function stress(r: Readout[], answer: boolean) {
    const key = (values.tissue === 'ligament' ? 'ligament' : 'tendon') as TissueKey;
    const t = TISSUE[key];
    const e = (anim !== undefined ? anim * t.fail * 100 * 1.08 : Math.max(0, num('strain', 3))) / 100;
    const s = stressAt(t, e);
    const reg = regionOf(t, e);
    const L0 = 0.18, EX = 3; // drawn length; stretch drawn three times larger than real so it can be seen
    const len = L0 * (1 + e * EX), top = 0.17;
    show('clampT', 'clampB', 'strip', 'fibres');
    clampT.position.set(0, top + 0.0125, 0);
    clampB.position.set(0, top - len - 0.0125, 0);
    const torn = e > t.fail;
    if (torn) {
      show('stripLow');
      const half = len / 2 - 0.01;
      strip.scale.y = half; strip.position.set(0, top - half / 2, 0);
      stripLow.scale.y = half; stripLow.position.set(0, top - len + half / 2, 0);
    } else {
      strip.scale.y = len; strip.position.set(0, top - len / 2, 0);
    }
    const amp = 0.005 * Math.max(0, 1 - e / t.toe);
    const broken = e > t.lin ? Math.min(5, Math.ceil(((e - t.lin) / (t.fail - t.lin)) * 5)) : 0;
    fibres.forEach((f, i) => {
      const x = -0.016 + i * 0.008, pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 40; j++) {
        const y = top - (j / 40) * len;
        if (torn && Math.abs(j - 20) < 2) continue;
        pts.push(V(x + amp * Math.sin(j * 1.4 + i), y, 0.007));
      }
      f.geometry.dispose();
      f.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      (f.material as THREE.LineBasicMaterial).color.set(i < broken ? 0xdc2626 : 0x7c2d12);
    });
    const F = s * t.area; // MPa × mm² = N
    arrows.a.set(V(0, top - len - 0.03, 0), V(0, -L(F, 3000), 0), answer ? `Pull: ${N(F)}` : 'Pull', F > 0.3 && !torn);
    tags.a.set(V(0.05, top - len / 2, 0), answer ? reg.name : '', answer);
    names.n3.set(V(-0.025, top - len * 0.3, 0.007), `${t.label} specimen: collagen fibres (wavy at rest)`);
    r.push({ label: 'Tissue', value: `${t.label} (drawn stretched 3 times more than real, so the change can be seen)` });
    r.push({ label: 'Strain = change in length ÷ resting length', value: `${(e * 100).toFixed(1)}%` });
    r.push({ label: 'Stress = force ÷ cross-sectional area', value: answer ? `${s.toFixed(1)} MPa (N per mm²)` : 'Reveal to see' });
    r.push({ label: 'Region of the curve', value: answer ? `${reg.name}: ${reg.plain}` : 'Reveal to see', tone: answer ? reg.tone : undefined });
    r.push({ label: `Force for ${t.areaName}`, value: answer ? `${N(F)} (${(F / (70 * G)).toFixed(1)} × the weight of a 70 kg person)` : '–' });
    const pts: [number, number][] = [];
    for (let x = 0; x <= t.fail * 1.08; x += t.fail / 60) pts.push([x * 100, stressAt(t, x)]);
    r.push({ label: 'Stress against strain', value: answer ? `${s.toFixed(1)} MPa` : '–', curve: {
      title: `Stress-strain curve of ${t.label.toLowerCase()}`, x: 'Strain (%)', y: 'Stress (MPa)', xMin: 0, xMax: t.fail * 108, yMin: 0, yMax: Math.max(...pts.map((p) => p[1])) * 1.1,
      series: [{ label: t.label, color: '#b45309', points: pts }], at: answer ? [e * 100, s] : undefined,
      marks: [{ x: t.toe * 100, label: 'Toe ends' }, { x: t.lin * 100, label: 'Elastic limit' }, { x: t.peak * 100, label: 'Peak' }] } });
    r.push({ label: 'Normal daily activity', value: `Uses the toe and the start of the linear region, up to about ${Math.round(t.lin * 100 * 0.8)}% strain` });
  }

  // ---------- creep and stress relaxation ----------
  function creep(r: Readout[], answer: boolean) {
    const relax = values.test === 'relax';
    const T = anim !== undefined ? 30 * anim : Math.max(0, Math.min(30, num('time', 5)));
    const tau = 5; // minutes (teaching value)
    const f = 1 - Math.exp(-T / tau);
    const top = 0.17, L0 = 0.18;
    show('clampT', 'strip', 'fibres');
    names.n3.set(V(-0.025, top - 0.05, 0.007), 'Ligament or tendon specimen (collagen fibres)');
    clampT.position.set(0, top + 0.0125, 0);
    let len: number;
    if (relax) {
      len = L0 * 1.12; // held at a fixed length
      const stressNow = 30 * (0.6 + 0.4 * (1 - f));
      show('clampB', 'gauge', 'gaugeBack');
      clampB.position.set(0, top - len - 0.0125, 0);
      gaugeBack.position.set(0.09, 0.08, 0);
      gauge.scale.y = 0.18 * (stressNow / 30);
      gauge.position.set(0.09, -0.02 + (0.18 * (stressNow / 30)) / 2, 0.012);
      tags.b.set(V(0.09, 0.19, 0), answer ? `Force gauge: ${Math.round((stressNow / 30) * 100)}% of the starting force` : 'Force gauge', true);
      r.push({ label: 'Test', value: 'Stress relaxation: the tissue is stretched to a fixed length and held there' });
      r.push({ label: 'Time held', value: `${T.toFixed(1)} minutes` });
      r.push({ label: 'Force needed to keep it stretched', value: answer ? `${Math.round((stressNow / 30) * 100)}% of the starting force` : 'Reveal to see', tone: 'ok' });
      const pts: [number, number][] = [];
      for (let x = 0; x <= 30; x += 1) pts.push([x, 100 * (0.6 + 0.4 * Math.exp(-x / tau))]);
      r.push({ label: 'Force against time', value: answer ? `${Math.round((stressNow / 30) * 100)}%` : '–', curve: {
        title: 'Stress relaxation: force against time at a fixed length', x: 'Time (min)', y: 'Force (% of start)', xMin: 0, xMax: 30, yMin: 0, yMax: 110,
        series: [{ label: 'Force', color: '#16a34a', points: pts }], at: answer ? [T, (stressNow / 30) * 100] : undefined } });
      r.push({ label: 'In practice', value: 'A stretch held at the same position gets easier as the tissue relaxes; splints and serial casts hold a joint at a set position to use this' });
    } else {
      const e = 0.03 + 0.015 * f;
      len = L0 * (1 + e * 3);
      show('weight');
      weight.scale.setScalar(1);
      weight.position.set(0, top - len - 0.03, 0);
      arrows.b.set(V(0.06, top - len - 0.03, 0), V(0, -0.09, 0), 'Constant load', true);
      r.push({ label: 'Test', value: 'Creep: the same load hangs on the tissue the whole time' });
      r.push({ label: 'Time under load', value: `${T.toFixed(1)} minutes` });
      r.push({ label: 'Lengthening = starting stretch + slow creep', value: answer ? `3.0% at once, now ${(e * 100).toFixed(1)}% (it keeps lengthening, more slowly)` : 'Reveal to see', tone: 'ok' });
      const pts: [number, number][] = [];
      for (let x = 0; x <= 30; x += 1) pts.push([x, 3 + 1.5 * (1 - Math.exp(-x / tau))]);
      r.push({ label: 'Length change against time', value: answer ? `${(e * 100).toFixed(1)}%` : '–', curve: {
        title: 'Creep: strain against time under a constant load', x: 'Time (min)', y: 'Strain (%)', xMin: 0, xMax: 30, yMin: 0, yMax: 5,
        series: [{ label: 'Strain', color: '#b45309', points: pts }], at: answer ? [T, e * 100] : undefined } });
      r.push({ label: 'In practice', value: 'A gentle load held for a long time lengthens tissue (prolonged stretching, traction). After long slouched sitting the back ligaments have crept: take a minute to stand and move before lifting' });
    }
    strip.scale.y = len;
    strip.position.set(0, top - len / 2, 0);
    fibres.forEach((fb, i) => {
      const x = -0.016 + i * 0.008, pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 30; j++) pts.push(V(x, top - (j / 30) * len, 0.007));
      fb.geometry.dispose();
      fb.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      (fb.material as THREE.LineBasicMaterial).color.set(0x7c2d12);
    });
    r.push({ label: 'Why tissues do this', value: 'Tendons, ligaments and cartilage are viscoelastic: part spring, part thick fluid, so their response depends on time as well as load' });
  }

  // ---------- friction ----------
  function friction(r: Readout[], answer: boolean) {
    const sKey = SURFACE[String(values.surface)] ? String(values.surface) : 'dry';
    const sf = SURFACE[sKey];
    const m = Math.max(1, num('mass', 70));
    const P = anim !== undefined ? 900 * anim : Math.max(0, num('push', 300));
    const Wt = m * G, Nn = Wt, fsMax = sf.us * Nn, fk = sf.uk * Nn;
    const moves = P > fsMax;
    const f = moves ? fk : P;
    show('floor', 'block');
    const scale = 0.7 + Math.min(1, m / 100) * 0.5;
    block.scale.setScalar(scale);
    const by = -0.195 + 0.04 * scale;
    block.position.set(moves && answer ? 0.06 : 0, by, 0);
    const bx = block.position.x;
    arrows.a.set(V(bx - 0.06 * scale - L(P, 600) - 0.01, by, 0), V(L(P, 600), 0, 0), `Push: ${N(P)}`, P > 0.3);
    arrows.c.set(V(bx + 0.06 * scale + 0.005, -0.195, 0.045), V(L(f, 600), 0, 0).multiplyScalar(-1).add(V()), answer ? `Friction: ${N(f)}` : 'Friction', answer && f > 0.3);
    arrows.b.set(V(bx, by, 0.05), V(0, -L(Wt, 600), 0), `Weight: ${N(Wt)}`, true);
    arrows.d.set(V(bx + 0.03, -0.195 - L(Nn, 600), 0.05), V(0, L(Nn, 600), 0), `Floor pushes up (normal force): ${N(Nn)}`, true);
    r.push({ label: 'Surfaces', value: `${sf.label}: static μs ${sf.us}, sliding μk ${sf.uk} (teaching values)` });
    r.push({ label: 'Normal force = weight (on a level floor)', value: `${m} kg × 9.81 = ${N(Nn)}` });
    r.push({ label: 'Most friction before it slides = μs × normal force', value: `${sf.us} × ${N(Nn)} = ${N(fsMax)}` });
    r.push({ label: 'Push', value: N(P) });
    r.push({ label: 'Result', value: answer ? (moves ? `It slides. Sliding friction = μk × N = ${N(fk)}; the rest of the push speeds it up: a = (push − friction) ÷ mass = ${((P - fk) / m).toFixed(2)} m/s²` : `It stays still: friction matches the push (${N(P)}), up to ${N(fsMax)}`) : 'Reveal to see', tone: answer ? (moves ? 'warn' : 'ok') : undefined });
    const pts: [number, number][] = [];
    for (let x = 0; x <= 900; x += 15) pts.push([x, x <= fsMax ? x : fk]);
    r.push({ label: 'Friction against the push', value: answer ? N(f) : '–', curve: {
      title: 'Friction force against the push: it matches the push until the block starts to slide, then drops to sliding friction', x: 'Push (N)', y: 'Friction (N)', xMin: 0, xMax: 900, yMin: 0, yMax: Math.max(...pts.map((p) => p[1])) * 1.15,
      series: [{ label: 'Friction', color: '#16a34a', points: pts }], at: answer ? [P, f] : undefined, marks: [{ x: Math.round(fsMax), label: 'Starts to slide' }] } });
    r.push({ label: 'In practice', value: 'Walking needs friction under the foot: on wet or polished floors it can be too small and the foot slips. A sliding board does the opposite on purpose: low friction makes a transfer easier' });
  }

  // ---------- work, energy, power ----------
  function work(r: Readout[], answer: boolean) {
    const m = Math.max(0.5, num('lift', 10)), h = Math.max(1, num('height', 100)) / 100, t = Math.max(0.2, num('secs', 2));
    const p = anim !== undefined ? anim : 1; // how far up the lift
    const scale = 0.32 / 2; // 2 m shown as 32 cm
    show('floor', 'pole', 'weight', 'startMark', 'endMark');
    pole.position.set(-0.05, -0.2 + 0.18, 0);
    startMark.position.set(0, -0.195, 0);
    endMark.position.set(0, -0.195 + h * scale, 0);
    weight.scale.setScalar(0.6 + Math.min(1, m / 40) * 0.6);
    const wy = -0.195 + 0.025 * weight.scale.y + p * h * scale;
    weight.position.set(0, wy, 0);
    const W = m * G * h, P = W / t;
    arrows.a.set(V(0.06, -0.195, 0), V(0, h * scale, 0), `Height raised: ${cmT(h)}`, true);
    arrows.b.set(V(-0.06, wy, 0.04), V(0, -L(m * G, 200), 0), `Weight: ${N(m * G)}`, true);
    r.push({ label: 'Work = force × distance = weight × height', value: answer ? `${N(m * G)} × ${h.toFixed(2)} m = ${W.toFixed(0)} J` : 'Reveal to see' });
    r.push({ label: 'Potential energy gained = m g h (the same number)', value: answer ? `${W.toFixed(0)} J` : '–' });
    r.push({ label: 'Power = work ÷ time', value: answer ? `${W.toFixed(0)} J ÷ ${t.toFixed(1)} s = ${P.toFixed(0)} W` : 'Reveal to see', tone: 'ok' });
    r.push({ label: 'If it were dropped: speed at the floor, v = √(2 g h)', value: `${Math.sqrt(2 * G * h).toFixed(2)} m/s, kinetic energy ${W.toFixed(0)} J` });
    r.push({ label: 'For comparison', value: `Climbing one flight of stairs (3 m) for a 70 kg person: ${(70 * G * 3).toFixed(0)} J of work; in 10 s that is ${((70 * G * 3) / 10).toFixed(0)} W` });
    const pts: [number, number][] = [];
    for (let x = 0.5; x <= 5; x += 0.25) pts.push([x, W / x]);
    r.push({ label: 'Power against the time taken', value: answer ? `${P.toFixed(0)} W` : '–', curve: {
      title: 'The same work done faster needs more power', x: 'Time taken (s)', y: 'Power (W)', xMin: 0.5, xMax: 5, yMin: 0, yMax: (W / 0.5) * 1.05,
      series: [{ label: 'Power', color: '#dc2626', points: pts }], at: answer ? [t, P] : undefined } });
  }

  // ---------- momentum and impulse in landing ----------
  function momentum(r: Readout[], answer: boolean) {
    const m = Math.max(10, num('mass', 70)), h = Math.max(1, num('drop', 40)) / 100, d = Math.max(1, num('give', 10)) / 100;
    const v = Math.sqrt(2 * G * h), p = m * v, t = (2 * d) / v, Favg = p / t + m * G;
    const ph = anim !== undefined ? anim : 1;
    show('floor', 'body', 'legSpring');
    const legLen = 0.14 - d * 0.5 * ph; // the cushion (bending legs) shortens by the give, drawn half size
    legSpring.set(V(0, -0.195, 0), V(0, -0.195 + legLen, 0), 6, 0.025, 0.003);
    body.position.set(0, -0.195 + legLen + 0.06, 0);
    arrows.a.set(V(0.09, -0.195 + legLen + 0.12, 0), V(0, -L(v * 30, 100), 0), `Speed on landing: ${v.toFixed(2)} m/s`, true);
    arrows.c.set(V(-0.09, -0.195 - 0.005, 0), V(0, L(Favg, 1500), 0), answer ? `Average floor force: ${N(Favg)}` : 'Floor force', answer);
    r.push({ label: 'Speed on landing, v = √(2 g h)', value: `√(2 × 9.81 × ${h.toFixed(2)}) = ${v.toFixed(2)} m/s` });
    r.push({ label: 'Momentum = mass × velocity', value: `${m} × ${v.toFixed(2)} = ${p.toFixed(0)} kg·m/s` });
    r.push({ label: 'Impulse needed to stop = the momentum (the same however you land)', value: `${p.toFixed(0)} N·s` });
    r.push({ label: 'Stopping time = 2 × distance the body sinks ÷ landing speed', value: answer ? `2 × ${cmT(d)} ÷ ${v.toFixed(2)} m/s = ${(t * 1000).toFixed(0)} ms` : 'Reveal to see' });
    r.push({ label: 'Average floor force = impulse ÷ time + body weight', value: answer ? `${N(Favg)} (${(Favg / (m * G)).toFixed(1)} × body weight)` : 'Reveal to see', tone: answer ? (Favg / (m * G) > 6 ? 'bad' : Favg / (m * G) > 3 ? 'warn' : 'ok') : undefined });
    // force-time pulses (half-sines with the same impulse): stiff landing (2 cm) and this landing
    const pulse = (dd: number): [number, number][] => {
      const tt = (2 * dd) / v, peak = (Math.PI / 2) * (p / tt) + m * G;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 30; i++) { const x = (i / 30) * tt; pts.push([x * 1000, m * G + (peak - m * G) * Math.sin((Math.PI * x) / tt)]); }
      return pts;
    };
    const stiff = pulse(0.02), now = pulse(d);
    r.push({ label: 'Floor force against time', value: answer ? N(Favg) : '–', curve: {
      title: 'Floor force against time for a stiff landing and for this landing: the areas (impulses) are equal', x: 'Time (ms)', y: 'Force (N)', xMin: 0, xMax: Math.max(stiff[stiff.length - 1][0], now[now.length - 1][0]) * 1.05, yMin: 0, yMax: Math.max(...stiff.map((q) => q[1]), ...now.map((q) => q[1])) * 1.05,
      series: [{ label: 'Stiff (2 cm)', color: '#dc2626', points: stiff, dashed: true }, { label: 'This landing', color: '#16a34a', points: now }] } });
    r.push({ label: 'In practice', value: 'Bending the hips, knees and ankles on landing spreads the same impulse over a longer time, so the peak force on the joints falls; this is taught in landing and jump training' });
  }

  // ---------- medicine ball ----------
  function medBall(r: Readout[], answer: boolean) {
    const m = Math.max(0.5, num('ballKg', 3));
    const throwIt = values.action === 'throw';
    show('ball', 'handL', 'handR');
    ball.scale.setScalar(0.8 + Math.min(1, m / 5) * 0.5);
    if (throwIt) {
      const F = Math.max(0, num('push', 300)), d = Math.max(0.05, num('armPush', 50) / 100);
      const v = Math.sqrt((2 * F * d) / m), t = (2 * d) / Math.max(v, 1e-3);
      const ph = anim !== undefined ? anim : 1;
      const x = -0.12 + ph * 0.18;
      ball.position.set(x, 0.02, 0);
      handL.position.set(x - 0.06, 0.02, -0.03); handR.position.set(x - 0.06, 0.02, 0.03);
      arrows.a.set(V(x - 0.1, 0.09, 0), V(L(F, 400), 0, 0), `Push from the arms: ${N(F)} over ${cmT(d)}`, true);
      arrows.c.set(V(x + 0.06, 0.02, 0), V(L(v * 30, 100), 0, 0), answer ? `Ball leaves at ${v.toFixed(1)} m/s` : 'Release speed', answer);
      r.push({ label: 'Action', value: 'Throwing (a chest pass)' });
      r.push({ label: 'Work done on the ball = force × distance pushed', value: `${N(F)} × ${d.toFixed(2)} m = ${(F * d).toFixed(0)} J` });
      r.push({ label: 'Release speed, from ½ m v² = work', value: answer ? `${v.toFixed(1)} m/s` : 'Reveal to see' });
      r.push({ label: 'Momentum given = impulse = force × time', value: answer ? `${(m * v).toFixed(1)} kg·m/s (push lasts about ${(t * 1000).toFixed(0)} ms)` : '–' });
      r.push({ label: 'In practice', value: 'A longer push (stepping in, using the trunk and legs) gives the ball more speed for the same arm force' });
      return;
    }
    const v = Math.max(0.5, num('speed', 6)), d = Math.max(0.01, num('give', 10) / 100);
    const p = m * v, KE = 0.5 * m * v * v, t = (2 * d) / v, F = KE / d;
    const ph = anim !== undefined ? anim : 1;
    const x = 0.14 - ph * 0.16;
    ball.position.set(x, 0.02, 0);
    const hx = Math.min(x - 0.05, -0.02 - d * 0.3 * ph);
    handL.position.set(hx, 0.02, -0.035); handR.position.set(hx, 0.02, 0.035);
    arrows.a.set(V(x + 0.1, 0.1, 0), V(-L(v * 30, 100), 0, 0), `Ball: ${m} kg at ${v.toFixed(1)} m/s`, true);
    arrows.c.set(V(hx - 0.02, -0.05, 0), V(L(F, 600), 0, 0), answer ? `Average force on the hands: ${N(F)}` : 'Force on the hands', answer);
    r.push({ label: 'Action', value: 'Catching' });
    r.push({ label: 'Momentum = mass × velocity', value: `${m} × ${v.toFixed(1)} = ${p.toFixed(1)} kg·m/s` });
    r.push({ label: 'Kinetic energy = ½ m v²', value: `${KE.toFixed(0)} J` });
    r.push({ label: 'Hands give (move back while catching)', value: cmT(d) });
    r.push({ label: 'Stopping time = 2 × give ÷ speed', value: answer ? `${(t * 1000).toFixed(0)} ms` : 'Reveal to see' });
    r.push({ label: 'Average force on the hands = kinetic energy ÷ give (= momentum ÷ time)', value: answer ? `${N(F)}` : 'Reveal to see', tone: answer ? (F > 600 ? 'bad' : F > 250 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'In practice', value: 'Soft hands that move back with the ball stop the same momentum over a longer time, so the force on the fingers and wrists is smaller' });
  }

  // ---------- tendon recoil ----------
  function recoil(r: Readout[], answer: boolean) {
    const m = Math.max(30, num('mass', 70)), xBW = Math.max(0.5, num('timesBW', 5)), k = Math.max(50, num('stiff', 200)); // N/mm
    const ph = anim !== undefined ? anim : Math.max(0, Math.min(100, num('phase', 50))) / 100;
    const Fmax = xBW * m * G, xMax = Fmax / k; // mm
    const loadF = Fmax * Math.sin(Math.PI * ph), x = loadF / k;
    const E = 0.5 * Fmax * (xMax / 1000), back = E * 0.9;
    show('floor', 'calf', 'heel', 'foot', 'tendon');
    foot.position.set(0.04, -0.18, 0);
    const lift = 0.02 * (1 - Math.sin(Math.PI * ph)); // the heel lowers as the tendon is loaded
    heel.position.set(-0.04, -0.165 + lift, 0);
    calf.position.set(-0.04, 0.12, 0);
    const L0 = 0.14, drawn = L0 + (x / 1000) * 6; // stretch drawn six times larger
    tendon.set(V(-0.04, -0.15 + lift, 0), V(-0.04, -0.15 + lift + drawn, 0), 10, 0.008, 0.0028);
    calf.position.y = -0.15 + lift + drawn + 0.07;
    arrows.a.set(V(-0.1, -0.15 + lift + drawn / 2 + 0.05, 0), V(0, L(loadF, 3000), 0), `Tendon force: ${N(loadF)} (${(loadF / (m * G)).toFixed(1)} × body weight)`, loadF > 1);
    tags.a.set(V(0.02, -0.15 + lift + drawn / 2, 0), `Achilles tendon stretched ${x.toFixed(1)} mm`, true);
    r.push({ label: 'Point of the hop', value: ph < 0.45 ? 'Landing: the tendon is being stretched' : ph <= 0.55 ? 'The lowest point: the tendon is stretched most' : 'Push-off: the tendon is springing back' });
    r.push({ label: 'Tendon force now', value: `${N(loadF)} (peak ${(xBW).toFixed(1)} × body weight)` });
    r.push({ label: 'Stretch = force ÷ stiffness', value: `${N(Fmax)} ÷ ${k} N/mm = ${xMax.toFixed(1)} mm at the peak` });
    r.push({ label: 'Energy stored = ½ × force × stretch', value: answer ? `${E.toFixed(1)} J at each landing` : 'Reveal to see' });
    r.push({ label: 'Energy given back at push-off (about 90%; the rest is lost as heat)', value: answer ? `${back.toFixed(1)} J returned, ${(E - back).toFixed(1)} J lost` : 'Reveal to see', tone: 'ok' });
    const loading: [number, number][] = [], unloading: [number, number][] = [];
    for (let i = 0; i <= 20; i++) { const xx = (i / 20) * xMax; loading.push([xx, k * xx]); unloading.push([xx, k * xx * Math.pow(xx / xMax, 0.25)]); }
    r.push({ label: 'Force against stretch, loading and unloading', value: answer ? `${(E - back).toFixed(1)} J lost per hop` : '–', curve: {
      title: 'Tendon force against stretch: the unloading line lies below the loading line, and the area between them is the energy lost', x: 'Stretch (mm)', y: 'Force (N)', xMin: 0, xMax: xMax * 1.05, yMin: 0, yMax: Fmax * 1.1,
      series: [{ label: 'Landing (loading)', color: '#dc2626', points: loading }, { label: 'Push-off (unloading)', color: '#16a34a', points: unloading }], at: [x, loadF] } });
    r.push({ label: 'Why it matters', value: 'The calf muscle stays nearly the same length while the tendon stretches and recoils like a spring, so hopping and running cost less energy. Stiffer tendons store less for the same force' });
  }

  function update() {
    hideAll();
    const answer = values.hideAnswer !== true;
    const r: Readout[] = [];
    const mode = String(values.mode) as ApparatusMode;
    if (mode === 'stress') stress(r, answer);
    else if (mode === 'creep') creep(r, answer);
    else if (mode === 'friction') friction(r, answer);
    else if (mode === 'work') work(r, answer);
    else if (mode === 'momentum') momentum(r, answer);
    else if (mode === 'ball') medBall(r, answer);
    else if (mode === 'recoil') recoil(r, answer);
    else springs(r, answer);
    out = r;
  }
  update();

  return {
    object: root,
    labels: [...Object.values(arrows).map((a) => a.label), ...Object.values(tags).map((t) => t.object), ...Object.values(names).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.6, t % 6) * (1 - sm(3.4, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
