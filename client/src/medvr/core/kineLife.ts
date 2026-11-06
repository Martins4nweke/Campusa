// Across the lifespan, on the atlas skeleton (stage 63): Z-Anatomy bones posed through the kineBody.ts rig.
//   mode 'gowers'      Gowers' sign: rising from the floor with weak hip extensors (e.g. Duchenne muscular dystrophy):
//                      four-point kneeling, a wide "bear" stance, then the hands walk up the legs. The hip extensor moment
//                      needed (weight above the hips × its distance in front of them) against the weak muscles' strength;
//                      the arms make up the difference.
//   mode 'milestones'  gross motor milestones from birth to 18 months, with the WHO windows of achievement. The infant is a
//                      Simplified model: the adult bones scaled down with a larger head (said on screen).
//   mode 'frailty'     frailty and sarcopenia: rising from a chair at different ages and levels of frailty; the knee extensor
//                      demand at seat-off against the strength left; grip strength and walking speed against the cut-offs.
// Teaching values (said on screen): strengths, the demand at seat-off, the yearly loss of strength, the poses.
// Sources: Gowers 1886; Mercuri et al. 2019; WHO Multicentre Growth Reference Study Group 2006; Cruz-Jentoft et al.
// 2019; Fried et al. 2001; Winter 2009.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, spread, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, sm, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';
import { rigTools } from './kineRigTools';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// WHO windows of achievement (months: 1st percentile, median, 99th percentile)
const WHO: [string, number, number, number][] = [
  ['Sitting without support', 3.8, 5.9, 9.2],
  ['Standing with help', 4.8, 7.4, 11.4],
  ['Crawling on hands and knees', 5.2, 8.3, 13.5],
  ['Walking with help', 5.9, 9.0, 13.7],
  ['Standing alone', 6.9, 10.8, 16.9],
  ['Walking alone', 8.2, 12.0, 17.6],
];

export async function buildLife(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'gowers');
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const T = rigTools(rig, wp);
  const F0 = rig.floorY;
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  add(floor);
  const mat2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 1.2), mat(0x1e3a8a));
  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), mat(0x334155));
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.36), mat(0x475569));
  const armL = armR.clone();
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.35), mat(0x475569));
  add(mat2, chair, armR, armL, table);
  const arrows = { w: forceArrow('#7c3aed', 0.004), arm: forceArrow('#0f766e', 0.004) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const tags = { a: tag('#334155'), b: tag('#dc2626') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 2 }, (_, i) => measureLine(['#dc2626', '#0d9488'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const pts = Array.from({ length: 2 }, () => pointMark('#7c3aed', 0.007));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }

  let values: PlayValues = { mode, phase: 60, weak: true, age: 9, status: 'robust', sex: 'female', ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const R = rig.legs[0];

  /** Put the lowest bone on the floor (or at height y), the pelvis over the middle. */
  function rest(y = F0) {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const p = root.worldToLocal(rig.pelvis.getWorldPosition(V()));
    rig.root.position.x -= p.x;
    rig.root.position.y += y - root.worldToLocal(box.min.clone()).y;
    rig.root.updateMatrixWorld(true);
  }
  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const p of pts) p.set(V(), '', false);
    mat2.visible = chair.visible = armR.visible = armL.visible = table.visible = false;
    rig.root.rotation.set(0, 0, 0);
    rig.root.scale.setScalar(1);
    rig.skull.scale.setScalar(1);
  }
  /** Hip extensor moment per leg (N·m/kg): the weight above the hips × its distance in front of them. */
  function hipMoment() {
    rig.root.updateMatrixWorld(true);
    const l5 = wp(rig.level.L5), c7 = wp(rig.level.C7), vx = wp(rig.vertex), hip = wp(rig.pelvis);
    const up: [number, THREE.Vector3][] = [[0.081, c7.clone().lerp(vx, 0.5)], [0.355, l5.clone().lerp(c7, 0.45)], [0.142 * 0.5, hip.clone().lerp(l5, 0.6)]];
    for (const A of rig.arms) { const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand); up.push([0.028, sh.clone().lerp(el, 0.44)], [0.016, el.clone().lerp(wr, 0.43)], [0.006, wr]); }
    let m = 0, mom = 0;
    for (const [f, p] of up) { m += f; mom += f * G * (p.z - hip.z); }
    return { perLeg: mom / 2, m };
  }

  // ---------------- Gowers' sign ----------------
  // key poses: four-point kneeling, bear stance, hands on knees, hands on thighs, upright
  const KEY = [
    { tilt: 90, knee: 90, dorsi: -40, hand: 'floor0' },
    { tilt: 115, knee: 8, dorsi: 25, hand: 'floor1' },
    { tilt: 75, knee: 4, dorsi: 0, hand: 'knee' },
    { tilt: 40, knee: 2, dorsi: 0, hand: 'thigh' },
    { tilt: 0, knee: 0, dorsi: 0, hand: 'side' },
  ];
  function gowers(r: Readout[], show: boolean) {
    const weak = values.weak !== false;
    const p = tAnim !== undefined ? sm(0, 0.85, tAnim) : clamp(num('phase', 60), 0, 100) / 100;
    const x = p * (KEY.length - 1), i = Math.min(KEY.length - 2, Math.floor(x)), s = sm(0, 1, x - i);
    const A = KEY[i], B = KEY[i + 1];
    const d: Dofs = newDofs();
    d.keepLegsVertical = true;
    d.tilt = lerp(A.tilt, B.tilt, s);
    d.trunkTarget = d.tilt;
    d.headLevel = false;
    spread(d.curve, 'C7', 'C1', -Math.min(40, d.tilt * 0.4));
    for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), knee: lerp(A.knee, B.knee, s), dorsi: lerp(A.dorsi, B.dorsi, s), abd: 6 };
    if (!weak && p > 0.3) { d.arms[0] = d.arms[1] = { flex: 10, abd: 10, elbow: 10 }; }
    applyDofs(rig, d);
    rest();
    // where the hands go
    const target = (h: string, k: 0 | 1) => {
      const Lg = rig.legs[k], sh = wp(rig.arms[k].arm);
      if (h === 'floor0') return V(sh.x, F0 + 0.01, sh.z);
      if (h === 'floor1') return V(sh.x * 1.1, F0 + 0.01, wp(Lg.foot).z + 0.45);
      if (h === 'knee') return wp(Lg.shank).add(V(0, 0.05, 0.06));
      if (h === 'thigh') return wp(Lg.thigh).lerp(wp(Lg.shank), 0.45).add(V(0, 0, 0.08));
      return wp(Lg.thigh).lerp(wp(Lg.shank), 0.3).add(V(Lg.side * 0.11, 0, 0));
    };
    let armPush = 0;
    if (weak || p <= 0.3) {
      for (const k of [0, 1] as const) {
        const tg = target(A.hand, k).lerp(target(B.hand, k), s);
        T.reach(d, k, tg, 0, 0.1);
      }
      rest();
      armPush = 1 - sm(0.85, 1, p);
    }
    const hm = hipMoment();
    const mass = 30; // a child of about 9 years (teaching value)
    const strength = (weak ? 0.8 : 3.0); // hip extensor strength per leg, N·m/kg (teaching values)
    const need = Math.max(0, hm.perLeg);
    const share = need / strength;
    mat2.visible = true;
    mat2.position.set(0, F0 - 0.002, 0.1);
    const hip = wp(rig.pelvis);
    const up = wp(rig.level.T8);
    pts[0].set(up, 'Weight of the trunk, head and arms acts here (roughly)', true);
    meas[0].set(V(hip.x, hip.y, hip.z), V(hip.x, hip.y, up.z), show ? `Distance in front of the hips: ${((up.z - hip.z) * 100).toFixed(0)} cm` : 'Distance in front of the hips', Math.abs(up.z - hip.z) > 0.03);
    names[0].set(hip.clone().add(V(-0.1, 0, -0.08)), weak ? 'Gluteus maximus (hip extensors): weak' : 'Gluteus maximus (hip extensors)', true);
    names[1].set(wp(R.thigh).lerp(wp(R.shank), 0.5).add(V(0, 0, 0.07)), weak ? 'Quadriceps: weak' : 'Quadriceps', true);
    names[2].set(wp(R.shank).lerp(wp(R.foot), 0.4).add(V(0, 0, -0.06)), weak ? 'Calf: looks enlarged (pseudohypertrophy, not drawn)' : 'Calf', true);
    if (armPush > 0.05 && weak && p > 0.4) arrows.arm.set(wp(rig.arms[0].hand), V(0, -0.12, 0), 'Hands push on the legs: the arms help extend the hips', show);
    names[3].set(wp(rig.arms[1].hand), p < 0.4 ? 'Hands on the floor' : p < 0.6 ? 'Hands on the knees' : p < 0.85 ? 'Hands on the thighs' : 'Hands by the sides', true);
    const phaseName = p < 0.2 ? 'Four-point kneeling' : p < 0.4 ? 'Wide "bear" stance on hands and feet' : p < 0.6 ? 'Hands on the knees' : p < 0.85 ? 'Hands climb up the thighs' : 'Upright';
    r.push({ label: 'Child', value: weak ? 'Weak hip and knee extensors (as in Duchenne muscular dystrophy)' : 'Normal strength' });
    r.push({ label: 'Stage', value: phaseName });
    r.push({ label: 'Hip extensor moment needed per leg', value: show ? `${need.toFixed(2)} N·m/kg (${Math.round(need * mass)} N·m for ${mass} kg)` : 'Reveal to see' });
    r.push({ label: 'Share of the hip extensors\' strength', value: show ? (share > 1 ? `${Math.round(share * 100)}%: more than they can give, so the arms push` : `${Math.round(share * 100)}%`) : 'Reveal to see', tone: show ? (share > 1 ? 'bad' : share > 0.6 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, share), color: share > 1 ? '#dc2626' : '#16a34a' } : undefined });
    r.push({ label: 'Gowers\' sign', value: 'Getting up from the floor by turning to face it, widening the feet and "climbing up" the legs with the hands: a sign of weak hip and knee extensors, classically in Duchenne muscular dystrophy (from about 3–5 years)' });
    r.push({ label: 'Teaching values', value: 'Hip extensor strength 3.0 N·m/kg per leg normally and 0.8 when weak; a 30 kg child' });
  }

  // ---------------- milestones (Simplified infant) ----------------
  function milestones(r: Readout[], show: boolean) {
    const age = tAnim !== undefined ? 18 * tAnim : clamp(num('age', 9), 0, 18);
    const S = 0.42;
    const stage = age < 2.5 ? 'supine' : age < 5 ? 'prone' : age < 7.4 ? 'sit' : age < 8.3 ? 'standHelp' : age < 9 ? 'crawl' : age < 10.8 ? 'cruise' : age < 12 ? 'stand' : 'walk';
    const d: Dofs = newDofs();
    d.keepLegsVertical = false;
    d.headLevel = false;
    rig.root.scale.setScalar(S);
    rig.skull.scale.setScalar(1.55);
    table.visible = false;
    if (stage === 'supine') { for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 50, knee: 60, abd: 30, rot: -20 }; d.arms[0] = d.arms[1] = { flex: 30, abd: 60, elbow: 80 }; }
    if (stage === 'prone') { spread(d.curve, 'C7', 'C1', -45); spread(d.curve, 'T12', 'T1', -8); for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 10, knee: 20, abd: 20 }; d.arms[0] = d.arms[1] = { flex: 100, abd: 15, elbow: 90 }; }
    if (stage === 'sit') { d.tilt = 10; d.trunkTarget = 15; for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 90, knee: 10, abd: 25, rot: -10 }; d.arms[0] = d.arms[1] = { flex: 40, abd: 20, elbow: 20 }; d.headLevel = true; }
    if (stage === 'crawl') { d.tilt = 90; d.trunkTarget = 90; d.keepLegsVertical = true; for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), knee: 90, dorsi: -40, abd: 8 }; spread(d.curve, 'C7', 'C1', -40); }
    if (stage === 'standHelp' || stage === 'cruise') { for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 10, knee: 10, abd: 10 }; d.headLevel = true; }
    if (stage === 'stand' || stage === 'walk') { for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 5, knee: 5, abd: 12 }; d.arms[0] = d.arms[1] = { flex: 40, abd: 70, elbow: 90 }; d.headLevel = true; }
    if (stage === 'walk') { d.legs[0].flex = 25; d.legs[0].knee = 25; d.legs[1].flex = -5; }
    applyDofs(rig, d);
    if (stage === 'supine') rig.root.rotation.x = -Math.PI / 2;
    if (stage === 'prone') rig.root.rotation.x = Math.PI / 2 - 0.25;
    rest(F0);
    if (stage === 'crawl') {
      const sh0 = wp(rig.arms[0].arm), sh1 = wp(rig.arms[1].arm);
      T.reach(d, 0, V(sh0.x, F0 + 0.004, sh0.z));
      T.reach(d, 1, V(sh1.x, F0 + 0.004, sh1.z));
      rest(F0);
    }
    if (stage === 'standHelp' || stage === 'cruise') {
      const sh = wp(rig.arms[0].arm);
      table.visible = true;
      table.position.set(0, sh.y - 0.12, sh.z + 0.2);
      T.reach(d, 0, V(sh.x, sh.y - 0.1, sh.z + 0.16));
      T.reach(d, 1, V(-sh.x, sh.y - 0.1, sh.z + 0.16));
    }
    mat2.visible = true;
    mat2.position.set(0, F0 - 0.002, 0);
    const head = wp(rig.vertex);
    names[0].set(head, 'Infant (Simplified model: adult bones scaled down, larger head)', true);
    names[1].set(wp(rig.arms[1].hand), stage === 'crawl' ? 'Hands on the floor' : stage === 'standHelp' || stage === 'cruise' ? 'Hands hold the furniture' : 'Hand', true);
    const now = stage === 'supine' ? 'Lying on the back: head turns, kicks and waves' : stage === 'prone' ? 'On the tummy: lifts the head and chest on the forearms (about 3–4 months)' : stage === 'sit' ? 'Sitting without support' : stage === 'standHelp' ? 'Standing with help (holding on)' : stage === 'crawl' ? 'Crawling on hands and knees' : stage === 'cruise' ? 'Walking with help (cruising along furniture)' : stage === 'stand' ? 'Standing alone' : 'Walking alone: wide base, arms held high';
    tags.a.set(head.clone().add(V(0, 0.12, 0)), now, true);
    r.push({ label: 'Age', value: `${age.toFixed(1)} months` });
    r.push({ label: 'Shown now', value: now });
    for (const [name, lo, med, hi] of WHO) {
      const st = age >= hi ? 'should have it (past the 99th percentile age): refer if not' : age >= med ? 'half of children have it by now' : age >= lo ? 'some children have it by now' : 'not yet expected';
      r.push({ label: `${name} (WHO: ${lo}–${hi} months, median ${med})`, value: show ? st : 'Reveal to see', tone: show ? (age >= hi ? 'warn' : age >= lo ? 'ok' : undefined) : undefined, bar: { share: clamp((age - lo) / (hi - lo), 0, 1), color: '#0d9488' } });
    }
    r.push({ label: 'Note', value: 'Milestones come in a usual order but at a wide range of ages; crawling is skipped by some healthy children. Not walking by about 18 months needs assessment' });
  }

  // ---------------- frailty and sarcopenia ----------------
  function frailty(r: Readout[], show: boolean) {
    const age = clamp(num('age', 80), 20, 95);
    const status = String(values.status || 'robust');
    const female = values.sex !== 'male';
    const loss = Math.max(0, age - 40) * 0.012 + (status === 'prefrail' ? 0.1 : status === 'frail' ? 0.25 : 0); // share of young strength lost
    const knee = 3.0 * (1 - loss); // N·m/kg per leg
    const demand = 1.25; // knee extensor moment at seat-off from a standard chair, N·m/kg per leg (teaching value)
    const share = demand / knee;
    const useArms = share > 0.9;
    const grip = (female ? 28 : 45) * (1 - Math.max(0, age - 50) * 0.01 - (status === 'prefrail' ? 0.1 : status === 'frail' ? 0.25 : 0));
    const cut = female ? 16 : 27;
    const speed = Math.max(0.3, 1.35 - Math.max(0, age - 60) * 0.012 - (status === 'prefrail' ? 0.2 : status === 'frail' ? 0.45 : 0));
    // pose: rising from the chair (seat-off), hands on the arm rests if needed
    const ph = tAnim !== undefined ? sm(0, 0.8, tAnim) : 0.35;
    const lean = 40 * sm(0, 0.35, ph) * (1 - sm(0.45, 0.9, ph));
    const kn = 90 * (1 - sm(0.35, 0.9, ph));
    const d: Dofs = newDofs();
    d.keepLegsVertical = false;
    d.tilt = 0.55 * lean;
    d.trunkTarget = lean + (status === 'frail' ? 10 : 0);
    spread(d.curve, 'T12', 'T1', status === 'frail' ? 12 : 4);
    d.headLevel = true;
    for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: kn - 8 * sm(0.1, 0.35, ph) + d.tilt, knee: kn, dorsi: 8 + 10 * sm(0.1, 0.35, ph) - 18 * sm(0.35, 0.9, ph), abd: 5 };
    d.arms[0] = d.arms[1] = { flex: 35 * (1 - sm(0.5, 0.9, ph)), abd: 8, elbow: 25 };
    const plantFeet = () => {
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      let low = Infinity;
      for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball]) low = Math.min(low, wp(o).y);
      rig.root.position.y += F0 - low;
      rig.root.updateMatrixWorld(true);
    };
    // the chair stays where the hips were when seated
    const d0 = newDofs();
    d0.keepLegsVertical = false;
    for (let k = 0; k < 2; k++) d0.legs[k] = { ...zeroLeg(), flex: 90, knee: 90, dorsi: 8, abd: 5 };
    applyDofs(rig, d0);
    plantFeet();
    const hipSeat = wp(rig.pelvis);
    applyDofs(rig, d);
    plantFeet();
    chair.visible = armR.visible = armL.visible = true;
    chair.position.set(0, hipSeat.y - 0.1, hipSeat.z - 0.04);
    armR.position.set(-0.24, hipSeat.y + 0.12, hipSeat.z + 0.02);
    armL.position.set(0.24, hipSeat.y + 0.12, hipSeat.z + 0.02);
    if (useArms && ph < 0.75) {
      T.reach(d, 0, armR.position.clone().add(V(0, 0.02, 0.08)), 0, 0.05);
      T.reach(d, 1, armL.position.clone().add(V(0, 0.02, 0.08)), 0, 0.05);
      arrows.arm.set(wp(rig.arms[0].hand), V(0, -0.12, 0), 'Pushes on the arm rest to help the legs', show);
    }
    names[0].set(wp(R.thigh).lerp(wp(R.shank), 0.5).add(V(0, 0.02, 0.07)), `Quadriceps: ${Math.round((1 - loss) * 100)}% of young strength`, true);
    names[1].set(wp(rig.arms[0].hand).add(V(0, -0.03, 0)), `Hand: grip ${grip.toFixed(0)} kg`, true);
    names[2].set(wp(rig.level.T6).add(V(0, 0, -0.08)), status === 'frail' ? 'Thoracic spine: more stooped' : 'Thoracic spine', true);
    r.push({ label: 'Person', value: `${female ? 'Woman' : 'Man'}, ${Math.round(age)} years, ${status === 'robust' ? 'robust' : status === 'prefrail' ? 'pre-frail' : 'frail'}` });
    r.push({ label: 'Knee extensor strength left (teaching values: about 1–1.5% a year after 40, more with frailty)', value: `${knee.toFixed(2)} N·m/kg per leg (${Math.round((1 - loss) * 100)}% of a young adult)` });
    r.push({ label: 'Share of it needed to rise from a standard chair (seat-off)', value: show ? `${Math.round(share * 100)}%${useArms ? ': too close to the limit, so the arms push on the rests' : ''}` : 'Reveal to see', tone: show ? (share > 0.9 ? 'bad' : share > 0.6 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, share), color: share > 0.9 ? '#dc2626' : '#16a34a' } : undefined });
    r.push({ label: `Grip strength (sarcopenia cut-off: under ${cut} kg, EWGSOP2)`, value: show ? `${grip.toFixed(0)} kg${grip < cut ? ': low' : ''}` : 'Reveal to see', tone: show ? (grip < cut ? 'bad' : 'ok') : undefined });
    r.push({ label: 'Walking speed (0.8 m/s or less marks severe sarcopenia and frailty risk)', value: show ? `${speed.toFixed(2)} m/s` : 'Reveal to see', tone: show ? (speed <= 0.8 ? 'bad' : 'ok') : undefined });
    r.push({ label: 'Frailty (Fried phenotype)', value: 'Three or more of: unintended weight loss, exhaustion, weak grip, slow walking, low activity (one or two: pre-frail)' });
    r.push({ label: 'What helps', value: 'Progressive resistance and balance training, enough protein, and treating the causes; strength and power can rise at any age' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'milestones') milestones(r, show);
    else if (mode === 'frailty') frailty(r, show);
    else gowers(r, show);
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
      tAnim = t > 0 ? fract(t / (mode === 'milestones' ? 18 : 7)) : undefined;
      update();
    },
    readouts: () => out,
  };
}
