// The elbow and forearm on real bones (Z-Anatomy lower humerus, ulna, radius). Spheres were fitted to the capitulum
// and the trochlea (tools/medvr/za_stage55a.py); flexion turns the ulna and radius about the line through their
// centres. Pronation and supination turn the radius about the line from the centre of the radial head to the centre
// of the ulnar head. The model starts in the anatomical position: elbow straight, forearm fully supinated.
// Measured as the bones move: the carrying angle (frontal plane), the crossing of the radius over the ulna.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';
import { elbowRest0 } from './kineElbowRig';

/** Supination from the mid-position in the model's start pose (full supination); pronation = 0 means this. */
const SUP_START = 85;

export async function buildElbow(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'elbow');
  const root = new THREE.Group();
  const forearm = new THREE.Group(), radiusG = new THREE.Group();
  forearm.matrixAutoUpdate = false;
  radiusG.matrixAutoUpdate = false;
  root.add(forearm);
  forearm.add(radiusG);
  for (const [name, m] of parts) {
    if (name === 'humerus') root.add(m);
    else if (name === 'radius') radiusG.add(m);
    else forearm.add(m);
  }
  const flexAx0 = V3(info.flexion_axis).normalize();
  const rest0 = elbowRest0(info); // the bones start about 20° bent; angles here are true angles (stage 60a)
  const rh = V3(info.radial_head), uh = V3(info.ulnar_head), wrist = V3(info.wrist_centre), sty = V3(info.radius_styloid);
  const proAx = uh.clone().sub(rh).normalize();
  const humDown = V3(info.humeral_axis_up).normalize().multiplyScalar(-1);
  // sign the axes: flexion brings the wrist forwards; pronation turns the radial styloid towards the front and middle
  const flexAx = (() => {
    const p = wrist.clone().applyAxisAngle(flexAx0, 0.1);
    return p.z > wrist.z ? flexAx0 : flexAx0.clone().multiplyScalar(-1);
  })();
  const proSign = (() => {
    const p = sty.clone().sub(rh).applyAxisAngle(proAx, 0.2).add(rh);
    return p.x > sty.x ? 1 : -1; // towards medial (+X)
  })();

  const axisTag = tag('#7c3aed', 'measure', 'Flexion axis (purple line)'), noteTag = tag('#0f766e');
  // stage 58d: the bones and landmarks named on the model, and the axis of pronation and supination
  const proAxTag = tag('#ea580c', 'measure', 'Axis of pronation and supination (orange line)');
  const nm = { hum: nameTag(), uln: nameTag(), rad: nameTag(), rhead: nameTag(), uhead: nameTag(), sty: nameTag(), cap: nameTag('#0d9488'), tro: nameTag('#0d9488') };
  root.add(nm.hum.object, nm.cap.object, nm.tro.object, proAxTag.object);
  forearm.add(nm.uln.object, nm.uhead.object);
  radiusG.add(nm.rad.object, nm.rhead.object, nm.sty.object);
  nm.hum.set(humDown.clone().multiplyScalar(-0.06), 'Humerus');
  nm.uln.set(uh.clone().multiplyScalar(0.4).add(V(0.006, 0, -0.008)), 'Ulna (forearm)');
  nm.rad.set(rh.clone().lerp(sty, 0.55), 'Radius (forearm)');
  nm.rhead.set(rh.clone(), 'Radial head');
  nm.uhead.set(uh.clone(), 'Head of the ulna (at the wrist)');
  nm.sty.set(sty.clone(), 'Radial styloid');
  if (info.capitulum_centre) nm.cap.set(V3(info.capitulum_centre), 'Capitulum (meets the radius)');
  if (info.trochlea_centre) nm.tro.set(V3(info.trochlea_centre), 'Trochlea (meets the ulna)');
  const carryA = liveArrow('carry', '#16a34a', 0.03);
  const proA = liveArrow('pro', '#ea580c', 0.022);
  root.add(axisTag.object, noteTag.object, carryA.object, proA.object);
  const axisLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([flexAx.clone().multiplyScalar(-0.05), flexAx.clone().multiplyScalar(0.05)]), new THREE.LineBasicMaterial({ color: '#7c3aed', depthTest: false, transparent: true }));
  const proLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([rh, uh]), new THREE.LineBasicMaterial({ color: '#ea580c', depthTest: false, transparent: true }));
  axisLine.renderOrder = proLine.renderOrder = 11;
  root.add(axisLine);
  forearm.add(proLine);

  let values: PlayValues = { mode: 'flexion', flex: 0, pro: 0, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function pose(flexDeg: number, proDeg: number) {
    const mF = new THREE.Matrix4().makeRotationAxis(flexAx, (flexDeg - rest0) * D2R); // true angle (stage 60a)
    forearm.matrix.copy(mF);
    const mP = new THREE.Matrix4().makeTranslation(rh.x, rh.y, rh.z).multiply(new THREE.Matrix4().makeRotationAxis(proAx, proSign * proDeg * D2R)).multiply(new THREE.Matrix4().makeTranslation(-rh.x, -rh.y, -rh.z));
    radiusG.matrix.copy(mP);
    forearm.matrixWorldNeedsUpdate = radiusG.matrixWorldNeedsUpdate = true;
    const mode = String(values.mode || 'flexion');
    const hidden = values.hideAnswer === true;
    // measured: the angle between the humerus and the forearm in the frontal plane (the carrying angle when straight)
    const fore = uh.clone().applyMatrix4(mF).normalize();
    const frontal = (v: THREE.Vector3) => V(v.x, v.y, 0).normalize();
    const carry = Math.acos(Math.max(-1, Math.min(1, frontal(humDown).dot(frontal(fore))))) / D2R;
    const styNow = sty.clone().applyMatrix4(mP).applyMatrix4(mF);
    const uhNow = uh.clone().applyMatrix4(mF);
    const cross = styNow.distanceTo(uhNow) * 1000;
    const sup = SUP_START - proDeg;
    axisTag.set(flexAx.clone().multiplyScalar(0.05), 'Flexion axis (through the capitulum and trochlea)', !hidden && mode === 'flexion');
    carryA.set(uhNow.clone().add(V(0, 0.02, 0.01)), V(-1, 0, 0), `Carrying angle: ${carry.toFixed(0)}°`, !hidden && mode === 'flexion' && flexDeg < 20);
    proA.set(styNow.clone().add(V(0, 0.012, 0)), V(proSign, 0, 0.6), sup >= 0 ? `Supination ${Math.round(sup)}°` : `Pronation ${Math.round(-sup)}°`, !hidden && mode === 'forearm' && Math.abs(proDeg) > 2);
    proAxTag.set(rh.clone().lerp(uh, 0.7).applyMatrix4(mF), 'Axis of pronation and supination (radial head to ulnar head)', !hidden && mode === 'forearm');
    noteTag.set(rh.clone().applyMatrix4(mF).add(V(-0.02, 0, 0)), mode === 'forearm' ? 'Radial head spins in the annular ligament' : '', !hidden && mode === 'forearm');

    const r: Readout[] = [];
    if (mode === 'flexion') {
      r.push({ label: 'Elbow flexion', value: `${Math.round(flexDeg)}°` });
      r.push({ label: 'Carrying angle (frontal plane, measured)', value: `${carry.toFixed(1)}°${flexDeg > 60 ? ' (hidden by flexion)' : ''}` });
      r.push({ label: 'Usually quoted carrying angle', value: 'About 10–15° (often more in women); this skeleton measures about 3°' });
      r.push({ label: 'Capitulum / trochlea radius (fitted)', value: `${(info.capitulum_radius * 1000).toFixed(1)} / ${(info.trochlea_radius * 1000).toFixed(1)} mm` });
      r.push({ label: 'Joint type', value: 'Hinge (humeroulnar): one degree of freedom' });
    } else {
      r.push({ label: 'Forearm', value: sup >= 0 ? `${Math.round(sup)}° of supination` : `${Math.round(-sup)}° of pronation` });
      r.push({ label: 'Elbow flexion', value: `${Math.round(flexDeg)}°` });
      r.push({ label: 'Radial styloid to ulnar head (measured)', value: `${cross.toFixed(0)} mm` });
      r.push({ label: 'Axis', value: 'From the centre of the radial head to the centre of the ulnar head' });
      r.push({ label: 'Joints moving', value: 'Proximal and distal radioulnar joints (pivot): one degree of freedom' });
      r.push({ label: 'Usual range', value: 'About 80° of pronation and 80–90° of supination from the mid-position' });
      if (flexDeg < 20) r.push({ label: 'Note', value: 'With the elbow straight, shoulder rotation adds to what looks like forearm rotation: test with the elbow bent to 90°', tone: 'warn' });
    }
    out = r;
  }

  const apply = () => {
    const mode = String(values.mode || 'flexion');
    if (anim !== undefined) {
      if (mode === 'flexion') pose(anim * 140, Number(values.pro) || 0);
      else pose(Number(values.flex) || 0, anim * 165);
      return;
    }
    pose(Number(values.flex) || 0, Number(values.pro) || 0);
  };

  return {
    object: root,
    labels: [axisTag.object, noteTag.object, carryA.object, proA.object, proAxTag.object, ...Object.values(nm).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      apply();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      apply();
    },
    readouts: () => out,
  };
}
