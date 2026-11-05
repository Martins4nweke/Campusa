// Views that put several real joints side by side, one shown at a time, for the basic ideas of movement:
//   mode 'types'   joint types and degrees of freedom: ball and socket (hip), hinge (humeroulnar), pivot (radioulnar),
//                  condyloid (wrist), saddle (thumb carpometacarpal), plane (acromioclavicular)
//   mode 'motion'  types of motion: rotary (elbow flexion), translatory (a glide of the humeral head), general plane
//                  motion (knee flexion: turning while the femoral condyles roll back)
//   mode 'planes'  planes and axes in exercises, on the hip: the plane of movement and its axis drawn through the joint
// Each joint is turned and scaled so its usual view faces the same camera (as in kineJointSet.ts). The bones and fits
// are the same as in each joint's own view.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { loadJoint, sm, tag, type JointKey } from './kineJointParts';
import { loadLigaments } from './kineLigaments';
import { buildBall } from './kineJoint';
import { buildKnee } from './kineKnee';
import { buildElbow } from './kineElbow';
import { buildHand } from './kineHand';
import { buildShoulderComplex } from './kineShoulderComplex';

export type CompareMode = 'types' | 'motion' | 'planes';
type View = { position: [number, number, number]; target: [number, number, number] };
const DIST = 0.45;

interface Item {
  build: () => Promise<BuiltAsset>;
  view: View;
  /** child control values for an amount from -1 to 1 and the chosen axis */
  map: (amount: number, axis: string) => PlayValues;
  head: (amount: number, axis: string) => Readout[];
  keep?: RegExp; // which of the child's readouts to keep
}

async function ball(base: string, joint: 'hip' | 'shoulder') {
  const [{ parts, info }, ligs] = await Promise.all([loadJoint(base, joint as JointKey), loadLigaments(base, joint)]);
  return buildBall(joint, parts, info, ligs);
}
async function knee(base: string) {
  const [{ parts, info }, ligs] = await Promise.all([loadJoint(base, 'knee'), loadLigaments(base, 'knee')]);
  return buildKnee(parts, info, ligs);
}

const HIP_VIEW: View = { position: [-0.24, 0.02, 0.42], target: [0.0, -0.08, 0] };
const ELBOW_VIEW: View = { position: [0.06, -0.04, 0.5], target: [0, -0.1, 0] };
const HAND_VIEW: View = { position: [0.02, -0.05, 0.36], target: [-0.01, -0.07, 0.02] };

const typeRow = (type: string, dof: string, axes: string, ex: string): Readout[] => [
  { label: 'Joint type', value: type }, { label: 'Degrees of freedom', value: dof }, { label: 'Axes', value: axes }, { label: 'Other examples', value: ex },
];

function items(base: string, mode: CompareMode): Record<string, Item> {
  if (mode === 'types') {
    return {
      ball: {
        build: () => ball(base, 'hip'), view: HIP_VIEW,
        map: (a, ax) => ({ motion: ax === 'two' ? 'abduction' : ax === 'three' ? 'rotation' : 'flexion', angle: a * (ax === 'two' ? 40 : ax === 'three' ? 35 : a > 0 ? 100 : 20), slide: true, arrows: false, ligs: false, combo: '' }),
        head: () => typeRow('Ball and socket (spheroidal): the hip', 'Three: flexion and extension, abduction and adduction, internal and external rotation', 'Mediolateral, anteroposterior and longitudinal, all through the centre of the femoral head', 'Glenohumeral joint'),
        keep: /^(Flexion|Extension|Abduction|Adduction|Internal|External)/,
      },
      hinge: {
        build: () => buildElbow(base, { mode: 'flexion' }), view: ELBOW_VIEW,
        map: (a) => ({ mode: 'flexion', flex: Math.max(0, a) * 140, pro: 0 }),
        head: () => typeRow('Hinge (ginglymus): the humeroulnar joint', 'One: flexion and extension', 'One, through the capitulum and trochlea', 'Interphalangeal joints; the ankle (talocrural) has an oblique hinge axis'),
        keep: /^Elbow flexion/,
      },
      pivot: {
        build: () => buildElbow(base, { mode: 'forearm' }), view: ELBOW_VIEW,
        map: (a) => ({ mode: 'forearm', flex: 90, pro: ((a + 1) / 2) * 165 }),
        head: () => typeRow('Pivot (trochoid): the radioulnar joints', 'One: pronation and supination', 'One, from the radial head to the ulnar head', 'Atlantoaxial joint (dens of C2 in the ring of C1)'),
        keep: /^Forearm/,
      },
      condyloid: {
        build: () => buildHand(base, { mode: 'wrist' }), view: HAND_VIEW,
        map: (a, ax) => (ax === 'two' ? { mode: 'wrist', wrist: 0, dev: a * 30 } : { mode: 'wrist', wrist: a * 70, dev: 0 }),
        head: () => typeRow('Condyloid (ellipsoid): the radiocarpal joint', 'Two: flexion and extension, radial and ulnar deviation (no spin)', 'Two, through the head of the capitate', 'Metacarpophalangeal joints of the fingers'),
        keep: /^(Wrist|Deviation)/,
      },
      saddle: {
        build: () => buildHand(base, { mode: 'thumb' }), view: HAND_VIEW,
        map: (a, ax) => (ax === 'two' ? { mode: 'thumb', cmcF: 0, cmcA: Math.max(0, a) * 45 } : { mode: 'thumb', cmcF: a * 30, cmcA: 10 }),
        head: () => typeRow('Saddle (sellar): the thumb carpometacarpal joint', 'Two: flexion and extension, abduction and adduction (opposition combines them)', 'Two, at right angles, one in each saddle surface', 'Sternoclavicular joint; calcaneocuboid joint'),
        keep: /^Thumb/,
      },
      plane: {
        build: () => buildShoulderComplex(base, { focus: 'clavicle' }), view: { position: [0.05, 0.3, 0.62], target: [0.08, 0.02, 0] },
        map: (a) => ({ focus: 'clavicle', elev: Math.max(0, a) * 160, rhythm: 'normal', er: true, through: false }),
        head: () => typeRow('Plane (gliding): the acromioclavicular joint', 'Small glides and turns between nearly flat surfaces', 'No fixed axis', 'Intercarpal and intertarsal joints, facet joints of the spine'),
        keep: /^Turn at the acromioclavicular/,
      },
    };
  }
  if (mode === 'motion') {
    return {
      rotary: {
        build: () => buildElbow(base, { mode: 'flexion' }), view: ELBOW_VIEW,
        map: (a) => ({ mode: 'flexion', flex: Math.max(0, a) * 140, pro: 0 }),
        head: () => [{ label: 'Type of motion', value: 'Rotary (angular): every point of the forearm moves in an arc about the same fixed axis' }, { label: 'Example', value: 'Elbow flexion' }],
        keep: /^Elbow flexion/,
      },
      translatory: {
        build: () => ball(base, 'shoulder'), view: { position: [0.2, -0.02, 0.36], target: [0.0, -0.03, 0] },
        map: (a) => ({ motion: 'abduction', angle: 0, slide: true, arrows: false, ligs: false, combo: '', glideDir: 'inferior', glideMm: Math.max(0, a) * 6 }),
        head: (a) => [{ label: 'Type of motion', value: 'Translatory (linear): every point of the humerus moves the same distance in the same direction' }, { label: 'Example', value: `An inferior glide of the humeral head: ${(Math.max(0, a) * 6).toFixed(1)} mm` }, { label: 'Rectilinear or curvilinear', value: 'Rectilinear: in a straight line (curvilinear when the path curves)' }],
      },
      general: {
        build: () => knee(base), view: { position: [-0.34, 0.03, 0.12], target: [0, -0.02, 0.01] },
        map: (a) => ({ mover: 'tibia', angle: Math.max(0, a) * 110, slide: true, screw: false, ligs: false, test: 'none', feel: 'none', arrows: true }),
        head: () => [{ label: 'Type of motion', value: 'General plane motion: the tibia turns while the contact moves back, so the axis itself moves (an instant centre)' }, { label: 'Example', value: 'Knee flexion' }],
        keep: /^(Knee flexion|Lateral: contact)/,
      },
    };
  }
  const plane = (ex: string, motion: string, k: number, planeWord: string, axisWord: string, other: string): Item => ({
    build: () => ball(base, 'hip'), view: HIP_VIEW,
    map: (a) => ({ motion, angle: Math.max(0, a) * k, slide: true, arrows: false, ligs: false, combo: '', planeShow: planeWord }),
    head: (a) => [
      { label: 'Exercise', value: ex }, { label: 'Hip movement', value: `${Math.round(Math.max(0, a) * Math.abs(k))}° of ${k >= 0 ? motion : motion === 'flexion' ? 'extension' : motion === 'rotation' ? 'external rotation' : 'adduction'}` },
      { label: 'Plane of movement', value: planeWord }, { label: 'Axis (at right angles to the plane)', value: axisWord }, { label: 'Other movements in this plane', value: other },
    ],
  });
  return {
    squat: plane('Squat (the hips bend)', 'flexion', 95, 'Sagittal', 'Mediolateral (frontal) axis through both hip joints', 'Biceps curl, knee extension, straight-leg raise'),
    bridge: plane('Bridge or standing hip extension', 'flexion', -15, 'Sagittal', 'Mediolateral (frontal) axis', 'Prone knee bend, calf raise'),
    abduction: plane('Side-lying leg raise (hip abduction)', 'abduction', 40, 'Frontal (coronal)', 'Anteroposterior (sagittal) axis through the hip', 'Lateral arm raise, side bending of the trunk'),
    clam: plane('Clam shell (hip external rotation)', 'rotation', -35, 'Transverse (horizontal), for the femur', 'Longitudinal (vertical) axis along the femur', 'Trunk rotation, forearm pronation and supination'),
  };
}

export async function buildCompare(base: string, mode: CompareMode): Promise<BuiltAsset> {
  const its = items(base, mode);
  const keys = Object.keys(its);
  const built = await Promise.all(keys.map((k) => its[k].build()));
  const root = new THREE.Group();
  const holders: Record<string, THREE.Group> = {};
  const assets: Record<string, BuiltAsset> = {};
  keys.forEach((k, i) => {
    const v = its[k].view;
    const d = new THREE.Vector3(...v.position).sub(new THREE.Vector3(...v.target));
    const holder = new THREE.Group(), inner = new THREE.Group();
    inner.add(built[i].object);
    inner.position.set(-v.target[0], -v.target[1], -v.target[2]);
    holder.add(inner);
    holder.rotation.y = -Math.atan2(d.x, d.z);
    holder.scale.setScalar(DIST / d.length());
    root.add(holder);
    holders[k] = holder;
    assets[k] = built[i];
  });
  // planes and axes: translucent planes through the hip centre (in the hip's own frame) and the axis line
  const planeG = new THREE.Group();
  const planeTag = tag('#2563eb', 'measure', 'Plane of the movement (shaded)'), axisTag = tag('#7c3aed', 'measure', 'Axis of the movement (purple line, at right angles to the plane)');
  if (mode === 'planes') {
    const mk = (color: string) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
      m.renderOrder = 8;
      return m;
    };
    const sag = mk('#2563eb'), fro = mk('#16a34a'), tra = mk('#ea580c');
    sag.rotation.y = Math.PI / 2; // normal along X
    tra.rotation.x = -Math.PI / 2; // normal along Y
    sag.name = 'Sagittal';
    fro.name = 'Frontal (coronal)';
    tra.name = 'Transverse (horizontal), for the femur';
    planeG.add(sag, fro, tra);
    const axisMat = new THREE.LineBasicMaterial({ color: '#7c3aed', depthTest: false, transparent: true });
    const ax = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)]), axisMat);
    ax.name = 'axis';
    ax.renderOrder = 11;
    planeG.add(ax);
    // stage 58d: the plane and the axis named on the model
    planeG.add(planeTag.object, axisTag.object);
    // the hip's frame is inside the first holder (all items are the hip)
    const inner = holders[keys[0]].children[0];
    inner.children[0].add(planeG);
  }

  let values: PlayValues = {};
  let out: Readout[] = [];
  let anim: number | undefined;
  const active = () => (keys.includes(String(values.item)) ? String(values.item) : keys[0]);

  function apply() {
    const k = active();
    for (const kk of keys) holders[kk].visible = kk === k;
    const amount = anim !== undefined ? anim : Math.max(-1, Math.min(1, Number(values.amount ?? 60) / 100));
    const axis = String(values.axis || 'one');
    const it = its[k];
    const cv = it.map(amount, axis);
    assets[k].setControls?.({ ...cv, hideAnswer: values.hideAnswer === true });
    if (mode === 'planes') {
      // the planes are in the hip's frame; the hip in every item is the same joint, so put them in the shown one
      const inner = holders[k].children[0].children[0];
      if (planeG.parent !== inner) inner.add(planeG);
      const want = String(cv.planeShow);
      for (const c of planeG.children) {
        if (c instanceof THREE.Mesh) (c.material as THREE.MeshBasicMaterial).opacity = c.name === want ? 0.3 : 0.06;
      }
      const dir = want === 'Sagittal' ? new THREE.Vector3(1, 0, 0) : want.startsWith('Frontal') ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      const line = planeG.getObjectByName('axis') as THREE.Line;
      const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, -dir.x * 0.12, -dir.y * 0.12, -dir.z * 0.12);
      pos.setXYZ(1, dir.x * 0.12, dir.y * 0.12, dir.z * 0.12);
      pos.needsUpdate = true;
      const hidden = values.hideAnswer === true;
      const inPlane = want === 'Sagittal' ? new THREE.Vector3(0, 0.07, 0.07) : want.startsWith('Frontal') ? new THREE.Vector3(0.07, 0.07, 0) : new THREE.Vector3(0.07, 0, 0.07);
      planeTag.set(inPlane, `${want} plane`, !hidden);
      axisTag.set(dir.clone().multiplyScalar(0.12), `Axis: ${want === 'Sagittal' ? 'mediolateral' : want.startsWith('Frontal') ? 'anteroposterior' : 'longitudinal'}`, !hidden);
    }
    const kids = (assets[k].readouts?.() ?? []).filter((r) => (it.keep ? it.keep.test(r.label) : false));
    out = [...it.head(amount, axis), ...kids];
  }

  return {
    object: root,
    labels: [...keys.flatMap((k) => assets[k].labels ?? []), ...(mode === 'planes' ? [planeTag.object, axisTag.object] : [])],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      apply();
    },
    animate(t) {
      anim = t <= 0 ? undefined : (mode === 'types' && ['ball', 'pivot', 'condyloid', 'saddle'].includes(active()) ? -1 + 2 * (sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5))) : sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5)));
      apply();
    },
    readouts: () => out,
  };
}
