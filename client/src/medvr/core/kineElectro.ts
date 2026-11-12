// Stage 107: electrophysical additions. Infrared and ultraviolet lamps with the inverse square and cosine laws and the UV erythema doses,
// microwave diathermy, paraffin wax and contrast baths, basic circuits and electrical safety.
//   mode 'lamp'     a lamp over a patch of skin: distance and angle of incidence, the relative intensity, and the UV dose time for each erythema grade.
//   mode 'mw'       microwave diathermy on a block of tissue (skin, fat, muscle, bone): where the heat goes, fat thickness, a metal implant, a wet dressing.
//   mode 'bath'     paraffin wax dips on the real hand, and a contrast bath for the real foot (hot, cold, the skin colour and blood flow).
//   mode 'circuit'  a battery with two resistors in series or in parallel: current, voltage across each, and power, with moving charge.
//   mode 'safety'   an appliance with live, neutral and earth wires: a fault, the earth, the fuse and the residual current device, and the effects of current on the body.
// The lamp, the tissue block, the circuit and the appliance are drawn schematically (simplified); the hand and the foot use the atlas skin. Values are teaching values.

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



export async function buildElectro(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'lamp');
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


  const frus = (a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, color: number, o = 0.9) => { const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 24, 1, false), mat(color, o)); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); m.renderOrder = 5; return m; };
  const box = (c: THREE.Vector3, sx: number, sy: number, sz: number, color: number, o = 0.95) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(color, o)); m.position.copy(c); m.renderOrder = 4; return m; };
  const mixC = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();
  const fmtT = (s: number) => (s < 90 ? `${s.toFixed(0)} seconds` : `${Math.floor(s / 60)} min ${(s % 60).toFixed(0)} s`);

  // ================================================================================================ infrared and ultraviolet lamps: the inverse square and cosine laws
  if (mode === 'lamp') {
    const g = new THREE.Group(); inner.add(g);
    update = () => {
      clearDyn(); hideArrows(); hideNames(); g.clear();
      const uv = str('lamp', 'ir') === 'uv';
      let d = clamp(num('dist', 50), 20, 100) / 100;
      const tilt = clamp(num('tilt', 0), 0, 80) * D2R, t0 = clamp(num('t0', 60), 15, 240);
      if (tNow !== undefined) d = (20 + 80 * smooth((Math.sin(tNow * 0.7 - Math.PI / 2) + 1) / 2)) / 100; // Play: the lamp moves away and back
      const rel = Math.pow(0.3 / d, 2) * Math.cos(tilt);
      const lc = uv ? 0x8b5cf6 : 0xf97316;
      // the lamp, its beam and the patch of skin
      g.add(box(V(0, d + 0.07, 0), 0.13, 0.1, 0.13, 0x475569, 1), frus(V(0, d + 0.02, 0), V(0, d - 0.04, 0), 0.03, 0.075, 0x94a3b8, 1));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), mat(uv ? 0xc4b5fd : 0xfdba74, 1, false)); bulb.position.set(0, d - 0.01, 0); bulb.renderOrder = 9; g.add(bulb);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(d * 0.3, d, 40, 1, true), mat(lc, 0.12, false)); beam.position.set(0, d / 2, 0); beam.renderOrder = 3; g.add(beam);
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.34), mat(mixC(COL.skin, uv ? 0xdc2626 : 0xea580c, clamp(rel / 2.2, 0, 1)), 1)); patch.quaternion.copy(qOf(V(0, 0, 1), tilt)); patch.renderOrder = 4; g.add(patch);
      g.add(box(V(0, -0.1, 0), 0.5, 0.02, 0.5, 0xe2e8f0, 1));
      // the ruler, the beam axis and the normal
      g.add(cyl(V(-0.3, 0, 0), V(-0.3, d, 0), 0.0016, 0x64748b, 1));
      for (let k = 0; k * 0.1 <= d + 1e-6; k++) addDot(V(-0.3, k * 0.1, 0), 0x64748b, 0.0038);
      g.add(cyl(V(0, d, 0), V(0, 0, 0), 0.0016, lc, 1));
      const nrm = V(-Math.sin(tilt), Math.cos(tilt), 0); arrows[0].set(V(0, 0, 0), nrm, 0.16, 0.003);
      for (let a = 0; a <= tilt + 1e-6; a += tilt / 6 || 1) { addDot(V(0, 0, 0).add(V(-Math.sin(a), Math.cos(a), 0).multiplyScalar(0.11)), COL.mark, 0.0035); if (!tilt) break; }
      name(V(0.12, d + 0.07, 0), uv ? 'UV lamp' : 'Infrared lamp'); name(V(-0.32, d / 2, 0), `Distance ${(d * 100).toFixed(0)} cm`); name(V(0.23, 0.02, 0.0), 'Skin'); if (tilt > 0.01) name(V(-0.2, 0.17, 0), `Angle of incidence ${(tilt / D2R).toFixed(0)}°`);
      const r: Readout[] = [];
      r.push({ label: 'Inverse square law', value: `The intensity of the radiation from a small lamp falls with the square of the distance: twice as far, a quarter as strong; half the distance, four times as strong. At ${(d * 100).toFixed(0)} cm the intensity is ${(Math.pow(0.3 / d, 2) * 100).toFixed(0)}% of that at 30 cm. A real lamp is not a true point, so the law is a guide and is best at a distance` });
      r.push({ label: 'Cosine law', value: `The intensity on the skin is greatest when the rays strike at a right angle (the skin square to the beam), and falls with the cosine of the angle of incidence (the angle between the beam and the normal). At ${(tilt / D2R).toFixed(0)} degrees the factor is ${Math.cos(tilt).toFixed(2)}. Together: intensity is proportional to cosine of the angle divided by the distance squared` });
      r.push({ label: 'Relative intensity now', value: `${(rel * 100).toFixed(0)}% of the intensity at 30 cm with the beam square to the skin (the colour of the skin patch follows this)` });
      if (uv) {
        const mult: Record<string, number> = { e1: 1, e2: 2.5, e3: 5, e4: 10 }, gk = mult[str('grade', 'e2')] ? str('grade', 'e2') : 'e2';
        const tm = t0 * mult[gk] * Math.pow(d / 0.3, 2) / Math.cos(tilt);
        const G: Record<string, string> = { e1: 'E1 (the minimal erythema dose): a just visible, pale pink redness that appears after some hours and fades in about a day, with no peeling', e2: 'E2: a definite pink-red erythema with some swelling, fading in a few days, with slight peeling', e3: 'E3: a bright red, swollen, sore erythema that lasts longer and peels', e4: 'E4: a severe reaction with blistering and marked peeling, a burn that is not used in ordinary treatment' };
        r.push({ label: 'Ultraviolet: erythema doses', value: `Doses are given in grades of erythema, each a multiple of the E1 dose: E2 about 2.5 times, E3 about 5 times and E4 about 10 times. ${G[gk]}` });
        r.push({ label: `Time for ${gk.toUpperCase()} here`, value: `If the E1 test dose is ${fmtT(t0)} at 30 cm square on, then at ${(d * 100).toFixed(0)} cm and ${(tilt / D2R).toFixed(0)} degrees ${gk.toUpperCase()} needs about ${fmtT(tm)} (time = E1 time × grade multiple × (distance ÷ 30) squared ÷ cosine of the angle)` });
        r.push({ label: 'Safety and use', value: 'A test dose on the person\'s own skin is given first, as sensitivity varies with skin type, drugs (photosensitisers), disease and site. The lamp needs warming up and its output falls with age, so it is checked and the dose adjusted. Both the patient\'s and the operator\'s eyes are protected, and the area around the treated skin is covered. Later doses are raised or kept as the skin reacts' });
      } else {
        r.push({ label: 'Infrared lamps', value: 'An infrared lamp warms the skin (and the tissue just under it) to bring comfort, relieve pain and muscle spasm and prepare for movement. The dose is judged by a comfortable, mild warmth: a distance of about 45 to 75 cm and 10 to 15 minutes are commonly taught, and the skin is checked before and part-way through. The skin must have normal feeling and blood supply, and the eyes are shielded' });
        r.push({ label: 'Where the laws matter', value: 'Moving the lamp from 50 cm to 100 cm cuts the heating to a quarter, and leaving the lamp square to the skin gives the most heat. On a curved limb the skin facing away from the beam is warmed less, so the lamp is set to be as square as possible to the part treated' });
      }
      r.push({ label: 'Not shown', value: 'The real size of the lamp and its reflector, the output in watts per square metre, the wavelengths (infrared A, B and C; ultraviolet A, B and C), how deeply each is absorbed, and scatter and reflection from the skin; the lamp and patch are drawn simply' });
      out = r;
      seeFlat(V(0, d * 0.5 + 0.03, 0), clamp(0.62 / (d + 0.3), 0.45, 1.1), 0.5, 0.15);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ microwave diathermy
  else if (mode === 'mw') {
    const g = new THREE.Group(); inner.add(g);
    const dz = 0.002, WID = 0.12, DEP = 0.08;
    update = () => {
      clearDyn(); hideArrows(); hideNames(); g.clear();
      const fat = clamp(num('fat', 1), 0.3, 4) / 100, metal2 = bool('metal', false), wet = bool('wet', false);
      let dist = clamp(num('dist', 10), 5, 15) / 100;
      if (tNow !== undefined) dist = (5 + 10 * smooth((Math.sin(tNow * 0.8 - Math.PI / 2) + 1) / 2)) / 100;
      type L = { id: string; h: number; c: number; w: number; lab: string };
      const LY: L[] = [{ id: 'skin', h: 0.002, c: 0xe9c9a0, w: 0.8, lab: 'Skin' }, { id: 'fat', h: fat, c: 0xfde68a, w: 0.15, lab: 'Fat' }, { id: 'mus', h: 0.045, c: 0xb4534a, w: 1, lab: 'Muscle' }, { id: 'bone', h: 0.015, c: 0xe5e0d2, w: 0.05, lab: 'Bone' }];
      const d0 = 0.017; // the depth at which the field in muscle falls to about 37% (teaching value)
      let I = 1, y = 0; const rows: { id: string; q: number; y0: number; h: number; c: number }[] = [];
      for (const l of LY) { const n = Math.max(1, Math.round(l.h / dz)); for (let i = 0; i < n; i++) { let q = l.w * I; if (wet && l.id === 'skin') q *= 5; rows.push({ id: l.id, q, y0: y - dz, h: dz, c: l.c }); I *= Math.exp(-l.w * dz / d0); y -= dz; } }
      const metalY = -(0.002 + fat + 0.025);
      const qmax = Math.max(...rows.map((r) => r.q)) * (metal2 ? 1.0 : 1);
      for (const r of rows) g.add(box(V(0, r.y0 + r.h / 2, 0), WID, r.h, DEP, mixC(r.c, 0xff2a00, Math.pow(r.q / qmax, 0.7) * 0.95), 1));
      if (metal2) { g.add(box(V(0, metalY, 0), 0.05, 0.005, 0.03, 0x94a3b8, 1)); const hot = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mat(0xff2a00, 0.45)); hot.scale.set(0.034, 0.014, 0.022); hot.position.set(0, metalY, 0); hot.renderOrder = 6; g.add(hot); }
      // the radiator and the field
      const rad = frus(V(0, dist + 0.07, 0), V(0, dist, 0), 0.025, 0.075, 0x64748b, 1); g.add(rad);
      const field = new THREE.Mesh(new THREE.ConeGeometry(0.09 + dist * 0.18, dist, 36, 1, true), mat(0xa78bfa, 0.14, false)); field.position.set(0, dist / 2, 0); field.renderOrder = 3; g.add(field);
      // the share of the absorbed energy in each layer
      const tot = rows.reduce((s, r) => s + r.q, 0), share = (id: string) => rows.filter((r) => r.id === id).reduce((s, r) => s + r.q, 0) / tot * 100;
      let cum = 0, d37 = 0; { let II = 1, yy = 0; for (const l of LY) { const n = Math.max(1, Math.round(l.h / dz)); for (let i = 0; i < n; i++) { II *= Math.exp(-l.w * dz / d0); yy += dz; if (II > 0.37) d37 = yy; } } cum = II; }
      for (let k = 0; k <= 6; k++) addDot(V(-WID / 2 - 0.012, -k * 0.01, 0), 0x64748b, 0.0028);
      name(V(WID / 2 + 0.03, dist + 0.04, 0), 'Radiator'); name(V(WID / 2 + 0.03, -0.001, 0), 'Skin'); name(V(WID / 2 + 0.03, -0.002 - fat / 2, 0), 'Fat'); name(V(WID / 2 + 0.03, -0.002 - fat - 0.02, 0), 'Muscle'); name(V(WID / 2 + 0.03, -0.002 - fat - 0.045 - 0.007, 0), 'Bone');
      if (metal2) name(V(-WID / 2 - 0.03, metalY, 0.0), 'Metal implant');
      void cum;
      const r: Readout[] = [];
      r.push({ label: 'Microwave diathermy', value: 'Microwave diathermy uses radio waves at 2450 MHz (a wavelength of about 12 cm) from a radiator held a short way from the skin. The waves are absorbed most by tissue with a lot of water, such as muscle, which warms; fat and bone take up much less. It is used to warm superficial muscle and joints' });
      r.push({ label: 'Where the heat goes', value: `In this model about ${share('skin').toFixed(0)}% of the absorbed energy is in the skin, ${share('fat').toFixed(0)}% in the fat, ${share('mus').toFixed(0)}% in the muscle and ${share('bone').toFixed(0)}% in the bone (the colour of each slice shows how much it is heated). The field falls to about 37% of its strength about ${(d37 * 100).toFixed(1)} cm into the tissue, so useful heating is superficial, to a depth of about 3 cm in the usual teaching` });
      r.push({ label: 'Fat thickness', value: `${(fat * 100).toFixed(1)} cm of fat shown (slider). A thick layer of fat keeps the energy from the muscle and can itself become hot, particularly at the boundary between fat and muscle where the waves are reflected and can form standing waves, so the dose is judged by the person's report of comfortable warmth` });
      r.push({ label: 'Distance', value: `Radiator ${(dist * 100).toFixed(0)} cm from the skin. As with other radiation the field at the skin follows the inverse square law, so the distance and the size of the field are set by the manufacturer's guidance` });
      r.push({ label: metal2 ? 'A metal implant is present' : wet ? 'A wet dressing or sweat is present' : 'Cautions', value: metal2 ? 'Metal strongly absorbs and reflects the energy and heats at its edges (the red zone round the plate), so an implant, a metal splint, jewellery or a pacemaker is a reason not to use microwave. Do not treat over metal' : wet ? 'Water on the skin or in a dressing takes up the energy at the surface and gives a hot spot in the skin: the area must be dry, and the dressing, sweat and any damp clothing removed' : 'Do not use over metal (implants, jewellery), a pacemaker, the eyes, the testes, an area with impaired feeling or blood supply, a wet dressing, a growing bone (epiphysis), a malignancy, a pregnant uterus, or acutely inflamed or bleeding tissue; keep a clear distance for the operator and follow the local rules on radiation' });
      r.push({ label: 'Compared with shortwave', value: 'Microwave is a directed beam that heats superficially with a radiator and no electrodes or cable. Shortwave diathermy (27 MHz) heats more deeply with a field set up between or round the part; see the shortwave diathermy concept' });
      r.push({ label: 'Not shown', value: 'The real pattern of the field, standing waves, the cooling by blood flow, the real tissue properties for each person, and the output in watts; the block of tissue and the heating of each slice are a simple drawing of the idea' });
      out = r;
      seeFlat(V(0, -0.02 + dist / 2, 0), 1.5, 0.5, 0.25);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ paraffin wax and contrast baths
  else if (mode === 'bath') {
    const [uSkin, uLm, lSkin, lLm] = await Promise.all([load('upper-limb', 'skin'), loadLm('upper-limb'), load('lower-limb', 'skin'), loadLm('lower-limb')]);
    for (const m of [...uSkin, ...lSkin]) m.visible = false;
    const sty = [pick(uLm, 'Radial styloid process'), pick(uLm, 'Ulnar styloid process')].filter(Boolean) as THREE.Vector3[];
    const wrist = sty.length ? centroid(sty) : V(0.2, 0.75, 0);
    const hand = uSkin.map((m) => clip(m, V(0, 1, 0), wrist, -1)); // the part below the wrist (the arm hangs by the side in the atlas)
    const hp = pts(hand); let hy0 = Infinity; for (const p of hp) hy0 = Math.min(hy0, p.y);
    const hc = centroid(hp);
    const mm1 = pick(lLm, 'Medial malleolus'), lm1 = pick(lLm, 'Lateral malleolus');
    const ankle = mm1 && lm1 ? mm1.clone().lerp(lm1, 0.5) : V(-0.08, 0.08, -0.04);
    const foot = lSkin.map((m) => clip(m, V(0, 1, 0), V(0, ankle.y + 0.1, 0), -1));
    const fp2 = pts(foot); let fy0 = Infinity; for (const p of fp2) fy0 = Math.min(fy0, p.y);
    const fc = centroid(fp2);
    // a smooth outward offset of the hand skin: the wax glove
    const inflate = (m: Mesh, t: number): Mesh => {
      const pos = m.geometry.getAttribute('position'), n = pos.count, acc = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
      for (let i = 0; i + 2 < n; i += 3) { const a = V(pos.getX(i), pos.getY(i), pos.getZ(i)), b = V(pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)), c = V(pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)); const fn = b.clone().sub(a).cross(c.clone().sub(a)); for (let k = 0; k < 3; k++) { const kk = key(i + k); const e = acc.get(kk); if (e) e.add(fn); else acc.set(kk, fn.clone()); } }
      let s = 0; for (let i = 0; i < n; i += 7) { const nn = acc.get(key(i))!.clone().normalize(); s += nn.dot(V(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(hc)); }
      const sg = s < 0 ? -1 : 1, out2: number[] = [];
      for (let i = 0; i < n; i++) { const nn = acc.get(key(i))!.clone().normalize().multiplyScalar(sg * t); out2.push(pos.getX(i) + nn.x, pos.getY(i) + nn.y, pos.getZ(i) + nn.z); }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out2, 3)); ng.computeVertexNormals(); return new THREE.Mesh(ng);
    };
    const gl = new THREE.Group(), hG = new THREE.Group(), fG = new THREE.Group(), tub = new THREE.Group(), bar = new THREE.Group(); inner.add(tub, hG, fG, gl, bar);
    const wall = (parent: THREE.Group, c: THREE.Vector3, sx: number, sy: number, sz: number, color: number, o: number) => { const b = box(c, sx, sy, sz, color, o); b.renderOrder = 6; parent.add(b); return b; };
    const gloves = new Map<number, Mesh[]>();
    update = () => {
      clearDyn(); hideArrows(); hideNames(); for (const g of [gl, hG, fG, tub, bar]) g.clear();
      const kind = str('bath', 'wax') === 'contrast' ? 'contrast' : 'wax';
      const r: Readout[] = [];
      if (kind === 'wax') {
        let dips = Math.round(clamp(num('dips', 6), 0, 10)); const wt = clamp(num('wtemp', 52), 46, 58);
        let lift = 0; if (tNow !== undefined) { const c = (tNow * 0.8); dips = Math.min(10, Math.floor(c / 2) + 1); const ph = (c % 2) / 2; lift = 0.09 * Math.sin(ph * Math.PI); } // Play: dip, lift, dip
        const th = dips * 0.0009;
        for (const m of hand) { m.visible = true; m.material = mat(COL.skin, 1); m.renderOrder = 2; hG.add(m); }
        if (dips > 0) { let gm = gloves.get(dips); if (!gm) { gm = hand.map((m) => inflate(m, th)); gloves.set(dips, gm); } for (const m of gm) { m.material = mat(0xfff4d6, 1); m.renderOrder = 3; gl.add(m); } }
        hG.position.set(0, lift, 0); gl.position.set(0, lift, 0);
        const cx = hc.x, cz = hc.z, floor = hy0 - 0.03, top = wrist.y - 0.02, hgt = top - floor;
        wall(tub, V(cx, floor, cz), 0.2, 0.006, 0.17, 0x94a3b8, 0.8);
        for (const s of [-1, 1]) { wall(tub, V(cx + s * 0.1, floor + hgt / 2, cz), 0.006, hgt, 0.17, 0x94a3b8, 0.35); wall(tub, V(cx, floor + hgt / 2, cz + s * 0.085), 0.2, hgt, 0.006, 0x94a3b8, 0.35); }
        const lev = top - 0.045; const wax = box(V(cx, (floor + lev) / 2, cz), 0.194, lev - floor, 0.164, 0xfcd34d, 0.5); wax.renderOrder = 5; tub.add(wax);
        addDot(V(cx + 0.115, lev, cz), COL.arrow, 0.004);
        name(V(cx + 0.2, (floor + lev) / 2, cz), `Wax ${wt.toFixed(0)} °C`); name(V(cx - 0.22, hy0 + 0.1, cz), `Hand (${dips} dips)`); if (dips > 0) name(V(cx - 0.22, hy0 + 0.02, cz), `Wax glove about ${(th * 1000).toFixed(0)} mm`);
        r.push({ label: 'Paraffin wax bath', value: 'Medical paraffin wax is mixed with a little mineral oil so that it melts at a low temperature and is kept liquid at about 52 to 54 degrees. The hand is dipped and lifted out several times (6 to 10) so the wax cools to a glove; it is then wrapped in plastic and a towel for about 15 to 20 minutes while the wax gives up its heat slowly. The method can also be an immersion (the hand left in) or a brushed coat' });
        r.push({ label: 'Dips shown', value: `${dips} dips: a wax glove about ${(th * 1000).toFixed(1)} mm thick (drawn exaggerated). The first dip makes a thin skin of wax that insulates, so the later dips and the wrapping do not scald, and the layers add up to a heat store. Wax at ${wt.toFixed(0)} degrees ${wt > 55 ? 'is too hot' : wt < 50 ? 'is cooler than the usual range, so it gives less heat and may set unevenly' : 'is in the usual range'}` });
        r.push({ label: 'Why it is used', value: 'Wax gives deep, even, comfortable heat to the small joints of the hand and foot, which suits stiff, painful hands (for example arthritis) before movement, and it softens skin and scars. The hand is then moved while it is still warm' });
        r.push({ label: 'Cautions', value: 'Do not use on open wounds, infected or broken skin, skin disease, or limbs with impaired feeling or poor blood supply; check the skin before and after; keep the hand still in the wrap so the glove does not crack; take care with wax temperature, spills and the risk of a flash or fire if overheated; and do not dip jewellery or rings. Clean wax is filtered and the bath is kept at the set temperature' });
      } else {
        const hot = clamp(num('hot', 40), 36, 46), cold = clamp(num('cold', 15), 8, 20); let where = str('where', 'hot') === 'cold' ? 'cold' : 'hot';
        let mixh = where === 'hot' ? 1 : 0, off = where === 'hot' ? -0.22 : 0.22, flow = where === 'hot' ? 1 : 0.1, lift = 0, tl = '';
        if (tNow !== undefined) { const c = (tNow * 1.0) % 10; const inHot = c < 8; where = inHot ? 'hot' : 'cold'; const since = inHot ? c : c - 8; const e = smooth(since / 1.2); mixh = inHot ? e : 1 - e; flow = inHot ? 0.1 + 0.9 * e : 1 - 0.9 * e; if (c < 0.5) { off = 0.22 + (-0.22 - 0.22) * smooth(c / 0.5); lift = 0.1 * Math.sin(smooth(c / 0.5) * Math.PI); } else if (c >= 8 && c < 8.5) { off = -0.22 + 0.44 * smooth((c - 8) / 0.5); lift = 0.1 * Math.sin(smooth((c - 8) / 0.5) * Math.PI); } else off = inHot ? -0.22 : 0.22; tl = inHot ? `${(c / 8 * 4).toFixed(1)} of 4 minutes in the hot bath` : `${((c - 8) / 2).toFixed(1)} of 1 minute in the cold bath`; }
        const col = mixC(0xb9cde0, 0xe0584a, mixh);
        for (const m of foot) { m.visible = true; m.material = mat(col, 1); m.renderOrder = 2; fG.add(m); }
        fG.position.set(off, lift, 0);
        const floor = fy0 - 0.012, hgt = 0.22;
        for (const [bx, wc, lab] of [[fc.x - 0.22, 0xfca5a5, `Hot bath ${hot.toFixed(0)} °C`], [fc.x + 0.22, 0x93c5fd, `Cold bath ${cold.toFixed(0)} °C`]] as [number, number, string][]) {
          wall(tub, V(bx, floor, fc.z + 0.03), 0.3, 0.006, 0.4, 0x94a3b8, 0.8);
          for (const s of [-1, 1]) { wall(tub, V(bx + s * 0.15, floor + hgt / 2, fc.z + 0.03), 0.006, hgt, 0.4, 0x94a3b8, 0.3); wall(tub, V(bx, floor + hgt / 2, fc.z + 0.03 + s * 0.2), 0.3, hgt, 0.006, 0x94a3b8, 0.3); }
          const w = box(V(bx, floor + 0.075, fc.z + 0.03), 0.292, 0.15, 0.392, wc, 0.5); w.renderOrder = 5; tub.add(w); name(V(bx, floor + hgt + 0.03, fc.z + 0.2), lab);
        }
        // the skin blood flow bar (normal is the line)
        const bx0 = fc.x - 0.5; wall(bar, V(bx0, floor + 0.075, fc.z), 0.03, 0.15, 0.03, 0xe2e8f0, 0.6); const bh = 0.02 + 0.13 * clamp(flow, 0, 1); wall(bar, V(bx0, floor + bh / 2, fc.z), 0.03, bh, 0.03, mixC(0x3b82f6, 0xef4444, flow), 1);
        addDot(V(bx0 + 0.03, floor + 0.02 + 0.13 * 0.3, fc.z), 0x0f172a, 0.0045); name(V(bx0, floor + 0.17, fc.z), 'Skin blood flow (dot = normal)');
        r.push({ label: 'Contrast bath', value: `The limb is put in a warm bath (about ${hot.toFixed(0)} degrees, usually 38 to 44) and then a cold bath (about ${cold.toFixed(0)} degrees, usually 10 to 18), changing again and again, with a longer time in the warm bath than in the cold (commonly about 4 minutes to 1 minute) for about 20 minutes in all. The warm water widens the skin vessels and the cold narrows them; the bath may start and end in the warm or the cold bath depending on the aim and the local protocol` });
        r.push({ label: tl ? `Play: ${tl}` : `In the ${where} bath`, value: where === 'hot' ? 'The skin is red and warm and the skin vessels are wide (the blood flow bar rises)' : 'The skin is pale and cool and the skin vessels are narrow (the blood flow bar falls)' });
        r.push({ label: 'The idea and the evidence', value: 'The aim is a "pumping" effect of the vessels widening and narrowing, to reduce swelling and stiffness and ease pain in sub-acute and chronic conditions of the hand and foot. The change is mostly in the skin; the effect on deeper tissue and the evidence for a clear clinical benefit are limited, and it is also used for comfort and for desensitising' });
        r.push({ label: 'Cautions', value: 'Do not use over open wounds or infection, with impaired feeling or poor blood supply (arterial disease), in diabetes with neuropathy, Raynaud\'s disease or cold sensitivity, or where heat or cold is unwise (acute bleeding, swelling that is rapidly worsening, a deep vein thrombosis); check the water temperature with a thermometer and the skin before and after' });
      }
      r.push({ label: 'Not shown', value: kind === 'wax' ? 'The real wax temperature gradient and the setting of the wax, the plastic and towel wrap, the thickness of each dip and the liquid wax coat that stays on the hand; the glove is drawn as an even coat' : 'The true blood flow changes (they differ with the person, the part and the water), the time a bath takes to cool, and the skin temperature; the colours and the flow bar are drawn to teach' });
      out = r;
      if (kind === 'wax') seeFlat(V(hc.x, (hy0 + wrist.y) / 2 - 0.02, hc.z), 1.6, 0.5, 0.1); else seeFlat(V(fc.x, fy0 + 0.12, fc.z), 0.62, 0.3, 0.15);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ basic circuits
  else if (mode === 'circuit') {
    const g = new THREE.Group(); inner.add(g);
    const along = (pl: THREE.Vector3[], s: number) => { let L = 0; const seg: number[] = []; for (let i = 0; i + 1 < pl.length; i++) { const l = pl[i].distanceTo(pl[i + 1]); seg.push(l); L += l; } s = ((s % L) + L) % L; for (let i = 0; i < seg.length; i++) { if (s <= seg[i]) return pl[i].clone().lerp(pl[i + 1], s / seg[i]); s -= seg[i]; } return pl[pl.length - 1].clone(); };
    const plen = (pl: THREE.Vector3[]) => { let L = 0; for (let i = 0; i + 1 < pl.length; i++) L += pl[i].distanceTo(pl[i + 1]); return L; };
    update = () => {
      clearDyn(); hideArrows(); hideNames(); g.clear();
      const par = str('wiring', 'series') === 'parallel';
      const Vs = clamp(num('volt', 12), 1, 24), R1 = clamp(num('r1', 30), 5, 100), R2 = clamp(num('r2', 60), 5, 100);
      let I1: number, I2: number, I: number, V1: number, V2: number, Rt: number;
      if (par) { V1 = Vs; V2 = Vs; I1 = Vs / R1; I2 = Vs / R2; I = I1 + I2; Rt = (R1 * R2) / (R1 + R2); } else { Rt = R1 + R2; I = Vs / Rt; I1 = I; I2 = I; V1 = I * R1; V2 = I * R2; }
      const P1 = V1 * I1, P2 = V2 * I2, Pm = Math.max(P1, P2, 1e-6), P = Vs * I;
      const W = 0x64748b, y0 = 0, y1 = 0.4, xl = -0.3, xr = 0.3;
      const wire = (a: THREE.Vector3, b: THREE.Vector3) => g.add(cyl(a, b, 0.003, W, 1));
      const res = (c: THREE.Vector3, vert: boolean, p: number) => { const b = box(c, vert ? 0.04 : 0.1, vert ? 0.1 : 0.04, 0.04, mixC(0x94a3b8, 0xf97316, Math.sqrt(p / Pm) * 0.95), 1); b.renderOrder = 8; g.add(b); };
      const paths: THREE.Vector3[][] = [];
      // the battery on the left (positive at the top)
      g.add(box(V(xl, 0.2, 0), 0.07, 0.1, 0.05, 0x1e293b, 1)); g.add(box(V(xl, 0.255, 0), 0.04, 0.012, 0.04, 0xef4444, 1)); g.add(box(V(xl, 0.145, 0), 0.04, 0.012, 0.04, 0x3b82f6, 1));
      wire(V(xl, 0.25, 0), V(xl, y1, 0)); wire(V(xl, y0, 0), V(xl, 0.15, 0));
      if (!par) {
        wire(V(xl, y1, 0), V(xr, y1, 0)); wire(V(xr, y1, 0), V(xr, y0, 0)); wire(V(xr, y0, 0), V(xl, y0, 0));
        res(V(-0.1, y1, 0), false, P1); res(V(0.1, y1, 0), false, P2);
        paths.push([V(xl, 0.25, 0), V(xl, y1, 0), V(xr, y1, 0), V(xr, y0, 0), V(xl, y0, 0), V(xl, 0.15, 0)]);
        name(V(-0.1, y1 + 0.05, 0), `R1 ${R1.toFixed(0)} Ω · ${V1.toFixed(1)} V`); name(V(0.1, y1 + 0.05, 0), `R2 ${R2.toFixed(0)} Ω · ${V2.toFixed(1)} V`);
      } else {
        wire(V(xl, y1, 0), V(xr, y1, 0)); wire(V(xl, y0, 0), V(xr, y0, 0));
        for (const x of [0, xr]) { wire(V(x, y1, 0), V(x, y0, 0)); }
        res(V(0, 0.2, 0), true, P1); res(V(xr, 0.2, 0), true, P2);
        paths.push([V(xl, 0.25, 0), V(xl, y1, 0), V(0, y1, 0), V(0, y0, 0), V(xl, y0, 0), V(xl, 0.15, 0)]);
        paths.push([V(xl, 0.25, 0), V(xl, y1, 0), V(xr, y1, 0), V(xr, y0, 0), V(xl, y0, 0), V(xl, 0.15, 0)]);
        name(V(0.05, 0.28, 0), `R1 ${R1.toFixed(0)} Ω · ${I1.toFixed(2)} A`); name(V(xr + 0.04, 0.28, 0), `R2 ${R2.toFixed(0)} Ω · ${I2.toFixed(2)} A`);
      }
      name(V(xl - 0.04, 0.3, 0), `Battery ${Vs.toFixed(0)} V`);
      // the moving charge: conventional current leaves the positive terminal; each branch is drawn at its own speed
      const tt = tNow === undefined ? 0 : tNow;
      paths.forEach((pl, k) => { const cur = par ? (k === 0 ? I1 : I2) : I, v = 0.04 + 0.1 * Math.min(cur, 3), L = plen(pl), n = Math.max(3, Math.round(L / 0.055)); for (let i = 0; i < n; i++) addDot(along(pl, (i / n) * L + tt * v), 0xfacc15, 0.0075); });
      arrows[0].set(par ? V(xl, 0.31, 0) : V(xl, 0.32, 0), V(0, 1, 0), 0.07, 0.003); name(V(xl + 0.06, 0.34, 0), `I ${I.toFixed(2)} A`);
      const r: Readout[] = [];
      r.push({ label: 'Ohm\'s law', value: `Voltage = current × resistance (V = I × R). The current in a conductor rises with the voltage and falls with the resistance. Voltage is in volts, current in amperes and resistance in ohms. Here the battery drives ${I.toFixed(2)} A through a total resistance of ${Rt.toFixed(1)} Ω (${Vs.toFixed(0)} V ÷ ${Rt.toFixed(1)} Ω)` });
      if (!par) r.push({ label: 'Resistors in series', value: `One path, so the same current (${I.toFixed(2)} A) flows through both; the resistances add (R = R1 + R2 = ${Rt.toFixed(0)} Ω) and the battery voltage is shared in proportion: ${V1.toFixed(1)} V across R1 and ${V2.toFixed(1)} V across R2 (they add to ${Vs.toFixed(0)} V). If one part breaks, the current stops everywhere` });
      else r.push({ label: 'Resistors in parallel', value: `Each branch has the full battery voltage (${Vs.toFixed(0)} V) and its own current: ${I1.toFixed(2)} A in R1 and ${I2.toFixed(2)} A in R2; the branch currents add to the battery current (${I.toFixed(2)} A). The total resistance is less than the smallest branch (1/R = 1/R1 + 1/R2, so ${Rt.toFixed(1)} Ω). If one branch breaks, the other still works, as the sockets in a house do` });
      r.push({ label: 'Power', value: `Power = voltage × current (P = V × I). The battery supplies ${P.toFixed(1)} W; R1 turns ${P1.toFixed(1)} W into heat and R2 ${P2.toFixed(1)} W (the brighter orange is the one using more power). A resistor heats the more current it carries, which is why heat from a lamp or a wire is a function of the current` });
      r.push({ label: 'Charge and current', value: 'Current is the rate of flow of charge (one ampere is one coulomb each second). The yellow dots show the conventional current, taken to flow from the positive terminal; the electrons in a metal actually move the other way. In the body the charge is carried by ions in the fluid' });
      r.push({ label: 'Where it matters in treatment', value: 'Electrotherapy machines are built on these ideas: the skin and tissue are the resistance in the circuit, the current is set by the voltage and the resistance, and a poorly contacting or dry electrode raises the resistance and the local heating (a cause of burns). Treatment currents are in milliamperes, not amperes' });
      r.push({ label: 'Not shown', value: 'Alternating current and frequency, capacitors and coils, internal resistance of the battery, and the way wire resistance changes with heat; the drawing is a direct-current model with ideal wires' });
      out = r;
      seeFlat(V(0, 0.2, 0), 0.6, 0, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ electrical safety
  else if (mode === 'safety') {
    const g = new THREE.Group(); inner.add(g);
    const along = (pl: THREE.Vector3[], s: number) => { let L = 0; const seg: number[] = []; for (let i = 0; i + 1 < pl.length; i++) { const l = pl[i].distanceTo(pl[i + 1]); seg.push(l); L += l; } s = ((s % L) + L) % L; for (let i = 0; i < seg.length; i++) { if (s <= seg[i]) return pl[i].clone().lerp(pl[i + 1], s / seg[i]); s -= seg[i]; } return pl[pl.length - 1].clone(); };
    const plen = (pl: THREE.Vector3[]) => { let L = 0; for (let i = 0; i + 1 < pl.length; i++) L += pl[i].distanceTo(pl[i + 1]); return L; };
    const BANDS: [number, string, number][] = [[1, 'Below about 1 mA: usually not felt', 0x86efac], [5, '1 to 5 mA: a tingle, felt but harmless', 0xbef264], [10, '5 to 10 mA: strong tingling, pain and muscle twitch', 0xfde047], [30, '10 to 30 mA: muscles grip, the person may be unable to let go', 0xfdba74], [75, '30 to 75 mA: breathing muscles affected, risk to the heart', 0xf87171], [1e9, 'Above about 75 mA: ventricular fibrillation likely; at amperes, burns and cardiac arrest', 0xb91c1c]];
    update = () => {
      clearDyn(); hideArrows(); hideNames(); g.clear();
      const view = str('view', 'scenario') === 'current' ? 'current' : 'scenario';
      const r: Readout[] = [];
      if (view === 'current') {
        const ma = clamp(num('ma', 30), 0.5, 1000), lg = (x: number) => Math.log10(x) - Math.log10(0.5), tot = Math.log10(1000) - Math.log10(0.5), W = 1.0, x0 = -W / 2;
        const edges = [0.5, 1, 5, 10, 30, 75, 1000];
        for (let i = 0; i < 6; i++) { const a = x0 + (lg(edges[i]) / tot) * W, b = x0 + (lg(edges[i + 1]) / tot) * W; g.add(box(V((a + b) / 2, 0.2, 0), b - a, 0.06, 0.03, BANDS[i][2], 1)); }
        for (const e of [1, 5, 10, 30, 75, 1000]) addDot(V(x0 + (lg(e) / tot) * W, 0.15, 0), 0x0f172a, 0.0035);
        const mx = x0 + (lg(ma) / tot) * W; g.add(cyl(V(mx, 0.12, 0), V(mx, 0.3, 0), 0.004, 0x0f172a, 1)); addDot(V(mx, 0.3, 0), 0x0f172a, 0.011);
        name(V(mx, 0.34, 0), `${ma < 10 ? ma.toFixed(1) : ma.toFixed(0)} mA`); name(V(x0, 0.12, 0), '0.5 mA'); name(V(x0 + (lg(30) / tot) * W, 0.1, 0), '30 mA (RCD)'); name(V(x0 + W, 0.12, 0), '1 A');
        const b = BANDS.find((x) => ma < x[0]) || BANDS[5];
        r.push({ label: `Through the body: ${ma < 10 ? ma.toFixed(1) : ma.toFixed(0)} mA`, value: b[1] });
        r.push({ label: 'What decides the harm', value: 'The size of the current (not the voltage on its own), how long it flows, the path (hand to hand or hand to foot crosses the chest), the frequency (mains 50 Hz is among the worst at causing muscle grip and fibrillation) and the skin condition. Dry skin has a high resistance, wet or broken skin a very low one, so the same voltage drives much more current. The figures are teaching ranges that differ between sources' });
        r.push({ label: 'Why 30 mA matters', value: 'A residual current device (RCD) compares the current in the live and neutral wires and cuts the supply in about 30 milliseconds if some current (30 mA or more) is leaking to earth, perhaps through a person. That is quick enough to prevent fibrillation in most cases, though the person still feels a shock' });
        r.push({ label: 'Treatment currents', value: 'Therapeutic currents are in milliamperes, under control, and passed through electrodes on intact skin with the patient able to report; the danger lies in a fault, a poor electrode contact, or a machine connected to the mains that is not checked. Mains-connected and heated equipment is tested and serviced' });
        out = r; seeFlat(V(0, 0.2, 0), 0.5, 0, 0); return;
      }
      const earth = bool('earth', true), fault = bool('fault', false), rcd = bool('rcd', false), wet = bool('wet', false);
      let tripped = false, blown = false, faultOn = fault, tl = '';
      if (tNow !== undefined) { const c = tNow % 4; faultOn = c >= 1; const since = c - 1; if (faultOn) { if (earth && since > 0.35) blown = true; if (rcd && since > 0.25) tripped = true; } tl = c < 1 ? 'normal use' : since < 0.25 ? 'fault occurs: live touches the case' : blown ? 'fuse blown, supply cut' : tripped ? 'RCD tripped in about 30 ms, supply cut' : 'fault continues'; }
      else { if (fault && earth) blown = true; else if (fault && rcd) tripped = true; }
      const live = !blown && !tripped, Rb = wet ? 1000 : 3000, Ibody = faultOn && !earth && live ? 230 / Rb * 1000 : 0, Ifault = faultOn && earth ? 230 / 0.5 : 0;
      const xs = -0.55, yL = 0.32, yN = 0.25, yE = 0.18;
      // the source, the fuse and the RCD
      g.add(box(V(xs, 0.2, 0), 0.1, 0.34, 0.05, 0x334155, 1)); g.add(box(V(0, -0.005, 0), 1.4, 0.01, 0.2, 0xcbd5e1, 1));
      const lc = live ? 0xb45309 : 0x94a3b8;
      g.add(cyl(V(xs + 0.05, yL, 0), V(-0.15, yL, 0), 0.0035, lc, 1)); g.add(cyl(V(xs + 0.05, yN, 0), V(-0.15, yN, 0), 0.0035, 0x3b82f6, 1));
      if (earth) g.add(cyl(V(xs + 0.05, yE, 0), V(-0.15, yE, 0), 0.0035, 0x65a30d, 1));
      g.add(box(V(-0.44, yL, 0), 0.05, 0.03, 0.03, blown ? 0xef4444 : 0xe2e8f0, 1));
      if (rcd) g.add(box(V(-0.33, 0.25, 0), 0.05, 0.16, 0.05, tripped ? 0xef4444 : 0x22c55e, 0.9));
      // the appliance with its metal case
      const caseCol = faultOn && !earth && live ? 0xef4444 : 0x94a3b8;
      const cs = box(V(0, 0.25, 0), 0.3, 0.25, 0.14, caseCol, 0.5); cs.renderOrder = 3; g.add(cs);
      g.add(box(V(0.0, 0.2, 0), 0.12, 0.03, 0.06, live ? 0xf97316 : 0x94a3b8, 1));
      g.add(cyl(V(-0.15, yL, 0), V(-0.02, 0.2, 0), 0.003, lc, 1)); g.add(cyl(V(-0.15, yN, 0), V(0.02, 0.2, 0), 0.003, 0x3b82f6, 1));
      if (earth) { g.add(cyl(V(-0.15, yE, 0), V(-0.15, 0.2, 0), 0.003, 0x65a30d, 1)); g.add(cyl(V(-0.15, 0.2, 0), V(-0.15, 0.2, 0), 0.003, 0x65a30d, 1)); g.add(cyl(V(0, 0.125, 0), V(0, 0.02, 0), 0.003, 0x65a30d, 1)); g.add(cyl(V(0, 0.02, 0), V(xs + 0.05, 0.02, 0), 0.003, 0x65a30d, 1)); }
      if (faultOn) g.add(cyl(V(-0.04, 0.2, 0), V(-0.04, 0.375, 0), 0.003, 0xdc2626, 1)); // live touches the case
      // the person touching the case
      const px = 0.34, pc = Ibody > 0 ? 0xf87171 : COL.skin;
      const pb = (a: THREE.Vector3, b: THREE.Vector3, rr: number) => g.add(cyl(a, b, rr, pc, 1));
      pb(V(px, 0.5, 0), V(px, 0.22, 0), 0.03); pb(V(px, 0.22, 0), V(px - 0.03, 0.01, 0), 0.015); pb(V(px, 0.22, 0), V(px + 0.03, 0.01, 0), 0.015); pb(V(px, 0.44, 0), V(0.16, 0.28, 0), 0.012);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.04, 18, 12), mat(pc, 1)); hd.position.set(px, 0.56, 0); g.add(hd);
      // the return through the earthed supply
      g.add(cyl(V(px, 0.02, 0), V(xs, 0.02, 0), 0.0025, 0x78716c, 0.7));
      // the current paths
      const tt = tNow === undefined ? 0 : tNow, Ls: THREE.Vector3[][] = [];
      if (faultOn && live && earth) Ls.push([V(xs + 0.05, yL, 0), V(-0.15, yL, 0), V(-0.04, 0.2, 0), V(-0.04, 0.375, 0), V(0, 0.375, 0), V(0, 0.125, 0), V(0, 0.02, 0), V(xs + 0.05, 0.02, 0)]);
      else if (Ibody > 0) Ls.push([V(xs + 0.05, yL, 0), V(-0.15, yL, 0), V(-0.04, 0.2, 0), V(-0.04, 0.375, 0), V(0.15, 0.375, 0), V(0.16, 0.28, 0), V(px, 0.44, 0), V(px, 0.22, 0), V(px, 0.02, 0), V(xs + 0.05, 0.02, 0)]);
      else if (!faultOn && live) Ls.push([V(xs + 0.05, yL, 0), V(-0.15, yL, 0), V(-0.02, 0.2, 0), V(0.02, 0.2, 0), V(-0.15, yN, 0), V(xs + 0.05, yN, 0)]);
      for (const pl of Ls) { const L = plen(pl), n = Math.max(4, Math.round(L / 0.05)); for (let i = 0; i < n; i++) addDot(along(pl, (i / n) * L + tt * 0.12), Ifault > 0 ? 0xdc2626 : Ibody > 0 ? 0xdc2626 : 0xfacc15, 0.007); }
      name(V(xs, 0.42, 0), 'Supply'); name(V(0, 0.42, 0), faultOn && !earth && live ? 'Case LIVE' : 'Metal case'); name(V(px, 0.64, 0), 'Person'); if (earth) name(V(-0.25, -0.03, 0), 'Earth wire'); name(V(-0.44, yL + 0.05, 0), blown ? 'Fuse blown' : 'Fuse 13 A'); if (rcd) name(V(-0.33, 0.37, 0), tripped ? 'RCD tripped' : 'RCD 30 mA');
      let state: string;
      if (!faultOn) state = 'No fault: the current goes in by the live wire, through the element and out by the neutral. The case is insulated from it and is safe to touch';
      else if (earth && !rcd) state = `Fault with an earth wire: the live wire touches the case, and the earth wire gives the current an easy path to earth. The current is large (many amperes), so the 13 A fuse blows at once and the supply is cut. The case stays near earth voltage, so a person touching it gets little or no shock`;
      else if (earth && rcd) state = 'Fault with an earth wire and an RCD: the earth path carries a large fault current; the fuse blows and the RCD would also trip within about 30 ms';
      else if (rcd) state = `Fault, no earth wire, with an RCD: the case becomes live (about 230 V) and the person gives a path to earth, about ${(230 / Rb * 1000).toFixed(0)} mA through the body. The RCD notices the leak (above 30 mA) and cuts the supply in about 30 ms, so the shock is brief`;
      else state = `Fault, no earth wire, no RCD: the case becomes live (about 230 V) and a person touching it is a path to earth, about ${(230 / Rb * 1000).toFixed(0)} mA through the body. That is in the range that grips the muscles and can stop the heart, and the 13 A fuse does not blow because the current is far below it; the shock continues until the person is freed or the supply is switched off`;
      r.push({ label: tl ? `Play: ${tl}` : 'What happens', value: state });
      r.push({ label: 'The three wires', value: 'Live (brown) carries the supply to the appliance; neutral (blue) returns it; earth (green and yellow) is a safety wire, joined to the metal case, that carries current only in a fault. The fuse is in the live wire and melts if the current is too high, protecting the flex and starting a fault clearance, but it does not protect a person. Appliances with a double-insulated plastic case (class II) have no earth wire and carry a double-square mark' });
      r.push({ label: 'Body resistance', value: `With ${wet ? 'wet hands, about 1000 Ω' : 'dry hands, about 3000 Ω'} the body is a resistance in the circuit: current = 230 V ÷ ${Rb} Ω = ${(230 / Rb * 1000).toFixed(0)} mA. Wet, broken or sweaty skin, and large electrode contact, lower the resistance, so water and electrical equipment are kept apart` });
      r.push({ label: 'In the clinic', value: 'Electrical equipment is tested and serviced on a schedule, cables and plugs are checked before use, no equipment is used with wet hands or near water, patients are not left in contact with live equipment, sockets are not overloaded, and the supply is switched off and the plug pulled before an equipment fault is looked at. Equipment follows the local rules and the hospital policy' });
      r.push({ label: 'Not shown', value: 'The real resistance of the earth path, the time a fuse takes to blow, the exact RCD action and its limits (it does not protect against contact with both live and neutral at once), and the three-pin plug; the figures are round numbers to teach the idea' });
      out = r;
      seeFlat(V(-0.1, 0.27, 0), 0.42, 0, 0);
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
