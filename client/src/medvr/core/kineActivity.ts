// Muscle activity in whole-body tasks on the atlas skeleton (stage 59): Z-Anatomy bones posed through the kineBody.ts rig.
//   mode 'emg'     a squat or a sit-to-stand. At each moment the net moment at the hip, knee and ankle (per leg) and at
//                  L5/S1 is found from the weight of the segments above the joint and their horizontal distance from it
//                  (a slow, static estimate; Winter's segment masses on the posed skeleton). Each muscle group's activity
//                  is shown as that moment against its strength, an EMG-style estimate rather than a recording; the
//                  sit-to-stand phases follow Schenkman et al. (1990).
//   mode 'nordic'  the Nordic hamstring curl: kneeling, ankles held, leaning forwards from the knees as one piece. The
//                  knee moment of everything above the knees is held by the hamstrings lengthening (eccentric); the
//                  force on the ankle strap is that moment ÷ the knee-to-strap distance (as a NordBord measures it).
// Teaching values (said so on screen): muscle strengths per kilogram of body mass, the hamstring moment arm (4 cm), the
// postures; the 256 N strap force is from Opar et al. (2015).

import * as THREE from 'three';
import { bodyOutline } from './kineBuild';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, line, setLine, sm, tag } from './kineJointParts';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
// Winter (2009) segment masses (share of body mass)
const M = { head: 0.081, trunk: 0.355, pelvis: 0.142, upperArm: 0.028, forearm: 0.016, hand: 0.006, thigh: 0.1, shank: 0.0465, foot: 0.0145 };
// strengths (N·m per kg of body mass, per leg; the back for both sides together): teaching values
const STR = { quad: 3.0, glute: 3.0, calf: 2.0, ta: 0.6, back: 3.5 };
const HAM_ARM = 0.04; // hamstring moment arm at the knee (m), a teaching value (about 3-5 cm through the range)

export async function buildActivity(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  root.add(rig.root);
  const outline = bodyOutline(rig); // stage 63b: the see-through outline, in views with the body build controls
  outline.setVisible(false);
  root.add(outline.tag.object);
  const mode = String(preset.mode || 'emg');
  const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.42), mat(0x334155));
  const seatLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 10), mat(0x334155));
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.7), mat(0x1e3a8a));
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.06), mat(0x0f766e));
  root.add(floor, seat, seatLeg, pad, strap);
  // muscle groups on the right side, drawn as tubes whose colour shows the activity
  const tube = () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6, transparent: true, opacity: 0.8 }));
    root.add(m);
    return {
      m,
      set(a: THREE.Vector3, b: THREE.Vector3, r: number, act: number) {
        m.visible = true;
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.scale.set(r, Math.max(1e-4, a.distanceTo(b)), r);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
        const c = new THREE.Color(0x94a3b8).lerp(new THREE.Color(0xdc2626), clamp(act, 0, 1));
        (m.material as THREE.MeshStandardMaterial).color.copy(c);
      },
    };
  };
  const mus = { quad: tube(), glute: tube(), ham: tube(), calf: tube(), ta: tube(), back: tube() };
  const fK = forceArrow('#dc2626', 0.004), fS = forceArrow('#0f766e', 0.004), fW = forceArrow('#7c3aed', 0.004);
  const arrows = [fK, fS, fW];
  for (const a of arrows) root.add(a.object, a.label);
  const gLine = line('#7c3aed', 0.7), armLine = line('#dc2626', 0.95);
  root.add(gLine, armLine);
  const tags = { quad: tag('#dc2626'), glute: tag('#b45309'), calf: tag('#0f766e'), ta: tag('#2563eb'), back: tag('#7c3aed'), note: tag('#334155') };
  for (const t of Object.values(tags)) root.add(t.object);

  let values: PlayValues = { mode, task: 'squat', phase: 25, depth: 90, mass: 70, lean: 30, strength: 140, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const L = (n: number) => (n < 0.5 ? 0 : 0.04 + 0.15 * Math.sqrt(Math.min(n, 8000) / 1000));
  rig.root.updateMatrixWorld(true);
  const restAnkle = rig.legs.map((Lg) => wp(Lg.foot));
  const restKneeZ = wp(rig.legs[0].shank).z;

  function plant() {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const now = wp(rig.legs[0].foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
    const want = restAnkle[0].clone().add(restAnkle[1]).multiplyScalar(0.5);
    rig.root.position.x += want.x - now.x;
    rig.root.position.z += want.z - now.z;
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball, Lg.tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y += rig.floorY - low;
    rig.root.updateMatrixWorld(true);
  }
  /** Segment masses and centres from the posed skeleton. */
  function segments() {
    rig.root.updateMatrixWorld(true);
    const l5 = wp(rig.level.L5), c7 = wp(rig.level.C7), vx = wp(rig.vertex), hip = wp(rig.pelvis);
    const up: [number, THREE.Vector3][] = [[M.head, c7.clone().lerp(vx, 0.5)], [M.trunk, l5.clone().lerp(c7, 0.45)]];
    for (const A of rig.arms) {
      const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
      up.push([M.upperArm, sh.clone().lerp(el, 0.436)], [M.forearm, el.clone().lerp(wr, 0.43)], [M.hand, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
    }
    const pelvis: [number, THREE.Vector3] = [M.pelvis, hip.clone().lerp(l5, 0.4)];
    const legs = rig.legs.map((Lg) => {
      const h = wp(Lg.thigh), k = wp(Lg.shank), a = wp(Lg.foot), t = wp(Lg.tip), hl = wp(Lg.heel);
      return { h, k, a, thigh: [M.thigh, h.clone().lerp(k, 0.433)] as [number, THREE.Vector3], shank: [M.shank, k.clone().lerp(a, 0.433)] as [number, THREE.Vector3], foot: [M.foot, hl.clone().lerp(t, 0.44)] as [number, THREE.Vector3] };
    });
    return { l5, up, pelvis, legs };
  }
  const com = (list: [number, THREE.Vector3][]) => {
    let m = 0;
    const c = V();
    for (const [f, p] of list) { m += f; c.addScaledVector(p, f); }
    return { m, c: c.multiplyScalar(1 / Math.max(m, 1e-9)) };
  };
  /** Net moments per leg (N·m, + = the named muscle group must act) for the posed skeleton. */
  function moments(mass: number, feetShare = 1) {
    const s = segments();
    const lg = s.legs[0];
    const aboveHip = com([...s.up, s.pelvis]);
    const aboveKnee = com([...s.up, s.pelvis, s.legs[0].thigh, s.legs[1].thigh]);
    const aboveAnkle = com([...s.up, s.pelvis, s.legs[0].thigh, s.legs[1].thigh, s.legs[0].shank, s.legs[1].shank]);
    const W = (m: number) => m * mass * G;
    const hipExt = (W(aboveHip.m) / 2) * (aboveHip.c.z - lg.h.z); // trunk in front of the hips: hip extensors
    const kneeExt = feetShare * (W(aboveKnee.m) / 2) * (lg.k.z - aboveKnee.c.z); // weight behind the knees: quadriceps
    const ankleM = feetShare * (W(aboveAnkle.m) / 2) * (aboveAnkle.c.z - lg.a.z); // + plantarflexors, − dorsiflexors
    let back = 0;
    for (const [f, p] of s.up) back += W(f) * (p.z - s.l5.z);
    return { hipExt, kneeExt, ankleM, back, cog: aboveAnkle.c, s };
  }
  const act = (Mn: number, strength: number, mass: number) => clamp(Mn / (strength * mass), 0, 1.2);

  // ---------- poses ----------
  function poseSquat(p: number, depth: number) {
    const d = newDofs();
    d.keepLegsVertical = false;
    const q = p <= 0.5 ? sm(0, 0.5, p) : 1 - sm(0.5, 1, p); // down and up
    const k = depth * q, alpha = 0.55 * k, beta = 0.45 * k;
    d.tilt = 0.45 * alpha;
    d.trunkTarget = 0.62 * alpha;
    d.headLevel = true;
    for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: alpha + d.tilt, knee: k, dorsi: beta, abd: 4 };
    d.arms[0] = d.arms[1] = { flex: 70 * q + 10, abd: 4, elbow: 10 };
    applyDofs(rig, d);
    plant();
    return { k, q, descending: p < 0.5 };
  }
  // sit-to-stand: the trunk leans forwards to seat-off (35%), then the hips and knees extend; standing by 85%
  function poseSts(p: number) {
    const lean = 40 * sm(0, 0.35, p) * (1 - sm(0.4, 0.85, p));
    const k = 90 * (1 - sm(0.35, 0.85, p));
    const beta = 8 + 10 * sm(0.1, 0.35, p) - 18 * sm(0.35, 0.85, p);
    const d: Dofs = newDofs();
    d.keepLegsVertical = false;
    d.tilt = 0.55 * lean;
    d.trunkTarget = lean;
    d.headLevel = true;
    const alpha = k - Math.max(0, beta);
    for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: alpha + d.tilt, knee: k, dorsi: Math.max(0, beta), abd: 4 };
    d.arms[0] = d.arms[1] = { flex: 25, abd: 10, elbow: 110 };
    applyDofs(rig, d);
    plant();
    const feet = p < 0.2 ? 0.2 : p < 0.35 ? 0.2 + 0.8 * sm(0.2, 0.35, p) : 1; // the share of weight on the feet
    return { k, lean, feet };
  }
  function phaseName(p: number) {
    if (p < 0.33) return 'Flexion momentum: the trunk leans forwards, still seated';
    if (p < 0.4) return 'Momentum transfer: seat-off, the weight moves onto the feet';
    if (p < 0.85) return 'Extension: the hips and knees straighten';
    return 'Stabilisation: standing';
  }

  function drawMuscles(a: { quad: number; glute: number; calf: number; ta: number; back: number }) {
    const Lg = rig.legs[0];
    const th = Lg.thigh, sh = Lg.shank;
    const P = (o: THREE.Object3D, x: number, y: number, z: number) => o.localToWorld(V(x, y, z));
    mus.quad.set(P(th, 0, -0.06, 0.055), P(th, 0, -0.36, 0.06), 0.03, a.quad);
    mus.glute.set(P(rig.pelvis, Lg.thigh.position.x * 0.9, 0.06, -0.09), P(th, 0, -0.1, -0.035), 0.03, a.glute);
    mus.ham.set(P(th, 0, -0.06, -0.05), P(th, 0, -0.36, -0.05), 0.022, a.glute * 0.6);
    mus.calf.set(P(sh, 0, -0.04, -0.045), P(sh, 0, -0.22, -0.04), 0.026, a.calf);
    mus.ta.set(P(sh, 0, -0.06, 0.03), P(sh, 0, -0.3, 0.035), 0.012, a.ta);
    mus.back.set(P(rig.level.L5, 0, 0.0, -0.06), P(rig.level.T10, 0, 0, -0.06), 0.022, a.back);
    return { quad: P(th, 0, -0.2, 0.09), glute: P(rig.pelvis, Lg.thigh.position.x, 0.03, -0.12), calf: P(sh, 0, -0.12, -0.08), ta: P(sh, 0, -0.18, 0.06), back: P(rig.level.L3, 0, 0, -0.1) };
  }

  function emg(r: Readout[], show: boolean) {
    const task = values.task === 'sts' ? 'sts' : 'squat';
    const mass = clamp(num('mass', 70), 30, 150);
    const p = tAnim !== undefined ? tAnim : clamp(num('phase', 25), 0, 100) / 100;
    const depth = clamp(num('depth', 90), 30, 120);
    const evalAt = (pp: number) => {
      if (task === 'squat') {
        const sq = poseSquat(pp, depth);
        return { ...moments(mass), sq, sts: undefined };
      }
      const st = poseSts(pp);
      return { ...moments(mass, st.feet), sts: st, sq: undefined };
    };
    // the activity curves over the whole task, then pose the moment shown
    const cur: Record<string, [number, number][]> = { quad: [], glute: [], calf: [], ta: [], back: [] };
    const actOf = (m: ReturnType<typeof evalAt>, pp: number) => {
      // the dorsiflexors start the sit-to-stand by pulling the shank forwards (Goulart and Valls-Solé 1999): a short burst
      const taBurst = task === 'sts' ? 0.35 * sm(0.05, 0.15, pp) * (1 - sm(0.3, 0.42, pp)) : 0;
      return {
        quad: act(m.kneeExt, STR.quad, mass), glute: act(m.hipExt, STR.glute, mass), calf: act(m.ankleM, STR.calf, mass),
        ta: Math.max(act(-m.ankleM, STR.ta, mass), taBurst), back: act(m.back, STR.back, mass),
      };
    };
    for (let x = 0; x <= 100; x += 4) {
      const a = actOf(evalAt(x / 100), x / 100);
      for (const k of Object.keys(cur)) cur[k].push([x, (a as Record<string, number>)[k] * 100]);
    }
    const m = evalAt(p);
    const a = actOf(m, p);
    const at = drawMuscles(a);
    seat.visible = seatLeg.visible = task === 'sts';
    if (task === 'sts') {
      // the seat stays where the hips were at the start
      poseSts(0);
      const hip0 = wp(rig.pelvis);
      const seatY = hip0.y - 0.09;
      evalAt(p);
      seat.position.set(0, seatY - 0.02, hip0.z - 0.02);
      seatLeg.scale.set(1, seatY - 0.04 - rig.floorY, 1);
      seatLeg.position.set(0, rig.floorY + (seatY - 0.04 - rig.floorY) / 2, hip0.z - 0.02);
      drawMuscles(a);
    }
    const ecc = task === 'squat' ? p < 0.5 : false;
    const word = (x: number) => (x > 0.6 ? 'high' : x > 0.3 ? 'moderate' : x > 0.08 ? 'low' : 'little');
    const lab = (name: string, x: number, extra = '') => `${name}: ${show ? `${pc(x)} (${word(x)})` : '?'}${extra}`;
    tags.quad.set(at.quad, lab('Quadriceps', a.quad, task === 'squat' ? (ecc ? ', lengthening' : ', shortening') : ''), true);
    tags.glute.set(at.glute, lab('Gluteus maximus and hamstrings', a.glute), true);
    tags.calf.set(at.calf, lab('Calf', a.calf), true);
    tags.ta.set(at.ta, lab('Tibialis anterior', a.ta), true);
    tags.back.set(at.back, lab('Back extensors', a.back), true);
    // the line of gravity
    setLine(gLine, V(m.cog.x, rig.floorY + 0.005, m.cog.z), V(m.cog.x, m.cog.y + 0.3, m.cog.z));
    gLine.visible = show;
    if (task === 'squat') {
      r.push({ label: 'Task', value: 'Squat: down (0–50%) and back up (50–100%)' });
      r.push({ label: 'Point of the squat', value: `${Math.round(p * 100)}%, knees bent ${Math.round(m.sq!.k)}°${p < 0.5 ? ', going down' : ', coming up'}` });
      r.push({ label: 'Quadriceps work', value: p < 0.5 ? 'Eccentric: lengthening to control the descent' : 'Concentric: shortening to rise' });
    } else {
      r.push({ label: 'Task', value: 'Sit to stand, arms folded' });
      r.push({ label: 'Phase (Schenkman et al. 1990)', value: phaseName(p) });
      r.push({ label: 'Share of body weight on the feet', value: pc(m.sts!.feet) });
    }
    const bars: [string, keyof typeof a, string, number, string][] = [
      ['Quadriceps (knee extensor moment per leg)', 'quad', '#dc2626', m.kneeExt, `${STR.quad} N·m/kg`],
      ['Gluteus maximus and hamstrings (hip extensor moment per leg)', 'glute', '#b45309', m.hipExt, `${STR.glute} N·m/kg`],
      ['Back extensors (moment at L5/S1)', 'back', '#7c3aed', m.back, `${STR.back} N·m/kg`],
      ['Calf (plantarflexor moment per leg)', 'calf', '#0f766e', Math.max(0, m.ankleM), `${STR.calf} N·m/kg`],
      ['Tibialis anterior (dorsiflexor moment per leg)', 'ta', '#2563eb', Math.max(0, -m.ankleM), `${STR.ta} N·m/kg`],
    ];
    for (const [label, k, color, mom] of bars) r.push({ label, value: show ? `${pc(a[k])} of its strength (${mom.toFixed(0)} N·m)` : 'Reveal to see', bar: show ? { share: Math.min(1, a[k]), color } : undefined });
    r.push({ label: 'Muscle activity through the task (estimated from the joint moments)', value: `${Math.round(p * 100)}%`, curve: {
      title: `Estimated activity of each muscle group through the ${task === 'squat' ? 'squat' : 'sit-to-stand'}`, x: task === 'squat' ? 'Point of the squat (%)' : 'Point of the sit-to-stand (%)', y: 'Activity (% of strength)', xMin: 0, xMax: 100, yMin: 0, yMax: 100,
      series: [{ label: 'Quadriceps', color: '#dc2626', points: cur.quad }, { label: 'Gluteus maximus', color: '#b45309', points: cur.glute }, { label: 'Back extensors', color: '#7c3aed', points: cur.back }, { label: 'Calf', color: '#0f766e', points: cur.calf }, { label: 'Tibialis anterior', color: '#2563eb', points: cur.ta }],
      at: [p * 100, a.quad * 100], marks: task === 'squat' ? [{ x: 50, label: 'Bottom' }] : [{ x: 35, label: 'Seat-off' }] } });
    r.push({ label: 'How these are found', value: 'Net joint moment from the weight of the body above each joint × its horizontal distance (a slow movement), divided by a typical strength for that muscle group. Real EMG also shows co-contraction and differs between people' });
    if (task === 'sts') r.push({ label: 'What studies show', value: 'Tibialis anterior first (it brings the shank forwards), then the quadriceps and gluteus maximus peak around seat-off; the hamstrings and calf help at the end' });
    else r.push({ label: 'What studies show', value: 'Quadriceps activity rises with depth and is highest coming out of the bottom; the hamstrings stay low; leaning the trunk forwards moves work from the knees to the hips and back' });
  }

  function nordic(r: Readout[], show: boolean) {
    const mass = clamp(num('mass', 70), 30, 150);
    const lean = tAnim !== undefined ? 80 * tAnim : clamp(num('lean', 30), 0, 85);
    const cap = clamp(num('strength', 140), 40, 300); // eccentric knee flexor strength per leg (N·m)
    const poseN = (th: number) => {
      const d = newDofs();
      d.keepLegsVertical = false;
      d.tilt = th;
      d.trunkTarget = th;
      d.headLevel = true;
      for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 0, knee: 90 - th, dorsi: -55, abd: 3 };
      d.arms[0] = d.arms[1] = { flex: 40, abd: 8, elbow: 100 };
      applyDofs(rig, d);
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      const k = wp(rig.legs[0].shank);
      rig.root.position.set(0, rig.floorY + 0.075 - k.y, restKneeZ - k.z);
      rig.root.updateMatrixWorld(true);
      const s = segments();
      const above = com([...s.up, s.pelvis, s.legs[0].thigh, s.legs[1].thigh]);
      const kn = s.legs[0].k, an = s.legs[0].a;
      const Mleg = (above.m * mass * G / 2) * (above.c.z - kn.z); // per leg; + falls forwards: the hamstrings hold it
      const strapArm = kn.distanceTo(an);
      return { Mleg, above, kn, an, strapArm };
    };
    const pts: [number, number][] = [];
    let breakAt = -1;
    for (let th = 0; th <= 85; th += 2.5) {
      const q = poseN(th);
      pts.push([th, Math.max(0, q.Mleg)]);
      if (breakAt < 0 && q.Mleg > cap) breakAt = th;
    }
    const q = poseN(lean);
    const Mn = Math.max(0, q.Mleg);
    const Fham = Mn / HAM_ARM, Fstrap = Mn / q.strapArm;
    const over = Mn > cap;
    pad.visible = strap.visible = true;
    pad.position.set(0, rig.floorY + 0.008, restKneeZ - 0.2);
    strap.position.set(0, q.an.y, q.an.z);
    // the ham tubes: the hamstrings lengthening
    const Lg = rig.legs[0];
    const P = (o: THREE.Object3D, x: number, y: number, z: number) => o.localToWorld(V(x, y, z));
    for (const t of Object.values(mus)) t.m.visible = false;
    mus.ham.set(P(Lg.thigh, 0, -0.04, -0.05), P(Lg.thigh, 0, -0.38, -0.05), 0.028, clamp(Mn / cap, 0, 1));
    tags.glute.set(P(Lg.thigh, 0, -0.2, -0.1), `Hamstrings lengthening under load (eccentric): ${show ? pc(Mn / cap) : '?'} of their strength`, true);
    setLine(armLine, q.kn, V(q.kn.x, q.kn.y, q.above.c.z));
    armLine.visible = show;
    fW.set(q.above.c, V(0, -L(q.above.m * mass * G), 0), `Weight above the knees: ${N(q.above.m * mass * G)}`, show);
    fS.set(q.an.clone().add(V(0, L(Fstrap * 2), 0)), V(0, -L(Fstrap * 2), 0), `Strap holds each ankle down: ${N(Fstrap)}`, show);
    tags.note.set(V(q.kn.x, q.kn.y + 0.04, (q.kn.z + q.above.c.z) / 2), `Lever arm ${(Math.abs(q.above.c.z - q.kn.z) * 100).toFixed(0)} cm`, show);
    r.push({ label: 'Exercise', value: 'Nordic hamstring curl: kneel with the ankles held, lower the body forwards slowly from the knees, keeping the hips straight' });
    r.push({ label: 'Lean forwards from upright', value: `${Math.round(lean)}° (knees ${Math.round(90 - lean)}° flexed)` });
    r.push({ label: 'Knee moment per leg = ½ × weight above the knees × horizontal distance', value: show ? `${Mn.toFixed(0)} N·m` : 'Reveal to see' });
    r.push({ label: 'Hamstring force per leg = moment ÷ 4 cm', value: show ? `${N(Fham)} (${(Fham / (mass * G)).toFixed(1)} × body weight)` : 'Reveal to see', tone: 'warn' });
    r.push({ label: 'Force on each ankle strap = moment ÷ knee-to-strap distance', value: show ? `${N(Fstrap)} (strap ${(q.strapArm * 100).toFixed(0)} cm from the knee)` : 'Reveal to see' });
    r.push({ label: 'Eccentric knee flexor strength per leg', value: `${cap} N·m (${N(cap / q.strapArm)} on the strap at most)`, bar: { share: Math.min(1, Mn / cap), color: over ? '#dc2626' : '#16a34a' } });
    r.push({ label: 'Break point (where the person falls onto the hands)', value: show ? (breakAt < 0 ? 'Not reached: strong enough for the whole movement' : `At about ${breakAt}° of lean`) : 'Reveal to see', tone: show && over ? 'bad' : 'ok' });
    r.push({ label: 'Strength and injury', value: 'In elite Australian football, players pulling less than about 256 N per leg on this test before the season had more hamstring strains (Opar et al. 2015); Nordic programmes roughly halve hamstring injuries (van der Horst et al. 2015)' });
    r.push({ label: 'Knee moment against lean', value: `${Mn.toFixed(0)} N·m`, curve: {
      title: 'Knee moment per leg against the forward lean, with the eccentric strength', x: 'Forward lean (°)', y: 'Moment per leg (N·m)', xMin: 0, xMax: 85, yMin: 0, yMax: Math.max(cap * 1.2, ...pts.map((x) => x[1])) * 1.05,
      series: [{ label: 'Knee moment', color: '#dc2626', points: pts }, { label: 'Strength', color: '#16a34a', points: [[0, cap], [85, cap]], dashed: true }], at: [lean, Mn], marks: breakAt >= 0 ? [{ x: breakAt, label: 'Break point' }] : [] } });
    r.push({ label: 'Why eccentric', value: 'The hamstrings work hardest while lengthening at the end of the swing in sprinting, where most strains happen; the Nordic curl trains exactly that' });
  }

  function update() {
    outline.fromValues(values);
    seat.visible = seatLeg.visible = pad.visible = strap.visible = false;
    for (const t of Object.values(mus)) t.m.visible = false;
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    gLine.visible = armLine.visible = false;
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'nordic') nordic(r, show);
    else emg(r, show);
    outline.updateTag();
    out = r;
  }
  update();

  return {
    object: root,
    labels: [outline.tag.object, ...arrows.map((a) => a.label), ...Object.values(tags).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      if (t <= 0) {
        tAnim = undefined;
        return update();
      }
      tAnim = mode === 'nordic' ? sm(0, 4, t % 6) : (t % 6) / 6;
      update();
    },
    readouts: () => out,
  };
}
