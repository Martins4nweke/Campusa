// What the elbow notes talk about, marked on the elbow model (stage 58c): the names of the humerus, ulna and radius,
// the muscle as a band with its origin and insertion, the elbow (flexion) axis, the angle of pull and the moment arm.
// Shared by the forces views (kineForces.ts) and the lever views (kineLevers.ts). Points come from kineElbowRig.ts,
// so they are the ones measured on the bones; an origin beyond the model (the shoulder) is said to be off the model.

import * as THREE from 'three';
import { V, V3 } from './kineJointParts';
import { angleArc, axisMark, measureLine, muscleBand, nameTag, pointMark } from './kineMarks';
import type { ElbowMuscle, ElbowRig } from './kineElbowRig';

type Solved = ReturnType<ElbowRig['solve']>;

const MUSCLE: Record<ElbowMuscle, { name: string; colour: string; ins: string; orig: string }> = {
  biceps: { name: 'Biceps brachii', colour: '#b91c1c', ins: 'Insertion: radial tuberosity (radius)', orig: 'to its origin at the shoulder (off the model)' },
  brachioradialis: { name: 'Brachioradialis', colour: '#c2410c', ins: 'Insertion: just above the radial styloid', orig: 'Origin: lateral supracondylar ridge (humerus)' },
  triceps: { name: 'Triceps brachii', colour: '#9f1239', ins: 'Insertion: olecranon (ulna)', orig: 'to its origin at the shoulder (off the model)' },
};

export interface ElbowMarkOpts {
  muscle: ElbowMuscle;
  /** false while a prediction is open: the measured angle and distances are hidden (the names stay) */
  show: boolean;
  /** the angle between the line of pull and the forearm, drawn as an arc */
  angle?: boolean;
  /** the muscle's moment arm, drawn from the axis at right angles to its line of pull */
  momentArm?: boolean;
  /** the load's moment arm (from the axis at right angles to the line of the weight) */
  loadArm?: { g: THREE.Vector3; show: boolean };
  /** hide the humerus name (the free-body view draws the forearm alone) */
  noHumerus?: boolean;
  /** hide the muscle band (a view whose effort arrow already shows the muscle) */
  noBand?: boolean;
  /** hide the axis rod (a view that marks the axis itself, e.g. as the fulcrum) */
  noAxis?: boolean;
}

export function elbowMarks(rig: ElbowRig, info: Record<string, number[] & number>) {
  const rh = V3(info.radial_head), uh = V3(info.ulnar_head), sty = V3(info.radius_styloid);
  const humUp = V3(info.humeral_axis_up).normalize();
  const hum = nameTag(), uln = nameTag(), rad = nameTag();
  const band = muscleBand();
  const ins = pointMark('#7f1d1d'), orig = pointMark('#7f1d1d');
  const axis = axisMark('#7c3aed', 'Elbow axis (flexion axis)');
  const arc = angleArc('#16a34a', 'Angle of pull');
  const arm = measureLine('#0d9488', 'Moment arm of the muscle (at right angles to its line of pull)');
  const larm = measureLine('#334155', 'Moment arm of the load');
  const objects = [hum.object, uln.object, rad.object, band.object, band.label, ins.object, ins.label, orig.object, orig.label, axis.object, axis.label, arc.object, arc.label, arm.object, arm.label, larm.object, larm.label];
  const labels = [hum.object, uln.object, rad.object, band.label, ins.label, orig.label, axis.label, arc.label, arm.label, larm.label];

  /** The foot of the perpendicular from the axis (through the origin) to a line through p along u, in the plane of motion. */
  const perpFoot = (p: THREE.Vector3, u: THREE.Vector3) => {
    const ax = rig.flexAx;
    const pp = p.clone().addScaledVector(ax, -p.dot(ax));
    const uu = u.clone().addScaledVector(ax, -u.dot(ax)).normalize();
    return pp.clone().addScaledVector(uu, -pp.dot(uu));
  };

  /** s: the solved pose; toW: the arm's frame to the view's frame (identity when the arm is not turned). */
  function update(s: Solved, o: ElbowMarkOpts, toW: (p: THREE.Vector3) => THREE.Vector3 = (p) => p.clone(), dirW: (d: THREE.Vector3) => THREE.Vector3 = (d) => d.clone()) {
    const show = o.show;
    const names = true; // names are not answers: they stay while a prediction is open
    const F = (p: THREE.Vector3) => toW(p.clone().applyMatrix4(s.mF)); // a point on the forearm, in the view
    hum.set(toW(humUp.clone().multiplyScalar(0.11)), 'Humerus', names && !o.noHumerus);
    uln.set(F(uh.clone().multiplyScalar(0.3).add(V(0.006, 0, -0.008))), 'Ulna (forearm)', names);
    rad.set(F(rh.clone().lerp(sty, 0.62)), 'Radius (forearm)', names);
    const m = MUSCLE[o.muscle];
    const insP = toW(s.ins);
    const offModel = o.muscle !== 'brachioradialis';
    const top = offModel ? s.ins.clone().addScaledVector(s.u, 0.15) : rig.brOrig.clone();
    band.set(insP, toW(top), offModel ? `${m.name}, ${m.orig}` : m.name, names && !o.noBand, offModel ? 0.85 : 0.5);
    ins.set(insP, m.ins, names);
    orig.set(toW(rig.brOrig), m.orig, names && !offModel);
    axis.set(toW(V()), dirW(rig.flexAx), 0.075, 'Elbow axis (flexion axis)', names && !o.noAxis);
    if (o.angle) {
      const toJoint = dirW(s.fhat.clone().multiplyScalar(-1));
      arc.set(insP, toJoint, dirW(s.u), 0.028, `Angle of pull ${Math.round(s.theta)}°`, show);
    } else arc.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    if (o.momentArm) {
      const foot = perpFoot(s.ins, s.u);
      arm.set(toW(V()), toW(foot), `Moment arm of the muscle ${Math.round(Math.abs(s.perN) * 1000)} mm`, show);
    } else arm.set(V(), V(), '', false);
    if (o.loadArm?.show) {
      const foot = perpFoot(s.loadP, o.loadArm.g);
      larm.set(toW(V()), toW(foot), `Moment arm of the load ${Math.round(foot.length() * 1000)} mm`, show);
    } else larm.set(V(), V(), '', false);
  }

  function hide() {
    for (const t of [hum, uln, rad]) t.set(V(), '', false);
    band.set(V(), V(), '', false);
    ins.set(V(), '', false);
    orig.set(V(), '', false);
    axis.set(V(), V(1, 0, 0), 0, '', false);
    arc.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    arm.set(V(), V(), '', false);
    larm.set(V(), V(), '', false);
  }

  return { objects, labels, update, hide, perpFoot };
}
