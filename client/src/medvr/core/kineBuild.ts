// Body build (stage 63b): height, body mass and BMI for the whole-skeleton views.
//   bodyOutline(rig)   a pale, see-through outline of the body around the atlas skeleton (simplified: capsules and
//                      ellipsoids hung on the rig's bone groups, so it follows every pose). It widens with BMI: the
//                      limbs and chest a little, the belly and hips most.
//   buildGait(bmi)     how walking changes with body build, from published comparisons of adults with obesity and
//                      adults of typical weight (Spyropoulos et al. 1991; DeVita and Hortobágyi 2003; Browning and Kram
//                      2007; Lai et al. 2008): slower, shorter steps, wider steps, longer stance and double support, arms
//                      held further out, more side-to-side sway. Values between BMI 22 and 40 are blended (a teaching
//                      approximation of those studies).
//   heightScale        the skeleton is scaled to the height chosen (this skeleton stands about 1.75 m tall).

import * as THREE from 'three';
import { applyDofs, type Rig } from './kineBody';
import { V } from './kineJointParts';
import { zeroDofs } from './kineRigTools';
import { nameTag } from './kineMarks';

export const BMI_REF = 22;
export const bmiOf = (massKg: number, heightCm: number) => massKg / (heightCm / 100) ** 2;
export const bmiWords = (b: number) => (b < 18.5 ? 'underweight' : b < 25 ? 'healthy weight' : b < 30 ? 'overweight' : b < 35 ? 'obesity class I' : b < 40 ? 'obesity class II' : 'obesity class III');

/** Gait changes with body build (0 at BMI 22 or less, 1 at BMI 40 or more). */
export function buildGait(bmi: number) {
  const k = Math.min(1, Math.max(0, (bmi - BMI_REF) / 18));
  return {
    k,
    speed: 1 - 0.18 * k, // comfortable speed about 1.35 → 1.1 m/s (from shorter steps and a slightly lower cadence)
    step: 1 - 0.1 * k, // step length shorter
    widthAdd: 0.05 * k, // step width wider by up to about 5 cm
    stance: 0.6 + 0.045 * k, // stance share of the cycle 60% → about 64.5%
    armAbd: 14 * k, // arms held out from the wider trunk
    sway: 1 + 0.8 * k, // side-to-side sway of the trunk
  };
}

/** The height of this skeleton (vertex to floor), standing at rest, in metres. */
export function rigHeight(rig: Rig) {
  const saved = rig.root.position.clone();
  applyDofs(rig, zeroDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const top = rig.root.worldToLocal(rig.vertex.getWorldPosition(V())).y;
  rig.root.position.copy(saved);
  rig.root.updateMatrixWorld(true);
  return top - rig.floorY;
}

type Part = { mesh: THREE.Mesh; base: THREE.Vector3; grow: [number, number, number] };

/** A see-through outline of the body that follows the skeleton's pose. setBuild(bmi) widens it. */
export function bodyOutline(rig: Rig) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.2, depthWrite: false, roughness: 0.9 });
  const parts: Part[] = [];
  // rest pose, root at the origin: landmarks in the root's frame, then into each host group's own frame
  const saved = rig.root.position.clone();
  applyDofs(rig, zeroDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const W = (o: THREE.Object3D) => o.getWorldPosition(V());
  const local = (host: THREE.Object3D, p: THREE.Vector3) => host.worldToLocal(p.clone());
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  /** an ellipsoid on a host bone group, centred at world point c, radii r (x across, y up, z front-back); grow: powers of the BMI ratio */
  const ell = (host: THREE.Object3D, c: THREE.Vector3, r: [number, number, number], grow: [number, number, number]) => {
    const m = new THREE.Mesh(sphere, mat);
    m.renderOrder = 2;
    m.position.copy(local(host, c));
    m.scale.set(...r);
    host.add(m);
    parts.push({ mesh: m, base: V(...r), grow });
  };
  /** a tapered limb from world a to world b (radii ra at a, rb at b), as a cone with round ends */
  const limb = (host: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, g: number) => {
    const A = local(host, a), B = local(host, b);
    const len = A.distanceTo(B);
    const grp = new THREE.Group();
    grp.position.copy(A).lerp(B, 0.5);
    grp.quaternion.setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
    const body = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, len, 20, 1, true), mat);
    const capA = new THREE.Mesh(sphere, mat), capB = new THREE.Mesh(sphere, mat);
    capA.position.set(0, -len / 2, 0); capA.scale.setScalar(ra);
    capB.position.set(0, len / 2, 0); capB.scale.setScalar(rb);
    for (const m of [body, capA, capB]) { m.renderOrder = 2; grp.add(m); }
    host.add(grp);
    // the limb thickens across its length (x and z of the group), not along it
    parts.push({ mesh: grp as unknown as THREE.Mesh, base: V(1, 1, 1), grow: [g, 0, g] });
  };
  const lv = rig.level;
  const ear = rig.root.localToWorld(rig.marks.ear.clone());
  const vtx = W(rig.vertex);
  // head and neck
  ell(rig.skull, V(0, (ear.y + vtx.y) / 2 - 0.035, ear.z + 0.02), [0.078, 0.112, 0.1], [0, 0, 0]);
  limb(lv.C4, W(lv.C7).add(V(0, 0, 0.03)), W(lv.C2).add(V(0, 0, 0.03)), 0.058, 0.052, 0.4);
  // trunk: chest, belly, hips and buttocks
  ell(lv.T7, W(lv.T7).add(V(0, -0.01, 0.085)), [0.155, 0.175, 0.105], [0.45, 0.1, 0.45]);
  ell(lv.L3, W(lv.L3).add(V(0, 0.0, 0.075)), [0.145, 0.12, 0.1], [0.7, 0.35, 1.05]);
  const hipMid = W(rig.legs[0].thigh).lerp(W(rig.legs[1].thigh), 0.5);
  ell(rig.pelvis, hipMid.clone().add(V(0, 0.035, -0.015)), [0.175, 0.115, 0.125], [0.6, 0.2, 0.6]);
  // limbs
  for (const Lg of rig.legs) {
    limb(Lg.thigh, W(Lg.thigh), W(Lg.shank), 0.078, 0.052, 0.5);
    limb(Lg.shank, W(Lg.shank), W(Lg.foot), 0.05, 0.034, 0.45);
    const heel = W(Lg.heel), tip = W(Lg.tip);
    ell(Lg.foot, heel.clone().lerp(tip, 0.45).add(V(0, 0.02, 0)), [0.045, 0.032, tip.distanceTo(heel) / 2 + 0.01], [0.1, 0.1, 0]);
  }
  for (const A of rig.arms) {
    limb(A.arm, W(A.arm), W(A.fore), 0.048, 0.037, 0.5);
    limb(A.fore, W(A.fore), W(A.hand), 0.037, 0.027, 0.4);
    const h = W(A.hand), e = W(A.fore);
    ell(A.hand, h.clone().add(h.clone().sub(e).normalize().multiplyScalar(0.07)), [0.04, 0.085, 0.022], [0.15, 0, 0.15]);
  }
  rig.root.position.copy(saved);
  rig.root.updateMatrixWorld(true);

  let visible = true;
  // its name, placed in front of the belly; the builder adds tag.object to its scene and to its labels
  const tag = nameTag();
  return {
    tag,
    /** Place the name in the frame of the tag's parent (call after posing). */
    updateTag() {
      const parent = tag.object.parent;
      if (!visible || !parent) { tag.set(V(), '', false); return; }
      parent.updateMatrixWorld(true);
      tag.set(parent.worldToLocal(rig.level.L3.localToWorld(V(0.12, 0, 0.16))), 'Body outline (simplified): wider with a higher BMI', true);
    },
    /** For views whose controls carry the body build: show it and size it from the values (height, mass, outline). */
    fromValues(values: Record<string, unknown>) {
      if (values.outline === undefined) { this.setVisible(false); return; }
      this.setVisible(values.outline === true);
      this.setBuild(bmiOf(Number(values.mass ?? 70), Number(values.height ?? values.stature ?? 175)));
    },
    setBuild(bmi: number) {
      const f = Math.max(0.75, bmi / BMI_REF);
      for (const p of parts) p.mesh.scale.set(p.base.x * f ** p.grow[0], p.base.y * f ** p.grow[1], p.base.z * f ** p.grow[2]);
    },
    setVisible(on: boolean) {
      visible = on;
      for (const p of parts) p.mesh.visible = on;
    },
    get visible() { return visible; },
  };
}
