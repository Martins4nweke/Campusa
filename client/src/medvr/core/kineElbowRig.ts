// The right elbow and forearm on real bones (Z-Anatomy lower humerus, ulna, radius; tools/medvr/za_stage55a.py) as a
// lever: the measured flexion axis, the muscle attachments found on the bones, the segment weights and a load in the
// hand, and one static solve. Shared by kineForces.ts (stage 56) and kineLevers.ts (stage 57).
// Measured on these bones: the flexion axis, the biceps insertion (the most anteromedial point of the radius 15-35 mm
// below the centre of its head), the brachioradialis origin (the lateral edge of the humerus 50-75 mm above the axis)
// and insertion (just above the radial styloid), the triceps insertion (the tip of the olecranon: the most posterior
// point of the ulna within 2 cm of the axis), the wrist centre. Not on the model: the biceps and triceps origins at
// the shoulder (taken 30 cm up the humeral axis) and the hand (its centre of mass 6 cm beyond the wrist centre).
// Segment masses and centres of mass: Winter (2009), forearm 1.6% of body mass at 43% from the elbow, hand 0.6%.
// Equilibrium: the sum of moments about the flexion axis = 0 gives the muscle force; the sum of forces = 0 gives the
// joint reaction force (Neumann 2017; LeVeau 2011).

import * as THREE from 'three';
import { D2R, V, V3 } from './kineJointParts';

export const G = 9.81;
export const FOREARM = 0.016, HAND = 0.006, FOREARM_COM = 0.43; // Winter (2009), Table 4.1
export const HAND_COM = 0.06, LOAD_AT = 0.075; // metres beyond the wrist centre (the hand is not on the model)
const WRAP = 0.025; // least distance of a flexor's line of pull in front of the elbow axis (tendon wrapping; Murray et al. 1995)
const WRAP_EXT = 0.018; // least distance of the triceps behind the axis (it wraps over the olecranon; Murray et al. 1995: about 2 cm)

export type ElbowMuscle = 'biceps' | 'brachioradialis' | 'triceps';

export interface SolveOpts {
  /** gravity in the forearm model's frame (unit vector); default straight down (upper arm hanging by the side) */
  g?: THREE.Vector3;
  /** distance of the load from the elbow axis along the forearm (metres); default 7.5 cm beyond the wrist centre */
  loadDist?: number;
}

/** The elbow angle of the bones as they come in the model (stage 60a): the angle between the humeral shaft and the
 *  elbow-to-wrist line, in the plane of movement. Z-Anatomy's bones are about 20° bent, so every view adds this to
 *  turn its true flexion angle into a turn from the model's pose (true 0° = straight). */
export function elbowRest0(info: Record<string, number[] & number>) {
  const ax = V3(info.flexion_axis).normalize();
  const flat = (v: THREE.Vector3) => v.clone().addScaledVector(ax, -v.dot(ax)).normalize();
  return 180 - flat(V3(info.humeral_axis_up)).angleTo(flat(V3(info.wrist_centre))) / D2R;
}

export function elbowRig(parts: Map<string, THREE.Mesh>, info: Record<string, number[] & number>) {
  const rest0 = elbowRest0(info);
  const humerus = parts.get('humerus');
  const flexAx0 = V3(info.flexion_axis).normalize();
  const rh = V3(info.radial_head), uh = V3(info.ulnar_head), wrist = V3(info.wrist_centre), sty = V3(info.radius_styloid);
  const proAx = uh.clone().sub(rh).normalize();
  const humUp = V3(info.humeral_axis_up).normalize();
  // the axis direction about which a positive turn flexes the elbow (the wrist comes forwards)
  const flexAx = (() => {
    const p = wrist.clone().applyAxisAngle(flexAx0, 0.1);
    return p.z > wrist.z ? flexAx0 : flexAx0.clone().multiplyScalar(-1);
  })();
  // mesh vertices in model coordinates (the files keep a node transform on each mesh)
  const verts = (m: THREE.Mesh | undefined) => {
    if (!m) return [] as THREE.Vector3[];
    m.updateMatrix();
    const a = m.geometry.getAttribute('position');
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix));
    return out;
  };
  // biceps insertion: the radial tuberosity, the most anteromedial point of the radius 15-35 mm below its head
  const toward = V(0.5, 0, 0.85).normalize(); // medial (+x) and anterior (+z) with the forearm supinated
  let bicIns = rh.clone().addScaledVector(proAx, 0.025).add(V(0.004, 0, 0.008));
  let bicFound = false;
  {
    let best = -Infinity;
    for (const p of verts(parts.get('radius'))) {
      const s = p.clone().sub(rh).dot(proAx);
      if (s < 0.015 || s > 0.035) continue;
      const d = p.clone().sub(rh).dot(toward);
      if (d > best) {
        best = d;
        bicIns = p.clone();
        bicFound = true;
      }
    }
  }
  // brachioradialis origin: the lateral supracondylar ridge, 50-75 mm above the axis
  let brOrig = humUp.clone().multiplyScalar(0.06).add(V(-0.03, 0, 0));
  let brFound = false;
  {
    let best = Infinity;
    for (const p of verts(humerus)) {
      const h = p.dot(humUp);
      if (h < 0.05 || h > 0.075) continue;
      if (p.x < best) {
        best = p.x;
        brOrig = p.clone();
        brFound = true;
      }
    }
  }
  // triceps insertion: the tip of the olecranon, the most posterior point of the ulna near the axis
  let triIns = V(0, 0.005, -0.022);
  let triFound = false;
  {
    let best = Infinity;
    for (const p of verts(parts.get('ulna'))) {
      if (p.length() > 0.035 || p.y < -0.015) continue;
      if (p.z < best) {
        best = p.z;
        triIns = p.clone();
        triFound = true;
      }
    }
  }
  const brIns = sty.clone().addScaledVector(proAx, -0.012);
  const bicOrig = humUp.clone().multiplyScalar(0.3).add(V(0, 0, 0.012)); // towards the supraglenoid tubercle
  const triOrig = humUp.clone().multiplyScalar(0.3).add(V(0, 0, -0.018)); // the back of the humerus and the scapula

  /** In deep flexion a straight line from the insertion to the origin would pass almost through the elbow axis; in the
   *  living arm the tendon wraps over the front of the joint (over brachialis), so its moment arm stays near 25-35 mm
   *  (Murray et al. 1995). A flexor's line of pull is therefore kept at least WRAP in front of the axis (the triceps at
   *  least WRAP_EXT behind it, over the olecranon): when the
   *  straight line comes closer, the pull at the insertion runs along the tangent from the insertion to a circle of
   *  that radius. */
  function wrapPull(ins: THREE.Vector3, u0: THREE.Vector3, ext = false) {
    const sgn0 = ext ? -1 : 1, R = ext ? WRAP_EXT : WRAP;
    const arm = sgn0 * ins.clone().cross(u0).dot(flexAx);
    const ax = flexAx;
    const P = ins.clone().addScaledVector(ax, -ins.dot(ax)); // the insertion in the plane at right angles to the axis
    const rho = P.length();
    if (arm >= R || rho <= R + 1e-4) return u0;
    const along = u0.dot(ax);
    const alpha = Math.acos(R / rho);
    let best: THREE.Vector3 | undefined;
    for (const sgn of [1, -1]) {
      const T = P.clone().normalize().applyAxisAngle(ax, sgn * alpha).multiplyScalar(R);
      const t = T.sub(P).normalize();
      // the tangent line runs both ways from the insertion: keep the direction that turns the right way and heads for the origin
      for (const d of [t, t.clone().negate()])
        if (sgn0 * P.clone().cross(d).dot(ax) > 0 && d.dot(u0) > 0 && (!best || d.dot(u0) > best.dot(u0))) best = d;
    }
    if (!best) return u0;
    return best.multiplyScalar(Math.sqrt(Math.max(0, 1 - along * along))).addScaledVector(ax, along).normalize();
  }

  const mom = (r: THREE.Vector3, f: THREE.Vector3) => r.clone().cross(f).dot(flexAx); // + flexes the elbow

  /** Every force on the forearm and hand with the elbow at `flexDeg`. The muscle force is found from the moments. */
  function solve(flexDeg: number, loadKg: number, mass: number, muscle: ElbowMuscle, opts: SolveOpts = {}) {
    const g = (opts.g ?? V(0, -1, 0)).clone().normalize();
    // flexDeg is the true elbow angle (0° = straight); the bones start rest0 bent
    const mF = new THREE.Matrix4().makeRotationAxis(flexAx, (flexDeg - rest0) * D2R);
    const w = wrist.clone().applyMatrix4(mF);
    const fhat = w.clone().normalize(); // the forearm's long axis, elbow to wrist
    const ins = (muscle === 'biceps' ? bicIns : muscle === 'triceps' ? triIns : brIns).clone().applyMatrix4(mF);
    const orig = muscle === 'biceps' ? bicOrig : muscle === 'triceps' ? triOrig : brOrig;
    const u0 = orig.clone().sub(ins).normalize();
    const u = wrapPull(ins, u0, muscle === 'triceps'); // the line of pull, from the insertion towards the origin
    const comF = w.clone().multiplyScalar(FOREARM_COM);
    const comH = w.clone().addScaledVector(fhat, HAND_COM);
    const loadP = opts.loadDist !== undefined ? fhat.clone().multiplyScalar(opts.loadDist) : w.clone().addScaledVector(fhat, LOAD_AT);
    const Wf = g.clone().multiplyScalar(FOREARM * mass * G), Wh = g.clone().multiplyScalar(HAND * mass * G), Wl = g.clone().multiplyScalar(loadKg * G);
    const tauG = mom(comF, Wf) + mom(comH, Wh) + mom(loadP, Wl);
    const perN = mom(ins, u); // moment of 1 N of muscle force (= its moment arm, metres; negative for an extensor)
    const Fm = Math.abs(perN) > 1e-4 ? Math.max(0, -tauG / perN) : 0;
    const Fmv = u.clone().multiplyScalar(Fm);
    const J = Fmv.clone().add(Wf).add(Wh).add(Wl).multiplyScalar(-1); // the humerus on the forearm
    // angle of pull: between the line of pull and the forearm pointing from the insertion to the joint
    const toJoint = fhat.clone().multiplyScalar(-1);
    const theta = Math.acos(Math.max(-1, Math.min(1, u.dot(toJoint)))) / D2R;
    return { mF, w, fhat, ins, u, comF, comH, loadP, Wf, Wh, Wl, tauG, perN, Fm, Fmv, J, theta, mom, g };
  }

  return { rest0, humerus, flexAx, wrist, bicIns, brIns, triIns, bicOrig, brOrig, triOrig, bicFound, brFound, triFound, solve, mom };
}

export type ElbowRig = ReturnType<typeof elbowRig>;
