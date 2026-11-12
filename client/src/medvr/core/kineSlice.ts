// Stage 97: CT and MRI slices through the atlas. The Z-Anatomy bones, muscles, ligaments, discs, vessels, nerves and organs
// of a region are cut by a plane (axial, sagittal or coronal); the cut is filled tissue by tissue (xrayFilm.ts) and shown
// with the greys of a CT (soft-tissue or bone window) or an MRI (T1 or T2), or in anatomy colours. In 3D the region is opened
// at the same plane and the slice lies on the cut face; the viewing box shows it the way scans are read (axial from the
// feet, the patient's right on the viewer's left; coronal from the front; sagittal with the front on the left).
// The greys are teaching values by tissue, not a simulation of the scanners; fat is whatever lies inside the skin that the
// atlas does not fill. Abnormalities are drawn into the model.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V, tag } from './kineJointParts';
import { nameTag } from './kineMarks';
import { GREY, TISSUES, slice, sliceToRGBA, type Contrast, type Slice, type SliceMesh, type SlicePlane, type Tissue } from './xrayFilm';

/** The camera of the slice concepts. */
export const SLICE_CAM = { position: [-0.62, 0.42, 1.05] as [number, number, number], target: [0.16, 0.0, 0] as [number, number, number] };

export interface SRegion {
  label: string;
  centre: [number, number, number];
  fov: number;
  /** atlas files (folder/file); mirror: add the left side of a right-only limb file */
  files: { f: string; mirror?: boolean; keep?: RegExp }[];
  plane: 'axial' | 'sagittal' | 'coronal';
  findings: Record<string, string>;
  /** where the slider starts for each plane (mm from the centre) */
  start?: Partial<Record<'axial' | 'sagittal' | 'coronal', number>>;
}

const LL = ['bone', 'muscle', 'ligament', 'artery', 'vein', 'nerve'];
export const SREGIONS: Record<string, SRegion> = {
  knee: {
    label: 'Right knee', centre: [-0.085, 0.44, -0.02], fov: 0.16, plane: 'sagittal', start: { sagittal: 10, axial: 25 },
    files: LL.map((k) => ({ f: `lower-limb/${k}` })).concat([{ f: 'lower-limb/fascia', keep: /Iliotibial|retinaculum/ }]),
    findings: { normal: 'Normal', effusion: 'Knee effusion', 'acl-tear': 'Torn anterior cruciate ligament', 'meniscus-tear': 'Tear of the medial meniscus (posterior horn)' },
  },
  lumbar: {
    label: 'Lumbar spine', centre: [0, 1.0, -0.04], fov: 0.3, plane: 'sagittal', start: { axial: 12 },
    files: ['spine/bone', 'spine/muscle', 'spine/ligament', 'spine/nerve', 'abdomen/organ', 'abdomen/muscle', 'abdomen/artery', 'abdomen/vein', 'pelvis/bone', 'pelvis/muscle', 'pelvis/organ'].map((f) => ({ f })),
    findings: { normal: 'Normal', 'disc-herniation': 'L4-L5 disc herniation (right paracentral)', 'black-disc': 'Degenerate L4-L5 disc (dark on T2)' },
  },
  chest: {
    label: 'Chest', centre: [0, 1.27, -0.02], fov: 0.42, plane: 'axial',
    files: ['thorax/bone', 'thorax/muscle', 'thorax/organ', 'thorax/artery', 'thorax/vein', 'spine/bone', 'spine/nerve', 'spine/ligament', 'spine/muscle'].map((f) => ({ f })).concat([{ f: 'upper-limb/bone', mirror: true }, { f: 'upper-limb/muscle', mirror: true }]),
    findings: { normal: 'Normal', consolidation: 'Right lower lobe consolidation (pneumonia)' },
  },
  hip: {
    label: 'Hips and pelvis', centre: [0, 0.86, -0.01], fov: 0.38, plane: 'coronal',
    files: ['pelvis/bone', 'pelvis/muscle', 'pelvis/organ', 'pelvis/ligament', 'pelvis/artery', 'pelvis/vein', 'pelvis/nerve'].map((f) => ({ f })).concat(LL.map((k) => ({ f: `lower-limb/${k}`, mirror: true }))),
    findings: { normal: 'Normal' },
  },
  shoulder: {
    label: 'Right shoulder', centre: [-0.17, 1.37, -0.03], fov: 0.18, plane: 'coronal',
    files: LL.map((k) => ({ f: `upper-limb/${k}` })).concat([{ f: 'thorax/bone' }, { f: 'thorax/muscle' }]),
    findings: { normal: 'Normal', 'cuff-tear': 'Full-thickness supraspinatus tear' },
  },
  brain: {
    label: 'Head and brain', centre: [0, 1.635, -0.008], fov: 0.2, plane: 'axial', start: { axial: 5 },
    files: ['../v4/brain/muscle', '../v4/brain/ligament', '../v4/brain/bone', '../v4/brain/fascia', '../v4/brain/artery', '../v11/head-neck/bone', '../v11/head-neck/muscle', '../v11/head-neck/organ'].map((f) => ({ f })),
    findings: { normal: 'Normal', 'mca-infarct': 'Left middle cerebral artery infarct', ich: 'Right basal ganglia haemorrhage', edh: 'Left extradural haematoma', sdh: 'Right subdural haematoma', ms: 'Multiple sclerosis plaques' },
  },
  thigh: {
    label: 'Right thigh (hamstrings)', centre: [-0.09, 0.6, -0.02], fov: 0.2, plane: 'axial',
    files: LL.map((k) => ({ f: `lower-limb/${k}` })).concat([{ f: 'lower-limb/fascia', keep: /Iliotibial/ }]),
    findings: { normal: 'Normal', 'hamstring-strain': 'Hamstring strain (biceps femoris)' },
  },
  wrist: {
    label: 'Right wrist (carpal tunnel)', centre: [-0.267, 0.85, 0.018], fov: 0.08, plane: 'axial',
    files: LL.map((k) => ({ f: `upper-limb/${k}` })).concat([{ f: 'upper-limb/fascia', keep: /retinaculum/i }]),
    findings: { normal: 'Normal' },
  },
};

const COLOR: Record<Tissue, number> = { outside: 0x000000, fat: 0xf3d58c, muscle: 0xb5463c, tendon: 0xe8e4d8, nerve: 0xf1c40f, artery: 0xd32f2f, vein: 0x3559c9, organ: 0xb07a63, fluid: 0x5ec4e8, air: 0x1b2430, cartilage: 0x9fd3c7, disc: 0x8fb8de, cortex: 0xf5f0e1, marrow: 0xd9c48f, brain: 0xb9878a, grey: 0xa86f73, white: 0xeadcd6, blood: 0x7a0f14, sdh: 0x9c1c22, infarct: 0x6c8fb3, plaque: 0x8e7cc3, oedema: 0x7fb3d5 };
const TNAME: Record<Tissue, string> = { outside: '', fat: 'Fat', muscle: 'Muscle', tendon: 'Tendon, ligament or meniscus', nerve: 'Nerve or spinal cord', artery: 'Artery or heart', vein: 'Vein', organ: 'Organ', fluid: 'Fluid (CSF, urine, bursa, effusion)', air: 'Air (lung, airway)', cartilage: 'Cartilage', disc: 'Intervertebral disc', cortex: 'Cortical bone', marrow: 'Bone marrow (cancellous bone)', brain: 'Grey matter (cortex)', grey: 'Grey matter (deep nuclei)', white: 'White matter', blood: 'Blood (acute haematoma)', sdh: 'Blood (subdural collection)', infarct: 'Infarct (dead, swollen brain)', plaque: 'Demyelinating plaque', oedema: 'Oedema (fluid in injured muscle)' };

function tissueOf(file: string, name: string): Tissue | null {
  const n = name;
  if (file.includes('v4/brain')) {
    // the brain file sorts structures into groups that are not tissues: name them here
    if (/ventricle|Aqueduct|Central canal/i.test(n)) return 'fluid';
    if (/Falx|Tentorium/i.test(n)) return 'tendon';
    if (/Corpus callosum|Internal capsule|commissure|Fornix|Stria|Pons|Medulla|Midbrain|peduncle|Pyramid|Olive/i.test(n)) return 'white';
    if (/Thalamus|Putamen|Globus|Caudate|Amygdal|Hippocamp|Hypothal|Septal|Claustrum|geniculate|Mamillary|nucleus|Habenula|Pineal|hypophysis|Choroid/i.test(n)) return 'grey';
    if (file.endsWith('artery')) return 'artery';
    if (file.endsWith('vein')) return 'vein';
    if (file.endsWith('nerve')) return 'nerve';
    return 'brain'; // gyri, lobules of the cerebrum and the cerebellum: grey matter outside, white matter inside (made below)
  }
  if (/Eyeball|vitreous|lens of eye/i.test(n)) return 'fluid';
  if (/Skin/.test(n)) return null;
  if (/cartilage/i.test(n)) return 'cartilage';
  if (/Intervertebral disc|Articular disc/i.test(n)) return 'disc';
  if (/bursa|tendon sheath|synovial|bladder|Gallbladder|Spinal dura/i.test(n)) return 'fluid';
  if (/lobe of|lung|Trachea|bronch/i.test(n)) return 'air';
  if (/atrium|ventricle|Aorta|Pulmonary trunk/i.test(n)) return 'artery';
  if (/cord|horn of spinal|White matter|Cauda equina/i.test(n)) return 'nerve';
  if (/meniscus|cruciate|ligament|retinac|labrum|tract|aponeur|Calcaneal tendon|^Tendon|capsule/i.test(n)) return 'tendon';
  if (file.endsWith('bone')) return 'marrow';
  if (file.endsWith('muscle')) return 'muscle';
  if (file.endsWith('artery')) return 'artery';
  if (file.endsWith('vein')) return 'vein';
  if (file.endsWith('nerve')) return 'nerve';
  if (file.endsWith('organ')) return 'organ';
  if (file.endsWith('ligament') || file.endsWith('fascia')) return 'tendon';
  return 'organ';
}

type Piece = { name: string; tissue: Tissue; geo: THREE.BufferGeometry; mesh: THREE.Mesh; sm: SliceMesh };

export async function buildSlice(base: string, headBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  void headBase;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const fileCache = new Map<string, Promise<{ name: string; geo: THREE.BufferGeometry }[]>>();
  const loadFile = (f: string) => {
    let p = fileCache.get(f);
    if (!p) {
      p = loader.loadAsync(`${base}/${f}.glb`).then((g) => {
        g.scene.updateMatrixWorld(true);
        const out: { name: string; geo: THREE.BufferGeometry }[] = [];
        g.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) out.push({ name: (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, ''), geo: bakeWorld(o.geometry, o.matrixWorld) });
        });
        return out;
      }).catch(() => []);
      fileCache.set(f, p);
    }
    return p;
  };

  const root = new THREE.Group();
  const model = new THREE.Group(); // body coordinates, scaled and shifted so the region fills the same space
  root.add(model);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  // the region's pieces, loaded when the region is first shown
  const loaded = new Map<string, { pieces: Piece[]; skins: SliceMesh[]; skinMeshes: THREE.Mesh[] }>();
  const mats = new Map<Tissue, THREE.MeshStandardMaterial>();
  const matFor = (t: Tissue) => {
    let m = mats.get(t);
    if (!m) { m = new THREE.MeshStandardMaterial({ color: COLOR[t], roughness: 0.65, side: THREE.DoubleSide }); mats.set(t, m); }
    return m.clone();
  };
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77f, roughness: 0.8, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
  const toSM = (name: string, tissue: Tissue, g: THREE.BufferGeometry): SliceMesh => {
    const p = g.getAttribute('position');
    const pos = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
    const ix = g.getIndex();
    const idx = ix ? Uint32Array.from(ix.array as ArrayLike<number>) : Uint32Array.from({ length: p.count }, (_, i) => i);
    return { name, tissue, pos, idx };
  };
  const mirror = (g: THREE.BufferGeometry) => {
    const h = g.clone();
    h.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    const ix = h.getIndex();
    if (ix) { const a = ix.array as unknown as number[]; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } }
    h.computeVertexNormals();
    return h;
  };
  async function loadRegion(key: string) {
    let r = loaded.get(key);
    if (r) return r;
    const R = SREGIONS[key];
    const c = V(...R.centre), half = R.fov * 0.75;
    const near = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox();
      const b = g.boundingBox!;
      return b.max.x > c.x - half && b.min.x < c.x + half && b.max.y > c.y - half && b.min.y < c.y + half && b.max.z > c.z - half && b.min.z < c.z + half;
    };
    const pieces: Piece[] = [];
    const seen = new Set<string>();
    const lists = await Promise.all(R.files.map((f) => loadFile(f.f).then((l) => ({ f, l }))));
    for (const { f, l } of lists) {
      for (const { name, geo } of l) {
        if (f.keep && !f.keep.test(name)) continue;
        const t = tissueOf(f.f, name);
        if (!t) continue;
        const add = (g: THREE.BufferGeometry, side: string) => {
          if (!near(g)) return;
          g.computeBoundingBox();
          const cx = (g.boundingBox!.min.x + g.boundingBox!.max.x) / 2;
          const nm = name.replace(/ \((left|right)\)$/, '') + (side || (Math.abs(cx) > 0.02 ? (cx < 0 ? ' (right)' : ' (left)') : ''));
          const key2 = `${nm}|${cx.toFixed(2)}`;
          if (seen.has(key2)) return; // the same structure in two region files
          seen.add(key2);
          const m = new THREE.Mesh(g, matFor(t));
          m.name = nm;
          model.add(m);
          const sm = toSM(nm, t, g);
          if (/ventricle|Eyeball/i.test(nm)) sm.solid = true; // drawn as a shell: fill its inside
          pieces.push({ name: nm, tissue: t, geo: g, mesh: m, sm });
        };
        add(geo, f.mirror ? ' (right)' : '');
        if (f.mirror) add(mirror(geo), ' (left)');
      }
    }
    // the skin: every region file's skin near the region (the inside of the skin that nothing fills is fat)
    const skinFiles = [...new Set(R.files.map((f) => f.f.split('/').slice(0, -1).join('/')))].filter((d) => !d.endsWith('v4/brain')).map((d) => `${d}/skin`);
    const skins: SliceMesh[] = [];
    const skinMeshes: THREE.Mesh[] = [];
    for (const f of skinFiles) {
      const mirrorIt = R.files.some((x) => x.f.startsWith(f.replace(/\/skin$/, '')) && x.mirror);
      for (const { geo } of await loadFile(f)) {
        for (const g of mirrorIt ? [geo, mirror(geo)] : [geo]) {
          if (!near(g)) continue;
          skins.push(toSM('Skin', 'fat', g));
          const m = new THREE.Mesh(g, skinMat);
          m.renderOrder = 4;
          model.add(m);
          skinMeshes.push(m);
        }
      }
    }
    r = { pieces, skins, skinMeshes };
    loaded.set(key, r);
    return r;
  }

  // abnormal pieces drawn into the model (ellipsoids of fluid or disc), made when needed
  const extra = new Map<string, Piece>();
  const blob = (key: string, name: string, tissue: Tissue, at: THREE.Vector3, size: THREE.Vector3, rot = new THREE.Euler(), onlyOver?: Tissue[], over?: boolean) => {
    let p = extra.get(key);
    if (!p) {
      const g = new THREE.SphereGeometry(1, 28, 18);
      g.applyMatrix4(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(rot), size));
      const m = new THREE.Mesh(g, matFor(tissue));
      m.name = name;
      model.add(m);
      p = { name, tissue, geo: g, mesh: m, sm: { ...toSM(name, tissue, g), onlyOver, over } };
      extra.set(key, p);
    }
    return p;
  };

  // ----- the cut, the slice on the cut face and the viewing box -----
  const sliceMat = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: true });
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sliceMat);
  slab.renderOrder = 8;
  model.add(slab);
  const viewBox = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x05080d }));
  frame.position.z = -0.002;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }));
  viewBox.add(frame, screen);
  root.add(viewBox);
  const tUp = tag('#0f172a', 'name'), tDown = tag('#0f172a', 'name'), tLeft = tag('#0f172a', 'name'), tRight = tag('#0f172a', 'name');
  const tTitle = tag('#0f172a', 'tag'), tFind = tag('#b91c1c', 'tag'), tPlane = tag('#7c3aed', 'tag');
  const pickTag = nameTag('#f97316');
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const t of [tUp, tDown, tLeft, tRight, tTitle, tFind, tPlane]) { root.add(t.object); labels.push(t.object); }
  root.add(pickTag.object);
  labels.push(pickTag.object);
  for (const t of names) { root.add(t.object); labels.push(t.object); }

  let current: { key: string; pieces: Piece[]; skins: SliceMesh[]; skinMeshes: THREE.Mesh[] } | undefined;
  let sl: Slice | undefined;
  let plane: SlicePlane | undefined;
  let slPieces: Piece[] = [];
  let picked: Piece | undefined;
  let tappedCsf = false;
  let tappedWhite = false;
  let out: Readout[] = [];
  let tex: THREE.DataTexture | undefined, slabTex: THREE.DataTexture | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;

  const AX: Record<string, { n: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; label: string; letters: [string, string, string, string]; how: string }> = {
    // a: picture right, b: picture up; letters: up, down, left, right
    axial: { n: V(0, 1, 0), a: V(1, 0, 0), b: V(0, 0, 1), label: 'Axial (across the body)', letters: ['A (front)', 'P (back)', 'R (patient\'s right)', 'L (patient\'s left)'], how: 'Seen from the feet: the patient\'s right is on your left and the front is at the top.' },
    coronal: { n: V(0, 0, 1), a: V(1, 0, 0), b: V(0, 1, 0), label: 'Coronal (front to back)', letters: ['S (head end)', 'I (foot end)', 'R (patient\'s right)', 'L (patient\'s left)'], how: 'Seen from the front: the patient\'s right is on your left.' },
    sagittal: { n: V(1, 0, 0), a: V(0, 0, -1), b: V(0, 1, 0), label: 'Sagittal (side to side)', letters: ['S (head end)', 'I (foot end)', 'A (front)', 'P (back)'], how: 'Seen from the side with the front on your left.' },
  };

  /** In the brain: the gyri are filled solid, so their outer 2.5 mm is taken as cortex (grey matter) and the rest as white
   *  matter; the space between the brain and the skull (and in the sulci) is cerebrospinal fluid. */
  function brainPost(s: Slice, px: number) {
    const N = s.N, n = N * N;
    const T = (t: Tissue) => TISSUES.indexOf(t);
    const brainSet = new Set([T('brain'), T('white'), T('grey'), T('infarct'), T('plaque'), T('blood')]);
    const dist = new Float32Array(n).fill(Infinity);
    const q: number[] = [];
    for (let k = 0; k < n; k++) {
      if (!brainSet.has(s.tissue[k])) continue;
      const x = k % N, y = (k - x) / N;
      const edge = x === 0 || y === 0 || x === N - 1 || y === N - 1 || !brainSet.has(s.tissue[k - 1]) || !brainSet.has(s.tissue[k + 1]) || !brainSet.has(s.tissue[k - N]) || !brainSet.has(s.tissue[k + N]);
      if (edge) { dist[k] = 0; q.push(k); }
    }
    for (let i = 0; i < q.length; i++) {
      const k = q[i], x = k % N;
      for (const j of [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) {
        if (j < 0 || j >= n || !brainSet.has(s.tissue[j]) || dist[j] <= dist[k] + 1) continue;
        dist[j] = dist[k] + 1;
        q.push(j);
      }
    }
    const rim = 0.0025 / px;
    for (let k = 0; k < n; k++) if (s.tissue[k] === T('brain') && dist[k] > rim) s.tissue[k] = T('white');
    // the atlas has no piece for the deep white matter: empty places deep in the brain (more than 22 mm from the skull) are
    // taken as white matter; nearer the skull they are the sulci and the space round the brain (CSF, below)
    const bone = new Set([T('cortex'), T('marrow')]);
    const free = (k: number) => !brainSet.has(s.tissue[k]) && !bone.has(s.tissue[k]) && !(s.tissue[k] === T('fluid') && s.id[k] >= 0);
    const db = new Float32Array(n).fill(Infinity);
    const q3: number[] = [];
    for (let k = 0; k < n; k++) if (bone.has(s.tissue[k])) { db[k] = 0; q3.push(k); }
    for (let i = 0; i < q3.length; i++) {
      const k = q3[i], x = k % N;
      for (const j of [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) {
        if (j < 0 || j >= n || db[j] <= db[k] + 1) continue;
        db[j] = db[k] + 1;
        q3.push(j);
      }
    }
    const deep = 0.022 / px;
    for (let k = 0; k < n; k++) if (free(k) && db[k] > deep && db[k] !== Infinity && s.tissue[k] === T('fat')) { s.tissue[k] = T('white'); s.id[k] = -4; }
    // CSF: grow out from the brain through anything that is not bone, up to 9 mm
    const reach = 0.009 / px;
    const d2 = new Float32Array(n).fill(Infinity);
    const q2: number[] = [];
    for (let k = 0; k < n; k++) if (brainSet.has(s.tissue[k]) || s.tissue[k] === T('fluid')) { d2[k] = 0; q2.push(k); }
    const pass = new Set([T('fat'), T('outside'), T('sdh')]);
    for (let i = 0; i < q2.length; i++) {
      const k = q2[i], x = k % N;
      for (const j of [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) {
        if (j < 0 || j >= n || d2[j] <= d2[k] + 1 || d2[k] + 1 > reach || !pass.has(s.tissue[j])) continue;
        d2[j] = d2[k] + 1;
        q2.push(j);
      }
    }
    for (let k = 0; k < n; k++) if (d2[k] > 0 && d2[k] !== Infinity && s.tissue[k] === T('fat')) { s.tissue[k] = T('fluid'); s.id[k] = -3; }
  }

  /** stage 98: where the finding is (model frame), so its label can point at it on the slice */
  let findPt: THREE.Vector3 | undefined;
  let findAll: THREE.Vector3[] = []; // several places (MS plaques): the one nearest the slice is pointed at
  const boxC = (p?: Piece) => { if (!p) return undefined; p.geo.computeBoundingBox(); return p.geo.boundingBox!.getCenter(V()); };
  function findings(key: string, f: string, pieces: Piece[]): Piece[] {
    // structures changed or added for the finding
    const list = pieces.map((p) => ({ ...p }));
    findPt = undefined;
    findAll = [];
    const R = SREGIONS[key];
    if (key === 'knee' && f === 'effusion') {
      findPt = V(-0.085, 0.49, 0.012);
      list.push(blob('eff1', 'Joint fluid (suprapatellar recess)', 'fluid', V(-0.085, 0.49, 0.012), V(0.024, 0.032, 0.007)));
      list.push(blob('eff2', 'Joint fluid', 'fluid', V(-0.085, 0.452, -0.002), V(0.03, 0.01, 0.012)));
    }
    if (key === 'knee' && f === 'acl-tear') {
      // stage 98: the torn ligament swollen and bright on T2 (oedema) with a fluid-filled gap across its middle. Before, it
      // was turned to fluid, which ranks below the ligaments and capsule round it, so nothing changed on any slice.
      const notBone: Tissue[] = ['tendon', 'fat', 'fluid', 'cartilage', 'muscle', 'oedema', 'nerve', 'vein', 'artery'];
      for (const p of list) if (/Anterior cruciate/.test(p.name)) {
        p.tissue = 'oedema';
        p.sm = { ...p.sm, tissue: 'oedema', over: true, onlyOver: notBone };
        p.geo.computeBoundingBox();
        const c = p.geo.boundingBox!.getCenter(V());
        findPt = c.clone();
        list.push(blob('aclgap', 'Gap in the torn ligament (fluid)', 'fluid', c, V(0.006, 0.003, 0.006), new THREE.Euler(0.6, 0, 0), notBone, true));
      }
    }
    if (key === 'knee' && f === 'meniscus-tear') {
      const m = pieces.find((p) => /Medial meniscus/.test(p.name));
      if (m) {
        m.geo.computeBoundingBox();
        const b = m.geo.boundingBox!;
        // stage 98: drawn on top of the meniscus (fluid ranks below it, so the tear never showed) and a little thicker
        findPt = V((b.min.x + b.max.x) / 2 + 0.004, (b.min.y + b.max.y) / 2, b.min.z + 0.008);
        list.push(blob('mtear', 'Tear (fluid in the meniscus)', 'fluid', findPt.clone(), V(0.011, 0.0018, 0.007), new THREE.Euler(0.35, 0, 0), undefined, true));
      }
    }
    if (key === 'lumbar' && f === 'disc-herniation') {
      const d = pieces.find((p) => /disc L4-L5/.test(p.name));
      if (d) {
        d.geo.computeBoundingBox();
        const b = d.geo.boundingBox!;
        // stage 98: 5 mm right of the midline and 11 mm wide, so the midline sagittal slice cuts through it (before it
        // ended exactly at the midline and that slice missed it)
        findPt = V(-0.005, (b.min.y + b.max.y) / 2, b.min.z + 0.001);
        list.push(blob('hern', 'Herniated disc (nucleus pushed out)', 'disc', findPt.clone(), V(0.011, 0.007, 0.008)));
      }
    }
    if (key === 'lumbar' && f === 'black-disc') for (const p of list) if (/disc L4-L5/.test(p.name)) {
      findPt = boxC(p); p.tissue = 'tendon'; p.sm = { ...p.sm, tissue: 'tendon' }; }
    if (key === 'chest' && f === 'consolidation') for (const p of list) if (/Inferior lobe of right lung/.test(p.name)) {
      // stage 98: drawn on top of the air of the lung, which otherwise covers it (no change showed on any slice)
      findPt = boxC(p); p.tissue = 'organ'; p.sm = { ...p.sm, tissue: 'organ', over: true, onlyOver: ['air'] }; }
    if (key === 'brain' && f !== 'normal') {
      const cen = (re: RegExp) => {
        const p = pieces.find((q) => re.test(q.name));
        if (!p) return V(0, 1.63, 0);
        p.geo.computeBoundingBox();
        return p.geo.boundingBox!.getCenter(V());
      };
      if (f === 'mca-infarct') findPt = V(0.05, 1.645, 0.0);
      if (f === 'ich') findPt = cen(/^Putamen \(right\)/).add(V(-0.004, 0, 0.002));
      if (f === 'edh') findPt = V(0.063, 1.625, 0.0);
      if (f === 'sdh') findPt = V(-0.068, 1.641, -0.008);
      if (f === 'mca-infarct') list.push(blob('mca', 'Infarct (left middle cerebral artery territory)', 'infarct', V(0.05, 1.645, 0.0), V(0.024, 0.032, 0.045), new THREE.Euler(0, 0, -0.3), ['brain', 'white', 'grey']));
      if (f === 'ich') list.push(blob('ich', 'Haematoma (right basal ganglia)', 'blood', cen(/^Putamen \(right\)/).add(V(-0.004, 0, 0.002)), V(0.013, 0.011, 0.016)));
      if (f === 'edh') list.push(blob('edh', 'Extradural haematoma (lens-shaped)', 'blood', V(0.063, 1.625, 0.0), V(0.009, 0.026, 0.034), new THREE.Euler(0, 0, 0), ['brain', 'white', 'grey', 'fat', 'fluid']));
      if (f === 'sdh') {
        // a shell over the brain's surface: up to 10 mm thick over the right side, thinning to nothing toward the left (a
        // crescent in any slice); it lies against the inside of the skull and presses on the cortex
        let p = extra.get('sdh');
        if (!p) {
          const c = V(0, 1.641, -0.008), R = V(0.064, 0.056, 0.086);
          const inner = new THREE.SphereGeometry(1, 48, 32);
          const outer = inner.clone();
          const pi = inner.getAttribute('position') as THREE.BufferAttribute, po = outer.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < pi.count; i++) {
            const d = V(pi.getX(i), pi.getY(i), pi.getZ(i));
            const t = 0.01 * Math.pow(Math.max(0, (-d.x - 0.15) / 0.85), 0.7) * (d.y > -0.55 ? 1 : 0);
            const q = V(d.x * R.x, d.y * R.y, d.z * R.z);
            pi.setXYZ(i, c.x + q.x, c.y + q.y, c.z + q.z);
            const qo = q.clone().addScaledVector(d, t);
            po.setXYZ(i, c.x + qo.x, c.y + qo.y, c.z + qo.z);
          }
          const ix = inner.getIndex()!.array as unknown as number[];
          for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
          const g = mergeTwo(outer, inner);
          const m = new THREE.Mesh(g, matFor('blood'));
          m.name = 'Subdural haematoma (crescent)';
          model.add(m);
          p = { name: m.name, tissue: 'blood', geo: g, mesh: m, sm: toSM(m.name, 'blood', g) };
          extra.set('sdh', p);
        }
        list.push(p);
      }
      if (f === 'ms') {
        const lv = cen(/^Lateral ventricle \(left\)/), rv = cen(/^Lateral ventricle \(right\)/);
        // ovals beside the bodies of the lateral ventricles, long axis at right angles to them (Dawson fingers)
        const spots: [THREE.Vector3, THREE.Vector3][] = [[lv.clone().add(V(0.013, 0.012, 0.014)), V(0.009, 0.007, 0.005)], [lv.clone().add(V(0.016, 0.006, -0.016)), V(0.009, 0.008, 0.005)], [rv.clone().add(V(-0.015, 0.008, 0.006)), V(0.009, 0.008, 0.005)], [rv.clone().add(V(-0.014, 0.004, -0.026)), V(0.008, 0.008, 0.005)], [lv.clone().add(V(0.028, 0.016, 0.032)), V(0.004, 0.005, 0.004)], [rv.clone().add(V(-0.026, 0.02, 0.016)), V(0.004, 0.005, 0.004)]];
        findPt = spots[0][0].clone();
        findAll = spots.map(([at]) => at.clone());
        spots.forEach(([at, sz], i) => list.push(blob(`ms${i}`, 'Demyelinating plaque', 'plaque', at, sz, new THREE.Euler(), ['brain', 'white', 'grey'])));
      }
    }
    if (key === 'thigh' && f === 'hamstring-strain') {
      const bf = pieces.find((p) => /Long head of biceps femoris/.test(p.name));
      if (bf) {
        bf.geo.computeBoundingBox();
        const c2 = bf.geo.boundingBox!.getCenter(V());
        findPt = V(c2.x, 0.6, c2.z);
        list.push(blob('ham', 'Oedema in the strained muscle', 'oedema', V(c2.x, 0.6, c2.z), V(0.018, 0.05, 0.016), new THREE.Euler(), ['muscle']));
        list.push(blob('ham2', 'Fluid at the muscle-tendon junction', 'fluid', V(c2.x - 0.004, 0.6, c2.z - 0.008), V(0.004, 0.03, 0.003), new THREE.Euler(), ['muscle', 'fat', 'oedema']));
      }
    }
    if (key === 'shoulder' && f === 'cuff-tear') {
      // stage 98: at the outer end of the model's own supraspinatus (where it inserts on the greater tubercle), drawn on
      // top of the tendon and muscle only. Before, a fixed point that lies above the deltoid in this model: the fluid
      // ranked below the tendon, so almost nothing showed, and drawn on top it floated outside the body.
      const sp = pieces.find((p) => /^Supraspinatus/.test(p.name));
      let at = V(-0.205, 1.408, -0.022);
      if (sp) {
        const pa = sp.geo.getAttribute('position');
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < pa.count; i++) pts.push(V().fromBufferAttribute(pa as THREE.BufferAttribute, i));
        const xo = Math.min(...pts.map((q) => q.x)); // the right shoulder: outward is -x
        const end = pts.filter((q) => q.x < xo + 0.015);
        at = end.reduce((a, q) => a.add(q), V()).multiplyScalar(1 / Math.max(1, end.length));
      }
      findPt = at.clone();
      list.push(blob('cuff', 'Tear (fluid in the supraspinatus tendon)', 'fluid', at, V(0.01, 0.007, 0.018), new THREE.Euler(), ['tendon', 'muscle'], true)); // about 2 cm front to back
    }
    void R;
    return list;
  }

  function update() {
    const key = str('region', 'knee');
    const R = SREGIONS[key] ?? SREGIONS.knee;
    const my = ++gen;
    clearTimeout(timer);
    const run = async () => {
      const reg = await loadRegion(key);
      if (my !== gen) return;
      if (current?.key !== key) picked = undefined;
      current = { key, ...reg };
      // only this region's pieces are shown
      for (const [k, v] of loaded) for (const m of [...v.pieces.map((p) => p.mesh), ...v.skinMeshes]) m.visible = k === key;
      const f = str(`find-${key}`, 'normal');
      for (const p of extra.values()) p.mesh.visible = false;
      const pieces = findings(key, f, reg.pieces);
      const extras = new Set([...extra.values()].map((e) => e.mesh));
      for (const p of pieces) if (extras.has(p.mesh)) p.mesh.visible = true;
      // place the model: the region centre at the origin, scaled to fill the same space
      const S = 0.5 / R.fov;
      model.scale.setScalar(S);
      model.position.copy(V(...R.centre)).multiplyScalar(-S);
      const pk = str(`plane-${key}`, R.plane) as 'axial' | 'sagittal' | 'coronal';
      const ax = AX[pk];
      const off = num('pos', R.start?.[pk] ?? 0) / 1000;
      const O = V(...R.centre).addScaledVector(ax.n, off);
      plane = { O, a: ax.a, b: ax.b, n: ax.n, size: R.fov, N: 256 };
      slPieces = pieces;
      sl = slice(plane, pieces.map((p) => p.sm), reg.skins, key === 'brain' ? 0.0022 : 0.0016, key === 'brain' ? brainPost : undefined);
      // 3D: open the region on the camera's side of the cut, and show the region's box only
      const camModel = model.worldToLocal(root.localToWorld(V(...SLICE_CAM.position)));
      const side = Math.sign(camModel.clone().sub(O).dot(ax.n)) || 1;
      const keep = new THREE.Plane().setFromNormalAndCoplanarPoint(ax.n.clone().multiplyScalar(-side), O);
      const c = V(...R.centre), h = R.fov / 2;
      const boxPlanes = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)].map((nn) => new THREE.Plane().setFromNormalAndCoplanarPoint(nn.clone().negate(), c.clone().addScaledVector(nn, h)));
      // three.js clips in world space: carry the planes from the model's frame to the world
      model.updateMatrixWorld(true);
      const toW = (p: THREE.Plane) => p.clone().applyMatrix4(model.matrixWorld);
      const planesW = [toW(keep), ...boxPlanes.map(toW)];
      for (const p of [...reg.pieces, ...extra.values()]) {
        const m = p.mesh.material as THREE.MeshStandardMaterial;
        m.clippingPlanes = planesW;
        m.emissive?.set(p === picked || (picked && p.name === picked.name) ? 0xf97316 : 0x000000);
        m.color.set(COLOR[(pieces.find((q) => q.mesh === p.mesh) ?? p).tissue]);
      }
      for (const m of reg.skinMeshes) { (m.material as THREE.Material).clippingPlanes = planesW; m.visible = bool('skin', true); }
      paint(R, ax, pk, f);
      out = [
        { label: 'Region and plane', value: `${R.label}: ${ax.label}` },
        { label: 'How it is shown', value: ax.how },
        { label: 'Slice position', value: `${Math.round(off * 1000)} mm from the middle of the region` },
        { label: 'Contrast', value: CONTRAST[str('contrast', 't2')] ?? '' },
        ...(f !== 'normal' ? (bool('blind', false) ? [{ label: 'Finding', value: 'Notes hidden: look for what is not normal (compare the two sides, the tissues that should be dark or bright), then turn the notes back on to check.' }] : [{ label: 'Finding', value: R.findings[f] ?? '', tone: 'bad' as const }, { label: 'What to look for', value: SLOOK[f] ?? '' }]) : []),
        ...(key === 'brain' ? [{ label: 'Read a head scan in order', value: 'Blood (bright on CT: inside the brain, over it as a lens or a crescent, in the ventricles); cisterns and ventricles (size, symmetry); brain (grey-white boundary, swelling, midline shift); bone (fractures, in the bone window).' }] : []),
        ...(tappedWhite && !picked ? [{ label: 'You tapped', value: 'White matter (deep)' }] : []),
        ...(picked ? [{ label: 'You tapped', value: `${picked.name}: ${TNAME[(slPieces.find((p) => p.name === picked!.name) ?? picked).tissue]}` }] : tappedCsf ? [{ label: 'You tapped', value: 'Cerebrospinal fluid (round the brain and in the sulci)' }] : []),
        { label: 'What this is', value: 'A slice through the 3D model, filled tissue by tissue with typical greys; fat is what the model leaves empty inside the skin. A teaching model, not a patient scan.' },
      ];
      labelsFor(R, ax);
    };
    if (!sl) void run();
    else timer = setTimeout(() => void run(), 40);
  }

  function paint(R: SRegion, ax: (typeof AX)[string], pk: string, f: string) {
    if (!sl || !plane) return;
    const N = sl.N;
    const contrast = str('contrast', 't2');
    const rgba = new Uint8Array(N * N * 4);
    const pickIx = picked ? slPieces.findIndex((p) => p.name === picked!.name) : -1;
    const tint = (k: number): [number, number, number] | null => (pickIx >= 0 && sl!.id[k] === pickIx ? [255, 150, 40] : null);
    if (contrast === 'colour') {
      for (let k = 0; k < N * N; k++) {
        const t = TISSUES[sl.tissue[k]];
        const c = new THREE.Color(COLOR[t]);
        const tt = tint(k);
        rgba[k * 4] = tt ? tt[0] : c.r * 255; rgba[k * 4 + 1] = tt ? tt[1] : c.g * 255; rgba[k * 4 + 2] = tt ? tt[2] : c.b * 255;
        rgba[k * 4 + 3] = t === 'outside' ? 0 : 255;
      }
    } else sliceToRGBA(sl, contrast as Contrast, rgba, tint);
    // flip rows for the texture (rows run bottom to top)
    const flip = (src: Uint8Array, opaque: boolean) => {
      const d = new Uint8Array(N * N * 4);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const s = (y * N + x) * 4, t = ((N - 1 - y) * N + x) * 4;
        d[t] = src[s]; d[t + 1] = src[s + 1]; d[t + 2] = src[s + 2]; d[t + 3] = opaque ? 255 : src[s + 3];
        if (opaque && src[s + 3] === 0) { d[t] = d[t + 1] = d[t + 2] = 0; }
      }
      return d;
    };
    const mk = (data: Uint8Array) => {
      const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    tex?.dispose();
    slabTex?.dispose();
    tex = mk(flip(rgba, true));
    slabTex = mk(flip(rgba, false));
    const sm = screen.material as THREE.MeshBasicMaterial;
    sm.map = tex;
    sm.needsUpdate = true;
    const lm = slab.material as THREE.MeshBasicMaterial;
    lm.map = slabTex;
    lm.needsUpdate = true;
    // the slice on the cut face, exactly where it was taken (picture x along a, y along b)
    const { O, a, b, n } = plane;
    slab.matrix.makeBasis(a.clone().multiplyScalar(R.fov), b.clone().multiplyScalar(R.fov), n.clone().multiplyScalar(1)).setPosition(O.clone().addScaledVector(n, 0.0004 * Math.sign(1)));
    slab.matrixAutoUpdate = false;
    slab.visible = bool('slab', true);
    // the viewing box
    const only = str('show', 'room') === 'picture';
    const h = only ? 0.74 : 0.56;
    screen.scale.set(h, h, 1);
    frame.scale.set(h + 0.03, h + 0.03, 1);
    viewBox.position.copy(only ? V(SLICE_CAM.target[0] - 0.05, 0.03, 0.2) : V(0.64, -0.03, 0.0));
    viewBox.lookAt(V(...SLICE_CAM.position));
    viewBox.updateMatrixWorld(true);
    model.visible = !only;
    void ax; void pk; void f;
  }

  /** a point on the picture (0..1 across, 0..1 down) in the root's frame */
  const onBox = (u: number, v: number) => {
    const h = screen.scale.x;
    return viewBox.localToWorld(V((u - 0.5) * h, (0.5 - v) * h, 0.004)).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
  };

  function labelsFor(R: SRegion, ax: (typeof AX)[string]) {
    tUp.set(onBox(0.5, 0.0), ax.letters[0], true);
    tDown.set(onBox(0.5, 1.0), ax.letters[1], true);
    tLeft.set(onBox(0.0, 0.5), ax.letters[2], true);
    tRight.set(onBox(1.0, 0.5), ax.letters[3], true);
    const c = str('contrast', 't2');
    tTitle.set(onBox(0.08, 0.03), `${R.label}, ${ax.label.split(' (')[0].toLowerCase()}, ${CSHORT[c] ?? ''}`, true);
    const f = str(`find-${str('region', 'knee')}`, 'normal');
    // stage 98: the label points at the finding when it lies within 12 mm of the slice (else at the foot of the picture)
    let fu = 0.5, fv = 0.97;
    if (findPt && plane && !bool('blind', false)) {
      const pl = plane;
      const near = findAll.length ? findAll.reduce((a, q) => (Math.abs(q.clone().sub(pl.O).dot(pl.n)) < Math.abs(a.clone().sub(pl.O).dot(pl.n)) ? q : a)) : findPt;
      const d = near.clone().sub(plane.O);
      if (Math.abs(d.dot(plane.n)) < 0.012) {
        fu = THREE.MathUtils.clamp(d.dot(plane.a) / plane.size + 0.5, 0.03, 0.97);
        fv = THREE.MathUtils.clamp(0.5 - d.dot(plane.b) / plane.size, 0.03, 0.97);
      }
    }
    tFind.set(onBox(fu, fv), f === 'normal' ? '' : bool('blind', false) ? 'What do you see?' : R.findings[f] ?? '', f !== 'normal');
    const only = str('show', 'room') === 'picture';
    // the cut in 3D
    if (plane && !only) {
      const corner = plane.O.clone().addScaledVector(plane.a, R.fov / 2).addScaledVector(plane.b, R.fov / 2);
      tPlane.set(model.localToWorld(corner.clone()).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert()), 'The slice, on the cut face', true);
    } else tPlane.set(V(), '', false);
    // names of the largest structures in the slice
    for (const t of names) t.set(V(), '', false);
    if (sl && bool('names', true)) {
      const cnt = new Map<number, { n: number; x: number; y: number }>();
      for (let k = 0; k < sl.id.length; k++) {
        const i = sl.id[k];
        if (i < 0) continue;
        const e = cnt.get(i) ?? { n: 0, x: 0, y: 0 };
        e.n++; e.x += k % sl.N; e.y += Math.floor(k / sl.N);
        cnt.set(i, e);
      }
      const top = [...cnt.entries()].sort((p, q) => q[1].n - p[1].n);
      const used = new Set<string>();
      let j = 0;
      for (const [i, e] of top) {
        if (j >= names.length) break;
        const nm = slPieces[i].name.replace(/ \((right|left)\)$/, '');
        if (used.has(nm) || e.n < 20) continue;
        used.add(nm);
        names[j++].set(onBox(e.x / e.n / sl.N, e.y / e.n / sl.N), slPieces[i].name, true);
      }
    }
    if (picked && sl) {
      const i = slPieces.findIndex((p) => p.name === picked!.name);
      let x = 0, y = 0, n = 0;
      for (let k = 0; k < sl.id.length; k++) if (sl.id[k] === i) { x += k % sl.N; y += Math.floor(k / sl.N); n++; }
      if (n) pickTag.set(onBox(x / n / sl.N, y / n / sl.N), picked.name, true);
      else pickTag.set(V(), '', false);
    } else pickTag.set(V(), '', false);
  }

  update();
  await new Promise<void>((res) => {
    const wait = () => (sl ? res() : setTimeout(wait, 30));
    wait();
  });

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      update();
    },
    readouts: () => out,
    pick(ray) {
      const hit = ray.intersectObject(screen, false)[0] ?? ray.intersectObject(slab, false)[0];
      if (hit?.uv && sl) {
        const x = Math.floor(hit.uv.x * sl.N), y = Math.floor((1 - hit.uv.y) * sl.N);
        const i = sl.id[y * sl.N + x];
        picked = i >= 0 ? slPieces[i] : undefined;
        tappedCsf = i === -3;
        tappedWhite = i === -4;
        update();
        return true;
      }
      if (current) {
        const h2 = ray.intersectObjects(current.pieces.filter((p) => p.mesh.visible).map((p) => p.mesh), false)[0];
        if (h2) { picked = current.pieces.find((p) => p.mesh === h2.object); update(); return true; }
      }
      return false;
    },
  };
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const pa = a.getAttribute('position'), pb = b.getAttribute('position');
  const pos = new Float32Array((pa.count + pb.count) * 3);
  for (let i = 0; i < pa.count; i++) pos.set([pa.getX(i), pa.getY(i), pa.getZ(i)], i * 3);
  for (let i = 0; i < pb.count; i++) pos.set([pb.getX(i), pb.getY(i), pb.getZ(i)], (pa.count + i) * 3);
  const ia = Array.from(a.getIndex()!.array as ArrayLike<number>), ib = Array.from(b.getIndex()!.array as ArrayLike<number>).map((x) => x + pa.count);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex([...ia, ...ib]);
  g.computeVertexNormals();
  return g;
}

const CONTRAST: Record<string, string> = {
  'ct-soft': 'CT, soft-tissue window: bone white, muscle and organs grey, fat dark grey, air black. Blood and fluid are a little darker than muscle without contrast medium.',
  'ct-bone': 'CT, bone window: cortical bone white with its marrow grey; all soft tissues look much the same. Used for fractures.',
  t1: 'MRI T1: fat and marrow bright; muscle grey; fluid dark; tendons, ligaments, menisci and cortical bone black. Good for anatomy and marrow.',
  t2: 'MRI T2: fluid bright (CSF, effusion, oedema, a healthy disc nucleus); fat fairly bright; muscle dark; tendons, ligaments, menisci and cortex black. Good for injury and inflammation.',
  'ct-brain': 'CT, brain window (narrow): grey matter a little brighter than white matter, CSF dark, acute blood bright white, an established infarct dark, bone white.',
  flair: 'MRI FLAIR: a T2 picture with free fluid (CSF) made dark, so bright lesions next to the ventricles and the cortex stand out (oedema, infarct, multiple sclerosis plaques).',
  dwi: 'MRI diffusion (DWI): almost everything dim; an acute infarct is bright within minutes to hours, before CT changes.',
  colour: 'Anatomy colours: each tissue in its own colour (bone cream, muscle red, tendon white, fat yellow, nerve yellow, artery red, vein blue, fluid light blue).',
};
const CSHORT: Record<string, string> = { 'ct-soft': 'CT soft tissue', 'ct-bone': 'CT bone', 'ct-brain': 'CT brain window', t1: 'MRI T1', t2: 'MRI T2', flair: 'MRI FLAIR', dwi: 'MRI diffusion', colour: 'anatomy colours' };
const SLOOK: Record<string, string> = {
  effusion: 'Bright fluid on T2 above the patella (the suprapatellar recess) and in the joint; grey on T1.',
  'acl-tear': 'On the sagittal T2 the ACL is not a dark straight band from the back of the femur to the front of the tibia: it is swollen and bright (fluid and oedema in a torn ligament).',
  'meniscus-tear': 'A bright line on T2 inside the dark posterior horn of the medial meniscus that reaches its surface: a tear.',
  'disc-herniation': 'The L4-L5 disc bulges out behind into the canal, to the right of the midline, indenting the bright CSF around the nerve roots on T2.',
  'black-disc': 'The L4-L5 disc is dark on T2 (it has lost water) while the healthy discs above are bright in the middle.',
  consolidation: 'The right lower lobe is soft-tissue grey instead of black air on CT: the alveoli are filled with fluid and pus.',
  'mca-infarct': 'A wedge of the left lateral cortex and white matter: dark on CT (after about 6 hours, with the grey-white boundary lost), bright on T2 and FLAIR, and bright on diffusion from the first hours.',
  ich: 'A rounded bright white mass on CT in the right basal ganglia (acute blood), with dark swelling round it; on MRI the appearance changes with the age of the blood.',
  edh: 'A lens-shaped (biconvex) collection between the skull and the brain on the left, bright on CT; it does not cross the suture lines; often with a skull fracture and an artery torn.',
  sdh: 'A crescent of blood along the right side of the brain, following its curve and crossing suture lines; it can press the brain and push the midline across.',
  ms: 'Small oval bright spots on T2 and FLAIR in the white matter next to the lateral ventricles, at right angles to them; dark on T1.',
  'hamstring-strain': 'Bright feathery oedema on T2 in the long head of biceps femoris, with fluid along the muscle-tendon junction.',
  'cuff-tear': 'A bright gap of fluid on T2 through the dark supraspinatus tendon near its insertion on the greater tuberosity.',
};
