// Stage 106c: the rehabilitation of an ACL reconstruction on the real knee bones, the rule of nines (adult against child) on a simple figure,
// wound healing and scars on a block of skin, and venous and arterial leg ulcers with Buerger's test on the real leg.
//   mode 'acl'    a knee with the graft in its tunnels, a week slider through the graft's healing and the rehab phases, open against closed chain loading.
//   mode 'burn'   a simple figure divided by the rule of nines, adult or child; the burnt regions are chosen and the percentage is added up.
//   mode 'wound'  a block of skin: the layers, a cut healed by first intention or an open wound by second intention, the phases, and the scar types.
//   mode 'ulcer'  the leg with a venous or an arterial ulcer, and Buerger's test (raise the leg, then let it hang) with the colour changes.
// The figure and the skin block are drawn schematically (simplified); the knee and leg use the atlas bones and skin. Times, angles and percentages are teaching values.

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



export async function buildSkinSurg(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'acl');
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


  const showSkin = (g: THREE.Group, o: number) => { for (const m of skin0) { m.visible = bool('skin', false); m.material = mat(COL.skin, o); m.renderOrder = 1; g.add(m); } };
  let skin0: Mesh[] = [];
  const bonesMat = (list: Mesh[], o = 1, c = COL.bone) => { for (const m of list) { m.visible = true; m.material = mat(c, o); m.renderOrder = 2; } };
  const pad = (v: number) => v.toFixed(0);
  const frus = (a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, color: number, o = 0.9) => { const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 24, 1, false), mat(color, o)); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); m.renderOrder = 5; return m; };
  const box = (c: THREE.Vector3, sx: number, sy: number, sz: number, color: number, o = 0.95) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(color, o)); m.position.copy(c); m.renderOrder = 4; return m; };

  // ================================================================================================ rehabilitation after an ACL reconstruction
  if (mode === 'acl') {
    const [bn, lg, skin] = await Promise.all([load('lower-limb', 'bone', /^(Femur|Tibia|Fibula|Patella)$/), load('lower-limb', 'ligament', /^Anterior cruciate ligament$/), load('lower-limb', 'skin')]);
    const by = (n: string) => bn.find((m) => m.name === n)!;
    const femur = by('Femur'), tibia = by('Tibia'), fibula = by('Fibula'), patella = by('Patella');
    for (const m of [...bn, ...lg, ...skin]) m.visible = false; skin0 = skin;
    const lms = await loadLm('lower-limb');
    const ap = pts(lg), AA = axisOf(ap, V(0, 1, 0));
    const Ft = endPoint(ap, AA.c, AA.a, 'hi', 0.003), Tb = endPoint(ap, AA.c, AA.a, 'lo', 0.003);
    const le = pick(lms, 'Lateral epicondyle of femur') ?? Ft.clone().add(V(-0.04, 0, 0)), me = pick(lms, 'Medial epicondyle of femur') ?? Ft.clone().add(V(0.04, 0, 0));
    const J = le.clone().lerp(me, 0.5);
    const dirF = V(-0.85, 0.35, -0.15).normalize(), dirT = V(0.45, -0.75, 0.5).normalize();
    const fEnd = Ft.clone().addScaledVector(dirF, 0.032), tEnd = Tb.clone().addScaledVector(dirT, 0.05);
    const femG = new THREE.Group(), shG = new THREE.Group(), ctx = new THREE.Group(), gG = new THREE.Group(); inner.add(ctx, femG, shG, gG);
    const WK = (w: number) => (w < 2 ? 0 : w < 6 ? 1 : w < 12 ? 2 : w < 24 ? 3 : 4);
    update = () => {
      clearDyn(); hideArrows(); hideNames(); for (const g of [femG, shG, ctx, gG]) g.clear();
      let week = clamp(num('week', 8), 0, 40); const flex = clamp(num('flex', 30), 0, 120), closed = str('chain', 'open') === 'closed';
      if (tNow !== undefined) week = (tNow * 3) % 41; // Play: the weeks go by
      const q = qOf(V(1, 0, 0), flex * D2R);
      const rot = (p: THREE.Vector3) => p.clone().sub(J).applyQuaternion(q).add(J);
      bonesMat([femur, patella, tibia, fibula], 0.55);
      femG.add(femur, patella); shG.add(tibia, fibula); turnAbout(shG, J, q);
      showSkin(ctx, 0.05);
      const Tw = rot(Tb), TeW = rot(tEnd);
      // the tunnels (dark) and the graft along them
      gG.add(frus(Ft, fEnd, 0.0056, 0.0056, 0x334155, 0.35), frus(Tw, TeW, 0.0056, 0.0056, 0x334155, 0.35));
      const gcol = week <= 6 ? 0xfde68a : week <= 12 ? 0xef4444 : week <= 26 ? 0xfb923c : 0xf8efd8;
      const g1 = frus(fEnd, Ft, 0.0042, 0.0042, gcol, 1), g2 = frus(Ft, Tw, 0.0042, 0.0042, gcol, 1), g3 = frus(Tw, TeW, 0.0042, 0.0042, gcol, 1);
      for (const g of [g1, g2, g3]) { g.renderOrder = 8; gG.add(g); }
      const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.003, 18), mat(metal, 1)); bt.position.copy(fEnd); bt.quaternion.setFromUnitVectors(V(0, 1, 0), dirF); bt.renderOrder = 8; gG.add(bt);
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.025, 14), mat(metal, 1)); sc.position.copy(TeW.clone().addScaledVector(dirT, -0.01)); sc.quaternion.setFromUnitVectors(V(0, 1, 0), dirT.clone().applyQuaternion(q)); sc.renderOrder = 8; gG.add(sc);
      // the pull of the thigh muscles on the shin (forward slide): large near straight in open chain, small in a squat
      const shear = closed ? 0.018 : 0.02 + 0.045 * Math.max(0, 1 - flex / 80);
      arrows[0].set(rot(tibia ? V(Tb.x, Tb.y + 0.03, Tb.z + 0.04) : Tb), V(0, 0, 1).applyQuaternion(q), shear * pz(), 0.0032);
      const stage = WK(week);
      const PH = ['Phase 1 (to about week 2): protect the graft and the knee, control swelling, get full extension, wake up the quadriceps, walk with the load the surgeon allows',
        'Phase 2 (about weeks 2 to 6): walking without a limp, bending range returning, closed-chain strengthening starts, a stationary bike when the range allows',
        'Phase 3 (about weeks 6 to 12): build strength of the thigh and hip, balance and control, still no cutting or jumping; the graft is at its weakest and most cellular',
        'Phase 4 (about weeks 12 to 24): progressive running, hopping and landing, agility, when strength and control reach the set criteria',
        'Phase 5 (about week 24 onwards): sport-specific work, contact and cutting; return to sport usually after about nine months and when strength, hop tests and confidence meet the criteria'];
      const GT = ['Graft just placed: it is held only by the fixation (button and screw) and is not yet joined to the bone in its tunnels',
        'Early healing: the graft is still dead tissue being invaded by new blood vessels and cells; the tunnel ends are not yet united to the graft',
        'Revascularisation and remodelling (weeks 6 to 12 or so): the graft is full of cells and new vessels, and it is at its weakest',
        'Proliferation and maturing: the graft is gaining collagen and strength, but still not like the original ligament',
        'Ligamentisation: the graft looks and behaves more like a ligament, but this goes on for a year or more and is never quite the same'];
      name(fEnd.clone().add(V(-0.07, 0.01, 0)), 'Femoral tunnel and button'); name(Ft.clone().lerp(Tw, 0.5).add(V(0.09, 0, 0.02)), 'Graft'); name(TeW.clone().add(V(0.09, -0.01, 0.03)), 'Tibial tunnel and screw'); name(rot(V(Tb.x, Tb.y + 0.03, Tb.z + 0.05)).add(V(0.08, 0.0, 0.06)), 'Pull of the thigh muscles');
      const r: Readout[] = [];
      r.push({ label: 'ACL reconstruction', value: 'The torn ligament is replaced by a graft (often a hamstring tendon or the middle third of the patellar tendon) drawn through a tunnel in the tibia and one in the femur, and held at each end by a button, screw or similar fixation. The tunnels are placed where the original ligament attached' });
      r.push({ label: `Week ${week.toFixed(0)}`, value: PH[stage] });
      r.push({ label: 'The graft now', value: GT[stage] + '. The colour of the graft changes with the stage' });
      r.push({ label: closed ? 'Closed chain (foot on the ground)' : 'Open chain (foot free, such as a leg extension)', value: closed ? 'In squats and leg presses the hamstrings and calf work with the quadriceps and the foot is fixed, so the forward pull on the shin is small. This is why closed-chain work is used early' : `Straightening the knee against a resistance at the shin pulls the shin forward most when the knee is near straight (here the arrow is ${flex < 30 ? 'long' : flex < 60 ? 'medium' : 'short'} at ${flex.toFixed(0)} degrees), so heavy open-chain work near extension is held back early in many programmes. Use the surgeon's own protocol` });
      r.push({ label: 'Criteria rather than dates', value: 'The weeks are a guide. Moving on depends on swelling, range, strength (the thigh muscles compared with the other leg), movement quality and, for return to sport, hop tests and confidence. See the hop tests concept for the limb symmetry index' });
      r.push({ label: 'Not shown', value: 'The menisci and other structures, the exact tunnel positions and angles, the muscles, the real strength of the graft in newtons and its true time course, which differs with the graft, the age and the person; the tunnels and fixation are drawn to teach the idea' });
      out = r;
      seeFlat(J.clone().add(V(0, 0.0, 0)), 2.0, LATERAL, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ the rule of nines
  else if (mode === 'burn') {
    type Reg = { id: string; lab: string; adult: number; child: number };
    const REG: Reg[] = [
      { id: 'head', lab: 'Head and neck', adult: 9, child: 18 }, { id: 'trunkF', lab: 'Front of the trunk', adult: 18, child: 18 }, { id: 'trunkB', lab: 'Back of the trunk', adult: 18, child: 18 },
      { id: 'armR', lab: 'Right arm', adult: 9, child: 9 }, { id: 'armL', lab: 'Left arm', adult: 9, child: 9 },
      { id: 'legR', lab: 'Right leg', adult: 18, child: 14 }, { id: 'legL', lab: 'Left leg', adult: 18, child: 14 }, { id: 'peri', lab: 'Genitals and perineum', adult: 1, child: 0 },
    ];
    const fg = new THREE.Group(); inner.add(fg);
    const SK = 0xf1c9a5, BU = 0xdc2626, NE = 0xcbd5e1;
    const cache = new Map<string, THREE.Group>();
    const mk = (age: string) => {
      const ad = age === 'adult';
      const P = ad ? { legH: 0.88, legR0: 0.085, legR1: 0.045, trH: 0.58, trW: 0.34, trD: 0.2, hr: 0.11, armL: 0.66, armR0: 0.045, armR1: 0.032, dx: 0.1, ax: 0.235 } : { legH: 0.44, legR0: 0.055, legR1: 0.032, trH: 0.36, trW: 0.23, trD: 0.14, hr: 0.1, armL: 0.38, armR0: 0.03, armR1: 0.022, dx: 0.065, ax: 0.155 };
      const g = new THREE.Group(); const M: Record<string, Mesh[]> = {};
      const reg = (id: string, m: Mesh) => { (M[id] ??= []).push(m); g.add(m); m.renderOrder = 3; return m; };
      const half = (id: string, rTop: number, rBot: number, h: number, c: THREE.Vector3) => {
        for (const front of [true, false]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 24, 1, false, front ? -Math.PI / 2 : Math.PI / 2, Math.PI), mat(SK, 1)); m.position.copy(c); reg(id, m); }
        const side = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 0.98, rBot * 0.98, h * 0.999, 20), mat(NE, 1)); side.position.copy(c); side.renderOrder = 2; g.add(side);
      };
      for (const s of [-1, 1]) half(s < 0 ? 'legR' : 'legL', P.legR0, P.legR1, P.legH, V(s * P.dx, P.legH / 2, 0));
      const trY = P.legH + P.trH / 2;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(P.trW, P.trH), mat(SK, 1)); front.position.set(0, trY, P.trD / 2 + 0.001); reg('trunkF', front);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(P.trW, P.trH), mat(SK, 1)); back.position.set(0, trY, -P.trD / 2 - 0.001); back.rotation.y = Math.PI; reg('trunkB', back);
      const tb = new THREE.Mesh(new THREE.BoxGeometry(P.trW, P.trH, P.trD), mat(NE, 1)); tb.position.set(0, trY, 0); tb.renderOrder = 2; g.add(tb);
      const peri = new THREE.Mesh(new THREE.BoxGeometry(P.dx * 1.6, 0.05, 0.02), mat(SK, 1)); peri.position.set(0, P.legH - 0.02, P.trD / 2 + 0.01); reg('peri', peri);
      const hy = P.legH + P.trH + P.hr + 0.02;
      for (const front2 of [true, false]) { const m = new THREE.Mesh(new THREE.SphereGeometry(P.hr, 24, 16, front2 ? 0 : Math.PI, Math.PI), mat(SK, 1)); m.position.set(0, hy, 0); reg('head', m); }
      const hs = new THREE.Mesh(new THREE.SphereGeometry(P.hr * 0.98, 20, 14), mat(NE, 1)); hs.position.set(0, hy, 0); hs.renderOrder = 2; g.add(hs);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(P.hr * 0.45, P.hr * 0.5, 0.05, 16), mat(SK, 1)); neck.position.set(0, P.legH + P.trH + 0.01, 0); reg('head', neck);
      for (const s of [-1, 1]) half(s < 0 ? 'armR' : 'armL', P.armR0, P.armR1, P.armL, V(s * P.ax, P.legH + P.trH - P.armL / 2 - 0.02, 0));
      g.userData = { M, P };
      return g;
    };
    update = () => {
      clearDyn(); hideArrows(); hideNames(); fg.clear();
      const age = str('age', 'adult') === 'child' ? 'child' : 'adult';
      let g = cache.get(age); if (!g) { g = mk(age); cache.set(age, g); }
      const M = g.userData.M as Record<string, Mesh[]>, P = g.userData.P as { legH: number; trH: number; hr: number };
      let on = REG.filter((r) => bool(r.id, false)).map((r) => r.id);
      if (tNow !== undefined) { const order = ['head', 'armR', 'trunkF', 'legL', 'trunkB', 'legR', 'armL', 'peri']; on = order.slice(0, 1 + Math.floor((tNow % 10) / 1.2)); } // Play: regions are added one at a time
      let sum = 0;
      for (const r of REG) { const b = on.includes(r.id); for (const m of M[r.id] ?? []) (m.material as THREE.MeshStandardMaterial).color.setHex(b ? BU : SK); if (b) sum += age === 'adult' ? r.adult : r.child; }
      fg.add(g); fg.position.set(0, -(P.legH + P.trH + P.hr) * 0.5, 0);
      const view = str('view', 'front') === 'back' ? Math.PI : 0;
      const spots: Record<string, THREE.Vector3> = { head: V(0.0, P.legH + P.trH + P.hr * 2 + 0.05, 0), trunkF: V(0, P.legH + P.trH * 0.5, 0.12), trunkB: V(0, P.legH + P.trH * 0.5, -0.12), armR: V(-0.3, P.legH + P.trH * 0.7, 0), armL: V(0.3, P.legH + P.trH * 0.7, 0), legR: V(-0.12, P.legH * 0.5, 0.1), legL: V(0.12, P.legH * 0.5, 0.1), peri: V(0, P.legH - 0.05, 0.12) };
      for (const r of REG) if (on.includes(r.id)) name(spots[r.id].clone().add(fg.position), `${r.lab}: ${age === 'adult' ? r.adult : r.child}%`);
      const r: Readout[] = [];
      const cat = sum === 0 ? 'No region chosen' : sum < 10 ? 'A smaller burn' : sum < (age === 'adult' ? 15 : 10) ? 'A moderate burn, below the usual fluid-resuscitation threshold' : 'Over the usual threshold for fluid resuscitation and specialist burn care (about 15% in an adult and 10% in a child in many protocols)';
      r.push({ label: 'Rule of nines', value: 'The body is divided into areas of about nine per cent (or multiples of it) so the size of a burn can be estimated quickly: in an adult, the head and neck 9, each arm 9, the front of the trunk 18, the back of the trunk 18, each leg 18, and the genitals 1' });
      r.push({ label: age === 'adult' ? 'Adult figure' : 'Child figure', value: age === 'adult' ? 'Head and neck 9, each arm 9, trunk front 18, trunk back 18, each leg 18, perineum 1: a total of 100' : 'A child has a larger head and shorter legs, so the head is taken as 18 and each leg as 14 (the arms and trunk stay the same), a total of 100 (the perineum is counted with the trunk). Charts such as Lund and Browder adjust for the age more finely' });
      r.push({ label: 'Total body surface area burnt', value: `${sum}% of the body surface. ${cat}` });
      r.push({ label: 'Using it', value: 'Only partial-thickness and full-thickness burns are added up; plain redness (superficial burn) is left out. For a small or patchy burn, the palm and fingers of the patient\'s own hand cover about 1% of the body surface and can be used as a measure. The rule is quick but rough, and it over- or under-estimates in people who are very large, very small or of unusual build' });
      r.push({ label: 'Not shown', value: 'The depth of the burn, the burn itself, the age bands between a baby and an adult, the pattern of a real burn on the body, and the fluid plan and referral rules, which come from the local protocol; the figure is a simple drawing, not the atlas' });
      out = r;
      seeAt(V(0, 0, 0), age === 'adult' ? 0.31 : 0.5, view, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ wound healing and scars
  else if (mode === 'wound') {
    const g = new THREE.Group(); inner.add(g);
    const W = 0.12, D = 0.07; // the block of skin, in metres (drawn about ten times larger than life)
    const LAY = [{ id: 'epi', h: 0.006, c: 0xe9c9a0, lab: 'Epidermis' }, { id: 'der', h: 0.03, c: 0xf2a7a0, lab: 'Dermis' }, { id: 'sub', h: 0.04, c: 0xfde68a, lab: 'Subcutaneous fat' }, { id: 'mus', h: 0.03, c: 0xb4534a, lab: 'Muscle' }];
    update = () => {
      clearDyn(); hideArrows(); hideNames(); g.clear();
      const kind = str('heal', 'first') === 'second' ? 'second' : 'first';
      const scar = ['normal', 'hyper', 'keloid'].includes(str('scar', 'normal')) ? str('scar', 'normal') : 'normal';
      let ph = ['0', '1', '2', '3'].includes(str('phase', '1')) ? Number(str('phase', '1')) : 1; // 0 fresh, 1 inflammation, 2 proliferation, 3 remodelling
      if (tNow !== undefined) ph = Math.floor((tNow % 6) / 1.5); // Play: the four phases in turn
      const total = LAY.reduce((s, l) => s + l.h, 0); let y = total; const top = total;
      const ys: Record<string, [number, number]> = {};
      for (const l of LAY) { ys[l.id] = [y - l.h, y]; y -= l.h; }
      const ww = kind === 'first' ? 0.006 : 0.05; // width of the cut
      const dep = kind === 'first' ? ys.der[0] + 0.004 : ys.sub[0] + 0.012; // how deep it reaches
      const xs0 = -ww / 2, xs1 = ww / 2;
      // the layers, with the wound taken out as two side blocks (and the floor below it)
      for (const l of LAY) {
        const [y0, y1] = ys[l.id];
        const cutTop = Math.min(y1, top), cutBot = Math.max(y0, dep); // the part of this layer that the wound removes
        if (cutBot >= cutTop) { g.add(box(V(0, (y0 + y1) / 2, 0), W, y1 - y0, D, l.c, 1)); continue; }
        const sideW = (W - ww) / 2;
        g.add(box(V(-(ww / 2 + sideW / 2), (y0 + y1) / 2, 0), sideW, y1 - y0, D, l.c, 1), box(V(ww / 2 + sideW / 2, (y0 + y1) / 2, 0), sideW, y1 - y0, D, l.c, 1));
        if (y0 < cutBot) g.add(box(V(0, (y0 + cutBot) / 2, 0), ww, cutBot - y0, D, l.c, 1));
      }
      const fillTo = (f: number) => dep + (top - dep) * f; // the repair rises from the floor of the wound
      let fillCol = 0x7f1d1d, fill = 0, epiW = 0, scarH = 0;
      if (ph === 0) { fill = 0.0; }
      if (ph === 1) { fill = kind === 'first' ? 0.9 : 0.6; fillCol = 0x7f1d1d; } // clot and inflammation
      if (ph === 2) { fill = kind === 'first' ? 0.97 : 0.85; fillCol = 0xe11d48; epiW = kind === 'first' ? ww * 0.5 : ww * 0.3; } // granulation, the skin edge creeps in
      if (ph === 3) { fill = 1; fillCol = 0xf5e6d3; epiW = ww; scarH = scar === 'normal' ? 0 : scar === 'hyper' ? 0.006 : 0.012; }
      if (fill > 0) { const top2 = fillTo(fill); const h = top2 - dep; g.add(box(V(0, dep + h / 2, 0), ww * 0.98, h, D * 0.99, fillCol, 1)); }
      if (epiW > 0) g.add(box(V(0, (fill > 0 ? fillTo(fill) : dep) + 0.002, 0), epiW, 0.004, D, 0xe9c9a0, 1));
      if (scarH > 0) { const sw = scar === 'keloid' ? ww * 1.6 + 0.02 : ww * 1.0 + 0.004; const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(scar === 'keloid' ? 0xd97979 : 0xf09a9a, 1)); m.scale.set(sw / 2, scarH * 2.0, D * (scar === 'keloid' ? 0.75 : 0.5)); m.position.set(0, top, 0); m.renderOrder = 6; g.add(m); }
      if (ph === 3 && scar === 'normal') { g.add(box(V(0, top - 0.002, 0), ww * 1.1, 0.003, D * 1.001, 0xf5e6d3, 1)); }
      // cells: white cells in the first days; new capillary loops in the granulation tissue
      if (ph === 1) for (let i = 0; i < 10; i++) addDot(V(-ww * 0.4 + (i % 5) * ww * 0.2, dep + 0.004 + Math.floor(i / 5) * 0.012, D * 0.52), 0xf8fafc, 0.0028);
      if (ph === 2) for (let i = 0; i < 8; i++) addDot(V(-ww * 0.35 + (i % 4) * ww * 0.23, dep + 0.006 + Math.floor(i / 4) * 0.01, D * 0.52), 0xb91c1c, 0.0026);
      name(V(W / 2 + 0.01, (ys.epi[0] + ys.epi[1]) / 2, 0), 'Epidermis'); name(V(W / 2 + 0.01, (ys.der[0] + ys.der[1]) / 2, 0), 'Dermis'); name(V(W / 2 + 0.01, (ys.sub[0] + ys.sub[1]) / 2, 0), 'Fat'); name(V(0, top + 0.012, 0), ph === 0 ? 'The fresh wound' : ph === 1 ? 'Clot and white cells' : ph === 2 ? 'Granulation tissue' : 'Scar');
      const PH = ['Fresh wound: bleeding and the clotting cascade begin at once, platelets plug the vessels and a fibrin clot forms (haemostasis, minutes to hours)',
        'Inflammation (about the first 4 days): the vessels widen and leak, neutrophils then macrophages clear the debris and bacteria, and the area is red, warm, swollen and painful',
        'Proliferation (about day 4 to week 3): fibroblasts lay down collagen, new capillaries grow in (red, granular granulation tissue), the wound edges pull in (contraction) and skin cells cross from the edge (epithelialisation)',
        'Remodelling (from about week 3 for up to two years): the collagen is reorganised and cross-linked and the scar slowly fades and gains strength, to about 80% of normal skin at best'];
      const SC: Record<string, string> = {
        normal: 'A normal mature scar: flat, pale, within the line of the wound, and softening with time',
        hyper: 'A hypertrophic scar: raised, red and firm, but staying within the edges of the wound. It often appears within weeks, may be itchy, and tends to settle over a year or two. It is more likely over joints and in wounds under tension or that were slow to heal',
        keloid: 'A keloid: a firm, raised scar that grows beyond the edges of the wound and does not settle by itself. It is more common in darker skin, on the chest, shoulders and ear lobes, and may come back after being cut out',
      };
      const r: Readout[] = [];
      r.push({ label: 'The skin and its layers', value: 'The epidermis (the outer protective layer, which renews from its base), the dermis (collagen, vessels and nerves) and the subcutaneous fat, above muscle. How deep the wound goes decides how it heals' });
      r.push({ label: kind === 'first' ? 'Healing by first intention' : 'Healing by second intention', value: kind === 'first' ? 'A clean cut whose edges are brought together (stitches, glue, strips) heals quickly with little tissue to fill and the least scar' : 'A wound that is left open (a large loss, an infected wound, an ulcer) fills from the bottom up with granulation tissue and contracts and is covered by skin from the edge. It takes longer and leaves a larger scar' });
      r.push({ label: 'The phase shown', value: PH[ph] });
      r.push({ label: scar === 'normal' ? 'Scar type: normal' : scar === 'hyper' ? 'Scar type: hypertrophic' : 'Scar type: keloid', value: SC[scar] + (ph < 3 ? '. The scar type is shown in the remodelling phase' : '') });
      r.push({ label: 'What slows healing', value: 'Infection, poor blood supply, oedema, pressure or shear, smoking, diabetes, poor nutrition (protein, vitamin C, zinc), some drugs (steroids), age, and a wound that is kept dry or kept disturbed. The therapist helps by managing swelling, pressure, movement and the conditions of the wound bed' });
      r.push({ label: 'Not shown', value: 'The cells at their real size, the hair follicles and glands, the nerves, the contraction of the whole wound, and the times for any one person, which vary with the site, the age and the health; the block of skin is drawn about ten times larger than life' });
      out = r;
      seeFlat(V(0, total * 0.5, 0), 2.2, 0.6, 0.35);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ venous and arterial ulcers, and Buerger's test
  else if (mode === 'ulcer') {
    const [bn, skin, lms] = await Promise.all([load('lower-limb', 'bone'), load('lower-limb', 'skin'), loadLm('lower-limb')]);
    for (const m of [...bn, ...skin]) m.visible = false;
    const H = pick(lms, 'Head of femur') ?? V(-0.09, 0.86, 0);
    const tibia = bn.find((m) => m.name === 'Tibia')!;
    const tp = pts([tibia]), TA = axisOf(tp), TR = range(tp, TA.a, TA.c);
    const mmP = pick(lms, 'Medial malleolus'), lmP = pick(lms, 'Lateral malleolus'), ctP = pick(lms, 'Calcaneal tuberosity');
    const toeP = lms.filter((l) => l.name === 'Tuberosity of distal phalanx of foot').map((l) => V(...l.at)).sort((a, b) => b.x - a.x)[0]; // the most medial toe tip
    const ANKc = mmP && lmP ? mmP.clone().lerp(lmP, 0.5) : V(-0.09, 0.08, 0);
    // a ray from outside the leg to the skin, to put the ulcer on the real surface
    const ray = new THREE.Raycaster(); for (const m of skin) m.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const onSkin = (p: THREE.Vector3, d: THREE.Vector3) => { ray.set(p.clone().addScaledVector(d, 0.3), d.clone().negate()); const h = ray.intersectObjects(skin, false)[0]; if (!h) return null; const n = (h.face?.normal ?? d).clone(); if (n.dot(d) < 0) n.negate(); return { p: h.point.clone().addScaledVector(n, 0.0012), n }; };
    const sites = {
      venous: onSkin(ANKc.clone().add(V(0, 0.07, 0)), V(1, 0, 0)), // medial gaiter area
      malleolus: onSkin(lmP ? lmP.clone().add(V(0, -0.005, 0)) : ANKc, V(-1, 0, 0)),
      heel: onSkin(ctP ? ctP.clone().add(V(0, 0.0, 0)) : ANKc, V(0, 0, -1)),
      toe: onSkin(toeP ? toeP.clone() : ANKc, V(0, 0, 1)),
    };
    const legG = new THREE.Group(), refG = new THREE.Group(); inner.add(legG, refG);
    const disc = (s: { p: THREE.Vector3; n: THREE.Vector3 } | null, r: number, color: number, sx = 1, f = -3) => {
      if (!s) return;
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), mat(color, 1)); (m.material as THREE.MeshStandardMaterial).polygonOffset = true; (m.material as THREE.MeshStandardMaterial).polygonOffsetFactor = f;
      m.position.copy(s.p); m.quaternion.setFromUnitVectors(V(0, 0, 1), s.n); m.scale.x = sx; m.renderOrder = 7 + (f < -3 ? 1 : 0); legG.add(m);
    };
    const mixC = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();
    update = () => {
      clearDyn(); hideArrows(); hideNames(); legG.clear(); refG.clear();
      const kind = str('ulcer', 'arterial') === 'venous' ? 'venous' : 'arterial';
      const bang = clamp(num('bang', 25), 10, 60);
      let angle = clamp(num('angle', 0), -90, 60), pale = 0, rub = 0, phase = '';
      if (tNow !== undefined) { // Play: Buerger's test, raise the leg, hold, then let it hang
        const tt = (tNow * 1.5) % 16, peak = clamp(num('peak', 45), 20, 60);
        if (tt < 2) { angle = 0; phase = 'Lying flat'; }
        else if (tt < 4) { angle = peak * smooth((tt - 2) / 2); phase = 'Raising the leg'; }
        else if (tt < 9) { angle = peak; phase = 'Leg held up (one to two minutes in practice)'; }
        else if (tt < 11) { angle = peak + (-90 - peak) * smooth((tt - 9) / 2); phase = 'Sitting up, lowering the leg'; }
        else { angle = -90; phase = 'Leg hanging down'; }
        if (kind === 'arterial') {
          const full = peak >= bang ? clamp(0.45 + (peak - bang) / 20, 0, 1) : 0;
          if (tt >= 4 && tt < 11) pale = full * smooth((tt - 4) / 3);
          else if (tt >= 11 && tt < 13.5) pale = full * (1 - smooth((tt - 11) / 2.5));
          if (tt >= 12.5) rub = smooth((tt - 12.5) / 2);
        } else if (tt >= 11) rub = 0.18;
      } else if (kind === 'arterial') { pale = angle > 0 ? clamp((angle - bang) / 10 + (angle >= bang ? 0.4 : 0), 0, 1) : 0; rub = angle <= -45 ? clamp((-angle - 45) / 20 + 0.3, 0, 1) : 0; }
      else rub = angle <= -45 ? 0.18 : 0;
      const col = mixC(mixC(COL.skin, 0xf3efec, pale), 0xc2413c, rub);
      for (const m of skin) { m.visible = true; m.material = mat(col, 0.92); (m.material as THREE.MeshStandardMaterial).transparent = false; (m.material as THREE.MeshStandardMaterial).depthWrite = true; m.renderOrder = 2; legG.add(m); }
      for (const m of bn) { m.visible = bool('bones', false); m.material = mat(COL.bone, 0.5); m.renderOrder = 3; if (m.visible) legG.add(m); }
      // the ulcers
      const list: [string, { p: THREE.Vector3; n: THREE.Vector3 } | null][] = [];
      if (kind === 'venous') {
        const s = sites.venous; disc(s, 0.04, 0x7c4a2d, 1.0); disc(s, 0.022, 0xc81e2a, 1.4, -8); list.push(['Venous ulcer in the gaiter area', s]);
      } else {
        disc(sites.malleolus, 0.024, 0xf8fafc); disc(sites.malleolus, 0.014, 0x3f1d1d, 1, -8); list.push(['Arterial ulcer over the outer ankle bone', sites.malleolus]);
        disc(sites.heel, 0.026, 0xf8fafc); disc(sites.heel, 0.015, 0x3f1d1d, 1, -8); list.push(['Arterial ulcer on the heel', sites.heel]);
        disc(sites.toe, 0.018, 0xf8fafc); disc(sites.toe, 0.01, 0x3f1d1d, 1, -8); list.push(['Arterial ulcer at a toe tip', sites.toe]);
      }
      const th = -(90 + angle) * D2R, q = qOf(V(1, 0, 0), th);
      turnAbout(legG, H, q); legG.updateMatrix();
      for (const [lab, s] of list) if (s) name(s.p.clone().applyMatrix4(legG.matrix).add(V(kind === 'venous' ? 0.12 : -0.12, 0.02, 0)), lab);
      // the bed level and the angle
      refG.add(cyl(H, H.clone().add(V(0, 0, 0.9)), 0.0016, 0x94a3b8, 1));
      const aEnd = H.clone().add(V(0, 0, 0.55).applyQuaternion(qOf(V(1, 0, 0), -angle * D2R))); refG.add(cyl(H, aEnd, 0.0016, COL.force, 1));
      addDot(aEnd, COL.force, 0.006);
      const r: Readout[] = [];
      const VT: Record<string, string> = {
        venous: 'A venous ulcer sits in the gaiter area (the lower leg, most often on the inner side above the ankle bone). It is shallow with an irregular, sloping edge and a wet, red or yellow base, and weeps. The skin round it is often brown (haemosiderin from leaked red cells), itchy and swollen, with dry or eczematous skin and sometimes a hard, woody feel. The pulses are present and the foot is warm. It aches, and is better with the leg raised',
        arterial: 'An arterial ulcer sits where blood supply is poorest: the toe tips, the heel, over the outer ankle bone and other pressure points. It is deep and "punched out" with a pale or dark dry base and little or no weeping. The foot is cold, pale and shiny with little hair, the pulses are weak or absent, and the capillary refill is slow. It is very painful, often worse at night or when the leg is raised, and eased by hanging the foot down',
      };
      r.push({ label: kind === 'venous' ? 'Venous ulcer' : 'Arterial ulcer', value: VT[kind] });
      r.push({ label: "Buerger's test", value: 'With the person lying down the leg is raised to about 45 degrees for one to two minutes, and the foot is watched for pallor. The angle at which it goes pale is the Buerger\'s angle: the lower the angle, the worse the blood supply. Then the person sits up and lets the legs hang. In a normal foot the pink colour is back in about 10 seconds and the veins fill in about 15 seconds. In an ischaemic foot the return is slow, and the foot may then turn a dusky red (rubor) from the widened vessels' });
      r.push({ label: phase ? `Test now: ${phase}` : `Leg at ${angle.toFixed(0)} degrees`, value: kind === 'arterial' ? `Buerger's angle set at ${bang.toFixed(0)} degrees: the foot goes pale when the leg is raised above that angle${pale > 0.3 ? ' (it is pale now)' : ''}, and a dusky red colour follows when it hangs${rub > 0.3 ? ' (red now)' : ''}. Press Play to run the whole test` : 'A venous limb does not go pale on raising: the colour stays much the same, and the swelling and aching ease with elevation. On hanging, the veins fill and the leg may look slightly congested. Press Play to run the test and compare with an arterial ulcer' });
      r.push({ label: 'The therapist\'s part', value: 'Never apply high-pressure compression until the arterial supply has been checked (pulses, ankle-brachial index): compression is a mainstay of venous ulcer care but is dangerous in an ischaemic leg. Refer an arterial ulcer, a cold or painful leg, or a wound with no sign of healing for medical and vascular assessment. Support the wound care, movement (calf pump and ankle movement), skin care and pressure relief as part of the team' });
      r.push({ label: 'Not shown', value: 'The real size and look of the many ulcer types (for example neuropathic or pressure ulcers), the veins and arteries themselves, the oedema, the infection and the exact timing of the colour changes, which depend on the person; the leg is kept straight as it is raised and lowered in this drawing, and the colours and ulcer shapes are drawn to teach' });
      out = r;
      seeFlat(H.clone().add(V(0, -0.3, 0.3)), 0.44, kind === 'venous' ? MEDIAL : LATERAL, 0);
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
