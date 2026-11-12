// Stage 97: the virtual X-ray room. The atlas skeleton (posed by the rig), the atlas skin, lungs and airway stand between an
// X-ray tube and a detector; the picture is made from them in software (xrayFilm.ts) and shown on a viewing box.
//   Choose the region and the view (PA, AP, lateral, oblique and the special views), then the usual faults: the patient
//   turned, the beam angled, the distance changed, the exposure wrong. A finding (normal or an abnormality made by changing
//   the shapes, positions, air or fluid of the model) can be shown beside the normal picture. Tap a shadow on the picture to
//   name the bone that casts it; it lights up on the skeleton.
// The beam is horizontal (the patient stands or the limb is placed against an upright detector); the projection is the same
// as on a table. The rest of the body is left out for limb views, as if the limb were placed on the detector on its own.
// Everything here is a teaching model: densities are typical values, the soft tissue is uniform and the abnormalities are
// drawn into the model, not taken from patients.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, tag } from './kineJointParts';
import { measureLine, nameTag } from './kineMarks';
import { MU, filmMesh, filmToRGBA, hullMesh, percentile, project, radiograph, type Beam, type Film, type FilmMesh } from './xrayFilm';

const D2R = Math.PI / 180;
/** The camera of the X-ray concepts (the viewing box faces it). */
export const XRAY_CAM = { position: [-0.1, 0.25, 3.7] as [number, number, number], target: [-0.1, 0.0, 0] as [number, number, number] };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------------------------------------------------------------
// Regions, views and findings
// ---------------------------------------------------------------------------------------------------------------------

export interface XView {
  label: string;
  /** turn of the body about the vertical: 90 front to the detector (PA), -90 back to the detector (AP), 0 left side to
   *  the detector, 180 right side to the detector */
  yaw: number;
  sid: number; // cm
  tilt?: number; // beam angle, degrees, + toward the head
  display: 'frontal' | 'lateral';
  arms?: 'up';
  legRot?: number; // internal rotation of both legs (degrees)
  /** what a good picture of this view shows */
  check: string;
}
export interface XRegion {
  label: string;
  centre: [number, number, number];
  det: [number, number]; // detector width, height (m)
  px: number; // pixels across
  limb?: 'armR' | 'legR';
  views: Record<string, XView>;
  findings: Record<string, string>;
  /** the grey that is shown black (a share of the white level): chests are shown with more contrast */
  floor: number;
  names: string[];
}

export const XREGIONS: Record<string, XRegion> = {
  chest: {
    label: 'Chest', centre: [0, 1.25, -0.02], det: [0.36, 0.43], px: 300, floor: 0.42,
    views: {
      pa: { label: 'PA (back to the tube, 180 cm)', yaw: 90, sid: 180, display: 'frontal', check: 'Scapulae out of the lung fields, medial ends of the clavicles equally spaced from the spinous processes, deep breath in (about 10 posterior ribs above the diaphragm).' },
      ap: { label: 'AP (back to the detector, 100 cm)', yaw: -90, sid: 100, display: 'frontal', check: 'Used when the patient cannot stand: the heart is further from the detector and the tube closer, so the heart looks larger. Do not judge heart size on an AP film.' },
      lat: { label: 'Left lateral (arms raised)', yaw: 0, sid: 180, display: 'lateral', arms: 'up', check: 'The posterior ribs superimposed, the arms raised out of the chest, the vertebrae getting darker from top to bottom.' },
    },
    findings: { normal: 'Normal', cardiomegaly: 'Enlarged heart (cardiomegaly)', 'rml-pneumonia': 'Right middle lobe pneumonia', 'rll-pneumonia': 'Right lower lobe pneumonia', pneumothorax: 'Right pneumothorax', effusion: 'Left pleural effusion' },
    names: ['Clavicle', 'Scapula', 'Humerus', 'Manubrium of sternum', 'Vertebra T4', 'Vertebra T10'],
  },
  pelvis: {
    label: 'Pelvis and hips', centre: [0, 0.9, -0.015], det: [0.43, 0.35], px: 344, floor: 0.3,
    views: {
      ap: { label: 'AP pelvis (feet turned in 15°)', yaw: -90, sid: 100, legRot: 15, display: 'frontal', check: 'Symmetrical obturator foramina and iliac wings, the coccyx in line with the symphysis, the femoral necks in profile (legs turned in 15°), the lesser trochanters only just seen.' },
      frog: { label: 'Frog-leg lateral (hips bent and turned out)', yaw: -90, sid: 100, display: 'frontal', check: 'Both hips flexed, abducted and turned out: the femoral heads and necks seen side-on, used in children for Perthes disease and slipped capital femoral epiphysis.' },
    },
    findings: { normal: 'Normal', 'neck-fracture': 'Right femoral neck fracture', 'hip-dislocation': 'Right posterior hip dislocation' },
    names: ['Hip bone', 'Sacrum', 'Femur', 'Vertebra L5', 'Coccyx'],
  },
  lumbar: {
    label: 'Lumbar spine', centre: [0, 1.05, -0.03], det: [0.3, 0.43], px: 270, floor: 0.3,
    views: {
      ap: { label: 'AP lumbar spine', yaw: -90, sid: 100, display: 'frontal', check: 'Spinous processes midway between the pedicles; T12 to the sacrum on the film.' },
      lat: { label: 'Lateral lumbar spine (left side to the detector, arms forward)', yaw: 0, sid: 100, display: 'lateral', arms: 'up', check: 'The end plates seen as single lines (beam along the disc spaces), the posterior margins of the bodies superimposed.' },
    },
    findings: { normal: 'Normal', wedge: 'Wedge compression fracture of L1', listhesis: 'Spondylolisthesis of L5 on S1' },
    names: ['Vertebra L1', 'Vertebra L3', 'Vertebra L5', 'Sacrum', 'Twelfth rib'],
  },
  shoulder: {
    label: 'Right shoulder', centre: [-0.165, 1.36, -0.03], det: [0.24, 0.3], px: 260, floor: 0.25,
    views: {
      ap: { label: 'AP (true AP of the body)', yaw: -90, sid: 100, display: 'frontal', check: 'Because the scapula lies at about 35 to 45° to the chest wall, the humeral head overlaps the glenoid and the joint space is hidden.' },
      grashey: { label: 'Grashey (turned 40° toward the shoulder)', yaw: -50, sid: 100, display: 'frontal', check: 'The body turned so the scapula is flat on the detector: the beam runs along the glenoid face and the joint space is seen clear.' },
      y: { label: 'Scapular Y (turned 50° the other way)', yaw: -150, sid: 100, display: 'lateral', check: 'The scapula seen edge-on as a Y; the humeral head should sit over the centre of the Y. Used to see a dislocation.' },
    },
    findings: { normal: 'Normal', 'ant-dislocation': 'Anterior dislocation' },
    names: ['Clavicle', 'Scapula', 'Humerus', 'First rib', 'Second rib'],
  },
  wrist: {
    label: 'Right wrist and hand', centre: [-0.265, 0.84, 0.02], det: [0.16, 0.22], px: 340, limb: 'armR', floor: 0.3,
    views: {
      pa: { label: 'PA (palm on the detector)', yaw: 90, sid: 100, display: 'frontal', check: 'Radius and ulna side by side, the radial styloid in profile, the carpal bones separated by even joint spaces.' },
      lat: { label: 'Lateral (ulnar side on the detector)', yaw: 0, sid: 100, display: 'lateral', check: 'Radius and ulna superimposed; the lunate cup on the radius and the capitate in the lunate in a line (the column of radius, lunate and capitate).' },
      obl: { label: 'Oblique (turned 45°)', yaw: 45, sid: 100, display: 'frontal', check: 'The trapezium, the scaphoid tubercle and the bases of the outer metacarpals opened out.' },
      scaphoid: { label: 'Scaphoid view (beam 20° toward the elbow)', yaw: 90, sid: 100, tilt: 20, display: 'frontal', check: 'The scaphoid is tilted toward the palm, so on a plain PA it is foreshortened; angling the beam toward the elbow (and ulnar deviation, not posed here) shows its full length and its waist.' },
    },
    findings: { normal: 'Normal', 'scaphoid-fracture': 'Scaphoid waist fracture' },
    names: ['Radius', 'Ulna', 'Scaphoid bone', 'Lunate bone', 'Capitate bone', 'Hamate bone', 'Third metacarpal bone'],
  },
  knee: {
    label: 'Right knee', centre: [-0.085, 0.43, -0.02], det: [0.24, 0.3], px: 240, limb: 'legR', floor: 0.3,
    views: {
      ap: { label: 'AP (standing)', yaw: -90, sid: 100, display: 'frontal', check: 'The patella over the middle of the femur, the joint space even medially and laterally; standing films show narrowing that lying films miss.' },
      lat: { label: 'Lateral (beam 5° toward the head)', yaw: 180, sid: 100, tilt: 5, display: 'lateral', check: 'The femoral condyles superimposed (the medial condyle is lower, so the beam is angled 5 to 7° toward the head); the patellofemoral joint open.' },
    },
    findings: { normal: 'Normal', oa: 'Osteoarthritis (medial joint space narrowing)' },
    names: ['Femur', 'Tibia', 'Fibula', 'Patella'],
  },
  tibia: {
    label: 'Right lower leg (fracture and healing)', centre: [-0.088, 0.25, -0.03], det: [0.18, 0.4], px: 300, limb: 'legR', floor: 0.3,
    views: {
      ap: { label: 'AP', yaw: -90, sid: 100, display: 'frontal', check: 'Two views at right angles, with the joint above and the joint below on the film: a fracture or a displacement can be missed on one view.' },
      lat: { label: 'Lateral', yaw: 180, sid: 100, display: 'lateral', check: 'The second view at a right angle to the first; displacement and angulation are measured on both.' },
    },
    findings: { normal: 'Normal', fracture: 'Fracture of the tibial shaft' },
    names: ['Tibia', 'Fibula', 'Femur', 'Talus', 'Callus (healing woven bone)'],
  },
  ankle: {
    label: 'Right ankle', centre: [-0.082, 0.075, -0.04], det: [0.24, 0.3], px: 340, limb: 'legR', floor: 0.3,
    views: {
      ap: { label: 'AP', yaw: -90, sid: 100, display: 'frontal', check: 'The fibula overlaps the tibia and the talus: the lateral gutter of the joint is hidden.' },
      mortise: { label: 'Mortise (leg turned in 15 to 20°)', yaw: -72, sid: 100, display: 'frontal', check: 'The intermalleolar line parallel to the detector: the joint space is seen even all round the talus (medial clear space, roof and lateral gutter).' },
      lat: { label: 'Lateral (outer side on the detector)', yaw: 180, sid: 100, display: 'lateral', check: 'The talar dome as one curve, the fibula over the back of the tibia, the base of the fifth metatarsal on the film.' },
    },
    findings: { normal: 'Normal', 'weber-b': 'Weber B fracture of the fibula' },
    names: ['Tibia', 'Fibula', 'Talus', 'Calcaneus', 'Navicular bone'],
  },
};

const SIDE = (x: number) => (x < -0.003 ? ' (right)' : x > 0.003 ? ' (left)' : '');
const nice = (n: string) => n.replace(/\.\d+$/, '').replace(/ \((left|right)\)$/, '').replace(/(\d{3})$/, '');

// ---------------------------------------------------------------------------------------------------------------------

export async function buildImaging(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadAll = async (url: string, keep: (n: string) => boolean) => {
    const out: { name: string; geo: THREE.BufferGeometry }[] = [];
    try {
      const g = await loader.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ');
        if (keep(nm)) out.push({ name: nm, geo: bakeWorld(o.geometry, o.matrixWorld) });
      });
    } catch { /* the picture is made without it */ }
    return out;
  };
  const mirrorGeo = (g: THREE.BufferGeometry) => {
    const h = g.clone();
    h.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    const ix = h.getIndex();
    if (ix) {
      const a = ix.array as unknown as number[];
      for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    }
    h.computeVertexNormals();
    return h;
  };
  const SKINS = ['thorax', 'abdomen', 'spine', 'pelvis', 'upper-limb', 'lower-limb'];
  const [parts, skinSets, organs] = await Promise.all([
    loadParts(bases),
    Promise.all([...SKINS.map((r) => loadAll(`${bases.base}/${r}/skin.glb`, () => true).then((l) => l.map((x) => ({ ...x, region: r })))),
      loadAll(`${bases.headBase}/head-neck/skin.glb`, () => true).then((l) => l.map((x) => ({ ...x, region: 'head-neck' })))]),
    loadAll(`${bases.base}/thorax/organ.glb`, (n) => /lobe of (left|right) lung|^Trachea|^(Left|Right) (atrium|ventricle)/.test(n)),
  ]);
  const rig: Rig = buildRig(parts);

  // ----- scene -----
  const root = new THREE.Group();
  const yawG = new THREE.Group(); // turns the patient about the region centre
  const body = new THREE.Group(); // body coordinates, shifted so the region centre is at the origin
  root.add(yawG);
  yawG.add(body);
  body.add(rig.root);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  // bones: each its own material, so one can be lit when it is named
  type Bone = { mesh: THREE.Mesh; name: string; film?: FilmMesh; limb: string; small: boolean };
  const bones: Bone[] = [];
  rig.root.updateMatrixWorld(true);
  const limbOf = (o: THREE.Object3D): string => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      if (/^(arm|fore|hand)-1$/.test(p.name)) return 'armR';
      if (/^(arm|fore|hand)1$/.test(p.name)) return 'armL';
      if (/^(thigh|shank|foot|toes)-1$/.test(p.name)) return 'legR';
      if (/^(thigh|shank|foot|toes)1$/.test(p.name)) return 'legL';
    }
    return 'trunk';
  };
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.75 });
  rig.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = boneMat.clone();
    const c = new THREE.Box3().setFromObject(o).getCenter(V());
    const n = nice(o.name);
    const name = /Vertebra|Sacrum|Coccyx|Sternum|sternum|Manubrium|Xiphoid|Atlas|Axis|Occipital|Frontal|Mandible|Hyoid/.test(n) ? n : n + SIDE(c.x);
    bones.push({ mesh: o, name: name.replace(/^Vertebra (\w+)$/, 'Vertebra $1'), limb: limbOf(o), small: /phalanx|carp|metacarp|metatars|Scaphoid|Lunate|Triquetrum|Pisiform|Trapez|Capitate|Hamate|cuneiform|Navicular|Cuboid|Sesamoid/.test(n) });
  });
  const boneBy = (re: RegExp, side?: 'right' | 'left') => bones.find((b) => re.test(b.name) && (!side || b.name.endsWith(`(${side})`)));

  // skin: see-through, carried rigidly (only the bones are posed)
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77f, roughness: 0.8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  /** part: for an arm, the skin over the shoulder and the side of the chest (kept when the arms are raised, because the
   *  skin does not follow the bones) */
  type Skin = { mesh: THREE.Mesh; film: FilmMesh; limb: string; part?: { mesh: THREE.Mesh; film: FilmMesh } };
  const skins: Skin[] = [];
  for (const set of skinSets)
    for (const s of set) {
      const make = (geo: THREE.BufferGeometry, limb: string) => {
        const m = new THREE.Mesh(geo, skinMat);
        m.renderOrder = 4;
        body.add(m);
        const f = filmMesh('Skin', 'skin', geo);
        f.group = limb === 'trunk' || limb.startsWith('arm') ? 'body' : limb;
        const sk: Skin = { mesh: m, film: f, limb };
        if (limb.startsWith('arm')) {
          const pg = keepTris(geo, (c) => Math.abs(c.x) < 0.165 + Math.max(0, c.y - 1.2) * 0.35);
          const pm = new THREE.Mesh(pg, skinMat);
          pm.renderOrder = 4;
          pm.visible = false;
          body.add(pm);
          const pf = filmMesh('Skin', 'skin', pg);
          pf.group = 'body';
          sk.part = { mesh: pm, film: pf };
        }
        skins.push(sk);
      };
      // the limb pieces reach a little over the midline (onto the other side): keep the right side only, then mirror it
      if (s.region === 'upper-limb') { const g = rightOnly(s.geo); make(g, 'armR'); make(mirrorGeo(g), 'armL'); }
      else if (s.region === 'lower-limb') { const g = rightOnly(s.geo); make(g, 'legR'); make(mirrorGeo(g), 'legL'); }
      else make(s.geo, 'trunk');
    }
  // the body outline for the soft tissue: the trunk (with the skin over the shoulders), each arm and each leg
  const geosOf = (limb: string) => skins.filter((x) => x.limb === limb).map((x) => x.mesh.geometry);
  const armR0 = geosOf('armR'), legR0 = geosOf('legR');
  const hulls = {
    trunk: hullMesh('Trunk', [...geosOf('trunk'), ...skins.filter((x) => x.part).map((x) => x.part!.mesh.geometry)], (p) => p.y > 0.84),
    armR: hullMesh('Right arm', armR0, (p) => p.x < -0.16),
    armL: hullMesh('Left arm', geosOf('armL'), (p) => p.x > 0.16),
    legR: hullMesh('Right leg', legR0, (p) => p.y < 0.98),
    legL: hullMesh('Left leg', geosOf('legL'), (p) => p.y < 0.98),
  };

  // lungs, airway and heart (the heart is soft tissue on a radiograph; it is measured, and grown for cardiomegaly)
  const lungMat = new THREE.MeshStandardMaterial({ color: 0xf2a7b3, roughness: 0.7, transparent: true, opacity: 0.18, depthWrite: false });
  const heartMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.7, transparent: true, opacity: 0.3, depthWrite: false });
  type Lobe = { name: string; mesh: THREE.Mesh; geo: THREE.BufferGeometry; film: FilmMesh };
  const lobes: Lobe[] = [];
  const heartGeos: THREE.BufferGeometry[] = [];
  let trachea: FilmMesh | undefined;
  const organG = new THREE.Group();
  body.add(organG);
  for (const o of organs) {
    if (/lobe/.test(o.name)) {
      const m = new THREE.Mesh(o.geo, lungMat);
      m.renderOrder = 3;
      organG.add(m);
      const f = filmMesh(o.name, 'lung', o.geo);
      f.tissue = true;
      lobes.push({ name: o.name, mesh: m, geo: o.geo, film: f });
    } else if (/Trachea/.test(o.name)) trachea = filmMesh('Trachea', 'air', o.geo);
    else {
      heartGeos.push(o.geo);
      const m = new THREE.Mesh(o.geo, heartMat);
      m.userData.heart = true; // (the viewer clones materials, so the heart is found by this mark)
      m.renderOrder = 3;
      organG.add(m);
    }
  }
  const heartPts: THREE.Vector3[] = [];
  for (const g of heartGeos) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 3) heartPts.push(V().fromBufferAttribute(p as THREE.BufferAttribute, i)); }
  const heartC = heartPts.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, heartPts.length));
  const heartFilm = heartGeos.length ? filmMesh('Heart', 'lung', mergeGeos(heartGeos)) : undefined;

  // ----- the room: tube, beam, detector, viewing box -----
  const room = new THREE.Group();
  root.add(room);
  const tubeG = new THREE.Group();
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.26, 24), new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.5, metalness: 0.3 }));
  housing.rotation.x = Math.PI / 2;
  const coll = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.1), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 }));
  coll.position.x = 0.1;
  tubeG.add(housing, coll);
  room.add(tubeG);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  const beamMesh = new THREE.Mesh(new THREE.BufferGeometry(), beamMat);
  beamMesh.renderOrder = 6;
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.8 });
  const beamEdges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
  const ctrMat = new THREE.LineDashedMaterial({ color: 0xdc2626, dashSize: 0.03, gapSize: 0.02 });
  const centralRay = new THREE.Line(new THREE.BufferGeometry(), ctrMat);
  room.add(beamMesh, beamEdges, centralRay);
  const detector = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));
  room.add(detector);
  const viewBox = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0b1220 }));
  frame.position.z = -0.002;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenMat);
  viewBox.add(frame, screen);
  root.add(viewBox);
  const marks = new THREE.Group(); // measurement lines drawn on the viewing box
  viewBox.add(marks);

  const tTube = tag('#475569', 'name');
  const tDet = tag('#475569', 'name');
  const tRay = tag('#dc2626', 'tag');
  const tSide = tag('#0f172a', 'name');
  const tSide2 = tag('#0f172a', 'name');
  const tView = tag('#0f172a', 'tag');
  const tNorm = tag('#16a34a', 'tag');
  const tAbn = tag('#b91c1c', 'tag');
  const sidLine = measureLine('#7c3aed', 'Distance from the tube to the detector');
  const ctrA = tag('#dc2626', 'measure', 'Heart width');
  const ctrB = tag('#2563eb', 'measure', 'Chest width');
  const pickTag = nameTag('#f97316');
  const nameTags = Array.from({ length: 8 }, () => nameTag());
  for (const t of [tTube, tDet, tRay, tSide, tSide2, tView, tNorm, tAbn]) { root.add(t.object); labels.push(t.object); }
  root.add(sidLine.object, sidLine.label);
  labels.push(sidLine.label);
  for (const t of [ctrA, ctrB]) { root.add(t.object); labels.push(t.object); }
  root.add(pickTag.object);
  labels.push(pickTag.object);
  for (const t of nameTags) { root.add(t.object); labels.push(t.object); }

  // ----- state -----
  let picked: Bone | undefined;
  let film: Film | undefined;
  let filmNormal: Film | undefined;
  let beam: Beam | undefined;
  let filmBones: Bone[] = []; // index in the film = position here
  let out: Readout[] = [];
  let tex: THREE.DataTexture | undefined;
  let texW = 0, texH = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;

  // abnormal shapes made once
  const spare = new Map<string, { a: THREE.Mesh; b: THREE.Mesh; host: THREE.Mesh }>();
  /** Cut a bone in two by a plane given in the body's rest frame (point, normal); both pieces are closed (the cut is
   *  capped), so the picture counts them correctly. Piece b is on the side the normal points away from. */
  const cutOnce = (key: string, b: Bone | undefined, plane: () => [THREE.Vector3, THREE.Vector3] | undefined) => {
    if (!b) return undefined;
    let s = spare.get(key);
    if (!s) {
      const pl = plane();
      if (!pl) return undefined;
      const at = (b.mesh.parent?.userData.at as THREE.Vector3 | undefined) ?? V();
      b.mesh.updateMatrix();
      const g = b.mesh.geometry.clone().applyMatrix4(b.mesh.matrix); // the joint's frame
      const [ga, gb] = cutClosed(g, pl[0].clone().sub(at), pl[1]);
      const a = new THREE.Mesh(ga, (b.mesh.material as THREE.Material).clone());
      const c = new THREE.Mesh(gb, (b.mesh.material as THREE.Material).clone());
      a.name = c.name = b.mesh.name;
      b.mesh.parent!.add(a, c);
      a.visible = c.visible = false;
      s = { a, b: c, host: b.mesh };
      spare.set(key, s);
    }
    return s;
  };
  /** points of a bone in the body's rest frame */
  const restPts = (b: Bone) => {
    const at = (b.mesh.parent?.userData.at as THREE.Vector3 | undefined) ?? V();
    b.mesh.updateMatrix();
    const pa = b.mesh.geometry.getAttribute('position');
    const r: THREE.Vector3[] = [];
    for (let i = 0; i < pa.count; i++) r.push(V().fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(b.mesh.matrix).add(at));
    return r;
  };
  const wedge = new Map<THREE.Mesh, { normal: THREE.BufferGeometry; wedged: THREE.BufferGeometry }>();

  // ----- a tibial shaft fracture: pattern, displacement, angulation, shortening and healing -----
  const tib = boneBy(/^Tibia/, 'right');
  const tibAt = (tib?.mesh.parent?.userData.at as THREE.Vector3 | undefined) ?? V();
  const tibRest = tib ? restPts(tib) : [];
  const FY = 0.235; // the fracture level: the middle third of the shaft
  const ring = tibRest.filter((p) => Math.abs(p.y - FY) < 0.015); // the mesh is coarse: a band of the shaft
  const rb = new THREE.Box3().setFromPoints(ring.length ? ring : [V(-0.085, FY, -0.03)]);
  const F = rb.getCenter(V()).setY(FY); // the middle of the shaft there
  const shaftR = Math.max(0.009, (rb.max.x - rb.min.x + rb.max.z - rb.min.z) / 4);
  type Frac = { pieces: THREE.Mesh[]; distal: THREE.Mesh; butterfly?: THREE.Mesh };
  const fracs = new Map<string, Frac>();
  const PATTERN: Record<string, THREE.Vector3[]> = {
    transverse: [V(0, 1, 0)],
    oblique: [V(0.57, 0.82, 0)],
    spiral: [V(0.5, 0.62, 0.6)],
    comminuted: [V(0.45, 0.89, 0), V(-0.45, 0.89, 0)],
  };
  function fracture(pattern: string): Frac | undefined {
    if (!tib) return undefined;
    let fr = fracs.get(pattern);
    if (fr) return fr;
    tib.mesh.updateMatrix();
    const g = tib.mesh.geometry.clone().applyMatrix4(tib.mesh.matrix);
    const ns = PATTERN[pattern] ?? PATTERN.transverse;
    const P0 = F.clone().sub(tibAt);
    const mk = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, (tib.mesh.material as THREE.Material).clone());
      m.name = tib.mesh.name;
      m.visible = false;
      m.matrixAutoUpdate = false;
      tib.mesh.parent!.add(m);
      return m;
    };
    if (ns.length === 1) {
      const [up, low] = cutClosed(g, P0, ns[0]);
      fr = { pieces: [mk(up), mk(low)], distal: undefined as unknown as THREE.Mesh };
      fr.distal = fr.pieces[1];
    } else {
      // a wedge (butterfly) fragment between two cuts
      const [up, rest] = cutClosed(g, P0.clone().add(V(0, 0.01, 0)), ns[0]);
      const [mid, low] = cutClosed(rest, P0.clone().add(V(0, -0.01, 0)), ns[1]);
      fr = { pieces: [mk(up), mk(mid), mk(low)], distal: undefined as unknown as THREE.Mesh };
      fr.distal = fr.pieces[2];
      fr.butterfly = fr.pieces[1];
    }
    fracs.set(pattern, fr);
    return fr;
  }
  // callus: a ring of woven bone round the fracture, fluffy at its surface
  const callusMat = new THREE.MeshStandardMaterial({ color: 0xf2e6c4, roughness: 0.9, transparent: true, opacity: 0.85 });
  const callus = new THREE.Mesh(new THREE.BufferGeometry(), callusMat);
  callus.name = 'Callus (healing woven bone)';
  callus.visible = false;
  tib?.mesh.parent?.add(callus);
  const callusBone: Bone = { mesh: callus, name: 'Callus (healing woven bone)', limb: 'legR', small: false };
  bones.push(callusBone);
  function setCallus(bulge: number, len: number) {
    const prof: THREE.Vector2[] = [];
    const n = 24;
    let seed = 99;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i <= n; i++) { const t = i / n; prof.push(new THREE.Vector2(shaftR * 1.02 + bulge * Math.pow(Math.sin(Math.PI * t), 0.8) * (0.7 + 0.6 * rnd()), -len / 2 + len * t)); }
    for (let i = n; i >= 0; i--) { const t = i / n; prof.push(new THREE.Vector2(shaftR * 0.98, -len / 2 + len * t)); }
    const g = new THREE.LatheGeometry(prof, 36);
    // woven bone is lumpy: push each point of the outer surface in or out a little
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      const r = Math.hypot(pa.getX(i), pa.getZ(i));
      if (r <= shaftR * 1.0) continue;
      const k = 1 + (rnd() - 0.5) * 0.25 * (bulge / Math.max(r, 1e-6));
      pa.setXYZ(i, pa.getX(i) * k, pa.getY(i), pa.getZ(i) * k);
    }
    g.computeVertexNormals();
    g.translate(F.x - tibAt.x, F.y - tibAt.y, F.z - tibAt.z);
    callus.geometry.dispose();
    callus.geometry = g;
    callusBone.film = undefined;
  }
  const HEAL: Record<string, { label: string; callus: number; density: number; fill: number; widen: number; text: string }> = {
    fresh: { label: 'Just broken', callus: 0, density: 0, fill: 0, widen: 0.0025, // stage 98: a gap the picture can show (before 0: invisible)
      text: 'A sharp, clean fracture line; the soft tissue round it is swollen (haematoma).' },
    w2: { label: 'About 2 weeks', callus: 0, density: 0, fill: 0, widen: 0.0035, text: 'The ends are absorbed a little, so the line looks wider and less sharp; the soft callus (cartilage and fibrous tissue) is not seen on X-ray yet.' },
    w6: { label: 'About 6 weeks', callus: 0.007, density: 0.45, fill: 0.15, widen: 0.0015, text: 'Hard callus: fluffy, cloudy new bone round the fracture, less dense than the cortex; the line is still seen.' },
    w12: { label: 'About 3 months', callus: 0.0055, density: 0.8, fill: 0.6, widen: 0, text: 'The callus bridges the gap and is denser; the line is fading. Bridging on three of the four cortices (AP and lateral) is the usual sign of union.' },
    y1: { label: 'About a year', callus: 0.0012, density: 1, fill: 1, widen: 0, text: 'Remodelled: the callus has been reshaped toward the normal bone and the line is gone; a little thickening may remain.' },
  };

  let intactTib: number | undefined; // share of density given to the unbroken tibia while the line mends
  /** Put the body, the room and the finding in place for one picture. */
  function setup(region: XRegion, view: XView, finding: string) {
    const d = newDofs();
    d.keepLegsVertical = true;
    if (view.arms === 'up') { d.arms[0].flex = 175; d.arms[1].flex = 175; }
    const lr = view.legRot ?? 0;
    const extra = num('legrot', 0);
    for (const L of d.legs) L.rot = -(lr + (region.label.startsWith('Pelvis') ? extra : 0));
    if (view.label.startsWith('Frog')) for (const L of d.legs) { L.flex = 40; L.abd = 40; L.rot = 45; L.knee = 60; }
    // findings that move bones
    if (finding === 'hip-dislocation') Object.assign(d.legs[0], { flex: 30, abd: -15, rot: -30 });
    if (finding === 'neck-fracture') Object.assign(d.legs[0], { rot: 50 });
    if (finding === 'ant-dislocation') Object.assign(d.arms[0], { abd: 15, rot: 30 });
    applyDofs(rig, d);
    // translations after the pose
    const thighR = rig.legs[0].thigh;
    thighR.userData.rest ??= thighR.position.clone();
    thighR.position.copy(thighR.userData.rest);
    if (finding === 'hip-dislocation') thighR.position.add(V(0.01, 0.035, -0.035));
    if (finding === 'neck-fracture') thighR.position.add(V(-0.004, 0.018, 0));
    const armR = rig.arms[0].arm;
    armR.userData.rest ??= armR.position.clone();
    armR.position.copy(armR.userData.rest);
    if (finding === 'ant-dislocation') armR.position.add(V(0.035, -0.05, 0.04));
    const L5 = rig.level.L5;
    L5.userData.rest ??= L5.position.clone();
    L5.position.copy(L5.userData.rest);
    if (finding === 'listhesis') L5.position.add(V(0, 0, 0.014));
    const shank = rig.legs[0].shank;
    // stage 98: varus tilt only; the 2 mm lift that was here also closed the lateral side (6.7 to 1.5 mm)
    if (finding === 'oa') shank.rotation.z += 3.5 * D2R;
    // split bones
    const fem = boneBy(/^Femur/, 'right');
    const neck = cutOnce('neck', fem, () => {
      // across the middle of the neck, square to the line from the head to the greater trochanter
      const ps = restPts(fem!);
      const top = Math.max(...ps.map((p) => p.y));
      const up = ps.filter((p) => p.y > top - 0.08);
      const mx = Math.max(...up.map((p) => p.x)), mn = Math.min(...up.map((p) => p.x));
      const hd = up.filter((p) => p.x > mx - 0.025), gt = up.filter((p) => p.x < mn + 0.015);
      const H = hd.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / hd.length), G = gt.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / gt.length);
      const n = G.clone().sub(H).normalize();
      return [H.clone().lerp(G, 0.42), n]; // b (the far side from the normal): the head
    });
    if (neck && fem) {
      const on = finding === 'neck-fracture';
      fem.mesh.visible = !on;
      neck.a.visible = neck.b.visible = on;
      // the head stays in the socket: it is carried by the pelvis, not the thigh
      if (on && neck.b.parent !== rig.pelvis) rig.pelvis.attach(neck.b);
      if (!on && neck.b.parent === rig.pelvis) thighR.attach(neck.b);
    }
    const sca = boneBy(/^Scaphoid/, 'right');
    const scs = cutOnce('scaphoid', sca, () => {
      const ps = restPts(sca!);
      const c = ps.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / ps.length);
      return [c, longAxis(ps, c)]; // across the waist
    });
    if (sca && scs) {
      const on = finding === 'scaphoid-fracture';
      sca.mesh.visible = !on;
      scs.a.visible = scs.b.visible = on;
      // stage 98: the far piece pushed 2 mm away from the near one, in the direction that opens the waist as a dark line
      // on the scaphoid view (found by trying each direction on the picture; before, 1 mm almost along the beam
      // only moved its outline)
      if (on) scs.b.position.set(0.0015, -0.0015, 0);
      else scs.b.position.set(0, 0, 0);
    }
    const fib = boneBy(/^Fibula/, 'right');
    const fs = cutOnce('fibula', fib, () => {
      // an oblique line at the level of the joint, from low in front to high behind (Weber B)
      const ps = restPts(fib!);
      const y0 = Math.min(...ps.map((p) => p.y));
      const band = ps.filter((p) => Math.abs(p.y - (y0 + 0.035)) < 0.004);
      const c = band.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / Math.max(1, band.length));
      return [c, V(0, 1, 0.9).normalize()]; // b: the distal piece
    });
    if (fib && fs) {
      const on = finding === 'weber-b';
      fib.mesh.visible = !on;
      fs.a.visible = fs.b.visible = on;
      // stage 98: the distal piece moved down along the oblique line (a gap the mortise picture shows) and 2.5 mm outward
      const n = V(0, 1, 0.9).normalize();
      if (on) fs.b.position.set(-0.0025, 0, -0.0015).addScaledVector(n, -0.0024);
      else fs.b.position.set(0, 0, 0);
    }
    // tibial shaft fracture
    for (const fr of fracs.values()) for (const m of fr.pieces) m.visible = false;
    callus.visible = false;
    intactTib = undefined;
    if (tib) tib.mesh.visible = true; // stage 98: shown again for the normal picture (the compare view drew it without the tibia)
    if (tib && finding === 'fracture') {
      const fr = fracture(str('pattern', 'transverse'));
      const heal = HEAL[str('heal', 'fresh')] ?? HEAL.fresh;
      if (fr) {
        tib.mesh.visible = false;
        const P = F.clone().sub(tibAt);
        const disp = num('displace', 0) / 1000, ang = num('angle', 0) * D2R, sh = num('shorten', 0) / 1000;
        for (const m of fr.pieces) { m.visible = true; m.matrix.identity(); }
        const spiral = str('pattern', 'transverse') === 'spiral' ? 12 * D2R : 0;
        // the distal piece: moved sideways (to the outer side, -x), tipped about the fracture and pulled up (overlap)
        fr.distal.matrix = new THREE.Matrix4().makeTranslation(P.x - disp, P.y + sh - heal.widen, P.z)
          .multiply(new THREE.Matrix4().makeRotationZ(ang)).multiply(new THREE.Matrix4().makeRotationY(spiral))
          .multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
        if (fr.butterfly) fr.butterfly.matrix.makeTranslation(-0.004 - disp / 2, sh / 2, 0);
        for (const m of fr.pieces) m.matrixWorldNeedsUpdate = true;
        if (heal.callus > 0) {
          setCallus(heal.callus + (disp > 0.003 ? 0.003 : 0), 0.05 + sh);
          callus.visible = true;
        }
        // a mending line: the whole bone at part density, the pieces at the rest (only where they still meet)
        if (heal.fill > 0 && disp < 0.003 && Math.abs(ang) < 6 * D2R && sh < 0.002) intactTib = heal.fill;
      }
    }
    // wedge fracture: the front of the L1 body pressed down toward its lower end plate
    const l1 = boneBy(/^Vertebra L1$/);
    if (l1) {
      let w = wedge.get(l1.mesh);
      if (!w) {
        const g = l1.mesh.geometry;
        const wg = g.clone();
        const p = wg.getAttribute('position') as THREE.BufferAttribute;
        const bb = new THREE.Box3().setFromBufferAttribute(p);
        const zFront = bb.max.z, zBack = bb.max.z - 0.035; // the body: its front 3.5 cm
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i), z = p.getZ(i);
          if (z < zBack) continue;
          const s = 1 - 0.45 * clamp((z - zBack) / (zFront - zBack), 0, 1);
          p.setY(i, bb.min.y + (y - bb.min.y) * s);
        }
        wg.computeVertexNormals();
        w = { normal: g, wedged: wg };
        wedge.set(l1.mesh, w);
      }
      l1.mesh.geometry = finding === 'wedge' ? w.wedged : w.normal;
      l1.film = undefined;
    }
    // the heart grows for cardiomegaly (drawn bigger too)
    organG.children.forEach((m) => {
      if (m.userData.heart) {
        const s = finding === 'cardiomegaly' ? 1.3 : 1;
        m.position.copy(heartC).multiplyScalar(1 - s);
        m.scale.setScalar(s);
      }
    });
    // pose and place the body
    const c = V(...region.centre);
    body.position.copy(c).multiplyScalar(-1);
    yawG.rotation.set(0, (view.yaw + num('rot', 0)) * D2R, 0);
    root.updateMatrixWorld(true);
    // what is in the picture
    const limb = region.limb;
    if (limb) for (const b of bones) if (b.limb !== limb) b.mesh.visible = false;
    for (const s of spare.values()) if (limb && bones.find((b) => b.mesh === s.host)!.limb !== limb) s.a.visible = s.b.visible = false;
    for (const s of skins) {
      const up = view.arms === 'up' && s.limb.startsWith('arm');
      s.mesh.visible = bool('skin', true) && (!limb || s.limb === limb) && !up;
      if (s.part) s.part.mesh.visible = bool('skin', true) && !limb && up;
    }
    organG.visible = !limb && region.label === 'Chest';
  }

  /** The left lung's extent in the body frame (x to the left, y up): its lowest point, height and side-to-side range. */
  let leftBox: { y0: number; h: number; x0: number; x1: number } | undefined;
  function leftLung() {
    if (leftBox) return leftBox;
    const bb = new THREE.Box3();
    for (const lb of lobes) if (/left/.test(lb.name)) bb.union(new THREE.Box3().setFromBufferAttribute(lb.geo.getAttribute('position') as THREE.BufferAttribute));
    leftBox = { y0: bb.min.y, h: bb.max.y - bb.min.y, x0: bb.min.x, x1: bb.max.x };
    return leftBox;
  }
  /** The top of the fluid of the effusion: about a third of the lung's height next to the heart, rising in a curve to
   *  about half its height at the side wall (the meniscus). */
  const effusionLevel = (x: number, y0: number, h: number, x0: number, x1: number) => {
    const t = clamp((x - x0) / Math.max(1e-6, x1 - x0), 0, 1);
    return y0 + h * (0.34 + 0.2 * Math.pow(t, 3));
  };
  /** Lungs as they are for the finding (some are reshaped), as film pieces. */
  const lungCache = new Map<string, FilmMesh[]>();
  function lungsFor(finding: string): FilmMesh[] {
    let l = lungCache.get(finding);
    if (l) return l;
    l = [];
    const isR = (n: string) => /right/.test(n);
    for (const lb of lobes) {
      if (finding === 'rml-pneumonia' && /Middle lobe/.test(lb.name)) continue; // filled with fluid and pus: no air
      if (finding === 'rll-pneumonia' && /Inferior lobe of right/.test(lb.name)) continue;
      if (finding === 'pneumothorax' && isR(lb.name)) {
        // the pleural space full of air, and the lung collapsed toward the hilum inside it
        const air = filmMesh(lb.name, 'air', lb.geo);
        l.push(air);
        const g = lb.geo.clone();
        const hil = V(-0.045, 1.3, -0.03);
        g.applyMatrix4(new THREE.Matrix4().makeTranslation(hil.x, hil.y, hil.z).multiply(new THREE.Matrix4().makeScale(0.62, 0.7, 0.75)).multiply(new THREE.Matrix4().makeTranslation(-hil.x, -hil.y, -hil.z)));
        const col = filmMesh(lb.name + ' collapsed', 'lung', g);
        col.factor = -MU.lung / MU.soft; // lung tissue back inside the air
        col.tissue = true;
        l.push(col);
        continue;
      }
      if (finding === 'effusion' && /left/.test(lb.name)) {
        // Stage 98: a moderate effusion that shows on a PA film. The fluid fills the lowest third of the left chest
        // (above the dome of the diaphragm, not only the deep recess behind it, which a PA film sees through the
        // abdomen) and climbs the side wall in a curve (the meniscus). Both left lobes are cut at the same level.
        const g = lb.geo.clone();
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        const { y0, h, x0, x1 } = leftLung();
        for (let i = 0; i < p.count; i++) {
          const lim = effusionLevel(p.getX(i), y0, h, x0, x1);
          if (p.getY(i) < lim) p.setY(i, lim);
        }
        const ef = filmMesh(lb.name, 'lung', g);
        ef.tissue = true;
        l.push(ef);
        continue;
      }
      l.push(lb.film);
    }
    if (trachea) l.push(trachea);
    if (finding === 'cardiomegaly' && heartFilm) {
      // the bigger heart pushes the lung aside: take away the air its extra width replaces
      const big = filmMesh('Heart big', 'lung', mergeGeos(heartGeos).applyMatrix4(new THREE.Matrix4().makeTranslation(heartC.x, heartC.y, heartC.z).multiply(new THREE.Matrix4().makeScale(1.3, 1.3, 1.3)).multiply(new THREE.Matrix4().makeTranslation(-heartC.x, -heartC.y, -heartC.z))));
      big.factor = -(1 - MU.lung / MU.soft);
      const small = filmMesh('Heart', 'lung', mergeGeos(heartGeos));
      small.factor = 1 - MU.lung / MU.soft;
      l.push(big, small);
    }
    lungCache.set(finding, l);
    return l;
  }

  function filmFor(region: XRegion, view: XView, finding: string): Film {
    // place the beam: horizontal along +x, angled by the tilt; detector against the body
    const tilt = ((view.tilt ?? 0) + num('tilt', 0)) * D2R;
    const sid = num('sid', view.sid) / 100;
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    // the far side of the body part along the beam (the detector touches it)
    let far = 0.05;
    const slab = region.det[1] / 2;
    const tmpV = V();
    for (const s of skins) {
      if (region.limb ? s.limb !== region.limb : view.arms === 'up' && s.limb.startsWith('arm')) continue;
      const pa = s.mesh.geometry.getAttribute('position');
      const m = new THREE.Matrix4().multiplyMatrices(inv, s.mesh.matrixWorld);
      for (let i = 0; i < pa.count; i += 7) {
        tmpV.fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(m);
        if (Math.abs(tmpV.y) < slab && Math.abs(tmpV.z) < region.det[0] / 2) far = Math.max(far, tmpV.x);
      }
    }
    const xDet = far + 0.01;
    const dir = V(Math.cos(tilt), Math.sin(tilt), 0);
    const C = dir.clone().multiplyScalar(xDet / Math.cos(tilt));
    const S = C.clone().addScaledVector(dir, -sid);
    // the picture's x axis: frontal views show the patient's right on the viewer's left; laterals as seen from the detector
    const yaw = (view.yaw + num('rot', 0)) * D2R;
    const rightW = V(-1, 0, 0).applyAxisAngle(V(0, 1, 0), yaw);
    const U = view.display === 'frontal' ? V(0, 0, rightW.z > 0 ? -1 : 1) : V(0, 0, -1);
    const [w, h] = region.det;
    const W = region.px, H = Math.round(region.px * (h / w));
    beam = { S, C, U, Wv: V(0, 1, 0), N: V(-1, 0, 0), w, h, W, H };
    if (!region.limb && lobes.length) {
      const Mo = new THREE.Matrix4().multiplyMatrices(inv, organG.matrixWorld);
      const mid = project(beam, V(0, 1.3, -0.03).applyMatrix4(Mo));
      beam.hila = [V(-0.055, 1.3, -0.035), V(0.055, 1.31, -0.035)].flatMap((p) => {
        const q = project(beam!, p.applyMatrix4(Mo));
        return q && mid ? [{ x: q.x, y: q.y, out: Math.sign(q.x - mid.x) || 1 }] : [];
      });
      if (view.display === 'lateral') beam.hila = [];
    }
    // the pieces in the picture
    const pieces: FilmMesh[] = [];
    filmBones = [];
    for (const b of bones) {
      if (!b.mesh.visible || b === callusBone) continue;
      if (region.limb && b.limb !== region.limb) continue;
      b.film ??= filmMesh(b.name, 'bone', b.mesh.geometry, b.small ? 0.0008 : 0.0018);
      b.film.matrix.multiplyMatrices(inv, b.mesh.matrixWorld);
      b.film.on = true;
      b.film.density = 1;
      pieces.push(b.film);
      filmBones.push(b);
    }
    if (tib && region.limb === 'legR') {
      const heal = HEAL[str('heal', 'fresh')] ?? HEAL.fresh;
      for (const fr of fracs.values())
        for (const m of fr.pieces) {
          if (!m.visible) continue;
          m.userData.film ??= filmMesh(tib.name, 'bone', m.geometry, 0.0018);
          const f = m.userData.film as FilmMesh;
          f.matrix.multiplyMatrices(inv, m.matrixWorld);
          f.density = 1 - (intactTib ?? 0);
          pieces.push(f);
          filmBones.push(tib);
        }
      if (intactTib !== undefined) {
        // the mended part of the line: the whole bone at the share of density already bridged
        tib.film ??= filmMesh(tib.name, 'bone', tib.mesh.geometry, 0.0018);
        const f = tib.film;
        f.matrix.multiplyMatrices(inv, tib.mesh.matrixWorld);
        f.density = intactTib;
        pieces.push(f);
        filmBones.push(tib);
      }
      if (callus.visible) {
        callusBone.film ??= filmMesh(callusBone.name, 'bone', callus.geometry, 0);
        callusBone.film.matrix.multiplyMatrices(inv, callus.matrixWorld);
        callusBone.film.density = heal.density * 2.2; // woven bone: the whole callus counted as cancellous, so it is scaled up
        pieces.push(callusBone.film);
        filmBones.push(callusBone);
      }
    }
    for (const s of spare.values())
      for (const m of [s.a, s.b]) {
        if (!m.visible) continue;
        const host = bones.find((b) => b.mesh === s.host)!;
        if (region.limb && host.limb !== region.limb) continue;
        m.userData.film ??= filmMesh(host.name, 'bone', m.geometry, host.small ? 0.0008 : 0.0018);
        const f = m.userData.film as FilmMesh;
        f.matrix.multiplyMatrices(inv, m.matrixWorld);
        pieces.push(f);
        filmBones.push(host);
      }
    // a limb on its own: its skin is one whole piece, so the ray's first and last skin surfaces are used (the gaps between
    // the fingers stay empty); the trunk: the outline slices
    const outline = region.limb ? skins.filter((x) => x.limb === region.limb).map((x) => x.film)
      : [hulls.trunk, hulls.legR, hulls.legL, ...(view.arms === 'up' ? [] : [hulls.armR, hulls.armL])];
    const mBody = new THREE.Matrix4().multiplyMatrices(inv, body.matrixWorld);
    for (const f of outline) { f.matrix.copy(mBody); f.on = true; f.group = f.name + (f.hull ? '' : region.limb); pieces.push(f); }
    if (!region.limb) {
      const mOrg = new THREE.Matrix4().multiplyMatrices(inv, organG.matrixWorld);
      for (const f of lungsFor(finding)) { f.matrix.copy(mOrg); f.on = true; pieces.push(f); }
    }
    // bones come first in the list so the film's bone index is their place in filmBones
    pieces.sort((a, b) => (a.kind === 'bone' ? 0 : 1) - (b.kind === 'bone' ? 0 : 1));
    return radiograph(beam, pieces);
  }

  // measurements on the picture (in mm on the detector)
  const toDet = (p: THREE.Vector3) => {
    const q = beam ? project(beam, p) : null;
    return q ? { x: ((q.x / beam!.W) - 0.5) * beam!.w * 1000, y: (0.5 - q.y / beam!.H) * beam!.h * 1000 } : { x: 0, y: 0 };
  };
  const ptsOf = (m: THREE.Mesh, every = 3) => {
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const pa = m.geometry.getAttribute('position');
    const r: THREE.Vector3[] = [];
    for (let i = 0; i < pa.count; i += every) r.push(V().fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(M));
    return r;
  };
  /** points in the body's own frame (x to the left, y up, z forward), each with its place in the room */
  const ptsB = (m: THREE.Mesh, every = 3) => {
    const toRoot = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(root.matrixWorld).invert(), m.matrixWorld);
    const toBody = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(body.matrixWorld).invert(), m.matrixWorld);
    const pa = m.geometry.getAttribute('position');
    const r: { b: THREE.Vector3; r: THREE.Vector3 }[] = [];
    for (let i = 0; i < pa.count; i += every) {
      const v = V().fromBufferAttribute(pa as THREE.BufferAttribute, i);
      r.push({ b: v.clone().applyMatrix4(toBody), r: v.applyMatrix4(toRoot) });
    }
    return r;
  };
  const mean = (q: { r: THREE.Vector3 }[]) => q.reduce((s2, p) => s2.add(p.r), V()).multiplyScalar(1 / Math.max(1, q.length));
  const span = (ps: THREE.Vector3[]) => {
    let a = Infinity, b = -Infinity;
    for (const p of ps) { const q = toDet(p); a = Math.min(a, q.x); b = Math.max(b, q.x); }
    return [a, b];
  };

  function measures(regionKey: string, viewKey: string, finding: string): Readout[] {
    const r: Readout[] = [];
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    if (!beam) return r;
    const odd = (p: THREE.Vector3) => p.distanceTo(beam!.S);
    // magnification at the centre of the part
    const sid = beam.S.distanceTo(beam.C), sod = V().distanceTo(beam.S);
    r.push({ label: 'Tube to detector (SID)', value: `${Math.round(sid * 100)} cm` });
    r.push({ label: 'Centre of the part to the detector (OID)', value: `${Math.round((sid - sod) * 100)} cm` });
    r.push({ label: 'Magnification at the centre (SID ÷ SOD)', value: `${(sid / sod).toFixed(2)} ×`, tone: sid / sod > 1.15 ? 'warn' : 'ok' });
    void odd;
    if (regionKey === 'chest' && viewKey !== 'lat' && heartPts.length && lobes.length) {
      const Mh = new THREE.Matrix4().multiplyMatrices(inv, organG.children.find((m) => m.userData.heart)!.matrixWorld);
      const hp = heartPts.map((p) => p.clone().applyMatrix4(Mh));
      const Mo = new THREE.Matrix4().multiplyMatrices(inv, organG.matrixWorld);
      const lp: THREE.Vector3[] = [];
      for (const lb of lobes) { const pa = lb.geo.getAttribute('position'); for (let i = 0; i < pa.count; i += 5) lp.push(V().fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(Mo)); }
      const [h0, h1] = span(hp), [t0, t1] = span(lp);
      const ctr = (h1 - h0) / (t1 - t0);
      r.push({ label: 'Heart width on the film', value: `${Math.round(h1 - h0)} mm` });
      r.push({ label: 'Chest width (inside the ribs) on the film', value: `${Math.round(t1 - t0)} mm` });
      r.push({ label: 'Cardiothoracic ratio', value: ctr.toFixed(2) + (ctr > 0.5 ? (viewKey === 'ap' ? ' (over 0.5, but AP films enlarge the heart)' : ' (over 0.5: enlarged)') : ' (0.5 or less: normal on a PA film)'), tone: ctr > 0.5 ? (viewKey === 'ap' ? 'warn' : 'bad') : 'ok' });
      // rotation: medial ends of the clavicles against the spinous process of T4
      const clR = boneBy(/^Clavicle/, 'right'), clL = boneBy(/^Clavicle/, 'left'), t4 = boneBy(/^Vertebra T4$/);
      if (clR && clL && t4) {
        const med = (b: Bone) => ptsOf(b.mesh).reduce((a, p) => (Math.abs(p.z) < Math.abs(a.z) ? p : a));
        const t4p = ptsOf(t4.mesh);
        const yawV = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), (XREGIONS.chest.views[viewKey].yaw + num('rot', 0)) * D2R);
        const spin = t4p.reduce((a, p) => (p.dot(yawV) < a.dot(yawV) ? p : a)); // the most posterior point
        const sx = toDet(spin).x, a = Math.abs(toDet(med(clR)).x - sx), b = Math.abs(toDet(med(clL)).x - sx);
        r.push({ label: 'Medial clavicle ends from the T4 spinous process', value: `right ${Math.round(a)} mm, left ${Math.round(b)} mm${Math.abs(a - b) > 6 ? ' (unequal: the patient is rotated)' : ' (equal: not rotated)'}`, tone: Math.abs(a - b) > 6 ? 'warn' : 'ok' });
      }
      // lines on the viewing box
      const y = toDet(heartC.clone().applyMatrix4(Mo)).y;
      if (bool('ctr', true)) {
        drawLine(ctrA, h0, y - 12, h1, y - 12, `Heart ${Math.round(h1 - h0)} mm`, [220, 38, 38]);
        drawLine(ctrB, t0, y + 25, t1, y + 25, `Chest ${Math.round(t1 - t0)} mm`, [37, 99, 235]);
      }
    }
    if (regionKey === 'pelvis') {
      const hR = boneBy(/^Hip bone/, 'right'), hL = boneBy(/^Hip bone/, 'left');
      if (hR && hL) {
        const wing = (b: Bone) => { const ps = ptsOf(b.mesh).filter((p) => p.y > 0.04 + 0); const [a, c] = span(ps); return c - a; };
        const a = wing(hR), b = wing(hL);
        r.push({ label: 'Iliac wing width on the film', value: `right ${Math.round(a)} mm, left ${Math.round(b)} mm${Math.abs(a - b) > 8 ? ' (unequal: the pelvis is turned)' : ''}`, tone: Math.abs(a - b) > 8 ? 'warn' : 'ok' });
      }
      const fem = boneBy(/^Femur/, 'right');
      if (fem && finding !== 'neck-fracture') {
        const ps = ptsB(fem.mesh);
        const top = Math.max(...ps.map((p) => p.b.y));
        const up = ps.filter((p) => p.b.y > top - 0.08);
        const xs = up.map((p) => p.b.x);
        // right femur: the head is the medial end (largest x), the greater trochanter the lateral end
        const head = up.filter((p) => p.b.x > Math.max(...xs) - 0.03);
        const gt = up.filter((p) => p.b.x < Math.min(...xs) + 0.015);
        const cH = mean(head), cG = mean(gt);
        const a = toDet(cH), b = toDet(cG);
        const onFilm = Math.hypot(a.x - b.x, a.y - b.y) / (sid / sod);
        const share = clamp(onFilm / (cH.distanceTo(cG) * 1000), 0, 1.2);
        r.push({ label: 'Right femoral neck shown (head to greater trochanter, corrected for magnification)', value: `${Math.round(share * 100)}% of its length${share < 0.85 ? ': foreshortened (the leg is turned out)' : ''}`, tone: share < 0.85 ? 'warn' : 'ok' });
      }
    }
    if (regionKey === 'lumbar' || (regionKey === 'chest' && viewKey === 'lat')) {
      const lv = rig.level.L3;
      const up = V(0, 1, 0).transformDirection(new THREE.Matrix4().multiplyMatrices(inv, lv.matrixWorld));
      const ray = V().sub(beam.S).normalize();
      const ang = 90 - Math.acos(clamp(Math.abs(up.dot(ray)), 0, 1)) / D2R;
      const off = 90 - ang;
      if (viewKey === 'lat' && regionKey === 'lumbar') {
        const ell = 40 * Math.sin(off * D2R);
        r.push({ label: 'Beam to the L3 end plate', value: `${off.toFixed(0)}°: the end plate is seen as ${ell < 3 ? 'a single line' : `an oval ${ell.toFixed(0)} mm high (a double outline)`}`, tone: ell < 3 ? 'ok' : 'warn' });
      }
      if (viewKey === 'ap' && regionKey === 'lumbar') {
        const l3 = boneBy(/^Vertebra L3$/);
        if (l3) {
          const ps = ptsOf(l3.mesh);
          const yawV = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), (XREGIONS.lumbar.views.ap.yaw + num('rot', 0)) * D2R);
          const sp = ps.reduce((a, p) => (p.dot(yawV) < a.dot(yawV) ? p : a));
          const [a, b] = span(ps.filter((p) => p.dot(yawV) > sp.dot(yawV) + 0.045));
          const offMm = toDet(sp).x - (a + b) / 2;
          r.push({ label: 'L3 spinous process from the middle of the body', value: `${Math.abs(offMm).toFixed(0)} mm${Math.abs(offMm) > 4 ? ' (off centre: the patient is rotated)' : ' (central)'}`, tone: Math.abs(offMm) > 4 ? 'warn' : 'ok' });
        }
      }
    }
    if (regionKey === 'shoulder') {
      const sc = boneBy(/^Scapula/, 'right'), hu = boneBy(/^Humerus/, 'right');
      if (sc && hu) {
        const hp = ptsOf(hu.mesh);
        const top = Math.max(...hp.map((p) => p.y));
        const head = hp.filter((p) => p.y > top - 0.045);
        const hc = head.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / head.length);
        const gl = ptsOf(sc.mesh, 1).filter((p) => p.distanceTo(hc) < 0.04);
        if (gl.length > 10) {
          const gc = gl.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / gl.length);
          const n = planeNormal(gl, gc);
          const ray = gc.clone().sub(beam.S).normalize();
          const ang = 90 - Math.acos(clamp(Math.abs(n.dot(ray)), 0, 1)) / D2R; // 0: the beam runs along the face
          r.push({ label: 'Beam to the glenoid face', value: `${Math.abs(ang).toFixed(0)}°${Math.abs(ang) < 12 ? ': along the face, the joint space is open' : ': across the face, the head overlaps the glenoid'}`, tone: Math.abs(ang) < 12 ? 'ok' : 'warn' });
        }
        const gap = finding === 'ant-dislocation';
        if (gap) r.push({ label: 'Humeral head', value: 'Below and in front of the glenoid, under the coracoid (subcoracoid)', tone: 'bad' });
      }
    }
    if (regionKey === 'wrist') {
      const sca = boneBy(/^Scaphoid/, 'right');
      if (sca) {
        const ps = ptsOf(sca.mesh, 1);
        const c = ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / ps.length);
        const ax = longAxis(ps, c);
        const len = Math.max(...ps.map((p) => p.clone().sub(c).dot(ax))) - Math.min(...ps.map((p) => p.clone().sub(c).dot(ax)));
        const a = toDet(c.clone().addScaledVector(ax, len / 2)), b = toDet(c.clone().addScaledVector(ax, -len / 2));
        const shown = Math.hypot(a.x - b.x, a.y - b.y) / (sid / sod) / (len * 1000);
        r.push({ label: 'Scaphoid length shown (corrected for magnification)', value: `${Math.round(shown * 100)}%${shown < 0.85 ? ': foreshortened, the waist is hard to see' : ': near its full length'}`, tone: shown < 0.85 ? 'warn' : 'ok' });
      }
      const ra = boneBy(/^Radius/, 'right'), ul = boneBy(/^Ulna/, 'right');
      if (ra && ul && viewKey === 'lat') {
        const low = (b: Bone) => { const ps = ptsOf(b.mesh); const y0 = Math.min(...ps.map((p) => p.y)); const q = ps.filter((p) => p.y < y0 + 0.02); return q.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / q.length); };
        const d = Math.abs(toDet(low(ra)).x - toDet(low(ul)).x);
        r.push({ label: 'Distal radius and ulna on the lateral', value: `${d.toFixed(0)} mm apart${d < 6 ? ' (superimposed: a true lateral)' : ' (not superimposed: the wrist is turned)'}`, tone: d < 6 ? 'ok' : 'warn' });
      }
    }
    if (regionKey === 'knee') {
      const fem = boneBy(/^Femur/, 'right');
      if (fem && viewKey === 'lat') {
        const ps = ptsB(fem.mesh);
        const y0 = Math.min(...ps.map((p) => p.b.y));
        const dist = ps.filter((p) => p.b.y < y0 + 0.04);
        const midX = dist.reduce((s2, p) => s2 + p.b.x, 0) / dist.length;
        // right knee: the medial condyle is toward the midline (larger x)
        const med = dist.filter((p) => p.b.x > midX), lat = dist.filter((p) => p.b.x <= midX);
        if (med.length && lat.length) {
          const lowP = (q: typeof dist) => q.reduce((a, p) => (p.b.y < a.b.y ? p : a)).r;
          const backP = (q: typeof dist) => q.filter((p) => p.b.y < y0 + 0.03).reduce((a, p) => (p.b.z < a.b.z ? p : a)).r;
          const dy = Math.abs(toDet(lowP(med)).y - toDet(lowP(lat)).y);
          const dx = Math.abs(toDet(backP(med)).x - toDet(backP(lat)).x);
          r.push({ label: 'Lowest points of the condyles on the film', value: `${dy.toFixed(0)} mm apart${dy < 3 ? ' (superimposed)' : ' (two outlines: change the beam angle)'}`, tone: dy < 3 ? 'ok' : 'warn' });
          r.push({ label: 'Back of the condyles on the film', value: `${dx.toFixed(0)} mm apart${dx < 4 ? ' (superimposed)' : ' (two outlines: the knee is turned)'}`, tone: dx < 4 ? 'ok' : 'warn' });
        }
      }
      if (viewKey === 'ap') {
        const tib = boneBy(/^Tibia/, 'right');
        if (fem && tib) {
          const fp = ptsB(fem.mesh), tp = ptsB(tib.mesh);
          const fy = Math.min(...fp.map((p) => p.b.y));
          const fd = fp.filter((p) => p.b.y < fy + 0.012);
          const mid = fd.reduce((s2, p) => s2 + p.b.x, 0) / fd.length;
          const gapAt = (side: number) => {
            // stage 98: rays in the body's frame. At each place across one compartment (1.2 to 3 cm from the middle),
            // straight up to the femur and straight down to the tibia, at depths from front to back; the beam sees
            // the narrowest gap at that place; the middle value across the compartment is reported (before: the single
            // lowest femur and highest tibia points, which the plateau rims and the tibial spine upset).
            const rc = new THREE.Raycaster();
            const toW = (x: number, y: number, z: number) => body.localToWorld(V(x, y, z));
            const zs = fp.map((p) => p.b.z), z0 = Math.min(...zs), z1 = Math.max(...zs);
            const gaps: number[] = [];
            for (let i = 0; i <= 8; i++) {
              const x = mid + side * (0.012 + (0.018 * i) / 8);
              let best = Infinity;
              for (let j = 1; j < 12; j++) {
                const z = z0 + ((z1 - z0) * j) / 12;
                const o1 = toW(x, fy + 0.03, z), o2 = toW(x, fy - 0.03, z);
                const down = toW(x, fy - 1, z).sub(o1).normalize(), up = toW(x, fy + 1, z).sub(o2).normalize();
                rc.set(o1, down);
                const ht = rc.intersectObject(tib.mesh, false)[0];
                rc.set(o2, up);
                const hf = rc.intersectObject(fem.mesh, false)[0];
                if (!ht || !hf) continue;
                const inv2 = new THREE.Matrix4().copy(root.matrixWorld).invert();
                const g = toDet(hf.point.clone().applyMatrix4(inv2)).y - toDet(ht.point.clone().applyMatrix4(inv2)).y;
                best = Math.min(best, g);
              }
              if (best < Infinity) gaps.push(Math.max(0, best));
            }
            gaps.sort((a, b) => a - b);
            return gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
          };
          const m = gapAt(1), l = gapAt(-1);
          r.push({ label: 'Joint space on the film (medial, lateral)', value: `${m.toFixed(1)} mm, ${l.toFixed(1)} mm${finding === 'oa' ? ' (medial narrowed)' : ''}`, tone: finding === 'oa' ? 'bad' : 'ok' });
        }
      }
    }
    if (regionKey === 'ankle' && viewKey !== 'lat') {
      const tal = boneBy(/^Talus/, 'right'), fib = boneBy(/^Fibula/, 'right');
      if (tal && fib) {
        const tp = ptsOf(tal.mesh), fp = ptsOf(fib.mesh);
        const top = Math.max(...tp.map((p) => p.y));
        const band = (q: THREE.Vector3[]) => span(q.filter((p) => p.y > top - 0.015 && p.y < top));
        const [t0, t1] = band(tp), [f0, f1] = band(fp);
        const ov = Math.min(t1, f1) - Math.max(t0, f0);
        r.push({ label: 'Lateral gutter (fibula over the talus) on the film', value: ov > 0.5 ? `${ov.toFixed(0)} mm overlap: the joint space is hidden` : `clear space ${(-ov).toFixed(0)} mm: open`, tone: ov > 0.5 ? 'warn' : 'ok' });
      }
    }
    return r;
  }

  // measuring lines are painted into the picture (long dashed lines in the scene would be cut short); the label sits at
  // the right-hand end
  let overlay: { x0: number; y0: number; x1: number; y1: number; rgb: [number, number, number] }[] = [];
  function drawLine(m: ReturnType<typeof tag>, x0: number, y0: number, x1: number, y1: number, t: string, rgb: [number, number, number]) {
    overlay.push({ x0, y0, x1, y1, rgb });
    m.set(onBox(x1, y1), t, true);
  }
  // a point on the detector (mm, x right, y up) to the viewing box in the scene; the abnormal picture is on the right
  let boxInfo = { w: 1, h: 1, ox: 0 };
  function onBox(xmm: number, ymm: number) {
    const fx = xmm / 1000 / beam!.w, fy = ymm / 1000 / beam!.h;
    return viewBox.localToWorld(V(boxInfo.ox + fx * boxInfo.w, fy * boxInfo.h, 0.004)).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
  }

  // ----- the picture -----
  function paint(region: XRegion, finding: string) {
    if (!film || !beam) return;
    const compare = bool('compare', false) && finding !== 'normal' && !!filmNormal;
    const W = film.W, H = film.H, gap = compare ? 6 : 0;
    const TW = compare ? W * 2 + gap : W;
    if (!tex || texW !== TW || texH !== H) {
      tex?.dispose();
      tex = new THREE.DataTexture(new Uint8Array(TW * H * 4), TW, H, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      texW = TW;
      texH = H;
      const sm = screen.material as THREE.MeshBasicMaterial; // the viewer's copy of the material
      sm.map = tex;
      sm.needsUpdate = true;
    }
    const exp = str('exposure', 'right');
    const white = (f: Film) => percentile(f, region.label === 'Chest' ? 0.96 : 0.995) * (exp === 'under' ? 0.55 : exp === 'over' ? 1.9 : 1);
    const floor = region.floor * (exp === 'over' ? 1.6 : 1);
    const img = (f: Film) => {
      const rgba = new Uint8Array(W * H * 4);
      const hi = white(compare ? filmNormal! : f);
      const pickIx = picked ? filmBones.findIndex((b) => b === picked) : -1;
      filmToRGBA(f, hi, rgba, (k) => (pickIx >= 0 && f === film && f.id[k] >= 0 && filmBones[f.id[k]] === picked ? [255, 150, 40] : null));
      // the floor: the darkest greys go black (film contrast)
      for (let k = 0; k < W * H * 4; k += 4) for (let c = 0; c < 3; c++) rgba[k + c] = clamp(((rgba[k + c] / 255 - floor) / (1 - floor)) * 255, 0, 255);
      return rgba;
    };
    const data = tex.image.data as Uint8Array;
    data.fill(20);
    const put = (src: Uint8Array, x0: number) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const s = (y * W + x) * 4, d = ((H - 1 - y) * TW + x0 + x) * 4; // texture rows run bottom to top
        data[d] = src[s]; data[d + 1] = src[s + 1]; data[d + 2] = src[s + 2]; data[d + 3] = 255;
      }
    };
    if (compare) { put(img(filmNormal!), 0); put(img(film), W + gap); } else put(img(film), 0);
    const x0p = compare ? W + gap : 0;
    for (const L of overlay) {
      const n = 200;
      for (let i = 0; i <= n; i++) {
        if (i % 8 > 4) continue; // dashed
        const xm = L.x0 + ((L.x1 - L.x0) * i) / n, ym = L.y0 + ((L.y1 - L.y0) * i) / n;
        const px = Math.round((xm / 1000 / beam.w + 0.5) * W), py = Math.round((0.5 - ym / 1000 / beam.h) * H);
        for (let dy = -1; dy <= 1; dy++) {
          const yy = py + dy, xx = px;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const d = ((H - 1 - yy) * TW + x0p + xx) * 4;
          data[d] = L.rgb[0]; data[d + 1] = L.rgb[1]; data[d + 2] = L.rgb[2];
        }
      }
    }
    tex.needsUpdate = true;
    layoutBox(region, compare, W, H, TW);
  }

  function layoutBox(region: XRegion, compare: boolean, W: number, H: number, TW: number) {
    const only = str('show', 'room') === 'picture';
    // stage 98: two wide pictures side by side (the pelvis) are made smaller so both fit on the screen
    const h = only ? (compare ? Math.min(1.25, (2.25 * H) / TW) : 1.25) : compare ? 0.55 : 0.8;
    const w = (h * TW) / H;
    screen.scale.set(w, h, 1);
    frame.scale.set(w + 0.04, h + 0.04, 1);
    viewBox.position.copy(only ? V(XRAY_CAM.target[0], 0.02, 1.2) : V(0.55 + w / 2, 0.08, 0.15));
    viewBox.lookAt(V(...XRAY_CAM.position));
    viewBox.updateMatrixWorld(true);
    const imgW = (h * W) / H;
    boxInfo = { w: imgW, h, ox: compare ? w / 2 - imgW / 2 : 0 };
    room.visible = !only;
    yawG.visible = !only;
  }

  function describeFracture(): Readout[] {
    const pat = str('pattern', 'transverse');
    const d = num('displace', 0), a = num('angle', 0), sh = num('shorten', 0);
    const heal = HEAL[str('heal', 'fresh')] ?? HEAL.fresh;
    const w = shaftR * 2000;
    return [
      { label: 'Describe it: site', value: 'Right tibia, shaft, junction of the middle and distal thirds (closed; the fibula is intact here).' },
      { label: 'Pattern', value: PATTERN_TEXT[pat] ?? pat },
      { label: 'Displacement', value: d < 0.5 ? 'Undisplaced' : `${d.toFixed(0)} mm toward the outer side (${Math.round((d / w) * 100)}% of the shaft width)` },
      { label: 'Angulation', value: Math.abs(a) < 0.5 ? 'None' : `${Math.abs(a).toFixed(0)}°, the distal piece tipped ${a > 0 ? 'toward the midline (apex lateral, valgus)' : 'outward (apex medial, varus)'}` },
      { label: 'Shortening (overlap)', value: sh < 0.5 ? 'None' : `${sh.toFixed(0)} mm: the ends overlap and the overlap looks denser` },
      { label: `Healing: ${heal.label}`, value: heal.text, tone: heal.fill >= 1 ? 'ok' : undefined },
    ];
  }

  function update() {
    const regionKey = str('region', 'chest');
    const region = XREGIONS[regionKey] ?? XREGIONS.chest;
    const viewKey = str(`view-${regionKey}`, Object.keys(region.views)[0]);
    const view = region.views[viewKey] ?? Object.values(region.views)[0];
    const finding = str(`find-${regionKey}`, 'normal');
    for (const b of bones) b.mesh.visible = true;
    for (const b of bones) ((b.mesh.material as THREE.MeshStandardMaterial).emissive ?? new THREE.Color()).set(b === picked ? 0xf97316 : 0x000000);
    const compare = bool('compare', false) && finding !== 'normal';
    const my = ++gen;
    // the slow part (the pictures) runs a moment later, so dragging a slider stays smooth
    clearTimeout(timer);
    const make = () => {
      if (my !== gen) return;
      if (compare) {
        setup(region, view, 'normal');
        filmNormal = filmFor(region, view, 'normal');
      }
      setup(region, view, finding);
      film = filmFor(region, view, finding);
      overlay = [];
      ctrA.set(V(), '', false);
      ctrB.set(V(), '', false);
      layoutBox(region, compare, film.W, film.H, compare ? film.W * 2 + 6 : film.W);
      const ms = measures(regionKey, viewKey, finding);
      paint(region, finding);
      const blind = bool('blind', false);
      const geo = ms.slice(0, 3); // distances and magnification: not a give-away
      out = [
        { label: 'View', value: `${region.label}: ${view.label}` },
        blind ? { label: 'Finding', value: 'Notes hidden: read the picture yourself (alignment, bone, joints, soft tissue), then turn the notes back on to check.' }
          : { label: 'Finding', value: region.findings[finding] ?? 'Normal', tone: finding === 'normal' ? 'ok' : 'bad' },
        ...(blind ? geo : ms),
        { label: 'Read it in order', value: READ_ORDER },
        { label: 'A good picture of this view', value: view.check },
        { label: 'What this is', value: 'A picture made from the 3D model: bone, soft tissue and air with typical densities. A teaching model, not a patient film.' },
      ];
      if (finding !== 'normal' && !blind) out.splice(2, 0, { label: 'What to look for', value: LOOK[finding] ?? '' });
      if (regionKey === 'tibia' && finding === 'fracture' && !blind) out.splice(3, 0, ...describeFracture());
      placeRoom(region, view);
      placeLabels(region, view, compare);
    };
    setup(region, view, finding);
    if (!film) make();
    else timer = setTimeout(make, 40);
  }

  function placeRoom(region: XRegion, view: XView) {
    if (!beam) return;
    const { S, C, w, h } = beam;
    tubeG.position.copy(S).addScaledVector(V().subVectors(C, S).normalize(), -0.13);
    tubeG.lookAt(C);
    tubeG.rotateY(-Math.PI / 2);
    // the beam: a pyramid from the focal spot to the detector corners
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => C.clone().addScaledVector(beam!.U, (a * w) / 2).addScaledVector(beam!.Wv, (b * h) / 2));
    const pos: number[] = [];
    for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; pos.push(S.x, S.y, S.z, a.x, a.y, a.z, b.x, b.y, b.z); }
    beamMesh.geometry.dispose();
    beamMesh.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const ep: number[] = [];
    for (const c of corners) ep.push(S.x, S.y, S.z, c.x, c.y, c.z);
    beamEdges.geometry.dispose();
    beamEdges.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    centralRay.geometry.dispose();
    centralRay.geometry = new THREE.BufferGeometry().setFromPoints([S, C]);
    centralRay.computeLineDistances();
    detector.position.copy(C).add(V(0.012, 0, 0));
    detector.scale.set(0.02, h + 0.03, w + 0.03);
    void region; void view;
  }

  /** Stage 98: where the finding is on the picture (mm on the detector), so its label points at it. */
  function findingAt(regionKey: string, finding: string): { x: number; y: number } | null {
    if (!beam || finding === 'normal') return null;
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const Mo = new THREE.Matrix4().multiplyMatrices(inv, organG.matrixWorld);
    const mid = (ps: THREE.Vector3[]) => (ps.length ? ps.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / ps.length) : undefined);
    const organ = (q?: THREE.Vector3) => (q ? toDet(q.clone().applyMatrix4(Mo)) : null);
    const lobePts = (re: RegExp) => {
      const r: THREE.Vector3[] = [];
      for (const lb of lobes) if (re.test(lb.name)) { const pa = lb.geo.getAttribute('position'); for (let i = 0; i < pa.count; i += 3) r.push(V().fromBufferAttribute(pa as THREE.BufferAttribute, i)); }
      return r;
    };
    // where two pieces of a cut bone meet: the points of one nearest the middle of the other
    const seam = (a: THREE.Mesh, b: THREE.Mesh) => {
      const cb = mid(ptsOf(b));
      if (!cb) return null;
      const pa = ptsOf(a).sort((p, q) => p.distanceTo(cb) - q.distanceTo(cb)).slice(0, 40);
      const m = mid(pa);
      return m ? toDet(m) : null;
    };
    const top = (b: Bone | undefined, depth: number) => {
      if (!b) return null;
      const ps = ptsOf(b.mesh);
      const hi = Math.max(...ps.map((p) => p.y));
      const m = mid(ps.filter((p) => p.y > hi - depth));
      return m ? toDet(m) : null;
    };
    switch (finding) {
      case 'cardiomegaly': {
        const band = heartPts.filter((p) => Math.abs(p.y - heartC.y) < 0.03);
        const p = band.reduce((a, q) => (q.x > a.x ? q : a), band[0] ?? heartC);
        return organ(heartC.clone().lerp(p, 1.3));
      }
      case 'rml-pneumonia': return organ(mid(lobePts(/Middle lobe/)));
      case 'rll-pneumonia': {
        const ps = lobePts(/Inferior lobe of right/);
        const lo = Math.min(...ps.map((p) => p.y));
        return organ(mid(ps.filter((p) => p.y > lo + 0.06 && p.y < lo + 0.12))); // above the dome, not the recess behind it
      }
      case 'pneumothorax': {
        // the black band of air between the collapsed lung and the side wall, in the upper half
        const ps = lobePts(/right/);
        const ys = ps.map((p) => p.y), yMid = (Math.min(...ys) + Math.max(...ys)) / 2;
        const up = ps.filter((p) => p.y > yMid + 0.03);
        const side = up.reduce((a, q) => (q.x < a.x ? q : a), up[0]);
        return side ? organ(side.clone().add(V(0.02, 0, 0))) : null;
      }
      case 'effusion': {
        const { y0, h, x0, x1 } = leftLung();
        const ps = lobePts(/left/);
        const x = x0 + 0.75 * (x1 - x0);
        const z = mid(ps.filter((p) => Math.abs(p.x - x) < 0.015))?.z ?? 0;
        return organ(V(x, y0 + h * 0.3, z));
      }
      case 'neck-fracture': { const s = spare.get('neck'); return s ? seam(s.a, s.b) : null; }
      case 'hip-dislocation': return top(boneBy(/^Femur/, 'right'), 0.03);
      case 'ant-dislocation': return top(boneBy(/^Humerus/, 'right'), 0.04);
      case 'scaphoid-fracture': { const s = spare.get('scaphoid'); return s ? seam(s.a, s.b) : null; }
      case 'weber-b': { const s = spare.get('fibula'); return s ? seam(s.a, s.b) : null; }
      case 'wedge': {
        // the front of the L1 body, where the height is lost
        const b = boneBy(/^Vertebra L1$/);
        if (!b) return null;
        const ps = ptsB(b.mesh);
        const zf = Math.max(...ps.map((p) => p.b.z));
        const f = ps.filter((p) => p.b.z > zf - 0.012);
        return f.length ? toDet(mean(f)) : null;
      }
      case 'listhesis': {
        const b = boneBy(/^Vertebra L5$/);
        if (!b) return null;
        const ps = ptsOf(b.mesh);
        const lo = Math.min(...ps.map((p) => p.y));
        const m = mid(ps.filter((p) => p.y < lo + 0.012));
        return m ? toDet(m) : null;
      }
      case 'oa': {
        // the medial joint space: between the femur and tibia, on the side toward the other knee
        const f = boneBy(/^Femur/, 'right'), t = boneBy(/^Tibia/, 'right');
        if (!f || !t) return null;
        const fp = ptsB(f.mesh), tp = ptsB(t.mesh);
        const fLo = Math.min(...fp.map((p) => p.b.y)), tHi = Math.max(...tp.map((p) => p.b.y));
        const band = [...fp.filter((p) => p.b.y < fLo + 0.012), ...tp.filter((p) => p.b.y > tHi - 0.012)];
        const cx = band.reduce((a, p) => a + p.b.x, 0) / Math.max(1, band.length);
        const med = band.filter((p) => p.b.x > cx); // the right knee's medial side is toward the left (+x)
        return med.length ? toDet(mean(med)) : null;
      }
      case 'fracture': {
        const fr = fracs.get(str('pattern', 'transverse'));
        if (!fr || fr.pieces.length < 2) return null;
        return seam(fr.pieces[0], fr.pieces[1]);
      }
    }
    return null;
  }

  function placeLabels(region: XRegion, view: XView, compare: boolean) {
    const only = str('show', 'room') === 'picture';
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const wp = (o: THREE.Object3D) => o.getWorldPosition(V()).applyMatrix4(inv);
    tTube.set(wp(tubeG).add(V(0, 0.1, 0)), 'X-ray tube (focal spot)', !only);
    tDet.set(beam!.C.clone().add(V(0.03, beam!.h / 2, 0)), 'Detector (image receptor)', !only);
    tRay.set(beam!.S.clone().lerp(beam!.C, 0.3), 'Central ray', !only);
    sidLine.set(beam!.S.clone().add(V(0, -0.25, 0)), beam!.C.clone().add(V(0, -0.25, 0)), `SID ${Math.round(beam!.S.distanceTo(beam!.C) * 100)} cm`, !only);
    // side marker and the view's name on the viewing box
    const frontal = view.display === 'frontal';
    const hw = beam!.w * 500, hh = beam!.h * 500;
    tSide.set(onBox(-hw + 8, hh - 10), frontal ? 'R (patient\'s right)' : view.yaw === 0 ? 'L (left side on the detector)' : 'R (right side on the detector)', true);
    tSide2.set(onBox(hw - 8, -hh + 10), frontal ? 'L' : 'Seen from the detector side', true);
    tView.set(onBox(0, hh + 8), `${region.label}, ${view.label}`, true);
    const finding = str(`find-${str('region', 'chest')}`, 'normal');
    tNorm.set(compare ? onBoxAbs(0, hh * 0.55) : V(), compare ? 'Normal' : '', compare); // stage 98: points into the normal picture
    const blind = bool('blind', false);
    const at = blind ? null : findingAt(str('region', 'chest'), finding); // stage 98: the label points at the finding
    tAbn.set(at ? onBox(at.x, at.y) : onBox(0, -hh - 10), finding === 'normal' ? '' : blind ? 'What do you see?' : (compare ? '' : 'Abnormal: ') + (region.findings[finding] ?? ''), finding !== 'normal');
    // names of the main bones, at the middle of each one's shadow
    const show = bool('names', true);
    let i = 0;
    for (const t of nameTags) t.set(V(), '', false);
    if (show && film) {
      for (const n of region.names) {
        if (i >= nameTags.length) break;
        const want = (b: Bone) => nice(b.name).replace(/ \((left|right)\)$/, '') === n && (!b.name.includes('(left)') || region.limb === undefined && n === 'none');
        const ix = filmBones.findIndex(want);
        if (ix < 0) continue;
        let sx = 0, sy = 0, c = 0;
        for (let k = 0; k < film.id.length; k++) if (film.id[k] === ix) { sx += k % film.W; sy += Math.floor(k / film.W); c++; }
        if (!c) continue;
        const x = ((sx / c) / film.W - 0.5) * beam!.w * 1000, y = (0.5 - (sy / c) / film.H) * beam!.h * 1000;
        nameTags[i++].set(onBox(x, y), filmBones[ix].name, true);
      }
    }
    if (picked && film) {
      const ix = filmBones.indexOf(picked);
      let sx = 0, sy = 0, c = 0;
      for (let k = 0; k < film.id.length; k++) if (film.id[k] === ix) { sx += k % film.W; sy += Math.floor(k / film.W); c++; }
      if (c) pickTag.set(onBox(((sx / c) / film.W - 0.5) * beam!.w * 1000, (0.5 - (sy / c) / film.H) * beam!.h * 1000), picked.name, true);
      else pickTag.set(V(), '', false);
    } else pickTag.set(V(), '', false);
  }
  function onBoxAbs(xmm: number, ymm: number) {
    // over the left (normal) picture when two are shown
    const p = onBox(xmm, ymm);
    const q = viewBox.localToWorld(V(-2 * boxInfo.ox, 0, 0)).sub(viewBox.localToWorld(V(0, 0, 0)));
    return p.add(q);
  }

  update();

  return {
    object: root,
    labels,
    setControls(v) {
      const before = str('region', 'chest');
      values = { ...values, ...v };
      if (str('region', 'chest') !== before) picked = undefined;
      update();
    },
    readouts: () => out,
    pick(ray) {
      // a tap on the picture names the bone that casts the shadow there; a tap on a bone lights its shadow
      const hit = ray.intersectObject(screen, false)[0];
      if (hit && hit.uv && film) {
        const compare = bool('compare', false) && str(`find-${str('region', 'chest')}`, 'normal') !== 'normal';
        let u = hit.uv.x;
        if (compare) { const W2 = film.W * 2 + 6; const x = u * W2; if (x < film.W + 6) return true; u = (x - film.W - 6) / film.W; }
        const px = Math.floor(u * film.W), py = Math.floor((1 - hit.uv.y) * film.H);
        const id = film.id[py * film.W + px];
        picked = id >= 0 ? filmBones[id] : undefined;
        update();
        return true;
      }
      const hb = ray.intersectObjects(bones.filter((b) => b.mesh.visible).map((b) => b.mesh), false)[0];
      if (hb) {
        picked = bones.find((b) => b.mesh === hb.object);
        update();
        return true;
      }
      return false;
    },
  };
}

const READ_ORDER = 'A, alignment: do the bones line up and the joints match? B, bone: follow every cortex all the way round for a break, a step or a buckle; look for density changes. C, cartilage and joints: even joint spaces, no widening or narrowing. S, soft tissue: swelling, fat pads, air or fluid. Always two views at right angles, and the joints above and below a long-bone fracture.';
const PATTERN_TEXT: Record<string, string> = {
  transverse: 'Transverse: the line goes straight across the shaft (a direct blow or bending).',
  oblique: 'Oblique: the line crosses at an angle (bending with compression); prone to slipping and shortening.',
  spiral: 'Spiral: the line winds round the shaft (a twisting injury); seen as oblique on one view and as a long line on the other.',
  comminuted: 'Comminuted: more than two pieces, here with a wedge (butterfly) fragment (high energy).',
};
const LOOK: Record<string, string> = {
  cardiomegaly: 'The heart is wider than half the chest on a PA film (cardiothoracic ratio over 0.5).',
  'rml-pneumonia': 'A grey shadow next to the right heart border, which is lost (the silhouette sign): the middle lobe touches the right atrium, the lower lobe does not.',
  'rll-pneumonia': 'A grey shadow at the right base with the right hemidiaphragm lost but the right heart border kept: the lower lobe sits on the diaphragm.',
  pneumothorax: 'A thin edge of collapsed lung with black air and no lung markings outside it, toward the apex and the side wall.',
  effusion: 'The left costophrenic angle blunted and filled in, with a curved upper edge rising toward the side wall (the meniscus).',
  'neck-fracture': 'A break across the right femoral neck; the shaft has ridden up and turned out (the lesser trochanter shows more), so the leg is short and externally rotated.',
  'hip-dislocation': 'The right femoral head out of the acetabulum, above and behind it, looking smaller; the leg bent, turned in and drawn across (adducted).',
  wedge: 'The front of L1 lower than the back on the lateral: a wedge; the back of the body keeps its height (a stable compression fracture if the back wall is intact).',
  listhesis: 'L5 slid forward on S1: the back of the L5 body no longer lines up with the back of the sacrum (the posterior line is stepped).',
  'ant-dislocation': 'The humeral head below and in front of the glenoid, under the coracoid; on the Y view it sits in front of the centre of the Y.',
  'scaphoid-fracture': 'A thin line across the scaphoid waist, often seen only on the scaphoid view; a clear first film does not rule it out.',
  oa: 'Medial joint space narrower than the lateral, with the tibia tipped into varus; osteophytes and sclerosis are not drawn here.',
  'weber-b': 'An oblique line through the fibula at the level of the joint (at the syndesmosis): Weber B.',
  fracture: 'A break in the cortex on both sides of the shaft. Describe it in order: which bone and where, the pattern, displacement, angulation, shortening and rotation, and whether the joints are involved. Tap the fluffy new bone round a healing fracture to name the callus.',
};

/** Normal of the best plane through points (smallest spread), by a few power iterations on the covariance. */
function planeNormal(ps: THREE.Vector3[], c: THREE.Vector3): THREE.Vector3 {
  const C = cov(ps, c);
  // the largest eigenvector of (trace I - C) is the smallest of C
  const tr = C[0] + C[4] + C[8];
  const M = [tr - C[0], -C[1], -C[2], -C[3], tr - C[4], -C[5], -C[6], -C[7], tr - C[8]];
  return power(M);
}
function longAxis(ps: THREE.Vector3[], c: THREE.Vector3) { return power(cov(ps, c)); }
function cov(ps: THREE.Vector3[], c: THREE.Vector3) {
  const C = new Array(9).fill(0);
  for (const p of ps) {
    const d = [p.x - c.x, p.y - c.y, p.z - c.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j];
  }
  return C;
}
function power(M: number[]) {
  let v = V(0.31, 0.83, 0.47);
  for (let k = 0; k < 40; k++) {
    v = V(M[0] * v.x + M[1] * v.y + M[2] * v.z, M[3] * v.x + M[4] * v.y + M[5] * v.z, M[6] * v.x + M[7] * v.y + M[8] * v.z).normalize();
  }
  return v;
}

/** Cut a mesh by a plane (point P, normal n) into two closed pieces: [the side n points to, the other side]. Triangles that
 *  cross the plane are clipped; the cut edges are joined into loops and each loop is closed with a fan from its middle. */
function cutClosed(g: THREE.BufferGeometry, P: THREE.Vector3, n: THREE.Vector3): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const pa = g.getAttribute('position');
  const ix = g.getIndex();
  const cnt = ix ? ix.count : pa.count;
  const out: [number[], number[]] = [[], []];
  const segs: THREE.Vector3[][] = []; // cut segments (for the cap)
  const v = (i: number) => V().fromBufferAttribute(pa as THREE.BufferAttribute, ix ? ix.getX(i) : i);
  const tri = (side: 0 | 1, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => out[side].push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let t = 0; t < cnt; t += 3) {
    const p = [v(t), v(t + 1), v(t + 2)];
    const d = p.map((q) => q.clone().sub(P).dot(n));
    const pos = d.map((x) => x >= 0);
    if (pos[0] === pos[1] && pos[1] === pos[2]) { tri(pos[0] ? 0 : 1, p[0], p[1], p[2]); continue; }
    // clip the triangle into a polygon on each side
    for (const side of [0, 1] as const) {
      const poly: THREE.Vector3[] = [];
      for (let k = 0; k < 3; k++) {
        const a = p[k], b = p[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3];
        const ina = side === 0 ? da >= 0 : da < 0, inb = side === 0 ? db >= 0 : db < 0;
        if (ina) poly.push(a);
        if (ina !== inb) poly.push(a.clone().lerp(b, da / (da - db)));
      }
      for (let k = 1; k + 1 < poly.length; k++) tri(side, poly[0], poly[k], poly[k + 1]);
    }
    const cut: THREE.Vector3[] = [];
    for (let k = 0; k < 3; k++) { const da = d[k], db = d[(k + 1) % 3]; if ((da >= 0) !== (db >= 0)) cut.push(p[k].clone().lerp(p[(k + 1) % 3], da / (da - db))); }
    if (cut.length === 2) segs.push(cut);
  }
  // join the segments into loops
  const eps = 1e-6;
  const loops: THREE.Vector3[][] = [];
  const left = segs.slice();
  while (left.length) {
    const loop = left.pop()!.slice();
    let grown = true;
    while (grown) {
      grown = false;
      const end = loop[loop.length - 1];
      for (let i = 0; i < left.length; i++) {
        const [a, b] = left[i];
        if (a.distanceToSquared(end) < eps * eps * 100) { loop.push(b); left.splice(i, 1); grown = true; break; }
        if (b.distanceToSquared(end) < eps * eps * 100) { loop.push(a); left.splice(i, 1); grown = true; break; }
      }
    }
    if (loop.length >= 3) loops.push(loop);
  }
  for (const loop of loops) {
    const c = loop.reduce((s, q) => s.add(q), V()).multiplyScalar(1 / loop.length);
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      // the cap faces out of each piece: -n for the piece on the + side, +n for the other
      const nn = b.clone().sub(a).cross(c.clone().sub(a));
      const flip = nn.dot(n) > 0;
      tri(0, a, flip ? c : b, flip ? b : c);
      tri(1, a, flip ? b : c, flip ? c : b);
    }
  }
  return out.map((arr) => {
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    h.computeVertexNormals();
    return h;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

/** The triangles of a mesh whose middle passes a test. */
function keepTris(g: THREE.BufferGeometry, test: (c: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const ix = g.getIndex();
  const n = ix ? ix.count : p.count;
  const keep: number[] = [];
  const c = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, d = ix ? ix.getX(t + 2) : t + 2;
    c.set(p.getX(a) + p.getX(b) + p.getX(d), p.getY(a) + p.getY(b) + p.getY(d), p.getZ(a) + p.getZ(b) + p.getZ(d)).multiplyScalar(1 / 3);
    if (test(c)) keep.push(a, b, d);
  }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', p);
  if (g.getAttribute('normal')) h.setAttribute('normal', g.getAttribute('normal'));
  h.setIndex(keep);
  return h;
}
/** The triangles of a mesh whose middle is on the right of the midline (x < 0). */
function rightOnly(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const ix = g.getIndex();
  const n = ix ? ix.count : p.count;
  const keep: number[] = [];
  for (let t = 0; t < n; t += 3) {
    const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2;
    if (p.getX(a) + p.getX(b) + p.getX(c) < 0) keep.push(a, b, c);
  }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', p);
  if (g.getAttribute('normal')) h.setAttribute('normal', g.getAttribute('normal'));
  h.setIndex(keep);
  return h;
}

function mergeGeos(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const g of gs) {
    const p = g.getAttribute('position');
    const o = pos.length / 3;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + o);
    else for (let i = 0; i < p.count; i++) idx.push(i + o);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
