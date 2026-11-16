// Physiology P3, the heart (Guyton and Hall, 12th ed., ch. 9 to 13, 21 and 23, for facts and normal values only; all
// wording, drawings and graphs are Ossevia's own, computed by physHeartModel.ts). The real heart is the Z-Anatomy thorax
// (chambers, valve leaflets, coronary arteries, great vessels, vagus and sympathetic trunks); the conduction pathway, valve
// rings, vectors and the two cells of the action-potential view are drawn.
//   modes: cardiacap, conduction, ecg, axis, arrhythmia, cycle, pvloop, starling, autonomic, valves, coronary.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { bakeWorld } from './kineBody';
import { physArrow } from './physFoundation';
import { CCOL, dots, voltMeter } from './physCell';
import * as M from './physHeartModel';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const HIDDEN = 'Answer hidden until the reveal';
const f0 = (x: number) => x.toFixed(0).replace('-', '−'), f2 = (x: number) => x.toFixed(2).replace('-', '−');
const lerpHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();

// ---- the real heart --------------------------------------------------------------------------------------------------
// One fixed placement for every part (atlas metres → scene): the heart's centre to the origin, 0.2 m tall.
const HC = V(0.023, 1.291, 0.025), HS = 1.85;
export const toScene = (x: number, y: number, z: number) => V((x - HC.x) * HS, (y - HC.y) * HS, (z - HC.z) * HS);
type Part = { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; centre: THREE.Vector3 };
async function loadNamed(url: string, names: Record<string, (n: string) => boolean>, color: Record<string, number>, opacity = 0.9) {
  const out: Record<string, Part[]> = {};
  try {
    const gl = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      for (const [k, test] of Object.entries(names)) if (test(name)) {
        const mat = new THREE.MeshStandardMaterial({ color: color[k] ?? 0xdc2626, roughness: 0.55, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.85 });
        const mesh = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld), mat);
        mesh.name = name; mesh.scale.setScalar(HS); mesh.position.copy(HC).multiplyScalar(-HS);
        const centre = new THREE.Box3().setFromObject(mesh).getCenter(V());
        (out[k] ??= []).push({ mesh, mat, centre });
      }
    });
  } catch { /* no model (tests): the drawing works without it */ }
  return out;
}
/** Scale a part about its own centre (k = 1 is normal size). */
function scaleAbout(p: Part, k: number) { p.mesh.scale.setScalar(HS * k); p.mesh.position.copy(HC).multiplyScalar(-HS * k).add(p.centre.clone().multiplyScalar(1 - k)); }
type Heart = {
  group: THREE.Group; parts: Record<string, Part[]>;
  tint: (k: string, hex: number) => void; size: (k: string, s: number) => void; opacity: (k: string, o: number) => void;
};
function heart(base: string, onLoad: () => void, opts: { nerves?: boolean; coronary?: boolean; opacity?: number } = {}): Heart {
  const group = new THREE.Group();
  const h: Heart = {
    group, parts: {},
    tint(k, hex) { for (const p of h.parts[k] ?? []) p.mat.color.setHex(hex); },
    size(k, s) { for (const p of h.parts[k] ?? []) scaleAbout(p, s); },
    opacity(k, o) { for (const p of h.parts[k] ?? []) { p.mat.transparent = o < 1; p.mat.opacity = o; p.mat.depthWrite = o >= 0.85; } },
  };
  const T = `${base}/thorax`, op = opts.opacity ?? 0.55;
  const jobs = [
    loadNamed(`${T}/organ.glb`, { ra: (n) => n === 'Right atrium', rv: (n) => n === 'Right ventricle', la: (n) => n === 'Left atrium', lv: (n) => n === 'Left ventricle',
      valve: (n) => /leaflet/.test(n), pap: (n) => /papillary/.test(n) }, { ra: 0x7f1d1d, rv: 0x7f1d1d, la: 0xb91c1c, lv: 0xb91c1c, valve: 0xf5f5f4, pap: 0x991b1b }, op),
    loadNamed(`${T}/artery.glb`, { aorta: (n) => /aorta/.test(n), pa: (n) => /pulmonary trunk/i.test(n), lca: (n) => n === 'Left coronary artery', lad: (n) => /interventricular/.test(n), cx: (n) => /Circumflex/.test(n), rca: (n) => /Right coronary|inferolateral branch of right coronary/.test(n) },
      { aorta: 0xdc2626, pa: 0x2563eb, lca: 0xef4444, lad: 0xef4444, cx: 0xef4444, rca: 0xef4444 }, 0.95),
    loadNamed(`${T}/vein.glb`, { cava: (n) => /vena cava/.test(n), cvein: (n) => /cardiac vein|Coronary sinus/.test(n) }, { cava: 0x1d4ed8, cvein: 0x3b82f6 }, 0.9),
  ];
  if (opts.nerves) jobs.push(loadNamed(`${T}/nerve.glb`, { vagus: (n) => /Vagus/.test(n), symp: (n) => /Sympathetic|Ganglia of sympathetic/.test(n) }, { vagus: 0xfacc15, symp: 0x16a34a }, 0.95));
  void Promise.all(jobs).then((all) => {
    for (const r of all) for (const [k, list] of Object.entries(r)) { h.parts[k] = [...(h.parts[k] ?? []), ...list]; for (const p of list) group.add(p.mesh); }
    if (opts.coronary === false) for (const k of ['lca', 'lad', 'cx', 'rca']) for (const p of h.parts[k] ?? []) p.mesh.visible = false;
    onLoad();
  });
  return h;
}
// landmarks on the real heart (atlas coordinates, placed from the meshes' positions)
const P = {
  sa: toScene(-0.018, 1.338, 0.03), av: toScene(0.004, 1.283, 0.022), his: toScene(0.013, 1.271, 0.032),
  lbb: toScene(0.04, 1.25, 0.036), rbb: toScene(0.026, 1.252, 0.055), apex: toScene(0.062, 1.236, 0.046), rvApex: toScene(0.04, 1.24, 0.066),
  lvWall: toScene(0.083, 1.275, 0.02), rvWall: toScene(0.0, 1.262, 0.072), laTop: toScene(0.022, 1.322, -0.005), raMid: toScene(-0.012, 1.31, 0.032),
  mitral: toScene(0.036, 1.288, 0.012), aortic: toScene(0.012, 1.312, 0.026), tricuspid: toScene(0.004, 1.279, 0.032), pulmonary: toScene(0.03, 1.322, 0.047),
  ladMid: toScene(0.055, 1.284, 0.051), lvAnt: toScene(0.06, 1.27, 0.05),
};
function asset(root: THREE.Group, labels: THREE.Object3D[], start: PlayValues, update: (v: PlayValues, anim: number | undefined) => Readout[], redraw: { now: () => void }): BuiltAsset {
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
function ring(color: number, r = 0.012) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 10, 32), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 })); return m; }
function tube(points: THREE.Vector3[], color: number, r = 0.0025) { return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, r, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 })); }
const ACTIVE = 0xf97316, REST_A = 0xb91c1c, REST_V = 0x991b1b;

export async function buildPhysHeart(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'cycle')) {
    case 'cardiacap': return buildCardiacAp(preset);
    case 'conduction': return buildConduction(base, preset);
    case 'ecg': return buildEcg(base, preset);
    case 'axis': return buildAxis(base, preset);
    case 'arrhythmia': return buildArrhythmia(base, preset);
    case 'pvloop': return buildPvLoop(base, preset);
    case 'starling': return buildStarling(base, preset);
    case 'autonomic': return buildAutonomic(base, preset);
    case 'valves': return buildValves(base, preset);
    case 'coronary': return buildCoronary(base, preset);
    default: return buildCycle(base, preset);
  }
}

// ---- cardiac action potentials (drawn cells) -------------------------------------------------------------------------
const TONE: Record<string, { name: string; s: number; v: number }> = {
  rest: { name: 'At rest (some vagal tone)', s: 0.15, v: 0.6 }, symp: { name: 'Sympathetic drive (exercise, stress)', s: 0.6, v: 0.1 }, vagal: { name: 'Strong vagal drive', s: 0, v: 1 },
};
function buildCardiacAp(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const vCell = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.04), new THREE.MeshStandardMaterial({ color: 0xb91c1c, transparent: true, opacity: 0.75 }));
  vCell.position.set(-0.1, 0.04, 0); root.add(vCell);
  for (let i = 0; i < 9; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.05, 0.041), new THREE.MeshStandardMaterial({ color: 0x7f1d1d })); st.position.set(-0.16 + i * 0.015, 0.04, 0); root.add(st); }
  const sCell = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), new THREE.MeshStandardMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.8 }));
  sCell.scale.set(1.6, 0.8, 0.8); sCell.position.set(0.09, 0.04, 0); root.add(sCell);
  const mV = voltMeter(), mS = voltMeter(); mV.object.position.set(-0.1, -0.2, 0); mS.object.position.set(0.09, -0.2, 0); mV.object.scale.setScalar(0.6); mS.object.scale.setScalar(0.6); root.add(mV.object, mS.object);
  const ions = (x: number) => ({ na: dots(CCOL.na, 6, 0.004), ca: dots(CCOL.ca, 6, 0.004), k: dots(CCOL.k, 6, 0.004), x });
  const iV = ions(-0.1), iS = ions(0.09); for (const s of [iV, iS]) root.add(s.na.object, s.ca.object, s.k.object);
  const tags = { v: nameTag('#991b1b'), s: nameTag('#b91c1c'), mv: nameTag('#0f172a'), ms: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const flow = (set: ReturnType<typeof ions>, a: { na: number; ca: number; k: number }, t: number) => {
    const col = (n: number, inward: boolean, y: number) => { const pts: THREE.Vector3[] = []; for (let i = 0; i < Math.round(n * 6); i++) { const ph = (t * 1.5 + i / 6) % 1; pts.push(V(set.x - 0.03 + i * 0.012, (inward ? 0.11 - ph * 0.05 : 0.065 + ph * 0.05) + y, 0.025)); } return pts; };
    set.na.set(col(a.na, true, 0)); set.ca.set(col(a.ca, true, 0.003)); set.k.set(col(a.k, false, -0.003));
  };
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const T = TONE[String(v.tone)] ?? TONE.rest, hr = M.hrFromTone(T.s, T.v), rr = 60 / hr, mdp = -60 - 5 * T.v;
    const t = anim === undefined ? clamp(Number(v.at ?? 0.15), 0, 2) : (anim % 4) / 2;
    // the sinus node fires; the ventricle follows 0.16 s later
    const sinusUp = rr - 0.2, tV = ((t - sinusUp - 0.16) % rr + rr) % rr;
    const vv = M.ventricularAp(tV, rr), vs = M.sinusAp(t, rr, mdp);
    const pV = M.ventricularPhase(tV, rr), pS = M.sinusPhase(t, rr);
    mV.set(vv); mS.set(vs); flow(iV, pV.ions, anim ?? 0); flow(iS, pS.ions, anim ?? 0);
    (vCell.material as THREE.MeshStandardMaterial).color.setHex(lerpHex(0x7f1d1d, ACTIVE, (vv + 90) / 110));
    (sCell.material as THREE.MeshStandardMaterial).color.setHex(lerpHex(0xfca5a5, ACTIVE, (vs + 60) / 70));
    tags.v.set(V(-0.1, 0.1, 0), 'Ventricular muscle cell');
    tags.s.set(V(0.09, 0.1, 0), 'Sinus node cell (pacemaker)');
    tags.mv.set(mV.top(vv).multiplyScalar(0.6).add(V(-0.08, -0.2, 0)), show ? `${f0(vv)} mV` : '');
    tags.ms.set(mS.top(vs).multiplyScalar(0.6).add(V(0.11, -0.2, 0)), show ? `${f0(vs)} mV` : '');
    const pv: [number, number][] = [], ps: [number, number][] = [];
    for (let x = 0; x <= 2.0001; x += 0.004) { pv.push([x, M.ventricularAp(((x - sinusUp - 0.16) % rr + rr) % rr, rr)]); ps.push([x, M.sinusAp(x, rr, mdp)]); }
    const apd = 0.3 * Math.sqrt(rr / 0.833);
    const out: Readout[] = [];
    out.push({ label: 'Heart rate set by the sinus node', value: show ? `${f0(hr)} per minute (${T.name})` : HIDDEN });
    out.push({ label: 'Ventricular cell now', value: show ? pV.text : HIDDEN });
    out.push({ label: 'Sinus node cell now', value: show ? pS.text : HIDDEN });
    out.push({ label: 'Why the heart cannot be tetanised', value: `The plateau lasts about ${f2(apd)} s, and the cell stays refractory almost to its end, so a second contraction cannot start until the first is nearly over` });
    if (show) out.push({ label: 'Two action potentials over 2 seconds', value: 'Ventricular muscle (fast upstroke, long plateau) and sinus node (slow climb, no steady rest)', curve: {
      title: 'Ventricular and sinus node action potentials against time', x: 'Time (s)', y: 'mV', xMin: 0, xMax: 2, yMin: -100, yMax: 30,
      series: [{ label: 'Ventricular muscle', color: '#991b1b', points: pv }, { label: 'Sinus node', color: '#f97316', points: ps }], at: [t, vv] } });
    out.push({ label: 'Guyton values', value: 'Ventricular muscle rests near −85 to −90 mV, rises to about +20 mV and holds a plateau of about 0.2 s (atria) to 0.3 s (ventricles) carried by slow calcium channels; the sinus node rests at only −55 to −60 mV, leaks sodium in until about −40 mV and then fires, setting about 70 to 80 beats a minute' });
    out.push({ label: 'On this view', value: 'Drawn cells. The action-potential shapes are teaching curves built phase by phase; the timing follows the heart rate set by the autonomic drive' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { tone: 'rest', at: 0.15, ...preset }, update, redraw);
}

// ---- conduction system -----------------------------------------------------------------------------------------------
type Site = { key: string; name: string; at: THREE.Vector3; t: number };
function conductionTimes(block: string) {
  const av = block === 'av1' ? 0.24 : 0.09, lv = block === 'lbbb' ? 0.06 : 0, rv = block === 'rbbb' ? 0.05 : 0;
  const his = 0.03 + av;
  const sites: Site[] = [
    { key: 'sa', name: 'Sinus node', at: P.sa, t: 0 }, { key: 'ra', name: 'Right atrium', at: P.raMid, t: 0.03 }, { key: 'av', name: 'AV node (arrival)', at: P.av, t: 0.03 },
    { key: 'la', name: 'Left atrium', at: P.laTop, t: 0.07 }, { key: 'his', name: 'Bundle of His (after the AV delay)', at: P.his, t: his },
    { key: 'sept', name: 'Septum (first ventricular muscle)', at: P.lbb, t: his + 0.04 + lv * 0.3 }, { key: 'rvap', name: 'Right ventricle apex', at: P.rvApex, t: his + 0.05 + rv },
    { key: 'lvap', name: 'Left ventricle apex', at: P.apex, t: his + 0.05 + lv }, { key: 'rvw', name: 'Right ventricle free wall', at: P.rvWall, t: his + 0.08 + rv },
    { key: 'lvw', name: 'Left ventricle base (last)', at: P.lvWall, t: his + 0.1 + lv },
  ];
  return { sites, pr: his + 0.04, qrs: 0.08 + Math.max(lv, rv) * 0.8 };
}
function buildConduction(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: false, opacity: 0.35 }); root.add(H.group);
  const paths = [
    tube([P.sa, P.raMid, P.av], 0xfacc15), tube([P.sa, toScene(0.0, 1.33, 0.012), P.laTop], 0xfacc15), tube([P.av, P.his], 0xfacc15, 0.003),
    tube([P.his, P.lbb, P.apex, P.lvWall], 0x22c55e), tube([P.his, P.rbb, P.rvApex, P.rvWall], 0x0ea5e9),
  ];
  for (const p of paths) root.add(p);
  const nodes = [P.sa, P.av].map((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207 })); m.position.copy(p); root.add(m); return m; });
  void nodes;
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf97316, emissiveIntensity: 1 })); root.add(pulse);
  const tags = { sa: nameTag('#a16207'), av: nameTag('#a16207'), his: nameTag('#15803d'), lb: nameTag('#15803d'), rb: nameTag('#0369a1'), now: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const block = String(v.block ?? 'none'), C = conductionTimes(block === 'chb' ? 'none' : block);
    const t = anim === undefined ? clamp(Number(v.at ?? 0.1), 0, 0.4) : ((anim % 4) / 4) * 0.4;
    const ventOff = block === 'chb'; // complete block: the ventricles beat on their own, out of step
    const actAt = (site: Site) => (ventOff && C.sites.indexOf(site) >= 4 ? Infinity : site.t);
    const on = (keys: string[]) => C.sites.filter((s) => keys.includes(s.key)).some((s) => t >= actAt(s) && t < actAt(s) + 0.25);
    H.tint('ra', on(['ra']) ? ACTIVE : REST_A); H.tint('la', on(['la']) ? ACTIVE : REST_A);
    H.tint('rv', on(['rvap', 'rvw']) ? ACTIVE : REST_V); H.tint('lv', on(['lvap', 'lvw', 'sept']) ? ACTIVE : REST_V);
    // the pulse sits at the latest site reached
    const reached = C.sites.filter((s) => t >= actAt(s)); pulse.position.copy(reached.length ? reached[reached.length - 1].at : P.sa);
    tags.sa.set(P.sa.clone().add(V(-0.03, 0.02, 0)), 'Sinus node'); tags.av.set(P.av.clone().add(V(-0.05, -0.01, 0)), 'AV node');
    tags.his.set(P.his.clone().add(V(0, -0.02, 0.02)), 'Bundle of His'); tags.lb.set(P.lvWall.clone().add(V(0.02, 0, 0)), block === 'lbbb' ? 'Left bundle branch: blocked' : 'Left bundle and Purkinje fibres');
    tags.rb.set(P.rvWall.clone().add(V(-0.03, -0.02, 0.02)), block === 'rbbb' ? 'Right bundle branch: blocked' : 'Right bundle and Purkinje fibres');
    tags.now.set(V(0, 0.15, 0), `${f2(t)} s after the sinus node fires`);
    const ecg = M.ecgStrip(block === 'chb' ? 'chb' : 'sinus', 1.2, 75, C.pr, 0.004, C.qrs > 0.11 ? 1.9 : 1);
    const out: Readout[] = [];
    out.push({ label: 'Timing of the impulse', value: show ? C.sites.map((s) => `${s.name} ${ventOff && C.sites.indexOf(s) >= 4 ? 'not reached' : f2(s.t) + ' s'}`).join('; ') : HIDDEN });
    out.push({ label: 'On the ECG', value: show ? (ventOff ? 'P waves and QRS complexes march independently: complete heart block; the ventricles beat at about 35 a minute from a pacemaker below the block' : `PR interval ${f2(C.pr)} s${C.pr > 0.2 ? ' (longer than 0.2 s: first-degree block)' : ''}; QRS ${f2(C.qrs)} s${C.qrs > 0.11 ? ' (wide: bundle branch block)' : ''}`) : HIDDEN, tone: show && (ventOff || C.pr > 0.2 || C.qrs > 0.11) ? 'warn' : undefined });
    out.push({ label: 'Why the AV node delays', value: 'The AV node conducts slowly, so the atria finish emptying into the ventricles before the ventricles contract; the Purkinje fibres then conduct very fast, so the whole ventricle contracts almost together' });
    if (show) out.push({ label: 'Lead II for this beat', value: 'The marks are the sinus node, the AV node and the start of ventricular excitation', curve: {
      title: 'ECG lead II for one beat with the conduction events marked', x: 'Time (s)', y: 'mV', xMin: 0, xMax: 1.2, yMin: -0.6, yMax: 1.4,
      series: [{ label: 'Lead II', color: '#0f172a', points: ecg.pts.map(([x, y]) => [x, y] as [number, number]) }], at: [clamp(t + 0.2, 0, 1.2), M.ecgValue(block === 'chb' ? 'chb' : 'sinus', ecg.ev, t + 0.2)], marks: [{ x: 0.2, label: 'SA' }, { x: 0.23, label: 'AV' }, { x: 0.2 + C.pr, label: 'QRS' }] } });
    out.push({ label: 'Guyton values', value: 'From the sinus node the impulse reaches the AV node in about 0.03 s, is held there about 0.09 s and in the penetrating bundle about 0.04 s more, reaching the ventricles about 0.16 s after it began; Purkinje fibres conduct at 1.5 to 4 m/s, about six times faster than ventricular muscle; the AV node fires 40 to 60 and Purkinje fibres 15 to 40 times a minute when the sinus node fails' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model; the conduction pathway is drawn on it, approximately placed. The times are the Guyton values; the block delays are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { block: 'none', at: 0.1, ...preset }, update, redraw);
}

// ---- the ECG ---------------------------------------------------------------------------------------------------------
function buildEcg(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: false, opacity: 0.6 }); root.add(H.group);
  const tags = { atria: nameTag('#b91c1c'), vent: nameTag('#991b1b'), now: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const hr = clamp(Number(v.hr ?? 75), 40, 180), rr = 60 / hr, qt = M.qtOf(rr);
    const T = 2.4, strip = M.ecgStrip('sinus', T, hr);
    const t = anim === undefined ? clamp(Number(v.at ?? 0.42), 0, T) : (anim % 4) / 4 * T;
    const tb = ((t - 0.2) % rr + rr) % rr; // time since the last P wave began
    const atriaDep = tb >= 0 && tb < 0.16 + 0.1, ventDep = tb >= 0.16 && tb < 0.16 + qt, ventRep = tb >= 0.16 + qt - 0.16 && tb < 0.16 + qt;
    const ev = tb < 0.1 ? 'P wave: the atria depolarise' : tb < 0.16 ? 'PR segment: the impulse is held in the AV node' : tb < 0.24 ? 'QRS complex: the ventricles depolarise (the atria repolarise, hidden in it)' : tb < 0.16 + qt - 0.16 ? 'ST segment: the whole ventricle is depolarised, no current flows' : tb < 0.16 + qt ? 'T wave: the ventricles repolarise' : 'Baseline: the heart is at rest until the next P wave';
    H.tint('ra', atriaDep && tb < 0.2 ? ACTIVE : REST_A); H.tint('la', atriaDep && tb < 0.2 ? ACTIVE : REST_A);
    const vc = ventRep ? 0xfb923c : ventDep ? ACTIVE : REST_V; H.tint('rv', vc); H.tint('lv', vc);
    tags.atria.set(P.laTop.clone().add(V(-0.08, 0.04, 0)), 'Atria'); tags.vent.set(P.apex.clone().add(V(0.03, -0.02, 0)), 'Ventricles');
    tags.now.set(V(0, 0.15, 0), show ? ev : '');
    const out: Readout[] = [];
    out.push({ label: 'Now', value: show ? ev : HIDDEN });
    out.push({ label: 'Heart rate', value: `${f0(hr)} per minute: R to R ${f2(rr)} s (1500 ÷ small squares at 25 mm/s)` });
    out.push({ label: 'Intervals in this strip', value: show ? `PR 0.16 s; QRS 0.08 s; QT ${f2(qt)} s (shorter at faster rates)` : HIDDEN });
    if (show) out.push({ label: 'Lead II', value: '25 mm/s, 10 mm/mV', curve: {
      title: 'Lead II electrocardiogram', x: 'Time (s)', y: 'mV', xMin: 0, xMax: T, yMin: -0.6, yMax: 1.4,
      series: [{ label: 'Lead II', color: '#0f172a', points: strip.pts }], at: [t, M.ecgValue('sinus', strip.ev, t)] } });
    out.push({ label: 'Guyton values', value: 'P wave: atrial depolarisation; QRS: ventricular depolarisation; T: ventricular repolarisation. PR about 0.16 s, QT about 0.35 s; QRS about 1.0 to 1.5 mV, P 0.1 to 0.3 mV, T 0.2 to 0.3 mV; the ECG records the currents flowing round the heart while part of it is depolarised and part is not' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model, coloured by what is depolarised. The trace is Ossevia\'s synthetic lead II built wave by wave (not a recording); QT from a teaching rule (0.4 × √RR)' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { hr: 75, at: 0.42, ...preset }, update, redraw);
}

// ---- leads and axis --------------------------------------------------------------------------------------------------
function axisClass(a: number) {
  if (a > 90 && a <= 180) return 'Right axis deviation (as in right ventricular hypertrophy, or a thin person\'s upright heart)';
  if (a < -30) return 'Left axis deviation (as in left ventricular hypertrophy, left anterior fascicular block, or a heart pushed up by pregnancy or obesity)';
  return 'Normal axis (−30° to +90°)';
}
function buildAxis(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: false, opacity: 0.45 }); root.add(H.group);
  const R = 0.17;
  const lines = M.LEADS.map(([name, ang]) => {
    const d = V(Math.cos((ang * Math.PI) / 180), -Math.sin((ang * Math.PI) / 180), 0);
    const ln = physArrow(0x94a3b8, 0.0015); ln.set(d.clone().multiplyScalar(-R * 0.3), d.clone().multiplyScalar(R), true); root.add(ln.object);
    const tg = nameTag('#475569'); tg.set(d.clone().multiplyScalar(R * 1.08), name); root.add(tg.object);
    return { name, ang, tg, ln };
  });
  const vec = physArrow(0xdc2626, 0.005); root.add(vec.object);
  const tags = { vec: nameTag('#b91c1c') }; root.add(tags.vec.object);
  const update = (v: PlayValues): Readout[] => {
    const show = v.hideAnswer !== true;
    const a = clamp(Number(v.axis ?? 60), -90, 180);
    const d = V(Math.cos((a * Math.PI) / 180), -Math.sin((a * Math.PI) / 180), 0);
    vec.set(V(0, 0, 0.06), d.clone().multiplyScalar(0.13).add(V(0, 0, 0.06)), show);
    tags.vec.set(d.clone().multiplyScalar(0.14).add(V(0, 0, 0.06)), show ? `Mean QRS vector ${f0(a)}°` : '');
    for (const L of lines) L.ln.color(Math.abs(M.leadNet(a, L.ang)) > 1.3 ? 0x0f172a : 0x94a3b8);
    const nets = M.LEADS.map(([n, ang]) => [n, M.leadNet(a, ang)] as [string, number]);
    const series = M.LEADS.map(([n, ang], i) => {
      const k = M.leadNet(a, ang) / 1.5, pts: [number, number][] = [];
      for (let x = 0; x <= 0.3; x += 0.003) { const r = 1.2 * Math.exp(-((x - 0.15) ** 2) / (2 * 0.01 ** 2)), q = -0.25 * Math.exp(-((x - 0.172) ** 2) / (2 * 0.01 ** 2)); pts.push([x + i * 0.32, (k >= 0 ? k * r + q * 0.5 : k * r - q * 0.2)]); }
      return { label: n, color: ['#0f172a', '#2563eb', '#7c3aed', '#94a3b8', '#16a34a', '#dc2626'][i], points: pts };
    });
    const out: Readout[] = [];
    out.push({ label: 'Mean electrical axis', value: show ? `${f0(a)}°: ${axisClass(a)}` : HIDDEN, tone: show && (a < -30 || a > 90) ? 'warn' : undefined });
    out.push({ label: 'Net QRS in each limb lead (mV)', value: show ? nets.map(([n, x]) => `${n} ${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`).join(', ') : HIDDEN });
    out.push({ label: 'Einthoven\'s law', value: show ? `II = I + III: ${f2(nets[1][1])} = ${f2(nets[0][1])} + ${f2(nets[2][1])}` : HIDDEN });
    out.push({ label: 'Reading it quickly', value: 'The lead closest to the axis has the tallest R wave; a lead at right angles to it is equiphasic (as much up as down)' });
    if (show) out.push({ label: 'QRS complexes, I II III aVR aVL aVF', value: 'Each complex is the vector seen along that lead', curve: {
      title: 'QRS complexes in the six limb leads for this axis', x: 'Lead', y: 'mV', xMin: 0, xMax: 1.92, yMin: -1.6, yMax: 1.6, series } });
    out.push({ label: 'Guyton values', value: 'The mean QRS vector of the normal heart points down and to the left, about +59°; it swings left when the left ventricle is enlarged and right when the right ventricle is; the lead angles are I 0°, II +60°, III +120°, aVF +90°, aVL −30°, aVR −150°' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model; the lead lines and the vector are drawn. Each lead\'s QRS is the projection of a 1.5 mV mean vector (a teaching value)' });
    return out;
  };
  return asset(root, [...lines.map((l) => l.tg.object), tags.vec.object], { axis: 60, ...preset }, (v) => update(v), redraw);
}

// ---- arrhythmias -----------------------------------------------------------------------------------------------------
const RH_INFO: Record<M.Rhythm, { what: string; act: string; danger: 0 | 1 | 2 }> = {
  sinus: { what: 'Each beat starts in the sinus node and passes normally through the AV node', act: 'Normal', danger: 0 },
  tachy: { what: 'The sinus node fires fast: exercise, fever, pain, anxiety, blood loss or thyroid excess', act: 'Find the cause; at rest it can mean dehydration, infection or bleeding', danger: 0 },
  brady: { what: 'The sinus node fires slowly: fit athletes, sleep, beta-blockers, a cold or underactive thyroid', act: 'Usually harmless if the person feels well; dizziness or fainting needs review', danger: 0 },
  af: { what: 'The atria twitch chaotically (no P waves); the AV node lets impulses through at random, so the pulse is irregularly irregular; the atria no longer help to fill the ventricles', act: 'New or fast AF: stop exercise and refer. It raises the risk of stroke from clots in the atria', danger: 1 },
  flutter: { what: 'One circuit races round the right atrium about 300 times a minute (saw-tooth waves); the AV node passes every second one', act: 'Refer: like AF it needs rate control and protection from stroke', danger: 1 },
  av1: { what: 'Every impulse passes the AV node, but slowly: the PR interval is longer than 0.2 s', act: 'Usually harmless; check drugs that slow the AV node', danger: 0 },
  wenck: { what: 'The PR interval lengthens beat by beat until one P wave is not conducted, then the cycle repeats', act: 'Often benign (vagal tone, sleep); report new symptoms', danger: 0 },
  chb: { what: 'No atrial impulse reaches the ventricles; a pacemaker below the block drives them slowly (wide QRS), out of step with the P waves', act: 'Medical urgency: risk of fainting (Stokes–Adams attacks); needs a pacemaker', danger: 2 },
  pvc: { what: 'A ventricular cell fires early: a wide, odd beat with no P wave, then a pause', act: 'Occasional ectopics are common and harmless; frequent ones with symptoms need review', danger: 0 },
  vt: { what: 'A fast circuit in the ventricle: wide regular complexes at about 180 a minute; the ventricles barely fill', act: 'Emergency: check for a pulse, call for help; without a pulse, start CPR and defibrillate', danger: 2 },
  vf: { what: 'The ventricles quiver without pumping: no QRS, no pulse, no output', act: 'Cardiac arrest: start CPR and use a defibrillator at once', danger: 2 },
};
function buildArrhythmia(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: false, opacity: 0.6 }); root.add(H.group);
  const tags = { now: nameTag('#0f172a') }; root.add(tags.now.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const r = (String(v.rhythm) in M.RHYTHMS ? String(v.rhythm) : 'sinus') as M.Rhythm, info = RH_INFO[r];
    const T = 6, s = M.ecgStrip(r, T);
    const t = anim === undefined ? clamp(Number(v.at ?? 1.5), 0, T) : (anim % 6);
    const near = (kind: string, w: number) => s.ev.some((e) => e.kind === kind && t >= e.t && t < e.t + w * (e.wide ?? 1));
    const atria = r === 'af' ? Math.sin(t * 40) > 0 : r === 'flutter' ? (t % 0.2) < 0.1 : near('P', 0.12);
    const vent = r === 'vf' ? Math.sin(t * 31) > 0.3 : near('QRS', 0.3);
    H.tint('ra', atria ? ACTIVE : REST_A); H.tint('la', atria ? ACTIVE : REST_A); H.tint('rv', vent ? ACTIVE : REST_V); H.tint('lv', vent ? ACTIVE : REST_V);
    tags.now.set(V(0, 0.15, 0), M.RHYTHMS[r].name);
    const out: Readout[] = [];
    out.push({ label: 'Rhythm', value: show ? M.RHYTHMS[r].name : HIDDEN });
    out.push({ label: 'Rates', value: show ? `Ventricles ${s.vRate ? f0(s.vRate) + ' per minute' : 'none (no organised beat)'}; atria ${r === 'af' ? 'chaotic, about 400 or more' : s.aRate ? f0(s.aRate) + ' per minute' : 'not seen'}${!s.vRate ? '' : s.irregular ? '; irregular' : '; regular'}` : HIDDEN });
    out.push({ label: 'What the heart is doing', value: show ? info.what : HIDDEN });
    out.push({ label: 'What to do', value: show ? info.act : HIDDEN, tone: show ? (info.danger === 2 ? 'bad' : info.danger === 1 ? 'warn' : 'ok') : undefined });
    if (show) out.push({ label: 'Six-second strip, lead II', value: 'Count the QRS complexes in 6 s and multiply by 10 for the rate', curve: {
      title: `Lead II, six seconds: ${M.RHYTHMS[r].name}`, x: 'Time (s)', y: 'mV', xMin: 0, xMax: T, yMin: -1.6, yMax: 1.6,
      series: [{ label: 'Lead II', color: '#0f172a', points: s.pts }], at: [t, M.ecgValue(r, s.ev, t)] } });
    out.push({ label: 'Guyton values', value: 'Abnormal rhythms come from an abnormal pacemaker, block of the impulse (at the AV node or a bundle branch), re-entry circuits (flutter, fibrillation, many tachycardias) or ectopic foci; in complete block the ventricles are driven by a slow pacemaker below the block, and ventricular fibrillation stops all pumping' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model, coloured as the atria and ventricles are excited. The strips are Ossevia\'s synthetic teaching traces, not recordings' });
    return out;
  };
  return asset(root, [tags.now.object], { rhythm: 'sinus', at: 1.5, ...preset }, update, redraw);
}

// ---- shared beat display (cycle, pressure–volume loop, Starling, autonomic, valves) ---------------------------------
function beatHeart(base: string, root: THREE.Group, redraw: { now: () => void }, opacity = 0.6) {
  const H = heart(base, () => redraw.now(), { coronary: false, opacity }); root.add(H.group);
  const rings = { mitral: ring(0x16a34a), aortic: ring(0x16a34a), tricuspid: ring(0x16a34a, 0.011), pulmonary: ring(0x16a34a, 0.01) };
  for (const [k, m] of Object.entries(rings)) { m.position.copy(P[k as keyof typeof P]); m.lookAt(m.position.clone().add(V(0, 1, 0.4))); root.add(m); }
  return {
    H, rings,
    show(b: M.Beat, i: number) {
      const vol = b.vlv[i], k = Math.cbrt(clamp(vol / 110, 0.4, 1.6));
      H.size('lv', k); H.size('rv', k);
      const e = b.act[i]; const vc = lerpHex(REST_V, ACTIVE, e); H.tint('lv', vc); H.tint('rv', vc);
      const mvOpen = b.qm[i] > 0.5, aoOpen = b.qa[i] > 0.5;
      (rings.mitral.material as THREE.MeshStandardMaterial).color.setHex(mvOpen ? 0x16a34a : 0x64748b); (rings.tricuspid.material as THREE.MeshStandardMaterial).color.setHex(mvOpen ? 0x16a34a : 0x64748b);
      (rings.aortic.material as THREE.MeshStandardMaterial).color.setHex(aoOpen ? 0x16a34a : 0x64748b); (rings.pulmonary.material as THREE.MeshStandardMaterial).color.setHex(aoOpen ? 0x16a34a : 0x64748b);
      rings.mitral.scale.setScalar(mvOpen ? 1.2 : 0.7); rings.tricuspid.scale.setScalar(mvOpen ? 1.2 : 0.7); rings.aortic.scale.setScalar(aoOpen ? 1.2 : 0.7); rings.pulmonary.scale.setScalar(aoOpen ? 1.2 : 0.7);
    },
  };
}
const valveTags = () => ({ mitral: nameTag('#15803d'), aortic: nameTag('#15803d'), lv: nameTag('#991b1b') });
function setValveTags(t: ReturnType<typeof valveTags>, b: M.Beat, i: number) {
  t.mitral.set(P.mitral.clone().add(V(0.05, -0.02, 0)), `Mitral valve ${b.qm[i] > 0.5 ? 'open' : 'shut'}`);
  t.aortic.set(P.aortic.clone().add(V(-0.06, 0.04, 0)), `Aortic valve ${b.qa[i] > 0.5 ? 'open' : 'shut'}`);
  t.lv.set(P.apex.clone().add(V(0.03, -0.02, 0)), `Left ventricle ${f0(b.vlv[i])} mL`);
}
const pressSeries = (b: M.Beat) => [
  { label: 'Aorta', color: '#dc2626', points: b.t.map((t, i) => [t, b.pao[i]] as [number, number]) },
  { label: 'Left ventricle', color: '#0f172a', points: b.t.map((t, i) => [t, b.plv[i]] as [number, number]) },
  { label: 'Left atrium', color: '#2563eb', points: b.t.map((t, i) => [t, b.pla[i]] as [number, number]) },
];

// ---- the cardiac cycle -----------------------------------------------------------------------------------------------
function buildCycle(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const BH = beatHeart(base, root, redraw); const tags = valveTags(); for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const hr = clamp(Number(v.hr ?? 72), 40, 180), b = M.beat({ hr });
    const tb = anim === undefined ? clamp(Number(v.at ?? 0.3), 0, 1) * b.rr : ((anim % 3) / 3) * b.rr;
    const i = M.at(b, tb); BH.show(b, i); setValveTags(tags, b, i);
    const ph = M.phaseOf(b, tb);
    const sound = Math.abs(tb - b.s1) < 0.04 ? 'S1 ("lub"): the mitral and tricuspid valves shut' : Math.abs(tb - b.s2) < 0.03 ? 'S2 ("dub"): the aortic and pulmonary valves shut' : '';
    const strip = M.ecgStrip('sinus', b.rr, hr);
    const out: Readout[] = [];
    out.push({ label: `At ${f2(tb)} s of a ${f2(b.rr)} s beat`, value: show ? `${ph}${sound ? '. ' + sound : ''}` : HIDDEN });
    out.push({ label: 'Pressures now (mmHg)', value: show ? `Left ventricle ${f0(b.plv[i])}, aorta ${f0(b.pao[i])}, left atrium ${f0(b.pla[i])}` : HIDDEN });
    out.push({ label: 'Volumes', value: show ? `End-diastolic ${f0(b.edv)} mL, end-systolic ${f0(b.esv)} mL, stroke volume ${f0(b.sv)} mL, ejection fraction ${f0(b.ef * 100)}%` : HIDDEN });
    out.push({ label: 'Aortic pressure and output', value: show ? `${f0(b.sys)}/${f0(b.dia)} mmHg; cardiac output ${b.co.toFixed(1)} L/min` : HIDDEN });
    if (show) out.push({ label: 'Pressures through one beat', value: 'S1 and S2 are where the valves shut', curve: {
      title: 'Left ventricular, aortic and left atrial pressure through one heartbeat', x: 'Time (s)', y: 'mmHg', xMin: 0, xMax: b.rr, yMin: 0, yMax: 140,
      series: pressSeries(b), at: [b.t[i], b.plv[i]], marks: [{ x: b.s1, label: 'S1' }, { x: b.s2, label: 'S2' }] } });
    if (show) out.push({ label: 'Left ventricular volume', value: 'It falls in ejection and refills in three stages: rapid, slow and the atrial top-up', curve: {
      title: 'Left ventricular volume through one heartbeat', x: 'Time (s)', y: 'mL', xMin: 0, xMax: b.rr, yMin: 20, yMax: 150,
      series: [{ label: 'Volume', color: '#991b1b', points: b.t.map((t, j) => [t, b.vlv[j]] as [number, number]) }], at: [b.t[i], b.vlv[i]] } });
    if (show) out.push({ label: 'ECG for the same beat', value: 'The QRS comes just before the ventricle contracts', curve: {
      title: 'ECG lead II for the same heartbeat', x: 'Time (s)', y: 'mV', xMin: 0, xMax: b.rr, yMin: -0.5, yMax: 1.4,
      series: [{ label: 'Lead II', color: '#0f172a', points: strip.pts.map(([x, y]) => [((x - 0.2) % b.rr + b.rr) % b.rr, y] as [number, number]).sort((p, q) => p[0] - q[0]) }] } });
    out.push({ label: 'Guyton values', value: 'End-diastolic volume about 110 to 120 mL, stroke volume about 70 mL, end-systolic volume 40 to 50 mL (ejection fraction about 60%); aortic pressure about 120/80 mmHg; at faster rates diastole shortens far more than systole' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model; its ventricles swell and shrink with the computed volume, and the valve rings are drawn. Pressures and volumes come from Ossevia\'s heart model (time-varying elastance, teaching constants)' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { hr: 72, at: 0.3, ...preset }, update, redraw);
}

// ---- pressure–volume loop --------------------------------------------------------------------------------------------
function buildPvLoop(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const BH = beatHeart(base, root, redraw); const tags = valveTags(); for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const fill = clamp(Number(v.fill ?? 9), 3, 25), rs = clamp(Number(v.after ?? 1), 0.5, 2), em = clamp(Number(v.contr ?? 1), 0.4, 2);
    const b = M.beat({ fill, rs, emax: em }), ref = M.beat({});
    const tb = anim === undefined ? b.s2 : ((anim % 3) / 3) * b.rr;
    const i = M.at(b, tb); BH.show(b, i); setValveTags(tags, b, i);
    const loop = (x: M.Beat) => x.t.map((_, j) => [x.vlv[j], x.plv[j]] as [number, number]);
    const es: [number, number][] = [], ed: [number, number][] = [];
    for (let x = 10; x <= 170; x += 4) { es.push([x, Math.min(200, M.ESPVR(x, em))]); ed.push([x, Math.min(200, M.EDPVR(x))]); }
    const out: Readout[] = [];
    out.push({ label: 'Volumes', value: show ? `End-diastolic ${f0(b.edv)} mL, end-systolic ${f0(b.esv)} mL: stroke volume ${f0(b.sv)} mL (normal settings ${f0(ref.sv)}), ejection fraction ${f0(b.ef * 100)}%` : HIDDEN });
    out.push({ label: 'Stroke work (area inside the loop)', value: show ? `${(b.work * M.mmHgmL_J).toFixed(2)} J per beat (${f0(b.work)} mmHg·mL)` : HIDDEN });
    out.push({ label: 'Pressures', value: show ? `Peak ventricular ${f0(Math.max(...b.plv))} mmHg; aorta ${f0(b.sys)}/${f0(b.dia)}; end-diastolic ${f0(b.lvedp)} mmHg` : HIDDEN });
    out.push({ label: 'The four sides of the loop', value: 'Bottom: filling; right: isovolumic contraction; top: ejection; left: isovolumic relaxation. Preload moves the right side, afterload the top, contractility the slope of the upper-left line' });
    if (show) out.push({ label: 'Pressure–volume loop', value: 'Dashed: the normal loop. Upper line: end-systolic pressure–volume relation; lower: filling curve', curve: {
      title: 'Left ventricular pressure against volume over one beat', x: 'Volume (mL)', y: 'mmHg', xMin: 0, xMax: 170, yMin: 0, yMax: 180,
      series: [{ label: 'Normal', color: '#94a3b8', points: loop(ref), dashed: true }, { label: 'This heart', color: '#dc2626', points: loop(b) }, { label: 'End-systolic line', color: '#0f172a', points: es, dashed: true }, { label: 'Filling curve', color: '#2563eb', points: ed, dashed: true }],
      at: [b.vlv[i], b.plv[i]] } });
    out.push({ label: 'Guyton values', value: 'The loop\'s area is the external work of a beat; more filling (preload) widens it to the right, raised arterial pressure (afterload) lifts it and narrows it, and greater contractility steepens the end-systolic line so the ventricle empties further' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model. The loop is computed by Ossevia\'s heart model; preload is the lung vein pressure, afterload the systemic resistance and contractility the ventricle\'s peak stiffness (teaching constants)' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { fill: 9, after: 1, contr: 1, ...preset }, update, redraw);
}

// ---- Frank–Starling --------------------------------------------------------------------------------------------------
const STATE: Record<string, { name: string; emax: number; hr: number }> = {
  normal: { name: 'Normal heart', emax: 1, hr: 72 }, symp: { name: 'With sympathetic drive', emax: 1.6, hr: 72 }, fail: { name: 'Failing heart', emax: 0.45, hr: 72 },
};
const starlingCurve = (emax: number) => { const pts: [number, number][] = []; for (let f = 3; f <= 25; f += 2) { const b = M.beat({ fill: f, emax }); pts.push([b.edv, b.sv]); } return pts; };
function buildStarling(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const BH = beatHeart(base, root, redraw); const tags = valveTags(); for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const fill = clamp(Number(v.fill ?? 9), 3, 25), S = STATE[String(v.state)] ?? STATE.normal;
    const b = M.beat({ fill, emax: S.emax, hr: S.hr });
    const tb = anim === undefined ? b.qrs : ((anim % 3) / 3) * b.rr;
    const i = M.at(b, tb); BH.show(b, i); setValveTags(tags, b, i);
    const out: Readout[] = [];
    out.push({ label: 'Filling', value: show ? `End-diastolic volume ${f0(b.edv)} mL at a filling pressure of ${f0(b.lvedp)} mmHg` : HIDDEN });
    out.push({ label: 'Stroke volume', value: show ? `${f0(b.sv)} mL (ejection fraction ${f0(b.ef * 100)}%); cardiac output ${b.co.toFixed(1)} L/min` : HIDDEN, bar: show ? { share: clamp(b.sv / 110, 0, 1), color: '#dc2626' } : undefined });
    out.push({ label: 'Why more filling gives a stronger beat', value: 'Stretched muscle fibres sit nearer the best overlap of actin and myosin and bind more calcium, so they contract more forcefully: the heart pumps out whatever returns to it' });
    if (show) out.push({ label: 'Stroke volume against filling (Starling curves)', value: S.name, curve: {
      title: 'Stroke volume against end-diastolic volume, for a normal heart, with sympathetic drive and for a failing heart', x: 'End-diastolic volume (mL)', y: 'Stroke volume (mL)', xMin: 50, xMax: 160, yMin: 0, yMax: 120,
      series: [{ label: 'Sympathetic', color: '#16a34a', points: starlingCurve(1.6), dashed: S !== STATE.symp }, { label: 'Normal', color: '#0f172a', points: starlingCurve(1), dashed: S !== STATE.normal }, { label: 'Failing', color: '#dc2626', points: starlingCurve(0.45), dashed: S !== STATE.fail }], at: [b.edv, b.sv] } });
    out.push({ label: 'Guyton values', value: 'Within physiological limits the heart pumps all the blood that returns to it: the more the muscle is stretched in filling, the greater the force and the stroke volume (the Frank–Starling mechanism); sympathetic stimulation lifts the curve and heart failure lowers it' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model. Each curve is computed by Ossevia\'s heart model at filling pressures from 3 to 25 mmHg; the sympathetic and failing contractilities are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { fill: 9, state: 'normal', ...preset }, update, redraw);
}

// ---- autonomic control -----------------------------------------------------------------------------------------------
function buildAutonomic(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: false, nerves: true, opacity: 0.6 }); root.add(H.group);
  const sa = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207 })); sa.position.copy(P.sa); root.add(sa);
  const tags = { vag: nameTag('#a16207'), sym: nameTag('#15803d'), sa: nameTag('#a16207') };
  for (const t of Object.values(tags)) root.add(t.object);
  // sympathetic drive also squeezes the veins, so more blood returns (filling rises); as in exercise, the vessels of working
  // muscle widen at the same time, so systemic resistance falls (teaching gains)
  const run = (s: number, vg: number, fill = 9) => M.beat({ hr: M.hrFromTone(s, vg), emax: 1 + 0.9 * s, rs: 1 / (1 + 0.9 * s), pr: 0.16 * (1 + 0.4 * vg - 0.3 * s), fill: fill * (1 + 0.6 * s) });
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const s = clamp(Number(v.symp ?? 15) / 100, 0, 1), vg = clamp(Number(v.vagal ?? 60) / 100, 0, 1);
    const hr = M.hrFromTone(s, vg), b = run(s, vg), rest = run(0.15, 0.6);
    H.tint('vagus', lerpHex(0x78716c, 0xfacc15, vg)); H.tint('symp', lerpHex(0x78716c, 0x22c55e, s));
    const beatOn = anim !== undefined && ((anim % b.rr) / b.rr) < 0.3;
    H.tint('lv', beatOn ? ACTIVE : REST_V); H.tint('rv', beatOn ? ACTIVE : REST_V); sa.scale.setScalar(beatOn ? 1.6 : 1);
    tags.vag.set(toScene(0.02, 1.38, -0.01), `Vagus nerve (parasympathetic): ${f0(vg * 100)}%`);
    tags.sym.set(toScene(0.015, 1.22, -0.03), `Sympathetic nerves: ${f0(s * 100)}%`);
    tags.sa.set(P.sa.clone().add(V(-0.04, 0.02, 0)), 'Sinus node');
    const curve = (ss: number, vv: number) => { const pts: [number, number][] = []; for (let f = 3; f <= 21; f += 3) { const x = run(ss, vv, f); pts.push([f, x.co]); } return pts; };
    const out: Readout[] = [];
    out.push({ label: 'Heart rate', value: show ? `${f0(hr)} per minute (resting settings ${f0(M.hrFromTone(0.15, 0.6))})${vg > 0.95 && s < 0.05 ? '; with maximal vagal drive the heart may stop for a few seconds, then the ventricles escape at 20 to 40' : ''}` : HIDDEN });
    out.push({ label: 'Stroke volume and output', value: show ? `${f0(b.sv)} mL a beat; cardiac output ${b.co.toFixed(1)} L/min (resting settings ${rest.co.toFixed(1)})` : HIDDEN, bar: show ? { share: clamp(b.co / 15, 0, 1), color: '#16a34a' } : undefined });
    out.push({ label: 'Blood pressure', value: show ? `${f0(b.sys)}/${f0(b.dia)} mmHg (this view lets resistance fall as muscle vessels widen, as in exercise)` : HIDDEN });
    out.push({ label: 'How', value: 'Sympathetic nerves release noradrenaline (beta-1 receptors): faster sinus node, faster AV conduction, stronger contraction. The vagus releases acetylcholine (muscarinic receptors) mainly on the sinus and AV nodes: slower rate, slower AV conduction, little effect on ventricular force' });
    if (show) out.push({ label: 'Cardiac output against filling pressure', value: 'Dashed: resting settings', curve: {
      title: 'Cardiac output against filling pressure for these autonomic settings and at rest', x: 'Filling pressure (mmHg)', y: 'L/min', xMin: 3, xMax: 21, yMin: 0, yMax: 14,
      series: [{ label: 'Resting settings', color: '#94a3b8', points: curve(0.15, 0.6), dashed: true }, { label: 'These settings', color: '#16a34a', points: curve(s, vg) }], at: [9, b.co] } });
    out.push({ label: 'Guyton values', value: 'Strong sympathetic stimulation can raise the heart rate of a young adult from about 70 to 180 to 200 a minute and double the force of contraction, raising cardiac output two to three times; strong vagal stimulation can stop the heart for a few seconds; normal vagal tone holds the resting rate below the sinus node\'s own rate' });
    out.push({ label: 'On this view', value: 'The heart, vagus and sympathetic trunks are real Z-Anatomy models; their colour shows the drive. Rate, force and pressure come from Ossevia\'s heart model with teaching gains for each drive' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { symp: 15, vagal: 60, ...preset }, update, redraw);
}

// ---- valves and sounds -----------------------------------------------------------------------------------------------
const LESION: Record<string, { name: string; area: string; murmur: string; heard: string }> = {
  normal: { name: 'Normal valves', area: '', murmur: 'No murmur: S1 at the start of systole, S2 at its end', heard: '' },
  as: { name: 'Aortic stenosis', area: 'aortic', murmur: 'Ejection systolic murmur: rises and falls between S1 and S2 (crescendo–decrescendo)', heard: 'Loudest at the aortic area (2nd right intercostal space), spreading to the carotid arteries' },
  ar: { name: 'Aortic regurgitation', area: 'aortic', murmur: 'Early diastolic murmur: starts at S2 and fades (decrescendo)', heard: 'Loudest at the left sternal edge with the person sitting forward, breath held out' },
  ms: { name: 'Mitral stenosis', area: 'mitral', murmur: 'Mid-diastolic rumble after an opening snap, louder before S1', heard: 'Loudest at the apex with the bell, the person turned onto the left side' },
  mr: { name: 'Mitral regurgitation', area: 'mitral', murmur: 'Pansystolic murmur: even, from S1 right through to S2', heard: 'Loudest at the apex, spreading to the left axilla' },
};
const SEV: Record<string, number> = { mild: 0.35, moderate: 0.65, severe: 1 };
function lesionBeat(les: string, sev: number) {
  switch (les) {
    case 'as': return M.beat({ avNarrow: 1 + 40 * sev, fill: 9 + 3 * sev });
    case 'ar': return M.beat({ ar: sev, fill: 9 + 3 * sev });
    case 'ms': return M.beat({ mvNarrow: 1 + 14 * sev, fill: 9 + 12 * sev });
    case 'mr': return M.beat({ mr: sev, fill: 9 + 6 * sev });
    default: return M.beat({});
  }
}
function phono(b: M.Beat, les: string) {
  const pts: [number, number][] = [];
  for (let j = 0; j < b.t.length; j++) {
    const t = b.t[j]; let a = 0;
    a += 1.0 * Math.exp(-((t - b.s1) ** 2) / (2 * 0.012 ** 2)) + 0.8 * Math.exp(-((t - b.s2) ** 2) / (2 * 0.01 ** 2));
    let m = 0;
    if (les === 'as' && b.qa[j] > 0) m = 0.012 * b.qa[j] * Math.sqrt(Math.max(0, b.plv[j] - b.pao[j])) / 10;
    if (les === 'ar' && b.qa[j] < 0) m = 0.03 * -b.qa[j] / 10;
    if (les === 'mr' && b.qm[j] < 0) m = 0.06 * -b.qm[j] / 10;
    if (les === 'ms' && b.qm[j] > 0) m = 0.02 * b.qm[j] * Math.sqrt(Math.max(0, b.pla[j] - b.plv[j])) / 10 + (Math.abs(t - b.mvOpen - 0.02) < 0.012 ? 0.5 : 0);
    a += clamp(m, 0, 0.9) * (0.6 + 0.4 * Math.sin(j * 2.7) * Math.sin(j * 1.3));
    pts.push([t, (j % 2 ? 1 : -1) * a]);
  }
  return pts;
}
function buildValves(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const BH = beatHeart(base, root, redraw); const tags = { ...valveTags(), les: nameTag('#b91c1c') }; for (const t of Object.values(tags)) root.add(t.object);
  const jet = physArrow(0xdc2626, 0.004); root.add(jet.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const les = String(v.lesion) in LESION ? String(v.lesion) : 'normal', L = LESION[les], sev = SEV[String(v.sev)] ?? SEV.moderate;
    const b = lesionBeat(les, les === 'normal' ? 0 : sev), ref = M.beat({});
    const tb = anim === undefined ? clamp(Number(v.at ?? 0.3), 0, 1) * b.rr : ((anim % 3) / 3) * b.rr;
    const i = M.at(b, tb); BH.show(b, i); setValveTags(tags, b, i);
    if (L.area) { const rg = BH.rings[L.area as 'mitral' | 'aortic']; (rg.material as THREE.MeshStandardMaterial).color.setHex(0xdc2626); if (les === 'as' || les === 'ms') rg.scale.setScalar(0.5); }
    const back = les === 'ar' ? -b.qa[i] : les === 'mr' ? -b.qm[i] : 0;
    const from = les === 'ar' ? P.aortic : P.mitral, to = les === 'ar' ? P.apex : P.laTop;
    jet.set(from, from.clone().lerp(to, 0.6), show && back > 1);
    tags.les.set(V(0, 0.16, 0), L.name);
    const out: Readout[] = [];
    out.push({ label: 'Valve', value: L.name });
    out.push({ label: 'Murmur', value: show ? L.murmur : HIDDEN });
    if (L.heard) out.push({ label: 'Where to listen', value: show ? L.heard : HIDDEN });
    out.push({ label: 'Pressures and flow', value: show ? (les === 'as' ? `Peak gradient across the aortic valve ${f0(b.avGrad)} mmHg (ventricle ${f0(Math.max(...b.plv))}, aorta ${f0(b.sys)})` : les === 'ms' ? `Mean gradient across the mitral valve ${b.mvGrad.toFixed(1)} mmHg; left atrial pressure ${f0(b.laMean)} mmHg (normal ${f0(ref.laMean)}): it backs up into the lungs` : les === 'ar' ? `Aorta ${f0(b.sys)}/${f0(b.dia)} mmHg (a wide pulse pressure); ${f0(b.regurg)} mL leaks back each beat` : les === 'mr' ? `${f0(b.regurg)} mL of each ${f0(b.sv)} mL beat goes back into the atrium; forward output ${b.co.toFixed(1)} L/min (normal ${ref.co.toFixed(1)}); atrial peak ${f0(b.laMax)} mmHg` : `Aorta ${f0(b.sys)}/${f0(b.dia)} mmHg, output ${b.co.toFixed(1)} L/min`) : HIDDEN,
      tone: show && les !== 'normal' ? (sev >= 0.9 ? 'bad' : 'warn') : undefined });
    if (show) out.push({ label: 'Pressures through one beat', value: L.name, curve: {
      title: `Left ventricular, aortic and left atrial pressure: ${L.name}`, x: 'Time (s)', y: 'mmHg', xMin: 0, xMax: b.rr, yMin: 0, yMax: Math.max(140, Math.max(...b.plv) + 10),
      series: pressSeries(b), at: [b.t[i], b.plv[i]], marks: [{ x: b.s1, label: 'S1' }, { x: b.s2, label: 'S2' }] } });
    if (show) out.push({ label: 'Heart sounds (phonocardiogram)', value: 'S1, S2 and any murmur, computed from the flow through the valve', curve: {
      title: `Heart sounds and murmur: ${L.name}`, x: 'Time (s)', y: 'Loudness', xMin: 0, xMax: b.rr, yMin: -1.2, yMax: 1.2,
      series: [{ label: 'Sound', color: '#0f172a', points: phono(b, les) }], marks: [{ x: b.s1, label: 'S1' }, { x: b.s2, label: 'S2' }] } });
    out.push({ label: 'Guyton values', value: 'The first sound is the AV valves closing, the second the semilunar valves; aortic stenosis gives a loud ejection murmur, aortic regurgitation a soft high-pitched diastolic blowing murmur, mitral regurgitation a systolic murmur and mitral stenosis a weak low rumble in diastole; the ventricle hypertrophies against stenosis and dilates with regurgitation' });
    out.push({ label: 'On this view', value: 'The heart is the real Z-Anatomy model; valve rings and the leak are drawn. Pressures and sounds come from Ossevia\'s heart model; the severities, the raised lung pressure that each lesion brings and the sound shape are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { lesion: 'normal', sev: 'moderate', at: 0.3, ...preset }, update, redraw);
}

// ---- coronary blood flow ---------------------------------------------------------------------------------------------
const DEMAND: Record<string, { name: string; d: number; hr: number }> = {
  rest: { name: 'At rest', d: 1, hr: 72 }, mod: { name: 'Brisk walking', d: 2.5, hr: 120 }, hard: { name: 'Hard exercise', d: 4, hr: 160 },
};
function buildCoronary(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const H = heart(base, () => redraw.now(), { coronary: true, opacity: 0.85 }); root.add(H.group);
  const sten = ring(0xfacc15, 0.013); sten.position.copy(toScene(0.046, 1.312, 0.078)); sten.lookAt(sten.position.clone().add(V(0, 1, 0))); root.add(sten);
  const tags = { lad: nameTag('#b91c1c'), rca: nameTag('#b91c1c'), wall: nameTag('#1d4ed8'), sten: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const D = DEMAND[String(v.demand)] ?? DEMAND.rest, s = clamp(Number(v.sten ?? 0), 0, 95) / 100;
    const b = M.beat({ hr: D.hr, emax: D.d > 1 ? 1.4 : 1 }), c = M.coronary(b, D.d, s);
    const tb = anim === undefined ? 0.6 * b.rr : ((anim % 3) / 3) * b.rr, i = M.at(b, tb);
    const share = c.leftNow / Math.max(1, c.leftNeed);
    H.tint('lad', lerpHex(0x3b82f6, 0xef4444, share)); H.tint('lca', 0xef4444); H.tint('cx', 0xef4444); H.tint('rca', 0xef4444);
    H.tint('lv', c.ischaemic && show ? 0x93c5fd : lerpHex(REST_V, ACTIVE, b.act[i] * 0.6)); H.tint('rv', lerpHex(REST_V, ACTIVE, b.act[i] * 0.6));
    sten.visible = s > 0.05; sten.scale.setScalar(1 - 0.4 * s);
    tags.lad.set(P.ladMid.clone().add(V(0.05, 0, 0.02)), 'Anterior interventricular artery (LAD)'); tags.rca.set(toScene(-0.005, 1.27, 0.06), 'Right coronary artery');
    tags.wall.set(P.lvAnt.clone().add(V(0.05, -0.04, 0)), show && c.ischaemic ? 'Front of the left ventricle: not enough blood (ischaemia)' : '');
    tags.sten.set(sten.position.clone().add(V(0.01, 0.01, 0)), s > 0.05 ? `Narrowing ${f0(s * 100)}%` : '');
    const out: Readout[] = [];
    out.push({ label: 'Demand', value: `${D.name}: the heart muscle needs ${D.d === 1 ? 'its resting' : `${D.d} times its resting`} flow; heart rate ${D.hr}` });
    out.push({ label: 'Left coronary flow', value: show ? `${f0(c.leftNow)} mL/min of ${f0(c.leftNeed)} needed (most it can carry now: ${f0(c.leftMax)})` : HIDDEN, tone: show ? (c.ischaemic ? 'bad' : 'ok') : undefined, bar: show ? { share: clamp(share, 0, 1), color: c.ischaemic ? '#dc2626' : '#16a34a' } : undefined });
    out.push({ label: 'Result', value: show ? (c.ischaemic ? (D.d === 1 ? 'Ischaemia at rest: unstable angina or infarction territory' : 'Ischaemia on effort: angina, which settles with rest') : 'Supply meets demand: the arterioles dilate as much as needed') : HIDDEN });
    out.push({ label: 'Total coronary flow at rest', value: `${f0(M.coronary(M.beat({}), 1, 0).restTotal)} mL/min, about 4 to 5% of the cardiac output` });
    if (show) out.push({ label: 'Flow through one beat', value: 'Left coronary flow falls in systole, when the contracting muscle squeezes its vessels, and peaks in diastole; right coronary flow varies less', curve: {
      title: 'Left and right coronary artery flow through one heartbeat', x: 'Time (s)', y: 'mL/min', xMin: 0, xMax: b.rr, yMin: 0, yMax: Math.max(300, ...c.lca.map((p) => p[1])) * 1.05,
      series: [{ label: 'Left coronary', color: '#dc2626', points: c.lca }, { label: 'Right coronary', color: '#2563eb', points: c.rca }], at: [b.t[i], c.lca[i][1]], marks: [{ x: b.s1, label: 'S1' }, { x: b.s2, label: 'S2' }] } });
    out.push({ label: 'Guyton values', value: 'Resting coronary flow is about 225 mL/min (about 4 to 5% of the cardiac output) and can rise three to four times in exercise; left ventricular flow falls in systole because the muscle compresses its vessels and is greatest in diastole; flow follows the muscle\'s need for oxygen (adenosine and other local factors)' });
    out.push({ label: 'On this view', value: 'The heart and coronary arteries are real Z-Anatomy models; the narrowing is drawn. Flows come from Ossevia\'s model (aortic pressure minus the squeeze of the muscle); the vessel resistances, the fourfold dilator reserve and the stenosis rule are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { demand: 'rest', sten: 0, ...preset }, update, redraw);
}
