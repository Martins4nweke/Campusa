// Newton's three laws of motion, each with its own demonstration on the atlas skeleton (stage 63a; Z-Anatomy bones
// posed through the kineBody.ts rig, legs and arms placed by kineRigTools).
//   First law (inertia): standing still on a force plate (no net force, nothing changes); tripping (the foot is
//     stopped, the body keeps moving forward); slipping (the foot shoots forward, the body stays behind); stopping
//     at the end of a run (the body keeps going until the ground brakes it).
//   Second law (F = m a): on the force plate, the plate reads m (g + a) for a vertical acceleration a.
//   Third law (action and reaction): the feet push on the plate and the plate pushes on the feet; pushing off in
//     walking (the foot pushes the floor back, the floor pushes the person forward); pushing on a wall.
// The forces of each pair are drawn on the body they act on. Walking and running speeds, stopping times and push-off
// shares are teaching values (said on screen). Sources: Hall 2019; LeVeau 2011; Winter 2009; Grabiner et al. 1993.

import * as THREE from 'three';
import { bodyOutline } from './kineBuild';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';
import { rigTools } from './kineRigTools';

const G = 9.81;
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const N = (n: number) => `${Math.round(n)} N`;

export async function buildNewton(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  const holder = new THREE.Group(); // tips about a foot in the trip and the slip
  root.add(holder);
  holder.add(rig.root);
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));
  const wd = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const T = rigTools(rig, wp);
  const F0 = rig.floorY;
  const R = rig.legs[0], L = rig.legs[1];
  const labels: THREE.Object3D[] = [];
  const outline = bodyOutline(rig); // stage 63b: the see-through outline, in views with the body build controls
  outline.setVisible(false);
  root.add(outline.tag.object);
  labels.push(outline.tag.object);
  const add = (...o: THREE.Object3D[]) => root.add(...o);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  add(floor);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.5), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 }));
  plate.position.set(0, F0 - 0.012, 0.05);
  add(plate);
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 }));
  add(step);
  const wet = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 }));
  wet.rotation.x = -Math.PI / 2;
  add(wet);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.0, 0.06), new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 }));
  add(wall);

  const arrows = {
    w: forceArrow('#dc2626', 0.005), r: forceArrow('#16a34a', 0.006), act: forceArrow('#64748b', 0.006), net: forceArrow('#f59e0b', 0.006),
    vel: forceArrow('#2563eb', 0.006), f: forceArrow('#7c3aed', 0.005), r2: forceArrow('#16a34a', 0.006), act2: forceArrow('#64748b', 0.006),
  };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const names = Array.from({ length: 6 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const tags = { a: tag('#334155'), b: tag('#b45309') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const cogPt = pointMark('#ef4444', 0.014);
  add(cogPt.object, cogPt.label);
  labels.push(cogPt.label);

  let values: PlayValues = { law: 'second', ex: 'still', third: 'stand', accel: 0, phase: 0, mass: 70, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const BW = 0.42; // metres of arrow per body weight

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    cogPt.set(V(), '', false);
    step.visible = wet.visible = wall.visible = false;
    plate.visible = false;
    holder.position.set(0, 0, 0);
    holder.rotation.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.updateMatrixWorld(true);
  }
  /** Stand with the feet at their own places (ankle targets in the holder frame) and the pelvis at P. */
  function standAt(d: ReturnType<typeof newDofs>, P: THREE.Vector3, ankR: THREE.Vector3, ankL: THREE.Vector3, pitchR = 0, pitchL = 0) {
    applyDofs(rig, d);
    T.placePelvis(P);
    T.legIK(d, 0, ankR, pitchR);
    T.legIK(d, 1, ankL, pitchL);
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
  }
  const hip0 = F0 + T.hipH - 0.005, ank0 = F0 + T.ankleH;
  /** Tip the whole body by angle (degrees, + forwards) about a point on the floor (holder frame). */
  function tip(about: THREE.Vector3, deg: number) {
    holder.rotation.set(deg * D2R, 0, 0);
    holder.position.set(0, 0, 0);
    holder.updateMatrixWorld(true);
    const moved = holder.localToWorld(about.clone());
    holder.position.copy(about).sub(root.worldToLocal(moved));
    root.updateMatrixWorld(true);
  }
  const cogW = () => root.worldToLocal(holder.localToWorld(T.cog()));
  const footAt = (Lg: typeof R) => wd(Lg.heel).lerp(wd(Lg.tip), 0.5).setY(F0);
  const nameBody = () => {
    names[0].set(wd(R.shank), 'Right leg', true);
    names[1].set(wd(L.shank), 'Left leg', true);
    names[2].set(wd(rig.level.T8), 'Trunk', true);
  };

  // ---------------- first law ----------------
  function firstLaw(r: Readout[], show: boolean, u: number) {
    const ex = ['still', 'trip', 'slip', 'stop'].includes(String(values.ex)) ? String(values.ex) : 'still';
    const mass = clamp(num('mass', 70), 30, 160);
    const W = mass * G;
    const d = newDofs();
    const xR = wp(R.thigh).x, xL = wp(L.thigh).x;
    if (ex === 'still') {
      plate.visible = true;
      d.arms[0] = { flex: 0, abd: 5, elbow: 10 };
      d.arms[1] = { flex: 0, abd: 5, elbow: 10 };
      standAt(d, V(0, hip0, 0), V(xR, ank0, 0), V(xL, ank0, 0));
      const g = cogW();
      cogPt.set(g, 'Centre of mass', true);
      arrows.w.set(g, V(0, -BW, 0), `Weight ${N(W)}`, show);
      arrows.r.set(V(g.x, F0, g.z), V(0, BW, 0), `Push of the floor ${N(W)}`, show);
      tags.a.set(g.clone().add(V(0.3, 0.2, 0)), 'Net force 0: nothing changes', show);
      names[3].set(plate.position.clone().add(V(-0.3, 0, 0)), 'Force plate', true);
      r.push({ label: 'Example', value: 'Standing still on a force plate' });
      r.push({ label: 'Forces', value: show ? `Weight ${N(W)} down; the floor pushes up ${N(W)}: they balance, net force 0` : 'Reveal to see' });
      r.push({ label: 'What happens', value: 'Nothing changes: the body stays at rest. Only a net force (an unbalanced push or pull) changes how it moves' });
    } else if (ex === 'trip') {
      // walking at 1.3 m/s; the right foot catches on a step; the body tips forward about the caught foot
      const v0 = 1.3;
      const lean = 38 * sm(0.15, 0.8, u);
      d.trunkTarget = 5;
      d.arms[0] = { flex: 60 * sm(0.3, 0.8, u), abd: 15, elbow: 20 };
      d.arms[1] = { flex: 70 * sm(0.3, 0.8, u), abd: 15, elbow: 20 };
      const reachL = 0.45 * sm(0.35, 0.9, u);
      standAt(d, V(0, hip0 - 0.01, 0), V(xR, ank0, -0.08), V(xL, ank0 + 0.12 * Math.sin(Math.PI * sm(0.35, 0.9, u)), 0.05 + reachL), 0, -10);
      const toe = wp(R.tip).setY(F0);
      tip(toe, lean);
      step.visible = true;
      step.position.copy(wd(R.tip)).setY(F0 + 0.03).add(V(0, 0, 0.03));
      names[3].set(step.position.clone().add(V(0.15, 0.03, 0)), 'Step edge: the right toes catch on it', true);
      const g = cogW();
      cogPt.set(g, 'Centre of mass', true);
      const vNow = v0 * (1 - 0.15 * sm(0.15, 0.8, u));
      arrows.vel.set(g, V(0, 0, 0.12 + 0.18 * vNow), show ? `The body keeps moving forward (inertia): ${vNow.toFixed(1)} m/s` : 'Movement of the body', true);
      arrows.f.set(wd(R.tip).add(V(0, 0.01, 0.02)), V(0, 0, -0.16), show ? 'The step pushes the foot back: only the foot is stopped' : 'Force on the foot', true);
      arrows.w.set(g, V(0, -BW * 0.7, 0), `Weight ${N(W)}`, show);
      tags.b.set(wd(L.foot).add(V(0, 0.15, 0.1)), u > 0.35 ? 'A quick step (or the hands) must stop the fall' : 'Walking at 1.3 m/s', true);
      r.push({ label: 'Example', value: 'Tripping: the right toes catch on a step while walking' });
      r.push({ label: 'Why the body falls forward', value: show ? 'The step stops the foot, but nothing pushes back on the trunk, so it keeps moving forward at walking speed (first law) and tips over the caught foot' : 'Reveal to see' });
      r.push({ label: 'Momentum of the body', value: show ? `m × v = ${mass} × ${v0} = ${Math.round(mass * v0)} kg·m/s, carried forward` : 'Reveal to see' });
      r.push({ label: 'Body tipped forward', value: `${Math.round(lean)}°` });
      r.push({ label: 'What stops the fall', value: 'A fast recovery step with the other leg, or the hands: a force from the floor that slows the body' });
    } else if (ex === 'slip') {
      // the right foot lands on a wet patch and shoots forward; the body stays behind and tips backward
      const s = sm(0.15, 0.85, u);
      d.trunkTarget = -5 * s;
      d.arms[0] = { flex: 70 * s, abd: 30 * s, elbow: 30 };
      d.arms[1] = { flex: 60 * s, abd: 40 * s, elbow: 30 };
      standAt(d, V(0, hip0 - 0.03 - 0.12 * s, -0.02), V(xR, ank0, 0.18 + 0.32 * s), V(xL, ank0, -0.12), 25 * s, 0);
      const heelL = wp(L.heel).setY(F0);
      tip(heelL, -24 * s);
      wet.visible = true;
      { const f = wet.parent!.worldToLocal(R.foot.getWorldPosition(V())); wet.position.set(f.x, F0 - 0.004, f.z - 0.05); } // under the sliding foot
      names[3].set(wet.position.clone().add(V(0, 0, 0.2)), 'Wet floor: almost no friction', true);
      const g = cogW();
      cogPt.set(g, 'Centre of mass', true);
      arrows.vel.set(wd(R.foot), V(0, 0, 0.1 + 0.25 * Math.sin(Math.PI * s)), show ? 'The foot slides forward' : 'Movement of the foot', true);
      arrows.f.set(footAt(R), V(0, 0, -0.03), show ? 'Friction on the foot: too small to stop it' : 'Friction', true);
      arrows.w.set(g, V(0, -BW * 0.7, 0), `Weight ${N(W)}`, show);
      tags.b.set(g.clone().add(V(0, 0.25, -0.15)), 'The trunk stays where it was (inertia)', show);
      r.push({ label: 'Example', value: 'Slipping: the right foot lands on a wet floor' });
      r.push({ label: 'Why the body falls backward', value: show ? 'Too little friction acts on the foot to stop it, so it keeps sliding forward; nothing moves the trunk forward with it, so the trunk stays behind (first law) and the body tips backward' : 'Reveal to see' });
      r.push({ label: 'Friction needed', value: 'Walking needs a friction coefficient of about 0.2 at heel contact; a wet or icy floor can give much less' });
      r.push({ label: 'Body tipped backward', value: `${Math.round(24 * s)}°` });
    } else {
      // stopping at the end of a run: the body keeps going until the ground brakes it
      const v0 = 3, tStop = 0.5;
      const s = sm(0.05, 0.9, u);
      const v = v0 * (1 - s);
      const Fb = (mass * v0) / tStop;
      d.trunkTarget = -10 * s;
      d.arms[0] = { flex: 20, abd: 15, elbow: 60 };
      d.arms[1] = { flex: -10, abd: 15, elbow: 60 };
      standAt(d, V(0, hip0 - 0.06 * s, -0.04 * s), V(xR, ank0, -0.15), V(xL, ank0, 0.3 * s + 0.02), 0, 15 * s);
      const g = cogW();
      cogPt.set(g, 'Centre of mass', true);
      arrows.vel.set(g, V(0, 0, 0.05 + 0.1 * v), show ? `Speed now ${v.toFixed(1)} m/s` : 'Movement of the body', v > 0.05);
      if (s > 0.02 && s < 0.99) arrows.f.set(footAt(L), V(0, 0, -0.1 - (0.25 * Fb) / W), show ? `The floor brakes the front foot: about ${N(Fb)} backward` : 'Braking force from the floor', true);
      arrows.w.set(g, V(0, -BW * 0.7, 0), `Weight ${N(W)}`, show);
      r.push({ label: 'Example', value: 'Stopping at the end of a run (3 m/s)' });
      r.push({ label: 'Why it takes a force to stop', value: show ? 'The body keeps running forward (first law) until the floor pushes it back through the front foot' : 'Reveal to see' });
      r.push({ label: 'Braking force to stop in half a second', value: show ? `m v ÷ t = ${mass} × ${v0} ÷ ${tStop} = ${N(Fb)} (${(Fb / W).toFixed(1)} × body weight)` : 'Reveal to see' });
      r.push({ label: 'Speed now', value: `${v.toFixed(1)} m/s` });
      r.push({ label: 'Stopping faster', value: 'Needs a bigger braking force: this is why sudden stops load the knees and ankles' });
    }
    nameBody();
  }

  // ---------------- second law ----------------
  function secondLaw(r: Readout[], show: boolean) {
    const mass = clamp(num('mass', 70), 30, 160);
    const W = mass * G;
    // playing steps through examples (1 s each): standing still, dropping into a squat, pushing up to rise, pushing off to jump
    const EX = [0, -3, 3, 8];
    const a = tAnim !== undefined ? EX[Math.min(3, Math.floor(tAnim * 4))] : clamp(num('accel', 0), -G, 15);
    plate.visible = true;
    const d = newDofs();
    const sq = Math.abs(a) > 0.2 ? 0.06 : 0;
    d.trunkTarget = sq ? 15 : 0;
    d.arms[0] = { flex: sq ? 30 : 0, abd: 5, elbow: 15 };
    d.arms[1] = { flex: sq ? 30 : 0, abd: 5, elbow: 15 };
    standAt(d, V(0, hip0 - sq, -sq * 0.5), V(wp(R.thigh).x, ank0, 0), V(wp(L.thigh).x, ank0, 0));
    nameBody();
    const g = cogW();
    cogPt.set(g, 'Centre of mass', true);
    const Rf = Math.max(0, mass * (G + a));
    const net = Rf - W;
    arrows.w.set(g, V(0, -BW, 0), `Weight W = m × g = ${N(W)}`, show);
    arrows.r.set(V(g.x, F0, g.z), V(0, (Rf / W) * BW, 0), `Ground reaction force R = ${N(Rf)}`, show && Rf > 1);
    if (Math.abs(net) > 1) arrows.net.set(g.clone().add(V(0.28, 0, 0)), V(0, (net / W) * BW, 0), `Net force R − W = m × a = ${N(net)}`, show);
    tags.a.set(plate.position.clone().add(V(0.3, 0, 0.2)), `Force plate reads ${N(Rf)}`, show);
    names[3].set(plate.position.clone().add(V(-0.3, 0, 0)), 'Force plate', true);
    r.push({ label: `Weight (${Math.round(mass)} kg × 9.81)`, value: N(W) });
    r.push({ label: 'Vertical acceleration (up +)', value: `${a.toFixed(1)} m/s²${tAnim !== undefined ? ' (playing: examples 0, −3, +3, +8 in turn)' : ''}` });
    r.push({ label: 'Ground reaction force R = m (g + a)', value: `${N(Rf)} (${(Rf / W).toFixed(2)} × body weight)`, tone: Rf > W * 1.05 ? 'warn' : undefined });
    r.push({ label: 'Net force R − W', value: Math.abs(net) < 1 ? '0 N: the forces balance' : `${N(net)} ${net > 0 ? 'upwards' : 'downwards'}` });
    r.push({ label: 'What the body does', value: Math.abs(a) < 0.05 ? 'Stays still (or moves at a steady speed): no net force' : a > 0 ? 'Speeds up upwards (pushing off) or slows a fall (landing)' : a <= -G + 0.05 ? 'Free fall: the feet leave the plate, R = 0' : 'Speeds up downwards (dropping into a squat) or slows on the way up' });
  }

  // ---------------- third law ----------------
  function thirdLaw(r: Readout[], show: boolean, u: number) {
    const mass = clamp(num('mass', 70), 30, 160);
    const W = mass * G;
    const kind = ['stand', 'walk', 'wall'].includes(String(values.third)) ? String(values.third) : 'stand';
    const d = newDofs();
    const xR = wp(R.thigh).x, xL = wp(L.thigh).x;
    if (kind === 'stand') {
      plate.visible = true;
      standAt(d, V(0, hip0, 0), V(xR, ank0, 0), V(xL, ank0, 0));
      const f = footAt(R);
      arrows.act.set(f.clone().add(V(-0.06, 0.12, 0)), V(0, -0.12 - BW * 0.5, 0).multiplyScalar(0.7), show ? `Action: the feet push the plate down, ${N(W)} (acts on the plate)` : 'Feet on the plate', true);
      arrows.r.set(f.clone().add(V(0.08, 0, 0)), V(0, BW, 0), show ? `Reaction: the plate pushes the person up, ${N(W)} (acts on the person)` : 'Plate on the feet', true);
      names[3].set(plate.position.clone().add(V(-0.3, 0, 0)), 'Force plate', true);
      r.push({ label: 'Pair of forces', value: show ? `Feet on the plate ${N(W)} down; plate on the feet ${N(W)} up` : 'Reveal to see' });
    } else if (kind === 'walk') {
      // push-off in walking: the right foot behind on its toes
      const push = 0.2 * sm(0, 0.5, u) * (1 - sm(0.8, 1, u));
      d.trunkTarget = 4;
      d.arms[0] = { flex: 20, abd: 4, elbow: 20 };
      d.arms[1] = { flex: -20, abd: 4, elbow: 20 };
      standAt(d, V(0, hip0 - 0.02, 0.02), V(xR, ank0 + 0.05, -0.28), V(xL, ank0, 0.18), -25, 0);
      const toe = wd(R.ball).setY(F0);
      const Fv = 1.1 * W, Fh = (push + 0.02) * W;
      const s = BW / W;
      arrows.act.set(toe.clone().add(V(-0.07, 0, 0)), V(0, -Fv * s * 0.5, -Fh * s * 2), show ? `Action: the foot pushes the floor back and down (acts on the floor), ${N(Fh)} back` : 'Foot on the floor', true);
      arrows.r.set(toe.clone().add(V(0.07, 0, 0)), V(0, Fv * s * 0.5, Fh * s * 2), show ? `Reaction: the floor pushes the person forward and up (acts on the person), ${N(Fh)} forward` : 'Floor on the foot', true);
      names[3].set(wd(R.ball), 'Right toes pushing off', true);
      r.push({ label: 'Pair of forces', value: show ? `Foot pushes the floor ${N(Fh)} backward; the floor pushes the body ${N(Fh)} forward: this forward push is what moves us` : 'Reveal to see' });
      r.push({ label: 'Push-off', value: 'About 0.2 × body weight forward at its peak in walking (a teaching value)' });
    } else {
      // pushing on a wall at arm's length, turned so the class sees it from the side
      root.rotation.y = 0.86;
      root.updateMatrixWorld(true);
      wall.visible = true;
      const lean = 12;
      d.trunkTarget = 2;
      standAt(d, V(0, hip0 - 0.01, 0), V(xR, ank0, -0.05), V(xL, ank0, -0.05));
      tip(V(0, F0, -0.05), lean);
      const S = wd(rig.arms[0].arm);
      const wz = S.z + 0.52;
      wall.position.set(0, F0 + 1.0, wz + 0.03);
      for (const i of [0, 1] as const) {
        const sh = wd(rig.arms[i].arm);
        const tgt = holder.worldToLocal(root.localToWorld(V(sh.x, sh.y - 0.02, wz)));
        T.reach(d, i, tgt, 0, 0.07);
      }
      tip(V(0, F0, -0.05), lean);
      const hand = wd(rig.arms[0].hand).add(V(0, 0, 0.07));
      const P = 0.25 * W * (0.5 + 0.5 * sm(0, 0.5, u));
      arrows.act.set(hand.clone().add(V(0, 0.05, -0.12)), V(0, 0, 0.12), show ? `Action: the hands push the wall, ${N(P)} (acts on the wall)` : 'Hands on the wall', true);
      arrows.r.set(hand.clone().add(V(0, -0.05, 0)), V(0, 0, -0.12), show ? `Reaction: the wall pushes the person back, ${N(P)} (acts on the person)` : 'Wall on the hands', true);
      arrows.f.set(footAt(R), V(0, 0, 0.12), show ? `Friction at the feet stops the person sliding back: ${N(P)} forward` : 'Friction at the feet', true);
      names[3].set(wall.position.clone().add(V(0.5, 0.3, 0)), 'Wall', true);
      r.push({ label: 'Pair of forces', value: show ? `Hands on the wall ${N(P)} forward; wall on the hands ${N(P)} back` : 'Reveal to see' });
      r.push({ label: 'Why the person does not slide back', value: 'Friction from the floor on the feet balances the wall\'s push; on wheels or ice, the push would roll the person backward' });
    }
    nameBody();
    r.push({ label: 'Third law', value: 'The two forces are equal and opposite and act on different bodies, so they never cancel each other' });
  }

  function update() {
    hideAll();
    outline.fromValues(values);
    const show = values.hideAnswer !== true;
    const law = ['first', 'second', 'third'].includes(String(values.law)) ? String(values.law) : 'second';
    const u = tAnim !== undefined ? tAnim : clamp(num('phase', 0), 0, 100) / 100;
    const r: Readout[] = [];
    const lawText: Record<string, string> = {
      first: 'First law (inertia): a body stays at rest, or keeps moving at a steady speed, unless a net force acts on it',
      second: 'Second law: net force = mass × acceleration (F = m a); the acceleration is in the direction of the net force',
      third: 'Third law: for every action there is an equal and opposite reaction; the two forces act on different bodies',
    };
    r.push({ label: 'Law', value: lawText[law] });
    if (law === 'first') firstLaw(r, show, u);
    else if (law === 'third') thirdLaw(r, show, u);
    else secondLaw(r, show);
    outline.updateTag();
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t > 0 ? Math.min(0.999, fract(t / 4)) : undefined;
      update();
    },
    readouts: () => out,
  };
}
