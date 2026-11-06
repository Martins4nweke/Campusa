// Crutch walking (stage 62), on the atlas skeleton (Z-Anatomy bones posed through the kineBody.ts rig) with two elbow
// (forearm) crutches. The right leg is the affected leg throughout.
//   mode 'gait'    the crutch gait patterns: four-point, two-point, three-point (non-weight-bearing and partial
//                  weight-bearing), swing-to and swing-through. Each pattern is a sequence of moves of the crutches and
//                  feet; the legs reach their feet (leg IK on the bones), the hands reach the handgrips, and the body's
//                  weight is shared between the points on the floor by statics (kineRigTools.shareWeight).
//   mode 'pwb'     partial weight bearing: standing in the three-point position with the affected foot on a scale;
//                  the slider sets how much weight it takes, and the good leg and the crutches take the rest.
//   mode 'stairs'  stairs with crutches: up with the good leg first, down with the crutches and affected leg first.
// Teaching values (said on screen): the length of each move, the crutch tip positions, the stairs (rise 17 cm, going
// 28 cm). Sources: Pierson and Fairchild 2013; Kisner and Colby 2018; O'Sullivan et al. 2019; Li et al. 2001.

import * as THREE from 'three';
import { bodyOutline } from './kineBuild';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { measureLine, muscleBand, nameTag } from './kineMarks';
import { rigTools, shareWeight } from './kineRigTools';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

type Item = 'cL' | 'cR' | 'fL' | 'fR';
const ITEMS: Item[] = ['cL', 'cR', 'fL', 'fR'];
const ITEM_NAME: Record<Item, string> = { cL: 'Left crutch', cR: 'Right crutch', fL: 'Left (good) foot', fR: 'Right (affected) foot' };

interface Pattern { name: string; moves: Item[][]; z0: Record<Item, number>; nwb?: boolean; pwb?: boolean; seq: string; who: string; points: string }
export const PATTERNS: Record<string, Pattern> = {
  four: { name: 'Four-point gait', moves: [['cL'], ['fR'], ['cR'], ['fL']], z0: { cL: 0.17, fR: 0.0, cR: 0.37, fL: 0.2 },
    seq: 'Left crutch → right foot → right crutch → left foot', who: 'Weakness or poor balance in both legs (e.g. arthritis, cerebral palsy); slow but the most stable', points: 'Three points on the floor at every moment' },
  two: { name: 'Two-point gait', moves: [['cL', 'fR'], ['cR', 'fL']], z0: { cL: 0.17, fR: 0.0, cR: 0.37, fL: 0.2 },
    seq: 'Left crutch and right foot together → right crutch and left foot together', who: 'The same people once balance improves; faster, close to normal walking with arm swing', points: 'Two points on the floor while the others move' },
  three: { name: 'Three-point gait, non-weight-bearing', moves: [['cL', 'cR'], ['fL']], z0: { cL: 0.15, cR: 0.15, fL: 0.25, fR: 0 }, nwb: true,
    seq: 'Both crutches forward → the good (left) leg steps through; the right leg is held off the floor', who: 'One leg may take no weight (e.g. a fracture or surgery of the right leg)', points: 'The two crutches and the good foot' },
  pwb: { name: 'Three-point gait, partial weight-bearing', moves: [['cL', 'cR', 'fR'], ['fL']], z0: { cL: 0.15, cR: 0.15, fR: 0.08, fL: 0.25 }, pwb: true,
    seq: 'Both crutches and the right (affected) foot together → the good (left) leg steps through', who: 'One leg may take part of the weight (e.g. after a fracture is healing or a joint replacement)', points: 'Both crutches and the affected foot share the weight, then the good foot steps' },
  swingto: { name: 'Swing-to gait', moves: [['cL', 'cR'], ['fL', 'fR']], z0: { cL: 0.27, cR: 0.27, fL: 0.08, fR: 0.08 },
    seq: 'Both crutches forward → lift the body on the arms and swing both legs to just behind the crutches', who: 'Both legs weak or paralysed (e.g. spinal cord injury with braces); slow and steady', points: 'Two crutches while the legs swing' },
  swingthrough: { name: 'Swing-through gait', moves: [['cL', 'cR'], ['fL', 'fR']], z0: { cL: 0.12, cR: 0.12, fL: 0.3, fR: 0.3 },
    seq: 'Both crutches forward → lift the body on the arms and swing both legs through to land in front of the crutches', who: 'Strong arms and trunk with both legs weak (e.g. spinal cord injury); the fastest pattern, needs the most skill and strength', points: 'Two crutches while the legs swing' },
};
const ORDER = 'From most stable and slowest to fastest: four-point, two-point, three-point, swing-to, swing-through';
const STEP_D = 0.4; // how far each crutch or foot moves in one cycle (teaching value)
const RISE = 0.17, GOING = 0.28;
const FRONT_TURN = Math.atan2(-2.7, 2.1); // turns the walker to face the camera of the crutch views

export async function buildCrutch(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'gait');
  const root = new THREE.Group();
  const holder = new THREE.Group();
  root.add(holder);
  holder.add(rig.root);
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));
  const T = rigTools(rig, wp);
  const labels: THREE.Object3D[] = [];
  const outline = bodyOutline(rig); // stage 63b: the see-through outline, in views with the body build controls
  outline.setVisible(false);
  holder.add(outline.tag.object);
  labels.push(outline.tag.object);
  const F0 = rig.floorY;
  const R = rig.legs[0], L = rig.legs[1];

  // floor (or stairs)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 4), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  holder.add(floor);
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const steps = Array.from({ length: 9 }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, GOING), stepMat);
    m.visible = false;
    holder.add(m);
    return m;
  });
  // the scale under the affected foot (partial weight bearing)
  const scale = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.3), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }));
  scale.visible = false;
  holder.add(scale);
  // crutches: a shaft from the tip to the handgrip, an upper piece to the forearm cuff, the handgrip, the cuff
  const cMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.6 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const tube = (r: number, m = cMat) => { const x = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), m); holder.add(x); return x; };
  const setTube = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    m.visible = true;
    m.position.copy(a).lerp(b, 0.5);
    m.scale.set(1, Math.max(1e-4, a.distanceTo(b)), 1);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  };
  const crutch = [0, 1].map(() => ({ shaft: tube(0.011), upper: tube(0.009), grip: tube(0.012, tipMat), tip: tube(0.016, tipMat), cuff: (() => { const t = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 8, 20, Math.PI * 1.3), cMat); holder.add(t); return t; })() }));
  // the base of support: the outline through the points on the floor
  const bosGeo = new THREE.BufferGeometry();
  bosGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
  const bos = new THREE.LineLoop(bosGeo, new THREE.LineBasicMaterial({ color: 0x22d3ee, depthTest: false, transparent: true }));
  bos.renderOrder = 11;
  bos.frustumCulled = false;
  holder.add(bos);
  const bosTag = tag('#0891b2', 'measure', 'Base of support (the points on the floor)');
  holder.add(bosTag.object);
  labels.push(bosTag.object);
  // forces
  const arrows = { fL: forceArrow('#16a34a', 0.006), fR: forceArrow('#dc2626', 0.006), cL: forceArrow('#2563eb', 0.005), cR: forceArrow('#7c3aed', 0.005), w: forceArrow('#334155', 0.006) };
  for (const a of Object.values(arrows)) { holder.add(a.object, a.label); labels.push(a.label); }
  const cogBall = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: 0xef4444, depthTest: false, transparent: true }));
  cogBall.renderOrder = 12;
  holder.add(cogBall);
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const t of names) { holder.add(t.object); labels.push(t.object); }
  const moving = tag('#b45309');
  const note = tag('#334155');
  for (const t of [moving, note]) { holder.add(t.object); labels.push(t.object); }
  const allow = measureLine('#0f766e', 'Weight allowed on the leg');
  holder.add(allow.object, allow.label);
  labels.push(allow.label);
  const tri = muscleBand('#b91c1c', 0.014), lat = muscleBand('#9f1239', 0.02);
  for (const b of [tri, lat]) { holder.add(b.object, b.label); labels.push(b.label); }

  let values: PlayValues = { mode, pattern: 'four', phase: 0, load: 30, rx: 'pwb', mass: 70, dir: 'up', view: 'oblique', ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };

  // the standing pose: where the ankles and hands are
  const d0 = newDofs();
  applyDofs(rig, d0);
  T.placePelvis(V(0, F0 + T.hipH, 0));
  const ankX = [wp(R.foot).x, wp(L.foot).x];
  const crutchX = [ankX[0] - 0.17, ankX[1] + 0.17];
  const LC = T.handRestY - F0 + 0.02; // crutch length to the handgrip: about wrist height, standing (teaching value)

  interface Pose { d: Dofs; tips: THREE.Vector3[]; feet: (THREE.Vector3 | undefined)[]; onFloor: Record<Item, boolean>; movingNow: Item[]; grips: THREE.Vector3[] }

  /** Pose the body from the positions of the four items. y values: the height of the surface under each. */
  function poseFrom(z: Record<Item, number>, lift: Record<Item, number>, surf: Record<Item, number>, held: boolean, lean: number, uMove: Partial<Record<Item, number>> = {}, shiftX = 0): Pose {
    const d = newDofs();
    d.trunkTarget = lean;
    d.tilt = 4;
    const feetZ = held ? [z.fL] : [z.fL, z.fR];
    const fMean = feetZ.reduce((a, b) => a + b, 0) / feetZ.length;
    const cMean = (z.cL + z.cR) / 2;
    const pz = 0.6 * fMean + 0.4 * (cMean - 0.18) + 0.02;
    const Lmax = 0.996 * (T.lt + T.ls);
    const ankT: THREE.Vector3[] = [V(ankX[0], surf.fR + T.ankleH + lift.fR, z.fR), V(ankX[1], surf.fL + T.ankleH + lift.fL, z.fL)];
    let py = Infinity;
    for (let i = 0; i < 2; i++) {
      if (i === 0 && held) continue;
      const a = ankT[i];
      // a planted foot holds the pelvis down to where the leg reaches; a swinging foot only as it comes down to land
      const u = uMove[i === 0 ? 'fR' : 'fL'];
      const w = u === undefined ? 1 : smooth((u - 0.55) / 0.45);
      const free = (i === 0 ? surf.fR : surf.fL) + T.hipH - 0.005;
      py = Math.min(py, free + w * (a.y + Math.sqrt(Math.max(0, Lmax * Lmax - (a.z - pz) ** 2)) - free));
    }
    py = Math.min(py, Math.max(surf.fL, held ? surf.fL : surf.fR) + T.hipH - 0.005);
    // while no foot carries weight the arms lift the body a little (shoulder depressors, elbows straightening)
    const footFree = (held || uMove.fR !== undefined) && uMove.fL !== undefined;
    if (footFree) py += 0.035 * Math.sin(Math.PI * Math.min(uMove.fL ?? 0, 1));
    applyDofs(rig, d);
    T.placePelvis(V(shiftX, py, pz));
    if (held) ankT[0] = V(ankX[0], py - 0.86 * (T.lt + T.ls), pz - 0.06);
    T.legIK(d, 0, ankT[0], held ? -15 : lift.fR > 0.005 ? -8 : 0);
    T.legIK(d, 1, ankT[1], lift.fL > 0.005 ? -8 : 0);
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
    // crutch tips and the hands on the handgrips
    const tips = [V(crutchX[0], surf.cR + lift.cR, z.cR), V(crutchX[1], surf.cL + lift.cL, z.cL)];
    const grips: THREE.Vector3[] = [];
    for (let i = 0; i < 2; i++) {
      const S = wp(rig.arms[i].arm);
      const dir = S.clone().sub(tips[i]).normalize();
      const g = tips[i].clone().addScaledVector(dir, LC);
      grips.push(g);
      T.reach(d, i as 0 | 1, g.clone().addScaledVector(dir, 0.045).add(V(0, 0, -0.02)), 0);
    }
    const onFloor = { cL: lift.cL < 0.002, cR: lift.cR < 0.002, fL: lift.fL < 0.002, fR: !held && lift.fR < 0.002 };
    return { d, tips, feet: [held ? undefined : ankT[0], ankT[1]], onFloor, movingNow: ITEMS.filter((k) => lift[k] >= 0.002 || false), grips };
  }

  /** Item positions in a pattern at cycle fraction ph (0..1). */
  function patternAt(p: Pattern, ph: number) {
    const k = p.moves.length;
    const z = { ...p.z0 } as Record<Item, number>;
    const lift: Record<Item, number> = { cL: 0, cR: 0, fL: 0, fR: 0 };
    const uMove: Partial<Record<Item, number>> = {};
    const now: Item[] = [];
    for (let m = 0; m < k; m++) {
      const u = clamp((ph * k - m - 0.1) / 0.8, 0, 1); // each move takes the middle 80% of its slot
      for (const it of p.moves[m]) {
        z[it] += STEP_D * smooth(u);
        const lh = it[0] === 'c' ? 0.07 : 0.04;
        lift[it] = u > 0 && u < 1 ? lh * Math.sin(Math.PI * u) : 0;
        if (u > 0 && u < 1) { now.push(it); uMove[it] = u; }
      }
    }
    // walk in place: everything slides back as the person moves forward
    const back = STEP_D * ph + (p.z0.fL + (p.nwb ? p.z0.fL : p.z0.fR)) / 2;
    for (const it of ITEMS) z[it] -= back;
    return { z, lift, now, uMove };
  }

  const zero: Record<Item, number> = { cL: 0, cR: 0, fL: 0, fR: 0 };
  const flat = (y: number): Record<Item, number> => ({ cL: y, cR: y, fL: y, fR: y });

  /** Contact points and weights; fixedR: the force on the affected foot when prescribed. */
  function forces(P: Pose, mass: number, fixedR?: number) {
    const W = mass * G;
    const c = T.cog();
    const pts: THREE.Vector2[] = [], ids: Item[] = [], wts: number[] = [], fix: (number | undefined)[] = [];
    const fm = T.footMid;
    if (P.onFloor.fL && P.feet[1]) { const f = P.feet[1].clone().add(fm); pts.push(new THREE.Vector2(f.x, f.z)); ids.push('fL'); wts.push(1); fix.push(undefined); }
    if (P.onFloor.fR && P.feet[0]) { const f = P.feet[0].clone().add(fm); pts.push(new THREE.Vector2(f.x, f.z)); ids.push('fR'); wts.push(1); fix.push(fixedR !== undefined ? Math.min(fixedR, W) : undefined); }
    if (P.onFloor.cL) { pts.push(new THREE.Vector2(P.tips[1].x, P.tips[1].z)); ids.push('cL'); wts.push(4); fix.push(undefined); }
    if (P.onFloor.cR) { pts.push(new THREE.Vector2(P.tips[0].x, P.tips[0].z)); ids.push('cR'); wts.push(4); fix.push(undefined); }
    const s = shareWeight(pts, new THREE.Vector2(c.x, c.z), W, wts, fix);
    const Fm: Record<Item, number> = { ...zero };
    ids.forEach((id, i) => (Fm[id] = s.F[i]));
    return { F: Fm, W, c, pts, balanced: s.balanced };
  }

  // ---------- drawing ----------
  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const t of [moving, note, bosTag]) t.set(V(), '', false);
    tri.set(V(), V(), '', false);
    lat.set(V(), V(), '', false);
    allow.set(V(), V(), '', false);
    for (const s of steps) s.visible = false;
    scale.visible = false;
    bos.visible = false;
    cogBall.visible = false;
    holder.rotation.set(0, 0, 0);
  }
  function drawCrutches(P: Pose) {
    for (let i = 0; i < 2; i++) {
      const c = crutch[i];
      const t = P.tips[i], g = P.grips[i];
      const A = rig.arms[i];
      const el = wp(A.fore), wr = wp(A.hand);
      const cuffP = wr.clone().lerp(el, 0.6);
      setTube(c.shaft, t.clone().add(V(0, 0.03, 0)), g);
      setTube(c.upper, g, cuffP.clone().add(cuffP.clone().sub(el).cross(V(1, 0, 0)).normalize().multiplyScalar(0.0)));
      const fw = V(0, 0, 1);
      setTube(c.grip, g.clone().addScaledVector(fw, -0.01), g.clone().addScaledVector(fw, 0.1));
      setTube(c.tip, t, t.clone().add(V(0, 0.035, 0)));
      c.cuff.visible = true;
      c.cuff.position.copy(cuffP);
      c.cuff.quaternion.setFromUnitVectors(V(0, 0, 1), el.clone().sub(wr).normalize());
    }
  }
  function drawBase(P: Pose, fz: ReturnType<typeof forces>) {
    const h = fz.pts.length >= 3 ? hull2(fz.pts) : fz.pts;
    const attr = bosGeo.getAttribute('position') as THREE.BufferAttribute;
    const n = Math.min(h.length, 60);
    // feet are drawn as their outline corners (heel and toe) so the base looks like a shoe print
    for (let i = 0; i < n; i++) attr.setXYZ(i, h[i].x, F0 + 0.004, h[i].y);
    attr.needsUpdate = true;
    bosGeo.setDrawRange(0, n);
    bos.visible = n >= 2;
    if (n >= 2) bosTag.set(V(h[0].x, F0 + 0.004, h[0].y), 'Base of support (the points on the floor)', true);
    void P;
  }
  function drawForces(P: Pose, fz: ReturnType<typeof forces>, show: boolean) {
    const s = 0.4 / fz.W; // metres of arrow per newton (0.4 m = body weight)
    const at: Record<Item, THREE.Vector3 | undefined> = { fL: P.feet[1]?.clone().add(T.footMid).setY(F0), fR: P.feet[0]?.clone().add(T.footMid).setY(F0), cL: P.tips[1], cR: P.tips[0] };
    for (const it of ITEMS) {
      const f = fz.F[it];
      const a = at[it];
      if (!a || f < 1) { arrows[it].set(V(), V(), '', false); continue; }
      arrows[it].set(a, V(0, Math.max(0.03, f * s), 0), show ? `${ITEM_NAME[it]}: ${Math.round(f)} N (${Math.round((100 * f) / fz.W)}%)` : ITEM_NAME[it], true);
    }
    cogBall.visible = true;
    cogBall.position.copy(fz.c);
    arrows.w.set(fz.c, V(0, -0.25, 0), `Body weight ${Math.round(fz.W)} N, at the centre of gravity`, true);
  }
  function drawMuscles(load: number, show: boolean) {
    const P = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
    const A = rig.arms[0];
    const on = load > 0.05;
    tri.set(P(A.arm, 0, -0.04, -0.035), P(A.fore, 0, 0.01, -0.03), on && show ? 'Triceps: straightens the elbow to push down on the crutch' : 'Triceps', true, 0.5);
    lat.set(P(rig.level.L1, -0.07, 0, -0.06), P(A.arm, 0.0, -0.07, -0.01), on && show ? 'Latissimus dorsi: pulls the shoulder down, so the arms lift the body' : 'Latissimus dorsi (shoulder depressor)', true, 0.4);
    for (const b of [tri, lat]) {
      const m = b.object.material as THREE.MeshStandardMaterial;
      m.opacity = on ? 0.35 + 0.45 * clamp(load / 0.5, 0, 1) : 0.25;
    }
  }
  function nameParts(P: Pose, held: boolean) {
    const PT = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
    names[0].set(PT(R.shank, 0, -0.18, 0.02), held ? 'Right leg (affected): held off the floor' : 'Right leg (affected)', true);
    names[1].set(PT(L.shank, 0, -0.18, 0.02), 'Left leg (good)', true);
    names[2].set(P.tips[1].clone().lerp(P.grips[1], 0.35), 'Left crutch (elbow crutch)', true);
    names[3].set(P.tips[0].clone().lerp(P.grips[0], 0.35), 'Right crutch', true);
    names[4].set(P.grips[0].clone().add(V(0, 0, 0.08)), 'Handgrip: about wrist height, elbow bent about 20–30°', true);
  }

  // ---------- views ----------
  const cache = new Map<string, { hands: [number, number][]; legR: [number, number][] }>();
  function gaitView(r: Readout[], show: boolean, ph: number) {
    const key = PATTERNS[String(values.pattern)] ? String(values.pattern) : 'four';
    const p = PATTERNS[key];
    const mass = clamp(num('mass', 70), 30, 160);
    const pwbFrac = clamp(num('load', 30), 0, 100) / 100;
    const at = (x: number) => {
      const { z, lift, now, uMove } = patternAt(p, x);
      const P = poseFrom(z, lift, flat(F0), !!p.nwb, 8, uMove);
      const fz = forces(P, mass, p.pwb ? pwbFrac * mass * G : undefined);
      return { P, fz, now };
    };
    // the weights through the cycle (cached for this pattern and setting)
    const ck = `${key}|${pwbFrac}|${mass}`;
    if (!cache.has(ck)) {
      const hands: [number, number][] = [], legR: [number, number][] = [];
      for (let k = 0; k <= 40; k++) {
        const s = at(k / 40);
        hands.push([k * 2.5, (100 * (s.fz.F.cL + s.fz.F.cR)) / s.fz.W]);
        legR.push([k * 2.5, (100 * s.fz.F.fR) / s.fz.W]);
      }
      cache.set(ck, { hands, legR });
    }
    const { P, fz, now } = at(ph);
    drawCrutches(P);
    drawForces(P, fz, show);
    drawBase(P, fz);
    nameParts(P, !!p.nwb);
    const hands = fz.F.cL + fz.F.cR;
    drawMuscles(hands / fz.W, show);
    const nowTxt = now.length ? now.map((i) => ITEM_NAME[i]).join(' and ') : 'Nothing: all points on the floor';
    const at0 = now[0] === 'cL' ? P.tips[1] : now[0] === 'cR' ? P.tips[0] : now[0] === 'fL' ? P.feet[1] : now[0] === 'fR' ? P.feet[0] : undefined;
    if (at0) moving.set(at0.clone().add(V(0, 0.12, 0.05)), `Moving now: ${nowTxt}`, true);
    const pts = ITEMS.filter((i) => P.onFloor[i]).length;
    const view = String(values.view);
    if (view === 'front') holder.rotation.y = FRONT_TURN;
    const c = cache.get(ck)!;
    r.push({ label: 'Pattern', value: `${p.name}: ${p.seq}` });
    r.push({ label: 'Moving now', value: nowTxt });
    r.push({ label: 'Points on the floor now', value: `${pts} (${p.points})`, tone: pts >= 3 ? 'ok' : 'warn' });
    r.push({ label: 'Weight through the right (affected) leg now', value: show ? (p.nwb ? 'None: the leg is held off the floor' : `${Math.round(fz.F.fR)} N (${Math.round((100 * fz.F.fR) / fz.W)}% of body weight)`) : 'Reveal to see' });
    r.push({ label: 'Weight through the hands (both crutches) now', value: show ? `${Math.round(hands)} N (${Math.round((100 * hands) / fz.W)}% of body weight)` : 'Reveal to see', bar: show ? { share: clamp(hands / fz.W, 0, 1), color: '#2563eb' } : undefined });
    r.push({ label: 'Through one cycle', value: `${Math.round(ph * 100)}%`, curve: { title: 'Share of body weight through the hands and through the affected leg over one cycle (statics on the posed skeleton)', x: 'Cycle (%)', y: '% of body weight', xMin: 0, xMax: 100, yMin: 0, yMax: 100,
      series: [{ label: 'Hands (crutches)', color: '#2563eb', points: c.hands }, { label: 'Right (affected) leg', color: '#dc2626', points: c.legR }], at: [ph * 100, (100 * hands) / fz.W] } });
    r.push({ label: 'Used for', value: p.who });
    r.push({ label: 'Stability and speed', value: ORDER });
    if (!fz.balanced) r.push({ label: 'Note', value: 'At this moment the weight is not over the points on the floor: the body is swinging or stepping, held by momentum and the arms', tone: 'warn' });
  }

  function pwbView(r: Readout[], show: boolean, ph: number | undefined) {
    const mass = clamp(num('mass', 70), 30, 160);
    const W = mass * G;
    const rx = String(values.rx);
    const set = clamp(num('load', 30), 0, 100) / 100;
    const frac = ph === undefined ? set : set * smooth(ph < 0.5 ? ph * 2.5 : (1 - ph) * 2.5);
    const z: Record<Item, number> = { cL: 0.13, cR: 0.13, fR: 0.05, fL: -0.12 };
    const P = poseFrom(z, { ...zero }, { ...flat(F0), fR: F0 + 0.03 }, false, 10, {}, ankX[0] * 0.9 * frac); // stage 63b: the body shifts over the leg as it takes more weight
    // weight shift toward the affected side as the load rises (the pelvis moves forward over the scale)
    const fz = forces(P, mass, frac * W);
    drawCrutches(P);
    drawForces(P, fz, show);
    drawBase(P, fz);
    nameParts(P, false);
    drawMuscles((fz.F.cL + fz.F.cR) / W, show);
    scale.visible = true;
    scale.position.copy(P.feet[0]!).add(T.footMid).setY(F0 + 0.015);
    const kg = (frac * W) / G;
    const lim: Record<string, [number, string]> = { nwb: [0, 'Non-weight-bearing: no weight on the leg (0%)'], ttwb: [0.1, 'Touch-toe (feather) weight-bearing: the foot rests for balance, up to about 10%'], pwb: [0.5, 'Partial weight-bearing: here up to 50% (the surgeon gives a figure, in kg or %)'], wbat: [1, 'Weight-bearing as tolerated: as much as pain allows'], fwb: [1, 'Full weight-bearing: all the weight, no limit'] };
    const [mx, txt] = lim[rx] ?? lim.pwb;
    const over = frac > mx + 0.005;
    // stage 63a: the prescription drawn beside the scale: a bar as tall as the weight allowed (0.4 m = body weight)
    const bx = scale.position.clone().add(V(-0.13, 0.02, 0));
    if (mx > 0) allow.set(bx, bx.clone().add(V(0, 0.4 * mx, 0)), `Allowed on this leg: up to ${mx >= 1 ? 'all the weight' : `${(mx * mass).toFixed(0)} kg`}`, true);
    else names[6].set(bx, 'Allowed on this leg: none (the foot must not touch)', true);
    note.set(scale.position.clone().add(V(0, 0.02, 0.15)), `Scale under the right foot: ${kg.toFixed(0)} kg`, true);
    names[5].set(scale.position.clone().add(V(-0.08, 0.02, 0)), 'Bathroom scale', true);
    if (String(values.view) === 'front') holder.rotation.y = FRONT_TURN;
    r.push({ label: 'Prescription', value: txt });
    r.push({ label: 'On the affected (right) leg now', value: show ? `${kg.toFixed(0)} kg = ${Math.round(frac * 100)}% of ${mass} kg` : 'Reveal to see', tone: show ? (over ? 'warn' : 'ok') : undefined });
    if (show && over) r.push({ label: 'Too much', value: `More than the prescription allows (${Math.round(mx * 100)}% = ${(mx * mass).toFixed(0)} kg): put more weight through the hands`, tone: 'warn' });
    r.push({ label: 'Through the good (left) leg', value: show ? `${Math.round(fz.F.fL)} N (${Math.round((100 * fz.F.fL) / W)}%)` : 'Reveal to see' });
    r.push({ label: 'Through the two crutches (the hands)', value: show ? `${Math.round(fz.F.cL + fz.F.cR)} N (${Math.round((100 * (fz.F.cL + fz.F.cR)) / W)}%)` : 'Reveal to see', bar: show ? { share: clamp((fz.F.cL + fz.F.cR) / W, 0, 1), color: '#2563eb' } : undefined });
    r.push({ label: 'How the rest is shared', value: 'The weight not on the affected leg is shared between the good leg and the crutches so the body does not tip (sum of forces and of turning effects = 0, on this posed skeleton)' });
    r.push({ label: 'Teaching it', value: 'Press the affected foot on a bathroom scale to feel the prescribed load; people often put more on the leg than they think' });
  }

  function stairsView(r: Readout[], show: boolean, ph: number) {
    const mass = clamp(num('mass', 70), 30, 160);
    const up = String(values.dir) !== 'down';
    const sgn = up ? 1 : -1;
    // the order of moves: up = good leg first; down = crutches and affected leg first
    const moves: Item[][] = up ? [['fL'], ['cL', 'cR', 'fR']] : [['cL', 'cR', 'fR'], ['fL']];
    const k0: Record<Item, number> = { cL: 0, cR: 0, fL: 0, fR: 0 };
    const kz = (k: number, it: Item) => k * GOING + (it[0] === 'c' ? 0.2 : 0.07);
    const z: Record<Item, number> = { ...zero }, surf: Record<Item, number> = { ...zero }, lift: Record<Item, number> = { ...zero };
    const now: Item[] = [];
    const uMoveS: Partial<Record<Item, number>> = {};
    for (const it of ITEMS) { z[it] = kz(k0[it], it); surf[it] = F0; }
    for (let m = 0; m < 2; m++) {
      const u = clamp((ph * 2 - m - 0.1) / 0.8, 0, 1);
      for (const it of moves[m]) {
        const a = kz(0, it), b = kz(1, it);
        z[it] = a + (b - a) * smooth(u);
        const ya = F0, yb = F0 + sgn * RISE;
        const yb2 = smooth(clamp(u * 1.6 - 0.3, 0, 1));
        surf[it] = ya + (yb - ya) * yb2;
        lift[it] = u > 0 && u < 1 ? 0.06 * Math.sin(Math.PI * u) + (up ? Math.max(0, RISE * (1 - yb2)) * (u > 0.2 ? 1 : u / 0.2) * 0 : 0) : 0;
        if (u > 0 && u < 1) { now.push(it); uMoveS[it] = u; }
      }
    }
    // walk in place: the stairs come toward the person
    const bz = GOING * ph + 0.05, by = sgn * RISE * ph;
    for (const it of ITEMS) { z[it] -= bz; surf[it] -= by; }
    floor.visible = false;
    for (let i = 0; i < steps.length; i++) {
      const k = i - 3;
      const top = F0 + sgn * RISE * k - by;
      const s = steps[i];
      s.visible = true;
      const h = 1.2 + top - F0;
      s.scale.set(1, Math.max(0.01, h) / 1, 1);
      s.position.set(0, top - h / 2 - 0.0, k * GOING - bz + GOING / 2);
    }
    const P = poseFrom(z, lift, surf, false, up ? 14 : 8, uMoveS);
    // make sure the onFloor flags follow the surfaces (a moving item is off the floor)
    for (const it of ITEMS) P.onFloor[it] = !now.includes(it);
    const fz = forces(P, mass);
    // the forces stand on the step surfaces
    const at: Record<Item, THREE.Vector3 | undefined> = { fL: P.feet[1]?.clone().add(T.footMid).setY(surf.fL), fR: P.feet[0]?.clone().add(T.footMid).setY(surf.fR), cL: P.tips[1], cR: P.tips[0] };
    drawCrutches(P);
    const s = 0.4 / fz.W;
    for (const it of ITEMS) {
      const f = fz.F[it], a = at[it];
      if (!a || f < 1) continue;
      arrows[it].set(a, V(0, Math.max(0.03, f * s), 0), show ? `${ITEM_NAME[it]}: ${Math.round(f)} N` : ITEM_NAME[it], true);
    }
    cogBall.visible = true;
    cogBall.position.copy(fz.c);
    nameParts(P, false);
    drawMuscles((fz.F.cL + fz.F.cR) / fz.W, show);
    const goodKnee = P.d.legs[1].knee;
    const working = up ? (now.includes('fL') ? 'The crutches and the right leg hold the body while the good leg steps up' : now.length ? 'The good (left) leg straightens to lift the body: hip and knee extensors working, shortening' : 'Standing on the step') : now.includes('cL') ? 'The good (left) leg bends to lower the body: quadriceps working, lengthening (slowly letting go)' : now.length ? 'The crutches and the right leg hold the body while the good leg steps down' : 'Standing on the step';
    names[6].set(wp(L.thigh).add(V(0.12, -0.15, 0.05)), 'Quadriceps of the good leg', true);
    names[7].set(wp(L.shank), 'Left (good) knee', true);
    moving.set((now[0] ? at[now[0]] ?? V() : wp(L.foot)).clone().add(V(0, 0.15, 0.05)), now.length ? `Moving now: ${now.map((i) => ITEM_NAME[i]).join(', ')}` : 'All on the step', true);
    r.push({ label: 'Direction', value: up ? 'Up: the good leg goes up first, then the crutches and the affected leg ("up with the good")' : 'Down: the crutches and the affected leg go down first, then the good leg ("down with the bad")' });
    r.push({ label: 'Now', value: working });
    r.push({ label: 'Good (left) knee bend', value: show ? `${Math.round(goodKnee)}°` : 'Reveal to see' });
    r.push({ label: 'Weight on the good leg now', value: show ? `${Math.round(fz.F.fL)} N (${Math.round((100 * fz.F.fL) / fz.W)}%)` : 'Reveal to see' });
    r.push({ label: 'Why this order', value: 'The good leg always does the lifting and the lowering, so the weak or painful leg never has to bend under the body\'s weight on the step' });
    r.push({ label: 'Stairs as drawn', value: `Rise ${RISE * 100} cm, going ${GOING * 100} cm (teaching values); with a handrail, one crutch is held in the other hand or under the arm` });
  }

  function update() {
    hideAll();
    outline.fromValues(values);
    floor.visible = true;
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'pwb') pwbView(r, show, tAnim);
    else {
      const ph = tAnim !== undefined ? tAnim : clamp(num('phase', 0), 0, 100) / 100;
      if (mode === 'stairs') stairsView(r, show, ph);
      else gaitView(r, show, ph);
    }
    outline.updateTag();
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t > 0 ? fract(t / (mode === 'gait' ? 4.5 : 3.5)) : undefined;
      update();
    },
    readouts: () => out,
  };
}

/** Convex hull of 2D points (x, y = floor z), in order. */
function hull2(points: THREE.Vector2[]): THREE.Vector2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: THREE.Vector2[] = [], up: THREE.Vector2[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}
