// Screening and return-to-sport tools (stage 104b), on the real atlas (Z-Anatomy: bones, skin surface; the brainstem and cerebellum).
//   mode 'hop'        the single, triple, crossover and 6 m timed hop tests on the real right leg: the floor, the distances (or times) of the tested
//                     and the other leg as bars, and the limb symmetry index.
//   mode 'skinfold'   the usual skinfold sites on the real skin surface (triceps, biceps, subscapular, suprailiac, thigh, medial calf): where the fold is
//                     picked up, its direction, and the caliper jaws.
//   mode 'concussion' the head: where the blow lands, the brain moving against the skull (a schematic brain volume, with the real brainstem and cerebellum),
//                     and a turning of the head; with the signs, red flags and the stepwise return.
// The brain volume, the sizes of the movements, the fold thickness and the test thresholds are teaching values, said on screen. The atlas is one body.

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
type RegionId = 'upper-limb' | 'lower-limb' | 'thorax' | 'abdomen' | 'pelvis' | 'head-neck' | 'brain';
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const COL = { fold: 0x16a34a, jaw: 0x2563eb, hopA: 0x2563eb, hopB: 0x16a34a, floor: 0xe2e8f0, brain: 0xf4a6b8, bone: 0xe5e0d2, skin: 0xf1c9a5, lig: 0xfacc15, sprain: 0xf97316, torn: 0xdc2626, meniscus: 0x38bdf8, muscle: 0xb4534a, mus2: 0xd97706, mus3: 0x7c3aed, mus4: 0x0d9488, arrow: 0x16a34a, force: 0x2563eb, mark: 0xdc2626, zone: 0xf59e0b, nerve: 0xeab308 };



export async function buildScreen(bases: { base: string; headBase: string; brainBase: string }, preset: PlayValues = {}): Promise<BuiltAsset> {
  const base = bases.base;
  const mode = String(preset.mode || 'hop');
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
  const dir = (r: RegionId) => (r === 'head-neck' ? bases.headBase : r === 'brain' ? bases.brainBase : base);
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
  let tNow: number | undefined;

  /** the triangles of a mesh whose centres lie between s0 and s1 along an axis through o (a piece of a ligament or a bone) */
  const piece = (m: Mesh, a: THREE.Vector3, o: THREE.Vector3, s0: number, s1: number): Mesh | null => {
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index;
    const n = idx ? idx.count : pos.count, out: number[] = [];
    const P = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [P(i), P(i + 1), P(i + 2)];
      let cx = 0, cy = 0, cz = 0; for (const k of t) { cx += pos.getX(k); cy += pos.getY(k); cz += pos.getZ(k); }
      cx /= 3; cy /= 3; cz /= 3;
      const s = (cx - o.x) * a.x + (cy - o.y) * a.y + (cz - o.z) * a.z;
      if (s >= s0 && s <= s1) for (const k of t) out.push(pos.getX(k), pos.getY(k), pos.getZ(k));
    }
    if (!out.length) return null;
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); ng.computeVertexNormals();
    return new THREE.Mesh(ng);
  };
  const range = (ps: THREE.Vector3[], a: THREE.Vector3, o: THREE.Vector3) => { let lo = Infinity, hi = -Infinity; for (const p of ps) { const s = p.clone().sub(o).dot(a); lo = Math.min(lo, s); hi = Math.max(hi, s); } return { lo, hi }; };
  const solid = (ms: Mesh[], color: number, o: number, order = 2) => { for (const m of ms) { m.visible = true; m.material = mat(color, o); m.renderOrder = order; } };
  const ringAt = (p: THREE.Vector3, axis: THREE.Vector3, r: number, color: number) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 8, 32), mat(color, 0.95, false)); t.position.copy(p); t.quaternion.setFromUnitVectors(V(0, 0, 1), axis.clone().normalize()); t.renderOrder = 11; return t; };
  const pz = () => (tNow !== undefined && tNow > 0 ? 1 + 0.45 * Math.abs(Math.sin(tNow * 3)) : 1);
  const dyn = new THREE.Group(); inner.add(dyn);
  const clearDyn = () => { dyn.children.slice().forEach((c) => { dyn.remove(c); const m = c as Mesh; m.geometry?.dispose(); }); };
  const addDot = (p: THREE.Vector3, color: number, r: number) => { const d = dot(color, r); d.visible = true; d.position.copy(p); dyn.add(d); return d; };
  const arrows = Array.from({ length: 4 }, () => arrow(COL.arrow)); for (const a of arrows) inner.add(a.object);
  const hideArrows = () => { for (const a of arrows) a.object.visible = false; };
  const seeAt = (c: THREE.Vector3, scale: number, yaw: number, pitch = 0) => { inner.position.copy(c).negate(); view.scale.setScalar(scale); view.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')); };
  const LATERAL = Math.PI / 2, MEDIAL = -Math.PI / 2; // the right limb seen from the outside and from the inside

  const seeFlat = (c: THREE.Vector3, scale: number, yaw: number, pitch = 0) => seeAt(c, scale, yaw, pitch);
  const smooth = (x: number) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

  // ================================================================================================ hop tests
  if (mode === 'hop') {
    const [bone, skin, lm] = await Promise.all([load('lower-limb', 'bone', /^(Femur|Tibia|Fibula|Patella|Talus|Calcaneus|Navicular|Cuboid|.*cuneiform.*|.*metatarsal.*|.*phalanx.*|Hip bone)/i), load('lower-limb', 'skin'), loadLm('lower-limb')]);
    const hopper = new THREE.Group(); inner.add(hopper);
    for (const m of [...bone, ...skin]) { m.visible = false; hopper.add(m); }
    const floorY = (() => { const ps = pts(bone); return ps.length ? Math.min(...ps.map((p) => p.y)) : 0; })();
    const ankle = pick(lm, 'Lateral malleolus') ?? V(-0.11, 0.07, -0.05);
    const footX = ankle.x + 0.02, z0 = 0.0;
    const floor = new THREE.Group(); inner.add(floor);
    const slab = (w: number, l: number, color: number, o: number, x: number, z: number, y = floorY - 0.002, h = 0.002) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat(color, o, false)); m.position.set(x, y, z); m.renderOrder = 1; floor.add(m); return m; };
    const NAMES: Record<string, string> = { single: 'Single hop for distance', triple: 'Triple hop for distance', cross: 'Crossover hop for distance', timed: '6 m timed hop' };
    update = () => {
      for (const c of floor.children.slice()) { floor.remove(c); (c as Mesh).geometry?.dispose(); }
      clearDyn(); hideArrows(); hideNames();
      const test = ['single', 'triple', 'cross', 'timed'].includes(str('test', 'single')) ? str('test', 'single') : 'single';
      const timed = test === 'timed';
      const B = test === 'single' ? 170 : test === 'triple' ? 500 : test === 'cross' ? 450 : 6.4;  // the other leg (typical values, for teaching)
      const lsi = clamp(num('lsi', 88), 50, 110);
      const A = timed ? B / (lsi / 100) : B * (lsi / 100);                                           // the tested leg, from the index chosen
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.08); m.renderOrder = 1; }
      solid(bone, COL.bone, 1, 2);
      const dist = timed ? 6 : A / 100;               // metres the tested leg covers
      const other = timed ? 6 : B / 100;
      // the floor: the start line, the lane, the landing mark
      slab(0.5, dist + 0.3, COL.floor, 0.55, footX, z0 + dist / 2);
      slab(0.52, 0.012, 0x111827, 0.9, footX, z0 - 0.04, floorY, 0.004);
      if (!timed) slab(0.52, 0.012, COL.mark, 0.9, footX, z0 + dist, floorY, 0.004); else slab(0.52, 0.012, COL.mark, 0.9, footX, z0 + 6, floorY, 0.004);
      if (test === 'cross') slab(0.012, dist + 0.3, 0x111827, 0.9, footX, z0 + dist / 2, floorY, 0.004); // the 15 cm strip is the line itself
      // the bars: the other leg beside the tested leg, along the floor, to the same scale as the track
      const bx = footX + 0.34;
      if (!timed) { slab(0.05, other, COL.hopA, 0.95, bx, z0 + other / 2, floorY + 0.003, 0.004); slab(0.05, dist, COL.hopB, 0.95, bx + 0.08, z0 + dist / 2, floorY + 0.003, 0.004); }
      // the leg: the progress of the test (Play); at rest the leg stands on the start line
      const p = tNow === undefined ? 0 : ((tNow % 4) / 3.2);
      const q = clamp(p, 0, 1);
      let z = 0, y = 0, x = 0;
      if (test === 'single') { z = dist * smooth(q); y = 0.22 * Math.sin(Math.PI * clamp(q, 0, 1)) ; }
      else if (test === 'triple') { const k = Math.min(2, Math.floor(q * 3)), f = q * 3 - k; z = (dist / 3) * (k + smooth(f)); y = 0.16 * Math.sin(Math.PI * f); if (q >= 1) { z = dist; y = 0; } }
      else if (test === 'cross') { const k = Math.min(2, Math.floor(q * 3)), f = q * 3 - k; z = (dist / 3) * (k + smooth(f)); y = 0.16 * Math.sin(Math.PI * f); const side = (i: number) => (i % 2 === 0 ? 0.09 : -0.09); x = side(k) + (side(k + 1) - side(k)) * 0; x = (k % 2 === 0 ? 1 : -1) * 0.09 * Math.cos(Math.PI * f); if (q >= 1) { z = dist; y = 0; x = -0.09; } }
      else { const n = 9; const k = Math.min(n - 1, Math.floor(q * n)), f = q * n - k; z = 6 * q; y = 0.1 * Math.sin(Math.PI * f); if (q >= 1) y = 0; }
      hopper.position.set(x, y, z);
      const r: Readout[] = [];
      const unit = timed ? 's' : 'cm';
      name(V(footX + 0.06, floorY + 0.03, z0 - 0.04), 'Start line');
      name(V(footX + 0.06, floorY + 0.03, z0 + (timed ? 6 : dist)), timed ? 'Finish line (6 m)' : 'Landing mark');
      if (!timed) { name(V(bx, floorY + 0.12, z0 + other), `Other leg ${B.toFixed(0)} cm`); name(V(bx + 0.08, floorY + 0.06, z0 + dist), `Tested leg ${A.toFixed(0)} cm`); }
      r.push({ label: NAMES[test], value: test === 'single' ? 'Hop forward on one leg as far as possible and land on the same leg, holding the landing; the distance from the start line to the heel (or toe) is measured. Do each leg and compare'
        : test === 'triple' ? 'Three hops forward in a row on one leg as far as possible, landing on the same leg and holding the last landing; the total distance is measured'
        : test === 'cross' ? 'Three hops forward on one leg, crossing a line on the floor with each hop, landing on the same leg; the total distance is measured' : 'Hop on one leg along a 6 m course as fast as possible; the time from the start to the finish line is taken' });
      r.push({ label: 'Tested leg', value: `${A.toFixed(timed ? 1 : 0)} ${unit}` });
      r.push({ label: 'Other leg', value: `${B.toFixed(timed ? 1 : 0)} ${unit}` });
      r.push({ label: 'Limb symmetry index', value: `${lsi.toFixed(0)}%  =  ${timed ? 'time of the other leg ÷ time of the tested leg' : 'distance of the tested leg ÷ distance of the other leg'} × 100. ${lsi >= 90 ? 'At or above the 90% usually asked for before return to sport' : 'Below the 90% usually asked for before return to sport'}` });
      r.push({ label: 'Using the tests', value: 'The hop tests are one part of a return-to-sport decision, with strength tests, movement quality, pain and swelling, the person\'s confidence and the demands of the sport. Several hop tests are used together, the limits vary between teams, and a high index can hide that both legs are weak' });
      r.push({ label: 'Not shown', value: 'The arms, the other leg, the trunk and the landing shape (a collapse of the knee inward is looked for); the hop is a simple arc of the leg, and the foot is not animated' });
      out = r;
      if (tNow !== undefined) seeFlat(V(footX, floorY + 0.45, z + 0.25), 0.45, LATERAL, 0); // Play: the view follows the leg
      else seeFlat(V(footX, floorY + 0.5, z0 + (timed ? 3 : dist / 2)), timed ? 0.08 : clamp(0.5 / (dist + 0.5), 0.09, 0.4), LATERAL, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ skinfold sites
  else if (mode === 'skinfold') {
    const [ul, th, ab, ll, lmU, lmP, lmL] = await Promise.all([load('upper-limb', 'skin'), load('thorax', 'skin'), load('abdomen', 'skin'), load('lower-limb', 'skin'), loadLm('upper-limb'), loadLm('pelvis'), loadLm('lower-limb')]);
    const skin = [...ul, ...th, ...ab, ...ll];
    for (const m of skin) { m.visible = false; m.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); m.updateMatrixWorld(true); inner.add(m); } // (two-sided, so the near surface is hit whichever way the faces are wound)
    const ray = new THREE.Raycaster();
    const hit = (from: THREE.Vector3, d: THREE.Vector3) => { ray.set(from, d.clone().normalize()); ray.far = 2; const h = ray.intersectObjects(skin, false)[0]; if (!h) return undefined; const n = (h.face ? h.face.normal.clone() : d.clone().negate()).transformDirection(h.object.matrixWorld); if (n.dot(d) > 0) n.negate(); return { p: h.point.clone(), n }; };
    const acr = pick(lmU, 'Acromion') ?? V(-0.16, 1.42, -0.05), ole = pick(lmU, 'Olecranon') ?? V(-0.21, 1.11, -0.06), ang = pick(lmU, 'Inferior angle of scapula') ?? V(-0.09, 1.25, -0.1);
    const crest = pick(lmP, 'Iliac crest') ?? V(-0.12, 1.0, 0.01), tub = pick(lmL, 'Tibial tuberosity') ?? V(-0.09, 0.4, 0), mal = pick(lmL, 'Medial malleolus') ?? V(-0.05, 0.09, -0.04), asis = pick(lmP, 'Anterior superior iliac spine') ?? V(-0.12, 0.94, 0.06);
    const mid = acr.clone().lerp(ole, 0.5);
    type Site = { id: string; label: string; from: THREE.Vector3; d: THREE.Vector3; fold: 'vertical' | 'oblique'; how: string; yaw: number; scale: number };
    const SITES: Site[] = [
      { id: 'triceps', label: 'Triceps', from: V(mid.x, mid.y, -0.5), d: V(0, 0, 1), fold: 'vertical', how: 'At the back of the arm, halfway between the tip of the acromion and the olecranon, on the midline of the back of the arm; a vertical fold with the arm relaxed at the side', yaw: Math.PI, scale: 2.6 },
      { id: 'biceps', label: 'Biceps', from: V(mid.x, mid.y, 0.5), d: V(0, 0, -1), fold: 'vertical', how: 'At the front of the arm, at the same level as the triceps site, over the belly of the biceps; a vertical fold', yaw: 0, scale: 2.6 },
      { id: 'subscapular', label: 'Subscapular', from: V(ang.x, ang.y - 0.02, -0.5), d: V(0, 0, 1), fold: 'oblique', how: 'Just below the lower tip (inferior angle) of the shoulder blade; the fold runs down and out at about 45 degrees, along the natural line of the skin', yaw: Math.PI, scale: 2.2 },
      { id: 'suprailiac', label: 'Suprailiac', from: V(-0.6, crest.y + 0.015, asis.z - 0.02), d: V(1, 0, 0), fold: 'oblique', how: 'Just above the iliac crest, on the line down from the armpit (mid-axillary line); an oblique fold running forward and down along the natural line of the skin', yaw: LATERAL, scale: 2.2 },
      { id: 'thigh', label: 'Thigh', from: V(tub.x, (asis.y - 0.06 + (tub.y + 0.07)) / 2, 0.5), d: V(0, 0, -1), fold: 'vertical', how: 'At the front of the thigh, halfway between the fold of the groin and the top of the patella; a vertical fold with the weight on the other leg', yaw: 0, scale: 1.7 },
      { id: 'calf', label: 'Medial calf', from: V(0.0, tub.y - (tub.y - mal.y) * 0.3, tub.z - 0.03), d: V(-1, 0, 0), fold: 'vertical', how: 'On the inner side of the calf at its widest level, with the knee bent to a right angle and the foot flat; a vertical fold', yaw: MEDIAL, scale: 2.4 },
    ];
    // (the skin surface has gaps: a site that finds nothing on its own side, or only the far side, falls back to a point on the skin line next to the bone)
    const found = SITES.map((s) => {
      let h = hit(s.from, s.d);
      const wrongSide = h && s.id !== 'calf' && h.p.x > 0.02;
      if (!h || wrongSide) { const at = s.from.clone(); const p = at.clone().setComponent(s.d.x ? 0 : 2, s.d.x ? crest.x - 0.04 : s.d.z > 0 ? -0.05 : 0.07); h = { p, n: s.d.clone().negate() }; }
      return { s, h };
    });
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const one = str('site', 'all'), mm = clamp(num('fold', 15), 3, 45) / 1000;
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.55); m.renderOrder = 1; }
      const open = tNow === undefined ? 1 : 1 + 1.6 * (1 - smooth(((tNow % 2.4) / 2.4) * 1.6)); // Play: the jaws start wide and close on the fold
      const list = found.filter((f) => one === 'all' || f.s.id === one);
      const r: Readout[] = [];
      for (const { s, h } of list) {
        if (!h) continue;
        const n = h.n.clone().normalize();
        const up = V(0, 1, 0);
        const flat = (v: THREE.Vector3) => v.clone().addScaledVector(n, -v.dot(n)).normalize();
        let f = flat(up);                                   // vertical fold
        if (s.fold === 'oblique') { const side = flat(V(0, 0, 1).cross(n).lengthSq() > 0.01 ? V(0, 0, 1).cross(n) : V(1, 0, 0)); f = flat(up.clone().addScaledVector(side, 1)); } // about 45 degrees
        const w = n.clone().cross(f).normalize();           // across the fold
        const long = one === 'all' ? 0.035 : 0.05;
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(long, 0.012, mm * (one === 'all' ? 1 : 1)), mat(COL.fold, 0.85)); // fold: long along f, raised from the skin, as thick as the fold
        const basis = new THREE.Matrix4().makeBasis(f, n, w);
        ridge.quaternion.setFromRotationMatrix(basis);
        ridge.position.copy(h.p).addScaledVector(n, 0.006); dyn.add(ridge);
        for (const sg of [-1, 1]) {
          const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.003, 20), mat(COL.jaw, 0.95, false));
          jaw.quaternion.setFromUnitVectors(V(0, 1, 0), w); jaw.position.copy(h.p).addScaledVector(n, 0.006).addScaledVector(w, sg * (mm / 2 + 0.0035) * open); jaw.renderOrder = 12; dyn.add(jaw);
        }
        addDot(h.p.clone().addScaledVector(n, 0.003).addScaledVector(f, -long / 2 - 0.012), COL.mark, 0.004);
        if (one === 'all') name(h.p.clone().addScaledVector(n, 0.06), s.label);
        else r.push({ label: s.label + ' skinfold', value: s.how });
      }
      const sel = SITES.find((s) => s.id === one);
      if (sel) {
        name(found.find((f) => f.s === sel)?.h?.p.clone().addScaledVector(found.find((f) => f.s === sel)!.h!.n, 0.06) ?? V(), sel.label);
        r.push({ label: 'The fold', value: `A fold of skin and the fat under it is picked up between thumb and finger, about 1 cm away from where the caliper jaws (blue) go, and the muscle is left behind. It is shown ${(mm * 1000).toFixed(0)} mm thick; the caliper is read after about 2 seconds and the measure is repeated and averaged` });
      } else {
        r.push({ label: 'The six sites', value: 'Triceps, biceps and subscapular on the upper body, suprailiac at the hip, and thigh and medial calf on the leg. All are marked on the right side of the body, the usual side' });
        r.push({ label: 'Choose a site', value: 'Pick one site to see where it is found from the bones, which way the fold runs and what the caliper does' });
      }
      r.push({ label: 'How the measure is used', value: 'Skinfold thicknesses are added up or put into an equation to estimate body fat, and followed over time in the same person with the same person measuring. The equations are not shown, and the estimate has an error: it depends on the caliper, the site and the person who measures' });
      r.push({ label: 'Not shown', value: 'The fingers and the caliper arms; the abdominal and chest sites; the sites are worked out from the bones, so they are approximate. The atlas skin is one body and does not show fat' });
      out = r;
      const target = one === 'all' || !sel ? V(-0.03, 0.85, 0.0) : (found.find((f) => f.s === sel)?.h?.p ?? V());
      seeFlat(target, one === 'all' ? 0.34 : sel!.scale * 0.55, one === 'all' ? 0.0 : sel!.yaw, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ concussion
  else {
    const [skull, headSkin, stem, dura] = await Promise.all([load('head-neck', 'bone', /^(Frontal bone|Occipital bone|Parietal bone|Temporal bone|Sphenoid bone|Ethmoid bone|Zygomatic bone|Maxilla|Mandible|Nasal bone)/i), load('head-neck', 'skin'), load('brain', 'bone'), load('brain', 'fascia', /(Falx|Tentorium)/i)]);
    const skullG = new THREE.Group(), brainG = new THREE.Group(); inner.add(skullG, brainG);
    for (const m of skull) { m.visible = false; skullG.add(m); }
    for (const m of headSkin) { m.visible = false; skullG.add(m); }
    for (const m of dura) { m.visible = false; skullG.add(m); }
    for (const m of stem) { m.visible = false; brainG.add(m); }
    const sp = pts(skull);
    const bb = new THREE.Box3().setFromPoints(sp.length ? sp : [V(-0.07, 1.5, -0.1), V(0.07, 1.7, 0.1)]);
    const centre = bb.getCenter(V()).add(V(0, 0.02, 0)), size = bb.getSize(V());
    const vol = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), mat(COL.brain, 0.4)); vol.scale.set(size.x * 0.4, size.y * 0.32, size.z * 0.38); vol.position.copy(centre).add(V(0, 0.01, 0.012)); vol.renderOrder = 3; brainG.add(vol);
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const blow = ['front', 'side', 'back'].includes(str('blow', 'front')) ? str('blow', 'front') : 'front';
      const turn = bool('rotation', false);
      for (const m of headSkin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.07); m.renderOrder = 1; }
      solid(skull, COL.bone, 0.28, 2);
      for (const m of dura) { m.visible = true; m.material = mat(0x94a3b8, 0.5); m.renderOrder = 3; }
      for (const m of stem) { m.visible = true; m.material = mat(0xd9a0a0, 0.95); m.renderOrder = 4; }
      // the blow comes from the front, the side (the right) or the back; the head is pushed the other way
      const from = blow === 'front' ? V(0, 0, 1) : blow === 'back' ? V(0, 0, -1) : V(-1, 0, 0);
      const push = from.clone().negate();
      const reach = blow === 'side' ? size.x / 2 : size.z / 2;
      const hitP = centre.clone().addScaledVector(from, reach + 0.004);
      arrows[0].set(centre.clone().addScaledVector(from, reach + 0.1), push, 0.095, 0.006);
      for (const c of arrows[0].object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(COL.mark);
      addDot(hitP, COL.mark, 0.005 * pz());
      // Play: the skull is knocked and comes back; the brain volume lags and slides to the near wall, then to the far wall; a turn adds a twist
      const ph = tNow === undefined ? undefined : (tNow % 2.4) / 2.4;
      const A = 0.012;
      let sk = 0, br = 0, yawS = 0, yawB = 0;
      if (ph !== undefined) {
        sk = A * smooth(ph / 0.12) * (1 - smooth((ph - 0.3) / 0.5));
        br = A * 1.6 * (Math.sin(2 * Math.PI * clamp(ph / 0.9, 0, 1)) * (1 - ph)) ;
        if (turn) { yawS = 0.16 * Math.sin(Math.PI * clamp(ph / 0.7, 0, 1)); yawB = yawS * 0.45; }
      }
      skullG.rotation.set(0, yawS, 0); brainG.rotation.set(0, yawB, 0);
      const pivot = (yaw: number) => centre.clone().sub(centre.clone().applyAxisAngle(V(0, 1, 0), yaw)); // turn about the head's own centre
      skullG.position.copy(push).multiplyScalar(sk).add(pivot(yawS));
      brainG.position.copy(push).multiplyScalar(sk - br).add(pivot(yawB));
      if (turn) { // the turn is drawn as an arc around the head
        const pp: THREE.Vector3[] = []; for (let i = 0; i <= 20; i++) { const a = -0.9 + (1.8 * i) / 20; pp.push(V(centre.x + 0.1 * Math.sin(a), centre.y + 0.095, centre.z + 0.1 * Math.cos(a))); }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pp), 30, 0.0035, 8, false), mat(COL.force, 0.95, false)); tube.renderOrder = 12; dyn.add(tube);
        const h = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.022, 14), mat(COL.force, 0.95, false)); h.position.copy(pp[20]); h.quaternion.setFromUnitVectors(V(0, 1, 0), pp[20].clone().sub(pp[18]).normalize()); h.renderOrder = 12; dyn.add(h);
      }
      name(hitP.clone().addScaledVector(from, 0.05).add(V(0, 0.03, 0)), blow === 'front' ? 'Blow to the front' : blow === 'back' ? 'Blow to the back' : 'Blow to the side');
      name(centre.clone().add(V(0, 0.03, 0)), 'Brain (schematic volume)');
      name(stem.length ? centroid(pts(stem)).add(V(0, -0.02, 0)) : centre.clone().add(V(0, -0.06, -0.03)), 'Brainstem and cerebellum (atlas)');
      const r: Readout[] = [];
      r.push({ label: 'What happens', value: 'A blow to the head, or a hit to the body that whips the head, makes the skull move suddenly and the brain move against it and twist. The brain is shown as a schematic soft volume (pink) inside the real skull; it slides to the near wall and then the far wall. A turning of the head adds a twist. There is no bleeding or swelling shown, and a scan is usually normal' });
      r.push({ label: 'Signs and symptoms', value: 'Headache, a feeling of pressure, dizziness, balance problems, nausea, confusion or a vacant look, being slow to answer, sensitivity to light or noise, trouble concentrating, feeling "in a fog", drowsiness or a change in mood. Loss of consciousness is not needed, and signs can appear minutes to hours later' });
      r.push({ label: 'Remove from play', value: 'A person with a suspected concussion stops at once and does not go back to play or train the same day, and is checked by a doctor or a trained person. Alone, do not leave the person' });
      r.push({ label: 'Red flags: send to hospital now', value: 'A headache that gets worse, repeated vomiting, a seizure, being very drowsy or hard to wake, growing confusion or restlessness, a stiff or painful neck, weakness or numbness, slurred speech, unequal pupils, clear fluid from the nose or ears, or loss of consciousness' });
      r.push({ label: 'Returning to sport', value: 'A stepwise return, one step a day at least, going back a step if the symptoms come back: first a short rest, then light activity such as walking, then running or cycling, then sport-specific drills with no contact, then harder training, then full contact practice after the doctor\'s clearance, and then play. Return to school or work comes first or alongside' });
      r.push({ label: 'Not shown', value: 'The cerebral hemispheres (the atlas has the brainstem and cerebellum, so the brain volume here is a schematic shape), the movement of the fluid, the cells of the brain, or the neck; the sizes of the movements are exaggerated' });
      out = r;
      seeFlat(centre.clone().add(V(0, -0.01, 0)), 2.3, blow === 'side' ? 0.25 : LATERAL - 0.25, 0.1); // the blow is seen side-on: a side blow from the front, a front or back blow from the side
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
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
