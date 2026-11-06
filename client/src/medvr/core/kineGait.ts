// Normal gait in detail (stage 61), on the atlas skeleton (Z-Anatomy bones posed through the kineBody.ts rig, walking with
// the typical joint angles of gaitDofs; Perry and Burnfield, Whittle).
//   mode 'spatial'  step length, stride length, step width, cadence and speed. The walker walks in place on a moving
//                   floor; the floor moves with the planted foot, so the footprints and the step and stride lengths are
//                   measured from the walker's own legs. "Step length" scales the hip, knee and ankle swing.
//   mode 'planes'   the cycle in three planes: sagittal (hip, knee, ankle), frontal (pelvic drop, trunk lean) and
//                   transverse (pelvic and thoracic rotation), each seen from the view that shows it, with its curves.
//   mode 'moments'  the ground reaction force under the right foot (a typical double-hump curve) from the centre of
//                   pressure, which runs from heel to toes; the internal moment at each joint is estimated from the
//                   force × its perpendicular distance from the joint (the "force vector" method: a slow, static
//                   estimate that leaves out the segments' own weight and acceleration).
//   mode 'muscles'  which muscles work in each phase and how (after Perry and Burnfield), drawn as bands on the right leg.
// Stage 63c: other factors in the step-and-stride and three-plane views (teaching approximations of published studies):
//   age 'older'      shorter steps, longer double support, less hip extension and push-off, a little more knee bend and
//                    a rounder upper back (Murray et al. 1969; Winter et al. 1990).
//   carry            a backpack (the trunk leans forward over the feet) or a bag in the right hand (the trunk leans away
//                    from it, that arm stops swinging and the other arm moves out); more load, more lean and longer
//                    stance (Kinoshita 1985). The load is drawn.
//   shoes 'heels'    a 7 cm heel: the ankle stays plantarflexed, the knee bends more and the steps are shorter
//                    (Snow and Williams 1994; Esenyel et al. 2003). The heels are drawn and stand on the floor.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { OverlayLabel } from './overlays';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, gaitDofs, loadParts, phaseName, isStance, spread, type BodyBases, type Dofs, type Rig } from './kineBody';
import { zeroDofs } from './kineRigTools';
import { V, forceArrow, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';
import { bmiOf, bmiWords, bodyOutline, buildGait as buildEffects, rigHeight } from './kineBuild';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const N = 120; // samples per cycle
const lerpTable = (t: [number, number][], x: number) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 0; i < t.length - 1; i++) if (x <= t[i + 1][0]) return t[i][1] + ((t[i + 1][1] - t[i][1]) * (x - t[i][0])) / (t[i + 1][0] - t[i][0]);
  return t[t.length - 1][1];
};
// ground reaction force under one foot as a share of body weight, against the cycle (stance 0-60%): teaching shapes after Winter
const GRF_V: [number, number][] = [[0, 0], [0.02, 0.5], [0.12, 1.12], [0.3, 0.78], [0.48, 1.1], [0.57, 0.25], [0.6, 0]];
const GRF_AP: [number, number][] = [[0, 0], [0.04, -0.12], [0.11, -0.2], [0.28, 0], [0.46, 0.21], [0.55, 0.12], [0.6, 0]];
// when each muscle group works (per cent of the cycle) and how (Perry and Burnfield)
const MUSCLES: { key: string; name: string; on: [number, number, string][] }[] = [
  { key: 'gmax', name: 'Gluteus maximus', on: [[-5, 15, 'holds the hip as the body moves over the foot (shortening slightly)']] },
  { key: 'gmed', name: 'Gluteus medius', on: [[-3, 30, 'keeps the pelvis level over the standing leg']] },
  { key: 'ham', name: 'Hamstrings', on: [[82, 100, 'slow the swinging leg before heel strike (lengthening)'], [0, 8, 'help extend the hip after heel strike']] },
  { key: 'quad', name: 'Quadriceps', on: [[-6, 16, 'control the knee as it bends under the body\'s weight (lengthening)']] },
  { key: 'ta', name: 'Tibialis anterior', on: [[0, 12, 'lowers the forefoot after heel strike (lengthening)'], [58, 100, 'lifts the foot so the toes clear the floor (shortening, then holding)']] },
  { key: 'calf', name: 'Calf (gastrocnemius and soleus)', on: [[10, 42, 'controls the shin moving over the foot (lengthening)'], [42, 56, 'pushes off (shortening)']] },
  { key: 'ilio', name: 'Hip flexors (iliopsoas)', on: [[48, 72, 'swing the thigh forward (shortening)']] },
  { key: 'es', name: 'Erector spinae', on: [[-4, 10, 'steady the trunk at heel strike'], [46, 60, 'steady the trunk at the other heel strike']] },
];
const act = (on: [number, number, string][], pc: number) => {
  let a = 0, what = '';
  for (const [s0, e0, w] of on) {
    for (const off of [0, 100, -100]) {
      const s1 = s0 + off, e1 = e0 + off;
      const x = pc < s1 || pc > e1 ? 0 : Math.sin(((pc - s1) / (e1 - s1)) * Math.PI);
      if (x > a) { a = x; what = w; }
    }
  }
  return { a, what };
};

export async function buildGait(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'spatial');
  const root = new THREE.Group();
  const holder = new THREE.Group();
  root.add(holder);
  holder.add(rig.root);
  const labels: THREE.Object3D[] = [];
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 4), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  holder.add(floor);
  const prints = Array.from({ length: 8 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.003, 0.24), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x7c3aed : 0x0891b2, transparent: true, opacity: 0.55 }));
    m.position.y = rig.floorY - 0.008;
    holder.add(m);
    return m;
  });
  const arrows = { grf: forceArrow('#16a34a', 0.006) };
  for (const a of Object.values(arrows)) { holder.add(a.object, a.label); labels.push(a.label); }
  const tags = { a: tag('#334155'), b: tag('#0f766e') };
  for (const t of Object.values(tags)) { holder.add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 4 }, (_, i) => measureLine(['#0891b2', '#7c3aed', '#b45309', '#dc2626'][i]));
  for (const m of meas) { holder.add(m.object, m.label); labels.push(m.label); }
  const arcs = Array.from({ length: 3 }, (_, i) => angleArc(['#dc2626', '#0d9488', '#2563eb'][i]));
  for (const a of arcs) { holder.add(a.object, a.label); labels.push(a.label); }
  const pts = Array.from({ length: 3 }, () => pointMark('#16a34a', 0.007));
  for (const p of pts) { holder.add(p.object, p.label); labels.push(p.label); }
  const names = Array.from({ length: 10 }, () => nameTag());
  for (const t of names) { holder.add(t.object); labels.push(t.object); }
  const phaseTag = tag('#0891b2', 'tag');
  holder.add(phaseTag.object);
  labels.push(phaseTag.object);
  // muscle bands on the right leg and back
  const band = (r: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 1, 14), new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.75, depthWrite: false }));
    m.visible = false;
    holder.add(m);
    const lab = new THREE.Object3D();
    let text = '';
    lab.userData.label = { text: '', color: '#dc2626', ghost: false, anchor: V(), dynamic: () => text, kind: 'name' } as OverlayLabel;
    lab.visible = false;
    holder.add(lab);
    labels.push(lab);
    return {
      set(a: THREE.Vector3, b: THREE.Vector3, level: number, t: string, show: boolean) {
        m.visible = show;
        lab.visible = show && t !== '';
        if (!show) return;
        m.position.copy(a).lerp(b, 0.5);
        m.scale.set(1, a.distanceTo(b), 1);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
        (m.material as THREE.MeshStandardMaterial).color.copy(new THREE.Color(0x94a3b8).lerp(new THREE.Color(0xdc2626), clamp(level, 0, 1)));
        (m.material as THREE.MeshStandardMaterial).opacity = 0.35 + 0.5 * level;
        lab.position.copy(a).lerp(b, 0.5);
        text = t;
      },
    };
  };
  const bands: Record<string, ReturnType<typeof band>> = {};
  if (mode === 'muscles') for (const m of MUSCLES) bands[m.key] = band(m.key === 'ta' ? 0.012 : 0.022);

  let values: PlayValues = { mode, phase: 10, step: 100, cadence: 110, plane: 'sagittal', mass: 70, height: 175, outline: true, age: 'adult', carry: 'none', load: 10, shoes: 'flat', ...preset };
  // stage 63b: body build. The outline widens with BMI; the skeleton is scaled to the height; walking changes with BMI.
  const H0 = rigHeight(rig);
  const outline = bodyOutline(rig);
  const outlineTag = nameTag();
  holder.add(outlineTag.object);
  labels.push(outlineTag.object);
  let eff = buildEffects(22);
  let buildKey = '';
  // ---- stage 63c: other factors (age, carrying, footwear); drawn parts are made here, in the rest pose ----
  const HEEL_H = 0.07;
  applyDofs(rig, zeroDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const restQ = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion()).invert();
  const shoeMat = mat(0x9f1239);
  // a heel block under each heel; its bottom is the contact point when heels are worn
  const heels = rig.legs.map((Lg) => {
    const h = Lg.heel.getWorldPosition(V());
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.045, HEEL_H, 0.05), shoeMat);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.01, Lg.tip.getWorldPosition(V()).distanceTo(h) + 0.02), shoeMat);
    const bottom = new THREE.Object3D();
    Lg.foot.add(blk, sole, bottom);
    blk.position.copy(Lg.foot.worldToLocal(h.clone().add(V(0, -HEEL_H / 2, 0.015))));
    sole.position.copy(Lg.foot.worldToLocal(h.clone().lerp(Lg.tip.getWorldPosition(V()), 0.5).add(V(0, 0.004, 0))));
    blk.quaternion.copy(restQ(Lg.foot));
    sole.quaternion.copy(blk.quaternion);
    bottom.position.copy(Lg.foot.worldToLocal(h.clone().add(V(0, -HEEL_H, 0.015))));
    blk.visible = sole.visible = false;
    return { blk, sole, bottom };
  });
  const heelSpan = rig.legs[0].heel.getWorldPosition(V()).distanceTo(rig.legs[0].ball.getWorldPosition(V()));
  const HEEL_DEG = (Math.asin(Math.min(0.9, HEEL_H / heelSpan)) * 180) / Math.PI; // ankle plantarflexion that stands the heel on the floor
  // backpack on the upper back (on T7, so it follows the trunk)
  const packMat = mat(0x1d4ed8, 0.92);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.12), packMat);
  rig.level.T7.add(pack);
  pack.position.copy(rig.level.T7.worldToLocal(rig.level.T7.getWorldPosition(V()).add(V(0, -0.06, -0.085))));
  pack.quaternion.copy(restQ(rig.level.T7));
  pack.visible = false;
  // a bag held in the right hand (hangs straight down, placed each frame)
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.3), packMat);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, 0.012), mat(0x334155));
  holder.add(bag, handle);
  bag.visible = handle.visible = false;
  const facTags = { carry: nameTag(), shoes: nameTag(), age: nameTag() };
  for (const t of Object.values(facTags)) { holder.add(t.object); labels.push(t.object); }
  let fac = { older: false, carry: 'none', load: 0, share: 0, heels: false, step: 1, stance: 0, lean: 0, side: 0 };
  const factors = (mass: number) => {
    const older = values.age === 'older';
    const carry = ['backpack', 'hand'].includes(String(values.carry)) ? String(values.carry) : 'none';
    const load = carry === 'none' ? 0 : clamp(num('load', 10), 0, 30);
    const share = load / mass;
    const hl = values.shoes === 'heels';
    return {
      older, carry, load, share, heels: hl,
      step: (older ? 0.95 : 1) * (hl ? 0.92 : 1) * (1 - 0.12 * share),
      stance: (older ? 0.02 : 0) + 0.06 * share + (hl ? 0.01 : 0),
      lean: carry === 'backpack' ? Math.min(14, 40 * share) : 0, // forward lean of the trunk, degrees
      side: carry === 'hand' ? Math.min(12, 35 * share) : 0, // lean to the left, away from the bag
    };
  };
  const applyBuild = () => {
    const h = clamp(num('height', 175), 140, 205), m = clamp(num('mass', 70), 30, 160);
    const bmi = bmiOf(m, h);
    eff = buildEffects(bmi);
    fac = factors(m);
    rig.root.scale.setScalar(h / 100 / H0);
    outline.setBuild(bmi);
    outline.setVisible(values.outline !== false);
    for (const hb of heels) hb.blk.visible = hb.sole.visible = fac.heels;
    contact = fac.heels ? [heels[0].bottom, R.ball, R.tip, heels[1].bottom, L.ball, L.tip] : [R.heel, R.ball, R.tip, L.heel, L.ball, L.tip];
    pack.visible = fac.carry === 'backpack' && fac.load > 0;
    pack.scale.setScalar(0.65 + 0.45 * Math.min(1, fac.load / 20));
    buildKey = `${h}|${m}|${fac.older}|${fac.carry}|${fac.load}|${fac.heels}`;
    return { h, m, bmi };
  };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const R = rig.legs[0], L = rig.legs[1];

  /** The normal walk, with the swing of the legs scaled by s (1 = typical step). */
  const dofsAt = (phi: number, s: number): Dofs => {
    // each leg's stance lengthens with BMI (60% of its cycle at BMI 22, about 64% at 40)
    const st = eff.stance + fac.stance;
    const warp = (u: number) => { const f = fract(u); return f < st ? (f * 0.6) / st : 0.6 + ((f - st) * 0.4) / (1 - st); };
    const d = gaitDofs('normal', warp(phi), false);
    const dl = gaitDofs('normal', warp(phi + 0.5) - 0.5, false);
    d.legs[1] = dl.legs[1];
    d.arms[1] = dl.arms[1];
    s *= eff.step * fac.step;
    for (const g of d.legs) {
      g.flex = 10 + s * (g.flex - 10);
      g.knee = g.knee * (0.55 + 0.45 * s);
      g.dorsi *= 0.6 + 0.4 * s;
      g.toes *= s;
    }
    d.rot *= s;
    // wider steps, arms held out from the trunk, more side-to-side sway
    const wDeg = (Math.atan(eff.widthAdd / 2 / 0.8) * 180) / Math.PI;
    for (const g of d.legs) g.abd += wDeg;
    for (const a of d.arms) a.abd += eff.armAbd;
    d.obl *= eff.sway;
    for (const k of Object.keys(d.lat) as (keyof typeof d.lat)[]) d.lat[k] = (d.lat[k] ?? 0) * eff.sway;
    // stage 63c: other factors
    if (fac.older) {
      for (const g of d.legs) {
        if (g.flex < 0) g.flex *= 0.75; // less hip extension at the end of stance
        if (g.dorsi < 0) g.dorsi *= 0.7; // less push-off
        g.toes *= 0.7;
        g.knee = g.knee * 0.92 + 4; // a little more bent throughout
      }
      for (const a of d.arms) a.flex *= 0.6;
      spread(d.curve, 'T2', 'T10', 14); // a rounder upper back
    }
    if (fac.lean) { d.trunkTarget += fac.lean; d.tilt += fac.lean * 0.3; }
    if (fac.side) {
      spread(d.lat, 'L3', 'T6', -fac.side);
      d.arms[0] = { flex: 0.2 * d.arms[0].flex, abd: 8, elbow: 4 };
      d.arms[1].abd += Math.min(18, fac.side * 1.6);
    }
    if (fac.heels) for (const g of d.legs) { g.dorsi -= HEEL_DEG; g.knee += 5; g.toes = Math.max(g.toes, HEEL_DEG * 0.8); }
    return d;
  };
  let contact: THREE.Object3D[] = [R.heel, R.ball, R.tip, L.heel, L.ball, L.tip];
  /** Pose at phi and put the lowest contact point on the floor; returns the lowest contact. */
  function pose(phi: number, s: number) {
    const d = dofsAt(phi, s);
    applyDofs(rig, d);
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    let low = Infinity, lowO = contact[0];
    for (const o of contact) { const y = wp(o).y; if (y < low) { low = y; lowO = o; } }
    rig.root.position.y = rig.floorY - low;
    rig.root.updateMatrixWorld(true);
    return { d, lowO };
  }
  // the floor's movement over one cycle, measured from the planted foot (recomputed when the step changes)
  let cache: { s: number; key: string; off: number[]; D: number; gR: number; gL: number; xR: number; xL: number } | undefined;
  function walk(s: number) {
    if (cache && cache.s === s && cache.key === buildKey) return cache;
    // the floor moves with the standing foot (right for the first half of the cycle, left for the second): its lowest
    // point is the one in contact, and the floor moves by that point's step back between samples
    const off: number[] = [0];
    const posAt = (i: number) => { pose(i / N, s); return contact.map((o) => wp(o)); };
    let prev = posAt(0);
    for (let i = 1; i <= N; i++) {
      const cur = posAt(i);
      const foot = i / N < 0.5 ? [0, 1, 2] : [3, 4, 5];
      let c = foot[0];
      for (const k of foot) if (cur[k].y < cur[c].y) c = k;
      off.push(off[i - 1] + (cur[c].z - prev[c].z));
      prev = cur;
    }
    pose(0, s);
    const hR = wp(contact[0]);
    pose(0.5, s);
    const hL = wp(contact[3]);
    cache = { s, key: buildKey, off, D: off[N] - off[0], gR: hR.z - off[0], gL: hL.z - off[N / 2], xR: hR.x, xL: hL.x };
    return cache;
  }

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const a of arcs) a.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    for (const p of pts) p.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const p of prints) p.visible = false;
    for (const b of Object.values(bands)) b.set(V(), V(), 0, '', false);
    holder.rotation.set(0, 0, 0);
    holder.position.set(0, 0, 0);
  }

  // ---------------- spatial and temporal ----------------
  function spatial(r: Readout[], show: boolean, phi: number) {
    const s = clamp(num('step', 100), 50, 130) / 100;
    const cad = clamp(num('cadence', 110), 60, 140) * (1 - 0.03 * eff.k); // a slightly lower cadence with a higher BMI
    const w = walk(s);
    const i = Math.round(fract(phi) * N);
    pose(phi, s);
    const off = w.off[i];
    // footprints: right and left heel strikes, one cycle apart
    const P: { z: number; x: number; right: boolean; k: number }[] = [];
    for (let k = -1; k <= 2; k++) { P.push({ z: w.gR - k * w.D + off, x: w.xR, right: true, k }); P.push({ z: w.gL - k * w.D + off, x: w.xL, right: false, k }); }
    P.forEach((p, j) => { const m = prints[j]; m.visible = Math.abs(p.z) < 1.6; m.position.set(p.x, rig.floorY - 0.008, p.z + 0.09); });
    const stride = Math.abs(w.D), step = Math.abs(w.gL - w.gR);
    const width = Math.abs(w.xR - w.xL);
    // measures between the prints nearest the walker
    const r0 = P.find((p) => p.right && p.k === 0)!, l0 = P.find((p) => !p.right && p.k === (w.gL > w.gR ? 0 : 1))!, r1 = P.find((p) => p.right && p.k === 1)!;
    const y = rig.floorY + 0.004;
    meas[0].set(V(0.2, y, r0.z), V(0.2, y, l0.z), show ? `Step length ${(step * 100).toFixed(0)} cm` : 'Step length', true);
    meas[1].set(V(0.3, y, r0.z), V(0.3, y, r1.z), show ? `Stride length ${(stride * 100).toFixed(0)} cm` : 'Stride length', true);
    meas[2].set(V(r0.x, y, r0.z - 0.03), V(l0.x, y, r0.z - 0.03), `Step width ${(width * 100).toFixed(0)} cm (heel centres)`, true);
    names[0].set(V(r0.x, y, r0.z), 'Right heel strike', true);
    names[1].set(V(l0.x, y, l0.z), 'Left heel strike', true);
    phaseTag.set(wp(R.foot).add(V(0, 0.05, 0.1)), `Right leg: ${phaseName(phi)} (${isStance(phi) ? 'stance' : 'swing'})`, true);
    const speed = (stride * cad) / 2 / 60;
    r.push({ label: 'Position in the cycle (right heel strike = 0%)', value: `${Math.round(fract(phi) * 100)}%: ${phaseName(phi)}` });
    r.push({ label: 'Step length (right heel to the next left heel, measured on the walker)', value: show ? `${(step * 100).toFixed(0)} cm` : 'Reveal to see' });
    r.push({ label: 'Stride length (right heel to the next right heel = two steps)', value: show ? `${(stride * 100).toFixed(0)} cm` : 'Reveal to see' });
    r.push({ label: 'Step width', value: `${(width * 100).toFixed(0)} cm (typically 5–13 cm between heel centres)` });
    r.push({ label: 'Cadence', value: `${Math.round(cad)} steps a minute (typical adult 100–120)` });
    r.push({ label: 'Walking speed = stride length × cadence ÷ 2', value: show ? `${speed.toFixed(2)} m/s (${(speed * 3.6).toFixed(1)} km/h); typical comfortable speed about 1.2–1.4 m/s` : 'Reveal to see', tone: show ? (speed < 0.8 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Stance and swing', value: `Stance about ${Math.round((eff.stance + fac.stance) * 100)}%, swing about ${Math.round((1 - eff.stance - fac.stance) * 100)}% of each leg's cycle; both feet on the floor (double support) about ${Math.round((eff.stance + fac.stance - 0.5) * 200)}% of the cycle` });
    r.push({ label: 'Measured as built', value: `At the typical step this skeleton steps ${(Math.abs(walk(1).gL - walk(1).gR) * 100).toFixed(0)} cm` });
    walk(s); // put the cache back for this step
    pose(phi, s);
  }

  // ---------------- three planes ----------------
  const planeCurves = (plane: string) => {
    const a: [number, number][] = [], b: [number, number][] = [], c: [number, number][] = [];
    for (let k = 0; k <= 50; k++) {
      const d = dofsAt(k / 50, 1), x = k * 2;
      if (plane === 'sagittal') { a.push([x, d.legs[0].flex]); b.push([x, d.legs[0].knee]); c.push([x, d.legs[0].dorsi]); }
      else if (plane === 'frontal') { a.push([x, d.obl]); b.push([x, Object.values(d.lat).reduce((p, q) => p + (q ?? 0), 0)]); }
      else { a.push([x, d.rot]); b.push([x, d.rot + Object.values(d.twist).reduce((p, q) => p + (q ?? 0), 0)]); }
    }
    return { a, b, c };
  };
  function planes(r: Readout[], show: boolean, phi: number) {
    const plane = ['sagittal', 'frontal', 'transverse'].includes(String(values.plane)) ? String(values.plane) : 'sagittal';
    const { d } = pose(phi, 1);
    if (plane === 'frontal') holder.rotation.y = -Math.PI / 2;
    if (plane === 'transverse') { holder.rotation.z = Math.PI / 2; holder.position.set(1.2, 0.75, 0); } // seen from above, the head nearest
    else holder.position.set(0, 0, 0);
    const hip = wp(R.thigh), knee = wp(R.shank), ank = wp(R.foot), toe = wp(R.ball);
    if (plane === 'sagittal') {
      arcs[0].set(hip, V(0, -1, 0), knee.clone().sub(hip), 0.1, show ? `Hip ${d.legs[0].flex >= 0 ? 'flexion' : 'extension'} ${Math.abs(Math.round(d.legs[0].flex))}°` : 'Hip angle', true);
      arcs[1].set(knee, knee.clone().sub(hip), ank.clone().sub(knee), 0.08, show ? `Knee flexion ${Math.round(d.legs[0].knee)}°` : 'Knee angle', true);
      arcs[2].set(ank, knee.clone().sub(ank), toe.clone().sub(ank), 0.06, show ? `Ankle ${d.legs[0].dorsi >= 0 ? 'dorsiflexion' : 'plantarflexion'} ${Math.abs(Math.round(d.legs[0].dorsi))}°` : 'Ankle angle', true);
    } else if (plane === 'frontal') {
      const hl = wp(L.thigh);
      meas[0].set(hip, hl, show ? `Pelvis: ${d.obl >= 0 ? 'right' : 'left'} side ${Math.abs(d.obl).toFixed(0)}° lower` : 'Line across the hip joints', true);
      names[0].set(wp(rig.pelvis).add(V(0, 0.08, 0.05)), 'Pelvis', true);
      names[1].set(wp(rig.level.T7), 'Trunk (thoracic spine)', true);
    } else {
      const hl = wp(L.thigh), sR = wp(rig.arms[0].arm), sL = wp(rig.arms[1].arm);
      meas[0].set(hip, hl, show ? `Pelvis turned ${Math.abs(d.rot).toFixed(0)}° (${d.rot >= 0 ? 'right side forward' : 'left side forward'})` : 'Line across the hip joints', true);
      meas[1].set(sR, sL, 'Line across the shoulders: turns the other way', true);
      names[0].set(wp(rig.pelvis).add(V(0, 0, 0.08)), 'Pelvis (seen from above)', true);
      names[1].set(wp(rig.level.T2), 'Shoulders and thorax', true);
    }
    names[2].set(wp(rig.pelvis).add(V(-0.1, -0.02, -0.03)), 'Hip abductors (gluteus medius) of the standing leg hold the pelvis', true);
    if (plane === 'sagittal') names[3].set(wp(rig.pelvis).add(V(0, 0.08, 0.05)), 'Pelvis', true);
    phaseTag.set(wp(R.foot).add(V(0, 0.05, 0.1)), `Right leg: ${phaseName(phi)}`, true);
    const c = planeCurves(plane);
    const pc = fract(phi) * 100;
    r.push({ label: 'Plane', value: plane === 'sagittal' ? 'Sagittal (seen from the side): flexion and extension' : plane === 'frontal' ? 'Frontal (seen from the front): side-to-side tilt and sway' : 'Transverse (seen from above): turning of the pelvis and thorax' });
    r.push({ label: 'Position in the cycle', value: `${Math.round(pc)}%: ${phaseName(phi)}` });
    if (plane === 'sagittal') {
      r.push({ label: 'Right hip, knee, ankle', value: show ? `${Math.round(d.legs[0].flex)}°, ${Math.round(d.legs[0].knee)}°, ${Math.round(d.legs[0].dorsi)}°` : 'Reveal to see' });
      r.push({ label: 'Joint angles through the cycle', value: `${Math.round(pc)}%`, curve: { title: 'Right hip flexion, knee flexion and ankle dorsiflexion through one gait cycle (typical values)', x: 'Gait cycle (%)', y: 'Angle (°)', xMin: 0, xMax: 100, yMin: -20, yMax: 70,
        series: [{ label: 'Hip', color: '#dc2626', points: c.a }, { label: 'Knee', color: '#0d9488', points: c.b }, { label: 'Ankle', color: '#2563eb', points: c.c }], at: [pc, d.legs[0].knee], marks: [{ x: 60, label: 'Toe off' }] } });
      r.push({ label: 'Typical ranges', value: 'Hip about 30° flexion to 10° extension; knee two waves, about 15–20° in loading and 60° in swing; ankle about 10° dorsiflexion to 15° plantarflexion' });
    } else if (plane === 'frontal') {
      r.push({ label: 'Pelvic drop and trunk lean now', value: show ? `${d.obl.toFixed(1)}° and ${Object.values(d.lat).reduce((p, q) => p + (q ?? 0), 0).toFixed(1)}°` : 'Reveal to see' });
      r.push({ label: 'Through the cycle', value: `${Math.round(pc)}%`, curve: { title: 'Pelvic drop (right side down +) and trunk lean through one gait cycle', x: 'Gait cycle (%)', y: 'Angle (°)', xMin: 0, xMax: 100, yMin: -8, yMax: 8,
        series: [{ label: 'Pelvis', color: '#dc2626', points: c.a }, { label: 'Trunk lean', color: '#0d9488', points: c.b }], at: [pc, d.obl], marks: [{ x: 50, label: 'Left heel strike' }] } });
      r.push({ label: 'What happens', value: 'The pelvis drops about 4° on the side of the swinging leg, held by the hip abductors of the standing leg; the body shifts over each standing foot' });
    } else {
      r.push({ label: 'Pelvic rotation now', value: show ? `${d.rot.toFixed(1)}°` : 'Reveal to see' });
      r.push({ label: 'Through the cycle', value: `${Math.round(pc)}%`, curve: { title: 'Pelvic and thoracic rotation (right side forward +) through one gait cycle', x: 'Gait cycle (%)', y: 'Angle (°)', xMin: 0, xMax: 100, yMin: -10, yMax: 10,
        series: [{ label: 'Pelvis', color: '#dc2626', points: c.a }, { label: 'Thorax', color: '#0d9488', points: c.b }], at: [pc, d.rot], marks: [{ x: 50, label: 'Left heel strike' }] } });
      r.push({ label: 'What happens', value: 'The pelvis turns about 4° each way, bringing the swinging leg\'s side forward and lengthening the step; the thorax and arms turn the other way, which balances the turning of the body' });
    }
  }

  // ---------------- ground reaction force and joint moments ----------------
  function momentsAt(phi: number, mass: number) {
    const { d } = pose(phi, 1);
    const ph = fract(phi);
    const W = mass * G;
    if (ph > 0.6) return { d, F: V(), cop: wp(R.heel), M: { hip: 0, knee: 0, ankle: 0 }, ph };
    const heel = wp(R.heel), ball = wp(R.ball), tip = wp(R.tip);
    const cop = ph < 0.45 ? heel.clone().lerp(ball, ph / 0.45) : ball.clone().lerp(tip, (ph - 0.45) / 0.15 * 0.6);
    cop.y = rig.floorY;
    const F = V(0, lerpTable(GRF_V, ph) * W, lerpTable(GRF_AP, ph) * W);
    const mom = (j: THREE.Vector3) => cop.clone().sub(j).cross(F).x;
    const hip = wp(R.thigh), knee = wp(R.shank), ank = wp(R.foot);
    // internal moments (N·m/kg): + extensor at the hip and knee, + plantarflexor at the ankle
    return { d, F, cop, ph, M: { hip: -mom(hip) / mass, knee: mom(knee) / mass, ankle: -mom(ank) / mass } };
  }
  function moments(r: Readout[], show: boolean, phi: number) {
    const mass = clamp(num('mass', 70), 30, 150);
    // the curves first (they pose the walker), then the moment shown
    const ch: [number, number][] = [], ck: [number, number][] = [], ca: [number, number][] = [], cf: [number, number][] = [];
    for (let k = 0; k <= 60; k += 2) { const m = momentsAt(k / 100, mass); ch.push([k, m.M.hip]); ck.push([k, m.M.knee]); ca.push([k, m.M.ankle]); cf.push([k, lerpTable(GRF_V, k / 100)]); }
    const m = momentsAt(phi, mass);
    const hip = wp(R.thigh), knee = wp(R.shank), ank = wp(R.foot);
    const Fl = m.F.length();
    if (Fl > 1) {
      const u = m.F.clone().normalize();
      arrows.grf.set(m.cop, u.clone().multiplyScalar(0.2 + 0.5 * (Fl / (70 * G))), show ? `Ground reaction force ${Math.round(Fl)} N (${(Fl / (mass * G)).toFixed(2)} × body weight)` : 'Ground reaction force', true);
      pts[0].set(m.cop, 'Centre of pressure (under the foot)', true);
      const foot = (j: THREE.Vector3) => m.cop.clone().addScaledVector(u, j.clone().sub(m.cop).dot(u));
      meas[0].set(hip, foot(hip), show ? `Hip: force passes ${(m.M.hip >= 0 ? 'in front' : 'behind')}` : 'Hip moment arm', true);
      meas[1].set(knee, foot(knee), show ? `Knee: force passes ${(m.M.knee >= 0 ? 'behind' : 'in front')}` : 'Knee moment arm', true);
      meas[2].set(ank, foot(ank), show ? `Ankle: force passes ${(m.M.ankle >= 0 ? 'in front' : 'behind')}` : 'Ankle moment arm', true);
    } else tags.a.set(wp(R.foot).add(V(0, 0.1, 0.1)), 'Swing: no ground reaction force on this foot', true);
    const PT = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
    const nm: [THREE.Vector3, string][] = [
      [PT(rig.pelvis, -0.08, 0.02, 0.06), 'Iliopsoas (hip flexor)'], [PT(rig.pelvis, -0.07, 0.0, -0.11), 'Gluteus maximus'],
      [PT(R.thigh, 0, -0.2, 0.07), 'Quadriceps'], [PT(R.thigh, 0, -0.25, -0.06), 'Hamstrings'],
      [PT(R.shank, 0, -0.15, 0.04), 'Tibialis anterior'], [PT(R.shank, 0, -0.12, -0.06), 'Calf (gastrocnemius, soleus)'],
      [PT(R.shank, 0.01, -0.25, 0.0), 'Tibia'], [PT(R.thigh, 0.0, -0.12, 0.0), 'Femur'],
    ];
    nm.forEach(([p, t], k) => names[k].set(p, t, true));
    const word = (x: number, pos: string, neg: string) => (Math.abs(x) < 0.05 ? 'about zero' : `${Math.abs(x).toFixed(2)} N·m/kg ${x > 0 ? pos : neg}`);
    phaseTag.set(wp(R.foot).add(V(0, 0.05, 0.12)), `Right leg: ${phaseName(phi)}`, true);
    r.push({ label: 'Position in the cycle', value: `${Math.round(m.ph * 100)}%: ${phaseName(phi)}` });
    r.push({ label: 'Ground reaction force on the right foot', value: show ? `${(Fl / (mass * G)).toFixed(2)} × body weight` : 'Reveal to see' });
    r.push({ label: 'Hip moment (internal; force × distance)', value: show ? word(m.M.hip, 'extensor (gluteus maximus, hamstrings)', 'flexor (iliopsoas)') : 'Reveal to see' });
    r.push({ label: 'Knee moment', value: show ? word(m.M.knee, 'extensor (quadriceps)', 'flexor (hamstrings, gastrocnemius)') : 'Reveal to see' });
    r.push({ label: 'Ankle moment', value: show ? word(m.M.ankle, 'plantarflexor (calf)', 'dorsiflexor (tibialis anterior)') : 'Reveal to see' });
    r.push({ label: 'Joint moments through stance', value: `${Math.round(m.ph * 100)}%`, curve: { title: 'Internal moments at the right hip, knee and ankle in stance, from the ground reaction force (+ = extensor; ankle + = plantarflexor)', x: 'Gait cycle (%)', y: 'Moment (N·m/kg)', xMin: 0, xMax: 60, yMin: -1.2, yMax: 1.8,
      series: [{ label: 'Hip', color: '#dc2626', points: ch }, { label: 'Knee', color: '#0d9488', points: ck }, { label: 'Ankle', color: '#2563eb', points: ca }], at: m.ph <= 0.6 ? [m.ph * 100, m.M.ankle] : undefined, marks: [{ x: 10, label: 'Loading' }, { x: 50, label: 'Push-off' }] } });
    r.push({ label: 'Ground reaction force through stance', value: 'Two peaks of about 1.1 × body weight', curve: { title: 'Vertical ground reaction force under one foot (typical shape)', x: 'Gait cycle (%)', y: '× body weight', xMin: 0, xMax: 60, yMin: 0, yMax: 1.3, series: [{ label: 'Vertical force', color: '#16a34a', points: cf }], at: m.ph <= 0.6 ? [m.ph * 100, lerpTable(GRF_V, m.ph)] : undefined } });
    r.push({ label: 'Typical peaks (inverse dynamics, Winter)', value: 'Ankle plantarflexor about 1.5 N·m/kg near push-off; knee extensor about 0.5–0.8 in loading; hip extensor early and flexor late in stance, about 0.6–1.0' });
    r.push({ label: 'How these are estimated', value: 'Force × perpendicular distance from each joint (the force vector method); the weight and acceleration of the leg are left out, so the hip and knee values are rough' });
    pose(phi, 1);
  }

  // ---------------- muscles ----------------
  function muscles(r: Readout[], show: boolean, phi: number) {
    pose(phi, 1);
    const pc = fract(phi) * 100;
    const P = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
    const th = R.thigh, sh = R.shank;
    const ends: Record<string, [THREE.Vector3, THREE.Vector3]> = {
      gmax: [P(rig.pelvis, -0.06, 0.05, -0.1), P(th, 0, -0.1, -0.04)],
      gmed: [P(rig.pelvis, -0.12, 0.08, -0.02), P(th, -0.04, -0.02, 0)],
      ham: [P(th, 0, -0.06, -0.05), P(th, 0, -0.38, -0.05)],
      quad: [P(th, 0, -0.06, 0.055), P(th, 0, -0.36, 0.06)],
      ta: [P(sh, 0, -0.06, 0.03), P(sh, 0, -0.3, 0.035)],
      calf: [P(sh, 0, -0.04, -0.045), P(sh, 0, -0.24, -0.04)],
      ilio: [P(rig.level.L3, -0.04, 0, 0.02), P(th, 0.01, -0.06, 0.02)],
      es: [P(rig.level.L4, -0.03, 0, -0.06), P(rig.level.T10, -0.03, 0, -0.06)],
    };
    const series: { label: string; color: string; points: [number, number][] }[] = [];
    const cols = ['#b45309', '#d97706', '#7c3aed', '#dc2626', '#2563eb', '#0f766e', '#db2777', '#475569'];
    const now: string[] = [];
    MUSCLES.forEach((mu, i) => {
      const { a, what } = act(mu.on, pc);
      const [e0, e1] = ends[mu.key];
      bands[mu.key].set(e0, e1, a, a > 0.15 && show ? `${mu.name}: ${what}` : mu.name, true);
      if (a > 0.15) now.push(`${mu.name}: ${what}`);
      const pts2: [number, number][] = [];
      for (let x = 0; x <= 100; x += 2) pts2.push([x, act(mu.on, x).a * 0.8 + (MUSCLES.length - 1 - i)]);
      series.push({ label: mu.name, color: cols[i], points: pts2 });
    });
    phaseTag.set(wp(R.foot).add(V(0, 0.05, 0.12)), `Right leg: ${phaseName(phi)}`, true);
    r.push({ label: 'Position in the cycle', value: `${Math.round(pc)}%: ${phaseName(phi)}` });
    r.push({ label: 'Working now (right leg and back)', value: show ? (now.length ? now.join('; ') : 'Little activity: the leg swings mostly by momentum') : 'Reveal to see' });
    r.push({ label: 'When each muscle works', value: `${Math.round(pc)}%`, curve: { title: 'When each muscle group works through one gait cycle (one row each; after Perry and Burnfield)', x: 'Gait cycle (%)', y: 'Muscle (one row each)', xMin: 0, xMax: 100, yMin: 0, yMax: MUSCLES.length, series, at: [pc, 0.2], marks: [{ x: 60, label: 'Toe off' }] } });
    r.push({ label: 'Pattern', value: 'Most muscles work briefly, around heel strike and push-off, and often while lengthening to control the movement; the swing is largely passive' });
  }

  const PTo = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
  /** stage 63c: draw and explain the other factors (after the walker is posed) */
  function factorView(r: Readout[]) {
    for (const t of Object.values(facTags)) t.set(V(), '', false);
    const inHand = fac.carry === 'hand' && fac.load > 0;
    bag.visible = handle.visible = inHand;
    if (inHand) {
      const hand = wp(rig.arms[0].hand), fore = wp(rig.arms[0].fore);
      const grip = hand.clone().add(hand.clone().sub(fore).normalize().multiplyScalar(0.06));
      const sc = 0.65 + 0.45 * Math.min(1, fac.load / 20);
      bag.scale.setScalar(sc);
      bag.position.copy(grip).add(V(0, -0.05 - 0.12 * sc, 0));
      handle.position.copy(grip).add(V(0, -0.025, 0));
      facTags.carry.set(bag.position.clone().add(V(-0.08, 0, 0)), `Bag in the right hand: ${fac.load} kg`, true);
    }
    if (pack.visible) facTags.carry.set(PTo(rig.level.T7, -0.18, -0.06, -0.12), `Backpack: ${fac.load} kg`, true);
    if (fac.heels) facTags.shoes.set(wp(heels[0].bottom), 'High heel (7 cm)', true);
    if (fac.older) facTags.age.set(PTo(rig.level.T6, 0, 0, -0.08), 'Older adult: rounder upper back', true);
    const any = fac.older || fac.carry !== 'none' || fac.heels;
    if (!any || mode === 'moments' || mode === 'muscles') return;
    if (fac.older) r.push({ label: 'Older adult (healthy, about 70 years)', value: 'Shorter steps and longer double support, less hip extension and push-off at the ankle, knees a little more bent, arms swing less: a steadier but slower walk (Murray et al. 1969; Winter et al. 1990)', tone: 'warn' });
    if (fac.carry === 'backpack') r.push({ label: 'Backpack', value: `${fac.load} kg (${Math.round(fac.share * 100)}% of body weight): the trunk leans about ${fac.lean.toFixed(0)}° forward to keep the centre of gravity over the feet, and stance and double support lengthen (Kinoshita 1985). Guide: keep it to about 10–15% of body weight`, tone: fac.share > 0.15 ? 'bad' : fac.share > 0.1 ? 'warn' : 'ok' });
    if (fac.carry === 'hand') r.push({ label: 'Bag in the right hand', value: `${fac.load} kg: the trunk leans about ${fac.side.toFixed(0)}° to the left, away from the bag, and the left arm moves out as a counterweight; the right arm stops swinging. A load in one hand also raises the work of the hip abductors on the opposite side (Neumann 1989)`, tone: fac.share > 0.1 ? 'warn' : undefined });
    if (fac.carry !== 'none') r.push({ label: 'Total weight on the feet', value: `${Math.round(clamp(num('mass', 70), 30, 160) * G + fac.load * G)} N (body ${Math.round(clamp(num('mass', 70), 30, 160))} kg + load ${fac.load} kg)` });
    if (fac.heels) r.push({ label: 'High heels (7 cm)', value: `The ankle is held about ${HEEL_DEG.toFixed(0)}° more plantarflexed than in flat shoes, with the toes extended; the knee bends more at heel strike, the steps are shorter and the forefoot carries more of the load (Snow and Williams 1994; Esenyel et al. 2003)`, tone: 'warn' });
  }
  function update() {
    hideAll();
    outlineTag.set(V(), '', false);
    const show = values.hideAnswer !== true;
    const phi = tAnim !== undefined ? tAnim : clamp(num('phase', 10), 0, 100) / 100;
    const r: Readout[] = [];
    const b = applyBuild();
    if (mode === 'planes') planes(r, show, phi);
    else if (mode === 'moments') moments(r, show, phi);
    else if (mode === 'muscles') muscles(r, show, phi);
    else spatial(r, show, phi);
    if (outline.visible) outlineTag.set(PTo(rig.level.L3, 0.1, 0, 0.16), 'Body outline (simplified): wider with a higher BMI', true);
    factorView(r);
    if (mode !== 'muscles') {
      r.push({ label: 'Body build', value: `${Math.round(b.h)} cm, ${Math.round(b.m)} kg: BMI ${b.bmi.toFixed(1)} (${bmiWords(b.bmi)})` });
      if (b.bmi >= 25) r.push({ label: 'Walking with a higher BMI (published comparisons)', value: `Slower and shorter steps, steps ${Math.round(eff.widthAdd * 100)} cm wider, stance ${Math.round(eff.stance * 100)}% instead of 60%, arms held out about ${Math.round(eff.armAbd)}° more, more side-to-side sway; forces in newtons rise with the mass`, tone: 'warn' });
    }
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
      // stage 63b: the walk plays at its cadence (110 steps a minute = 2.2 s a cycle, the class's half speed)
      const cad = clamp(num('cadence', 110), 60, 140) * (1 - 0.03 * eff.k);
      tAnim = t > 0 ? fract(t / (2.2 * (110 / cad))) : undefined;
      update();
    },
    readouts: () => out,
  };
}
