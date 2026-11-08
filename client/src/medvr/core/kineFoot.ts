// The ankle and foot on real bones (Z-Anatomy lower tibia and fibula and every bone of the right foot;
// tools/medvr/za_stage55b.py). Origin = centre of the talar trochlea (as ankle.json). The chain:
//   leg (fixed) -> talus (ankle axis through the malleoli) -> calcaneus and the rest of the foot (subtalar axis from
//   the posterolateral calcaneus to the superomedial talar neck, measured on these bones) -> forefoot (a midtarsal hinge
//   through the talar head and the calcaneocuboid joint) -> big toe (metatarsophalangeal axis at the first metatarsal head)
//   mode 'subtalar'  inversion and eversion about the subtalar axis; the parts of the movement in each plane measured
//   mode 'arch'      a flattening foot (subtalar eversion with the midfoot dropping): navicular height measured
//   mode 'windlass'  big toe dorsiflexion winds the plantar aponeurosis round the first metatarsal head and raises the arch
//   mode 'sprain'    plantarflexion and inversion: lengths of the anterior talofibular, calcaneofibular and posterior
//                    talofibular ligaments measured
//   mode 'wobble'    the foot on a tilting board: which joint takes the tilt
//   mode 'tape'      rigid ankle taping (stage 71): stirrups, figure of eight and heel lock drawn as strips between the leg and the foot; the
//                    tape stops the inversion at a limit that rises as it loosens with exercise (teaching values); ligament lengths measured
// The amounts of midfoot drop and the windlass lever are teaching values; heights and ligament lengths are measured.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';
import { LigamentSet, type LigamentFile } from './kineLigaments';

const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis.clone().normalize(), a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

const MID = new Set(['navicular', 'cuboid', 'cuneiform-m', 'cuneiform-i', 'cuneiform-l']);

export async function buildFoot(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'foot');
  const root = new THREE.Group();
  const legG = new THREE.Group(), talusG = new THREE.Group(), rearG = new THREE.Group(), foreG = new THREE.Group(), toeG = new THREE.Group(), boardG = new THREE.Group();
  for (const g of [talusG, rearG, foreG, toeG]) g.matrixAutoUpdate = false;
  root.add(legG, talusG, rearG, foreG, toeG, boardG);
  for (const [name, m] of parts) {
    if (name === 'tibia' || name === 'fibula') legG.add(m);
    else if (name === 'talus') talusG.add(m);
    else if (name === 'calcaneus') rearG.add(m);
    else if (name === 'pp1' || name === 'dp1') toeG.add(m);
    else if (MID.has(name) || /^(mt|pp|mp|dp)\d/.test(name)) foreG.add(m);
    else rearG.add(m);
  }
  const ankleAx = V3(info.ankle_axis).normalize();
  const stAx0 = V3(info.subtalar_axis).normalize(), stPt = V3(info.subtalar_point);
  const ground: number = info.ground_y;
  const navT = V3(info.navicular_tuberosity), mtHead = V3(info.mt1_head_centre), mtR: number = info.mt1_head_radius;
  const mtpAx0 = V3(info.mtp1_axis).normalize();
  const pfO = V3(info.pf_origin), pfI = V3(info.pf_insert);
  const tHead = V3(info.talar_head), cc = V3(info.cc_joint);
  const midAx0 = tHead.clone().sub(cc).normalize();
  const medial = V(1, 0, 0), up = V(0, 1, 0);
  const signed = (axis: THREE.Vector3, pt: THREE.Vector3, pivot: THREE.Vector3, want: THREE.Vector3) => {
    const moved = pt.clone().applyMatrix4(about(pivot, axis, 0.05)).sub(pt);
    return moved.dot(want) >= 0 ? axis.clone() : axis.clone().multiplyScalar(-1);
  };
  // signs: dorsiflexion lifts the toes; inversion turns the sole inwards (the medial border of the forefoot rises);
  // the midtarsal hinge lifts the forefoot (arch falls) for positive; the big toe extends upwards
  const dfAx = signed(ankleAx, mtHead, V(), up);
  // inversion: the medial side of the foot turns upwards (a mediolateral line tilts medial side up)
  const invAx = medial.clone().applyAxisAngle(stAx0, 0.05).y > 0 ? stAx0.clone() : stAx0.clone().multiplyScalar(-1);
  const midAx = signed(midAx0, mtHead, cc, up);
  const toeAx = signed(mtpAx0, pfI.clone().add(V(0, 0, 0.03)), mtHead, up);

  // the plantar aponeurosis: calcaneus to the first metatarsal head (underneath) to the big toe
  const pfLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V(), V()]), new THREE.LineBasicMaterial({ color: '#dc2626', depthTest: false, transparent: true }));
  pfLine.renderOrder = 11;
  pfLine.frustumCulled = false;
  root.add(pfLine);
  const ligSet = new LigamentSet(info.ligaments as LigamentFile, { atfl: 'Anterior talofibular ligament', cfl: 'Calcaneofibular ligament', ptfl: 'Posterior talofibular ligament' }, { leg: legG, talus: talusG, calcaneus: rearG });
  root.add(ligSet.group);
  const board = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 40), new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.8 }));
  board.position.set(0, ground - 0.006, 0.03);
  boardG.add(board);
  // stage 58e: the bones, the arch structures and the ankle ligaments named on the model (they move with their bones)
  const nm = {
    tib: nameTag(), fib: nameTag(), tal: nameTag(), calc: nameTag(), nav: nameTag(), mt1: nameTag(), tp: nameTag(), spring: nameTag(), pf: nameTag('#dc2626'), lat: nameTag(), board: nameTag(),
  };
  legG.add(nm.tib.object, nm.fib.object, nm.lat.object);
  talusG.add(nm.tal.object);
  rearG.add(nm.calc.object, nm.pf.object);
  foreG.add(nm.nav.object, nm.mt1.object, nm.tp.object, nm.spring.object);
  boardG.add(nm.board.object);
  nm.tib.set(V(0.006, 0.075, 0), 'Tibia');
  nm.fib.set(V(-0.03, 0.055, -0.008), 'Fibula');
  nm.tal.set(tHead.clone().multiplyScalar(0.5).add(V(0, 0.004, 0)), 'Talus');
  nm.calc.set(pfO.clone().add(V(-0.008, 0.022, 0)), 'Calcaneus (heel bone)');
  nm.nav.set(navT.clone(), 'Navicular (its tuberosity marks the arch)');
  nm.mt1.set(mtHead.clone().lerp(navT, 0.45), 'First metatarsal');
  nm.tp.set(navT.clone().add(V(0.006, 0.014, -0.012)), 'Tibialis posterior tendon (inserts on the navicular)');
  nm.spring.set(navT.clone().add(V(-0.006, -0.014, -0.012)), 'Spring ligament (holds up the head of the talus)');
  nm.pf.set(pfO.clone().lerp(pfI, 0.35), 'Plantar fascia (aponeurosis): heel to the toes');
  nm.lat.set(V(-0.032, -0.012, 0.006), 'Lateral ankle ligaments (ATFL and CFL)');
  nm.board.set(V(0.09, ground, 0.03), 'Wobble board');
  const navTag = tag('#0f766e'), ligTag = tag('#475569'), noteTag = tag('#7c3aed'), arrowA = liveArrow('foot', '#ea580c', 0.03);
  root.add(navTag.object, ligTag.object, noteTag.object, arrowA.object);

  // stage 71: rigid tape strips. Each strip is a list of points on the leg (fixed), the heel bone or the forefoot, redrawn every frame
  // between their moving frames (the points are drawn 10 to 15 mm outside the bones: there is no skin here)
  type TP = [THREE.Object3D, number, number, number];
  const tapeFrames = { leg: legG, rear: rearG, fore: foreG };
  const STRIPS: Record<string, { label: string; pts: TP[] }> = {
    stirrup: { label: 'Stirrup: down the inner side of the leg, under the heel and up the outer side', pts: [
      [legG, 0.04, 0.085, 0], [legG, 0.038, 0.01, 0], [rearG, 0.036, -0.03, -0.012], [rearG, 0.022, -0.062, -0.035], [rearG, -0.012, -0.066, -0.04], [rearG, -0.034, -0.03, -0.012], [legG, -0.042, 0.01, 0], [legG, -0.044, 0.085, 0]] },
    fig8: { label: 'Figure of eight: across the front of the ankle, under the arch, round the outside of the foot and back round the heel', pts: [
      [legG, -0.04, 0.05, 0.012], [legG, 0.0, 0.012, 0.05], [foreG, 0.034, -0.03, 0.035], [foreG, 0.0, -0.066, 0.03], [foreG, -0.04, -0.035, 0.03], [rearG, -0.045, -0.002, -0.02], [rearG, -0.02, -0.03, -0.068], [rearG, 0.03, -0.02, -0.04], [legG, 0.04, 0.03, 0.006]] },
    lock: { label: 'Heel lock: from the front of the leg round the back of the heel and back to the front', pts: [
      [legG, 0.036, 0.03, 0.02], [rearG, 0.034, -0.02, -0.03], [rearG, 0.0, -0.035, -0.072], [rearG, -0.04, -0.03, -0.02], [legG, -0.036, 0.03, 0.02]] },
  };
  const tapeMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5, transparent: true, opacity: 0.95 });
  const tapeMeshes: Record<string, THREE.Mesh[]> = {};
  const UNITC = new THREE.CylinderGeometry(1, 1, 1, 8, 1).translate(0, 0.5, 0);
  for (const [k, st] of Object.entries(STRIPS)) {
    tapeMeshes[k] = [];
    for (let i = 0; i < st.pts.length - 1; i++) {
      const m = new THREE.Mesh(UNITC, tapeMat);
      m.visible = false;
      m.frustumCulled = false;
      root.add(m);
      tapeMeshes[k].push(m);
    }
  }
  const drawTape = (k: string, on: boolean) => {
    const st = STRIPS[k];
    const w = st.pts.map(([f, x, y, z]) => {
      if (f.matrixAutoUpdate === false) f.updateMatrix();
      return V(x, y, z).applyMatrix4(f.matrix);
    });
    tapeMeshes[k].forEach((m, i) => {
      m.visible = on;
      const d = w[i + 1].clone().sub(w[i]);
      const len = d.length();
      m.position.copy(w[i]);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), len > 1e-9 ? d.divideScalar(len) : V(0, 1, 0));
      m.scale.set(0.0028, Math.max(len, 1e-6), 0.0028);
    });
  };
  void tapeFrames;

  let values: PlayValues = { mode: 'subtalar', inv: 15, flat: 60, toe: 45, pf: 30, sinv: 20, torn: false, strip: 'none', push: 30, minutes: 0, tilt: 10, plane: 'frontal', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function pose(df: number, inv: number, mid: number, toe: number) {
    const mT = new THREE.Matrix4().makeRotationAxis(dfAx, df * D2R);
    const mR = mT.clone().multiply(about(stPt, invAx, inv * D2R));
    const mF = mR.clone().multiply(about(cc, midAx, mid * D2R));
    const mTo = mF.clone().multiply(about(mtHead, toeAx, toe * D2R));
    talusG.matrix.copy(mT);
    rearG.matrix.copy(mR);
    foreG.matrix.copy(mF);
    toeG.matrix.copy(mTo);
    for (const g of [talusG, rearG, foreG, toeG]) g.matrixWorldNeedsUpdate = true;
    return { mT, mR, mF, mTo };
  }

  let mF0: () => THREE.Matrix4 = () => new THREE.Matrix4();
  function update() {
    const mode = String(values.mode || 'subtalar');
    const hidden = values.hideAnswer === true;
    const r: Readout[] = [];
    boardG.visible = mode === 'wobble';
    pfLine.visible = false;
    ligSet.update(false);
    for (const k of Object.keys(STRIPS)) drawTape(k, false);
    for (const t of [navTag, ligTag, noteTag]) t.set(V(), '', false);
    arrowA.set(V(), V(), '', false);
    // arch height: the navicular tuberosity above the line from the heel (aponeurosis origin) to the underside of the
    // first metatarsal head, in side view (independent of which bone is held still)
    const archH = (mR: THREE.Matrix4, mF: THREE.Matrix4) => {
      const a = pfO.clone().applyMatrix4(mR), b = mtHead.clone().add(V(0, -mtR, 0)).applyMatrix4(mF), n = navT.clone().applyMatrix4(mF);
      const ab = V(0, b.y - a.y, b.z - a.z), an = V(0, n.y - a.y, n.z - a.z);
      return (Math.abs(ab.y * an.z - ab.z * an.y) / ab.length()) * 1000;
    };
    const navHeight = (m: THREE.Matrix4) => (navT.clone().applyMatrix4(m).y - ground) * 1000;
    const I = new THREE.Matrix4();
    const nav0 = archH(I, I);
    if (mode === 'subtalar') {
      const inv = anim !== undefined ? -20 + 50 * anim : Number(values.inv ?? 15);
      const { mR } = pose(0, inv, 0, 0);
      // the parts of the turn: watch the foot's long axis and its sole
      // the parts of the turn, from the foot's long axis (heel to second metatarsal head) and a mediolateral line
      const rot = new THREE.Matrix4().extractRotation(mR);
      const f0 = V3(info.foot_axis).normalize(), f1 = f0.clone().applyMatrix4(rot);
      const m1 = medial.clone().applyMatrix4(rot);
      const addPart = (Math.atan2(f1.x, f1.z) - Math.atan2(f0.x, f0.z)) / D2R; // toes towards medial
      const pfPart = -(Math.asin(f1.y) - Math.asin(f0.y)) / D2R; // toes down
      const invPart = Math.asin(Math.max(-1, Math.min(1, m1.y))) / D2R; // medial border up
      noteTag.set(stPt.clone(), `Subtalar axis: ${Math.round(info.subtalar_inclination_deg)}° up, ${Math.round(info.subtalar_deviation_deg)}° inwards`, !hidden);
      r.push({ label: 'Subtalar', value: inv >= 0 ? `${Math.round(inv)}° of inversion (supination)` : `${Math.round(-inv)}° of eversion (pronation)` });
      r.push({ label: 'In the frontal plane (inversion +)', value: `${invPart.toFixed(0)}°` });
      r.push({ label: 'In the transverse plane (adduction +)', value: `${addPart.toFixed(0)}°` });
      r.push({ label: 'In the sagittal plane (plantarflexion +)', value: `${pfPart.toFixed(0)}°` });
      r.push({ label: 'Subtalar axis (measured on these bones)', value: `${Math.round(info.subtalar_inclination_deg)}° from the horizontal, ${Math.round(info.subtalar_deviation_deg)}° from the foot's long axis (Manter: about 42° and 16°)` });
      r.push({ label: 'Why it is triplanar', value: 'The axis is oblique, so one turn about it moves the foot in all three planes' });
      r.push({ label: 'Navicular height above the ground line', value: `${navHeight(mR).toFixed(0)} mm` });
    } else if (mode === 'arch') {
      const k = anim ?? Math.min(1, Math.max(0, Number(values.flat ?? 60) / 100));
      const { mR, mF } = pose(0, -10 * k, 14 * k, 0);
      const h = archH(mR, mF), drop = nav0 - h;
      navTag.set(navT.clone().applyMatrix4(mF), `Arch height ${h.toFixed(0)} mm`, !hidden);
      r.push({ label: 'Flattening', value: `${Math.round(k * 100)}% (subtalar eversion ${Math.round(10 * k)}°, midfoot giving way ${Math.round(14 * k)}°)` });
      r.push({ label: 'Arch height: navicular above the heel-to-first-metatarsal line (measured)', value: `${h.toFixed(0)} mm` });
      r.push({ label: 'Navicular drop', value: `${drop.toFixed(1)} mm`, tone: drop > 10 ? 'bad' : drop > 6 ? 'warn' : 'ok' });
      r.push({ label: 'Navicular drop test', value: 'Sitting to standing: a drop of more than about 10 mm suggests excessive pronation' });
      r.push({ label: 'Arch support', value: 'Bones (keystone shape), ligaments (spring ligament, long and short plantar ligaments), the plantar aponeurosis and muscles (tibialis posterior, the intrinsic foot muscles)' });
    } else if (mode === 'windlass') {
      const toe = anim !== undefined ? 60 * anim : Number(values.toe ?? 45);
      // the aponeurosis keeps its length: winding it round the head (radius x angle) shortens the arch's span, so the
      // forefoot turns down about the midtarsal hinge (a teaching approximation of Hicks' windlass)
      const lever = mtHead.distanceTo(cc);
      const mid = -((mtR * toe * D2R) / lever) / D2R;
      const { mR, mF, mTo } = pose(0, 0, mid, toe);
      const h = archH(mR, mF);
      const o = pfO.clone().applyMatrix4(mR), hb = mtHead.clone().add(V(0, -mtR, 0)).applyMatrix4(mF), ins = pfI.clone().applyMatrix4(mTo);
      const p = pfLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      p.setXYZ(0, o.x, o.y, o.z);
      p.setXYZ(1, hb.x, hb.y, hb.z);
      p.setXYZ(2, ins.x, ins.y, ins.z);
      p.needsUpdate = true;
      pfLine.visible = !hidden;
      navTag.set(navT.clone().applyMatrix4(mF), `Arch height ${h.toFixed(0)} mm`, !hidden);
      noteTag.set(hb, 'Plantar aponeurosis winds round the head', !hidden && toe > 10);
      r.push({ label: 'Big toe dorsiflexion', value: `${Math.round(toe)}°` });
      r.push({ label: 'Aponeurosis wound round the head (radius × angle)', value: `${(mtR * toe * D2R * 1000).toFixed(1)} mm` });
      r.push({ label: 'Arch height (navicular above the heel-to-first-metatarsal line)', value: `${h.toFixed(0)} mm (+${(h - nav0).toFixed(1)} mm)` });
      r.push({ label: 'First metatarsal head radius (fitted)', value: `${(mtR * 1000).toFixed(1)} mm` });
      r.push({ label: 'When it matters', value: 'At push-off the toes extend, the arch rises and the foot becomes a rigid lever; also used to test the plantar aponeurosis (windlass test)' });
    } else if (mode === 'sprain') {
      const pf = anim !== undefined ? 35 * anim : Number(values.pf ?? 30);
      const inv = anim !== undefined ? 25 * anim : Number(values.sinv ?? 20);
      pose(-pf, inv, 0, 0);
      const torn = values.torn === true ? new Set(['atfl']) : new Set<string>();
      ligSet.update(!hidden, torn);
      const at = ligSet.middle('atfl');
      const st = ligSet.stats('atfl');
      ligTag.set(at ?? V(), st ? (torn.has('atfl') ? 'ATFL (anterior talofibular ligament): torn' : `ATFL (anterior talofibular ligament) ${st.mean >= 0 ? '+' : '−'}${Math.abs(st.mean).toFixed(1)} mm`) : '', !hidden && Boolean(at));
      r.push({ label: 'Plantarflexion / inversion', value: `${Math.round(pf)}° / ${Math.round(inv)}°` });
      r.push(...ligSet.readouts(['atfl', 'cfl', 'ptfl'], torn));
      r.push({ label: 'Most often injured', value: 'The anterior talofibular ligament: it is taut in plantarflexion and inversion, the position of the usual sprain; the calcaneofibular ligament next' });
      r.push({ label: 'Grades', value: 'I: stretched, no laxity; II: partly torn, some laxity; III: complete tear, marked laxity (anterior drawer and talar tilt)' });
      r.push({ label: 'Note', value: 'Ligament lengths are measured on the Z-Anatomy ligament models, which are short (about 15 mm for the ATFL)' });
    } else if (mode === 'tape') {
      // the foot is pushed into inversion at 20 degrees of plantarflexion; the tape holds it at a limit that rises as the tape loosens
      const strip = String(values.strip ?? 'none');
      const mins = Number(values.minutes ?? 0);
      const push = anim !== undefined ? 35 * anim : Number(values.push ?? 30);
      const FREE = 35, HELD0 = 15; // inversion limits (degrees), teaching values
      const limit = strip === 'none' ? FREE : HELD0 + (FREE - HELD0) * Math.min(1, mins / 30);
      const inv = Math.min(push, limit);
      const posed = pose(-20, inv, 0, 0);
      mF0 = () => posed.mF;
      const keys = strip === 'all' ? ['stirrup', 'fig8', 'lock'] : strip in STRIPS ? [strip] : [];
      for (const k of Object.keys(STRIPS)) drawTape(k, keys.includes(k));
      ligSet.update(!hidden, new Set<string>(), new Set(['atfl', 'cfl']));
      const at = ligSet.middle('atfl');
      const st = ligSet.stats('atfl');
      ligTag.set(at ?? V(), st ? `ATFL ${st.mean >= 0 ? '+' : '−'}${Math.abs(st.mean).toFixed(1)} mm` : '', !hidden && Boolean(at));
      noteTag.set(mtHead.clone().add(V(0, 0.012, 0)).applyMatrix4(mF0()), 'Foot: the strips follow its bones', !hidden);
      r.push({ label: 'Pushed into inversion', value: `${Math.round(push)}° (at 20° plantarflexion)` });
      r.push({ label: 'Held at', value: strip === 'none' ? `${Math.round(inv)}° (no tape: nothing stops it before the end of the range, about ${FREE}° here)` : `${Math.round(inv)}° (tape limit ${Math.round(limit)}°, a teaching value)`, tone: strip !== 'none' && push > limit ? 'ok' : undefined });
      r.push(...ligSet.readouts(['atfl', 'cfl'], new Set<string>()));
      if (strip !== 'none') r.push({ label: 'Strips drawn', value: keys.map((k) => STRIPS[k].label).join('; ') });
      r.push({ label: 'Tape and exercise', value: 'Tape loosens in about 10 minutes of exercise; within 30 minutes it gives little or no measurable support of the inverting ankle (AAFP summary). The limit rises from 15° to 35° over 30 minutes here (teaching shape)' });
      r.push({ label: 'Why it still helps', value: 'Taping was shown to prevent sprains despite the loss of support; the suggested reason is better joint-position sense, so the fibularis (peroneal) muscles react faster to a sudden inversion' });
      r.push({ label: 'What is drawn', value: 'The tape is drawn as strips 10 to 15 mm outside the bones (no skin shown); real tape lies on the skin over underwrap. Which strip backs up which ligament is taught practice and is not measured here' });
    } else {
      const tilt = anim !== undefined ? (anim * 2 - 1) * 15 : Number(values.tilt ?? 10);
      const frontal = values.plane !== 'sagittal';
      // the board tilts; the leg stays upright, so the foot turns with the board at the joint that allows it
      if (frontal) pose(0, tilt, 0, 0);
      else pose(tilt, 0, 0, 0);
      boardG.matrix.copy(frontal ? about(V(0, ground, 0.03), V(0, 0, 1), -tilt * D2R * medial.x) : about(V(0, ground, 0.03), V(1, 0, 0), -tilt * D2R));
      boardG.matrixAutoUpdate = false;
      boardG.matrixWorldNeedsUpdate = true;
      r.push({ label: 'Board tilt', value: `${Math.abs(Math.round(tilt))}° ${frontal ? (tilt >= 0 ? 'inwards (inversion)' : 'outwards (eversion)') : tilt >= 0 ? 'toes up' : 'toes down'}` });
      r.push({ label: 'Joint taking the tilt', value: frontal ? 'Subtalar (inversion and eversion)' : 'Ankle (talocrural: dorsiflexion and plantarflexion)' });
      r.push({ label: 'Muscles that control it', value: frontal ? (tilt >= 0 ? 'Fibularis (peroneus) longus and brevis resist inversion' : 'Tibialis posterior and anterior resist eversion') : tilt >= 0 ? 'Calf muscles control dorsiflexion' : 'Tibialis anterior controls plantarflexion' });
      r.push({ label: 'Why it is used', value: 'Balance and joint-position training after an ankle sprain, to restore the reflex control lost with the ligament' });
    }
    out = r;
  }

  return {
    object: root,
    labels: [navTag.object, ligTag.object, noteTag.object, arrowA.object, ...Object.values(nm).map((t) => t.object)],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      update();
    },
    readouts: () => out,
  };
}
