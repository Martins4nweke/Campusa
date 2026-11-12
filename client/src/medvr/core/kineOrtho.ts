// Orthopaedics (stage 106), on the real atlas bones (Z-Anatomy; right limbs, the spine and the hip bone).
//   mode 'fracture'     a long bone (tibia, femur, humerus) broken: transverse, oblique, spiral or comminuted, with the ends displaced and angled, and the
//                       stages of healing (haematoma, soft callus, hard callus, remodelling).
//   mode 'replacement'  a total hip replacement (ball, stem and cup) with the movements to avoid after a posterior approach, and a total knee replacement
//                       (femoral component, tibial plate and insert) that bends.
//   mode 'dislocation'  an anterior shoulder dislocation (the head in front of and below the glenoid, the axillary nerve, the Bankart and Hill-Sachs lesions)
//                       and a posterior hip dislocation (the leg short, bent, adducted and turned in, the sciatic nerve).
//   mode 'osteoporosis' the three usual fragility fracture sites (distal radius, neck of femur, vertebral body) with a slider for how strong the bone is.
// The implants, fracture lines, callus and displacements are drawn and exaggerated; the limits and times are teaching values, said on screen.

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
type RegionId = 'upper-limb' | 'lower-limb' | 'thorax' | 'abdomen' | 'pelvis' | 'spine';
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const COL = { fold: 0x16a34a, jaw: 0x2563eb, hopA: 0x2563eb, hopB: 0x16a34a, floor: 0xe2e8f0, brain: 0xf4a6b8, bone: 0xe5e0d2, skin: 0xf1c9a5, lig: 0xfacc15, sprain: 0xf97316, torn: 0xdc2626, meniscus: 0x38bdf8, muscle: 0xb4534a, mus2: 0xd97706, mus3: 0x7c3aed, mus4: 0x0d9488, arrow: 0x16a34a, force: 0x2563eb, mark: 0xdc2626, zone: 0xf59e0b, nerve: 0xeab308 };



export async function buildOrtho(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'fracture');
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

  const metal = 0x94a3b8, poly = 0xf8fafc, cup = 0x60a5fa;
  const qOf = (axis: THREE.Vector3, ang: number) => new THREE.Quaternion().setFromAxisAngle(axis, ang);
  /** a group turned by q about the point p (so p stays where it is) */
  const turnAbout = (g: THREE.Object3D, p: THREE.Vector3, q: THREE.Quaternion, extra = V()) => { g.quaternion.copy(q); g.position.copy(p).sub(p.clone().applyQuaternion(q)).add(extra); };
  const cyl = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: number, o = 0.95) => { const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), mat(color, o)); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return m; };
  const without = (m: Mesh, test: (c: THREE.Vector3) => boolean): Mesh => { // the mesh without the triangles whose centre passes `test` (a part cut away)
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index, n = idx ? idx.count : pos.count, out: number[] = [];
    const P = (i: number) => (idx ? idx.getX(i) : i), c = V();
    for (let i = 0; i + 2 < n; i += 3) { const t = [P(i), P(i + 1), P(i + 2)]; c.set(0, 0, 0); for (const k of t) c.add(V(pos.getX(k), pos.getY(k), pos.getZ(k))); c.multiplyScalar(1 / 3); if (!test(c)) for (const k of t) out.push(pos.getX(k), pos.getY(k), pos.getZ(k)); }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); ng.computeVertexNormals(); const r = new THREE.Mesh(ng); r.name = m.name; return r;
  };
  /** the part of a mesh on one side of a plane (through q, normal n), the triangles cut cleanly at the plane; side 1 keeps the n side */
  const clip = (m: Mesh, n: THREE.Vector3, q: THREE.Vector3, side: 1 | -1): Mesh => {
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index, N = idx ? idx.count : pos.count, out: number[] = [];
    const P = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i + 2 < N; i += 3) {
      const vs = [0, 1, 2].map((k) => V(pos.getX(P(i + k)), pos.getY(P(i + k)), pos.getZ(P(i + k))));
      const ds = vs.map((v) => side * v.clone().sub(q).dot(n));
      const poly: THREE.Vector3[] = [];
      for (let k = 0; k < 3; k++) { const a = vs[k], b = vs[(k + 1) % 3], da = ds[k], db = ds[(k + 1) % 3]; if (da >= 0) poly.push(a); if ((da >= 0) !== (db >= 0)) poly.push(a.clone().lerp(b, da / (da - db))); }
      for (let k = 1; k + 1 < poly.length; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) out.push(v.x, v.y, v.z);
    }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); ng.computeVertexNormals(); const r = new THREE.Mesh(ng); r.name = m.name; return r;
  };
  const perpTo = (a: THREE.Vector3) => { const p = V(0, 0, 1).addScaledVector(a, -a.z); return p.lengthSq() < 1e-6 ? V(1, 0, 0) : p.normalize(); };

  // ================================================================================================ a broken long bone and how it heals
  if (mode === 'fracture') {
    const [low, upp, skinL, skinU] = await Promise.all([load('lower-limb', 'bone', /^(Femur|Tibia|Fibula)$/), load('upper-limb', 'bone', /^Humerus$/), load('lower-limb', 'skin'), load('upper-limb', 'skin')]);
    const all: Record<string, Mesh | undefined> = { femur: low.find((m) => m.name === 'Femur'), tibia: low.find((m) => m.name === 'Tibia'), humerus: upp[0] };
    const fib = low.find((m) => m.name === 'Fibula');
    for (const m of [...low, ...upp, ...skinL, ...skinU]) { m.visible = false; }
    const cache = new Map<string, { A: { c: THREE.Vector3; a: THREE.Vector3 }; R: { lo: number; hi: number }; P: THREE.Vector3 }>();
    const parts = new Map<string, { prox: Mesh | null; dist: Mesh | null; mid: Mesh | null; n: THREE.Vector3 }>();
    const fixG = new THREE.Group(), movG = new THREE.Group(), ctx = new THREE.Group(); inner.add(ctx, fixG, movG);
    const callus = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mat(0x7f1d1d, 0.5)); callus.renderOrder = 4; inner.add(callus);
    const info = (k: string) => {
      let v = cache.get(k);
      if (!v) { const m = all[k]!; const ps = pts([m]); const A = axisOf(ps); const R = range(ps, A.a, A.c); const sMid = (R.lo + R.hi) / 2; const sel = ps.filter((p) => Math.abs(p.clone().sub(A.c).dot(A.a) - sMid) < 0.006); v = { A, R, P: sel.length ? centroid(sel) : A.c.clone().addScaledVector(A.a, sMid) }; cache.set(k, v); }
      return v;
    };
    const cut = (k: string, type: string) => {
      const key = `${k}/${type}`; let p = parts.get(key); if (p) return p;
      const { A, P } = info(k), m = all[k]!, a = A.a, pp = perpTo(a);
      const tilt = type === 'oblique' ? 52 : type === 'spiral' ? 74 : 0;
      const n = a.clone().multiplyScalar(Math.cos(tilt * D2R)).addScaledVector(pp, Math.sin(tilt * D2R)).normalize();
      if (type === 'comminuted') p = { prox: clip(m, a, P.clone().addScaledVector(a, 0.016), 1), dist: clip(m, a, P.clone().addScaledVector(a, -0.016), -1), mid: clip(clip(m, a, P.clone().addScaledVector(a, -0.016), 1), a, P.clone().addScaledVector(a, 0.016), -1), n: a };
      else p = { prox: clip(m, n, P, 1), dist: clip(m, n, P, -1), mid: null, n };
      parts.set(key, p); return p;
    };
    let shown: Mesh[] = [];
    const STAGES = ['none', 'haem', 'soft', 'hard', 'remodel'];
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      for (const m of shown) m.parent?.remove(m); shown = [];
      const k = ['tibia', 'femur', 'humerus'].includes(str('bone', 'tibia')) ? str('bone', 'tibia') : 'tibia';
      const type = ['transverse', 'oblique', 'spiral', 'comminuted'].includes(str('type', 'transverse')) ? str('type', 'transverse') : 'transverse';
      let stage = str('stage', 'none'); if (!STAGES.includes(stage)) stage = 'none';
      if (tNow !== undefined) stage = STAGES[1 + Math.floor((tNow % 6) / 1.5)]; // Play: the four stages in turn
      const { A, P } = info(k), p = cut(k, type), a = A.a, pp = perpTo(a);
      const shift = clamp(num('shift', 8), 0, 30) / 1000, ang = clamp(num('angle', 8), 0, 25) * D2R;
      const healed = stage === 'remodel' ? 0.0 : stage === 'hard' ? 0.35 : 1; // the ends are held together more as the callus hardens
      for (const [mm, g, c] of [[p.prox, fixG, COL.bone], [p.dist, movG, COL.bone], [p.mid, movG, 0xd6c9a8]] as [Mesh | null, THREE.Group, number][]) if (mm) { mm.material = mat(c, 1); mm.renderOrder = 2; g.add(mm); shown.push(mm); }
      const rot = qOf(a.clone().cross(pp).normalize(), ang * healed);
      turnAbout(movG, P, rot, pp.clone().multiplyScalar(shift * healed).addScaledVector(a, -shift * 0.5 * healed));
      if (type === 'comminuted' && p.mid) { p.mid.position.copy(pp).multiplyScalar(0.012 * healed); }
      // the neighbouring bone (the fibula) and the skin, for context
      for (const m of [...low.filter((m) => m.name === 'Fibula'), ...skinL, ...skinU]) { m.visible = false; }
      if (fib && k === 'tibia') { fib.visible = true; fib.material = mat(COL.bone, 0.35); fib.renderOrder = 1; if (!fib.parent) ctx.add(fib); }
      const sk = k === 'humerus' ? skinU : skinL; for (const m of sk) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.06); m.renderOrder = 1; if (!m.parent) ctx.add(m); }
      // the callus: a swelling around the break (it grows, then changes and shrinks)
      const spec: Record<string, [number, number, number, number]> = { none: [0, 0, 0, 0], haem: [0x7f1d1d, 0.024, 0.05, 0.5], soft: [0xc4b5fd, 0.032, 0.1, 0.6], hard: [0xe8dcb5, 0.036, 0.13, 0.85], remodel: [0xe5e0d2, 0.024, 0.11, 0.9] };
      const [cc, rr, ll, oo] = spec[stage];
      callus.visible = stage !== 'none'; if (callus.visible) { callus.material = mat(cc, oo); callus.scale.set(rr, ll, rr); callus.position.copy(P); callus.quaternion.setFromUnitVectors(V(0, 1, 0), a); }
      addDot(P.clone().addScaledVector(pp, 0.02), COL.mark, 0.0055 * pz());
      name(P.clone().addScaledVector(pp, 0.07).add(V(0, 0.07, 0)), 'Fracture');
      name(P.clone().addScaledVector(a, 0.15).addScaledVector(pp, 0.04), 'Upper fragment');
      name(P.clone().addScaledVector(a, -0.15).addScaledVector(pp, 0.04), 'Lower fragment');
      const r: Readout[] = [];
      const T: Record<string, string> = {
        transverse: 'A straight break across the shaft, usually from a direct blow or a bending force. The ends sit square to each other and are fairly stable once lined up',
        oblique: 'An angled break across the shaft, from a bending force with some twist. The ends can slide over each other and the bone shortens',
        spiral: 'A long break that winds around the shaft, from a twisting force (for example a foot fixed on the ground while the body turns). The long surfaces can heal well, but the ends can shorten and rotate',
        comminuted: 'The bone broken into three or more pieces, usually by a high-energy force. It is less stable and slower to heal, and more often needs fixation',
      };
      const S: Record<string, string> = {
        none: 'No healing shown: the fresh break with the ends displaced and angled as set',
        haem: 'Haematoma and inflammation (about the first week): bleeding collects around the break and the first healing cells arrive',
        soft: 'Soft callus (about weeks 1 to 3): a soft bridge of cartilage and fibrous tissue joins the ends, which are not yet strong',
        hard: 'Hard callus (about weeks 3 to 12): the bridge turns to woven bone and the break begins to feel stable and less painful',
        remodel: 'Remodelling (months to years): the extra bone is cleared and the bone is reshaped to its old form along the lines of load',
      };
      r.push({ label: type[0].toUpperCase() + type.slice(1) + ' fracture', value: T[type] });
      r.push({ label: 'Stage of healing', value: S[stage] + '. The times vary with the bone, the age, the blood supply and how the break is held' });
      r.push({ label: 'Displacement shown', value: `${(shift * 1000).toFixed(0)} mm of slide and ${(ang / D2R).toFixed(0)} degrees of angle between the ends (set with the sliders). They are drawn larger than usual so they can be seen; a break that sits badly is lined up (reduced) and held with a cast, a splint or fixation` });
      r.push({ label: 'What to watch for', value: 'Pain out of proportion, a tight swollen limb or pain on stretching the muscles (compartment syndrome), a cold, pale or pulseless limb, loss of feeling or movement (nerve injury), and, later, a break that does not unite (non-union) or heals in a bad position (malunion). These need urgent medical review' });
      r.push({ label: 'Not shown', value: 'The soft tissue, the periosteum, the blood supply, the fixation (plate, nail or cast) and the open ends of the bone; the bone is hollow where it was cut in this model' });
      out = r;
      seeFlat(P.clone().add(V(0, 0.02, 0)), k === 'humerus' ? 2.6 : 2.1, LATERAL, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ joint replacement
  else if (mode === 'replacement') {
    const [low, lm, skin] = await Promise.all([load('lower-limb', 'bone', /^(Femur|Tibia|Fibula|Patella|Hip bone)$/), loadLm('lower-limb'), load('lower-limb', 'skin')]);
    const by = (n: string) => low.find((m) => m.name === n)!;
    const femur = by('Femur'), hipb = by('Hip bone'), tibia = by('Tibia'), fibula = by('Fibula'), patella = by('Patella');
    for (const m of skin) m.visible = false;
    const fp = pts([femur]), FA = axisOf(fp), FR = range(fp, FA.a, FA.c);
    const H = pick(lm, 'Head of femur') ?? V(-0.09, 0.86, 0.0), troch = pick(lm, 'Greater trochanter') ?? V(-0.15, 0.84, -0.01);
    const kneeC = endPoint(fp, FA.c, FA.a, 'lo', 0.02);
    const tp = pts([tibia]), TA = axisOf(tp), TR = range(tp, TA.a, TA.c);
    const hipG = new THREE.Group(), femG = new THREE.Group(), fixed = new THREE.Group(), shank = new THREE.Group(), thigh = new THREE.Group(); inner.add(hipG, femG, fixed, shank, thigh);
    const femHip = without(femur, (c) => c.distanceTo(H) < 0.029); // the head is cut away at the neck
    const femKnee = clip(femur, FA.a, FA.c.clone().addScaledVector(FA.a, FR.lo + 0.016), 1);
    const tibKnee = clip(tibia, TA.a, TA.c.clone().addScaledVector(TA.a, TR.hi - 0.01), -1);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 28, 20), mat(metal, 1)); ball.renderOrder = 6;
    const sAt = (p: THREE.Vector3) => p.clone().sub(FA.c).dot(FA.a);
    const S0 = FA.c.clone().addScaledVector(FA.a, sAt(troch) + 0.004);
    const stem = cyl(S0, S0.clone().addScaledVector(FA.a, -0.12), 0.0075, metal), neck = cyl(S0, H, 0.0055, metal);
    const cupM = new THREE.Mesh(new THREE.SphereGeometry(0.0245, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(cup, 0.95)); cupM.renderOrder = 5;
    cupM.position.copy(H); cupM.quaternion.setFromUnitVectors(V(0, 1, 0), V(-0.62, -0.38, 0.5).normalize());
    // the knee parts
    const wid = 0.075, fcomp = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, wid, 32, 1, false, 0, Math.PI * 1.55), mat(metal, 1)); fcomp.renderOrder = 6;
    const topT = endPoint(tp, TA.c, TA.a, 'hi', 0.01);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.005, 0.052), mat(metal, 1)); plate.position.copy(topT); plate.renderOrder = 6;
    const ins = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.011, 0.046), mat(poly, 1)); ins.position.copy(topT).add(V(0, 0.008, 0)); ins.renderOrder = 6;
    const tstem = cyl(topT, topT.clone().addScaledVector(TA.a, -0.07), 0.0055, metal);
    const J = kneeC.clone().add(V(0, 0.012, 0.0));
    fcomp.rotation.z = Math.PI / 2; fcomp.position.copy(J).add(V(0, 0, 0)); fcomp.rotation.set(0, 0, Math.PI / 2);
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      for (const g of [hipG, femG, fixed, shank, thigh]) g.clear();
      const which = str('joint', 'hip') === 'knee' ? 'knee' : 'hip';
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.06); m.renderOrder = 1; if (!m.parent) inner.add(m); }
      const r: Readout[] = [];
      if (which === 'hip') {
        const fl = clamp(num('flex', 30), 0, 120), ad = clamp(num('adduct', 0), -15, 30), ir = clamp(num('rotate', 0), -20, 40);
        femHip.material = mat(COL.bone, 1); femHip.renderOrder = 2; hipb.material = mat(COL.bone, 1); hipb.renderOrder = 2; patella.material = mat(COL.bone, 1); tibia.material = mat(COL.bone, 1); fibula.material = mat(COL.bone, 1);
        femG.add(femHip, ball, stem, neck, tibia, fibula, patella); fixed.add(hipb, cupM);
        const q = qOf(V(0, 0, 1), ad * D2R).multiply(qOf(V(1, 0, 0), -fl * D2R)).multiply(qOf(V(0, 1, 0), ir * D2R));
        turnAbout(femG, H, q);
        const bad = [fl > 90 && 'bending the hip past 90 degrees', ad > 0 && 'crossing the leg over the midline', ir > 10 && 'turning the leg inwards'].filter(Boolean) as string[];
        const risk = bad.length > 0; ball.material = mat(risk ? COL.torn : metal, 1);
        name(H.clone().add(V(-0.08, 0.05, 0.03)), 'Ball (metal or ceramic) on the stem'); name(H.clone().add(V(-0.09, -0.01, 0.07)), 'Cup in the acetabulum'); name(S0.clone().addScaledVector(FA.a, -0.1).add(V(-0.05, 0, 0)), 'Stem in the femur');
        addDot(H.clone().add(V(0, 0, 0)), risk ? COL.torn : COL.arrow, 0.004 * pz());
        r.push({ label: 'Total hip replacement', value: 'The worn head of the femur is cut away and replaced by a ball on a stem fixed in the shaft; the hip socket (acetabulum) is lined with a cup. The ball turns in the cup like the natural joint' });
        r.push({ label: 'Movement shown', value: `Flexion ${fl.toFixed(0)}°, adduction ${ad.toFixed(0)}° (positive crosses the midline), internal rotation ${ir.toFixed(0)}°. ${risk ? 'Beyond the usual precautions (the ball turns red): ' + bad.join(', ') : 'Inside the usual precautions'}` });
        r.push({ label: 'Precautions after a posterior approach', value: 'The usual teaching is not to bend the hip past 90 degrees, not to cross the legs or bring the knee across the midline, and not to turn the leg inwards, for the first weeks (often about 6 to 12), because the ball can then slip out of the back of the cup. Surgeons differ, so follow the surgeon\'s own instructions. An anterior approach has other precautions' });
        r.push({ label: 'Signs of a dislocation', value: 'Sudden severe pain, a leg that is shortened and turned in (or out), and not being able to bear weight: this needs urgent medical care' });
        r.push({ label: 'Not shown', value: 'The muscles, the capsule, the cement, the polyethylene liner and the size of the parts; the cup and stem are drawn in a typical position, not planned from the bones' });
        seeFlat(H.clone().add(V(0, -0.12, 0.05)), 1.3, LATERAL, 0);
      } else {
        const fl = clamp(num('kflex', 20), 0, 135);
        femur.material = mat(COL.bone, 1); femKnee.material = mat(COL.bone, 1); femKnee.renderOrder = 2; tibKnee.material = mat(COL.bone, 1); tibKnee.renderOrder = 2; fibula.material = mat(COL.bone, 1); patella.material = mat(COL.bone, 1); hipb.material = mat(COL.bone, 0.0);
        thigh.add(femKnee, patella, fcomp); shank.add(tibKnee, fibula, plate, ins, tstem);
        turnAbout(shank, J, qOf(V(1, 0, 0), fl * D2R));
        name(J.clone().add(V(-0.09, 0.0, 0.0)), 'Femoral component'); name(topT.clone().add(V(-0.1, 0.0, 0.0)), 'Tibial plate and plastic insert'); name(topT.clone().addScaledVector(TA.a, -0.08).add(V(-0.07, 0, 0)), 'Stem in the tibia');
        r.push({ label: 'Total knee replacement', value: 'The ends of the femur and the tibia are cut and capped: a metal femoral component over the end of the femur, a metal plate on the tibia with a plastic (polyethylene) insert between them, and often a plastic button on the patella' });
        r.push({ label: 'Movement shown', value: `Knee flexion ${fl.toFixed(0)}°. After a knee replacement the usual goals are full straightening and bending to about 90 degrees in the first 2 weeks and 110 degrees or more later; the targets vary with the surgeon and the person` });
        r.push({ label: 'Rehabilitation', value: 'Early walking with an aid, exercises for the quadriceps and the range of movement, swelling and pain control, and a graded return to activity; the surgeon\'s instructions come first. Pain, heat and swelling with a fever, or a calf that is swollen and tender (a possible clot) need urgent review' });
        r.push({ label: 'Not shown', value: 'The ligaments, the muscles, the cement and the sizes of the parts; the knee is drawn as a simple hinge, so it does not roll and slide as a real knee does' });
        seeFlat(J.clone().add(V(0, -0.02, 0)), 1.7, LATERAL, 0);
      }
      out = r;
    };
    move = (t) => { if (t === tNow) return; tNow = t; if (t !== undefined) { const u = 0.5 - 0.5 * Math.cos((t % 3.2) / 3.2 * Math.PI * 2); values = { ...values, flex: 120 * u, kflex: 120 * u }; } update(); };
  }

  // ================================================================================================ dislocations
  else if (mode === 'dislocation') {
    const [ub, un, lb, ln, lmU, lmL, skinU, skinL] = await Promise.all([load('upper-limb', 'bone', /^(Humerus|Scapula|Clavicle)$/), load('upper-limb', 'nerve', /^Axillary nerve$/), load('lower-limb', 'bone', /^(Femur|Hip bone|Tibia|Fibula|Patella)$/), load('lower-limb', 'nerve', /^Sciatic nerve$/), loadLm('upper-limb'), loadLm('lower-limb'), load('upper-limb', 'skin'), load('lower-limb', 'skin')]);
    for (const m of [...un, ...ln, ...skinU, ...skinL]) m.visible = false;
    const hum = ub.find((m) => m.name === 'Humerus')!, fem = lb.find((m) => m.name === 'Femur')!;
    const G = pick(lmU, 'Glenoid fossa') ?? V(-0.15, 1.35, -0.02), Hh = pick(lmU, 'Head of humerus') ?? V(-0.17, 1.35, -0.03), Hf = pick(lmL, 'Head of femur') ?? V(-0.09, 0.86, 0);
    const movS = new THREE.Group(), fixS = new THREE.Group(), movH = new THREE.Group(), fixH = new THREE.Group(); inner.add(movS, fixS, movH, fixH);
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      for (const g of [movS, fixS, movH, fixH]) g.clear();
      const which = str('joint', 'shoulder') === 'hip' ? 'hip' : 'shoulder';
      const dis = str('state', 'dislocated') === 'dislocated';
      const ph = tNow === undefined ? (dis ? 1 : 0) : 0.5 + 0.5 * Math.cos((tNow % 4) / 4 * Math.PI * 2 + Math.PI); // Play: out of the joint and back (a reduction)
      const amt = dis ? ph : tNow === undefined ? 0 : ph;
      const r: Readout[] = [];
      if (which === 'shoulder') {
        for (const m of ub) { m.material = mat(COL.bone, 1); m.renderOrder = 2; (m === hum ? movS : fixS).add(m); }
        for (const m of un) { m.visible = true; m.material = mat(COL.nerve, 1); m.renderOrder = 5; fixS.add(m); }
        for (const m of skinU) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.06); m.renderOrder = 1; fixS.add(m); }
        const off = V(-0.002, -0.014, 0.03).multiplyScalar(amt);
        movS.position.copy(off); movS.quaternion.copy(qOf(V(0, 0, 1), -0.35 * amt));
        turnAbout(movS, Hh, qOf(V(0, 0, 1), -0.35 * amt), off);
        const bank = G.clone().add(V(0.0, -0.016, 0.014)), hill = Hh.clone().add(V(-0.014, 0.006, -0.014)).add(off);
        addDot(bank, COL.mark, 0.0055 * pz()); addDot(hill, COL.zone, 0.0055 * pz());
        name(Hh.clone().add(off).add(V(-0.07, 0.05, 0.04)), dis ? 'Head of humerus, in front of and below the socket' : 'Head of humerus in the socket'); name(bank.clone().add(V(0.07, -0.04, 0.05)), 'Bankart lesion: front-lower rim of the glenoid'); name(hill.clone().add(V(-0.07, 0.0, -0.06)), 'Hill-Sachs lesion: dent in the back of the head');
        if (un.length) name(Hh.clone().add(V(0.0, -0.07, 0.0)), 'Axillary nerve (at risk)');
        r.push({ label: 'Anterior shoulder dislocation', value: dis ? 'The head of the humerus is out of the socket, in front of and below the glenoid. It is the commonest dislocation. It follows a fall on the outstretched arm or a force that takes the arm out to the side and back (abduction and external rotation)' : 'The humeral head sits in the glenoid fossa: the reduced shoulder' });
        r.push({ label: 'Lesions that go with it', value: 'A Bankart lesion (the front-lower rim of the glenoid and its labrum torn off, red dot) and a Hill-Sachs lesion (a dent in the back of the humeral head, orange dot) make the shoulder easier to dislocate again, especially in young people' });
        r.push({ label: 'Check the axillary nerve', value: 'The axillary nerve runs just under the head and can be stretched: test the feeling over the "regimental badge" patch of the outer upper arm and the contraction of the deltoid before and after the reduction, and tell the doctor' });
        r.push({ label: 'After reduction', value: 'A period in a sling for comfort, then graded range of movement and strengthening of the rotator cuff and the scapular muscles, with a return to sport after the person has strength and control. The medical team sets the time. Repeated dislocations may need surgery' });
        r.push({ label: 'Not shown', value: 'The labrum, the capsule, the rotator cuff and the biceps tendon; the size of the dislocation and the lesions are drawn, not measured' });
        seeFlat(Hh.clone().add(V(0, -0.03, 0)), 3.0, 0.5, 0);
      } else {
        for (const m of lb) { m.material = mat(COL.bone, 1); m.renderOrder = 2; (m.name === 'Hip bone' ? fixH : movH).add(m); }
        for (const m of ln) { m.visible = true; m.material = mat(COL.nerve, 1); m.renderOrder = 5; fixH.add(m); }
        for (const m of skinL) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.06); m.renderOrder = 1; fixH.add(m); }
        const q = qOf(V(0, 0, 1), 0.35 * amt).multiply(qOf(V(1, 0, 0), -0.55 * amt)).multiply(qOf(V(0, 1, 0), 0.45 * amt)); // bent, adducted and turned in
        turnAbout(movH, Hf, q, V(0.0, 0.022, -0.034).multiplyScalar(amt)); // and the head up and back out of the socket
        const hp = Hf.clone().add(V(0, 0.022, -0.034).multiplyScalar(amt));
        name(hp.clone().add(V(-0.09, 0.03, -0.06)), dis ? 'Head of femur, behind and above the socket' : 'Head of femur in the acetabulum'); if (ln.length) name(hp.clone().add(V(-0.02, -0.06, -0.1)), 'Sciatic nerve (at risk)');
        addDot(hp, COL.mark, 0.005 * pz());
        r.push({ label: 'Posterior hip dislocation', value: dis ? 'The head of the femur is out of the acetabulum, behind and above it. It is the commonest hip dislocation, from a force along the thigh with the hip bent (a car dashboard injury) or a fall. The leg lies short, bent, adducted and turned in' : 'The head of the femur sits in the acetabulum: the reduced hip' });
        r.push({ label: 'An emergency', value: 'It is an orthopaedic emergency: reduction is wanted within hours, because the blood supply to the head of the femur can be damaged (avascular necrosis). Do not move the person: get urgent help' });
        r.push({ label: 'Check the sciatic nerve', value: 'The sciatic nerve runs close behind the hip. Test ankle and toe movement and the feeling in the foot before and after the reduction (foot drop is a sign of the common peroneal part), and tell the doctor' });
        r.push({ label: 'After reduction', value: 'Weight-bearing and movement limits as the surgeon sets, then strengthening of the hip muscles and gait training. Fractures of the acetabulum or femur often go with the dislocation, so they are looked for on the X-ray' });
        r.push({ label: 'Not shown', value: 'The capsule, the muscles and the fractures that often go with it; the poses are drawn and exaggerated' });
        seeFlat(Hf.clone().add(V(0, -0.04, 0)), 2.6, LATERAL, 0);
      }
      out = r;
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ osteoporosis
  else {
    const [rad, low, sp, lmU, lmL] = await Promise.all([load('upper-limb', 'bone', /^(Radius|Ulna)$/), load('lower-limb', 'bone', /^(Femur|Hip bone)$/), load('spine', 'bone', /^Vertebra (T9|T10|T11|T12|L1|L2|L3)$/), loadLm('upper-limb'), loadLm('lower-limb')]);
    const all = [...rad, ...low, ...sp]; for (const m of all) { m.visible = true; inner.add(m); }
    const radius = rad.find((m) => m.name === 'Radius')!, femur = low.find((m) => m.name === 'Femur')!;
    const rp = pts([radius]), RA = axisOf(rp), wrist = endPoint(rp, RA.c, RA.a, 'lo', 0.018);
    const neckP = pick(lmL, 'Neck of femur') ?? V(-0.12, 0.86, 0);
    const t12 = sp.find((m) => m.name === 'Vertebra T12'), l1 = sp.find((m) => m.name === 'Vertebra L1');
    const c12 = t12 ? centroid(pts([t12])) : V(0, 1.2, -0.03), c1 = l1 ? centroid(pts([l1])) : V(0, 1.15, -0.03);
    const spineMid = c12.clone().lerp(c1, 0.5);
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const site = ['all', 'wrist', 'hip', 'spine'].includes(str('site', 'all')) ? str('site', 'all') : 'all';
      const dens = clamp(num('density', 100), 30, 100) / 100, fx = bool('fracture', false);
      const col = new THREE.Color(COL.bone).lerp(new THREE.Color(0xf4efe0), 1 - dens);
      for (const m of all) { m.material = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, transparent: true, opacity: 0.35 + 0.65 * dens, depthWrite: dens > 0.8, side: THREE.DoubleSide }); m.renderOrder = 2; }
      for (const v of [t12, l1]) if (v) { const c = centroid(pts([v])); v.scale.set(1, 1, 1); v.position.set(0, 0, 0); if (fx) { v.scale.set(1.04, 0.78, 1.0); v.position.set(c.x * -0.04, c.y * 0.22, 0); } }
      const show = (s: string) => site === 'all' || site === s;
      for (const m of rad) m.visible = show('wrist'); for (const m of low) m.visible = show('hip'); for (const m of sp) m.visible = show('spine'); // only the bones of the site chosen
      if (show('wrist')) { addDot(wrist, COL.mark, (site === 'all' ? 0.007 : 0.0035) * pz()); name(wrist.clone().add(V(-0.07, 0.02, 0.04)), 'Distal radius (Colles\' fracture)'); }
      if (show('hip')) { addDot(neckP, COL.mark, (site === 'all' ? 0.008 : 0.004) * pz()); name(neckP.clone().add(V(-0.09, 0.02, 0.03)), 'Neck of the femur (hip fracture)'); }
      if (show('spine')) { addDot(spineMid.clone().add(V(0, 0, 0.03)), COL.mark, (site === 'all' ? 0.008 : 0.004) * pz()); name(spineMid.clone().add(V(-0.08, 0.0, 0.0)), 'T12 and L1 bodies (compression fracture)'); }
      const r: Readout[] = [];
      const band = dens > 0.75 ? 'Normal bone strength' : dens > 0.5 ? 'Low bone mass (osteopenia)' : 'Osteoporosis';
      r.push({ label: 'Bone strength shown', value: `${band}. The slider is a teaching picture (the paler, thinner bone is weaker), not a measured density. On a bone density (DXA) scan the T-score compares the person with a healthy young adult: -1 or above is normal, between -1 and -2.5 is low bone mass, and -2.5 or below is osteoporosis` });
      r.push({ label: 'The three usual fragility fractures', value: 'A fragility fracture comes from a fall from standing height or less, or from none: at the distal radius (a fall on the outstretched hand: Colles\' fracture), the neck of the femur (a fall on the hip) and the vertebral body (a wedge or compression fracture of the lower thoracic and upper lumbar spine, often with little or no fall)' });
      r.push({ label: 'Who is at risk', value: 'Older age, being female after the menopause, low body weight, a parent who broke a hip, smoking, a lot of alcohol, long use of steroids, low calcium and vitamin D, and being inactive. A fall is the other half of the risk: poor balance, weak legs, poor sight, some medicines, and trip hazards' });
      r.push({ label: 'Physiotherapy', value: 'Weight-bearing and resistance exercise, balance and falls-prevention training, posture and back extensor strengthening, and safe movement: after a vertebral fracture avoid loaded spinal flexion and twisting and heavy lifting, and treat pain; medicines and diet are the doctor\'s part' });
      r.push({ label: 'Not shown', value: 'The inside of the bone (its trabeculae and the thin cortex), the fracture lines, the soft tissue; the colour and thickness are a simple picture' });
      out = r;
      const target = site === 'wrist' ? wrist : site === 'hip' ? neckP : site === 'spine' ? spineMid : V(-0.03, 0.85, 0);
      seeFlat(target, site === 'all' ? 0.34 : site === 'spine' ? 3.0 : 3.2, site === 'spine' ? LATERAL : site === 'all' ? 0 : LATERAL - 0.3, 0);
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
