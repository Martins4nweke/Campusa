// Blood pressure and ECG electrodes (stage 103b), on the real right arm, the chest wall and the limbs from the atlas (Z-Anatomy).
//   mode 'bp'   the cuff on the upper arm (small adult, adult, large adult, thigh) over the real arm: the arm's circumference is measured on the atlas
//               skin and compared with what each cuff fits; the stethoscope over the brachial artery; a pressure slider (and a deflating Play) shows the
//               artery closed above the systolic pressure, open and tapping between, and open below the diastolic, with the Korotkoff sound phases.
//   mode 'ecg'  the electrodes: V1 to V6 on the real ribs and costal cartilages (the 4th and 5th spaces found from the rib meshes, the midclavicular
//               line from the clavicle, the axillary lines from the width of the chest), and the limb electrodes with the Einthoven triangle (leads
//               I, II, III). The left limbs are the mirror of the right ones.
// The cuff sizes and the bladder rules, the Korotkoff phases and the lead territories are teaching conventions, said on screen. The atlas is one body.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

type Mesh = THREE.Mesh;
type Landmark = { name: string; at: [number, number, number]; side?: string };
type RegionId = 'upper-limb' | 'lower-limb' | 'thorax' | 'abdomen' | 'pelvis';
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const COL = { bone: 0xe5e0d2, skin: 0xf1c9a5, artery: 0xdc2626, cuff: 0x2563eb, cuffBad: 0xea580c, steth: 0x475569, resp: 0x16a34a, heart: 0xb4534a, ra: 0xdc2626, la: 0xeab308, ll: 0x16a34a, rl: 0x111827, v: 0x2563eb, vHi: 0xf59e0b, line: 0x7c3aed };

/** adult cuffs: the arm circumference each fits (cm) and the bladder width and length (m) */
export const CUFFS: Record<string, { label: string; lo: number; hi: number; w: number; l: number }> = {
  small: { label: 'Small adult', lo: 22, hi: 26, w: 0.12, l: 0.22 },
  adult: { label: 'Adult', lo: 27, hi: 34, w: 0.16, l: 0.30 },
  large: { label: 'Large adult', lo: 35, hi: 44, w: 0.16, l: 0.36 },
  thigh: { label: 'Adult thigh', lo: 45, hi: 52, w: 0.16, l: 0.42 },
};
export const CUFF_IDS = Object.keys(CUFFS);
export const LEAD_IDS = ['all', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6'];

export async function buildBpEcg(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'bp');
  const root = new THREE.Group();
  const view = new THREE.Group();
  const inner = new THREE.Group();
  root.add(view);
  view.add(inner);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  const names = Array.from({ length: 6 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (p: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(root.worldToLocal(inner.localToWorld(p.clone())), t, true); };
  const hideNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  const mat = (c: number, o = 1, lit = true) => (lit
    ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide }));

  // ------------------------------------------------------------------------------------------------ loading
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const dir = (_r: RegionId) => base;
  const load = async (region: RegionId, file: string, re?: RegExp): Promise<Mesh[]> => {
    try {
      const g = await loader.loadAsync(`${dir(region)}/${region}/${file}.glb`);
      g.scene.updateMatrixWorld(true);
      const list: Mesh[] = [];
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (re && !re.test(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        list.push(m);
      });
      return list;
    } catch { return []; }
  };
  const loadLm = async (region: RegionId): Promise<Landmark[]> => { try { const r = await fetch(`${dir(region)}/${region}/index.json`); return ((await r.json()).landmarks || []) as Landmark[]; } catch { return []; } };
  const pts = (ms: Mesh[]) => ms.flatMap((m) => { const a = m.geometry.getAttribute('position'); const r: THREE.Vector3[] = []; for (let i = 0; i < a.count; i++) r.push(V(a.getX(i), a.getY(i), a.getZ(i))); return r; });
  const pick = (lms: Landmark[], n: string) => { const l = lms.filter((x) => x.name === n); if (!l.length) return undefined; const r = l.find((x) => x.side === 'r') ?? l.reduce((a, b) => (a.at[0] < b.at[0] ? a : b)); return V(...r.at); };
  const centroid = (ps: THREE.Vector3[]) => ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
  /** the long axis of a set of points (power iteration on the covariance), turned to point along `up` */
  const axisOf = (ps: THREE.Vector3[], up = V(0, 1, 0)) => {
    const c = centroid(ps);
    let a = V(0.3, 1, 0.2).normalize();
    for (let k = 0; k < 40; k++) { const n = V(); for (const p of ps) { const d = p.clone().sub(c); n.addScaledVector(d, d.dot(a)); } if (n.lengthSq() < 1e-14) break; a = n.normalize(); }
    if (a.dot(up) < 0) a.negate();
    return { c, a };
  };
  /** the centre of the cross-section of a set of points `d` metres in from its low or high end along an axis */
  const endPoint = (ps: THREE.Vector3[], c: THREE.Vector3, a: THREE.Vector3, which: 'lo' | 'hi', d: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of ps) { const s = p.clone().sub(c).dot(a); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    const tgt = which === 'lo' ? lo + d : hi - d;
    const sel = ps.filter((p) => Math.abs(p.clone().sub(c).dot(a) - tgt) < 0.006);
    return sel.length ? centroid(sel) : c.clone().addScaledVector(a, tgt);
  };
  const nearestTo = (ps: THREE.Vector3[], q: THREE.Vector3) => ps.reduce((best, p) => (p.distanceTo(q) < best.distanceTo(q) ? p : best), ps[0] ?? q);

  const arrow = (color: number) => {
    const g = new THREE.Group();
    const m = mat(color, 0.95, false);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), m);
    const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14), m);
    shaft.renderOrder = head.renderOrder = 12;
    g.add(shaft, head);
    g.visible = false;
    return {
      object: g,
      set(from: THREE.Vector3, d: THREE.Vector3, len: number, r = 0.0035) {
        g.visible = len > 1e-4;
        if (!g.visible) return;
        const hl = Math.min(r * 6, len * 0.55), sl = Math.max(1e-4, len - hl);
        shaft.scale.set(r, sl, r); shaft.position.set(0, sl / 2, 0);
        head.scale.set(r * 2.6, hl, r * 2.6); head.position.set(0, sl + hl / 2, 0);
        g.position.copy(from);
        g.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
      },
    };
  };
  const dot = (color: number, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat(color, 0.95, false)); m.scale.setScalar(r); m.renderOrder = 11; m.visible = false; return m; };


  let update: () => void = () => {};
  let move: (t: number | undefined) => void = () => {};
  const outward = (skinP: THREE.Vector3[], site: THREE.Vector3, axis: THREE.Vector3) => { const ns = nearestTo(skinP, site); const o = ns.clone().sub(site); o.addScaledVector(axis, -o.dot(axis)); return o.length() < 1e-5 ? V(0, 0, 1) : o.normalize(); };
  const surface = (skinP: THREE.Vector3[], x: number, y: number, pickZ: 'max' | 'mid', r = 0.012) => {
    const near = skinP.filter((p) => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r);
    if (!near.length) return V(x, y, 0.1);
    if (pickZ === 'max') return near.reduce((b, p) => (p.z > b.z ? p : b));
    const zs = near.map((p) => p.z), zm = (Math.min(...zs) + Math.max(...zs)) / 2;
    return near.reduce((b, p) => (Math.abs(p.z - zm) < Math.abs(b.z - zm) ? p : b));
  };

  // ================================================================================================ blood pressure
  if (mode === 'bp') {
    const [skin, bone, art, lm] = await Promise.all([load('upper-limb', 'skin'), load('upper-limb', 'bone'), load('upper-limb', 'artery', /^Brachial artery/), loadLm('upper-limb')]);
    for (const m of [...skin, ...bone, ...art]) { m.visible = false; inner.add(m); }
    const skinP = pts(skin), ap = pts(art);
    const A = ap.length ? axisOf(ap) : { c: V(-0.2, 1.2, 0), a: V(0, 1, 0) };
    const axis = A.a;
    const elbow = (() => { const m = pick(lm, 'Medial epicondyle of humerus'), l = pick(lm, 'Lateral epicondyle of humerus'); return m && l ? m.clone().add(l).multiplyScalar(0.5) : V(-0.215, 1.11, -0.04); })();
    const lowEnd = ap.length ? endPoint(ap, A.c, A.a, 'lo', 0.004) : elbow;
    const yOf = (p: THREE.Vector3) => p.clone().sub(elbow).dot(axis);
    const top = skinP.filter((p) => Math.abs(p.x - elbow.x) < 0.12 && p.y > elbow.y).reduce((m, p) => Math.max(m, p.y), elbow.y);
    // the arm's circumference at the middle of the upper arm: from the skin points in a thin slab round the arm axis
    const armC = (h: number) => {
      const c = elbow.clone().addScaledVector(axis, h);
      const slab = skinP.filter((p) => Math.abs(p.clone().sub(c).dot(axis)) < 0.008 && Math.hypot(p.x - c.x, p.z - c.z) < 0.09);
      if (!slab.length) return { c, r: 0.045 };
      const cen = centroid(slab); const r = slab.reduce((s, p) => s + Math.hypot(p.x - cen.x, p.z - cen.z), 0) / slab.length;
      return { c: cen.setY(c.y), r };
    };
    const mid = armC((top - elbow.y) * 0.5);
    const circ = 2 * Math.PI * mid.r * 100; // cm
    const steth = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 24), mat(COL.steth, 1, false)); steth.renderOrder = 12; steth.visible = false; inner.add(steth);
    const cuffG = new THREE.Group(); inner.add(cuffG);
    const lumen = new THREE.Group(); inner.add(lumen);
    const outDir = outward(skinP, lowEnd, axis);
    let lumenPath: THREE.Vector3[] = [];
    const cuffTop = (id: string) => 0.03 + CUFFS[id].w; // metres above the elbow line
    const state = (P: number, sys: number, dia: number) => (P >= sys ? 'closed' : P > dia ? 'tapping' : 'open');
    const phase = (P: number, sys: number, dia: number) => { if (P >= sys || P <= dia) return P <= dia ? 5 : 0; const f = (sys - P) / Math.max(1, sys - dia); return f < 0.12 ? 1 : f < 0.45 ? 2 : f < 0.8 ? 3 : 4; };
    let curT: number | undefined;
    const pressureNow = () => {
      if (curT === undefined || curT <= 0) return num('pressure', 100);
      // Play: the cuff deflates from 25 mmHg above the systolic to 10 below the diastolic at 20 mmHg a second (faster than in practice), then starts again
      const sys = Math.max(num('systolic', 120), num('diastolic', 80) + 10), dia = num('diastolic', 80);
      const top = sys + 25, bot = dia - 10, T = (top - bot) / 20 + 1;
      return top - 20 * Math.min(curT % T, (top - bot) / 20);
    };
    const draw = () => {
      for (const m of [...skin, ...bone, ...art]) m.visible = false;
      cuffG.children.slice().forEach((c) => { cuffG.remove(c); const m = c as Mesh; m.geometry?.dispose(); });
      lumen.children.slice().forEach((c) => { lumen.remove(c); const m = c as Mesh; m.geometry?.dispose(); });
      hideNames();
      for (const m of skin) { m.visible = true; m.material = mat(COL.skin, 0.14); m.renderOrder = 1; }
      for (const m of bone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      for (const m of art) { m.visible = true; m.material = mat(COL.artery, 0.9); m.renderOrder = 3; }
      const id = CUFFS[str('cuff', 'adult')] ? str('cuff', 'adult') : 'adult';
      const cf = CUFFS[id];
      const sys = Math.max(num('systolic', 120), num('diastolic', 80) + 10), dia = num('diastolic', 80);
      const P = pressureNow();
      // the cuff: a band round the arm, its lower edge 3 cm above the elbow line, as wide as the bladder, as long as the bladder round the arm
      const cy = 0.03 + cf.w / 2, centre = elbow.clone().addScaledVector(axis, cy);
      const cc = armC(cy);
      const R = cc.r + 0.007;
      const wrap = Math.min(2 * Math.PI - 0.001, cf.l / (cc.r + 0.004));
      const toOut = Math.atan2(outDir.x, outDir.z);
      const ratioL = (cf.l * 100) / circ, ratioW = (cf.w * 100) / circ;
      const fits = ratioL >= 0.8 && ratioL <= 1.05 && ratioW >= 0.4 && ratioW <= 0.55;
      const small = ratioL < 0.8 || ratioW < 0.4;
      const geo = new THREE.CylinderGeometry(R, R, cf.w, 64, 1, true, toOut - wrap / 2, wrap);
      const cuff = new THREE.Mesh(geo, mat(fits ? COL.cuff : COL.cuffBad, P > 20 ? 0.78 : 0.5, false)); cuff.renderOrder = 5;
      cuff.position.set(cc.c.x, centre.y, cc.c.z); cuff.quaternion.setFromUnitVectors(V(0, 1, 0), axis);
      cuffG.add(cuff);
      // the stethoscope over the brachial artery in the crook of the elbow, just below the cuff
      const sp = lowEnd.clone().addScaledVector(outDir, 0.006);
      steth.visible = true; steth.position.copy(sp); steth.quaternion.setFromUnitVectors(V(0, 1, 0), outDir);
      // the lumen under the cuff: the drawn blood column between the cuff and the stethoscope
      const s0 = 0.03, n = 8; lumenPath = [];
      for (let i = 0; i <= n; i++) { const h = s0 * (1 - i / n) + 0.004 * (i / n); const sl = ap.filter((p) => Math.abs(yOf(p) - h) < 0.004); lumenPath.push(sl.length ? centroid(sl) : elbow.clone().addScaledVector(axis, h)); }
      const st = state(P, sys, dia);
      const rad = st === 'closed' ? 0.0008 : st === 'tapping' ? 0.0022 : 0.0033;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lumenPath), 24, rad, 8, false), mat(st === 'closed' ? 0x6b7280 : 0xff3b30, 1, false)); tube.renderOrder = 9; lumen.add(tube);
      name(sp.clone().addScaledVector(outDir, 0.03), 'Stethoscope over the brachial artery');
      name(cuff.position.clone().addScaledVector(outDir, R + 0.04), `${cf.label} cuff`);
      const ph = phase(P, sys, dia);
      const arteryText = st === 'closed' ? 'Closed: the cuff pressure is above the systolic pressure, so no blood passes and no sound is heard' : st === 'tapping' ? 'Opening with each beat: blood spurts past the cuff while the pressure is between the systolic and the diastolic' : 'Open: the cuff pressure is below the diastolic pressure, so blood flows steadily and the sounds stop';
      const soundText = ph === 0 ? (P >= sys ? 'None (above the systolic pressure)' : 'None') : ph === 5 ? 'Silence: phase V, the diastolic pressure in adults' : ['', 'Phase I: the first clear tapping, the systolic pressure', 'Phase II: swishing murmurs', 'Phase III: crisper, louder tapping', 'Phase IV: muffled and softer'][ph];
      const r: Readout[] = [];
      r.push({ label: 'Cuff pressure now', value: `${Math.round(P)} mmHg (systolic ${sys}, diastolic ${dia} in this drawing)` });
      r.push({ label: 'Artery', value: arteryText });
      r.push({ label: 'Sound in the stethoscope', value: soundText });
      r.push({ label: 'This arm', value: `The atlas arm is about ${circ.toFixed(0)} cm round at the middle of the upper arm (measured on the skin surface), which fits ${circ < 22 ? 'a cuff smaller than the small adult cuff' : circ <= 26.99 ? 'the small adult cuff' : circ <= 34.99 ? 'the adult cuff' : circ <= 44.99 ? 'the large adult cuff' : 'the thigh cuff'}` });
      r.push({ label: `${cf.label} cuff`, value: fits ? 'Fits: the bladder is about 80% or more of the way round the arm and about 40% of its length wide' : small ? 'Too small for this arm: it reads falsely high' : 'Too large for this arm: it reads falsely low', tone: fits ? 'ok' : 'bad' });
      r.push({ label: 'How to do it', value: 'The person sits, rested, back supported, feet flat, arm bare and supported at heart level. The cuff lower edge is about 3 cm above the crook of the elbow, centred on the brachial artery. Inflate about 30 mmHg above where the pulse disappears, then deflate about 2 to 3 mmHg a second (the Play animation is faster than this)' });
      r.push({ label: 'Common errors', value: 'A cuff that is too small reads high, too large reads low; an arm below heart level reads high; talking, a full bladder, crossed legs, a cuff over clothing and deflating too fast all change the reading. The first time, the pressure is taken in both arms' });
      r.push({ label: 'Not shown', value: 'The sounds themselves, the vein, the thickness of the skin and fat; the stethoscope is a plain disc and the blood column is a drawing' });
      out = r;
      const k = st === 'closed' ? 0.5 : 1; void k;
      // the view: the front of the upper arm, the elbow crease low in the frame
      const fc = elbow.clone().addScaledVector(axis, 0.1);
      inner.position.copy(fc).negate();
      view.scale.setScalar(1.9);
      view.quaternion.setFromEuler(new THREE.Euler(0, -0.35, 0));
      void steth;
    };
    update = draw;
    move = (t) => { if (t === curT) return; curT = t; draw(); };
  }

  // ================================================================================================ ECG electrodes
  else {
    const R5: RegionId[] = ['thorax', 'abdomen', 'pelvis', 'upper-limb', 'lower-limb'];
    const parts = await Promise.all(R5.map(async (r) => [r, await load(r, 'skin'), r === 'thorax' ? await load(r, 'bone') : [], r === 'thorax' ? await load(r, 'organ', /^(Left|Right) (atrium|ventricle)/) : [], await loadLm(r)] as const));
    const D: Record<string, { skin: Mesh[]; bone: Mesh[]; organ: Mesh[]; lm: Landmark[]; skinP: THREE.Vector3[] }> = {};
    const allM: Mesh[] = [];
    for (const [r, skin, bone, organ, lm] of parts) { D[r] = { skin, bone, organ, lm, skinP: pts(skin) }; allM.push(...skin, ...bone, ...organ); }
    for (const m of allM) { m.visible = false; inner.add(m); }
    // the left limbs are the mirror of the right ones
    const mirror: Mesh[] = [];
    for (const r of ['upper-limb', 'lower-limb'] as const) for (const m of D[r].skin) { const g = m.geometry.clone(); g.scale(-1, 1, 1); const mm = new THREE.Mesh(g); mm.visible = false; mirror.push(mm); inner.add(mm); }
    const T = D['thorax'];
    const bones = T.bone;
    const find = (re: RegExp) => bones.filter((m) => re.test(m.name));
    // the centre height of a rib or a cartilage at one side-to-side position (the front-most part)
    const yAt = (ms: Mesh[], x: number, w = 0.014) => { const ps = pts(ms).filter((p) => Math.abs(p.x - x) < w); if (!ps.length) return NaN; const zmax = Math.max(...ps.map((p) => p.z)); const f = ps.filter((p) => p.z > zmax - 0.025); return f.reduce((s, p) => s + p.y, 0) / f.length; };
    const ordinal = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
    const cart = (n: number, side: 'left' | 'right') => find(new RegExp(`^Costal cartilage of ${ordinal[n]} rib \\(${side}\\)`));
    const rib = (n: number, side: 'left' | 'right') => find(new RegExp(`^${ordinal[n][0].toUpperCase() + ordinal[n].slice(1)} rib \\(${side}\\)`));
    const bordX = (() => { const ps = pts(cart(4, 'left')); return ps.length ? Math.min(...ps.map((p) => p.x)) : 0.02; })();
    const clav = (() => { const a = pick(T.lm, 'Sternal end'), b = pick(T.lm, 'Acromial end'); return a && b ? Math.abs((a.x + b.x) / 2) : 0.085; })(); // mid-clavicular x
    const skinT = T.skinP;
    const ics = (n: number, x: number, side: 'left' | 'right') => { // the n-th space: between rib n and rib n+1 at x (cartilage near the sternum, rib further out)
      const near = Math.abs(x) < 0.05;
      const a = yAt(near ? cart(n, side) : rib(n, side), x), b = yAt(near ? cart(n + 1, side) : rib(n + 1, side), x);
      return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : (side === 'left' ? 1.25 : 1.25);
    };
    const y4 = ics(4, bordX + 0.012, 'left'), y4r = ics(4, -(bordX + 0.012), 'right'), y5 = ics(5, clav, 'left');
    const sp4 = (y4 - ics(5, bordX + 0.012, 'left')); // one space up or down near the sternum, for the misplacement
    const chestW = (() => { const ps = pts(bones).filter((p) => Math.abs(p.y - y5) < 0.02 && p.x > 0); return (ps.length ? Math.max(...ps.map((p) => p.x)) : 0.14) + 0.012; })();
    const posV = (hi: boolean) => {
      const up = hi ? Math.abs(sp4) : 0;
      const v1 = surface(skinT, -(bordX + 0.012), y4r + up, 'max'), v2 = surface(skinT, bordX + 0.012, y4 + up, 'max');
      const v4 = surface(skinT, clav, y5, 'max');
      const v6 = surface(skinT, chestW - 0.004, y5, 'mid', 0.016);
      const v3 = nearestTo(skinT, v2.clone().lerp(v4, 0.5));
      const v5 = nearestTo(skinT, v4.clone().lerp(v6, 0.5));
      return [v1, v2, v3, v4, v5, v6];
    };
    const torsoC = (() => { const ps = skinT.filter((p) => Math.abs(p.y - y5) < 0.02); const c = centroid(ps); return c; })();
    // limb electrodes: the front of each wrist and ankle
    const wristR = (() => { const a = pick(D['upper-limb'].lm, 'Radial styloid process'), b = pick(D['upper-limb'].lm, 'Ulnar styloid process'); return a && b ? a.clone().add(b).multiplyScalar(0.5) : V(-0.265, 0.86, 0.015); })();
    const ankleR = (() => { const a = pick(D['lower-limb'].lm, 'Medial malleolus'), b = pick(D['lower-limb'].lm, 'Lateral malleolus'); return a && b ? a.clone().add(b).multiplyScalar(0.5) : V(-0.075, 0.09, -0.04); })();
    const front = (ps: THREE.Vector3[], p: THREE.Vector3) => surface(ps, p.x, p.y, 'max', 0.02);
    const RA = front(D['upper-limb'].skinP, wristR), RL = front(D['lower-limb'].skinP, ankleR);
    const LA = RA.clone().setX(-RA.x), LL = RL.clone().setX(-RL.x);
    const discs = Array.from({ length: 6 }, () => new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.3, 24), mat(COL.v, 1, false)));
    for (const d of discs) { d.renderOrder = 12; d.visible = false; inner.add(d); }
    const lines = new THREE.Group(); inner.add(lines);
    const arr = arrow(COL.line); inner.add(arr.object);
    const LEADNOTE: Record<string, string> = {
      v1: 'V1: right of the sternum, 4th intercostal space. Looks at the right ventricle and the septum',
      v2: 'V2: left of the sternum, 4th intercostal space. Looks at the septum and the front of the heart',
      v3: 'V3: halfway between V2 and V4. Looks at the front wall of the left ventricle',
      v4: 'V4: 5th intercostal space on the midclavicular line. Looks at the front wall and the apex',
      v5: 'V5: the same level as V4, on the anterior axillary line. Looks at the side wall of the left ventricle',
      v6: 'V6: the same level as V4, on the midaxillary line. Looks at the side wall of the left ventricle',
    };
    let playIdx = -1;
    update = () => {
      hideNames();
      for (const m of [...allM, ...mirror]) m.visible = false;
      for (const d of discs) d.visible = false;
      lines.children.slice().forEach((c) => { lines.remove(c); const m = c as Mesh; m.geometry?.dispose(); });
      arr.object.visible = false;
      const set = str('set', 'chest');
      const lead0 = str('lead', 'all');
      const lead = lead0 === 'all' && playIdx >= 0 ? (set === 'chest' ? `v${playIdx % 6 + 1}` : ['i', 'ii', 'iii'][playIdx % 3]) : lead0;
      const r: Readout[] = [];
      if (bool('skin', true)) for (const m of (set === 'chest' ? T.skin : [...T.skin, ...D['abdomen'].skin, ...D['pelvis'].skin, ...D['upper-limb'].skin, ...D['lower-limb'].skin, ...mirror])) { m.visible = true; m.material = mat(COL.skin, set === 'chest' ? 0.12 : 0.1); m.renderOrder = 1; }
      if (set === 'chest') {
        for (const m of bones) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
        for (const m of T.organ) { m.visible = true; m.material = mat(COL.heart, 0.55); m.renderOrder = 3; }
        const hi = bool('high', false);
        const P6 = posV(hi);
        P6.forEach((p, i) => {
          const o = p.clone().sub(torsoC).setY(0).normalize();
          const d = discs[i]; d.visible = true; d.scale.set(0.009, 0.009, 0.009); d.position.copy(p).addScaledVector(o, 0.004); d.quaternion.setFromUnitVectors(V(0, 1, 0), o);
          d.material = mat(lead === 'all' || lead === `v${i + 1}` ? ((hi && i < 2) ? COL.vHi : COL.v) : 0x94a3b8, 1, false);
          name(p.clone().addScaledVector(o, 0.03), `V${i + 1}`);
        });
        const sel = LEADNOTE[lead];
        r.push({ label: lead === 'all' ? 'Chest leads' : `Lead ${lead.toUpperCase()}`, value: sel ?? 'V1 to V6 run across the left chest from the right sternal border to the midaxillary line; V1 and V2 sit either side of the sternum, V4 to V6 lie along one horizontal level' });
        r.push({ label: 'Finding the places', value: 'Find the sternal angle (the ridge where the manubrium meets the body), which lies at the 2nd rib; count down the spaces from it. V1 and V2 are in the 4th space at the sternal borders, V4 in the 5th space at the midclavicular line, V3 halfway between V2 and V4, V5 and V6 level with V4 on the anterior and mid axillary lines' });
        if (hi) r.push({ label: 'Misplaced', value: 'V1 and V2 one space too high (the 3rd space): a common slip. The shapes of the complexes in those leads change and can mimic a disease or hide a real change, so a repeat tracing with correct places is needed before it is read', tone: 'bad' });
        r.push({ label: 'Also', value: 'On people with large breasts the leads V3 to V6 go under the breast, not on it. Shave or clip hair, clean the skin, and place the electrodes on the skin, not on a rib. A tracing is taken with the person lying still and relaxed' });
        r.push({ label: 'Not shown', value: 'The heart is drawn as an outline from the atlas and sits in one body; the places are worked out from the atlas ribs, so they are approximate and vary between people' });
        // the view
        const cen = P6[3].clone().lerp(P6[1], 0.5);
        inner.position.copy(cen).negate();
        view.scale.setScalar(str("view", "front") === "side" ? 2.0 : 1.9);
        view.quaternion.setFromEuler(new THREE.Euler(0, str('view', 'front') === 'side' ? 1.1 : 0.4, 0));
      } else {
        const pos: Record<string, THREE.Vector3> = { RA, LA, LL, RL };
        const colr: Record<string, number> = { RA: COL.ra, LA: COL.la, LL: COL.ll, RL: COL.rl };
        const order = ['RA', 'LA', 'LL', 'RL'];
        order.forEach((k, i) => { const d = discs[i]; d.visible = true; d.scale.set(0.014, 0.014, 0.014); d.position.copy(pos[k]).add(V(0, 0, 0.004)); d.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0, 1)); d.material = mat(colr[k], 1, false); name(pos[k].clone().add(V(k === 'RA' || k === 'RL' ? -0.05 : 0.05, 0, 0)), k === 'RA' ? 'RA right arm' : k === 'LA' ? 'LA left arm' : k === 'LL' ? 'LL left leg' : 'RL right leg (reference)'); });
        const tri = (a: THREE.Vector3, b: THREE.Vector3, color: number, w = 0.0016) => { const c = new THREE.CatmullRomCurve3([a.clone().add(V(0, 0, 0.012)), b.clone().add(V(0, 0, 0.012))]); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 2, w, 6, false), mat(color, 0.9, false)); m.renderOrder = 10; lines.add(m); };
        const L: Record<string, [string, string, string]> = { i: ['RA', 'LA', 'Lead I: from the right arm to the left arm (the left arm is the positive electrode)'], ii: ['RA', 'LL', 'Lead II: from the right arm to the left leg (the left leg is positive)'], iii: ['LA', 'LL', 'Lead III: from the left arm to the left leg (the left leg is positive)'] };
        const show = lead === 'i' || lead === 'ii' || lead === 'iii' ? [lead] : ['i', 'ii', 'iii'];
        for (const k of show) tri(pos[L[k][0]], pos[L[k][1]], COL.line, show.length === 1 ? 0.0034 : 0.0016);
        if (show.length === 1) { const [a, b] = L[show[0]]; const A2 = pos[a], B2 = pos[b]; const d = B2.clone().sub(A2); arr.set(A2.clone().lerp(B2, 0.4).add(V(0, 0, 0.02)), d, 0.2, 0.008); }
        r.push({ label: show.length === 1 ? `Lead ${show[0].toUpperCase()}` : 'Limb leads', value: show.length === 1 ? L[show[0]][2] : 'Leads I, II and III make the Einthoven triangle between the right arm, the left arm and the left leg; the right leg is the reference (ground)' });
        r.push({ label: 'Territories', value: 'Lead I looks at the side wall of the left ventricle; leads II and III (with aVF) look at the lower, inferior wall. The electrodes sit on the limbs, the left limbs here are a mirror of the right ones' });
        r.push({ label: 'Colours', value: 'The colour coding differs between systems (the American and the international), so the labels RA, LA, LL and RL are what to go by; the colours drawn here follow the international code' });
        r.push({ label: 'Also', value: 'Place the limb electrodes on the fleshy parts of the wrists and ankles, not over bone; a swapped pair of arm electrodes turns lead I upside down, so the tracing is checked before it is read' });
        r.push({ label: 'Not shown', value: 'The aVR, aVL and aVF leads and the tracing itself; the triangle is drawn on the body surface and the electrode places are worked out from the atlas, so they are approximate' });
        const cen = V(0, 0.75, 0.05);
        inner.position.copy(cen).negate();
        view.scale.setScalar(0.88);
        view.quaternion.identity();
      }
      out = r;
    };
    move = (t) => { const k = t === undefined || t <= 0 ? -1 : Math.floor(t / 1.2); if (k !== playIdx) { playIdx = k; update(); } };
  }

  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; update(); },
    animate(t) { move(t > 0 ? t : undefined); },
    readouts: () => out,
  };
}
