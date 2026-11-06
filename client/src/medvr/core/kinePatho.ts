// Musculoskeletal pathokinesiology and the infant hip on the real lower limb (stage 63): the Z-Anatomy hip bone, femur,
// patella, tibia and fibula (limb.json: the hip centre is the origin; +x medial, +y up, +z forward).
//   mode 'oa'    knee osteoarthritis seen from the front: a varus knee and the knee adduction moment in single-leg stance.
//                The force from the floor runs from under the foot to the body's centre of gravity; its moment about the
//                knee = force × the knee's sideways distance from that line. A lateral wedge insole, a lean of the trunk
//                over the leg, a cane in the other hand and a valgus brace each change it.
//   mode 'thr'   hip replacement precautions (posterior or anterior approach): hip flexion, adduction and rotation, and
//                daily tasks; past the limits the prosthetic head levers out of the cup (shown, simplified).
//   mode 'tkr'   knee replacement: the knee flexion each daily task needs (Rowe et al. 2000), extension and extension lag.
//   mode 'ddh'   developmental dysplasia of the hip: the Barlow and Ortolani tests and the Pavlik harness position, on
//                adult bones (an infant's hip is mostly cartilage: said on screen); how shallow the socket is is a control.
// Teaching values (said on screen): the force from the floor (1.1 × body weight), the centre of gravity's position, the
// size of each intervention's effect, the precaution limits, the task angles, the size of the head's slip.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, forceArrow, loadJoint, sm, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';

const G = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);

export async function buildPatho(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'oa');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const { parts, info } = await loadJoint(base, 'limb');
  const pelvisG = new THREE.Group(), thighG = new THREE.Group(), legG = new THREE.Group();
  for (const g of [pelvisG, thighG, legG]) g.matrixAutoUpdate = false;
  add(pelvisG, thighG);
  thighG.add(legG);
  for (const [name, m] of parts) {
    if (name === 'hip-bone') pelvisG.add(m);
    else if (name === 'tibia' || name === 'fibula') legG.add(m);
    else thighG.add(m);
  }
  const pcs = (info.posterior_condyles as number[][]).map(V3);
  const axP = pcs[0].clone().add(pcs[1]).multiplyScalar(0.5);
  const ankle = V3(info.ankle_centre), kneeC = V3(info.knee_centre), troch = V3(info.greater_trochanter_tip);
  let kAx = pcs[1].clone().sub(pcs[0]).normalize();
  const rotAbout = (p: THREE.Vector3, a: THREE.Vector3, ang: number) =>
    new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(a, ang)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  if (ankle.clone().applyMatrix4(rotAbout(axP, kAx, 0.2)).z > ankle.z) kAx = kAx.multiplyScalar(-1); // + flexes the knee
  // Turning the leg about the posterior condyles alone opens a gap of about 3 cm at 90° on these bones, so for each knee
  // angle the leg is also shifted (a table made here from the bones) to keep the tibia on the condyles: about 0.5 cm apart.
  const subset = (n: string, keep: (p: THREE.Vector3) => boolean, step: number) => {
    const m = parts.get(n); if (!m) return [] as THREE.Vector3[];
    m.updateMatrix();
    const a = (m.geometry as THREE.BufferGeometry).attributes.position, o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) { const p = new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix); if (keep(p)) o.push(p); }
    return o;
  };
  const tibTop = subset('tibia', (p) => p.y > kneeC.y - 0.045, 3);
  const femEnd = [...subset('femur-low', (p) => p.y < kneeC.y + 0.05, 3), ...subset('femur', (p) => p.y < kneeC.y + 0.05, 3)];
  const SHIFT: THREE.Vector3[] = [];
  for (let k = 0; k <= 14; k++) {
    const R = rotAbout(axP, kAx, k * 10 * D2R), off = V();
    const pts0 = tibTop.map((p) => p.clone().applyMatrix4(R));
    for (let it = 0; it < 4 && pts0.length && femEnd.length; it++) {
      let best = Infinity, bp = V(), bq = V();
      for (const p0 of pts0) { const p = p0.clone().add(off); for (const q of femEnd) { const d = p.distanceToSquared(q); if (d < best) { best = d; bp = p; bq = q; } } }
      const d = Math.sqrt(best);
      if (Math.abs(d - 0.005) < 0.001) break;
      off.addScaledVector(bq.clone().sub(bp).normalize(), d - 0.005);
    }
    SHIFT.push(off);
  }
  const shiftAt = (knee: number) => { const x = clamp(knee, 0, 140) / 10, i = Math.min(13, Math.floor(x)); return SHIFT[i].clone().lerp(SHIFT[i + 1], x - i); };
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, ...o });
  // prosthesis parts (drawn simply)
  const metal = mat(0xcbd5e1, { metalness: 0.8, roughness: 0.25 });
  const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.016, 24, 16), metal);
  const pCup = new THREE.Mesh(new THREE.SphereGeometry(0.0215, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x94a3b8, { metalness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
  const pStem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.004, 0.15, 12), metal);
  const fComp = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.01, 10, 24, Math.PI * 1.2), metal);
  const tTray = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 28), metal);
  for (const m of [pHead, pStem, fComp]) { m.visible = false; thighG.add(m); }
  pCup.visible = false;
  pelvisG.add(pCup);
  tTray.visible = false;
  legG.add(tTray);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = ankle.y - 0.075;
  add(floor);
  const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.2), mat(0x0f766e));
  add(wedge);

  const arrows = { grf: forceArrow('#16a34a', 0.004), m: forceArrow('#dc2626', 0.003), q: forceArrow('#b91c1c', 0.003) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const tags = { a: tag('#334155'), b: tag('#dc2626'), c: tag('#0f766e') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 3 }, (_, i) => measureLine(['#dc2626', '#7c3aed', '#b45309'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const arcs = Array.from({ length: 2 }, (_, i) => angleArc(['#0d9488', '#7c3aed'][i]));
  for (const a of arcs) { add(a.object, a.label); labels.push(a.label); }
  const pts = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.004));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }
  const gLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x16a34a, dashSize: 0.01, gapSize: 0.006, depthTest: false, transparent: true }));
  gLine.renderOrder = 11;
  gLine.frustumCulled = false;
  add(gLine);

  let values: PlayValues = { mode, varus: 8, wedge: false, lean: false, cane: false, brace: false, mass: 75, approach: 'posterior', task: 'chair', flex: 90, add: 0, rot: 0, knee: 90, lag: 0, test: 'barlow', dysplasia: 35, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const N = (n: number) => `${Math.round(n)} N`;

  /** Pose: thigh about the hip centre (flexion, adduction, internal rotation), the knee, varus (tibia tilted about the knee's front-back axis), and a shift of the head (m, in the pelvis frame). */
  function pose(flex: number, addD: number, rotD: number, knee: number, varus = 0, slip = V()) {
    const mThigh = new THREE.Matrix4().makeTranslation(slip.x, slip.y, slip.z)
      .multiply(new THREE.Matrix4().makeRotationX(-flex * D2R))
      .multiply(new THREE.Matrix4().makeRotationZ(addD * D2R))
      .multiply(new THREE.Matrix4().makeRotationY(rotD * D2R));
    thighG.matrix.copy(mThigh);
    const sh = shiftAt(knee).sub(shiftAt(0));
    const mLeg = rotAbout(kneeC, V(0, 0, 1), varus * D2R).multiply(new THREE.Matrix4().makeTranslation(sh.x, sh.y, sh.z)).multiply(rotAbout(axP, kAx, knee * D2R));
    legG.matrix.copy(mLeg);
    pelvisG.matrix.identity();
    for (const g of [pelvisG, thighG, legG]) g.matrixWorldNeedsUpdate = true;
    root.updateMatrixWorld(true);
    return { inThigh: (p: THREE.Vector3) => p.clone().applyMatrix4(mThigh), inLeg: (p: THREE.Vector3) => p.clone().applyMatrix4(mLeg).applyMatrix4(mThigh) };
  }
  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const a of arcs) a.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    for (const p of pts) p.set(V(), '', false);
    for (const m of [pHead, pStem, fComp, pCup, tTray, wedge]) m.visible = false;
    gLine.visible = false;
    floor.visible = false;
  }

  // ---------------- knee osteoarthritis ----------------
  function oa(r: Readout[], show: boolean) {
    const mass = clamp(num('mass', 75), 40, 150);
    let varus = clamp(num('varus', 8), -6, 20);
    const brace = values.brace === true, wedgeOn = values.wedge === true, lean = values.lean === true, cane = values.cane === true;
    if (brace) varus = Math.max(-6, varus - 3);
    const P = pose(0, 0, 0, 0, varus);
    const kc = kneeC.clone(); // the knee centre stays with the femur
    const an = P.inLeg(ankle);
    floor.visible = true;
    floor.position.set(an.x, an.y - 0.075, an.z);
    // the force from the floor: from the centre of pressure to the centre of gravity (teaching positions)
    const cop = V(an.x - (wedgeOn ? 0.01 : 0), an.y - 0.075, an.z + 0.02);
    const com = V(0.045 - (lean ? 0.045 : 0) - (cane ? 0.015 : 0), 0.12, 0);
    const Fm = 1.1 * mass * G * (cane ? 0.85 : 1);
    const u = com.clone().sub(cop).normalize();
    const foot = cop.clone().addScaledVector(u, kc.clone().sub(cop).dot(u));
    const lever2 = foot.x - kc.x; // + when the line passes medial to the knee (an adduction moment)
    const KAM = (Fm * lever2) / mass;
    if (wedgeOn) { wedge.visible = true; wedge.position.copy(cop).add(V(0, 0.006, -0.02)); wedge.rotation.z = 0.12; }
    (gLine.geometry as THREE.BufferGeometry).dispose();
    gLine.geometry = new THREE.BufferGeometry().setFromPoints([cop, com]);
    gLine.computeLineDistances();
    gLine.visible = show;
    arrows.grf.set(cop, u.clone().multiplyScalar(0.25), show ? `Force from the floor: ${N(Fm)}` : 'Force from the floor', true);
    meas[0].set(kc, V(foot.x, kc.y, kc.z), show ? `Lever arm at the knee: ${(Math.abs(lever2) * 100).toFixed(1)} cm` : 'Lever arm at the knee', true);
    // mechanical axis: hip centre to ankle centre
    meas[1].set(V(), an, 'Mechanical axis (hip centre to ankle centre)', true);
    const mad = (() => { const d = an.clone().normalize(); const p = d.multiplyScalar(kc.dot(d)); return kc.x - p.x; })();
    pts[0].set(com, 'Centre of gravity of the body (moved by the trunk lean and the cane)', true);
    pts[1].set(cop, `Centre of pressure under the foot${wedgeOn ? ' (moved out by the wedge)' : ''}`, true);
    const medPt = kc.clone().add(V(0.022, -0.012, 0.0)), latPt = kc.clone().add(V(-0.022, -0.012, 0));
    names[0].set(medPt, show && KAM > 0.45 ? 'Medial compartment: overloaded (cartilage wears first here)' : 'Medial compartment', true);
    names[1].set(latPt, 'Lateral compartment', true);
    names[2].set(kc.clone().add(V(0, 0.15, 0)), 'Femur', true);
    names[3].set(an.clone().lerp(kc, 0.5), 'Tibia', true);
    if (wedgeOn) names[4].set(wedge.position, 'Lateral wedge insole', true);
    const hka = 180 - (V(0, 0, 0).sub(kc).angleTo(an.clone().sub(kc)) / D2R);
    r.push({ label: 'Knee alignment (hip-knee-ankle angle, measured on the posed bones)', value: `${hka.toFixed(0)}° ${mad < -0.002 ? 'varus (bow-legged)' : mad > 0.002 ? 'valgus (knock-kneed)' : 'straight'}${brace ? '; brace pushes it 3° toward valgus' : ''}` });
    r.push({ label: 'Knee adduction moment = force × lever arm', value: show ? `${(Fm * Math.abs(lever2)).toFixed(0)} N·m = ${KAM.toFixed(2)} N·m/kg (typical healthy peak about 0.4–0.5)` : 'Reveal to see', tone: show ? (KAM > 0.6 ? 'bad' : KAM > 0.45 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, KAM / 1), color: KAM > 0.6 ? '#dc2626' : '#16a34a' } : undefined });
    r.push({ label: 'What it means', value: 'The larger the adduction moment, the more of the knee\'s load goes through the medial compartment; a higher moment predicts faster progression of medial knee osteoarthritis (Miyazaki et al. 2002)' });
    r.push({ label: 'Changes switched on', value: [wedgeOn && 'lateral wedge insole', lean && 'trunk lean over the leg', cane && 'cane in the other hand', brace && 'valgus brace'].filter(Boolean).join(', ') || 'None' });
    r.push({ label: 'Evidence', value: 'Trunk lean and a cane lower the moment most; wedge insoles lower it a little, but pain relief in trials is small (Simic et al. 2011); strengthening, weight loss and activity are the core treatments' });
    r.push({ label: 'Teaching values', value: 'Force 1.1 × body weight; the centre of gravity 4.5 cm inside the hip centre in single-leg stance; wedge moves the pressure 1 cm out; lean 4.5 cm; cane 15% less force and 1.5 cm' });
  }

  // ---------------- hip replacement precautions ----------------
  const TASKS: Record<string, { name: string; flex: number; add: number; rot: number; knee: number }> = {
    chair: { name: 'Sitting on a low chair', flex: 105, add: 0, rot: 0, knee: 100 },
    high: { name: 'Sitting on a high chair (raised seat)', flex: 80, add: 0, rot: 0, knee: 80 },
    shoes: { name: 'Bending to put on shoes', flex: 115, add: 5, rot: 15, knee: 110 },
    cross: { name: 'Crossing the legs', flex: 80, add: 20, rot: 15, knee: 90 },
    side: { name: 'Lying on the good side without a pillow between the knees', flex: 40, add: 15, rot: 15, knee: 40 },
    pivot: { name: 'Turning on the operated leg (stepping round)', flex: 10, add: 5, rot: -30, knee: 10 },
    lunge: { name: 'Long stride back with the foot turned out', flex: -20, add: 0, rot: -30, knee: 10 },
    manual: { name: 'Set the angles yourself', flex: 0, add: 0, rot: 0, knee: 0 },
  };
  function thr(r: Readout[], show: boolean) {
    const ap = values.approach === 'anterior' ? 'anterior' : 'posterior';
    const T = TASKS[String(values.task)] ?? TASKS.chair;
    const man = String(values.task) === 'manual';
    let flex = man ? clamp(num('flex', 90), -30, 130) : T.flex, addD = man ? clamp(num('add', 0), -40, 30) : T.add, rotD = man ? clamp(num('rot', 0), -45, 45) : T.rot;
    const knee = man ? clamp(flex, 0, 100) : T.knee;
    if (tAnim !== undefined) { const k = sm(0, 0.5, tAnim) * (1 - sm(0.7, 1, tAnim)); flex *= k; addD *= k; rotD *= k; }
    // risk: posterior approach: flexion past 90°, adduction past the midline, internal rotation; anterior: extension, external rotation
    const over = ap === 'posterior'
      ? { a: Math.max(0, flex - 90), b: Math.max(0, addD), c: Math.max(0, rotD) }
      : { a: Math.max(0, -flex), b: Math.max(0, addD), c: Math.max(0, -rotD) };
    const risk = clamp((over.a / 25) + (over.b / 20) + (over.c / 25) + (over.a > 0 && (over.b > 0 || over.c > 0) ? 0.4 : 0), 0, 1.5);
    const slipM = Math.min(0.012, Math.max(0, risk - 0.6) * 0.02);
    const slip = ap === 'posterior' ? V(0, 0, -slipM) : V(0, 0, slipM);
    const P = pose(flex, addD, rotD, Math.max(0, knee * (tAnim !== undefined ? sm(0, 0.5, tAnim) * (1 - sm(0.7, 1, tAnim)) : 1)), 0, slip);

    pHead.visible = pStem.visible = pCup.visible = true;
    pHead.position.set(0, 0, 0);
    const neckDir = troch.clone().setY(-0.06).normalize();
    pStem.position.copy(neckDir.clone().multiplyScalar(0.03).add(V(0, -0.06, 0)));
    pCup.rotation.set(Math.PI / 2 + 0.6, 0, 0.3);
    names[0].set(V(0, 0.03, 0.03), 'Cup in the acetabulum (prosthesis, drawn simply)', true);
    names[1].set(V(0.0, -0.02, -0.03), 'Prosthetic femoral head on its stem', true);
    names[2].set(V(0.02, 0.08, 0.02), 'Hip bone', true);
    names[3].set(P.inThigh(V(-0.02, -0.22, 0.0)), 'Femur', true);
    names[4].set(V(-0.06, -0.02, -0.06), ap === 'posterior' ? 'Back of the capsule and short external rotators: cut and repaired (posterior approach)' : 'Front of the capsule: opened (anterior approach)', true);
    if (show && risk > 0.6) tags.b.set(V(0, -0.02, ap === 'posterior' ? -0.08 : 0.08), `The head can lever out ${ap === 'posterior' ? 'backwards' : 'forwards'} (dislocation)`, true);
    const lim = ap === 'posterior' ? 'Hip flexion not past 90°, no crossing the legs (adduction past the midline), no turning the knee and foot in (internal rotation)' : 'No hip extension past neutral with the foot turned out (external rotation); no crossing the legs';
    r.push({ label: 'Approach', value: ap === 'posterior' ? 'Posterior (the commonest): the back of the hip was opened' : 'Anterior: the front of the hip was opened' });
    r.push({ label: 'Task', value: T.name });
    r.push({ label: 'Hip angles', value: `Flexion ${Math.round(flex)}°, ${addD >= 0 ? 'adduction' : 'abduction'} ${Math.abs(Math.round(addD))}°, ${rotD >= 0 ? 'internal' : 'external'} rotation ${Math.abs(Math.round(rotD))}°` });
    r.push({ label: 'Precautions for this approach', value: lim });
    r.push({ label: 'Risk with this task', value: show ? (risk > 0.6 ? 'High: breaks the precautions' : risk > 0.2 ? 'Some: close to the limits' : 'Safe within the precautions') : 'Reveal to see', tone: show ? (risk > 0.6 ? 'bad' : risk > 0.2 ? 'warn' : 'ok') : undefined, bar: show ? { share: Math.min(1, risk), color: risk > 0.6 ? '#dc2626' : '#16a34a' } : undefined });
    r.push({ label: 'Evidence', value: 'Dislocation is now uncommon (about 1–2%), and several trials found no extra dislocations when strict precautions were relaxed; many units now give tailored advice (Smith et al. 2016). Follow the surgeon\'s protocol' });
  }

  // ---------------- knee replacement ----------------
  const NEED: [string, number][] = [['Walking on the level', 65], ['Climbing stairs', 85], ['Going down stairs', 90], ['Rising from a standard chair', 95], ['Tying a shoe', 105], ['Getting in and out of a bath', 135]];
  function tkr(r: Readout[], show: boolean) {
    let knee = clamp(num('knee', 90), 0, 140);
    const lag = clamp(num('lag', 0), 0, 30);
    if (tAnim !== undefined) knee = lag + (knee - lag) * (0.5 - 0.5 * Math.cos(tAnim * Math.PI * 2));
    const P = pose(0, 0, 0, knee);
    fComp.visible = tTray.visible = true;
    fComp.position.copy(axP).add(V(0, 0.005, 0.005));
    fComp.rotation.set(0, Math.PI / 2, -0.4);
    tTray.position.copy(kneeC).add(V(0, -0.03, 0.0));
    const kc = kneeC.clone();
    const an = P.inLeg(ankle);
    arcs[0].set(kc, V(0, -1, 0), an.clone().sub(kc), 0.07, show ? `Knee flexion ${Math.round(knee)}°` : 'Knee flexion', true);
    names[0].set(kc.clone().add(V(0.03, 0.03, 0.03)), 'Femoral component (prosthesis, drawn simply)', true);
    names[1].set(P.inLeg(kneeC.clone().add(V(0.03, -0.035, 0))), 'Tibial tray (prosthesis, drawn simply)', true);
    names[2].set(V(0, -0.2, 0.05), 'Quadriceps (not drawn): straighten the knee', true);
    names[3].set(V(-0.03, -0.2, -0.04), 'Femur', true);
    names[4].set(an.clone().lerp(kc, 0.4), 'Tibia', true);
    const ok = NEED.filter(([, a]) => knee >= a).map(([n]) => n);
    const no = NEED.filter(([, a]) => knee < a).map(([n, a]) => `${n} (${a}°)`);
    r.push({ label: 'Knee flexion reached', value: `${Math.round(knee)}°` });
    r.push({ label: 'Tasks this allows', value: show ? (ok.join(', ') || 'None yet') : 'Reveal to see', tone: 'ok' });
    r.push({ label: 'Tasks still out of reach (flexion each needs)', value: show ? (no.join(', ') || 'None') : 'Reveal to see', tone: no.length ? 'warn' : 'ok' });
    r.push({ label: 'Extension lag', value: lag > 0 ? `${lag}°: the knee can be straightened by the therapist but the quadriceps cannot straighten it fully` : 'None: the quadriceps straighten the knee fully' , tone: lag > 5 ? 'warn' : 'ok' });
    r.push({ label: 'Goals after surgery', value: 'Full extension early (a knee that stays bent makes the quadriceps work all the time in standing) and at least about 90° flexion by six weeks, 110° or more later' });
    r.push({ label: 'Flexion each task needs', value: 'Typical values (Rowe et al. 2000)', curve: { title: 'Knee flexion needed for daily tasks, against the flexion reached', x: 'Task (in order)', y: 'Knee flexion (°)', xMin: 0, xMax: NEED.length - 1, yMin: 0, yMax: 140, series: [{ label: 'Needed', color: '#0d9488', points: NEED.map(([, a], i) => [i, a] as [number, number]) }, { label: 'Reached', color: '#dc2626', points: [[0, knee], [NEED.length - 1, knee]], dashed: true }] } });
  }

  // ---------------- developmental dysplasia of the hip ----------------
  function ddh(r: Readout[], show: boolean) {
    const test = String(values.test || 'barlow');
    const dys = clamp(num('dysplasia', 35), 15, 45); // acetabular index, degrees (teaching control)
    const unstable = clamp((dys - 25) / 15, 0, 1);
    const ph = tAnim !== undefined ? tAnim : 1;
    let addD = 0, slip = V(), flex = 90, knee = 100;
    if (test === 'barlow') { addD = 15 * sm(0, 0.5, ph); slip = V(0.0, 0, -0.02 * unstable * sm(0.4, 0.8, ph)); }
    else if (test === 'ortolani') { addD = -15 - 55 * sm(0, 0.7, ph); slip = V(0, 0, -0.02 * unstable * (1 - sm(0.55, 0.75, ph))); }
    else { flex = 100; addD = -45; knee = 90; }
    const P = pose(flex, addD, 0, knee, 0, slip);
    names[0].set(V(0.02, 0.07, 0.03), 'Hip bone: socket (acetabulum)', true);
    names[1].set(V(-0.03, -0.02, -0.02), 'Head of the femur', true);
    names[2].set(P.inThigh(V(-0.02, -0.22, 0)), 'Femur (knee bent)', true);
    if (test !== 'pavlik') tags.c.set(P.inThigh(kneeC.clone().add(V(-0.04, 0, 0))), test === 'barlow' ? 'Examiner: brings the thigh in and pushes gently backwards' : 'Examiner: lifts the greater trochanter and takes the thigh out', true);
    if (show && slip.length() > 0.008) tags.b.set(V(0, -0.02, -0.07), test === 'barlow' ? 'Head slips out backwards over the rim: Barlow positive' : 'Head still out: it slides back in with a "clunk" as the thigh abducts', true);
    if (show && test === 'ortolani' && ph > 0.75 && unstable > 0) tags.b.set(V(0, -0.02, -0.07), 'Head back in the socket: Ortolani positive (clunk)', true);
    r.push({ label: 'Test', value: test === 'barlow' ? 'Barlow: hip and knee bent 90°, adduct and push gently back; a dislocatable hip slips out' : test === 'ortolani' ? 'Ortolani: from the same position, abduct and lift the greater trochanter; a dislocated hip slides back in with a clunk' : 'Pavlik harness position: hips flexed about 100° and abducted 40–50°, which holds the head in the socket so it can deepen' });
    r.push({ label: 'Acetabular index (how steep the socket roof is; a teaching control)', value: `${Math.round(dys)}°: ${dys > 30 ? 'shallow socket (dysplasia)' : 'within the usual newborn range (under about 30°)'}`, tone: dys > 30 ? 'warn' : 'ok' });
    r.push({ label: 'Result', value: show ? (test === 'pavlik' ? 'Head held in the socket' : unstable > 0 ? (test === 'barlow' ? 'Positive: the hip can be dislocated' : 'Positive: the dislocated hip reduces') : 'Negative: the hip is stable') : 'Reveal to see', tone: show && unstable > 0 && test !== 'pavlik' ? 'bad' : 'ok' });
    r.push({ label: 'Note on the model', value: 'Adult bones show the movement; a newborn hip is mostly cartilage, and the tests are only reliable in the first months. Ultrasound is used under about 4–6 months, X-ray after' });
    r.push({ label: 'Risk factors', value: 'Breech position, a family history, first-born girls; screen every newborn, and avoid tight swaddling with the legs straight and together (Shaw et al. 2016)' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'thr') thr(r, show);
    else if (mode === 'tkr') tkr(r, show);
    else if (mode === 'ddh') ddh(r, show);
    else oa(r, show);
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
      tAnim = t > 0 ? fract(t / 5) : undefined;
      update();
    },
    readouts: () => out,
  };
}
