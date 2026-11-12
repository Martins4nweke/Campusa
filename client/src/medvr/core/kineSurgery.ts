// Surgery on the real atlas bones of the right leg (stage 106b): amputation levels and the stump lever, high tibial osteotomy,
// arthrodesis (fusion) positions, the Ilizarov ring fixator, and casts, external fixators and skeletal traction.
//   mode 'amputation'   the leg cut at a chosen level (Syme, below-knee short, standard and long, knee disarticulation, above-knee long and short), with the
//                       socket, the pylon and the foot, and the stump lever (the length of bone that works the prosthesis).
//   mode 'hto'          a high tibial osteotomy: a leg with a varus knee, the cut below the knee and the opening wedge, and where the load line crosses the knee.
//   mode 'arthrodesis'  a hip, knee or ankle fused in the position usually advised, with a slider for how far a fusion can be off.
//   mode 'ilizarov'     the ring fixator on the tibia: rings, tensioned wires and rods, the bone cut and lengthened by 1 mm a day with new bone in the gap.
//   mode 'immobilise'   a below-knee cast, an external fixator with pins and a bar, and skeletal traction with a pin through the femur and a weight.
// The cuts, the devices, the angles and the gaps are drawn and exaggerated; the levels, positions, rates and times are teaching values, said on screen.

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



export async function buildSurgery(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'amputation');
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

  // ------------------------------------------------------------------------------------------------ the right leg, shared by every mode
  const [bones, skin, lm] = await Promise.all([load('lower-limb', 'bone'), load('lower-limb', 'skin'), loadLm('lower-limb')]);
  const by = (n: string) => bones.find((m) => m.name === n)!;
  const femur = by('Femur'), tibia = by('Tibia'), fibula = by('Fibula'), patella = by('Patella'), hipb = by('Hip bone');
  const foot = bones.filter((m) => !['Femur', 'Tibia', 'Fibula', 'Patella', 'Hip bone'].includes(m.name));
  for (const m of [...bones, ...skin]) m.visible = false;
  const fp = pts([femur]), FA = axisOf(fp), FR = range(fp, FA.a, FA.c);
  const tp = pts([tibia]), TA = axisOf(tp), TR = range(tp, TA.a, TA.c), TL = TR.hi - TR.lo;
  const fpts = pts(foot);
  const sec = (ps: THREE.Vector3[], c: THREE.Vector3, a: THREE.Vector3, s: number) => { const sel = ps.filter((p) => Math.abs(p.clone().sub(c).dot(a) - s) < 0.006); return sel.length ? centroid(sel) : c.clone().addScaledVector(a, s); };
  const H = pick(lm, 'Head of femur') ?? V(-0.09, 0.86, 0);
  const TOP = sec(tp, TA.c, TA.a, TR.hi - 0.012);
  const mm1 = pick(lm, 'Medial malleolus'), lm1 = pick(lm, 'Lateral malleolus');
  const ANK = mm1 && lm1 ? mm1.clone().lerp(lm1, 0.5) : sec(tp, TA.c, TA.a, TR.lo + 0.015);
  const KNEE = sec(fp, FA.c, FA.a, FR.lo + 0.02);
  let fy0 = Infinity, fy1 = -Infinity, fz0 = Infinity, fz1 = -Infinity, fx0 = Infinity, fx1 = -Infinity;
  for (const p of fpts) { fy0 = Math.min(fy0, p.y); fy1 = Math.max(fy1, p.y); fz0 = Math.min(fz0, p.z); fz1 = Math.max(fz1, p.z); fx0 = Math.min(fx0, p.x); fx1 = Math.max(fx1, p.x); }
  const frus = (a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, color: number, o = 0.9, open = false) => { const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 28, 1, open), mat(color, o)); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); m.renderOrder = 5; return m; };
  const box = (c: THREE.Vector3, sx: number, sy: number, sz: number, color: number, o = 0.95) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(color, o)); m.position.copy(c); m.renderOrder = 6; return m; };
  const showSkin = (g: THREE.Group, o: number) => { for (const m of skin) { m.visible = bool('skin', false); m.material = mat(COL.skin, o); m.renderOrder = 1; g.add(m); } };
  const bonesMat = (list: Mesh[], o = 1, c = COL.bone) => { for (const m of list) { m.visible = true; m.material = mat(c, o); m.renderOrder = 2; } };
  const pad = (v: number) => v.toFixed(0);

  // ================================================================================================ amputation levels and the stump lever
  if (mode === 'amputation') {
    type Lv = { lab: string; bone: 'tibia' | 'femur' | 'none' | 'ankle'; f: number };
    const LV: Record<string, Lv> = {
      syme: { lab: 'Ankle disarticulation (Syme)', bone: 'ankle', f: 1 },
      bk_short: { lab: 'Short below-knee', bone: 'tibia', f: 0.22 },
      bk: { lab: 'Below-knee (standard)', bone: 'tibia', f: 0.45 },
      bk_long: { lab: 'Long below-knee', bone: 'tibia', f: 0.7 },
      knee: { lab: 'Knee disarticulation', bone: 'none', f: 1 },
      ak_long: { lab: 'Long above-knee', bone: 'femur', f: 0.78 },
      ak: { lab: 'Above-knee (standard)', bone: 'femur', f: 0.55 },
      ak_short: { lab: 'Short above-knee', bone: 'femur', f: 0.3 },
    };
    const TXT: Record<string, string> = {
      syme: 'The foot is taken off through the ankle and the heel pad is kept, so the end of the stump can take some weight. The stump is long, but there is little room under it for an artificial foot, so the fitting is bulky',
      bk_short: 'The tibia is cut a short way below the knee. There is little bone to hold the socket and a short lever to control it, so the fit is harder and the stump can slip out of the socket on bending the knee',
      bk: 'The tibia is cut about a third to a half of the way down. The knee is kept, so the hamstrings and quadriceps still work it. This is the level that is usually wanted when the leg can be saved to here',
      bk_long: 'A long tibial stump has a long lever but the skin and muscle over the end are thin and the blood supply is poorer, so it heals less well and leaves little room for the pylon and foot',
      knee: 'The leg is taken off through the knee joint, the whole femur is kept and its wide end takes some weight. The long thigh lever gives good control, but the knee joint of the prosthesis sits lower than the other knee',
      ak_long: 'The femur is cut low in the thigh. A long thigh lever controls the socket well, but a very long stump leaves little room for a prosthetic knee',
      ak: 'The femur is cut about the middle. The knee is lost so the prosthesis has its own knee, and walking costs more energy than with a below-knee limb',
      ak_short: 'Only a short length of femur is left. The short lever is hard to control, the stump tends to flex and abduct, and the socket has to take much more of its hold from the pelvis',
    };
    const lvKey = () => (LV[str('level', 'bk')] ? str('level', 'bk') : 'bk');
    const cache = new Map<string, { keep: Mesh[]; gone: Mesh[]; E: THREE.Vector3; J: THREE.Vector3; cutS: number }>();
    const parts = (k: string) => {
      let v = cache.get(k); if (v) return v;
      const L = LV[k]; const keep: Mesh[] = [hipb, femur, patella], gone: Mesh[] = [];
      let E = ANK.clone(), J = TOP.clone(), cutS = 0;
      if (L.bone === 'ankle') { keep.push(tibia, fibula); gone.push(...foot); E = ANK.clone(); }
      else if (L.bone === 'tibia') {
        cutS = TR.hi - L.f * TL; const q = TA.c.clone().addScaledVector(TA.a, cutS);
        keep.push(clip(tibia, TA.a, q, 1), clip(fibula, TA.a, q, 1)); gone.push(clip(tibia, TA.a, q, -1), clip(fibula, TA.a, q, -1), ...foot);
        E = sec(tp, TA.c, TA.a, cutS);
      } else if (L.bone === 'none') { gone.push(tibia, fibula, ...foot); E = KNEE.clone(); J = H.clone(); }
      else {
        cutS = FR.hi - L.f * (FR.hi - FR.lo); const q = FA.c.clone().addScaledVector(FA.a, cutS);
        keep.splice(1, 2, clip(femur, FA.a, q, 1)); gone.push(clip(femur, FA.a, q, -1), patella, tibia, fibula, ...foot);
        E = sec(fp, FA.c, FA.a, cutS); J = H.clone();
      }
      v = { keep, gone, E, J, cutS }; cache.set(k, v); return v;
    };
    const gP = new THREE.Group(), gK = new THREE.Group(), gG = new THREE.Group(), gL = new THREE.Group(); inner.add(gK, gG, gP, gL);
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      for (const g of [gP, gK, gG, gL]) g.clear();
      const KEYS = Object.keys(LV); const k = tNow !== undefined ? KEYS[Math.floor(tNow / 1.6) % KEYS.length] : lvKey(), L = LV[k], P = parts(k); // Play: the levels in turn
      showSkin(gG, 0.05);
      for (const m of P.gone) { m.visible = bool('ghost', true); m.material = mat(0x94a3b8, 0.13); m.renderOrder = 1; gG.add(m); }
      bonesMat(P.keep); for (const m of P.keep) gK.add(m);
      const pro = bool('prosthesis', true), below = L.bone === 'tibia' || L.bone === 'ankle';
      const ftop = V(ANK.x, fy0 + 0.03, ANK.z), fbot = V(ANK.x, fy0 + 0.017, (fz0 + fz1) / 2 + 0.03);
      if (pro) {
        const dir = below ? TA.a : FA.a;
        if (below) {
          const a = TOP.clone().addScaledVector(TA.a, 0.03), b = P.E.clone().addScaledVector(TA.a, L.bone === 'ankle' ? -0.035 : -0.03);
          gP.add(frus(a, b, 0.052, 0.04, cup, 0.35));
          if (L.bone !== 'ankle') gP.add(cyl(b, ftop, 0.011, metal));
          gP.add(box(fbot, 0.08, 0.03, 0.21, 0x475569));
          name(P.E.clone().add(V(0.09, -0.02, 0)), 'Socket'); if (L.bone !== 'ankle') name(P.E.clone().add(V(0.09, -0.12, 0)), 'Pylon'); name(fbot.clone().add(V(0.09, 0.02, 0.0)), 'Prosthetic foot');
        } else {
          const a = L.bone === 'none' ? KNEE.clone().addScaledVector(FA.a, 0.21) : FA.c.clone().addScaledVector(FA.a, FR.hi - 0.06);
          const b = L.bone === 'none' ? KNEE.clone().addScaledVector(FA.a, -0.02) : P.E.clone().addScaledVector(FA.a, -0.04);
          gP.add(frus(a, b, L.bone === 'none' ? 0.075 : 0.085, L.bone === 'none' ? 0.06 : 0.06, cup, 0.35));
          const kn = KNEE.clone().add(V(0, -0.04, 0));
          const kc = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 24), mat(metal, 1)); kc.rotation.z = Math.PI / 2; kc.position.copy(kn); kc.renderOrder = 6; gP.add(kc);
          if (b.y > kn.y + 0.01) gP.add(cyl(b, kn, 0.012, metal));
          gP.add(cyl(kn, ftop, 0.011, metal)); gP.add(box(fbot, 0.08, 0.03, 0.21, 0x475569));
          name(b.clone().add(V(0.1, 0.0, 0)), 'Socket'); name(kn.clone().add(V(0.1, 0, 0)), 'Prosthetic knee'); name(fbot.clone().add(V(0.09, 0.02, 0.0)), 'Prosthetic foot');
        }
        void dir;
      }
      // the stump lever: from the joint the muscles still work, to the cut end of the bone
      const lever = P.J.distanceTo(P.E) * 100;
      const ref = 15, force = clamp(0.035 * ref / Math.max(lever, 4), 0.01, 0.16);
      gL.add(cyl(P.J, P.E, 0.0032, COL.arrow, 1));
      const ar = arrows[0]; ar.set(P.E.clone().add(V(0, 0, -0.01)), V(0, 0, 1), force * pz(), 0.0035);
      addDot(P.E, COL.mark, 0.0075 * pz()); addDot(P.J, COL.arrow, 0.007);
      name(P.E.clone().add(V(-0.1, 0.0, 0.0)), 'Cut end of the bone'); name(P.J.clone().add(V(-0.1, 0.0, 0.0)), below ? 'Knee (joint worked by the stump)' : 'Hip (joint worked by the stump)');
      const r: Readout[] = [];
      r.push({ label: L.lab, value: TXT[k] });
      const boneLab = L.bone === 'tibia' ? `about ${pad(L.f * 100)} per cent of the tibia is left` : L.bone === 'femur' ? `about ${pad(L.f * 100)} per cent of the femur is left` : L.bone === 'ankle' ? 'the whole tibia and fibula are left' : 'the whole femur is left';
      r.push({ label: 'Stump lever shown', value: `${lever.toFixed(0)} cm from ${below ? 'the knee' : 'the hip'} to the end of the bone; ${boneLab}. The lever is the length of bone the muscles can use to move the socket and the limb` });
      r.push({ label: 'Why length matters', value: 'To steer the prosthesis the stump pushes on the socket. For the same turning effect the push needed is the turning effect divided by the lever, so a stump half as long needs about twice the push (the arrow is drawn longer as the stump gets shorter). A short stump also gives less bone and skin to hold the socket' });
      r.push({ label: 'Walking cost', value: 'In general, the higher the level the more energy walking takes, because more joints and muscles are lost and the prosthesis must replace them. Keeping the knee is one of the largest gains' });
      r.push({ label: 'Not shown', value: 'The muscles, skin flaps and padding over the end of the bone, the nerve ends (neuromas), the liner and suspension, the real shape of the socket and the true length at which each level is defined; the cut levels and the socket are drawn to teach the idea' });
      out = r;
      const FL = V(ANK.x, fy0, ANK.z); if (below) seeFlat(TOP.clone().lerp(FL, 0.5), 1.0, 0.45, 0); else seeFlat(H.clone().lerp(FL, 0.5), 0.56, 0.45, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ high tibial osteotomy
  else if (mode === 'hto') {
    const shankG = new THREE.Group(), hingeG = new THREE.Group(), fixedG = new THREE.Group(), topG = new THREE.Group(); inner.add(fixedG, shankG, topG); shankG.add(hingeG);
    const cutS = TR.hi - 0.055; // a cut below the tibial tuberosity, across the bone
    const cq = TA.c.clone().addScaledVector(TA.a, cutS);
    const prox = clip(tibia, TA.a, cq, 1), dist = clip(tibia, TA.a, cq, -1), fibP = clip(fibula, TA.a, cq, 1), fibD = clip(fibula, TA.a, cq, -1);
    const sp = pts([prox]).filter((p) => Math.abs(p.clone().sub(cq).dot(TA.a)) < 0.004);
    let xmin = Infinity, xmax = -Infinity; for (const p of sp) { xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x); }
    const hinge = V(xmin, cq.y, centroid(sp).z); // the lateral cortex is left whole as the hinge
    const topPts = tp.filter((p) => p.clone().sub(TA.c).dot(TA.a) > TR.hi - 0.014);
    let px0 = Infinity, px1 = -Infinity; for (const p of topPts) { px0 = Math.min(px0, p.x); px1 = Math.max(px1, p.x); }
    const tlev = TOP.clone(); // the tibial plateau
    const medE = V(px1, TOP.y, TOP.z), latE = V(px0, TOP.y, TOP.z);
    const tf = (varus: number, corr: number) => { // positions of the plateau edges and the ankle after the varus and the correction
      const q1 = qOf(V(0, 0, 1), varus * D2R), q2 = qOf(V(0, 0, 1), -corr * D2R);
      const place = (p: THREE.Vector3, inDist: boolean) => { let r = p.clone(); if (inDist) r = r.sub(hinge).applyQuaternion(q2).add(hinge); return r.sub(tlev).applyQuaternion(q1).add(tlev); };
      return { med: place(medE, false), lat: place(latE, false), ank: place(ANK, true), place };
    };
    const crossPct = (varus: number, corr: number) => { // where the line from the hip to the ankle crosses the plateau, from the medial edge
      const T = tf(varus, corr), d = T.ank.clone().sub(H); const e = T.lat.clone().sub(T.med);
      const det = d.x * (-e.y) - d.y * (-e.x); if (Math.abs(det) < 1e-9) return 50;
      const w = T.med.clone().sub(H); const t = (w.x * (-e.y) - w.y * (-e.x)) / det; const u = (d.x * w.y - d.y * w.x) / det;
      void t; return u * 100;
    };
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      for (const g of [shankG, hingeG, fixedG, topG]) g.clear(); shankG.add(hingeG);
      showSkin(fixedG, 0.05);
      let varus = clamp(num('varus', 8), 0, 14), corr = clamp(num('correction', 10), 0, 16);
      if (tNow !== undefined) corr = 16 * smooth((Math.sin(tNow * 0.9 - Math.PI / 2) + 1) / 2); // Play: the wedge is opened a little at a time
      const q1 = qOf(V(0, 0, 1), varus * D2R), q2 = qOf(V(0, 0, 1), -corr * D2R);
      shankG.quaternion.copy(q1); shankG.position.copy(tlev).sub(tlev.clone().applyQuaternion(q1));
      turnAbout(hingeG, hinge, q2);
      bonesMat([femur, hipb, patella]); for (const m of [femur, hipb, patella]) fixedG.add(m);
      bonesMat([prox, fibP]); shankG.add(prox, fibP); bonesMat([dist, fibD]); hingeG.add(dist, fibD);
      bonesMat(foot); for (const m of foot) hingeG.add(m);
      // the plate and screws on the medial side
      const gap = (xmax - xmin) * Math.tan(corr * D2R);
      const xm = xmax + 0.004;
      const plU = box(V(xm, cq.y + 0.012 - gap / 2, hinge.z + 0.01), 0.004, 0.09 + gap, 0.017, metal);
      shankG.add(plU);
      const plD = box(V(xm, cq.y - 0.044, hinge.z + 0.01), 0.004, 0.07, 0.017, metal); hingeG.add(plD);
      for (const dy of [0.03, 0.012, -0.006]) { const s = cyl(V(xm, cq.y + 0.02 + dy - gap / 2, hinge.z + 0.01), V(xm - 0.03, cq.y + 0.02 + dy - gap / 2, hinge.z + 0.01), 0.0024, metal); s.quaternion.setFromUnitVectors(V(0, 1, 0), V(-1, 0, 0)); shankG.add(s); }
      for (const dy of [-0.03, -0.055]) { const s = cyl(V(xm, cq.y + dy, hinge.z + 0.01), V(xm - 0.03, cq.y + dy, hinge.z + 0.01), 0.0024, metal); s.quaternion.setFromUnitVectors(V(0, 1, 0), V(-1, 0, 0)); hingeG.add(s); }
      // the load line (mechanical axis) and the plateau
      const T = tf(varus, corr); const pct = crossPct(varus, corr);
      topG.add(cyl(H, T.ank, 0.0022, COL.force, 1));
      topG.add(cyl(T.med, T.lat, 0.0022, 0x0f172a, 1));
      const tgt = T.med.clone().lerp(T.lat, 0.62);
      addDot(tgt, COL.arrow, 0.0062); addDot(T.med.clone().lerp(T.lat, clamp(pct / 100, -0.2, 1.2)), COL.mark, 0.0065 * pz());
      name(H.clone().add(V(-0.1, 0, 0)), 'Hip centre'); name(T.ank.clone().add(V(0.1, 0.0, 0)), 'Ankle centre'); name(hinge.clone().add(V(-0.1, 0.0, 0)), 'Lateral hinge'); name(V(xm + 0.09, cq.y - gap, hinge.z), 'Medial plate');
      name(tgt.clone().add(V(0.1, 0.03, 0)), 'Target point (about 62%)'); name(T.med.clone().lerp(T.lat, clamp(pct / 100, -0.2, 1.2)).add(V(0.12, -0.0, 0)), 'Where the load line crosses');
      // the correction that would bring the line to the target
      let best = 0, bd = 1e9; for (let c = 0; c <= 20; c += 0.25) { const d = Math.abs(crossPct(varus, c) - 62); if (d < bd) { bd = d; best = c; } }
      const state = pct < 50 ? 'still on the medial side of the middle of the joint: the knee is still loaded mainly on its inner side' : pct <= 70 ? 'close to the target, a little outside the middle of the joint' : 'past the target: the outer side of the knee now takes too much and the leg has been over-corrected into valgus';
      const r: Readout[] = [];
      r.push({ label: 'High tibial osteotomy (opening wedge)', value: 'The tibia is cut across just below the knee and opened on the inner side like a hinge, keeping the outer cortex whole, and held with a plate and screws. This tilts the lower leg out of varus (bow-legged) and moves the load line off the worn inner (medial) side of the knee. It is used for younger, active people with wear mostly on one side' });
      r.push({ label: 'Varus and correction shown', value: `${varus.toFixed(0)} degrees of varus shown at the knee and ${corr.toFixed(0)} degrees of opening (sliders). The wedge opens about ${(gap * 1000).toFixed(0)} mm on the inner side at this width of bone. The wedge is drawn larger than usual so it can be seen` });
      r.push({ label: 'Where the load line falls', value: `The line from the centre of the hip to the centre of the ankle crosses the top of the tibia ${pct.toFixed(0)} per cent of the way from the inner edge (0) to the outer edge (100), ${state}. A target near 62 per cent of the width, just outside the middle, is often taught (the Fujisawa point). With this model about ${best.toFixed(1)} degrees of opening would reach it` });
      r.push({ label: 'After the operation', value: 'The wedge is slow to fill with bone, so weight-bearing is brought on in steps set by the surgeon; knee range is usually started early. Watch for pain or swelling in the calf (clot), signs of infection, loss of the correction, a slow union, and for the patella sitting lower after the operation' });
      r.push({ label: 'Not shown', value: 'The bone graft or filler in the wedge, the exact cut plane (it is oblique in surgery), the soft tissues, the fibula (drawn cut here only so the parts can move; it is left whole in the operation) and the true size of the angle for each person, which is planned from long leg standing X-rays' });
      out = r;
      seeFlat(TOP.clone().add(V(0, -0.12, 0)), 1.15, 0, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ arthrodesis (joint fusion) positions
  else if (mode === 'arthrodesis') {
    type Jn = { lab: string; lo: number; hi: number; min: number; max: number };
    const JN: Record<string, Jn> = {
      hip: { lab: 'Hip', lo: 20, hi: 30, min: 0, max: 60 },
      knee: { lab: 'Knee', lo: 5, hi: 15, min: -5, max: 60 },
      ankle: { lab: 'Ankle', lo: -5, hi: 5, min: -20, max: 30 },
    };
    const fixedG = new THREE.Group(), movG = new THREE.Group(), gG = new THREE.Group(); inner.add(fixedG, movG, gG);
    const jOf = () => (JN[str('joint', 'knee')] ? str('joint', 'knee') : 'knee');
    update = () => {
      clearDyn(); hideArrows(); hideNames(); for (const g of [fixedG, movG, gG]) g.clear();
      const j = jOf(), S = JN[j];
      let pos = clamp(num('pos', 20), S.min, S.max);
      if (tNow !== undefined) pos = S.min + (S.max - S.min) * smooth((Math.sin(tNow * 0.8 - Math.PI / 2) + 1) / 2); // Play: the position is swept across its range
      const mid = (S.lo + S.hi) / 2, ok = pos >= S.lo - 0.01 && pos <= S.hi + 0.01;
      showSkin(gG, 0.05);
      let J: THREE.Vector3, q: THREE.Quaternion, still: Mesh[], moving: Mesh[], d0: THREE.Vector3, sgn: number;
      if (j === 'hip') { J = H.clone(); sgn = -1; still = [hipb]; moving = [femur, patella, tibia, fibula, ...foot]; d0 = V(0, -1, 0); }
      else if (j === 'knee') { J = TOP.clone().add(V(0, 0.012, 0)); sgn = 1; still = [hipb, femur, patella]; moving = [tibia, fibula, ...foot]; d0 = V(0, -1, 0); }
      else { J = ANK.clone(); sgn = 1; still = [hipb, femur, patella, tibia, fibula]; moving = foot; d0 = V(0, 0, 1); }
      q = qOf(V(1, 0, 0), sgn * pos * D2R);
      bonesMat(still); bonesMat(moving); for (const m of still) fixedG.add(m); for (const m of moving) movG.add(m);
      turnAbout(movG, J, q);
      // the fusion: new bone bridging the joint
      const fus = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat(ok ? 0x86efac : 0xfca5a5, 0.55)); fus.scale.set(0.036, 0.03, 0.036); fus.position.copy(J); fus.renderOrder = 4; gG.add(fus);
      // the recommended range drawn as an arc of dots, and where the joint is now
      const R = j === 'ankle' ? 0.13 : 0.16;
      const at = (deg: number) => J.clone().add(d0.clone().multiplyScalar(R).applyQuaternion(qOf(V(1, 0, 0), sgn * deg * D2R)));
      for (let d = S.lo; d <= S.hi + 0.01; d += (S.hi - S.lo) / 6) addDot(at(d), COL.arrow, 0.005);
      addDot(at(pos), ok ? COL.arrow : COL.mark, 0.0065 * pz());
      gG.add(cyl(J, at(pos), 0.0016, ok ? COL.arrow : COL.mark, 0.9));
      name(J.clone().add(V(0.0, 0.05, 0.07)), 'Fused joint'); name(at(mid).clone().add(V(0, 0.0, 0.04)), 'Recommended position');
      const T: Record<string, string> = {
        hip: 'The femoral head is fused to the pelvis. This is now uncommon: it is kept for a young, heavy worker with a hip destroyed by infection or injury where a replacement would not last. The pelvis, lower back and the knee and ankle take over the lost movement and can become painful over the years',
        knee: 'The femur and tibia are fused. Used when a replacement has failed or cannot be done (deep infection, loss of the extensor mechanism, a young heavy worker). The leg is stiff, so the person walks on a straight, rigid limb and sitting and stairs are difficult',
        ankle: 'The tibia and talus are fused. It takes away the pain of a worn or unstable ankle, and gait is quite good, as the foot, subtalar and midfoot joints take over some of the movement, but they wear faster over time',
      };
      const P: Record<string, string> = {
        hip: 'about 20 to 30 degrees of flexion, no sideways tilt (neutral abduction) and neutral to slight outward rotation: enough bend to sit and to keep the leg level with the other, not so much that the trunk is thrown forward',
        knee: 'about 5 to 15 degrees of flexion (often with a few degrees of valgus, as in the normal knee): the leg swings clear of the floor and the person can sit, without the leg being short',
        ankle: 'the foot at about a right angle to the leg (neutral flexion), a few degrees of heel valgus and slight outward rotation, so the sole lies flat and the heel can take the load',
      };
      const BAD_LO: Record<string, string> = { hip: 'Too straight a hip: the person cannot sit comfortably, and the lower back arches to bring the leg level', knee: 'Too straight a knee: the leg is long and stiff, so the person has to hitch the pelvis or swing the leg round to clear the ground, and it will not fit in a car seat', ankle: 'Foot tilted up (dorsiflexed): the heel takes too much load and the forefoot is lifted off the ground' };
      const BAD_HI: Record<string, string> = { hip: 'Too much flexion: the trunk leans forward in standing, the lumbar spine over-arches, and the leg looks shorter and the knee is overloaded', knee: 'Too much flexion: the leg is short, the quadriceps and the other knee are overworked, and a limp results', ankle: 'Foot pointing down (plantarflexed): the person walks on the toes, the knee is thrown back (recurvatum) and there is pain in the knee and the lumbar spine' };
      const r: Readout[] = [];
      r.push({ label: `${S.lab} arthrodesis`, value: T[j] });
      r.push({ label: 'The position it is fused in', value: `${P[j]}. The green dots mark that range and the red or green dot is where the joint is set now` });
      r.push({ label: 'Position set', value: `${pos.toFixed(0)} degrees (${j === 'ankle' ? 'negative is the foot tilted up, positive is pointing down' : 'flexion'}). ${ok ? 'This is inside the usual range' : pos < S.lo ? BAD_LO[j] : BAD_HI[j]}` });
      r.push({ label: 'What the therapist watches', value: 'A fusion cannot be moved, so the joints above and below take extra strain: assess the lower back, the neighbouring joints, leg length (a shoe raise may be needed) and the gait. Check the union on X-ray, and watch for infection and for pain in the next joints over the following years' });
      r.push({ label: 'Not shown', value: 'The fixation (plates, screws, nail or frame), the bone graft, the shape of the cut surfaces and the true range advised, which differs between surgeons and between people; the fusion mass is drawn as a ball' });
      out = r;
      seeFlat(J.clone().add(V(0, j === 'ankle' ? 0 : -0.15, j === 'ankle' ? 0.05 : 0.0)), j === 'ankle' ? 1.6 : 0.85, LATERAL, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ the Ilizarov ring fixator
  else if (mode === 'ilizarov') {
    const topS = TR.hi - 0.19; // the cut (corticotomy)
    const cq = TA.c.clone().addScaledVector(TA.a, topS);
    const tP = clip(tibia, TA.a, cq, 1), tD = clip(tibia, TA.a, cq, -1), fP = clip(fibula, TA.a, cq, 1), fD = clip(fibula, TA.a, cq, -1);
    const cc = sec(tp, TA.c, TA.a, topS);
    const stat = new THREE.Group(), movG = new THREE.Group(), ctx = new THREE.Group(); inner.add(ctx, stat, movG);
    update = () => {
      clearDyn(); hideArrows(); hideNames(); for (const g of [stat, movG, ctx]) g.clear();
      const rate = clamp(num('rate', 1), 0.25, 1.5), tgt = clamp(num('length', 30), 5, 60);
      const LAT = 7, dist = tgt / rate, cons = Math.round(dist * 2), end = LAT + dist + cons;
      let day = clamp(num('day', 40), 0, 220);
      if (tNow !== undefined) day = (tNow * 14) % (end + 20); // Play: the weeks go by
      const gap = clamp((day - LAT) * rate, 0, tgt) / 1000;
      const phase = day < LAT ? 'Latency (waiting for the first healing)' : day < LAT + dist ? 'Distraction (lengthening)' : day < end ? 'Consolidation (the new bone hardens)' : 'Frame removal and rehabilitation';
      showSkin(ctx, 0.05);
      bonesMat([femur, hipb, patella, tP, fP]); bonesMat([tD, fD]); bonesMat(foot);
      for (const m of [femur, hipb, patella]) ctx.add(m); stat.add(tP, fP); movG.add(tD, fD); for (const m of foot) movG.add(m);
      movG.position.copy(TA.a).multiplyScalar(-gap);
      // the new bone in the gap (the regenerate): thin and pale at first, then solid
      if (gap > 0.0004) {
        const stage = day < LAT + dist ? 0 : day < LAT + dist + cons * 0.5 ? 1 : 2;
        const col = [0xc4b5fd, 0xe8dcb5, 0xe5e0d2][stage];
        const regen = frus(cc, cc.clone().addScaledVector(TA.a, -gap), 0.0105, 0.0105, col, 0.95); regen.renderOrder = 4; stat.add(regen);
        const fc = sec(pts([fibula]), pts([fibula]).reduce((s, p) => s.add(p), V()).multiplyScalar(1 / pts([fibula]).length), TA.a, topS);
        void fc;
      }
      // rings, wires and rods
      const ringR = 0.072, ringAtS = (s: number) => TA.c.clone().addScaledVector(TA.a, s);
      const cen = (s: number) => sec(tp, TA.c, TA.a, s);
      const pa = [TR.hi - 0.075, TR.hi - 0.13], da = [TR.hi - 0.25, TR.hi - 0.31];
      const wireDirs = [V(1, 0, 0), V(0.5, 0, 0.8660254)];
      const mk = (s: number, g: THREE.Group, off: THREE.Vector3) => {
        const c = cen(s).add(off);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.0026, 8, 48), mat(0x64748b, 1)); ring.position.copy(c); ring.quaternion.setFromUnitVectors(V(0, 0, 1), TA.a.clone().normalize()); ring.renderOrder = 6; g.add(ring);
        for (const w of wireDirs) { const wd = w.clone().sub(TA.a.clone().multiplyScalar(w.dot(TA.a))).normalize(); const wr = cyl(c.clone().addScaledVector(wd, -ringR), c.clone().addScaledVector(wd, ringR), 0.0009, 0xf8fafc, 1); wr.renderOrder = 7; g.add(wr); }
        return c;
      };
      const p0 = mk(pa[0], stat, V()), p1 = mk(pa[1], stat, V()), d0 = mk(da[0], movG, V()), d1 = mk(da[1], movG, V());
      const rodTop = p0.clone().addScaledVector(TA.a, 0.012), rodBot = d1.clone().addScaledVector(TA.a, -gap - 0.012);
      const side = perpTo(TA.a), side2 = TA.a.clone().cross(side).normalize();
      for (const dd of [side, side.clone().negate(), side2, side2.clone().negate()]) { const o = dd.clone().multiplyScalar(ringR * 0.9); const rd = cyl(rodTop.clone().add(o), rodBot.clone().add(o), 0.0032, 0x94a3b8, 1); rd.renderOrder = 6; stat.add(rd); }
      addDot(cc, COL.mark, 0.005 * pz());
      name(p0.clone().add(V(0.09, 0.02, 0)), 'Ring (fixed to the upper bone)'); name(d0.clone().add(V(0.09, -gap, 0)), 'Ring (moves with the lower bone)'); name(cc.clone().add(V(-0.1, 0.0, 0)), 'Cut in the bone (corticotomy)');
      if (gap > 0.0004) name(cc.clone().addScaledVector(TA.a, -gap / 2).add(V(0.1, -0.05, 0)), 'New bone forming');
      name(d1.clone().add(V(-0.09, -gap - 0.01, 0)), 'Tensioned wires'); name(rodTop.clone().add(V(0.0, 0.0, 0.1)), 'Rods (turned to lengthen)');
      const r: Readout[] = [];
      r.push({ label: 'Ilizarov ring fixator', value: 'Rings are fixed to the bone above and below the break with thin tensioned wires (and sometimes half-pins) crossing through the bone, and the rings are joined by threaded rods. The frame holds the bone but allows small movement and, by turning the nuts on the rods, allows the bone to be moved: lengthened, shortened, straightened or compressed' });
      r.push({ label: 'Day shown', value: `Day ${day.toFixed(0)}: ${phase}. About ${LAT} days of latency, then the bone is pulled apart at about ${rate.toFixed(2)} mm a day (in small steps, often four a day) for ${dist.toFixed(0)} days to lengthen ${tgt.toFixed(0)} mm, then a consolidation phase here taken as about twice as long (${cons} days) while the new bone hardens. These are teaching times; the true times vary with age, bone, blood supply and the problem treated` });
      r.push({ label: 'Lengthened so far', value: `${(gap * 1000).toFixed(0)} mm of ${tgt.toFixed(0)} mm. New bone grows in the gap between the cut ends (distraction osteogenesis) as long as the rate is steady: too fast and the new bone is poor or does not form, too slow and the cut ends fuse early` });
      r.push({ label: 'What the therapist watches', value: 'Keep the knee and ankle moving and the muscles working through the frame, as stiffness, contracture and foot drop are common; teach pin site care (redness, discharge, pain are early signs of infection); watch for nerve and vessel symptoms, and follow the weight-bearing the surgeon sets' });
      r.push({ label: 'Not shown', value: 'The skin and soft tissue, the half-pins, the foot plate and the wires drawn at their real number and tension; the fibula is shown cut and lengthened with the tibia only to keep the picture simple, the frame is drawn with two rings on each side and the new bone as a plain cylinder' });
      out = r;
      seeFlat(cen(TR.hi - 0.19), 0.85, 0, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ casts, external fixators and skeletal traction
  else if (mode === 'immobilise') {
    const stat = new THREE.Group(), movG = new THREE.Group(), ctx = new THREE.Group(), dv = new THREE.Group(); inner.add(ctx, stat, movG, dv);
    const kind = () => (['cast', 'exfix', 'traction'].includes(str('device', 'cast')) ? str('device', 'cast') : 'cast');
    const mid = TR.hi - 0.19, cq = TA.c.clone().addScaledVector(TA.a, mid);
    const tP = clip(tibia, TA.a, cq, 1), tD = clip(tibia, TA.a, cq, -1), fP = clip(fibula, TA.a, cq, 1), fD = clip(fibula, TA.a, cq, -1);
    const fmid = FR.hi - 0.5 * (FR.hi - FR.lo), fq = FA.c.clone().addScaledVector(FA.a, fmid);
    const feP = clip(femur, FA.a, fq, 1), feD = clip(femur, FA.a, fq, -1);
    update = () => {
      clearDyn(); hideArrows(); hideNames(); for (const g of [stat, movG, ctx, dv]) g.clear();
      const dev = kind(); const r: Readout[] = [];
      showSkin(ctx, 0.06);
      if (dev === 'cast') {
        const long = str('cast', 'below') === 'long';
        bonesMat([femur, hipb, patella, tibia, fibula]); for (const m of [femur, hipb, patella, tibia, fibula]) stat.add(m); bonesMat(foot); for (const m of foot) stat.add(m);
        const a = long ? FA.c.clone().addScaledVector(FA.a, FR.hi - 0.25) : TOP.clone().addScaledVector(TA.a, -0.03);
        const b = ANK.clone().addScaledVector(TA.a, -0.02);
        dv.add(frus(a, b, long ? 0.075 : 0.06, 0.045, 0xe0f2fe, 0.32));
        const ftop = V((fx0 + fx1) / 2, (fy0 + fy1) / 2 + 0.005, (fz0 + fz1) / 2);
        dv.add(box(ftop, 0.1, 0.075, fz1 - fz0 + 0.02, 0xe0f2fe, 0.32));
        addDot(sec(tp, TA.c, TA.a, mid), COL.mark, 0.0065 * pz());
        addDot(TOP.clone(), COL.arrow, 0.005); addDot(ANK.clone(), COL.arrow, 0.005);
        name(sec(tp, TA.c, TA.a, mid).add(V(-0.1, 0, 0)), 'Fracture of the tibial shaft'); name(a.clone().add(V(0.1, 0, 0)), long ? 'Top of long-leg cast' : 'Top of below-knee cast'); name(ftop.clone().add(V(0.1, 0.02, 0)), 'Foot held in the cast');
        r.push({ label: long ? 'Long-leg cast' : 'Below-knee cast', value: long ? 'Runs from the upper thigh to the toes. It holds the knee and the ankle as well as the shaft, as a break of the tibial shaft can twist and bend the bone at both ends, so the joints above and below must be held still' : 'Runs from just below the knee to the toes, with the foot at a right angle. It holds the ankle and the lower leg, and leaves the knee free; it is used for stable breaks of the lower leg, ankle and foot, and, with a walking heel, can often take weight' });
        r.push({ label: 'The rule', value: 'A cast must hold the joint above and the joint below the break (green dots). Padding takes up swelling and protects the bony points; the cast must be fitted so it does not press at the bony points or round the heel' });
        r.push({ label: 'What the therapist watches', value: 'Swelling that is increasing, pain that is worse or that comes on stretching the toes, pale, blue or cold toes, numbness or weakness (compartment syndrome and nerve pressure), a smell or stain through the plaster (a sore underneath), and a cast that is loose or cracked. Keep the unaffected joints and muscles working, and teach elevation and crutch use' });
        out = r;
        seeFlat(long ? H.clone().lerp(V(ANK.x, fy0, ANK.z), 0.5) : TOP.clone().lerp(V(ANK.x, fy0, ANK.z), 0.5), long ? 0.58 : 1.0, 0, 0);
      } else if (dev === 'exfix') {
        const sp = clamp(num('bar', 7), 2, 12) / 100; // distance of the bar from the leg
        bonesMat([femur, hipb, patella, tP, fP, tD, fD]); for (const m of [femur, hipb, patella, tP, fP, tD, fD]) stat.add(m); bonesMat(foot); for (const m of foot) stat.add(m);
        const front = V(0, 0, 1), c0 = sec(tp, TA.c, TA.a, TR.hi - 0.1);
        const pinS = [TR.hi - 0.09, TR.hi - 0.13, TR.hi - 0.26, TR.hi - 0.3];
        const barA = sec(tp, TA.c, TA.a, TR.hi - 0.05).add(front.clone().multiplyScalar(0.02 + sp)), barB = sec(tp, TA.c, TA.a, TR.hi - 0.35).add(front.clone().multiplyScalar(0.02 + sp));
        dv.add(cyl(barA, barB, 0.007, 0x64748b, 1));
        for (const s of pinS) {
          const c = sec(tp, TA.c, TA.a, s); const tip = c.clone().add(V(0, 0, -0.004)), out0 = c.clone().add(front.clone().multiplyScalar(0.02 + sp));
          dv.add(cyl(tip, out0, 0.0027, metal, 1));
          const t = (out0.y - barA.y) / (barB.y - barA.y); const onBar = barA.clone().lerp(barB, t);
          dv.add(box(onBar, 0.02, 0.02, 0.016, 0x475569));
        }
        addDot(cq, COL.mark, 0.0055 * pz());
        name(cq.clone().add(V(-0.1, 0, 0)), 'Fracture (held reduced)'); name(barA.clone().lerp(barB, 0.5).add(V(0.09, 0, 0)), 'Bar (outside the leg)'); name(c0.clone().add(V(0.0, 0.03, 0.1)), 'Pins into the bone');
        r.push({ label: 'External fixator', value: 'Pins are screwed through small cuts into the bone above and below the break, and joined outside the skin by clamps and a bar. It holds the bone in line while keeping the wound open for care. It is used for open fractures, badly swollen limbs, and for damage control before a definitive fixation' });
        r.push({ label: 'Bar distance shown', value: `${(sp * 100).toFixed(0)} cm from the skin (slider). The closer the bar is to the bone, and the further apart the pins in each group, the stiffer the frame is, but it must be far enough off the leg to leave room for swelling and for dressings` });
        r.push({ label: 'What the therapist watches', value: 'Pin-site infection (redness, discharge, pain around the pins) is the commonest problem and needs regular cleaning as taught. Also loosening of pins or clamps, joint stiffness and contracture (knee and ankle should be moved within what the surgeon allows), a limp or nerve irritation where a pin lies near a nerve, and the limits on weight-bearing' });
        r.push({ label: 'Not shown', value: 'The soft tissue, the real number and angle of pins (usually two or three on each side of the break, set in a safe zone), the clamps in detail, and the fracture lines themselves; the fracture is drawn as a straight cut that has been lined up' });
        out = r;
        seeFlat(sec(tp, TA.c, TA.a, TR.hi - 0.19), 0.95, LATERAL, 0);
      } else {
        const wt = clamp(num('weight', 5), 0, 15), pin = str('pin', 'tibia') === 'femur' ? 'femur' : 'tibia';
        const over = clamp(25 - wt * 2.5, 0, 25) / 1000; // the ends overlap, and are pulled out as the weight is raised
        const rot = qOf(V(0, 0, 1), 0.0);
        void rot;
        bonesMat([hipb, patella, feP, tibia, fibula]); for (const m of [hipb]) stat.add(m);
        bonesMat([feD]); movG.add(feD, patella, tibia, fibula); bonesMat(foot); for (const m of foot) movG.add(m);
        stat.add(feP);
        const sh = FA.a.clone().multiplyScalar(over); // the lower fragment rides up by the overlap
        movG.position.copy(sh).add(V(0, 0, 0));
        const pc = pin === 'femur' ? sec(fp, FA.c, FA.a, FR.lo + 0.07).add(sh) : sec(tp, TA.c, TA.a, TR.hi - 0.065).add(sh);
        const pinR = 0.0028, pw = pin === 'femur' ? 0.085 : 0.07;
        const pn = cyl(pc.clone().add(V(pw, 0, 0)), pc.clone().add(V(-pw, 0, 0)), pinR, metal, 1); pn.renderOrder = 8; dv.add(pn);
        const bowTop = pc.clone().add(V(0, -0.02, 0));
        const bow = new THREE.Mesh(new THREE.TorusGeometry(pw, 0.0022, 8, 24, Math.PI), mat(metal, 1)); bow.position.copy(bowTop); bow.rotation.z = Math.PI; bow.renderOrder = 8; dv.add(bow);
        const pull = pc.clone().add(V(0, -0.02 - pw, 0.0));
        const pulleyY = fy0 - 0.04, pulley = V(pull.x, pulleyY, pull.z + 0.12);
        dv.add(cyl(pull, pulley, 0.0017, 0xf1f5f9, 1));
        const wp = new THREE.Mesh(new THREE.SphereGeometry(0.012, 18, 12), mat(0x475569, 1)); wp.position.copy(pulley); wp.renderOrder = 8; dv.add(wp);
        const wlen = 0.03 + wt * 0.006; dv.add(cyl(pulley, pulley.clone().add(V(0, -0.09, 0)), 0.0017, 0xf1f5f9, 1));
        dv.add(box(pulley.clone().add(V(0, -0.09 - wlen / 2, 0)), 0.04, wlen, 0.04, 0x334155));
        addDot(fq.clone().add(sh.clone().multiplyScalar(0.5)), COL.mark, 0.006 * pz());
        arrows[0].set(pc.clone().add(V(0, -0.01, 0)), V(0, -1, 0), clamp(0.015 + wt * 0.008, 0.02, 0.14) * pz(), 0.0035);
        name(fq.clone().add(V(-0.1, 0.03, 0)), 'Fractured femur'); name(pc.clone().add(V(0.12, 0.01, 0)), 'Steinmann pin through the bone'); name(pulley.clone().add(V(0.08, -0.03, 0)), 'Weight on a rope over a pulley'); name(pull.clone().add(V(0.09, -0.04, 0)), 'Pull along the limb');
        r.push({ label: 'Skeletal traction', value: `A smooth pin is drilled through the ${pin === 'femur' ? 'lower end of the femur' : 'upper end of the tibia'}, a traction bow is clipped to it, and a rope over a pulley carries a weight. The pull acts directly on the bone, so it can be larger than skin traction and does not slip. It holds a long-bone fracture of the femur out to length, or takes the load off the hip joint, until fixation or healing` });
        r.push({ label: 'Weight shown', value: `${wt.toFixed(0)} kg (slider). The pull draws the overlapping ends of the broken femur apart; at this model's setting the overlap is ${(over * 1000).toFixed(0)} mm. Too little weight leaves the break shortened, too much pulls the ends apart and slows healing. The surgeon sets the weight; it is not changed or lifted off by the patient or the nurse` });
        r.push({ label: 'What the therapist watches', value: 'The weights must hang free, the rope must run along the line of the limb and the pin sites be kept clean (infection). Nurse the patient for pressure sores, chest problems and clots in the calf; teach breathing, circulation and range exercises for the joints that are free, and for the muscles of the other limb and the arms. Watch the nerve at the outside of the knee (the common fibular nerve) when a tibial pin is used' });
        r.push({ label: 'Not shown', value: 'The bed, the splint or sling that supports the leg, the safe corridor for the pin, and the real size of the weight for each person (it depends on the injury and the surgeon); the limb is drawn standing for clarity, but traction is applied with the patient lying down' });
        out = r;
        const botY = pulley.y - 0.09 - wlen - 0.02, topY = fq.y + 0.05, ext = topY - botY; seeFlat(V(ANK.x, (topY + botY) / 2, ANK.z), clamp(0.567 / (ext * 1.1), 0.4, 1.0), 0, 0);
      }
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
