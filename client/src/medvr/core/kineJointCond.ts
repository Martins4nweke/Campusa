// Joint conditions and fractures (stage 75) on real Z-Anatomy bones.
//   mode 'fai'    femoroacetabular impingement on the limb model (hip bone and femur; origin = centre of the femoral head).
//                 The neck is turned to 15° of anteversion at its base (these bones measure about 0°, as in the hip angles
//                 view). The rim of the socket is found on the hip bone (where the bone ends around the head, by direction);
//                 the front-top (anterosuperior) rim point is the one that meets the neck in flexion with adduction and
//                 internal rotation. Contact when the angle at the head centre between that rim point and the neck axis falls
//                 to the head-neck junction angle (alpha): 36° normal (a teaching value) rising with a cam bump (drawn on the
//                 bone); a pincer rim reaches further over the head (drawn as a lip). The gap is that angle on the head surface.
//   mode 'wrist'  wrist fractures on the hand model (distal radius and ulna, carpals, hand): Colles (dorsal tilt, the dinner
//                 fork), Smith (palmar tilt) and the scaphoid (waist or proximal pole, with the blood supply entering near
//                 the distal pole). The radius is cut on the real bone; the volar tilt of the joint surface is measured.
//   mode 'tendon' four common tendon problems, each on its own real joint model, one shown at a time: the supraspinatus
//                 (shoulder model: the greater tubercle found on the humerus, its distance to the acromion measured as
//                 the arm rises with a 2 : 1 glenohumeral to scapular share), the Achilles (foot model: the insertion and
//                 the back-top corner of the calcaneus found on the bone; the tendon length and whether the corner
//                 presses into the tendon line measured as the ankle moves), the patellar tendon (limb model with the
//                 knee hinge: inferior pole of the patella to the tibial tuberosity, the extensor moment arm measured)
//                 and the common extensor origin at the lateral elbow (elbow model: the lateral epicondyle found on the
//                 humerus; the hand is a drawn block and the tendon path past the wrist is a drawing).
//   mode 'fx'     hip and ankle fractures: the femoral neck (inside the capsule) or the trochanteric region (outside it) on
//                 the limb model, and the fibula at Weber A, B or C on the foot model, each centred in the same view.
// Sources in the pack: an updated FAI review (2022) and threshold pages; StatPearls (Colles); WikiMSK (scaphoid); a hospital
// medicine article on proximal femoral fractures; Radiology Assistant (Weber and Lauge-Hansen).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, kneeHinge, loadJoint, sm, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';
import { splitMesh, tube } from './kineSpineCond';

const rotAbout = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis.clone().normalize(), a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
const T = (v: THREE.Vector3) => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);

/** Bake a loaded mesh's transform into its positions (so the vertices can be changed in the model frame). */
function bake(m: THREE.Mesh) {
  m.updateMatrix();
  const g = m.geometry.clone();
  g.applyMatrix4(m.matrix);
  m.geometry = g;
  m.position.set(0, 0, 0);
  m.quaternion.identity();
  m.scale.set(1, 1, 1);
  g.computeVertexNormals();
  return m;
}
const vertsOf = (m: THREE.Mesh) => {
  m.updateMatrix();
  const a = m.geometry.getAttribute('position');
  const o: THREE.Vector3[] = [];
  for (let i = 0; i < a.count; i++) o.push(V().fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(m.matrix));
  return o;
};
const setColor = (m: THREE.Mesh, c: number) => {
  for (const mat of Array.isArray(m.material) ? m.material : [m.material]) (mat as THREE.MeshStandardMaterial).color?.set(c);
};

// =====================================================================================================================
export async function buildJointCond(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'fai');
  if (mode === 'wrist') return buildWrist(base, preset);
  if (mode === 'fx') return buildFx(base, preset);
  if (mode === 'tendon') return buildTendon(base, preset);
  return buildFai(base, preset);
}

// ---------------------------------------------------------------------------------------------------------------------
async function buildFai(base: string, preset: PlayValues): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'limb');
  const root = new THREE.Group();
  const femG = new THREE.Group(), proxG = new THREE.Group(), tibG = new THREE.Group(), patG = new THREE.Group();
  for (const g of [femG, proxG, tibG, patG]) { g.matrixAutoUpdate = false; root.add(g); }
  const R: number = info.head_radius;
  const neck0 = V3(info.neck_axis).normalize(); // towards the head
  const shaftDown = V3(info.shaft_axis_down).normalize();
  const neckBase = V3(info.neck_base);
  const knee = V3(info.knee_centre);
  const up = knee.clone().negate().normalize(); // the femur's long axis (knee to head)
  const hinge = kneeHinge(parts, info);
  let hip: THREE.Mesh | undefined;
  const prox: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (name === 'hip-bone') { hip = m; root.add(m); }
    else if (name === 'femur-head' || name === 'femur-low') { bake(m); proxG.add(m); prox.push(m); }
    else if (name === 'tibia' || name === 'fibula') tibG.add(m);
    else if (name === 'patella') patG.add(m);
    else femG.add(m);
  }
  // anteversion: turn the head and neck forwards about the shaft at the neck base, then keep the head centred
  const ANTE = 15;
  const anteAx = V().applyMatrix4(rotAbout(neckBase, shaftDown, 0.05)).z > 0 ? shaftDown.clone() : shaftDown.clone().negate();
  const A = rotAbout(neckBase, anteAx, ANTE * D2R);
  const hc = V().applyMatrix4(A);
  const proxM = T(hc.clone().negate()).multiply(A), distM = T(hc.clone().negate());
  const nDir = neck0.clone().transformDirection(proxM).negate(); // from the head centre down the neck
  // the femoral parts (head and neck) as base positions in the femur's frame, so a cam bump can be added
  const proxBase = prox.map((m) => (m.geometry.getAttribute('position').array as Float32Array).slice());
  // the anterosuperior direction on the femur, at right angles to the neck
  const asupF = V(0, 0.6, 0.8).sub(nDir.clone().multiplyScalar(nDir.dot(V(0, 0.6, 0.8)))).normalize();

  // the socket: opening direction and the rim (where the bone ends around the head), from the real hip bone
  const hipV = hip ? vertsOf(hip) : [];
  const near = hipV.filter((p) => p.length() > R - 0.001 && p.length() < R + 0.008);
  const deep = near.filter((p) => p.length() < R + 0.004).reduce((s, p) => s.add(p.clone().normalize()), V()).normalize();
  const op = deep.clone().negate(); // out of the socket
  const e1 = op.clone().cross(V(0, 0, 1)).normalize(), e2 = op.clone().cross(e1).normalize();
  const rim: { az: number; ang: number; dir: THREE.Vector3 }[] = [];
  for (let b = 0; b < 360; b += 10) {
    let best: { ang: number; dir: THREE.Vector3 } | null = null;
    for (const p of near) {
      const d = p.clone().normalize();
      const az = (Math.atan2(d.dot(e2), d.dot(e1)) / D2R + 360) % 360;
      if (az < b || az >= b + 10) continue;
      const ang = Math.acos(Math.min(1, Math.max(-1, d.dot(op)))) / D2R;
      if (!best || ang < best.ang) best = { ang, dir: d };
    }
    if (best) rim.push({ az: b + 5, ...best });
  }
  const asRim = [...rim].sort((a, b) => b.dir.dot(V(0, 0.6, 0.8)) - a.dir.dot(V(0, 0.6, 0.8))).slice(0, 3);
  const E = asRim.reduce((s, r) => s.add(r.dir), V()).normalize();
  const eAz = (Math.atan2(E.dot(e2), E.dot(e1)) / D2R + 360) % 360;
  const rimAt = (az: number) => {
    const r0 = rim.reduce((b, r) => (Math.abs(((r.az - az + 540) % 360) - 180) < Math.abs(((b.az - az + 540) % 360) - 180) ? r : b), rim[0]);
    return r0;
  };
  const dirAt = (az: number, ang: number) => op.clone().multiplyScalar(Math.cos(ang * D2R)).add(e1.clone().multiplyScalar(Math.sin(ang * D2R) * Math.cos(az * D2R))).add(e2.clone().multiplyScalar(Math.sin(ang * D2R) * Math.sin(az * D2R)));

  // drawings
  const labrum = tube(0x60a5fa, 0.9), pinch = tube(0xdc2626, 1), lip = tube(0xd6c7a1, 1);
  root.add(labrum.mesh, pinch.mesh, lip.mesh);
  const contact = pointMark('#dc2626', 0.0025);
  const nmHip = nameTag(), nmFem = nameTag(), nmHead = nameTag(), nmLab = nameTag('#2563eb'), nmCam = tag('#b45309'), nmLip = tag('#b45309'), nmRim = nameTag('#0f766e');
  const arc = angleArc('#7c3aed', 'Angle from the neck to the front-top rim (purple arc)');
  const neckLine = measureLine('#7c3aed', 'Axis of the femoral neck (dashed purple line)');
  const labels: THREE.Object3D[] = [];
  for (const t of [nmHip, nmFem, nmHead, nmLab, nmCam, nmLip, nmRim]) { root.add(t.object); labels.push(t.object); }
  root.add(contact.object, contact.label, arc.object, arc.label, neckLine.object, neckLine.label);
  labels.push(contact.label, arc.label, neckLine.label);

  let values: PlayValues = { morph: 'normal', size: 70, flex: 90, add: 10, ir: 20, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  let lastCam = -1;
  const ALPHA0 = 36;
  const num = (k: string, d: number) => (values[k] === undefined ? d : Number(values[k]));

  function shapeCam(h: number) {
    if (Math.abs(h - lastCam) < 1e-6) return;
    lastCam = h;
    prox.forEach((m, i) => {
      const b = proxBase[i];
      const attr = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      const p = V();
      for (let j = 0; j < attr.count; j++) {
        p.set(b[j * 3], b[j * 3 + 1], b[j * 3 + 2]);
        const q = p.clone().applyMatrix4(proxM); // in the femur frame
        const r = q.length();
        let dsp = 0;
        if (h > 0 && r < R + 0.0015 && r > R * 0.5) {
          const d = q.clone().normalize();
          const th = Math.acos(Math.min(1, Math.max(-1, d.dot(nDir)))) / D2R;
          const t = d.clone().sub(nDir.clone().multiplyScalar(d.dot(nDir))).normalize();
          const az = Math.acos(Math.min(1, Math.max(-1, t.dot(asupF)))) / D2R;
          dsp = h * Math.exp(-(((th - 46) / 13) ** 2)) * Math.exp(-((az / 45) ** 2));
        }
        // move outwards from the head centre, in the part's own frame
        const out = q.clone().normalize().multiplyScalar(dsp);
        const inv = proxM.clone().invert();
        const p2 = q.clone().add(out).applyMatrix4(inv);
        attr.setXYZ(j, p2.x, p2.y, p2.z);
      }
      attr.needsUpdate = true;
      m.geometry.computeVertexNormals();
    });
  }

  function update() {
    const show = values.hideAnswer !== true;
    const morph = String(values.morph ?? 'normal');
    const size = Math.max(0, Math.min(100, num('size', 70))) / 100;
    const cam = morph === 'cam' || morph === 'mixed' ? size : 0;
    const pin = morph === 'pincer' || morph === 'mixed' ? size : 0;
    let flex = num('flex', 90), add = num('add', 10), ir = num('ir', 20);
    if (anim !== undefined) {
      const a1 = sm(0, 0.35, anim) * (1 - sm(0.8, 1, anim)), a2 = sm(0.35, 0.65, anim) * (1 - sm(0.8, 1, anim));
      flex = 95 * a1; add = 10 * a2; ir = 35 * a2;
    }
    shapeCam(cam * 0.0035);
    const M = new THREE.Matrix4().makeRotationAxis(V(1, 0, 0), -flex * D2R).multiply(new THREE.Matrix4().makeRotationAxis(V(0, 0, 1), add * D2R)).multiply(new THREE.Matrix4().makeRotationAxis(up, ir * D2R));
    const kneeK = Math.min(100, flex);
    femG.matrix.copy(M.clone().multiply(distM));
    proxG.matrix.copy(M.clone().multiply(proxM));
    tibG.matrix.copy(M.clone().multiply(distM).multiply(hinge.tibia(kneeK)));
    patG.matrix.copy(M.clone().multiply(distM).multiply(hinge.patella(kneeK, 0.65)));
    for (const g of [femG, proxG, tibG, patG]) g.matrixWorldNeedsUpdate = true;
    const n = nDir.clone().transformDirection(M);
    const alpha = ALPHA0 + 30 * cam;
    const pincerDeg = 12 * pin;
    const beta = Math.acos(Math.min(1, Math.max(-1, E.dot(n)))) / D2R - pincerDeg;
    const gapDeg = beta - alpha;
    const gapMm = (gapDeg * D2R) * R * 1000;
    const hitNow = gapDeg <= 0;
    // labrum along the rim (and the pincer lip), the pinched part red
    const ring: THREE.Vector3[] = [], pinchPts: THREE.Vector3[] = [], lipPts: THREE.Vector3[] = [];
    for (let az = 0; az <= 360; az += 10) {
      const r0 = rimAt(az % 360);
      const da = Math.abs(((az - eAz + 540) % 360) - 180);
      const w = Math.exp(-((da / 45) ** 2));
      const extra = pincerDeg * w;
      ring.push(dirAt(az % 360, r0.ang - extra).multiplyScalar(R + 0.0012));
      if (da < 40) {
        if (hitNow) pinchPts.push(dirAt(az % 360, r0.ang - extra).multiplyScalar(R + 0.0014));
        if (pin > 0.02) lipPts.push(dirAt(az % 360, r0.ang - extra * 0.5).multiplyScalar(R + 0.0022));
      }
    }
    labrum.set(ring, () => 0.0013, 72, 8);
    if (pinchPts.length > 1 && show) pinch.set(pinchPts, () => 0.0019, 24, 8); else pinch.mesh.visible = false;
    if (lipPts.length > 1) lip.set(lipPts, () => 0.0012 + 0.0016 * pin, 24, 8); else lip.mesh.visible = false;
    const Ep = E.clone().multiplyScalar(R + 0.001);
    contact.set(Ep, hitNow ? 'Contact: the labrum is pinched' : '', hitNow && show);
    neckLine.set(V(), n.clone().multiplyScalar(0.06), '', true);
    arc.set(V(), n, E, R * 0.8, show ? `${(beta + pincerDeg).toFixed(0)}°${pincerDeg > 0.5 ? ` (${beta.toFixed(0)}° with the pincer)` : ''}` : '', true);
    nmHip.set(V(-0.01, 0.05, 0.0), 'Hip bone (acetabulum)', true);
    nmFem.set(V(-0.03, -0.12, 0).applyMatrix4(M), 'Femur', true);
    nmHead.set(n.clone().multiplyScalar(-R * 0.4).add(V(0, R * 0.6, 0)), 'Femoral head', true);
    nmLab.set(ring[Math.round(((eAz + 120) % 360) / 10)], 'Labrum on the rim (drawn)', true);
    nmRim.set(Ep.clone().multiplyScalar(1.15), 'Front-top (anterosuperior) rim', true);
    const camAt = nDir.clone().multiplyScalar(Math.cos(46 * D2R)).add(asupF.clone().multiplyScalar(Math.sin(46 * D2R))).multiplyScalar(R + 0.002).applyMatrix4(M);
    nmCam.set(camAt, cam > 0.02 ? 'Cam bump at the head-neck junction (drawn)' : '', cam > 0.02);
    nmLip.set(lipPts[Math.floor(lipPts.length / 2)] ?? V(), pin > 0.02 ? 'Pincer: the rim covers more of the head (drawn)' : '', pin > 0.02);
    const r: Readout[] = [];
    r.push({ label: anim !== undefined ? 'Playing' : 'Hip position', value: `Flexion ${flex.toFixed(0)}°, adduction ${add.toFixed(0)}°, internal rotation ${ir.toFixed(0)}°${anim !== undefined ? ' (the FADIR test)' : ''}` });
    r.push({ label: 'Shape', value: morph === 'normal' ? 'Normal' : morph === 'cam' ? `Cam: a bump on the head-neck junction (${Math.round(size * 100)}%)` : morph === 'pincer' ? `Pincer: the socket rim covers too much (${Math.round(size * 100)}%)` : `Mixed cam and pincer (${Math.round(size * 100)}%)` });
    r.push({ label: 'Alpha angle (teaching value tied to the bump)', value: `${alpha.toFixed(0)}°${alpha > 55 ? ' (over 55°: cam shape)' : ' (normal)'}`, tone: alpha > 55 ? 'warn' : undefined });
    r.push({ label: 'Lateral centre-edge angle (teaching value)', value: `${(30 + pincerDeg).toFixed(0)}°${30 + pincerDeg > 39 ? ' (over 39°: pincer over-coverage)' : ' (normal 25 to 39°)'}`, tone: 30 + pincerDeg > 39 ? 'warn' : undefined });
    r.push({ label: 'Angle from the neck axis to the front-top rim (measured on these bones as they move)', value: `${(beta + pincerDeg).toFixed(0)}°` });
    r.push({ label: 'Gap between the head-neck junction and the rim, along the head', value: show ? (hitNow ? `Contact (${gapMm.toFixed(1)} mm): the junction drives into the labrum and rim` : `${gapMm.toFixed(1)} mm`) : 'Answer hidden until the reveal', tone: show ? (hitNow ? 'bad' : gapMm < 2 ? 'warn' : 'ok') : undefined, bar: { share: Math.max(0, Math.min(1, gapMm / 15)), color: hitNow ? '#b91c1c' : '#0f766e' } });
    // internal rotation at which contact starts, at this flexion and adduction, for normal and for this shape
    const irAt = (a0: number, p0: number) => {
      for (let x = -30; x <= 60; x += 1) {
        const Mx = new THREE.Matrix4().makeRotationAxis(V(1, 0, 0), -flex * D2R).multiply(new THREE.Matrix4().makeRotationAxis(V(0, 0, 1), add * D2R)).multiply(new THREE.Matrix4().makeRotationAxis(up, x * D2R));
        const b = Math.acos(Math.min(1, Math.max(-1, E.dot(nDir.clone().transformDirection(Mx))))) / D2R - p0;
        if (b <= a0) return x;
      }
      return NaN;
    };
    const irN = irAt(ALPHA0, 0), irS = irAt(alpha, pincerDeg);
    r.push({ label: `Internal rotation before contact at ${flex.toFixed(0)}° flexion`, value: `${Number.isFinite(irS) ? `${irS}°` : 'over 60°'}${morph !== 'normal' ? ` (normal shape: ${Number.isFinite(irN) ? `${irN}°` : 'over 60°'})` : ''}`, tone: show && Number.isFinite(irS) && irS < 10 ? 'bad' : undefined });
    r.push({ label: 'Clinical picture', value: 'Groin pain with deep flexion and turning in; flexion often limited near 90° and internal rotation much reduced; FADIR reproduces the pain (see Special tests by joint, hip)' });
    r.push({ label: 'On these bones', value: 'The rim is found on the real hip bone; the neck is set to 15° anteversion (these bones measure about 0°); the junction angle (36° normal), the bump and the lip are teaching values' });
    out = r;
  }
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 6) / 6; update(); },
    readouts: () => out,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
async function buildWrist(base: string, preset: PlayValues): Promise<BuiltAsset> {
  const { parts } = await loadJoint(base, 'hand');
  const root = new THREE.Group();
  const fixedG = new THREE.Group(), distG = new THREE.Group(), proxScG = new THREE.Group();
  for (const g of [fixedG, distG, proxScG]) { g.matrixAutoUpdate = false; root.add(g); }
  // frame of the hand model: +y towards the elbow, +z palmar, -x radial (thumb side)
  const CUT_Y = 0.024; // the radius is cut 2 cm above its distal end (about 20 mm: a distal metaphyseal fracture)
  let radDistal: THREE.Mesh | undefined, radProx: THREE.Mesh | undefined, scDist: THREE.Mesh | undefined, scProx: THREE.Mesh | undefined;
  const radiusV: THREE.Vector3[] = [];
  let scC = V(), scAx = V(1, 0, 0);
  for (const [name, m] of parts) {
    if (name === 'radius') {
      radiusV.push(...vertsOf(m));
      const [lo, hi] = splitMesh(m, (p) => p.y > CUT_Y);
      radDistal = lo; radProx = hi;
      distG.add(lo); fixedG.add(hi);
    } else if (name === 'ulna') fixedG.add(m);
    else if (name === 'scaphoid') {
      const vs = vertsOf(m);
      scC = vs.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / vs.length);
      // the scaphoid's long axis (from the distal pole on the thumb side to the proximal pole beside the lunate)
      const a = V(0.903, 0.057, -0.425).normalize();
      scAx = a;
      const along = vs.map((p) => p.clone().sub(scC).dot(a));
      const lo = Math.min(...along), hi = Math.max(...along);
      const cutWaist = lo + 0.55 * (hi - lo), cutPole = lo + 0.78 * (hi - lo);
      (m.userData as Record<string, number>).waist = cutWaist;
      (m.userData as Record<string, number>).pole = cutPole;
      const [d, p] = splitMesh(m, (q) => q.clone().sub(scC).dot(a) > cutWaist);
      scDist = d; scProx = p;
      distG.add(d); proxScG.add(p);
      const [d2, p2] = splitMesh(m, (q) => q.clone().sub(scC).dot(a) > cutPole);
      d2.visible = p2.visible = false;
      d2.name = 'scaph-d2'; p2.name = 'scaph-p2';
      distG.add(d2); proxScG.add(p2);
    } else distG.add(m);
  }
  // the distal radius joint surface: the most distal points on the dorsal (-z) and palmar (+z) lips
  const low = radiusV.filter((p) => p.y < 0.012 && p.x > -0.018 && p.x < 0.0);
  const dorsalLip = low.filter((p) => p.z < -0.012).reduce((b, p) => (p.y < b.y ? p : b), V(0, 1, 0));
  const palmarLip = low.filter((p) => p.z > -0.004).reduce((b, p) => (p.y < b.y ? p : b), V(0, 1, 0));
  const tiltOf = (d: THREE.Vector3, p: THREE.Vector3) => Math.atan2(d.y - p.y, p.z - d.z) / D2R; // + = faces palmar (volar tilt)
  const tilt0 = tiltOf(dorsalLip, palmarLip);
  const dorsalCortex = radiusV.filter((p) => Math.abs(p.y - CUT_Y) < 0.003).reduce((b, p) => (p.z < b.z ? p : b), V(0, 0, 1));
  const palmarCortex = radiusV.filter((p) => Math.abs(p.y - CUT_Y) < 0.003).reduce((b, p) => (p.z > b.z ? p : b), V(0, 0, -1));

  const nerve = tube(0xfacc15, 1), artery = tube(0xdc2626, 1);
  root.add(nerve.mesh, artery.mesh);
  const lipLine = measureLine('#7c3aed', 'Joint surface of the radius, lip to lip (dashed purple line)');
  const axisLine = measureLine('#0f766e', 'Long axis of the radius (dashed teal line)');
  const forceA = tag('#ea580c');
  const nm = { rad: nameTag(), ulna: nameTag(), sc: nameTag(), lun: nameTag(), frag: tag('#dc2626'), nerve: nameTag('#a16207'), art: nameTag('#dc2626'), prox: tag('#7c3aed') };
  const labels: THREE.Object3D[] = [];
  for (const t of Object.values(nm)) { root.add(t.object); labels.push(t.object); }
  for (const l of [lipLine, axisLine]) { root.add(l.object, l.label); labels.push(l.label); }
  root.add(forceA.object); labels.push(forceA.object);
  const fallArrow = new THREE.ArrowHelper(V(0, 1, 0), V(), 0.04, 0xea580c, 0.012, 0.008);
  root.add(fallArrow);

  let values: PlayValues = { fx: 'colles', disp: 70, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  function update() {
    const show = values.hideAnswer !== true;
    const fx = String(values.fx ?? 'colles');
    let d = Math.max(0, Math.min(100, Number(values.disp ?? 70))) / 100;
    if (anim !== undefined) d *= sm(0.35, 0.7, anim) * (1 - sm(0.9, 1, anim));
    const radFx = fx === 'colles' || fx === 'smith';
    const scFx = fx === 'waist' || fx === 'pole';
    // the distal fragment turns about the cortex that stays in contact (dorsal for Colles, palmar for Smith)
    let Md = new THREE.Matrix4();
    let tiltChange = 0;
    if (radFx) {
      tiltChange = (fx === 'colles' ? -1 : 1) * 32 * d;
      const hingeP = fx === 'colles' ? dorsalCortex : palmarCortex;
      Md = T(V(0, 0.004 * d, (fx === 'colles' ? -0.004 : 0.004) * d)).multiply(rotAbout(hingeP, V(1, 0, 0), (fx === 'colles' ? 1 : -1) * 32 * d * D2R));
      // sign check: a Colles tilt must turn the joint surface to face backwards (dorsally)
      const dl = dorsalLip.clone().applyMatrix4(Md), pl = palmarLip.clone().applyMatrix4(Md);
      if (Math.sign(tiltOf(dl, pl) - tilt0) !== Math.sign(tiltChange) && Math.abs(tiltChange) > 0.1) Md = T(V(0, 0.004 * d, (fx === 'colles' ? -0.004 : 0.004) * d)).multiply(rotAbout(hingeP, V(1, 0, 0), -(fx === 'colles' ? 1 : -1) * 32 * d * D2R));
    }
    distG.matrix.copy(Md);
    const Mp = scFx ? T(scAx.clone().multiplyScalar(0.0018 * d)).multiply(rotAbout(scC, V(0, 0, 1), 10 * d * D2R)) : new THREE.Matrix4();
    proxScG.matrix.copy(Mp);
    for (const g of [distG, proxScG]) g.matrixWorldNeedsUpdate = true;
    // which scaphoid pieces show
    distG.traverse((o) => { if (o.name === 'scaph-d2') o.visible = fx === 'pole'; if (o === scDist) o.visible = fx !== 'pole'; });
    proxScG.traverse((o) => { if (o.name === 'scaph-p2') o.visible = fx === 'pole'; if (o === scProx) o.visible = fx !== 'pole'; });
    // the proximal scaphoid fragment loses its blood supply when the fracture is displaced
    const ischaemic = scFx && d > 0.2;
    proxScG.traverse((o) => { if ((o as THREE.Mesh).isMesh) setColor(o as THREE.Mesh, ischaemic && show ? 0x8b8fbf : 0xe9dfc9); });
    if (radDistal) setColor(radDistal, 0xe9dfc9);
    void radProx;
    const dl = dorsalLip.clone().applyMatrix4(Md), pl = palmarLip.clone().applyMatrix4(Md);
    const tilt = radFx ? tiltOf(dl, pl) : tilt0;
    lipLine.set(dl, pl, `Joint surface: ${tilt >= 0 ? `${tilt.toFixed(0)}° palmar (volar) tilt` : `${(-tilt).toFixed(0)}° dorsal tilt`}`, radFx && show);
    axisLine.set(V(-0.008, 0.062, -0.01), V(-0.008, 0.0, -0.01), '', radFx);
    // the median nerve (drawn) runs on the palmar side of the radius into the carpal tunnel
    const nPts = [V(-0.004, 0.064, 0.012), V(-0.004, 0.03, 0.011), V(-0.003, 0.008, 0.016), V(-0.002, -0.012, 0.02), V(-0.004, -0.035, 0.022)];
    const nPosed = nPts.map((p, i) => (i >= 2 ? p.clone().applyMatrix4(Md) : p.clone()));
    if (radFx) nPosed[2] = nPosed[2].clone().add(V(0, 0, fx === 'smith' ? 0.006 * d : 0.002 * d));
    nerve.set(nPosed, () => 0.0018, 40, 8);
    nerve.col(radFx && d > 0.6 && show ? 0xdc2626 : 0xfacc15);
    // the scaphoid's main artery (drawn): from the radial artery on the thumb side into the dorsal ridge near the distal pole
    const entry = scC.clone().add(scAx.clone().multiplyScalar(-0.004)).add(V(0, 0, -0.006));
    const aPts = [V(-0.03, 0.05, -0.006), V(-0.026, 0.02, -0.01), V(-0.02, 0.004, -0.012), entry.clone().applyMatrix4(Md), scC.clone().add(scAx.clone().multiplyScalar(0.008)).applyMatrix4(scFx ? Mp : Md)];
    artery.set(aPts, () => 0.0011, 40, 8);
    artery.col(ischaemic && show ? 0x6b7280 : 0xdc2626);
    nm.rad.set(V(-0.012, 0.05, -0.01), 'Radius', true);
    nm.ulna.set(V(0.022, 0.05, -0.012), 'Ulna', true);
    nm.sc.set(scC.clone().applyMatrix4(Md), 'Scaphoid', true);
    nm.lun.set(V(0.011, 0.002, -0.004).applyMatrix4(Md), 'Lunate', true);
    nm.frag.set(V(-0.01, 0.012, -0.014).applyMatrix4(Md), radFx ? (fx === 'colles' ? 'Distal fragment tilted backwards (dinner fork)' : 'Distal fragment tilted forwards') : '', radFx && d > 0.05);
    nm.nerve.set(nPosed[1], 'Median nerve (drawn)', true);
    nm.art.set(aPts[1], 'Branch of the radial artery to the scaphoid (drawn)', true);
    nm.prox.set(scC.clone().add(scAx.clone().multiplyScalar(0.01)).applyMatrix4(Mp), scFx ? (ischaemic && show ? 'Proximal pole: blood supply cut' : 'Proximal fragment') : '', scFx);
    fallArrow.visible = anim !== undefined && anim < 0.45;
    fallArrow.position.set(-0.01, -0.09, 0.03);
    fallArrow.setDirection(V(0, 1, -0.3).normalize());
    forceA.set(V(-0.01, -0.07, 0.03), fallArrow.visible ? 'Fall on the outstretched hand: the floor pushes the palm' : '', fallArrow.visible);
    const r: Readout[] = [];
    r.push({ label: anim !== undefined ? 'Playing' : 'Fracture', value: anim !== undefined ? 'The hand meets the floor with the wrist bent back, then the fragment displaces' : fx === 'colles' ? 'Colles: distal radius, fragment tilted and shifted backwards' : fx === 'smith' ? 'Smith (reverse Colles): fragment tilted forwards' : fx === 'waist' ? 'Scaphoid waist' : fx === 'pole' ? 'Scaphoid proximal pole' : 'None' });
    r.push({ label: 'Displacement (teaching value)', value: `${Math.round(d * 100)}%`, bar: { share: d, color: '#dc2626' } });
    r.push({ label: 'Tilt of the radius joint surface (measured on these bones)', value: `${tilt >= 0 ? `${tilt.toFixed(0)}° palmar (volar)` : `${(-tilt).toFixed(0)}° dorsal`} (${tilt0.toFixed(0)}° palmar without a fracture; usual about 11°)`, tone: radFx && show ? (tilt < -10 ? 'bad' : tilt < 0 ? 'warn' : undefined) : undefined });
    if (radFx) {
      r.push({ label: 'How it happens', value: fx === 'colles' ? 'A fall on the outstretched hand with the wrist bent back; the palmar cortex fails in tension and the fragment tips backwards' : 'A fall onto the back of a flexed wrist' });
      r.push({ label: 'What it endangers', value: show ? 'The median nerve (numbness of the thumb, index and middle fingers: acute carpal tunnel syndrome); later stiffness, weak grip and arthritis if the tilt is left' : 'Answer hidden until the reveal', tone: show ? 'warn' : undefined });
      r.push({ label: 'Usually accepted after reduction', value: 'Dorsal tilt under about 5° (or within 20° of the other side), shortening under 5 mm, joint step under 2 mm' });
    }
    if (scFx) {
      r.push({ label: 'Where it breaks', value: 'About two thirds at the waist; the proximal pole is less common' });
      r.push({ label: 'Blood supply', value: 'Enters near the distal pole and runs back to the proximal pole, so a fracture can cut off the proximal fragment' });
      r.push({ label: 'What it endangers', value: show ? (fx === 'pole' ? 'The proximal pole: highest risk of non-union and avascular necrosis' : 'The proximal fragment: risk of non-union and avascular necrosis, more if displaced') : 'Answer hidden until the reveal', tone: show && ischaemic ? 'bad' : undefined });
      r.push({ label: 'Clinically', value: 'Pain in the anatomical snuffbox after a fall on the hand; the first X-ray can look normal, so suspected fractures are protected and re-imaged' });
    }
    r.push({ label: 'On these bones', value: 'The radius is cut 2 cm above its end and the scaphoid at its waist or near its proximal pole on the real bones; the tilt and shift sizes are teaching values; the nerve and artery are drawn' });
    out = r;
  }
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 5) / 5; update(); },
    readouts: () => out,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
async function buildFx(base: string, preset: PlayValues): Promise<BuiltAsset> {
  const [limb, foot] = await Promise.all([loadJoint(base, 'limb'), loadJoint(base, 'foot')]);
  const root = new THREE.Group();
  const hipRoot = new THREE.Group(), ankRoot = new THREE.Group();
  root.add(hipRoot, ankRoot);
  const info = limb.info;
  const R: number = info.head_radius;
  const neck = V3(info.neck_axis).normalize(); // towards the head
  const shaftDown = V3(info.shaft_axis_down).normalize();
  const gt = V3(info.greater_trochanter_tip);
  // ---- hip: the head and neck stay in the socket; the shaft and leg move as the distal fragment
  const headG = new THREE.Group(), shaftG = new THREE.Group();
  for (const g of [headG, shaftG]) { g.matrixAutoUpdate = false; hipRoot.add(g); }
  const pieces: Record<string, THREE.Mesh[]> = { neckHead: [], neckShaft: [], interHead: [], interShaft: [] };
  const NECK_S = R * 1.15; // a fracture across the neck (inside the capsule), this far from the head centre along the neck
  const interP = gt.clone().lerp(V(0.01, -0.06, -0.005), 0.5); // between the greater and lesser trochanters
  const interN = V(-0.7, 0.7, 0).normalize(); // the intertrochanteric line runs down and inwards
  for (const [name, m] of limb.parts) {
    if (name === 'hip-bone') { hipRoot.add(m); continue; }
    if (name === 'femur-head') {
      const [a, b] = splitMesh(m, (p) => p.dot(neck) > -NECK_S); // a: the neck below the cut, b: the head side
      pieces.neckShaft.push(a); pieces.neckHead.push(b);
      pieces.interHead.push(m);
      continue;
    }
    if (name === 'femur-low' || name === 'femur') {
      const [a, b] = splitMesh(m, (p) => p.clone().sub(interP).dot(interN) > 0);
      pieces.interShaft.push(a); pieces.interHead.push(b);
      pieces.neckShaft.push(m);
      continue;
    }
    pieces.neckShaft.push(m); pieces.interShaft.push(m); // tibia, fibula, patella
  }
  const all = new Set([...pieces.neckHead, ...pieces.neckShaft, ...pieces.interHead, ...pieces.interShaft]);
  for (const m of all) (pieces.neckHead.includes(m) || pieces.interHead.includes(m) ? headG : shaftG).add(m);
  // ---- ankle
  const tibG = new THREE.Group(), fibProxG = new THREE.Group(), fibDistG = new THREE.Group(), talG = new THREE.Group();
  for (const g of [tibG, fibProxG, fibDistG, talG]) { g.matrixAutoUpdate = false; ankRoot.add(g); }
  const fibPieces: Record<string, [THREE.Mesh, THREE.Mesh]> = {};
  for (const [name, m] of foot.parts) {
    if (name === 'tibia') { tibG.add(m); continue; }
    if (name === 'fibula') {
      fibPieces.A = splitMesh(m, (p) => p.y > 0.004) as [THREE.Mesh, THREE.Mesh];
      fibPieces.B = splitMesh(m, (p) => p.y + (p.z + 0.015) * 0.9 > 0.026) as [THREE.Mesh, THREE.Mesh];
      fibPieces.C = splitMesh(m, (p) => p.y > 0.07) as [THREE.Mesh, THREE.Mesh];
      for (const k of ['A', 'B', 'C']) { const [lo, hi] = fibPieces[k]; lo.name = 'fib-lo-' + k; hi.name = 'fib-hi-' + k; fibDistG.add(lo); fibProxG.add(hi); }
      continue;
    }
    talG.add(m); // talus, calcaneus and the foot
  }
  const syndes = tube(0x16a34a, 1), deltoid = tube(0x16a34a, 1), vessels = [tube(0xdc2626, 1), tube(0xdc2626, 1), tube(0xdc2626, 1)], capsule = tube(0x93c5fd, 0.5);
  hipRoot.add(capsule.mesh, ...vessels.map((v) => v.mesh));
  const fxLine = tube(0xdc2626, 1); // the fracture line across the fibula
  ankRoot.add(syndes.mesh, deltoid.mesh, fxLine.mesh);
  const nm = { a: nameTag(), b: nameTag(), c: nameTag(), d: nameTag('#dc2626'), e: nameTag('#2563eb'), f: tag('#dc2626'), g: nameTag('#16a34a'), h: nameTag('#16a34a') };
  const shiftLine = measureLine('#dc2626', 'Shift of the talus (dashed red line)');
  const labels: THREE.Object3D[] = [];
  for (const t of Object.values(nm)) { root.add(t.object); labels.push(t.object); }
  root.add(shiftLine.object, shiftLine.label); labels.push(shiftLine.label);

  let values: PlayValues = { fx: 'neck', disp: 70, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const ankleC = V(0, 0.017, -0.004); // centre of the ankle mortise on the foot model
  function update() {
    const show = values.hideAnswer !== true;
    const fx = String(values.fx ?? 'neck');
    let d = Math.max(0, Math.min(100, Number(values.disp ?? 70))) / 100;
    if (anim !== undefined) d *= sm(0.3, 0.7, anim) * (1 - sm(0.9, 1, anim));
    const isHip = fx === 'neck' || fx === 'inter';
    hipRoot.visible = isHip;
    ankRoot.visible = !isHip;
    // the labels live in the same group as the bones they name (the groups are shifted to centre each joint)
    const host = isHip ? hipRoot : ankRoot;
    for (const o of labels) if (o.parent !== host) host.add(o);
    if (shiftLine.object.parent !== host) host.add(shiftLine.object);
    fxLine.mesh.visible = !isHip;
    for (const t of Object.values(nm)) t.set(V(), '', false);
    shiftLine.set(V(), V(), '', false);
    const r: Readout[] = [];
    if (isHip) {
      // show the right pieces
      const headSet = fx === 'neck' ? pieces.neckHead : pieces.interHead, shaftSet = fx === 'neck' ? pieces.neckShaft : pieces.interShaft;
      for (const m of all) m.visible = headSet.includes(m) || shaftSet.includes(m);
      for (const m of all) if (m.visible) { if (headSet.includes(m) && m.parent !== headG) headG.add(m); if (shaftSet.includes(m) && m.parent !== shaftG) shaftG.add(m); }
      // the distal fragment: pulled up (shortening) and turned out (external rotation) by the muscles
      const shorten = 0.018 * d, er = 35 * d;
      const pivot = fx === 'neck' ? neck.clone().multiplyScalar(-NECK_S) : interP.clone();
      const Ms = T(shaftDown.clone().multiplyScalar(-shorten)).multiply(rotAbout(pivot, shaftDown, -er * D2R));
      // sign: external rotation turns the knee outwards (to -x on this right leg, whose medial side is +x)
      const kneeP = V3(info.knee_centre).add(V(0, 0, 0.05));
      if (kneeP.clone().applyMatrix4(Ms).x > kneeP.x) Ms.copy(T(shaftDown.clone().multiplyScalar(-shorten)).multiply(rotAbout(pivot, shaftDown, er * D2R)));
      shaftG.matrix.copy(Ms); headG.matrix.identity();
      shaftG.matrixWorldNeedsUpdate = headG.matrixWorldNeedsUpdate = true;
      hipRoot.position.set(0, 0.02, 0);
      // the retinacular vessels (drawn) climb the neck from the ring at its base to the head, inside the capsule
      const torn = fx === 'neck' && d > 0.3;
      [[0.0, 1.0], [0.35, 0.94], [-0.35, 0.94]].forEach(([sd, c], i) => {
        const side = V(0, 0, 1).cross(neck).normalize();
        const off = side.clone().multiplyScalar(sd * R * 0.75).add(V(0, c * R * 0.6, -R * 0.3));
        const pts = [-2.2, -1.6, -1.0, -0.5, 0.1].map((s) => neck.clone().multiplyScalar(s * R).add(off.clone().multiplyScalar(s > -0.6 ? 0.85 : 1)));
        const below = (p: THREE.Vector3) => fx === 'neck' && p.dot(neck) < -NECK_S;
        const posed = pts.map((p) => (below(p) ? p.clone().applyMatrix4(Ms) : p.clone()));
        vessels[i].set(torn ? posed.filter((p, j) => below(pts[j])) : posed, () => 0.0009, 24, 6);
        vessels[i].col(torn && show ? 0x6b7280 : 0xdc2626);
      });
      // the capsule's attachment at the base of the neck (drawn as a ring)
      const ring: THREE.Vector3[] = [];
      const u = V(0, 1, 0).cross(neck).normalize(), w = neck.clone().cross(u).normalize();
      for (let a = 0; a <= 360; a += 20) ring.push(neck.clone().multiplyScalar(-R * 2.15).add(u.clone().multiplyScalar(Math.cos(a * D2R) * R * 1.25)).add(w.clone().multiplyScalar(Math.sin(a * D2R) * R * 1.25)));
      capsule.set(ring, () => 0.0012, 36, 6);
      nm.a.set(V(0.04, 0.07, 0.02), 'Hip bone', true);
      nm.b.set(V(-R * 0.2, -R * 0.3, R * 0.9), 'Femoral head', true);
      nm.c.set(gt.clone().applyMatrix4(fx === 'inter' ? Ms : Ms), 'Greater trochanter', true);
      nm.d.set(neck.clone().multiplyScalar(-R * 1.3).add(V(0, R * 0.7, -R * 0.3)), 'Retinacular vessels (drawn)', true);
      nm.e.set(ring[4], 'Capsule attaches at the base of the neck (drawn)', true);
      nm.f.set(fx === 'neck' ? neck.clone().multiplyScalar(-NECK_S) : interP, fx === 'neck' ? 'Fracture across the neck (inside the capsule)' : 'Fracture between the trochanters (outside the capsule)', true);
      r.push({ label: 'Fracture', value: fx === 'neck' ? 'Femoral neck (intracapsular)' : 'Intertrochanteric (extracapsular)' });
      r.push({ label: 'Displacement (teaching value)', value: `${Math.round(d * 100)}%: leg shortened ${(shorten * 1000).toFixed(0)} mm and turned out ${er.toFixed(0)}°`, bar: { share: d, color: '#dc2626' } });
      r.push({ label: 'What it endangers', value: show ? (fx === 'neck' ? (torn ? 'The blood supply of the head: the retinacular vessels from the medial femoral circumflex artery run up the neck inside the capsule and tear: risk of avascular necrosis and non-union' : 'The blood supply of the head (retinacular vessels), more at risk as the fracture displaces') : 'Less risk to the head: the fracture is below the capsule and the vessels; it bleeds more and needs fixation') : 'Answer hidden until the reveal', tone: show && torn ? 'bad' : undefined });
      r.push({ label: 'How it looks', value: 'After a fall, often in an older person: groin pain, cannot bear weight, the leg shortened and turned out (the muscles pull the shaft up and round)' });
      r.push({ label: 'On these bones', value: 'The neck or the trochanteric region is cut on the real femur; the shortening and turn are teaching values; the vessels and the capsule line are drawn' });
    } else {
      const k = fx === 'weberA' ? 'A' : fx === 'weberB' ? 'B' : 'C';
      for (const key of ['A', 'B', 'C']) for (const m of fibPieces[key]) m.visible = key === k;
      // the distal fibula and the talus shift outwards and turn out (B, C); A breaks below the joint and moves little
      const shift = (k === 'A' ? 0.0005 : k === 'B' ? 0.003 : 0.005) * d;
      const er = (k === 'A' ? 0 : k === 'B' ? 10 : 15) * d;
      const tilt = (k === 'A' ? 6 : 0) * d;
      const Mt = T(V(-shift, 0, 0)).multiply(rotAbout(ankleC, V(0, 1, 0), -er * D2R)).multiply(rotAbout(ankleC, V(0, 0, 1), tilt * D2R));
      talG.matrix.copy(Mt); fibDistG.matrix.copy(Mt); fibProxG.matrix.identity(); tibG.matrix.identity();
      for (const g of [talG, fibDistG, fibProxG, tibG]) g.matrixWorldNeedsUpdate = true;
      ankRoot.position.set(0, -0.03, 0);
      ankRoot.rotation.set(0, 40 * D2R, 0); // turned so the fibula (outer side) faces the viewer
      // syndesmosis (the tibiofibular ligaments just above the joint) and the deltoid ligament on the inner side, drawn
      const synTorn = k === 'C' || (k === 'B' && d > 0.6);
      syndes.set([V(-0.006, 0.03, 0.006), V(-0.016, 0.028, 0.004).applyMatrix4(k === 'C' ? Mt : fibDistG.matrix)], () => 0.0012, 8, 6);
      syndes.col(synTorn && show ? 0xdc2626 : 0x16a34a);
      const delTorn = (k === 'C' && d > 0.3) || (k === 'B' && d > 0.8);
      deltoid.set([V(0.022, 0.006, 0.0), V(0.017, -0.012, 0.0).applyMatrix4(Mt)], () => 0.0013, 8, 6);
      deltoid.col(delTorn && show ? 0xdc2626 : 0x16a34a);
      // the break drawn as a red line across the fibula at the cut (oblique for B, as the cut plane)
      const fy = k === 'A' ? 0.004 : k === 'B' ? 0.026 : 0.07, fz = -0.014;
      const yB = (z: number) => (k === 'B' ? 0.026 - (z + 0.015) * 0.9 : fy);
      fxLine.set([V(-0.034, yB(fz + 0.008), fz + 0.008), V(-0.014, yB(fz - 0.006), fz - 0.006)], () => 0.0011, 8, 6);
      const tc = V(0, 0.005, 0), tcm = tc.clone().applyMatrix4(Mt);
      shiftLine.set(tc.clone().add(V(0, -0.004, 0.014)), tcm.clone().add(V(0, -0.004, 0.014)), `Talar shift ${(shift * 1000).toFixed(1)} mm`, show && shift > 0.0005);
      nm.a.set(V(0.0, 0.08, 0.01), 'Tibia', true);
      nm.b.set(V(-0.026, 0.09, -0.012), 'Fibula', true);
      nm.c.set(V(0, 0.008, 0.006).applyMatrix4(Mt), 'Talus', true);
      nm.f.set(V(-0.024, k === 'A' ? 0.004 : k === 'B' ? 0.024 : 0.07, -0.014), `Fibula broken ${k === 'A' ? 'below' : k === 'B' ? 'at' : 'above'} the level of the syndesmosis`, true);
      nm.g.set(V(-0.01, 0.034, 0.008), 'Syndesmosis (tibiofibular ligaments, drawn)', true);
      nm.h.set(V(0.024, -0.004, 0.002), 'Deltoid ligament (drawn)', true);
      r.push({ label: 'Fracture', value: `Weber ${k}: ${k === 'A' ? 'below the syndesmosis' : k === 'B' ? 'at the level of the syndesmosis' : 'above the syndesmosis'}` });
      r.push({ label: 'Usual mechanism (Lauge-Hansen)', value: k === 'A' ? 'Supination with adduction' : k === 'B' ? 'Supination with external rotation (the commonest)' : 'Pronation with external rotation' });
      r.push({ label: 'Displacement (teaching value)', value: `${Math.round(d * 100)}%`, bar: { share: d, color: '#dc2626' } });
      r.push({ label: 'Syndesmosis', value: show ? (k === 'A' ? 'Intact: usually stable' : k === 'B' ? (synTorn ? 'May be torn: stability varies' : 'Often intact or partly torn: stability varies') : 'Torn: the ankle mortise is unstable') : 'Answer hidden until the reveal', tone: show && synTorn ? 'bad' : undefined });
      r.push({ label: 'What it endangers', value: show ? (k === 'C' ? 'The mortise: the talus can shift out; look for a medial injury and a high fibula fracture (Maisonneuve); usually fixed surgically' : k === 'B' ? 'The mortise if the medial side or syndesmosis is torn; stress views decide' : 'Little: often treated in a boot or cast if the medial side is intact') : 'Answer hidden until the reveal' });
      r.push({ label: 'On these bones', value: 'The fibula is cut on the real bone at each level; the talar shift and turn are teaching values; the ligaments are drawn' });
    }
    out = r;
  }
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 5) / 5; update(); },
    readouts: () => out,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Stage 75: tendon problems. Sources in the pack: the Achilles load review (2023), WikiMSK (Achilles zones), Physiopedia
// (patellar tendinopathy), Ma and Wang 2020 (lateral elbow), Lawrence et al. 2017 and McCreesh et al. 2017 (supraspinatus
// and the subacromial space), Kessel and Watson 1977 (painful arc), Inman et al. 1944 (2 : 1 rhythm).
type TendonKey = 'cuff' | 'achilles' | 'patellar' | 'elbow';
async function buildTendon(base: string, preset: PlayValues): Promise<BuiltAsset> {
  const [sh, ft, lb, el] = await Promise.all([loadJoint(base, 'shoulder'), loadJoint(base, 'foot'), loadJoint(base, 'limb'), loadJoint(base, 'elbow')]);
  const root = new THREE.Group();
  const roots: Record<TendonKey, THREE.Group> = { cuff: new THREE.Group(), achilles: new THREE.Group(), patellar: new THREE.Group(), elbow: new THREE.Group() };
  for (const g of Object.values(roots)) root.add(g);
  const grp = (parent: THREE.Group) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; parent.add(g); return g; };
  const near = (pts: THREE.Vector3[], score: (p: THREE.Vector3) => number) => pts.reduce((b, p) => (score(p) > score(b) ? p : b), pts[0]).clone();

  // ---- shoulder: scapula fixed, humerus turns about the head centre (origin) in the scapular plane
  const shInfo = sh.info;
  const humG = grp(roots.cuff);
  let humV: THREE.Vector3[] = [];
  for (const [name, m] of sh.parts) {
    if (name === 'humerus') { humG.add(m); humV = vertsOf(m); } else roots.cuff.add(m);
  }
  const acro = (shInfo.acromion_points as number[][]).map(V3);
  const acroC = acro.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / acro.length);
  // the scapular plane holds the glenoid normal and the vertical: raising the arm in it turns about the plane's normal
  let abAx = V3(shInfo.glenoid_normal).normalize().cross(V(0, 1, 0)).normalize();
  const elbowP = V3(shInfo.elbow_centre);
  if (elbowP.clone().applyAxisAngle(abAx, 0.2).x > elbowP.x) abAx.multiplyScalar(-1); // + raises the arm out to the side (-x)
  // the greater tubercle: the most lateral point of the humerus near the head; its top is where supraspinatus inserts
  // the greater tubercle: bone lateral to the head and outside its sphere; its highest point (the superior facet) is
  // where supraspinatus inserts
  const headR: number = shInfo.head_radius;
  const gtIns = near(humV.filter((p) => p.x < -0.012 && p.length() > headR + 0.0015 && p.length() < 0.04), (p) => p.y);
  const fossa = V3(shInfo.glenoid_centre).add(V(0.045, 0.03, -0.012)); // supraspinous fossa (drawn end of the muscle)
  const under = acroC.clone().add(V(0, -0.009, 0));
  const ghOf = (elev: number) => Math.min(120, (elev * 2) / 3);
  const gapAt = (elev: number) => { const q = gtIns.clone().applyAxisAngle(abAx, ghOf(elev) * D2R); return acro.reduce((b, a) => Math.min(b, a.distanceTo(q)), Infinity); };
  const cuffCurve: [number, number][] = [];
  for (let e = 0; e <= 180; e += 5) cuffCurve.push([e, gapAt(e) * 1000]);
  const cuffMin = cuffCurve.reduce((b, q) => (q[1] < b[1] ? q : b), cuffCurve[0]);
  const cuffRest = cuffCurve[0][1];

  // ---- Achilles: leg fixed, the foot turns about the ankle axis through the origin
  const fInfo = ft.info;
  const footG = grp(roots.achilles);
  let calcV: THREE.Vector3[] = [];
  for (const [name, m] of ft.parts) {
    if (name === 'tibia' || name === 'fibula') roots.achilles.add(m);
    else { footG.add(m); if (name === 'calcaneus') calcV = vertsOf(m); }
  }
  const fwd = V3(fInfo.foot_axis).normalize(), ground: number = fInfo.ground_y;
  let ankAx = V3(fInfo.ankle_axis).normalize();
  const mt1 = V3(fInfo.mt1_head_centre);
  if (mt1.clone().applyAxisAngle(ankAx, 0.2).y < mt1.y) ankAx.multiplyScalar(-1); // + = dorsiflexion (toes up)
  const ins = near(calcV.filter((p) => p.y < ground + 0.032 && p.y > ground + 0.012), (p) => -p.dot(fwd)); // insertion
  const corner = near(calcV.filter((p) => p.y > ins.y + 0.012), (p) => -p.dot(fwd) + 0.3 * p.y); // back-top corner
  const achTop = V(ins.x, 0.15, ins.z - 0.004);
  const ACH_HALF = 0.0025; // half the tendon's thickness near the heel (about 5 mm thick: a teaching value) // where the tendon becomes muscle (above the model: drawn)
  const achPose = (deg: number) => {
    const m = new THREE.Matrix4().makeRotationAxis(ankAx, deg * D2R);
    const I = ins.clone().applyMatrix4(m), C = corner.clone().applyMatrix4(m);
    const u = achTop.clone().sub(I).normalize();
    // signed distance of the corner in front of (+) or into (-) the straight tendon line, in the side plane
    const side = V(1, 0, 0).cross(u).normalize(); // points forwards (towards the toes) for this right foot
    const w = C.clone().sub(I), gap = w.clone().sub(u.clone().multiplyScalar(w.dot(u))).dot(side.dot(fwd) >= 0 ? side : side.clone().negate());
    const press = ACH_HALF - gap; // how far the corner reaches into the tendon (half its thickness from its centre line)
    const len = gap < 0 ? I.distanceTo(C) + C.distanceTo(achTop) : I.distanceTo(achTop);
    return { m, I, C, gap, len, press };
  };
  const achLen0 = achPose(0).len;

  // ---- patellar tendon: femur fixed, tibia and patella by the knee hinge
  const lInfo = lb.info;
  const hinge = kneeHinge(lb.parts, lInfo);
  const tibG = grp(roots.patellar), patG = grp(roots.patellar);
  let patLow = V3(lInfo.patella_centre);
  for (const [name, m] of lb.parts) {
    if (name === 'hip-bone' || name === 'femur-head') continue;
    if (name === 'tibia' || name === 'fibula') tibG.add(m);
    else if (name === 'patella') { patG.add(m); patLow = near(vertsOf(m), (p) => -p.y); }
    else roots.patellar.add(m);
  }
  const tub = V3(lInfo.tibial_tuberosity), patC = V3(lInfo.patella_centre);
  const quadTop = hinge.axP.clone().add(V(0, 0.16, 0.06));
  // the patella's turn is solved at each knee angle so the patellar tendon keeps the length measured with the knee straight
  const L0 = patLow.distanceTo(tub);
  const shareFor = (k: number) => {
    if (k < 1) return 0.65;
    const T = tub.clone().applyMatrix4(hinge.tibia(k));
    let best = 0.65, err = Infinity;
    for (let sh = 0.2; sh <= 1.3; sh += 0.01) { const e = Math.abs(patLow.clone().applyMatrix4(hinge.patella(k, sh)).distanceTo(T) - L0); if (e < err) { err = e; best = sh; } }
    return best;
  };
  const patPose = (k: number) => {
    const mT = hinge.tibia(k), mP = hinge.patella(k, shareFor(k));
    const P = patLow.clone().applyMatrix4(mP), T = tub.clone().applyMatrix4(mT), top = patC.clone().add(V(0, 0.022, 0.004)).applyMatrix4(mP);
    const u = P.clone().sub(T).normalize(), w = hinge.axP.clone().sub(T);
    const arm = w.clone().sub(u.clone().multiplyScalar(w.dot(u))).length();
    return { mT, mP, P, T, top, arm, len: P.distanceTo(T) };
  };

  // ---- lateral elbow: humerus, radius and ulna fixed (elbow nearly straight); the hand is a drawn block on the wrist
  const eInfo = el.info;
  let humEV: THREE.Vector3[] = [];
  for (const [name, m] of el.parts) { roots.elbow.add(m); if (name === 'humerus') humEV = vertsOf(m); }
  const cap = V3(eInfo.capitulum_centre), wrist = V3(eInfo.wrist_centre);
  const latEpi = near(humEV.filter((p) => Math.abs(p.y - cap.y - 0.008) < 0.012), (p) => -p.x);
  const fa = wrist.clone().sub(V()).normalize(); // down the forearm
  const dor = V(0, 0, -1).sub(fa.clone().multiplyScalar(-fa.z)).normalize(); // back of the forearm
  let wAx = V3(eInfo.flexion_axis).normalize();
  const tip0 = wrist.clone().addScaledVector(fa, 0.09);
  if (tip0.clone().sub(wrist).applyAxisAngle(wAx, 0.2).add(wrist).z < tip0.z) wAx.multiplyScalar(-1); // + = wrist flexion (palm side, +z)
  const ecrbO = latEpi.clone().add(V(0.002, -0.005, 0.005)); // about 5 mm below and in front of the epicondyle's midpoint
  const wD = wrist.clone().addScaledVector(dor, 0.012), hD = wrist.clone().addScaledVector(fa, 0.04).addScaledVector(dor, 0.012);
  const elbPath = (deg: number) => {
    const r = (p: THREE.Vector3, a: number) => p.clone().sub(wrist).applyAxisAngle(wAx, a * D2R).add(wrist);
    const mid = ecrbO.clone().lerp(wD, 0.5).addScaledVector(dor, 0.006);
    const pts = deg > 0 ? [ecrbO, mid, wD, r(wD, deg / 2), r(hD, deg)] : [ecrbO, mid, wD, r(hD, deg)];
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    return { pts, len };
  };
  const elbLen0 = elbPath(0).len;
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.085, 0.024), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8, transparent: true, opacity: 0.6 }));
  hand.userData.baseOpacity = 0.6;
  const handG = new THREE.Group();
  handG.add(hand);
  roots.elbow.add(handG);

  // ---- drawn soft tissue and labels
  const tend = tube(0xf5f5f4, 1), hot = tube(0xdc2626, 1), mid2 = tube(0xf59e0b, 1), quadT = tube(0xf5f5f4, 1);
  root.add(tend.mesh, hot.mesh, mid2.mesh, quadT.mesh);
  const nm = { a: nameTag(), b: nameTag(), c: nameTag(), d: nameTag('#b45309'), e: nameTag('#dc2626'), f: nameTag('#f59e0b') };
  const pm = pointMark('#7f1d1d');
  const ml = measureLine('#7c3aed', 'Measured distance (dashed purple line)');
  const labels: THREE.Object3D[] = [...Object.values(nm).map((t) => t.object), pm.label, ml.label];
  for (const t of Object.values(nm)) root.add(t.object);
  root.add(pm.object, pm.label, ml.object, ml.label);
  const toRoot = (g: THREE.Group) => [tend.mesh, hot.mesh, mid2.mesh, quadT.mesh, pm.object, ml.object, ...labels].forEach((o) => { if (o.parent !== g) g.add(o); });

  // each joint centred for the shared camera and turned to show its tendon
  roots.cuff.rotation.set(0, 30 * D2R, 0);
  roots.achilles.rotation.set(0, 90 * D2R, 0); roots.achilles.position.set(0, -0.03, 0);
  roots.patellar.rotation.set(0, 90 * D2R, 0); roots.patellar.position.set(0, 0.42, 0);
  roots.elbow.rotation.set(0, 90 * D2R, 0); roots.elbow.scale.setScalar(0.62); roots.elbow.position.set(0, 0.09, 0); // drawn smaller to fit epicondyle to hand

  let values: PlayValues = { tendon: 'achilles', pos: 0, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const RANGE: Record<TendonKey, [number, number]> = { cuff: [0, 180], achilles: [-40, 25], patellar: [0, 120], elbow: [-50, 80] };
  function update() {
    const show = values.hideAnswer !== true;
    const k = (['cuff', 'achilles', 'patellar', 'elbow'].includes(String(values.tendon)) ? String(values.tendon) : 'achilles') as TendonKey;
    const [lo, hi] = RANGE[k];
    let pos = Math.max(lo, Math.min(hi, Number(values.pos ?? 0)));
    if (anim !== undefined) pos = lo + (hi - lo) * sm(0, 0.5, anim) * (1 - sm(0.5, 1, anim));
    for (const [key, g] of Object.entries(roots)) g.visible = key === k;
    toRoot(roots[k]);
    for (const t of Object.values(nm)) t.set(V(), '', false);
    pm.set(V(), '', false); ml.set(V(), V(), '', false);
    hot.mesh.visible = mid2.mesh.visible = quadT.mesh.visible = false;
    const r: Readout[] = [];
    if (k === 'cuff') {
      const gh = ghOf(pos), q = gtIns.clone().applyAxisAngle(abAx, gh * D2R);
      humG.matrix.makeRotationAxis(abAx, gh * D2R); humG.matrixWorldNeedsUpdate = true;
      const nearA = acro.reduce((b, a) => (a.distanceTo(q) < b.distanceTo(q) ? a : b), acro[0]);
      const gap = q.distanceTo(nearA) * 1000;
      const squeeze = Math.max(0, Math.min(1, (cuffRest - gap) / Math.max(1, cuffRest - cuffMin[1])));
      tend.set([fossa, under, q], () => 0.0035, 40, 10);
      tend.col(show && squeeze > 0.7 ? 0xdc2626 : 0xf5f5f4);
      nm.a.set(acroC.clone().add(V(0, 0.012, 0)), 'Acromion (scapula)', true);
      nm.b.set(V(-0.01, -0.06, 0.012).applyAxisAngle(abAx, gh * D2R), 'Humerus', true);
      nm.c.set(V3(shInfo.glenoid_centre).add(V(0.01, -0.02, 0)), 'Glenoid of the scapula', true);
      nm.d.set(fossa.clone().lerp(under, 0.5), 'Supraspinatus tendon (drawn)', true);
      pm.set(q, 'Greater tubercle: supraspinatus inserts here', true);
      ml.set(q, nearA, show ? `${gap.toFixed(0)} mm` : '', show);
      r.push({ label: 'Arm raised (scapular plane)', value: `${Math.round(pos)}°, of which the glenohumeral joint ${Math.round(gh)}° (2 : 1 rule, a teaching value)` });
      r.push({ label: 'Greater tubercle to the acromion (measured on these bones)', value: show ? `${gap.toFixed(1)} mm (${cuffRest.toFixed(1)} mm with the arm by the side)` : 'Answer hidden until the reveal', bar: { share: squeeze, color: '#dc2626' } });
      if (show) r.push({ label: 'Across the range', value: `Closest at ${cuffMin[0]}° (${cuffMin[1].toFixed(1)} mm)`, curve: { title: 'Greater tubercle to acromion against arm elevation', x: 'Arm elevation (°)', y: 'mm', xMin: 0, xMax: 180, yMin: 0, yMax: Math.max(...cuffCurve.map((c) => c[1])) * 1.1, series: [{ label: 'Measured on these bones', color: '#7c3aed', points: cuffCurve }], at: [pos, gap] } });
      r.push({ label: 'Where it hurts and why', value: 'Outer upper arm, worse with the arm raised or reaching behind; the tendon takes tension when the cuff holds the head in the socket, and may be squeezed under the acromion in mid to high elevation (a painful arc about 60 to 120°)' });
      r.push({ label: 'This model', value: 'Only the humerus turns (by the 2 : 1 rule); the humerus does not turn outwards and the scapula does not tilt backwards, both of which add room under the acromion as the arm rises' });
      r.push({ label: 'What the evidence says', value: 'In people the closest point between humerus and acromion comes near or above 90° of elevation; but the space is not reliably smaller in painful shoulders, and a swollen tendon may crowd the space rather than the other way round. Treatment is graded loading of the cuff' });
    } else if (k === 'achilles') {
      const a = achPose(pos);
      footG.matrix.copy(a.m); footG.matrixWorldNeedsUpdate = true;
      const u = achTop.clone().sub(a.I).normalize();
      const press = a.press > 0;
      tend.set(a.gap < 0 ? [a.I, a.C, achTop] : [a.I, achTop], () => 0.004, 40, 10);
      tend.col(0xf5f5f4);
      // zones: the insertion (first 2 cm) and the mid-portion (2 to 6 cm above it)
      hot.set([a.I, a.I.clone().addScaledVector(u, 0.02)], () => 0.0046, 12, 10);
      hot.col(show && press ? 0xdc2626 : 0xfca5a5);
      const m0 = a.I.clone().addScaledVector(u, 0.02);
      mid2.set([m0, m0.clone().addScaledVector(u, 0.04)], () => 0.0046, 12, 10);
      nm.a.set(V(0.0, 0.09, 0.005), 'Tibia', true);
      nm.b.set(corner.clone().add(V(0, -0.012, 0.01)).applyMatrix4(a.m), 'Calcaneus (heel bone)', true);
      nm.e.set(a.I.clone().addScaledVector(u, 0.008), 'Insertion zone: first 2 cm (insertional tendinopathy)', true);
      nm.f.set(m0.clone().addScaledVector(u, 0.02), 'Mid-portion: 2 to 6 cm above the insertion', true);
      nm.d.set(achTop.clone().addScaledVector(u, -0.02), 'Achilles tendon (drawn on the real heel bone)', true);
      pm.set(a.C, 'Back-top corner of the calcaneus', true);
      const dl = (a.len - achLen0) * 1000;
      r.push({ label: 'Ankle', value: `${Math.abs(Math.round(pos))}° ${pos > 0 ? 'dorsiflexion (toes up)' : pos < 0 ? 'plantarflexion (toes down)' : 'neutral'}` });
      r.push({ label: 'Tendon length change from neutral (measured on the drawing between the real heel bone and a fixed point above)', value: show ? `${dl >= 0 ? '+' : ''}${dl.toFixed(1)} mm (${((dl / (achLen0 * 1000)) * 100).toFixed(1)}%)` : 'Answer hidden until the reveal' });
      r.push({ label: 'Back-top corner of the heel bone and the tendon (measured; tendon about 5 mm thick, a teaching value)', value: show ? (press ? `${(a.gap * 1000).toFixed(1)} mm from the tendon's centre line: it presses ${(a.press * 1000).toFixed(1)} mm into the tendon (compression at the insertion)` : `${(a.gap * 1000).toFixed(1)} mm from the tendon's centre line: clear of the tendon`) : 'Answer hidden until the reveal', tone: show && press ? 'bad' : undefined });
      r.push({ label: 'Where it hurts and why', value: 'Mid-portion (2 to 6 cm above the heel, the commonest): mainly a tension problem. Insertional (within 2 cm of the bone): tension plus compression against the heel bone, worst at end-range dorsiflexion, so heel drops off a step and uphill running often aggravate it; exercises on a flat floor avoid it' });
      r.push({ label: 'Loads in life (systematic review, × body weight)', value: 'Walking 2.7 to 3.95; running 4.15 to 7.71; strengthening exercises 0.41 to 7.3' });
    } else if (k === 'patellar') {
      const pp = patPose(pos);
      tibG.matrix.copy(pp.mT); patG.matrix.copy(pp.mP); tibG.matrixWorldNeedsUpdate = patG.matrixWorldNeedsUpdate = true;
      const u = pp.T.clone().sub(pp.P).normalize();
      tend.set([pp.P, pp.T], () => 0.004, 20, 10); tend.col(0xf5f5f4);
      hot.set([pp.P, pp.P.clone().addScaledVector(u, 0.012)], () => 0.0046, 8, 10); hot.col(0xdc2626);
      quadT.set([pp.top, quadTop], () => 0.005, 20, 10); quadT.col(0xf5f5f4);
      nm.a.set(hinge.axP.clone().add(V(0, 0.08, 0.0)), 'Femur', true);
      nm.b.set(pp.T.clone().add(V(0, -0.06, -0.02)), 'Tibia', true);
      nm.c.set(patC.clone().applyMatrix4(pp.mP), 'Patella (kneecap)', true);
      nm.d.set(pp.top.clone().lerp(quadTop, 0.6), 'Quadriceps tendon (drawn)', true);
      nm.e.set(pp.P.clone().addScaledVector(u, 0.006), 'Inferior pole: where patellar tendinopathy usually hurts', true);
      pm.set(pp.T, 'Tibial tuberosity (the tendon inserts here)', true);
      const foot = (() => { const w = hinge.axP.clone().sub(pp.T); return pp.T.clone().addScaledVector(pp.P.clone().sub(pp.T).normalize(), w.dot(pp.P.clone().sub(pp.T).normalize())); })();
      ml.set(hinge.axP, foot, show ? `Moment arm ${(pp.arm * 1000).toFixed(0)} mm` : '', show);
      r.push({ label: 'Knee flexion', value: `${Math.round(pos)}°` });
      r.push({ label: 'Extensor moment arm (knee axis to the tendon, measured)', value: show ? `${(pp.arm * 1000).toFixed(0)} mm` : 'Answer hidden until the reveal' });
      r.push({ label: 'Tendon length, inferior pole of the patella to the tuberosity', value: `${(pp.len * 1000).toFixed(0)} mm, kept at its length with the knee straight (the patella's glide is solved for it): the tendon itself hardly lengthens; its load comes from the quadriceps pull` });
      r.push({ label: 'Where it hurts and why', value: 'At the inferior pole of the patella, rising with the demand on the knee extensors, most in jumping, landing and changing direction, which store and release energy in the tendon; a single-leg decline squat often provokes it' });
      r.push({ label: 'See also', value: 'Kneecap pain (patellofemoral force with knee angle) and Jumping and landing' });
    } else {
      const ep = elbPath(pos);
      handG.position.copy(wrist);
      handG.quaternion.setFromAxisAngle(wAx, pos * D2R);
      hand.position.copy(fa.clone().multiplyScalar(0.05));
      hand.quaternion.setFromUnitVectors(V(0, 1, 0), fa.clone().negate());
      tend.set(ep.pts, () => 0.0028, 40, 10); tend.col(0xf5f5f4);
      hot.set([ecrbO, ecrbO.clone().lerp(ep.pts[1], 0.35)], () => 0.0034, 8, 10); hot.col(0xdc2626);
      nm.a.set(V(-0.012, 0.07, 0.0), 'Humerus', true);
      nm.b.set(wrist.clone().lerp(V(), 0.4).add(V(-0.01, 0, 0.01)), 'Radius and ulna', true);
      nm.c.set(wrist.clone().addScaledVector(fa, 0.06).sub(wrist).applyAxisAngle(wAx, pos * D2R).add(wrist), 'Hand (drawn)', true);
      nm.d.set(ep.pts[1], 'Wrist extensor tendon, ECRB (drawn path)', true);
      pm.set(latEpi, 'Lateral epicondyle (common extensor origin)', true);
      const dl = (ep.len - elbLen0) * 1000;
      r.push({ label: 'Wrist', value: `${Math.abs(Math.round(pos))}° ${pos > 0 ? 'flexion' : pos < 0 ? 'extension' : 'neutral'}, elbow nearly straight` });
      r.push({ label: 'Tendon path length change (drawn path from the real epicondyle)', value: show ? `${dl >= 0 ? '+' : ''}${dl.toFixed(1)} mm` : 'Answer hidden until the reveal', tone: show && dl > 8 ? 'warn' : undefined });
      r.push({ label: 'Where it hurts and why', value: 'Just below and in front of the lateral epicondyle, at the origin of extensor carpi radialis brevis; it is loaded by repeated gripping and wrist extension against resistance (the wrist extensors hold the wrist still while the fingers grip)' });
      r.push({ label: 'Tests', value: 'Resisted wrist extension with the elbow straight (Cozen); passive stretch with the elbow straight, forearm pronated and wrist flexed (Mill)' });
    }
    r.push({ label: 'On these bones', value: 'Real Z-Anatomy bones; the bony landmarks are found on them. The tendons, the hand block and the 2 : 1 shoulder rule are drawings and teaching values. A teaching view, not a diagnostic tool' });
    out = r;
  }
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 6) / 6; update(); },
    readouts: () => out,
  };
}
