// Torque at the hip in one-leg stance, on real bones (stage 57): the right hip bone, femur, patella, tibia and fibula
// (Z-Anatomy; tools/medvr/za_stage55b.py, the 'limb' model, origin = centre of the right femoral head), seen from the
// front. The left half of the pelvis and the left (swing) leg are the right bones mirrored about the midline, which is
// the most medial point of the right pubis (the symphysis).
// The free body is everything above the right (stance) hip: the trunk, head, arms and the left leg. Forces on it in the
// frontal plane: its weight W' (body weight less the stance leg, which is 16.1% of body mass: Winter 2009), any load in
// a hand, the push of a cane held in the left hand, the pull of the right hip abductors on the pelvis, and the push of
// the femoral head (the joint reaction force). Moments about the centre of the femoral head (sum = 0) give the
// abductor force; the sum of forces = 0 gives the joint reaction force (Neumann 2017, chapter 12; LeVeau 2011).
// Measured on these bones: the distance from the head centre to the midline; the abductor line of pull, from the tip of
// the greater trochanter to the middle of the outer surface of the ilium (the gluteus medius origin: the centre of
// the lateral 40% of the ilium's vertices 6-12 cm above the head), and its perpendicular distance from the head centre.
// Formula for the moment arm of W': the free body's centre lies medial to the midline because the left leg hangs on
// the far side: D = m × (0.678 + 0.161 × 2) ÷ 0.839 = 1.19 m, where m = head centre to midline (Winter's fractions).
// Not on the model: the hands (taken 25 cm either side of the midline) and the cane tip (set by a slider).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, dot, forceArrow, line, loadJoint, setLine, sm, tag } from './kineJointParts';

const G = 9.81;
const LEG = 0.161, HAT = 0.678; // Winter (2009): total leg; head, arms and trunk
const HAND_X = 0.25; // hands this far either side of the midline (not on the model)

export async function buildHipTorque(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'limb');
  const root = new THREE.Group();
  const right = new THREE.Group();
  root.add(right);
  for (const [, m] of parts) right.add(m);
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
  left.matrix.copy(mirror);
  // the left leg is lifted: hip flexion of 25° about its own head centre (the mirror of the origin is (2m, 0, 0))
  leftLeg.matrix.makeRotationX(-25 * D2R);
  const floorY = ankle.y - 0.065;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.006, 0.3), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  floor.position.set(mid * medSign * 0.9, floorY - 0.003, 0);
  root.add(floor);
  const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.6 }));
  root.add(cane);
  const bags = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.05), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 })));
  root.add(...bags);

  const fW = forceArrow('#7c3aed', 0.003), fA = forceArrow('#dc2626', 0.003), fJ = forceArrow('#0ea5e9', 0.003), fC = forceArrow('#16a34a', 0.0025), fL = forceArrow('#334155', 0.0025);
  const arrows = [fW, fA, fJ, fC, fL];
  for (const a of arrows) root.add(a.object, a.label);
  const abLine = line('#dc2626', 0.5), dLine = line('#dc2626', 0.95), DLine = line('#7c3aed', 0.95), midLine = line('#94a3b8', 0.6);
  root.add(abLine, dLine, DLine, midLine);
  const headDot = dot('#0ea5e9', 0.004);
  root.add(headDot);
  const dTag = tag('#dc2626'), DTag = tag('#7c3aed'), noteTag = tag('#0f766e');
  root.add(dTag.object, DTag.object, noteTag.object);

  let values: PlayValues = { mass: 70, armAdj: 0, lean: 0, cane: 0, caneDist: 30, load: 0, hand: 'left', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const L = (n: number) => (n < 0.5 ? 0 : 0.03 + 0.16 * Math.sqrt(Math.min(n, 4000) / 1000));
  const vecOf = (f: THREE.Vector3) => f.clone().normalize().multiplyScalar(L(f.length()));
  const cross = (r: THREE.Vector3, f: THREE.Vector3) => r.x * f.y - r.y * f.x; // moment about the head centre (z)
  /** Perpendicular foot from the origin to the line through p with direction u (frontal plane). */
  const foot = (p: THREE.Vector3, u: THREE.Vector3) => p.clone().addScaledVector(u, -p.dot(u));

  /** Everything at once: forces on the free body above the right hip. */
  function solve(mass: number, armAdj: number, leanCm: number, caneFrac: number, caneDist: number, loadKg: number, hand: string) {
    const BW = mass * G;
    const Wp = BW * (1 - LEG);
    const m = mid;
    const xW = (m * (HAT + LEG * 2)) / (1 - LEG) - leanCm / 100; // medial distance of the free body's centre
    const ins = gt.clone().add(V(lat * armAdj / 1000, 0, 0)); // lever arm changed by moving the trochanter sideways
    const uPel = ins.clone().sub(gmOrig).setZ(0).normalize(); // the abductors pull the pelvis towards the trochanter
    const arm = Math.abs(cross(gmOrig, uPel)); // perpendicular distance from the head centre
    const toX = (medial: number) => medial * medSign;
    const pW = V(toX(xW), 0.12, 0), wV = V(0, -Wp, 0);
    const xHand = hand === 'right' ? m - HAND_X : m + HAND_X;
    const pL = V(toX(xHand), -0.12, 0), lV = V(0, -loadKg * G, 0);
    const C = caneFrac / 100 * BW;
    const pC = V(toX(m + caneDist / 100), -0.12, 0), cV = V(0, C, 0);
    const tauKnown = cross(pW, wV) + cross(pL, lV) + cross(pC, cV);
    const per = cross(gmOrig, uPel);
    let Fa = per !== 0 ? -tauKnown / per : 0;
    const needAdductors = Fa < 0;
    if (Fa < 0) Fa = 0;
    const aV = uPel.clone().multiplyScalar(Fa);
    const J = wV.clone().add(lV).add(cV).add(aV).multiplyScalar(-1); // the femoral head on the pelvis
    const tW = Wp * xW; // the adductor torque of W' about the hip
    return { BW, Wp, xW, ins, uPel, arm, pW, wV, pL, lV, pC, cV, C, Fa, aV, J, tW, tauKnown, needAdductors, xHand };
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
    const s = solve(mass, armAdj, lean, caneFrac, caneDist, load, hand);
    // a lean over the stance hip: the trunk would tilt; here the free body's centre moves (the bones stay level)
    fW.set(s.pW.clone().add(V(0, L(s.Wp), 0)), vecOf(s.wV), `Weight above the hip (body weight less the right leg): ${N(s.Wp)}`, show);
    fA.set(gmOrig, vecOf(s.aV), `Right hip abductors on the pelvis: ${N(s.Fa)} (${(s.Fa / s.BW).toFixed(1)} × body weight)`, show && s.Fa > 0.5);
    const jv = vecOf(s.J);
    fJ.set(jv.clone().multiplyScalar(-1), jv, `Joint reaction (femoral head on the pelvis): ${N(s.J.length())} (${(s.J.length() / s.BW).toFixed(1)} × body weight)`, show);
    fC.set(s.pC.clone().add(V(0, -0.1 - L(s.C), 0)), vecOf(s.cV), `Cane in the left hand pushes up: ${N(s.C)}`, show && s.C > 0.5);
    fL.set(s.pL, vecOf(s.lV), `Load in the ${hand} hand: ${load} kg (${N(-s.lV.y)})`, show && load > 0.05);
    headDot.visible = show;
    setLine(abLine, gmOrig, s.ins);
    abLine.visible = show;
    const f = foot(gmOrig, s.uPel);
    setLine(dLine, V(), f);
    dLine.visible = show;
    dTag.set(f.clone().multiplyScalar(0.5).add(V(0, -0.015, 0.01)), `d = ${cm(s.arm)}`, show);
    setLine(DLine, V(0, 0.12, 0), V(s.pW.x, 0.12, 0));
    DLine.visible = show;
    DTag.set(V(s.pW.x / 2, 0.135, 0.01), `D = ${cm(s.xW)}`, show);
    setLine(midLine, V(mid * medSign, 0.2, 0), V(mid * medSign, floorY, 0));
    midLine.visible = show;
    cane.visible = s.C > 0.5;
    const top = -0.12, h = top - floorY;
    cane.scale.set(1, h, 1);
    cane.position.set(s.pC.x, floorY + h / 2, 0.02);
    bags[0].visible = load > 0.05;
    bags[0].position.set(s.pL.x, -0.19, 0.02);
    bags[1].visible = false;
    noteTag.set(V(), '', false);
    const r: Readout[] = [];
    r.push({ label: 'Standing on the right leg: the free body is everything above the right hip', value: `Weight above the hip W' = body weight × (1 − 0.161) = ${N(s.Wp)}` });
    r.push({ label: 'Head centre to the midline (measured on this pelvis, to the pubic symphysis)', value: midFound ? cm(mid) : `${cm(mid)} (estimated)` });
    r.push({ label: "Moment arm of W', D = midline distance × (0.678 + 2 × 0.161) ÷ 0.839, less any lean", value: `${cm(s.xW)}${lean > 0 ? ` (centre moved ${lean.toFixed(0)} cm towards the stance hip)` : ''}`, tone: s.xW < 0 ? 'ok' : undefined });
    r.push({ label: 'Moment arm of the abductors, d (measured: head centre to the line from the greater trochanter to the outer ilium)', value: `${cm(s.arm)}${armAdj ? ` (changed by ${armAdj > 0 ? '+' : ''}${armAdj} mm)` : ''}` });
    r.push({ label: "Torque of W' about the hip = W' × D", value: `${(s.Wp * s.xW).toFixed(1)} N·m` });
    if (s.C > 0.5) r.push({ label: 'Torque of the cane = cane force × its distance from the hip', value: `${N(s.C)} × ${cm(mid + caneDist / 100)} = ${(s.C * (mid + caneDist / 100)).toFixed(1)} N·m` });
    if (load > 0.05) r.push({ label: `Torque of the load in the ${hand} hand (${hand === 'right' ? 'outside the stance hip: it helps' : 'on the far side: it adds'})`, value: `${(load * G * (s.xHand)).toFixed(1)} N·m` });
    r.push({ label: 'Abductor force F = (sum of the other torques) ÷ d', value: s.needAdductors ? 'None: the weight now falls outside the hip' : `${N(s.Fa)} (${(s.Fa / s.BW).toFixed(2)} × body weight)`, tone: s.Fa > 2.5 * s.BW ? 'bad' : s.Fa > 1.5 * s.BW ? 'warn' : 'ok' });
    const ang = Math.atan2(Math.abs(s.J.x), s.J.y) / D2R;
    r.push({ label: 'Joint reaction force (sum of forces = 0)', value: `${N(s.J.length())} (${(s.J.length() / s.BW).toFixed(2)} × body weight), ${Math.round(ang)}° from the vertical`, tone: s.J.length() > 3 * s.BW ? 'bad' : undefined });
    // abductor force against the cane force
    const pts: [number, number][] = [], ptsJ: [number, number][] = [];
    for (let c = 0; c <= 30; c += 2) {
      const t = solve(mass, armAdj, lean, c, caneDist, load, hand);
      pts.push([c, t.Fa / t.BW]);
      ptsJ.push([c, t.J.length() / t.BW]);
    }
    r.push({ label: 'With a cane in the opposite hand', value: `${caneFrac.toFixed(0)}% of body weight on the cane`, curve: {
      title: 'Abductor force and hip joint reaction force against the force on a cane in the opposite hand', x: 'Force on the cane (% of body weight)', y: '× body weight', xMin: 0, xMax: 30, yMin: 0, yMax: Math.max(3.5, ...ptsJ.map((q) => q[1])) * 1.05,
      series: [{ label: 'Abductors', color: '#dc2626', points: pts }, { label: 'Joint reaction', color: '#0ea5e9', points: ptsJ }], at: [caneFrac, s.Fa / s.BW] } });
    r.push({ label: 'Compare (teaching values)', value: 'Neumann\'s one-leg stance example: abductor force about twice body weight, joint reaction about 2.5–3 times body weight' });
    out = r;
  }

  return {
    object: root,
    labels: [...arrows.map((a) => a.label), dTag.object, DTag.object, noteTag.object],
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
