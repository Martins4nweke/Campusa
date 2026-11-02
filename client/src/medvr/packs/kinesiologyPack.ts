// Kinesiology pack: the whole-skeleton "kinesiology body" with the plumb line and posture deviations (Week 6),
// balance, centre of gravity and the hip lever system (Week 2), and gait with its compensations (Weeks 9-10).
// Built from the atlas bones (core/kineBody.ts). All Illustrative: typical textbook angles, not one patient.
// Joint mechanics on real bones (core/kineJoint.ts): the convex-concave rule, roll, slide and spin at the shoulder,
// hip and knee, playable, with live numbers measured on the Z-Anatomy bones.
// Shelves: every concept's theme starts with its shelf, "Biomechanics" or "Kinesiology". No course codes or weeks.

import type { Concept, ConceptPack, PlaySpec } from '../core/types';
import type { ProceduralRegistry } from '../core/viewer';
import { buildArthro, type ArthroMode } from '../core/kineArthro';
import { buildKine, type KineParams } from '../core/kineBody';
import { buildJoint, type JointKey } from '../core/kineJoint';

const BASE = '/medvr/atlas/v10';
const HEAD_BASE = '/medvr/atlas/v11';
const JOINT_BASE = '/medvr/joints/v1';

export const kineRegistry: ProceduralRegistry = {
  'kine-arthro': (params) => buildArthro({ mode: String(params.mode) as ArthroMode }),
  'kine-body': (params) => buildKine({ base: BASE, headBase: HEAD_BASE, ...(params as unknown as Partial<KineParams>) } as KineParams),
  'kine-joint': (params) => buildJoint({ base: JOINT_BASE, joint: String(params.joint) as JointKey }),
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

export const kinesiologyPack: ConceptPack = {
  formatVersion: 1,
  id: 'kinesiology',
  title: 'Clinical kinesiology',
  version: '0.1.0',
  credits: [
    {
      text: 'Z-Anatomy, the libre 3D atlas of anatomy (Gauthier Kervyn, Marcin Zielinski and contributors). Modified for MedVR: bones cut to the joint ends, smoothed, joint surfaces fitted and compressed',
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
    { id: 'johal2005', citation: "Johal, P., Williams, A., Wragg, P., Hunt, D., & Gedroyc, W. (2005). Tibio-femoral movement in the living knee: A study of weight bearing and non-weight bearing knee kinematics using 'interventional' MRI. Journal of Biomechanics, 38(2), 269-276." },
  ],
  concepts: [
    shoulderJoint,
    hipJoint,
    kneeJoint,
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
