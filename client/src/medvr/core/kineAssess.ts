// Assessment on real bones (stage 60).
//   mode 'mmt'    manual muscle testing 0-5 of the elbow flexors on the Z-Anatomy elbow (kineElbowRig.ts). Each grade is
//                 given a strength (torque the flexors can make); the forearm then moves as far as that strength allows
//                 against the weight of the forearm and hand (Winter's masses, measured lever arms) and the examiner's
//                 hand at the wrist. Grades 0-2 are tested with gravity eliminated: seen from above, the forearm slides
//                 on a smooth board, so its weight does not turn the elbow.
//   mode 'prr'    passive, active-assisted, active and resisted movement, and Cyriax's selective tension: which test
//                 hurts when the painful structure is a muscle and tendon (contractile) or the capsule (inert).
//   mode 'gonio'  goniometry of the elbow or knee: the goniometer's axis on the lateral epicondyle (found on the bone),
//                 its stationary arm toward the acromion (elbow, off the model) or the greater trochanter (knee), its
//                 moving arm toward the radial styloid or the lateral malleolus (both found on the bone). The reading is
//                 the angle between the arms in the plane of movement; moving the axis shows the error.
// Teaching values (said so on screen): the strength given to each grade, the examiner's force, normal ranges (AAOS).
// Sources: Medical Research Council 1976; Hislop et al. 2014; Kendall et al. 2005; Bohannon 2005; Cyriax 1982;
// Norkin and White 2016; Gajdosik and Bohannon 1987; Winter 2009.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, forceArrow, loadJoint, sm, tag } from './kineJointParts';
import { G, elbowRig } from './kineElbowRig';
import { elbowMarks } from './kineElbowMarks';
import { measureLine, nameTag, pointMark, angleArc } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const NORMAL_NM = 60; // elbow flexor strength of a healthy adult (N·m), a teaching value
// the strength given to each grade (N·m at the strongest angle); grades 1 and 2 are below the forearm's own weight
const GRADE_NM: Record<string, number> = { '0': 0, '1': 0.15, '2': 1.2, '3': 4.5, '4': 22, '5': 60 };
const GRADE_TEXT: Record<string, string> = {
  '0': '0: no contraction seen or felt',
  '1': '1: a flicker of contraction, no movement',
  '2': '2: full range with gravity eliminated',
  '3': '3: full range against gravity, no added resistance',
  '4': '4: full range against gravity and some resistance',
  '5': '5: normal strength: holds against full resistance',
};

export async function buildAssess(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'mmt');
  const joint = mode === 'gonio' && preset.joint === 'knee' ? 'knee' : 'elbow';
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  let values: PlayValues = { mode, grade: '3', pos: 'against', resist: 40, stage: 'active', lesion: 'none', joint, angle: 90, offset: 0, flex: 90, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const N = (n: number) => `${Math.round(n)} N`;
  const L = (n: number) => (n < 0.3 ? 0 : 0.03 + 0.09 * Math.sqrt(Math.min(n, 400) / 100));

  const arrows = { w: forceArrow('#334155', 0.0022), ex: forceArrow('#0f766e', 0.0022), mu: forceArrow('#dc2626', 0.0022) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const tags = { a: tag('#334155'), b: tag('#b45309'), c: tag('#dc2626') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }

  // ================= the elbow =================
  let E: Awaited<ReturnType<typeof setupElbow>> | undefined;
  async function setupElbow() {
    const { parts, info } = await loadJoint(base, 'elbow');
    const arm = new THREE.Group(), forearm = new THREE.Group();
    forearm.matrixAutoUpdate = false;
    arm.add(forearm);
    add(arm);
    for (const [name, m] of parts) (name === 'humerus' ? arm : forearm).add(m);
    const rig = elbowRig(parts, info);
    const marks = elbowMarks(rig, info);
    add(...marks.objects);
    labels.push(...marks.labels);
    // the board (gravity eliminated): a smooth surface in the plane of movement, under the forearm
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    board.quaternion.setFromUnitVectors(V(0, 0, 1), rig.flexAx);
    board.position.copy(rig.flexAx.clone().multiplyScalar(-0.03)).add(V(0, -0.02, 0.1));
    add(board);
    // the joint capsule, drawn simply as a see-through ball round the joint
    const capsule = new THREE.Mesh(new THREE.SphereGeometry(0.026, 24, 16), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.18, depthWrite: false }));
    add(capsule);
    const capTag = nameTag('#0ea5e9');
    add(capTag.object);
    labels.push(capTag.object);
    // the lateral epicondyle: the most lateral point of the humerus within 4 cm of the axis (lateral is −x here)
    const humUp = V3(info.humeral_axis_up).normalize();
    let latEpi = V(-0.03, 0.01, 0), found = false;
    {
      const hm = parts.get('humerus');
      if (hm) {
        hm.updateMatrix();
        const a = hm.geometry.getAttribute('position');
        let best = Infinity;
        for (let i = 0; i < a.count; i++) {
          const p = new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(hm.matrix);
          const up = p.dot(humUp);
          if (up < -0.005 || up > 0.04) continue;
          if (p.x < best) { best = p.x; latEpi = p.clone(); found = true; }
        }
      }
    }
    const sty = V3(info.radius_styloid);
    // the bones' starting pose is not fully straight: the true elbow angle (humeral shaft to the elbow-wrist line, in the
    // plane of movement) at the rig's 0°. Every angle in these views is the true angle.
    const ax = rig.flexAx.clone().normalize();
    const flat = (v: THREE.Vector3) => v.clone().addScaledVector(ax, -v.dot(ax)).normalize();
    const rest0 = 180 - flat(humUp).angleTo(flat(V3(info.wrist_centre))) / D2R;
    return { arm, forearm, rig, marks, board, capsule, capTag, humUp, latEpi, found, sty, rest0 };
  }

  // ================= the knee (goniometry) =================
  let K: Awaited<ReturnType<typeof setupKnee>> | undefined;
  async function setupKnee() {
    const { parts, info } = await loadJoint(base, 'limb');
    const femG = new THREE.Group(), tibG = new THREE.Group(), patG = new THREE.Group();
    for (const g of [femG, tibG, patG]) { g.matrixAutoUpdate = false; add(g); }
    const pcs = (info.posterior_condyles as number[][]).map(V3);
    const axP = pcs[0].clone().add(pcs[1]).multiplyScalar(0.5);
    const ankle = V3(info.ankle_centre);
    let ax = pcs[1].clone().sub(pcs[0]).normalize();
    const rot = (p: THREE.Vector3, a: THREE.Vector3, ang: number) =>
      new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(a, ang)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    if (ankle.clone().applyMatrix4(rot(axP, ax, 0.2)).z > ankle.z) ax = ax.multiplyScalar(-1); // + flexes the knee
    const medSign: number = info.medial_side_sign ?? 1; // the sign of x on the medial side
    const verts = (m?: THREE.Mesh) => {
      if (!m) return [] as THREE.Vector3[];
      m.updateMatrix();
      const a = m.geometry.getAttribute('position');
      const o: THREE.Vector3[] = [];
      for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix));
      return o;
    };
    let latEpi = axP.clone(), malleolus = ankle.clone(), fibHead = axP.clone().add(V(0, -0.06, 0));
    for (const [name, m] of parts) {
      if (name === 'tibia' || name === 'fibula') tibG.add(m);
      else if (name === 'patella') patG.add(m);
      else if (name !== 'hip-bone') femG.add(m);
      if (name === 'fibula') {
        const vs = verts(m);
        malleolus = vs.reduce((b, p) => (p.y < b.y ? p : b), vs[0]);
        fibHead = vs.reduce((b, p) => (p.y > b.y ? p : b), vs[0]);
      }
      if (name === 'femur-low' || name === 'femur') {
        // the lateral epicondyle: the most lateral point of the femur within 3 cm of the knee axis level
        for (const p of verts(m)) if (Math.abs(p.y - axP.y) < 0.03 && (p.x - axP.x) * -medSign > (latEpi.x - axP.x) * -medSign) latEpi = p.clone();
      }
    }
    const troch = V3(info.greater_trochanter_tip);
    return { femG, tibG, patG, axP, ax, rot, latEpi, malleolus, fibHead, troch };
  }

  // goniometer parts (both joints): a disc at the axis and two arms
  const gm = mat(0x1d4ed8, { transparent: true, opacity: 0.85, metalness: 0.2 });
  const gDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.003, 32), gm);
  const gArmS = new THREE.Mesh(new THREE.BoxGeometry(0.007, 1, 0.0025), gm);
  const gArmM = new THREE.Mesh(new THREE.BoxGeometry(0.007, 1, 0.0025), mat(0x60a5fa, { transparent: true, opacity: 0.9 }));
  const gm2 = [gDisc, gArmS, gArmM];
  for (const m of gm2) { m.renderOrder = 9; m.visible = false; add(m); }
  const pAxis = pointMark('#1d4ed8'), pProx = pointMark('#0f172a'), pDist = pointMark('#0f172a'), pExtra = pointMark('#64748b');
  const gArc = angleArc('#1d4ed8', 'Goniometer reading');
  const offLine = measureLine('#dc2626', 'Distance the goniometer axis is off the joint axis');
  const levLine = measureLine('#0d9488', 'Lever arm of the forearm and hand weight');
  for (const m of [pAxis, pProx, pDist, pExtra]) { add(m.object, m.label); labels.push(m.label); }
  add(gArc.object, gArc.label, offLine.object, offLine.label, levLine.object, levLine.label);
  labels.push(gArc.label, offLine.label, levLine.label);
  const nm = { a: nameTag(), b: nameTag(), c: nameTag(), d: nameTag() };
  for (const t of Object.values(nm)) { add(t.object); labels.push(t.object); }
  const placeBar = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, normal: THREE.Vector3) => {
    m.visible = true;
    m.position.copy(a).lerp(b, 0.5);
    m.scale.set(1, a.distanceTo(b), 1);
    const y = b.clone().sub(a).normalize();
    const z = normal.clone().normalize();
    const x = y.clone().cross(z).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  };

  if (joint === 'knee') K = await setupKnee();
  else E = await setupElbow();

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of Object.values(nm)) t.set(V(), '', false);
    for (const m of gm2) m.visible = false;
    for (const m of [pAxis, pProx, pDist, pExtra]) m.set(V(), '', false);
    gArc.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    offLine.set(V(), V(), '', false);
    levLine.set(V(), V(), '', false);
    if (E) { E.board.visible = false; E.capsule.visible = false; E.capTag.set(V(), '', false); E.marks.hide(); }
  }

  /** Pose the elbow at flexion `flex` and solve for the forearm and hand weight; g: gravity in the model's frame. */
  const poseElbow = (flex: number, g?: THREE.Vector3) => {
    const s = E!.rig.solve(flex - E!.rest0, 0, 70, 'biceps', g ? { g } : {});
    E!.forearm.matrix.copy(s.mF);
    E!.forearm.matrixWorldNeedsUpdate = true;
    return s;
  };
  /** The examiner's push at the wrist: at right angles to the forearm, toward extension. */
  const pushDir = (s: ReturnType<typeof poseElbow>) => s.fhat.clone().cross(E!.rig.flexAx).normalize();

  // ---------------- manual muscle testing ----------------
  function mmt(r: Readout[], show: boolean) {
    const e = E!;
    const grade = GRADE_TEXT[String(values.grade)] ? String(values.grade) : '3';
    const elim = values.pos === 'eliminated';
    const resistN = grade === '4' || grade === '5' ? clamp(num('resist', 40), 0, 400) : 0;
    const cap = GRADE_NM[grade];
    const shape = (a: number) => 0.55 + 0.45 * Math.sin(clamp(a, 0, 150) * D2R * (180 / 150)); // strongest in mid-range
    // the torque needed at each angle: the weight of the forearm and hand (not when gravity is eliminated) and the push
    const gElim = e.rig.flexAx.clone();
    const need = (a: number) => {
      const s = e.rig.solve(a - e.rest0, 0, 70, 'biceps', elim ? { g: gElim } : {});
      const lever = s.w.length();
      return Math.max(0, -s.tauG) + (elim ? 0.15 : 0) + (a >= 85 ? resistN * lever : 0); // 0.15 N·m: friction on the board
    };
    // the furthest the elbow gets
    let reach = 0;
    if (cap > 0.1) for (let a = 0; a <= 150; a += 1) { if (cap * shape(a) >= need(a)) reach = a; else break; }
    const goal = resistN > 0 ? Math.min(90, reach) : reach;
    let flex = goal;
    if (anim !== undefined) flex = goal * sm(0, 0.6, anim) * (1 - sm(0.8, 1, anim));
    const s = poseElbow(flex, elim ? gElim : undefined);
    const lever = s.w.length();
    e.marks.update(s, { muscle: 'biceps', show, noBand: grade === '0' });
    const flick = grade === '1' && anim !== undefined ? 0.5 + 0.5 * Math.sin(anim * 60) : 1;
    // the forearm and hand weight
    const W = (s.Wf.length() + s.Wh.length());
    const com = s.comF.clone().multiplyScalar(s.Wf.length()).add(s.comH.clone().multiplyScalar(s.Wh.length())).multiplyScalar(1 / Math.max(W, 1e-6));
    if (elim) {
      e.board.visible = true;
      tags.a.set(com.clone().add(V(0, -0.03, 0)), 'Seen from above: the forearm slides on a smooth board, so the weight of the forearm and hand pulls into the board and does not turn the elbow', true);
    } else {
      arrows.w.set(com, V(0, -L(W * 3), 0), `Weight of the forearm and hand: ${N(W)}`, show);
      const foot = e.marks.perpFoot(com, V(0, -1, 0));
      levLine.set(V(), foot, `Lever arm of the forearm and hand weight ${Math.round(foot.length() * 1000)} mm`, show);
    }
    if (resistN > 0) {
      const d = pushDir(s);
      const at = s.fhat.clone().multiplyScalar(lever);
      arrows.ex.set(at.clone().addScaledVector(d, -L(resistN)), d.clone().multiplyScalar(L(resistN)), `Examiner's hand at the wrist: ${N(resistN)}`, show);
    }
    if (grade !== '0') arrows.mu.set(s.ins, s.u.clone().multiplyScalar(0.05 * flick * (0.4 + 0.6 * Math.min(1, cap / 20))), grade === '1' ? 'Biceps: a flicker of contraction' : `Biceps and the other elbow flexors pulling`, true);
    const holds = cap * shape(90) >= need(90);
    const gravT = Math.max(0, -e.rig.solve(90 - e.rest0, 0, 70, 'biceps').tauG);
    r.push({ label: 'Grade (Medical Research Council scale)', value: GRADE_TEXT[grade] });
    r.push({ label: 'Test position', value: elim ? 'Gravity eliminated: shoulder abducted 90°, the forearm moves across a smooth board (seen from above)' : 'Against gravity: sitting, arm by the side, the elbow bends upward' });
    r.push({ label: 'Strength given to this grade (elbow flexors, strongest angle)', value: `${cap.toFixed(cap < 2 ? 2 : 0)} N·m (${(100 * cap / NORMAL_NM).toFixed(cap < 6 ? 1 : 0)}% of normal)`, bar: { share: cap / NORMAL_NM, color: '#dc2626' } });
    r.push({ label: 'Torque of the forearm and hand weight at 90° (measured lever arm)', value: `${gravT.toFixed(1)} N·m: ${(100 * gravT / NORMAL_NM).toFixed(0)}% of normal strength` });
    r.push({ label: 'Range reached', value: show ? (reach >= 149 ? 'Full range' : reach < 1 ? 'No movement' : `To ${Math.round(reach)}° only`) : 'Reveal to see', tone: show ? (reach >= 149 ? 'ok' : 'warn') : undefined });
    if (resistN > 0) r.push({ label: `Examiner's push at the wrist (${(lever * 100).toFixed(0)} cm from the elbow axis), tested at 90°`, value: show ? `${N(resistN)} = ${(resistN * lever).toFixed(1)} N·m: ${holds ? 'the elbow holds' : 'the elbow gives way (breaks)'}` : 'Reveal to see', tone: show ? (holds ? 'ok' : 'warn') : undefined });
    r.push({ label: 'Strength by grade', value: `Grade ${grade}`, curve: {
      title: 'Strength given to each grade as a share of normal (teaching values)', x: 'Grade', y: '% of normal strength', xMin: 0, xMax: 5, yMin: 0, yMax: 100,
      series: [{ label: 'Strength', color: '#dc2626', points: ['0', '1', '2', '3', '4', '5'].map((k) => [Number(k), (100 * GRADE_NM[k]) / NORMAL_NM] as [number, number]) }],
      at: [Number(grade), (100 * cap) / NORMAL_NM], marks: [{ x: 3, label: 'Against gravity' }] } });
    r.push({ label: 'Why grade 4 needs care', value: 'Grade 3 needs only a few per cent of normal strength; grades 4 and 5 cover the rest, so a hand-held dynamometer measures strength above grade 3 better (Bohannon 2005)' });
  }

  // ---------------- passive to resisted, selective tension ----------------
  function prr(r: Readout[], show: boolean) {
    const e = E!;
    const stage = String(values.stage || 'active');
    const lesion = String(values.lesion || 'none');
    const resisted = stage === 'resisted';
    let flex = clamp(num('flex', 90), 0, 150);
    if (anim !== undefined) flex = resisted ? 90 : 20 + 125 * sm(0, 0.5, anim) * (1 - sm(0.6, 1, anim));
    if (resisted) flex = 90;
    const s = poseElbow(flex);
    e.marks.update(s, { muscle: 'biceps', show: true });
    const lever = s.w.length();
    const tg = Math.max(0, -s.tauG);
    const resistT = resisted ? 25 : 0; // the examiner's push for the resisted test (N·m), a teaching value
    const muscleShare = stage === 'passive' ? 0 : stage === 'aarom' ? 0.5 : 1;
    const tm = muscleShare * tg + resistT;
    const tTher = stage === 'passive' ? tg : stage === 'aarom' ? 0.5 * tg : 0;
    const W = s.Wf.length() + s.Wh.length();
    const com = s.comF.clone().multiplyScalar(s.Wf.length()).add(s.comH.clone().multiplyScalar(s.Wh.length())).multiplyScalar(1 / Math.max(W, 1e-6));
    arrows.w.set(com, V(0, -L(W * 3), 0), `Weight of the forearm and hand: ${N(W)}`, true);
    const d = pushDir(s);
    const at = s.fhat.clone().multiplyScalar(lever);
    if (tTher > 0.05) arrows.ex.set(at.clone().addScaledVector(d, L(tTher / lever)), d.clone().multiplyScalar(-L(tTher / lever)), `Therapist's hand lifts the forearm: ${N(tTher / lever)}`, true);
    if (resisted) arrows.ex.set(at.clone().addScaledVector(d, -L(resistT / lever)), d.clone().multiplyScalar(L(resistT / lever)), `Therapist's hand resists: ${N(resistT / lever)}`, true);
    if (tm > 0.05) arrows.mu.set(s.ins, s.u.clone().multiplyScalar(L(tm / 0.035)), `Biceps and the other elbow flexors: ${N(tm / Math.max(0.02, Math.abs(s.perN)))}`, true);
    // pain: Cyriax's selective tension
    const endRange = !resisted && flex > 130;
    const painContract = lesion === 'contractile' && (resisted || (stage !== 'passive' && tm > 1.5));
    const painInert = lesion === 'inert' && endRange;
    e.capsule.visible = true;
    e.capsule.position.set(0, 0, 0);
    (e.capsule.material as THREE.MeshStandardMaterial).color.setHex(painInert ? 0xdc2626 : 0x0ea5e9);
    e.capTag.set(V(0.02, -0.01, 0.02), painInert ? 'Elbow joint capsule: PAINFUL (stretched at the end of range)' : 'Elbow joint capsule (drawn simply)', true);
    if (painContract) tags.c.set(s.ins.clone().addScaledVector(s.u, 0.09), 'Biceps tendon: PAINFUL (the muscle is working)', true);
    else if (lesion === 'contractile') tags.c.set(s.ins.clone().addScaledVector(s.u, 0.09), 'Biceps tendon (the painful structure)', true);
    const words: Record<string, string> = {
      passive: 'Passive: the therapist moves the elbow; the muscles stay relaxed',
      aarom: 'Active-assisted: the person tries; the therapist helps with the rest',
      active: 'Active: the person moves the elbow alone against gravity',
      resisted: 'Resisted (isometric, mid-range): the therapist pushes and the person holds still',
    };
    r.push({ label: 'Movement', value: words[stage] });
    r.push({ label: 'Elbow flexion', value: `${Math.round(flex)}°` });
    r.push({ label: 'Torque of the forearm and hand weight here', value: `${tg.toFixed(1)} N·m` });
    r.push({ label: 'Who supplies it', value: `Muscles ${Math.round((100 * tm) / Math.max(tm + tTher, 1e-6))}%, therapist ${Math.round((100 * tTher) / Math.max(tm + tTher, 1e-6))}%${resisted ? ' (plus the push the muscles hold)' : ''}`, bar: { share: tm / Math.max(tm + tTher, 1e-6), color: '#dc2626' } });
    r.push({ label: 'Use in treatment', value: stage === 'passive' ? 'Grades 0-1, or when movement must not use the muscle (after a tendon repair): keeps the joint moving' : stage === 'aarom' ? 'Grade 2 to 3−: the muscle works as far as it can' : stage === 'active' ? 'Grade 3: the weight of the forearm and hand is the resistance' : 'Grades 4-5: strengthening, and testing the muscle and tendon' });
    const where = lesion === 'none' ? 'None chosen' : lesion === 'contractile' ? 'Muscle and tendon (contractile): resisted test painful; passive movement painless, except a stretch at the opposite end of range' : 'Capsule (inert): passive and active movement painful at the end of range; resisted test painless';
    r.push({ label: 'Painful structure', value: where });
    r.push({ label: 'Pain now', value: show ? (painContract || painInert ? 'Yes' : 'No') : 'Reveal to see', tone: show ? (painContract || painInert ? 'bad' : 'ok') : undefined });
    r.push({ label: 'Selective tension (Cyriax)', value: 'Passive movement stretches inert tissue such as the capsule; a resisted test works contractile tissue (muscle and tendon) without moving the joint. Comparing the two points to the painful structure' });
  }

  // ---------------- goniometry ----------------
  function gonio(r: Readout[], show: boolean) {
    const off = clamp(num('offset', 0), -3, 3) / 100; // metres: + toward the shoulder or hip (proximal)
    let ang = clamp(num('angle', 90), 0, joint === 'knee' ? 140 : 150);
    if (anim !== undefined) ang = (joint === 'knee' ? 135 : 150) * sm(0, 0.5, anim) * (1 - sm(0.6, 1, anim));
    let axisJ: THREE.Vector3, axisDir: THREE.Vector3, epi: THREE.Vector3, prox: THREE.Vector3, dist: THREE.Vector3, proxName: string, distName: string, normalROM: string, normMax: number, extra: THREE.Vector3 | undefined, extraName = '';
    let proxDir: THREE.Vector3;
    if (E) {
      const s = poseElbow(ang);
      E.marks.update(s, { muscle: 'biceps', show: true, noBand: true });
      axisJ = V();
      axisDir = E.rig.flexAx.clone();
      epi = E.latEpi.clone();
      proxDir = E.humUp.clone();
      prox = epi.clone().addScaledVector(proxDir, 0.13);
      dist = E.sty.clone().applyMatrix4(s.mF);
      proxName = 'Stationary arm: along the humerus toward the acromion (off the model)';
      distName = 'Radial styloid (moving arm aims here)';
      normalROM = '0–150° (AAOS)';
      normMax = 150;
    } else {
      const k = K!;
      const mT = k.rot(k.axP, k.ax, ang * D2R), mP = k.rot(k.axP, k.ax, 0.65 * ang * D2R);
      k.femG.matrix.identity();
      k.tibG.matrix.copy(mT);
      k.patG.matrix.copy(mP);
      for (const g of [k.femG, k.tibG, k.patG]) g.matrixWorldNeedsUpdate = true;
      axisJ = k.axP.clone();
      axisDir = k.ax.clone();
      epi = k.latEpi.clone();
      prox = k.troch.clone();
      proxDir = prox.clone().sub(epi).normalize();
      dist = k.malleolus.clone().applyMatrix4(mT);
      extra = k.fibHead.clone().applyMatrix4(mT);
      extraName = 'Head of the fibula (a guide for the moving arm)';
      proxName = 'Greater trochanter (stationary arm aims here)';
      distName = 'Lateral malleolus (moving arm aims here)';
      normalROM = '0–135° (AAOS)';
      normMax = 135;
      nm.a.set(epi.clone().add(V(0, 0.12, 0)), 'Femur', true);
      nm.b.set(dist.clone().lerp(epi, 0.45), 'Tibia and fibula', true);
    }
    // the goniometer's axis: on the epicondyle, moved along the stationary arm by `off`
    const gAx = epi.clone().addScaledVector(proxDir, off);
    const n = axisDir.clone().normalize();
    const inPlane = (v: THREE.Vector3) => v.clone().addScaledVector(n, -v.dot(n));
    const dS = inPlane(prox.clone().sub(gAx)).normalize();
    const dM = inPlane(dist.clone().sub(gAx)).normalize();
    const reading = 180 - dS.angleTo(dM) / D2R;
    const lenS = 0.16, lenM = 0.16;
    gDisc.visible = true;
    gDisc.position.copy(gAx);
    gDisc.quaternion.setFromUnitVectors(V(0, 1, 0), n);
    placeBar(gArmS, gAx, gAx.clone().addScaledVector(dS, lenS), n);
    placeBar(gArmM, gAx, gAx.clone().addScaledVector(dM, lenM), n);
    pAxis.set(gAx, 'Goniometer axis on the lateral epicondyle', true);
    pProx.set(prox, proxName, true);
    pDist.set(dist, distName, true);
    if (extra) pExtra.set(extra, extraName, true);
    if (Math.abs(off) > 0.002) offLine.set(axisJ.clone().addScaledVector(n, axisJ.clone().sub(epi).dot(n) * -1), gAx, `Off the joint axis by ${Math.abs(off * 100).toFixed(1)} cm`, show);
    gArc.set(gAx, dS.clone().multiplyScalar(-1), dM, 0.03, show ? `Goniometer reads ${Math.round(reading)}°` : 'Goniometer reading', true);
    tags.b.set(gAx.clone().addScaledVector(dS, lenS), 'Goniometer: stationary arm (dark) and moving arm (light)', true);
    r.push({ label: 'Joint', value: joint === 'knee' ? 'Knee flexion, lying on the back or on the side' : 'Elbow flexion, lying on the back, forearm supinated' });
    r.push({ label: 'True joint angle (the model)', value: `${Math.round(ang)}°` });
    r.push({ label: 'Goniometer reading', value: show ? `${Math.round(reading)}° (${reading - ang >= 0 ? '+' : '−'}${Math.abs(reading - ang).toFixed(1)}° from the true angle)` : 'Reveal to see', tone: show ? (Math.abs(reading - ang) > 5 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Axis placement', value: Math.abs(off) < 0.002 ? 'On the lateral epicondyle' : `${Math.abs(off * 100).toFixed(1)} cm ${off > 0 ? 'toward the shoulder or hip' : 'toward the hand or foot'}` });
    r.push({ label: 'Normal range', value: normalROM, bar: { share: Math.min(1, ang / normMax), color: '#1d4ed8' } });
    r.push({ label: 'Landmarks found on these bones', value: joint === 'knee' ? 'Greater trochanter, lateral femoral epicondyle, head of the fibula and lateral malleolus' : `Lateral epicondyle (${E?.found ? 'found on the humerus' : 'estimated'}), radial styloid; the acromion is off the model` });
    const pts: [number, number][] = [];
    for (let o = -3; o <= 3; o += 0.25) {
      const g2 = epi.clone().addScaledVector(proxDir, o / 100);
      const a = inPlane(prox.clone().sub(g2)).normalize(), b = inPlane(dist.clone().sub(g2)).normalize();
      pts.push([o, 180 - a.angleTo(b) / D2R - ang]);
    }
    r.push({ label: 'Error against axis placement', value: `${Math.abs(off * 100).toFixed(1)} cm`, curve: {
      title: 'Goniometer error at this angle against how far the axis is moved along the stationary arm', x: 'Axis moved (cm; + toward the shoulder or hip)', y: 'Error (°)', xMin: -3, xMax: 3, yMin: Math.min(-6, ...pts.map((p) => p[1])) - 1, yMax: Math.max(6, ...pts.map((p) => p[1])) + 1,
      series: [{ label: 'Error', color: '#dc2626', points: pts }], at: [off * 100, reading - ang], marks: [{ x: 0, label: 'On the epicondyle' }] } });
    if (E) r.push({ label: 'Note on this model', value: `The bones' starting pose is ${Math.round(E.rest0)}° bent (humeral shaft to the elbow-wrist line); angles here are true angles` });
    r.push({ label: 'Reliability', value: 'The same tester usually agrees within about 5° on repeat measures; different testers differ more, so the same person should measure each time (Gajdosik and Bohannon 1987)' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'mmt') mmt(r, show);
    else if (mode === 'prr') prr(r, show);
    else gonio(r, show);
    out = r;
  }
  update();
  void G;

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t > 0 ? (t % 5) / 5 : undefined;
      update();
    },
    readouts: () => out,
  };
}
