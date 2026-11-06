// Neurological movement problems on the atlas skeleton (stage 62; Z-Anatomy bones posed through the kineBody.ts rig,
// the arm placed by kineRigTools). The right side is the affected side.
//   mode 'synergy'  the flexor and extensor synergies of the arm and leg after a stroke (Brunnstrom): asked for one
//                   movement, the person can only make the whole pattern. "How tied" blends the normal movement with
//                   the synergy; effort plays it out.
//   mode 'ataxia'   the finger-nose-finger test: the right fingertip goes between the nose and the examiner's finger.
//                   In cerebellar ataxia the path overshoots (dysmetria), wavers more near the target (intention tremor)
//                   and breaks into parts (decomposition). The path is drawn and measured on the model.
//   mode 'chorea'   brief, irregular movements that flow from one part of the body to another (many slow waves of
//                   unrelated rates added together), against a regular tremor for comparison.
//   mode 'tremor'   rest tremor (Parkinson's disease, 4–6 per second, arm relaxed), postural tremor (essential tremor,
//                   6–12 per second, arms held out) and intention tremor (cerebellar, 3–5 per second, growing near a
//                   target); the wrist flexes and extends.
// Amplitudes and the synergy angles are teaching values. Sources: Brunnstrom 1970; Twitchell 1951; Bastian 2006;
// Holmes 1939; Deuschl et al. 1998; Bhatia et al. 2018; Walker 2011; Kandel et al. 2021.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, spread, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';
import { rigTools } from './kineRigTools';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// synergy poses (teaching values after Brunnstrom 1970), and the normal movement the person is asked for
type ArmPose = { flex: number; abd: number; elbow: number; rot: number; hadd: number; wrist: number };
type LegPose = { flex: number; abd: number; rot: number; knee: number; dorsi: number; inv: number; toes: number };
const ARM: Record<string, { syn: ArmPose; task: ArmPose; taskName: string; parts: [string, string][] }> = {
  flexor: {
    syn: { flex: 25, abd: 80, elbow: 125, rot: 40, hadd: -20, wrist: 45 },
    task: { flex: 55, abd: 15, elbow: 135, rot: 0, hadd: 0, wrist: 0 },
    taskName: 'Bring the hand to the mouth',
    parts: [['Shoulder blade', 'pulled back and up (retraction and elevation; not modelled: the shoulder blades are fixed)'], ['Shoulder', 'abducts and turns out (lateral rotation)'], ['Elbow', 'bends strongly'], ['Forearm', 'turns palm-up (supination; not modelled)'], ['Wrist and fingers', 'bend (flex)']],
  },
  extensor: {
    syn: { flex: 20, abd: 5, elbow: 5, rot: -45, hadd: 55, wrist: 30 },
    task: { flex: 70, abd: 5, elbow: 5, rot: 0, hadd: 0, wrist: -10 },
    taskName: 'Reach straight forward',
    parts: [['Shoulder blade', 'pushed forward (protraction; not modelled)'], ['Shoulder', 'pulls across the body (adduction) and turns in (medial rotation)'], ['Elbow', 'straightens'], ['Forearm', 'turns palm-down (pronation; not modelled)'], ['Wrist and fingers', 'often stay bent']],
  },
};
const LEG: Record<string, { syn: LegPose; task: LegPose; taskName: string; parts: [string, string][] }> = {
  flexor: {
    syn: { flex: 50, abd: 18, rot: 25, knee: 85, dorsi: 18, inv: 18, toes: 25 },
    task: { flex: 35, abd: 0, rot: 0, knee: 25, dorsi: 5, inv: 0, toes: 0 },
    taskName: 'Lift the leg forward to step, the knee fairly straight',
    parts: [['Hip', 'bends, abducts and turns out'], ['Knee', 'bends strongly'], ['Ankle', 'lifts (dorsiflexion) and turns in (inversion)'], ['Toes', 'lift']],
  },
  extensor: {
    syn: { flex: -8, abd: -10, rot: -15, knee: 0, dorsi: -30, inv: 18, toes: -15 },
    task: { flex: 20, abd: 0, rot: 0, knee: 0, dorsi: 10, inv: 0, toes: 10 },
    taskName: 'Reach the heel forward with the knee straight and the foot lifted (as at heel strike)',
    parts: [['Hip', 'straightens, pulls in (adduction) and turns in'], ['Knee', 'straightens (and may lock back)'], ['Ankle', 'points down (plantarflexion) and turns in (inversion)'], ['Toes', 'curl down']],
  },
};
const BRUNN = (tied: number) => tied > 85 ? 'Stage 3 (Brunnstrom): movement only in synergy; spasticity at its height' : tied > 55 ? 'Stage 4: a few movements out of synergy' : tied > 25 ? 'Stage 5: most movements free of synergy' : 'Stage 6: isolated joint movements, close to normal';

// chorea: slow waves of unrelated rates (Hz) for each joint, added together
const CH = [0.31, 0.53, 0.71, 0.97, 1.23, 0.43, 0.83, 1.11, 0.61, 0.37, 1.37, 0.89, 0.29, 0.77, 1.03, 0.57];
const TREMOR: Record<string, { name: string; hz: number; when: string; cause: string; amp: number }> = {
  rest: { name: 'Rest tremor', hz: 5, when: 'At rest, the arm relaxed by the side; it lessens when the arm moves', cause: 'Parkinson\'s disease (basal ganglia)', amp: 12 },
  postural: { name: 'Postural tremor', hz: 8, when: 'Holding a position: the arms held out in front', cause: 'Essential tremor (often runs in families); also anxiety, caffeine, thyroid excess, some drugs', amp: 7 },
  intention: { name: 'Intention (kinetic) tremor', hz: 4, when: 'During a movement toward a target, growing as the hand gets near', cause: 'Cerebellum or its connections (e.g. multiple sclerosis, stroke)', amp: 14 },
};

export async function buildNeuro(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'synergy');
  const root = new THREE.Group();
  const holder = new THREE.Group();
  root.add(holder);
  holder.add(rig.root);
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));
  const T = rigTools(rig, wp);
  const F0 = rig.floorY;
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => holder.add(...o);
  const RA = rig.arms[0], RL = rig.legs[0];

  const STEP = 0.1;
  const stepBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, STEP, 0.4), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }));
  stepBox.visible = false;
  holder.add(stepBox);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  add(floor);
  // the nose and the examiner's finger (finger-nose-finger)
  applyDofs(rig, newDofs());
  T.placePelvis(V(0, F0 + T.hipH - 0.005, 0));
  const earR = holder.localToWorld(rig.marks.ear.clone().add(rig.root.position));
  const noseLocal = rig.skull.worldToLocal(V(0, earR.y - 0.03, earR.z + 0.115));
  const S0 = wp(RA.arm);
  const target = V(S0.x + 0.05, S0.y - 0.02, S0.z + 0.6);
  const fingerMesh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
  fingerMesh.visible = false;
  add(fingerMesh);
  const traceGeo = new THREE.BufferGeometry();
  traceGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 3), 3));
  const trace = new THREE.Line(traceGeo, new THREE.LineBasicMaterial({ color: 0xf97316, depthTest: false, transparent: true }));
  trace.frustumCulled = false;
  trace.renderOrder = 11;
  trace.visible = false;
  add(trace);
  const ghostGeo = new THREE.BufferGeometry();
  ghostGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 3), 3));
  const ghost = new THREE.Line(ghostGeo, new THREE.LineBasicMaterial({ color: 0x22c55e, depthTest: false, transparent: true, opacity: 0.8 }));
  ghost.frustumCulled = false;
  ghost.renderOrder = 11;
  ghost.visible = false;
  add(ghost);

  const names = Array.from({ length: 9 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const tags = { a: tag('#b45309'), b: tag('#334155') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const pts = { tip: pointMark('#f97316', 0.008), tgt: pointMark('#f59e0b', 0.006), nose: pointMark('#0891b2', 0.006) };
  for (const p of Object.values(pts)) { add(p.object, p.label); labels.push(p.label); }
  const meas = [measureLine('#dc2626'), measureLine('#7c3aed')];
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }

  let values: PlayValues = { mode, limb: 'arm', pattern: 'flexor', tied: 100, effort: 100, sev: 60, ataxia: true, kind: 'rest', amp: 60, slow: true, phase: 0, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  let tClock = 0; // seconds, for the involuntary movements when paused
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const PT = (o: THREE.Object3D, x: number, y: number, z: number) => holder.worldToLocal(o.localToWorld(V(x, y, z)));
  const fingertip = () => { const w = wp(RA.hand); return w.clone().add(w.clone().sub(wp(RA.fore)).normalize().multiplyScalar(0.17)); };
  const nose = () => holder.worldToLocal(rig.skull.localToWorld(noseLocal.clone()));

  function stand(d: Dofs, lift = 0) {
    applyDofs(rig, d);
    T.placePelvis(V(0, F0 + T.hipH - 0.005 + lift, 0));
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
  }
  function hideAll() {
    for (const t of names) t.set(V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const p of Object.values(pts)) p.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    fingerMesh.visible = trace.visible = ghost.visible = false;
    stepBox.visible = false;
    holder.rotation.set(0, 0, 0);
  }
  const putLine = (g: THREE.BufferGeometry, p: THREE.Vector3[]) => {
    const a = g.getAttribute('position') as THREE.BufferAttribute;
    const n = Math.min(p.length, 400);
    for (let i = 0; i < n; i++) a.setXYZ(i, p[i].x, p[i].y, p[i].z);
    a.needsUpdate = true;
    g.setDrawRange(0, n);
  };

  // ======================= synergies =======================
  function synergyView(r: Readout[], show: boolean, u: number | undefined) {
    const limb = values.limb === 'leg' ? 'leg' : 'arm';
    const pat = values.pattern === 'extensor' ? 'extensor' : 'flexor';
    const tied = clamp(num('tied', 100), 0, 100) / 100;
    const eff = u !== undefined ? sm(0, 0.45, u) * (1 - sm(0.6, 1, u)) : clamp(num('effort', 100), 0, 100) / 100;
    const d = newDofs();
    let invNow = 0;
    if (limb === 'arm') {
      const A = ARM[pat];
      const p = {} as ArmPose;
      for (const k of Object.keys(A.task) as (keyof ArmPose)[]) p[k] = eff * lerp(A.task[k], A.syn[k], tied);
      d.arms[0] = { flex: p.flex, abd: p.abd + 4, elbow: p.elbow + 8, rot: p.rot, hadd: p.hadd, wrist: p.wrist };
      d.arms[1] = { flex: 0, abd: 4, elbow: 10 };
      stand(d);
      names[0].set(PT(RA.arm, 0, 0.02, 0), `Shoulder: ${A.parts[1][1]}`, true);
      names[1].set(wp(RA.fore), `Elbow: ${A.parts[2][1]}`, true);
      names[2].set(PT(RA.hand, 0, -0.05, 0), `Wrist and fingers: ${A.parts[4][1]}`, true);
      names[3].set(PT(rig.level.T3, -0.12, 0, -0.08), `Shoulder blade: ${A.parts[0][1]}`, true);
      names[4].set(PT(RA.fore, 0, -0.12, 0), `Forearm: ${A.parts[3][1]}`, true);
      tags.a.set(PT(rig.skull, 0, 0.12, 0.1), `Asked: "${A.taskName}"`, true);
      r.push({ label: 'Asked for', value: A.taskName });
      r.push({ label: show ? 'What happens' : 'What happens', value: show ? (tied > 0.6 ? `The whole ${pat} synergy comes with it` : tied > 0.25 ? 'Partly the asked movement, partly the synergy' : 'The asked movement, with each joint moving on its own') : 'Reveal to see' });
      r.push({ label: `Arm ${pat} synergy (Brunnstrom)`, value: A.parts.map(([a, b]) => `${a}: ${b}`).join('; ') });
      r.push({ label: 'Right shoulder, elbow and wrist now', value: show ? `Shoulder flexion ${Math.round(p.flex)}°, abduction ${Math.round(p.abd)}°, rotation ${p.rot >= 0 ? 'lateral' : 'medial'} ${Math.abs(Math.round(p.rot))}°; elbow ${Math.round(p.elbow)}°; wrist ${p.wrist >= 0 ? 'flexion' : 'extension'} ${Math.abs(Math.round(p.wrist))}°` : 'Reveal to see' });
    } else {
      const Lg = LEG[pat];
      const p = {} as LegPose;
      for (const k of Object.keys(Lg.task) as (keyof LegPose)[]) p[k] = eff * lerp(Lg.task[k], Lg.syn[k], tied);
      d.legs[0] = { flex: p.flex, abd: p.abd, rot: p.rot, knee: p.knee, dorsi: p.dorsi, toes: p.toes };
      d.arms[0] = { flex: 5, abd: 25, elbow: 20 };
      d.arms[1] = { flex: 5, abd: 25, elbow: 20 };
      d.obl = 0;
      // standing on a low step on the left leg, so the right leg hangs free
      stand(d, STEP);
      stepBox.visible = true;
      stepBox.position.copy(wp(rig.legs[1].foot)).setY(F0 + STEP / 2 - 0.004).add(V(0, 0, 0.04));
      holder.rotation.y = 0.8; // seen from the right side
      invNow = p.inv;
      RL.foot.rotation.z += -RL.side * invNow * D2R; // inversion: the sole turns in
      rig.root.updateMatrixWorld(true);
      names[0].set(wp(RL.thigh).add(V(-0.06, 0, 0.04)), `Hip: ${Lg.parts[0][1]}`, true);
      names[1].set(wp(RL.shank), `Knee: ${Lg.parts[1][1]}`, true);
      names[2].set(wp(RL.foot), `Ankle: ${Lg.parts[2][1]}`, true);
      names[3].set(wp(RL.tip), `Toes: ${Lg.parts[3][1]}`, true);
      tags.a.set(PT(rig.skull, 0, 0.12, 0.1), `Asked: "${Lg.taskName}"`, true);
      names[4].set(wp(rig.legs[1].shank), 'Left leg: standing', true);
      r.push({ label: 'Asked for', value: Lg.taskName });
      r.push({ label: 'What happens', value: show ? (tied > 0.6 ? `The whole ${pat} synergy comes with it` : tied > 0.25 ? 'Partly the asked movement, partly the synergy' : 'The asked movement, with each joint moving on its own') : 'Reveal to see' });
      r.push({ label: `Leg ${pat} synergy (Brunnstrom)`, value: Lg.parts.map(([a, b]) => `${a}: ${b}`).join('; ') });
      r.push({ label: 'Right hip, knee and ankle now', value: show ? `Hip ${p.flex >= 0 ? 'flexion' : 'extension'} ${Math.abs(Math.round(p.flex))}°, ${p.abd >= 0 ? 'abduction' : 'adduction'} ${Math.abs(Math.round(p.abd))}°; knee ${Math.round(p.knee)}°; ankle ${p.dorsi >= 0 ? 'dorsiflexion' : 'plantarflexion'} ${Math.abs(Math.round(p.dorsi))}°, inversion ${Math.round(p.inv)}°` : 'Reveal to see' });
    }
    names[5].set(PT(rig.skull, 0.0, 0.05, -0.04), 'Brain: a stroke in the motor areas or their pathways (not drawn)', true);
    r.push({ label: 'Recovery stage', value: BRUNN(tied * 100) });
    r.push({ label: 'Most common after a stroke', value: 'Arm: the flexor synergy is usually stronger. Leg: the extensor synergy is usually stronger (it lets the leg take weight but makes it long and stiff in walking)' });
    r.push({ label: 'As drawn', value: 'The synergy angles are teaching values; the shoulder blades and forearm rotation are not modelled' });
  }

  // ======================= finger-nose-finger =======================
  const ataxCache = new Map<string, { dofs: Dofs[]; path: THREE.Vector3[]; ideal: THREE.Vector3[]; over: number; trem: number; ratio: number }>();
  const NS = 160;
  /** the wanted fingertip position at cycle fraction x (nose → finger → nose) for severity s (0..1) */
  function wanted(x: number, s: number, n0: THREE.Vector3) {
    const out0 = x < 0.5;
    const u = out0 ? x / 0.5 : (x - 0.5) / 0.5;
    const from = out0 ? n0 : target, to = out0 ? target : n0;
    const dir = to.clone().sub(from);
    const len = dir.length();
    dir.normalize();
    const side = dir.clone().cross(V(0, 1, 0)).normalize();
    const up = side.clone().cross(dir).normalize();
    // minimum-jerk progress; ataxia adds an overshoot past the target and corrections back
    const mj = (t: number) => 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;
    let prog = mj(clamp(u / 0.8, 0, 1));
    const overshoot = s * 0.09;
    if (s > 0) prog += (overshoot / len) * Math.sin(Math.PI * clamp((u - 0.55) / 0.35, 0, 1)) * Math.exp(-2 * clamp((u - 0.75) / 0.25, 0, 1));
    const p = from.clone().addScaledVector(dir, prog * len);
    if (s > 0) {
      // decomposition: the movement bows out as the shoulder moves first, then the elbow
      p.addScaledVector(up, s * 0.05 * Math.sin(Math.PI * clamp(u / 0.8, 0, 1)) * (out0 ? 1 : -1));
      // intention tremor: grows as the fingertip nears the end of the movement (about 4 per second)
      const near = sm(0.35, 0.95, u);
      const w = Math.sin(2 * Math.PI * 9 * u);
      p.addScaledVector(side, s * 0.035 * near * w).addScaledVector(up, s * 0.02 * near * Math.cos(2 * Math.PI * 9 * u + 0.6));
    }
    return p;
  }
  function ataxiaPrep(s: number) {
    const key = s.toFixed(2);
    const hit = ataxCache.get(key);
    if (hit) return hit;
    const dofs: Dofs[] = [], path: THREE.Vector3[] = [], ideal: THREE.Vector3[] = [];
    const d = newDofs();
    d.arms[1] = { flex: 0, abd: 4, elbow: 10 };
    stand(d);
    const n0 = nose().add(V(-0.01, 0, 0.02));
    for (let i = 0; i <= NS; i++) {
      const x = i / NS;
      const want = wanted(x, s, n0);
      ideal.push(wanted(x, 0, n0));
      // aim the wrist so the fingertip (17 cm beyond it along the hand) lands on the wanted point
      T.reach(d, 0, want, i ? d.arms[0].rot ?? -20 : -20, 0.17, true);
      dofs.push(JSON.parse(JSON.stringify(d)));
      path.push(fingertip());
    }
    // measures: overshoot past the target, sideways wobble near the target, path length against the straight line
    const dir = target.clone().sub(n0).normalize();
    let over = 0, trem = 0, plen = 0, ilen = 0;
    for (let i = 0; i <= NS / 2; i++) over = Math.max(over, path[i].clone().sub(target).dot(dir));
    for (let i = Math.round(NS * 0.3); i <= NS / 2; i++) { const q = path[i].clone().sub(target); trem = Math.max(trem, q.clone().addScaledVector(dir, -q.dot(dir)).length()); }
    for (let i = 1; i <= NS; i++) { plen += path[i].distanceTo(path[i - 1]); ilen += ideal[i].distanceTo(ideal[i - 1]); }
    const res = { dofs, path, ideal, over, trem, ratio: plen / Math.max(ilen, 1e-6) };
    ataxCache.set(key, res);
    return res;
  }
  function ataxiaView(r: Readout[], show: boolean, x: number) {
    const s = values.ataxia === false ? 0 : Math.sqrt(clamp(num('sev', 60), 0, 100) / 100); // stage 63b: mild settings still show clearly
    const A = ataxiaPrep(s);
    const i = Math.round(fract(x) * NS);
    applyDofs(rig, A.dofs[i]);
    rig.root.updateMatrixWorld(true);
    fingerMesh.visible = true;
    fingerMesh.position.copy(target);
    pts.tgt.set(target, "Examiner's finger (the target)", true);
    pts.nose.set(nose(), 'Nose', true);
    pts.tip.set(fingertip(), 'Right index fingertip', true);
    trace.visible = true;
    putLine(traceGeo, A.path.slice(0, i + 1));
    ghost.visible = s > 0;
    putLine(ghostGeo, A.ideal);
    if (s > 0) names[0].set(A.ideal[Math.round(NS * 0.25)], 'Green: a smooth, straight path (normal)', true);
    names[1].set(A.path[Math.max(0, Math.round(NS * 0.42))], 'Orange: the path of this fingertip', true);
    names[2].set(PT(rig.skull, 0.0, -0.02, -0.09), 'Cerebellum (inside the back of the skull; not drawn)', true);
    if (show && s > 0 && i >= NS * 0.3 && i <= NS * 0.55) tags.a.set(target.clone().add(V(0, 0.1, 0)), 'Overshoot and wobble near the target', true);
    r.push({ label: 'Test', value: 'Finger-nose-finger: touch the nose, then the examiner\'s finger, and back' });
    r.push({ label: 'Coordination', value: s > 0 ? `Cerebellar ataxia (severity ${Math.round(clamp(num('sev', 60), 0, 100))}%)` : 'Normal' });
    r.push({ label: 'Overshoot past the target (dysmetria)', value: show ? `${(A.over * 100).toFixed(1)} cm` : 'Reveal to see', tone: show && A.over > 0.02 ? 'warn' : undefined });
    r.push({ label: 'Sideways wobble near the target (intention tremor)', value: show ? `${(A.trem * 100).toFixed(1)} cm` : 'Reveal to see', tone: show && A.trem > 0.015 ? 'warn' : undefined });
    r.push({ label: 'Path length against a smooth path', value: show ? `${A.ratio.toFixed(2)} times` : 'Reveal to see' });
    r.push({ label: 'Distance from the target through the test', value: `${Math.round(fract(x) * 100)}%`, curve: { title: 'Fingertip distance from the examiner\'s finger (measured on the model)', x: 'Time through the test (%)', y: 'Distance (cm)', xMin: 0, xMax: 100, yMin: 0, yMax: 70,
      series: [{ label: 'This fingertip', color: '#f97316', points: A.path.map((p, k) => [(100 * k) / NS, p.distanceTo(target) * 100] as [number, number]) }, ...(s > 0 ? [{ label: 'Smooth (normal)', color: '#22c55e', points: A.ideal.map((p, k) => [(100 * k) / NS, p.distanceTo(target) * 100] as [number, number]) }] : [])], at: [fract(x) * 100, A.path[i].distanceTo(target) * 100] } });
    r.push({ label: 'Signs of a cerebellar problem', value: 'Dysmetria (missing the target, often overshooting), intention tremor (worse near the target), decomposition (the movement breaks into parts); the same side as the cerebellar lesion' });
    r.push({ label: 'As drawn', value: 'The size of the overshoot and wobble are teaching values; the path is measured on the posed arm' });
  }

  // ======================= chorea =======================
  function choreaDofs(t: number, s: number) {
    const d = newDofs();
    const w = (k: number, a: number) => {
      // each joint: two slow waves of unrelated rates, gated by a third so the movement wanders from part to part
      const f1 = CH[k % CH.length], f2 = CH[(k * 7 + 3) % CH.length] * 1.7, g = CH[(k * 5 + 1) % CH.length] * 0.45;
      const gate = Math.max(0, Math.sin(2 * Math.PI * g * t + k * 1.3)) ** 2;
      return s * a * gate * (0.6 * Math.sin(2 * Math.PI * f1 * t + k) + 0.4 * Math.sin(2 * Math.PI * f2 * t + 2 * k));
    };
    d.arms[0] = { flex: 10 + w(0, 35), abd: 8 + Math.abs(w(1, 25)), elbow: 20 + Math.abs(w(2, 60)), rot: w(3, 30), wrist: w(4, 40) };
    d.arms[1] = { flex: 8 + w(5, 30), abd: 8 + Math.abs(w(6, 20)), elbow: 20 + Math.abs(w(7, 50)), rot: w(8, 25), wrist: w(9, 35) };
    spread(d.twist, 'L5', 'T1', w(10, 18));
    spread(d.lat, 'L5', 'L1', w(11, 8));
    spread(d.curve, 'C7', 'C2', w(12, 15));
    d.legs[0] = { flex: Math.abs(w(13, 12)), abd: 0, rot: w(14, 10), knee: Math.abs(w(13, 18)), dorsi: w(15, 10), toes: 0 };
    d.headLevel = true;
    return d;
  }
  function choreaView(r: Readout[], show: boolean, t: number) {
    const s = clamp(num('sev', 60), 0, 100) / 100;
    const d = choreaDofs(t, s);
    stand(d);
    rig.skull.rotation.y += (s * 20 * Math.sin(2 * Math.PI * 0.41 * t) * Math.max(0, Math.sin(2 * Math.PI * 0.19 * t + 1))) * D2R;
    rig.root.updateMatrixWorld(true);
    // which parts are moving most now
    const dt = 0.05;
    const d2 = choreaDofs(t + dt, s);
    const sp: [string, number, THREE.Vector3][] = [
      ['Right arm', Math.abs(d2.arms[0].flex - d.arms[0].flex) + Math.abs(d2.arms[0].elbow - d.arms[0].elbow) + Math.abs((d2.arms[0].wrist ?? 0) - (d.arms[0].wrist ?? 0)), wp(RA.fore)],
      ['Left arm', Math.abs(d2.arms[1].flex - d.arms[1].flex) + Math.abs(d2.arms[1].elbow - d.arms[1].elbow) + Math.abs((d2.arms[1].wrist ?? 0) - (d.arms[1].wrist ?? 0)), wp(rig.arms[1].fore)],
      ['Trunk', Math.abs((d2.twist.L5 ?? 0) - (d.twist.L5 ?? 0)) * 17, wp(rig.level.T8)],
      ['Right leg', Math.abs(d2.legs[0].knee - d.legs[0].knee) + Math.abs(d2.legs[0].rot - d.legs[0].rot), wp(RL.shank)],
    ];
    sp.sort((a, b) => b[1] - a[1]);
    if (s > 0 && sp[0][1] > 0.4) names[0].set(sp[0][2], `${sp[0][0]}: moving now`, true);
    if (s > 0 && sp[1][1] > 0.4) names[1].set(sp[1][2], `${sp[1][0]}: moving now`, true);
    names[2].set(PT(rig.skull, 0.0, 0.03, -0.02), 'Basal ganglia, deep in the brain (not drawn)', true);
    names[3].set(wp(RA.fore), 'Right elbow', true);
    // the right wrist's movement over 6 s, against a regular tremor for comparison
    const c: [number, number][] = [], tr: [number, number][] = [];
    for (let k = 0; k <= 120; k++) { const x = (k / 120) * 6; c.push([x, choreaDofs(t - 6 + x, s).arms[0].elbow - 20]); tr.push([x, 25 + 8 * Math.sin(2 * Math.PI * 5 * x)]); }
    r.push({ label: 'Movement', value: s > 0 ? `Chorea (severity ${Math.round(s * 100)}%)` : 'Still' });
    r.push({ label: 'Moving most now', value: show ? `${sp[0][0]}, then ${sp[1][0].toLowerCase()}` : 'Reveal to see' });
    r.push({ label: 'What it is like', value: 'Brief, irregular, flowing movements that pass from one part of the body to another without a pattern; the person may blend them into purposeful-looking movements and cannot hold a position still (motor impersistence)' });
    r.push({ label: 'Right elbow over the last 6 seconds', value: `${Math.round(t % 60)} s`, curve: { title: 'Chorea is irregular; a tremor is a regular wave (right elbow movement, degrees; the tremor is drawn above it for comparison)', x: 'Time (s)', y: 'Movement (°)', xMin: 0, xMax: 6, yMin: -5, yMax: 45, series: [{ label: 'Chorea', color: '#dc2626', points: c }, { label: 'A tremor (5 per second)', color: '#2563eb', points: tr }] } });
    r.push({ label: 'Causes', value: 'Basal ganglia disorders: Huntington\'s disease, Sydenham\'s chorea after streptococcal infection, too much levodopa in Parkinson\'s disease (dyskinesia), some other drugs, pregnancy, stroke' });
    r.push({ label: 'As drawn', value: 'Slow waves of unrelated rates added together; the face, fingers and tongue are not modelled' });
  }

  // ======================= tremor =======================
  function tremorView(r: Readout[], show: boolean, t: number, x: number) {
    const kind = TREMOR[String(values.kind)] ? String(values.kind) : 'rest';
    const K = TREMOR[kind];
    const a = (clamp(num('amp', 60), 0, 100) / 100) * K.amp;
    const tt = values.slow === false ? t : t / 4; // slowed down four times by default
    const d = newDofs();
    let wave = 0;
    if (kind === 'rest') {
      // the tremor fades while the arm moves (a reach in the middle of the cycle), and comes back at rest
      const move = sm(0.35, 0.45, x) * (1 - sm(0.6, 0.7, x));
      wave = a * (1 - 0.85 * move) * Math.sin(2 * Math.PI * K.hz * tt);
      d.arms[0] = { flex: 70 * move, abd: 6, elbow: 25 + 10 * (1 - move), rot: 10, wrist: wave };
      d.arms[1] = { flex: 0, abd: 4, elbow: 15 };
      stand(d);
      tags.a.set(PT(RA.hand, 0, -0.06, 0.12), move > 0.5 ? 'Reaching: the tremor lessens' : 'Resting: the tremor shows', true);
    } else if (kind === 'postural') {
      wave = a * Math.sin(2 * Math.PI * K.hz * tt);
      d.arms[0] = { flex: 90, abd: 0, elbow: 5, rot: 0, wrist: wave };
      d.arms[1] = { flex: 90, abd: 0, elbow: 5, rot: 0, wrist: a * Math.sin(2 * Math.PI * K.hz * tt + 0.8) };
      stand(d);
      tags.a.set(PT(RA.hand, 0, -0.08, 0.1), 'Arms held out in front', true);
    } else {
      // reaching from the side to the examiner's finger: the wobble grows near the target
      const u = sm(0.1, 0.55, x) * (1 - sm(0.7, 0.95, x));
      const near = sm(0.4, 1, u);
      wave = a * (0.15 + 0.85 * near) * Math.sin(2 * Math.PI * K.hz * tt);
      d.arms[1] = { flex: 0, abd: 4, elbow: 10 };
      stand(d);
      const start = wp(RA.hand);
      const goal = target.clone().add(V(0, 0, -0.17));
      T.reach(d, 0, start.clone().lerp(goal, u).add(V(0.0, 0, 0)), 0);
      d.arms[0].wrist = wave;
      d.arms[0].abd += 0.4 * wave * near;
      applyDofs(rig, d);
      rig.root.updateMatrixWorld(true);
      fingerMesh.visible = true;
      fingerMesh.position.copy(target);
      pts.tgt.set(target, "Examiner's finger (the target)", true);
      tags.a.set(target.clone().add(V(0, 0.1, 0)), near > 0.5 ? 'Near the target: the tremor grows' : 'Starting the reach', true);
    }
    names[0].set(PT(RA.hand, 0, -0.04, 0), `Right wrist: bends and straightens ${K.hz} times a second`, true);
    names[1].set(PT(rig.skull, 0.0, 0.03, -0.02), kind === 'intention' ? 'Cerebellum (inside the back of the skull; not drawn)' : kind === 'rest' ? 'Basal ganglia, deep in the brain (not drawn)' : 'Brain circuits through the cerebellum and thalamus (not drawn)', true);
    names[3].set(wp(RA.fore), 'Right elbow', true);
    if (kind === 'rest') names[2].set(PT(RA.hand, 0, -0.1, 0.02), 'Fingers ("pill-rolling"; not modelled separately)', true);
    const cv: [number, number][] = [];
    for (let k = 0; k <= 200; k++) { const s2 = (k / 200) * 2; cv.push([s2, (kind === 'intention' ? 0.15 + 0.85 * sm(0.2, 1, s2 / 2) : 1) * a * Math.sin(2 * Math.PI * K.hz * s2)]); }
    r.push({ label: 'Tremor', value: `${K.name}: about ${K.hz} times a second` });
    r.push({ label: 'When it shows', value: K.when });
    r.push({ label: 'Wrist angle now', value: show ? `${wave >= 0 ? 'flexion' : 'extension'} ${Math.abs(wave).toFixed(0)}°` : 'Reveal to see' });
    r.push({ label: 'The wrist over 2 seconds (real time)', value: `${K.hz} per second`, curve: { title: `${K.name}: wrist movement over 2 seconds of real time`, x: 'Time (s)', y: 'Wrist (°)', xMin: 0, xMax: 2, yMin: -16, yMax: 16, series: [{ label: 'Wrist', color: '#dc2626', points: cv }] } });
    r.push({ label: 'Usual cause', value: K.cause });
    r.push({ label: 'On screen', value: values.slow === false ? 'Real speed' : 'Slowed down four times so the waves can be counted' });
    r.push({ label: 'Types by when they appear', value: 'Rest (Parkinson\'s disease), postural (essential tremor), intention (cerebellar); a tremor is a regular, rhythmic to-and-fro movement, unlike chorea' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    const x = tAnim !== undefined ? tAnim : clamp(num('phase', 0), 0, 100) / 100;
    const tc = tAnim !== undefined ? tClock : x * 8; // seconds, for the involuntary movements
    if (mode === 'ataxia') ataxiaView(r, show, x);
    else if (mode === 'chorea') choreaView(r, show, tc + 0.01);
    else if (mode === 'tremor') tremorView(r, show, tc, x);
    else synergyView(r, show, tAnim);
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
      if (t > 0) tClock = t;
      tAnim = t > 0 ? fract(t / (mode === 'ataxia' ? 6 : mode === 'synergy' ? 5 : 8)) : undefined;
      update();
    },
    readouts: () => out,
  };
}
