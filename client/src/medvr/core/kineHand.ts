// The wrist and hand on real bones (Z-Anatomy lower radius and ulna, 8 carpals, 5 metacarpals, 14 phalanges;
// tools/medvr/za_stage55a.py). Joint centres lie between the ends of neighbouring bones; each finger joint bends about
// an axis across the bone (perpendicular to the bone and to the palm's normal), signed so flexion curls towards the
// palm. The wrist turns the carpus and hand about the head of the capitate: flexion and extension about an axis across
// the wrist, radial and ulnar deviation about an axis through the palm. The thumb's carpometacarpal joint has two axes
// (flexion and abduction). Grip positions and the tenodesis coupling are teaching values; the gaps (thumb tip to
// finger tip, fingertips to palm) are measured as the bones move.
//   mode 'grip'       choose a grip
//   mode 'tenodesis'  move the wrist: the long finger flexors and extensors move the fingers passively
//   mode 'wrist'      wrist flexion/extension and radial/ulnar deviation (condyloid joint)
//   mode 'thumb'      thumb carpometacarpal flexion/extension and abduction/adduction (saddle joint)
//   mode 'palsy'      (stage 100) the hand after a median, ulnar or radial nerve injury, at rest and trying to open, make a fist or pinch
//   mode 'recovery'   (stage 100) Brunnstrom's six stages of hand recovery after a stroke: what the hand can do at each

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

type Pose = { wristF: number; wristD: number; mcp: number[]; pip: number[]; dip: number[]; tCmcF: number; tCmcA: number; tMcp: number; tIp: number; tRot?: number };
const P = (wristF: number, wristD: number, mcp: number, pip: number, dip: number, tCmcF: number, tCmcA: number, tMcp: number, tIp: number, per?: Partial<Pose>): Pose => ({
  wristF, wristD, mcp: [mcp, mcp, mcp, mcp], pip: [pip, pip, pip, pip], dip: [dip, dip, dip, dip], tCmcF, tCmcA, tMcp, tIp, ...per,
});
/** Grips (degrees). Index to little finger in the arrays. Teaching values after Neumann and Napier. */
export const GRIPS: Record<string, { label: string; kind: string; pose: Pose; use: string }> = {
  open: { label: 'Open hand', kind: '', pose: P(0, 0, 0, 0, 0, 0, 0, 0, 0), use: '' },
  power: { label: 'Power grip (cylindrical)', kind: 'Power', pose: P(-25, 10, 60, 85, 45, 25, 35, 35, 25, { mcp: [50, 58, 66, 74] }), use: 'Holding a hammer or a bar: the fingers wrap round, the thumb closes over them; the wrist is extended and slightly ulnar deviated' },
  spherical: { label: 'Spherical grip', kind: 'Power', pose: P(-20, 0, 40, 45, 25, 20, 55, 15, 15), use: 'Holding a ball or an apple' },
  hook: { label: 'Hook grip', kind: 'Power', pose: P(0, 0, 5, 90, 60, 0, 0, 0, 0), use: 'Carrying a bag by its handle; the thumb is not needed' },
  tip: { label: 'Tip-to-tip pinch', kind: 'Precision', pose: P(-15, 0, 55, 75, 55, 25, 55, 25, 45, { mcp: [55, 70, 75, 80], pip: [75, 90, 90, 90], dip: [55, 60, 60, 60] }), use: 'Picking up a pin or a coin' },
  pad: { label: 'Pad-to-pad pinch', kind: 'Precision', pose: P(-15, 0, 50, 45, 10, 25, 50, 20, 10, { mcp: [50, 70, 75, 80], pip: [45, 90, 90, 90], dip: [10, 60, 60, 60] }), use: 'Holding a sheet of paper or a card' },
  lateral: { label: 'Lateral (key) pinch', kind: 'Precision', pose: P(-15, 0, 60, 85, 40, 5, 10, 15, 20), use: 'Turning a key: the thumb pad presses on the side of the index finger' },
};

// stage 100: nerve palsies and Brunnstrom stages. Teaching poses (degrees) on the real hand bones; the sign and the
// injured muscles are from standard hand-surgery and neurology texts (Magee; Hislop; Brunnstrom 1970).
const PA = (wristF: number, wristD: number, mcp: number[], pip: number[], dip: number[], t: [number, number, number, number]): Pose =>
  ({ wristF, wristD, mcp, pip, dip, tCmcF: t[0], tCmcA: t[1], tMcp: t[2], tIp: t[3] });
const FIST = PA(-15, 0, [55, 62, 68, 74], [85, 88, 90, 90], [45, 50, 50, 50], [20, 30, 30, 25]);
const OPENP = PA(-10, 0, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 35, 0, 0]);
const RESTP = PA(0, 0, [10, 14, 18, 22], [15, 18, 22, 25], [10, 10, 12, 12], [0, 15, 3, 5]);
export type Palsy = { nerve: string; level: string; name: string; roots: string; posture: string; lost: string; cannot: string; sensory: string; sign: string; cause: string; care: string; rest: Pose; open: Pose; fist: Pose; pinch?: 'normal' | Pose };
export function palsyFor(nerve: string, level: string): Palsy {
  const high = level === 'high';
  const base = { rest: RESTP, open: OPENP, fist: FIST };
  if (nerve === 'ulnar') {
    return {
      nerve, level, name: high ? 'Ulnar nerve injured at the elbow' : 'Ulnar nerve injured at the wrist', roots: 'C8 and T1',
      posture: high ? 'Mild claw of the ring and little fingers (the "ulnar paradox": less claw than a low lesion)' : 'Claw hand: ring and little fingers hyperextended at the knuckles and bent at the finger joints',
      lost: high ? 'Interossei, the ulnar two lumbricals, adductor pollicis, hypothenar muscles, flexor carpi ulnaris and the ulnar half of flexor digitorum profundus' : 'Interossei, the ulnar two lumbricals, adductor pollicis and the hypothenar muscles',
      cannot: 'Spread and close the fingers; bend the knuckles while straightening the finger joints; pinch hard',
      sensory: 'The little finger and the ulnar half of the ring finger, front and back',
      sign: 'Froment\'s sign: holding a sheet of paper, the thumb\'s tip joint bends to make up for the weak adductor pollicis; Wartenberg\'s sign: the little finger drifts away from the ring finger',
      cause: 'Compression at the elbow (cubital tunnel), a medial epicondyle fracture or a cut at the wrist',
      care: 'An anti-claw splint that blocks the knuckles from hyperextending so the long extensors can straighten the finger joints; keep the finger joints moving to prevent contracture; protect the numb edge of the hand',
      rest: PA(0, 0, [10, 14, high ? 0 : -20, high ? -5 : -28], [15, 18, high ? 25 : 50, high ? 25 : 60], [10, 10, high ? 5 : 20, high ? 5 : 30], [0, 15, 3, 5]),
      open: PA(-10, 0, [0, 0, high ? -10 : -30, high ? -15 : -35], [0, 0, high ? 25 : 45, high ? 25 : 55], [0, 0, high ? 5 : 20, high ? 5 : 25], [0, 25, 0, 0]),
      fist: PA(-15, 0, [55, 62, high ? 45 : 50, high ? 38 : 42], [85, 88, high ? 75 : 85, high ? 70 : 85], [45, 50, high ? 5 : 45, high ? 5 : 45], [20, 20, 25, 25]),
      pinch: PA(-15, 0, [60, 55, 40, 35], [85, 70, 70, 70], [40, 40, 30, 30], [0, 0, 0, 60]),
    };
  }
  if (nerve === 'median') {
    return {
      nerve, level, name: high ? 'Median nerve injured at the elbow' : 'Median nerve injured at the wrist', roots: 'C6 to T1',
      posture: high ? 'Flat "ape" thumb; on trying to make a fist the index and middle fingers stay straight (the benediction sign)' : 'Ape hand: the thumb lies flat beside the index finger, thenar muscles wasted',
      lost: high ? 'Thenar muscles (abductor pollicis brevis, opponens), the radial two lumbricals, flexor pollicis longus, and flexor digitorum superficialis and the radial half of profundus' : 'Thenar muscles (abductor pollicis brevis, opponens, flexor pollicis brevis) and the radial two lumbricals',
      cannot: high ? 'Oppose the thumb, bend the thumb tip and the index and middle fingers' : 'Bring the thumb out in front of the palm and touch the little finger (opposition)',
      sensory: 'The palm side of the thumb, index, middle and half the ring finger',
      sign: high ? 'Benediction sign on trying to make a fist; the "OK" sign fails because the thumb and index tip joints will not bend' : 'Weak thumb abduction (the pen test: the thumb cannot rise to touch a pen held over the palm)',
      cause: high ? 'Pronator teres compression, humeral supracondylar fracture, elbow dislocation' : 'Carpal tunnel syndrome (late), wrist laceration or lunate dislocation',
      care: 'A thumb opposition splint to hold the web space open; sensory re-education (the median nerve carries fine touch for pinch); protect the numb finger pulps from burns and cuts',
      rest: PA(0, 0, [10, 14, 18, 22], [high ? 5 : 15, high ? 8 : 18, 22, 25], [5, 6, 12, 12], [-10, 0, 0, 0]),
      open: PA(-10, 0, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [-10, 0, 0, 0]),
      fist: high ? PA(-15, 0, [25, 28, 66, 74], [5, 8, 90, 90], [0, 0, 50, 50], [-10, 0, 0, 0]) : PA(-15, 0, [55, 62, 68, 74], [85, 88, 90, 90], [45, 50, 50, 50], [-5, 5, 10, 10]),
      pinch: PA(-10, 0, [40, 40, 20, 20], high ? [5, 8, 20, 20] : [60, 40, 20, 20], high ? [0, 0, 10, 10] : [30, 30, 10, 10], [-10, 0, 0, 0]),
    };
  }
  if (nerve === 'radial') {
    return {
      nerve, level, name: high ? 'Radial nerve injured in the upper arm (spiral groove)' : 'Posterior interosseous nerve injured in the forearm', roots: high ? 'C5 to T1' : 'C7 and C8',
      posture: high ? 'Wrist drop: the wrist hangs flexed, the knuckles are slightly bent and the thumb is flexed' : 'Finger drop: the wrist still extends (leaning to the radial side) but the knuckles and thumb will not straighten',
      lost: high ? 'The wrist extensors, the finger extensors (extensor digitorum, indicis, digiti minimi), the thumb extensors and abductor pollicis longus, brachioradialis and supinator (triceps if higher still)' : 'The finger extensors, extensor carpi ulnaris and the thumb extensors; extensor carpi radialis longus is spared',
      cannot: high ? 'Lift the wrist or the fingers at the knuckles; grip strongly (the wrist cannot hold its extended position)' : 'Straighten the knuckles and the thumb',
      sensory: high ? 'A small patch on the back of the hand over the first web space' : 'None: this branch is motor only',
      sign: high ? 'Wrist drop; the grip weakens because the long finger flexors lose the extended wrist (active insufficiency)' : 'Finger drop with the wrist extended and deviated to the radial side',
      cause: high ? 'Mid-shaft humeral fracture, "Saturday night palsy", crutch pressure' : 'Radial tunnel or arcade of Frohse compression, fractured proximal radius or Monteggia injury',
      care: 'A "lively" radial splint holding the wrist up so the hand can grip and the flexors stay at a good length; passive stretches to prevent flexor tightness; strengthen the muscles that recover first (brachioradialis, then wrist extensors)',
      rest: high ? PA(55, 0, [25, 28, 30, 32], [10, 12, 14, 16], [5, 5, 5, 5], [10, 10, 15, 5]) : PA(-12, -12, [30, 30, 32, 34], [10, 12, 14, 16], [5, 5, 5, 5], [10, 10, 15, 5]),
      open: high ? PA(55, 0, [30, 30, 32, 34], [0, 0, 0, 0], [0, 0, 0, 0], [10, 10, 15, 0]) : PA(-12, -12, [35, 35, 36, 38], [0, 0, 0, 0], [0, 0, 0, 0], [10, 10, 15, 0]),
      fist: high ? PA(45, 0, [55, 62, 68, 74], [85, 88, 90, 90], [45, 50, 50, 50], [20, 20, 25, 20]) : PA(-12, -12, [55, 62, 68, 74], [85, 88, 90, 90], [45, 50, 50, 50], [20, 20, 25, 20]),
    };
  }
  return {
    nerve: 'normal', level, name: 'No nerve injury', roots: 'C5 to T1', posture: 'Relaxed hand, the fingers lightly bent', lost: 'None', cannot: 'Nothing: opens fully, makes a fist, pinches', sensory: 'Normal', sign: 'None',
    cause: 'Choose a nerve to injure', care: '—', ...base, pinch: 'normal',
  };
}

// Brunnstrom's stages of recovery of the hand (Brunnstrom 1970): teaching poses for what the hand can do at each stage
export const BRUNN: { stage: number; label: string; hand: string; arm: string; tone: string; focus: string; grasp: Pose | 'hook' | 'lateral' | 'power' | 'pad'; release: Pose }[] = [
  { stage: 1, label: 'Stage 1: flaccid', hand: 'No movement of the hand', arm: 'No voluntary movement; the arm is limp', tone: 'Low tone (flaccid)', focus: 'Positioning, passive range, protecting the shoulder and hand; sensory input; encourage any trace of movement',
    grasp: PA(20, 0, [5, 8, 10, 12], [8, 10, 12, 14], [5, 5, 5, 5], [0, 5, 0, 0]), release: PA(20, 0, [5, 8, 10, 12], [8, 10, 12, 14], [5, 5, 5, 5], [0, 5, 0, 0]) },
  { stage: 2, label: 'Stage 2: first synergies, spasticity appears', hand: 'Slight finger flexion at best', arm: 'The flexor synergy begins, often only as associated reactions', tone: 'Spasticity beginning', focus: 'Use the synergy as the start of movement (Brunnstrom); inhibit unwanted tone with positioning; do not force against rising tone',
    grasp: PA(10, 0, [22, 25, 28, 30], [32, 35, 38, 40], [12, 14, 15, 15], [0, 5, 5, 5]), release: PA(10, 0, [22, 25, 28, 30], [32, 35, 38, 40], [12, 14, 15, 15], [0, 5, 5, 5]) },
  { stage: 3, label: 'Stage 3: mass grasp', hand: 'Mass grasp and hook grasp; no voluntary release', arm: 'The synergies are voluntary and spasticity is marked', tone: 'Spasticity at its peak', focus: 'Make the synergies useful, then begin to break out of them; release with the wrist flexed (tenodesis) rather than by trying to open the fingers',
    grasp: 'hook', release: PA(0, 0, [25, 28, 30, 32], [45, 48, 50, 52], [20, 22, 24, 25], [0, 10, 5, 5]) },
  { stage: 4, label: 'Stage 4: lateral pinch, some release', hand: 'Lateral (key) pinch; small voluntary finger extension', arm: 'Movement out of the synergies is starting (hand behind the body, arm forward)', tone: 'Spasticity declining', focus: 'Movement combinations that break the synergy; practise grasp and release of light objects; task practice',
    grasp: 'lateral', release: PA(0, 0, [15, 18, 20, 22], [25, 28, 30, 32], [10, 10, 12, 12], [0, 25, 0, 0]) },
  { stage: 5, label: 'Stage 5: palmar grasps, voluntary release', hand: 'Palmar, cylindrical and spherical grasps; voluntary mass extension of the fingers', arm: 'Movement is mostly out of the synergies', tone: 'Spasticity waning', focus: 'Functional tasks with different objects; strength and speed; use of the hand in daily activities',
    grasp: 'power', release: PA(-10, 0, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 35, 0, 0]) },
  { stage: 6, label: 'Stage 6: individual finger movement', hand: 'All prehensions with accurate individual finger movement, near-normal speed', arm: 'Normal, isolated movement', tone: 'Normal or near-normal', focus: 'Fine skills, speed, endurance and return to work and hobbies',
    grasp: 'pad', release: PA(-10, 0, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 35, 0, 0]) },
];

export async function buildHand(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'hand');
  const root = new THREE.Group();
  const carpus = new THREE.Group(); // the wrist: carpus, metacarpals and fingers turn about the capitate head (origin)
  carpus.matrixAutoUpdate = false;
  root.add(carpus);
  const pn = V3(info.palm_normal).normalize();
  const radial = V3(info.radial_side).normalize();
  const digits = info.digits as Record<string, { bones: string[]; axes: number[][]; joints: { name: string; centre: number[]; moves: string[] }[]; tip: number[] }>;
  // a group per joint, nested along each digit
  const jointG: Record<string, THREE.Group[]> = {};
  const meshOf = (k: string) => parts.get(k);
  const inDigit = new Set(Object.values(digits).flatMap((d) => d.bones));
  for (const [name, m] of parts) {
    if (name === 'radius' || name === 'ulna') root.add(m);
    else if (!inDigit.has(name)) carpus.add(m);
  }
  const axisFor: Record<string, THREE.Vector3[]> = {};
  for (const [d, dg] of Object.entries(digits)) {
    let parent: THREE.Object3D = carpus;
    const groups: THREE.Group[] = [];
    // fingers: the metacarpal is fixed to the carpus; thumb: the metacarpal moves at the CMC joint
    if (d !== '1') {
      const mc = meshOf(dg.bones[0]);
      if (mc) carpus.add(mc);
    }
    dg.joints.forEach((j, i) => {
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.userData.centre = V3(j.centre);
      parent.add(g);
      const first = d === '1' ? i : i + 1; // the bone that starts at this joint
      const mesh = meshOf(dg.bones[first]);
      if (mesh) g.add(mesh);
      groups.push(g);
      parent = g;
    });
    jointG[d] = groups;
    // flexion axis for each joint: across the bone that moves, perpendicular to the palm's normal, signed so that a
    // positive turn moves the tip towards the palm
    const tip = V3(dg.tip);
    axisFor[d] = dg.joints.map((j, i) => {
      const bone = V3(dg.axes[d === '1' ? i : i + 1]).normalize();
      let a = bone.clone().cross(pn).normalize();
      const c = V3(j.centre);
      const moved = tip.clone().sub(c).applyAxisAngle(a, 0.1).add(c).sub(tip);
      if (moved.dot(pn) < 0) a = a.multiplyScalar(-1);
      return a;
    });
  }
  // thumb CMC abduction axis: across the first metacarpal, at right angles to its flexion axis; positive = the thumb
  // moves away from the palm (palmar abduction)
  const t1 = digits['1'];
  const tCmc = V3(t1.joints[0].centre);
  const tAbd = (() => {
    const bone = V3(t1.axes[0]).normalize();
    let a = bone.clone().cross(axisFor['1'][0]).normalize();
    const tip = V3(t1.tip);
    const moved = tip.clone().sub(tCmc).applyAxisAngle(a, 0.1).add(tCmc).sub(tip);
    if (moved.dot(pn) < 0) a = a.multiplyScalar(-1);
    return a;
  })();
  const tLong = (() => {
    const a = V3(t1.axes[0]).normalize();
    const side = V3(t1.tip).sub(tCmc).cross(a);
    return side.dot(pn) >= 0 ? a : a.multiplyScalar(-1);
  })();
  // wrist axes: flexion across the wrist (signed: flexion moves the fingertips towards the palm side), deviation
  // through the palm (signed: a positive turn is ulnar deviation, away from the radius)
  const tip3 = V3(digits['3'].tip);
  const wFlex = (() => {
    const a = radial.clone().sub(pn.clone().multiplyScalar(radial.dot(pn))).normalize();
    return tip3.clone().applyAxisAngle(a, 0.1).sub(tip3).dot(pn) > 0 ? a : a.multiplyScalar(-1);
  })();
  const wDev = (() => {
    const a = pn.clone();
    return tip3.clone().applyAxisAngle(a, 0.1).sub(tip3).dot(radial) < 0 ? a : a.multiplyScalar(-1);
  })();

  const gapTag = tag('#0f766e'), noteTag = tag('#475569');
  const flexA = liveArrow('flexors', '#dc2626', 0.03), extA = liveArrow('extensors', '#2563eb', 0.03);
  root.add(gapTag.object, noteTag.object, flexA.object, extA.object);
  // stage 58d: the bones named on the model (the fingers' names move with them)
  const nm = { rad: nameTag(), uln: nameTag(), carp: nameTag(), palm: nameTag(), thumb: nameTag(), index: nameTag() };
  root.add(nm.rad.object, nm.uln.object);
  carpus.add(nm.carp.object, nm.palm.object);
  nm.rad.set(radial.clone().multiplyScalar(0.012).add(V(0, 0.04, 0)), 'Radius');
  nm.uln.set(radial.clone().multiplyScalar(-0.014).add(V(0, 0.04, 0)), 'Ulna');
  nm.carp.set(V(), 'Carpal bones (head of the capitate: centre of the wrist)');
  nm.palm.set(V3(digits['3'].joints[0].centre).lerp(V(), 0.5).add(pn.clone().multiplyScalar(0.012)), 'Palm of the hand (metacarpals)');
  const tipG = (d: string) => jointG[d][jointG[d].length - 1];
  const tipLocal = (d: string) => V3(digits[d].tip);
  tipG('1').add(nm.thumb.object);
  tipG('2').add(nm.index.object);
  nm.thumb.set(tipLocal('1'), 'Thumb');
  nm.index.set(tipLocal('2'), 'Index finger');

  let values: PlayValues = { mode: 'grip', grip: 'power', wrist: 0, dev: 0, cmcF: 0, cmcA: 0, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  const about = (c: THREE.Vector3, a: THREE.Vector3, deg: number) =>
    new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(a, deg * D2R)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));

  // the thumb's tip and a finger point in the hand's frame, computed from the joint matrices (no scene update)
  const thumbTip = (p: Pose) => {
    const tg = jointG['1'];
    const m = new THREE.Matrix4().copy(carpus.matrix)
      .multiply(about(tCmc, tAbd, p.tCmcA)).multiply(about(tCmc, axisFor['1'][0], p.tCmcF)).multiply(about(tCmc, tLong, p.tRot ?? 0))
      .multiply(about(tg[1].userData.centre, axisFor['1'][1], p.tMcp))
      .multiply(about(tg[2].userData.centre, axisFor['1'][2], p.tIp));
    return V3(digits['1'].tip).applyMatrix4(m);
  };
  const indexPoint = (p: Pose, where: 'tip' | 'middle') => {
    const g = jointG['2'];
    const ang = [p.mcp[0], p.pip[0], p.dip[0]];
    const m = new THREE.Matrix4().copy(carpus.matrix);
    const upto = where === 'tip' ? 3 : 2;
    for (let j = 0; j < upto; j++) m.multiply(about(g[j].userData.centre, axisFor['2'][j], ang[j]));
    const pt = where === 'tip' ? V3(digits['2'].tip) : V3(digits['2'].joints[1].centre).lerp(V3(digits['2'].joints[2].centre), 0.5).add(radial.clone().multiplyScalar(0.008));
    return pt.applyMatrix4(m);
  };
  /** Search the thumb's four angles that bring its tip nearest the target on the index finger (cached per grip). */
  const solved: Record<string, Pose> = {};
  function solveThumb(key: string, p: Pose, where: 'tip' | 'middle') {
    if (solved[key]) return solved[key];
    carpus.matrix.copy(new THREE.Matrix4().makeRotationAxis(wDev, p.wristD * D2R).multiply(new THREE.Matrix4().makeRotationAxis(wFlex, p.wristF * D2R)));
    const target = indexPoint(p, where);
    let best = { ...p }, bestD = Infinity;
    for (let f = -20; f <= 80; f += 10)
      for (let a = 0; a <= 90; a += 10)
        for (let r = 0; r <= 60; r += 15)
          for (let mc = 0; mc <= 50; mc += 10)
            for (let ip = 0; ip <= 70; ip += 10) {
            const q = { ...p, tCmcF: f, tCmcA: a, tRot: r, tMcp: mc, tIp: ip };
            const d = thumbTip(q).distanceTo(target);
            if (d < bestD) {
              bestD = d;
              best = q;
            }
            }
    solved[key] = best;
    return best;
  }

  function setPose(p: Pose) {
    // wrist: extension is negative flexion
    carpus.matrix.copy(new THREE.Matrix4().makeRotationAxis(wDev, p.wristD * D2R).multiply(new THREE.Matrix4().makeRotationAxis(wFlex, p.wristF * D2R)));
    carpus.matrixWorldNeedsUpdate = true;
    for (const d of ['2', '3', '4', '5']) {
      const i = Number(d) - 2;
      const ang = [p.mcp[i], p.pip[i], p.dip[i]];
      jointG[d].forEach((g, j) => {
        g.matrix.copy(about(g.userData.centre, axisFor[d][j], ang[j]));
        g.matrixWorldNeedsUpdate = true;
      });
    }
    const tg = jointG['1'];
    tg[0].matrix.copy(about(tCmc, tAbd, p.tCmcA).multiply(about(tCmc, axisFor['1'][0], p.tCmcF)).multiply(about(tCmc, tLong, p.tRot ?? 0)));
    tg[1].matrix.copy(about(tg[1].userData.centre, axisFor['1'][1], p.tMcp));
    tg[2].matrix.copy(about(tg[2].userData.centre, axisFor['1'][2], p.tIp));
    for (const g of tg) g.matrixWorldNeedsUpdate = true;
    root.updateMatrixWorld(true);
  }
  const tipWorld = (d: string) => {
    const gs = jointG[d];
    const g = gs[gs.length - 1];
    return V3(digits[d].tip).applyMatrix4(g.matrixWorld).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
  };

  function update() {
    const mode = String(values.mode || 'grip');
    const hidden = values.hideAnswer === true;
    const r: Readout[] = [];
    let p: Pose;
    flexA.set(V(), V(), '', false);
    extA.set(V(), V(), '', false);
    if (mode === 'grip') {
      const gk = GRIPS[String(values.grip)] ? String(values.grip) : 'power';
      const g0 = GRIPS[gk];
      // precision grips and the power grip: the thumb finds its contact on the index finger
      const where = gk === 'tip' || gk === 'pad' ? 'tip' : gk === 'lateral' || gk === 'power' ? 'middle' : undefined;
      const g = where ? { ...g0, pose: solveThumb(gk, g0.pose, where) } : g0;
      const k = anim ?? 1;
      const o = GRIPS.open.pose;
      const mix = (a: number, b: number) => a + (b - a) * k;
      p = {
        wristF: mix(o.wristF, g.pose.wristF), wristD: mix(o.wristD, g.pose.wristD), mcp: g.pose.mcp.map((v) => mix(0, v)), pip: g.pose.pip.map((v) => mix(0, v)), dip: g.pose.dip.map((v) => mix(0, v)),
        tCmcF: mix(0, g.pose.tCmcF), tCmcA: mix(0, g.pose.tCmcA), tMcp: mix(0, g.pose.tMcp), tIp: mix(0, g.pose.tIp), tRot: mix(0, g.pose.tRot ?? 0),
      };
      setPose(p);
      const gap = tipWorld('1').distanceTo(tipWorld('2')) * 1000;
      r.push({ label: 'Grip', value: g.label });
      if (g.kind) r.push({ label: 'Type', value: `${g.kind} grip` });
      if (g.use) r.push({ label: 'Used for', value: g.use });
      r.push({ label: 'Thumb tip to index tip (measured)', value: `${gap.toFixed(0)} mm` });
      r.push({ label: 'Wrist', value: p.wristF < -1 ? `${Math.round(-p.wristF)}° extension${p.wristD > 1 ? `, ${Math.round(p.wristD)}° ulnar deviation` : ''}` : 'Neutral' });
      r.push({ label: 'Index finger MCP / PIP / DIP', value: `${Math.round(p.mcp[0])}° / ${Math.round(p.pip[0])}° / ${Math.round(p.dip[0])}°` });
      if (g.kind === 'Power') r.push({ label: 'Why the wrist extends', value: 'Wrist extension keeps the long finger flexors long enough to grip strongly (avoids active insufficiency)' });
      gapTag.set(tipWorld('1'), `Thumb to index: ${gap.toFixed(0)} mm`, !hidden && g.kind === 'Precision');
    } else if (mode === 'tenodesis') {
      // wrist extension (negative) tightens the long flexors: the fingers and thumb curl; flexion tightens the extensors
      const w = anim !== undefined ? -60 + 120 * anim : Number(values.wrist ?? -40);
      const ext = Math.max(0, -w), fl = Math.max(0, w);
      const curl = Math.min(1, ext / 60);
      const open = Math.min(1, fl / 60);
      p = P(w, 0, 10 + 45 * curl - 10 * open, 20 + 60 * curl - 20 * open, 10 + 35 * curl - 10 * open, 10 * curl, 15 + 20 * curl, 10 * curl, 15 + 20 * curl - 15 * open);
      setPose(p);
      const pulp = tipWorld('3');
      const palm = V(0, -0.06, 0.03).applyMatrix4(carpus.matrix);
      const d = pulp.distanceTo(palm) * 1000;
      const gap = tipWorld('1').distanceTo(tipWorld('2')) * 1000;
      flexA.set(V(-0.01, 0.045, 0.03), V(0, -1, 0), 'Long finger flexors tighten: fingers close', !hidden && ext > 10);
      extA.set(V(-0.01, 0.045, -0.025), V(0, -1, 0), 'Long finger extensors tighten: fingers open', !hidden && fl > 10);
      r.push({ label: 'Wrist', value: w < 0 ? `${Math.round(-w)}° extension` : w > 0 ? `${Math.round(w)}° flexion` : 'Neutral' });
      r.push({ label: 'Fingers (passive)', value: ext > 10 ? 'Curl into a grasp' : fl > 10 ? 'Open (extend)' : 'Resting, slightly flexed' });
      r.push({ label: 'Middle fingertip to palm (measured)', value: `${d.toFixed(0)} mm` });
      r.push({ label: 'Thumb tip to index (measured)', value: `${gap.toFixed(0)} mm` });
      r.push({ label: 'Why', value: 'The long finger flexors and extensors cross the wrist; moving the wrist stretches one set, which pulls the fingers passively' });
      r.push({ label: 'Clinical use', value: 'After a C6 spinal cord injury, active wrist extension gives a functional grasp (tenodesis grip); avoid stretching the finger flexors fully' });
    } else if (mode === 'wrist') {
      const f = anim !== undefined ? -70 + 150 * anim : Number(values.wrist ?? 0);
      const dv = Number(values.dev ?? 0);
      setPose(P(f, dv, 10, 15, 10, 0, 10, 0, 5));
      r.push({ label: 'Wrist', value: f < 0 ? `${Math.round(-f)}° extension` : `${Math.round(f)}° flexion` });
      r.push({ label: 'Deviation', value: dv > 0 ? `${Math.round(dv)}° ulnar` : dv < 0 ? `${Math.round(-dv)}° radial` : 'None' });
      r.push({ label: 'Joint type', value: 'Condyloid (ellipsoid): two degrees of freedom, no spin' });
      r.push({ label: 'Axes', value: 'Through the head of the capitate: across the wrist (flexion and extension) and through the palm (radial and ulnar deviation)' });
      r.push({ label: 'Usual range', value: 'About 80° flexion, 70° extension, 20° radial and 30° ulnar deviation' });
    } else if (mode === 'palsy') {
      const pz = palsyFor(String(values.nerve || 'normal'), String(values.level || 'low'));
      const attempt = String(values.attempt || 'rest');
      const lerpP = (a: Pose, b: Pose, k: number): Pose => {
        const m = (x: number, y: number) => x + (y - x) * k;
        return { wristF: m(a.wristF, b.wristF), wristD: m(a.wristD, b.wristD), mcp: a.mcp.map((v, i) => m(v, b.mcp[i])), pip: a.pip.map((v, i) => m(v, b.pip[i])), dip: a.dip.map((v, i) => m(v, b.dip[i])), tCmcF: m(a.tCmcF, b.tCmcF), tCmcA: m(a.tCmcA, b.tCmcA), tMcp: m(a.tMcp, b.tMcp), tIp: m(a.tIp, b.tIp), tRot: m(a.tRot ?? 0, b.tRot ?? 0) };
      };
      let target: Pose = pz.rest;
      if (attempt === 'open') target = pz.open;
      else if (attempt === 'fist') target = pz.fist;
      else if (attempt === 'pinch') target = pz.pinch === 'normal' ? solveThumb('palsy-pinch', GRIPS.lateral.pose, 'middle') : (pz.pinch ?? pz.fist);
      p = lerpP(pz.rest, target, anim ?? 1);
      setPose(p);
      r.push({ label: 'Injury', value: pz.name });
      r.push({ label: 'Trying to', value: attempt === 'open' ? 'Open the hand' : attempt === 'fist' ? 'Make a fist' : attempt === 'pinch' ? 'Pinch (hold a card)' : 'Rest' });
      r.push({ label: 'Hand', value: pz.posture });
      r.push({ label: 'Roots', value: pz.roots });
      r.push({ label: 'Muscles paralysed', value: pz.lost });
      r.push({ label: 'Cannot', value: pz.cannot });
      r.push({ label: 'Numbness', value: pz.sensory });
      r.push({ label: 'Sign', value: pz.sign });
      r.push({ label: 'Common causes', value: pz.cause });
      r.push({ label: 'Physiotherapy', value: pz.care });
      if (Math.abs(p.wristF) > 30) r.push({ label: 'View', value: 'Turn the model to look from the side: the wrist hangs towards the palm' });
      r.push({ label: 'Wrist / index knuckle / ring knuckle (measured)', value: `${p.wristF >= 0 ? Math.round(p.wristF) + '° flexion' : Math.round(-p.wristF) + '° extension'} / ${Math.round(p.mcp[0])}° / ${Math.round(p.mcp[2])}°` });
    } else if (mode === 'recovery') {
      const b = BRUNN[Math.max(0, Math.min(5, Number(values.stage ?? 1) - 1))];
      const attempt = String(values.attempt || 'grasp');
      const gp = b.grasp;
      const graspPose: Pose = typeof gp === 'string'
        ? (gp === 'hook' ? GRIPS.hook.pose : solveThumb('brunn-' + gp, GRIPS[gp].pose, gp === 'pad' ? 'tip' : 'middle'))
        : gp;
      const rest = b.release;
      const target = attempt === 'release' ? b.release : graspPose;
      const k = anim ?? 1, base0 = attempt === 'release' ? graspPose : rest;
      const m = (x: number, y: number) => x + (y - x) * k;
      p = { wristF: m(base0.wristF, target.wristF), wristD: m(base0.wristD, target.wristD), mcp: base0.mcp.map((v, i) => m(v, target.mcp[i])), pip: base0.pip.map((v, i) => m(v, target.pip[i])), dip: base0.dip.map((v, i) => m(v, target.dip[i])), tCmcF: m(base0.tCmcF, target.tCmcF), tCmcA: m(base0.tCmcA, target.tCmcA), tMcp: m(base0.tMcp, target.tMcp), tIp: m(base0.tIp, target.tIp), tRot: m(base0.tRot ?? 0, target.tRot ?? 0) };
      setPose(p);
      r.push({ label: 'Stage', value: b.label });
      r.push({ label: 'Trying to', value: attempt === 'release' ? 'Let go (open the hand)' : 'Grasp' });
      r.push({ label: 'Hand can', value: b.hand });
      r.push({ label: 'Arm', value: b.arm });
      r.push({ label: 'Muscle tone', value: b.tone });
      r.push({ label: 'Treatment emphasis', value: b.focus });
      r.push({ label: 'Middle fingertip to palm (measured)', value: `${(tipWorld('3').distanceTo(V(0, -0.06, 0.03).applyMatrix4(carpus.matrix)) * 1000).toFixed(0)} mm` });
    } else {
      const fF = anim !== undefined ? -20 + 50 * anim : Number(values.cmcF ?? 0);
      const fA = Number(values.cmcA ?? 0);
      setPose(P(0, 0, 10, 15, 10, fF, fA, 5, 5));
      const gap = tipWorld('1').distanceTo(tipWorld('5')) * 1000;
      r.push({ label: 'Thumb CMC flexion / extension', value: `${Math.round(fF)}°` });
      r.push({ label: 'Thumb CMC abduction / adduction', value: `${Math.round(fA)}°` });
      r.push({ label: 'Thumb tip to little finger tip (measured)', value: `${gap.toFixed(0)} mm` });
      r.push({ label: 'Joint type', value: 'Saddle (sellar): two degrees of freedom; opposition combines both with a little rotation' });
    }
    noteTag.set(V(), '', false);
    out = r;
  }

  return {
    object: root,
    labels: [gapTag.object, noteTag.object, flexA.object, extA.object, ...Object.values(nm).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      update();
    },
    readouts: () => out,
  };
}
