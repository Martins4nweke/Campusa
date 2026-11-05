// The limb as a pendulum (stage 57), on the whole atlas skeleton (Z-Anatomy bones posed through the kineBody.ts rig).
//   limb 'arm'  pendular (Codman) exercise: the trunk bent forwards, the left hand on a table, the right arm hanging
//               and swinging freely; its weight, and any weight in the hand, pull along the arm (traction).
//   limb 'leg'  standing on a step on the left leg, the right leg hanging and swinging, as in the swing of walking.
// Each limb is two rigid segments (upper arm and forearm with the hand; thigh and leg with the foot) whose lengths are
// measured on the posed skeleton. Masses, centres and radii of gyration: Winter (2009), Table 4.1 (upper arm 2.8% of
// body mass, centre 43.6%, radius of gyration about the centre 32.2% of its length; forearm and hand 2.2%, 68.2%,
// 46.8%; thigh 10%, 43.3%, 32.3%; leg and foot 6.1%, 60.6%, 41.6%).
// A physical pendulum: period T = 2π √(I ÷ (m g c)), I the moment of inertia about the shoulder or hip, m c the mass
// times the distance of its centre from the axis (Hall 2019; LeVeau 2011). A simple pendulum: T = 2π √(L ÷ g).
// Bending the elbow or knee brings mass towards the axis, so the limb swings faster.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { D2R, V, forceArrow, line, setLine, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const G = 9.81;
const SEG = {
  arm: { m1: 0.028, c1: 0.436, k1: 0.322, m2: 0.022, c2: 0.682, k2: 0.468, all: [0.05, 0.53, 0.645] },
  leg: { m1: 0.1, c1: 0.433, k1: 0.323, m2: 0.061, c2: 0.606, k2: 0.416, all: [0.161, 0.447, 0.56] },
};
const TRUNK = 70; // forward lean of the trunk in the pendular exercise, degrees

export async function buildPendulum(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.5), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 }));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  root.add(table, step, floor);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.3 }));
  root.add(bell);
  const fW = forceArrow('#7c3aed', 0.004), fT = forceArrow('#dc2626', 0.004);
  const arc = line('#16a34a', 0.8), plumb = line('#94a3b8', 0.7), eq = line('#0ea5e9', 0.9);
  root.add(fW.object, fW.label, fT.object, fT.label, arc, plumb, eq);
  const tTag = tag('#0ea5e9', 'measure', 'Equivalent simple pendulum length (blue line)'), aTag = tag('#0f766e');
  root.add(tTag.object, aTag.object);
  // stage 58c: the axis, the centre of mass, the two segments and the load named on the model
  const axisPt = pointMark('#7c3aed', 0.005), comPt = pointMark('#7c3aed', 0.004);
  const seg1 = nameTag(), seg2 = nameTag(), loadName = nameTag();
  const arcTag = tag('#16a34a', 'measure', 'The swing (green line from end to end)'), plumbTag = tag('#94a3b8', 'measure', 'Vertical through the axis (grey line)');
  root.add(axisPt.object, axisPt.label, comPt.object, comPt.label, seg1.object, seg2.object, loadName.object, arcTag.object, plumbTag.object);

  let values: PlayValues = { limb: 'arm', amp: 20, bend: 0, load: 0, mass: 70, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const cm = (m: number) => `${(m * 100).toFixed(0)} cm`;
  const N = (n: number) => `${Math.round(n)} N`;

  /** Period and the rest of the pendulum, for limb lengths L1, L2, a bend and a load at the end. */
  function physics(limb: 'arm' | 'leg', L1: number, L2: number, bendDeg: number, loadKg: number, mass: number) {
    const s = SEG[limb];
    const b = bendDeg * D2R;
    const m1 = s.m1 * mass, m2 = s.m2 * mass;
    // positions in the limb's plane: x along the proximal segment (down when hanging), y forwards
    const r1 = V(s.c1 * L1, 0, 0);
    const dir2 = V(Math.cos(b), (limb === 'arm' ? 1 : -1) * Math.sin(b), 0); // the elbow bends forwards, the knee back
    const r2 = V(L1, 0, 0).addScaledVector(dir2, s.c2 * L2);
    const rL = V(L1, 0, 0).addScaledVector(dir2, L2 + (limb === 'arm' ? 0.06 : 0));
    const I = m1 * ((s.k1 * L1) ** 2 + r1.lengthSq()) + m2 * ((s.k2 * L2) ** 2 + r2.lengthSq()) + loadKg * rL.lengthSq();
    const mc = r1.clone().multiplyScalar(m1).addScaledVector(r2, m2).addScaledVector(rL, loadKg);
    const M = m1 + m2 + loadKg;
    const T = 2 * Math.PI * Math.sqrt(I / (G * mc.length()));
    return { T, I, M, c: mc.length() / M, Leq: I / mc.length(), hang: Math.atan2(mc.y, mc.x), rL };
  }

  function pose(limb: 'arm' | 'leg', swing: number, bend: number) {
    const d = newDofs();
    if (limb === 'arm') {
      d.keepLegsVertical = true;
      d.tilt = TRUNK - 10;
      d.trunkTarget = TRUNK;
      d.headLevel = false;
      d.legs[0].knee = d.legs[1].knee = 8;
      d.legs[0].dorsi = d.legs[1].dorsi = 4;
      d.arms[1] = { flex: TRUNK + 10, abd: 6, elbow: 30 }; // the left hand on the table
      d.arms[0] = { flex: TRUNK + swing, abd: 0, elbow: bend };
    } else {
      d.legs[0] = { flex: swing, abd: 0, rot: 0, knee: bend, dorsi: 0, toes: 0 };
    }
    // hang the arm straight down at rest: correct the shoulder angle from the measured direction
    for (let it = 0; it < (limb === 'arm' ? 3 : 1); it++) {
      applyDofs(rig, d);
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      if (limb !== 'arm') break;
      const sh = wp(rig.arms[0].arm), el = wp(rig.arms[0].fore);
      const a = Math.atan2(el.z - sh.z, sh.y - el.y) / D2R; // + forwards of the vertical
      d.arms[0].flex += swing - a;
    }
    // stand: the lowest point of the standing feet on the floor (or the step)
    const feet = limb === 'arm' ? [0, 1] : [1];
    let low = Infinity;
    for (const i of feet) for (const o of [rig.legs[i].heel, rig.legs[i].ball, rig.legs[i].tip]) low = Math.min(low, wp(o).y);
    const top = limb === 'leg' ? rig.floorY + 0.12 : rig.floorY;
    rig.root.position.y += top - low;
    rig.root.updateMatrixWorld(true);
  }

  function update() {
    const show = values.hideAnswer !== true;
    const limb: 'arm' | 'leg' = values.limb === 'leg' ? 'leg' : 'arm';
    const mass = Math.max(30, Number(values.mass ?? 70));
    const bend = Math.max(0, Math.min(90, Number(values.bend ?? 0)));
    const load = Math.max(0, Number(values.load ?? 0));
    const amp = Math.max(0, Math.min(40, Number(values.amp ?? 20)));
    // lengths at rest
    pose(limb, 0, 0);
    const segs = limb === 'arm' ? [rig.arms[0].arm, rig.arms[0].fore, rig.arms[0].hand] : [rig.legs[0].thigh, rig.legs[0].shank, rig.legs[0].foot];
    const L1 = wp(segs[0]).distanceTo(wp(segs[1])), L2 = wp(segs[1]).distanceTo(wp(segs[2]));
    const p = physics(limb, L1, L2, bend, load, mass);
    const straight = physics(limb, L1, L2, 0, load, mass);
    const swing = tAnim !== undefined ? amp * Math.cos((2 * Math.PI * tAnim) / p.T) : amp;
    pose(limb, swing, bend);
    const piv = wp(segs[0]), end = wp(segs[2]);
    table.visible = limb === 'arm';
    step.visible = limb === 'leg';
    const lh = wp(rig.arms[1].hand);
    table.position.set(lh.x, lh.y - 0.04, lh.z);
    const lf = wp(rig.legs[1].foot);
    step.position.set(lf.x, rig.floorY + 0.06, lf.z + 0.04);
    bell.visible = load > 0.05;
    const tip = limb === 'arm' ? wp(rig.arms[0].hand).add(end.clone().sub(wp(segs[1])).normalize().multiplyScalar(0.06)) : end;
    bell.position.copy(tip);
    const W = (SEG[limb].m1 + SEG[limb].m2) * mass * G + load * G;
    const com = piv.clone().lerp(tip, p.c / Math.max(1e-3, L1 + L2));
    fW.set(com, V(0, -0.12 - 0.1 * Math.min(1, W / 200), 0), `Weight of the ${limb === 'arm' ? 'arm' : 'leg'}${load > 0.05 ? ' and the load' : ''}: ${N(W)}`, show);
    const along = tip.clone().sub(piv).normalize();
    fT.set(piv.clone().addScaledVector(along, 0.02), along.clone().multiplyScalar(0.1), limb === 'arm' ? `Traction on the shoulder (gravity pulls the head of the humerus away from the glenoid): ${N(W * Math.cos(swing * D2R))}` : `Pull on the hip along the leg: ${N(W * Math.cos(swing * D2R))}`, show);
    setLine(plumb, piv, piv.clone().add(V(0, -(L1 + L2) * 1.05, 0)));
    plumb.visible = show;
    setLine(eq, piv, piv.clone().add(V(0, -p.Leq, 0)));
    eq.visible = show;
    tTag.set(piv.clone().add(V(0.04, -p.Leq, 0)), `Equivalent simple pendulum ${cm(p.Leq)}`, show);
    const a = amp * D2R, R = (L1 + L2) * 0.9;
    const pts = [-1, -0.5, 0, 0.5, 1].map((k) => piv.clone().add(V(0, -R * Math.cos(k * a), R * Math.sin(k * a))));
    setLine(arc, pts[0], pts[4]);
    arc.visible = show && amp > 1;
    aTag.set(V(), '', false);
    arcTag.set(pts[4], `Swing ${Math.round(amp)}° each way`, show && amp > 1);
    plumbTag.set(piv.clone().add(V(0, -(L1 + L2) * 1.05, 0)), 'Vertical', show);
    axisPt.set(piv, `Axis of the swing: the ${limb === 'arm' ? 'shoulder' : 'hip'} joint`, true);
    comPt.set(com, `Centre of mass of the ${limb === 'arm' ? 'arm' : 'leg'}${load > 0.05 ? ' and load' : ''}`, show);
    const mid = wp(segs[1]);
    seg1.set(piv.clone().lerp(mid, 0.5), limb === 'arm' ? 'Upper arm (humerus)' : 'Thigh (femur)', true);
    seg2.set(mid.clone().lerp(end, 0.5), limb === 'arm' ? 'Forearm and hand' : 'Leg (tibia and fibula) and foot', true);
    loadName.set(tip, `Load ${limb === 'arm' ? 'in the hand' : 'at the ankle'}: ${load} kg`, load > 0.05);
    const r: Readout[] = [];
    r.push({ label: limb === 'arm' ? 'Pendular (Codman) exercise: the arm hangs and swings' : 'The leg hangs from the hip and swings (standing on a step)', value: `Swing ${Math.round(Math.abs(swing))}° ${swing >= 0 ? 'forwards' : 'backwards'}` });
    r.push({ label: `Measured lengths: ${limb === 'arm' ? 'shoulder to elbow / elbow to wrist' : 'hip to knee / knee to ankle'}`, value: `${cm(L1)} / ${cm(L2)}` });
    r.push({ label: 'Period of one full swing, T = 2π √(I ÷ m g c)', value: `${p.T.toFixed(2)} s (${(60 / p.T).toFixed(0)} swings a minute)`, tone: 'ok' });
    r.push({ label: 'Moment of inertia about the ' + (limb === 'arm' ? 'shoulder' : 'hip'), value: `${p.I.toFixed(3)} kg·m²` });
    r.push({ label: 'Equivalent simple pendulum length, L = I ÷ m c (T = 2π √(L ÷ g))', value: cm(p.Leq) });
    if (bend > 0) r.push({ label: `${limb === 'arm' ? 'Elbow' : 'Knee'} bent ${Math.round(bend)}°: mass nearer the axis`, value: `T ${straight.T.toFixed(2)} s straight → ${p.T.toFixed(2)} s bent (faster)` });
    if (load > 0.05) r.push({ label: `${load} kg ${limb === 'arm' ? 'in the hand' : 'at the ankle'}`, value: 'Adds traction and inertia; the period changes little because the load also adds to m g c' });
    if (limb === 'arm') r.push({ label: 'Why it is used', value: 'Gravity and momentum move the shoulder with the muscles relaxed: gentle traction and early movement after injury or surgery' });
    else r.push({ label: 'Walking', value: `Half a free swing takes ${(p.T / 2).toFixed(2)} s; swing in walking lasts about 0.4 s, so the hip flexors start it and the knee bends to shorten the pendulum` });
    const ptsS: [number, number][] = [], ptsB: [number, number][] = [];
    for (let kg = 0; kg <= 5; kg += 0.5) {
      ptsS.push([kg, physics(limb, L1, L2, 0, kg, mass).T]);
      ptsB.push([kg, physics(limb, L1, L2, 90, kg, mass).T]);
    }
    r.push({ label: 'Period against the load', value: `${p.T.toFixed(2)} s`, curve: {
      title: 'Period of the swing against the load at the end of the limb', x: `Load ${limb === 'arm' ? 'in the hand' : 'at the ankle'} (kg)`, y: 'Period (s)', xMin: 0, xMax: 5, yMin: 0, yMax: Math.max(...ptsS.map((q) => q[1])) * 1.2,
      series: [{ label: 'Straight', color: '#16a34a', points: ptsS, dashed: bend > 0 }, { label: `${limb === 'arm' ? 'Elbow' : 'Knee'} bent 90°`, color: '#ea580c', points: ptsB, dashed: bend === 0 }], at: [load, p.T] } });
    r.push({ label: 'Check: the whole limb straight as one segment (Winter)', value: `${(2 * Math.PI * Math.sqrt(((SEG[limb].all[2] * (L1 + L2)) ** 2) / (G * SEG[limb].all[1] * (L1 + L2)))).toFixed(2)} s` });
    out = r;
  }

  return {
    object: root,
    labels: [fW.label, fT.label, tTag.object, aTag.object, axisPt.label, comPt.label, seg1.object, seg2.object, loadName.object, arcTag.object, plumbTag.object],
    setControls(v) {
      values = { ...values, ...v };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t <= 0 ? undefined : t;
      update();
    },
    readouts: () => out,
  };
}
