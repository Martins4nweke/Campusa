// The talocrural (ankle) joint on real bones: Z-Anatomy distal tibia and fibula, talus and calcaneus. The talar
// trochlea was fitted with a circle in side view (radius about 19 mm); the joint turns about the ankle axis through the
// tips of the two malleoli (tilted about 21 degrees on these bones), placed through the centre of that circle.
// Foot free (open chain): the convex talus rolls one way and slides the other on the concave mortise.
// Foot on the ground (closed chain): the concave mortise rolls and slides the same way on the talus.
// Mobilisation: the talus glided backwards on the tibia (or the tibia forwards on the talus) to restore dorsiflexion.
// The amount of glide available is a teaching value; the roll and slide lengths are measured on these bones.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, FIXED, LOST, MOVING, ROLL, SLIDE, Trail, V, V3, dot, liveArrow, loadJoint, mm, seeThrough, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

export async function buildAnkle(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'ankle');
  const root = new THREE.Group();
  const legG = new THREE.Group(), footG = new THREE.Group();
  for (const g of [legG, footG]) {
    g.matrixAutoUpdate = false;
    root.add(g);
  }
  const legMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (name === 'tibia' || name === 'fibula') {
      legG.add(m);
      legMeshes.push(m);
    } else footG.add(m);
  }
  const axis = V3(info.axis).normalize(); // points medially (and up and forwards)
  const R: number = info.trochlea_radius;
  const top = V(0, R, 0); // contact at rest: the top of the trochlea under the plafond
  const roomFront = (info.plafond_anterior_z as number) - 0; // room in front of the contact on the plafond
  const tilt: number = info.axis_tilt_deg;

  const dMov = dot(MOVING), dFix = dot(FIXED, 0.0019);
  const trMov = new Trail(MOVING), trFix = new Trail(FIXED);
  footG.add(dMov, trMov.mesh);
  legG.add(dFix, trFix.mesh);
  const rollA = liveArrow('roll', ROLL, 0.018), slideA = liveArrow('slide', SLIDE, 0.018), glideA = liveArrow('glide', '#ea580c', 0.026);
  const axisTag = tag('#7c3aed', 'measure', 'Ankle axis (purple line)'), warnTag = tag(LOST), noteTag = tag('#0f766e');
  root.add(rollA.object, slideA.object, glideA.object, axisTag.object, warnTag.object, noteTag.object);
  const axisLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([axis.clone().multiplyScalar(-0.06), axis.clone().multiplyScalar(0.06)]), new THREE.LineBasicMaterial({ color: '#7c3aed', depthTest: false, transparent: true }));
  axisLine.renderOrder = 11;
  root.add(axisLine);
  // stage 58d: the bones and the joint surfaces named on the model
  const nm = { tib: nameTag(), fib: nameTag(), plaf: nameTag('#0d9488'), talus: nameTag('#0d9488'), mm: nameTag(), lm: nameTag(), calc: nameTag() };
  legG.add(nm.tib.object, nm.fib.object, nm.plaf.object, nm.mm.object, nm.lm.object);
  footG.add(nm.talus.object, nm.calc.object);
  nm.tib.set(V(0.004, 0.07, 0), 'Tibia');
  nm.fib.set(V3(info.lateral_malleolus).add(V(-0.004, 0.06, -0.004)), 'Fibula');
  nm.plaf.set(V(0, R + 0.004, 0.006), 'Tibial plafond: roof of the mortise (concave)');
  nm.mm.set(V3(info.medial_malleolus), 'Medial malleolus (tibia)');
  nm.lm.set(V3(info.lateral_malleolus), 'Lateral malleolus (fibula)');
  nm.talus.set(V(0, R * 0.55, -0.01), 'Trochlea of the talus (convex)');
  nm.calc.set(V(0, -0.035, -0.035), 'Calcaneus');

  let values: PlayValues = { mover: 'talus', angle: 0, slide: true, through: true, glide: 0, mode: 'arthro', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const GLIDE_MAX = 0.004; // metres of posterior talar glide at 100% (teaching value)

  function pose(angleDeg: number) {
    const th = angleDeg * D2R; // + dorsiflexion
    const lost = values.slide === false;
    const mode = String(values.mode || 'arthro');
    const glide = mode === 'glide' ? (anim ?? Math.min(1, Math.max(0, Number(values.glide ?? 0) / 100))) * GLIDE_MAX : 0;
    // the talus relative to the tibia: a turn about the axis through the trochlear centre; with the slide lost the
    // talus also rolls forwards (R x angle) until it meets the front of the mortise
    const fwd = V(0, 0, 1);
    let roll = R * th; // + forwards in dorsiflexion
    let blocked = false;
    if (lost && roll > roomFront * 0.6) {
      roll = roomFront * 0.6;
      blocked = true;
    }
    const tLost = lost ? fwd.clone().multiplyScalar(roll) : V();
    const tGlide = fwd.clone().multiplyScalar(-glide); // mobilisation: the talus backwards on the tibia
    const m = new THREE.Matrix4().makeTranslation(tLost.x + tGlide.x, tLost.y + tGlide.y, tLost.z + tGlide.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, -th));
    const tibiaMoves = values.mover === 'tibia';
    if (tibiaMoves) {
      footG.matrix.identity();
      legG.matrix.copy(m.clone().invert());
    } else {
      legG.matrix.identity();
      footG.matrix.copy(m);
    }
    for (const g of [legG, footG]) g.matrixWorldNeedsUpdate = true;
    seeThrough(legMeshes, values.through === true, 0.35);

    const hidden = values.hideAnswer === true;
    // contact on the tibia (moves only if the slide is lost or during a glide) and on the talus (new points meet it)
    dFix.position.copy(top).add(tLost).add(tGlide);
    trFix.set(lost && Math.abs(roll) > 0.0005 ? Array.from({ length: 12 }, (_, i) => top.clone().add(fwd.clone().multiplyScalar((roll * i) / 11))) : []);
    const onTalus = (a: number) => top.clone().applyAxisAngle(axis, a);
    dMov.position.copy(onTalus(th));
    trMov.set(Math.abs(th) > 0.02 ? Array.from({ length: 16 }, (_, i) => onTalus((th * i) / 15)) : []);
    for (const o of [dMov, dFix, trMov.mesh, trFix.mesh]) o.visible = !hidden;

    const W = (p: THREE.Vector3) => (tibiaMoves ? p.clone() : p.clone().applyMatrix4(m));
    const contactW = tibiaMoves ? top.clone().applyMatrix4(m.clone().invert()).add(V(0, 0, 0)) : top.clone().add(tLost).add(tGlide);
    const moving = Math.abs(angleDeg) > 1.5 && !hidden && mode === 'arthro';
    const df = angleDeg >= 0;
    const rollLen = Math.abs(R * th);
    if (tibiaMoves) {
      // concave on convex: the tibia rolls and slides the same way (forwards in dorsiflexion)
      const dir = df ? fwd : fwd.clone().multiplyScalar(-1);
      rollA.set(contactW.clone().add(V(0, 0.004, 0)), dir, `Tibia rolls ${df ? 'forwards' : 'backwards'} ${mm(rollLen)} mm`, moving);
      slideA.set(contactW.clone().add(V(0, 0.009, 0)), dir, `Tibia slides ${df ? 'forwards' : 'backwards'} ${mm(rollLen)} mm`, moving && !lost);
    } else {
      // convex on concave: the talus rolls forwards and slides backwards in dorsiflexion
      const dir = df ? fwd : fwd.clone().multiplyScalar(-1);
      rollA.set(contactW.clone().add(V(0, -0.004, 0)), dir, `Talus rolls ${df ? 'forwards' : 'backwards'} ${mm(rollLen)} mm`, moving);
      slideA.set(contactW.clone().add(V(0, -0.009, 0)), dir.clone().multiplyScalar(-1), `Talus slides ${df ? 'backwards' : 'forwards'} ${mm(rollLen)} mm`, moving && !lost);
    }
    if (mode === 'glide' && !hidden) {
      glideA.set(W(V(0, -0.012, 0.03)), tibiaMoves ? fwd : fwd.clone().multiplyScalar(-1), tibiaMoves ? `Tibia glided forwards on the talus: ${mm(glide)} mm` : `Talus glided backwards: ${mm(glide)} mm`, glide > 0.0002);
    } else glideA.set(V(), V(), '', false);
    axisTag.set(axis.clone().multiplyScalar(0.06), `Ankle axis (through the malleoli, tilted ${Math.round(tilt)}°)`, !hidden);
    warnTag.set(contactW.clone().add(V(0, 0.006, 0.01)), 'The talus jams against the front of the mortise', lost && blocked && !hidden);
    noteTag.set(W(V(0, -0.03, 0.04)), mode === 'glide' ? 'Posterior glide of the talus restores dorsiflexion' : '', mode === 'glide' && !hidden);

    const r: Readout[] = [];
    if (mode === 'glide') {
      r.push({ label: 'Movement to restore', value: 'Dorsiflexion' });
      r.push({ label: 'Glide (talus on the tibia)', value: `${mm(glide)} mm backwards (posteriorly)` });
      r.push({ label: 'Why backwards', value: 'In dorsiflexion the convex talus rolls forwards and slides backwards on the mortise, so the backward slide is the part that is lost in a stiff ankle' });
      r.push({ label: 'Foot on the ground (closed chain)', value: 'The same: the tibia is glided forwards on the talus (e.g. a weight-bearing lunge with the tibia moved forwards)' });
      r.push({ label: 'Treatment plane', value: 'The glide runs parallel to the surface of the plafond' });
    }
    r.push({ label: df ? 'Dorsiflexion' : 'Plantarflexion', value: `${Math.abs(Math.round(angleDeg))}°` });
    r.push({ label: 'Bone that moves', value: tibiaMoves ? 'Tibia on a fixed foot (e.g. squatting, lunging)' : 'Talus and foot on a fixed tibia (foot free)' });
    if (mode === 'arthro') {
      r.push({ label: tibiaMoves ? 'Tibia roll / slide' : 'Talus roll / slide', value: lost ? `${mm(rollLen)} / lost` : `${mm(rollLen)} / ${mm(rollLen)} mm`, tone: lost ? 'bad' : undefined });
      r.push({ label: 'Direction', value: tibiaMoves ? 'Same way (concave on convex)' : 'Opposite ways (convex on concave)' });
      if (lost) r.push({ label: 'Contact on the tibia moved', value: `${mm(roll)} mm${blocked ? ': stopped at the front of the mortise' : ''}`, tone: 'bad' });
    }
    r.push({ label: 'Radius of the talar trochlea (fitted)', value: `${(R * 1000).toFixed(1)} mm` });
    r.push({ label: 'Tilt of the ankle axis (measured)', value: `${Math.round(tilt)}° from horizontal: dorsiflexion also turns the foot slightly outwards` });
    out = r;
  }

  return {
    object: root,
    labels: [rollA.object, slideA.object, glideA.object, axisTag.object, warnTag.object, noteTag.object, ...Object.values(nm).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      pose(Number(values.angle) || 0);
    },
    animate(t) {
      if (t <= 0) {
        anim = undefined;
        return pose(Number(values.angle) || 0);
      }
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      if (String(values.mode) === 'glide') {
        anim = k;
        return pose(Number(values.angle) || 0);
      }
      pose(-40 + k * 60);
    },
    readouts: () => out,
  };
}
