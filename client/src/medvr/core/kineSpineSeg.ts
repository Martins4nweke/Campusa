// The spine segment by segment (stage 64), on the atlas skeleton (Z-Anatomy skull, C1 to L5, sacrum, ribs), each vertebra
// on its own joint of the kineBody.ts rig.
//   mode 'upper'   the upper neck: nodding at the occiput on the atlas (C0-C1) and turning of the atlas about the dens (C1-C2),
//                  with the lower neck (C2-C7) joining in if chosen.
//   mode 'facets'  facet joint planes by region, measured on these bones (facets.json, tools/medvr/facets), and what each
//                  region's facets allow: one segment moved through its typical range (White and Panjabi).
//   mode 'pa'      posterior-to-anterior pressures, prone on a plinth: central (on the spinous process) or unilateral (over
//                  the right facet joint); the vertebra pushed and its neighbours move (Powers et al. 2003).
//   mode 'thrust'  thrust manipulation against mobilisation on one segment: speed, size of the movement, gapping of the facet
//                  joint and cavitation, with what the evidence does and does not show.
//   mode 'artery'  the vertebral arteries (Z-Anatomy paths) through the transverse foramina and over the atlas, carried with
//                  the bones; their length change in turning and extending the neck is measured on the posed paths.
// Teaching values are said so on screen. The bones, the facet planes and the artery paths are real.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, spread, type BodyBases, type Dofs, type Level, type Rig } from './kineBody';
import { V, V3, forceArrow, tag } from './kineJointParts';
import { angleArc, axisMark, measureLine, nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const NECK: Level[] = ['C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];
// typical range at one segment (White and Panjabi 1990, representative values): flexion + extension together, side
// bending to one side, rotation to one side, in degrees
export const SEG_ROM: Record<string, { fe: number; lat: number; rot: number }> = {
  'C0-C1': { fe: 25, lat: 5, rot: 5 }, 'C1-C2': { fe: 20, lat: 5, rot: 40 },
  'C4-C5': { fe: 20, lat: 11, rot: 12 }, 'T3-T4': { fe: 4, lat: 6, rot: 8 }, 'T6-T7': { fe: 5, lat: 6, rot: 8 },
  'L3-L4': { fe: 15, lat: 8, rot: 2 }, 'L5-S1': { fe: 20, lat: 3, rot: 1 },
};
const FACET_LEVELS = ['C4-C5', 'T3-T4', 'T6-T7', 'L3-L4', 'L5-S1'] as const;
// what the textbooks give for the facet plane (from the transverse plane / from the frontal plane)
const TEXTBOOK: Record<string, { incl: string; front: string; allows: string }> = {
  C: { incl: 'about 45°', front: 'close to the frontal plane (facing up and back)', allows: 'Flexion, extension, side bending and rotation all move freely; side bending and rotation go together (coupled to the same side).' },
  T: { incl: 'about 60°', front: 'about 20° from the frontal plane', allows: 'Rotation and side bending are free at the facets; the ribs and sternum limit them, and flexion and extension are small.' },
  L: { incl: 'about 90° (upright)', front: 'about 45° at L4-L5 and L5-S1; upper lumbar facets face each other more (closer to the sagittal plane)', allows: 'Flexion and extension are free; rotation is blocked within a degree or two because the facets jam against each other.' },
};
const regionOf = (pair: string) => pair[0] === 'C' ? 'C' : pair[0] === 'T' ? 'T' : 'L';

type Facet = { c: number[]; n: number[]; incl: number; front: number };
type FacetFile = { pairs: Record<string, { left?: Facet; right?: Facet; incl: number; front: number; poor?: boolean }> };

export async function buildSpineSeg(bases: BodyBases, jointBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'upper');
  const [parts, facets, paths] = await Promise.all([
    loadParts(bases),
    fetch(`${jointBase}/facets.json`).then((r) => r.json() as Promise<FacetFile>).catch(() => ({ pairs: {} }) as FacetFile),
    mode === 'artery' || mode === 'upper' ? fetch(`${bases.headBase}/head-neck/paths.json`).then((r) => r.json() as Promise<Record<string, number[][][]>>).catch(() => ({}) as Record<string, number[][][]>) : Promise.resolve({} as Record<string, number[][][]>),
  ]);
  const rig: Rig = buildRig(parts);
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  // ---------- the bones of each level ----------
  const LV: Level[] = ['L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];
  const vertMesh = {} as Record<Level, THREE.Mesh>;
  for (const l of LV) {
    const g = rig.level[l];
    const m = g.children.find((o) => (o as THREE.Mesh).isMesh && /Vertebra|Atlas|Axis/.test(o.name)) as THREE.Mesh | undefined;
    if (m) vertMesh[l] = m;
  }
  if (mode === 'facets' || mode === 'thrust' || mode === 'pa') for (const A of rig.arms) A.arm.visible = false;
  if (mode === 'facets' || mode === 'thrust') for (const Lg of rig.legs) Lg.thigh.visible = false;
  const pos0 = new Map(LV.map((l) => [l, rig.level[l].position.clone()] as const));
  const sacrumMesh = rig.pelvis.children.find((o) => (o as THREE.Mesh).isMesh && /Sacrum/.test(o.name)) as THREE.Mesh | undefined;
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const boneMat = allMeshes[0]?.material as THREE.Material;
  const ghost = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.16, depthWrite: false });
  const seeThrough = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.42, depthWrite: false });
  const focusMat = new THREE.MeshStandardMaterial({ color: 0xf1e6cc, roughness: 0.7 });
  const lowerMat = new THREE.MeshStandardMaterial({ color: 0xcfe0d6, roughness: 0.7 });
  const setMats = (f: (m: THREE.Mesh) => THREE.Material) => { for (const m of allMeshes) m.material = f(m); };

  /** Mesh points in the frame of the root at rest (cached). */
  const meshPts = (m: THREE.Mesh, step = 1) => {
    m.updateWorldMatrix(true, false);
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) o.push(root.worldToLocal(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)));
    return o;
  };

  // rest pose, standing, and the rest matrix of every level (to carry points with the bones)
  applyDofs(rig, newDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const rel = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return root.matrixWorld.clone().invert().multiply(o.matrixWorld); };
  const carriers: THREE.Object3D[] = [rig.skull, ...LV.map((l) => rig.level[l]), rig.pelvis];
  const rest0 = new Map<THREE.Object3D, THREE.Matrix4>();
  for (const g of carriers) rest0.set(g, rel(g).invert());
  /** A point fixed to a bone: posed = M(now) · M(rest)⁻¹ · p. */
  const carry = (g: THREE.Object3D, p: THREE.Vector3) => p.clone().applyMatrix4(rest0.get(g)!).applyMatrix4(rel(g));

  // ---------- marks ----------
  const arcA = angleArc('#7c3aed'), arcB = angleArc('#0d9488');
  const axA = axisMark('#7c3aed', 'Nodding axis'), axB = axisMark('#0d9488', 'Turning axis');
  const meas = [measureLine('#b45309'), measureLine('#0369a1')];
  const names = Array.from({ length: 9 }, () => nameTag());
  const dots = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.0018));
  const arrows = [forceArrow('#dc2626', 0.0022), forceArrow('#2563eb', 0.0018)];
  const notes = [tag('#334155'), tag('#b91c1c'), tag('#0f766e')];
  for (const m of [arcA, arcB, axA, axB, ...meas]) { add(m.object, m.label); labels.push(m.label); }
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const hideAll = () => {
    for (const m of [arcA, arcB, axA, axB, ...meas]) { m.object.visible = false; m.label.visible = false; }
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const t of notes) t.object.visible = false;
  };

  // facet discs: a see-through disc in the facet plane on each side of the lower vertebra
  const discMat = (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthTest: false });
  const discs = [new THREE.Mesh(new THREE.CircleGeometry(0.0075, 28), discMat(0x7c3aed)), new THREE.Mesh(new THREE.CircleGeometry(0.0075, 28), discMat(0x7c3aed))];
  for (const d of discs) { d.renderOrder = 11; d.visible = false; add(d); }
  const gapMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, depthTest: false });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), gapMat);
  bubble.renderOrder = 14;
  bubble.visible = false;
  add(bubble);

  // a plinth for the prone views
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false;
  add(plinth);

  // ---------- the artery paths (Z-Anatomy), each point carried by the nearest bone ----------
  type Path = { name: string; side: 'left' | 'right'; color: number; pts: THREE.Vector3[]; host: THREE.Object3D[]; tube: THREE.Mesh; label: ReturnType<typeof nameTag>; seg: number[] };
  const artPaths: Path[] = [];
  if (Object.keys(paths).length) {
    const hostMeshes: [THREE.Object3D, THREE.Vector3[]][] = [];
    const skullM = rig.skull.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[];
    hostMeshes.push([rig.skull, skullM.filter((m) => /Occipital|Temporal/.test(m.name)).flatMap((m) => meshPts(m, 3))]);
    for (const l of [...NECK, 'T1', 'T2'] as Level[]) if (vertMesh[l]) hostMeshes.push([rig.level[l], meshPts(vertMesh[l], 2)]);
    const nearest = (p: THREE.Vector3) => {
      let best: THREE.Object3D = rig.level.T2, bd = Infinity;
      for (const [g, ps] of hostMeshes) for (const q of ps) { const d = q.distanceToSquared(p); if (d < bd) { bd = d; best = g; } }
      return best;
    };
    const mk = (name: string, side: 'left' | 'right', color: number) => {
      const raw = paths[name]?.[0];
      if (!raw) return;
      const pts = raw.map((a) => V3(a));
      const host = pts.map((p) => nearest(p));
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: 0.25, depthTest: mode !== 'artery' });
      const tube = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      tube.renderOrder = 9;
      tube.visible = false;
      add(tube);
      const label = nameTag(side === 'left' ? '#be123c' : '#9f1239');
      add(label.object);
      labels.push(label.object);
      // the section that crosses C1-C2 (from the last point carried by C2 to the first carried by C1) and the loop above
      // C1 (from the last point carried by C1 to the end)
      const i2 = host.lastIndexOf(rig.level.C2), i1 = host.lastIndexOf(rig.level.C1);
      artPaths.push({ name, side, color, pts, host, tube, label, seg: [i2, i1] });
    };
    mk('Vertebral artery (left)', 'left', 0xdc2626);
    mk('Vertebral artery (right)', 'right', 0xdc2626);
    if (mode === 'artery') { mk('Internal carotid artery (left)', 'left', 0xf97316); mk('Internal carotid artery (right)', 'right', 0xf97316); }
  }
  const posedPath = (p: Path) => p.pts.map((q, i) => carry(p.host[i], q));
  const lengthOf = (ps: THREE.Vector3[], a = 0, b = ps.length - 1) => { let s = 0; for (let i = Math.max(0, a); i < Math.min(ps.length - 1, b); i++) s += ps[i].distanceTo(ps[i + 1]); return s; };
  const drawPath = (p: Path, ps: THREE.Vector3[], show: boolean, r = 0.0013) => {
    p.tube.visible = show;
    if (!show) return;
    p.tube.geometry.dispose();
    p.tube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps), 80, r, 8, false);
  };
  const restLen = new Map<Path, { all: number; c12: number; top: number }>();
  for (const p of artPaths) restLen.set(p, { all: lengthOf(p.pts), c12: lengthOf(p.pts, p.seg[0], p.seg[1]), top: lengthOf(p.pts, p.seg[1]) });

  // landmarks found on the bones at rest
  const ptsC2 = vertMesh.C2 ? meshPts(vertMesh.C2) : [];
  const densTip = ptsC2.reduce((b, p) => (p.y > b.y && Math.abs(p.x) < 0.006 ? p : b), ptsC2[0] ?? V());
  const occ = (rig.skull.children.find((o) => /Occipital/.test(o.name)) as THREE.Mesh | undefined);
  const occPts = occ ? meshPts(occ, 1) : [];
  const ptsC1 = vertMesh.C1 ? meshPts(vertMesh.C1) : [];
  const c1Top = ptsC1.reduce((m, p) => Math.max(m, p.y), -Infinity);
  // the occipital condyles: occipital points just above the atlas, to each side
  const condyle = (s: number) => {
    const ps = occPts.filter((p) => Math.sign(p.x) === s && Math.abs(p.x) > 0.008 && Math.abs(p.x) < 0.03 && p.y < c1Top + 0.012 && p.z > densTip.z - 0.03 && p.z < densTip.z + 0.01);
    return ps.length ? ps.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / ps.length) : densTip.clone().add(V(s * 0.02, 0.008, -0.01));
  };
  const condL = condyle(1), condR = condyle(-1);
  const c1Ant = ptsC1.reduce((b, p) => (p.z > b.z ? p : b), ptsC1[0] ?? V());
  const trunkFront = allMeshes.filter((m) => /Body of sternum|Hip bone/.test(m.name));
  // landmarks of every vertebra, found once at rest (standing): the tip of the spinous process and the front of the body
  const SPIN = {} as Record<Level, THREE.Vector3>, FRONT = {} as Record<Level, THREE.Vector3>;
  for (const l of LV) {
    if (!vertMesh[l]) continue;
    const ps = meshPts(vertMesh[l]);
    SPIN[l] = ps.reduce((b, p) => (p.z < b.z ? p : b), ps[0]).clone();
    FRONT[l] = ps.reduce((b, p) => (p.z > b.z ? p : b), ps[0]).clone();
  }
  const spinous = (l: Level) => SPIN[l].clone();
  const bodyFront = (l: Level) => FRONT[l].clone();

  // ---------- poses ----------
  const pose = (f: (d: Dofs) => void, extra?: () => void) => {
    const d = newDofs();
    d.headLevel = false;
    f(d);
    applyDofs(rig, d);
    extra?.();
    rig.root.updateMatrixWorld(true);
  };
  const cycle = (period: number) => (tAnim === undefined ? 1 : 0.5 - 0.5 * Math.cos((tAnim / period) * Math.PI * 2));

  // =====================================================================================================
  function upper(r: Readout[], show: boolean) {
    setMats((m) => (m.parent === rig.skull ? (/Occipital/.test(m.name) ? seeThrough : ghost) : boneMat));
    const move = str('move', 'nod');
    const amt = clamp(num('amt', 100), -100, 100) / 100 * cycle(4);
    const lower = bool('lower', false);
    // nod: + = flexion (chin down). C0-C1 flexion 10°, extension 15°; C1-C2 adds 5° each way in a nod (teaching values)
    let c01 = 0, c12 = 0, rot01 = 0, rot12 = 0, rotLow = 0, feLow = 0;
    if (move === 'nod') {
      c01 = amt >= 0 ? 10 * amt : 15 * amt;
      c12 = 5 * amt;
      if (lower) feLow = amt >= 0 ? 35 * amt : 55 * amt;
    } else {
      rot12 = 40 * amt; rot01 = 5 * amt;
      if (lower) rotLow = 35 * amt;
    }
    pose((d) => {
      if (feLow) spread(d.curve, 'C7', 'C2', feLow);
      if (rotLow) spread(d.twist, 'C7', 'C2', rotLow);
      d.curve.C1 = (d.curve.C1 ?? 0) + c12;
      d.twist.C1 = (d.twist.C1 ?? 0) + rot12;
    }, () => { rig.skull.rotation.set(c01 * D2R, rot01 * D2R, 0); });
    const total = move === 'nod' ? c01 + c12 + feLow : rot01 + rot12 + rotLow;
    const art = bool('artery', false);
    for (const p of artPaths) { drawPath(p, posedPath(p), art); p.label.set(V(), '', false); }
    if (art) { const p = artPaths[0]; if (p) { const ps = posedPath(p); p.label.set(ps[p.seg[1]] ?? ps[0], 'Vertebral artery (left): loops over the atlas', true); } }
    // marks
    const dens = carry(rig.level.C2, densTip);
    names[0].set(dens, 'Dens of the axis (C2): the atlas turns around it', true);
    names[1].set(carry(rig.level.C1, c1Ant), 'Atlas (C1): front arch', true);
    names[2].set(carry(rig.skull, condR), 'Occipital condyle (skull) on the atlas', true);
    names[3].set(carry(rig.level.C3, spinous('C3')), 'C2 to C7 (the lower neck)' + (lower ? '' : ': held still'), true);
    names[4].set(dens.clone().add(V(0.012, -0.004, 0.004)), 'Transverse ligament of the atlas (not drawn): holds the dens to the front arch', true);
    names[5].set(dens.clone().add(V(-0.012, 0.004, -0.004)), 'Alar ligaments (not drawn): check turning', true);
    if (move === 'nod') {
      const a = carry(rig.skull, condL), b = carry(rig.skull, condR);
      axA.set(a.clone().lerp(b, 0.5), b.clone().sub(a), 0.075, 'Nodding axis: through the occipital condyles', show);
      const face = V(0, 0, 1).applyQuaternion(rig.skull.getWorldQuaternion(new THREE.Quaternion()));
      arcA.set(a.clone().lerp(b, 0.5).add(V(0, 0.03, 0)), V(0, 0, 1), face, 0.04, `Head ${c01 + c12 + feLow >= 0 ? 'flexion' : 'extension'} ${Math.abs(total).toFixed(0)}°`, show && Math.abs(total) > 0.5);
    } else {
      axB.set(dens.clone().add(V(0, -0.005, 0)), V(0, 1, 0).applyQuaternion(rig.level.C2.getWorldQuaternion(new THREE.Quaternion())), 0.07, 'Turning axis: through the dens', show);
      const face = V(0, 0, 1).applyQuaternion(rig.skull.getWorldQuaternion(new THREE.Quaternion()));
      arcB.set(dens.clone().add(V(0, 0.045, 0)), V(0, 0, 1), V(face.x, 0, face.z), 0.045, `Head turned ${Math.abs(total).toFixed(0)}° to the ${total >= 0 ? 'left' : 'right'}`, show && Math.abs(total) > 0.5);
    }
    if (move === 'nod') {
      r.push({ label: 'Occiput on atlas (C0-C1)', value: `${c01 >= 0 ? 'flexion' : 'extension'} ${Math.abs(c01).toFixed(0)}° (range about 10° flexion, 15° extension)` });
      r.push({ label: 'Atlas on axis (C1-C2)', value: `${Math.abs(c12).toFixed(0)}° (it adds a little to the nod)` });
      r.push({ label: 'Lower neck (C2-C7)', value: lower ? `${Math.abs(feLow).toFixed(0)}°` : 'Held still: this is a chin tuck or a nod' });
      r.push({ label: 'Main joint for a nod', value: show ? 'The occiput on the atlas (C0-C1): the condyles roll in the cupped facets of the atlas' : 'Reveal to see' });
    } else {
      const share = Math.abs(total) > 0.5 ? Math.round((Math.abs(rot12) / Math.abs(total)) * 100) : 0;
      r.push({ label: 'Atlas on axis (C1-C2)', value: `${Math.abs(rot12).toFixed(0)}° (range about 40° each way)` });
      r.push({ label: 'Occiput on atlas (C0-C1)', value: `${Math.abs(rot01).toFixed(0)}° (about 5° each way)` });
      r.push({ label: 'Lower neck (C2-C7)', value: lower ? `${Math.abs(rotLow).toFixed(0)}° shared between six segments` : 'Held still' });
      r.push({ label: 'Share of the turn at C1-C2', value: show ? `${share}%${lower ? ' (about half of a full turn of the head)' : ''}` : 'Reveal to see', bar: show ? { share: share / 100, color: '#0d9488' } : undefined });
    }
    r.push({ label: 'Total head movement', value: `${Math.abs(total).toFixed(0)}°` });
    r.push({ label: 'Ranges', value: 'Typical values for one segment (White and Panjabi 1990); people vary.' });
  }

  // =====================================================================================================
  // the chosen pair is moved to a fixed place in front of the camera
  const ANCHOR = V(0, 1.0, 0);
  function placeAt(p: THREE.Vector3) { rig.root.position.add(ANCHOR.clone().sub(p)); rig.root.updateMatrixWorld(true); }

  function facetView(r: Readout[], show: boolean) {
    const pair = (FACET_LEVELS as readonly string[]).includes(str('level', 'L3-L4')) ? str('level', 'L3-L4') : 'L3-L4';
    const [up, lo] = pair.split('-') as [Level, string];
    const move = str('move', 'rot');
    const amt = clamp(num('amt', 100), -100, 100) / 100 * cycle(4);
    const rom = SEG_ROM[pair];
    const F = facets.pairs[pair];
    const lowerG: THREE.Object3D = lo === 'S1' ? rig.pelvis : rig.level[lo as Level];
    const lowerMesh = lo === 'S1' ? sacrumMesh : vertMesh[lo as Level];
    setMats((m) => (m === vertMesh[up] ? focusMat : m === lowerMesh ? lowerMat : ghost));
    const ang = move === 'flex' ? (amt >= 0 ? rom.fe * 0.6 * amt : rom.fe * 0.4 * amt) : move === 'side' ? rom.lat * amt : rom.rot * amt;
    pose((d) => {
      if (move === 'flex') d.curve[up] = ang;
      else if (move === 'side') d.lat[up] = ang;
      else d.twist[up] = ang;
    });
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const cL = F?.left ? V3(F.left.c) : V(0.015, 0, -0.04), cR = F?.right ? V3(F.right.c) : V(-0.015, 0, -0.04);
    const mid0 = cL.clone().lerp(cR, 0.5);
    placeAt(carry(lowerG, mid0));
    // discs on the lower vertebra's facets
    const sides: [THREE.Vector3, THREE.Vector3][] = [];
    for (const [i, f] of [[0, F?.left], [1, F?.right]] as const) {
      if (!f) { discs[i].visible = false; continue; }
      const c = carry(lowerG, V3(f.c));
      const n = V3(f.n).transformDirection(rel(lowerG)); // a unit normal; the lower bone does not move here
      discs[i].visible = true;
      (discs[i].material as THREE.MeshBasicMaterial).color.set(0x7c3aed);
      discs[i].position.copy(c);
      discs[i].quaternion.setFromUnitVectors(V(0, 0, 1), n);
      sides.push([c, n]);
    }
    if (sides.length) {
      const [c, n] = sides[1] ?? sides[0];
      // angle from the horizontal: the steepest line in the plane against its horizontal projection
      const u = V(0, 1, 0).addScaledVector(n, -n.y).normalize();
      const h = V(u.x, 0, u.z);
      if (h.lengthSq() < 1e-6) h.set(0, 0, -1);
      arcA.set(c, h.normalize(), u, 0.016, `Facet plane angle: ${F.incl.toFixed(0)}° from the horizontal`, show);
      // angle from the frontal plane, seen from above: the plane's horizontal line against the side-to-side line
      const hl = V(n.z, 0, -n.x).normalize();
      if (hl.x < 0) hl.negate();
      arcB.set(c.clone().add(V(0, 0.006, 0)), V(1, 0, 0), hl, 0.014, `${F.front.toFixed(0)}° from the frontal plane`, show);
    }
    const reg = regionOf(pair);
    const TB = TEXTBOOK[reg];
    names[0].set(wp(vertMesh[up] ? rig.level[up] : rig.root).add(V(0, 0.012, -0.03)), `${up === 'C1' ? 'Atlas' : `Vertebra ${up}`} (moves)`, true);
    names[1].set(carry(lowerG, mid0).add(V(0, -0.02, 0.0)), `${lo === 'S1' ? 'Sacrum' : `Vertebra ${lo}`} (held still)`, true);
    if (sides[0]) names[2].set(sides[0][0], 'Facet joint (left): superior facet of the lower vertebra', true);
    if (sides[1]) names[3].set(sides[1][0], 'Facet joint (right)', true);
    names[4].set(carry(lowerG, mid0).add(V(0, 0.04, 0.025)), 'The rest of the spine (see-through)', true);
    if (reg === 'T') {
      const rib = rig.level[lo as Level].children.find((o) => (o as THREE.Mesh).isMesh && /rib \(left\)/.test(o.name));
      if (rib) { const b = new THREE.Box3().setFromObject(rib); names[5].set(root.worldToLocal(b.getCenter(V())).lerp(carry(lowerG, mid0), 0.6), 'Ribs (see-through): they limit thoracic movement', true); }
    }
    const mv = move === 'flex' ? (ang >= 0 ? 'flexion' : 'extension') : move === 'side' ? `side bending to the ${ang >= 0 ? 'right' : 'left'}` : `rotation to the ${ang >= 0 ? 'left' : 'right'}`;
    r.push({ label: 'Segment', value: `${pair} (${reg === 'C' ? 'neck' : reg === 'T' ? 'thoracic' : 'lumbar'})` });
    r.push({ label: 'Facet plane, measured on these bones', value: F ? `${F.incl.toFixed(0)}° from the horizontal, ${F.front.toFixed(0)}° from the frontal plane (left and right averaged)` : 'Not measured' });
    r.push({ label: 'Textbook', value: `${TB.incl} from the horizontal; ${TB.front}` });
    r.push({ label: 'Movement now', value: `${mv} ${Math.abs(ang).toFixed(1)}°` });
    r.push({ label: 'Typical range at this segment', value: `flexion + extension ${rom.fe}°, side bending ${rom.lat}° each way, rotation ${rom.rot}° each way (White and Panjabi 1990)` });
    r.push({ label: 'What the facets allow', value: show ? TB.allows : 'Reveal to see' });
    const bar = Math.abs(rom.rot) / 12;
    r.push({ label: 'Rotation range at this segment', value: `${rom.rot}° each way`, bar: { share: clamp(bar, 0.03, 1), color: '#0d9488' } });
  }

  // =====================================================================================================
  // posterior-to-anterior pressures, prone. Stiffness felt at the skin (soft tissue and the whole trunk) and the share that
  // is the vertebra's own movement are teaching values, set so a firm lumbar pressure (about 120-150 N) extends the segment
  // pushed by about 2.5-3°, the top of the range Powers et al. (2003) measured (1.2-3.0°).
  const PA = {
    C5: { k: 8, own: 0.05, name: 'C5', r1: 15, lim: 70, max: 80 }, T6: { k: 18, own: 0.08, name: 'T6', r1: 40, lim: 180, max: 200 },
    L3: { k: 12, own: 0.1, name: 'L3', r1: 40, lim: 180, max: 200 }, L4: { k: 12, own: 0.1, name: 'L4', r1: 40, lim: 180, max: 200 },
  } as Record<string, { k: number; own: number; name: string; r1: number; lim: number; max: number }>;
  // first resistance felt (r1) and the end of the range (lim), N: teaching values, much smaller in the neck
  const skinMove = (F: number, k: number, R1: number) => {
    // a soft toe region (easy movement before the first resistance), then stiffer
    const toe = Math.min(F, R1) / k * 1.8;
    return toe + Math.max(0, F - R1) / k;
  };
  function paView(r: Readout[], show: boolean) {
    const lvl = ['C5', 'T6', 'L3', 'L4'].includes(str('level', 'L3')) ? str('level', 'L3') : 'L3';
    const type = str('type', 'central');
    const big = bool('big', true);
    const P = PA[lvl];
    const R1 = P.r1, LIMIT = P.lim;
    const Fmax = clamp(num('force', 120), 0, P.max);
    const F = tAnim === undefined ? Fmax : Fmax * (0.55 + 0.45 * (0.5 - 0.5 * Math.cos(tAnim * Math.PI * 2 / 1.2)));
    const skin = skinMove(F, P.k, R1); // mm
    const own = skin * P.own; // the vertebra's own forward movement, mm
    const mag = big ? 5 : 1;
    const verts = new Set<THREE.Mesh>(Object.values(vertMesh));
    setMats((m) => (m === vertMesh[lvl as Level] ? focusMat : verts.has(m) || m === sacrumMesh ? boneMat : ghost));
    // a local dip: the target moves forward by own, the neighbours by 45% and 15% (teaching profile after Powers 2003);
    // the angles at each joint come from the second differences of that profile over the spacing between levels
    const i = LV.indexOf(lvl as Level);
    const prof = (j: number) => { const k = Math.abs(j - i); return k === 0 ? 1 : k === 1 ? 0.45 : k === 2 ? 0.15 : 0; };
    const spacing = (j: number) => { const a = LV[j], b = LV[j + 1]; return a && b ? wp(rig.level[a]).distanceTo(wp(rig.level[b])) : 0.03; };
    applyDofs(rig, newDofs());
    rig.root.position.set(0, 0, 0);
    rig.root.quaternion.identity();
    rig.root.updateMatrixWorld(true);
    const sp = LV.map((_, j) => spacing(j));
    const dofs = newDofs();
    dofs.headLevel = false;
    dofs.trunkTarget = 0;
    const yOf = (j: number) => -prof(j) * own * mag / 1000; // forward (anterior) displacement of level j, m (negative z in standing = back; here forward)
    // extension (negative flexion) bends the spine so the level moves forward; slope change at joint j:
    for (let j = 0; j < LV.length; j++) {
      const s0 = sp[Math.max(0, j - 1)], s1 = sp[j];
      const slopeIn = (yOf(j) - yOf(j - 1)) / s0, slopeOut = (yOf(j + 1) - yOf(j)) / s1;
      const th = (slopeOut - slopeIn) / D2R; // degrees
      if (Math.abs(th) > 1e-4) dofs.curve[LV[j]] = (dofs.curve[LV[j]] ?? 0) - th;
    }
    // unilateral: the vertebra turns away from the push (pushed on the right, the body turns to the left)
    const rot = type === 'unilateral' ? clamp(own * 1.2, 0, 6) * mag : 0;
    if (rot) dofs.twist[lvl as Level] = rot;
    if (rot && LV[i + 1]) dofs.twist[LV[i + 1]] = -rot; // only the pushed vertebra turns
    // the levelling inside applyDofs spreads the trunk lean over L5-L1; switch it off by asking for the lean we already have
    let sum = 0;
    for (const l of LV.slice(0, LV.indexOf('T1') + 1)) sum += dofs.curve[l] ?? 0;
    dofs.trunkTarget = sum;
    applyDofs(rig, dofs);
    rig.skull.rotation.set(0, 0, 0);
    // prone: face down, head toward +z. The target's place with no pressure is found first (the profile is zero away from
    // the target, so the body stays where it was and only the pushed part moves)
    const prone = () => { rig.root.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };
    const spRest = spinous(lvl as Level);
    applyDofs(rig, Object.assign(newDofs(), { headLevel: false }));
    prone();
    const tip0 = carry(rig.level[lvl as Level], spRest);
    applyDofs(rig, dofs);
    rig.skull.rotation.set(0, 0, 0);
    prone();
    placeAt(tip0);
    // the plinth under the front of the chest and pelvis (bones; about 3 cm of soft tissue allowed)
    const lowY = Math.min(...trunkFront.map((m) => new THREE.Box3().setFromObject(m).min.y));
    root.updateMatrixWorld(true);
    plinth.visible = true;
    plinth.position.set(0, root.worldToLocal(V(0, lowY, 0)).y - 0.03 - 0.03, ANCHOR.z + 0.2);
    const front = carry(rig.level[lvl as Level], bodyFront(lvl as Level));
    // marks: the push and the movement
    const tip = carry(rig.level[lvl as Level], spRest);
    let at = tip.clone();
    if (type === 'unilateral') {
      const fc = facets.pairs[`${lvl}-${LV[i - 1] ?? 'S1'}`] ?? facets.pairs[`${LV[i + 1]}-${lvl}`];
      const c = fc?.right ? V3(fc.right.c) : spRest.clone().add(V(-0.02, 0, 0.01));
      at = carry(rig.level[lvl as Level], V(c.x, c.y, spRest.z + 0.012));
    }
    const len = 0.02 + 0.05 * (F / P.max);
    arrows[0].set(at.clone().add(V(0, len + 0.004, 0)), V(0, -len, 0), `${type === 'central' ? 'Central' : 'Unilateral (right)'} PA pressure ${F.toFixed(0)} N`, show && F > 0.5);
    dots[0].set(tip, type === 'central' ? `Spinous process of ${lvl}` : '', true);
    names[0].set(front, `Body of the ${lvl} vertebra: moves forward ${own.toFixed(1)} mm${big ? ' (drawn 5 times larger)' : ''}`, true);
    const nb = LV[i + 1], na = LV[i - 1];
    if (nb && vertMesh[nb]) names[1].set(carry(rig.level[nb], spinous(nb)), `${nb} above: moves too, less`, true);
    if (na && vertMesh[na]) names[2].set(carry(rig.level[na], spinous(na)), `${na} below: moves too, less`, true);
    names[3].set(front.clone().add(V(0.04, -0.02, 0.06)), 'Lying face down on a plinth (ribs and pelvis see-through)', true);
    if (LV[i + 3]) names[5].set(carry(rig.level[LV[i + 3]], spinous(LV[i + 3])), 'The spine above', true);
    if (type === 'unilateral') names[4].set(at, 'Over the right facet joint', true);
    notes[0].set(tip.clone().add(V(0.05, 0.06, 0)), 'The therapist\'s thumbs or hand (not drawn)', true);
    const grade = F < R1 * 0.9 ? 'Before the first resistance: grades I and II' : F < LIMIT * 0.9 ? 'Into the resistance: grades III and IV' : 'Near the end of the range (grade IV at its limit)';
    const segExt = (2 * own * (1 - 0.45)) / 1000 / ((sp[i] + sp[Math.max(0, i - 1)]) / 2) / D2R;
    // force against movement at the skin, for the graph
    const pts: [number, number][] = [];
    for (let f = 0; f <= P.max; f += P.max / 20) pts.push([f, skinMove(f, P.k, R1)]);
    r.push({ label: 'Pressure', value: `${F.toFixed(0)} N on ${type === 'central' ? `the spinous process of ${lvl}` : `the right side of ${lvl}, over the facet joint`}` });
    r.push({ label: 'Where in the range', value: grade });
    r.push({ label: 'Movement felt under the hand', value: `${skin.toFixed(1)} mm (mostly the soft tissue, ribs and the whole trunk; a teaching value)`,
      curve: { title: 'Pressure against movement under the hand', x: 'Pressure (N)', y: 'Movement (mm)', xMin: 0, xMax: P.max, yMin: 0, yMax: Math.ceil(skinMove(P.max, P.k, R1) + 1), series: [{ label: `${lvl}`, color: '#dc2626', points: pts }], at: [F, skin], marks: [{ x: R1, label: 'First resistance' }, { x: LIMIT, label: 'End' }] } });
    r.push({ label: `${lvl} itself`, value: show ? `moves forward about ${own.toFixed(1)} mm and extends about ${segExt.toFixed(1)}° at the segment (measured on MRI: 1.2-3.0° at the lumbar level pushed; Powers et al. 2003)` : 'Reveal to see' });
    r.push({ label: 'Neighbours', value: show ? `${na ?? '-'} and ${nb ?? '-'} move about half as much: a PA pressure moves more than one segment (Powers et al. 2003)` : 'Reveal to see' });
    if (type === 'unilateral') r.push({ label: 'Turning', value: show ? `${lvl} turns to the left (its spinous process moves right): pushing one side turns the vertebra away from that side` : 'Reveal to see' });
    r.push({ label: 'Teaching values', value: `Stiffness under the hand about ${P.k} N/mm past the first resistance; the vertebra's own share and the first resistance (${R1} N) and end (${LIMIT} N) are teaching values${lvl === 'C5' ? ' (much less force is used in the neck)' : ''}. Forces used by clinicians vary widely (Snodgrass et al. 2006).` });
  }

  // =====================================================================================================
  // thrust against mobilisation on one segment (side lying is not posed: the segment is shown alone, the up side gapping)
  function thrustView(r: Readout[], show: boolean) {
    const reg = str('region', 'lumbar');
    const pair = reg === 'neck' ? 'C4-C5' : 'L4-L5';
    const [up, lo] = pair.split('-') as [Level, Level];
    const tech = str('tech', 'thrust');
    const pop = bool('pop', true);
    const big = bool('big', true);
    const mag = big ? 5 : 1;
    // time course (s): a cycle of 3 s, played; paused shows the peak
    const T = tAnim === undefined ? (tech === 'thrust' ? 1.12 : 0.75) : tAnim % 3;
    const peak = reg === 'neck' ? (tech === 'thrust' ? 100 : 40) : (tech === 'thrust' ? 450 : 120);
    const pre = reg === 'neck' ? 20 : 120;
    const force = (t: number) => {
      if (tech === 'thrust') {
        if (t < 1.0) return pre * Math.min(1, t / 0.6);
        if (t < 1.12) return pre + (peak - pre) * ((t - 1.0) / 0.12);
        if (t < 1.3) return peak - (peak - pre * 0.3) * ((t - 1.12) / 0.18);
        return Math.max(0, pre * 0.3 * (1 - (t - 1.3) / 0.6));
      }
      // mobilisation: grade IV-style oscillations at 2 per second, after a slow build-up
      const base = peak * 0.6 * Math.min(1, t / 0.5);
      return base + peak * 0.4 * (t > 0.5 ? 0.5 - 0.5 * Math.cos((t - 0.5) * Math.PI * 4) : 0);
    };
    const f = force(T);
    // gapping of the up-side facet (mm): thrust about 0.75 mm, positioning alone about 0.5 mm (Cramer et al. 2012),
    // mobilisation taken as a quarter of a millimetre at its peak (a teaching value)
    const gapPeak = tech === 'thrust' ? 0.75 : 0.25;
    const gap = gapPeak * (f / peak);
    const cav = tech === 'thrust' && pop && T > 1.08 && T < 2.4;
    const F = facets.pairs[pair];
    setMats((m) => (m === vertMesh[up] ? focusMat : m === vertMesh[lo] ? lowerMat : ghost));
    // the up side (left) facet opens: the upper vertebra turns a little and moves away along the left facet normal
    const nL = F?.left ? V3(F.left.n) : V(-0.6, 0.3, -0.7).normalize();
    const cL = F?.left ? V3(F.left.c) : V(0.015, 1, -0.04);
    pose(() => undefined);
    rig.root.position.set(0, 0, 0);
    // the upper vertebra (and everything above it) moves away from the lower one along the facet's normal; the groups have
    // no rotation in this pose, so the direction is the same in the parent's frame
    rig.level[up].position.addScaledVector(nL, (gap * mag) / 1000);
    rig.root.updateMatrixWorld(true);
    const cLo = carry(rig.level[lo], cL);
    placeAt(cLo);
    const cLow = carry(rig.level[lo], cL);
    discs[0].visible = true;
    discs[0].position.copy(cLow);
    discs[0].quaternion.setFromUnitVectors(V(0, 0, 1), nL);
    discs[1].visible = true;
    discs[1].position.copy(carry(rig.level[up], cL));
    discs[1].quaternion.setFromUnitVectors(V(0, 0, 1), nL);
    (discs[1].material as THREE.MeshBasicMaterial).color.set(0xf59e0b);
    meas[0].set(cLow, cLow.clone().addScaledVector(nL, (gap * mag) / 1000 + 0.0005), `Facet gap ${gap.toFixed(2)} mm${big ? ' (drawn 5 times larger)' : ''}`, show && gap > 0.02);
    bubble.visible = cav && show;
    bubble.scale.setScalar(0.0038);
    bubble.position.copy(cLow).addScaledVector(nL, 0.0012);
    names[0].set(wp(rig.level[up]).add(V(0.0, 0.015, -0.03)), `Vertebra ${up}`, true);
    notes[1].set(wp(rig.level[up]).add(V(0.0, 0.04, -0.02)), tech === 'thrust' ? 'Thrust: high velocity (fast), low amplitude (small)' : 'Mobilisation: slow, repeated oscillations', true);
    names[1].set(wp(rig.level[lo]).add(V(0.0, -0.015, -0.02)), `Vertebra ${lo} (held)`, true);
    names[2].set(cLow, 'Facet joint on the upper side: it opens (gaps). Purple: lower facet; orange: upper facet', true);
    if (cav && show) names[3].set(bubble.position.clone(), 'Cavitation: a gas cavity forms in the joint fluid (the "pop")', true);
    notes[0].set(wp(rig.level[up]).add(V(0.0, 0.03, -0.06)), reg === 'neck' ? 'The hand gives the thrust at the side of the neck (not drawn)' : 'Side lying: the thrust comes through the pelvis and trunk (body not drawn)', true);
    const pts: [number, number][] = [];
    for (let t = 0; t <= 3; t += 0.02) pts.push([t, force(t)]);
    r.push({ label: 'Technique', value: tech === 'thrust' ? 'Thrust manipulation (high velocity, low amplitude)' : 'Mobilisation (slow, repeated oscillations, grade III-IV)' });
    r.push({ label: 'Force over time', value: `${f.toFixed(0)} N`, curve: { title: 'Force against time', x: 'Time (s)', y: 'Force (N)', xMin: 0, xMax: 3, yMin: 0, yMax: peak * 1.1, series: [{ label: tech, color: tech === 'thrust' ? '#dc2626' : '#2563eb', points: pts }], at: [T, f] } });
    r.push({ label: 'Speed', value: tech === 'thrust' ? 'The thrust rises to its peak in about a tenth of a second, after a slow pre-load; the patient cannot stop it' : 'Slow, about 2 oscillations a second; the patient can stop it at any time' });
    r.push({ label: 'Size of the movement', value: 'Small for both: within the joint\'s normal range, not past it' });
    r.push({ label: 'Facet gapping', value: show ? `${gap.toFixed(2)} mm now; about 0.75 mm after a lumbar thrust and 0.5 mm from side-lying positioning alone (Cramer et al. 2012; MRI)` : 'Reveal to see' });
    r.push({ label: 'Cavitation', value: show ? (tech === 'thrust' ? (pop ? 'A cavity forms in the joint fluid as the surfaces separate: the "pop" (Kawchuk et al. 2015). It shows the joint gapped, not how much.' : 'No pop this time: the outcome is no worse (Flynn et al. 2006)') : 'Usually none with mobilisation') : 'Reveal to see' });
    r.push({ label: 'What the evidence shows', value: 'For chronic low back pain, thrust manipulation helps about as much as other recommended treatments, such as exercise (Rubinstein et al. 2019). For neck pain, thrust and mobilisation give similar results for many people. The pop is not needed for benefit; nothing is "put back in place" (Bialosky et al. 2009).' });
    r.push({ label: 'Teaching values', value: `Forces: ${reg === 'neck' ? 'neck pre-load about 20 N, peak about 100 N' : 'low back pre-load about 120 N, peak about 450 N'}; published values vary widely, peak 17 to 1213 N (Gorrell et al. 2023).` });
  }

  // =====================================================================================================
  function arteryView(r: Readout[], show: boolean) {
    const rot = clamp(num('rot', 70), -80, 80) * cycle(5);
    const ext = clamp(num('ext', 0), -40, 60) * cycle(5);
    // rotation: C0-C1 5°, C1-C2 up to 40°, the rest spread over C2-C7; extension: C0-C1 15°, C1-C2 10°, the rest C2-C7
    const r12 = clamp(rot * 0.55, -40, 40), r01 = clamp(rot * 0.06, -5, 5), rLow = rot - r12 - r01;
    const e01 = clamp(ext * 0.3, -10, 15), e12 = clamp(ext * 0.15, -5, 10), eLow = ext - e01 - e12;
    setMats((m) => (m.parent === rig.skull ? ghost : NECK.some((l) => m.parent === rig.level[l]) ? seeThrough : boneMat));
    pose((d) => {
      spread(d.twist, 'C7', 'C2', rLow);
      spread(d.curve, 'C7', 'C2', -eLow);
      d.twist.C1 = (d.twist.C1 ?? 0) + r12;
      d.curve.C1 = (d.curve.C1 ?? 0) - e12;
    }, () => rig.skull.rotation.set(-e01 * D2R, r01 * D2R, 0));
    const res: { side: string; all: number; c12: number; top: number }[] = [];
    for (const p of artPaths) {
      const ps = posedPath(p);
      const vert = /Vertebral/.test(p.name);
      drawPath(p, ps, true, vert ? 0.0014 : 0.0011);
      if (vert) {
        const L0 = restLen.get(p)!;
        const all = lengthOf(ps), c12 = lengthOf(ps, p.seg[0], p.seg[1]), top = lengthOf(ps, p.seg[1]);
        res.push({ side: p.side, all: (all / L0.all - 1) * 100, c12: (c12 / L0.c12 - 1) * 100, top: (top / L0.top - 1) * 100 });
        const up2 = (lengthOf(ps, p.seg[0]) / (L0.c12 + L0.top) - 1) * 100;
        p.label.set(ps[Math.max(0, p.seg[0])], `Vertebral artery (${p.side})${show ? `: ${up2 >= 0 ? '+' : ''}${up2.toFixed(1)}% above C2` : ''}`, true);
      } else {
        p.label.set(ps[Math.floor(ps.length * 0.6)], `Internal carotid artery (${p.side}; drawn, its stretch is not measured here)`, p.side === 'left');
      }
    }
    names[0].set(carry(rig.level.C2, densTip), 'Axis (C2)', true);
    names[1].set(carry(rig.level.C1, c1Ant), 'Atlas (C1): the arteries loop behind and over it', true);
    names[2].set(carry(rig.level.C5, spinous('C5')).add(V(0, 0, 0.03)), 'Transverse foramina of C6 to C1: the arteries run up through them', true);
    names[3].set(carry(rig.skull, condR).add(V(0, 0.02, -0.01)), 'Into the skull through the foramen magnum (skull see-through)', true);
    const L = res.find((x) => x.side === 'left'), R = res.find((x) => x.side === 'right');
    const above = (x?: { c12: number }) => (x ? x.c12 : 0);
    const more = L && R ? (above(L) > above(R) ? 'left' : 'right') : '-';
    r.push({ label: 'Head position', value: `${Math.abs(rot).toFixed(0)}° turned to the ${rot >= 0 ? 'left' : 'right'}, ${ext >= 0 ? `${ext.toFixed(0)}° extension` : `${(-ext).toFixed(0)}° flexion`}` });
    r.push({ label: 'At C1-C2', value: `${Math.abs(r12).toFixed(0)}° of the turn (the most of any segment)` });
    if (L && R) {
      const fmt = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`;
      r.push({ label: 'Left vertebral artery length (measured)', value: show ? `C2 to C1 ${fmt(L.c12)}, above C1 ${fmt(L.top)}, whole ${fmt(L.all)}` : 'Reveal to see', bar: show ? { share: clamp(Math.abs(L.c12) / 25, 0.02, 1), color: '#dc2626' } : undefined });
      r.push({ label: 'Right vertebral artery length (measured)', value: show ? `C2 to C1 ${fmt(R.c12)}, above C1 ${fmt(R.top)}, whole ${fmt(R.all)}` : 'Reveal to see', bar: show ? { share: clamp(Math.abs(R.c12) / 25, 0.02, 1), color: '#9f1239' } : undefined });
      r.push({ label: 'Stretched more (C2 to C1)', value: show ? (Math.abs(rot) < 5 ? 'Neither much' : `The ${more} artery: the one on the side ${more === (rot >= 0 ? 'left' : 'right') ? 'turned toward' : 'opposite the turn'}. The loop above C1 turns with the atlas and skull, so it changes little here.`) : 'Reveal to see' });
    }
    r.push({ label: 'For comparison', value: 'In cadavers, the artery\'s upper loop stretched about 13% with the head turned away from it and 5% turned toward it, and about 6% in a manipulation; it failed only past about 40% (Symons et al. 2002).' });
    r.push({ label: 'Warning signs: stop and refer', value: 'Dizziness, double vision, difficulty speaking or swallowing, drop attacks, nausea, numbness, nystagmus (the 5 Ds and 3 Ns); new and unusual neck pain or headache, unsteadiness, one-sided weakness (IFOMPT 2023).', tone: 'warn' });
    r.push({ label: 'What the evidence shows', value: 'Holding the neck turned and extended does not reliably find people at risk (Hutting et al. 2013). The framework is a careful history, risk factors (recent neck injury, high blood pressure, a new kind of headache), blood pressure and a neurological check before treating the neck.' });
  }

  function update() {
    hideAll();
    for (const d of discs) d.visible = false;
    bubble.visible = false;
    plinth.visible = false;
    for (const p of artPaths) { p.tube.visible = false; p.label.set(V(), '', false); }
    rig.root.quaternion.identity();
    rig.root.position.set(0, 0, 0);
    for (const [l, p] of pos0) rig.level[l].position.copy(p);
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'facets') facetView(r, show);
    else if (mode === 'pa') paView(r, show);
    else if (mode === 'thrust') thrustView(r, show);
    else if (mode === 'artery') arteryView(r, show);
    else upper(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t > 0 ? t : undefined;
      update();
    },
    readouts: () => out,
  };
}
