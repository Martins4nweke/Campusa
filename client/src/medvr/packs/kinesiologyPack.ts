// Kinesiology pack: the whole-skeleton "kinesiology body" with the plumb line and posture deviations (Week 6),
// balance, centre of gravity and the hip lever system (Week 2), and gait with its compensations (Weeks 9-10).
// Built from the atlas bones (core/kineBody.ts). All Illustrative: typical textbook angles, not one patient.
// Joint mechanics on real bones (core/kineJoint.ts): the convex-concave rule, roll, slide and spin at the shoulder,
// hip and knee, playable, with live numbers measured on the Z-Anatomy bones.
// Packed positions, end-feels, capsular patterns, the screw-home, knee ligament tests and instability (stage 53):
// the same real bones with the Z-Anatomy ligaments drawn as fibres between their attachment areas.
// Shelves: every concept's theme starts with its shelf, "Biomechanics" or "Kinesiology". No course codes or weeks.

import type { Concept, ConceptPack, PlayControl, PlaySpec, PlayValues, PredictSpec } from '../core/types';
import type { ProceduralRegistry } from '../core/viewer';
import { buildArthro, type ArthroMode } from '../core/kineArthro';
import { buildKine, type KineParams } from '../core/kineBody';
import { buildJoint, type JointKey } from '../core/kineJoint';
import { buildJointSet, type SetMode } from '../core/kineJointSet';
import { buildShoulderComplex } from '../core/kineShoulderComplex';
import { buildAnkle } from '../core/kineAnkle';
import { buildLumbar } from '../core/kineLumbar';
import { buildMobilise, type MobiliseMode } from '../core/kineMobilise';
import { buildCompare, type CompareMode } from '../core/kineCompare';
import { buildElbow } from '../core/kineElbow';
import { buildHand } from '../core/kineHand';
import { buildSpine } from '../core/kineSpine';
import { buildLimb } from '../core/kineLimb';
import { buildFoot } from '../core/kineFoot';
import { buildJaw } from '../core/kineJaw';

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
  'kine-shoulder-complex': (params) => buildShoulderComplex(JOINT_BASE, params),
  'kine-ankle': (params) => buildAnkle(JOINT_BASE, params),
  'kine-lumbar': (params) => buildLumbar(JOINT_BASE, params),
  'kine-mobilise': (params) => buildMobilise(JOINT_BASE, String(params.mode) as MobiliseMode),
  'kine-compare': (params) => buildCompare(JOINT_BASE, String(params.mode) as CompareMode),
  'kine-elbow': (params) => buildElbow(JOINT_BASE, params),
  'kine-hand': (params) => buildHand(JOINT_BASE, params),
  'kine-spine': (params) => buildSpine(JOINT_BASE, params),
  'kine-limb': (params) => buildLimb(JOINT_BASE, params),
  'kine-foot': (params) => buildFoot(JOINT_BASE, params),
  'kine-jaw': (params) => buildJaw(JOINT_BASE, params),
};

// The whole-skeleton views: atlas bones, joint centres estimated, typical textbook angles.
const SKELETON: PlaySpec = {
  tier: 'real',
  tierNote: 'Real bones from the atlas (Z-Anatomy); joint centres estimated from the bone shapes; angles are typical textbook values.',
  controls: [],
};
const SCHEMATIC: PlaySpec = {
  tier: 'simplified',
  tierNote: 'A drawing of a ball on a plate to show the definitions. The same movements on real bones (shoulder, hip, knee) are under Joint mechanics.',
  controls: [],
};
const play = (base: PlaySpec, controls: PlayControl[], predict: PredictSpec[], presets?: PlaySpec['presets']): PlaySpec => ({ ...base, controls, predict, ...(presets ? { presets } : {}) });
const slider = (id: string, label: string, def: number, min: number, max: number, unit: string, help?: string, step = 1): PlayControl => ({ id, label, kind: 'slider', default: def, min, max, step, unit, ...(help ? { help } : {}) });
const toggle = (id: string, label: string, help?: string): PlayControl => ({ id, label, kind: 'toggle', default: false, ...(help ? { help } : {}) });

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
      // roll, slide and spin have their own drawing; every other view is built on the whole skeleton
      anatomy: { assets: [{ kind: 'procedural', key: params.mode === 'roll' || params.mode === 'slide' || params.mode === 'spin' ? 'kine-arthro' : 'kine-body', params }], caption: captions.anatomy },
      physiology: { caption: captions.physiology },
      ...(captions.medicine ? { medicine: { caption: captions.medicine } } : {}),
    },
    claims: [
      { id: 'c1', layer: 'anatomy', text: params.mode === 'roll' || params.mode === 'slide' || params.mode === 'spin' ? 'A ball on a plate, drawn to show the definitions; it is not a real joint.' : 'The skeleton is made from the atlas bones (Z-Anatomy); joint centres are estimated from the bone shapes.', sourceIds: params.mode === 'roll' || params.mode === 'slide' || params.mode === 'spin' ? ['neumann'] : ['z-anatomy'], status: 'illustrative' },
      { id: 'c2', layer: captions.medicine ? 'medicine' : 'anatomy', text: claimText, sourceIds, status: 'illustrative' },
    ],
  };
}

const BACK = { position: [0, 0.95, -3] as [number, number, number], target: [0, 0.9, 0] as [number, number, number] };
const OBL = { position: [-1.9, 1.3, 2.2] as [number, number, number], target: [0, 0.8, 0] as [number, number, number] };
const FRONT = { position: [0.3, 1.2, 3] as [number, number, number], target: [0, 0.8, 0] as [number, number, number] };
const GAIT = { position: [-3.4, 0.9, 0] as [number, number, number], target: [0, 0.85, 0] as [number, number, number] };

const POSTURES = [
  { value: 'normal', label: 'Ideal' }, { value: 'lordosis', label: 'Lordotic' }, { value: 'flat-back', label: 'Flat back' },
  { value: 'sway-back', label: 'Sway back' }, { value: 'forward-head', label: 'Forward head' },
];
const post = (id: string, title: string, trig: string[], variant: string, cam: typeof SIDE, what: string, q?: PredictSpec) =>
  concept(id, title, trig, { mode: 'posture', variant }, cam,
    { anatomy: 'Plumb line (yellow) and landmarks. Green: within 2.5 cm of the line; amber: up to 4 cm; red: more. Drag the slider from ideal alignment to the deviation.', physiology: 'Playing: the posture moves between ideal and the deviation.', medicine: what },
    what, ['kendall', 'neumann'], 'Kinesiology · Posture',
    play(SKELETON, [
      ...(variant === 'scoliosis' ? [] : [{ id: 'variant', label: 'Posture', kind: 'choice' as const, default: variant, options: POSTURES }]),
      slider('deviation', 'How marked the deviation is', 0, 0, 100, '%', '0% is ideal alignment; 100% is the typical textbook deviation. Each landmark shows its distance from the plumb line.'),
    ], q ? [{ ...q, setup: { deviation: 0 }, reveal: { deviation: 100 } }] : []));

const gait = (id: string, title: string, trig: string[], variant: string, what: string, q: PredictSpec) =>
  concept(id, title, trig, { mode: 'gait', variant }, GAIT,
    { anatomy: 'Drag the slider to stop the walking at any point in the cycle, or press Play to watch it at half speed. Labels give the phase of each leg.', physiology: 'Right heel strike starts the cycle; stance is the first 60%.', medicine: what },
    what, ['perry', 'neumann'], 'Kinesiology · Gait',
    play(SKELETON, [
      slider('phase', 'Position in the walking cycle', 0, 0, 100, '%', 'Right heel strike is 0%. Stance is about the first 60%.'),
      ...(variant === 'normal' ? [] : [toggle('problem', 'Show the gait problem', 'Switch on to see the compensation; off for normal walking.')]),
    ], [q]));

const ARTH = { position: [0.1, 0.12, 1.5] as [number, number, number], target: [0.1, 0.07, 0] as [number, number, number] };
// Wording that belongs to other concepts: mobilisation techniques (Maitland, Mulligan) and the ankle.
const MOB = '\\b(mobili[sz]\\w*|maitland|mulligan|snags?|grades?|stiff\\w*|restricted)\\b';
const ANKLE = '\\b(talus|talar|ankle|talocrural|dorsiflex\\w*|plantarflex\\w*)\\b';
const rollControls = (first: string): PlayControl[] => [
  { id: 'movement', label: 'Movement', kind: 'choice', default: first, options: [
    { value: 'roll', label: 'Roll' }, { value: 'slide', label: 'Slide (glide)' }, { value: 'spin', label: 'Spin' }, { value: 'rollslide', label: 'Roll with slide' }] },
  slider('amount', 'How far it moves', 0, 0, 100, '%', 'Orange ticks are on the moving surface, blue ticks on the fixed one. They light up as they meet.'),
  slider('slip', 'Share of the roll that slips', 50, 0, 100, '%', 'Used by "Roll with slide": 0% is a pure roll; 100% cancels the roll completely, as when a head rolls up while sliding down.', 5),
];
const arth = (id: string, title: string, trig: string[], patterns: string[], mode: string, a: string, claim: string, q: PredictSpec, presets?: PlaySpec['presets']): Concept => ({
  patterns,
  avoid: [MOB, ANKLE],
  ...concept(id, title, trig, { mode }, ARTH,
    { anatomy: a + ' A ball on a plate, seen from the side (a drawing, not a joint). Choose a movement and drag the slider: the numbers come from the definitions.', physiology: 'Playing: the movement runs out and back. Pause to use the slider again.', medicine: '' },
    claim, ['neumann', 'kendall'], 'Kinesiology · Joint mechanics',
    play(SCHEMATIC, rollControls(mode), [{ ...q, setup: { movement: mode, amount: 0 }, reveal: { movement: mode, amount: 60 } }], presets)),
});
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
  ['glenohumeral arthrokinematics', 'shoulder arthrokinematics', 'humeral head roll and slide', 'spin of the humeral head'],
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
  ['knee arthrokinematics', 'tibiofemoral roll and slide', 'femoral roll back', 'femoral rollback', 'roll back of the femur', 'tibia on femur', 'femur on tibia', 'open chain knee flexion', 'closed chain knee flexion'],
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

endFeels.notFor = ['\\b(shoulder|glenohumeral|humer\\w*|scapula\\w*|hip|femoral head|elbow|wrist|hand|finger|thumb|ankle|talus|spine|lumbar|cervical|thoracic)\\b'];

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

// ---------- stage 54: the shoulder complex and joint mobilisation ----------

const CX_TIER = 'Real bones (Z-Anatomy clavicle, scapula and humerus); joint ends and landmarks taken from the bones. The rhythm (how much of the elevation is glenohumeral and how much scapular) and the share at each clavicular joint are teaching values after Inman and Ludewig; the gap under the acromion is measured. The thorax is not shown.';
const ELEV = { id: 'elev', label: 'Arm elevation (plane of the scapula)', kind: 'slider' as const, default: 90, min: 0, max: 170, step: 1, unit: '°', help: 'The target; the measured elevation is in the numbers.' };
const RHYTHM = {
  id: 'rhythm', label: 'Shoulder', kind: 'choice' as const, default: 'normal', options: [
    { value: 'normal', label: 'Normal' }, { value: 'fixed', label: 'Scapula held still' }, { value: 'frozen', label: 'Stiff glenohumeral joint' }, { value: 'serratus', label: 'Weak serratus anterior' }],
};
const ER = { id: 'er', label: 'External rotation of the humerus with elevation', kind: 'toggle' as const, default: true };
const SEE_SCAP = { id: 'through', label: 'See through the scapula', kind: 'toggle' as const, default: false };
const FRONT_CX = { position: [0.0, 0.14, 0.95] as [number, number, number], target: [0.04, 0.09, 0] as [number, number, number] };
const BACK_CX = { position: [0.1, 0.03, -0.72] as [number, number, number], target: [0.06, -0.02, 0] as [number, number, number] };

function custom(
  id: string, title: string, theme: string, triggers: string[], key: string, params: Record<string, string | number | boolean>,
  cam: { position: [number, number, number]; target: [number, number, number] }, caption: string, play: PlaySpec,
  claims: { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' }[],
): Concept {
  return {
    id, title, theme, triggers, status: 'reference_supported', play, camera: cam,
    layers: {
      anatomy: { assets: [{ kind: 'procedural', key, params }], caption },
      physiology: { caption: 'Playing: the movement runs out and back. Pause to use the controls again.' },
    },
    claims: claims.map((c, i) => ({ id: `c${i + 1}`, layer: 'anatomy' as const, text: c.text, sourceIds: c.sourceIds, status: c.status ?? 'reference_supported' })),
  };
}
const RHYTHM_CLAIMS = [
  { text: 'Raising the arm combines glenohumeral movement with upward rotation of the scapula, about 2 degrees to 1 overall; in the first 30 degrees or so the scapula moves little.', sourceIds: ['inman1944', 'neumann'] },
  { text: 'The scapula also tilts backwards and the humerus turns outwards as the arm rises; the clavicle elevates and retracts at the sternoclavicular joint and rotates backwards about its long axis.', sourceIds: ['ludewig2009'] },
  { text: 'The degrees shown follow these descriptions as teaching values; the bones and the gap under the acromion are real.', sourceIds: ['inman1944', 'ludewig2009'], status: 'illustrative' as const },
];

const shoulderRhythm = custom(
  'shoulder-rhythm', 'Scapulohumeral rhythm', 'Kinesiology · Shoulder complex',
  ['scapulohumeral rhythm', 'scapulo-humeral rhythm', 'shoulder rhythm', 'glenohumeral to scapular ratio', 'two to one ratio', 'shoulder complex', 'shoulder elevation', 'scapular upward rotation'],
  'kine-shoulder-complex', { focus: 'rhythm' }, FRONT_CX,
  'The right shoulder girdle from the front. Raise the arm: the glenohumeral and scapular parts are measured on the bones. Try the scapula held still or a stiff joint.',
  {
    tier: 'real', tierNote: CX_TIER, controls: [ELEV, RHYTHM, ER, SEE_SCAP],
    predict: [
      { question: 'Arm raised to 170°: roughly how much of it is glenohumeral?', options: ['About a third', 'About two-thirds', 'All of it'], answer: 1,
        explain: 'About 2:1 overall: here about 110° glenohumeral and 60° of scapular upward rotation.', setup: { elev: 0, rhythm: 'normal' }, reveal: { elev: 170, rhythm: 'normal' } },
      { question: 'With the scapula held still, how high can the arm go?', options: ['About 170°', 'About 120°', 'About 60°'], answer: 1,
        explain: 'The glenohumeral joint alone gives about 120°; the rest needs the scapula to turn upwards.', setup: { elev: 0, rhythm: 'fixed' }, reveal: { elev: 170, rhythm: 'fixed' } },
      { question: 'Stiff glenohumeral joint (e.g. frozen shoulder): how does the person still lift the arm?', options: ['More scapular and clavicular movement (hitching)', 'More glenohumeral movement', 'They cannot lift it at all'], answer: 0,
        explain: 'The scapula and clavicle do more, so the ratio falls towards 1:1 or less and the shoulder hitches.', setup: { elev: 0, rhythm: 'frozen' }, reveal: { elev: 120, rhythm: 'frozen' } },
    ],
  },
  RHYTHM_CLAIMS,
);

const scAc = custom(
  'shoulder-sc-ac', 'Sternoclavicular and acromioclavicular movement', 'Kinesiology · Shoulder complex',
  ['sternoclavicular joint', 'sternoclavicular movement', 'acromioclavicular joint', 'acromioclavicular movement', 'clavicle elevation', 'clavicle posterior rotation', 'clavicular rotation', 'sc joint', 'ac joint'],
  'kine-shoulder-complex', { focus: 'clavicle' }, { position: [0.05, 0.3, 0.62] as [number, number, number], target: [0.08, 0.02, 0] as [number, number, number] },
  'From the front and above. As the arm rises the clavicle elevates, retracts and rotates backwards at the sternoclavicular joint; the scapula turns on it at the acromioclavicular joint.',
  {
    tier: 'real', tierNote: CX_TIER, controls: [ELEV, RHYTHM, SEE_SCAP],
    predict: [
      { question: 'As the arm rises fully, which way does the clavicle turn about its own long axis?', options: ['Backwards (posterior rotation)', 'Forwards', 'It does not turn'], answer: 0,
        explain: 'The crank-shaped clavicle rotates backwards, which lets the scapula keep turning upwards.', setup: { elev: 0 }, reveal: { elev: 170 } },
      { question: 'At which joint does the lateral end of the clavicle rise?', options: ['Sternoclavicular', 'Acromioclavicular', 'Glenohumeral'], answer: 0,
        explain: 'Elevation of the clavicle happens at the sternoclavicular joint; the acromioclavicular joint adjusts the scapula on the clavicle.', setup: { elev: 0 }, reveal: { elev: 120 } },
    ],
  },
  RHYTHM_CLAIMS,
);

const impingement = custom(
  'shoulder-impingement', 'Subacromial impingement and the painful arc', 'Kinesiology · Shoulder complex',
  ['painful arc', 'subacromial impingement', 'impingement', 'shoulder impingement', 'greater tuberosity under the acromion', 'supraspinatus impingement', 'subacromial space'],
  'kine-shoulder-complex', { focus: 'impingement' }, { position: [-0.2, 0.08, 0.36] as [number, number, number], target: [0, 0.01, 0] as [number, number, number] },
  'The red dot is the greater tuberosity. Its distance to the underside of the acromion is measured as the arm rises. The graph shows it against elevation.',
  {
    tier: 'real', tierNote: `${CX_TIER} The tendon and bursa thickness (about 6 mm) is a teaching value.`,
    controls: [ELEV, ER, RHYTHM, { id: 'inflamed', label: 'Inflamed tendon (painful)', kind: 'toggle', default: true }],
    predict: [
      { question: 'Turning the arm outwards while raising it: what happens to the gap under the acromion?', options: ['It is larger: the tuberosity turns away from the acromion', 'It is smaller', 'No change'], answer: 0,
        explain: 'External rotation carries the greater tuberosity behind the acromion; without it the tuberosity meets the acromion sooner.', setup: { elev: 120, er: false }, reveal: { elev: 120, er: true } },
      { question: 'Weak serratus anterior: what happens to the room under the acromion?', options: ['Less room: the scapula turns up less, so the tuberosity meets the acromion earlier', 'More room', 'No change'], answer: 0,
        explain: 'Poor upward rotation (and an anterior tilt) narrows the space: one reason scapular control is trained in impingement.', setup: { elev: 100, rhythm: 'normal' }, reveal: { elev: 100, rhythm: 'serratus' } },
    ],
  },
  [
    { text: 'The supraspinatus tendon and subacromial bursa pass between the greater tuberosity and the acromion; pain on raising the arm in the middle of the range, easing above it, is the painful arc (about 60–120 degrees).', sourceIds: ['kessel1977', 'neumann'] },
    { text: 'Upward rotation and posterior tilt of the scapula and external rotation of the humerus keep the greater tuberosity clear of the acromion.', sourceIds: ['ludewig2009', 'neumann'] },
    { text: 'On these bones the tuberosity comes closest to the acromion at higher elevation than the usual 60–120 degrees; the gap is measured to the acromion only (the coracoacromial ligament is not modelled).', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
);

const forceCouple = custom(
  'scapular-force-couple', 'Scapular force couple (upward rotation)', 'Kinesiology · Shoulder complex',
  ['force couple', 'scapular force couple', 'upward rotation force couple', 'trapezius and serratus anterior', 'serratus anterior', 'scapular winging', 'winging of the scapula', 'scapular dyskinesis'],
  'kine-shoulder-complex', { focus: 'couple' }, BACK_CX,
  'From behind. The upper and lower trapezius and serratus anterior pull in different directions but turn the scapula the same way: upwards. The purple dot is the axis of upward rotation.',
  {
    tier: 'real', tierNote: `${CX_TIER} The muscle arrows show lines of pull, not measured forces; their percentage grows with elevation as a teaching value.`,
    controls: [ELEV, { ...RHYTHM, options: [{ value: 'normal', label: 'Normal' }, { value: 'serratus', label: 'Weak serratus anterior' }] }, SEE_SCAP],
    predict: [
      { question: 'Upper trapezius pulls up and lower trapezius pulls down. Why do they not cancel?', options: ['They act on opposite sides of the axis, so both turn the scapula upwards', 'They do cancel', 'The lower trapezius is inactive'], answer: 0,
        explain: 'A force couple: forces in different directions on either side of an axis turn a bone the same way.', setup: { elev: 30 }, reveal: { elev: 140 } },
      { question: 'Weak serratus anterior: what is seen as the arm rises?', options: ['Winging and less upward rotation', 'More upward rotation', 'Nothing'], answer: 0,
        explain: 'Serratus anterior holds the scapula on the thorax and pulls the inferior angle forwards and outwards.', setup: { elev: 90, rhythm: 'normal' }, reveal: { elev: 90, rhythm: 'serratus' } },
    ],
  },
  [
    { text: 'Upward rotation of the scapula is produced by a force couple: upper trapezius, lower trapezius and serratus anterior; the axis moves from near the root of the spine towards the acromioclavicular joint as the arm rises.', sourceIds: ['neumann', 'inman1944'] },
    { text: 'Weakness of serratus anterior reduces upward rotation and lets the medial border wing from the thorax.', sourceIds: ['neumann'] },
  ],
);

const maitland = custom(
  'maitland-grades', 'Maitland grades of mobilisation', 'Kinesiology · Joint mobilisation',
  ['maitland grades', 'maitland grade', 'grades of mobilisation', 'grades of mobilization', 'grade one mobilisation', 'grade four mobilisation', 'oscillatory mobilisation', 'movement diagram', 'joint mobilisation grades'],
  'kine-mobilise', { mode: 'maitland' }, { position: [0.2, -0.02, 0.36] as [number, number, number], target: [0.0, -0.03, 0] as [number, number, number] },
  'An inferior glide of the humeral head, oscillated at the chosen grade. Press Play to see the oscillation. The movement diagram shows resistance against the glide: R1 is where resistance is first felt, L the limit.',
  {
    tier: 'real', tierNote: 'Real shoulder bones and capsule fibres (Z-Anatomy); the capsule lengths are measured. The joint play (6 mm, 3 mm when stiff) and the grade bands are teaching values.',
    controls: [
      { id: 'grade', label: 'Grade', kind: 'choice', default: 'III', options: ['I', 'II', 'III', 'IV', 'V'].map((g) => ({ value: g, label: `Grade ${g}` })) },
      { id: 'stiff', label: 'Stiff joint', kind: 'toggle', default: false, help: 'Resistance starts earlier and the play is less.' },
      { id: 'ligs', label: 'Show the capsule and ligaments', kind: 'toggle', default: true },
      { id: 'through', label: 'See through the scapula', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Which grade is a large amplitude movement that does not reach resistance?', options: ['Grade I', 'Grade II', 'Grade IV'], answer: 1,
        explain: 'Grade II: large amplitude in the free range, short of resistance (used mainly for pain).', setup: { grade: 'I' }, reveal: { grade: 'II' } },
      { question: 'Which grades are used to stretch a stiff joint?', options: ['I and II', 'III and IV', 'Only V'], answer: 1,
        explain: 'Grades III and IV move into resistance; I and II stay out of it.', setup: { grade: 'II', stiff: true }, reveal: { grade: 'IV', stiff: true } },
    ],
  },
  [
    { text: 'Maitland grades: I small amplitude at the start of the range; II large amplitude within the range, not reaching resistance; III large amplitude into resistance up to the limit; IV small amplitude at the limit; V a small high-velocity thrust (manipulation).', sourceIds: ['hengeveld2014'] },
    { text: 'Grades I and II are mainly used for pain, III and IV for stiffness; the grade is placed in the range by where resistance is felt (R1) and the limit (L), as on a movement diagram.', sourceIds: ['hengeveld2014'] },
    { text: 'The amounts of glide are teaching values; the capsule fibres are measured on these bones.', sourceIds: ['z-anatomy'], status: 'illustrative' },
  ],
);

const glideShoulder = custom(
  'mobilisation-glide-shoulder', 'Which way to glide: the shoulder', 'Kinesiology · Joint mobilisation',
  ['glide direction', 'mobilisation direction', 'inferior glide', 'anterior glide of the humerus', 'posterior glide of the humerus', 'shoulder mobilisation', 'convex concave rule mobilisation', 'treatment plane'],
  'kine-mobilise', { mode: 'glide' }, { position: [0.2, -0.02, 0.36] as [number, number, number], target: [0.0, -0.03, 0] as [number, number, number] },
  'Choose the stiff movement: the head is glided parallel to the glenoid (the treatment plane) in the direction the convex-concave rule gives. The capsule fibres show which part is stretched.',
  {
    tier: 'real', tierNote: 'Real shoulder bones and capsule fibres (Z-Anatomy); the capsule lengths are measured. The amount of glide is a teaching value.',
    controls: [
      { id: 'move', label: 'Stiff movement', kind: 'choice', default: 'abduction', options: [{ value: 'abduction', label: 'Abduction' }, { value: 'external', label: 'External rotation' }, { value: 'internal', label: 'Internal rotation' }] },
      { id: 'amount', label: 'Glide', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'ligs', label: 'Show the capsule and ligaments', kind: 'toggle', default: true },
      { id: 'through', label: 'See through the scapula', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Abduction is stiff. Which way do you glide the humeral head?', options: ['Downwards (inferiorly)', 'Upwards', 'Forwards'], answer: 0,
        explain: 'In abduction the convex head rolls up and slides down; the inferior glide restores the slide and stretches the inferior capsule.', setup: { move: 'abduction', amount: 0 }, reveal: { move: 'abduction', amount: 100 } },
      { question: 'External rotation is stiff. Which glide does the convex-concave rule give?', options: ['Anterior', 'Posterior', 'Superior'], answer: 0,
        explain: 'The rule gives an anterior glide. A trial in adhesive capsulitis found a posterior glide gained more external rotation, so use the rule as a starting point and reassess.', setup: { move: 'external', amount: 0 }, reveal: { move: 'external', amount: 100 } },
    ],
  },
  [
    { text: 'For a convex bone moving on a concave one, the glide used to restore a movement is opposite to the direction the bone moves: inferior glide for abduction, anterior for external rotation and posterior for internal rotation at the shoulder.', sourceIds: ['neumann', 'hengeveld2014'] },
    { text: 'In adhesive capsulitis a posterior glide gained more external rotation than an anterior glide.', sourceIds: ['johnson2007'] },
    { text: 'The glide is applied parallel to the treatment plane (the glenoid surface).', sourceIds: ['hengeveld2014'] },
  ],
);

const ANKLE_TIER = 'Real bones (Z-Anatomy distal tibia and fibula, talus, calcaneus). The talar trochlea was fitted with a circle in side view (radius 19 mm); the joint turns about the axis through the tips of the malleoli. Roll and slide lengths are measured on these bones.';
const ANKLE_SIDE = { position: [-0.34, 0.02, 0.08] as [number, number, number], target: [0, -0.02, 0.02] as [number, number, number] };

const ankleArthro = custom(
  'ankle-arthrokinematics', 'Ankle roll and slide (real bones)', 'Kinesiology · Joint mechanics',
  ['ankle arthrokinematics', 'talocrural arthrokinematics', 'talus roll and slide', 'talocrural joint', 'ankle joint axis', 'dorsiflexion arthrokinematics', 'talar glide'],
  'kine-ankle', { mode: 'arthro' }, ANKLE_SIDE,
  'The convex talus in the concave mortise, seen from the outside. Orange dots: the points of the moving bone that touch. Choose which bone moves.',
  {
    tier: 'real', tierNote: ANKLE_TIER,
    controls: [
      { id: 'mover', label: 'Bone that moves', kind: 'choice', default: 'talus', options: [{ value: 'talus', label: 'Talus on a fixed tibia (foot free)' }, { value: 'tibia', label: 'Tibia on a fixed foot (foot on the ground)' }] },
      { id: 'angle', label: 'Dorsiflexion (+) / plantarflexion (−)', kind: 'slider', default: 0, min: -45, max: 25, step: 1, unit: '°' },
      { id: 'slide', label: 'Slide of the joint surface', kind: 'toggle', default: true, help: 'Switch off to see roll alone (e.g. a stiff ankle).' },
      { id: 'through', label: 'See through the tibia and fibula', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Foot free, dorsiflexion: which way does the talus slide?', options: ['Backwards (posteriorly)', 'Forwards', 'It does not slide'], answer: 0,
        explain: 'Convex on concave: the talus rolls forwards and slides backwards.', setup: { mover: 'talus', angle: 0, slide: true }, reveal: { mover: 'talus', angle: 20, slide: true } },
      { question: 'Foot on the ground (squatting): which way does the tibia slide on the talus as the ankle dorsiflexes?', options: ['Forwards (anteriorly)', 'Backwards'], answer: 0,
        explain: 'Concave on convex: the tibia rolls and slides forwards together.', setup: { mover: 'tibia', angle: 0, slide: true }, reveal: { mover: 'tibia', angle: 20, slide: true } },
    ],
  },
  [
    { text: 'The talus is convex and the mortise concave: with the foot free the talus rolls anteriorly and slides posteriorly in dorsiflexion; with the foot fixed the tibia rolls and slides anteriorly on the talus.', sourceIds: ['neumann'] },
    { text: 'The ankle axis runs roughly through the tips of the malleoli, tilted from the horizontal, so dorsiflexion is combined with slight abduction of the foot.', sourceIds: ['neumann', 'levangie'] },
  ],
);

ankleArthro.patterns = ['\\b(open|closed)[- ]chain\\b[^.]{0,25}\\b(ankle|talocrural|dorsiflex\\w*|plantarflex\\w*)\\b', '\\b(talus|talar)\\b[^.]{0,60}\\b(roll\\w*|slid\\w+|glid\\w+)\\b'];
ankleArthro.avoid = [MOB];
ankleArthro.play!.presets = [
  { when: '\\btibia\\b[^.]{0,30}\\b(roll|slid|glid)', values: { mover: 'tibia' } }, { when: '\\btal(us|ar)\\b[^.]{0,30}\\b(roll|slid|glid)', values: { mover: 'talus' } },
  { when: 'closed[- ]chain|weight[- ]bearing|squat|lunge', values: { mover: 'tibia' } }, { when: 'open[- ]chain|foot (is )?free', values: { mover: 'talus' } },
  { when: 'plantarflex', values: { angle: -30 } }, { when: 'dorsiflex', values: { angle: 15 } },
];

const ankleGlide = custom(
  'ankle-mobilisation', 'Ankle mobilisation: posterior glide of the talus', 'Kinesiology · Joint mobilisation',
  ['posterior talar glide', 'posterior glide of the talus', 'ankle mobilisation', 'ankle mobilization', 'dorsiflexion mobilisation', 'talocrural mobilisation', 'stiff ankle', 'anterior glide of the tibia'],
  'kine-ankle', { mode: 'glide', angle: 10 }, ANKLE_SIDE,
  'A stiff ankle lacks the backward slide of the talus in dorsiflexion. The talus is glided backwards on the tibia, or the tibia forwards on the talus with the foot on the ground.',
  {
    tier: 'real', tierNote: `${ANKLE_TIER} The amount of glide (up to 4 mm) is a teaching value.`,
    controls: [
      { id: 'mover', label: 'Bone moved by the therapist', kind: 'choice', default: 'talus', options: [{ value: 'talus', label: 'Talus glided backwards (foot free)' }, { value: 'tibia', label: 'Tibia glided forwards (foot on the ground)' }] },
      { id: 'glide', label: 'Glide', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'through', label: 'See through the tibia and fibula', kind: 'toggle', default: true },
    ],
    predict: [
      { question: 'Dorsiflexion is stiff after an ankle sprain. Which way do you glide the talus?', options: ['Backwards (posteriorly)', 'Forwards (anteriorly)', 'Upwards'], answer: 0,
        explain: 'The talus slides backwards in dorsiflexion, so a posterior glide restores it.', setup: { mover: 'talus', glide: 0 }, reveal: { mover: 'talus', glide: 100 } },
      { question: 'With the foot on the ground, what is the matching glide?', options: ['The tibia forwards on the talus', 'The tibia backwards', 'No glide is possible'], answer: 0,
        explain: 'The same relative movement: the tibia moves forwards over the fixed talus.', setup: { mover: 'tibia', glide: 0 }, reveal: { mover: 'tibia', glide: 100 } },
    ],
  },
  [
    { text: 'Posterior glide of the talus (or anterior glide of the tibia on the fixed talus) is used to restore dorsiflexion, following the convex-concave rule.', sourceIds: ['neumann', 'hengeveld2014'] },
    { text: 'The amount of glide shown is a teaching value.', sourceIds: ['hengeveld2014'], status: 'illustrative' },
  ],
);

const LUMBAR_TIER = 'Real bones and discs (Z-Anatomy L3 to the sacrum, discs and nuclei). Each vertebra turns about a centre near the back of the disc below it; the discs change shape between the vertebrae, and their front and back heights are measured. The share of movement at each level, the nucleus shift and the glide size are teaching values. Shown upright.';
const LUMBAR_SIDE = { position: [-0.42, 0.02, 0.06] as [number, number, number], target: [0, 0, -0.012] as [number, number, number] };
const DISCS = { id: 'discs', label: 'Show the discs', kind: 'toggle' as const, default: true };

const snag = custom(
  'mulligan-snag', 'Mulligan SNAG (lumbar)', 'Kinesiology · Joint mobilisation',
  ['snag', 'snags', 'mulligan', 'mulligan snag', 'sustained natural apophyseal glide', 'mobilisation with movement', 'mobilization with movement', 'mwm', 'lumbar snag'],
  'kine-lumbar', { mode: 'snag' }, LUMBAR_SIDE,
  'The therapist glides the upper vertebra of the painful level upwards along the facet planes and holds it while the person bends. Switch the glide off to see the painful movement.',
  {
    tier: 'real', tierNote: `${LUMBAR_TIER} The pain is a teaching example.`,
    controls: [
      { id: 'level', label: 'Treated level', kind: 'choice', default: 'L4-L5', options: [{ value: 'L3-L4', label: 'L3-L4' }, { value: 'L4-L5', label: 'L4-L5' }, { value: 'L5-S1', label: 'L5-S1' }] },
      { id: 'move', label: 'Flexion (−) / extension (+), L3 to S1', kind: 'slider', default: -25, min: -30, max: 15, step: 1, unit: '°' },
      { id: 'glide', label: 'SNAG glide held', kind: 'toggle', default: true },
      DISCS,
    ],
    predict: [
      { question: 'During a SNAG, when is the glide applied?', options: ['Held throughout the movement, and released only at the start position', 'Only at the end of range', 'After the movement'], answer: 0,
        explain: 'The glide is sustained while the person moves through the range and back.', setup: { glide: false, move: 0 }, reveal: { glide: true, move: -25 } },
      { question: 'The movement is still painful with the glide. What next?', options: ['Change the level, direction or force; stop if it stays painful', 'Push harder through the pain', 'Carry on regardless'], answer: 0,
        explain: 'A SNAG must make the movement pain-free; if it does not, adjust it or stop.', setup: { glide: false, move: -25 }, reveal: { glide: true, move: -25 } },
    ],
  },
  [
    { text: 'A SNAG (sustained natural apophyseal glide) is a mobilisation with movement: the therapist glides the upper vertebra along the plane of the facet joints and sustains it while the person actively moves; it must be pain-free and is usually repeated 6–10 times.', sourceIds: ['mulligan2010'] },
    { text: 'The glide size (1.5 mm) and the painful range are teaching values.', sourceIds: ['mulligan2010'], status: 'illustrative' },
  ],
);

const mckenzie = custom(
  'mckenzie-extension', 'McKenzie extension (press-up)', 'Kinesiology · Joint mobilisation',
  ['mckenzie', 'mckenzie extension', 'press up', 'press-up', 'extension in lying', 'prone on elbows', 'repeated extension', 'centralisation', 'centralization', 'nucleus pulposus migration'],
  'kine-lumbar', { mode: 'mckenzie' }, LUMBAR_SIDE,
  'From slumped sitting to the press-up. In extension the back of each disc closes and the front opens (measured); the nucleus moves forwards (teaching value).',
  {
    tier: 'real', tierNote: LUMBAR_TIER,
    controls: [
      { id: 'pos', label: 'Position', kind: 'choice', default: 'pressup', options: [
        { value: 'slumped', label: 'Sitting slumped' }, { value: 'standing', label: 'Standing' }, { value: 'prone', label: 'Lying face down' }, { value: 'elbows', label: 'On the elbows' }, { value: 'pressup', label: 'Press-up' }] },
      { id: 'blend', label: 'Move into the position', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
      DISCS,
    ],
    predict: [
      { question: 'In the press-up, which part of each disc closes?', options: ['The back', 'The front', 'Neither'], answer: 0,
        explain: 'Extension tilts each vertebra backwards: the back of the disc closes and the front opens.', setup: { pos: 'standing', blend: 100 }, reveal: { pos: 'pressup', blend: 100 } },
      { question: 'Which way does the nucleus tend to move in extension?', options: ['Forwards (anteriorly)', 'Backwards', 'It does not move'], answer: 0,
        explain: 'Imaging studies show a small forward shift in extension and a backward shift in flexion; the McKenzie approach uses repeated extension when it centralises symptoms.', setup: { pos: 'slumped', blend: 100 }, reveal: { pos: 'pressup', blend: 100 } },
    ],
  },
  [
    { text: 'In the McKenzie approach, repeated end-range movements (often extension in lying, progressing from lying prone and on the elbows to the press-up) are used when they centralise or abolish symptoms.', sourceIds: ['mckenzie2003'] },
    { text: 'The nucleus pulposus moves anteriorly in extension and posteriorly in flexion.', sourceIds: ['fennell1996'] },
    { text: 'The share of extension at each level and the nucleus shift (0.12 mm per degree) are teaching values; the disc heights are measured on these bones.', sourceIds: ['fennell1996'], status: 'illustrative' },
  ],
);

// Whole sentences that describe roll and slide at a joint open the real-bone view of that joint, and the words of the
// sentence choose the movement ("open-chain" starts with the tibia moving, "abduction" with abduction).
const ROLLWORD = '(roll\\w*|slid\\w+|glid\\w+|spin(s|ning)?|translat\\w+)';
const MOVEMENTS = [
  { when: 'rotat', values: { motion: 'rotation' } },
  { when: 'flexion|extension|elevat|forward', values: { motion: 'flexion' } },
  { when: 'abduct|adduct', values: { motion: 'abduction' } },
];
shoulderJoint.patterns = [`\\b(glenohumeral|humer\\w*|glenoid|shoulder joint)\\b[^.]{0,80}\\b${ROLLWORD}\\b`, `\\b${ROLLWORD}\\b[^.]{0,60}\\b(humer\\w*|glenoid|glenohumeral)`];
shoulderJoint.patterns.push('\\b(open|closed)[- ]chain\\b[^.]{0,25}\\b(shoulder|glenohumeral)\\b');
shoulderJoint.play!.presets = MOVEMENTS;
shoulderJoint.avoid = [MOB];
hipJoint.patterns = [`\\b(femoral head|hip joint|hip|acetabul\\w*)\\b[^.]{0,80}\\b${ROLLWORD}\\b`, `\\b${ROLLWORD}\\b[^.]{0,60}\\b(femoral head|acetabul\\w*)`];
hipJoint.play!.presets = MOVEMENTS;
hipJoint.patterns.push('\\b(open|closed)[- ]chain\\b[^.]{0,25}\\bhip\\b');
// no hip mobilisation view yet: treatment wording about the hip still opens the real hip (stage 55a2)
hipJoint.avoid = ['\\b(maitland|mulligan|snags?|mckenzie)\\b', ANKLE];
const KNEE_CLOSED = 'closed[- ]chain|weight[- ]bearing|squat|\\bfemur\\b[^.]{0,30}\\b(roll|slid|glid)|femoral condyles?[^.]{0,20}\\b(roll|slid|glid)';
const KNEE_OPEN = 'open[- ]chain|non[- ]weight|kick|foot (is )?free|\\btibia\\b[^.]{0,30}\\b(roll|slid|glid)';
// Which bone moves: words about a bone rolling come first; the chain words come last and win (a later preset wins),
// so "closed-chain ... the tibia rolls" still starts with the femur moving.
const KNEE_BONE_FEMUR = '\\bfemur\\b[^.]{0,30}\\b(roll|slid|glid)|femoral condyles?[^.]{0,20}\\b(roll|slid|glid)';
const KNEE_BONE_TIBIA = '\\btibia\\b[^.]{0,30}\\b(roll|slid|glid)';
const KNEE_CHAIN_CLOSED = 'closed[- ]chain|weight[- ]bearing|squat';
const KNEE_CHAIN_OPEN = 'open[- ]chain|non[- ]weight|kick|foot (is )?free';
const KNEE_PRESETS: { when: string; values: PlayValues }[] = [
  { when: KNEE_BONE_FEMUR, values: { mover: 'femur' } }, { when: KNEE_BONE_TIBIA, values: { mover: 'tibia' } },
  { when: KNEE_CHAIN_CLOSED, values: { mover: 'femur' } }, { when: KNEE_CHAIN_OPEN, values: { mover: 'tibia' } },
  { when: 'extension|extend', values: { angle: 70 } },
];
void KNEE_CLOSED;
void KNEE_OPEN;
kneeJoint.patterns = [`\\b(tibia|tibial|condyles?|tibiofemoral|knee)\\b[^.]{0,80}\\b${ROLLWORD}\\b`, `\\b(roll\\w*|slid\\w+|glid\\w+)\\b[^.]{0,60}\\b(tibia|tibial|condyles?|tibiofemoral)\\b`, `\\bfemur\\b[^.]{0,40}\\b(roll\\w*|slid\\w+|glid\\w+)`];
kneeJoint.patterns.push('\\b(open|closed)[- ]chain\\b[^.]{0,25}\\bknee\\b');
kneeJoint.play!.presets = KNEE_PRESETS;
// no knee mobilisation view yet: treatment wording about the knee still opens the real knee (stage 55a2)
kneeJoint.avoid = ['\\b(maitland|mulligan|snags?|mckenzie)\\b', ANKLE];
// The mobilisation concepts own the sentences about treating a stiff joint: "an inferior glide of the humeral head for a stiff
// shoulder", "the talus glides backwards to improve dorsiflexion". They also take the start movement from the sentence.
glideShoulder.patterns = [`^(?=.*${MOB}).*\\b(glid\\w+)\\b.*\\b(humer\\w*|glenohumeral|shoulder)\\b`, `^(?=.*${MOB}).*\\b(humer\\w*|glenohumeral|shoulder)\\b.*\\b(glid\\w+)\\b`];
glideShoulder.play!.presets = [
  { when: 'external|lateral rotation', values: { move: 'external' } },
  { when: 'internal|medial rotation', values: { move: 'internal' } },
  { when: 'abduct|elevat', values: { move: 'abduction' } },
];
// treatment wording opens the mobilisation; a description of roll and slide opens the ankle's own view (stage 55a)
ankleGlide.patterns = [`^(?=.*${ANKLE}).*\\b(mobili[sz]\\w*|(posterior|anterior|backward|forward) glide|glid(e|es|ing) the (talus|tibia))\\b`];
ankleArthro.patterns.push(`^(?=.*${ANKLE}).*\\broll\\w*\\b[^.]{0,40}\\b(slid\\w+|glid\\w+)\\b`);
ankleGlide.play!.presets = [{ when: 'tibia (glides?|slides?|moves?)|weight[- ]bearing|foot on the ground', values: { mover: 'tibia' } }];

// The two rules themselves, on real bones: the shoulder (a convex head moving on a concave socket) and the knee
// with the tibia moving (a concave surface moving on a convex one). The same models as above, opened by the rule.
const convexRule: Concept = {
  ...shoulderJoint, id: 'arthro-convex', title: 'Convex on concave rule (real shoulder)',
  triggers: ['convex concave rule', 'convex on concave', 'convex-concave rule', 'convex concave', 'convex surface moves on a fixed concave'],
  patterns: ['\\bconvex\\b[^.]{0,70}\\bconcave\\b'],
  claims: shoulderJoint.claims.map((c) => ({ ...c })),
};
const concaveRule: Concept = {
  ...kneeJoint, id: 'arthro-concave', title: 'Concave on convex rule (real knee)',
  triggers: ['concave convex rule', 'concave on convex', 'concave-convex rule', 'concave surface moves on a fixed convex'],
  patterns: ['\\bconcave\\b[^.]{0,70}\\bconvex\\b'],
  play: { ...kneeJoint.play!, presets: [{ when: '.', values: { mover: 'tibia' } }, ...KNEE_PRESETS] },
  claims: kneeJoint.claims.map((c) => ({ ...c })),
};

// ---------- stage 55a: joint types, types of motion, planes and axes, elbow and forearm, hand, spine ----------

const CMP_CAM = { position: [0, 0, 0.45] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
const ELBOW_CAM = { position: [0.06, -0.04, 0.5] as [number, number, number], target: [0, -0.1, 0] as [number, number, number] };
const HAND_CAM = { position: [0.02, -0.05, 0.36] as [number, number, number], target: [-0.01, -0.07, 0.02] as [number, number, number] };
const SPINE_SIDE = { position: [-0.85, 0.12, 0.2] as [number, number, number], target: [0, 0.07, 0.07] as [number, number, number] };
const SPINE_BACK = { position: [0.0, 0.16, -0.78] as [number, number, number], target: [0, 0.12, -0.02] as [number, number, number] };
const AMOUNT = { id: 'amount', label: 'Move', kind: 'slider' as const, default: 60, min: 0, max: 100, step: 1, unit: '%' };
const CMP_TIER = 'Real bones (Z-Anatomy) for every joint shown: the hip, elbow, wrist and hand, and the shoulder girdle, with the joint surfaces and axes fitted to them. The amounts of movement are typical ranges.';
const ELBOW_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius). Spheres were fitted to the capitulum (12.7 mm) and the trochlea (13.3 mm); flexion turns about the line through their centres, and the radius turns about the line from the radial head to the ulnar head. The carrying angle is measured on these bones.';
const HAND_TIER = 'Real bones (Z-Anatomy radius and ulna, 8 carpals, 5 metacarpals, 14 phalanges). Joint centres lie between the ends of neighbouring bones and each finger joint bends across its bone. The grip positions and the tenodesis coupling are teaching values; the gaps are measured.';
const SPINE_TIER = 'Real bones and discs (Z-Anatomy L1 to L5, sacrum, both hip bones and the tops of the femurs). The pelvis turns about the line through the femoral heads; each vertebra turns about a centre near the back of its disc, and the discs change shape between the vertebrae. The shares of movement and the coupling ratio are teaching values; the disc heights and the pelvic tilt are measured.';
const presetsFor = (map: [string, PlayValues][]) => map.map(([when, values]) => ({ when, values }));

const jointTypes: Concept = {
  ...custom(
    'joint-types', 'Joint types and degrees of freedom', 'Kinesiology · Joint mechanics',
    ['joint types', 'types of joints', 'classification of joints', 'synovial joint types', 'degrees of freedom', 'ball and socket joint', 'hinge joint', 'pivot joint', 'condyloid joint', 'ellipsoid joint', 'saddle joint', 'plane joint', 'gliding joint'],
    'kine-compare', { mode: 'types' }, CMP_CAM,
    'Six synovial joint types on real joints. Choose a type, then an axis where the joint has more than one; press Play to move it.',
    {
      tier: 'real', tierNote: CMP_TIER,
      controls: [
        { id: 'item', label: 'Joint type', kind: 'choice', default: 'ball', options: [
          { value: 'ball', label: 'Ball and socket (hip)' }, { value: 'hinge', label: 'Hinge (elbow)' }, { value: 'pivot', label: 'Pivot (forearm)' },
          { value: 'condyloid', label: 'Condyloid (wrist)' }, { value: 'saddle', label: 'Saddle (thumb)' }, { value: 'plane', label: 'Plane (AC joint)' }] },
        { id: 'axis', label: 'Axis', kind: 'choice', default: 'one', options: [{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }, { value: 'three', label: 'Third' }], help: 'Only joints with more than one degree of freedom use the second and third.' },
        { id: 'amount', label: 'Move', kind: 'slider', default: 60, min: -100, max: 100, step: 1, unit: '%' },
      ],
      predict: [
        { question: 'How many degrees of freedom does the hip have?', options: ['One', 'Two', 'Three'], answer: 2,
          explain: 'Flexion and extension, abduction and adduction, and internal and external rotation: three axes through the femoral head.', setup: { item: 'ball', axis: 'one', amount: 0 }, reveal: { item: 'ball', axis: 'three', amount: 80 } },
        { question: 'Which joint type is the thumb carpometacarpal joint?', options: ['Hinge', 'Saddle', 'Ball and socket'], answer: 1,
          explain: 'A saddle: each surface is convex one way and concave the other, giving two degrees of freedom.', setup: { item: 'hinge', amount: 0 }, reveal: { item: 'saddle', axis: 'two', amount: 80 } },
        { question: 'Which type allows pronation and supination?', options: ['Pivot', 'Condyloid', 'Plane'], answer: 0,
          explain: 'The radioulnar joints are pivots: the radius turns about one axis.', setup: { item: 'condyloid', amount: 0 }, reveal: { item: 'pivot', amount: 100 } },
      ],
    },
    [
      { text: 'Synovial joints are classed by their surfaces and movements: ball and socket (three degrees of freedom), condyloid and saddle (two), hinge and pivot (one), and plane joints, which glide.', sourceIds: ['neumann', 'levangie'] },
      { text: 'Each joint shown is a real joint with its fitted axes: the hip, the humeroulnar and radioulnar joints, the wrist, the thumb carpometacarpal joint and the acromioclavicular joint.', sourceIds: ['z-anatomy'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\b(ball[- ]and[- ]socket|hinge|pivot|condyloid|ellipsoid|saddle|sellar|plane|gliding) joints?\\b', '\\bdegrees? of freedom\\b'],
};
jointTypes.play!.presets = presetsFor([['hinge', { item: 'hinge' }], ['pivot', { item: 'pivot' }], ['condyloid|ellipsoid', { item: 'condyloid' }], ['saddle|sellar', { item: 'saddle' }], ['plane|gliding', { item: 'plane' }], ['ball', { item: 'ball' }]]);

const motionTypes: Concept = {
  ...custom(
    'motion-types', 'Types of motion: rotary, translatory and general', 'Kinesiology · Joint mechanics',
    ['types of motion', 'rotary motion', 'angular motion', 'translatory motion', 'linear motion', 'rectilinear', 'curvilinear', 'general plane motion', 'osteokinematics', 'instant centre of rotation', 'instantaneous axis of rotation'],
    'kine-compare', { mode: 'motion' }, CMP_CAM,
    'Three kinds of motion on real joints: rotary (elbow), translatory (a glide of the humeral head) and general plane motion (the knee, which turns while its contact moves).',
    {
      tier: 'real', tierNote: CMP_TIER,
      controls: [
        { id: 'item', label: 'Type of motion', kind: 'choice', default: 'rotary', options: [{ value: 'rotary', label: 'Rotary (elbow)' }, { value: 'translatory', label: 'Translatory (glide)' }, { value: 'general', label: 'General (knee)' }] },
        AMOUNT,
      ],
      predict: [
        { question: 'In a glide of the humeral head, how do all its points move?', options: ['The same distance in the same direction', 'In arcs about an axis', 'Each differently'], answer: 0,
          explain: 'That is translatory (linear) motion.', setup: { item: 'translatory', amount: 0 }, reveal: { item: 'translatory', amount: 100 } },
        { question: 'Why is knee flexion called general plane motion?', options: ['It turns while the contact (and the axis) moves backwards', 'It is a pure hinge', 'It only slides'], answer: 0,
          explain: 'The femoral condyles roll back as the tibia turns, so the instant centre of rotation moves: rotation and translation together.', setup: { item: 'general', amount: 0 }, reveal: { item: 'general', amount: 100 } },
      ],
    },
    [
      { text: 'Motion is rotary (angular) when points move in arcs about an axis, translatory (linear: rectilinear or curvilinear) when all points move the same way, and general plane motion when both happen together, as at the knee.', sourceIds: ['neumann', 'levangie'] },
    ],
  ),
  patterns: ['\\b(rotary|angular|translatory|linear|curvilinear|rectilinear|general plane) (motion|movement)\\b'],
};
motionTypes.play!.presets = presetsFor([['translator|linear|rectilinear|curvilinear', { item: 'translatory' }], ['general|instant', { item: 'general' }], ['rotary|angular', { item: 'rotary' }]]);

const planesAxes: Concept = {
  ...custom(
    'planes-axes', 'Planes and axes in exercises', 'Kinesiology · Joint mechanics',
    ['planes and axes', 'planes of movement', 'planes of motion', 'sagittal plane', 'frontal plane', 'coronal plane', 'transverse plane', 'horizontal plane', 'axis of movement', 'frontal axis', 'sagittal axis', 'vertical axis', 'longitudinal axis', 'cardinal planes'],
    'kine-compare', { mode: 'planes' }, CMP_CAM,
    'The hip in four exercises. The coloured square is the plane of the movement; the purple line is its axis, at right angles to the plane.',
    {
      tier: 'real', tierNote: CMP_TIER,
      controls: [
        { id: 'item', label: 'Exercise', kind: 'choice', default: 'squat', options: [{ value: 'squat', label: 'Squat' }, { value: 'bridge', label: 'Bridge' }, { value: 'abduction', label: 'Side-lying leg raise' }, { value: 'clam', label: 'Clam shell' }] },
        AMOUNT,
      ],
      predict: [
        { question: 'A side-lying leg raise moves the hip in which plane?', options: ['Sagittal', 'Frontal', 'Transverse'], answer: 1,
          explain: 'Abduction is in the frontal plane, about an anteroposterior (sagittal) axis.', setup: { item: 'squat', amount: 0 }, reveal: { item: 'abduction', amount: 100 } },
        { question: 'A squat bends the hips about which axis?', options: ['Mediolateral (frontal)', 'Anteroposterior', 'Vertical'], answer: 0,
          explain: 'Flexion is in the sagittal plane about a mediolateral axis through both hips.', setup: { item: 'clam', amount: 0 }, reveal: { item: 'squat', amount: 100 } },
      ],
    },
    [
      { text: 'Movements are described in three cardinal planes, each with its axis at right angles: sagittal plane with a mediolateral (frontal) axis, frontal plane with an anteroposterior (sagittal) axis, and transverse plane with a vertical (longitudinal) axis.', sourceIds: ['neumann', 'levangie'] },
    ],
  ),
  patterns: ['\\b(sagittal|frontal|coronal|transverse|horizontal) (plane|axis)\\b', '\\bplanes? and axes\\b'],
};
planesAxes.play!.presets = presetsFor([['abduct|side-?lying|frontal|coronal', { item: 'abduction' }], ['rotation|transverse|clam', { item: 'clam' }], ['bridge|extension', { item: 'bridge' }], ['squat|sagittal|flexion', { item: 'squat' }]]);

const elbowFlex: Concept = {
  ...custom(
    'elbow-flexion', 'The elbow: flexion and the carrying angle', 'Kinesiology · Elbow and hand',
    ['elbow flexion', 'carrying angle', 'humeroulnar joint', 'elbow joint axis', 'cubitus valgus', 'cubitus varus', 'elbow extension'],
    'kine-elbow', { mode: 'flexion' }, ELBOW_CAM,
    'The right elbow from the front, straight and fully supinated. The carrying angle is measured between the humerus and the forearm; bend the elbow and it goes.',
    {
      tier: 'real', tierNote: ELBOW_TIER,
      controls: [{ id: 'flex', label: 'Elbow flexion', kind: 'slider', default: 0, min: 0, max: 145, step: 1, unit: '°' }],
      predict: [
        { question: 'What happens to the carrying angle as the elbow bends to 90°?', options: ['It disappears: the forearm comes in line over the humerus', 'It doubles', 'Nothing'], answer: 0,
          explain: 'The carrying angle is seen with the elbow straight and supinated; in flexion the forearm lies over the humerus.', setup: { flex: 0 }, reveal: { flex: 100 } },
      ],
    },
    [
      { text: 'The humeroulnar joint is a hinge; its axis runs through the centres of the capitulum and trochlea and slopes slightly, which gives the carrying angle (normally about 10–15°) in extension.', sourceIds: ['neumann', 'last'] },
      { text: 'This skeleton measures about 3°, less than the usual figure.', sourceIds: ['z-anatomy'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\b(carrying angle|elbow (flexion|extension)|humeroulnar)\\b'],
};

const forearm: Concept = {
  ...custom(
    'forearm-rotation', 'Forearm pronation and supination', 'Kinesiology · Elbow and hand',
    ['pronation', 'supination', 'pronation and supination', 'forearm rotation', 'radioulnar joint', 'proximal radioulnar joint', 'distal radioulnar joint'],
    'kine-elbow', { mode: 'forearm', flex: 90 }, ELBOW_CAM,
    'The radius turns about the line from its head to the ulnar head (orange): its lower end crosses in front of the ulna in pronation.',
    {
      tier: 'real', tierNote: ELBOW_TIER,
      controls: [
        { id: 'pro', label: 'Pronation (from full supination)', kind: 'slider', default: 85, min: 0, max: 165, step: 1, unit: '°', help: '85° is the mid-position (thumb up).' },
        { id: 'flex', label: 'Elbow flexion', kind: 'slider', default: 90, min: 0, max: 140, step: 1, unit: '°' },
      ],
      predict: [
        { question: 'In pronation, which bone moves?', options: ['The radius turns round the ulna', 'The ulna turns round the radius', 'Both equally'], answer: 0,
          explain: 'The radius turns about an axis from the radial head to the ulnar head; the ulna stays nearly still.', setup: { pro: 0 }, reveal: { pro: 165 } },
      ],
    },
    [
      { text: 'Pronation and supination turn the radius about an axis from the centre of the radial head to the centre of the ulnar head, at the proximal and distal radioulnar joints (pivot joints); about 80° each way from the mid-position.', sourceIds: ['neumann'] },
    ],
  ),
  patterns: ['\\b(pronat|supinat)\\w*\\b', '\\bradio-?ulnar\\b'],
  avoid: ['\\bfoot\\b', '\\bsubtalar\\b', '\\bankle\\b'],
};

const grips: Concept = {
  ...custom(
    'hand-grips', 'Grips: power and precision', 'Kinesiology · Elbow and hand',
    ['grip', 'grips', 'power grip', 'precision grip', 'pinch', 'tip pinch', 'pad to pad', 'lateral pinch', 'key pinch', 'hook grip', 'cylindrical grip', 'spherical grip', 'prehension'],
    'kine-hand', { mode: 'grip' }, HAND_CAM,
    'The right hand from the palm side. Choose a grip; press Play to see the hand close into it. The gap between the thumb and index tips is measured.',
    {
      tier: 'real', tierNote: HAND_TIER,
      controls: [{ id: 'grip', label: 'Grip', kind: 'choice', default: 'power', options: [
        { value: 'power', label: 'Power (cylindrical)' }, { value: 'spherical', label: 'Spherical' }, { value: 'hook', label: 'Hook' },
        { value: 'tip', label: 'Tip-to-tip pinch' }, { value: 'pad', label: 'Pad-to-pad pinch' }, { value: 'lateral', label: 'Lateral (key) pinch' }, { value: 'open', label: 'Open hand' }] }],
      predict: [
        { question: 'Which grip does not need the thumb?', options: ['Hook grip', 'Tip pinch', 'Key pinch'], answer: 0,
          explain: 'The hook grip uses the flexed fingers only, as when carrying a bag.', setup: { grip: 'open' }, reveal: { grip: 'hook' } },
        { question: 'In a strong power grip, what does the wrist do?', options: ['Extends slightly', 'Flexes fully', 'Stays exactly neutral'], answer: 0,
          explain: 'Slight extension keeps the long finger flexors at a good length for force.', setup: { grip: 'open' }, reveal: { grip: 'power' } },
      ],
    },
    [
      { text: 'Grips are power grips (the object held against the palm by the fingers, with the thumb as a buttress) or precision grips (between the pads or tips of the thumb and fingers).', sourceIds: ['napier1956', 'neumann'] },
      { text: 'The joint angles of each grip are teaching values on the real hand bones.', sourceIds: ['z-anatomy'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\b(power|precision|hook|cylindrical|spherical|key|lateral|tip|pad)[- ](grip|pinch|grasp)\\b'],
};
grips.play!.presets = presetsFor([['hook', { grip: 'hook' }], ['spherical|ball', { grip: 'spherical' }], ['tip', { grip: 'tip' }], ['pad', { grip: 'pad' }], ['key|lateral', { grip: 'lateral' }], ['power|cylindrical', { grip: 'power' }]]);

const tenodesis: Concept = {
  ...custom(
    'tenodesis', 'Tenodesis', 'Kinesiology · Elbow and hand',
    ['tenodesis', 'tenodesis grip', 'tenodesis action', 'passive insufficiency of finger flexors', 'wrist driven grasp'],
    'kine-hand', { mode: 'tenodesis' }, { position: [-0.3, -0.04, 0.12] as [number, number, number], target: [-0.01, -0.07, 0.02] as [number, number, number] },
    'Move the wrist: extension tightens the long finger flexors and the fingers curl; flexion tightens the extensors and the fingers open, with no finger muscle working.',
    {
      tier: 'real', tierNote: HAND_TIER,
      controls: [{ id: 'wrist', label: 'Wrist flexion (+) / extension (−)', kind: 'slider', default: -40, min: -60, max: 60, step: 1, unit: '°' }],
      predict: [
        { question: 'With the finger muscles relaxed, the wrist is extended. What do the fingers do?', options: ['Curl into flexion', 'Straighten', 'Nothing'], answer: 0,
          explain: 'Wrist extension stretches the long finger flexors across the wrist, which pulls the fingers into flexion: tenodesis.', setup: { wrist: 40 }, reveal: { wrist: -55 } },
      ],
    },
    [
      { text: 'Muscles that cross several joints move the fingers passively when the wrist moves: extension stretches the long flexors and closes the fingers, flexion opens them (tenodesis action). People with C6 tetraplegia use it as a functional grasp.', sourceIds: ['neumann'] },
      { text: 'The finger angles for each wrist angle are teaching values.', sourceIds: ['z-anatomy'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\btenodes\\w+\\b'],
};

const coupling: Concept = {
  ...custom(
    'spinal-coupling', 'Spinal coupling (lumbar)', 'Kinesiology · Spine',
    ['spinal coupling', 'coupled motion', 'coupled movement', 'coupling of the spine', 'fryette', 'side bending and rotation', 'lateral flexion and rotation'],
    'kine-spine', { mode: 'coupling' }, SPINE_BACK,
    'The lumbar spine and pelvis from behind. Side bend and choose how rotation is coupled with it; the discs open on one side and close on the other.',
    {
      tier: 'real', tierNote: SPINE_TIER,
      controls: [
        { id: 'side', label: 'Side bending (+ right, − left)', kind: 'slider', default: 20, min: -25, max: 25, step: 1, unit: '°' },
        { id: 'couple', label: 'Coupled rotation', kind: 'choice', default: 'opposite', options: [{ value: 'none', label: 'None' }, { value: 'opposite', label: 'To the opposite side' }, { value: 'same', label: 'To the same side' }] },
      ],
      predict: [
        { question: 'Is lumbar side bending always coupled with rotation to the opposite side?', options: ['Yes, always', 'No: studies disagree on the direction', 'It never rotates'], answer: 1,
          explain: 'Reviews find the direction varies between studies, levels and people; only the cervical spine (C2 to C7) shows consistent same-side coupling.', setup: { couple: 'none', side: 0 }, reveal: { couple: 'opposite', side: 20 } },
        { question: 'Side bending to the right: which side of each disc closes?', options: ['The right', 'The left'], answer: 0,
          explain: 'The disc is squeezed on the side the spine bends towards.', setup: { side: 0 }, reveal: { side: 22 } },
      ],
    },
    [
      { text: 'Coupled motion is a movement about one axis that always comes with movement about another. In the lumbar spine the direction of rotation coupled with side bending is not consistent across studies.', sourceIds: ['legaspi2007'] },
      { text: 'In the cervical spine below C2, side bending and rotation couple to the same side.', sourceIds: ['neumann'] },
    ],
  ),
  patterns: ['\\bcoupl(ed|ing)\\b[^.]{0,60}\\b(rotation|side[- ]?bend|lateral flexion|spine|lumbar|cervical)\\b', '\\bfryette\\b'],
};
coupling.play!.presets = presetsFor([['same side|ipsilateral|cervical', { couple: 'same' }], ['opposite|contralateral', { couple: 'opposite' }]]);

const lumbopelvic: Concept = {
  ...custom(
    'lumbopelvic-rhythm', 'Lumbopelvic rhythm', 'Kinesiology · Spine',
    ['lumbopelvic rhythm', 'lumbo-pelvic rhythm', 'forward bending', 'trunk flexion', 'lumbar and hip motion in bending', 'pelvic tilt in bending', 'tight hamstrings bending'],
    'kine-spine', { mode: 'rhythm' }, SPINE_SIDE,
    'Forward bending from the side: the lumbar spine flexes and the pelvis turns forwards at the hips. Change the pattern to see tight hamstrings or a stiff back.',
    {
      tier: 'real', tierNote: SPINE_TIER,
      controls: [
        { id: 'bend', label: 'Forward bending', kind: 'slider', default: 60, min: 0, max: 110, step: 1, unit: '°' },
        { id: 'pattern', label: 'Pattern', kind: 'choice', default: 'normal', options: [{ value: 'normal', label: 'Normal' }, { value: 'hamstrings', label: 'Tight hamstrings' }, { value: 'stiff', label: 'Stiff lumbar spine' }] },
      ],
      predict: [
        { question: 'Tight hamstrings: where does more of the bending come from?', options: ['The lumbar spine', 'The hips (pelvis)', 'Neither'], answer: 0,
          explain: 'The hamstrings stop the pelvis tilting forwards, so the lumbar spine bends more (and the person may not reach as far).', setup: { pattern: 'normal', bend: 90 }, reveal: { pattern: 'hamstrings', bend: 90 } },
        { question: 'Early in forward bending, which moves more?', options: ['The lumbar spine', 'The pelvis'], answer: 0,
          explain: 'The lumbar spine leads early; the pelvis contributes more later in the range.', setup: { bend: 0 }, reveal: { bend: 30 } },
      ],
    },
    [
      { text: 'Forward bending combines lumbar flexion with forward tilt of the pelvis at the hips; the lumbar spine contributes more early in the range and the hips more later, with the reverse on returning.', sourceIds: ['esola1996', 'neumann'] },
      { text: 'Tight hamstrings limit pelvic tilt and increase the lumbar share; the shares here are teaching values.', sourceIds: ['neumann'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\blumbo-?pelvic\\b', '\\bforward bend\\w*\\b'],
  avoid: ['\\blift\\w*\\b'],
};
lumbopelvic.play!.presets = presetsFor([['hamstring', { pattern: 'hamstrings' }], ['stiff', { pattern: 'stiff' }]]);


// ---------- stage 55a2: shoulder management (roll and slide restored), on the real shoulder ----------
const shoulderManage: Concept = {
  ...custom(
    'shoulder-management', 'Shoulder management: restoring roll and slide', 'Kinesiology · Joint mobilisation',
    ['sleeper stretch', 'cross-body stretch', 'cross body stretch', 'posterior capsule stretch', 'posterior capsule tightness', 'tight posterior capsule', 'rotator cuff strengthening', 'subacromial pain management', 'impingement management'],
    'kine-mobilise', { mode: 'manage' }, { position: [0.24, 0.02, 0.36] as [number, number, number], target: [0.0, -0.03, 0] as [number, number, number] },
    'The real shoulder with its capsule. Step through the problem and each treatment: the space under the acromion and the posterior and inferior capsule are measured as it moves.',
    {
      tier: 'real', tierNote: 'Real shoulder bones and capsule fibres (Z-Anatomy); the space under the acromion and the capsule length changes are measured. The stretch positions and the glide size are teaching values.',
      controls: [
        { id: 'step', label: 'Step', kind: 'choice', default: 'problem', options: [
          { value: 'ir90', label: 'Internal rotation at 90°' }, { value: 'problem', label: 'Problem: slide lost' }, { value: 'cuff', label: 'Strengthen the cuff' }, { value: 'sleeper', label: 'Sleeper stretch' },
          { value: 'crossbody', label: 'Cross-body stretch' }, { value: 'glide', label: 'Posterior glide' }] },
        { id: 'amount', label: 'Move', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
        { id: 'tight', label: 'Tight posterior capsule', kind: 'toggle', default: true, help: 'For internal rotation at 90°: stops the turn at about half the normal range.' },
        { id: 'ligs', label: 'Show the capsule and ligaments', kind: 'toggle', default: true },
        { id: 'through', label: 'See through the scapula', kind: 'toggle', default: true },
      ],
      predict: [
        { question: 'Internal rotation at 90° of abduction: which part of the capsule lengthens?', options: ['The posterior capsule', 'The anterior capsule'], answer: 0,
          explain: 'Turning the abducted arm inwards lengthens the back of the capsule; a tight posterior capsule limits it with a firm end-feel.', setup: { step: 'ir90', tight: false, amount: 0 }, reveal: { step: 'ir90', tight: false, amount: 100 } },
        { question: 'With the inferior slide lost, what happens to the space under the acromion as the arm abducts?', options: ['It closes: the head rides up', 'It opens', 'No change'], answer: 0,
          explain: 'Roll without slide carries the head upwards into the acromion, squeezing the cuff and bursa.', setup: { step: 'problem', amount: 0 }, reveal: { step: 'problem', amount: 100 } },
        { question: 'Which part of the capsule do the sleeper and cross-body stretches lengthen?', options: ['The posterior capsule', 'The anterior capsule', 'The inferior capsule only'], answer: 0,
          explain: 'Internal rotation and horizontal adduction at 90° of flexion lengthen the back of the capsule: watch its fibres in the numbers.', setup: { step: 'sleeper', amount: 0 }, reveal: { step: 'sleeper', amount: 100 } },
        { question: 'How does a strong rotator cuff protect the space under the acromion?', options: ['It holds the head down and in, giving the slide', 'It lifts the acromion', 'It stops the arm abducting'], answer: 0,
          explain: 'The cuff compresses and depresses the humeral head, so it slides down as it rolls up.', setup: { step: 'problem', amount: 100 }, reveal: { step: 'cuff', amount: 100 } },
      ],
    },
    [
      { text: 'In subacromial pain the humeral head can translate upwards when the inferior slide is lost (weak or painful cuff, tight posterior and inferior capsule), narrowing the subacromial space.', sourceIds: ['neumann'] },
      { text: 'Management combines load management, rotator cuff and scapular strengthening, posterior capsule stretching (sleeper and cross-body stretches) and thoracic mobility.', sourceIds: ['neumann', 'hengeveld2014'] },
      { text: 'A posterior glide stretches the posterior capsule; the convex-concave rule guides the glide direction.', sourceIds: ['hengeveld2014', 'johnson2007'] },
    ],
  ),
  patterns: [
    '\\b(sleeper|cross[- ]body)\\b[^.]{0,30}\\bstretch\\w*',
    '\\bposterior (shoulder |glenohumeral )?capsule\\b',
    '\\broll[- ]and[- ]slide\\b[^.]{0,160}\\b(cuff|capsule|scapula\\w*|shoulder|subacromial|acromion)\\b',
    '\\b(manag\\w+|treat\\w+|rehabilit\\w+|restor\\w+)\\b[^.]{0,60}\\broll[- ]and[- ]slide\\b[^.]{0,160}\\b(cuff|capsule|scapula\\w*|shoulder)\\b',
    '\\b(strengthen\\w*|train\\w*)\\b[^.]{0,30}\\b(rotator )?cuff\\b',
    '\\binternal rotation\\b[^.]{0,40}\\b(at |with the arm at |in )?(90|ninety)\\b[^.]{0,120}',
    '\\b(gird|glenohumeral internal rotation deficit)\\b',
  ],
  avoid: ['\\b(knee|tibia\\w*|femur|femoral|hip|ankle|talus|lumbar)\\b'],
};
// a named glide of the shoulder ("inferior glide of the humerus") is treatment: the glide view, even without a mobilisation word
glideShoulder.patterns = [...(glideShoulder.patterns ?? []), '\\b(inferior|posterior|anterior|caudal|backward|forward) glide\\b[^.]{0,40}\\b(humer\\w*|shoulder|glenohumeral|head)\\b'];
// Maitland grades named anywhere open the grades (shown on the shoulder)
maitland.patterns = [...(maitland.patterns ?? []), '\\bmaitland\\b[^.]{0,40}', '\\bgrades? (i{1,3}|iv|v|[1-5])\\b[^.]{0,40}\\b(mobili[sz]\\w*|glide|oscillat\\w*)'];
maitland.play!.presets = [...(maitland.play!.presets ?? []), { when: '\\bgrade (i|1)\\b', values: { grade: 'I' } }, { when: '\\bgrade (ii|2)\\b', values: { grade: 'II' } }, { when: '\\bgrade (iii|3)\\b', values: { grade: 'III' } }, { when: '\\bgrade (iv|4)\\b', values: { grade: 'IV' } }, { when: '\\bgrade (v|5)\\b', values: { grade: 'V' } }, { when: 'stiff', values: { stiff: true } }];
// the scapula's movement and the painful arc, described in case notes (stage 55a2)
forceCouple.patterns = [...(forceCouple.patterns ?? []), '\\b(shoulder[- ]blade|scapula\\w*)\\b[^.]{0,80}\\b(rotat\\w*|wing\\w*|sits? (lower|low|higher)|tilt\\w*|dyskines\\w*)\\b[^.]{0,80}'];
forceCouple.play!.presets = [...(forceCouple.play!.presets ?? []), { when: '\\b(hardly|less|poor\\w*|little|wing\\w*|lower|weak\\w*|dyskines\\w*)\\b', values: { rhythm: 'serratus' } }, { when: 'rises|raise|elevat', values: { elev: 120 } }];
impingement.patterns = [...(impingement.patterns ?? []), '\\bpainful arc\\b[^.]{0,80}', '\\bshoulder\\b[^.]{0,60}\\bpain\\w*\\b[^.]{0,80}\\b(lift\\w*|rais\\w*|above|overhead)\\b[^.]{0,40}'];
impingement.play!.presets = [...(impingement.play!.presets ?? []), { when: 'painful arc|pain', values: { inflamed: true, elev: 100 } }];
shoulderManage.play!.presets = [
  { when: 'cuff|strength', values: { step: 'cuff' } }, { when: 'glide|mobilis|mobiliz', values: { step: 'glide' } },
  { when: 'cross[- ]body', values: { step: 'crossbody' } }, { when: 'sleeper', values: { step: 'sleeper' } },
  { when: '\\binternal rotation\\b[^.]{0,40}\\b(90|ninety)\\b|\\bgird\\b|internal rotation deficit', values: { step: 'ir90', tight: true } },
  // a sentence naming the whole plan (the cuff and the capsule) starts at the problem
  { when: '^(?=.*\\b(cuff|strength\\w*)\\b)(?=.*\\b(sleeper|cross[- ]body|capsule)\\b)', values: { step: 'problem' } },
];

// ---------- stage 55b: hip angles, Q-angle, ankle and foot, wobble board, jaw ----------

const LIMB_TIER = 'Real bones (Z-Anatomy hip bone, femur with its head and neck as a separate piece, patella, tibia, fibula). The neck angles, the lever arm, the knee position and the Q-angle are measured on these bones; the size of the quadriceps pull and the patellar shift are teaching values.';
const FOOT_TIER = 'Real bones (Z-Anatomy lower tibia and fibula and every bone of the foot). The subtalar axis, heights and ligament lengths are measured on these bones; the share of midfoot movement and the windlass lever are teaching values.';
const FOOT_MED = { position: [0.42, 0.0, 0.06] as [number, number, number], target: [0, -0.03, 0.04] as [number, number, number] };
const FOOT_LAT = { position: [-0.38, 0.02, 0.02] as [number, number, number], target: [0, -0.02, 0.01] as [number, number, number] };

const hipAngles: Concept = {
  ...custom(
    'hip-angles', 'Hip angles: inclination and anteversion', 'Kinesiology · Joint mechanics',
    ['angle of inclination', 'neck shaft angle', 'neck-shaft angle', 'coxa vara', 'coxa valga', 'femoral anteversion', 'anteversion', 'retroversion', 'angle of torsion', 'femoral torsion', 'craig test', "craig's test"],
    'kine-limb', { mode: 'hip' }, { position: [0.05, -0.1, 0.62] as [number, number, number], target: [0, -0.12, 0] as [number, number, number] },
    'The right femur from the front with its head in the acetabulum. Change the neck angles: the head stays in the socket, so the shaft and the knee move. The purple line is the abductor lever arm.',
    {
      tier: 'real', tierNote: LIMB_TIER,
      controls: [
        { id: 'incl', label: 'Neck-shaft angle (inclination)', kind: 'slider', default: 115, min: 100, max: 150, step: 1, unit: '°' },
        { id: 'ante', label: 'Anteversion (− retroversion)', kind: 'slider', default: 0, min: -15, max: 45, step: 1, unit: '°' },
      ],
      predict: [
        { question: 'In coxa vara (a smaller neck-shaft angle), what happens to the abductor lever arm?', options: ['It gets longer', 'It gets shorter', 'No change'], answer: 0,
          explain: 'The greater trochanter sits further from the head centre: the abductors need less force, but the neck bends more and the leg is shorter.', setup: { incl: 135 }, reveal: { incl: 105 } },
        { question: 'With excessive anteversion and the head centred in the socket, where does the knee point?', options: ['Inwards (in-toeing)', 'Outwards', 'Straight ahead'], answer: 0,
          explain: 'The neck points forwards, so to keep the head centred the shaft turns inwards and the knee and foot point in.', setup: { ante: 0 }, reveal: { ante: 35 } },
      ],
    },
    [
      { text: 'The neck-shaft angle is about 125° in adults (coxa vara below, coxa valga above); the femoral neck is normally anteverted about 10–15°.', sourceIds: ['neumann', 'magee2014'] },
      { text: 'This femur measures about 115° and about 0° of anteversion on the fitted axes, both less than the usual figures.', sourceIds: ['z-anatomy'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\bcoxa (vara|valga)\\b', '\\b(femoral )?(ante|retro)version\\b', '\\bneck[- ]shaft angle\\b', '\\bangle of (inclination|torsion)\\b'],
};
hipAngles.play!.presets = [{ when: 'coxa vara', values: { incl: 105 } }, { when: 'coxa valga', values: { incl: 140 } }, { when: 'excess\\w* anteversion|increased anteversion|in-?toeing', values: { ante: 35 } }, { when: 'retroversion', values: { ante: -10 } }];

const qAngle: Concept = {
  ...custom(
    'q-angle', 'Q-angle and patellar tracking', 'Kinesiology · Joint mechanics',
    ['q angle', 'q-angle', 'quadriceps angle', 'patellar tracking', 'patellar maltracking', 'lateral patellar tracking', 'patellofemoral pain', 'vmo', 'vastus medialis oblique', 'patellar dislocation'],
    'kine-limb', { mode: 'q' }, { position: [0.1, -0.35, 1.45] as [number, number, number], target: [0, -0.38, 0] as [number, number, number] },
    'The right lower limb from the front. The red lines run from the ASIS to the centre of the patella and on to the tibial tuberosity; the angle between them is the Q-angle.',
    {
      tier: 'real', tierNote: LIMB_TIER,
      controls: [
        { id: 'valgus', label: 'Genu valgum', kind: 'slider', default: 0, min: 0, max: 20, step: 1, unit: '°' },
        { id: 'femIR', label: 'Femoral internal rotation', kind: 'slider', default: 0, min: 0, max: 30, step: 1, unit: '°' },
        { id: 'tibER', label: 'Tibial external rotation', kind: 'slider', default: 0, min: 0, max: 30, step: 1, unit: '°' },
        { id: 'vmo', label: 'Weak vastus medialis oblique', kind: 'toggle', default: false },
      ],
      predict: [
        { question: 'Genu valgum increases. What happens to the Q-angle and the pull on the patella?', options: ['Both increase: more lateral pull', 'Both decrease', 'No change'], answer: 0,
          explain: 'The tuberosity moves laterally relative to the line from the ASIS, so the angle and the lateral pull grow.', setup: { valgus: 0 }, reveal: { valgus: 15 } },
        { question: 'Which muscle resists lateral drift of the patella?', options: ['Vastus medialis oblique', 'Vastus lateralis', 'Rectus femoris'], answer: 0,
          explain: 'Its fibres pull medially on the patella; weakness lets it drift laterally.', setup: { vmo: false, valgus: 10 }, reveal: { vmo: true, valgus: 10 } },
      ],
    },
    [
      { text: 'The Q-angle is formed by lines from the ASIS to the centre of the patella and from there to the tibial tuberosity; normal values are about 10–14° in men and 15–17° in women.', sourceIds: ['horton1989', 'magee2014'] },
      { text: 'A larger Q-angle increases the lateral pull on the patella; genu valgum, femoral internal rotation and tibial external rotation increase it.', sourceIds: ['neumann'] },
      { text: 'The quadriceps pull (1000 N) and the patellar shift are teaching values.', sourceIds: ['neumann'], status: 'illustrative' },
    ],
  ),
  patterns: ['\\bq[- ]angle\\b', '\\bpatell\\w+ (mal)?tracking\\b', '\\bquadriceps angle\\b'],
};
qAngle.play!.presets = [{ when: 'valgum|knock', values: { valgus: 12 } }, { when: 'internal rotation|anteversion', values: { femIR: 20 } }, { when: 'vmo|vastus medialis', values: { vmo: true } }];

const footConcept = (id: string, title: string, trig: string[], mode: string, cam: typeof FOOT_MED, caption: string, controls: PlayControl[], predict: PredictSpec[], claims: { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' }[], patterns: string[]) => ({
  ...custom(id, title, 'Kinesiology · Ankle and foot', trig, 'kine-foot', { mode }, cam, caption, { tier: 'real', tierNote: FOOT_TIER, controls, predict }, claims),
  patterns,
});

const subtalar = footConcept('subtalar-joint', 'The subtalar joint: inversion and eversion', ['subtalar joint', 'subtalar axis', 'talocalcaneal joint', 'inversion and eversion', 'supination and pronation of the foot', 'triplanar motion', 'rearfoot'],
  'subtalar', { position: [0.06, 0.02, -0.45] as [number, number, number], target: [0, -0.02, 0.02] as [number, number, number] },
  'The right foot from behind. The calcaneus and the rest of the foot turn on the talus about the oblique subtalar axis; the numbers split the turn into the three planes.',
  [{ id: 'inv', label: 'Inversion (+) / eversion (−)', kind: 'slider', default: 15, min: -20, max: 30, step: 1, unit: '°' }],
  [{ question: 'Subtalar inversion (supination) combines inversion with which other movements?', options: ['Adduction and plantarflexion', 'Abduction and dorsiflexion', 'None'], answer: 0,
    explain: 'The oblique axis makes it triplanar: inversion, adduction and plantarflexion together (eversion: eversion, abduction, dorsiflexion).', setup: { inv: 0 }, reveal: { inv: 25 } }],
  [{ text: 'The subtalar axis runs from posterolateral-plantar to anteromedial-dorsal, about 42° from the horizontal and 16° from the foot’s long axis, so its movement is triplanar.', sourceIds: ['manter1941', 'neumann'] },
   { text: 'On these bones the axis measures about 45° and 27°.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\bsubtalar\\b', '\\b(inversion|eversion)\\b[^.]{0,40}\\b(calcane\\w*|rearfoot|heel)\\b']);
subtalar.play!.presets = [{ when: 'evert|eversion|pronat', values: { inv: -15 } }];

const footArch = footConcept('foot-arch', 'Arches of the foot and the navicular drop', ['medial longitudinal arch', 'arches of the foot', 'arch of the foot', 'flat foot', 'flatfoot', 'pes planus', 'pes cavus', 'navicular drop', 'fallen arch', 'overpronation'],
  'arch', FOOT_MED,
  'The right foot from the inside. Flatten the foot: the arch height is the navicular above the line from the heel to the first metatarsal head.',
  [{ id: 'flat', label: 'Flattening (pronation)', kind: 'slider', default: 60, min: 0, max: 100, step: 1, unit: '%' }],
  [{ question: 'A navicular drop of more than about how much is taken as excessive?', options: ['2 mm', '10 mm', '40 mm'], answer: 1,
    explain: 'In the navicular drop test (sitting to standing) more than about 10 mm suggests excessive pronation.', setup: { flat: 0 }, reveal: { flat: 100 } }],
  [{ text: 'The medial longitudinal arch is supported by the bones, the spring and plantar ligaments, the plantar aponeurosis and muscles such as tibialis posterior; a navicular drop of more than about 10 mm suggests excessive pronation.', sourceIds: ['neumann', 'brody1982'] },
   { text: 'The amounts of eversion and midfoot drop are teaching values; the arch height is measured.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\b(medial )?longitudinal arch\\b', '\\bpes (planus|cavus)\\b', '\\bnavicular drop\\b', '\\bflat ?feet\\b|\\bflat ?foot\\b']);

const windlass = footConcept('windlass', 'Windlass mechanism', ['windlass', 'windlass mechanism', 'windlass test', 'plantar aponeurosis', 'plantar fascia', 'plantar fasciitis', 'big toe extension raises the arch'],
  'windlass', FOOT_MED,
  'Extend the big toe: the plantar aponeurosis (red) winds round the first metatarsal head, the span of the arch shortens and the arch rises.',
  [{ id: 'toe', label: 'Big toe dorsiflexion', kind: 'slider', default: 45, min: 0, max: 60, step: 1, unit: '°' }],
  [{ question: 'Extending the big toe makes the arch…', options: ['Rise', 'Fall', 'Stay the same'], answer: 0,
    explain: 'The aponeurosis winds round the metatarsal head like a cable round a windlass drum, pulling the heel and forefoot together.', setup: { toe: 0 }, reveal: { toe: 60 } }],
  [{ text: 'Dorsiflexing the toes tightens the plantar aponeurosis round the metatarsal heads and raises the arch (the windlass mechanism), making the foot a rigid lever for push-off.', sourceIds: ['hicks1954', 'neumann'] },
   { text: 'The arch rise is computed from the wound length (head radius × angle) as a teaching approximation.', sourceIds: ['hicks1954'], status: 'illustrative' }],
  ['\\bwindlass\\b', '\\bplantar (aponeurosis|fascia)\\b']);

const sprain = footConcept('ankle-sprain', 'Lateral ankle sprain', ['ankle sprain', 'lateral ankle sprain', 'inversion sprain', 'inversion injury', 'anterior talofibular ligament', 'atfl', 'calcaneofibular ligament', 'talar tilt', 'anterior drawer of the ankle'],
  'sprain', FOOT_LAT,
  'The right ankle from the outside. Plantarflex and invert the foot: the lateral ligaments (measured) lengthen, the anterior talofibular ligament most.',
  [{ id: 'pf', label: 'Plantarflexion', kind: 'slider', default: 30, min: 0, max: 40, step: 1, unit: '°' },
   { id: 'sinv', label: 'Inversion', kind: 'slider', default: 20, min: 0, max: 30, step: 1, unit: '°' },
   { id: 'torn', label: 'Torn ATFL', kind: 'toggle', default: false }],
  [{ question: 'In which position is the anterior talofibular ligament most at risk?', options: ['Plantarflexion with inversion', 'Dorsiflexion with eversion', 'Neutral'], answer: 0,
    explain: 'It lengthens most in plantarflexion and inversion, the position of the usual sprain.', setup: { pf: 0, sinv: 0 }, reveal: { pf: 35, sinv: 25 } }],
  [{ text: 'The anterior talofibular ligament is the most often injured ankle ligament, taut in plantarflexion and inversion; the calcaneofibular ligament is next.', sourceIds: ['neumann', 'magee2014'] },
   { text: 'Ligament lengths are measured on the Z-Anatomy ligament models.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\b(ankle )?(inversion )?sprain\\w*\\b[^.]{0,40}\\b(ankle|lateral|inversion|ligament)\\b', '\\b(anterior talofibular|calcaneofibular|posterior talofibular)\\b']);
sprain.play!.presets = [{ when: 'torn|rupture|grade (iii|3)', values: { torn: true } }];

const wobble = footConcept('wobble-board', 'Wobble board training', ['wobble board', 'balance board', 'rocker board', 'proprioceptive training', 'proprioception training', 'balance training after ankle sprain'],
  'wobble', { position: [-0.35, 0.16, 0.38] as [number, number, number], target: [0, -0.03, 0.03] as [number, number, number] },
  'The right foot on a tilting board. Side-to-side tilts are taken at the subtalar joint, toes-up and toes-down tilts at the ankle.',
  [{ id: 'plane', label: 'Board', kind: 'choice', default: 'frontal', options: [{ value: 'frontal', label: 'Side to side' }, { value: 'sagittal', label: 'Forwards and back' }] },
   { id: 'tilt', label: 'Tilt', kind: 'slider', default: 10, min: -15, max: 15, step: 1, unit: '°' }],
  [{ question: 'A side-to-side wobble board mainly trains control at which joint?', options: ['The subtalar joint', 'The knee', 'The hip'], answer: 0,
    explain: 'Side tilts are inversion and eversion, at the subtalar joint, controlled by the fibularis muscles and tibialis posterior.', setup: { plane: 'sagittal', tilt: 0 }, reveal: { plane: 'frontal', tilt: 12 } }],
  [{ text: 'Wobble board (balance) training after an ankle sprain trains control of inversion and eversion and reduces the risk of a recurrent sprain.', sourceIds: ['neumann', 'magee2014'] }],
  ['\\b(wobble|balance|rocker) board\\b']);
wobble.play!.presets = [{ when: 'forwards|backwards|sagittal|dorsiflex|plantarflex', values: { plane: 'sagittal' } }];

const jaw: Concept = {
  ...custom(
    'jaw-opening', 'Jaw opening (temporomandibular joint)', 'Kinesiology · Joint mechanics',
    ['jaw opening', 'mouth opening', 'temporomandibular joint', 'tmj', 'mandibular depression', 'condylar translation', 'articular disc displacement', 'jaw deviation', 'trismus'],
    'kine-jaw', {}, { position: [-0.3, -0.01, 0.12] as [number, number, number], target: [0, -0.03, 0.04] as [number, number, number] },
    'The skull and mandible from the right. Open the mouth: first the mandible turns, then the condyles and discs glide forwards onto the eminences. Try a displaced disc on one side.',
    {
      tier: 'real', tierNote: 'Real bones (Z-Anatomy mandible, temporal bones, maxillae, incisors and TMJ discs); the condyles were fitted with spheres and the opening is measured between the incisor tips. The eminence slope (38°) and the glide (16 mm) are teaching values.',
      controls: [
        { id: 'open', label: 'Opening', kind: 'slider', default: 100, min: 0, max: 100, step: 1, unit: '%' },
        { id: 'side', label: 'Disc displaced without reduction', kind: 'choice', default: 'normal', options: [{ value: 'normal', label: 'None' }, { value: 'right', label: 'Right' }, { value: 'left', label: 'Left' }] },
      ],
      predict: [
        { question: 'In the first part of opening, what do the condyles mostly do?', options: ['Turn (rotate) in place', 'Glide forwards', 'Move backwards'], answer: 0,
          explain: 'Early opening is rotation in the lower joint; the forward glide onto the eminence follows.', setup: { open: 0 }, reveal: { open: 40 } },
        { question: 'The right disc is displaced and does not reduce. Where does the chin go on opening?', options: ['To the right', 'To the left', 'Straight down'], answer: 0,
          explain: 'The right condyle cannot glide, the left one does, so the jaw swings towards the affected (right) side and opening is limited.', setup: { side: 'normal', open: 0 }, reveal: { side: 'right', open: 100 } },
      ],
    },
    [
      { text: 'Mouth opening combines rotation of the condyles (lower joint) with forward translation of the condyles and discs onto the articular eminences (upper joint); normal maximal opening is about 40–50 mm.', sourceIds: ['okeson2019', 'neumann'] },
      { text: 'A disc displaced without reduction blocks translation on that side: opening is limited and the mandible deviates towards the affected side.', sourceIds: ['okeson2019'] },
    ],
  ),
  patterns: ['\\b(jaw|mouth) open\\w*\\b', '\\btemporomandibular\\b', '\\btmj\\b', '\\bmandib\\w+\\b[^.]{0,60}\\b(depress\\w*|open\\w*|deviat\\w*|translat\\w*)\\b'],
};
jaw.play!.presets = [{ when: 'deviat\\w* (to the )?right|right disc', values: { side: 'right' } }, { when: 'deviat\\w* (to the )?left|left disc', values: { side: 'left' } }];

export const kinesiologyPack: ConceptPack = {
  formatVersion: 1,
  id: 'kinesiology',
  title: 'Clinical kinesiology',
  version: '0.5.0',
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
    { id: 'inman1944', citation: 'Inman, V. T., Saunders, J. B. dec. M., & Abbott, L. C. (1944). Observations on the function of the shoulder joint. Journal of Bone and Joint Surgery, 26(1), 1-30.' },
    { id: 'ludewig2009', citation: 'Ludewig, P. M., Phadke, V., Braman, J. P., Hassett, D. R., Cieminski, C. J., & LaPrade, R. F. (2009). Motion of the shoulder complex during multiplanar humeral elevation. Journal of Bone and Joint Surgery (American), 91(2), 378-389.' },
    { id: 'kessel1977', citation: 'Kessel, L., & Watson, M. (1977). The painful arc syndrome: Clinical classification as a guide to management. Journal of Bone and Joint Surgery (British), 59(2), 166-172.' },
    { id: 'hengeveld2014', citation: "Hengeveld, E., & Banks, K. (Eds.). (2014). Maitland's peripheral manipulation (5th ed.). Churchill Livingstone." },
    { id: 'johnson2007', citation: 'Johnson, A. J., Godges, J. J., Zimmerman, G. J., & Ounanian, L. L. (2007). The effect of anterior versus posterior glide joint mobilization on external rotation range of motion in patients with shoulder adhesive capsulitis. Journal of Orthopaedic & Sports Physical Therapy, 37(3), 88-99.' },
    { id: 'mulligan2010', citation: 'Mulligan, B. R. (2010). Manual therapy: "NAGS", "SNAGS", "MWMS" etc. (6th ed.). Plane View Services.' },
    { id: 'mckenzie2003', citation: 'McKenzie, R., & May, S. (2003). The lumbar spine: Mechanical diagnosis and therapy (2nd ed.). Spinal Publications.' },
    { id: 'fennell1996', citation: 'Fennell, A. J., Jones, A. P., & Hukins, D. W. L. (1996). Migration of the nucleus pulposus within the intervertebral disc during flexion and extension of the spine. Spine, 21(23), 2753-2757.' },
    { id: 'napier1956', citation: 'Napier, J. R. (1956). The prehensile movements of the human hand. Journal of Bone and Joint Surgery (British), 38(4), 902-913.' },
    { id: 'esola1996', citation: 'Esola, M. A., McClure, P. W., Fitzgerald, G. K., & Siegler, S. (1996). Analysis of lumbar spine and hip motion during forward bending in subjects with and without a history of low back pain. Spine, 21(1), 71-78.' },
    { id: 'legaspi2007', citation: 'Legaspi, O., & Edmond, S. L. (2007). Does the evidence support the existence of lumbar spine coupled motion? A critical review of the literature. Journal of Orthopaedic & Sports Physical Therapy, 37(4), 169-178.' },
    { id: 'last', citation: "Sinnatamby, C. S. (2011). Last's anatomy: Regional and applied (12th ed.). Churchill Livingstone." },
    { id: 'horton1989', citation: 'Horton, M. G., & Hall, T. L. (1989). Quadriceps femoris muscle angle: Normal values and relationships with gender and selected skeletal measures. Physical Therapy, 69(11), 897-901.' },
    { id: 'manter1941', citation: 'Manter, J. T. (1941). Movements of the subtalar and transverse tarsal joints. Anatomical Record, 80(4), 397-410.' },
    { id: 'hicks1954', citation: 'Hicks, J. H. (1954). The mechanics of the foot. II. The plantar aponeurosis and the arch. Journal of Anatomy, 88(1), 25-30.' },
    { id: 'brody1982', citation: 'Brody, D. M. (1982). Techniques in the evaluation and treatment of the injured runner. Orthopedic Clinics of North America, 13(3), 541-558.' },
    { id: 'okeson2019', citation: 'Okeson, J. P. (2019). Management of temporomandibular disorders and occlusion (8th ed.). Elsevier.' },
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
    shoulderRhythm,
    scAc,
    impingement,
    forceCouple,
    maitland,
    glideShoulder,
    ankleArthro,
    ankleGlide,
    snag,
    mckenzie,
    post('posture-plumb', 'Plumb line: normal standing posture', ['plumb line', 'plumbline', 'posture analysis', 'standing posture', 'ideal posture'], 'normal', SIDE, 'Ideal alignment (Kendall): the line falls through the ear, shoulder, greater trochanter, slightly in front of the knee axis and ankle.',
      { question: 'In ideal alignment, which landmarks sit on or very near the plumb line?', options: ['Ear, shoulder, hip, and close to the knee and ankle', 'Only the ankle', 'The ear and the toes'], answer: 0, explain: 'Kendall: the line passes through the ear, the shoulder, the greater trochanter, slightly in front of the knee axis and slightly in front of the ankle. Change the posture above to see which landmarks leave it.' }),
    post('posture-lordosis', 'Lordotic posture', ['lordosis', 'lordotic posture', 'anterior pelvic tilt', 'hyperlordosis'], 'lordosis', SIDE, 'Anterior pelvic tilt with increased lumbar lordosis and thoracic kyphosis. Tight hip flexors and back extensors; weak abdominals and gluteals.',
      { question: 'In lordotic posture, which way does the pelvis tilt?', options: ['Anteriorly (the front of the pelvis drops)', 'Posteriorly (the front of the pelvis rises)', 'It does not tilt'], answer: 0, explain: 'An anterior pelvic tilt deepens the lumbar curve (Kendall; Neumann).' }),
    post('posture-flat-back', 'Flat back posture', ['flat back', 'flatback', 'posterior pelvic tilt'], 'flat-back', SIDE, 'Posterior pelvic tilt, reduced lumbar lordosis, hips extended. Tight hamstrings.',
      { question: 'In flat back posture, what happens to the lumbar curve?', options: ['It flattens (reduced lordosis)', 'It deepens', 'It curves to the side'], answer: 0, explain: 'A posterior pelvic tilt flattens the lumbar curve (Kendall).' }),
    post('posture-sway-back', 'Sway back posture', ['sway back', 'swayback'], 'sway-back', SIDE, 'Pelvis shifted forward, posterior tilt, hips extended, knees hyperextended, long thoracic kyphosis, head forward.',
      { question: 'In sway back posture, where is the pelvis relative to the plumb line?', options: ['Shifted forward of it', 'Shifted behind it', 'Exactly on it'], answer: 0, explain: 'The pelvis is shifted forward with a posterior tilt, and the hips and knees are extended (Kendall).' }),
    post('posture-forward-head', 'Forward head posture', ['forward head', 'rounded shoulders', 'upper crossed'], 'forward-head', SIDE, 'The head sits in front of the shoulders: lower cervical flexion with upper cervical extension.',
      { question: 'In forward head posture, where is the ear relative to the plumb line?', options: ['In front of it', 'Behind it', 'On it'], answer: 0, explain: 'The head is carried forward of the shoulders, so the ear leaves the line (Kendall).' }),
    post('posture-scoliosis', 'Scoliosis (back view)', ['scoliosis', 'lateral curvature', 'rib hump'], 'scoliosis', BACK, 'A lateral curve with vertebral rotation (rib hump). Seen from behind, the spine leaves the plumb line.',
      { question: 'Seen from behind, what does scoliosis do to the spine?', options: ['It curves to the side, with vertebral rotation', 'It stays straight; only the ribs move', 'It tilts forward only'], answer: 0, explain: 'Scoliosis is a lateral curve with rotation of the vertebrae, which raises a rib hump on the convex side (Kendall).' }),
    concept('balance-lean', 'Centre of gravity and base of support', ['centre of gravity', 'center of gravity', 'base of support', 'line of gravity', 'stability', 'limit of stability'],
      { mode: 'balance', stance: 'lean' }, OBL,
      { anatomy: 'Press Play: the body leans forward as one piece over the ankles. The line of gravity turns red when it leaves the base of support.', physiology: 'The weight (W) and the ground reaction (R) are equal and opposite; W times its moment arm about the ankle is the torque the calf muscles must balance.', medicine: 'Switch on to stoop (hips and trunk flexed): the centre of gravity starts nearer the toes, so the margin of stability shrinks.' },
      'A body is in equilibrium when the line of gravity falls within the base of support. The whole-body centre of gravity is computed from standard segment masses (Winter) and the posed joint centres.', ['winter', 'neumann'], 'Biomechanics · Stability and balance',
      play(SKELETON, [
        slider('lean', 'Lean forward over the ankles', 0, 0, 16, '°', 'The body leans as one piece. Watch the line of gravity and its distance to the front edge of the base of support.'),
        toggle('problem', 'Stoop (hips and trunk flexed)', 'The centre of gravity starts nearer the toes.'),
        slider('mass', 'Body mass', 70, 40, 120, ' kg', 'Changes the weight and its torque about the ankles; the line of gravity does not depend on it.', 5),
      ], [
        { question: 'As the body leans forward as one piece, when does it begin to tip?', options: ['When the line of gravity passes the front edge of the base of support', 'When the knees lock', 'When body weight increases'], answer: 0, explain: 'A body is stable while its line of gravity falls inside its base of support (Winter; Neumann).', setup: { lean: 0, problem: false }, reveal: { lean: 16 } },
        { question: 'Compared with standing upright, stooping makes the margin of stability:', options: ['Smaller', 'Larger', 'The same'], answer: 0, explain: 'With the hips and trunk flexed the centre of gravity moves nearer the toes, so the line of gravity is closer to the front edge.', setup: { lean: 0, problem: false }, reveal: { problem: true } },
      ])),
    concept('balance-one-leg', 'One-leg stance and the hip abductors', ['one leg stance', 'single leg stance', 'hip abductors lever', 'trendelenburg sign', 'abductor force'],
      { mode: 'balance', stance: 'one-leg' }, FRONT,
      { anatomy: 'Press Play: the body shifts over the right foot. Purple bars are the moment arms of body weight and of the abductors about the hip.', physiology: 'The abductors have the shorter moment arm, so their force is a multiple of body weight; the hip joint reaction force is larger still.', medicine: 'Switch on: weak or paralysed abductors (superior gluteal nerve). The pelvis drops on the lifted side and the line of gravity falls outside the foot.' },
      'In single-leg stance the hip abductors must balance the moment of body weight; their moment arm is shorter, so the muscle force and the joint reaction force exceed body weight.', ['neumann', 'winter'], 'Biomechanics · Stability and balance',
      play(SKELETON, [
        slider('lean', 'Shift of the body over the standing foot', 0, 0, 6, '°'),
        toggle('problem', 'Weak or paralysed right hip abductors', 'Superior gluteal nerve palsy, or a weak gluteus medius.'),
      ], [
        { question: 'With weak right hip abductors, standing on the right leg, the pelvis:', options: ['Drops on the lifted (left) side', 'Rises on the lifted side', 'Stays level'], answer: 0, explain: 'The abductors normally hold the pelvis level against the weight of the body; without them the unsupported side drops (Neumann).', setup: { problem: false }, reveal: { problem: true } },
        { question: 'Which arm of the lever is shorter about the hip: the abductors or body weight?', options: ['The abductors', 'Body weight', 'They are equal'], answer: 0, explain: 'The abductors act close to the hip and body weight acts far from it, so the muscle force must exceed body weight (Neumann; Winter). Read both arms in the numbers.', setup: { problem: false }, reveal: { problem: false, lean: 3 } },
      ])),
    arth('arthro-roll', 'Roll of a joint surface', ['joint roll', 'roll of the joint', 'roll and slide', 'roll, slide and spin', 'roll slide and spin'], ['\\broll\\b[^.]{0,25}\\bslid\\w+[^.]{0,25}\\bspin', '\\b(rolls?|rolling)\\b'], 'roll', 'Roll: equal arcs of the two surfaces meet, so new points meet new points', 'In a roll, new points on one surface meet new points on the other.',
      { question: 'A ball rolls along a plate. How do the arcs that have touched compare?', options: ['They are equal: new points meet new points', 'The ball\'s arc is longer', 'The plate\'s distance is longer'], answer: 0, explain: 'In a roll the arc of the moving surface that has touched equals the distance covered on the fixed surface (Neumann; Kendall).' },
      [{ when: 'opposite|slides? (down|back|away)', values: { movement: 'rollslide', slip: 100 } }, { when: 'slip|partly', values: { movement: 'rollslide', slip: 50 } }]),
    arth('arthro-slide', 'Slide (glide) of a joint surface', ['joint slide', 'joint glide', 'glide of the joint', 'translation of joint surface'], ['\\b(slides?|sliding|glides?|gliding)\\b'], 'slide', 'Slide: one point of the moving surface meets many points of the fixed one', 'In a slide (glide), one point of the moving surface contacts many points of the other.',
      { question: 'In a pure slide, how many points of the moving surface touch the plate?', options: ['One, the same point throughout', 'Many, one after another', 'None'], answer: 0, explain: 'In a slide the moving surface does not turn: one point of it meets many points of the fixed surface (Neumann; Kendall).' }),
    arth('arthro-spin', 'Spin of a joint surface', ['joint spin', 'spin of the joint'], ['\\bspin(s|ning)?\\b'], 'spin', 'Spin: the surface turns about a fixed axis at one point of contact', 'In a spin, one point of contact stays and the bone turns about its long axis.',
      { question: 'In a pure spin, what happens at the fixed surface?', options: ['The same point stays in contact while the moving surface turns', 'The contact point travels across it', 'The surfaces separate'], answer: 0, explain: 'In a spin one point of the fixed surface meets many points of the moving one (Neumann; Kendall).' }),
    convexRule,
    concaveRule,
    gait('gait-normal', 'Normal gait cycle', ['gait cycle', 'normal gait', 'walking cycle', 'gait', 'walking'], 'normal', 'Normal walking: stance is about 60% of the cycle and swing 40%.',
      { question: 'About how much of the walking cycle is spent with the foot on the ground (stance)?', options: ['About 40%', 'About 60%', 'About 80%'], answer: 1, explain: 'Stance is about 60% of the cycle and swing about 40% (Perry and Burnfield).', setup: { phase: 0 }, reveal: { phase: 60 } }),
    gait('gait-trendelenburg', 'Trendelenburg gait', ['trendelenburg gait', 'trendelenburg sign gait', 'gluteus medius gait'], 'trendelenburg', 'Weak right gluteus medius: the pelvis drops on the left in right stance.',
      { question: 'Standing on the right leg with a weak right gluteus medius, the pelvis drops on which side?', options: ['The left (unsupported) side', 'The right (standing) side', 'Neither side'], answer: 0, explain: 'The right abductors cannot hold the pelvis level, so the left side drops (Neumann).', setup: { phase: 30, problem: false }, reveal: { phase: 30, problem: true } }),
    gait('gait-lurch', 'Gluteus medius lurch', ['gluteus medius lurch', 'compensated trendelenburg', 'lurch'], 'lurch', 'The trunk leans over the weak hip in stance, shortening the weight moment arm.',
      { question: 'How does the trunk compensate for a weak right gluteus medius?', options: ['It leans over the weak (stance) hip', 'It leans away from the weak hip', 'It leans backwards'], answer: 0, explain: 'Leaning over the stance hip moves the line of gravity closer to the hip, shortening the weight moment arm (Neumann).', setup: { phase: 30, problem: false }, reveal: { phase: 30, problem: true } }),
    gait('gait-foot-drop', 'Foot drop (steppage) gait', ['foot drop gait', 'steppage', 'steppage gait', 'foot slap'], 'foot-drop', 'Dorsiflexors paralysed (common fibular nerve): foot slap at heel strike, high steppage in swing.',
      { question: 'What happens at heel strike when the dorsiflexors are paralysed?', options: ['The forefoot slaps down (foot slap)', 'The knee hyperextends', 'The heel lands first and stays up'], answer: 0, explain: 'The weak dorsiflexors cannot control the foot as it lowers, so it slaps down (Perry and Burnfield).', setup: { phase: 5, problem: false }, reveal: { phase: 5, problem: true } }),
    gait('gait-hemiplegic', 'Hemiplegic gait', ['hemiplegic gait', 'circumduction', 'stroke gait', 'hip hiking'], 'hemiplegic', 'Stiff knee, plantarflexed ankle, circumduction and hip hiking, arm held flexed.',
      { question: 'How is the stiff leg brought forward in swing?', options: ['By circumduction and hip hiking', 'By a high, quick step', 'By a short, shuffling step'], answer: 0, explain: 'The stiff knee and plantarflexed ankle make the leg too long to clear the floor, so it swings out and round (Perry and Burnfield).', setup: { phase: 75, problem: false }, reveal: { phase: 75, problem: true } }),
    gait('gait-antalgic', 'Antalgic gait', ['antalgic gait', 'painful limp', 'limp'], 'antalgic', 'Painful hip: short stance on the painful side and a trunk lean over the painful hip.',
      { question: 'Compared with normal walking, stance on the painful side is:', options: ['Shorter', 'Longer', 'Unchanged'], answer: 0, explain: 'The person spends as little time as possible on the painful leg (Perry and Burnfield).', setup: { phase: 20, problem: false }, reveal: { phase: 20, problem: true } }),
    jointTypes,
    motionTypes,
    planesAxes,
    elbowFlex,
    forearm,
    grips,
    tenodesis,
    coupling,
    lumbopelvic,
    shoulderManage,
    hipAngles,
    qAngle,
    subtalar,
    footArch,
    windlass,
    sprain,
    wobble,
    jaw,
  ],
};
