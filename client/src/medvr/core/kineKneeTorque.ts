// Torque at the knee and the patella as a pulley, on real bones (stage 57): the right hip bone, femur, patella, tibia
// and fibula (Z-Anatomy; the 'limb' model of za_stage55b.py, origin = centre of the femoral head), seen from the side.
//   mode 'pulley'     sitting, knee extension against a cuff weight at the ankle. The extensor moment arm is the
//                     perpendicular distance from the knee axis to the patellar tendon (from the lowest point of the
//                     patella to the tibial tuberosity). With the patella removed the tendon is laid on the femur: the
//                     line from the tuberosity that just clears the front of the lower femur (measured on the bone).
//   mode 'extension'  open chain: sitting knee extension with a cuff weight. External torque = each weight × its
//                     horizontal distance from the knee axis (the shank and foot: Winter 2009, 4.65% and 1.45% of
//                     body mass; the shank's centre 43.3% of its length from the knee).
//   mode 'chain'      open chain (sitting knee extension) or closed chain (a squat, both feet on the floor). In the
//                     squat each foot carries half the body weight under the centre of gravity (taken over the middle
//                     of the foot, 5 cm in front of the ankle); the knee torque is that ground reaction × its horizontal
//                     distance from the knee, less the moment of the shank and foot. The shank tilts forwards by 45% of
//                     the knee angle and the pelvis by half of it (teaching values; feet flat).
// The knee axis is the line through the centres of the two posterior femoral condyles (measured). The patella turns
// on the femur by 65% of the knee angle (a teaching value). The foot is not on this model: drawn as a block.
//   mode 'pfj'        (stage 75) kneecap (patellofemoral) loading in the same two exercises. The quadriceps tendon pulls
//                     the patella up along the quadriceps line and the patellar tendon pulls it down to the tuberosity;
//                     with the patella taken as a frictionless pulley (the same force in both: a teaching simplification),
//                     the femur must push back with their sum: patellofemoral force = tendon force × |u(quadriceps) − u(tendon)|,
//                     both directions measured on the posed bones. Sources: Hart et al. 2022; Steinkamp et al. 1993.
//   mode 'osgood'     (stage 76) Osgood-Schlatter disease: the same squat or sitting extension; the patellar tendon force
//                     (torque ÷ measured moment arm) pulls on the tibial tuberosity, drawn as an apophysis whose stage of
//                     growth (cartilage, apophysis, joined to the epiphysis, bone) is a control. Ages: StatPearls.
// Sources: Neumann 2017; Kaufer 1971 (the patella and the extensor moment arm); Escamilla et al. 1998, Wilk et al.
// 1996, Steinkamp et al. 1993 (open and closed chain); Winter 2009.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, dot, forceArrow, kneeHinge, line, loadJoint, setLine, sm, tag } from './kineJointParts';
import { muscleBand, nameTag, pointMark } from './kineMarks';

const G = 9.81;
const SHANK = 0.0465, FOOT = 0.0145, SHANK_COM = 0.433; // Winter (2009)
const PAT_SHARE = 0.65; // the patella turns on the femur by this share of knee flexion (teaching value)

export async function buildKneeTorque(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'limb');
  const root = new THREE.Group();
  const pelvisG = new THREE.Group(), femurG = new THREE.Group(), tibiaG = new THREE.Group(), patG = new THREE.Group();
  for (const g of [pelvisG, femurG, tibiaG, patG]) {
    g.matrixAutoUpdate = false;
    root.add(g);
  }
  const verts = (m: THREE.Mesh) => {
    m.updateMatrix();
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix));
    return o;
  };
  const knee = V3(info.knee_centre), ankle = V3(info.ankle_centre), tub = V3(info.tibial_tuberosity);
  const pc = (info.posterior_condyles as number[][]).map(V3);
  const axP = pc[0].clone().add(pc[1]).multiplyScalar(0.5);
  let ax = pc[1].clone().sub(pc[0]).normalize();
  const rot = (p: THREE.Vector3, a: THREE.Vector3, ang: number) =>
    new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(a, ang)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  if (ankle.clone().applyMatrix4(rot(axP, ax, 0.2)).z > ankle.z) ax = ax.multiplyScalar(-1); // + flexes: the ankle goes back
  const hinge = kneeHinge(parts, info); // stage 63a: the tibia stays on the condyles as the knee bends
  let patInf = V3(info.patella_centre).add(V(0, -0.02, 0));
  const femurV: THREE.Vector3[] = [];
  for (const [name, m] of parts) {
    if (name === 'hip-bone') pelvisG.add(m);
    else if (name === 'tibia' || name === 'fibula') tibiaG.add(m);
    else if (name === 'patella') {
      patG.add(m);
      let low = Infinity;
      for (const p of verts(m)) if (p.y < low) {
        low = p.y;
        patInf = p;
      }
    } else {
      femurG.add(m);
      for (const p of verts(m)) if (p.y > knee.y - 0.04 && p.y < knee.y + 0.07) femurV.push(p);
    }
  }
  // a block for the foot (not on the model) and the floor
  const footBlock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.24), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8, transparent: true, opacity: 0.7 }));
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.006, 0.9), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 0.42), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 20), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 }));
  root.add(footBlock, floor, seat, cuff);

  const fP = forceArrow('#ea580c', 0.003), fT = forceArrow('#dc2626', 0.0025), fW = forceArrow('#7c3aed', 0.002), fC = forceArrow('#334155', 0.0025), fR = forceArrow('#16a34a', 0.0025);
  const arrows = [fT, fW, fC, fR, fP];
  for (const a of arrows) root.add(a.object, a.label);
  const armLine = line('#dc2626', 0.95), tendon = line('#dc2626', 0.7), ghostTendon = line('#f59e0b', 0.8), gLine = line('#16a34a', 0.6), momLine = line('#16a34a', 0.95);
  root.add(armLine, tendon, ghostTendon, gLine, momLine);
  const axisDot = dot('#7c3aed', 0.004);
  root.add(axisDot);
  const armTag = tag('#dc2626', 'measure', 'Extensor moment arm (solid red line)'), axisTag = tag('#7c3aed', 'name'), momTag = tag('#16a34a', 'measure', 'Load arm (solid green line)'), noteTag = tag('#0f766e');
  root.add(armTag.object, axisTag.object, momTag.object, noteTag.object);
  // stage 58c: the bones, the quadriceps and the tibial tuberosity on the model; the tendon and the ground reaction named
  const names = { fem: nameTag(), tib: nameTag(), pat: nameTag(), hip: nameTag(), cond: nameTag(), foot: nameTag() };
  for (const t of Object.values(names)) root.add(t.object);
  const quad = muscleBand('#b91c1c', 0.012), tubMark = pointMark('#7f1d1d');
  root.add(quad.object, quad.label, tubMark.object, tubMark.label);
  const tendonTag = tag('#dc2626', 'measure', 'Patellar tendon (thin red line)'), grfLineTag = tag('#16a34a', 'measure', 'Line of the ground reaction force (thin green line)');
  root.add(tendonTag.object, grfLineTag.object);
  const patC = V3(info.patella_centre);
  // stage 76: the tibial tuberosity apophysis (Osgood-Schlatter) and its growth plate, drawn on the tibia
  const apo = new THREE.Mesh(new THREE.SphereGeometry(0.014, 18, 12), new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.6 }));
  apo.scale.set(0.8, 1.6, 0.7);
  root.add(apo);
  const plate = line('#7c3aed', 0.95);
  root.add(plate);
  const apoTag = nameTag('#7c3aed'), plateTag = tag('#7c3aed', 'measure', 'Growth plate of the tuberosity (purple line)');
  root.add(apoTag.object, plateTag.object);

  let values: PlayValues = { mode: 'chain', chain: 'open', flex: 30, cuff: 3, mass: 70, patella: true, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const N = (n: number) => `${Math.round(n)} N`;
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const L = (n: number) => (n < 0.5 ? 0 : 0.03 + 0.14 * Math.sqrt(Math.min(n, 4000) / 1000));
  const vecOf = (f: THREE.Vector3) => f.clone().normalize().multiplyScalar(L(f.length()));
  /** distance from the knee axis (through q, along ax) to the line through p with direction u */
  const distTo = (q: THREE.Vector3, p: THREE.Vector3, u: THREE.Vector3) => {
    const w = p.clone().sub(q);
    const n = u.clone().cross(ax).normalize();
    return Math.abs(w.dot(n));
  };

  /** Pose the bones. Returns the transforms and the world points used by the forces. */
  function pose(chain: 'open' | 'closed', k: number) {
    let mFem: THREE.Matrix4, mPel: THREE.Matrix4;
    if (chain === 'open') {
      mPel = new THREE.Matrix4();
      mFem = new THREE.Matrix4().makeRotationAxis(ax, -90 * D2R); // hip flexed 90°: the thigh forwards on the seat
    } else {
      const s = 0.45 * k, f = k - s;
      // a positive turn about ax moves points below the axis backwards and points above it forwards
      const mTib0 = rot(ankle, ax, s * D2R); // the shank tilts forwards about the ankle: the knee comes forwards
      const k1 = axP.clone().applyMatrix4(mTib0);
      mFem = new THREE.Matrix4().makeTranslation(k1.x - axP.x, k1.y - axP.y, k1.z - axP.z).multiply(rot(axP, ax, -f * D2R)); // the hips go back
      mPel = mFem.clone().multiply(rot(V(), ax, (f + 0.5 * k) * D2R)); // the pelvis tips forwards (trunk lean)
    }
    const mTib = mFem.clone().multiply(hinge.tibia(k));
    const mPat = mFem.clone().multiply(hinge.patella(k, PAT_SHARE));
    pelvisG.matrix.copy(mPel);
    femurG.matrix.copy(mFem);
    tibiaG.matrix.copy(mTib);
    patG.matrix.copy(mPat);
    for (const g of [pelvisG, femurG, tibiaG, patG]) g.matrixWorldNeedsUpdate = true;
    return { mFem, mTib, mPat, kn: axP.clone().applyMatrix4(mFem), an: ankle.clone().applyMatrix4(mTib) };
  }

  /** The extensor moment arm with and without the patella (in the femur's frame, then compared). */
  function arms(k: number) {
    const mT = hinge.tibia(k), mP = hinge.patella(k, PAT_SHARE);
    const T = tub.clone().applyMatrix4(mT), P = patInf.clone().applyMatrix4(mP);
    const uWith = P.clone().sub(T).normalize();
    const withArm = distTo(axP, T, uWith);
    // without the patella: the tendon from the tuberosity lies on the most prominent part of the front of the femur
    let best = -Infinity, bestQ = P;
    for (const q of femurV) {
      if (q.y <= T.y + 0.005) continue;
      const a = Math.atan2(q.z - T.z, q.y - T.y);
      if (a > best) {
        best = a;
        bestQ = q;
      }
    }
    const uWo = bestQ.clone().sub(T).normalize();
    const woArm = distTo(axP, T, uWo);
    return { T, P, uWith, withArm, uWo, woArm, Q: bestQ };
  }

  /** Stage 75: the two tendon directions on the patella (femur frame) and the factor that turns tendon force into
   *  patellofemoral force (|u quadriceps − u tendon|, the patella taken as a frictionless pulley). */
  const QTOP = () => axP.clone().lerp(V(), 0.6).add(V(0, 0, 0.045));
  function pfOf(k: number) {
    const mP = hinge.patella(k, PAT_SHARE);
    const top = patC.clone().add(V(0, 0.022, 0.004)).applyMatrix4(mP);
    const uQ = QTOP().sub(top).normalize();
    const uT = arms(k).uWith.clone().multiplyScalar(-1); // the patellar tendon pulls the patella down towards the tuberosity
    const sum = uQ.clone().add(uT); // direction of the two tendon pulls together (into the femur)
    return { top, uQ, uT, factor: sum.length(), dir: sum.clone().normalize(), angle: Math.acos(Math.max(-1, Math.min(1, uQ.dot(uT.clone().multiplyScalar(-1))))) / D2R };
  }

  /** External knee torque (extension needed, N·m) for a chain at knee flexion k. */
  function torque(chain: 'open' | 'closed', k: number, mass: number, cuffKg: number) {
    const ps = pose(chain, k);
    const sh = ps.kn.clone().lerp(ps.an, SHANK_COM);
    const ftC = ps.an.clone().add(V(0, -0.04, 0.05));
    const BW = mass * G;
    // + means the weights try to flex the knee (the extensors must hold it)
    const hz = (p: THREE.Vector3) => (chain === 'open' ? p.z - ps.kn.z : ps.kn.z - p.z);
    if (chain === 'open') {
      const cuffP = ps.kn.clone().lerp(ps.an, 0.95);
      const t = SHANK * BW * hz(sh) + FOOT * BW * hz(ftC) + cuffKg * G * hz(cuffP);
      return { ...ps, t, sh, ftC, cuffP, cop: V(), grf: 0 };
    }
    const cop = V(ps.an.x, ps.an.y - 0.065, ps.an.z + 0.05);
    // ground reaction (half the body weight) acting up at the centre of pressure; the shank and foot weights down
    const t = (BW / 2) * (ps.kn.z - cop.z) - SHANK * BW * (ps.kn.z - sh.z) - FOOT * BW * (ps.kn.z - ftC.z);
    return { ...ps, t, sh, ftC, cuffP: V(), cop, grf: BW / 2 };
  }

  function update() {
    const mode = String(values.mode || 'chain');
    const show = values.hideAnswer !== true;
    const chain: 'open' | 'closed' = (mode === 'chain' || mode === 'pfj' || mode === 'osgood') && values.chain === 'closed' ? 'closed' : 'open';
    const k = anim !== undefined ? (chain === 'open' ? 90 * (1 - anim) : 100 * anim) : Math.max(0, Math.min(chain === 'open' ? 90 : 110, Number(values.flex ?? 30)));
    const mass = Math.max(30, Number(values.mass ?? 70));
    const cuffKg = chain === 'open' ? Math.max(0, Number(values.cuff ?? 0)) : 0;
    const patOn = mode !== 'pulley' || values.patella !== false;
    const BW = mass * G;
    // stage 76: the Osgood-Schlatter view keeps the knee where the squat puts it, so sitting extension stays in the frame
    const kRef = mode === 'osgood' ? torque('closed', 60, mass, 0).kn.clone() : undefined;
    const s = torque(chain, k, mass, cuffKg);
    if (kRef) root.position.copy(kRef).sub(s.kn);
    const a = arms(k);
    const arm = patOn ? a.withArm : a.woArm;
    const Ft = s.t > 0 ? s.t / arm : 0;
    patG.visible = patOn;
    for (const x of arrows) x.set(V(), V(), '', false);
    for (const l of [armLine, tendon, ghostTendon, gLine, momLine]) l.visible = false;
    for (const t of [armTag, axisTag, momTag, noteTag, tendonTag, grfLineTag]) t.set(V(), '', false);
    names.foot.set(V(), '', false);
    apo.visible = plate.visible = false;
    apoTag.set(V(), '', false);
    plateTag.set(V(), '', false);
    const toF = (p: THREE.Vector3) => p.clone().applyMatrix4(s.mFem); // femur frame to the view
    axisDot.visible = show;
    axisDot.position.copy(s.kn);
    axisTag.set(s.kn.clone().add(V(0, 0.035, -0.03)), 'Knee axis', show);
    // the tendon and the extensor moment arm
    const T = toF(a.T);
    const u = (patOn ? a.uWith : a.uWo).clone().transformDirection(s.mFem);
    setLine(tendon, T, T.clone().addScaledVector(u, 0.12));
    tendon.visible = show;
    if (mode === 'pulley' && !patOn) {
      setLine(ghostTendon, T, toF(a.P));
      ghostTendon.visible = show;
    }
    const w = s.kn.clone().sub(T);
    const foot = T.clone().addScaledVector(u, w.dot(u));
    setLine(armLine, s.kn, foot);
    armLine.visible = show;
    armTag.set(s.kn.clone().lerp(foot, 0.5).add(V(0, 0.01, 0.015)), `Extensor moment arm ${cm(arm)}`, show);
    fT.set(T, vecOf(u.clone().multiplyScalar(Ft)), `Patellar tendon: ${N(Ft)}`, show && Ft > 0.5);
    tendonTag.set(T.clone().addScaledVector(u, 0.1), patOn ? 'Patellar tendon: the line of pull of the quadriceps on the tibia' : 'Tendon on the femur (no patella): its line of pull', show);
    // names (always shown: they are not answers)
    names.fem.set(toF(axP.clone().lerp(V(), 0.45)), 'Femur', true);
    names.tib.set(s.kn.clone().lerp(s.an, 0.55), 'Tibia', true);
    names.pat.set(patC.clone().applyMatrix4(s.mPat), 'Patella (kneecap)', patOn);
    names.hip.set(V3(info.asis).add(V(0, 0.02, -0.03)).applyMatrix4(pelvisG.matrix), 'Hip bone (pelvis)', mode !== 'pfj' && mode !== 'osgood'); // the kneecap view is framed on the knee
    names.cond.set(toF(axP.clone().add(V(0, -0.005, -0.012))), 'Femoral condyles (the knee axis passes through them)', true);
    tubMark.set(T, 'Tibial tuberosity (where the patellar tendon inserts)', true);
    const qTop = toF(axP.clone().lerp(V(), 0.6).add(V(0, 0, 0.045)));
    const qLow = patOn ? patC.clone().add(V(0, 0.022, 0.004)).applyMatrix4(s.mPat) : toF(a.Q);
    quad.set(qLow, qTop, 'Quadriceps (pulls through the patella and its tendon)', true, 0.55);
    seat.visible = chain === 'open';
    seat.position.set(0, -0.05, 0.18);
    floor.visible = chain === 'closed';
    footBlock.visible = chain === 'closed';
    cuff.visible = chain === 'open' && cuffKg > 0.05;
    const r: Readout[] = [];
    if (chain === 'open') {
      cuff.position.copy(s.cuffP);
      cuff.quaternion.setFromUnitVectors(V(0, 1, 0), ax);
      const wv = (SHANK + FOOT) * BW;
      fW.set(s.sh, vecOf(V(0, -wv, 0)), `Weight of the shank and foot: ${N(wv)}`, show);
      fC.set(s.cuffP, vecOf(V(0, -cuffKg * G, 0)), `Cuff weight at the ankle: ${cuffKg} kg (${N(cuffKg * G)})`, show && cuffKg > 0.05);
      setLine(momLine, s.kn, V(s.kn.x, s.kn.y, s.cuffP.z));
      momLine.visible = show && cuffKg > 0.05;
      momTag.set(V(s.kn.x, s.kn.y + 0.02, (s.kn.z + s.cuffP.z) / 2), `Load arm ${cm(Math.abs(s.cuffP.z - s.kn.z))}`, show && cuffKg > 0.05);
    } else {
      floor.position.set(0, s.cop.y - 0.003, s.cop.z);
      footBlock.position.set(s.an.x, s.an.y - 0.04, s.an.z + 0.05);
      fR.set(s.cop, vecOf(V(0, s.grf, 0)), `Ground reaction force (the floor on the foot): half the body weight, ${N(s.grf)}`, show);
      grfLineTag.set(s.cop.clone().add(V(0, 0.55, 0)), 'Line of the ground reaction force', show);
      names.foot.set(s.an.clone().add(V(0, -0.04, 0.09)), 'Foot (drawn as a block)', true);
      setLine(gLine, s.cop, s.cop.clone().add(V(0, 0.9, 0)));
      gLine.visible = show;
      setLine(momLine, s.kn, V(s.kn.x, s.kn.y, s.cop.z));
      momLine.visible = show;
      momTag.set(V(s.kn.x, s.kn.y + 0.02, (s.kn.z + s.cop.z) / 2), `Moment arm of the ground reaction ${cm(Math.abs(s.kn.z - s.cop.z))}`, show);
    }
    r.push({ label: 'Knee flexion', value: `${Math.round(k)}°` });
    if (mode === 'osgood') {
      const stg = String(values.stage ?? 'apophyseal');
      const STG: Record<string, [string, number, string]> = {
        cartilage: ['Cartilage only (under about 11 years)', 0x60a5fa, 'The tuberosity is still cartilage'],
        apophyseal: ['Apophysis (about 11 to 14 years): the bony centre has formed', 0xf97316, 'The most vulnerable stage: the pull falls on a soft growth area'],
        epiphyseal: ['Joined to the tibial epiphysis (about 14 to 18 years)', 0xfbbf24, 'Less vulnerable as it joins the rest of the upper tibia'],
        bony: ['Fused to the tibia (over about 18 years)', 0xe9dfc9, 'Bone: no growth plate left; a bump may remain'],
      };
      const sg = STG[stg] ?? STG.apophyseal;
      const lift = stg === 'apophyseal' ? Math.min(0.004, (Ft / BW) * 0.0012) : stg === 'cartilage' ? Math.min(0.002, (Ft / BW) * 0.0005) : 0;
      const tibU = s.kn.clone().sub(s.an).normalize();
      apo.visible = true;
      (apo.material as THREE.MeshStandardMaterial).color.set(sg[1]);
      apo.position.copy(T).addScaledVector(u, lift).addScaledVector(tibU, -0.012).add(V(0, 0, -0.003));
      apo.quaternion.setFromUnitVectors(V(0, 1, 0), tibU);
      if (stg !== 'bony') {
        const back = T.clone().addScaledVector(tibU, -0.012).add(V(0, 0, -0.012));
        setLine(plate, back.clone().addScaledVector(tibU, 0.02), back.clone().addScaledVector(tibU, -0.025));
        plate.visible = true;
        plateTag.set(back.clone().addScaledVector(tibU, -0.03), 'Growth plate of the tuberosity', true);
      }
      apoTag.set(apo.position.clone().add(V(0, -0.015, 0.02)), `Tuberosity: ${sg[2].toLowerCase()}`, true);
      r.push({ label: 'Pull of the patellar tendon on the tuberosity = torque ÷ extensor moment arm', value: show ? (s.t > 0 ? `${N(Ft)} (${(Ft / BW).toFixed(2)} × body weight)` : 'None needed') : 'Answer hidden until the reveal', tone: show && Ft > 2 * BW ? 'warn' : undefined, bar: { share: Math.min(1, Ft / (4 * BW)), color: '#dc2626' } });
      r.push({ label: 'Stage of the tuberosity', value: `${sg[0]}: ${sg[2]}` });
      const pts2: [number, number][] = [];
      for (let x = 0; x <= 90; x += 5) { const so = torque(chain, x, mass, cuffKg); pts2.push([x, (Math.max(0, so.t) / arms(x).withArm) / BW]); }
      torque(chain, k, mass, cuffKg);
      if (show) r.push({ label: 'Tendon pull across the range', value: `${(Ft / BW).toFixed(2)} × body weight`, curve: { title: 'Patellar tendon pull on the tuberosity (× body weight) against knee flexion', x: 'Knee flexion (°)', y: '× body weight', xMin: 0, xMax: 90, yMin: 0, yMax: Math.max(0.5, ...pts2.map((q) => q[1])) * 1.1, series: [{ label: chain === 'open' ? 'Sitting knee extension' : 'Squat', color: '#dc2626', points: pts2 }], at: [Math.min(90, k), Ft / BW] } });
      r.push({ label: 'Osgood-Schlatter disease', value: 'Repeated pulls of the strong patellar tendon on the soft tuberosity during the growth spurt: pain and a tender, often enlarged bump just below the knee, worse with running, jumping, kneeling, squatting and stairs' });
      r.push({ label: 'Who', value: 'Active young people in the growth spurt: about 10 to 15 years in boys and 8 to 13 in girls; both knees in 20–30%' });
      r.push({ label: 'Care', value: 'Self-limiting: load management (less jumping and deep squatting while it is sore), ice, stretching and strengthening the thigh muscles; the pain settles as the tuberosity fuses, though a bump may stay' });
      r.push({ label: 'Measured and teaching', value: 'Measured: the knee axis, the tuberosity, the tendon line and the moment arm on these adult bones. Teaching: the apophysis drawing, its lift with the pull, the squat pose' });
      out = r;
      return;
    }
    if (mode === 'pfj') {
      const pf = pfOf(k), Fpf = Ft * pf.factor;
      const at = toF(patC.clone().applyMatrix4(hinge.patella(k, PAT_SHARE)));
      const dirW = pf.dir.clone().applyMatrix4(new THREE.Matrix4().extractRotation(s.mFem));
      fP.set(at.clone().addScaledVector(dirW, -L(Fpf) - 0.004), dirW.clone().multiplyScalar(L(Fpf)), `Kneecap pressed on the femur: ${N(Fpf)}`, show && Fpf > 0.5);
      r.push({ label: 'Patellar tendon force = torque ÷ extensor moment arm', value: s.t > 0 ? `${N(Ft)} (${(Ft / BW).toFixed(2)} × body weight)` : 'None needed' });
      r.push({ label: 'Angle between the quadriceps line and the patellar tendon (measured on the posed bones)', value: `${Math.round(pf.angle)}°` });
      r.push({ label: 'Patellofemoral force = tendon force × the pull of the two tendons together', value: show ? (Fpf > 0.5 ? `${N(Fpf)} (${(Fpf / BW).toFixed(2)} × body weight)` : 'Almost none') : 'Answer hidden until the reveal', tone: show && Fpf > 2 * BW ? 'warn' : undefined,
        bar: { share: Math.min(1, Fpf / (5 * BW)), color: '#ea580c' } });
      const ptsO: [number, number][] = [], ptsC: [number, number][] = [];
      for (let x = 0; x <= 90; x += 5) {
        const fo = pfOf(x).factor, so = torque('open', x, mass, chain === 'open' ? cuffKg : Number(values.cuff ?? 3)), sc = torque('closed', x, mass, 0), ar = arms(x).withArm;
        ptsO.push([x, (Math.max(0, so.t) / ar) * fo / BW]);
        ptsC.push([x, (Math.max(0, sc.t) / ar) * fo / BW]);
      }
      torque(chain, k, mass, cuffKg); // pose back
      const yMax = Math.max(0.5, ...ptsO.map((q) => q[1]), ...ptsC.map((q) => q[1])) * 1.1;
      if (show) r.push({ label: 'Patellofemoral force across the range', value: `${(Fpf / BW).toFixed(2)} × body weight`, curve: {
        title: 'Patellofemoral force (× body weight) against knee flexion', x: 'Knee flexion (°)', y: '× body weight', xMin: 0, xMax: 90, yMin: 0, yMax,
        series: [{ label: 'Sitting knee extension (cuff weight)', color: '#334155', points: ptsO, dashed: chain !== 'open' }, { label: 'Squat (body weight)', color: '#ea580c', points: ptsC, dashed: chain !== 'closed' }],
        at: [Math.min(90, k), Fpf / BW] } });
      r.push({ label: chain === 'open' ? 'Sitting knee extension' : 'Squat', value: chain === 'open' ? 'The force is modest in mid-range and lowest in deep flexion; with a heavier cuff it rises towards full extension, where the tendons pull almost in line and the contact area on the patella is small' : 'The force rises steeply with depth: more torque and the two tendons pulling at a sharper angle; the contact area also grows as the knee bends' });
      r.push({ label: 'Published peak forces (healthy adults)', value: 'Walking 0.9, stair ascent 3.2, stair descent 2.8, running 5.2 × body weight; with kneecap pain 0.8, 2.5, 2.6 and 4.1' });
      r.push({ label: 'Measured on these bones and teaching values', value: 'Measured: the knee axis, the tuberosity, the patella and the two tendon directions on the posed bones. Teaching: the patella as a frictionless pulley (in life the quadriceps and patellar tendon forces differ with the angle), the squat pose, the patella turning 65% of the knee angle' });
      out = r;
      return;
    }
    if (mode === 'pulley') {
      r.push({ label: 'Extensor moment arm with the patella (knee axis to the patellar tendon, measured)', value: cm(a.withArm), tone: patOn ? 'ok' : undefined });
      r.push({ label: 'Without the patella (the tendon on the front of the femur, measured)', value: cm(a.woArm), tone: patOn ? undefined : 'warn' });
      r.push({ label: 'The patella lengthens the moment arm by', value: `${((a.withArm - a.woArm) * 1000).toFixed(0)} mm (${Math.round(((a.withArm - a.woArm) / Math.max(a.woArm, 1e-4)) * 100)}%)` });
    }
    r.push({ label: chain === 'open' ? 'External torque = each weight × its horizontal distance from the knee' : 'External torque = ground reaction × its distance from the knee, less the shank and foot', value: `${s.t.toFixed(1)} N·m ${s.t >= 0 ? '(tends to flex the knee)' : '(tends to extend the knee)'}` });
    r.push({ label: 'Patellar tendon force = torque ÷ extensor moment arm', value: s.t > 0 ? `${N(Ft)} (${(Ft / BW).toFixed(2)} × body weight)` : 'None needed', tone: Ft > BW ? 'warn' : undefined });
    if (mode === 'pulley') {
      const Fw = s.t > 0 ? s.t / a.withArm : 0, Fo = s.t > 0 ? s.t / a.woArm : 0;
      r.push({ label: 'Without the patella the quadriceps must pull', value: `${Math.round(((Fo - Fw) / Math.max(Fw, 1e-6)) * 100)}% harder for the same torque`, tone: 'warn' });
    }
    // torque across the range for both chains
    const ptsO: [number, number][] = [], ptsC: [number, number][] = [];
    for (let x = 0; x <= 90; x += 5) {
      ptsO.push([x, torque('open', x, mass, chain === 'open' ? cuffKg : Number(values.cuff ?? 3)).t]);
      ptsC.push([x, torque('closed', x, mass, 0).t]);
    }
    torque(chain, k, mass, cuffKg); // pose back
    const pick = mode === 'chain' ? [ptsO, ptsC] : [ptsO];
    const yMin = Math.min(0, ...pick.flat().map((q) => q[1])), yMax = Math.max(5, ...pick.flat().map((q) => q[1])) * 1.1;
    r.push({ label: 'External knee torque across the range', value: `${s.t.toFixed(1)} N·m`, curve: {
      title: 'External knee flexion torque against knee flexion', x: 'Knee flexion (°)', y: 'Torque (N·m)', xMin: 0, xMax: 90, yMin, yMax,
      series: mode === 'chain'
        ? [{ label: 'Open chain (sitting, cuff weight)', color: '#334155', points: ptsO, dashed: chain !== 'open' }, { label: 'Closed chain (squat, body weight)', color: '#16a34a', points: ptsC, dashed: chain !== 'closed' }]
        : [{ label: 'Sitting knee extension', color: '#334155', points: ptsO }],
      at: [Math.min(90, k), s.t] } });
    if (mode === 'chain') r.push({ label: chain === 'open' ? 'Open chain: the foot is free' : 'Closed chain: the foot is fixed on the floor', value: chain === 'open' ? 'Torque is largest near full extension; the tendon pulls the tibia forwards' : 'Torque is largest in deep flexion; the hip and ankle move with the knee' });
    r.push({ label: 'Measured on these bones', value: 'Knee axis through the posterior condyles; the tibial tuberosity; the lowest point of the patella; the front of the lower femur' });
    out = r;
  }

  return {
    object: root,
    labels: [...arrows.map((x) => x.label), apoTag.object, plateTag.object, armTag.object, axisTag.object, momTag.object, noteTag.object, tendonTag.object, grfLineTag.object, ...Object.values(names).map((t) => t.object), quad.label, tubMark.label],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.6, t % 6) * (1 - sm(3.4, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
