// Special tests by joint (stage 66) on the atlas skeleton, with Z-Anatomy muscles, ligaments and fascia carried by the bones
// (each point moves with its nearest bone, blended near a joint). Every view is centred on the joint where it ends up after
// the posing (the knee and ankle move when the leg is posed). Lengths are measured on the posed structures.
//   mode 'cuff'    rotator cuff: empty can (supraspinatus), external rotation lag sign (infraspinatus, teres minor), belly press
//                  (subscapularis).
//   mode 'inst'    shoulder instability and labrum: apprehension and relocation (anterior capsule, inferior glenohumeral
//                  ligament, labrum), O'Brien's test with thumb down and palm up (superior labrum).
//   mode 'hip'     FABER, FADIR (acetabular labrum), Thomas (iliopsoas, rectus femoris), Ober (tensor fasciae latae, iliotibial tract).
//   mode 'menisc'  McMurray (medial and lateral) and Thessaly: the tibia turned under the femur with the knee bent.
//   mode 'patella' patellar apprehension: lateral glide of the patella at about 20° of knee flexion against the medial restraint.
//   mode 'wrist'   Finkelstein: ulnar deviation stretches the first dorsal compartment tendons (abductor pollicis longus and
//                  extensor pollicis brevis) over the radial styloid.
//   mode 'ankle'   Thompson (calf squeeze, Achilles), anterior drawer (anterior talofibular ligament), talar tilt (calcaneofibular
//                  and anterior talofibular ligaments).
// What the rig cannot pose is said on screen: the scapula and clavicle, forearm turning, fingers and thumb, the foot's arch.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, zeroArm, zeroLeg, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

type Host = { g: THREE.Object3D; pts: THREE.Vector3[] };
type Skin = { mesh: THREE.Mesh; base: Float32Array; h: [THREE.Object3D, number][][] };

// where each structure's mesh file is, and which structures each mode needs
const FILES: Record<string, { file: string; re: RegExp }[]> = {
  cuff: [{ file: 'upper-limb/muscle.glb', re: /^(Supraspinatus muscle|Infraspinatus muscle|Teres minor muscle|Subscapularis muscle)$/ }],
  inst: [{ file: 'upper-limb/ligament.glb', re: /^(Glenoid labrum|Inferior glenohumeral ligament)$/ }, { file: 'upper-limb/muscle.glb', re: /^(Long head of biceps brachii)$/ }],
  hip: [{ file: 'lower-limb/ligament.glb', re: /^(Acetabular labrum)$/ }, { file: 'lower-limb/muscle.glb', re: /^(Psoas major|Iliacus muscle|Rectus femoris muscle|Tensor fasciae latae)$/ }, { file: 'lower-limb/fascia.glb', re: /^(Iliotibial tract)$/ }],
  menisc: [{ file: 'lower-limb/ligament.glb', re: /^(Medial meniscus|Lateral meniscus)$/ }],
  patella: [{ file: 'lower-limb/fascia.glb', re: /^(Medial patellar retinaculum)$/ }],
  wrist: [{ file: 'upper-limb/muscle.glb', re: /^(Abductor pollicis longus|Extensor pollicis brevis)$/ }, { file: 'upper-limb/fascia.glb', re: /^(Extensor retinaculum of wrist)$/ }],
  ankle: [{ file: 'lower-limb/muscle.glb', re: /^(Medial head of gastrocnemius|Lateral head of gastrocnemius|Soleus muscle|Calcaneal tendon)$/ }, { file: 'lower-limb/ligament.glb', re: /^(Anterior talofibular ligament|Calcaneofibular ligament)$/ }],
};

export async function buildSpecial(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'cuff');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadSet = async (url: string, re: RegExp) => {
    const out = new Map<string, THREE.Mesh>();
    try {
      const g = await loader.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '').replace(/ \((right|left)\)$/, '');
        if (!re.test(nm) || out.has(nm) || /\(left\)/.test(o.parent?.name || '')) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        out.set(nm, m);
      });
    } catch { /* the view works without them */ }
    return out;
  };
  const [parts, sets] = await Promise.all([
    loadParts(bases),
    Promise.all((FILES[mode] ?? []).map((f) => loadSet(`${bases.base}/${f.file}`, f.re))),
  ]);
  const rig: Rig = buildRig(parts);
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);

  applyDofs(rig, newDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const rel = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return root.matrixWorld.clone().invert().multiply(o.matrixWorld); };
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const boneMat = allMeshes[0]?.material as THREE.Material;
  const see = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.4, depthWrite: false });
  const faint = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.16, depthWrite: false });
  const setMats = (f: (m: THREE.Mesh) => THREE.Material) => { for (const m of allMeshes) m.material = f(m); };
  const meshPts = (m: THREE.Mesh, step = 1) => {
    m.updateWorldMatrix(true, false);
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) o.push(root.worldToLocal(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)));
    return o;
  };

  // ---------- the bones that carry things ----------
  const R = rig.arms[0], RL = rig.legs[0];
  const hostGroups: THREE.Object3D[] = [rig.level.T2, rig.pelvis, R.arm, R.fore, R.hand, RL.thigh, RL.shank, RL.foot];
  const hosts: Host[] = hostGroups.map((g) => ({ g, pts: g.children.filter((o) => (o as THREE.Mesh).isMesh).flatMap((m) => meshPts(m as THREE.Mesh, 3)) })).filter((h) => h.pts.length);
  const rest0 = new Map<THREE.Object3D, THREE.Matrix4>();
  for (const h of hosts) rest0.set(h.g, rel(h.g).invert());
  const nearestHosts = (p: THREE.Vector3, only?: THREE.Object3D[]): [THREE.Object3D, number][] => {
    const ds = (only ? hosts.filter((h) => only.includes(h.g)) : hosts).map((h) => { let d = Infinity; for (const q of h.pts) { const e = q.distanceToSquared(p); if (e < d) d = e; } return { g: h.g, d: Math.sqrt(d) }; }).sort((a, b) => a.d - b.d);
    const [a, b] = ds;
    if (!b || b.d > a.d * 1.6 + 0.004) return [[a.g, 1]];
    const wa = b.d / (a.d + b.d);
    return [[a.g, wa], [b.g, 1 - wa]];
  };
  const hostsFor = (name: string): THREE.Object3D[] => {
    if (/supraspinatus|infraspinatus|teres minor|subscapularis|glenoid labrum|glenohumeral|biceps brachii/i.test(name)) return [rig.level.T2, R.arm];
    if (/pollicis|retinaculum of wrist/i.test(name)) return [R.fore, R.hand];
    if (/acetabular labrum/i.test(name)) return [rig.pelvis, RL.thigh];
    if (/psoas|iliacus/i.test(name)) return [rig.pelvis, RL.thigh];
    if (/rectus femoris|tensor fasciae|iliotibial/i.test(name)) return [rig.pelvis, RL.thigh, RL.shank];
    if (/meniscus/i.test(name)) return [RL.shank];
    if (/patellar retinaculum/i.test(name)) return [RL.thigh, RL.shank];
    if (/gastrocnemius|soleus|calcaneal tendon/i.test(name)) return [RL.thigh, RL.shank, RL.foot];
    if (/talofibular|calcaneofibular/i.test(name)) return [RL.shank, RL.foot];
    return hostGroups;
  };
  const skins: Skin[] = [];
  const skin = (m: THREE.Mesh, mat: THREE.Material) => {
    const only = hostsFor(m.name);
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new Float32Array(a.array as ArrayLike<number>);
    const h: [THREE.Object3D, number][][] = [];
    for (let i = 0; i < a.count; i++) h.push(nearestHosts(V(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]), only));
    m.material = mat;
    m.renderOrder = 6;
    m.frustumCulled = false;
    m.visible = false;
    add(m);
    const s = { mesh: m, base, h };
    skins.push(s);
    return s;
  };
  const poseSkin = (s: Skin, show: boolean) => {
    s.mesh.visible = show;
    if (!show) return;
    const a = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const M = new Map<THREE.Object3D, THREE.Matrix4>();
    const Mof = (g: THREE.Object3D) => { let m = M.get(g); if (!m) { m = rel(g).multiply(rest0.get(g)!); M.set(g, m); } return m; };
    const p = V(), q = V(), o = V();
    for (let i = 0; i < a.count; i++) {
      p.set(s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]);
      o.set(0, 0, 0);
      for (const [g, w] of s.h[i]) o.addScaledVector(q.copy(p).applyMatrix4(Mof(g)), w);
      a.setXYZ(i, o.x, o.y, o.z);
    }
    a.needsUpdate = true;
    s.mesh.geometry.computeBoundingSphere();
  };
  /** Length of a structure between its two ends (the vertices carried almost entirely by one bone each), at rest and posed. */
  const span = (s: Skin) => {
    const a = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tot = new Map<THREE.Object3D, number>();
    s.h.forEach((hh) => { const top = hh[0]; if (top[1] > 0.9) tot.set(top[0], (tot.get(top[0]) ?? 0) + 1); });
    const ends = [...tot.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2).map((e) => e[0]);
    if (ends.length < 2) return { len: 1, len0: 1, a: V(), b: V() };
    const c0 = ends.map(() => V()), c1 = ends.map(() => V()), n = ends.map(() => 0);
    for (let i = 0; i < a.count; i++) {
      const top = s.h[i][0];
      const k = ends.indexOf(top[0]);
      if (k < 0 || top[1] <= 0.9) continue;
      c0[k].add(V(s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]));
      c1[k].add(V().fromBufferAttribute(a, i));
      n[k]++;
    }
    c0.forEach((c, k) => c.multiplyScalar(1 / Math.max(1, n[k])));
    c1.forEach((c, k) => c.multiplyScalar(1 / Math.max(1, n[k])));
    return { len0: c0[0].distanceTo(c0[1]), len: c1[0].distanceTo(c1[1]), a: c1[0], b: c1[1] };
  };
  const hot = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const lig = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide });
  const calm = new THREE.MeshStandardMaterial({ color: 0xc08497, roughness: 0.6, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  const skinsByName = new Map<string, Skin>();
  for (const s of sets) for (const [n, m] of s) skinsByName.set(n, skin(m, /ligament|labrum|retinaculum|tract/i.test(n) ? lig : hot));
  const sk = (n: string) => skinsByName.get(n);

  // ---------- marks ----------
  const names = Array.from({ length: 9 }, () => nameTag());
  const dots = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.003));
  const arrows = [forceArrow('#dc2626', 0.004), forceArrow('#2563eb', 0.004), forceArrow('#7c3aed', 0.004)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.2), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false;
  add(plinth);
  // a thick bar from end to end of a small ligament so that it can be seen
  const bars = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), new THREE.MeshBasicMaterial({ color: 0xf97316, depthTest: false, transparent: true, opacity: 0.95 })); m.visible = false; m.renderOrder = 11; add(m); return m; });
  const bar = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r = 0.0032) => { const d = b.clone().sub(a); m.visible = d.length() > 1e-4; m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(r, d.length(), r); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); };
  const refLine = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8), new THREE.MeshBasicMaterial({ color: 0x2563eb, depthTest: false, transparent: true, opacity: 0.8 }));
  refLine.visible = false; refLine.renderOrder = 11; add(refLine);
  // a faint copy of the foot in its start position, to show how far the test moves it
  const ghosts: THREE.Mesh[] = [];
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, depthWrite: false });
  const hideAll = () => {
    ghosts.forEach((g) => (g.visible = false));
    refLine.visible = false;
    bars.forEach((b) => (b.visible = false));
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const t of notes) t.object.visible = false;
    plinth.visible = false;
    for (const s of skins) s.mesh.visible = false;
  };

  // ---------- placing the body: the view is centred on the joint after posing ----------
  const ANCHOR = V(0, 1.0, 0);
  const placeAt = (p: THREE.Vector3) => { rig.root.position.add(ANCHOR.clone().sub(p)); rig.root.updateMatrixWorld(true); };
  const setRoot = (q: THREE.Quaternion) => { rig.root.quaternion.copy(q); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };
  const STAND = new THREE.Quaternion();
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const PRONE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
  // lying on the left side (the tested right leg up): the body falls over to its left
  const SIDE = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.PI / 2);
  /** body axes in the view: front, up, and the person's right */
  const axes = () => {
    const q = rig.root.quaternion;
    return { front: V(0, 0, 1).applyQuaternion(q), up: V(0, 1, 0).applyQuaternion(q), right: V(-1, 0, 0).applyQuaternion(q) };
  };
  const lowestY = (ms: THREE.Object3D[]) => { let lo = Infinity; for (const m of ms) lo = Math.min(lo, new THREE.Box3().setFromObject(m).min.y); return root.worldToLocal(V(0, lo, 0)).y; };
  const trunkBones = allMeshes.filter((m) => /Hip bone|Sacrum|Body of sternum/.test(m.name));
  const lieOn = (bed: number) => {
    plinth.visible = true;
    plinth.position.set(0.05, lowestY(trunkBones) - 0.06, bed);
  };
  /** turn a bone group (and what hangs on it) about a line through a point of the view */
  const turn = (g: THREE.Object3D, pivot: THREE.Vector3, axis: THREE.Vector3, deg: number) => {
    root.updateMatrixWorld(true);
    const q = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), deg * D2R);
    const parentQ = g.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    const worldQ = g.getWorldQuaternion(new THREE.Quaternion());
    const worldPos = g.getWorldPosition(V());
    const np = pivot.clone().add(worldPos.sub(pivot).applyQuaternion(q));
    g.quaternion.copy(parentQ.multiply(q.multiply(worldQ)));
    g.position.copy(g.parent!.worldToLocal(root.localToWorld(np.clone())));
    g.updateMatrixWorld(true);
  };
  const pct = (a: number, b: number) => `${a >= b ? '+' : ''}${((a / b - 1) * 100).toFixed(1)}%`;
  const D = (v: number) => `${Math.round(v)}°`;
  const stepOf = () => (tAnim === undefined ? clamp(num('step', 100), 0, 100) / 100 : clamp(0.5 - 0.5 * Math.cos(((tAnim / 6) % 1) * Math.PI * 2), 0, 1) * clamp(num('step', 100), 0, 100) / 100);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const bonesOf = (...gs: THREE.Object3D[]) => (m: THREE.Mesh) => gs.includes(m.parent as THREE.Object3D);

  // =====================================================================================================
  function cuffView(r: Readout[], show: boolean) {
    const test = ['can', 'lag', 'belly'].includes(str('test', 'can')) ? str('test', 'can') : 'can';
    const s = stepOf();
    const bad = str('result', 'normal') === 'positive';
    const d = newDofs();
    let sName = 'Supraspinatus', sKey = 'Supraspinatus muscle', pos = '', how = '', acc = '', not = '';
    if (test === 'can') {
      // arm raised to 90° in the plane of the shoulder blade (30° forward of sideways), thumb down (medial rotation)
      d.arms[0] = { ...zeroArm(), abd: lerp(0, 90, s), hadd: lerp(0, 30, s), rot: lerp(0, -80, s), elbow: 0 };
      pos = `Arm raised ${D(90 * s)} in the plane of the shoulder blade (${D(30 * s)} forward of sideways), thumb down (${D(80 * s)} medial rotation), elbow straight`;
      how = 'The examiner presses the arm down and you hold it up. Weakness, or pain, is a positive test.';
      acc = 'Against MRI in people over 45 with shoulder pain: empty can (Jobe) sensitivity 88%, specificity 62%; full can sensitivity 70%, specificity 81% (Jain et al. 2017). It finds most tears but also many shoulders without one; pain alone can come from other tissues.';
      not = 'The shoulder blade and collarbone do not move on this skeleton, so the upward turn of the shoulder blade is not shown; the examiner\'s hands are not drawn.';
    } else if (test === 'lag') {
      sName = 'Infraspinatus and teres minor'; sKey = 'Infraspinatus muscle';
      const lag = bad && s > 0.99 ? 14 : 0;
      d.arms[0] = { ...zeroArm(), abd: lerp(0, 20, s), hadd: lerp(0, 20, s), elbow: 90 * s, rot: lerp(0, 50, s) - lag };
      pos = `Elbow bent 90°, arm ${D(20 * s)} from the side; held near full lateral rotation (${D(Math.max(0, 50 * s - lag))} now)`;
      how = bad ? 'The examiner lets go and the forearm drifts back toward the belly (the lag, shown): the muscles cannot hold the position.' : 'The examiner lets go and you hold the position. A forearm that stays where it was placed is a negative test.';
      acc = 'Infraspinatus tears on MRI: lag sign at 0° sensitivity 10%, specificity 98% (Jain et al. 2017). Against ultrasound, full-thickness supraspinatus or infraspinatus tear: sensitivity 46%, specificity 94% (Miller et al. 2008). A positive lag is convincing; a negative one does not rule a tear out.';
      not = 'The shoulder blade does not move on this skeleton. The examiner holds the forearm at first (hands not drawn).';
    } else {
      sName = 'Subscapularis'; sKey = 'Subscapularis muscle';
      const drop = bad && s > 0.99;
      d.arms[0] = { ...zeroArm(), flex: lerp(0, drop ? -10 : 25, s), abd: 0, elbow: 80 * s, rot: lerp(0, -80, s), wrist: drop ? 35 : 0 };
      pos = `Hand flat on the belly, elbow bent, shoulder turned inward (${D(80 * s)} medial rotation)`;
      how = bad ? 'The elbow drops back behind the body and the wrist bends (shown): the hand is pressed by the wrist, not the shoulder.' : 'You press the hand into the belly and keep the elbow in front of the body. An elbow that stays forward is a negative test.';
      acc = 'Subscapularis tears on MRI: belly press sensitivity 28%, specificity 87% (Jain et al. 2017). Against ultrasound, the medial rotation lag sign had sensitivity 100% and specificity 84% in a small study (Miller et al. 2008). Several tests are used together.';
      not = 'The shoulder blade does not move on this skeleton; the hand and belly are not drawn (the hand is shown by the hand bones).';
    }
    applyDofs(rig, d);
    setRoot(STAND);
    placeAt(wp(R.arm));
    setMats((m) => (m.parent === R.arm || m.parent === R.fore || m.parent === R.hand || m.parent === rig.level.T2 ? boneMat : faint));
    for (const [n, k] of skinsByName) { poseSkin(k, true); k.mesh.material = n === sKey || (test === 'lag' && n === 'Teres minor muscle') ? hot : calm; }
    const ax = axes();
    const sk0 = sk(sKey);
    if (sk0) { const b = new THREE.Box3().setFromObject(sk0.mesh); names[0].set(b.getCenter(V()), sName, true); }
    names[1].set(wp(R.arm), 'Shoulder (glenohumeral) joint', true);
    names[2].set(wp(R.fore), 'Elbow', true);
    names[3].set(wp(R.hand), 'Hand', true);
    names[5].set(wp(R.arm).lerp(wp(R.fore), 0.5), 'Humerus (upper arm bone)', true);
    names[6].set(wp(R.fore).lerp(wp(R.hand), 0.5), 'Forearm', true);
    const stressWord = test === 'can' ? 'works hard to hold the arm up against the push; it runs over the top of the shoulder blade to the humerus.' : test === 'lag' ? 'work to hold the arm turned outward; they run along the back of the shoulder blade to the humerus.' : 'works to turn the arm inward against the belly; it lies on the front of the shoulder blade.';
    // the examiner's force
    if (test === 'can') arrows[0].set(wp(R.hand).addScaledVector(ax.up, 0.06), ax.up.clone().multiplyScalar(-0.06), 'Examiner presses down', show && s > 0.7);
    else if (test === 'belly') arrows[0].set(wp(R.hand).addScaledVector(ax.front, 0.06), ax.front.clone().multiplyScalar(-0.05), 'You press into the belly', s > 0.7);
    else arrows[0].set(wp(R.hand).addScaledVector(ax.front, 0.03), ax.front.clone().multiplyScalar(0.0), '', false);
    r.push({ label: 'Test', value: test === 'can' ? 'Empty can (Jobe) test' : test === 'lag' ? 'External rotation lag sign' : 'Belly press test' });
    r.push({ label: 'Position', value: pos });
    r.push({ label: 'What is done', value: how });
    r.push({ label: 'Structure stressed', value: `${sName} (red): ${stressWord}` });
    r.push({ label: 'Accuracy', value: acc });
    r.push({ label: 'Not shown', value: not });
  }

  // =====================================================================================================
  function instView(r: Readout[], show: boolean) {
    const test = ['app', 'reloc', 'obr', 'obrup'].includes(str('test', 'app')) ? str('test', 'app') : 'app';
    const s = stepOf();
    const d = newDofs();
    let pos = '', how = '', stress = '', acc = '', not = '';
    const obr = test === 'obr' || test === 'obrup';
    if (!obr) {
      d.arms[0] = { ...zeroArm(), abd: lerp(0, 90, s), elbow: lerp(0, 90, s), rot: lerp(0, 90, s) };
      pos = `Shown standing (often done lying on the back); arm out to the side at ${D(90 * s)}, elbow bent 90°, turned outward (lateral rotation) ${D(90 * s)}`;
      how = test === 'app' ? 'The examiner turns the arm further out and pushes the back of the humeral head forward. A look of fear that the shoulder will give way is a positive test; pain alone is not.'
        : 'Same position; the examiner pushes the humeral head backward. If the fear eases, the test is positive.';
      stress = 'Anterior band of the inferior glenohumeral ligament and the front of the labrum (the front of the shoulder socket): the position puts the head against them.';
      acc = 'Lo et al. 2004 (anterior instability): the surprise test was the most accurate (sensitivity 64%, specificity 99%); relocation added little to the apprehension test; together a positive result had a predictive value of 94%, a negative result 72%.';
      not = 'The shoulder blade does not move on this skeleton; the examiner\'s hands are not drawn; the apprehension itself is a feeling and is not shown on the model.';
    } else {
      d.arms[0] = { ...zeroArm(), flex: lerp(0, 90, s), hadd: lerp(0, 15, s), rot: lerp(0, test === 'obr' ? -90 : 90, s), elbow: 0 };
      pos = `Arm raised forward ${D(90 * s)}, brought across the body ${D(15 * s)}, ${test === 'obr' ? 'thumb pointing down (medial rotation)' : 'palm facing up (lateral rotation)'}, elbow straight`;
      how = test === 'obr' ? 'The examiner presses down while you hold the arm up. Deep pain or a click inside the shoulder is positive only if it eases in the next step.' : 'The same push with the palm up. A positive test is pain with the thumb down that is much less (or gone) with the palm up.';
      stress = 'The superior labrum where the long head of biceps attaches (labelled). Thumb down tightens the rotator cuff over the labrum and loads the biceps anchor.';
      acc = 'The original study reported sensitivity 100% and specificity 98.5% for labral tears (O\'Brien et al. 1998); later studies found far lower values (sensitivity 54%, specificity 31%, Stetson & Templin 2002; sensitivity 63%, specificity 73%, Guanche & Jones 2003). It cannot confirm a labral tear on its own.';
      not = 'The shoulder blade does not move on this skeleton; the examiner\'s hands are not drawn.';
    }
    applyDofs(rig, d);
    setRoot(STAND);
    placeAt(wp(R.arm));
    setMats((m) => (m.parent === R.arm || m.parent === R.fore || m.parent === R.hand || m.parent === rig.level.T2 ? boneMat : faint));
    for (const [n, k] of skinsByName) { poseSkin(k, true); k.mesh.material = n === 'Long head of biceps brachii' ? calm : lig; }
    const ax = axes();
    const ig = sk('Inferior glenohumeral ligament');
    const lab = sk('Glenoid labrum');
    const stressed = obr ? lab : ig;
    if (stressed) names[0].set(new THREE.Box3().setFromObject(stressed.mesh).getCenter(V()), obr ? 'Glenoid labrum (rim of the socket)' : 'Inferior glenohumeral ligament', true);
    if (!obr && lab) names[4].set(new THREE.Box3().setFromObject(lab.mesh).getCenter(V()).add(ax.front.clone().multiplyScalar(0.03)), 'Labrum', true);
    names[1].set(wp(R.arm), 'Shoulder joint', true);
    names[2].set(wp(R.fore), 'Elbow', true);
    names[3].set(wp(R.hand), 'Hand', true);
    names[5].set(wp(R.arm).lerp(wp(R.fore), 0.5), 'Humerus (upper arm bone)', true);
    const bic = sk('Long head of biceps brachii');
    if (bic) names[6].set(new THREE.Box3().setFromObject(bic.mesh).getCenter(V()), 'Long head of biceps (attaches to the top of the labrum)', true);
    // the head of the humerus is pushed forward (apprehension) or back (relocation)
    const head = wp(R.arm);
    if (test === 'app') arrows[0].set(head.clone().addScaledVector(ax.front, -0.06), ax.front.clone().multiplyScalar(0.06), 'Examiner pushes the head forward', s > 0.7);
    else if (test === 'reloc') arrows[0].set(head.clone().addScaledVector(ax.front, 0.06), ax.front.clone().multiplyScalar(-0.06), 'Examiner pushes the head backward', s > 0.7);
    else arrows[0].set(wp(R.hand).addScaledVector(ax.up, 0.07), ax.up.clone().multiplyScalar(-0.07), 'Examiner presses down', s > 0.7);
    r.push({ label: 'Test', value: { app: 'Apprehension test', reloc: 'Relocation test', obr: 'O\'Brien test, thumb down', obrup: 'O\'Brien test, palm up (the comparison)' }[test] as string });
    r.push({ label: 'Position', value: pos });
    r.push({ label: 'What is done', value: how });
    r.push({ label: 'Structure stressed', value: stress });
    r.push({ label: 'Accuracy', value: acc });
    r.push({ label: 'Not shown', value: not });
  }

  // =====================================================================================================
  function hipView(r: Readout[], show: boolean) {
    const test = ['faber', 'fadir', 'thomas', 'ober'].includes(str('test', 'faber')) ? str('test', 'faber') : 'faber';
    const s = stepOf();
    const res = str('result', 'normal');
    const d = newDofs();
    d.keepLegsVertical = false;
    let pos = '', how = '', stress = '', acc = '', not = '', pose = SUPINE, bed = 0.1;
    let lenName = '', lenKey = '';
    if (test === 'faber') {
      d.legs[0] = { ...zeroLeg(), flex: lerp(0, 45, s), abd: lerp(0, 45, s), rot: lerp(0, 40, s), knee: lerp(0, 100, s) };
      pos = `Lying on the back; hip flexed ${D(45 * s)}, taken out (abducted) ${D(45 * s)} and turned outward ${D(40 * s)}, knee bent: the foot rests on the other knee`;
      how = 'The examiner presses the bent knee toward the table while holding the opposite hip bone down. Pain in the groin points to the hip joint; pain at the back, to the sacroiliac joint; a knee that stays high is also noted.';
      stress = 'Iliopsoas over the front of the hip (stretched, red), the hip joint itself (compressed at the back) and the sacroiliac joint; the joint capsule is not drawn.';
      acc = 'No single figure: published sensitivity and specificity vary widely between studies and populations, so it is used together with other tests and the history (Magee 2014).';
      not = 'The opposite leg and the examiner\'s hands are not drawn.';
    } else if (test === 'fadir') {
      d.legs[0] = { ...zeroLeg(), flex: lerp(0, 90, s), abd: lerp(0, -20, s), rot: lerp(0, -20, s), knee: lerp(0, 90, s) };
      pos = `Lying on the back; hip flexed ${D(90 * s)}, brought across the body (adducted) ${D(20 * s)} and turned inward ${D(20 * s)}`;
      how = 'The examiner holds the knee and the ankle and turns the thigh inward at the bent hip. Groin pain is a positive test.';
      stress = 'The front rim of the socket: the labrum (labelled) is pinched between the rim and the head-neck junction of the femur, as in femoroacetabular impingement.';
      acc = 'For femoroacetabular impingement (pooled): sensitivity 99%, specificity 5% (Reiman et al. 2015). A negative test makes impingement unlikely; a positive test does not confirm it.';
      not = 'The examiner\'s hands and the opposite leg are not drawn; the shape of the femoral head-neck junction (a cam) is not marked.';
      lenName = 'Acetabular labrum'; lenKey = 'Acetabular labrum';
    } else if (test === 'thomas') {
      // the other hip is hugged to the chest to flatten the lower back; the tested thigh hangs over the end of the table
      const tight = res === 'psoas' ? 14 : 0, rf = res === 'rectus' ? 28 : 0;
      d.legs[0] = { ...zeroLeg(), flex: lerp(0, tight, s), knee: lerp(0, 90 - rf, s) };
      d.legs[1] = { ...zeroLeg(), flex: lerp(0, 110, s), knee: lerp(0, 120, s) };
      pos = `Lying on the back at the end of the table; the other knee hugged to the chest (hip flexed ${D(110 * s)}) to flatten the lower back; the tested thigh hangs with the knee at ${D(90 - rf)}`;
      how = res === 'normal' ? 'The tested thigh lies flat on the table and the knee hangs at about 90°: normal length of the hip flexors.'
        : res === 'psoas' ? 'The thigh rises off the table (hip flexion shown): the iliopsoas is short.' : 'The knee straightens as the thigh is held down (knee at the angle shown): the rectus femoris is short.';
      stress = 'Iliopsoas (stretched when the hip extends over the table end) and rectus femoris (stretched by hip extension with the knee bent).';
      acc = 'A length test: it grades tightness and is not a diagnosis. The result depends on how well the lower back is flattened and on the table height, and it is read together with the history (Magee 2014).';
      not = 'The table edge and the examiner\'s hands are not drawn; the other leg is shown by its bones.';
      lenName = res === 'rectus' ? 'Rectus femoris' : 'Iliopsoas'; lenKey = res === 'rectus' ? 'Rectus femoris muscle' : 'Iliacus muscle';
      bed = -0.5;
    } else {
      // lying on the left side, the tested right leg on top: taken out and back, then released
      pose = SIDE;
      const stay = res === 'tight' ? 22 : -6;
      const up = Math.min(1, s * 2);
      const ab = lerp(30, stay, clamp((s - 0.5) * 2, 0, 1));
      d.legs[0] = { ...zeroLeg(), flex: -10 * up, abd: s < 0.5 ? 30 * up : ab, knee: 90 * up };
      pos = s < 0.5 ? `Lying on the left side; the top hip taken out (abducted) to ${D(lerp(0, 30, s * 2))} and back (extended) ${D(10 * Math.min(1, s * 2))}, knee bent 90°` : `The examiner lets go: the leg drops to ${D(ab)} of abduction`;
      how = res === 'normal' ? 'The leg falls until it is level or lower than level: no tightness.' : 'The leg stays up (abducted) after release: tight tensor fasciae latae and iliotibial tract.';
      stress = 'The tensor fasciae latae and the iliotibial tract (labelled), which run over the outside of the hip and knee and are stretched by hip adduction with the hip extended.';
      acc = 'It judges how far the leg drops, and what limits the drop is debated: the band itself is stiff, and the hip capsule and the gluteal muscles also hold the leg up. Treat it as a screen for tightness, not proof of iliotibial band tightness (Magee 2014).';
      not = 'The pelvis is held by the examiner (hands not drawn); the plinth is not shown from the side.';
      lenName = 'Iliotibial tract'; lenKey = 'Iliotibial tract';
      bed = 0.1;
    }
    applyDofs(rig, d);
    setRoot(pose);
    placeAt(wp(RL.thigh));
    if (pose === SUPINE) lieOn(bed);
    setMats((m) => (m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot || m.parent === rig.pelvis ? boneMat : faint));
    const wanted: Record<string, string[]> = { faber: ['Iliacus muscle', 'Psoas major'], fadir: ['Acetabular labrum'], thomas: ['Iliacus muscle', 'Psoas major', 'Rectus femoris muscle'], ober: ['Tensor fasciae latae', 'Iliotibial tract'] };
    for (const [n, k] of skinsByName) { poseSkin(k, wanted[test].includes(n)); k.mesh.material = /labrum|tract/i.test(n) ? lig : hot; }
    const ax = axes();
    const key = lenKey || (test === 'faber' ? 'Iliacus muscle' : test === 'ober' ? 'Iliotibial tract' : 'Iliacus muscle');
    const showSk = sk(key);
    const lk = sk(lenKey) ?? showSk;
    if (lk) names[0].set(new THREE.Box3().setFromObject(lk.mesh).getCenter(V()), (lenName === 'Iliopsoas' || !lenName ? 'Iliopsoas (hip flexor)' : lenName), true);
    if (test === 'thomas' && sk('Rectus femoris muscle')) names[4].set(new THREE.Box3().setFromObject(sk('Rectus femoris muscle')!.mesh).getCenter(V()), 'Rectus femoris', true);
    if (test === 'ober' && sk('Tensor fasciae latae')) names[4].set(new THREE.Box3().setFromObject(sk('Tensor fasciae latae')!.mesh).getCenter(V()), 'Tensor fasciae latae', true);
    names[1].set(wp(RL.thigh), 'Hip joint', true);
    names[2].set(wp(RL.shank), 'Knee', true);
    names[5].set(wp(RL.thigh).lerp(wp(RL.shank), 0.5), 'Femur (thigh bone)', true);
    if (test === 'faber') arrows[0].set(wp(RL.shank).addScaledVector(ax.up, 0.07), ax.up.clone().multiplyScalar(-0.07), 'Examiner presses the knee down', s > 0.7);
    else if (test === 'fadir') arrows[0].set(wp(RL.foot).addScaledVector(ax.right, 0.06), ax.right.clone().multiplyScalar(-0.06), 'Examiner turns the thigh inward', s > 0.7);
    else if (test === 'thomas') arrows[0].set(wp(RL.shank).addScaledVector(ax.up, 0.07), ax.up.clone().multiplyScalar(-0.06), 'Gravity: the thigh should lie flat', s > 0.7);
    else arrows[0].set(wp(RL.shank).addScaledVector(ax.up, 0.06), ax.up.clone().multiplyScalar(-0.06), 'Released: the leg drops', s > 0.5);
    const sp = lk ? span(lk) : { len: 1, len0: 1 };
    r.push({ label: 'Test', value: { faber: 'FABER (Patrick) test', fadir: 'FADIR test', thomas: 'Thomas test', ober: 'Ober test' }[test] as string });
    r.push({ label: 'Position', value: pos });
    r.push({ label: 'What is done and seen', value: how });
    r.push({ label: 'Structure stressed', value: `${stress}${show && lk && test !== 'faber' ? ` ${lenName}: ${pct(sp.len, sp.len0)} in length on this model (measured).` : ''}` });
    r.push({ label: 'Accuracy', value: acc });
    r.push({ label: 'Not shown', value: not });
  }

  // =====================================================================================================
  function meniscView(r: Readout[], show: boolean) {
    const test = ['mcm', 'mcl', 'thes'].includes(str('test', 'mcm')) ? str('test', 'mcm') : 'mcm';
    const s = stepOf();
    const d = newDofs();
    d.keepLegsVertical = false;
    let knee = 0, rot = 0, pos = '', how = '', stress = '';
    if (test === 'thes') {
      // standing on the right leg, knee about 20° bent: the body turns over the fixed foot, so the thigh turns on the tibia
      d.legs[0] = { ...zeroLeg(), knee: 20 };
      d.legs[1] = { ...zeroLeg(), flex: 40, knee: 90 };
      knee = 20; rot = 30 * Math.sin(s * Math.PI * 2);
      pos = `Standing on the right leg, knee bent 20°; turning to ${rot >= 0 ? 'the left (the tibia turns outward under the femur)' : 'the right (the tibia turns inward)'}: ${D(Math.abs(rot))}`;
      how = 'The person turns the body three times each way over the fixed foot while the examiner steadies the hands. Joint line pain, or a feeling of catching or locking, is a positive test.';
      stress = 'The menisci, squeezed between the femoral condyles and the tibial plateau as the femur turns on the tibia under body weight.';
    } else {
      const med = test === 'mcm';
      knee = lerp(130, 90, s); rot = med ? 30 : -25;
      d.legs[0] = { ...zeroLeg(), flex: 90, knee };
      pos = `Lying on the back; hip flexed 90°; the knee starts fully bent and is straightened to ${D(knee)}; the tibia is turned ${med ? 'outward 30°, with a varus (bow-leg) stress' : 'inward 25°, with a valgus (knock-knee) stress'}`;
      how = `The examiner turns the foot and straightens the knee while feeling along the ${med ? 'inner' : 'outer'} joint line. A painful click or a catch is a positive test.`;
      stress = `The posterior horn of the ${med ? 'medial' : 'lateral'} meniscus (labelled): it is caught between the femur and the tibia as the bent knee is straightened with rotation.`;
    }
    applyDofs(rig, d);
    setRoot(test === 'thes' ? STAND : SUPINE);
    const kneeAt = () => wp(RL.shank);
    // the tibia (with the foot) turns about its own long axis under the femur
    root.updateMatrixWorld(true);
    turn(RL.shank, kneeAt(), wp(RL.foot).sub(kneeAt()), test === 'thes' ? rot : rot * s);
    placeAt(kneeAt());
    if (test !== 'thes') lieOn(0.1);
    setMats((m) => (m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot ? boneMat : faint));
    for (const [n, k] of skinsByName) { poseSkin(k, true); k.mesh.material = (test === 'mcl' ? /Lateral/ : test === 'mcm' ? /Medial/ : /./).test(n) ? lig : calm; }
    const ax = axes();
    const mm = sk(test === 'mcl' ? 'Lateral meniscus' : 'Medial meniscus');
    if (mm) names[0].set(new THREE.Box3().setFromObject(mm.mesh).getCenter(V()), test === 'thes' ? 'Menisci (inner and outer)' : test === 'mcm' ? 'Medial meniscus' : 'Lateral meniscus', true);
    names[1].set(wp(RL.thigh).lerp(kneeAt(), 0.6), 'Femur (thigh bone)', true);
    names[2].set(kneeAt().add(ax.up.clone().multiplyScalar(0)), 'Knee joint line', true);
    names[4].set(wp(RL.thigh), 'Hip', true);
    names[3].set(wp(RL.foot), 'Ankle and foot (turns the tibia)', true);
    if (test !== 'thes') arrows[0].set(wp(RL.foot).addScaledVector(ax.right, 0.07), ax.right.clone().multiplyScalar(test === 'mcm' ? -0.0 : 0.0), '', false);
    notes[0].set(kneeAt().addScaledVector(ax.up, 0.09), test === 'thes' ? `Tibia turned ${D(Math.abs(rot))} ${rot >= 0 ? 'outward' : 'inward'}` : `Tibia turned ${D(Math.abs(rot * s))} ${rot >= 0 ? 'outward' : 'inward'}`, true);
    r.push({ label: 'Test', value: { mcm: 'McMurray test, medial meniscus', mcl: 'McMurray test, lateral meniscus', thes: 'Thessaly test (20°)' }[test] as string });
    r.push({ label: 'Position', value: pos });
    r.push({ label: 'What is done', value: how });
    r.push({ label: 'Structure stressed', value: stress });
    r.push({ label: 'Accuracy', value: 'For meniscal tears (pooled): McMurray sensitivity 61%, specificity 84%; Thessaly at 20° sensitivity 75%, specificity 87%; joint line tenderness sensitivity 83%, specificity 83% (Smith et al. 2015). Used together with the history and the joint line findings.' });
    r.push({ label: 'Not shown', value: test === 'thes' ? 'The body turning over the fixed foot is shown as the tibia turning under the thigh (the same relative turn); the other foot and the examiner are not drawn. The menisci move with the tibia here.' : 'The examiner\'s hands are not drawn; the menisci move with the tibia here.' });
  }

  // =====================================================================================================
  const patella = allMeshes.find((m) => /Patella/i.test(m.name));
  const patella0 = patella ? patella.position.clone() : V();
  function patellaView(r: Readout[], show: boolean) {
    const s = stepOf();
    const ang = clamp(num('angle', 20), 0, 60);
    const d = newDofs();
    d.keepLegsVertical = false;
    d.legs[0] = { ...zeroLeg(), knee: ang };
    applyDofs(rig, d);
    setRoot(SUPINE);
    root.updateMatrixWorld(true);
    // the patella moves out (lateral) with the examiner's push; the body's right is its lateral side
    const ax = axes();
    let glide = 0;
    if (patella) {
      patella.position.copy(patella0);
      patella.updateMatrixWorld(true);
      const w = new THREE.Box3().setFromObject(patella);
      const width = Math.max(w.max.x - w.min.x, w.max.y - w.min.y, w.max.z - w.min.z) * 0.9;
      glide = width * 0.5 * s; // up to half the patellar width (published teaching value: the apprehension point is near 25 to 50% of the width)
      const lat = ax.right.clone();
      const local = patella.parent!.worldToLocal(root.localToWorld(root.worldToLocal(patella.getWorldPosition(V())).addScaledVector(lat, glide)));
      patella.position.copy(local);
      patella.updateMatrixWorld(true);
    }
    placeAt(wp(RL.shank));
    lieOn(0.1);
    setMats((m) => (m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot ? boneMat : faint));
    if (patella) patella.material = new THREE.MeshStandardMaterial({ color: 0xffd7a8, roughness: 0.7 });
    const pc = patella ? root.worldToLocal(new THREE.Box3().setFromObject(patella).getCenter(V())) : wp(RL.shank);
    for (const [, k] of skinsByName) { poseSkin(k, true); k.mesh.material = lig; }
    names[0].set(pc.clone().addScaledVector(ax.front, 0.03), 'Patella', true);
    names[1].set(wp(RL.thigh), 'Femur', true);
    names[2].set(wp(RL.shank).addScaledVector(ax.front, -0.0), 'Tibia', true);
    const ret = sk('Medial patellar retinaculum');
    if (ret) names[3].set(new THREE.Box3().setFromObject(ret.mesh).getCenter(V()), 'Medial patellar retinaculum', true);
    dots[0].set(pc.clone().addScaledVector(ax.right, -0.022), 'Medial patellofemoral ligament (not separate in the atlas)', true);
    arrows[0].set(pc.clone().addScaledVector(ax.right, -0.07), ax.right.clone().multiplyScalar(0.06), 'Examiner pushes the patella outward', s > 0.2);
    const widthMm = patella ? (() => { const w = new THREE.Box3().setFromObject(patella); return Math.max(w.max.x - w.min.x, w.max.y - w.min.y, w.max.z - w.min.z) * 0.9 * 1000; })() : 0;
    r.push({ label: 'Test', value: 'Patellar apprehension test' });
    r.push({ label: 'Position', value: `Lying on the back, knee bent ${D(ang)}, thigh muscles relaxed` });
    r.push({ label: 'What is done', value: 'The examiner pushes the patella outward (laterally). A positive test is apprehension (the person fears the kneecap will slip out and the thigh muscle tightens to stop it), not pain alone.' });
    r.push({ label: 'Patella moved outward (measured)', value: `${(glide * 1000).toFixed(0)} mm${widthMm ? ` (${((glide * 1000 / widthMm) * 100).toFixed(0)}% of its width)` : ''}`, bar: { share: clamp(s, 0.02, 1), color: '#f59e0b' } });
    r.push({ label: 'Structure stressed', value: 'The medial patellar retinaculum and the medial patellofemoral ligament, the main restraint against outward movement near 20° of bend, before the patella is held by the groove of the femur.' });
    r.push({ label: 'Accuracy', value: 'For the moving patellar apprehension test (the knee bent and straightened while the patella is pushed outward), sensitivity 100% and specificity 88.4% against a push under anaesthesia in one small study (Ahmad et al. 2009). Evidence for the static test is limited.' });
    r.push({ label: 'Not shown', value: 'The patella is moved as a whole on this model; the examiner\'s hand is not drawn; the quadriceps is not drawn.' });
  }

  // =====================================================================================================
  function wristView(r: Readout[], show: boolean) {
    const s = stepOf();
    const dev = 40 * s;
    const d = newDofs();
    d.arms[0] = { ...zeroArm(), flex: 5, elbow: 90, abd: 0, rot: 0 };
    applyDofs(rig, d);
    setRoot(STAND);
    root.updateMatrixWorld(true);
    // ulnar deviation: the hand turns about the line through the wrist across the palm
    const wristAt = () => wp(R.hand);
    const palm = (() => { const a = wp(R.hand), b = wp(R.fore); return a.clone().sub(b).normalize(); })();
    const side = V(0, 1, 0).cross(palm).normalize();
    turn(R.hand, wristAt(), side.lengthSq() > 0.1 ? side : V(0, 0, 1), dev);
    placeAt(wristAt());
    setMats((m) => (m.parent === R.fore || m.parent === R.hand ? boneMat : faint));
    for (const [n, k] of skinsByName) { poseSkin(k, true); k.mesh.material = /retinaculum/i.test(n) ? calm : hot; }
    const ax = axes();
    const apl = sk('Abductor pollicis longus'), epb = sk('Extensor pollicis brevis');
    const sa = apl ? span(apl) : { len: 1, len0: 1 };
    const se = epb ? span(epb) : { len: 1, len0: 1 };
    if (apl) names[0].set(new THREE.Box3().setFromObject(apl.mesh).getCenter(V()), 'Abductor pollicis longus', true);
    if (epb) names[4].set(new THREE.Box3().setFromObject(epb.mesh).getCenter(V()).addScaledVector(ax.up, -0.02), 'Extensor pollicis brevis', true);
    names[1].set(wp(R.fore), 'Forearm (radius and ulna)', true);
    names[2].set(wristAt(), 'Wrist: the radial styloid is the bony point at the thumb side', true);
    names[3].set(wp(R.hand).addScaledVector(ax.up, -0.07), 'Hand', true);
    // the line of the forearm carried on past the wrist: the angle of the hand from it is the ulnar deviation
    const fa = wp(R.hand).sub(wp(R.fore)).normalize();
    bar(refLine, wristAt(), wristAt().addScaledVector(fa, 0.2), 0.0012);
    notes[0].set(wristAt().addScaledVector(fa, 0.2), `Forearm line; the hand is turned ${D(dev)} away from it, toward the little finger`, true);
    r.push({ label: 'Test', value: 'Finkelstein test' });
    r.push({ label: 'Position', value: `Forearm held steady; the wrist turned toward the little finger (ulnar deviation) ${D(dev)}, with the thumb held in the palm` });
    r.push({ label: 'What is done', value: 'The examiner holds the thumb in the hand and turns the wrist toward the little finger. Sharp pain over the radial styloid (the thumb side of the wrist) is a positive test.' });
    r.push({ label: 'Structure stressed', value: `The first dorsal compartment tendons (red), in their sheath under the extensor retinaculum: abductor pollicis longus ${show ? pct(sa.len, sa.len0) : ''} and extensor pollicis brevis ${show ? pct(se.len, se.len0) : ''} in length on this model (measured).` });
    r.push({ label: 'Accuracy', value: 'There is no firm accuracy figure for the Finkelstein test itself. In a selected group compared with ultrasound, the related Eichhoff manoeuvre (thumb held in the fist) had sensitivity 89% but specificity 14% (Goubau et al. 2014): it is very often painful in people without the condition. Use it with tenderness over the first compartment and the history.' });
    r.push({ label: 'Not shown', value: 'The thumb and fingers are not posed on this skeleton (the thumb is said to be held in the palm); the examiner\'s hands are not drawn. Pain here can also come from the thumb base joint or intersection syndrome.' });
  }

  // =====================================================================================================
  function ankleView(r: Readout[], show: boolean) {
    const test = ['thompson', 'drawer', 'tilt'].includes(str('test', 'thompson')) ? str('test', 'thompson') : 'thompson';
    const s = stepOf();
    const bad = str('result', 'normal') === 'positive';
    const d = newDofs();
    d.keepLegsVertical = false;
    let pos = '', how = '', stress = '', acc = '', not = '', pose = SUPINE, bed = 0.1;
    let pf = 0, shift = 0, inv = 0;
    if (test === 'thompson') {
      pose = PRONE;
      pf = bad ? 0 : lerp(0, -25, s);
      d.legs[0] = { ...zeroLeg(), knee: 90, dorsi: pf };
      pos = `Lying face down with the knee bent 90° (feet over the table end); the calf squeezed. The foot ${bad ? 'does not move' : `moves into plantarflexion (${D(Math.abs(pf))})`}`;
      how = bad ? 'The foot does not point down when the calf is squeezed: the Achilles tendon is ruptured (positive).' : 'The foot points down when the calf is squeezed: the Achilles tendon is intact (negative).';
      stress = 'The calf (gastrocnemius and soleus) pulls the heel through the calcaneal (Achilles) tendon; squeezing shortens the muscle belly and should turn the foot down.';
      acc = 'For complete Achilles tendon rupture: sensitivity 96 to 100% and specificity 93 to 100% (Maffulli 1998; Garras et al. 2012; Schwieterman et al. 2013). Data are limited; partial tears can give a normal result.';
      not = 'The examiner\'s hand is not drawn; the calf muscles move with the leg bones here (the squeeze itself is shown by the arrow).';
      bed = 0.1;
    } else if (test === 'drawer') {
      pf = 20; shift = bad ? 0.011 : 0.004; shift *= s;
      d.legs[0] = { ...zeroLeg(), flex: 0, knee: 90, dorsi: -pf };
      pos = `Lying on the back, knee bent 90°, ankle plantarflexed ${D(pf)}; the heel pulled forward ${(shift * 1000).toFixed(0)} mm while the shin is held`;
      how = bad ? 'The foot slides forward more than the other side, often with a dimple in front of the outer ankle bone (shown as the larger shift): the anterior talofibular ligament is torn.' : 'The foot moves only a little (a few millimetres) and stops firmly: the ligament is intact.';
      stress = 'The anterior talofibular ligament (labelled): it runs from the fibula to the talus and holds the talus back in plantarflexion.';
      acc = 'In people with a history of sprain: sensitivity 74 to 83%, specificity 38 to 40%. Soon after injury results differ: sensitivity 80% within 48 hours in one study and 32% within five days in another (studies reviewed by Larkins et al. 2020). It works best a few days after the injury, once swelling has gone.';
      not = 'The examiner\'s hands are not drawn; the movement of the talus inside the joint is shown as the whole foot sliding on the shin.';
    } else {
      inv = bad ? 22 : 8; inv *= s;
      d.legs[0] = { ...zeroLeg(), knee: 90, dorsi: 0 };
      pos = `Lying on the back, ankle at a right angle; the heel turned inward (inversion) ${D(inv)} while the shin is held`;
      how = bad ? 'The talus tilts much more than the other side (shown): the calcaneofibular ligament (and usually the anterior talofibular) is torn.' : 'The tilt is small and firm: the lateral ligaments are intact.';
      stress = 'The calcaneofibular ligament (labelled) from the fibula to the heel bone, and the anterior talofibular ligament, which together stop the heel turning in.';
      acc = 'In one small study of people with a history of sprain: sensitivity 52% and specificity 88% for combined anterior talofibular and calcaneofibular ligament damage (reviewed by Larkins et al. 2020). Comparing with the other ankle matters more than any one number.';
      not = 'Tilt is shown by turning the foot under the shin about the heel-to-toe line (the talus moves inside the joint); the examiner\'s hands are not drawn.';
    }
    applyDofs(rig, d);
    setRoot(pose);
    root.updateMatrixWorld(true);
    const ankleAt = () => wp(RL.foot);
    let ax = axes();
    const startM = RL.foot.children.filter((o) => (o as THREE.Mesh).isMesh).map((o) => ({ g: (o as THREE.Mesh).geometry, m: (o as THREE.Mesh).matrixWorld.clone() }));
    const pre = rig.root.position.clone();
    const rest = ankleAt();
    if (shift) {
      // the whole foot slides forward on the shin
      const shin = wp(RL.shank).sub(ankleAt()).normalize();
      const fwd = ax.front.clone().sub(shin.clone().multiplyScalar(ax.front.dot(shin))).normalize();
      RL.foot.position.add(RL.foot.parent!.worldToLocal(root.localToWorld(ankleAt().addScaledVector(fwd, shift))).sub(RL.foot.position));
      RL.foot.updateMatrixWorld(true);
    }
    if (inv) {
      const toe = wp(RL.toes).sub(wp(RL.foot));
      turn(RL.foot, ankleAt(), toe.normalize(), -inv);
    }
    const moved = ankleAt();
    placeAt(ankleAt());
    ax = axes();
    if (shift || inv) {
      const dl = rig.root.position.clone().sub(pre);
      startM.forEach((e, i) => {
        let gm = ghosts[i];
        if (!gm) { gm = new THREE.Mesh(e.g, ghostMat); gm.matrixAutoUpdate = false; gm.renderOrder = 5; add(gm); ghosts[i] = gm; }
        gm.geometry = e.g; gm.visible = true;
        gm.matrix.copy(e.m).premultiply(new THREE.Matrix4().makeTranslation(dl.x, dl.y, dl.z));
        gm.matrixWorldNeedsUpdate = true;
      });
    }
    if (pose === SUPINE) lieOn(bed);
    setMats((m) => (m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot ? boneMat : faint));
    for (const [n, k] of skinsByName) {
      poseSkin(k, true);
      const isLig = /talofibular|calcaneofibular/.test(n);
      k.mesh.material = test === 'thompson' ? (isLig ? calm : hot) : isLig ? (test === 'drawer' ? (/Anterior/.test(n) ? lig : calm) : lig) : calm;
      if (test !== 'thompson' && !isLig) k.mesh.visible = false;
      if (test === 'thompson' && isLig) k.mesh.visible = false;
    }
    const atfl = sk('Anterior talofibular ligament'), cfl = sk('Calcaneofibular ligament');
    const focus = test === 'tilt' ? cfl : test === 'drawer' ? atfl : sk('Calcaneal tendon');
    const nm = test === 'tilt' ? 'Calcaneofibular ligament' : test === 'drawer' ? 'Anterior talofibular ligament' : 'Calcaneal (Achilles) tendon';
    if (focus) names[0].set(new THREE.Box3().setFromObject(focus.mesh).getCenter(V()), nm, true);
    if (test === 'tilt' && atfl) names[4].set(new THREE.Box3().setFromObject(atfl.mesh).getCenter(V()), 'Anterior talofibular ligament', true);
    if (test === 'thompson' && sk('Soleus muscle')) names[4].set(new THREE.Box3().setFromObject(sk('Soleus muscle')!.mesh).getCenter(V()), 'Calf muscles', true);
    names[1].set(wp(RL.shank).lerp(ankleAt(), 0.7), 'Shin bones (tibia and fibula)', true);
    names[2].set(ankleAt(), 'Ankle (talus under the shin bones)', true);
    names[3].set(wp(RL.toes), 'Foot', true);
    if (test === 'thompson') arrows[0].set(wp(RL.shank).lerp(ankleAt(), 0.3).addScaledVector(ax.front, -0.08), ax.front.clone().multiplyScalar(0.06), 'Squeeze the calf', s > 0.2);
    else if (test === 'drawer') arrows[0].set(rest.clone().add(rig.root.position.clone().sub(pre)).addScaledVector(ax.up, -0.0), moved.clone().sub(rest), `Foot slides forward ${(shift * 1000).toFixed(0)} mm (the blue copy is the start)`, shift > 0.0005);
    else if (test === 'tilt') notes[0].set(ankleAt().addScaledVector(ax.up, -0.07), `Heel turned in ${D(inv)} (the blue copy is the start)`, true);
    const sp = focus ? span(focus) : { len: 1, len0: 1 };
    bars.forEach((b) => (b.visible = false));
    if (test !== 'thompson') [[atfl, 0], [cfl, 1]].forEach(([k, i]) => { const kk = k as Skin | undefined; if (!kk || (test === 'drawer' && i === 1)) return; const e = span(kk); bar(bars[i as number], e.a, e.b); });
    r.push({ label: 'Test', value: { thompson: 'Thompson (calf squeeze) test', drawer: 'Anterior drawer test of the ankle', tilt: 'Talar tilt (inversion stress) test' }[test] as string });
    r.push({ label: 'Position', value: pos });
    r.push({ label: 'What is done and seen', value: how });
    r.push({ label: 'Structure stressed', value: `${stress}${show && focus && test !== 'thompson' ? ` ${nm}: ${pct(sp.len, sp.len0)} in length on this model (measured).` : ''}` });
    r.push({ label: 'Accuracy', value: acc });
    r.push({ label: 'Not shown', value: not });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'cuff') cuffView(r, show);
    else if (mode === 'inst') instView(r, show);
    else if (mode === 'hip') hipView(r, show);
    else if (mode === 'menisc') meniscView(r, show);
    else if (mode === 'patella') patellaView(r, show);
    else if (mode === 'wrist') wristView(r, show);
    else ankleView(r, show);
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
      tAnim = t > 0 ? t : undefined;
      update();
    },
    readouts: () => out,
  };
}
