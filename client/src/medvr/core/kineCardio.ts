// Heart, lungs, circulation and lymphatics (stage 77), on the atlas body (Z-Anatomy): the skeleton of the rig, the skin shells,
// the heart chambers and valve leaflets, the lung lobes, and the arteries and veins of the right limbs.
//   mode 'heart'  auscultation areas of the heart: each listening point is found on the bones (intercostal space, sternal border,
//                 midclavicular line) and put on the skin; the valve it is named after is shown under it, with the distance between.
//   mode 'lung'   auscultation points of the lungs (front, side, back): the lobe under each point is found by a line from the skin
//                 into the lung meshes; a pleural effusion or consolidation of the lower lobe changes what is heard.
//   mode 'exhr'   heart rate and blood pressure with exercise intensity: walking on a treadmill or a static hold.
//   mode 'rehab'  cardiac rehabilitation: phase, target zone by heart rate reserve and the warning signs to stop.
//   mode 'dvt'    deep vein thrombosis: the deep veins of the right leg, where a clot starts and spreads, and the Wells score;
//                 calf swelling is put on the skin and the calf girth is measured 10 cm below the tibial tuberosity.
//   mode 'abi'    ankle-brachial index: cuffs and Doppler probes on the right arm and ankle, a narrowing of the femoral artery
//                 or stiff arteries; the cuff width needed is worked out from the girth measured on the skin.
//   mode 'lymph'  lymphoedema and manual lymphatic drainage: node groups (drawn), watersheds (approximate), the swollen limb by
//                 stage and the order of the strokes (clear the nodes first, then stroke toward them).
// Drawn (Simplified, said on screen): lymph nodes, the soleal sinus, clots, cuffs, probes, the treadmill, mucus, the fluid of an
// effusion. Teaching values are listed on screen in each view.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout, ReadoutCurve } from './types';
import { applyDofs, bakeWorld, buildRig, gaitDofs, hull, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const cm1 = (m: number) => (m * 100).toFixed(1);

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
const vertsOf = (m?: THREE.Mesh | null) => {
  if (!m) return [] as THREE.Vector3[];
  const a = m.geometry.getAttribute('position');
  const o: THREE.Vector3[] = [];
  for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i));
  return o;
};
const avg = (ps: THREE.Vector3[]) => ps.reduce((q, p) => q.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
/** a mesh used only for measuring (never drawn): two-sided, because the atlas skin and lung shells are wound inward, so a
 * one-sided ray would skip the near surface and stop on the far one */
const PROBE_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const probeMesh = (g: THREE.BufferGeometry) => new THREE.Mesh(g, PROBE_MAT);
const mat = (c: number, o = 1, front = false) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: front ? THREE.FrontSide : THREE.DoubleSide });

// ---------- the listening areas ----------
export const HEART_SITES: Record<string, { label: string; land: string; valve: 'aortic' | 'pulmonary' | 'tricuspid' | 'mitral'; sound: string }> = {
  aortic: { label: 'Aortic area', land: 'right 2nd intercostal space at the sternal border', valve: 'aortic', sound: 'S2 is loudest at the base of the heart (aortic and pulmonary areas); the aortic part of S2 and aortic murmurs are heard best here.' },
  pulmonary: { label: 'Pulmonary area', land: 'left 2nd intercostal space at the sternal border', valve: 'pulmonary', sound: 'S2 is loudest at the base; the pulmonary part of S2 and pulmonary murmurs are heard best here.' },
  erb: { label: 'Erb\'s point', land: 'left 3rd intercostal space at the sternal border', valve: 'aortic', sound: 'Between the base and the apex: sounds from the aortic and pulmonary valves are often heard about equally here.' },
  tricuspid: { label: 'Tricuspid area', land: 'left 4th intercostal space at the lower sternal border', valve: 'tricuspid', sound: 'S1 is loudest toward the apex; tricuspid murmurs are heard best here (some sources give the 4th or 5th space).' },
  mitral: { label: 'Mitral area (apex)', land: 'left 5th intercostal space in the midclavicular line', valve: 'mitral', sound: 'S1 is loudest at the apex; mitral murmurs and the apex beat are found here.' },
};
const VALVES: Record<string, { name: string; mesh: RegExp }> = {
  aortic: { name: 'Aortic valve', mesh: /^(Left coronary|Right coronary|Non-coronary) leaflet$/ },
  pulmonary: { name: 'Pulmonary valve', mesh: /semilunar leaflet of pulmonary valve$/ },
  tricuspid: { name: 'Tricuspid valve', mesh: /leaflet of right atrioventricular valve$/ },
  mitral: { name: 'Mitral valve', mesh: /leaflet of left atrioventricular valve$/ },
};
export const LUNG_POINTS: Record<string, { label: string; land: string; face: 'front' | 'side' | 'back' }> = {
  apex: { label: 'Above the clavicle', land: 'just above the inner third of the clavicle (the lung apex)', face: 'front' },
  'ant-upper': { label: 'Front, upper', land: '2nd intercostal space in the midclavicular line', face: 'front' },
  'ant-mid': { label: 'Front, middle', land: '4th intercostal space in the midclavicular line', face: 'front' },
  lat: { label: 'Side', land: '6th intercostal space in the midaxillary line', face: 'side' },
  'back-upper': { label: 'Back, upper', land: 'beside the spine at the level of T3, between the spine and the shoulder blade', face: 'back' },
  'back-mid': { label: 'Back, middle', land: 'beside the spine at the level of T6, inside the shoulder blade', face: 'back' },
  'back-lower': { label: 'Back, lower', land: 'beside the spine at the level of T9, below the shoulder blade', face: 'back' },
};
const LOBE_WORD: Record<string, string> = {
  'Superior lobe of right lung': 'right upper lobe', 'Middle lobe of right lung': 'right middle lobe', 'Inferior lobe of right lung': 'right lower lobe',
  'Superior lobe of left lung': 'left upper lobe', 'Inferior lobe of left lung': 'left lower lobe',
};
const LOBE_COL: Record<string, number> = {
  'Superior lobe of right lung': 0x60a5fa, 'Middle lobe of right lung': 0xa78bfa, 'Inferior lobe of right lung': 0xf472b6,
  'Superior lobe of left lung': 0x60a5fa, 'Inferior lobe of left lung': 0xf472b6,
};
export const DVT_SITES: Record<string, { label: string; prox: boolean; text: string }> = {
  soleal: { label: 'Soleal sinus (a calf muscle vein)', prox: false, text: 'The venous sinuses inside the soleus are a common place for a clot to start (slow flow, especially when the calf is still). The soleal veins are not in the atlas: drawn.' },
  calf: { label: 'Posterior tibial and fibular veins (calf)', prox: false, text: 'The deep calf veins: most clots are found here first, often in the pockets behind the valves.' },
  pop: { label: 'Popliteal vein (behind the knee)', prox: true, text: 'A calf clot can spread up into the popliteal vein: from here upwards the clot is called proximal.' },
  fem: { label: 'Femoral vein (thigh)', prox: true, text: 'A proximal clot in the femoral vein: swelling of the calf and lower thigh.' },
  iliac: { label: 'External and common iliac veins (pelvis)', prox: true, text: 'An iliofemoral clot: the whole leg swells.' },
};
export const LYMPH_STAGES: Record<string, { label: string; swell: number; text: string }> = {
  '0': { label: 'Stage 0 (latent)', swell: 0, text: 'Lymph transport is already impaired but there is no swelling yet; it can stay like this for months or years.' },
  '1': { label: 'Stage I', swell: 0.006, text: 'Early swelling with fluid relatively rich in protein; it goes down when the limb is raised, and it may pit.' },
  '2': { label: 'Stage II', swell: 0.012, text: 'Raising the limb alone rarely reduces the swelling and it pits; late in this stage it may stop pitting as the tissue becomes fibrous.' },
  '3': { label: 'Stage III', swell: 0.02, text: 'Lymphostatic elephantiasis: pitting is absent and the skin changes (thickening, fat deposits, warty overgrowths).' },
};
const REHAB_SIGNS: Record<string, { label: string; text: string }> = {
  none: { label: 'None', text: '' },
  angina: { label: 'Chest pain (angina)', text: 'Moderate to severe angina: stop.' },
  sbpdrop: { label: 'Systolic pressure falls by more than 10 mmHg as the work rises', text: 'A fall in systolic pressure with rising work: stop and assess (with other signs of ischaemia it is an absolute reason).' },
  hyper: { label: 'Systolic over 250 or diastolic over 115 mmHg', text: 'A hypertensive response (systolic over 250 or diastolic over 115 mmHg): stop.' },
  dizzy: { label: 'Dizziness, unsteadiness or pallor', text: 'Nervous system symptoms (dizziness, near fainting, unsteadiness) or signs of poor perfusion (pallor, blue lips): stop.' },
  breath: { label: 'Severe breathlessness, wheeze or leg cramps', text: 'Fatigue, breathlessness, wheeze, leg cramps or claudication: slow down or stop.' },
};

export async function buildCardio(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'heart');
  const B = bases.base;
  const need = {
    organ: ['heart', 'lung', 'exhr', 'rehab'].includes(mode),
    thSkin: ['heart', 'lung', 'lymph'].includes(mode),
    abSkin: ['lymph'].includes(mode),
    ulSkin: ['abi', 'lymph', 'lung'].includes(mode), // in the lung view: the side of the chest under the arm
    llSkin: ['dvt', 'abi', 'lymph'].includes(mode),
    spSkin: mode === 'lung', // the skin of the back is its own piece in the atlas (spine region)
    llVein: mode === 'dvt', pvVein: mode === 'dvt', abVein: mode === 'dvt',
    thVess: ['heart', 'exhr', 'rehab'].includes(mode),
    llArt: mode === 'abi', ulArt: mode === 'abi',
  };
  const none = Promise.resolve([] as THREE.Mesh[]);
  const [parts, organ, thSkin, abSkin, ulSkin, llSkin, llVein, pvVein, abVein, thArt, thVein, llArt, ulArt, spSkin] = await Promise.all([
    loadParts(bases),
    need.organ ? loadAll(`${B}/thorax/organ.glb`) : none,
    need.thSkin ? loadAll(`${B}/thorax/skin.glb`) : none,
    need.abSkin ? loadAll(`${B}/abdomen/skin.glb`) : none,
    need.ulSkin ? loadAll(`${B}/upper-limb/skin.glb`) : none,
    need.llSkin ? loadAll(`${B}/lower-limb/skin.glb`) : none,
    need.llVein ? loadAll(`${B}/lower-limb/vein.glb`) : none,
    need.pvVein ? loadAll(`${B}/pelvis/vein.glb`) : none,
    need.abVein ? loadAll(`${B}/abdomen/vein.glb`) : none,
    need.thVess ? loadAll(`${B}/thorax/artery.glb`) : none,
    need.thVess ? loadAll(`${B}/thorax/vein.glb`) : none,
    need.llArt ? loadAll(`${B}/lower-limb/artery.glb`) : none,
    need.ulArt ? loadAll(`${B}/upper-limb/artery.glb`) : none,
    need.spSkin ? loadAll(`${B}/spine/skin.glb`) : none,
  ]);
  const rig: Rig = buildRig(parts);
  applyDofs(rig, newDofs());
  rig.root.updateMatrixWorld(true);
  const root = new THREE.Group();
  const holder = new THREE.Group(); // the body and everything drawn on it, in the atlas frame; turned or laid down as a whole
  root.add(holder);
  holder.add(rig.root);
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => holder.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => { const x = Number(values[k]); return values[k] === undefined || values[k] === '' || !Number.isFinite(x) ? d : x; };
  const str = (k: string, d: string) => (values[k] === undefined || values[k] === '' ? d : String(values[k]));
  const bool = (k: string, d = false) => (values[k] === undefined ? d : values[k] === true || values[k] === 'true');
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));

  // the bones, see-through
  const boneMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) boneMeshes.push(o as THREE.Mesh); });
  const faint = mat(0xe9dfc9, ['heart', 'lung'].includes(mode) ? 0.2 : 0.16);
  const ribMat = mat(0xe9dfc9, 0.42);
  for (const m of boneMeshes) m.material = ['heart', 'lung'].includes(mode) && /rib|sternum|Xiphoid|Manubrium|Clavicle/i.test(m.name) ? ribMat : faint;
  /** world (= atlas, at build) vertices of a rig bone found by name */
  const boneVerts = (re: RegExp) => {
    const o: THREE.Vector3[] = [];
    for (const m of boneMeshes) if (re.test(m.name)) { const a = m.geometry.getAttribute('position'); for (let i = 0; i < a.count; i += 2) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); }
    return o;
  };

  // skin shells: shown faintly; separate "probe" meshes (never in the scene, so in the atlas frame) for measuring
  const skinMat = mat(0xd6a283, 0.1, true);
  const skins: THREE.Mesh[] = [...thSkin, ...abSkin, ...ulSkin, ...llSkin, ...spSkin];
  const probes = new Map<THREE.Mesh, THREE.Mesh>();
  for (const s of skins) { probes.set(s, probeMesh(s.geometry)); s.material = skinMat; s.renderOrder = 2; add(s); }
  const ray = new THREE.Raycaster();
  const hitOn = (list: THREE.Mesh[], from: THREE.Vector3, dir: THREE.Vector3) => {
    ray.set(from, dir.clone().normalize());
    ray.far = 2;
    const h = ray.intersectObjects(list, false);
    return h.length ? h[0] : null;
  };
  // the atlas has the right arm only: in the lung view a mirror copy of its skin (never drawn) finds the left side of the chest
  const mirrorProbes: THREE.Mesh[] = mode === 'lung' ? ulSkin.map((u) => { const g = u.geometry.clone(); g.scale(-1, 1, 1); return probeMesh(g); }) : [];
  const skinProbes = () => [...probes.values(), ...mirrorProbes];
  /** the skin point met going from outside along dir (a unit vector pointing into the body) toward p */
  const onSkin = (p: THREE.Vector3, inward: THREE.Vector3, list = skinProbes()) => {
    const h = hitOn(list, p.clone().addScaledVector(inward, -0.4), inward);
    return h ? h.point.clone() : null;
  };

  // marks
  const names = Array.from({ length: 12 }, () => nameTag());
  for (const n of names) { add(n.object); labels.push(n.object); }
  const tags = Array.from({ length: 6 }, (_, i) => tag(['#334155', '#b91c1c', '#0f766e', '#7c3aed', '#b45309', '#1d4ed8'][i]));
  for (const t of tags) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 3 }, (_, i) => measureLine(['#7c3aed', '#0d9488', '#b45309'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const dots = Array.from({ length: 8 }, () => pointMark('#0f172a', 0.004));
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  const arrows = Array.from({ length: 16 }, (_, i) => forceArrow(i < 8 ? '#7c3aed' : '#0d9488', 0.0035, false));
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  const ghostArrows = Array.from({ length: 16 }, () => forceArrow('#a78bfa', 0.0028, true));
  for (const a of ghostArrows) { add(a.object, a.label); labels.push(a.label); }
  const extra: THREE.Object3D[] = []; // drawn parts hidden by hideAll
  const keep = <T extends THREE.Object3D>(o: T) => { extra.push(o); add(o); o.visible = false; return o; };
  function hideAll() {
    for (const n of names) n.set(V(), '', false);
    for (const t of tags) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const d of dots) d.set(V(), '', false);
    for (const a of [...arrows, ...ghostArrows]) a.set(V(), V(), '', false);
    for (const o of extra) o.visible = false;
  }

  // the organs and great vessels of the chest, carried with the thorax (as in the drainage view)
  const host = rig.level.T6;
  const at = (host.userData.at as THREE.Vector3 | undefined) ?? V();
  const organs = new Map<string, THREE.Mesh>();
  for (const m of [...organ, ...thArt, ...thVein]) {
    if (organs.has(m.name)) continue;
    const keepIt = /^(Right|Left) (atrium|ventricle)$|leaflet|lobe of (right|left) lung|^Trachea$|^(Right|Left) main bronchus$|^(Ascending aorta|Pulmonary trunk|Bifurcation of pulmonary trunk|Thoracic aorta|Brachiocephalic trunk|Superior vena cava|Inferior vena cava \(thoracic part\)|Right pulmonary artery|Left pulmonary artery)$/.test(m.name);
    if (!keepIt) continue;
    organs.set(m.name, m);
  }
  const organAtlas = new Map<string, THREE.Vector3[]>(); // atlas-frame vertices, kept for measuring
  for (const [nm, m] of organs) { organAtlas.set(nm, vertsOf(m)); m.position.copy(at).negate(); m.renderOrder = 5; host.add(m); }
  const organPt = (p: THREE.Vector3) => holder.worldToLocal(host.localToWorld(p.clone().sub(at)));
  const chamberMat = { r: mat(0x93c5fd, 0.55), l: mat(0xf87171, 0.55), rA: mat(0x93c5fd, 0.4), lA: mat(0xfca5a5, 0.4) };
  const valveMat = mat(0xf8fafc, 1), valveHot = mat(0xfacc15, 1), valveSel = mat(0x7c3aed, 1);
  const vesselMat = { a: mat(0xdc2626, 0.5), v: mat(0x2563eb, 0.5) };
  for (const [nm, m] of organs) {
    if (nm === 'Right ventricle') m.material = chamberMat.r;
    else if (nm === 'Left ventricle') m.material = chamberMat.l;
    else if (nm === 'Right atrium') m.material = chamberMat.rA;
    else if (nm === 'Left atrium') m.material = chamberMat.lA;
    else if (/leaflet/.test(nm)) { m.material = valveMat; m.renderOrder = 7; }
    else if (/vena cava|pulmonary artery|Pulmonary trunk|Bifurcation/.test(nm)) m.material = /vena/.test(nm) ? vesselMat.v : mat(0x60a5fa, 0.5);
    else if (/aorta|Brachiocephalic/.test(nm)) m.material = vesselMat.a;
    else if (/lobe of/.test(nm)) m.material = mat(LOBE_COL[nm] ?? 0xf3c1c1, 0.12);
    else m.material = mat(0xcbd5e1, 0.5);
    m.visible = mode === 'heart' ? !/lobe of|Trachea|bronchus/.test(nm) || /lobe of/.test(nm) : mode === 'lung' ? /lobe of|Trachea|bronchus/.test(nm) : !/lobe of|Trachea|bronchus/.test(nm);
  }
  // the heart beats about the centre of the ventricles (ventricles shrink in systole, atria in their own contraction)
  const ventC = avg([...(organAtlas.get('Left ventricle') ?? []), ...(organAtlas.get('Right ventricle') ?? [])].filter((_, i) => i % 7 === 0));
  const atrC = avg([...(organAtlas.get('Left atrium') ?? []), ...(organAtlas.get('Right atrium') ?? [])].filter((_, i) => i % 7 === 0));
  const squeeze = (nm: string, k: number, c: THREE.Vector3) => {
    const m = organs.get(nm);
    if (!m) return;
    // the mesh holds atlas points; in the host frame a point p sits at k p + (1 - k) c - at (scaled about c)
    m.scale.setScalar(k);
    m.position.copy(c.clone().multiplyScalar(1 - k)).sub(at);
  };
  function beatHeart(phi: number) {
    // systole: the ventricles contract from S1 (phi 0) to S2 (phi 0.36); the atria contract late in diastole (0.85 to 0.97)
    const sys = phi < 0.36 ? Math.sin((phi / 0.36) * Math.PI) : 0;
    const atr = phi > 0.85 && phi < 0.97 ? Math.sin(((phi - 0.85) / 0.12) * Math.PI) : 0;
    for (const nm of ['Left ventricle', 'Right ventricle']) squeeze(nm, 1 - 0.12 * sys, ventC);
    for (const nm of ['Left atrium', 'Right atrium']) squeeze(nm, 1 - 0.1 * atr, atrC);
    for (const [nm, m] of organs) if (/leaflet/.test(nm)) {
      const av = /atrioventricular/.test(nm);
      const flash = av ? phi < 0.07 : phi >= 0.34 && phi < 0.42;
      m.material = flash ? valveHot : valveMat;
    }
    return { sys, s1: phi < 0.07, s2: phi >= 0.34 && phi < 0.42 };
  }
  const valveCentre = (k: string) => avg([...organAtlas.entries()].filter(([n]) => VALVES[k].mesh.test(n)).flatMap(([, v]) => v));

  // ---------- chest landmarks found on the bones (atlas frame) ----------
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  const ribV = (n: number, side: 'right' | 'left') => boneVerts(new RegExp(`^(${ORD[n - 1].charAt(0).toUpperCase() + ORD[n - 1].slice(1)} rib|Costal cartilage of ${ORD[n - 1]} rib) \\(${side}\\)$`));
  const sternV = boneVerts(/^(Manubrium of sternum|Body of sternum|Xiphoid process)/);
  const clavL = boneVerts(/^Clavicle/).filter((p) => p.x > 0);
  const mcl = clavL.length ? (Math.min(...clavL.map((p) => p.x)) + Math.max(...clavL.map((p) => p.x))) / 2 : 0.083;
  const sternEdge = (y: number) => { const ps = sternV.filter((p) => Math.abs(p.y - y) < 0.012); return ps.length ? Math.max(...ps.map((p) => Math.abs(p.x))) : 0.025; };
  function spaceY(n: number, x: number) {
    const side = x < 0 ? 'right' : 'left';
    const near = (ps: THREE.Vector3[]) => { let w = 0.004; let q: THREE.Vector3[] = []; while (q.length < 4 && w < 0.03) { q = ps.filter((p) => Math.abs(p.x - x) < w && p.z > 0.0); w += 0.003; } return q; };
    const a = near(ribV(n, side)), b = near(ribV(n + 1, side));
    if (!a.length || !b.length) return null;
    // the front surface only: the points of each rib nearest the front at this x
    const za = Math.max(...a.map((p) => p.z)), zb = Math.max(...b.map((p) => p.z));
    const fa = a.filter((p) => p.z > za - 0.012), fb = b.filter((p) => p.z > zb - 0.012);
    return { y: (Math.min(...fa.map((p) => p.y)) + Math.max(...fb.map((p) => p.y))) / 2, z: Math.max(za, zb) };
  }
  const IN = V(0, 0, -1);
  const heartSite = (k: string) => {
    const sp: Record<string, [number, number]> = { aortic: [2, -1], pulmonary: [2, 1], erb: [3, 1], tricuspid: [4, 1], mitral: [5, 1] };
    const [n, s] = sp[k];
    const y0 = (() => { const r = spaceY(n, s * 0.035); return r ? r.y : 1.3; })();
    const x = k === 'mitral' ? mcl : s * (sternEdge(y0) + 0.007);
    const q = spaceY(n, x);
    if (!q) return null;
    const p = V(x, q.y, q.z);
    return { bone: p, skin: onSkin(V(x, q.y, 0), IN) ?? p.clone().add(V(0, 0, 0.02)) };
  };

  // ---------- leg and arm: slice centres, swelling and girth ----------
  type Limb = { skin: THREE.Mesh; base: Float32Array; centres: Map<number, THREE.Vector2>; key: string };
  const sliceKey = (y: number) => Math.round(y * 100);
  function makeLimb(skin: THREE.Mesh | undefined, keepV: (p: THREE.Vector3) => boolean): Limb | null {
    if (!skin) return null;
    const a = skin.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new Float32Array(a.array as ArrayLike<number>);
    const acc = new Map<number, { x: number; z: number; n: number }>();
    for (let i = 0; i < a.count; i++) {
      const p = V(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]);
      if (!keepV(p)) continue;
      const k = sliceKey(p.y);
      const e = acc.get(k) ?? { x: 0, z: 0, n: 0 };
      e.x += p.x; e.z += p.z; e.n++;
      acc.set(k, e);
    }
    const centres = new Map<number, THREE.Vector2>();
    for (const [k, e] of acc) centres.set(k, new THREE.Vector2(e.x / e.n, e.z / e.n));
    return { skin, base, centres, key: '' };
  }
  /** push the skin out from each slice's centre by amt(y) metres (only points kept by keepV) */
  function swellLimb(L: Limb, amt: (y: number) => number, keepV: (p: THREE.Vector3) => boolean, key: string) {
    if (L.key === key) return;
    L.key = key;
    const a = L.skin.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i++) {
      const x = L.base[i * 3], y = L.base[i * 3 + 1], z = L.base[i * 3 + 2];
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
      const d = amt(y);
      if (d <= 0 || !keepV(V(x, y, z))) continue;
      const c = L.centres.get(sliceKey(y));
      if (!c) continue;
      const dx = x - c.x, dz = z - c.y, r = Math.hypot(dx, dz);
      if (r < 1e-4 || r > 0.12) continue;
      arr[i * 3] = x + (dx / r) * d; arr[i * 3 + 2] = z + (dz / r) * d;
    }
    a.needsUpdate = true;
    L.skin.geometry.computeVertexNormals();
    L.skin.geometry.computeBoundingSphere();
  }
  /** the girth of a limb at height y: the convex outline of its skin points within 4 mm of y (seen from above) */
  function girthAt(L: Limb, y: number, keepV: (p: THREE.Vector3) => boolean, swollen: boolean) {
    const a = L.skin.geometry.getAttribute('position') as THREE.BufferAttribute;
    const src = swollen ? (a.array as Float32Array) : L.base;
    const c = L.centres.get(sliceKey(y));
    const ring: THREE.Vector2[] = [];
    for (let i = 0; i < a.count; i++) {
      const yy = src[i * 3 + 1];
      if (Math.abs(yy - y) > 0.004) continue;
      const p = V(src[i * 3], yy, src[i * 3 + 2]);
      if (!keepV(L.base ? V(L.base[i * 3], L.base[i * 3 + 1], L.base[i * 3 + 2]) : p)) continue;
      if (c && Math.hypot(p.x - c.x, p.z - c.y) > 0.13) continue;
      ring.push(new THREE.Vector2(p.x, p.z));
    }
    if (ring.length < 5) return { len: 0, loop: [] as THREE.Vector3[] };
    const h = hull(ring);
    let len = 0;
    for (let i = 0; i < h.length; i++) len += h[i].distanceTo(h[(i + 1) % h.length]);
    return { len, loop: h.map((q) => V(q.x, y, q.y)) };
  }
  const loopLine = (color: number) => keep(new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })));
  const setLoop = (l: THREE.LineLoop, pts: THREE.Vector3[]) => { l.geometry.dispose(); l.geometry = new THREE.BufferGeometry().setFromPoints(pts); l.renderOrder = 12; l.visible = pts.length > 2; };
  const legKeep = (p: THREE.Vector3) => p.x < -0.004;
  const armKeep = (p: THREE.Vector3) => p.x < -0.12 || (p.x < -0.1 && p.y < 1.25);
  const leg = makeLimb(llSkin[0], legKeep);
  const arm = makeLimb(ulSkin[0], armKeep);
  if (leg) leg.skin.material = mat(0xd6a283, 0.14, true);
  if (arm) arm.skin.material = mat(0xd6a283, 0.14, true);

  // the right leg's landmarks
  const RL = rig.legs[0].side === -1 ? rig.legs[0] : rig.legs[1];
  const RA = rig.arms[0].side === -1 ? rig.arms[0] : rig.arms[1];
  const kneeW = wp(RL.shank), ankleW = wp(RL.foot), hipW = wp(RL.thigh);
  const shoulderW = wp(RA.arm), elbowW = wp(RA.fore), wristW = wp(RA.hand);
  const tibia = boneVerts(/^Tibia/).filter((p) => p.x < 0);
  const tubY = (() => { const top = tibia.filter((p) => p.y > kneeW.y - 0.1 && p.y < kneeW.y - 0.02); if (!top.length) return kneeW.y - 0.06; let b = top[0]; for (const p of top) if (p.z > b.z) b = p; return b.y; })();
  const tubP = (() => { const top = tibia.filter((p) => Math.abs(p.y - tubY) < 0.004); let b = top[0] ?? kneeW.clone(); for (const p of top) if (p.z > b.z) b = p; return b; })();
  const malTop = (() => { const lo = tibia.filter((p) => p.y < ankleW.y + 0.04); if (!lo.length) return ankleW.y + 0.01; let m = lo[0]; for (const p of lo) if (p.x > m.x) m = p; return m.y + 0.012; })();

  // ---------- vessels of the leg and arm ----------
  const vessel = new Map<string, THREE.Mesh>();
  for (const m of [...llVein, ...pvVein, ...abVein, ...llArt, ...ulArt]) {
    if (/\(left\)/.test(m.name) || vessel.has(m.name)) continue;
    vessel.set(m.name, m);
  }
  const deepVeinRe = /^(Femoral vein|Popliteal vein|Posterior tibial veins|Anterior tibial veins|Fibular veins|Deep femoral vein|External iliac vein \(right\)|Common iliac vein \(right\)|Inferior vena cava \(abdominal part\))$/;
  const superVeinRe = /^(Great saphenous vein|Small saphenous vein)$/;
  const legArtRe = /^(Femoral artery|Deep femoral artery|Popliteal artery|Posterior tibial artery|Anterior tibial artery|Dorsalis pedis artery|Fibular artery)$/;
  const armArtRe = /^(Axillary artery|Brachial artery|Radial artery|Ulnar artery|Deep brachial artery)$/;
  const veinMat = mat(0x1d4ed8, 0.95), supMat = mat(0x7dd3fc, 0.55), artMat = mat(0xdc2626, 0.95), stiffMat = mat(0xe5e7eb, 1);
  // below a narrowing: from red to dark red and fainter as the share of the diameter lost grows (a teaching colour for less flow)
  const belowMat = mat(0xdc2626, 0.95);
  const RED = new THREE.Color(0xdc2626), DARK = new THREE.Color(0x3f0d0d);
  for (const [nm, m] of vessel) {
    const show = mode === 'dvt' ? deepVeinRe.test(nm) || superVeinRe.test(nm) : mode === 'abi' ? legArtRe.test(nm) || armArtRe.test(nm) : false;
    if (!show) continue;
    m.material = deepVeinRe.test(nm) ? veinMat : superVeinRe.test(nm) ? supMat : artMat;
    m.renderOrder = 6;
    add(m);
  }
  /** the centre line of a vessel between two heights: the centre of its points in 1.5 cm steps */
  function centreLine(nm: string, y0: number, y1: number) {
    const v = vertsOf(vessel.get(nm)).filter((p) => p.y >= y0 && p.y <= y1);
    const bins = new Map<number, THREE.Vector3[]>();
    for (const p of v) { const k = Math.round(p.y / 0.015); const b = bins.get(k) ?? []; b.push(p); bins.set(k, b); }
    return [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([, ps]) => avg(ps));
  }
  const tubeMesh = (color: number, o = 1) => keep(new THREE.Mesh(new THREE.BufferGeometry(), mat(color, o)));
  const setTube = (t: THREE.Mesh, pts: THREE.Vector3[], r: number) => {
    if (pts.length < 2) { t.visible = false; return; }
    t.geometry.dispose();
    t.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 4), r, 10, false);
    t.visible = true;
  };
  const blob = (r: number, color: number, o = 1) => keep(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, o)));

  // ================================================================== heart ==================================================================
  const siteCache = new Map<string, { bone: THREE.Vector3; skin: THREE.Vector3 } | null>();
  const siteOf = (k: string) => { if (!siteCache.has(k)) siteCache.set(k, heartSite(k)); return siteCache.get(k)!; };
  const steth = keep(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 24), mat(0x7c3aed, 0.9)));
  const sitesDots = Object.keys(HEART_SITES).map(() => blob(0.0045, 0x334155, 0.95));
  function heart(r: Readout[], show: boolean) {
    const k = HEART_SITES[str('site', 'aortic')] ? str('site', 'aortic') : 'aortic';
    const S = HEART_SITES[k];
    const phi = tAnim !== undefined ? fract(tAnim / 1.4) : clamp(num('beat', 18), 0, 100) / 100;
    const B2 = beatHeart(phi);
    const vk = S.valve;
    for (const [nm, m] of organs) if (VALVES[vk].mesh.test(nm) && !(/leaflet/.test(nm) && (B2.s1 && /atrioventricular/.test(nm) || B2.s2 && !/atrioventricular/.test(nm)))) m.material = valveSel;
    Object.keys(HEART_SITES).forEach((kk, i) => {
      const s = siteOf(kk);
      if (!s) return;
      sitesDots[i].position.copy(s.skin);
      sitesDots[i].visible = kk !== k;
      names[i].set(s.skin, kk === k ? '' : HEART_SITES[kk].label, kk !== k);
    });
    const s = siteOf(k);
    const vc = valveCentre(vk);
    const vcW = organPt(vc);
    for (const [vk2, V2] of Object.entries(VALVES)) {
      const c = organPt(valveCentre(vk2));
      names[6 + Object.keys(VALVES).indexOf(vk2)].set(c, V2.name, true);
    }
    if (s) {
      steth.position.copy(s.skin).add(V(0, 0, 0.002));
      steth.rotation.set(Math.PI / 2, 0, 0);
      steth.visible = true;
      dots[0].set(s.skin, `${S.label}: ${S.land}`, true);
    }
    const proj = onSkin(V(vc.x, vc.y, 0), IN);
    const showProj = bool('valveLine', true);
    if (s && showProj && show) {
      meas[0].set(s.skin, vcW, `Listening point to the ${VALVES[vk].name.toLowerCase()}: ${Math.round(s.skin.distanceTo(vcW) * 1000)} mm`, true);
      if (proj) { dots[1].set(proj, `${VALVES[vk].name} seen through the chest wall`, true); meas[1].set(proj, vcW, `Depth: ${Math.round(proj.distanceTo(vcW) * 1000)} mm`, true); }
    }
    const phase = phi < 0.07 ? 'S1 ("lub"): the mitral and tricuspid valves close as the ventricles start to contract' : phi < 0.34 ? 'Systole: the ventricles contract; the aortic and pulmonary valves are open' : phi < 0.42 ? 'S2 ("dub"): the aortic and pulmonary valves close as the ventricles relax' : phi < 0.85 ? 'Diastole: the ventricles fill; the mitral and tricuspid valves are open' : 'Late diastole: the atria contract and top up the ventricles';
    tags[0].set(organPt(ventC).add(V(0.09, -0.07, 0.05)), B2.s1 ? 'S1: mitral and tricuspid close' : B2.s2 ? 'S2: aortic and pulmonary close' : '', B2.s1 || B2.s2);
    r.push({ label: 'Listening area', value: `${S.label}: ${S.land}` });
    r.push({ label: 'Valve named for this area', value: VALVES[vk].name });
    r.push({ label: 'What is heard best here', value: S.sound });
    if (s) {
      const d = vcW.distanceTo(s.skin);
      const dx = (vc.x - s.skin.x) * 1000, dy = (vc.y - s.skin.y) * 1000;
      r.push({ label: 'The valve under it (measured)', value: show ? `The ${VALVES[vk].name.toLowerCase()} lies ${Math.round(d * 1000)} mm from the listening point: ${Math.abs(Math.round(dx))} mm to the ${dx > 0 ? 'left' : 'right'}, ${Math.abs(Math.round(dy))} mm ${dy < 0 ? 'lower' : 'higher'} and deep behind the chest wall. A listening area is where the valve's sound is usually heard best, not the place directly over the valve.` : 'Reveal to see' });
    }
    if (proj) {
      const level = [2, 3, 4, 5, 6].map((n) => ({ n, q: spaceY(n, proj.x < 0 ? -0.035 : 0.035) })).filter((o) => o.q).map((o) => ({ n: o.n, y: o.q!.y }));
      let best = level[0];
      for (const l of level) if (Math.abs(l.y - proj.y) < Math.abs(best.y - proj.y)) best = l;
      const behind = Math.abs(proj.x) < sternEdge(proj.y) ? `behind the ${proj.x > 0.004 ? 'left half of the ' : proj.x < -0.004 ? 'right half of the ' : ''}sternum` : `${proj.x > 0 ? 'left' : 'right'} of the sternum`;
      r.push({ label: 'Where the valve lies on the chest wall', value: show ? `${behind}, at about the ${['', '', '2nd', '3rd', '4th', '5th', '6th'][best?.n ?? 3]} intercostal space (projected straight forward on this body).` : 'Reveal to see' });
    }
    r.push({ label: 'Heart cycle now', value: phase, curve: { title: 'Heart sounds through one beat', x: '% of the beat', y: 'sound', xMin: 0, xMax: 100, yMin: 0, yMax: 1, series: [{ label: 'S1 and S2', color: '#7c3aed', points: Array.from({ length: 101 }, (_, i) => [i, i < 7 ? 1 : i >= 34 && i < 42 ? 0.8 : 0] as [number, number]) }], at: [Math.round(phi * 100), B2.s1 ? 1 : B2.s2 ? 0.8 : 0], marks: [{ x: 3, label: 'S1' }, { x: 38, label: 'S2' }] } });
    r.push({ label: 'How to listen', value: 'Go through each area in turn with the diaphragm, then the bell, listening for S1, S2 and any extra sound or murmur (its timing, loudness and where it spreads). Some murmurs are louder with breathing out (left heart) or in (right heart).' });
    r.push({ label: 'Not shown', value: 'The sound itself, the anterior leaflet of the mitral valve and one tricuspid leaflet (not in the atlas), the pericardium and chest wall muscles, breasts and fat, which move the apex beat. The listening points are found on these bones; people differ.' });
  }

  // ================================================================== lungs ==================================================================
  const lobes = [...organs.entries()].filter(([n]) => /lobe of/.test(n));
  const lobeProbe = new Map<string, THREE.Mesh>(lobes.map(([n]) => [n, probeMesh(new THREE.BufferGeometry())]));
  for (const [n] of lobes) { const g = new THREE.BufferGeometry(); const src = organs.get(n)!.geometry; g.setAttribute('position', src.getAttribute('position')); if (src.index) g.setIndex(src.index); lobeProbe.get(n)!.geometry = g; lobeProbe.get(n)!.name = n; }
  // effusion fluid: a copy of each lower lobe with everything above a level pressed down to it (drawn)
  const fluid = { right: keep(new THREE.Mesh(new THREE.BufferGeometry(), mat(0xfacc15, 0.75))), left: keep(new THREE.Mesh(new THREE.BufferGeometry(), mat(0xfacc15, 0.75))) };
  fluid.right.renderOrder = fluid.left.renderOrder = 9;
  const fluidProbe = { right: probeMesh(new THREE.BufferGeometry()), left: probeMesh(new THREE.BufferGeometry()) };
  const fluidTop: Record<string, number> = {};
  for (const side of ['right', 'left'] as const) {
    const lobe = organs.get(`Inferior lobe of ${side} lung`);
    if (!lobe) continue;
    const pv = organAtlas.get(lobe.name)!;
    const lo = Math.min(...pv.map((p) => p.y)), hi = Math.max(...pv.map((p) => p.y));
    const top = lo + 0.3 * (hi - lo);
    fluidTop[side] = top;
    const g = lobe.geometry.clone();
    const a = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > top) a.setY(i, top);
    // a thin layer outside the lung: pushed 4 mm outward from the lobe's middle
    const c = avg(pv);
    for (let i = 0; i < a.count; i++) { const dx = a.getX(i) - c.x, dz = a.getZ(i) - c.z, r = Math.hypot(dx, dz) || 1; a.setX(i, a.getX(i) + (dx / r) * 0.004); a.setZ(i, a.getZ(i) + (dz / r) * 0.004); }
    a.needsUpdate = true;
    g.computeVertexNormals();
    fluid[side].geometry = g;
    fluidProbe[side].geometry = g;
  }
  const lobeMats = new Map<string, THREE.Material>(lobes.map(([n]) => [n, mat(LOBE_COL[n] ?? 0xf3c1c1, 0.28)]));
  const lobeSel = new Map<string, THREE.Material>(lobes.map(([n]) => [n, mat(LOBE_COL[n] ?? 0xf3c1c1, 0.6)]));
  const consolMat = mat(0x7f1d1d, 0.8);
  const lungCache = new Map<string, { skin: THREE.Vector3; inward: THREE.Vector3 } | null>();
  function lungPoint(k: string, s: -1 | 1) {
    const key = `${k}${s}`;
    if (lungCache.has(key)) return lungCache.get(key)!;
    let res: { skin: THREE.Vector3; inward: THREE.Vector3 } | null = null;
    const vertY = (lv: string) => { const v = boneVerts(new RegExp(`^Vertebra ${lv}$`)); return v.length ? avg(v).y : wp(rig.level[lv as 'T3']).y; };
    if (k === 'apex') {
      const cl = boneVerts(/^Clavicle/).filter((p) => p.x * s > 0);
      const inner = cl.filter((p) => Math.abs(p.x) < 0.06);
      const top = inner.length ? Math.max(...inner.map((p) => p.y)) : 1.42;
      const x = s * 0.045;
      const sk = onSkin(V(x, top + 0.025, 0), IN);
      if (sk) res = { skin: sk, inward: V(0, -0.35, -1).normalize() };
    } else if (k === 'ant-upper' || k === 'ant-mid') {
      const q = spaceY(k === 'ant-upper' ? 2 : 4, s * mcl);
      const sk = q ? onSkin(V(s * mcl, q.y, 0), IN) : null;
      if (sk) res = { skin: sk, inward: IN.clone() };
    } else if (k === 'lat') {
      const r6 = ribV(6, s < 0 ? 'right' : 'left'), r7 = ribV(7, s < 0 ? 'right' : 'left');
      const xm = (ps: THREE.Vector3[]) => Math.max(...ps.map((p) => p.x * s));
      const side6 = r6.filter((p) => p.x * s > xm(r6) - 0.01), side7 = r7.filter((p) => p.x * s > xm(r7) - 0.01);
      if (side6.length && side7.length) {
        const y = (Math.min(...side6.map((p) => p.y)) + Math.max(...side7.map((p) => p.y))) / 2;
        const z = avg(side6).z;
        const inward = V(-s, 0, 0);
        // the arm hangs down over this point here (in practice it is raised): measure on the chest skin only, moving a
        // little forward from the line of the ribs' outer edge if the chest skin has a gap under the arm
        const chest = [...thSkin, ...spSkin].map((m) => probes.get(m)!).filter(Boolean);
        let sk: THREE.Vector3 | null = null;
        for (const dz of [0, 0.01, 0.02, 0.03, 0.04]) { sk = onSkin(V(0, y, z + dz), inward, chest); if (sk) break; }
        if (sk) res = { skin: sk, inward };
      }
    } else {
      const lv = k === 'back-upper' ? 'T3' : k === 'back-mid' ? 'T6' : 'T9';
      const dx = k === 'back-upper' ? 0.045 : k === 'back-mid' ? 0.055 : 0.06;
      const y = vertY(lv);
      const sk = onSkin(V(s * dx, y, 0), V(0, 0, 1));
      if (sk) res = { skin: sk, inward: V(s * 0.15, 0, 1).normalize() };
    }
    lungCache.set(key, res);
    return res;
  }
  function lung(r: Readout[], show: boolean) {
    const k = LUNG_POINTS[str('point', 'ant-mid')] ? str('point', 'ant-mid') : 'ant-mid';
    const P = LUNG_POINTS[k];
    const sd = str('side', 'right') === 'left' ? 'left' : 'right';
    const s: -1 | 1 = sd === 'right' ? -1 : 1;
    const finding = str('finding', 'normal');
    const L = lungPoint(k, s);
    // turn the body so the point faces the camera
    const turn = P.face === 'front' ? 0 : P.face === 'back' ? Math.PI : (s < 0 ? Math.PI / 2 : -Math.PI / 2);
    holder.rotation.set(0, turn, 0);
    holder.updateMatrixWorld(true);
    const consolSide = finding === 'consol' ? sd : '';
    for (const [n, m] of lobes) m.material = consolSide && n === `Inferior lobe of ${consolSide} lung` ? consolMat : lobeMats.get(n)!;
    if (finding === 'effusion') fluid[sd].visible = true;
    r.push({ label: 'Listening point', value: `${P.label}, ${sd} side: ${P.land}` });
    if (!L) { r.push({ label: 'Note', value: 'This point could not be found on the skin.' }); return; }
    // what lies under the point: a line from the skin inward
    const probes2 = [...lobeProbe.values()];
    const hitsLobe = hitOn(probes2, L.skin.clone().addScaledVector(L.inward, -0.002), L.inward);
    const hitFluid = finding === 'effusion' ? hitOn([fluidProbe[sd]], L.skin.clone().addScaledVector(L.inward, -0.002), L.inward) : null;
    const lobeName = hitsLobe ? (hitsLobe.object.name as string) : '';
    const lobe = lobeName ? LOBE_WORD[lobeName] : '';
    if (lobeName && !(consolSide && lobeName === `Inferior lobe of ${consolSide} lung`)) organs.get(lobeName)!.material = lobeSel.get(lobeName)!;
    steth.position.copy(L.skin).addScaledVector(L.inward, -0.002);
    steth.quaternion.setFromUnitVectors(V(0, 1, 0), L.inward.clone().negate());
    steth.visible = true;
    dots[0].set(L.skin, `${P.label} (${sd})`, true);
    const first = hitFluid && (!hitsLobe || hitFluid.distance <= hitsLobe.distance + 0.002) ? hitFluid : hitsLobe;
    if (first && show) meas[0].set(L.skin, first.point.clone(), `${first === hitFluid ? 'Fluid' : cap1(lobe)}: ${Math.round(first.distance * 1000)} mm under the skin`, true);
    for (const [n] of lobes) {
      const pv = organAtlas.get(n)!;
      const c = avg(pv.filter((_, i) => i % 9 === 0));
      const sideOk = (c.x < 0) === (s < 0);
      const out = c.clone().add(V(0, 0, P.face === 'back' ? -0.07 : 0.07));
      names[[...lobeProbe.keys()].indexOf(n)].set(out, cap1(LOBE_WORD[n]), sideOk);
    }
    if (finding === 'effusion' && fluidTop[sd] !== undefined) names[6].set(V(s * 0.09, fluidTop[sd] - 0.02, P.face === 'back' ? -0.08 : 0.06), 'Pleural effusion: fluid at the base (drawn)', true);
    if (finding === 'consol') names[7].set(V(s * 0.08, 1.24, P.face === 'back' ? -0.08 : 0.07), `Consolidation of the ${sd} lower lobe (drawn)`, true);
    const fluidHere = !!hitFluid && (!hitsLobe || hitFluid.distance <= hitsLobe.distance + 0.002);
    const nearTop = finding === 'effusion' && !fluidHere && lobeName === `Inferior lobe of ${sd} lung` && L.skin.y < (fluidTop[sd] ?? 0) + 0.04;
    const consolHere = !!consolSide && lobeName === `Inferior lobe of ${consolSide} lung`;
    const heard = !first ? 'No lung under this point on this body: the line from the skin misses the lung (below its border or over the heart).'
      : fluidHere ? 'Breath sounds quiet or absent over the fluid, and the note is dull when tapped.'
        : nearTop ? 'Just above the fluid: breath sounds may sound bronchial (hollow), with egophony; lower down they fade out.'
          : consolHere ? 'Bronchial breath sounds (hollow, like over the trachea), often with crackles; the note is dull when tapped.'
            : 'Vesicular breath sounds: soft, low-pitched, heard through breathing in and the start of breathing out.';
    r.push({ label: 'Lobe under the point (measured)', value: show ? (lobe ? `${cap1(lobe)}, ${Math.round((hitsLobe!.distance) * 1000)} mm under the skin (a line from the skin into the lung meshes).` : 'None: the line from the skin does not meet the lung here.') : 'Reveal to see' });
    r.push({ label: 'What is heard', value: show ? heard : 'Reveal to see', tone: fluidHere || consolHere ? 'warn' : 'ok' });
    if (sd === 'right' && P.face === 'back') r.push({ label: 'From the back', value: 'The right middle lobe does not reach the back: listen at the side or the front for it. From the back you hear the upper lobes above about T3 and the lower lobes below.' });
    r.push({ label: 'How to listen', value: 'Listen with the diaphragm, at least one full breath at each point, from top to bottom, comparing each point with the same point on the other side; the side that is quieter is usually the abnormal one. Sitting up with the arms forward moves the shoulder blades out of the way at the back.' });
    r.push({ label: 'Surface markings', value: 'The oblique fissure runs from the T3 spinous process round to the 6th rib in the midclavicular line; on the right the horizontal fissure runs from the 4th rib at the front to the 5th rib in the midaxillary line. The lower border of the lung crosses the 6th rib at the midclavicular line, the 8th at the midaxillary line and about T10 at the back.' });
    if (k === 'lat') r.push({ label: 'The arm', value: 'The arm hangs down in this model; for this point the person raises the arm (hand on the head) so the stethoscope can reach the side of the chest.' });
    r.push({ label: 'Not shown', value: 'The sounds themselves; the pleura and its recesses; the effusion and consolidation are drawn (the fluid is the lower lobe shape pressed down to a level); breathing moves the lung borders by several centimetres.' });
  }
  const cap1 = (w: string) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w);

  // ============================================================ exercise and rehabilitation ============================================================
  const belt = keep(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 1.5), mat(0x1f2937, 1)));
  const console1 = keep(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.08), mat(0x475569, 1)));
  const posts = [keep(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), mat(0x64748b, 1))), keep(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), mat(0x64748b, 1)))];
  const floor = keep(new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({ color: 0x17353b })));
  floor.rotation.x = -Math.PI / 2;
  const box = keep(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.22), mat(0x92400e, 1)));
  // the blood pressure cuff on the left upper arm, carried by the arm
  const LA = rig.arms[0].side === 1 ? rig.arms[0] : rig.arms[1];
  const cuffArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.13, 20, 1, true), mat(0x1e40af, 0.85));
  {
    const sW = wp(LA.arm), eW = wp(LA.fore);
    const c = sW.clone().lerp(eW, 0.5);
    const cl = LA.arm.worldToLocal(holder.localToWorld(c.clone()));
    const dl = LA.arm.worldToLocal(holder.localToWorld(eW.clone())).sub(LA.arm.worldToLocal(holder.localToWorld(sW.clone()))).normalize();
    cuffArm.position.copy(cl);
    cuffArm.quaternion.setFromUnitVectors(V(0, 1, 0), dl);
    cuffArm.visible = false;
    cuffArm.renderOrder = 8;
    LA.arm.add(cuffArm);
  }
  function placeOnBelt(gradeDeg: number, beltOn: boolean) {
    const th = gradeDeg * D2R;
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const beltY = 0.06;
    let low = Infinity;
    for (const L2 of rig.legs) for (const o of [L2.heel, L2.ball, L2.tip]) { const p = wp(o); low = Math.min(low, p.y - (beltY + Math.tan(th) * p.z)); }
    rig.root.position.y -= low;
    rig.root.updateMatrixWorld(true);
    belt.visible = beltOn;
    belt.position.set(0, beltY - 0.025, 0.05);
    belt.rotation.set(-th, 0, 0);
    console1.visible = posts[0].visible = posts[1].visible = beltOn;
    if (beltOn) {
      const yT = beltY + Math.tan(th) * 0.75;
      for (const [i, p] of posts.entries()) { p.position.set(i ? 0.3 : -0.3, yT + 0.5, 0.75); p.scale.set(1, 1, 1); }
      console1.position.set(0, yT + 1.0, 0.75);
    }
    floor.visible = true;
    floor.position.set(0, beltOn ? -0.002 : low > 0 ? 0 : 0.001, 0);
  }
  const HR_REST = 70, SBP_REST = 120, DBP_REST = 80;
  function hrModel(pct: number, age: number, beta: boolean, type: string) {
    const tanaka = 208 - 0.7 * age, fox = 220 - age;
    const rest = beta ? 60 : HR_REST;
    const max = beta ? rest + (tanaka - HR_REST) * 0.75 : tanaka;
    const f = clamp(pct, 0, 100) / 100;
    const hr = type === 'static' ? rest + 0.35 * f * (max - rest) : rest + f * (max - rest);
    const met = 1 + f * 9;
    const sbp = type === 'static' ? SBP_REST + 45 * f : SBP_REST + 10 * (met - 1) * (beta ? 0.85 : 1);
    const dbp = type === 'static' ? DBP_REST + 30 * f : DBP_REST - 8 * f;
    return { tanaka, fox, rest, max, hr, met, sbp, dbp };
  }
  function exercisePose(walking: boolean, speedF: number, grade: number, t: number, holdBox = false) {
    let d = newDofs();
    if (walking) {
      const cadence = 0.75 + 0.55 * speedF; // cycles a second (teaching value)
      const phi = tAnim !== undefined ? fract(t * cadence) : 0.3;
      d = gaitDofs('normal', phi, false);
      d.trunkTarget = (d.trunkTarget ?? 0) + grade * 0.5;
    } else if (holdBox) {
      d.arms[0] = { flex: 15, abd: 0, elbow: 95 };
      d.arms[1] = { flex: 15, abd: 0, elbow: 95 };
    }
    applyDofs(rig, d);
    placeOnBelt(walking ? grade : 0, walking);
    if (holdBox) {
      const h0 = wp(rig.arms[0].hand), h1 = wp(rig.arms[1].hand);
      box.position.copy(h0.clone().lerp(h1, 0.5)).add(V(0, -0.02, 0.03));
      box.visible = true;
    }
  }
  function heartInChest(t: number, hr: number) {
    const phi = tAnim !== undefined ? fract((t * hr) / 60) : 0.15;
    beatHeart(phi);
    names[0].set(organPt(ventC).add(V(0.02, 0, 0.03)), 'Heart (inside the see-through chest)', true);
  }
  const hrCurve = (age: number, beta: boolean, type: string, pct: number, hr: number): ReadoutCurve => ({
    title: 'Heart rate against intensity', x: 'intensity (% of the reserve)', y: 'beats/min', xMin: 0, xMax: 100, yMin: 40, yMax: 210,
    series: [{ label: 'Heart rate', color: '#dc2626', points: Array.from({ length: 21 }, (_, i) => [i * 5, Math.round(hrModel(i * 5, age, beta, type).hr)] as [number, number]) }],
    at: [Math.round(pct), Math.round(hr)], marks: [{ x: 40, label: '40%' }, { x: 80, label: '80%' }],
  });
  const bpCurve = (age: number, beta: boolean, type: string, pct: number, sbp: number): ReadoutCurve => ({
    title: 'Blood pressure against intensity', x: 'intensity (%)', y: 'mmHg', xMin: 0, xMax: 100, yMin: 50, yMax: 260,
    series: [
      { label: 'Systolic', color: '#b91c1c', points: Array.from({ length: 21 }, (_, i) => [i * 5, Math.round(hrModel(i * 5, age, beta, type).sbp)] as [number, number]) },
      { label: 'Diastolic', color: '#1d4ed8', points: Array.from({ length: 21 }, (_, i) => [i * 5, Math.round(hrModel(i * 5, age, beta, type).dbp)] as [number, number]) },
      { label: 'Stop above 250 systolic', color: '#64748b', dashed: true, points: [[0, 250], [100, 250]] },
    ],
    at: [Math.round(pct), Math.round(sbp)],
  });
  function exhr(r: Readout[], show: boolean) {
    const type = str('type', 'dynamic') === 'static' ? 'static' : 'dynamic';
    const pct = clamp(num('intensity', 50), 0, 100);
    const age = clamp(num('age', 50), 18, 90);
    const beta = bool('beta');
    const M = hrModel(pct, age, beta, type);
    const t = tAnim ?? 0;
    const speed = 2 + 4 * (pct / 100), grade = 0.09 * pct; // km/h and per cent grade (teaching values)
    if (type === 'dynamic') exercisePose(pct > 0, pct / 100, Math.atan(grade / 100) / D2R, t);
    else exercisePose(false, 0, 0, t, true);
    if (type === 'static') { box.scale.setScalar(0.6 + 0.8 * (pct / 100)); }
    cuffArm.visible = true;
    heartInChest(t, M.hr);
    names[1].set(holder.worldToLocal(cuffArm.getWorldPosition(V())).add(V(0.04, 0, 0)), 'Blood pressure cuff (left arm)', true);
    if (type === 'dynamic' && pct > 0) tags[0].set(V(0.36, 0.16, 0.4), `Treadmill: ${speed.toFixed(1)} km/h, ${grade.toFixed(0)}% grade`, true);
    if (type === 'static') tags[0].set(box.position.clone().add(V(0.2, 0, 0)), `Static hold of a box: ${Math.round(pct)}% of the strongest hold`, true);
    r.push({ label: 'Exercise', value: type === 'dynamic' ? `Walking on a treadmill at ${Math.round(pct)}% of the heart rate reserve` : `Static (isometric) hold at ${Math.round(pct)}% of the strongest hold` });
    r.push({ label: 'Heart rate', value: `${Math.round(M.hr)} beats/min (resting ${M.rest}${beta ? ', on a beta-blocker' : ''})`, curve: hrCurve(age, beta, type, pct, M.hr) });
    r.push({ label: 'Maximum heart rate for age', value: `${Math.round(M.tanaka)} beats/min by 208 − 0.7 × age (Tanaka); ${Math.round(M.fox)} by 220 − age. Both are averages: a person's own maximum often differs by about 10 beats/min.${beta ? ' A beta-blocker lowers the resting and exercise heart rate, so use the effort rating instead.' : ''}` });
    r.push({ label: 'Blood pressure', value: show ? `${Math.round(M.sbp)}/${Math.round(M.dbp)} mmHg (resting ${SBP_REST}/${DBP_REST})` : 'Reveal to see', curve: show ? bpCurve(age, beta, type, pct, M.sbp) : undefined });
    r.push({ label: 'Why', value: type === 'dynamic' ? 'In walking, running or cycling the heart pumps more blood each minute while the blood vessels of the working muscles widen: systolic pressure rises with the work (about 10 mmHg for each MET) and diastolic pressure stays the same or falls a little.' : 'In a static hold the squeezed muscles press on their own vessels and the body tightens its vessels by reflex: both systolic and diastolic pressure rise, with a smaller rise in heart rate. Hard static effort is usually avoided in people with high blood pressure.' });
    r.push({ label: 'Stop the test or session if', value: 'Moderate to severe chest pain; systolic pressure falls by more than 10 mmHg as the work rises; systolic over 250 or diastolic over 115 mmHg; dizziness, unsteadiness or pale or blue skin; the person asks to stop.' });
    r.push({ label: 'Teaching values', value: `Resting ${HR_REST} beats/min and ${SBP_REST}/${DBP_REST} mmHg; a peak of 10 METs; heart rate rising in a straight line with the reserve (Karvonen); diastolic falling 8 mmHg by the peak; in a static hold +45/+30 mmHg and 35% of the heart rate reserve at the strongest hold; a beta-blocker as 60 beats/min at rest and three quarters of the rise; the treadmill speed and grade.` });
  }
  function rehab(r: Readout[], show: boolean) {
    const ph = str('phase', '2');
    const zone = clamp(num('zone', 60), 20, 95);
    const age = clamp(num('age', 60), 18, 90);
    const sign = REHAB_SIGNS[str('sign', 'none')] ? str('sign', 'none') : 'none';
    const M = hrModel(zone, age, false, 'dynamic');
    const t = tAnim ?? 0;
    const stopped = sign !== 'none';
    const pct = ph === '1' ? Math.min(zone, 25) : zone;
    const grade = ph === '2' ? 0.09 * pct : 0;
    if (stopped) { applyDofs(rig, newDofs()); placeOnBelt(0, ph === '2'); }
    else exercisePose(true, pct / 100, ph === '2' ? Math.atan(grade / 100) / D2R : 0, t);
    if (!stopped && ph !== '2') { belt.visible = false; console1.visible = posts[0].visible = posts[1].visible = false; }
    heartInChest(stopped ? 0 : t, M.hr);
    const target = (p: number) => Math.round(M.rest + (p / 100) * (M.max - M.rest));
    const zWord = zone < 40 ? 'below the usual training zone' : zone <= 80 ? 'in the usual training zone (40 to 80% of the reserve)' : 'above the usual range for cardiac rehabilitation';
    tags[0].set(V(0.36, 1.55, 0.2), ph === '1' ? 'Phase I: short walks on the ward' : ph === '2' ? 'Phase II: supervised exercise (treadmill)' : 'Phase III to IV: walking in the community', true);
    if (stopped) tags[1].set(wp(rig.skull).add(V(0.15, 0.05, 0.1)), `STOP: ${REHAB_SIGNS[sign].label}`, true);
    r.push({ label: 'Phase', value: ph === '1' ? 'Phase I (in hospital): early, short, low-level walking and education.' : ph === '2' ? 'Phase II (outpatient, supervised): structured exercise, usually 3 to 5 days a week, with monitoring.' : 'Phase III to IV (maintenance): the person keeps exercising on their own or in a community programme.' });
    r.push({ label: 'Target heart rate', value: ph === '1' ? `First sessions without an exercise test are often aimed at about 20 to 30 beats/min above resting (${M.rest + 20} to ${M.rest + 30} here), with an effort rating of 11 to 14.` : `${Math.round(zone)}% of the heart rate reserve: ${target(zone)} beats/min, ${zWord}. The zone 40 to 80% is ${target(40)} to ${target(80)} beats/min (resting ${M.rest}, maximum ${Math.round(M.max)} by 208 − 0.7 × age).`, bar: { share: clamp(zone / 100, 0, 1), color: zone < 40 ? '#94a3b8' : zone <= 80 ? '#16a34a' : '#dc2626' } });
    r.push({ label: 'Effort rating (Borg 6 to 20)', value: 'About 11 to 14 ("fairly light" to "somewhat hard"); use it on its own when the heart rate is not a good guide (beta-blockers, a heart transplant, no exercise test).' });
    r.push({ label: 'Warning sign', value: stopped ? (show ? REHAB_SIGNS[sign].text : 'Reveal to see') : 'None now: carry on, watching symptoms, heart rate, blood pressure and effort.', tone: stopped ? 'bad' : 'ok' });
    r.push({ label: 'Karvonen formula', value: 'Target = resting + intensity × (maximum − resting). The reserve is the gap between the resting and maximum heart rate.' });
    r.push({ label: 'Teaching values', value: `Resting heart rate ${HR_REST} beats/min; the walking speed and grade for each intensity; the maximum heart rate is an estimate for age. Phases are named differently in different countries.` });
  }

  // ================================================================== DVT ==================================================================
  const clot = tubeMesh(0x450a0a, 1);
  const soleus = blob(0.008, 0x450a0a, 1);
  const surf: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) surf.push(tubeMesh(0x2563eb, 0.85));
  const dent = blob(0.007, 0x7c2d12, 0.9);
  const tender = Array.from({ length: 6 }, () => blob(0.0065, 0xdc2626, 1));
  const ringA = loopLine(0x7c3aed), ringB = loopLine(0x94a3b8);
  function dvtAmt(sw: string) {
    if (sw === 'calf') return (y: number) => 0.0065 * sstep(ankleW.y + 0.04, ankleW.y + 0.1, y) * (1 - sstep(kneeW.y - 0.08, kneeW.y - 0.02, y));
    if (sw === 'whole') return (y: number) => 0.0085 * sstep(ankleW.y - 0.02, ankleW.y + 0.04, y) * (1 - sstep(hipW.y - 0.02, hipW.y + 0.04, y));
    return () => 0;
  }
  function dvt(r: Readout[], show: boolean) {
    const site = DVT_SITES[str('site', 'calf')] ? str('site', 'calf') : 'calf';
    const D = DVT_SITES[site];
    const sw = str('swell', 'none');
    const oed = bool('oedema'), veins = bool('veins'), tend = bool('tender'), alt = bool('alt'), emb = bool('embolus');
    const hist = Math.round(clamp(num('history', 0), 0, 4));
    holder.rotation.set(0, Math.PI * 0.82, 0);
    holder.updateMatrixWorld(true);
    if (leg) swellLimb(leg, dvtAmt(sw), legKeep, `dvt-${sw}`);
    // the clot
    const ranges: Record<string, [string, number, number, number]> = {
      calf: ['Posterior tibial veins', ankleW.y + 0.12, ankleW.y + 0.22, 0.0042],
      pop: ['Popliteal vein', kneeW.y - 0.03, kneeW.y + 0.05, 0.0055],
      fem: ['Femoral vein', kneeW.y + 0.16, kneeW.y + 0.3, 0.0065],
      iliac: ['External iliac vein (right)', 0.885, 0.99, 0.0065],
    };
    let clotTop = V();
    if (site === 'soleal') {
      const pt = centreLine('Posterior tibial veins', kneeW.y - 0.16, kneeW.y - 0.1);
      const c = pt.length ? avg(pt) : kneeW.clone().add(V(0, -0.13, -0.05));
      soleus.position.copy(c).add(V(0.0, 0, -0.018));
      soleus.scale.set(1, 2.2, 1);
      soleus.visible = true;
      clotTop = soleus.position.clone();
      names[0].set(soleus.position.clone(), 'Clot in a soleal sinus vein (drawn: these veins are not in the atlas)', true);
    } else {
      const [nm, y0, y1, rad] = ranges[site];
      const cl = centreLine(nm, y0, y1);
      setTube(clot, cl, rad);
      clotTop = cl[cl.length - 1] ?? V();
      names[0].set(cl[Math.floor(cl.length / 2)] ?? V(), `Clot: ${D.label} (drawn)`, true);
    }
    names[1].set(avg(centreLine('Femoral vein', kneeW.y + 0.2, kneeW.y + 0.3)), 'Femoral vein', site !== 'fem');
    names[2].set(avg(centreLine('Popliteal vein', kneeW.y - 0.02, kneeW.y + 0.04)), 'Popliteal vein', site !== 'pop');
    names[3].set(avg(centreLine('Posterior tibial veins', ankleW.y + 0.15, ankleW.y + 0.2)), 'Posterior tibial veins', site !== 'calf');
    names[4].set(avg(centreLine('Great saphenous vein', kneeW.y + 0.05, kneeW.y + 0.12)), 'Great saphenous vein (superficial)', true);
    names[5].set(avg(centreLine('External iliac vein (right)', 0.9, 0.97)), 'External iliac vein', site !== 'iliac');
    // where a clot that breaks off goes
    if (emb) {
      const way = [...centreLine('Femoral vein', Math.max(clotTop.y, kneeW.y + 0.05), hipW.y + 0.02), ...centreLine('External iliac vein (right)', 0.88, 0.99), ...centreLine('Common iliac vein (right)', 0.97, 1.04), ...centreLine('Inferior vena cava (abdominal part)', 1.03, 1.2)].filter((p, i, a) => i === 0 || p.y > a[i - 1].y - 0.001);
      const start = site === 'soleal' || site === 'calf' ? [clotTop, ...centreLine('Popliteal vein', kneeW.y - 0.05, kneeW.y + 0.06)] : [clotTop];
      const w2 = [...start, ...way].filter((p) => p.y >= clotTop.y - 0.001);
      const step = Math.max(1, Math.floor(w2.length / 6));
      let j = 0;
      for (let i = 0; i + step < w2.length && j < 6; i += step, j++) arrows[j].set(w2[i].clone().add(V(0, 0, 0.012)), w2[i + step].clone().sub(w2[i]).multiplyScalar(0.85), j === 0 ? 'A piece breaking off travels up the veins' : '', true);
      // the label sits on the path where it leaves the view (the pelvis), not at the top of the vena cava
      const top = w2.find((p) => p.y > 0.9) ?? w2[w2.length - 1] ?? V(0, 0.9, 0);
      tags[1].set(top.clone().add(V(0.02, 0, 0)), 'On up the vena cava to the right heart and the lungs: pulmonary embolism', true);
    }
    // Wells signs on the model
    const legC = (y: number) => leg?.centres.get(sliceKey(y)) ?? new THREE.Vector2(kneeW.x, kneeW.z);
    if (oed) { const y = ankleW.y + 0.12; const c = legC(y); const out = V(-0.5, 0, -1).normalize(); /* the back and outer side of the lower leg, which faces the camera */ const p = leg ? onSkin(V(c.x, y, c.y), out.clone().negate(), [probeMesh(leg.skin.geometry)]) : null; if (p) { dent.position.copy(p); dent.scale.set(1.6, 2.2, 0.6); dent.visible = true; names[6].set(p, 'Pitting: a dent stays after pressing (drawn)', true); } }
    if (veins && leg) {
      const g = [probeMesh(leg.skin.geometry)];
      for (let k = 0; k < 3; k++) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 8; i++) {
          const y = kneeW.y - 0.12 + i * 0.03 + k * 0.05;
          const c = legC(y);
          const ang = 0.6 + k * 0.5 + Math.sin(i * 1.3 + k) * 0.18;
          const dir = V(-Math.cos(ang) * 0.5, 0, -Math.sin(ang)).normalize();
          const p = onSkin(V(c.x, y, c.y).addScaledVector(dir, 0.0), dir.clone().negate(), g);
          if (p) pts.push(p.addScaledVector(dir, 0.0015));
        }
        setTube(surf[k], pts, 0.0018);
      }
      names[7].set(surf[1].visible ? kneeW.clone().add(V(0.02, 0.0, -0.05)) : V(), 'Prominent superficial (collateral) veins (drawn)', true);
    }
    if (tend && leg) {
      const g = [probeMesh(leg.skin.geometry)];
      const cl = [...centreLine('Popliteal vein', kneeW.y - 0.04, kneeW.y + 0.06), ...centreLine('Femoral vein', kneeW.y + 0.08, kneeW.y + 0.3)];
      cl.slice(0, 6).forEach((p, i) => { const c = legC(p.y); const dir = V(p.x - c.x, 0, p.z - c.y).normalize(); const s = onSkin(V(c.x, p.y, c.y), dir.clone().negate(), g); if (s) { tender[i].position.copy(s); tender[i].visible = true; } });
      names[8].set(tender[2].position.clone(), 'Tender along the deep veins (marked)', tender[2].visible);
    }
    // calf girth 10 cm below the tibial tuberosity, measured on the skin
    let diff = 0;
    if (leg) {
      const y = tubY - 0.1;
      const g0 = girthAt(leg, y, legKeep, false), g1 = girthAt(leg, y, legKeep, true);
      diff = (g1.len - g0.len) * 100;
      setLoop(ringA, g1.loop);
      if (sw !== 'none') setLoop(ringB, g0.loop);
      dots[0].set(tubP, 'Tibial tuberosity', true);
      meas[0].set(tubP, V(tubP.x, y, tubP.z), '10 cm down', true);
      tags[2].set(g1.loop.length ? g1.loop[0] : V(), `Calf girth: ${cm1(g1.len)} cm (other leg ${cm1(g0.len)} cm)`, g1.len > 0);
    }
    const calfPt = diff >= 3 ? 1 : 0, wholePt = sw === 'whole' ? 1 : 0;
    const score = hist + (tend ? 1 : 0) + wholePt + calfPt + (oed ? 1 : 0) + (veins ? 1 : 0) - (alt ? 2 : 0);
    const items = [
      `Calf swelling of 3 cm or more (measured here: ${diff >= 0.05 ? '+' : ''}${diff.toFixed(1)} cm): ${calfPt}`,
      `Entire leg swollen: ${wholePt}`, `Pitting oedema in this leg: ${oed ? 1 : 0}`, `Collateral superficial veins (not varicose): ${veins ? 1 : 0}`, `Tenderness along the deep veins: ${tend ? 1 : 0}`,
      `Other items present (active cancer; paralysis, paresis or recent cast; bedridden 3 days or more or major surgery in 12 weeks; previous DVT): ${hist}`,
      `Another diagnosis at least as likely: ${alt ? '−2' : '0'}`,
    ];
    r.push({ label: 'Where the clot is', value: `${D.label}. ${D.text} ${D.prox ? 'This is a proximal clot (popliteal vein and above).' : 'This is a distal (calf) clot.'}` });
    r.push({ label: 'Why clots form (Virchow\'s triad)', value: 'Slow flow (stasis), damage to the vein wall and blood that clots too easily. Clots start where flow is slow or disturbed: in the pockets beside the valves, in the soleal sinuses and where veins join. They can then spread up into the popliteal, femoral and iliac veins.' });
    r.push({ label: 'Wells score for DVT', value: show ? `${items.join('; ')}. Total ${score}: DVT ${score >= 2 ? 'likely (2 or more)' : 'unlikely (1 or less)'}.` : 'Reveal to see', tone: score >= 2 ? 'warn' : 'ok' });
    r.push({ label: 'What it means', value: 'The score sets the chance before tests; it cannot diagnose or rule out a clot on its own. "Unlikely" usually goes to a D-dimer blood test, "likely" to an ultrasound scan.' });
    r.push({ label: 'For the therapist', value: 'A painful swollen calf with these signs needs medical assessment the same day before exercise, massage or compression; do not use calf squeezing tests to look for a clot.' });
    r.push({ label: 'Teaching values', value: 'The clot sizes and places, the soleal vein and the swelling (6.5 mm all round the calf, 8.5 mm all round the whole leg) are drawings; the girth is measured on the swollen skin of the atlas leg.' });
  }

  // ================================================================== ABI ==================================================================
  const cuffLeg = keep(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), mat(0x1e40af, 0.8)));
  const cuffA = keep(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), mat(0x1e40af, 0.8)));
  const probe = keep(new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 16), mat(0x0d9488, 1)));
  const probeArm = keep(new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 16), mat(0x0d9488, 1)));
  const narrowRing = keep(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.005, 10, 24), new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false, transparent: true })));
  narrowRing.renderOrder = 12;
  const table = keep(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 2.0), mat(0x334155, 1)));
  const placeCuff = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) => { const d = b.clone().sub(a); m.position.copy(a.clone().lerp(b, 0.5)); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize()); m.scale.set(r, d.length(), r); m.visible = true; };
  const stenosisG = (n: number) => (n <= 50 ? 1 : 1 - 0.75 * Math.pow((n - 50) / 40, 1.5));
  function abi(r: Readout[], show: boolean) {
    const n = clamp(num('narrow', 0), 0, 90);
    const stiff = bool('stiff');
    const pr = str('probe', 'pt') === 'dp' ? 'dp' : 'pt';
    const armR = clamp(num('arm', 130), 80, 220), armL = clamp(num('armL', 126), 80, 220);
    const exer = bool('exercise');
    // lying on the back on a couch
    holder.rotation.set(-Math.PI / 2, 0, 0);
    holder.position.set(0, 0.86, 0.9);
    holder.updateMatrixWorld(true);
    table.visible = true;
    table.position.set(-0.05, 0.85, -0.18);
    table.rotation.set(Math.PI / 2, 0, 0);
    // arteries coloured by the narrowing (or stiff and white)
    const flow = stenosisG(n);
    belowMat.color.lerpColors(RED, DARK, Math.min(1, n / 75));
    (belowMat as THREE.MeshStandardMaterial).opacity = 0.95 - 0.45 * Math.min(1, n / 90);
    for (const [nm, m] of vessel) {
      if (!legArtRe.test(nm)) continue;
      const below = !/^(Femoral artery|Deep femoral artery)$/.test(nm);
      m.material = stiff ? stiffMat : below && n > 0 ? belowMat : artMat;
    }
    const fem = centreLine('Femoral artery', kneeW.y + 0.15, kneeW.y + 0.3);
    const fc = fem[Math.floor(fem.length / 2)] ?? kneeW.clone();
    if (n > 0) {
      const nx = (fem[Math.min(fem.length - 1, Math.floor(fem.length / 2) + 1)] ?? fc).clone().sub(fc).normalize();
      narrowRing.position.copy(fc);
      narrowRing.quaternion.setFromUnitVectors(V(0, 0, 1), nx.lengthSq() > 0 ? nx : V(0, 1, 0));
      narrowRing.scale.setScalar(1 - 0.6 * (n / 90));
      narrowRing.visible = true;
      names[0].set(fc, `Femoral artery narrowed by ${Math.round(n)}% (drawn)`, true);
    } else names[0].set(fc, 'Femoral artery', true);
    // cuffs: arm cuff on the middle of the upper arm; ankle cuff with its lower edge 2 cm above the medial malleolus
    const ankG = leg ? girthAt(leg, malTop + 0.06, legKeep, false) : { len: 0.23, loop: [] };
    const width = Math.max(0.09, Math.ceil(ankG.len * 0.4 * 200) / 200);
    const lc = leg?.centres.get(sliceKey(malTop + 0.06)) ?? new THREE.Vector2(ankleW.x, ankleW.z);
    const rAnk = Math.max(0.03, ankG.len / (2 * Math.PI) + 0.006);
    placeCuff(cuffLeg, V(lc.x, malTop + 0.02, lc.y), V(lc.x, malTop + 0.02 + width, lc.y), rAnk);
    const armG = arm ? girthAt(arm, shoulderW.y - 0.14, armKeep, false) : { len: 0.28, loop: [] };
    const ac = arm?.centres.get(sliceKey(shoulderW.y - 0.14)) ?? new THREE.Vector2(shoulderW.x, shoulderW.z);
    placeCuff(cuffA, V(ac.x, shoulderW.y - 0.2, ac.y), V(ac.x, shoulderW.y - 0.07, ac.y), Math.max(0.035, armG.len / (2 * Math.PI) + 0.006));
    names[1].set(cuffLeg.position.clone().add(V(0, 0, 0.0)), `Ankle cuff (width ${Math.round(width * 100)} cm)`, true);
    names[2].set(cuffA.position.clone(), 'Arm cuff', true);
    // Doppler probes at the artery chosen and at the brachial artery in the elbow crease
    const ptL = centreLine('Posterior tibial artery', ankleW.y - 0.03, ankleW.y + 0.03);
    const dpL = centreLine('Dorsalis pedis artery', 0, 0.2);
    const atMal = ptL.length ? ptL.reduce((a, b) => (Math.abs(b.y - ankleW.y) < Math.abs(a.y - ankleW.y) ? b : a)) : ankleW; // at the level of the malleolus
    const tgt = pr === 'pt' ? atMal : (dpL[Math.floor(dpL.length / 2)] ?? ankleW);
    const pDir = pr === 'pt' ? V(1, 0, -0.3).normalize() : V(0, 0.75, 0.66).normalize(); // behind the medial malleolus: from the inner side
    probe.position.copy(tgt).addScaledVector(pDir, 0.05);
    probe.quaternion.setFromUnitVectors(V(0, 1, 0), pDir.clone().negate());
    probe.visible = true;
    names[3].set(tgt, pr === 'pt' ? 'Posterior tibial artery (behind the medial malleolus)' : 'Dorsalis pedis artery (top of the foot)', true);
    const br = centreLine('Brachial artery', elbowW.y - 0.03, elbowW.y + 0.04);
    const bt = br[0] ?? elbowW;
    probeArm.position.copy(bt).add(V(0, 0, 0.05));
    probeArm.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0, -1));
    probeArm.visible = true;
    names[4].set(bt, 'Brachial artery', true);
    // pressures
    const armMax = Math.max(armR, armL);
    let ankle = armMax * 1.1 * flow;
    if (exer) ankle *= n > 50 ? 1 - 0.35 * ((n - 50) / 40) : 1.0;
    const ptP = ankle, dpP = ankle - 4;
    const noncomp = stiff && armMax * 1.6 >= 300;
    const read = stiff ? Math.min(300, Math.max(armMax * 1.6, 230)) : Math.max(ptP, dpP);
    const ratio = read / armMax;
    const band = stiff ? 'over 1.40: stiff (non-compressible) arteries, the cuff cannot squeeze them shut, so the value is falsely high' : ratio <= 0.9 ? '0.90 or less: peripheral artery disease' : ratio < 1.0 ? '0.91 to 0.99: borderline' : ratio <= 1.4 ? '1.00 to 1.40: normal' : 'over 1.40: stiff arteries';
    tags[0].set(cuffLeg.position.clone().add(V(0.12, 0.05, 0)), show ? `ABI ${noncomp ? 'over 1.40' : ratio.toFixed(2)}` : '', show);
    r.push({ label: 'Pressures', value: `Right arm ${Math.round(armR)}, left arm ${Math.round(armL)} (not drawn) mmHg; right ankle: posterior tibial ${stiff ? (noncomp ? 'flow still heard at 300' : Math.round(read)) : Math.round(ptP)}, dorsalis pedis ${stiff ? (noncomp ? 'flow still heard at 300' : Math.round(read - 4)) : Math.round(dpP)} mmHg${exer ? ' (after walking)' : ''}.` });
    r.push({ label: 'Ankle-brachial index', value: show ? (noncomp ? 'Cannot be measured: the flow is still heard with the cuff at 300 mmHg, so the cuff is let down at once. The arteries are too stiff to compress (over 1.40).' : `${Math.round(read)} ÷ ${Math.round(armMax)} = ${ratio.toFixed(2)}: ${band}.`) : 'Reveal to see', tone: !show ? undefined : stiff || ratio <= 0.9 ? 'bad' : ratio < 1 ? 'warn' : 'ok' });
    r.push({ label: 'How it is worked out', value: 'For each leg: the higher of the posterior tibial and dorsalis pedis pressures, divided by the higher of the two arm pressures.' });
    r.push({ label: 'Cuff width (measured)', value: `Ankle girth at the cuff ${cm1(ankG.len)} cm on this leg, so the cuff should be at least 40% of it: ${(ankG.len * 40).toFixed(1)} cm wide. Its lower edge sits 2 cm above the top of the medial malleolus.` });
    r.push({ label: 'How to measure', value: 'Rest lying on the back for 5 to 10 minutes, head and heels supported, no smoking for 2 hours. Doppler probe at 45 to 60 degrees to the skin; inflate 20 mmHg above the point where the flow stops, then let down slowly to find where it returns.' });
    if (exer) r.push({ label: 'After exercise', value: 'With a normal ABI but symptoms, the test is repeated after walking: a fall in ankle pressure of more than 30 mmHg, or of the ABI by more than 20%, points to peripheral artery disease.' });
    r.push({ label: 'Teaching values', value: 'The ankle pressure for each narrowing (no fall until about half the diameter is lost, then a steep fall), the ankle 10% above the arm in health, the stiff-artery reading and the fall after walking are teaching values. The cuffs and probes are drawings; the girth is measured on the atlas leg. The left limbs are not drawn.' });
  }

  // ================================================================== lymph ==================================================================
  const nodeGroups: Record<string, THREE.Vector3> = {};
  {
    const cl = boneVerts(/^Clavicle/);
    for (const s of [-1, 1] as const) {
      const side = cl.filter((p) => p.x * s > 0);
      const med = side.length ? side.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a)) : V(s * 0.012, 1.41, 0.04);
      const sup = V(s * (Math.abs(med.x) + 0.03), med.y + 0.02, med.z - 0.005);
      nodeGroups[`term${s}`] = sup;
      nodeGroups[`ax${s}`] = V(s * 0.122, 1.315, 0.005);
      nodeGroups[`ing${s}`] = V(s * 0.068, 0.87, 0.065);
    }
  }
  const nodeMeshes = new Map<string, THREE.Mesh[]>();
  for (const k of Object.keys(nodeGroups)) {
    const list: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) { const m = blob(0.0045 + (i % 2) * 0.0015, 0x16a34a, 1); m.position.copy(nodeGroups[k]).add(V(Math.cos(i * 1.3) * 0.009, Math.sin(i * 2.1) * 0.009, Math.sin(i * 0.7) * 0.006)); list.push(m); }
    nodeMeshes.set(k, list);
  }
  const removedMat = mat(0x6b7280, 0.6);
  const greenMat = mat(0x16a34a, 1);
  const water = [loopLine(0x0f766e), loopLine(0x0f766e)];
  const trunkProbe = () => [...thSkin, ...abSkin].map((s) => probes.get(s)!).filter(Boolean);
  const fromFront = (x: number, y: number) => onSkin(V(x, y, 0), IN, trunkProbe());
  const waterCache: THREE.Vector3[][] = [];
  function watersheds() {
    if (waterCache.length) return waterCache;
    const mid: THREE.Vector3[] = [], hor: THREE.Vector3[] = [];
    for (let y = 0.9; y <= 1.38; y += 0.02) { const p = fromFront(0, y); if (p) mid.push(p.add(V(0, 0, 0.003))); }
    const um = wp(rig.level.L3).y;
    for (let x = -0.16; x <= 0.16; x += 0.02) { const p = fromFront(x, um); if (p) hor.push(p.add(V(0, 0, 0.003))); }
    waterCache.push(mid, hor);
    return waterCache;
  }
  /** a stroke drawn on the skin from a to b (points given by front x, y on the trunk; on a limb by height) */
  const onTrunk = (x: number, y: number) => fromFront(x, y)?.add(V(0, 0, 0.006)) ?? V(x, y, 0.12);
  const onLimb = (L: Limb | null, y: number, toward: 'front' | 'lat') => {
    if (!L) return V(-0.2, y, 0.05);
    const c = L.centres.get(sliceKey(y));
    if (!c) return V(-0.2, y, 0.05);
    const dir = toward === 'front' ? V(-0.25, 0, 1).normalize() : V(-1, 0, 0.3).normalize();
    const p = onSkin(V(c.x, y, c.y), dir.clone().negate(), [probeMesh(L.skin.geometry)]);
    return p ? p.addScaledVector(dir, 0.005) : V(c.x, y, c.y);
  };
  function lymph(r: Readout[], show: boolean) {
    const limb = str('limb', 'arm') === 'leg' ? 'leg' : 'arm';
    const st = LYMPH_STAGES[str('stage', '2')] ? str('stage', '2') : '2';
    const S = LYMPH_STAGES[st];
    const removed = bool('removed', true);
    const stepRaw = tAnim !== undefined ? fract(tAnim / 12) * 6 : clamp(num('step', 3), 0, 5);
    const step = Math.floor(stepRaw);
    const L = limb === 'arm' ? arm : leg;
    const keepV = limb === 'arm' ? armKeep : legKeep;
    const amt = limb === 'arm' ? (y: number) => S.swell * sstep(0.74, 0.8, y) * (1 - sstep(1.2, 1.28, y)) : (y: number) => S.swell * sstep(0.05, 0.1, y) * (1 - sstep(0.8, 0.88, y));
    if (arm) swellLimb(arm, limb === 'arm' ? amt : () => 0, armKeep, `ly-${limb}-${st}`);
    if (leg) swellLimb(leg, limb === 'leg' ? amt : () => 0, legKeep, `ly-${limb}-${st}`);
    if (L) L.skin.material = st === '3' ? mat(0x9a6b4f, 0.32, true) : mat(0xd6a283, st === '0' ? 0.14 : 0.22, true);
    // nodes
    const affected = limb === 'arm' ? 'ax-1' : 'ing-1';
    for (const [k, list] of nodeMeshes) {
      const gone = removed && k === affected;
      for (const m of list) { m.visible = true; m.material = gone ? removedMat : greenMat; }
    }
    names[0].set(nodeGroups['term-1'], 'Terminus (where lymph enters the veins at the root of the neck)', true);
    names[1].set(nodeGroups['ax-1'], removed && limb === 'arm' ? 'Right armpit nodes (removed)' : 'Right armpit (axillary) nodes', true);
    names[2].set(nodeGroups['ax1'], 'Left armpit nodes', true);
    names[3].set(nodeGroups['ing-1'], removed && limb === 'leg' ? 'Right groin nodes (removed)' : 'Right groin (inguinal) nodes', true);
    names[4].set(nodeGroups['ing1'], 'Left groin nodes', true);
    const W = watersheds();
    setLoop(water[0], W[0].length ? [...W[0], ...[...W[0]].reverse()] : []);
    setLoop(water[1], W[1].length ? [...W[1], ...[...W[1]].reverse()] : []);
    if (W[0].length) names[5].set(W[0][Math.floor(W[0].length * 0.7)], 'Watershed: the midline (approximate)', true);
    if (W[1].length) names[6].set(W[1][2] ?? W[1][0], 'Watershed: at the navel (approximate)', true);
    // the strokes, step by step
    const steps: { from: THREE.Vector3; to: THREE.Vector3 }[][] = [[], [], [], [], [], []];
    const tN = nodeGroups['term-1'], tL = nodeGroups['term1'];
    steps[1].push({ from: tN.clone().add(V(-0.03, 0.03, 0.02)), to: tN.clone().add(V(0, 0, 0.012)) }, { from: tL.clone().add(V(0.03, 0.03, 0.02)), to: tL.clone().add(V(0, 0, 0.012)) });
    const work = limb === 'arm' ? (removed ? ['ax1', 'ing-1'] : ['ax-1']) : (removed ? ['ax-1', 'ing1'] : ['ing-1']);
    for (const k of work) { const p = nodeGroups[k]; steps[2].push({ from: p.clone().add(V(Math.sign(p.x) * -0.04, k.startsWith('ax') ? -0.04 : 0.04, 0.03)), to: p.clone().add(V(0, 0, 0.02)) }); }
    if (removed) {
      if (limb === 'arm') {
        steps[3].push({ from: onTrunk(-0.07, 1.31), to: onTrunk(0.06, 1.31) }, { from: onTrunk(-0.08, 1.24), to: onTrunk(0.06, 1.26) }, { from: onTrunk(-0.12, 1.12), to: onTrunk(-0.11, 0.98) }, { from: onTrunk(-0.11, 0.98), to: onTrunk(-0.08, 0.89) });
      } else {
        steps[3].push({ from: onTrunk(-0.1, 0.95), to: onTrunk(-0.12, 1.08) }, { from: onTrunk(-0.12, 1.08), to: onTrunk(-0.12, 1.22) }, { from: onTrunk(-0.05, 0.9), to: onTrunk(0.05, 0.9) });
      }
    }
    if (limb === 'arm') {
      steps[4].push({ from: onLimb(arm, 1.12, 'lat'), to: onLimb(arm, 1.22, 'lat') }, { from: onLimb(arm, 1.22, 'lat'), to: onLimb(arm, 1.3, 'lat') });
      steps[5].push({ from: onLimb(arm, 0.86, 'front'), to: onLimb(arm, 0.95, 'front') }, { from: onLimb(arm, 0.95, 'front'), to: onLimb(arm, 1.04, 'front') });
    } else {
      steps[4].push({ from: onLimb(leg, 0.58, 'lat'), to: onLimb(leg, 0.7, 'lat') }, { from: onLimb(leg, 0.7, 'lat'), to: onLimb(leg, 0.82, 'lat') });
      steps[5].push({ from: onLimb(leg, 0.15, 'front'), to: onLimb(leg, 0.27, 'front') }, { from: onLimb(leg, 0.27, 'front'), to: onLimb(leg, 0.4, 'front') });
    }
    const STEP_WORDS = ['', '1. Neck first: the terminus', removed ? `2. Prepare the working nodes: ${limb === 'arm' ? 'the other armpit and the groin on the same side' : 'the armpit on the same side and the other groin'}` : `2. The nodes that drain the ${limb}`, removed ? '3. Trunk: across the watersheds toward the working nodes' : '3. (Trunk route not needed: the nodes are present)', `4. ${limb === 'arm' ? 'Upper arm' : 'Thigh'}: toward the cleared areas`, `5. ${limb === 'arm' ? 'Forearm and hand' : 'Lower leg and foot'} last`];
    let ai = 0, gi = 0;
    for (let k = 1; k <= 5; k++) {
      for (const [j, s] of steps[k].entries()) {
        if (k === step && ai < arrows.length) arrows[ai++].set(s.from, s.to.clone().sub(s.from), j === 0 ? STEP_WORDS[k] : '', true);
        else if (k < step && gi < ghostArrows.length) ghostArrows[gi++].set(s.from, s.to.clone().sub(s.from), '', true);
      }
    }
    // girth of the limb (measured on the skin)
    const gy = limb === 'arm' ? (elbowW.y + wristW.y) / 2 : ankleW.y + 0.2;
    let gTxt = '';
    if (L) { const g0 = girthAt(L, gy, keepV, false), g1 = girthAt(L, gy, keepV, true); setLoop(ringA, g1.loop); if (g1.loop.length) names[7].set(g1.loop[0], `${limb === 'arm' ? 'Forearm' : 'Calf'} girth measured here`, true); gTxt = `${limb === 'arm' ? 'Mid-forearm' : 'Calf'} girth ${cm1(g1.len)} cm against ${cm1(g0.len)} cm before swelling (${g1.len > g0.len ? '+' : ''}${cm1(g1.len - g0.len)} cm).`; }
    r.push({ label: 'Stage (International Society of Lymphology)', value: `${S.label}: ${S.text}` });
    r.push({ label: 'Swelling (measured)', value: gTxt || 'Not measured.' });
    r.push({ label: 'Step of the drainage', value: step === 0 ? 'Choose a step, or play to go through them.' : STEP_WORDS[step] });
    r.push({ label: 'Route', value: show ? (removed ? (limb === 'arm' ? 'With the right armpit nodes removed, fluid is led across the front of the chest to the left armpit and down the side of the trunk to the right groin, through the small connecting vessels that cross the watersheds.' : 'With the right groin nodes removed, fluid is led up the side of the trunk to the right armpit and across the lower abdomen to the left groin.') : `With the nodes present, the ${limb} drains to the ${limb === 'arm' ? 'armpit' : 'groin'} on the same side.`) : 'Reveal to see' });
    r.push({ label: 'The rule', value: 'Work from near the body outward: clear the neck and the nodes that will receive the fluid first, then the trunk, then the limb from its root to its end, always stroking toward the cleared area. The touch is light, a slow stretch of the skin, not a deep massage.' });
    r.push({ label: 'Evidence', value: 'MLD is one part of complex decongestive therapy (with compression, skin care and exercise). In a Cochrane review it was safe and added a modest further reduction (about 7%) to compression bandaging; people with mild to moderate swelling may benefit most.' });
    r.push({ label: 'Teaching values and drawings', value: 'The node groups, their places and the watershed lines are drawings; the swelling for each stage (+0.6, +1.2 and +2.0 cm all round the limb) is a teaching value; the girth is measured on the atlas skin. The left limbs are shown as bones only.' });
  }

  // ================================================================== update ==================================================================
  function update() {
    hideAll();
    holder.rotation.set(0, 0, 0);
    holder.position.set(0, 0, 0);
    cuffArm.visible = false;
    if (mode !== 'exhr' && mode !== 'rehab') { applyDofs(rig, newDofs()); rig.root.position.set(0, 0, 0); }
    if (mode !== 'heart') beatHeart(0.5);
    holder.updateMatrixWorld(true);
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'heart') heart(r, show);
    else if (mode === 'lung') lung(r, show);
    else if (mode === 'exhr') exhr(r, show);
    else if (mode === 'rehab') rehab(r, show);
    else if (mode === 'dvt') dvt(r, show);
    else if (mode === 'abi') abi(r, show);
    else lymph(r, show);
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
