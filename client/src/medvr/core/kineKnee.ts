// The knee on real bones (Z-Anatomy femur, tibia, fibula, patella and menisci), for:
//  - roll and slide (concave on convex, convex on concave), as in Stage 52;
//  - the screw-home (locking) rotation near full extension, and unlocking;
//  - the ligaments (ACL, PCL, medial and lateral collateral ligaments, posterior capsule, iliotibial band), drawn
//    between their attachment areas on the Z-Anatomy ligaments, each fibre redrawn as the bones move, with its length
//    change from the anatomical position measured on screen;
//  - ligament tests (Lachman, anterior and posterior drawer, valgus and varus stress, pivot shift) and instability
//    when standing, with a ligament torn or intact;
//  - end-feels: what the examiner feels at the end of a movement.
// Flexion turns about the axis through the centres of the two posterior condyles, with the lateral femoral condyle
// moving back on the tibia (about 15 mm by 120 degrees) while the medial contact stays nearly in place (Freeman and
// Pinskerova 2005), so the tibia turns inwards as the knee bends. Either bone can move.
// The test displacements (millimetres of translation or opening) are teaching values set to match the published
// grading bands; they are not measured on these bones. The ligament lengths are measured on these bones.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout, ReadoutCurve } from './types';
import { AXIS, D2R, FIXED, LOST, MOVING, ROLL, SLIDE, Trail, V, V3, clamp01, dot, line, liveArrow, mm, seeThrough, setLine, sm, tag } from './kineJointParts';
import { LigamentSet, type LigamentFile } from './kineLigaments';
import { nameTag } from './kineMarks';

export const KNEE_LIGS: Record<string, string> = {
  acl: 'Anterior cruciate ligament',
  pcl: 'Posterior cruciate ligament',
  mcl: 'Medial collateral ligament',
  'mcl-deep': 'Medial collateral ligament (deep part)',
  lcl: 'Lateral collateral ligament',
  opl: 'Posterior capsule (oblique popliteal ligament)',
  capsule: 'Capsule',
  itb: 'Iliotibial band',
};
const SHORT: Record<string, string> = { acl: 'ACL (anterior cruciate ligament)', pcl: 'PCL (posterior cruciate ligament)', mcl: 'MCL (medial collateral ligament)', lcl: 'LCL (lateral collateral ligament)', opl: 'Posterior capsule', itb: 'Iliotibial band' };

export type Injury = 'intact' | 'acl' | 'pcl' | 'mcl' | 'lcl' | 'acl-mcl';
const TORN: Record<string, string[]> = { intact: [], acl: ['acl'], pcl: ['pcl'], mcl: ['mcl', 'mcl-deep'], lcl: ['lcl'], 'acl-mcl': ['acl', 'mcl', 'mcl-deep'] };
const INJURY_WORDS: Record<string, string> = { intact: 'All ligaments intact', acl: 'ACL torn', pcl: 'PCL torn', mcl: 'MCL torn', lcl: 'LCL torn', 'acl-mcl': 'ACL and MCL torn' };

/** Translation or opening in millimetres at the full examiner's force (about 130 N), by test and injury. */
const LAX: Record<string, Record<string, number>> = {
  lachman: { intact: 5, acl: 13, pcl: 5, mcl: 6, lcl: 5.5, 'acl-mcl': 16 },
  'ant-drawer': { intact: 4, acl: 9, pcl: 4, mcl: 4.5, lcl: 4.5, 'acl-mcl': 13 },
  'post-drawer': { intact: 3, acl: 3, pcl: 13, mcl: 3.5, lcl: 4, 'acl-mcl': 3.5 },
  valgus30: { intact: 2, acl: 2.5, pcl: 3, mcl: 13, lcl: 2, 'acl-mcl': 15 },
  valgus0: { intact: 1, acl: 1.5, pcl: 2, mcl: 4, lcl: 1, 'acl-mcl': 9 },
  varus30: { intact: 2, acl: 2.5, pcl: 3, mcl: 2, lcl: 13, 'acl-mcl': 2.5 },
  varus0: { intact: 1, acl: 1.5, pcl: 2, mcl: 1, lcl: 4, 'acl-mcl': 1.5 },
};
const PRIMARY: Record<string, string> = { lachman: 'acl', 'ant-drawer': 'acl', 'post-drawer': 'pcl', valgus: 'mcl', varus: 'lcl', pivot: 'acl' };
const TEST_WORDS: Record<string, string> = {
  lachman: 'Lachman test', 'ant-drawer': 'Anterior drawer test', 'post-drawer': 'Posterior drawer test', valgus: 'Valgus stress test', varus: 'Varus stress test', pivot: 'Pivot shift test', stance: 'Standing and turning',
};
const ACCURACY: Record<string, string> = {
  lachman: 'Sensitivity 85%, specificity 94% (pooled)',
  'ant-drawer': 'Long-standing tears: sensitivity 92%, specificity 91%; much lower soon after injury',
  pivot: 'Sensitivity 24%, specificity 98% (pooled): a positive test strongly suggests a tear',
};

/** Posterior sag of the tibia at rest with the PCL torn (mm), by knee angle: about 8 mm at 90 degrees. */
const sagAt = (deg: number) => 8 * sm(10, 90, deg);
/** Load against displacement: a firm end point stiffens early; a torn primary restraint gives a long, soft curve. */
const travel = (f: number, firm: boolean) => (firm ? 1 - Math.pow(1 - f, 3) : 1 - Math.pow(1 - f, 1.4));

const ikdc = (d: number) => (d <= 2 ? 'Normal (0–2 mm)' : d <= 5 ? 'Nearly normal (3–5 mm)' : d <= 10 ? 'Abnormal (6–10 mm)' : 'Severely abnormal (over 10 mm)');
const gradeOpen = (d: number) => (d < 1 ? 'No extra opening' : d < 5 ? 'Grade I (under 5 mm)' : d <= 10 ? 'Grade II (5–10 mm)' : 'Grade III (over 10 mm)');

// ---- end-feels (the examiner moves the tibia to the end of range and feels the stop) ----
interface Feel {
  dir: 'ext' | 'flex';
  start: number;
  stop: number;
  over: number;
  normal: boolean;
  label: string;
  felt: string;
  where: string;
  pain?: boolean;
}
export const FEELS: Record<string, Feel> = {
  firm: { dir: 'ext', start: 35, stop: 0, over: 3, normal: true, label: 'Firm (tissue stretch)', felt: 'A firm stop with a little give as the capsule and ligaments tighten', where: 'Normal at knee extension (also hip rotation, ankle dorsiflexion)' },
  soft: { dir: 'flex', start: 95, stop: 135, over: 6, normal: true, label: 'Soft (soft-tissue approximation)', felt: 'A gradual, yielding stop as the calf presses on the thigh', where: 'Normal at knee flexion (also elbow flexion)' },
  hard: { dir: 'ext', start: 45, stop: 12, over: 0, normal: false, label: 'Hard (bone on bone)', felt: 'An abrupt, unyielding stop before the normal end of range', where: 'Abnormal here: e.g. osteophytes in osteoarthritis. Normal only where bone meets bone, as at elbow extension' },
  capsular: { dir: 'ext', start: 45, stop: 8, over: 1.5, normal: false, label: 'Capsular, early (hardened)', felt: 'Like the firm stop but earlier in the range and harder, with little give', where: 'Abnormal: a stiff or thickened capsule, e.g. chronic arthritis' },
  springy: { dir: 'ext', start: 45, stop: 15, over: 4, normal: false, label: 'Springy block', felt: 'A rubbery stop short of full extension; the knee bounces back when pushed', where: 'Abnormal: something inside the joint blocks it, e.g. a displaced meniscal tear' },
  spasm: { dir: 'ext', start: 70, stop: 38, over: 0, normal: false, pain: true, label: 'Muscle spasm', felt: 'A sudden, vibrant stop with pain as muscles contract to protect the joint', where: 'Abnormal: e.g. acute injury or inflammation' },
  empty: { dir: 'ext', start: 70, stop: 32, over: 0, normal: false, pain: true, label: 'Empty', felt: 'The patient asks to stop because of pain before any resistance is felt', where: 'Abnormal: e.g. acute bursitis, an abscess or a tumour; a warning sign' },
};
/** Resistance felt (0 to 1) at p degrees into the range from the start (range = |stop - start|). */
function resistance(key: string, f: Feel, p: number) {
  const r = Math.abs(f.stop - f.start);
  const x = p / r; // 1 at the end of range
  switch (key) {
    case 'soft':
      return x < 0.45 ? 0 : x <= 1 ? 0.65 * sm(0.45, 1, x) : 0.65 + 0.35 * clamp01((p - r) / f.over);
    case 'firm':
      return x < 0.7 ? 0 : x <= 1 ? 0.55 * Math.pow(sm(0.7, 1, x), 1.6) : 0.55 + 0.45 * Math.pow(clamp01((p - r) / f.over), 0.7);
    case 'hard':
      return x < 0.96 ? 0 : sm(0.96, 1, x);
    case 'capsular':
      return x < 0.75 ? 0 : x <= 1 ? 0.75 * sm(0.75, 1, x) : 0.75 + 0.25 * clamp01((p - r) / f.over);
    case 'springy':
      return x < 0.8 ? 0 : x <= 1 ? 0.5 * sm(0.8, 1, x) : 0.5 + 0.25 * Math.sin(clamp01((p - r) / f.over) * Math.PI * 0.5);
    case 'spasm':
      return x < 0.88 ? 0.02 : sm(0.88, 1, x);
    default: // empty: no resistance; pain stops the movement
      return 0.03;
  }
}

export function buildKnee(parts: Map<string, THREE.Mesh>, info: Record<string, any>, ligs?: LigamentFile, preset: PlayValues = {}): BuiltAsset {
  const root = new THREE.Group();
  const femurG = new THREE.Group();
  const tibiaG = new THREE.Group();
  const patG = new THREE.Group(); // in the femur's frame
  femurG.add(patG);
  root.add(femurG, tibiaG);
  const femurMeshes: THREE.Mesh[] = [];
  const tibiaMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (name === 'femur') {
      femurG.add(m);
      femurMeshes.push(m);
    } else if (name === 'patella') patG.add(m);
    else {
      tibiaG.add(m);
      if (name === 'tibia' || name === 'fibula') tibiaMeshes.push(m);
    }
  }
  // a faint copy of the tibia and fibula: where the movement would end in a normal knee (capsular patterns)
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.16, depthWrite: false });
  const ghostG = new THREE.Group();
  for (const m of tibiaMeshes) {
    const g = new THREE.Mesh(m.geometry, ghostMat);
    g.position.copy(m.position);
    g.quaternion.copy(m.quaternion);
    g.scale.copy(m.scale);
    ghostG.add(g);
  }
  ghostG.matrixAutoUpdate = false;
  ghostG.visible = false;
  root.add(ghostG);

  const axis = V3(info.flexion_axis).normalize(); // points medially
  const med = info.medial_condyle, lat = info.lateral_condyle;
  const cMed = V3(med.centre), cLat = V3(lat.centre);
  const rMed: number = med.radius, rLat: number = lat.radius;
  const sep = cMed.distanceTo(cLat);
  const restMed = V3(info.medial_plateau.contact_rest), restLat = V3(info.lateral_plateau.contact_rest);
  const backMed = restMed.z - info.medial_plateau.posterior_z; // room behind the contact on each plateau
  const backLat = restLat.z - info.lateral_plateau.posterior_z;
  const tub = V3(info.tibial_tuberosity), pole = V3(info.patella_inferior_pole);
  const troch = info.trochlea_centre ? V3(info.trochlea_centre) : V();
  const tendon = tub.distanceTo(pole);
  const ROLLBACK = 0.015; // lateral condyle, by 120 degrees (Freeman and Pinskerova 2005)
  const plateauW = restMed.x - restLat.x; // between the two contacts
  // screw-home: the tibia turns outwards by about 10 degrees over the last 30 degrees of extension (the rollback
  // supplies part of it; the rest is added here near extension)
  const SCREW = 10 * D2R - Math.atan2(ROLLBACK * 0.25, sep);
  const TURN30 = 10; // degrees of inward turn of the tibia at 30 degrees with the screw-home on

  const dMed = dot(MOVING), dLat = dot(MOVING); // on the femur
  const tMed = dot(FIXED, 0.0019), tLat = dot(FIXED, 0.0019); // on the tibia
  const trMed = new Trail(FIXED), trLat = new Trail(FIXED);
  const fMedTrail = new Trail(MOVING), fLatTrail = new Trail(MOVING);
  femurG.add(dMed, dLat, fMedTrail.mesh, fLatTrail.mesh);
  tibiaG.add(tMed, tLat, trMed.mesh, trLat.mesh);
  const axisLine = line(AXIS);
  femurG.add(axisLine);
  setLine(axisLine, axis.clone().multiplyScalar(-0.05), axis.clone().multiplyScalar(0.05));
  const rollM = liveArrow('roll-m', ROLL, 0.018), slideM = liveArrow('slide-m', SLIDE, 0.018);
  const rollL = liveArrow('roll-l', ROLL, 0.018), slideL = liveArrow('slide-l', SLIDE, 0.018);
  const forceA = liveArrow('force', '#ea580c', 0.032);
  const turnA = liveArrow('turn', AXIS, 0.02);
  const axisTag = tag(AXIS, 'measure', 'Flexion axis (purple line)'), warnTag = tag(LOST), noteTag = tag('#0f766e');
  root.add(rollM.object, slideM.object, rollL.object, slideL.object, forceA.object, turnA.object, axisTag.object, warnTag.object, noteTag.object);
  const ligSet = ligs ? new LigamentSet(ligs, KNEE_LIGS, { femur: femurG, tibia: tibiaG }) : undefined;
  if (ligSet) root.add(ligSet.group);
  const ligTags = ['acl', 'pcl', 'mcl', 'lcl', 'opl', 'itb'].map((k) => ({ key: k, t: tag('#475569', 'name') }));
  for (const lt of ligTags) root.add(lt.t.object);
  // stage 58d: the bones and the condyles named on the model (names stay while a question is open)
  const nFem = nameTag(), nTib = nameTag(), nFib = nameTag(), nMedC = nameTag('#0d9488'), nLatC = nameTag('#0d9488'), nPat = nameTag();
  femurG.add(nFem.object, nMedC.object, nLatC.object);
  patG.add(nPat.object);
  tibiaG.add(nTib.object, nFib.object);
  nFem.set(cMed.clone().lerp(cLat, 0.5).add(V(0, 0.07, -0.005)), 'Femur');
  nMedC.set(cMed.clone().add(V(0.012, -0.004, -0.012)), 'Medial femoral condyle');
  nLatC.set(cLat.clone().add(V(-0.012, -0.004, -0.012)), 'Lateral femoral condyle');
  nTib.set(restMed.clone().lerp(restLat, 0.5).add(V(0, -0.065, 0.005)), 'Tibia');
  nFib.set(restLat.clone().add(V(-0.012, -0.045, -0.025)), 'Fibula');
  const nLine = nameTag('#94a3b8');
  tibiaG.add(nLine.object);
  nLine.set(restMed.clone().add(V(0.012, 0.001, 0.014)), 'Joint line (the menisci sit here; not drawn)');
  const nQuad = nameTag('#64748b');
  femurG.add(nQuad.object);
  nQuad.set(cMed.clone().lerp(cLat, 0.5).add(V(0, 0.09, 0.045)), 'Quadriceps (front of the thigh; not drawn): they lock the knee straight');
  if (info.patella_centre) nPat.set(V3(info.patella_centre).add(V(0, 0, 0.008)), 'Patella');
  const labels = [rollM.object, slideM.object, rollL.object, slideL.object, forceA.object, turnA.object, axisTag.object, warnTag.object, noteTag.object, ...ligTags.map((l) => l.t.object), nFem.object, nTib.object, nFib.object, nMedC.object, nLatC.object, nPat.object, nLine.object, nQuad.object];

  let values: PlayValues = { mover: 'tibia', angle: 0, slide: true, through: true, patella: false, ...preset };
  let pathology = false;
  let out: Readout[] = [];
  let shownAngle = 0;
  let animPull: number | undefined; // while playing a test: the examiner's force or push (0 to 1)

  /** The tibia in the femur's frame at a flexion angle, plus any test displacement. */
  function tibiaPose(th: number, lost: boolean, extra?: { ap?: number; valgus?: number; varus?: number; lateralFwd?: number }) {
    const k = Math.min(1, Math.max(0, th / (120 * D2R)));
    const dm = lost ? rMed * th : 0; // how far the contact has moved back on each plateau
    const dl = lost ? rLat * th : ROLLBACK * k;
    const m = new THREE.Matrix4();
    let turn = Math.atan2(dl - dm, sep); // tibial internal rotation (lateral side forwards relative to the femur)
    if (values.screw === true && !lost) turn += SCREW * sm(0, 30 * D2R, th);
    const pivot = cMed.clone();
    const tz = new THREE.Matrix4().makeTranslation(0, 0, dm);
    const rot = new THREE.Matrix4().makeTranslation(pivot.x, 0, pivot.z).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, 0, -pivot.z));
    const flex = new THREE.Matrix4().makeRotationAxis(axis, th);
    m.multiply(flex).multiply(rot).multiply(tz);
    if (extra) {
      // in the tibia's own frame: forwards translation, opening on one side (hinged on the other), lateral side forwards
      if (extra.ap) m.multiply(new THREE.Matrix4().makeTranslation(0, 0, extra.ap));
      const hinge = (p: THREE.Vector3, a: number) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      if (extra.valgus) m.multiply(hinge(restLat, -Math.asin(Math.min(0.5, extra.valgus / plateauW))));
      if (extra.varus) m.multiply(hinge(restMed, Math.asin(Math.min(0.5, extra.varus / plateauW))));
      if (extra.lateralFwd) {
        const b = Math.asin(Math.min(0.5, extra.lateralFwd / plateauW));
        m.multiply(new THREE.Matrix4().makeTranslation(restMed.x, 0, restMed.z).multiply(new THREE.Matrix4().makeRotationY(b)).multiply(new THREE.Matrix4().makeTranslation(-restMed.x, 0, -restMed.z)));
      }
    }
    return { m, dm, dl, turn };
  }

  const torn = () => new Set(TORN[String(values.injury || 'intact')] ?? []);

  function setFrames(m: THREE.Matrix4, femurMoves: boolean) {
    if (femurMoves) {
      tibiaG.matrix.identity();
      femurG.matrix.copy(m.clone().invert());
    } else {
      femurG.matrix.identity();
      tibiaG.matrix.copy(m);
    }
    for (const g of [femurG, tibiaG]) {
      g.matrixAutoUpdate = false;
      g.matrixWorldNeedsUpdate = true;
    }
  }

  function patella(m: THREE.Matrix4, th: number) {
    const tubNow = tub.clone().applyMatrix4(m);
    let lo = 0, hi = th * 1.3 + 0.01;
    const f = (a: number) => pole.clone().sub(troch).applyAxisAngle(axis, a).add(troch).distanceTo(tubNow) - tendon;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) > 0) lo = mid;
      else hi = mid;
    }
    const pa = (lo + hi) / 2;
    patG.quaternion.setFromAxisAngle(axis, pa);
    patG.position.copy(troch).sub(troch.clone().applyAxisAngle(axis, pa));
    return pa;
  }

  function common(m: THREE.Matrix4, th: number, femurMoves: boolean) {
    setFrames(m, femurMoves);
    seeThrough(femurMeshes, values.through === true, 0.35);
    patG.visible = values.patella === true;
    const pa = patella(m, th);
    // ghost: the normal end of the movement
    ghostG.visible = values.ghostOn === true && values.hideAnswer !== true && !femurMoves;
    if (ghostG.visible) {
      ghostG.matrix.copy(tibiaPose(Number(values.ghostAngle || 0) * D2R, false).m);
      ghostG.matrixWorldNeedsUpdate = true;
    }
    // ligaments
    const showLigs = values.ligs === true && values.hideAnswer !== true;
    const tr = torn();
    // the main ligaments; the capsule and deep MCL only when asked for, the iliotibial band in the pivot shift
    const only = new Set(['acl', 'pcl', 'mcl', 'lcl', 'opl', ...(values.capsule === true ? ['capsule', 'mcl-deep'] : []), ...(values.itb === true ? ['itb'] : [])]);
    ligSet?.update(showLigs, tr, only);
    for (const lt of ligTags) {
      const at = ligSet?.middle(lt.key);
      const st = ligSet?.stats(lt.key);
      const text = !st ? '' : tr.has(lt.key) ? `${SHORT[lt.key]}: torn` : `${SHORT[lt.key]} ${st.mean >= 0 ? '+' : '−'}${Math.abs(st.mean).toFixed(0)} mm`;
      lt.t.set(at ?? V(), text, showLigs && Boolean(at) && values.ligLabels !== false && only.has(lt.key));
    }
    return pa;
  }

  const toWorldFn = (m: THREE.Matrix4, femurMoves: boolean) => (p: THREE.Vector3) => (femurMoves ? p.clone() : p.clone().applyMatrix4(m));

  function hideArrows() {
    for (const a of [rollM, slideM, rollL, slideL]) a.set(V(), V(), '', false);
    axisTag.set(V(), '', false);
    turnA.set(V(), V(), '', false);
  }
  function hideMarks(hidden: boolean) {
    for (const o of [dMed, dLat, tMed, tLat, trMed.mesh, trLat.mesh, fMedTrail.mesh, fLatTrail.mesh]) o.visible = !hidden;
  }

  // ------------------------------------------------------------ roll and slide (and screw-home)
  function poseArthro(angleDeg: number) {
    const th = Math.max(0, angleDeg) * D2R;
    const lost = values.slide === false || pathology;
    let { m, dm, dl, turn } = tibiaPose(th, lost);
    let offMed = false, offLat = false;
    if (lost) {
      offMed = dm > backMed;
      offLat = dl > backLat;
      if (offMed || offLat) {
        const lim = Math.min((backMed + 0.003) / rMed, (backLat + 0.003) / rLat);
        if (th > lim) ({ m, dm, dl, turn } = tibiaPose(lim, true));
      }
    }
    const femurMoves = values.mover === 'femur';
    const pa = common(m, th, femurMoves);
    forceA.set(V(), V(), '', false);

    tMed.position.copy(restMed).add(V(0, 0, -dm));
    tLat.position.copy(restLat).add(V(0, 0, -dl));
    trMed.set(dm > 0.0004 ? Array.from({ length: 16 }, (_, i) => restMed.clone().add(V(0, 0, (-dm * i) / 15))) : []);
    trLat.set(dl > 0.0004 ? Array.from({ length: 16 }, (_, i) => restLat.clone().add(V(0, 0, (-dl * i) / 15))) : []);
    const condPt = (c: THREE.Vector3, r: number, a: number) => c.clone().add(V(0, -1, 0).applyAxisAngle(axis, a).multiplyScalar(r));
    dMed.position.copy(condPt(cMed, rMed, th));
    dLat.position.copy(condPt(cLat, rLat, th));
    const arc = (c: THREE.Vector3, r: number) => Array.from({ length: 24 }, (_, i) => condPt(c, r, (th * i) / 23));
    fMedTrail.set(th > 0.02 ? arc(cMed, rMed) : []);
    fLatTrail.set(th > 0.02 ? arc(cLat, rLat) : []);

    const arcMed = rMed * th, arcLat = rLat * th;
    const slideMed = Math.max(0, arcMed - dm), slideLat = Math.max(0, arcLat - dl);
    const hidden = values.hideAnswer === true;
    const moving = angleDeg > 1.5 && !hidden && values.arrows !== false;
    hideMarks(hidden || values.marks === false);
    const toWorld = toWorldFn(m, femurMoves);
    const tFwd = V(0, 0, 1).transformDirection(m);
    const back = femurMoves ? V(0, 0, -1) : tFwd.clone().multiplyScalar(-1);
    const fwd = back.clone().multiplyScalar(-1);
    const wMed = toWorld(tMed.position.clone()).add(V(0.004, 0, 0));
    const wLat = toWorld(tLat.position.clone()).add(V(-0.004, 0, 0));
    if (femurMoves) {
      rollM.set(wMed, back, `Medial: femur rolls back ${mm(dm)} mm`, moving && dm > 0.0005);
      slideM.set(wMed, fwd, `Medial: femur slides forwards ${mm(slideMed)} mm`, moving && !lost && slideMed > 0.0005);
      rollL.set(wLat, back, `Lateral: femur rolls back ${mm(dl)} mm`, moving && dl > 0.0005);
      slideL.set(wLat, fwd, `Lateral: femur slides forwards ${mm(slideLat)} mm`, moving && !lost && slideLat > 0.0005);
    } else {
      rollM.set(wMed, back, `Medial: tibia rolls back ${mm(dm)} mm`, moving && dm > 0.0005);
      slideM.set(wMed.clone().add(V(0, -0.005, 0)), back, `Medial: tibia slides back ${mm(slideMed)} mm`, moving && !lost && slideMed > 0.0005);
      rollL.set(wLat, back, `Lateral: tibia rolls back ${mm(dl)} mm`, moving && dl > 0.0005);
      slideL.set(wLat.clone().add(V(0, -0.005, 0)), back, `Lateral: tibia slides back ${mm(slideLat)} mm`, moving && !lost && slideLat > 0.0005);
    }
    const axisW = femurMoves ? axis.clone().multiplyScalar(0.05).applyMatrix4(m.clone().invert()) : axis.clone().multiplyScalar(0.05);
    axisTag.set(axisW, 'Flexion axis (through both condyle centres)', !hidden);
    warnTag.set(toWorld(offLat ? tLat.position.clone() : tMed.position.clone()).add(V(0, 0.004, -0.006)), 'The femur rolls off the back of the tibia', lost && (offMed || offLat) && !hidden);

    // screw-home: the turn arrow at the tibial tuberosity, and the locking note
    const screw = values.screw === true && !lost;
    const turnDeg = turn / D2R;
    const locked = screw && angleDeg < 1.5;
    if (screw && !hidden) {
      // relative to the femur, extension turns the tibia outwards: its lateral side moves backwards (shown at the
      // lateral plateau). With the foot on the ground the femur turns inwards instead: its lateral condyle moves forwards.
      const latW = toWorld(restLat.clone().add(V(-0.016, femurMoves ? 0.012 : -0.008, 0.01)));
      const dirW = femurMoves ? V(0, 0, 1) : V(0, 0, -1).transformDirection(m);
      turnA.set(latW, dirW,
        femurMoves ? `Femur turned inwards on the tibia: ${Math.round(TURN30 - turnDeg)}°` : `Tibia turned outwards: ${Math.round(TURN30 - turnDeg)}°`,
        angleDeg < 30);
      noteTag.set(toWorld(restMed.clone()).add(V(0.012, -0.012, 0)),
        locked ? 'Locked: close-packed' : angleDeg < 20 ? (femurMoves ? 'Unlocking: popliteus turns the femur outwards' : 'Unlocking: popliteus turns the tibia inwards') : '', angleDeg < 20);
    } else {
      turnA.set(V(), V(), '', false);
      noteTag.set(V(), '', false);
    }

    const r: Readout[] = [];
    r.push({ label: 'Knee flexion', value: `${Math.round(angleDeg)}°` });
    r.push({ label: 'Bone that moves', value: femurMoves ? 'Femur on a fixed tibia (e.g. squatting)' : 'Tibia on a fixed femur (e.g. kicking)' });
    if (screw) {
      r.push({ label: 'Tibia turned inwards relative to the femur', value: `${turnDeg.toFixed(0)}° (0° when straight)` });
      r.push({ label: 'Screw-home over the last 30° of extension', value: `The tibia turns outwards by ${TURN30}°` });
      r.push({ label: 'State', value: locked ? 'Locked (close-packed): surfaces congruent, ligaments taut' : angleDeg < 30 ? 'Locking or unlocking zone' : 'Unlocked: free to rotate', tone: locked ? 'ok' : undefined });
    }
    if (values.ligs !== true || values.screw !== true) {
      r.push({ label: 'Medial: contact moved back on the tibia', value: `${mm(dm)} mm`, tone: offMed ? 'bad' : undefined });
      r.push(lost ? { label: 'Medial: roll / slide', value: `${mm(dm)} / lost`, tone: 'bad' } : { label: 'Medial: roll / slide', value: `${mm(dm)} / ${mm(slideMed)} mm` });
      r.push({ label: 'Lateral: contact moved back on the tibia', value: `${mm(dl)} mm`, tone: offLat ? 'bad' : undefined });
      r.push(lost ? { label: 'Lateral: roll / slide', value: `${mm(dl)} / lost`, tone: 'bad' } : { label: 'Lateral: roll / slide', value: `${mm(dl)} / ${mm(slideLat)} mm` });
      if (!lost && !screw) r.push({ label: 'Tibia turned inwards (relative to the femur)', value: `${Math.round(turn / D2R)}°` });
    }
    if (lost) {
      r.push({ label: 'Femur rolls off the back of the lateral plateau at', value: `about ${Math.round(backLat / rLat / D2R)}°`, tone: 'warn' });
      r.push({ label: 'and off the medial plateau at', value: `about ${Math.round(backMed / rMed / D2R)}°`, tone: 'warn' });
    }
    if (values.ligs === true && ligSet) r.push(...ligSet.readouts(['acl', 'pcl', 'mcl', 'lcl', 'opl']));
    else r.push({ label: 'Condyle radius (fitted): medial / lateral', value: `${(rMed * 1000).toFixed(1)} / ${(rLat * 1000).toFixed(1)} mm` });
    if (values.patella === true) r.push({ label: 'Patella turned along the groove (simplified)', value: `${Math.round(pa / D2R)}°` });
    out = r;
  }

  // ------------------------------------------------------------ ligament tests and standing instability
  function poseTest(test: string) {
    const inj = String(values.injury || 'intact');
    const tr = torn();
    const f = animPull ?? clamp01(Number(values.pull ?? 100) / 100);
    const hidden = values.hideAnswer === true;
    const primary = PRIMARY[test];
    const firm = !tr.has(primary);
    let angleDeg = 0;
    const extra: { ap?: number; valgus?: number; varus?: number; lateralFwd?: number } = {};
    const r: Readout[] = [];
    let force: { at: THREE.Vector3; dir: THREE.Vector3; text: string } | undefined;
    let curve: ReadoutCurve | undefined;
    const series = (lax: number, isFirm: boolean, start = 0): [number, number][] => Array.from({ length: 21 }, (_, i) => [start + (lax - start) * travel(i / 20, isFirm), Math.round((i / 20) * 130)]);

    if (test === 'lachman' || test === 'ant-drawer' || test === 'post-drawer') {
      angleDeg = test === 'lachman' ? 25 : 90;
      const sag = tr.has('pcl') ? sagAt(angleDeg) : 0;
      const target = test === 'post-drawer' ? -LAX[test][inj] : LAX[test][inj];
      const normal = test === 'post-drawer' ? -LAX[test].intact : LAX[test].intact;
      const pos = -sag + (target + sag) * travel(f, firm);
      extra.ap = pos / 1000;
      const post = test === 'post-drawer';
      const fromNormal = Math.abs(pos);
      const moved = post ? fromNormal : Math.abs(pos + sag); // posterior drawer: graded from the normal position
      const diff = Math.max(0, moved - Math.abs(normal * travel(f, true)));
      r.push({ label: 'Test', value: `${TEST_WORDS[test]} at ${angleDeg}° of flexion` });
      r.push({ label: 'Knee', value: INJURY_WORDS[inj], tone: inj === 'intact' ? 'ok' : 'bad' });
      r.push({ label: test === 'post-drawer' ? 'Examiner pushes the tibia back' : 'Examiner pulls the tibia forwards', value: `about ${Math.round(f * 130)} N` });
      if (sag > 0) r.push({ label: 'Tibia sags back at rest (posterior sag)', value: `${sag.toFixed(0)} mm`, tone: 'warn' });
      r.push({ label: post ? 'Tibia behind its normal position' : 'Tibia moved forwards', value: `${moved.toFixed(1)} mm`, tone: diff > 5 ? 'bad' : diff > 2 ? 'warn' : 'ok' });
      if (sag > 0 && test !== 'post-drawer') r.push({ label: 'Of which: return from the sag', value: `${Math.min(moved, sag).toFixed(1)} mm (a false-positive forward drawer)`, tone: 'warn' });
      r.push({ label: 'Normal knee, same force', value: `${Math.abs(normal * travel(f, true)).toFixed(1)} mm` });
      r.push({ label: 'Side-to-side difference (IKDC)', value: f > 0.95 ? ikdc(Math.round(diff)) : `${diff.toFixed(1)} mm so far` , tone: diff > 5 ? 'bad' : diff > 2 ? 'warn' : 'ok' });
      r.push({ label: 'End point', value: firm ? 'Firm' : 'Soft or absent', tone: firm ? 'ok' : 'bad' });
      if (ACCURACY[test]) r.push({ label: 'Accuracy for an ACL tear', value: ACCURACY[test] });
      curve = {
        title: 'Force against translation of the tibia', x: test === 'post-drawer' ? 'Tibia back (mm)' : 'Tibia forwards (mm)', y: 'Force (N)', xMin: 0, xMax: 16, yMax: 130,
        series: [{ label: 'Normal knee', color: '#94a3b8', points: series(Math.abs(normal), true), dashed: true }, { label: 'This knee', color: firm ? '#16a34a' : '#dc2626', points: post ? series(Math.abs(target), firm, sag) : series(Math.abs(target) + sag, firm) }],
        at: [moved, Math.round(f * 130)],
      };
      const front = tub.clone().add(V(0, -0.008, 0.012));
      force = { at: front, dir: test === 'post-drawer' ? V(0, 0, -1) : V(0, 0, 1), text: test === 'post-drawer' ? 'Examiner pushes the tibia back' : 'Examiner pulls the tibia forwards' };
    } else if (test === 'valgus' || test === 'varus') {
      angleDeg = Number(values.at ?? 30) >= 15 ? 30 : 0;
      const key = `${test}${angleDeg}`;
      const lax = LAX[key][inj];
      const open = lax * travel(f, firm);
      if (test === 'valgus') extra.valgus = open / 1000;
      else extra.varus = open / 1000;
      const normal = LAX[key].intact;
      r.push({ label: 'Test', value: `${TEST_WORDS[test]} at ${angleDeg}° of flexion` });
      r.push({ label: 'Knee', value: INJURY_WORDS[inj], tone: inj === 'intact' ? 'ok' : 'bad' });
      r.push({ label: test === 'valgus' ? 'Medial joint line opens' : 'Lateral joint line opens', value: `${open.toFixed(1)} mm`, tone: open - normal > 4 ? 'bad' : open - normal > 2 ? 'warn' : 'ok' });
      r.push({ label: 'Normal knee, same force', value: `${(normal * travel(f, true)).toFixed(1)} mm` });
      const extraOpen = Math.max(0, open - normal * travel(f, true));
      r.push({ label: 'Extra opening compared with normal', value: `${extraOpen.toFixed(1)} mm` });
      r.push({ label: 'Grade (at 30°)', value: angleDeg === 30 ? (f > 0.95 ? gradeOpen(extraOpen) : 'Apply the full force') : 'Graded at 30°', tone: extraOpen > 10 ? 'bad' : extraOpen >= 5 ? 'warn' : undefined });
      r.push({ label: 'End point', value: firm ? 'Firm' : 'Soft or absent', tone: firm ? 'ok' : 'bad' });
      if (angleDeg === 0) r.push({ label: 'In full extension', value: open > 6 ? 'Opens widely: the cruciates or the posterior capsule are probably torn too' : 'Little opening: the cruciates and posterior capsule still hold it', tone: open > 6 ? 'bad' : 'ok' });
      r.push({ label: `Share of the restraint from the ${test === 'valgus' ? 'MCL' : 'LCL'}`, value: test === 'valgus' ? (angleDeg === 30 ? 'About 78% (at 25°)' : 'About 57% (at 5°)') : angleDeg === 30 ? 'About 69% (at 25°)' : 'About 55% (at 5°)' });
      curve = {
        title: 'Force against joint opening', x: 'Opening (mm)', y: 'Force (N)', xMin: 0, xMax: 16, yMax: 130,
        series: [{ label: 'Normal knee', color: '#94a3b8', points: series(normal, true), dashed: true }, { label: 'This knee', color: firm ? '#16a34a' : '#dc2626', points: series(lax, firm) }],
        at: [open, Math.round(f * 130)],
      };
      const side = test === 'valgus' ? restLat.clone().add(V(-0.022, -0.004, 0)) : restMed.clone().add(V(0.022, -0.004, 0));
      force = { at: side, dir: test === 'valgus' ? V(1, 0, 0) : V(-1, 0, 0), text: test === 'valgus' ? 'Valgus force at the knee' : 'Varus force at the knee' };
    } else if (test === 'pivot' || test === 'stance') {
      angleDeg = Number(values.angle ?? 0);
      const aclGone = tr.has('acl');
      const big = inj === 'acl-mcl' ? 10 : 8;
      const load = test === 'pivot' ? 'twist' : String(values.load || 'twist');
      const k = test === 'pivot' ? 1 : f;
      // anterior subluxation of the lateral tibial plateau near extension, reducing suddenly at about 30 to 40 degrees
      const subl = aclGone && (load === 'twist') ? big * k * (1 - sm(28, 38, angleDeg)) : 0;
      extra.lateralFwd = subl / 1000;
      if (test === 'stance') {
        if (aclGone && load === 'straight') extra.ap = (5 * k * (1 - sm(20, 45, angleDeg))) / 1000;
        if (tr.has('pcl')) extra.ap = (-(3 + 7 * sm(20, 90, angleDeg)) * (load === 'straight' ? k : 0.6 * k)) / 1000;
        if (tr.has('mcl') && (load === 'valgus' || load === 'twist')) extra.valgus = ((inj === 'acl-mcl' ? 9 : 7) * k * (0.5 + 0.5 * sm(0, 30, angleDeg))) / 1000;
        if (tr.has('lcl') && load === 'varus') extra.varus = (8 * k * (0.5 + 0.5 * sm(0, 30, angleDeg))) / 1000;
      }
      r.push({ label: 'Test', value: test === 'pivot' ? 'Pivot shift: valgus and internal rotation, the knee taken from straight into flexion' : 'Standing on the leg and loading it' });
      r.push({ label: 'Knee', value: INJURY_WORDS[inj], tone: inj === 'intact' ? 'ok' : 'bad' });
      r.push({ label: 'Knee flexion', value: `${Math.round(angleDeg)}°` });
      r.push({ label: 'Lateral tibial plateau forwards', value: `${subl.toFixed(1)} mm`, tone: subl > 3 ? 'bad' : 'ok' });
      if (test === 'pivot') {
        r.push({ label: 'What the examiner feels', value: !aclGone ? 'Nothing: smooth movement' : angleDeg < 28 ? 'The lateral tibia sits forwards (subluxed)' : angleDeg < 40 ? 'A sudden shift back (clunk) as it reduces' : 'Reduced', tone: aclGone && angleDeg >= 28 && angleDeg < 40 ? 'bad' : undefined });
        r.push({ label: 'Why it reduces', value: 'The iliotibial band passes behind the flexion axis at about 30–40° and pulls the tibia back' });
        r.push({ label: 'Accuracy for an ACL tear', value: ACCURACY.pivot });
        const pts: [number, number][] = Array.from({ length: 31 }, (_, i) => [i * 2, aclGone ? big * (1 - sm(28, 38, i * 2)) : 0]);
        curve = { title: 'Lateral tibial plateau forwards against knee flexion', x: 'Knee flexion (°)', y: 'Forwards (mm)', xMin: 0, xMax: 60, yMax: 12, series: [{ label: 'This knee', color: aclGone ? '#dc2626' : '#16a34a', points: pts }], at: [angleDeg, subl], marks: [{ x: 33, label: 'reduces' }] };
      } else {
        const what: string[] = [];
        let kind = 'Stable';
        if (subl > 2) { what.push('the lateral tibia shifts forwards on turning'); kind = 'Anterolateral rotatory instability (giving way on cutting)'; }
        if ((extra.ap ?? 0) > 0.002) { what.push('the tibia slides forwards'); kind = 'Anterior instability'; }
        if ((extra.ap ?? 0) < -0.002) { what.push('the tibia sags back, more as the knee bends'); kind = 'Posterior instability'; }
        if ((extra.valgus ?? 0) > 0.002) { what.push('the medial side opens'); kind = subl > 2 ? 'Anteromedial and anterolateral rotatory instability' : 'Medial (valgus) instability'; }
        if ((extra.varus ?? 0) > 0.002) { what.push('the lateral side opens (varus thrust)'); kind = 'Lateral (varus) instability'; }
        r.push({ label: 'What happens', value: what.length ? what.join('; ') : 'The knee stays congruent', tone: what.length ? 'bad' : 'ok' });
        r.push({ label: 'Type of instability', value: kind, tone: kind === 'Stable' ? 'ok' : 'bad' });
        r.push({ label: 'Load', value: ({ straight: 'Landing straight', valgus: 'Knee pushed inwards (valgus)', twist: 'Cutting: turning on the planted foot', varus: 'Knee pushed outwards (varus)' } as Record<string, string>)[load] ?? load });
      }
      force = undefined;
    }

    const th = angleDeg * D2R;
    const { m } = tibiaPose(th, false, extra);
    const femurMoves = test === 'stance';
    common(m, th, femurMoves);
    hideArrows();
    hideMarks(true);
    const toWorld = toWorldFn(m, femurMoves);
    if (force && !hidden && f > 0.02) forceA.set(toWorld(force.at).sub(force.dir.clone().multiplyScalar(0.034)), force.dir, force.text, true);
    else forceA.set(V(), V(), '', false);
    noteTag.set(toWorld(restLat.clone()).add(V(-0.02, -0.03, 0.01)), test === 'pivot' ? 'Valgus and internal rotation held by the examiner' : '', test === 'pivot' && !hidden);
    warnTag.set(V(), '', false);
    // the pivot shift is explained by the iliotibial band passing the flexion axis: show the axis
    if (test === 'pivot') axisTag.set(femurMoves ? axis.clone().multiplyScalar(0.05).applyMatrix4(m.clone().invert()) : axis.clone().multiplyScalar(0.05), 'Flexion axis (through both condyle centres)', !hidden);
    if (ligSet && values.ligs === true) r.push(...ligSet.readouts(test === 'pivot' || test === 'stance' ? ['acl', 'pcl', 'mcl', 'lcl'] : ['acl', 'pcl', 'mcl', 'lcl', 'opl'], tr));
    if (curve) r.push({ label: curve.title, value: '', curve });
    out = r;
    shownAngle = angleDeg;
  }

  // ------------------------------------------------------------ end-feels
  function poseFeel(key: string) {
    if (!FEELS[key]) key = 'firm';
    const fe = FEELS[key];
    const range = Math.abs(fe.stop - fe.start);
    const push = animPull ?? clamp01(Number(values.push ?? 100) / 100);
    const p = push * (range + fe.over);
    const sign = fe.dir === 'ext' ? -1 : 1;
    let angleDeg = fe.start + sign * p;
    // springy block: the knee bounces back off the block when pushed past it
    if (key === 'springy' && p > range) angleDeg -= sign * 0.35 * (p - range);
    const res = resistance(key, fe, p);
    const th = Math.max(0, angleDeg) * D2R;
    const { m } = tibiaPose(th, false);
    common(m, th, false);
    hideArrows();
    hideMarks(true);
    const hidden = values.hideAnswer === true;
    const toWorld = toWorldFn(m, false);
    // the examiner's hand at the front of the shin, pushing into the movement; the arrow grows with the resistance
    const shin = tub.clone().add(V(0, -0.06, 0.014));
    const into = V(0, 0, fe.dir === 'ext' ? 1 : -1).transformDirection(m);
    if (!hidden && push > 0.02) forceA.set(toWorld(shin).sub(into.clone().multiplyScalar(0.012 + 0.03 * res)), into, res < 0.08 ? 'Examiner moves the leg: no resistance yet' : `Resistance felt: ${res > 0.8 ? 'strong' : res > 0.45 ? 'moderate' : 'light'}`, true);
    else forceA.set(V(), V(), '', false);
    const painNow = fe.pain && p >= range * 0.92;
    noteTag.set(toWorld(restMed.clone()).add(V(0.02, 0.015, 0)), painNow ? 'Pain: the patient stops the movement' : '', Boolean(painNow) && !hidden);
    warnTag.set(V(), '', false);
    const pts: [number, number][] = Array.from({ length: 41 }, (_, i) => {
      const q = (i / 40) * (range + fe.over);
      return [Math.round(q * 10) / 10, Math.round(resistance(key, fe, q) * 100)];
    });
    const r: Readout[] = [];
    r.push({ label: 'Movement', value: fe.dir === 'ext' ? 'Knee extension (tibia moved by the examiner)' : 'Knee flexion (tibia moved by the examiner)' });
    r.push({ label: 'Knee flexion', value: `${Math.round(angleDeg)}°` });
    r.push({ label: 'End-feel', value: fe.label, tone: fe.normal ? 'ok' : 'bad' });
    r.push({ label: 'Normal or abnormal here', value: fe.normal ? 'Normal' : 'Abnormal', tone: fe.normal ? 'ok' : 'bad' });
    r.push({ label: 'Felt as', value: fe.felt });
    r.push({ label: 'Where', value: fe.where });
    if (!fe.normal && fe.dir === 'ext') r.push({ label: 'Extension lost', value: `${fe.stop}° short of straight`, tone: 'warn' });
    if (fe.pain) r.push({ label: 'Pain', value: painNow ? 'Yes, at the stop' : 'Rising', tone: painNow ? 'bad' : 'warn' });
    r.push({
      label: 'Resistance felt against the movement', value: '',
      curve: { title: 'Resistance felt against the movement', x: 'Degrees moved by the examiner', y: 'Resistance (%)', xMin: 0, xMax: Math.round(range + fe.over), yMax: 100, series: [{ label: fe.label, color: fe.normal ? '#16a34a' : '#dc2626', points: pts }], at: [Math.round(p * 10) / 10, Math.round(res * 100)], marks: [{ x: range, label: 'stop' }] },
    });
    out = r;
    shownAngle = angleDeg;
  }

  function pose(angleDeg: number) {
    const feel = String(values.feel || 'none');
    const test = String(values.test || 'none');
    if (feel !== 'none') return poseFeel(feel);
    if (test !== 'none') return poseTest(test);
    shownAngle = angleDeg;
    poseArthro(angleDeg);
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      animPull = undefined;
      pose(Number(values.angle) || 0);
    },
    setPathology(on) {
      pathology = on;
      pose(shownAngle);
    },
    animate(t) {
      const feel = String(values.feel || 'none');
      const test = String(values.test || 'none');
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      if (t <= 0) {
        animPull = undefined;
        return pose(Number(values.angle) || 0);
      }
      if (feel !== 'none') {
        animPull = k;
        return poseFeel(feel);
      }
      if (test === 'pivot' || test === 'stance') {
        animPull = undefined;
        const saved = values.angle;
        values = { ...values, angle: k * 60 };
        poseTest(test);
        values = { ...values, angle: saved };
        return;
      }
      if (test !== 'none') {
        animPull = k;
        return poseTest(test);
      }
      animPull = undefined;
      pose(k * (values.screw === true ? 60 : 110));
    },
    readouts: () => out,
  };
}
