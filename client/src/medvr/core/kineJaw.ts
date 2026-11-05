// Jaw opening on real bones (Z-Anatomy mandible, temporal bones, maxillae, incisors and both TMJ articular discs;
// tools/medvr/za_stage55b.py). Origin = midpoint of the two condyle centres (fitted spheres).
// Opening: first the mandible turns about the line through both condyles (rotation in the lower joint), then the
// condyles and discs also glide forwards and down onto the articular eminences (translation in the upper joint) while
// the turn continues. The eminence slope (38 degrees) and glide (16 mm) are teaching values (the eminence could not be
// measured reliably on these bones); the opening between the incisor tips is measured.
// A disc displaced without reduction on one side stops that condyle gliding: the jaw deviates to that side.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

const SLOPE = 38 * D2R;
const GLIDE = 0.016;
const TURN = 30; // degrees of rotation at full opening

export async function buildJaw(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'jaw');
  const root = new THREE.Group();
  const mandG = new THREE.Group(), discR = new THREE.Group(), discL = new THREE.Group();
  for (const g of [mandG, discR, discL]) {
    g.matrixAutoUpdate = false;
    root.add(g);
  }
  for (const [name, m] of parts) {
    if (name === 'mandible' || name.startsWith('lower-')) mandG.add(m);
    else if (name === 'disc-r') discR.add(m);
    else if (name === 'disc-l') discL.add(m);
    else root.add(m);
  }
  const cR = V3(info.condyle_r), cL = V3(info.condyle_l);
  const li = V3(info.lower_incisor_tip), ui = V3(info.upper_incisor_tip);
  const axis0 = cL.clone().sub(cR).normalize();
  // opening turns the chin down
  const axis = li.clone().applyAxisAngle(axis0, 0.05).y < li.y ? axis0 : axis0.clone().multiplyScalar(-1);
  const glideDir = V(0, -Math.sin(SLOPE), Math.cos(SLOPE));
  // stage 58d: the bones and the joint parts named on the model (they move with the jaw)
  const nm = { mand: nameTag(), cond: nameTag('#0d9488'), disc: nameTag('#0d9488'), fossa: nameTag(), emin: nameTag(), temp: nameTag() };
  mandG.add(nm.mand.object, nm.cond.object);
  discR.add(nm.disc.object);
  root.add(nm.fossa.object, nm.emin.object, nm.temp.object);
  nm.mand.set(cR.clone().lerp(V3(info.lower_incisor_tip), 0.55).add(V(0, -0.02, 0)), 'Mandible (lower jaw)');
  nm.cond.set(cR.clone().add(V(-0.004, -0.006, 0)), 'Condyle of the mandible');
  nm.disc.set(cR.clone().add(V(-0.003, 0.007, 0.002)), 'Articular disc');
  nm.fossa.set(V3(info.fossa_roof_r).add(V(0, 0.004, 0)), 'Mandibular fossa (socket)');
  nm.emin.set(V3(info.eminence_r).add(V(0, -0.003, 0.012)), 'Articular eminence (the condyle glides onto it)');
  nm.temp.set(cR.clone().add(V(0, 0.03, -0.01)), 'Temporal bone (skull)');
  const gapTag = tag('#0f766e'), condTag = tag('#7c3aed'), devA = liveArrow('dev', '#dc2626', 0.025);
  root.add(gapTag.object, condTag.object, devA.object);

  let values: PlayValues = { open: 100, side: 'normal', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function update() {
    const k = anim ?? Math.min(1, Math.max(0, Number(values.open ?? 100) / 100));
    const side = String(values.side || 'normal');
    const hidden = values.hideAnswer === true;
    const turn = TURN * k * (side === 'normal' ? 1 : 0.72); // a blocked side also limits the turn (closed lock)
    const g = sm(0.4, 1, k); // the glide starts after the first part of opening
    const gR = GLIDE * g * (side === 'right' ? 0.15 : 1), gL = GLIDE * g * (side === 'left' ? 0.15 : 1);
    const tR = glideDir.clone().multiplyScalar(gR), tL = glideDir.clone().multiplyScalar(gL);
    // the mandible: turn about the condylar axis, then move with the average glide, turned about a vertical axis when
    // one condyle glides less (the chin swings towards that side)
    const yaw = Math.atan2((gL - gR) * Math.cos(SLOPE), cR.distanceTo(cL));
    const m = new THREE.Matrix4().makeTranslation((tR.x + tL.x) / 2, (tR.y + tL.y) / 2, (tR.z + tL.z) / 2)
      .multiply(new THREE.Matrix4().makeRotationY(-yaw))
      .multiply(new THREE.Matrix4().makeRotationAxis(axis, turn * D2R));
    mandG.matrix.copy(m);
    discR.matrix.copy(new THREE.Matrix4().makeTranslation(tR.x * 0.8, tR.y * 0.8, tR.z * 0.8));
    discL.matrix.copy(new THREE.Matrix4().makeTranslation(tL.x * 0.8, tL.y * 0.8, tL.z * 0.8));
    for (const gg of [mandG, discR, discL]) gg.matrixWorldNeedsUpdate = true;
    const liNow = li.clone().applyMatrix4(m);
    const gap = liNow.distanceTo(ui) * 1000;
    const closed = (info.closed_gap_mm as number) || 0;
    const dev = liNow.x * 1000; // + to the patient's left
    gapTag.set(liNow.clone().lerp(ui, 0.5).add(V(0, 0, 0.01)), `Opening ${Math.max(0, gap - closed).toFixed(0)} mm`, !hidden);
    condTag.set(cR.clone().add(tR), g > 0.05 ? 'Condyle and disc glide forwards onto the eminence' : 'Condyle turns in place', !hidden && k > 0.05);
    devA.set(liNow.clone().add(V(0, -0.01, 0.01)), V(dev >= 0 ? 1 : -1, 0, 0), `Chin deviates to the ${dev < 0 ? 'right' : 'left'} ${Math.abs(dev).toFixed(0)} mm`, !hidden && Math.abs(dev) > 1.5);
    const r: Readout[] = [];
    r.push({ label: 'Opening between the incisor tips (measured)', value: `${Math.max(0, gap - closed).toFixed(0)} mm`, tone: side !== 'normal' && k > 0.9 ? 'warn' : undefined });
    r.push({ label: 'Rotation of the mandible', value: `${turn.toFixed(0)}°` });
    r.push({ label: 'Condyle glide right / left', value: `${(gR * 1000).toFixed(0)} / ${(gL * 1000).toFixed(0)} mm` });
    r.push({ label: 'Phase', value: g < 0.05 ? 'Rotation (lower joint, between the condyle and the disc)' : 'Rotation with translation (upper joint: the disc and condyle glide onto the eminence)' });
    r.push({ label: 'Usual maximal opening', value: 'About 40–50 mm (about three fingers' + "'" + ' width)' });
    if (side !== 'normal') r.push({ label: 'Disc displaced without reduction', value: `On the ${side}: that condyle hardly glides, so opening is limited and the chin deviates towards the ${side}`, tone: 'bad' });
    r.push({ label: 'Chin deviation (measured)', value: `${Math.abs(dev).toFixed(1)} mm${Math.abs(dev) > 1.5 ? ` to the ${dev < 0 ? 'right' : 'left'}` : ''}` });
    r.push({ label: 'Condyle radius (fitted)', value: `${((info.condyle_radius as number) * 1000).toFixed(1)} mm` });
    out = r;
  }

  return {
    object: root,
    labels: [gapTag.object, condTag.object, devA.object, ...Object.values(nm).map((t) => t.object)],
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
