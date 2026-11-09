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
import { buildLumbar, DISC_LOAD } from '../core/kineLumbar';
import { buildLifting } from '../core/kineLifting';
import { buildMobilise, type MobiliseMode } from '../core/kineMobilise';
import { buildCompare, type CompareMode } from '../core/kineCompare';
import { buildElbow } from '../core/kineElbow';
import { buildHand } from '../core/kineHand';
import { buildSpine } from '../core/kineSpine';
import { buildLimb } from '../core/kineLimb';
import { buildFoot } from '../core/kineFoot';
import { buildJaw } from '../core/kineJaw';
import { buildForces } from '../core/kineForces';
import { buildStability } from '../core/kineStability';
import { buildLevers } from '../core/kineLevers';
import { buildHipTorque } from '../core/kineHipTorque';
import { buildKneeTorque } from '../core/kineKneeTorque';
import { buildPendulum } from '../core/kinePendulum';
import { buildApparatus } from '../core/kineApparatus';
import { buildMuscle } from '../core/kineMuscle';
import { buildMuscleLimb } from '../core/kineMuscleLimb';
import { buildActivity } from '../core/kineActivity';
import { buildAssess } from '../core/kineAssess';
import { buildPosture } from '../core/kinePosture';
import { buildGait } from '../core/kineGait';
import { buildNewton } from '../core/kineNewton';
import { buildCrutch } from '../core/kineCrutch';
import { buildSport } from '../core/kineSport';
import { buildTone } from '../core/kineTone';
import { buildNeuro } from '../core/kineNeuro';
import { buildBreath } from '../core/kineBreath';
import { buildPatho } from '../core/kinePatho';
import { buildLife } from '../core/kineLife';
import { buildSpineSeg } from '../core/kineSpineSeg';
import { buildSacroiliac } from '../core/kineSacroiliac';
import { buildNerve } from '../core/kineNerve';
import { buildSpecial } from '../core/kineSpecial';
import { buildStretch } from '../core/kineStretch';
import { buildVestib } from '../core/kineVestib';
import { buildDrainage } from '../core/kineDrainage';
import { buildFunction, SCI_LEVELS } from '../core/kineFunction';
import { buildRehab } from '../core/kineRehab';
import { buildTaping } from '../core/kineTaping';
import { buildEstim } from '../core/kineEstim';
import { buildPhysAgents } from '../core/kinePhysAgents';
import { buildBrain } from '../core/kineBrain';
// stage 75 imports
import { buildSpineCond, STEN_POSTURES } from '../core/kineSpineCond';
import { buildJointCond } from '../core/kineJointCond';
// end stage 75 imports
// stage 76 imports
import { buildChild, REFLEXES, GMFCS_BANDS } from '../core/kineChild';
import { buildChildJoint } from '../core/kineChildJoint';
// end stage 76 imports
// stage 77 imports
import { buildCardio, HEART_SITES, LUNG_POINTS, DVT_SITES, LYMPH_STAGES } from '../core/kineCardio';
// end stage 77 imports
// stage 78 imports
import { buildDissection, DISSECT_LAYERS } from '../core/dissect';
import { CUBITAL_FOSSA, PECTORAL_AXILLA, SCAPULAR_REGION, ARM_FRONT, ARM_BACK, FOREARM_FRONT, FOREARM_BACK, PALM, HAND_BACK, SHOULDER_JOINT, ELBOW_JOINT, WRIST_JOINT, THIGH_FRONT, THIGH_MEDIAL, GLUTEAL_REGION, THIGH_BACK, POPLITEAL_FOSSA, type DissectRegion } from '../dissection/regions';
import { buildSkinRx, PI_SITES, PI_STAGES, BURN_AREAS, ORGANS, FITT_INT, RM_GOALS } from '../core/kineSkinRx';
// end stage 78 imports
import { SEGMENTS, POSITIONS } from '../core/kineDrainage';
import { GAIT_VIEW } from '../core/kineBody';
import { CLINICAL } from './kinesiologyClinical';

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
  'kine-forces': (params) => buildForces(JOINT_BASE, params),
  'kine-stability': (params) => buildStability({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-levers': (params) => buildLevers(JOINT_BASE, params),
  'kine-hip-torque': (params) => buildHipTorque(JOINT_BASE, params),
  'kine-knee-torque': (params) => buildKneeTorque(JOINT_BASE, params),
  'kine-pendulum': (params) => buildPendulum({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-lifting': (params) => buildLifting({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-apparatus': (params) => buildApparatus(params),
  'kine-muscle': (params) => buildMuscle(JOINT_BASE, params),
  'kine-muscle-limb': (params) => buildMuscleLimb(JOINT_BASE, params),
  'kine-activity': (params) => buildActivity({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-assess': (params) => buildAssess(JOINT_BASE, params),
  'kine-posture': (params) => buildPosture({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-gait': (params) => buildGait({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-newton': (params) => buildNewton({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-crutch': (params) => buildCrutch({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-sport': (params) => buildSport({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-tone': (params) => buildTone(JOINT_BASE, params),
  'kine-neuro': (params) => buildNeuro({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-breath': (params) => buildBreath({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-patho': (params) => buildPatho(JOINT_BASE, params),
  'kine-life': (params) => buildLife({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-spine-seg': (params) => buildSpineSeg({ base: BASE, headBase: HEAD_BASE }, JOINT_BASE, params),
  'kine-si': (params) => buildSacroiliac({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-nerve': (params) => buildNerve({ base: BASE, headBase: HEAD_BASE }, JOINT_BASE, params),
  'kine-special': (params) => buildSpecial({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-vestib': (params) => buildVestib({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-rehab': (params) => buildRehab({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-taping': (params) => buildTaping({ base: BASE, headBase: HEAD_BASE }, JOINT_BASE, params),
  'kine-estim': (params) => buildEstim({ base: BASE, headBase: HEAD_BASE }, JOINT_BASE, params),
  'kine-phys': (params) => buildPhysAgents({ base: BASE, headBase: HEAD_BASE }, JOINT_BASE, params),
  'kine-brain': (params) => buildBrain('/medvr/atlas/v4/brain', params),
  'kine-func': (params) => buildFunction({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-drain': (params) => buildDrainage({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-stretch': (params) => buildStretch({ base: BASE, headBase: HEAD_BASE }, params),
  // stage 75 keys
  'kine-spine-cond': (params) => buildSpineCond(JOINT_BASE, params),
  'kine-joint-cond': (params) => buildJointCond(JOINT_BASE, params),
  // end stage 75 keys
  // stage 76 keys
  'kine-child': (params) => buildChild({ base: BASE, headBase: HEAD_BASE }, params),
  'kine-child-joint': (params) => buildChildJoint(JOINT_BASE, params),
  // end stage 76 keys
  // stage 77 keys
  'kine-cardio': (params) => buildCardio({ base: BASE, headBase: HEAD_BASE }, params),
  // end stage 77 keys
  // stage 78 keys
  'kine-skinrx': (params) => buildSkinRx({ base: BASE, headBase: HEAD_BASE }, params),
  // end stage 78 keys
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
    { anatomy: 'Plumb line (yellow) and landmarks. Green: within 2.5 cm of the line; amber: up to 4 cm; red: more. Drag the slider from ideal alignment to the deviation.', physiology: variant === 'normal' ? 'Playing: standing is never quite still. The body sways a little forward and back over the feet (drawn about 2 cm each way, a teaching value) and the landmarks stay close to the line. Choose another posture to play its deviation.' : 'Playing: the posture moves between ideal and the deviation.', medicine: what },
    what, ['kendall', 'neumann'], 'Kinesiology · Posture',
    play(SKELETON, [
      ...(variant === 'scoliosis' ? [] : [{ id: 'variant', label: 'Posture', kind: 'choice' as const, default: variant, options: POSTURES }]),
      slider('deviation', 'How marked the deviation is', 0, 0, 100, '%', '0% is ideal alignment; 100% is the typical textbook deviation. Each landmark shows its distance from the plumb line.'),
    ], q ? [{ ...q, setup: { deviation: 0 }, reveal: { deviation: 100 } }] : []));

const gait = (id: string, title: string, trig: string[], variant: string, what: string, q: PredictSpec) =>
  concept(id, title, trig, { mode: 'gait', variant }, GAIT,
    { anatomy: variant === 'normal' ? 'Drag the slider to stop the walking at any point in the cycle, or press Play to watch it at half speed. Labels give the phase of each leg.' : 'The walker shows the problem; the see-through walker beside it walks normally, in step, for comparison. Red labels give what differs and by how much. Drag the slider to stop at any point in the cycle, or press Play.', physiology: 'Right heel strike starts the cycle; stance is the first 60%.', medicine: what },
    what, ['perry', 'neumann'], 'Kinesiology · Gait',
    play(SKELETON, [
      slider('phase', 'Position in the walking cycle', 0, 0, 100, '%', 'Right heel strike is 0%. Stance is about the first 60%.'),
      // stage 58e: the problem shows when the view opens, beside a see-through normal walker, from the view that shows it best
      ...(variant === 'normal' ? [] : [
        { ...toggle('problem', 'Show the gait problem', 'On: the walker shows the problem. Off: it walks normally.'), default: true },
        { ...toggle('compare', 'Normal walker beside it', 'A see-through normal walker, in step, for comparison.'), default: true },
      ]),
      { id: 'view', label: 'Seen from', kind: 'choice', default: GAIT_VIEW[variant] ?? 'front',
        options: [{ value: 'side', label: 'The side' }, { value: 'front', label: 'The front' }, { value: 'back', label: 'Behind' }] },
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
kneeJoint.avoid = ['\\b(maitland|mulligan|snags?|mckenzie)\\b', ANKLE,
  // stage 57: chain wording about torque, weights or exercise (with no roll or slide) opens open and closed chain exercise
  '^(?!.*\\b(roll\\w*|slid\\w+|glid\\w+|spin\\w*)\\b).*\\b(torques?|moments?|cuff|ankle weights?|exercis\\w*|squat\\w*|leg press|strength\\w*|resist\\w*)\\b'];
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
// from the front, framed for the whole bend: the hanging forearm and the hand near the shoulder (stage 58d)
const ELBOW_FLEX_CAM = { position: [0.06, 0.02, 0.8] as [number, number, number], target: [0, -0.01, 0] as [number, number, number] };
// the forearm bent to 90° points at the elbow camera, so pronation is seen from above and to the side (stage 58d)
const FOREARM_CAM = { position: [-0.36, 0.26, 0.3] as [number, number, number], target: [-0.03, -0.03, 0.11] as [number, number, number] };
// framed a little higher so the forearm tendons and the wrist stay in view (stage 58d)
const HAND_CAM = { position: [0.02, -0.03, 0.4] as [number, number, number], target: [-0.01, -0.05, 0.02] as [number, number, number] };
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
    'kine-elbow', { mode: 'flexion' }, ELBOW_FLEX_CAM,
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
  // force wording (Stage 56) belongs to the forces views on the same elbow
  avoid: ['\\b(angles? of (pull|insertion|attachment)|lines? of pull|joint reaction|free[- ]body|resolv\\w*|vectors?)\\b'],
};

const forearm: Concept = {
  ...custom(
    'forearm-rotation', 'Forearm pronation and supination', 'Kinesiology · Elbow and hand',
    ['pronation', 'supination', 'pronation and supination', 'forearm rotation', 'radioulnar joint', 'proximal radioulnar joint', 'distal radioulnar joint'],
    'kine-elbow', { mode: 'forearm', flex: 90 }, FOREARM_CAM,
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

// ---------- stage 56: forces and stability ----------

const FORCE_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius). The flexion axis, the muscle attachments and the wrist centre are measured on these bones; the biceps origin at the shoulder and the hand are not on the model and are placed from standard proportions; segment masses and centres are Winter\'s.';
const STAB_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. The centre of gravity uses Winter\'s segment masses and the base of support is measured on the soles; ground reaction curves, sway sizes and quick ankle torques are teaching values.';
// framed for the whole movement: the forearm hanging down to fully bent with the hand up (stage 58c, so a paused
// movement never leaves the hand off screen)
const FORCE_CAM = { position: [-0.8, 0.05, 0.24] as [number, number, number], target: [0, 0.0, 0.1] as [number, number, number] };
const FIX_CAM = { position: [-1.45, 0.5, 0.62] as [number, number, number], target: [0, 0.04, 0.36] as [number, number, number] };
const MASS = slider('mass', 'Body mass', 70, 40, 120, ' kg', undefined, 5);
// stage 63b: body build for the whole-body views (height, mass up to 150 kg, the see-through outline)
const BUILD = [
  slider('height', 'Height', 175, 150, 200, ' cm', 'The skeleton is scaled to this height.', 1),
  slider('mass', 'Body mass', 70, 40, 150, ' kg', 'With the height this gives the BMI; a higher BMI changes the walk and widens the outline.', 1),
  { ...toggle('outline', 'Body outline (simplified)'), default: true },
];
const ELB = slider('flex', 'Elbow flexion', 90, 0, 140, '°');
const LOAD = slider('load', 'Load in the hand', 2, 0, 10, ' kg', 'A dumbbell held in the hand.', 0.5);
const MUSCLE = { id: 'muscle', label: 'Muscle', kind: 'choice' as const, default: 'biceps', options: [{ value: 'biceps', label: 'Biceps brachii' }, { value: 'brachioradialis', label: 'Brachioradialis' }] };
const ch = (id: string, label: string, def: string, opts: [string, string][], help?: string): PlayControl => ({ id, label, kind: 'choice', default: def, options: opts.map(([value, l]) => ({ value, label: l })), ...(help ? { help } : {}) });
const FORCE_CLAIMS = [
  { text: 'A body is in static equilibrium when the sum of the forces and the sum of the moments on it are both zero; with the forearm and hand as the free body, the moment equation about the elbow axis gives the flexor force and the force equation gives the joint reaction force.', sourceIds: ['neumann', 'leveau2011'] },
  { text: 'A muscle force can be resolved into a component across the bone that turns it (rotary) and a component along the bone that pulls it into the joint (stabilising) or away from it (dislocating); the rotary share is largest when the angle of pull is 90 degrees.', sourceIds: ['levangie', 'hall2019'] },
  { text: 'Forearm 1.6% and hand 0.6% of body mass, the forearm centre of mass 43% of its length from the elbow (Winter). The flexion axis and the biceps and brachioradialis attachments are taken from these bones; muscle moment arms change with the elbow angle. In deep flexion the line of pull is kept at least 25 mm in front of the axis, as the tendon wraps over the front of the joint.', sourceIds: ['winter', 'murray1995', 'z-anatomy'], status: 'illustrative' as const },
];

const newton: Concept = {
  ...custom('newton-laws', "Newton's laws of motion", 'Biomechanics · Forces',
    ["newton's laws", 'newtons laws', 'laws of motion', "newton's first law", 'law of inertia', "newton's second law", 'f = ma', 'f=ma', 'law of acceleration', "newton's third law", 'action and reaction', 'law of reaction'],
    'kine-newton', {}, OBL,
    'Each law has its own demonstration on the whole skeleton. First law: standing still, tripping, slipping and stopping at the end of a run. Second law: the force plate reads m (g + a). Third law: pairs of equal and opposite forces on two different bodies (feet and plate, foot and floor in push-off, hands and wall).',
    { tier: 'real', tierNote: STAB_TIER + ' Walking and running speeds, the stopping time and the push-off share are teaching values.', controls: [
      ch('law', 'Law', 'second', [['first', 'First law: inertia'], ['second', 'Second law: F = m a'], ['third', 'Third law: action and reaction']]),
      ch('ex', 'First law example', 'trip', [['still', 'Standing still'], ['trip', 'Tripping on a step'], ['slip', 'Slipping on a wet floor'], ['stop', 'Stopping at the end of a run']]),
      slider('accel', 'Vertical acceleration (second law; up +)', 0, -9.8, 10, ' m/s²', 'Pushing off to rise or jump is upwards; dropping quickly is downwards; −9.8 is free fall.', 0.2),
      ch('third', 'Third law example', 'stand', [['stand', 'Feet and the force plate'], ['walk', 'Pushing off in walking'], ['wall', 'Pushing on a wall']]),
      slider('phase', 'Point in the movement', 0, 0, 100, '%', 'For tripping, slipping, stopping and pushing. Press Play to watch.'), MASS],
    predict: [
      { question: 'Standing still on the force plate, the plate reads:', options: ['Exactly body weight', 'More than body weight', 'Less than body weight'], answer: 0, explain: 'No acceleration means no net force: the push of the floor equals the weight (first law).', setup: { law: 'first', ex: 'still' }, reveal: { law: 'first', ex: 'still' } },
      { question: 'A walker\'s toes catch on a step. Why do they fall forward?', options: ['The foot is stopped but the body keeps moving forward', 'The step pushes the body forward', 'Gravity pulls them forward'], answer: 0, explain: 'Only the foot is stopped; the trunk keeps its forward movement (inertia, the first law) and tips over the caught foot until a quick step or the hands stop it.', setup: { law: 'first', ex: 'trip', phase: 0 }, reveal: { law: 'first', ex: 'trip', phase: 70 } },
      { question: 'You push off quickly, accelerating upwards at 5 m/s². The plate reads:', options: ['More than body weight', 'Body weight', 'Less than body weight'], answer: 0, explain: 'R − W = m a, so R = m (g + a): for 70 kg, 70 × 14.8 ≈ 1040 N, about 1.5 times body weight.', setup: { law: 'second', accel: 0 }, reveal: { law: 'second', accel: 5 } },
      { question: 'In walking, the foot pushes the floor backward. What moves the body forward?', options: ['The floor pushing the foot forward (the reaction)', 'The foot\'s own push', 'Nothing: the two cancel'], answer: 0, explain: 'The pair are equal and opposite but act on different bodies: the floor\'s forward push acts on the person, so it moves the person.', setup: { law: 'third', third: 'stand' }, reveal: { law: 'third', third: 'walk', phase: 45 } },
    ] },
    [{ text: 'First law: a body stays at rest or moves at a constant velocity unless a net force acts on it. Second law: the net force equals mass times acceleration. Third law: forces come in equal and opposite pairs acting on different bodies.', sourceIds: ['hall2019', 'leveau2011'] },
      { text: 'On a force plate the vertical ground reaction force is m (g + a), where a is the vertical acceleration of the centre of mass.', sourceIds: ['winter'] }]),
  patterns: ["\\bnewton'?s?\\b[^.]{0,12}\\blaws?\\b", '\\blaws? of (motion|inertia|acceleration|reaction)\\b', '\\bf ?= ?m ?a\\b', '\\bevery action\\b[^.]{0,40}\\breaction\\b', '\\binertia\\b'],
};
newton.play!.presets = [{ when: 'first|inertia', values: { law: 'first', ex: 'still' } }, { when: 'trip\\w*', values: { law: 'first', ex: 'trip' } }, { when: 'slip\\w*', values: { law: 'first', ex: 'slip' } }, { when: '\\bstop\\w*', values: { law: 'first', ex: 'stop' } }, { when: 'second|accelerat|f ?= ?m ?a', values: { law: 'second', accel: 4 } }, { when: 'third|action|reaction', values: { law: 'third', third: 'stand' } }, { when: 'push[- ]?off|propuls\\w*', values: { law: 'third', third: 'walk' } }, { when: '\\bwall\\b', values: { law: 'third', third: 'wall' } }];

const grfWalk: Concept = {
  ...custom('ground-reaction-force', 'Ground reaction force in walking', 'Biomechanics · Forces',
    ['ground reaction force', 'ground reaction', 'grf', 'vertical ground reaction', 'braking force', 'propulsive force', 'braking and propulsion'],
    'kine-stability', { mode: 'grf' }, GAIT,
    'Walking on a force plate, seen from the side. Arrows are the ground reaction force under each foot in stance, from the centre of pressure, which moves from the heel to the toes.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      slider('phase', 'Position in the walking cycle', 15, 0, 100, '%', 'Right heel strike is 0%; the right foot is on the ground for the first 60%.'),
      { id: 'ap', label: 'Show the fore-aft (braking and propulsion) part', kind: 'toggle', default: true }, MASS],
    predict: [
      { question: 'Just after heel strike (about 12% of the cycle), the vertical ground reaction force is:', options: ['More than body weight', 'Less than body weight', 'Exactly body weight'], answer: 0, explain: 'The body is being slowed as it lands on the leg, so the force rises above body weight (about 1.1 times): the first peak.', setup: { phase: 0 }, reveal: { phase: 12 } },
      { question: 'In early stance, which way does the fore-aft force act on the foot?', options: ['Backwards: braking', 'Forwards: propulsion', 'There is none'], answer: 0, explain: 'The foot lands ahead of the body and the floor pushes it back; late in stance it pushes forwards (propulsion).', setup: { phase: 0 }, reveal: { phase: 8 } },
      { question: 'Near 50% of the cycle (late right stance), the fore-aft force is:', options: ['Forwards: propulsion', 'Backwards: braking', 'Zero'], answer: 0, explain: 'The trailing foot pushes back on the floor and the floor pushes the body forwards.', setup: { phase: 20 }, reveal: { phase: 50 } },
    ] },
    [{ text: 'In walking the vertical ground reaction force has two peaks a little above body weight (loading and push-off) with a trough below it in midstance; the fore-aft force brakes in the first half of stance and propels in the second.', sourceIds: ['winter', 'perry'] },
      { text: 'The curves are teaching shapes after Winter and Perry and Burnfield, scaled to the body mass; the walking is the normal gait of the skeleton.', sourceIds: ['winter'], status: 'illustrative' }]),
  patterns: ['\\bground reaction\\b', '\\b(braking|propulsi\\w+) (force|impulse)s?\\b'],
};
grfWalk.play!.presets = [{ when: 'heel strike|initial contact|loading', values: { phase: 10 } }, { when: 'mid-?stance', values: { phase: 28 } }, { when: 'push[- ]off|propulsi', values: { phase: 50 } }, { when: 'braking', values: { phase: 8 } }];

const vectors: Concept = {
  ...custom('force-vectors', 'Forces as vectors', 'Biomechanics · Forces',
    ['force vector', 'vectors', 'vector quantity', 'scalar and vector', 'resultant force', 'composition of forces', 'parallelogram of forces', 'tail to tip', 'addition of forces'],
    'kine-forces', { mode: 'vectors' }, FORCE_CAM,
    'The right forearm from the side, holding a dumbbell. Each force is drawn as an arrow at its point of application. Beside it the same forces are added tail to tip, to scale.',
    { tier: 'real', tierNote: FORCE_TIER, controls: [ELB, LOAD, { id: 'polygon', label: 'Add the forces tail to tip', kind: 'toggle', default: true }, MASS],
    predict: [
      { question: 'Added tail to tip, the muscle force and the weights do not close. What supplies the missing side?', options: ['The joint: the humerus pushes on the forearm', 'Nothing is missing', 'Gravity'], answer: 0, explain: 'For the forearm to stay still all the forces must add to zero; the joint reaction force is the closing side.', setup: { polygon: true }, reveal: { polygon: true } },
      { question: 'Two forces act in the same line and the same direction. Their resultant is:', options: ['Their sum', 'Their difference', 'Zero'], answer: 0, explain: 'Forces in one line add or subtract like numbers; only forces at an angle need the parallelogram (tail-to-tip) rule. The three weights here are in one line.' },
    ] },
    FORCE_CLAIMS),
  patterns: ['\\b(composition|addition|sum) of (the )?(forces|vectors)\\b', '\\bresultant( force)?\\b', '\\bparallelogram (of forces|rule|method)\\b', '\\b(scalar|vector) quantit\\w+\\b', '\\bforces? (is|are) (a )?vectors?\\b'],
};

const resolve: Concept = {
  ...custom('resolving-forces', 'Resolving a muscle force', 'Biomechanics · Forces',
    ['resolution of forces', 'resolving forces', 'resolve the force', 'rotary component', 'rotatory component', 'stabilising component', 'stabilizing component', 'dislocating component', 'components of muscle force', 'components of a force'],
    'kine-forces', { mode: 'resolve', flex: 30 }, FORCE_CAM,
    'The muscle force (red) at its insertion is split into a part across the forearm that turns it (green) and a part along the forearm (blue), towards or away from the elbow.',
    { tier: 'real', tierNote: FORCE_TIER, controls: [{ ...ELB, default: 30 }, MUSCLE, slider('force', 'Muscle force', 300, 0, 800, ' N', undefined, 10)],
    predict: [
      { question: 'With the elbow nearly straight, most of the biceps force:', options: ['Pulls along the forearm into the joint (stabilising)', 'Turns the forearm', 'Pulls the joint apart'], answer: 0, explain: 'The line of pull is almost along the forearm, so the angle of pull is small: F × cos(angle) is large and F × sin(angle) small.', setup: { flex: 90, muscle: 'biceps' }, reveal: { flex: 10, muscle: 'biceps' } },
      { question: 'At full flexion (140°), the part of the biceps force along the forearm:', options: ['Pulls away from the elbow (dislocating)', 'Pushes into the elbow', 'Is zero'], answer: 0, explain: 'Past 90°, the angle of pull is over 90°, so the component along the bone points away from the joint.', setup: { flex: 90, muscle: 'biceps' }, reveal: { flex: 140, muscle: 'biceps' } },
    ] },
    FORCE_CLAIMS),
  patterns: ['\\bresol(ve|ving|ution)\\b[^.]{0,30}\\bforces?\\b', '\\b(rotary|rotatory|swing|stabili[sz]ing|dislocating|distracting|angular|normal|tangential) components?\\b', '\\bcomponents? of (the |a )?(muscle )?force\\b'],
};
resolve.play!.presets = [{ when: 'brachioradialis', values: { muscle: 'brachioradialis' } }, { when: 'dislocat|distract', values: { flex: 135 } }, { when: 'stabili[sz]', values: { flex: 20 } }];

const anglePull: Concept = {
  ...custom('angle-of-pull', 'Angle of pull', 'Biomechanics · Forces',
    ['angle of pull', 'angle of insertion', 'angle of attachment', 'line of pull', 'muscle angle of pull'],
    'kine-forces', { mode: 'pull', flex: 60, load: 0 }, FORCE_CAM,
    'The angle between the muscle\'s line of pull and the forearm changes as the elbow bends. The graph shows how much of the force turns the forearm at each angle.',
    { tier: 'real', tierNote: FORCE_TIER, controls: [{ ...ELB, default: 60 }, MUSCLE, { ...LOAD, default: 0 }, MASS],
    predict: [
      { question: 'At about which elbow angle is the biceps\' angle of pull nearest 90°?', options: ['Mid-range, near a right angle (about 75–100° of flexion)', 'Full extension', 'Full flexion'], answer: 0, explain: 'There the line of pull is at right angles to the forearm, so all the force turns it. Textbooks usually give about 90–100°; on this skeleton it is about 75°, read in the numbers.', setup: { flex: 0, muscle: 'biceps' }, reveal: { flex: 95, muscle: 'biceps' } },
      { question: 'As the angle of pull moves away from 90°, the share of the force that turns the forearm:', options: ['Falls', 'Rises', 'Stays the same'], answer: 0, explain: 'The rotary share is sin(angle of pull): 100% at 90°, less on either side.', setup: { flex: 95 }, reveal: { flex: 20 } },
    ] },
    FORCE_CLAIMS),
  patterns: ['\\bangle of (pull|insertion|attachment)\\b', '\\blines? of pull\\b'],
};
anglePull.play!.presets = [{ when: 'brachioradialis', values: { muscle: 'brachioradialis' } }];

const jrf: Concept = {
  ...custom('joint-reaction-force', 'Joint reaction force at the elbow', 'Biomechanics · Forces',
    ['joint reaction force', 'joint reaction', 'joint compression force', 'joint compressive force', 'elbow joint force', 'joint contact force', 'muscle force calculation'],
    'kine-forces', { mode: 'jrf' }, FORCE_CAM,
    'Holding a load with the elbow bent. The biceps force (red) is found from the moments about the elbow axis; the joint reaction force (blue) from the forces.',
    { tier: 'real', tierNote: FORCE_TIER, controls: [ELB, LOAD, MASS],
    predict: [
      { question: 'Holding 5 kg in the hand with the elbow at 90°, the biceps force is about:', options: ['Several times the weight of the load', 'Equal to the weight of the load', 'Less than the weight of the load'], answer: 0, explain: 'The biceps acts a few centimetres from the axis and the load about 30 cm away, so the muscle force is many times the load (moments: F × d = W × D).', setup: { load: 0, flex: 90 }, reveal: { load: 5, flex: 90 } },
      { question: 'The joint reaction force at the elbow is then:', options: ['Nearly as large as the muscle force', 'About the weight of the load', 'Zero'], answer: 0, explain: 'The muscle pulls the forearm up into the humerus far harder than the weights pull it down, so the joint must push back with nearly the muscle force.', setup: { load: 5, flex: 90 }, reveal: { load: 5, flex: 90 } },
    ] },
    FORCE_CLAIMS),
  patterns: ['\\bjoint (reaction|contact|compression|compressive) forces?\\b', '\\b(sum|balance) of (the )?moments\\b[^.]{0,40}\\b(elbow|forearm|muscle|biceps)\\b', '\\bbiceps force\\b'],
};

const fbd: Concept = {
  ...custom('free-body-diagram', 'Free-body diagram', 'Biomechanics · Forces',
    ['free body diagram', 'free-body diagram', 'fbd', 'space diagram', 'conditions of equilibrium', 'static equilibrium'],
    'kine-forces', { mode: 'fbd', isolate: true }, FORCE_CAM,
    'The forearm and hand drawn alone: the humerus is replaced by the force it exerts. Every external force is drawn where it acts.',
    { tier: 'real', tierNote: FORCE_TIER, controls: [ELB, LOAD, { id: 'isolate', label: 'Draw the forearm alone', kind: 'toggle', default: true }, MASS],
    predict: [
      { question: 'Which forces belong on the free-body diagram of the forearm and hand?', options: ['The muscle, the joint reaction and the weights of the forearm, hand and load', 'Only the load', 'The muscle and the load'], answer: 0, explain: 'Every external force on the isolated body: the pull of the muscle, the push of the humerus at the joint, and each weight.', setup: { isolate: false }, reveal: { isolate: true } },
      { question: 'For the forearm to stay still, which must be zero?', options: ['Both the sum of the forces and the sum of the moments', 'Only the sum of the forces', 'Only the sum of the moments'], answer: 0, explain: 'Static equilibrium needs both: the checks in the numbers come to zero.', setup: { isolate: true }, reveal: { isolate: true } },
    ] },
    FORCE_CLAIMS),
  patterns: ['\\bfree[- ]body\\b', '\\bconditions? (of|for) (static )?equilibrium\\b', '\\bstatic equilibrium\\b'],
};

const STANCES: [string, string][] = [['normal', 'Feet apart'], ['together', 'Feet together'], ['wide', 'Wide stance'], ['tandem', 'Heel to toe (tandem)'], ['one-leg', 'One leg']];
const factors: Concept = {
  ...custom('stability-factors', 'What makes a body stable', 'Biomechanics · Stability and balance',
    ['factors affecting stability', 'stability factors', 'principles of stability', 'factors of stability', 'stable equilibrium', 'unstable equilibrium', 'neutral equilibrium', 'coefficient of friction', 'degree of stability'],
    'kine-stability', { mode: 'factors' }, OBL,
    'Push the body at shoulder height. It stays, tips over the edge of its base, or its feet slide, depending on the height of the centre of gravity, the base, the mass and the friction.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      slider('crouch', 'Crouch (knee flexion)', 0, 0, 100, '°', 'Lowers the centre of gravity.'),
      ch('stance', 'Stance', 'normal', STANCES.slice(0, 3)),
      ch('pushDir', 'Push from', 'forward', [['forward', 'Behind (forwards)'], ['side', 'The left side (sideways)']]),
      slider('push', 'Push', 0, 0, 500, ' N', undefined, 10),
      ch('floor', 'Floor', 'dry', [['dry', 'Dry floor'], ['wet', 'Wet tiles'], ['ice', 'Ice']]), ...BUILD],
    predict: [
      { question: 'Crouching lowers the centre of gravity. The push needed to tip the body:', options: ['Increases', 'Decreases', 'Stays the same'], answer: 0, explain: 'Tipping needs W × distance to the edge = push × push height; a lower body has a lower push point, so it takes a bigger push.', setup: { crouch: 0, push: 0 }, reveal: { crouch: 70, push: 0 } },
      { question: 'On ice, a push from behind most likely:', options: ['Makes the feet slide before the body tips', 'Tips the body over', 'Does nothing'], answer: 0, explain: 'Friction can only reach μ × W; on ice μ is tiny, so the feet slide at a small push.', setup: { floor: 'dry', push: 40 }, reveal: { floor: 'ice', push: 40 } },
      { question: 'Pushed from the side, which stance resists best?', options: ['A wide stance', 'Feet together', 'They are the same'], answer: 0, explain: 'A wider base in the direction of the push puts the line of gravity further from the edge.', setup: { stance: 'together', pushDir: 'side', push: 0 }, reveal: { stance: 'wide', pushDir: 'side', push: 0 } },
    ] },
    [{ text: 'Stability increases with a lower centre of gravity, a larger base of support in the direction of the force, the line of gravity near the centre of the base, a greater mass and more friction between the feet and the floor.', sourceIds: ['hall2019', 'leveau2011'] },
      { text: 'Tipping about the edge of the base starts when the push times its height exceeds the weight times the horizontal distance from the line of gravity to that edge; sliding starts when the push exceeds the friction limit, the coefficient of friction times the weight. The friction coefficients are typical values.', sourceIds: ['hall2019'], status: 'illustrative' }]),
  patterns: ['\\b(factors?|principles?) (affecting|of|that affect|influencing|determining) (stability|balance)\\b', '\\b(stable|unstable|neutral) equilibrium\\b', '\\b(lower\\w*|height of) (the )?(centre|center) of gravity\\b', '\\bmore stable\\b'],
};
factors.play!.presets = [{ when: 'crouch|squat|lower\\w* (the )?(centre|center)', values: { crouch: 60 } }, { when: 'wide', values: { stance: 'wide' } }, { when: 'together|narrow', values: { stance: 'together' } }, { when: 'push\\w*|perturb\\w*', values: { push: 120 } }, { when: 'wet', values: { floor: 'wet' } }, { when: '\\bice\\b|icy', values: { floor: 'ice' } }, { when: 'sideways|lateral|from the side', values: { pushDir: 'side' } }];

const cop: Concept = {
  ...custom('centre-of-pressure', 'Centre of pressure and the force plate', 'Biomechanics · Stability and balance',
    ['centre of pressure', 'center of pressure', 'force plate', 'force platform', 'posturography', 'postural sway', 'sway path', 'romberg', 'stabilometry', 'quiet standing'],
    'kine-stability', { mode: 'cop' }, OBL,
    'Quiet standing on a force plate. The orange path is the centre of pressure, the green the centre of gravity over the floor, both drawn 8 times larger. Press Play to watch the sway.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      ch('cond', 'Condition', 'open', [['open', 'Eyes open, feet apart'], ['closed', 'Eyes closed'], ['foam', 'On foam, eyes closed'], ['together', 'Feet together']]),
      slider('time', 'Time', 10, 0, 30, ' s', undefined, 0.5), MASS],
    predict: [
      { question: 'In quiet standing, which moves further: the centre of pressure or the centre of gravity?', options: ['The centre of pressure', 'The centre of gravity', 'They move the same'], answer: 0, explain: 'The centre of pressure moves past the centre of gravity and back, to push it towards the middle: its path is larger (Winter 1995).', setup: { cond: 'open' }, reveal: { cond: 'open' } },
      { question: 'With the eyes closed, sway:', options: ['Increases', 'Decreases', 'Stays the same'], answer: 0, explain: 'Without vision, balance relies on the feet, joints and the inner ear, and sway grows (the Romberg comparison).', setup: { cond: 'open' }, reveal: { cond: 'closed' } },
    ] },
    [{ text: 'A force plate measures the ground reaction force and the point where it acts, the centre of pressure. In quiet standing the centre of pressure moves either side of the centre of gravity and further than it, which keeps the body, an inverted pendulum over the ankles, upright.', sourceIds: ['winter1995', 'winter'] },
      { text: 'Sway is larger with the eyes closed, on foam and in older adults. The sway sizes here are teaching values in the range of published posturography.', sourceIds: ['prieto1996'], status: 'illustrative' }]),
  patterns: ['\\b(centre|center) of pressure\\b', '\\bforce (plate|platform)s?\\b', '\\bpostural sway\\b', '\\bromberg\\b', '\\bsway (path|area|velocity)\\b'],
};
cop.play!.presets = [{ when: 'eyes closed|romberg', values: { cond: 'closed' } }, { when: 'foam', values: { cond: 'foam' } }, { when: 'feet together', values: { cond: 'together' } }];

const balanceSD: Concept = {
  ...custom('static-dynamic-balance', 'Static and dynamic balance', 'Biomechanics · Stability and balance',
    ['static balance', 'dynamic balance', 'functional reach', 'functional reach test', 'balance strategies', 'ankle strategy', 'hip strategy', 'stepping strategy', 'postural control', 'reactive balance'],
    'kine-stability', { mode: 'balance' }, SIDE,
    'Static balance holds the centre of gravity over a fixed base; dynamic balance controls it while it moves. Reach forwards, or push the body from behind and see which strategy saves it.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      ch('task', 'Task', 'reach', [['still', 'Quiet standing'], ['reach', 'Functional reach'], ['push', 'Pushed from behind']]),
      slider('amount', 'How far (reach) or how hard (push)', 0, 0, 100, '%')],
    predict: [
      { question: 'Reaching further forwards, the line of gravity moves:', options: ['Towards the toes', 'Towards the heels', 'It stays put'], answer: 0, explain: 'The arm and trunk move forwards, so the centre of gravity does too; the reach ends when it nears the front edge of the base.', setup: { task: 'reach', amount: 0 }, reveal: { task: 'reach', amount: 100 } },
      { question: 'A small push from behind is met first by:', options: ['The ankle strategy', 'The hip strategy', 'A step'], answer: 0, explain: 'Small, slow disturbances on a firm floor: the body sways as one piece about the ankles (Horak and Nashner).', setup: { task: 'push', amount: 0 }, reveal: { task: 'push', amount: 25 } },
      { question: 'A large push from behind is saved by:', options: ['A step', 'The ankle strategy', 'The hip strategy'], answer: 0, explain: 'When the centre of gravity would leave the base, only a new base under it, a step, saves the balance.', setup: { task: 'push', amount: 25 }, reveal: { task: 'push', amount: 95 } },
    ] },
    [{ text: 'Static balance keeps the centre of gravity over a fixed base of support; dynamic balance controls it while the body or the base moves. Small disturbances are met by the ankle strategy, larger or faster ones by the hip strategy, and a step when the centre of gravity would leave the base.', sourceIds: ['horak1986', 'winter1995'] },
      { text: 'Functional reach (the furthest forward reach with the arm at 90° without a step) under about 15 cm is linked to a higher risk of falls in older adults.', sourceIds: ['duncan1990'] }]),
  patterns: ['\\b(static|dynamic|reactive|anticipatory) (balance|postural)\\b', '\\b(ankle|hip|stepping|step) strateg(y|ies)\\b', '\\bfunctional reach\\b', '\\bbalance strateg(y|ies)\\b'],
};
balanceSD.play!.presets = [{ when: 'reach', values: { task: 'reach', amount: 70 } }, { when: 'ankle strateg', values: { task: 'push', amount: 25 } }, { when: 'hip strateg', values: { task: 'push', amount: 55 } }, { when: 'step\\w* strateg', values: { task: 'push', amount: 95 } }, { when: 'static balance|quiet standing', values: { task: 'still', amount: 0 } }];

const falls: Concept = {
  ...custom('falls-older-adults', 'Falls in older adults', 'Biomechanics · Stability and balance',
    ['falls in older adults', 'falls in the elderly', 'fall risk', 'risk of falls', 'risk of falling', 'falls prevention', 'fall prevention', 'fear of falling', 'elderly falls'],
    'kine-stability', { mode: 'falls' }, SIDE,
    'Lean forwards over the ankles. The calf muscles must hold the torque of body weight; the graph compares it with what young and older muscles can give quickly.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      ch('person', 'Person', 'older', [['young', 'Young adult'], ['older', 'Older adult'], ['stooped', 'Older adult, stooped']]),
      slider('lean', 'Forward lean', 0, 0, 12, '°'), MASS],
    predict: [
      { question: 'A young adult leaning 4° forwards can still pull back with the ankles. At the same lean, an older adult:', options: ['Needs a step: the torque is beyond what the ankles give quickly', 'Recovers just as easily', 'Recovers more easily'], answer: 0, explain: 'Older muscles are weaker and build torque more slowly (Thelen et al. 1996), so the lean they can recover with the ankles is smaller.', setup: { person: 'young', lean: 4 }, reveal: { person: 'older', lean: 4 } },
      { question: 'A stooped posture moves the centre of gravity:', options: ['Forwards, nearer the toes', 'Backwards', 'Nowhere'], answer: 0, explain: 'The flexed trunk and knees bring the centre of gravity forwards, so less lean is left before the edge of the base.', setup: { person: 'older', lean: 0 }, reveal: { person: 'stooped', lean: 0 } },
    ] },
    [{ text: 'About a third of people over 65 fall each year; the main risk factors include muscle weakness, gait and balance problems, previous falls, poor vision, several medicines and fear of falling.', sourceIds: ['rubenstein2006'] },
      { text: 'Older adults develop ankle torque more slowly and less fully than young adults, which limits recovery from a forward lean with the ankle muscles alone.', sourceIds: ['thelen1996'] },
      { text: 'The quick ankle torques (1.3 N·m per kg young, 0.85 older) are teaching values; the torque needed is body weight times the measured distance of the line of gravity in front of the ankles.', sourceIds: ['winter'], status: 'illustrative' }]),
  patterns: ['\\bfall\\w*\\b[^.]{0,30}\\b(older|elderly|aged|ageing|aging)\\b', '\\b(older|elderly)\\b[^.]{0,30}\\bfall\\w*\\b', '\\b(risk of|fear of) fall\\w*\\b', '\\bfalls? (risk|prevention)\\b'],
};
falls.play!.presets = [{ when: 'stoop|kyphos|hunched', values: { person: 'stooped' } }, { when: '\\byoung', values: { person: 'young' } }];

const aids: Concept = {
  ...custom('walking-aids', 'Walking aids and the base of support', 'Biomechanics · Stability and balance',
    ['walking aids', 'walking aid', 'walking stick', 'walking frame', 'zimmer frame', 'walker', 'quad cane', 'quadripod', 'crutches', 'axillary crutches', 'elbow crutches', 'gait aids', 'mobility aids', 'cane'],
    'kine-stability', { mode: 'aids' }, FRONT,
    'Each aid adds its tips to the base of support (blue) and takes part of the body weight off the legs.',
    { tier: 'real', tierNote: `${STAB_TIER} The aids are simple drawings.`, controls: [
      ch('aid', 'Aid', 'cane', [['none', 'None'], ['cane', 'Walking stick (cane)'], ['quad', 'Quad cane'], ['crutches', 'Two crutches'], ['frame', 'Walking frame']]),
      slider('share', 'Weight taken through the aid', 20, 0, 50, '%', 'Each aid has a usual limit; a stick takes the least.'), MASS],
    predict: [
      { question: 'Which aid enlarges the base of support most?', options: ['A walking frame', 'A walking stick', 'A quad cane'], answer: 0, explain: 'Its four tips surround the feet; read the areas in the numbers.', setup: { aid: 'cane' }, reveal: { aid: 'frame' } },
      { question: 'A walking stick is usually held in which hand?', options: ['The hand opposite the weak or painful leg', 'The hand on the same side', 'Either'], answer: 0, explain: 'It moves forwards with the weak leg and widens the base on the other side, and it reduces the work of the hip abductors of the weak leg.', setup: { aid: 'none' }, reveal: { aid: 'cane' } },
    ] },
    [{ text: 'Canes, crutches and walking frames improve balance by enlarging the base of support and by taking part of the body weight; frames give the most support, a single cane the least.', sourceIds: ['bateni2005'] },
      { text: 'A cane is held in the hand opposite the affected leg.', sourceIds: ['neumann', 'bateni2005'] }]),
  patterns: ['\\b(walking (aids?|sticks?|frames?)|zimmer|walkers?|quad(ripod)? canes?|crutch\\w*|canes?|gait aids?|mobility aids?)\\b'],
  // stage 57: cane wording about the hip abductors or the joint force opens the hip torque view
  avoid: ['\\b(abductor\\w*|joint (reaction|force)|torque|moment arm)\\b'],
};
aids.play!.presets = [{ when: 'cane|stick', values: { aid: 'cane' } }, { when: 'quad', values: { aid: 'quad' } }, { when: 'crutch', values: { aid: 'crutches' } }, { when: 'frame|walker|zimmer', values: { aid: 'frame' } }];

const fixation: Concept = {
  ...custom('fixation', 'Fixation: holding the pelvis in a leg raise', 'Kinesiology · Exercise',
    ['fixation', 'natural fixation', 'artificial fixation', 'manual fixation', 'stabilisation of the pelvis', 'stabilization of the pelvis', 'pelvic stabilisation', 'pelvic stabilization', 'active straight leg raise', 'fixator muscles', 'fixators'],
    'kine-limb', { mode: 'fix' }, FIX_CAM,
    'Lying on the back, raising the straight leg. Without fixation the hip flexors also pull the pelvis forwards and the low back arches; the abdominals or a strap hold it still.',
    { tier: 'real', tierNote: `${LIMB_TIER} The table and strap are drawings; the torque of the leg uses Winter's segment masses on the measured joint centres.`, controls: [
      ch('fix', 'Fixation', 'none', [['none', 'None'], ['natural', 'Natural (abdominal muscles)'], ['artificial', 'Artificial (strap or hands)']]),
      slider('lift', 'Leg raised from the table', 30, 0, 80, '°'), MASS],
    predict: [
      { question: 'Lifting a straight leg with weak abdominals and nothing holding the pelvis, the pelvis:', options: ['Tilts forwards and the low back arches', 'Tilts backwards', 'Stays still'], answer: 0, explain: 'Iliacus and rectus femoris pull on the pelvis as well as the thigh; unless the abdominals or a strap hold it, it tilts forwards (Neumann).', setup: { fix: 'artificial', lift: 0 }, reveal: { fix: 'none', lift: 30 } },
      { question: 'When is the torque of the leg\'s weight about the hip largest?', options: ['As the leg leaves the table', 'At 70°', 'It is the same throughout'], answer: 0, explain: 'The leg\'s centre of mass is then furthest from the hip horizontally; it shrinks as the leg rises towards vertical.', setup: { lift: 70 }, reveal: { lift: 2 } },
    ] },
    [{ text: 'Fixation holds one part of the body still so that movement happens where it is wanted: natural fixation by muscles (here the abdominals), artificial fixation by straps, apparatus or the therapist\'s hands.', sourceIds: ['gardiner1981'] },
      { text: 'Without abdominal stabilisation, contraction of the hip flexors in a leg raise tilts the pelvis anteriorly and increases the lumbar lordosis.', sourceIds: ['neumann'] },
      { text: 'The amounts of pelvic tilt are teaching values.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(natural|artificial|manual|double) fixation\\b', '\\bfixat(ion|ors?)\\b[^.]{0,40}\\b(pelvis|trunk|proximal|muscles?|segment)\\b', '\\b(stabili[sz]\\w*|fix\\w*)\\b[^.]{0,30}\\bpelvis\\b[^.]{0,40}\\b(leg rais\\w*|hip flex\\w*)\\b'],
  notFor: ['\\b(internal|external|fracture|screw|plate|surgical|orif|intramedullary)\\b[^.]{0,20}\\bfixation\\b', '\\bfixation\\b[^.]{0,25}\\b(fractures?|screws?|plates?|surgery|nails?)\\b'],
};
fixation.play!.presets = [{ when: 'natural|abdominal', values: { fix: 'natural' } }, { when: 'artificial|strap|manual|hands', values: { fix: 'artificial' } }];

const stroke: Concept = {
  ...custom('standing-after-stroke', 'Standing after stroke: weight bearing', 'Biomechanics · Stability and balance',
    ['standing after stroke', 'weight bearing after stroke', 'weight-bearing after stroke', 'hemiplegic standing', 'weight shift after stroke', 'standing balance after stroke', 'weight bearing asymmetry', 'weight-bearing asymmetry'],
    'kine-stability', { mode: 'stroke' }, FRONT,
    'Standing on two force plates after a right-sided stroke (the right leg is affected). Each plate shows the weight on that leg.',
    { tier: 'real', tierNote: STAB_TIER, controls: [
      slider('share', 'Weight on the affected (right) leg', 35, 15, 60, '%'),
      { id: 'knee', label: 'Affected knee locked back (hyperextended)', kind: 'toggle', default: false },
      { id: 'arm', label: 'Affected arm held flexed', kind: 'toggle', default: true },
      { id: 'cane', label: 'Quad cane in the left hand', kind: 'toggle', default: false }],
    predict: [
      { question: 'Standing after a right-sided stroke, most of the weight is usually on:', options: ['The left (unaffected) leg', 'The right (affected) leg', 'Both equally'], answer: 0, explain: 'People after stroke usually bear more weight on the unaffected leg; the centre of gravity shifts towards it.', setup: { share: 50 }, reveal: { share: 32 } },
      { question: 'Moving more weight onto the affected leg brings the centre of gravity:', options: ['Nearer the middle of the base: more room on both sides', 'Nearer the edge', 'Nowhere'], answer: 0, explain: 'Even weight bearing centres the line of gravity in the base, which is why weight-shift training is used.', setup: { share: 30 }, reveal: { share: 50 } },
    ] },
    [{ text: 'After stroke, people usually stand with more weight on the unaffected leg and sway more than healthy adults; weight-bearing on the affected leg relates to balance and walking.', sourceIds: ['eng2002'] },
      { text: 'Weight is split between the feet by the lever rule from the measured centre of gravity and the centres of the two soles.', sourceIds: ['winter'], status: 'illustrative' }]),
  patterns: ['\\b(stroke|hemipleg\\w*|hemipares\\w*)\\b[^.]{0,50}\\b(stand\\w*|weight[- ]bear\\w*|weight[- ]shift\\w*)\\b', '\\b(stand\\w*|weight[- ]bear\\w*)\\b[^.]{0,40}\\b(after|following) (a )?stroke\\b'],
  avoid: ['\\b(gait|walk\\w*|swing|circumduct\\w*)\\b'],
};
stroke.play!.presets = [{ when: 'knee[^.]{0,20}(hyperext\\w*|locks?|locked|recurvatum)|hyperext\\w*[^.]{0,20}knee', values: { knee: true } }, { when: 'equal|symmetr|even', values: { share: 50 } }, { when: 'cane|stick', values: { cane: true } }];

// ---------- stage 57: levers, pulleys, the pendulum, torque ----------

const LEVER_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius; the foot and lower leg). The elbow axis, the muscle attachments, the ankle centre, the metatarsal heads and the Achilles insertion are measured on these bones; the muscle origins at the shoulder and the hand are placed from standard proportions; segment masses are Winter\'s.';
const HIPT_TIER = 'Real bones (Z-Anatomy right hip bone and lower limb); the left half of the pelvis and the left leg are the right bones mirrored about the pubic symphysis. The distance to the midline and the abductor line and moment arm are measured on these bones; segment masses are Winter\'s; the hands and the cane are placed by the controls.';
const KNEET_TIER = 'Real bones (Z-Anatomy hip bone, femur, patella, tibia and fibula). The knee axis, the tibial tuberosity, the patella and the front of the femur are measured; the patella\'s glide (65% of the knee angle), the squat posture and the foot (a block) are teaching values; segment masses are Winter\'s.';
const PEND_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; the limb lengths are measured on the posed skeleton and the masses, centres and radii of gyration are Winter\'s. The table and the step are drawings.';
const LEVER_CAM = FORCE_CAM;
const HIPT_CAM = { position: [0.13, -0.12, 1.3] as [number, number, number], target: [0.13, -0.17, 0] as [number, number, number] };
const KNEE_SIT_CAM = { position: [-1.25, -0.08, 0.32] as [number, number, number], target: [0, -0.16, 0.3] as [number, number, number] };
const KNEE_CHAIN_CAM = { position: [-1.85, -0.22, 0.3] as [number, number, number], target: [0, -0.4, 0.22] as [number, number, number] };
const LEVER_CLAIMS = [
  { text: 'A lever is a rigid bar turning about an axis (fulcrum) under an effort and a load. First class: the axis lies between effort and load; second class: the load between axis and effort; third class: the effort between axis and load. Most limb muscles work as third-class levers.', sourceIds: ['neumann', 'leveau2011', 'hall2019'] },
  { text: 'Mechanical advantage is the effort (internal) moment arm divided by the load (external) moment arm. Below 1 the muscle needs more force than the load but moves it further and faster; above 1 it needs less force.', sourceIds: ['neumann', 'hall2019'] },
  { text: 'The elbow axis and the muscle attachments, the ankle centre, the first metatarsal head and the Achilles insertion are measured on these bones; the muscles\' origins at the shoulder and the hand are placed from standard proportions.', sourceIds: ['z-anatomy', 'winter'], status: 'illustrative' as const },
];

const leverClasses: Concept = {
  ...custom('lever-classes', 'Levers: the three classes', 'Biomechanics · Levers and torque',
    ['lever', 'levers', 'classes of lever', 'class of lever', 'first class lever', 'second class lever', 'third class lever', 'first order lever', 'second order lever', 'third order lever', 'fulcrum', 'lever system'],
    'kine-levers', { mode: 'classes', lever: 'third' }, LEVER_CAM,
    'Choose a class. The purple dot is the axis (fulcrum); red is the effort and its arm, dark grey the load and its arm. Third and first class are the real elbow, second class the real foot rising on the toes.',
    { tier: 'real', tierNote: LEVER_TIER, controls: [
      ch('lever', 'Lever', 'third', [['first', 'First class: triceps, arm overhead'], ['second', 'Second class: rising on the toes'], ['third', 'Third class: biceps, arm by the side']]),
      ELB, LOAD, slider('raise', 'Heel raised (second class)', 20, 0, 35, '°'), MASS],
    predict: [
      { question: 'Rising on the toes: the axis is at the metatarsal heads, the load at the ankle, the effort at the heel. Which class?', options: ['Second class', 'First class', 'Third class'], answer: 0, explain: 'The load lies between the axis and the effort, so the effort arm is longer than the load arm (mechanical advantage above 1).', setup: { lever: 'third' }, reveal: { lever: 'second' } },
      { question: 'Holding a weight with the biceps, the arm by the side, is a lever of which class?', options: ['Third class: the effort between the axis and the load', 'First class', 'Second class'], answer: 0, explain: 'The biceps inserts a few centimetres from the elbow, between the axis and the hand. Most limb muscles work like this.', setup: { lever: 'first' }, reveal: { lever: 'third' } },
      { question: 'With the arm overhead, the triceps extends the elbow against a weight in the hand. The axis lies:', options: ['Between the effort and the load (first class)', 'Beyond the load', 'Beyond the effort'], answer: 0, explain: 'The triceps pulls on the olecranon behind the elbow and the weight acts at the hand in front of it: effort, axis, load.', setup: { lever: 'third' }, reveal: { lever: 'first' } },
      { question: 'As the heel leaves the floor in a one-leg heel raise, the calf force is about:', options: ['Nearly twice body weight', 'Half body weight', 'Less than body weight'], answer: 0, explain: 'As a second-class lever it looks as if less than body weight is needed, but the load at the ankle is body weight plus the calf pull itself: calf force = W × load arm ÷ (effort arm − load arm), about 1.9 times body weight on these bones.', setup: { lever: 'second', raise: 20 }, reveal: { lever: 'second', raise: 2 } },
    ] },
    LEVER_CLAIMS),
  patterns: ['\\b(first|second|third)[- ](class|order)\\b', '\\bclass(es)? of levers?\\b', '\\blevers?\\b', '\\bfulcrum\\b'],
};
leverClasses.play!.presets = [{ when: 'first[- ](class|order)|triceps|seesaw|see-saw|nodding', values: { lever: 'first' } }, { when: 'second[- ](class|order)|toes|tip-?toe|heel raise|wheelbarrow', values: { lever: 'second' } }, { when: 'third[- ](class|order)|biceps', values: { lever: 'third' } }];

const mechAdv: Concept = {
  ...custom('mechanical-advantage', 'Mechanical advantage', 'Biomechanics · Levers and torque',
    ['mechanical advantage', 'mechanical disadvantage', 'force arm', 'resistance arm', 'effort arm', 'load arm', 'lever arm', 'moment arm', 'speed advantage', 'range of motion advantage'],
    'kine-levers', { mode: 'ma', dist: 32 }, LEVER_CAM,
    'The real elbow at the side, holding a load. Move the load along the forearm: the load arm changes, the effort arm does not, and so does the mechanical advantage.',
    { tier: 'real', tierNote: LEVER_TIER, controls: [slider('dist', 'Load from the elbow', 32, 4, 36, ' cm', 'About 32 cm is the hand.'), MUSCLE, ELB, LOAD, MASS],
    predict: [
      { question: 'Holding a weight in the hand with the biceps, the mechanical advantage is:', options: ['Well below 1', 'About 1', 'Above 1'], answer: 0, explain: 'The biceps acts about 4–5 cm from the axis and the hand is about 30 cm away: the muscle force is many times the load, but the hand moves further and faster.', setup: { dist: 32 }, reveal: { dist: 32 } },
      { question: 'Moving the load from the hand to the middle of the forearm makes the effort needed:', options: ['Smaller', 'Larger', 'No different'], answer: 0, explain: 'The load arm is shorter, so the load\'s torque and the force the muscle needs both fall (mechanical advantage rises).', setup: { dist: 32 }, reveal: { dist: 16 } },
      { question: 'Which flexor has the larger mechanical advantage at 90°: biceps or brachioradialis?', options: ['Brachioradialis', 'Biceps', 'They are equal'], answer: 0, explain: 'The brachioradialis inserts near the wrist, far from the axis, so its effort arm is longer; it gains force and loses speed.', setup: { muscle: 'biceps' }, reveal: { muscle: 'brachioradialis' } },
    ] },
    LEVER_CLAIMS),
  patterns: ['\\bmechanical (dis)?advantage\\b', '\\b(force|effort|resistance|load) arms?\\b', '\\b(speed|range) advantage\\b'],
};
mechAdv.play!.presets = [{ when: 'brachioradialis', values: { muscle: 'brachioradialis' } }];

const curl: Concept = {
  ...custom('biceps-curl-torque', 'Torque in a biceps curl', 'Biomechanics · Levers and torque',
    ['torque', 'moment of force', 'moment of a force', 'turning effect', 'biceps curl', 'preacher curl', 'external torque', 'internal torque', 'resistance torque', 'torque curve'],
    'kine-levers', { mode: 'curl', flex: 90 }, LEVER_CAM,
    'Torque is the force times its perpendicular distance from the axis. Bend the elbow: the dumbbell\'s distance from the axis, and so its torque, changes. Move the upper arm and the hardest point moves.',
    { tier: 'real', tierNote: LEVER_TIER, controls: [ELB, ch('armpos', 'Upper arm', 'side', [['side', 'By the side (standing)'], ['preacher', 'On a preacher bench (45° forwards)'], ['forward', 'Held forwards, horizontal']]), { ...LOAD, default: 5 }, MASS],
    predict: [
      { question: 'Standing curl, arm by the side: where is the dumbbell\'s torque largest?', options: ['With the elbow at about 90°', 'With the elbow straight', 'At full flexion'], answer: 0, explain: 'The forearm is horizontal, so the dumbbell\'s line of action is furthest from the elbow axis.', setup: { flex: 20, armpos: 'side' }, reveal: { flex: 90, armpos: 'side' } },
      { question: 'On a preacher bench (upper arm 45° forwards), the hardest point moves:', options: ['Earlier in the curl, nearer 45° of elbow flexion', 'Later, near full flexion', 'It does not move'], answer: 0, explain: 'The forearm is horizontal at about 45° of elbow flexion, so the torque peaks there.', setup: { flex: 45, armpos: 'side' }, reveal: { flex: 45, armpos: 'preacher' } },
      { question: 'At full flexion in a standing curl, the dumbbell\'s torque is:', options: ['Small: its line passes close to the elbow', 'At its largest', 'The same as at 90°'], answer: 0, explain: 'The weight hangs almost under the elbow, so its perpendicular distance from the axis is short.', setup: { flex: 90, armpos: 'side' }, reveal: { flex: 140, armpos: 'side' } },
    ] },
    [{ text: 'Torque (moment) is the product of a force and its perpendicular distance from the axis; the external torque of a weight is largest when the limb segment is horizontal. Changing the position of the body changes where in the range the resistance is greatest.', sourceIds: ['neumann', 'hall2019', 'leveau2011'] },
      FORCE_CLAIMS[2]]),
  patterns: ['\\btorques?\\b', '\\bmoments? of (a )?force\\b', '\\bturning (effect|force)\\b', '\\b(biceps|preacher|arm) curls?\\b'],
  avoid: ['\\b(hip|knee|squat|leg|ankle|cane)\\b'],
};
curl.play!.presets = [{ when: 'preacher', values: { armpos: 'preacher' } }, { when: 'spider|arm (held )?forward|horizontal arm', values: { armpos: 'forward' } }, { when: 'straight|full extension', values: { flex: 5 } }, { when: 'full flexion|top of', values: { flex: 135 } }];

const hipTorque: Concept = {
  ...custom('hip-abductor-torque', 'Hip abductor torque in one-leg stance', 'Biomechanics · Levers and torque',
    ['hip abductor torque', 'hip abductor force', 'hip joint reaction force', 'hip joint force', 'hip torque', 'abductor moment arm', 'cane in the opposite hand', 'contralateral cane', 'hip joint protection', 'carrying a load', 'pauwels'],
    'kine-hip-torque', {}, HIPT_CAM,
    'Standing on the right leg, seen from the front. The pelvis is a seesaw on the right femoral head (blue): the weight above the hip (purple) acts far from it, the abductors (red) close to it, so they pull with about twice body weight. Add a cane, a bag or a lean, or weaken the abductors.',
    { tier: 'real', tierNote: HIPT_TIER, controls: [
      slider('cane', 'Push on a cane in the left hand', 0, 0, 30, '% of body weight', undefined, 1),
      slider('caneDist', 'Cane from the midline', 30, 15, 45, ' cm'),
      slider('load', 'Load carried in a hand', 0, 0, 20, ' kg', undefined, 1),
      ch('hand', 'Hand carrying the load', 'left', [['left', 'Left (opposite the stance hip)'], ['right', 'Right (same side as the stance hip)']]),
      slider('lean', 'Lean the trunk over the stance hip', 0, 0, 12, ' cm', 'Moves the centre of the weight towards the stance hip, as in a compensated Trendelenburg gait.'),
      slider('armAdj', 'Change in the abductor lever arm', 0, -20, 20, ' mm', 'For example a smaller neck-shaft angle (coxa vara) or a larger offset after hip replacement lengthens it.'),
      { id: 'weak', label: 'Weak right hip abductors', kind: 'toggle', default: false, help: 'They can give at most half body weight; the pelvis drops on the lifted side when that is not enough.' },
      MASS],
    predict: [
      { question: 'Standing on one leg, the hip abductor force is about:', options: ['Twice body weight', 'Half body weight', 'Equal to body weight'], answer: 0, explain: 'The weight above the hip acts about twice as far from the hip as the abductors, so the muscles must pull about twice as hard; the joint reaction is larger still. Read the measured arms.', setup: { cane: 0, load: 0, lean: 0, armAdj: 0 }, reveal: { cane: 0, load: 0, lean: 0, armAdj: 0 } },
      { question: 'Pushing down with 15% of body weight on a cane in the left hand, the right abductor force:', options: ['Falls by more than half', 'Falls a little', 'Rises'], answer: 0, explain: 'The cane acts far from the stance hip (about 38 cm here against the abductors\' 4.6 cm), so a small push gives a large torque that does much of the abductors\' work; the joint reaction falls too.', setup: { cane: 0, load: 0 }, reveal: { cane: 15, load: 0 } },
      { question: 'Carrying a 10 kg bag, which hand is easier on a painful right hip (standing on the right leg)?', options: ['The right hand (same side)', 'The left hand (opposite side)', 'It makes no difference'], answer: 0, explain: 'A load outside the stance hip turns the pelvis the same way as the abductors; on the far side it adds to the weight\'s torque.', setup: { load: 10, hand: 'left', cane: 0 }, reveal: { load: 10, hand: 'right', cane: 0 } },
      { question: 'With weak right abductors, standing on the right leg, the pelvis:', options: ['Drops on the lifted (left) side', 'Rises on the lifted side', 'Stays level'], answer: 0, explain: 'The weight turns the pelvis down on the lifted side; the weak abductors cannot balance that turning effect, so the seesaw tips (the Trendelenburg sign). A cane in the left hand or a lean over the right hip restores the balance.', setup: { weak: false, cane: 0, load: 0, lean: 0 }, reveal: { weak: true, cane: 0, load: 0, lean: 0 } },
      { question: 'If the abductor lever arm is 15 mm shorter (for example coxa valga), the joint reaction force:', options: ['Rises', 'Falls', 'Is unchanged'], answer: 0, explain: 'A shorter lever arm needs more muscle force for the same torque, and most of the joint force comes from the muscles.', setup: { armAdj: 0, cane: 0, load: 0 }, reveal: { armAdj: -15, cane: 0, load: 0 } },
    ] },
    [{ text: 'In single-leg stance the hip abductors balance the torque of the weight above the hip. Their moment arm is about half that of the weight, so their force is about twice body weight and the hip joint reaction force about two and a half to three times body weight.', sourceIds: ['neumann', 'winter'] },
      { text: 'A cane in the opposite hand, a load carried on the same side, or a lean of the trunk over the stance hip reduces the abductor force and the joint reaction force; a load in the opposite hand increases them.', sourceIds: ['neumann1989', 'neumann'] },
      { text: 'The weight above the hip is body weight less the stance leg (16.1% of body mass); its centre lies medial to the midline because the swing leg hangs on the far side. The distances to the midline and the abductor line are measured on these bones.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bhip abductor (muscle )?(force|torque|moment)s?\\b', '\\babductor (muscle )?(force|torque|moment arm)\\b', '\\bhip (joint )?(reaction|contact|compress\\w*) forces?\\b', '\\bhip torque\\b', '\\b(canes?|sticks?)\\b[^.]{0,40}\\b(opposite|contralateral)\\b[^.]{0,40}\\b(hip|abductor\\w*)\\b', '\\b(canes?|sticks?)\\b[^.]{0,60}\\b(abductor\\w*|joint (reaction|force)|torque)\\b', '\\bcarr(y|ying|ied)\\b[^.]{0,40}\\b(load|bag|suitcase|weight)\\b[^.]{0,60}\\bhip\\b', '\\bhip joint protection\\b'],
};
hipTorque.play!.presets = [{ when: 'cane|stick', values: { cane: 15 } }, { when: 'same[- ]side|ipsilateral', values: { load: 10, hand: 'right' } }, { when: '(load|bag|suitcase)[^.]{0,30}(opposite|contralateral)', values: { load: 10, hand: 'left' } }, { when: 'lean\\w*|lurch', values: { lean: 8 } }, { when: 'trendelenburg|weak\\w*|paralys\\w*|superior gluteal', values: { weak: true } }, { when: 'coxa valga', values: { armAdj: -12 } }, { when: 'coxa vara|offset', values: { armAdj: 10 } }];

const kneeExt: Concept = {
  ...custom('knee-extension-torque', 'Knee extension torque with a cuff weight', 'Biomechanics · Levers and torque',
    ['knee extension torque', 'quadriceps torque', 'quadriceps strengthening', 'cuff weight', 'ankle weight', 'knee extension exercise', 'sitting knee extension', 'quadriceps exercise', 'quads exercise'],
    'kine-knee-torque', { mode: 'extension', flex: 30 }, KNEE_SIT_CAM,
    'Sitting with the thigh supported, a cuff weight at the ankle. Straighten the knee: the weight moves away from the knee axis horizontally, so its torque, and the pull the quadriceps must give, rise.',
    { tier: 'real', tierNote: KNEET_TIER, controls: [slider('flex', 'Knee flexion', 30, 0, 90, '°', '0° is straight; 90° is hanging over the edge.'), slider('cuff', 'Cuff weight at the ankle', 3, 0, 10, ' kg', undefined, 0.5), MASS],
    predict: [
      { question: 'Sitting knee extension with a cuff weight: where is the torque largest?', options: ['With the knee straight', 'With the knee bent to 90°', 'In the middle of the range'], answer: 0, explain: 'The leg is horizontal at full extension, so the weight is furthest from the knee axis horizontally.', setup: { flex: 60 }, reveal: { flex: 0 } },
      { question: 'With the knee bent to 90° (the leg hanging), the cuff weight\'s torque about the knee is:', options: ['Almost zero', 'At its largest', 'Half of its largest'], answer: 0, explain: 'The weight hangs nearly under the knee, so its line of action passes close to the axis.', setup: { flex: 30 }, reveal: { flex: 90 } },
    ] },
    [{ text: 'With the thigh supported, the external torque of the leg and a cuff weight about the knee is each weight times its horizontal distance from the knee axis, largest at full extension and least with the leg hanging.', sourceIds: ['neumann', 'leveau2011'] },
      { text: 'Shank 4.65% and foot 1.45% of body mass, the shank\'s centre 43.3% of its length from the knee (Winter). The knee axis and the patellar tendon are measured on these bones.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(cuff|ankle) weights?\\b', '\\bknee extension (torque|moment|exercise|against)\\b', '\\b(sitting|seated) knee extension\\b', '\\bquadriceps (torque|strength\\w*|exercise)\\b'],
};

const patellaPulley: Concept = {
  ...custom('pulley-patella', 'Pulleys in the body: the patella', 'Biomechanics · Levers and torque',
    ['pulley', 'pulleys', 'anatomical pulley', 'patella as a pulley', 'patellectomy', 'function of the patella', 'extensor moment arm', 'anatomical pulleys', 'fixed pulley'],
    'kine-knee-torque', { mode: 'pulley', flex: 30, patella: true }, KNEE_SIT_CAM,
    'The patella holds the patellar tendon away from the knee axis. Switch it off: the tendon lies on the femur (amber is where it was), the moment arm shortens and the quadriceps must pull harder for the same torque.',
    { tier: 'real', tierNote: KNEET_TIER, controls: [{ id: 'patella', label: 'Patella in place', kind: 'toggle', default: true }, slider('flex', 'Knee flexion', 30, 0, 90, '°'), slider('cuff', 'Cuff weight at the ankle', 3, 0, 10, ' kg', undefined, 0.5), MASS],
    predict: [
      { question: 'After the patella is removed, extending the knee against the same weight needs:', options: ['More quadriceps force', 'Less quadriceps force', 'The same force'], answer: 0, explain: 'Without the patella the tendon runs closer to the axis: a shorter moment arm needs a larger force for the same torque.', setup: { patella: true, flex: 20 }, reveal: { patella: false, flex: 20 } },
      { question: 'An anatomical pulley such as the patella mainly:', options: ['Changes the direction of pull and holds the tendon further from the axis', 'Adds force to the muscle', 'Shortens the muscle'], answer: 0, explain: 'A pulley gives no extra force by itself; it changes the line of pull, which here lengthens the moment arm.', setup: { patella: false }, reveal: { patella: true } },
    ] },
    [{ text: 'A pulley changes the direction of a force; anatomical pulleys include the patella, the lateral malleolus and cuboid for the peroneal tendons, and the trochlea for the superior oblique. The patella displaces the quadriceps tendon from the knee axis and lengthens its moment arm.', sourceIds: ['neumann', 'leveau2011'] },
      { text: 'After patellectomy the extensor moment arm is shorter and more quadriceps force is needed for the same torque (Kaufer found about 15–30% more).', sourceIds: ['kaufer1971'] },
      { text: 'The tendon line without the patella is the line from the tibial tuberosity that just clears the front of the femur on these bones; the patella\'s glide on the femur is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpulleys?\\b', '\\bpatellectom\\w+\\b', '\\b(function|role) of the patella\\b', '\\bpatella\\b[^.]{0,40}\\b(moment arm|lever arm|mechanical advantage)\\b'],
};

const chains: Concept = {
  ...custom('open-closed-chain', 'Open and closed kinetic chain exercise', 'Biomechanics · Levers and torque',
    ['open kinetic chain', 'closed kinetic chain', 'open chain exercise', 'closed chain exercise', 'kinetic chain', 'okc', 'ckc', 'squat versus knee extension', 'leg press', 'weight-bearing exercise', 'non-weight-bearing exercise'],
    'kine-knee-torque', { mode: 'chain', chain: 'open', flex: 30 }, KNEE_CHAIN_CAM,
    'Open chain: sitting knee extension, the foot free. Closed chain: a squat, the foot fixed on the floor. The graph shows the knee torque across the range for both.',
    { tier: 'real', tierNote: KNEET_TIER, controls: [
      ch('chain', 'Exercise', 'open', [['open', 'Open chain: sitting knee extension'], ['closed', 'Closed chain: squat']]),
      slider('flex', 'Knee flexion', 30, 0, 90, '°'), slider('cuff', 'Cuff weight (open chain)', 3, 0, 10, ' kg', undefined, 0.5), MASS],
    predict: [
      { question: 'In a squat, the knee torque is largest:', options: ['In deep flexion', 'Near full extension', 'It is the same throughout'], answer: 0, explain: 'As the knees bend they move forwards of the feet, so the ground reaction passes further behind the knee.', setup: { chain: 'closed', flex: 10 }, reveal: { chain: 'closed', flex: 90 } },
      { question: 'In sitting knee extension with a cuff weight, the torque is largest:', options: ['Near full extension', 'In deep flexion', 'It is the same throughout'], answer: 0, explain: 'The opposite of the squat: the leg is horizontal at full extension.', setup: { chain: 'open', flex: 90 }, reveal: { chain: 'open', flex: 0 } },
      { question: 'Which is a closed kinetic chain exercise?', options: ['A squat or leg press: the foot fixed', 'Sitting knee extension: the foot free', 'Kicking a ball'], answer: 0, explain: 'In a closed chain the far end is fixed, so the hip, knee and ankle move together; in an open chain the far end moves freely.', setup: { chain: 'open' }, reveal: { chain: 'closed' } },
    ] },
    [{ text: 'In an open kinetic chain the distal segment moves freely; in a closed chain it is fixed and the joints move together. The knee torque in sitting knee extension is largest near extension, where the patellar tendon also draws the tibia forwards; in a squat or leg press it is largest in deep flexion.', sourceIds: ['escamilla1998', 'wilk1996', 'neumann'] },
      { text: 'Patellofemoral load follows the same pattern, so knee extension in the last 30° and squats beyond about 60° load the patellofemoral joint most.', sourceIds: ['steinkamp1993'] },
      { text: 'In the squat each foot carries half the body weight under a centre of gravity taken over the middle of the foot; the shank and pelvis tilts are teaching values.', sourceIds: ['winter'], status: 'illustrative' }]),
  patterns: ['\\b(open|closed)[- ](kinetic[- ])?chain\\b[^.]{0,50}\\b(exercis\\w*|torque|moment|load\\w*|squat\\w*|leg press|strength\\w*|rehab\\w*|resist\\w*)\\b', '\\b(exercis\\w*|squat\\w*|leg press)\\b[^.]{0,50}\\b(open|closed)[- ](kinetic[- ])?chain\\b', '\\bkinetic chain\\b', '\\b(okc|ckc)\\b'],
  avoid: ['\\b(roll\\w*|slid\\w+|glid\\w+)\\b'], // roll and slide wording stays with the knee joint view
};
chains.play!.presets = [{ when: 'closed|squat|leg press|weight[- ]bearing', values: { chain: 'closed', flex: 60 } }, { when: 'open|sitting|seated|non[- ]weight', values: { chain: 'open' } }];

const pendulum: Concept = {
  ...custom('pendulum', 'Pendulum and pendular exercise', 'Biomechanics · Levers and torque',
    ['pendulum', 'pendular exercise', 'pendular exercises', 'pendulum exercise', 'codman exercise', "codman's exercise", 'codman pendulum', 'pendular swing', 'free swinging exercise', 'leg swing'],
    'kine-pendulum', { limb: 'arm' }, SIDE,
    'Press Play: the limb swings at its own natural rate, set by its length and mass. Bend the elbow or knee, or add a weight, and read the period.',
    { tier: 'real', tierNote: PEND_TIER, controls: [
      ch('limb', 'Limb', 'arm', [['arm', 'Arm: pendular (Codman) exercise'], ['leg', 'Leg: free swing from the hip']]),
      slider('amp', 'Swing', 20, 0, 40, '°'), slider('bend', 'Elbow or knee bend', 0, 0, 90, '°'), slider('load', 'Weight in the hand or at the ankle', 0, 0, 5, ' kg', undefined, 0.5), MASS],
    predict: [
      { question: 'Bending the knee while the leg swings makes the swing:', options: ['Faster: a shorter pendulum', 'Slower', 'No different'], answer: 0, explain: 'Bending brings mass nearer the hip, so the moment of inertia falls more than the gravity torque: the period shortens. This is why the knee bends in the swing of walking.', setup: { limb: 'leg', bend: 0 }, reveal: { limb: 'leg', bend: 70 } },
      { question: 'In pendular exercise, a 1 kg weight in the hand mainly:', options: ['Adds traction on the shoulder; the swing rate changes little', 'Makes the arm swing much faster', 'Makes the arm swing much slower'], answer: 0, explain: 'The weight adds both to the inertia and to the gravity torque, so the period changes little; it does add to the pull along the arm.', setup: { limb: 'arm', load: 0 }, reveal: { limb: 'arm', load: 1 } },
      { question: 'A longer pendulum swings:', options: ['More slowly', 'Faster', 'At the same rate'], answer: 0, explain: 'T = 2π √(L ÷ g): the period grows with the square root of the length.', setup: { limb: 'arm' }, reveal: { limb: 'leg' } },
    ] },
    [{ text: 'A pendulum swings with a period set by its length (simple pendulum, T = 2π √(L/g)) or, for a limb, by its moment of inertia and the distance of its centre of mass from the axis (physical pendulum); bending a limb shortens the period.', sourceIds: ['hall2019', 'leveau2011', 'winter'] },
      { text: 'In pendular (Codman) exercises the trunk is bent forwards and the relaxed arm swings under gravity, which gives gentle traction and movement at the shoulder with little muscle work.', sourceIds: ['codman1934', 'gardiner1981'] },
      { text: 'Limb lengths are measured on the posed skeleton; masses, centres and radii of gyration are Winter\'s.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpendul\\w+\\b', "\\bcodman'?s?\\b", '\\bfree(ly)? swing\\w*\\b'],
};
pendulum.play!.presets = [{ when: '\\bleg\\b|swing phase|hip', values: { limb: 'leg' } }, { when: 'arm|shoulder|codman', values: { limb: 'arm' } }, { when: 'weight|dumbbell|load', values: { load: 1 } }, { when: 'knee (bend|flex)|bent knee|bent elbow', values: { bend: 70 } }];

// ---------- stage 58: lifting, the discs, school bags, the workstation ----------

const LIFT_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. Segment masses are Winter\'s; L5/S1 is estimated from the bones; the back extensors act 5 cm behind the disc (McGill). The postures, the bag\'s position and the neck-load table are teaching values; the box, bag, chair, desk and screen are drawings.';
const DISC_TIER = 'Real bones and discs (Z-Anatomy L3 to the sacrum). The pressures are measured values from a living person (Wilke et al. 1999, L4-L5); the lumbar angle for each position is a teaching value.';
const DESK_CAM = { position: [-2.3, 1.0, 0.5] as [number, number, number], target: [0, 0.72, 0.25] as [number, number, number] };
const BAG_CAM = { position: [-2.1, 1.3, -1.9] as [number, number, number], target: [0, 0.95, 0] as [number, number, number] };
const LIFT_CAM = { position: [-2.8, 0.8, 0.45] as [number, number, number], target: [0, 0.6, 0.25] as [number, number, number] };

const lifting: Concept = {
  ...custom('lifting-technique', 'Lifting: stoop or squat', 'Biomechanics · Lifting and ergonomics',
    ['lifting technique', 'manual handling', 'stoop lift', 'squat lift', 'stoop or squat', 'lifting with bent knees', 'safe lifting', 'back care', 'l5/s1 compression', 'disc compression', 'niosh'],
    'kine-lifting', { mode: 'lift' }, LIFT_CAM,
    'Lifting a box from the floor, seen from the side. The weight of everything above L5/S1 and the box turn the trunk forwards; the back extensors, close behind the disc, must hold it, so the disc is pressed hard. Try a stoop and a squat, and move the box away.',
    { tier: 'real', tierNote: LIFT_TIER, controls: [
      ch('method', 'Method', 'stoop', [['stoop', 'Stoop: knees straight'], ['squat', 'Squat: knees bent']]),
      slider('progress', 'Point of the lift', 0, 0, 100, '%', '0% is the box on the floor; 100% is upright.'),
      slider('boxKg', 'Box', 15, 0, 40, ' kg'),
      slider('reach', 'Box held further away', 0, 0, 40, ' cm'), MASS],
    predict: [
      { question: 'Where in the lift is the load on the L5/S1 disc greatest?', options: ['At the start, with the box on the floor', 'Half way up', 'Standing upright'], answer: 0, explain: 'The trunk and box are furthest in front of the spine at the start, so the torque the back muscles must hold is largest.', setup: { progress: 100, reach: 0 }, reveal: { progress: 0, reach: 0 } },
      { question: 'Holding the same box 30 cm further from the body makes the disc compression:', options: ['Much larger', 'A little larger', 'No different'], answer: 0, explain: 'The box\'s moment arm about L5/S1 grows, and the back extensors work at only about 5 cm: every centimetre of reach costs many newtons of muscle force.', setup: { reach: 0, progress: 30 }, reveal: { reach: 30, progress: 30 } },
      { question: 'A box too big to pass between the knees, lifted with a squat instead of a stoop: the disc load is:', options: ['About the same, or higher', 'Much lower', 'Zero'], answer: 0, explain: 'In the squat the box must be held in front of the knees, further from the spine. Reviews find squatting is not clearly better unless the load is kept close (van Dieën et al. 1999).', setup: { method: 'stoop', progress: 0, reach: 0 }, reveal: { method: 'squat', progress: 0, reach: 0 } },
    ] },
    [{ text: 'In lifting, the torque about L5/S1 of the upper body and the load is balanced mainly by the back extensors, which act only about 5 cm behind the disc, so disc compression is several times the weight lifted. The horizontal distance of the load from the spine is the main factor; squatting is not clearly better than stooping unless the load is kept close.', sourceIds: ['mcgill2016', 'vandieen1999'] },
      { text: 'NIOSH set 3400 N of L5/S1 compression as an action limit and 6400 N as a maximum.', sourceIds: ['waters1993'] },
      { text: 'The skeleton is posed through each lift; L5/S1 compression is a static estimate from Winter\'s segment masses and a 5 cm extensor moment arm.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(stoop|squat)\\w*\\b[^.]{0,40}\\blift\\w*\\b', '\\blift\\w*\\b[^.]{0,60}\\b(stoop\\w*|bent knees|knees bent|straight back|rounded back|technique|from the floor)\\b', '\\bmanual handling\\b', '\\b(l5[/-]s1|lumbosacral)\\b[^.]{0,40}\\b(compress\\w*|load|force)\\b', '\\bniosh\\b'],
  avoid: ['\\b(intra)?disc(al)? pressure\\b|\\bmpa\\b'], // measured pressures open the disc pressure view
};
lifting.play!.presets = [{ when: 'stoop|straight knees|rounded', values: { method: 'stoop' } }, { when: 'squat|bent knees|knees bent|bend\\w* (your |the )?knees', values: { method: 'squat' } }, { when: 'away from|far from|arm.s length|reach', values: { reach: 30 } }, { when: 'close to', values: { reach: 0 } }];

const discLoad: Concept = {
  ...custom('disc-load-positions', 'Disc pressure in daily positions', 'Biomechanics · Lifting and ergonomics',
    ['intradiscal pressure', 'disc pressure', 'disc load', 'nachemson', 'load on the disc', 'spinal load', 'disc pressure sitting', 'disc pressure lying'],
    'kine-lumbar', { mode: 'load', pos: 'standing' }, { position: [-0.38, 0.0, 0.05] as [number, number, number], target: [0, -0.03, 0.01] as [number, number, number] },
    'The real lower lumbar spine and discs. Choose a position or task: the pressure measured in the L4-L5 disc of a living person is shown, and the spine takes the shape of that position.',
    { tier: 'real', tierNote: DISC_TIER, controls: [
      ch('pos', 'Position or task', 'standing', Object.entries(DISC_LOAD).map(([k, v]) => [k, v.label] as [string, string]))],
    predict: [
      { question: 'In which position is the pressure in the lumbar disc lowest?', options: ['Lying down', 'Sitting relaxed', 'Standing'], answer: 0, explain: 'Lying on the back: about 0.1 MPa, a fifth of standing.', setup: { pos: 'standing' }, reveal: { pos: 'supine' } },
      { question: 'Compared with standing relaxed, sitting relaxed without a back rest measured:', options: ['About the same, slightly lower', 'Twice as high', 'Ten times as high'], answer: 0, explain: 'Wilke et al. measured 0.46 MPa sitting against 0.5 MPa standing; Nachemson\'s older figures put sitting about 40% higher. Bending forwards in sitting raises it to 0.83 MPa.', setup: { pos: 'standing' }, reveal: { pos: 'sit' } },
      { question: 'Lifting 20 kg with a rounded back against lifting it with bent knees:', options: ['The rounded back gives the higher pressure', 'Bent knees give the higher pressure', 'They are the same'], answer: 0, explain: '2.3 MPa against 1.7 MPa; holding the load close to the body gave 1.1 MPa.', setup: { pos: 'lift-knees' }, reveal: { pos: 'lift-round' } },
    ] },
    [{ text: 'Pressure in the L4-L5 nucleus measured in a living volunteer: lying 0.1 MPa, standing relaxed 0.5 MPa, sitting relaxed 0.46 MPa, standing bent forwards 1.1 MPa, sitting bent fully forwards 0.83 MPa, lifting 20 kg with a rounded back 2.3 MPa, with bent knees 1.7 MPa, close to the body 1.1 MPa.', sourceIds: ['wilke1999'] },
      { text: 'The lumbar angles shown for each position are teaching values; the vertebrae and discs are Z-Anatomy models.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(intra)?disc(al)? (pressure|load\\w*)\\b', '\\bnachemson\\b', '\\b(pressure|load) (on|in) the (lumbar )?discs?\\b'],
};
discLoad.play!.presets = [{ when: 'lying|supine|bed', values: { pos: 'supine' } }, { when: 'slouch|armchair', values: { pos: 'slouch' } }, { when: 'sitting|seated', values: { pos: 'sit' } }, { when: 'bend\\w* forward|flex\\w* forward|stooping', values: { pos: 'stand-flex' } }, { when: 'lift\\w*', values: { pos: 'lift-round' } }];

const schoolBag: Concept = {
  ...custom('school-bag', 'School bag load', 'Biomechanics · Lifting and ergonomics',
    ['school bag', 'schoolbag', 'backpack', 'back pack', 'rucksack', 'satchel', 'bag weight', 'carrying a bag', 'one strap'],
    'kine-lifting', { mode: 'bag' }, BAG_CAM,
    'A bag on the back moves the centre of gravity backwards, so the body leans forwards to keep it over the feet; on one shoulder it also leans sideways. The lean is found on the skeleton for each bag.',
    { tier: 'real', tierNote: LIFT_TIER, controls: [
      slider('bagPct', 'Bag (% of body weight)', 15, 0, 30, '%'),
      ch('straps', 'Carried on', 'both', [['both', 'Both shoulders'], ['one', 'The right shoulder only']]), MASS],
    predict: [
      { question: 'A heavier bag on both shoulders makes the body:', options: ['Lean further forwards', 'Lean backwards', 'Stay upright'], answer: 0, explain: 'The bag pulls the centre of gravity behind the feet; leaning forwards brings it back over them, and the back and neck muscles work harder.', setup: { bagPct: 5, straps: 'both' }, reveal: { bagPct: 25, straps: 'both' } },
      { question: 'Carried on the right shoulder only, the trunk leans:', options: ['To the left, away from the bag', 'To the right, towards the bag', 'Not at all'], answer: 0, explain: 'The body leans away from the load to keep the centre of gravity over the feet, and the strap shoulder is hitched up.', setup: { straps: 'both', bagPct: 15 }, reveal: { straps: 'one', bagPct: 15 } },
    ] },
    [{ text: 'Heavier backpacks increase forward trunk lean and change posture; limits of about 10% (and no more than 15%) of body weight are commonly advised for children, with both straps used.', sourceIds: ['brackley2004'] },
      { text: 'The lean is found by moving the trunk until the centre of gravity (Winter\'s segments plus the bag) returns to where it is without the bag; the bag sits 12 cm behind the thoracic spine (teaching value). An adult skeleton is shown.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(school ?bags?|back ?packs?|rucksacks?|satchels?)\\b'],
};
schoolBag.play!.presets = [{ when: 'one (shoulder|strap)|single strap|over one', values: { straps: 'one' } }];

const workstation: Concept = {
  ...custom('workstation-ergonomics', 'Workstation ergonomics', 'Biomechanics · Lifting and ergonomics',
    ['workstation', 'work station', 'office ergonomics', 'computer workstation', 'desk posture', 'sitting posture', 'ergonomics', 'screen height', 'monitor height', 'chair height', 'desk height', 'text neck', 'forward head at the computer'],
    'kine-lifting', { mode: 'desk' }, DESK_CAM,
    'Sitting at a computer, from the side. Change the chair, desk and screen heights: the knee, elbow and neck angles follow, with the usual guides beside them.',
    { tier: 'real', tierNote: LIFT_TIER, controls: [
      slider('seatH', 'Seat height', 40, 30, 70, ' cm'), slider('deskH', 'Desk height', 68, 55, 95, ' cm'),
      slider('screenH', 'Screen middle, relative to the usual', 0, -35, 20, ' cm', '0 puts the middle of the screen 16 cm below eye level.'),
      { id: 'slump', label: 'Slumped', kind: 'toggle', default: false }],
    predict: [
      { question: 'A laptop screen low on the desk (30 cm lower) makes the neck:', options: ['Bend forwards, loading it more', 'Bend backwards', 'Stay as it is'], answer: 0, explain: 'The eyes look down only about 15° comfortably; beyond that the head bends forwards, and the load on the neck rises steeply.', setup: { screenH: 0 }, reveal: { screenH: -30 } },
      { question: 'A seat raised to 58 cm (for a person of this size):', options: ['The feet leave the floor: use a footrest', 'The knees rise above the hips', 'Nothing changes'], answer: 0, explain: 'The lower leg cannot reach the floor; the seat edge presses under the thighs.', setup: { seatH: 40 }, reveal: { seatH: 58 } },
      { question: 'The desk is 10 cm above elbow height. What happens at the shoulders?', options: ['They shrug or the arms lift to reach the keyboard', 'They relax', 'Nothing'], answer: 0, explain: 'Raise the seat (with a footrest) or lower the desk so the forearms are about level.', setup: { deskH: 68 }, reveal: { deskH: 80 } },
    ] },
    [{ text: 'At a computer: feet flat with knees about level with the hips, elbows about 90° with the forearms level at the keyboard, the top of the screen at or slightly below eye level and 50–70 cm away, the back supported.', sourceIds: ['osha-work'] },
      { text: 'Bending the head forwards raises the effective load on the cervical spine steeply (in one model from about 5 kg upright to 27 kg at 60°).', sourceIds: ['hansraj2014'] },
      { text: 'Sitting slumped or bending forwards raises the pressure in the lumbar discs (sitting relaxed 0.46 MPa, bent fully forwards 0.83 MPa).', sourceIds: ['wilke1999'] }]),
  patterns: ['\\b(work ?stations?|ergonomic\\w*)\\b', '\\b(screen|monitor|chair|seat|desk|keyboard)\\b[^.]{0,30}\\b(height|level|position)\\b', '\\btext neck\\b', '\\bsitting posture\\b'],
};
workstation.play!.presets = [{ when: 'laptop|low screen|looking down', values: { screenH: -30 } }, { when: 'slump\\w*|slouch\\w*', values: { slump: true } }, { when: 'feet (do not|don.t) reach|footrest|seat too high', values: { seatH: 58 } }];

/** Stage 56: the centre of gravity view moves to the stability builder, with the stance and the direction of lean. */
function upgradeCog(c: Concept): Concept {
  c.layers.anatomy!.assets = [{ kind: 'procedural', key: 'kine-stability', params: { mode: 'cog' } }];
  c.layers.anatomy!.caption = 'Lean the body as one piece over the ankles, forwards, backwards or sideways, in different stances. The line of gravity turns red when it leaves the base of support (blue, measured on the soles).';
  const p = c.play!;
  p.tier = 'real';
  p.tierNote = STAB_TIER;
  p.controls = [
    ch('stance', 'Stance', 'normal', STANCES),
    ch('dir', 'Direction of lean', 'forward', [['forward', 'Forwards'], ['back', 'Backwards'], ['side', 'To the right']]),
    ...p.controls.filter((k) => k.id !== 'mass'),
    ...BUILD, // stage 63b: height, mass and the outline; a higher BMI moves the centre of gravity forward
  ];
  p.predict = [...(p.predict ?? []), { question: 'Standing heel to toe instead of feet apart, a sideways lean of 4° makes the body:', options: ['Tip over: the base is narrow sideways', 'More stable', 'No different'], answer: 0, explain: 'In tandem stance the base is long but narrow, so the line of gravity reaches the side edge after only a small lean.', setup: { stance: 'normal', dir: 'side', lean: 4, problem: false }, reveal: { stance: 'tandem', dir: 'side', lean: 4 } }];
  p.presets = [{ when: 'feet together|narrow', values: { stance: 'together' } }, { when: 'wide', values: { stance: 'wide' } }, { when: 'tandem|heel[- ]to[- ]toe', values: { stance: 'tandem' } }, { when: 'one leg|single[- ]leg', values: { stance: 'one-leg' } }, { when: 'backwards?', values: { dir: 'back' } }, { when: 'sideways|to the side|lateral', values: { dir: 'side' } }, { when: 'stoop', values: { problem: true } }];
  c.patterns = ['\\b(centre|center) of (gravity|mass)\\b', '\\bline of gravity\\b', '\\bbase of support\\b'];
  // walking-aid wording opens the walking aids view, which shows the same base of support with the aid's tips
  c.avoid = ['\\b(walking (aids?|frames?|sticks?)|zimmer|walkers?|canes?|crutch\\w*)\\b'];
  c.claims.push({ id: 'c3', layer: 'anatomy', text: 'The base of support is measured on the soles of this skeleton in each stance; the centre of gravity is about 55% of height above the floor in standing.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' });
  return c;
}

// ---------- stage 58b: apparatus and tissues ----------
// Springs, bands, stretching tissue, friction, work, momentum: mostly drawings (Simplified model). The band and weight
// resistance curve uses the real elbow (kine-levers, mode resist); moment of inertia uses the real leg (kine-pendulum).

const APP_TIER = 'A drawing to show the idea clearly. The formulas are exact; the tissue and surface values are teaching values within published ranges.';
const APP_CAM = { position: [0, 0.02, 0.85] as [number, number, number], target: [0, 0.01, 0] as [number, number, number] };
const RESIST_CAM = { position: [-1.6, -0.2, 0.25] as [number, number, number], target: [0, -0.28, 0.12] as [number, number, number] };

// the ankle sprain view steps aside for sentences about the stress-strain curve of the ligament
sprain.avoid = [...(sprain.avoid ?? []), '\\b(elastic limit|plastic (region|range|deformation)|stress[- ]strain|toe region|yield point|micro-?failure)\\b'];

const resistance: Concept = {
  ...custom('resistance-curve', 'Weights and elastic bands: where the exercise is hardest', 'Biomechanics · Apparatus and resistance',
    ['elastic band', 'resistance band', 'theraband', 'thera-band', 'exercise band', 'elastic resistance', 'resistance curve', 'free weights', 'dumbbell or band', 'weights and bands'],
    'kine-levers', { mode: 'resist', resist: 'band', flex: 90 }, RESIST_CAM,
    'The real elbow doing a biceps curl. Choose a dumbbell or an elastic band fixed under the foot, and bend the elbow: the graph shows how hard each one is at every angle.',
    { tier: 'real', tierNote: LEVER_TIER + ' The band is a drawing; its pull grows in step with its stretch.', controls: [
      ch('resist', 'Resistance', 'band', [['band', 'Elastic band under the foot'], ['weight', 'Dumbbell in the hand']]), ELB,
      slider('bandN', 'Band strength (its pull when stretched to double length)', 25, 5, 80, ' N', 'Bands of different colours are stronger or weaker.'),
      { ...LOAD, label: 'Dumbbell', default: 2 }, MASS],
    predict: [
      { question: 'With a dumbbell, where in a standing biceps curl is the exercise hardest?', options: ['With the forearm horizontal (about 90°)', 'At the start, arm straight', 'At the very top'], answer: 0, explain: 'The weight pulls straight down, so its distance from the elbow, and its torque, is largest when the forearm is horizontal.', setup: { resist: 'weight', flex: 20 }, reveal: { resist: 'weight', flex: 90 } },
      { question: 'With an elastic band fixed under the foot, the curl gets hardest:', options: ['Later in the movement, as the band stretches', 'At the very start', 'It is the same all the way'], answer: 0, explain: 'The band pulls harder the more it is stretched, so its torque keeps rising past the middle of the movement and peaks later than a dumbbell\'s.', setup: { resist: 'band', flex: 20 }, reveal: { resist: 'band', flex: 120 } },
      { question: 'A stronger (stiffer) band at the same elbow angle makes the biceps force:', options: ['Larger', 'Smaller', 'No different'], answer: 0, explain: 'Pull = band strength × stretch; more pull at the same distance from the elbow means more torque for the biceps to hold.', setup: { resist: 'band', bandN: 15, flex: 90 }, reveal: { resist: 'band', bandN: 50, flex: 90 } },
    ] },
    [{ text: 'An elastic band\'s pull rises roughly in proportion to how far it is stretched, so its resistance through a movement differs from a free weight, whose pull is constant and straight down; where each is hardest depends on the joint angle and the line of pull.', sourceIds: ['simoneau2001', 'hall2019', 'leveau2011'] },
      { text: 'The band is drawn fixed under the foot, just taut with the elbow straight, 40 cm below the hand (teaching values); the elbow is the real Z-Anatomy elbow with the stage 57 lever rig.', sourceIds: ['z-anatomy', 'winter'], status: 'illustrative' }]),
  patterns: ['\\b(elastic|resistance|exercise|thera-?)\\s?bands?\\b', '\\btheraband\\b', '\\belastic resistance\\b', '\\bresistance curve\\b', '\\b(dumbbells?|free weights?)\\b[^.]{0,60}(thera-?bands?|\\bbands?\\b|\\belastic\\w*)[^.]{0,30}', '(thera-?bands?|\\belastic bands?)\\b[^.]{0,60}\\b(dumbbells?|free weights?)\\b[^.]{0,30}'],
};
resistance.play!.presets = [{ when: 'band|elastic|theraband', values: { resist: 'band' } }, { when: '^(?!.*band).*\\b(dumbbell|free weight)', values: { resist: 'weight' } }];

const springs: Concept = {
  ...custom('springs-series-parallel', 'Springs in series and in parallel', 'Biomechanics · Apparatus and resistance',
    ['springs in series', 'springs in parallel', 'series and parallel springs', 'spring stiffness', 'hooke\'s law', 'hookes law', 'spring constant', 'springs'],
    'kine-apparatus', { mode: 'springs' }, APP_CAM,
    'Two springs carrying a weight. Hang them one below the other (series) or side by side (parallel), change their stiffness and the weight, and read the stretch.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      ch('arrange', 'Arrangement', 'series', [['series', 'In series (one below the other)'], ['parallel', 'In parallel (side by side)']]),
      slider('k1', 'Blue spring stiffness', 10, 2, 40, ' N/cm'), slider('k2', 'Orange spring stiffness', 10, 2, 40, ' N/cm'),
      slider('kg', 'Weight', 5, 0, 10, ' kg', undefined, 0.5)],
    predict: [
      { question: 'Two identical springs side by side (parallel) compared with one spring alone are:', options: ['Twice as stiff: half the stretch', 'Half as stiff: twice the stretch', 'The same'], answer: 0, explain: 'In parallel the stiffnesses add: k = k₁ + k₂. Each spring carries half the weight.', setup: { arrange: 'series', k1: 10, k2: 10 }, reveal: { arrange: 'parallel', k1: 10, k2: 10 } },
      { question: 'The same two springs hung one below the other (series) stretch:', options: ['Twice as far as one spring', 'Half as far', 'The same as one spring'], answer: 0, explain: 'In series each spring carries the whole weight and both stretch, so the total stretch adds up: 1 ÷ k = 1 ÷ k₁ + 1 ÷ k₂.', setup: { arrange: 'parallel', k1: 10, k2: 10 }, reveal: { arrange: 'series', k1: 10, k2: 10 } },
    ] },
    [{ text: 'A spring stretches in proportion to the force on it (Hooke\'s law, F = k x). Springs side by side (parallel) share the load and their stiffnesses add; springs end to end (series) each carry the whole load, and the combined stiffness is smaller than either.', sourceIds: ['hall2019', 'leveau2011'] },
      { text: 'The same rules describe exercise springs and elastic bands used together, and tissues that act in series (muscle and tendon) or in parallel (fibres side by side).', sourceIds: ['nordin2012'], status: 'illustrative' }]),
  patterns: ['\\bsprings?\\b[^.]{0,30}\\b(series|parallel)\\b', '\\b(series|parallel)\\b[^.]{0,30}\\bsprings?\\b', "\\bhooke'?s law\\b", '\\bspring (constant|stiffness)\\b'],
};
springs.play!.presets = [{ when: 'parallel|side by side', values: { arrange: 'parallel' } }, { when: 'series|end to end|one below', values: { arrange: 'series' } }];

const stressStrain: Concept = {
  ...custom('stress-strain', 'Stretching a tendon or ligament: the stress-strain curve', 'Biomechanics · Tissue mechanics',
    ['stress strain', 'stress-strain', 'stress strain curve', 'toe region', 'elastic region', 'plastic region', 'yield point', 'ultimate tensile strength', 'tensile strength', 'tissue stiffness', 'young\'s modulus', 'elastic limit'],
    'kine-apparatus', { mode: 'stress' }, APP_CAM,
    'A strip of tendon or ligament being pulled. Increase the stretch: watch the wavy fibres straighten, then stretch, then start to tear, and follow the point along the curve.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      ch('tissue', 'Tissue', 'tendon', [['tendon', 'Tendon'], ['ligament', 'Ligament']]),
      slider('strain', 'Stretch (strain)', 3, 0, 15, '%', 'How much longer than its resting length, as a percentage.', 0.5)],
    predict: [
      { question: 'At the very start of the stretch, why does a little force stretch the tendon easily?', options: ['The wavy (crimped) fibres are only straightening', 'The fibres are tearing', 'The tendon is at its strongest'], answer: 0, explain: 'This is the toe region: the collagen fibres are wavy at rest and first straighten out, so the tissue is less stiff.', setup: { strain: 0.5 }, reveal: { strain: 1.5 } },
      { question: 'Stretched past the elastic limit and then let go, the tissue:', options: ['Stays longer than before: some fibres have torn', 'Returns exactly to its length', 'Becomes shorter'], answer: 0, explain: 'Beyond the linear region fibres start to fail (micro-failure); the change is permanent, as in a sprain.', setup: { strain: 3 }, reveal: { strain: 7 } },
    ] },
    [{ text: 'Loaded in tension, tendons and ligaments show a toe region (the crimped collagen fibres straighten), a linear region where they behave elastically, then progressive micro-failure and complete failure. Daily activities use the toe and early linear regions.', sourceIds: ['butler1978', 'nordin2012'] },
      { text: 'Stress = force ÷ cross-sectional area; strain = change in length ÷ resting length. The strain limits and stiffness shown are teaching values within published ranges, and the stretch is drawn three times larger than real.', sourceIds: ['butler1978', 'nordin2012'], status: 'illustrative' }]),
  patterns: ['\\bstress[- ]strain\\b', '\\btoe region\\b', '\\b(elastic|plastic) (region|range|deformation|limit)\\b', '\\b(ultimate )?tensile strength\\b', '\\byield point\\b', "\\byoung'?s modulus\\b"],
};
stressStrain.play!.presets = [{ when: 'ligament', values: { tissue: 'ligament' } }, { when: 'toe region|crimp', values: { strain: 1 } }, { when: 'plastic|yield|sprain|micro-?failure', values: { strain: 7 } }, { when: 'rupture|failure|tear', values: { strain: 9.5 } }];

const creepRelax: Concept = {
  ...custom('creep-relaxation', 'Creep and stress relaxation', 'Biomechanics · Tissue mechanics',
    ['creep', 'stress relaxation', 'viscoelastic', 'viscoelasticity', 'prolonged stretch', 'sustained stretch', 'low load prolonged stretch', 'serial casting'],
    'kine-apparatus', { mode: 'creep' }, APP_CAM,
    'Tissues are viscoelastic: they respond to time as well as force. Hang a weight on the tissue (creep) or hold it at a fixed length (stress relaxation) and move the time slider.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      ch('test', 'Test', 'creep', [['creep', 'Creep: same load, length keeps increasing'], ['relax', 'Stress relaxation: same length, force falls']]),
      slider('time', 'Time', 5, 0, 30, ' min', undefined, 0.5)],
    predict: [
      { question: 'A constant load hangs on a ligament for 20 minutes. Its length:', options: ['Keeps increasing slowly', 'Stays exactly the same', 'Shortens'], answer: 0, explain: 'This is creep: under a constant load a viscoelastic tissue keeps lengthening, quickly at first and then more slowly.', setup: { test: 'creep', time: 0 }, reveal: { test: 'creep', time: 20 } },
      { question: 'A stretch is held at the same position. The force needed to hold it:', options: ['Falls over time', 'Rises over time', 'Stays the same'], answer: 0, explain: 'This is stress relaxation: at a fixed length the tissue\'s tension falls, which is why a held stretch gets easier.', setup: { test: 'relax', time: 0 }, reveal: { test: 'relax', time: 20 } },
    ] },
    [{ text: 'Viscoelastic tissues creep (lengthen over time under a constant load) and show stress relaxation (their force falls over time at a constant length); prolonged low-load stretching, splinting and serial casting use these properties.', sourceIds: ['nordin2012', 'kisner2018'] },
      { text: 'After prolonged flexed postures the posterior spinal ligaments creep and take time to recover, which is a reason to move before lifting after long sitting.', sourceIds: ['mcgill2016'] },
      { text: 'The time course drawn (a 5 minute time constant) is a teaching value.', sourceIds: ['nordin2012'], status: 'illustrative' }]),
  patterns: ['\\bcreep\\w*\\b', '\\bstress relaxation\\b', '\\bviscoelastic\\w*\\b', '\\b(prolonged|sustained|low[- ]load) (stretch\\w*|load\\w*)\\b', '\\bserial cast\\w*\\b'],
};
creepRelax.play!.presets = [{ when: 'relax\\w*|held at|fixed length|splint|cast', values: { test: 'relax' } }, { when: 'creep|constant load', values: { test: 'creep' } }];

const recoil: Concept = {
  ...custom('tendon-recoil', 'Tendon recoil: the Achilles tendon as a spring', 'Biomechanics · Tissue mechanics',
    ['tendon recoil', 'elastic recoil', 'elastic energy', 'stored elastic energy', 'achilles spring', 'stretch shortening cycle', 'stretch-shortening cycle', 'plyometric', 'plyometrics', 'hysteresis'],
    'kine-apparatus', { mode: 'recoil' }, APP_CAM,
    'In hopping or running the Achilles tendon is stretched on landing and springs back at push-off. Move through the hop and change the force and the tendon\'s stiffness: read the energy stored and returned.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      slider('phase', 'Point of the hop', 50, 0, 100, '%', '0 is touch-down, 50 the deepest point, 100 push-off.'),
      slider('timesBW', 'Peak tendon force', 5, 1, 9, ' × body weight', 'Hopping and running load the Achilles tendon to several times body weight.', 0.5),
      slider('stiff', 'Tendon stiffness', 200, 80, 400, ' N/mm', undefined, 10), MASS],
    predict: [
      { question: 'A stiffer tendon carrying the same force stores:', options: ['Less energy: it stretches less', 'More energy', 'The same energy'], answer: 0, explain: 'Energy stored = ½ × force × stretch, and a stiffer tendon stretches less for the same force.', setup: { stiff: 120, phase: 50 }, reveal: { stiff: 350, phase: 50 } },
      { question: 'Of the energy stored on landing, the tendon gives back at push-off:', options: ['Most of it, about 90%', 'About half', 'None of it'], answer: 0, explain: 'Tendon is very springy: most of the stored energy returns, and only a little is lost as heat (the gap between the loading and unloading lines).', setup: { phase: 30 }, reveal: { phase: 80 } },
    ] },
    [{ text: 'Tendons such as the Achilles store elastic energy when stretched in landing and return most of it in push-off, so the muscle can work nearly isometrically and hopping and running cost less energy.', sourceIds: ['alexander1977', 'nordin2012'] },
      { text: 'Energy stored = ½ × force × stretch for a linear spring. The peak forces, stiffness and a return of about 90% are teaching values within published ranges; the drawing exaggerates the stretch six times.', sourceIds: ['alexander1977', 'hall2019'], status: 'illustrative' }]),
  patterns: ['\\b(tendon|elastic) recoil\\b', '\\b(stored |store\\w* )?elastic (strain )?energy\\b', '\\bstretch[- ]shortening\\b', '\\bplyometric\\w*\\b', '\\bhysteresis\\b'],
};

const frictionC: Concept = {
  ...custom('friction', 'Friction: slipping and sliding boards', 'Biomechanics · Forces',
    ['friction', 'coefficient of friction', 'static friction', 'kinetic friction', 'sliding friction', 'slipping', 'slip and fall', 'sliding board', 'transfer board', 'slippery floor'],
    'kine-apparatus', { mode: 'friction' }, APP_CAM,
    'Push a block (think of a person on a sliding board, or a foot on the floor). Change the surface, the weight and the push: it stays still until the push beats the most friction the surfaces can give, then it slides.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      ch('surface', 'Surfaces', 'dry', Object.entries({ dry: 'Rubber sole on a dry floor', wet: 'Rubber sole on a wet tiled floor', socks: 'Socks on a polished floor', board: 'Sliding (transfer) board' })),
      slider('mass', 'Mass', 70, 10, 120, ' kg', undefined, 5), slider('push', 'Push', 300, 0, 900, ' N', undefined, 10)],
    predict: [
      { question: 'With the same push, a person on a wet tiled floor compared with a dry floor is:', options: ['More likely to slip: less friction', 'Less likely to slip', 'Just as likely'], answer: 0, explain: 'Water lowers the coefficient of friction, so the most friction the floor can give falls below the forces of walking.', setup: { surface: 'dry', push: 300 }, reveal: { surface: 'wet', push: 300 } },
      { question: 'A heavier patient on the same sliding board needs:', options: ['A bigger push to start sliding', 'A smaller push', 'The same push'], answer: 0, explain: 'Friction = coefficient × the normal force, and the normal force is the weight: more weight, more friction.', setup: { surface: 'board', mass: 50, push: 120 }, reveal: { surface: 'board', mass: 100, push: 120 } },
    ] },
    [{ text: 'Friction opposes sliding and equals the coefficient of friction times the normal force; the static coefficient (before sliding starts) is larger than the sliding (kinetic) one.', sourceIds: ['hall2019', 'leveau2011'] },
      { text: 'The coefficients shown are teaching values; real values depend on the materials, wear and contamination of the surfaces.', sourceIds: ['hall2019'], status: 'illustrative' }]),
  patterns: ['\\bfriction\\w*\\b', '\\b(sliding|transfer) boards?\\b', '\\bslipp\\w+ (floor|surface)s?\\b', '\\bslip(s|ped|ping)? and fall\\w*\\b'],
};
frictionC.play!.presets = [{ when: 'wet|water|spill', values: { surface: 'wet' } }, { when: 'sock|polished', values: { surface: 'socks' } }, { when: 'sliding board|transfer board|board', values: { surface: 'board', push: 150 } }];

const workEnergy: Concept = {
  ...custom('work-energy-power', 'Work, energy and power in lifting', 'Biomechanics · Motion and energy',
    ['work', 'mechanical work', 'energy', 'potential energy', 'kinetic energy', 'power', 'joules', 'watts', 'work and power', 'work energy power', 'stair climbing power'],
    'kine-apparatus', { mode: 'work' }, APP_CAM,
    'Lift a weight through a height. The work done is the weight times the height; doing the same work faster needs more power.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      slider('lift', 'Weight lifted', 10, 1, 40, ' kg'), slider('height', 'Height', 100, 10, 200, ' cm', undefined, 5), slider('secs', 'Time taken', 2, 0.5, 5, ' s', undefined, 0.25)],
    predict: [
      { question: 'Lifting the same weight to the same height in half the time needs:', options: ['The same work but twice the power', 'Twice the work', 'Half the work'], answer: 0, explain: 'Work = weight × height does not depend on time; power = work ÷ time does.', setup: { secs: 2 }, reveal: { secs: 1 } },
      { question: 'Lifting the weight twice as high takes:', options: ['Twice the work', 'Four times the work', 'The same work'], answer: 0, explain: 'Work = force × distance: double the height, double the work (and the potential energy gained).', setup: { height: 50 }, reveal: { height: 100 } },
    ] },
    [{ text: 'Mechanical work is force times the distance moved in the direction of the force; lifting a weight m through a height h does work m g h, stored as potential energy. Power is the rate of doing work (work ÷ time).', sourceIds: ['hall2019', 'winter'] }]),
  patterns: ['\\b(mechanical )?work\\b[^.]{0,30}\\b(energy|power|joules?)\\b', '\\b(potential|kinetic) energy\\b', '\\bpower\\b[^.]{0,30}\\b(watts?|work|stairs?|lift\\w*)\\b', '\\bjoules?\\b'],
};

const momentumC: Concept = {
  ...custom('momentum-impulse', 'Momentum and impulse: landing softly', 'Biomechanics · Motion and energy',
    ['momentum', 'impulse', 'impulse momentum', 'impact force', 'landing', 'soft landing', 'landing from a jump', 'drop landing', 'shock absorption'],
    'kine-apparatus', { mode: 'momentum' }, APP_CAM,
    'A body lands from a drop. Its momentum must be brought to zero: the impulse is the same however it lands, but sinking further (bending the knees) spreads it over a longer time and lowers the force.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      slider('drop', 'Drop height', 40, 10, 100, ' cm', undefined, 5), slider('give', 'How far the body sinks on landing', 10, 1, 40, ' cm', 'Bending the hips, knees and ankles.'), MASS],
    predict: [
      { question: 'Landing with bent knees instead of stiff legs, the impulse needed to stop is:', options: ['The same, but spread over a longer time', 'Smaller', 'Larger'], answer: 0, explain: 'Impulse = change in momentum, fixed by the mass and landing speed. A longer stopping time means a smaller average force.', setup: { give: 2 }, reveal: { give: 25 } },
      { question: 'Doubling the drop height makes the landing speed:', options: ['About 1.4 times larger', 'Twice as large', 'Four times as large'], answer: 0, explain: 'v = √(2 g h): speed grows with the square root of the height.', setup: { drop: 30 }, reveal: { drop: 60 } },
    ] },
    [{ text: 'Momentum is mass times velocity; the impulse (force × time) needed to stop a body equals its momentum, so increasing the stopping time, by bending the joints on landing, reduces the average impact force.', sourceIds: ['hall2019', 'winter'] },
      { text: 'The body is drawn as a block on a spring; the force-time curves are drawn as smooth pulses with equal areas.', sourceIds: ['hall2019'], status: 'illustrative' }]),
  patterns: ['\\bmomentum\\b', '\\bimpulse\\b', '\\b(soft|stiff|drop) landings?\\b', '\\bland(ing)? from (a )?(jump|height|drop)\\b', '\\bimpact forces?\\b'],
  avoid: ['\\bmedicine ball\\b|\\bcatch\\w*\\b|\\bthrow\\w*\\b'],
};

const medBall: Concept = {
  ...custom('medicine-ball', 'Medicine ball: catching and throwing', 'Biomechanics · Motion and energy',
    ['medicine ball', 'med ball', 'catching a ball', 'chest pass', 'ball throw', 'throw and catch', 'soft hands'],
    'kine-apparatus', { mode: 'ball' }, APP_CAM,
    'Catch or throw a medicine ball. In catching, letting the hands give spreads the stopping over a longer distance and time; in throwing, a longer push gives the ball more speed.',
    { tier: 'simplified', tierNote: APP_TIER, controls: [
      ch('action', 'Action', 'catch', [['catch', 'Catching'], ['throw', 'Throwing (chest pass)']]),
      slider('ballKg', 'Ball', 3, 1, 5, ' kg', undefined, 0.5), slider('speed', 'Ball speed (catching)', 6, 2, 12, ' m/s', undefined, 0.5),
      slider('give', 'Hands give (catching)', 10, 1, 60, ' cm'), slider('push', 'Arm push (throwing)', 300, 50, 800, ' N', undefined, 10),
      slider('armPush', 'Length of the push (throwing)', 50, 10, 90, ' cm', undefined, 5)],
    predict: [
      { question: 'Catching with hands that move back 30 cm instead of 5 cm, the force on the hands is:', options: ['About six times smaller', 'Six times larger', 'The same'], answer: 0, explain: 'Average force = kinetic energy ÷ the distance the hands give: six times the distance, a sixth of the force.', setup: { action: 'catch', give: 5 }, reveal: { action: 'catch', give: 30 } },
      { question: 'Throwing with the same arm force but a longer push, the ball leaves:', options: ['Faster', 'Slower', 'At the same speed'], answer: 0, explain: 'Work = force × distance becomes the ball\'s kinetic energy (½ m v²): a longer push gives more energy and more speed.', setup: { action: 'throw', armPush: 30 }, reveal: { action: 'throw', armPush: 80 } },
    ] },
    [{ text: 'Catching stops the ball\'s momentum; moving the hands back with the ball increases the stopping time and distance and so reduces the average force. In throwing, the work done by the push becomes the ball\'s kinetic energy.', sourceIds: ['hall2019'] },
      { text: 'The ball and hands are drawn; the push is taken as a constant force (a simplification).', sourceIds: ['hall2019'], status: 'illustrative' }]),
  patterns: ['\\bmed(icine)? ball\\b', '\\bchest pass\\b', '\\bsoft hands\\b', '\\bcatch\\w*\\b[^.]{0,30}\\bball\\b'],
};
medBall.play!.presets = [{ when: 'throw|pass|toss', values: { action: 'throw' } }, { when: 'catch', values: { action: 'catch' } }];

const inertia: Concept = {
  ...custom('moment-of-inertia', 'Moment of inertia: why a bent limb swings faster', 'Biomechanics · Motion and energy',
    ['moment of inertia', 'rotational inertia', 'inertia', 'radius of gyration', 'angular momentum', 'mass distribution'],
    'kine-pendulum', { limb: 'leg' }, SIDE,
    'The real leg hanging from the hip. Bend the knee or add an ankle weight and read the moment of inertia: the further the mass is from the hip, the harder the leg is to swing.',
    { tier: 'real', tierNote: PEND_TIER, controls: [
      ch('limb', 'Limb', 'leg', [['leg', 'Leg: swinging from the hip'], ['arm', 'Arm: swinging from the shoulder']]),
      slider('bend', 'Knee or elbow bend', 0, 0, 90, '°'), slider('load', 'Weight at the ankle or in the hand', 0, 0, 5, ' kg', undefined, 0.5), slider('amp', 'Swing', 20, 0, 40, '°'), MASS],
    predict: [
      { question: 'Bending the knee makes the leg\'s moment of inertia about the hip:', options: ['Smaller: the mass is nearer the hip', 'Larger', 'No different'], answer: 0, explain: 'Moment of inertia = Σ mass × (distance from the axis)²: bringing the foot nearer the hip lowers it, so the leg is easier to swing.', setup: { limb: 'leg', bend: 0 }, reveal: { limb: 'leg', bend: 80 } },
      { question: 'A 2 kg ankle weight, compared with the same weight at the knee, adds:', options: ['Much more inertia', 'Less inertia', 'The same inertia'], answer: 0, explain: 'Distance counts squared: the ankle is about twice as far from the hip as the knee, so the same mass adds about four times the inertia.', setup: { limb: 'leg', load: 0 }, reveal: { limb: 'leg', load: 2 } },
    ] },
    [{ text: 'A body\'s moment of inertia about an axis is the sum of each mass times the square of its distance from the axis; bending a limb brings mass nearer the axis, lowers its moment of inertia, and makes it quicker to swing, as the knee does in the swing phase of walking.', sourceIds: ['hall2019', 'winter'] },
      { text: 'Limb lengths are measured on the posed skeleton; segment masses and radii of gyration are Winter\'s.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(moment of|rotational) inertia\\b', '\\bradius of gyration\\b', '\\bangular momentum\\b'],
};
inertia.play!.presets = [{ when: 'arm|shoulder', values: { limb: 'arm' } }, { when: 'bent|bend|flex', values: { bend: 80 } }, { when: 'ankle weight|weight', values: { load: 2 } }];

// ---------------------------------------------------------------------------------------------------------------
// Stage 59: muscle mechanics (Biomechanics), and muscle teamwork and control (Kinesiology)
// ---------------------------------------------------------------------------------------------------------------
const MUSC_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius). The elbow axis, the biceps insertion and its moment arm at every angle are measured on these bones; the muscle\'s length change comes from that moment arm. The biceps origin is beyond the model; the strengths, the best fibre length (13 cm at 90°) and the fastest fibre speed are teaching values.';
const LIMBM_TIER = 'Real bones (Z-Anatomy hip bone, femur, patella, tibia and fibula). The ischial tuberosity, the anterior inferior iliac spine, the top of the patella and the knee axis are found on these bones, and the muscle lengths are measured between them; the best fibre lengths (Ward et al. 2009) and the path behind the knee are teaching values.';
const HEEL_TIER = 'Real bones (Z-Anatomy lower tibia and fibula and every bone of the foot). The ankle centre, the first metatarsal head and the calcaneal tuberosity are measured; the step and the calf are drawings.';
const ACT_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. Joint moments use Winter\'s segment masses on the posed skeleton (a slow, static estimate); the strengths per kilogram and the postures are teaching values, and the activity is an estimate, not a recording.';
const DRAW_TIER = 'A drawing to show the idea clearly. The formulas are exact; the muscle sizes and numbers are teaching values within published ranges.';
const MUSC_CAM = { position: [-0.62, 0.02, 0.27] as [number, number, number], target: [0, -0.06, 0.1] as [number, number, number] };
const LIMBM_CAM = { position: [-1.75, -0.22, 0.35] as [number, number, number], target: [0, -0.28, 0.14] as [number, number, number] };
const REFLEX_CAM = { position: [-1.5, 0.02, 0.3] as [number, number, number], target: [0, -0.04, 0.16] as [number, number, number] };
const HEEL_CAM = { position: [-0.78, 0.1, 0.12] as [number, number, number], target: [0, 0.06, 0.04] as [number, number, number] };
const ACT_CAM = { position: [-2.9, 0.85, 0.5] as [number, number, number], target: [0, 0.62, 0.22] as [number, number, number] };
const NORDIC_CAM = { position: [-2.7, 0.65, 0.55] as [number, number, number], target: [0, 0.48, 0.3] as [number, number, number] };
const CTYPES: [string, string][] = [['isometric', 'Isometric (holding)'], ['concentric', 'Concentric (lifting)'], ['eccentric', 'Eccentric (lowering)'], ['isokinetic', 'Isokinetic (machine, set speed)']];
const STRENGTH = slider('strength', 'Elbow flexor strength (best angle)', 60, 20, 100, ' N·m', 'About 60 N·m for an adult man and 35–40 N·m for a woman (teaching values).', 5);

const contraction: Concept = {
  ...custom('contraction-types', 'Types of muscle contraction: isometric, concentric, eccentric, isokinetic', 'Biomechanics · Muscle mechanics',
    ['isometric', 'concentric', 'eccentric', 'isokinetic', 'isotonic', 'types of contraction', 'types of muscle contraction', 'muscle contraction', 'shortening contraction', 'lengthening contraction', 'isokinetic dynamometer', 'dynamometer'],
    'kine-muscle', { mode: 'types' }, MUSC_CAM,
    'The real elbow with a dumbbell. Choose holding, lifting, lowering or an isokinetic machine and press Play: the biceps shortens, lengthens or stays the same length, and the numbers show its force, its length and the work done.',
    { tier: 'real', tierNote: MUSC_TIER, controls: [
      ch('ctype', 'Type of contraction', 'concentric', CTYPES), slider('load', 'Dumbbell', 2, 0, 15, ' kg', undefined, 0.5), ELB,
      slider('speed', 'Speed of the movement', 60, 10, 400, '°/s', 'For the isokinetic machine this is the speed it is set to.', 10), STRENGTH],
    predict: [
      { question: 'Lowering a dumbbell slowly in a biceps curl, which muscle controls it?', options: ['The biceps (and brachialis), lengthening: eccentric work', 'The triceps, shortening', 'No muscle: gravity does it'], answer: 0, explain: 'Gravity would drop the weight; the elbow flexors let it down slowly by working while they lengthen. The triceps stays relaxed.', setup: { ctype: 'concentric', load: 3 }, reveal: { ctype: 'eccentric', load: 3 } },
      { question: 'Holding the dumbbell still at 90°, how much mechanical work does the biceps do?', options: ['None: nothing moves, but it still uses energy', 'A lot: it is working hard', 'Negative work'], answer: 0, explain: 'Work = force × distance moved. In an isometric hold nothing moves, so the mechanical work is zero (static work), yet the muscle uses energy and tires.', setup: { ctype: 'concentric', load: 4, flex: 90 }, reveal: { ctype: 'isometric', load: 4, flex: 90 } },
      { question: 'On an isokinetic machine, setting a faster speed makes the torque the person can produce:', options: ['Lower', 'Higher', 'No different'], answer: 0, explain: 'The faster a muscle shortens, the less force it can make (the force-velocity relation), so the torque curve drops at higher set speeds.', setup: { ctype: 'isokinetic', speed: 60, flex: 80 }, reveal: { ctype: 'isokinetic', speed: 300, flex: 80 } },
    ] },
    [{ text: 'In an isometric contraction the muscle produces force without a change in joint angle; in a concentric contraction it shortens and does positive work; in an eccentric contraction it lengthens under load and does negative work, controlling the movement. Isokinetic exercise holds the joint speed constant while the resistance matches the effort.', sourceIds: ['kisner2018', 'neumann', 'dvir2004'] },
      { text: 'The muscle\'s length change is found from its measured moment arm (a change in length = moment arm × angle turned); the strength, fibre length and speed values are teaching values, and the whole flexion torque is given to the biceps line for the force shown.', sourceIds: ['murray2000', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(isometric|concentric|eccentric|isokinetic|isotonic)\\b[^.]{0,40}\\b(contraction|work|exercise|muscle|action)s?\\b', '\\btypes? of (muscle )?contraction\\b', '\\b(shortening|lengthening) contraction\\b', '\\bisokinetic\\b'],
};
contraction.play!.presets = [{ when: 'isometric|holding|static', values: { ctype: 'isometric' } }, { when: 'concentric|shorten\\w*|lifting', values: { ctype: 'concentric' } }, { when: 'eccentric|lengthen\\w*|lowering', values: { ctype: 'eccentric' } }, { when: 'isokinetic|dynamometer', values: { ctype: 'isokinetic' } }];

const staticDynamic: Concept = {
  ...custom('static-dynamic-work', 'Static and dynamic muscle work', 'Biomechanics · Muscle mechanics',
    ['static work', 'dynamic work', 'static muscle work', 'dynamic muscle work', 'static and dynamic work', 'static contraction', 'dynamic contraction', 'positive work', 'negative work', 'holding time', 'muscle fatigue'],
    'kine-muscle', { mode: 'types', ctype: 'isometric' }, MUSC_CAM,
    'The real elbow holding or moving a dumbbell. Holding still is static work: no movement, so no mechanical work, but the muscle tires. Lifting is positive dynamic work; lowering is negative work.',
    { tier: 'real', tierNote: MUSC_TIER, controls: [
      ch('ctype', 'Work', 'isometric', [['isometric', 'Static: holding still'], ['concentric', 'Dynamic, positive: lifting'], ['eccentric', 'Dynamic, negative: lowering']]),
      slider('load', 'Dumbbell', 4, 0, 15, ' kg', undefined, 0.5), ELB, STRENGTH],
    predict: [
      { question: 'Holding a heavier dumbbell still at the same angle, how long can the hold last?', options: ['Much less time', 'The same time', 'Longer'], answer: 0, explain: 'A hold uses a larger share of the maximum, and the time it can last falls steeply (Rohmert): above about half the maximum, only a minute or so.', setup: { ctype: 'isometric', load: 3, flex: 90 }, reveal: { ctype: 'isometric', load: 8, flex: 90 } },
      { question: 'Lifting and then lowering the same dumbbell through the same range: the muscle\'s work is:', options: ['Positive on the way up, negative on the way down', 'Positive both ways', 'Zero both ways'], answer: 0, explain: 'Going up, the muscle does work on the load (positive); coming down, the load does work on the muscle as it lengthens (negative).', setup: { ctype: 'concentric', load: 4 }, reveal: { ctype: 'eccentric', load: 4 } },
    ] },
    [{ text: 'Static (isometric) work produces no movement and so no mechanical work, though the muscle uses energy and its blood flow is restricted, so it tires; dynamic work moves the load, positive when the muscle shortens and negative when it lengthens.', sourceIds: ['gardiner1981', 'kisner2018'] },
      { text: 'The holding time against the share of maximum effort follows Rohmert\'s curve (about 6 seconds at the maximum, a minute at half, several minutes at a fifth).', sourceIds: ['rohmert1960'] }]),
  patterns: ['\\b(static|dynamic) (muscle )?(work|contraction)s?\\b', '\\b(positive|negative) work\\b', '\\bholding (time|still)\\b'],
};
staticDynamic.play!.presets = [{ when: 'static|holding', values: { ctype: 'isometric' } }, { when: 'positive|lifting', values: { ctype: 'concentric' } }, { when: 'negative|lowering', values: { ctype: 'eccentric' } }];

const lengthTension: Concept = {
  ...custom('length-tension', 'Length-tension relation of muscle', 'Biomechanics · Muscle mechanics',
    ['length tension', 'length-tension', 'length tension relationship', 'length-tension curve', 'force length', 'force-length', 'optimal length', 'sarcomere length', 'cross bridges', 'passive tension', 'active tension'],
    'kine-muscle', { mode: 'lt' }, MUSC_CAM,
    'The real elbow. Bend it and watch the biceps get shorter: the graph shows the force it can make at that length (active and passive), and the torque = force × moment arm.',
    { tier: 'real', tierNote: MUSC_TIER, controls: [ELB],
    predict: [
      { question: 'With the elbow fully bent (140°), the biceps can make:', options: ['Little force: its fibres are too short', 'Its greatest force', 'The same force as at 90°'], answer: 0, explain: 'At very short lengths the actin and myosin filaments crowd and overlap, so fewer cross-bridges can work: force falls on the ascending part of the curve.', setup: { flex: 90 }, reveal: { flex: 140 } },
      { question: 'With the elbow straight, the biceps fibres are long. Which tension rises there?', options: ['Passive tension from the stretched connective tissue', 'Only active tension', 'Neither'], answer: 0, explain: 'Beyond its best length the cross-bridge overlap falls (less active force), while the stretched elastic tissue adds passive tension.', setup: { flex: 90 }, reveal: { flex: 0 } },
    ] },
    [{ text: 'Active force depends on the overlap of the actin and myosin filaments: it is greatest over a short plateau of sarcomere lengths and falls when the fibres are shorter or longer; beyond the best length passive tension from the stretched tissue rises.', sourceIds: ['gordon1966', 'lieber2010'] },
      { text: 'Joint torque is force × moment arm, so the angle of greatest torque need not be the angle of best fibre length. The curve shapes follow Gordon et al. (1966) written against fibre length; the human best sarcomere length is about 2.6–2.8 µm.', sourceIds: ['gordon1966', 'walker1974', 'zajac1989'], status: 'illustrative' }]),
  patterns: ['\\blength[- ]tension\\b', '\\bforce[- ]length\\b', '\\boptimal (muscle |fibre |fiber |sarcomere )?length\\b', '\\bsarcomere length\\b', '\\b(actin|myosin)\\b[^.]{0,40}\\boverlap\\b'],
};
lengthTension.play!.presets = [{ when: 'short\\w*|fully (bent|flexed)', values: { flex: 140 } }, { when: 'stretch\\w*|lengthen\\w*|long\\b', values: { flex: 0 } }];

const forceVel: Concept = {
  ...custom('force-velocity', 'Force-velocity relation of muscle', 'Biomechanics · Muscle mechanics',
    ['force velocity', 'force-velocity', 'force velocity relationship', 'force-velocity curve', 'hill equation', 'speed of contraction', 'muscle power', 'power output', 'velocity of shortening'],
    'kine-muscle', { mode: 'fv' }, MUSC_CAM,
    'The real elbow lifting a load. Choose the load as a share of the muscle\'s maximum and press Play: light loads move fast, heavy loads slowly, and a load above the maximum is lowered.',
    { tier: 'real', tierNote: MUSC_TIER, controls: [
      slider('loadPct', 'Load (share of the biceps\' maximum force)', 30, 0, 150, '%', 'Above 100% the muscle cannot hold the load and it is lowered (eccentric).', 5), MASS],
    predict: [
      { question: 'Doubling the load from 20% to 40% of the maximum makes the lifting speed:', options: ['Fall, but not by half', 'Fall by exactly half', 'Stay the same'], answer: 0, explain: 'Hill\'s curve is not a straight line: speed falls steeply at first, then more slowly (from about 53% to 33% of the fastest speed here).', setup: { loadPct: 20 }, reveal: { loadPct: 40 } },
      { question: 'A load of 120% of the muscle\'s maximum isometric force, held at the start:', options: ['Can be lowered under control (eccentric)', 'Can be lifted slowly', 'Cannot be resisted at all'], answer: 0, explain: 'Lengthening, a muscle can resist more than its isometric maximum (up to about 1.5 times), so it lowers the load at a controlled speed.', setup: { loadPct: 90 }, reveal: { loadPct: 120 } },
    ] },
    [{ text: 'The faster a muscle shortens, the less force it can make (Hill\'s hyperbola); power, force × speed, peaks at about a third of the fastest speed. Lengthening, a muscle resists more than its isometric maximum.', sourceIds: ['hill1938', 'katz1939', 'lieber2010'] },
      { text: 'The curve uses Hill\'s constants a = 0.25 F0 and b = 0.25 of the fastest speed; the lengthening side rises to 1.5 F0; the biceps\' maximum (600 N) and fastest fibre speed are teaching values.', sourceIds: ['hill1938', 'katz1939'], status: 'illustrative' }]),
  patterns: ['\\bforce[- ]velocity\\b', "\\bhill'?s? (equation|curve)\\b", '\\b(speed|velocity) of (muscle )?(contraction|shortening)\\b', '\\bmuscle power\\b'],
};
forceVel.play!.presets = [{ when: 'heav\\w+|slow\\w*', values: { loadPct: 80 } }, { when: 'light|fast\\w*', values: { loadPct: 10 } }, { when: 'eccentric|lengthen\\w*', values: { loadPct: 120 } }];

const insufficiency: Concept = {
  ...custom('muscle-insufficiency', 'Active and passive insufficiency of two-joint muscles', 'Biomechanics · Muscle mechanics',
    ['active insufficiency', 'passive insufficiency', 'insufficiency', 'two joint muscle', 'two-joint muscle', 'biarticular muscle', 'multijoint muscle', 'hamstring tightness', 'straight leg raise', 'ely test', 'elys test'],
    'kine-muscle-limb', { mode: 'insuff' }, LIMBM_CAM,
    'The real hip and knee. Choose the hamstrings or rectus femoris and move both joints: the muscle\'s length is measured on the bones; when it is too short it is weak (active insufficiency), when stretched over both joints it stops the movement (passive insufficiency).',
    { tier: 'real', tierNote: LIMBM_TIER, controls: [
      ch('muscle', 'Muscle', 'ham', [['ham', 'Hamstrings'], ['rf', 'Rectus femoris']]),
      slider('hip', 'Hip flexion', 0, -20, 120, '°', 'Negative is extension.'), slider('knee', 'Knee flexion', 0, 0, 140, '°')],
    predict: [
      { question: 'A straight-leg raise stops at about 70°. Bend the knee: can the hip flex further?', options: ['Yes: the hamstrings are slackened at the knee', 'No: the hip joint itself blocks it', 'It flexes less'], answer: 0, explain: 'The hamstrings cross both joints. With the knee bent they are shorter at the knee, so the hip can flex further before they are fully stretched: the limit was passive insufficiency.', setup: { muscle: 'ham', hip: 70, knee: 0 }, reveal: { muscle: 'ham', hip: 70, knee: 90 } },
      { question: 'Standing with the hip extended, bending the knee as far as possible with the hamstrings:', options: ['They weaken: they are too short over both joints', 'They get stronger', 'Nothing changes'], answer: 0, explain: 'Shortened at the hip and the knee together, the hamstrings reach the steep part of the length-tension curve: active insufficiency.', setup: { muscle: 'ham', hip: 0, knee: 30 }, reveal: { muscle: 'ham', hip: -10, knee: 120 } },
      { question: 'Lying face down, the knee is bent fully. Why may the hip lift off the couch?', options: ['Rectus femoris is stretched over both joints and pulls the pelvis', 'The hamstrings contract', 'The quadriceps are weak'], answer: 0, explain: 'Rectus femoris crosses the front of the hip and knee; bending the knee with the hip extended stretches it over both (passive insufficiency), as tested in Ely\'s test.', setup: { muscle: 'rf', hip: 0, knee: 40 }, reveal: { muscle: 'rf', hip: 0, knee: 130 } },
    ] },
    [{ text: 'A muscle crossing two joints cannot shorten enough to move both fully at once (active insufficiency), nor stretch enough to allow full opposite movement of both (passive insufficiency); hence hamstring length limits a straight-leg raise and the grip weakens with the wrist fully flexed.', sourceIds: ['neumann', 'levangie', 'kendall'] },
      { text: 'Lengths are measured between attachment points found on these bones (the ischial tuberosity and the anterior inferior iliac spine agree with Last\'s Anatomy); the fibre lengths (hamstrings about 12 cm, an average of the three; rectus femoris 7.6 cm) are after Ward et al. (2009); the hamstrings are taken to be at their best length in standing and rectus femoris with the knee bent 45° (teaching values).', sourceIds: ['ward2009', 'last', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(active|passive) insufficiency\\b', '\\b(two|2)[- ]joint muscles?\\b', '\\bbiarticular\\b', '\\bstraight[- ]leg raise\\b[^.]{0,40}\\b(hamstring|knee)', "\\bely'?s test\\b"],
};
insufficiency.play!.presets = [{ when: 'rectus femoris|ely', values: { muscle: 'rf' } }, { when: 'hamstring|straight[- ]leg', values: { muscle: 'ham' } }, { when: 'straight[- ]leg raise|passive', values: { hip: 80, knee: 0 } }, { when: 'active insufficiency', values: { hip: -10, knee: 120 } }];
// the fixation view keeps its straight-leg raise sentences, except where hamstring length is the point
fixation.avoid = [...(fixation.avoid ?? []), '\\b(insufficiency|two[- ]joint|biarticular|hamstrings? (length|tight\\w*))\\b'];
// fixators named among the other muscle roles belong to group action
fixation.notFor = [...(fixation.notFor ?? []), '\\b(prime movers?|agonists?|synergists?|group action|proximal segment)\\b'];

const pennationC: Concept = {
  ...custom('pennation', 'Fibre arrangement and pennation angle', 'Biomechanics · Muscle mechanics',
    ['pennation', 'pennation angle', 'pennate', 'unipennate', 'bipennate', 'multipennate', 'fusiform', 'parallel fibres', 'fibre arrangement', 'fiber arrangement', 'muscle architecture', 'physiological cross-sectional area', 'pcsa'],
    'kine-muscle', { mode: 'pennation' }, APP_CAM,
    'Three muscles of the same volume: parallel, unipennate and bipennate. Change the pennation angle and compare the force along the tendon with the range it can move.',
    { tier: 'simplified', tierNote: DRAW_TIER, controls: [
      ch('arch', 'Fibre arrangement', 'uni', [['parallel', 'Parallel (fusiform)'], ['uni', 'Unipennate'], ['bi', 'Bipennate']]),
      slider('angle', 'Pennation angle', 20, 5, 40, '°')],
    predict: [
      { question: 'Compared with a parallel muscle of the same volume, a pennate muscle gives:', options: ['More force, less range', 'Less force, more range', 'The same force and range'], answer: 0, explain: 'Pennation packs in many short fibres side by side: the physiological cross-section is larger (more force), but short fibres shorten less (less range and speed).', setup: { arch: 'parallel' }, reveal: { arch: 'uni', angle: 20 } },
      { question: 'Only part of each pennate fibre\'s pull reaches the tendon. Which part?', options: ['Force × cos(pennation angle)', 'Force × sin(angle)', 'All of it'], answer: 0, explain: 'The fibres pull at an angle to the tendon, so the share along it is cos θ: at 30° about 87%.', setup: { arch: 'uni', angle: 10 }, reveal: { arch: 'uni', angle: 30 } },
    ] },
    [{ text: 'Muscle force depends on the physiological cross-sectional area (volume ÷ fibre length) and its range and speed on fibre length; pennate muscles have short fibres at an angle to the tendon, so they make more force but move less, with only the cos θ share of the fibre force acting along the tendon.', sourceIds: ['lieber2000', 'lieber2010'] },
      { text: 'A specific tension of 25 N/cm² and fibres shortening by about half are teaching values; the drawing is three times real size.', sourceIds: ['lieber2010'], status: 'illustrative' }]),
  patterns: ['\\bpennat\\w+\\b', '\\b(uni|bi|multi)pennate\\b', '\\bfusiform\\b', '\\b(fibre|fiber|muscle) (arrangement|architecture)\\b', '\\bphysiological cross[- ]section\\w*'],
};
pennationC.play!.presets = [{ when: 'parallel|fusiform|strap', values: { arch: 'parallel' } }, { when: '\\bpennate\\b', values: { arch: 'uni' } }, { when: 'bipennate|multipennate', values: { arch: 'bi' } }, { when: 'unipennate', values: { arch: 'uni' } }];

const groupAction: Concept = {
  ...custom('group-action', 'Group action of muscles: prime movers, synergists, antagonists and fixators', 'Kinesiology · Muscle teamwork and control',
    ['group action', 'group action of muscles', 'agonist', 'antagonist', 'prime mover', 'synergist', 'fixator', 'stabiliser', 'stabilizer', 'neutraliser', 'neutralizer', 'co-contraction', 'cocontraction', 'reciprocal inhibition', 'muscle roles'],
    'kine-muscle', { mode: 'group' }, MUSC_CAM,
    'The real elbow lifting, lowering, holding or pressing down. Each muscle is coloured by its role: prime movers red, synergist orange, antagonists purple when working and grey when relaxed. Switch on co-contraction to stiffen the joint.',
    { tier: 'real', tierNote: MUSC_TIER + ' The brachialis attachments are estimated from the bones\' frame; the shares of torque are teaching values.', controls: [
      ch('action', 'Task', 'lift', [['lift', 'Lift a dumbbell'], ['lower', 'Lower it slowly'], ['hold', 'Hold it still'], ['push', 'Press a cable down']]),
      slider('load', 'Load', 3, 0, 15, ' kg', undefined, 0.5), ELB, toggle('cocon', 'Co-contraction (stiffen the elbow)', 'Both sides work against each other, as when learning a task, on uncertain ground, or with joint pain.')],
    predict: [
      { question: 'Pressing a cable down (elbow extension): which muscle is the prime mover?', options: ['The triceps', 'The biceps', 'Brachioradialis'], answer: 0, explain: 'The cable pulls the hand up and would bend the elbow; the triceps extends it and the elbow flexors become the antagonists.', setup: { action: 'lift' }, reveal: { action: 'push' } },
      { question: 'Co-contraction of the biceps and triceps at the same angle makes the force across the elbow joint:', options: ['Larger', 'Smaller', 'No different'], answer: 0, explain: 'Both groups pull the forearm against the humerus; the net torque is the same, but the joint force rises (a stiffer, steadier joint at a cost).', setup: { action: 'hold', cocon: false }, reveal: { action: 'hold', cocon: true } },
    ] },
    [{ text: 'Muscles act in groups: prime movers (agonists) produce the movement, synergists help or cancel unwanted actions (neutralisers), antagonists relax through reciprocal inhibition or co-contract to stiffen the joint, and fixators hold the proximal segment still.', sourceIds: ['gardiner1981', 'basmajian1985', 'neumann'] },
      { text: 'Lowering a weight is done by the same flexors working eccentrically, not by the extensors. The shares of flexion torque (brachialis 45%, biceps 40%, brachioradialis 15%) are teaching values; the brachialis runs from the lower front of the humerus to the ulnar tuberosity as in Last\'s Anatomy, placed on this model from the bones\' frame.', sourceIds: ['basmajian1985', 'last', 'murray2000'], status: 'illustrative' }]),
  patterns: ['\\bgroup action\\b', '\\b(prime movers?|agonists?|antagonists?|synergists?|fixators?|neutrali[sz]ers?)\\b', '\\bco-?contraction\\b', '\\breciprocal inhibition\\b(?![^.]{0,40}\\breflex)'],
};
groupAction.play!.presets = [{ when: 'press\\w* down|elbow extension|triceps (is |as )?(the )?(prime mover|agonist)', values: { action: 'push' } }, { when: 'lower\\w*|eccentric', values: { action: 'lower' } }, { when: 'hold\\w*|isometric', values: { action: 'hold' } }, { when: 'co-?contraction|stiff\\w*', values: { cocon: true } }];

const motorUnitsC: Concept = {
  ...custom('motor-units', 'Motor units: recruitment and rate coding', 'Kinesiology · Muscle teamwork and control',
    ['motor unit', 'motor units', 'motor unit recruitment', 'recruitment', 'size principle', 'henneman', 'rate coding', 'firing rate', 'innervation ratio', 'grading of force', 'gradation of muscle force'],
    'kine-muscle', { mode: 'motor' }, APP_CAM,
    'Ten motor neurons and their muscle fibres. Increase the effort: small units are recruited first, then larger ones, and each fires faster. Compare an eye, hand and calf muscle.',
    { tier: 'simplified', tierNote: DRAW_TIER + ' The pool of 120 units follows the Fuglevand et al. (1993) model.', controls: [
      ch('muscle', 'Muscle', 'hand', [['eye', 'Eye muscle'], ['hand', 'Hand muscle (first dorsal interosseous)'], ['calf', 'Calf muscle (medial gastrocnemius)']]),
      slider('effort', 'Effort', 30, 0, 100, '%')],
    predict: [
      { question: 'As effort rises from light to moderate, which motor units are added?', options: ['Larger ones, after the small ones', 'Small ones only', 'The largest first'], answer: 0, explain: 'The size principle (Henneman): small motor neurons reach threshold first, so units are recruited from small and slow to large and fast.', setup: { effort: 5 }, reveal: { effort: 40 } },
      { question: 'In a hand muscle, all units are recruited by about half of maximum. How does force rise above that?', options: ['The units fire faster (rate coding)', 'New units are added', 'It cannot rise'], answer: 0, explain: 'Small hand muscles finish recruiting early and grade the rest of their force by firing rate; large limb muscles keep recruiting to about 80–90%.', setup: { muscle: 'hand', effort: 50 }, reveal: { muscle: 'hand', effort: 90 } },
    ] },
    [{ text: 'A motor unit is one motor neuron and the muscle fibres it supplies. Force is graded by recruiting units in order of size (small, slow, fatigue-resistant first) and by raising their firing rate; muscles for fine control have few fibres per unit.', sourceIds: ['henneman1957', 'fuglevand1993', 'basmajian1985'] },
      { text: 'Fibres per unit: about 340 in the first dorsal interosseous and about 1900 in the medial gastrocnemius (Feinstein et al. 1955), and far fewer in the eye muscles. The recruitment range and firing rates (8 to 35 per second) are model values.', sourceIds: ['feinstein1955', 'fuglevand1993'], status: 'illustrative' }]),
  patterns: ['\\bmotor units?\\b', '\\bsize principle\\b', '\\brate coding\\b', '\\binnervation ratio\\b', '\\b(recruit\\w*)\\b[^.]{0,40}\\b(motor|units?|fibres?|fibers?)\\b'],
};
motorUnitsC.play!.presets = [{ when: 'eye|fine control|precision', values: { muscle: 'eye' } }, { when: 'calf|gastrocnemius|large muscle', values: { muscle: 'calf' } }, { when: 'maxim\\w+|strong', values: { effort: 90 } }];

const reflexC: Concept = {
  ...custom('reflex-voluntary', 'Reflex and voluntary control: the knee jerk', 'Kinesiology · Muscle teamwork and control',
    ['reflex', 'stretch reflex', 'knee jerk', 'patellar reflex', 'tendon reflex', 'deep tendon reflex', 'myotatic reflex', 'reflex arc', 'muscle spindle', 'jendrassik', 'voluntary control', 'reflex and voluntary', 'hyperreflexia', 'clonus'],
    'kine-muscle-limb', { mode: 'reflex' }, REFLEX_CAM,
    'The real leg, sitting. Press Play or move the time: a tap on the patellar tendon stretches the quadriceps and the leg kicks after about 20 ms through one synapse in the cord; a voluntary kick takes several times longer.',
    { tier: 'real', tierNote: 'Real bones (Z-Anatomy hip bone, femur, patella, tibia and fibula), sitting. The pathway, the hammer and the spinal cord are drawings; the times and sizes of the responses are teaching values.', controls: [
      ch('test', 'Test', 'reflex', [['reflex', 'Knee jerk (tap)'], ['voluntary', 'Voluntary kick on a click'], ['jendrassik', 'Knee jerk with reinforcement'], ['brisk', 'Brisk reflex (upper motor neuron lesion)'], ['absent', 'Absent reflex (lower motor neuron lesion)']]),
      slider('time', 'Time after the tap or click', 120, 0, 400, ' ms', undefined, 5)],
    predict: [
      { question: 'Which starts sooner after the stimulus: the knee jerk or a voluntary kick on hearing a click?', options: ['The knee jerk, by more than 100 ms', 'The voluntary kick', 'They start together'], answer: 0, explain: 'The stretch reflex passes through one synapse in the spinal cord (about 20 ms to muscle activity); a voluntary reaction goes through the brain (150–200 ms).', setup: { test: 'reflex', time: 40 }, reveal: { test: 'voluntary', time: 40 } },
      { question: 'After a stroke the knee jerk is often brisk. Why?', options: ['The brain\'s inhibition of the reflex is lost', 'The spindles are damaged', 'The quadriceps is stronger'], answer: 0, explain: 'In an upper motor neuron lesion the descending control that damps the reflex is lost, so it becomes brisk and may spread or show clonus.', setup: { test: 'reflex', time: 160 }, reveal: { test: 'brisk', time: 160 } },
    ] },
    [{ text: 'The tendon tap stretches the muscle spindles; Ia afferents synapse directly on the alpha motor neurons of the same muscle (L3-L4 for the knee jerk), which contracts, while the antagonists are inhibited (reciprocal inhibition). Voluntary movement passes through the brain and is slower but can be planned and graded.', sourceIds: ['kandel2021', 'neumann'] },
      { text: 'Reflexes are graded 0 (absent) to 4+ (with clonus); a reinforcement such as Jendrassik\'s manoeuvre enlarges a weak reflex. Times are teaching values (about 20 ms to reflex muscle activity, 150–200 ms for a simple reaction).', sourceIds: ['hallett1993', 'kandel2021'], status: 'illustrative' }]),
  patterns: ['\\b(stretch|tendon|myotatic|patellar|knee[- ]jerk) reflex\\w*\\b', '\\bknee[- ]jerk\\b', '\\breflex arc\\b', '\\bmuscle spindles?\\b', '\\bjendrassik\\b', '\\b(reflex|voluntary) (and|versus|vs\\.?) (reflex|voluntary)\\b', '\\bhyperreflexia\\b', '\\bclonus\\b'],
};
reflexC.play!.presets = [{ when: 'voluntary', values: { test: 'voluntary' } }, { when: 'jendrassik|reinforce\\w*', values: { test: 'jendrassik' } }, { when: 'brisk|hyperreflexi\\w*|upper motor|clonus|stroke', values: { test: 'brisk' } }, { when: 'absent|areflexi\\w*|lower motor', values: { test: 'absent' } }];

const emgTasks: Concept = {
  ...custom('emg-squat-sts', 'Muscle activity in the squat and sit-to-stand', 'Kinesiology · Muscle teamwork and control',
    ['emg', 'electromyography', 'muscle activity', 'muscle activation', 'activation pattern', 'muscle sequencing in squat', 'squat muscles', 'sit to stand', 'sit-to-stand', 'rising from a chair', 'standing up from a chair', 'chair rise', 'squat'],
    'kine-activity', { mode: 'emg' }, ACT_CAM,
    'The whole skeleton doing a squat or standing up from a chair. Move through the task or press Play: each muscle group glows with its estimated activity, found from the moment at its joint.',
    { tier: 'real', tierNote: ACT_TIER, controls: [
      ch('task', 'Task', 'squat', [['squat', 'Squat'], ['sts', 'Sit to stand']]),
      slider('phase', 'Point in the task', 25, 0, 100, '%'), slider('depth', 'Squat depth (knee angle at the bottom)', 90, 30, 120, '°'), MASS],
    predict: [
      { question: 'In a squat, when is the quadriceps working eccentrically?', options: ['Going down', 'Coming up', 'Only at the bottom'], answer: 0, explain: 'Going down, the knees bend under the body\'s weight and the quadriceps lengthens to control it; coming up it shortens (concentric).', setup: { task: 'squat', phase: 60 }, reveal: { task: 'squat', phase: 25 } },
      { question: 'In standing up from a chair, when do the knee extensors work hardest?', options: ['Around seat-off', 'While the trunk first leans forwards', 'When standing upright'], answer: 0, explain: 'At seat-off the whole weight moves onto the feet with the knees still bent and the body behind them, so the knee moment, and the quadriceps activity, peak.', setup: { task: 'sts', phase: 15 }, reveal: { task: 'sts', phase: 40 } },
      { question: 'A deeper squat makes the quadriceps activity at the bottom:', options: ['Higher', 'Lower', 'No different'], answer: 0, explain: 'With more knee flexion the body\'s weight lies further behind the knees, so the knee moment and the quadriceps effort rise.', setup: { task: 'squat', phase: 50, depth: 60 }, reveal: { task: 'squat', phase: 50, depth: 110 } },
    ] },
    [{ text: 'In the squat the quadriceps controls the descent eccentrically and drives the ascent concentrically, its activity rising with depth; in rising from a chair the trunk first flexes forwards, then the knees and hips extend after seat-off, when the knee and hip extensor moments peak.', sourceIds: ['escamilla2001', 'schenkman1990', 'goulart1999'] },
      { text: 'The activity shown is the net joint moment from Winter\'s segment masses on the posed skeleton, divided by a typical strength (teaching values: knee and hip extensors 3 N·m/kg per leg, plantarflexors 2, dorsiflexors 0.6, back extensors 3.5); measured EMG also shows co-contraction.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(emg|electromyograph\\w*)\\b', '\\bmuscle (activity|activation|sequencing)\\b', '\\bsit[- ]to[- ]stand\\b', '\\b(rising|getting up|standing up) from (a |the )?(chair|sitting|seat)\\b', '\\bchair rise\\b', '\\bsquat\\w*\\b[^.]{0,40}\\b(quadriceps|gluteus|muscles?)\\b'],
};
emgTasks.play!.presets = [{ when: 'sit[- ]to[- ]stand|chair|rising|standing up|seat', values: { task: 'sts' } }, { when: 'squat', values: { task: 'squat' } }, { when: 'deep', values: { depth: 115 } }];
// the stoop or squat lifting view keeps its lifting sentences; plain squat-muscle wording opens the activity view
lifting.avoid = [...(lifting.avoid ?? []), '\\bsquat\\w*\\b[^.]{0,40}\\b(quadriceps|gluteus|emg|activity|activation)\\b'];

const heelDropC: Concept = {
  ...custom('heel-drop', 'Eccentric heel drops for the Achilles tendon', 'Kinesiology · Muscle teamwork and control',
    ['heel drop', 'heel drops', 'eccentric heel drop', 'alfredson', 'alfredson protocol', 'eccentric calf', 'eccentric calf training', 'achilles tendinopathy', 'achilles tendinosis', 'eccentric rehabilitation', 'eccentric training'],
    'kine-muscle-limb', { mode: 'heeldrop' }, HEEL_CAM,
    'The real foot on the edge of a step. Press Play: the heel lowers slowly below the step while the calf works lengthening; the numbers show the calf force and the stretch of the muscle and tendon.',
    { tier: 'real', tierNote: HEEL_TIER, controls: [
      slider('ankle', 'Heel above (+) or below (−) the step', 10, -20, 25, '°'), ch('kneePos', 'Knee', 'straight', [['straight', 'Straight (gastrocnemius)'], ['bent', 'Bent (soleus)']]),
      MASS, slider('pack', 'Extra weight in a backpack', 0, 0, 30, ' kg', undefined, 2.5)],
    predict: [
      { question: 'As the heel lowers below the level of the step, the calf muscle and Achilles tendon:', options: ['Lengthen while working (eccentric)', 'Shorten', 'Stay the same length'], answer: 0, explain: 'The ankle dorsiflexes under the body\'s weight, so the calf is stretched while it controls the movement.', setup: { ankle: 20 }, reveal: { ankle: -15 } },
      { question: 'Doing the heel drop with the knee bent shifts the work to:', options: ['Soleus', 'Gastrocnemius', 'Tibialis anterior'], answer: 0, explain: 'Gastrocnemius crosses the knee; with the knee bent it is slack (insufficient), so the one-joint soleus takes more of the load. Alfredson\'s programme uses both.', setup: { kneePos: 'straight' }, reveal: { kneePos: 'bent' } },
    ] },
    [{ text: 'Heavy-load eccentric calf training, lowering the heel below a step on the affected leg (3 × 15, knee straight and bent, twice a day for 12 weeks), improved pain and function in chronic mid-portion Achilles tendinopathy.', sourceIds: ['alfredson1998', 'kisner2018'] },
      { text: 'The calf force comes from the moments about the metatarsal heads (body weight on one leg, a static estimate); the step and the calf are drawings.', sourceIds: ['neumann', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bheel[- ]drops?\\b', '\\balfredson\\b', '\\beccentric (calf|heel|achilles)\\w*', '\\bachilles tendin(opathy|osis|itis)\\b'],
};
heelDropC.play!.presets = [{ when: 'bent knee|knee bent|soleus', values: { kneePos: 'bent' } }, { when: 'backpack|weight', values: { pack: 10 } }];
recoil.avoid = [...(recoil.avoid ?? []), '\\b(heel[- ]drops?|alfredson|tendinopathy|tendinosis)\\b'];
recoil.patterns = [...(recoil.patterns ?? []), '\\bachilles\\b[^.]{0,40}\\b(springs?|stores?|energy|recoil\\w*)\\b'];

const nordicC: Concept = {
  ...custom('nordic-curl', 'Nordic hamstring curl', 'Kinesiology · Muscle teamwork and control',
    ['nordic', 'nordic curl', 'nordic hamstring', 'nordic hamstring exercise', 'nordic hamstring curl', 'eccentric hamstring', 'hamstring strain prevention', 'hamstring injury prevention', 'nordbord'],
    'kine-activity', { mode: 'nordic' }, NORDIC_CAM,
    'The whole skeleton kneeling with the ankles held. Lean forwards from the knees: the knee moment grows with the lever arm, and the hamstrings hold it while lengthening until the break point.',
    { tier: 'real', tierNote: ACT_TIER + ' The hamstring moment arm (4 cm) is a teaching value; the strap is a drawing.', controls: [
      slider('lean', 'Lean forwards', 30, 0, 85, '°'), slider('strength', 'Eccentric knee flexor strength per leg', 140, 40, 300, ' N·m', undefined, 10), MASS],
    predict: [
      { question: 'Leaning further forwards, the knee moment the hamstrings must hold:', options: ['Increases', 'Decreases', 'Stays the same'], answer: 0, explain: 'The body above the knees moves further in front of them, so its lever arm, and the moment, grow until the hamstrings can no longer hold it.', setup: { lean: 15 }, reveal: { lean: 50 } },
      { question: 'A heavier person with the same hamstring strength reaches the break point:', options: ['Earlier (less lean)', 'Later', 'At the same lean'], answer: 0, explain: 'More weight above the knees means a larger moment at each angle of lean.', setup: { mass: 60, lean: 40 }, reveal: { mass: 95, lean: 40 } },
    ] },
    [{ text: 'In the Nordic hamstring exercise the body is lowered forwards from kneeling with the ankles fixed, so the hamstrings work eccentrically against a moment that grows with the lean; programmes including it about halve hamstring injuries.', sourceIds: ['vandyk2019', 'opar2015'] },
      { text: 'Lower eccentric strength on this test (below about 256 N per leg at the start of pre-season) went with more hamstring strains in Australian footballers. The knee moment uses Winter\'s segment masses on the posed skeleton.', sourceIds: ['opar2015', 'winter'], status: 'illustrative' }]),
  patterns: ['\\bnordic\\b', '\\beccentric hamstring\\w*', '\\bhamstring (strain|injury) prevention\\b', '\\bnordbord\\b'],
};
nordicC.play!.presets = [{ when: 'break point|fall\\w*', values: { lean: 70 } }];

const STAGE59_SOURCES = [
  { id: 'gordon1966', citation: 'Gordon, A. M., Huxley, A. F., & Julian, F. J. (1966). The variation in isometric tension with sarcomere length in vertebrate muscle fibres. Journal of Physiology, 184(1), 170-192.' },
  { id: 'hill1938', citation: 'Hill, A. V. (1938). The heat of shortening and the dynamic constants of muscle. Proceedings of the Royal Society of London. Series B, 126(843), 136-195.' },
  { id: 'katz1939', citation: 'Katz, B. (1939). The relation between force and speed in muscular contraction. Journal of Physiology, 96(1), 45-64.' },
  { id: 'lieber2010', citation: 'Lieber, R. L. (2010). Skeletal muscle structure, function, and plasticity (3rd ed.). Lippincott Williams & Wilkins.' },
  { id: 'lieber2000', citation: 'Lieber, R. L., & Fridén, J. (2000). Functional and clinical significance of skeletal muscle architecture. Muscle & Nerve, 23(11), 1647-1666.' },
  { id: 'walker1974', citation: 'Walker, S. M., & Schrodt, G. R. (1974). I segment lengths and thin filament periods in skeletal muscle fibers of the Rhesus monkey and the human. Anatomical Record, 178(1), 63-81.' },
  { id: 'zajac1989', citation: 'Zajac, F. E. (1989). Muscle and tendon: Properties, models, scaling, and application to biomechanics and motor control. Critical Reviews in Biomedical Engineering, 17(4), 359-411.' },
  { id: 'murray2000', citation: 'Murray, W. M., Buchanan, T. S., & Delp, S. L. (2000). The isometric functional capacity of muscles that cross the elbow. Journal of Biomechanics, 33(8), 943-952.' },
  { id: 'ward2009', citation: 'Ward, S. R., Eng, C. M., Smallwood, L. H., & Lieber, R. L. (2009). Are current measurements of lower extremity muscle architecture accurate? Clinical Orthopaedics and Related Research, 467(4), 1074-1082.' },
  { id: 'dvir2004', citation: 'Dvir, Z. (2004). Isokinetics: Muscle testing, interpretation and clinical applications (2nd ed.). Churchill Livingstone.' },
  { id: 'rohmert1960', citation: 'Rohmert, W. (1960). Ermittlung von Erholungspausen für statische Arbeit des Menschen. Internationale Zeitschrift für angewandte Physiologie einschließlich Arbeitsphysiologie, 18, 123-164.' },
  { id: 'basmajian1985', citation: 'Basmajian, J. V., & De Luca, C. J. (1985). Muscles alive: Their functions revealed by electromyography (5th ed.). Williams & Wilkins.' },
  { id: 'henneman1957', citation: 'Henneman, E. (1957). Relation between size of neurons and their susceptibility to discharge. Science, 126(3287), 1345-1347.' },
  { id: 'fuglevand1993', citation: 'Fuglevand, A. J., Winter, D. A., & Patla, A. E. (1993). Models of recruitment and rate coding organization in motor-unit pools. Journal of Neurophysiology, 70(6), 2470-2488.' },
  { id: 'feinstein1955', citation: 'Feinstein, B., Lindegård, B., Nyman, E., & Wohlfart, G. (1955). Morphologic studies of motor units in normal human muscles. Acta Anatomica, 23(2), 127-142.' },
  { id: 'kandel2021', citation: 'Kandel, E. R., Koester, J. D., Mack, S. H., & Siegelbaum, S. A. (Eds.). (2021). Principles of neural science (6th ed.). McGraw Hill.' },
  { id: 'hallett1993', citation: 'Hallett, M. (1993). NINDS myotatic reflex scale. Neurology, 43(12), 2723.' },
  { id: 'escamilla2001', citation: 'Escamilla, R. F. (2001). Knee biomechanics of the dynamic squat exercise. Medicine & Science in Sports & Exercise, 33(1), 127-141.' },
  { id: 'schenkman1990', citation: 'Schenkman, M., Berger, R. A., Riley, P. O., Mann, R. W., & Hodge, W. A. (1990). Whole-body movements during rising to standing from sitting. Physical Therapy, 70(10), 638-648.' },
  { id: 'goulart1999', citation: 'Goulart, F. R., & Valls-Solé, J. (1999). Patterned electromyographic activity in the sit-to-stand movement. Clinical Neurophysiology, 110(9), 1634-1640.' },
  { id: 'alfredson1998', citation: 'Alfredson, H., Pietilä, T., Jonsson, P., & Lorentzon, R. (1998). Heavy-load eccentric calf muscle training for the treatment of chronic Achilles tendinosis. American Journal of Sports Medicine, 26(3), 360-366.' },
  { id: 'opar2015', citation: 'Opar, D. A., Williams, M. D., Timmins, R. G., Hickey, J., Duhig, S. J., & Shield, A. J. (2015). Eccentric hamstring strength and hamstring injury risk in Australian footballers. Medicine & Science in Sports & Exercise, 47(4), 857-865.' },
  { id: 'vandyk2019', citation: 'van Dyk, N., Behan, F. P., & Whiteley, R. (2019). Including the Nordic hamstring exercise in injury prevention programmes halves the rate of hamstring injuries: A systematic review and meta-analysis of 8459 athletes. British Journal of Sports Medicine, 53(21), 1362-1370.' },
];

// ---------------------------------------------------------------------------------------------------------------
// Stage 60: assessment (manual muscle testing, goniometry, passive to resisted movement, starting positions) and
// posture (kyphosis, photogrammetry, Cobb angle and forward bend, pregnancy, 3D motion analysis markers)
// ---------------------------------------------------------------------------------------------------------------
const ASSESS_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius). The elbow axis, the biceps insertion and the lever arms of the forearm and hand weight (Winter\'s masses) are measured on these bones; the hand is not on the model. The strength given to each grade and the therapist\'s forces are teaching values.';
const GONIO_TIER_E = 'Real bones (Z-Anatomy lower humerus, ulna and radius). The lateral epicondyle and the radial styloid are found on the bones and the reading is calculated from them; the acromion is off the model, so the stationary arm follows the humerus.';
const GONIO_TIER_K = 'Real bones (Z-Anatomy femur, patella, tibia and fibula). The greater trochanter, the lateral femoral epicondyle, the head of the fibula and the lateral malleolus are found on the bones and the reading is calculated from them.';
const BODY_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. The centre of gravity uses Winter\'s segment masses on the posed skeleton.';
const POST_TIER = BODY_TIER + ' Angles are measured on the posed vertebrae and landmarks; the amount of each posture change is a teaching value.';
const GONIO_ELB_CAM = { position: [-0.95, 0.05, 0.3] as [number, number, number], target: [0, 0.0, 0.08] as [number, number, number] };
const GONIO_KNEE_CAM = { position: [-1.45, -0.3, 0.32] as [number, number, number], target: [0, -0.36, 0.06] as [number, number, number] };
const POS_CAM = { position: [-3.7, 1.15, 1.3] as [number, number, number], target: [0, 0.85, 0] as [number, number, number] };
const MARK_CAM = { position: [-2.5, 0.75, 0.9] as [number, number, number], target: [0, 0.55, 0.1] as [number, number, number] };
const GRADES: [string, string][] = [['0', '0: no contraction'], ['1', '1: flicker'], ['2', '2: full range, gravity eliminated'], ['3', '3: full range against gravity'], ['4', '4: against some resistance'], ['5', '5: normal']];

const mmtC: Concept = {
  ...custom('manual-muscle-test', 'Manual muscle testing: grades 0 to 5', 'Kinesiology · Assessment',
    ['manual muscle testing', 'manual muscle test', 'muscle testing', 'muscle grading', 'muscle power grading', 'oxford scale', 'oxford grading', 'mrc scale', 'medical research council scale', 'muscle strength grading', 'grade 3 muscle', 'gravity eliminated', 'against gravity', 'break test', 'make test'],
    'kine-assess', { mode: 'mmt' }, GONIO_ELB_CAM,
    'The real elbow, testing the elbow flexors. Choose a grade and press Play: the forearm moves as far as that strength allows against the weight of the forearm and hand, and against the examiner\'s hand for grades 4 and 5.',
    { tier: 'real', tierNote: ASSESS_TIER, controls: [
      ch('grade', 'Grade', '3', GRADES), ch('pos', 'Test position', 'against', [['against', 'Against gravity (sitting)'], ['eliminated', 'Gravity eliminated (on a smooth board)']]),
      slider('resist', 'Examiner\'s push at the wrist (grades 4 and 5)', 40, 0, 300, ' N', undefined, 10)],
    predict: [
      { question: 'A grade 2 muscle tested against gravity (sitting): how far does the elbow bend?', options: ['Only part of the range', 'The full range', 'Not at all'], answer: 0, explain: 'Grade 2 cannot lift the forearm and hand through the full range against gravity; with gravity eliminated it can.', setup: { grade: '2', pos: 'eliminated' }, reveal: { grade: '2', pos: 'against' } },
      { question: 'Grade 3 (full range against gravity) is about what share of normal elbow flexor strength?', options: ['Under 10%', 'About 50%', 'About 75%'], answer: 0, explain: 'The forearm and hand weigh little and act close to the elbow, so lifting them needs only a few per cent of normal strength; grades 4 and 5 cover everything above that.', setup: { grade: '5', pos: 'against' }, reveal: { grade: '3', pos: 'against' } },
      { question: 'A grade 4 muscle meets a strong push at the wrist (200 N). At 90° it:', options: ['Gives way (breaks)', 'Holds', 'Moves faster'], answer: 0, explain: '200 N at the wrist, about 25 cm from the elbow, is about 50 N·m, far more than a grade 4 muscle has; the elbow gives way.', setup: { grade: '4', resist: 40 }, reveal: { grade: '4', resist: 200 } },
    ] },
    [{ text: 'Muscle strength is graded 0 (no contraction) to 5 (normal): grade 1 a flicker, grade 2 full range with gravity eliminated, grade 3 full range against gravity, grade 4 against some resistance; positions and the examiner\'s hand placement are standardised.', sourceIds: ['mrc1976', 'hislop2014', 'kendall'] },
      { text: 'Because grade 3 needs only a small share of normal strength, manual testing is insensitive above it, and a hand-held dynamometer measures strength better there. The strength given to each grade here is a teaching value.', sourceIds: ['bohannon2005', 'winter'], status: 'illustrative' }]),
  patterns: ['\\bmanual muscle test\\w*\\b', '\\b(oxford|mrc|medical research council) (scale|grad\\w*)\\b', '\\bmuscle (power |strength )?grad\\w*\\b', '\\bgrade [0-5]\\b[^.]{0,40}\\b(muscle|strength|power|gravity)\\b', '\\bgravity eliminated\\b', '\\b(break|make) test\\b'],
};
forceVel.avoid = [...(forceVel.avoid ?? []), '\\b(oxford|mrc|grad\\w*|manual muscle)\\b'];
forceVel.notFor = [...(forceVel.notFor ?? []), '\\b(oxford|mrc|manual muscle)\\b'];
mmtC.play!.presets = [{ when: 'gravity eliminated|grade 2', values: { grade: '2', pos: 'eliminated' } }, { when: 'grade 3|against gravity', values: { grade: '3', pos: 'against' } }, { when: 'grade 4', values: { grade: '4' } }, { when: 'grade 5|normal strength', values: { grade: '5', resist: 150 } }, { when: 'grade 1|flicker', values: { grade: '1' } }, { when: 'grade 0', values: { grade: '0' } }];

const gonioE: Concept = {
  ...custom('goniometry', 'Goniometry: measuring elbow range of movement', 'Kinesiology · Assessment',
    ['goniometry', 'goniometer', 'measuring range of motion', 'measuring range of movement', 'range of motion measurement', 'joint range measurement', 'rom measurement', 'universal goniometer', 'elbow range of motion', 'elbow goniometry'],
    'kine-assess', { mode: 'gonio', joint: 'elbow' }, GONIO_ELB_CAM,
    'The real elbow with a goniometer: the axis on the lateral epicondyle, the stationary arm along the humerus and the moving arm toward the radial styloid. Bend the elbow, or move the goniometer\'s axis off the epicondyle, and compare the reading with the true angle.',
    { tier: 'real', tierNote: GONIO_TIER_E, controls: [slider('angle', 'Elbow flexion (true angle)', 90, 0, 150, '°'), slider('offset', 'Goniometer axis moved along the arm', 0, -3, 3, ' cm', '+ toward the shoulder, − toward the hand.', 0.5)],
    predict: [
      { question: 'The goniometer axis is placed on the lateral epicondyle and both arms on their landmarks. Is the reading close to the true angle?', options: ['Yes, within a few degrees', 'No, it is out by 20° or more'], answer: 0, explain: 'With the axis and both arms on their landmarks the reading is within a few degrees of the joint angle; the landmarks are not exactly on the bones\' long axes, so a small difference remains.', setup: { angle: 90, offset: 0 }, reveal: { angle: 90, offset: 0 } },
      { question: 'If the arms stay on their landmarks, does moving the axis 3 cm up the arm change the reading?', options: ['Yes, by several degrees', 'No'], answer: 0, explain: 'With the axis off the joint the two arms no longer meet at the joint, so the angle between them changes. Palpate the landmarks every time.', setup: { angle: 90, offset: 0 }, reveal: { angle: 90, offset: 3 } },
    ] },
    [{ text: 'Elbow flexion is measured lying on the back with the forearm supinated: the goniometer axis over the lateral epicondyle, the stationary arm along the humerus toward the acromion, the moving arm along the radius toward the radial styloid; the usual range is 0–150° (AAOS).', sourceIds: ['norkin2016'] },
      { text: 'Repeat measurements by the same tester usually agree within about 5°; between testers they differ more.', sourceIds: ['gajdosik1987'] },
      { text: 'The reading is calculated from landmarks found on these bones; the acromion is off the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bgoniomet\\w*\\b(?![^.]{0,60}\\bknee\\b)', '\\bmeasur\\w* (the )?(joint )?range of (motion|movement)\\b(?![^.]{0,60}\\bknee\\b)', '\\belbow (range of (motion|movement)|rom)\\b'],
};
gonioE.play!.presets = [{ when: 'full flexion|fully bent', values: { angle: 150 } }, { when: 'error|misplac\\w*|wrong', values: { offset: 2.5 } }];

const gonioK: Concept = {
  ...custom('goniometry-knee', 'Goniometry: measuring knee range of movement', 'Kinesiology · Assessment',
    ['knee goniometry', 'knee range of motion', 'knee range of movement', 'knee flexion range', 'measuring knee flexion', 'knee rom'],
    'kine-assess', { mode: 'gonio', joint: 'knee' }, GONIO_KNEE_CAM,
    'The real knee with a goniometer: the axis on the lateral femoral epicondyle, the stationary arm toward the greater trochanter and the moving arm toward the lateral malleolus. Bend the knee, or move the axis, and compare the reading with the true angle.',
    { tier: 'real', tierNote: GONIO_TIER_K, controls: [slider('angle', 'Knee flexion (true angle)', 90, 0, 140, '°'), slider('offset', 'Goniometer axis moved along the thigh', 0, -3, 3, ' cm', '+ toward the hip, − toward the foot.', 0.5)],
    predict: [
      { question: 'With the goniometer correctly placed, the knee bent fully: is it within the usual range?', options: ['Yes: about 135°', 'No: under 100°'], answer: 0, explain: 'Normal knee flexion is about 0–135° (AAOS); the model bends to about 135° here.', setup: { angle: 60 }, reveal: { angle: 135 } },
      { question: 'Moving the axis 3 cm toward the hip, with the arms still on their landmarks, makes the reading:', options: ['Change by several degrees', 'Stay exactly the same'], answer: 0, explain: 'The arms no longer meet at the joint, so the angle between them changes. Palpate the epicondyle, trochanter and malleolus each time.', setup: { angle: 90, offset: 0 }, reveal: { angle: 90, offset: 3 } },
    ] },
    [{ text: 'Knee flexion is measured with the goniometer axis over the lateral femoral epicondyle, the stationary arm toward the greater trochanter and the moving arm toward the lateral malleolus (using the head of the fibula as a guide); the usual range is 0–135° (AAOS).', sourceIds: ['norkin2016'] },
      { text: 'Same-tester measures usually agree within about 5°. The landmarks are found on these bones and the reading is calculated from them.', sourceIds: ['gajdosik1987', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bgoniomet\\w*\\b[^.]{0,60}\\bknee\\b', '\\bknee\\b[^.]{0,40}\\bgoniomet\\w*', '\\bknee (range of (motion|movement)|rom)\\b', '\\bmeasur\\w*[^.]{0,30}\\bknee flexion\\b'],
};
gonioK.play!.presets = [{ when: 'full flexion|fully bent', values: { angle: 135 } }, { when: 'error|misplac\\w*|wrong', values: { offset: 2.5 } }];

const prrC: Concept = {
  ...custom('passive-to-resisted', 'Passive, active-assisted, active and resisted movement', 'Kinesiology · Assessment',
    ['passive movement', 'passive range of motion', 'prom', 'active assisted', 'active-assisted', 'aarom', 'active range of motion', 'arom', 'active movement', 'resisted movement', 'resisted exercise', 'resisted test', 'selective tension', 'contractile tissue', 'inert tissue', 'progression of exercise'],
    'kine-assess', { mode: 'prr' }, GONIO_ELB_CAM,
    'The real elbow moved four ways: by the therapist (passive), with help (active-assisted), by the person alone (active) and held against the therapist (resisted). Choose a painful structure to see which test hurts (selective tension).',
    { tier: 'real', tierNote: ASSESS_TIER + ' The capsule is drawn simply.', controls: [
      ch('stage', 'Movement', 'active', [['passive', 'Passive'], ['aarom', 'Active-assisted'], ['active', 'Active'], ['resisted', 'Resisted (isometric)']]),
      ch('lesion', 'Painful structure', 'none', [['none', 'None'], ['contractile', 'Biceps tendon (contractile)'], ['inert', 'Joint capsule (inert)']]), slider('flex', 'Elbow flexion', 90, 0, 150, '°')],
    predict: [
      { question: 'In passive elbow flexion, who supplies the force to lift the forearm and hand?', options: ['The therapist', 'The person\'s elbow flexors', 'Both equally'], answer: 0, explain: 'In passive movement the muscles stay relaxed and the therapist does all the work, so it can be used for grades 0 and 1 or to protect a repair.', setup: { stage: 'active' }, reveal: { stage: 'passive' } },
      { question: 'The biceps tendon is the painful structure. Which test hurts?', options: ['The resisted test', 'Passive movement', 'Neither'], answer: 0, explain: 'A resisted (isometric) test works the muscle and tendon without moving the joint; passive movement does not use them (Cyriax).', setup: { stage: 'passive', lesion: 'contractile' }, reveal: { stage: 'resisted', lesion: 'contractile' } },
      { question: 'The joint capsule is the painful structure. Which hurts?', options: ['Passive movement at the end of range', 'The resisted test in mid-range', 'Neither'], answer: 0, explain: 'Passive movement to the end of range stretches inert tissue such as the capsule; a resisted test in mid-range hardly stresses it.', setup: { stage: 'resisted', lesion: 'inert' }, reveal: { stage: 'passive', lesion: 'inert', flex: 145 } },
    ] },
    [{ text: 'Exercise progresses from passive movement (no muscle work) through active-assisted and active movement to resisted exercise as strength returns, roughly matching grades 0–1, 2, 3 and 4–5.', sourceIds: ['kisner2018', 'gardiner1981'] },
      { text: 'In selective tension testing, passive movement stretches inert tissues (capsule, ligament, bursa) and a resisted isometric test loads contractile tissues (muscle, tendon and their attachments); the pattern of pain points to the structure at fault.', sourceIds: ['cyriax1982', 'magee2014'] },
      { text: 'The torque of the forearm and hand weight comes from the measured lever arms; the therapist\'s resisting push and the 50% help are teaching values.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(passive|active[- ]assisted|active|resisted) (range of (motion|movement)|movement|exercise|test)s?\\b', '\\b(p|aa|a)rom\\b', '\\bselective tension\\b', '\\b(contractile|inert) (tissue|structure)s?\\b'],
};
prrC.avoid = ['\\bend[- ]feels?\\b'];
prrC.notFor = prrC.avoid;
prrC.play!.presets = [{ when: 'passive|prom', values: { stage: 'passive' } }, { when: 'active[- ]assist\\w*|aarom', values: { stage: 'aarom' } }, { when: 'resist\\w*', values: { stage: 'resisted' } }, { when: 'contractile|tendon', values: { lesion: 'contractile' } }, { when: 'inert|capsul\\w*|ligament', values: { lesion: 'inert' } }];
// the end-feel view keeps passive-movement wording about end-feels
endFeels.avoid = [...(endFeels.avoid ?? []), '\\b(active[- ]assisted|resisted|selective tension|contractile|inert)\\b'];

const positionsC: Concept = {
  ...custom('starting-positions', 'Starting positions: the five fundamental positions', 'Kinesiology · Assessment',
    ['starting position', 'starting positions', 'fundamental position', 'fundamental positions', 'derived position', 'derived positions', 'kneeling', 'half kneeling', 'stride standing', 'long sitting', 'hanging', 'lying', 'supine lying', 'prone lying'],
    'kine-posture', { mode: 'positions' }, POS_CAM,
    'The whole skeleton in each starting position. Choose one: the base of support, the height of the centre of gravity and the muscles that hold the position change.',
    { tier: 'real', tierNote: BODY_TIER + ' The bases of support and muscle work are described from Gardiner.', controls: [
      ch('pos', 'Position', 'standing', [['standing', 'Standing'], ['kneeling', 'Kneeling'], ['sitting', 'Sitting'], ['lying', 'Lying (supine)'], ['hanging', 'Hanging'], ['stride', 'Stride standing (derived)'], ['halfknee', 'Half kneeling (derived)'], ['prone', 'Prone lying (derived)']])],
    predict: [
      { question: 'Going from standing to kneeling, the centre of gravity:', options: ['Drops, and the position is more stable', 'Rises', 'Stays the same'], answer: 0, explain: 'Kneeling lowers the centre of gravity and lengthens the base, so it is more stable and needs less muscle work in the legs.', setup: { pos: 'standing' }, reveal: { pos: 'kneeling' } },
      { question: 'Which fundamental position needs the least muscle work to hold?', options: ['Lying', 'Sitting', 'Standing'], answer: 0, explain: 'Lying has the lowest centre of gravity and the largest base; almost no muscle work is needed.', setup: { pos: 'sitting' }, reveal: { pos: 'lying' } },
    ] },
    [{ text: 'Exercises start from one of five fundamental positions (standing, kneeling, sitting, lying and hanging) or a position derived from them; the choice sets the base of support, the height of the centre of gravity and how much muscle work holding the position needs.', sourceIds: ['gardiner1981'] },
      { text: 'The centre of gravity is calculated from Winter\'s segment masses on the posed skeleton.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(fundamental|derived|starting) positions?\\b', '\\b(half[- ])?kneeling\\b', '\\bstride standing\\b', '\\b(supine|prone|side) lying\\b', '\\bhanging\\b'],
};
positionsC.play!.presets = [{ when: '\\bkneeling', values: { pos: 'kneeling' } }, { when: 'sitting', values: { pos: 'sitting' } }, { when: 'supine|lying', values: { pos: 'lying' } }, { when: 'prone', values: { pos: 'prone' } }, { when: 'hanging', values: { pos: 'hanging' } }, { when: 'stride', values: { pos: 'stride' } }, { when: 'half[- ]kneel\\w*', values: { pos: 'halfknee' } }];

const kyphosisC: Concept = {
  ...custom('posture-kyphosis', 'Kyphotic posture', 'Kinesiology · Posture',
    ['kyphosis', 'kyphotic posture', 'thoracic kyphosis', 'hyperkyphosis', 'round back', 'hunchback', 'dowager hump', 'scheuermann', 'occiput to wall', 'occiput-to-wall'],
    'kine-posture', { mode: 'kyphosis' }, SIDE,
    'The whole skeleton from the side. Increase the thoracic kyphosis: the angle between the T1 and T12 end plates is measured on the vertebrae, and the occiput-to-wall distance grows. Ask the person to stand tall: a postural kyphosis corrects, a structural one does not.',
    { tier: 'real', tierNote: POST_TIER, controls: [
      ch('type', 'Type', 'postural', [['postural', 'Postural (flexible)'], ['structural', 'Structural (e.g. Scheuermann\'s)'], ['older', 'Older adult (osteoporotic)']]),
      slider('amount', 'Amount', 50, 0, 100, '%'), toggle('tall', 'Ask to stand tall')],
    predict: [
      { question: 'A teenager with a postural kyphosis is asked to stand tall. The kyphosis angle:', options: ['Returns to normal', 'Stays the same', 'Gets larger'], answer: 0, explain: 'A postural kyphosis is a habit, not a change in the bones, so it corrects actively; a structural one does not.', setup: { type: 'postural', amount: 70, tall: false }, reveal: { type: 'postural', amount: 70, tall: true } },
      { question: 'As the kyphosis increases, the occiput-to-wall distance:', options: ['Increases', 'Decreases', 'Stays at zero'], answer: 0, explain: 'The head is carried forward of the trunk, so with the heels and back on the wall the back of the head can no longer reach it.', setup: { amount: 0 }, reveal: { amount: 100 } },
    ] },
    [{ text: 'Thoracic kyphosis is measured as the angle between the upper end plate of T1 (or T4) and the lower end plate of T12 on a lateral X-ray; in adults it is about 20–45° and rises with age, and a postural kyphosis corrects actively while a structural kyphosis (e.g. Scheuermann\'s disease, osteoporotic wedge fractures) does not.', sourceIds: ['fon1980', 'kendall'] },
      { text: 'The occiput-to-wall distance is a simple clinical measure of thoracic kyphosis and forward head carriage. Angles here are measured on the posed vertebrae; the amount of curve added is a teaching value.', sourceIds: ['kendall', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(hyper)?kyphos\\w*\\b', '\\bkyphotic\\b', '\\bround(ed)? back\\b', '\\bdowager\\b', '\\bscheuermann\\w*\\b', '\\bocciput[- ]to[- ]wall\\b'],
};
kyphosisC.play!.presets = [{ when: 'scheuermann|structural|wedg\\w*', values: { type: 'structural', amount: 80 } }, { when: 'osteoporo\\w*|older|elderly|dowager', values: { type: 'older', amount: 80 } }, { when: 'postural|habit\\w*|slouch\\w*', values: { type: 'postural' } }];

const photoC: Concept = {
  ...custom('photogrammetry', 'Posture photogrammetry: angles from a side photograph', 'Kinesiology · Posture',
    ['photogrammetry', 'postural photogrammetry', 'posture photograph', 'craniovertebral angle', 'cva', 'forward head angle', 'shoulder angle', 'sapo', 'postural assessment software', 'posture grid', 'posture analysis'],
    'kine-posture', { mode: 'photo' }, SIDE,
    'The whole skeleton photographed from the side with markers on the tragus, C7, acromion, greater trochanter, lateral knee and lateral malleolus. Bring the head forward or round the upper back: the craniovertebral angle and the alignment angle change.',
    { tier: 'real', tierNote: POST_TIER + ' The markers sit on landmarks found on the bones (the tragus is estimated from the temporal bone).', controls: [
      slider('fwdHead', 'Forward head', 40, 0, 100, '%'), slider('kyph', 'Rounded upper back', 30, 0, 100, '%')],
    predict: [
      { question: 'As the head comes forward, the craniovertebral angle:', options: ['Gets smaller', 'Gets larger', 'Does not change'], answer: 0, explain: 'The tragus moves forward and down relative to C7, so the line from C7 to the tragus lies closer to the horizontal.', setup: { fwdHead: 0 }, reveal: { fwdHead: 100 } },
    ] },
    [{ text: 'In posture photogrammetry, markers on palpated landmarks are photographed from a standard position and angles are measured on the image; the craniovertebral angle (horizontal at C7 to the tragus) is the usual measure of forward head posture, with values below about 48–50° often taken as forward head posture.', sourceIds: ['ruivo2014', 'ferreira2010'] },
      { text: 'The angles are calculated from markers on landmarks found on these bones; the amount of forward head and rounding added is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bphotogrammetr\\w*\\b', '\\bcraniovertebral\\b', '\\bposture (photograph|photo|grid|analysis)\\w*\\b', '\\bsapo\\b'],
};

const cobbC: Concept = {
  ...custom('scoliosis-cobb', 'Scoliosis: Cobb angle and the forward bend test', 'Kinesiology · Posture',
    ['cobb angle', 'cobb', 'adams forward bend', 'adams test', 'forward bend test', 'scoliometer', 'angle of trunk rotation', 'atr', 'scoliosis screening', 'end vertebra', 'end vertebrae', 'rib hump measurement'],
    'kine-posture', { mode: 'cobb' }, BACK,
    'The whole skeleton seen from behind with a right thoracic curve. Change the curve: the Cobb angle is measured between the most tilted end vertebrae. Switch on the forward bend: the rotated ribs make a hump, and a scoliometer reads the angle of trunk rotation.',
    { tier: 'real', tierNote: POST_TIER + ' The angle of trunk rotation is estimated from the turn of the apical vertebra and its ribs.', controls: [slider('cobb', 'Size of the curve', 30, 0, 70, '°'), toggle('bend', 'Forward bend test (Adams)')],
    predict: [
      { question: 'A curve of 8° on X-ray. Is it called scoliosis?', options: ['No: scoliosis is 10° or more', 'Yes'], answer: 0, explain: 'Scoliosis is defined as a Cobb angle of at least 10° with vertebral rotation; smaller curves are spinal asymmetry.', setup: { cobb: 30 }, reveal: { cobb: 8 } },
      { question: 'In the forward bend test, the rib hump appears on which side for a right thoracic curve?', options: ['The right (convex) side', 'The left side', 'Neither'], answer: 0, explain: 'The vertebrae turn toward the convex side and carry the ribs with them, pushing the right ribs backward.', setup: { cobb: 35, bend: false }, reveal: { cobb: 35, bend: true } },
    ] },
    [{ text: 'The Cobb angle is measured on a standing X-ray between the upper end plate of the most tilted vertebra at the top of the curve and the lower end plate of the most tilted one at the bottom; scoliosis is a curve of 10° or more with rotation. In growing children, curves of about 25–40° are usually braced and larger ones may need surgery.', sourceIds: ['cobb1948', 'negrini2018'] },
      { text: 'In the forward bend (Adams) test the rib hump of the rotated thorax is seen from behind; a scoliometer reading of 7° corresponds to a Cobb angle of about 20° and is a common referral threshold.', sourceIds: ['bunnell1984', 'negrini2018'] },
      { text: 'Angles are measured on the posed vertebrae; the curve shape is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bcobb\\b', '\\badams\\b', '\\bforward[- ]bend(ing)? test\\b', '\\bscoliometer\\b', '\\bangle of trunk rotation\\b', '\\bend vertebra[e]?\\b'],
};
cobbC.play!.presets = [{ when: 'forward bend|adams|scoliometer|rib hump|trunk rotation', values: { bend: true } }, { when: 'mild|small', values: { cobb: 15 } }, { when: 'severe|large|surgery', values: { cobb: 55 } }];
lumbopelvic.avoid = [...(lumbopelvic.avoid ?? []), '\\b(adams|scolio\\w*|rib hump|cobb|scoliometer)\\b'];

const pregnancyC: Concept = {
  ...custom('posture-pregnancy', 'Posture in pregnancy', 'Kinesiology · Posture',
    ['pregnancy', 'pregnant', 'posture in pregnancy', 'pregnancy posture', 'antenatal posture', 'gravid', 'third trimester', 'back pain in pregnancy', 'pregnancy related low back pain'],
    'kine-posture', { mode: 'pregnancy' }, SIDE,
    'The whole skeleton from the side with the growing uterus in front of the lumbar spine. Move through the weeks: the centre of gravity moves forward, and the upper trunk leans back with more lumbar lordosis to bring it back over the feet.',
    { tier: 'real', tierNote: BODY_TIER + ' The uterus is drawn simply; its mass and position by week are teaching values.', controls: [slider('weeks', 'Week of pregnancy', 32, 0, 40, ''), toggle('adapt', 'Adapt the posture (lean back)')],
    predict: [
      { question: 'Without any change in posture, the growing uterus moves the centre of gravity:', options: ['Forward', 'Backward', 'Nowhere'], answer: 0, explain: 'Several kilograms are added in front of the spine, so the combined centre of gravity moves forward of the feet.', setup: { weeks: 0, adapt: false }, reveal: { weeks: 38, adapt: false } },
      { question: 'To keep the centre of gravity over the feet, a pregnant woman usually:', options: ['Leans the upper trunk back and increases lumbar lordosis', 'Leans forward', 'Bends the knees'], answer: 0, explain: 'The upper trunk leans back and the lumbar lordosis increases, bringing the centre of gravity back over the feet (Whitcome et al. 2007).', setup: { weeks: 38, adapt: false }, reveal: { weeks: 38, adapt: true } },
    ] },
    [{ text: 'In late pregnancy the added mass in front of the spine moves the centre of gravity forward; women compensate by leaning the upper trunk back and increasing lumbar lordosis, which keeps balance but increases the load on the lower lumbar joints.', sourceIds: ['whitcome2007'] },
      { text: 'The mass and position of the uterus by week are teaching values; the centre of gravity uses Winter\'s segment masses on the posed skeleton.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpregnan\\w*\\b', '\\bgravid\\b', '\\b(ante|post)natal\\b', '\\btrimester\\b'],
};
pregnancyC.play!.presets = [{ when: 'early|first trimester', values: { weeks: 12 } }, { when: 'late|third trimester|term', values: { weeks: 38 } }];

const markersC: Concept = {
  ...custom('motion-markers', '3D motion analysis: skin markers and joint angles', 'Biomechanics · Motion analysis',
    ['motion analysis', '3d motion analysis', 'three dimensional motion analysis', 'gait analysis', 'gait lab', 'motion capture', 'reflective markers', 'skin markers', 'marker set', 'plug-in gait', 'soft tissue artefact', 'soft tissue artifact', 'marker placement'],
    'kine-posture', { mode: 'markers' }, MARK_CAM,
    'The whole skeleton walking with skin markers on the right leg. Press Play: the knee angle found from the markers is drawn beside the true joint angle. Move the knee marker or switch on skin movement to see the errors.',
    { tier: 'real', tierNote: BODY_TIER + ' The markers sit on landmarks found on the bones (the pelvis marker is estimated); the walk uses typical joint angles (Perry); the skin movement is a teaching value.', controls: [
      slider('phase', 'Point in the gait cycle', 20, 0, 100, '%'), slider('misplace', 'Knee marker moved forward (+) or back (−)', 0, -3, 3, ' cm', undefined, 0.5), toggle('sta', 'Skin movement over the thigh')],
    predict: [
      { question: 'The knee marker is placed 2 cm too far forward. The knee angle from the markers:', options: ['Is wrong through the whole cycle', 'Is still correct', 'Is wrong only at heel strike'], answer: 0, explain: 'The thigh and shank lines both pass through the knee marker, so moving it changes both lines and the angle between them throughout the cycle.', setup: { misplace: 0, sta: false, phase: 70 }, reveal: { misplace: 2, sta: false, phase: 70 } },
    ] },
    [{ text: 'In 3D motion analysis, cameras track reflective skin markers on bony landmarks and joint angles are calculated from the segment lines they define; the Helen Hayes and similar marker sets are standard in clinical gait laboratories.', sourceIds: ['kadaba1990'] },
      { text: 'Because markers sit on skin, the skin moving over the bone (soft tissue artefact, largest on the thigh) and markers placed off their landmarks are the main sources of error.', sourceIds: ['leardini2005', 'dellacroce2005'] },
      { text: 'Here the knee angle is calculated in the side view from three markers; the amount of skin movement is a teaching value.', sourceIds: ['perry', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(3d |three[- ]dimensional )?motion (analysis|capture)\\b', '\\bgait (analysis|lab\\w*)\\b', '\\b(reflective|skin) markers?\\b', '\\bmarker (set|placement)\\b', '\\bsoft tissue artef\\w*\\b', '\\bsoft tissue artif\\w*\\b'],
};
markersC.avoid = ['\\b(trendelenburg|antalgic|hemiplegic|lurch\\w*|foot[- ]drop|parkinson\\w*|ataxic|scissor\\w*|crouch|waddl\\w*|steppage|circumduct\\w*)\\b'];
markersC.notFor = markersC.avoid;
markersC.play!.presets = [{ when: 'soft tissue|skin movement', values: { sta: true } }, { when: 'misplac\\w*|wrong place', values: { misplace: 2 } }];

const STAGE60_SOURCES = [
  { id: 'mrc1976', citation: 'Medical Research Council. (1976). Aids to the examination of the peripheral nervous system (Memorandum No. 45). Her Majesty\'s Stationery Office.' },
  { id: 'hislop2014', citation: 'Hislop, H. J., Avers, D., & Brown, M. (2014). Daniels and Worthingham\'s muscle testing: Techniques of manual examination and performance testing (9th ed.). Elsevier Saunders.' },
  { id: 'bohannon2005', citation: 'Bohannon, R. W. (2005). Manual muscle testing: Does it meet the standards of an adequate screening test? Clinical Rehabilitation, 19(6), 662-667.' },
  { id: 'norkin2016', citation: 'Norkin, C. C., & White, D. J. (2016). Measurement of joint motion: A guide to goniometry (5th ed.). F. A. Davis.' },
  { id: 'gajdosik1987', citation: 'Gajdosik, R. L., & Bohannon, R. W. (1987). Clinical measurement of range of motion: Review of goniometry emphasizing reliability and validity. Physical Therapy, 67(12), 1867-1872.' },
  { id: 'fon1980', citation: 'Fon, G. T., Pitt, M. J., & Thies, A. C. (1980). Thoracic kyphosis: Range in normal subjects. American Journal of Roentgenology, 134(5), 979-983.' },
  { id: 'ruivo2014', citation: 'Ruivo, R. M., Pezarat-Correia, P., & Carita, A. I. (2014). Cervical and shoulder postural assessment of adolescents between 15 and 17 years old and association with upper quadrant pain. Brazilian Journal of Physical Therapy, 18(4), 364-371.' },
  { id: 'ferreira2010', citation: 'Ferreira, E. A., Duarte, M., Maldonado, E. P., Burke, T. N., & Marques, A. P. (2010). Postural assessment software (PAS/SAPO): Validation and reliability. Clinics, 65(7), 675-681.' },
  { id: 'cobb1948', citation: 'Cobb, J. R. (1948). Outline for the study of scoliosis. Instructional Course Lectures, American Academy of Orthopaedic Surgeons, 5, 261-275.' },
  { id: 'bunnell1984', citation: 'Bunnell, W. P. (1984). An objective criterion for scoliosis screening. Journal of Bone and Joint Surgery (American), 66(9), 1381-1387.' },
  { id: 'negrini2018', citation: 'Negrini, S., Donzelli, S., Aulisa, A. G., et al. (2018). 2016 SOSORT guidelines: Orthopaedic and rehabilitation treatment of idiopathic scoliosis during growth. Scoliosis and Spinal Disorders, 13, 3.' },
  { id: 'whitcome2007', citation: 'Whitcome, K. K., Shapiro, L. J., & Lieberman, D. E. (2007). Fetal load and the evolution of lumbar lordosis in bipedal hominins. Nature, 450(7172), 1075-1078.' },
  { id: 'kadaba1990', citation: 'Kadaba, M. P., Ramakrishnan, H. K., & Wootten, M. E. (1990). Measurement of lower extremity kinematics during level walking. Journal of Orthopaedic Research, 8(3), 383-392.' },
  { id: 'leardini2005', citation: 'Leardini, A., Chiari, L., Della Croce, U., & Cappozzo, A. (2005). Human movement analysis using stereophotogrammetry. Part 3. Soft tissue artifact assessment and compensation. Gait & Posture, 21(2), 212-225.' },
  { id: 'dellacroce2005', citation: 'Della Croce, U., Leardini, A., Chiari, L., & Cappozzo, A. (2005). Human movement analysis using stereophotogrammetry. Part 4: Assessment of anatomical landmark misplacement and its effects on joint kinematics. Gait & Posture, 21(2), 226-237.' },
];

// ---------------------------------------------------------------------------------------------------------------
// Stage 61: normal gait in detail (step and stride, three planes, joint moments, muscle sequencing, sit-to-stand
// phases) and five more abnormal gaits beside a normal walker (Parkinsonian, ataxic, scissor, crouch, waddling)
// ---------------------------------------------------------------------------------------------------------------
const GAIT_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton walking with typical joint angles (Perry and Burnfield; Whittle); joint centres estimated from the bone shapes.';
const GAIT_SIDE_CAM = { position: [-3.6, 1.0, 0.3] as [number, number, number], target: [0, 0.75, 0.15] as [number, number, number] };
const PH = slider('phase', 'Position in the walking cycle', 10, 0, 100, '%', 'Right heel strike is 0%. Stance is about the first 60%.');

const gaitSpatial: Concept = {
  ...custom('gait-step-stride', 'Gait: step length, stride length, cadence and speed', 'Kinesiology · Gait',
    ['step length', 'stride length', 'step width', 'cadence', 'walking speed', 'gait speed', 'spatiotemporal', 'temporal and spatial gait', 'gait parameters', 'double support', 'stance phase', 'swing phase'],
    'kine-gait', { mode: 'spatial' }, GAIT_SIDE_CAM,
    'The whole skeleton walking with footprints on the floor. Change the step and the cadence: the step and stride lengths are measured from the walker\'s own legs, and the speed follows.',
    { tier: 'real', tierNote: GAIT_TIER + ' The floor moves with the planted foot, so the footprints come from the walker\'s legs; "Step length" scales the hip, knee and ankle swing.', controls: [
      PH, slider('step', 'Step length (share of the typical step)', 100, 50, 130, '%', undefined, 5), slider('cadence', 'Cadence', 110, 60, 140, ' steps/min', undefined, 5), ...BUILD],
    predict: [
      { question: 'A stride is:', options: ['Two steps: from one heel strike to the next of the same foot', 'One step', 'Half a step'], answer: 0, explain: 'A step runs from one foot\'s heel strike to the other\'s; a stride (one gait cycle) is two steps.', setup: { phase: 10 }, reveal: { phase: 10 } },
      { question: 'Shorter steps at the same cadence make the walking speed:', options: ['Slower', 'Faster', 'No different'], answer: 0, explain: 'Speed = stride length × cadence ÷ 2, so shorter steps at the same rate mean slower walking.', setup: { step: 100, cadence: 110 }, reveal: { step: 60, cadence: 110 } },
      { question: 'At the same height, raise the body mass from 70 to 130 kg (BMI 23 to 42). The steps become:', options: ['Shorter and wider, with longer stance', 'Longer and narrower', 'No different'], answer: 0, explain: 'Adults with obesity walk more slowly, with shorter and wider steps and more time with both feet down, which steadies a heavier, wider body (Spyropoulos et al. 1991; Browning and Kram 2007).', setup: { mass: 70, height: 175 }, reveal: { mass: 130, height: 175 } },
    ] },
    [{ text: 'A step runs from one heel strike to the next heel strike of the other foot and a stride from one heel strike to the next of the same foot; speed equals stride length times strides per unit time, and adults walk comfortably at about 1.2–1.4 m/s with about 100–120 steps a minute.', sourceIds: ['perry', 'whittle2007'] },
      { text: 'The footprints and lengths are measured from the posed skeleton walking with typical joint angles; the cadence is set by the slider.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(step|stride) (length|width)\\b', '\\bcadence\\b', '\\b(walking|gait) speed\\b', '\\bspatio-?temporal\\b', '\\bdouble support\\b'],
};
gaitSpatial.play!.presets = [{ when: 'short\\w* step|shuffl\\w*', values: { step: 60 } }, { when: 'long\\w* step', values: { step: 125 } }];

const gaitPlanes: Concept = {
  ...custom('gait-three-planes', 'Gait in three planes', 'Kinesiology · Gait',
    ['gait in three planes', 'sagittal plane gait', 'frontal plane gait', 'transverse plane gait', 'pelvic rotation in gait', 'pelvic obliquity in gait', 'pelvic drop', 'joint angles in gait', 'gait kinematics', 'determinants of gait'],
    'kine-gait', { mode: 'planes' }, GAIT_SIDE_CAM,
    'The whole skeleton walking, seen in one plane at a time: from the side for hip, knee and ankle angles, from the front for the pelvic drop and trunk sway, and from above for the turning of the pelvis and thorax. The curves give each angle through the cycle.',
    { tier: 'real', tierNote: GAIT_TIER, controls: [PH, ch('plane', 'Plane', 'sagittal', [['sagittal', 'Sagittal (from the side)'], ['frontal', 'Frontal (from the front)'], ['transverse', 'Transverse (from above)']]), ...BUILD],
    predict: [
      { question: 'When is the knee bent most during walking?', options: ['In mid swing (about 60°)', 'At heel strike', 'In midstance'], answer: 0, explain: 'The knee bends about 15–20° in loading and about 60° in swing, so the foot clears the floor.', setup: { plane: 'sagittal', phase: 30 }, reveal: { plane: 'sagittal', phase: 72 } },
      { question: 'In the frontal plane, during right stance the pelvis drops slightly on which side?', options: ['The left (swinging) side', 'The right side', 'Neither'], answer: 0, explain: 'The pelvis drops about 4° on the side of the swinging leg, controlled by the abductors of the standing hip.', setup: { plane: 'frontal', phase: 0 }, reveal: { plane: 'frontal', phase: 30 } },
    ] },
    [{ text: 'In the sagittal plane the hip moves from about 30° flexion to 10° extension, the knee flexes about 15–20° in loading and 60° in swing, and the ankle moves through about 10° dorsiflexion and 15–20° plantarflexion; in the frontal plane the pelvis drops a few degrees on the swing side; in the transverse plane the pelvis and thorax turn in opposite directions.', sourceIds: ['perry', 'whittle2007'] },
      { text: 'The angles are typical teaching values applied to the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(sagittal|frontal|transverse|coronal) plane\\b[^.]{0,40}\\b(gait|walk\\w*)\\b', '\\b(gait|walk\\w*)\\b[^.]{0,40}\\b(sagittal|frontal|transverse|three) planes?\\b', '\\bpelvic (rotation|obliquity|drop)\\b[^.]{0,40}\\b(gait|walk\\w*)\\b', '\\bgait kinematics\\b', '\\bdeterminants of gait\\b', '\\bjoint angles\\b[^.]{0,30}\\b(gait|walk\\w*)\\b'],
};
gaitPlanes.play!.presets = [{ when: 'frontal|coronal|obliquity|drop', values: { plane: 'frontal' } }, { when: 'transverse|rotation|turn', values: { plane: 'transverse' } }];

const gaitMoments: Concept = {
  ...custom('gait-moments', 'Gait: ground reaction force and joint moments', 'Biomechanics · Gait',
    ['joint moments in gait', 'gait kinetics', 'ground reaction force in gait', 'ground reaction force in walking', 'internal moment', 'external moment', 'force vector', 'gait moment', 'moments during walking'],
    'kine-gait', { mode: 'moments' }, GAIT_SIDE_CAM,
    'The whole skeleton walking with the force from the floor drawn under the right foot. Move through stance: where the force passes in front of or behind each joint decides which muscles must work, and the curves give the moments.',
    { tier: 'real', tierNote: GAIT_TIER + ' The ground reaction force is a typical shape (Winter); the moments are estimated from the force and its distance from each joint, leaving out the weight and acceleration of the leg.', controls: [slider('phase', 'Position in the walking cycle', 10, 0, 100, '%'), ...BUILD],
    predict: [
      { question: 'Just after heel strike (loading response), the force from the floor passes behind the knee. Which muscles must work?', options: ['The quadriceps (knee extensors)', 'The hamstrings', 'None'], answer: 0, explain: 'A force behind the knee tends to bend it, so the quadriceps work (lengthening) to control the knee.', setup: { phase: 35 }, reveal: { phase: 10 } },
      { question: 'Near push-off (about 50%), the largest moment is at the:', options: ['Ankle: the calf muscles', 'Hip', 'Knee'], answer: 0, explain: 'The force has moved to the forefoot, far in front of the ankle, so the ankle plantarflexor moment is largest (about 1.5 N·m/kg).', setup: { phase: 20 }, reveal: { phase: 50 } },
    ] },
    [{ text: 'The ground reaction force under one foot has two peaks of about 1.1 times body weight; its line relative to each joint shows the external moment, which the muscles must balance with an internal moment: knee extensors in loading response, ankle plantarflexors in terminal stance, hip extensors early and hip flexors late in stance.', sourceIds: ['winter', 'perry'] },
      { text: 'The moments here are estimated from the force and its perpendicular distance from each joint on the posed skeleton (a quasi-static method); inverse dynamics, which adds the leg\'s weight and acceleration, gives the typical values quoted.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(joint )?moments?\\b[^.]{0,40}\\b(gait|walk\\w*|stance)\\b', '\\bgait kinetics\\b', '\\bground reaction force\\b[^.]{0,40}\\b(gait|walk\\w*|stance|heel)\\b', '\\b(internal|external) moment\\b'],
};

const gaitMuscles: Concept = {
  ...custom('gait-muscles', 'Gait: muscle sequencing', 'Kinesiology · Gait',
    ['muscle activity in gait', 'muscles in gait', 'muscle sequencing', 'gait emg', 'muscles during walking', 'muscle action in walking', 'phasic muscle activity'],
    'kine-gait', { mode: 'muscles' }, GAIT_SIDE_CAM,
    'The whole skeleton walking with the main muscle groups of the right leg and back drawn see-through; each turns red when it works. Move through the cycle: each muscle works briefly, and often while lengthening.',
    { tier: 'real', tierNote: GAIT_TIER + ' The muscles are drawn as simple bands; when each works follows Perry and Burnfield.', controls: [PH],
    predict: [
      { question: 'Which muscle works just after heel strike to lower the forefoot to the floor?', options: ['Tibialis anterior (lengthening)', 'The calf', 'Gluteus medius'], answer: 0, explain: 'Tibialis anterior controls the foot as it lowers after heel strike; weakness causes foot slap.', setup: { phase: 35 }, reveal: { phase: 5 } },
      { question: 'What do the hamstrings do at the end of swing?', options: ['Slow the swinging leg (lengthening)', 'Push off', 'Lift the foot'], answer: 0, explain: 'In terminal swing the hamstrings decelerate the forward-swinging shank and thigh before heel strike.', setup: { phase: 60 }, reveal: { phase: 92 } },
    ] },
    [{ text: 'Muscle activity in walking is brief and well timed: hip extensors, quadriceps and tibialis anterior around heel strike, gluteus medius in early stance, the calf in mid and terminal stance, hip flexors at the start of swing, hamstrings at the end of swing; much of it is eccentric, controlling the movement.', sourceIds: ['perry', 'basmajian1985'] },
      { text: 'The timing is drawn as smooth bursts from published patterns; individuals and speeds differ.', sourceIds: ['perry'], status: 'illustrative' }]),
  patterns: ['\\bmuscle (sequenc\\w*|activ\\w*|action)\\b[^.]{0,40}\\b(gait|walk\\w*)\\b', '\\b(gait|walk\\w*)\\b[^.]{0,40}\\bmuscle (sequenc\\w*|activ\\w*|action)\\b', '\\bgait emg\\b', '\\bphasic\\b'],
};

const stsPhases: Concept = {
  ...custom('sit-to-stand-phases', 'Sit-to-stand: the four phases', 'Kinesiology · Gait',
    ['sit to stand phases', 'phases of sit to stand', 'rising from a chair phases', 'seat off', 'seat-off', 'flexion momentum', 'momentum transfer', 'sit-to-stand phases'],
    'kine-activity', { mode: 'emg', task: 'sts' }, ACT_CAM,
    'The whole skeleton standing up from a chair. Move through the task: flexion momentum, momentum transfer at seat-off, extension, and stabilisation, with the muscles that work in each.',
    { tier: 'real', tierNote: ACT_TIER, controls: [slider('phase', 'Point in the task', 20, 0, 100, '%'), MASS],
    predict: [
      { question: 'What happens in the first phase of rising from a chair?', options: ['The trunk leans forward while still seated', 'The knees straighten', 'The weight moves onto the arms'], answer: 0, explain: 'In flexion momentum the trunk leans forward to bring the body\'s weight over the feet before the buttocks leave the seat.', setup: { phase: 0 }, reveal: { phase: 25 } },
      { question: 'At seat-off, where is most of the body\'s weight?', options: ['Moving onto the feet', 'Still on the seat', 'On the arms'], answer: 0, explain: 'Momentum transfer: the weight shifts from the seat to the feet as the buttocks lift.', setup: { phase: 20 }, reveal: { phase: 37 } },
    ] },
    [{ text: 'Rising from a chair has four phases: flexion momentum (trunk forward), momentum transfer (seat-off), extension (hips and knees straighten) and stabilisation; the knee extensors and hip extensors are most active around seat-off.', sourceIds: ['schenkman1990', 'goulart1999'] },
      { text: 'Muscle activity is estimated from the joint moments on the posed skeleton.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bphases? of (the )?sit[- ]to[- ]stand\\b', '\\bsit[- ]to[- ]stand phases?\\b', '\\bseat[- ]off\\b', '\\bflexion momentum\\b', '\\bmomentum transfer\\b'],
};
stsPhases.play!.presets = [{ when: 'seat[- ]off|momentum transfer', values: { phase: 37 } }, { when: 'flexion momentum', values: { phase: 20 } }, { when: 'extension phase', values: { phase: 60 } }];
emgTasks.avoid = [...(emgTasks.avoid ?? []), '\\b(phases?|seat[- ]off|flexion momentum|momentum transfer)\\b'];

const gaitParkinson = gait('gait-parkinsonian', 'Parkinsonian gait', ['parkinsonian gait', 'parkinson gait', 'shuffling gait', 'festinating gait', 'festination', 'hypokinetic gait', 'freezing of gait'], 'parkinsonian', 'Stooped posture, short shuffling steps, knees bent, little arm swing and trunk rotation; steps may speed up (festination) or stop (freezing).',
  { question: 'Compared with normal walking, the steps in Parkinson\'s disease are:', options: ['Short and shuffling', 'Long and high', 'Wide-based'], answer: 0, explain: 'Hypokinesia reduces step length; the person compensates with a faster cadence (Morris et al. 1994).', setup: { phase: 20, problem: false }, reveal: { phase: 20, problem: true } });
const gaitAtaxic = gait('gait-ataxic', 'Ataxic (cerebellar) gait', ['ataxic gait', 'cerebellar gait', 'ataxia gait', 'drunken gait', 'staggering gait', 'wide based gait', 'wide-based gait'], 'ataxic', 'Cerebellar ataxia: a wide base, uneven step length and timing, the trunk sways and the arms are held out for balance.',
  { question: 'How does a person with cerebellar ataxia make walking steadier?', options: ['Walks with the feet further apart', 'Takes longer steps', 'Walks on the toes'], answer: 0, explain: 'Feet further apart give more room for the swaying body before balance is lost (Morton and Bastian 2004).', setup: { phase: 25, problem: false, view: 'front' }, reveal: { phase: 25, problem: true, view: 'front' } });
const gaitScissor = gait('gait-scissor', 'Scissor gait', ['scissor gait', 'scissoring', 'scissors gait', 'spastic diplegic gait', 'diplegic gait', 'adductor spasticity gait'], 'scissor', 'Spastic diplegia (e.g. cerebral palsy): tight hip adductors make the swinging leg cross in front of the other; knees bent, walking on the toes.',
  { question: 'Which muscles make the legs cross in scissor gait?', options: ['Spastic hip adductors', 'Weak hip adductors', 'Tight hip abductors'], answer: 0, explain: 'Spastic (overactive, tight) adductors pull the swinging thigh across the midline (Rodda and Graham 2001).', setup: { phase: 75, problem: false, view: 'front' }, reveal: { phase: 75, problem: true, view: 'front' } });
const gaitCrouch = gait('gait-crouch', 'Crouch gait', ['crouch gait', 'crouched gait', 'crouch', 'knee flexion gait'], 'crouch', 'Crouch gait (e.g. cerebral palsy): the hips and knees stay bent and the ankles dorsiflexed through stance; the quadriceps work hard to hold the bent knee.',
  { question: 'In crouch gait, why must the quadriceps work hard all through stance?', options: ['The knee stays bent, so the body\'s weight is behind it', 'The knee is locked straight', 'The hamstrings are weak'], answer: 0, explain: 'With the knee bent the force from the floor passes behind it, so a large knee extensor moment is needed (Gage et al. 2009).', setup: { phase: 30, problem: false }, reveal: { phase: 30, problem: true } });
const gaitWaddling = gait('gait-waddling', 'Waddling gait', ['waddling gait', 'waddle', 'myopathic gait', 'bilateral trendelenburg', 'duck gait'], 'waddling', 'Both hip abductors weak (e.g. muscular dystrophy, bilateral hip dysplasia): the pelvis drops on each swing side and the trunk sways over each standing hip; often more lumbar lordosis.',
  { question: 'Why does the trunk sway from side to side in a waddling gait?', options: ['To move the weight over each weak standing hip', 'Because the knees are stiff', 'To lengthen the step'], answer: 0, explain: 'Leaning over each standing hip brings the body\'s weight closer to that hip, so the weak abductors need less force on both sides.', setup: { phase: 30, problem: false, view: 'back' }, reveal: { phase: 30, problem: true, view: 'back' } });
gaitParkinson.patterns = ['\\bparkinson\\w*\\b[^.]{0,40}\\b(gait|walk\\w*|steps?)\\b', '\\b(shuffling|festinat\\w*|hypokinetic) (gait|steps?)\\b', '\\bfestination\\b', '\\bfreezing of gait\\b'];
gaitAtaxic.patterns = ['\\b(ataxic|cerebellar|drunken|staggering|wide[- ]based) gait\\b', '\\bataxia\\b[^.]{0,40}\\b(gait|walk\\w*)\\b'];
gaitScissor.patterns = ['\\bscissor\\w*\\b', '\\b(spastic )?diplegic gait\\b'];
gaitCrouch.patterns = ['\\bcrouch\\w*\\b[^.]{0,30}\\b(gait|walk\\w*)?'];
gaitWaddling.patterns = ['\\bwaddl\\w*\\b', '\\bmyopathic gait\\b', '\\bbilateral trendelenburg\\b'];

const addClaim = (c: Concept, text: string, sourceIds: string[]) => c.claims.push({ id: `c${c.claims.length + 1}`, layer: 'medicine', text, sourceIds, status: 'reference_supported' });
addClaim(gaitParkinson, 'In Parkinson\'s disease the basal ganglia cannot scale step size: steps are short, cadence rises to compensate, arm swing and trunk rotation are reduced, and the posture is flexed.', ['morris1994', 'perry']);
addClaim(gaitAtaxic, 'Cerebellar damage disturbs the timing and scaling of steps: a wide base, variable step length and direction, and trunk sway, worse on turning.', ['morton2004']);
addClaim(gaitScissor, 'In spastic diplegia, overactive hip adductors and internal rotators bring the swinging thigh across the midline, often with knee flexion and equinus.', ['rodda2001', 'gage2009']);
addClaim(gaitCrouch, 'Crouch gait is excessive knee flexion with hip flexion and ankle dorsiflexion through stance, common in older children with spastic diplegia; it raises the knee extensor demand.', ['rodda2001', 'gage2009']);
addClaim(gaitWaddling, 'Weakness of the hip abductors on both sides gives a bilateral Trendelenburg pattern: the pelvis drops on each swing side and the trunk shifts over each stance hip.', ['perry', 'magee2014']);

// ======================= stage 62: crutches, sport, neurological movement problems =======================
const CRUTCH_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton with two elbow crutches (drawn simply). The legs reach their feet and the hands their handgrips on the bones; the weight on each point is found by statics (no tipping) from Winter\'s segment masses. The move lengths and crutch positions are teaching values.';
const CRUTCH_CAM = { position: [-2.7, 1.25, 2.1] as [number, number, number], target: [0, 0.72, 0.1] as [number, number, number] };
const CRUTCH_VIEW = ch('view', 'Seen from', 'oblique', [['oblique', 'The side and front'], ['front', 'The front']]);
const crutchGaits: Concept = {
  ...custom('crutch-gaits', 'Crutch gaits', 'Kinesiology · Gait',
    ['crutch gait', 'crutch gaits', 'crutch walking', 'four point gait', 'four-point gait', 'two point gait', 'two-point gait', 'three point gait', 'three-point gait', 'swing to gait', 'swing-to gait', 'swing through gait', 'swing-through gait', 'gait with crutches', 'walking with crutches'],
    'kine-crutch', { mode: 'gait' }, CRUTCH_CAM,
    'The whole skeleton walking with two elbow crutches; the right leg is the affected leg. Choose a pattern and move through it: the arrows give how much of the body\'s weight each crutch and foot carries, and the blue outline is the base of support.',
    { tier: 'real', tierNote: CRUTCH_TIER, controls: [
      ch('pattern', 'Crutch pattern', 'four', [['four', 'Four-point'], ['two', 'Two-point'], ['three', 'Three-point, non-weight-bearing'], ['pwb', 'Three-point, partial weight-bearing'], ['swingto', 'Swing-to'], ['swingthrough', 'Swing-through']]),
      slider('phase', 'Point in the pattern', 0, 0, 100, '%', 'Each pattern is a set of moves; press Play to watch it.'),
      slider('load', 'Weight allowed on the right leg (partial weight-bearing)', 30, 0, 100, '%', 'Used by the partial weight-bearing pattern.', 5),
      MASS, CRUTCH_VIEW],
    predict: [
      { question: 'In the four-point gait, how many points are on the floor at every moment?', options: ['Three', 'Two', 'One'], answer: 0, explain: 'Only one crutch or foot moves at a time, so three points always touch the floor: slow but very stable.', setup: { pattern: 'four', phase: 0 }, reveal: { pattern: 'four', phase: 15 } },
      { question: 'In the non-weight-bearing three-point gait, what carries the body while the good leg steps?', options: ['The two crutches (the arms)', 'The affected leg', 'The good leg'], answer: 0, explain: 'The right leg is held off the floor, so while the good leg swings the whole weight goes through the hands on the crutches.', setup: { pattern: 'three', phase: 0 }, reveal: { pattern: 'three', phase: 75 } },
      { question: 'Which pattern is the fastest but needs the most strength and skill?', options: ['Swing-through', 'Four-point', 'Two-point'], answer: 0, explain: 'In swing-through both legs swing past the crutches on the arms: long steps, but strong arms, trunk control and balance are needed.', setup: { pattern: 'four', phase: 0 }, reveal: { pattern: 'swingthrough', phase: 70 } },
    ] },
    [{ text: 'Crutch gaits are chosen by how much weight each leg may take and by the person\'s strength and balance: four-point and two-point for weakness of both legs, three-point for one leg that may take no or part of the weight, swing-to and swing-through when both legs are weak and the arms are strong; the order from most stable to fastest is four-point, two-point, three-point, swing-to, swing-through.', sourceIds: ['pierson2013', 'kisner2018'] },
      { text: 'With elbow crutches the handgrip is set at about wrist height with the elbow bent about 15–30°; the arms carry a large share of the body\'s weight in the non-weight-bearing and swing gaits, so the triceps and the shoulder depressors must be strong.', sourceIds: ['pierson2013', 'osullivan2019'] },
      { text: 'The weights are found by statics on the posed skeleton; real people also use momentum, so the moving moments are rough.', sourceIds: ['z-anatomy', 'winter'], status: 'illustrative' }]),
  patterns: ['\\bcrutch\\w*\\b[^.]{0,40}\\b(gait|walk\\w*|pattern)\\b', '\\b(four|two|three)[- ]point (crutch )?gait\\b', '\\bswing[- ](to|through)\\b', '\\b(gait|walk\\w*)\\b[^.]{0,30}\\bcrutch\\w*\\b'],
};
crutchGaits.play!.presets = [{ when: 'four[- ]point', values: { pattern: 'four' } }, { when: 'two[- ]point', values: { pattern: 'two' } }, { when: 'three[- ]point', values: { pattern: 'three' } }, { when: 'partial', values: { pattern: 'pwb' } }, { when: 'swing[- ]to', values: { pattern: 'swingto' } }, { when: 'swing[- ]through', values: { pattern: 'swingthrough' } }];

const pwbC: Concept = {
  ...custom('partial-weight-bearing', 'Weight-bearing status: non-, touch-toe, partial and full', 'Kinesiology · Gait',
    ['partial weight bearing', 'partial weight-bearing', 'non weight bearing', 'non-weight-bearing', 'touch toe weight bearing', 'toe touch weight bearing', 'feather weight bearing', 'weight bearing as tolerated', 'full weight bearing', 'weight bearing status', 'pwb', 'nwb', 'ttwb', 'wbat', 'fwb'],
    'kine-crutch', { mode: 'pwb' }, CRUTCH_CAM,
    'The skeleton standing with two elbow crutches and the right (affected) foot on a bathroom scale. Set the weight on the right leg: the scale reads it, and the good leg and the crutches share the rest.',
    { tier: 'real', tierNote: CRUTCH_TIER, controls: [
      ch('rx', 'Prescription', 'pwb', [['nwb', 'Non-weight-bearing'], ['ttwb', 'Touch-toe (up to about 10%)'], ['pwb', 'Partial (here up to 50%)'], ['wbat', 'As tolerated'], ['fwb', 'Full']]),
      slider('load', 'Weight on the right leg', 30, 0, 100, '% of body weight', 'Press Play to shift the weight on and off the leg.', 5), MASS, CRUTCH_VIEW],
    predict: [
      { question: 'A 70 kg person is allowed 20 kg on the leg. About what share of body weight is that?', options: ['About 30%', 'About 10%', 'About 60%'], answer: 0, explain: '20 ÷ 70 is about 0.29, so about 30% of body weight; the rest goes through the good leg and the crutches.', setup: { rx: 'pwb', load: 0, mass: 70 }, reveal: { rx: 'pwb', load: 30, mass: 70 } },
      { question: 'When less weight goes on the affected leg, what takes more?', options: ['The crutches (the arms) and the good leg', 'Nothing: the body gets lighter', 'Only the good leg'], answer: 0, explain: 'The body weight does not change; the weight taken off the affected leg is shared between the good leg and the crutches.', setup: { load: 50 }, reveal: { load: 10 } },
    ] },
    [{ text: 'Weight-bearing orders range from non-weight-bearing (the foot does not touch), touch-toe or feather (the foot rests for balance), partial (a set amount, in kilograms or per cent of body weight), as tolerated, to full; a bathroom scale helps teach the load.', sourceIds: ['pierson2013', 'kisner2018'] },
      { text: 'People asked to bear partial weight often put much more on the leg than prescribed, even after training with a scale.', sourceIds: ['vasarhelyi2006'] },
      { text: 'The weights are found by statics on the posed skeleton: the body does not tip, so the forces under the feet and crutches balance the weight and its turning effects.', sourceIds: ['z-anatomy', 'winter'], status: 'illustrative' }]),
  patterns: ['\\b(partial|non|touch[- ]toe|toe[- ]touch|feather|full)[- ]weight[- ]bearing\\b', '\\bweight[- ]bearing (as tolerated|status)\\b', '\\b(pwb|nwb|ttwb|wbat|fwb)\\b'],
};
pwbC.play!.presets = [{ when: '\\bnon[- ]weight|\\bnwb\\b', values: { rx: 'nwb', load: 0 } }, { when: 'touch[- ]toe|toe[- ]touch|feather|ttwb', values: { rx: 'ttwb', load: 10 } }, { when: 'as tolerated|wbat', values: { rx: 'wbat', load: 70 } }, { when: '\\bfull\\b|fwb', values: { rx: 'fwb', load: 100 } }];

const crutchStairs: Concept = {
  ...custom('crutch-stairs', 'Stairs with crutches: up with the good, down with the bad', 'Kinesiology · Gait',
    ['stairs with crutches', 'crutches on stairs', 'stair climbing with crutches', 'up with the good', 'down with the bad', 'stair negotiation', 'ascending stairs crutches', 'descending stairs crutches'],
    'kine-crutch', { mode: 'stairs' }, { position: [-3.3, 1.25, 0.6] as [number, number, number], target: [0, 0.85, 0.2] as [number, number, number] },
    'The skeleton on stairs with two elbow crutches; the right leg is the affected leg. Going up, the good leg steps first; going down, the crutches and the affected leg go first. The good leg always does the lifting and lowering.',
    { tier: 'real', tierNote: CRUTCH_TIER + ' Stairs: rise 17 cm, going 28 cm.', controls: [
      ch('dir', 'Direction', 'up', [['up', 'Up'], ['down', 'Down']]), slider('phase', 'Point in the step', 0, 0, 100, '%', 'Press Play to watch.'), MASS],
    predict: [
      { question: 'Going up stairs with crutches, which moves first?', options: ['The good leg', 'The crutches and the affected leg', 'Both legs together'], answer: 0, explain: '"Up with the good": the strong leg steps up and lifts the body, then the crutches and the affected leg follow.', setup: { dir: 'up', phase: 0 }, reveal: { dir: 'up', phase: 25 } },
      { question: 'Going down, which moves first?', options: ['The crutches and the affected leg', 'The good leg'], answer: 0, explain: '"Down with the bad": the crutches and the affected leg go down first while the good leg bends to lower the body, its quadriceps working lengthening.', setup: { dir: 'down', phase: 0 }, reveal: { dir: 'down', phase: 25 } },
    ] },
    [{ text: 'On stairs the stronger leg leads going up and the crutches with the affected leg lead going down, so the stronger leg\'s extensors do the lifting (shortening) and the lowering (lengthening).', sourceIds: ['pierson2013', 'osullivan2019'] },
      { text: 'Stair negotiation needs much more knee flexion and knee extensor moment than level walking.', sourceIds: ['nadeau2003'] },
      { text: 'Positions on the stairs are teaching values; the weights come from statics on the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bstairs?\\b[^.]{0,40}\\bcrutch\\w*\\b', '\\bcrutch\\w*\\b[^.]{0,40}\\bstairs?\\b', '\\bup with the good\\b', '\\bdown with the bad\\b'],
};
crutchStairs.play!.presets = [{ when: '\\bdown\\b|descend\\w*', values: { dir: 'down' } }, { when: '\\bup\\b|ascend\\w*|climb\\w*', values: { dir: 'up' } }];

const SPORT_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; the legs and arms are placed on the bones (joint centres estimated from the bone shapes). Joint angles, timings and force shapes are typical published values; the measured numbers are said so.';
const SPORT_CAM = { position: [-3.3, 1.1, 0.9] as [number, number, number], target: [0, 0.85, 0.15] as [number, number, number] };
const runningC: Concept = {
  ...custom('running-gait', 'Running compared with walking', 'Biomechanics · Sport movements',
    ['running', 'running gait', 'jogging', 'sprinting', 'walking versus running', 'walk and run', 'flight phase', 'float phase', 'heel strike running', 'forefoot strike', 'rearfoot strike', 'running biomechanics'],
    'kine-sport', { mode: 'run' }, SPORT_CAM,
    'The whole skeleton on a treadmill: walking, jogging or sprinting. Running has a flight phase with no foot down, a shorter stance and a much larger force from the ground; the knee bends more in stance to absorb it.',
    { tier: 'real', tierNote: SPORT_TIER + ' Running angles after Novacheck (1998); force shapes after Cavanagh and Lafortune (1980).', controls: [
      ch('gait', 'Gait', 'jog', [['walk', 'Walking'], ['jog', 'Jogging'], ['sprint', 'Sprinting']]),
      ch('strike', 'Foot strike (running)', 'rear', [['rear', 'Heel (rearfoot)'], ['fore', 'Forefoot']]),
      slider('phase', 'Point in the cycle', 0, 0, 100, '%', 'Right foot strike is 0%. Press Play to watch it slowed down.'), slider('stature', 'Height', 175, 150, 200, ' cm', 'The skeleton is scaled to this height.', 1), slider('mass', 'Body mass', 70, 40, 150, ' kg', 'The arrows are drawn in newtons, so they grow with the mass; the outline widens with the BMI.', 1), { ...toggle('outline', 'Body outline (simplified)'), default: true }],
    predict: [
      { question: 'What does running have that walking never has?', options: ['A flight phase: both feet off the ground', 'A double support phase', 'A longer stance'], answer: 0, explain: 'In running each stance is under half the cycle, so between steps both feet are off the ground; walking always has a foot down, with both down for a moment (double support).', setup: { gait: 'walk', phase: 45 }, reveal: { gait: 'jog', phase: 45 } },
      { question: 'About how large is the peak force from the ground in jogging?', options: ['About 2–3 × body weight', 'About 1 × body weight', 'About 10 × body weight'], answer: 0, explain: 'The body must be stopped and launched again each step: the peak is about 2–3 times body weight, against about 1.1 in walking.', setup: { gait: 'walk', phase: 15 }, reveal: { gait: 'jog', phase: 15 } },
      { question: 'A runner goes from 70 to 110 kg. The peak force from the ground in newtons:', options: ['Rises by about the same share as the mass (about 57%)', 'Stays the same', 'Doubles'], answer: 0, explain: 'The peak is about the same multiple of body weight, so in newtons it grows with the mass: 2.5 × 70 × 9.81 ≈ 1720 N, against 2.5 × 110 × 9.81 ≈ 2700 N.', setup: { gait: 'jog', phase: 15, mass: 70 }, reveal: { gait: 'jog', phase: 15, mass: 110 } },
    ] },
    [{ text: 'Running differs from walking by a flight (float) phase instead of double support; stance falls from about 60% of the cycle in walking to about 40% in jogging and 30% or less in sprinting, and the knee flexes about 40–45° in stance.', sourceIds: ['novacheck1998'] },
      { text: 'The vertical ground reaction force in running peaks at about 2–3 times body weight; a heel (rearfoot) strike adds a sharp impact peak early in stance, which a forefoot strike lacks.', sourceIds: ['cavanagh1980', 'munro1987'] },
      { text: 'Angles and force shapes are typical values on the posed skeleton; the rise and fall of the body is measured on it.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(running|jogging|sprint\\w*)\\b', '\\b(flight|float) phase\\b', '\\b(fore|rear)foot strike\\b', '\\bwalk\\w*\\b[^.]{0,20}\\b(versus|vs|and|or|compared with)\\b[^.]{0,10}\\brun\\w*\\b'],
};
runningC.play!.presets = [{ when: 'sprint\\w*', values: { gait: 'sprint' } }, { when: 'forefoot', values: { strike: 'fore' } }];

const jumpC: Concept = {
  ...custom('jump-landing', 'Jumping and landing', 'Biomechanics · Sport movements',
    ['jumping', 'vertical jump', 'countermovement jump', 'jump landing', 'landing', 'drop landing', 'soft landing', 'stiff landing', 'knee valgus landing', 'dynamic knee valgus', 'acl injury landing', 'triple extension', 'plyometric', 'plyometrics'],
    'kine-sport', { mode: 'jump' }, { position: [-4.7, 1.35, 1.0] as [number, number, number], target: [0, 1.12, 0.1] as [number, number, number] },
    'The whole skeleton doing a countermovement jump and landing. The take-off speed decides the height; on landing, the deeper the hips and knees bend the longer the stopping distance and the smaller the force. Switch on "knees fall in" to see dynamic knee valgus.',
    { tier: 'real', tierNote: SPORT_TIER + ' Take-off speed, flight time and the average landing force are calculated; the force curve is a teaching shape.', controls: [
      slider('phase', 'Point in the jump', 0, 0, 100, '%', 'Press Play to watch.'), slider('height', 'Jump height', 35, 10, 60, ' cm', undefined, 5),
      ch('land', 'Landing', 'soft', [['soft', 'Soft: hips and knees bend'], ['stiff', 'Stiff: little bend']]), toggle('valgus', 'Knees fall in on landing (dynamic valgus)'),
      ch('view', 'Seen from', 'side', [['side', 'The side'], ['front', 'The front']]), MASS],
    predict: [
      { question: 'Landing with a deep bend of the hips and knees instead of stiff legs makes the force from the ground:', options: ['Smaller: the body stops over a longer distance', 'Larger', 'The same'], answer: 0, explain: 'The same speed is lost either way; spreading the stop over a longer distance (and time) lowers the force: average force = m g (1 + h ÷ d).', setup: { land: 'stiff', phase: 72 }, reveal: { land: 'soft', phase: 72 } },
      { question: 'Knees falling inward on landing (dynamic knee valgus) strains which ligament most?', options: ['The anterior cruciate ligament (ACL)', 'The posterior cruciate ligament', 'The lateral collateral ligament'], answer: 0, explain: 'Knee valgus with the knee near straight loads the ACL; it is a risk factor for ACL injury, especially in female athletes (Hewett et al. 2005).', setup: { valgus: false, view: 'front', phase: 74 }, reveal: { valgus: true, view: 'front', phase: 74 } },
    ] },
    [{ text: 'In a countermovement jump the body first drops (the muscles lengthen and store elastic energy), then the hips, knees and ankles extend together; the take-off speed v sets the rise of the centre of gravity, h = v² ÷ 2g.', sourceIds: ['linthorne2001', 'hall2019'] },
      { text: 'Landing forces are larger with stiff legs and smaller with more hip and knee flexion, because the body is stopped over a longer distance and time.', sourceIds: ['devita1992'] },
      { text: 'Knee valgus at landing predicted anterior cruciate ligament injury in female athletes; landing training that keeps the knee over the foot reduces it.', sourceIds: ['hewett2005'] },
      { text: 'The stopping distance is measured as the drop of the pelvis on the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bjump\\w*\\b', '\\blanding\\b', '\\b(dynamic )?knee valgus\\b', '\\btriple extension\\b', '\\bplyometric\\w*\\b', '\\bcountermovement\\b'],
};
jumpC.play!.presets = [{ when: 'stiff', values: { land: 'stiff' } }, { when: 'valgus|fall\\w* in|acl', values: { valgus: true, view: 'front', phase: 74 } }, { when: 'land\\w*', values: { phase: 72 } }];

const throwC: Concept = {
  ...custom('throwing', 'Overarm throwing and the kinetic chain', 'Biomechanics · Sport movements',
    ['throwing', 'overarm throw', 'overhead throw', 'pitching', 'baseball pitch', 'kinetic chain', 'sequential movement', 'summation of speed', 'proximal to distal sequencing', 'layback', 'cocking phase', 'throwing phases', 'bowling action'],
    'kine-sport', { mode: 'throw' }, { position: [-2.4, 1.5, 2.6] as [number, number, number], target: [0, 0.95, 0.5] as [number, number, number] },
    'The whole skeleton throwing overarm (right-handed). Move through the phases: the pelvis turns first, then the trunk, then the elbow straightens and the shoulder turns in, each starting as the one before it is fastest. The ball speed is measured from the hand on the model.',
    { tier: 'real', tierNote: SPORT_TIER + ' Turning speeds and timing after Fleisig et al. (1995, 1999); the ball speed is measured from the hand\'s movement on the posed skeleton.', controls: [
      slider('phase', 'Point in the throw', 0, 0, 100, '%', 'Slowed down most around release. Press Play to watch.'),
      ch('chain', 'Body', 'full', [['full', 'Whole body (legs, pelvis, trunk, arm)'], ['arm', 'Arm only']]),
      ch('view', 'Seen from', 'side', [['side', 'The side and front'], ['above', 'Above']])],
    predict: [
      { question: 'In a good throw, which part reaches its top turning speed first?', options: ['The pelvis', 'The shoulder', 'The elbow'], answer: 0, explain: 'The chain runs from the big, slow parts near the ground to the small, fast ones: pelvis, then trunk, then elbow, then the shoulder turning in just before release.', setup: { phase: 20, chain: 'full' }, reveal: { phase: 45, chain: 'full', view: 'above' } },
      { question: 'Throwing with the arm only (no leg, pelvis or trunk turn) makes the ball:', options: ['Slower', 'Faster', 'No different'], answer: 0, explain: 'Each part adds its speed to the next (summation); leaving out the legs and trunk loses that, and the shoulder and elbow must work harder for less speed.', setup: { chain: 'full', phase: 70 }, reveal: { chain: 'arm', phase: 70 } },
    ] },
    [{ text: 'The overarm throw is described in phases: wind-up, stride, arm cocking (the shoulder reaches about 165–180° of external rotation), acceleration to ball release, deceleration and follow-through; peak turning speeds come in order from the pelvis (about 650 °/s) to the trunk (about 1100 °/s), elbow extension (about 2300 °/s) and shoulder internal rotation (about 7000 °/s).', sourceIds: ['fleisig1995', 'fleisig1999'] },
      { text: 'This proximal-to-distal sequence (the kinetic chain) lets each segment add speed to the next; the posterior rotator cuff works lengthening to slow the arm after release, and the medial (ulnar collateral) ligament of the elbow is loaded in late cocking.', sourceIds: ['putnam1993', 'fleisig1995'] },
      { text: 'Angles over time are built from the published peak speeds and timings and played on the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bthrow\\w*\\b', '\\bpitch(ing|er)\\b', '\\bkinetic chain\\b', '\\bproximal[- ]to[- ]distal\\b', '\\blayback\\b', '\\bcocking\\b', '\\bsummation of (speed|velocit\\w*|forces?)\\b'],
};
throwC.play!.presets = [{ when: 'arm only', values: { chain: 'arm' } }, { when: 'cocking|layback', values: { phase: 61 } }, { when: 'release|accelerat\\w*', values: { phase: 70 } }, { when: 'decelerat\\w*', values: { phase: 78 } }, { when: 'follow', values: { phase: 92 } }];

const TONE_TIER = 'Real bones (Z-Anatomy lower humerus, ulna and radius); the elbow axis and the biceps insertion are measured on these bones. The examiner holds the forearm, so its weight is not counted. The resistance for each kind of tone and each grade is a teaching value.';
const TONE_CAM = { position: [-0.95, 0.06, 0.32] as [number, number, number], target: [0, 0.0, 0.08] as [number, number, number] };
const toneControls = (def: string): PlayControl[] => [
  ch('tone', 'Tone', def, [['normal', 'Normal'], ['spastic', 'Spasticity'], ['rigid', 'Rigidity: lead-pipe'], ['cogwheel', 'Rigidity: cogwheel'], ['hypo', 'Hypotonia (low tone)']]),
  slider('speed', "Examiner's speed of movement", 200, 20, 400, '°/s', 'Slow about 20°/s; fast about 200–400°/s (as fast as possible).', 10),
  slider('pos', 'Point in the movement', 0, 0, 100, '%', 'The examiner straightens the elbow (0–45%), holds, then bends it back. Press Play to watch.'),
  ch('mas', 'Spasticity grade (Modified Ashworth)', '2', [['1', '1'], ['1+', '1+'], ['2', '2'], ['3', '3'], ['4', '4']]),
];
const toneConcept = (id: string, title: string, trig: string[], def: string, caption: string, predict: PredictSpec[], claims: { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' }[], pats: string[]): Concept => ({
  ...custom(id, title, 'Kinesiology · Neurological movement problems', trig, 'kine-tone', { tone: def }, TONE_CAM, caption,
    { tier: 'real', tierNote: TONE_TIER, controls: toneControls(def), predict }, claims),
  patterns: pats,
});
const spasticityC = toneConcept('spasticity', 'Spasticity: velocity-dependent resistance', ['spasticity', 'spastic', 'modified ashworth', 'ashworth scale', 'tardieu', 'clasp knife', 'clasp-knife', 'velocity dependent', 'hypertonia', 'stretch reflex hyperexcitability', 'catch'], 'spastic',
  'The examiner straightens the elbow passively on real bones. In spasticity the stretched elbow flexors catch: the faster the stretch, the sooner and harder the catch. Compare a slow and a fast movement, and the Modified Ashworth grades.',
  [
    { question: 'The examiner moves the elbow faster. What happens to the catch?', options: ['It comes earlier and is stronger', 'It goes away', 'Nothing changes'], answer: 0, explain: 'Spasticity is velocity-dependent: a faster stretch drives the stretch reflex harder, so it catches sooner (Lance 1980).', setup: { tone: 'spastic', mas: '2', speed: 60, pos: 30 }, reveal: { tone: 'spastic', mas: '2', speed: 350, pos: 30 } },
    { question: 'A catch, then the resistance suddenly gives way, is called:', options: ['The clasp-knife response', 'Lead-pipe rigidity', 'Cogwheeling'], answer: 0, explain: 'In clasp-knife spasticity the resistance builds after the catch, then gives, like a folding knife.', setup: { tone: 'spastic', mas: '1+', speed: 250, pos: 10 }, reveal: { tone: 'spastic', mas: '1+', speed: 250, pos: 35 } },
  ],
  [{ text: 'Spasticity is a velocity-dependent increase in the tonic stretch reflexes with exaggerated tendon jerks, one sign of an upper motor neuron lesion.', sourceIds: ['lance1980'] },
    { text: 'The Modified Ashworth Scale grades resistance to passive movement from 0 to 4 (with 1+); the Modified Tardieu Scale compares the angle of catch at a fast stretch (R1) with the full range at a slow stretch (R2).', sourceIds: ['bohannon1987', 'boyd1999'] },
    { text: 'The size of the reflex and its threshold for each grade are teaching values on the real elbow.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\bspastic\\w*\\b', '\\b(modified )?ashworth\\b', '\\btardieu\\b', '\\bclasp[- ]knife\\b', '\\bvelocity[- ]dependent\\b', '\\bhypertoni\\w*\\b']);
spasticityC.play!.presets = [{ when: 'grade 1\\+|\\b1\\+', values: { mas: '1+' } }, { when: 'grade 3', values: { mas: '3' } }, { when: 'grade 4', values: { mas: '4' } }, { when: 'slow', values: { speed: 20 } }];
const rigidityC = toneConcept('rigidity', 'Rigidity: lead-pipe and cogwheel', ['rigidity', 'lead pipe rigidity', 'lead-pipe rigidity', 'cogwheel rigidity', 'cogwheeling', 'parkinsonian rigidity', 'extrapyramidal rigidity'], 'rigid',
  'The examiner moves the elbow passively on real bones. In rigidity the resistance is the same through the whole range, in both directions and at any speed (lead-pipe); with a tremor riding on it, it gives in small steps (cogwheel).',
  [
    { question: 'In lead-pipe rigidity, what happens to the resistance when the examiner moves faster?', options: ['It stays about the same', 'It rises a lot', 'It disappears'], answer: 0, explain: 'Unlike spasticity, rigidity does not depend on the speed of the stretch, and it is felt in both directions.', setup: { tone: 'rigid', speed: 40, pos: 25 }, reveal: { tone: 'rigid', speed: 350, pos: 25 } },
    { question: 'Cogwheel rigidity is felt as:', options: ['A ratchet-like, jerky give through the range', 'A catch then a release', 'No resistance at all'], answer: 0, explain: 'A tremor riding on the rigidity makes the resistance give in small steps, like a cogwheel.', setup: { tone: 'rigid', pos: 25 }, reveal: { tone: 'cogwheel', pos: 25 } },
  ],
  [{ text: 'Rigidity is increased resistance to passive movement that is present through the whole range, in both flexors and extensors, and does not depend on the speed of movement; it is a cardinal sign of Parkinson\'s disease, and a superimposed tremor gives cogwheeling.', sourceIds: ['kandel2021', 'osullivan2019'] },
    { text: 'The sizes of the resistance are teaching values on the real elbow.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\brigidity\\b', '\\blead[- ]pipe\\b', '\\bcog[- ]?wheel\\w*\\b']);
rigidityC.play!.presets = [{ when: 'cog[- ]?wheel', values: { tone: 'cogwheel' } }];
const hypotoniaC = toneConcept('hypotonia', 'Hypotonia (low tone)', ['hypotonia', 'hypotonic', 'low tone', 'flaccid', 'flaccidity', 'floppy', 'decreased tone', 'flaccid paralysis'], 'hypo',
  'The examiner moves the elbow passively on real bones. In hypotonia there is less resistance than normal, and the elbow can be pushed a little past straight.',
  [
    { question: 'Compared with normal, a hypotonic elbow moved passively feels:', options: ['Floppy: less resistance, and it goes past its usual range', 'Stiff', 'Ratchety'], answer: 0, explain: 'Low tone means little resistance to passive movement; joints may be pushed past their usual end of range.', setup: { tone: 'normal', pos: 40 }, reveal: { tone: 'hypo', pos: 40 } },
  ],
  [{ text: 'Hypotonia is decreased resistance to passive movement; it is seen with lower motor neuron lesions, cerebellar disease, and early after a stroke or spinal cord injury (spinal shock), when the limb is flaccid.', sourceIds: ['kandel2021', 'osullivan2019'] },
    { text: 'The sizes of the resistance are teaching values on the real elbow.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\bhypoton\\w*\\b', '\\bflaccid\\w*\\b', '\\blow (muscle )?tone\\b', '\\bfloppy\\b']);

const NEURO_TIER = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. The patterns follow published descriptions; their angles, sizes and rates are teaching values, said so on screen.';
const NEURO_CAM = { position: [-2.2, 1.35, 2.3] as [number, number, number], target: [0, 1.05, 0.1] as [number, number, number] };
const synergyC: Concept = {
  ...custom('synergy-patterns', 'Synergy patterns after a stroke', 'Kinesiology · Neurological movement problems',
    ['synergy', 'synergy pattern', 'synergy patterns', 'flexor synergy', 'extensor synergy', 'brunnstrom', 'brunnstrom stages', 'mass movement', 'abnormal synergy', 'obligatory synergy', 'stereotyped movement'],
    'kine-neuro', { mode: 'synergy' }, NEURO_CAM,
    'The whole skeleton with the right side affected by a stroke. Ask for one movement: when the movement is tied to the synergy, the whole pattern comes with it. Slide "How tied" down to see the recovery of separate joint movements.',
    { tier: 'real', tierNote: NEURO_TIER, controls: [
      ch('limb', 'Limb', 'arm', [['arm', 'Arm'], ['leg', 'Leg']]),
      ch('pattern', 'Synergy', 'flexor', [['flexor', 'Flexor synergy'], ['extensor', 'Extensor synergy']]),
      slider('tied', 'How tied the movement is to the synergy', 100, 0, 100, '%', '100%: only the whole pattern (Brunnstrom stage 3); 0%: each joint moves on its own.', 5),
      slider('effort', 'Effort', 100, 0, 100, '%', 'Press Play to watch the attempt.', 5)],
    predict: [
      { question: 'A person in the flexor synergy is asked to bring the hand to the mouth. The shoulder also:', options: ['Abducts and turns out', 'Stays still', 'Pulls across the body and turns in'], answer: 0, explain: 'In the arm flexor synergy the elbow and wrist flex together with shoulder abduction, lateral rotation and shoulder blade retraction (Brunnstrom).', setup: { limb: 'arm', pattern: 'flexor', tied: 100, effort: 0 }, reveal: { limb: 'arm', pattern: 'flexor', tied: 100, effort: 100 } },
      { question: 'In the leg extensor synergy, the ankle:', options: ['Points down and turns in', 'Lifts up', 'Stays neutral'], answer: 0, explain: 'Hip and knee extension come with ankle plantarflexion and inversion: the leg is long and stiff, so in walking the foot catches (hence circumduction).', setup: { limb: 'leg', pattern: 'extensor', tied: 100, effort: 0 }, reveal: { limb: 'leg', pattern: 'extensor', tied: 100, effort: 100 } },
    ] },
    [{ text: 'After a stroke, voluntary movement often returns first as stereotyped flexor and extensor synergies, then gradually as separate joint movements; Brunnstrom described the stages, from flaccidity through synergy dominance with peak spasticity to near-normal isolated control.', sourceIds: ['brunnstrom1970', 'twitchell1951'] },
      { text: 'Arm flexor synergy: shoulder blade retraction and elevation, shoulder abduction and lateral rotation, elbow flexion, forearm supination, wrist and finger flexion. Leg extensor synergy: hip extension, adduction and medial rotation, knee extension, ankle plantarflexion and inversion, toe flexion.', sourceIds: ['brunnstrom1970', 'osullivan2019'] },
      { text: 'The angles of each pattern are teaching values on the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bsynerg\\w*\\b', '\\bbrunnstrom\\b', '\\bmass (movement|pattern)s?\\b'],
};
synergyC.play!.presets = [{ when: '\\b(leg|lower limb|hip|knee|ankle)\\b', values: { limb: 'leg' } }, { when: 'extensor', values: { pattern: 'extensor' } }, { when: 'flexor', values: { pattern: 'flexor' } }];

const ataxiaC: Concept = {
  ...custom('limb-ataxia', 'Limb ataxia: the finger-nose-finger test', 'Kinesiology · Neurological movement problems',
    ['ataxia', 'limb ataxia', 'cerebellar ataxia', 'finger nose test', 'finger-nose test', 'finger nose finger', 'finger-nose-finger', 'dysmetria', 'past pointing', 'past-pointing', 'intention tremor', 'decomposition of movement', 'incoordination', 'coordination test'],
    'kine-neuro', { mode: 'ataxia' }, NEURO_CAM,
    'The whole skeleton doing the finger-nose-finger test with the right hand. With cerebellar ataxia the fingertip overshoots the target, wobbles more as it gets near, and takes a broken path; the orange line is its path, the green line a smooth one.',
    { tier: 'real', tierNote: NEURO_TIER + ' The arm is placed on the bones; its path is measured.', controls: [
      { ...toggle('ataxia', 'Cerebellar ataxia'), default: true }, slider('sev', 'Severity', 60, 0, 100, '%', undefined, 5),
      slider('phase', 'Point in the test', 25, 0, 100, '%', 'Nose to finger (0–50%), finger back to nose (50–100%). Press Play.')],
    predict: [
      { question: 'With cerebellar ataxia, what happens as the fingertip nears the examiner\'s finger?', options: ['It overshoots and wobbles more', 'It moves straighter', 'It stops short and stays still'], answer: 0, explain: 'Dysmetria (often overshooting) and intention tremor, which grows as the target gets near, are signs of cerebellar damage on the same side.', setup: { ataxia: false, phase: 35 }, reveal: { ataxia: true, phase: 35 } },
    ] },
    [{ text: 'Cerebellar damage disturbs the timing and scaling of movement: reaching overshoots or undershoots the target (dysmetria), a tremor grows as the hand nears it (intention tremor), and multi-joint movements break into parts (decomposition); the signs are on the same side as the lesion.', sourceIds: ['bastian2006', 'holmes1939'] },
      { text: 'The overshoot and tremor sizes are teaching values; the fingertip path is measured on the posed arm.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bfinger[- ](to[- ])?nose\\b', '\\bdysmetri\\w*\\b', '\\bpast[- ]pointing\\b', '\\bintention tremor\\b', '\\bdecomposition\\b', '\\b(limb|cerebellar) ataxia\\b', '\\bataxi\\w*\\b'],
  avoid: ['\\b(gait|walk\\w*)\\b'],
};

const choreaC: Concept = {
  ...custom('chorea', 'Chorea', 'Kinesiology · Neurological movement problems',
    ['chorea', 'choreiform', 'choreic movements', 'huntington', "huntington's disease", 'sydenham', 'dyskinesia', 'levodopa induced dyskinesia', 'involuntary movements', 'hyperkinetic movement', 'motor impersistence'],
    'kine-neuro', { mode: 'chorea' }, NEURO_CAM,
    'The whole skeleton with chorea: brief, irregular movements that flow from one part of the body to another without a pattern. The graph sets it against a regular tremor.',
    { tier: 'real', tierNote: NEURO_TIER, controls: [slider('sev', 'Severity', 60, 0, 100, '%', undefined, 5), slider('phase', 'Moment shown (when paused)', 30, 0, 100, '%', 'Press Play to watch the movements.')],
    predict: [
      { question: 'How does chorea differ from a tremor?', options: ['It is irregular and moves from part to part; a tremor is a regular, rhythmic wave', 'It is faster and regular', 'There is no difference'], answer: 0, explain: 'Chorea is unpredictable and flowing; a tremor goes to and fro at a steady rate (the graph shows both).', setup: { sev: 0 }, reveal: { sev: 70 } },
    ] },
    [{ text: 'Chorea is a continuous flow of brief, irregular, purposeless movements that pass unpredictably from one body part to another; it arises from the basal ganglia, as in Huntington\'s disease, Sydenham\'s chorea and levodopa-induced dyskinesia.', sourceIds: ['walker2011', 'kandel2021'] },
      { text: 'The movement on the model is built from slow waves of unrelated rates; it is an illustration, not a recording.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bchore\\w*\\b', '\\bhuntington\\w*\\b', '\\bsydenham\\w*\\b', '\\bdyskinesi\\w*\\b', '\\bhyperkinetic\\b'],
};

const tremorC: Concept = {
  ...custom('tremor', 'Tremor: rest, postural and intention', 'Kinesiology · Neurological movement problems',
    ['tremor', 'tremors', 'rest tremor', 'resting tremor', 'pill rolling', 'pill-rolling', 'postural tremor', 'essential tremor', 'action tremor', 'kinetic tremor', 'parkinsonian tremor'],
    'kine-neuro', { mode: 'tremor' }, NEURO_CAM,
    'The whole skeleton with a tremor of the right wrist. A rest tremor shows with the arm relaxed and lessens on reaching; a postural tremor shows with the arms held out; an intention tremor grows as the hand nears a target.',
    { tier: 'real', tierNote: NEURO_TIER, controls: [
      ch('kind', 'Kind of tremor', 'rest', [['rest', 'Rest (Parkinson\'s disease)'], ['postural', 'Postural (essential tremor)'], ['intention', 'Intention (cerebellar)']]),
      slider('amp', 'Size', 60, 0, 100, '%', undefined, 5), { ...toggle('slow', 'Slowed down (four times)'), default: true },
      slider('phase', 'Point in the task', 20, 0, 100, '%', 'Press Play to watch.')],
    predict: [
      { question: 'In Parkinson\'s disease, the tremor of the hand typically:', options: ['Shows at rest and lessens when the hand moves', 'Appears only when reaching', 'Appears only with the arms held out'], answer: 0, explain: 'The parkinsonian tremor is a rest tremor of about 4–6 per second that lessens with movement (and often returns when a posture is held).', setup: { kind: 'rest', phase: 50 }, reveal: { kind: 'rest', phase: 20 } },
      { question: 'A tremor that grows as the hand nears a target points to a problem in the:', options: ['Cerebellum', 'Basal ganglia', 'Muscle'], answer: 0, explain: 'Intention tremor is a cerebellar sign; it worsens toward the end of a goal-directed movement.', setup: { kind: 'postural' }, reveal: { kind: 'intention', phase: 45 } },
    ] },
    [{ text: 'Tremors are classified by when they occur: rest tremor (typically Parkinson\'s disease, about 4–6 Hz), postural tremor (typically essential tremor, about 6–12 Hz) and intention or kinetic tremor (cerebellar, about 3–5 Hz, worsening toward a target).', sourceIds: ['deuschl1998', 'bhatia2018'] },
      { text: 'The tremor sizes and the poses are teaching values on the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\btremors?\\b', '\\bpill[- ]rolling\\b'],
};
tremorC.play!.presets = [{ when: 'essential|postural|outstretched|held out', values: { kind: 'postural' } }, { when: 'intention|cerebell\\w*|kinetic', values: { kind: 'intention' } }, { when: 'rest|parkinson\\w*|pill', values: { kind: 'rest' } }];


const STAGE62_SOURCES = [
  { id: 'pierson2013', citation: 'Pierson, F. M., & Fairchild, S. L. (2013). Principles and techniques of patient care (5th ed.). Elsevier Saunders.' },
  { id: 'osullivan2019', citation: "O'Sullivan, S. B., Schmitz, T. J., & Fulk, G. D. (2019). Physical rehabilitation (7th ed.). F. A. Davis." },
  { id: 'vasarhelyi2006', citation: 'Vasarhelyi, A., Baumert, T., Fritsch, C., Hopfenmüller, W., Gradl, G., & Mittlmeier, T. (2006). Partial weight bearing after surgery for fractures of the lower extremity: Is it achievable? Gait & Posture, 23(1), 99-105.' },
  { id: 'nadeau2003', citation: 'Nadeau, S., McFadyen, B. J., & Malouin, F. (2003). Frontal and sagittal plane analyses of the stair climbing task in healthy adults aged over 40 years: What are the challenges compared to level walking? Clinical Biomechanics, 18(10), 950-959.' },
  { id: 'novacheck1998', citation: 'Novacheck, T. F. (1998). The biomechanics of running. Gait & Posture, 7(1), 77-95.' },
  { id: 'cavanagh1980', citation: 'Cavanagh, P. R., & Lafortune, M. A. (1980). Ground reaction forces in distance running. Journal of Biomechanics, 13(5), 397-406.' },
  { id: 'munro1987', citation: 'Munro, C. F., Miller, D. I., & Fuglevand, A. J. (1987). Ground reaction forces in running: A reexamination. Journal of Biomechanics, 20(2), 147-155.' },
  { id: 'linthorne2001', citation: 'Linthorne, N. P. (2001). Analysis of standing vertical jumps using a force platform. American Journal of Physics, 69(11), 1198-1204.' },
  { id: 'devita1992', citation: 'DeVita, P., & Skelly, W. A. (1992). Effect of landing stiffness on joint kinetics and energetics in the lower extremity. Medicine and Science in Sports and Exercise, 24(1), 108-115.' },
  { id: 'hewett2005', citation: 'Hewett, T. E., Myer, G. D., Ford, K. R., Heidt, R. S., Colosimo, A. J., McLean, S. G., van den Bogert, A. J., Paterno, M. V., & Succop, P. (2005). Biomechanical measures of neuromuscular control and valgus loading of the knee predict anterior cruciate ligament injury risk in female athletes. The American Journal of Sports Medicine, 33(4), 492-501.' },
  { id: 'fleisig1995', citation: 'Fleisig, G. S., Andrews, J. R., Dillman, C. J., & Escamilla, R. F. (1995). Kinetics of baseball pitching with implications about injury mechanisms. The American Journal of Sports Medicine, 23(2), 233-239.' },
  { id: 'fleisig1999', citation: 'Fleisig, G. S., Barrentine, S. W., Zheng, N., Escamilla, R. F., & Andrews, J. R. (1999). Kinematic and kinetic comparison of baseball pitching among various levels of development. Journal of Biomechanics, 32(12), 1371-1375.' },
  { id: 'putnam1993', citation: 'Putnam, C. A. (1993). Sequential motions of body segments in striking and throwing skills: Descriptions and explanations. Journal of Biomechanics, 26(Suppl. 1), 125-135.' },
  { id: 'lance1980', citation: 'Lance, J. W. (1980). Symposium synopsis. In R. G. Feldman, R. R. Young, & W. P. Koella (Eds.), Spasticity: Disordered motor control (pp. 485-494). Year Book Medical.' },
  { id: 'bohannon1987', citation: 'Bohannon, R. W., & Smith, M. B. (1987). Interrater reliability of a modified Ashworth scale of muscle spasticity. Physical Therapy, 67(2), 206-207.' },
  { id: 'boyd1999', citation: 'Boyd, R. N., & Graham, H. K. (1999). Objective measurement of clinical findings in the use of botulinum toxin type A for the management of children with cerebral palsy. European Journal of Neurology, 6(Suppl. 4), s23-s35.' },
  { id: 'kandel2021', citation: 'Kandel, E. R., Koester, J. D., Mack, S. H., & Siegelbaum, S. A. (Eds.). (2021). Principles of neural science (6th ed.). McGraw Hill.' },
  { id: 'spyropoulos1991', citation: 'Spyropoulos, P., Pisciotta, J. C., Pavlou, K. N., Cairns, M. A., & Simon, S. R. (1991). Biomechanical gait analysis in obese men. Archives of Physical Medicine and Rehabilitation, 72(13), 1065-1070.' },
  { id: 'devita2003', citation: 'DeVita, P., & Hortobágyi, T. (2003). Obesity is not associated with increased knee joint torque and power during level walking. Journal of Biomechanics, 36(9), 1355-1362.' },
  { id: 'browning2007', citation: 'Browning, R. C., & Kram, R. (2007). Effects of obesity on the biomechanics of walking at different speeds. Medicine and Science in Sports and Exercise, 39(9), 1632-1641.' },
  { id: 'lai2008', citation: 'Lai, P. P. K., Leung, A. K. L., Li, A. N. M., & Zhang, M. (2008). Three-dimensional gait analysis of obese adults. Clinical Biomechanics, 23(Suppl. 1), S2-S6.' },
  { id: 'brunnstrom1970', citation: 'Brunnstrom, S. (1970). Movement therapy in hemiplegia: A neurophysiological approach. Harper & Row.' },
  { id: 'twitchell1951', citation: 'Twitchell, T. E. (1951). The restoration of motor function following hemiplegia in man. Brain, 74(4), 443-480.' },
  { id: 'bastian2006', citation: 'Bastian, A. J. (2006). Learning to predict the future: The cerebellum adapts feedforward movement control. Current Opinion in Neurobiology, 16(6), 645-649.' },
  { id: 'holmes1939', citation: 'Holmes, G. (1939). The cerebellum of man. Brain, 62(1), 1-30.' },
  { id: 'walker2011', citation: 'Walker, R. H. (2011). Differential diagnosis of chorea. Current Neurology and Neuroscience Reports, 11(4), 385-395.' },
  { id: 'deuschl1998', citation: 'Deuschl, G., Bain, P., Brin, M., & Ad Hoc Scientific Committee. (1998). Consensus statement of the Movement Disorder Society on tremor. Movement Disorders, 13(Suppl. 3), 2-23.' },
  { id: 'bhatia2018', citation: 'Bhatia, K. P., Bain, P., Bajaj, N., Elble, R. J., Hallett, M., Louis, E. D., Raethjen, J., Stamelou, M., Testa, C. M., Deuschl, G., & Tremor Task Force of the International Parkinson and Movement Disorder Society. (2018). Consensus statement on the classification of tremors. Movement Disorders, 33(1), 75-87.' },
];
const STAGE61_SOURCES = [
  { id: 'whittle2007', citation: 'Whittle, M. W. (2007). Gait analysis: An introduction (4th ed.). Butterworth-Heinemann.' },
  { id: 'morris1994', citation: 'Morris, M. E., Iansek, R., Matyas, T. A., & Summers, J. J. (1994). The pathogenesis of gait hypokinesia in Parkinson\'s disease. Brain, 117(5), 1169-1181.' },
  { id: 'morton2004', citation: 'Morton, S. M., & Bastian, A. J. (2004). Cerebellar control of balance and locomotion. The Neuroscientist, 10(3), 247-259.' },
  { id: 'rodda2001', citation: 'Rodda, J., & Graham, H. K. (2001). Classification of gait patterns in spastic hemiplegia and spastic diplegia: A basis for a management algorithm. European Journal of Neurology, 8(Suppl. 5), 98-108.' },
  { id: 'gage2009', citation: 'Gage, J. R., Schwartz, M. H., Koop, S. E., & Novacheck, T. F. (Eds.). (2009). The identification and treatment of gait problems in cerebral palsy (2nd ed.). Mac Keith Press.' },
];

// ---------------------------------------------------------------------------------------------------------------
// Stage 63: musculoskeletal pathokinesiology (knee osteoarthritis, hip and knee replacement, Gowers' sign), breathing
// (rib movement, diaphragm, lung volumes, chest expansion, breathing exercises, positions for breathlessness) and the
// lifespan (motor milestones, developmental dysplasia of the hip, frailty and sarcopenia)
// ---------------------------------------------------------------------------------------------------------------
const LIMB_TIER63 = 'Real bones (Z-Anatomy hip bone, femur, patella, tibia and fibula); the hip centre, knee centre, ankle centre and greater trochanter are measured on these bones.';
const BREATH_TIER = 'Real bones from the atlas (Z-Anatomy ribs, costal cartilages, sternum and vertebrae). Each rib turns about its own neck (head to tubercle, found on the rib); diameters and girths are measured on the posed bones. The diaphragm is drawn simply; the size of the rib turn and the dome are teaching values.';
const BODY_TIER63 = 'Real bones from the atlas (Z-Anatomy), posed as a whole skeleton; joint centres estimated from the bone shapes. Moments use Winter\'s segment masses on the posed skeleton; strengths are teaching values.';
const OA_CAM = { position: [0.05, -0.36, 1.85] as [number, number, number], target: [0.03, -0.36, 0] as [number, number, number] };
const THR_CAM = { position: [-1.0, 0.0, 0.55] as [number, number, number], target: [0, -0.18, 0.15] as [number, number, number] };
const DDH_CAM = { position: [-1.1, 0.15, 0.55] as [number, number, number], target: [0, -0.15, 0.2] as [number, number, number] };
const BREATH_CAM = { position: [-0.55, 1.42, 0.8] as [number, number, number], target: [0, 1.25, 0.05] as [number, number, number] };
const GOWERS_CAM = { position: [-2.9, 0.75, 0.9] as [number, number, number], target: [0, 0.4, 0.15] as [number, number, number] };
const INFANT_CAM = { position: [-1.5, 0.6, 1.0] as [number, number, number], target: [0, 0.38, 0.05] as [number, number, number] };
const BRL_CAM = { position: [-2.0, 1.0, 1.0] as [number, number, number], target: [0, 0.75, 0.15] as [number, number, number] };
const FRAIL_CAM = { position: [-2.2, 0.85, 0.6] as [number, number, number], target: [0, 0.6, 0.15] as [number, number, number] };
const BREATH_SL = slider('breath', 'Breath (− out, + in)', 100, -40, 100, '%', '0% is the end of a quiet breath out; 100% a full breath in; −40% a full breath out.', 5);

const kneeOA: Concept = {
  ...custom('knee-osteoarthritis', 'Knee osteoarthritis: varus and the knee adduction moment', 'Kinesiology · Musculoskeletal problems',
    ['knee osteoarthritis', 'knee oa', 'osteoarthritis of the knee', 'medial compartment', 'genu varum', 'bow legs', 'varus knee', 'knee adduction moment', 'lateral wedge insole', 'unloader brace', 'valgus brace'],
    'kine-patho', { mode: 'oa' }, OA_CAM,
    'The real leg from the front, standing on one leg. Make the knee more bow-legged: the force from the floor passes further inside the knee, so the moment that loads the medial compartment grows. Try a wedge insole, a trunk lean, a cane or a brace.',
    { tier: 'real', tierNote: LIMB_TIER63 + ' The force from the floor and the centre of gravity are teaching positions.', controls: [
      slider('varus', 'Knee varus (bow-legged +, knock-kneed −)', 8, -6, 20, '°'), toggle('wedge', 'Lateral wedge insole'), toggle('lean', 'Lean the trunk over the leg'), toggle('cane', 'Cane in the other hand'), toggle('brace', 'Valgus (unloader) brace'), MASS],
    predict: [
      { question: 'A more bow-legged (varus) knee makes the knee adduction moment:', options: ['Larger: more load on the medial compartment', 'Smaller', 'No different'], answer: 0, explain: 'The knee sits further outside the line of the force from the floor, so the lever arm and the moment loading the medial side grow.', setup: { varus: 0 }, reveal: { varus: 14 } },
      { question: 'Which change lowers the knee adduction moment most here?', options: ['Leaning the trunk over the standing leg', 'Nothing can change it', 'Walking faster'], answer: 0, explain: 'Leaning over the leg moves the body\'s centre of gravity, and the force line, toward the knee, shortening the lever arm.', setup: { varus: 10, lean: false }, reveal: { varus: 10, lean: true } },
    ] },
    [{ text: 'In a varus knee the ground reaction force passes medial to the knee, creating an external knee adduction moment that loads the medial compartment; a higher moment predicts faster progression of medial knee osteoarthritis.', sourceIds: ['miyazaki2002', 'neumann'] },
      { text: 'Lateral trunk lean, a cane in the opposite hand, lateral wedge insoles and valgus braces can lower the moment, though by different amounts and with modest effects on pain.', sourceIds: ['simic2011'] },
      { text: 'Alignment is measured on the posed bones; the force size and the centre of gravity\'s position are teaching values.', sourceIds: ['z-anatomy', 'winter'], status: 'illustrative' }]),
  patterns: ['\\b(knee )?osteoarthriti\\w*\\b[^.]{0,40}\\bknee\\b', '\\bknee\\b[^.]{0,40}\\bosteoarthriti\\w*\\b', '\\bknee oa\\b', '\\bmedial compartment\\b', '\\bgenu varum\\b', '\\bknee adduction moment\\b', '\\b(lateral )?wedge(d)? insole\\w*\\b', '\\b(unloader|valgus) brace\\b'],
};
kneeOA.play!.presets = [{ when: 'wedge', values: { wedge: true } }, { when: 'cane|stick', values: { cane: true } }, { when: 'brace', values: { brace: true } }, { when: 'trunk lean', values: { lean: true } }];

const hipReplace: Concept = {
  ...custom('hip-replacement-precautions', 'Hip replacement precautions', 'Kinesiology · Musculoskeletal problems',
    ['hip replacement', 'total hip replacement', 'total hip arthroplasty', 'hip arthroplasty', 'thr', 'tha', 'hip precautions', 'hip dislocation precautions', 'posterior approach', 'anterior approach', 'raised toilet seat'],
    'kine-patho', { mode: 'thr' }, THR_CAM,
    'The real hip with a replacement (drawn simply). Choose the surgical approach and a daily task: past the precaution limits, the prosthetic head can lever out of the cup.',
    { tier: 'real', tierNote: LIMB_TIER63 + ' The prosthesis is drawn simply; the limits and the size of the head\'s slip are teaching values.', controls: [
      ch('approach', 'Surgical approach', 'posterior', [['posterior', 'Posterior'], ['anterior', 'Anterior']]),
      ch('task', 'Task', 'chair', [['chair', 'Sitting on a low chair'], ['high', 'Sitting on a high chair'], ['shoes', 'Bending to put on shoes'], ['cross', 'Crossing the legs'], ['side', 'Lying on the good side, no pillow'], ['pivot', 'Turning on the operated leg'], ['lunge', 'Long stride back, foot turned out'], ['manual', 'Set the angles yourself']]),
      slider('flex', 'Hip flexion (own angles)', 90, -30, 130, '°'), slider('add', 'Adduction (+) or abduction (−)', 0, -40, 30, '°'), slider('rot', 'Internal (+) or external (−) rotation', 0, -45, 45, '°')],
    predict: [
      { question: 'After a posterior approach, which task breaks the precautions?', options: ['Bending forward to put on shoes', 'Sitting on a raised chair', 'Walking on the level'], answer: 0, explain: 'Deep flexion with some adduction and internal rotation levers the head backwards, toward the repaired back of the capsule.', setup: { approach: 'posterior', task: 'high' }, reveal: { approach: 'posterior', task: 'shoes' } },
      { question: 'After an anterior approach, the position to avoid is mainly:', options: ['Extension with the foot turned out', 'Sitting in a chair', 'Hip flexion to 70°'], answer: 0, explain: 'The front of the hip was opened, so extension combined with external rotation levers the head forwards.', setup: { approach: 'anterior', task: 'chair' }, reveal: { approach: 'anterior', task: 'lunge' } },
    ] },
    [{ text: 'After a posterior approach, combined hip flexion beyond about 90°, adduction past the midline and internal rotation can lever the femoral head out posteriorly; after an anterior approach, extension with external rotation is the risk.', sourceIds: ['kisner2018', 'magee2014'] },
      { text: 'Dislocation is uncommon, and trials suggest strict precautions add little for many patients; advice follows the surgeon\'s protocol and the patient\'s risk.', sourceIds: ['smith2016hip'] },
      { text: 'The hip angles for each task and the risk shown are teaching values on real bones with a simplified prosthesis.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(total )?hip (replacement|arthroplasty)\\b', '\\bhip precautions?\\b', '\\b(posterior|anterior) approach\\b', '\\bt(h)?h?a\\b(?=[^.]{0,30}\\bhip\\b)', '\\braised (toilet )?seat\\b'],
};
hipReplace.play!.presets = [{ when: 'anterior', values: { approach: 'anterior' } }, { when: 'cross\\w* (the )?legs', values: { task: 'cross' } }, { when: 'shoe|sock', values: { task: 'shoes' } }, { when: 'low chair|low seat', values: { task: 'chair' } }, { when: 'raised|high chair|high seat', values: { task: 'high' } }];

const kneeReplace: Concept = {
  ...custom('knee-replacement', 'Knee replacement: range for daily tasks', 'Kinesiology · Musculoskeletal problems',
    ['knee replacement', 'total knee replacement', 'total knee arthroplasty', 'tkr', 'tka', 'knee arthroplasty', 'extension lag', 'quadriceps lag', 'knee flexion after surgery', 'knee range after replacement'],
    'kine-patho', { mode: 'tkr' }, GONIO_KNEE_CAM,
    'The real knee with a replacement (drawn simply). Bend it: the tasks that the reached flexion allows are listed, with what each needs. Add an extension lag to see the quadriceps fall short of a straight knee.',
    { tier: 'real', tierNote: LIMB_TIER63 + ' The prosthesis is drawn simply; the flexion each task needs is from published averages.', controls: [slider('knee', 'Knee flexion reached', 90, 0, 140, '°'), slider('lag', 'Extension lag', 0, 0, 30, '°')],
    predict: [
      { question: 'About how much knee flexion is needed to rise from a standard chair?', options: ['About 90–100°', 'About 45°', 'About 140°'], answer: 0, explain: 'Rising from a chair needs about 90–105° of knee flexion; climbing stairs about 85°; a bath about 135° (Rowe et al. 2000).', setup: { knee: 70 }, reveal: { knee: 95 } },
      { question: 'With 70° of knee flexion after surgery, which task is still hard?', options: ['Climbing stairs foot over foot', 'Walking on the level', 'Neither'], answer: 0, explain: 'Level walking needs about 65°, but stairs about 85–90°.', setup: { knee: 90 }, reveal: { knee: 70 } },
    ] },
    [{ text: 'Daily tasks need knee flexion of about 65° for level walking, 85–90° for stairs, 90–105° to rise from a chair and about 135° for a bath; after knee replacement, early full extension and at least 90° flexion are the usual first goals.', sourceIds: ['rowe2000', 'kisner2018'] },
      { text: 'An extension lag (active extension less than passive) usually reflects quadriceps inhibition and weakness after surgery.', sourceIds: ['kisner2018'] },
      { text: 'The prosthesis is drawn simply on real bones.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(total )?knee (replacement|arthroplasty)\\b', '\\bt(k)[ra]\\b', '\\b(extension|quadriceps|extensor) lag\\b'],
};
kneeReplace.play!.presets = [{ when: 'lag', values: { lag: 15 } }, { when: 'stairs?', values: { knee: 85 } }, { when: 'chair', values: { knee: 95 } }];

const gowersC: Concept = {
  ...custom('gowers-sign', 'Gowers\' sign', 'Kinesiology · Musculoskeletal problems',
    ['gowers sign', 'gowers', 'gowers manoeuvre', 'gowers maneuver', 'duchenne', 'duchenne muscular dystrophy', 'muscular dystrophy', 'proximal muscle weakness', 'climbing up the legs'],
    'kine-life', { mode: 'gowers' }, GOWERS_CAM,
    'The whole skeleton getting up from the floor with weak hip extensors: four-point kneeling, a wide bear stance, then the hands climb up the legs. The numbers compare the hip extensor moment needed with the weak muscles\' strength.',
    { tier: 'real', tierNote: BODY_TIER63 + ' A 30 kg child is assumed; the poses are teaching values.', controls: [slider('phase', 'Stage of getting up', 60, 0, 100, '%'), { ...toggle('weak', 'Weak hip and knee extensors'), default: true }],
    predict: [
      { question: 'Why does the child push with the hands on the thighs?', options: ['The hip extensors cannot extend the hips against the trunk\'s weight', 'To keep balance only', 'Because the arms are strong'], answer: 0, explain: 'The trunk\'s weight in front of the hips needs a large hip extensor moment; the weak gluteus maximus cannot supply it, so the arms push the trunk up.', setup: { phase: 20 }, reveal: { phase: 70 } },
    ] },
    [{ text: 'Gowers\' sign is rising from the floor by turning prone, widening the base and using the hands on the legs to push the trunk upright, a sign of proximal weakness of the hip and knee extensors, classically in Duchenne muscular dystrophy.', sourceIds: ['gowers1886', 'mercuri2019'] },
      { text: 'The hip extensor moment is calculated from Winter\'s segment masses on the posed skeleton; strengths are teaching values.', sourceIds: ['winter', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bgowers\\w*\\b', '\\bduchenne\\b', '\\bmuscular dystroph\\w*\\b', '\\bproximal (muscle )?weakness\\b', '\\bclimb\\w* up (the|his|her) (legs|thighs)\\b'],
};
gowersC.avoid = ['\\b(gait|waddl\\w*|walk\\w*)\\b'];
gowersC.play!.presets = [{ when: 'normal child|normal strength', values: { weak: false } }];

const ribsC: Concept = {
  ...custom('rib-movement', 'Rib movement: pump handle and bucket handle', 'Kinesiology · Breathing',
    ['rib movement', 'pump handle', 'bucket handle', 'caliper movement', 'rib mechanics', 'costovertebral joint', 'thoracic cage movement', 'chest wall movement', 'rib elevation'],
    'kine-breath', { mode: 'ribs' }, BREATH_CAM,
    'The real rib cage. Breathe in: each rib turns about its own neck. Upper ribs lift the sternum up and forward (pump handle); lower ribs swing out sideways (bucket handle). The diameters are measured on the bones.',
    { tier: 'real', tierNote: BREATH_TIER, controls: [BREATH_SL],
    predict: [
      { question: 'Breathing in, the upper ribs mainly increase the chest\'s:', options: ['Front-to-back diameter (pump handle)', 'Side-to-side diameter', 'Height only'], answer: 0, explain: 'Their necks point across the body, so turning about the neck lifts the front end and the sternum up and forward.', setup: { breath: 0 }, reveal: { breath: 100 } },
      { question: 'The lower ribs (7th to 10th) mainly increase the:', options: ['Side-to-side diameter (bucket handle)', 'Front-to-back diameter', 'Neither'], answer: 0, explain: 'Their necks angle backward, so turning about them swings the middle of the rib up and out, like a bucket handle.', setup: { breath: 0 }, reveal: { breath: 100 } },
    ] },
    [{ text: 'Each rib rotates about an axis through its costovertebral and costotransverse joints (along the rib neck); upper ribs move mainly in a pump-handle fashion, increasing the anteroposterior diameter, and lower ribs in a bucket-handle fashion, increasing the transverse diameter.', sourceIds: ['detroyer2005', 'levangie'] },
      { text: 'The rib necks are found on these Z-Anatomy ribs and the diameters measured on the posed bones; the size of the turn at full inspiration is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(pump|bucket)[- ]handle\\b', '\\brib (movement|mechanics|elevation)\\b', '\\bribs?\\b[^.]{0,40}\\b(elevat\\w*|lift\\w*|rotat\\w*|swing\\w*)\\b', '\\bcostovertebral\\b', '\\bcaliper\\b'],
};
ribsC.play!.presets = [{ when: 'expiration|breath(e|ing)? out|exhal\\w*', values: { breath: -40 } }];

const diaphragmC: Concept = {
  ...custom('diaphragm-breathing', 'The diaphragm in breathing', 'Kinesiology · Breathing',
    ['diaphragm', 'diaphragmatic', 'diaphragm movement', 'diaphragm descent', 'zone of apposition', 'muscles of inspiration', 'inspiratory muscles', 'quiet breathing'],
    'kine-breath', { mode: 'diaphragm' }, BREATH_CAM,
    'The real rib cage with the diaphragm drawn simply. Breathe in: the dome contracts and moves down, the abdomen moves out and the lower ribs lift; the numbers give the descent and the air it moves.',
    { tier: 'real', tierNote: BREATH_TIER, controls: [BREATH_SL],
    predict: [
      { question: 'When the diaphragm contracts, the dome:', options: ['Moves down and the abdomen moves out', 'Moves up', 'Stays still'], answer: 0, explain: 'Contracting flattens the dome, pushing the abdominal contents down and forward and enlarging the chest.', setup: { breath: 0 }, reveal: { breath: 60 } },
    ] },
    [{ text: 'The diaphragm is the main muscle of quiet breathing: its dome descends about 1–2 cm in quiet breathing and up to about 7–10 cm in a deep breath, displacing the abdominal contents and, through the zone of apposition, lifting the lower ribs.', sourceIds: ['detroyer2005', 'west2016'] },
      { text: 'The dome is drawn simply; its size and descent are teaching values.', sourceIds: ['west2016'], status: 'illustrative' }]),
  patterns: ['\\bdiaphragm\\w*\\b(?![^.]{0,30}\\b(pelvic|urogenital)\\b)', '\\bzone of apposition\\b', '\\b(muscles of )?(inspiration|inspiratory muscles)\\b'],
};

const volumesC: Concept = {
  ...custom('lung-volumes', 'Lung volumes and vital capacity', 'Kinesiology · Breathing',
    ['vital capacity', 'lung volumes', 'lung capacities', 'tidal volume', 'residual volume', 'functional residual capacity', 'total lung capacity', 'spirometry', 'spirogram', 'fev1', 'fvc', 'restrictive', 'obstructive'],
    'kine-breath', { mode: 'volumes' }, BREATH_CAM,
    'The real rib cage moving through quiet breaths, a full breath in and a full breath out, with the spirogram beside it. Compare healthy, restrictive and obstructive lungs.',
    { tier: 'real', tierNote: BREATH_TIER + ' The lung volumes are typical teaching values.', controls: [ch('cond', 'Lungs', 'normal', [['normal', 'Healthy'], ['restrictive', 'Restrictive'], ['obstructive', 'Obstructive']]), slider('time', 'Point in the recording', 52, 0, 100, '%')],
    predict: [
      { question: 'In obstructive lung disease (COPD), the residual volume is usually:', options: ['Higher: air is trapped', 'Lower', 'Unchanged'], answer: 0, explain: 'Narrowed airways close early in a breath out, so more air stays in the lungs and the chest is held more inflated.', setup: { cond: 'normal', time: 90 }, reveal: { cond: 'obstructive', time: 90 } },
      { question: 'Vital capacity is:', options: ['The most air that can be breathed out after a full breath in', 'The air in a quiet breath', 'All the air in the lungs'], answer: 0, explain: 'Vital capacity = total lung capacity − residual volume; it is measured by spirometry.', setup: { time: 20 }, reveal: { time: 72 } },
    ] },
    [{ text: 'Lung volumes include tidal volume, inspiratory and expiratory reserve volumes and residual volume; vital capacity is total lung capacity minus residual volume. Restrictive disease lowers the volumes; obstructive disease lowers FEV1/FVC (below about 0.7) and raises residual volume.', sourceIds: ['west2016', 'quanjer2012'] },
      { text: 'Values are typical teaching values for an adult; predicted values depend on age, height, sex and ethnicity.', sourceIds: ['quanjer2012'], status: 'illustrative' }]),
  patterns: ['\\b(vital|total lung|inspiratory|functional residual) capacity\\b', '\\blung volumes?\\b', '\\b(tidal|residual) volume\\b', '\\bspiromet\\w*\\b', '\\bspirogram\\b', '\\bfev1\\b', '\\b(restrictive|obstructive) (lung|pattern|disease)\\b'],
};
volumesC.play!.presets = [{ when: 'restrictive|fibrosis', values: { cond: 'restrictive' } }, { when: 'obstructive|copd|asthma|emphysema', values: { cond: 'obstructive' } }];

const expansionC: Concept = {
  ...custom('chest-expansion', 'Chest expansion', 'Kinesiology · Breathing',
    ['chest expansion', 'chest expansion measurement', 'thoracic expansion', 'tape measure chest', 'ankylosing spondylitis chest', 'chest wall stiffness'],
    'kine-breath', { mode: 'expansion' }, BREATH_CAM,
    'The real rib cage with two tapes, at the 4th rib and at the xiphoid. Breathe in and out: the girth of the bones is measured, and the expansion compared in health, ankylosing spondylitis, after surgery and with hyperinflation.',
    { tier: 'real', tierNote: BREATH_TIER + ' The tapes measure the bones only; the stiffness in each condition is a teaching value.', controls: [ch('cond', 'Chest', 'normal', [['normal', 'Healthy'], ['as', 'Ankylosing spondylitis'], ['surgery', 'After chest or upper abdominal surgery'], ['hyper', 'Hyperinflation (COPD)']]), BREATH_SL],
    predict: [
      { question: 'In ankylosing spondylitis, chest expansion is often:', options: ['Reduced (under about 2.5 cm)', 'Increased', 'Normal'], answer: 0, explain: 'The costovertebral joints stiffen, so the ribs cannot turn about their necks.', setup: { cond: 'normal' }, reveal: { cond: 'as' } },
    ] },
    [{ text: 'Chest expansion is measured with a tape at the 4th intercostal space or xiphoid between full expiration and full inspiration; it falls with age and is reduced in ankylosing spondylitis.', sourceIds: ['moll1972'] },
      { text: 'Here the girth of the ribs, cartilages and sternum is measured on the posed bones; the stiffness in each condition is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bchest (wall )?expansion\\b', '\\bthoracic expansion\\b', '\\bankylosing spondylitis\\b'],
};
expansionC.play!.presets = [{ when: 'ankylosing', values: { cond: 'as' } }, { when: 'surgery|post-?op\\w*', values: { cond: 'surgery' } }, { when: 'copd|hyperinflat\\w*|emphysema', values: { cond: 'hyper' } }];

const breathExC: Concept = {
  ...custom('breathing-exercises', 'Breathing exercises', 'Kinesiology · Breathing',
    ['breathing exercises', 'deep breathing exercises', 'diaphragmatic breathing', 'abdominal breathing', 'lateral basal expansion', 'segmental breathing', 'thoracic expansion exercises', 'pursed lip breathing', 'pursed-lip breathing', 'incentive spirometry', 'incentive spirometer'],
    'kine-breath', { mode: 'exercises' }, BREATH_CAM,
    'The real rib cage doing each breathing exercise. Choose one: the movement shifts between the abdomen, the lower ribs and the upper chest, and the hand placement is shown.',
    { tier: 'real', tierNote: BREATH_TIER + ' How much each part moves in each exercise is a teaching value.', controls: [ch('exercise', 'Exercise', 'diaphragmatic', [['diaphragmatic', 'Diaphragmatic'], ['lateral', 'Lateral basal expansion'], ['apical', 'Apical expansion'], ['pursed', 'Pursed-lip breathing'], ['incentive', 'Incentive spirometry']])],
    predict: [
      { question: 'Lateral basal expansion mainly works on which movement?', options: ['The lower ribs swinging out (bucket handle)', 'The sternum lifting (pump handle)', 'The head and neck'], answer: 0, explain: 'The hands on the lower ribs guide the breath into the lung bases, where the ribs swing outward.', setup: { exercise: 'apical' }, reveal: { exercise: 'lateral' } },
    ] },
    [{ text: 'Breathing exercises aim to increase lung volume, redistribute ventilation and reduce the work of breathing: diaphragmatic and lateral basal breathing direct the breath to the bases; pursed-lip breathing slows expiration and can reduce breathlessness in COPD; incentive spirometry encourages sustained deep breaths after surgery.', sourceIds: ['pryor2008'] },
      { text: 'How much each part of the chest moves in each exercise is shown with teaching values.', sourceIds: ['pryor2008'], status: 'illustrative' }]),
  patterns: ['\\bbreathing exercises?\\b', '\\b(diaphragmatic|abdominal|segmental|lateral basal|apical) (breathing|expansion)\\b', '\\bpursed[- ]lip\\w*\\b', '\\bincentive spiromet\\w*\\b', '\\bthoracic expansion exercises?\\b'],
};
breathExC.play!.presets = [{ when: 'lateral basal|segmental', values: { exercise: 'lateral' } }, { when: 'apical', values: { exercise: 'apical' } }, { when: 'pursed', values: { exercise: 'pursed' } }, { when: 'incentive', values: { exercise: 'incentive' } }];
diaphragmC.avoid = ['\\b(diaphragmatic breathing|breathing exercises?)\\b'];
volumesC.avoid = ['\\bincentive spiromet\\w*\\b'];

const breathlessC: Concept = {
  ...custom('breathlessness-positions', 'Positions that ease breathlessness', 'Kinesiology · Breathing',
    ['positions for breathlessness', 'positioning for breathlessness', 'forward lean sitting', 'forward leaning', 'tripod position', 'relaxed sitting', 'high side lying', 'dyspnoea positions', 'dyspnea positions', 'positions of ease', 'breathlessness'],
    'kine-breath', { mode: 'positions' }, BRL_CAM,
    'The whole skeleton in each position of ease. Choose one: leaning forward lets the abdomen push the diaphragm into a higher dome, and fixed arms let the shoulder muscles help lift the ribs.',
    { tier: 'real', tierNote: BREATH_TIER + ' The rise of the dome in each position is a teaching value.', controls: [ch('pos', 'Position', 'sitlean', [['upright', 'Sitting upright (compare)'], ['sitlean', 'Forward lean, forearms on thighs'], ['table', 'Forward lean onto a table'], ['stand', 'Standing, leaning on a rail'], ['side', 'High side lying']])],
    predict: [
      { question: 'Why does leaning forward with the arms supported ease breathlessness?', options: ['The diaphragm sits higher and the arm muscles can help lift the ribs', 'It squeezes the lungs', 'It stops the diaphragm working'], answer: 0, explain: 'The abdomen pushes the dome up to a better length for force, and with the arms fixed pectoralis and serratus anterior can act on the ribs.', setup: { pos: 'upright' }, reveal: { pos: 'sitlean' } },
    ] },
    [{ text: 'In severe COPD, leaning forward with the arms supported eases breathlessness, improving the diaphragm\'s pressure and allowing the accessory muscles to work on the rib cage with the shoulder girdle fixed.', sourceIds: ['sharp1980', 'pryor2008'] },
      { text: 'The poses use real bones; the diaphragm is drawn simply and its rise is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpositions? (of ease|for breathlessness)\\b', '\\bforward lean\\w*\\b', '\\btripod (position|posture)\\b', '\\bhigh side lying\\b', '\\bbreathless\\w*\\b', '\\bdyspno?ea\\b'],
};
breathlessC.play!.presets = [{ when: 'table|pillow', values: { pos: 'table' } }, { when: 'standing|rail|wall', values: { pos: 'stand' } }, { when: 'side lying', values: { pos: 'side' } }];

const milestonesC: Concept = {
  ...custom('motor-milestones', 'Gross motor milestones', 'Kinesiology · Lifespan',
    ['motor milestones', 'gross motor milestones', 'developmental milestones', 'motor development', 'sitting without support', 'crawling', 'walking alone', 'cruising', 'head control', 'pull to stand'],
    'kine-life', { mode: 'milestones' }, INFANT_CAM,
    'An infant (Simplified model) from birth to 18 months. Move the age: the pose changes with the milestones, and each is shown against the WHO window of ages when healthy children reach it.',
    { tier: 'simplified', tierNote: 'Simplified model: the adult atlas bones scaled down with a larger head. The windows of achievement are from the WHO Motor Development Study.', controls: [slider('age', 'Age', 9, 0, 18, ' months', undefined, 0.5)],
    predict: [
      { question: 'By what age do almost all healthy children (the WHO 99th percentile) walk alone?', options: ['About 18 months', 'About 10 months', 'About 24 months'], answer: 0, explain: 'The WHO window for walking alone runs from about 8 to 17.6 months (median 12); a child not walking by about 18 months needs assessment.', setup: { age: 10 }, reveal: { age: 18 } },
      { question: 'Sitting without support usually comes at about:', options: ['6 months', '2 months', '12 months'], answer: 0, explain: 'The WHO median for sitting without support is 5.9 months (window 3.8–9.2).', setup: { age: 3 }, reveal: { age: 6.5 } },
    ] },
    [{ text: 'The WHO Motor Development Study gives windows of achievement for six gross motor milestones: sitting without support, standing with assistance, hands-and-knees crawling, walking with assistance, standing alone and walking alone (median about 12 months for walking alone).', sourceIds: ['who2006'] },
      { text: 'The infant is a simplified model built from scaled adult bones; real infant proportions and bones differ.', sourceIds: ['who2006'], status: 'illustrative' }]),
  patterns: ['\\b(gross )?motor (milestones?|development)\\b', '\\bdevelopmental milestones?\\b', '\\b(sitting without support|walking alone|standing alone|head control|pull(s|ing)? to stand|cruising)\\b', '\\bcrawl\\w*\\b(?![^.]{0,30}\\bcrutch)'],
};
milestonesC.play!.presets = [{ when: 'head control', values: { age: 3.5 } }, { when: '\\bsit\\w*', values: { age: 6.5 } }, { when: 'crawl\\w*', values: { age: 8.5 } }, { when: 'cruis\\w*', values: { age: 9.5 } }, { when: 'walk\\w* alone|first steps', values: { age: 12.5 } }];

const ddhC: Concept = {
  ...custom('hip-dysplasia', 'Developmental dysplasia of the hip: Barlow and Ortolani', 'Kinesiology · Lifespan',
    ['developmental dysplasia of the hip', 'ddh', 'congenital dislocation of the hip', 'cdh', 'hip dysplasia', 'barlow test', 'ortolani test', 'barlow', 'ortolani', 'pavlik harness', 'acetabular index'],
    'kine-patho', { mode: 'ddh' }, DDH_CAM,
    'The hip bone and femur with the hip and knee bent 90°. Run the Barlow test (bring the thigh in and push back) and the Ortolani test (take it out and lift): with a shallow socket the head slips out, then back in. The Pavlik harness position holds it in.',
    { tier: 'real', tierNote: LIMB_TIER63 + ' Adult bones show the movement (an infant\'s hip is mostly cartilage); how shallow the socket is and the size of the slip are teaching values.', controls: [ch('test', 'Test', 'barlow', [['barlow', 'Barlow'], ['ortolani', 'Ortolani'], ['pavlik', 'Pavlik harness position']]), slider('dysplasia', 'Acetabular index (socket steepness)', 35, 15, 45, '°')],
    predict: [
      { question: 'In the Barlow test, a positive result is:', options: ['The head slipping out of the socket backwards', 'A clunk as the head goes back in', 'No movement'], answer: 0, explain: 'Barlow tests whether a located hip can be dislocated (adduction and a gentle push back); Ortolani reduces a dislocated hip.', setup: { test: 'barlow', dysplasia: 20 }, reveal: { test: 'barlow', dysplasia: 40 } },
      { question: 'The Pavlik harness holds the hips in:', options: ['Flexion and abduction', 'Extension and adduction', 'Internal rotation'], answer: 0, explain: 'Flexion of about 100° and abduction of 40–50° keep the head deep in the socket so it can develop.', setup: { test: 'barlow' }, reveal: { test: 'pavlik' } },
    ] },
    [{ text: 'Newborn hips are examined with the Barlow (dislocatable) and Ortolani (reducible) manoeuvres; ultrasound is preferred before about 4–6 months and radiographs after; the Pavlik harness holds the hips flexed and abducted. Risk factors include breech position, family history and female sex.', sourceIds: ['shaw2016'] },
      { text: 'The tests are shown on adult bones; the socket steepness is a teaching control.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(developmental )?dysplasia of the hip\\b', '\\bddh\\b', '\\bhip dysplasia\\b', '\\bbarlow\\b', '\\bortolani\\b', '\\bpavlik\\b', '\\bacetabular index\\b', '\\bcongenital dislocation of the hip\\b'],
};
ddhC.play!.presets = [{ when: 'ortolani', values: { test: 'ortolani' } }, { when: 'barlow', values: { test: 'barlow' } }, { when: 'pavlik|harness', values: { test: 'pavlik' } }];

const frailtyC: Concept = {
  ...custom('frailty-sarcopenia', 'Frailty and sarcopenia', 'Kinesiology · Lifespan',
    ['frailty', 'frail', 'sarcopenia', 'sarcopenic', 'muscle loss with age', 'ageing muscle', 'aging muscle', 'grip strength', 'fried frailty', 'frailty phenotype', 'older adult strength', 'chair stand test'],
    'kine-life', { mode: 'frailty' }, FRAIL_CAM,
    'The whole skeleton rising from a chair. Change the age and frailty: the knee extensor strength left falls, the share needed to rise grows, and past the limit the arms push on the rests. Grip strength and walking speed are compared with the cut-offs.',
    { tier: 'real', tierNote: BODY_TIER63 + ' The yearly loss of strength, the demand at seat-off and the grip and speed values are teaching values.', controls: [slider('age', 'Age', 80, 20, 95, ' years'), ch('status', 'Frailty', 'robust', [['robust', 'Robust'], ['prefrail', 'Pre-frail'], ['frail', 'Frail']]), ch('sex', 'Sex', 'female', [['female', 'Woman'], ['male', 'Man']])],
    predict: [
      { question: 'With age and frailty, rising from a chair needs:', options: ['A larger share of the remaining strength', 'A smaller share', 'The same share'], answer: 0, explain: 'The task needs about the same moment, but the strength left is lower, so the share rises until the arms must help.', setup: { age: 30, status: 'robust' }, reveal: { age: 85, status: 'frail' } },
    ] },
    [{ text: 'Sarcopenia is low muscle strength with low muscle quantity or quality (EWGSOP2: grip under 27 kg in men and 16 kg in women; gait speed 0.8 m/s or less marks severity); frailty (Fried phenotype) is three or more of weight loss, exhaustion, weakness, slowness and low activity.', sourceIds: ['cruzjentoft2019', 'fried2001'] },
      { text: 'Strength falls by about 1–1.5% a year in later life; the numbers here are teaching values, and resistance training raises strength at any age.', sourceIds: ['cruzjentoft2019'], status: 'illustrative' }]),
  patterns: ['\\bfrail\\w*\\b', '\\bsarcopeni\\w*\\b', '\\bgrip strength\\b', '\\bchair stand test\\b', '\\b(ageing|aging|older)\\b[^.]{0,30}\\b(muscle|strength)\\b'],
};
frailtyC.play!.presets = [{ when: 'frail\\b|frailty', values: { status: 'frail', age: 85 } }, { when: 'pre-?frail', values: { status: 'prefrail' } }, { when: '\\bm[ae]n\\b|male', values: { sex: 'male' } }];

const STAGE63_SOURCES = [
  { id: 'miyazaki2002', citation: 'Miyazaki, T., Wada, M., Kawahara, H., Sato, M., Baba, H., & Shimada, S. (2002). Dynamic load at baseline can predict radiographic disease progression in medial compartment knee osteoarthritis. Annals of the Rheumatic Diseases, 61(7), 617-622.' },
  { id: 'simic2011', citation: 'Simic, M., Hinman, R. S., Wrigley, T. V., Bennell, K. L., & Hunt, M. A. (2011). Gait modification strategies for altering medial knee joint load: A systematic review. Arthritis Care & Research, 63(3), 405-426.' },
  { id: 'smith2016hip', citation: 'Smith, T. O., Jepson, P., Beswick, A., et al. (2016). Assistive devices, hip precautions, environmental modifications and training to prevent dislocation and improve function after hip arthroplasty. Cochrane Database of Systematic Reviews, 7, CD010815.' },
  { id: 'rowe2000', citation: 'Rowe, P. J., Myles, C. M., Walker, C., & Nutton, R. (2000). Knee joint kinematics in gait and other functional activities measured using flexible electrogoniometry: How much knee motion is sufficient for normal daily life? Gait & Posture, 12(2), 143-155.' },
  { id: 'gowers1886', citation: 'Gowers, W. R. (1886). A manual of diseases of the nervous system. J. & A. Churchill.' },
  { id: 'mercuri2019', citation: 'Mercuri, E., Bönnemann, C. G., & Muntoni, F. (2019). Muscular dystrophies. The Lancet, 394(10213), 2025-2038.' },
  { id: 'detroyer2005', citation: 'De Troyer, A., Kirkwood, P. A., & Wilson, T. A. (2005). Respiratory action of the intercostal muscles. Physiological Reviews, 85(2), 717-756.' },
  { id: 'west2016', citation: 'West, J. B., & Luks, A. M. (2016). West\'s respiratory physiology: The essentials (10th ed.). Wolters Kluwer.' },
  { id: 'quanjer2012', citation: 'Quanjer, P. H., Stanojevic, S., Cole, T. J., et al. (2012). Multi-ethnic reference values for spirometry for the 3-95-yr age range: The global lung function 2012 equations. European Respiratory Journal, 40(6), 1324-1343.' },
  { id: 'moll1972', citation: 'Moll, J. M. H., & Wright, V. (1972). An objective clinical study of chest expansion. Annals of the Rheumatic Diseases, 31(1), 1-8.' },
  { id: 'pryor2008', citation: 'Pryor, J. A., & Prasad, S. A. (Eds.). (2008). Physiotherapy for respiratory and cardiac problems: Adults and paediatrics (4th ed.). Churchill Livingstone.' },
  { id: 'sharp1980', citation: 'Sharp, J. T., Drutz, W. S., Moisan, T., Foster, J., & Machnach, W. (1980). Postural relief of dyspnea in severe chronic obstructive pulmonary disease. American Review of Respiratory Disease, 122(2), 201-211.' },
  { id: 'who2006', citation: 'WHO Multicentre Growth Reference Study Group. (2006). WHO Motor Development Study: Windows of achievement for six gross motor development milestones. Acta Paediatrica, 95(Suppl. 450), 86-95.' },
  { id: 'shaw2016', citation: 'Shaw, B. A., Segal, L. S., & Section on Orthopaedics. (2016). Evaluation and referral for developmental dysplasia of the hip in infants. Pediatrics, 138(6), e20163107.' },
  { id: 'cruzjentoft2019', citation: 'Cruz-Jentoft, A. J., Bahat, G., Bauer, J., et al. (2019). Sarcopenia: Revised European consensus on definition and diagnosis. Age and Ageing, 48(1), 16-31.' },
  { id: 'fried2001', citation: 'Fried, L. P., Tangen, C. M., Walston, J., et al. (2001). Frailty in older adults: Evidence for a phenotype. Journals of Gerontology Series A, 56(3), M146-M156.' },
];

export const kinesiologyPack: ConceptPack = {
  formatVersion: 1,
  id: 'kinesiology',
  title: 'Clinical kinesiology',
  version: '0.5.0',
  credits: [
    {
      text: 'Z-Anatomy, the libre 3D atlas of anatomy (Gauthier Kervyn, Marcin Zielinski and contributors). Modified for Ossevia: bones cut to the joint ends, smoothed, joint surfaces fitted and compressed; ligament and capsule attachment areas taken from the ligament models and drawn as fibres',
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
    { id: 'hall2019', citation: 'Hall, S. J. (2019). Basic biomechanics (8th ed.). McGraw-Hill Education.' },
    { id: 'leveau2011', citation: 'LeVeau, B. F. (2011). Biomechanics of human motion: Basics and beyond for the health professions. SLACK.' },
    { id: 'murray1995', citation: 'Murray, W. M., Delp, S. L., & Buchanan, T. S. (1995). Variation of muscle moment arms with elbow and forearm position. Journal of Biomechanics, 28(5), 513-525.' },
    { id: 'winter1995', citation: 'Winter, D. A. (1995). Human balance and posture control during standing and walking. Gait & Posture, 3(4), 193-214.' },
    { id: 'prieto1996', citation: 'Prieto, T. E., Myklebust, J. B., Hoffmann, R. G., Lovett, E. G., & Myklebust, B. M. (1996). Measures of postural steadiness: Differences between healthy young and elderly adults. IEEE Transactions on Biomedical Engineering, 43(9), 956-966.' },
    { id: 'horak1986', citation: 'Horak, F. B., & Nashner, L. M. (1986). Central programming of postural movements: Adaptation to altered support-surface configurations. Journal of Neurophysiology, 55(6), 1369-1381.' },
    { id: 'duncan1990', citation: 'Duncan, P. W., Weiner, D. K., Chandler, J., & Studenski, S. (1990). Functional reach: A new clinical measure of balance. Journal of Gerontology, 45(6), M192-M197.' },
    { id: 'thelen1996', citation: 'Thelen, D. G., Schultz, A. B., Alexander, N. B., & Ashton-Miller, J. A. (1996). Effects of age on rapid ankle torque development. Journal of Gerontology: Medical Sciences, 51A(5), M226-M232.' },
    { id: 'rubenstein2006', citation: 'Rubenstein, L. Z. (2006). Falls in older people: Epidemiology, risk factors and strategies for prevention. Age and Ageing, 35(Suppl. 2), ii37-ii41.' },
    { id: 'bateni2005', citation: 'Bateni, H., & Maki, B. E. (2005). Assistive devices for balance and mobility: Benefits, demands, and adverse consequences. Archives of Physical Medicine and Rehabilitation, 86(1), 134-145.' },
    { id: 'eng2002', citation: 'Eng, J. J., & Chu, K. S. (2002). Reliability and comparison of weight-bearing ability during standing tasks for individuals with chronic stroke. Archives of Physical Medicine and Rehabilitation, 83(8), 1138-1144.' },
    { id: 'gardiner1981', citation: 'Gardiner, M. D. (1981). The principles of exercise therapy (4th ed.). Bell & Hyman.' },
    { id: 'kaufer1971', citation: 'Kaufer, H. (1971). Mechanical function of the patella. Journal of Bone and Joint Surgery (American), 53(8), 1551-1560.' },
    { id: 'escamilla1998', citation: 'Escamilla, R. F., Fleisig, G. S., Zheng, N., Barrentine, S. W., Wilk, K. E., & Andrews, J. R. (1998). Biomechanics of the knee during closed kinetic chain and open kinetic chain exercises. Medicine & Science in Sports & Exercise, 30(4), 556-569.' },
    { id: 'wilk1996', citation: 'Wilk, K. E., Escamilla, R. F., Fleisig, G. S., Barrentine, S. W., Andrews, J. R., & Boyd, M. L. (1996). A comparison of tibiofemoral joint forces and electromyographic activity during open and closed kinetic chain exercises. American Journal of Sports Medicine, 24(4), 518-527.' },
    { id: 'steinkamp1993', citation: 'Steinkamp, L. A., Dillingham, M. F., Markel, M. D., Hill, J. A., & Kaufman, K. R. (1993). Biomechanical considerations in patellofemoral joint rehabilitation. American Journal of Sports Medicine, 21(3), 438-444.' },
    { id: 'neumann1989', citation: 'Neumann, D. A. (1989). Biomechanical analysis of selected principles of hip joint protection. Arthritis Care and Research, 2(4), 146-155.' },
    { id: 'codman1934', citation: 'Codman, E. A. (1934). The shoulder: Rupture of the supraspinatus tendon and other lesions in or about the subacromial bursa. Thomas Todd.' },
    { id: 'wilke1999', citation: 'Wilke, H.-J., Neef, P., Caimi, M., Hoogland, T., & Claes, L. E. (1999). New in vivo measurements of pressures in the intervertebral disc in daily life. Spine, 24(8), 755-762.' },
    { id: 'waters1993', citation: 'Waters, T. R., Putz-Anderson, V., Garg, A., & Fine, L. J. (1993). Revised NIOSH equation for the design and evaluation of manual lifting tasks. Ergonomics, 36(7), 749-776.' },
    { id: 'mcgill2016', citation: 'McGill, S. (2016). Low back disorders: Evidence-based prevention and rehabilitation (3rd ed.). Human Kinetics.' },
    { id: 'vandieen1999', citation: 'van Dieën, J. H., Hoozemans, M. J. M., & Toussaint, H. M. (1999). Stoop or squat: A review of biomechanical studies on lifting technique. Clinical Biomechanics, 14(10), 685-696.' },
    { id: 'brackley2004', citation: "Brackley, H. M., & Stevenson, J. M. (2004). Are children's backpack weight limits enough? A critical review of the relevant literature. Spine, 29(19), 2184-2190." },
    { id: 'hansraj2014', citation: 'Hansraj, K. K. (2014). Assessment of stresses in the cervical spine caused by posture and position of the head. Surgical Technology International, 25, 277-279.' },
    { id: 'osha-work', citation: 'Occupational Safety and Health Administration. (n.d.). Computer workstations eTool. U.S. Department of Labor.', url: 'https://www.osha.gov/etools/computer-workstations' },
    { id: 'nordin2012', citation: 'Nordin, M., & Frankel, V. H. (2012). Basic biomechanics of the musculoskeletal system (4th ed.). Lippincott Williams & Wilkins.' },
    { id: 'butler1978', citation: 'Butler, D. L., Grood, E. S., Noyes, F. R., & Zernicke, R. F. (1978). Biomechanics of ligaments and tendons. Exercise and Sport Sciences Reviews, 6, 125-181.' },
    { id: 'alexander1977', citation: 'Alexander, R. McN., & Bennet-Clark, H. C. (1977). Storage of elastic strain energy in muscle and other tissues. Nature, 265, 114-117.' },
    { id: 'simoneau2001', citation: 'Simoneau, G. G., Bereda, S. M., Sobush, D. C., & Starsky, A. J. (2001). Biomechanics of elastic resistance in therapeutic exercise programs. Journal of Orthopaedic and Sports Physical Therapy, 31(1), 16-24.' },
    { id: 'kisner2018', citation: 'Kisner, C., Colby, L. A., & Borstad, J. (2018). Therapeutic exercise: Foundations and techniques (7th ed.). F. A. Davis.' },
    { id: 'johal2005', citation: "Johal, P., Williams, A., Wragg, P., Hunt, D., & Gedroyc, W. (2005). Tibio-femoral movement in the living knee: A study of weight bearing and non-weight bearing knee kinematics using 'interventional' MRI. Journal of Biomechanics, 38(2), 269-276." },
    ...STAGE59_SOURCES,
    ...STAGE60_SOURCES,
    ...STAGE61_SOURCES,
    ...STAGE62_SOURCES,
    ...STAGE63_SOURCES,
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
    upgradeCog(concept('balance-lean', 'Centre of gravity and base of support', ['centre of gravity', 'center of gravity', 'base of support', 'line of gravity', 'limit of stability', 'limits of stability', 'postural stability'],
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
      ]))),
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
    newton,
    grfWalk,
    vectors,
    resolve,
    anglePull,
    jrf,
    fbd,
    factors,
    cop,
    balanceSD,
    falls,
    aids,
    fixation,
    stroke,
    leverClasses,
    mechAdv,
    curl,
    hipTorque,
    kneeExt,
    patellaPulley,
    chains,
    pendulum,
    lifting,
    discLoad,
    schoolBag,
    workstation,
    resistance,
    springs,
    stressStrain,
    creepRelax,
    recoil,
    frictionC,
    workEnergy,
    momentumC,
    medBall,
    inertia,
    contraction,
    staticDynamic,
    lengthTension,
    forceVel,
    insufficiency,
    pennationC,
    groupAction,
    motorUnitsC,
    reflexC,
    emgTasks,
    heelDropC,
    nordicC,
    mmtC,
    gonioE,
    gonioK,
    prrC,
    positionsC,
    kyphosisC,
    photoC,
    cobbC,
    pregnancyC,
    markersC,
    gaitSpatial,
    gaitPlanes,
    gaitMoments,
    gaitMuscles,
    stsPhases,
    gaitParkinson,
    gaitAtaxic,
    gaitScissor,
    gaitCrouch,
    gaitWaddling,
    crutchGaits,
    pwbC,
    crutchStairs,
    runningC,
    jumpC,
    throwC,
    spasticityC,
    rigidityC,
    hypotoniaC,
    synergyC,
    ataxiaC,
    choreaC,
    tremorC,
    kneeOA,
    hipReplace,
    kneeReplace,
    gowersC,
    ribsC,
    diaphragmC,
    volumesC,
    expansionC,
    breathExC,
    breathlessC,
    milestonesC,
    ddhC,
    frailtyC,
  ],
};
// stage 60: the older posture views step aside for the new posture wording
const tweak = (id: string, f: (c: Concept) => void) => { const c = kinesiologyPack.concepts.find((x) => x.id === id); if (c) f(c); };
tweak('posture-lordosis', (c) => { c.avoid = [...(c.avoid ?? []), '\\bkyphos\\w*|\\bkyphotic\\b']; });
tweak('posture-forward-head', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(craniovertebral|photogrammetr\\w*|photograph)\\b']; });
tweak('posture-scoliosis', (c) => { c.notFor = [...(c.notFor ?? []), '\\b(cobb|adams|scoliometer|forward[- ]bend|angle of trunk rotation)\\b']; });
// stage 62: older views step aside for running, jumping, throwing, synergy and crutch wording
tweak('ground-reaction-force', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(running|jogging|sprint\\w*|jump\\w*|landing)\\b']; });
tweak('tendon-recoil', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(jump\\w*|landing|countermovement)\\b']; });
tweak('open-closed-chain', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(throw\\w*|pitch(ing|er)|bowling|kick\\w*|serve)\\b']; });
tweak('elbow-flexion', (c) => { c.avoid = [...(c.avoid ?? []), '\\bsynerg\\w*\\b']; });
tweak('partial-weight-bearing', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(gait|pattern|crutch\\w*|exercis\\w*|chain)\\b']; });
tweak('throwing', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(medicine ball|ball throw|catch\\w*|chest pass)\\b']; });
tweak('spasticity', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(gait|walk\\w*)\\b']; });
// stage 63a: every option has words, so a note sentence (or one part of it) can open it. Appended after a concept's
// own presets; where several match, the later one wins.
const addPresets = (ids: string[], list: { when: string; values: PlayValues }[]) => { for (const id of ids) tweak(id, (c) => { if (c.play) c.play.presets = [...(c.play.presets ?? []), ...list]; }); };
const KNEE_TESTS = ['knee-lachman', 'knee-drawer', 'knee-collateral-stress', 'knee-pivot-shift', 'knee-instability'];
const TORN = '[^.]{0,25}\\b(tear|tears|torn|rupture\\w*|deficien\\w*|injur\\w*)\\b';
addPresets(KNEE_TESTS, [
  { when: `\\b(acl|anterior cruciate)\\b${TORN}|\\b(torn|ruptured|deficient)\\b[^.]{0,15}\\b(acl|anterior cruciate)\\b`, values: { injury: 'acl' } },
  { when: `\\b(pcl|posterior cruciate)\\b${TORN}|\\b(torn|ruptured|deficient)\\b[^.]{0,15}\\b(pcl|posterior cruciate)\\b`, values: { injury: 'pcl' } },
  { when: `\\b(mcl|medial collateral)\\b${TORN}|\\b(torn|ruptured|deficient)\\b[^.]{0,15}\\b(mcl|medial collateral)\\b`, values: { injury: 'mcl' } },
  { when: `\\b(lcl|lateral collateral)\\b${TORN}|\\b(torn|ruptured|deficient)\\b[^.]{0,15}\\b(lcl|lateral collateral)\\b`, values: { injury: 'lcl' } },
  { when: '\\b(acl|anterior cruciate)\\b[^.]{0,30}\\b(mcl|medial collateral)\\b[^.]{0,25}\\b(tears?|torn|rupture\\w*|injur\\w*)\\b', values: { injury: 'acl-mcl' } },
]);
addPresets(['knee-drawer'], [{ when: '\\bposterior drawer\\b', values: { test: 'post-drawer' } }]);
addPresets(['knee-collateral-stress'], [{ when: '\\bvarus\\b', values: { test: 'varus' } }, { when: '\\b(full extension|knee straight|0°)\\b', values: { at: '0' } }]);
addPresets(['knee-instability'], [{ when: '\\blanding straight\\b|\\bstraight[- ]knee', values: { load: 'straight' } }, { when: '\\bvalgus\\b|\\b(knee|knees) (falls?|pushed|collaps\\w*) in', values: { load: 'valgus' } }, { when: '\\bvarus\\b|\\bpushed out', values: { load: 'varus' } }]);
addPresets(['knee-screw-home'], [{ when: '\\b(standing up|closed[- ]chain|weight[- ]bearing|femur (rotates|turns|moves))\\b', values: { mover: 'femur' } }]);
addPresets(['shoulder-rhythm', 'shoulder-sc-ac', 'shoulder-impingement'], [
  { when: '\\bscapula\\w* (held|fixed|still)\\b|\\bfixed scapula\\b', values: { rhythm: 'fixed' } },
  { when: '\\bfrozen shoulder\\b|\\badhesive capsulitis\\b|\\bstiff (glenohumeral|shoulder)\\b', values: { rhythm: 'frozen' } },
  { when: '\\b(weak|paralys\\w*|palsy of) (the )?serratus\\b|\\bwinging\\b', values: { rhythm: 'serratus' } },
]);
addPresets(['packed-positions', 'capsular-patterns'], [{ when: '\\b(shoulder|glenohumeral)\\b', values: { joint: 'shoulder' } }, { when: '\\bhip\\b', values: { joint: 'hip' } }, { when: '\\bknee\\b', values: { joint: 'knee' } }]);
addPresets(['packed-positions'], [{ when: '\\bloose[- ]packed\\b|\\bresting position\\b', values: { pos: 'loose' } }]);
addPresets(['capsular-patterns'], [{ when: '\\bnon[- ]capsular\\b', values: { pattern: 'non-capsular' } }]);
addPresets(['end-feels'], [
  { when: '\\bsoft\\b', values: { feel: 'soft' } },
  { when: '\\b(hard|bony)\\b|\\bbone[- ]to[- ]bone\\b', values: { feel: 'hard' } },
  { when: '\\b(capsular|firm)\\b', values: { feel: 'capsular' } },
  { when: '\\bspringy\\b', values: { feel: 'springy' } },
  { when: '\\bspasm\\b', values: { feel: 'spasm' } },
  { when: '\\bempty\\b', values: { feel: 'empty' } },
]);
addPresets(['mulligan-snag'], [{ when: '\\bL3[-/ ]?L?4\\b', values: { level: 'L3-L4' } }, { when: '\\bL5[-/ ]?S1\\b|\\blumbosacral\\b', values: { level: 'L5-S1' } }]);
addPresets(['mckenzie-extension'], [{ when: '\\bstanding\\b', values: { pos: 'standing' } }, { when: '\\bslump\\w*\\b', values: { pos: 'slumped' } }, { when: '\\b(prone|lying face down)\\b', values: { pos: 'prone' } }, { when: '\\bon (the |your )?elbows\\b|\\bprone on elbows\\b', values: { pos: 'elbows' } }]);
addPresets(['posture-plumb', 'posture-lordosis', 'posture-flat-back', 'posture-sway-back', 'posture-forward-head'], [
  { when: '\\b(ideal|normal) (posture|alignment)\\b', values: { variant: 'normal' } },
  { when: '\\blordo\\w*', values: { variant: 'lordosis' } },
  { when: '\\bflat[- ]?back\\b', values: { variant: 'flat-back' } },
  { when: '\\bsway[- ]?back\\b', values: { variant: 'sway-back' } },
  { when: '\\bforward head\\b', values: { variant: 'forward-head' } },
]);
addPresets(['arthro-roll', 'arthro-slide', 'arthro-spin'], [
  { when: '\\b(rolls?|rolling)\\b', values: { movement: 'roll' } },
  { when: '\\b(slides?|sliding|glides?|gliding)\\b', values: { movement: 'slide' } },
  { when: '\\bspin(s|ning)?\\b', values: { movement: 'spin' } },
  { when: '\\b(rolls?|rolling)\\b[^.]{0,25}\\b(slides?|sliding|glides?|gliding)\\b', values: { movement: 'rollslide' } },
]);
const VIEW_WORDS = [
  { when: '\\b(from|seen from) the side\\b|\\bsagittal plane\\b', values: { view: 'side' } },
  { when: '\\b(from|seen from) the front\\b|\\b(frontal|coronal) plane\\b', values: { view: 'front' } },
  { when: '\\b(from )?behind\\b|\\bposterior view\\b', values: { view: 'back' } },
];
addPresets(['gait-normal', 'gait-trendelenburg', 'gait-lurch', 'gait-foot-drop', 'gait-hemiplegic', 'gait-antalgic', 'gait-parkinsonian', 'gait-ataxic', 'gait-scissor', 'gait-crouch', 'gait-waddling'], VIEW_WORDS);
addPresets(['crutch-gaits', 'partial-weight-bearing'], [{ when: '\\b(from|seen from) the front\\b', values: { view: 'front' } }]);
addPresets(['throwing'], [{ when: '\\bfrom above\\b', values: { view: 'above' } }]);
addPresets(['running-gait'], [{ when: '\\bwalk\\w*', values: { gait: 'walk' } }, { when: '\\b(running|jogging|runners?)\\b', values: { gait: 'jog' } }, { when: '\\bsprint\\w*', values: { gait: 'sprint' } }]);
const TONE_WORDS: { when: string; values: PlayValues }[] = [
  { when: '\\bnormal tone\\b', values: { tone: 'normal' } },
  { when: '\\bspastic\\w*', values: { tone: 'spastic' } },
  { when: '\\blead[- ]pipe\\b|\\brigidity\\b', values: { tone: 'rigid' } },
  { when: '\\bcog[- ]?wheel\\w*', values: { tone: 'cogwheel' } },
  { when: '\\bhypoton\\w*|\\bflaccid\\w*|\\blow (muscle )?tone\\b', values: { tone: 'hypo' } },
  { when: '\\b(grade|mas)\\s*1\\b(?!\\+)', values: { mas: '1' } },
  { when: '\\b(grade|mas)\\s*1\\+', values: { mas: '1+' } },
  { when: '\\b(grade|mas)\\s*2\\b', values: { mas: '2' } },
  { when: '\\b(grade|mas)\\s*3\\b', values: { mas: '3' } },
  { when: '\\b(grade|mas)\\s*4\\b', values: { mas: '4' } },
];
addPresets(['spasticity', 'rigidity', 'hypotonia'], TONE_WORDS);
addPresets(['disc-load-positions'], [
  { when: '\\bside[- ]?lying\\b|\\blying on (the|your|one) side\\b', values: { pos: 'side' } },
  { when: '\\b(prone|lying face down)\\b', values: { pos: 'prone' } },
  { when: '\\bstanding\\b[^.]{0,25}\\b(extension|bent backwards?|bend\\w* back\\w*)\\b', values: { pos: 'stand-ext' } },
  { when: '\\bsitting\\b[^.]{0,25}\\b(upright|straight)\\b', values: { pos: 'sit-straight' } },
  { when: '\\bsitting\\b[^.]{0,25}\\b(bent fully|bent forwards?|flexed)\\b', values: { pos: 'sit-flex' } },
  { when: '\\blift\\w*\\b[^.]{0,30}\\bknees? bent\\b', values: { pos: 'lift-knees' } },
  { when: '\\b(hold|holding|carry\\w*)\\b[^.]{0,30}\\bclose\\b', values: { pos: 'hold-close' } },
]);
addPresets(['hip-replacement-precautions'], [{ when: '\\bside[- ]?lying\\b|\\blying on the (good|other) side\\b', values: { task: 'side' } }, { when: '\\bpivot\\w*\\b|\\bturning on\\b', values: { task: 'pivot' } }, { when: '\\blunge\\w*\\b|\\blong stride\\b', values: { task: 'lunge' } }]);
addPresets(['breathlessness-positions'], [{ when: '\\bsitting upright\\b', values: { pos: 'upright' } }]);
addPresets(['hand-grips'], [{ when: '\\bopen hand\\b', values: { grip: 'open' } }]);
addPresets(['rigidity'], [{ when: '\\blead[- ]pipe\\b', values: { tone: 'rigid' } }]);
addPresets(['jump-landing'], [{ when: '\\bsoft landing\\b', values: { land: 'soft' } }]);
addPresets(['walking-aids'], [{ when: '\\b(no|without (an?|any)) (walking )?aids?\\b', values: { aid: 'none' } }]);
addPresets(['capsular-patterns'], [{ when: '\\bnormal (joint|range)\\b', values: { pattern: 'normal' } }]);
addPresets(['spinal-coupling'], [{ when: '\\bno coupling\\b|\\bpure side[- ]?bend\\w*', values: { couple: 'none' } }]);
addPresets(['joint-types'], [{ when: '\\bbiaxial\\b|\\btwo (axes|degrees of freedom)\\b', values: { axis: 'two' } }, { when: '\\btriaxial\\b|\\bthree (axes|degrees of freedom)\\b', values: { axis: 'three' } }]);
// stage 63b: body build in walking (a claim on each walking view that has the build controls)
for (const id of ['gait-step-stride', 'gait-three-planes', 'gait-moments']) tweak(id, (c) => addClaim(c, 'Adults with obesity walk more slowly, with shorter and wider steps, longer stance and double support, arms held further from the trunk and more side-to-side sway; the body outline and these changes are blended between BMI 22 and 40 as a teaching approximation.', ['spyropoulos1991', 'devita2003', 'browning2007', 'lai2008']));
addPresets(['gait-step-stride', 'gait-three-planes', 'gait-moments'], [{ when: '\\b(obes\\w*|overweight|high(er)? bmi|heav(y|ier) (person|people|walkers?))\\b', values: { mass: 120, height: 170 } }]);
// stage 63b: in every whole-body view the body mass comes with the height and the see-through outline (the BMI widens
// the outline; in the balance views it also moves the centre of gravity forward)
const BODY_KEYS = new Set(['kine-newton', 'kine-stability', 'kine-crutch', 'kine-lifting', 'kine-activity']);
const STATURE_BUILD = [slider('stature', 'Height', 175, 150, 200, ' cm', 'With the mass this gives the BMI.', 1), BUILD[1], BUILD[2]];
for (const c of kinesiologyPack.concepts) {
  const a0 = c.layers.anatomy?.assets?.[0];
  const key = a0 && a0.kind === 'procedural' ? a0.key : undefined;
  const p = c.play;
  if (!p || !key) continue;
  const jump = key === 'kine-sport' && c.id === 'jump-landing';
  if (!BODY_KEYS.has(key) && !jump) continue;
  const i = p.controls.findIndex((k) => k.id === 'mass');
  if (i < 0 && !jump) continue;
  const build = jump ? STATURE_BUILD : BUILD;
  const rest = p.controls.filter((k) => !['mass', 'height', 'outline'].includes(k.id));
  p.controls = i < 0 ? [...rest, ...build] : [...rest.slice(0, i), ...build, ...rest.slice(i)];
}
// stage 63b: every control either changes the model, or says plainly that it changes the numbers only or acts only with
// another setting (found by the controls audit: each control moved, the 3D picture compared before and after)
const noteCtl = (id: string, ctl: string, note: { numbersOnly?: boolean; needs?: string }) => tweak(id, (c) => { const k = c.play?.controls.find((x) => x.id === ctl); if (k) Object.assign(k, note); });
const NUMBERS_ONLY: [string, string][] = [
  ['resistance-curve', 'mass'], ['mechanical-advantage', 'mass'], ['biceps-curl-torque', 'mass'], ['knee-extension-torque', 'mass'], ['open-closed-chain', 'mass'],
  ['pulley-patella', 'mass'], ['moment-of-inertia', 'mass'], ['free-body-diagram', 'mass'], ['joint-reaction-force', 'mass'], ['pendulum', 'mass'], ['angle-of-pull', 'mass'],
  ['force-vectors', 'mass'], ['momentum-impulse', 'mass'], ['force-velocity', 'mass'], ['lever-classes', 'mass'], ['fixation', 'mass'], ['heel-drop', 'mass'], ['hip-abductor-torque', 'mass'],
  ['shoulder-impingement', 'inflamed'], ['static-dynamic-work', 'strength'], ['work-energy-power', 'secs'],
];
for (const [id, ctl] of NUMBERS_ONLY) noteCtl(id, ctl, { numbersOnly: true });
for (const id of ['arthro-roll', 'arthro-slide', 'arthro-spin']) noteCtl(id, 'slip', { needs: 'Acts with "Roll with slide" once the surface moves.' });
for (const id of ['posture-plumb', 'posture-lordosis', 'posture-flat-back', 'posture-sway-back', 'posture-forward-head']) noteCtl(id, 'variant', { needs: 'Raise "How marked the deviation is" above 0% to see it.' });
noteCtl('knee-instability', 'load', { needs: 'Choose a torn ligament first: an intact knee stays stable whatever the load.' });
noteCtl('knee-instability', 'pull', { needs: 'Acts with a torn ligament chosen.' });
noteCtl('passive-to-resisted', 'lesion', { needs: 'The painful structure is marked when it is stressed: the resisted test (muscle and tendon) or the end of the range (capsule).' });
for (const id of ['rigidity', 'hypotonia']) noteCtl(id, 'mas', { needs: 'Used for spasticity only.' });
for (const id of ['rigidity', 'hypotonia']) noteCtl(id, 'speed', { needs: 'Spasticity changes with the speed; rigidity and low tone do not, which is how they are told apart.' });
noteCtl('stability-factors', 'floor', { needs: 'Acts when the push is large enough to make the feet slide.' });
noteCtl('stability-factors', 'pushDir', { needs: 'Acts once there is a push.' });
noteCtl('gait-step-stride', 'cadence', { needs: 'Changes the speed of the walk when it plays, and the numbers.' });
noteCtl('crutch-gaits', 'load', { needs: 'Acts with the partial weight-bearing pattern.' });
noteCtl('contraction-types', 'speed', { needs: 'Acts with the isokinetic contraction.' });
noteCtl('tremor', 'slow', { needs: 'Changes how fast the tremor plays.' });
tweak('limb-ataxia', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(rest(ing)?|postural|essential)\\b[^.]{0,30}\\btremors?\\b']; });
tweak('tremor', (c) => { c.patterns = [...(c.patterns ?? []), '\\b(rest(ing)?|postural|essential|intention|kinetic|action) tremors?\\b']; });
tweak('momentum-impulse', (c) => { c.triggers = c.triggers.filter((t) => !/landing/i.test(t)); c.avoid = [...(c.avoid ?? []), '^(?![^]*\\b(momentum|impulse)\\b)[^]*\\blanding\\b']; });
// stage 63c: other factors that make academic and clinical sense (age, carrying, footwear, slope, weight loss, balance
// with age). Each control changes the 3D picture; the sizes are teaching approximations of the studies cited.
kinesiologyPack.sources.push(
  { id: 'murray1969', citation: 'Murray, M. P., Kory, R. C., & Clarkson, B. H. (1969). Walking patterns in healthy old men. Journal of Gerontology, 24(2), 169-178.' },
  { id: 'winter1990', citation: 'Winter, D. A., Patla, A. E., Frank, J. S., & Walt, S. E. (1990). Biomechanical walking pattern changes in the fit and healthy elderly. Physical Therapy, 70(6), 340-347.' },
  { id: 'kinoshita1985', citation: 'Kinoshita, H. (1985). Effects of different loads and carrying systems on selected biomechanical parameters describing walking gait. Ergonomics, 28(9), 1347-1362.' },
  { id: 'snow1994', citation: 'Snow, R. E., & Williams, K. R. (1994). High heeled shoes: Their effect on center of mass position, posture, three-dimensional kinematics, rearfoot motion, and ground reaction forces. Archives of Physical Medicine and Rehabilitation, 75(5), 568-576.' },
  { id: 'esenyel2003', citation: 'Esenyel, M., Walsh, K., Walden, J. G., & Gitter, A. (2003). Kinetics of high-heeled gait. Journal of the American Podiatric Medical Association, 93(1), 27-32.' },
  { id: 'gottschall2005', citation: 'Gottschall, J. S., & Kram, R. (2005). Ground reaction forces during downhill and uphill running. Journal of Biomechanics, 38(3), 445-452.' },
  { id: 'vernillo2017', citation: 'Vernillo, G., Giandolini, M., Edwards, W. B., Morin, J.-B., Samozino, P., Horvais, N., & Millet, G. Y. (2017). Biomechanics and physiology of uphill and downhill running. Sports Medicine, 47(4), 615-629.' },
  { id: 'messier2005', citation: 'Messier, S. P., Gutekunst, D. J., Davis, C., & DeVita, P. (2005). Weight loss reduces knee-joint loads in overweight and obese older adults with knee osteoarthritis. Arthritis & Rheumatism, 52(7), 2026-2032.' },
  { id: 'bliddal2014', citation: 'Bliddal, H., Leeds, A. R., & Christensen, R. (2014). Osteoarthritis, obesity and weight loss: Evidence, hypotheses and horizons. A scoping review. Obesity Reviews, 15(7), 578-586.' },
  { id: 'era2006', citation: 'Era, P., Sainio, P., Koskinen, S., Haavisto, P., Vaara, M., & Aromaa, A. (2006). Postural balance in a random sample of 7,979 subjects aged 30 years and over. Gerontology, 52(4), 204-213.' },
);
const WALK_FACTORS = [
  ch('age', 'Age', 'adult', [['adult', 'Young adult'], ['older', 'Older adult (about 70)']]),
  ch('carry', 'Carrying', 'none', [['none', 'Nothing'], ['backpack', 'Backpack'], ['hand', 'Bag in the right hand']]),
  { ...slider('load', 'Load carried', 10, 0, 30, ' kg', undefined, 1), needs: 'Acts with a backpack or a bag in the hand chosen.' },
  ch('shoes', 'Footwear', 'flat', [['flat', 'Flat shoes'], ['heels', 'High heels (7 cm)']]),
];
for (const id of ['gait-step-stride', 'gait-three-planes']) tweak(id, (c) => {
  const p = c.play!;
  const i = p.controls.findIndex((k) => k.id === 'height');
  p.controls = i < 0 ? [...p.controls, ...WALK_FACTORS] : [...p.controls.slice(0, i), ...WALK_FACTORS, ...p.controls.slice(i)];
  addClaim(c, 'Healthy older adults walk with shorter steps and longer double support, less hip extension and push-off and less arm swing, which steadies but slows the walk.', ['murray1969', 'winter1990']);
  addClaim(c, 'A backpack makes the trunk lean forward and lengthens stance and double support, more with heavier loads; a load in one hand makes the trunk lean away from it and raises the work of the opposite hip abductors.', ['kinoshita1985', 'neumann1989']);
  addClaim(c, 'High heels keep the ankle plantarflexed, increase knee flexion and shorten the steps, and shift load to the forefoot.', ['snow1994', 'esenyel2003']);
  c.claims.push({ id: `c${c.claims.length + 1}`, layer: 'medicine', text: 'The sizes of these changes on the walker (step, lean, stance) are teaching approximations of the studies cited.', sourceIds: ['winter1990', 'kinoshita1985', 'esenyel2003'], status: 'illustrative' });
});
tweak('gait-step-stride', (c) => c.play!.predict!.push(
  { question: 'With a heavy backpack, the trunk:', options: ['Leans forward, to keep the centre of gravity over the feet', 'Leans backward', 'Stays upright'], answer: 0, explain: 'The pack\'s weight sits behind the spine, so the trunk leans forward until the combined centre of gravity is over the feet again (Kinoshita 1985).', setup: { carry: 'none' }, reveal: { carry: 'backpack', load: 20 } },
  { question: 'Compared with a young adult, a healthy older adult walks with:', options: ['Shorter steps and longer double support', 'Longer steps', 'No change'], answer: 0, explain: 'Shorter steps, more time with both feet down and less push-off give a steadier, slower walk (Winter et al. 1990).', setup: { age: 'adult' }, reveal: { age: 'older' } },
));
tweak('gait-three-planes', (c) => c.play!.predict!.push(
  { question: 'In high heels, the ankle through the walk is mostly:', options: ['Plantarflexed', 'Dorsiflexed', 'Neutral'], answer: 0, explain: 'The heel holds the foot pointed down, and the knee bends more to make up for it (Esenyel et al. 2003).', setup: { shoes: 'flat', plane: 'sagittal', phase: 30 }, reveal: { shoes: 'heels', plane: 'sagittal', phase: 30 } },
));
addPresets(['gait-step-stride', 'gait-three-planes'], [
  { when: '\\b(older|elderly|ageing|aging|old age)\\b', values: { age: 'older' } },
  { when: '\\bback ?packs?\\b|\\brucksacks?\\b|\\bschool bags?\\b', values: { carry: 'backpack', load: 12 } },
  { when: '\\b(shopping bag|suitcase|bag in (one|the) hand|carry\\w* a bag|one-handed carr\\w*)\\b', values: { carry: 'hand', load: 10 } },
  { when: '\\bhigh[- ]heel\\w*\\b|\\bheeled shoes?\\b', values: { shoes: 'heels' } },
]);
addPresets(['gait-step-stride'], [
  { when: '\\b(fast|brisk) walk\\w*\\b|\\bwalk\\w* (fast|faster|briskly)\\b', values: { step: 115, cadence: 125 } },
  { when: '\\bslow walk\\w*\\b|\\bwalk\\w* slow(ly|er)?\\b', values: { step: 75, cadence: 90 } },
]);
// running on a slope
tweak('running-gait', (c) => {
  const p = c.play!;
  const i = p.controls.findIndex((k) => k.id === 'stature');
  const sl = ch('slope', 'Slope of the treadmill', 'level', [['level', 'Level'], ['up', 'Uphill (10%)'], ['down', 'Downhill (10%)']]);
  p.controls = i < 0 ? [...p.controls, sl] : [...p.controls.slice(0, i), sl, ...p.controls.slice(i)];
  p.predict!.push({ question: 'Running downhill, the impact at heel strike is:', options: ['Larger, and the quadriceps work lengthening to brake', 'Smaller', 'The same'], answer: 0, explain: 'Downhill the body falls further onto each step and the knee extensors brake eccentrically, so impacts and muscle soreness are greater; uphill the impact is smaller but the muscles must lift the body (Gottschall and Kram 2005).', setup: { slope: 'level' }, reveal: { slope: 'down' } });
  addClaim(c, 'Uphill running brings more forward lean, hip and ankle flexion and smaller impact peaks, with extra work to lift the body; downhill running brings larger impact peaks and more eccentric work by the knee extensors.', ['gottschall2005', 'vernillo2017']);
});
addPresets(['running-gait'], [{ when: '\\buphill\\b|\\bincline\\b', values: { slope: 'up' } }, { when: '\\bdownhill\\b|\\bdecline\\b', values: { slope: 'down' } }]);
// balance with age
tweak('centre-of-pressure', (c) => {
  const p = c.play!;
  p.controls.splice(1, 0, ch('age', 'Person', 'young', [['young', 'Young adult'], ['older', 'Older adult (about 70)']]));
  p.predict!.push({ question: 'A healthy 70-year-old standing quietly sways, compared with a young adult:', options: ['More, and more again with the eyes closed', 'Less', 'The same'], answer: 0, explain: 'Sway grows with age as reactions slow and sensation from the feet and the inner ear falls; older adults also lean more on vision (Era et al. 2006).', setup: { age: 'young', cond: 'open' }, reveal: { age: 'older', cond: 'open' } });
  addClaim(c, 'Postural sway increases with age, and older adults depend more on vision, so closing the eyes increases their sway more.', ['era2006', 'prieto1996']);
});
addPresets(['centre-of-pressure'], [{ when: '\\b(older|elderly|ageing|aging)\\b', values: { age: 'older' } }]);
// knee osteoarthritis: weight loss
tweak('knee-osteoarthritis', (c) => {
  const p = c.play!;
  p.controls.push(slider('lost', 'Weight lost', 0, 0, 20, ' kg', 'Lowers the force from the floor (the arrow shortens) and the load on the knee in every step.', 1));
  p.predict!.push({ question: 'For each kilogram of body weight lost, the load through the knee in each step falls by about:', options: ['4 kg', '1 kg', 'Nothing'], answer: 0, explain: 'The muscles and the force from the floor multiply body weight at the knee, so each kilogram lost takes about four off the knee\'s load in every step (Messier et al. 2005).', setup: { lost: 0 }, reveal: { lost: 10 } });
  addClaim(c, 'In overweight adults with knee osteoarthritis, each kilogram of weight lost lowers the knee\'s load by about four kilograms in each step; losing 5–10% of body weight improves pain and function.', ['messier2005', 'bliddal2014']);
});
addPresets(['knee-osteoarthritis'], [{ when: '\\bweight loss\\b|\\blos(e|ing) weight\\b', values: { lost: 10 } }]);
// ---------- stage 64: spine and pelvis (shelf "Biomechanics · Spine and pelvis") ----------
// The atlas skeleton's own neck (skull base, C1-C7), thoracic spine with ribs and sternum, lumbar spine, sacrum and hip bones,
// each vertebra on its own joint. Facet planes are measured on these bones (tools/medvr/facets); the vertebral arteries are
// the Z-Anatomy paths carried with the bones. Teaching values are said so on screen.
kinesiologyPack.sources.push(
  { id: 'whitepanjabi1990', citation: 'White, A. A., & Panjabi, M. M. (1990). Clinical biomechanics of the spine (2nd ed.). Lippincott.' },
  { id: 'bogduk2012', citation: 'Bogduk, N. (2012). Clinical and radiological anatomy of the lumbar spine (5th ed.). Churchill Livingstone.' },
  { id: 'masharawi2004', citation: 'Masharawi, Y., Rothschild, B., Dar, G., Peleg, S., Robinson, D., Been, E., & Hershkovitz, I. (2004). Facet orientation in the thoracolumbar spine: Three-dimensional anatomic and biomechanical analysis. Spine, 29(16), 1755-1763.' },
  { id: 'powers2003', citation: 'Powers, C. M., Kulig, K., Harrison, J., & Bergman, G. (2003). Segmental mobility of the lumbar spine during a posterior to anterior mobilization: Assessment using dynamic MRI. Clinical Biomechanics, 18(1), 80-83.' },
  { id: 'snodgrass2006', citation: 'Snodgrass, S. J., Rivett, D. A., & Robertson, V. J. (2006). Manual forces applied during posterior-to-anterior spinal mobilization: A review of the evidence. Journal of Manipulative and Physiological Therapeutics, 29(4), 316-329.' },
  { id: 'cramer2012', citation: 'Cramer, G. D., Ross, K., Raju, P. K., Cambron, J., Cantu, J. A., Bora, P., Dexheimer, J. M., McKinnis, R., Habeck, A. R., Selby, S., Pocius, J. D., & Gregerson, D. (2012). Quantification of cavitation and gapping of lumbar zygapophyseal joints during spinal manipulative therapy. Journal of Manipulative and Physiological Therapeutics, 35(8), 614-621.' },
  { id: 'kawchuk2015', citation: 'Kawchuk, G. N., Fryer, J., Jaremko, J. L., Zeng, H., Rowe, L., & Thompson, R. (2015). Real-time visualization of joint cavitation. PLoS ONE, 10(4), e0119470.' },
  { id: 'flynn2006', citation: 'Flynn, T. W., Childs, J. D., & Fritz, J. M. (2006). The audible pop from high-velocity thrust manipulation and outcome in individuals with low back pain. Journal of Manipulative and Physiological Therapeutics, 29(1), 40-45.' },
  { id: 'rubinstein2019', citation: 'Rubinstein, S. M., de Zoete, A., van Middelkoop, M., Assendelft, W. J. J., de Boer, M. R., & van Tulder, M. W. (2019). Benefits and harms of spinal manipulative therapy for the treatment of chronic low back pain: Systematic review and meta-analysis of randomised controlled trials. BMJ, 364, l689.' },
  { id: 'bialosky2009', citation: 'Bialosky, J. E., Bishop, M. D., Price, D. D., Robinson, M. E., & George, S. Z. (2009). The mechanisms of manual therapy in the treatment of musculoskeletal pain: A comprehensive model. Manual Therapy, 14(5), 531-538.' },
  { id: 'gorrell2023', citation: 'Gorrell, L. M., Nyirö, L., Pasquier, M., Pagé, I., Heneghan, N. R., Schweinhardt, P., & Descarreaux, M. (2023). Spinal manipulation characteristics: A scoping literature review of force-time characteristics. Chiropractic & Manual Therapies, 31, 36.' },
  { id: 'symons2002', citation: 'Symons, B. P., Leonard, T., & Herzog, W. (2002). Internal forces sustained by the vertebral artery during spinal manipulative therapy. Journal of Manipulative and Physiological Therapeutics, 25(8), 504-510.' },
  { id: 'hutting2013', citation: 'Hutting, N., Verhagen, A. P., Vijverman, V., Keesenberg, M. D., Dixon, G., & Scholten-Peeters, G. G. (2013). Diagnostic accuracy of premanipulative vertebrobasilar insufficiency tests: A systematic review. Manual Therapy, 18(3), 177-182.' },
  { id: 'ifompt2023', citation: 'Rushton, A., Carlesso, L. C., Flynn, T., Hing, W. A., Rubinstein, S. M., Vogel, S., & Kerry, R. (2023). International framework for examination of the cervical region for potential of vascular pathologies of the neck prior to musculoskeletal intervention: International IFOMPT Cervical Framework. Journal of Orthopaedic & Sports Physical Therapy, 53(1), 7-22.' },
  { id: 'kerry2009', citation: 'Kerry, R., & Taylor, A. J. (2009). Cervical arterial dysfunction: Knowledge and reasoning for manual physical therapists. Journal of Orthopaedic & Sports Physical Therapy, 39(5), 378-387.' },
);
const SEG_TIER = 'Real bones from the atlas (Z-Anatomy skull base, vertebrae, ribs, sternum and sacrum), each vertebra on its own joint; joint centres estimated from the bone shapes. Ranges at each segment are typical values (White and Panjabi 1990).';
const SP = 'Biomechanics · Spine and pelvis';
const UPPER_CAM = { position: [-0.2, 1.575, -0.1] as [number, number, number], target: [0, 1.545, -0.005] as [number, number, number] };
const FACET_CAM = { position: [-0.06, 1.11, -0.17] as [number, number, number], target: [0, 1.0, -0.005] as [number, number, number] };
const PA_CAM = { position: [-0.34, 1.09, 0.03] as [number, number, number], target: [0, 0.99, 0.03] as [number, number, number] };
const THRUST_CAM = { position: [-0.07, 1.1, -0.16] as [number, number, number], target: [0, 1.0, -0.005] as [number, number, number] };
const ARTERY_CAM = { position: [-0.17, 1.55, 0.2] as [number, number, number], target: [0, 1.5, -0.01] as [number, number, number] };

const upperNeck: Concept = {
  ...custom('upper-neck', 'Upper neck: nodding and turning', SP,
    ['upper cervical spine', 'upper neck', 'atlanto-occipital joint', 'atlantooccipital joint', 'atlanto-axial joint', 'atlantoaxial joint', 'atlas and axis', 'c0-c1', 'c1-c2', 'nodding', 'dens of the axis', 'odontoid process', 'upper cervical rotation'],
    'kine-spine-seg', { mode: 'upper' }, UPPER_CAM,
    'The real skull base, atlas and axis. Nod: the occipital condyles rock in the cupped facets of the atlas. Turn: the atlas swings around the dens of the axis. Let the lower neck join in to see each part\'s share.',
    { tier: 'real', tierNote: SEG_TIER, controls: [
      ch('move', 'Movement', 'nod', [['nod', 'Nod (yes)'], ['turn', 'Turn (no)']]),
      slider('amt', 'How far (− extension or to the right, + flexion or to the left)', 100, -100, 100, '%', undefined, 5),
      toggle('lower', 'The lower neck (C2 to C7) joins in'),
      toggle('artery', 'Show the vertebral arteries'),
    ],
    predict: [
      { question: 'Turning the head fully to one side, about how much of the turn happens between the atlas and the axis (C1-C2)?', options: ['About half', 'About a tenth', 'All of it'], answer: 0, explain: 'C1-C2 gives about 40° each way; C2 to C7 together add about the same (White and Panjabi 1990).', setup: { move: 'turn', lower: true, amt: 0 }, reveal: { move: 'turn', lower: true, amt: 100 } },
      { question: 'A small "yes" nod with the rest of the neck still happens mainly at:', options: ['The occiput on the atlas (C0-C1)', 'The atlas on the axis (C1-C2)', 'C5-C6'], answer: 0, explain: 'The occipital condyles rock forward and back in the atlas\'s cupped facets: about 25° of flexion and extension there.', setup: { move: 'nod', lower: false, amt: 0 }, reveal: { move: 'nod', lower: false, amt: 100 } },
    ] },
    [{ text: 'The atlanto-occipital joints (C0-C1) are mainly for flexion and extension (about 25°), with little rotation; the atlanto-axial joints (C1-C2) give about 40° of rotation each way, around half of the neck\'s rotation.', sourceIds: ['whitepanjabi1990', 'neumann'] },
      { text: 'The transverse ligament of the atlas holds the dens against the anterior arch, and the alar ligaments check rotation; they are named, not drawn.', sourceIds: ['neumann', 'last'] },
      { text: 'The skull, atlas and axis are the atlas bones (Z-Anatomy); the shares of each movement are typical values.', sourceIds: ['z-anatomy', 'whitepanjabi1990'], status: 'illustrative' }]),
  patterns: ['\\bupper cervical\\b', '\\batlanto-?(occipital|axial)\\b', '\\bC0[-/–]C1\\b', '\\bC1[-/–]C2\\b', '\\b(dens|odontoid)\\b', '\\bnodd?ing\\b'],
};
upperNeck.avoid = ['\\b(vertebral arter\\w*|vbi|vertebrobasilar)\\b', '\\b(forward head|craniovertebral angle|posture)\\b'];
upperNeck.play!.presets = [
  { when: '\\bnod\\w*|\\byes\\b|\\bchin tuck\\w*|\\b(flexion|extension)\\b', values: { move: 'nod' } },
  { when: '\\bextension\\b|\\blook\\w* up\\b', values: { move: 'nod', amt: -100 } },
  { when: '\\b(rotat\\w*|turn\\w*)\\b|\\bthe "?no"? movement\\b|\\bshak\\w* the head\\b', values: { move: 'turn' } },
  { when: '\\b(whole|full|lower) (neck|cervical)\\b|\\bfull rotation\\b', values: { lower: true } },
  { when: '\\bvertebral arter\\w*\\b', values: { artery: true } },
];

const FACET_LEVEL = ch('level', 'Segment', 'L3-L4', [['C4-C5', 'Neck: C4-C5'], ['T3-T4', 'Upper thoracic: T3-T4'], ['T6-T7', 'Mid thoracic: T6-T7'], ['L3-L4', 'Lumbar: L3-L4'], ['L5-S1', 'Lumbosacral: L5-S1']]);
const facetC: Concept = {
  ...custom('facet-orientation', 'Facet joint orientation by region', SP,
    ['facet orientation', 'facet joint orientation', 'orientation of the facets', 'zygapophyseal joint orientation', 'facet joints', 'zygapophyseal joints', 'zygapophysial joints', 'apophyseal joints', 'facet plane', 'cervical facets', 'thoracic facets', 'lumbar facets', 'regional spinal movement'],
    'kine-spine-seg', { mode: 'facets' }, FACET_CAM,
    'One segment of the real spine, from behind and to the side. The purple discs are the facet planes measured on these bones. Move the upper vertebra: the facets\' angle decides what each region does freely and what it blocks.',
    { tier: 'real', tierNote: `${SEG_TIER} Facet planes fitted to the facet surfaces of these vertebrae (about 500 points per bone, so good to about 10°).`, controls: [
      FACET_LEVEL,
      ch('move', 'Movement', 'rot', [['flex', 'Flexion and extension'], ['side', 'Side bending'], ['rot', 'Rotation']]),
      slider('amt', 'How far (share of the typical range)', 100, -100, 100, '%', undefined, 5),
    ],
    predict: [
      { question: 'The lumbar facets stand upright and face each other. Which movement do they block most?', options: ['Rotation', 'Flexion', 'Extension'], answer: 0, explain: 'Turning presses one facet into its partner within a degree or two, so each lumbar segment rotates only about 2°.', setup: { level: 'L3-L4', move: 'rot', amt: 0 }, reveal: { level: 'L3-L4', move: 'rot', amt: 100 } },
      { question: 'Which region turns most at each segment?', options: ['Thoracic', 'Lumbar', 'Both the same'], answer: 0, explain: 'Thoracic facets lie close to the frontal plane, on a circle around the body: about 8° of rotation per segment against 2° in the lumbar spine (White and Panjabi 1990).', setup: { level: 'L3-L4', move: 'rot', amt: 100 }, reveal: { level: 'T6-T7', move: 'rot', amt: 100 } },
    ] },
    [{ text: 'Facet planes change by region: cervical facets lie about 45° from the transverse plane, near the frontal plane; thoracic facets about 60° from the transverse plane and 20° from the frontal plane; lumbar facets near vertical, about 45° from the frontal plane at L4-L5 and L5-S1 and closer to the sagittal plane above.', sourceIds: ['whitepanjabi1990', 'masharawi2004', 'bogduk2012'] },
      { text: 'Their orientation guides each region\'s movement: free rotation in the thoracic spine (limited by the ribs), free flexion and extension but little rotation in the lumbar spine.', sourceIds: ['whitepanjabi1990', 'neumann'] },
      { text: 'The facet planes are measured on these atlas bones; the ranges at each segment are typical values.', sourceIds: ['z-anatomy', 'whitepanjabi1990'], status: 'illustrative' }]),
  patterns: ['\\b(facet|zygapophys[ie]al|apophyseal)( joints?)?\\b[^.]{0,40}\\b(orient\\w*|angle|plane|face|facing|direction)\\b', '\\borientation of the (facet|zygapophys[ie]al)\\w*\\b', '\\b(cervical|thoracic|lumbar) facets?\\b', '\\b(cervical|thoracic|lumbar|the) (facets?|facet joints|zygapophys[ie]al joints)\\b[^.]{0,60}\\b(planes?|orient\\w*|fac(e|es|ing)|limits?|allows?|blocks?|rotation|inclined)\\b'],
};
facetC.play!.presets = [
  { when: '\\b(cervical|neck)\\b', values: { level: 'C4-C5' } },
  { when: '\\bupper thoracic\\b', values: { level: 'T3-T4' } },
  { when: '\\b(thoracic|mid[- ]back|dorsal)\\b', values: { level: 'T6-T7' } },
  { when: '\\b(lumbar|low(er)? back)\\b', values: { level: 'L3-L4' } },
  { when: '\\b(lumbosacral|L5[-/ ]?S1)\\b', values: { level: 'L5-S1' } },
  { when: '\\b(flexion|extension|bending forwards?)\\b', values: { move: 'flex' } },
  { when: '\\b(side[- ]?bend\\w*|lateral flexion)\\b', values: { move: 'side' } },
  { when: '\\b(rotat\\w*|twist\\w*|turn\\w*)\\b', values: { move: 'rot' } },
];

const paC: Concept = {
  ...custom('pa-pressures', 'Segmental movement and PA pressures', SP,
    ['pa pressure', 'pa pressures', 'posteroanterior pressure', 'posterior-anterior pressure', 'posterior to anterior pressure', 'central pa', 'unilateral pa', 'passive accessory intervertebral movement', 'paivm', 'paivms', 'segmental mobility', 'segmental movement', 'spring test', 'spinal springing'],
    'kine-spine-seg', { mode: 'pa' }, PA_CAM,
    'Lying face down. Press on one vertebra (central on the spinous process, or unilateral over the right facet joint): it moves forward and extends, its neighbours move less. The graph gives the pressure against the movement felt under the hand.',
    { tier: 'real', tierNote: `${SEG_TIER} The stiffness under the hand, the vertebra\'s own share of the movement and the first resistance and end of the range are teaching values; the pattern of the neighbours moving follows Powers et al. 2003.`, controls: [
      ch('level', 'Level', 'L3', [['C5', 'C5 (neck)'], ['T6', 'T6 (thoracic)'], ['L3', 'L3 (lumbar)'], ['L4', 'L4 (lumbar)']]),
      ch('type', 'Pressure', 'central', [['central', 'Central (on the spinous process)'], ['unilateral', 'Unilateral (right side, over the facet joint)']]),
      slider('force', 'Pressure', 120, 0, 200, ' N', 'Played, it oscillates as in a grade III-IV mobilisation. In the neck it stops at 80 N.', 5),
      { ...toggle('big', 'Show the movement 5 times larger'), default: true },
    ],
    predict: [
      { question: 'A central PA pressure on L3: which vertebrae move?', options: ['L3 most, and L2 and L4 a little', 'Only L3', 'The whole spine equally'], answer: 0, explain: 'The pressed vertebra moves forward and extends; the segments above and below move too, less (Powers et al. 2003). A PA pressure is not specific to one level.', setup: { force: 0, type: 'central', level: 'L3' }, reveal: { force: 150, type: 'central', level: 'L3' } },
      { question: 'A unilateral PA pressure on the right side of L3 turns the vertebra:', options: ['To the left (the spinous process moves right)', 'To the right', 'Not at all'], answer: 0, explain: 'The right side is pushed forward, so the body of the vertebra turns away from it, to the left.', setup: { force: 0, type: 'unilateral', level: 'L3' }, reveal: { force: 150, type: 'unilateral', level: 'L3' } },
    ] },
    [{ text: 'A posterior-to-anterior pressure on a lumbar spinous process extends the segment pressed, and at L3 to L5 the adjacent segments extend too; the movement is not confined to one level.', sourceIds: ['powers2003'] },
      { text: 'Clinicians judge segmental stiffness and pain response with PA pressures (passive accessory intervertebral movements); the forces used vary widely between clinicians.', sourceIds: ['hengeveld2014', 'snodgrass2006'] },
      { text: 'The stiffness, the share of the movement that is the vertebra itself and the resistance points are teaching values.', sourceIds: ['snodgrass2006'], status: 'illustrative' }]),
  patterns: ['\\b(central|unilateral) pa\\b', '\\bpa (pressures?|mobili[sz]\\w*)\\b', '\\bpostero-?anterior (pressure|glide|mobili[sz]\\w*)\\b', '\\bposterior[- ]to[- ]anterior (pressure|glide|mobili[sz]\\w*)\\b', '\\bpaivms?\\b', '\\bpassive accessory intervertebral\\b', '\\bsegmental (mobility|movement|stiffness)\\b', '\\bspring(ing)? test\\b', '(\\bgrades? (I{1,3}|IV|[1-4]) )?\\b(postero-?anterior|posterior[- ]to[- ]anterior|central|unilateral|pa) (pa )?(pressures?|glides?|mobili[sz]\\w*)\\b[^.]{0,20}\\b(on|at|of|to) (the )?(C|T|L)\\d{1,2}\\b'],
};
paC.play!.presets = [
  { when: '\\bcentral\\b', values: { type: 'central' } },
  { when: '\\bunilateral\\b', values: { type: 'unilateral' } },
  { when: '\\b(cervical|neck|C5)\\b', values: { level: 'C5', force: 50 } },
  { when: '\\b(thoracic|T6)\\b', values: { level: 'T6' } },
  { when: '\\bL3\\b', values: { level: 'L3' } },
  { when: '\\bL4\\b', values: { level: 'L4' } },
  { when: '\\bgrades? (I|1|II|2)\\b(?![IV])', values: { force: 30 } },
  { when: '\\bgrades? (III|3)\\b', values: { force: 110 } },
  { when: '\\bgrades? (IV|4)\\b', values: { force: 170 } },
];

const thrustC: Concept = {
  ...custom('thrust-mobilisation', 'Thrust manipulation and mobilisation', SP,
    ['thrust manipulation', 'spinal manipulation', 'spinal manipulative therapy', 'high velocity low amplitude', 'high-velocity low-amplitude', 'hvla', 'hvla thrust', 'manipulation versus mobilisation', 'manipulation versus mobilization', 'cavitation', 'joint cavitation', 'audible pop', 'joint cracking', 'spinal adjustment', 'chiropractic adjustment'],
    'kine-spine-seg', { mode: 'thrust' }, THRUST_CAM,
    'One real segment with the facet joint on the upper side. Mobilisation: slow, repeated pressure. Thrust: a slow pre-load, then a quick small thrust; the facet opens (gaps) and a gas cavity may form in the joint fluid. The graph shows the force over time.',
    { tier: 'real', tierNote: `${SEG_TIER} Facet planes measured on these bones. The gap follows MRI measurements (Cramer et al. 2012); forces are teaching values within the published range.`, controls: [
      ch('tech', 'Technique', 'thrust', [['thrust', 'Thrust manipulation'], ['mob', 'Mobilisation']]),
      ch('region', 'Region', 'lumbar', [['lumbar', 'Low back: L4-L5'], ['neck', 'Neck: C4-C5']]),
      { ...toggle('pop', 'A pop (cavitation) happens'), default: true, needs: 'Acts with the thrust.' },
      { ...toggle('big', 'Show the gap 5 times larger'), default: true },
    ],
    predict: [
      { question: 'Is the pop needed for a thrust manipulation to help?', options: ['No: people do as well without it', 'Yes: no pop, no benefit', 'Yes: it shows a bone went back into place'], answer: 0, explain: 'The pop is a gas cavity forming as the joint surfaces separate (Kawchuk et al. 2015); outcomes are similar with or without it (Flynn et al. 2006), and nothing is put back in place.', setup: { tech: 'thrust', pop: true }, reveal: { tech: 'thrust', pop: false } },
      { question: 'Compared with mobilisation, a thrust manipulation is mainly:', options: ['Faster, with a similarly small movement', 'A much larger movement', 'Slower and stronger'], answer: 0, explain: 'Both stay within the joint\'s normal range; the thrust reaches its peak in about a tenth of a second, too fast for the patient to stop.', setup: { tech: 'mob' }, reveal: { tech: 'thrust' } },
    ] },
    [{ text: 'A thrust manipulation is a high-velocity, low-amplitude movement after a pre-load; mobilisation is slower and can be stopped by the patient. Published forces and times vary widely.', sourceIds: ['gorrell2023', 'hengeveld2014'] },
      { text: 'A lumbar thrust in side lying gaps the upper facet joints by about 0.75 mm against 0.5 mm with positioning alone; cavitation shows that a joint gapped, not how much.', sourceIds: ['cramer2012'] },
      { text: 'Cavitation is the formation of a gas cavity in the joint fluid; it is not needed for benefit.', sourceIds: ['kawchuk2015', 'flynn2006'] },
      { text: 'For chronic low back pain, spinal manipulation gives effects similar to other recommended therapies; its benefits are thought to come mainly from effects on the nervous system rather than from moving a bone back into place.', sourceIds: ['rubinstein2019', 'bialosky2009'] }]),
  patterns: ['\\b(thrust|spinal) manipulat\\w*\\b', '\\bhigh[- ]velocity\\b', '\\bhvla\\b', '\\bhvt\\b', '\\bcavitat\\w*\\b', '\\baudible (pop|release)\\b', '\\b(joint )?crack(ing)?\\b', '\\b(spinal|chiropractic) adjust\\w*\\b', '\\bmanipulation (versus|vs\\.?|or|and) mobili[sz]ation\\b', '\\bthrusts?\\b[^.]{0,40}\\bmobili[sz]\\w*', '\\bmobili[sz]\\w*\\b[^.]{0,40}\\bthrusts?\\b'],
};
thrustC.play!.presets = [
  { when: '\\bmobili[sz]\\w*\\b(?![^.]{0,20}\\bversus\\b)', values: { tech: 'mob' } },
  { when: '\\b(thrust|manipulat\\w*|hvla|adjust\\w*)\\b', values: { tech: 'thrust' } },
  { when: '\\b(neck|cervical)\\b', values: { region: 'neck' } },
  { when: '\\b(low(er)? back|lumbar)\\b', values: { region: 'lumbar' } },
  { when: '\\b(no|without (a|the)) (pop|cavitation|sound)\\b', values: { pop: false } },
];

const arteryC: Concept = {
  ...custom('cervical-artery', 'Cervical artery safety', SP,
    ['vertebral artery', 'vertebrobasilar insufficiency', 'vbi', 'cervical arterial dysfunction', 'cervical artery dysfunction', 'cervical artery safety', 'vertebral artery test', 'premanipulative testing', 'premanipulative screening', 'cervical artery dissection', '5 ds and 3 ns', 'dizziness with neck rotation'],
    'kine-spine-seg', { mode: 'artery' }, ARTERY_CAM,
    'The real neck, see-through, with the vertebral arteries (red) running up through the transverse foramina and over the atlas, and the internal carotid arteries (orange). Turn and extend the head: the length of each vertebral artery above C2 is measured on the moving paths.',
    { tier: 'real', tierNote: `${SEG_TIER} The artery paths are Z-Anatomy\'s, each point carried by the nearest bone, so the stretch is a measure on this model, not on a living artery.`, controls: [
      slider('rot', 'Turn the head (− right, + left)', 70, -80, 80, '°', undefined, 5),
      slider('ext', 'Extension (+) or flexion (−)', 0, -40, 60, '°', undefined, 5),
    ],
    predict: [
      { question: 'Turning the head to the left, which vertebral artery is stretched more between C2 and C1?', options: ['The right one (opposite the turn)', 'The left one (toward the turn)', 'Neither'], answer: 0, explain: 'The atlas swings forward on the right as it turns left, pulling the right artery between the axis and the atlas: on this model about +25% against +17% on the left at 70°. In cadavers too the artery opposite the turn stretched more (Symons et al. 2002).', setup: { rot: 0, ext: 0 }, reveal: { rot: 70, ext: 0 } },
      { question: 'Does holding the neck turned and extended (a positional test) reliably find people at risk before treatment?', options: ['No', 'Yes', 'Only in older people'], answer: 0, explain: 'The tests are not valid for screening (Hutting et al. 2013). A careful history, the risk factors and the warning signs guide the decision (IFOMPT 2023).', setup: { rot: 0, ext: 0 }, reveal: { rot: 70, ext: 30 } },
    ] },
    [{ text: 'The vertebral artery runs up through the transverse foramina of C6 to C1, loops behind the lateral mass of the atlas and enters the skull through the foramen magnum; rotation of the head stretches it most at C1-C2.', sourceIds: ['last', 'kerry2009'] },
      { text: 'In cadavers, vertebral artery strain in neck rotation and in manipulation was a small fraction of the strain at which the artery failed.', sourceIds: ['symons2002'] },
      { text: 'Premanipulative positional tests are not valid for screening; clinicians should take a careful history for risk factors and the warning signs of vascular pathology, and adapt the examination.', sourceIds: ['hutting2013', 'ifompt2023'] },
      { text: 'The artery paths are Z-Anatomy\'s, carried with the nearest bone; the stretch is measured on this model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bvertebrobasilar\\b', '\\bvbi\\b', '\\bcervical arter(y|ial) (dysfunction|dissection|safety)\\b', '\\bpre-?manipulative\\b', '\\b(5|five) ?ds\\b', '\\bvertebral artery (test|testing|stretch\\w*|safety|dissection)\\b'],
};

kinesiologyPack.concepts.push(upperNeck, facetC, paC, thrustC, arteryC);
kinesiologyPack.sources.push(
  { id: 'sturesson1989', citation: 'Sturesson, B., Selvik, G., & Udén, A. (1989). Movements of the sacroiliac joints: A roentgen stereophotogrammetric analysis. Spine, 14(2), 162-165.' },
  { id: 'vleeming1996', citation: 'Vleeming, A., Pool-Goudzwaard, A. L., Hammudoghlu, D., Stoeckart, R., Snijders, C. J., & Mens, J. M. (1996). The function of the long dorsal sacroiliac ligament: Its implication for understanding low back pain. Spine, 21(5), 556-562.' },
  { id: 'snijders1993', citation: 'Snijders, C. J., Vleeming, A., & Stoeckart, R. (1993). Transfer of lumbosacral load to iliac bones and legs. Part 1: Biomechanics of self-bracing of the sacroiliac joints and its significance for treatment and exercise. Clinical Biomechanics, 8(6), 285-294.' },
  { id: 'richardson2002', citation: 'Richardson, C. A., Snijders, C. J., Hides, J. A., Damen, L., Pas, M. S., & Storm, J. (2002). The relation between the transversus abdominis muscles, sacroiliac joint mechanics, and low back pain. Spine, 27(4), 399-405.' },
  { id: 'laslett2005', citation: 'Laslett, M., Aprill, C. N., McDonald, B., & Young, S. B. (2005). Diagnosis of sacroiliac joint pain: Validity of individual provocation tests and composites of tests. Manual Therapy, 10(3), 207-218.' },
);
const SI_TIER = 'Real bones from the atlas (Z-Anatomy sacrum, hip bones, L5 and the whole skeleton) with the Z-Anatomy sacroiliac, sacrotuberous, sacrospinous and iliolumbar ligaments; each ligament point moves with the nearer bone, blended by distance. The size of each movement is a teaching value (these joints move about 2-3° and under 2 mm); ligament lengths are measured at the true size.';
const SI_CAM = { position: [-0.45, 0.95, -0.04] as [number, number, number], target: [0, 0.93, -0.04] as [number, number, number] };
const SIC_CAM = { position: [-0.28, 1.03, 0.4] as [number, number, number], target: [0, 0.92, 0] as [number, number, number] };
const SIT_CAM = { position: [-1.2, 1.42, 0.35] as [number, number, number], target: [0, 1.04, -0.05] as [number, number, number] };
const SI_BIG = { ...toggle('big', 'Show the movement 5 times larger'), default: true };
const SI_LIGS = { ...toggle('ligs', 'Show the ligaments (red: stretched, blue: slack)'), default: true };

const siNut: Concept = {
  ...custom('si-nutation', 'Sacroiliac nutation and counternutation', SP,
    ['nutation', 'counternutation', 'counter-nutation', 'sacral nutation', 'sacroiliac movement', 'sacroiliac joint movement', 'si joint movement', 'sacroiliac joint', 'sacroiliac ligaments', 'long dorsal sacroiliac ligament', 'long dorsal ligament', 'interosseous sacroiliac ligament'],
    'kine-si', { mode: 'nutation' }, SI_CAM,
    'The real pelvis from the right side. Nutation: the sacral base tips forward and down, the apex back. Counternutation: the reverse. The Z-Anatomy ligaments turn red as they stretch; their length change is measured.',
    { tier: 'real', tierNote: SI_TIER, controls: [
      slider('nut', 'Counternutation (−) or nutation (+)', 100, -100, 100, '%', '100% = 2°, a teaching value.', 5), SI_BIG, SI_LIGS,
    ],
    predict: [
      { question: 'In nutation, the sacral base (promontory) moves:', options: ['Forward and down, while the apex moves back and up', 'Back and up', 'Straight down'], answer: 0, explain: 'The sacrum turns about a transverse axis near S2, like a nod: the base forward, the apex and coccyx back.', setup: { nut: 0 }, reveal: { nut: 100 } },
      { question: 'Which ligament tightens in counternutation?', options: ['The long dorsal (posterior) sacroiliac ligament', 'The sacrotuberous ligament', 'Neither'], answer: 0, explain: 'The long dorsal ligament runs from the posterior superior iliac spine down to the lower sacrum, so it tightens as the apex moves forward (Vleeming et al. 1996); the sacrotuberous and interosseous ligaments tighten in nutation.', setup: { nut: 0 }, reveal: { nut: -100 } },
    ] },
    [{ text: 'Nutation is a forward nod of the sacral base relative to the ilia (the apex moving back); counternutation is the reverse. The movements are small, about 2-3 degrees and under 2 mm.', sourceIds: ['sturesson1989', 'neumann'] },
      { text: 'Nutation tightens the sacrotuberous and sacrospinous ligaments and is the more stable position; the long dorsal sacroiliac ligament tightens in counternutation.', sourceIds: ['vleeming1996', 'neumann'] },
      { text: 'The bones and ligaments are Z-Anatomy\'s; the size of the movement is a teaching value, drawn larger to be seen.', sourceIds: ['z-anatomy', 'sturesson1989'], status: 'illustrative' }]),
  patterns: ['\\b(counter-?)?nutat\\w*\\b', '\\b(sacroiliac|sacro-iliac|si) (joint )?(movement|motion|mobility|ligaments?)\\b', '\\blong dorsal (sacroiliac )?ligament\\b'],
};
siNut.avoid = ['\\b(provocation|thigh thrust|sacral thrust|gaenslen\\w*|distraction|compression test|cluster)\\b', '\\b(form|force) closure\\b|\\bself-?bracing\\b|\\bstiff\\w*|\\bstabili\\w*'];
siNut.play!.presets = [
  { when: '\\bcounter-?nutat\\w*\\b', values: { nut: -100 } },
  { when: '\\b(?<!counter-?)nutat\\w*\\b', values: { nut: 100 } },
  { when: '\\b(true size|actual size|real size)\\b', values: { big: false } },
];

const siClosure: Concept = {
  ...custom('si-closure', 'Sacroiliac form and force closure', SP,
    ['form closure', 'force closure', 'self-bracing', 'self bracing', 'sacroiliac stability', 'si joint stability', 'sacroiliac joint stability', 'pelvic stability', 'sacroiliac compression', 'pelvic floor and the sacroiliac joint'],
    'kine-si', { mode: 'closure' }, SIC_CAM,
    'The real pelvis from the front and side. The body\'s weight shears the sacrum down between the hip bones and nods it forward. Form closure (the wedge and the ridges) and force closure (muscles and fascia pressing the joint together) hold it. Play to load and unload.',
    { tier: 'real', tierNote: `${SI_TIER} Gluteus maximus and transversus abdominis are drawn simply; the pelvic floor and piriformis are Z-Anatomy muscles. Friction and force values are teaching values.`, controls: [
      slider('muscles', 'Force closure: muscle and fascia compression', 50, 0, 100, '%', undefined, 5),
      { ...toggle('form', 'Form closure: wedge-shaped, ridged joint surfaces'), default: true },
      SI_BIG, SI_LIGS,
    ],
    predict: [
      { question: 'The body\'s weight shears the sacrum down between the ilia. What raises the friction that holds it?', options: ['Compression from muscles and fascia (force closure)', 'Relaxing the abdominal muscles', 'Nothing can change it'], answer: 0, explain: 'Friction = friction coefficient × compression: muscles such as gluteus maximus, transversus abdominis and the pelvic floor press the joint together (Snijders et al. 1993).', setup: { muscles: 0 }, reveal: { muscles: 100 } },
      { question: 'With smooth joint surfaces and relaxed muscles, can friction and the ligaments hold the shear?', options: ['No: the sacrum nods further and the ligaments must take more', 'Yes, easily', 'The bones hold it on their own'], answer: 0, explain: 'Without form or force closure the friction is small, so the sacrum nods and slides more until the ligaments are tight; this is why both kinds of closure matter.', setup: { form: true, muscles: 50 }, reveal: { form: false, muscles: 0 } },
    ] },
    [{ text: 'The sacroiliac joint is stabilised by form closure (its wedge shape, ridges and grooves) and force closure (compression from muscles, fascia and ligaments), which together raise friction against the vertical shear from the body\'s weight: self-bracing.', sourceIds: ['snijders1993', 'vleeming1996'] },
      { text: 'Contraction of transversus abdominis stiffens the sacroiliac joint more than a general abdominal brace.', sourceIds: ['richardson2002'] },
      { text: 'Friction coefficients and forces are teaching values.', sourceIds: ['snijders1993'], status: 'illustrative' }]),
  patterns: ['\\b(form|force) closure\\b', '\\bself-?bracing\\b', '\\b(sacroiliac|sacro-iliac|si)( joint)? (stability|stabili[sz]ation|compression|stiffness)\\b', '\\b(transversus|pelvic floor|gluteus maximus|multifidus)\\b[^.]{0,50}\\b(sacroiliac|sacro-iliac|si) joint\\b'],
};
siClosure.play!.presets = [
  { when: '\\bforce closure\\b|\\b(transversus|pelvic floor|gluteus maximus|core) (contract\\w*|activat\\w*)\\b', values: { muscles: 100 } },
  { when: '\\b(no|without|loss of|poor) (form closure|ridges)\\b|\\bsmooth (joint )?surfaces?\\b', values: { form: false } },
  { when: '\\b(relaxed|weak|inactive) (muscles|core|abdominals)\\b', values: { muscles: 0 } },
];

const siTests: Concept = {
  ...custom('si-provocation', 'Sacroiliac provocation tests', SP,
    ['sacroiliac provocation tests', 'si provocation tests', 'sacroiliac provocation', 'sacroiliac tests', 'sacroiliac joint tests', 'si joint tests', 'thigh thrust', 'thigh thrust test', 'posterior shear test', 'sacral thrust', 'sacral thrust test', 'gaenslen', "gaenslen's test", 'gaenslens test', 'laslett cluster', 'sacroiliac cluster', 'sacroiliac distraction test', 'sacroiliac compression test'],
    'kine-si', { mode: 'tests' }, SIT_CAM,
    'The whole skeleton in each test position with the examiner\'s push. The hip bones and sacrum move (drawn larger) and the ligaments each test stretches turn red, measured on the model. The numbers give the test\'s accuracy and the cluster rule.',
    { tier: 'real', tierNote: `${SI_TIER} The examiner's hands are shown as arrows.`, controls: [
      ch('test', 'Test', 'thigh', [['distraction', 'Distraction'], ['compression', 'Compression'], ['thigh', 'Thigh thrust'], ['sacral', 'Sacral thrust'], ['gaenslen', 'Gaenslen\'s']]),
      slider('push', 'Examiner\'s push', 100, 0, 100, '%', undefined, 5),
      SI_BIG, { ...SI_LIGS, needs: 'The ligaments are small at this distance: look closely at the pelvis.' },
    ],
    predict: [
      { question: 'Which single test is the most sensitive for sacroiliac joint pain?', options: ['Thigh thrust', 'Gaenslen\'s', 'Distraction'], answer: 0, explain: 'Thigh thrust 88% against distraction 60% and Gaenslen\'s about 50%; distraction is the most specific, 81% (Laslett et al. 2005). They work best as a cluster.', setup: { test: 'distraction' }, reveal: { test: 'thigh' } },
      { question: 'Distraction pushes both ASIS down and out. Which ligaments does it stretch most?', options: ['The anterior sacroiliac ligaments, at the front of the joints', 'The long dorsal ligaments, at the back', 'The sacrotuberous ligaments'], answer: 0, explain: 'The ilia flare outwards, gapping the front of both joints: on this model the anterior sacroiliac ligaments lengthen most, about 1%, while the back of the joints is squeezed.', setup: { test: 'distraction', push: 0 }, reveal: { test: 'distraction', push: 100 } },
    ] },
    [{ text: 'Five provocation tests (distraction, compression, thigh thrust, sacral thrust and Gaenslen\'s) stress the sacroiliac joint in different directions; a test is positive when it reproduces the patient\'s familiar pain.', sourceIds: ['laslett2005', 'magee2014'] },
      { text: 'Against a diagnostic injection: thigh thrust sensitivity 88%, specificity 69%; distraction 60% and 81%; compression 69% and 69%; sacral thrust 63% and 75%; Gaenslen\'s about 50% and 71-77%. Two positives of the first four give sensitivity 88% and specificity 78%.', sourceIds: ['laslett2005'] },
      { text: 'The bone movements are teaching values; the ligament stretch is measured on the Z-Anatomy model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(sacroiliac|sacro-iliac|si|sij) (joint )?(provocation|tests?|cluster)\\b', '\\bthigh thrust\\b', '\\bsacral thrust\\b', '\\bgaenslen\\w*', '\\bposterior shear test\\b', '\\blaslett\\b', '\\b(sacroiliac|sacro-iliac|si|sij)\\b[^.]{0,30}\\b(distraction|compression|gapping) tests?\\b'],
};
siTests.play!.presets = [
  { when: '\\bdistraction\\b|\\bgapping\\b', values: { test: 'distraction' } },
  { when: '\\bcompression\\b', values: { test: 'compression' } },
  { when: '\\bthigh thrust\\b|\\bposterior shear\\b', values: { test: 'thigh' } },
  { when: '\\bsacral thrust\\b', values: { test: 'sacral' } },
  { when: '\\bgaenslen\\w*', values: { test: 'gaenslen' } },
];

kinesiologyPack.concepts.push(siNut, siClosure, siTests);
// ---------- stage 65: nerves and neurodynamics (shelf "Kinesiology · Nerves and neurodynamics") ----------
// The Z-Anatomy nerve paths of the atlas, carried by the bones of the posed skeleton (core/kineNerve.ts): the nerve bed
// and the spinal canal lengths are measured on the model. Test accuracy figures are from the studies cited.
kinesiologyPack.sources.push(
  { id: 'wainner2003', citation: 'Wainner, R. S., Fritz, J. M., Irrgang, J. J., Boninger, M. L., Delitto, A., & Allison, S. (2003). Reliability and diagnostic accuracy of the clinical examination and patient self-report measures for cervical radiculopathy. Spine, 28(1), 52-62.' },
  { id: 'byl2002', citation: 'Byl, C., Puttlitz, C., Byl, N., Lotz, J., & Topp, K. (2002). Strain in the median and ulnar nerves during upper-extremity positioning. Journal of Hand Surgery (American Volume), 27(6), 1032-1040.' },
  { id: 'deville2000', citation: 'Devillé, W. L., van der Windt, D. A., Dzaferagić, A., Bezemer, P. D., & Bouter, L. M. (2000). The test of Lasègue: Systematic review of the accuracy in diagnosing herniated discs. Spine, 25(9), 1140-1147.' },
  { id: 'majlesi2008', citation: 'Majlesi, J., Togay, H., Ünalan, H., & Toprak, S. (2008). The sensitivity and specificity of the Slump and the Straight Leg Raising tests in patients with lumbar disc herniation. Journal of Clinical Rheumatology, 14(2), 87-91.' },
  { id: 'gelberman1981', citation: 'Gelberman, R. H., Hergenroeder, P. T., Hargens, A. R., Lundborg, G. N., & Akeson, W. H. (1981). The carpal tunnel syndrome: A study of carpal canal pressures. Journal of Bone and Joint Surgery (American Volume), 63(3), 380-383.' },
  { id: 'macdermid2004', citation: 'MacDermid, J. C., & Wessel, J. (2004). Clinical diagnosis of carpal tunnel syndrome: A systematic review. Journal of Hand Therapy, 17(2), 309-319.' },
  { id: 'wright2001', citation: 'Wright, T. W., Glowczewskie, F., Cowin, D., & Wheeler, D. L. (2001). Ulnar nerve excursion and strain at the elbow and wrist associated with upper extremity motion. Journal of Hand Surgery (American Volume), 26(4), 655-662.' },
  { id: 'fishman2002', citation: 'Fishman, L. M., Dombi, G. W., Michaelsen, C., Ringel, S., Rozbruch, J., Rosner, B., & Weber, C. (2002). Piriformis syndrome: Diagnosis, treatment, and outcome: A 10-year study. Archives of Physical Medicine and Rehabilitation, 83(3), 295-301.' },
  { id: 'lee2008', citation: 'Lee, M. W. L., McPhee, R. W., & Stringer, M. D. (2008). An evidence-based approach to human dermatomes. Clinical Anatomy, 21(5), 363-373.' },
  { id: 'kirshblum2011', citation: 'Kirshblum, S. C., Burns, S. P., Biering-Sorensen, F., Donovan, W., Graves, D. E., Jha, A., et al. (2011). International standards for neurological classification of spinal cord injury (revised 2011). Journal of Spinal Cord Medicine, 34(6), 535-546.' },
  { id: 'butler2000', citation: 'Butler, D. S. (2000). The sensitive nervous system. Noigroup Publications.' },
  { id: 'breig1978', citation: 'Breig, A. (1978). Adverse mechanical tension in the central nervous system. Almqvist & Wiksell.' },
);
const NERVE_TIER = 'Real bones from the atlas (Z-Anatomy) with the Z-Anatomy nerve paths of the right limbs carried by the bones (each point moves with its nearest bone, blended near a joint), so nerve bed lengths are measured on the posed model, not on a living nerve.';
const NV = 'Kinesiology · Nerves and neurodynamics';
const NPATH_CAM = { position: [-0.78, 1.15, 1.1] as [number, number, number], target: [0, 1.0, 0] as [number, number, number] };
const ULTT_CAM = { position: [-0.55, 1.85, 0.3] as [number, number, number], target: [-0.1, 1.0, 0.12] as [number, number, number] };
const SLR_CAM = { position: [-1.75, 1.5, -0.05] as [number, number, number], target: [0, 1.12, 0.05] as [number, number, number] };
const SPUR_CAM = { position: [-0.3, 1.12, 0.29] as [number, number, number], target: [0, 1.06, -0.01] as [number, number, number] };
const DERM_CAM = { position: [-0.95, 1.15, 1.5] as [number, number, number], target: [0, 1.0, 0] as [number, number, number] };
const CARPAL_CAM = { position: [-0.22, 1.08, 0.18] as [number, number, number], target: [0, 1.0, 0] as [number, number, number] };
const ENTRAP_CAM = { position: [-0.42, 1.1, 0.55] as [number, number, number], target: [0, 1.0, 0] as [number, number, number] };
const NERVE_OPTS: [string, string][] = [['median', 'Median'], ['ulnar', 'Ulnar'], ['radial', 'Radial'], ['musculocutaneous', 'Musculocutaneous'], ['axillary', 'Axillary'], ['plexus', 'Brachial plexus'], ['sciatic', 'Sciatic'], ['tibial', 'Tibial'], ['fibular', 'Common fibular (peroneal)'], ['femoral', 'Femoral']];

const nervePaths: Concept = {
  ...custom('nerve-paths', 'Nerves of the limbs and the brachial plexus', NV,
    ['brachial plexus', 'nerves of the upper limb', 'nerves of the lower limb', 'peripheral nerves', 'peripheral nerve injury', 'nerve supply of the arm', 'nerve supply of the leg', 'common peroneal nerve', 'common fibular nerve', 'wrist drop', 'erb\'s palsy', 'klumpke\'s palsy', 'saturday night palsy'],
    'kine-nerve', { mode: 'paths' }, NPATH_CAM,
    'The real nerves of the right arm or leg (Z-Anatomy) on the skeleton. Choose a nerve: it is bright, the others dim; the dot marks where it is commonly trapped or injured. The numbers give its roots, muscles and skin.',
    { tier: 'real', tierNote: NERVE_TIER, controls: [ch('nerve', 'Nerve', 'median', NERVE_OPTS, 'The chosen nerve is drawn bright and thick, the others thin and dim; the dot moves to its trap site.')],
    predict: [
      { question: 'A fracture of the middle of the humerus with wrist drop: which nerve?', options: ['Radial', 'Median', 'Ulnar'], answer: 0, explain: 'The radial nerve winds around the back of the humerus in the spiral groove; it supplies the wrist and finger extensors.', setup: { nerve: 'median' }, reveal: { nerve: 'radial' } },
      { question: 'Foot drop after a blow to the outside of the knee: which nerve?', options: ['Common fibular (peroneal)', 'Tibial', 'Femoral'], answer: 0, explain: 'The common fibular nerve winds around the neck of the fibula just under the skin, where it is easily hit or pressed; it supplies the ankle dorsiflexors.', setup: { nerve: 'tibial' }, reveal: { nerve: 'fibular' } },
    ] },
    [{ text: 'The brachial plexus (C5 to T1) forms roots, trunks, divisions and cords, then the musculocutaneous, axillary, radial, median and ulnar nerves; the sciatic nerve (L4 to S3) divides into the tibial and common fibular nerves.', sourceIds: ['last', 'magee2014'] },
      { text: 'Common sites of injury: the radial nerve in the spiral groove, the ulnar nerve at the elbow, the median nerve at the carpal tunnel, the axillary nerve at the surgical neck, the common fibular nerve at the fibular neck.', sourceIds: ['last', 'magee2014'] },
      { text: 'The nerve paths are Z-Anatomy\'s, for the right limbs.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bbrachial plexus\\b', '\\b(wrist drop|erb\\W?s palsy|klumpke\\W?s( palsy)?|saturday night palsy)\\b', '\\b(roots?|supply|supplies|innervat\\w*)\\b[^.]{0,30}\\b(median|ulnar|radial|sciatic|tibial|fibular|peroneal|femoral|axillary|musculocutaneous) nerves?\\b', '\\b(median|ulnar|radial|sciatic|tibial|fibular|peroneal|femoral|axillary|musculocutaneous) nerves?\\b[^.]{0,30}\\b(supplies|innervates|injur\\w*|palsy|lesion|damage\\w*|course|runs)\\b'],
};
nervePaths.avoid = ['\\b(tension|neurodynamic|ultt|slump|straight leg|spurling|carpal tunnel|cubital|thoracic outlet|piriformis|phalen|tinel)\\b'];
nervePaths.play!.presets = [
  { when: '\\bmedian\\b', values: { nerve: 'median' } }, { when: '\\bulnar\\b', values: { nerve: 'ulnar' } }, { when: '\\bradial\\b|\\bwrist drop\\b|saturday night', values: { nerve: 'radial' } },
  { when: '\\bmusculocutaneous\\b', values: { nerve: 'musculocutaneous' } }, { when: '\\baxillary\\b', values: { nerve: 'axillary' } }, { when: '\\bbrachial plexus\\b|\\berb\\W?s\\b|klumpke', values: { nerve: 'plexus' } },
  { when: '\\bsciatic\\b', values: { nerve: 'sciatic' } }, { when: '\\btibial nerve\\b', values: { nerve: 'tibial' } }, { when: '\\b(common )?(fibular|peroneal)\\b', values: { nerve: 'fibular' } }, { when: '\\bfemoral nerve\\b', values: { nerve: 'femoral' } },
];

const ulttC: Concept = {
  ...custom('ultt', 'Upper limb neurodynamic tests (ULTT 1 to 3)', NV,
    ['upper limb tension test', 'upper limb neurodynamic test', 'upper limb neural tension test', 'ultt', 'ulnt', 'ultt1', 'ultt 1', 'median nerve tension test', 'radial nerve tension test', 'ulnar nerve tension test', 'neurodynamic test', 'neural tension test', 'neurodynamics', 'neural mobility', 'structural differentiation', 'nerve gliding'],
    'kine-nerve', { mode: 'ultt' }, ULTT_CAM,
    'Lying on the back. The arm is taken step by step into each test; the yellow nerve turns red at the full test. The nerve bed and the plexus lengthen (measured). Side-bend the neck away to see the structural differentiation.',
    { tier: 'real', tierNote: `${NERVE_TIER} Shoulder girdle depression, forearm turning and finger movement are not posed on this skeleton (said under each test).`, controls: [
      ch('test', 'Test', 'ultt1', [['ultt1', 'ULTT 1 (median)'], ['ultt2a', 'ULTT 2a (median)'], ['ultt2b', 'ULTT 2b (radial)'], ['ultt3', 'ULTT 3 (ulnar)']]),
      slider('step', 'How far through the test', 100, 0, 100, '%', 'The steps are added one at a time, in order.', 5),
      toggle('neck', 'Neck side-bent away from the arm', 'The neck bends 45° away; the plexus number shows the extra stretch.'),
    ],
    predict: [
      { question: 'At the end of ULTT 1, side bending the neck away from the arm changes the arm pain. This points to:', options: ['The nerve', 'The shoulder joint', 'The wrist muscles'], answer: 0, explain: 'The neck movement does not move the arm\'s joints or muscles, but it pulls on the nerve roots and plexus (measured here): structural differentiation.', setup: { test: 'ultt1', step: 100, neck: false }, reveal: { test: 'ultt1', step: 100, neck: true } },
      { question: 'The first step of ULTT 1 (arm raised to 110°, elbow bent) mostly stretches:', options: ['The brachial plexus, from the neck to the armpit', 'The median nerve in the forearm', 'Nothing yet'], answer: 0, explain: 'On this model the plexus lengthens about 14% while the median nerve in the arm is slack (the elbow is bent); wrist extension and then elbow extension load the median nerve.', setup: { test: 'ultt1', step: 0, neck: false }, reveal: { test: 'ultt1', step: 25, neck: false } },
    ] },
    [{ text: 'Upper limb neurodynamic tests load the median (ULTT 1 and 2a), radial (2b) and ulnar (3) nerves by joint positions in sequence; a test is relevant when it reproduces the symptoms, differs from the other side, and changes with a movement far from the painful area (structural differentiation).', sourceIds: ['butler2000', 'magee2014'] },
      { text: 'For cervical radiculopathy, ULTT A (ULTT 1) has a sensitivity of 97% and a specificity of 22%.', sourceIds: ['wainner2003'] },
      { text: 'In cadavers, the median nerve at the carpal tunnel stretched about 7.6% in the median nerve test, most with elbow extension.', sourceIds: ['byl2002'] },
      { text: 'Nerve bed lengths are measured on the Z-Anatomy paths carried by the bones.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bult[tn]\\s?(1|2a|2b|3|a|b)?\\b', '\\bupper limb (neural |neuro)?(tension|neurodynamic)\\w*', '\\b(median|radial|ulnar) nerve (tension|neurodynamic) test\\b', '\\bstructural differentiation\\b', '\\bneurodynamic\\w*\\b', '\\bneural (tension|mobility|glid\\w*)\\b', '\\bnerve (glid\\w*|sliders?|tensioners?)\\b'],
};
ulttC.play!.presets = [
  { when: '\\bult[tn]\\s?(1|a)\\b', values: { test: 'ultt1' } }, { when: '\\bult[tn]\\s?2a\\b', values: { test: 'ultt2a' } },
  { when: '\\bult[tn]\\s?(2b|b)\\b|\\bradial nerve\\b', values: { test: 'ultt2b' } }, { when: '\\bult[tn]\\s?3\\b|\\bulnar nerve\\b', values: { test: 'ultt3' } },
  { when: '\\b(neck|cervical) (side[- ]?bend\\w*|lateral flexion)\\b|\\bstructural differentiation\\b', values: { neck: true } },
];

const slrC: Concept = {
  ...custom('slr-slump', 'Straight leg raise and slump test', NV,
    ['straight leg raise test', 'slr test', 'lasegue', 'lasègue', 'lasegue test', 'slump test', 'crossed straight leg raise', 'well leg raise', 'sciatic nerve tension', 'neural tension in the leg', 'bragard test', 'neck flexion in the slr'],
    'kine-nerve', { mode: 'slr' }, SLR_CAM,
    'The straight leg raise lying, or the slump sitting. The sciatic and tibial nerves (yellow) and the spinal canal (blue) lengthen as the hip flexes or the knee straightens, and more with ankle dorsiflexion and neck flexion: measured on the model.',
    { tier: 'real', tierNote: NERVE_TIER, controls: [
      ch('test', 'Test', 'slr', [['slr', 'Straight leg raise (lying)'], ['slump', 'Slump (sitting)']]),
      slider('lift', 'Hip flexion (SLR) or knee straightening (slump)', 70, 0, 90, '°', undefined, 5),
      toggle('dorsi', 'Ankle pulled up (dorsiflexion)', 'The foot tips up 30°; the nerve number shows the extra stretch.'),
      toggle('neck', 'Neck bent forward (flexion)'),
    ],
    predict: [
      { question: 'During the SLR, bending the neck forward makes the leg pain worse. This suggests:', options: ['The nerve and its coverings are the source', 'Tight hamstrings', 'Hip arthritis'], answer: 0, explain: 'Neck flexion lengthens the spinal canal (measured) and pulls on the cord, dura and roots, but does not touch the hamstrings or the hip: structural differentiation.', setup: { test: 'slr', lift: 60, neck: false }, reveal: { test: 'slr', lift: 60, neck: true } },
      { question: 'Which lengthens the spinal canal: the SLR alone, or the slump with the neck bent?', options: ['The slump with the neck bent', 'The SLR alone', 'Neither'], answer: 0, explain: 'The SLR moves the hip, not the spine (until the pelvis tips), so the canal hardly changes; slumping and bending the neck lengthen it (about 17 mm on this model), which is why the slump loads the whole neural system.', setup: { test: 'slr', lift: 70, neck: false }, reveal: { test: 'slump', lift: 60, neck: true } },
    ] },
    [{ text: 'The straight leg raise and the slump test load the lumbosacral roots, the sciatic nerve and its branches; ankle dorsiflexion and neck flexion add load at the two ends and help tell nerve from muscle.', sourceIds: ['butler2000', 'breig1978'] },
      { text: 'For a disc herniation the SLR is sensitive (91%) but not specific (26%); the crossed SLR is specific (88%) but not sensitive (29%).', sourceIds: ['deville2000'] },
      { text: 'The slump test: sensitivity 84%, specificity 83% for a lumbar disc herniation in one study.', sourceIds: ['majlesi2008'] },
      { text: 'Nerve bed and canal lengths are measured on the Z-Anatomy paths and the vertebral canals of the posed skeleton.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bstraight[- ]leg[- ]rais\\w* test\\b', '\\b(slr|straight[- ]leg[- ]rais\\w*)\\b[^.]{0,60}\\b(nerve|neural|sciatic\\w*|radicul\\w*|disc|herniat\\w*|leg pain|dorsiflex\\w*|neck flexion|positive|las[eè]gue|degrees|°)', '\\b(crossed|well)[- ]leg[- ]rais\\w*\\b', '\\bslr\\b', '\\blas[eè]gue\\w*', '\\bslump test\\w*\\b', '\\bslump\\b[^.]{0,30}\\b(neural|nerve|test|knee extension|neck flexion)\\b', '\\bbragard\\w*'],
};
slrC.avoid = ['\\bactive straight[- ]leg[- ]rais\\w*'];
slrC.play!.presets = [
  { when: '\\bslump\\w*', values: { test: 'slump' } },
  { when: '\\bstraight[- ]leg\\b|\\bslr\\b|\\blas[eè]gue', values: { test: 'slr' } },
  { when: '\\bdorsiflex\\w*|\\bbragard\\w*|\\bankle (pulled|drawn) up\\b', values: { dorsi: true } },
  { when: '\\bneck flexion\\b|\\b(head|neck) (bent|flexed) forward\\b|\\bchin to (the )?chest\\b', values: { neck: true } },
];

const spurlingC: Concept = {
  ...custom('spurling', 'Spurling\'s test and the intervertebral foramen', NV,
    ['spurling', 'spurling test', 'spurlings test', "spurling's test", 'foraminal compression test', 'cervical radiculopathy', 'neck distraction test', 'cervical foramen', 'intervertebral foramen', 'neural foramen', 'foraminal narrowing', 'foraminal stenosis'],
    'kine-nerve', { mode: 'spurling' }, SPUR_CAM,
    'The real neck from the front and side. Spurling\'s test: the head extended, side-bent and turned toward the painful side, then pressed down. The C5-C6 foramen on that side gets shallower (measured), pressing the C6 root.',
    { tier: 'real', tierNote: `${NERVE_TIER} The foramen depth is measured from the C5 body edge to the C5-C6 facet joint (facets.json, Stage 64).`, controls: [
      slider('amt', 'Head into the test position', 100, 0, 100, '%', 'Extension 30°, side bending 25° and rotation 20° to the right at 100%.', 5),
      { ...toggle('press', 'Pressure down on the head'), default: true, needs: 'Shown once the head is moved at least a third of the way.' },
    ],
    predict: [
      { question: 'With the head moved into Spurling\'s position toward the right, the right C5-C6 foramen:', options: ['Gets shallower', 'Gets deeper', 'Does not change'], answer: 0, explain: 'Extension, side bending and rotation to the right close the right foramen (about 7% shallower on this model) and open the left (about 11% deeper).', setup: { amt: 0 }, reveal: { amt: 100 } },
      { question: 'A positive Spurling\'s test reproduces:', options: ['The familiar arm pain on the side the head turns toward', 'Neck pain only', 'Dizziness'], answer: 0, explain: 'The test narrows the foramen and presses an irritated root; neck pain alone is not a positive test. Sensitivity 50%, specificity 86% (Wainner et al. 2003).', setup: { amt: 0 }, reveal: { amt: 100 } },
    ] },
    [{ text: 'Extension, side bending and rotation toward one side narrow the intervertebral foramina on that side; Spurling\'s test adds downward pressure to reproduce radicular arm pain.', sourceIds: ['magee2014', 'whitepanjabi1990'] },
      { text: 'For cervical radiculopathy, Spurling\'s test has a sensitivity of 50% and a specificity of 86%; the neck distraction test 44% and 90%.', sourceIds: ['wainner2003'] },
      { text: 'The foramen depth is measured on the atlas vertebrae (facet centres from Stage 64).', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bspurling\\w*', '\\bforaminal (compression|narrowing|stenosis|encroachment)\\b', '\\b(cervical|intervertebral|neural) foram(en|ina)\\b', '\\bcervical radiculopath\\w*', '\\bneck distraction test\\b'],
};

const ROOT_OPTS: [string, string][] = ['C5', 'C6', 'C7', 'C8', 'T1', 'L2', 'L3', 'L4', 'L5', 'S1'].map((k) => [k, k]);
const dermC: Concept = {
  ...custom('dermatomes', 'Dermatomes, key muscles and reflexes', NV,
    ['dermatome', 'dermatomes', 'dermatomal', 'myotome', 'myotomes', 'key muscles', 'key sensory points', 'neurological examination', 'nerve root level', 'root level', 'isncsci', 'asia examination', 'upper limb neurological examination', 'lower limb neurological examination'],
    'kine-nerve', { mode: 'derm' }, DERM_CAM,
    'The Z-Anatomy dermatomes on the skeleton. Choose a root: its skin area is purple, its key muscle red (Z-Anatomy muscles), the arrow taps its reflex, and the dot shows where the root leaves the spine.',
    { tier: 'real', tierNote: `${NERVE_TIER} The dermatomes are Z-Anatomy's skin areas; dermatome maps differ between sources and overlap.`, controls: [
      ch('root', 'Nerve root', 'C6', ROOT_OPTS),
      toggle('all', 'Show the other dermatomes faintly'),
    ],
    predict: [
      { question: 'Numbness of the thumb and weak wrist extension point to which root?', options: ['C6', 'C8', 'L5'], answer: 0, explain: 'C6: the thumb is its key skin area and the wrist extensors its key muscle; the brachioradialis reflex may be reduced.', setup: { root: 'C8' }, reveal: { root: 'C6' } },
      { question: 'Weak big toe extension and numbness on the top of the foot point to:', options: ['L5', 'S1', 'L3'], answer: 0, explain: 'L5: extensor hallucis longus and the top of the foot. An L4-L5 disc usually presses the L5 root.', setup: { root: 'S1' }, reveal: { root: 'L5' } },
    ] },
    [{ text: 'Each spinal root supplies a strip of skin (dermatome) and a group of muscles (myotome); the international standards test one key point and one key muscle for each root.', sourceIds: ['kirshblum2011', 'magee2014'] },
      { text: 'Dermatome maps differ between sources and overlap, so loss of one root often leaves only a small area numb.', sourceIds: ['lee2008'] },
      { text: 'In the neck each root leaves above the vertebra of the same number (C8 below C7); in the lumbar spine below it.', sourceIds: ['last'] },
      { text: 'The skin areas and muscles are Z-Anatomy\'s.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bdermatom\\w*', '\\bmyotom\\w*', '\\bkey (muscles?|sensory points?)\\b', '\\b(nerve )?root (level|lesion|compression)\\b', '\\bisncsci\\b', '\\b(C[5-8]|T1|L[2-5]|S1) (root|radiculopath\\w*|dermatome|myotome)\\b'],
};
dermC.avoid = ['\\b(knee jerk|reflex arc|jendrassik|stretch reflex)\\b'];
dermC.play!.presets = ['C5', 'C6', 'C7', 'C8', 'T1', 'L2', 'L3', 'L4', 'L5', 'S1'].map((k) => ({ when: `\\b${k}\\b`, values: { root: k } }));

const carpalC: Concept = {
  ...custom('carpal-tunnel', 'Carpal tunnel: Phalen\'s and Tinel\'s', NV,
    ['carpal tunnel', 'carpal tunnel syndrome', 'phalen', 'phalens test', "phalen's test", 'reverse phalen', 'tinel', 'tinels sign', "tinel's sign", 'carpal compression test', 'median nerve compression at the wrist', 'flexor retinaculum', 'carpal canal pressure'],
    'kine-nerve', { mode: 'carpal' }, CARPAL_CAM,
    'The real wrist with the median nerve passing under the flexor retinaculum (blue, Z-Anatomy). Choose a test: the wrist bends or extends and the canal pressure rises; the nerve turns red above about 30 mmHg.',
    { tier: 'real', tierNote: `${NERVE_TIER} Canal pressures are the published values (Gelberman et al. 1981), joined by a smooth teaching curve between neutral and 90°.`, controls: [
      ch('test', 'Test', 'phalen', [['phalen', 'Phalen\'s (wrist bent)'], ['reverse', 'Reverse Phalen\'s (wrist extended)'], ['tinel', 'Tinel\'s (tapping)'], ['compression', 'Carpal compression']]),
      { ...toggle('cts', 'Carpal tunnel syndrome', 'Draws the median nerve swollen and raises the canal pressures.'), default: true },
    ],
    predict: [
      { question: 'With carpal tunnel syndrome, which wrist position raises the canal pressure most?', options: ['Full extension', 'Neutral', 'All the same'], answer: 0, explain: 'About 110 mmHg in full extension and 94 in full flexion, against 32 in neutral (Gelberman et al. 1981): hence night splints in neutral.', setup: { test: 'phalen' }, reveal: { test: 'reverse' } },
      { question: 'A positive Phalen\'s test gives tingling in:', options: ['The thumb, index, middle and half the ring finger', 'The little finger', 'The back of the hand'], answer: 0, explain: 'The median nerve\'s skin area on the palm side; the little finger is the ulnar nerve\'s.', setup: { test: 'phalen', cts: false }, reveal: { test: 'phalen', cts: true } },
    ] },
    [{ text: 'Carpal canal pressure is about 2.5 mmHg in healthy wrists in neutral and about 30 mmHg at 90° of flexion or extension; in carpal tunnel syndrome about 32, 94 and 110 mmHg.', sourceIds: ['gelberman1981'] },
      { text: 'Phalen\'s test: sensitivity 68%, specificity 73%; Tinel\'s sign: 50% and 77%.', sourceIds: ['macdermid2004'] },
      { text: 'The median nerve and flexor retinaculum are Z-Anatomy\'s; the pressure curve between the published points is a teaching curve.', sourceIds: ['z-anatomy', 'gelberman1981'], status: 'illustrative' }]),
  patterns: ['\\bcarpal (tunnel|canal|compression)\\b', '\\bphalen\\w*', '\\btinel\\w*', '\\bflexor retinaculum\\b'],
};
carpalC.avoid = ['\\b(cubital|elbow|tarsal)\\b'];
carpalC.play!.presets = [
  { when: '\\bphalen\\w*', values: { test: 'phalen' } }, { when: '\\breverse phalen\\w*|\\bprayer\\b', values: { test: 'reverse' } },
  { when: '\\btinel\\w*', values: { test: 'tinel' } }, { when: '\\bcarpal compression\\b|\\bdurkan\\w*', values: { test: 'compression' } },
  { when: '\\b(healthy|normal) wrists?\\b', values: { cts: false } },
];

const entrapC: Concept = {
  ...custom('nerve-entrapment', 'Cubital tunnel, thoracic outlet and piriformis', NV,
    ['cubital tunnel', 'cubital tunnel syndrome', 'elbow flexion test', 'ulnar nerve entrapment', 'ulnar neuropathy at the elbow', 'thoracic outlet', 'thoracic outlet syndrome', 'roos test', 'elevated arm stress test', 'scalene triangle', 'costoclavicular space', 'piriformis syndrome', 'fair test', 'deep gluteal syndrome', 'nerve entrapment', 'entrapment neuropathy'],
    'kine-nerve', { mode: 'entrap' }, ENTRAP_CAM,
    'Three places a nerve is caught. Cubital tunnel: the ulnar nerve stretched behind the elbow as it bends. Thoracic outlet: the plexus between the scalenes, the clavicle and first rib, and under pectoralis minor. Piriformis: the muscle stretched over the sciatic nerve in the FAIR position. Measured on the model.',
    { tier: 'real', tierNote: `${NERVE_TIER} Scalenes, pectoralis minor and piriformis are Z-Anatomy muscles moving with the bones; the clavicle and scapula do not move on this skeleton (said).`, controls: [
      ch('site', 'Site', 'cubital', [['cubital', 'Cubital tunnel (elbow)'], ['outlet', 'Thoracic outlet'], ['piriformis', 'Piriformis (buttock)']]),
      slider('amt', 'Into the test position', 100, 0, 100, '%', undefined, 5),
    ],
    predict: [
      { question: 'Bending the elbow fully, the ulnar nerve behind the elbow:', options: ['Is stretched', 'Slackens', 'Does not change'], answer: 0, explain: 'It runs behind the axis of the elbow, so flexion lengthens its bed (measured here; 15% or more in cadavers, Wright et al. 2001): avoid long periods with the elbow bent.', setup: { site: 'cubital', amt: 0 }, reveal: { site: 'cubital', amt: 100 } },
      { question: 'In the FAIR position, piriformis:', options: ['Lengthens, over the sciatic nerve', 'Shortens', 'Does not change'], answer: 0, explain: 'Flexion, adduction and internal rotation stretch piriformis (about 20% on this model) over the sciatic nerve that runs beneath it.', setup: { site: 'piriformis', amt: 0 }, reveal: { site: 'piriformis', amt: 100 } },
    ] },
    [{ text: 'The ulnar nerve is stretched and compressed behind the medial epicondyle as the elbow bends; strain of 15% or more was found in cadavers.', sourceIds: ['wright2001'] },
      { text: 'The brachial plexus and subclavian vessels pass the scalene triangle, the costoclavicular space and the space under pectoralis minor, where they can be compressed in thoracic outlet syndrome.', sourceIds: ['last', 'magee2014'] },
      { text: 'The FAIR position (flexion, adduction, internal rotation) stretches piriformis over the sciatic nerve; against nerve conduction findings it had a sensitivity of 88% and specificity of 83%.', sourceIds: ['fishman2002'] },
      { text: 'The muscles and nerves are Z-Anatomy\'s, carried by the bones.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bcubital tunnel\\b', '\\belbow flexion test\\b', '\\bthoracic outlet\\b', '\\broos\\b', '\\belevated arm stress\\b', '\\b(scalene|interscalene) triangle\\b', '\\bcostoclavicular (space|compression|syndrome)\\b', '\\bpiriformis syndrome\\b', '\\bfair (test|position)\\b', '\\bdeep gluteal syndrome\\b', '\\b(nerve )?entrapment\\w*\\b'],
};
entrapC.play!.presets = [
  { when: '\\bcubital\\b|\\bulnar\\b|\\belbow\\b', values: { site: 'cubital' } },
  { when: '\\bthoracic outlet\\b|\\broos\\b|\\belevated arm\\b|\\bscalene\\b|\\bcostoclavicular\\b', values: { site: 'outlet' } },
  { when: '\\bpiriformis\\b|\\bfair\\b|\\bdeep gluteal\\b', values: { site: 'piriformis' } },
];

kinesiologyPack.concepts.push(nervePaths, ulttC, slrC, spurlingC, dermC, carpalC, entrapC);

// ---------------------------------------------------------------------------------------------------------------------
// Stage 66: special tests by joint. Real bones from the atlas (Z-Anatomy) with the Z-Anatomy muscles, ligaments and fascia
// carried by the bones; each view is centred on the joint where it ends up after posing. Test accuracy figures are from the
// studies cited; where no firm figure exists the screen says so.
kinesiologyPack.sources.push(
  { id: 'jain2017', citation: 'Jain, N. B., Luz, J., Higgins, L. D., Dong, Y., Warner, J. J. P., Matzkin, E., & Katz, J. N. (2017). The diagnostic accuracy of special tests for rotator cuff tear: The ROW cohort study. American Journal of Physical Medicine & Rehabilitation, 96(3), 176-183.' },
  { id: 'miller2008', citation: 'Miller, C. A., Forrester, G. A., & Lewis, J. S. (2008). The validity of the lag signs in diagnosing full-thickness tears of the rotator cuff: A preliminary investigation. Archives of Physical Medicine and Rehabilitation, 89(6), 1162-1168.' },
  { id: 'lo2004', citation: 'Lo, I. K. Y., Nonweiler, B., Woolfrey, M., Litchfield, R., & Kirkley, A. (2004). An evaluation of the apprehension, relocation, and surprise tests for anterior shoulder instability. American Journal of Sports Medicine, 32(2), 301-307.' },
  { id: 'obrien1998', citation: 'O\'Brien, S. J., Pagnani, M. J., Fealy, S., McGlynn, S. R., & Wilson, J. B. (1998). The active compression test: A new and effective test for diagnosing labral tears and acromioclavicular joint abnormality. American Journal of Sports Medicine, 26(5), 610-613.' },
  { id: 'stetson2002', citation: 'Stetson, W. B., & Templin, K. (2002). The crank test, the O\'Brien test, and routine magnetic resonance imaging scans in the diagnosis of labral tears. American Journal of Sports Medicine, 30(6), 806-809.' },
  { id: 'guanche2003', citation: 'Guanche, C. A., & Jones, D. C. (2003). Clinical testing for tears of the glenoid labrum. Arthroscopy, 19(5), 517-523.' },
  { id: 'reiman2015', citation: 'Reiman, M. P., Goode, A. P., Cook, C. E., Hölmich, P., & Thorborg, K. (2015). Diagnostic accuracy of clinical tests for the diagnosis of hip femoroacetabular impingement/labral tear: A systematic review with meta-analysis. British Journal of Sports Medicine, 49(12), 811-817.' },
  { id: 'smith2015', citation: 'Smith, B. E., Thacker, D., Crewesmith, A., & Hall, M. (2015). Special tests for assessing meniscal tears within the knee: A systematic review and meta-analysis. Evidence-Based Medicine, 20(3), 88-97.' },
  { id: 'ahmad2009', citation: 'Ahmad, C. S., McCarthy, M., Gomez, J. A., & Shubin Stein, B. E. (2009). The moving patellar apprehension test for lateral patellar instability. American Journal of Sports Medicine, 37(4), 791-796.' },
  { id: 'goubau2014', citation: 'Goubau, J. F., Goubau, L., Van Tongel, A., Van Hoonacker, P., Kerckhove, D., & Berghs, B. (2014). The wrist hyperflexion and abduction of the thumb (WHAT) test: A more specific and sensitive test to diagnose de Quervain tenosynovitis than the Eichhoff\'s test. Journal of Hand Surgery (European Volume), 39(3), 286-292.' },
  { id: 'larkins2020', citation: 'Larkins, L. W., Baker, R. T., & Baker, J. G. (2020). Physical examination of the ankle: A review of the original orthopedic special test description and scientific validity of common tests for ankle examination. Archives of Rehabilitation Research and Clinical Translation, 2(3), 100072.' },
  { id: 'maffulli1998', citation: 'Maffulli, N. (1998). The clinical diagnosis of subcutaneous tear of the Achilles tendon. American Journal of Sports Medicine, 26(2), 266-270.' },
  { id: 'garras2012', citation: 'Garras, D. N., Raikin, S. M., Bhat, S. B., Taweel, N., & Karanjia, H. (2012). MRI is unnecessary for diagnosing acute Achilles tendon ruptures: Clinical diagnostic criteria. Clinical Orthopaedics and Related Research, 470(8), 2268-2273.' },
  { id: 'schwieterman2013', citation: 'Schwieterman, B., Haas, D., Columber, K., Knupp, D., & Cook, C. (2013). Diagnostic accuracy of physical examination tests of the ankle/foot complex: A systematic review. International Journal of Sports Physical Therapy, 8(4), 416-426.' },
);
const ST_TIER = 'Real bones from the atlas (Z-Anatomy) with the Z-Anatomy muscles, ligaments and fascia of the right side carried by the bones (each point moves with its nearest bone, blended near a joint), so lengths are measured on the posed model, not on a living body. The examiner\'s hands are not drawn.';
const ST = 'Kinesiology · Special tests by joint';
type Cam = { position: [number, number, number]; target: [number, number, number] };
const stCam = (p: [number, number, number]): Cam => ({ position: p, target: [0, 1.0, 0] });
const STEP = slider('step', 'How far through the test', 100, 0, 100, '%', 'Moves the body from the start position into the test position.', 5);
const stRes = (def: string, opts: [string, string][], help: string, needs?: string): PlayControl => ({ ...ch('result', 'Result', def, opts, help), ...(needs ? { needs } : {}) } as PlayControl);

const cuffC: Concept = {
  ...custom('st-rotator-cuff', 'Rotator cuff tests: empty can, lag sign, belly press', ST,
    ['empty can test', 'empty can', 'jobe test', 'full can test', 'external rotation lag sign', 'lag sign', 'belly press test', 'belly press', 'rotator cuff tests', 'supraspinatus test', 'infraspinatus test', 'subscapularis test'],
    'kine-special', { mode: 'cuff' }, stCam([-0.75, 1.12, 0.95]),
    'The right shoulder from the front. Each test puts the arm in the position that loads one cuff muscle; the muscle being tested is red and labelled, and its length is measured. Choose the test; show a positive result for the lag sign and the belly press.',
    { tier: 'real', tierNote: `${ST_TIER} The shoulder blade and collarbone do not move on this skeleton (said under each test).`, controls: [
      ch('test', 'Test', 'can', [['can', 'Empty can (supraspinatus)'], ['lag', 'External rotation lag sign (infraspinatus)'], ['belly', 'Belly press (subscapularis)']], 'Each test moves the arm into its own position and shows its own muscle.'),
      STEP,
      stRes('normal', [['normal', 'Normal'], ['positive', 'Positive (weak or torn)']], 'Positive: the forearm drifts back (lag sign) or the elbow drops and the wrist bends (belly press).', 'Changes the picture for the lag sign and the belly press only.'),
    ],
    predict: [
      { question: 'The empty can test (arm raised, thumb down) mainly loads which muscle?', options: ['Supraspinatus', 'Subscapularis', 'Infraspinatus'], answer: 0, explain: 'Supraspinatus runs over the top of the shoulder blade to the greater tuberosity and raises the arm; the red muscle on the model is the one loaded.', setup: { test: 'belly', step: 100 }, reveal: { test: 'can', step: 100 } },
      { question: 'In the external rotation lag sign, a forearm that drifts back after release points to:', options: ['Infraspinatus and teres minor', 'Subscapularis', 'Biceps'], answer: 0, explain: 'These muscles turn the arm outward; if they cannot hold the position the forearm falls back toward the belly.', setup: { test: 'lag', result: 'normal', step: 100 }, reveal: { test: 'lag', result: 'positive', step: 100 } },
    ] },
    [{ text: 'The empty can (Jobe) test loads supraspinatus with the arm raised to 90° in the plane of the shoulder blade and the thumb down; the external rotation lag sign tests infraspinatus (and teres minor); the belly press tests subscapularis.', sourceIds: ['magee2014', 'jain2017'] },
      { text: 'Against MRI in people over 45 with shoulder pain, the empty can had a sensitivity of 88% and specificity of 62%; the lag sign at 0° had a sensitivity of 10% and specificity of 98%; the belly press had a sensitivity of 28% and specificity of 87%.', sourceIds: ['jain2017'] },
      { text: 'Against ultrasound, the external rotation lag sign had a sensitivity of 46% and specificity of 94%; the medial rotation lag sign, 100% and 84%, in a small study.', sourceIds: ['miller2008'] },
      { text: 'The muscles are Z-Anatomy\'s, carried by the bones; the lengths are measured on the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bempty can\\b', '\\bfull can( test)?\\b', '\\bjobe\\W?s? test\\b', '\\b(external|medial|internal) rotation lag sign\\b', '\\blag sign\\b', '\\bbelly[- ]press\\b', '\\brotator cuff (special )?tests?\\b', '\\b(supraspinatus|infraspinatus|subscapularis) (special )?test\\b'],
};
cuffC.play!.presets = [
  { when: '\\bempty can\\b|\\bfull can\\b|\\bjobe\\b|\\bsupraspinatus test\\b', values: { test: 'can' } }, { when: '\\blag sign\\b|\\binfraspinatus test\\b', values: { test: 'lag' } },
  { when: '\\bbelly[- ]press\\b|\\bsubscapularis test\\b', values: { test: 'belly' } }, { when: '\\b(positive|weak|torn|tear|drifts?|drops?)\\b', values: { result: 'positive' } },
];

const instC: Concept = {
  ...custom('st-shoulder-instability', 'Shoulder instability and labrum: apprehension, relocation, O\'Brien', ST,
    ['apprehension test', 'shoulder apprehension test', 'relocation test', 'surprise test', 'anterior instability test', 'o\'brien test', 'obrien test', 'active compression test', 'labral test', 'slap test', 'shoulder instability tests'],
    'kine-special', { mode: 'inst' }, stCam([-0.55, 1.85, 0.3]),
    'Lying on the back. Apprehension and relocation put the arm out to the side and turned outward, where the head of the humerus presses on the front of the socket; O\'Brien\'s test loads the top of the labrum with the thumb down, then palm up. The structure stressed is labelled and its length is measured.',
    { tier: 'real', tierNote: `${ST_TIER} The shoulder blade and collarbone do not move on this skeleton (said under each test).`, controls: [
      ch('test', 'Test', 'app', [['app', 'Apprehension'], ['reloc', 'Relocation'], ['obr', 'O\'Brien, thumb down'], ['obrup', 'O\'Brien, palm up']], 'Apprehension and relocation differ in the direction of the push on the head; O\'Brien\'s two steps differ in the turn of the arm.'),
      STEP,
    ],
    predict: [
      { question: 'In the apprehension test, in which direction does the examiner push the humeral head?', options: ['Forward', 'Backward', 'Downward'], answer: 0, explain: 'The arm is out to the side and turned outward, which already presses the head forward; the examiner adds a forward push. A backward push is the relocation test.', setup: { test: 'reloc', step: 100 }, reveal: { test: 'app', step: 100 } },
      { question: 'O\'Brien\'s test is positive when the pain is:', options: ['Worse thumb down than palm up', 'The same in both', 'Worse palm up'], answer: 0, explain: 'The thumb-down position loads the top of the labrum and the biceps anchor more than the palm-up position.', setup: { test: 'obr', step: 100 }, reveal: { test: 'obrup', step: 100 } },
    ] },
    [{ text: 'In the apprehension test the arm is abducted to 90° and turned outward, with a forward push on the humeral head; a feeling of the shoulder giving way is positive. The relocation test is the same with a backward push.', sourceIds: ['magee2014', 'lo2004'] },
      { text: 'For anterior instability the surprise test was the most accurate (sensitivity 64%, specificity 99%); relocation added little to the apprehension test.', sourceIds: ['lo2004'] },
      { text: 'O\'Brien\'s test reported a sensitivity of 100% and specificity of 98.5% for labral tears in the original study, and much lower values in later studies (54% and 31%; 63% and 73%).', sourceIds: ['obrien1998', 'stetson2002', 'guanche2003'] },
      { text: 'The ligament and labrum are Z-Anatomy\'s, carried by the bones; the lengths are measured on the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bapprehension (test|sign)\\b', '\\brelocation test\\b', '\\bsurprise test\\b', '\\bo\\W?brien\\W?s? (active compression )?test\\b', '\\bactive compression test\\b', '\\bshoulder instability tests?\\b', '\\banterior (shoulder )?instability tests?\\b'],
};
instC.avoid = ['\\bpatell\\w*\\b'];
instC.play!.presets = [
  { when: '\\bapprehension\\b', values: { test: 'app' } }, { when: '\\brelocation\\b|\\bsurprise\\b', values: { test: 'reloc' } },
  { when: '\\bo\\W?brien\\b|\\bactive compression\\b|\\bthumb down\\b', values: { test: 'obr' } }, { when: '\\bpalm up\\b', values: { test: 'obrup' } },
];

const hipC: Concept = {
  ...custom('st-hip-tests', 'Hip tests: FABER, FADIR, Thomas, Ober', ST,
    ['faber test', 'faber', 'patrick test', 'patrick\'s test', 'figure of four test', 'fadir test', 'faddir test', 'hip impingement test', 'thomas test', 'hip flexor tightness', 'ober test', 'ober\'s test', 'iliotibial band tightness', 'hip special tests'],
    'kine-special', { mode: 'hip' }, stCam([-0.95, 2.1, 0.75]),
    'The right hip. FABER and FADIR move the hip into the positions that load the joint and its labrum; the Thomas and Ober tests judge the length of the muscles over the front and the outside of the hip. The structure stressed is labelled and its length is measured.',
    { tier: 'real', tierNote: `${ST_TIER} The other leg is shown by its bones where it takes part.`, controls: [
      ch('test', 'Test', 'faber', [['faber', 'FABER'], ['fadir', 'FADIR'], ['thomas', 'Thomas'], ['ober', 'Ober']], 'Each test puts the hip into its own position.'),
      STEP,
      stRes('normal', [['normal', 'Normal'], ['psoas', 'Short iliopsoas (Thomas)'], ['rectus', 'Short rectus femoris (Thomas)'], ['tight', 'Tight iliotibial band (Ober)']], 'The Thomas test shows a thigh that rises or a knee that straightens; the Ober test shows a leg that stays up.', 'Changes the picture for the Thomas and Ober tests only.'),
    ],
    predict: [
      { question: 'In the Thomas test the tested thigh rises off the table. Which muscle group is short?', options: ['Iliopsoas (hip flexors)', 'Hamstrings', 'Gluteus maximus'], answer: 0, explain: 'The hip cannot extend to lie flat because the muscles across its front are short; the red muscle is the one measured.', setup: { test: 'thomas', result: 'normal', step: 100 }, reveal: { test: 'thomas', result: 'psoas', step: 100 } },
      { question: 'In FADIR, which structure at the front rim of the socket is pinched?', options: ['The labrum', 'The sciatic nerve', 'The gluteus maximus'], answer: 0, explain: 'Bending the hip to 90° with adduction and inward rotation brings the head-neck junction of the femur up against the rim, where the labrum lies.', setup: { test: 'faber', step: 100 }, reveal: { test: 'fadir', step: 100 } },
    ] },
    [{ text: 'FABER (flexion, abduction, external rotation) and FADIR (flexion, adduction, internal rotation) are provocation tests for the hip joint; the Thomas test grades the length of iliopsoas and rectus femoris, the Ober test the tightness of the tensor fasciae latae and iliotibial tract.', sourceIds: ['magee2014'] },
      { text: 'For femoroacetabular impingement, FADIR has a pooled sensitivity of 99% and specificity of 5%: a negative test makes it unlikely, a positive test does not confirm it.', sourceIds: ['reiman2015'] },
      { text: 'The muscles, labrum and iliotibial tract are Z-Anatomy\'s, carried by the bones.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bfaber\\b', '\\bpatrick\\W?s? test\\b', '\\bfigure[- ]of[- ]four test\\b', '\\bfa?dd?ir\\b', '\\bthomas test\\b', '\\bober\\W?s? test\\b', '\\bhip (special )?tests?\\b'],
};
hipC.play!.presets = [
  { when: '\\bfaber\\b|\\bpatrick\\b|\\bfigure[- ]of[- ]four\\b', values: { test: 'faber' } }, { when: '\\bfa?dd?ir\\b|\\bhip impingement test\\b', values: { test: 'fadir' } },
  { when: '\\bthomas\\b|\\bhip flexor tightness\\b', values: { test: 'thomas' } }, { when: '\\bober\\b|\\biliotibial band tightness\\b', values: { test: 'ober' } },
  { when: '\\b(short|tight) (iliopsoas|psoas|hip flexors?)\\b', values: { result: 'psoas' } }, { when: '\\b(short|tight) rectus femoris\\b', values: { result: 'rectus' } },
  { when: '\\b(tight|short) (tensor|it band|iliotibial)\\b', values: { result: 'tight' } },
];

const meniscC: Concept = {
  ...custom('st-meniscus-tests', 'Meniscus tests: McMurray and Thessaly', ST,
    ['mcmurray test', 'mcmurray', 'thessaly test', 'thessaly', 'meniscus test', 'meniscal tear test', 'meniscal tests', 'joint line tenderness', 'meniscal tear'],
    'kine-special', { mode: 'menisc' }, stCam([-0.85, 1.45, 0.8]),
    'The right knee. In both tests the tibia is turned under the femur with the knee bent, squeezing the menisci (labelled). McMurray is done lying down, from full bend toward straight, turned outward for the medial meniscus and inward for the lateral; the Thessaly test is done standing on one leg with the knee bent 20°.',
    { tier: 'real', tierNote: `${ST_TIER} The menisci move with the tibia on this model.`, controls: [
      ch('test', 'Test', 'mcm', [['mcm', 'McMurray, medial meniscus'], ['mcl', 'McMurray, lateral meniscus'], ['thes', 'Thessaly (20°)']], 'Each test turns the tibia under the femur in its own way.'),
      STEP,
    ],
    predict: [
      { question: 'In McMurray\'s test the tibia is turned outward. Which meniscus is tested?', options: ['The medial meniscus', 'The lateral meniscus', 'Both equally'], answer: 0, explain: 'Outward turning with a varus stress catches the posterior horn of the medial meniscus; turning inward with a valgus stress tests the lateral one.', setup: { test: 'mcl', step: 100 }, reveal: { test: 'mcm', step: 100 } },
      { question: 'In the Thessaly test the knee is bent about:', options: ['20°', '90°', 'Fully straight'], answer: 0, explain: 'At about 20° of bend the menisci take load as the femur turns on the tibia under body weight.', setup: { test: 'mcm', step: 100 }, reveal: { test: 'thes', step: 25 } },
    ] },
    [{ text: 'McMurray\'s test turns the tibia while the bent knee is straightened; the Thessaly test turns the body over the fixed foot with the knee at 20° of flexion; pain at the joint line, a click or a feeling of catching is positive.', sourceIds: ['magee2014', 'smith2015'] },
      { text: 'For meniscal tears the pooled sensitivity and specificity were: McMurray 61% and 84%; Thessaly (20°) 75% and 87%; joint line tenderness 83% and 83%.', sourceIds: ['smith2015'] },
      { text: 'The menisci are Z-Anatomy\'s, carried by the tibia; the tibial turn is shown by turning the lower leg under the thigh.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bmc ?murray\\W?s?( test| sign)?\\b', '\\bthessaly( test)?\\b', '\\bmeniscal (tear |injury )?tests?\\b', '\\bmeniscus tests?\\b', '\\bjoint line tenderness\\b'],
};
meniscC.play!.presets = [
  { when: '\\bmedial meniscus\\b|\\bmcmurray\\b', values: { test: 'mcm' } }, { when: '\\blateral meniscus\\b', values: { test: 'mcl' } }, { when: '\\bthessaly\\b', values: { test: 'thes' } },
];

const patC: Concept = {
  ...custom('st-patellar-apprehension', 'Patellar apprehension test', ST,
    ['patellar apprehension test', 'patella apprehension test', 'moving patellar apprehension test', 'patellar instability test', 'patellar glide test', 'lateral patellar glide', 'lateral patellar dislocation'],
    'kine-special', { mode: 'patella' }, stCam([-0.6, 1.4, 0.55]),
    'The right knee, lying on the back with the knee bent about 20°. Push the patella outward: the patella moves (measured, as a share of its width) against the medial retinaculum and the medial patellofemoral ligament. Apprehension, not pain, is the positive sign.',
    { tier: 'real', tierNote: `${ST_TIER} The patella is moved as a whole; the medial patellofemoral ligament is not separate in the atlas (marked as a point).`, controls: [
      slider('angle', 'Knee bend', 20, 0, 60, '°', 'The knee is bent: the patella sits in or above the groove of the femur.', 5),
      STEP,
    ],
    predict: [
      { question: 'Which side restrains an outward push on the patella?', options: ['The medial (inner) side', 'The lateral (outer) side', 'Neither'], answer: 0, explain: 'The medial patellar retinaculum and the medial patellofemoral ligament pull the patella inward; they are the structures marked on the model.', setup: { step: 0 }, reveal: { step: 100 } },
      { question: 'A positive patellar apprehension test is:', options: ['Fear that the kneecap will slip out', 'Pain with no fear', 'A click'], answer: 0, explain: 'The person fears the kneecap will dislocate and the thigh muscle tightens to stop it; pain alone is not a positive sign.', setup: { step: 0 }, reveal: { step: 100 } },
    ] },
    [{ text: 'In the patellar apprehension test the examiner pushes the patella outward with the knee bent about 20°; apprehension or a tightening of the quadriceps is positive. The medial patellofemoral ligament and the medial retinaculum are the main restraint to outward movement near full extension.', sourceIds: ['magee2014', 'ahmad2009'] },
      { text: 'For the moving patellar apprehension test, the sensitivity was 100% and the specificity 88.4% against a push under anaesthesia, in one small study.', sourceIds: ['ahmad2009'] },
      { text: 'The retinaculum is Z-Anatomy\'s; the patella is the atlas bone moved outward on the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpatell\\w* apprehension\\b', '\\bmoving patellar apprehension\\b', '\\bpatell\\w* (instability|dislocation) tests?\\b', '\\blateral patell\\w* glide\\b'],
};
patC.play!.presets = [{ when: '\\bpatell\\w*\\b', values: { angle: 20 } }];

const wristC: Concept = {
  ...custom('st-finkelstein', 'Finkelstein test (de Quervain\'s tenosynovitis)', ST,
    ['finkelstein test', 'finkelstein', 'eichhoff test', 'eichhoff', 'de quervain tenosynovitis', 'de quervain\'s tenosynovitis', 'de quervain', 'first dorsal compartment', 'radial styloid pain', 'ulnar deviation test'],
    'kine-special', { mode: 'wrist' }, stCam([-0.1, 1.5, 0.22]),
    'The right wrist. Turn the wrist toward the little finger: the tendons of abductor pollicis longus and extensor pollicis brevis (red) are stretched over the radial styloid under the retinaculum; their length change is measured on the model.',
    { tier: 'real', tierNote: `${ST_TIER} The thumb and fingers are not posed on this skeleton (said on screen).`, controls: [
      slider('step', 'Ulnar deviation', 100, 0, 100, '%', 'Turns the wrist toward the little finger, up to 40°.', 5),
    ],
    predict: [
      { question: 'Turning the wrist toward the little finger (ulnar deviation) stretches the tendons of:', options: ['Abductor pollicis longus and extensor pollicis brevis', 'Flexor carpi ulnaris', 'Extensor carpi ulnaris'], answer: 0, explain: 'They run on the thumb side of the wrist over the radial styloid; moving the hand away from the thumb side lengthens them (measured here).', setup: { step: 0 }, reveal: { step: 100 } },
    ] },
    [{ text: 'The Finkelstein test (the thumb held and the wrist turned toward the little finger) stretches the first dorsal compartment tendons, abductor pollicis longus and extensor pollicis brevis; sharp pain over the radial styloid is positive in de Quervain\'s tenosynovitis.', sourceIds: ['magee2014'] },
      { text: 'Compared with ultrasound in a selected group, the related Eichhoff manoeuvre had a sensitivity of 89% and a specificity of 14%.', sourceIds: ['goubau2014'] },
      { text: 'The tendons and retinaculum are Z-Anatomy\'s, carried by the forearm and hand bones; lengths are measured on the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bfinkelstein\\W?s?( test)?\\b', '\\beichhoff\\b', '\\bde ?quervain\\W?s?( tenosynovitis)?\\b', '\\bfirst dorsal compartment\\b'],
};
wristC.play!.presets = [{ when: '\\bfinkelstein\\b|\\beichhoff\\b|\\bquervain\\b', values: { step: 100 } }];

const ankleT: Concept = {
  ...custom('st-ankle-tests', 'Ankle and Achilles tests: Thompson, anterior drawer, talar tilt', ST,
    ['thompson test', 'calf squeeze test', 'achilles tendon rupture test', 'achilles rupture test', 'ankle anterior drawer test', 'anterior drawer test of the ankle', 'talar tilt test', 'inversion stress test', 'ankle ligament tests'],
    'kine-special', { mode: 'ankle' }, stCam([-0.5, 1.12, 0.2]),
    'The right ankle. The Thompson test squeezes the calf to see whether the foot points down (the Achilles tendon is intact); the anterior drawer and the talar tilt stress the lateral ligaments. Show a normal or a positive result; the structure stressed is labelled and measured.',
    { tier: 'real', tierNote: `${ST_TIER} The movement of the talus inside the joint is shown as the foot moving under the shin (said).`, controls: [
      ch('test', 'Test', 'thompson', [['thompson', 'Thompson (calf squeeze)'], ['drawer', 'Anterior drawer'], ['tilt', 'Talar tilt']], 'Each test moves the foot in its own way.'),
      STEP,
      stRes('normal', [['normal', 'Normal'], ['positive', 'Positive (ruptured or torn)']], 'Positive: the foot does not move with the calf squeeze, slides further forward, or tilts further than the other side.'),
    ],
    predict: [
      { question: 'In the Thompson test, squeezing the calf of a normal leg makes the foot:', options: ['Point down', 'Point up', 'Not move'], answer: 0, explain: 'The calf shortens and pulls the heel up through the intact Achilles tendon, turning the foot down; no movement means a rupture.', setup: { test: 'thompson', result: 'positive', step: 100 }, reveal: { test: 'thompson', result: 'normal', step: 100 } },
      { question: 'In the anterior drawer test, which ligament is mainly loaded?', options: ['The anterior talofibular ligament', 'The deltoid ligament', 'The calcaneofibular ligament'], answer: 0, explain: 'In plantarflexion the anterior talofibular ligament holds the talus back; it is the one labelled on the model.', setup: { test: 'tilt', step: 100 }, reveal: { test: 'drawer', step: 100 } },
    ] },
    [{ text: 'The Thompson (calf squeeze) test: squeezing the calf with the person lying face down and the knee bent should turn the foot down if the Achilles tendon is intact. For complete rupture the sensitivity is 96 to 100% and the specificity 93 to 100%.', sourceIds: ['maffulli1998', 'garras2012', 'schwieterman2013'] },
      { text: 'The anterior drawer test loads the anterior talofibular ligament; the talar tilt test loads the calcaneofibular ligament and the anterior talofibular ligament. Accuracy is moderate and depends on the time since injury and on comparison with the other ankle.', sourceIds: ['larkins2020', 'magee2014'] },
      { text: 'The muscles, tendon and ligaments are Z-Anatomy\'s, carried by the bones; lengths are measured on the model.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bthompson\\W?s?( test| squeeze)?\\b(?! r)', '\\bcalf squeeze\\b', '\\bachilles (tendon )?(rupture|tear) tests?\\b', '\\b(ankle )?anterior drawer (test )?(of|for) the ankle\\b', '\\bankle anterior drawer\\b', '\\btalar tilt\\b', '\\binversion stress test\\b', '\\bankle ligament tests?\\b'],
};
ankleT.play!.presets = [
  { when: '\\bthompson\\b|\\bcalf squeeze\\b|\\bachilles\\b', values: { test: 'thompson' } }, { when: '\\banterior drawer\\b', values: { test: 'drawer' } },
  { when: '\\btalar tilt\\b|\\binversion stress\\b', values: { test: 'tilt' } }, { when: '\\b(positive|ruptur\\w+|torn|tear)\\b', values: { result: 'positive' } },
];

kinesiologyPack.concepts.push(cuffC, instC, hipC, meniscC, patC, wristC, ankleT);

// ---------------------------------------------------------------------------------------------------------------------
// Stage 67: stretching, facilitation and traction. Real bones from the atlas; the PNF diagonals use teaching angles, the
// stretching views use example gains (labelled), and traction is worked out from Winter's segment masses and a friction
// coefficient (teaching value). Nothing here states a dose.
kinesiologyPack.sources.push(
  { id: 'sharman2006', citation: 'Sharman, M. J., Cresswell, A. G., & Riek, S. (2006). Proprioceptive neuromuscular facilitation stretching: Mechanisms and clinical implications. Sports Medicine, 36(11), 929-939.', url: 'https://doi.org/10.2165/00007256-200636110-00002' },
);
const SG = 'Kinesiology · Stretching, facilitation and traction';
const SG_TIER = 'Real bones from the atlas (Z-Anatomy). The angles, the example gains and the friction coefficient are teaching values, not measured ones; the examiner\'s hands are not drawn.';
const sgCam = (p: [number, number, number], t: [number, number, number]): Cam => ({ position: p, target: t });
const PNF_PAT = ch('pat', 'Pattern', 'd1f', [['d1f', 'D1 flexion'], ['d1e', 'D1 extension'], ['d2f', 'D2 flexion'], ['d2e', 'D2 extension']], 'Each pattern runs along its own diagonal; the extension pattern is the flexion pattern in reverse.');
const PNF_PHASE = slider('phase', 'How far along the diagonal', 100, 0, 100, '%', 'Moves the limb from the start of the diagonal to its end; the purple line is the whole path.', 5);
const TRAC_MASS = { ...slider('mass', 'Body mass', 70, 40, 130, 'kg', 'Changes body weight, so every force in newtons changes; the shares of body weight (and the arrows) stay the same.', 5), numbersOnly: true } as PlayControl;

const pnfArmC: Concept = {
  ...custom('pnf-arm-diagonals', 'PNF diagonals for the arm (D1 and D2)', SG,
    ['pnf diagonals arm', 'pnf diagonals for the arm', 'pnf arm patterns', 'd1 flexion arm', 'd2 flexion arm', 'proprioceptive neuromuscular facilitation arm', 'diagonal pattern arm'],
    'kine-stretch', { mode: 'pnf', limb: 'arm' }, sgCam([-1.6, 1.25, 1.3], [0, 1.2, 0.2]),
    'The right arm moves along a PNF diagonal: bending or straightening, toward or away from the middle, and turning all at once. The purple line is the path of the hand. Choose the pattern, then move along it.',
    { tier: 'real', tierNote: `${SG_TIER} The elbow is kept straight; the shoulder blade and the wrist and fingers are not moved.`, controls: [PNF_PAT, PNF_PHASE],
    predict: [
      { question: 'The D1 flexion pattern for the arm combines flexion with which two other movements?', options: ['Adduction and lateral rotation', 'Abduction and medial rotation', 'Adduction and medial rotation'], answer: 0, explain: 'D1 flexion: the shoulder flexes, adducts (crosses the body) and rotates laterally, so the hand ends up across the face.', setup: { pat: 'd1f', phase: 100 } },
      { question: 'Where does the hand end in the D2 flexion pattern?', options: ['Up and out above the head on the same side', 'Across the face', 'At the opposite hip'], answer: 0, explain: 'D2 flexion: flexion, abduction and lateral rotation; the hand sweeps up and out. D1 is the one that crosses the face.', setup: { pat: 'd2f', phase: 100 } },
    ] },
    [{ text: 'PNF diagonals are movements of the whole limb in which flexion or extension, movement toward or away from the middle of the body, and rotation are combined; D1 flexion is flexion, adduction and lateral rotation, D2 flexion is flexion, abduction and lateral rotation, and each extension pattern is the reverse.', sourceIds: [], status: 'illustrative' },
      { text: 'The angles at the start and end of each diagonal are teaching values chosen to draw the pattern clearly; they are not measured ranges.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bpnf\\b.*\\b(diagonal|pattern)s?\\b', '\\b(diagonal|d1|d2)\\b.*\\b(pnf|pattern)\\b', '\\bd[12] (flexion|extension)\\b', '\\bproprioceptive neuromuscular facilitation (diagonal|pattern)s?\\b'],
};
const pnfLegC: Concept = {
  ...custom('pnf-leg-diagonals', 'PNF diagonals for the leg (D1 and D2)', SG,
    ['pnf diagonals leg', 'pnf diagonals for the leg', 'pnf leg patterns', 'd1 flexion leg', 'd2 flexion leg', 'diagonal pattern leg', 'leg diagonal'],
    'kine-stretch', { mode: 'pnf', limb: 'leg' }, sgCam([-1.3, 1.0, 1.7], [0, 0.9, 0.3]),
    'The right leg moves along a PNF diagonal: hip flexion or extension, abduction or adduction, and rotation together. The purple line is the path of the foot. Choose the pattern, then move along it.',
    { tier: 'real', tierNote: `${SG_TIER} The knee is kept straight; the ankle and toes are not moved. Shown standing (usually done lying).`, controls: [PNF_PAT, PNF_PHASE],
    predict: [
      { question: 'The D2 flexion pattern for the leg combines hip flexion with:', options: ['Abduction and medial rotation', 'Adduction and lateral rotation', 'Adduction and medial rotation'], answer: 0, explain: 'D2 flexion for the leg: flexion, abduction and medial rotation; D1 flexion is flexion, adduction and lateral rotation.', setup: { pat: 'd2f', phase: 100 } },
      { question: 'In D1 flexion, the foot swings:', options: ['Forward and across the front of the body', 'Forward and out to the side', 'Straight back'], answer: 0, explain: 'The hip adducts as it flexes, so the foot ends in front of the opposite leg.', setup: { pat: 'd1f', phase: 100 } },
    ] },
    [{ text: 'The leg patterns combine hip flexion or extension, abduction or adduction, and rotation: D1 flexion is flexion, adduction and lateral rotation; D2 flexion is flexion, abduction and medial rotation; each extension pattern is the reverse.', sourceIds: [], status: 'illustrative' },
      { text: 'The angles are teaching values chosen to draw the pattern clearly; they are not measured ranges.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bpnf\\b.*\\bleg\\b.*\\b(diagonal|pattern)s?\\b', '\\bleg\\b.*\\bd[12]\\b', '\\bpnf\\b.*\\b(diagonal|pattern)s?\\b.*\\b(leg|hip|foot|thigh|lower limb)\\b'],
};
const TECHS: [string, string][] = [['hr', 'Hold-relax (PNF)'], ['cr', 'Contract-relax (PNF)'], ['ac', 'Agonist-contract (PNF)'], ['met', 'Muscle energy technique'], ['st', 'Static stretch'], ['dy', 'Dynamic stretch']];
const techC: Concept = {
  ...custom('stretching-techniques', 'Stretching the hamstrings: hold-relax, contract-relax, agonist-contract, MET, static and dynamic', SG,
    ['hold relax', 'hold-relax', 'contract relax', 'contract-relax', 'agonist contract', 'reciprocal inhibition stretch', 'pnf stretching', 'muscle energy technique', 'static stretching', 'dynamic stretching', 'autogenic inhibition', 'stretching techniques'],
    'kine-stretch', { mode: 'tech' }, sgCam([-2.3, 1.3, 0.4], [0, 1.3, 0.4]),
    'The right leg is raised, knee straight, to stretch the hamstrings (the red line). Choose a technique, then move the time along: stretch to the first barrier, contract, relax, stretch to the new barrier. The curve shows the hip bend against time.',
    { tier: 'real', tierNote: `${SG_TIER} The hamstrings are drawn as a straight line from the sit bone to below the knee.`, controls: [
      ch('tech', 'Technique', 'hr', TECHS, 'Each technique moves the leg differently over the nine seconds.'),
      slider('time', 'Time', 3.5, 0, 9, 's', 'Moves along the nine seconds of the technique: the leg, the arrows and the curve change.', 0.25),
    ],
    predict: [
      { question: 'In hold-relax, during the contraction the leg:', options: ['Does not move, because the examiner resists', 'Moves down a little', 'Is lifted by the opposing muscles'], answer: 0, explain: 'Hold-relax is an isometric contraction. In contract-relax the leg moves down a little; in agonist-contract you lift it with the opposing muscles.', setup: { tech: 'hr', time: 3.5 } },
      { question: 'How hard is the static contraction in PNF stretching, according to the review?', options: ['Gentle: no more than 20% of the most you can do, for about 3 seconds', 'As hard as you can for 30 seconds', 'Half of your maximum for 10 seconds'], answer: 0, explain: 'The review (Sharman et al. 2006) found that about 3 seconds at no more than 20% of the maximum was enough.', setup: { tech: 'hr', time: 3.5 } },
    ] },
    [{ text: 'The review found that PNF stretching gave the largest short-term gains in range when an active technique was used (a shortening contraction of the opposing muscle followed by a static contraction of the stretched muscle), most of the gain came after the first repetition, and the static contraction needed only about 3 seconds at no more than 20% of the maximum.', sourceIds: ['sharman2006'] },
      { text: 'The old explanation of PNF stretching (autogenic or reciprocal inhibition) is not supported by the research; the current view is that it changes how far a stretch is tolerated, and the mechanism is not known.', sourceIds: ['sharman2006'] },
      { text: 'The barrier angle and the gains drawn (a few degrees to about eleven) are examples to show the steps; real gains differ between studies and between people. The muscle energy technique and the static and dynamic stretches are described in general terms; no figure is quoted for them.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bhold[- ]relax\\b', '\\bcontract[- ]relax\\b', '\\bagonist[- ]contract\\b', '\\bpnf stretch(ing)?\\b', '\\bmuscle energy techniques?\\b', '\\bstatic (vs|versus|and|or) dynamic stretch(ing)?\\b', '\\bdynamic stretch(ing)?\\b', '\\bstatic stretch(ing)?\\b', '\\b(autogenic|reciprocal) inhibition\\b'],
};
const tracLumbC: Concept = {
  ...custom('traction-lumbar', 'Lumbar traction: the pull, the friction and what reaches the spine', SG,
    ['lumbar traction', 'traction for low back pain', 'mechanical lumbar traction', 'split table traction', 'friction in traction', 'traction force body weight'],
    'kine-stretch', { mode: 'trac', reg: 'lumbar' }, sgCam([-2.1, 1.1, 0.2], [0, 1.0, 0.2]),
    'Lying on the back with a belt round the pelvis and a harness on the chest. The pull must first beat the friction of the body on the table; the force left over is what reaches the spine. Change the pull, the table and the legs.',
    { tier: 'real', tierNote: `${SG_TIER} The vertebrae are not drawn moving apart.`, controls: [
      slider('force', 'Pull', 40, 0, 80, '% body weight', 'Changes the length of the pull arrow and the force left over.', 5),
      ch('table', 'Table', 'fixed', [['fixed', 'Fixed table'], ['split', 'Split table (lower half rolls)']], 'The split table lowers the friction; the friction arrow shortens.'),
      toggle('legsUp', 'Legs on a stool (hips and knees at 90°)', 'Lifts the legs off the table, so they add no friction; the legs move on the model.'),
      TRAC_MASS,
    ],
    predict: [
      { question: 'The pull is smaller than the friction. How much force reaches the spine?', options: ['None: it only drags on the body', 'The difference', 'All of the pull'], answer: 0, explain: 'The friction of the body on the table has to be beaten first.', setup: { force: 10, table: 'fixed' } },
      { question: 'Lifting the legs onto a stool makes the friction:', options: ['Smaller, as less of the body rests on the table', 'Larger', 'The same'], answer: 0, explain: 'Friction depends on the weight resting on the table; the legs no longer rest on it.', setup: { force: 40, legsUp: true } },
    ] },
    [{ text: 'The mass of each body segment as a share of body mass (the head and neck, pelvis, thigh, shank and foot) is from Winter\'s tables; the friction under the body is the coefficient times the weight resting on the table.', sourceIds: ['winter'] },
      { text: 'The friction coefficients (0.5 for a fixed table, 0.1 for a split table) and the forces shown are teaching values to show the idea; the real coefficient depends on the table cover and the clothing, and the real separation of the vertebrae is small and differs between people. No dose is stated.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\blumbar traction\\b', '\\btraction\\b.*\\b(back|lumbar|friction|split table)\\b', '\\b(split|divided) (traction )?table\\b'],
};
const tracCervC: Concept = {
  ...custom('traction-cervical', 'Cervical traction: the pull, the head on the table and what reaches the neck', SG,
    ['cervical traction', 'neck traction', 'halter traction', 'traction for neck pain', 'angle of cervical traction'],
    'kine-stretch', { mode: 'trac', reg: 'cervical' }, sgCam([-1.0, 1.15, -0.1], [0, 1.0, -0.1]),
    'Lying on the back with a halter on the head. The pull must beat the friction of the head on the table; the angle of the pull lifts the head a little, which lessens that friction. Change the pull and its angle.',
    { tier: 'real', tierNote: `${SG_TIER} The halter and the vertebrae moving apart are not drawn.`, controls: [
      slider('force', 'Pull', 10, 0, 25, '% body weight', 'Changes the length of the pull arrow and the force left over.', 1),
      slider('angle', 'Angle of the pull from the table', 15, 0, 35, '°', 'Turns the pull arrow; a larger angle lifts the head more and lessens the friction but lessens the pull along the neck.', 5),
      TRAC_MASS,
    ],
    predict: [
      { question: 'A steeper pull angle (from the table) makes the friction of the head:', options: ['Smaller, because it lifts the head', 'Larger', 'The same'], answer: 0, explain: 'The upward part of the pull carries some of the head\'s weight, so the head presses less on the table.', setup: { force: 15, angle: 35 } },
      { question: 'The head and neck weigh about what share of body mass (Winter)?', options: ['8%', '30%', '2%'], answer: 0, explain: 'Winter\'s table gives 8.1% of body mass for the head and neck.', setup: { force: 10, angle: 15 } },
    ] },
    [{ text: 'The head and neck are 8.1% of body mass in Winter\'s tables; the friction of the head on the table is the coefficient times the part of the head\'s weight that the table carries, which the upward part of the pull lessens.', sourceIds: ['winter'] },
      { text: 'The friction coefficient of 0.5 and the forces shown are teaching values to show the idea; no dose is stated, and the real separation of the neck vertebrae is not drawn.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bcervical traction\\b', '\\bneck traction\\b', '\\bhalter\\b'],
};
pnfArmC.avoid = ['\\b(leg|hip|foot|thigh|knee|lower limb)\\b'];
pnfLegC.patterns = [...(pnfLegC.patterns ?? []), '\\bd[12] (flexion|extension)\\b.*\\b(hip|leg|foot|thigh)\\b', '\\b(hip|leg|foot|thigh|lower limb)\\b.*\\b(diagonal|d1|d2)\\b'];
groupAction.avoid = [...(groupAction.avoid ?? []), '\\bstretch(ing)?\\b'];
kinesiologyPack.concepts.push(pnfArmC, pnfLegC, techC, tracLumbC, tracCervC);

// ---------------------------------------------------------------------------------------------------------------------
// Stage 68: the balance organ (real Z-Anatomy semicircular canals in the skull) and BPPV, the head impulse test; postural
// drainage on the real bronchial tree. Sources: the BPPV guideline (Bhattacharyya et al. 2017) for the Dix-Hallpike test and
// the Epley steps, a summary of Schubert et al. 2004 for the head impulse test; the debris sliding and the planes of the canals
// are worked out on the real meshes.
kinesiologyPack.sources.push(
  { id: 'bhattacharyya2017', citation: 'Bhattacharyya, N., Gubbels, S. P., Schwartz, S. R., et al. (2017). Clinical practice guideline: Benign paroxysmal positional vertigo (update). Otolaryngology-Head and Neck Surgery, 156(3 Suppl), S1-S47.', url: 'https://doi.org/10.1177/0194599816689667' },
  { id: 'drainage-teaching', citation: 'iCliniq. (n.d.). Postural drainage: positions for each lung segment; and Respiratory Therapy Zone. (n.d.). Postural drainage positions. (Two teaching pages that differ on some segments and tilts; the model\'s own measurement is shown beside them.)' },
  { id: 'schubert2004', citation: 'Schubert, M. C., Tusa, R. J., Grine, L. E., & Herdman, S. J. (2004). Optimizing the sensitivity of the head thrust test for identifying vestibular hypofunction. Physical Therapy, 84(2), 151-158. (Figures as summarised by the Shirley Ryan AbilityLab Rehabilitation Measures Database, head impulse test page.)' },
);
const VB = 'Kinesiology · Balance and chest';
const VB_TIER = 'Real semicircular canals, vestibule and cochlea from the atlas (Z-Anatomy) inside the see-through skull of the whole-body rig, drawn four times larger than life so they can be seen; the planes of the canals are measured on the meshes. The size of the head turns and the debris are teaching drawings; the cupulas and hair cells are too small for the atlas and are not drawn.';
const vbCam = (p: [number, number, number], t: [number, number, number] = [0, 1.0, 0]): Cam => ({ position: p, target: t });
const canalsC: Concept = {
  ...custom('semicircular-canals', 'Semicircular canals: what each canal senses when the head turns', VB,
    ['semicircular canals', 'semicircular canal', 'vestibular system', 'inner ear balance', 'vestibulo-ocular reflex', 'endolymph', 'cupula', 'canal planes', 'balance organ'],
    'kine-vestib', { mode: 'canals' }, vbCam([0.0, 1.06, 0.42]),
    'The six semicircular canals inside the skull (the see-through skull). Turn or tilt the head about an axis; each canal turns red if it fires faster, blue if slower, and an arrow shows the fluid lagging round the ring.',
    { tier: 'real', tierNote: VB_TIER, controls: [
      ch('axis', 'Head movement', 'yaw', [['yaw', 'Turn right or left (yaw)'], ['pitch', 'Nod down or tip back (pitch)'], ['roll', 'Tilt right or left (roll)'], ['ralp', 'Right anterior and left posterior plane'], ['larp', 'Left anterior and right posterior plane']], 'Each movement turns the head about its own axis and stimulates the canals whose plane it lies in.'),
      slider('speed', 'Direction and size of the turn', 60, -100, 100, '%', 'Negative values turn the head the other way; the canals swap colours.', 10),
    ],
    predict: [
      { question: 'Turning the head to the right makes which lateral (horizontal) canal fire faster?', options: ['The right one', 'The left one', 'Both equally'], answer: 0, explain: 'The canals work as a push-pull pair: the canal on the side you turn toward fires faster and the other slower.', setup: { axis: 'yaw', speed: 60 } },
      { question: 'Nodding the head down stimulates which canals?', options: ['Both anterior canals', 'Both lateral canals', 'Both posterior canals'], answer: 0, explain: 'The anterior canals lie in the plane of a nod; the posterior canals are stimulated when the head tips back.', setup: { axis: 'pitch', speed: 60 } },
    ] },
    [{ text: 'The three canals of each ear lie at about right angles to one another; a head turn stimulates each canal by the part of the turn that lies in its plane, and the canals of the two ears work in push-pull pairs (for example the right and left lateral canals; the right anterior and left posterior canals).', sourceIds: ['z-anatomy'], status: 'illustrative' },
      { text: 'The canal meshes are Z-Anatomy\'s; their planes are measured on the meshes. Which way counts as faster firing follows the standard push-pull rules; the size of the head turn drawn is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bsemicircular canals?\\b', '\\bvestibulo-?ocular reflex\\b', '\\b(vestibular|balance) (system|organ)\\b', '\\bendolymph\\b', '\\bcupula\\b', '\\b(lateral|horizontal) canals?\\b'],
};
const hallpikeC: Concept = {
  ...custom('dix-hallpike', 'Dix-Hallpike test: debris in the posterior canal', VB,
    ['dix-hallpike', 'dix hallpike', 'hallpike test', 'bppv test', 'bppv', 'benign paroxysmal positional vertigo', 'posterior canal bppv', 'canalithiasis'],
    'kine-vestib', { mode: 'bppv', maxStep: 1 }, vbCam([-0.38, 1.1, 0.35]),
    'Debris in the right (or left) posterior canal slides with gravity as the head is moved. Sit up with the head turned 45°, then lie back quickly with the head hanging about 20°: the debris slides away from the ampulla and the person feels vertigo.',
    { tier: 'real', tierNote: `${VB_TIER} The debris is a dot placed along the measured centre line of the real canal at the textbook position for each step: a teaching drawing, not a measurement. The canals are drawn four times larger than life.`, controls: [
      ch('step', 'Position', '1', [['0', 'Sitting, head turned 45° toward the ear being tested'], ['1', 'Lying back, head hanging about 20°']], 'Moves the whole body between the two positions of the test.'),
      ch('ear', 'Ear with the debris', 'right', [['right', 'Right ear'], ['left', 'Left ear']], 'Puts the debris in the right or left posterior canal and turns the head toward that ear.'),
    ],
    predict: [
      { question: 'In the Dix-Hallpike test, how far is the head turned and how far below horizontal is it hung?', options: ['Turned 45°, hanging about 20° below horizontal', 'Turned 90°, hanging 45° below', 'Not turned, hanging 20° below'], answer: 0, explain: 'The guideline describes the head turned 45° toward the ear being tested and extended about 20° below horizontal.', setup: { step: '1' } },
      { question: 'When the debris slides away from the ampulla in the posterior canal, the person:', options: ['Feels brief vertigo with jerking eye movements', 'Feels nothing', 'Loses hearing'], answer: 0, explain: 'The moving debris bends the cupula as if the head were turning; the vertigo and nystagmus start after a delay of about 5 to 20 seconds and settle within about a minute.', setup: { step: '1' } },
    ] },
    [{ text: 'The Dix-Hallpike test turns the head 45° toward the ear being tested and moves the person quickly to lying with the neck extended about 20° below horizontal; vertigo and nystagmus begin after a delay of about 5 to 20 seconds and resolve within about 60 seconds of their start; the other ear is tested in the same way.', sourceIds: ['bhattacharyya2017'] },
      { text: 'The debris is a dot placed along the centre line of the Z-Anatomy canal at the textbook position for each step; it is a teaching drawing, not a measurement of a living ear.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bdix[- ]?hallpike\\b', '\\bhallpike\\b', '\\bbppv\\b', '\\bbenign paroxysmal positional vertigo\\b', '\\bcanalithiasis\\b'],
};
const epleyC: Concept = {
  ...custom('epley-manoeuvre', 'Epley manoeuvre: moving the debris out of the canal', VB,
    ['epley', 'epley manoeuvre', 'epley maneuver', 'canalith repositioning', 'canalith repositioning procedure', 'crp bppv'],
    'kine-vestib', { mode: 'bppv', maxStep: 4 }, vbCam([-0.4, 1.12, 0.35]),
    'The Epley manoeuvre step by step on the whole body: the head is moved through the positions so that the debris slides round the canal and out of it. Choose the step; the debris and the canal turn with the head.',
    { tier: 'real', tierNote: `${VB_TIER} The debris is a dot placed along the measured centre line of the real canal at the textbook position for each step: a teaching drawing, not a measurement. The canals are drawn four times larger than life.`, controls: [
      ch('step', 'Step', '1', [['0', 'Sit, head turned 45° toward the affected ear'], ['1', 'Lie back, head hanging about 20° (hold 20 to 30 s)'], ['2', 'Turn the head 90° to the unaffected side (hold about 20 s)'], ['3', 'Roll onto that side, head turned a further 90°, nearly face down (hold 20 to 30 s)'], ['4', 'Sit up']], 'Moves the body and head to each position; the debris follows gravity.'),
      ch('ear', 'Affected ear', 'right', [['right', 'Right ear'], ['left', 'Left ear']], 'The manoeuvre is mirrored for the left ear.'),
    ],
    predict: [
      { question: 'In step 3 of the manoeuvre the head is turned a further 90° so that it is:', options: ['Nearly face down', 'Face up', 'Turned back to the middle'], answer: 0, explain: 'After lying back and turning the head to the unaffected side, the person rolls over and the head turns a further 90°.', setup: { step: '3' } },
      { question: 'After a canalith repositioning procedure for posterior canal BPPV, does the guideline advise postural restrictions?', options: ['No, it advises against them', 'Yes, sleep upright for a week', 'Yes, avoid lying on the affected side'], answer: 0, explain: 'The guideline advises clinicians not to recommend postprocedural postural restrictions for posterior canal BPPV.', setup: { step: '4' } },
    ] },
    [{ text: 'Epley manoeuvre as set out in the guideline: sit with the head turned 45° toward the affected ear; lie back quickly with the head hanging about 20° and hold 20 to 30 seconds; turn the head 90° toward the unaffected side and hold about 20 seconds; turn it a further 90° so that it is nearly face down and hold 20 to 30 seconds; return to sitting.', sourceIds: ['bhattacharyya2017'] },
      { text: 'Clinicians should treat posterior canal BPPV with a canalith repositioning procedure and should not recommend postural restrictions afterwards.', sourceIds: ['bhattacharyya2017'] },
      { text: 'The debris is a dot placed along the centre line of the Z-Anatomy canal at the textbook position for each step; it is a teaching drawing.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bepley\\b', '\\bcanalith repositioning\\b'],
};
const hitC: Concept = {
  ...custom('head-impulse-test', 'Head impulse test: the eyes and the canals', VB,
    ['head impulse test', 'head thrust test', 'hit test vestibular', 'catch-up saccade', 'halmagyi', 'vestibular hypofunction'],
    'kine-vestib', { mode: 'hit' }, vbCam([-0.55, 1.35, 0.75], [0, 1.0, 0.25]),
    'The examiner turns the head quickly about 10° while you look at the examiner\'s nose. With working canals the eyes stay on the nose (green line); with a weak canal on the side the head is turned toward, the eyes are carried off and must jump back (red line, then green).',
    { tier: 'real', tierNote: `${VB_TIER} The eye lines are drawn from the middle of each eye and the eye position is approximate.`, controls: [
      ch('weak', 'Weak canal', 'none', [['none', 'None (normal)'], ['right', 'Right ear'], ['left', 'Left ear']], 'Makes the canal on that side weak; the lateral canal on the side the head is turned toward turns blue.'),
      ch('toward', 'Head turned toward', 'right', [['right', 'Right'], ['left', 'Left']], 'Turns the head to that side.'),
      slider('time', 'Time through the test', 40, 0, 100, '%', 'Moves from the head at the middle, through the quick turn, to the head stopped and the catch-up jump.', 5),
    ],
    predict: [
      { question: 'With a weak right canal, turning the head to the right gives:', options: ['A catch-up saccade after the turn', 'No eye movement at all', 'Eyes that stay on the nose'], answer: 0, explain: 'The weak canal gives too small a signal, so the eyes are carried with the head and jump back to the target.', setup: { weak: 'right', toward: 'right', time: 80 } },
      { question: 'How far is the head turned in the head impulse test?', options: ['About 10° from the middle, quickly', 'About 90°, slowly', 'About 45°, slowly'], answer: 0, explain: 'A small, quick, unpredictable turn tests the reflex without time for the eyes to follow by sight.', setup: { weak: 'none', time: 40 } },
    ] },
    [{ text: 'The head is turned about 10° from the middle with a high acceleration, unpredictably, while the person looks at the examiner\'s nose; a catch-up saccade after the turn is a positive result and points to a weak canal on the side the head was turned toward.', sourceIds: ['schubert2004'] },
      { text: 'Bedside head impulse test in one study: sensitivity 71% (88% for a complete loss), specificity 82%; other studies found lower sensitivity.', sourceIds: ['schubert2004'] },
      { text: 'The eye lines are a teaching drawing from the middle of each eye.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bhead (impulse|thrust) test\\b', '\\bcatch-?up saccades?\\b', '\\bhalmagyi\\b'],
};
const drainC: Concept = {
  ...custom('postural-drainage', 'Postural drainage: which position drains which lung segment', VB,
    ['postural drainage', 'chest physiotherapy positions', 'drainage positions', 'bronchial drainage', 'segmental bronchi', 'bronchial tree', 'lung segments', 'bronchopulmonary segments', 'airway clearance positioning'],
    'kine-drain', { mode: 'drain' }, { position: [-0.75, 1.55, 0.5], target: [0, 1.0, 0.05] },
    'The real bronchial tree inside the see-through chest. Choose a lung segment and a body position; the arrow along its bronchus is compared with gravity. A segment drains when its bronchus slopes downhill toward the windpipe.',
    { tier: 'real', tierNote: 'Real trachea, bronchi and lung lobes from the atlas (Z-Anatomy) carried by the thorax of the whole-body rig. The direction of each bronchus is measured on its mesh. The positions and tilts come from two teaching pages that differ in places; where a position is not given, only the measurement is shown. The lung tissue of each segment, the bed, the pillows and the percussion are not drawn.', controls: [
      ch('seg', 'Lung segment', 'r-apical', SEGMENTS.map((x) => [x.id, x.label] as [string, string]), 'Highlights that segmental bronchus (red) and its lobe.'),
      ch('pos', 'Body position', 'sit', Object.entries(POSITIONS).map(([k, v]) => [k, v.label] as [string, string]), 'Poses the whole body; the bronchus turns with it.'),
      { ...slider('tilt', 'Foot of the bed raised', 0, 0, 35, '°', 'Raises the foot of the bed (lying positions only). No head-down tilt is used here.', 5), needs: 'A lying position (it does nothing when sitting)' } as PlayControl,
    ],
    predict: [
      { question: 'For the apical segment of the right upper lobe, which position lets gravity drain it?', options: ['Sitting upright', 'Lying on the front', 'Lying on the left side'], answer: 0, explain: 'The apical bronchus runs upward from the carina; sitting up points it toward the windpipe, so gravity moves mucus out.', setup: { seg: 'r-apical', pos: 'sit' } },
      { question: 'For the anterior segment of the right upper lobe, which position is used?', options: ['Lying flat on the back', 'Lying on the front', 'Sitting upright'], answer: 0, explain: 'The anterior bronchus points forward; lying on the back makes it slope toward the windpipe.', setup: { seg: 'r-ant', pos: 'supine' } },
    ] },
    [{ text: 'Postural drainage places the person so that the bronchus of the affected segment points downhill toward the main airway; teaching pages list one position per segment, with a foot-of-bed tilt for the lower lobes and the middle lobe or lingula. The pages differ in some positions and tilts.', sourceIds: ['drainage-teaching'] },
      { text: 'Teaching pages list as reasons to avoid it, among others: coughing up blood, heart failure, recent surgery, head or spinal injury, raised pressure in the head.', sourceIds: ['drainage-teaching'] },
      { text: 'The angle of each bronchus to gravity is measured on the Z-Anatomy mesh in each pose; the angle thresholds for \'drains well\' are a teaching value, not a clinical standard.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpostural drainage\\b', '\\bdrainage positions?\\b', '\\bsegmental bronch(us|i)\\b', '\\bbronchopulmonary segments?\\b', '\\blung segments?\\b', '\\bbronchial tree\\b', '\\bdrains? (the )?(right|left|upper|middle|lower|lingula)\\b'],
};
kinesiologyPack.concepts.push(canalsC, hallpikeC, epleyC, hitC, drainC);

// ---------------------------------------------------------------------------------------------------------------------
// Stage 69: function and neuro rehabilitation: rolling and sitting up, transfers, positioning and pressure points, wheelchair
// stability and spinal cord injury levels. Sources: the international standards worksheet (ISNCSCI) for the key muscles, the
// Access Board guide to ramps for the 1 in 12 slope, a positioning page for the bed-head angle and turning schedule; the rest is
// statics on the real skeleton and a drawn chair, with teaching values said on screen.
kinesiologyPack.sources.push(
  { id: 'isncsci', citation: 'American Spinal Injury Association. International Standards for Neurological Classification of Spinal Cord Injury worksheet (motor key muscles). As printed on the Shirley Ryan AbilityLab copy: https://www.sralab.org/sites/default/files/2017-07/International_Stds_Diagram_Worksheet.pdf' },
  { id: 'accessboard-ramps', citation: 'U.S. Access Board. (n.d.). Guide to the ADA Accessibility Standards: Ramps and curb ramps (running slope 1:12 maximum; section 405). https://www.access-board.gov/files/ada/guides/ramps.pdf' },
  { id: 'alimed-positioning', citation: 'AliMed. (n.d.). Positioning to prevent pressure ulcers (30° side-lying tilt; head of bed no more than 30°; a two-hour schedule as a common starting point, to be set by the person\'s risk). https://www.alimed.com/blogs/patient-positioning/positioning-to-prevent-pressure-ulcers' },
);
const FN = 'Kinesiology · Function and rehabilitation';
const FN_TIER = 'Real bones from the atlas (Z-Anatomy) in the whole-body rig. The furniture, the carer and the wheelchair are simplified drawings. Teaching values are said on screen.';
const fnCam = (p: [number, number, number], t: [number, number, number] = [0, 0.9, 0]): Cam => ({ position: p, target: t });
const bedC: Concept = {
  ...custom('rolling-sitting-up', 'Rolling and lying to sitting: the steps from the bed to the edge', FN,
    ['rolling in bed', 'bed mobility', 'roll to side lying', 'supine to sit', 'lying to sitting', 'sitting up from lying', 'moving from lying to sitting', 'sitting up from bed', 'segmental roll', 'log roll'],
    'kine-func', { mode: 'bed' }, fnCam([-1.7, 1.4, 1.2], [0, 0.85, 0.0]),
    'Five steps from lying on the back to sitting on the edge of the bed. Choose the step and the side to roll toward; the whole skeleton moves and the bed is shown under it.',
    { tier: 'real', tierNote: FN_TIER + ' The poses are teaching poses, not measured movement.', controls: [
      ch('step', 'Step', '0', [['0', 'Lying on the back'], ['1', 'Knees bent, arm reaching across'], ['2', 'Rolled onto the side'], ['3', 'Side-lying, legs over the edge, trunk coming up'], ['4', 'Sitting on the edge of the bed']] as [string, string][], 'Moves the body to each step of the sequence.'),
      { ...ch('toward', 'Roll toward', 'left', [['left', 'The person\'s left'], ['right', 'The person\'s right']], 'Mirrors the sequence.'), needs: 'A step after the first (the first step is the same either way)' } as PlayControl,
    ],
    predict: [
      { question: 'Why are the knees bent before rolling?', options: ['The feet on the bed let the legs push or swing, and the bent top leg stops the body rolling back', 'It stretches the hamstrings', 'It is not needed'], answer: 0, explain: 'Bent knees put the feet on the bed and the bent top leg in front of the body keeps the roll going forward.', setup: { step: '2' } },
      { question: 'Which comes last in getting to sitting on the edge?', options: ['The trunk comes up as the legs go over the edge', 'The legs go over the edge before the roll', 'The head goes back'], answer: 0, explain: 'The legs lowering over the edge helps swing the pelvis round and the trunk to rise.', setup: { step: '3' } },
    ] },
    [{ text: 'Getting from lying to sitting is usually taught as a sequence: roll to the side with the head, shoulder and arm leading and the top knee bent, lower the legs over the edge and push up with the arms to sit; the sequence changes with the person\'s injury and the instructions given.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(rolling|roll) (in|over in) bed\\b', '\\bbed mobility\\b', '\\b(supine|lying) to (sit|sitting)\\b', '\\bsit(ting)? up from (lying|bed)\\b', '\\bsegmental roll\\b', '\\blog[- ]?roll\\b'],
};
const xferC: Concept = {
  ...custom('patient-transfers', 'Transfers: standing pivot and sliding board, and the load on the carer', FN,
    ['transfer from bed to chair', 'standing pivot transfer', 'stand pivot transfer', 'sliding board transfer', 'slide board transfer', 'patient transfer', 'bed to wheelchair transfer', 'manual handling transfer', 'carer back load', 'transfer technique'],
    'kine-func', { mode: 'xfer' }, fnCam([-2.9, 2.0, 2.8], [-0.1, 0.8, 0.0]),
    'The skeleton moves from the bed to a chair, either standing and turning about the feet or sliding along a board. The carer is a simplified capsule; the forces are worked out for the body mass, the carer\'s share of the weight and the distance of the load from the carer\'s spine.',
    { tier: 'real', tierNote: FN_TIER + ' The share of the weight the carer carries and the friction of the board are teaching values.', controls: [
      ch('kind', 'Transfer', 'pivot', [['pivot', 'Standing pivot'], ['board', 'Sliding board']], 'Standing pivot: stand, turn about the feet and sit. Sliding board: slide along a board at the same height.'),
      slider('phase', 'Progress', 0, 0, 100, '%', 'Moves the body from the bed to the chair.', 5),
      { ...slider('mass', 'Body mass', 70, 40, 120, 'kg', 'Changes the weight, so every force changes; the arrows keep their shape.', 5), numbersOnly: true } as PlayControl,
      { ...slider('share', 'Share of the weight carried by the carer', 30, 0, 100, '%', 'How much of the body weight the carer must support at the hardest moment.', 5), numbersOnly: true } as PlayControl,
      { ...slider('dist', 'Distance of the load from the carer\'s spine', 30, 10, 60, 'cm', 'The farther the load is held in front of the body, the greater the turning effect on the low back.', 5), numbersOnly: true } as PlayControl,
    ],
    predict: [
      { question: 'If the carer holds the same load twice as far from their spine, the turning effect on their low back is:', options: ['Doubled', 'Halved', 'The same'], answer: 0, explain: 'The turning effect is the force times its distance from the spine.', setup: { dist: 30 }, reveal: { dist: 60 } },
      { question: 'In a sliding board transfer, what sets the pull needed to slide?', options: ['The friction coefficient times the weight on the board', 'The height of the bed', 'The length of the board only'], answer: 0, explain: 'The pull is the friction coefficient times the weight resting on the board; a smooth board and the arms taking weight reduce it.', setup: { kind: 'board', phase: 50 } },
    ] },
    [{ text: 'Static equilibrium: the turning effect of a load about a point is the force times its perpendicular distance from the point; the pull to start sliding is the coefficient of friction times the weight pressing on the surface.', sourceIds: ['winter'] },
      { text: 'The share of the weight the carer carries, the friction coefficient of a board (0.2) and the positions of the seats are teaching values; the carer and the furniture are drawn, the bones are real.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(standing|stand) pivot\\b', '\\b(sliding|slide|transfer) board transfers?\\b', '\\bpatient transfers?\\b', '\\btransfers? (from|to) (the )?(bed|chair|wheelchair)\\b', '\\bbed to (chair|wheelchair)\\b', '\\bcarer.{0,20}(back|load)\\b'],
};
const posC: Concept = {
  ...custom('positioning-pressure-points', 'Positioning: pressure points and contracture', FN,
    ['pressure points', 'pressure ulcer', 'pressure injury', 'pressure sore', 'bedsore', 'bony prominences', 'positioning in bed', 'contracture prevention', 'turning schedule', 'side lying tilt', '30 degree tilt'],
    'kine-func', { mode: 'pos' }, fnCam([-1.9, 1.5, 1.3], [0, 0.85, 0.0]),
    'The bones that take the weight in each position, found on the real skeleton as the lowest bones, marked in red. Switch on the contracture option to see the joint positions that tend to stiffen when a position is never changed.',
    { tier: 'real', tierNote: FN_TIER + ' The pressure points are the bones that lie lowest in the pose; skin and padding are not drawn.', controls: [
      ch('pos', 'Position', 'supine', Object.entries({ supine: 'Lying on the back', side30: 'Lying tilted 30° to the side', side90: 'Lying fully on the side', prone: 'Lying on the front', sitting: 'Sitting upright in a chair' }) as [string, string][], 'Poses the whole body; the pressure points change.'),
      toggle('habit', 'Show the joint positions that tend to stiffen', 'Draws the shortened positions: hips and knees bent, ankles pointing down, shoulders turned in, elbows, wrists and fingers bent (lying positions).'),
    ],
    predict: [
      { question: 'Lying on the back, which bones take most of the weight?', options: ['Back of the head, shoulder blades, sacrum and heels', 'Kneecaps and hip bones', 'Elbows and knees only'], answer: 0, explain: 'These are the bones that lie lowest when lying on the back.', setup: { pos: 'supine' } },
      { question: 'What does a 30° side-lying tilt do for the sacrum and heels?', options: ['Takes the load off them', 'Puts more load on them', 'Makes no difference'], answer: 0, explain: 'Tilting moves the weight off the sacrum and heels; pillows hold the position.', setup: { pos: 'side30' } },
    ] },
    [{ text: 'A 30° side-lying tilt reduces direct pressure on the sacrum, trochanters and heels; the head of the bed is kept at or below 30° unless a condition needs more; a two-hour schedule is a common starting point and the frequency should be set by the person\'s risk.', sourceIds: ['alimed-positioning'] },
      { text: 'The pressure points are the bones that lie lowest in each pose on the Z-Anatomy skeleton; the contracture drawing shows typical shortened positions and is a teaching picture.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpressure (points?|ulcers?|injur\\w+|sores?)\\b', '\\bbed ?sores?\\b', '\\bbony prominences?\\b', '\\bcontractures? prevention\\b', '\\bprevent\\w* contractures?\\b', '\\bturning schedule\\b', '\\bpositioning (in|of the person in) bed\\b'],
};
const chairC: Concept = {
  ...custom('wheelchair-stability', 'Wheelchair: tipping, ramps and kerbs', FN,
    ['wheelchair', 'wheelchair tipping', 'wheelchair stability', 'wheelchair ramp', 'ramp slope', 'kerb', 'curb', 'wheelie', 'wheelchair propulsion', 'rear axle position', 'anti-tip'],
    'kine-func', { mode: 'chair' }, fnCam([-2.4, 1.2, 0.6], [0, 0.6, 0.1]),
    'A seated skeleton in a drawn wheelchair. The line from the centre of mass shows where the weight falls against the rear wheels; the angle at which it passes the wheels is the angle at which the chair tips. Choose a ramp or a kerb.',
    { tier: 'real', tierNote: FN_TIER + ' The chair mass (15 kg), the wheel sizes and the rolling resistance are teaching values.', controls: [
      ch('ground', 'Surface', 'ramp', [['ramp', 'Ramp'], ['kerb', 'Kerb']], 'A ramp tilts the chair; a kerb shows the force to lift a wheel over it.'),
      ch('dir', 'Direction on the ramp', 'up', [['up', 'Going up'], ['down', 'Going down']], 'Going up tips the chair back; going down tips it forward.'),
      slider('slope', 'Ramp slope', 8, 0, 35, '%', 'Rise per 100 of run; 8.3% is 1 in 12.', 1),
      { ...slider('kerb', 'Kerb height', 5, 0, 15, 'cm', 'Height of the step.', 1), needs: 'The kerb surface (choose Kerb above)' } as PlayControl,
      slider('axle', 'Rear axle position (forward is +)', 0, -5, 10, 'cm', 'Moves the rear wheels forward or back relative to the rider; forward makes the chair more stable backward and less stable forward.', 1),
      { ...slider('mass', 'Rider mass', 70, 40, 120, 'kg', 'Changes the weights and forces.', 5), numbersOnly: true } as PlayControl,
    ],
    predict: [
      { question: 'Moving the rear axle forward makes the chair:', options: ['Harder to tip backward', 'Easier to tip backward', 'No different'], answer: 0, explain: 'The line of gravity has to travel farther back before it passes the wheels.', setup: { axle: 0 }, reveal: { axle: 8 } },
      { question: 'A 5 cm kerb meets the small front casters (radius 10 cm). The force to lift them over is:', options: ['Small because the load on them is small', 'Zero', 'Large because the casters are heavy'], answer: 0, explain: 'The front casters carry a small share of the weight, so the force is modest; higher kerbs need the casters lifted.', setup: { ground: 'kerb', kerb: 5 } },
    ] },
    [{ text: 'A chair tips when the vertical line through the combined centre of mass of rider and chair passes the axis it is turning about: behind the rear wheels going up a slope, in front of the front casters going down.', sourceIds: ['winter'], status: 'illustrative' },
      { text: 'A running slope of 1 in 12 (about 8.3%) is the maximum for an accessible ramp in the United States access standard.', sourceIds: ['accessboard-ramps'] },
      { text: 'The force to lift a wheel of radius r and carrying load W over a step of height h with a level pull at the axle is W x sqrt(2rh − h²) / (r − h); the chair mass, wheel radii and rolling resistance are teaching values.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bwheelchairs?\\b', '\\bwheelie\\b', '\\b(access|wheelchair) ramps?\\b', '\\bramp slopes?\\b', '\\b(kerb|curb)s?\\b.{0,30}\\b(wheel|chair|climb|height)\\b'],
};
const sciC: Concept = {
  ...custom('sci-levels', 'Spinal cord injury: level, key muscles and what is left', FN,
    ['spinal cord injury', 'spinal cord injury level', 'sci level', 'neurological level', 'isncsci', 'asia examination', 'tetraplegia', 'paraplegia', 'quadriplegia', 'c6 injury', 'complete spinal cord injury'],
    'kine-func', { mode: 'sci' }, fnCam([-1.5, 1.45, 1.6], [0, 0.85, 0.0]),
    'Choose the level of a complete spinal cord injury. Bones above the lesion are green (still controlled by the brain), bones below are red. The key muscle of each level from the international worksheet is listed, and the right arm shows what is left.',
    { tier: 'real', tierNote: FN_TIER + ' Colours show the region of each bone; the key muscles are the ten of the international worksheet.', controls: [
      ch('level', 'Level of the injury', 'c6', SCI_LEVELS.map((x) => [x.id, x.label] as [string, string]), 'Moves the lesion; the colours and the movement shown change.'),
      ch('move', 'Right limb', 'show', [['show', 'Show the movement left at this level'], ['hide', 'Resting pose']], 'Shows the arm or leg movement that the level allows.'),
    ],
    predict: [
      { question: 'A complete injury at C6 leaves which key muscle working as the lowest one?', options: ['Wrist extensors', 'Elbow extensors', 'Finger flexors'], answer: 0, explain: 'C6 is the wrist extensors; the elbow extensors are C7 and the finger flexors C8.', setup: { level: 'c6' } },
      { question: 'At L3 the lowest key muscle that works is the:', options: ['Knee extensors', 'Hip flexors', 'Ankle dorsiflexors'], answer: 0, explain: 'L2 is the hip flexors, L3 the knee extensors, L4 the ankle dorsiflexors.', setup: { level: 'l3' } },
    ] },
    [{ text: 'The motor examination tests ten key muscles: C5 elbow flexors, C6 wrist extensors, C7 elbow extensors, C8 finger flexors, T1 little-finger abductors, L2 hip flexors, L3 knee extensors, L4 ankle dorsiflexors, L5 long toe extensors and S1 ankle plantar flexors.', sourceIds: ['isncsci'] },
      { text: 'Which bones are drawn as above or below the lesion follows the key muscle of each region; it is a teaching colouring, not a map of every muscle, and it shows a complete injury.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bspinal cord injur\\w+\\b', '\\bisncsci\\b', '\\b(tetra|para|quadri)plegia\\b', '\\bneurological level\\b', '\\bkey muscles?\\b.{0,40}\\b(spinal cord|sci)\\b', '\\bisncsci\\b.{0,30}', '\\bsci (level|lesion)s?\\b'],
};
kinesiologyPack.concepts.push(bedC, xferC, posC, chairC, sciC);

// ---------------------------------------------------------------------------------------------------------------------
// Stage 70: prosthetic gait, bracing, healing and the female pelvic floor. Sources: Berger (1992) for the prosthetic gait deviations
// and their causes, Chisari et al. (2021) for the phases of tendon healing, a Queen's University teaching page for the stages of
// fracture healing, the ICS 2019 workshop summary for the pelvic floor in pregnancy and after birth. The female pelvic floor is the
// Z-Anatomy female pelvis already in the app (the Zenodo Female Pelvic Floor Visualiser is a 347 MB Windows program, not model files).
kinesiologyPack.sources.push(
  { id: 'berger1992', citation: 'Berger, N. (1992). Analysis of amputee gait. In Atlas of limb prosthetics: Surgical, prosthetic, and rehabilitation principles (2nd ed., ch. 14). American Academy of Orthopaedic Surgeons. https://www.oandplibrary.org/alp/chap14-01.asp' },
  { id: 'chisari2021', citation: 'Chisari, E., Rehak, L., Khan, W. S., & Maffulli, N. (2021). Tendon healing is adversely affected by low-grade inflammation. Journal of Orthopaedic Surgery and Research, 16, 700. https://doi.org/10.1186/s13018-021-02811-w' },
  { id: 'queens-fracture', citation: 'Queen\'s University School of Medicine. (n.d.). Stages of fracture healing (musculoskeletal bone morphology module). https://elentra.healthsci.queensu.ca/assets/modules/msk_bonemorph_agg/66d64b9728004605842f/66d64b9728004605842f.htm' },
  { id: 'ics2019-pelvic', citation: 'International Continence Society. (2019). Workshop W19: Pre and postpartum pelvic floor muscle exercise in prevention of urinary incontinence: theory and practice (chair S. Mørkved; speakers C. Betschart Meier, S. Mørkved, S. N. Stafne, K. Bø). https://www.ics.org/Workshops/HandoutFiles/000901.pdf' },
);
const RH = 'Kinesiology · Prosthetics, orthotics and healing';
const RH_TIER = 'Real bones from the atlas (Z-Anatomy). The prosthesis, braces, tendon repair and callus are simplified drawings; teaching values are said on screen.';
const gaitProsBk = gait('gait-prosthetic-bk', 'Below-knee prosthesis: walking beside a normal walker', ['below knee prosthesis', 'below-knee prosthesis', 'transtibial prosthesis', 'transtibial amputee gait', 'bk prosthesis gait', 'prosthetic foot', 'prosthetic gait', 'amputee gait'], 'pros-bk',
  'A below-knee prosthesis (socket, pylon and foot, drawn) on the right leg beside a see-through normal walker. The drawn foot has no active ankle, so the ankle moves much less than a normal ankle.',
  { question: 'Compared with a normal ankle, how does the ankle of a below-knee prosthesis move?', options: ['Much less: it has no active ankle muscles', 'Much more', 'In the opposite direction'], answer: 0, explain: 'The foot of a prosthesis has no muscles, so push-off is not generated at the ankle and the movement through the ankle is small.', setup: { phase: 50, problem: false, view: 'side' }, reveal: { phase: 50, problem: true, view: 'side' } });
const gaitProsAkCirc = gait('gait-prosthetic-ak-circumduction', 'Above-knee prosthesis: circumduction', ['circumduction prosthesis', 'above knee prosthesis circumduction', 'transfemoral prosthesis circumduction', 'circumduction amputee gait'], 'pros-ak-circ',
  'An above-knee prosthesis (socket, knee unit, pylon and foot, drawn) swings out round the side in swing phase. It is more likely when the prosthesis is too long, the knee will not bend enough, or the person fears it will buckle.',
  { question: 'Which fault of the prosthesis can cause circumduction?', options: ['A prosthesis that is too long, or a knee that does not bend enough in swing', 'A prosthesis that is too short', 'A soft heel cushion'], answer: 0, explain: 'If the leg cannot shorten in swing the person swings it out round the side to clear the floor; the causes listed include a prosthesis too long, insufficient knee flexion from fear or friction, a manual knee lock and too much plantar flexion.', setup: { phase: 80, problem: false, view: 'back' }, reveal: { phase: 80, problem: true, view: 'back' } });
const gaitProsAkTrunk = gait('gait-prosthetic-ak-trunk-bend', 'Above-knee prosthesis: leaning over the prosthesis', ['lateral trunk bending prosthesis', 'trunk bending prosthesis', 'above knee prosthesis trunk lean', 'transfemoral lateral trunk bending', 'abducted socket'], 'pros-ak-trunk',
  'An above-knee prosthesis with the trunk leaning over it in stance. Causes listed include weak hip abductors, an abducted socket, a lateral socket wall that does not support the thigh, pain at the end of the femur or a prosthesis that is too short.',
  { question: 'Why does the trunk lean over the prosthesis in stance?', options: ['To bring the body weight over the prosthesis when the hip abductors or the socket wall cannot hold the pelvis level', 'To lengthen the step', 'To bend the knee'], answer: 0, explain: 'Leaning toward the stance side brings the line of gravity nearer the hip, so the abductors have less to do; the listed causes include weak abductors, an abducted socket and an inadequate lateral socket wall.', setup: { phase: 30, problem: false, view: 'back' }, reveal: { phase: 30, problem: true, view: 'back' } });
for (const g of [gaitProsBk, gaitProsAkCirc, gaitProsAkTrunk]) { g.theme = RH; }
gaitProsBk.patterns = ['\\b(below|trans)[- ]?(knee|tibial) (prosthe\\w+|amputee|amputation)\\b', '\\bprosthetic (gait|foot|alignment)\\b', '\\bamputee gait\\b', '\\bbk prosthe\\w+\\b'];
gaitProsAkCirc.patterns = ['\\bcircumduction\\b.{0,40}\\b(prosthe\\w+|amput\\w+)\\b', '\\b(prosthe\\w+|amput\\w+)\\b.{0,40}\\bcircumduction\\b'];
gaitProsAkTrunk.patterns = ['\\blateral trunk (bending|lean)\\b.{0,40}\\b(prosthe\\w+|amput\\w+)\\b', '\\b(prosthe\\w+|amput\\w+)\\b.{0,40}\\b(lateral )?trunk (bending|lean)\\b', '\\babducted socket\\b'];
addClaim(gaitProsBk, 'Below-knee prosthesis deviations listed: excessive knee flexion from heel strike to midstance (foot set in too much dorsiflexion, socket too far forward, stiff heel cushion), absent knee flexion (foot in plantar flexion, soft heel cushion), excessive lateral thrust at midstance (foot too far medial), and early or delayed knee flexion at toe-off; the drawn foot here is a well-aligned one with a rigid ankle.', ['berger1992']);
addClaim(gaitProsAkCirc, 'Circumduction of an above-knee prosthesis in swing: prosthesis too long, insufficient knee flexion from fear, a manual knee lock, excess friction or a tight extension aid, inadequate suspension, a socket too small, or the foot in excess plantar flexion. Vaulting (rising on the sound toes) has the same listed causes with insufficient knee friction.', ['berger1992']);
addClaim(gaitProsAkTrunk, 'Lateral trunk bending of an above-knee prosthesis, heel strike to midstance: weak hip abductors, an abducted socket, inadequate lateral socket wall support, pain on the lateral distal femur, an abducted gait or a short prosthesis.', ['berger1992']);
const pfC: Concept = {
  ...custom('pelvic-floor', 'Female pelvic floor: the muscles, contraction, pregnancy and after birth', RH,
    ['pelvic floor', 'pelvic floor muscles', 'levator ani', 'pubococcygeus', 'iliococcygeus', 'coccygeus', 'pelvic floor muscle training', 'kegel', 'pelvic floor contraction', 'pregnancy pelvic floor', 'postpartum pelvic floor', 'pelvic floor anatomy', 'urinary incontinence pelvic floor'],
    'kine-rehab', { mode: 'pf' }, { position: [0.2, 0.28, 0.4], target: [0.0, -0.02, 0.0] },
    'The real female pelvic floor from the atlas: the deep levator ani sheet and coccygeus, the superficial perineal muscles and the anal sphincter, with the bladder, urethra, vagina, uterus and rectum they hold up. Contract the floor, or see late pregnancy and after a vaginal birth.',
    { tier: 'real', tierNote: 'Female pelvis from the atlas (Z-Anatomy, CC BY-SA). The size of the lift, the larger uterus and the lower, wider floor after pregnancy and birth are teaching values.', controls: [
      ch('layer', 'Layer', 'levator', [['levator', 'Deep layer: levator ani and coccygeus'], ['perineal', 'Superficial layer: perineal muscles and anal sphincter'], ['both', 'Both layers']], 'Chooses which muscles are drawn; the organs stay.'),
      ch('state', 'State', 'normal', [['normal', 'Normal, at rest'], ['pregnant', 'Late pregnancy'], ['postpartum', 'After a vaginal birth']], 'Changes the uterus size and the position and width of the floor (teaching sizes).'),
      slider('lift', 'Contraction', 0, 0, 100, '%', 'Lifts and squeezes the floor; the drawn lift is a teaching value.', 10),
    ],
    predict: [
      { question: 'When the pelvic floor muscles contract, the floor:', options: ['Lifts and squeezes the openings', 'Drops and opens the openings', 'Does not move'], answer: 0, explain: 'The levator ani lifts the floor and the organs and closes the urethra, vagina and anus.', setup: { lift: 0 }, reveal: { lift: 100 } },
      { question: 'What happens to the floor in late pregnancy?', options: ['It carries a heavier uterus and is stretched', 'It becomes shorter and tighter', 'It does not change'], answer: 0, explain: 'The growing uterus loads the floor, which lies lower and wider; pelvic floor muscle training is offered to women before and after childbirth.', setup: { state: 'pregnant' } },
    ] },
    [{ text: 'Imaging studies find a levator ani injury in about 15 to 35% of women after a first vaginal delivery; in one MRI model the levator ani and its ligaments had not returned to their original length one year after birth; pelvic floor muscle training is an effective low-threshold treatment with no adverse effects that should be offered to child-bearing women.', sourceIds: ['ics2019-pelvic'] },
      { text: 'The muscles and organs are the Z-Anatomy female pelvis; the size of the lift on contraction, the larger uterus in pregnancy and the lower, wider floor after birth are teaching values, not measurements.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bpelvic floor\\b', '\\blevator ani\\b', '\\bpubococcygeus\\b', '\\bkegels?\\b'],
};
const braceC: Concept = {
  ...custom('three-point-bracing', 'Orthoses: the three-point forces of an ankle-foot orthosis and a knee brace', RH,
    ['ankle foot orthosis', 'afo', 'three point pressure', 'three-point pressure', 'three point bending', 'knee brace', 'orthosis forces', 'orthotic forces', 'brace forces', 'knee orthosis', 'dropped foot brace'],
    'kine-rehab', { mode: 'brace' }, { position: [-0.9, 0.45, 0.6], target: [0, 0.25, 0.05] },
    'An orthosis works with three forces in a line: the middle force is the sum of the outer two, and each outer force times its distance from the joint gives the same moment. Choose an ankle-foot orthosis or a knee brace, the moment to be resisted and how far the bands are from the joint.',
    { tier: 'real', tierNote: RH_TIER + ' The moment and the band positions are teaching values.', controls: [
      ch('brace', 'Orthosis', 'afo', [['afo', 'Ankle-foot orthosis (holds a dropped foot up)'], ['knee', 'Knee brace (controls a sideways moment at the knee)']], 'Changes the leg, the brace and the plane of the forces.'),
      slider('moment', 'Moment to be resisted at the joint', 5, 1, 20, 'N·m', 'A larger moment makes every force larger.', 1),
      slider('band', 'Distance of the bands from the joint', 25, 10, 35, 'cm', 'Moving a band farther from the joint lowers its force.', 5),
    ],
    predict: [
      { question: 'If a strap is moved twice as far from the joint (the same moment to resist), its force:', options: ['Halves', 'Doubles', 'Stays the same'], answer: 0, explain: 'The force times the distance gives the moment, so twice the distance means half the force.', setup: { band: 15 }, reveal: { band: 30 } },
      { question: 'Which of the three forces is the largest?', options: ['The middle one, the sum of the other two', 'The one nearest the joint', 'They are equal'], answer: 0, explain: 'The three forces balance: the middle force equals the sum of the outer two.', setup: { moment: 8 } },
    ] },
    [{ text: 'Three parallel forces in equilibrium: the middle force equals the sum of the outer two, and each outer force times its distance from the middle force gives the same moment (taking moments about the middle force).', sourceIds: ['neumann'], status: 'illustrative' },
      { text: 'The moment to be resisted and the band positions are teaching values; the forefoot lever is measured on the foot bones; the orthoses are drawn, the bones are real.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(ankle[- ]foot orthos[ie]s|afo)\\b', '\\bthree[- ]point (pressure|bending|force|system)s?\\b', '\\bknee (brace|orthosis)\\b', '\\borth(otic|osis) forces?\\b'],
};
const tendonC: Concept = {
  ...custom('tendon-ligament-healing', 'Tendon and ligament healing: the phases and loading', RH,
    ['tendon healing', 'ligament healing', 'phases of tendon healing', 'achilles tendon repair', 'achilles rupture rehabilitation', 'soft tissue healing', 'tendon repair loading', 'inflammatory proliferative remodelling'],
    'kine-rehab', { mode: 'tendon' }, { position: [-0.7, 0.3, -0.15], target: [0, 0.22, -0.03] },
    'A repaired Achilles tendon (drawn) on the real leg bones. Move through the weeks to see the three phases: inflammatory, proliferative and remodelling; choose how much the tendon is loaded.',
    { tier: 'real', tierNote: RH_TIER + ' The strength curve and the 6-week boundary of the proliferative phase are teaching shapes.', controls: [
      slider('week', 'Weeks since injury or repair', 3, 0, 104, 'weeks', 'Moves through the phases: inflammatory, proliferative, remodelling.', 1),
      ch('load', 'Loading', 'moderate', [['rest', 'No loading (rest)'], ['moderate', 'Moderate, controlled loading'], ['heavy', 'Heavy loading']], 'Changes the pull drawn on the repair and the advice given.'),
    ],
    predict: [
      { question: 'Which phase of tendon healing can take up to two years?', options: ['Remodelling', 'Inflammatory', 'Proliferative'], answer: 0, explain: 'The remodelling phase (maturing and cross-linking of the matrix) can take up to two years.', setup: { week: 80 } },
      { question: 'The review says that during the proliferative phase mechanical loading is:', options: ['Essential for correct healing', 'Harmful in every form', 'Unrelated to healing'], answer: 0, explain: 'It states that mechanical solicitation is essential to allow correct healing; the amount is set by the surgeon and therapist.', setup: { week: 4, load: 'moderate' } },
    ] },
    [{ text: 'Tendon healing has three phases: an inflammatory phase of about 3 to 7 days, a proliferative phase in which fibroblasts become tenoblasts and tenocytes and mechanical solicitation is essential for correct healing, and a remodelling phase that can take up to two years in which collagen cross-linking increases and the tendon\'s mechanical properties improve.', sourceIds: ['chisari2021'] },
      { text: 'The length of the proliferative phase is not given in the review (6 weeks is drawn as an illustration); the strength curve and the effect of heavy early loading are teaching statements, not data.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(tendon|ligament)s? (healing|heal|heals)\\b', '\\bphases? of (tendon|ligament|soft tissue) healing\\b', '\\bachilles tendon repair\\b'],
};
const boneC: Concept = {
  ...custom('fracture-healing', 'Fracture healing: callus, support and bone loading', RH,
    ['fracture healing', 'bone healing', 'stages of fracture healing', 'callus', 'soft callus', 'hard callus', 'fracture remodelling', 'bone remodelling', 'wolff law', 'wolffs law', 'osteoporosis bone loading', 'osteoporosis'],
    'kine-rehab', { mode: 'bone' }, { position: [-0.8, 0.3, 0.1], target: [0, 0.25, 0] },
    'A tibial shaft fracture healing over 52 weeks: haematoma, soft callus, hard callus and remodelling, with a cast, an implant or no support, and a bone drawn thinner to show osteoporosis.',
    { tier: 'real', tierNote: RH_TIER + ' The bone is drawn whole with a dark gap ring and a callus ring; callus sizes are teaching shapes.', controls: [
      slider('week', 'Weeks since the fracture', 2, 0, 52, 'weeks', 'Moves through inflammation, soft callus, hard callus and remodelling.', 1),
      ch('support', 'Support', 'cast', [['cast', 'Cast'], ['fixation', 'Fixator or implant'], ['none', 'None']], 'Draws the support and says what it does in each stage.'),
      toggle('osteo', 'Osteoporosis', 'Draws the bone with less mass (thinner and see-through).'),
    ],
    predict: [
      { question: 'Until the soft callus has hardened, an unsupported fracture can:', options: ['Angulate (bend) at the fracture', 'Not move at all', 'Heal faster'], answer: 0, explain: 'Soft callus is fibrous and cartilage tissue; the page says the fracture can still angulate unless supported by a cast, fixator or implant.', setup: { week: 4, support: 'none' } },
      { question: 'About how long does soft callus last after the fracture?', options: ['About six weeks', 'About two days', 'About two years'], answer: 0, explain: 'The teaching page gives about six weeks for soft callus and about three months for hard callus.', setup: { week: 5 } },
    ] },
    [{ text: 'Fracture healing has three stages: inflammation (haematoma, peaking at about 48 hours), repair (soft callus for about six weeks, then hard callus over about three months, converting woven to lamellar bone) and remodelling (months or years, the bone adapting to loading, Wolff\'s law); until the callus hardens the fracture can angulate unless supported.', sourceIds: ['queens-fracture'] },
      { text: 'The callus size, the dark gap ring and the thinner bone for osteoporosis are teaching drawings; no loading figures are given.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(fracture|bone) healing\\b', '\\b(soft|hard) callus\\b', '\\bwolff\\W?s law\\b', '\\bosteoporo\\w+\\b'],
};
for (const c of [braceC, tendonC, boneC]) c.theme = RH;
kinesiologyPack.concepts.push(gaitProsBk, gaitProsAkCirc, gaitProsAkTrunk, pfC, braceC, tendonC, boneC);
noteCtl('gait-prosthetic-bk', 'problem', { numbersOnly: true });
noteCtl('gait-prosthetic-ak-circumduction', 'problem', { needs: 'A phase in swing (about 60 to 100%)' });
noteCtl('gait-prosthetic-ak-trunk-bend', 'problem', { needs: 'A phase in stance (about 0 to 60%)' });

// Stage 71: taping and dry needling. Sources: AAFP summary (ankle tape loosens in about 10 minutes, little or no support by 30 minutes, and taping
// still prevented sprains), Amsterdam UMC review of tape, braces and shoes (tape restricts inversion and eversion and loosens after exercise),
// a BJSM review of 20 studies on patellar taping, a 2014 meta-analysis of kinesiology tape and pain (13 articles), the APTA Orthopaedic Section
// dry needling paper (areas of caution, depth over the lung, scope varies by state) and the South African allied health regulation on needling
// the thorax. Scope of practice differs by country.
kinesiologyPack.sources.push(
  { id: 'aafp-tape2000', citation: 'American Academy of Family Physicians. (2000). Tips from other journals: ankle taping. American Family Physician, 61(10), 3153. https://aafp.org/pubs/afp/issues/2000/0515/p3153.html' },
  { id: 'tape-braces-shoes', citation: 'Amsterdam UMC. The effect of tape, braces and shoes on ankle range of motion (review abstract). https://pure.amsterdamumc.nl/en/publications/the-effect-of-tape-braces-and-shoes-on-ankle-range-of-motion/' },
  { id: 'bjsm-patellar-taping', citation: 'British Journal of Sports Medicine. Patellar taping for patellofemoral pain: systematic review of 20 studies (abstract). https://bjsm.bmj.com/content/48/6/417' },
  { id: 'kt-meta2014', citation: 'Effect of kinesiology taping on pain in individuals with musculoskeletal injuries: systematic review and meta-analysis (2014; 13 articles). https://pubmed.ncbi.nlm.nih.gov/24875972/' },
  { id: 'apta-dn', citation: 'American Physical Therapy Association, Orthopaedic Section. Dry needling in physical therapy practice (serious adverse events). https://www.orthopt.org/uploads/Dry_Needling_in_Physical_Therapy_Practice.pdf' },
  { id: 'sa-ahpa-thorax', citation: 'Allied Health Professions Act, 1982 (Act No. 63 of 1982): regulation on dry needling of the thorax. https://source.acts.co.za/allied-health-professions-act-1982/bn121_5_1_thorax.php' },
);
const TP = 'Kinesiology · Taping and dry needling';
const ankleTape = footConcept('ankle-taping', 'Rigid ankle taping: what the strips do and how fast they loosen', ['ankle taping', 'rigid ankle tape', 'rigid tape ankle', 'ankle strapping', 'stirrup tape', 'figure of eight taping', 'heel lock taping', 'ankle tape loosens', 'taping an ankle'],
  'tape', FOOT_LAT,
  'The right ankle from the outside with rigid tape strips drawn (stirrup, figure of eight, heel lock). Push the foot into inversion and plantarflexion: the tape holds it at a limit, and the limit rises as the tape loosens with exercise. The anterior talofibular and calcaneofibular ligament lengths are measured.',
  [{ id: 'strip', label: 'Tape', kind: 'choice', default: 'none', options: [{ value: 'none', label: 'No tape' }, { value: 'stirrup', label: 'Stirrup' }, { value: 'fig8', label: 'Figure of eight' }, { value: 'lock', label: 'Heel lock' }, { value: 'all', label: 'All three' }] },
   { id: 'push', label: 'Inversion force (how far the foot is pushed)', kind: 'slider', default: 30, min: 0, max: 35, step: 1, unit: '°' },
   { id: 'minutes', label: 'Minutes of exercise since taping', kind: 'slider', default: 0, min: 0, max: 30, step: 1, unit: 'min' }],
  [{ question: 'About how long after taping and exercise does rigid ankle tape give little or no measurable support?', options: ['About 30 minutes', 'About 24 hours', 'It never loosens'], answer: 0, explain: 'A summary in American Family Physician gives about 10 minutes for the tape to loosen and about 30 minutes for little or no measurable support of the inverting ankle.', setup: { strip: 'stirrup', minutes: 0, push: 30 }, reveal: { strip: 'stirrup', minutes: 30, push: 30 } }],
  [{ text: 'Rigid ankle tape restricts inversion and eversion when it is applied but loosens significantly after standardised exercise; a summary gives about 10 minutes for the tape to loosen and 30 minutes for little or no measurable support, yet taping was still shown to prevent sprains (better joint-position sense is the suggested reason).', sourceIds: ['aafp-tape2000', 'tape-braces-shoes'] },
   { text: 'The tape limits (15° rising to 35° over 30 minutes), the strip paths and which strip backs up which ligament are teaching values; the ligament lengths are measured on the Z-Anatomy ligament models.', sourceIds: ['z-anatomy'], status: 'illustrative' }],
  ['\\b(rigid |ankle )?(ankle )?(taping|strapping)\\b[^.]{0,30}\\b(ankle|inversion|sprain)\\b', '\\b(stirrup|figure[- ]of[- ](eight|8)|heel lock)\\b[^.]{0,30}\\b(tap\\w+|strip\\w*)\\b', '\\bankle tap(e|ing)\\b', '\\btap(e|ing) (an |the |your |a )?ankles?\\b']);
ankleTape.theme = TP;
noteCtl('ankle-taping', 'minutes', { needs: 'A tape chosen (not "No tape")' });
kinesiologyPack.concepts.push(ankleTape);

const TP_TIER = 'Real bones and the atlas body (Z-Anatomy). The tape and the needle are drawn; the atlas skin is a thin shell with no fat, so depths are for this one body and are not a safe-depth rule.';
const patellaTape: Concept = {
  ...custom('patellar-taping', 'Patellar taping: tailored and untailored tape', TP,
    ['patellar taping', 'patella taping', 'mcconnell taping', 'mcconnell tape', 'patellofemoral taping', 'medial glide tape', 'patellar glide tape', 'taping the patella', 'taping for patellofemoral pain'],
    'kine-taping', { mode: 'patella' }, { position: [-0.12, 0.02, 0.3], target: [-0.01, -0.015, 0.04] },
    'The right knee bones from the front with a tape strip over the patella. Compare no tape, untailored tape and tailored tape that is adjusted to pull the patella to the inner side.',
    { tier: 'real', tierNote: TP_TIER, controls: [
      ch('taping', 'Taping', 'tailored', [['none', 'No tape'], ['untailored', 'Untailored tape (the same for everyone)'], ['tailored', 'Tailored tape (corrects glide, tilt and spin)']], 'Changes the tape drawn and the evidence stated.'),
      slider('glide', 'Medial glide drawn', 6, 0, 10, 'mm', 'Moves the patella to the inner side; the size is a teaching value.', 1),
    ],
    predict: [
      { question: 'In a review of 20 studies, which patellar tape gave an immediate large reduction in pain (moderate evidence)?', options: ['Tailored tape, adjusted to control tilt, glide and spin', 'Untailored tape', 'Neither'], answer: 0, explain: 'Tailored taping gave an immediate pain reduction with a large effect; untailored taping gave a small effect.', setup: { taping: 'untailored' }, reveal: { taping: 'tailored' } },
    ] },
    [{ text: 'A review of 20 studies found moderate evidence that tailored patellar taping (adjusted for lateral tilt, glide and spin) reduces pain immediately with a large effect and untailored taping a small one, limited evidence that tailored taping plus exercise beat exercise alone at 4 weeks, and limited evaluation beyond the immediate term.', sourceIds: ['bjsm-patellar-taping'] },
      { text: 'The size of the medial glide and the tape strip are drawings, not measurements.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(patell\\w+|mcconnell|patellofemoral) tap(e|ing)\\b', '\\btap(e|ing) (for )?(the )?(patella|patellofemoral)\\b', '\\bmedial glide\\b'],
};
noteCtl('patellar-taping', 'glide', { needs: 'Tailored tape' });
const ktC: Concept = {
  ...custom('kinesiology-tape', 'Kinesiology tape: direction, and how weak the evidence is', TP,
    ['kinesiology tape', 'kinesiology taping', 'kinesio tape', 'kinesio taping', 'elastic therapeutic tape', 'kt tape', 'facilitation taping', 'inhibition taping'],
    'kine-taping', { mode: 'kt' }, { position: [-0.7, 0.78, 0.85], target: [-0.09, 0.75, 0.05] },
    'Kinesiology tape on the skin over the quadriceps or the hamstrings, with the anchor at the origin (taught as facilitation) or at the insertion (taught as inhibition). Only the direction is drawn: the evidence for the effect on the muscle is weak.',
    { tier: 'real', tierNote: TP_TIER, controls: [
      ch('target', 'Muscle', 'quad', [['quad', 'Quadriceps (front of the thigh)'], ['ham', 'Hamstrings (back of the thigh)']], 'Moves the tape to the front or back of the thigh.'),
      ch('aim', 'Direction', 'facilitate', [['facilitate', 'Base at the origin (taught as facilitation)'], ['inhibit', 'Base at the insertion (taught as inhibition)']], 'Reverses the direction of the tape and the arrow.'),
    ],
    predict: [
      { question: 'What does a meta-analysis of 13 studies conclude about kinesiology tape for musculoskeletal pain?', options: ['It may have limited potential to reduce pain, perhaps not clinically meaningful', 'It cures musculoskeletal pain', 'It increases pain'], answer: 0, explain: 'The meta-analysis found limited potential to reduce pain, perhaps not clinically meaningful, and no benefit over the other treatments it was compared with.', setup: { aim: 'facilitate' } },
    ] },
    [{ text: 'A 2014 systematic review and meta-analysis of 13 articles (2003 to 2013) concluded that kinesiology tape may have limited potential to reduce pain in people with musculoskeletal injury, that the reduction may not be clinically meaningful, and that it gave no pain benefit beyond the treatments it was compared with.', sourceIds: ['kt-meta2014'] },
      { text: 'The taught rules for direction ("facilitation" and "inhibition") are shown only as the direction of the tape; their effect on the muscle was not checked and is not drawn.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bkinesio(logy)?[- ]?tap(e|ing)\\b', '\\bkt tape\\b', '\\belastic therapeutic tape\\b'],
};
const dnTrap: Concept = {
  ...custom('dry-needling-upper-trapezius', 'Dry needling the upper trapezius: the lung beneath', TP,
    ['dry needling upper trapezius', 'dry needling the upper trapezius', 'dry needling trapezius', 'dry needling shoulder', 'dry needling safety', 'dry needling pneumothorax', 'needling pneumothorax', 'needle depth over the lung', 'trigger point needling neck'],
    'kine-taping', { mode: 'trap' }, { position: [-0.5, 1.62, -0.55], target: [-0.07, 1.4, -0.02] },
    'The right shoulder from behind and above with the skin, the upper trapezius and the right lung beneath it. Choose where along the muscle to enter, the angle and the depth, and see how far the needle is from the lung surface along that line (measured on this atlas body).',
    { tier: 'real', tierNote: TP_TIER, controls: [
      slider('along', 'Entry point (from the neck to the shoulder tip)', 50, 0, 100, '%', 'Moves the entry point along the muscle; the lung lies under the inner part.', 10),
      slider('tilt', 'Needle tilt (forwards is positive)', 0, -40, 40, '°', 'Tilts the needle towards the back (negative) or the front of the chest (positive).', 5),
      slider('depth', 'Depth in the skin', 15, 0, 90, 'mm', 'Moves the needle tip along the line; passing the pleura punctures the lung.', 5),
    ],
    predict: [
      { question: 'Why is needling the upper trapezius at a steep angle towards the chest risky?', options: ['The needle can pass through the muscle and puncture the lung (pneumothorax)', 'It always hits the sciatic nerve', 'It cannot reach the muscle'], answer: 0, explain: 'The apex of the lung lies just under the muscle; a needle aimed at the chest wall and pushed deep can enter the pleura.', setup: { along: 30, tilt: 0, depth: 10 }, reveal: { along: 30, tilt: 30, depth: 90 } },
    ] },
    [{ text: 'Areas of increased pneumothorax risk include the upper trapezius, thoracic erector spinae, levator scapulae, the subclavicular and supraclavicular regions and the intercostal spaces; a safe needling depth over the lungs may be as shallow as 10 to 20 mm; the skin-to-lung distance depends on body build.', sourceIds: ['apta-dn'] },
      { text: 'The South African allied health regulation on needling the thorax states that penetration of the lung must be avoided and that intercostal muscles must never be needled. Scope of practice for dry needling differs by country and state.', sourceIds: ['sa-ahpa-thorax', 'apta-dn'] },
      { text: 'The skin-to-lung distance along the needle is measured on one atlas body (a thin skin shell with no fat) and is not a safe-depth rule.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bdry needl(e|es|ing)\\b[^.]{0,40}\\b(trapezius|shoulder|neck|pneumothorax|lung|thora\\w+|safety)\\b', '\\bneedling\\b[^.]{0,40}\\bpneumothorax\\b', '\\bpneumothorax\\b[^.]{0,40}\\bneedling\\b'],
};
const dnGlut: Concept = {
  ...custom('dry-needling-gluteal', 'Dry needling the gluteal region: keeping clear of the sciatic nerve', TP,
    ['dry needling gluteal', 'dry needling the gluteal region', 'dry needling glutes', 'dry needling piriformis', 'dry needling buttock', 'gluteal needling', 'needling near the sciatic nerve', 'dry needling sciatic nerve'],
    'kine-taping', { mode: 'glut' }, { position: [-0.3, 0.98, -0.65], target: [-0.07, 0.9, -0.06] },
    'The right buttock from behind with the skin, the gluteal muscles and the sciatic nerve path from the atlas. Choose where to enter and how deep, and see how close the needle comes to the nerve (measured on this atlas body).',
    { tier: 'real', tierNote: TP_TIER, controls: [
      slider('across', 'Entry point across (0 at the midline, 100 at the hip)', 60, 0, 100, '%', 'Moves the entry point from the spine to the outer hip; the nerve runs lower and nearer the midline.', 10),
      slider('down', 'Entry point down (0 high, 100 low)', 30, 0, 100, '%', 'Moves the entry point from above the greater trochanter to below it.', 10),
      slider('depth', 'Depth in the skin', 30, 0, 120, 'mm', 'Moves the needle tip straight forwards from the skin.', 10),
    ],
    predict: [
      { question: 'Moving the entry point from the upper outer buttock to the lower inner buttock brings the needle:', options: ['Closer to the sciatic nerve', 'Farther from the sciatic nerve', 'No nearer or farther'], answer: 0, explain: 'The sciatic nerve passes down through the lower inner part of the buttock, below the piriformis.', setup: { across: 80, down: 10, depth: 60 }, reveal: { across: 30, down: 70, depth: 60 } },
    ] },
    [{ text: 'Nerve injury is a recognised serious adverse event of dry needling; a sharp, electrical-type sensation distal to the needle suggests a nerve may have been contacted; needle length is chosen for the patient and the area, and practitioners must follow the standards of their own jurisdiction.', sourceIds: ['apta-dn'] },
      { text: 'The sciatic nerve path and the muscles are the Z-Anatomy atlas; the closest-approach figure is measured on this one body and is not a safe-distance rule.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bdry needl(e|es|ing)\\b[^.]{0,40}\\b(glut\\w+|buttock|piriformis|sciatic)\\b', '\\bneedl\\w+\\b[^.]{0,40}\\b(buttock|sciatic)\\b', '\\bsciatic\\b[^.]{0,40}\\bneedl\\w+\\b'],
};
for (const c of [patellaTape, ktC, dnTrap, dnGlut]) c.theme = TP;
kinesiologyPack.concepts.push(patellaTape, ktC, dnTrap, dnGlut);

// Stage 72: electrical stimulation. Sources: McMaster lecture notes on recruitment (large fibres first; reversed in voluntary movement),
// Physiopedia on the strength-duration curve (rheobase 2 to 18 mA, chronaxie below 1 ms for innervated muscle, curve shifts right with
// denervation), a 7-subject quadriceps NMES study, a review of functional electrical stimulation for gait (common fibular nerve, heel switch),
// a lecture handout on TENS (settings and mechanisms), the electrotherapy.org summary of interferential therapy and a university pain-service
// handout of TENS contraindications and precautions.
kinesiologyPack.sources.push(
  { id: 'mcmaster-recruit', citation: 'De Bruin, H. EE 3BB3 Lecture 29A: Stimulation and recruitment. McMaster University. https://www.ece.mcmaster.ca/faculty/debruin/debruin/EE%203BB3/EE%203BB3%20Lecture%2029A%20Stimulation%20Recruitment.pdf' },
  { id: 'physiopedia-sd', citation: 'Physiopedia. Strength-duration curve. https://physio-pedia.com/Strength-Duration_Curve' },
  { id: 'nmes-quad-study', citation: 'Comparison of two quadriceps neuromuscular electrical stimulation protocols in seven healthy adults (100 Hz, 450 µs against 60 Hz, 250 µs). https://pmc.ncbi.nlm.nih.gov/articles/PMC2554670' },
  { id: 'fes-gait-review', citation: 'Review of functional electrical stimulation for gait (foot drop systems, common fibular nerve, heel switch timing). Massachusetts Institute of Technology DSpace. https://dspace.mit.edu/bitstream/1721.1/114594/1/MeloReviewFESRevisedV3.pdf' },
  { id: 'tens-handout', citation: 'Electrical current to control pain (lecture handout on TENS: conventional and low-rate settings, gate control, endogenous opioids). King Saud University. https://faculty.ksu.edu.sa/sites/default/files/2-electrical_current_to_control_pain_19-20-1.pdf' },
  { id: 'electrotherapy-ift', citation: 'Electrotherapy.org. Interferential therapy. https://www.electrotherapy.org/interferential' },
  { id: 'uiowa-tens-precautions', citation: 'University of Iowa Health Care, Pain Medicine. TENS contraindications and precautions (2018). https://www.healthcare.uiowa.edu/marcom/uihc/pain_medicine/contraindication_precautions_best062018.pdf' },
);
const ES = 'Kinesiology · Electrical stimulation';
const ES_TIER = 'Drawings, with real bones where shown (Z-Anatomy). Textbook values and teaching values are said on screen; settings are for teaching, not a prescription.';
const esCam = (position: [number, number, number], target: [number, number, number]) => ({ position, target });
const SEAT = esCam([-2.3, 0.9, 0.6], [0, 0.8, 0.25]);
const recruitC: Concept = {
  ...custom('nerve-excitation', 'How electrical stimulation excites a nerve: recruitment and the action potential', ES,
    ['nerve excitation', 'electrical stimulation of nerve', 'recruitment order electrical stimulation', 'depolarisation electrical stimulation', 'which fibres fire first electrical stimulation', 'action potential electrical stimulation'],
    'kine-estim', { mode: 'recruit' }, esCam([0, -0.04, 0.55], [0, -0.04, 0]),
    'A section through the skin, fat and muscle with an electrode on the skin and a nerve bundle below it. Raise the current: large fibres near the electrode fire first, small pain fibres last. The action potential of a motor fibre is drawn beside it.',
    { tier: 'simplified', tierNote: ES_TIER, controls: [slider('amp', 'Current', 20, 0, 100, 'mA', 'Raising the current recruits more fibres: large and near ones first. A teaching scale.', 5)],
    predict: [{ question: 'As the current is raised from zero, which fibres fire first?', options: ['Large fibres close to the electrode', 'Small fibres deep in the nerve', 'All fibres at the same time'], answer: 0, explain: 'A larger diameter lowers the threshold and a shorter distance to the electrode lowers it too; so touch and motor fibres fire before small pain fibres.', setup: { amp: 0 }, reveal: { amp: 25 } }] },
    [{ text: 'With electrical stimulation large-diameter fibres tend to be recruited before small-diameter fibres (diameter changes the threshold directly and through the internodal length); in voluntary movement the order is reversed, small slow fibres first.', sourceIds: ['mcmaster-recruit'] },
     { text: 'The threshold formula, the fibre sizes and the membrane values are textbook or teaching values, not measurements.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(electrical|surface) stimulation\\b[^.]{0,50}\\b(nerve|axon|fib(re|er)s?|recruit\\w*|depolari[sz]\\w*|action potential)\\b', '\\b(nerve|axon) (excitation|depolari[sz]ation)\\b[^.]{0,40}\\b(electric\\w*|stimulat\\w*)\\b', '\\brecruitment order\\b[^.]{0,40}\\b(electric\\w*|stimulat\\w*)\\b', '\\bfib(re|er)s?\\b[^.]{0,30}\\bfire\\b[^.]{0,40}\\b(electric\\w*|stimulat\\w*)\\b'],
};
const sdC: Concept = {
  ...custom('strength-duration-curve', 'The strength-duration curve: rheobase, chronaxie and denervated muscle', ES,
    ['strength duration curve', 'strength-duration curve', 'rheobase', 'chronaxie', 'sd curve', 'denervated muscle stimulation', 'innervated denervated muscle'],
    'kine-estim', { mode: 'sd' }, SEAT,
    'The current needed to excite muscle, plotted against pulse width, for innervated, partly denervated and denervated muscle. Choose a pulse and a current: a seated quadriceps contracts only if the pulse is above the curve.',
    { tier: 'real', tierNote: ES_TIER + ' The rheobase and chronaxie of the denervated curves are teaching values.', controls: [
      ch('state', 'Muscle', 'innervated', [['innervated', 'Innervated'], ['partial', 'Partly denervated'], ['denervated', 'Denervated']], 'Changes the curve that applies to the muscle.'),
      ch('scale', 'Pulse widths shown', 'short', [['short', 'Short pulses (0 to 2 ms)'], ['long', 'Long pulses (0 to 100 ms)']], 'Changes the width of the graph so short or long pulses can be seen.'),
      slider('pw', 'Pulse width', 0.3, 0.05, 100, 'ms', 'A longer pulse needs less current, until the rheobase.', 0.05),
      slider('amp', 'Current', 12, 0, 60, 'mA', 'Above the curve the muscle contracts.', 1),
    ],
    predict: [{ question: 'Which muscle needs a much longer pulse to respond?', options: ['Denervated muscle', 'Innervated muscle', 'Both the same'], answer: 0, explain: 'In denervation the curve is shifted to the right: short pulses fail and very long pulses are needed.', setup: { state: 'innervated', pw: 0.3, amp: 12 }, reveal: { state: 'denervated', pw: 0.3, amp: 12 } }] },
    [{ text: 'Rheobase is the lowest current that excites with a pulse of indefinite length (normal about 2 to 18 mA); chronaxie is the shortest pulse that excites at twice the rheobase (below 1 ms for innervated muscle); in complete denervation the curve is steep and shifted to the right, and in partial denervation it has a kink.', sourceIds: ['physiopedia-sd'] },
     { text: 'The curve is drawn as I = rheobase x (1 + chronaxie / pulse width); the partly denervated and denervated rheobase and chronaxie values are teaching values.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bstrength[- ]duration\\b', '\\brheobase\\b', '\\bchronaxie\\b', '\\bdenervated muscle\\b[^.]{0,40}\\b(stimulat\\w*|electric\\w*|curve)\\b'],
};
const nmesC: Concept = {
  ...custom('nmes-parameters', 'Neuromuscular electrical stimulation: frequency, pulse width, ramp and fatigue', ES,
    ['neuromuscular electrical stimulation', 'nmes', 'electrical muscle stimulation', 'ems', 'quadriceps electrical stimulation', 'estim quadriceps', 'twitch summation tetanus stimulation', 'stimulation frequency tetanus', 'electrical stimulation parameters'],
    'kine-estim', { mode: 'nmes' }, SEAT,
    'A pulse train on the quadriceps. Frequency, pulse width, current, on and off times and ramp set the force: twitches sum into a fused tetanus at a high frequency, and the force falls over the contractions.',
    { tier: 'real', tierNote: ES_TIER + ' The force curve is a simple model (teaching shape).', controls: [
      slider('freq', 'Frequency', 50, 1, 100, 'Hz', 'Low: separate twitches. Higher: they fuse into a tetanus. Higher still: more fatigue.', 1),
      slider('pw', 'Pulse width', 300, 50, 500, 'µs', 'A longer pulse recruits more of the muscle at the same current.', 10),
      slider('amp', 'Current', 40, 0, 100, 'mA', 'Below the threshold nothing happens; above it more of the muscle is recruited.', 1),
      slider('on', 'On time', 3, 1, 10, 's', 'How long the contraction lasts.', 1),
      slider('off', 'Off time', 3, 0, 20, 's', 'The rest between contractions; a long rest slows the fatigue.', 1),
      slider('ramp', 'Ramp', 0.5, 0, 2, 's', 'How slowly the force rises and falls.', 0.5),
    ],
    predict: [{ question: 'At a stimulation frequency of 10 Hz compared with 50 Hz, the force is:', options: ['A series of separate twitches', 'A smooth, fused contraction', 'Zero'], answer: 0, explain: 'Each twitch has time to relax before the next pulse at a low frequency; at a higher frequency the twitches sum into a smooth tetanus.', setup: { freq: 50 }, reveal: { freq: 10 } }] },
    [{ text: 'In seven healthy adults, quadriceps stimulation at 100 Hz with 450 µs pulses and 3 s on and 3 s off gave 22% more peak torque than 60 Hz with 250 µs and 10 s on and 20 s off at the same current, which lost 31% to 50% of its torque by the tenth contraction; the authors recommended long pulses for strength and warn that the result is from healthy people.', sourceIds: ['nmes-quad-study'] },
     { text: 'The twitch time, the saturating sum of twitches, the recruitment against current and the fatigue curve are teaching values and shapes, not measurements.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bneuromuscular electrical stimulation\\b', '\\bnmes\\b', '\\belectrical muscle stimulation\\b', '\\bstimulation (parameters|frequency|pulse width)\\b', '\\btwitch\\b[^.]{0,30}\\btetanus\\b[^.]{0,30}\\bstimulat\\w*\\b'],
};
const elecC: Concept = {
  ...custom('electrode-current-density', 'Electrodes: size, spacing, fat and the depth the current reaches', ES,
    ['electrode size', 'electrode spacing', 'current density', 'electrode placement electrical stimulation', 'electrode size and spacing', 'electrode placement for stimulation', 'electrical stimulation depth'],
    'kine-estim', { mode: 'electrode' }, esCam([0, -0.12, 0.7], [0, -0.1, 0]),
    'A section through skin, fat and muscle with two electrodes. The current density is the current divided by the electrode area; the current reaches about half the spacing deep (a rule of thumb). Move the electrodes and change their size, and see whether the target is reached.',
    { tier: 'simplified', tierNote: ES_TIER + ' Current density is exact; the depth rule is a teaching drawing.', controls: [
      slider('size', 'Electrode area', 20, 4, 50, 'cm²', 'A smaller electrode gives a higher current density.', 2),
      slider('space', 'Distance between the electrodes', 10, 2, 20, 'cm', 'Farther apart reaches deeper.', 1),
      slider('fat', 'Fat thickness', 10, 0, 40, 'mm', 'Thicker fat puts the muscle deeper and carries current poorly.', 5),
      slider('amp', 'Current', 20, 5, 80, 'mA', 'More current, higher density.', 5),
      slider('target', 'Depth of the target', 30, 10, 60, 'mm', 'The nerve or motor point to reach.', 5),
    ],
    predict: [{ question: 'Halving the electrode area at the same current:', options: ['Doubles the current density', 'Halves the current density', 'Does not change it'], answer: 0, explain: 'Current density is current divided by area, so half the area doubles it.', setup: { size: 20 }, reveal: { size: 10 } }] },
    [{ text: 'Current density is the current divided by the electrode area (exact).', sourceIds: [], status: 'illustrative' },
     { text: 'The rule that the current reaches about half the distance between the electrodes, the field lines and the effect of fat are teaching drawings; real current spreads by tissue conductivity and is not computed.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\belectrode (size|spacing|placement|position)\\b', '\\bcurrent density\\b'],
};
const tensC: Concept = {
  ...custom('tens-gate-control', 'TENS: conventional and acupuncture-like, and the gate in the dorsal horn', ES,
    ['tens', 'transcutaneous electrical nerve stimulation', 'gate control theory', 'gate control of pain', 'conventional tens', 'acupuncture like tens', 'low rate tens', 'tens for pain', 'tens settings', 'pain gate'],
    'kine-estim', { mode: 'tens' }, esCam([0, 0.02, 0.95], [0, 0.02, 0]),
    'A drawing of one segment of the dorsal horn. Large touch fibres from the skin excite an inhibitory interneuron that closes the gate on the signal of small pain fibres (conventional TENS); acupuncture-like TENS acts through the midbrain and endorphins.',
    { tier: 'simplified', tierNote: ES_TIER + ' The drawing is a teaching diagram, not an anatomical model.', controls: [
      ch('tens', 'TENS', 'conventional', [['off', 'Off'], ['conventional', 'Conventional (high frequency, low intensity)'], ['acu', 'Acupuncture-like (low frequency, high intensity)']], 'Changes which pathway is lit and the pain signal reaching the brain.'),
      slider('level', 'Intensity', 50, 0, 100, '%', 'A stronger stimulus drives the pathway harder.', 10),
    ],
    predict: [{ question: 'In the gate control theory, which fibres close the gate?', options: ['Large touch fibres (A-beta)', 'Small pain fibres', 'Motor fibres'], answer: 0, explain: 'Large touch fibres excite an inhibitory interneuron that blocks the transmission of the small pain fibre signal.', setup: { tens: 'off' }, reveal: { tens: 'conventional' } }] },
    [{ text: 'Conventional TENS is given at about 80 to 120 Hz with pulses up to 150 µs at low intensity (a tingling), low-rate or acupuncture-like TENS at about 1 to 20 Hz with 150 to 400 µs pulses at high intensity (rhythmic contraction); gate control and the release of endorphins by A-delta and C fibre stimulation are listed as mechanisms.', sourceIds: ['tens-handout'] },
     { text: 'The numbers in the handout come from a table with misaligned headings (the low-rate column was inferred); the drawing of the gate and the pain signal are teaching diagrams.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\btens\\b', '\\btranscutaneous electrical nerve stimulation\\b', '\\bgate control\\b', '\\bpain gate\\b'],
};
const ifcC: Concept = {
  ...custom('interferential-current', 'Interferential current: two currents and the beat frequency', ES,
    ['interferential current', 'interferential therapy', 'ift', 'ifc', 'beat frequency', 'medium frequency current', 'interferential beat frequency', 'carrier frequency current'],
    'kine-estim', { mode: 'ifc' }, esCam([-0.25, 0.05, 0.5], [0, -0.01, 0]),
    'Four electrodes round the knee carry two medium-frequency currents that cross. Where they cross the amplitude rises and falls at the beat frequency, the difference between the two. Change the carrier and the beat.',
    { tier: 'real', tierNote: ES_TIER + ' The crossing zone is drawn where the lines between the electrodes meet.', controls: [
      slider('carrier', 'Carrier frequency', 4000, 2000, 5000, 'Hz', 'The average of the two currents.', 100),
      slider('beat', 'Beat frequency', 100, 1, 150, 'Hz', 'The difference between the two currents: the low-frequency stimulation that is intended.', 1),
    ],
    predict: [{ question: 'Two currents of 4000 Hz and 3900 Hz are crossed. What is the beat frequency?', options: ['100 Hz', '3950 Hz', '7900 Hz'], answer: 0, explain: 'The beat frequency is the difference between the two (4000 - 3900 = 100 Hz), carried on the average, 3950 Hz.', setup: { carrier: 3950, beat: 100 } }] },
    [{ text: 'Two medium-frequency currents (1 to 100 kHz) pass through the tissue and interfere to give an amplitude-modulated current, for example 4000 Hz and 3900 Hz giving a 100 Hz beat on a 3950 Hz carrier; modern machines usually offer beats of 1 to 150 Hz; the use is probably out of proportion to the evidence, with evidence for pain relief but none that the interference itself has a special effect or that it beats active exercise.', sourceIds: ['electrotherapy-ift'] },
     { text: 'The crossing zone and the electrode places are a drawing; the real current paths in the tissue are not known from it.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\binterferential\\b', '\\bifc\\b', '\\bbeat frequency\\b', '\\bmedium[- ]frequency current\\b'],
};
const fesC = gait('gait-foot-drop-fes', 'Foot drop: walking with a stimulator (functional electrical stimulation)', ['functional electrical stimulation foot drop', 'fes foot drop', 'fes for foot drop', 'foot drop stimulator', 'dropped foot stimulator', 'peroneal nerve stimulator', 'common peroneal nerve stimulation', 'odstock dropped foot stimulator', 'functional electrical stimulation walking'], 'foot-drop-fes',
  'A walker with right foot drop and a stimulator over the common fibular nerve, with a heel switch that times it: the nerve is stimulated in swing so the tibialis anterior lifts the foot. Switch the stimulator off to see the foot drop.',
  { question: 'When is the nerve stimulated in a foot drop stimulator?', options: ['In swing phase, timed by a heel switch', 'In stance phase only', 'All the time'], answer: 0, explain: 'A switch under the heel detects stance and swing; the nerve is stimulated during swing so the foot lifts and clears the floor.', setup: { phase: 80, problem: true, stim: false }, reveal: { phase: 80, problem: true, stim: true } });
fesC.theme = ES;
fesC.patterns = ['\\b(functional electrical stimulation|fes)\\b[^.]{0,40}\\b(foot ?drop|dropped foot|walking|gait|peroneal|fibular)\\b', '\\b(foot ?drop|dropped foot|peroneal|fibular nerve)\\b[^.]{0,30}\\b(stimulat\\w*|fes)\\b'];
{
  const ctl = fesC.play!.controls;
  const pc = ctl.find((x) => x.id === 'problem');
  if (pc) { pc.label = 'Foot drop present'; pc.help = 'On: the walker has foot drop. Off: it walks normally.'; }
  ctl.splice(ctl.findIndex((x) => x.id === 'problem') + 1, 0, { ...toggle('stim', 'Stimulator on', 'On: the common fibular nerve is stimulated in swing. Off: the foot drops.'), default: true });
}
addClaim(fesC, 'Foot drop stimulators usually stimulate the common fibular (peroneal) nerve to make the tibialis anterior dorsiflex the foot; a heel switch detects swing and stance so stimulation is given in swing, sometimes extended after heel strike to control foot slap; a typical biphasic pulse is of the order of 250 µs at about 60 Hz; reported gait speed gains in small studies range from about 12% to 27%, and the review notes the evidence does not clearly show stimulation beats a passive ankle-foot orthosis.', ['fes-gait-review']);
const safeC: Concept = {
  ...custom('estim-safety-zones', 'Electrical stimulation: where not to put electrodes', ES,
    ['electrical stimulation contraindications', 'tens contraindications', 'electrotherapy contraindications', 'electrotherapy precautions', 'tens precautions', 'pacemaker tens', 'carotid sinus tens', 'where not to place electrodes', 'electrical stimulation safety'],
    'kine-estim', { mode: 'safety' }, esCam([0, 0.95, 2.9], [0, 0.9, 0]),
    'The body with the places marked where electrical stimulation is avoided or needs care: the carotid sinus, across the chest, near a pacemaker, over the pregnant abdomen, over broken skin and over a deep vein thrombosis. Choose one to read why.',
    { tier: 'real', tierNote: ES_TIER + ' The zones are approximate places on the atlas body.', controls: [
      ch('zone', 'Place', 'all', [['all', 'All places'], ['carotid', 'Carotid sinus'], ['chest', 'Across the chest'], ['pacemaker', 'Pacemaker or implanted device'], ['abdomen', 'Pregnant abdomen'], ['skin', 'Broken skin'], ['dvt', 'Deep vein thrombosis']], 'Shows one place and the reason, or all of them.'),
    ],
    predict: [{ question: 'Why is TENS avoided over a pacemaker?', options: ['It has been shown to interfere with the device', 'It makes the skin burn', 'It cannot reach the heart'], answer: 0, explain: 'TENS has been shown to interfere with implanted devices and should be avoided over or close to them; a cardiologist should be consulted.', setup: { zone: 'pacemaker' } }] },
    [{ text: 'Contraindications and precautions listed for TENS include pacemakers and implanted devices (avoid over or close to them), the abdomen in pregnancy, the carotid sinus, thrombosis or thrombophlebitis, damaged skin, epilepsy (head, neck, shoulder), and the chest wall in cardiovascular disease.', sourceIds: ['uiowa-tens-precautions'] },
     { text: 'The marked zones are approximate places drawn on the atlas body for illustration.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(electrical stimulation|electrotherapy|tens|estim)\\b[^.]{0,40}\\b(contraindicat\\w*|precaution\\w*|safety|pacemaker|carotid)\\b', '\\b(pacemaker|carotid sinus)\\b[^.]{0,30}\\b(tens|stimulat\\w*|electrod\\w*)\\b', '\\bwhere not to (put|place|apply) electrodes\\b', '\\bcontraindications?\\b[^.]{0,30}\\b(electrical stimulation|electrotherapy|tens|estim)\\b', '\\belectrodes?\\b[^.]{0,30}\\bnot (be )?(placed|put|applied)\\b'],
};
for (const c of [recruitC, sdC, nmesC, elecC, tensC, ifcC, safeC]) c.theme = ES;
kinesiologyPack.concepts.push(recruitC, sdC, nmesC, elecC, tensC, ifcC, fesC, safeC);
noteCtl('gait-foot-drop-fes', 'stim', { needs: 'Foot drop present, in swing (about 60 to 100%)' });
noteCtl('gait-foot-drop-fes', 'problem', { needs: 'A phase in swing (about 60 to 100%)' });
noteCtl('strength-duration-curve', 'scale', { numbersOnly: true });
for (const [id, ctl] of [['nmes-parameters', 'amp'], ['nmes-parameters', 'on'], ['nmes-parameters', 'off'], ['electrode-current-density', 'amp'], ['electrode-current-density', 'target'], ['interferential-current', 'carrier'], ['interferential-current', 'beat']] as const) noteCtl(id, ctl, { numbersOnly: true });


// Stage 72a: iontophoresis, EMG biofeedback, quadriceps motor points and functional electrical stimulation for shoulder subluxation.
// Sources: a state hospital iontophoresis procedure (usual dose 40 mA-min, pad spacing, polarity by drug, contraindications, drugs), the Cochrane
// protocol on EMG biofeedback after stroke (what it is; earlier reviews found no clear benefit), the Brookbush Institute motor point article
// (definition, counts of points in the quadriceps), a 2015 systematic review of functional electrical stimulation for the upper arm after stroke
// and the BestBETs summary of electrical stimulation for shoulder subluxation (a 2002 meta-analysis and a 2010 trial).
kinesiologyPack.sources.push(
  { id: 'ionto-procedure', citation: 'Iontophoresis (policy and procedure 41; usual dose 40 mA-min, electrode spacing, polarity, contraindications, drugs). Connecticut Valley Hospital. https://prdext3.cga.ct.gov/ph/tfs/20190426_CVH%20Whiting%20Task%20Force/20190617_CVH%20Policies%20and%20Procedures/41%20Iontophoresis.pdf' },
  { id: 'cochrane-emg-bfb', citation: 'EMG biofeedback for the recovery of motor function after stroke (Cochrane review protocol). Cochrane Library. https://cochranelibrary.com/cdsr/doi/10.1002/14651858.CD004585' },
  { id: 'brookbush-motor', citation: 'Brookbush Institute. Motor point map. https://brookbushinstitute.com/articles/motor-point-map' },
  { id: 'fes-ue-stroke', citation: 'Vafadar, A. K., Côté, J. N., & Archambault, P. S. (2015). Effectiveness of functional electrical stimulation in improving clinical outcomes in the upper arm following stroke: A systematic review and meta-analysis. BioMed Research International. https://pmc.ncbi.nlm.nih.gov/articles/PMC4317587' },
  { id: 'bestbets-nmes-subluxation', citation: 'BestBETs. Will treatment with neuromuscular electrical stimulation reduce shoulder subluxation in adults with CVA? https://www.bestbets.org/?p=5308' },
);
const motorC: Concept = {
  ...custom('quadriceps-motor-points', 'Motor points of the quadriceps: where a pad needs the least current', ES,
    ['motor point', 'motor points', 'quadriceps motor points', 'finding the motor point', 'electrode on the motor point', 'where to place the electrodes on the quadriceps', 'motor point stimulation'],
    'kine-estim', { mode: 'motor' }, esCam([-0.75, 1.45, 0.75], [0, 0.88, 0.3]),
    'The seated thigh with motor points marked as dots: two in the rectus femoris, two in the vastus medialis, three in the vastus lateralis. Move the pad along and across the thigh: the current needed rises as it moves away from a point.',
    { tier: 'real', tierNote: ES_TIER + ' The positions of the dots are teaching positions; the counts are from a source.', controls: [
      ch('muscle', 'Muscle', 'vl', [['rf', 'Rectus femoris (front, middle)'], ['vm', 'Vastus medialis (inner, low)'], ['vl', 'Vastus lateralis (outer)']], 'Chooses which motor points are highlighted and measured.'),
      slider('along', 'Pad position along the thigh', 50, 10, 90, '% hip to knee', 'Moves the pad from near the hip to near the knee.', 5),
      slider('across', 'Pad position across the thigh', -5, -6, 6, 'cm', 'Negative: outwards; positive: towards the midline.', 1),
      slider('amp', 'Current', 20, 5, 60, 'mA', 'The muscle contracts when the current is above the amount needed at the pad.', 5),
    ],
    predict: [{ question: 'The pad is moved 4 cm away from a motor point at the same current. The muscle response:', options: ['Weakens or disappears: more current would be needed', 'Gets stronger', 'Does not change'], answer: 0, explain: 'A motor point is where the least current gives a twitch, so away from it more current is needed for the same response.', setup: { muscle: 'vl', along: 50, across: -5, amp: 20 }, reveal: { muscle: 'vl', along: 50, across: 0, amp: 20 } }] },
    [{ text: 'A motor point is the place on the skin where an electrical pulse evokes a muscle twitch with the least current; a source describes two in the rectus femoris, two in the vastus medialis and three in the vastus lateralis, positioned as distances along a line between landmarks, with the vastus lateralis varying more between people.', sourceIds: ['brookbush-motor'] },
     { text: 'The positions of the dots and the way the needed current rises with distance are teaching values, not measurements.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bmotor points?\\b', '\\b(electrode|pad)s?\\b[^.]{0,40}\\b(on|over)\\b[^.]{0,20}\\bmotor point\\b', '\\bquadriceps\\b[^.]{0,40}\\b(electrode|pad)s?\\b[^.]{0,30}\\b(place\\w*|position\\w*|put)\\b'],
};
const emgC: Concept = {
  ...custom('emg-biofeedback', 'EMG biofeedback: motor units, the surface signal and a target', ES,
    ['emg biofeedback', 'electromyographic biofeedback', 'biofeedback', 'surface emg', 'emg feedback', 'biofeedback after stroke', 'muscle biofeedback'],
    'kine-estim', { mode: 'emg' }, esCam([-1.9, 1.05, 0.65], [0, 0.95, 0.3]),
    'Motor units light in order of size as the effort rises, and a surface EMG bar rises with them toward a target line; the person hears a tone when it is reached. Make the muscle weak and see that fewer units can be recruited.',
    { tier: 'real', tierNote: ES_TIER + ' The unit thresholds, sizes and the EMG signal are teaching values.', controls: [
      slider('effort', 'Effort', 40, 0, 100, '%', 'More effort recruits more motor units: small ones first.', 5),
      toggle('weak', 'Weak muscle (after stroke)', 'On: only some of the units can be recruited, so the signal stays small even at full effort.'),
      slider('target', 'Feedback target', 30, 5, 100, '% of normal maximum', 'The red line on the bar: the tone sounds when the signal reaches it.', 5),
    ],
    predict: [{ question: 'As effort rises, which motor units are recruited first in voluntary movement?', options: ['Small units', 'Large units', 'All at once'], answer: 0, explain: 'In voluntary movement small motor units are recruited before large ones, the reverse of electrical stimulation.', setup: { effort: 0 }, reveal: { effort: 30 } }] },
    [{ text: 'Electrodes on the skin over a muscle detect its electrical activity; the signal is amplified and presented to the person as a sound or a visual display so they can learn to use spared pathways to control the muscle; earlier reviews found no clear evidence of benefit after stroke, and a guideline reported no advantage over traditional therapy.', sourceIds: ['cochrane-emg-bfb'] },
     { text: 'In voluntary movement small fibres and units are recruited before large ones, the reverse of electrical stimulation.', sourceIds: ['mcmaster-recruit'] },
     { text: 'The number of units, their thresholds and sizes, and the equal drawing of force and signal are teaching values.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(emg|electromyograph\\w*) biofeedback\\b', '\\bbiofeedback\\b[^.]{0,40}\\b(emg|muscle|stroke|motor unit\\w*)\\b', '\\bsurface emg\\b[^.]{0,40}\\b(feedback|target|tone)\\b'],
};
const ionC: Concept = {
  ...custom('iontophoresis', 'Iontophoresis: driving a drug through the skin with a current', ES,
    ['iontophoresis', 'ionto', 'dexamethasone iontophoresis', 'lidocaine iontophoresis', 'drug delivery by electric current', 'iontophoresis polarity', 'ma min dose', 'drug electrode and dispersive pad'],
    'kine-estim', { mode: 'ion' }, esCam([0, -0.08, 0.78], [0, -0.07, 0]),
    'A drug electrode and a dispersive pad on a section through skin, fat and muscle. A drug ion with the same charge as the drug electrode is pushed into the skin. Change the drug, the polarity, the current and the time, and see the dose.',
    { tier: 'simplified', tierNote: ES_TIER + ' The ion depth is a schematic; the dose arithmetic is exact.', controls: [
      ch('drug', 'Drug', 'dex', [['dex', 'Dexamethasone sodium phosphate 4% (negative ion)'], ['lido', 'Lidocaine HCl 4% (positive ion)'], ['acetic', 'Acetic acid 2% (negative ion)']], 'Sets the charge of the drug ion.'),
      ch('pol', 'Drug electrode connected as', 'neg', [['neg', 'Negative (black lead)'], ['pos', 'Positive (red lead)']], 'Like charges repel: the drug moves in only if the electrode has the same charge as the drug.'),
      slider('ma', 'Current', 4, 0.5, 5, 'mA', 'A lower current is used for a sensitive person or site.', 0.5),
      slider('min', 'Time', 10, 1, 20, 'min', 'Dose is current times time.', 1),
      slider('gap', 'Distance between the electrodes', 15, 3, 25, 'cm', 'The dispersive pad is placed at least about 15 cm (6 inches) from the drug electrode.', 1),
    ],
    predict: [{ question: 'Lidocaine is a positive ion. How should the drug electrode be connected?', options: ['Positive (red lead)', 'Negative (black lead)', 'Either: it makes no difference'], answer: 0, explain: 'Like charges repel: a positive drug electrode pushes the positive ions into the skin; a negative one would hold them in the pad.', setup: { drug: 'lido', pol: 'neg' }, reveal: { drug: 'lido', pol: 'pos' } }] },
    [{ text: 'The usual dose is 40 mA-min (10 minutes at a current of 4 mA), lower currents are used for sensitive people or sites; the dispersive pad goes over a major muscle at least 6 inches from the drug electrode, proximal to it; the leads are connected for the polarity of the drug; it is not used over broken or damaged skin, a pacemaker, sensitivity to the drug, or over the temporal or orbital regions; the drugs listed are lidocaine 4%, dexamethasone sodium phosphate 4% and acetic acid 2%.', sourceIds: ['ionto-procedure'] },
     { text: 'The charge of each drug ion (like charges repel) is standard chemistry, given here as a teaching value; the ion depth drawn is a schematic.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\biontophoresis\\b', '\\bionto\\b', '\\bdispersive (pad|electrode)\\b', '\\bmA[- ]min(ute)?s?\\b'],
};
const shFesC: Concept = {
  ...custom('fes-shoulder-subluxation', 'Shoulder subluxation after stroke: stimulating the supraspinatus and posterior deltoid', ES,
    ['shoulder subluxation after stroke', 'hemiplegic shoulder', 'fes shoulder', 'electrical stimulation shoulder subluxation', 'functional electrical stimulation shoulder', 'nmes shoulder subluxation', 'supraspinatus stimulation', 'posterior deltoid stimulation', 'glenohumeral subluxation stroke'],
    'kine-estim', { mode: 'shoulder' }, esCam([-0.12, 0.05, 0.4], [0, 0.0, -0.01]),
    'The real shoulder bones with the head of the humerus sitting low in the socket, as in a weak arm after stroke. Switch the stimulation on: pads over the supraspinatus and posterior deltoid lift the head. Compare early with late after the stroke, and during with after treatment.',
    { tier: 'real', tierNote: ES_TIER + ' The bones are real; the pads and muscles are approximate; the starting displacement is a teaching value.', controls: [
      toggle('stim', 'Stimulation on', 'On: the supraspinatus and posterior deltoid are stimulated and may lift the head.'),
      ch('timing', 'Time since the stroke', 'early', [['early', 'Early (under 6 months)'], ['late', 'Late (over 6 months)']], 'Early stimulation reduced subluxation; late stimulation showed no significant benefit.'),
      ch('after', 'Treatment', 'during', [['during', 'During treatment'], ['stopped', 'After it has stopped']], 'Most follow-up found the benefit was not kept after treatment stopped.'),
      slider('start', 'Subluxation before treatment', 10, 5, 20, 'mm', 'A teaching starting value: how far the head sits below its place.', 1),
    ],
    predict: [{ question: 'Where did stimulation of the supraspinatus and posterior deltoid reduce subluxation?', options: ['When started early after the stroke', 'Only when started after 6 months', 'In every patient equally'], answer: 0, explain: 'Early trials pooled a reduction of about 4.9 mm; the late trials showed no significant difference.', setup: { stim: true, timing: 'late' }, reveal: { stim: true, timing: 'early' } }] },
    [{ text: 'A review of 10 trials found that functional electrical stimulation of the supraspinatus and posterior deltoid reduced subluxation by about 4.9 mm (95% interval 3.3 to 6.6) in six early trials (213 people), with no significant difference in two late trials; most follow-up found the benefit was not kept; surface electrodes at about 10 to 36 Hz, at least 5 days a week for 4 to 8 weeks; it should not be used to reduce shoulder pain or improve arm function.', sourceIds: ['fes-ue-stroke'] },
     { text: 'An earlier meta-analysis of seven trials found early stimulation prevented about 6.5 mm of subluxation and late stimulation about 1.9 mm (not significant); national guidance says it should not be used on a routine basis.', sourceIds: ['bestbets-nmes-subluxation'] },
     { text: 'The pads and muscles are drawn approximately on the real bones; the starting displacement is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(functional electrical stimulation|fes|electrical stimulation|nmes)\\b[^.]{0,60}\\b(shoulder|subluxation|supraspinatus|deltoid)\\b', '\\b(shoulder|glenohumeral) subluxation\\b[^.]{0,50}\\b(stroke|stimulat\\w*|electric\\w*)\\b', '\\bhemiplegic shoulder\\b', '\\bstimulat\\w*\\b[^.]{0,30}\\b(supraspinatus|posterior deltoid)\\b'],
};
for (const c of [motorC, emgC, ionC, shFesC]) c.theme = ES;
kinesiologyPack.concepts.push(motorC, emgC, ionC, shFesC);
noteCtl('emg-biofeedback', 'target', { numbersOnly: true });
noteCtl('iontophoresis', 'drug', { needs: 'A different charge: dexamethasone and acetic acid are both negative, so only lidocaine changes the picture' });
noteCtl('fes-shoulder-subluxation', 'timing', { needs: 'Stimulation on' });
noteCtl('fes-shoulder-subluxation', 'after', { needs: 'Stimulation on and early' });


// Stage 73: physical agents. Sources: a lecture handout on therapeutic ultrasound (half-value depths at 1 and 3 MHz, near field, duty cycles,
// reflection at interfaces), the Physiopedia ultrasound page (an educational review: other half-value depths, hot spots, coupling, evidence),
// a clinic page on shortwave diathermy (frequency, capacitive and inductive heating, temperature rises, contraindications), a 2025 finite element
// simulation of low-level laser dosing, a 2005 study of quadriceps cooling in six men, a page on temperature and nerve conduction velocity,
// a 2023 trial of focused against radial shockwave for coccyx pain, hydrotherapy lecture notes and a study abstract on weight-bearing in water,
// and a study of median nerve residual latency in carpal tunnel syndrome (criteria and technique).
kinesiologyPack.sources.push(
  { id: 'ultrasound-ksu', citation: 'Therapeutic ultrasound (lecture handout; half-value thickness by tissue at 1 and 3 MHz, near field, beam non-uniformity ratio, duty cycles, reflection at interfaces). King Saud University. https://faculty.ksu.edu.sa/sites/default/files/4-therapeutic_ultrasound_2019-20-1.pdf' },
  { id: 'physiopedia-us', citation: 'Physiopedia. Therapeutic ultrasound (educational review: half-value depth, near field, hot spots, duty cycle, coupling, evidence). https://www.physio-pedia.com/Therapeutic_Ultrasound' },
  { id: 'swd-clinic', citation: 'Active Care Physiotherapy Clinic. Short wave diathermy (frequency, capacitive and inductive methods, temperature rises, contraindications). https://sites.google.com/site/activecarephysiotherapyclinic/short-wave-diathermy' },
  { id: 'pbm-simulation', citation: 'Shurrab, K. (2025). Finite element simulation of low-level laser (photobiomodulation) dosing at 660, 780 and 808 nm. Polish Journal of Medical Physics and Engineering. https://reference-global.com/article/10.2478/pjmpe-2025-0035' },
  { id: 'long-cooling', citation: 'Long, B. C., et al. (2005). Exercise and quadriceps muscle cooling time. Journal of Athletic Training. https://pmc.ncbi.nlm.nih.gov/articles/PMC1323285' },
  { id: 'ncv-temperature', citation: 'Case Western Reserve University, Applied Neural Control Laboratory. Temperature and nerve conduction velocity. https://case.edu/groups/ANCL/pages/01/01_03.htm' },
  { id: 'eswt-coccydynia', citation: 'Sah, et al. (2023). Focused and radial extracorporeal shockwave therapy for coccydynia: a randomised, double-blind, sham-controlled trial of 60 patients. https://pmc.ncbi.nlm.nih.gov/articles/PMC10186009' },
  { id: 'aquatic-notes', citation: 'Lane Community College. Aquatic physical therapy notes (weight bearing by immersion depth: C7, xiphoid, ASIS). https://media.lanecc.edu/users/howardc/PTA101/101AquaticsHandouts/101AquaticPTnotes.pdf' },
  { id: 'espa-weight-bearing', citation: 'Percentage weight-bearing during partial immersion in the hydrotherapy pool (abstract; 18 subjects). https://www.espalibrary.eu/search/855/' },
  { id: 'median-rl-study', citation: 'Median nerve residual latency in carpal tunnel syndrome (cross-sectional study of 100 healthy and 64 carpal tunnel hands; criteria and technique). https://pmc.ncbi.nlm.nih.gov/articles/PMC3906782' },
);
const PA = 'Kinesiology · Physical agents';
const PA_TIER = 'Drawings of how each agent delivers energy to tissue (the atlas has no skin or fat: layers are drawn from the thickness chosen). Teaching values are said on screen; settings are for teaching, not a prescription.';
const usdC: Concept = {
  ...custom('ultrasound-depth', 'Therapeutic ultrasound: how deep it reaches at 1 and 3 MHz', PA,
    ['therapeutic ultrasound', 'ultrasound therapy', 'ultrasound depth', 'half value depth', 'ultrasound penetration', 'ultrasound coupling gel', 'ultrasound 1 mhz 3 mhz', 'ultrasound bone reflection', 'ultrasound in physiotherapy'],
    'kine-phys', { mode: 'usd' }, esCam([0, -0.14, 0.8], [0, -0.14, 0]),
    'A transducer on skin, fat, muscle and bone. The beam fades with depth by the half-value depth of each tissue, which is longer at 1 MHz than at 3 MHz. Change the frequency, the fat, the target depth and the gel.',
    { tier: 'simplified', tierNote: PA_TIER, controls: [
      ch('freq', 'Frequency', '1', [['1', '1 MHz (deeper)'], ['3', '3 MHz (superficial)']], 'Changes the half-value depths and the curve.'),
      ch('table', 'Muscle figures from', 'pp', [['pp', 'Physiopedia (muscle 9 mm at 1 MHz)'], ['ksu', 'Lecture handout (muscle 24.6 mm at 1 MHz)']], 'The two sources give different half-value depths for muscle.'),
      slider('fat', 'Fat thickness', 10, 0, 40, 'mm', 'More fat between the transducer and the muscle weakens the beam and puts the bone deeper.', 5),
      slider('target', 'Depth of the target', 30, 5, 80, 'mm', 'Reads the intensity at this depth.', 5),
      { ...toggle('gel', 'Gel applied', 'On: gel couples the transducer to the skin. Off: an air gap reflects almost all of the beam.'), default: true },
    ],
    predict: [{ question: 'Which frequency gives more energy at a depth of 40 mm?', options: ['1 MHz', '3 MHz', 'They are the same'], answer: 0, explain: 'The half-value depth is longer at 1 MHz, so more of the beam is left at depth; 3 MHz is absorbed in the first few centimetres.', setup: { freq: '3', target: 40 }, reveal: { freq: '1', target: 40 } }] },
    [{ text: 'Half-value thickness (the depth at which the intensity falls to half) at 1 MHz and 3 MHz is 11.1 and 4 mm in skin, 50 and 16.5 mm in fat and 24.6 and 8 mm in muscle in one handout; another source gives 9 and 3 mm for muscle and about 4 cm and 2 cm on average, and warns that these averages are not universally accepted and may be much lower in practice; the reflection at the muscle to bone surface averages 35%; an air gap reflects about 99.9%.', sourceIds: ['ultrasound-ksu', 'physiopedia-us'] },
     { text: 'The source for the depths is an educational review, not a systematic review: anti-inflammatory effects were not demonstrated in the studies cited and micromassage has little hard evidence.', sourceIds: ['physiopedia-us'] },
     { text: 'The layers, the 40 mm of muscle and the beam drawn as stopping at bone are teaching drawings.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\btherapeutic ultrasound\\b', '\\bultrasound (therapy|treatment|depth|penetration|coupling)\\b', '\\bhalf[- ]value (depth|thickness)\\b', '\\bultrasound\\b[^.]{0,40}\\b(1 ?mhz|3 ?mhz|gel)\\b'],
};
const usbC: Concept = {
  ...custom('ultrasound-beam', 'The ultrasound beam: near field, hot spots and duty cycle', PA,
    ['ultrasound beam', 'near field', 'far field', 'beam non uniformity ratio', 'bnr', 'effective radiating area', 'era ultrasound', 'ultrasound duty cycle', 'pulsed ultrasound', 'continuous ultrasound', 'ultrasound hot spot'],
    'kine-phys', { mode: 'usb' }, esCam([0.3, 0.05, 1.25], [0.3, 0, 0]),
    'A side view of the beam from the transducer. The near field is uneven with hot spots; beyond it the beam spreads. The length of the near field follows from the size and the frequency. Change the size, the uniformity ratio, the intensity and the duty cycle.',
    { tier: 'simplified', tierNote: PA_TIER + ' The near field length and the spread follow exact formulas; the hot spots are drawn.', controls: [
      ch('freq', 'Frequency', '1', [['1', '1 MHz'], ['3', '3 MHz (a longer near field)']], 'A higher frequency has a shorter wavelength and a longer near field.'),
      slider('diam', 'Transducer diameter', 25, 10, 40, 'mm', 'A wider transducer has a longer near field and a narrower far field.', 5),
      slider('bnr', 'Beam non-uniformity ratio', 5, 1, 6, '', 'The highest intensity divided by the average: higher means hotter spots.', 0.5),
      slider('inten', 'Set intensity', 1, 0.1, 3, 'W/cm²', 'The average output; the hot spot is this times the ratio.', 0.1),
      ch('duty', 'Output', '100', [['100', 'Continuous (always on)'], ['50', 'Pulsed 1:1 (50% on)'], ['33', 'Pulsed 1:2 (33% on)'], ['25', 'Pulsed 1:3 (25% on)'], ['20', 'Pulsed 1:4 (20% on)'], ['10', 'Pulsed 1:9 (10% on)']], 'Changes the pulse pattern and the time-averaged intensity.'),
    ],
    predict: [{ question: 'A higher beam non-uniformity ratio at the same set intensity means:', options: ['Hotter hot spots in the beam', 'A cooler beam', 'No change in the hot spots'], answer: 0, explain: 'The ratio is the highest intensity divided by the average, so the peak is the set intensity times the ratio.', setup: { bnr: 2, inten: 1 }, reveal: { bnr: 6, inten: 1 } }] },
    [{ text: 'The near field length is the radius squared divided by the wavelength (diameter squared over four wavelengths); a 25 mm crystal at 1 MHz has a boundary at about 10 cm; hot spots in the near field can reach 12 to 15 times the set output; most applicators have a beam non-uniformity ratio of about 4 to 6; pulses are 2 ms with a 1:1 to 1:4 ratio; an intensity above about 2.5 to 3 W/cm² is too high and thermal effects need continuous output above about 0.5 W/cm².', sourceIds: ['physiopedia-us', 'ultrasound-ksu'] },
     { text: 'The number and position of the hot spots, and the stretching of the drawing across the beam, are teaching drawings.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(near|far) field\\b', '\\bbeam non[- ]?uniformity\\b', '\\bbnr\\b', '\\beffective radiating area\\b', '\\b(pulsed|continuous) (ultrasound|mode)\\b', '\\bultrasound\\b[^.]{0,40}\\b(duty cycle|hot spots?)\\b'],
};
const swdC: Concept = {
  ...custom('shortwave-diathermy', 'Shortwave diathermy: capacitive against inductive heating', PA,
    ['shortwave diathermy', 'short wave diathermy', 'swd', 'diathermy', 'capacitive diathermy', 'inductive diathermy', 'inductothermy', 'condenser field diathermy'],
    'kine-phys', { mode: 'swd' }, esCam([0, 0, 0.7], [0, 0, 0]),
    'A section through a thigh with skin, fat, muscle and bone. With two condenser plates the electric field heats fat most; with a coil the induced currents heat muscle most. Change the method, the fat and the power.',
    { tier: 'simplified', tierNote: PA_TIER, controls: [
      ch('swd', 'Method', 'cap', [['cap', 'Capacitive (condenser plates)'], ['ind', 'Inductive (coil)']], 'Changes the applicator and which tissue heats most.'),
      slider('fat', 'Fat thickness', 10, 0, 25, 'mm', 'Thicker fat means a thicker heated ring.', 5),
      slider('power', 'Power', 60, 0, 100, '%', 'More power, more heat.', 10),
    ],
    predict: [{ question: 'Which tissue heats most with condenser plates (capacitive)?', options: ['Fat, which has a low water content', 'Muscle, which has a high water content', 'Bone only'], answer: 0, explain: 'The electric field heats tissue of low water content such as fat; induced eddy currents heat tissue with a high water content such as muscle.', setup: { swd: 'ind' }, reveal: { swd: 'cap' } }] },
    [{ text: 'The shortwave frequency is usually 27.12 MHz (a wavelength of about 11 m); a condenser (capacitive) field heats low-water tissue such as fat and an inductive coil heats high-water tissue such as muscle; it can raise the subcutaneous fat by 15 °C and the muscle at 4 to 5 cm by 4 to 6 °C; the target tissue temperature is 40 to 45 °C; contraindications include metal implants, pacemakers, pregnancy, malignancy and loss of feeling; burns are the most common harm. The page gives no study results.', sourceIds: ['swd-clinic'] },
     { text: 'The split of the quoted temperature rises between the two methods and the layer thicknesses are teaching values.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(short ?wave|shortwave) diathermy\\b', '\\bdiathermy\\b', '\\bswd\\b', '\\b(capacitive|inductive)\\b[^.]{0,30}\\b(heat\\w*|diathermy|field)\\b'],
};
const pbmC: Concept = {
  ...custom('laser-photobiomodulation', 'Laser (photobiomodulation): dose, time and how it falls with depth', PA,
    ['laser therapy', 'low level laser therapy', 'lllt', 'photobiomodulation', 'laser dose', 'laser j per cm2', 'light therapy laser', 'therapeutic laser'],
    'kine-phys', { mode: 'pbm' }, esCam([0, -0.17, 0.8], [0, -0.17, 0]),
    'A laser applicator on the skin and a column of tissue. The dose falls with depth: about 11% of the energy is lost for each millimetre. Choose the wavelength, the surface dose and the power density: the time follows.',
    { tier: 'simplified', tierNote: PA_TIER + ' The loss per millimetre is from a computer simulation, not a trial.', controls: [
      ch('wl', 'Wavelength', '808', [['660', '660 nm (red)'], ['780', '780 nm (near infrared)'], ['808', '808 nm (near infrared)']], 'Changes how fast the dose falls with depth (a teaching trend).'),
      slider('dose', 'Surface dose', 4, 0.4, 10, 'J/cm²', 'The energy per area at the skin.', 0.2),
      slider('power', 'Power density', 15.6, 3, 16, 'mW/cm²', 'Dose divided by power density is the time.', 0.1),
      slider('depth', 'Depth of the target', 10, 0, 40, 'mm', 'Reads the dose at this depth.', 5),
    ],
    predict: [{ question: 'The dose at 20 mm compared with the skin is about:', options: ['A small share: most is lost on the way', 'The same', 'Higher than at the skin'], answer: 0, explain: 'About 11% is lost for each millimetre in the simulation, so little reaches 20 mm; the skin dose is not the target dose.', setup: { depth: 0 }, reveal: { depth: 20 } }] },
    [{ text: 'A finite element simulation at 660, 780 and 808 nm found about 11% of the energy lost per millimetre of tissue, effective doses of 0.38 to 9.37 J/cm², a limit of 480 s at 15.62 mW/cm² and 600 s at 3.10 mW/cm² to keep tissue at or below 40 °C, and recommended reporting dose in joules, watts, W/cm² and J/cm²; this was a computer model, not a trial in people.', sourceIds: ['pbm-simulation'] },
     { text: 'The split of the loss by wavelength, the layer thicknesses and the slice drawing are teaching values; the evidence for clinical benefit is not reviewed here.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(low[- ]level )?laser (therapy|dose|treatment)\\b', '\\blllt\\b', '\\bphotobiomodulation\\b', '\\blaser\\b[^.]{0,40}\\b(j/cm|joules?|dose|wavelength|depth)\\b'],
};
const hcC: Concept = {
  ...custom('heat-and-cold-depth', 'Heat and cold: how deep the temperature changes, and nerve conduction', PA,
    ['cryotherapy', 'ice pack', 'ice therapy', 'cold therapy', 'heat therapy', 'hot pack', 'superficial heat', 'heat and cold', 'how deep does ice cool', 'cooling depth', 'cold slows nerve conduction'],
    'kine-phys', { mode: 'hc' }, esCam([0, -0.17, 0.8], [0, -0.17, 0]),
    'A pack on the skin and a column of tissue coloured by temperature. Choose ice or heat, the time and the fat: deeper tissue changes more slowly and later. The slowing of nerve conduction with cooling is shown.',
    { tier: 'simplified', tierNote: PA_TIER + ' The curves come from a simple diffusion model; the quoted studies are small.', controls: [
      ch('agent', 'Pack', 'cold', [['cold', 'Ice pack'], ['hot', 'Hot pack']], 'Changes the surface temperature and the colours.'),
      slider('min', 'Time', 15, 1, 30, 'min', 'The temperature at depth changes slowly: longer reaches deeper.', 1),
      slider('fat', 'Fat under the pack (skinfold)', 10, 0, 40, 'mm', 'Fat conducts heat poorly, so the muscle below changes more slowly.', 5),
      slider('depth', 'Depth read', 15, 1, 50, 'mm', 'Reads the temperature at this depth.', 1),
    ],
    predict: [{ question: 'Compared with tissue 5 mm deep, muscle 30 mm deep cools:', options: ['More slowly and less', 'Faster', 'The same'], answer: 0, explain: 'Heat flows through tissue slowly, so deeper tissue changes later and by less; in a study the deeper site always cooled more slowly.', setup: { agent: 'cold', depth: 5 }, reveal: { agent: 'cold', depth: 30 } }] },
    [{ text: 'In six healthy men a 1 kg ice bag after exercise returned the rectus femoris to its pre-exercise temperature at 1 cm and 2 cm below the fat in about 7 minutes, without ice it took about 35 and 47 minutes longer, and the deeper site cooled more slowly; the skinfold was 20 to 30 mm; the result may not apply to injured muscle.', sourceIds: ['long-cooling'] },
     { text: 'Nerve conduction velocity falls by roughly 2 m/s for each degree of cooling (another study 1.7 m/s per degree of surface temperature).', sourceIds: ['ncv-temperature'] },
     { text: 'The diffusion model (a diffusivity of 1.4 x 10^-7 m²/s, a fixed surface temperature and fat as extra distance) is a teaching model.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bcryotherapy\\b', '\\b(ice|cold|hot|heat) (pack|therapy|application)s?\\b', '\\bsuperficial heat\\b', '\\bheat and cold\\b', '\\bhow deep\\b[^.]{0,30}\\b(ice|cold|heat|cool\\w*)\\b'],
};
const swvC: Concept = {
  ...custom('shockwave-therapy', 'Shockwave therapy: focused against radial', PA,
    ['shockwave therapy', 'shock wave therapy', 'eswt', 'extracorporeal shockwave', 'focused shockwave', 'radial shockwave', 'shockwave for plantar fasciitis', 'shock wave tendinopathy'],
    'kine-phys', { mode: 'swv' }, esCam([0, -0.17, 0.9], [0, -0.17, 0]),
    'An applicator on the skin and a column of tissue coloured by energy. A radial wave is strongest at the skin and fades; a focused wave is strongest at the focus, deeper in the tissue. Change the type and the focus depth.',
    { tier: 'simplified', tierNote: PA_TIER + ' The energy against depth is a drawn shape.', controls: [
      ch('type', 'Wave', 'radial', [['radial', 'Radial (strongest at the skin)'], ['focused', 'Focused (strongest at the focus)']], 'Changes the shape of the energy and the applicator.'),
      slider('focus', 'Focus depth', 40, 10, 80, 'mm', 'Where a focused wave is strongest.', 5),
      slider('target', 'Depth of the target', 30, 5, 80, 'mm', 'Reads the energy at this depth.', 5),
      slider('energy', 'Energy flux density', 0.2, 0.02, 0.6, 'mJ/mm²', 'The energy per pulse and area.', 0.02),
      slider('pulses', 'Pulses', 1500, 500, 3000, '', 'How many pulses in the session.', 100),
      slider('rate', 'Rate', 8, 1, 10, 'Hz', 'Pulses per second.', 1),
    ],
    predict: [{ question: 'Which wave has its greatest energy deep in the tissue?', options: ['Focused', 'Radial', 'Both the same'], answer: 0, explain: 'A focused wave converges on a focus at depth; a radial wave is strongest at the skin and fades.', setup: { type: 'radial', target: 40 }, reveal: { type: 'focused', focus: 40, target: 40 } }] },
    [{ text: 'A focused wave reaches its maximum energy deeper while a radial wave acts more superficially (the radial pressure is reported to reach up to 40 mm in water and the focused about twice as far); in a trial of 60 people with coccyx pain the radial wave gave better pain at 4 weeks and better disability at 16 weeks than the focused wave, and only radial beat sham for pain at 8 and 16 weeks; the mechanism is uncertain; the sample was small.', sourceIds: ['eswt-coccydynia'] },
     { text: 'The energy against depth for each wave type is a drawn shape with the stated depths.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bshock ?wave\\b', '\\beswt\\b', '\\b(focused|radial) (shock ?wave|wave)\\b'],
};
const hydC: Concept = {
  ...custom('hydrotherapy-buoyancy', 'Hydrotherapy: buoyancy, weight bearing and water pressure', PA,
    ['hydrotherapy', 'aquatic therapy', 'aquatic physiotherapy', 'pool therapy', 'buoyancy', 'hydrostatic pressure', 'weight bearing in water', 'water immersion', 'water depth weight bearing'],
    'kine-phys', { mode: 'hyd' }, esCam([2.2, 1.0, 2.6], [0, 0.85, 0]),
    'A person standing in a pool. Raise the water: buoyancy carries more of the body weight, so the legs carry less (about half at the waist, a third at the chest, a tenth at the neck). The pressure at the feet follows from the depth.',
    { tier: 'real', tierNote: PA_TIER + ' The weight at each level is from lecture notes; between the levels it is a straight line.', controls: [
      slider('level', 'Water depth', 100, 10, 150, 'cm', 'Raises the water on the body.', 5),
      slider('mass', 'Body mass', 70, 40, 120, 'kg', 'Changes the kilograms carried.', 5),
    ],
    predict: [{ question: 'Standing in water up to the chest (xiphoid), the legs carry about:', options: ['One third of body weight', 'About 90%', 'Almost none'], answer: 0, explain: 'The lecture notes give about 10% at the neck (C7), 33% at the xiphoid and 50% at the ASIS.', setup: { level: 30 }, reveal: { level: 125 } }] },
    [{ text: 'Standing weight bearing in water is about 10% at C7, 33% at the xiphoid and 50% at the ASIS; buoyancy and hydrostatic pressure are the physical properties of water; hydrostatic pressure is linked to better respiratory muscle work.', sourceIds: ['aquatic-notes'] },
     { text: 'A study of 18 people measured several immersion levels; its abstract gives only the earlier 10% figure for neck depth, so its other values were not seen.', sourceIds: ['espa-weight-bearing'] },
     { text: 'The pressure of the water (density x gravity x depth) is exact; the line between the quoted levels is a teaching assumption.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bhydrotherapy\\b', '\\baquatic (therapy|physiotherapy|physical therapy|exercise)\\b', '\\b(pool|water) (therapy|immersion|exercise)\\b', '\\bhydrostatic pressure\\b', '\\bbuoyancy\\b', '\\bweight\\b[^.]{0,40}\\b(in|under) (the )?(water|a pool)\\b', '\\bstanding in (the )?(water|a pool)\\b'],
};
const ncsC: Concept = {
  ...custom('nerve-conduction-study', 'Nerve conduction study of the median nerve: latency and velocity', PA,
    ['nerve conduction study', 'nerve conduction velocity', 'ncs', 'ncv', 'distal motor latency', 'conduction velocity', 'median nerve conduction', 'electrodiagnosis carpal tunnel', 'emg and nerve conduction'],
    'kine-phys', { mode: 'ncs' }, esCam([-1.2, 1.0, 1.3], [-0.2, 1.0, 0]),
    'The median nerve on the arm of the body, with stimulating electrodes at the wrist and elbow and a recording electrode over the muscle at the base of the thumb. The two latencies and the distance give the conduction velocity. Switch on carpal tunnel syndrome and change the skin temperature.',
    { tier: 'real', tierNote: PA_TIER + ' The distance follows the rig; the typical values are teaching values.', controls: [
      ch('site', 'Stimulate at', 'both', [['both', 'Wrist and elbow'], ['wrist', 'Wrist only (distal latency)'], ['elbow', 'Elbow only']], 'Shows the stimulating electrodes and the responses recorded from each.'),
      toggle('cts', 'Carpal tunnel syndrome', 'On: the distal motor latency lengthens (the delay is under the wrist) and the wrist is marked.'),
      slider('temp', 'Skin temperature', 33, 28, 36, '°C', 'A cold limb conducts more slowly: about 2 m/s for each degree.', 1),
    ],
    predict: [{ question: 'Carpal tunnel syndrome lengthens which measurement?', options: ['The distal motor latency under the wrist', 'The forearm conduction velocity only', 'Neither'], answer: 0, explain: 'The delay is in the segment under the wrist, so the distal latency lengthens while the velocity in the forearm is unchanged.', setup: { cts: false }, reveal: { cts: true } }] },
    [{ text: 'In a study of 100 healthy and 64 carpal tunnel hands the motor recording was over the abductor pollicis brevis with the wrist stimulus 8 cm away, skin temperature was kept at 32 to 34 °C, and carpal tunnel syndrome was defined by a sensory distal latency of 3.6 ms or more, a sensory velocity of 40 m/s or less, or a distal motor latency of 4.2 ms or more.', sourceIds: ['median-rl-study'] },
     { text: 'Conduction velocity falls by roughly 2 m/s for each degree of cooling.', sourceIds: ['ncv-temperature'] },
     { text: 'The resting latency (3.4 ms), the forearm velocity (58 m/s) and the shape of the response are teaching values; velocity is the distance divided by the difference in latency (exact).', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bnerve conduction (study|studies|velocity|test|testing)\\b', '\\bncv\\b', '\\bdistal (motor )?latency\\b', '\\bconduction velocity\\b'],
};
for (const c of [usdC, usbC, swdC, pbmC, hcC, swvC, hydC, ncsC]) c.theme = PA;
kinesiologyPack.concepts.push(usdC, usbC, swdC, pbmC, hcC, swvC, hydC, ncsC);
for (const [id, ctl] of [['ultrasound-depth', 'target'], ['ultrasound-beam', 'inten'], ['ultrasound-beam', 'duty'], ['laser-photobiomodulation', 'dose'], ['laser-photobiomodulation', 'power'], ['laser-photobiomodulation', 'depth'], ['heat-and-cold-depth', 'depth'], ['shockwave-therapy', 'target'], ['shockwave-therapy', 'energy'], ['shockwave-therapy', 'pulses'], ['shockwave-therapy', 'rate'], ['hydrotherapy-buoyancy', 'mass'], ['nerve-conduction-study', 'temp'], ['ultrasound-depth', 'table'], ['ultrasound-beam', 'bnr'], ['laser-photobiomodulation', 'wl'], ['heat-and-cold-depth', 'min'], ['nerve-conduction-study', 'cts']] as const) noteCtl(id, ctl, { numbersOnly: true });
noteCtl('shockwave-therapy', 'focus', { needs: 'Wave: focused' });

// Stage 74: neuroanatomy and lesion localisation. Real Z-Anatomy brain meshes (gyri, cerebellum, basal ganglia, brainstem, arteries, cranial
// nerves and nuclei) with labelled drawings where the atlas has nothing (the spinal cord tracts, the substantia nigra, the subthalamic nucleus).
// Sources: an open neuroscience textbook (motor map, premotor, supplementary motor and Broca areas), a stroke syndromes study guide, a university
// neurology page (middle cerebral artery), a musculoskeletal wiki (incomplete cord syndromes), a university pathways page (where the tracts cross),
// a physiotherapy page on the cranial nerves, a neurology teaching site (cerebellum and basal ganglia), an educational summary of cerebellar
// patterns and a clinical anatomy page (basal ganglia disorders).
kinesiologyPack.sources.push(
  { id: 'neuro-open-text', citation: 'Introduction to Neuroscience (open textbook): primary motor cortex and the motor homunculus, premotor cortex, supplementary motor area, frontal eye fields and Broca area. Utah Education Network. https://uen.pressbooks.pub/introneuro/?p=874' },
  { id: 'stroke-syndromes-guide', citation: 'Stroke vascular syndromes and acute assessment (physical medicine and rehabilitation study guide): anterior, middle and posterior cerebral artery and lacunar syndromes. Open Exam Prep. https://open-exam-prep.com/study-guides/abpmr-pmr/stroke-and-neuromuscular-rehabilitation/4-1-stroke-vascular-syndromes-and-assessment' },
  { id: 'case-mca', citation: 'Middle cerebral artery and anterior cerebral artery stroke (neurology teaching page; dominant and non-dominant middle cerebral artery deficits). Case Western Reserve University School of Medicine. https://case.edu/med/neurology/NR/mcaacabeta.htm' },
  { id: 'wikimsk-cord', citation: 'Incomplete cord syndromes (musculoskeletal radiology wiki: central, anterior, Brown-Sequard and posterior cord syndromes, findings and causes). WikiMSK. https://wikimsk.org/wiki/Incomplete_Cord_Syndromes' },
  { id: 'cord-pathways', citation: 'Spinal cord pathways (neuroanatomy revision page: where the corticospinal, dorsal column and spinothalamic tracts cross and what a one-sided cord lesion gives). https://www.kytdentalservices.com/dental-mcq/neuroanatomy/spinal-cord-pathways' },
  { id: 'cranial-pt-page', citation: 'The cranial nerves: origins, screening, injury risk and key disorders (physiotherapy educational page; type, exit, bedside test and lesion sign for each nerve). The Emerging PT. https://theemergingpt.beehiiv.com/p/the-cranial-nerves-origins-screening-injury-risk-and-key-disorders' },
  { id: 'litfl-cb-bg', citation: 'Neuro 101: cerebellum and basal ganglia (cerebellar zones and signs; Parkinson disease and Huntington disease). Life in the Fast Lane. https://litfl.com/neuro-101-cerebellum-and-basal-ganglia/' },
  { id: 'icna-cerebellum', citation: 'Patterns of cerebellar dysfunction (midline, hemisphere and flocculonodular signs; hemisphere signs on the same side). ICNApedia. https://icnapedia.org/wiki/_export/xhtml/neurolists/patterns_of_cerebellar_dysfunction' },
  { id: 'og-basal-ganglia', citation: 'Applied anatomy of the basal ganglia (the subthalamic nucleus in ballismus, the substantia nigra in Parkinson disease, the caudate and putamen in Huntington disease). https://oganatomy.org/projanat/neuroanat/9/clinicalanatomy.htm' },
);
const NA = 'Kinesiology · Neuroanatomy and lesion localisation';
const NA_TIER = 'Real Z-Anatomy brain meshes where shown; the territories, body-map steps, the spinal cord tracts and the substantia nigra and subthalamic nucleus are labelled drawings. A teaching view, not a diagnostic tool.';
const NA_REAL = 'Real Z-Anatomy brain meshes; the signs come from the sources on screen. A teaching view, not a diagnostic tool.';
const brainCam = (position: [number, number, number], target: [number, number, number]) => ({ position, target });
const mapC: Concept = {
  ...custom('cortex-body-map', 'Motor and sensory body maps on the cortex (the homunculus)', NA,
    ['motor homunculus', 'sensory homunculus', 'body map on the brain', 'precentral gyrus', 'postcentral gyrus', 'primary motor cortex', 'primary sensory cortex', 'motor map', 'somatotopy', 'cortical representation of the body'],
    'kine-brain', { mode: 'map' }, brainCam([-0.27, 1.8, 0.07], [-0.015, 1.65, -0.01]),
    'The real brain from above and the right. The precentral gyrus (movement) and the postcentral gyrus (feeling) each carry a map of the opposite side of the body: foot and leg at the top and the midline, then trunk, arm, hand, face and tongue down the side. Choose the part, the map and the hemisphere.',
    { tier: 'simplified', tierNote: NA_TIER, controls: [
      ch('sys', 'Map', 'motor', [['motor', 'Motor (precentral gyrus)'], ['sensory', 'Sensory (postcentral gyrus)']], 'Switches between the movement map in front of the central sulcus and the feeling map behind it.'),
      ch('part', 'Body part', 'hand', [['foot', 'Foot and leg'], ['trunk', 'Trunk and hip'], ['arm', 'Shoulder and arm'], ['hand', 'Hand and fingers'], ['face', 'Face and lips'], ['tongue', 'Tongue and swallowing']], 'Lights that part of the gyrus.'),
      ch('hemi', 'Hemisphere', 'right', [['right', 'Right hemisphere'], ['left', 'Left hemisphere']], 'Each hemisphere serves the opposite side of the body.'),
    ],
    predict: [{ question: 'A stroke high on the inner (medial) surface of the right hemisphere weakens which part of the body?', options: ['The left leg', 'The left face', 'The right leg'], answer: 0, explain: 'The foot and leg lie at the top of the gyrus, tucked into the midline fissure, and each hemisphere serves the opposite side.', setup: { sys: 'motor', part: 'hand', hemi: 'right' }, reveal: { sys: 'motor', part: 'foot', hemi: 'right' } }],
    presets: [{ when: '\\b(leg|foot|toes?)\\b', values: { part: 'foot' } }, { when: '\\b(face|lips?|mouth)\\b', values: { part: 'face' } }, { when: '\\b(tongue|swallow\\w*)\\b', values: { part: 'tongue' } }, { when: '\\b(hand|fingers?)\\b', values: { part: 'hand' } }, { when: '\\bsensory|postcentral|feeling\\b', values: { sys: 'sensory' } }] },
    [{ text: 'The motor cortex holds an ordered body map (the homunculus): the face is most lateral on the precentral gyrus and, moving medially, the map runs through hand, arm, shoulder, trunk and hip, with the leg and toes in the medial longitudinal fissure; each side of the brain controls the opposite side of the body.', sourceIds: ['neuro-open-text'] },
     { text: 'The primary motor cortex is Brodmann area 4 on the precentral gyrus; the sensory map lies on the postcentral gyrus just behind it.', sourceIds: ['neuro-open-text', 'z-anatomy'] },
     { text: 'The gyri are real; the size of each part along the gyrus is drawn at equal steps of its length (the hand and face large) and is not measured.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(motor|sensory) homunculus\\b', '\\bhomunculus\\b', '\\bprecentral gyrus\\b', '\\bpostcentral gyrus\\b', '\\b(primary )?(motor|sensory) cortex\\b', '\\bsomatotop\\w*\\b', '\\bbody map\\b[^.]{0,30}\\b(brain|cortex)\\b', '\\b(which|what) (part|area) of the (brain|cortex)\\b[^.]{0,40}\\b(controls?|moves?|feel\\w*)\\b'],
};
const areasC: Concept = {
  ...custom('cortical-areas', 'Cortical areas: lobes, premotor, supplementary motor, Broca and Wernicke', NA,
    ['lobes of the brain', 'frontal lobe', 'parietal lobe', 'temporal lobe', 'occipital lobe', 'premotor cortex', 'supplementary motor area', 'broca area', 'wernicke area', 'aphasia', 'language areas', 'neglect', 'visual cortex'],
    'kine-brain', { mode: 'areas' }, brainCam([0.36, 1.78, 0.06], [0.01, 1.64, -0.01]),
    'The real cortex from the side. Choose a lobe or a named area to light it, and the hemisphere. Language areas are usually on the left. The text gives what the area does and what a lesion there gives.',
    { tier: 'simplified', tierNote: NA_TIER, controls: [
      ch('area', 'Area', 'broca', [['lobes', 'The four lobes and the limbic lobe'], ['motor', 'Primary motor cortex'], ['premotor', 'Premotor cortex'], ['sma', 'Supplementary motor area'], ['sensory', 'Primary sensory cortex'], ['broca', "Broca's area (speech output)"], ['wernicke', "Wernicke's area (understanding)"], ['parietal', 'Parietal association cortex'], ['visual', 'Visual cortex'], ['auditory', 'Auditory cortex']], 'Lights the area and gives what it does and what a lesion there gives.'),
      ch('hemi', 'Hemisphere', 'left', [['left', 'Left hemisphere'], ['right', 'Right hemisphere'], ['both', 'Both hemispheres']], 'Shows one or both hemispheres.'),
    ],
    predict: [{ question: 'A person with a stroke in the left inferior frontal gyrus has slow, effortful speech but understands you. Which area is involved?', options: ["Broca's area", "Wernicke's area", 'The visual cortex'], answer: 0, explain: "Broca's area (areas 44 and 45) produces language, so damage gives a non-fluent aphasia with understanding largely kept.", setup: { area: 'lobes', hemi: 'left' }, reveal: { area: 'broca', hemi: 'left' } }],
    presets: [{ when: '\\bbroca\\w*|non-?fluent\\b', values: { area: 'broca', hemi: 'left' } }, { when: '\\bwernicke\\w*|fluent aphasia\\b', values: { area: 'wernicke', hemi: 'left' } }, { when: '\\bpremotor\\b', values: { area: 'premotor' } }, { when: '\\bsupplementary motor\\b', values: { area: 'sma' } }, { when: '\\b(neglect|parietal)\\b', values: { area: 'parietal', hemi: 'right' } }, { when: '\\b(visual|occipital|hemianopi\\w+)\\b', values: { area: 'visual' } }, { when: '\\b(lobes?)\\b', values: { area: 'lobes' } }] },
    [{ text: 'The premotor cortex (areas 6 and 8) plans and guides movement, the supplementary motor area on the medial frontal lobe is linked to voluntary movement, steadying the body and using both hands together, and Broca area (areas 44 and 45, usually on the left) produces language.', sourceIds: ['neuro-open-text'] },
     { text: 'A left-hemisphere middle cerebral artery stroke can give non-fluent (Broca) or fluent (Wernicke) aphasia; the same stroke in the non-language hemisphere gives neglect of the opposite side and trouble with drawing and dressing; a posterior cerebral artery stroke gives loss of the opposite half of the visual field with the centre often spared.', sourceIds: ['stroke-syndromes-guide', 'case-mca'] },
     { text: 'Premotor, supplementary motor and Wernicke areas are marked on the part of the real gyri where they usually lie (the back half); the atlas does not mark the areas themselves.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(broca|wernicke)\\w*\\b', '\\baphasia\\b', '\\bpremotor (cortex|area)\\b', '\\bsupplementary motor area\\b', '\\blobes? of the (brain|cerebral|cortex)\\b', '\\b(frontal|parietal|temporal|occipital) lobe\\b', '\\bvisual cortex\\b', '\\bhemispatial neglect\\b'],
};
const strokeC: Concept = {
  ...custom('stroke-by-artery', 'Stroke by artery: anterior, middle and posterior cerebral territories', NA,
    ['stroke by artery', 'cerebral artery stroke', 'middle cerebral artery stroke', 'anterior cerebral artery stroke', 'posterior cerebral artery stroke', 'stroke territories', 'vascular territories of the brain', 'lacunar stroke', 'internal capsule stroke', 'which artery causes weakness'],
    'kine-brain', { mode: 'stroke' }, brainCam([-0.38, 1.76, 0.07], [-0.01, 1.63, -0.01]),
    'The real brain and its arteries. Choose the blocked vessel and the side: the territory it supplies is painted on the cortex and the text gives the deficit on the opposite side of the body. Two small deep strokes (the internal capsule and the thalamus) are included.',
    { tier: 'simplified', tierNote: NA_TIER, controls: [
      ch('vessel', 'Blocked vessel', 'mca', [['aca', 'Anterior cerebral artery'], ['mca', 'Middle cerebral artery'], ['pca', 'Posterior cerebral artery'], ['motor', 'Internal capsule (pure motor)'], ['sensory', 'Thalamus (pure sensory)']], 'Paints the territory and gives the deficit.'),
      ch('hemi', 'Side of the brain', 'right', [['right', 'Right hemisphere'], ['left', 'Left hemisphere']], 'Each hemisphere serves the opposite side of the body; the left is usually the language hemisphere.'),
      { ...toggle('arteries', 'Show the arteries', 'On: the real branches of the chosen vessel are drawn in red and the others in dark red.'), default: true },
    ],
    predict: [{ question: 'A person has weakness of the left leg more than the left arm and face, and has lost drive. Which vessel is blocked?', options: ['The right anterior cerebral artery', 'The right middle cerebral artery', 'The right posterior cerebral artery'], answer: 0, explain: 'The anterior cerebral artery supplies the medial strip where the leg is mapped, so the leg is weaker than the arm and face; loss of drive (abulia) is also described.', setup: { vessel: 'mca', hemi: 'right' }, reveal: { vessel: 'aca', hemi: 'right' } }],
    presets: [{ when: '\\b(anterior cerebral|aca)\\b', values: { vessel: 'aca' } }, { when: '\\b(middle cerebral|mca)\\b', values: { vessel: 'mca' } }, { when: '\\b(posterior cerebral|pca|hemianopi\\w+)\\b', values: { vessel: 'pca' } }, { when: '\\b(lacunar|internal capsule|pure motor)\\b', values: { vessel: 'motor' } }, { when: '\\bpure sensory|thalam\\w+\\b', values: { vessel: 'sensory' } }, { when: '\\bleft\\b', values: { hemi: 'left' } }] },
    [{ text: 'Anterior cerebral artery stroke gives opposite leg weakness greater than arm and face (with loss of drive, loss of bladder control, gait apraxia and a grasp reflex); middle cerebral artery stroke gives opposite face and arm weakness greater than leg, aphasia on the language side and neglect on the other side; posterior cerebral artery stroke gives an opposite homonymous hemianopia with the centre often spared.', sourceIds: ['stroke-syndromes-guide', 'case-mca'] },
     { text: 'A small stroke in the posterior limb of the internal capsule gives equal weakness of the opposite face, arm and leg without loss of feeling; a small thalamic stroke gives pure loss of feeling.', sourceIds: ['stroke-syndromes-guide'] },
     { text: 'The arteries and gyri are real; the territories are the standard map painted by position (the medial and upper strip, the side, the occipital lobe and the underside of the temporal lobe) and vary between people.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(anterior|middle|posterior) cerebral artery\\b', '\\b(aca|mca|pca) (stroke|infarct\\w*|territor\\w+)\\b', '\\bstroke (by|in) (the )?(artery|territor\\w+)\\b', '\\bvascular territor\\w+\\b', '\\blacunar\\b', '\\bcerebral artery (stroke|occlusion|infarct\\w*)\\b', '\\bwhich (cerebral )?artery\\b[^.]{0,40}\\b(brain|cortex|leg|arm|face)\\b', '\\bartery supplies?\\b[^.]{0,40}\\b(brain|cortex)\\b'],
};
const tractC: Concept = {
  ...custom('spinal-tracts-crossing', 'Spinal tracts and where they cross', NA,
    ['spinal tracts', 'where the tracts cross', 'decussation', 'corticospinal tract', 'dorsal column', 'spinothalamic tract', 'pyramidal decussation', 'medial lemniscus', 'ascending and descending tracts', 'side of weakness and sensory loss'],
    'kine-brain', { mode: 'tracts' }, brainCam([0.95, 1.05, 4.7], [0.95, 1.05, 0]),
    'A drawing of the three main pathways from the cortex to the limb, each shown for the side of the body it serves: movement (blue), position and vibration (green), pain and temperature (red). Place a lesion in one side of the brain or one half of the cord and see which side of the body loses what.',
    { tier: 'simplified', tierNote: 'A labelled teaching drawing (the atlas has no spinal cord model): the levels and the crossings are positioned to teach the sides, not to scale. A teaching view, not a diagnostic tool.', controls: [
      ch('where', 'Lesion in', 'cord', [['brain', 'The brain (above the crossing in the medulla)'], ['cord', 'The cord (one half)']], 'Moves the lesion up into the brain or down into the cord.'),
      ch('side', 'Side of the lesion', 'right', [['right', 'Right side'], ['left', 'Left side']], 'The right or left half of the brain or of the cord.'),
    ],
    predict: [{ question: 'A knife wound cuts the right half of the cord. Which side loses pain and temperature below the cut?', options: ['The left side', 'The right side', 'Both sides'], answer: 0, explain: 'Pain and temperature fibres cross within a segment or two of entering the cord, so the right half carries the left side\'s pain and temperature; movement and position are lost on the right.', setup: { where: 'brain', side: 'right' }, reveal: { where: 'cord', side: 'right' } }],
    presets: [{ when: '\\b(brain|cortex|capsule|stroke)\\b', values: { where: 'brain' } }, { when: '\\b(cord|spinal|knife|hemisection)\\b', values: { where: 'cord' } }, { when: '\\bleft\\b', values: { side: 'left' } }] },
    [{ text: 'The lateral corticospinal tract (voluntary movement) crosses in the medullary pyramids; the dorsal column and medial lemniscus pathway (vibration, position, fine touch) crosses in the medulla after relaying in the gracile and cuneate nuclei; the spinothalamic tract (pain, temperature, crude touch) crosses within one or two segments of entering the cord.', sourceIds: ['cord-pathways'] },
     { text: 'A one-sided lesion in the cord gives weakness and loss of vibration and position on the same side, and loss of pain and temperature on the opposite side starting one or two levels below the lesion.', sourceIds: ['cord-pathways', 'wikimsk-cord'] },
     { text: 'The levels, tubes and crossings are a drawing positioned to show the sides, not a map of the real fibres.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\b(corticospinal|spinothalamic|pyramidal) tract\\b', '\\bdorsal column\\b', '\\bmedial lemniscus\\b', '\\bdecussat\\w+\\b', '\\b(ascending|descending) (spinal )?tracts?\\b', '\\bspinal tracts?\\b', '\\bwhere (do |does )?(the )?tracts? cross\\b', '\\b(pain|temperature|vibration|proprioception|position sense)\\b[^.]{0,40}\\bcross\\w*\\b'],
};
const cordC: Concept = {
  ...custom('incomplete-cord-syndromes', 'Incomplete spinal cord syndromes: Brown-Séquard, central, anterior and posterior', NA,
    ['brown sequard syndrome', 'central cord syndrome', 'anterior cord syndrome', 'posterior cord syndrome', 'incomplete spinal cord injury', 'spinal cord syndromes', 'hemisection of the cord', 'cord lesion patterns', 'spinal cord cross section'],
    'kine-brain', { mode: 'cord' }, brainCam([0, 0.65, 2.8], [0, 0.65, 0]),
    'A cross-section of the spinal cord (a labelled drawing) with the tract areas coloured: corticospinal (blue), dorsal columns (green) and spinothalamic (red). The darkened shape is the lesion. Three figures show what is lost: movement, pain and temperature, and position and vibration.',
    { tier: 'simplified', tierNote: 'A labelled teaching drawing (the atlas has no spinal cord model); the strength of the tint is a drawing, not a measurement. A teaching view, not a diagnostic tool.', controls: [
      ch('syn', 'Syndrome', 'bs', [['bs', 'Brown-Séquard (one half)'], ['central', 'Central cord'], ['anterior', 'Anterior cord'], ['posterior', 'Posterior cord'], ['complete', 'Complete lesion']], 'Changes the part of the cord injured and the figures.'),
      ch('side', 'Side of the lesion', 'right', [['right', 'Right side'], ['left', 'Left side']], 'For Brown-Séquard: the half of the cord that is injured.'),
      ch('level', 'Level', 'cervical', [['cervical', 'Neck (arms and legs below)'], ['thoracic', 'Chest or low back (legs and trunk below)']], 'The neck affects the arms as well as the legs; a lesion lower down spares the arms.'),
    ],
    predict: [{ question: 'In Brown-Séquard syndrome of the right half of the cord, where is pain and temperature lost?', options: ['The left side', 'The right side', 'Neither'], answer: 0, explain: 'Pain and temperature have already crossed, so they are lost on the opposite side; movement and position are lost on the same side.', setup: { syn: 'anterior' }, reveal: { syn: 'bs', side: 'right' } }],
    presets: [{ when: '\\bbrown[- ]?s[eé]quard\\b|hemisection', values: { syn: 'bs' } }, { when: '\\bcentral cord\\b', values: { syn: 'central', level: 'cervical' } }, { when: '\\banterior cord\\b|ventral cord', values: { syn: 'anterior' } }, { when: '\\bposterior cord\\b|dorsal cord', values: { syn: 'posterior' } }, { when: '\\bcomplete\\b', values: { syn: 'complete' } }, { when: '\\bleft\\b', values: { side: 'left' } }] },
    [{ text: 'Central cord syndrome injures the central grey matter near the canal and gives disproportionate arm weakness; anterior cord syndrome injures the front two-thirds and gives weakness and loss of pain and temperature; Brown-Séquard injures one half and gives same-side weakness and loss of position with opposite-side loss of pain and temperature; posterior cord syndrome injures the dorsal columns and gives loss of position and vibration with sensory ataxia.', sourceIds: ['wikimsk-cord'] },
     { text: 'Typical causes: syringomyelia or a hyperextension injury (central), cord infarction or disc herniation (anterior), a knife wound or multiple sclerosis (Brown-Séquard), vitamin B12 deficiency or tabes dorsalis (posterior).', sourceIds: ['wikimsk-cord'] },
     { text: 'The cross-section, the tract areas, the lesion shapes and the strength of the tints are a drawing; the pattern by side follows the sources.', sourceIds: [], status: 'illustrative' }]),
  patterns: ['\\bbrown[- ]?s[eé]quard\\b', '\\b(central|anterior|posterior) cord syndrome\\b', '\\bincomplete (spinal )?cord (injur\\w+|syndromes?|lesions?)\\b', '\\bhemisection\\b', '\\bspinal cord syndromes?\\b'],
};
const cnC: Concept = {
  ...custom('cranial-nerves', 'The twelve cranial nerves: where they leave the brain, tests and lesions', NA,
    ['cranial nerves', 'cranial nerve examination', 'cranial nerve nuclei', 'oculomotor nerve', 'trigeminal nerve', 'facial nerve', 'vagus nerve', 'hypoglossal nerve', 'abducens nerve', 'brainstem nuclei'],
    'kine-brain', { mode: 'cn' }, brainCam([0, 1.46, 0.2], [-0.003, 1.585, 0.0]),
    'The real cranial nerves and the brainstem from below and in front (the right side of the person is on the left of the picture). Choose a nerve to light it, with what it does, where it leaves the brain, the bedside test and the sign of a lesion. Switch on the nuclei to see where its cells lie in the brainstem.',
    { tier: 'real', tierNote: NA_REAL, controls: [
      ch('nerve', 'Nerve', 'III', [['all', 'All twelve'], ['I', 'I Olfactory'], ['II', 'II Optic'], ['III', 'III Oculomotor'], ['IV', 'IV Trochlear'], ['V', 'V Trigeminal'], ['VI', 'VI Abducens'], ['VII', 'VII Facial'], ['VIII', 'VIII Vestibulocochlear'], ['IX', 'IX Glossopharyngeal'], ['X', 'X Vagus'], ['XI', 'XI Accessory'], ['XII', 'XII Hypoglossal']], 'Lights the nerve and gives its function, test and lesion sign.'),
      toggle('nuclei', 'Show the nuclei', 'On: the real brainstem nuclei of the chosen nerve are shown in red and the brainstem is made see-through.'),
    ],
    predict: [{ question: 'The tongue pushes toward the right when stuck out. Which nerve is injured and on which side?', options: ['The right hypoglossal nerve', 'The left hypoglossal nerve', 'The right vagus nerve'], answer: 0, explain: 'The tongue deviates toward the side of the hypoglossal lesion because the weak muscle cannot push that side out.', setup: { nerve: 'all', nuclei: false }, reveal: { nerve: 'XII', nuclei: false } }],
    presets: [{ when: '\\b(oculomotor|ptosis|third nerve)\\b', values: { nerve: 'III' } }, { when: '\\b(trochlear|fourth nerve)\\b', values: { nerve: 'IV' } }, { when: '\\b(trigeminal|corneal)\\b', values: { nerve: 'V' } }, { when: '\\b(abducens|sixth nerve|lateral rectus)\\b', values: { nerve: 'VI' } }, { when: '\\b(facial nerve|bell\\W?s palsy)\\b', values: { nerve: 'VII' } }, { when: '\\b(vestibulocochlear|vestibular nerve)\\b', values: { nerve: 'VIII' } }, { when: '\\bglossopharyngeal\\b', values: { nerve: 'IX' } }, { when: '\\bvagus\\b', values: { nerve: 'X' } }, { when: '\\b(accessory nerve|trapezius)\\b', values: { nerve: 'XI' } }, { when: '\\bhypoglossal\\b', values: { nerve: 'XII' } }, { when: '\\b(olfactory|smell)\\b', values: { nerve: 'I' } }, { when: '\\b(optic nerve)\\b', values: { nerve: 'II' } }, { when: '\\bnuclei|nucleus\\b', values: { nuclei: true } }] },
    [{ text: 'Cranial nerves III and IV leave at the midbrain; V, VI, VII and VIII at the pons; IX, X, XI and XII at the medulla. Each has a bedside test (for example the H test for III, IV and VI, a shrug for XI, tongue protrusion for XII) and a typical lesion sign.', sourceIds: ['cranial-pt-page'] },
     { text: 'The nerves and their brainstem nuclei are real Z-Anatomy meshes of the right side; the atlas has no nucleus mesh for nerves I, II and V and the sensory nuclei of V.', sourceIds: ['z-anatomy'] }]),
  patterns: ['\\bcranial nerves?\\b', '\\b(oculomotor|trochlear|abducens|trigeminal|hypoglossal|glossopharyngeal|vestibulocochlear|accessory) nerve\\b', '\\b(facial|vagus|optic|olfactory) nerve\\b', '\\bcranial nerve (nuclei|examination|test\\w*|palsy)\\b', '\\bbrainstem nuclei\\b'],
};
const cbC: Concept = {
  ...custom('cerebellar-lesions', 'The cerebellum: vermis, hemisphere and flocculonodular lesions', NA,
    ['cerebellum', 'cerebellar lesion', 'cerebellar ataxia', 'vermis', 'cerebellar hemisphere', 'flocculonodular lobe', 'dysmetria', 'intention tremor', 'truncal ataxia', 'cerebellar signs'],
    'kine-brain', { mode: 'cb' }, brainCam([-0.16, 1.6, -0.19], [-0.003, 1.59, -0.035]),
    'The real cerebellum from behind and the right. Choose the region that is injured: the midline vermis (trunk and walking), a hemisphere (the limbs on the same side) or the flocculonodular lobe (balance and eyes). The text gives the signs and the tests.',
    { tier: 'real', tierNote: NA_REAL, controls: [
      ch('zone', 'Region injured', 'hemisphere', [['vermis', 'Vermis (midline)'], ['hemisphere', 'Cerebellar hemisphere'], ['flocculonodular', 'Flocculonodular lobe']], 'Lights the region and gives the signs.'),
      ch('hemi', 'Side', 'right', [['right', 'Right hemisphere'], ['left', 'Left hemisphere']], 'For a hemisphere lesion: the signs are on the same side.'),
    ],
    predict: [{ question: 'A lesion of the right cerebellar hemisphere causes clumsiness of which limbs?', options: ['The right arm and leg', 'The left arm and leg', 'Both sides equally'], answer: 0, explain: 'Cerebellar hemisphere signs are on the same side as the lesion (the cerebellar pathways cross twice).', setup: { zone: 'vermis', hemi: 'right' }, reveal: { zone: 'hemisphere', hemi: 'right' } }],
    presets: [{ when: '\\bvermis|truncal|gait ataxia|tandem\\b', values: { zone: 'vermis' } }, { when: '\\b(flocculonodular|nystagmus|vertigo)\\b', values: { zone: 'flocculonodular' } }, { when: '\\b(hemisphere|dysmetria|intention tremor|finger[- ]nose|heel[- ]shin)\\b', values: { zone: 'hemisphere' } }, { when: '\\bleft\\b', values: { hemi: 'left' } }] },
    [{ text: 'Cerebellar hemisphere lesions give limb ataxia on the same side (dysmetria, poor rapid alternating movements, intention tremor), slurred speech and low tone; midline (vermis) lesions give truncal and gait ataxia; flocculonodular lesions give nystagmus, vertigo and poor balance.', sourceIds: ['icna-cerebellum', 'litfl-cb-bg'] },
     { text: 'The lobules are real; grouping them into vermis, hemisphere and flocculonodular lobe is the standard teaching grouping.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bcerebell(um|ar) (lesions?|hemispheres?|signs|syndromes?|damage|stroke|infarct\\w*|zones?|regions?)\\b', '\\bthe cerebellum\\b', '\\bvermis\\b', '\\bflocculonodular\\b', '\\btruncal ataxia\\b'],
};
const bgC: Concept = {
  ...custom('basal-ganglia-disorders', 'The basal ganglia: Parkinson disease, Huntington disease and hemiballismus', NA,
    ['basal ganglia', 'parkinson disease', 'parkinsons', 'huntington disease', 'chorea', 'hemiballismus', 'substantia nigra', 'subthalamic nucleus', 'striatum', 'dopamine and movement'],
    'kine-brain', { mode: 'bg' }, brainCam([-0.3, 1.66, 0.03], [-0.02, 1.625, 0.0]),
    'The real caudate, putamen, globus pallidus and thalamus under a see-through cortex, with the substantia nigra and the subthalamic nucleus drawn as small marks (the atlas has neither). Choose the condition; for Parkinson disease lower the dopamine to see the pathway fade.',
    { tier: 'simplified', tierNote: NA_TIER, controls: [
      ch('disorder', 'Condition', 'parkinson', [['normal', 'Normal'], ['parkinson', 'Parkinson disease'], ['huntington', 'Huntington disease'], ['hemiballismus', 'Hemiballismus']], 'Changes the structure affected and the signs.'),
      ch('hemi', 'Side of the brain', 'right', [['right', 'Right hemisphere'], ['left', 'Left hemisphere']], 'The side shown (and, for hemiballismus, the side of the lesion).'),
      slider('dopa', 'Dopamine neurons remaining', 100, 0, 100, '%', 'Parkinson disease: the pathway from the substantia nigra to the striatum is drawn fainter as the dopamine falls.', 5),
    ],
    predict: [{ question: 'Which structure loses its dopamine-making neurons in Parkinson disease?', options: ['The substantia nigra', 'The caudate nucleus', 'The subthalamic nucleus'], answer: 0, explain: 'Loss of the dopamine neurons of the substantia nigra deprives the striatum (caudate and putamen) of dopamine.', setup: { disorder: 'parkinson', dopa: 100 }, reveal: { disorder: 'parkinson', dopa: 25 } }],
    presets: [{ when: '\\bparkinson\\w*|rigidity|bradykinesia|substantia nigra\\b', values: { disorder: 'parkinson' } }, { when: '\\bhuntington\\w*|chorea\\b', values: { disorder: 'huntington' } }, { when: '\\bballis\\w+|subthalamic\\b', values: { disorder: 'hemiballismus' } }] },
    [{ text: 'Parkinson disease follows loss of the dopamine-making neurons of the substantia nigra, which feed the striatum (caudate and putamen); the signs are rigidity with a cogwheel feel, a rest tremor of about 4 to 8 Hz, slowness of movement, poor balance and festination. Huntington disease follows loss of striatal neurons and gives chorea, cognitive decline and psychiatric change.', sourceIds: ['litfl-cb-bg', 'og-basal-ganglia'] },
     { text: 'Ballismus is associated with lesions of the subthalamic nucleus and its connections.', sourceIds: ['og-basal-ganglia'] },
     { text: 'The caudate, putamen, globus pallidus and thalamus are real; the substantia nigra, subthalamic nucleus and the pathway are drawn at their usual positions, and the "opposite side" for hemiballismus is standard teaching (the page names only the structure).', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bbasal gangl\\w+\\b', '\\bhemiballism\\w*\\b', '\\bsubstantia nigra\\b', '\\bsubthalamic nucleus\\b', '\\bstriatum\\b'],
};
for (const c of [mapC, areasC, strokeC, tractC, cordC, cnC, cbC, bgC]) c.theme = NA;
kinesiologyPack.concepts.push(mapC, areasC, strokeC, tractC, cordC, cnC, cbC, bgC);
noteCtl('basal-ganglia-disorders', 'dopa', { needs: 'Condition: Parkinson disease' });
noteCtl('incomplete-cord-syndromes', 'side', { needs: 'Syndrome: Brown-Séquard' });
noteCtl('incomplete-cord-syndromes', 'level', { needs: 'A syndrome other than central cord' });
noteCtl('cerebellar-lesions', 'hemi', { needs: 'Region: cerebellar hemisphere (or flocculonodular)' });
noteCtl('cortical-areas', 'hemi', { needs: 'Turn the model to see the second hemisphere ("Both hemispheres" adds the hemisphere on the far side)' });
noteCtl('cranial-nerves', 'nuclei', { needs: 'A single nerve chosen (not "All twelve")' });
// Stage 75: spine and joint conditions. Real Z-Anatomy bones (the lumbar model, the limb model, the hand and foot models and
// the atlas skeleton) with drawn soft tissue where the atlas has none (the dural sac and roots, a disc bulge, the labrum, tendons).
// Sources: Physiopedia lumbar radiculopathy; Berra et al. 2021 (far lateral herniation); Inufusa et al. 1996 (canal and foramen
// in flexion and extension); AAPM&R PM&R KnowledgeNow (lumbar stenosis); Koslosky and Gendelberg 2020 (Meyerding); an updated
// review of femoroacetabular impingement (Orthopedic Reviews 2022); a systematic review of patellofemoral joint reaction force
// (BJSM 2022); a systematic review of Achilles tendon load (Scand J Med Sci Sports 2023); StatPearls (Colles fracture); WikiMSK
// (scaphoid fracture); an emergency medicine summary of hip fractures; Radiology Assistant (Weber and Lauge-Hansen).
kinesiologyPack.sources.push(
  { id: 'physiopedia-radiculopathy', citation: 'Lumbar radiculopathy (which root a posterolateral herniation presses; 95% at L4-L5 or L5-S1; signs of L4, L5 and S1). Physiopedia. https://www.physio-pedia.com/Lumbar_Radiculopathy' },
  { id: 'berra2021', citation: 'Berra, L. V., Di Rita, A., Longhitano, F., Mailland, E., Reganati, P., Frati, A., & Santoro, A. (2021). Far lateral lumbar disc herniation part 1: Imaging, neurophysiology and clinical features. World Journal of Orthopedics, 12(12), 961-969 (table of roots, levels, signs and stretch tests).' },
  { id: 'physiotutors-lumbar', citation: 'Lumbar radiculopathy (far lateral herniations 7 to 12% after Epstein 2002; L4-L5 and L5-S1 each about 45%). Physiotutors. https://www.physiotutors.com/wiki/lumbar-radiculopathy/' },
  { id: 'inufusa1996', citation: 'Inufusa, A., An, H. S., Lim, T. H., Hasegawa, T., Haughton, V. M., & Nowicki, B. H. (1996). Anatomic changes of the spinal canal and intervertebral foramen associated with flexion-extension movement. Spine, 21(21), 2412-2420 (abstract, University of Iowa repository).' },
  { id: 'aapmr-stenosis', citation: 'Lumbar stenosis (neurogenic claudication: worse standing and walking, eased by sitting and bending forwards; the shopping cart sign). PM&R KnowledgeNow, American Academy of Physical Medicine and Rehabilitation. https://now.aapmr.org/lumbar-stenosis/' },
  { id: 'wiki-lss', citation: 'Lumbar spinal stenosis (midsagittal canal over 13 mm normal, 10 to 13 mm relative, 10 mm or less absolute stenosis). Wikipedia. https://en.wikipedia.org/wiki/Lumbar_spinal_stenosis' },
  { id: 'koslosky2020', citation: 'Koslosky, E., & Gendelberg, D. (2020). Classification in brief: The Meyerding classification system of spondylolisthesis. Clinical Orthopaedics and Related Research, 478(5), 1125-1130.' },
  { id: 'fai-review2022', citation: 'An updated review of femoroacetabular impingement syndrome (cam, pincer and mixed; alpha and lateral centre-edge angles; FADIR). Orthopedic Reviews, 14(3), 37513 (2022). https://pmc.ncbi.nlm.nih.gov/articles/PMC9404268' },
  { id: 'fai-thresholds', citation: 'Femoroacetabular impingement: an alpha angle over about 55 degrees for cam morphology and a lateral centre-edge angle over 39 degrees for pincer over-coverage; FADIR. Hutaif Orthopaedics review pages. https://hutaifortho.com/en/femoroacetabular-impingement' },
  { id: 'pfjrf-review2022', citation: 'Hart, H. F., Patterson, B. E., Crossley, K. M., Culvenor, A. G., Khan, M. C. M., King, M. G., & Sritharan, P. (2022). May the force be with you: understanding how patellofemoral joint reaction force compares across different activities and physical interventions, a systematic review and meta-analysis. British Journal of Sports Medicine, 56(9), 521-530 (healthy: walking 0.9, stair ascent 3.2, stair descent 2.8, running 5.2 times body weight; with patellofemoral pain 0.8, 2.5, 2.6, 4.1; more knee flexion, more force).' },
  { id: 'squat-forces', citation: 'Cleather, D. J., Goodwin, J. E., & Bull, A. M. J. (2013). Hip and knee joint loading during vertical jumping and push jerking. Clinical Biomechanics, 28(1), 98-103 (review of modelled squat forces: patellofemoral 2.5 to 7.6 times body weight).' },
  { id: 'achilles-load2023', citation: 'The load borne by the Achilles tendon during exercise: a systematic review of normative values. Scandinavian Journal of Medicine & Science in Sports, 33(2), 110-126 (2023) (walking 2.7 to 3.95, running 4.15 to 7.71 times body weight).' },
  { id: 'sancho2023', citation: 'Sancho, I., et al. (2023). Achilles tendon forces in rehabilitation exercises, walking, running and hopping. Physical Therapy in Sport (summary by Physiotutors: heel raises about 1 to 2, hopping and running about 5 to 6 times body weight).' },
  { id: 'tendon-jumping', citation: 'Tendons and jumping: anatomy and pathomechanics of tendon injuries (Achilles and patellar tendon forces in sport). Sports Medicine Australia chapter. https://sma.org.au' },
  { id: 'lateral-elbow-review', citation: 'Cutts, S., Gangoo, S., Modi, N., & Pasapula, C. (2019). Tennis elbow: a clinical review article. Journal of Orthopaedics, 17, 203-207; and Ma, K.-L., & Wang, H.-Q. (2020). Management of lateral epicondylitis: a narrative literature review. Pain Research & Management, 6965381.' },
  { id: 'statpearls-colles', citation: 'Colles fracture (fall on an outstretched hand with the wrist bent back; dorsal angulation and the dinner fork deformity; normal volar tilt about 11 degrees; median nerve). StatPearls, NCBI Bookshelf NBK553071.' },
  { id: 'wikimsk-scaphoid', citation: 'Scaphoid fracture (about two thirds at the waist; blood supply entering near the distal pole and running back to the proximal pole). WikiMSK. https://wikimsk.org/wiki/Scaphoid_Fracture' },
  { id: 'hip-fracture-hm', citation: 'Fractures of the proximal femur: intracapsular and extracapsular; the retinacular vessels from the medial femoral circumflex artery; the shortened, externally rotated leg. Hospital Medicine teaching article (2006).' },
  { id: 'wikimsk-achilles', citation: 'Achilles tendinopathy (mid-portion: pain 2 to 7 cm above the calcaneum; insertional: within the first 2 cm; insertional exercises on a flat surface to avoid compressing the tendon against the calcaneum). WikiMSK. https://wikimsk.org/wiki/Achilles_Tendinopathy' },
  { id: 'running-physio-insertional', citation: 'Insertional Achilles tendinopathy (compression at end-range dorsiflexion is a key factor; mid-portion tendinopathy mainly a tensile problem). Running Physio. https://www.running-physio.com/insertional-achilles-tendinopathy' },
  { id: 'physiopedia-patellar', citation: 'Patellar tendinopathy (pain localised to the inferior pole of the patella; load-related pain rising with the demand on the knee extensors, especially activities that store and release energy in the tendon). Physiopedia. https://www.physio-pedia.com/Patellar_Tendinitis' },
  { id: 'lawrence2017', citation: 'Lawrence, R. L., Braman, J. P., Staker, J. L., LaPrade, R. F., & Ludewig, P. M. (2017). Effect of glenohumeral elevation on subacromial supraspinatus compression risk during simulated reaching. Journal of Orthopaedic Research, 35(10), 2329-2337 (PMC5503805; the minimum acromiohumeral distance near or above 90 degrees of elevation).' },
  { id: 'mccreesh2017', citation: 'McCreesh, K. M., Purtill, H., Donnelly, A. E., & Lewis, J. S. (2017). Increased supraspinatus tendon thickness following fatigue loading in rotator cuff tendinopathy: potential implications for exercise therapy. BMJ Open Sport & Exercise Medicine, 3, e000279 (the acromiohumeral distance is not consistently smaller in rotator cuff tendinopathy; compression may be secondary to a thicker tendon).' },
  { id: 'radiology-assistant-ankle', citation: 'Ankle fractures: Weber and Lauge-Hansen classification (Weber A below, B at and C above the syndesmosis; supination-external rotation the commonest). Radiology Assistant. https://radiologyassistant.nl/musculoskeletal/ankle/weber-and-lauge-hansen-classification' },
);
const SJ = 'Kinesiology · Spine and joint conditions';
const LUMB_REAL = 'Real Z-Anatomy L3, L4, L5, sacrum and discs; the dural sac, the nerve roots, the ligamentum flavum, a disc bulge and spurs are drawings placed on them. A teaching view, not a diagnostic tool.';
const SPINE_COND_CAM = { position: [-0.17, 0.08, -0.25] as [number, number, number], target: [0, 0.006, -0.02] as [number, number, number] };
const SPONDY_CAM = { position: [-0.3, 0.0, -0.05] as [number, number, number], target: [0, -0.012, -0.014] as [number, number, number] };
const discC: Concept = {
  ...custom('disc-herniation', 'Lumbar disc herniation: which nerve root is pressed', SJ,
    ['disc herniation', 'herniated disc', 'prolapsed disc', 'slipped disc', 'disc prolapse', 'sciatica from a disc', 'radiculopathy', 'cauda equina syndrome', 'far lateral disc'],
    'kine-spine-cond', { mode: 'disc' }, SPINE_COND_CAM,
    'The real lower lumbar spine from behind and the side, with the dural sac and the nerve roots drawn on it. Choose the level, the type of herniation and the side: the bulge grows on the back of the disc and the root it presses turns red. The text gives the skin, muscles, reflex and nerve test of that root.',
    { tier: 'real', tierNote: LUMB_REAL, controls: [
      ch('level', 'Level', 'L4-L5', [['L3-L4', 'L3-L4'], ['L4-L5', 'L4-L5'], ['L5-S1', 'L5-S1']], 'The disc that herniates.'),
      ch('type', 'Type', 'para', [['para', 'Paracentral (posterolateral)'], ['far', 'Foraminal or far lateral'], ['central', 'Large central']], 'Where on the back of the disc the bulge lies.'),
      ch('side', 'Side', 'right', [['right', 'Right'], ['left', 'Left']], 'The side of the bulge.'),
      slider('size', 'Size of the bulge', 70, 0, 100, '%', 'A drawing: at about a quarter it reaches the root.', 5),
    ],
    predict: [{ question: 'A paracentral (posterolateral) disc herniation at L4-L5 usually presses which nerve root?', options: ['L5', 'L4', 'S1'], answer: 0, explain: 'The L4 root has already left above the disc, through the L4-L5 foramen; the root crossing the back of the L4-L5 disc is L5, so a paracentral bulge presses L5. A foraminal bulge at the same level presses L4.', setup: { level: 'L4-L5', type: 'para', size: 0 }, reveal: { level: 'L4-L5', type: 'para', size: 80 } },
      { question: 'The bulge at L4-L5 moves out into the foramen (far lateral). Which root is pressed now?', options: ['L4', 'L5', 'L3'], answer: 0, explain: 'In the foramen the bulge meets the root leaving at that level, L4.', setup: { level: 'L4-L5', type: 'para', size: 80 }, reveal: { level: 'L4-L5', type: 'far', size: 80 } }],
    presets: [{ when: '\\bl3[- /]l4\\b', values: { level: 'L3-L4' } }, { when: '\\bl4[- /]l5\\b', values: { level: 'L4-L5' } }, { when: '\\bl5[- /]s1\\b', values: { level: 'L5-S1' } }, { when: '\\b(far[- ]lateral|foraminal|extraforaminal)\\b', values: { type: 'far' } }, { when: '\\b(paracentral|posterolateral)\\b', values: { type: 'para' } }, { when: '\\b(central|cauda equina|massive)\\b', values: { type: 'central', size: 90 } }, { when: '\\bleft\\b', values: { side: 'left' } }, { when: '\\bright\\b', values: { side: 'right' } }] },
    [{ text: 'Most lumbar herniations are posterolateral and press the root that leaves the spine one level lower: an L4-L5 herniation presses L5 and an L5-S1 herniation presses S1; about 95% are at L4-L5 or L5-S1.', sourceIds: ['physiopedia-radiculopathy'] },
     { text: 'A far lateral (foraminal) herniation presses the root leaving at the same level and often gives severe pain from pressure on the dorsal root ganglion; they are about 7 to 12% of lumbar herniations, most often at L3-L4 or L4-L5.', sourceIds: ['berra2021', 'physiotutors-lumbar'] },
     { text: 'L3 and L4: front of the thigh and inner shin, quadriceps, knee jerk, femoral nerve stretch; L5: outer shin and top of the foot, big toe extension, no reliable reflex, straight leg raise; S1: back of the calf and outer foot and sole, calf, ankle jerk, straight leg raise.', sourceIds: ['berra2021', 'physiopedia-radiculopathy'] },
     { text: 'The dural sac, the roots and the bulge are drawn on the real bones and discs; their sizes are not measured.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(disc|disk) (herniation|prolapse|protrusion|extrusion|bulge)\\b', '\\bherniated (disc|disk|nucleus)\\b', '\\bprolapsed (intervertebral )?(disc|disk)\\b', '\\bslipped (disc|disk)\\b', '\\bcauda equina\\b', '\\b(far[- ]lateral|foraminal) (disc|disk|herniation)\\b', '\\b(which|what) (nerve )?root\\b[^.]{0,40}\\b(disc|disk|l\\d[- /][ls]\\d)\\b', '\\b(traversing|exiting) (nerve )?root\\b', '\\bradiculopathy\\b'],
};
const stenC: Concept = {
  ...custom('spinal-stenosis', 'Lumbar spinal stenosis: central and foraminal, and why bending forwards eases it', SJ,
    ['spinal stenosis', 'lumbar stenosis', 'canal stenosis', 'foraminal stenosis', 'neurogenic claudication', 'shopping cart sign', 'shopping trolley sign', 'lateral recess stenosis', 'narrowing of the spinal canal'],
    'kine-spine-cond', { mode: 'sten' }, SPINE_COND_CAM,
    'The real lower lumbar spine with the dural sac, the roots and the ligamentum flavum drawn. Choose central or foraminal stenosis and how severe it is, then the posture: in extension the foramen (measured on the bones) and the canal get smaller and the flavum buckles inwards; bending forwards opens them. Play to bend backwards and then forwards.',
    { tier: 'real', tierNote: LUMB_REAL, controls: [
      ch('kind', 'Stenosis', 'central', [['central', 'Central canal'], ['foraminal', 'Foramen (where the root leaves)']], 'Central narrowing presses the dural sac; foraminal narrowing presses the root leaving at the level (L4 at L4-L5).'),
      ch('severity', 'How severe', 'moderate', [['none', 'None (normal spine)'], ['moderate', 'Moderate'], ['severe', 'Severe']], 'The size of the disc bulge, thick flavum and spurs (teaching values).'),
      ch('posture', 'Posture', 'stand', Object.entries(STEN_POSTURES).map(([k, v]) => [k, v.label] as [string, string]), 'Sets the lumbar bend (teaching values for each posture).'),
    ],
    predict: [{ question: 'A person with lumbar stenosis gets leg pain walking upright. What happens to the canal when they lean forwards on a shopping trolley?', options: ['It gets larger, easing the nerves', 'It gets smaller', 'It does not change'], answer: 0, explain: 'Flexion stretches the ligamentum flavum flat and opens the foramen and the canal (measured in cadavers by Inufusa et al.), so leaning forwards eases neurogenic claudication.', setup: { kind: 'central', severity: 'severe', posture: 'walk' }, reveal: { kind: 'central', severity: 'severe', posture: 'trolley' } }],
    presets: [{ when: '\\bforaminal|lateral recess\\b', values: { kind: 'foraminal' } }, { when: '\\bcentral\\b', values: { kind: 'central' } }, { when: '\\b(shopping (cart|trolley)|leaning forwards?|bending forwards?|stooped)\\b', values: { posture: 'trolley' } }, { when: '\\b(cycl\\w+|bicycl\\w+)\\b', values: { posture: 'cycle' } }, { when: '\\b(sitting|sit)\\b', values: { posture: 'sit' } }, { when: '\\b(walk\\w*|standing)\\b', values: { posture: 'walk' } }, { when: '\\b(downhill)\\b', values: { posture: 'downhill' } }, { when: '\\b(extension|bending backwards?|leaning back)\\b', values: { posture: 'back' } }, { when: '\\bsevere\\b', values: { severity: 'severe' } }, { when: '\\b(normal (spine|canal)|no stenosis|without stenosis)\\b', values: { severity: 'none' } }] },
    [{ text: 'In cadaver segments extension made the canal and every foramen dimension smaller and flexion made them larger; the foramen area was 12% larger in flexion and 15% smaller in extension, and roots were pressed in the foramen in 15% in flexion, 21% in neutral and 33% in extension.', sourceIds: ['inufusa1996'] },
     { text: 'Neurogenic claudication is leg pain, heaviness or tingling made worse by standing and walking (extension) and eased by sitting or bending forwards; people often lean on a shopping trolley.', sourceIds: ['aapmr-stenosis'] },
     { text: 'A midsagittal canal over 13 mm is usually taken as normal, 10 to 13 mm as relative and 10 mm or less as absolute stenosis.', sourceIds: ['wiki-lss'] },
     { text: 'The foramen height is measured on the posed real bones; the canal depth, its change with posture, the flavum, the bulge and the spurs are teaching values and drawings.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(lumbar |spinal |canal |central |foraminal )stenosis\\b', '\\bneurogenic claudication\\b', '\\bshopping (cart|trolley) sign\\b', '\\blateral recess stenosis\\b', '\\bnarrow\\w* (of )?the (spinal )?canal\\b'],
};
const spondyC: Concept = {
  ...custom('spondylolisthesis', 'Spondylolisthesis: the pars defect, the slip and its grades', SJ,
    ['spondylolisthesis', 'spondylolysis', 'pars defect', 'pars interarticularis', 'isthmic spondylolisthesis', 'degenerative spondylolisthesis', 'meyerding grade', 'vertebral slip', 'anterolisthesis', 'scottie dog'],
    'kine-spine-cond', { mode: 'spondy' }, SPONDY_CAM,
    'The real lower lumbar spine. Isthmic: L5 is cut at the pars on the real bone, the body slides forwards over the sacrum and the arch stays behind. Degenerative: the whole of L4 slides on L5. Slide the slip: the millimetres, the per cent, the Meyerding grade, the foramen and the step between the spinous processes are measured on the bones.',
    { tier: 'real', tierNote: 'Real Z-Anatomy L3 to the sacrum; L5 is divided at the pars by a plane on the real bone. The dural sac and the roots are drawings. A teaching view, not a diagnostic tool.', controls: [
      ch('stype', 'Type', 'isthmic', [['isthmic', 'Isthmic (pars defect) at L5-S1'], ['degen', 'Degenerative at L4-L5'], ['lysis', 'Pars defect only (spondylolysis)']], 'Isthmic slips are commonest at L5-S1 in the young; degenerative ones at L4-L5 after about 50.'),
      slider('slip', 'Slip', 30, 0, 100, '%', 'Per cent of the endplate of the vertebra below.', 1),
    ],
    predict: [{ question: 'L5 has slipped forwards 40% of the S1 endplate. What is the Meyerding grade?', options: ['Grade II', 'Grade I', 'Grade III'], answer: 0, explain: 'Grade I is up to 25%, grade II 25 to 50%, grade III 50 to 75%, grade IV 75 to 100% and grade V more than 100%.', setup: { stype: 'isthmic', slip: 10 }, reveal: { stype: 'isthmic', slip: 40 } },
      { question: 'In an isthmic slip of L5 on S1, which root is most at risk?', options: ['The L5 root in the L5-S1 foramen', 'The S1 root in the canal', 'The L3 root'], answer: 0, explain: 'The L5 body slides forwards while its arch stays: the L5-S1 foramen narrows (measured here) and the L5 root leaving through it is pressed; the canal itself is not narrowed.', setup: { stype: 'isthmic', slip: 0 }, reveal: { stype: 'isthmic', slip: 50 } }],
    presets: [{ when: '\\b(degenerative|l4[- /]l5)\\b', values: { stype: 'degen', slip: 20 } }, { when: '\\b(isthmic|l5[- /]s1|pars)\\b', values: { stype: 'isthmic' } }, { when: '\\bspondylolysis|stress fracture of the pars|scottie dog\\b', values: { stype: 'lysis' } }, { when: '\\bgrade (i|1)\\b', values: { slip: 15 } }, { when: '\\bgrade (ii|2)\\b', values: { slip: 40 } }, { when: '\\bgrade (iii|3)\\b', values: { slip: 60 } }, { when: '\\bgrade (iv|4)\\b', values: { slip: 85 } }] },
    [{ text: 'Meyerding grades the slip as a share of the vertebral body below on a standing lateral radiograph: I 0 to 25%, II 25 to 50%, III 50 to 75%, IV 75 to 100%, V over 100%; I and II are low grade.', sourceIds: ['koslosky2020'] },
     { text: 'In childhood most slips are isthmic (a pars stress fracture) at L5-S1; in adults most are degenerative, more common in women and most often at L4-L5.', sourceIds: ['koslosky2020'] },
     { text: 'The slip, the foramen height and the step between the spinous processes are measured on the real bones as they slide; the pars cut is placed 16 mm behind the back of the L5 body.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bspondylolisthesis\\b', '\\bspondylolysis\\b', '\\bpars (interarticularis|defect|fracture)\\b', '\\banterolisthesis\\b', '\\bmeyerding\\b', '\\bscottie dog\\b', '\\bvertebra\\w* slip\\w*\\b'],
};
const FAI_CAM = { position: [-0.23, 0.095, 0.27] as [number, number, number], target: [0.005, -0.015, 0.01] as [number, number, number] };
const faiC: Concept = {
  ...custom('hip-impingement', 'Hip impingement (femoroacetabular): cam and pincer', SJ,
    ['hip impingement', 'femoroacetabular impingement', 'fai', 'cam impingement', 'cam lesion', 'pincer impingement', 'labral tear of the hip', 'alpha angle', 'centre edge angle', 'head neck offset'],
    'kine-joint-cond', { mode: 'fai' }, FAI_CAM,
    'The real right hip bone and femur from the front and outside. Choose a normal hip, a cam bump on the head-neck junction, a pincer rim or both, then flex, adduct and turn the hip in. The angle at the head centre from the neck axis to the front-top rim is measured as the bones move; when it falls to the junction angle the rim and labrum are hit. Play runs the FADIR test.',
    { tier: 'real', tierNote: 'Real Z-Anatomy hip bone and femur; the rim is found on the bone. The neck is set to 15° anteversion, and the junction angle, the cam bump, the pincer lip and the labrum are teaching values and drawings. A teaching view, not a diagnostic tool.', controls: [
      ch('morph', 'Shape', 'cam', [['normal', 'Normal'], ['cam', 'Cam (bump on the femur)'], ['pincer', 'Pincer (deep or over-covering socket)'], ['mixed', 'Mixed cam and pincer']], 'Cam is commoner in young men, pincer in women; many hips have both.'),
      slider('size', 'How marked', 70, 0, 100, '%', 'The size of the bump or the extra rim (teaching values).', 5),
      slider('flex', 'Hip flexion', 90, 0, 120, '°'),
      slider('add', 'Hip adduction', 10, -20, 25, '°'),
      slider('ir', 'Hip internal rotation', 20, -30, 45, '°', 'Negative: external rotation.'),
    ],
    predict: [{ question: 'With a cam bump, which movement brings the bump into the front-top rim first?', options: ['Flexion with adduction and internal rotation', 'Extension with external rotation', 'Abduction in standing'], answer: 0, explain: 'Flexion brings the front of the neck up to the front-top rim; adduction and internal rotation turn the bump into it: the FADIR position.', setup: { morph: 'cam', size: 70, flex: 0, add: 0, ir: 0 }, reveal: { morph: 'cam', size: 70, flex: 90, add: 10, ir: 20 } },
      { question: 'At 90° of flexion, how does a cam bump change the internal rotation the hip has before contact?', options: ['It reduces it', 'It increases it', 'No change'], answer: 0, explain: 'The bump meets the rim sooner, so internal rotation in flexion is lost: a typical finding in cam impingement.', setup: { morph: 'normal', flex: 90, add: 0, ir: 25 }, reveal: { morph: 'cam', size: 80, flex: 90, add: 0, ir: 25 } }],
    presets: [{ when: '\\bcam\\b', values: { morph: 'cam' } }, { when: '\\bpincer\\b', values: { morph: 'pincer' } }, { when: '\\bmixed\\b', values: { morph: 'mixed' } }, { when: '\\b(fadir|flexion,? adduction and internal rotation)\\b', values: { flex: 90, add: 10, ir: 25 } }, { when: '\\bnormal hip\\b', values: { morph: 'normal' } }] },
    [{ text: 'Femoroacetabular impingement is cam (a non-spherical head-neck junction), pincer (over-coverage of the head by the acetabulum) or mixed; the labrum is damaged by contact in flexion; groin pain and a positive FADIR test are typical, with flexion and internal rotation reduced.', sourceIds: ['fai-review2022'] },
     { text: 'An alpha angle over about 55° is taken as a cam shape, and a lateral centre-edge angle over 39° as pincer over-coverage.', sourceIds: ['fai-thresholds'] },
     { text: 'The rim and the neck axis are found on the real bones and the angle between them is measured as the hip moves; the junction angle (36° normal), the bump, the extra rim, the labrum and the 15° anteversion are teaching values.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  avoid: ['\\bimpingement test\\b'], // test wording stays with Special tests by joint (hip)
  patterns: ['\\b(hip|femoroacetabular) impingement\\b', '\\bfai\\b', '\\bcam (impingement|lesion|deformity|morphology|type)\\b', '\\bpincer (impingement|lesion|deformity|morphology|type)\\b', '\\b(acetabular|hip) labr(um|al tear)\\b', '\\balpha angle\\b', '\\b(lateral )?centre[- ]edge angle\\b', '\\bhead[- ]neck (offset|junction)\\b'],
};
const WRIST_CAM = { position: [-0.24, 0.02, 0.05] as [number, number, number], target: [-0.006, 0.012, -0.002] as [number, number, number] };
const wristFxC: Concept = {
  ...custom('wrist-fractures', 'Wrist fractures: Colles, Smith and the scaphoid', SJ,
    ['colles fracture', 'smith fracture', 'distal radius fracture', 'wrist fracture', 'dinner fork deformity', 'scaphoid fracture', 'fall on outstretched hand', 'foosh', 'anatomical snuffbox', 'avascular necrosis of the scaphoid'],
    'kine-joint-cond', { mode: 'wrist' }, WRIST_CAM,
    'The real distal radius and ulna, the carpal bones and the hand, seen from the thumb side. Choose the fracture and how far it displaces: the radius is cut on the real bone and its joint surface tilts (measured), or the scaphoid breaks at the waist or the proximal pole. The median nerve and the scaphoid artery are drawn. Play shows the fall on the outstretched hand.',
    { tier: 'real', tierNote: 'Real Z-Anatomy radius, ulna, carpals and hand; the cuts are made on the real bones. The tilt and shift sizes are teaching values; the median nerve and the scaphoid artery are drawings. A teaching view, not a diagnostic tool.', controls: [
      ch('fx', 'Fracture', 'colles', [['none', 'None'], ['colles', 'Colles (distal radius, tilted backwards)'], ['smith', 'Smith (distal radius, tilted forwards)'], ['waist', 'Scaphoid waist'], ['pole', 'Scaphoid proximal pole']], 'Where the bone breaks.'),
      slider('disp', 'Displacement', 70, 0, 100, '%', 'How far the fragment moves (teaching values).', 5),
    ],
    predict: [{ question: 'After a fall on the outstretched hand the wrist has a dinner fork shape. Which way has the distal radius fragment tilted?', options: ['Backwards (dorsally)', 'Forwards (palmar)', 'It has not tilted'], answer: 0, explain: 'In a Colles fracture the distal fragment tilts and shifts dorsally, so the joint surface faces backwards instead of its usual palmar tilt of about 11°.', setup: { fx: 'colles', disp: 0 }, reveal: { fx: 'colles', disp: 80 } },
      { question: 'Which part of a broken scaphoid is most at risk of losing its blood supply?', options: ['The proximal pole', 'The distal pole', 'Both equally'], answer: 0, explain: 'The vessels enter near the distal pole and run back to the proximal pole, so a waist or proximal fracture can cut the proximal fragment off.', setup: { fx: 'waist', disp: 0 }, reveal: { fx: 'waist', disp: 80 } }],
    presets: [{ when: '\\bcolles\\b|dinner fork', values: { fx: 'colles' } }, { when: '\\bsmith\\b|garden spade|reverse colles', values: { fx: 'smith' } }, { when: '\\bscaphoid\\b|snuffbox', values: { fx: 'waist' } }, { when: '\\bproximal pole\\b', values: { fx: 'pole' } }, { when: '\\b(normal wrist|no fracture|intact (radius|scaphoid))\\b', values: { fx: 'none' } }] },
    [{ text: 'A Colles fracture follows a fall on the outstretched hand with the wrist bent back; the distal fragment is angled and displaced dorsally (the dinner fork deformity); the normal volar tilt is about 11°, and the median nerve must be checked.', sourceIds: ['statpearls-colles'] },
     { text: 'About two thirds of scaphoid fractures are at the waist; the main vessels enter near the distal pole and supply the bone backwards, so a waist fracture can cut off the blood supply to the proximal pole.', sourceIds: ['wikimsk-scaphoid'] },
     { text: 'The joint-surface tilt is measured on the real radius (lip to lip); the size of the tilt and shift, and the nerve and artery paths, are teaching values and drawings.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bcolles\\W?\\s?fracture\\b', '\\bsmith\\W?\\s?fracture\\b', '\\bdistal radius fracture\\b', '\\bdinner[- ]fork\\b', '\\bscaphoid fracture\\b', '\\bfracture\\w* of the scaphoid\\b', '\\b(fall on (an |the )?outstretched hand|foosh)\\b', '\\banatomical snuff[- ]?box\\b', '\\bwrist fracture\\b'],
};
const FX_CAM = { position: [0.0, 0.03, 0.3] as [number, number, number], target: [0, -0.01, 0] as [number, number, number] };
const fxC: Concept = {
  ...custom('hip-ankle-fractures', 'Hip and ankle fractures: the femoral neck, the trochanters and Weber A, B and C', SJ,
    ['hip fracture', 'fractured neck of femur', 'femoral neck fracture', 'intertrochanteric fracture', 'intracapsular fracture', 'ankle fracture', 'weber classification', 'weber b fracture', 'lauge hansen', 'avascular necrosis of the femoral head'],
    'kine-joint-cond', { mode: 'fx' }, FX_CAM,
    'Real bones seen from the front. Hip: the femur breaks across the neck (inside the capsule) or between the trochanters (outside it); the shaft is pulled up and turned out, and the vessels that climb the neck to the head (drawn) tear in a displaced neck fracture. Ankle: the fibula breaks below, at or above the syndesmosis (Weber A, B, C) and the talus shifts.',
    { tier: 'real', tierNote: 'Real Z-Anatomy femur and hip bone, and the lower tibia, fibula and foot; the fracture lines are cuts on the real bones. Shortening, rotation and talar shift are teaching values; the vessels, the capsule line and the ligaments are drawn. A teaching view, not a diagnostic tool.', controls: [
      ch('fx', 'Fracture', 'neck', [['neck', 'Hip: femoral neck (intracapsular)'], ['inter', 'Hip: intertrochanteric (extracapsular)'], ['weberA', 'Ankle: Weber A'], ['weberB', 'Ankle: Weber B'], ['weberC', 'Ankle: Weber C']], 'Each one is centred in the view.'),
      slider('disp', 'Displacement', 70, 0, 100, '%', 'How far the fragments move (teaching values).', 5),
    ],
    predict: [{ question: 'Which hip fracture puts the blood supply of the femoral head most at risk?', options: ['A displaced fracture of the femoral neck', 'An intertrochanteric fracture', 'Both the same'], answer: 0, explain: 'The retinacular vessels from the medial femoral circumflex artery run up the neck inside the capsule; a displaced neck fracture tears them, risking avascular necrosis. An intertrochanteric fracture lies below them.', setup: { fx: 'inter', disp: 70 }, reveal: { fx: 'neck', disp: 70 } },
      { question: 'A fibula fracture above the level of the syndesmosis (Weber C) usually means what for the ankle?', options: ['The syndesmosis is torn and the mortise unstable', 'A stable ankle', 'Only a sprain'], answer: 0, explain: 'In Weber C the syndesmosis is torn with the interosseous membrane up to the fracture, so the mortise is unstable and is usually fixed.', setup: { fx: 'weberA', disp: 70 }, reveal: { fx: 'weberC', disp: 70 } }],
    presets: [{ when: '\\b(neck of (the )?femur|femoral neck|intracapsular|subcapital)\\b', values: { fx: 'neck' } }, { when: '\\b(intertrochanteric|extracapsular|trochanteric)\\b', values: { fx: 'inter' } }, { when: '\\bweber a\\b|supination[- ]adduction', values: { fx: 'weberA' } }, { when: '\\bweber b\\b|supination[- ]external rotation', values: { fx: 'weberB' } }, { when: '\\bweber c\\b|pronation[- ]external rotation|maisonneuve', values: { fx: 'weberC' } }, { when: '\\bankle fracture\\b', values: { fx: 'weberB' } }] },
    [{ text: 'Proximal femoral fractures are intracapsular (the neck) or extracapsular (the trochanteric region); the retinacular vessels from the medial femoral circumflex artery run up the neck, so displaced neck fractures risk avascular necrosis of the head; the leg is typically shortened and externally rotated.', sourceIds: ['hip-fracture-hm'] },
     { text: 'Weber A is below, B at and C above the syndesmosis; they match supination-adduction, supination-external rotation (the commonest) and pronation-external rotation; Weber C usually means a torn syndesmosis and an unstable ankle.', sourceIds: ['radiology-assistant-ankle'] },
     { text: 'The fracture lines are cuts on the real bones; the displacement sizes and the drawn vessels, capsule line and ligaments are teaching values.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(hip|femoral neck|intertrochanteric|intracapsular|extracapsular|subcapital) fracture\\b', '\\bfracture\\w* (of )?the neck of (the )?femur\\b', '\\bneck of femur fracture\\b', '\\bfractured neck of femur\\b', '\\bankle fracture\\b', '\\bweber [abc]\\b', '\\bweber classification\\b', '\\blauge[- ]hansen\\b', '\\bavascular necrosis of the femoral head\\b'],
};
const PFJ_CAM = { position: [-0.95, -0.4, 0.3] as [number, number, number], target: [0, -0.5, 0.2] as [number, number, number] };
const pfjC: Concept = {
  ...custom('patellofemoral-pain', 'Kneecap pain: patellofemoral force and knee angle', SJ,
    ['patellofemoral pain', 'kneecap pain', 'anterior knee pain', 'patellofemoral joint reaction force', 'patellofemoral force', 'patellofemoral compression', 'runners knee', 'chondromalacia patellae', 'patellofemoral loading'],
    'kine-knee-torque', { mode: 'pfj', chain: 'closed', flex: 60 }, PFJ_CAM,
    'The real femur, patella and tibia from the side in a squat or in sitting knee extension. The quadriceps tendon and the patellar tendon pull on the patella; together they press it onto the femur (orange arrow). Bend the knee: the tendon force and the angle between the two tendons are measured on the posed bones, and the graph compares the two exercises across the range.',
    { tier: 'real', tierNote: KNEET_TIER, controls: [
      ch('chain', 'Exercise', 'closed', [['closed', 'Squat (body weight)'], ['open', 'Sitting knee extension (cuff weight)']]),
      slider('flex', 'Knee flexion', 60, 0, 90, '°'), slider('cuff', 'Cuff weight (sitting)', 3, 0, 10, ' kg', undefined, 0.5), MASS],
    predict: [{ question: 'In a squat, what happens to the force pressing the kneecap onto the femur as the knees bend from 30° to 90°?', options: ['It rises several times over', 'It falls', 'It stays the same'], answer: 0, explain: 'The knee torque grows as the knees move ahead of the feet, and the two tendons pull at a sharper angle, so their sum on the patella grows faster still.', setup: { chain: 'closed', flex: 30 }, reveal: { chain: 'closed', flex: 90 } },
      { question: 'Sitting knee extension with a 5 kg cuff: at which knee angle is the kneecap force about the largest?', options: ['Near full extension (0 to 30°)', 'At 90°', 'It is the same throughout'], answer: 0, explain: 'The weight acts furthest from the knee when the leg is straight, so the tendon force is greatest there; the force on the patella follows it, with a small contact area near extension.', setup: { chain: 'open', cuff: 5, flex: 90 }, reveal: { chain: 'open', cuff: 5, flex: 10 } }],
    presets: [{ when: '\\b(squat\\w*|closed[- ]chain|leg press|stairs?|lunge\\w*)\\b', values: { chain: 'closed', flex: 60 } }, { when: '\\b(knee extension|open[- ]chain|sitting|seated|leg extension)\\b', values: { chain: 'open', flex: 20 } }, { when: '\\bdeep\\b', values: { flex: 90 } }] },
    [{ text: 'Pooled peak patellofemoral forces in healthy adults are about 0.9 times body weight walking, 3.2 on stairs going up, 2.8 going down and 5.2 running (0.8, 2.5, 2.6 and 4.1 with kneecap pain); activities with more knee flexion, such as squatting, load the joint more.', sourceIds: ['pfjrf-review2022'] },
     { text: 'Patellofemoral stress is highest near extension in leg extension exercise and in deeper flexion in squats and leg presses, so the two can be used in the ranges each loads least.', sourceIds: ['steinkamp1993', 'escamilla1998'] },
     { text: 'The tendon force comes from the knee torque and the measured extensor moment arm; the patella is taken as a frictionless pulley (the same force in both tendons), which is a teaching simplification.', sourceIds: ['kaufer1971', 'winter'], status: 'illustrative' }]),
  patterns: ['\\b(patellofemoral|kneecap|knee cap) (pain|joint reaction|force|load\\w*|compression|stress)\\b', '\\banterior knee pain\\b', '\\brunner\\W?s knee\\b', '\\bchondromalacia\\b', '\\bpatellofemoral pain syndrome\\b', '\\bpfps\\b', '\\bpfjrf\\b'],
  avoid: ['\\b(apprehension|dislocat\\w*|taping|tape|tracking|q[- ]angle|tendinopathy|tendon pain)\\b'],
};
const TENDON_CAM = { position: [-0.05, 0.03, 0.34] as [number, number, number], target: [0, 0.0, 0] as [number, number, number] };
const tendonProbC: Concept = {
  ...custom('tendon-problems', 'Tendon problems: rotator cuff, Achilles, patellar and lateral elbow', SJ,
    ['tendinopathy', 'tendon problems', 'rotator cuff tendinopathy', 'supraspinatus tendinopathy', 'achilles tendinopathy', 'insertional achilles', 'patellar tendinopathy', 'jumpers knee', 'tennis elbow', 'lateral epicondylitis', 'lateral elbow tendinopathy', 'tendon load'],
    'kine-joint-cond', { mode: 'tendon' }, TENDON_CAM,
    'Four common tendon problems, each on its own real joint. Choose the tendon and move the joint: the bony landmarks are found on the real bones and the tendon is drawn between them. The shoulder shows how close the greater tubercle comes to the acromion; the Achilles shows the insertion and mid-portion zones and when the heel bone presses into the tendon; the knee shows the inferior pole; the elbow shows the common extensor origin.',
    { tier: 'real', tierNote: 'Real Z-Anatomy bones (shoulder, foot, knee and elbow models). The tendons, the hand block, the fixed top of the Achilles and the 2 : 1 shoulder rule are drawings and teaching values. A teaching view, not a diagnostic tool.', controls: [
      ch('tendon', 'Tendon', 'achilles', [['cuff', 'Rotator cuff (supraspinatus)'], ['achilles', 'Achilles'], ['patellar', 'Patellar tendon'], ['elbow', 'Lateral elbow (wrist extensors)']], 'Each tendon is shown on its own joint.'),
      { ...slider('pos', 'Joint position', 0, -40, 25, '°', 'Shoulder: arm raised; Achilles: + dorsiflexion, − plantarflexion; knee: flexion; elbow: + wrist flexion, − extension.', 1), rangeBy: { control: 'tendon', ranges: { cuff: [0, 180], achilles: [-40, 25], patellar: [0, 120], elbow: [-50, 80] } } },
    ],
    predict: [{ question: 'Why do heel drops off the edge of a step often aggravate insertional Achilles tendinopathy?', options: ['End-range dorsiflexion presses the tendon onto the back of the heel bone', 'The tendon is slack at the bottom', 'The calf does not work'], answer: 0, explain: 'In full dorsiflexion the back-top corner of the calcaneus moves into the tendon line, adding compression at the insertion to the tension; the same exercise on a flat floor avoids it.', setup: { tendon: 'achilles', pos: 0 }, reveal: { tendon: 'achilles', pos: 25 } },
      { question: 'Raising the arm in the plane of the scapula, where in the range does the greater tubercle come closest to the acromion?', options: ['In mid-range, about 60 to 120°', 'With the arm by the side', 'At full elevation'], answer: 0, explain: 'The tubercle swings up under the acromion in mid-range and moves past it higher up (closest at about 65° on this model, which leaves out the outward turn of the humerus and the backward tilt of the scapula; imaging in people puts it near or above 90°): the basis of the painful arc.', setup: { tendon: 'cuff', pos: 0 }, reveal: { tendon: 'cuff', pos: 65 } }],
    presets: [{ when: '\\b(rotator cuff|supraspinatus|subacromial|painful arc)\\b', values: { tendon: 'cuff', pos: 90 } }, { when: '\\bachilles\\b', values: { tendon: 'achilles' } }, { when: '\\binsertional\\b', values: { tendon: 'achilles', pos: 20 } }, { when: '\\b(patellar tendon\\w*|jumper\\W?s knee|patellar tendinopathy)\\b', values: { tendon: 'patellar', pos: 60 } }, { when: '\\b(tennis elbow|lateral (elbow|epicondyl\\w*)|ecrb|extensor carpi radialis brevis|common extensor)\\b', values: { tendon: 'elbow', pos: 40 } }] },
    [{ text: 'Achilles tendon load ranges from about 2.7 to 3.95 times body weight in walking and 4.15 to 7.71 in running, and from 0.41 to 7.3 across strengthening exercises.', sourceIds: ['achilles-load2023'] },
     { text: 'Mid-portion Achilles tendinopathy lies about 2 to 6 or 7 cm above the heel and is mainly a tension problem; insertional tendinopathy lies within 2 cm of the bone and adds compression against the calcaneus at end-range dorsiflexion, so exercises are done on a flat floor.', sourceIds: ['wikimsk-achilles', 'running-physio-insertional'] },
     { text: 'Patellar tendinopathy hurts at the inferior pole of the patella, with pain that rises with the demand on the knee extensors, especially in jumping, landing and changing direction.', sourceIds: ['physiopedia-patellar'] },
     { text: 'Lateral elbow tendinopathy most often involves the origin of extensor carpi radialis brevis at the lateral epicondyle and follows repeated gripping or wrist extension; resisted wrist extension with the elbow straight reproduces the pain.', sourceIds: ['lateral-elbow-review'] },
     { text: 'The humerus comes closest to the acromion near or above 90° of elevation, but the space is not reliably smaller in painful shoulders and a thicker tendon may crowd it; a painful arc is classically about 60 to 120°.', sourceIds: ['lawrence2017', 'mccreesh2017', 'kessel1977'] },
     { text: 'The landmarks are found on the real bones and the distances measured; the tendon paths, the hand and the 2 : 1 shoulder rule are drawings and teaching values.', sourceIds: ['z-anatomy', 'inman1944'], status: 'illustrative' }]),
  patterns: ['\\btendinopath\\w*\\b', '\\btendinitis\\b', '\\btendinosis\\b', '\\btennis elbow\\b', '\\blateral (epicondylitis|epicondylalgia|elbow (pain|tendinopathy))\\b', '\\bjumper\\W?s knee\\b', '\\b(achilles|patellar|rotator cuff|supraspinatus) tend\\w*\\b[^.]{0,40}\\b(pain|load\\w*|problem\\w*|overuse)\\b'],
  avoid: ['\\b(rupture|thompson|calf squeeze|empty can|lag sign|belly press|full[- ]thickness tear)\\b', '\\b(shock ?waves?|eswt|ultrasound|laser|dry needling|needl\\w*|tape|taping)\\b'],
};
for (const c of [discC, stenC, spondyC, faiC, wristFxC, fxC, pfjC, tendonProbC]) c.theme = SJ;
kinesiologyPack.concepts.push(discC, stenC, spondyC, faiC, wristFxC, fxC, pfjC, tendonProbC);
noteCtl('patellofemoral-pain', 'mass', { numbersOnly: true });
noteCtl('patellofemoral-pain', 'cuff', { needs: 'Exercise: sitting knee extension' });
// sentences about lumbar stenosis and tendinopathy itself go to the Stage 75 views (Spurling's keeps neck wording,
// the heel drop keeps exercise wording)
tweak('spurling', (c) => { c.avoid = [...(c.avoid ?? []), '^(?!.*\\b(spurling\\w*|cervical|neck|c[3-8])\\b).*\\bstenosis\\b']; });
tweak('heel-drop', (c) => { c.avoid = [...(c.avoid ?? []), '\\binsertional\\b', '^(?!.*\\b(eccentric\\w*|exercis\\w*|heel[- ](drop|raise)s?|alfredson|rehab\\w*|programme|program)\\b).*\\btendinopath\\w*\\b']; });
// end of Stage 75
// Stage 76: children's conditions. The atlas skeleton scaled to a child's proportions (kineChild.ts) and the real hip,
// knee and foot models (kineChildJoint.ts; the knee torque view). Sources: Physiopedia (classification of cerebral palsy);
// Palisano et al. 2008 and CanChild (GMFCS E&R); a primitive reflex summary (Lecturio; Wikipedia, after Futagi et al. 2012);
// POSNA study guide (congenital muscular torticollis); Dobbs and Gurnett / the Ponseti method review (PMC6135620);
// Columbia, PMM and Orthopaedia pages (Perthes); Wikipedia and the PEM case (SCFE, Klein's line); StatPearls (Osgood-
// Schlatter); Weinstein et al. 2013 (BrAIST) and Boston brace correction (Acta Orthopaedica); sitting height ratios
// (Archivos Argentinos de Pediatría 2017) and head proportions (Montreal Children's Hospital).
kinesiologyPack.sources.push(
  { id: 'physiopedia-cp-class', citation: 'Classification of cerebral palsy (spastic 70–80%, dyskinetic 10–20%, ataxic 5–10%; topographic and functional classification). Physiopedia. https://www.physio-pedia.com/Classification_of_Cerebral_Palsy' },
  { id: 'cp-topography', citation: 'Comprehensive classification and surgical principles of cerebral palsy (hemiplegia: one side, arm more than leg; diplegia: legs more than arms; quadriplegia: all four limbs). Hutaif Orthopaedics, 2026. https://hutaifortho.com/en/comprehensive-classification-and-surgical-principles-of-cerebral-palsy' },
  { id: 'palisano2008', citation: 'Palisano, R., Rosenbaum, P., Bartlett, D., & Livingston, M. (2007). Gross Motor Function Classification System - Expanded and Revised (GMFCS - E&R). CanChild Centre for Childhood Disability Research, McMaster University; Palisano, R. J., Rosenbaum, P., Bartlett, D., & Livingston, M. H. (2008). Content validity of the expanded and revised GMFCS. Developmental Medicine & Child Neurology, 50(10), 744-750.' },
  { id: 'canchild-gmfcs', citation: 'GMFCS - E&R: five age bands (under 2, 2–4, 4–6, 6–12, 12–18 years); levels fairly stable after age 2; intervention focus differs between levels I–III and IV–V. CanChild. https://canchild.ca/en/resources/42-gmfcs-e-r' },
  { id: 'reflexes-summary', citation: 'Primitive reflexes: stimulus, response and age of disappearance (Moro 3–6 months; rooting about 4 months; palmar grasp to 5–6 months; Galant fades by 4–6 months; stepping about 2 months). Lecturio concept page and Wikipedia "Primitive reflexes"; Futagi, Y., Toribe, Y., & Suzuki, Y. (2012). The grasp reflex and Moro reflex in infants: hierarchy of primitive reflex responses. International Journal of Pediatrics, 191562.' },
  { id: 'reflexes-tables', citation: 'Neonatal reflex timelines (plantar grasp to about 9–12 months; tonic neck reflex to 5–7 months; persistent primitive reflexes beyond about 6 months as a sign of cerebral palsy). Neonatal reflexes teaching summaries (PT and OT study guides).' },
  { id: 'posna-cmt', citation: 'Congenital muscular torticollis (contracture of the sternocleidomastoid; head tilted toward and chin turned away from the involved side; median age at presentation 2 months; DDH in up to 20%; stretching, caregiver education and positioning first; release for resistant cases or after 12 months). POSNA study guide. https://posna.org/physician-education/study-guide/congenital-muscular-torticollis' },
  { id: 'kaplan2018', citation: 'Kaplan, S. L., Coulter, C., & Sargent, B. (2018). Physical therapy management of congenital muscular torticollis: a 2018 evidence-based clinical practice guideline from the APTA Academy of Pediatric Physical Therapy. Pediatric Physical Therapy, 30(4), 240-290.' },
  { id: 'ponseti-review', citation: 'The Ponseti method of treatment for clubfoot: the steps (identify the talar head; supinate the forefoot to remove the cavus; abduct with the talar head as the fulcrum; tenotomy in 60 to over 90%; final cast 3 weeks; foot abduction brace 23 hours a day for 3 months). Journal of Children\'s Orthopaedics review (PMC6135620).' },
  { id: 'ponseti-late', citation: 'About 70° of abduction with three to eight serial casts, never pronating the foot or touching the heel; tenotomy, final cast with 70° abduction and 10–20° dorsiflexion; foot abduction orthosis 23 hours a day for 3 months, then at night and naps. Late-presenting clubfoot series (PMC2664427).' },
  { id: 'perthes-pages', citation: 'Legg-Calvé-Perthes disease: boys aged 4 to 8 (about 4 to 5 : 1), loss of blood supply to the femoral head; initial, fragmentation, reossification and healed stages; limited abduction and internal rotation; Herring lateral pillar A over 75%, B 50–75%, C under 50%. Columbia Doctors, Orthopaedia and Paediatric Musculoskeletal Matters pages.' },
  { id: 'scfe-pages', citation: 'Slipped capital femoral epiphysis: adolescence (about 10–16 years), obesity the major risk factor, referred knee pain, loss of internal rotation, both hips in up to a third; Klein\'s line along the superior neck should cross part of the head; avascular necrosis after unstable slips. Wikipedia; University of Hawaii PEM case 10; Orthobullets summary.' },
  { id: 'statpearls-osgood', citation: 'Smith, J. M., & Varacallo, M. (2023). Osgood-Schlatter disease. StatPearls, NCBI Bookshelf NBK441995 (traction apophysitis of the tibial tubercle; onset 10–15 years in boys and 8–13 in girls; tubercle cartilaginous under 11, apophysis 11–14, fuses 14–18; bilateral in 20–30%; self-limiting).' },
  { id: 'braist2013', citation: 'Weinstein, S. L., Dolan, L. A., Wright, J. G., & Dobbs, M. B. (2013). Effects of bracing in adolescents with idiopathic scoliosis. New England Journal of Medicine, 369(16), 1512-1521 (Cobb 20–40°, Risser 0–2, age 10–15; success 72% braced against 48% observed; 41% with 0–6 hours a day of wear, 90–93% with 13 hours or more).' },
  { id: 'boston-brace', citation: 'Boston Thoracic Brace against the Milwaukee brace: initial correction with the Milwaukee brace about 3.6° (10%); the Boston thoracic brace about four times better; three-point corrective force. Acta Orthopaedica Scandinavica.' },
  { id: 'child-proportions', citation: 'Sitting height to height ratio from 0.67 at birth to 0.57 at 4 years and 0.52–0.53 at 12 years (Archivos Argentinos de Pediatría 2017;115(3):234); the head about a quarter of body length at birth and about a seventh in adults (Montreal Children\'s Hospital). Statures are approximate WHO medians.' },
);
const CH = 'Kinesiology · Children\'s conditions';
const CHILD_TIER = 'Real Z-Anatomy bones on the posed skeleton, scaled to a child\'s proportions (head and sitting height as shares of stature for the age): a teaching shape, since a child\'s bones are not scaled adult bones. Poses and equipment are teaching drawings.';
const CHILD_CAM = { position: [-1.35, 0.9, 1.95] as [number, number, number], target: [0, 0.58, 0] as [number, number, number] };
const cpC: Concept = {
  ...custom('cerebral-palsy-types', 'Cerebral palsy: spastic, dyskinetic and ataxic types and the limbs affected', CH,
    ['cerebral palsy', 'types of cerebral palsy', 'spastic hemiplegia', 'spastic diplegia', 'spastic quadriplegia', 'spastic tetraplegia', 'dyskinetic cerebral palsy', 'athetoid cerebral palsy', 'ataxic cerebral palsy', 'hemiplegic cerebral palsy', 'diplegic cerebral palsy'],
    'kine-child', { mode: 'cp' }, CHILD_CAM,
    'A child of about 6 years (the atlas skeleton scaled to a child\'s proportions). Choose the type: the limbs affected are coloured, and the walking types walk beside a see-through typically developing child. Quadriplegic and dyskinetic cerebral palsy are shown in a supportive seat. Play to walk (or, for dyskinetic, to see the movements).',
    { tier: 'real', tierNote: CHILD_TIER, controls: [
      ch('type', 'Type', 'hemi', [['hemi', 'Spastic hemiplegia (one side)'], ['di', 'Spastic diplegia (legs more than arms)'], ['quad', 'Spastic quadriplegia (all four limbs)'], ['dysk', 'Dyskinetic'], ['ataxic', 'Ataxic']], 'The colours show the limbs affected.'),
      { ...toggle('compare', 'Typically developing child beside it', 'A see-through child walking in step, for comparison.'), default: true },
      slider('phase', 'Position in the walking cycle', 0, 0, 100, '%', 'Right heel strike is 0%.'),
    ],
    predict: [{ question: 'In spastic diplegia, which limbs are most affected?', options: ['Both legs, more than the arms', 'One arm and the leg on the same side', 'Both arms, more than the legs'], answer: 0, explain: 'Diplegia affects both legs much more than the arms: scissoring, bent knees or toe walking, with the hands less involved.', setup: { type: 'hemi' }, reveal: { type: 'di' } },
      { question: 'A child has slow writhing movements of the arms and neck that change from moment to moment. Which type is this?', options: ['Dyskinetic', 'Ataxic', 'Spastic'], answer: 0, explain: 'Dyskinetic cerebral palsy follows damage to the basal ganglia and thalamus: tone fluctuates and movements cannot be stopped; ataxic is mainly unsteadiness, spastic is stiffness that rises with fast stretch.', setup: { type: 'ataxic' }, reveal: { type: 'dysk' } }],
    presets: [{ when: '\\bhemipleg\\w*|unilateral\\b', values: { type: 'hemi' } }, { when: '\\bdipleg\\w*\\b', values: { type: 'di' } }, { when: '\\b(quadripleg\\w*|tetrapleg\\w*)\\b', values: { type: 'quad' } }, { when: '\\b(dyskinetic|athetoid|athetosis|dystonic|choreo\\w*)\\b', values: { type: 'dysk' } }, { when: '\\bataxic\\b', values: { type: 'ataxic' } }] },
    [{ text: 'Cerebral palsy is classified by the motor type, spastic (70–80%), dyskinetic (10–20%) and ataxic (5–10%), or mixed, and by the limbs affected.', sourceIds: ['physiopedia-cp-class'] },
     { text: 'In hemiplegia one side is involved, the arm usually more than the leg; in diplegia the legs much more than the arms; in quadriplegia all four limbs are severely involved.', sourceIds: ['cp-topography'] },
     { text: 'The child is the atlas skeleton scaled to a 6-year-old\'s head and sitting-height proportions; the walking patterns reuse the gait views (hemiplegic, scissor, ataxic) and the poses are teaching values.', sourceIds: ['child-proportions', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bcerebral palsy\\b', '\\bspastic (hemipleg|dipleg|quadripleg|tetrapleg)\\w*\\b', '\\b(dyskinetic|athetoid|ataxic|hemiplegic|diplegic|quadriplegic) (cerebral palsy|cp)\\b', '\\btypes? of (cerebral palsy|cp)\\b', '\\bunilateral spastic\\b'],
  avoid: ['\\b(gmfcs|gross motor function)\\b', '\\b(scissor\\w*|crouch\\w*) gait\\b', '\\b(primitive|persist\\w*) reflex\\w*\\b', '\\b(atnr|moro|tonic neck|grasp reflex|rooting|galant)\\b', '\\bmodified ashworth\\b', '\\btardieu\\b'],
};
const gmfcsC: Concept = {
  ...custom('gmfcs-levels', 'GMFCS levels I to V: what a child can do by age band', CH,
    ['gmfcs', 'gross motor function classification system', 'gmfcs level', 'gmfcs e&r', 'gross motor function classification'],
    'kine-child', { mode: 'gmfcs' }, CHILD_CAM,
    'The child posed for each GMFCS level in the chosen age band, with the aid a child at that level usually uses (a walker, a powered or a pushed wheelchair, a seat: drawings). The text says what a child at that level usually does in that band. Play to walk where the level walks.',
    { tier: 'real', tierNote: CHILD_TIER, controls: [
      ch('level', 'GMFCS level', '3', [['1', 'Level I'], ['2', 'Level II'], ['3', 'Level III'], ['4', 'Level IV'], ['5', 'Level V']], 'I is the most able.'),
      ch('band', 'Age band', '6-12', GMFCS_BANDS.map((b) => [b.id, b.label] as [string, string]), 'The child is scaled to the middle of the band.'),
      slider('phase', 'Position in the walking cycle', 0, 0, 100, '%', 'For the levels that walk.'),
    ],
    predict: [{ question: 'A 9-year-old walks indoors with a walker and uses a wheelchair for longer distances outside. Which GMFCS level?', options: ['Level III', 'Level II', 'Level IV'], answer: 0, explain: 'Level III walks using a hand-held mobility device and uses wheeled mobility for longer distances; level II walks without one in most settings; level IV mostly needs physical help or powered mobility.', setup: { level: '1', band: '6-12' }, reveal: { level: '3', band: '6-12' } },
      { question: 'Which level describes a child who is transported in a manual wheelchair in all settings?', options: ['Level V', 'Level IV', 'Level III'], answer: 0, explain: 'Level V: transported in a manual wheelchair, with limited control of the head and trunk; level IV children may move themselves in a powered wheelchair.', setup: { level: '4', band: '6-12' }, reveal: { level: '5', band: '6-12' } }],
    presets: [{ when: '\\blevel (i|1)\\b', values: { level: '1' } }, { when: '\\blevel (ii|2)\\b', values: { level: '2' } }, { when: '\\blevel (iii|3)\\b', values: { level: '3' } }, { when: '\\blevel (iv|4)\\b', values: { level: '4' } }, { when: '\\blevel (v|5)\\b', values: { level: '5' } },
      { when: '\\b(infant|under (2|two)|toddler)\\b', values: { band: 'u2' } }, { when: '\\b(2|two) (to|-) (4|four)\\b|\\bpre-?school\\b', values: { band: '2-4' } }, { when: '\\b(4|four) (to|-) (6|six)\\b', values: { band: '4-6' } }, { when: '\\b(6|six) (to|-) (12|twelve)\\b|\\bschool[- ]age\\b', values: { band: '6-12' } }, { when: '\\b(12|twelve) (to|-) (18|eighteen)\\b|\\b(adolescen\\w*|youth|teen\\w*)\\b', values: { band: '12-18' } }] },
    [{ text: 'GMFCS E&R has five levels and five age bands (under 2, 2–4, 4–6, 6–12, 12–18 years); for 6–12 years: I walks without limitations, II walks with limitations, III walks using a hand-held mobility device, IV self-mobility with limitations and may use powered mobility, V transported in a manual wheelchair.', sourceIds: ['palisano2008', 'canchild-gmfcs'] },
     { text: 'Levels are fairly stable after 2 years of age; intervention at levels IV and V emphasises health, prevention of secondary impairments and equipment, and at I to III function.', sourceIds: ['canchild-gmfcs'] },
     { text: 'The descriptions on screen are a short summary in our own words; the poses and equipment are teaching drawings.', sourceIds: ['palisano2008', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bgmfcs\\b', '\\bgross motor function classification\\b'],
};
const primReflexC: Concept = {
  ...custom('primitive-reflexes', 'Primitive reflexes: when each appears and goes', CH,
    ['primitive reflexes', 'primitive reflex', 'moro reflex', 'asymmetrical tonic neck reflex', 'atnr', 'palmar grasp reflex', 'plantar grasp reflex', 'rooting reflex', 'stepping reflex', 'galant reflex', 'newborn reflexes', 'persistent primitive reflexes'],
    'kine-child', { mode: 'reflex' }, { position: [-0.55, 0.74, 0.78], target: [0, 0.2, -0.06] },
    'A newborn (the atlas skeleton scaled to a newborn\'s proportions). Choose a reflex and play it, or drag the response. Move the age: the response fades over the months it usually goes; switch on "Persists" to see a reflex that stays too long.',
    { tier: 'real', tierNote: CHILD_TIER, controls: [
      ch('reflex', 'Reflex', 'moro', Object.entries(REFLEXES).map(([k, v]) => [k, v.label] as [string, string])),
      ch('side', 'Side', 'right', [['right', 'Right'], ['left', 'Left']], 'The side the head turns to, or the side stroked.'),
      slider('months', 'Age', 1, 0, 12, ' months', 'The response fades as the age passes the usual range.', 0.5),
      toggle('persist', 'Persists (abnormal)', 'The reflex stays at full size past its usual age.'),
      slider('resp', 'Response', 100, 0, 100, '%', 'From the stimulus to the full response.', 5),
    ],
    predict: [{ question: 'By about what age should the Moro reflex have gone?', options: ['4 to 6 months', '1 month', '12 months'], answer: 0, explain: 'The Moro reflex is present at birth and usually goes by about 4 to 6 months (sources say 3 to 6); a Moro that persists, is absent or is one-sided needs assessment.', setup: { reflex: 'moro', months: 1, persist: false, resp: 100 }, reveal: { reflex: 'moro', months: 7, persist: false, resp: 100 } },
      { question: 'In the ATNR the baby\'s head is turned to the right. Which arm straightens?', options: ['The right arm (the face side)', 'The left arm (the back-of-head side)', 'Both arms'], answer: 0, explain: 'The face-side arm and leg straighten and the back-of-head-side arm and leg bend: the "fencing" posture.', setup: { reflex: 'atnr', side: 'right', months: 1, resp: 0 }, reveal: { reflex: 'atnr', side: 'right', months: 1, resp: 100 } }],
    presets: [{ when: '\\bmoro\\b|startle', values: { reflex: 'moro' } }, { when: '\\b(atnr|asymmetric(al)? tonic neck|fencing)\\b', values: { reflex: 'atnr' } }, { when: '\\bpalmar grasp\\b', values: { reflex: 'palmar' } }, { when: '\\bplantar grasp\\b', values: { reflex: 'plantar' } }, { when: '\\brooting\\b', values: { reflex: 'rooting' } }, { when: '\\b(stepping|walking) reflex\\b|\\bautomatic (walking|stepping)\\b', values: { reflex: 'stepping' } }, { when: '\\bgalant\\b|trunk incurvation', values: { reflex: 'galant' } }, { when: '\\bpersist\\w*|retained\\b', values: { persist: true, months: 9 } }, { when: '\\bleft\\b', values: { side: 'left' } }] },
    [{ text: 'Primitive reflexes are present at birth and go at predictable ages: rooting by about 4 months, the Moro by about 3 to 6, the palmar grasp by 5 to 6, the Galant by 4 to 6, stepping by about 2, the plantar grasp by about 9 to 12 and the ATNR by about 4 to 6 (sources vary).', sourceIds: ['reflexes-summary', 'reflexes-tables'] },
     { text: 'A reflex that persists beyond its usual age (for example the ATNR or the Moro past about 6 months) is one of the signs seen in cerebral palsy.', sourceIds: ['reflexes-tables'] },
     { text: 'The baby is the atlas skeleton scaled to a newborn\'s proportions; the size and timing of each response and the fading are teaching values.', sourceIds: ['child-proportions', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bprimitive reflex\\w*\\b', '\\bmoro\\b', '\\b(asymmetric(al)?|symmetric(al)?) tonic neck reflex\\b', '\\batnr\\b', '\\b(palmar|plantar) grasp( reflex)?\\b', '\\brooting reflex\\b', '\\b(stepping|placing|walking) reflex\\b', '\\bgalant\\b', '\\b(newborn|neonatal|infant) reflex\\w*\\b'],
};
const tortC: Concept = {
  ...custom('torticollis', 'Congenital muscular torticollis: the sternocleidomastoid and the stretch', CH,
    ['torticollis', 'congenital muscular torticollis', 'wry neck', 'wryneck', 'tight sternocleidomastoid', 'sternocleidomastoid tumour', 'plagiocephaly with torticollis'],
    'kine-child', { mode: 'tort' }, { position: [-0.12, 0.47, 0.8], target: [0, 0.42, 0] },
    'A sitting baby (the atlas skeleton scaled to a baby\'s proportions), seen from the front. The sternocleidomastoid is drawn from the mastoid process to the manubrium and medial clavicle, found on the bones. Make it tight: the head tilts toward it and the chin turns away. Then stretch: the chin turns toward the tight side and the head tilts away; the muscle length is measured.',
    { tier: 'real', tierNote: CHILD_TIER, controls: [
      ch('side', 'Tight side', 'right', [['right', 'Right'], ['left', 'Left']]),
      slider('tight', 'How tight', 60, 0, 100, '%', 'The size of the tilt and turn (teaching values).', 5),
      slider('stretch', 'Stretch', 0, 0, 100, '%', 'Turn the chin toward the tight side and tilt the head away.', 5),
    ],
    predict: [{ question: 'The right sternocleidomastoid is tight. Which way does the chin turn?', options: ['Toward the left shoulder', 'Toward the right shoulder', 'Straight down'], answer: 0, explain: 'One sternocleidomastoid tilts the head to its own side and turns the face to the other, so a tight right muscle tilts the head right and turns the chin left.', setup: { side: 'right', tight: 0, stretch: 0 }, reveal: { side: 'right', tight: 80, stretch: 0 } },
      { question: 'To stretch a tight right sternocleidomastoid, which way are the chin and head moved?', options: ['Chin toward the right shoulder, head tilted to the left', 'Chin toward the left shoulder, head tilted to the right', 'Head bent straight forward'], answer: 0, explain: 'The stretch reverses both actions of the muscle: rotation toward the tight side and side-bending away from it; the measured length rises.', setup: { side: 'right', tight: 70, stretch: 0 }, reveal: { side: 'right', tight: 70, stretch: 100 } }],
    presets: [{ when: '\\bleft\\b', values: { side: 'left' } }, { when: '\\bright\\b', values: { side: 'right' } }, { when: '\\bstretch\\w*\\b', values: { stretch: 100 } }] },
    [{ text: 'In congenital muscular torticollis the sternocleidomastoid is contracted and fibrotic: the head tilts toward the involved side with the chin turned toward the opposite shoulder; the median age at presentation is 2 months.', sourceIds: ['posna-cmt'] },
     { text: 'Manual stretching (chin toward the same shoulder, head tilted toward the other), caregiver education and positioning are the first treatment; a release is for resistant cases or children seen after about 12 months; hip dysplasia is present in up to 20%.', sourceIds: ['posna-cmt', 'kaplan2018'] },
     { text: 'The muscle is drawn between its attachments found on the scaled bones and its length is measured; the size of the tilt and turn is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\btorticollis\\b', '\\bwry ?neck\\b', '\\b(tight|short\\w*|fibro\\w*) sternocleidomastoid\\b', '\\bsternocleidomastoid (tumou?r|contracture|tightness)\\b'],
};
const CLUB_CAM = { position: [0.2, 0.26, 0.3] as [number, number, number], target: [0, -0.025, 0.04] as [number, number, number] };
const clubC: Concept = {
  ...custom('clubfoot-ponseti', 'Clubfoot and the Ponseti method, step by step', CH,
    ['clubfoot', 'club foot', 'talipes equinovarus', 'congenital talipes equinovarus', 'ctev', 'ponseti', 'ponseti method', 'achilles tenotomy', 'boots and bar', 'foot abduction brace'],
    'kine-child-joint', { mode: 'club' }, CLUB_CAM,
    'The real lower leg and right foot. At step 0 the four parts of clubfoot are put on the real joints: cavus (forefoot dropped), adductus (forefoot turned in), varus (heel turned in) and equinus (toes pointing down). Move through the Ponseti steps: the cavus first, then abduction about the talar head with the thumb on its outer side, the tenotomy and final cast, then boots and bar. The angles are measured on the posed bones.',
    { tier: 'real', tierNote: 'Real Z-Anatomy lower leg and foot bones (adult: a baby\'s foot is largely cartilage). The sizes of the four deformities and of each correction are teaching values; the angles are measured on the posed bones; casts, boots and bar are drawings.', controls: [
      slider('step', 'Ponseti step', 0, 0, 5, '', '0 untreated, 1 first cast, 2 abduction casts, 3 full abduction, 4 tenotomy and final cast, 5 boots and bar.', 0.25),
    ],
    predict: [{ question: 'In the Ponseti method, which part of the clubfoot is corrected first?', options: ['The cavus, by lifting the first metatarsal', 'The equinus, by pushing the ankle up', 'The heel varus, by pushing on the heel'], answer: 0, explain: 'The first cast supinates the forefoot by lifting the dropped first metatarsal, which lines the forefoot up with the heel; only then is the foot abducted, and the equinus comes last.', setup: { step: 0 }, reveal: { step: 1 } },
      { question: 'After full abduction, what is usually needed to correct the remaining ankle equinus?', options: ['A percutaneous Achilles tenotomy and a final cast', 'More forceful dorsiflexion casts', 'A tendon transfer'], answer: 0, explain: 'Most babies (60 to over 90%) need a percutaneous Achilles tenotomy; the final cast holds about 15° of dorsiflexion for 3 weeks.', setup: { step: 3 }, reveal: { step: 4 } }],
    presets: [{ when: '\\b(untreated|deformity|cave|cavus,? adductus)\\b', values: { step: 0 } }, { when: '\\b(first cast|cavus correct\\w*|supinat\\w*)\\b', values: { step: 1 } }, { when: '\\b(abduct\\w*|talar head)\\b', values: { step: 2 } }, { when: '\\b(tenotomy|final cast)\\b', values: { step: 4 } }, { when: '\\b(boots and bar|brace|bracing|foot abduction orthosis|denis browne)\\b', values: { step: 5 } }] },
    [{ text: 'The Ponseti method: supinate the forefoot to remove the cavus, abduct the foot with the vector parallel to the sole using the lateral talar head as the fulcrum (correcting midfoot adduction, hindfoot varus and the subtalar part of the equinus together), then a percutaneous Achilles tenotomy in most patients, a final cast for 3 weeks and a foot abduction brace 23 hours a day for 3 months.', sourceIds: ['ponseti-review'] },
     { text: 'About 70° of abduction is reached with three to eight casts, never pronating the foot or touching the heel; the final cast holds 70° abduction and 10–20° of dorsiflexion; the brace is then worn at night and naps.', sourceIds: ['ponseti-late'] },
     { text: 'The sizes of the deformities and corrections are teaching values put on the real adult bones; the angles are measured on the posed bones.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bclub ?foot\\b', '\\btalipes( equinovarus)?\\b', '\\bctev\\b', '\\bponseti\\b', '\\b(boots and bar|foot abduction (brace|orthosis))\\b'],
};
const HIP_CHILD_CAM = { position: [-0.05, -0.02, 0.36] as [number, number, number], target: [0.0, -0.035, 0] as [number, number, number] };
const hipChildC: Concept = {
  ...custom('perthes-scfe', 'Perthes disease and slipped capital femoral epiphysis', CH,
    ['perthes disease', 'legg calve perthes', 'legg-calve-perthes', 'slipped capital femoral epiphysis', 'scfe', 'slipped upper femoral epiphysis', 'sufe', 'kleins line', 'lateral pillar', 'avascular necrosis in children'],
    'kine-child-joint', { mode: 'hip' }, HIP_CHILD_CAM,
    'The real right hip seen from the front, with the femoral head cut at a growth plate drawn on the bone. Perthes: the head loses its blood supply and flattens through four stages; the height of its lateral pillar is measured. SCFE: the head stays in the socket while the neck and shaft slip forward, up and turn out; Klein\'s line along the top of the neck is drawn and how much head lies above it is measured.',
    { tier: 'real', tierNote: 'Real Z-Anatomy hip bone and femur (adult). The growth plate plane, the slip direction and turn-out, and the flattening for each pillar group are teaching values; Klein\'s line, the lateral pillar height and the angles are measured on the bones.', controls: [
      ch('cond', 'Condition', 'scfe', [['normal', 'Typical hip'], ['perthes', 'Perthes disease (age about 4–8)'], ['scfe', 'Slipped capital femoral epiphysis (age about 10–16)']]),
      slider('amount', 'How far it has gone', 40, 0, 100, '%', 'Perthes: through the four stages. SCFE: the size of the slip.', 5),
      ch('pillar', 'Lateral pillar group (Perthes)', 'B', [['A', 'A: little flattening'], ['B', 'B: moderate'], ['C', 'C: severe']], 'How much of the lateral pillar is lost.'),
      slider('flex', 'Hip flexion', 0, 0, 90, '°', 'With a slip, flexing the hip turns it out (Drehmann sign).'),
    ],
    predict: [{ question: 'A slip of the capital femoral epiphysis grows. What happens to Klein\'s line along the top of the neck?', options: ['Less of the head lies above it, until the line misses the head', 'More of the head lies above it', 'No change'], answer: 0, explain: 'The neck moves up and forward under the head, so in the front view the head drops below the line drawn along the top of the neck: a sign of SCFE.', setup: { cond: 'scfe', amount: 0, flex: 0 }, reveal: { cond: 'scfe', amount: 80, flex: 0 } },
      { question: 'In Perthes disease, which lateral pillar group has the poorest outlook?', options: ['C: under half the pillar height kept', 'A: over three quarters kept', 'B: half to three quarters kept'], answer: 0, explain: 'The more of the lateral pillar collapses in fragmentation, the flatter the healed head; group C (under 50%) does worst, along with an older age at onset.', setup: { cond: 'perthes', amount: 10, pillar: 'C' }, reveal: { cond: 'perthes', amount: 45, pillar: 'C' } }],
    presets: [{ when: '\\b(typical|normal|healthy) hip\\b', values: { cond: 'normal' } }, { when: '\\bperthes\\b|legg', values: { cond: 'perthes', amount: 40 } }, { when: '\\b(scfe|sufe|slipped (capital|upper) femoral)\\b', values: { cond: 'scfe' } }, { when: '\\bdrehmann\\b', values: { cond: 'scfe', flex: 80 } }, { when: '\\bkleins?\\W?s? line\\b', values: { cond: 'scfe' } }, { when: '\\bpillar (a|group a)\\b', values: { pillar: 'A' } }, { when: '\\bpillar (c|group c)\\b', values: { pillar: 'C' } }, { when: '\\bfragmentation\\b', values: { cond: 'perthes', amount: 45 } }, { when: '\\breossification|healed\\b', values: { cond: 'perthes', amount: 85 } }] },
    [{ text: 'Perthes disease is loss of the blood supply to the femoral head in children, mostly boys aged 4 to 8 (about 4 to 5 boys to each girl); it passes through initial, fragmentation, reossification and healed stages and limits abduction and internal rotation; the lateral pillar groups are A over 75%, B 50–75% and C under 50% of the original height.', sourceIds: ['perthes-pages'] },
     { text: 'Slipped capital femoral epiphysis occurs in adolescence, mostly with obesity; the metaphysis moves anteriorly and externally rotates while the epiphysis stays in the acetabulum; knee pain may be the first symptom; Klein\'s line along the superior neck should cross part of the head.', sourceIds: ['scfe-pages'] },
     { text: 'The growth plate plane, the slip direction and turn-out (and its increase with flexion), and the flattening are teaching values on adult bones; Klein\'s line and the pillar height are measured on them.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bperthes\\b', '\\blegg[- ]calv\\w*\\b', '\\bslipped (capital|upper) femoral epiphys\\w*\\b', '\\b(scfe|sufe)\\b', '\\bklein\\W?s? line\\b', '\\blateral pillar\\b', '\\bdrehmann\\b'],
  avoid: ['\\b(adult|older|elderly|fall|fractured?)\\b[^.]{0,40}\\bavascular necrosis\\b'],
};
const osgoodC: Concept = {
  ...custom('osgood-schlatter', 'Osgood-Schlatter disease: the patellar tendon pulling on the tibial tuberosity', CH,
    ['osgood schlatter', 'osgood-schlatter disease', 'tibial tuberosity apophysitis', 'traction apophysitis', 'sinding larsen johansson', 'tibial tubercle pain'],
    'kine-knee-torque', { mode: 'osgood', chain: 'closed', flex: 60 }, PFJ_CAM,
    'The real femur, patella and tibia in a squat or sitting knee extension. The patellar tendon pulls on the tibial tuberosity, drawn as an apophysis with its growth plate. Bend the knee: the tendon force (knee torque ÷ the measured moment arm) is shown on the tuberosity. Choose the stage of growth: the soft apophysis of about 11–14 years is the vulnerable one.',
    { tier: 'real', tierNote: KNEET_TIER + ' The apophysis and its growth plate are drawings on the adult tibia.', controls: [
      ch('chain', 'Activity', 'closed', [['closed', 'Squat (body weight)'], ['open', 'Sitting knee extension (cuff weight)']]),
      slider('flex', 'Knee flexion', 60, 0, 90, '°'),
      ch('stage', 'Stage of the tuberosity', 'apophyseal', [['cartilage', 'Cartilage (under about 11)'], ['apophyseal', 'Apophysis (about 11–14)'], ['epiphyseal', 'Joined to the epiphysis (about 14–18)'], ['bony', 'Fused bone (over 18)']]),
      slider('cuff', 'Cuff weight (sitting)', 3, 0, 10, ' kg', undefined, 0.5), MASS],
    predict: [{ question: 'At which stage of growth is the tibial tuberosity most vulnerable to the pull of the patellar tendon?', options: ['When the apophysis has formed, about 11 to 14 years', 'After it has fused, over 18', 'Before 5 years'], answer: 0, explain: 'Osgood-Schlatter disease develops when the bony centre of the tuberosity has formed but is still soft and growing, during the growth spurt; the pull of the strong tendon irritates and can partly lift it.', setup: { stage: 'bony', chain: 'closed', flex: 60 }, reveal: { stage: 'apophyseal', chain: 'closed', flex: 60 } },
      { question: 'In a squat, how does the patellar tendon\'s pull on the tuberosity change from 30° to 90° of knee bend?', options: ['It rises several times over', 'It falls', 'It stays the same'], answer: 0, explain: 'The knee torque grows as the knees move ahead of the feet, so the tendon must pull harder: deep squats and landings load the tuberosity most.', setup: { chain: 'closed', flex: 30, stage: 'apophyseal' }, reveal: { chain: 'closed', flex: 90, stage: 'apophyseal' } }],
    presets: [{ when: '\\b(squat\\w*|jump\\w*|land\\w*|stairs?)\\b', values: { chain: 'closed', flex: 70 } }, { when: '\\b(knee extension|kick\\w*|sitting)\\b', values: { chain: 'open', flex: 20 } }, { when: '\\b(adult|fused)\\b', values: { stage: 'bony' } }, { when: '\\b(cartilag\\w*|under 11|young child\\w*)\\b', values: { stage: 'cartilage' } }, { when: '\\b(epiphyseal|14 to 18|older adolescent\\w*)\\b', values: { stage: 'epiphyseal' } }] },
    [{ text: 'Osgood-Schlatter disease is a traction apophysitis of the tibial tubercle from repeated pull of the patellar tendon on the relatively soft apophysis; onset is with the growth spurt at about 10–15 years in boys and 8–13 in girls; the tubercle is cartilage before about 11, forms an apophysis at 11–14 and fuses at 14–18; it is bilateral in 20–30% and self-limiting.', sourceIds: ['statpearls-osgood'] },
     { text: 'The tendon force comes from the knee torque and the extensor moment arm measured on the bones (the patella taken as a pulley).', sourceIds: ['kaufer1971', 'winter'] },
     { text: 'The apophysis, its growth plate and its lift with the pull are drawings on the adult tibia.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bosgood\\W*schlatter\\w*\\b', '\\b(tibial (tuberosity|tubercle)) apophysitis\\b', '\\btraction apophysitis\\b', '\\bsinding\\W*larsen\\b', '\\bapophysitis\\b[^.]{0,30}\\bknee\\b'],
};
const BRACE_CAM = { position: [0.2, 0.95, -2.3] as [number, number, number], target: [0, 0.82, 0] as [number, number, number] };
const scolBraceC: Concept = {
  ...custom('scoliosis-bracing', 'Scoliosis bracing: curve size, growth left and the three-point forces', CH,
    ['scoliosis bracing', 'scoliosis brace', 'brace for scoliosis', 'boston brace', 'thoracolumbosacral orthosis', 'braist', 'risser sign', 'risser grade', 'adolescent idiopathic scoliosis bracing'],
    'kine-child', { mode: 'brace' }, BRACE_CAM,
    'An adolescent of about 12 years seen from behind, with a right thoracic curve. Set the curve and the growth left (Risser grade), then put the brace on: a pad at the apex of the curve and counter-pads above and below push in three points, and the curve straightens in the brace (Cobb angle measured on the posed vertebrae). The hours of wear change the chance of success from the BrAIST trial.',
    { tier: 'real', tierNote: CHILD_TIER + ' The brace shell, pads, the 60 N apex force and the 40% in-brace correction are teaching values.', controls: [
      slider('cobb', 'Cobb angle out of the brace', 30, 0, 60, '°'),
      slider('risser', 'Risser grade (growth left)', 1, 0, 5, '', '0–2: much growth left; 4–5: little.'),
      { ...toggle('brace', 'Brace on', 'Pads push in three points; the curve is corrected in the brace.'), default: true },
      slider('hours', 'Hours a day in the brace', 18, 0, 23, ' h'),
    ],
    predict: [{ question: 'A brace pushes on the apex of a right thoracic curve with counter-pads above and below on the left. What happens to the curve while it is worn?', options: ['It straightens partly', 'It gets larger', 'It does not change'], answer: 0, explain: 'The three-point system pushes the apex toward the midline against the two counter-pads, so the Cobb angle in the brace is smaller; the aim is to stop progression while the child grows.', setup: { brace: false, cobb: 35 }, reveal: { brace: true, cobb: 35 } },
      { question: 'In the BrAIST trial, roughly what success did adolescents wearing the brace 13 or more hours a day have (not reaching 50°)?', options: ['About 90%', 'About 50%', 'About 20%'], answer: 0, explain: 'Success was 90–93% with 13 hours or more a day against 41% with 0–6 hours and 48% with observation: the benefit rose with the hours of wear.', setup: { brace: true, hours: 4 }, reveal: { brace: true, hours: 18 } }],
    presets: [{ when: '\\b(no brace|without (a )?brace|observation)\\b', values: { brace: false } }, { when: '\\brisser (0|zero)\\b', values: { risser: 0 } }, { when: '\\brisser (4|5|four|five)\\b', values: { risser: 4 } }, { when: '\\b(night[- ]?time|part[- ]time)\\b', values: { hours: 9 } }, { when: '\\b(full[- ]time|23 hours)\\b', values: { hours: 23 } }] },
    [{ text: 'In BrAIST (Cobb 20–40°, Risser 0–2, age 10–15) a rigid brace worn at least 18 hours a day was prescribed; success (not reaching 50°) was 72% with bracing and 48% with observation, 41% with 0–6 hours of wear and 90–93% with 13 hours or more a day.', sourceIds: ['braist2013'] },
     { text: 'Braces act mainly through a three-point corrective force; the initial in-brace correction of a Milwaukee brace was about 10% and that of a Boston-type thoracic brace about four times greater.', sourceIds: ['boston-brace', 'negrini2018'] },
     { text: 'The adolescent is the atlas skeleton scaled to a 12-year-old\'s proportions; the apex force (60 N) and the 40% in-brace correction are teaching values; the Cobb angle is measured on the posed vertebrae and the counter-forces follow from statics.', sourceIds: ['child-proportions', 'cobb1948'], status: 'illustrative' }]),
  patterns: ['\\bscoliosis (brac\\w*|orthos\\w*)\\b', '\\bbrac\\w* (for|in) (adolescent idiopathic )?scoliosis\\b', '\\bboston brace\\b', '\\b(thoracolumbosacral orthosis|tlso)\\b', '\\bbraist\\b', '\\brisser (sign|grade|stage|\\d)\\b'],
};
for (const c of [cpC, gmfcsC, primReflexC, tortC, clubC, hipChildC, osgoodC, scolBraceC]) c.theme = CH;
kinesiologyPack.concepts.push(cpC, gmfcsC, primReflexC, tortC, clubC, hipChildC, osgoodC, scolBraceC);
noteCtl('cerebral-palsy-types', 'compare', { needs: 'A walking type (hemiplegia, diplegia or ataxic)' });
noteCtl('cerebral-palsy-types', 'phase', { needs: 'A walking type or dyskinetic (play shows the movements)' });
noteCtl('gmfcs-levels', 'phase', { needs: 'A level that walks (I to III from 2 years, or I under 2)' });
noteCtl('primitive-reflexes', 'side', { needs: 'Reflex: ATNR, rooting or Galant' });
noteCtl('perthes-scfe', 'pillar', { needs: 'Condition: Perthes disease' });
noteCtl('osgood-schlatter', 'mass', { numbersOnly: true });
noteCtl('osgood-schlatter', 'cuff', { needs: 'Activity: sitting knee extension' });
noteCtl('scoliosis-bracing', 'risser', { numbersOnly: true });
noteCtl('scoliosis-bracing', 'hours', { numbersOnly: true });
// children's hip wording goes to Perthes and SCFE; scoliosis bracing wording goes to the new view (not the ankle-foot and knee braces)
tweak('hip-ankle-fractures', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(perthes|legg|child\\w*|scfe|sufe|slipped (capital|upper))\\b']; });
tweak('three-point-bracing', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(scoliosis|boston brace|tlso|thoracolumbosacral|braist|risser)\\b']; });
// end of Stage 76
// Stage 77: heart, lungs, circulation and lymphatics. The atlas body (Z-Anatomy): the rig skeleton, the skin shells, the
// heart chambers and valve leaflets, the lung lobes, the trachea and right bronchial tree, and the arteries and veins of the
// right limbs (kineCardio.ts, key kine-cardio; the active cycle of breathing is mode acbt of kineBreath.ts). Sources: Kenhub
// (heart auscultation), lung surface-marking teaching notes; Bates' Guide; Royal Papworth, CUH and Leeds NHS leaflets
// (ACBT); Pryor and Prasad 2008; Tanaka et al. 2001; Sharman and LaGerche 2015; Palatini 1988; Fletcher et al. 2013;
// cardiac rehabilitation prescription reviews (PMC7344739, PMC8938824); Wells et al. 2003 and the World Journal of Emergency
// Surgery table; RCEM Learning (DVT anatomy); Aboyans et al. 2012 with the AFP summary; ISL 2003/2020 consensus; Ezzo et al.
// 2015 (Cochrane); MD Anderson MLD teaching transcripts.
kinesiologyPack.sources.push(
  { id: 'kenhub-auscultation', citation: 'Percussion and auscultation of the heart (aortic area right 2nd intercostal space, pulmonic left 2nd, Erb\'s point left 3rd at the sternal border, tricuspid left 4th, mitral 5th space in the midclavicular line; S1 = closure of the mitral and tricuspid valves, S2 = aortic and pulmonary; left-sided murmurs louder in expiration, right-sided in inspiration). Kenhub. https://www.kenhub.com/en/library/anatomy/percussion-and-auscultation-of-the-heart' },
  { id: 'auscultation-sites', citation: 'Auscultation points of the heart: base (aortic and pulmonic, S2 loudest) and apex (tricuspid and mitral, S1 loudest); the tricuspid area at the left 4th or 5th intercostal space at the lower sternal border. Qpercom clinical skills page and the Charles University (Prague) auscultation teaching slides.' },
  { id: 'bates', citation: 'Bickley, L. S., Szilagyi, P. G., Hoffman, R. M., & Soriano, R. P. (2021). Bates\' guide to physical examination and history taking (13th ed.). Wolters Kluwer.' },
  { id: 'lung-surface', citation: 'Surface markings of the lungs (lower border at the 6th rib in the midclavicular line, the 8th in the midaxillary line and the 10th at the back; oblique fissure from about 2 cm beside the T3 spine to the 6th costal cartilage; horizontal fissure along the right 4th costal cartilage to meet the oblique fissure at the 5th rib in the midaxillary line). Anatomy teaching notes; fissure positions on CT vary (Clinical Anatomy, doi 10.1002/ca.22151).' },
  { id: 'acbt-leaflets', citation: 'Active cycle of breathing techniques: breathing control, thoracic expansion exercises (deep breath in, short hold, relaxed breath out, about 3 or 4 times) and the forced expiration technique (huffs through an open mouth and throat, then breathing control); a small long huff for sputum lower down, a big short huff for sputum higher up; avoid excessive coughing; limit huffs to one or two at a time. Royal Papworth Hospital (PI 47), Cambridge University Hospitals, Leeds Teaching Hospitals and Royal Wolverhampton NHS patient leaflets.' },
  { id: 'tanaka2001', citation: 'Tanaka, H., Monahan, K. D., & Seals, D. R. (2001). Age-predicted maximal heart rate revisited. Journal of the American College of Cardiology, 37(1), 153-156 (208 − 0.7 × age from 351 studies and 18,712 people; the 220 − age formula underestimates it in older adults).' },
  { id: 'sharman2015', citation: 'Sharman, J. E., & LaGerche, A. (2015). Exercise blood pressure: clinical relevance and correct measurement. Journal of Human Hypertension, 29(6), 351-358 (normal systolic rise about 10 ± 2 mmHg per MET; 250/115 mmHg as the stopping thresholds).' },
  { id: 'palatini1988', citation: 'Palatini, P. (1988). Blood pressure behaviour during physical activity. Sports Medicine, 5(6), 353-374 (systolic rises 50 to 70 mmHg in dynamic exercise with little change in diastolic in normotensive people; isometric effort raises both systolic and diastolic pressure).' },
  { id: 'fletcher2013', citation: 'Fletcher, G. F., Ades, P. A., Kligfield, P., et al. (2013). Exercise standards for testing and training: a scientific statement from the American Heart Association. Circulation, 128(8), 873-934 (indications to stop a test: moderate to severe angina; systolic fall of more than 10 mmHg despite more work; nervous system symptoms; signs of poor perfusion; hypertensive response over 250/115 mmHg).' },
  { id: 'cr-prescription', citation: 'Exercise prescription in cardiac rehabilitation: intensity 40–80% of heart rate reserve or VO2 reserve; without an exercise test, resting heart rate + 20–30 beats/min and an effort rating of 11–14; 3–5 days a week, 20–60 minutes. Reviews in Journal of Clinical Medicine / Sports (PMC7344739) and the US clinic survey (PMC8938824).' },
  { id: 'wells2003', citation: 'Wells, P. S., Anderson, D. R., Rodger, M., et al. (2003). Evaluation of D-dimer in the diagnosis of suspected deep-vein thrombosis. New England Journal of Medicine, 349(13), 1227-1235 (the modified Wells score: 2 or more "likely", 1 or less "unlikely"); the item list as tabulated in World Journal of Emergency Surgery (doi 10.1186/s13017-016-0078-1).' },
  { id: 'rcem-dvt', citation: 'Deep vein thrombosis: anatomy and pathophysiology (low-flow areas such as the soleal sinuses, valve pockets and venous confluences are common sites; clot is most often found in the calf veins and can spread into the popliteal, femoral and iliac veins; Virchow\'s triad). RCEM Learning. https://www.rcemlearning.co.uk/modules/deep-vein-thrombosis/lessons/anatomy-and-pathophysiology-2/' },
  { id: 'aboyans2012', citation: 'Aboyans, V., Criqui, M. H., Abraham, P., et al. (2012). Measurement and interpretation of the ankle-brachial index: a scientific statement from the American Heart Association. Circulation, 126(24), 2890-2909; summarised in American Family Physician 2013;88(12):866-867 (rest 5–10 minutes lying, no smoking 2 hours, cuff at least 40% of the limb girth with its lower edge 2 cm above the medial malleolus, Doppler at 45–60°, inflate 20 mmHg past the loss of signal, deflate at once if still heard at 300 mmHg; the higher ankle pressure over the higher arm pressure; 0.90 or less = PAD, 0.91–0.99 borderline, 1.00–1.40 normal, over 1.40 non-compressible; after exercise a fall of more than 30 mmHg or 20%).' },
  { id: 'isl-staging', citation: 'International Society of Lymphology (2003; 2020). The diagnosis and treatment of peripheral lymphedema: consensus document. Lymphology 36, 84-91; 53, 3-19 (stage 0 latent; I fluid relatively rich in protein that goes down with elevation, may pit; II elevation rarely reduces it, pits, late II fibrosis; III lymphostatic elephantiasis, no pitting, skin changes).' },
  { id: 'ezzo2015', citation: 'Ezzo, J., Manheimer, E., McNeely, M. L., et al. (2015). Manual lymphatic drainage for lymphedema following breast cancer treatment. Cochrane Database of Systematic Reviews, 5, CD003475 (MLD added a further 7.11% reduction to compression bandaging; safe; mild to moderate lymphoedema may benefit most).' },
  { id: 'mld-sequence', citation: 'Self manual lymph drainage of the arm and of the leg: work proximal to distal, clearing closest to the heart first (neck, deep abdominal nodes), then rerouting fluid to working nodes in the opposite armpit, the same-side groin or the neck when nodes have been removed, with light skin stretching. MD Anderson Cancer Center teaching videos (transcripts); watershed and anastomosis teaching notes (Academy of Lymphatic Studies).' },
);
const HL = 'Kinesiology · Heart, lungs and circulation';
const CARDIO_TIER = 'Real Z-Anatomy parts on the atlas body: bones, skin shells, the heart chambers and valve leaflets, the lung lobes, the trachea and bronchi, and the right limb arteries and veins. Landmarks are found on the bones and distances measured on the meshes. Drawn simply: the stethoscope, cuffs, probes, treadmill, clots, effusion, lymph nodes and swelling.';
const HEART_CAM = { position: [-0.22, 1.3, 0.78] as [number, number, number], target: [0.02, 1.24, 0.06] as [number, number, number] };
const LUNG_CAM = { position: [-0.32, 1.27, 0.95] as [number, number, number], target: [0, 1.22, 0] as [number, number, number] };
const EX_CAM = { position: [-1.55, 1.35, 1.25] as [number, number, number], target: [0.05, 1.0, 0.2] as [number, number, number] };
const DVT_CAM = { position: [-0.55, 0.62, 1.15] as [number, number, number], target: [0.05, 0.5, 0] as [number, number, number] };
const ABI_CAM = { position: [1.25, 1.85, 0.85] as [number, number, number], target: [-0.12, 0.9, 0.12] as [number, number, number] };
const LYMPH_CAM = { position: [-0.75, 1.1, 2.05] as [number, number, number], target: [0, 1.0, 0] as [number, number, number] };

const heartAusC: Concept = {
  ...custom('heart-auscultation', 'Auscultation of the heart: the listening areas and the valves under them', HL,
    ['heart auscultation', 'cardiac auscultation', 'auscultation of the heart', 'auscultation points', 'aortic area', 'pulmonic area', 'pulmonary area', 'tricuspid area', 'mitral area', 'erbs point', 'heart sounds', 'apex beat'],
    'kine-cardio', { mode: 'heart' }, HEART_CAM,
    'The real chest of the atlas body from the front, with the heart chambers and valve leaflets inside the see-through ribs. Choose a listening area: its place is found on the bones (intercostal space, sternal border, midclavicular line) and put on the skin, and the valve it is named after is shown in purple with the distance measured. Play to see the beat: the leaflets light up as they close (S1, then S2).',
    { tier: 'real', tierNote: CARDIO_TIER, controls: [
      ch('site', 'Listening area', 'aortic', Object.entries(HEART_SITES).map(([k, v]) => [k, v.label] as [string, string])),
      slider('beat', 'Point in the heartbeat', 18, 0, 100, '%', 'S1 is at 0–7%, S2 at 34–42%; the ventricles contract between them (teaching timing).'),
      { ...toggle('valveLine', 'Line from the listening point to the valve', 'With the depth of the valve behind the chest wall.'), default: true },
    ],
    predict: [{ question: 'The aortic area is in the right 2nd intercostal space. Is the aortic valve directly under it?', options: ['No: the valve lies lower and nearer the midline, behind the sternum', 'Yes: straight under the stethoscope', 'No: it lies on the left of the chest'], answer: 0, explain: 'The listening areas are where each valve\'s sound is carried best by the blood flow beyond it, not the surface projection of the valve: the aortic valve sits deep behind the sternum, lower down; the line on the model measures the gap.', setup: { site: 'aortic', valveLine: false }, reveal: { site: 'aortic', valveLine: true } },
      { question: 'Where is S1 ("lub") usually loudest?', options: ['At the apex (mitral area)', 'At the base (aortic area)', 'Above the clavicle'], answer: 0, explain: 'S1 is the closure of the mitral and tricuspid valves and is loudest toward the apex; S2 (aortic and pulmonary closure) is loudest at the base.', setup: { site: 'aortic', beat: 50 }, reveal: { site: 'mitral', beat: 3 } }],
    presets: [{ when: '\\baortic\\b', values: { site: 'aortic' } }, { when: '\\bpulmon(ic|ary) (area|valve|point)\\b', values: { site: 'pulmonary' } }, { when: '\\berb\\W?s? point\\b', values: { site: 'erb' } }, { when: '\\btricuspid\\b', values: { site: 'tricuspid' } }, { when: '\\b(mitral|apex|apical)\\b', values: { site: 'mitral' } }, { when: '\\bs1\\b|\\blub\\b', values: { beat: 3 } }, { when: '\\bs2\\b|\\bdub\\b', values: { beat: 38 } }] },
    [{ text: 'The aortic area is the right 2nd intercostal space and the pulmonic area the left 2nd, both at the sternal border; Erb\'s point is the left 3rd space at the sternal border; the tricuspid area the left 4th (some sources 4th or 5th) at the lower sternal border; the mitral area the 5th space in the midclavicular line.', sourceIds: ['kenhub-auscultation', 'auscultation-sites'] },
     { text: 'S1 is the closure of the mitral and tricuspid valves and is loudest at the apex; S2 is the closure of the aortic and pulmonary valves and is loudest at the base; murmurs from the left heart are louder in expiration and from the right heart in inspiration.', sourceIds: ['kenhub-auscultation', 'auscultation-sites', 'bates'] },
     { text: 'The listening points are found on the atlas bones and the valve positions and distances are measured on the Z-Anatomy heart; the beat timing and the size of the squeeze are teaching values.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(cardiac|heart) auscultation\\b', '\\bauscultat\\w* (of )?(the )?heart\\b', '\\b(aortic|pulmonic|pulmonary|tricuspid|mitral) (area|point)s?\\b', '\\berb\\W?s? point\\b[^.]{0,40}\\b(heart|murmur|sound|sternal|intercostal|auscult\\w*)\\b', '\\bheart sounds?\\b', '\\b(first|second) heart sound\\b', '\\bapex beat\\b', '\\bmurmurs?\\b'],
  avoid: ['\\b(brachial plexus|nerve|suprascapular|palsy)\\b'],
};
const lungAusC: Concept = {
  ...custom('lung-auscultation', 'Auscultation of the lungs: listening points, lobes and what is heard', HL,
    ['lung auscultation', 'auscultation of the lungs', 'chest auscultation', 'breath sounds', 'vesicular breath sounds', 'bronchial breath sounds', 'pleural effusion', 'lobar consolidation', 'surface markings of the lungs', 'oblique fissure', 'horizontal fissure'],
    'kine-cardio', { mode: 'lung' }, LUNG_CAM,
    'The atlas body with its real lung lobes inside the see-through chest. Choose a listening point (front, side or back) and side: the body turns so the point faces you, and a line from the skin into the lung meshes finds the lobe under it. Add a pleural effusion or a consolidation of the lower lobe (drawn) to change what is heard.',
    { tier: 'real', tierNote: CARDIO_TIER, controls: [
      ch('point', 'Listening point', 'ant-mid', Object.entries(LUNG_POINTS).map(([k, v]) => [k, v.label] as [string, string])),
      ch('side', 'Side', 'right', [['right', 'Right'], ['left', 'Left']]),
      ch('finding', 'Finding', 'normal', [['normal', 'Healthy lung'], ['effusion', 'Pleural effusion (fluid at the base)'], ['consol', 'Consolidation of the lower lobe']]),
    ],
    predict: [{ question: 'You listen at the back on the right, below the shoulder blade. Which lobe is mainly under the stethoscope?', options: ['The right lower lobe', 'The right middle lobe', 'The right upper lobe'], answer: 0, explain: 'From the back, below about T3 you are over the lower lobes; the right middle lobe lies at the front and side and does not reach the back.', setup: { point: 'ant-mid', side: 'right' }, reveal: { point: 'back-lower', side: 'right' } },
      { question: 'With fluid collected at the right lung base, what do you hear over it at the lower back?', options: ['Breath sounds quiet or absent', 'Louder vesicular sounds', 'No change'], answer: 0, explain: 'Fluid between the lung and the chest wall damps the sound: breath sounds are reduced or absent and the note is dull when tapped; just above the fluid they may sound bronchial.', setup: { point: 'back-lower', side: 'right', finding: 'normal' }, reveal: { point: 'back-lower', side: 'right', finding: 'effusion' } }],
    presets: [{ when: '\\bleft\\b', values: { side: 'left' } }, { when: '\\bright\\b', values: { side: 'right' } }, { when: '\\b(effusion|fluid)\\b', values: { finding: 'effusion', point: 'back-lower' } }, { when: '\\b(consolidat\\w*|pneumonia|bronchial breath\\w*)\\b', values: { finding: 'consol', point: 'back-lower' } }, { when: '\\b(apex|apical|supraclavicular)\\b', values: { point: 'apex' } }, { when: '\\b(back|posterior)\\b', values: { point: 'back-mid' } }, { when: '\\b(axilla\\w*|lateral|side)\\b', values: { point: 'lat' } }, { when: '\\bmiddle lobe\\b', values: { point: 'ant-mid', side: 'right' } }, { when: '\\b(lower lobe|base|bases|basal)\\b', values: { point: 'back-lower' } }] },
    [{ text: 'The lower border of the lung crosses the 6th rib in the midclavicular line, the 8th in the midaxillary line and the 10th at the back; the oblique fissure runs from about the level of the T3 spine to the 6th costal cartilage, and the horizontal fissure on the right follows the 4th costal cartilage to the 5th rib in the midaxillary line.', sourceIds: ['lung-surface'] },
     { text: 'Normal (vesicular) breath sounds are soft and low-pitched; over an effusion they are reduced or absent with a dull percussion note; over consolidation they become bronchial; compare each point with the same point on the other side.', sourceIds: ['bates'] },
     { text: 'The lobe under each point is found with a line from the atlas skin into the Z-Anatomy lung meshes; the effusion and consolidation are drawn; the listening points follow the usual teaching and people differ.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\b(lung|chest|respiratory) auscultation\\b', '\\bauscultat\\w* (of )?(the )?(lungs?|chest)\\b', '\\bbreath sounds?\\b', '\\b(vesicular|bronchial) breath\\w*\\b', '\\bpleural effusion\\b', '\\b(lobar )?consolidation\\b[^.]{0,30}\\b(lung|lobe|pneumonia|breath\\w*|auscult\\w*|percussion)\\b', '\\begophony\\b', '\\bsurface markings? of the lungs?\\b', '\\b(oblique|horizontal) fissure\\b', '\\bcrackles\\b'],
  avoid: ['\\b(postural drainage|drainage position\\w*)\\b'],
};
const acbtC: Concept = {
  ...custom('active-cycle-breathing', 'Active cycle of breathing: breathing control, deep breaths and huffs', HL,
    ['active cycle of breathing', 'active cycle of breathing techniques', 'acbt', 'huffing', 'huff', 'forced expiration technique', 'forced expiratory technique', 'equal pressure point', 'airway clearance', 'sputum clearance'],
    'kine-breath', { mode: 'acbt' }, BREATH_CAM,
    'The real rib cage with the atlas trachea and right bronchial tree (the smaller airways beyond the segmental bronchus are drawn simply). Choose a part of the cycle and play it. In a huff or cough the equal pressure point is drawn on the airway: on the mouth side the airway is squeezed and the air is fast (orange); as the lungs empty, the point moves out toward the smaller airways. Place the mucus and see which breath moves it.',
    { tier: 'real', tierNote: BREATH_TIER + ' The airway is the real Z-Anatomy trachea and right bronchi; the place of the equal pressure point for each lung volume and the lung volume of each part are teaching values.', controls: [
      ch('part', 'Part of the cycle', 'low', [['bc', 'Breathing control'], ['tee', 'Deep breathing (thoracic expansion)'], ['low', 'Huff from a normal breath in (long huff)'], ['high', 'Huff from a deep breath in (short huff)'], ['cough', 'Cough']]),
      ch('mucus', 'Where the mucus is', 'small', [['small', 'Smaller airways (lower lobe)'], ['segmental', 'Segmental bronchus'], ['central', 'Main bronchus (central)']]),
      slider('time', 'Point in the breath', 60, 0, 100, '%', 'From the start to the end of this part.', 5),
    ],
    predict: [{ question: 'Mucus is in the smaller airways of the lower lobe. Which huff is more likely to move it?', options: ['A long huff from a normal-sized breath in', 'A short huff from a deep breath in', 'A strong cough'], answer: 0, explain: 'As the lungs empty during a long huff, the equal pressure point moves out toward the smaller airways, so the squeeze and the fast air reach the mucus; a short huff or a cough from high lung volume squeezes mainly the central airways.', setup: { part: 'high', mucus: 'small', time: 100 }, reveal: { part: 'low', mucus: 'small', time: 100 } },
      { question: 'What do the deep breaths (thoracic expansion exercises) do for the mucus?', options: ['Get air in behind it, ready for the huff', 'Push it straight out', 'Nothing useful'], answer: 0, explain: 'Deep breaths with a short hold fill the lung behind the mucus; the forced breath out that follows then carries it up; breathing control in between rests the airways.', setup: { part: 'bc', mucus: 'segmental' }, reveal: { part: 'tee', mucus: 'segmental', time: 50 } }],
    presets: [{ when: '\\bbreathing control\\b|\\brelaxed breathing\\b', values: { part: 'bc' } }, { when: '\\bforced expirat\\w*|\\bfet\\b', values: { part: 'low' } }, { when: '\\b(thoracic expansion|deep breath\\w*)\\b', values: { part: 'tee' } }, { when: '\\b(long|small|low[- ]volume|mid[- ]volume) huff\\w*\\b|\\bhuff\\w* from (a )?(small|normal|low)\\b', values: { part: 'low' } }, { when: '\\b(short|big|high[- ]volume) huff\\w*\\b|\\bhuff\\w* from (a )?(deep|big|high)\\b', values: { part: 'high' } }, { when: '\\bcough\\w*\\b', values: { part: 'cough', mucus: 'central' } }, { when: '\\b(peripheral|small(er)? airways?|distal)\\b', values: { mucus: 'small' } }, { when: '\\b(central|large(r)? airways?|main bronch\\w*|proximal)\\b', values: { mucus: 'central' } }] },
    [{ text: 'The active cycle of breathing techniques combines breathing control (relaxed breathing with the lower chest), thoracic expansion exercises (a deep breath in with a short hold, then a relaxed breath out, about 3 or 4 times) and the forced expiration technique (one or two huffs through an open mouth and throat, followed by breathing control); excessive coughing is avoided.', sourceIds: ['acbt-leaflets', 'pryor2008'] },
     { text: 'A huff from a smaller breath in, held out longer, moves sputum from lower and more peripheral airways; a huff from a big breath in, kept short, moves sputum that is higher up; the size of the breath and the length of the huff are chosen by the physiotherapist.', sourceIds: ['acbt-leaflets'] },
     { text: 'In a forced breath out the airway is squeezed on the mouth side of the equal pressure point, where the air moves fastest; the point moves toward the smaller airways as lung volume falls. Its position for each lung volume on the real airway is a teaching value.', sourceIds: ['pryor2008', 'z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bactive cycle of breathing\\w*\\b', '\\bacbt\\b', '\\bhuff\\w*\\b', '\\bforced expirat\\w* technique\\b', '\\bequal pressure point\\w*\\b', '\\b(airway|sputum|secretion) clearance\\b(?!\\W+position)'],
};
const exHrBpC: Concept = {
  ...custom('exercise-heart-rate-bp', 'Heart rate and blood pressure in exercise', HL,
    ['heart rate response to exercise', 'blood pressure response to exercise', 'blood pressure during exercise', 'maximum heart rate', 'maximal heart rate', 'age predicted maximum heart rate', '220 minus age', 'tanaka formula', 'beta blocker and exercise', 'isometric exercise and blood pressure'],
    'kine-cardio', { mode: 'exhr' }, EX_CAM,
    'The atlas body walking on a treadmill (or holding a box still), with the beating heart inside the see-through chest and a blood pressure cuff on the left arm. Raise the intensity: heart rate and blood pressure follow, drawn as curves with the stopping line. Compare walking with a static hold, change the age, or add a beta-blocker.',
    { tier: 'real', tierNote: CARDIO_TIER + ' The heart rate and blood pressure curves are teaching values built on the sourced rules (Tanaka; about 10 mmHg per MET).', controls: [
      ch('type', 'Exercise', 'dynamic', [['dynamic', 'Walking (dynamic)'], ['static', 'Holding a box still (static)']]),
      slider('intensity', 'Intensity', 50, 0, 100, '%', 'Walking: % of the heart rate reserve. Holding: % of the strongest hold.', 5),
      slider('age', 'Age', 50, 18, 90, ' years'),
      toggle('beta', 'On a beta-blocker', 'Lower resting and exercise heart rate.'),
    ],
    predict: [{ question: 'In walking, what happens to diastolic pressure as the work rises?', options: ['It stays about the same or falls a little', 'It rises as much as systolic', 'It falls to zero'], answer: 0, explain: 'The vessels of the working muscles widen, so resistance falls: systolic pressure rises with the work (about 10 mmHg for each MET) while diastolic stays the same or falls slightly.', setup: { type: 'dynamic', intensity: 10 }, reveal: { type: 'dynamic', intensity: 80 } },
      { question: 'Compared with walking, a hard static hold raises:', options: ['Both systolic and diastolic pressure, with a smaller rise in heart rate', 'Heart rate much more', 'Nothing'], answer: 0, explain: 'In a hold the squeezed muscles press on their own vessels and the body tightens its vessels by reflex, so diastolic rises as well as systolic; the heart rate rises less than in walking.', setup: { type: 'dynamic', intensity: 60 }, reveal: { type: 'static', intensity: 60 } }],
    presets: [{ when: '\\b(isometric|static|hold\\w*|handgrip)\\b', values: { type: 'static', intensity: 60 } }, { when: '\\b(walk\\w*|treadmill|dynamic|aerobic|cycl\\w*|running)\\b', values: { type: 'dynamic' } }, { when: '\\bbeta[- ]?blocker\\w*\\b', values: { beta: true } }, { when: '\\b(older|elderly|aged 70)\\b', values: { age: 75 } }, { when: '\\b(maximal|maximum|peak|max)\\b', values: { intensity: 100 } }] },
    [{ text: 'Maximum heart rate can be estimated as 208 − 0.7 × age (a meta-analysis of 351 studies); the 220 − age formula underestimates it in older adults; both are averages.', sourceIds: ['tanaka2001'] },
     { text: 'In dynamic exercise systolic pressure normally rises about 10 ± 2 mmHg per MET while diastolic stays the same or falls slightly; isometric effort raises both systolic and diastolic pressure.', sourceIds: ['sharman2015', 'palatini1988'] },
     { text: 'A test or session is stopped for moderate to severe angina, a fall in systolic pressure of more than 10 mmHg despite more work, nervous system symptoms, signs of poor perfusion, or a hypertensive response over 250/115 mmHg.', sourceIds: ['fletcher2013', 'sharman2015'] },
     { text: 'The resting values (70 beats/min, 120/80 mmHg), the straight-line rise, the static-hold values, the beta-blocker effect and the treadmill speed and grade are teaching values.', sourceIds: ['tanaka2001'], status: 'illustrative' }]),
  patterns: ['\\b(heart rate|blood pressure|systolic|diastolic)\\b[^.]{0,30}\\b(response|rises?|rising|changes?|falls?)\\b[^.]{0,20}\\b(to|during|with|in)\\b[^.]{0,15}\\b(exercise|exertion|activity|walking|work)\\b', '\\b(blood pressure|heart rate) (during|in|with) (exercise|exertion)\\b', '\\bmax(imal|imum)? heart rate\\b', '\\b220\\W*(minus|-|−)\\W*age\\b', '\\btanaka\\b', '\\b(isometric|static)\\b[^.]{0,40}\\b(blood pressure|systolic|diastolic)\\b', '\\bbeta[- ]?blockers?\\b[^.]{0,40}\\b(exercise|heart rate)\\b'],
  avoid: ['\\bcardiac rehab\\w*\\b', '\\bkarvonen\\b', '\\bheart rate reserve\\b[^.]{0,30}\\b(target|zone|train\\w*)\\b'],
};
const rehabC: Concept = {
  ...custom('cardiac-rehabilitation', 'Cardiac rehabilitation: phases, target heart rate and when to stop', HL,
    ['cardiac rehabilitation', 'cardiac rehab', 'heart rate reserve', 'karvonen formula', 'karvonen', 'target heart rate', 'training heart rate zone', 'rating of perceived exertion', 'borg scale', 'warning signs to stop exercise', 'phase ii cardiac rehabilitation'],
    'kine-cardio', { mode: 'rehab' }, EX_CAM,
    'The atlas body exercising in each phase of cardiac rehabilitation (short walks on the ward, supervised treadmill exercise, walking in the community), with the beating heart inside the chest. Set the target as a share of the heart rate reserve and the age: the target heart rate is worked out with the Karvonen formula. Choose a warning sign: the person stops and the screen says what to do.',
    { tier: 'real', tierNote: CARDIO_TIER + ' The walking speeds and the resting heart rate are teaching values; the formula and the ranges are sourced.', controls: [
      ch('phase', 'Phase', '2', [['1', 'Phase I (in hospital)'], ['2', 'Phase II (supervised outpatient)'], ['3', 'Phase III to IV (maintenance)']]),
      slider('zone', 'Target intensity', 60, 20, 95, '% of the reserve', undefined, 5),
      slider('age', 'Age', 60, 18, 90, ' years'),
      ch('sign', 'Warning sign', 'none', [['none', 'None'], ['angina', 'Chest pain (angina)'], ['sbpdrop', 'Systolic pressure falls as the work rises'], ['hyper', 'Systolic over 250 or diastolic over 115'], ['dizzy', 'Dizziness, unsteadiness or pallor'], ['breath', 'Severe breathlessness, wheeze or leg cramps']]),
    ],
    predict: [{ question: 'Resting heart rate 70, estimated maximum 166 (age 60). What is the target at 60% of the heart rate reserve?', options: ['About 128 beats/min', 'About 100 beats/min', 'About 160 beats/min'], answer: 0, explain: 'Karvonen: 70 + 0.6 × (166 − 70) = 70 + 58 = 128. The reserve is the gap between resting and maximum.', setup: { phase: '2', zone: 40, age: 60, sign: 'none' }, reveal: { phase: '2', zone: 60, age: 60, sign: 'none' } },
      { question: 'During a session the systolic pressure falls as the treadmill speeds up, with chest pain. What should happen?', options: ['Stop the exercise and get the person assessed', 'Carry on more slowly', 'Speed up to see if it recovers'], answer: 0, explain: 'A fall in systolic pressure with rising work, especially with chest pain, can mean the heart is not coping: it is a reason to stop.', setup: { phase: '2', sign: 'none' }, reveal: { phase: '2', sign: 'sbpdrop' } }],
    presets: [{ when: '\\bphase (i|1|one)\\b|\\b(inpatient|in hospital|ward)\\b', values: { phase: '1' } }, { when: '\\bphase (ii|2|two)\\b|\\b(outpatient|supervised)\\b', values: { phase: '2' } }, { when: '\\bphase (iii|iv|3|4|three|four)\\b|\\b(maintenance|community|home)\\b', values: { phase: '3' } }, { when: '\\bangina\\b|\\bchest pain\\b', values: { sign: 'angina' } }, { when: '\\b(fall|drop)\\w* in systolic\\b|\\bsystolic\\b[^.]{0,20}\\b(falls?|drops?)\\b', values: { sign: 'sbpdrop' } }, { when: '\\b(250|hypertensive response)\\b', values: { sign: 'hyper' } }, { when: '\\b(dizz\\w*|pallor|light[- ]headed\\w*|syncope|faint\\w*)\\b', values: { sign: 'dizzy' } }, { when: '\\b(breathless\\w*|wheez\\w*|claudication|cramp\\w*)\\b', values: { sign: 'breath' } }, { when: '\\b40\\s*%', values: { zone: 40 } }, { when: '\\b80\\s*%', values: { zone: 80 } }] },
    [{ text: 'Aerobic intensity in cardiac rehabilitation is usually set at 40–80% of the heart rate reserve (target = resting + intensity × (maximum − resting)); without an exercise test, early sessions often aim at the resting heart rate + 20–30 beats/min with an effort rating of 11–14 on the 6–20 scale; 3–5 days a week for 20–60 minutes.', sourceIds: ['cr-prescription'] },
     { text: 'Reasons to stop include moderate to severe angina, a fall in systolic pressure of more than 10 mmHg despite more work, nervous system symptoms such as dizziness or near fainting, signs of poor perfusion, and a hypertensive response over 250/115 mmHg.', sourceIds: ['fletcher2013'] },
     { text: 'The maximum heart rate is estimated by 208 − 0.7 × age; the resting heart rate and the walking speed for each intensity are teaching values; phases are named differently in different countries.', sourceIds: ['tanaka2001'], status: 'illustrative' }]),
  patterns: ['\\bcardiac rehab\\w*\\b', '\\bkarvonen\\b', '\\bheart rate reserve\\b', '\\btarget heart rate\\b', '\\btraining (heart rate )?zones?\\b', '\\b(rating of perceived exertion|borg( scale)?|rpe)\\b', '\\bwarning signs?\\b[^.]{0,30}\\b(stop|exercise|session)\\b', '\\b(stop|terminat\\w*) (the )?(exercise|session|test)\\b', '\\bangina\\b'],
};
const dvtC: Concept = {
  ...custom('dvt-wells-score', 'Deep vein thrombosis: where clots form and the Wells score', HL,
    ['deep vein thrombosis', 'deep venous thrombosis', 'dvt', 'wells score', 'wells criteria', 'virchows triad', 'virchow triad', 'pulmonary embolism', 'calf swelling', 'soleal sinus'],
    'kine-cardio', { mode: 'dvt' }, DVT_CAM,
    'The right leg of the atlas body from behind and inside, with the real deep veins (dark blue) and the great and small saphenous veins (light blue). Choose where the clot is (drawn): from the soleal sinus and calf veins up to the iliac veins. Tick the Wells items: calf or whole-leg swelling is put on the skin and the calf girth is measured 10 cm below the tibial tuberosity. Show where a piece that breaks off would go.',
    { tier: 'real', tierNote: CARDIO_TIER + ' The swelling size and the clot shapes are teaching drawings; the calf girth is measured on the swollen atlas skin.', controls: [
      ch('site', 'Where the clot is', 'calf', Object.entries(DVT_SITES).map(([k, v]) => [k, v.label] as [string, string])),
      ch('swell', 'Swelling', 'none', [['none', 'None'], ['calf', 'Calf'], ['whole', 'Whole leg']]),
      toggle('tender', 'Tender along the deep veins'),
      toggle('oedema', 'Pitting oedema in this leg'),
      toggle('veins', 'Collateral superficial veins (not varicose)'),
      slider('history', 'Other items present', 0, 0, 4, '', 'Active cancer; paralysis, paresis or recent cast; bedridden 3 days or more or major surgery in 12 weeks; previous DVT.'),
      toggle('alt', 'Another diagnosis at least as likely (−2)'),
      toggle('embolus', 'Show where a piece would travel'),
    ],
    predict: [{ question: 'Where do most leg clots start?', options: ['In the calf veins, in slow-flow places such as the soleal sinuses and valve pockets', 'In the femoral artery', 'In the great saphenous vein'], answer: 0, explain: 'Slow flow, damage to the vein wall and blood that clots easily (Virchow\'s triad) favour the soleal sinuses, the pockets beside the valves and the places where veins join; clots then spread up toward the popliteal and femoral veins.', setup: { site: 'fem', embolus: false }, reveal: { site: 'soleal', embolus: false } },
      { question: 'The calf is 3 cm bigger, it is tender along the deep veins and the person had surgery 3 weeks ago. Wells score?', options: ['3: DVT likely', '1: DVT unlikely', '0'], answer: 0, explain: 'One point each for calf swelling of 3 cm or more, tenderness along the deep veins and recent major surgery: 3, which is 2 or more, so "likely": an ultrasound scan is usually the next step.', setup: { site: 'calf', swell: 'none', tender: false, history: 0 }, reveal: { site: 'calf', swell: 'calf', tender: true, history: 1 } }],
    presets: [{ when: '\\bsoleal\\b', values: { site: 'soleal' } }, { when: '\\b(calf|distal|tibial|peroneal|fibular) (vein|dvt|clot|thromb)\\w*\\b', values: { site: 'calf' } }, { when: '\\bpopliteal\\b', values: { site: 'pop' } }, { when: '\\b(femoral|proximal)\\b', values: { site: 'fem' } }, { when: '\\b(iliac|iliofemoral)\\b', values: { site: 'iliac' } }, { when: '\\b(embol\\w*|breaks? off)\\b', values: { embolus: true } }, { when: '\\bcalf swelling\\b|\\b3 cm\\b', values: { swell: 'calf' } }, { when: '\\b(whole|entire) leg\\b', values: { swell: 'whole' } }, { when: '\\bpitting\\b', values: { oedema: true } }, { when: '\\btender\\w*\\b', values: { tender: true } }, { when: '\\bwells\\b', values: { swell: 'calf', tender: true, history: 1 } }] },
    [{ text: 'The Wells items each score 1 (active cancer; paralysis, paresis or recent cast; bedridden 3 days or more or major surgery within 12 weeks; tenderness along the deep veins; whole leg swollen; calf swelling of 3 cm or more measured 10 cm below the tibial tuberosity; pitting oedema in the symptomatic leg; collateral superficial veins; previous DVT) and an alternative diagnosis at least as likely scores −2; 2 or more is "DVT likely", 1 or less "unlikely".', sourceIds: ['wells2003'] },
     { text: 'Low-flow areas such as the soleal sinuses, valve pockets and venous confluences are common sites of clot formation; clot is most often found in the calf veins and can spread into the popliteal, femoral and iliac veins; Virchow\'s triad is stasis, a hypercoagulable state and damage to the vein wall.', sourceIds: ['rcem-dvt'] },
     { text: 'The veins are the Z-Anatomy deep and superficial veins of the right leg; the soleal sinus and the clots are drawn; the swelling is a teaching value and the girth is measured on the atlas skin.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bdeep (vein|venous) thromb\\w*\\b', '\\bdvt\\b', '\\bwells\\W*(score|criteria|rule)\\b', '\\bvirchow\\W*s?\\W*triad\\b', '\\bpulmonary embol\\w*\\b', '\\bsoleal (sinus\\w*|veins?)\\b', '\\bcalf (swelling|girth)\\b', '\\bvenous thrombo\\w*\\b'],
  avoid: ['\\b(tens|electrical stimulation|electrodes?|nmes|interferential|ultrasound therapy|shortwave|contraindicat\\w*)\\b'],
};
const abiC: Concept = {
  ...custom('ankle-brachial-index', 'Ankle-brachial index: how it is measured and what the values mean', HL,
    ['ankle brachial index', 'ankle-brachial index', 'abi', 'ankle brachial pressure index', 'abpi', 'peripheral arterial disease', 'peripheral artery disease', 'intermittent claudication', 'non-compressible arteries', 'doppler ankle pressure'],
    'kine-cardio', { mode: 'abi' }, ABI_CAM,
    'The atlas body lying on its back, with the real arteries of the right arm and leg. A cuff is on the upper arm and one on the ankle (its width worked out from the ankle girth measured on the skin), and a Doppler probe over the brachial artery and the posterior tibial or dorsalis pedis artery. Narrow the femoral artery or make the arteries stiff: the ankle pressure and the index change, with the value bands.',
    { tier: 'real', tierNote: CARDIO_TIER + ' The ankle pressure for each narrowing and the stiff-artery reading are teaching values; the measuring steps and value bands are sourced.', controls: [
      slider('narrow', 'Femoral artery narrowing', 0, 0, 90, '%', 'Share of the diameter lost (drawn).', 5),
      toggle('stiff', 'Stiff (calcified) arteries', 'The cuff cannot squeeze them shut.'),
      ch('probe', 'Ankle artery', 'pt', [['pt', 'Posterior tibial (behind the medial malleolus)'], ['dp', 'Dorsalis pedis (top of the foot)']]),
      slider('arm', 'Right arm systolic', 130, 80, 220, ' mmHg', undefined, 2),
      slider('armL', 'Left arm systolic', 126, 80, 220, ' mmHg', 'The left arm is not drawn; the higher arm pressure is used.', 2),
      toggle('exercise', 'Repeat after walking'),
    ],
    predict: [{ question: 'The femoral artery is narrowed. Ankle pressures 105 (posterior tibial) and 101 (dorsalis pedis), arms 130 and 126 mmHg. What is the ABI and what does it mean?', options: ['0.81: peripheral artery disease', '0.78: borderline', '1.24: normal'], answer: 0, explain: 'Divide the higher ankle pressure by the higher arm pressure: 105 ÷ 130 = 0.81; 0.90 or less points to peripheral artery disease.', setup: { narrow: 0, stiff: false, arm: 130, armL: 126 }, reveal: { narrow: 70, stiff: false, arm: 130, armL: 126 } },
      { question: 'With stiff, calcified arteries (for example in long-standing diabetes), the ABI tends to be:', options: ['Falsely high, over 1.40', 'Falsely low', 'Accurate'], answer: 0, explain: 'The cuff cannot compress a stiff artery, so the pressure read is too high (over 1.40, or flow still heard at 300 mmHg); a toe-brachial index or imaging is then used.', setup: { narrow: 0, stiff: false }, reveal: { narrow: 0, stiff: true } }],
    presets: [{ when: '\\b(stiff|calcif\\w*|non-?compressible|diabet\\w*)\\b', values: { stiff: true } }, { when: '\\b(peripheral arter\\w* disease|pad|claudication|narrow\\w*|stenosis)\\b', values: { narrow: 75 } }, { when: '\\bdorsalis pedis\\b', values: { probe: 'dp' } }, { when: '\\bposterior tibial\\b', values: { probe: 'pt' } }, { when: '\\b(after|post)[- ]?(exercise|walking)\\b|\\btreadmill\\b', values: { exercise: true, narrow: 60 } }] },
    [{ text: 'The ABI is the higher ankle systolic pressure (posterior tibial or dorsalis pedis) divided by the higher arm pressure: 0.90 or less indicates peripheral artery disease, 0.91–0.99 is borderline, 1.00–1.40 normal and over 1.40 means non-compressible arteries.', sourceIds: ['aboyans2012'] },
     { text: 'Measure after 5–10 minutes lying down, no smoking for 2 hours, with a cuff at least 40% of the limb girth whose lower edge is 2 cm above the medial malleolus, a Doppler probe at 45–60° to the skin, inflating 20 mmHg past the loss of the signal; if flow is still heard at 300 mmHg deflate at once. After exercise a fall in ankle pressure of more than 30 mmHg or in the ABI of more than 20% supports the diagnosis.', sourceIds: ['aboyans2012'] },
     { text: 'The arteries are the Z-Anatomy arteries of the right limbs; the narrowing, cuffs and probes are drawn; the ankle pressure for each narrowing is a teaching value; the ankle girth for the cuff width is measured on the atlas skin.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bankle\\W*brachial\\b', '\\babp?i\\b', '\\bperipheral arter\\w* disease\\b', '\\b(intermittent|vascular) claudication\\b', '\\bnon-?compressible arter\\w*\\b', '\\b(doppler|ankle) (systolic )?pressures?\\b', '\\btoe\\W*brachial\\b'],
  avoid: ['\\bneurogenic claudication\\b', '\\bspinal stenosis\\b'],
};
const lymphC: Concept = {
  ...custom('lymphatic-drainage', 'Lymphoedema and manual lymphatic drainage: clear the nodes first, then stroke toward them', HL,
    ['lymphoedema', 'lymphedema', 'manual lymphatic drainage', 'manual lymph drainage', 'mld', 'complete decongestive therapy', 'complex decongestive therapy', 'lymph nodes', 'lymphatic watershed', 'breast cancer related lymphoedema', 'lymphatic system'],
    'kine-cardio', { mode: 'lymph' }, LYMPH_CAM,
    'The atlas body from the front with the main lymph node groups (drawn), the watershed lines on the skin of the trunk, and a swollen right arm or leg by stage (the girth measured on the skin). Step through the drainage: the neck first, then the nodes that will receive the fluid, the trunk across the watersheds when nodes have been removed, then the limb from its root to its end, always stroking toward the cleared area. Play to go through the steps.',
    { tier: 'real', tierNote: CARDIO_TIER + ' The node groups, watershed lines and stroke paths are drawings; the swelling for each stage is a teaching value.', controls: [
      ch('limb', 'Swollen limb', 'arm', [['arm', 'Right arm'], ['leg', 'Right leg']]),
      ch('stage', 'Stage (ISL)', '2', Object.entries(LYMPH_STAGES).map(([k, v]) => [k, v.label] as [string, string])),
      { ...toggle('removed', 'Nodes on that side removed (after cancer treatment)', 'The fluid is rerouted to working nodes.'), default: true },
      slider('step', 'Step of the drainage', 3, 0, 5, '', '1 neck, 2 working nodes, 3 trunk, 4 upper arm or thigh, 5 forearm and hand or lower leg and foot.'),
    ],
    predict: [{ question: 'In manual lymphatic drainage for a swollen arm, where do you start?', options: ['At the neck and the working nodes, nearest the body', 'At the hand, pushing fluid up the arm', 'In the middle of the forearm'], answer: 0, explain: 'Work proximal to distal: clear the neck and the nodes that will receive the fluid first, then the trunk, then the limb from its root to its end, always stroking toward the cleared area.', setup: { limb: 'arm', removed: true, step: 5 }, reveal: { limb: 'arm', removed: true, step: 1 } },
      { question: 'The right armpit nodes have been removed. Where is the fluid from the right arm led?', options: ['Across the chest to the left armpit and down to the right groin', 'Into the right armpit as usual', 'Down the arm to the hand'], answer: 0, explain: 'With the right axillary nodes gone, the strokes lead fluid across the watersheds through small connecting vessels to working nodes: the other armpit and the groin on the same side.', setup: { limb: 'arm', removed: false, step: 2 }, reveal: { limb: 'arm', removed: true, step: 3 } }],
    presets: [{ when: '\\b(leg|lower limb|groin|inguinal)\\b', values: { limb: 'leg' } }, { when: '\\b(arm|upper limb|axilla\\w*|armpit|breast)\\b', values: { limb: 'arm' } }, { when: '\\bstage (0|zero)\\b|\\blatent\\b', values: { stage: '0' } }, { when: '\\bstage (i|1|one)\\b', values: { stage: '1' } }, { when: '\\bstage (ii|2|two)\\b', values: { stage: '2' } }, { when: '\\bstage (iii|3|three)\\b|\\belephantiasis\\b', values: { stage: '3' } }, { when: '\\b(intact|primary) (nodes|lymphoedema|lymphedema)\\b', values: { removed: false } }, { when: '\\b(removed|dissection|breast cancer|mastectomy|secondary)\\b', values: { removed: true } }, { when: '\\b(neck|terminus|start|begin)\\b', values: { step: 1 } }, { when: '\\b(watershed\\w*|anastomos\\w*|trunk)\\b', values: { step: 3 } }] },
    [{ text: 'Lymphoedema is staged 0 (latent: impaired transport, no swelling), I (fluid relatively rich in protein that goes down with elevation; may pit), II (elevation rarely reduces it; pitting, then fibrosis late in the stage) and III (lymphostatic elephantiasis: no pitting, skin thickening, fat deposits, warty overgrowths).', sourceIds: ['isl-staging'] },
     { text: 'Manual lymph drainage works proximal to distal: clear closest to the heart first (the neck and deep abdominal nodes), then the working nodes, rerouting fluid across the watersheds to the opposite armpit or the same-side groin when nodes have been removed, then the limb, with light skin stretching.', sourceIds: ['mld-sequence'] },
     { text: 'MLD is part of complete decongestive therapy with compression, skin care and exercise; in a Cochrane review it was safe and added a further 7.11% reduction to compression bandaging, with people with mild to moderate lymphoedema perhaps benefiting most.', sourceIds: ['ezzo2015'] },
     { text: 'The node groups, watershed lines and strokes are drawn on the atlas body; the swelling for each stage is a teaching value and the girth is measured on the atlas skin.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\blymph(o)?edema\\b', '\\bmanual lymph(atic)? drainage\\b', '\\bmld\\b', '\\b(complete|complex) decongestive\\b', '\\blymph(atic)? watersheds?\\b', '\\blymph nodes?\\b', '\\blymphatic (system|vessels?|drainage)\\b'],
};
for (const c of [heartAusC, lungAusC, acbtC, exHrBpC, rehabC, dvtC, abiC, lymphC]) c.theme = HL;
kinesiologyPack.concepts.push(heartAusC, lungAusC, acbtC, exHrBpC, rehabC, dvtC, abiC, lymphC);
noteCtl('exercise-heart-rate-bp', 'age', { numbersOnly: true });
noteCtl('exercise-heart-rate-bp', 'beta', { numbersOnly: true });
noteCtl('cardiac-rehabilitation', 'age', { numbersOnly: true });
noteCtl('ankle-brachial-index', 'arm', { numbersOnly: true });
noteCtl('ankle-brachial-index', 'armL', { numbersOnly: true });
noteCtl('ankle-brachial-index', 'exercise', { numbersOnly: true });
noteCtl('dvt-wells-score', 'history', { numbersOnly: true });
noteCtl('dvt-wells-score', 'alt', { numbersOnly: true });
// active cycle and huff wording goes to the new view, not the breathing exercises; blood pressure with isometric work goes to
// the exercise view, not the muscle contraction views
tweak('breathing-exercises', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(active cycle|acbt|huff\\w*|forced expirat\\w*)\\b']; });
tweak('contraction-types', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(blood pressure|systolic|diastolic|heart rate)\\b']; });
tweak('static-dynamic-work', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(blood pressure|systolic|diastolic|heart rate)\\b']; });
// end of Stage 77
// Stage 78: skin, referred pain and exercise prescription (the last stage). One new builder kineSkinRx.ts (key kine-skinrx,
// modes pi, burn, refer, fitt, rm, prog) on the atlas body. Sources: NPIAP 2016 staging (as printed in the 3M staging card and
// Provider magazine); burn positioning (Burns & Trauma 2015 table; teaching summaries); Goodman and Snyder (visceral referral
// patterns; red flags appendix); WHO 2020 (Bull et al.); ACSM 2009 and ACSM 2026 position stands; Epley 1985; Brzycki 1993.
kinesiologyPack.sources.push(
  { id: 'npiap2016', citation: 'National Pressure Ulcer Advisory Panel (2016). Pressure injury stages: stage 1 non-blanchable erythema of intact skin; stage 2 partial-thickness skin loss with exposed dermis; stage 3 full-thickness skin loss (fat visible); stage 4 full-thickness skin and tissue loss (fascia, muscle, tendon, ligament, cartilage or bone exposed or palpable); unstageable (obscured by slough or eschar; stable heel eschar not removed); deep tissue pressure injury (persistent non-blanchable deep red, maroon or purple; damage at the bone-muscle interface). As printed in the 3M staging card and Provider magazine (July 2017).' },
  { id: 'burn-positioning', citation: 'Anti-contracture positioning after burns: neck flexion → slight extension without a pillow; shoulder adduction → abduction (about 90°, some sources 100–120°) with slight horizontal flexion; elbow flexion → extension; hip flexion → extension with 10–15° abduction and neutral rotation, prone lying; knee flexion → extension splint; ankle plantarflexion → neutral (90°); hand in the safe position (wrist 20–30° extension, MCP 70–90° flexion, IP extension). Burns & Trauma 2015 (doi 10.1186/s41038-015-0019-3, table 1) and burn rehabilitation teaching summaries; "the position of comfort is the position of deformity".' },
  { id: 'goodman-snyder', citation: 'Heick, J., & Lazaro, R. T. (Eds.). (2022). Goodman and Snyder\'s differential diagnosis for physical therapists: screening for referral (7th ed.). Elsevier (chapter 3, pain types and viscerogenic pain patterns; appendix of red flags), with the teaching summaries of its referral patterns (heart: substernal, left shoulder and arm, neck and jaw; diaphragm: shoulder tip, C3–C5; gallbladder: right upper abdomen, right shoulder and scapula; kidney: costovertebral angle, flank, groin; appendix: navel early (T10) then right lower quadrant; pancreas: epigastrium, mid back, left shoulder; spleen: left shoulder, Kehr\'s sign).' },
  { id: 'meei-referred', citation: 'What is referred pain (heart to left arm and jaw; gallbladder to right shoulder blade; kidney stones to groin and lower abdomen; appendicitis from the navel to the lower right abdomen; diaphragm to the top of the shoulder). Massachusetts Eye and Ear (Harvard) patient page.' },
  { id: 'who2020', citation: 'Bull, F. C., Al-Ansari, S. S., Biddle, S., et al. (2020). World Health Organization 2020 guidelines on physical activity and sedentary behaviour. British Journal of Sports Medicine, 54(24), 1451-1462 (adults: 150–300 min moderate or 75–150 min vigorous a week or an equivalent combination; more for extra benefit; muscle strengthening on 2 or more days; some activity is better than none).' },
  { id: 'acsm2009', citation: 'American College of Sports Medicine (2009). Position stand: progression models in resistance training for healthy adults. Medicine & Science in Sports & Exercise, 41(3), 687-708 (novices 8–12 RM; intermediate to advanced 1–12 RM with emphasis on 1–6 RM for strength; 6–12 RM emphasis for hypertrophy; 40–60% of 1RM for more than 15 repetitions for local endurance; 30–60% fast for upper-body power; raise the load 2–10% when 1–2 repetitions over the target can be done; novices 2–3 days a week).' },
  { id: 'acsm2026', citation: 'Currier, B. S., D\'Souza, A. C., Singh, M. A. F., et al., & Phillips, S. M. (2026). American College of Sports Medicine position stand. Resistance training prescription for muscle function, hypertrophy, and physical performance in healthy adults: an overview of reviews. Medicine & Science in Sports & Exercise, 58(4), 851-872 (137 reviews; any resistance training helps; about 80% of 1RM for 2–3 sets for strength; about 10 or more sets a week per muscle for hypertrophy, load matters little; 30–70% moved fast for power; train all major muscle groups at least twice a week).' },
  { id: 'rm-formulas', citation: 'Epley, B. (1985). Poundage chart. Boyd Epley Workout (1RM = w × (1 + r/30)); Brzycki, M. (1993). Strength testing: predicting a one-rep max from reps-to-fatigue. JOPERD, 64(1), 88-90 (1RM = w × 36/(37 − r)); the two agree at 10 repetitions and estimates are best from sets of 10 or fewer.' },
);
const SK = 'Kinesiology · Skin and referred pain';
const EXR = 'Kinesiology · Exercise prescription';
const SKRX_TIER = 'Real Z-Anatomy bones on the posed atlas skeleton (and, for referred pain, the real organs and skin shells). Drawn simply: the tissue block, bed, seat, treadmill, bar and plates, painted pain areas. Teaching values are listed in each view.';
const PI_CAM = { position: [-0.95, 1.35, 1.0] as [number, number, number], target: [0.18, 0.86, 0.02] as [number, number, number] };
const BURN_CAM = { position: [-1.7, 2.15, 1.05] as [number, number, number], target: [0, 0.78, 0] as [number, number, number] };
const REF_CAM = { position: [-0.3, 1.22, 1.55] as [number, number, number], target: [0, 1.12, 0] as [number, number, number] };
const FITT_CAM = { position: [-0.7, 1.3, 2.3] as [number, number, number], target: [0.55, 0.7, -0.1] as [number, number, number] };
const RM_CAM = { position: [-1.8, 1.3, 1.15] as [number, number, number], target: [0.1, 1.0, 0.15] as [number, number, number] };

const piC: Concept = {
  ...custom('pressure-injury-stages', 'Pressure injury stages: how deep the damage goes over a bony site', SK,
    ['pressure injury stages', 'pressure ulcer stages', 'staging pressure injuries', 'stage 1 pressure injury', 'stage 2 pressure injury', 'stage 3 pressure injury', 'stage 4 pressure injury', 'unstageable pressure injury', 'deep tissue pressure injury', 'deep tissue injury', 'non-blanchable erythema', 'npiap staging', 'slough and eschar'],
    'kine-skinrx', { mode: 'pi' }, PI_CAM,
    'The atlas skeleton lying or sitting so a common site takes the weight (sacrum, heel, back of the head, side of the hip, sitting bone); the site is found as the lowest part of that bone in the pose. Beside it a magnified block of tissue (drawn: epidermis, dermis, fat, muscle and fascia, bone) shows how deep the damage goes at each stage. For which bones take the weight in each position, see the positioning view.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      ch('site', 'Site', 'sacrum', Object.entries(PI_SITES).map(([k, v]) => [k, `${v.label} (${v.posLabel.toLowerCase()})`] as [string, string])),
      ch('stage', 'Stage', '2', Object.entries(PI_STAGES).map(([k, v]) => [k, v.label] as [string, string])),
    ],
    predict: [{ question: 'A wound over the sacrum shows yellow fat in its base, but no muscle or bone. What stage is it?', options: ['Stage 3', 'Stage 2', 'Stage 4'], answer: 0, explain: 'Stage 3 is full-thickness skin loss with fat visible; stage 2 stops in the dermis (no fat), stage 4 exposes fascia, muscle, tendon, ligament, cartilage or bone.', setup: { site: 'sacrum', stage: '2' }, reveal: { site: 'sacrum', stage: '3' } },
      { question: 'The skin over the heel is intact but a deep purple-maroon patch does not blanch. Which category fits?', options: ['Deep tissue pressure injury', 'Stage 1', 'Stage 2'], answer: 0, explain: 'Purple or maroon discolouration of intact skin points to deep tissue pressure injury: the damage starts at the bone-muscle interface and may open up; stage 1 is redness without the purple or maroon colour.', setup: { site: 'heel', stage: '1' }, reveal: { site: 'heel', stage: 'dtpi' } }],
    presets: [{ when: '\\bsacr\\w*|\\btail ?bone|coccy\\w*', values: { site: 'sacrum' } }, { when: '\\bheels?\\b|calcane\\w*', values: { site: 'heel' } }, { when: '\\bocciput|back of the head|occipital\\b', values: { site: 'occiput' } }, { when: '\\btrochanter\\w*|side lying|side of the hip', values: { site: 'trochanter' } }, { when: '\\bischi\\w*|sitting bone|wheelchair|sitting\\b', values: { site: 'ischium' } },
      { when: '\\bstage (1|i|one)\\b|non-?blanchable erythema', values: { stage: '1' } }, { when: '\\bstage (2|ii|two)\\b|partial[- ]thickness|blister', values: { stage: '2' } }, { when: '\\bstage (3|iii|three)\\b|full[- ]thickness skin loss', values: { stage: '3' } }, { when: '\\bstage (4|iv|four)\\b|exposed (bone|muscle|tendon)', values: { stage: '4' } }, { when: '\\bunstageable\\b|slough|eschar', values: { stage: 'unst' } }, { when: '\\bdeep tissue\\b|maroon|purple', values: { stage: 'dtpi' } }] },
    [{ text: 'NPIAP (2016) stages: 1, non-blanchable erythema of intact skin; 2, partial-thickness skin loss with exposed dermis; 3, full-thickness skin loss with fat visible; 4, full-thickness skin and tissue loss with fascia, muscle, tendon, ligament, cartilage or bone exposed or palpable; unstageable, the base obscured by slough or eschar; deep tissue pressure injury, persistent non-blanchable deep red, maroon or purple discolouration from damage at the bone-muscle interface.', sourceIds: ['npiap2016'] },
     { text: 'The depth of tissue damage varies by site; stable dry eschar on the heel is not softened or removed.', sourceIds: ['npiap2016'] },
     { text: 'The site is the lowest part of the real bone in the pose; the tissue block, its layer thicknesses and colours are teaching drawings, not to scale.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bstag(e|es|ing)\\b[^.]{0,40}\\bpressure (injur|ulcer|sore)\\w*\\b', '\\bpressure (injur|ulcer|sore)\\w*\\b[^.]{0,40}\\b(stag\\w*|unstageable|slough|eschar|deep tissue)\\b', '\\bunstageable\\b', '\\bdeep tissue (pressure )?injur\\w*\\b', '\\bnon-?blanchable (erythema|redness)\\b', '\\b(slough|eschar)\\b'],
};
const burnC: Concept = {
  ...custom('burn-positioning', 'Burn positioning: the anti-contracture positions', SK,
    ['burn positioning', 'anti-contracture positioning', 'anticontracture position', 'burn contracture', 'position of comfort', 'burns splinting', 'positioning after burns', 'burn rehabilitation', 'axillary burn', 'neck burn'],
    'kine-skinrx', { mode: 'burn' }, BURN_CAM,
    'The atlas skeleton lying on a bed. Compare the position of comfort (neck bent on a pillow, arms in, elbows, hips and knees bent, ankles pointing down) with the anti-contracture position. Choose the burned area: the bones under it turn orange and its joint is named with the position it should keep.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      ch('position', 'Position', 'anti', [['comfort', 'Position of comfort'], ['anti', 'Anti-contracture position']]),
      ch('area', 'Burned area', 'all', Object.entries(BURN_AREAS).map(([k, v]) => [k, v.label] as [string, string])),
    ],
    predict: [{ question: 'A burn of the front of the neck: how is the head positioned?', options: ['Neutral to slight extension, without a pillow', 'Flexed on two pillows for comfort', 'Turned to one side'], answer: 0, explain: 'The front of the neck contracts into flexion, so it is kept on stretch: neutral or slight extension with no pillow under the head.', setup: { position: 'comfort', area: 'neck' }, reveal: { position: 'anti', area: 'neck' } },
      { question: 'A burn of the armpit: which shoulder position prevents a contracture?', options: ['Abduction to about 90°, slightly forward', 'Arm held against the side', 'Full flexion above the head'], answer: 0, explain: 'The axilla contracts into adduction and internal rotation, so the arm is abducted (about 90°, slightly horizontally flexed) on an arm board or with a splint, watching for strain on the brachial plexus.', setup: { position: 'comfort', area: 'axilla' }, reveal: { position: 'anti', area: 'axilla' } }],
    presets: [{ when: '\\b(position of comfort|comfort position)\\b', values: { position: 'comfort' } }, { when: '\\banti-?contracture\\b|\\banti-?deformity\\b', values: { position: 'anti' } }, { when: '\\bneck\\b', values: { area: 'neck' } }, { when: '\\b(axilla\\w*|armpit|shoulder)\\b', values: { area: 'axilla' } }, { when: '\\b(elbow|antecubital)\\b', values: { area: 'elbow' } }, { when: '\\b(hip|groin)\\b', values: { area: 'hip' } }, { when: '\\b(knee|popliteal)\\b', values: { area: 'knee' } }, { when: '\\b(ankle|foot drop|plantarflex\\w*)\\b', values: { area: 'ankle' } }] },
    [{ text: 'Burned areas contract toward flexion and adduction (the position of comfort is the position of deformity); they are positioned on stretch: neck neutral to slight extension, shoulder abducted about 90° (sources give 90° to 120°) with slight horizontal flexion, elbow extended, hip extended with 10–15° abduction and neutral rotation, knee extended, ankle neutral at 90°, the hand in the safe position.', sourceIds: ['burn-positioning'] },
     { text: 'Positioning is kept with splints, pillows and wedges, alongside daily exercise; prone lying helps the hips.', sourceIds: ['burn-positioning'] },
     { text: 'The poses are teaching values on the real skeleton; the skin, dressings and splints are not drawn.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\bburns?\\b[^.]{0,40}\\b(position\\w*|contracture\\w*|splint\\w*)\\b', '\\b(anti-?contracture|anti-?deformity) position\\w*\\b', '\\bposition of comfort\\b', '\\b(position\\w*|splint\\w*)\\b[^.]{0,50}\\bburns?\\b'],
};
const referC: Concept = {
  ...custom('referred-pain', 'Visceral referred pain: where organ pain is felt, and the red flags', SK,
    ['referred pain', 'visceral referred pain', 'viscerogenic pain', 'referred pain patterns', 'kehrs sign', 'mcburneys point', 'cardiac referred pain', 'shoulder tip pain', 'red flag screening', 'screening for referral', 'visceral pain'],
    'kine-skinrx', { mode: 'refer' }, REF_CAM,
    'The atlas body with its skin drawn see-through. Choose an organ: the real atlas organ is shown inside, and the skin area where its pain is usually felt is painted red (placed from landmarks found on the bones). Turn to the back to see the back areas; for the appendix move the time from early to late. The red flags to refer are listed.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      ch('organ', 'Organ', 'heart', Object.entries(ORGANS).map(([k, v]) => [k, v.label] as [string, string])),
      ch('view', 'Seen from', 'front', [['front', 'Front'], ['back', 'Back']]),
      slider('time', 'Time since the pain began (appendix)', 0, 0, 100, '%', 'Early: around the navel; late: the right lower abdomen.', 5),
    ],
    predict: [{ question: 'Where is pain from the central diaphragm usually felt?', options: ['The top of the shoulder', 'The lower back', 'The groin'], answer: 0, explain: 'The phrenic nerve (C3 to C5) supplies the central diaphragm; the shoulder-tip skin shares those segments, so irritation (by blood, an inflamed gallbladder or spleen) is felt at the shoulder tip.', setup: { organ: 'heart', view: 'front' }, reveal: { organ: 'diaphragm', view: 'front' } },
      { question: 'Gallbladder pain is often felt at the back. Where?', options: ['Under the right shoulder blade', 'Over the left kidney', 'At the base of the neck on the left'], answer: 0, explain: 'The gallbladder refers to the right upper abdomen, under the right shoulder blade and to the right shoulder; check for links with meals, nausea or fever when shoulder pain does not behave like a shoulder problem.', setup: { organ: 'gallbladder', view: 'front' }, reveal: { organ: 'gallbladder', view: 'back' } }],
    presets: [{ when: '\\b(heart|cardiac|angina|myocardial)\\b', values: { organ: 'heart' } }, { when: '\\bdiaphragm\\w*|shoulder[- ]tip\\b', values: { organ: 'diaphragm' } }, { when: '\\bgall ?bladder|biliary|cholecyst\\w*', values: { organ: 'gallbladder', view: 'back' } }, { when: '\\b(kidney|renal|ureter\\w*|loin)\\b', values: { organ: 'kidney', view: 'back' } }, { when: '\\bappend\\w*|mcburney', values: { organ: 'appendix' } }, { when: '\\bpancrea\\w*', values: { organ: 'pancreas' } }, { when: '\\bspleen|splenic|kehr', values: { organ: 'spleen' } }, { when: '\\b(back|posterior)\\b', values: { view: 'back' } }, { when: '\\b(late|right (lower|iliac)|rlq|mcburney)', values: { time: 100 } }, { when: '\\b(early|navel|umbilic\\w*|periumbilical)\\b', values: { time: 0 } }] },
    [{ text: 'Viscerogenic pain patterns: the heart refers substernally, to the left shoulder and arm, the neck and jaw; the central diaphragm to the shoulder tip (C3 to C5); the gallbladder to the right upper abdomen, right shoulder and scapula; the kidney to the costovertebral angle, flank and groin; the appendix to the navel early (T10) then the right lower quadrant; the pancreas to the epigastrium, mid back and left shoulder; the spleen to the left shoulder (Kehr\'s sign).', sourceIds: ['goodman-snyder', 'meei-referred'] },
     { text: 'Red flags for a visceral source include pain of unknown cause, constant or intense or night pain, pain not changed by movement or treatment, and associated signs such as fever, sweating, nausea or changes in bowel or bladder.', sourceIds: ['goodman-snyder'] },
     { text: 'The organs are the real atlas meshes; the painted areas are placed from landmarks on the bones and are approximate; the left arm skin is a mirror copy of the atlas right arm.', sourceIds: ['z-anatomy'], status: 'illustrative' }]),
  patterns: ['\\breferred pain\\b', '\\bviscer(al|ogenic) (referred )?pain\\b', '\\bkehr\\W?s? sign\\b', '\\bmcburney\\W?s? point\\b', '\\b(refers?|referral|referred)\\b[^.]{0,40}\\b(shoulder|arm|jaw|scapula|groin|navel|back)\\b', '\\bscreening for (referral|red flags|medical)\\b'],
  avoid: ['\\b(dermatome|nerve root|radicul\\w*|sciatica|trigger points?|disc)\\b'],
};
const fittC: Concept = {
  ...custom('fitt-prescription', 'Exercise prescription with FITT: the weekly dose', EXR,
    ['fitt', 'fitt principle', 'fitt-vp', 'exercise prescription', 'frequency intensity time type', 'physical activity guidelines', 'who physical activity guidelines', '150 minutes a week', 'met minutes', 'aerobic exercise prescription'],
    'kine-skinrx', { mode: 'fitt' }, FITT_CAM,
    'The atlas skeleton walking on a treadmill, and the week drawn beside it as seven columns: each day\'s minutes (height) at the chosen intensity (colour), with a line for the weekly target spread over the days and small dumbbells on strength days. Change Frequency, Intensity, Time (Type: walking): the weekly dose is checked against the WHO guideline.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      slider('freq', 'Frequency', 5, 1, 7, ' days a week'),
      ch('intensity', 'Intensity', 'moderate', Object.entries(FITT_INT).map(([k, v]) => [k, v.label] as [string, string])),
      slider('time', 'Time', 30, 5, 120, ' min a session', undefined, 5),
      slider('strength', 'Muscle-strengthening days', 2, 0, 4, ' days a week'),
    ],
    predict: [{ question: 'Moderate walking 30 minutes on 5 days: does it meet the WHO aerobic guideline for adults?', options: ['Yes: 150 minutes a week', 'No: it needs 300 minutes', 'No: it must be vigorous'], answer: 0, explain: 'WHO 2020: 150–300 minutes of moderate (or 75–150 minutes of vigorous) activity a week, or an equivalent mix; 5 × 30 = 150 minutes.', setup: { freq: 2, intensity: 'moderate', time: 30 }, reveal: { freq: 5, intensity: 'moderate', time: 30 } },
      { question: 'How many minutes of vigorous activity a week give about the same as 150 minutes of moderate?', options: ['About 75', 'About 150', 'About 300'], answer: 0, explain: 'A minute of vigorous counts about as two of moderate, so 75–150 vigorous minutes match 150–300 moderate.', setup: { freq: 3, intensity: 'moderate', time: 25 }, reveal: { freq: 3, intensity: 'vigorous', time: 25 } }],
    presets: [{ when: '\\bvigorous\\b|\\brunning\\b|\\bjogg\\w*', values: { intensity: 'vigorous' } }, { when: '\\bmoderate\\b|\\bbrisk\\b', values: { intensity: 'moderate' } }, { when: '\\blight\\b', values: { intensity: 'light' } }, { when: '\\b150 min\\w*', values: { freq: 5, time: 30, intensity: 'moderate' } }, { when: '\\b75 min\\w*', values: { freq: 3, time: 25, intensity: 'vigorous' } }, { when: '\\bstrength\\w*|resistance', values: { strength: 2 } }] },
    [{ text: 'WHO 2020: adults should do 150–300 minutes of moderate or 75–150 minutes of vigorous aerobic activity a week (or an equivalent combination), more for extra benefit, and muscle strengthening of all major muscle groups on 2 or more days; some activity is better than none and amounts can be built up gradually.', sourceIds: ['who2020'] },
     { text: 'An exercise prescription sets Frequency, Intensity, Time and Type (with Volume and Progression); moderate intensity is about 3 to under 6 METs and vigorous 6 METs or more.', sourceIds: ['who2020', 'acsm2009'] },
     { text: 'The MET values of each walk, the walking speeds and the columns are teaching values.', sourceIds: ['who2020'], status: 'illustrative' }]),
  patterns: ['\\bfitt(-vp)?\\b', '\\bexercise prescription\\b', '\\bfrequency,? intensity,? time,? (and )?type\\b', '\\b(who|world health organi[sz]ation) (physical activity )?guidelines?\\b', '\\b(150|300|75) min\\w*\\b[^.]{0,40}\\b(week|weekly)\\b', '\\bmet[- ]min\\w*\\b', '\\bdose of (exercise|physical activity)\\b'],
  avoid: ['\\bcardiac rehab\\w*\\b', '\\bkarvonen\\b'],
};
const rmC: Concept = {
  ...custom('one-rm-loads', 'Loads from the 1RM: strength, size, endurance and power', EXR,
    ['one repetition maximum', 'one-repetition maximum', '1rm', '1 rm', 'repetition maximum', 'percentage of 1rm', 'epley formula', 'brzycki formula', 'estimating 1rm', 'resistance training load', 'training load', 'rm load'],
    'kine-skinrx', { mode: 'rm' }, RM_CAM,
    'The atlas skeleton doing a barbell curl. Enter a test set (load and repetitions): the 1RM is estimated by Epley or Brzycki. Choose the goal and the guideline (ACSM 2009 or 2026): the load for the goal is put on the bar as real plates, and playing shows an example set.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      slider('test', 'Test load', 30, 10, 100, ' kg', undefined, 2.5),
      slider('reps', 'Repetitions done with it', 8, 1, 12, ''),
      ch('formula', 'Formula', 'epley', [['epley', 'Epley'], ['brzycki', 'Brzycki']]),
      ch('goal', 'Goal', 'strength', Object.entries(RM_GOALS).map(([k, v]) => [k, v.label] as [string, string])),
      ch('guide', 'Guideline', '2009', [['2009', 'ACSM 2009'], ['2026', 'ACSM 2026']], 'The two disagree on loads for muscle size: both are offered.'),
    ],
    predict: [{ question: '30 kg lifted 10 times. Roughly what 1RM do Epley and Brzycki give?', options: ['About 40 kg (both agree at 10 repetitions)', 'About 30 kg', 'About 60 kg'], answer: 0, explain: 'Epley 30 × (1 + 10/30) = 40 kg; Brzycki 30 × 36/27 = 40 kg: the two formulas agree at 10 repetitions and differ more below it.', setup: { test: 30, reps: 1 }, reveal: { test: 30, reps: 10 } },
      { question: 'Under the 2009 guideline, which goal uses the lightest load with the most repetitions?', options: ['Muscle endurance (40–60%, more than 15)', 'Strength', 'Muscle size'], answer: 0, explain: 'Local muscle endurance: light to moderate loads (40–60% of 1RM) for more than 15 repetitions with short rests; strength uses the heaviest loads.', setup: { goal: 'strength', guide: '2009' }, reveal: { goal: 'endurance', guide: '2009' } }],
    presets: [{ when: '\\bstrength\\b', values: { goal: 'strength' } }, { when: '\\bhypertroph\\w*|muscle (size|growth|mass)', values: { goal: 'hypertrophy' } }, { when: '\\b(muscular |muscle |local )?endurance\\b', values: { goal: 'endurance' } }, { when: '\\bpower\\b', values: { goal: 'power' } }, { when: '\\bbrzycki\\b', values: { formula: 'brzycki' } }, { when: '\\bepley\\b', values: { formula: 'epley' } }, { when: '\\b2026\\b', values: { guide: '2026' } }, { when: '\\b2009\\b', values: { guide: '2009' } }] },
    [{ text: 'ACSM 2009: novices use loads of 8–12 RM; trained people a wider range with emphasis on 1–6 RM for strength and 6–12 RM for hypertrophy; local muscular endurance 40–60% of 1RM for more than 15 repetitions with short rests; power light loads (30–60%) moved fast.', sourceIds: ['acsm2009'] },
     { text: 'ACSM 2026 (137 systematic reviews): any resistance training gives the largest gain; heavier loads (about 80% of 1RM, 2–3 sets) for strength; for hypertrophy the weekly volume (about 10 sets a muscle) matters more than the load; 30–70% moved fast for power.', sourceIds: ['acsm2026'] },
     { text: 'The 1RM is estimated by Epley (w × (1 + r/30)) or Brzycki (w × 36/(37 − r)); they agree at 10 repetitions and estimates are best from sets of 10 or fewer.', sourceIds: ['rm-formulas'] },
     { text: 'The bar, plates, the load shown (the middle of the range) and the example repetitions are teaching values.', sourceIds: ['acsm2009'], status: 'illustrative' }]),
  patterns: ['\\b(one[- ]repetition maximum|1 ?rm)\\b', '\\brepetition maximum\\b', '\\b\\d+ ?rm\\b', '\\b(epley|brzycki)\\b', '\\b(epley|brzycki)\\W?s? (formula|equation|estimate|method)\\b', '\\b(per ?cent|%) of (the )?(1 ?rm|one[- ]rep\\w* max\\w*)\\b'],
};
const progC: Concept = {
  ...custom('load-progression', 'Progression: raising the load over the weeks', EXR,
    ['progressive overload', 'progression of resistance training', 'load progression', 'overload principle', 'progressive resistance exercise', 'progressive resistance training', 'increasing the load', 'training progression'],
    'kine-skinrx', { mode: 'prog' }, RM_CAM,
    'The barbell curl with the load for each week: when the target repetitions are passed, the load goes up by the chosen share (2–10%). Move the week or play to see the plates added, with the load against the weeks drawn as a curve.',
    { tier: 'real', tierNote: SKRX_TIER, controls: [
      slider('start', 'Starting load', 20, 10, 80, ' kg', undefined, 2.5),
      slider('week', 'Week', 6, 0, 12, ''),
      slider('inc', 'Increase each time', 5, 2, 10, '%'),
      slider('every', 'Target passed every', 2, 1, 4, ' weeks', 'A teaching value: real gains slow down over time.'),
    ],
    predict: [{ question: 'The plan is 3 sets of 10. When should the load go up?', options: ['When the person can do 11 or 12 repetitions with it', 'Every session, whatever happens', 'Only when they fail at 6'], answer: 0, explain: 'ACSM 2009: raise the load by 2–10% when the current load can be lifted for 1–2 repetitions more than the target.', setup: { week: 0 }, reveal: { week: 4 } },
      { question: 'With a 5% increase every 2 weeks from 20 kg, about what load is reached by week 12?', options: ['About 27 kg', 'About 32 kg', 'About 21 kg'], answer: 0, explain: 'Six increases of 5%: 20 × 1.05⁶ ≈ 26.8 kg (rounded to plate sizes); small steps add up.', setup: { start: 20, inc: 5, every: 2, week: 0 }, reveal: { start: 20, inc: 5, every: 2, week: 12 } }],
    presets: [{ when: '\\b2 ?%', values: { inc: 2 } }, { when: '\\b10 ?%', values: { inc: 10 } }, { when: '\\bweekly|every week\\b', values: { every: 1 } }] },
    [{ text: 'ACSM 2009: progressive overload is needed for continued gains; when the current load can be done for 1–2 repetitions over the target, increase it by 2–10%.', sourceIds: ['acsm2009'] },
     { text: 'ACSM 2026: adults should do progressive resistance training; consistency matters more than any single variable.', sourceIds: ['acsm2026'] },
     { text: 'How often the target is passed and the plate rounding are teaching values; the bar and plates are drawings.', sourceIds: ['acsm2009'], status: 'illustrative' }]),
  patterns: ['\\bprogressive (overload|resistance (exercise|training))\\b', '\\boverload principle\\b', '\\b(progression|progress\\w*) (of|in) (the )?(load|resistance|resistance training|weights?)\\b', '\\b(increase|raise|add)\\w* (the )?(load|weight)\\b[^.]{0,40}\\b(2|5|10) ?%'],
};
for (const c of [piC, burnC, referC]) c.theme = SK;
for (const c of [fittC, rmC, progC]) c.theme = EXR;
kinesiologyPack.concepts.push(piC, burnC, referC, fittC, rmC, progC);
noteCtl('referred-pain', 'time', { needs: 'Organ: appendix' });
noteCtl('one-rm-loads', 'formula', { numbersOnly: true });
// staging wording goes to the new pressure injury view (the positioning view keeps the general wording)
tweak('epley-manoeuvre', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(epley|brzycki)\\W?s? (formula|equation|estimate)\\b', '\\b(1 ?rm|repetition max\\w*)\\b']; });
tweak('positioning-pressure-points', (c) => { c.avoid = [...(c.avoid ?? []), '\\b(stag(e|es|ing)|unstageable|slough|eschar|deep tissue|non-?blanchable)\\b']; });
// end of Stage 78
// Stage D0 (Ossevia Dissection, 9 Nov 2026): the dissection engine shown on one small region, the cubital fossa. Original
// steps, lists, notes and questions (../dissection/regions.ts); models Z-Anatomy (CC BY-SA 4.0). Source log:
// ../dissection/SOURCES.csv. Shelf: Dissection.
kineRegistry['dissect'] = (params) => buildDissection(BASE, params);
// Stage 83: the controls of every dissection. Free mode shows the layer switches right under the mode (Play peels the
// layers in order); Guided mode shows the step.
function dissectControls(steps: [string, string][], findOpts: [string, string][]): PlayControl[] {
  return [
    ch('mode', 'Mode', 'guided', [['guided', 'Guided (one step at a time)'], ['free', 'Free (layers on and off)']],
      'Guided: Play does each step. Free: switch the layers on and off, or press Play to peel them away in order (Reset puts them back).'),
    // Stage D3b: the skin, in both modes: on as dissected, or all taken off; a tap on the skin takes off one body segment
    // (the value is then the list of segments, e.g. "forearm,hand", and neither chip is lit)
    ch('skin', 'Skin', '', [['', 'On (as dissected)'], ['all', 'All taken off']], 'Tap the skin of a part (arm, forearm, hand...) to take off just that part.'),
    ...DISSECT_LAYERS.map(([lid, label]) => ({ id: `l-${lid}`, label, kind: 'toggle' as const, default: true, showWhen: { control: 'mode', value: 'free' } })),
    { ...ch('step', 'Step', '1', steps, 'Play does the step. Choose an earlier step to undo.'), showWhen: { control: 'mode', value: 'guided' } },
    ch('find', 'Light up', '', findOpts, 'Or tap the structure on the model.'),
  ];
}
kinesiologyPack.sources.push(
  { id: 'ta2', citation: 'FIPAT (2019). Terminologia Anatomica (2nd ed.). Federative International Programme for Anatomical Terminology. The names of the structures.', url: 'https://fipat.library.dal.ca/ta2/' },
);
{
  const R = CUBITAL_FOSSA;
  const findOpts: [string, string][] = [['', 'Nothing lit'], ...[...new Set(R.steps.flatMap((s) => s.identify.map((x) => x.name)))].map((n) => [n, n.replace(/ muscle$/, '')] as [string, string])];
  const cubital: Concept = {
    ...custom('dissect-cubital-fossa', 'Dissection: cubital fossa (front of the elbow)', 'Dissection · Upper limb',
      ['dissection of the cubital fossa', 'dissect the cubital fossa', 'cubital fossa dissection', 'dissecting the cubital fossa', 'boundaries of the cubital fossa', 'contents of the cubital fossa', 'floor of the cubital fossa', 'roof of the cubital fossa', 'antecubital fossa dissection'],
      'dissect', { region: R.id }, { position: [-0.29, 1.17, 0.4], target: [-0.225, 1.11, 0.0] },
      'The right elbow from the front, on the real Z-Anatomy models. Guided mode: one step at a time; Play does the step (cut and turn back the skin, clean the fat, open the fascia, find each structure, lift the muscles aside). Going back a step undoes it. Free mode: each layer on or off. Tap a structure to name it and tick it off.',
      {
        tier: 'real', tierNote: 'Real Z-Anatomy skin, veins, nerves, arteries, muscles, fascia and bones. Drawn by us: the layer of fat, the incision lines and the skin flaps (cut from the real skin).',
        controls: [
          ...dissectControls(R.steps.map((s, i) => [String(i + 1), `${i + 1}. ${s.title}`] as [string, string]), findOpts),
        ],
        predict: [
          { question: 'Which vein crosses the front of the elbow, joining the cephalic vein to the basilic vein?', options: ['Median cubital vein', 'Brachial vein', 'Radial vein'], answer: 0,
            explain: 'The median cubital vein runs across the front of the elbow from the cephalic vein to the basilic vein; it lies in the superficial fascia, on the deep fascia.', setup: { mode: 'guided', step: '1', find: '' }, reveal: { mode: 'guided', step: '2', find: 'Median cubital vein' } },
          { question: 'Which muscle forms the lateral boundary of the cubital fossa?', options: ['Brachioradialis', 'Pronator teres', 'Biceps brachii'], answer: 0,
            explain: 'Brachioradialis is the lateral boundary and pronator teres the medial one; the top is a line between the two epicondyles of the humerus.', setup: { mode: 'guided', step: '3', find: '' }, reveal: { mode: 'guided', step: '4', find: 'Brachioradialis muscle' } },
          { question: 'From lateral to medial, in what order do the main contents lie?', options: ['Biceps tendon, brachial artery, median nerve', 'Median nerve, brachial artery, biceps tendon', 'Brachial artery, biceps tendon, median nerve'], answer: 0,
            explain: 'The biceps tendon is in the middle; the brachial artery lies just medial to it and the median nerve medial to the artery.', setup: { mode: 'guided', step: '4', find: '' }, reveal: { mode: 'guided', step: '5', find: 'Brachial artery' } },
          { question: 'Which muscles form the floor of the cubital fossa?', options: ['Brachialis and supinator', 'Biceps and brachioradialis', 'Pronator teres and flexor carpi radialis'], answer: 0,
            explain: 'Brachialis forms the upper part of the floor and supinator the lower part.', setup: { mode: 'guided', step: '5', find: '' }, reveal: { mode: 'guided', step: '6', find: 'Brachialis muscle' } },
          { question: 'Where does the radial nerve divide into its superficial and deep branches?', options: ['At the elbow, under brachioradialis, in front of the lateral epicondyle', 'In the axilla', 'At the wrist'], answer: 0,
            explain: 'At the elbow the radial nerve lies between brachioradialis and brachialis and divides there; the deep branch goes into supinator.', setup: { mode: 'guided', step: '4', find: '' }, reveal: { mode: 'guided', step: '5', find: 'Deep branch of radial nerve' } },
        ],
        presets: [
          { when: '\\b(skin|incision|cut)\\b', values: { mode: 'guided', step: '1' } },
          { when: '\\b(superficial (fascia|veins?)|median cubital vein|cephalic|basilic|venepuncture|venipuncture)\\b', values: { mode: 'guided', step: '2' } },
          { when: '\\b(deep fascia|bicipital aponeurosis|roof)\\b', values: { mode: 'guided', step: '3' } },
          { when: '\\bboundar\\w*\\b', values: { mode: 'guided', step: '4' } },
          { when: '\\bcontents?\\b', values: { mode: 'guided', step: '5' } },
          { when: '\\bfloor\\b', values: { mode: 'guided', step: '6' } },
        ],
      },
      [
        { text: 'The cubital fossa is bounded laterally by brachioradialis, medially by pronator teres and above by a line between the humeral epicondyles; its floor is brachialis and supinator; from lateral to medial it holds the biceps tendon, the brachial artery and the median nerve, with the radial nerve under brachioradialis.', sourceIds: ['ta2', 'z-anatomy'] },
        { text: 'The median cubital vein joins the cephalic and basilic veins in the superficial fascia, separated from the brachial artery and median nerve by the bicipital aponeurosis.', sourceIds: ['ta2', 'z-anatomy'] },
        { text: 'The skin flaps, the layer of fat and the incision lines are drawn by us (cut and shaped from the real skin); their thickness is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' },
      ]),
    // a sentence about the parts of the fossa (its boundaries, contents, floor, roof) is about the whole fossa: the match runs to
    // the end of the sentence, so it wins over a muscle named in it (pronator teres, supinator)
    patterns: ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(ante)?cubital fossa\\b[^.]*', '\\b(ante)?cubital fossa\\b[^.]{0,40}\\b(dissect\\w*|boundar\\w*|contents?|floor|roof)\\b[^.]*',
      '\\b(boundar\\w*|contents?|floor|roof)\\b[^.]{0,20}\\b(ante)?cubital fossa\\b[^.]*'],
  };
  cubital.clinical = R.steps.map((s) => s.clinical).filter(Boolean).join(' ');
  kinesiologyPack.concepts.push(cubital);
}
// end of Stage D0
// Stage D1 (Ossevia Dissection, upper limb I, 9 Nov 2026): pectoral region, breast and axilla; scapular region; front and
// back of the arm. Same engine as D0; original steps, notes and 10 self-test questions per region.
type DissectQ = [string, string[], string, number, number, string]; // question, options (right one first), why, setup step, reveal step, structure lit
let dissectConcept: (R: DissectRegion, id: string, title: string, triggers: string[], cam: { position: [number, number, number]; target: [number, number, number] }, qs: DissectQ[], patterns: string[], facts: string, shelf?: string) => Concept;
{
  type Q = DissectQ;
  dissectConcept = (R: DissectRegion, id: string, title: string, triggers: string[], cam: { position: [number, number, number]; target: [number, number, number] }, qs: Q[], patterns: string[], facts: string, shelf = 'Dissection · Upper limb') => {
    const findOpts: [string, string][] = [['', 'Nothing lit'], ...[...new Set(R.steps.flatMap((x) => x.identify.map((y) => y.name)))].map((n) => [n, n.replace(/ muscle$/, '')] as [string, string])];
    // the right answer is written first; it is moved to a place that changes from question to question
    const predict = qs.map(([question, opts, explain, from, to, find], i) => {
      const at = i % opts.length;
      const options = [...opts.slice(1)];
      options.splice(at, 0, opts[0]);
      return { question, options, answer: at, explain, setup: { mode: 'guided', step: String(from), find: '' }, reveal: { mode: 'guided', step: String(to), find } };
    });
    const c: Concept = {
      ...custom(id, title, shelf, triggers, 'dissect', { region: R.id }, cam,
        `${R.title}, right side, on the real Z-Anatomy models. Guided mode: one step at a time; Play does the step (cut and turn back the skin, clean the fat, open the fascia, find each structure, turn muscles aside). Going back a step undoes it. Free mode: each layer on or off. Tap a structure to name it and tick it off.`,
        {
          tier: 'real', tierNote: 'Real Z-Anatomy skin, veins, nerves, arteries, muscles, fascia and bones. Drawn by us: the layer of fat, the incision lines and the skin flaps (cut from the real skin).',
          controls: [
            ...dissectControls(R.steps.map((x, i) => [String(i + 1), `${i + 1}. ${x.title}`] as [string, string]), findOpts),
          ],
          predict,
          // no word presets: a sentence about the region opens it at step 1 (a word such as "axilla" names every step)
        },
        [
          { text: facts, sourceIds: ['ta2', 'z-anatomy'] },
          { text: 'The skin flaps, the layer of fat and the incision lines are drawn by us (cut and shaped from the real skin); their thickness is a teaching value.', sourceIds: ['z-anatomy'], status: 'illustrative' },
        ]),
      patterns,
    };
    c.clinical = R.steps.map((x) => x.clinical).filter(Boolean).join(' ');
    return c;
  };

  const pect = dissectConcept(PECTORAL_AXILLA, 'dissect-pectoral-axilla', 'Dissection: pectoral region, breast and axilla',
    ['dissection of the pectoral region', 'pectoral region dissection', 'dissect the pectoral region', 'dissection of the axilla', 'axilla dissection', 'dissect the axilla', 'contents of the axilla', 'walls of the axilla', 'boundaries of the axilla', 'clavipectoral fascia', 'cords of the brachial plexus'],
    { position: [-0.3, 1.38, 0.58], target: [-0.1, 1.31, 0.03] },
    [
      ['In which layer does the breast lie?', ['The superficial fascia', 'Under pectoralis major', 'Between the ribs'], 'The breast lies in the superficial fascia, over the pectoral fascia of pectoralis major; it is not in the 3D model yet.', 1, 2, ''],
      ['Which vein runs in the groove between deltoid and pectoralis major?', ['Cephalic vein', 'Basilic vein', 'Axillary vein'], 'The cephalic vein runs up the lateral side of the arm, then in the deltopectoral groove to the axillary vein.', 3, 4, 'Cephalic vein'],
      ['Which muscle lies directly under pectoralis major and runs from the 3rd to 5th ribs to the coracoid process?', ['Pectoralis minor', 'Subclavius', 'Serratus anterior'], 'Pectoralis minor runs from the 3rd to 5th ribs to the coracoid process, under pectoralis major.', 4, 5, 'Pectoralis minor muscle'],
      ['Which nerve pierces pectoralis minor and supplies both pectoral muscles?', ['Medial pectoral nerve', 'Lateral pectoral nerve', 'Long thoracic nerve'], 'The medial pectoral nerve (from the medial cord) pierces pectoralis minor; the lateral pectoral nerve pierces the clavipectoral fascia.', 4, 5, 'Medial pectoral nerve'],
      ['The cords of the brachial plexus are named by their position against which structure?', ['The axillary artery', 'The axillary vein', 'The clavicle'], 'Lateral, medial and posterior cords lie lateral to, medial to and behind the axillary artery.', 5, 6, 'Axillary artery'],
      ['Which is the most medial (and front) of the large contents of the axilla?', ['Axillary vein', 'Axillary artery', 'Posterior cord'], 'The axillary vein lies medial to and in front of the artery.', 5, 6, 'Axillary vein'],
      ['The median nerve is formed by roots from which cords?', ['Lateral and medial cords', 'Posterior and lateral cords', 'Medial cord only'], 'One root comes from the lateral cord and one from the medial cord; they join in front of the axillary artery.', 5, 6, 'Median nerve'],
      ['Which muscle forms the medial wall of the axilla?', ['Serratus anterior', 'Subscapularis', 'Coracobrachialis'], 'Serratus anterior on the ribs is the medial wall; subscapularis, teres major and latissimus dorsi form the back wall.', 6, 7, 'Serratus anterior muscle'],
      ['After surgery in the axilla a patient\'s scapula sticks out when she pushes against a wall. Which nerve was hurt?', ['Long thoracic nerve', 'Thoracodorsal nerve', 'Axillary nerve'], 'The long thoracic nerve supplies serratus anterior, which holds the scapula to the chest wall.', 6, 7, 'Long thoracic nerve'],
      ['Which nerve supplies latissimus dorsi?', ['Thoracodorsal nerve', 'Long thoracic nerve', 'Suprascapular nerve'], 'The thoracodorsal nerve (from the posterior cord) runs on latissimus dorsi with its artery.', 6, 7, 'Thoracodorsal nerve'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(pectoral region|axilla\\w*)\\b[^.]*', '\\b(contents|walls?|boundaries|apex|base) of the axilla\\b[^.]*', '\\bclavipectoral fascia\\b[^.]*'],
    'The pectoral region holds pectoralis major and minor, subclavius and the clavipectoral fascia; the breast lies in its superficial fascia. The axilla holds the axillary artery and vein and the cords of the brachial plexus (named by their position against the artery); its walls are the pectoral muscles in front, serratus anterior medially, and subscapularis, teres major and latissimus dorsi behind.');

  const scap = dissectConcept(SCAPULAR_REGION, 'dissect-scapular-region', 'Dissection: scapular region (back of the shoulder)',
    ['dissection of the scapular region', 'scapular region dissection', 'dissect the scapular region', 'dissection of the back of the shoulder', 'quadrangular space', 'quadrilateral space', 'triangular space', 'triangular interval'],
    { position: [-0.38, 1.42, -0.78], target: [-0.1, 1.34, -0.08] },
    [
      ['Which nerve supplies trapezius and runs on its deep surface?', ['Accessory nerve (XI)', 'Dorsal scapular nerve', 'Suprascapular nerve'], 'The accessory nerve runs on the deep surface of trapezius and supplies it.', 4, 5, 'Accessory nerve (XI)'],
      ['Which muscle fills the fossa above the spine of the scapula?', ['Supraspinatus', 'Infraspinatus', 'Teres minor'], 'Supraspinatus lies above the spine, infraspinatus below it.', 4, 5, 'Supraspinatus muscle'],
      ['Which nerve supplies levator scapulae and the rhomboids?', ['Dorsal scapular nerve', 'Accessory nerve', 'Thoracodorsal nerve'], 'The dorsal scapular nerve (from C5) supplies levator scapulae and the rhomboids.', 4, 5, 'Dorsal scapular nerve'],
      ['Which muscle passes between teres minor and teres major?', ['Long head of triceps', 'Deltoid', 'Latissimus dorsi'], 'The long head of triceps runs down between the two teres muscles and divides the space between them.', 5, 6, 'Long head of triceps brachii'],
      ['What passes through the quadrangular space?', ['Axillary nerve and posterior circumflex humeral artery', 'Radial nerve and deep brachial artery', 'Circumflex scapular artery'], 'The axillary nerve and posterior circumflex humeral vessels pass through the quadrangular space round the neck of the humerus.', 5, 6, 'Axillary nerve'],
      ['What passes through the triangular space?', ['Circumflex scapular artery', 'Axillary nerve', 'Suprascapular nerve'], 'The circumflex scapular artery goes through the triangular space onto the back of the scapula.', 5, 6, 'Circumflex scapular artery'],
      ['Which nerve supplies supraspinatus and infraspinatus?', ['Suprascapular nerve', 'Axillary nerve', 'Subscapular nerves'], 'The suprascapular nerve supplies both muscles.', 5, 6, 'Suprascapular nerve'],
      ['After a shoulder dislocation, a patient cannot lift the arm sideways and the skin over the lower deltoid is numb. Which nerve?', ['Axillary nerve', 'Radial nerve', 'Suprascapular nerve'], 'The axillary nerve winds round the surgical neck of the humerus; it supplies deltoid and the skin over its lower part.', 5, 6, 'Axillary nerve'],
      ['Which nerve supplies teres minor?', ['Axillary nerve', 'Suprascapular nerve', 'Lower subscapular nerve'], 'Teres minor is supplied by the axillary nerve; teres major by the lower subscapular nerve.', 5, 6, 'Teres minor muscle'],
      ['Which part of trapezius pulls the scapula down and helps rotate it upwards?', ['The lower (ascending) part', 'The upper (descending) part', 'None: trapezius only lifts the shoulder'], 'The lower fibres pull the inner end of the spine down; with the upper fibres they rotate the scapula upwards when the arm is raised.', 3, 4, 'Ascending part of trapezius muscle'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(scapular region|back of the shoulder)\\b[^.]*', '\\b(quadrangular|quadrilateral|triangular) (space|interval)\\b[^.]*'],
    'Under trapezius and deltoid lie supraspinatus and infraspinatus, teres minor and major, levator scapulae and the rhomboids; the long head of triceps passes between the teres muscles; the axillary nerve and posterior circumflex humeral artery pass through the quadrangular space and the circumflex scapular artery through the triangular space.');

  const armF = dissectConcept(ARM_FRONT, 'dissect-arm-front', 'Dissection: front of the arm',
    ['dissection of the front of the arm', 'dissection of the arm', 'anterior compartment of the arm', 'front compartment of the arm', 'flexor compartment of the arm', 'dissect the arm'],
    { position: [-0.3, 1.28, 0.42], target: [-0.19, 1.25, -0.02] },
    [
      ['Which superficial vein goes through the deep fascia about halfway up the medial side of the arm?', ['Basilic vein', 'Cephalic vein', 'Median cubital vein'], 'The basilic vein goes through the deep fascia in the middle of the arm and joins the brachial veins.', 1, 2, 'Basilic vein'],
      ['What divides the arm into front and back compartments?', ['The medial and lateral intermuscular septa', 'The biceps tendon', 'The brachial artery'], 'Two septa from the deep fascia to the humerus divide the arm.', 2, 3, 'Medial intermuscular septum of arm'],
      ['Which muscle of the front compartment arises from the coracoid process and reaches only the middle of the humerus?', ['Coracobrachialis', 'Short head of biceps', 'Brachialis'], 'Coracobrachialis runs from the coracoid process to the middle of the humerus.', 3, 4, 'Coracobrachialis muscle'],
      ['Which muscle lies under biceps and is the main flexor of the elbow?', ['Brachialis', 'Coracobrachialis', 'Brachioradialis'], 'Brachialis, from the lower half of the humerus to the ulna, flexes the elbow in every position of the forearm.', 3, 4, 'Brachialis muscle'],
      ['How does the median nerve lie to the brachial artery in the arm?', ['Lateral above, crossing in front to the medial side below', 'Always medial', 'Always behind it'], 'The median nerve crosses in front of the artery from lateral to medial in the middle of the arm.', 4, 5, 'Median nerve'],
      ['Which nerve leaves the brachial artery and goes through the medial septum to the back of the elbow?', ['Ulnar nerve', 'Median nerve', 'Radial nerve'], 'The ulnar nerve goes through the medial intermuscular septum to the groove behind the medial epicondyle.', 4, 5, 'Ulnar nerve'],
      ['Which artery goes with the radial nerve to the back of the arm?', ['Deep brachial artery', 'Superior ulnar collateral artery', 'Radial artery'], 'The deep brachial artery (profunda brachii) goes with the radial nerve in the radial groove.', 4, 5, 'Deep brachial artery'],
      ['Which nerve supplies biceps, brachialis and coracobrachialis?', ['Musculocutaneous nerve', 'Median nerve', 'Radial nerve'], 'The musculocutaneous nerve supplies all three muscles of the front of the arm.', 5, 6, 'Musculocutaneous nerve'],
      ['Between which two muscles does the musculocutaneous nerve run?', ['Biceps and brachialis', 'Brachialis and triceps', 'Coracobrachialis and deltoid'], 'After piercing coracobrachialis it runs between biceps and brachialis.', 5, 6, 'Musculocutaneous nerve'],
      ['Why is the blood pressure cuff put round the arm?', ['The brachial artery can be pressed against the humerus', 'The radial artery is too deep', 'The arm has no veins'], 'The brachial artery lies on the medial side of the humerus where a cuff can close it.', 4, 5, 'Brachial artery'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(front|anterior (compartment|aspect)) of the arm\\b[^.]*', '\\b(anterior|front|flexor) compartment of the arm\\b[^.]*'],
    'The front of the arm holds biceps, coracobrachialis and brachialis, supplied by the musculocutaneous nerve; the brachial artery runs along the medial side of biceps with the median nerve crossing it from lateral to medial; the ulnar nerve leaves through the medial septum.');

  const armB = dissectConcept(ARM_BACK, 'dissect-arm-back', 'Dissection: back of the arm',
    ['dissection of the back of the arm', 'posterior compartment of the arm', 'back compartment of the arm', 'extensor compartment of the arm'],
    { position: [-0.36, 1.2, -0.42], target: [-0.2, 1.16, -0.05] },
    [
      ['How many heads does triceps have?', ['Three', 'Two', 'Four'], 'Long, lateral and medial heads, joining in one tendon to the olecranon.', 3, 4, 'Long head of triceps brachii'],
      ['Which head of triceps arises from the scapula?', ['The long head', 'The lateral head', 'The medial head'], 'The long head arises below the glenoid cavity; the other two from the back of the humerus.', 3, 4, 'Long head of triceps brachii'],
      ['Which head of triceps lies mostly hidden under the other two?', ['The medial head', 'The lateral head', 'The long head'], 'The medial head arises below the radial groove and is covered by the long and lateral heads.', 3, 4, 'Medial head of triceps brachii'],
      ['What runs in the radial groove on the back of the humerus?', ['Radial nerve and deep brachial artery', 'Ulnar nerve and superior ulnar collateral artery', 'Axillary nerve'], 'The radial nerve and the deep brachial vessels spiral round the back of the humerus in the radial groove.', 4, 5, 'Radial nerve'],
      ['A fracture of the middle of the humeral shaft: which nerve is most at risk?', ['Radial nerve', 'Ulnar nerve', 'Median nerve'], 'The radial nerve lies on the bone in the radial groove.', 4, 5, 'Radial nerve'],
      ['After a mid-shaft humerus fracture with a radial nerve injury, why is triceps usually still strong?', ['Its branches leave the nerve above the groove', 'Triceps is supplied by the ulnar nerve', 'Triceps has no nerve'], 'The branches to triceps arise in the axilla and upper arm, before the nerve reaches the groove.', 4, 5, 'Radial nerve'],
      ['Which skin nerve of the lower lateral side of the arm comes from the radial nerve?', ['Inferior lateral brachial cutaneous nerve', 'Superior lateral brachial cutaneous nerve', 'Medial brachial cutaneous nerve'], 'The inferior lateral cutaneous nerve of the arm is a skin branch of the radial nerve; the superior one comes from the axillary nerve.', 1, 2, 'Inferior lateral brachial cutaneous nerve'],
      ['Where can the ulnar nerve be rolled under the finger?', ['Behind the medial epicondyle', 'In front of the lateral epicondyle', 'In the radial groove'], 'Behind the medial epicondyle the ulnar nerve lies just under the skin.', 5, 6, 'Ulnar nerve'],
      ['Which artery goes with the ulnar nerve in the lower arm?', ['Superior ulnar collateral artery', 'Deep brachial artery', 'Middle collateral artery'], 'The superior ulnar collateral artery comes from the brachial artery and goes with the ulnar nerve.', 5, 6, 'Superior ulnar collateral artery'],
      ['What is the main action of triceps?', ['Extending the elbow', 'Flexing the elbow', 'Turning the forearm'], 'Triceps extends the elbow; the long head also helps extend and adduct the shoulder.', 3, 4, 'Lateral head of triceps brachii'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(back|posterior (compartment|aspect)) of the arm\\b[^.]*', '\\b(posterior|back|extensor) compartment of the arm\\b[^.]*'],
    'The back of the arm holds triceps (long head from the scapula; lateral and medial heads from the humerus above and below the radial groove), supplied by the radial nerve, which runs with the deep brachial artery in the radial groove; the ulnar nerve passes behind the medial epicondyle.');

  kinesiologyPack.concepts.push(pect, scap, armF, armB);
}
// end of Stage D1
// Stage D2 (Ossevia Dissection, upper limb II, 9 Nov 2026): front and back of the forearm, palm and back of the hand,
// shoulder, elbow and wrist joints. 10 original self-test questions per region.
{
  const ff = dissectConcept(FOREARM_FRONT, 'dissect-forearm-front', 'Dissection: front of the forearm',
    ['dissection of the front of the forearm', 'anterior compartment of the forearm', 'front compartment of the forearm', 'flexor compartment of the forearm', 'flexor muscles of the forearm'],
    { position: [-0.33, 0.97, 0.38], target: [-0.25, 0.95, 0.0] },
    [
      ['From which bony point do most superficial flexors of the forearm arise?', ['The medial epicondyle', 'The lateral epicondyle', 'The olecranon'], 'Most superficial flexors arise from the common flexor origin on the medial epicondyle.', 3, 4, 'Flexor carpi radialis'],
      ['From lateral to medial, which is the order of the superficial flexors?', ['Pronator teres, flexor carpi radialis, palmaris longus, flexor carpi ulnaris', 'Flexor carpi ulnaris, palmaris longus, flexor carpi radialis, pronator teres', 'Palmaris longus, pronator teres, flexor carpi ulnaris, flexor carpi radialis'], 'Lateral to medial: pronator teres, flexor carpi radialis, palmaris longus, flexor carpi ulnaris.', 3, 4, 'Palmaris longus muscle'],
      ['Which muscle forms the intermediate layer of the front of the forearm?', ['Flexor digitorum superficialis', 'Flexor digitorum profundus', 'Pronator quadratus'], 'Flexor digitorum superficialis lies between the superficial and the deep muscles.', 4, 5, 'Humero-ulnar head of flexor digitorum superficialis'],
      ['Which nerve runs deep to flexor digitorum superficialis?', ['Median nerve', 'Ulnar nerve', 'Radial nerve'], 'The median nerve runs down the forearm on the deep surface of flexor digitorum superficialis.', 4, 5, 'Median nerve'],
      ['Under which muscle do the ulnar nerve and artery run in the forearm?', ['Flexor carpi ulnaris', 'Brachioradialis', 'Pronator teres'], 'The ulnar nerve and artery lie under flexor carpi ulnaris.', 4, 5, 'Ulnar nerve'],
      ['Where is the radial pulse felt?', ['On the front of the lower radius, lateral to the tendon of flexor carpi radialis', 'Medial to the tendon of flexor carpi ulnaris', 'On the back of the wrist between the extensor tendons'], 'The radial artery lies on the front of the lower radius, lateral to flexor carpi radialis.', 4, 5, 'Radial artery'],
      ['Which muscle bends the last joints of the fingers?', ['Flexor digitorum profundus', 'Flexor digitorum superficialis', 'Palmaris longus'], 'Profundus reaches the distal phalanges; superficialis stops at the middle phalanges.', 5, 6, 'Flexor digitorum profundus'],
      ['Which nerve supplies flexor pollicis longus and pronator quadratus?', ['Anterior interosseous nerve', 'Ulnar nerve', 'Posterior interosseous nerve'], 'The anterior interosseous branch of the median nerve supplies these and the lateral half of profundus.', 5, 6, 'Anterior interosseous nerve of forearm'],
      ['Which muscle lies across the lower ends of the radius and ulna?', ['Pronator quadratus', 'Pronator teres', 'Supinator'], 'Pronator quadratus runs across the lower quarter of both bones and turns the palm down.', 5, 6, 'Pronator quadratus'],
      ['Which flexor of the wrist is supplied by the ulnar nerve?', ['Flexor carpi ulnaris', 'Flexor carpi radialis', 'Palmaris longus'], 'Flexor carpi ulnaris (and the medial half of profundus) are supplied by the ulnar nerve; the rest of the front by the median nerve.', 3, 4, 'Humeral head of flexor carpi ulnaris'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(front|anterior (compartment|aspect)) of the forearm\\b[^.]*', '\\b(anterior|front|flexor) compartment of the forearm\\b[^.]*'],
    'The front of the forearm has superficial flexors from the medial epicondyle (pronator teres, flexor carpi radialis, palmaris longus, flexor carpi ulnaris), flexor digitorum superficialis, and deep flexor digitorum profundus, flexor pollicis longus and pronator quadratus; the median nerve supplies most of them and the ulnar nerve flexor carpi ulnaris and the medial half of profundus.');

  const fb = dissectConcept(FOREARM_BACK, 'dissect-forearm-back', 'Dissection: back of the forearm',
    ['dissection of the back of the forearm', 'posterior compartment of the forearm', 'back compartment of the forearm', 'extensor compartment of the forearm', 'extensor muscles of the forearm'],
    { position: [-0.36, 0.98, -0.4], target: [-0.25, 0.95, -0.02] },
    [
      ['From which bony point do most superficial extensors arise?', ['The lateral epicondyle', 'The medial epicondyle', 'The coracoid process'], 'Most superficial extensors arise from the common extensor origin on the lateral epicondyle.', 3, 4, 'Extensor digitorum'],
      ['Which muscle is most often involved in tennis elbow?', ['Extensor carpi radialis brevis', 'Flexor carpi ulnaris', 'Anconeus'], 'Lateral epicondylalgia mainly involves the origin of extensor carpi radialis brevis.', 3, 4, 'Extensor carpi radialis brevis'],
      ['Which muscle wraps round the upper radius in the deep layer?', ['Supinator', 'Pronator teres', 'Abductor pollicis longus'], 'Supinator wraps round the upper radius; the posterior interosseous nerve passes through it.', 4, 5, 'Supinator'],
      ['Which nerve comes out of supinator to supply the extensors?', ['Posterior interosseous nerve', 'Anterior interosseous nerve', 'Ulnar nerve'], 'The deep branch of the radial nerve becomes the posterior interosseous nerve as it leaves supinator.', 4, 5, 'Posterior interosseous nerve of forearm'],
      ['Which three muscles of the deep layer act on the thumb?', ['Abductor pollicis longus, extensor pollicis brevis, extensor pollicis longus', 'Flexor pollicis longus, opponens pollicis, adductor pollicis', 'Extensor indicis, supinator, anconeus'], 'The three outcropping muscles of the thumb come from the deep layer.', 4, 5, 'Extensor pollicis longus'],
      ['Which skin nerve runs down the middle of the back of the forearm?', ['Posterior antebrachial cutaneous nerve', 'Lateral antebrachial cutaneous nerve', 'Medial brachial cutaneous nerve'], 'The posterior cutaneous nerve of the forearm is a branch of the radial nerve.', 1, 2, 'Posterior antebrachial cutaneous nerve'],
      ['A posterior interosseous nerve palsy: what can the patient still do?', ['Lift the wrist (towards the thumb side)', 'Straighten the fingers at the knuckles', 'Feel nothing on the back of the hand'], 'The nerve to the radial wrist extensors leaves before supinator, so the wrist still lifts; the finger and thumb extensors are weak and there is no numbness.', 4, 5, 'Posterior interosseous nerve of forearm'],
      ['Which muscle extends the index finger on its own?', ['Extensor indicis', 'Extensor digiti minimi', 'Extensor pollicis brevis'], 'Extensor indicis joins the index tendon of extensor digitorum.', 4, 5, 'Extensor indicis'],
      ['Which is the most medial of the superficial extensors?', ['Extensor carpi ulnaris', 'Extensor digitorum', 'Brachioradialis'], 'Extensor carpi ulnaris lies along the ulna, to the 5th metacarpal.', 3, 4, 'Humeral head of extensor carpi ulnaris'],
      ['What joins the radius and ulna along their length?', ['The interosseous membrane', 'The annular ligament', 'The extensor retinaculum'], 'The interosseous membrane joins the shafts and separates the front and back compartments.', 5, 6, 'Interosseous membrane of forearm'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(back|posterior (compartment|aspect)) of the forearm\\b[^.]*', '\\b(posterior|back|extensor) compartment of the forearm\\b[^.]*'],
    'The back of the forearm has superficial extensors from the lateral epicondyle (extensor carpi radialis longus and brevis, extensor digitorum, extensor digiti minimi, extensor carpi ulnaris), anconeus, and deep supinator, the three thumb muscles and extensor indicis, supplied by the radial nerve and its posterior interosseous branch.');

  const palm = dissectConcept(PALM, 'dissect-palm', 'Dissection: palm of the hand',
    ['dissection of the palm', 'dissection of the hand'],
    { position: [-0.33, 0.83, 0.33], target: [-0.27, 0.81, 0.03] },
    [
      ['Which skin nerve of the palm does NOT pass through the carpal tunnel?', ['Palmar branch of the median nerve', 'Digital branches of the median nerve', 'Deep branch of the ulnar nerve'], 'The palmar branch crosses in front of the flexor retinaculum, so the skin of the centre of the palm is spared in carpal tunnel syndrome.', 1, 2, 'Palmar branch of median nerve'],
      ['Which condition thickens the palmar aponeurosis into cords?', ['Dupuytren\'s contracture', 'Carpal tunnel syndrome', 'Trigger finger'], 'Dupuytren\'s contracture pulls the ring and little fingers into the palm.', 2, 3, 'Palmar aponeurosis'],
      ['Which artery forms most of the superficial palmar arch?', ['Ulnar artery', 'Radial artery', 'Anterior interosseous artery'], 'The superficial arch is mainly the ulnar artery; the deep arch mainly the radial artery.', 3, 4, 'Superficial palmar arch'],
      ['Which muscle turns the thumb to face the fingers?', ['Opponens pollicis', 'Adductor pollicis', 'Abductor digiti minimi'], 'Opponens pollicis rotates the 1st metacarpal for opposition.', 3, 4, 'Opponens pollicis muscle'],
      ['Which nerve supplies the thenar muscles (abductor and flexor pollicis brevis, opponens pollicis)?', ['The recurrent branch of the median nerve', 'The deep branch of the ulnar nerve', 'The radial nerve'], 'The three thenar muscles are supplied by the median nerve (its recurrent branch).', 3, 4, 'Abductor pollicis brevis'],
      ['Which fingers does the median nerve supply in the palm (skin)?', ['Thumb, index, middle and half the ring finger', 'Little finger and half the ring finger', 'All five'], 'The median nerve supplies three and a half fingers on the thumb side; the ulnar nerve the rest.', 3, 4, 'Common palmar digital branches of median nerve'],
      ['From which tendons do the lumbricals arise?', ['Flexor digitorum profundus', 'Flexor digitorum superficialis', 'Extensor digitorum'], 'The lumbricals arise from the profundus tendons and bend the knuckles while straightening the finger joints.', 4, 5, 'Lumbrical muscles of hand'],
      ['Which nerve supplies most of the small muscles of the hand?', ['Deep branch of the ulnar nerve', 'Median nerve', 'Radial nerve'], 'The deep branch of the ulnar nerve supplies the hypothenar muscles, interossei, medial lumbricals and adductor pollicis.', 4, 5, 'Deep branch of ulnar nerve'],
      ['Which muscles bring the fingers together?', ['Palmar interossei', 'Dorsal interossei', 'Lumbricals'], 'Palmar interossei adduct (PAD); dorsal interossei abduct (DAB).', 5, 6, 'Palmar interossei muscles'],
      ['Which artery forms most of the deep palmar arch?', ['Radial artery', 'Ulnar artery', 'Brachial artery'], 'The deep arch is mainly the radial artery, lying higher in the palm than the superficial arch.', 4, 5, 'Deep palmar arch'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(palm|hand)\\b[^.]*'],
    'The palm has the palmar aponeurosis, the superficial palmar arch (mainly ulnar artery) and the digital nerves, the thenar and hypothenar muscles, the lumbricals on the profundus tendons, adductor pollicis, the deep palmar arch (mainly radial artery) with the deep branch of the ulnar nerve, and the interossei.');

  const hb = dissectConcept(HAND_BACK, 'dissect-hand-back', 'Dissection: back of the hand',
    ['dissection of the back of the hand', 'dorsum of the hand'],
    { position: [-0.33, 0.84, -0.32], target: [-0.27, 0.81, 0.02] },
    [
      ['Into which veins does the dorsal venous network drain?', ['Cephalic and basilic veins', 'Brachial veins', 'Radial and ulnar veins'], 'The dorsal venous network drains on the thumb side into the cephalic and on the little-finger side into the basilic vein.', 1, 2, 'Dorsal venous network of hand'],
      ['Which nerve supplies the skin of the back of the hand on the thumb side?', ['Superficial branch of the radial nerve', 'Median nerve', 'Dorsal branch of the ulnar nerve'], 'The superficial radial nerve supplies the skin over the thumb side of the back of the hand.', 1, 2, 'Superficial branch of radial nerve'],
      ['What holds the extensor tendons down at the wrist?', ['Extensor retinaculum', 'Flexor retinaculum', 'Palmar aponeurosis'], 'The extensor retinaculum forms compartments for the extensor tendons.', 2, 3, 'Extensor retinaculum of wrist'],
      ['Which tendon forms the back (ulnar) edge of the anatomical snuffbox?', ['Extensor pollicis longus', 'Extensor pollicis brevis', 'Abductor pollicis longus'], 'Extensor pollicis longus forms the back edge; abductor pollicis longus and extensor pollicis brevis the front edge.', 3, 4, 'Extensor pollicis longus'],
      ['Which artery crosses the floor of the anatomical snuffbox?', ['Radial artery', 'Ulnar artery', 'Posterior interosseous artery'], 'The radial artery crosses the snuffbox on its way to the back of the hand and then the palm.', 3, 4, 'Radial artery'],
      ['Tenderness in the snuffbox after a fall suggests a fracture of which bone?', ['Scaphoid', 'Lunate', 'Hamate'], 'The scaphoid lies in the floor of the snuffbox.', 4, 5, 'Scaphoid bone'],
      ['Why can part of the scaphoid die after a fracture?', ['Its blood enters from the far end, so the near part loses its supply', 'It has no blood supply at all', 'The radial artery is always cut'], 'Blood reaches the scaphoid mainly from its distal end; a waist fracture can cut off the proximal part.', 4, 5, 'Scaphoid bone'],
      ['Which muscles spread the fingers?', ['Dorsal interossei', 'Palmar interossei', 'Lumbricals'], 'Dorsal interossei abduct the fingers from the middle finger.', 4, 5, 'Dorsal interossei muscles of hand'],
      ['Why are the veins on the back of the hand used for a drip?', ['They are easy to see and lie on firm tendons', 'They are the deepest veins', 'They carry no blood when the hand is raised'], 'They are near the surface and easy to reach.', 1, 2, 'Dorsal venous network of hand'],
      ['Which nerve supplies the skin of the back of the hand on the little-finger side?', ['Dorsal branch of the ulnar nerve', 'Superficial branch of the radial nerve', 'Median nerve'], 'The dorsal branch of the ulnar nerve supplies the little-finger side of the back of the hand.', 1, 2, 'Dorsal branch of ulnar nerve'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(back|dorsum) of the hand\\b[^.]*'],
    'The back of the hand has the dorsal venous network, the skin branches of the radial and ulnar nerves, the extensor retinaculum and tendons, the anatomical snuffbox (between extensor pollicis longus and extensor pollicis brevis with abductor pollicis longus; radial artery and scaphoid in its floor) and the dorsal interossei.');

  const sh = dissectConcept(SHOULDER_JOINT, 'dissect-shoulder-joint', 'Dissection: shoulder joint',
    ['dissection of the shoulder joint', 'glenohumeral joint dissection', 'capsule of the shoulder joint'],
    { position: [-0.42, 1.43, 0.42], target: [-0.16, 1.38, -0.02] },
    [
      ['Which bursa lies under deltoid and the acromion over supraspinatus?', ['Subacromial (subdeltoid) bursa', 'Olecranon bursa', 'Coracobrachial bursa only'], 'The subacromial and subdeltoid bursae lie over supraspinatus under the arch.', 3, 4, 'Subacromial bursa'],
      ['What forms the arch over the shoulder joint?', ['Acromion and coraco-acromial ligament (with the coracoid)', 'Clavicle and first rib', 'Spine of the scapula and trapezius'], 'The coraco-acromial arch is formed by the acromion, the coraco-acromial ligament and the coracoid process.', 3, 4, 'Coraco-acromial ligament'],
      ['Which rotator cuff muscle lies in front of the joint?', ['Subscapularis', 'Supraspinatus', 'Teres minor'], 'Subscapularis lies in front; supraspinatus above; infraspinatus and teres minor behind.', 4, 5, 'Subscapularis muscle'],
      ['What holds the tendon of the long head of biceps in its groove?', ['Transverse humeral ligament', 'Coracohumeral ligament', 'Glenoid labrum'], 'The transverse humeral ligament bridges the intertubercular groove.', 4, 5, 'Transverse humeral ligament'],
      ['Where is the shoulder capsule weakest?', ['Below (inferiorly)', 'Above', 'Behind'], 'The capsule is lax and unsupported by the cuff below, so most dislocations go forwards and down.', 5, 6, 'Inferior glenohumeral ligament'],
      ['Which ligament is the strongest of the glenohumeral ligaments when the arm is raised and turned out?', ['Inferior glenohumeral ligament', 'Superior glenohumeral ligament', 'Coraco-acromial ligament'], 'The inferior glenohumeral ligament holds the head in abduction with lateral rotation.', 5, 6, 'Inferior glenohumeral ligament'],
      ['What deepens the shallow glenoid cavity?', ['Glenoid labrum', 'Annular ligament', 'Articular disc'], 'The labrum is a rim of fibrocartilage around the glenoid.', 6, 7, 'Glenoid labrum'],
      ['Which tendon runs inside the shoulder joint?', ['Long head of biceps', 'Short head of biceps', 'Long head of triceps'], 'The long head of biceps arises above the glenoid and crosses the head of the humerus inside the capsule.', 6, 7, 'Long head of biceps brachii'],
      ['Pain in the middle of raising the arm sideways (a painful arc) suggests what?', ['Impingement under the coraco-acromial arch', 'A tear of the annular ligament', 'Carpal tunnel syndrome'], 'The supraspinatus tendon and bursa are squeezed under the arch in mid-range.', 3, 4, 'Supraspinatus muscle'],
      ['A front (Bankart) lesion after dislocation is a tear of what?', ['The front of the glenoid labrum', 'The rotator interval', 'The transverse humeral ligament'], 'Anterior dislocation can tear the front-lower labrum from the glenoid.', 6, 7, 'Glenoid labrum'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(shoulder|glenohumeral) joint\\b[^.]*'],
    'The shoulder joint has a shallow glenoid deepened by the labrum and a loose capsule, strengthened in front by the superior, middle and inferior glenohumeral ligaments and above by the coracohumeral ligament, covered by the rotator cuff and arched over by the acromion and coraco-acromial ligament; the long head of biceps runs inside it.', 'Dissection · Joints of the upper limb');

  const el = dissectConcept(ELBOW_JOINT, 'dissect-elbow-joint', 'Dissection: elbow joint',
    ['dissection of the elbow joint', 'capsule of the elbow joint', 'ligaments of the elbow', 'ulnar collateral ligament of the elbow'],
    { position: [-0.3, 1.12, 0.38], target: [-0.22, 1.1, -0.02] },
    [
      ['Which muscle lies directly on the front of the elbow capsule?', ['Brachialis', 'Biceps', 'Brachioradialis'], 'Brachialis lies on the front of the capsule and inserts on the ulna.', 3, 4, 'Brachialis muscle'],
      ['Which ligament holds the head of the radius against the ulna?', ['Annular ligament', 'Ulnar collateral ligament', 'Interosseous membrane'], 'The annular ligament is a ring round the head of the radius.', 4, 5, 'Annular ligament of radius'],
      ['What happens in a "pulled elbow" in a young child?', ['The head of the radius slips partly out of the annular ligament', 'The olecranon breaks', 'The ulnar nerve is cut'], 'A sudden pull on the hand slips the radial head under the annular ligament.', 4, 5, 'Annular ligament of radius'],
      ['Which ligament is often strained in throwing athletes?', ['Ulnar collateral ligament', 'Radial collateral ligament', 'Annular ligament'], 'Throwing puts a valgus strain on the medial (ulnar) collateral ligament.', 4, 5, 'Ulnar collateral ligament'],
      ['How many joints share the elbow capsule?', ['Three (humero-ulnar, humeroradial, upper radio-ulnar)', 'One', 'Two'], 'One capsule encloses the humero-ulnar, humeroradial and proximal radio-ulnar joints.', 5, 6, 'Articular capsule of elbow joint'],
      ['Which part of the humerus meets the trochlear notch of the ulna?', ['The trochlea', 'The capitulum', 'The medial epicondyle'], 'The trochlea fits the trochlear notch: the hinge of the elbow.', 5, 6, 'Humerus'],
      ['Which part of the humerus meets the head of the radius?', ['The capitulum', 'The trochlea', 'The olecranon fossa'], 'The capitulum articulates with the head of the radius.', 5, 6, 'Humerus'],
      ['At which joint does the forearm turn (pronation and supination) at the elbow?', ['The upper radio-ulnar joint', 'The humero-ulnar joint', 'The humeroradial joint only'], 'The head of the radius turns in the radial notch of the ulna within the annular ligament.', 5, 6, 'Radius'],
      ['On which side of the elbow is the radial collateral ligament?', ['Lateral', 'Medial', 'Front'], 'The radial collateral ligament runs from the lateral epicondyle to the annular ligament.', 4, 5, 'Radial collateral ligament'],
      ['What shape is the ulnar collateral ligament?', ['A triangle with front, back and oblique bands', 'A ring', 'A single round cord'], 'It is a strong triangular ligament on the medial side.', 4, 5, 'Ulnar collateral ligament'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\belbow joint\\b[^.]*', '\\b(capsule|ligaments?) of the elbow( joint)?\\b[^.]*'],
    'The elbow joint has one capsule for the humero-ulnar, humeroradial and upper radio-ulnar joints, a triangular ulnar collateral ligament medially, a radial collateral ligament laterally blending with the annular ligament round the head of the radius, and brachialis on its front.', 'Dissection · Joints of the upper limb');

  const wr = dissectConcept(WRIST_JOINT, 'dissect-wrist-joint', 'Dissection: wrist joint and carpal tunnel',
    ['dissection of the wrist joint', 'dissection of the wrist', 'carpal tunnel dissection', 'contents of the carpal tunnel', 'ligaments of the wrist'],
    { position: [-0.33, 0.88, 0.3], target: [-0.26, 0.86, 0.02] },
    [
      ['What forms the roof of the carpal tunnel?', ['Flexor retinaculum', 'Extensor retinaculum', 'Palmar aponeurosis'], 'The flexor retinaculum bridges the carpal bones to form the tunnel.', 2, 3, 'Flexor retinaculum of wrist'],
      ['Which nerve passes through the carpal tunnel?', ['Median nerve', 'Ulnar nerve', 'Radial nerve'], 'The median nerve runs in the tunnel just under the retinaculum.', 3, 4, 'Median nerve'],
      ['How many long flexor tendons pass through the carpal tunnel?', ['Nine', 'Four', 'Twelve'], 'Four superficialis, four profundus and flexor pollicis longus.', 3, 4, 'Flexor digitorum profundus'],
      ['Which structures pass outside (superficial to) the carpal tunnel on the little-finger side?', ['Ulnar nerve and artery', 'Median nerve and flexor pollicis longus', 'Radial artery and nerve'], 'The ulnar nerve and artery pass in front of the retinaculum (in Guyon\'s canal).', 3, 4, 'Ulnar nerve'],
      ['Which skin area is spared in carpal tunnel syndrome?', ['The centre of the palm', 'The tip of the index finger', 'The thumb pad'], 'The palmar branch of the median nerve passes in front of the retinaculum.', 1, 2, 'Palmar branch of median nerve'],
      ['Which bone does the ulna NOT touch at the wrist?', ['The carpal bones', 'The radius', 'The articular disc'], 'The articular disc lies between the ulna and the carpus; the ulna does not reach the carpal bones.', 5, 6, 'Articular disc of distal radio-ulnar joint'],
      ['Which carpal bones form the lower surface of the wrist joint?', ['Scaphoid, lunate and triquetrum', 'Trapezium and trapezoid', 'Capitate and hamate'], 'The proximal row (scaphoid, lunate, triquetrum) meets the radius and disc.', 5, 6, 'Lunate bone'],
      ['Which ligament runs from the radius across the scaphoid to the capitate?', ['Radioscaphocapitate ligament', 'Ulnar collateral ligament of the wrist', 'Annular ligament'], 'One of the strong palmar radiocarpal ligaments.', 4, 5, 'Radioscaphocapitate ligament'],
      ['After a fall, which carpal bone can dislocate forwards and press on the median nerve?', ['Lunate', 'Hamate', 'Pisiform'], 'A lunate dislocation pushes into the carpal tunnel.', 5, 6, 'Lunate bone'],
      ['Which tendon runs in its own canal beside the carpal tunnel?', ['Flexor carpi radialis', 'Flexor pollicis longus', 'Flexor digitorum superficialis'], 'The flexor carpi radialis tendon runs in a split of the retinaculum, separate from the tunnel.', 3, 4, ''],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\bwrist( joint)?\\b[^.]*', '\\bcontents of the carpal tunnel\\b[^.]*', '\\b(ligaments|capsule) of the wrist( joint)?\\b[^.]*'],
    'The flexor retinaculum roofs the carpal tunnel, which carries the median nerve and nine long flexor tendons; the ulnar nerve and artery pass outside it. The wrist joint is between the radius with the articular disc and the scaphoid, lunate and triquetrum, held by strong palmar radiocarpal ligaments and the collateral ligaments.', 'Dissection · Joints of the upper limb');

  palm.avoid = ['\\b(back|dorsum) of the hand\\b'];
  kinesiologyPack.concepts.push(ff, fb, palm, hb, sh, el, wr);
}
// end of Stage D2
// Stage D3 (Ossevia Dissection, lower limb I, 9 Nov 2026): front of the thigh and femoral triangle, medial thigh,
// gluteal region, back of the thigh, popliteal fossa. 10 original self-test questions per region.
{
  const LL = 'Dissection · Lower limb';
  const tf = dissectConcept(THIGH_FRONT, 'dissect-thigh-front', 'Dissection: front of the thigh and femoral triangle',
    ['dissection of the front of the thigh', 'dissection of the femoral triangle', 'femoral triangle dissection', 'contents of the femoral triangle', 'boundaries of the femoral triangle', 'anterior compartment of the thigh', 'front compartment of the thigh', 'contents of the adductor canal'],
    { position: [-0.24, 0.76, 0.6], target: [-0.08, 0.73, 0.02] },
    [
      ['Where does the great saphenous vein end?', ['In the femoral vein at the saphenous opening', 'In the popliteal vein', 'In the external iliac artery'], 'It joins the femoral vein through the saphenous opening just below the groin.', 1, 2, 'Great saphenous vein'],
      ['Which skin nerve is pressed in meralgia paraesthetica?', ['Lateral femoral cutaneous nerve', 'Femoral nerve', 'Saphenous nerve'], 'The lateral cutaneous nerve of the thigh can be pressed near the anterior superior iliac spine: burning numbness of the outer thigh.', 1, 2, 'Lateral femoral cutaneous nerve'],
      ['What is the thick lateral band of the fascia lata?', ['Iliotibial tract', 'Inguinal ligament', 'Patellar retinaculum'], 'The iliotibial tract runs from the iliac crest to the lateral condyle of the tibia.', 2, 3, 'Iliotibial tract'],
      ['Which muscle forms the lateral side of the femoral triangle?', ['Sartorius', 'Adductor longus', 'Pectineus'], 'Sartorius laterally, adductor longus medially, the inguinal ligament above.', 3, 4, 'Sartorius muscle'],
      ['From lateral to medial, what lies in the femoral triangle?', ['Femoral nerve, artery, vein', 'Femoral vein, artery, nerve', 'Femoral artery, nerve, vein'], 'Nerve, artery, vein (then the femoral canal) from lateral to medial.', 3, 4, 'Femoral artery'],
      ['Which artery is the main blood supply of the head of the femur?', ['Medial circumflex femoral artery', 'Lateral circumflex femoral artery', 'Obturator artery'], 'The medial circumflex femoral artery supplies most of the head; it can be torn in a fracture of the neck of the femur.', 3, 4, 'Medial circumflex femoral artery'],
      ['Where does a femoral hernia come down?', ['Through the femoral canal, medial to the femoral vein', 'Lateral to the femoral nerve', 'Through the adductor hiatus'], 'The femoral canal is the most medial part of the femoral sheath.', 3, 4, 'Femoral vein'],
      ['Which part of quadriceps crosses both the hip and the knee?', ['Rectus femoris', 'Vastus lateralis', 'Vastus intermedius'], 'Rectus femoris arises from the hip bone; the vasti from the femur.', 4, 5, 'Rectus femoris muscle'],
      ['Which muscle roofs the adductor canal?', ['Sartorius', 'Gracilis', 'Vastus lateralis'], 'Sartorius covers the canal between vastus medialis and the adductors.', 5, 6, 'Saphenous nerve'],
      ['Which nerve runs in the adductor canal and supplies the skin of the medial leg?', ['Saphenous nerve', 'Obturator nerve', 'Sural nerve'], 'The saphenous nerve is the long skin branch of the femoral nerve.', 5, 6, 'Saphenous nerve'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(front of the thigh|femoral triangle)\\b[^.]*', '\\b(contents|boundaries|floor|roof) of the (femoral triangle|adductor canal)\\b[^.]*', '\\b(anterior|front) compartment of the thigh\\b[^.]*'],
    'The femoral triangle is bounded by sartorius, adductor longus and the inguinal ligament and holds, from lateral to medial, the femoral nerve, artery and vein; under sartorius the adductor canal carries the femoral vessels and the saphenous nerve; quadriceps (rectus femoris and the three vasti) fills the front of the thigh.', LL);

  const tm = dissectConcept(THIGH_MEDIAL, 'dissect-thigh-medial', 'Dissection: medial side of the thigh',
    ['dissection of the medial thigh', 'dissection of the medial side of the thigh', 'medial compartment of the thigh', 'adductor compartment', 'adductor muscles dissection'],
    { position: [0.25, 0.74, 0.35], target: [-0.06, 0.72, 0.0] },
    [
      ['Which nerve supplies the medial compartment of the thigh?', ['Obturator nerve', 'Femoral nerve', 'Sciatic nerve'], 'The obturator nerve supplies the adductors and gracilis.', 3, 4, 'Gracilis muscle'],
      ['Which adductor reaches down to the tibia?', ['Gracilis', 'Adductor longus', 'Adductor brevis'], 'Gracilis inserts on the medial tibia with sartorius and semitendinosus (pes anserinus).', 3, 4, 'Gracilis muscle'],
      ['Which muscle is most often torn in a groin strain?', ['Adductor longus', 'Adductor magnus', 'Pectineus'], 'Adductor longus near its origin on the pubis.', 3, 4, 'Adductor longus'],
      ['On which muscle does the anterior branch of the obturator nerve lie?', ['Adductor brevis (on its front)', 'Adductor magnus (behind it)', 'Gracilis'], 'The anterior branch lies in front of adductor brevis, the posterior branch behind it.', 4, 5, 'Anterior branch of obturator nerve'],
      ['Where does the posterior branch of the obturator nerve lie?', ['Behind adductor brevis', 'In front of adductor longus', 'In the adductor canal'], 'It lies behind adductor brevis, on adductor magnus.', 5, 6, 'Posterior branch of obturator nerve'],
      ['Which is the largest adductor?', ['Adductor magnus', 'Adductor longus', 'Pectineus'], 'Adductor magnus; its lower (hamstring) part is supplied by the sciatic nerve.', 5, 6, 'Adductor magnus'],
      ['What passes through the adductor hiatus?', ['The femoral vessels, to the back of the knee', 'The obturator nerve', 'The great saphenous vein'], 'The femoral artery and vein pass through the gap in adductor magnus to become the popliteal vessels.', 5, 6, 'Adductor magnus'],
      ['Where is pectineus?', ['High in the medial thigh, beside adductor longus', 'Behind the knee', 'In the buttock'], 'Pectineus lies at the top, lateral to adductor longus, in the floor of the femoral triangle.', 3, 4, 'Pectineus muscle'],
      ['An obturator nerve injury causes what?', ['Weak bringing in of the thigh and a numb patch on the inner thigh', 'Foot drop', 'A positive Trendelenburg sign'], 'The adductors are weak and the skin of the inner thigh is numb.', 5, 6, 'Anterior branch of obturator nerve'],
      ['Which muscle lies deep at the top of the medial thigh and turns the hip out?', ['Obturator externus', 'Gracilis', 'Sartorius'], 'Obturator externus runs from the outer surface of the obturator membrane to the trochanteric fossa.', 5, 6, 'Obturator externus'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\bmedial (side of the )?thigh\\b[^.]*', '\\b(medial|adductor) compartment of the thigh\\b[^.]*'],
    'The medial compartment holds pectineus, adductor longus, gracilis, adductor brevis, adductor magnus and obturator externus, supplied by the obturator nerve (anterior branch in front of and posterior branch behind adductor brevis).', LL);

  const gl = dissectConcept(GLUTEAL_REGION, 'dissect-gluteal-region', 'Dissection: gluteal region',
    ['dissection of the gluteal region', 'gluteal region dissection', 'dissection of the buttock', 'structures below piriformis', 'structures above piriformis'],
    { position: [-0.16, 0.9, -0.78], target: [-0.07, 0.88, -0.05] },
    [
      ['Which muscle is the key landmark of the gluteal region?', ['Piriformis', 'Gluteus minimus', 'Quadratus femoris'], 'Nerves and vessels leave the pelvis above or below piriformis.', 4, 5, 'Piriformis muscle'],
      ['Where does the sciatic nerve usually come out?', ['Below piriformis', 'Above piriformis', 'Through gluteus medius'], 'It leaves through the greater sciatic foramen below piriformis.', 4, 5, 'Sciatic nerve'],
      ['Which nerve supplies gluteus maximus?', ['Inferior gluteal nerve', 'Superior gluteal nerve', 'Sciatic nerve'], 'The inferior gluteal nerve leaves below piriformis.', 4, 5, 'Inferior gluteal nerve'],
      ['Which nerve supplies gluteus medius and minimus?', ['Superior gluteal nerve', 'Inferior gluteal nerve', 'Obturator nerve'], 'The superior gluteal nerve comes out above piriformis and runs between the two muscles.', 5, 6, 'Superior gluteal nerve'],
      ['Where should an injection into the buttock be given?', ['The upper outer quarter', 'The lower inner quarter', 'Directly over the ischial tuberosity'], 'The upper outer quarter is away from the sciatic nerve.', 4, 5, 'Sciatic nerve'],
      ['What does a positive Trendelenburg sign show?', ['Weak hip abductors (gluteus medius and minimus)', 'Weak hip flexors', 'A torn hamstring'], 'Standing on the weak side, the pelvis drops on the other side.', 5, 6, 'Gluteus minimus muscle'],
      ['What is the main action of gluteus maximus?', ['Extending the hip', 'Flexing the hip', 'Turning the hip in'], 'It extends the hip strongly, as in climbing stairs or rising from a chair.', 3, 4, 'Gluteus maximus muscle'],
      ['Which small muscles lie below piriformis and turn the hip out?', ['Gemelli, obturator internus and quadratus femoris', 'Gluteus medius and minimus', 'Iliacus and psoas'], 'The short lateral rotators lie below piriformis.', 4, 5, 'Obturator internus'],
      ['Which ligament runs from the sacrum to the ischial tuberosity?', ['Sacrotuberous ligament', 'Iliofemoral ligament', 'Inguinal ligament'], 'The sacrotuberous ligament, with the sacrospinous ligament, forms the sciatic foramina.', 4, 5, 'Sacrotuberous ligament'],
      ['Which skin nerve comes out with the sciatic nerve and runs down the back of the thigh?', ['Posterior femoral cutaneous nerve', 'Lateral femoral cutaneous nerve', 'Saphenous nerve'], 'The posterior cutaneous nerve of the thigh lies beside the sciatic nerve.', 4, 5, 'Posterior femoral cutaneous nerve'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\b(gluteal region|buttock)\\b[^.]*', '\\bstructures (passing )?(above|below) (the )?piriformis\\b[^.]*'],
    'Under gluteus maximus lie gluteus medius and minimus, piriformis and the short lateral rotators (gemelli, obturator internus, quadratus femoris); the superior gluteal nerve and vessels leave above piriformis and the sciatic nerve, inferior gluteal nerve and vessels and posterior cutaneous nerve of the thigh below it.', LL);

  const tb = dissectConcept(THIGH_BACK, 'dissect-thigh-back', 'Dissection: back of the thigh',
    ['dissection of the back of the thigh', 'posterior compartment of the thigh', 'back compartment of the thigh', 'hamstring compartment'],
    { position: [-0.3, 0.7, -0.62], target: [-0.08, 0.68, -0.05] },
    [
      ['From where do the hamstrings arise?', ['The ischial tuberosity', 'The anterior superior iliac spine', 'The greater trochanter'], 'Semitendinosus, semimembranosus and the long head of biceps arise from the ischial tuberosity.', 3, 4, 'Semitendinosus muscle'],
      ['Which hamstring lies on the lateral side?', ['Biceps femoris', 'Semitendinosus', 'Semimembranosus'], 'Biceps femoris goes to the head of the fibula.', 3, 4, 'Long head of biceps femoris'],
      ['Which hamstring has a long, cord-like tendon?', ['Semitendinosus', 'Semimembranosus', 'Short head of biceps'], 'Semitendinosus (half tendon) has a long tendon to the tibia.', 3, 4, 'Semitendinosus muscle'],
      ['Which part of biceps femoris is NOT a true hamstring (does not cross the hip)?', ['The short head', 'The long head', 'Neither'], 'The short head arises from the femur and crosses only the knee.', 4, 5, 'Short head of biceps femoris'],
      ['On which muscle does the sciatic nerve run in the back of the thigh?', ['Adductor magnus', 'Vastus lateralis', 'Gracilis'], 'It lies on adductor magnus, under the long head of biceps.', 4, 5, 'Sciatic nerve'],
      ['Into which two nerves does the sciatic nerve divide?', ['Tibial and common fibular nerves', 'Femoral and obturator nerves', 'Sural and saphenous nerves'], 'Usually above the knee.', 5, 6, 'Tibial nerve'],
      ['Which arteries come through from the front to supply the hamstrings?', ['Perforating branches of the deep femoral artery', 'Genicular arteries', 'Superior gluteal artery'], 'The perforating arteries pass through adductor magnus.', 4, 5, 'Perforating femoral arteries'],
      ['When do the hamstrings work hardest in sprinting?', ['At the end of the swing, slowing the leg', 'At push-off only', 'While standing still'], 'They lengthen under load as they slow the swinging leg, when strains happen.', 3, 4, 'Long head of biceps femoris'],
      ['Which nerve supplies the hamstrings?', ['Sciatic nerve (its tibial part; the short head from its fibular part)', 'Femoral nerve', 'Obturator nerve'], 'The tibial part of the sciatic nerve supplies the true hamstrings; the common fibular part the short head.', 4, 5, 'Sciatic nerve'],
      ['Which skin nerve runs down the middle of the back of the thigh under the fascia?', ['Posterior femoral cutaneous nerve', 'Saphenous nerve', 'Lateral femoral cutaneous nerve'], 'It supplies the skin of the back of the thigh down to the popliteal fossa.', 3, 4, ''],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\bback of the thigh\\b[^.]*', '\\b(posterior|back|hamstring) compartment( of the thigh)?\\b[^.]*'],
    'The back of the thigh holds the hamstrings (long head of biceps femoris, semitendinosus, semimembranosus, from the ischial tuberosity) and the short head of biceps; the sciatic nerve runs on adductor magnus under biceps and divides into the tibial and common fibular nerves.', LL);

  const pf = dissectConcept(POPLITEAL_FOSSA, 'dissect-popliteal-fossa', 'Dissection: popliteal fossa',
    ['dissection of the popliteal fossa', 'popliteal fossa dissection', 'boundaries of the popliteal fossa', 'contents of the popliteal fossa', 'floor of the popliteal fossa', 'roof of the popliteal fossa'],
    { position: [-0.28, 0.48, -0.5], target: [-0.07, 0.46, -0.05] },
    [
      ['Which vein comes up the back of the calf and joins the popliteal vein?', ['Small saphenous vein', 'Great saphenous vein', 'Femoral vein'], 'The small saphenous vein pierces the deep fascia to join the popliteal vein.', 1, 2, 'Small saphenous vein'],
      ['What shape is the popliteal fossa?', ['A diamond', 'A triangle', 'A circle'], 'Hamstrings above, gastrocnemius heads below.', 3, 4, 'Long head of biceps femoris'],
      ['Which muscle forms the upper lateral side of the fossa?', ['Biceps femoris', 'Semimembranosus', 'Medial head of gastrocnemius'], 'Biceps femoris above and lateral; semitendinosus and semimembranosus above and medial.', 3, 4, 'Long head of biceps femoris'],
      ['From the surface inwards, what is the order of the main contents?', ['Tibial nerve, popliteal vein, popliteal artery', 'Popliteal artery, vein, nerve', 'Popliteal vein, nerve, artery'], 'The artery lies deepest, on the joint.', 4, 5, 'Popliteal artery'],
      ['Why is the popliteal pulse hard to feel?', ['The artery lies deep, on the bone and joint', 'There is no artery there', 'The vein covers it completely'], 'It lies deepest in the fossa; feel with the knee slightly bent.', 4, 5, 'Popliteal artery'],
      ['Which nerve runs along biceps femoris to the neck of the fibula?', ['Common fibular nerve', 'Tibial nerve', 'Sural nerve'], 'It winds round the neck of the fibula just under the skin.', 4, 5, 'Common fibular nerve'],
      ['An injury at the neck of the fibula causes what?', ['Foot drop', 'Wrist drop', 'Loss of knee extension'], 'The common fibular nerve supplies the muscles that lift the foot.', 4, 5, 'Common fibular nerve'],
      ['Which muscle in the floor of the fossa unlocks the knee?', ['Popliteus', 'Plantaris', 'Soleus'], 'Popliteus turns the femur outwards on the tibia (or the tibia in) at the start of bending.', 5, 6, 'Popliteus muscle'],
      ['Which ligament on the back of the knee comes from semimembranosus?', ['Oblique popliteal ligament', 'Patellar ligament', 'Fibular collateral ligament'], 'It runs upwards and laterally across the back of the capsule.', 5, 6, 'Oblique popliteal ligament'],
      ['A Baker\'s cyst is usually a swollen bursa between which two muscles?', ['Semimembranosus and the medial head of gastrocnemius', 'Biceps femoris and the lateral head', 'Popliteus and soleus'], 'The semimembranosus-gastrocnemius bursa, often joined to the knee joint.', 5, 6, 'Medial head of gastrocnemius'],
    ],
    ['\\b(dissect\\w*)\\b[^.]{0,40}\\bpopliteal fossa\\b[^.]*', '\\b(contents|boundaries|floor|roof) of the popliteal fossa\\b[^.]*'],
    'The popliteal fossa is a diamond between the hamstrings above and the heads of gastrocnemius below; from the surface inwards it holds the tibial nerve, popliteal vein and popliteal artery, with the common fibular nerve along biceps femoris; its floor is the femur, the oblique popliteal ligament and popliteus.', LL);

  kinesiologyPack.concepts.push(tf, tm, gl, tb, pf);
}
// end of Stage D3
// Regrouping of the shelves (owner, 9 Nov, after Stage 78): structure goes with Anatomy, clinical neurology, cardiorespiratory,
// electrophysical agents and clinical rehabilitation get their own groups; joints, muscles, gait, posture, assessment and
// musculoskeletal conditions stay with Kinesiology, mechanics with Biomechanics. Only the shelf names change.
{
  const SHELF: Record<string, string> = {
    'Kinesiology · Breathing': 'Cardiorespiratory · Breathing',
    'Kinesiology · Heart, lungs and circulation': 'Cardiorespiratory · Heart, lungs and circulation',
    'Kinesiology · Neurological movement problems': 'Neurology · Movement problems',
    'Kinesiology · Neuroanatomy and lesion localisation': 'Neurology · Lesion localisation',
    'Kinesiology · Nerves and neurodynamics': 'Neurology · Neurodynamics and entrapment',
    'Kinesiology · Electrical stimulation': 'Electrophysical agents · Electrical stimulation',
    'Kinesiology · Physical agents': 'Electrophysical agents · Physical agents',
    'Kinesiology · Exercise prescription': 'Clinical rehabilitation · Exercise prescription',
    'Kinesiology · Skin and referred pain': 'Clinical rehabilitation · Skin and referred pain',
    'Kinesiology · Function and rehabilitation': 'Clinical rehabilitation · Function and rehabilitation',
    'Kinesiology · Prosthetics, orthotics and healing': 'Clinical rehabilitation · Prosthetics, orthotics and healing',
    'Kinesiology · Taping and dry needling': 'Clinical rehabilitation · Taping and dry needling',
    'Kinesiology · Stretching, facilitation and traction': 'Clinical rehabilitation · Stretching, facilitation and traction',
    'Kinesiology · Joint mobilisation': 'Clinical rehabilitation · Joint mobilisation',
    'Kinesiology · Children\'s conditions': 'Clinical rehabilitation · Children\'s conditions',
    'Kinesiology · Lifespan': 'Clinical rehabilitation · Lifespan',
  };
  const BY_ID: Record<string, string> = {
    'cortex-body-map': 'Anatomy · Neuroanatomy', 'cortical-areas': 'Anatomy · Neuroanatomy', 'cranial-nerves': 'Anatomy · Neuroanatomy', 'spinal-tracts-crossing': 'Anatomy · Neuroanatomy',
    'nerve-paths': 'Anatomy · Nerves and dermatomes', dermatomes: 'Anatomy · Nerves and dermatomes',
    'semicircular-canals': 'Neurology · Vestibular', 'dix-hallpike': 'Neurology · Vestibular', 'epley-manoeuvre': 'Neurology · Vestibular', 'head-impulse-test': 'Neurology · Vestibular',
    'postural-drainage': 'Cardiorespiratory · Airway clearance', 'active-cycle-breathing': 'Cardiorespiratory · Airway clearance',
  };
  for (const c of kinesiologyPack.concepts) {
    if (BY_ID[c.id]) c.theme = BY_ID[c.id];
    else if (c.theme && SHELF[c.theme]) c.theme = SHELF[c.theme];
  }
}
// the clinical implication beside the 3D view, for every concept
for (const c of kinesiologyPack.concepts) if (CLINICAL[c.id]) c.clinical = CLINICAL[c.id];
