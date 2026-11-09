// Function and neuro rehabilitation (stage 69) on the atlas skeleton of the whole-body rig.
//   mode 'bed'  rolling and lying to sitting: five poses from lying on the back to sitting on the edge of the bed (teaching poses)
//   mode 'xfer' standing-pivot and sliding-board transfers: the body moves between two seats; the carer's share of the weight, the
//               load on the carer's low back (share x weight x distance) and the pull needed to slide are worked out (teaching values)
//   mode 'pos'  lying and sitting positions: the bones that lie lowest, found on the meshes, are the pressure points; a toggle shows
//               the joint positions that tend to stiffen when a position is never changed
//   mode 'chair' a drawn wheelchair (simplified) with the rig seated in it: the line of gravity against the rear axle gives the slope at
//               which it tips back or forward; ramp and kerb pushing forces follow from the weights on the wheels
//   mode 'sci'  spinal cord injury level: the key muscle of each level (ISNCSCI worksheet) and which regions are above the lesion
// Not shown (said on screen): the carer's body (a capsule), soft tissue and skin, the cushion, the true shape of the chair, rolling
// resistance of real tyres (a teaching value), incomplete injuries and the sensory side of the injury.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, zeroArm, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const G = 9.81;
const M = { head: 0.081, trunkU: 0.355, pelvis: 0.142, uarm: 0.028, farm: 0.022, thigh: 0.1, shank: 0.0465, foot: 0.0145 }; // Winter (2009)

export const SCI_LEVELS: { id: string; label: string; n: number }[] = [
  { id: 'c4', label: 'C4', n: 4 }, { id: 'c5', label: 'C5', n: 5 }, { id: 'c6', label: 'C6', n: 6 }, { id: 'c7', label: 'C7', n: 7 },
  { id: 'c8', label: 'C8', n: 8 }, { id: 't1', label: 'T1', n: 9 }, { id: 't6', label: 'T6', n: 14 }, { id: 't12', label: 'T12', n: 20 },
  { id: 'l2', label: 'L2', n: 22 }, { id: 'l3', label: 'L3', n: 23 }, { id: 'l4', label: 'L4', n: 24 }, { id: 'l5', label: 'L5', n: 25 }, { id: 's1', label: 'S1', n: 26 },
];
/** The key muscle of each level in the international (ISNCSCI) motor examination, from the worksheet, and what it does. */
export const KEY_MUSCLES: { n: number; level: string; muscle: string; does: string }[] = [
  { n: 5, level: 'C5', muscle: 'Elbow flexors', does: 'bend the elbow' },
  { n: 6, level: 'C6', muscle: 'Wrist extensors', does: 'lift the hand at the wrist (with tenodesis this closes the fingers)' },
  { n: 7, level: 'C7', muscle: 'Elbow extensors', does: 'straighten the elbow (push up, push the wheel)' },
  { n: 8, level: 'C8', muscle: 'Finger flexors', does: 'bend the fingers to grip' },
  { n: 9, level: 'T1', muscle: 'Finger abductors (little finger)', does: 'spread the fingers' },
  { n: 22, level: 'L2', muscle: 'Hip flexors', does: 'lift the thigh' },
  { n: 23, level: 'L3', muscle: 'Knee extensors', does: 'straighten the knee' },
  { n: 24, level: 'L4', muscle: 'Ankle dorsiflexors', does: 'lift the foot at the ankle' },
  { n: 25, level: 'L5', muscle: 'Long toe extensors', does: 'lift the big toe' },
  { n: 26, level: 'S1', muscle: 'Ankle plantar flexors', does: 'push the foot down (push off)' },
];
const BED_STEPS = [
  ['0', 'Lying on the back'],
  ['1', 'Knees bent, arm reaching across'],
  ['2', 'Rolled onto the side'],
  ['3', 'Side-lying, legs over the edge, trunk coming up'],
  ['4', 'Sitting on the edge of the bed'],
];
const BED_TEXT = [
  'Start flat, the legs straight. Rolling begins from here.',
  'Bending the knees puts the feet on the bed so the legs can push or swing, and the reaching arm leads the roll by bringing the shoulder across.',
  'Head, shoulder, then trunk and pelvis turn together toward the side; the top leg is bent and in front, which stops the body rolling back.',
  'The legs are lowered over the edge, which swings the pelvis round and the weight of the legs helps the trunk to rise; the hands push into the bed.',
  'Upright with the hips and knees bent, the hands on the bed beside the hips for support; the feet are ready to be placed on the floor.',
];

export async function buildFunction(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'bed');
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  const tiltG = new THREE.Group();
  const body = new THREE.Group();
  root.add(tiltG); tiltG.add(body); body.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const R = rig.arms[0], RL = rig.legs[0];
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const boneMat = allMeshes[0]?.material as THREE.Material;
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, transparent: o < 1, opacity: o, depthWrite: o >= 1 });

  // ---------- marks ----------
  const names = Array.from({ length: 9 }, () => nameTag());
  const dots = Array.from({ length: 8 }, () => pointMark('#b91c1c', 0.01));
  const arrows = [forceArrow('#dc2626', 0.007), forceArrow('#0f766e', 0.007), forceArrow('#2563eb', 0.007)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const plumbG = new THREE.BufferGeometry();
  plumbG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const plumb = new THREE.Line(plumbG, new THREE.LineBasicMaterial({ color: 0x7c3aed, depthTest: false, transparent: true }));
  plumb.renderOrder = 11; plumb.frustumCulled = false; plumb.visible = false;
  add(plumb);
  // furniture drawn in the body frame (it moves with the tilt of the ramp) and fixed pieces in the room frame
  const furn = new THREE.Group(); body.add(furn);
  const fixed = new THREE.Group(); add(fixed);
  const clearGroup = (g: THREE.Group) => { for (const c of [...g.children]) { g.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); } };
  const hideAll = () => {
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const t of notes) t.object.visible = false;
    plumb.visible = false;
    clearGroup(furn); clearGroup(fixed);
    tiltG.rotation.set(0, 0, 0); tiltG.position.set(0, 0, 0); body.position.set(0, 0, 0);
    rig.root.quaternion.identity(); rig.root.position.set(0, 0, 0);
    for (const m of allMeshes) m.material = boneMat;
  };
  const slab = (w: number, h: number, d: number, c: number, o = 1) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o));
  const put = (g: THREE.Group, m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); g.add(m); return m; };
  const STAND = new THREE.Quaternion();
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const rollQ = (deg: number) => SUPINE.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), deg * D2R)); // + = left side down
  const sit = (d: Dofs, hip = 90, knee = 90) => { for (const i of [0, 1]) d.legs[i] = { ...zeroLeg(), flex: hip, knee }; d.keepLegsVertical = false; return d; };
  const setPose = (q: THREE.Quaternion, d: Dofs) => { rig.root.quaternion.copy(q); applyDofs(rig, d); rig.root.updateMatrixWorld(true); };
  const lowestY = (re: RegExp) => { let lo = Infinity; for (const m of allMeshes) if (re.test(m.name)) lo = Math.min(lo, new THREE.Box3().setFromObject(m).min.y); return lo; };
  const centreAt = (p: THREE.Vector3, to = V(0, 1.0, 0)) => { rig.root.position.add(to.clone().sub(p)); rig.root.updateMatrixWorld(true); };
  const TRUNK = /^(Hip bone|Sacrum|Coccyx)/;
  const midBody = () => wp(rig.pelvis).add(wp(rig.level.T6)).multiplyScalar(0.5);

  // =====================================================================================================
  // rolling and lying to sitting
  function bedView(r: Readout[]) {
    // playing goes through the five steps, 2 s each
    const step = tAnim !== undefined ? Math.floor((tAnim % 10) / 2) : Math.round(clamp(Number(str('step', '0')), 0, 4));
    const toward = str('toward', 'left') === 'right' ? -1 : 1; // +1: roll toward the left
    const d = newDofs();
    let q = SUPINE;
    const arm = (i: number, f: number, a: number, e = 0) => { d.arms[i] = { ...zeroArm(), flex: f, abd: a, elbow: e }; };
    if (step === 0) { q = SUPINE; }
    else if (step === 1) { q = SUPINE; sit(d, 55, 90); const ri = toward === 1 ? 0 : 1; arm(ri, 90, -20 * 0); d.arms[ri] = { ...zeroArm(), flex: 90, abd: 0, elbow: 0, hadd: toward * 40 }; }
    else if (step === 2) { q = rollQ(90 * toward); sit(d, 60, 90); d.legs[toward === 1 ? 1 : 0] = { ...zeroLeg(), flex: 30, knee: 50 }; d.arms[toward === 1 ? 0 : 1] = { ...zeroArm(), flex: 60, abd: 0, elbow: 20 }; }
    else if (step === 3) { q = rollQ(90 * toward).slerp(STAND, 0.55); sit(d, 70, 80); for (const i of [0, 1]) d.arms[i] = { ...zeroArm(), flex: 25, abd: 20, elbow: 20 }; }
    else { q = STAND; sit(d, 90, 90); for (const i of [0, 1]) d.arms[i] = { ...zeroArm(), flex: -15, abd: 25, elbow: 10 }; }
    setPose(q, d);
    centreAt(midBody());
    // the bed: its top lies under the lowest of pelvis and thigh bones; in sitting it ends at the knees
    const top = Math.min(lowestY(TRUNK), lowestY(/^Femur/)) - 0.012;
    const z0 = wp(rig.pelvis).z;
    if (step === 4) {
      const kz = wp(RL.shank).z;
      put(fixed, slab(1.0, 0.14, kz - z0 + 0.62, 0x475569), 0, top - 0.07, (z0 - 0.62 + kz) / 2 + 0.0);
      dots[0].set(wp(RL.foot).add(V(0, -0.06, 0)), '', false);
    } else {
      put(fixed, slab(0.95, 0.14, 2.3, 0x475569), 0, top - 0.07, z0 - (step >= 3 ? 0.4 : 0.0));
    }
    const nm = (i: number) => BED_STEPS[i][1];
    names[0].set(midBody().add(V(0, 0.45, 0)), `Step ${step + 1} of 5`, true);
    r.push({ label: 'Step', value: `${step + 1} of 5: ${nm(step)}` });
    r.push({ label: 'What happens', value: BED_TEXT[step] });
    r.push({ label: 'Rolling toward', value: toward === 1 ? 'The person\'s left side' : 'The person\'s right side' });
    r.push({ label: 'Why this order', value: 'The head, then the shoulders and arm, lead; the pelvis and legs follow. Turning the trunk in segments, with the knees bent, uses the weight of the limbs to help and avoids twisting the spine under load. Whether to roll the body as one piece instead (a log roll) depends on the injury and the instructions given for the person.' });
    r.push({ label: 'Not shown', value: 'The bed rail, pillows and the person\'s hands on the bed in the early steps; the poses are teaching poses, not measured movement. The bed is a drawn slab.' });
  }

  // =====================================================================================================
  // transfers
  function xferView(r: Readout[]) {
    const kind = str('kind', 'pivot') === 'board' ? 'board' : 'pivot';
    const t = tAnim === undefined ? clamp(num('phase', 0), 0, 100) / 100 : 0.5 - 0.5 * Math.cos(((tAnim / 6) % 1) * Math.PI * 2);
    const mass = clamp(num('mass', 70), 40, 120);
    const share = clamp(num('share', kind === 'pivot' ? 30 : 10), 0, 100) / 100;
    const dist = clamp(num('dist', 30), 10, 60) / 100;
    const mu = 0.2; // friction coefficient of a board: a teaching value
    const W = mass * G;
    const feetMid = () => wp(RL.foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
    // the body at time tt: feet fixed at the floor origin; the pivot turns about them, the board slides the whole body sideways
    const poseAt = (tt: number) => {
      const dd = newDofs();
      for (const i of [0, 1]) dd.arms[i] = { ...zeroArm(), flex: 20, abd: kind === 'board' ? 25 : 10, elbow: 30 };
      let yaw = 0, slide = 0;
      if (kind === 'pivot') {
        const rise = tt < 0.3 ? tt / 0.3 : tt > 0.7 ? 1 - (tt - 0.7) / 0.3 : 1;
        const f = 90 * (1 - rise) + 12 * rise;
        for (const i of [0, 1]) dd.legs[i] = { ...zeroLeg(), flex: f, knee: f };
        dd.keepLegsVertical = false;
        dd.curve = { L3: rise * 12, T6: rise * 8 };
        yaw = 90 * clamp((tt - 0.3) / 0.4, 0, 1) * D2R;
      } else {
        sit(dd, 90, 90);
        dd.curve = { L3: 15, T6: 10 };
        slide = clamp(tt, 0, 1) * 0.5;
      }
      applyDofs(rig, dd);
      rig.root.quaternion.setFromAxisAngle(V(0, 1, 0), yaw);
      rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true);
      const fm = feetMid();
      rig.root.position.set(-fm.x + slide, -lowestY(/^(Calcaneus|Talus|Cuboid|Navicular|Metatarsal)/), -fm.z);
      rig.root.updateMatrixWorld(true);
    };
    // seats: where the pelvis is at the start and at the end
    poseAt(0);
    const seatH = Math.min(lowestY(TRUNK), lowestY(/^Femur/)) - 0.012;
    const p0 = wp(rig.pelvis);
    poseAt(1);
    const p1 = wp(rig.pelvis);
    poseAt(t);
    put(fixed, slab(0.42, 0.06, 0.45, 0x475569), p0.x, seatH - 0.03, p0.z + 0.1);
    put(fixed, slab(0.42, 0.06, 0.45, 0x0f766e, 0.9), p1.x, seatH - 0.03, p1.z + (kind === 'pivot' ? 0.0 : 0.1));
    if (kind === 'board') put(fixed, slab(0.62, 0.012, 0.22, 0xb45309), (p0.x + p1.x) / 2, seatH + 0.004, p0.z + 0.1);
    const hip = wp(rig.pelvis);
    const carer = new THREE.Group();
    const cb = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 1.1, 6, 14), mat(0x7c3aed, 0.45));
    cb.position.set(0, 0.85, 0);
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), mat(0x7c3aed, 0.45));
    ch.position.set(0, 1.62, 0);
    carer.add(cb, ch);
    carer.position.set(kind === 'pivot' ? (p0.x + p1.x) / 2 : p0.x, 0, p0.z - dist - 0.12);
    fixed.add(carer);
    const bearing = kind === 'pivot' ? (t > 0.1 && t < 0.9 ? 1 : 0.4) : 0.2;
    const F = share * W * bearing;
    const moment = F * dist;
    const pull = kind === 'board' ? mu * W * (1 - share) : 0;
    arrows[0].set(hip.clone().add(V(0, 0.05, 0)), V(0, -0.22, 0), `Weight ${Math.round(W)} N`, true);
    arrows[1].set(hip.clone().add(V(0, -0.2, -dist * 0.5)), V(0, F > 1 ? Math.min(0.3, 0.07 + (F / W) * 0.3) : 0, 0), `Carer supports ${Math.round(F)} N`, F > 1);
    if (kind === 'board') arrows[2].set(hip.clone().add(V(0.28, -0.05, 0.3)), V(-0.18, 0, 0), `Friction to overcome ${Math.round(pull)} N`, true);
    names[0].set(carer.position.clone().add(V(0, 1.0, 0)), 'Carer (simplified drawing)', true);
    names[1].set(V(p1.x, seatH - 0.12, p1.z + 0.1), 'Chair seat', true);
    names[2].set(V(p0.x, seatH - 0.12, p0.z + 0.1), 'Bed edge', true);
    r.push({ label: 'Transfer', value: kind === 'pivot' ? 'Standing pivot: the person stands, turns about the feet and sits on the chair' : 'Sliding board: the person slides along a board from the bed to a chair at the same height' });
    r.push({ label: 'Body weight', value: `${Math.round(mass)} kg gives ${Math.round(W)} N` });
    r.push({ label: 'Carer\'s share of the weight', value: `${Math.round(share * 100)}% at the moment of greatest effort, so the carer supports about ${Math.round(F)} N at this point of the movement (teaching value; the share depends on what the person can do)` });
    r.push({ label: 'Turning effect on the carer\'s low back', value: `${Math.round(moment)} N·m = ${Math.round(F)} N x ${dist.toFixed(2)} m (the load held ${Math.round(dist * 100)} cm in front of the carer's spine). Halve the distance and the turning effect halves.`, tone: moment > 60 ? 'warn' : 'ok' });
    r.push({ label: 'Pull to slide on the board', value: kind === 'board' ? `${Math.round(pull)} N = friction coefficient ${mu} (teaching value) x the weight on the board (${Math.round((1 - share) * 100)}% of ${Math.round(W)} N). A smooth board and a person who pushes through the arms make this small.` : 'Not used in a standing pivot: the weight is carried on the feet, not slid.' });
    r.push({ label: 'Compare', value: 'In a standing pivot the leg muscles do the lifting and the carer guards the balance; with a board the lift is small, but the pelvis must be slid across a gap. The choice depends on what the person and the carer can do safely; this view does not make it.' });
    r.push({ label: 'Not shown', value: 'The carer\'s real posture and hands, the gait belt, the brakes and footplates, the chair arm that is moved away. In the board transfer the whole body is drawn sliding with the feet, which in practice are placed on the floor. The seats and board are drawn slabs.' });
  }

  // =====================================================================================================
  // positioning, pressure points and contracture
  const POSN: Record<string, { label: string; q: THREE.Quaternion; sit?: boolean }> = {
    supine: { label: 'Lying on the back', q: SUPINE },
    side30: { label: 'Lying tilted 30° to the side (supported with pillows)', q: rollQ(30) },
    side90: { label: 'Lying fully on the side', q: rollQ(90) },
    prone: { label: 'Lying on the front', q: rollQ(180) },
    sitting: { label: 'Sitting upright in a chair', q: STAND, sit: true },
  };
  const CAND: { re: RegExp; name: (near: (p: THREE.Vector3) => boolean, p: THREE.Vector3, pos: string) => string }[] = [
    { re: /^Occipital bone/, name: () => 'Back of the head (occiput)' },
    { re: /^Scapula/, name: () => 'Shoulder blade (scapula)' },
    { re: /^(Sacrum|Coccyx)/, name: () => 'Sacrum and tailbone' },
    { re: /^Hip bone/, name: (_n, _p, pos) => (pos === 'sitting' ? 'Sitting bone (ischial tuberosity)' : 'Hip bone (pelvis)') },
    { re: /^Femur/, name: () => 'Thigh bone' },
    { re: /^Calcaneus/, name: () => 'Heel (calcaneus)' },
    { re: /^Fibula/, name: () => 'Outer ankle bone (lateral malleolus)' },
    { re: /^Ulna/, name: () => 'Elbow (olecranon)' },
    { re: /^Patella/, name: () => 'Kneecap (patella)' },
    { re: /^Humerus/, name: () => 'Upper arm bone (shoulder)' },
  ];
  function posView(r: Readout[]) {
    // playing goes through the positions, 2.5 s each
    const pk = Object.keys(POSN);
    const key = tAnim !== undefined ? pk[Math.floor(tAnim / 2.5) % pk.length] : POSN[str('pos', 'supine')] ? str('pos', 'supine') : 'supine';
    const P = POSN[key];
    const habit = values.habit === true || str('habit', 'off') === 'on';
    const d = newDofs();
    if (P.sit) sit(d, 90, 90);
    else if (habit) {
      for (const i of [0, 1]) { d.legs[i] = { ...zeroLeg(), flex: 30, knee: 40, dorsi: -30, rot: -10 }; d.arms[i] = { ...zeroArm(), flex: 10, abd: 0, elbow: 80, rot: -30, wrist: 30 }; }
    }
    setPose(P.q, d);
    centreAt(midBody());
    // find the bones that lie lowest (in the room), vertex by vertex
    const found: { y: number; p: THREE.Vector3; label: string }[] = [];
    const tmp = V();
    let lo = Infinity;
    const lows: { c: (typeof CAND)[number]; y: number; p: THREE.Vector3; m: THREE.Mesh }[] = [];
    for (const c of CAND) for (const m of allMeshes) {
      if (!c.re.test(m.name)) continue;
      const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      let y = Infinity; const p = V();
      for (let i = 0; i < a.count; i += 3) { tmp.set(a.getX(i), a.getY(i), a.getZ(i)).applyMatrix4(m.matrixWorld); if (tmp.y < y) { y = tmp.y; p.copy(tmp); } }
      lows.push({ c, y, p, m });
      lo = Math.min(lo, y);
    }
    const tol = P.sit ? 0.03 : 0.045;
    for (const l of lows) if (l.y - lo < tol) found.push({ y: l.y, p: root.worldToLocal(l.p.clone()), label: l.c.name(() => true, l.p, key) });
    found.sort((x, y) => x.y - y.y);
    // support surface under the body (the bone-level plane; soft tissue is not drawn)
    const plane = lo - 0.012;
    if (P.sit) put(fixed, slab(0.6, 0.06, 0.55, 0x0f766e, 0.9), 0, plane - 0.03, wp(rig.pelvis).z + 0.1);
    else put(fixed, slab(0.95, 0.12, 2.3, 0x475569), 0, plane - 0.06, wp(rig.pelvis).z - 0.35);
    // group by name so that a left and a right bone appear once each at most
    const used: string[] = [];
    let k = 0;
    for (const f of found) {
      if (k >= 8) break;
      const side = f.p.x < -0.01 ? 'right' : f.p.x > 0.01 ? 'left' : '';
      const nm = `${f.label}${side && !/^(Sacrum|Back of the head)/.test(f.label) ? `, ${side}` : ''}`;
      if (used.includes(nm)) continue;
      used.push(nm);
      dots[k].set(f.p.clone().add(V(0, -0.004, 0)), nm, true);
      k++;
    }
    names[0].set(midBody().add(V(0, 0.4, 0)), P.label, true);
    r.push({ label: 'Position', value: P.label });
    r.push({ label: 'Pressure points (the bones that take the weight)', value: used.length ? used.join('; ') + '. Found as the bones that lie lowest in this pose; the skin over them carries the load, because there is little padding.' : 'None found.' });
    r.push({ label: 'Reading the picture', value: `${used.length} points marked in red. Skin over a bone that takes the weight for a long time is the usual place for a pressure injury; tilting 30° moves the load off the sacrum and the heels onto the side of the pelvis, which has more padding, and pillows keep the knees and ankles from pressing on each other.` });
    r.push({ label: 'Head of the bed', value: 'Teaching pages advise keeping it raised by no more than 30° unless a medical condition needs more, because a more upright position slides the person down and loads the sacrum (one page: AliMed).' });
    r.push({ label: 'How often to turn', value: 'A two-hour schedule is a common starting point for a person who cannot move; the page used says the real frequency depends on the person\'s risk. No figure is built into this view.' });
    r.push({ label: 'If a position is never changed', value: habit ? 'The drawing shows what tends to stiffen: hips and knees bent, ankles pointing down, shoulders turned in, elbows, wrists and fingers bent. Left long enough, the soft tissues shorten and the joint will not reach its full range (a contracture).' : 'Switch on "Show the joint positions that tend to stiffen" to see the usual shortened positions. Change position, move each joint through its range and support the feet at a right angle to counter them.' });
    r.push({ label: 'Not shown', value: 'Skin and padding (the support is drawn at the level of the lowest bone), pillows and heel protectors, the true pressure on each point, and the cushion in a chair. The bed is a drawn slab.' });
  }

  // =====================================================================================================
  // wheelchair: tipping, ramps and kerbs
  const CH = { rW: 0.3, rC: 0.1, chairKg: 15, rolling: 0.02 }; // wheel radii (m), chair mass, rolling coefficient: teaching values
  function wheel(rad: number, tube: number, x: number, y: number, z: number, g: THREE.Group) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(rad, tube, 8, 36), mat(0x111827));
    t.rotation.y = Math.PI / 2; t.position.set(x, y, z); g.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.97, rad * 0.97, 0.005, 28), mat(0x94a3b8, 0.35));
    h.rotation.z = Math.PI / 2; h.position.set(x, y, z); g.add(h);
  }
  function chairView(r: Readout[]) {
    const ground = str('ground', 'ramp') === 'kerb' ? 'kerb' : 'ramp';
    const mass = clamp(num('mass', 70), 40, 120);
    const axleShift = clamp(num('axle', 0), -5, 10) / 100;
    // playing: the ramp steepens from level to 16% (or the kerb rises to 12 cm) and back, over 6 s
    const cy = tAnim !== undefined ? 0.5 - 0.5 * Math.cos(((tAnim % 6) / 6) * Math.PI * 2) : undefined;
    const slope = cy !== undefined ? 16 * cy : clamp(num('slope', 8), 0, 35); // percent
    const hk = cy !== undefined ? 0.12 * cy : clamp(num('kerb', 5), 0, 15) / 100;
    const down = str('dir', 'up') === 'down';
    const d = sit(newDofs(), 90, 90);
    for (const i of [0, 1]) d.arms[i] = { ...zeroArm(), flex: 20, abd: 15, elbow: 70 };
    setPose(STAND, d);
    centreAt(wp(rig.pelvis), V(0, 0.55, 0));
    const footY = lowestY(/^(Calcaneus|Talus|Cuboid|Navicular|Metatarsal)/);
    const y0 = footY - 0.06; // the ground, under a footplate 6 cm below the soles
    const seatY = Math.min(lowestY(TRUNK), lowestY(/^Femur/)) - 0.01;
    const backZ = (() => { let z = Infinity; for (const m of allMeshes) if (/^(Sacrum|Hip bone)/.test(m.name)) z = Math.min(z, new THREE.Box3().setFromObject(m).min.z); return z - 0.045; })();
    const sh = wp(R.arm);
    const axleZ = sh.z + axleShift - 0.02;
    const seatD = 0.42, casterZ = backZ + seatD + 0.03;
    const L = casterZ - axleZ;
    clearGroup(furn);
    const track = 0.29;
    for (const sx of [-1, 1]) {
      wheel(CH.rW, 0.012, sx * track, y0 + CH.rW, axleZ, furn);
      wheel(CH.rC, 0.016, sx * 0.2, y0 + CH.rC, casterZ, furn);
      put(furn, slab(0.02, 0.02, seatD + 0.05, 0x1f2937), sx * 0.235, seatY - 0.01, backZ + seatD / 2); // side rail
      put(furn, slab(0.02, 0.46, 0.02, 0x1f2937), sx * 0.235, seatY + 0.23, backZ); // back post
      put(furn, slab(0.02, seatY - y0 - 0.1, 0.02, 0x1f2937), sx * 0.2, y0 + CH.rC + (seatY - y0 - 0.1) / 2 + 0.08, casterZ - 0.01); // front post
      put(furn, slab(0.02, 0.1, 0.02, 0x1f2937), sx * 0.235, seatY + 0.5, backZ - 0.07); // push handle
    }
    put(furn, slab(0.46, 0.03, seatD, 0x0f766e), 0, seatY - 0.015, backZ + seatD / 2);
    put(furn, slab(0.46, 0.4, 0.03, 0x0f766e), 0, seatY + 0.2, backZ);
    put(furn, slab(0.4, 0.02, 0.18, 0x1f2937), 0, y0 + 0.04, casterZ + 0.0); // footplate
    // centre of mass of rider and chair (Winter segments; the chair mass sits on the seat)
    const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);
    const part: [number, THREE.Vector3][] = [
      [M.head, wp(rig.skull)], [M.trunkU, wp(rig.level.T12)], [M.pelvis, wp(rig.pelvis)],
    ];
    for (const i of [0, 1]) {
      const A = rig.arms[i], Lg = rig.legs[i];
      part.push([M.uarm, mid(wp(A.arm), wp(A.fore))], [M.farm, mid(wp(A.fore), wp(A.hand))], [M.thigh, mid(wp(Lg.thigh), wp(Lg.shank))], [M.shank, mid(wp(Lg.shank), wp(Lg.foot))], [M.foot, wp(Lg.foot)]);
    }
    const com = V(); let ms = 0;
    for (const [w, p] of part) { com.addScaledVector(p, w); ms += w; }
    com.multiplyScalar(1 / ms);
    const Mr = mass, Mc = CH.chairKg;
    const chairCom = V(0, seatY + 0.1, backZ + 0.2);
    const tot = com.clone().multiplyScalar(Mr).addScaledVector(chairCom, Mc).multiplyScalar(1 / (Mr + Mc));
    const Wt = (Mr + Mc) * G;
    const xc = tot.z - axleZ, yc = tot.y - (y0 + CH.rW); // from the rear axle
    const thBack = Math.atan2(xc, yc) / D2R;
    const thFront = Math.atan2(L - xc, yc) / D2R;
    const sl = (deg: number) => Math.tan(deg * D2R) * 100;
    const Wrear = Wt * (L - xc) / L, Wfront = Wt * xc / L;
    // place: tilt about the rear wheel contact
    const pivot = V(0, y0, axleZ);
    const theta = Math.atan(slope / 100) * (ground === 'ramp' ? 1 : 0);
    const sgn = down ? 1 : -1; // rotation about x by -theta raises the front (going up)
    body.position.copy(pivot).negate();
    tiltG.position.copy(pivot);
    tiltG.rotation.x = sgn * theta;
    // ramp slab or kerb block
    clearGroup(fixed);
    if (ground === 'ramp') {
      const rs = slab(0.9, 0.04, 3.2, 0x64748b, 0.9);
      rs.position.set(0, y0 - 0.02, axleZ + 0.5); furn.add(rs);
      put(fixed, slab(0.9, 0.04, 3.2, 0x94a3b8, 0.5), 0, y0 - 0.06, axleZ + 0.5); // level ground for comparison
    } else {
      put(fixed, slab(0.9, 0.04, 3.2, 0x94a3b8, 0.9), 0, y0 - 0.02, axleZ - 0.4);
      put(fixed, slab(0.9, hk + 0.04, 1.6, 0x64748b), 0, y0 + hk / 2 - 0.02, casterZ + 0.3 + 0.8);
    }
    tiltG.updateMatrixWorld(true);
    // the line of gravity through the centre of mass, and the rear wheel contact point
    const toRoot = (p: THREE.Vector3) => root.worldToLocal(body.localToWorld(p.clone()));
    const comW = toRoot(tot);
    const pa = plumb.geometry.getAttribute('position') as THREE.BufferAttribute;
    pa.setXYZ(0, comW.x, comW.y, comW.z); pa.setXYZ(1, comW.x, y0 - 0.0, comW.z); pa.needsUpdate = true; plumb.geometry.computeBoundingSphere();
    plumb.visible = true;
    const wheelC = toRoot(V(0, y0, axleZ));
    dots[0].set(comW, 'Centre of mass (rider and chair)', true);
    dots[1].set(V(0, wheelC.y, wheelC.z).add(V(track, 0, 0)), 'Rear wheel contact with the ground', true);
    arrows[0].set(comW.clone(), V(0, -0.22, 0), `Weight ${Math.round(Wt)} N`, true);
    names[0].set(toRoot(V(0, seatY + 0.45, backZ - 0.08)), 'Wheelchair (simplified drawing)', true);
    r.push({ label: 'Rider and chair', value: `${Math.round(Mr)} kg rider (Winter segment masses for the centre of mass) + ${Mc} kg chair (teaching value) = ${Math.round(Wt)} N` });
    r.push({ label: 'Centre of mass', value: `${(xc * 100).toFixed(0)} cm in front of the rear axle and ${(yc * 100).toFixed(0)} cm above it. The wheels carry ${Math.round(Wrear / Wt * 100)}% of the weight at the rear and ${Math.round(Wfront / Wt * 100)}% at the front casters.` });
    r.push({ label: 'Tips backward at', value: `${thBack.toFixed(0)}° (slope ${sl(thBack).toFixed(0)}%): where the line of gravity falls behind the rear wheels. Moving the axle forward lowers this angle.`, tone: ground === 'ramp' && !down && sl(thBack) < slope ? 'warn' : 'ok' });
    r.push({ label: 'Tips forward at', value: `${thFront.toFixed(0)}° (slope ${sl(thFront).toFixed(0)}%) going down: where the line of gravity passes the front casters. Moving the axle back lowers this angle.`, tone: ground === 'ramp' && down && sl(thFront) < slope ? 'warn' : 'ok' });
    if (ground === 'ramp') {
      const push = (Mr + Mc) * G * (Math.sin(theta) + CH.rolling * Math.cos(theta));
      r.push({ label: 'Ramp', value: `${slope.toFixed(0)}% (about ${(Math.atan(slope / 100) / D2R).toFixed(1)}°), ${down ? 'going down' : 'going up'}. A slope of 1 in 12 is ${(100 / 12).toFixed(1)}%: the maximum running slope for an accessible ramp in the United States access standard (Access Board guide to ramps); this one is ${slope <= 100 / 12 + 0.01 ? 'within that' : 'steeper than that'}.` });
      r.push({ label: down ? 'Braking force needed' : 'Force to push up', value: `${Math.round(down ? Math.max(0, (Mr + Mc) * G * (Math.sin(theta) - CH.rolling * Math.cos(theta))) : push)} N along the slope = weight x (sin of the slope angle ${down ? '−' : '+'} ${CH.rolling} x cos of it); ${CH.rolling} is a teaching value for rolling resistance.` });
    } else {
      const Fk = (Wl: number, rad: number) => (hk >= rad ? NaN : Wl * Math.sqrt(2 * rad * hk - hk * hk) / (rad - hk));
      const ff = Fk(Wfront, CH.rC), fr = Fk(Wrear, CH.rW);
      r.push({ label: 'Kerb', value: `${(hk * 100).toFixed(0)} cm high. The force to lift a wheel of radius r over a step of height h, pulling level at the axle, is the load on it x √(2rh − h²) ÷ (r − h).` });
      r.push({ label: 'Front casters', value: Number.isNaN(ff) ? `Radius ${(CH.rC * 100).toFixed(0)} cm: a kerb this high is not smaller than the wheel's radius, so the caster cannot roll up it. The person tips the chair back to lift the casters on.` : `Radius ${(CH.rC * 100).toFixed(0)} cm: about ${Math.round(ff)} N for the load of ${Math.round(Wfront)} N on them.` });
      r.push({ label: 'Rear wheels', value: Number.isNaN(fr) ? 'The kerb is higher than the wheel.' : `Radius ${(CH.rW * 100).toFixed(0)} cm: about ${Math.round(fr)} N for the load of ${Math.round(Wrear)} N on them (the larger wheel needs a smaller pull).` });
    }
    r.push({ label: 'Not shown', value: 'The real shape of a chair (wheel camber, anti-tip bars, brakes), the rider\'s push on the hand rims, the cushion, and real tyre resistance (a teaching value). The chair is a drawing; the rider\'s bones are real.' });
  }

  // =====================================================================================================
  // spinal cord injury levels
  const regionOf = (m: THREE.Mesh): number | null => {
    if (/^(Humerus|Scapula|Clavicle)/.test(m.name)) return 5;
    const groups: [THREE.Object3D, number][] = [];
    for (const A of rig.arms) groups.push([A.hand, 8], [A.fore, 6], [A.arm, 5]);
    for (const Lg of rig.legs) groups.push([Lg.toes, 24], [Lg.foot, 24], [Lg.shank, 23], [Lg.thigh, 22]);
    // stage 75a: the spine, ribs and skull also hang from the pelvis, so each bone takes the nearest group above it:
    // its own vertebra (C1 to C7 = 1 to 7, T1 to T12 = 9 to 20, L1 to L5 = 21 to 25), the skull (0), an arm or leg part,
    // or the pelvis. Before, every bone above the pelvis was given the pelvis level and turned red at any neck level.
    groups.push([rig.skull, 0]);
    for (const [l, g] of Object.entries(rig.level)) groups.push([g, l[0] === 'C' ? Number(l.slice(1)) : l[0] === 'T' ? 8 + Number(l.slice(1)) : 20 + Number(l.slice(1))]);
    groups.push([rig.pelvis, 22]);
    for (let o: THREE.Object3D | null = m.parent; o; o = o.parent) {
      const g = groups.find((x) => x[0] === o);
      if (g) return g[1];
    }
    return null;
  };
  function sciView(r: Readout[]) {
    // playing goes down the levels, 2 s each
    const lv = tAnim !== undefined ? SCI_LEVELS[Math.floor(tAnim / 2) % SCI_LEVELS.length] : SCI_LEVELS.find((x) => x.id === str('level', 'c6')) ?? SCI_LEVELS[2];
    const d = sit(newDofs(), 90, 90);
    const act = str('move', 'show') === 'show';
    const n = lv.n;
    // the movement left at this level (right arm)
    if (act) {
      if (n >= 7) d.arms[0] = { ...zeroArm(), flex: 15, abd: 20, elbow: 10 }; // elbow straightened, pressing down
      else if (n >= 6) d.arms[0] = { ...zeroArm(), flex: 35, abd: 15, elbow: 90, wrist: -40 }; // wrist extended
      else if (n >= 5) d.arms[0] = { ...zeroArm(), flex: 35, abd: 15, elbow: 100 };
      if (n >= 22) d.legs[0] = { ...zeroLeg(), flex: 120, knee: 90 };
      if (n >= 23) d.legs[0] = { ...zeroLeg(), flex: 90, knee: 5 };
    }
    setPose(STAND, d);
    centreAt(midBody());
    const ok = mat(0x14b8a6), lost = mat(0xdc2626);
    for (const m of allMeshes) {
      const v = regionOf(m);
      m.material = v === null ? boneMat : v <= n ? ok : lost;
    }
    const level = rig.level[('T' + 6) as keyof typeof rig.level];
    void level;
    const work = KEY_MUSCLES.filter((k) => k.n <= n), lose = KEY_MUSCLES.filter((k) => k.n > n);
    const top = KEY_MUSCLES.filter((k) => k.n <= n).pop();
    names[0].set(wp(rig.skull).add(V(0.3, 0.1, 0)), `Injury at ${lv.label}: red = below the level`, true);
    r.push({ label: 'Neurological level', value: `${lv.label}: the lowest segment with normal function on both sides. In this complete injury everything below is red.` });
    r.push({ label: 'Last key muscle that works', value: top ? `${top.level}: ${top.muscle.toLowerCase()} (${top.does}).` : 'None of the ten key muscles works: the injury is above C5.' });
    r.push({ label: 'Key muscles that work', value: work.length ? work.map((k) => `${k.level} ${k.muscle.toLowerCase()}`).join('; ') : 'None' });
    r.push({ label: 'Key muscles that do not work', value: lose.length ? lose.map((k) => `${k.level} ${k.muscle.toLowerCase()}`).join('; ') : 'None: all ten key muscles work.' });
    r.push({ label: 'Hand function', value: n >= 8 ? 'Finger flexors work, so the person can grip actively.' : n >= 6 ? 'Wrist extensors work but the finger flexors do not: lifting the wrist closes the fingers by tenodesis (see the tenodesis view).' : 'No active wrist or finger movement.' });
    r.push({ label: 'The key muscles are from', value: 'The international standards worksheet (ISNCSCI): C5 elbow flexors, C6 wrist extensors, C7 elbow extensors, C8 finger flexors, T1 little-finger abductors, L2 hip flexors, L3 knee extensors, L4 ankle dorsiflexors, L5 long toe extensors, S1 ankle plantar flexors.' });
    r.push({ label: 'Not shown', value: 'Sensation, the muscles between the key muscles, incomplete injuries (where some movement can remain below the level), the difference between the bony level and the neurological level, and breathing and bladder control. Colours show the region of each bone, not every muscle.' });
  }

  function update() {
    hideAll();
    const r: Readout[] = [];
    if (mode === 'xfer') xferView(r);
    else if (mode === 'pos') posView(r);
    else if (mode === 'chair') chairView(r);
    else if (mode === 'sci') sciView(r);
    else bedView(r);
    out = r;
  }
  update();
  void lerp; void pointMark;

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
