// Muscle actions for the anatomy atlas: "play biceps" bends the elbow, "play deltoid" abducts the shoulder.
//
// The atlas pieces are fixed shapes (no skeleton inside), so movement is made on the device:
//  - each joint gets a pivot and axes, measured from the ends of its bones (humeral head, elbow, wrist...);
//  - bones beyond the joint turn as solid pieces; bones before it stay still (scapula, hip bone);
//  - muscles, tendons, vessels and nerves are bent smoothly: a point turns with the joint in proportion to how
//    far beyond the joint it lies and how close it is to the moving limb, so a muscle crossing the joint
//    stretches instead of tearing apart.
// Joint chains are applied distal first (wrist, forearm, elbow, then shoulder), all from the resting pose.
// Angles follow the textbook directions; values are typical ranges, Illustrative.

import * as THREE from 'three';
import { LESIONS } from './atlasLesions';

/** A movement of one joint or group, e.g. "elbow.flex", "scapula.elev" (cm), "fingers.flex", "f2.flex", "thumb.abd". */
export type DofKey = string;
export type Pose = Partial<Record<DofKey, number>>; // degrees (slides: cm)

export interface Motion {
  /** What the students read, e.g. "elbow flexion". */
  label: string;
  /** The movement goes from `from` (default: resting pose) to `to` and back. */
  to: Pose;
  from?: Pose;
  /** Held during the movement (e.g. the elbow bent to 90° to show rotation of the arm). */
  hold?: Pose;
  /** A muscle that shortens in place (muscles of facial expression, which move skin, not bones): the muscles whose
   *  names match shorten by `contract` (0..1) towards their origin, which lies in the direction `toward` (given for
   *  the right side; mirrored for the left), or, for a ring muscle (orbicularis), towards the ring's centre. */
  contract?: { match: RegExp; toward?: [number, number, number]; ring?: boolean; midline?: boolean; horizontal?: boolean };
  /** Breathing (thorax), by `breathe` in the pose (1 = full movement, negative = the other way): the diaphragm's
   *  dome descends, or the ribs swing up (pump and bucket handle) and the sternum moves up and forwards. */
  breathe?: 'diaphragm' | 'ribs';
}

const D = (label: string, to: Pose, extra: Partial<Motion> = {}): Motion => ({ label, to, ...extra });
const ELBOW90: Pose = { 'elbow.flex': 90 };
/** A muscle of facial expression shortening (towards `toward`, right side; a ring muscle without it). */
const F = (label: string, match: RegExp, toward?: [number, number, number]): Motion => ({ label, to: { contract: 1 }, contract: { match, toward, ring: !toward } });
const KNEE90: Pose = { 'knee.flex': 90, 'hip.flex': 90 };

/** Main actions of each muscle group (ids from atlasFacts). Missing ids: movement not shown yet. */
export const MUSCLE_MOTIONS: Record<string, { motions: Motion[]; note?: string }> = {
  // Shoulder
  deltoid: { motions: [D('shoulder abduction (middle fibres)', { 'shoulder.abd': 90 }), D('shoulder flexion (anterior fibres)', { 'shoulder.flex': 80 }), D('shoulder extension (posterior fibres)', { 'shoulder.flex': -40 })] },
  supraspinatus: { motions: [D('starts shoulder abduction (first 15°) and holds the humeral head in the glenoid', { 'shoulder.abd': 30 })] },
  infraspinatus: { motions: [D('lateral rotation of the shoulder', { 'shoulder.rot': 50 }, { hold: ELBOW90 })] },
  'teres-minor': { motions: [D('lateral rotation of the shoulder', { 'shoulder.rot': 45 }, { hold: ELBOW90 })] },
  subscapularis: { motions: [D('medial rotation of the shoulder', { 'shoulder.rot': -60 }, { hold: ELBOW90 })] },
  'teres-major': { motions: [D('adduction of the shoulder', { 'shoulder.abd': 0 }, { from: { 'shoulder.abd': 80 } }), D('medial rotation of the shoulder', { 'shoulder.rot': -50 }, { hold: ELBOW90 })] },
  latissimus: { motions: [D('extension of the shoulder', { 'shoulder.flex': -40 }), D('adduction of the shoulder', { 'shoulder.abd': 0 }, { from: { 'shoulder.abd': 90 } }), D('medial rotation of the shoulder', { 'shoulder.rot': -50 }, { hold: ELBOW90 })] },
  'pectoralis-major': { motions: [D('adduction of the shoulder', { 'shoulder.abd': 0 }, { from: { 'shoulder.abd': 90 } }), D('flexion of the shoulder (clavicular head)', { 'shoulder.flex': 80 }), D('medial rotation of the shoulder', { 'shoulder.rot': -50 }, { hold: ELBOW90 })] },
  coracobrachialis: { motions: [D('flexion of the shoulder', { 'shoulder.flex': 60 }), D('adduction of the shoulder', { 'shoulder.abd': 0 }, { from: { 'shoulder.abd': 60 } })] },
  trapezius: { motions: [D('elevation of the scapula (upper fibres)', { 'scapula.elev': 3 }), D('retraction of the scapula (middle fibres)', { 'scapula.prot': -3 }), D('upward rotation of the scapula (upper and lower fibres, with serratus anterior)', { 'scapula.rot': 30 })] },
  'levator-scapulae': { motions: [D('elevation of the scapula', { 'scapula.elev': 3 }), D('downward rotation of the scapula', { 'scapula.rot': -15 })] },
  rhomboids: { motions: [D('retraction of the scapula', { 'scapula.prot': -3 }), D('elevation and downward rotation of the scapula', { 'scapula.elev': 1.5, 'scapula.rot': -15 })] },
  'serratus-anterior': { motions: [D('protraction of the scapula (punching forwards)', { 'scapula.prot': 4 }), D('upward rotation of the scapula (with trapezius)', { 'scapula.rot': 30 })], note: 'it holds the scapula against the chest wall; weakness gives a winged scapula' },
  'pectoralis-minor': { motions: [D('protraction and depression of the scapula', { 'scapula.prot': 2.5, 'scapula.elev': -2 })] },
  subclavius: { motions: [D('depression of the clavicle (and shoulder)', { 'scapula.elev': -1.5 })], note: 'mainly steadies the clavicle at the sternoclavicular joint' },
  // Elbow and forearm
  biceps: { motions: [D('elbow flexion', { 'elbow.flex': 130 }), D('supination of the forearm (elbow bent)', { 'forearm.pron': 0 }, { from: { 'forearm.pron': 90 }, hold: ELBOW90 })] },
  brachialis: { motions: [D('elbow flexion', { 'elbow.flex': 130 })] },
  brachioradialis: { motions: [D('elbow flexion (forearm mid-prone)', { 'elbow.flex': 120 }, { hold: { 'forearm.pron': 60 } })] },
  triceps: { motions: [D('elbow extension', { 'elbow.flex': 0 }, { from: { 'elbow.flex': 120 } })] },
  anconeus: { motions: [D('elbow extension', { 'elbow.flex': 0 }, { from: { 'elbow.flex': 100 } })] },
  'pronator-teres': { motions: [D('pronation of the forearm', { 'forearm.pron': 80 }, { hold: ELBOW90 })] },
  'pronator-quadratus': { motions: [D('pronation of the forearm', { 'forearm.pron': 80 }, { hold: ELBOW90 })] },
  supinator: { motions: [D('supination of the forearm', { 'forearm.pron': 0 }, { from: { 'forearm.pron': 80 }, hold: ELBOW90 })] },
  // Wrist, fingers and thumb
  fcr: { motions: [D('wrist flexion', { 'wrist.flex': 60 }), D('radial deviation (abduction) of the wrist', { 'wrist.dev': 20 })] },
  'palmaris-longus': { motions: [D('wrist flexion', { 'wrist.flex': 50 })] },
  fcu: { motions: [D('wrist flexion', { 'wrist.flex': 60 }), D('ulnar deviation (adduction) of the wrist', { 'wrist.dev': -30 })] },
  fds: { motions: [D('flexion of the fingers at the PIP joints (and MCP)', { 'fingers.pip': 90, 'fingers.mcp': 40 }), D('wrist flexion', { 'wrist.flex': 50 })] },
  fdp: { motions: [D('flexion of the fingers, the only flexor of the DIP joints', { 'fingers.flex': 85 }), D('wrist flexion', { 'wrist.flex': 50 })] },
  fpl: { motions: [D('flexion of the thumb (IP joint)', { 'thumb.ip': 70, 'thumb.mcp': 30 })] },
  ecrl: { motions: [D('wrist extension', { 'wrist.flex': -60 }), D('radial deviation of the wrist', { 'wrist.dev': 20 })] },
  ecrb: { motions: [D('wrist extension', { 'wrist.flex': -60 }), D('radial deviation of the wrist', { 'wrist.dev': 15 })] },
  ecu: { motions: [D('wrist extension', { 'wrist.flex': -50 }), D('ulnar deviation of the wrist', { 'wrist.dev': -30 })] },
  'ext-digitorum': { motions: [D('extension of the fingers', { 'fingers.flex': -10 }, { from: { 'fingers.flex': 70 } }), D('wrist extension', { 'wrist.flex': -50 })] },
  edm: { motions: [D('extension of the little finger', { 'f5.flex': -10 }, { from: { 'f5.flex': 70 } })] },
  'extensor-indicis': { motions: [D('extension of the index finger', { 'f2.flex': -10 }, { from: { 'f2.flex': 70 } })] },
  'thumb-extensors': { motions: [D('extension of the thumb (EPL, EPB)', { 'thumb.flex': -30 }), D('abduction of the thumb (APL)', { 'thumb.abd': 40 })] },
  thenar: { motions: [D('abduction of the thumb', { 'thumb.abd': 45 }), D('opposition of the thumb', { 'thumb.abd': 45, 'thumb.flex': 45 })] },
  'adductor-pollicis': { motions: [D('adduction of the thumb (key grip)', { 'thumb.abd': 0 }, { from: { 'thumb.abd': 45 } })] },
  hypothenar: { motions: [D('flexion of the little finger (MCP)', { 'f5.flex': 50 }), D('abduction of the little finger', { 'f5.spread': 25 })] },
  'lumbricals-hand': { motions: [D('flexion at the MCP joints with the fingers straight', { 'fingers.mcp': 60 })] },
  'interossei-hand': { motions: [D('spreading the fingers (abduction, dorsal interossei)', { 'fingers.spread': 15 }), D('bringing the fingers together (adduction, palmar interossei)', { 'fingers.spread': 0 }, { from: { 'fingers.spread': 15 } })] },
  // Hip
  'gluteus-maximus': { motions: [D('hip extension', { 'hip.flex': -15 }, { from: { 'hip.flex': 70 } }), D('lateral rotation of the hip', { 'hip.rot': 40 }, { hold: KNEE90 })] },
  'gluteus-medius-minimus': { motions: [D('hip abduction', { 'hip.abd': 35 }), D('medial rotation of the hip', { 'hip.rot': -35 }, { hold: KNEE90 })], note: 'in walking they keep the pelvis level when the other foot is off the ground' },
  tfl: { motions: [D('hip flexion and abduction', { 'hip.flex': 30, 'hip.abd': 20 }), D('medial rotation of the hip', { 'hip.rot': -30 }, { hold: KNEE90 })] },
  piriformis: { motions: [D('lateral rotation of the hip', { 'hip.rot': 40 }, { hold: KNEE90 })] },
  'obturator-internus': { motions: [D('lateral rotation of the hip', { 'hip.rot': 40 }, { hold: KNEE90 })] },
  'quadratus-femoris': { motions: [D('lateral rotation of the hip', { 'hip.rot': 40 }, { hold: KNEE90 })] },
  'obturator-externus': { motions: [D('lateral rotation of the hip', { 'hip.rot': 40 }, { hold: KNEE90 })] },
  iliopsoas: { motions: [D('hip flexion', { 'hip.flex': 100, 'knee.flex': 90 })] },
  sartorius: { motions: [D('flexes, abducts and laterally rotates the hip and flexes the knee ("tailor\'s position")', { 'hip.flex': 60, 'hip.abd': 25, 'hip.rot': 30, 'knee.flex': 80 })] },
  quadriceps: { motions: [D('knee extension', { 'knee.flex': 0 }, { from: { 'knee.flex': 90 } }), D('hip flexion (rectus femoris)', { 'hip.flex': 45 })] },
  pectineus: { motions: [D('hip flexion and adduction', { 'hip.flex': 40, 'hip.abd': -10 })] },
  adductors: { motions: [D('hip adduction', { 'hip.abd': -10 }, { from: { 'hip.abd': 35 } })] },
  'adductor-magnus': { motions: [D('hip adduction', { 'hip.abd': -10 }, { from: { 'hip.abd': 35 } }), D('hip extension (hamstring part)', { 'hip.flex': 0 }, { from: { 'hip.flex': 60 } })] },
  hamstrings: { motions: [D('knee flexion', { 'knee.flex': 100 }), D('hip extension', { 'hip.flex': -15 }, { from: { 'hip.flex': 60 } })] },
  'biceps-femoris-short': { motions: [D('knee flexion', { 'knee.flex': 100 })] },
  // Knee, ankle, foot and toes
  'anterior-leg': { motions: [D('dorsiflexion of the ankle', { 'ankle.dorsi': 25 }), D('inversion of the foot (tibialis anterior)', { 'ankle.inv': 25 }), D('extension of the toes (extensor digitorum and hallucis longus)', { 'toes.flex': -30 })] },
  'lateral-leg': { motions: [D('eversion of the foot', { 'ankle.inv': -20 }), D('plantarflexion of the ankle', { 'ankle.dorsi': -30 })] },
  'triceps-surae': { motions: [D('plantarflexion of the ankle', { 'ankle.dorsi': -40 }), D('knee flexion (gastrocnemius)', { 'knee.flex': 60 })] },
  popliteus: { motions: [D('unlocks the extended knee (starts knee flexion)', { 'knee.flex': 25 })] },
  'deep-posterior-leg': { motions: [D('plantarflexion of the ankle', { 'ankle.dorsi': -35 }), D('inversion of the foot', { 'ankle.inv': 25 }), D('flexion of the toes (flexor digitorum and hallucis longus)', { 'toes.flex': 45 })] },
  'dorsum-foot': { motions: [D('extension of the toes', { 'toes.flex': -25 })] },
  'medial-plantar': { motions: [D('flexion of the big toe', { 'toe1.flex': 35 }), D('flexion of the toes (flexor digitorum brevis)', { 'toes.flex': 35 })] },
  'lateral-plantar': { motions: [D('flexion of the toes', { 'toes.flex': 30 })], note: 'they also support the arches of the foot' },
  'lumbricals-foot': { motions: [D('flexion at the MTP joints', { 'toes.mtp': 30 })] },
};

// Head and neck (ids from atlasFacts, region head-neck). Jaw slides in cm.
const JAW_OPEN: Pose = { 'jaw.open': 30 };
const HYOID_UP: Pose = { 'hyoid.up': 1.5, 'hyoid.fwd': 0.4 };
Object.assign(MUSCLE_MOTIONS, {
  masseter: { motions: [D('closing the mouth (elevation of the mandible)', { 'jaw.open': 0 }, { from: JAW_OPEN })] },
  temporalis: { motions: [D('closing the mouth (elevation of the mandible)', { 'jaw.open': 0 }, { from: JAW_OPEN }), D('retraction of the mandible (posterior fibres)', { 'jaw.protrude': 0 }, { from: { 'jaw.protrude': 0.6 } })] },
  'medial-pterygoid': { motions: [D('closing the mouth', { 'jaw.open': 0 }, { from: JAW_OPEN }), D('side-to-side grinding (with the lateral pterygoid)', { 'jaw.side': 0.6 })] },
  'lateral-pterygoid': { motions: [D('opening the mouth (the condyle glides forwards)', { 'jaw.open': 22, 'jaw.protrude': 0.5 }), D('protrusion of the mandible', { 'jaw.protrude': 0.7 })] },
  'digastric-anterior': { motions: [D('opening the mouth (depression of the mandible)', JAW_OPEN), D('raising the hyoid (swallowing, with the jaw fixed)', { 'hyoid.up': 1.4, 'hyoid.fwd': 0.3 })] },
  'digastric-posterior': { motions: [D('opening the mouth (with the anterior belly)', JAW_OPEN), D('raising and pulling the hyoid backwards', { 'hyoid.up': 1.4, 'hyoid.fwd': -0.4 })] },
  mylohyoid: { motions: [D('opening the mouth', { 'jaw.open': 18 }), D('raising the floor of the mouth and the hyoid (swallowing)', { 'hyoid.up': 1.5, 'hyoid.fwd': 0.3 })] },
  geniohyoid: { motions: [D('opening the mouth', { 'jaw.open': 18 }), D('pulling the hyoid up and forwards', { 'hyoid.up': 1.0, 'hyoid.fwd': 0.8 })] },
  sternocleidomastoid: { motions: [D('flexion of the neck (both muscles)', { 'neck.flex': 30 }), D('turning the face to the opposite side (right muscle: to the left)', { 'neck.rot': -45 }), D('lateral flexion to the same side', { 'neck.lat': 25 })] },
  scalenes: { motions: [D('lateral flexion of the neck', { 'neck.lat': 20 })], note: 'they also raise the first and second ribs in deep breathing' },
  prevertebral: { motions: [D('flexion of the neck', { 'neck.flex': 25 })] },
  'facial-expression': {
    motions: [
      F('frontalis: raises the eyebrows and wrinkles the forehead (surprise)', /^frontalis/i, [0, 1, 0.1]),
      F('corrugator supercilii: draws the eyebrows together (frowning)', /^corrugator/i, [1, 0, 0]),
      F('orbicularis oculi: closes the eye (blinking, screwing up the eyes)', /orbicularis oculi/i),
      F('zygomaticus major: draws the corner of the mouth up and out (smiling)', /^zygomaticus major/i, [-0.6, 0.7, -0.3]),
      F('levator labii superioris: raises the upper lip', /^levator labii superioris/i, [0, 1, 0]),
      F('buccinator: presses the cheek against the teeth (blowing, chewing)', /^bucinator|^buccinator/i, [0, 0, -1]),
      { ...F('orbicularis oris: closes and purses the lips (whistling)', /orbicularis oris/i), contract: { match: /orbicularis oris/i, ring: true, midline: true } },
      F('depressor anguli oris: pulls the corner of the mouth down (sadness)', /^depressor anguli oris/i, [0, -1, 0]),
      F('mentalis: raises and wrinkles the skin of the chin (pouting)', /^mentalis/i, [0, 1, 0]),
      F('platysma: tenses the skin of the neck and pulls the mouth down', /^platysma/i, [0, -1, 0.15]),
    ],
    note: 'they move the skin of the face; the skin is not in this model, so each muscle is shown shortening',
  },
  stylohyoid: { motions: [D('raising and pulling the hyoid backwards (swallowing)', { 'hyoid.up': 1.4, 'hyoid.fwd': -0.5 })] },
  infrahyoid: { motions: [D('lowering the hyoid and larynx after swallowing', { 'hyoid.up': 0 }, { from: HYOID_UP })] },
  thyrohyoid: { motions: [D('lowering the hyoid', { 'hyoid.up': 0 }, { from: HYOID_UP })], note: 'with the hyoid fixed it raises the larynx' },
  tongue: { motions: [], note: 'genioglossus protrudes the tongue, hyoglossus depresses it; tongue movement is not shown' },
  stylopharyngeus: { motions: [D('raising the larynx (swallowing)', { 'hyoid.up': 1.2 })], note: 'it also raises and widens the pharynx' },
  'extraocular-iii': {
    motions: [
      D('elevation of the eye (superior rectus)', { 'eye.up': 25 }),
      D('depression of the eye (inferior rectus)', { 'eye.up': -25 }),
      D('adduction: turning the eye in (medial rectus)', { 'eye.out': -30 }),
      D('elevation and extorsion (inferior oblique)', { 'eye.up': 18, 'eye.out': 8, 'eye.tort': -12 }),
    ],
    note: 'levator palpebrae superioris raises the upper eyelid (the eyelid is not in this model); each eye is shown with its own muscles',
  },
  'superior-oblique': { motions: [D('depression, intorsion and abduction of the eye', { 'eye.up': -18, 'eye.tort': 12, 'eye.out': 8 })], note: 'it depresses the eye most when the eye is turned in (looking down to read or walk downstairs)' },
  'lateral-rectus': { motions: [D('abduction: turning the eye outwards', { 'eye.out': 30 })] },
  cricothyroid: { motions: [], note: 'it tilts the thyroid cartilage forwards and tenses the vocal folds (higher pitch); not shown' },
  'larynx-intrinsic': { motions: [], note: 'they open (posterior crico-arytenoid) and close the vocal folds; not shown' },
} satisfies Record<string, { motions: Motion[]; note?: string }>);

// Thorax: breathing (ids from atlasFacts, region thorax).
const B = (label: string, mode: 'diaphragm' | 'ribs', amount = 1): Motion => ({ label, to: { breathe: amount }, breathe: mode });
Object.assign(MUSCLE_MOTIONS, {
  diaphragm: { motions: [B('inspiration: the dome descends and the chest gets taller (quiet breathing)', 'diaphragm')] },
  'external-intercostals': { motions: [B('inspiration: the ribs rise (pump handle in front, bucket handle at the sides)', 'ribs')] },
  'internal-intercostals': { motions: [B('forced expiration: the ribs are pulled down (interosseous part)', 'ribs', -0.7)], note: 'the parasternal (interchondral) part helps raise the ribs in inspiration' },
  'innermost-intercostals': { motions: [B('forced expiration: the ribs are pulled down (with the internal intercostals)', 'ribs', -0.6)] },
  'transversus-thoracis': { motions: [B('forced expiration: the costal cartilages are pulled down', 'ribs', -0.5)] },
  'levatores-costarum': { motions: [B('raising the ribs (inspiration)', 'ribs', 0.6)] },
} satisfies Record<string, { motions: Motion[]; note?: string }>);

// Abdomen (ids from atlasFacts, region abdomen): the wall muscles shorten in place.
Object.assign(MUSCLE_MOTIONS, {
  'rectus-abdominis': { motions: [F('rectus abdominis: flexes the trunk, drawing the thorax towards the pubis', /^rectus abdominis/i, [0, -1, 0])], note: 'with the other wall muscles it also compresses the abdomen (forced expiration, coughing, straining)' },
  'external-oblique': { motions: [F('external oblique: compresses the abdomen and flexes and rotates the trunk (to the opposite side)', /^external abdominal oblique/i, [-0.55, 0.7, -0.35])] },
  'internal-oblique': { motions: [F('internal oblique: compresses the abdomen and flexes and rotates the trunk (to the same side)', /^internal abdominal oblique/i, [-0.6, -0.7, -0.2])] },
  'transversus-abdominis': { motions: [{ ...F('transversus abdominis: draws the abdominal wall in like a corset (core stability, forced expiration)', /^transversus abdominis/i), contract: { match: /^transversus abdominis/i, ring: true, horizontal: true, midline: true } }] },
  pyramidalis: { motions: [F('pyramidalis: tenses the linea alba', /^pyramidalis/i, [0, -1, 0])] },
  'quadratus-lumborum-abd': { motions: [], note: 'it fixes the twelfth rib in inspiration and bends the trunk to its own side' },
  'psoas-abd': { motions: [], note: 'it flexes the hip (see the lower limb view) and, with the other side, the lumbar spine' },
  'iliacus-abd': { motions: [], note: 'it flexes the hip with psoas (see the lower limb view)' },
} satisfies Record<string, { motions: Motion[]; note?: string }>);

// Pelvis and perineum: the pelvic floor lifts and squeezes.
Object.assign(MUSCLE_MOTIONS, {
  'levator-ani': { motions: [F('levator ani: lifts the pelvic floor and draws it forwards towards the pubis (pelvic floor contraction)', /^(iliococcygeus|pubococcygeus|pubo-analis|puborectalis)/i, [0, 0.7, 0.7])], note: 'puborectalis kinks the anorectal junction forwards, which helps continence' },
  coccygeus: { motions: [F('coccygeus: supports the pelvic floor and pulls the coccyx forwards', /^coccygeus/i, [-0.9, 0.2, 0.4])] },
  'external-anal-sphincter': { motions: [{ ...F('external anal sphincter: closes the anal canal', /^external anal sphincter/i), contract: { match: /^external anal sphincter/i, ring: true, horizontal: true, midline: true } }] },
  bulbospongiosus: { motions: [{ ...F('bulbospongiosus: narrows the vaginal opening (a perineal sphincter) and compresses the bulb of the vestibule', /^bulbospongiosus/i), contract: { match: /^bulbospongiosus/i, ring: true, horizontal: true, midline: true } }], note: 'it also helps erection of the clitoris and empties the urethra' },
  ischiocavernosus: { motions: [F('ischiocavernosus: draws the crus of the clitoris back towards the ischial tuberosity (maintains erection)', /^ischiocavernosus/i, [-0.4, -0.2, -0.9])] },
  'superficial-transverse-perineal': { motions: [F('superficial transverse perineal: pulls on the perineal body from each side, steadying it', /^superficial transverse perineal/i, [-1, 0, -0.1])] },
  'deep-transverse-perineal': { motions: [F('deep transverse perineal: steadies the perineal body (with the urethral sphincter)', /^deep transverse perineal/i, [-1, 0.1, 0.1])] },
  'piriformis-pel': { motions: [], note: 'it rotates the hip laterally (see the lower limb view)' },
  'obturator-internus-pel': { motions: [], note: 'it rotates the hip laterally (see the lower limb view)' },
} satisfies Record<string, { motions: Motion[]; note?: string }>);

// Myotomes: the one key movement that tests each root (ISNCSCI key muscles), played by "test C6" -> Play myotome.
Object.assign(MUSCLE_MOTIONS, {
  'myotome-C5': { motions: [D('C5 myotome: elbow flexion (biceps, brachialis)', { 'elbow.flex': 130 })] },
  'myotome-C6': { motions: [D('C6 myotome: wrist extension (extensor carpi radialis longus and brevis)', { 'wrist.flex': -60 })] },
  'myotome-C7': { motions: [D('C7 myotome: elbow extension (triceps)', { 'elbow.flex': 0 }, { from: { 'elbow.flex': 120 } })] },
  'myotome-C8': { motions: [D('C8 myotome: finger flexion (flexor digitorum profundus)', { 'fingers.flex': 85 })] },
  'myotome-T1': { motions: [D('T1 myotome: abduction of the little finger (abductor digiti minimi)', { 'f5.spread': 25 })] },
  'myotome-L2': { motions: [D('L2 myotome: hip flexion (iliopsoas)', { 'hip.flex': 100, 'knee.flex': 90 })] },
  'myotome-L3': { motions: [D('L3 myotome: knee extension (quadriceps)', { 'knee.flex': 0 }, { from: { 'knee.flex': 90 } })] },
  'myotome-L4': { motions: [D('L4 myotome: ankle dorsiflexion (tibialis anterior)', { 'ankle.dorsi': 25 })] },
  'myotome-L5': { motions: [D('L5 myotome: extension of the great toe (extensor hallucis longus)', { 'toes.flex': -30 })] },
  'myotome-S1': { motions: [D('S1 myotome: ankle plantarflexion (gastrocnemius, soleus)', { 'ankle.dorsi': -40 })] },
} satisfies Record<string, { motions: Motion[]; note?: string }>);

// Lesions: the deformity or posture of each, played as a movement into the position and back.
for (const l of LESIONS) if (l.pose) MUSCLE_MOTIONS[`lesion-${l.id}`] = { motions: [D(`${l.title}: ${l.pose.label.toLowerCase()}`, l.pose.to)] };

/** Seconds for one movement (there and back); several movements play one after another, then repeat. */
export const MOTION_SECONDS = 3.2;

// ---- Joints ----

type JointId = string;

interface Joint {
  id: JointId;
  /** Order of application: smaller first (finger tips, then wrist, elbow, shoulder, scapula). */
  rank: number;
  pivot: THREE.Vector3;
  /** Unit vector along the moving segment (from the pivot towards the next joint). */
  dir: THREE.Vector3;
  /** Length of the moving segment and its radius (soft tissue within it moves). */
  length: number;
  /** The bone chain beyond the joint (pivot, next joints, tip): "inside the limb" is measured from it. */
  path: THREE.Vector3[];
  radius: number;
  /** Blend zone around the pivot along `dir` (m). */
  zone: number;
  /** Axis for each movement of this joint, signed so a positive angle is the named movement. */
  axes: Record<string, THREE.Vector3>;
  /** How much of a movement this joint takes (e.g. finger flexion: MCP 0.8, PIP 1, DIP 0.7). */
  scale?: Record<string, number>;
  /** Slides (scapula): direction for 1 cm of each movement. */
  shifts?: Record<string, THREE.Vector3>;
  /** Rigid bones: weight 1 (move with the joint) or 0 (stay); others are bent by position. */
  rigid: (name: string) => number | undefined;
  /** A bone that moves more towards one end (the clavicle with the scapula: fixed at the sternum). */
  blend?: { bone: RegExp; from: THREE.Vector3; to: THREE.Vector3 };
  /** Forearm rotation: soft tissue turns gradually from elbow (0) to wrist (1). */
  twist?: boolean;
  /** Fingers, thumb, toes: only tissue close to the digit beyond the joint moves. */
  local?: boolean;
  /** Scapula: tissue on the scapula and in the arm moves with it. */
  scapula?: { samples: THREE.Vector3[]; arm: Joint };
  /** Jaw: tissue that hugs the mandible moves with it (everything else stays, so muscles stretch). */
  hug?: { samples: THREE.Vector3[]; near: number; far: number };
  /** Only this tissue may move with the joint (the eye: its own muscles and optic nerve). */
  soft?: RegExp;
  /** Neck: everything bends gradually with height, from no movement at `y0` to full movement at `y1`. */
  height?: { y0: number; y1: number };
}

const HAND = /(carpal|metacarpal|phalanx .* of hand|scaphoid|lunate|triquetrum|pisiform|trapezium|trapezoid|capitate|hamate)/i;
const FOOT = /(talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|phalanx .* of foot|sesamoid bones of foot)/i;

function pointsOf(meshes: THREE.Mesh[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(pos.count / 3000));
    for (let i = 0; i < pos.count; i += step) out.push(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone());
  }
  return out;
}
const centroid = (pts: THREE.Vector3[]) => pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
const yMax = (pts: THREE.Vector3[]) => pts.reduce((m, p) => Math.max(m, p.y), -Infinity);
const yMin = (pts: THREE.Vector3[]) => pts.reduce((m, p) => Math.min(m, p.y), Infinity);
const near = (pts: THREE.Vector3[], test: (p: THREE.Vector3) => boolean) => centroid(pts.filter(test));

/** Turn `axis` so a positive angle moves `probe` (relative to the pivot) along `want`. */
function signed(axis: THREE.Vector3, probe: THREE.Vector3, want: THREE.Vector3): THREE.Vector3 {
  const a = axis.clone().normalize();
  const moved = probe.clone().applyAxisAngle(a, 0.2).sub(probe);
  return moved.dot(want) >= 0 ? a : a.negate();
}

/** A chain of short bones (metacarpal and phalanges): the head (far end) of each bone, the base of the first
 *  and the tip of the last. */
function chainOf(bones: THREE.Vector3[][]): { heads: THREE.Vector3[]; base: THREE.Vector3; tip: THREE.Vector3 } | undefined {
  if (bones.length < 2 || bones.some((b) => !b.length)) return undefined;
  const cs = bones.map(centroid);
  const heads: THREE.Vector3[] = [];
  for (let k = 0; k + 1 < bones.length; k++) {
    const d = cs[k + 1].clone().sub(cs[k]).normalize();
    const pr = bones[k].map((p) => p.dot(d));
    const max = Math.max(...pr);
    heads.push(centroid(bones[k].filter((_, i) => pr[i] > max - 0.006)));
  }
  const dl = cs[cs.length - 1].clone().sub(cs[cs.length - 2]).normalize();
  const last = bones[bones.length - 1];
  const pl = last.map((p) => p.dot(dl));
  const maxL = Math.max(...pl);
  const tip = centroid(last.filter((_, i) => pl[i] > maxL - 0.004));
  const d0 = cs[1].clone().sub(cs[0]).normalize();
  const p0 = bones[0].map((p) => p.dot(d0));
  const min0 = Math.min(...p0);
  const base = centroid(bones[0].filter((_, i) => p0[i] < min0 + 0.006));
  return { heads, base, tip };
}

/** Measure the joints of a limb from its bones (positions in the atlas's own space). */
export function measureJoints(region: string, bone: (name: string) => THREE.Mesh[]): Joint[] {
  const joints: Joint[] = [];
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  if (region === 'upper-limb') {
    const hum = pointsOf(bone('Humerus'));
    const rad = pointsOf(bone('Radius'));
    const uln = pointsOf(bone('Ulna'));
    if (!hum.length || !rad.length || !uln.length) return joints;
    const hTop = yMax(hum);
    const hBot = yMin(hum);
    const shoulder = near(hum, (p) => p.y > hTop - 0.035);
    const elbow = near(hum, (p) => p.y < hBot + 0.02);
    const rBot = yMin(rad);
    const wrist = near(rad, (p) => p.y < rBot + 0.012).add(new THREE.Vector3(0, -0.01, 0));
    const lateral = new THREE.Vector3(Math.sign(shoulder.x) || -1, 0, 0); // away from the midline
    const armDir = elbow.clone().sub(shoulder).normalize();
    const foreDir = wrist.clone().sub(elbow).normalize();
    const handTip = wrist.clone().add(foreDir.clone().multiplyScalar(0.08));
    const radTop = near(rad, (p) => p.y > yMax(rad) - 0.012);
    const ulnBot = near(uln, (p) => p.y < yMin(uln) + 0.012);
    const proneAxis = ulnBot.clone().sub(radTop).normalize();
    const notFixed = (n: string) => (/^(scapula|clavicle)$/i.test(n) ? 0 : undefined);
    joints.push({
      id: 'shoulder', rank: 6, pivot: shoulder, path: [shoulder, elbow, wrist, handTip], dir: armDir, length: shoulder.distanceTo(handTip) + 0.1, radius: 0.08, zone: 0.035,
      axes: {
        'shoulder.abd': signed(Z, armDir, lateral),
        'shoulder.flex': signed(X, armDir, Z),
        // Lateral rotation (elbow bent, forearm pointing forwards): the forearm swings outwards.
        'shoulder.rot': signed(armDir, Z, lateral),
      },
      rigid: (n) => (/^(humerus|radius|ulna)$/i.test(n) || HAND.test(n) ? 1 : notFixed(n)),
    });
    joints.push({
      id: 'elbow', rank: 5, pivot: elbow, path: [elbow, wrist, handTip], dir: foreDir, length: elbow.distanceTo(handTip) + 0.08, radius: 0.055, zone: 0.025,
      axes: { 'elbow.flex': signed(X, foreDir, Z) },
      rigid: (n) => (/^(radius|ulna)$/i.test(n) || HAND.test(n) ? 1 : /^(humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'forearm', rank: 4, pivot: radTop, path: [radTop, wrist, handTip], dir: proneAxis, length: radTop.distanceTo(handTip) + 0.08, radius: 0.05, zone: 0.02, twist: true,
      // Pronation: the lower end of the radius crosses in front of the ulna (moves forwards first).
      axes: { 'forearm.pron': signed(proneAxis, wrist.clone().sub(radTop), Z) },
      rigid: (n) => (/^radius$/i.test(n) || HAND.test(n) ? 1 : /^(ulna|humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'wrist', rank: 3, pivot: wrist, path: [wrist, handTip], dir: foreDir, length: 0.22, radius: 0.06, zone: 0.012,
      axes: { 'wrist.flex': signed(X, foreDir, Z), 'wrist.dev': signed(Z, foreDir, lateral) },
      rigid: (n) => (HAND.test(n) ? 1 : /^(radius|ulna|humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
    // Scapula: slides (elevation, protraction) and turns (upward rotation) on the chest wall, carrying the arm;
    // the clavicle follows from its sternal end.
    const scap = pointsOf(bone('Scapula'));
    const clav = pointsOf(bone('Clavicle'));
    if (scap.length) {
      const sc = centroid(scap);
      const inferior = scap.reduce((a, p) => (p.y < a.y ? p : a), scap[0]);
      const shoulderJ = joints.find((x) => x.id === 'shoulder')!;
      const medialEnd = clav.length ? clav.reduce((a, p) => (Math.abs(p.x) < Math.abs(a.x) ? p : a), clav[0]) : sc;
      const lateralEnd = clav.length ? clav.reduce((a, p) => (Math.abs(p.x) > Math.abs(a.x) ? p : a), clav[0]) : sc;
      joints.push({
        id: 'scapula', rank: 7, pivot: sc, path: [sc], dir: Y.clone().negate(), length: 0.3, radius: 0.08, zone: 0.02,
        // Upward rotation: the inferior angle swings outwards and the glenoid turns up.
        axes: { 'scapula.rot': signed(Z, inferior.clone().sub(sc), lateral) },
        shifts: { 'scapula.elev': Y.clone(), 'scapula.prot': lateral.clone().multiplyScalar(0.6).add(Z.clone().multiplyScalar(0.8)).normalize() },
        rigid: (n) => (/^(scapula|humerus|radius|ulna)$/i.test(n) || HAND.test(n) ? 1 : /^clavicle$/i.test(n) ? undefined : 0),
        blend: { bone: /^clavicle$/i, from: medialEnd, to: lateralEnd },
        scapula: { samples: scap.filter((_, i) => i % Math.max(1, Math.floor(scap.length / 350)) === 0), arm: shoulderJ },
      });
    }
    // Fingers (MCP, PIP, DIP) and thumb (CMC, MCP, IP), measured from the metacarpals and phalanges.
    const ORD = ['first', 'second', 'third', 'fourth', 'fifth'];
    const ORDC = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
    const mcHead = (i: number) => {
      const c = chainOf([pointsOf(bone(`${ORDC[i]} metacarpal bone`)), pointsOf(bone(`Proximal phalanx of ${ORD[i]} finger of hand`))]);
      return c ? c.heads[0] : undefined;
    };
    const h2 = mcHead(1);
    const h3 = mcHead(2);
    const h5 = mcHead(4);
    if (h2 && h3 && h5) {
      // Palm normal (the palm faces forwards in the anatomical position) and the ulnar direction across the palm.
      let N = h2.clone().sub(h5).cross(h3.clone().sub(wrist)).normalize();
      if (N.z < 0) N = N.negate();
      const ulnar = h5.clone().sub(h2).normalize();
      for (let i = 1; i <= 4; i++) {
        const names = [`${ORDC[i]} metacarpal bone`, `Proximal phalanx of ${ORD[i]} finger of hand`, `Middle phalanx of ${ORD[i]} finger of hand`, `Distal phalanx of ${ORD[i]} finger of hand`];
        const c = chainOf(names.map((n) => pointsOf(bone(n))));
        if (!c) continue;
        const f = `f${i + 1}`;
        const away = i === 1 ? ulnar.clone().negate() : i >= 3 ? ulnar.clone() : null; // spreading: away from the middle finger
        const kinds = ['mcp', 'pip', 'dip'];
        const share = [0.8, 1, 0.7];
        for (let k = 0; k < 3; k++) {
          const pivot = c.heads[k];
          const path = [...c.heads.slice(k), c.tip];
          const dir = path[1].clone().sub(pivot).normalize();
          const flex = signed(dir.clone().cross(N), dir, N);
          const axes: Record<string, THREE.Vector3> = { 'fingers.flex': flex, [`${f}.flex`]: flex, [`fingers.${kinds[k]}`]: flex };
          if (k === 0 && away) {
            const sp = signed(N.clone(), dir, away);
            axes['fingers.spread'] = sp;
            axes[`${f}.spread`] = sp;
          }
          const moving = new Set(names.slice(k + 1).map((n) => n.toLowerCase()));
          joints.push({
            id: `${f}.${kinds[k]}`, rank: 2 - k, pivot, path, dir, length: 0.12, radius: 0.011, zone: 0.004, local: true,
            axes, scale: { 'fingers.flex': share[k], [`${f}.flex`]: share[k] },
            rigid: (n) => (moving.has(n.toLowerCase()) ? 1 : 0),
          });
        }
      }
      const tn = ['First metacarpal bone', 'Proximal phalanx of first finger of hand', 'Distal phalanx of first finger of hand'];
      const tc = chainOf(tn.map((n) => pointsOf(bone(n))));
      if (tc) {
        const pivots = [tc.base, ...tc.heads];
        const kinds = ['cmc', 'mcp', 'ip'];
        const share = [0.5, 1, 1];
        for (let k = 0; k < 3; k++) {
          const pivot = pivots[k];
          const path = [...pivots.slice(k), tc.tip];
          const dir = path[1].clone().sub(pivot).normalize();
          const flex = signed(dir.clone().cross(ulnar), dir, ulnar); // flexion: across the palm
          const axes: Record<string, THREE.Vector3> = { 'thumb.flex': flex, [`thumb.${kinds[k]}`]: flex };
          if (k === 0) axes['thumb.abd'] = signed(dir.clone().cross(N), dir, N); // palmar abduction: forwards, away from the palm
          const moving = new Set(tn.slice(k).map((n) => n.toLowerCase()));
          joints.push({
            id: `thumb.${kinds[k]}`, rank: 2 - k, pivot, path, dir, length: 0.12, radius: 0.014, zone: 0.005, local: true,
            axes, scale: { 'thumb.flex': share[k] },
            rigid: (n) => (moving.has(n.toLowerCase()) ? 1 : 0),
          });
        }
      }
    }
  } else if (region === 'head-neck') {
    const mand = pointsOf(bone('Mandible'));
    const c7 = pointsOf(bone('Vertebra C7'));
    const c1 = pointsOf(bone('Atlas (C1)'));
    if (mand.length) {
      // The two condyles: the highest points of the mandible at the back, one each side.
      const top = Math.max(...mand.map((p) => p.y));
      const back = mand.filter((p) => p.y > top - 0.012);
      const right = back.filter((p) => p.x < 0);
      const left = back.filter((p) => p.x >= 0);
      if (right.length && left.length) {
        const cr = centroid(right);
        const cl = centroid(left);
        const pivot = cr.clone().add(cl).multiplyScalar(0.5);
        const chin = mand.reduce((a, p) => (p.z > a.z ? p : a), mand[0]);
        const down = Y.clone().negate();
        joints.push({
          id: 'jaw', rank: 0, pivot, path: [pivot, chin], dir: chin.clone().sub(pivot).normalize(), length: 0.12, radius: 0.05, zone: 0.01,
          axes: { 'jaw.open': signed(cl.clone().sub(cr), chin.clone().sub(pivot), down) }, // opening: the chin goes down
          shifts: { 'jaw.protrude': Z.clone(), 'jaw.side': X.clone().negate() }, // forwards; to the right (-x)
          rigid: (n) => (/^mandible$|^lower /i.test(n) ? 1 : 0),
          hug: { samples: mand.filter((_, i) => i % Math.max(1, Math.floor(mand.length / 500)) === 0), near: 0.006, far: 0.02 },
        });
      }
    }
    // Each eye turns about the centre of its globe (sclera and cornea); its own muscles stretch where they
    // reach the globe, and the rest stays at the back of the orbit.
    for (const [side, lat] of [['right', -1], ['left', 1]] as const) {
      const globe = pointsOf([...bone(`Sclera (${side})`), ...bone(`Cornea (${side})`)]);
      if (!globe.length) continue;
      const c = centroid(globe);
      const front = c.clone().add(Z);
      const out = new THREE.Vector3(lat, 0, 0);
      joints.push({
        id: `eye-${side}`, rank: 0, pivot: c, path: [c, front], dir: Z.clone(), length: 0.025, radius: 0.013, zone: 0.002,
        axes: {
          'eye.up': signed(X, Z, Y), // elevation: the cornea goes up
          'eye.out': signed(Y, Z, out), // abduction: the cornea turns outwards
          'eye.tort': signed(Z, Y, out.clone().negate()), // intorsion: the top of the eye turns towards the nose
        },
        rigid: (n) => (new RegExp(`^(sclera|cornea) \\(${side}\\)$`, 'i').test(n) ? 1 : 0),
        soft: new RegExp(`(rectus|oblique|levator palpebrae|optic nerve|ciliary|ophthalmic).*\\(${side}\\)`, 'i'),
        hug: { samples: globe.filter((_, i) => i % Math.max(1, Math.floor(globe.length / 300)) === 0), near: 0.003, far: 0.012 },
      });
    }
    // Hyoid and larynx: slide up and forwards in swallowing; muscles attached to them stretch.
    const hy = pointsOf(bone('Hyoid bone'));
    if (hy.length) {
      const LARYNX = /^(hyoid bone|thyroid cartilage|cricoid cartilage|epiglottis|arytenoid|corniculate|cuneiform cartilage|triticeous|tracheal cartilage)/i;
      const lx = [...hy, ...pointsOf(bone('Thyroid cartilage')), ...pointsOf(bone('Cricoid cartilage'))];
      const c = centroid(hy);
      joints.push({
        id: 'hyoid', rank: 0, pivot: c, path: [c, c.clone().add(Y)], dir: Y.clone(), length: 0.05, radius: 0.03, zone: 0.01,
        axes: {},
        shifts: { 'hyoid.up': Y.clone(), 'hyoid.fwd': Z.clone() },
        rigid: (n) => (LARYNX.test(n) ? 1 : 0),
        hug: { samples: lx.filter((_, i) => i % Math.max(1, Math.floor(lx.length / 500)) === 0), near: 0.005, far: 0.018 },
      });
    }
    if (c7.length && c1.length) {
      const base = centroid(c7);
      const topC = centroid(c1);
      const up = topC.clone().sub(base).normalize();
      joints.push({
        id: 'neck', rank: 1, pivot: base, path: [base, topC], dir: up, length: 0.3, radius: 0.2, zone: 0.02,
        axes: {
          'neck.flex': signed(X, up, Z), // flexion: chin towards the chest (the head moves forwards)
          'neck.lat': signed(Z, up, X.clone().negate()), // lateral flexion to the right (-x)
          'neck.rot': signed(up, Z, X.clone().negate()), // rotation: the face turns to the right
        },
        rigid: () => undefined,
        height: { y0: base.y - 0.005, y1: topC.y + 0.01 },
      });
    }
  } else if (region === 'lower-limb') {
    const fem = pointsOf(bone('Femur'));
    const tib = pointsOf(bone('Tibia'));
    const tal = pointsOf(bone('Talus'));
    if (!fem.length || !tib.length) return joints;
    const fTop = yMax(fem);
    const top = fem.filter((p) => p.y > fTop - 0.06);
    const midX = top.reduce((a, p) => a + Math.abs(p.x), 0) / top.length;
    const hip = centroid(top.filter((p) => Math.abs(p.x) < midX)); // the femoral head is the medial part of the top
    const knee = near(fem, (p) => p.y < yMin(fem) + 0.025);
    const ankle = tal.length ? near(tal, (p) => p.y > yMax(tal) - 0.02) : near(tib, (p) => p.y < yMin(tib) + 0.015);
    const lateral = new THREE.Vector3(Math.sign(knee.x) || -1, 0, 0);
    const thighDir = knee.clone().sub(hip).normalize();
    const legDir = ankle.clone().sub(knee).normalize();
    const toe = ankle.clone().add(new THREE.Vector3(0, -0.04, 0.16));
    const footDir = toe.clone().sub(ankle).normalize();
    joints.push({
      id: 'hip', rank: 5, pivot: hip, path: [hip, knee, ankle, toe], dir: thighDir, length: hip.distanceTo(ankle) + 0.25, radius: 0.13, zone: 0.05,
      axes: {
        'hip.flex': signed(X, thighDir, Z),
        'hip.abd': signed(Z, thighDir, lateral),
        // Lateral rotation (hip and knee bent, as when sitting): the foot swings towards the midline. Rotation is
        // applied before flexion, when the bent leg still points backwards.
        'hip.rot': signed(thighDir, Z.clone().negate(), lateral.clone().negate()),
      },
      rigid: (n) => (/^(femur|patella|tibia|fibula)$/i.test(n) || FOOT.test(n) ? 1 : /^hip bone$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'knee', rank: 4, pivot: knee, path: [knee, ankle, toe], dir: legDir, length: knee.distanceTo(toe) + 0.05, radius: 0.075, zone: 0.03,
      // Knee flexion: the leg moves backwards.
      axes: { 'knee.flex': signed(X, legDir, Z.clone().negate()) },
      rigid: (n) => (/^(tibia|fibula)$/i.test(n) || FOOT.test(n) ? 1 : /^patella$/i.test(n) ? 0.35 : /^(femur|hip bone)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'ankle', rank: 3, pivot: ankle, path: [ankle, toe], dir: footDir, length: 0.28, radius: 0.08, zone: 0.02,
      axes: {
        'ankle.dorsi': signed(X, footDir, Y), // dorsiflexion: toes up
        'ankle.inv': signed(Z, new THREE.Vector3(0, -1, 0), lateral.clone().negate()), // inversion: the sole turns towards the midline
      },
      rigid: (n) => (FOOT.test(n) ? 1 : /^(tibia|fibula|femur|patella|hip bone)$/i.test(n) ? 0 : undefined),
    });
    // Toes: MTP and IP joints from the metatarsals and phalanges; flexion curls the toes towards the sole.
    const ORD = ['first', 'second', 'third', 'fourth', 'fifth'];
    const ORDC = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
    const sole = Y.clone().negate();
    for (let i = 0; i < 5; i++) {
      const names = [`${ORDC[i]} metatarsal bone`, `Proximal phalanx of ${ORD[i]} finger of foot`, ...(i ? [`Middle phalanx of ${ORD[i]} finger of foot`] : []), `Distal phalanx of ${ORD[i]} finger of foot`];
      const c = chainOf(names.map((n) => pointsOf(bone(n))));
      if (!c) continue;
      const t = `toe${i + 1}`;
      const kinds = i ? ['mtp', 'pip', 'dip'] : ['mtp', 'ip'];
      const share = i ? [0.6, 1, 0.7] : [0.6, 1];
      for (let k = 0; k < kinds.length; k++) {
        const pivot = c.heads[k];
        const path = [...c.heads.slice(k), c.tip];
        const dir = path[1].clone().sub(pivot).normalize();
        const flex = signed(dir.clone().cross(sole), dir, sole);
        const moving = new Set(names.slice(k + 1).map((n) => n.toLowerCase()));
        joints.push({
          id: `${t}.${kinds[k]}`, rank: 2 - k, pivot, path, dir, length: 0.08, radius: 0.012, zone: 0.004, local: true,
          axes: { 'toes.flex': flex, [`${t}.flex`]: flex, [`toes.${kinds[k] === 'mtp' ? 'mtp' : 'ip'}`]: flex },
          scale: { 'toes.flex': share[k], [`${t}.flex`]: share[k] },
          rigid: (n) => (moving.has(n.toLowerCase()) ? 1 : 0),
        });
      }
    }
  }
  return joints;
}

// ---- Deforming the meshes ----

interface Rest {
  pos: Float32Array; // resting positions (local)
  nrm?: Float32Array;
  weights: Map<JointId, Float32Array | number>;
  sphere?: THREE.Sphere; // resting bounds in the atlas's space (to skip pieces far from a finger or the scapula)
}

/** Distance from a point to a chain of segments. */
function toPath(p: THREE.Vector3, path: THREE.Vector3[]): number {
  let best = Infinity;
  const ab = new THREE.Vector3();
  const ap = new THREE.Vector3();
  for (let k = 0; k + 1 < path.length; k++) {
    ab.subVectors(path[k + 1], path[k]);
    ap.subVectors(p, path[k]);
    const t = Math.min(1, Math.max(0, ap.dot(ab) / Math.max(1e-9, ab.lengthSq())));
    best = Math.min(best, ap.sub(ab.multiplyScalar(t)).length());
  }
  return best;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class AtlasPoser {
  private rest = new Map<THREE.Mesh, Rest>();
  private posed = false;

  constructor(
    private joints: Joint[],
    private meshes: () => { mesh: THREE.Mesh; name: string; system: string }[],
    private region = '',
  ) {}

  get available() {
    return this.joints.length > 0 || this.region === 'thorax' || this.region === 'abdomen' || this.region === 'pelvis' || this.region === 'pelvis-female';
  }

  private restOf(mesh: THREE.Mesh): Rest {
    let r = this.rest.get(mesh);
    if (r) return r;
    const g = mesh.geometry;
    // Quantised (compressed) positions and normals are replaced by plain copies that can be moved.
    const p = g.getAttribute('position');
    const pos = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      pos[i * 3] = p.getX(i);
      pos[i * 3 + 1] = p.getY(i);
      pos[i * 3 + 2] = p.getZ(i);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
    const n = g.getAttribute('normal');
    let nrm: Float32Array | undefined;
    if (n) {
      nrm = new Float32Array(n.count * 3);
      for (let i = 0; i < n.count; i++) {
        nrm[i * 3] = n.getX(i);
        nrm[i * 3 + 1] = n.getY(i);
        nrm[i * 3 + 2] = n.getZ(i);
      }
      g.setAttribute('normal', new THREE.BufferAttribute(nrm.slice(), 3));
    }
    r = { pos, nrm, weights: new Map() };
    this.rest.set(mesh, r);
    return r;
  }

  private weightsFor(mesh: THREE.Mesh, name: string, system: string, j: Joint, r: Rest): Float32Array | number {
    const cached = r.weights.get(j.id);
    if (cached !== undefined) return cached;
    let w: Float32Array | number;
    const rigid = system === 'bone' ? j.rigid(name) : undefined;
    if (!r.sphere) {
      const box = new THREE.Box3();
      const t = new THREE.Vector3();
      for (let i = 0; i < r.pos.length; i += 3 * Math.max(1, Math.floor(r.pos.length / 3 / 500))) box.expandByPoint(t.set(r.pos[i], r.pos[i + 1], r.pos[i + 2]).applyMatrix4(mesh.matrixWorld));
      r.sphere = box.getBoundingSphere(new THREE.Sphere());
    }
    if (j.height && rigid === undefined) {
      // Neck: each point moves in proportion to its height between C7 and the skull.
      const out = new Float32Array(r.pos.length / 3);
      const v = new THREE.Vector3();
      let any = 0;
      for (let i = 0; i < out.length; i++) {
        v.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(mesh.matrixWorld);
        out[i] = smooth(j.height.y0, j.height.y1, v.y);
        any = Math.max(any, out[i]);
      }
      w = any > 0.001 ? out : 0;
    } else if (rigid !== undefined) w = rigid;
    else if (j.soft && system !== 'bone' && !j.soft.test(name)) w = 0;
    else if (j.hug && system !== 'bone') {
      // Jaw: tissue that hugs the mandible moves with it; the rest of a muscle stays, so it stretches.
      if (r.sphere.center.distanceTo(j.pivot) > r.sphere.radius + 0.16) w = 0;
      else {
        const out = new Float32Array(r.pos.length / 3);
        const v = new THREE.Vector3();
        let any = 0;
        for (let i = 0; i < out.length; i++) {
          v.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(mesh.matrixWorld);
          let d2 = Infinity;
          for (const q of j.hug.samples) d2 = Math.min(d2, v.distanceToSquared(q));
          out[i] = 1 - smooth(j.hug.near, j.hug.far, Math.sqrt(d2));
          any = Math.max(any, out[i]);
        }
        w = any > 0.001 ? out : 0;
      }
    } else if (system === 'bone' && j.blend?.bone.test(name)) {
      // The clavicle with the scapula: still at the sternum, moving fully at the acromion.
      const out = new Float32Array(r.pos.length / 3);
      const ab = j.blend.to.clone().sub(j.blend.from);
      const len2 = Math.max(1e-6, ab.lengthSq());
      const v = new THREE.Vector3();
      for (let i = 0; i < out.length; i++) {
        v.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(mesh.matrixWorld).sub(j.blend.from);
        out[i] = smooth(0.05, 1, v.dot(ab) / len2);
      }
      w = out;
    } else if (system === 'bone') w = 0;
    else if (j.local && toPath(r.sphere.center, j.path) > r.sphere.radius + j.radius + 0.01) w = 0; // far from this digit
    else if (j.local) {
      // Finger, thumb or toe: only tissue close to the digit beyond the joint (its tendons, skin, vessels) bends.
      const out = new Float32Array(r.pos.length / 3);
      const v = new THREE.Vector3();
      const wp = new THREE.Vector3();
      let any = 0;
      for (let i = 0; i < out.length; i++) {
        wp.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(mesh.matrixWorld);
        const along = v.copy(wp).sub(j.pivot).dot(j.dir);
        const wv = smooth(-j.zone, j.zone, along) * (1 - smooth(j.radius, j.radius + 0.006, toPath(wp, j.path)));
        out[i] = wv;
        any = Math.max(any, wv);
      }
      w = any > 0.001 ? out : 0;
    } else if (j.scapula) {
      // Scapula: tissue on the scapula, and the whole arm, move with it; muscles from the trunk stretch.
      const sc = j.scapula;
      const nearScap = r.sphere.center.distanceTo(j.pivot) < r.sphere.radius + 0.2;
      const armW = this.weightsFor(mesh, name, system, sc.arm, r);
      const out = new Float32Array(r.pos.length / 3);
      const wp = new THREE.Vector3();
      let any = 0;
      for (let i = 0; i < out.length; i++) {
        let wv = typeof armW === 'number' ? armW : armW[i];
        if (nearScap && wv < 1) {
          wp.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(mesh.matrixWorld);
          let d2 = Infinity;
          for (const q of sc.samples) d2 = Math.min(d2, wp.distanceToSquared(q));
          wv = Math.max(wv, 1 - smooth(0.012, 0.035, Math.sqrt(d2)));
        }
        out[i] = wv;
        any = Math.max(any, wv);
      }
      w = any > 0.001 ? out : 0;
    } else {
      const out = new Float32Array(r.pos.length / 3);
      const v = new THREE.Vector3();
      const m = mesh.matrixWorld;
      let any = 0;
      // Is this piece part of the moving limb (its middle lies in the limb), or does it come from the trunk or
      // the bone before the joint (latissimus, pectoralis, serratus...)? Then only the end that hugs the moving
      // bone goes with it, and the rest stays, so the muscle stretches between them as in life.
      const mid = new THREE.Vector3();
      const n = out.length;
      const stepC = Math.max(1, Math.floor(n / 400));
      let cnt = 0;
      for (let i = 0; i < n; i += stepC) {
        mid.add(v.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(m));
        cnt++;
      }
      mid.multiplyScalar(1 / Math.max(1, cnt));
      const midAlong = mid.clone().sub(j.pivot).dot(j.dir);
      const inLimb = midAlong > j.zone && toPath(mid, j.path) < j.radius;
      // A piece of the limb moves whole (only the part near the joint bends); a piece from the trunk moves only
      // where it hugs the bone.
      // Elbow, wrist, knee and ankle: everything in the limb beyond the joint goes with it. Shoulder and hip: pieces
      // from the trunk (or hip bone, scapula) move only where they hug the bone.
      const proximal = j.id === 'shoulder' || j.id === 'hip';
      const wp = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        wp.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(m);
        v.copy(wp).sub(j.pivot);
        const along = v.dot(j.dir);
        const radial = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
        let wv: number;
        if (j.twist) wv = smooth(0, j.length * 0.75, along) * (1 - smooth(j.radius, j.radius + 0.035, radial));
        else {
          const axial = smooth(-j.zone, j.zone, along); // nothing lies beyond the hand or foot, so no far limit
          if (!proximal || inLimb) wv = axial;
          else {
            // Shoulder and hip, a piece reaching in from the trunk: a point goes with the limb if it lies well inside
            // the limb, or hugs the moving bone; the rest stays, so the piece stretches between.
            const inside = smooth(j.zone, j.zone * 3, along) * (1 - smooth(j.radius * 0.75, j.radius * 0.75 + 0.04, toPath(wp, j.path)));
            const hug = 1 - smooth(0.028, 0.048, radial);
            wv = axial * Math.max(inside, hug);
          }
        }
        out[i] = wv;
        any = Math.max(any, wv);
      }
      w = any > 0.001 ? out : 0;
    }
    r.weights.set(j.id, w);
    return w;
  }

  /** Put the body in a pose (degrees per movement, plus a shortening muscle); an empty pose puts everything back. */
  apply(pose: Pose, motion?: Motion) {
    this.applyJoints(pose);
    this.applyContraction(pose, motion);
    this.applyBreathing(pose, motion);
  }

  // ---- Breathing (thorax) ----
  // Each mode is a displacement field (per vertex, for a full movement), worked out once from the model and then
  // scaled by the amount: ribs turn about their heads, the sternum follows the costal cartilages, and soft tissue
  // near a moving bone (intercostals, pleura, lungs, pectorals) follows it; the diaphragm's dome descends and the
  // lungs lengthen with it.
  private fields = new Map<string, Map<THREE.Mesh, Float32Array>>();
  private breathing = false;

  private applyBreathing(pose: Pose, motion?: Motion) {
    const mode = motion?.breathe;
    const amt = mode ? Math.max(-1, Math.min(1, pose.breathe ?? 0)) : 0;
    if (Math.abs(amt) < 0.001 && !this.breathing) return;
    const field = mode && Math.abs(amt) >= 0.001 ? this.fieldFor(mode) : undefined;
    this.breathing = !!field;
    for (const { mesh } of this.meshes()) {
      const d = field?.get(mesh);
      if (!d) {
        if (mesh.userData.breathing) {
          const r = this.restOf(mesh);
          const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          (pos.array as Float32Array).set(r.pos);
          pos.needsUpdate = true;
          mesh.geometry.boundingSphere = null;
          mesh.userData.breathing = false;
        }
        continue;
      }
      const r = this.restOf(mesh);
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const P = pos.array as Float32Array;
      for (let i = 0; i < d.length; i++) P[i] = r.pos[i] + d[i] * amt;
      pos.needsUpdate = true;
      mesh.geometry.boundingSphere = null;
      mesh.userData.breathing = true;
    }
  }

  private fieldFor(mode: 'diaphragm' | 'ribs'): Map<THREE.Mesh, Float32Array> {
    const hit = this.fields.get(mode);
    if (hit) return hit;
    const all = this.meshes();
    const worldOf = (mesh: THREE.Mesh) => {
      const r = this.restOf(mesh);
      const out: THREE.Vector3[] = [];
      for (let i = 0; i < r.pos.length; i += 3) out.push(new THREE.Vector3(r.pos[i], r.pos[i + 1], r.pos[i + 2]).applyMatrix4(mesh.matrixWorld));
      return out;
    };
    // Movement of sample points of the moving parts (world space), and of rigid parts vertex by vertex.
    const samples: { p: THREE.Vector3; d: THREE.Vector3 }[] = [];
    const rigid = new Map<THREE.Mesh, THREE.Vector3[]>(); // world displacement per vertex
    const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
    if (mode === 'ribs') {
      const sternal: THREE.Vector3[] = [];
      for (let k = 0; k < 12; k++) {
        for (const side of ['right', 'left']) {
          const rib = all.filter((m) => m.system === 'bone' && m.name.toLowerCase() === `${ORD[k]} rib (${side})`);
          const cart = all.filter((m) => m.system === 'bone' && m.name.toLowerCase() === `costal cartilage of ${ORD[k]} rib (${side})`);
          if (!rib.length) continue;
          const pts = rib.flatMap((m) => worldOf(m.mesh));
          // Head of the rib: its point nearest the midline at the back.
          const back = Math.min(...pts.map((p) => p.z));
          const head = pts.filter((p) => p.z < back + 0.015).reduce((a, p) => (Math.abs(p.x) < Math.abs(a.x) ? p : a));
          const lat = side === 'right' ? -1 : 1;
          // Pump handle (about a side-to-side axis), more for the upper ribs; bucket handle (about a front-to-back
          // axis), more for the lower ribs.
          const pump = THREE.MathUtils.degToRad(k < 7 ? 7 : 5);
          const bucket = THREE.MathUtils.degToRad(k < 6 ? 2 : 6);
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0), pump); // front end goes up
          q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -lat), bucket)); // side goes up
          const move = (p: THREE.Vector3) => p.clone().sub(head).applyQuaternion(q).add(head).sub(p);
          for (const m of [...rib, ...cart]) {
            const w = worldOf(m.mesh);
            const dv = w.map(move);
            rigid.set(m.mesh, dv);
            for (let i = 0; i < w.length; i += 6) samples.push({ p: w[i], d: dv[i] });
            if (cart.includes(m) && k < 7) {
              // The front end of the cartilage (the most medial point) carries the sternum.
              const iEnd = w.reduce((bi, p, i) => (Math.abs(p.x) < Math.abs(w[bi].x) ? i : bi), 0);
              sternal.push(dv[iEnd]);
            }
          }
        }
      }
      const sd = sternal.length ? sternal.reduce((a, d) => a.add(d), new THREE.Vector3()).multiplyScalar(1 / sternal.length) : new THREE.Vector3();
      for (const m of all.filter((x) => x.system === 'bone' && /^(manubrium of sternum|body of sternum|xiphoid process)$/i.test(x.name))) {
        const w = worldOf(m.mesh);
        rigid.set(m.mesh, w.map(() => sd.clone()));
        for (let i = 0; i < w.length; i += 6) samples.push({ p: w[i], d: sd.clone() });
      }
    } else {
      const dia = all.filter((m) => /^diaphragm$/i.test(m.name));
      for (const m of dia) {
        const w = worldOf(m.mesh);
        const y0 = Math.min(...w.map((p) => p.y));
        const y1 = Math.max(...w.map((p) => p.y));
        const dv = w.map((p) => new THREE.Vector3(0, -0.04 * smooth(y0 + 0.2 * (y1 - y0), y1, p.y), 0.002));
        rigid.set(m.mesh, dv);
        for (let i = 0; i < w.length; i += 4) samples.push({ p: w[i], d: dv[i] });
      }
    }
    // A grid of the samples (3 cm cells) to find the moving parts near each point of soft tissue.
    const CELL = 0.03;
    const grid = new Map<string, number[]>();
    const keyOf = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
    samples.forEach((sm, i) => {
      const k = keyOf(sm.p.x, sm.p.y, sm.p.z);
      const list = grid.get(k);
      if (list) list.push(i);
      else grid.set(k, [i]);
    });
    const REACH = mode === 'ribs' ? 0.03 : 0.04;
    const near = (p: THREE.Vector3, out: THREE.Vector3) => {
      out.set(0, 0, 0);
      let wsum = 0;
      let best = Infinity;
      const cx = Math.floor(p.x / CELL);
      const cy = Math.floor(p.y / CELL);
      const cz = Math.floor(p.z / CELL);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!list) continue;
            for (const i of list) {
              const dd = samples[i].p.distanceTo(p);
              if (dd > REACH) continue;
              best = Math.min(best, dd);
              const w = 1 / (dd + 0.004);
              out.addScaledVector(samples[i].d, w);
              wsum += w;
            }
          }
      if (!wsum) return 0;
      out.multiplyScalar(1 / wsum);
      return 1 - smooth(REACH * 0.4, REACH, best); // full movement close to the bone, fading away from it
    };
    const field = new Map<THREE.Mesh, Float32Array>();
    const tmp = new THREE.Vector3();
    for (const { mesh, name, system } of all) {
      const inv3 = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(mesh.matrixWorld).invert());
      const fixed = rigid.get(mesh);
      if (!fixed && system === 'bone') continue; // vertebrae and other bones stay
      const w = worldOf(mesh);
      const d = new Float32Array(w.length * 3);
      let any = false;
      // Lungs lengthen with the diaphragm: their lower parts move most.
      const lung = mode === 'diaphragm' && /lobe of (right|left) lung|bronch|pleura/i.test(name);
      const ly0 = lung ? Math.min(...w.map((p) => p.y)) : 0;
      const ly1 = lung ? Math.max(...w.map((p) => p.y)) : 1;
      for (let i = 0; i < w.length; i++) {
        let dv: THREE.Vector3;
        if (fixed) dv = fixed[i];
        else if (lung) dv = tmp.set(0, -0.04 * (1 - smooth(ly0, ly1, w[i].y)), 0);
        else {
          const k = near(w[i], tmp);
          if (k <= 0) continue;
          dv = tmp.multiplyScalar(k);
        }
        if (mode === 'diaphragm' && /^(right|left) (atrium|ventricle)|leaflet|papillary/i.test(name)) dv = tmp.set(0, -0.005, 0);
        const local = dv.clone().applyMatrix3(inv3);
        d[i * 3] = local.x;
        d[i * 3 + 1] = local.y;
        d[i * 3 + 2] = local.z;
        if (local.lengthSq() > 1e-12) any = true;
      }
      if (any) field.set(mesh, d);
    }
    this.fields.set(mode, field);
    return field;
  }

  private contracted = false;

  /** Muscles of facial expression: the matching muscles shorten towards their origin (or ring centre). */
  private applyContraction(pose: Pose, motion?: Motion) {
    const c = motion?.contract;
    const amt = c ? Math.max(0, Math.min(1, pose.contract ?? 0)) : 0;
    if (amt < 0.001 && !this.contracted) return;
    this.contracted = false;
    const v = new THREE.Vector3();
    const d = new THREE.Vector3();
    for (const { mesh, name, system } of this.meshes()) {
      const hit = !!c && amt >= 0.001 && system === 'muscle' && c.match.test(name);
      if (!hit) {
        if (mesh.userData.contracted) {
          const r = this.restOf(mesh);
          const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          (pos.array as Float32Array).set(r.pos);
          pos.needsUpdate = true;
          mesh.geometry.boundingSphere = null;
          mesh.userData.contracted = false;
        }
        continue;
      }
      const r = this.restOf(mesh);
      const m = mesh.matrixWorld;
      const inv = new THREE.Matrix4().copy(m).invert();
      const n = r.pos.length / 3;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(m));
      const cen = centroid(pts);
      const P = (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
      if (c.toward) {
        // Shorten along `toward` (mirrored on the left side) towards the origin end; thicken a little.
        const t = new THREE.Vector3(...c.toward);
        if (cen.x > 0.002) t.x = -t.x;
        t.normalize();
        const top = Math.max(...pts.map((p) => p.dot(t)));
        const s = 0.28 * amt;
        for (let i = 0; i < n; i++) {
          const along = pts[i].dot(t) - top; // 0 at the origin, negative towards the insertion
          d.copy(pts[i]).sub(cen);
          const perp = d.sub(t.clone().multiplyScalar(d.dot(t)));
          v.copy(pts[i]).addScaledVector(t, -along * s).addScaledVector(perp, 0.12 * s).applyMatrix4(inv);
          P[i * 3] = v.x;
          P[i * 3 + 1] = v.y;
          P[i * 3 + 2] = v.z;
        }
      } else {
        // A ring (orbicularis): draws in towards its centre, in the plane of the face.
        const s = 0.3 * amt;
        if (c.midline) cen.x = 0; // the two halves of the lips draw in towards the middle of the mouth
        for (let i = 0; i < n; i++) {
          d.copy(pts[i]).sub(cen);
          if (c.horizontal) d.y = 0; // a belt round the trunk (transversus abdominis) draws in, not up or down
          else d.z = 0;
          v.copy(pts[i]).addScaledVector(d, -s).applyMatrix4(inv);
          P[i * 3] = v.x;
          P[i * 3 + 1] = v.y;
          P[i * 3 + 2] = v.z;
        }
      }
      (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      mesh.geometry.boundingSphere = null;
      mesh.userData.contracted = true;
      this.contracted = true;
    }
  }

  private applyJoints(pose: Pose) {
    const active = this.joints
      .map((j) => {
        const turns: { axis: THREE.Vector3; angle: number }[] = [];
        for (const [k, axis] of Object.entries(j.axes)) {
          const deg = (pose[k] ?? 0) * (j.scale?.[k] ?? 1);
          if (Math.abs(deg) > 0.01) turns.push({ axis, angle: THREE.MathUtils.degToRad(deg) });
        }
        const shift = new THREE.Vector3();
        for (const [k, dirv] of Object.entries(j.shifts ?? {})) shift.addScaledVector(dirv, (pose[k] ?? 0) * 0.01);
        return { j, turns, shift };
      })
      .filter((x) => x.turns.length || x.shift.lengthSq() > 1e-10);
    if (!active.length && !this.posed) return;
    // Distal first: finger and toe tips, then wrist, forearm, elbow, shoulder, scapula (ankle, knee, hip).
    active.sort((a, b) => a.j.rank - b.j.rank);
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const qv = new THREE.Quaternion();
    const qs: THREE.Quaternion[] = [];
    for (const { mesh, name, system } of this.meshes()) {
      if (!active.length && !this.rest.has(mesh)) continue;
      const r = this.restOf(mesh);
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const nrm = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const ws = active.map(({ j }) => this.weightsFor(mesh, name, system, j, r));
      const moving = ws.some((w) => (typeof w === 'number' ? w > 0 : true));
      const P = pos.array as Float32Array;
      const N = nrm?.array as Float32Array | undefined;
      if (!moving) {
        if (mesh.userData.posed) {
          P.set(r.pos);
          if (N && r.nrm) N.set(r.nrm);
          pos.needsUpdate = true;
          if (nrm) nrm.needsUpdate = true;
          mesh.userData.posed = false;
        }
        continue;
      }
      const m = mesh.matrixWorld;
      const inv = new THREE.Matrix4().copy(m).invert();
      const nm = new THREE.Matrix3().getNormalMatrix(m);
      const ninv = new THREE.Matrix3().getNormalMatrix(inv);
      // Rigid joints (one weight for the whole mesh): one rotation each.
      qs.length = 0;
      active.forEach(({ turns }, k) => {
        const w = ws[k];
        const qq = new THREE.Quaternion();
        // Order: rotation about the bone's own axis first, then flexion, then abduction (all from rest).
        if (typeof w === 'number' && w > 0) for (const t of turns) qq.multiply(q.setFromAxisAngle(t.axis, t.angle * w));
        qs.push(qq);
      });
      const count = r.pos.length / 3;
      for (let i = 0; i < count; i++) {
        v.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]).applyMatrix4(m);
        if (N && r.nrm) nv.set(r.nrm[i * 3], r.nrm[i * 3 + 1], r.nrm[i * 3 + 2]).applyMatrix3(nm);
        for (let k = 0; k < active.length; k++) {
          const w = ws[k];
          const wi = typeof w === 'number' ? w : w[i];
          if (wi <= 0.0005) continue;
          let qq = qs[k];
          if (typeof w !== 'number') {
            qq = qv.identity();
            for (const t of active[k].turns) qq.multiply(q.setFromAxisAngle(t.axis, t.angle * wi));
          }
          v.sub(active[k].j.pivot).applyQuaternion(qq).add(active[k].j.pivot);
          if (active[k].shift.lengthSq()) v.addScaledVector(active[k].shift, wi);
          if (N) nv.applyQuaternion(qq);
        }
        v.applyMatrix4(inv);
        P[i * 3] = v.x;
        P[i * 3 + 1] = v.y;
        P[i * 3 + 2] = v.z;
        if (N) {
          nv.applyMatrix3(ninv).normalize();
          N[i * 3] = nv.x;
          N[i * 3 + 1] = nv.y;
          N[i * 3 + 2] = nv.z;
        }
      }
      pos.needsUpdate = true;
      if (nrm) nrm.needsUpdate = true;
      mesh.geometry.boundingSphere = null;
      mesh.userData.posed = true;
    }
    this.posed = active.length > 0;
  }
}

/** The pose at time t (s) of a muscle's movements, played one after another and repeated. */
export function poseAt(motions: Motion[], t: number): { pose: Pose; index: number } {
  if (!motions.length) return { pose: {}, index: -1 };
  const total = motions.length * MOTION_SECONDS;
  const tt = ((t % total) + total) % total;
  const index = Math.floor(tt / MOTION_SECONDS);
  const m = motions[index];
  const raw = (tt - index * MOTION_SECONDS) / MOTION_SECONDS; // 0..1: there and back
  // A movement that starts from another position (the mouth open, to show closing) first moves there
  // smoothly, makes the movement and returns, then goes back to rest: lead 20% each end.
  const LEAD = 0.2;
  const phase = m.from ? Math.min(1, Math.max(0, (raw - LEAD) / (1 - 2 * LEAD))) : raw;
  const k = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2); // 0 -> 1 -> 0, eased
  const pose: Pose = { ...(m.hold ?? {}) };
  const keys = new Set([...Object.keys(m.to), ...Object.keys(m.from ?? {})]) as Set<DofKey>;
  for (const key of keys) {
    const a = m.from?.[key] ?? m.hold?.[key] ?? 0;
    const b = m.to[key] ?? a;
    pose[key] = a + (b - a) * k;
  }
  // Lead in and out of a held pose over the first and last moments of the movement.
  if (m.hold) {
    const ease = Math.min(1, Math.min(phase, 1 - phase) * 10);
    for (const key of Object.keys(m.hold) as DofKey[]) if (!keys.has(key)) pose[key] = (m.hold[key] ?? 0) * ease;
  }
  if (m.from) {
    const edge = Math.min(1, Math.min(raw, 1 - raw) / LEAD);
    const ease = 0.5 - 0.5 * Math.cos(edge * Math.PI); // smooth from rest to the starting position
    for (const key of Object.keys(m.from) as DofKey[]) pose[key] = (pose[key] ?? 0) * ease;
  }
  return { pose, index };
}
