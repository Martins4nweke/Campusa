// Kinesiology pack: the whole-skeleton "kinesiology body" with the plumb line and posture deviations (Week 6),
// balance, centre of gravity and the hip lever system (Week 2), and gait with its compensations (Weeks 9-10).
// Built from the atlas bones (core/kineBody.ts). All Illustrative: typical textbook angles, not one patient.

import type { Concept, ConceptPack } from '../core/types';
import type { ProceduralRegistry } from '../core/viewer';
import { buildArthro, type ArthroMode } from '../core/kineArthro';
import { buildKine, type KineParams } from '../core/kineBody';

const BASE = '/medvr/atlas/v10';
const HEAD_BASE = '/medvr/atlas/v11';

export const kineRegistry: ProceduralRegistry = {
  'kine-arthro': (params) => buildArthro({ mode: String(params.mode) as ArthroMode }),
  'kine-body': (params) => buildKine({ base: BASE, headBase: HEAD_BASE, ...(params as unknown as Partial<KineParams>) } as KineParams),
};

const SIDE = { position: [-3, 0.95, 0] as [number, number, number], target: [0, 0.9, 0] as [number, number, number] };

function concept(
  id: string, title: string, triggers: string[], params: Record<string, string | number | boolean>,
  cam: { position: [number, number, number]; target: [number, number, number] },
  captions: { anatomy: string; physiology: string; medicine: string },
  claimText: string, sourceIds: string[],
): Concept {
  return {
    id, title, theme: 'Clinical kinesiology', triggers, status: 'illustrative',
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
    what, ['perry', 'neumann']);

const ARTH = { position: [0.1, 0.1, 1.5] as [number, number, number], target: [0.1, 0.05, 0] as [number, number, number] };
const arth = (id: string, title: string, trig: string[], mode: string, a: string, m: string, claim: string) =>
  concept(id, title, trig, { mode }, mode === 'convex' || mode === 'concave' ? { position: [0, 0.0, 1.3], target: [0, 0, 0] } : ARTH,
    { anatomy: a + ' (a schematic, not a real joint). Orange ticks: moving surface. Blue ticks: fixed surface. Press Play.', physiology: 'Arrows show the direction of each movement of the surface.', medicine: m }, claim, ['neumann', 'kendall']);
export const kinesiologyPack: ConceptPack = {
  formatVersion: 1,
  id: 'kinesiology',
  title: 'Clinical kinesiology',
  version: '0.1.0',
  credits: [],
  sources: [
    { id: 'z-anatomy', citation: 'Z-Anatomy, the libre 3D atlas of anatomy (Kervyn, Zielinski and contributors). CC BY-SA 4.0.', url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy' },
    { id: 'kendall', citation: 'Kendall, F. P., McCreary, E. K., Provance, P. G., Rodgers, M. M., & Romani, W. A. (2005). Muscles: Testing and function with posture and pain (5th ed.). Lippincott Williams & Wilkins.' },
    { id: 'neumann', citation: 'Neumann, D. A. (2017). Kinesiology of the musculoskeletal system: Foundations for rehabilitation (3rd ed.). Elsevier.' },
    { id: 'perry', citation: 'Perry, J., & Burnfield, J. M. (2010). Gait analysis: Normal and pathological function (2nd ed.). SLACK.' },
    { id: 'winter', citation: 'Winter, D. A. (2009). Biomechanics and motor control of human movement (4th ed.). Wiley.' },
  ],
  concepts: [
    post('posture-plumb', 'Plumb line: normal standing posture', ['plumb line', 'plumbline', 'posture analysis', 'standing posture', 'ideal posture'], 'normal', SIDE, 'Ideal alignment (Kendall): the line falls through the ear, shoulder, greater trochanter, slightly in front of the knee axis and ankle.'),
    post('posture-lordosis', 'Lordotic posture', ['lordosis', 'lordotic posture', 'anterior pelvic tilt', 'hyperlordosis'], 'lordosis', SIDE, 'Anterior pelvic tilt with increased lumbar lordosis and thoracic kyphosis. Tight hip flexors and back extensors; weak abdominals and gluteals.'),
    post('posture-flat-back', 'Flat back posture', ['flat back', 'flatback', 'posterior pelvic tilt'], 'flat-back', SIDE, 'Posterior pelvic tilt, reduced lumbar lordosis, hips extended. Tight hamstrings.'),
    post('posture-sway-back', 'Sway back posture', ['sway back', 'swayback'], 'sway-back', SIDE, 'Pelvis shifted forward, posterior tilt, hips extended, knees hyperextended, long thoracic kyphosis, head forward.'),
    post('posture-forward-head', 'Forward head posture', ['forward head', 'rounded shoulders', 'upper crossed'], 'forward-head', SIDE, 'The head sits in front of the shoulders: lower cervical flexion with upper cervical extension.'),
    post('posture-scoliosis', 'Scoliosis (back view)', ['scoliosis', 'lateral curvature', 'rib hump'], 'scoliosis', BACK, 'A lateral curve with vertebral rotation (rib hump). Seen from behind, the spine leaves the plumb line.'),
    concept('balance-lean', 'Centre of gravity and base of support', ['centre of gravity', 'center of gravity', 'base of support', 'line of gravity', 'stability', 'limit of stability'],
      { mode: 'balance', stance: 'lean' }, OBL,
      { anatomy: 'Press Play: the body leans forward as one piece over the ankles. The line of gravity turns red when it leaves the base of support.', physiology: 'The weight (W) and the ground reaction (R) are equal and opposite; W times its moment arm about the ankle is the torque the calf muscles must balance.', medicine: 'Switch on to stoop (hips and trunk flexed): the centre of gravity starts nearer the toes, so the margin of stability shrinks.' },
      'A body is in equilibrium when the line of gravity falls within the base of support. The whole-body centre of gravity is computed from standard segment masses (Winter) and the posed joint centres.', ['winter', 'neumann']),
    concept('balance-one-leg', 'One-leg stance and the hip abductors', ['one leg stance', 'single leg stance', 'hip abductors lever', 'trendelenburg sign', 'abductor force'],
      { mode: 'balance', stance: 'one-leg' }, FRONT,
      { anatomy: 'Press Play: the body shifts over the right foot. Purple bars are the moment arms of body weight and of the abductors about the hip.', physiology: 'The abductors have the shorter moment arm, so their force is a multiple of body weight; the hip joint reaction force is larger still.', medicine: 'Switch on: weak or paralysed abductors (superior gluteal nerve). The pelvis drops on the lifted side and the line of gravity falls outside the foot.' },
      'In single-leg stance the hip abductors must balance the moment of body weight; their moment arm is shorter, so the muscle force and the joint reaction force exceed body weight.', ['neumann', 'winter']),
    arth('arthro-roll', 'Roll of a joint surface', ['joint roll', 'roll of the joint', 'roll and slide'], 'roll', 'Roll: equal arcs of the two surfaces meet, so new points meet new points', 'Switch on has no effect here.', 'In a roll, new points on one surface meet new points on the other.'),
    arth('arthro-slide', 'Slide (glide) of a joint surface', ['joint slide', 'joint glide', 'glide of the joint', 'translation of joint surface'], 'slide', 'Slide: one point of the moving surface meets many points of the fixed one', 'Switch on has no effect here.', 'In a slide (glide), one point of the moving surface contacts many points of the other.'),
    arth('arthro-spin', 'Spin of a joint surface', ['joint spin', 'spin of the joint'], 'spin', 'Spin: the surface turns about a fixed axis at one point of contact', 'Switch on has no effect here.', 'In a spin, one point of contact stays and the bone turns about its long axis.'),
    arth('arthro-convex', 'Convex on concave rule', ['convex concave rule', 'convex on concave', 'convex-concave rule', 'convex concave'], 'convex', 'Convex head in a concave socket: roll and slide in opposite directions', 'Switch on: the slide is lost (tight capsule). The head only rolls and rides up the socket.', 'When a convex surface moves on a concave one, roll and slide are in opposite directions, so the centre of the head stays in place.'),
    arth('arthro-concave', 'Concave on convex rule', ['concave convex rule', 'concave on convex', 'concave-convex rule'], 'concave', 'Concave surface on a convex one: roll and slide in the same direction', 'Switch on: the slide is lost and the surface only rolls.', 'When a concave surface moves on a convex one, roll and slide are in the same direction.'),
    gait('gait-normal', 'Normal gait cycle', ['gait cycle', 'normal gait', 'walking cycle', 'gait', 'walking'], 'normal', 'Normal walking: stance is about 60% of the cycle and swing 40%.'),
    gait('gait-trendelenburg', 'Trendelenburg gait', ['trendelenburg gait', 'trendelenburg sign gait', 'gluteus medius gait'], 'trendelenburg', 'Weak right gluteus medius: the pelvis drops on the left in right stance.'),
    gait('gait-lurch', 'Gluteus medius lurch', ['gluteus medius lurch', 'compensated trendelenburg', 'lurch'], 'lurch', 'The trunk leans over the weak hip in stance, shortening the weight moment arm.'),
    gait('gait-foot-drop', 'Foot drop (steppage) gait', ['foot drop gait', 'steppage', 'steppage gait', 'foot slap'], 'foot-drop', 'Dorsiflexors paralysed (common fibular nerve): foot slap at heel strike, high steppage in swing.'),
    gait('gait-hemiplegic', 'Hemiplegic gait', ['hemiplegic gait', 'circumduction', 'stroke gait', 'hip hiking'], 'hemiplegic', 'Stiff knee, plantarflexed ankle, circumduction and hip hiking, arm held flexed.'),
    gait('gait-antalgic', 'Antalgic gait', ['antalgic gait', 'painful limp', 'limp'], 'antalgic', 'Painful hip: short stance on the painful side and a trunk lean over the painful hip.'),
  ],
};
