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

export type DofKey =
  | 'shoulder.abd' | 'shoulder.flex' | 'shoulder.rot'
  | 'elbow.flex' | 'forearm.pron' | 'wrist.flex' | 'wrist.dev'
  | 'hip.flex' | 'hip.abd' | 'hip.rot' | 'knee.flex' | 'ankle.dorsi' | 'ankle.inv';
export type Pose = Partial<Record<DofKey, number>>; // degrees

export interface Motion {
  /** What the students read, e.g. "elbow flexion". */
  label: string;
  /** The movement goes from `from` (default: resting pose) to `to` and back. */
  to: Pose;
  from?: Pose;
  /** Held during the movement (e.g. the elbow bent to 90° to show rotation of the arm). */
  hold?: Pose;
}

const D = (label: string, to: Pose, extra: Partial<Motion> = {}): Motion => ({ label, to, ...extra });
const ELBOW90: Pose = { 'elbow.flex': 90 };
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
  trapezius: { motions: [], note: 'moves the scapula (elevation, retraction, upward rotation); scapular movement is not shown yet' },
  'levator-scapulae': { motions: [], note: 'elevates the scapula; scapular movement is not shown yet' },
  rhomboids: { motions: [], note: 'retract and elevate the scapula; scapular movement is not shown yet' },
  'serratus-anterior': { motions: [], note: 'protracts and upwardly rotates the scapula; scapular movement is not shown yet' },
  'pectoralis-minor': { motions: [], note: 'protracts and depresses the scapula; scapular movement is not shown yet' },
  subclavius: { motions: [], note: 'steadies the clavicle; not shown as a movement' },
  // Elbow and forearm
  biceps: { motions: [D('elbow flexion', { 'elbow.flex': 130 }), D('supination of the forearm (elbow bent)', { 'forearm.pron': 0 }, { from: { 'forearm.pron': 90 }, hold: ELBOW90 })] },
  brachialis: { motions: [D('elbow flexion', { 'elbow.flex': 130 })] },
  brachioradialis: { motions: [D('elbow flexion (forearm mid-prone)', { 'elbow.flex': 120 }, { hold: { 'forearm.pron': 60 } })] },
  triceps: { motions: [D('elbow extension', { 'elbow.flex': 0 }, { from: { 'elbow.flex': 120 } })] },
  anconeus: { motions: [D('elbow extension', { 'elbow.flex': 0 }, { from: { 'elbow.flex': 100 } })] },
  'pronator-teres': { motions: [D('pronation of the forearm', { 'forearm.pron': 80 }, { hold: ELBOW90 })] },
  'pronator-quadratus': { motions: [D('pronation of the forearm', { 'forearm.pron': 80 }, { hold: ELBOW90 })] },
  supinator: { motions: [D('supination of the forearm', { 'forearm.pron': 0 }, { from: { 'forearm.pron': 80 }, hold: ELBOW90 })] },
  // Wrist (finger and thumb movement is not shown yet)
  fcr: { motions: [D('wrist flexion', { 'wrist.flex': 60 }), D('radial deviation (abduction) of the wrist', { 'wrist.dev': 20 })] },
  'palmaris-longus': { motions: [D('wrist flexion', { 'wrist.flex': 50 })] },
  fcu: { motions: [D('wrist flexion', { 'wrist.flex': 60 }), D('ulnar deviation (adduction) of the wrist', { 'wrist.dev': -30 })] },
  fds: { motions: [D('wrist flexion', { 'wrist.flex': 50 })], note: 'mainly flexes the fingers (PIP joints); finger movement is not shown yet' },
  fdp: { motions: [D('wrist flexion', { 'wrist.flex': 50 })], note: 'mainly flexes the fingers (DIP joints); finger movement is not shown yet' },
  fpl: { motions: [D('wrist flexion', { 'wrist.flex': 40 })], note: 'mainly flexes the thumb; thumb movement is not shown yet' },
  ecrl: { motions: [D('wrist extension', { 'wrist.flex': -60 }), D('radial deviation of the wrist', { 'wrist.dev': 20 })] },
  ecrb: { motions: [D('wrist extension', { 'wrist.flex': -60 }), D('radial deviation of the wrist', { 'wrist.dev': 15 })] },
  ecu: { motions: [D('wrist extension', { 'wrist.flex': -50 }), D('ulnar deviation of the wrist', { 'wrist.dev': -30 })] },
  'ext-digitorum': { motions: [D('wrist extension', { 'wrist.flex': -50 })], note: 'mainly extends the fingers; finger movement is not shown yet' },
  edm: { motions: [D('wrist extension', { 'wrist.flex': -40 })], note: 'mainly extends the little finger; finger movement is not shown yet' },
  'extensor-indicis': { motions: [D('wrist extension', { 'wrist.flex': -40 })], note: 'mainly extends the index finger; finger movement is not shown yet' },
  'thumb-extensors': { motions: [D('radial deviation of the wrist', { 'wrist.dev': 20 })], note: 'mainly abduct and extend the thumb; thumb movement is not shown yet' },
  thenar: { motions: [], note: 'move the thumb (abduction, opposition, flexion); thumb movement is not shown yet' },
  'adductor-pollicis': { motions: [], note: 'adducts the thumb; thumb movement is not shown yet' },
  hypothenar: { motions: [], note: 'move the little finger; finger movement is not shown yet' },
  'lumbricals-hand': { motions: [], note: 'flex the MCP joints and extend the IP joints; finger movement is not shown yet' },
  'interossei-hand': { motions: [], note: 'abduct (dorsal) and adduct (palmar) the fingers; finger movement is not shown yet' },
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
  // Knee, ankle and foot (toe movement is not shown yet)
  'anterior-leg': { motions: [D('dorsiflexion of the ankle', { 'ankle.dorsi': 25 }), D('inversion of the foot (tibialis anterior)', { 'ankle.inv': 25 })], note: 'the long extensors also extend the toes; toe movement is not shown yet' },
  'lateral-leg': { motions: [D('eversion of the foot', { 'ankle.inv': -20 }), D('plantarflexion of the ankle', { 'ankle.dorsi': -30 })] },
  'triceps-surae': { motions: [D('plantarflexion of the ankle', { 'ankle.dorsi': -40 }), D('knee flexion (gastrocnemius)', { 'knee.flex': 60 })] },
  popliteus: { motions: [D('unlocks the extended knee (starts knee flexion)', { 'knee.flex': 25 })] },
  'deep-posterior-leg': { motions: [D('plantarflexion of the ankle', { 'ankle.dorsi': -35 }), D('inversion of the foot', { 'ankle.inv': 25 })], note: 'the long flexors also flex the toes; toe movement is not shown yet' },
  'dorsum-foot': { motions: [], note: 'extend the toes; toe movement is not shown yet' },
  'medial-plantar': { motions: [], note: 'move the big toe and flex the toes; toe movement is not shown yet' },
  'lateral-plantar': { motions: [], note: 'move the toes and support the arches; toe movement is not shown yet' },
  'lumbricals-foot': { motions: [], note: 'flex the MTP joints and extend the IP joints; toe movement is not shown yet' },
};

/** Seconds for one movement (there and back); several movements play one after another, then repeat. */
export const MOTION_SECONDS = 3.2;

// ---- Joints ----

type JointId = 'shoulder' | 'elbow' | 'forearm' | 'wrist' | 'hip' | 'knee' | 'ankle';

interface Joint {
  id: JointId;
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
  /** Axis for each degree of freedom of this joint, signed so a positive angle is the named movement. */
  axes: Partial<Record<DofKey, THREE.Vector3>>;
  /** Rigid bones: weight 1 (move with the joint) or 0 (stay); others are bent by position. */
  rigid: (name: string) => number | undefined;
  /** Forearm rotation: soft tissue turns gradually from elbow (0) to wrist (1). */
  twist?: boolean;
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
      id: 'shoulder', pivot: shoulder, path: [shoulder, elbow, wrist, handTip], dir: armDir, length: shoulder.distanceTo(handTip) + 0.1, radius: 0.08, zone: 0.035,
      axes: {
        'shoulder.abd': signed(Z, armDir, lateral),
        'shoulder.flex': signed(X, armDir, Z),
        // Lateral rotation (elbow bent, forearm pointing forwards): the forearm swings outwards.
        'shoulder.rot': signed(armDir, Z, lateral),
      },
      rigid: (n) => (/^(humerus|radius|ulna)$/i.test(n) || HAND.test(n) ? 1 : notFixed(n)),
    });
    joints.push({
      id: 'elbow', pivot: elbow, path: [elbow, wrist, handTip], dir: foreDir, length: elbow.distanceTo(handTip) + 0.08, radius: 0.055, zone: 0.025,
      axes: { 'elbow.flex': signed(X, foreDir, Z) },
      rigid: (n) => (/^(radius|ulna)$/i.test(n) || HAND.test(n) ? 1 : /^(humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'forearm', pivot: radTop, path: [radTop, wrist, handTip], dir: proneAxis, length: radTop.distanceTo(handTip) + 0.08, radius: 0.05, zone: 0.02, twist: true,
      // Pronation: the lower end of the radius crosses in front of the ulna (moves forwards first).
      axes: { 'forearm.pron': signed(proneAxis, wrist.clone().sub(radTop), Z) },
      rigid: (n) => (/^radius$/i.test(n) || HAND.test(n) ? 1 : /^(ulna|humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'wrist', pivot: wrist, path: [wrist, handTip], dir: foreDir, length: 0.22, radius: 0.06, zone: 0.012,
      axes: { 'wrist.flex': signed(X, foreDir, Z), 'wrist.dev': signed(Z, foreDir, lateral) },
      rigid: (n) => (HAND.test(n) ? 1 : /^(radius|ulna|humerus|scapula|clavicle)$/i.test(n) ? 0 : undefined),
    });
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
      id: 'hip', pivot: hip, path: [hip, knee, ankle, toe], dir: thighDir, length: hip.distanceTo(ankle) + 0.25, radius: 0.13, zone: 0.05,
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
      id: 'knee', pivot: knee, path: [knee, ankle, toe], dir: legDir, length: knee.distanceTo(toe) + 0.05, radius: 0.075, zone: 0.03,
      // Knee flexion: the leg moves backwards.
      axes: { 'knee.flex': signed(X, legDir, Z.clone().negate()) },
      rigid: (n) => (/^(tibia|fibula)$/i.test(n) || FOOT.test(n) ? 1 : /^patella$/i.test(n) ? 0.35 : /^(femur|hip bone)$/i.test(n) ? 0 : undefined),
    });
    joints.push({
      id: 'ankle', pivot: ankle, path: [ankle, toe], dir: footDir, length: 0.28, radius: 0.08, zone: 0.02,
      axes: {
        'ankle.dorsi': signed(X, footDir, Y), // dorsiflexion: toes up
        'ankle.inv': signed(Z, new THREE.Vector3(0, -1, 0), lateral.clone().negate()), // inversion: the sole turns towards the midline
      },
      rigid: (n) => (FOOT.test(n) ? 1 : /^(tibia|fibula|femur|patella|hip bone)$/i.test(n) ? 0 : undefined),
    });
  }
  return joints;
}

// ---- Deforming the meshes ----

interface Rest {
  pos: Float32Array; // resting positions (local)
  nrm?: Float32Array;
  weights: Map<JointId, Float32Array | number>;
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

  constructor(private joints: Joint[], private meshes: () => { mesh: THREE.Mesh; name: string; system: string }[]) {}

  get available() {
    return this.joints.length > 0;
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
    if (rigid !== undefined) w = rigid;
    else if (system === 'bone') w = 0;
    else {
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

  /** Put the limb in a pose (degrees per movement); an empty pose puts everything back at rest. */
  apply(pose: Pose) {
    const active = this.joints
      .map((j) => {
        const turns: { axis: THREE.Vector3; angle: number }[] = [];
        for (const [k, axis] of Object.entries(j.axes) as [DofKey, THREE.Vector3][]) {
          const deg = pose[k] ?? 0;
          if (Math.abs(deg) > 0.01) turns.push({ axis, angle: THREE.MathUtils.degToRad(deg) });
        }
        return { j, turns };
      })
      .filter((x) => x.turns.length);
    if (!active.length && !this.posed) return;
    // Distal first: wrist, forearm, elbow, shoulder (and ankle, knee, hip).
    const order: JointId[] = ['wrist', 'forearm', 'elbow', 'shoulder', 'ankle', 'knee', 'hip'];
    active.sort((a, b) => order.indexOf(a.j.id) - order.indexOf(b.j.id));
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
  const phase = (tt - index * MOTION_SECONDS) / MOTION_SECONDS; // 0..1: there and back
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
    const ease = Math.min(1, Math.min(phase, 1 - phase) * 10);
    for (const key of Object.keys(m.from) as DofKey[]) pose[key] = (pose[key] ?? 0) * ease;
  }
  return { pose, index };
}
