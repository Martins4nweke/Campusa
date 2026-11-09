// Skin, referred pain and exercise prescription (stage 78), on the atlas body (Z-Anatomy rig bones, skin shells, organs).
//   mode 'pi'     pressure injury stages: the body lies (or sits) so a common site takes the weight; the bone point is found as the
//                 lowest vertex of that bone; a magnified block of tissue beside it (drawn) shows how deep each stage goes.
//   mode 'burn'   burn positioning: the position of comfort against the anti-contracture position, joint by joint, lying on a bed.
//   mode 'refer'  visceral referred pain: the organ (real atlas mesh) and the skin area its pain is felt in (painted on the
//                 atlas skin shells, placed from landmarks found on the bones), with the red flags.
//   mode 'fitt'   FITT: a walker on a treadmill and the week drawn as seven columns (minutes per day, coloured by intensity).
//   mode 'rm'     loads from the 1RM: a barbell curl; the plates on the bar are the load for the goal; the 1RM is estimated from a set.
//   mode 'prog'   progression over the weeks: the same curl, the load raised by a set share each time the target is passed.
// Drawn (Simplified, said on screen): the tissue block, the bed and seat, the treadmill, the bar and plates, the painted zones.
// Teaching values are listed on screen in each view.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout, ReadoutCurve } from './types';
import { applyDofs, bakeWorld, buildRig, gaitDofs, loadParts, newDofs, spread, zeroArm, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, transparent: o < 1, opacity: o, depthWrite: o >= 1 });

async function loadAll(url: string): Promise<THREE.Mesh[]> {
  try {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    g.scene.updateMatrixWorld(true);
    const list: THREE.Mesh[] = [];
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
      m.name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      list.push(m);
    });
    return list;
  } catch {
    return [];
  }
}

// ---------- pressure injury ----------
export const PI_SITES: Record<string, { label: string; pos: 'supine' | 'side' | 'sit'; bone: RegExp; side: boolean; posLabel: string }> = {
  sacrum: { label: 'Sacrum and tailbone', pos: 'supine', bone: /^(Sacrum|Coccyx)/, side: false, posLabel: 'Lying on the back' },
  heel: { label: 'Heel (calcaneus)', pos: 'supine', bone: /^Calcaneus/, side: true, posLabel: 'Lying on the back' },
  occiput: { label: 'Back of the head (occiput)', pos: 'supine', bone: /^Occipital bone/, side: false, posLabel: 'Lying on the back' },
  trochanter: { label: 'Greater trochanter (side of the hip)', pos: 'side', bone: /^Femur/, side: true, posLabel: 'Lying on the right side' },
  ischium: { label: 'Ischial tuberosity (sitting bone)', pos: 'sit', bone: /^Hip bone/, side: true, posLabel: 'Sitting in a chair' },
};
export const PI_STAGES: Record<string, { label: string; depth: number; text: string }> = {
  '1': { label: 'Stage 1', depth: 0, text: 'Intact skin with a patch of redness that does not fade when pressed (it may look different in darkly pigmented skin). No skin is lost.' },
  '2': { label: 'Stage 2', depth: 0.013, text: 'Partial-thickness skin loss: the dermis is exposed; the wound bed is pink or red and moist, or an intact or broken blister. Fat is not visible.' },
  '3': { label: 'Stage 3', depth: 0.036, text: 'Full-thickness skin loss: fat is visible in the wound; fascia, muscle, tendon, ligament, cartilage and bone are not. Depth depends on the site.' },
  '4': { label: 'Stage 4', depth: 0.074, text: 'Full-thickness skin and tissue loss: fascia, muscle, tendon, ligament, cartilage or bone is exposed or can be felt in the wound.' },
  unst: { label: 'Unstageable', depth: 0.05, text: 'Full-thickness loss whose depth cannot be seen because slough or eschar covers the base; once removed it is a stage 3 or 4. Stable dry eschar on the heel is not removed.' },
  dtpi: { label: 'Deep tissue pressure injury', depth: 0, text: 'Intact or non-intact skin with a persistent deep red, maroon or purple area that does not blanch: the damage starts deep, at the bone-muscle interface, and may open up quickly or settle.' },
};
// the layers of the drawn block, top (skin surface) to bottom, with their drawn thickness in metres (not to scale; teaching)
const LAYERS: { name: string; t: number; color: number }[] = [
  { name: 'Epidermis', t: 0.006, color: 0xe8b796 },
  { name: 'Dermis', t: 0.014, color: 0xf2c4ae },
  { name: 'Fat (subcutaneous tissue)', t: 0.03, color: 0xf6dd8b },
  { name: 'Muscle and fascia', t: 0.025, color: 0xb04a4a },
  { name: 'Bone', t: 0.025, color: 0xe9dfc9 },
];

// ---------- burns ----------
export const BURN_AREAS: Record<string, { label: string; bones: RegExp; right: boolean; tend: string; anti: string }> = {
  all: { label: 'All areas', bones: /^$/, right: false, tend: 'Each area pulls toward flexion and adduction: the position of comfort.', anti: 'Neck slightly extended, shoulders abducted about 90°, elbows straight, hips straight and slightly apart, knees straight, ankles at 90°.' },
  neck: { label: 'Front of the neck', bones: /^(Vertebra C|Atlas|Axis|Mandible|Hyoid)/, right: false, tend: 'Flexion: the chin is pulled toward the chest.', anti: 'Neutral to slight extension: no pillow under the head (a neck conformer or collar may be used).' },
  axilla: { label: 'Armpit and shoulder', bones: /^(Scapula|Humerus|Clavicle)/, right: true, tend: 'Adduction and internal rotation: the arm is held against the side.', anti: 'Abduction to about 90° with slight horizontal flexion (and slight external rotation), on an arm board or with an axilla splint.' },
  elbow: { label: 'Front of the elbow', bones: /^(Humerus|Ulna|Radius)/, right: true, tend: 'Flexion, with the forearm turned palm down.', anti: 'Full extension with the forearm neutral or turned palm up (an extension splint).' },
  hip: { label: 'Front of the hip and groin', bones: /^(Hip bone|Femur)/, right: true, tend: 'Flexion, adduction (or the "frog" position of flexion, abduction and external rotation).', anti: 'Hip straight with neutral rotation and about 10–15° of abduction; lying prone helps.' },
  knee: { label: 'Back of the knee', bones: /^(Femur|Tibia|Fibula|Patella)/, right: true, tend: 'Flexion (no pillow under the knees).', anti: 'Full extension (a knee extension splint).' },
  ankle: { label: 'Ankle and foot', bones: /^(Tibia|Fibula|Talus|Calcaneus|Navicular|Cuboid|Cuneiform|Metatarsal)/, right: true, tend: 'Plantarflexion (foot drop).', anti: 'Neutral, with the foot at 90° to the leg (a foot board or splint); watch the heel for pressure.' },
};

// ---------- referred pain ----------
export const ORGANS: Record<string, { label: string; mesh: RegExp; file: 'th-organ' | 'th-muscle' | 'ab-organ'; color: number }> = {
  heart: { label: 'Heart', mesh: /^(Left|Right) (ventricle|atrium)$/, file: 'th-organ', color: 0xdc2626 },
  diaphragm: { label: 'Diaphragm', mesh: /^Diaphragm$/, file: 'th-muscle', color: 0xd97706 },
  gallbladder: { label: 'Gallbladder', mesh: /^Gallbladder$/, file: 'ab-organ', color: 0x16a34a },
  kidney: { label: 'Kidney and ureter (right)', mesh: /^(Kidney|Ureter) \(right\)$/, file: 'ab-organ', color: 0x7c3aed },
  appendix: { label: 'Appendix', mesh: /^Vermiform appendix$/, file: 'ab-organ', color: 0xdb2777 },
  pancreas: { label: 'Pancreas', mesh: /^Pancreas$/, file: 'ab-organ', color: 0xca8a04 },
  spleen: { label: 'Spleen', mesh: /^Spleen$/, file: 'ab-organ', color: 0x9333ea },
};
const REFER_TEXT: Record<string, { area: string; flags: string; why: string }> = {
  heart: { area: 'Behind the sternum and the left chest, the left shoulder and the inner side of the left arm, the neck and jaw; sometimes the upper back or the upper abdomen.', flags: 'Chest, jaw or arm pain brought on by effort and eased by rest, or with breathlessness, sweating, nausea or a feeling of doom: stop and get emergency help. Women more often have atypical symptoms.', why: 'The heart shares spinal segments (about C3 to T4) with the chest wall, shoulder and arm.' },
  diaphragm: { area: 'The top of the shoulder on the same side (the central diaphragm); the lower ribs (its edges).', flags: 'Shoulder-tip pain that does not change with shoulder movement but does with breathing, or after abdominal surgery, injury or with a known abdominal problem.', why: 'The phrenic nerve (C3 to C5) supplies the central diaphragm and the skin of the shoulder tip shares those segments.' },
  gallbladder: { area: 'The right upper abdomen, under the right shoulder blade and the right shoulder.', flags: 'Pain after fatty meals, with nausea, fever or yellowing of the skin; shoulder pain that shoulder tests do not reproduce.', why: 'Shared segments with the upper abdomen and back, and irritation of the diaphragm above it.' },
  kidney: { area: 'The loin at the angle between the lowest rib and the spine, the flank, and down into the groin (and the inner thigh).', flags: 'Colicky pain that the person cannot get comfortable with, blood in the urine, fever or pain on passing urine; not changed by back movement.', why: 'The kidney and ureter are supplied from about T10 to L2, the segments of the loin, flank and groin.' },
  appendix: { area: 'First a vague ache around the navel; later sharp pain in the right lower abdomen (around McBurney\'s point).', flags: 'Pain moving from the navel to the right lower abdomen, with fever, loss of appetite, nausea or pain on coughing or walking: same-day medical assessment.', why: 'Early, the inflamed organ is felt in its segment (about T10, the navel); later the inflamed lining over it (somatic nerves) localises the pain.' },
  pancreas: { area: 'The upper abdomen (epigastrium) going through to the middle of the back; sometimes the left shoulder.', flags: 'Deep upper abdominal and back pain, eased by leaning forward, with weight loss, nausea, yellow skin or a history of heavy alcohol use or gallstones.', why: 'Segments about T6 to T10 shared with the upper abdomen and back; the tail touches the left diaphragm.' },
  spleen: { area: 'The left upper abdomen and the top of the left shoulder (Kehr\'s sign, especially after injury).', flags: 'Left shoulder-tip pain after a blow to the left lower ribs or abdomen, with dizziness or fast pulse: emergency.', why: 'Blood under the left diaphragm irritates it, and the phrenic nerve (C3 to C5) refers this to the shoulder tip.' },
};

// ---------- exercise prescription ----------
export const FITT_INT: Record<string, { label: string; met: number; color: number; walk: string; speed: number }> = {
  light: { label: 'Light (under 3 METs)', met: 2.5, color: 0x94a3b8, walk: 'slow walking', speed: 3 },
  moderate: { label: 'Moderate (3 to under 6 METs)', met: 4, color: 0x16a34a, walk: 'brisk walking', speed: 5.5 },
  vigorous: { label: 'Vigorous (6 METs or more)', met: 7, color: 0xdc2626, walk: 'very brisk walking uphill', speed: 6.5 },
};
export const RM_GOALS: Record<string, { label: string }> = {
  strength: { label: 'Strength' }, hypertrophy: { label: 'Muscle size (hypertrophy)' }, endurance: { label: 'Muscle endurance' }, power: { label: 'Power' },
};
const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));
const brzycki = (w: number, r: number) => (r <= 1 ? w : (w * 36) / (37 - r));
/** the load for r repetitions from a 1RM (the formula turned round) */
const loadFor = (rm: number, r: number, f: string) => (f === 'brzycki' ? (rm * (37 - r)) / 36 : rm / (1 + r / 30));
/** the share of 1RM (%) and repetitions for a goal and guideline: [low %, high %, reps text, sets text] */
function goalRange(goal: string, guide: string, rm: number, f: string): { lo: number; hi: number; reps: string; sets: string; note: string } {
  const pc = (r: number) => (loadFor(rm, r, f) / rm) * 100;
  if (guide === '2026') {
    if (goal === 'strength') return { lo: 78, hi: 85, reps: 'about 3 to 8', sets: '2 to 3 sets an exercise', note: 'Heavier loads (about 80% of 1RM) for strength.' };
    if (goal === 'hypertrophy') return { lo: 30, hi: 100, reps: 'to near fatigue at any load', sets: 'about 10 or more sets a week for each muscle group', note: 'The load matters little for muscle size; the weekly number of sets does. The bar shows 65% as an example.' };
    if (goal === 'power') return { lo: 30, hi: 70, reps: 'few, moved as fast as possible', sets: 'several sets', note: 'Moderate loads (30–70% of 1RM) lifted as fast as possible.' };
    return { lo: 40, hi: 60, reps: 'more than 15', sets: '2 to 3 sets, short rests', note: 'The 2026 summaries read give no separate endurance load: the 2009 values are shown.' };
  }
  if (goal === 'strength') return { lo: pc(12), hi: pc(8), reps: '8 to 12 (novice); later 1 to 6', sets: '1 to 3 sets, 2 to 3 days a week', note: 'Novices: loads that allow 8–12 repetitions (8–12 RM); trained people move toward 1–6 RM.' };
  if (goal === 'hypertrophy') return { lo: pc(12), hi: pc(6), reps: '6 to 12', sets: 'multiple sets, 1–2 min rest', note: 'Loads of 1–12 RM with emphasis on 6–12 RM, more sets for more growth.' };
  if (goal === 'power') return { lo: 30, hi: 60, reps: '3 to 6, fast', sets: '3 to 5 sets', note: 'Light loads (30–60% of 1RM for the upper body) moved fast, as well as strength work.' };
  return { lo: 40, hi: 60, reps: 'more than 15', sets: 'multiple sets, under 90 s rest', note: 'Light to moderate loads (40–60% of 1RM) for high repetitions.' };
}
const BAR_KG = 10; // the curl bar (teaching value)
const PLATE: { kg: number; r: number; w: number; color: number }[] = [
  { kg: 10, r: 0.17, w: 0.026, color: 0x1d4ed8 }, { kg: 5, r: 0.14, w: 0.02, color: 0x16a34a }, { kg: 2.5, r: 0.11, w: 0.017, color: 0xdc2626 }, { kg: 1.25, r: 0.09, w: 0.014, color: 0x475569 },
];

export async function buildSkinRx(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'pi');
  const B = bases.base;
  const refer = mode === 'refer';
  const none = Promise.resolve([] as THREE.Mesh[]);
  const [parts, thSkin, abSkin, pvSkin, ulSkin, hnSkin, spSkin, thOrgan, thMuscle, abOrgan] = await Promise.all([
    loadParts(bases),
    refer ? loadAll(`${B}/thorax/skin.glb`) : none,
    refer ? loadAll(`${B}/abdomen/skin.glb`) : none,
    refer ? loadAll(`${B}/pelvis/skin.glb`) : none,
    refer ? loadAll(`${B}/upper-limb/skin.glb`) : none,
    refer ? loadAll(`${bases.headBase}/head-neck/skin.glb`) : none, // stage 82: the current head and neck folder (v10's copy is removed)
    refer ? loadAll(`${B}/spine/skin.glb`) : none,
    refer ? loadAll(`${B}/thorax/organ.glb`) : none,
    refer ? loadAll(`${B}/thorax/muscle.glb`) : none,
    refer ? loadAll(`${B}/abdomen/organ.glb`) : none,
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
  const num = (k: string, d: number) => { const x = Number(values[k]); return values[k] === undefined || values[k] === '' || !Number.isFinite(x) ? d : x; };
  const str = (k: string, d: string) => (values[k] === undefined || values[k] === '' ? d : String(values[k]));

  const bones: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) bones.push(o as THREE.Mesh); });
  const boneMat = bones[0]?.material as THREE.Material;
  const hotMat = mat(0xf97316, 1);
  // each bone's side at rest (x of its centre): the side is lost once the body is turned
  applyDofs(rig, newDofs());
  rig.root.updateMatrixWorld(true);
  const restSide = new Map<THREE.Mesh, number>();
  for (const m of bones) { const c = new THREE.Box3().setFromObject(m).getCenter(V()); restSide.set(m, c.x); }
  /** world (= atlas at rest) vertices of the rig bones whose names match, every k-th */
  const boneVerts = (re: RegExp, k = 2, side?: -1 | 1) => {
    const o: THREE.Vector3[] = [];
    for (const m of bones) {
      if (!re.test(m.name)) continue;
      if (side && Math.sign(restSide.get(m) ?? 0) !== side) continue;
      const a = m.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i += k) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld));
    }
    return o;
  };

  // marks
  const names = Array.from({ length: 10 }, () => nameTag());
  for (const n of names) { add(n.object); labels.push(n.object); }
  const tags = Array.from({ length: 4 }, (_, i) => tag(['#334155', '#b91c1c', '#0f766e', '#7c3aed'][i]));
  for (const t of tags) { add(t.object); labels.push(t.object); }
  const dots = Array.from({ length: 4 }, () => pointMark('#b91c1c', 0.007));
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  const meas = Array.from({ length: 2 }, (_, i) => measureLine(['#7c3aed', '#0d9488'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const fixed = new THREE.Group(); add(fixed); // drawn pieces rebuilt on each update
  const clearFixed = () => { for (const c of [...fixed.children]) { fixed.remove(c); c.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.()); } };
  const slab = (w: number, h: number, d: number, c: number, o = 1) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o));
  const put = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); fixed.add(m); return m; };
  function hideAll() {
    for (const n of names) n.set(V(), '', false);
    for (const t of tags) t.set(V(), '', false);
    for (const d of dots) d.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    clearFixed();
    rig.root.quaternion.identity();
    rig.root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    for (const m of bones) m.material = boneMat;
  }
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const rollQ = (deg: number) => SUPINE.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), deg * D2R)); // + = left side down
  const setPose = (q: THREE.Quaternion, d: Dofs) => { rig.root.quaternion.copy(q); rig.root.position.set(0, 0, 0); applyDofs(rig, d); rig.root.updateMatrixWorld(true); };
  /** move the body so the world point p ends at `to` */
  const moveTo = (p: THREE.Vector3, to: THREE.Vector3) => { rig.root.position.add(to.clone().sub(p)); rig.root.updateMatrixWorld(true); };
  /** the lowest vertex (in the room) of the bones matching re on a side (posed) */
  function lowest(re: RegExp, side?: -1 | 1) {
    const tmp = V(); const best = V(0, Infinity, 0);
    for (const m of bones) {
      if (!re.test(m.name)) continue;
      if (side && Math.sign(restSide.get(m) ?? 0) !== side) continue;
      const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 2) { tmp.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); if (tmp.y < best.y) best.copy(tmp); }
    }
    return root.worldToLocal(best.clone());
  }
  const lowestAll = () => { let lo = Infinity; const tmp = V(); for (const m of bones) { const a = m.geometry.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < a.count; i += 7) { tmp.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); lo = Math.min(lo, tmp.y); } } return lo; };

  // =================================================================== pressure injury ===================================================================
  const SITE_AT = V(0, 0.75, 0); // the site is put here so the fixed camera sees it
  function piView(r: Readout[], show: boolean) {
    const sk = PI_SITES[str('site', 'sacrum')] ? str('site', 'sacrum') : 'sacrum';
    const S = PI_SITES[sk];
    const stk = PI_STAGES[str('stage', '2')] ? str('stage', '2') : '2';
    const ST = PI_STAGES[stk];
    const d = newDofs();
    if (S.pos === 'sit') { for (const i of [0, 1]) d.legs[i] = { ...zeroLeg(), flex: 90, knee: 90 }; d.keepLegsVertical = false; }
    if (S.pos === 'side') { for (const i of [0, 1]) d.legs[i] = { ...zeroLeg(), flex: i === 0 ? 10 : 35, knee: i === 0 ? 15 : 45 }; d.arms[1] = { ...zeroArm(), flex: 40, elbow: 40 }; }
    setPose(S.pos === 'supine' ? SUPINE : S.pos === 'side' ? rollQ(-90) : new THREE.Quaternion(), d);
    const site = lowest(S.bone, S.side ? -1 : undefined);
    moveTo(site, SITE_AT);
    const p = SITE_AT.clone();
    // the support under the lowest bone (soft tissue not drawn)
    const lo = lowestAll();
    if (S.pos === 'sit') { put(slab(0.55, 0.05, 0.5, 0x0f766e, 0.9), 0, lo - 0.035, wp(rig.pelvis).z + 0.08); put(slab(0.5, 0.5, 0.06, 0x0f766e, 0.6), 0, lo + 0.25, wp(rig.pelvis).z - 0.2); }
    else put(slab(1.0, 0.12, 2.3, 0x475569), wp(rig.pelvis).x, lo - 0.072, wp(rig.pelvis).z + (S.pos === 'side' ? 0 : -0.35));
    dots[0].set(p, `${S.label}: takes the weight`, true);
    // the magnified block of tissue beside the site, skin at the top
    const blk = new THREE.Group();
    const K = 1.7; // the block is drawn larger so the layers can be read
    const W = 0.11 * K, D = 0.07 * K, gap = 0.045 * K;
    const dc = ST.depth * K;
    let y = 0;
    const colOf = (i: number) => (stk === '1' && i === 0 ? 0xdc2626 : stk === 'dtpi' && i <= 1 ? 0x6b1d3f : stk === 'dtpi' && i === 3 ? 0x3b0a22 : LAYERS[i].color);
    const ys: number[] = [];
    LAYERS.forEach((L, i) => {
      const t0 = y, t1 = y + L.t * K;
      ys.push(-(t0 + t1) / 2);
      const m = (h: number, w: number, yc: number, x: number) => { const s2 = slab(w, h, D, colOf(i)); s2.position.set(x, yc, 0); blk.add(s2); };
      const side = (h: number, yc: number) => { const w = (W - gap) / 2; m(h, w, yc, -(gap + w) / 2); m(h, w, yc, (gap + w) / 2); };
      if (dc <= t0) m(t1 - t0, W, -(t0 + t1) / 2, 0);
      else if (dc >= t1) side(t1 - t0, -(t0 + t1) / 2);
      else { side(dc - t0, -(t0 + dc) / 2); m(t1 - dc, W, -(dc + t1) / 2, 0); }
      y = t1;
    });
    // the wound base and what fills it
    if (dc > 0) {
      const baseCol = stk === '2' ? 0xf87171 : stk === '3' ? 0xfacc15 : stk === '4' ? 0xe9dfc9 : 0x3f2a1d;
      const b = slab(gap, 0.004, D * 0.98, baseCol); b.position.set(0, -dc + 0.002, 0); blk.add(b);
      if (stk === 'unst') { const e = slab(gap, 0.012 * K, D * 0.98, 0x1c1917); e.position.set(0, -0.006 * K, 0); blk.add(e); const sl = slab(gap, dc - 0.012 * K, D * 0.97, 0xd9c27a, 0.85); sl.position.set(0, -0.012 * K - (dc - 0.012 * K) / 2, 0); blk.add(sl); }
    }
    const BLK_AT = SITE_AT.clone().add(V(0.4, 0.34, 0.05));
    blk.position.copy(BLK_AT);
    fixed.add(blk);
    meas[0].set(p, BLK_AT.clone().add(V(-W / 2, -0.05, 0)), '', show);
    LAYERS.forEach((L, i) => names[i].set(BLK_AT.clone().add(V(-W / 2 - 0.004, ys[i], D / 2)), L.name, true));
    if (dc > 0 && show) tags[1].set(BLK_AT.clone().add(V(W / 2 + 0.01, -dc, D / 2)), `${ST.label}: the wound reaches the ${ST.depth >= 0.07 ? 'bone and muscle' : ST.depth > 0.02 ? 'fat' : 'dermis'}${stk === 'unst' ? ' (hidden under slough and eschar)' : ''}`, true);
    else if (show) tags[1].set(BLK_AT.clone().add(V(W / 2 + 0.01, stk === 'dtpi' ? -0.06 * K : 0, D / 2)), stk === 'dtpi' ? 'Deep tissue injury: dark muscle at the bone (damage from the deep), skin intact' : 'Stage 1: skin intact, redness that does not blanch', true);
    tags[0].set(BLK_AT.clone().add(V(0, 0.04, 0)), 'Tissue over the site (drawn, magnified, not to scale)', true);
    names[6].set(SITE_AT.clone().add(V(0.4, 0.5, 0.05)), S.posLabel, true);
    r.push({ label: 'Site and position', value: `${S.label}, ${S.posLabel.toLowerCase()}: found as the lowest part of the bone in this pose.` });
    r.push({ label: ST.label, value: show ? ST.text : 'Reveal to see', tone: stk === '1' ? 'warn' : 'bad' });
    r.push({ label: 'Staging rules', value: 'Stage by the deepest tissue seen. Do not reverse-stage a healing wound (a stage 4 does not become a stage 2). The depth a stage reaches depends on the site: over the sacrum or heel there is little fat, so a stage 3 can be shallow.' });
    r.push({ label: 'Prevention', value: S.pos === 'supine' && sk === 'heel' ? 'Float the heels: a pillow under the calves so the heels are off the bed.' : S.pos === 'sit' ? 'Pressure relief while sitting (leaning forward or side to side), a pressure-redistributing cushion, limited sitting time for people at risk.' : 'Reposition the person (a 30° tilt takes the load off the sacrum and trochanters), use a pressure-redistributing mattress, keep the head of the bed at 30° or less unless a condition needs more; see the positioning view.' });
    r.push({ label: 'Teaching values', value: 'The block is a drawing: the layer thicknesses, the wound width and the colours are teaching values. The pressure site is found on the real bones; skin and soft tissue over it are not drawn on the body.' });
  }

  // =================================================================== burns ===================================================================
  const BURN_DEG = { neck: 12, shoulder: 90, hadd: 15, hipAbd: 12 };
  function burnPose(anti: boolean, area: string): Dofs {
    const d = newDofs();
    d.headLevel = false;
    const all = area === 'all';
    const a = (k: string) => anti && (all || area === k);
    // the neck: a pillow flexes it (comfort); anti-contracture: slight extension without a pillow
    spread(d.curve, 'C7', 'C1', a('neck') ? -BURN_DEG.neck : 25);
    for (const i of [0, 1]) {
      const arm = { ...zeroArm(), flex: 8, abd: 4, elbow: 95, rot: -75 }; // arms drawn in, forearms across the body
      if (a('axilla')) { arm.abd = BURN_DEG.shoulder; arm.flex = 0; arm.hadd = BURN_DEG.hadd; arm.rot = 10; }
      if (a('elbow')) { arm.elbow = 0; if (!a('axilla')) { arm.flex = 0; arm.abd = 25; arm.rot = 0; } }
      d.arms[i] = arm;
      const leg = { ...zeroLeg(), flex: 35, abd: 18, rot: 30, knee: 50, dorsi: -30 };
      if (a('hip')) { leg.flex = 0; leg.abd = BURN_DEG.hipAbd; leg.rot = 0; }
      if (a('knee')) { leg.knee = 0; if (!a('hip')) leg.flex = 5; }
      if (a('ankle')) leg.dorsi = 0;
      d.legs[i] = leg;
    }
    d.keepLegsVertical = false;
    return d;
  }
  function burnView(r: Readout[], show: boolean) {
    const ak = BURN_AREAS[str('area', 'all')] ? str('area', 'all') : 'all';
    const A = BURN_AREAS[ak];
    const anti = str('position', 'anti') === 'anti';
    setPose(SUPINE, burnPose(anti, ak));
    const mid = wp(rig.pelvis).add(wp(rig.level.T6)).multiplyScalar(0.5);
    moveTo(mid, V(0, 0.8, 0));
    const lo = lowestAll();
    put(slab(1.75, 0.12, 2.3, 0x475569), 0, lo - 0.072, wp(rig.pelvis).z - 0.3); // wide enough for the arms (arm boards)
    // the burned area: the bones under it in orange (both sides for the neck, the right side otherwise)
    const hot = (k: string) => { const B2 = BURN_AREAS[k]; for (const m of bones) if (B2.bones.test(m.name) && (!B2.right || (restSide.get(m) ?? 0) < 0)) m.material = hotMat; };
    if (ak === 'all') for (const k of Object.keys(BURN_AREAS)) { if (k !== 'all') hot(k); } else hot(ak);
    // the joint words at each joint (right side)
    const RA = rig.arms[0].side === -1 ? rig.arms[0] : rig.arms[1];
    const RL = rig.legs[0].side === -1 ? rig.legs[0] : rig.legs[1];
    const marks: [string, THREE.Vector3, string, string][] = [
      ['neck', wp(rig.level.C4), anti && (ak === 'all' || ak === 'neck') ? `Neck: about ${BURN_DEG.neck}° extension, no pillow` : 'Neck: bent forward on a pillow', 'neck'],
      ['axilla', wp(RA.arm), anti && (ak === 'all' || ak === 'axilla') ? `Shoulder: abducted ${BURN_DEG.shoulder}°, slightly forward` : 'Shoulder: arm held against the side', 'axilla'],
      ['elbow', wp(RA.fore), anti && (ak === 'all' || ak === 'elbow') ? 'Elbow: straight' : 'Elbow: bent about 90°', 'elbow'],
      ['hip', wp(RL.thigh), anti && (ak === 'all' || ak === 'hip') ? `Hip: straight, abducted about ${BURN_DEG.hipAbd}°` : 'Hip: bent, turned out (frog)', 'hip'],
      ['knee', wp(RL.shank), anti && (ak === 'all' || ak === 'knee') ? 'Knee: straight' : 'Knee: bent on a pillow', 'knee'],
      ['ankle', wp(RL.foot), anti && (ak === 'all' || ak === 'ankle') ? 'Ankle: 90° (foot board)' : 'Ankle: pointing down', 'ankle'],
    ];
    marks.forEach(([k, p, t], i) => names[i].set(p, t, ak === 'all' || ak === k));
    names[7].set(wp(rig.skull).add(V(0, 0.18, 0)), anti ? 'Anti-contracture position' : 'Position of comfort (the position of contracture)', true);
    r.push({ label: 'Area burned', value: A.label });
    r.push({ label: 'What it tends to contract into', value: A.tend });
    r.push({ label: 'Anti-contracture position', value: show ? A.anti : 'Reveal to see' });
    r.push({ label: 'Why', value: 'A burn heals and scars with the skin shortened; the position a person finds most comfortable (flexed and drawn in) is the position the scar will contract into, so the burned area is kept on stretch with positioning and splints, and moved every day.' });
    r.push({ label: 'Hand', value: 'Not posed on this model: the hand is splinted with the wrist about 20–30° extended, the knuckles (MCP) bent 70–90°, the finger joints straight and the thumb out (the "safe" or intrinsic-plus position).' });
    r.push({ label: 'Take care', value: 'Watch the heels and the back of the head for pressure, avoid overstretching the brachial plexus with the arm abducted (no more than about 90° here), and change positions over the day; positions are adjusted to the person and the burn.' });
    r.push({ label: 'Teaching values', value: `The angles drawn (neck ${BURN_DEG.neck}°, shoulder ${BURN_DEG.shoulder}°, hip abduction ${BURN_DEG.hipAbd}°, the comfort posture) follow the usual teaching; sources differ (for example shoulder abduction 90° or 100–120°). The bones under the burned area are orange; the skin and splints are not drawn.` });
  }

  // =================================================================== referred pain ===================================================================
  const skinG = new THREE.Group(); add(skinG);
  const organG = new THREE.Group(); add(organG);
  type Skin = { mesh: THREE.Mesh; part: 'trunk' | 'armR' | 'armL' | 'head'; base: Float32Array; cx: Map<number, number> };
  const skins: Skin[] = [];
  const SKIN_RGB = new THREE.Color(0xd9b49a), HOT = new THREE.Color(0xdc2626);
  const addSkin = (m: THREE.Mesh, part: Skin['part']) => {
    const g = m.geometry;
    const a = g.getAttribute('position') as THREE.BufferAttribute;
    const cols = new Float32Array(a.count * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    m.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    m.renderOrder = 3;
    // the centre x of each 1 cm slice (for the arms: medial and lateral halves)
    const acc = new Map<number, [number, number]>();
    for (let i = 0; i < a.count; i++) { const k = Math.round(a.getY(i) * 100); const e = acc.get(k) ?? [0, 0]; e[0] += a.getX(i); e[1]++; acc.set(k, e); }
    const cx = new Map<number, number>(); for (const [k, [s, n]] of acc) cx.set(k, s / n);
    skins.push({ mesh: m, part, base: new Float32Array(a.array as ArrayLike<number>), cx });
    skinG.add(m);
  };
  for (const m of [...thSkin, ...abSkin, ...pvSkin, ...spSkin]) addSkin(m, 'trunk');
  for (const m of hnSkin) addSkin(m, 'head');
  for (const m of ulSkin) {
    addSkin(m, 'armR');
    const g = m.geometry.clone(); g.scale(-1, 1, 1); g.deleteAttribute('color'); g.computeVertexNormals(); // the atlas has the right arm only
    addSkin(new THREE.Mesh(g), 'armL');
  }
  skinG.visible = false;
  const organs: THREE.Mesh[] = [];
  const pick = (list: THREE.Mesh[], file: string) => { for (const m of list) for (const [k, O] of Object.entries(ORGANS)) if (O.file === file && O.mesh.test(m.name)) { m.userData.organ = k; m.material = new THREE.MeshStandardMaterial({ color: O.color, roughness: 0.6, transparent: true, opacity: 0.9, depthTest: false }); m.renderOrder = 6; /* drawn over the ribs and the painted skin */ organs.push(m); organG.add(m); } };
  pick(thOrgan, 'th-organ'); pick(thMuscle, 'th-muscle'); pick(abOrgan, 'ab-organ');
  organG.visible = false;
  // landmarks on the bones at rest (atlas frame)
  const LM = (() => {
    if (!refer) return null;
    const avgY = (ps: THREE.Vector3[], d: number) => (ps.length ? ps.reduce((s, p) => s + p.y, 0) / ps.length : d);
    const xiph = boneVerts(/^Xiphoid process/, 1);
    const yXiph = xiph.length ? Math.min(...xiph.map((p) => p.y)) : 1.15;
    const yT12 = avgY(boneVerts(/^Vertebra T12$/, 3), wp(rig.level.T12).y);
    const yL3 = avgY(boneVerts(/^Vertebra L3$/, 3), wp(rig.level.L3).y);
    const hipR = boneVerts(/^Hip bone/, 2, -1);
    const hc = rig.legs[0].hipC ?? V(-0.08, 0.92, 0);
    const up = hipR.filter((p) => p.y > hc.y + 0.03);
    const asis = up.length ? up.reduce((a, b) => (b.z > a.z ? b : a)) : V(-0.11, 1.0, 0.07);
    const scapR = boneVerts(/^Scapula/, 2, -1), scapL = boneVerts(/^Scapula/, 2, 1);
    const top = (ps: THREE.Vector3[], s: number) => (ps.length ? ps.reduce((a, b) => (b.y > a.y ? b : a)) : V(s * 0.18, 1.42, 0));
    const angle = (ps: THREE.Vector3[]) => (ps.length ? Math.min(...ps.map((p) => p.y)) : 1.22);
    const navel = V(0, yL3, 0.1);
    const mcb = asis.clone().lerp(navel, 1 / 3);
    return { yXiph, yT12, yNav: yL3, asis, mcb, acrR: top(scapR, -1), acrL: top(scapL, 1), scapLowR: angle(scapR), yScapTop: top(scapR, -1).y - 0.05 };
  })();
  type Zone = { parts: Skin['part'][]; face?: 'front' | 'back'; x?: [number, number]; y: [number, number]; medial?: boolean; c?: THREE.Vector3; r?: number };
  function zonesFor(k: string, late: boolean): Zone[] {
    const L = LM!;
    const sh = (s: -1 | 1): Zone => ({ parts: ['trunk', s < 0 ? 'armR' : 'armL'], x: s < 0 ? [-0.24, -0.12] : [0.12, 0.24], y: [(s < 0 ? L.acrR.y : L.acrL.y) - 0.035, 1.6] });
    switch (k) {
      case 'heart': return [{ parts: ['trunk'], face: 'front', x: [-0.05, 0.12], y: [L.yXiph, L.yXiph + 0.2] }, { parts: ['armL'], medial: true, y: [0.78, 1.3] }, { parts: ['head'], face: 'front', x: [-0.07, 0.07], y: [1.44, 1.56] }, sh(1)];
      case 'diaphragm': return [sh(-1), sh(1)];
      case 'gallbladder': return [{ parts: ['trunk'], face: 'front', x: [-0.13, -0.02], y: [L.yXiph - 0.11, L.yXiph + 0.02] }, { parts: ['trunk'], face: 'back', x: [-0.17, -0.04], y: [L.scapLowR - 0.03, L.scapLowR + 0.09] }, sh(-1)];
      case 'kidney': return [{ parts: ['trunk'], face: 'back', x: [-0.13, -0.02], y: [L.yT12 - 0.11, L.yT12 + 0.02] }, { parts: ['trunk'], x: [-0.3, -0.12], y: [L.yT12 - 0.11, L.yT12 + 0.0] }, { parts: ['trunk'], face: 'front', x: [-0.12, -0.02], y: [L.asis.y - 0.13, L.asis.y - 0.04] }];
      case 'appendix': return late ? [{ parts: ['trunk'], face: 'front', c: L.mcb, r: 0.045, y: [0, 3] }] : [{ parts: ['trunk'], face: 'front', x: [-0.045, 0.045], y: [L.yNav - 0.04, L.yNav + 0.04] }];
      case 'pancreas': return [{ parts: ['trunk'], face: 'front', x: [-0.05, 0.08], y: [L.yXiph - 0.09, L.yXiph + 0.02] }, { parts: ['trunk'], face: 'back', x: [-0.08, 0.08], y: [L.yT12 - 0.05, L.yT12 + 0.05] }, sh(1)];
      default: return [{ parts: ['trunk'], face: 'front', x: [0.04, 0.15], y: [L.yXiph - 0.1, L.yXiph + 0.03] }, sh(1)]; // spleen
    }
  }
  let paintedKey = '';
  function paint(k: string, late: boolean) {
    const key = `${k}${late}`;
    if (paintedKey === key) return;
    paintedKey = key;
    const zs = zonesFor(k, late);
    const soft = (v: number, a: number, b: number, e = 0.012) => Math.min(clamp((v - a) / e + 1, 0, 1), clamp((b - v) / e + 1, 0, 1));
    for (const s of skins) {
      const colA = s.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const b = s.base;
      for (let i = 0; i < colA.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2];
        let w = 0;
        for (const Z of zs) {
          if (!Z.parts.includes(s.part)) continue;
          if (Z.face === 'front' && z < 0.0) continue;
          if (Z.face === 'back' && z > 0.0) continue;
          if (Z.medial) { const c = s.cx.get(Math.round(y * 100)); if (c === undefined || x > c) continue; }
          let v: number;
          if (Z.c) v = clamp(1 - (Math.hypot(x - Z.c.x, y - Z.c.y) - (Z.r ?? 0.04)) / 0.012, 0, 1);
          else v = (Z.x ? soft(x, Z.x[0], Z.x[1]) : 1) * soft(y, Z.y[0], Z.y[1]);
          w = Math.max(w, v);
        }
        const c = SKIN_RGB.clone().lerp(HOT, w);
        colA.setXYZ(i, c.r, c.g, c.b);
      }
      colA.needsUpdate = true;
    }
  }
  function referView(r: Readout[], show: boolean) {
    const k = ORGANS[str('organ', 'heart')] ? str('organ', 'heart') : 'heart';
    const back = str('view', 'front') === 'back';
    const late = num('time', 0) >= 50;
    applyDofs(rig, newDofs());
    rig.root.updateMatrixWorld(true);
    root.rotation.set(0, back ? Math.PI : 0, 0);
    for (const m of bones) m.material = boneMat;
    skinG.visible = organG.visible = true;
    for (const m of organs) m.visible = m.userData.organ === k;
    paint(k, late);
    const T = REFER_TEXT[k];
    const om = organs.filter((m) => m.visible);
    if (om.length) { const c = new THREE.Box3(); for (const m of om) c.expandByObject(m); names[0].set(c.getCenter(V()), `${ORGANS[k].label} (real atlas organ)`, true); }
    if (k === 'appendix' && LM) { dots[0].set(late ? LM.mcb.clone().add(V(0, 0, 0.02)) : V(0, LM.yNav, 0.13), late ? 'McBurney\'s point (one third from the ASIS to the navel)' : 'Around the navel (early)', !back); }
    tags[1].set(V(back ? -0.3 : 0.3, 1.55, 0), show ? 'Red: where the pain is felt (painted, approximate)' : '', show);
    r.push({ label: 'Organ', value: ORGANS[k].label });
    r.push({ label: 'Where the pain is felt', value: show ? T.area : 'Reveal to see' });
    r.push({ label: 'Why there', value: T.why });
    r.push({ label: 'Red flags: refer', value: T.flags, tone: 'bad' });
    r.push({ label: 'Screening clues', value: 'Pain not changed by movement, posture or palpation of the painful area, constant or night pain, pain with fever, sweating, weight loss or a change in bowel, bladder or eating, and pain that does not respond to treatment point to a visceral source.' });
    r.push({ label: 'Teaching values', value: 'The painted areas are placed from landmarks found on the bones (xiphoid, ASIS, lowest rib level, shoulder blades) and are approximate; people differ, and pain may be felt in only part of an area. The left arm is a mirror copy of the atlas right arm skin.' });
  }

  // =================================================================== exercise ===================================================================
  const plateG = new THREE.Group(); add(plateG);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.2, 14), mat(0x9ca3af, 1));
  bar.rotation.z = Math.PI / 2;
  plateG.add(bar);
  plateG.visible = false;
  let plateKey = '';
  /** put plates for `kg` in total (bar included) on the bar */
  function setPlates(kg: number) {
    const k = String(Math.round(kg * 4) / 4);
    if (k === plateKey) return;
    plateKey = k;
    for (const c of [...plateG.children]) if (c !== bar) { plateG.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    let side = Math.max(0, (kg - BAR_KG) / 2);
    let x = 0.4;
    for (const P of PLATE) {
      while (side >= P.kg - 1e-6) {
        for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(P.r, P.r, P.w, 28), mat(P.color, 1)); m.rotation.z = Math.PI / 2; m.position.set(s * (x + P.w / 2), 0, 0); plateG.add(m); }
        x += P.w + 0.002;
        side -= P.kg;
      }
    }
  }
  function standOnFloor() {
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const L2 of rig.legs) for (const o of [L2.heel, L2.ball, L2.tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y -= low - 0.0;
    rig.root.updateMatrixWorld(true);
  }
  const floorMesh = () => { const f = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), new THREE.MeshBasicMaterial({ color: 0x17353b })); f.rotation.x = -Math.PI / 2; f.position.y = -0.002; fixed.add(f); };
  /** the curl: elbows bend 0 → 125°; one repetition every 2.5 s */
  function curl(elbow: number) {
    const d = newDofs();
    for (const i of [0, 1]) d.arms[i] = { ...zeroArm(), flex: 4, abd: 6, elbow };
    applyDofs(rig, d);
    standOnFloor();
    const h0 = wp(rig.arms[0].hand), h1 = wp(rig.arms[1].hand);
    plateG.visible = true;
    plateG.position.copy(h0.clone().lerp(h1, 0.5)).add(V(0, -0.02, 0.02));
  }
  const REP_S = 2.5;
  const elbowAt = (t: number, reps: number) => { const n = Math.floor(t / REP_S); if (n >= reps) return 0; return 125 * (0.5 - 0.5 * Math.cos(2 * Math.PI * fract(t / REP_S))); };

  function fittView(r: Readout[], show: boolean) {
    const f = Math.round(clamp(num('freq', 5), 1, 7));
    const ik = FITT_INT[str('intensity', 'moderate')] ? str('intensity', 'moderate') : 'moderate';
    const I = FITT_INT[ik];
    const tmin = clamp(num('time', 30), 5, 120);
    const sdays = Math.round(clamp(num('strength', 2), 0, 4));
    const phi = tAnim !== undefined ? fract(tAnim * (0.75 + I.speed / 10)) : 0.3;
    applyDofs(rig, gaitDofs('normal', phi, false));
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const L2 of rig.legs) for (const o of [L2.heel, L2.ball, L2.tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y -= low - 0.06;
    rig.root.updateMatrixWorld(true);
    put(slab(0.62, 0.05, 1.5, 0x1f2937), 0, 0.035, 0.05);
    floorMesh();
    // the week: seven columns beside the walker (height = minutes, colour = intensity); strength days have a small dumbbell
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const pickDays = [[3], [1, 4], [0, 2, 4], [0, 2, 4, 6], [0, 1, 3, 4, 6], [0, 1, 2, 3, 4, 6], [0, 1, 2, 3, 4, 5, 6]][f - 1];
    const sPick = [[], [1, 4], [0, 2, 4], [0, 2, 4, 5], [0, 1, 3, 5]][sdays];
    const H = (m: number) => m * 0.011;
    days.forEach((_, i) => {
      const on = pickDays.includes(i);
      const h = on ? H(tmin) : 0.01;
      const c = slab(0.07, h, 0.07, on ? I.color : 0x334155, on ? 1 : 0.6);
      put(c, 0.55 + i * 0.1, h / 2, -0.25);
      if (sPick.includes(i)) { put(slab(0.075, 0.016, 0.016, 0x0f172a), 0.55 + i * 0.1, h + 0.04, -0.25); for (const e of [-1, 1]) put(slab(0.02, 0.045, 0.045, 0x0f172a), 0.55 + i * 0.1 + e * 0.035, h + 0.04, -0.25); }
    });
    // the weekly target line for this intensity (150 min moderate; 75 min vigorous): drawn per day as the average needed
    const need = ik === 'vigorous' ? 75 : 150;
    put(slab(0.72, 0.004, 0.08, 0x0f766e, 0.8), 0.85, H(need / f), -0.25);
    names[0].set(V(0.55 + 3 * 0.1, H(tmin) + 0.08, -0.25), `The week: ${f} days × ${Math.round(tmin)} min of ${I.walk}`, true);
    names[1].set(V(1.2, H(need / f), -0.25), `Line: ${need} min a week spread over ${f} days`, true);
    const week = f * tmin;
    const modEq = ik === 'moderate' ? week : ik === 'vigorous' ? week * 2 : 0;
    const metmin = week * I.met;
    const ok = modEq >= 150;
    r.push({ label: 'FITT', value: `Frequency ${f} days a week; Intensity ${I.label.toLowerCase()} (${I.walk}); Time ${Math.round(tmin)} min; Type: walking.` });
    r.push({ label: 'Weekly dose', value: show ? `${Math.round(week)} min a week; about ${Math.round(metmin)} MET-minutes. ${ik === 'light' ? 'Light activity does not count toward the aerobic target, though it is better than sitting.' : `Counts as ${Math.round(modEq)} min of moderate activity (1 min vigorous = 2 min moderate).`}` : 'Reveal to see', bar: { share: clamp(modEq / 300, 0, 1), color: ok ? '#16a34a' : '#f59e0b' } });
    r.push({ label: 'Against the WHO guideline', value: show ? (ok ? (modEq > 300 ? 'Above 300 min of moderate (or 150 vigorous): extra health benefit.' : 'Meets the 150–300 min of moderate (or 75–150 min vigorous) a week.') : 'Below 150 min of moderate (or 75 min vigorous) a week: some is better than none; build up gradually.') : 'Reveal to see', tone: show ? (ok ? 'ok' : 'warn') : undefined });
    r.push({ label: 'Muscle strengthening', value: `${sdays} day${sdays === 1 ? '' : 's'} a week (dumbbells on the columns): ${sdays >= 2 ? 'meets' : 'below'} the advice of 2 or more days working all major muscle groups.` });
    r.push({ label: 'FITT-VP', value: 'Frequency, Intensity, Time and Type set the dose; Volume (the weekly total) and Progression (raising one part at a time, slowly) complete it.' });
    r.push({ label: 'Teaching values', value: 'The MET values of each walk (2.5, 4 and 7), the walking speeds and the drawn columns are teaching values; the bands for light, moderate and vigorous and the weekly targets are from the WHO 2020 guidelines.' });
  }
  function estimate1RM() {
    const w = clamp(num('test', 30), 10, 100), reps = Math.round(clamp(num('reps', 8), 1, 12));
    const f = str('formula', 'epley') === 'brzycki' ? 'brzycki' : 'epley';
    const rm = f === 'brzycki' ? brzycki(w, reps) : epley(w, reps);
    return { w, reps, f, rm, other: f === 'brzycki' ? epley(w, reps) : brzycki(w, reps) };
  }
  function rmView(r: Readout[], show: boolean) {
    const E = estimate1RM();
    const goal = RM_GOALS[str('goal', 'strength')] ? str('goal', 'strength') : 'strength';
    const guide = str('guide', '2009') === '2026' ? '2026' : '2009';
    const G = goalRange(goal, guide, E.rm, E.f);
    const pcShow = goal === 'hypertrophy' && guide === '2026' ? 65 : (G.lo + G.hi) / 2;
    const load = Math.max(BAR_KG, Math.round((E.rm * pcShow) / 100 / 1.25) * 1.25 * 1);
    const repsShow = goal === 'endurance' ? 16 : goal === 'power' ? 4 : goal === 'hypertrophy' ? 10 : 6;
    curl(tAnim !== undefined ? elbowAt(tAnim, repsShow) : 90);
    setPlates(load);
    floorMesh();
    names[0].set(plateG.position.clone().add(V(0.62, 0.05, 0)), `Bar: ${load} kg (${Math.round((load / E.rm) * 100)}% of the 1RM)`, true);
    if (tAnim !== undefined) tags[0].set(wp(rig.skull).add(V(0.25, 0.1, 0)), `Repetition ${Math.min(repsShow, Math.floor(tAnim / REP_S) + 1)} of ${repsShow}`, true);
    r.push({ label: 'Estimated 1RM', value: `${E.w} kg × ${E.reps} repetitions: ${E.rm.toFixed(1)} kg by ${E.f === 'epley' ? 'Epley, w × (1 + r/30)' : 'Brzycki, w × 36 / (37 − r)'} (${E.f === 'epley' ? 'Brzycki' : 'Epley'} gives ${E.other.toFixed(1)} kg). Use sets of 10 repetitions or fewer: the estimate drifts above that.` });
    r.push({ label: `Goal: ${RM_GOALS[goal].label} (ACSM ${guide})`, value: show ? `${Math.round(G.lo)}–${Math.round(G.hi)}% of the 1RM (${(E.rm * G.lo / 100).toFixed(1)}–${(E.rm * G.hi / 100).toFixed(1)} kg); repetitions ${G.reps}; ${G.sets}. ${G.note}` : 'Reveal to see', bar: { share: clamp(pcShow / 100, 0, 1), color: '#7c3aed' } });
    r.push({ label: 'The two guidelines', value: 'ACSM 2009: novices 8–12 RM, trained people toward 1–6 RM for strength; 6–12 RM emphasis for size; 40–60% for more than 15 repetitions for endurance. ACSM 2026 (overview of 137 reviews): any resistance training helps most; about 80% of 1RM for 2–3 sets for strength; for size the weekly volume (about 10 sets per muscle group) matters more than the load. Both are offered here.' });
    r.push({ label: 'Teaching values', value: `The bar (${BAR_KG} kg) and plates are drawings; the load shown is the middle of the range rounded to 1.25 kg; the repetitions played are an example for the goal; one repetition takes ${REP_S} s here.` });
  }
  function progView(r: Readout[], show: boolean) {
    const start = clamp(num('start', 20), BAR_KG, 80);
    const inc = clamp(num('inc', 5), 2, 10);
    const every = Math.round(clamp(num('every', 2), 1, 4));
    const wk = tAnim !== undefined ? Math.floor(tAnim / 1.2) % 13 : Math.round(clamp(num('week', 6), 0, 12));
    const at = (w: number) => { let L = start; for (let i = 1; i <= w; i++) if (i % every === 0) L = Math.round(L * (1 + inc / 100) / 1.25) * 1.25; return L; };
    const load = at(wk);
    curl(90);
    setPlates(load);
    floorMesh();
    names[0].set(plateG.position.clone().add(V(0.62, 0.05, 0)), `Week ${wk}: ${load} kg`, true);
    const curve: ReadoutCurve = { title: 'Load over the weeks', x: 'week', y: 'kg', xMin: 0, xMax: 12, yMin: 0, yMax: Math.ceil(at(12) / 10) * 10 + 10, series: [{ label: 'Load', color: '#7c3aed', points: Array.from({ length: 13 }, (_, i) => [i, at(i)] as [number, number]) }], at: [wk, load] };
    r.push({ label: 'Load this week', value: `${load} kg (start ${start} kg): ${(((load - start) / start) * 100).toFixed(0)}% more`, curve });
    r.push({ label: 'The rule (ACSM 2009)', value: show ? `When the person can do the current load for 1 or 2 repetitions more than the target number, raise it by 2–10% (here ${inc}%).` : 'Reveal to see' });
    r.push({ label: 'Why progress', value: 'Muscles adapt to the load they meet: a fixed load stops being an overload, so gains level off unless the load (or the sets, or the repetitions) rises over time. Raise one thing at a time, and less for small muscles and beginners.' });
    r.push({ label: 'Teaching values', value: `How often the target is passed (every ${every} week${every === 1 ? '' : 's'} here, the same all the way) is a teaching value: real gains slow down over the months. The bar and plates are drawings; loads are rounded to 1.25 kg.` });
  }

  // =================================================================== update ===================================================================
  function update() {
    hideAll();
    skinG.visible = organG.visible = false;
    plateG.visible = false;
    applyDofs(rig, newDofs());
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'pi') piView(r, show);
    else if (mode === 'burn') burnView(r, show);
    else if (mode === 'refer') referView(r, show);
    else if (mode === 'fitt') fittView(r, show);
    else if (mode === 'rm') rmView(r, show);
    else progView(r, show);
    out = r;
  }
  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v, mode }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
