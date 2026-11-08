// Starting positions, posture assessment and motion analysis on the atlas skeleton (stage 60): Z-Anatomy bones posed
// through the kineBody.ts rig; the centre of gravity from Winter's segment masses on the posed skeleton.
//   mode 'positions'  the five fundamental starting positions (standing, kneeling, sitting, lying, hanging) and three
//                     derived ones: the base of support, the height of the centre of gravity and the muscles working.
//   mode 'kyphosis'   thoracic kyphosis: the angle between the upper end plate of T1 and the lower end plate of T12
//                     measured on the posed vertebrae, postural (corrects on standing tall) or structural (does not);
//                     the occiput-to-wall distance.
//   mode 'photo'      side-view photogrammetry: markers on the tragus, C7, acromion, greater trochanter, lateral knee and
//                     lateral malleolus; the craniovertebral angle, the shoulder angle and the body alignment angle.
//   mode 'cobb'       scoliosis seen from behind: the Cobb angle between the most tilted end vertebrae of each curve,
//                     measured on the posed vertebrae, and the forward-bend test with the angle of trunk rotation
//                     (scoliometer) estimated from the rib angles of the apical vertebra.
//   mode 'pregnancy'  the mass of the pregnant uterus in front of the lumbar spine by week, the forward shift of the
//                     centre of gravity, and the backward lean and lordosis that bring it back over the feet.
//   mode 'markers'    3D motion analysis: skin markers on the right leg in walking; the knee angle found from the
//                     markers against the true joint angle, with marker misplacement and skin movement.
// Teaching values (said so on screen): the posture amounts, the uterus mass and position, the skin movement.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, gaitDofs, loadParts, newDofs, spread, zeroLeg, type BodyBases, type Dofs, type Level, type Rig } from './kineBody';
import { D2R, V, forceArrow, line, setLine, sm, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const M = { head: 0.081, trunk: 0.355, pelvis: 0.142, upperArm: 0.028, forearm: 0.016, hand: 0.006, thigh: 0.1, shank: 0.0465, foot: 0.0145 };
const LV: Level[] = ['L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1'];

export async function buildPosture(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  root.add(rig.root);
  const mode = String(preset.mode || 'positions');
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  add(floor);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 1.95), mat(0x1e3a8a));
  const stool = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.38), mat(0x334155));
  const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 10), mat(0x334155));
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 14), mat(0x94a3b8));
  bar.rotation.z = Math.PI / 2;
  const mat2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.9), mat(0x1e3a8a));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2), new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), mat(0xf9a8d4, 0.55));
  add(plinth, stool, stoolLeg, bar, mat2, wall, belly);

  const arrows = { w: forceArrow('#7c3aed', 0.004), b: forceArrow('#dc2626', 0.004) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const gLine = line('#7c3aed', 0.8);
  add(gLine);
  const tags = { a: tag('#334155'), b: tag('#0f766e'), c: tag('#b45309') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const pts = Array.from({ length: 9 }, () => pointMark('#f8fafc', 0.006));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }
  const meas = Array.from({ length: 4 }, (_, i) => measureLine(['#dc2626', '#0d9488', '#2563eb', '#b45309'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const arcs = Array.from({ length: 3 }, (_, i) => angleArc(['#dc2626', '#0d9488', '#2563eb'][i]));
  for (const a of arcs) { add(a.object, a.label); labels.push(a.label); }
  const scolio = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.03), mat(0x0f766e));
  add(scolio);

  let values: PlayValues = { mode, pos: 'standing', type: 'postural', amount: 50, tall: false, fwdHead: 40, kyph: 30, cobb: 30, bend: false, weeks: 32, adapt: true, phase: 20, misplace: 0, sta: true, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;

  // ---------- landmarks stored on their bones (local coordinates taken in the rest pose) ----------
  applyDofs(rig, newDofs());
  rig.root.updateMatrixWorld(true);
  const pin = (host: THREE.Object3D, world: THREE.Vector3) => { const l = host.worldToLocal(world.clone()); return () => host.localToWorld(l.clone()); };
  const R = rig.legs[0];
  const LM = {
    tragus: pin(rig.skull, rig.marks.ear),
    occiput: pin(rig.skull, rig.marks.occiput),
    c7: pin(rig.level.C7, rig.marks.c7),
    acromion: pin(rig.level.T2, rig.marks.shoulder.clone().add(V(0, 0.03, 0))),
    trochanter: pin(R.thigh, rig.marks.trochanter),
    kneeLat: pin(R.thigh, rig.marks.knee.clone().add(V(-0.045, 0, 0))),
    malLat: pin(R.shank, rig.marks.malleolus.clone().add(V(-0.03, -0.005, -0.005))),
    heel: () => wp(R.heel),
    toe: () => wp(R.ball).add(V(0, 0.02, 0)),
    sacrum: pin(rig.pelvis, rig.marks.sacrum),
    t12: pin(rig.level.T12, rig.marks.t12),
    asis: pin(rig.pelvis, R.hipC.clone().add(V(0.0, 0.085, 0.06))),
  };
  // end plates: a vertebra's left-right direction and its top and bottom, in its own frame
  const vDir = (l: Level, v: THREE.Vector3) => { const g = rig.level[l]; return g.localToWorld(v.clone()).sub(g.localToWorld(V())).normalize(); };

  // ---------- centre of gravity ----------
  function cog(extra: [number, THREE.Vector3][] = []) {
    rig.root.updateMatrixWorld(true);
    const l5 = wp(rig.level.L5), c7 = wp(rig.level.C7), vx = wp(rig.vertex), hip = wp(rig.pelvis);
    const list: [number, THREE.Vector3][] = [[M.head, c7.clone().lerp(vx, 0.5)], [M.trunk, l5.clone().lerp(c7, 0.45)], [M.pelvis, hip.clone().lerp(l5, 0.4)]];
    for (const A of rig.arms) {
      const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
      list.push([M.upperArm, sh.clone().lerp(el, 0.436)], [M.forearm, el.clone().lerp(wr, 0.43)], [M.hand, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
    }
    for (const Lg of rig.legs) {
      const h = wp(Lg.thigh), k = wp(Lg.shank), a = wp(Lg.foot);
      list.push([M.thigh, h.clone().lerp(k, 0.433)], [M.shank, k.clone().lerp(a, 0.433)], [M.foot, wp(Lg.heel).lerp(wp(Lg.tip), 0.44)]);
    }
    let m = 0;
    const c = V();
    for (const [f, p] of [...list, ...extra]) { m += f; c.addScaledVector(p, f); }
    return { c: c.multiplyScalar(1 / m), m, list };
  }
  /** Put the lowest bone on the surface at height y, the pelvis above the middle. */
  function rest(y: number, keepXZ = true) {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    if (keepXZ) {
      const hip = wp(rig.pelvis);
      rig.root.position.x -= hip.x;
    }
    rig.root.position.y += y - box.min.y;
    rig.root.updateMatrixWorld(true);
  }
  const plantFeet = () => {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball, Lg.tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y += rig.floorY - low;
    rig.root.updateMatrixWorld(true);
  };

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const p of pts) p.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const a of arcs) a.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    gLine.visible = false;
    plinth.visible = stool.visible = stoolLeg.visible = bar.visible = mat2.visible = wall.visible = belly.visible = scolio.visible = false;
    rig.root.rotation.set(0, 0, 0);
  }
  const showCog = (c: THREE.Vector3, y0: number, show: boolean, what = 'Centre of gravity') => {
    pts[0].set(c, what, true);
    setLine(gLine, c, V(c.x, y0, c.z));
    gLine.visible = show;
    const below = y0 > c.y;
    meas[0].set(V(c.x + 0.25, y0, c.z), V(c.x + 0.25, c.y, c.z), show ? `Centre of gravity ${cm(Math.abs(c.y - y0))} ${below ? 'below the bar' : 'above the support'}` : '', show);
  };

  // ================= starting positions =================
  const POS: Record<string, { name: string; base: string; muscles: string; stab: string; fund: string }> = {
    standing: { name: 'Standing', fund: 'Fundamental', base: 'The feet and the area between them: small', stab: 'Least stable of the five: high centre of gravity, small base', muscles: 'Calf muscles, hip and back extensors and neck muscles keep the body upright (little activity in quiet standing)' },
    kneeling: { name: 'Kneeling', fund: 'Fundamental', base: 'The knees, shins and feet: longer than in standing', stab: 'More stable: lower centre of gravity, larger base', muscles: 'Hip extensors, back extensors and neck muscles' },
    sitting: { name: 'Sitting (on a stool)', fund: 'Fundamental', base: 'The thighs and buttocks on the seat, and the feet', stab: 'Stable: low centre of gravity, large base; the trunk must still be held', muscles: 'Back and neck muscles hold the trunk and head; the legs rest' },
    lying: { name: 'Lying on the back (supine)', fund: 'Fundamental', base: 'The whole back of the body', stab: 'Most stable: lowest centre of gravity, largest base', muscles: 'Almost none: the most relaxed position, but movements must lift the limbs against gravity' },
    hanging: { name: 'Hanging from a bar', fund: 'Fundamental', base: 'The hands on the bar (the body hangs below it)', stab: 'Stable as long as the grip holds (the centre of gravity is below the support)', muscles: 'Finger flexors (grip), shoulder depressors and adductors; the spine is stretched by the legs\' weight' },
    stride: { name: 'Stride standing', fund: 'Derived from standing', base: 'Longer from front to back', stab: 'More stable to forward and backward pushes than standing', muscles: 'As in standing' },
    halfknee: { name: 'Half kneeling', fund: 'Derived from kneeling', base: 'One knee and shin behind, the other foot in front', stab: 'Stable from front to back, less from side to side', muscles: 'Hip extensors of the kneeling leg; hip and knee muscles of the front leg' },
    prone: { name: 'Lying on the front (prone)', fund: 'Derived from lying', base: 'The whole front of the body', stab: 'Very stable', muscles: 'Almost none; used for back and hip extension exercises' },
  };
  function positions(r: Readout[], show: boolean) {
    // playing tours the positions, 2 s each
    const ORDER = ['standing', 'stride', 'kneeling', 'halfknee', 'sitting', 'lying', 'prone', 'hanging'];
    const key = tAnim !== undefined ? ORDER[Math.min(ORDER.length - 1, Math.floor(tAnim * ORDER.length))] : POS[String(values.pos)] ? String(values.pos) : 'standing';
    const P = POS[key];
    const d: Dofs = newDofs();
    let surface = rig.floorY;
    if (key === 'stride') { d.keepLegsVertical = false; d.legs[0] = { ...zeroLeg(), flex: 22 }; d.legs[1] = { ...zeroLeg(), flex: -15, dorsi: 15 }; d.legs[0].dorsi = -8; }
    if (key === 'kneeling') { d.keepLegsVertical = false; for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), knee: 90, dorsi: -45 }; }
    if (key === 'halfknee') { d.keepLegsVertical = false; d.legs[0] = { ...zeroLeg(), knee: 90, dorsi: -45 }; d.legs[1] = { ...zeroLeg(), flex: 90, knee: 90 }; }
    if (key === 'sitting') { d.keepLegsVertical = false; for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 90, knee: 90, abd: 6 }; d.arms[0] = d.arms[1] = { flex: 30, abd: 5, elbow: 70 }; }
    if (key === 'hanging') { d.arms[0] = d.arms[1] = { flex: 175, abd: 8, elbow: 0 }; }
    if (key === 'lying' || key === 'prone') { d.headLevel = false; }
    applyDofs(rig, d);
    if (key === 'lying' || key === 'prone') {
      rig.root.rotation.x = key === 'lying' ? -Math.PI / 2 : Math.PI / 2;
      plinth.visible = true;
      const top = rig.floorY + 0.55;
      plinth.position.set(0, top - 0.03, 0);
      rest(top);
      const hip = wp(rig.pelvis);
      rig.root.position.z -= hip.z;
      rig.root.updateMatrixWorld(true);
      surface = top;
    } else if (key === 'hanging') {
      plantFeet();
      rig.root.position.y += 0.08;
      rig.root.updateMatrixWorld(true);
      const hand = wp(rig.arms[0].hand).add(wp(rig.arms[1].hand)).multiplyScalar(0.5);
      bar.visible = true;
      bar.position.set(0, hand.y + 0.06, hand.z);
      surface = hand.y + 0.06;
    } else if (key === 'sitting') {
      plantFeet();
      const th = wp(R.thigh);
      stool.visible = stoolLeg.visible = true;
      stool.position.set(0, th.y - 0.07, th.z + 0.05);
      stoolLeg.scale.set(1, th.y - 0.09 - rig.floorY, 1);
      stoolLeg.position.set(0, rig.floorY + (th.y - 0.09 - rig.floorY) / 2, th.z + 0.05);
      surface = th.y - 0.05;
    } else if (key === 'kneeling' || key === 'halfknee') {
      mat2.visible = true;
      mat2.position.set(0, rig.floorY + 0.003, 0);
      rest(rig.floorY + 0.018);
      surface = rig.floorY + 0.018;
    } else plantFeet();
    const g = cog();
    showCog(g.c, surface, show);
    arrows.w.set(g.c, V(0, -0.22, 0), `Body weight acts at the centre of gravity: ${N(70 * G)} for 70 kg`, show);
    // where the base is, named on the model
    const baseAt = key === 'hanging' ? wp(rig.arms[0].hand) : key === 'lying' || key === 'prone' ? wp(rig.level.T8) : key === 'sitting' ? wp(R.thigh).add(V(0, -0.06, 0.1)) : key === 'kneeling' || key === 'halfknee' ? wp(R.shank) : wp(R.foot);
    names[0].set(baseAt, `Base of support: ${P.base}`, true);
    names[1].set(wp(rig.level.L3).add(V(0, 0, -0.06)), 'Back extensors', key !== 'lying' && key !== 'prone');
    names[2].set(wp(R.thigh).add(V(0, 0, -0.08)), 'Hip extensors', ['standing', 'kneeling', 'halfknee', 'stride'].includes(key));
    names[3].set(wp(R.shank).lerp(wp(R.foot), 0.4).add(V(0, 0, -0.05)), 'Calf muscles', ['standing', 'stride'].includes(key));
    names[4].set(wp(rig.arms[0].hand), 'Grip: finger flexors', key === 'hanging');
    names[5].set(wp(rig.arms[0].arm).add(V(0, -0.05, -0.04)), 'Shoulder depressors and adductors', key === 'hanging');
    names[6].set(wp(rig.level.C4).add(V(0, 0, -0.05)), 'Neck muscles', ['standing', 'kneeling', 'sitting', 'halfknee', 'stride'].includes(key));
    // standing reference
    r.push({ label: 'Position', value: `${P.name} (${P.fund.toLowerCase()} position)` });
    r.push({ label: 'Base of support', value: P.base });
    r.push({ label: key === 'hanging' ? 'Centre of gravity below the bar (Winter\'s segment masses on this skeleton)' : 'Centre of gravity above the support (Winter\'s segment masses on this skeleton)', value: show ? cm(Math.abs(g.c.y - surface)) : 'Reveal to see', tone: 'ok' });
    r.push({ label: 'Stability', value: show ? P.stab : 'Reveal to see' });
    r.push({ label: 'Muscles working to hold it', value: P.muscles });
    r.push({ label: 'The five fundamental positions (Gardiner)', value: 'Standing, kneeling, sitting, lying and hanging; every other starting position is derived from one of them by changing the arms, legs or trunk' });
    r.push({ label: 'Choosing one', value: 'A low, wide, well-supported position for weak or unsteady people and for the first exercises; a higher, narrower one to make balance and control harder' });
  }

  // ================= kyphosis =================
  /** The direction of the line of vertebral bodies at a level (from the body below to the body above). */
  function tangent(l: Level) {
    const i = LV.indexOf(l);
    const above = l === 'T1' ? rig.level.C7 : rig.level[LV[i + 1]], below = rig.level[LV[i - 1]];
    const t = wp(above).sub(wp(below));
    t.x = 0;
    return t.normalize();
  }
  /** Thoracic kyphosis: the angle between the line of the vertebral bodies at T1 and at T12 (positive = convex backwards). */
  function kyphAngle() {
    rig.root.updateMatrixWorld(true);
    const a = tangent('T12'), b = tangent('T1');
    return Math.atan2(a.z * b.y - a.y * b.z, a.dot(b)) / D2R * -1;
  }
  function kyphosis(r: Readout[], show: boolean) {
    const type = String(values.type || 'postural');
    let amt = clamp(num('amount', 50), 0, 100) / 100;
    if (tAnim !== undefined) amt = sm(0, 0.5, tAnim) * (1 - sm(0.6, 1, tAnim)) * amt + 0.0;
    const tall = values.tall === true;
    const eff = type === 'postural' && tall ? 0 : type === 'structural' && tall ? amt * 0.85 : amt;
    const d = newDofs();
    spread(d.curve, 'T12', 'T1', 40 * eff);
    spread(d.curve, 'C7', 'C3', 12 * eff); // the head comes forward
    d.trunkTarget = 6 * eff;
    applyDofs(rig, d);
    plantFeet();
    const k = kyphAngle();
    // end plate lines at right angles to the line of the vertebral bodies at T1 and T12
    const t1 = tangent('T1'), t12 = tangent('T12');
    const fwdOf = (t: THREE.Vector3) => { const f = V(0, -t.z, t.y).normalize(); return f.z < 0 ? f.multiplyScalar(-1) : f; };
    const p1 = wp(rig.level.T1).add(t1.clone().multiplyScalar(0.012)), p12 = wp(rig.level.T12).add(t12.clone().multiplyScalar(-0.012));
    meas[1].set(p1.clone().addScaledVector(fwdOf(t1), 0.03), p1.clone().addScaledVector(fwdOf(t1), -0.14), 'Upper end plate of T1', true);
    meas[2].set(p12.clone().addScaledVector(fwdOf(t12), 0.03), p12.clone().addScaledVector(fwdOf(t12), -0.14), 'Lower end plate of T12', true);
    pts[1].set(wp(rig.level.T1), 'T1 vertebra', true);
    pts[2].set(wp(rig.level.T12), 'T12 vertebra', true);
    names[0].set(wp(rig.level.T7).add(V(0.0, 0, -0.08)), 'Thoracic spine and ribs', true);
    names[1].set(wp(rig.level.L3).add(V(0, 0, -0.05)), 'Lumbar spine', true);
    // occiput to wall
    rig.root.updateMatrixWorld(true);
    const occ = LM.occiput(), sac = LM.sacrum(), heel = LM.heel();
    const wallZ = Math.min(sac.z - 0.02, heel.z, ...['T6', 'T7', 'T8'].map((l) => rig.level[l as Level].localToWorld(V(0, 0, -0.07)).z));
    wall.visible = true;
    wall.position.set(0, rig.floorY + 1, wallZ);
    const owd = Math.max(0, occ.z - wallZ - baseOwd);
    meas[3].set(V(occ.x, occ.y, wallZ), occ, show ? `Occiput to wall ${cm(owd)}` : 'Occiput to wall', true);
    pts[3].set(occ, 'Occiput', true);
    tags.a.set(V(0, rig.floorY + 1.7, wallZ), 'Wall: heels, buttocks and back touch it', true);
    r.push({ label: 'Type', value: type === 'postural' ? 'Postural (habitual slouching): flexible' : type === 'structural' ? 'Structural (e.g. Scheuermann\'s disease, with wedged vertebrae): stiff' : 'Older adult (osteoporotic wedge fractures, weak back extensors)' });
    r.push({ label: 'Asked to stand tall', value: tall ? 'Yes' : 'No' });
    r.push({ label: 'Kyphosis angle at T1 and T12 (from the line of the vertebral bodies on the posed skeleton)', value: show ? `${Math.round(k)}°` : 'Reveal to see', tone: show ? (k > 50 ? 'bad' : k > 45 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Usual adult range', value: 'About 20–45°, rising with age; above about 50° is usually called hyperkyphosis (Fon et al. 1980)' });
    r.push({ label: 'Occiput-to-wall distance', value: show ? `${cm(owd)}${owd > 0.005 ? ': the head cannot reach the wall' : ''}` : 'Reveal to see', tone: show ? (owd > 0.005 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Telling them apart', value: 'A postural kyphosis straightens on standing tall, lying prone or hanging; a structural one does not, and on forward bending shows a sharp angle' });
    r.push({ label: 'Measured as built', value: `This skeleton's own thoracic curve (nothing added) measures ${Math.round(baseKyph)}° by the same method (X-ray end-plate angles run a little larger); its occiput sits ${cm(baseOwd)} from the wall as built, so the distance shown is what the kyphosis adds` });
  }
  let baseKyph = 0, baseOwd = 0;
  {
    applyDofs(rig, newDofs());
    plantFeet();
    baseKyph = kyphAngle();
    const occ = LM.occiput(), sac = LM.sacrum(), heel = LM.heel();
    const wallZ = Math.min(sac.z - 0.02, heel.z, ...['T6', 'T7', 'T8'].map((l) => rig.level[l as Level].localToWorld(V(0, 0, -0.07)).z));
    baseOwd = occ.z - wallZ;
  }

  // ================= photogrammetry =================
  function photo(r: Readout[], show: boolean) {
    let fh = clamp(num('fwdHead', 40), 0, 100) / 100, ky = clamp(num('kyph', 30), 0, 100) / 100;
    if (tAnim !== undefined) { const f = sm(0, 0.5, tAnim) * (1 - sm(0.6, 1, tAnim)); fh *= f; ky *= f; }
    const d = newDofs();
    spread(d.curve, 'C7', 'C3', 40 * fh);
    spread(d.curve, 'T12', 'T1', 30 * ky);
    d.trunkTarget = 4 * ky;
    applyDofs(rig, d);
    plantFeet();
    const tr = LM.tragus(), c7 = LM.c7(), ac = LM.acromion(), gt = LM.trochanter(), kn = LM.kneeLat(), ml = LM.malLat();
    const marks: [THREE.Vector3, string][] = [[tr, 'Tragus of the ear'], [c7, 'C7 spinous process'], [ac, 'Acromion'], [gt, 'Greater trochanter'], [kn, 'Lateral knee (femoral epicondyle)'], [ml, 'Lateral malleolus']];
    marks.forEach(([p, n], i) => pts[i + 1].set(p, `Marker: ${n}`, true));
    // craniovertebral angle: horizontal through C7 to the line C7-tragus (in the side view: y up, z forward)
    const ang = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.y - a.y, Math.abs(b.z - a.z)) / D2R;
    const cva = ang(c7, tr);
    // body alignment: acromion-trochanter-malleolus (180° = straight)
    const u = ac.clone().sub(gt), w = ml.clone().sub(gt);
    const align = u.angleTo(w) / D2R;
    const horiz = V(0, 0, 1);
    arcs[0].set(c7, horiz, tr.clone().sub(c7), 0.06, show ? `Craniovertebral angle ${Math.round(cva)}°` : 'Craniovertebral angle', true);
    arcs[2].set(gt, u, w, 0.08, show ? `Alignment angle ${Math.round(align)}°` : 'Alignment angle', true);
    meas[1].set(c7, c7.clone().add(V(0, 0, 0.16)), 'Horizontal through C7', true);
    meas[2].set(c7, tr, '', true);
    setLine(gLine, V(ml.x, rig.floorY, ml.z), V(ml.x, rig.floorY + 1.75, ml.z));
    gLine.visible = true;
    tags.a.set(V(ml.x, rig.floorY + 1.75, ml.z), 'Plumb line through the lateral malleolus', true);
    r.push({ label: 'Photograph', value: 'Side view, standing relaxed; markers on the landmarks; angles measured on the photograph (software such as SAPO)' });
    r.push({ label: 'Craniovertebral angle (horizontal at C7 to the tragus)', value: show ? `${Math.round(cva)}°: ${cva < 48 ? 'forward head posture' : 'within the usual range'}` : 'Reveal to see', tone: show ? (cva < 48 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Shoulder angle', value: 'Used for rounded (protracted) shoulders; not measured here, because the shoulder blades on this skeleton are fixed to the chest' });
    r.push({ label: 'Body alignment (acromion, greater trochanter, lateral malleolus)', value: show ? `${Math.round(align)}° (180° = in one line)` : 'Reveal to see' });
    r.push({ label: 'Cut-offs used in studies', value: 'Craniovertebral angle below about 48–50° is often taken as forward head posture (Ruivo et al. 2014); values differ between studies and with age' });
    r.push({ label: 'Good practice', value: 'Same camera height and distance, the camera level and square to the body, a plumb line or level in the picture, markers placed by palpation; the photograph is 2D, so rotation of the body changes the angles' });
  }

  // ================= Cobb angle and forward bend =================
  function cobb(r: Readout[], show: boolean) {
    let C = clamp(num('cobb', 30), 0, 70);
    const bendOn = values.bend === true;
    let bend = bendOn ? 1 : 0;
    if (tAnim !== undefined) bend = bendOn ? sm(0, 0.5, tAnim) * (1 - sm(0.6, 1, tAnim)) : 0;
    if (tAnim !== undefined && !bendOn) C *= sm(0, 0.5, tAnim) * (1 - sm(0.6, 1, tAnim)) + 0.0001;
    const d = newDofs();
    // a right thoracic curve between T5 and T11 and a smaller left lumbar curve; vertebrae turn toward the convex side
    spread(d.lat, 'T11', 'T8', 0.5 * C);
    spread(d.lat, 'T7', 'T5', 0.5 * C);
    spread(d.lat, 'T4', 'T1', -0.45 * C);
    spread(d.lat, 'L4', 'T12', -0.55 * C);
    spread(d.twist, 'T10', 'T6', -0.5 * C);
    d.keepLegsVertical = true;
    d.tilt = 70 * bend;
    d.trunkTarget = 88 * bend;
    d.headLevel = !bend;
    d.arms[0] = d.arms[1] = { flex: 80 * bend, abd: 0, elbow: 0 };
    applyDofs(rig, d);
    plantFeet();
    // tilts in the frontal plane of the body (measured on the vertebrae)
    const tiltOf = (l: Level) => {
      const x = vDir(l, V(1, 0, 0));
      const bodyUp = vDir('L5', V(0, 1, 0)), bodyX = V(1, 0, 0);
      return Math.atan2(x.dot(bodyUp), x.dot(bodyX)) / D2R;
    };
    const tl = LV.map((l) => ({ l, t: tiltOf(l) }));
    const curveCobb = (from: number, to: number) => {
      let best = { a: tl[from], b: tl[from], c: 0 };
      for (let i = from; i <= to; i++) for (let j = i + 1; j <= to; j++) { const c = Math.abs(tl[i].t - tl[j].t); if (c > best.c) best = { a: tl[i], b: tl[j], c }; }
      return best;
    };
    const thor = curveCobb(LV.indexOf('T12'), LV.indexOf('T1'));
    const lum = curveCobb(0, LV.indexOf('T12'));
    // end-plate lines on the end vertebrae of the thoracic curve
    const epl = (l: Level, top: boolean, mi: number, text: string) => {
      const g = rig.level[l];
      const c = g.localToWorld(V(0, top ? 0.012 : -0.01, -0.03));
      const x = vDir(l, V(1, 0, 0));
      meas[mi].set(c.clone().addScaledVector(x, -0.13), c.clone().addScaledVector(x, 0.13), text, true);
    };
    if (!bend && C > 1) {
      epl(thor.b.l, true, 1, `Upper end vertebra: ${thor.b.l}`);
      epl(thor.a.l, false, 2, `Lower end vertebra: ${thor.a.l}`);
      tags.a.set(wp(rig.level.T8).add(V(-0.16, 0, -0.06)), show ? `Cobb angle of the thoracic curve: ${Math.round(thor.c)}°` : 'Cobb angle of the thoracic curve', true);
    }
    names[0].set(wp(rig.level.T8).add(V(0.0, 0, -0.07)), 'Thoracic curve: convex to the right, apex near T8', C > 1);
    names[1].set(wp(rig.level.L2).add(V(0, 0, -0.06)), 'Lumbar curve: convex to the left', C > 1);
    names[2].set(wp(rig.pelvis).add(V(0, 0.04, -0.1)), 'Pelvis', true);
    // the rib angles at the apex: the angle of trunk rotation
    const apex = rig.level.T8;
    const rR = apex.localToWorld(V(-0.065, 0, -0.07)), rL = apex.localToWorld(V(0.065, 0, -0.07));
    const across = rL.clone().sub(rR);
    const spine = vDir('T8', V(0, 1, 0));
    const back = spine.clone().cross(vDir('L5', V(1, 0, 0))).normalize(); // perpendicular to the spine, in the body's midline plane
    const atr = Math.abs(Math.atan2(across.dot(back), across.clone().addScaledVector(back, -across.dot(back)).addScaledVector(spine, -across.dot(spine)).length()) / D2R);
    pts[1].set(rR, 'Ribs: right side (the hump side)', true);
    pts[2].set(rL, 'Ribs: left side', true);
    if (bend > 0.5) {
      scolio.visible = true;
      scolio.position.copy(rR).lerp(rL, 0.5);
      scolio.quaternion.setFromUnitVectors(V(1, 0, 0), across.clone().normalize());
      tags.b.set(scolio.position.clone().add(V(0.12, 0.05, 0)), show ? `Scoliometer: angle of trunk rotation ${Math.round(atr)}°` : 'Scoliometer on the rib hump', true);
    }
    r.push({ label: 'View', value: bend ? 'Forward bend test (Adams), seen from behind: the rib hump shows on the convex side' : 'Standing, seen from behind (as on an X-ray taken from the back)' });
    r.push({ label: 'Cobb angle, thoracic curve (between the end vertebrae, measured on the posed vertebrae)', value: show ? `${Math.round(thor.c)}° (end vertebrae ${thor.b.l} and ${thor.a.l})` : 'Reveal to see', tone: show ? (thor.c >= 40 ? 'bad' : thor.c >= 10 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Cobb angle, lumbar curve', value: show ? `${Math.round(lum.c)}°` : 'Reveal to see' });
    r.push({ label: 'Angle of trunk rotation (scoliometer, estimated from the turn of the apical vertebra and its ribs)', value: show ? `${Math.round(atr)}°${atr >= 7 ? ': refer for an X-ray' : ''}` : 'Reveal to see', tone: show ? (atr >= 7 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'What the numbers mean', value: 'Scoliosis: a Cobb angle of 10° or more with vertebral rotation. In a growing child, about 25–40° is usually braced and above about 45–50° surgery is considered (SOSORT 2016). A scoliometer reading of 7° matches a Cobb angle of about 20° (Bunnell 1984)' });
    r.push({ label: 'How the Cobb angle is measured', value: 'On a standing X-ray: a line along the upper end plate of the most tilted vertebra at the top of the curve and one along the lower end plate at the bottom; the angle between them' });
  }

  // ================= pregnancy =================
  function pregnancy(r: Readout[], show: boolean) {
    let wk = clamp(num('weeks', 32), 0, 40);
    if (tAnim !== undefined) wk = 40 * sm(0, 0.6, tAnim) * (1 - sm(0.75, 1, tAnim));
    const adapt = values.adapt === true;
    const mass = 60; // before pregnancy (kg), a teaching value
    const f = wk / 40;
    const uter = 6.5 * f * f; // kg in front of the spine: fetus, placenta, fluid, uterus and breasts (teaching value)
    const place = (lean: number, lord: number) => {
      const d = newDofs();
      spread(d.curve, 'L5', 'L1', -lord);
      d.trunkTarget = -lean;
      d.legs[0].abd = d.legs[1].abd = 4 * f;
      applyDofs(rig, d);
      plantFeet();
      const bc = rig.level.L4.localToWorld(V(0, -0.01, 0.07 + 0.1 * f));
      const total = mass + uter;
      const g = cog([[uter / mass, bc]]);
      return { bc, g, total };
    };
    // no adaptation, then the lean and lordosis that bring the centre of gravity back over the feet
    const base0 = place(0, 0);
    const z0 = (() => { const d = newDofs(); applyDofs(rig, d); plantFeet(); return cog().c.z; })();
    let lean = 0, lord = 0;
    if (adapt && uter > 0.05) {
      for (let i = 0; i < 30; i++) {
        const t = place(lean, lord);
        const err = t.g.c.z - z0;
        if (Math.abs(err) < 0.0005) break;
        lean += err * 300; // degrees per metre of error
        lean = clamp(lean, 0, 20);
        lord = 0.6 * lean;
      }
    }
    const P = place(lean, lord);
    const R0 = Math.cbrt(Math.max(1e-6, uter / 1000 / ((4 / 3) * Math.PI)));
    belly.visible = uter > 0.05;
    belly.scale.set(R0 * 1.15, R0 * 1.25, R0);
    belly.position.copy(P.bc);
    names[0].set(P.bc.clone().add(V(0, R0, 0)), 'Pregnant uterus (drawn simply)', uter > 0.05);
    names[1].set(wp(rig.level.L3).add(V(0, 0, -0.06)), `Lumbar spine${lord > 1 ? ': more lordosis' : ''}`, true);
    names[2].set(wp(rig.pelvis).add(V(0, 0, 0.12)), 'Pelvis', true);
    names[3].set(wp(R.foot).add(V(0, 0, 0.1)), 'Feet: the base of support', true);
    showCog(P.g.c, rig.floorY, show);
    // the moment at L5/S1 of everything above it (including the uterus): the back extensors must hold it
    const l5 = wp(rig.level.L5);
    let mom = 0;
    for (const [fr, p] of P.g.list) if (p.y > l5.y + 0.01) mom += fr * mass * G * (p.z - l5.z);
    mom += uter * G * (P.bc.z - l5.z);
    names[4].set(l5.clone().add(V(0, 0.06, -0.08)), 'Back extensors', true);
    const shift = (base0.g.c.z - z0) * 100;
    r.push({ label: 'Week of pregnancy', value: `${Math.round(wk)}` });
    r.push({ label: 'Extra mass in front of the spine (fetus, placenta, fluid, uterus, breasts)', value: `${uter.toFixed(1)} kg (a teaching value; total weight gain is usually 11–16 kg)` });
    r.push({ label: 'Centre of gravity moves forward (if the posture did not change)', value: show ? `${shift.toFixed(1)} cm` : 'Reveal to see' });
    r.push({ label: 'Posture change that brings it back over the feet', value: show ? (adapt ? `Upper trunk leans back ${lean.toFixed(1)}°, lumbar lordosis ${lord > 0.5 ? `increases ${lord.toFixed(1)}°` : 'about the same'}` : 'Not shown: switch on "Adapt the posture"') : 'Reveal to see' });
    r.push({ label: 'Moment the back extensors hold at L5/S1', value: show ? (mom >= 0 ? `${mom.toFixed(0)} N·m: the weight above is in front of L5/S1` : `${(-mom).toFixed(0)} N·m the other way: the weight above is now behind L5/S1, so the back extensors rest but the lower lumbar joints take more shear`) : 'Reveal to see', tone: show ? (mom > 15 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Studies', value: 'Pregnant women lean the upper trunk back and increase lumbar lordosis, which keeps the centre of gravity over the feet but raises the force on the lower lumbar joints (Whitcome et al. 2007); the base of support widens and walking slows' });
  }

  // ================= markers (3D motion analysis) =================
  function markers(r: Readout[], show: boolean) {
    const phi = tAnim !== undefined ? (tAnim * 1) % 1 : clamp(num('phase', 20), 0, 100) / 100;
    const mis = clamp(num('misplace', 0), -3, 3) / 100; // knee marker moved forward (+) or back (m)
    const sta = values.sta === true;
    const measureAt = (p: number) => {
      const d = gaitDofs('normal', p, false);
      applyDofs(rig, d);
      plantFeet();
      const hipF = d.legs[0].flex;
      const gt = LM.trochanter(), kn0 = LM.kneeLat(), ml = LM.malLat();
      // skin movement over the thigh: the trochanter marker slides with the skin, about 1 cm per 30° of hip flexion
      const thighDir = kn0.clone().sub(gt).normalize();
      const fwd = V(0, 0, 1).addScaledVector(thighDir, -thighDir.z).normalize();
      const gtM = sta ? gt.clone().addScaledVector(fwd, (hipF / 30) * 0.01) : gt;
      const kn = kn0.clone().addScaledVector(fwd, mis);
      const sag = (v: THREE.Vector3) => V(0, v.y, v.z);
      const th = sag(kn.clone().sub(gtM)), sh = sag(ml.clone().sub(kn));
      const kneeM = th.angleTo(sh) / D2R;
      return { true: d.legs[0].knee, kneeM, gtM, kn, ml, gt };
    };
    const cur: [number, number][] = [], curM: [number, number][] = [];
    for (let p = 0; p <= 1.0001; p += 0.04) { const m = measureAt(p); cur.push([p * 100, m.true]); curM.push([p * 100, m.kneeM]); }
    const m = measureAt(phi);
    const heel = LM.heel(), toe = LM.toe(), asis = LM.asis(), sac = LM.sacrum();
    const mk: [THREE.Vector3, string][] = [[asis, 'Marker: front of the pelvis (anterior superior iliac spine, estimated)'], [sac, 'Marker: sacrum'], [m.gtM, 'Marker: greater trochanter'], [m.kn, `Marker: lateral knee (femoral epicondyle)${Math.abs(mis) > 0.002 ? ', misplaced' : ''}`], [m.ml, 'Marker: lateral malleolus'], [heel, 'Marker: heel'], [toe, 'Marker: second metatarsal head']];
    mk.forEach(([p, n], i) => pts[i + 1].set(p, n, true));
    meas[1].set(m.gtM, m.kn, 'Thigh line from the markers', true);
    meas[2].set(m.kn, m.ml, 'Shank line from the markers', true);
    arcs[0].set(m.kn, m.gtM.clone().sub(m.kn).multiplyScalar(-1), m.ml.clone().sub(m.kn), 0.06, show ? `Knee angle from the markers ${Math.round(m.kneeM)}°` : 'Knee angle from the markers', true);
    tags.a.set(V(0, rig.floorY + 0.05, 0.45), 'Cameras round the room (not drawn) track each marker in 3D', true);
    const err = m.kneeM - m.true;
    r.push({ label: 'Point in the gait cycle (right heel strike = 0%)', value: `${Math.round(phi * 100)}%` });
    r.push({ label: 'True knee flexion (the model)', value: `${Math.round(m.true)}°` });
    r.push({ label: 'Knee flexion from the markers', value: show ? `${Math.round(m.kneeM)}° (${err >= 0 ? '+' : '−'}${Math.abs(err).toFixed(0)}°)` : 'Reveal to see', tone: show ? (Math.abs(err) > 5 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Knee marker', value: Math.abs(mis) < 0.002 ? 'On the lateral femoral epicondyle' : `${Math.abs(mis * 100).toFixed(1)} cm too far ${mis > 0 ? 'forward' : 'back'}` });
    r.push({ label: 'Skin movement over the thigh', value: sta ? 'On: the trochanter marker slides with the skin (about 1 cm per 30° of hip flexion, a teaching value)' : 'Off' });
    r.push({ label: 'Knee angle through the gait cycle', value: `${Math.round(m.true)}° true`, curve: {
      title: 'Knee flexion through one gait cycle: the true angle and the angle found from the markers', x: 'Gait cycle (%)', y: 'Knee flexion (°)', xMin: 0, xMax: 100, yMin: -10, yMax: 75,
      series: [{ label: 'True', color: '#334155', points: cur }, { label: 'From the markers', color: '#dc2626', points: curM, dashed: true }], at: [phi * 100, m.kneeM], marks: [{ x: 60, label: 'Toe off' }] } });
    r.push({ label: 'Errors in motion analysis', value: 'Markers sit on skin, not bone: the skin slides over the bone (soft tissue artefact, up to 2–3 cm on the thigh) and a marker a little off its landmark changes the joint angles, most of all in the frontal and transverse planes' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'kyphosis') kyphosis(r, show);
    else if (mode === 'photo') photo(r, show);
    else if (mode === 'cobb') cobb(r, show);
    else if (mode === 'pregnancy') pregnancy(r, show);
    else if (mode === 'markers') markers(r, show);
    else positions(r, show);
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
      if (t <= 0) tAnim = undefined;
      else tAnim = mode === 'markers' ? (t / 2.2) % 1 : mode === 'positions' ? (t % 16) / 16 : (t % 6) / 6;
      update();
    },
    readouts: () => out,
  };
}
