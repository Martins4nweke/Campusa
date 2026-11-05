// The right lower limb on real bones (Z-Anatomy hip bone, femur with its head and neck as a separate piece, patella,
// tibia, fibula; tools/medvr/za_stage55b.py). Origin = centre of the femoral head, which stays in the acetabulum.
//   mode 'hip'  the neck-shaft angle (inclination) and anteversion changed from the measured ones: the head stays in
//               the socket, so the shaft and the knee move. Measured: the abductor lever arm (head centre to the tip of
//               the greater trochanter), the change in knee height (leg length) and the way the knee points.
//   mode 'q'    the Q-angle from the ASIS, the centre of the patella and the tibial tuberosity, in the frontal plane,
//               with genu valgum, femoral internal rotation and tibial external rotation; the lateral pull on the
//               patella from the quadriceps and the patellar tendon (equal pulls of a set size, a teaching value).
//   mode 'fix'  fixation: lying on the back, a straight-leg raise. Without fixation the hip flexors also tilt the
//               pelvis forwards and the low back arches; the abdominals (natural fixation) or a strap or the
//               therapist's hands (artificial fixation) hold it. The torque of the leg's weight about the hip uses
//               Winter's segment masses and centres on the measured joint centres; the pelvic tilt is a teaching value.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis.clone().normalize(), a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

export async function buildLimb(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'limb');
  const root = new THREE.Group();
  const femurG = new THREE.Group(), tibiaG = new THREE.Group(), patG = new THREE.Group(), headG = new THREE.Group();
  for (const g of [femurG, tibiaG, patG, headG]) {
    g.matrixAutoUpdate = false;
    root.add(g);
  }
  for (const [name, m] of parts) {
    if (name === 'hip-bone') root.add(m);
    else if (name === 'femur-head') headG.add(m); // the head stays in the socket
    else if (name === 'tibia' || name === 'fibula') tibiaG.add(m);
    else if (name === 'patella') patG.add(m);
    else femurG.add(m);
  }
  const neck = V3(info.neck_axis).normalize(); // towards the head
  const shaftDown = V3(info.shaft_axis_down).normalize();
  const neckBase = V3(info.neck_base);
  const knee = V3(info.knee_centre), ankle = V3(info.ankle_centre), asis = V3(info.asis), patC = V3(info.patella_centre), tub = V3(info.tibial_tuberosity);
  const gt = V3(info.greater_trochanter_tip);
  const medial = V((info.medial_side_sign as number) || 1, 0, 0);
  const baseIncl: number = info.inclination_deg, baseAnte: number = info.anteversion_deg;
  // inclination turns about an axis at right angles to the neck and the shaft; anteversion about the shaft
  // the neck angles change at the neck base with the shaft kept upright: a larger inclination lifts the head, more
  // anteversion turns it forwards. The whole femur then shifts so the head stays centred in the socket.
  const inclAx = (() => {
    const a = neck.clone().cross(shaftDown).normalize();
    return V().applyMatrix4(about(neckBase, a, 0.05)).y > 0 ? a : a.multiplyScalar(-1);
  })();
  const anteAx = V().applyMatrix4(about(neckBase, shaftDown, 0.05)).z > 0 ? shaftDown.clone() : shaftDown.clone().multiplyScalar(-1);

  const lineQ1 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: '#dc2626', depthTest: false, transparent: true }));
  const lineQ2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: '#dc2626', depthTest: false, transparent: true }));
  const leverLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: '#7c3aed', depthTest: false, transparent: true }));
  for (const l of [lineQ1, lineQ2, leverLine]) {
    l.renderOrder = 11;
    l.frustumCulled = false;
    root.add(l);
  }
  const setL = (l: THREE.Line, a: THREE.Vector3, b: THREE.Vector3, show: boolean) => {
    const p = l.geometry.getAttribute('position') as THREE.BufferAttribute;
    p.setXYZ(0, a.x, a.y, a.z);
    p.setXYZ(1, b.x, b.y, b.z);
    p.needsUpdate = true;
    l.visible = show;
  };
  const qTag = tag('#dc2626'), latA = liveArrow('lateral', '#ea580c', 0.04), levTag = tag('#7c3aed'), kneeTag = tag('#0f766e');
  root.add(qTag.object, latA.object, levTag.object, kneeTag.object);
  // fixation view: a table, a strap, the leg's weight, the pull of the abdominals, a note on the pelvis
  const hipBone = parts.get('hip-bone');
  const pelvisG = new THREE.Group();
  pelvisG.matrixAutoUpdate = false;
  root.add(pelvisG);
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.25, 0.02), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  table.position.set(0, -0.35, -0.085);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.012), new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.7 }));
  strap.position.set(0.02, 0.06, 0.085);
  root.add(table);
  pelvisG.add(strap);
  const wtA = liveArrow('legw', '#dc2626', 0.09), abA = liveArrow('abd', '#16a34a', 0.07), tiltTag = tag('#dc2626'), fixTag = tag('#0f766e');
  root.add(wtA.object, abA.object, tiltTag.object, fixTag.object);

  // stage 58d: the bones and landmarks named on the model (they move with their bones)
  const nm = {
    fem: nameTag(), head: nameTag('#0d9488'), neck: nameTag(), gt: nameTag(), acet: nameTag('#0d9488'), hip: nameTag(),
    tib: nameTag(), pat: nameTag(), tub: nameTag(), abd: nameTag('#16a34a'), com: pointMark('#dc2626', 0.006),
  };
  femurG.add(nm.fem.object, nm.neck.object, nm.gt.object);
  headG.add(nm.head.object);
  tibiaG.add(nm.tib.object, nm.tub.object);
  patG.add(nm.pat.object);
  pelvisG.add(nm.acet.object, nm.hip.object, nm.abd.object);
  root.add(nm.com.object, nm.com.label);
  nm.fem.set(neckBase.clone().lerp(knee, 0.45), 'Femur');
  nm.head.set(V(0, -0.004, 0.022), 'Head of the femur');
  nm.neck.set(neckBase.clone().lerp(V(), 0.5), 'Neck of the femur');
  nm.gt.set(gt.clone(), 'Greater trochanter (the hip abductors pull here)');
  nm.acet.set(V(0, 0.03, 0), 'Acetabulum (socket of the hip bone)');
  nm.hip.set(asis.clone(), 'Hip bone (ASIS)');
  nm.tib.set(knee.clone().lerp(ankle, 0.5), 'Tibia');
  nm.pat.set(patC.clone(), 'Patella');
  nm.tub.set(tub.clone(), 'Tibial tuberosity');
  let values: PlayValues = { mode: 'hip', incl: Math.round(baseIncl), ante: Math.round(baseAnte), valgus: 0, femIR: 0, tibER: 0, vmo: false, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function update() {
    const mode = String(values.mode || 'hip');
    const hidden = values.hideAnswer === true;
    const r: Readout[] = [];
    for (const l of [lineQ1, lineQ2, leverLine]) l.visible = false;
    for (const t of [qTag, levTag, kneeTag, tiltTag, fixTag]) t.set(V(), '', false);
    latA.set(V(), V(), '', false);
    wtA.set(V(), V(), '', false);
    abA.set(V(), V(), '', false);
    const fixMode = mode === 'fix';
    nm.abd.set(asis.clone().add(V(0.07, 0.06, 0.03)), 'Abdominals (front of the trunk, pull on the pelvis)', fixMode);
    nm.com.set(V(), '', false);
    // lying on the table the hip is small on screen: only the main names, so they do not crowd
    for (const t of [nm.head, nm.neck, nm.gt, nm.acet, nm.tub]) t.object.visible = !fixMode;
    root.rotation.x = fixMode ? -Math.PI / 2 : 0;
    table.visible = fixMode;
    strap.visible = fixMode && values.fix === 'artificial';
    if (hipBone && hipBone.parent !== (fixMode ? pelvisG : root)) (fixMode ? pelvisG : root).add(hipBone);
    pelvisG.matrix.identity();
    pelvisG.matrixWorldNeedsUpdate = true;
    if (fixMode) {
      const fix = String(values.fix ?? 'none');
      const lift = anim !== undefined ? 70 * anim : Math.max(0, Math.min(80, Number(values.lift ?? 30)));
      const mass = Math.max(30, Number(values.mass ?? 70));
      const full = fix === 'none' ? 12 : fix === 'natural' ? 2 : 0; // teaching values, degrees
      const tilt = full * Math.min(1, lift / 15);
      const mL = new THREE.Matrix4().makeRotationX(-lift * D2R); // the leg rises from the table
      const mP = new THREE.Matrix4().makeRotationX(tilt * D2R); // anterior tilt of the pelvis
      for (const g of [femurG, tibiaG, patG, headG]) {
        g.matrix.copy(mL);
        g.matrixWorldNeedsUpdate = true;
      }
      pelvisG.matrix.copy(mP);
      // torque of the leg's weight about the hip: thigh, shank and foot (Winter 2009), gravity towards the table (−z here)
      const kn = knee.clone().applyMatrix4(mL), an = ankle.clone().applyMatrix4(mL);
      const segs: [number, THREE.Vector3][] = [
        [0.1, kn.clone().multiplyScalar(0.433)],
        [0.0465, kn.clone().lerp(an, 0.433)],
        [0.0145, an.clone().add(V(0, -0.03, 0.06).applyMatrix4(mL))],
      ];
      let tq = 0, mLeg = 0;
      const com = V();
      for (const [f, p] of segs) {
        const m = f * mass;
        mLeg += m;
        com.addScaledVector(p, m);
        tq += Math.abs(p.clone().cross(V(0, 0, -m * 9.81)).x);
      }
      com.multiplyScalar(1 / mLeg);
      wtA.set(com, V(0, 0, -1), `Weight of the leg ${Math.round(mLeg * 9.81)} N`, !hidden);
      nm.com.set(com, 'Centre of mass of the leg', true);
      const asisNow = asis.clone().applyMatrix4(mP);
      tiltTag.set(asisNow.clone().add(V(0, 0.02, 0.03)), tilt > 1 ? `Pelvis tilts forwards ${tilt.toFixed(0)}°: the low back arches off the table` : '', !hidden && tilt > 1);
      abA.set(asisNow.clone().add(V(0.06, -0.05, 0.02)), V(0, 1, 0.25), 'Abdominals hold the pelvis (natural fixation)', !hidden && fix === 'natural');
      fixTag.set(asisNow.clone().add(V(0.02, 0, 0.05)), fix === 'artificial' ? 'Strap (or the therapist\'s hands) holds the pelvis' : '', !hidden && fix === 'artificial');
      const name: Record<string, string> = { none: 'None: the pelvis is free', natural: 'Natural: the abdominal muscles hold the pelvis', artificial: 'Artificial: a strap or the therapist\'s hands hold the pelvis' };
      r.push({ label: 'Fixation', value: name[fix] ?? name.none, tone: fix === 'none' ? 'warn' : 'ok' });
      r.push({ label: 'Leg raised from the table', value: `${Math.round(lift)}°` });
      r.push({ label: 'Pelvis tilted forwards (anterior tilt)', value: `${tilt.toFixed(0)}°`, tone: tilt > 5 ? 'bad' : 'ok' });
      r.push({ label: 'Hip flexion (thigh on the pelvis) = raise + pelvic tilt', value: `${Math.round(lift + tilt)}°` });
      r.push({ label: 'Low back', value: tilt > 5 ? `Arches (extends) by about ${tilt.toFixed(0)}°: strain on the lumbar spine` : 'Stays flat on the table' });
      r.push({ label: 'Torque of the leg\'s weight about the hip (Winter segment masses, measured joint centres)', value: `${tq.toFixed(1)} N·m (leg ${mLeg.toFixed(1)} kg)`, tone: tq > 20 ? 'warn' : undefined });
      r.push({ label: 'Why fixation', value: 'Holding one part still lets the movement happen where it is wanted and stops the pull of the working muscles moving the other end' });
      r.push({ label: 'Note', value: 'The pelvic tilt figures are teaching values; the torque is largest as the leg leaves the table' });
      out = r;
      return;
    }
    if (mode === 'hip') {
      const incl = anim !== undefined ? 105 + 40 * anim : Number(values.incl ?? baseIncl);
      const ante = Number(values.ante ?? baseAnte);
      const mH = about(neckBase, anteAx, (ante - baseAnte) * D2R).multiply(about(neckBase, inclAx, (incl - baseIncl) * D2R));
      const h = V().applyMatrix4(mH); // where the head would go on an unmoved shaft
      const back = new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z);
      headG.matrix.copy(back.clone().multiply(mH));
      const mF = back;
      femurG.matrix.copy(mF);
      tibiaG.matrix.copy(mF);
      patG.matrix.copy(mF);
      for (const g of [femurG, tibiaG, patG, headG]) g.matrixWorldNeedsUpdate = true;
      const gtNow = gt.clone().applyMatrix4(mF);
      const kneeNow = knee.clone().applyMatrix4(mF);
      const lever = Math.hypot(gtNow.x, gtNow.z) * 1000; // horizontal distance from the head centre (origin)
      const lever0 = Math.hypot(gt.x, gt.z) * 1000;
      const legDiff = (kneeNow.y - knee.y) * 1000; // higher knee = shorter leg (the head is fixed in the socket)
      const turn = ante - baseAnte;
      setL(leverLine, V(), V(gtNow.x, 0, gtNow.z), !hidden);
      levTag.set(V(gtNow.x / 2, 0, gtNow.z / 2), `Abductor lever arm ${lever.toFixed(0)} mm`, !hidden);
      kneeTag.set(patC.clone().applyMatrix4(mF), Math.abs(turn) > 2 ? `To centre the head, the knee would turn ${turn > 0 ? 'inwards' : 'outwards'} about ${Math.abs(Math.round(turn))}°` : '', !hidden && Math.abs(turn) > 2);
      r.push({ label: 'Neck-shaft angle (inclination)', value: `${Math.round(incl)}°`, tone: incl < 120 ? 'warn' : incl > 135 ? 'warn' : 'ok' });
      r.push({ label: 'Type', value: incl < 120 ? 'Coxa vara' : incl > 135 ? 'Coxa valga' : 'Usual adult range' });
      r.push({ label: 'Anteversion', value: ante >= 0 ? `${Math.round(ante)}°` : `${Math.round(-ante)}° of retroversion`, tone: ante > 20 ? 'warn' : undefined });
      r.push({ label: 'Measured on this femur', value: `${baseIncl.toFixed(0)}° inclination, ${baseAnte.toFixed(0)}° anteversion (usual adult: about 125° and 10–15°)` });
      r.push({ label: 'Abductor lever arm (head centre to greater trochanter, measured)', value: `${lever.toFixed(0)} mm (${lever >= lever0 ? '+' : '−'}${Math.abs(lever - lever0).toFixed(0)} mm)` });
      r.push({ label: 'Knee height change (leg length)', value: `${legDiff >= 0 ? '+' : '−'}${Math.abs(legDiff).toFixed(0)} mm${legDiff > 1 ? ' (leg shorter)' : legDiff < -1 ? ' (leg longer)' : ''}` });
      r.push({ label: 'Effect', value: incl < 120 ? 'Coxa vara: longer abductor lever arm, more bending force on the neck, a shorter leg' : incl > 135 ? 'Coxa valga: shorter abductor lever arm (abductors work harder), a longer leg, less stable' : 'Balanced' });
      if (ante > 20) r.push({ label: 'Excess anteversion', value: 'The knee and foot point inwards (in-toeing) when the head is centred; standing with them forwards turns the head forwards in the socket' });
      if (ante < 0) r.push({ label: 'Retroversion', value: 'The knee and foot point outwards (out-toeing)' });
    } else {
      const valg = anim !== undefined ? 15 * anim : Number(values.valgus ?? 0);
      const fir = Number(values.femIR ?? 0), ter = Number(values.tibER ?? 0);
      const mech = knee.clone().normalize(); // head (origin) to knee centre
      // femoral internal rotation turns the femur about its mechanical axis (patella moves medially)
      const firAx = (() => {
        const p = patC.clone().applyAxisAngle(mech, 0.05);
        return p.x * medial.x > patC.x * medial.x ? mech.clone() : mech.clone().multiplyScalar(-1);
      })();
      const mF = new THREE.Matrix4().makeRotationAxis(firAx, fir * D2R);
      // genu valgum: the tibia turns outwards (the ankle moves laterally) about an anteroposterior axis at the knee
      const valgAx = (() => {
        const a = V(0, 0, 1);
        const p = ankle.clone().applyMatrix4(about(knee, a, 0.05));
        return p.x * medial.x < ankle.x * medial.x ? a : a.multiplyScalar(-1);
      })();
      const tibAx = ankle.clone().sub(knee).normalize();
      const terAx = (() => {
        const p = tub.clone().applyMatrix4(about(knee, tibAx, 0.05));
        return p.x * medial.x < tub.x * medial.x ? tibAx.clone() : tibAx.clone().multiplyScalar(-1);
      })();
      const mT = mF.clone().multiply(about(knee, valgAx, valg * D2R)).multiply(about(knee, terAx, ter * D2R));
      femurG.matrix.copy(mF);
      tibiaG.matrix.copy(mT);
      headG.matrix.copy(mF);
      headG.matrixWorldNeedsUpdate = true;
      const A = asis.clone();
      const T = tub.clone().applyMatrix4(mT);
      const P = patC.clone().applyMatrix4(mF); // the Q-angle is measured with the patella centred
      // the lines of pull: quadriceps (patella to ASIS) and patellar tendon (patella to tuberosity), equal pulls
      const F = 1000; // newtons, each (teaching value)
      const u1 = A.clone().sub(P).normalize(), u2 = T.clone().sub(P).normalize();
      const res = u1.clone().add(u2).multiplyScalar(F);
      const lateralN = -res.x * medial.x; // + when the pull is lateral
      // a weak vastus medialis lets the patella drift further (simplified: 3 mm per 100 N, 5 mm per 100 N when weak)
      const shift = Math.max(0, lateralN) * (values.vmo === true ? 0.05 : 0.03) / 1000;
      patG.matrix.copy(new THREE.Matrix4().makeTranslation(-medial.x * shift, 0, 0).multiply(mF));
      for (const g of [femurG, tibiaG, patG]) g.matrixWorldNeedsUpdate = true;
      const fr = (v: THREE.Vector3) => V(v.x, v.y, 0).normalize();
      const q = Math.acos(Math.max(-1, Math.min(1, fr(P.clone().sub(A)).dot(fr(T.clone().sub(P)))))) / D2R;
      setL(lineQ1, A, P, !hidden);
      setL(lineQ2, P, T, !hidden);
      qTag.set(P.clone().add(V(0, 0.03, 0.02)), `Q-angle ${q.toFixed(0)}°`, !hidden);
      latA.set(P.clone().add(V(0, 0, 0.025)), medial.clone().multiplyScalar(-1), `Lateral pull on the patella ${Math.round(Math.max(0, lateralN))} N`, !hidden && lateralN > 20);
      r.push({ label: 'Q-angle (frontal plane, measured)', value: `${q.toFixed(1)}°`, tone: q > 20 ? 'bad' : q > 15 ? 'warn' : 'ok' });
      r.push({ label: 'Usually quoted', value: 'About 10–14° in men and 15–17° in women; over 20° is often taken as abnormal' });
      r.push({ label: 'Genu valgum / femoral internal rotation / tibial external rotation', value: `${Math.round(valg)}° / ${Math.round(fir)}° / ${Math.round(ter)}°` });
      r.push({ label: 'Lateral pull on the patella (with 1000 N in each)', value: `${Math.round(Math.max(0, lateralN))} N`, tone: lateralN > 250 ? 'bad' : lateralN > 150 ? 'warn' : undefined });
      r.push({ label: 'Patella moved laterally (simplified)', value: `${(shift * 1000).toFixed(1)} mm${values.vmo === true ? ' (weak vastus medialis)' : ''}` });
      r.push({ label: 'Why it matters', value: 'A larger Q-angle pulls the patella laterally: more pressure on the lateral facet and a risk of maltracking or dislocation; vastus medialis oblique and the medial retinaculum resist it' });
    }
    out = r;
  }

  return {
    object: root,
    labels: [qTag.object, latA.object, levTag.object, kneeTag.object, wtA.object, abA.object, tiltTag.object, fixTag.object, ...Object.values(nm).map((t) => ('label' in t ? t.label : t.object))],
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
