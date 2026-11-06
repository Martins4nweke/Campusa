// Two-joint muscles, the stretch reflex and eccentric heel drops on real bones (stage 59).
//   mode 'insuff'    active and passive insufficiency of the hamstrings and rectus femoris on the Z-Anatomy hip bone,
//                    femur, patella and tibia: the muscle's length is measured between its attachments on the posed
//                    bones (the ischial tuberosity and the anterior inferior iliac spine are found on the hip bone; the
//                    path runs behind the knee for the hamstrings and over the patella for rectus femoris). Its fibre
//                    length against its best gives the active and passive force (muscleModel.ts).
//   mode 'reflex'    the knee jerk against a voluntary kick, sitting: the time course of the stretch reflex (spindle,
//                    Ia afferent, one synapse in the cord at L3-L4, the alpha motor neuron, the quadriceps; the
//                    hamstrings inhibited) and of a voluntary reaction, with reflex grades.
//   mode 'heeldrop'  the eccentric heel drop (Alfredson et al. 1998) on the Z-Anatomy foot standing on the edge of a step:
//                    the calf force from the moments about the metatarsal heads, and the stretch of the calf and
//                    Achilles tendon measured from the calcaneal tuberosity as the heel drops below the step.
// Teaching values (said so on screen): best fibre lengths (hamstrings 12 cm, an average of the three; rectus femoris
// 7.6 cm; Ward et al. 2009), at their best length in standing (hamstrings) and with the knee bent 45° (rectus femoris); the patella turns 65% of knee flexion; reflex times and sizes.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, dot, forceArrow, kneeHinge, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';
import { activeFL, clampN, passiveFL } from './muscleModel';

const G = 9.81;
const PAT_SHARE = 0.65;
const FIB: Record<string, number> = { ham: 0.12, rf: 0.076 };
// where each muscle's fibres are taken to be at their best length (teaching values): hamstrings standing, rectus femoris
// with the hip straight and the knee bent 45°
const REF: Record<string, [number, number]> = { ham: [0, 0], rf: [0, 45] };

export async function buildMuscleLimb(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'insuff');
  const root = new THREE.Group();
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const arrows = { a: forceArrow('#dc2626', 0.0025), b: forceArrow('#334155', 0.0025), c: forceArrow('#16a34a', 0.0025) };
  for (const a of Object.values(arrows)) root.add(a.object, a.label);
  const tags = { a: tag('#dc2626'), b: tag('#7c3aed'), c: tag('#0f766e'), d: tag('#b45309') };
  // stage 58e: the bones and attachments named on the model (they move with their bones)
  const names: THREE.Object3D[] = [];
  const nameIn = (g: THREE.Object3D, at: THREE.Vector3, text: string) => {
    const t = nameTag();
    g.add(t.object);
    t.set(at, text);
    names.push(t.object);
  };
  for (const t of Object.values(tags)) root.add(t.object);
  const tube = (color: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14), mat(color, { transparent: true, opacity: 0.85 }));
    m.visible = false;
    root.add(m);
    return {
      m,
      set(a: THREE.Vector3, b: THREE.Vector3, r: number, c?: number) {
        m.visible = true;
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.scale.set(r, Math.max(1e-4, a.distanceTo(b)), r);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
        if (c !== undefined) (m.material as THREE.MeshStandardMaterial).color.setHex(c);
      },
    };
  };
  const verts = (m: THREE.Mesh | undefined) => {
    if (!m) return [] as THREE.Vector3[];
    m.updateMatrix();
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix));
    return o;
  };
  const rot = (p: THREE.Vector3, a: THREE.Vector3, ang: number) =>
    new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(a, ang)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

  let values: PlayValues = { mode, muscle: 'ham', hip: 0, knee: 0, test: 'reflex', time: 120, ankle: 10, kneePos: 'straight', mass: 70, pack: 0, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const L = (n: number, full = 1000) => (n < 0.5 ? 0 : 0.03 + 0.14 * Math.sqrt(Math.min(n, full * 4) / full));

  // ================= the lower limb (insufficiency, reflex) =================
  let limb: Awaited<ReturnType<typeof setupLimb>> | undefined;
  async function setupLimb() {
    const { parts, info } = await loadJoint(base, 'limb');
    const pelvisG = new THREE.Group(), femurG = new THREE.Group(), tibiaG = new THREE.Group(), patG = new THREE.Group();
    for (const g of [pelvisG, femurG, tibiaG, patG]) {
      g.matrixAutoUpdate = false;
      root.add(g);
    }
    const ankle = V3(info.ankle_centre), tub = V3(info.tibial_tuberosity), asis = V3(info.asis);
    const pcs = (info.posterior_condyles as number[][]).map(V3);
    const axP = pcs[0].clone().add(pcs[1]).multiplyScalar(0.5);
    let ax = pcs[1].clone().sub(pcs[0]).normalize();
    if (ankle.clone().applyMatrix4(rot(axP, ax, 0.2)).z > ankle.z) ax = ax.multiplyScalar(-1); // + flexes the knee
    let patSup = V3(info.patella_centre).add(V(0, 0.02, 0));
    let ischial = V(0, -0.07, -0.05), isFound = false;
    let aiis = asis.clone().add(V(0, -0.04, -0.01)), aiisFound = false;
    for (const [name, m] of parts) {
      if (name === 'hip-bone') {
        pelvisG.add(m);
        let low = Infinity, front = -Infinity;
        for (const p of verts(m)) {
          // the ischial tuberosity: the lowest point of the hip bone behind the hip centre
          if (p.z < -0.01 && p.y < low) { low = p.y; ischial = p.clone(); isFound = true; }
          // the anterior inferior iliac spine: the most forward point 2.5-5.5 cm above the hip centre, below the ASIS
          if (p.y > 0.025 && p.y < 0.055 && Math.abs(p.x - asis.x) < 0.035 && p.z > front) { front = p.z; aiis = p.clone(); aiisFound = true; }
        }
      } else if (name === 'tibia' || name === 'fibula') tibiaG.add(m);
      else if (name === 'patella') {
        patG.add(m);
        let hi = -Infinity;
        for (const p of verts(m)) if (p.y > hi) { hi = p.y; patSup = p.clone(); }
      } else femurG.add(m);
    }
    // the hamstrings: from the ischial tuberosity, behind the femoral condyles, to the top of the tibia and fibula
    const hamVia = axP.clone().add(V(0, 0.03, -0.03)); // on the femur, behind the knee
    const hamIns = axP.clone().add(V(0, -0.04, -0.018)); // on the tibia, below and behind the knee axis
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.5), mat(0x334155));
    const hammer = new THREE.Group();
    {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 10), mat(0x94a3b8, { metalness: 0.4 }));
      h.position.y = 0.1;
      const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 16), mat(0xdc2626));
      hd.rotation.z = Math.PI / 2;
      hammer.add(h, hd);
    }
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), mat(0x64748b, { transparent: true, opacity: 0.7 }));
    const signal = dot('#facc15', 0.007);
    const pathL = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, depthTest: false }));
    pathL.renderOrder = 11;
    pathL.frustumCulled = false;
    const pathE = pathL.clone();
    pathE.material = new THREE.LineBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.9, depthTest: false });
    root.add(seat, hammer, cord, signal, pathL, pathE);
    const ham = tube(0x7c3aed), rf = tube(0xdc2626), rf2 = tube(0xdc2626), ham2 = tube(0x7c3aed);
    nameIn(femurG, axP.clone().lerp(V(), 0.45), 'Femur');
    nameIn(tibiaG, axP.clone().lerp(ankle, 0.55), 'Tibia');
    nameIn(patG, V3(info.patella_centre).add(V(0, 0, 0.01)), 'Patella');
    nameIn(tibiaG, tub.clone(), 'Tibial tuberosity (the patellar tendon inserts here)');
    nameIn(femurG, axP.clone().add(V(0, -0.004, -0.014)), 'Femoral condyles (the knee axis passes through them)');
    nameIn(pelvisG, ischial.clone(), 'Ischial tuberosity (hamstrings start here)');
    nameIn(pelvisG, aiis.clone(), 'Anterior inferior iliac spine (rectus femoris starts here)');
    nameIn(tibiaG, tub.clone().lerp(V3(info.patella_centre), 0.5).add(V(0, 0, 0.01)), 'Patellar tendon');
    const hinge = kneeHinge(parts, info); // stage 63a: the tibia stays on the condyles as the knee bends
    return { hinge, pelvisG, femurG, tibiaG, patG, ankle, tub, ax, axP, patSup, ischial, aiis, isFound, aiisFound, hamVia, hamIns, seat, hammer, cord, signal, pathL, pathE, ham, ham2, rf, rf2 };
  }
  /** Pose: hip flexion (+ thigh forwards) and knee flexion, the pelvis still. Returns the muscle paths in world space. */
  function poseLimb(hip: number, knee: number) {
    const l = limb!;
    const mFem = rot(V(), l.ax, -hip * D2R);
    const mTib = mFem.clone().multiply(l.hinge.tibia(knee));
    const mPat = mFem.clone().multiply(l.hinge.patella(knee, PAT_SHARE));
    l.pelvisG.matrix.identity();
    l.femurG.matrix.copy(mFem);
    l.tibiaG.matrix.copy(mTib);
    l.patG.matrix.copy(mPat);
    for (const g of [l.pelvisG, l.femurG, l.tibiaG, l.patG]) g.matrixWorldNeedsUpdate = true;
    const via = l.hamVia.clone().applyMatrix4(mFem), hIns = l.hamIns.clone().applyMatrix4(mTib);
    const ps = l.patSup.clone().applyMatrix4(mPat);
    // the hamstrings run straight from the tuberosity to the insertion unless the knee is bent enough to wrap them behind it
    const straight = l.ischial.distanceTo(hIns);
    const viaPath = l.ischial.distanceTo(via) + via.distanceTo(hIns);
    const hamWrap = viaPath > straight + 1e-4 && knee > 5;
    const hamLen = hamWrap ? viaPath : straight;
    const rfLen = l.aiis.distanceTo(ps);
    return { mFem, mTib, via, hIns, ps, hamWrap, hamLen, rfLen, kn: l.axP.clone().applyMatrix4(mFem), an: l.ankle.clone().applyMatrix4(mTib) };
  }

  function insufficiency(r: Readout[], show: boolean) {
    const l = limb!;
    const mus = values.muscle === 'rf' ? 'rf' : 'ham';
    let hip = clampN(num('hip', 0), -20, 120), knee = clampN(num('knee', 0), 0, 140);
    if (anim !== undefined) {
      if (mus === 'ham') hip = 100 * anim; // a straight-leg raise (knee as set)
      else knee = 130 * anim; // bending the knee (hip as set)
    }
    const p = poseLimb(hip, knee);
    const ref = poseLimb(REF[mus][0], REF[mus][1]);
    const len = mus === 'ham' ? p.hamLen : p.rfLen, len0 = mus === 'ham' ? ref.hamLen : ref.rfLen;
    poseLimb(hip, knee); // pose back after the reference
    const lam = Math.max(0.3, 1 + (len - len0) / FIB[mus]);
    const act = activeFL(lam), pas = passiveFL(lam);
    const state = lam > 1 ? (pas > 0.65 ? 'passive' : 'ok') : act < 0.5 ? 'active' : 'ok';
    const col = state === 'passive' ? 0xdc2626 : state === 'active' ? 0xf59e0b : 0x16a34a;
    l.ham.m.visible = l.ham2.m.visible = l.rf.m.visible = l.rf2.m.visible = false;
    if (mus === 'ham') {
      if (p.hamWrap) {
        l.ham.set(l.ischial, p.via, 0.012, col);
        l.ham2.set(p.via, p.hIns, 0.008, col);
      } else l.ham.set(l.ischial, p.hIns, 0.012, col);
    } else {
      l.rf.set(l.aiis, p.ps, 0.012, col);
      l.rf2.set(p.ps, l.tub.clone().applyMatrix4(p.mTib), 0.005, 0xe8b48a);
    }
    const name = mus === 'ham' ? 'Hamstrings' : 'Rectus femoris';
    const mid = mus === 'ham' ? l.ischial.clone().lerp(p.hamWrap ? p.via : p.hIns, 0.5) : l.aiis.clone().lerp(p.ps, 0.5);
    tags.a.set(mid, state === 'passive' ? `${name}: stretched as far as they go (passive insufficiency)` : state === 'active' ? `${name}: too short to pull hard (active insufficiency)` : `${name}: in their working range`, true);
    r.push({ label: 'Muscle', value: mus === 'ham' ? 'Hamstrings: cross the back of the hip (extend it) and the back of the knee (flex it)' : 'Rectus femoris: crosses the front of the hip (flexes it) and the front of the knee (extends it)' });
    r.push({ label: 'Hip and knee', value: `Hip ${hip >= 0 ? `flexed ${Math.round(hip)}°` : `extended ${Math.round(-hip)}°`}, knee flexed ${Math.round(knee)}°` });
    r.push({ label: `Muscle length change from ${mus === 'ham' ? 'standing' : 'the knee bent 45°'} (measured between its attachments on these bones)`, value: `${len >= len0 ? '+' : '−'}${cm(Math.abs(len - len0))}` });
    r.push({ label: `Fibre length (best length ${cm(FIB[mus])}, taken ${mus === 'ham' ? 'in standing' : 'with the knee bent 45°'})`, value: `${pc(lam)} of its best` });
    r.push({ label: 'Active force it can make here', value: show ? pc(act) : 'Reveal to see', tone: show ? (act < 0.5 ? 'warn' : 'ok') : undefined, bar: show ? { share: act, color: '#dc2626' } : undefined });
    r.push({ label: 'Passive tension (resists further stretch)', value: show ? pc(Math.min(pas, 1.5)) : 'Reveal to see', tone: show ? (pas > 0.75 ? 'bad' : pas > 0.3 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, pas), color: '#0ea5e9' } : undefined });
    r.push({ label: 'What happens', value: show ? (state === 'ok' && lam > 1.25 ? 'Stretched and weaker, but it can still lengthen' : state === 'passive' ? (mus === 'ham' ? 'Passive insufficiency: the hamstrings cannot stretch over both joints at once, so the straight-leg raise stops (bend the knee and the hip flexes further)' : 'Passive insufficiency: rectus femoris is stretched over both joints; lying face down, bending the knee pulls the pelvis and the hip lifts (Ely\'s test)') : state === 'active' ? (mus === 'ham' ? 'Active insufficiency: shortened over both joints, the hamstrings are weak; with the hip extended the knee cannot be bent hard or fully' : 'Active insufficiency: with the hip flexed and the knee straight, rectus femoris is too short to add much; the vasti do the work') : 'Neither: the muscle can pull and still be stretched') : 'Reveal to see', tone: show ? (state === 'ok' ? 'ok' : 'warn') : undefined });
    // the curve: fibre length against hip flexion, knee straight and knee bent 90°
    const ptsS: [number, number][] = [], ptsB: [number, number][] = [];
    for (let h = -20; h <= 120; h += 5) {
      const a = poseLimb(h, 0), b = poseLimb(h, 90);
      const la = 1 + ((mus === 'ham' ? a.hamLen : a.rfLen) - len0) / FIB[mus], lb = 1 + ((mus === 'ham' ? b.hamLen : b.rfLen) - len0) / FIB[mus];
      ptsS.push([h, la * 100]);
      ptsB.push([h, lb * 100]);
    }
    poseLimb(hip, knee);
    r.push({ label: 'Fibre length against hip flexion', value: `${pc(lam)} now`, curve: {
      title: `${name} fibre length against hip flexion with the knee straight and with it bent 90°`, x: 'Hip flexion (°)', y: 'Fibre length (% of best)', xMin: -20, xMax: 120, yMin: 30, yMax: 190,
      series: [{ label: 'Knee straight', color: '#dc2626', points: ptsS }, { label: 'Knee bent 90°', color: '#0ea5e9', points: ptsB }], at: [hip, lam * 100], marks: [{ x: 0, label: 'Standing' }] } });
    r.push({ label: 'Measured on these bones', value: `Ischial tuberosity ${l.isFound ? 'found' : 'estimated'}; anterior inferior iliac spine ${l.aiisFound ? 'found' : 'estimated'}; the top of the patella; the knee axis through the posterior condyles` });
    r.push({ label: 'The same idea in the hand', value: 'Bend the wrist fully and the long finger flexors are too short to grip hard (active insufficiency); bend it back and the fingers curl by themselves (tenodesis, passive)' });
  }

  function reflex(r: Readout[], show: boolean) {
    const l = limb!;
    const test = String(values.test || 'reflex');
    const tms = anim !== undefined ? 400 * anim : clampN(num('time', 120), 0, 400);
    // response: [EMG onset ms, amplitude in degrees of knee extension]
    const RESP: Record<string, { on: number; amp: number; grade: string; text: string }> = {
      reflex: { on: 20, amp: 18, grade: '2+ (normal)', text: 'Tap on the patellar tendon: the quadriceps spindles are stretched' },
      voluntary: { on: 170, amp: 45, grade: '–', text: 'A voluntary kick on hearing a click: the signal goes through the brain' },
      jendrassik: { on: 20, amp: 28, grade: '2+ (reinforced: larger)', text: 'Tap while pulling the hooked fingers apart (Jendrassik manoeuvre)' },
      brisk: { on: 18, amp: 34, grade: '3+ to 4+ (brisk; there may be clonus)', text: 'Upper motor neuron lesion (stroke, spinal cord injury): less inhibition from the brain' },
      absent: { on: 0, amp: 0, grade: '0 (absent)', text: 'Lower motor neuron or L3-L4 nerve root lesion (femoral nerve, root compression)' },
    };
    const R = RESP[test] ?? RESP.reflex;
    const EMD = 35; // electromechanical delay (ms) from muscle activity to movement
    const ext = (t: number) => {
      if (R.amp <= 0) return 0;
      const t0 = R.on + EMD;
      if (t < t0) return 0;
      const x = (t - t0) / (test === 'voluntary' ? 160 : 90);
      const base = R.amp * x * Math.exp(1 - x); // a smooth kick and fall back
      return test === 'brisk' ? base + 6 * Math.max(0, Math.sin((t - t0) / 25)) * Math.exp(-(t - t0) / 160) * (x > 1 ? 1 : 0) : base;
    };
    const kneeA = 90 - ext(tms);
    const p = poseLimb(90, kneeA);
    l.seat.visible = true;
    l.seat.position.set(0.0, -0.06, 0.15);
    // the hammer, above the patellar tendon
    const tendonPt = l.patSup.clone().applyMatrix4(p.mFem.clone().multiply(l.hinge.patella(kneeA, PAT_SHARE))).lerp(l.tub.clone().applyMatrix4(p.mTib), 0.75);
    l.hammer.visible = test !== 'voluntary';
    const swing = test === 'voluntary' ? 0 : tms < 10 ? 0 : Math.min(1, (tms - 10) / 40);
    l.hammer.position.copy(tendonPt.clone().add(V(0, 0, 0.03 + 0.04 * swing)));
    l.hammer.rotation.set(-1.2 + 0.4 * swing, 0, 0);
    // the cord (L3-L4), drawn behind the pelvis, and the signal travelling
    const cordP = V(-0.02, 0.18, -0.12);
    l.cord.visible = true;
    l.cord.position.copy(cordP);
    const thigh = l.aiis.clone().lerp(p.ps, 0.6);
    const brain = V(-0.02, 0.36, -0.12);
    const up = [thigh, V(thigh.x, thigh.y + 0.08, -0.09), cordP.clone().add(V(0, -0.03, 0))];
    const down = [cordP.clone().add(V(0, -0.03, 0.01)), V(thigh.x, thigh.y + 0.06, -0.06), thigh.clone().add(V(0, 0, 0.01))];
    const via = test === 'voluntary' ? [V(thigh.x, thigh.y, 0.2), brain, cordP] : [];
    l.pathL.geometry.dispose();
    l.pathL.geometry = new THREE.BufferGeometry().setFromPoints(test === 'voluntary' ? [via[0], via[1], via[1], via[2]] : up);
    l.pathE.geometry.dispose();
    l.pathE.geometry = new THREE.BufferGeometry().setFromPoints(down);
    l.pathL.visible = l.pathE.visible = show;
    l.signal.visible = show && R.amp > 0;
    const lerpPath = (pts: THREE.Vector3[], f: number) => {
      const segsN = pts.length - 1, x = clampN(f, 0, 0.9999) * segsN, i = Math.floor(x);
      return pts[i].clone().lerp(pts[i + 1], x - i);
    };
    if (test === 'voluntary') {
      if (tms < 120) l.signal.position.copy(lerpPath([via[0], via[1]], tms / 120));
      else if (tms < R.on) l.signal.position.copy(lerpPath([via[1], via[2], ...down], (tms - 120) / (R.on - 120)));
      else l.signal.position.copy(down[down.length - 1]);
    } else if (tms < 12) l.signal.position.copy(lerpPath(up, tms / 12));
    else if (tms < R.on) l.signal.position.copy(lerpPath(down, (tms - 12) / Math.max(1, R.on - 12)));
    else l.signal.position.copy(down[down.length - 1]);
    const active = R.amp > 0 && tms >= R.on && tms < R.on + 120;
    l.rf.set(l.aiis, p.ps, active ? 0.014 : 0.01, active ? 0xdc2626 : 0x94a3b8);
    l.rf2.set(p.ps, l.tub.clone().applyMatrix4(p.mTib), 0.005, 0xe8b48a);
    l.ham.set(l.ischial, p.hamWrap ? p.via : p.hIns, 0.011, active && test !== 'voluntary' ? 0x64748b : 0x7c3aed);
    if (p.hamWrap) l.ham2.set(p.via, p.hIns, 0.007, 0x7c3aed);
    else l.ham2.m.visible = false;
    tags.a.set(thigh.clone().add(V(0, 0.02, 0.04)), active ? 'Quadriceps contracting' : 'Quadriceps', true);
    tags.b.set(l.ischial.clone().lerp(p.hIns, 0.4), active && test !== 'voluntary' ? 'Hamstrings inhibited (reciprocal inhibition)' : 'Hamstrings', true);
    tags.c.set(cordP.clone().add(V(0, 0.07, 0)), test === 'voluntary' ? 'Brain and spinal cord' : 'Spinal cord, L3-L4: one synapse', true);
    const step = test === 'voluntary'
      ? (tms < 120 ? 'Hearing the click and deciding (brain)' : tms < R.on ? 'The command travels down the spinal cord to the motor neurons' : tms < R.on + EMD ? 'The quadriceps is active; force builds' : 'The leg kicks')
      : R.amp <= 0 ? 'No reflex: the arc is broken'
        : tms < 12 ? 'Spindles stretched; the Ia afferent carries the signal to the cord'
          : tms < R.on ? 'One synapse onto the alpha motor neurons; the hamstring motor neurons are inhibited'
            : tms < R.on + EMD ? 'The quadriceps is active; force builds' : 'The leg kicks';
    r.push({ label: 'Test', value: R.text });
    r.push({ label: 'Time since the tap or the click', value: `${Math.round(tms)} ms` });
    r.push({ label: 'What is happening now', value: step });
    r.push({ label: 'Muscle activity starts at', value: R.amp > 0 ? `About ${R.on} ms${test === 'voluntary' ? ' (a reaction time)' : ' (one synapse in the cord)'}` : 'No activity' });
    r.push({ label: 'Knee extension now', value: `${Math.round(90 - kneeA)}°` });
    r.push({ label: 'Reflex grade', value: R.grade, tone: test === 'brisk' || test === 'absent' ? 'warn' : 'ok' });
    const curve = (k: string): [number, number][] => {
      const save = values.test;
      values.test = k;
      const pts: [number, number][] = [];
      const RR = RESP[k];
      for (let t = 0; t <= 400; t += 8) {
        let e = 0;
        if (RR.amp > 0 && t >= RR.on + EMD) { const x = (t - RR.on - EMD) / (k === 'voluntary' ? 160 : 90); e = RR.amp * x * Math.exp(1 - x); }
        pts.push([t, e]);
      }
      values.test = save;
      return pts;
    };
    r.push({ label: 'Knee extension against time', value: `${Math.round(90 - kneeA)}° at ${Math.round(tms)} ms`, curve: {
      title: 'Knee extension against time after a tendon tap and after a click for a voluntary kick', x: 'Time (ms)', y: 'Knee extension (°)', xMin: 0, xMax: 400, yMin: 0, yMax: 50,
      series: [{ label: 'Knee jerk', color: '#dc2626', points: curve('reflex'), dashed: test === 'voluntary' }, { label: 'Voluntary kick', color: '#7c3aed', points: curve('voluntary'), dashed: test !== 'voluntary' }],
      at: [tms, 90 - kneeA], marks: [{ x: 20, label: 'Reflex' }, { x: 170, label: 'Voluntary' }] } });
    r.push({ label: 'Reflex against voluntary control', value: 'The reflex is fast, automatic and the same each time; voluntary movement is slower but can be planned, graded and stopped. The brain also turns reflexes up or down' });
  }

  // ================= the foot on a step (heel drop) =================
  let foot: Awaited<ReturnType<typeof setupFoot>> | undefined;
  async function setupFoot() {
    const { parts, info } = await loadJoint(base, 'foot');
    const legG = new THREE.Group(), rearG = new THREE.Group(), toesG = new THREE.Group();
    for (const g of [legG, rearG, toesG]) {
      g.matrixAutoUpdate = false;
      root.add(g);
    }
    for (const [name, m] of parts) {
      if (name === 'tibia' || name === 'fibula') legG.add(m);
      else if (/^(pp|mp|dp)\d/.test(name)) toesG.add(m);
      else rearG.add(m);
    }
    const mtH = V3(info.mt1_head_centre), groundY: number = info.ground_y;
    const mtpAx = V3(info.mtp1_axis).normalize();
    let heel = V(0, groundY + 0.02, -0.06), heelFound = false;
    {
      let best = Infinity;
      for (const p of verts(parts.get('calcaneus'))) {
        if (p.y < groundY + 0.012) continue;
        if (p.z < best) { best = p.z; heel = p.clone(); heelFound = true; }
      }
    }
    nameIn(legG, V(0.006, 0.075, 0), 'Tibia');
    nameIn(rearG, heel.clone(), 'Calcaneus: its tuberosity (the Achilles tendon inserts here)');
    nameIn(rearG, mtH.clone().add(V(0, -0.006, 0)), 'Metatarsal heads (the axis: the foot pivots here on the step)');
    nameIn(legG, V(0, 0.11, -0.05), 'Calf: gastrocnemius and soleus');
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), mat(0xcbd5e1, { roughness: 0.9 }));
    root.add(step);
    const calf = tube(0xc2410c), achilles = tube(0xe8b48a);
    return { legG, rearG, toesG, mtH, groundY, mtpAx, heel, heelFound, step, calf, achilles };
  }
  function heelDrop(r: Readout[], show: boolean) {
    const f = foot!;
    const mass = clampN(num('mass', 70), 30, 150), pack = clampN(num('pack', 0), 0, 30);
    const bent = values.kneePos === 'bent';
    const ang = anim !== undefined ? 25 - 45 * anim : clampN(num('ankle', 10), -20, 25); // + heel above the step, − below
    const W = (mass + pack) * G;
    const pivR = f.mtH.clone();
    const ax = f.mtpAx.clone().multiplyScalar(f.mtpAx.x > 0 ? -1 : 1);
    const turn = (a: number) => rot(pivR, ax, a);
    let M = turn(ang * D2R);
    if (V(0, 0, -0.05).applyMatrix4(turn(0.2)).y < V(0, 0, -0.05).y) M = turn(-ang * D2R);
    f.rearG.matrix.copy(M);
    const ank = V().applyMatrix4(M);
    f.legG.matrix.makeTranslation(ank.x, ank.y, ank.z);
    f.toesG.matrix.identity();
    for (const g of [f.rearG, f.legG, f.toesG]) g.matrixWorldNeedsUpdate = true;
    // the step: its edge under the metatarsal heads
    f.step.visible = true;
    f.step.position.set(pivR.x, f.groundY - 0.06, pivR.z + 0.1 - 0.012);
    const hl = f.heel.clone().applyMatrix4(M);
    const a = Math.abs(ank.z - pivR.z), b = Math.abs(hl.z - pivR.z);
    const Fa = b - a > 1e-3 ? (W * a) / (b - a) : 0;
    // calf and Achilles: from the calcaneal tuberosity up to a point on the leg 30 cm above the ankle
    const top = ank.clone().add(V(0, 0.3, -0.035));
    const len = hl.distanceTo(top);
    const len0 = (() => { const M0 = turn(0); return f.heel.clone().applyMatrix4(M0).distanceTo(V().applyMatrix4(M0).add(V(0, 0.3, -0.035))); })();
    const tendonTop = hl.clone().lerp(top, 0.45);
    f.achilles.set(hl, tendonTop, 0.005);
    f.calf.set(tendonTop, top, bent ? 0.02 : 0.024, anim !== undefined ? 0xea580c : 0xc2410c);
    arrows.a.set(hl, V(0, L(Fa), 0), `Calf and Achilles tendon: ${N(Fa)} (${(Fa / (mass * G)).toFixed(1)} × body weight)`, show);
    arrows.b.set(ank.clone().add(V(0, L(W + Fa), 0)), V(0, -L(W + Fa), 0), `Body weight${pack > 0 ? ' and backpack' : ''} through the ankle`, show);
    tags.a.set(tendonTop.clone().add(V(0, 0.05, -0.02)), ang < -1 ? 'Calf lengthening under load (eccentric)' : 'Calf', true);
    tags.c.set(f.step.position.clone().add(V(0, 0.07, 0.05)), 'Edge of the step under the ball of the foot', true);
    r.push({ label: 'Exercise', value: 'Eccentric heel drop: standing on the injured leg on the edge of a step, lower the heel slowly; return to the top with the other leg' });
    r.push({ label: 'Heel', value: ang >= 0 ? `${Math.round(ang)}° above the level of the step (plantarflexed)` : `${Math.round(-ang)}° below the level of the step (dorsiflexed)` });
    r.push({ label: 'Calf and Achilles length change from level', value: `${len >= len0 ? '+' : '−'}${cm(Math.abs(len - len0))} (measured from the calcaneal tuberosity)`, tone: len > len0 ? 'ok' : undefined });
    r.push({ label: 'Calf force = W × load arm ÷ (effort arm − load arm), from the moments about the metatarsal heads', value: show ? `${N(Fa)} (${(Fa / (mass * G)).toFixed(1)} × body weight)` : 'Reveal to see', tone: 'warn' });
    r.push({ label: 'Knee', value: bent ? 'Bent: gastrocnemius is slack over the knee, so soleus takes more of the load' : 'Straight: gastrocnemius and soleus both work' });
    r.push({ label: 'Programme (Alfredson et al. 1998)', value: '3 sets of 15, knee straight and knee bent, twice a day for 12 weeks; some pain is allowed; add weight in a backpack when it becomes easy' });
    if (pack > 0) r.push({ label: 'Backpack', value: `${pack} kg added` });
    r.push({ label: 'Why eccentric', value: 'The muscle is strongest when lengthening, so a slow lowering loads the calf and Achilles tendon strongly and in a controlled way; this helps the tendon remodel (mid-portion Achilles tendinopathy)' });
    r.push({ label: 'Measured on these bones', value: `Ankle centre and first metatarsal head from the foot model; calcaneal tuberosity ${f.heelFound ? 'found on the calcaneus' : 'estimated'}` });
  }

  if (mode === 'heeldrop') foot = await setupFoot();
  else limb = await setupLimb();

  function update() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    if (limb) {
      limb.seat.visible = limb.hammer.visible = limb.cord.visible = limb.signal.visible = limb.pathL.visible = limb.pathE.visible = false;
    }
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'heeldrop') heelDrop(r, show);
    else if (mode === 'reflex') reflex(r, show);
    else insufficiency(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels: [...Object.values(arrows).map((a) => a.label), ...Object.values(tags).map((t) => t.object), ...names],
    setControls(v) {
      values = { ...values, ...v, mode };
      anim = undefined;
      update();
    },
    animate(t) {
      if (t <= 0) anim = undefined;
      else if (mode === 'reflex') anim = (t % 5) / 5;
      else if (mode === 'heeldrop') anim = sm(0, 3, t % 5) ;
      else anim = sm(0, 2.6, t % 6) * (1 - sm(3.4, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
