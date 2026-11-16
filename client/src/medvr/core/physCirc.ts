// Physiology P4, the circulation (Guyton and Hall, 12th ed., ch. 14 to 22 and 24, for facts and normal values only; all
// wording, drawings and graphs are Ossevia's own, computed by physCircModel.ts, which builds on the P3 heart model).
// Real Z-Anatomy parts: the arteries and veins of the thorax, abdomen and limbs, the heart chambers and lungs, the kidneys,
// the calf muscles and the leg's skin. Drawn: the magnified vessel segments, the capillary and the lymph vessels.
//   modes: poiseuille, pressures, compliance, capillary, oedema, localflow, baroreflex, renal, covr, failure, shock.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { bakeWorld } from './kineBody';
import { physArrow } from './physFoundation';
import { dots as cellDots } from './physCell';
/** Instanced dots that are never culled (they start empty, so their bounding sphere would be computed empty). */
export const dots = (color: number, max: number, r?: number) => { const d = cellDots(color, max, r); d.object.frustumCulled = false; return d; };
import * as C from './physCircModel';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const HIDDEN = 'Answer hidden until the reveal';
const f0 = (x: number) => x.toFixed(0).replace('-', '−'), f1 = (x: number) => x.toFixed(1).replace('-', '−'), f2 = (x: number) => x.toFixed(2).replace('-', '−');
export const lerpHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();
const num = (v: PlayValues, k: string, d: number, a: number, b: number) => clamp(Number(v[k] ?? d), a, b);
export const memo = <T>(m: Map<string, T>, key: string, f: () => T): T => { const hit = m.get(key); if (hit !== undefined) return hit; const r = f(); m.set(key, r); if (m.size > 40) m.delete(m.keys().next().value as string); return r; };

// ---- real parts ---------------------------------------------------------------------------------------------------------
export type Place = { c: THREE.Vector3; s: number };
export type Part = { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; centre: THREE.Vector3; atlas: THREE.Vector3 };
export type Spec = { url: string; names: Record<string, (n: string) => boolean>; color: Record<string, number>; opacity?: number };
export type Real = {
  group: THREE.Group; parts: Record<string, Part[]>; place: Place;
  tint: (k: string, hex: number) => void; each: (k: string, f: (p: Part) => void) => void;
  size: (k: string, kk: number) => void; swell: (k: string, kx: number) => void; opacity: (k: string, o: number) => void;
  at: (x: number, y: number, z: number) => THREE.Vector3;
};
export function real(base: string, place: Place, specs: Spec[], onLoad: () => void): Real {
  const group = new THREE.Group(), { c, s } = place;
  const R: Real = {
    group, parts: {}, place,
    at: (x, y, z) => V((x - c.x) * s, (y - c.y) * s, (z - c.z) * s),
    tint(k, hex) { for (const p of R.parts[k] ?? []) p.mat.color.setHex(hex); },
    each(k, f) { for (const p of R.parts[k] ?? []) f(p); },
    size(k, kk) { for (const p of R.parts[k] ?? []) { p.mesh.scale.setScalar(s * kk); p.mesh.position.copy(c).multiplyScalar(-s * kk).add(p.centre.clone().multiplyScalar(1 - kk)); } },
    swell(k, kx) { for (const p of R.parts[k] ?? []) { p.mesh.scale.set(s * kx, s, s * kx); p.mesh.position.set(-c.x * s * kx + p.centre.x * (1 - kx), -c.y * s, -c.z * s * kx + p.centre.z * (1 - kx)); } },
    opacity(k, o) { for (const p of R.parts[k] ?? []) { p.mat.transparent = o < 1; p.mat.opacity = o; p.mat.depthWrite = o >= 0.85; } },
  };
  const load = async (sp: Spec) => {
    try {
      const gl = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}/${sp.url}`);
      gl.scene.updateMatrixWorld(true);
      gl.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        for (const [k, test] of Object.entries(sp.names)) if (test(name)) {
          const op = sp.opacity ?? 0.95;
          const mat = new THREE.MeshStandardMaterial({ color: sp.color[k] ?? 0xdc2626, roughness: 0.55, transparent: op < 1, opacity: op, depthWrite: op >= 0.85 });
          const mesh = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld), mat);
          mesh.name = name; mesh.scale.setScalar(s); mesh.position.copy(c).multiplyScalar(-s);
          const centre = new THREE.Box3().setFromObject(mesh).getCenter(V());
          (R.parts[k] ??= []).push({ mesh, mat, centre, atlas: centre.clone().divideScalar(s).add(c) });
          group.add(mesh);
          break;
        }
      });
    } catch { /* no model (tests): the drawn parts and readouts still work */ }
  };
  void Promise.all(specs.map(load)).then(onLoad);
  return R;
}
export const ARTCOL = 0xdc2626, VEINCOL = 0x1d4ed8;
const isPulm = (n: string) => /lung|pulmonary|Bifurcation of pulmonary/i.test(n);
export const vessels = (region: string, opacity = 0.95): Spec[] => [
  { url: `${region}/artery.glb`, names: { part: isPulm, art: () => true }, color: { part: 0x2563eb, art: ARTCOL }, opacity },
  { url: `${region}/vein.glb`, names: { pvein: isPulm, vein: () => true }, color: { pvein: 0xdc2626, vein: VEINCOL }, opacity },
];
export const HEART: Spec = { url: 'thorax/organ.glb', names: { ra: (n) => n === 'Right atrium', rv: (n) => n === 'Right ventricle', la: (n) => n === 'Left atrium', lv: (n) => n === 'Left ventricle', lung: (n) => /lobe of (left|right) lung/.test(n) },
  color: { ra: 0x7f1d1d, rv: 0x7f1d1d, la: 0xb91c1c, lv: 0xb91c1c, lung: 0xf9a8d4 }, opacity: 0.75 };
export const BODY: Place = { c: V(0, 0.78, 0.01), s: 0.42 };
const bodyParts = (base: string, onLoad: () => void) => ({ R: real(base, BODY, [...['thorax', 'abdomen', 'lower-limb', 'upper-limb'].flatMap((r) => vessels(r, 0.9)), HEART], onLoad) });
/** Pressure colour: pale (0 mmHg) to deep red (120 mmHg) in arteries; pale to deep blue (0 to 30) in veins. */
export const artHex = (p: number) => lerpHex(0xfecaca, 0x991b1b, p / 120), veinHex = (p: number) => lerpHex(0xbfdbfe, 0x1e3a8a, p / 30);
function tintByPressure(R: Real, map: number, ven: number, standing = false, walking = false, lowFlow = 1) {
  const hyd = (y: number) => (standing ? C.MMHG_PER_CM * Math.max(0, (1.3 - y) * 100) - C.MMHG_PER_CM * Math.max(0, (y - 1.3) * 100) : 0);
  R.each('art', (p) => p.mat.color.setHex(artHex((map + hyd(p.atlas.y)) * lowFlow)));
  R.each('vein', (p) => p.mat.color.setHex(veinHex(Math.max(0, ven + (walking && p.atlas.y < 0.9 ? 0.2 : 1) * hyd(p.atlas.y)))));
}
function heartBeat(R: Real, phase: number, edvK = 1) {
  const sq = phase < 0.35 ? Math.sin((Math.PI * phase) / 0.35) : 0, k = Math.cbrt(clamp(edvK, 0.5, 1.8)) * (1 - 0.12 * sq);
  R.size('lv', k); R.size('rv', k);
  R.tint('lv', lerpHex(0x991b1b, 0xf97316, sq)); R.tint('rv', lerpHex(0x991b1b, 0xf97316, sq));
}
export function asset(root: THREE.Group, labels: THREE.Object3D[], start: PlayValues, update: (v: PlayValues, anim: number | undefined) => Readout[], redraw: { now: () => void }): BuiltAsset {
  let values = start, anim: number | undefined, out: Readout[] = [];
  const run = () => { out = update(values, anim); };
  redraw.now = run;
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; run(); },
    animate(t) { anim = t <= 0 ? undefined : t; run(); },
    readouts: () => out,
  };
}
/** A drawn tube along points, with its own material (for magnified vessels and lymph vessels). */
export function tubeAlong(points: THREE.Vector3[], r: number, color: number, opacity = 0.45) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, r, 16, false),
    new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.85, side: THREE.DoubleSide }));
}

/** A part's centreline in scene coordinates (vertices bucketed by height, top first): for drops running down a ureter. */
export function centreline(p: Part, n = 24): THREE.Vector3[] {
  p.mesh.updateMatrix();
  const pos = p.mesh.geometry.getAttribute('position'), v = V(), sum: THREE.Vector3[] = [], cnt: number[] = [];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(p.mesh.matrix); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
  for (let k = 0; k < n; k++) { sum.push(V()); cnt.push(0); }
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(p.mesh.matrix); const k = clamp(Math.floor(((hi - v.y) / Math.max(1e-6, hi - lo)) * n), 0, n - 1); sum[k].add(v); cnt[k]++; }
  return sum.map((x, k) => (cnt[k] ? x.divideScalar(cnt[k]) : null)).filter((x): x is THREE.Vector3 => x !== null);
}

export async function buildPhysCirc(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'pressures')) {
    case 'poiseuille': return buildPoiseuille(base, preset);
    case 'compliance': return buildCompliance(base, preset);
    case 'capillary': return buildCapillary(preset);
    case 'oedema': return buildOedema(base, preset);
    case 'localflow': return buildLocalFlow(base, preset);
    case 'baroreflex': return buildBaroreflex(base, preset);
    case 'renal': return buildRenal(base, preset);
    case 'covr': return buildCoVr(base, preset);
    case 'failure': return buildFailure(base, preset);
    case 'shock': return buildShock(base, preset);
    default: return buildPressures(base, preset);
  }
}

// ---- 1. pressure, flow and resistance ----------------------------------------------------------------------------------
function buildPoiseuille(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(-0.075, 0.72, 0.01), s: 1.1 }, vessels('lower-limb', 0.85), () => redraw.now()); root.add(R.group);
  // the magnified segment(s) to the right of the thigh
  const seg = new THREE.Group(); seg.position.set(0.2, 0.02, 0); root.add(seg);
  const blood = dots(0xb91c1c, 160, 0.0028); seg.add(blood.object);
  let tubes: THREE.Mesh[] = [];
  const tags = { art: nameTag('#991b1b'), seg: nameTag('#0f172a'), p1: nameTag('#991b1b'), p2: nameTag('#1d4ed8') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const dp = num(v, 'dp', 10, 0, 100), r = num(v, 'r', 1, 0.25, 4), len = num(v, 'len', 10, 2, 40), hct = num(v, 'hct', 0.42, 0.1, 0.7);
    const arr = (['one', 'series', 'parallel'].includes(String(v.arr)) ? String(v.arr) : 'one') as C.Arr;
    const q = C.poiseuille({ dp, r, len, hct, arr }), ref = C.poiseuille({});
    // redraw the segment(s): radius drawn ×15 (1 mm → 15 mm), length to scale ×0.6
    for (const m of tubes) seg.remove(m);
    const rd = 0.009 * r, L = clamp(0.009 * len, 0.06, 0.3);
    const paths = arr === 'series' ? [[V(-L, 0.06), V(0, 0.06)], [V(0, 0.06), V(L, 0.06)]] : arr === 'parallel' ? [[V(-L / 2, 0.06 + rd * 1.6), V(L / 2, 0.06 + rd * 1.6)], [V(-L / 2, 0.06 - rd * 1.6), V(L / 2, 0.06 - rd * 1.6)]] : [[V(-L / 2, 0.06), V(L / 2, 0.06)]];
    tubes = paths.map((p) => tubeAlong(p, rd, 0xef4444, 0.3)); for (const m of tubes) seg.add(m);
    // a parabolic velocity profile: dots near the centre move fastest
    const t = anim ?? 0, pts: THREE.Vector3[] = [], speed = clamp(q.v * 2, 0.02, 1.2);
    paths.forEach((p, pi) => {
      const x0 = p[0].x, x1 = p[1].x, y = p[0].y;
      for (let i = 0; i < 60; i++) {
        const rr = ((i * 37) % 60) / 60, ang = i * 2.39, u = 1 - rr * rr, ph = ((i * 0.618 + pi * 0.3 + t * speed * u) % 1 + 1) % 1;
        pts.push(V(x0 + (x1 - x0) * ph, y + rd * 0.85 * rr * Math.cos(ang), rd * 0.85 * rr * Math.sin(ang)));
      }
    });
    blood.set(pts);
    tags.art.set(R.at(-0.06, 0.75, 0.02), 'Femoral artery (real)');
    tags.seg.set(V(0.2, 0.08 + rd * 4 + 0.02, 0), `Drawn segment (radius ×9): radius ${f2(r)} mm, length ${f0(len)} cm${arr === 'series' ? ' (two in series)' : arr === 'parallel' ? ' (two in parallel)' : ''}`);
    tags.p1.set(V(0.2 - (arr === 'series' ? L : L / 2) - 0.02, 0.08, 0), `In: +${f0(dp)} mmHg`); tags.p2.set(V(0.2 + (arr === 'series' ? L : L / 2) + 0.02, 0.08, 0), 'Out: 0');
    const flowR = (rr: number) => C.poiseuille({ dp, r: rr, len, hct, arr }).flow;
    const rPts: [number, number][] = [], lin: [number, number][] = [];
    for (let x = 0.25; x <= 4.001; x += 0.125) { rPts.push([x, flowR(x)]); lin.push([x, flowR(r) * (x / r)]); }
    const yMax = Math.max(...rPts.map((p) => p[1]));
    const out: Readout[] = [];
    out.push({ label: 'Flow', value: show ? `${q.flow >= 10 ? f0(q.flow) : f2(q.flow)} mL/min (${f1(q.flow / ref.flow)} times the starting settings)` : HIDDEN, bar: show ? { share: clamp(q.flow / (yMax || 1), 0, 1), color: '#dc2626' } : undefined });
    out.push({ label: 'Resistance', value: show ? `${q.R.toPrecision(2)} mmHg per mL/min${arr === 'series' ? ' (two in series: they add)' : arr === 'parallel' ? ' (two in parallel: half of one)' : ''}; viscosity ${f1(q.eta)} times water` : HIDDEN });
    out.push({ label: 'Velocity and flow pattern', value: show ? `Mean ${f1(q.v * 100)} cm/s, ${f1(q.peak * 100)} cm/s at the centre (parabolic profile). Reynolds number ${f0(q.re)}: ${q.re > 2000 ? 'turbulent, even in a straight vessel (a murmur or bruit)' : q.re > 300 ? 'laminar here, but eddies form at branches' : 'laminar (streamlined)'}` : HIDDEN });
    out.push({ label: 'The rule', value: 'Flow = pressure difference ÷ resistance. Resistance rises in proportion to length and viscosity and falls with the fourth power of the radius: halve the radius and the flow falls to a sixteenth. Resistances in series add; in parallel the total is smaller than any one of them' });
    if (show) out.push({ label: 'Flow against radius', value: 'Dashed: what the flow would be if it followed the radius in simple proportion', curve: {
      title: 'Flow against vessel radius for these settings', x: 'Radius (mm)', y: 'mL/min', xMin: 0.25, xMax: 4, yMin: 0, yMax: yMax * 1.05,
      series: [{ label: 'Fourth-power rule', color: '#dc2626', points: rPts }, { label: 'In simple proportion', color: '#94a3b8', points: lin, dashed: true }], at: [r, q.flow] } });
    out.push({ label: 'Guyton values', value: 'Viscosity of blood is about 3 times that of water at a haematocrit of 40% and about 10 times at 70%; a fourfold rise in vessel diameter raises flow about 256 times; the arterioles, with strong muscular walls, set most of the systemic resistance' });
    out.push({ label: 'On this view', value: 'The arteries are the real Z-Anatomy right leg; the magnified segment is drawn (radius ×15). Flows come from Poiseuille\'s law for one straight vessel; the viscosity curve is a teaching fit through the textbook anchors. The smooth muscle view (nerve and muscle) shows the same fourth-power rule for one artery' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { dp: 10, r: 1, len: 10, hct: 0.42, arr: 'one', ...preset }, update, redraw);
}

// ---- 2. pressures round the circulation --------------------------------------------------------------------------------
function buildPressures(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const { R } = bodyParts(base, () => redraw.now()); root.add(R.group);
  const tags = { here: nameTag('#0f172a'), foot: nameTag('#1d4ed8'), head: nameTag('#991b1b') };
  for (const t of Object.values(tags)) root.add(t.object);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207 })); root.add(marker);
  // a path for the marker: aortic valve → down the aorta and leg arteries → foot → back up the leg veins → right atrium
  const path = [R.at(0.01, 1.33, 0.03), R.at(0.01, 1.1, 0.0), R.at(-0.06, 0.8, 0.02), R.at(-0.08, 0.4, -0.03), R.at(-0.06, 0.06, 0.0), R.at(-0.04, 0.4, 0.0), R.at(-0.06, 0.8, 0.03), R.at(-0.01, 1.1, 0.02), R.at(-0.015, 1.29, 0.03)];
  const curve = new THREE.CatmullRomCurve3(path);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const posture = (['lying', 'standing', 'walking'].includes(String(v.posture)) ? String(v.posture) : 'lying') as C.Posture;
    const tone = num(v, 'tone', 1, 0.4, 2.5);
    const x = anim === undefined ? num(v, 'at', 0.3, 0, 1) : (anim % 10) / 10;
    const pr = C.pressureProfile({ tone, posture }), here = pr.at(x), seg = pr.segOf(x);
    marker.position.copy(curve.getPointAt(clamp(x, 0, 1)));
    tintByPressure(R, pr.b.map, 2, posture !== 'lying', posture === 'walking');
    const ph = anim === undefined ? 0.5 : ((anim * 72) / 60) % 1; heartBeat(R, ph);
    tags.here.set(marker.position.clone().add(V(0.05, 0.02, 0)), show ? `${seg.name}: ${f0(here.mean)} mmHg` : seg.name);
    const foot = posture === 'lying' ? null : pr.at(0.75);
    tags.foot.set(R.at(-0.07, 0.08, 0.0), foot && show ? `Foot veins standing: about ${f0(foot.mean)} mmHg` : '', foot !== null && show);
    tags.head.set(R.at(0.0, 1.45, 0.0), posture !== 'lying' && show ? `Head arteries: about ${f0(pr.b.map - C.MMHG_PER_CM * 40)} mmHg` : '', posture !== 'lying' && show);
    const meanPts = pr.pts.map((p) => [p.x, p.mean] as [number, number]), hi = pr.pts.map((p) => [p.x, p.hi] as [number, number]), lo = pr.pts.map((p) => [p.x, p.lo] as [number, number]);
    const pul = C.pulmonary(pr.co), flat = posture === 'lying' ? pr : C.pressureProfile({ tone });
    const out: Readout[] = [];
    out.push({ label: 'Here', value: show ? `${seg.name}: mean ${f0(here.mean)} mmHg${seg.damp > 0.1 ? `, swinging ${f0(here.lo)} to ${f0(here.hi)} with each beat` : ', almost steady (the pulse has died away)'}; blood moves at about ${f1(pr.velocity(seg))} cm/s (total cross-section ${seg.area} cm²)` : HIDDEN });
    out.push({ label: 'Where the pressure falls', value: show ? `Lying down: aorta ${f0(flat.b.sys)}/${f0(flat.b.dia)} (mean ${f0(flat.b.map)}) → arteriolar end of the capillaries about ${f0(flat.at(3 / 7).mean)} → venous end about ${f0(flat.at(4 / 7).mean)} → right atrium 0 mmHg. The biggest fall is across the arterioles (tone ${f2(tone)} × normal)${posture !== 'lying' ? '. Upright, gravity adds about 0.77 mmHg for every cm below the heart and takes it away above' : ''}` : HIDDEN });
    out.push({ label: 'Lung circuit (low pressure)', value: show ? `Pulmonary artery about ${f0(pul.pa[0])}/${f0(pul.pa[1])} mmHg, lung capillaries about ${f0(pul.cap)}, left atrium about ${f0(pul.la)}` : HIDDEN });
    out.push({ label: 'Where the blood is', value: `Veins about ${C.VOLSHARE.veins}%, arteries ${C.VOLSHARE.arteries}%, arterioles and capillaries ${C.VOLSHARE.microcirculation}%, lungs ${C.VOLSHARE.lungs}%, heart ${C.VOLSHARE.heart}%: the veins are the blood reservoir` });
    if (show) out.push({ label: 'Pressure from the aorta to the right atrium', value: posture === 'lying' ? 'Lying down; the band shows the beat-to-beat swing' : posture === 'standing' ? 'Standing still: gravity adds to every pressure below the heart' : 'Walking: the calf pump and vein valves empty the leg veins', curve: {
      title: 'Mean pressure along the systemic circulation, with the systolic and diastolic swing', x: 'Along the circulation (aorta → arteries → arterioles → capillaries → venules → veins → venae cavae)', y: 'mmHg', xMin: 0, xMax: 1, yMin: posture === 'lying' ? 0 : -20, yMax: posture === 'lying' ? 130 : 220,
      series: [{ label: 'Systolic', color: '#fca5a5', points: hi, dashed: true }, { label: 'Mean', color: '#dc2626', points: meanPts }, { label: 'Diastolic', color: '#fca5a5', points: lo, dashed: true }], at: [x, here.mean],
      marks: [{ x: 2 / 7, label: 'Arterioles' }, { x: 3 / 7, label: 'Capillaries' }, { x: 4 / 7, label: 'Venules' }] } });
    out.push({ label: 'Guyton values', value: 'Aortic pressure about 120/80 (mean about 100), capillaries about 35 falling to 10 (functional mean about 17), right atrium about 0 mmHg; pulmonary artery about 25/8, lung capillaries about 7; standing still, foot veins reach about +90 mmHg, and walking brings them below about 20; about 64% of the blood is in the systemic veins' });
    out.push({ label: 'On this view', value: 'The arteries, veins and heart are the real Z-Anatomy models; their colour shows the computed pressure at their height (darker red: higher arterial pressure; darker blue: higher venous pressure). The aortic pressure comes from Ossevia\'s heart model; the share of resistance in each segment and the damping of the pulse are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { posture: 'lying', tone: 1, at: 0.3, ...preset }, update, redraw);
}

// ---- 3. compliance and pulse pressure ----------------------------------------------------------------------------------
function buildCompliance(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const aortaSpec = (region: string): Spec => ({ url: `${region}/artery.glb`, names: { aorta: (n) => /aorta|Aortic arch/.test(n), art: (n) => /carotid|subclavian|Brachiocephalic|iliac|renal artery/i.test(n) }, color: { aorta: ARTCOL, art: 0xf87171 }, opacity: 0.95 });
  const R = real(base, { c: V(0.01, 1.2, 0.01), s: 1.5 }, [aortaSpec('thorax'), aortaSpec('abdomen'), { ...HEART, names: { lv: HEART.names.lv, la: HEART.names.la, ra: HEART.names.ra, rv: HEART.names.rv } }], () => redraw.now()); root.add(R.group);
  const tags = { aorta: nameTag('#991b1b'), wave: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 10, 32), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207 })); root.add(ring);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const comp = num(v, 'comp', 1, 0.25, 2), hr = num(v, 'hr', 72, 40, 160), svk = num(v, 'svk', 1, 0.5, 1.6);
    const w0 = C.windkessel({ hr }), w = C.windkessel({ comp, hr, sv: w0.sv * svk }), ref = C.windkessel({});
    const tb = anim === undefined ? 0.25 * w.rr : (anim % (w.rr * 3)) % w.rr, i = clamp(Math.round((tb / w.rr) * (w.p.length - 1)), 0, w.p.length - 1);
    const P = w.p[i], k = 1 + 0.08 * Math.sqrt(comp) * ((P - w.dia) / Math.max(1, w.pp));
    R.size('aorta', k); R.tint('aorta', artHex(P)); heartBeat(R, tb / w.rr);
    // the pulse wave runs down the aorta: one ring travels at the wave speed (drawn)
    const run = (tb % w.rr) * w.pwv * 1.5; ring.position.copy(R.at(0.012, clamp(1.36 - run * 0.33, 1.03, 1.36), 0.01)); ring.rotation.x = Math.PI / 2;
    tags.aorta.set(R.at(0.04, 1.2, 0.0), show ? `Aorta now ${f0(P)} mmHg` : 'Aorta');
    tags.wave.set(ring.position.clone().add(V(0.07, 0, 0)), show ? `Pulse wave ${f1(w.pwv)} m/s` : 'Pulse wave');
    const series = (x: ReturnType<typeof C.windkessel>) => x.t.map((t, j) => [t, x.p[j]] as [number, number]);
    const out: Readout[] = [];
    out.push({ label: 'Arterial pressure', value: show ? `${f0(w.sys)}/${f0(w.dia)} mmHg: pulse pressure ${f0(w.pp)} (young adult settings ${f0(ref.pp)}); mean ${f0(w.map)}` : HIDDEN, bar: show ? { share: clamp(w.pp / 120, 0, 1), color: '#dc2626' } : undefined });
    out.push({ label: 'Why', value: show ? `Stroke volume ${f0(w.sv)} mL into an arterial tree of compliance ${f2(w.C)} mL/mmHg. ${comp < 0.8 ? 'A stiff aorta cannot stretch to store the stroke volume, so systolic pressure rises and diastolic falls: the pulse pressure widens though the mean barely moves' : comp > 1.2 ? 'A more stretchable aorta stores more of each stroke volume and gives it back in diastole: a narrower pulse pressure' : 'Pulse pressure is roughly stroke volume divided by arterial compliance'}` : HIDDEN });
    out.push({ label: 'Arteries and veins', value: 'Veins are about 8 times as distensible as arteries and hold about 3 times the volume, so they are about 24 times as compliant: a small rise in venous pressure stores a lot of blood (the reservoir). Delayed compliance (stress relaxation) lets vessels slowly adjust to a new volume' });
    if (show) out.push({ label: 'Aortic pressure through one beat', value: 'Dashed: young adult settings', curve: {
      title: 'Aortic pressure through one heartbeat for this compliance and for a young adult', x: 'Time (s)', y: 'mmHg', xMin: 0, xMax: Math.max(w.rr, ref.rr), yMin: 0, yMax: 220,
      series: [{ label: 'Young adult', color: '#94a3b8', points: series(ref), dashed: true }, { label: 'This aorta', color: '#dc2626', points: series(w) }], at: [w.t[i], P] } });
    out.push({ label: 'Guyton values', value: 'Pulse pressure is about 40 mmHg in a young adult; it is set mainly by the stroke volume and the compliance of the arterial tree, and in old age, as the arteries harden, it can double while the mean pressure changes little; the pulse wave travels at 3 to 5 m/s in the aorta and faster in smaller and stiffer arteries' });
    out.push({ label: 'On this view', value: 'The aorta, its branches and the heart are the real Z-Anatomy models; the aorta widens with the computed pressure (more when it is compliant) and the travelling ring is drawn. The heart model\'s own ejection fills a two-element windkessel; compliance and wave speed are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { comp: 1, hr: 72, svk: 1, ...preset }, update, redraw);
}

// ---- 4. capillary exchange: Starling forces ----------------------------------------------------------------------------
function buildCapillary(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const L = 0.36, x0 = -L / 2;
  const tissue = new THREE.Mesh(new THREE.BoxGeometry(L + 0.08, 0.2, 0.06), new THREE.MeshStandardMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.25, depthWrite: false })); root.add(tissue);
  const capMat: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.MeshStandardMaterial({ color: lerpHex(0xdc2626, 0x7c3aed, i / 11), transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, L / 12, 24, 1, true), m); s.rotation.z = Math.PI / 2; s.position.x = x0 + (i + 0.5) * (L / 12); root.add(s); capMat.push(m);
  }
  const arrows = Array.from({ length: 9 }, () => physArrow(0x0ea5e9, 0.0022)); for (const a of arrows) root.add(a.object);
  const cells = dots(0xb91c1c, 30, 0.006), prot = dots(0x64748b, 40, 0.0028), iprot = dots(0x64748b, 20, 0.0028); root.add(cells.object, prot.object, iprot.object);
  const tags = { art: nameTag('#991b1b'), ven: nameTag('#6d28d9'), isf: nameTag('#a16207'), turn: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const pa = num(v, 'pa', 30, 10, 60), pv = num(v, 'pv', 10, 0, 40), pip = num(v, 'pip', 28, 8, 40), pif = num(v, 'pif', -3, -8, 10), piif = num(v, 'piif', 8, 0, 25);
    const cp = C.capillary({ pa: Math.max(pa, pv), pv, pip, pif, piif }), t = anim ?? 0;
    arrows.forEach((a, i) => {
      const xx = (i + 0.5) / arrows.length, n = cp.net(xx), len = clamp(Math.abs(n) * 0.004, 0.006, 0.07), X = x0 + xx * L;
      const out = n > 0; a.set(out ? V(X, 0.02, 0) : V(X, 0.02 + len, 0), out ? V(X, 0.02 + len, 0) : V(X, 0.02, 0), Math.abs(n) > 0.3);
      ((a.object.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex(out ? 0x0ea5e9 : 0x16a34a);
    });
    const cpts: THREE.Vector3[] = []; for (let i = 0; i < 18; i++) cpts.push(V(x0 + (((i / 18 + t * 0.12) % 1) * L), 0.006 * Math.sin(i * 2.1), 0.006 * Math.cos(i * 1.7))); cells.set(cpts);
    const pp: THREE.Vector3[] = []; for (let i = 0; i < Math.round(pip * 1.2); i++) pp.push(V(x0 + ((i * 0.137 + t * 0.12) % 1) * L, 0.011 * Math.sin(i * 1.3), 0.011 * Math.cos(i * 2.9))); prot.set(pp);
    const ip: THREE.Vector3[] = []; for (let i = 0; i < Math.round(piif * 1.2); i++) ip.push(V(x0 + ((i * 0.29) % 1) * L, 0.05 + 0.03 * Math.sin(i * 1.9), 0.02 * Math.cos(i * 0.7))); iprot.set(ip);
    tags.art.set(V(x0 - 0.03, -0.03, 0), show ? `Arteriolar end: ${f0(cp.pa)} mmHg` : 'Arteriolar end');
    tags.ven.set(V(x0 + L + 0.03, -0.03, 0), show ? `Venular end: ${f0(cp.pv)} mmHg` : 'Venular end');
    tags.isf.set(V(0, 0.09, 0), 'Interstitial fluid (protein in grey)');
    tags.turn.set(V(x0 + clamp(cp.turn, 0, 1) * L, -0.04, 0), show && cp.turn > 0 ? 'Filtration turns to reabsorption here' : '', show && cp.turn > 0);
    const netPts: [number, number][] = [], pcPts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) { const xx = i / 40; netPts.push([xx, cp.net(xx)]); pcPts.push([xx, cp.pc(xx)]); }
    const out: Readout[] = [];
    out.push({ label: 'The four forces (mmHg)', value: show ? `Out: capillary pressure (mean ${f1(cp.meanPc)}) and the pull of interstitial protein (${f0(piif)}), with interstitial pressure ${f0(pif)} (${pif < 0 ? 'negative, so it pulls fluid out too' : 'positive, so it pushes back'}). In: plasma protein (${f0(pip)})` : HIDDEN });
    out.push({ label: 'Net', value: show ? `Mean net pressure ${cp.meanNet >= 0 ? '+' : ''}${f2(cp.meanNet)} mmHg: ${cp.meanNet > 0.05 ? 'net filtration' : cp.meanNet < -0.05 ? 'net reabsorption' : 'balanced'}, about ${f1(Math.abs(cp.filtration))} mL/min for the whole body${cp.meanNet > 0.05 ? ', carried back to the blood by the lymph' : ''}` : HIDDEN, tone: !show ? undefined : cp.meanNet > 1.5 ? 'warn' : 'ok' });
    if (show) out.push({ label: 'Along the capillary', value: 'Above zero: fluid leaves; below zero: fluid returns', curve: {
      title: 'Capillary pressure and net filtration pressure along one capillary', x: 'From arteriolar to venular end', y: 'mmHg', xMin: 0, xMax: 1, yMin: -20, yMax: 60,
      series: [{ label: 'Capillary pressure', color: '#dc2626', points: pcPts, dashed: true }, { label: 'Net filtration pressure', color: '#0ea5e9', points: netPts }], marks: cp.turn > 0 ? [{ x: cp.turn, label: 'Turn' }] : [] } });
    out.push({ label: 'Guyton values', value: 'Mean functional capillary pressure about 17 mmHg, interstitial fluid pressure about −3, plasma colloid osmotic pressure about 28, interstitial colloid osmotic pressure about 8: a small net outward pressure (about +0.3 mmHg) filters about 2 mL/min for the whole body, which the lymph returns; the filtration coefficient is about 6.67 mL/min per mmHg' });
    out.push({ label: 'On this view', value: 'The capillary, its wall and the tissue are drawn; the arrows are computed from the four forces at each point (arrow length: net pressure). The shape of the pressure fall along the capillary is a teaching curve that puts the mean at the textbook value' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { pa: 30, pv: 10, pip: 28, pif: -3, piif: 8, ...preset }, update, redraw);
}

// ---- 5. oedema and lymph -------------------------------------------------------------------------------------------------
function buildOedema(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(-0.05, 0.52, 0.01), s: 0.6 }, [
    { url: 'lower-limb/skin.glb', names: { skin: () => true }, color: { skin: 0xf5d0b5 }, opacity: 0.3 },
    { url: 'lower-limb/vein.glb', names: { vein: () => true }, color: { vein: VEINCOL }, opacity: 0.95 },
    { url: 'lower-limb/artery.glb', names: { art: () => true }, color: { art: ARTCOL }, opacity: 0.6 },
  ], () => redraw.now()); root.add(R.group);
  // drawn lymph vessels: three channels from the foot to the groin (inguinal nodes drawn as beads)
  const lines = [[V(-0.06, 0.05, 0.06), V(-0.05, 0.3, 0.06), V(-0.04, 0.6, 0.05), V(-0.03, 0.88, 0.05)], [V(-0.1, 0.06, 0.03), V(-0.11, 0.35, 0.03), V(-0.08, 0.65, 0.04), V(-0.05, 0.89, 0.04)], [V(-0.08, 0.1, -0.02), V(-0.09, 0.4, -0.05), V(-0.08, 0.7, 0.0), V(-0.06, 0.9, 0.03)]].map((l) => l.map((p) => R.at(p.x, p.y, p.z)));
  const curves = lines.map((l) => new THREE.CatmullRomCurve3(l));
  const lym: THREE.Mesh[] = []; // reach materials through the mesh: the viewer clones them when the concept loads
  for (const l of lines) { const m = tubeAlong(l, 0.0018, 0x16a34a, 0.9); lym.push(m); root.add(m); }
  const node = new THREE.Mesh(new THREE.SphereGeometry(0.008, 14, 10), new THREE.MeshStandardMaterial({ color: 0x15803d })); node.position.copy(R.at(-0.05, 0.9, 0.04)); root.add(node);
  const flow = dots(0x22c55e, 90, 0.0022); root.add(flow.object);
  const tags = { skin: nameTag('#9a3412'), lymph: nameTag('#15803d'), vein: nameTag('#1d4ed8') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const venous = num(v, 'venous', 0, 0, 30), pip = num(v, 'pip', 28, 8, 32), leak = num(v, 'leak', 1, 1, 6), lymph = num(v, 'lymph', 100, 0, 100);
    const o = C.oedema({ venous, pip, leak, lymph }), ref = C.oedema({}), t = anim ?? 0;
    // the swelling: the skin widens round the lower leg with the extra interstitial volume (drawn scale)
    R.swell('skin', 1 + clamp(o.extra, 0, 9) * 0.035); R.tint('skin', lerpHex(0xf5d0b5, 0xfca5a5, clamp(o.extra / 6, 0, 1)));
    R.tint('vein', veinHex(5 + venous));
    for (const m of lym) (m.material as THREE.MeshStandardMaterial).color.setHex(lymph < 30 ? 0x6b7280 : 0x16a34a);
    const n = Math.round(clamp(o.lymph / ref.lymph, 0, 30) * 3), pts: THREE.Vector3[] = [];
    curves.forEach((c, ci) => { for (let i = 0; i < n; i++) pts.push(c.getPointAt((((i / Math.max(1, n)) + t * 0.05 * clamp(o.lymph / ref.lymph, 0.2, 6) + ci * 0.3) % 1 + 1) % 1)); });
    flow.set(pts);
    tags.skin.set(R.at(-0.15, 0.2, 0.06), show ? (o.oedema ? `Pitting oedema: about ${f1(o.extra)} L extra fluid (whole body)` : 'No oedema: the tissue stays dry') : 'Skin of the leg');
    tags.lymph.set(R.at(-0.0, 0.55, 0.06), show ? `Lymph flow ${f1(o.lymph / ref.lymph)} × normal` : 'Lymph vessels (drawn)');
    tags.vein.set(R.at(-0.03, 0.3, 0.06), `Venous pressure +${f0(venous)} mmHg`);
    const vPts: [number, number][] = []; for (let p = -6; p <= 6.001; p += 0.25) vPts.push([p, C.isfVolume(p)]);
    const lPts: [number, number][] = []; for (let p = -6; p <= 6.001; p += 0.25) lPts.push([p, C.lymphFlow(p, o.cap) / ref.lymph]);
    const out: Readout[] = [];
    out.push({ label: 'Interstitial fluid pressure', value: show ? `${f1(o.pif)} mmHg (normal about ${f0(ref.pif)}); ${o.oedema ? 'positive: free fluid collects, the tissue swells: oedema' : 'still negative: the tissue holds its fluid in its gel'}` : HIDDEN, tone: !show ? undefined : o.oedema ? 'bad' : 'ok' });
    out.push({ label: 'Lymph and protein', value: show ? `Lymph flow ${f1(o.lymph / ref.lymph)} times normal; interstitial protein pull ${f1(o.piif)} mmHg (normal ${f0(ref.piif)}): ${o.piif < ref.piif - 1 ? 'more lymph is washing the protein out, a safety factor' : o.piif > ref.piif + 1 ? 'protein is building up because the lymph cannot carry it away' : 'steady'}` : HIDDEN });
    out.push({ label: 'Safety margin', value: show ? (o.margin > 0 ? `Capillary pressure could rise about ${f0(o.margin)} mmHg more before oedema` : `Already ${f0(-o.margin)} mmHg past the point where oedema starts`) : HIDDEN });
    out.push({ label: 'The three safety factors', value: 'Against oedema: the interstitial pressure is normally negative (low compliance while it stays below zero), lymph flow can rise 10 to 50 times, and extra lymph flow washes interstitial protein out, lowering its pull' });
    if (show) out.push({ label: 'Interstitial volume against interstitial pressure', value: 'Flat while the pressure is negative; above zero the volume climbs steeply', curve: {
      title: 'Interstitial fluid volume against interstitial fluid pressure', x: 'Interstitial pressure (mmHg)', y: 'Volume (L, whole body)', xMin: -6, xMax: 6, yMin: 8, yMax: 22,
      series: [{ label: 'Interstitial volume', color: '#a16207', points: vPts }], at: [clamp(o.pif, -6, 6), o.vol], marks: [{ x: 0, label: 'Zero' }] } });
    if (show) out.push({ label: 'Lymph flow against interstitial pressure', value: lymph < 100 ? 'Lymph vessels partly blocked: the curve is lowered' : 'Normal lymph vessels', curve: {
      title: 'Lymph flow (times normal) against interstitial fluid pressure', x: 'Interstitial pressure (mmHg)', y: '× normal', xMin: -6, xMax: 6, yMin: 0, yMax: 32,
      series: [{ label: 'Lymph flow', color: '#16a34a', points: lPts }], at: [clamp(o.pif, -6, 6), o.lymph / ref.lymph] } });
    out.push({ label: 'Guyton values', value: 'Oedema usually needs a rise in capillary pressure of more than about 17 mmHg: the negative interstitial pressure gives about 3, lymph flow about 7 and protein washout about 7 mmHg of protection; lymph flow is about 2 to 3 L a day (about 120 mL an hour) and levels off once the interstitial pressure is a little above zero; causes are raised capillary pressure, low plasma protein, leaky capillaries and blocked lymphatics' });
    out.push({ label: 'On this view', value: 'The leg\'s skin, veins and arteries are the real Z-Anatomy models; the skin widens with the computed extra fluid (drawn scale), and the lymph vessels and inguinal node are drawn. Volumes are for the whole body; the lymph and volume curves are teaching curves through the textbook anchors' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { venous: 0, pip: 28, leak: 1, lymph: 100, ...preset }, update, redraw);
}

// ---- 6. local control of blood flow ------------------------------------------------------------------------------------
function buildLocalFlow(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(-0.085, 0.33, -0.04), s: 1.5 }, [
    { url: 'lower-limb/muscle.glb', names: { calf: (n) => /gastrocnemius|Soleus/.test(n) }, color: { calf: 0xb45309 }, opacity: 0.55 },
    { url: 'lower-limb/artery.glb', names: { art: (n) => /Popliteal|tibial|Fibular artery|genicular|Sural/i.test(n) }, color: { art: ARTCOL }, opacity: 1 },
    { url: 'lower-limb/vein.glb', names: { vein: (n) => /Popliteal|tibial|Fibular|Small saphenous/i.test(n) }, color: { vein: VEINCOL }, opacity: 0.9 },
  ], () => redraw.now()); root.add(R.group);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 10, 40), new THREE.MeshStandardMaterial({ color: 0x334155 })); cuff.rotation.x = Math.PI / 2; cuff.position.copy(R.at(-0.08, 0.53, -0.04)); root.add(cuff);
  const tags = { calf: nameTag('#92400e'), art: nameTag('#991b1b') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const metab = num(v, 'metab', 1, 1, 20), p = num(v, 'press', 100, 30, 220), auto = v.auto !== false, occl = num(v, 'occl', 0, 0, 300);
    const q = C.localFlow(p, metab, auto), rest = C.localFlow(100, 1);
    const hy = C.hyperaemia(Math.max(1, occl), metab), tt = anim === undefined ? -1 : (anim * 10) % (occl + hy.tau * 4 + 20) - 10;
    const showQ = occl > 0 && anim !== undefined ? hy.at(tt) : q;
    cuff.visible = occl > 0; (cuff.material as THREE.MeshStandardMaterial).color.setHex(occl > 0 && tt >= 0 && tt < occl ? 0xdc2626 : 0x334155);
    R.tint('calf', lerpHex(0xd6a77a, 0x9a3412, (metab - 1) / 12));
    R.each('art', (pp) => { pp.mesh.scale.setScalar(R.place.s * (1 + 0.25 * clamp(Math.log(Math.max(0.1, showQ / rest)) / Math.log(15), -0.6, 1))); pp.mesh.position.copy(R.place.c).multiplyScalar(-pp.mesh.scale.x).add(pp.centre.clone().multiplyScalar(1 - pp.mesh.scale.x / R.place.s)); });
    R.tint('art', artHex(60 + 60 * clamp(showQ / 20, 0, 1)));
    tags.calf.set(R.at(-0.14, 0.33, -0.08), `Calf muscles: metabolism ${f0(metab)} × rest`);
    tags.art.set(R.at(-0.03, 0.45, -0.04), show ? `Flow ${f1(showQ)} mL/min per 100 g` : 'Arteries of the calf');
    const aPts: [number, number][] = [], nPts: [number, number][] = [];
    for (let x = 30; x <= 220; x += 5) { aPts.push([x, C.localFlow(x, metab, true)]); nPts.push([x, C.localFlow(x, metab, false)]); }
    const hPts: [number, number][] = []; for (let x = -10; x <= occl + hy.tau * 4 + 10; x += Math.max(1, (occl + hy.tau * 4) / 80)) hPts.push([x, hy.at(x)]);
    const out: Readout[] = [];
    out.push({ label: 'Muscle blood flow', value: show ? `${f1(q)} mL/min per 100 g (${f1(q / rest)} × rest) at ${f0(p)} mmHg${!auto ? '; autoregulation switched off, so flow follows pressure' : ''}` : HIDDEN, bar: show ? { share: clamp(q / 60, 0, 1), color: '#b45309' } : undefined });
    out.push({ label: 'Why', value: metab > 1.5 ? 'Working muscle uses more oxygen and releases dilators (adenosine, CO₂, potassium, lactic acid; less oxygen): the arterioles and precapillary sphincters open and flow rises with the need' : auto ? 'Between about 70 and 175 mmHg the arterioles tighten when the pressure rises (stretch of their muscle and washout of dilators) and relax when it falls, so flow barely changes: autoregulation' : 'With the vessels held at one width, flow simply follows the pressure' });
    if (occl > 0) out.push({ label: 'After the cuff is released', value: show ? `Reactive hyperaemia: flow jumps to about ${f1(hy.peak)} mL/min per 100 g and settles over about ${f0(hy.tau * 3)} s, repaying roughly the ${f1(hy.debt)} mL per 100 g missed` : HIDDEN });
    if (show) out.push({ label: 'Flow against arterial pressure', value: 'Dashed: autoregulation switched off', curve: {
      title: 'Steady muscle blood flow against arterial pressure, with and without autoregulation', x: 'Arterial pressure (mmHg)', y: 'mL/min per 100 g', xMin: 30, xMax: 220, yMin: 0, yMax: Math.max(10, ...aPts.map((x) => x[1]), ...nPts.map((x) => x[1])) * 1.05,
      series: [{ label: 'Autoregulating', color: '#b45309', points: aPts }, { label: 'No autoregulation', color: '#94a3b8', points: nPts, dashed: true }], at: [p, q], marks: [{ x: 70, label: '70' }, { x: 175, label: '175' }] } });
    if (show && occl > 0) out.push({ label: 'Flow through an occlusion and release', value: `Cuff on for ${f0(occl)} s`, curve: {
      title: 'Muscle blood flow before, during and after a cuff occlusion', x: 'Time (s)', y: 'mL/min per 100 g', xMin: -10, xMax: occl + hy.tau * 4 + 10, yMin: 0, yMax: hy.peak * 1.1,
      series: [{ label: 'Flow', color: '#b45309', points: hPts }], at: tt >= -10 && anim !== undefined ? [tt, hy.at(tt)] : undefined } });
    out.push({ label: 'Guyton values', value: 'Resting skeletal muscle flow about 3 to 4 mL/min per 100 g, up to 50 to 80 in strenuous exercise; acute autoregulation holds flow nearly steady from about 70 to 175 mmHg; after blocking flow for seconds to hours the flow rises to several times normal and lasts long enough to repay most of the oxygen debt (reactive hyperaemia); over weeks, more vessels grow where demand stays high (angiogenesis)' });
    out.push({ label: 'On this view', value: 'The calf muscles, arteries and veins are the real Z-Anatomy models; the arteries widen and redden with the computed flow, and the cuff is drawn. The autoregulation curve and the hyperaemia rule are teaching curves through the textbook values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { metab: 1, press: 100, auto: true, occl: 0, ...preset }, update, redraw);
}

// ---- 7. the baroreceptor reflex -----------------------------------------------------------------------------------------
const EVENT: Record<string, string> = { stand: 'Standing up quickly (blood pools in the legs)', bleed: 'Losing 500 mL of blood quickly', press: 'Firm pressure on the carotid sinus for 30 s', transfuse: 'A rapid transfusion of 1 L' };
function buildBaroreflex(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, BODY, [...['thorax', 'abdomen', 'lower-limb'].flatMap((r) => vessels(r, 0.9)), HEART,
    { url: 'thorax/nerve.glb', names: { vagus: (n) => /Vagus/.test(n), symp: (n) => /Sympathetic trunk|Ganglia of sympathetic/.test(n) }, color: { vagus: 0xfacc15, symp: 0x16a34a }, opacity: 0.95 }], () => redraw.now()); root.add(R.group);
  const sinus = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207 })); sinus.position.copy(R.at(0.024, 1.47, 0.005)); root.add(sinus);
  const tags = { sinus: nameTag('#a16207'), heart: nameTag('#991b1b'), vessels: nameTag('#991b1b') };
  for (const t of Object.values(tags)) root.add(t.object);
  const cache = new Map<string, ReturnType<typeof C.baroCourse>>();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const ev = (Object.keys(EVENT).includes(String(v.event)) ? String(v.event) : 'stand') as C.BaroEvent, on = v.reflex !== false;
    const c = memo(cache, `${ev}|${on}`, () => C.baroCourse({ event: ev, reflex: on })), off = memo(cache, `${ev}|false`, () => C.baroCourse({ event: ev, reflex: false }));
    const ts = anim === undefined ? num(v, 'sec', 20, 0, 60) : (anim * 4) % 61, p = c.pts[clamp(Math.round(ts), 0, c.pts.length - 1)];
    tintByPressure(R, p.map, 2 + p.pra, ev === 'stand' && ts >= c.t0);
    heartBeat(R, anim === undefined ? 0.5 : ((anim * p.hr) / 60) % 1, 1);
    (sinus.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + 1.8 * p.firing; sinus.scale.setScalar(0.7 + p.firing);
    R.tint('vagus', lerpHex(0x78716c, 0xfacc15, clamp(C.VG0 - C.KV * p.u, 0, 1))); R.tint('symp', lerpHex(0x78716c, 0x22c55e, clamp(C.S0 + C.KS * p.u, 0, 1)));
    tags.sinus.set(sinus.position.clone().add(V(0.05, 0.02, 0)), show ? `Carotid sinus firing ${f0(p.firing * 100)}% of its range` : 'Carotid sinus (drawn on the real carotid)');
    tags.heart.set(R.at(0.06, 1.28, 0.05), show ? `Heart rate ${f0(p.hr)}` : 'Heart');
    tags.vessels.set(R.at(-0.07, 0.6, 0.03), show ? `Mean arterial pressure ${f0(p.map)} mmHg` : 'Arteries and veins');
    const mapOn = c.pts.map((x) => [x.t, x.map] as [number, number]), mapOff = off.pts.map((x) => [x.t, x.map] as [number, number]), hrOn = c.pts.map((x) => [x.t, x.hr] as [number, number]);
    const fPts: [number, number][] = []; for (let x = 0; x <= 200; x += 5) fPts.push([x, C.firing(x) * 100]);
    const worst = Math.min(...c.pts.map((x) => x.map)), best = Math.max(...c.pts.map((x) => x.map));
    const out: Readout[] = [];
    out.push({ label: `${f0(ts)} s (the event comes at ${c.t0} s)`, value: show ? `Mean arterial pressure ${f0(p.map)} mmHg, heart rate ${f0(p.hr)}, cardiac output ${f1(p.co)} L/min` : HIDDEN });
    out.push({ label: 'What the reflex did', value: show ? (on ? `${EVENT[ev]}: pressure ${ev === 'transfuse' ? `peaked at ${f0(best)} and settled at ${f0(c.end.map)}` : `dipped to ${f0(worst)} and recovered to ${f0(c.end.map)}`} mmHg; without the reflex it would stay at ${f0(off.end.map)}` : `Reflex switched off (as after cutting the buffer nerves): the pressure stays at ${f0(c.end.map)} mmHg`) : HIDDEN, tone: !show ? undefined : Math.abs(c.end.map - c.before.map) > 20 ? 'bad' : 'ok' });
    out.push({ label: 'The loop', value: 'Stretch receptors in the carotid sinus (glossopharyngeal nerve) and aortic arch (vagus) fire faster as pressure rises. The brainstem then slows the heart (vagus) and lets sympathetic drive fall: weaker beats, wider arterioles, slacker veins. A fall in pressure does the opposite within a second or two' });
    if (show) out.push({ label: 'Mean arterial pressure over one minute', value: on ? 'Dashed: with no reflex' : 'Reflex off', curve: {
      title: 'Mean arterial pressure over 60 seconds after the event, with and without the reflex', x: 'Seconds', y: 'mmHg', xMin: 0, xMax: 60, yMin: 0, yMax: 140,
      series: [{ label: 'No reflex', color: '#94a3b8', points: mapOff, dashed: true }, { label: on ? 'With the reflex' : 'Reflex off', color: '#dc2626', points: mapOn }], at: [p.t, p.map], marks: [{ x: c.t0, label: 'Event' }] } });
    if (show) out.push({ label: 'Heart rate', value: '', curve: { title: 'Heart rate over the same minute', x: 'Seconds', y: 'per minute', xMin: 0, xMax: 60, yMin: 40, yMax: 160, series: [{ label: 'Heart rate', color: '#0f172a', points: hrOn }], at: [p.t, p.hr] } });
    if (show) out.push({ label: 'Baroreceptor firing against pressure', value: 'Steepest near the normal mean pressure', curve: { title: 'Baroreceptor firing (share of range) against arterial pressure', x: 'mmHg', y: '%', xMin: 0, xMax: 200, yMin: 0, yMax: 100, series: [{ label: 'Firing', color: '#a16207', points: fPts }], at: [p.map, C.firing(p.map) * 100] } });
    out.push({ label: 'Guyton values', value: 'Carotid baroreceptors respond from about 60 to 180 mmHg, most strongly near the normal mean pressure; the reflex works within a second or so and is a buffer against short-term swings (cutting the buffer nerves roughly doubles the swings through the day); it resets over a few days to a new sustained pressure, so long-term control rests on the kidneys; below about 60 mmHg the CNS ischaemic response adds a powerful sympathetic drive' });
    out.push({ label: 'On this view', value: 'The heart, arteries, veins, vagus and sympathetic trunks are the real Z-Anatomy models (vessel colour: computed pressure; nerve colour: drive); the carotid sinus marker is drawn. Pressures come from Ossevia\'s circulation model (the P3 heart meeting a venous return curve); the firing curve, the reflex gains and the 4-second time constant are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { event: 'stand', reflex: true, sec: 20, ...preset }, update, redraw);
}

// ---- 8. long-term pressure control by the kidneys ----------------------------------------------------------------------
function buildRenal(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(0.0, 1.1, 0.0), s: 2.8 }, [
    { url: 'abdomen/organ.glb', names: { kidney: (n) => /^Kidney/.test(n), ureter: (n) => /^Ureter/.test(n), adrenal: (n) => /Suprarenal gland/.test(n) }, color: { kidney: 0x9f1239, ureter: 0xfacc15, adrenal: 0xd97706 }, opacity: 0.9 },
    { url: 'abdomen/artery.glb', names: { renal: (n) => /renal artery/i.test(n), aorta: (n) => /Abdominal aorta|Common iliac/.test(n) }, color: { renal: ARTCOL, aorta: ARTCOL }, opacity: 1 },
    { url: 'abdomen/vein.glb', names: { vein: (n) => /renal vein|vena cava/i.test(n) }, color: { vein: VEINCOL }, opacity: 0.9 },
  ], () => { R.opacity('ureter', 0.45); redraw.now(); }); root.add(R.group);
  const drops = dots(0xfef08a, 40, 0.007), lines: THREE.CatmullRomCurve3[] = []; root.add(drops.object);
  const tags = { kidney: nameTag('#9f1239'), aorta: nameTag('#991b1b') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const intake = num(v, 'intake', 1, 0.2, 6), kid = String(v.kidney ?? 'normal') in C.KIDNEY ? String(v.kidney ?? 'normal') : 'normal', tpr = num(v, 'tpr', 1, 1, 2);
    const course = C.renalCourse({ intake, kidney: kid, tpr }), day = anim === undefined ? num(v, 'day', 14, -2, 14) : ((anim * 0.6) % 16) - 2;
    const pt = course.pts.reduce((a, x) => (Math.abs(x[0] - day) < Math.abs(a[0] - day) ? x : a), course.pts[0]), P = pt[1];
    const outNow = C.chronicOutput(P, kid);
    R.tint('kidney', lerpHex(0x7f1d1d, 0xf43f5e, clamp(outNow / 3, 0, 1))); R.tint('aorta', artHex(P)); R.tint('renal', artHex(P));
    const t = anim ?? 0, pts: THREE.Vector3[] = [], n = Math.round(2 + clamp(outNow, 0, 6) * 3);
    if (!lines.length) for (const u of R.parts.ureter ?? []) { const c = centreline(u); if (c.length > 2) lines.push(new THREE.CatmullRomCurve3(c)); }
    for (const c of lines) for (let i = 0; i < n; i++) pts.push(c.getPointAt((((i / Math.max(1, n)) + t * 0.15 * clamp(outNow, 0.3, 3)) % 1) * 0.35)); // the upper third, in view
    drops.set(pts);
    tags.kidney.set(R.at(0.09, 1.12, 0.0), show ? `Salt and water out: ${f1(outNow)} × normal intake` : 'Kidneys');
    tags.aorta.set(R.at(-0.06, 1.18, 0.02), show ? `Mean arterial pressure ${f0(P)} mmHg (day ${f1(day)})` : 'Aorta');
    const acute: [number, number][] = [], chronic: [number, number][] = [], normal: [number, number][] = [];
    for (let x = 50; x <= 200; x += 2) { acute.push([x, C.acuteOutput(x)]); chronic.push([x, Math.min(8, C.chronicOutput(x, kid))]); normal.push([x, Math.min(8, C.chronicOutput(x, 'normal'))]); }
    const out: Readout[] = [];
    out.push({ label: 'Where the pressure settles', value: show ? `${f0(course.after)} mmHg, where salt and water output equals intake (${f1(intake)} × normal). Started at ${f0(course.before)}` : HIDDEN, tone: !show ? undefined : course.after > 115 ? 'warn' : 'ok' });
    out.push({ label: 'On this day', value: show ? `Day ${f1(day)}: ${f0(P)} mmHg${tpr > 1 && day >= 0 && day < 4 ? `; raising the resistance alone lifted it at first, but the kidneys are excreting the excess, so it falls back` : ''}` : HIDDEN });
    out.push({ label: 'The principle', value: 'A higher arterial pressure makes the kidneys excrete more salt and water (pressure natriuresis and diuresis). If output exceeds intake, the blood volume and the pressure fall until they match; if intake exceeds output, they rise. So the long-term pressure is set where the renal output curve meets the intake line, whatever the heart or resistance does' });
    if (show) out.push({ label: 'Renal output against arterial pressure', value: `${C.KIDNEY[kid].name}. Horizontal: intake ${f1(intake)} × normal`, curve: {
      title: 'Salt and water output (times normal intake) against mean arterial pressure', x: 'Mean arterial pressure (mmHg)', y: '× normal intake', xMin: 50, xMax: 200, yMin: 0, yMax: 8,
      series: [{ label: 'Acute curve', color: '#94a3b8', points: acute, dashed: true }, { label: 'Normal chronic curve', color: '#64748b', points: normal, dashed: kid !== 'normal' }, { label: 'These kidneys (chronic)', color: '#9f1239', points: chronic }, { label: 'Intake', color: '#ca8a04', points: [[50, intake], [200, intake]] }], at: [course.after, intake] } });
    if (show) out.push({ label: 'Day by day', value: '', curve: { title: 'Mean arterial pressure day by day after the change', x: 'Day', y: 'mmHg', xMin: -2, xMax: 14, yMin: 60, yMax: 200, series: [{ label: 'Pressure', color: '#dc2626', points: course.pts }], at: [pt[0], P] } });
    out.push({ label: 'Guyton values', value: 'Raising pressure from 100 to 200 mmHg raises urine output six to eightfold acutely; with the renin–angiotensin–aldosterone system working, the chronic curve is so steep that a sixfold rise in salt intake moves the pressure only a few mmHg; when angiotensin cannot change, the same salt intake raises the pressure a great deal; total peripheral resistance raised alone does not hold the pressure up for long if the kidneys are normal' });
    out.push({ label: 'On this view', value: 'The kidneys, ureters, adrenal glands, aorta, renal arteries and veins are the real Z-Anatomy models; kidney colour shows the computed output, and the drops in the ureters are drawn. The renal output curves are teaching curves through the textbook anchors' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { intake: 1, kidney: 'normal', tpr: 1, day: 14, ...preset }, update, redraw);
}

// ---- 9. cardiac output and venous return -------------------------------------------------------------------------------
function buildCoVr(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const { R } = bodyParts(base, () => redraw.now()); root.add(R.group);
  const tags = { heart: nameTag('#991b1b'), veins: nameTag('#1d4ed8') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const vol = num(v, 'vol', 5000, 3500, 7000), hk = num(v, 'heart', 1, 0.3, 1.6), rvr = num(v, 'rvr', 1, 0.5, 2), symp = num(v, 'symp', 15, 0, 100) / 100, reflex = v.reflex === true;
    const inp: C.CircIn = { vol, heart: hk, rvr };
    let d: C.Drive = { s: symp, v: clamp(C.VG0 - (symp - C.S0), 0, 1) }, e: C.Eq;
    if (reflex) { const r = C.reflexSteady(inp); d = C.driveOf(r.u); e = r.eq; } else e = C.equilibrium(d, inp);
    const cv = C.curves(d, inp), n0 = C.curves({ s: C.S0, v: C.VG0 }, {});
    tintByPressure(R, e.map, 2 + e.pra); R.each('vein', (p) => p.mat.color.setHex(veinHex(e.pmsf * 2)));
    heartBeat(R, anim === undefined ? 0.5 : ((anim * e.hr) / 60) % 1, e.edv / 110);
    tags.heart.set(R.at(0.07, 1.3, 0.05), show ? `Heart: ${f1(e.co)} L/min, right atrium ${f1(e.pra)} mmHg` : 'Heart');
    tags.veins.set(R.at(-0.08, 0.5, 0.03), show ? `Mean systemic filling pressure ${f1(e.pmsf)} mmHg` : 'Veins (the reservoir)');
    const out: Readout[] = [];
    out.push({ label: 'Where the curves cross', value: show ? `Cardiac output = venous return = ${f2(e.co)} L/min at a right atrial pressure of ${f1(e.pra)} mmHg (heart rate ${f0(e.hr)}, arterial pressure ${f0(e.sys)}/${f0(e.dia)})` : HIDDEN, bar: show ? { share: clamp(e.co / 12, 0, 1), color: '#16a34a' } : undefined });
    out.push({ label: 'Venous return', value: show ? `(Mean systemic filling pressure ${f1(e.pmsf)} − right atrial pressure) ÷ resistance to venous return ${f2(e.rvr)} mmHg per L/min. Blood volume ${f0(vol)} mL` : HIDDEN });
    out.push({ label: 'Reading the graph', value: 'The cardiac output curve rises with right atrial pressure (Frank–Starling); the venous return curve falls as right atrial pressure rises and reaches zero at the mean systemic filling pressure. Where they cross is the only point at which the heart pumps out exactly what returns. More blood or venoconstriction shifts the venous return curve right; a stronger heart lifts the output curve; resistance to venous return changes its slope' });
    if (show) out.push({ label: 'Cardiac output and venous return curves', value: 'Dashed: normal curves', curve: {
      title: 'Cardiac output and venous return against right atrial pressure', x: 'Right atrial pressure (mmHg)', y: 'L/min', xMin: -6, xMax: 16, yMin: 0, yMax: 14,
      series: [{ label: 'Normal output', color: '#94a3b8', points: n0.co, dashed: true }, { label: 'Normal return', color: '#cbd5e1', points: n0.vr, dashed: true }, { label: 'Cardiac output', color: '#dc2626', points: cv.co }, { label: 'Venous return', color: '#1d4ed8', points: cv.vr }], at: [e.pra, e.co] } });
    out.push({ label: 'Guyton values', value: 'Normal mean systemic filling pressure about 7 mmHg and resistance to venous return about 1.4 mmHg per L/min, so with a right atrial pressure of 0 about 5 L/min return; return levels off when the right atrial pressure falls below about −2 to −4 mmHg because the great veins collapse; strong sympathetic stimulation raises the filling pressure about 2.5 times; in Guyton\'s analysis the normal heart\'s output curve levels off near 13 L/min' });
    out.push({ label: 'On this view', value: 'The heart, arteries and veins are the real Z-Anatomy models (heart size: computed end-diastolic volume; vein colour: filling pressure). Both curves are computed by Ossevia: the output curve from the P3 heart model run at each filling pressure, the return curve from the filling pressure and resistance. Ossevia\'s heart model levels off at a lower output than Guyton\'s normal heart (about 7 L/min with resting drive), because its ventricle stiffens more as it fills; sympathetic drive lifts it toward the textbook values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { vol: 5000, heart: 1, rvr: 1, symp: 15, reflex: false, ...preset }, update, redraw);
}

// ---- 10. heart failure -----------------------------------------------------------------------------------------------------
function buildFailure(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(0.0, 1.29, 0.02), s: 1.5 }, [...vessels('thorax', 0.85), HEART], () => redraw.now()); root.add(R.group);
  R.opacity('lung', 0.35);
  const tags = { heart: nameTag('#991b1b'), lung: nameTag('#1d4ed8'), state: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const cache = new Map<string, ReturnType<typeof C.failureCourse>>();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const hk = num(v, 'heart', 0.4, 0.15, 0.9), treat = (['none', 'inotrope', 'diuretic'].includes(String(v.treat)) ? String(v.treat) : 'none') as C.FailTreat;
    const fc = memo(cache, `${hk}|${treat}`, () => C.failureCourse({ heart: hk, treat }));
    const day = anim === undefined ? num(v, 'day', 14, -1, 14) : ((anim * 0.8) % 16) - 1;
    const p = fc.pts.reduce((a, x) => (Math.abs(x.day - day) < Math.abs(a.day - day) ? x : a), fc.pts[0]);
    R.opacity('lung', 0.35); R.tint('lung', lerpHex(0xf9a8d4, 0x1e3a8a, clamp((p.lung - 18) / 14, 0, 1)));
    heartBeat(R, anim === undefined ? 0.5 : ((anim * p.hr) / 60) % 1, 1 + clamp((p.pra - 0) / 25, 0, 0.8));
    tintByPressure(R, p.map, 2 + p.pra);
    tags.heart.set(R.at(0.09, 1.25, 0.06), show ? `Output ${f1(p.co)} L/min; right atrium ${f1(p.pra)} mmHg` : 'Heart');
    tags.lung.set(R.at(-0.12, 1.36, 0.03), show ? `Lung capillaries about ${f0(p.lung)} mmHg${p.lung > 28 ? ': fluid floods the lungs' : p.lung > 20 ? ': congested' : ''}` : 'Lungs');
    const state = p.day < 0 ? 'Before the damage' : p.day === 0 ? 'Moments after the damage, before any reflex' : p.day < 1 ? 'Within minutes: the sympathetic reflexes' : fc.decompensated && p.day > 5 ? 'Decompensated: fluid keeps building up' : 'Days: the kidneys keep salt and water';
    tags.state.set(R.at(0.0, 1.47, 0.0), state);
    const S = (k: 'co' | 'pra' | 'vol' | 'map') => fc.pts.map((x) => [x.day, k === 'vol' ? x.vol / 1000 : x[k]] as [number, number]);
    const d0 = C.driveOf(p.u), fail = C.curves(d0, { heart: hk, vol: p.vol }), n0 = C.curves({ s: C.S0, v: C.VG0 }, {});
    const out: Readout[] = [];
    out.push({ label: state, value: show ? `Cardiac output ${f1(p.co)} L/min, right atrial pressure ${f1(p.pra)} mmHg, arterial mean ${f0(p.map)}, heart rate ${f0(p.hr)}, blood volume ${f1(p.vol / 1000)} L` : HIDDEN });
    const held = !fc.decompensated && treat === 'diuretic' && fc.last.map < C.map0() - 5;
    out.push({ label: 'Outcome by day 14', value: show ? (held ? `The diuretic holds the fluid down (blood volume ${f1(fc.last.vol / 1000)} L, lungs about ${f0(fc.last.lung)} mmHg), but output (${f1(fc.last.co)} L/min) and pressure (${f0(fc.last.map)} mmHg) stay low: the heart itself is still weak` : fc.decompensated ? `Decompensated: the heart cannot bring the pressure back, so the kidneys keep holding salt and water; right atrial pressure ${f0(fc.last.pra)} mmHg, lungs ${fc.lungFlood ? 'flooding (pulmonary oedema)' : 'congested'}. ${treat === 'none' ? 'Try a drug that strengthens the heart or a diuretic' : ''}` : `Compensated: output back to ${f1(fc.last.co)} L/min at the cost of a higher filling pressure (${f1(fc.last.pra)} mmHg) and ${f1(fc.last.vol / 1000 - 5)} L of extra blood volume`) : HIDDEN, tone: !show ? undefined : fc.decompensated ? 'bad' : 'warn' });
    out.push({ label: 'Two compensations', value: 'Within seconds: sympathetic drive strengthens the surviving muscle, speeds the heart and tightens the veins. Over days: low renal blood flow and angiotensin and aldosterone make the kidneys keep salt and water; more blood raises the filling pressure, and the Frank–Starling mechanism raises output. Too much of the second gives oedema' });
    if (show) out.push({ label: 'Day by day', value: '', curve: { title: 'Cardiac output and right atrial pressure day by day', x: 'Day', y: 'L/min or mmHg', xMin: -1, xMax: 14, yMin: 0, yMax: 26,
      series: [{ label: 'Cardiac output (L/min)', color: '#dc2626', points: S('co') }, { label: 'Right atrial pressure (mmHg)', color: '#1d4ed8', points: S('pra') }, { label: 'Blood volume (L)', color: '#a16207', points: S('vol'), dashed: true }], at: [p.day, p.co], marks: treat !== 'none' ? [{ x: 7, label: 'Treatment' }] : [] } });
    if (show) out.push({ label: 'Output and return curves on this day', value: 'Dashed: normal', curve: { title: 'Cardiac output and venous return curves for the failing heart on this day', x: 'Right atrial pressure (mmHg)', y: 'L/min', xMin: -6, xMax: 16, yMin: 0, yMax: 12,
      series: [{ label: 'Normal output', color: '#94a3b8', points: n0.co, dashed: true }, { label: 'Normal return', color: '#cbd5e1', points: n0.vr, dashed: true }, { label: 'Failing heart', color: '#dc2626', points: fail.co }, { label: 'Venous return', color: '#1d4ed8', points: fail.vr }], at: [p.pra, p.co] } });
    out.push({ label: 'Guyton values', value: 'After a moderate heart attack output may fall from 5 to about 2 L/min and right atrial pressure rise to about 4 mmHg; sympathetic reflexes bring output back toward 4 within a minute; over days, fluid retention raises right atrial pressure to about 6 mmHg or more and output returns to normal (compensated failure); a heart too weak to restore a normal renal output goes on retaining fluid (decompensated), and pulmonary oedema follows when lung capillary pressure exceeds about 28 mmHg' });
    out.push({ label: 'On this view', value: 'The heart, lungs and great vessels are the real Z-Anatomy models (heart size: rising filling; lung colour: congestion). The course is computed by Ossevia: the P3 heart meeting the venous return curve, the reflex, and kidneys that retain fluid while the pressure is low; the daily rates, drug effects and the lung pressure (lung-vein pressure + 1) are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { heart: 0.4, treat: 'none', day: 14, ...preset }, update, redraw);
}

// ---- 11. shock ------------------------------------------------------------------------------------------------------------
const CAUSE: Record<string, string> = { haemorrhage: 'Haemorrhage (blood loss)', plasma: 'Plasma loss (burns, vomiting, diarrhoea)', cardiogenic: 'Cardiogenic (a weak heart)', septic: 'Septic', anaphylactic: 'Anaphylactic', neurogenic: 'Neurogenic (loss of vasomotor tone)' };
const SEVK: Record<string, number> = { mild: 0.35, moderate: 0.65, severe: 1 };
function buildShock(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const { R } = bodyParts(base, () => redraw.now()); root.add(R.group);
  const tags = { heart: nameTag('#991b1b'), vessels: nameTag('#0f172a'), stage: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const cache = new Map<string, ReturnType<typeof C.shockCourse>>();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const cause = (Object.keys(CAUSE).includes(String(v.cause)) ? String(v.cause) : 'haemorrhage') as C.ShockCause;
    const loss = num(v, 'loss', 30, 0, 50), sev = SEVK[String(v.sev)] ?? 0.65, tx = Number(v.tx ?? -1);
    const usesLoss = cause === 'haemorrhage' || cause === 'plasma';
    const sc = memo(cache, `${cause}|${usesLoss ? loss : sev}|${tx}`, () => C.shockCourse({ cause, loss, sev, transfuse: tx >= 0 ? tx : -1 }));
    const none = tx >= 0 ? memo(cache, `${cause}|${usesLoss ? loss : sev}|-1`, () => C.shockCourse({ cause, loss, sev })) : null;
    const minute = anim === undefined ? num(v, 'min', 60, 0, 240) : (anim * 8) % 245;
    const p = sc.pts.reduce((a, x) => (Math.abs(x.t - minute) < Math.abs(a.t - minute) ? x : a), sc.pts[0]);
    const dead = sc.deadAt >= 0 && p.t >= sc.deadAt;
    tintByPressure(R, p.map, dead ? 0 : 2, false, false, 1);
    heartBeat(R, dead || anim === undefined ? 0.5 : ((anim * p.hr) / 60) % 1, 0.7 + 0.3 * p.heart);
    tags.heart.set(R.at(0.07, 1.3, 0.05), show ? (dead ? 'Circulation has failed' : `Heart rate ${f0(p.hr)}, strength ${f0(p.heart * 100)}%`) : 'Heart');
    tags.vessels.set(R.at(-0.08, 0.55, 0.03), show ? `Arterial mean ${f0(p.map)} mmHg, output ${f1(p.co)} L/min` : 'Arteries and veins');
    const stageNow = dead ? 'Death' : sc.irrevAt >= 0 && p.t >= sc.irrevAt ? 'Irreversible stage' : p.heart < 0.95 || p.vmf > 0.05 ? 'Progressive stage' : 'Compensated (nonprogressive)';
    tags.stage.set(R.at(0.0, 1.5, 0.0), show ? `${f0(minute)} min: ${stageNow}` : `${f0(minute)} min`);
    const S = (c: typeof sc, k: 'map' | 'co') => c.pts.filter((x) => x.t >= 0).map((x) => [x.t, x[k] * (k === 'co' ? 20 : 1)] as [number, number]);
    const out: Readout[] = [];
    out.push({ label: `${CAUSE[cause]}, ${usesLoss ? `${f0(loss)}% of blood volume` : String(v.sev ?? 'moderate')}`, value: show ? `At ${f0(minute)} min: arterial mean ${f0(p.map)} mmHg, cardiac output ${f1(p.co)} L/min, heart rate ${f0(p.hr)}, blood volume ${f1(p.vol / 1000)} L, heart muscle strength ${f0(p.heart * 100)}%` : HIDDEN });
    out.push({ label: 'Course', value: show ? (sc.deadAt >= 0 ? `Progressive${sc.irrevAt >= 0 ? `; irreversible from about ${f0(sc.irrevAt)} min` : ''}; death at about ${f0(sc.deadAt)} min${tx >= 0 && tx < sc.deadAt ? ` despite transfusion at ${f0(tx)} min` : tx >= 0 ? ', before the transfusion was due' : ''}` : sc.stage === 'nonprogressive' ? 'Nonprogressive: the reflexes and fluid drawn in from the tissues bring the circulation back' : sc.irrevAt >= 0 ? `Irreversible from about ${f0(sc.irrevAt)} min: the heart keeps weakening` : tx >= 0 ? `Rescued by the transfusion at ${f0(tx)} min` : 'Progressive but still alive at 4 hours') : HIDDEN, tone: !show ? undefined : sc.deadAt >= 0 ? 'bad' : sc.stage === 'nonprogressive' ? 'ok' : 'warn' });
    out.push({ label: 'The vicious circle', value: 'Low pressure → poor coronary flow → weaker heart → lower pressure; below about 40 mmHg the vasomotor centre fails; damaged capillaries leak plasma; acidosis and toxins add to it. Positive feedback like this is why shock can pass a point where even transfusion fails (irreversible shock)' });
    if (show) out.push({ label: 'Over four hours', value: none ? 'Dashed: without the transfusion. Output shown ×20 to share the scale' : 'Output shown ×20 to share the scale', curve: {
      title: 'Arterial mean pressure and cardiac output (×20) over four hours', x: 'Minutes', y: 'mmHg, or L/min ×20', xMin: 0, xMax: 240, yMin: 0, yMax: 120,
      series: [...(none ? [{ label: 'No transfusion (pressure)', color: '#94a3b8', points: S(none, 'map'), dashed: true }] : []), { label: 'Arterial mean pressure', color: '#dc2626', points: S(sc, 'map') }, { label: 'Cardiac output ×20', color: '#16a34a', points: S(sc, 'co') }],
      at: [p.t, p.map], marks: [...(sc.irrevAt >= 0 ? [{ x: sc.irrevAt, label: 'Irreversible' }] : []), ...(tx >= 0 ? [{ x: tx, label: 'Transfusion' }] : [])] } });
    out.push({ label: 'Guyton values', value: 'About 10% of the blood volume can be lost with almost no effect on pressure or output; with the reflexes, about 30 to 40% can be survived, and without them only about 15 to 20%; pressure and output fall to zero at about 40 to 45% loss; the sympathetic reflexes hold the pressure up better than the output; septic shock often has a high output at first; neurogenic shock slows rather than speeds the heart' });
    out.push({ label: 'On this view', value: 'The heart, arteries and veins are the real Z-Anatomy models; vessel colour shows the computed pressure. The course is computed minute by minute by Ossevia\'s circulation model with the reflex, fluid shifts, heart-muscle damage, vasomotor failure and capillary leak; their rates and the size of each cause are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { cause: 'haemorrhage', loss: 30, sev: 'moderate', tx: -1, min: 60, ...preset }, update, redraw);
}
