// Levers and torque on real bones (stage 57).
//   mode 'classes'  the three classes of lever: first class, the triceps at the elbow with the arm overhead (axis
//                   between effort and load); second class, rising on the toes (the foot turns about the metatarsal
//                   heads, the load at the ankle, the calf pull at the heel); third class, the biceps at the elbow
//                   (effort between axis and load).
//   mode 'ma'       mechanical advantage at the elbow: effort arm ÷ load arm, with the load moved along the forearm;
//                   what is lost in force is gained in range and speed at the hand.
//   mode 'curl'     torque in a biceps curl: torque = force × perpendicular distance from the axis. The torque of the
//                   weight changes with the elbow angle and with the position of the upper arm (by the side, on a
//                   preacher bench, held forwards).
// The elbow is kineElbowRig.ts (Z-Anatomy humerus, ulna, radius; measured flexion axis and attachments). The foot is
// the stage 55b foot model (Z-Anatomy; za_stage55b.py): ankle centre at the origin, first metatarsal head centre and
// radius, the ground level. The calcaneal tuberosity (the most posterior point of the calcaneus) is found on the bone.
// Sources: Neumann 2017 (levers, mechanical advantage, internal and external torque); LeVeau 2011; Hall 2019;
// Winter 2009 (segment masses). The heel raise: the foot as the free body, forces vertical (a static approximation).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, forceArrow, line, loadJoint, setLine, sm, tag, dot } from './kineJointParts';
import { G, elbowRig, type ElbowMuscle } from './kineElbowRig';

type LeverClass = 'first' | 'second' | 'third';
const ARM_POS: Record<string, number> = { side: 0, preacher: 45, forward: 90, overhead: 180 };

export async function buildLevers(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const [{ parts, info }, foot] = await Promise.all([loadJoint(base, 'elbow'), loadJoint(base, 'foot')]);
  const root = new THREE.Group();
  // ---- elbow ----
  const arm = new THREE.Group(); // the whole arm, turned so that gravity is straight down for the upper-arm position
  const forearm = new THREE.Group();
  forearm.matrixAutoUpdate = false;
  arm.add(forearm);
  root.add(arm);
  for (const [name, m] of parts) (name === 'humerus' ? arm : forearm).add(m);
  const rig = elbowRig(parts, info);
  const { flexAx } = rig;
  // ---- foot ----
  const footG = new THREE.Group(); // placed beside the same camera target as the elbow
  footG.position.set(0, -0.05, 0.06);
  const legG = new THREE.Group(), rearG = new THREE.Group(), toesG = new THREE.Group();
  for (const g of [legG, rearG, toesG]) {
    g.matrixAutoUpdate = false;
    footG.add(g);
  }
  root.add(footG);
  for (const [name, m] of foot.parts) {
    if (name === 'tibia' || name === 'fibula') legG.add(m);
    else if (/^(pp|mp|dp)\d/.test(name)) toesG.add(m);
    else rearG.add(m);
  }
  const fi = foot.info;
  const mtH = V3(fi.mt1_head_centre), groundY: number = fi.ground_y;
  const mtpAx = V3(fi.mtp1_axis).normalize();
  let heel = V(0, groundY + 0.02, -0.06);
  let heelFound = false;
  {
    const c = foot.parts.get('calcaneus');
    if (c) {
      c.updateMatrix();
      const a = c.geometry.getAttribute('position');
      let best = Infinity;
      for (let i = 0; i < a.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(c.matrix);
        if (p.y < groundY + 0.012) continue; // above the plantar surface: the tendon insertion, not the heel pad
        if (p.z < best) {
          best = p.z;
          heel = p;
          heelFound = true;
        }
      }
    }
  }

  // ---- drawing ----
  const fE = forceArrow('#dc2626', 0.0022), fL = forceArrow('#334155', 0.0022), fJ = forceArrow('#0ea5e9', 0.0018), fW = forceArrow('#7c3aed', 0.0016), fG = forceArrow('#16a34a', 0.0022);
  const arrows = [fE, fL, fJ, fW, fG];
  for (const a of arrows) root.add(a.object, a.label);
  const effLine = line('#dc2626', 0.9), loadLine = line('#334155', 0.9), effAct = line('#dc2626', 0.35), loadAct = line('#334155', 0.35);
  root.add(effLine, loadLine, effAct, loadAct);
  const axisDot = dot('#7c3aed', 0.004);
  root.add(axisDot);
  const axisTag = tag('#7c3aed'), effTag = tag('#dc2626'), loadTag = tag('#334155'), noteTag = tag('#0f766e');
  root.add(axisTag.object, effTag.object, loadTag.object, noteTag.object);
  const bell = new THREE.Group();
  {
    const bm = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.3 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 12), bm);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 20), bm);
    const p2 = p1.clone();
    p1.position.y = 0.045;
    p2.position.y = -0.045;
    bell.add(bar, p1, p2);
  }
  arm.add(bell);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.32), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  floor.position.set(0, groundY - 0.002, 0.03);
  footG.add(floor);

  let values: PlayValues = { mode: 'classes', lever: 'third', flex: 90, load: 2, mass: 70, raise: 20, muscle: 'biceps', dist: 32, armpos: 'side', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  // arrow length grows with the force, but not in proportion (small weights stay visible)
  const L = (n: number) => (n < 0.5 ? 0 : 0.022 + 0.1 * Math.sqrt(Math.min(n, 2500) / 1000));
  const vecOf = (f: THREE.Vector3) => f.clone().normalize().multiplyScalar(L(f.length()));
  /** The foot of the perpendicular from the elbow axis (through the origin) to a line of action, in the plane of motion. */
  const perpFoot = (p: THREE.Vector3, u: THREE.Vector3) => {
    const pp = p.clone().addScaledVector(flexAx, -p.dot(flexAx));
    const uu = u.clone().addScaledVector(flexAx, -u.dot(flexAx)).normalize();
    return pp.clone().addScaledVector(uu, -pp.dot(uu));
  };
  const clear = () => {
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const l of [effLine, loadLine, effAct, loadAct]) l.visible = false;
    for (const t of [axisTag, effTag, loadTag, noteTag]) t.set(V(), '', false);
    axisDot.visible = false;
  };

  /** The elbow views: turn the arm for the upper-arm position, solve, draw the lever arms. */
  function elbow(mode: string, show: boolean, r: Readout[]) {
    const lever = String(values.lever || 'third') as LeverClass;
    const tri = mode === 'classes' && lever === 'first';
    const phi = tri ? 180 : mode === 'curl' ? ARM_POS[String(values.armpos)] ?? 0 : 0;
    const flex = anim !== undefined ? (mode === 'curl' ? 140 * anim : 20 + 100 * anim) : Math.max(0, Math.min(140, Number(values.flex ?? 90)));
    const load = Math.max(0, Number(values.load ?? 0));
    const mass = Math.max(30, Number(values.mass ?? 70));
    const muscle: ElbowMuscle = tri ? 'triceps' : mode === 'ma' && values.muscle === 'brachioradialis' ? 'brachioradialis' : 'biceps';
    const dist = mode === 'ma' ? Math.max(0.04, Math.min(0.36, Number(values.dist ?? 32) / 100)) : undefined;
    const R = new THREE.Matrix4().makeRotationAxis(flexAx, phi * D2R);
    const g = V(0, -1, 0).applyMatrix4(new THREE.Matrix4().makeRotationAxis(flexAx, -phi * D2R)); // gravity in the arm's frame
    arm.matrixAutoUpdate = false;
    // keep the forearm in the same place on screen when the arm is overhead
    const shift = tri ? V(0, -0.02, 0.27) : V();
    arm.matrix.copy(new THREE.Matrix4().makeTranslation(shift.x, shift.y, shift.z).multiply(R));
    arm.matrixWorldNeedsUpdate = true;
    const s = rig.solve(flex, load, mass, muscle, { g, loadDist: dist });
    forearm.matrix.copy(s.mF);
    forearm.matrixWorldNeedsUpdate = true;
    bell.visible = load > 0.05;
    bell.position.copy(s.loadP);
    bell.quaternion.setFromUnitVectors(V(0, 1, 0), flexAx);
    bell.scale.setScalar(0.7 + Math.min(1, load / 10) * 0.5);
    const toW = (p: THREE.Vector3) => p.clone().applyMatrix4(arm.matrix);
    const dirW = (d: THREE.Vector3) => d.clone().transformDirection(arm.matrix);
    const Wl = s.Wl.clone(), loadArm = Math.abs(s.mom(s.loadP, g)); // metres
    const effArm = Math.abs(s.perN);
    const effFoot = perpFoot(s.ins, s.u), loadFoot = perpFoot(s.loadP, g);
    const BW = mass * G;
    const name = muscle === 'triceps' ? 'Triceps brachii' : muscle === 'biceps' ? 'Biceps brachii' : 'Brachioradialis';
    fE.set(toW(s.ins), dirW(vecOf(s.Fmv)), `Effort: ${name.toLowerCase()} ${N(s.Fm)}`, show && s.Fm > 0.5);
    fL.set(toW(s.loadP), dirW(vecOf(Wl)), `Load: ${load} kg in the hand (${N(Wl.length())})`, show && load > 0.05);
    fW.set(toW(s.comF), dirW(vecOf(s.Wf.clone().add(s.Wh))), mode === 'ma' ? '' : `Weight of the forearm and hand: ${N(s.Wf.length() + s.Wh.length())}`, show && mode !== 'ma');
    axisDot.visible = show;
    axisDot.position.copy(toW(V()));
    axisTag.set(toW(V()).add(V(0, 0.03, -0.02)), 'Axis (fulcrum): the elbow', show);
    setLine(effLine, toW(V()), toW(effFoot));
    effLine.visible = show;
    setLine(loadLine, toW(V()), toW(loadFoot));
    loadLine.visible = show && load > 0.05;
    setLine(effAct, toW(effFoot), toW(s.ins).addScaledVector(dirW(s.u), 0.08));
    effAct.visible = show;
    setLine(loadAct, toW(loadFoot), toW(s.loadP));
    loadAct.visible = show && load > 0.05;
    effTag.set(toW(effFoot.clone().multiplyScalar(0.5)).add(V(0, -0.012, 0)), `Effort arm ${cm(effArm)}`, show);
    loadTag.set(toW(loadFoot.clone().multiplyScalar(0.5)).add(V(0, 0.015, 0)), `Load arm ${cm(loadArm)}`, show && load > 0.05);
    const ma = loadArm > 1e-4 ? effArm / loadArm : 0;
    const tauLoad = Wl.length() * loadArm;
    if (mode === 'classes') {
      r.push({ label: 'Class of lever', value: tri ? 'First class: the axis lies between the effort and the load' : 'Third class: the effort lies between the axis and the load' });
      r.push({ label: 'Order along the lever', value: tri ? 'Effort (olecranon), axis (elbow), load (hand)' : 'Axis (elbow), effort (radial tuberosity), load (hand)' });
      r.push({ label: 'Example', value: tri ? 'Overhead triceps extension: the arm held up, the forearm behind the head' : 'Holding or curling a weight with the arm by the side' });
    }
    if (mode !== 'curl') {
      r.push({ label: 'Effort arm (perpendicular distance from the axis to the muscle\'s line of pull)', value: cm(effArm) });
      r.push({ label: 'Load arm (perpendicular distance from the axis to the load\'s line of action)', value: cm(loadArm) });
      r.push({ label: 'Mechanical advantage = effort arm ÷ load arm', value: ma.toFixed(2), tone: ma >= 1 ? 'ok' : 'warn' });
      r.push({ label: 'Effort needed for the load alone = load × load arm ÷ effort arm', value: `${N(ma > 0 ? Wl.length() / ma : 0)} for ${N(Wl.length())} (${ma > 0 ? (1 / ma).toFixed(1) : '–'} times the load)` });
      r.push({ label: `${name} force with the forearm and hand weights too`, value: `${N(s.Fm)} (${(s.Fm / BW).toFixed(2)} × body weight)` });
      r.push({ label: ma < 1 ? 'What this lever gains' : 'What this lever gains', value: ma < 1 ? `Range and speed: the hand moves ${(1 / Math.max(ma, 1e-3)).toFixed(1)} cm for each 1 cm the muscle shortens` : 'Force: less effort than load, but the load moves less than the effort' });
    }
    if (mode === 'ma') {
      const pts: [number, number][] = [];
      for (let d = 4; d <= 36; d += 2) {
        const t = rig.solve(flex, load, mass, muscle, { g, loadDist: d / 100 });
        const la = Math.abs(t.mom(t.loadP, g));
        pts.push([d, la > 1e-4 ? Math.abs(t.perN) / la : 0]);
      }
      r.push({ label: 'Mechanical advantage as the load moves along the forearm', value: ma.toFixed(2), curve: {
        title: 'Mechanical advantage against the distance of the load from the elbow', x: 'Load from the elbow (cm)', y: 'Mechanical advantage', xMin: 4, xMax: 36, yMin: 0, yMax: Math.max(1.2, ...pts.map((q) => q[1])) * 1.05,
        series: [{ label: name, color: '#dc2626', points: pts }], at: [(dist ?? 0.32) * 100, ma], marks: [{ x: Math.round(effArm * 100), label: 'MA 1' }] } });
    }
    if (mode === 'curl') {
      const pts: [number, number][] = [], ptsM: [number, number][] = [];
      let peak = 0, peakAt = 0;
      for (let a = 0; a <= 140; a += 5) {
        const t = rig.solve(a, load, mass, muscle, { g });
        const tq = Math.abs(t.mom(t.loadP, t.Wl)) + Math.abs(t.mom(t.comF, t.Wf) + t.mom(t.comH, t.Wh));
        pts.push([a, Math.abs(t.tauG)]);
        ptsM.push([a, t.Fm]);
        if (tq > peak) {
          peak = tq;
          peakAt = a;
        }
      }
      const tq = Math.abs(s.tauG);
      const forearmAngle = Math.acos(Math.max(-1, Math.min(1, s.fhat.dot(g)))) / D2R; // forearm to the vertical (down)
      r.push({ label: 'Upper arm', value: phi === 0 ? 'By the side (standing curl)' : phi === 45 ? 'On a preacher bench, 45° forwards' : 'Held forwards, horizontal' });
      r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
      r.push({ label: 'Torque = force × perpendicular distance from the axis', value: `Load: ${N(Wl.length())} × ${cm(loadArm)} = ${tauLoad.toFixed(1)} N·m` });
      r.push({ label: 'Load arm = distance to the load × sin(angle between the forearm and the vertical)', value: `${cm(s.loadP.length())} × sin ${Math.round(forearmAngle)}° = ${cm(loadArm)}` });
      r.push({ label: 'Total external torque (load, forearm and hand)', value: `${tq.toFixed(1)} N·m` });
      r.push({ label: 'Biceps force to hold it (internal torque ÷ its moment arm)', value: `${N(s.Fm)} at ${cm(effArm)} (${(s.Fm / BW).toFixed(2)} × body weight)` });
      r.push({ label: 'The weight\'s torque is largest at elbow flexion', value: `${peakAt}° (the forearm horizontal)` });
      const yMax = Math.max(5, ...pts.map((q) => q[1])) * 1.1;
      r.push({ label: 'External torque across the range', value: `${tq.toFixed(1)} N·m`, curve: {
        title: 'Torque of the weights about the elbow against elbow flexion', x: 'Elbow flexion (°)', y: 'Torque (N·m)', xMin: 0, xMax: 140, yMin: 0, yMax,
        series: [{ label: 'External torque', color: '#334155', points: pts }], at: [flex, tq], marks: [{ x: peakAt, label: 'Peak' }] } });
      const fMax = Math.max(100, ...ptsM.map((q) => q[1])) * 1.1;
      r.push({ label: 'Biceps force across the range', value: N(s.Fm), curve: {
        title: 'Biceps force needed against elbow flexion', x: 'Elbow flexion (°)', y: 'Force (N)', xMin: 0, xMax: 140, yMin: 0, yMax: fMax,
        series: [{ label: 'Biceps', color: '#dc2626', points: ptsM }], at: [flex, s.Fm] } });
    }
    if (mode === 'classes' && tri) r.push({ label: 'Measured on these bones', value: `Triceps insertion ${rig.triFound ? 'found at the tip of the olecranon' : 'estimated'}; its origin is beyond the model (taken 30 cm up the humerus)` });
  }

  /** Second class: rising on the toes of one foot. */
  function heelRaise(show: boolean, r: Readout[]) {
    const raise = anim !== undefined ? 30 * anim : Math.max(0, Math.min(35, Number(values.raise ?? 20)));
    const mass = Math.max(30, Number(values.mass ?? 70));
    const BW = mass * G;
    const piv = V(mtH.x, groundY, mtH.z); // the metatarsal heads on the floor
    const pivR = mtH.clone(); // the rear foot turns about the first metatarsophalangeal axis
    const ax = mtpAx.clone().multiplyScalar(mtpAx.x > 0 ? -1 : 1); // a positive turn lifts the heel
    const turn = (a: number) => new THREE.Matrix4().makeTranslation(pivR.x, pivR.y, pivR.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, a)).multiply(new THREE.Matrix4().makeTranslation(-pivR.x, -pivR.y, -pivR.z));
    let M = turn(raise * D2R);
    if (V(0, 0, -0.05).applyMatrix4(M).y < V(0, 0, -0.05).y) M = turn(-raise * D2R);
    rearG.matrix.copy(M);
    const ank = V().applyMatrix4(M);
    legG.matrix.makeTranslation(ank.x, ank.y, ank.z); // the leg stays upright: the ankle plantarflexes
    toesG.matrix.identity();
    for (const g of [rearG, legG, toesG]) g.matrixWorldNeedsUpdate = true;
    const hl = heel.clone().applyMatrix4(M);
    const a = Math.abs(ank.z - piv.z), b = Math.abs(hl.z - piv.z); // horizontal distances from the metatarsal heads
    const Fa = b - a > 1e-3 ? (BW * a) / (b - a) : 0; // moments about the metatarsal heads: Fa × b = J × a, J = BW + Fa
    const J = BW + Fa;
    const fg = (p: THREE.Vector3) => p.clone().add(footG.position); // foot frame to the view's frame
    fE.set(fg(hl), vecOf(V(0, Fa, 0)), `Effort: calf (Achilles tendon) ${N(Fa)}`, show);
    fL.set(fg(ank).add(V(0, L(J), 0)), vecOf(V(0, -J, 0)), `Load at the ankle: the tibia pushes down ${N(J)}`, show);
    fG.set(fg(piv).add(V(0, -L(BW), 0)), vecOf(V(0, BW, 0)), `Floor on the metatarsal heads: ${N(BW)} (body weight)`, show);
    axisDot.visible = show;
    axisDot.position.copy(fg(piv));
    axisTag.set(fg(piv).add(V(0, -0.02, 0.03)), 'Axis (fulcrum): the metatarsal heads', show);
    setLine(effLine, fg(piv), fg(V(piv.x, piv.y, hl.z)));
    effLine.visible = show;
    setLine(loadLine, fg(piv).add(V(0, 0.004, 0)), fg(V(piv.x, piv.y + 0.004, ank.z)));
    loadLine.visible = show;
    effTag.set(fg(V(piv.x, piv.y - 0.012, (piv.z + hl.z) / 2)), `Effort arm ${cm(b)}`, show);
    loadTag.set(fg(V(piv.x, piv.y + 0.016, (piv.z + ank.z) / 2)), `Load arm ${cm(a)}`, show);
    r.push({ label: 'Class of lever', value: 'Second class: the load lies between the axis and the effort' });
    r.push({ label: 'Order along the lever', value: 'Axis (metatarsal heads), load (ankle), effort (heel)' });
    r.push({ label: 'Heel raised (ankle plantarflexion)', value: `${Math.round(raise)}°` });
    r.push({ label: 'Effort arm, metatarsal heads to the Achilles insertion (measured, horizontal)', value: cm(b) });
    r.push({ label: 'Load arm, metatarsal heads to the ankle (measured, horizontal)', value: cm(a) });
    r.push({ label: 'Mechanical advantage = effort arm ÷ load arm', value: (b / Math.max(a, 1e-4)).toFixed(2), tone: 'ok' });
    r.push({ label: 'If the load were only body weight, the calf would need', value: `${N((BW * a) / Math.max(b, 1e-4))} (less than body weight)` });
    r.push({ label: 'But the load at the ankle is body weight plus the calf pull: calf force = W × load arm ÷ (effort arm − load arm)', value: `${N(Fa)} (${(Fa / BW).toFixed(1)} × body weight)`, tone: 'warn' });
    r.push({ label: 'Measured on these bones', value: `Ankle centre and first metatarsal head from the foot model; Achilles insertion ${heelFound ? 'found on the calcaneus' : 'estimated'}` });
  }

  function update() {
    const mode = String(values.mode || 'classes');
    const show = values.hideAnswer !== true;
    const lever = String(values.lever || 'third') as LeverClass;
    const footOn = mode === 'classes' && lever === 'second';
    clear();
    arm.visible = !footOn;
    footG.visible = footOn;
    const r: Readout[] = [];
    if (footOn) heelRaise(show, r);
    else elbow(mode, show, r);
    if (!show) for (const t of [effTag, loadTag]) t.set(V(), '', false);
    noteTag.set(V(), '', false);
    out = r;
  }

  return {
    object: root,
    labels: [...arrows.map((a) => a.label), axisTag.object, effTag.object, loadTag.object, noteTag.object],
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
