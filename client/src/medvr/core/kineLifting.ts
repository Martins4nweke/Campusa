// Lifting, carrying and sitting on the whole atlas skeleton (stage 58): Z-Anatomy bones posed through the kineBody.ts rig.
//   mode 'lift'  lifting a box from the floor with a stoop (knees straight, back bent) or a squat (knees bent, back
//                more upright), the box close to or away from the body. The torque about L5/S1 of everything above it
//                (head, trunk above L5, arms, box) is held by the back extensors acting about 5 cm behind the disc; the
//                disc is pressed by that muscle force plus the weight above it along the spine (a static estimate).
//   mode 'bag'   a school bag on the back, on both shoulders or one: the body leans to keep the centre of gravity
//                over the feet, found by a search on the posed skeleton.
//   mode 'desk'  sitting at a workstation: chair, desk and screen heights give the knee, elbow and neck angles.
// Segment masses and centres: Winter (2009). The point L5/S1 is the rig's L5 joint (the top of the L5/S1 disc,
// estimated from the bone shapes). The back extensor moment arm (5 cm) is after McGill (2016); the disc force limits
// (3400 N action limit, 6400 N maximum) are NIOSH's (Waters et al. 1993). Teaching values: the lifting postures, the
// bag's centre (12 cm behind the thoracic spine), the eye-level and neck-flexion rules, the head-load table after
// Hansraj (2014).

import * as THREE from 'three';
import { bodyOutline } from './kineBuild';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, spread, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { D2R, V, forceArrow, line, setLine, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

const G = 9.81;
const ERECTOR_ARM = 0.05; // metres behind the L5/S1 disc (McGill 2016)
const NIOSH_AL = 3400, NIOSH_MAX = 6400; // N, disc compression (Waters et al. 1993)
const TRUNK_ABOVE_L5 = 0.355; // thorax and abdomen (Winter 2009); the pelvis lies below L5/S1
const HEAD = 0.081;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export async function buildLifting(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  root.add(rig.root);
  const outline = bodyOutline(rig); // stage 63b: the see-through outline, in views with the body build controls
  outline.setVisible(false);
  root.add(outline.tag.object);
  const mode = String(preset.mode || 'lift');
  const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.3), mat(0xb45309));
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.14), mat(0x1d4ed8));
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.42), mat(0x334155));
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 10), mat(0x334155));
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.03), mat(0x334155, 0.85));
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.6), mat(0x78716c, 0.9));
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.03), mat(0x0f172a));
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.14), mat(0x475569));
  root.add(floor, box, bag, seat, leg, back, desk, screen, kb);

  const fM = forceArrow('#dc2626', 0.004), fW = forceArrow('#7c3aed', 0.004), fB = forceArrow('#b45309', 0.004), fC = forceArrow('#0ea5e9', 0.004);
  const arrows = [fM, fW, fB, fC];
  for (const a of arrows) root.add(a.object, a.label);
  const armLine = line('#b45309', 0.95), gLine = line('#7c3aed', 0.7), gaze = line('#0ea5e9', 0.8), horiz = line('#94a3b8', 0.7);
  root.add(armLine, gLine, gaze, horiz);
  const t1 = tag('#b45309', 'measure', 'Moment arm of the load about L5/S1 (brown line)'), t2 = tag('#7c3aed', 'measure', 'Line of gravity (purple line)'), t3 = tag('#0ea5e9', 'measure', 'Line of gaze (blue line)'), t4 = tag('#0f766e');
  // stage 58e: the disc, the low back and the forearm named on the model
  const nmDisc = nameTag('#0ea5e9'), nmBack = nameTag(), nmFore = nameTag(), nmCog = nameTag('#7c3aed');
  rig.level.L5.add(nmDisc.object, nmBack.object);
  rig.arms[0].fore.add(nmFore.object);
  root.add(nmCog.object);
  nmDisc.set(V(0, -0.02, 0.02), 'L5/S1 disc (the compression acts here)');
  nmBack.set(V(0, 0.04, -0.07), 'Back extensor muscles (erector spinae)');
  nmFore.set(V(0, -0.12, 0.02), 'Forearm');
  const tags = [t1, t2, t3, t4, nmCog];
  for (const t of tags) root.add(t.object);

  let values: PlayValues = { mode, method: 'stoop', progress: 0, boxKg: 15, reach: 0, mass: 70, bagPct: 15, straps: 'both', seatH: 40, deskH: 68, screenH: 0, slump: false, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(0)} cm`;
  const L = (n: number) => (n < 0.5 ? 0 : 0.04 + 0.15 * Math.sqrt(Math.min(n, 8000) / 1000));
  rig.root.updateMatrixWorld(true);
  const restAnkle = rig.legs.map((Lg) => wp(Lg.foot));
  const restKnee = wp(rig.legs[0].shank).y; // knee centre height standing (the rest pose stands on the floor)

  /** Feet on the floor at their resting spots. */
  function plant() {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const now = wp(rig.legs[0].foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
    const want = restAnkle[0].clone().add(restAnkle[1]).multiplyScalar(0.5);
    rig.root.position.x += want.x - now.x;
    rig.root.position.z += want.z - now.z;
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball, Lg.tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y += rig.floorY - low;
    rig.root.updateMatrixWorld(true);
  }
  /** Turn the arms (both) so the upper arm points at a world angle from the vertical (+ forwards), elbows as given. */
  function aimArms(d: Dofs, worldDeg: number, elbow: number, abd = 0) {
    d.arms[0] = { flex: worldDeg, abd, elbow };
    d.arms[1] = { flex: worldDeg, abd, elbow };
    for (let it = 0; it < 3; it++) {
      applyDofs(rig, d);
      rig.root.updateMatrixWorld(true);
      const sh = wp(rig.arms[0].arm), el = wp(rig.arms[0].fore);
      const a = Math.atan2(el.z - sh.z, sh.y - el.y) / D2R;
      d.arms[0].flex += worldDeg - a;
      d.arms[1].flex = d.arms[0].flex;
    }
    applyDofs(rig, d);
  }
  const handsMid = () => wp(rig.arms[0].hand).add(wp(rig.arms[1].hand)).multiplyScalar(0.5);

  /** Segments above L5/S1 with their masses (fraction of body mass) and centres, from the posed skeleton. */
  function above() {
    rig.root.updateMatrixWorld(true);
    const l5 = wp(rig.level.L5), c7 = wp(rig.level.C7), vx = wp(rig.vertex);
    const segs: [number, THREE.Vector3][] = [[HEAD, c7.clone().lerp(vx, 0.5)], [TRUNK_ABOVE_L5, l5.clone().lerp(c7, 0.45)]];
    for (const A of rig.arms) {
      const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
      segs.push([0.028, sh.clone().lerp(el, 0.436)], [0.016, el.clone().lerp(wr, 0.43)], [0.006, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
    }
    return { l5, c7, segs };
  }
  /** Torque about L5/S1 (+ flexes the trunk), extensor force, disc compression and shear, for extra loads. */
  function back5(mass: number, extra: [number, THREE.Vector3][]) {
    const { l5, c7, segs } = above();
    let M = 0, W = 0;
    for (const [f, p] of segs) {
      M += f * mass * G * (p.z - l5.z);
      W += f * mass * G;
    }
    for (const [kg, p] of extra) {
      M += kg * G * (p.z - l5.z);
      W += kg * G;
    }
    const Fm = Math.max(0, M / ERECTOR_ARM);
    const axis = c7.clone().sub(l5).normalize(); // the trunk's long axis above L5
    const lean = Math.atan2(axis.z, axis.y); // forward lean from the vertical
    const comp = Fm + W * Math.cos(lean), shear = W * Math.sin(lean);
    return { M, W, Fm, comp, shear, lean: lean / D2R, l5 };
  }

  /** Lifting posture at a point of the lift (0 = at the floor, 1 = upright). */
  function poseLift(method: string, p: number, reach: number) {
    const d = newDofs();
    const q = 1 - p;
    if (method === 'squat') {
      d.keepLegsVertical = false;
      const k = 115 * q, alpha = 0.55 * k, beta = 0.45 * k;
      d.tilt = 0.45 * alpha;
      d.trunkTarget = 0.62 * alpha + 6 * q;
      for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: alpha + d.tilt, knee: k, dorsi: beta, abd: 6 * q };
    } else {
      d.keepLegsVertical = true;
      const lean = 88 * q;
      d.tilt = 0.5 * lean;
      d.trunkTarget = lean;
      for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), knee: 6 * q, dorsi: 3 * q };
    }
    d.headLevel = false;
    plantWith(d);
    // arms: hang straight down, or reach forwards to a box held away from the body
    const sh = wp(rig.arms[0].arm);
    const armLen = wp(rig.arms[0].arm).distanceTo(wp(rig.arms[0].fore)) + wp(rig.arms[0].fore).distanceTo(wp(rig.arms[0].hand)) + 0.06;
    const shins = Math.max(wp(rig.legs[0].shank).z, wp(rig.legs[0].tip).z - 0.1);
    const front = method === 'squat' ? Math.max(0, shins + 0.17 - sh.z) : 0; // a box cannot pass through the knees
    const want = front + reach;
    const ang = Math.asin(clamp(want / armLen, -0.95, 0.95)) / D2R;
    aimArms(d, ang, 0);
    plantWith(d, true);
    return d;
  }
  function plantWith(d: Dofs, again = false) {
    if (!again) applyDofs(rig, d);
    plant();
  }

  function update() {
    outline.fromValues(values);
    for (const o of [box, bag, seat, leg, back, desk, screen, kb]) o.visible = false;
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const l of [armLine, gLine, gaze, horiz]) l.visible = false;
    for (const t of tags) t.set(V(), '', false);
    const show = values.hideAnswer !== true;
    const mass = clamp(Number(values.mass ?? 70), 30, 150);
    const BW = mass * G;
    const r: Readout[] = [];

    if (mode === 'lift') {
      const method = values.method === 'squat' ? 'squat' : 'stoop';
      const p = tAnim !== undefined ? tAnim : clamp(Number(values.progress ?? 0) / 100, 0, 1);
      const kg = clamp(Number(values.boxKg ?? 15), 0, 40);
      const reach = clamp(Number(values.reach ?? 0) / 100, 0, 0.4);
      const solve = (m: string, pp: number) => {
        poseLift(m, pp, reach);
        const hm = handsMid();
        const bc = hm.clone().add(V(0, -0.1, 0));
        return { ...back5(mass, kg > 0 ? [[kg, bc]] : []), bc };
      };
      // curves for both methods, then pose the one shown
      const ptsS: [number, number][] = [], ptsQ: [number, number][] = [];
      for (let x = 0; x <= 100; x += 10) {
        ptsS.push([x, solve('stoop', x / 100).comp]);
        ptsQ.push([x, solve('squat', x / 100).comp]);
      }
      const s = solve(method, p);
      box.visible = kg > 0;
      box.position.copy(s.bc);
      box.rotation.set(0, 0, 0);
      const boxArm = s.bc.z - s.l5.z;
      setLine(armLine, s.l5, V(s.l5.x, s.l5.y, s.bc.z));
      armLine.visible = show && kg > 0;
      t1.set(V(s.l5.x, s.l5.y + 0.03, (s.l5.z + s.bc.z) / 2), `Moment arm of the load: the box is ${cm(Math.abs(boxArm))} in front of L5/S1`, show && kg > 0);
      fB.set(s.bc, V(0, -L(kg * G), 0), `Box: ${kg} kg (${N(kg * G)})`, show && kg > 0);
      const back = s.l5.clone().add(V(0, 0, -ERECTOR_ARM));
      const axis = V(0, Math.cos(s.lean * D2R), Math.sin(s.lean * D2R));
      fM.set(back.clone().addScaledVector(axis, L(s.Fm)), axis.clone().multiplyScalar(-L(s.Fm)), `Back extensors: ${N(s.Fm)}`, show && s.Fm > 1);
      fC.set(s.l5.clone().addScaledVector(axis, -L(s.comp)), axis.clone().multiplyScalar(L(s.comp)), `L5/S1 disc compression: ${N(s.comp)} (${(s.comp / BW).toFixed(1)} × body weight)`, show);
      r.push({ label: 'Method', value: method === 'stoop' ? 'Stoop: knees straight, back bent' : 'Squat: knees bent, back more upright, the box in front of the knees' });
      r.push({ label: 'Point of the lift', value: p < 0.02 ? 'Box on the floor' : p > 0.98 ? 'Upright' : `${Math.round(p * 100)}% of the way up` });
      r.push({ label: 'Trunk forward lean (L5/S1 to C7)', value: `${Math.round(s.lean)}°` });
      r.push({ label: 'Horizontal distance of the box from L5/S1', value: cm(Math.abs(boxArm)), tone: Math.abs(boxArm) > 0.4 ? 'warn' : undefined });
      r.push({ label: 'Torque about L5/S1 = Σ weight × horizontal distance (head, trunk, arms, box)', value: `${s.M.toFixed(0)} N·m` });
      r.push({ label: 'Back extensor force = torque ÷ 5 cm', value: `${N(s.Fm)} (${(s.Fm / BW).toFixed(1)} × body weight)` });
      r.push({ label: 'Disc compression = extensor force + weight above × cos(lean)', value: `${N(s.comp)}`, tone: s.comp > NIOSH_MAX ? 'bad' : s.comp > NIOSH_AL ? 'warn' : 'ok', bar: { share: Math.min(1, s.comp / NIOSH_MAX), color: s.comp > NIOSH_AL ? '#b45309' : '#15803d' } });
      r.push({ label: 'NIOSH limits for disc compression', value: '3400 N action limit; 6400 N maximum' });
      r.push({ label: 'Shear across the disc (weight above × sin(lean))', value: N(s.shear) });
      const yMax = Math.max(NIOSH_AL * 1.1, ...ptsS.map((q) => q[1]), ...ptsQ.map((q) => q[1])) * 1.05;
      r.push({ label: 'Disc compression through the lift', value: N(s.comp), curve: {
        title: 'L5/S1 compression through the lift for a stoop and a squat', x: 'Point of the lift (% of the way up)', y: 'Compression (N)', xMin: 0, xMax: 100, yMin: 0, yMax,
        series: [{ label: 'Stoop', color: '#dc2626', points: ptsS, dashed: method !== 'stoop' }, { label: 'Squat', color: '#2563eb', points: ptsQ, dashed: method !== 'squat' }],
        at: [p * 100, s.comp], marks: [{ x: 0, label: 'Floor' }] } });
      r.push({ label: 'The main rule', value: 'Keep the load close: the box\'s distance from the spine matters more than stoop or squat' });
    } else if (mode === 'bag') {
      // playing: the bag is filled from empty to 25% of body weight and emptied again
      const pct = tAnim !== undefined ? Math.round(25 * tAnim) : clamp(Number(values.bagPct ?? 15), 0, 30);
      const one = values.straps === 'one';
      const kg = (pct / 100) * mass;
      // find the forward lean (and side lean for one strap) that keeps the centre of gravity over the feet
      const cogWith = (leanF: number, leanS: number, withBag = true) => {
        const d = newDofs();
        d.tilt = leanF * 0.4;
        d.trunkTarget = leanF;
        d.headLevel = true;
        d.trunkFollowsPelvis = true;
        if (leanS) spread(d.lat, 'L3', 'T6', leanS);
        applyDofs(rig, d);
        plant();
        const { segs } = above();
        const t7 = wp(rig.level.T7);
        const bagC = one ? (() => { const shR = wp(rig.arms[0].arm); return V(shR.x - 0.02, t7.y - 0.06, t7.z - 0.1); })() : t7.clone().add(V(0, -0.05, -0.12));
        let mz = 0, mx = 0, m = 0;
        for (const [f, p] of segs) {
          mz += f * p.z;
          mx += f * p.x;
          m += f;
        }
        const feet = wp(rig.legs[0].foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
        mz += (1 - m) * (feet.z + 0.03); // pelvis and legs: about over the feet
        mx += (1 - m) * feet.x;
        const bk = withBag ? kg / mass : 0;
        mz += bk * bagC.z;
        mx += bk * bagC.x;
        return { z: mz / (1 + bk), x: mx / (1 + bk), bagC, feet };
      };
      // the lean that brings the centre of gravity back to where it is standing upright without the bag
      let leanF = 0, leanS = 0;
      if (kg > 0) {
        const ref = cogWith(0, 0, false);
        let lo = 0, hi = 35;
        for (let i = 0; i < 18; i++) {
          const mid = (lo + hi) / 2;
          if (cogWith(mid, 0).z < ref.z) lo = mid;
          else hi = mid;
        }
        leanF = (lo + hi) / 2;
        if (one) {
          let a = -20, b = 20;
          const fa = cogWith(leanF, a).x - ref.x;
          for (let i = 0; i < 16; i++) {
            const m = (a + b) / 2;
            if (Math.sign(cogWith(leanF, m).x - ref.x) === Math.sign(fa)) a = m;
            else b = m;
          }
          leanS = (a + b) / 2;
        }
      }
      const c = cogWith(leanF, leanS);
      bag.visible = kg > 0.05;
      bag.position.copy(c.bagC);
      bag.scale.setScalar(0.7 + Math.min(1, pct / 25) * 0.4);
      const s = back5(mass, kg > 0 ? [[kg, c.bagC]] : []);
      fB.set(c.bagC, V(0, -L(kg * G), 0), `School bag: ${kg.toFixed(1)} kg (${pct}% of body weight)`, show && kg > 0.05);
      setLine(gLine, V(c.x, rig.floorY + 0.01, c.z), V(c.x, rig.floorY + 1.4, c.z));
      gLine.visible = show;
      t2.set(V(c.x, rig.floorY + 1.45, c.z), 'Line of gravity, kept over the feet', show);
      nmCog.set(V(c.x, rig.floorY + 0.98, c.z), 'Centre of gravity (body and bag together)', show);
      r.push({ label: 'Bag', value: `${kg.toFixed(1)} kg, ${pct}% of body weight, ${one ? 'on the right shoulder only' : 'on both shoulders'}`, tone: pct > 15 ? 'bad' : pct > 10 ? 'warn' : 'ok' });
      r.push({ label: 'Forward lean needed to keep the balance (found on the skeleton)', value: `${leanF.toFixed(0)}°`, tone: leanF > 10 ? 'warn' : undefined });
      if (one) r.push({ label: 'Side lean away from the bag', value: `${Math.abs(leanS).toFixed(0)}° to the ${leanS > 0 ? 'right' : 'left'}; the strap shoulder is hitched up to hold the strap`, tone: 'warn' });
      r.push({ label: 'Torque about L5/S1 with the bag and the lean', value: `${s.M.toFixed(0)} N·m (${s.M >= 0 ? 'flexing' : 'extending'})` });
      r.push({ label: 'L5/S1 compression (static estimate)', value: `${N(s.comp)} (${(s.comp / BW).toFixed(2)} × body weight)` });
      r.push({ label: 'Guide for children', value: 'Keep the bag to about 10% of body weight (15% at most); use both straps; heaviest books nearest the back' });
      r.push({ label: 'Skeleton', value: 'An adult skeleton shows the mechanics; children\'s proportions differ', tone: undefined });
    } else {
      // ---- the workstation ----
      const seatH = clamp(Number(values.seatH ?? 46), 30, 70) / 100;
      const deskH = clamp(Number(values.deskH ?? 72), 55, 95) / 100;
      const screenDy = clamp(Number(values.screenH ?? 0), -35, 20) / 100;
      // playing: the sitter slumps and sits up again
      const sl = tAnim !== undefined ? tAnim : values.slump === true ? 1 : 0;
      const slump = sl > 0.5;
      const d = newDofs();
      d.keepLegsVertical = false;
      d.tilt = -12 * sl;
      d.trunkTarget = 8 * sl;
      if (sl > 0) spread(d.curve, 'T12', 'T3', 22 * sl);
      d.headLevel = false;
      for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 90 + d.tilt, knee: 90, dorsi: 0 };
      d.arms[0] = d.arms[1] = { flex: 8, abd: 6, elbow: 90 };
      applyDofs(rig, d);
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      // sit: the seat 9 cm under the hip centres (the ischial tuberosities)
      const hip0 = wp(rig.pelvis);
      rig.root.position.y += rig.floorY + seatH + 0.09 - hip0.y;
      rig.root.updateMatrixWorld(true);
      const thigh = wp(rig.legs[0].thigh).distanceTo(wp(rig.legs[0].shank));
      const shank = restKnee - rig.floorY; // knee centre to the floor, measured standing
      // the feet: on the floor if the shank reaches; a low seat lifts the knees (hip flexion > 90°)
      let knee = 90, hipUp = 0, dangle = 0;
      const kneeY = rig.floorY + seatH + 0.05; // the knee centre about 5 cm above the seat (thigh thickness)
      const gap = kneeY - rig.floorY - shank;
      if (gap < 0) {
        hipUp = Math.asin(clamp(-gap / thigh, 0, 0.9)) / D2R;
        knee = 90 + hipUp;
      } else dangle = gap;
      for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 90 + hipUp + d.tilt, knee, dorsi: 0 };
      // the arms: upper arm hanging, the forearm to the keyboard on the desk
      applyDofs(rig, d);
      rig.root.updateMatrixWorld(true);
      const el0 = wp(rig.arms[0].fore);
      const fore = el0.distanceTo(wp(rig.arms[0].hand));
      const rise = deskH + rig.floorY + 0.03 - el0.y; // keyboard surface above the elbow
      const fa = Math.asin(clamp(rise / fore, -0.9, 0.9)) / D2R; // forearm angle above horizontal
      const elbowFlex = 90 + fa;
      d.arms[0] = d.arms[1] = { flex: 8, abd: 6, elbow: elbowFlex };
      // the head: gaze to the middle of the screen, 60 cm away; the eyes look about 15° down by themselves
      applyDofs(rig, d);
      rig.root.updateMatrixWorld(true);
      const vx = wp(rig.vertex);
      const eye = vx.clone().add(V(0, -0.11, 0.08));
      const scrC = V(0, eye.y + screenDy - 0.16, eye.z + 0.6);
      const gazeDown = Math.atan2(eye.y - scrC.y, scrC.z - eye.z) / D2R;
      const neckFlex = gazeDown - 15;
      rig.skull.rotation.x += neckFlex * D2R * 0.6;
      rig.level.C7.rotation.x += neckFlex * D2R * 0.4;
      rig.root.updateMatrixWorld(true);
      const deskTop = rig.floorY + deskH;
      seat.visible = leg.visible = back.visible = desk.visible = screen.visible = kb.visible = true;
      const hp = wp(rig.pelvis);
      seat.position.set(0, rig.floorY + seatH - 0.02, hp.z + 0.06);
      leg.scale.set(1, seatH - 0.04, 1);
      leg.position.set(0, rig.floorY + (seatH - 0.04) / 2, hp.z + 0.06);
      back.position.set(0, rig.floorY + seatH + 0.3, hp.z - 0.17);
      desk.position.set(0, deskTop - 0.015, wp(rig.arms[0].hand).z + 0.22);
      kb.position.set(0, deskTop + 0.01, wp(rig.arms[0].hand).z + 0.02);
      screen.position.copy(scrC);
      setLine(gaze, eye, scrC);
      gaze.visible = show;
      setLine(horiz, eye, eye.clone().add(V(0, 0, 0.6)));
      horiz.visible = show;
      t3.set(scrC.clone().add(V(0.3, 0, 0)), `Gaze ${gazeDown.toFixed(0)}° below horizontal`, show);
      const headLoad = (f: number) => {
        // effective load on the neck for a forward head (after Hansraj 2014), interpolated, in kg
        const tb: [number, number][] = [[0, 5], [15, 12], [30, 18], [45, 22], [60, 27]];
        const x = clamp(f, 0, 60);
        for (let i = 0; i < tb.length - 1; i++) if (x <= tb[i + 1][0]) return tb[i][1] + ((tb[i + 1][1] - tb[i][1]) * (x - tb[i][0])) / (tb[i + 1][0] - tb[i][0]);
        return 27;
      };
      const nf = Math.max(0, neckFlex) + (slump ? 15 : 0);
      r.push({ label: 'Hips and knees', value: `${Math.round(90 + hipUp)}° / ${Math.round(knee)}°${dangle > 0.01 ? `; feet ${cm(dangle)} off the floor` : '; feet flat on the floor'}`, tone: dangle > 0.01 || hipUp > 10 ? 'warn' : 'ok' });
      if (dangle > 0.01) r.push({ label: 'Seat too high', value: 'Lower the seat or use a footrest: the front of the seat presses under the thighs', tone: 'warn' });
      if (hipUp > 10) r.push({ label: 'Seat too low', value: 'Knees above the hips: the pelvis tips back and the low back rounds', tone: 'warn' });
      r.push({ label: 'Elbow angle at the keyboard (upper arm hanging)', value: `${Math.round(elbowFlex)}°`, tone: Math.abs(fa) < 12 ? 'ok' : 'warn' });
      if (fa > 12) r.push({ label: 'Desk too high for this seat', value: 'The shoulders shrug or the arms lift: raise the seat (and add a footrest) or lower the desk', tone: 'warn' });
      if (fa < -12) r.push({ label: 'Desk too low', value: 'The wrists bend and the trunk leans forwards', tone: 'warn' });
      r.push({ label: 'Screen: middle of the screen below eye level', value: `${Math.round(gazeDown)}° (aim for about 15–20°, the top of the screen at or a little below eye level, 50–70 cm away)`, tone: gazeDown >= 10 && gazeDown <= 25 ? 'ok' : 'warn' });
      r.push({ label: 'Neck', value: Math.abs(neckFlex) < 3 && !slump ? 'Upright: the eyes look down by themselves' : neckFlex >= 0 || slump ? `Bent forwards about ${Math.round(nf)}°` : `Bent backwards about ${Math.round(-neckFlex)}° to look up`, tone: nf > 15 || neckFlex < -5 ? 'warn' : 'ok' });
      r.push({ label: 'Popliteal height of this skeleton (knee to floor, less 5 cm)', value: `${cm(shank - 0.05)}: a seat about this high lets the feet rest flat` });
      r.push({ label: 'Effective load on the neck (teaching table after Hansraj 2014)', value: `About ${headLoad(nf).toFixed(0)} kg (the head itself about 5 kg)`, tone: nf > 15 ? 'warn' : undefined });
      if (slump) r.push({ label: 'Slumped', value: 'Pelvis tipped back, back rounded, head forward: use the back rest and a lumbar support', tone: 'warn' });
      r.push({ label: 'Sitting and the discs', value: 'Wilke et al. (1999): sitting relaxed 0.46 MPa against 0.5 MPa standing; sitting bent fully forwards 0.83 MPa' });
    }
    outline.updateTag();
    out = r;
  }

  return {
    object: root,
    labels: [outline.tag.object, ...arrows.map((a) => a.label), ...tags.map((t) => t.object), nmDisc.object, nmBack.object, nmFore.object],
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      if (t <= 0) {
        tAnim = undefined;
        return update();
      }
      const k = t % 6;
      tAnim = k < 3 ? k / 3 : 1 - (k - 3) / 3;
      update();
    },
    readouts: () => out,
  };
}
