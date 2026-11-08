// Muscle mechanics and teamwork (stage 59), on the real elbow (kineElbowRig.ts: Z-Anatomy humerus, ulna and radius with
// the measured flexion axis and attachments) and in two drawings.
//   mode 'types'      isometric, concentric, eccentric and isokinetic work in a biceps curl, with static and dynamic work:
//                     the external torque from the rig, the muscle's length change from its moment arm (dL = −r dθ,
//                     the principle of virtual work), the work done = ∫ torque dθ, and how hard the effort is against the
//                     elbow flexors' strength at that angle and speed.
//   mode 'lt'         the length-tension relation: the biceps' fibre length from its measured moment arm at every angle,
//                     the active and passive curves (muscleModel.ts), and the torque = force × moment arm.
//   mode 'fv'         the force-velocity relation (Hill 1938): how fast the elbow can lift a load, or lowers one heavier
//                     than its maximum; power = force × speed.
//   mode 'group'      group action: prime movers, synergists, antagonists and fixators for lifting, lowering, holding
//                     and pressing down; co-contraction stiffens the joint and raises the joint force.
//   mode 'pennation'  a drawing: parallel, unipennate and bipennate fibres of the same volume. Force along the tendon =
//                     fibres' force × cos(angle); shorter fibres side by side give more force and less range.
//   mode 'motor'      a drawing: motor units recruited in order of size (Henneman), then firing faster (rate coding).
// Teaching values (said so on screen): the elbow flexors' peak strength (60 N·m), the biceps' best fibre length (13 cm, at
// 90° of flexion) and maximum force (600 N), the fastest fibre speed (6 fibre lengths per second), the shares of torque
// between the elbow flexors. Sources: Gordon et al. 1966; Hill 1938; Katz 1939; Lieber 2010; Murray et al. 1995 and
// 2000; Neumann 2017; Basmajian and De Luca 1985; Henneman et al. 1957; Fuglevand et al. 1993; Rohmert 1960.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, forceArrow, loadJoint, sm, tag } from './kineJointParts';
import { G, elbowRig } from './kineElbowRig';
import { elbowMarks } from './kineElbowMarks';
import { nameTag } from './kineMarks';
import { activeFL, clampN, hillFV, holdText, motorPool, passiveFL, rohmertMin, speedForLoad } from './muscleModel';

export type MuscleMode = 'types' | 'lt' | 'fv' | 'group' | 'pennation' | 'motor';
const ELBOW_MODES = new Set(['types', 'lt', 'fv', 'group']);
const LOPT = 0.13; // biceps best fibre length (m), about 13 cm (Murray et al. 2000); the fibres are taken to make the whole length change
const BEST_AT = 90; // elbow flexion (°) where the biceps fibres are at their best length (a teaching value)
const F0 = 600; // biceps maximum isometric force (N), a teaching value within model values
const VMAX = 6 * LOPT; // fastest fibre shortening speed (m/s): about 6 fibre lengths a second

export async function buildMuscle(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'types') as MuscleMode;
  const root = new THREE.Group();
  const arrows = { a: forceArrow('#dc2626', 0.0022), b: forceArrow('#334155', 0.0022), c: forceArrow('#0ea5e9', 0.0018), d: forceArrow('#7c3aed', 0.0018) };
  for (const a of Object.values(arrows)) root.add(a.object, a.label);
  const tags = { a: tag('#dc2626'), b: tag('#0f766e'), c: tag('#7c3aed'), d: tag('#b45309'), e: tag('#334155') };
  for (const t of Object.values(tags)) root.add(t.object);
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });

  let values: PlayValues = {
    mode, ctype: 'concentric', load: 2, flex: 90, speed: 60, strength: 60, mass: 70, loadPct: 30,
    action: 'lift', cocon: false, arch: 'uni', angle: 20, muscle: 'hand', effort: 30, ...preset,
  };
  let out: Readout[] = [];
  let anim: number | undefined;
  let tNow = 0;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const L = (n: number) => (n < 0.5 ? 0 : 0.022 + 0.1 * Math.sqrt(Math.min(n, 2500) / 1000));

  // ---------------- the real elbow ----------------
  let elbow: ReturnType<typeof setupElbow> | undefined;
  const labelsExtra: THREE.Object3D[] = [];
  const bellName = nameTag();
  root.add(bellName.object);
  labelsExtra.push(bellName.object);
  function setupElbow(parts: Map<string, THREE.Mesh>, info: Record<string, number[] & number>) {
    const arm = new THREE.Group(), forearm = new THREE.Group();
    forearm.matrixAutoUpdate = false;
    arm.add(forearm);
    root.add(arm);
    for (const [name, m] of parts) (name === 'humerus' ? arm : forearm).add(m);
    const rig = elbowRig(parts, info);
    // muscle bellies drawn as tubes between their attachments
    const tube = (color: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14), mat(color, { transparent: true, opacity: 0.82 }));
      m.visible = false;
      root.add(m);
      return {
        m,
        set(a: THREE.Vector3, b: THREE.Vector3, r: number, color2?: number) {
          m.visible = true;
          m.position.copy(a).add(b).multiplyScalar(0.5);
          m.scale.set(r, a.distanceTo(b), r);
          m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
          if (color2 !== undefined) (m.material as THREE.MeshStandardMaterial).color.setHex(color2);
        },
      };
    };
    const bic = tube(0xc2410c), bra = tube(0xb91c1c), brr = tube(0xea580c), tri = tube(0x7c3aed);
    // brachialis: the lower front of the humerus to the ulnar tuberosity (estimated from the bones' frame)
    const humUp = V(info.humeral_axis_up[0], info.humeral_axis_up[1], info.humeral_axis_up[2]).normalize();
    const braOrig = humUp.clone().multiplyScalar(0.1).add(V(0, 0, 0.012));
    const braIns = V(0.004, -0.028, 0.012);
    const bell = new THREE.Group();
    {
      const bm = mat(0x475569, { roughness: 0.5, metalness: 0.3 });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 12), bm);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 20), bm);
      const p2 = p1.clone();
      p1.position.y = 0.045;
      p2.position.y = -0.045;
      bell.add(bar, p1, p2);
    }
    root.add(bell);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.05), mat(0x0f766e));
    const padArm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.3), mat(0x334155, { metalness: 0.3 }));
    root.add(pad, padArm);
    // the biceps' moment arm and length at every 2° (length relative to the elbow straight)
    const table: { a: number; r: number; dl: number }[] = [];
    let dl = 0;
    for (let a = 0; a <= 140; a += 2) {
      const r = Math.abs(rig.solve(a, 0, 70, 'biceps').perN);
      if (table.length) dl -= ((table[table.length - 1].r + r) / 2) * 2 * D2R;
      table.push({ a, r, dl });
    }
    const at = (a: number) => {
      const x = clampN(a, 0, 140) / 2, i = Math.min(table.length - 2, Math.floor(x)), f = x - i;
      return { r: table[i].r * (1 - f) + table[i + 1].r * f, dl: table[i].dl * (1 - f) + table[i + 1].dl * f };
    };
    const dlBest = at(BEST_AT).dl;
    const lam = (a: number) => 1 + (at(a).dl - dlBest) / LOPT; // fibre length / best length
    // biceps torque capacity across the range (shape used for all the elbow flexors)
    let capMax = 0;
    for (let a = 0; a <= 140; a += 2) capMax = Math.max(capMax, activeFL(lam(a)) * at(a).r);
    const shapeT = (a: number) => (activeFL(lam(a)) * at(a).r) / capMax; // 0..1
    // stage 58e: the bones, the biceps' insertion, the elbow axis, its moment arm and the load's, named on the model
    const marks = elbowMarks(rig, info);
    root.add(...marks.objects);
    labelsExtra.push(...marks.labels);
    return { arm, forearm, rig, bic, bra, brr, tri, braOrig, braIns, bell, pad, padArm, at, lam, shapeT, marks };
  }

  // ---------------- drawings ----------------
  const drawG = new THREE.Group();
  root.add(drawG);
  const lineMat = (c: string, o = 1) => new THREE.LineBasicMaterial({ color: c, transparent: o < 1, opacity: o });
  const segs = (color: string, o = 1) => {
    const g = new THREE.BufferGeometry();
    const l = new THREE.LineSegments(g, lineMat(color, o));
    l.frustumCulled = false;
    drawG.add(l);
    return {
      l,
      set(pts: THREE.Vector3[]) {
        l.geometry.dispose();
        l.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      },
    };
  };
  const box = (w: number, h: number, d: number, c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o));
    drawG.add(m);
    return m;
  };

  if (ELBOW_MODES.has(mode)) {
    const { parts, info } = await loadJoint(base, 'elbow');
    elbow = setupElbow(parts, info);
  }

  // pennation drawing parts
  const penn = mode === 'pennation' ? {
    belly: box(1, 1, 0.03, 0xc2410c, { transparent: true, opacity: 0.35 }),
    fibres: segs('#fdba74'), apo: segs('#e8b48a'), tendon: (() => { const t = segs('#e8b48a'); (t.l.material as THREE.LineBasicMaterial).linewidth = 3; return t; })(),
    tendonA: box(1, 0.008, 0.012, 0xe8b48a), tendonB: box(1, 0.008, 0.012, 0xe8b48a),
  } : undefined;
  // motor unit drawing parts
  const motor = mode === 'motor' ? (() => {
    const cord = box(0.1, 0.36, 0.03, 0x64748b, { transparent: true, opacity: 0.6 });
    cord.position.set(-0.27, 0.0, 0);
    const musc = box(0.26, 0.2, 0.05, 0x7f1d1d, { transparent: true, opacity: 0.3 });
    musc.position.set(0.17, 0, 0);
    const K = 10; // units drawn
    const cells: THREE.Mesh[] = [], axons: ReturnType<typeof segs>[] = [], fib: ReturnType<typeof segs>[] = [];
    const rng = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    for (let k = 0; k < K; k++) {
      const r = 0.006 + 0.0014 * k;
      const c = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: 0x94a3b8 }));
      const y = 0.15 - (k * 0.3) / (K - 1);
      c.position.set(-0.27, y, 0.02);
      drawG.add(c);
      cells.push(c);
      const ax = segs('#94a3b8');
      const end = V(0.05 + 0.02 * (k % 3), (rng(k) - 0.5) * 0.15, 0.03);
      ax.set([c.position.clone(), V(-0.12, y * 0.6, 0.03), V(-0.12, y * 0.6, 0.03), end]);
      axons.push(ax);
      // its fibres: more fibres for the larger units
      const f = segs('#94a3b8');
      const pts: THREE.Vector3[] = [];
      const n = 3 + k * 2;
      for (let i = 0; i < n; i++) {
        const yy = (rng(k * 31 + i) - 0.5) * 0.18, x0 = 0.05 + rng(k * 17 + i) * 0.06;
        pts.push(V(x0, yy, 0.03), V(x0 + 0.17, yy, 0.03));
        pts.push(end.clone(), V(x0 + 0.03, yy, 0.03));
      }
      f.set(pts);
      fib.push(f);
    }
    return { cord, musc, cells, axons, fib, K };
  })() : undefined;

  function hide() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    if (elbow) for (const t of [elbow.bic, elbow.bra, elbow.brr, elbow.tri]) t.m.visible = false;
    if (elbow) elbow.bell.visible = elbow.pad.visible = elbow.padArm.visible = false;
    if (elbow) elbow.marks.hide();
    bellName.set(V(), '', false);
  }

  /** Pose the forearm and solve the forces at flexion `flex` with `kg` in the hand (upper arm by the side). */
  function pose(flex: number, kg: number) {
    const e = elbow!;
    const mass = clampN(num('mass', 70), 30, 150);
    const s = e.rig.solve(flex, kg, mass, 'biceps');
    e.forearm.matrix.copy(s.mF);
    e.forearm.matrixWorldNeedsUpdate = true;
    e.bell.visible = kg > 0.05;
    e.marks.update(s, { muscle: 'biceps', show: values.hideAnswer !== true, noBand: true, momentArm: true, loadArm: { g: V(0, -1, 0), show: kg > 0.05 } });
    bellName.set(s.loadP.clone(), `Dumbbell, ${kg} kg (in the hand; the hand is not on the model)`, kg > 0.05);
    e.bell.position.copy(s.loadP);
    e.bell.quaternion.setFromUnitVectors(V(0, 1, 0), e.rig.flexAx);
    e.bell.scale.setScalar(0.7 + Math.min(1, kg / 10) * 0.5);
    return { s, mass };
  }
  const bicepsDraw = (s: ReturnType<ReturnType<typeof elbowRig>['solve']>, color: number, thick = 1) => {
    const e = elbow!;
    const top = s.ins.clone().addScaledVector(s.u, 0.16);
    e.bic.set(s.ins, top, 0.009 * thick, color);
    return top;
  };
  const tauCapAt = (a: number, vShare: number) => clampN(num('strength', 60), 10, 120) * elbow!.shapeT(a) * hillFV(vShare);
  // the fibre speed share for an elbow speed (°/s) at angle a: fibre speed = moment arm × angular speed (fibres take the whole length change)
  const vShareAt = (a: number, degPerS: number) => (elbow!.at(a).r * degPerS * D2R) / VMAX;

  // ---------------- mode: contraction types, static and dynamic work ----------------
  function types(r: Readout[], show: boolean) {
    const e = elbow!;
    let ct = String(values.ctype || 'concentric');
    const speed = clampN(num('speed', 60), 10, 400);
    const kg = ct === 'isokinetic' ? 0 : clampN(num('load', 2), 0, 15);
    let flex = clampN(num('flex', 90), 0, 140);
    if (anim !== undefined && ct === 'isometric') {
      // playing an isometric hold: static work (held still), then dynamic work (lift 30 degrees and lower again)
      const base = Math.min(flex, 110);
      if (anim < 0.5) flex = base;
      else if (anim < 0.75) { ct = 'concentric'; flex = base + 30 * sm(0.5, 0.75, anim); }
      else { ct = 'eccentric'; flex = base + 30 * (1 - sm(0.75, 1, anim)); }
    } else if (anim !== undefined) {
      const ph = anim;
      if (ct === 'concentric') flex = 20 + 100 * sm(0, 1, ph);
      else if (ct === 'eccentric') flex = 120 - 100 * sm(0, 1, ph);
      else if (ct === 'isokinetic') flex = 20 + 100 * ph;
    }
    const { s, mass } = pose(flex, kg);
    const tau = Math.abs(s.tauG);
    const v = ct === 'isometric' ? 0 : (ct === 'eccentric' ? -1 : 1) * vShareAt(flex, speed);
    const cap = tauCapAt(flex, v);
    const share = cap > 0 ? tau / cap : 9;
    const color = ct === 'eccentric' ? 0xea580c : ct === 'isometric' ? 0xd97706 : 0xdc2626;
    const len = e.at(flex).dl;
    bicepsDraw(s, color, ct === 'eccentric' ? 0.9 : ct === 'isometric' ? 1.05 : 1.15);
    const word = ct === 'isometric' ? 'Same length (isometric)' : ct === 'eccentric' ? 'Lengthening under load (eccentric)' : 'Shortening (concentric)';
    if (ct === 'isokinetic') {
      // the machine's arm: a pad at the wrist that moves at a set speed and pushes back as hard as the person pulls
      e.pad.visible = e.padArm.visible = true;
      e.pad.position.copy(s.loadP);
      e.padArm.position.copy(s.loadP.clone().multiplyScalar(0.5));
      e.padArm.quaternion.setFromUnitVectors(V(0, 0, 1), s.fhat.clone());
      e.padArm.scale.set(1, 1, s.loadP.length() / 0.3);
      const peak = tauCapAt(flex, vShareAt(flex, speed));
      const push = s.fhat.clone().cross(e.rig.flexAx).normalize();
      const Fpad = peak / Math.max(0.05, s.loadP.length());
      arrows.b.set(s.loadP.clone().addScaledVector(push, -L(Fpad)), push.clone().multiplyScalar(L(Fpad)), `The machine resists: ${peak.toFixed(0)} N·m at a steady ${speed}°/s`, show);
      tags.a.set(s.ins.clone().addScaledVector(s.u, 0.08), 'Biceps shortening at a steady speed (isokinetic)', show);
      r.push({ label: 'Type of contraction', value: 'Isokinetic: the joint moves at one set speed; the machine pushes back as hard as the muscle pulls' });
      r.push({ label: 'Speed set on the dynamometer', value: `${speed}°/s` });
      r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
      r.push({ label: 'Torque the machine measures at this angle (the elbow flexors at full effort)', value: `${peak.toFixed(0)} N·m` });
      const pts = (sp: number): [number, number][] => { const p: [number, number][] = []; for (let a = 0; a <= 140; a += 5) p.push([a, tauCapAt(a, vShareAt(a, sp))]); return p; };
      const cur = pts(speed);
      let pk = 0, pkAt = 0;
      for (const [a, t] of cur) if (t > pk) { pk = t; pkAt = a; }
      r.push({ label: 'Peak torque at this speed', value: `${pk.toFixed(0)} N·m at ${pkAt}° of flexion` });
      r.push({ label: 'Torque curve across the range', value: `${speed}°/s`, curve: {
        title: 'Elbow flexor torque against the elbow angle at three speeds on an isokinetic machine', x: 'Elbow flexion (°)', y: 'Torque (N·m)', xMin: 0, xMax: 140, yMin: 0, yMax: clampN(num('strength', 60), 10, 120) * 1.1,
        series: [{ label: 'Slow, 60°/s', color: '#16a34a', points: pts(60), dashed: speed !== 60 }, { label: 'Medium, 180°/s', color: '#0ea5e9', points: pts(180), dashed: speed !== 180 }, { label: 'Fast, 300°/s', color: '#7c3aed', points: pts(300), dashed: speed !== 300 }, { label: `This speed, ${speed}°/s`, color: '#dc2626', points: cur }],
        at: [flex, peak], marks: [{ x: pkAt, label: 'Peak' }] } });
      r.push({ label: 'Why use it', value: 'The resistance matches the muscle at every angle, so it works hard through the whole range; the faster the set speed, the lower the torque (force-velocity)' });
      return;
    }
    const mBic = s.Fm;
    arrows.a.set(s.ins, s.u.clone().multiplyScalar(L(mBic)), `Biceps: ${N(mBic)}`, show && mBic > 1);
    arrows.b.set(s.loadP, V(0, -L(kg * G), 0), `Load: ${kg} kg (${N(kg * G)})`, show && kg > 0.05);
    tags.a.set(s.ins.clone().addScaledVector(s.u, 0.11), word, true);
    // work over the movement 20° to 120°
    let W = 0;
    for (let a = 20; a < 120; a += 2) {
      const t1 = Math.abs(e.rig.solve(a, kg, mass, 'biceps').tauG), t2 = Math.abs(e.rig.solve(a + 2, kg, mass, 'biceps').tauG);
      W += ((t1 + t2) / 2) * 2 * D2R;
    }
    const dL = e.at(120).dl - e.at(20).dl; // negative: shorter at 120°
    r.push({ label: 'Type of contraction', value: ct === 'isometric' ? 'Isometric: the muscle works but its length and the joint angle do not change' : ct === 'eccentric' ? 'Eccentric: the muscle lengthens while it works, controlling the lowering of the load' : 'Concentric: the muscle shortens while it works and lifts the load' });
    r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°${anim !== undefined ? (ct === 'eccentric' ? ', lowering' : ct === 'concentric' ? ', lifting' : '') : ''}` });
    r.push({ label: 'Biceps length (from its measured moment arm), compared with the elbow straight', value: `${cm(-len)} shorter` });
    r.push({ label: 'Torque of the load and forearm about the elbow', value: `${tau.toFixed(1)} N·m` });
    r.push({ label: 'Biceps force to hold it (torque ÷ its moment arm)', value: `${N(mBic)} at ${cm(e.at(flex).r)}` });
    r.push({ label: ct === 'eccentric' ? 'Share of the flexors\' strength used (lengthening: the muscle is stronger)' : 'Share of the elbow flexors\' strength used at this angle and speed', value: show ? (share > 1.5 ? 'More than it can do' : pc(share)) : 'Reveal to see', tone: show ? (share > 1 ? 'bad' : share > 0.6 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, share), color: share > 1 ? '#dc2626' : '#16a34a' } : undefined });
    if (show && share > 1) r.push({ label: ct === 'concentric' ? 'Too heavy to lift at this speed' : ct === 'eccentric' ? 'Too heavy to control: it is lowered faster' : 'Too heavy to hold', value: 'The load needs more torque than the muscles can give here', tone: 'bad' });
    if (ct === 'isometric') {
      r.push({ label: 'Mechanical work = force × distance moved', value: '0 J: nothing moves (static work)' });
      r.push({ label: 'But the muscle still uses energy and tires', value: show ? `How long this hold can last (Rohmert): ${holdText(share)}` : 'Reveal to see', tone: show ? (rohmertMin(share) < 2 ? 'warn' : 'ok') : undefined });
      const pts: [number, number][] = [];
      for (let f = 16; f <= 100; f += 2) pts.push([f, Math.min(10, rohmertMin(f / 100))]);
      r.push({ label: 'Holding time against effort', value: holdText(share), curve: {
        title: 'How long a hold can last against the share of maximum effort (Rohmert 1960)', x: 'Share of maximum (%)', y: 'Holding time (minutes)', xMin: 15, xMax: 100, yMin: 0, yMax: 10,
        series: [{ label: 'Holding time', color: '#d97706', points: pts }], at: share > 0.15 && share <= 1 ? [share * 100, Math.min(10, rohmertMin(share))] : undefined } });
    } else {
      r.push({ label: 'Biceps length change from 20° to 120°', value: ct === 'eccentric' ? `Lengthens ${cm(-dL)} (120° down to 20°)` : `Shortens ${cm(-dL)}` });
      r.push({ label: 'Work = ∫ torque × angle turned (dynamic work)', value: show ? (ct === 'eccentric' ? `−${W.toFixed(1)} J: negative work, the load does work on the muscle` : `+${W.toFixed(1)} J: positive work, the muscle lifts the load`) : 'Reveal to see', tone: 'ok' });
    }
    r.push({ label: 'The same weight, three ways', value: 'Holding, lifting or lowering the same dumbbell slowly needs about the same muscle force; what changes is whether the muscle shortens, lengthens or stays the same length, and how hard that is for it' });
  }

  // ---------------- mode: length-tension ----------------
  function lengthTension(r: Readout[], show: boolean) {
    const e = elbow!;
    const flex = anim !== undefined ? 140 * anim : clampN(num('flex', 90), 0, 140);
    const { s } = pose(flex, 0);
    const lam = e.lam(flex), act = activeFL(lam), pas = passiveFL(lam);
    bicepsDraw(s, 0xc2410c, 0.8 + 0.4 * act);
    const r0 = e.at(flex).r;
    const tq = F0 * (act + pas) * r0;
    arrows.a.set(s.ins, s.u.clone().multiplyScalar(L(F0 * act)), `Biceps at full effort: ${N(F0 * act)}`, show && act > 0.01);
    tags.a.set(s.ins.clone().addScaledVector(s.u, 0.12), lam > 1.06 ? 'Fibres long: fewer cross-bridges overlap' : lam < 0.94 ? 'Fibres short: the filaments crowd and overlap' : 'Fibres at their best length', true);
    r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
    r.push({ label: 'Biceps fibre length (measured length change; fibres 13 cm at their best, at 90°)', value: `${pc(lam)} of its best length (sarcomeres about ${(2.7 * lam).toFixed(1)} µm)` });
    r.push({ label: 'Active force (cross-bridges)', value: show ? `${pc(act)} of the maximum` : 'Reveal to see', bar: show ? { share: act, color: '#dc2626' } : undefined });
    r.push({ label: 'Passive tension (stretched connective tissue)', value: show ? `${pc(pas)} of the maximum` : 'Reveal to see', bar: show ? { share: Math.min(1, pas), color: '#0ea5e9' } : undefined });
    r.push({ label: 'Biceps moment arm (measured on these bones)', value: cm(r0) });
    r.push({ label: 'Torque = force × moment arm', value: show ? `${N(F0 * (act + pas))} × ${cm(r0)} = ${tq.toFixed(1)} N·m` : 'Reveal to see' });
    const ptsA: [number, number][] = [], ptsP: [number, number][] = [], ptsT: [number, number][] = [];
    for (let x = 50; x <= 180; x += 2) {
      const a = activeFL(x / 100), p = passiveFL(x / 100);
      ptsA.push([x, a * 100]);
      ptsP.push([x, Math.min(150, p * 100)]);
      ptsT.push([x, Math.min(150, (a + p) * 100)]);
    }
    const lo = e.lam(140) * 100, hi = e.lam(0) * 100;
    r.push({ label: 'Force against fibre length', value: `${pc(lam)} of best length`, curve: {
      title: 'Muscle force against fibre length: active, passive and total', x: 'Fibre length (% of its best)', y: 'Force (% of maximum)', xMin: 50, xMax: 180, yMin: 0, yMax: 150,
      series: [{ label: 'Active', color: '#dc2626', points: ptsA }, { label: 'Passive', color: '#0ea5e9', points: ptsP }, { label: 'Total', color: '#334155', points: ptsT, dashed: true }],
      at: [lam * 100, (act + pas) * 100], marks: [{ x: Math.round(lo), label: 'Elbow 140°' }, { x: Math.round(hi), label: 'Elbow straight' }] } });
    const tq2: [number, number][] = [], f2: [number, number][] = [];
    let pk = 0, pkAt = 0, rk = 0, rkAt = 0, plLo = -1, plHi = -1;
    for (let a = 0; a <= 140; a += 2) {
      const ll = e.lam(a), act2 = activeFL(ll), t = F0 * act2 * e.at(a).r;
      if (a % 4 === 0) { tq2.push([a, t]); f2.push([a, act2 * 30]); }
      if (t > pk) { pk = t; pkAt = a; }
      if (e.at(a).r > rk) { rk = e.at(a).r; rkAt = a; }
      if (act2 > 0.999) { if (plLo < 0) plLo = a; plHi = a; }
    }
    r.push({ label: 'Active torque across the range', value: `Strongest at about ${pkAt}°`, curve: {
      title: 'Biceps active torque at full effort against elbow flexion', x: 'Elbow flexion (°)', y: 'Torque (N·m)', xMin: 0, xMax: 140, yMin: 0, yMax: Math.max(5, pk * 1.15),
      series: [{ label: 'Torque', color: '#dc2626', points: tq2 }], at: [flex, F0 * act * r0], marks: [{ x: pkAt, label: 'Peak torque' }] } });
    r.push({ label: 'Where the torque peaks', value: `The fibres are at their best length from about ${plLo}° to ${plHi}°, and the moment arm is largest at about ${rkAt}° (${(rk * 100).toFixed(1)} cm on these bones); torque is the product of both, so it peaks at about ${pkAt}°` });
    r.push({ label: 'In practice', value: 'A muscle is weak when it is very short or very long; test and train strength at the angle that matters' });
  }

  // ---------------- mode: force-velocity ----------------
  function forceVelocity(r: Readout[], show: boolean) {
    const e = elbow!;
    const f = clampN(num('loadPct', 30), 0, 150) / 100;
    const v = speedForLoad(f);
    // the load in the hand that needs share f of the biceps' maximum at 90°
    const mass = clampN(num('mass', 70), 30, 150);
    const s0 = e.rig.solve(90, 0, mass, 'biceps'), s1 = e.rig.solve(90, 1, mass, 'biceps');
    const perKg = s1.Fm - s0.Fm, Fmax90 = F0 * activeFL(e.lam(90));
    const kg = Math.max(0, (f * Fmax90 - s0.Fm) / perKg);
    let flex = 90;
    if (anim !== undefined) {
      const rate = Math.abs(v) * 0.9 + 0.02; // cycles a second, slowed for viewing
      const ph = (tNow * rate) % 1;
      flex = f > 1.001 ? 120 - 100 * ph : f < 0.999 ? 20 + 100 * ph : 90;
    }
    const { s } = pose(flex, kg);
    const color = f > 1.001 ? 0xea580c : f < 0.999 ? 0xdc2626 : 0xd97706;
    bicepsDraw(s, color, 1);
    arrows.b.set(s.loadP, V(0, -L(kg * G), 0), `Load: ${kg.toFixed(1)} kg`, show && kg > 0.05);
    arrows.a.set(s.ins, s.u.clone().multiplyScalar(L(f * Fmax90)), `Biceps: ${pc(f)} of its maximum`, show && f > 0.01);
    tags.a.set(s.ins.clone().addScaledVector(s.u, 0.12), f > 1.001 ? 'Load heavier than the maximum: lowered (eccentric)' : f < 0.999 ? 'Lifted (concentric)' : 'Held still (isometric)', true);
    const fibre = v * VMAX, elbowDeg = (fibre / e.at(90).r) / D2R;
    r.push({ label: 'Load as a share of the biceps\' maximum (isometric) force', value: `${pc(f)} (about ${kg.toFixed(1)} kg in the hand at 90°)` });
    r.push({ label: 'Speed the muscle can move it (Hill: (F + a)(v + b) = constant)', value: show ? (f < 0.999 ? `${pc(v)} of its fastest: fibres shorten ${(fibre * 100).toFixed(0)} cm/s, the elbow turns about ${Math.round(elbowDeg)}°/s` : f > 1.001 ? (f >= 1.5 ? 'It cannot hold the load: the elbow straightens fast' : `It cannot hold it: the load is lowered at ${pc(-v)} of the fastest speed`) : 'Zero: an isometric hold') : 'Reveal to see', tone: show ? (f > 1.001 ? 'warn' : 'ok') : undefined });
    const power = f <= 1 ? f * v : 0;
    const pts: [number, number][] = [], pw: [number, number][] = [];
    for (let x = -100; x <= 100; x += 4) pts.push([x, hillFV(x / 100) * 100]);
    let pmax = 0;
    for (let x = 0; x <= 100; x += 2) { const p = hillFV(x / 100) * (x / 100); pmax = Math.max(pmax, p); }
    r.push({ label: 'Power = force × speed', value: show ? (f <= 1 ? `${pc(power / pmax)} of the muscle's peak power` : 'Negative: the muscle absorbs energy as it is stretched') : 'Reveal to see' });
    for (let x = 0; x <= 100; x += 2) pw.push([x, (hillFV(x / 100) * (x / 100) * 100) / pmax]);
    r.push({ label: 'Force against speed', value: `${pc(f)} of maximum`, curve: {
      title: 'Muscle force against the speed of shortening (positive) or lengthening (negative)', x: 'Speed (% of the fastest; negative = lengthening)', y: 'Force (% of the isometric maximum)', xMin: -100, xMax: 100, yMin: 0, yMax: 160,
      series: [{ label: 'Force', color: '#dc2626', points: pts }], at: [Math.max(-100, v * 100), Math.min(150, f * 100)], marks: [{ x: 0, label: 'Isometric' }] } });
    r.push({ label: 'Power against speed', value: 'Peak at about a third of the fastest speed', curve: {
      title: 'Muscle power against the speed of shortening', x: 'Speed (% of the fastest)', y: 'Power (% of the peak)', xMin: 0, xMax: 100, yMin: 0, yMax: 110,
      series: [{ label: 'Power', color: '#7c3aed', points: pw }], at: f <= 1 ? [v * 100, (power * 100) / pmax] : undefined } });
    r.push({ label: 'In practice', value: 'Heavy loads move slowly; light loads fast. Lowering (eccentric) can control loads heavier than the muscle can lift, which is why eccentric exercise loads the muscle and tendon so strongly' });
  }

  // ---------------- mode: group action ----------------
  function group(r: Readout[], show: boolean) {
    const e = elbow!;
    const act = String(values.action || 'lift');
    const kg = clampN(num('load', 3), 0, 15);
    const cocon = values.cocon === true;
    let flex = clampN(num('flex', 90), 0, 140);
    if (anim !== undefined) flex = act === 'lift' ? 30 + 90 * sm(0, 1, anim) : act === 'lower' ? 120 - 90 * sm(0, 1, anim) : act === 'push' ? 120 - 90 * sm(0, 1, anim) : flex;
    const push = act === 'push';
    const { s, mass } = pose(flex, push ? 0 : kg);
    const mF = s.mF;
    const ins = (p: THREE.Vector3) => p.clone().applyMatrix4(mF);
    const triS = e.rig.solve(flex, 0, mass, 'triceps');
    const rB = Math.abs(s.perN), rT = Math.abs(triS.perN);
    // the external torque the elbow muscles must hold (+ means the flexors must act)
    let tauNeed = -s.tauG; // flexion torque needed
    if (push) {
      // a cable from above pulls the hand up (a press-down): its torque flexes the elbow; the triceps must extend it
      const up = V(0, kg * G, 0);
      tauNeed = -(s.tauG + s.mom(s.loadP, up));
      e.padArm.visible = true;
      e.padArm.position.copy(s.loadP.clone().add(V(0, 0.15, 0)));
      e.padArm.quaternion.setFromUnitVectors(V(0, 0, 1), V(0, 1, 0));
      e.padArm.scale.set(0.3, 0.3, 1);
      arrows.b.set(s.loadP.clone().add(V(0, 0.001, 0)), V(0, L(kg * G), 0), `Cable pulls the hand up: ${kg} kg`, show && kg > 0.05);
    } else arrows.b.set(s.loadP, V(0, -L(kg * G), 0), `Load: ${kg} kg`, show && kg > 0.05);
    // shares of the flexion torque (teaching values after EMG and size studies): brachialis 45%, biceps 40%, brachioradialis 15%
    const flexT = Math.max(0, tauNeed), extT = Math.max(0, -tauNeed);
    const coT = cocon ? 0.25 * Math.max(flexT, extT, 3) : 0; // both sides add the same torque against each other
    const tBic = 0.4 * (flexT + coT), tBra = 0.45 * (flexT + coT), tBrr = 0.15 * (flexT + coT), tTri = extT + coT;
    const brrIns = ins(e.rig.brIns), triIns = triS.ins;
    const lever = (t: number, rr: number) => (rr > 1e-3 ? t / rr : 0);
    const fBic = lever(tBic, rB), fBra = lever(tBra, Math.max(0.02, rB * 0.85)), fBrr = lever(tBrr, Math.max(0.03, rB * 1.6)), fTri = lever(tTri, rT);
    const on = (f: number) => f > 5;
    const roleCol = { prime: 0xdc2626, syn: 0xf97316, ant: 0x94a3b8, antOn: 0x7c3aed };
    const flexorsLead = !push;
    e.bic.set(s.ins, s.ins.clone().addScaledVector(s.u, 0.16), on(fBic) ? 0.009 : 0.006, flexorsLead ? roleCol.prime : on(fBic) ? roleCol.antOn : roleCol.ant);
    e.bra.set(e.braOrig, ins(e.braIns), on(fBra) ? 0.01 : 0.007, flexorsLead ? roleCol.prime : on(fBra) ? roleCol.antOn : roleCol.ant);
    e.brr.set(e.rig.brOrig, brrIns, on(fBrr) ? 0.007 : 0.005, flexorsLead ? roleCol.syn : on(fBrr) ? roleCol.antOn : roleCol.ant);
    e.tri.set(triIns, triIns.clone().addScaledVector(e.rig.triOrig.clone().sub(triIns).normalize(), 0.16), on(fTri) ? 0.011 : 0.008, push ? roleCol.prime : on(fTri) ? roleCol.antOn : roleCol.ant);
    const verb = act === 'lift' ? 'shortening' : act === 'lower' ? 'lengthening, controlling the lowering' : act === 'hold' ? 'holding (isometric)' : 'shortening';
    tags.a.set(s.ins.clone().addScaledVector(s.u, 0.13), push ? `Antagonists: biceps and brachialis${cocon ? ' (working too)' : ' (relaxed)'}` : `Prime movers: biceps and brachialis, ${verb}`, true);
    tags.c.set(triIns.clone().addScaledVector(e.rig.triOrig.clone().sub(triIns).normalize(), 0.12), push ? 'Prime mover: triceps, shortening' : `Antagonist: triceps${cocon ? ' (working too)' : ' (relaxed)'}`, true);
    tags.d.set(e.rig.brOrig.clone().lerp(brrIns, 0.4), push ? 'Brachioradialis: relaxed' : 'Synergist: brachioradialis', true);
    tags.b.set(V(0, 0.16, 0), 'Fixators: rotator cuff, deltoid and the scapular muscles hold the shoulder still', true);
    const J = s.Fmv.clone().normalize().multiplyScalar(fBic + fBra + fBrr).add(triS.u.clone().multiplyScalar(fTri)).add(s.Wf).add(s.Wh).add(push ? V(0, kg * G, 0) : s.Wl);
    const Jc = J.length();
    r.push({ label: 'Task', value: act === 'lift' ? 'Lifting a weight (elbow flexion)' : act === 'lower' ? 'Lowering a weight slowly' : act === 'hold' ? 'Holding a weight still' : 'Pressing a cable down (elbow extension)' });
    r.push({ label: 'Prime movers (agonists)', value: push ? `Triceps ${N(fTri)}, shortening` : `Brachialis ${N(fBra)} and biceps ${N(fBic)}, ${act === 'lower' ? 'lengthening (eccentric): still the flexors, not the triceps' : act === 'hold' ? 'holding (isometric)' : 'shortening (concentric)'}` });
    r.push({ label: 'Synergist', value: push ? 'Anconeus helps the triceps' : `Brachioradialis ${N(fBrr)}; pronator teres cancels the biceps' supination when the palm must stay down (a neutraliser)` });
    r.push({ label: 'Antagonists', value: push ? `Biceps and brachialis: ${cocon ? `working ${N(fBic + fBra)} against the triceps` : 'relaxed (reciprocal inhibition)'}` : `Triceps: ${cocon ? `working ${N(fTri)} against the flexors` : 'relaxed (reciprocal inhibition)'}`, tone: cocon ? 'warn' : 'ok' });
    r.push({ label: 'Fixators (stabilisers)', value: 'Rotator cuff, deltoid, trapezius and serratus anterior hold the shoulder and scapula so the elbow muscles pull from a steady base' });
    r.push({ label: 'Elbow joint force (all the muscles and weights)', value: show ? `${N(Jc)}${cocon ? ': higher, because both sides pull' : ''}` : 'Reveal to see', tone: show && cocon ? 'warn' : undefined });
    r.push({ label: 'Co-contraction', value: cocon ? 'On: the elbow is stiffer and steadier (as when learning a task or when unsure), but the joint force and the effort rise' : 'Off' });
    r.push({ label: 'Shares of the flexion torque', value: 'Brachialis 45%, biceps 40%, brachioradialis 15% (teaching values; they change with forearm rotation and speed)' });
  }

  // ---------------- mode: pennation (drawing) ----------------
  function pennation(r: Readout[], show: boolean) {
    const p = penn!;
    const arch = String(values.arch || 'uni');
    const shorten = anim !== undefined ? 0.3 * anim : 0;
    const LM = 0.12, T = 0.03, D = 0.03, VOL = LM * T * D; // metres; the same volume for every arrangement
    const SC = 3; // drawn 3 times real size
    let ang = arch === 'parallel' ? 0 : clampN(num('angle', 20), 5, 40) * D2R;
    const half = arch === 'bi' ? T / 2 : T;
    const Lf0 = arch === 'parallel' ? LM : Math.min(LM, half / Math.sin(ang));
    const Lf = Lf0 * (1 - shorten);
    if (arch !== 'parallel') ang = Math.asin(Math.min(0.99, half / Lf)); // the fibres steepen as they shorten (the thickness stays)
    const pcsa = VOL / Lf0; // m²
    const SPEC = 25e4; // N per m² (25 N/cm², a teaching value)
    const Ffib = pcsa * SPEC, Ften = Ffib * Math.cos(ang);
    const parF = (VOL / LM) * SPEC;
    const range = 0.5 * Lf0 * Math.cos(ang); // the fibres can shorten by about half
    // draw
    const w = LM * SC, h = T * SC;
    p.belly.scale.set(w, h, 1);
    p.belly.position.set(0, 0, 0);
    const fib: THREE.Vector3[] = [], apo: THREE.Vector3[] = [];
    if (arch === 'parallel') {
      for (let i = 0; i < 9; i++) {
        const y = -h / 2 + (h * (i + 0.5)) / 9;
        fib.push(V(-w / 2, y, 0.016), V(-w / 2 + w * (1 - shorten * 0.6), y, 0.016));
      }
      p.tendonA.scale.set(0.06, 1, 1);
      p.tendonA.position.set(-w / 2 - 0.03, 0, 0);
      p.tendonB.scale.set(0.06, 1, 1);
      p.tendonB.position.set(w / 2 + 0.03 - w * shorten * 0.6, 0, 0);
    } else {
      const dx = (half * SC) / Math.tan(ang);
      if (arch === 'uni') {
        apo.push(V(-w / 2, -h / 2, 0.016), V(w / 2 - dx, -h / 2, 0.016), V(-w / 2 + dx, h / 2, 0.016), V(w / 2, h / 2, 0.016));
        for (let x = -w / 2; x <= w / 2 - dx + 1e-6; x += w / 28) fib.push(V(x, -h / 2, 0.016), V(x + dx, h / 2, 0.016));
        p.tendonA.scale.set(0.06, 1, 1);
        p.tendonA.position.set(-w / 2 - 0.03, -h / 2, 0);
        p.tendonB.scale.set(0.06, 1, 1);
        p.tendonB.position.set(w / 2 + 0.03, h / 2, 0);
      } else {
        apo.push(V(-w / 2 + dx, 0, 0.016), V(w / 2, 0, 0.016), V(-w / 2, h / 2, 0.016), V(w / 2 - dx, h / 2, 0.016), V(-w / 2, -h / 2, 0.016), V(w / 2 - dx, -h / 2, 0.016));
        for (let x = -w / 2; x <= w / 2 - dx + 1e-6; x += w / 28) fib.push(V(x, h / 2, 0.016), V(x + dx, 0, 0.016), V(x, -h / 2, 0.016), V(x + dx, 0, 0.016));
        p.tendonA.scale.set(0.06, 1, 1);
        p.tendonA.position.set(-w / 2 - 0.03, 0, 0);
        p.tendonB.scale.set(0.06, 1, 1);
        p.tendonB.position.set(w / 2 + 0.03, 0, 0);
      }
    }
    p.fibres.set(fib);
    p.apo.set(apo);
    const tail = p.tendonB.position.clone().add(V(0.035, 0, 0));
    arrows.a.set(tail, V(L(Ften * 0.4), 0, 0), `Pull along the tendon: ${N(Ften)}`, show);
    tags.a.set(V(0, h / 2 + 0.03, 0), arch === 'parallel' ? 'Parallel (fusiform) fibres: long, in line with the tendon' : `${arch === 'bi' ? 'Bipennate' : 'Unipennate'}: short fibres at ${Math.round(ang / D2R)}° to the tendon`, true);
    r.push({ label: 'Fibre arrangement', value: arch === 'parallel' ? 'Parallel (strap or fusiform), e.g. sartorius, biceps brachii' : arch === 'uni' ? 'Unipennate (one row of fibres on one side of the tendon), e.g. flexor pollicis longus' : 'Bipennate (fibres on both sides of a central tendon), e.g. rectus femoris' });
    r.push({ label: 'Pennation angle (fibres to the tendon)', value: `${Math.round(ang / D2R)}°${shorten > 0 ? ' (it grows as the fibres shorten)' : ''}` });
    r.push({ label: 'Fibre length (the same muscle volume)', value: `${(Lf * 100).toFixed(1)} cm` });
    r.push({ label: 'Physiological cross-section = volume ÷ fibre length', value: `${(pcsa * 1e4).toFixed(1)} cm² (${(pcsa / (VOL / LM)).toFixed(1)} × the parallel muscle)` });
    r.push({ label: 'Fibres\' force = cross-section × 25 N/cm²', value: N(Ffib) });
    r.push({ label: 'Force along the tendon = fibres\' force × cos(angle)', value: show ? `${N(Ffib)} × cos ${Math.round(ang / D2R)}° = ${N(Ften)} (${(Ften / parF).toFixed(1)} × the parallel muscle)` : 'Reveal to see', tone: 'ok' });
    r.push({ label: 'Range the tendon can move (fibres shorten by about half)', value: show ? `${(range * 100).toFixed(1)} cm (${((range / (0.5 * LM)) * 100).toFixed(0)}% of the parallel muscle's)` : 'Reveal to see', tone: arch === 'parallel' ? 'ok' : 'warn' });
    const pts: [number, number][] = [], ptsR: [number, number][] = [];
    for (let a = 5; a <= 40; a += 1) {
      const lf = Math.min(LM, half / Math.sin(a * D2R));
      pts.push([a, ((VOL / lf) * SPEC * Math.cos(a * D2R)) / parF]);
      ptsR.push([a, (0.5 * lf * Math.cos(a * D2R)) / (0.5 * LM)]);
    }
    r.push({ label: 'Force and range against the pennation angle', value: arch === 'parallel' ? 'Parallel: 1 × force, 1 × range' : `${(Ften / parF).toFixed(1)} × force`, curve: {
      title: 'Tendon force and range of movement against the pennation angle, compared with a parallel muscle of the same volume', x: 'Pennation angle (°)', y: 'Times the parallel muscle', xMin: 5, xMax: 40, yMin: 0, yMax: Math.max(...pts.map((q) => q[1])) * 1.1,
      series: [{ label: 'Force along the tendon', color: '#dc2626', points: pts }, { label: 'Range', color: '#0ea5e9', points: ptsR }], at: arch === 'parallel' ? undefined : [Math.round(ang / D2R), Ften / parF] } });
    r.push({ label: 'The trade-off', value: 'Pennate muscles pack in many short fibres: more force, less range and speed (quadriceps, soleus, deltoid). Parallel muscles have long fibres: range and speed (sartorius, biceps)' });
  }

  // ---------------- mode: motor units (drawing) ----------------
  const POOLS: Record<string, { label: string; ratio: string; lastAt: number; range: number }> = {
    eye: { label: 'An eye muscle (lateral rectus)', ratio: 'about 10 or fewer', lastAt: 0.4, range: 20 },
    hand: { label: 'A hand muscle (first dorsal interosseous)', ratio: 'about 340', lastAt: 0.5, range: 100 },
    calf: { label: 'A calf muscle (medial gastrocnemius)', ratio: 'about 1900', lastAt: 0.85, range: 120 },
  };
  function motorUnits(r: Readout[], show: boolean) {
    const m = motor!;
    const key = POOLS[String(values.muscle)] ? String(values.muscle) : 'hand';
    const P = POOLS[key];
    const pool = motorPool(120, P.range, P.lastAt);
    const E = anim !== undefined ? anim : clampN(num('effort', 30), 0, 100) / 100;
    const force = pool.force(E), nOn = pool.active(E), mean = pool.meanRate(E);
    for (let k = 0; k < m.K; k++) {
      const u = pool.units[Math.round(((k + 0.5) / m.K) * 119)];
      const hz = pool.rate(u, E);
      const lit = hz > 0;
      // brightness follows the firing rate; in play the unit flickers at a slowed copy of its rate
      const flick = anim !== undefined && lit ? 0.6 + 0.4 * Math.max(0, Math.sin(tNow * hz * 0.6 + k)) : 1;
      const col = new THREE.Color(lit ? (k < 3 ? 0xdc2626 : k < 7 ? 0xf97316 : 0xfacc15) : 0x475569).multiplyScalar(lit ? (0.55 + 0.45 * (hz / 35)) * flick : 1);
      (m.cells[k].material as THREE.MeshBasicMaterial).color.copy(col);
      (m.axons[k].l.material as THREE.LineBasicMaterial).color.copy(col);
      (m.fib[k].l.material as THREE.LineBasicMaterial).color.copy(col);
    }
    tags.a.set(V(-0.27, 0.2, 0.02), 'Motor neurons in the spinal cord (small at the top, large below)', true);
    tags.b.set(V(0.17, 0.12, 0.03), `${P.label}: lit fibres belong to active motor units`, true);
    r.push({ label: 'Muscle', value: P.label });
    r.push({ label: 'Effort (drive from the brain)', value: pc(E) });
    r.push({ label: 'Motor units recruited (of 120 in the model)', value: show ? `${nOn}: the smallest first (the size principle)` : 'Reveal to see', bar: show ? { share: nOn / 120, color: '#f97316' } : undefined });
    r.push({ label: 'Average firing rate of the active units', value: show ? `${mean.toFixed(0)} per second (rises with effort: rate coding)` : 'Reveal to see' });
    r.push({ label: 'Force (share of the maximum)', value: show ? pc(force) : 'Reveal to see', bar: show ? { share: force, color: '#dc2626' } : undefined });
    r.push({ label: 'Muscle fibres per motor neuron (innervation ratio)', value: `${P.ratio}: ${key === 'calf' ? 'large units for large forces' : 'small units for fine control'}` });
    r.push({ label: 'All units recruited by', value: `About ${pc(P.lastAt)} of maximum effort; above that the force rises by faster firing only` });
    const fp: [number, number][] = [], up: [number, number][] = [];
    for (let x = 0; x <= 100; x += 2) { fp.push([x, pool.force(x / 100) * 100]); up.push([x, (pool.active(x / 100) / 120) * 100]); }
    r.push({ label: 'Force and units recruited against effort', value: `${pc(force)} force`, curve: {
      title: 'Force and the share of motor units recruited against effort', x: 'Effort (%)', y: '% of maximum', xMin: 0, xMax: 100, yMin: 0, yMax: 105,
      series: [{ label: 'Units recruited', color: '#f97316', points: up }, { label: 'Force', color: '#dc2626', points: fp }], at: [E * 100, force * 100] } });
    r.push({ label: 'Order of recruitment', value: 'Small units (slow, type I, tire little) first; large units (fast, type II, tire quickly) only for strong or fast efforts' });
  }

  function update() {
    hide();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'types') types(r, show);
    else if (mode === 'lt') lengthTension(r, show);
    else if (mode === 'fv') forceVelocity(r, show);
    else if (mode === 'group') group(r, show);
    else if (mode === 'pennation') pennation(r, show);
    else motorUnits(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels: [...Object.values(arrows).map((a) => a.label), ...Object.values(tags).map((t) => t.object), ...labelsExtra],
    setControls(v) {
      values = { ...values, ...v, mode };
      anim = undefined;
      update();
    },
    animate(t) {
      tNow = t;
      if (t <= 0) anim = undefined;
      else if (mode === 'types' || mode === 'fv') anim = (t % 4) / 4;
      else anim = sm(0, 2.6, t % 6) * (1 - sm(3.4, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
