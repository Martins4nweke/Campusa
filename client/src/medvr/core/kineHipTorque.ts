// Torque at the hip in one-leg stance, on real bones (stage 57, seesaw drawing stage 57a): the right hip bone, femur,
// patella, tibia and fibula (Z-Anatomy; tools/medvr/za_stage55b.py, the 'limb' model, origin = centre of the right
// femoral head), seen from the front. The left half of the pelvis and the left (swing) leg are the right bones mirrored
// about the midline, which is the most medial point of the right pubis (the symphysis).
// The pelvis is drawn as a seesaw: a see-through bar across it at the level of the hip centres, balanced on a fulcrum
// at the right femoral head. Every force acts on the bar at its real distance from the fulcrum: the weight above the
// hip (distance D), the right hip abductors (distance d, along their measured line), a cane in the left hand, a load in
// either hand. Two curved arrows round the fulcrum show the two turning effects; with weak abductors the pelvis and the
// lifted leg tip down on the left (the Trendelenburg sign).
// The free body is everything above the right (stance) hip: the trunk, head, arms and the left leg. Its weight W' is
// body weight less the stance leg (16.1% of body mass: Winter 2009). Moments about the centre of the femoral head
// (sum = 0) give the abductor force; the sum of forces = 0 gives the joint reaction force (Neumann 2017, chapter 12;
// LeVeau 2011).
// Measured on these bones: the distance from the head centre to the midline; the abductor line of pull, from the tip of
// the greater trochanter to the middle of the outer surface of the ilium (the gluteus medius origin: the centre of
// the lateral 40% of the ilium's vertices 6-12 cm above the head), and its perpendicular distance from the head centre.
// Formula for the moment arm of W': the free body's centre lies medial to the midline because the left leg hangs on
// the far side: D = m × (0.678 + 2 × 0.161) ÷ 0.839 = 1.19 m, where m = head centre to midline (Winter's fractions).
// Not on the model: the hands (taken 25 cm either side of the midline) and the cane (30 cm from the midline by default).
// Teaching values: weak abductors can give at most half body weight; the pelvic drop grows with the missing torque
// (up to 12°).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, forceArrow, line, loadJoint, setLine, sm, tag } from './kineJointParts';
import { muscleBand, nameTag, pointMark } from './kineMarks';

const G = 9.81;
const LEG = 0.161, HAT = 0.678; // Winter (2009): total leg; head, arms and trunk
const HAND_X = 0.25; // hands this far either side of the midline (not on the model)
const WEAK = 0.5; // weak abductors: the most they can give, in body weights (teaching value)
const BAR_Z = 0.1; // the seesaw bar lies just in front of the pelvis

export async function buildHipTorque(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'limb');
  const root = new THREE.Group();
  const right = new THREE.Group(); // the stance leg stays put
  const pelR = new THREE.Group(); // the right hip bone: tips with the pelvis
  pelR.matrixAutoUpdate = false;
  root.add(right, pelR);
  for (const [name, m] of parts) (name === 'hip-bone' ? pelR : right).add(m);
  const hip = parts.get('hip-bone');
  // vertices of the hip bone in the model frame
  const hv: THREE.Vector3[] = [];
  if (hip) {
    hip.updateMatrix();
    const a = hip.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) hv.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(hip.matrix));
  }
  const medSign = (info.medial_side_sign as number) || 1;
  // the midline: the most medial point of the pubis (below the head, in front)
  let mid = -Infinity;
  for (const p of hv) if (p.y < 0 && p.y > -0.09) mid = Math.max(mid, p.x * medSign);
  const midFound = Number.isFinite(mid) && mid > 0.03;
  if (!midFound) mid = 0.09;
  // gluteus medius origin: the centre of the lateral 40% of the ilium's vertices 6-12 cm above the head
  const band = hv.filter((p) => p.y > 0.06 && p.y < 0.12).sort((a, b) => a.x * medSign - b.x * medSign);
  const outer = band.slice(0, Math.max(1, Math.floor(band.length * 0.4)));
  const gmOrig = outer.length ? outer.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / outer.length) : V(-0.06 * medSign, 0.09, 0);
  const gt = V3(info.greater_trochanter_tip), ankle = V3(info.ankle_centre);
  const lat = -medSign; // lateral is −x for the right limb
  const toX = (medial: number) => medial * medSign; // a medial distance from the head centre to model x
  // the mirror: x → 2 × midline − x
  const mirror = new THREE.Matrix4().makeTranslation(2 * mid * medSign, 0, 0).multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
  const left = new THREE.Group();
  left.matrixAutoUpdate = false;
  const leftLeg = new THREE.Group();
  leftLeg.matrixAutoUpdate = false;
  left.add(leftLeg);
  root.add(left);
  for (const [name, m] of parts) {
    const c = new THREE.Mesh(m.geometry, m.material);
    c.position.copy(m.position);
    c.quaternion.copy(m.quaternion);
    c.scale.copy(m.scale);
    (name === 'hip-bone' ? left : leftLeg).add(c);
  }
  // the left leg is lifted: hip flexion of 25° about its own head centre (the mirror of the origin is (2m, 0, 0))
  leftLeg.matrix.makeRotationX(-25 * D2R);
  const floorY = ankle.y - 0.065;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.006, 0.3), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  floor.position.set(mid * medSign * 0.9, floorY - 0.003, 0);
  root.add(floor);
  const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.6 }));
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.05), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }));
  root.add(cane, bag);
  // ---- the seesaw ----
  const overlay = (m: THREE.Mesh) => {
    m.renderOrder = 11;
    root.add(m);
    return m;
  };
  const barMat = new THREE.MeshBasicMaterial({ color: 0x7f77dd, transparent: true, opacity: 0.38, depthTest: false });
  const bar = overlay(new THREE.Mesh(new THREE.BoxGeometry(1, 0.012, 0.006), barMat));
  const fulcrum = overlay(new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.028, 3), new THREE.MeshBasicMaterial({ color: 0x378add, transparent: true, opacity: 0.95, depthTest: false })));
  /** A curved arrow round the fulcrum, in front of the pelvis. */
  const arcArrow = (color: number) => {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false });
    const g = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.0022, 6, 40, Math.PI * 0.55), mat);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.018, 12), mat);
    arc.renderOrder = head.renderOrder = 12;
    g.add(arc, head);
    root.add(g);
    return { g, arc, head };
  };
  const turnW = arcArrow(0x7f77dd), turnA = arcArrow(0xe24b4a);

  const fW = forceArrow('#7c3aed', 0.003), fA = forceArrow('#dc2626', 0.003), fJ = forceArrow('#0ea5e9', 0.003), fC = forceArrow('#16a34a', 0.0025), fL = forceArrow('#334155', 0.0025);
  const arrows = [fW, fA, fJ, fC, fL];
  for (const a of arrows) root.add(a.object, a.label);
  const abLine = line('#dc2626', 0.55), dLine = line('#dc2626', 0.95), DLine = line('#7c3aed', 0.95), midLine = line('#94a3b8', 0.6);
  root.add(abLine, dLine, DLine, midLine);
  const dTag = tag('#dc2626', 'measure', 'd: moment arm of the abductors (red line on the bar)'), DTag = tag('#7c3aed', 'measure', 'D: moment arm of the weight (purple line on the bar)'), fulTag = tag('#2563eb', 'name');
  const wTurnTag = tag('#7c3aed', 'arrow', 'Turning effect that drops the lifted side (curved arrow)'), aTurnTag = tag('#dc2626', 'arrow', 'Turning effect that holds the pelvis level (curved arrow)'), pelTag = tag('#b91c1c');
  const midTag = tag('#94a3b8', 'measure', 'Midline of the body (grey line)'), abLineTag = tag('#dc2626', 'measure', 'Line of pull of the abductors (faint red line)');
  const tags = [dTag, DTag, fulTag, wTurnTag, aTurnTag, pelTag, midTag, abLineTag];
  for (const t of tags) root.add(t.object);
  // stage 58c: the bones, the abductor muscles with their origin and insertion, on the model
  const names = { ilium: nameTag(), femur: nameTag(), leftLeg: nameTag(), head: nameTag(), bag: nameTag() };
  for (const t of Object.values(names)) root.add(t.object);
  const abd = muscleBand('#b91c1c', 0.01), gtMark = pointMark('#7f1d1d'), gmMark = pointMark('#7f1d1d');
  root.add(abd.object, abd.label, gtMark.object, gtMark.label, gmMark.object, gmMark.label);

  let values: PlayValues = { mass: 70, armAdj: 0, lean: 0, cane: 0, caneDist: 30, load: 0, hand: 'left', weak: false, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const L = (n: number) => (n < 0.5 ? 0 : 0.03 + 0.16 * Math.sqrt(Math.min(n, 4000) / 1000));
  const vecOf = (f: THREE.Vector3) => f.clone().normalize().multiplyScalar(L(f.length()));
  const cross = (r: THREE.Vector3, f: THREE.Vector3) => r.x * f.y - r.y * f.x; // moment about the head centre (z)

  /** Everything at once: forces on the free body above the right hip. */
  function solve(mass: number, armAdj: number, leanCm: number, caneFrac: number, caneDist: number, loadKg: number, hand: string, weak: boolean) {
    const BW = mass * G;
    const Wp = BW * (1 - LEG);
    const m = mid;
    const xW = (m * (HAT + LEG * 2)) / (1 - LEG) - leanCm / 100; // medial distance of the free body's centre
    const ins = gt.clone().add(V(lat * armAdj / 1000, 0, 0)); // lever arm changed by moving the trochanter sideways
    const uPel = ins.clone().sub(gmOrig).setZ(0).normalize(); // the abductors pull the pelvis towards the trochanter
    const per = cross(gmOrig, uPel); // moment of 1 N of abductor pull
    const arm = Math.abs(per); // perpendicular distance from the head centre
    const pW = V(toX(xW), 0, 0), wV = V(0, -Wp, 0);
    const xHand = hand === 'right' ? m - HAND_X : m + HAND_X;
    const pL = V(toX(xHand), 0, 0), lV = V(0, -loadKg * G, 0);
    const C = (caneFrac / 100) * BW;
    const pC = V(toX(m + caneDist / 100), 0, 0), cV = V(0, C, 0);
    const tauKnown = cross(pW, wV) + cross(pL, lV) + cross(pC, cV);
    let Fa = per !== 0 ? -tauKnown / per : 0;
    const needAdductors = Fa < 0;
    if (Fa < 0) Fa = 0;
    const need = Fa;
    let tilt = 0;
    if (weak && Fa > WEAK * BW) {
      tilt = Math.min(12, ((Fa - WEAK * BW) / BW) * 8); // the pelvis drops on the lifted side (teaching value)
      Fa = WEAK * BW;
    }
    const aV = uPel.clone().multiplyScalar(Fa);
    const J = wV.clone().add(lV).add(cV).add(aV).multiplyScalar(-1); // the femoral head on the pelvis
    // the two turning effects about the head centre (N·m): dropping the lifted side, and holding the pelvis level
    const mag = (t: number) => Math.abs(t);
    const tw = cross(pW, wV), tl = cross(pL, lV), tc = cross(pC, cV), ta = Fa * per;
    const dropSign = Math.sign(tw) || 1;
    const drop = [tw, tl, tc, ta].filter((t) => Math.sign(t) === dropSign).reduce((s, t) => s + mag(t), 0);
    const hold = [tw, tl, tc, ta].filter((t) => Math.sign(t) === -dropSign).reduce((s, t) => s + mag(t), 0);
    return { BW, Wp, xW, ins, uPel, arm, pW, wV, pL, lV, pC, cV, C, Fa, need, aV, J, needAdductors, xHand, tilt, drop, hold, tc, tl };
  }

  function update() {
    const show = values.hideAnswer !== true;
    const mass = Math.max(30, Number(values.mass ?? 70));
    const armAdj = Number(values.armAdj ?? 0);
    const lean = anim !== undefined ? 12 * anim : Math.max(0, Number(values.lean ?? 0));
    const caneFrac = Math.max(0, Number(values.cane ?? 0));
    const caneDist = Number(values.caneDist ?? 30);
    const load = Math.max(0, Number(values.load ?? 0));
    const hand = String(values.hand ?? 'left');
    const weak = values.weak === true;
    const s = solve(mass, armAdj, lean, caneFrac, caneDist, load, hand, weak);
    // the pelvis, the lifted leg and the seesaw tip about the right femoral head (the medial side goes down)
    const Rt = new THREE.Matrix4().makeRotationZ(-s.tilt * D2R * medSign);
    pelR.matrix.copy(Rt);
    left.matrix.copy(Rt.clone().multiply(mirror));
    for (const g of [pelR, left]) g.matrixWorldNeedsUpdate = true;
    const T = (p: THREE.Vector3) => p.clone().applyMatrix4(Rt);
    const onBar = (x: number) => T(V(x, 0, BAR_Z));
    // the bar: from beyond the right hand to beyond the cane
    const x0 = toX(mid - HAND_X - 0.05), x1 = toX(mid + Math.max(HAND_X, caneDist / 100) + 0.06);
    bar.scale.set(Math.abs(x1 - x0), 1, 1);
    bar.position.copy(onBar((x0 + x1) / 2));
    bar.rotation.set(0, 0, -s.tilt * D2R * medSign);
    bar.visible = show;
    fulcrum.position.set(0, -0.006 - 0.014, BAR_Z);
    fulcrum.visible = show;
    // forces on the bar, each at its real distance from the fulcrum
    const wAt = onBar(s.pW.x);
    fW.set(wAt.clone().add(V(0, L(s.Wp), 0)), vecOf(s.wV), `Weight above the hip (body weight less the right leg): ${N(s.Wp)}`, show);
    // the abductors: their real line (trochanter to ilium), the arrow ending where that line crosses the bar
    const o = T(gmOrig);
    const u = s.ins.clone().sub(o).setZ(0).normalize();
    const tCross = Math.abs(u.y) > 1e-3 ? -o.y / u.y : 0; // where the line from the origin reaches the bar's level
    const aAt = o.clone().addScaledVector(u, tCross).setZ(BAR_Z);
    const av = vecOf(u.clone().multiplyScalar(s.Fa));
    fA.set(aAt.clone().sub(av), av, `Right hip abductors pull the pelvis down on this side: ${N(s.Fa)} (${(s.Fa / s.BW).toFixed(1)} × body weight)${weak && s.need > s.Fa ? ', all the weak muscles can give' : ''}`, show && s.Fa > 0.5);
    setLine(abLine, o.clone().setZ(BAR_Z), s.ins.clone().setZ(BAR_Z));
    abLine.visible = show;
    const jv = vecOf(s.J);
    fJ.set(V(0, -0.02, BAR_Z).sub(jv), jv, `Joint reaction: the femoral head pushes up on the pelvis, ${N(s.J.length())} (${(s.J.length() / s.BW).toFixed(1)} × body weight)`, show);
    const cAt = onBar(s.pC.x);
    fC.set(cAt.clone().add(V(0, -L(s.C), 0)), vecOf(s.cV), `Cane in the left hand pushes up: ${N(s.C)}`, show && s.C > 0.5);
    const lAt = onBar(s.pL.x);
    fL.set(lAt, vecOf(s.lV), `Load in the ${hand} hand: ${load} kg (${N(-s.lV.y)})`, show && load > 0.05);
    cane.visible = s.C > 0.5;
    const ch = cAt.y - floorY;
    cane.scale.set(1, Math.max(0.05, ch - 0.02), 1);
    cane.position.set(cAt.x, floorY + ch / 2 - 0.01, 0.02);
    bag.visible = load > 0.05;
    bag.position.copy(lAt).add(V(0, -L(-s.lV.y) - 0.05, -0.08));
    // moment arms along the bar, just above it
    const up = T(V(0, 0.022, BAR_Z)).sub(T(V(0, 0, BAR_Z)));
    const dFoot = aAt.clone();
    setLine(DLine, V(0, 0, BAR_Z).add(up), wAt.clone().add(up));
    DLine.visible = show;
    DTag.set(wAt.clone().add(up).lerp(V(0, 0, BAR_Z).add(up), 0.5), `D = ${cm(s.xW)}: moment arm (lever arm) of the weight`, show);
    setLine(dLine, V(0, 0, BAR_Z).add(up), dFoot.clone().add(up));
    dLine.visible = show;
    dTag.set(dFoot.clone().add(up).lerp(V(0, 0, BAR_Z).add(up), 0.5), `d = ${cm(s.arm)}: moment arm (lever arm) of the abductors`, show);
    fulTag.set(fulcrum.position, 'Fulcrum: the right femoral head', show);
    // names are not answers: always shown
    names.ilium.set(T(gmOrig.clone().add(V(lat * 0.005, 0.035, 0))), 'Right hip bone (ilium)', true);
    names.femur.set(V(0, -0.2, 0).add(V(lat * 0.02, 0, 0)), 'Right femur (standing leg)', true);
    names.leftLeg.set(T(V(toX(2 * mid), -0.2, 0.08)), 'Left leg (lifted)', true);
    names.head.set(V(0, 0, 0.02), 'Head of the right femur', true);
    names.bag.set(bag.position.clone().add(V(0, 0.05, 0)), `Load in the ${hand} hand (the hands are not on the model)`, load > 0.05);
    abd.set(T(gmOrig), s.ins, 'Hip abductors (gluteus medius and minimus)', true, 0.45);
    gmMark.set(T(gmOrig), 'Origin: outer surface of the ilium', true);
    gtMark.set(s.ins, 'Insertion: greater trochanter (femur)', true);
    midTag.set(V(mid * medSign, 0.17, 0), 'Midline (pubic symphysis)', show);
    abLineTag.set(o.clone().setZ(BAR_Z), 'Line of pull of the abductors', show);
    setLine(midLine, V(mid * medSign, 0.2, 0), V(mid * medSign, floorY, 0));
    midLine.visible = show;
    // the two turning arrows round the fulcrum: purple turns the lifted (medial) side down, red turns it up
    const place = (a: ReturnType<typeof arcArrow>, dropSide: boolean, txt: string, tg: typeof wTurnTag, on: boolean) => {
      // the arc spans 0.55π; purple over the top turning clockwise on screen (the lifted, medial side down), red under
      // the fulcrum turning anticlockwise (the medial side up). Mirrored if medial were −x.
      const a0 = dropSide ? 0.25 * Math.PI : 1.2 * Math.PI, r = 0.06;
      a.g.visible = show && on;
      a.g.position.set(0, -0.006, BAR_Z + 0.004);
      a.g.scale.set(medSign, 1, 1);
      a.arc.rotation.set(0, 0, a0);
      const at = dropSide ? a0 : a0 + 0.55 * Math.PI;
      a.head.position.set(Math.cos(at) * r, Math.sin(at) * r, 0);
      a.head.rotation.set(0, 0, dropSide ? at + Math.PI : at);
      tg.set(V(0, -0.006 + (dropSide ? 1 : -1) * r * 1.3, BAR_Z), txt, show && on);
    };
    place(turnW, true, `Turning effect that drops the lifted side: ${s.drop.toFixed(1)} N·m`, wTurnTag, true);
    place(turnA, false, `Turning effect that holds the pelvis level: ${s.hold.toFixed(1)} N·m`, aTurnTag, s.hold > 0.05);
    pelTag.set(T(V(toX(mid + 0.12), 0.1, 0)), `The pelvis drops ${s.tilt.toFixed(0)}° on the lifted side (Trendelenburg sign)`, show && s.tilt > 0.5);

    const r: Readout[] = [];
    r.push({ label: 'Standing on the right leg: the pelvis is a seesaw on the right femoral head', value: `Weight above the hip W' = body weight × (1 − 0.161) = ${N(s.Wp)}` });
    r.push({ label: 'Head centre to the midline (measured on this pelvis, to the pubic symphysis)', value: midFound ? cm(mid) : `${cm(mid)} (estimated)` });
    r.push({ label: "Moment arm of W', D = midline distance × (0.678 + 2 × 0.161) ÷ 0.839, less any lean", value: `${cm(s.xW)}${lean > 0 ? ` (centre moved ${lean.toFixed(0)} cm towards the stance hip)` : ''}`, tone: s.xW < 0 ? 'ok' : undefined });
    r.push({ label: 'Moment arm of the abductors, d (measured: head centre to the line from the greater trochanter to the outer ilium)', value: `${cm(s.arm)}${armAdj ? ` (changed by ${armAdj > 0 ? '+' : ''}${armAdj} mm)` : ''}` });
    const mx = Math.max(s.drop, s.hold, 1);
    r.push({ label: 'Turning effect that drops the lifted side (weight, load on the far side)', value: `${s.drop.toFixed(1)} N·m`, bar: { share: s.drop / mx, color: '#7f77dd' } });
    r.push({ label: 'Turning effect that holds it level (abductors, cane, load on the stance side)', value: `${s.hold.toFixed(1)} N·m${s.tilt > 0.5 ? ': not enough' : ''}`, tone: s.tilt > 0.5 ? 'bad' : undefined, bar: { share: s.hold / mx, color: '#e24b4a' } });
    if (s.C > 0.5) r.push({ label: 'Torque of the cane = cane force × its distance from the hip', value: `${N(s.C)} × ${cm(mid + caneDist / 100)} = ${Math.abs(s.tc).toFixed(1)} N·m` });
    if (load > 0.05) r.push({ label: `Torque of the load in the ${hand} hand (${hand === 'right' ? 'outside the stance hip: it helps' : 'on the far side: it adds'})`, value: `${Math.abs(s.tl).toFixed(1)} N·m` });
    r.push({ label: 'Abductor force F = (sum of the other torques) ÷ d', value: s.needAdductors ? 'None: the weight now falls outside the hip' : `${N(s.Fa)} (${(s.Fa / s.BW).toFixed(2)} × body weight)${weak && s.need > s.Fa ? `; ${N(s.need)} would be needed` : ''}`, tone: weak && s.need > s.Fa ? 'bad' : s.Fa > 2.5 * s.BW ? 'bad' : s.Fa > 1.5 * s.BW ? 'warn' : 'ok' });
    const ang = Math.atan2(Math.abs(s.J.x), s.J.y) / D2R;
    r.push({ label: 'Joint reaction force (sum of forces = 0)', value: `${N(s.J.length())} (${(s.J.length() / s.BW).toFixed(2)} × body weight), ${Math.round(ang)}° from the vertical`, tone: s.J.length() > 3 * s.BW ? 'bad' : undefined });
    r.push({ label: 'Pelvis', value: s.tilt > 0.5 ? `Drops ${s.tilt.toFixed(0)}° on the lifted side (Trendelenburg sign)` : 'Level', tone: s.tilt > 0.5 ? 'bad' : 'ok' });
    // abductor force against the cane force
    const pts: [number, number][] = [], ptsJ: [number, number][] = [];
    for (let c = 0; c <= 30; c += 2) {
      const t = solve(mass, armAdj, lean, c, caneDist, load, hand, false);
      pts.push([c, t.Fa / t.BW]);
      ptsJ.push([c, t.J.length() / t.BW]);
    }
    r.push({ label: 'With a cane in the opposite hand', value: `${caneFrac.toFixed(0)}% of body weight on the cane`, curve: {
      title: 'Abductor force and hip joint reaction force against the force on a cane in the opposite hand', x: 'Force on the cane (% of body weight)', y: '× body weight', xMin: 0, xMax: 30, yMin: 0, yMax: Math.max(3.5, ...ptsJ.map((q) => q[1])) * 1.05,
      series: [{ label: 'Abductors needed', color: '#dc2626', points: pts }, { label: 'Joint reaction', color: '#0ea5e9', points: ptsJ }], at: [caneFrac, s.need / s.BW] } });
    r.push({ label: 'Compare (teaching values)', value: 'Neumann\'s one-leg stance example: abductor force about twice body weight, joint reaction about 2.5–3 times body weight' });
    out = r;
  }

  return {
    object: root,
    labels: [...arrows.map((a) => a.label), ...tags.map((t) => t.object), ...Object.values(names).map((t) => t.object), abd.label, gtMark.label, gmMark.label],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.6, t % 6) * (1 - sm(3.4, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
