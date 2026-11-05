// Forces on real bones: the right elbow and forearm (Z-Anatomy lower humerus, ulna, radius; tools/medvr/za_stage55a.py)
// holding a load in the hand. One static calculation serves five views:
//   mode 'vectors'  each force as a vector (size, direction, point of application) and their tail-to-tip sum
//   mode 'resolve'  the muscle force split into a rotary part (across the forearm) and a part along the forearm
//   mode 'pull'     the angle of pull and how the rotary share changes with the elbow angle
//   mode 'jrf'      the elbow flexor force and the joint reaction force found from the two equilibrium conditions
//   mode 'fbd'      the forearm and hand drawn alone with every external force on them (a free-body diagram)
// The geometry and the static solve are in kineElbowRig.ts (shared with the lever views, stage 57).
// Measured on these bones: the flexion axis, the biceps insertion (the most anteromedial point of the radius 15-35 mm
// below the centre of its head), the brachioradialis origin (the lateral edge of the humerus 50-75 mm above the axis)
// and insertion (just above the radial styloid), the wrist centre. Not on the model: the biceps origin at the shoulder
// (taken 30 cm up the humeral axis) and the hand (its centre of mass is placed 6 cm beyond the wrist centre).
// Segment masses and centres of mass: Winter (2009), forearm 1.6% of body mass at 43% from the elbow, hand 0.6%.
// Equilibrium: sum of moments about the flexion axis = 0 gives the muscle force; sum of forces = 0 gives the joint
// reaction force (Neumann 2017; LeVeau 2011).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, forceArrow, line, loadJoint, setLine, sm, tag } from './kineJointParts';
import { G, elbowRig } from './kineElbowRig';
import { elbowMarks } from './kineElbowMarks';
import { measureLine, nameTag } from './kineMarks';


type Muscle = 'biceps' | 'brachioradialis';

export async function buildForces(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'elbow');
  const root = new THREE.Group();
  const forearm = new THREE.Group();
  forearm.matrixAutoUpdate = false;
  root.add(forearm);
  let humerus: THREE.Mesh | undefined;
  for (const [name, m] of parts) {
    if (name === 'humerus') {
      humerus = m;
      root.add(m);
    } else forearm.add(m);
  }
  const rig = elbowRig(parts, info);
  const { flexAx, bicFound, brFound } = rig;
  const solve = (flexDeg: number, loadKg: number, mass: number, muscle: Muscle) => rig.solve(flexDeg, loadKg, mass, muscle);

  // ---- drawing ----
  const fM = forceArrow('#dc2626', 0.0022), fR = forceArrow('#ea580c', 0.0022), fJ = forceArrow('#0ea5e9', 0.0022);
  const fWf = forceArrow('#7c3aed', 0.0016), fWh = forceArrow('#a855f7', 0.0016), fL = forceArrow('#334155', 0.0018);
  const fRot = forceArrow('#16a34a', 0.0018), fPar = forceArrow('#2563eb', 0.0018);
  const fOther = forceArrow('#f59e0b', 0.0018);
  const poly = [forceArrow('#dc2626', 0.0014), forceArrow('#7c3aed', 0.0014), forceArrow('#a855f7', 0.0014), forceArrow('#334155', 0.0014), forceArrow('#0ea5e9', 0.0014, true)];
  const arrows = [fM, fR, fJ, fWf, fWh, fL, fRot, fPar, fOther, ...poly];
  for (const a of arrows) root.add(a.object, a.label);
  const pullLine = line('#dc2626', 0.7), boneLine = line('#64748b', 0.8), otherLine = line('#f59e0b', 0.6);
  root.add(pullLine, boneLine, otherLine);
  const noteTag = tag('#0f766e');
  root.add(noteTag.object);
  // stage 58c: the bones, the muscle, its origin and insertion, the elbow axis, the angle of pull and the moment arms on
  // the model; the line of pull named; the two components joined to the muscle force (dashed), as in a textbook figure
  const marks = elbowMarks(rig, info);
  root.add(...marks.objects);
  const pullTag = tag('#dc2626', 'measure', 'Line of pull of the muscle (thin line)');
  const boneTag = tag('#64748b', 'measure', 'Long axis of the forearm (grey line)');
  root.add(pullTag.object, boneTag.object);
  const para1 = measureLine('#94a3b8'), para2 = measureLine('#94a3b8');
  root.add(para1.object, para2.object);
  const bellName = nameTag(), capsName = nameTag();
  root.add(bellName.object, capsName.object);
  // a dumbbell in the hand (simplified)
  const bell = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.3 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 12), bm);
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 20), bm);
  const p2 = p1.clone();
  p1.position.y = 0.045;
  p2.position.y = -0.045;
  bell.add(bar, p1, p2);
  root.add(bell);

  let values: PlayValues = { mode: 'jrf', flex: 90, load: 2, mass: 70, muscle: 'biceps', force: 300, polygon: true, isolate: true, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  // arrow length grows with the force, but not in proportion (small weights stay visible)
  const L = (n: number) => (n < 0.5 ? 0 : 0.022 + 0.1 * Math.sqrt(Math.min(n, 2500) / 1000));
  const vecOf = (f: THREE.Vector3) => f.clone().normalize().multiplyScalar(L(f.length()));
  const dirWord = (v: THREE.Vector3) => {
    const a = Math.atan2(v.y, v.z) / D2R; // in the side view: 0 = forwards, 90 = up
    return `${Math.abs(Math.round(a))}° ${a >= 0 ? 'above' : 'below'} the horizontal, ${v.z >= 0 ? 'forwards' : 'backwards'}`;
  };
  const N = (n: number) => `${Math.round(n)} N`;

  function update() {
    const mode = String(values.mode || 'jrf');
    const hidden = values.hideAnswer === true;
    const flex = anim !== undefined ? 140 * anim : Math.max(0, Math.min(140, Number(values.flex ?? 90)));
    const load = Math.max(0, Number(values.load ?? 0));
    const mass = Math.max(30, Number(values.mass ?? 70));
    const muscle: Muscle = values.muscle === 'brachioradialis' ? 'brachioradialis' : 'biceps';
    const s = solve(flex, load, mass, muscle);
    forearm.matrix.copy(s.mF);
    forearm.matrixWorldNeedsUpdate = true;
    if (humerus) humerus.visible = !(mode === 'fbd' && values.isolate !== false);
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const l of [pullLine, boneLine, otherLine]) l.visible = false;
    noteTag.set(V(), '', false);
    pullTag.set(V(), '', false);
    bellName.set(V(), '', false);
    capsName.set(V(), '', false);
    boneTag.set(V(), '', false);
    para1.set(V(), V(), '', false);
    para2.set(V(), V(), '', false);
    bell.visible = load > 0.05 && mode !== 'resolve'; // resolving uses a set muscle force, not a load
    bell.position.copy(s.loadP);
    bell.quaternion.setFromUnitVectors(V(0, 1, 0), flexAx);
    bell.scale.setScalar(0.7 + Math.min(1, load / 10) * 0.5);
    const show = !hidden;
    const BW = mass * G;
    const r: Readout[] = [];
    const muscleName = muscle === 'biceps' ? 'Biceps brachii' : 'Brachioradialis';

    if (mode === 'resolve' || mode === 'pull') {
      // a set muscle force (resolve) or the force the load needs (pull)
      const F = mode === 'resolve' ? Math.max(0, Number(values.force ?? 300)) : s.Fm;
      const Fv = s.u.clone().multiplyScalar(F);
      const along = Fv.dot(s.fhat.clone().multiplyScalar(-1)); // + towards the joint
      const rot = Fv.clone().sub(s.fhat.clone().multiplyScalar(-along));
      const th = s.theta;
      setLine(pullLine, s.ins, s.ins.clone().addScaledVector(s.u, 0.12));
      pullLine.visible = show;
      setLine(boneLine, V(), s.w);
      boneLine.visible = show;
      // the components are drawn to the same scale as the muscle force, so the three arrows make a true rectangle
      const vF = vecOf(Fv), toJ = s.fhat.clone().multiplyScalar(-1);
      const vPar = toJ.clone().multiplyScalar(vF.dot(toJ)), vRot = vF.clone().sub(vPar);
      fM.set(s.ins, vF, `${muscleName}: ${N(F)}`, show && F > 0.5);
      fRot.set(s.ins, vRot, `Rotary component (across the forearm): ${N(rot.length())}`, show && rot.length() > 0.5);
      fPar.set(s.ins, vPar, along >= 0 ? `Stabilising component (towards the elbow): ${N(along)}` : `Dislocating component (away from the elbow): ${N(-along)}`, show && Math.abs(along) > 0.5);
      marks.update(s, { muscle, show, angle: true, momentArm: true });
      pullTag.set(s.ins.clone().addScaledVector(s.u, 0.12), 'Line of pull', show);
      boneTag.set(s.w.clone().multiplyScalar(0.8), 'Long axis of the forearm', show);
      // dashed sides from the tip of each component to the tip of the muscle force (the parallelogram rule)
      const both = show && rot.length() > 0.5 && Math.abs(along) > 0.5;
      para1.set(s.ins.clone().add(vRot), s.ins.clone().add(vF), '', both);
      para2.set(s.ins.clone().add(vPar), s.ins.clone().add(vF), '', both);
      r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
      r.push({ label: `Angle of pull of ${muscleName.toLowerCase()} (line of pull to the forearm)`, value: `${Math.round(th)}°`, tone: Math.abs(th - 90) < 10 ? 'ok' : undefined });
      r.push({ label: mode === 'resolve' ? 'Muscle force (set)' : `Muscle force needed to hold the forearm${load > 0 ? ` and ${load} kg` : ''}`, value: `${N(F)}${mode === 'pull' ? ` (${(F / BW).toFixed(2)} × body weight)` : ''}` });
      r.push({ label: 'Rotary component = F × sin(angle of pull)', value: `${N(rot.length())} (${Math.round(Math.abs(Math.sin(th * D2R)) * 100)}% of the force)` });
      r.push({ label: along >= 0 ? 'Stabilising component = F × cos(angle of pull), towards the elbow' : 'Dislocating component = F × cos(angle of pull), away from the elbow', value: `${N(Math.abs(along))} (${Math.round(Math.abs(Math.cos(th * D2R)) * 100)}%)`, tone: along < 0 ? 'warn' : undefined });
      r.push({ label: 'Moment arm of the muscle about the elbow axis (measured)', value: `${(s.perN * 1000).toFixed(0)} mm` });
      r.push({ label: 'Torque of the muscle = rotary component × distance to the axis', value: `${(F * s.perN).toFixed(1)} N·m` });
      if (mode === 'pull') {
        const pts: [number, number][] = [], ptsB: [number, number][] = [];
        let best = 0, bestD = 1e9;
        for (let a = 0; a <= 140; a += 5) {
          const t1 = solve(a, load, mass, 'biceps').theta, t2 = solve(a, load, mass, 'brachioradialis').theta;
          pts.push([a, Math.abs(Math.sin(t1 * D2R)) * 100]);
          ptsB.push([a, Math.abs(Math.sin(t2 * D2R)) * 100]);
          const d = Math.abs((muscle === 'biceps' ? t1 : t2) - 90);
          if (d < bestD) {
            bestD = d;
            best = a;
          }
        }
        r.push({ label: 'Angle of pull is nearest 90° at elbow flexion', value: `${best}° (all of the force turns the forearm)` });
        r.push({ label: 'Rotary share of the force', value: `${Math.round(Math.abs(Math.sin(th * D2R)) * 100)}%`, curve: {
          title: 'Rotary share of the muscle force against elbow flexion', x: 'Elbow flexion (°)', y: 'Rotary share (%)', xMin: 0, xMax: 140, yMin: 0, yMax: 100,
          series: [{ label: 'Biceps', color: '#dc2626', points: pts, dashed: muscle !== 'biceps' }, { label: 'Brachioradialis', color: '#ea580c', points: ptsB, dashed: muscle === 'biceps' }],
          at: [flex, Math.abs(Math.sin(th * D2R)) * 100], marks: [{ x: best, label: '90°' }] } });
      }
      r.push({ label: 'Measured on these bones', value: `${muscle === 'biceps' ? `Biceps insertion ${bicFound ? 'found on the radial tuberosity' : 'estimated'}; its origin at the shoulder is beyond the model (taken 30 cm up the humerus)` : `Brachioradialis origin ${brFound ? 'found on the lateral supracondylar ridge' : 'estimated'}; insertion just above the radial styloid`}` });
    } else {
      // forces on the forearm and hand
      const showPoly = mode === 'vectors' && values.polygon !== false;
      fM.set(s.ins, vecOf(s.Fmv), `${muscleName}: ${N(s.Fm)}`, show && s.Fm > 0.5);
      fWf.set(s.comF, vecOf(s.Wf), `Weight of the forearm: ${N(-s.Wf.y)}`, show);
      fWh.set(s.comH, vecOf(s.Wh), `Weight of the hand: ${N(-s.Wh.y)}`, show);
      fL.set(s.loadP, vecOf(s.Wl), `Load in the hand (${load} kg): ${N(-s.Wl.y)}`, show && load > 0.05);
      const jShow = show && (mode === 'jrf' || mode === 'fbd');
      // the joint reaction acts on the forearm at the joint: draw it ending at the joint centre
      const jv = vecOf(s.J);
      fJ.set(jv.clone().multiplyScalar(-1), jv, `Joint reaction force (humerus on the forearm): ${N(s.J.length())}`, jShow && s.J.length() > 0.5);
      if (mode === 'vectors' || mode === 'fbd') {
        setLine(pullLine, s.ins, s.ins.clone().addScaledVector(s.u, 0.15));
        pullLine.visible = show;
        pullTag.set(s.ins.clone().addScaledVector(s.u, 0.09), 'Line of pull', show);
      }
      marks.update(s, { muscle, show, momentArm: mode !== 'vectors', loadArm: { g: V(0, -1, 0), show: mode !== 'vectors' && load > 0.05 }, noHumerus: mode === 'fbd' && values.isolate !== false });
      if (showPoly && show) {
        // tail to tip, to scale (1 cm per 25 N or to fit), beside the forearm
        const k = 0.12 / Math.max(200, s.Fm);
        let p = V(-0.06, 0.06, 0.2);
        const list = [s.Fmv, s.Wf, s.Wh, s.Wl];
        const names = ['muscle', 'forearm weight', 'hand weight', 'load'];
        const start = p.clone();
        list.forEach((f, i) => {
          const v = f.clone().multiplyScalar(k);
          poly[i].set(p, v, i === 0 ? 'Tail to tip: muscle, then each weight' : '', f.length() > 0.5);
          void names;
          p = p.clone().add(v);
        });
        const res = start.clone().sub(p); // what closes the polygon
        poly[4].set(p, res, `Closing side = joint reaction force: ${N(s.J.length())}`, res.length() > 1e-4);
      }
      const sumF = s.Fmv.clone().add(s.Wf).add(s.Wh).add(s.Wl).add(s.J);
      const sumM = s.tauG + s.mom(s.ins, s.Fmv);
      const comp = s.J.dot(s.fhat); // + pushes the forearm away from the humerus: compression of the joint
      const shear = s.J.clone().sub(s.fhat.clone().multiplyScalar(comp)).length();
      bellName.set(s.loadP.clone(), `Dumbbell, ${load} kg (in the hand; the hand is not on the model)`, load > 0.05);
      capsName.set(V(0, -0.012, -0.012), 'Joint capsule and ligaments: hold the joint together when it is pulled apart', comp < 0 && (mode === 'jrf' || mode === 'fbd'));
      if (mode === 'fbd') noteTag.set(s.w.clone().multiplyScalar(0.5).add(V(0, 0.07, 0)), values.isolate !== false ? 'The forearm and hand alone: the humerus is replaced by the force it exerts' : 'Switch on "Draw the forearm alone" to isolate it', show);
      r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
      if (mode === 'vectors') {
        r.push({ label: 'A vector has', value: 'A size (magnitude), a direction, a point of application and a line of action' });
        r.push({ label: `${muscleName}`, value: `${N(s.Fm)}, ${dirWord(s.u)}` });
        r.push({ label: 'Weights (forearm, hand, load)', value: `${N(-s.Wf.y)}, ${N(-s.Wh.y)}, ${N(-s.Wl.y)}: straight down` });
        r.push({ label: 'Same line: forces add or subtract', value: `Total weight ${N(-(s.Wf.y + s.Wh.y + s.Wl.y))}` });
        r.push({ label: 'At an angle: add tail to tip (parallelogram rule)', value: `Muscle + weights = ${N(s.J.length())}, ${dirWord(s.J.clone().multiplyScalar(-1))}` });
        r.push({ label: 'For the forearm to stay still', value: 'The vectors must close (sum = 0): the joint supplies the closing side' });
      } else {
        r.push({ label: `${muscleName} force (from the sum of moments = 0)`, value: `${N(s.Fm)} (${(s.Fm / BW).toFixed(2)} × body weight)`, tone: s.Fm > BW ? 'warn' : undefined });
        r.push({ label: 'Moment arms about the elbow axis: muscle / load', value: `${(s.perN * 1000).toFixed(0)} mm / ${(Math.abs(s.mom(s.loadP, V(0, -1, 0))) * 1000).toFixed(0)} mm` });
        r.push({ label: 'Joint reaction force (from the sum of forces = 0)', value: `${N(s.J.length())} (${(s.J.length() / BW).toFixed(2)} × body weight)` });
        r.push({ label: 'Along the forearm / across it (shear)', value: `${comp >= 0 ? `${N(comp)} compression` : `${N(-comp)} distraction (held by the capsule and ligaments)`} / ${N(shear)}` });
        r.push({ label: 'Torque of the weights about the elbow', value: `${(-s.tauG).toFixed(1)} N·m` });
        if (mode === 'fbd') {
          r.push({ label: 'Check: sum of forces (should be 0)', value: `${sumF.length().toFixed(1)} N`, tone: sumF.length() < 1 ? 'ok' : 'bad' });
          r.push({ label: 'Check: sum of moments about the axis (should be 0)', value: `${sumM.toFixed(2)} N·m`, tone: Math.abs(sumM) < 0.05 ? 'ok' : 'bad' });
          r.push({ label: 'Forces on the free body', value: `${muscleName}, the joint reaction, the forearm and hand weights${load > 0 ? ', the load' : ''}` });
        }
        if (mode === 'jrf') {
          const pts: [number, number][] = [], ptsJ: [number, number][] = [];
          for (let a = 0; a <= 140; a += 5) {
            const t = solve(a, load, mass, muscle);
            pts.push([a, t.Fm]);
            ptsJ.push([a, t.J.length()]);
          }
          const yMax = Math.max(100, ...pts.map((q) => q[1]), ...ptsJ.map((q) => q[1])) * 1.1;
          r.push({ label: 'Muscle and joint reaction force across the range', value: `${N(s.Fm)} / ${N(s.J.length())}`, curve: {
            title: 'Muscle force and joint reaction force against elbow flexion', x: 'Elbow flexion (°)', y: 'Force (N)', xMin: 0, xMax: 140, yMin: 0, yMax,
            series: [{ label: 'Muscle', color: '#dc2626', points: pts }, { label: 'Joint reaction', color: '#0ea5e9', points: ptsJ }], at: [flex, s.Fm] } });
        }
      }
    }
    out = r;
  }

  return {
    object: root,
    labels: [...arrows.map((a) => a.label), noteTag.object, pullTag.object, boneTag.object, bellName.object, capsName.object, ...marks.labels],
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
