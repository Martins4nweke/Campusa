// Neuroanatomy and lesion localisation (stage 74). Real Z-Anatomy brain meshes (atlas v4 brain: gyri, cerebellum, basal ganglia,
// brainstem, arteries, cranial nerves and their nuclei) in the same world frame as the rig (front +z, up +y, the person's right is -x),
// plus labelled drawings where the atlas has nothing (the spinal cord tracts, the substantia nigra and the subthalamic nucleus).
//   mode 'map'    the body map on the precentral (motor) and postcentral (sensory) gyri: foot to tongue along the gyrus.
//   mode 'areas'  lobes and named areas (premotor, supplementary motor, Broca, Wernicke, visual, auditory, parietal association).
//   mode 'stroke' the territory of the anterior, middle and posterior cerebral arteries painted on the cortex, the real arteries,
//                 and the lacunar sites in the internal capsule and thalamus.
//   mode 'tracts' the corticospinal, dorsal column and spinothalamic tracts drawn from the cortex to the limb with their crossings
//                 (a drawing) and a lesion that can be placed in the brain or in one half of the cord.
//   mode 'cord'   incomplete cord syndromes as a cross-section of the cord (a drawing) with the result on three figures.
//   mode 'cn'     the twelve cranial nerves (right side meshes) and, when asked, their brainstem nuclei.
//   mode 'cb'     the cerebellum by region (vermis, hemisphere, flocculonodular lobe) and the signs of a lesion in each.
//   mode 'bg'     the basal ganglia with Parkinson disease, Huntington disease and hemiballismus.
// This is a teaching view, not a diagnostic tool. Drawn parts and teaching values are said on screen.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const SCOPE = 'A teaching view, not a diagnostic tool: real findings depend on the person, the size of the lesion and the examination';

// ---- the atlas brain ------------------------------------------------------------------------------------------------------------
export type BrainSys = 'muscle' | 'bone' | 'ligament' | 'artery' | 'nerve' | 'fascia';
interface BrainPart { name: string; key: string; sys: BrainSys; side: 'l' | 'r' | ''; group: string; mesh: THREE.Mesh }
const BRAIN_SYS: BrainSys[] = ['muscle', 'bone', 'ligament', 'artery', 'nerve', 'fascia'];
let brainP: Promise<BrainPart[]> | null = null;
function loadBrain(base: string): Promise<BrainPart[]> {
  if (brainP) return brainP;
  brainP = (async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const index = (await fetch(`${base}/index.json`).then((r) => r.json())) as { structures: { name: string; group?: string }[] };
    const groups = new Map(index.structures.map((s) => [s.name, s.group ?? '']));
    const parts: BrainPart[] = [];
    for (const sys of BRAIN_SYS) {
      const g = await loader.loadAsync(`${base}/${sys}.glb`);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const raw = (o.parent?.name || o.name).replace(/_/g, ' ');
        const name = raw.replace(/001$/, '').trim();
        const geo = bakeWorld(o.geometry, o.matrixWorld);
        const mesh = new THREE.Mesh(geo);
        const side = /\(left\)$/.test(name) ? 'l' : /\(right\)$/.test(name) ? 'r' : '';
        parts.push({ name, key: name.replace(/ \((left|right)\)$/, ''), sys, side, group: groups.get(name) ?? groups.get(raw) ?? '', mesh });
      });
    }
    return parts;
  })();
  return brainP;
}

function box(m: THREE.Mesh): THREE.Box3 {
  m.geometry.computeBoundingBox();
  return m.geometry.boundingBox!;
}
function centre(m: THREE.Mesh) { return box(m).getCenter(new THREE.Vector3()); }
/** The point of a mesh nearest a given point (used to label a long nerve where it meets the brainstem). */
function nearest(m: THREE.Mesh, to: THREE.Vector3): THREE.Vector3 {
  const pa = m.geometry.getAttribute('position');
  const v = new THREE.Vector3(); let best = Infinity; const out = new THREE.Vector3();
  for (let i = 0; i < pa.count; i += 2) { v.fromBufferAttribute(pa, i); const d = v.distanceToSquared(to); if (d < best) { best = d; out.copy(v); } }
  return out;
}
const STEM = new THREE.Vector3(-0.01, 1.57, -0.012);

/** The long axis of a gyrus, oriented from its top to its bottom, and each vertex's position along it (0 to 1, 2nd to 98th percentile). */
function axisParams(m: THREE.Mesh): Float32Array {
  const pa = m.geometry.getAttribute('position');
  const n = pa.count;
  const c = new THREE.Vector3();
  for (let i = 0; i < n; i++) c.add(new THREE.Vector3().fromBufferAttribute(pa, i));
  c.divideScalar(n);
  const cov = [0, 0, 0, 0, 0, 0];
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pa, i).sub(c);
    cov[0] += p.x * p.x; cov[1] += p.x * p.y; cov[2] += p.x * p.z; cov[3] += p.y * p.y; cov[4] += p.y * p.z; cov[5] += p.z * p.z;
  }
  let a = new THREE.Vector3(0.3, 1, 0.1).normalize();
  for (let k = 0; k < 24; k++) {
    a = new THREE.Vector3(cov[0] * a.x + cov[1] * a.y + cov[2] * a.z, cov[1] * a.x + cov[3] * a.y + cov[4] * a.z, cov[2] * a.x + cov[4] * a.y + cov[5] * a.z).normalize();
  }
  if (a.y > 0) a.negate(); // so that t grows downward
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = p.fromBufferAttribute(pa, i).sub(c).dot(a);
  const sorted = Float32Array.from(raw).sort();
  const lo = sorted[Math.floor(n * 0.02)];
  const hi = sorted[Math.floor(n * 0.98)];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = clamp((raw[i] - lo) / (hi - lo || 1), 0, 1);
  return out;
}

// ---- values ----------------------------------------------------------------------------------------------------------------------
// the body map along the gyrus, from the top and middle (foot) to the side and bottom (tongue); the order is standard (an open
// neuroscience text), the widths are a teaching drawing (hand and face are drawn large)
const MAP = [
  { id: 'foot', label: 'Foot and leg', a: 0, b: 0.2, color: '#ef4444' },
  { id: 'trunk', label: 'Trunk and hip', a: 0.2, b: 0.3, color: '#f97316' },
  { id: 'arm', label: 'Shoulder and arm', a: 0.3, b: 0.44, color: '#eab308' },
  { id: 'hand', label: 'Hand and fingers', a: 0.44, b: 0.62, color: '#22c55e' },
  { id: 'face', label: 'Face and lips', a: 0.62, b: 0.84, color: '#3b82f6' },
  { id: 'tongue', label: 'Tongue and swallowing', a: 0.84, b: 1.0, color: '#a855f7' },
] as const;

const CORTEX = '#d3b0ab';
const DIM = '#9a8480';
const LOBE_COLOR: Record<string, string> = { 'Frontal lobe': '#60a5fa', 'Parietal lobe': '#4ade80', 'Temporal lobe': '#fbbf24', 'Occipital lobe': '#f87171', 'Limbic lobe': '#c084fc' };

// territories of the three cerebral arteries (a standard map): the medial and upper strip of the frontal and parietal lobes is the
// anterior cerebral artery; the lateral surface is the middle cerebral artery; the occipital lobe and the underside of the temporal lobe the posterior
const ACA_X = 0.022;
const PCA_GYRI = /(Cuneus|Lingual gyrus|occipital|Occipital pole|Lateral occipitotemporal|Medial occipitotemporal|Inferior temporal gyrus|Precuneus)/i;
const ACA_ART = /(Anterior cerebral|Callosomarginal|Pericallosal|Orbitofrontal branches|Anterior communicating|Frontal branches of callosomarginal)/;
const MCA_ART = /(Middle cerebral|Insular branches|Temporal branches of middle|Parietal branches of middle|Prefrontal|Lateral frontobasal|Postcentral arterial|Artery of central|Artery of precentral|Branch to angular|Posterior parietal|Posterior temporal|Anterior temporal|striate)/;
const PCA_ART = /(Posterior cerebral|Medial occipital|Lateral occipital artery|Parieto-occipital|Temporo-occipital|Posterior communicating)/;

const STROKE = {
  aca: { label: 'Anterior cerebral artery', color: '#38bdf8', motor: 'The opposite leg is weaker than the arm and face; sensation is lost in the same pattern', other: 'Loss of drive (abulia), loss of bladder control, trouble starting to walk (gait apraxia), grasp reflex', source: 'A review of stroke syndromes' },
  mca: { label: 'Middle cerebral artery', color: '#f59e0b', motor: 'The opposite face and arm are weaker than the leg; the same pattern of lost sensation', other: 'In the language hemisphere (usually the left): aphasia, global when the whole trunk is blocked; in the other hemisphere: neglect of the opposite side and trouble with drawing and dressing; a gaze preference toward the lesion', source: 'A review of stroke syndromes and a university neurology page' },
  pca: { label: 'Posterior cerebral artery', color: '#a78bfa', motor: 'Weakness is not the main sign', other: 'The opposite half of the visual field is lost in both eyes (homonymous hemianopia), the centre often spared (macular sparing); on the left, reading can be lost while writing stays (alexia without agraphia); thalamic involvement can give a burning pain', source: 'A review of stroke syndromes' },
  motor: { label: 'Small deep stroke: posterior limb of the internal capsule (pure motor)', color: '#ef4444', motor: 'Face, arm and leg are weak to the same degree on the opposite side, with no loss of feeling and no cortical signs', other: 'The fibres from the whole cortex pass through a space of a few millimetres here, so a small lesion gives a large weakness', source: 'A review of stroke syndromes' },
  sensory: { label: 'Small deep stroke: thalamus (pure sensory)', color: '#14b8a6', motor: 'No weakness', other: 'Loss of feeling in the opposite face, arm, trunk and leg', source: 'A review of stroke syndromes' },
} as const;

// cranial nerves: type, exit level, function, bedside test and sign of a lesion (a physiotherapy educational page; the nuclei are real meshes)
const CN = [
  { id: 'I', name: 'Olfactory nerve (I)', mesh: /^Olfactory nerve/, nuc: [], type: 'Sensory', exit: 'Into the forebrain through the cribriform plate (not from the brainstem)', fn: 'Smell', test: 'Close one nostril and name a smell (coffee, vanilla); each side', sign: 'Loss of smell on that side' },
  { id: 'II', name: 'Optic nerve (II)', mesh: /^(Optic nerve|Optic chiasm|Optic tract)/, nuc: [], type: 'Sensory', exit: 'From the retina to the optic chiasm and tract (the page does not give a brainstem exit)', fn: 'Vision: fields, acuity and the pupil light reflex', test: 'Reading card or chart, fields by confrontation, pupil light reflex', sign: 'Field loss, poorer acuity, a pupil that responds poorly to light shone in that eye' },
  { id: 'III', name: 'Oculomotor nerve (III)', mesh: /^Oculomotor nerve/, nuc: [/^Nucleus of oculomotor/, /^Accessory nucleus of oculomotor/], type: 'Motor (both: includes the pupil fibres)', exit: 'Midbrain', fn: 'Most eye movements, lifts the eyelid, narrows the pupil and focuses', test: 'Follow a finger in an H; look for a drooping lid; the pupil reflex', sign: 'Double vision, a drooping lid, a large pupil, weak convergence' },
  { id: 'IV', name: 'Trochlear nerve (IV)', mesh: /^Trochlear nerve/, nuc: [/^Nucleus of trochlear/], type: 'Motor', exit: 'Midbrain', fn: 'Superior oblique: turns the eye down and in', test: 'Look down and in during the H test', sign: 'Vertical double vision (worse going down stairs); head tilted away from the lesion' },
  { id: 'V', name: 'Trigeminal nerve (V)', mesh: /(Trigeminal|Ophthalmic nerve|Maxillary nerve|mandibular nerve|trigeminal)/, nuc: [], type: 'Both', exit: 'Pons', fn: 'Feeling in the face, the corneal reflex (sensory limb) and the chewing muscles', test: 'Touch each of the three divisions; clench the jaw; open the jaw against resistance', sign: 'Numb face, weak bite, jaw deviating toward the weak side' },
  { id: 'VI', name: 'Abducens nerve (VI)', mesh: /^Abducens nerve/, nuc: [/^Nucleus of abducens/], type: 'Motor', exit: 'Pons (it runs a long way over the ridge of the petrous bone)', fn: 'Lateral rectus: turns the eye out', test: 'Look to the side during the H test', sign: 'The eye cannot turn out; side-by-side double vision' },
  { id: 'VII', name: 'Facial nerve (VII)', mesh: /^Facial nerve/, nuc: [/^Motor nucleus of facial/, /^Superior salivatory/], type: 'Both', exit: 'Pons', fn: 'Facial expression, taste on the front of the tongue, tears and saliva, the stapedius', test: 'Raise the eyebrows, shut the eyes tightly, smile, puff the cheeks', sign: 'An uneven face, a weak eye closure, sounds too loud' },
  { id: 'VIII', name: 'Vestibulocochlear nerve (VIII)', mesh: /^(Vestibulocochlear|Vestibular nerve)/, nuc: [/^Vestibular nuclei/, /cochlear nucleus/], type: 'Sensory', exit: 'Pons', fn: 'Hearing and balance', test: 'Finger rub or whispered voice; Weber and Rinne tests; look for nystagmus', sign: 'Hearing loss, vertigo, unsteady walking' },
  { id: 'IX', name: 'Glossopharyngeal nerve (IX)', mesh: /^Glossopharyngeal/, nuc: [/^Inferior salivatory/, /^Nucleus ambiguus/], type: 'Both', exit: 'Medulla', fn: 'Taste on the back of the tongue, feeling in the throat, the gag reflex (sensory limb), swallowing', test: 'Ask about swallowing; the gag reflex if needed', sign: 'A weak gag, trouble swallowing' },
  { id: 'X', name: 'Vagus nerve (X)', mesh: /^Vagus nerve/, nuc: [/^Posterior nucleus of vagus/, /^Nucleus ambiguus/], type: 'Both', exit: 'Medulla', fn: 'The palate, throat and voice box; parasympathetic supply to the heart, lungs and gut', test: 'Listen to the voice; say "ah" and watch the palate and uvula; swallow', sign: 'A hoarse voice, trouble swallowing, the uvula pulled away from the lesion' },
  { id: 'XI', name: 'Accessory nerve (XI)', mesh: /^Accessory nerve/, nuc: [/^Nucleus of accessory/], type: 'Motor', exit: 'Medulla and upper cord', fn: 'Trapezius and sternocleidomastoid', test: 'Shrug the shoulders and turn the head against resistance', sign: 'A drooping shoulder, weak head turn' },
  { id: 'XII', name: 'Hypoglossal nerve (XII)', mesh: /^Hypoglossal/, nuc: [/^Nucleus of hypoglossal/], type: 'Motor', exit: 'Medulla', fn: 'The tongue muscles: speech and swallowing', test: 'Stick out the tongue and move it side to side; look for wasting or twitching', sign: 'The tongue pushes toward the side of the lesion; slurred speech; wasting' },
] as const;

// cerebellar regions (a neurology teaching site and an educational summary)
const CB = {
  vermis: { label: 'Vermis (midline)', mesh: /^(Central lobule|Culmen|Declive|Folium of vermis|Tuber of vermis|Pyramis of vermis|Uvula of vermis|Lingula of cerebellum)/, signs: 'Unsteady trunk and walking with the feet wide apart (truncal and gait ataxia)', side: 'The midline: both sides', test: 'Walk heel to toe (tandem walking); sit unsupported' },
  hemisphere: { label: 'Cerebellar hemisphere', mesh: /(lobule|Tonsil of cerebellum)/, signs: 'Clumsy limb movements on the same side: overshooting (dysmetria), poor rapid alternating movements, a tremor that grows as the target is neared (intention tremor), slurred speech, low tone', side: 'The SAME side as the lesion', test: 'Finger to nose, heel to shin, rapid alternating hand turning' },
  flocculonodular: { label: 'Flocculonodular lobe', mesh: /^(Flocculus|Nodule of vermis|Peduncle of flocculus)/, signs: 'Nystagmus, vertigo and loss of balance (eye movement disorders and poor posture)', side: 'Balance and eyes: the page does not state a side', test: 'Look for nystagmus; stand with the feet together' },
} as const;

type V3 = THREE.Vector3;

export async function buildBrain(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'map');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : Number.isFinite(Number(values[k])) && values[k] !== undefined ? Number(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);
  const names = Array.from({ length: 14 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  const hideNames = () => { for (const n of names) n.object.visible = false; };
  const mat = (c: string | number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0, transparent: o < 1, opacity: o, depthWrite: o >= 0.9, side: THREE.DoubleSide });

  // ---- the real brain, one mesh per atlas structure, each with its own material (and its own colours when painted) ---------------
  interface Shown { p: BrainPart; mesh: THREE.Mesh; m: THREE.MeshStandardMaterial; painted: boolean }
  const shown: Shown[] = [];
  function add(p: BrainPart, paint = false): Shown {
    const geo = paint ? p.mesh.geometry.clone() : p.mesh.geometry;
    if (paint) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
    const m = mat('#ffffff');
    m.vertexColors = paint;
    const mesh = new THREE.Mesh(geo, m);
    root.add(mesh);
    const s = { p, mesh, m, painted: paint };
    shown.push(s);
    return s;
  }
  function look(s: Shown, color: string, opacity = 1) {
    if (!s.painted) s.m.color.set(color);
    s.m.opacity = opacity; s.m.transparent = opacity < 1; s.m.depthWrite = opacity >= 0.9; s.mesh.visible = opacity > 0.01;
  }
  const sideOk = (p: BrainPart, hemi: string) => p.side === '' || hemi === 'both' || (hemi === 'right' && p.side === 'r') || (hemi === 'left' && p.side === 'l');
  const gyri = (): Shown[] => shown.filter((x) => x.p.sys === 'muscle');
  function paintAttr(s: Shown, fn: (p: V3, i: number) => THREE.Color | null) {
    const pa = s.mesh.geometry.getAttribute('position');
    const ca = s.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const base = new THREE.Color(CORTEX);
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      const c = fn(v, i) ?? base;
      ca.setXYZ(i, c.r, c.g, c.b);
    }
    ca.needsUpdate = true;
  }

  // ===== mode 'map' ==================================================================================================================
  let mapMeshes: { pre?: Shown; post?: Shown; tPre?: Float32Array; tPost?: Float32Array } = {};
  function mapView(r: Readout[]) {
    const sys = str('sys', 'motor');
    const part = str('part', 'hand');
    const hemi = str('hemi', 'left');
    const hemis = hemi === 'right' ? 'r' : 'l';
    const band = MAP.find((b) => b.id === part) ?? MAP[3];
    for (const s of shown) look(s, CORTEX, 0);
    for (const s of gyri()) { if (s.p.side === hemis) look(s, DIM, 0.55); }
    const g = sys === 'sensory' ? mapMeshes.post : mapMeshes.pre;
    const t = sys === 'sensory' ? mapMeshes.tPost : mapMeshes.tPre;
    const other = sys === 'sensory' ? mapMeshes.pre : mapMeshes.post;
    for (const s of [mapMeshes.pre, mapMeshes.post]) if (s) { look(s, '#ffffff', 1); s.mesh.visible = s.p.side === hemis; }
    if (other) paintAttr(other, () => new THREE.Color('#8a8f98'));
    // the other hemisphere's surface and the deep structures are left out so the gyrus is easy to see
    for (const s of shown) if (s.p.side !== '' && s.p.side !== hemis) s.mesh.visible = false;
    for (const s of shown) if (s.p.sys === 'muscle' && s.p.side === hemis && s !== g && s !== other) { s.mesh.visible = true; }
    const ctr = new THREE.Vector3(); let nC = 0;
    if (g && t) {
      paintAttr(g, (_p, i) => {
        const b = MAP.find((q) => t[i] >= q.a && t[i] < q.b + (q.b >= 1 ? 1 : 0)) ?? MAP[MAP.length - 1];
        const c = new THREE.Color(b.color);
        return b.id === part ? c : c.lerp(new THREE.Color('#9ca3af'), 0.62);
      });
      const pa = g.mesh.geometry.getAttribute('position');
      for (let i = 0; i < pa.count; i++) if (t[i] >= band.a && t[i] < band.b + (band.b >= 1 ? 1 : 0)) { ctr.add(new THREE.Vector3().fromBufferAttribute(pa, i)); nC++; }
      if (nC) ctr.divideScalar(nC);
    }
    hideNames();
    if (nC) names[0].set(ctr.clone().add(new THREE.Vector3(hemis === 'l' ? 0.03 : -0.03, 0.01, 0)), band.label, true);
    const bodySide = hemis === 'l' ? 'right' : 'left';
    const motor = sys === 'motor';
    r.push({ label: 'Area', value: `${motor ? 'Primary motor cortex (the precentral gyrus)' : 'Primary sensory cortex (the postcentral gyrus)'} of the ${hemi} hemisphere` });
    r.push({ label: 'Body part shown', value: band.label });
    r.push({ label: 'Controls / receives from', value: `The ${bodySide} side of the body: each hemisphere serves the opposite side` });
    r.push({ label: 'Share of the gyrus drawn for this part', value: `${((band.b - band.a) * 100).toFixed(0)}% (a teaching drawing: the hand and the face are drawn large, the order is standard)`, bar: { share: band.b - band.a, color: band.color } });
    r.push({ label: 'A lesion here', value: motor ? `Weakness of the ${bodySide} ${band.label.toLowerCase()}` : `Loss of feeling in the ${bodySide} ${band.label.toLowerCase()} (the sensory map lies just behind the motor map)` });
    r.push({ label: 'Order along the gyrus', value: 'From the top and the midline fissure (foot, leg) through the trunk, arm and hand to the side (face, tongue): a stroke high on the medial surface weakens the opposite leg, one low on the side weakens the opposite face (an open neuroscience text)' });
    r.push({ label: 'What is drawn', value: 'The real gyri; the boundaries of each part along the gyrus are drawn at equal steps of its length, not measured' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== mode 'areas' =================================================================================================================
  const AREAS: Record<string, { label: string; fn: string; lesion: string; src: string }> = {
    lobes: { label: 'The lobes', fn: 'Frontal: movement, planning, speech output and behaviour. Parietal: body feeling and space. Temporal: hearing, language understanding and memory. Occipital: vision. Limbic (cingulate): emotion and drive', lesion: 'Depends on the lobe: see the single areas', src: 'standard textbook division, used for the colours' },
    motor: { label: 'Primary motor cortex (precentral gyrus)', fn: 'Starts voluntary movement of the opposite side of the body (Brodmann area 4)', lesion: 'Weakness of the opposite side in the pattern of the body map', src: 'an open neuroscience text' },
    premotor: { label: 'Premotor cortex (the back of the superior and middle frontal gyri)', fn: 'Plans and guides movement; the dorsal part guides reaching, the ventral part shapes the hand for grasp (areas 6 and 8)', lesion: 'Clumsy planning of movement without simple weakness', src: 'an open neuroscience text' },
    sma: { label: 'Supplementary motor area (medial superior frontal gyrus)', fn: 'Voluntary movement, steadying the body and using both hands together', lesion: 'Trouble starting and coordinating two-handed movement', src: 'an open neuroscience text' },
    broca: { label: "Broca's area (inferior frontal gyrus, areas 44 and 45)", fn: 'Producing language: speech, signing and writing; usually on the left', lesion: 'Non-fluent aphasia: speech is effortful and sparse while understanding is largely kept', src: 'an open neuroscience text and a review of stroke syndromes' },
    wernicke: { label: "Wernicke's area (back of the superior temporal gyrus)", fn: 'Understanding language; usually on the left', lesion: 'Fluent aphasia: speech flows but makes little sense and understanding is poor', src: 'a review of stroke syndromes (Wernicke aphasia); the position is the standard one' },
    sensory: { label: 'Primary sensory cortex (postcentral gyrus)', fn: 'Receives touch, position and pain from the opposite side of the body', lesion: 'Loss of feeling of the opposite side in the pattern of the body map', src: 'an open neuroscience text' },
    parietal: { label: 'Parietal association cortex (superior parietal lobule, supramarginal and angular gyri)', fn: 'Joins body feeling with vision to know where the body and objects are in space', lesion: 'On the non-language side: neglect of the opposite side of space and trouble with drawing and dressing', src: 'a university neurology page and a review of stroke syndromes' },
    visual: { label: 'Visual cortex (occipital lobe: cuneus, lingual gyrus and pole)', fn: 'Receives sight from the opposite half of the visual field of both eyes', lesion: 'Loss of the opposite half of the field in both eyes (homonymous hemianopia), the centre often spared', src: 'a review of stroke syndromes (posterior cerebral artery)' },
    auditory: { label: 'Auditory cortex (transverse temporal gyri)', fn: 'The first cortical area for hearing', lesion: 'Each ear sends to both sides, so a one-sided lesion changes hearing little (standard teaching)', src: 'standard textbook teaching' },
  };
  function areaView(r: Readout[]) {
    const area = str('area', 'broca');
    const hemi = str('hemi', 'left');
    const hs = hemi;
    const info = AREAS[area] ?? AREAS.broca;
    hideNames();
    let lbl: V3 | undefined;
    const inArea = (s: Shown): boolean => {
      const k = s.p.key;
      switch (area) {
        case 'motor': return /^Precentral gyrus/.test(k);
        case 'sensory': return /^Postcentral gyrus/.test(k);
        case 'premotor': return /^(Superior frontal gyrus|Middle frontal gyrus)/.test(k);
        case 'sma': return /^Superior frontal gyrus/.test(k);
        case 'broca': return /(Opercular part of inferior frontal|Triangular part of inferior frontal)/.test(k);
        case 'wernicke': return /^Superior temporal gyrus/.test(k);
        case 'parietal': return /^(Superior parietal lobule|Supramarginal|Angular gyrus)/.test(k);
        case 'visual': return /^(Cuneus|Lingual gyrus|Occipital pole|Superior occipital|Lateral occipital gyrus)/.test(k);
        case 'auditory': return /^Transverse temporal/.test(k);
        default: return false;
      }
    };
    const lit = new THREE.Color('#facc15');
    for (const s of shown) {
      if (s.p.sys !== 'muscle') { look(s, DIM, 0); continue; }
      const vis = sideOk(s.p, hs);
      if (!vis) { look(s, CORTEX, 0); continue; }
      if (area === 'lobes') { const lc = new THREE.Color(LOBE_COLOR[s.p.group] ?? CORTEX); paintAttr(s, () => lc); look(s, '#ffffff', 1); continue; }
      const on = inArea(s);
      {
        const cz = centre(s.mesh).z;
        paintAttr(s, (p) => {
          if (!on) return new THREE.Color(DIM);
          if (area === 'premotor') return p.z <= cz + 0.004 ? lit : new THREE.Color(DIM);
          if (area === 'sma') return p.z <= cz + 0.004 && Math.abs(p.x) < ACA_X ? lit : new THREE.Color(DIM);
          if (area === 'wernicke') return p.z <= cz - 0.002 ? lit : new THREE.Color('#e5c07b');
          return lit;
        });
        look(s, '#ffffff', 1);
      }
      if (on && !lbl) lbl = centre(s.mesh);
    }
    if (lbl) names[0].set(lbl.clone().add(new THREE.Vector3(lbl.x < 0 ? -0.03 : 0.03, 0.01, 0)), info.label.split(' (')[0], true);
    if (area === 'lobes') {
      const seen = new Set<string>();
      let k = 0;
      for (const s of gyri()) if (sideOk(s.p, hs) && LOBE_COLOR[s.p.group] && !seen.has(s.p.group) && k < 6) { seen.add(s.p.group); names[k++].set(centre(s.mesh).add(new THREE.Vector3(s.p.side === 'r' ? -0.03 : 0.03, 0, 0)), s.p.group, true); }
    }
    const dominant = ['broca', 'wernicke'].includes(area);
    r.push({ label: 'Area', value: info.label });
    r.push({ label: 'What it does', value: info.fn });
    r.push({ label: 'A lesion here', value: info.lesion });
    if (dominant) r.push({ label: 'Which side', value: 'Language areas are usually on the left (the "dominant" hemisphere); the same place on the right matters much less for language, but the right side has its own roles (space, attention)' });
    if (!['lobes', 'auditory'].includes(area)) r.push({ label: 'Which side of the body or field', value: area === 'visual' ? 'The opposite half of the visual field' : ['motor', 'sensory', 'premotor', 'sma'].includes(area) ? 'The opposite side of the body' : 'See the lesion line' });
    r.push({ label: 'Source', value: info.src });
    r.push({ label: 'What is drawn', value: 'The real gyri. Premotor, SMA and Wernicke are marked on the parts of the gyri where they lie (the back half), which is the usual teaching position; the atlas does not mark the areas themselves' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== mode 'stroke' ================================================================================================================
  function strokeView(r: Readout[]) {
    const v = str('vessel', 'mca');
    const hemi = str('hemi', 'right');
    const hs = hemi === 'left' ? 'l' : 'r';
    const info = STROKE[(v as keyof typeof STROKE)] ?? STROKE.mca;
    const showArt = bool('arteries', true);
    const territory = v === 'aca' || v === 'mca' || v === 'pca';
    const col = new THREE.Color(info.color);
    hideNames();
    for (const s of shown) {
      if (s.p.sys === 'muscle') {
        if (s.p.side !== '' && s.p.side !== hs) { look(s, CORTEX, 0.18); continue; }
        const pcaSide = PCA_GYRI.test(s.p.key);
        paintAttr(s, (p) => {
          const medial = Math.abs(p.x) < ACA_X;
          const terr: 'aca' | 'mca' | 'pca' = pcaSide ? 'pca' : medial || /Paracentral|Cingulate|Straight gyrus|Orbital gyri \(F|Transverse frontopolar|Superior frontal/.test(s.p.key) && Math.abs(p.x) < 0.03 ? 'aca' : 'mca';
          if (!territory) return new THREE.Color(DIM);
          return terr === v ? col : new THREE.Color(DIM);
        });
        look(s, '#ffffff', 1);
      } else if (s.p.sys === 'artery') {
        const k = s.p.key;
        const isA = ACA_ART.test(k) ? 'aca' : PCA_ART.test(k) ? 'pca' : MCA_ART.test(k) ? 'mca' : 'other';
        const lit = isA === v;
        const hide = !showArt || (s.p.side !== '' && s.p.side !== hs && !lit);
        look(s, lit ? '#ef4444' : '#7f1d1d', hide ? 0 : lit ? 1 : 0.55);
      } else if (s.p.key === 'Internal capsule' || /^Internal capsule/.test(s.p.key)) {
        look(s, v === 'motor' ? '#ef4444' : '#6b7280', s.p.side === hs ? (v === 'motor' ? 1 : 0.5) : 0);
      } else if (/^Thalamus/.test(s.p.key)) {
        look(s, v === 'sensory' ? '#14b8a6' : '#6b7280', s.p.side === hs ? (v === 'sensory' ? 1 : 0.5) : 0);
      } else look(s, DIM, 0);
    }
    // deep structures sit under the cortex: a cut-away of the lateral cortex when a deep lesion is chosen
    if (v === 'motor' || v === 'sensory') for (const s of gyri()) if (s.p.side === hs) look(s, CORTEX, 0.16);
    const side = hs === 'r' ? 'right' : 'left';
    const body = hs === 'r' ? 'left' : 'right';
    const lab = v === 'pca' ? 'Posterior cerebral artery' : info.label;
    let at: V3 | undefined;
    for (const s of shown) {
      if (s.p.sys === 'artery' && s.mesh.visible && s.m.opacity === 1 && s.p.side === hs && /(M1|Anterior cerebral artery|Posterior cerebral artery)/.test(s.p.key + ' ' + s.p.name)) { at = centre(s.mesh); break; }
    }
    if (v === 'motor' || v === 'sensory') { const c = shown.find((s) => s.mesh.visible && s.p.side === hs && /^(Internal capsule|Thalamus)/.test(s.p.key) && (v === 'motor' ? /Internal capsule/ : /Thalamus/).test(s.p.key)); if (c) at = centre(c.mesh); }
    if (at) names[0].set(at.clone().add(new THREE.Vector3(hs === 'r' ? -0.05 : 0.05, 0.02, 0.0)), territory ? `${lab} territory` : v === 'motor' ? 'Internal capsule (the posterior limb carries the motor fibres)' : 'Thalamus', true);
    r.push({ label: 'Blocked vessel', value: `${lab}, ${side} side` });
    r.push({ label: 'Weakness or feeling', value: `${info.motor} (the ${body} side of the body)` });
    r.push({ label: 'Other signs', value: info.other });
    r.push({ label: 'Side of the body affected', value: `The ${body} side: the ${side} hemisphere serves the opposite side` });
    r.push({ label: 'Source', value: info.source });
    r.push({ label: 'What is drawn', value: 'The real brain and arteries. The territories are the standard map, painted by position on each gyrus (the medial and upper strip, the side, the occipital lobe and the underside of the temporal lobe); real territories vary between people and with the dominant vessel' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== mode 'cn' ====================================================================================================================
  function cnView(r: Readout[]) {
    const id = str('nerve', 'III');
    const info = CN.find((c) => c.id === id) ?? CN[2];
    const nuclei = bool('nuclei', false);
    const all = id === 'all';
    hideNames();
    let at: V3 | undefined;
    for (const s of shown) {
      if (s.p.sys === 'nerve') {
        const lit = !all ? info.mesh.test(s.p.key) : true;
        look(s, lit ? '#fbbf24' : '#6b5d2a', lit ? 1 : 0.16);
        if (lit && !at && !all && s.p.side !== 'l') at = nearest(s.mesh, STEM);
      } else if (s.p.sys === 'bone') {
        s.mesh.scale.setScalar(1); s.mesh.position.set(0, 0, 0);
        const nuc = !all && nuclei && info.nuc.some((re) => re.test(s.p.key));
        const stem = /^(Midbrain|Pons|Medulla oblongata|Pyramid of medulla|Olive|Base of peduncle)/.test(s.p.key);
        if (nuc) { look(s, '#ef4444', 1); const c0 = centre(s.mesh); s.mesh.scale.setScalar(2.4); s.mesh.position.copy(c0.multiplyScalar(1 - 2.4)); }
        else if (stem) look(s, '#d9cba8', nuclei ? 0.35 : 1);
        else look(s, '#b8a6a0', 0.9);
      } else if (s.p.sys === 'muscle') look(s, CORTEX, 0);
      else if (s.p.sys === 'artery' || s.p.sys === 'ligament' || s.p.sys === 'fascia') look(s, DIM, 0);
    }
    for (const s of shown) if (s.p.sys === 'bone' && s.p.side === '' && !/^(Midbrain|Pons|Medulla|Pyramid)/.test(s.p.key)) look(s, '#b8a6a0', 0.9);
    if (!all && at) names[0].set(at.clone().add(new THREE.Vector3(-0.03, 0, 0.01)), info.name, true);
    if (!all && nuclei) { const ns = shown.filter((s) => s.p.side !== 'l' && s.p.sys === 'bone' && info.nuc.some((re) => re.test(s.p.key))); if (ns.length) names[1].set(centre(ns[0].mesh).add(new THREE.Vector3(0.0, 0.012, 0.0)), 'Nucleus in the brainstem', true); }
    if (all) {
      const ids: [string, RegExp][] = CN.map((c) => [c.id, c.mesh]);
      let k = 0;
      for (const [cid, re] of ids) { const s = shown.find((x) => x.p.sys === 'nerve' && x.p.side !== 'l' && re.test(x.p.key)); if (s && k < 14) names[k++].set(nearest(s.mesh, STEM), cid, true); }
      r.push({ label: 'All twelve', value: 'I olfactory, II optic, III oculomotor, IV trochlear, V trigeminal, VI abducens, VII facial, VIII vestibulocochlear, IX glossopharyngeal, X vagus, XI accessory, XII hypoglossal (both sides shown; the right-side nerve is labelled)' });
    } else {
      r.push({ label: 'Nerve', value: info.name });
      r.push({ label: 'Type', value: info.type });
      r.push({ label: 'Leaves the brain at', value: info.exit });
      r.push({ label: 'Function', value: info.fn });
      r.push({ label: 'Bedside test', value: info.test });
      r.push({ label: 'Sign of a lesion', value: info.sign });
      if (nuclei && info.nuc.length === 0) r.push({ label: 'Nucleus', value: 'The atlas has no brainstem nucleus mesh for this nerve (its cell bodies are outside the brainstem or not in the model)' });
    }
    r.push({ label: 'Source', value: 'A physiotherapy educational page on the cranial nerves (type, exit, tests and signs); the nerves and nuclei are real Z-Anatomy meshes' });
    r.push({ label: 'What is drawn', value: 'Both sides as in the atlas, from below and in front, with the cortex hidden; the nuclei are drawn about two and a half times larger so they can be seen. The trigeminal nerve shows its three divisions and roots' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== mode 'cb' ====================================================================================================================
  function cbView(r: Readout[]) {
    const z = str('zone', 'hemisphere');
    const hemi = str('hemi', 'right');
    const hs = hemi === 'left' ? 'l' : 'r';
    const info = CB[z as keyof typeof CB] ?? CB.hemisphere;
    hideNames();
    let at: V3 | undefined;
    for (const s of shown) {
      if (s.p.sys === 'bone') {
        const cere = /(lobule|Tonsil|Flocculus|Nodule|Peduncle of flocculus|Central lobule|Culmen|Declive|Folium|Tuber|Pyramis|Uvula|Lingula|Superior cerebellar peduncle)/.test(s.p.key) && !/(Midbrain|Pons|Medulla)/.test(s.p.key);
        if (cere) {
          const lit = info.mesh.test(s.p.key) && (z === 'hemisphere' ? s.p.side === hs : z === 'flocculonodular' ? s.p.side === '' || s.p.side === hs : true);
          look(s, lit ? '#ef4444' : '#c4a69b', lit ? 1 : z === 'hemisphere' ? 0.9 : 0.32);
          if (lit && !at && (s.p.side === hs || s.p.side === '')) at = centre(s.mesh);
        } else if (/^(Midbrain|Pons|Medulla oblongata)/.test(s.p.key)) look(s, '#d9cba8', s.p.side === 'l' ? 0 : 0.5);
        else look(s, DIM, 0);
      } else if (s.p.sys === 'muscle') look(s, CORTEX, s.p.side === 'l' ? 0 : 0.0);
      else look(s, DIM, 0);
    }
    if (at) names[0].set(at.clone().add(new THREE.Vector3(hs === 'r' ? -0.04 : 0.04, 0, -0.02)), info.label, true);
    r.push({ label: 'Region', value: info.label });
    r.push({ label: 'Side of the signs', value: z === 'hemisphere' ? `The SAME side as the lesion: a lesion of the ${hemi} cerebellar hemisphere affects the ${hemi} arm and leg` : info.side });
    r.push({ label: 'Signs of a lesion', value: info.signs });
    r.push({ label: 'Tests', value: info.test });
    r.push({ label: 'Link', value: 'See the limb ataxia (finger-nose-finger) and ataxic gait views in the neurological movement problems shelf' });
    r.push({ label: 'Source', value: 'A neurology teaching site and an educational summary of cerebellar patterns (the first states the hemisphere signs as ipsilateral; for the other two regions neither source states a side)' });
    r.push({ label: 'What is drawn', value: 'The real cerebellar lobules and brainstem. The grouping of lobules into vermis, hemisphere and flocculonodular lobe is the standard one; the atlas colours each lobule separately' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== mode 'bg' ====================================================================================================================
  const bgObjs: Record<string, THREE.Object3D> = {};
  let sn: THREE.Mesh | undefined; let stn: THREE.Mesh | undefined; let nigro: THREE.Mesh | undefined;
  function bgSetup() {
    const mid = shown.find((s) => s.p.key === 'Midbrain' && s.p.side === 'r');
    const put = mid ? centre(mid.mesh) : new THREE.Vector3(-0.007, 1.609, -0.007);
    const th = shown.find((s) => /^Thalamus/.test(s.p.key) && s.p.side === 'r');
    const pu = shown.find((s) => /^Putamen/.test(s.p.key) && s.p.side === 'r');
    const thc = th ? centre(th.mesh) : new THREE.Vector3(-0.012, 1.626, -0.008);
    const puc = pu ? centre(pu.mesh) : new THREE.Vector3(-0.026, 1.63, 0.008);
    const snp = new THREE.Vector3(put.x - 0.003, put.y - 0.004, put.z + 0.003);
    sn = new THREE.Mesh(new THREE.SphereGeometry(0.0048, 16, 12), new THREE.MeshBasicMaterial({ color: '#111827', transparent: true, depthTest: false }));
    sn.scale.set(1.8, 0.5, 1); sn.position.copy(snp); sn.renderOrder = 8; root.add(sn);
    stn = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 16, 12), new THREE.MeshBasicMaterial({ color: '#f472b6', transparent: true, depthTest: false }));
    stn.position.set(thc.x - 0.002, thc.y - 0.012, thc.z + 0.004); stn.renderOrder = 8; root.add(stn);
    const curve = new THREE.CatmullRomCurve3([snp, new THREE.Vector3((snp.x + puc.x) / 2, snp.y + 0.012, (snp.z + puc.z) / 2), puc]);
    nigro = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0011, 8, false), new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, depthTest: false }));
    nigro.renderOrder = 8; root.add(nigro);
    bgObjs.sn = sn; bgObjs.stn = stn; bgObjs.nigro = nigro;
  }
  function bgView(r: Readout[]) {
    const d = str('disorder', 'parkinson');
    const hemi = str('hemi', 'right');
    const hs = hemi === 'left' ? 'l' : 'r';
    const da = clamp(num('dopa', 100), 0, 100) / 100;
    hideNames();
    for (const s of shown) {
      const k = s.p.key;
      if (s.p.side !== '' && s.p.side !== hs) { look(s, DIM, 0); continue; }
      if (/^(Caudate nucleus|Putamen)/.test(k)) {
        const atrophy = d === 'huntington';
        look(s, atrophy ? '#a16207' : '#38bdf8', atrophy ? 0.55 : 1);
        s.mesh.scale.setScalar(1); s.mesh.position.set(0, 0, 0);
        if (atrophy) { const c = centre(s.mesh); s.mesh.scale.setScalar(0.82); s.mesh.position.copy(c.clone().multiplyScalar(1 - 0.82)); }
      } else if (/^Globus pallidus/.test(k)) look(s, '#a78bfa', 1);
      else if (/^Thalamus/.test(k)) look(s, '#94a3b8', 0.9);
      else if (/^Internal capsule/.test(k)) look(s, '#e5e7eb', 0.35);
      else if (s.p.sys === 'muscle') look(s, CORTEX, 0.12);
      else if (/^(Midbrain|Pons|Medulla oblongata)/.test(k) && s.p.sys === 'bone') look(s, '#d9cba8', 0.6);
      else look(s, DIM, 0);
    }
    if (sn && stn && nigro) {
      const nm = nigro.material as THREE.MeshBasicMaterial;
      sn.visible = true; stn.visible = d === 'hemiballismus'; nigro.visible = true;
      const k = d === 'parkinson' ? da : 1;
      nm.opacity = 0.15 + 0.85 * k; nigro.scale.set(1, 1, 1);
      (sn.material as THREE.MeshBasicMaterial).color.set(d === 'parkinson' ? new THREE.Color('#111827').lerp(new THREE.Color('#e5e7eb'), 1 - da) : '#111827');
      (sn.material as THREE.MeshBasicMaterial).opacity = 1;
      (stn.material as THREE.MeshBasicMaterial).color.set('#f472b6');
      const snp = sn.position, stp = stn.position;
      names[0].set(snp.clone().add(new THREE.Vector3(hs === 'r' ? -0.03 : 0.03, -0.008, 0)), 'Substantia nigra (drawn position)', true);
      if (d === 'hemiballismus') names[1].set(stp.clone().add(new THREE.Vector3(hs === 'r' ? -0.03 : 0.03, -0.004, 0)), 'Subthalamic nucleus (drawn position)', true);
      const st = shown.find((s) => /^Putamen/.test(s.p.key) && s.p.side === hs);
      if (st) names[2].set(centre(st.mesh).add(new THREE.Vector3(hs === 'r' ? -0.035 : 0.035, 0.006, 0)), 'Putamen', true);
      const cd = shown.find((s) => /^Caudate nucleus/.test(s.p.key) && s.p.side === hs);
      if (cd) names[3].set(centre(cd.mesh).add(new THREE.Vector3(hs === 'r' ? -0.03 : 0.03, 0.02, 0)), 'Caudate nucleus', true);
    }
    const body = hs === 'r' ? 'left' : 'right';
    if (d === 'parkinson') {
      r.push({ label: 'Condition', value: 'Parkinson disease (a "slow" movement disorder)' });
      r.push({ label: 'What is lost', value: `Dopamine-making neurons of the substantia nigra, which feed the striatum (caudate and putamen); ${(da * 100).toFixed(0)}% remaining in this drawing` });
      r.push({ label: 'Signs', value: 'Stiffness with a cogwheel feel (rigidity), a rest tremor of about 4 to 8 Hz, slowness of movement (bradykinesia), poor balance, small shuffling steps that speed up (festination)' });
      r.push({ label: 'Teaching value', value: 'The page does not say how much loss is needed before signs appear, so no threshold is drawn; the nigrostriatal pathway is drawn fainter as the dopamine falls' });
    } else if (d === 'huntington') {
      r.push({ label: 'Condition', value: 'Huntington disease (a "too much" movement disorder)' });
      r.push({ label: 'What is lost', value: 'Neurons of the striatum (the caudate and putamen), which shrink: drawn smaller and fainter' });
      r.push({ label: 'Signs', value: 'Chorea (quick, random, flowing movements), a decline in thinking and psychiatric changes; it is inherited and progressive' });
    } else if (d === 'hemiballismus') {
      r.push({ label: 'Condition', value: 'Hemiballismus' });
      r.push({ label: 'Where the lesion is', value: `The subthalamic nucleus or its connections (${hemi} side)` });
      r.push({ label: 'Signs', value: `Large flinging movements of the ${body} limbs (the opposite side: standard teaching; the page only names the structure)` });
    } else {
      r.push({ label: 'Condition', value: 'Normal: the nigrostriatal pathway keeps the striatum supplied with dopamine' });
      r.push({ label: 'Role', value: 'The basal ganglia (caudate, putamen, globus pallidus, with the substantia nigra and the subthalamic nucleus) shape movement through loops with the cortex and thalamus' });
    }
    r.push({ label: 'Source', value: 'A neurology teaching site (Parkinson disease, Huntington disease), and a clinical anatomy page (the subthalamic nucleus in ballismus, the substantia nigra, the caudate and putamen in Huntington disease)' });
    r.push({ label: 'What is drawn', value: 'The caudate, putamen, globus pallidus, thalamus and internal capsule are real meshes. The atlas has no substantia nigra or subthalamic nucleus: they are small drawn marks at their usual positions (labelled drawn), and the pathway is a drawn tube' });
    r.push({ label: 'Link', value: 'See the tremor, chorea and Parkinsonian gait views in the neurological movement problems shelf' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ===== modes 'tracts' and 'cord' (drawings) =========================================================================================
  const draw = new THREE.Group();
  root.add(draw);
  const basic = (c: string | number, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, side: THREE.DoubleSide, depthWrite: o >= 1 });
  const Y = new THREE.Vector3(0, 1, 0);
  function tube(pts: V3[], r: number, color: string, o = 1) {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), Math.max(8, pts.length * 10), r, 8, false), basic(color, o));
    return m;
  }
  function cone(at: V3, dir: V3, r: number, h: number, color: string) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 12), basic(color));
    m.position.copy(at); m.quaternion.setFromUnitVectors(Y, dir.clone().normalize()); return m;
  }
  function shape2(pts: [number, number][], color: string, o = 1, z = 0) {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), basic(color, o));
    m.position.z = z; return m;
  }
  function ellipse(rx: number, ry: number, n = 48): [number, number][] { return Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * rx, Math.sin((i / n) * Math.PI * 2) * ry] as [number, number]); }

  // a simple figure: head, trunk, two arms and two legs, each tinted by how much is lost; the person's right is at -x (seen from the front)
  type Part6 = 'armR' | 'armL' | 'legR' | 'legL' | 'trunk';
  function figure(cx: number, cy: number, s: number, title: string) {
    const g = new THREE.Group(); g.position.set(cx, cy, 0);
    const mk = (geo: THREE.BufferGeometry, x: number, y: number, rz = 0) => { const m = new THREE.Mesh(geo, basic('#9ca3af')); m.position.set(x * s, y * s, 0); m.rotation.z = rz; g.add(m); return m; };
    const parts: Record<Part6, THREE.Mesh> = {
      trunk: mk(new THREE.CapsuleGeometry(0.055 * s, 0.16 * s, 4, 12), 0, 0.0),
      armR: mk(new THREE.CapsuleGeometry(0.022 * s, 0.2 * s, 4, 10), -0.1, 0.0, 0.08),
      armL: mk(new THREE.CapsuleGeometry(0.022 * s, 0.2 * s, 4, 10), 0.1, 0.0, -0.08),
      legR: mk(new THREE.CapsuleGeometry(0.028 * s, 0.32 * s, 4, 10), -0.035, -0.34),
      legL: mk(new THREE.CapsuleGeometry(0.028 * s, 0.32 * s, 4, 10), 0.035, -0.34),
    };
    for (const k of Object.keys(parts)) { (parts[k as Part6].geometry as THREE.BufferGeometry).scale(1, 1, 0.25); }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.04 * s, 16, 12), basic('#9ca3af')); head.position.set(0, 0.17 * s, 0); head.scale.z = 0.3; g.add(head);
    root.add(g);
    return { g, parts, title, head };
  }
  type Fig = ReturnType<typeof figure>;
  const tint = (f: Fig, sev: Record<Part6, number>, color: string) => {
    for (const k of Object.keys(f.parts) as Part6[]) (f.parts[k].material as THREE.MeshBasicMaterial).color.set(new THREE.Color('#9ca3af').lerp(new THREE.Color(color), clamp(sev[k], 0, 1)));
  };

  // ---- cord cross-section ----
  const CORD_W = 0.26, CORD_H = 0.17;
  type Syn = 'complete' | 'central' | 'anterior' | 'bs' | 'posterior';
  // severity 0 to 1 per modality and body part, by syndrome (a teaching drawing; the pattern follows the sources, the values are drawn)
  function cordSev(syn: Syn, side: string, level: string): Record<'motor' | 'pain' | 'pos', Record<Part6, number>> {
    const z = (): Record<Part6, number> => ({ armR: 0, armL: 0, legR: 0, legL: 0, trunk: 0 });
    const m = z(), p = z(), q = z();
    const neck = level === 'cervical';
    const below = (o: Record<Part6, number>, v: number, sd: 'both' | 'R' | 'L') => {
      const R = sd !== 'L', L = sd !== 'R';
      if (neck) { if (R) o.armR = v; if (L) o.armL = v; }
      if (R) o.legR = v; if (L) o.legL = v;
      o.trunk = Math.max(o.trunk, v * (neck ? 1 : 0.6));
    };
    if (syn === 'complete') { below(m, 1, 'both'); below(p, 1, 'both'); below(q, 1, 'both'); }
    else if (syn === 'anterior') { below(m, 1, 'both'); below(p, 1, 'both'); }
    else if (syn === 'posterior') { below(q, 1, 'both'); below(m, 0.15, 'both'); }
    else if (syn === 'bs') {
      const ips: 'R' | 'L' = side === 'left' ? 'L' : 'R'; const con: 'R' | 'L' = ips === 'R' ? 'L' : 'R';
      below(m, 1, ips); below(q, 1, ips); below(p, 1, con);
    } else { // central: the neck only; arms more than legs
      m.armR = m.armL = 1; m.legR = m.legL = 0.4; m.trunk = 0.4;
      p.armR = p.armL = 0.7; p.trunk = 0.4; p.legR = p.legL = 0.2;
      q.armR = q.armL = 0.3; q.legR = q.legL = 0.3;
    }
    return { motor: m, pain: p, pos: q };
  }
  const TRACT_COL = { cst: '#3b82f6', dc: '#22c55e', stt: '#ef4444' };
  // the three tract areas on each side of the cord section (right of the person at -x): corticospinal in the lateral dorsal part,
  // dorsal column at the back, spinothalamic at the front and side
  const AREAS_POLY: Record<'cst' | 'dc' | 'stt', [number, number][]> = {
    dc: [[0.012, 0.165 * 0.55], [0.07, 0.165 * 0.8], [0.075, 0.03], [0.012, 0.02]],
    cst: [[0.14, 0.05], [0.235, 0.015], [0.225, -0.035], [0.13, -0.01]],
    stt: [[0.15, -0.06], [0.235, -0.07], [0.19, -0.135], [0.1, -0.12]],
  };
  const mirror = (poly: [number, number][], sd: 1 | -1) => poly.map(([x, y]) => [sd * x, y] as [number, number]);
  let cordFigs: Fig[] = [];
  let cordLesion: THREE.Mesh | undefined;
  let cordAreas: Record<string, THREE.Mesh> = {};
  function cordSetup() {
    const O = new THREE.Vector3(0, 1.1, 0);
    const sec = new THREE.Group(); sec.position.copy(O); sec.scale.setScalar(1.5); draw.add(sec);
    sec.add(shape2(ellipse(CORD_W, CORD_H), '#e5e7eb', 1, 0));
    // grey matter: a butterfly
    const gm: [number, number][] = [[0, 0.03], [0.045, 0.045], [0.1, 0.1], [0.12, 0.085], [0.07, 0.03], [0.1, -0.005], [0.15, -0.075], [0.115, -0.1], [0.05, -0.05], [0, -0.04]];
    const gmAll = [...gm, ...gm.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
    sec.add(shape2(gmAll, '#9ca3af', 1, 0.001));
    for (const sd of [-1, 1] as const) for (const k of ['cst', 'dc', 'stt'] as const) {
      const m = shape2(mirror(AREAS_POLY[k], sd), TRACT_COL[k], 0.9, 0.002); sec.add(m); cordAreas[`${k}${sd}`] = m;
    }
    cordLesion = shape2(ellipse(CORD_W, CORD_H), '#111827', 0.7, 0.004); sec.add(cordLesion);
    cordFigs = [figure(-0.62, 0.45, 1.5, 'Movement'), figure(0, 0.45, 1.5, 'Pain and temperature'), figure(0.62, 0.45, 1.5, 'Position and vibration')];
    void sec;
  }
  function lesionShape(syn: Syn, side: string): [number, number][] {
    const half = side === 'left' ? 1 : -1; // the person's left is +x
    if (syn === 'complete') return ellipse(CORD_W * 1.02, CORD_H * 1.02);
    if (syn === 'central') return ellipse(0.1, 0.075);
    if (syn === 'anterior') return [[-0.27, 0.02], [0.27, 0.02], [0.27, -0.18], [-0.27, -0.18]];
    if (syn === 'posterior') return [[-0.27, 0.06], [0.27, 0.06], [0.27, 0.19], [-0.27, 0.19]];
    return half > 0 ? [[0, 0.19], [0.27, 0.19], [0.27, -0.19], [0, -0.19]] : [[0, 0.19], [-0.27, 0.19], [-0.27, -0.19], [0, -0.19]];
  }
  const SYN = {
    complete: { label: 'Complete lesion', part: 'The whole cord at one level', cause: 'Severe trauma, a large tumour or infarct' },
    central: { label: 'Central cord syndrome', part: 'The central grey matter near the canal (large lesions reach the corticospinal tracts, dorsal columns and anterior horn cells)', cause: 'Syringomyelia, an intramedullary tumour, a hyperextension injury in a neck with spondylosis' },
    anterior: { label: 'Anterior cord syndrome', part: 'The front two-thirds of the cord, including the spinothalamic and corticospinal tracts', cause: 'Cord infarction, trauma, multiple sclerosis, disc herniation' },
    bs: { label: 'Brown-Séquard syndrome', part: 'One half of the cord', cause: 'A knife or bullet injury, multiple sclerosis' },
    posterior: { label: 'Posterior cord syndrome', part: 'The back third of the cord, mainly the dorsal columns', cause: 'Vitamin B12 deficiency, multiple sclerosis, tabes dorsalis, HIV myelopathy, epidural metastases' },
  } as const;
  function cordView(r: Readout[]) {
    const syn = (str('syn', 'bs') as Syn);
    const side = str('side', 'right');
    const level = syn === 'central' ? 'cervical' : str('level', 'cervical');
    const info = SYN[syn] ?? SYN.bs;
    const sev = cordSev(syn, side, level);
    if (cordLesion) {
      const sh = new THREE.Shape(lesionShape(syn, side).map(([x, y]) => new THREE.Vector2(x, y)));
      cordLesion.geometry.dispose(); cordLesion.geometry = new THREE.ShapeGeometry(sh);
    }
    // which tract areas lie inside the lesion shape (their centres)
    const insidePoly = (pt: [number, number], poly: [number, number][]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
    const lp = lesionShape(syn, side);
    for (const sd of [-1, 1] as const) for (const k of ['cst', 'dc', 'stt'] as const) {
      const poly = mirror(AREAS_POLY[k], sd);
      const c: [number, number] = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
      const hit = insidePoly(c, lp) || (syn === 'central' && k === 'cst');
      const m = cordAreas[`${k}${sd}`]; if (m) (m.material as THREE.MeshBasicMaterial).color.set(hit ? new THREE.Color(TRACT_COL[k]).lerp(new THREE.Color('#111827'), 0.55) : TRACT_COL[k]);
    }
    tint(cordFigs[0], sev.motor, '#3b82f6'); tint(cordFigs[1], sev.pain, '#ef4444'); tint(cordFigs[2], sev.pos, '#22c55e');
    hideNames();
    names[0].set(new THREE.Vector3(-0.39, 1.1, 0.0), 'Right side of the body', true);
    names[1].set(new THREE.Vector3(0.39, 1.1, 0.0), 'Left side of the body', true);
    names[2].set(new THREE.Vector3(0.0, 1.1 + CORD_H * 1.5, 0.0), 'Back (dorsal columns)', true);
    names[3].set(new THREE.Vector3(0.0, 1.1 - CORD_H * 1.5, 0.0), 'Front (spinothalamic)', true);
    cordFigs.forEach((f, i) => names[4 + i].set(new THREE.Vector3(f.g.position.x, f.g.position.y - 0.52 - i * 0.07, 0), f.title, true));
    const txt = (o: Record<Part6, number>) => {
      const R = o.legR > 0.05 || o.armR > 0.05, L = o.legL > 0.05 || o.armL > 0.05;
      const arms = o.armR > 0.05 || o.armL > 0.05;
      const w = R && L ? 'both sides' : R ? 'the right side' : L ? 'the left side' : 'none';
      return w === 'none' ? 'Preserved' : `Lost or weak on ${w} below the lesion${arms ? ' (arms and legs)' : ' (legs)'}`;
    };
    r.push({ label: 'Syndrome', value: info.label });
    r.push({ label: 'Part of the cord injured', value: info.part });
    r.push({ label: 'Movement', value: syn === 'bs' ? `Weakness on the SAME side as the lesion (upper motor neurone signs below, a small band of lower motor neurone signs at the level)` : syn === 'central' ? 'Arms weaker than legs (upper motor neurone signs, lower motor neurone weakness at the level of the lesion)' : txt(sev.motor) });
    r.push({ label: 'Pain and temperature', value: syn === 'bs' ? 'Lost on the OPPOSITE side (the fibres have already crossed), from about one or two levels below the lesion' : syn === 'central' ? 'Reduced, in small neck lesions in a cape over the shoulders and arms' : txt(sev.pain) });
    r.push({ label: 'Position and vibration', value: syn === 'bs' ? 'Lost on the SAME side (the dorsal column has not crossed yet)' : syn === 'central' ? 'Varies; lost only when the lesion is large' : syn === 'posterior' ? 'Lost on both sides, with unsteady walking that is worse in the dark or with the eyes shut (sensory ataxia, positive Romberg)' : txt(sev.pos) });
    r.push({ label: 'Typical causes', value: info.cause });
    r.push({ label: 'Level', value: syn === 'central' ? 'The neck (the syndrome is described in the cervical cord)' : level === 'cervical' ? 'Neck: arms and legs below the level are affected' : 'Chest or low back: the legs (and the trunk below the level) are affected, the arms are spared' });
    r.push({ label: 'Source', value: 'A musculoskeletal radiology wiki on incomplete cord syndromes (part of the cord, findings, causes) and a university pathways page (the side of each tract)' });
    r.push({ label: 'What is drawn', value: 'A cross-section drawn by position (not from the atlas, which has no spinal cord model); the darkened shape is the lesion; the figures are tinted by what is lost (the strength of the tint is a drawing, not a measurement)' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ---- tracts from cortex to limb ----
  // simpler explicit polylines (clearer than formulas) for each tract: the side of the body served, with the x at each level
  const POLY: Record<'cst' | 'dc' | 'stt', { y: number; x: number }[]> = {
    // x is for the tract that serves the person's RIGHT side (hemisphere on the person's left = +x)
    cst: [{ y: 2.0, x: 0.4 }, { y: 1.75, x: 0.25 }, { y: 1.5, x: 0.18 }, { y: 1.3, x: 0.12 }, { y: 1.14, x: 0.06 }, { y: 1.06, x: -0.07 }, { y: 0.8, x: -0.16 }, { y: 0.5, x: -0.16 }, { y: 0.2, x: -0.16 }],
    dc: [{ y: 0.2, x: -0.06 }, { y: 0.5, x: -0.06 }, { y: 0.8, x: -0.06 }, { y: 1.14, x: -0.05 }, { y: 1.18, x: 0.05 }, { y: 1.3, x: 0.08 }, { y: 1.5, x: 0.12 }, { y: 1.75, x: 0.25 }, { y: 2.0, x: 0.4 }],
    stt: [{ y: 0.2, x: -0.22 }, { y: 0.3, x: -0.2 }, { y: 0.4, x: 0.2 }, { y: 0.8, x: 0.2 }, { y: 1.1, x: 0.17 }, { y: 1.3, x: 0.15 }, { y: 1.5, x: 0.16 }, { y: 1.75, x: 0.25 }, { y: 2.0, x: 0.4 }],
  };
  const xOf = (kind: 'cst' | 'dc' | 'stt', b: 'R' | 'L', y: number): number => {
    const pts = POLY[kind];
    const lo = Math.min(pts[0].y, pts[pts.length - 1].y);
    const yy = clamp(y, lo, Math.max(pts[0].y, pts[pts.length - 1].y));
    const sorted = [...pts].sort((a, b2) => a.y - b2.y);
    let x = sorted[0].x;
    for (let i = 0; i < sorted.length - 1; i++) if (yy >= sorted[i].y && yy <= sorted[i + 1].y) { const t = (yy - sorted[i].y) / (sorted[i + 1].y - sorted[i].y || 1); x = sorted[i].x + (sorted[i + 1].x - sorted[i].x) * t; break; }
    return b === 'R' ? x : -x;
  };
  let trObjs: { kind: 'cst' | 'dc' | 'stt'; b: 'R' | 'L'; mesh: THREE.Mesh; dots: THREE.Mesh[]; arrow: THREE.Mesh }[] = [];
  let trLesion: THREE.Mesh | undefined;
  let trFigs: Fig[] = [];
  const LEVEL_PLATES: [string, number][] = [['Cortex', 2.0], ['Internal capsule and thalamus', 1.75], ['Midbrain', 1.5], ['Pons', 1.3], ['Medulla (the crossings)', 1.1], ['Neck cord', 0.8], ['Chest cord', 0.5], ['Low back cord and the limb', 0.2]];
  function tractSetup() {
    const T = new THREE.Group(); draw.add(T); T.position.set(0, -0.05, 0);
    for (const [, y] of LEVEL_PLATES) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.004), basic('#475569', 0.7)); p.position.set(0, y, -0.01); T.add(p); }
    const sil = shape2([[-0.45, 2.05], [0.45, 2.05], [0.5, 1.7], [0.2, 1.1], [0.08, 0.1], [-0.08, 0.1], [-0.2, 1.1], [-0.5, 1.7]], '#334155', 0.45, -0.02); T.add(sil);
    for (const kind of ['cst', 'dc', 'stt'] as const) for (const b of ['R', 'L'] as const) {
      const pts = POLY[kind].map((p) => new THREE.Vector3(b === 'R' ? p.x : -p.x, p.y, 0));
      const mesh = tube(pts, 0.012, TRACT_COL[kind]); T.add(mesh);
      const last = kind === 'cst' ? pts[pts.length - 1] : pts[pts.length - 1];
      const dir = kind === 'cst' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 1, 0);
      const arrow = cone(last.clone().add(dir.clone().multiplyScalar(kind === 'cst' ? -0.0 : -0.0)), dir, 0.03, 0.07, TRACT_COL[kind]); T.add(arrow);
      const dots = [0, 1, 2].map(() => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), basic('#ffffff')); T.add(d); return d; });
      trObjs.push({ kind, b, mesh, dots, arrow });
    }
    trLesion = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basic('#fbbf24', 0.55)); T.add(trLesion); trLesion.renderOrder = 4;
    trFigs = [figure(0.95, 1.4, 1.5, 'Movement'), figure(1.55, 1.4, 1.5, 'Pain and temperature'), figure(2.15, 1.4, 1.5, 'Position and vibration')];
    trFigs.forEach((f) => { f.g.position.z = 0; });
  }
  // the y of each tract point along its path from start (0) to end (1) in the direction of travel
  const pathPoint = (kind: 'cst' | 'dc' | 'stt', b: 'R' | 'L', u: number) => {
    const y0 = kind === 'cst' ? 2.0 : 0.2, y1 = kind === 'cst' ? 0.2 : 2.0;
    const y = y0 + (y1 - y0) * u;
    return { y, x: xOf(kind, b, y) };
  };
  const BRAIN_Y = 1.5, CORD_Y = 0.55;
  function tractView(r: Readout[]) {
    const where = str('where', 'brain');
    const side = str('side', 'right');
    const sg = side === 'right' ? -1 : 1;
    const ly = where === 'brain' ? BRAIN_Y : CORD_Y;
    const lw = where === 'brain' ? 0.5 : 0.17; // width of the lesion block: one half of the brain section or of the cord
    const lx = where === 'brain' ? sg * 0.32 : sg * 0.12;
    if (trLesion) { trLesion.scale.set(lw, 0.12, 0.12); trLesion.position.set(lx, ly, 0.02); }
    const hit: Record<string, boolean> = {};
    for (const o of trObjs) {
      // find the tract's x at the lesion level; a tract is cut when it lies within the lesion block
      const xx = xOf(o.kind, o.b, ly);
      const inside = Math.abs(xx - lx) <= lw / 2 + 0.01;
      hit[`${o.kind}${o.b}`] = inside;
      (o.mesh.material as THREE.MeshBasicMaterial).opacity = 1; (o.mesh.material as THREE.MeshBasicMaterial).transparent = false;
      (o.mesh.material as THREE.MeshBasicMaterial).color.set(inside ? new THREE.Color(TRACT_COL[o.kind]).lerp(new THREE.Color('#111827'), 0.5) : TRACT_COL[o.kind]);
    }
    const sevM = { armR: 0, armL: 0, legR: 0, legL: 0, trunk: 0 } as Record<Part6, number>;
    const sevP = { ...sevM }, sevQ = { ...sevM };
    const apply = (s: Record<Part6, number>, b: 'R' | 'L') => {
      if (where === 'brain') { if (b === 'R') { s.armR = 1; s.legR = 1; } else { s.armL = 1; s.legL = 1; } s.trunk = Math.max(s.trunk, 0.6); }
      else { if (b === 'R') s.legR = 1; else s.legL = 1; s.trunk = Math.max(s.trunk, 0.4); }
    };
    for (const b of ['R', 'L'] as const) { if (hit[`cst${b}`]) apply(sevM, b); if (hit[`stt${b}`]) apply(sevP, b); if (hit[`dc${b}`]) apply(sevQ, b); }
    tint(trFigs[0], sevM, '#3b82f6'); tint(trFigs[1], sevP, '#ef4444'); tint(trFigs[2], sevQ, '#22c55e');
    hideNames();
    LEVEL_PLATES.slice(0, 8).forEach(([t, y], i) => names[i].set(new THREE.Vector3(-0.58, y - 0.05, 0), t, true));
    names[8].set(new THREE.Vector3(lx + sg * 0.0, ly + (where === 'brain' ? 0.1 : -0.0) + 0.0, 0.05), `Lesion (${side} ${where === 'brain' ? 'side of the brain' : 'half of the cord'})`, true);
    trFigs.forEach((f, i) => { f.g.position.y = 1.0; });
    const bs = (b: 'R' | 'L') => (b === 'R' ? 'right' : 'left');
    const sideOf = (kind: 'cst' | 'dc' | 'stt') => ['R', 'L'].filter((b) => hit[`${kind}${b}`]).map((b) => bs(b as 'R' | 'L'));
    const txt = (arr: string[], what: string) => (arr.length ? `${what} on the ${arr.join(' and ')} side of the body` : `${what} preserved`);
    r.push({ label: 'Lesion', value: `${side} ${where === 'brain' ? 'side of the brain (above the crossing in the medulla)' : 'half of the cord (below the crossings of the brain pathways)'}` });
    r.push({ label: 'Movement', value: txt(sideOf('cst'), 'Weakness') + (where === 'brain' ? ' (the corticospinal tract has not yet crossed: the opposite side)' : ' (the tract crossed in the medulla: the SAME side)') });
    r.push({ label: 'Position and vibration', value: txt(sideOf('dc'), 'Loss') + (where === 'brain' ? ' (after the crossing in the medulla: the opposite side)' : ' (the dorsal column has not crossed: the SAME side)') });
    r.push({ label: 'Pain and temperature', value: txt(sideOf('stt'), 'Loss') + (where === 'brain' ? ' (crossed in the cord: the opposite side)' : ' (crossed at its level of entry: the OPPOSITE side)') });
    r.push({ label: 'Where each tract crosses', value: 'Corticospinal: in the lower medulla (the pyramids). Dorsal column: in the medulla, after its relay in the gracile and cuneate nuclei. Spinothalamic: in the cord, within one or two segments of entering (a university pathways page)' });
    r.push({ label: 'Reading the picture', value: 'Each line is the pathway that serves one side of the body (so the path from the left cortex to the right leg is the right corticospinal tract). The white dots show the signal moving and stop at the lesion' });
    r.push({ label: 'What is drawn', value: 'A teaching drawing, not from the atlas (it holds no spinal cord): the levels, the tubes and the crossings are positioned to teach the sides, not to scale. The figures are tinted where function is lost below the lesion' });
    r.push({ label: 'Note', value: SCOPE });
  }

  // ---- setup, update, animate ---------------------------------------------------------------------------------------------------------
  const NEED_BRAIN = ['map', 'areas', 'stroke', 'cn', 'cb', 'bg'].includes(mode);
  let isReady = false;
  async function setup() {
    if (NEED_BRAIN) {
      const parts = await loadBrain(base);
      const paintKeys = ['Precentral gyrus', 'Postcentral gyrus'];
      for (const p of parts) {
        const paint = p.sys === 'muscle' && (mode !== 'map' || paintKeys.some((k) => p.key.startsWith(k)));
        add(p, paint);
      }
      if (mode === 'map') {
        // one precentral and one postcentral gyrus per hemisphere: keep both, choose when drawing
        mapHemis.l = { pre: shown.find((s) => /^Precentral gyrus/.test(s.p.key) && s.p.side === 'l'), post: shown.find((s) => /^Postcentral gyrus/.test(s.p.key) && s.p.side === 'l') };
        mapHemis.r = { pre: shown.find((s) => /^Precentral gyrus/.test(s.p.key) && s.p.side === 'r'), post: shown.find((s) => /^Postcentral gyrus/.test(s.p.key) && s.p.side === 'r') };
        for (const h of ['l', 'r'] as const) { const m = mapHemis[h]; if (m.pre) m.tPre = axisParams(m.pre.mesh); if (m.post) m.tPost = axisParams(m.post.mesh); }
      }
      if (mode === 'bg') bgSetup();
    } else if (mode === 'cord') cordSetup();
    else tractSetup();
    isReady = true;
    update();
  }
  const mapHemis: Record<'l' | 'r', { pre?: Shown; post?: Shown; tPre?: Float32Array; tPost?: Float32Array }> = { l: {}, r: {} };
  function update() {
    if (!isReady) return;
    const hemi = str('hemi', mode === 'stroke' ? 'right' : 'left');
    void hemi;
    if (mode === 'map') { const hs = str('hemi', 'left') === 'right' ? 'r' : 'l'; mapMeshes = mapHemis[hs]; }
    const r: Readout[] = [];
    if (mode === 'map') mapView(r);
    else if (mode === 'areas') areaView(r);
    else if (mode === 'stroke') strokeView(r);
    else if (mode === 'cn') cnView(r);
    else if (mode === 'cb') cbView(r);
    else if (mode === 'bg') bgView(r);
    else if (mode === 'cord') cordView(r);
    else tractView(r);
    out = r;
  }
  void setup();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; update(); },
    animate(t) {
      tAnim = t;
      if (!isReady) return;
      if (mode === 'tracts') {
        const where = str('where', 'brain'); const ly = where === 'brain' ? BRAIN_Y : CORD_Y;
        for (const o of trObjs) {
          const cut = (o.mesh.material as THREE.MeshBasicMaterial).color.getHex() !== new THREE.Color(TRACT_COL[o.kind]).getHex();
          o.dots.forEach((d, i) => {
            const u = ((t * 0.12 + i / 3) % 1);
            const p = pathPoint(o.kind, o.b, u);
            const pastLesion = o.kind === 'cst' ? p.y < ly : p.y > ly;
            d.visible = !(cut && pastLesion);
            d.position.set(p.x, p.y, 0.02);
          });
        }
      }
      if (mode === 'bg' && nigro) {
        const d = str('disorder', 'parkinson');
        if (d === 'hemiballismus' && stn) stn.position.x += Math.sin(t * 9) * 0.00005;
      }
    },
    readouts: () => out,
  };
}
