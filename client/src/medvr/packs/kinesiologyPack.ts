// Kinesiology pack: the whole-skeleton "kinesiology body" with the plumb line and posture deviations (Week 6),
// balance, centre of gravity and the hip lever system (Week 2), and gait with its compensations (Weeks 9-10).
// Built from the atlas bones (core/kineBody.ts). All Illustrative: typical textbook angles, not one patient.
// Joint mechanics on real bones (core/kineJoint.ts): the convex-concave rule, roll, slide and spin at the shoulder,
// hip and knee, playable, with live numbers measured on the Z-Anatomy bones.
// Packed positions, end-feels, capsular patterns, the screw-home, knee ligament tests and instability (stage 53):
// the same real bones with the Z-Anatomy ligaments drawn as fibres between their attachment areas.
// Shelves: every concept's theme starts with its shelf, "Biomechanics" or "Kinesiology". No course codes or weeks.

import type { Concept, ConceptPack, PlaySpec } from '../core/types';
import type { ProceduralRegistry } from '../core/viewer';
import { buildArthro, type ArthroMode } from '../core/kineArthro';
import { buildKine, type KineParams } from '../core/kineBody';
import { buildJoint, type JointKey } from '../core/kineJoint';
import { buildJointSet, type SetMode } from '../core/kineJointSet';

const BASE = '/medvr/atlas/v10';
const HEAD_BASE = '/medvr/atlas/v11';
const JOINT_BASE = '/medvr/joints/v1';

export const kineRegistry: ProceduralRegistry = {
  'kine-arthro': (params) => buildArthro({ mode: String(params.mode) as ArthroMode }),
  'kine-body': (params) => buildKine({ base: BASE, headBase: HEAD_BASE, ...(params as unknown as Partial<KineParams>) } as KineParams),
  'kine-joint': (params) => {
    const { joint, ...preset } = params;
    return buildJoint({ base: JOINT_BASE, joint: String(joint) as JointKey, preset });
  },
  'kine-joint-set': (params) => buildJointSet(JOINT_BASE, String(params.mode) as SetMode),
};

// The whole-skeleton views: atlas bones, joint centres estimated, typical textbook angles.
const SKELETON: PlaySpec = {
  tier: 'real',
  tierNote: 'Real bones from the atlas (Z-Anatomy); joint centres estimated from the bone shapes; angles are typical textbook values.',
  controls: [],
};
const SCHEMATIC: PlaySpec = {
  tier: 'simplified',
  tierNote: 'A drawing of two surfaces (a disc, a plate and a cup) to show the idea. The real shoulder, hip and knee are under Joint mechanics.',
  controls: [],
};

const SIDE = { position: [-3, 0.95, 0] as [number, number, number], target: [0, 0.9, 0] as [number, number, number] };

function concept(
  id: string, title: string, triggers: string[], params: Record<string, string | number | boolean>,
  cam: { position: [number, number, number]; target: [number, number, number] },
  captions: { anatomy: string; physiology: string; medicine: string },
  claimText: string, sourceIds: string[], theme = 'Kinesiology · Posture', play: PlaySpec = SKELETON,
): Concept {
  return {
    id, title, theme, triggers, status: 'illustrative', play,
    camera: { position: cam.position, target: cam.target },
    layers: {
      anatomy: { assets: [{ kind: 'procedural', key: 'kine-body', params }], caption: captions.anatomy },
      physiology: { caption: captions.physiology },
      medicine: { caption: captions.medicine },
    },
    claims: [
      { id: 'c1', layer: 'anatomy', text: 'The skeleton is made from the atlas bones (Z-Anatomy); joint centres are estimated from the bone shapes.', sourceIds: ['z-anatomy'], status: 'illustrative' },
      { id: 'c2', layer: 'medicine', text: claimText, sourceIds, status: 'illustrative' },
    ],
  };
}

const BACK = { position: [0, 0.95, -3] as [number, number, number], target: [0, 0.9, 0] as [number, number, number] };
const OBL = { position: [-1.9, 1.3, 2.2] as [number, number, number], target: [0, 0.8, 0] as [number, number, number] };
const FRONT = { position: [0.3, 1.2, 3] as [number, number, number], target: [0, 0.8, 0] as [number, number, number] };
const GAIT = { position: [-3.4, 0.9, 0] as [number, number, number], target: [0, 0.85, 0] as [number, number, number] };

const post = (id: string, title: string, trig: string[], variant: string, cam: typeof SIDE, what: string) =>
  concept(id, title, trig, { mode: 'posture', variant }, cam,
    { anatomy: 'Plumb line (yellow) and landmarks. Green: within 2.5 cm of the line; amber: up to 4 cm; red: more.', physiology: 'Press Play to move between normal and the deviation.', medicine: what },
    what, ['kendall', 'neumann']);

const gait = (id: string, title: string, trig: string[], variant: string, what: string) =>
  concept(id, title, trig, { mode: 'gait', variant }, GAIT,
    { anatomy: 'Press Play: the walking cycle at half speed. Labels give the phase of each leg.', physiology: 'Right heel strike starts the cycle; stance is the first 60%.', medicine: what },
    what, ['perry', 'neumann'], 'Kinesiology · Gait');

const ARTH = { position: [0.1, 0.1, 1.5] as [number, number, number], target: [0.1, 0.05, 0] as [number, number, number] };
const arth = (id: string, title: string, trig: string[], mode: string, a: string, m: string, claim: string) =>
  concept(id, title, trig, { mode }, mode === 'convex' || mode === 'concave' ? { position: [0, 0.0, 1.3], target: [0, 0, 0] } : ARTH,
    { anatomy: a + ' (a schematic, not a real joint). Orange ticks: moving surface. Blue ticks: fixed surface. Press Play.', physiology: 'Arrows show the direction of each movement of the surface.', medicine: m }, claim, ['neumann', 'kendall'],
    'Kinesiology · Joint mechanics', SCHEMATIC);
// ---------- joint mechanics on real bones ----------

const JOINT_TIER = 'Real bones (Z-Anatomy), cut to the joint ends. The joint surfaces were fitted to the real bone shapes; every number is measured on these bones.';
const THROUGH = { id: 'through', label: 'See through the socket bone', kind: 'toggle' as const, default: true };
const SLIDE = { id: 'slide', label: 'Slide (glide) of the joint surface', kind: 'toggle' as const, default: true, help: 'Switch off to see what happens with roll alone (for example a tight capsule).' };

function jointConcept(
  id: string, title: string, joint: JointKey, triggers: string[], cam: { position: [number, number, number]; target: [number, number, number] },
  caption: string, play: PlaySpec, claims: { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' }[],
): Concept {
  return {
    id, title, theme: 'Kinesiology · Joint mechanics', triggers, status: 'reference_supported', play,
    camera: cam,
    layers: {
      anatomy: { assets: [{ kind: 'procedural', key: 'kine-joint', params: { joint } }], caption },
      physiology: { caption: 'Playing: the movement runs out and back. Pause to use the slider again.' },
    },
    claims: claims.map((c, i) => ({ id: `c${i + 1}`, layer: 'anatomy' as const, text: c.text, sourceIds: c.sourceIds, status: c.status ?? 'reference_supported' })),
  };
}

const CONTACT = 'Orange dots: the points of the moving bone that touch. Blue: the contact on the fixed bone.';

const shoulderJoint = jointConcept(
  'joint-shoulder', 'Convex on concave: the shoulder (real bones)', 'shoulder',
  ['convex concave rule', 'convex on concave', 'convex-concave rule', 'convex concave', 'glenohumeral arthrokinematics', 'shoulder arthrokinematics', 'humeral head roll and slide', 'inferior glide of the humerus', 'inferior glide of the humeral head', 'spin of the humeral head'],
  { position: [0.16, 0.01, 0.41], target: [0.0, -0.045, 0] },
  `The convex humeral head on the concave glenoid. ${CONTACT} Choose a movement, move the slider, then switch the slide off.`,
  {
    tier: 'real', tierNote: JOINT_TIER,
    controls: [
      { id: 'motion', label: 'Movement', kind: 'choice', default: 'abduction', options: [
        { value: 'abduction', label: 'Abduction (plane of the scapula)' }, { value: 'flexion', label: 'Flexion and extension' }, { value: 'rotation', label: 'Internal and external rotation' }] },
      { id: 'angle', label: 'Angle', kind: 'slider', default: 0, min: -10, max: 120, step: 1, unit: '°',
        rangeBy: { control: 'motion', ranges: { abduction: [-10, 120], flexion: [-45, 120], rotation: [-70, 70] } },
        help: 'Glenohumeral movement only (the scapula is held still). Negative: adduction, extension or external rotation.' },
      SLIDE, THROUGH,
      { id: 'fit', label: 'Show the sphere fitted to the head', kind: 'toggle', default: false },
    ],
    predict: [
      { question: 'As the arm abducts, which way does the humeral head slide on the glenoid?', options: ['Up (superiorly)', 'Down (inferiorly)', 'It does not slide; it only rolls'], answer: 1,
        explain: 'Convex on concave: the head rolls up and slides down by the same distance, so its centre stays in the socket, clear of the acromion.',
        setup: { motion: 'abduction', angle: 0, slide: true }, reveal: { motion: 'abduction', angle: 90, slide: true } },
      { question: 'If the slide is lost, how far would the head roll upwards by 90° of abduction?', options: ['About 4 mm', 'About 1 cm', 'About 3 to 4 cm'], answer: 2,
        explain: 'Roll alone moves the head its radius times the angle: about 3.5 cm on this head (Neumann gives about 4 cm for an adult head). The space under the acromion is about 1 cm (6 mm on these bones), so the head jams long before 90°.',
        setup: { motion: 'abduction', angle: 0, slide: false }, reveal: { motion: 'abduction', angle: 90, slide: false } },
      { question: 'In flexion (the arm forwards, at right angles to the scapula), what does the humeral head mostly do?', options: ['Roll and slide', 'Spin', 'Slide only'], answer: 1,
        explain: 'This movement turns about the line from the head to the glenoid, so the head spins on almost one contact point.',
        setup: { motion: 'flexion', angle: 0, slide: true }, reveal: { motion: 'flexion', angle: 90, slide: true } },
    ],
  },
  [
    { text: 'The humerus, scapula and clavicle are Z-Anatomy bones. The humeral head was fitted as a sphere (radius 22.5 mm, average error under 1 mm) and the direction of the glenoid from its surface points.', sourceIds: ['z-anatomy'] },
    { text: 'In glenohumeral abduction the convex head rolls superiorly and slides inferiorly. Without the slide, 90° of abduction would roll the head about 4 cm upwards, far more than the roughly 1 cm subacromial space.', sourceIds: ['neumann2012', 'neumann'] },
    { text: 'Flexion and extension are mainly a spin of the humeral head on the glenoid; internal and external rotation combine roll and slide in opposite directions.', sourceIds: ['neumann'] },
    { text: 'Loss of the inferior slide (for example a tight inferior capsule) lets the head ride up into the coracoacromial arch, one mechanism of subacromial impingement.', sourceIds: ['neumann'] },
  ],
);

const hipJoint = jointConcept(
  'joint-hip', 'Convex on concave: the hip (real bones)', 'hip',
  ['hip arthrokinematics', 'femoral head roll and slide', 'hip roll and slide', 'femoral head spin', 'femoral head glide', 'roll and slide of the femoral head', 'inferior glide of the hip'],
  { position: [-0.24, 0.02, 0.42], target: [0.0, -0.08, 0] },
  `The convex femoral head in the concave acetabulum. ${CONTACT} The share of spin depends on how the socket faces.`,
  {
    tier: 'real', tierNote: JOINT_TIER,
    controls: [
      { id: 'motion', label: 'Movement', kind: 'choice', default: 'abduction', options: [
        { value: 'flexion', label: 'Flexion and extension' }, { value: 'abduction', label: 'Abduction and adduction' }, { value: 'rotation', label: 'Internal and external rotation' }] },
      { id: 'angle', label: 'Angle', kind: 'slider', default: 0, min: -25, max: 45, step: 1, unit: '°',
        rangeBy: { control: 'motion', ranges: { flexion: [-20, 120], abduction: [-25, 45], rotation: [-45, 40] } },
        help: 'The femur moves on a fixed pelvis. Negative: extension, adduction or external rotation.' },
      SLIDE, THROUGH,
      { id: 'fit', label: 'Show the sphere fitted to the head', kind: 'toggle', default: false },
    ],
    predict: [
      { question: 'In hip abduction, which way does the femoral head slide in the acetabulum?', options: ['Up (superiorly)', 'Down (inferiorly)', 'Forwards (anteriorly)'], answer: 1,
        explain: 'Convex on concave: the head rolls up and slides down, so it stays centred in the socket.',
        setup: { motion: 'abduction', angle: 0, slide: true }, reveal: { motion: 'abduction', angle: 40, slide: true } },
      { question: 'In hip flexion, what does the femoral head mostly do?', options: ['Roll forwards and slide backwards', 'Spin', 'Slide only'], answer: 1,
        explain: 'On these bones the flexion axis lies only about 40° from the line into the socket, so the larger part of the turn is spin. Some texts describe a forward roll with a backward and downward slide; the measured split shows why both descriptions are heard.',
        setup: { motion: 'flexion', angle: 0, slide: true }, reveal: { motion: 'flexion', angle: 90, slide: true } },
      { question: 'In internal rotation, which way does the femoral head slide?', options: ['Backwards (posteriorly)', 'Forwards (anteriorly)', 'Down (inferiorly)'], answer: 0,
        explain: 'The head rolls forwards and slides backwards. Because the socket also faces downwards, part of rotation is spin.',
        setup: { motion: 'rotation', angle: 0, slide: true }, reveal: { motion: 'rotation', angle: 35, slide: true } },
    ],
  },
  [
    { text: 'The hip bone, femur and acetabular labrum are Z-Anatomy models. The femoral head was fitted as a sphere (radius 23.5 mm, average error 0.5 mm) and the direction of the socket from the acetabular surface points.', sourceIds: ['z-anatomy'] },
    { text: 'Femur on pelvis: abduction rolls the head superiorly and slides it inferiorly; internal rotation rolls it anteriorly and slides it posteriorly; flexion and extension are mostly a spin of the head.', sourceIds: ['neumann'] },
    { text: 'Some texts describe hip flexion as an anterior roll with a posterior and inferior slide of the femoral head.', sourceIds: ['levangie'] },
  ],
);

const kneeJoint = jointConcept(
  'joint-knee', 'Concave on convex: the knee (real bones)', 'knee',
  ['concave convex rule', 'concave on convex', 'concave-convex rule', 'knee arthrokinematics', 'tibiofemoral roll and slide', 'femoral roll back', 'femoral rollback', 'roll back of the femur', 'tibia on femur', 'femur on tibia', 'open chain knee flexion', 'closed chain knee flexion'],
  { position: [-0.34, 0.03, 0.12], target: [0, -0.02, 0.01] },
  `The concave tibia and the convex femoral condyles. ${CONTACT} Choose which bone moves: the words on the arrows change with the rule.`,
  {
    tier: 'real', tierNote: JOINT_TIER + ' The patella\'s path is simplified.',
    controls: [
      { id: 'mover', label: 'Bone that moves', kind: 'choice', default: 'tibia', options: [
        { value: 'tibia', label: 'Tibia on a fixed femur (foot free)' }, { value: 'femur', label: 'Femur on a fixed tibia (foot on the ground)' }] },
      { id: 'angle', label: 'Knee flexion', kind: 'slider', default: 0, min: 0, max: 120, step: 1, unit: '°' },
      SLIDE,
      { id: 'through', label: 'See through the femur', kind: 'toggle', default: true },
      { id: 'patella', label: 'Show the patella (simplified path)', kind: 'toggle', default: false, help: 'The patella turns about the trochlear groove with the patellar tendon kept at its length; its path is not measured.' },
    ],
    predict: [
      { question: 'Bending the knee with the foot free (tibia moving on the femur): which way does the tibia slide?', options: ['Backwards (posteriorly)', 'Forwards (anteriorly)', 'It does not slide'], answer: 0,
        explain: 'Concave on convex: the tibia rolls and slides the same way as it swings, backwards as the knee bends.',
        setup: { mover: 'tibia', angle: 0, slide: true }, reveal: { mover: 'tibia', angle: 90, slide: true } },
      { question: 'Squatting down (femur moving on the tibia): which way does the femur slide?', options: ['Backwards (posteriorly)', 'Forwards (anteriorly)', 'It does not slide'], answer: 1,
        explain: 'Convex on concave: the femur rolls backwards and slides forwards, so it stays on the tibial plateau.',
        setup: { mover: 'femur', angle: 0, slide: true }, reveal: { mover: 'femur', angle: 90, slide: true } },
      { question: 'If the slide is lost, what happens as the knee bends?', options: ['The femur rolls off the back of the tibia', 'The knee locks straight', 'Nothing changes'], answer: 0,
        explain: 'Rolling alone would carry the lateral condyle off the back of the plateau at about 70° on these bones. The slide keeps the contact on the plateau.',
        setup: { mover: 'femur', angle: 0, slide: false }, reveal: { mover: 'femur', angle: 100, slide: false } },
    ],
  },
  [
    { text: 'The femur, tibia, fibula, patella and menisci are Z-Anatomy models. The posterior femoral condyles were fitted as spheres (radius about 20 mm medially and 16.5 mm laterally); flexion turns about the line through their centres.', sourceIds: ['z-anatomy', 'freeman2005'] },
    { text: 'From about 10° to 120° of flexion the medial femoral condyle hardly moves forwards or backwards on the tibia, while the lateral condyle moves back by rolling and sliding (about 15 mm here), so the tibia turns inwards as the knee bends.', sourceIds: ['freeman2005'] },
    { text: 'Weight-bearing MRI has measured larger lateral movement, about 22 mm from hyperextension to 120°.', sourceIds: ['johal2005'] },
    { text: 'Concave on convex (tibia moving): roll and slide go the same way. Convex on concave (femur moving): they go in opposite directions.', sourceIds: ['neumann'] },
    { text: 'The patella is moved in a simplified way: it turns about the condyle axis with the patellar tendon kept at its resting length.', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
);

// ---------- stage 53: packed positions, end-feels, capsular patterns, screw-home, knee ligament tests ----------

const LIG_TIER = `${JOINT_TIER} Ligaments and the capsule are drawn as straight fibres between their attachment areas, taken from the Z-Anatomy ligament models; each fibre's length change from standing is measured in millimetres as the bones move. Folds in the capsule and wrapping around bone are not modelled, so large changes mean taut, not a measured strain.`;
const KNEE_SIDE = { position: [-0.34, 0.03, 0.12] as [number, number, number], target: [0, -0.02, 0.01] as [number, number, number] };
const KNEE_FRONT = { position: [-0.06, 0.0, 0.34] as [number, number, number], target: [0, -0.025, 0.01] as [number, number, number] };
const SET_CAM = { position: [0, 0.02, 0.42] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
const LIGS = { id: 'ligs', label: 'Show the ligaments', kind: 'toggle' as const, default: true, help: 'Length change from standing: green about the same; amber longer; red much longer (taut); grey shorter (slack).' };
const INJURY = {
  id: 'injury', label: 'Knee', kind: 'choice' as const, default: 'intact', options: [
    { value: 'intact', label: 'Intact' }, { value: 'acl', label: 'ACL torn' }, { value: 'pcl', label: 'PCL torn' },
    { value: 'mcl', label: 'MCL torn' }, { value: 'lcl', label: 'LCL torn' }, { value: 'acl-mcl', label: 'ACL and MCL torn' }],
};
const PULL = { id: 'pull', label: "Examiner's force", kind: 'slider' as const, default: 100, min: 0, max: 100, step: 1, unit: '%', help: '100% is about 130 N. Press Play to apply it and let go.' };
const KNEE_TEST_NOTE = 'The millimetres of movement are teaching values set to the published grading bands, not measured on these bones; the ligament lengths are measured.';

function kneeTest(
  id: string, title: string, triggers: string[], preset: Record<string, string | number | boolean>, cam: { position: [number, number, number]; target: [number, number, number] },
  caption: string, play: PlaySpec, claims: { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' }[], theme = 'Kinesiology · Knee ligament tests',
): Concept {
  const c = jointConcept(id, title, 'knee', triggers, cam, caption, play, claims);
  c.theme = theme;
  c.layers.anatomy!.assets = [{ kind: 'procedural', key: 'kine-joint', params: { joint: 'knee', ...preset } }];
  c.layers.physiology = { caption: 'Playing: the test is applied and released. Pause to use the controls again.' };
  return c;
}

const packedPositions: Concept = {
  id: 'packed-positions', title: 'Close-packed and loose-packed positions', theme: 'Kinesiology · Joint mechanics', status: 'reference_supported',
  triggers: ['close packed position', 'close-packed position', 'closed packed position', 'loose packed position', 'loose-packed position', 'open packed position', 'resting position of a joint', 'packed position', 'joint congruence'],
  camera: SET_CAM,
  layers: {
    anatomy: { assets: [{ kind: 'procedural', key: 'kine-joint-set', params: { mode: 'packed' } }], caption: 'Real shoulder, hip and knee with their capsules and ligaments. Choose a joint and a position, then press Play or move the slider.' },
    physiology: { caption: 'Playing: the joint moves into the position and back.' },
  },
  play: {
    tier: 'real', tierNote: LIG_TIER,
    controls: [
      { id: 'joint', label: 'Joint', kind: 'choice', default: 'hip', options: [{ value: 'shoulder', label: 'Shoulder' }, { value: 'hip', label: 'Hip' }, { value: 'knee', label: 'Knee' }] },
      { id: 'pos', label: 'Position', kind: 'choice', default: 'close', options: [{ value: 'close', label: 'Close-packed' }, { value: 'loose', label: 'Loose-packed' }] },
      { id: 'blend', label: 'Move into the position', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%', help: 'Shoulder and hip start from standing; the knee starts from 45° of flexion.' },
      LIGS,
      { id: 'through', label: 'See through the bones', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Which is the close-packed position of the knee?', options: ['About 25° of flexion', 'Full extension with the tibia turned outwards', '90° of flexion'], answer: 1,
        explain: 'Fully straight and locked by the screw-home turn: the surfaces fit best and the cruciate and collateral ligaments are taut.',
        setup: { joint: 'knee', pos: 'loose', blend: 0 }, reveal: { joint: 'knee', pos: 'close', blend: 100 } },
      { question: 'Hip in its close-packed position (extended, slightly abducted and internally rotated): what happens to the capsular ligaments?', options: ['They wind tight around the neck', 'They all go slack', 'Only the ligamentum teres tightens'], answer: 0,
        explain: 'Extension winds the iliofemoral, pubofemoral and ischiofemoral ligaments around the femoral neck; the numbers show which fibres lengthen most on these bones.',
        setup: { joint: 'hip', pos: 'close', blend: 0 }, reveal: { joint: 'hip', pos: 'close', blend: 100 } },
      { question: 'Which position is used to rest a swollen joint and to start gentle mobilisation?', options: ['The close-packed position', 'The loose-packed position', 'The end of range'], answer: 1,
        explain: 'In the loose-packed (resting) position the capsule is slackest and holds the most fluid, and the surfaces allow the most joint play.',
        setup: { joint: 'shoulder', pos: 'close', blend: 0 }, reveal: { joint: 'shoulder', pos: 'loose', blend: 100 } },
    ],
  },
  claims: [
    { id: 'c1', layer: 'anatomy', text: 'In the close-packed position the joint surfaces are most congruent, the capsule and main ligaments are taut and the joint has the least accessory movement; in the loose-packed (resting) position the capsule is slackest and joint play is greatest.', sourceIds: ['neumann', 'magee2014'], status: 'reference_supported' },
    { id: 'c2', layer: 'anatomy', text: 'Close-packed positions: shoulder, abduction with full external rotation; hip, full extension with slight abduction and internal rotation; knee, full extension with external rotation of the tibia. Loose-packed: shoulder about 55° of abduction (plane of the scapula); hip about 30° of flexion and 30° of abduction with slight external rotation; knee about 25° of flexion.', sourceIds: ['magee2014', 'neumann'], status: 'reference_supported' },
    { id: 'c3', layer: 'anatomy', text: 'The capsule and ligament fibres are straight lines between their attachment areas on the Z-Anatomy ligament models; their length changes are measured on these bones, not taken from a study.', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
};

const capsularPatterns: Concept = {
  id: 'capsular-patterns', title: 'Capsular and non-capsular patterns', theme: 'Kinesiology · Joint examination', status: 'reference_supported',
  triggers: ['capsular pattern', 'capsular patterns', 'non-capsular pattern', 'noncapsular pattern', 'non capsular pattern', 'pattern of restriction', 'frozen shoulder pattern', 'adhesive capsulitis range'],
  camera: SET_CAM,
  layers: {
    anatomy: { assets: [{ kind: 'procedural', key: 'kine-joint-set', params: { mode: 'capsular' } }], caption: 'Choose a joint, a pattern and a movement. The faint bone shows where the movement ends in a normal joint.' },
    physiology: { caption: 'Playing: the movement is tried to its end and back.' },
  },
  play: {
    tier: 'real', tierNote: `${JOINT_TIER} The limits are teaching proportions from Cyriax's descriptions, not measured on a patient.`,
    controls: [
      { id: 'joint', label: 'Joint', kind: 'choice', default: 'shoulder', options: [{ value: 'shoulder', label: 'Shoulder' }, { value: 'hip', label: 'Hip' }, { value: 'knee', label: 'Knee' }] },
      { id: 'pattern', label: 'Pattern', kind: 'choice', default: 'capsular', options: [{ value: 'normal', label: 'Normal' }, { value: 'capsular', label: 'Capsular' }, { value: 'non-capsular', label: 'Non-capsular' }] },
      { id: 'move', label: 'Movement', kind: 'choice', default: 'external', options: [
        { value: 'flexion', label: 'Flexion' }, { value: 'extension', label: 'Extension' }, { value: 'abduction', label: 'Abduction' }, { value: 'internal', label: 'Internal rotation' }, { value: 'external', label: 'External rotation' }] },
      { id: 'severity', label: 'Severity', kind: 'slider', default: 60, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'effort', label: 'How far the movement is tried', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%', help: 'As a share of the normal range.' },
      { id: 'through', label: 'See through the bones', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'In the capsular pattern of the shoulder, which movement is most limited?', options: ['Internal rotation', 'External rotation', 'Flexion'], answer: 1,
        explain: 'External rotation is lost most, then abduction, then internal rotation, as in adhesive capsulitis.',
        setup: { joint: 'shoulder', pattern: 'capsular', move: 'internal', severity: 70 }, reveal: { joint: 'shoulder', pattern: 'capsular', move: 'external', severity: 70, effort: 100 } },
      { question: 'A knee lacks the last 15° of extension with a springy end-feel, but bends fully. What pattern is this?', options: ['Capsular', 'Non-capsular', 'Normal'], answer: 1,
        explain: 'The knee capsular pattern loses much more flexion than extension. One movement blocked out of proportion is non-capsular, here typical of a displaced meniscus.',
        setup: { joint: 'knee', pattern: 'normal', move: 'extension' }, reveal: { joint: 'knee', pattern: 'non-capsular', move: 'extension', severity: 100, effort: 100 } },
      { question: 'In the capsular pattern of the hip, which movement is least limited?', options: ['External rotation', 'Flexion', 'Internal rotation'], answer: 0,
        explain: 'Flexion, abduction and internal rotation are grossly limited; external rotation is little or not limited.',
        setup: { joint: 'hip', pattern: 'capsular', move: 'flexion', severity: 70 }, reveal: { joint: 'hip', pattern: 'capsular', move: 'external', severity: 70, effort: 100 } },
    ],
  },
  claims: [
    { id: 'c1', layer: 'anatomy', text: 'A capsular pattern is a set proportion of limitation of a joint\'s movements that appears when the whole capsule is involved (arthritis, capsulitis). A limitation not in that proportion is a non-capsular pattern: ligamentous adhesion, internal derangement or a lesion outside the joint.', sourceIds: ['cyriax1982', 'magee2014'], status: 'reference_supported' },
    { id: 'c2', layer: 'anatomy', text: 'Shoulder: external rotation most limited, then abduction, then internal rotation. Hip: flexion, abduction and internal rotation grossly limited, extension slightly, external rotation little or not at all. Knee: flexion much more limited than extension.', sourceIds: ['cyriax1982', 'magee2014'], status: 'reference_supported' },
    { id: 'c3', layer: 'anatomy', text: 'The degrees shown use teaching proportions for each stage of severity; Cyriax gives the order of limitation, not exact ratios. Shoulder ranges are glenohumeral only, with the scapula still.', sourceIds: ['cyriax1982'], status: 'illustrative' },
  ],
};

const endFeels = kneeTest(
  'end-feels', 'End-feels', ['end feel', 'end-feel', 'end feels', 'end-feels', 'hard end feel', 'firm end feel', 'soft end feel', 'empty end feel', 'springy block', 'bony end feel', 'capsular end feel', 'muscle spasm end feel', 'tissue approximation'],
  { feel: 'firm' }, { position: [-0.5, -0.02, 0.16], target: [0, -0.06, 0.03] },
  'The examiner moves the tibia to the end of the range. The orange arrow is the hand on the shin; it grows with the resistance felt. The graph shows the resistance against the movement.',
  {
    tier: 'real', tierNote: `${JOINT_TIER} The resistance curves are drawings of the textbook descriptions, not measured.`,
    controls: [
      { id: 'feel', label: 'End-feel', kind: 'choice', default: 'firm', options: [
        { value: 'firm', label: 'Firm (normal)' }, { value: 'soft', label: 'Soft (normal)' }, { value: 'hard', label: 'Hard (bony block)' }, { value: 'capsular', label: 'Capsular, early' },
        { value: 'springy', label: 'Springy block' }, { value: 'spasm', label: 'Muscle spasm' }, { value: 'empty', label: 'Empty' }] },
      { id: 'push', label: "Examiner's push", kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%', help: '100% includes gentle overpressure at the end of range.' },
      { id: 'through', label: 'See through the femur', kind: 'toggle', default: false },
    ],
    predict: [
      { question: 'What is the normal end-feel of knee extension?', options: ['Hard (bone on bone)', 'Firm (capsule and ligaments stretched)', 'Soft (tissue approximation)'], answer: 1,
        explain: 'The posterior capsule and the ligaments tighten: a firm stop with a little give.',
        setup: { feel: 'firm', push: 0 }, reveal: { feel: 'firm', push: 100 } },
      { question: 'The knee will not straighten fully and bounces back from a rubbery stop. What is this end-feel?', options: ['Empty', 'Springy block', 'Soft'], answer: 1,
        explain: 'A springy block: something inside the joint, such as a displaced meniscus, blocks the movement.',
        setup: { feel: 'springy', push: 0 }, reveal: { feel: 'springy', push: 100 } },
      { question: 'The patient stops you because of pain before you feel any resistance. Why does this matter?', options: ['It is normal at the end of range', 'It can point to serious pathology (empty end-feel)', 'It means a bony block'], answer: 1,
        explain: 'An empty end-feel: the stop comes from pain, not tissue. It is seen with acute bursitis, abscess or tumour and needs further investigation.',
        setup: { feel: 'empty', push: 0 }, reveal: { feel: 'empty', push: 100 } },
    ],
  },
  [
    { text: 'End-feel is the quality of resistance the examiner feels at the end of passive range. Normal: hard (bone on bone, e.g. elbow extension), firm (tissue stretch, e.g. knee extension), soft (tissue approximation, e.g. knee flexion).', sourceIds: ['cyriax1982', 'magee2014'] },
    { text: 'Abnormal: hard or capsular stops earlier than usual, springy block (internal derangement), muscle spasm, and the empty end-feel, where pain stops the movement before resistance is felt.', sourceIds: ['cyriax1982', 'magee2014'] },
    { text: 'The curves and the stopping angles are drawings of these descriptions on the real knee bones; they are not measurements.', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
  'Kinesiology · Joint examination',
);

const screwHome = kneeTest(
  'knee-screw-home', 'Knee screw-home (locking) and unlocking', ['screw home', 'screw-home', 'screw home mechanism', 'locking of the knee', 'knee locking', 'unlocking of the knee', 'terminal rotation of the knee', 'popliteus unlocks'],
  { screw: true, arrows: false, marks: false }, KNEE_SIDE,
  `The real knee with its ligaments. ${CONTACT} Move towards straight: over the last 30° the tibia turns outwards and the knee locks.`,
  {
    tier: 'real', tierNote: LIG_TIER,
    controls: [
      { id: 'mover', label: 'Bone that moves', kind: 'choice', default: 'tibia', options: [
        { value: 'tibia', label: 'Tibia on a fixed femur (foot free)' }, { value: 'femur', label: 'Femur on a fixed tibia (standing up)' }] },
      { id: 'angle', label: 'Knee flexion', kind: 'slider', default: 0, min: 0, max: 90, step: 1, unit: '°' },
      { id: 'screw', label: 'Screw-home rotation', kind: 'toggle', default: true, help: 'Switch off to see the knee straighten without locking.' },
      LIGS,
      { id: 'through', label: 'See through the femur', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Foot free (tibia moving): as the knee straightens fully, which way does the tibia turn?', options: ['Outwards (external rotation)', 'Inwards (internal rotation)', 'It does not turn'], answer: 0,
        explain: 'Over the last 30° the tibia turns outwards on the femur, about 10°: the screw-home.',
        setup: { mover: 'tibia', angle: 40, screw: true }, reveal: { mover: 'tibia', angle: 0, screw: true } },
      { question: 'Standing up from a squat (foot fixed): what turns to lock the knee?', options: ['The femur turns inwards on the tibia', 'The femur turns outwards on the tibia', 'The patella turns'], answer: 0,
        explain: 'With the foot on the ground the femur turns inwards on the fixed tibia: the same relative turn.',
        setup: { mover: 'femur', angle: 40, screw: true }, reveal: { mover: 'femur', angle: 0, screw: true } },
      { question: 'Which muscle unlocks the knee at the start of flexion?', options: ['Popliteus', 'Biceps femoris', 'Vastus medialis'], answer: 0,
        explain: 'Popliteus turns the tibia inwards (foot free) or the femur outwards (foot fixed) to unlock the extended knee.',
        setup: { mover: 'femur', angle: 0, screw: true }, reveal: { mover: 'femur', angle: 15, screw: true } },
    ],
  },
  [
    { text: 'In the last 30° or so of extension the tibia turns outwards on the femur (about 10°), locking the knee in its close-packed position; with the foot fixed the femur turns inwards instead.', sourceIds: ['neumann', 'levangie'] },
    { text: 'Popliteus unlocks the knee at the start of flexion by turning the tibia inwards (foot free) or the femur outwards (foot fixed).', sourceIds: ['neumann'] },
    { text: 'The rotation here combines the measured lateral roll-back with an added turn near extension, set to give about 10° over the last 30°. MRI studies describe the same turn as mostly lateral femoral movement on the tibia.', sourceIds: ['freeman2005'], status: 'illustrative' },
    { text: 'The ligaments are drawn between their attachment areas on the Z-Anatomy ligament models; their length changes are measured as the bones move.', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
  'Kinesiology · Joint mechanics',
);

const lachman = kneeTest(
  'knee-lachman', 'Lachman test', ['lachman', 'lachman test', 'lachman\'s test', 'anterior tibial translation', 'acl test at 30 degrees'],
  { test: 'lachman', ligs: true }, KNEE_SIDE,
  'The knee at about 25° of flexion. The examiner pulls the tibia forwards on the femur. Compare the movement and the end point with a normal knee.',
  {
    tier: 'real', tierNote: `${LIG_TIER} ${KNEE_TEST_NOTE}`,
    controls: [INJURY, PULL, LIGS, { id: 'through', label: 'See through the femur', kind: 'toggle', default: true }],
    predict: [
      { question: 'ACL torn: what will the examiner feel at the end of the pull?', options: ['A firm end point', 'A soft or absent end point', 'A bony block'], answer: 1,
        explain: 'The ACL gives most of the restraint to the tibia moving forwards. Without it the tibia travels further and there is no firm stop.',
        setup: { injury: 'acl', pull: 0 }, reveal: { injury: 'acl', pull: 100 } },
      { question: 'How much more forward movement than the other knee is usually taken as abnormal?', options: ['1 mm', '3 mm or more', '20 mm or more'], answer: 1,
        explain: 'A side-to-side difference of 3–5 mm is nearly normal, 6–10 mm abnormal and over 10 mm severely abnormal (IKDC).',
        setup: { injury: 'intact', pull: 0 }, reveal: { injury: 'acl', pull: 100 } },
    ],
  },
  [
    { text: 'The ACL provides most (about 86%) of the restraint to the tibia moving forwards on the femur; the other structures give small secondary restraint.', sourceIds: ['butler1980'] },
    { text: 'The Lachman test is the most accurate clinical test for an ACL tear (pooled sensitivity 85%, specificity 94%).', sourceIds: ['benjaminse2006'] },
    { text: 'Side-to-side difference in anterior translation: 0–2 mm normal, 3–5 nearly normal, 6–10 abnormal, over 10 mm severely abnormal.', sourceIds: ['hefti1993'] },
    { text: 'The millimetres shown are teaching values set to these bands, not measured on these bones.', sourceIds: ['hefti1993'], status: 'illustrative' },
  ],
);

const drawer = kneeTest(
  'knee-drawer', 'Anterior and posterior drawer tests', ['anterior drawer', 'anterior drawer test', 'posterior drawer', 'posterior drawer test', 'drawer test', 'posterior sag', 'sag sign', 'godfrey sign', 'false positive anterior drawer'],
  { test: 'ant-drawer', ligs: true }, KNEE_SIDE,
  'The knee at 90° of flexion, foot fixed. The examiner pulls the tibia forwards (anterior drawer) or pushes it back (posterior drawer).',
  {
    tier: 'real', tierNote: `${LIG_TIER} ${KNEE_TEST_NOTE}`,
    controls: [
      { id: 'test', label: 'Test', kind: 'choice', default: 'ant-drawer', options: [{ value: 'ant-drawer', label: 'Anterior drawer' }, { value: 'post-drawer', label: 'Posterior drawer' }] },
      INJURY, PULL, LIGS, { id: 'through', label: 'See through the femur', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'PCL torn: before any force, where does the tibia sit at 90° of flexion?', options: ['Forwards', 'Sagged backwards', 'In its normal place'], answer: 1,
        explain: 'Without the PCL, gravity lets the tibia sag back (posterior sag sign).',
        setup: { test: 'post-drawer', injury: 'intact', pull: 0 }, reveal: { test: 'post-drawer', injury: 'pcl', pull: 0 } },
      { question: 'PCL torn: the anterior drawer shows a lot of forward movement. Is the ACL torn?', options: ['Yes', 'Not necessarily: the sagged tibia is only returning to its normal place'], answer: 1,
        explain: 'A false-positive anterior drawer: the tibia starts sagged back, so pulling it forwards first brings it back to neutral.',
        setup: { test: 'ant-drawer', injury: 'pcl', pull: 0 }, reveal: { test: 'ant-drawer', injury: 'pcl', pull: 100 } },
      { question: 'ACL torn: why may the anterior drawer move less than the Lachman test?', options: ['The hamstrings and the back of the medial meniscus can block it at 90°', 'The ACL is tighter at 90°', 'It always moves more'], answer: 0,
        explain: 'At 90° guarding hamstrings and the posterior horn of the medial meniscus can stop the tibia, so a tear may be missed, especially soon after injury.',
        setup: { test: 'ant-drawer', injury: 'acl', pull: 0 }, reveal: { test: 'ant-drawer', injury: 'acl', pull: 100 } },
    ],
  },
  [
    { text: 'The ACL is the primary restraint to anterior drawer (about 86%) and the PCL to posterior drawer (about 95%). After a PCL tear the tibia starts further back, giving a false-positive anterior drawer.', sourceIds: ['butler1980'] },
    { text: 'The anterior drawer test is accurate in long-standing ACL tears (sensitivity 92%, specificity 91%) but not soon after injury.', sourceIds: ['benjaminse2006'] },
    { text: 'The millimetres shown are teaching values set to the grading bands, not measured on these bones.', sourceIds: ['hefti1993'], status: 'illustrative' },
  ],
);

const collateral = kneeTest(
  'knee-collateral-stress', 'Valgus and varus stress tests', ['valgus stress test', 'varus stress test', 'valgus stress', 'varus stress', 'mcl test', 'lcl test', 'collateral ligament test', 'medial joint opening', 'abduction stress test', 'adduction stress test'],
  { test: 'valgus', ligs: true }, KNEE_FRONT,
  'Seen from the front. A valgus force opens the medial side (MCL); a varus force opens the lateral side (LCL). Test at 30° of flexion and in full extension.',
  {
    tier: 'real', tierNote: `${LIG_TIER} ${KNEE_TEST_NOTE}`,
    controls: [
      { id: 'test', label: 'Test', kind: 'choice', default: 'valgus', options: [{ value: 'valgus', label: 'Valgus (MCL)' }, { value: 'varus', label: 'Varus (LCL)' }] },
      { id: 'at', label: 'Knee position', kind: 'choice', default: '30', options: [{ value: '30', label: '30° of flexion' }, { value: '0', label: 'Full extension' }] },
      INJURY, PULL, LIGS,
    ],
    predict: [
      { question: 'MCL torn alone: at which knee position does the medial side open most?', options: ['30° of flexion', 'Full extension'], answer: 0,
        explain: 'At 30° the MCL gives most of the valgus restraint (about 78%). In extension the posterior capsule and cruciates still hold the joint.',
        setup: { test: 'valgus', at: '0', injury: 'mcl', pull: 100 }, reveal: { test: 'valgus', at: '30', injury: 'mcl', pull: 100 } },
      { question: 'The medial side opens widely even in full extension. What does that suggest?', options: ['A grade I sprain', 'The cruciates or the posterior capsule are torn as well', 'Nothing: it is normal'], answer: 1,
        explain: 'Opening in full extension means the secondary restraints are also injured.',
        setup: { test: 'valgus', at: '0', injury: 'mcl', pull: 0 }, reveal: { test: 'valgus', at: '0', injury: 'acl-mcl', pull: 100 } },
    ],
  },
  [
    { text: 'The MCL gives about 57% of the restraint to valgus at 5° of flexion and 78% at 25°; the LCL about 55% and 69% of the restraint to varus.', sourceIds: ['grood1981'] },
    { text: 'Medial or lateral opening at 30° is graded: grade I under 5 mm, grade II 5–10 mm, grade III over 10 mm. Opening in full extension suggests injury to the cruciates or posterior capsule as well.', sourceIds: ['magee2014', 'grood1981'] },
    { text: 'The millimetres shown are teaching values set to these bands, not measured on these bones.', sourceIds: ['magee2014'], status: 'illustrative' },
  ],
);

const pivotShift = kneeTest(
  'knee-pivot-shift', 'Pivot shift test', ['pivot shift', 'pivot shift test', 'lateral pivot shift', 'macintosh test', 'anterolateral rotatory instability', 'jerk test'],
  { test: 'pivot', ligs: true, itb: true }, { position: [-0.36, 0.05, 0.2], target: [0, -0.02, 0.01] },
  'Valgus and internal rotation are applied and the knee is taken from straight into flexion. Without the ACL the lateral tibia sits forwards, then shifts back suddenly near 30–40°. The purple band is the iliotibial band.',
  {
    tier: 'real', tierNote: `${LIG_TIER} The amount of shift and the angle where it reduces are textbook values, not measured on these bones.`,
    controls: [
      INJURY,
      { id: 'angle', label: 'Knee flexion', kind: 'slider', default: 0, min: 0, max: 60, step: 1, unit: '°' },
      LIGS,
      { id: 'itb', label: 'Show the iliotibial band', kind: 'toggle', default: true },
      { id: 'through', label: 'See through the femur', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'ACL torn: what happens as the knee bends past about 30–40°?', options: ['The lateral tibia shifts back with a clunk', 'The knee locks', 'Nothing'], answer: 0,
        explain: 'The subluxed lateral tibial plateau reduces suddenly as the iliotibial band passes behind the flexion axis.',
        setup: { injury: 'acl', angle: 0 }, reveal: { injury: 'acl', angle: 50 } },
      { question: 'A positive pivot shift: how strongly does it point to an ACL tear?', options: ['Weakly: many false positives', 'Strongly: it is very specific', 'Not at all'], answer: 1,
        explain: 'Pooled specificity is about 98%, but sensitivity is low (about 24%) in an awake patient, so a negative test does not rule out a tear.',
        setup: { injury: 'acl', angle: 0 }, reveal: { injury: 'acl', angle: 35 } },
    ],
  },
  [
    { text: 'With the ACL torn, valgus and internal rotation near extension let the lateral tibial plateau sit forwards (subluxed); with flexion it reduces with a sudden shift, felt as the pivot shift.', sourceIds: ['galway1980'] },
    { text: 'The reduction happens as the iliotibial band passes behind the flexion axis and pulls the tibia back.', sourceIds: ['galway1980', 'magee2014'] },
    { text: 'The pivot shift is very specific for an ACL tear (pooled specificity 98%) but has low sensitivity (24%).', sourceIds: ['benjaminse2006'] },
    { text: 'The shift of 8 mm (10 mm with the MCL also torn) and its reduction between 28° and 38° are teaching values.', sourceIds: ['galway1980'], status: 'illustrative' },
  ],
);

const instability = kneeTest(
  'knee-instability', 'Knee instability when standing and turning', ['knee instability', 'giving way', 'knee giving way', 'rotatory instability', 'anteromedial rotatory instability', 'posterolateral instability', 'varus thrust', 'unstable knee'],
  { test: 'stance', ligs: true }, { position: [-0.3, 0.06, 0.24], target: [0, -0.02, 0.01] },
  'Standing on the leg: the femur moves on the fixed tibia. Choose the torn ligament and the load. The femur moves; the numbers give the movement of the tibia relative to it.',
  {
    tier: 'real', tierNote: `${LIG_TIER} The amounts of movement are teaching values, not measured.`,
    controls: [
      INJURY,
      { id: 'load', label: 'Load', kind: 'choice', default: 'twist', options: [
        { value: 'straight', label: 'Landing straight' }, { value: 'twist', label: 'Cutting (turning on the foot)' }, { value: 'valgus', label: 'Knee pushed inwards' }, { value: 'varus', label: 'Knee pushed outwards' }] },
      { id: 'angle', label: 'Knee flexion', kind: 'slider', default: 10, min: 0, max: 60, step: 1, unit: '°' },
      { id: 'pull', label: 'Load', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
      LIGS,
    ],
    predict: [
      { question: 'ACL torn, cutting on a nearly straight knee: what gives way?', options: ['The lateral tibia shifts forwards (anterolateral rotatory instability)', 'The medial side opens', 'Nothing'], answer: 0,
        explain: 'The same shift as the pivot shift test: the knee "gives way" on turning.',
        setup: { injury: 'acl', load: 'twist', angle: 10, pull: 0 }, reveal: { injury: 'acl', load: 'twist', angle: 10, pull: 100 } },
      { question: 'PCL torn: as the knee bends under load, what happens to the tibia?', options: ['It sags further back', 'It moves forwards', 'It locks'], answer: 0,
        explain: 'The PCL holds the tibia from sliding back; without it the backward sag grows with flexion.',
        setup: { injury: 'pcl', load: 'straight', angle: 0, pull: 100 }, reveal: { injury: 'pcl', load: 'straight', angle: 60, pull: 100 } },
    ],
  },
  [
    { text: 'Knee instabilities are classed by the direction of abnormal movement: straight (anterior, posterior, medial, lateral) and rotatory (anteromedial, anterolateral, posterolateral), each linked to the ligaments that are torn.', sourceIds: ['hughston1976'] },
    { text: 'The ACL resists forward movement of the tibia and the pivot of the lateral plateau; the PCL resists backward movement; the MCL resists valgus and the LCL varus.', sourceIds: ['butler1980', 'grood1981'] },
    { text: 'The amounts of movement are teaching values, not measured.', sourceIds: ['hughston1976'], status: 'illustrative' },
  ],
);

export const kinesiologyPack: ConceptPack = {
  formatVersion: 1,
  id: 'kinesiology',
  title: 'Clinical kinesiology',
  version: '0.2.0',
  credits: [
    {
      text: 'Z-Anatomy, the libre 3D atlas of anatomy (Gauthier Kervyn, Marcin Zielinski and contributors). Modified for MedVR: bones cut to the joint ends, smoothed, joint surfaces fitted and compressed; ligament and capsule attachment areas taken from the ligament models and drawn as fibres',
      licence: 'CC BY-SA 4.0',
      url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
      licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    },
  ],
  sources: [
    { id: 'z-anatomy', citation: 'Z-Anatomy, the libre 3D atlas of anatomy (Kervyn, Zielinski and contributors). CC BY-SA 4.0.', url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy' },
    { id: 'kendall', citation: 'Kendall, F. P., McCreary, E. K., Provance, P. G., Rodgers, M. M., & Romani, W. A. (2005). Muscles: Testing and function with posture and pain (5th ed.). Lippincott Williams & Wilkins.' },
    { id: 'neumann', citation: 'Neumann, D. A. (2017). Kinesiology of the musculoskeletal system: Foundations for rehabilitation (3rd ed.). Elsevier.' },
    { id: 'perry', citation: 'Perry, J., & Burnfield, J. M. (2010). Gait analysis: Normal and pathological function (2nd ed.). SLACK.' },
    { id: 'winter', citation: 'Winter, D. A. (2009). Biomechanics and motor control of human movement (4th ed.). Wiley.' },
    { id: 'neumann2012', citation: 'Neumann, D. A. (2012). The convex-concave rules of arthrokinematics: Flawed or perhaps just misinterpreted? Journal of Orthopaedic & Sports Physical Therapy, 42(2), 53-55.' },
    { id: 'levangie', citation: 'Levangie, P. K., & Norkin, C. C. (2005). Joint structure and function: A comprehensive analysis (4th ed.). F. A. Davis.' },
    { id: 'freeman2005', citation: 'Freeman, M. A. R., & Pinskerova, V. (2005). The movement of the normal tibio-femoral joint. Journal of Biomechanics, 38(2), 197-208.', doi: '10.1016/j.jbiomech.2004.02.006' },
    { id: 'magee2014', citation: 'Magee, D. J. (2014). Orthopedic physical assessment (6th ed.). Elsevier Saunders.' },
    { id: 'cyriax1982', citation: 'Cyriax, J. (1982). Textbook of orthopaedic medicine: Vol. 1. Diagnosis of soft tissue lesions (8th ed.). Baillière Tindall.' },
    { id: 'benjaminse2006', citation: 'Benjaminse, A., Gokeler, A., & van der Schans, C. P. (2006). Clinical diagnosis of an anterior cruciate ligament rupture: A meta-analysis. Journal of Orthopaedic & Sports Physical Therapy, 36(5), 267-288.', doi: '10.2519/jospt.2006.2011' },
    { id: 'butler1980', citation: 'Butler, D. L., Noyes, F. R., & Grood, E. S. (1980). Ligamentous restraints to anterior-posterior drawer in the human knee: A biomechanical study. Journal of Bone and Joint Surgery (American), 62(2), 259-270.' },
    { id: 'grood1981', citation: 'Grood, E. S., Noyes, F. R., Butler, D. L., & Suntay, W. J. (1981). Ligamentous and capsular restraints preventing straight medial and lateral laxity in intact human cadaver knees. Journal of Bone and Joint Surgery (American), 63(8), 1257-1269.' },
    { id: 'hefti1993', citation: 'Hefti, F., Müller, W., Jakob, R. P., & Stäubli, H. U. (1993). Evaluation of knee ligament injuries with the IKDC form. Knee Surgery, Sports Traumatology, Arthroscopy, 1(3-4), 226-234.' },
    { id: 'galway1980', citation: 'Galway, H. R., & MacIntosh, D. L. (1980). The lateral pivot shift: A symptom and sign of anterior cruciate ligament insufficiency. Clinical Orthopaedics and Related Research, 147, 45-50.' },
    { id: 'hughston1976', citation: 'Hughston, J. C., Andrews, J. R., Cross, M. J., & Moschi, A. (1976). Classification of knee ligament instabilities. Part I. The medial compartment and cruciate ligaments. Journal of Bone and Joint Surgery (American), 58(2), 159-172.' },
    { id: 'johal2005', citation: "Johal, P., Williams, A., Wragg, P., Hunt, D., & Gedroyc, W. (2005). Tibio-femoral movement in the living knee: A study of weight bearing and non-weight bearing knee kinematics using 'interventional' MRI. Journal of Biomechanics, 38(2), 269-276." },
  ],
  concepts: [
    shoulderJoint,
    hipJoint,
    kneeJoint,
    packedPositions,
    screwHome,
    capsularPatterns,
    endFeels,
    lachman,
    drawer,
    collateral,
    pivotShift,
    instability,
    post('posture-plumb', 'Plumb line: normal standing posture', ['plumb line', 'plumbline', 'posture analysis', 'standing posture', 'ideal posture'], 'normal', SIDE, 'Ideal alignment (Kendall): the line falls through the ear, shoulder, greater trochanter, slightly in front of the knee axis and ankle.'),
    post('posture-lordosis', 'Lordotic posture', ['lordosis', 'lordotic posture', 'anterior pelvic tilt', 'hyperlordosis'], 'lordosis', SIDE, 'Anterior pelvic tilt with increased lumbar lordosis and thoracic kyphosis. Tight hip flexors and back extensors; weak abdominals and gluteals.'),
    post('posture-flat-back', 'Flat back posture', ['flat back', 'flatback', 'posterior pelvic tilt'], 'flat-back', SIDE, 'Posterior pelvic tilt, reduced lumbar lordosis, hips extended. Tight hamstrings.'),
    post('posture-sway-back', 'Sway back posture', ['sway back', 'swayback'], 'sway-back', SIDE, 'Pelvis shifted forward, posterior tilt, hips extended, knees hyperextended, long thoracic kyphosis, head forward.'),
    post('posture-forward-head', 'Forward head posture', ['forward head', 'rounded shoulders', 'upper crossed'], 'forward-head', SIDE, 'The head sits in front of the shoulders: lower cervical flexion with upper cervical extension.'),
    post('posture-scoliosis', 'Scoliosis (back view)', ['scoliosis', 'lateral curvature', 'rib hump'], 'scoliosis', BACK, 'A lateral curve with vertebral rotation (rib hump). Seen from behind, the spine leaves the plumb line.'),
    concept('balance-lean', 'Centre of gravity and base of support', ['centre of gravity', 'center of gravity', 'base of support', 'line of gravity', 'stability', 'limit of stability'],
      { mode: 'balance', stance: 'lean' }, OBL,
      { anatomy: 'Press Play: the body leans forward as one piece over the ankles. The line of gravity turns red when it leaves the base of support.', physiology: 'The weight (W) and the ground reaction (R) are equal and opposite; W times its moment arm about the ankle is the torque the calf muscles must balance.', medicine: 'Switch on to stoop (hips and trunk flexed): the centre of gravity starts nearer the toes, so the margin of stability shrinks.' },
      'A body is in equilibrium when the line of gravity falls within the base of support. The whole-body centre of gravity is computed from standard segment masses (Winter) and the posed joint centres.', ['winter', 'neumann'], 'Biomechanics · Stability and balance'),
    concept('balance-one-leg', 'One-leg stance and the hip abductors', ['one leg stance', 'single leg stance', 'hip abductors lever', 'trendelenburg sign', 'abductor force'],
      { mode: 'balance', stance: 'one-leg' }, FRONT,
      { anatomy: 'Press Play: the body shifts over the right foot. Purple bars are the moment arms of body weight and of the abductors about the hip.', physiology: 'The abductors have the shorter moment arm, so their force is a multiple of body weight; the hip joint reaction force is larger still.', medicine: 'Switch on: weak or paralysed abductors (superior gluteal nerve). The pelvis drops on the lifted side and the line of gravity falls outside the foot.' },
      'In single-leg stance the hip abductors must balance the moment of body weight; their moment arm is shorter, so the muscle force and the joint reaction force exceed body weight.', ['neumann', 'winter'], 'Biomechanics · Stability and balance'),
    arth('arthro-roll', 'Roll of a joint surface', ['joint roll', 'roll of the joint', 'roll and slide'], 'roll', 'Roll: equal arcs of the two surfaces meet, so new points meet new points', 'Switch on has no effect here.', 'In a roll, new points on one surface meet new points on the other.'),
    arth('arthro-slide', 'Slide (glide) of a joint surface', ['joint slide', 'joint glide', 'glide of the joint', 'translation of joint surface'], 'slide', 'Slide: one point of the moving surface meets many points of the fixed one', 'Switch on has no effect here.', 'In a slide (glide), one point of the moving surface contacts many points of the other.'),
    arth('arthro-spin', 'Spin of a joint surface', ['joint spin', 'spin of the joint'], 'spin', 'Spin: the surface turns about a fixed axis at one point of contact', 'Switch on has no effect here.', 'In a spin, one point of contact stays and the bone turns about its long axis.'),
    arth('arthro-convex', 'Convex on concave rule (drawing)', ['convex concave schematic', 'convex on concave drawing'], 'convex', 'Convex head in a concave socket: roll and slide in opposite directions', 'Switch on: the slide is lost (tight capsule). The head only rolls and rides up the socket.', 'When a convex surface moves on a concave one, roll and slide are in opposite directions, so the centre of the head stays in place.'),
    arth('arthro-concave', 'Concave on convex rule (drawing)', ['concave convex schematic', 'concave on convex drawing'], 'concave', 'Concave surface on a convex one: roll and slide in the same direction', 'Switch on: the slide is lost and the surface only rolls.', 'When a concave surface moves on a convex one, roll and slide are in the same direction.'),
    gait('gait-normal', 'Normal gait cycle', ['gait cycle', 'normal gait', 'walking cycle', 'gait', 'walking'], 'normal', 'Normal walking: stance is about 60% of the cycle and swing 40%.'),
    gait('gait-trendelenburg', 'Trendelenburg gait', ['trendelenburg gait', 'trendelenburg sign gait', 'gluteus medius gait'], 'trendelenburg', 'Weak right gluteus medius: the pelvis drops on the left in right stance.'),
    gait('gait-lurch', 'Gluteus medius lurch', ['gluteus medius lurch', 'compensated trendelenburg', 'lurch'], 'lurch', 'The trunk leans over the weak hip in stance, shortening the weight moment arm.'),
    gait('gait-foot-drop', 'Foot drop (steppage) gait', ['foot drop gait', 'steppage', 'steppage gait', 'foot slap'], 'foot-drop', 'Dorsiflexors paralysed (common fibular nerve): foot slap at heel strike, high steppage in swing.'),
    gait('gait-hemiplegic', 'Hemiplegic gait', ['hemiplegic gait', 'circumduction', 'stroke gait', 'hip hiking'], 'hemiplegic', 'Stiff knee, plantarflexed ankle, circumduction and hip hiking, arm held flexed.'),
    gait('gait-antalgic', 'Antalgic gait', ['antalgic gait', 'painful limp', 'limp'], 'antalgic', 'Painful hip: short stance on the painful side and a trunk lean over the painful hip.'),
  ],
};
