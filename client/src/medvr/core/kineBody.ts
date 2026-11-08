// The kinesiology body: one whole skeleton, built from the bones of the atlas regions (head and neck, thorax,
// spine, pelvis, upper limb, lower limb), which share one coordinate system (midline x = 0, y up, face +z,
// the right side at negative x). Bones are rigid pieces hung on a chain of joints, so the body can be posed.
// Three teaching views are built on it:
//   posture  the plumb line and the common posture deviations (Week 6)
//   balance  centre of gravity, line of gravity, base of support, weight, ground reaction and torque (Week 2)
//   gait     the walking cycle and the compensations of weakness and paralysis (Weeks 9 and 10)
// Everything is Illustrative: joint centres are estimated from the bone shapes, angles are typical textbook
// values, and the centre of gravity uses standard segment mass fractions (Winter), not a measured person.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { buildOverlay, type OverlayLabel } from './overlays';

const D2R = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- loading ----------

export interface BodyBases {
  base: string; // atlas folder of every region except the head and neck
  headBase: string; // atlas folder of the head and neck
}

const REGIONS = ['head-neck', 'thorax', 'spine', 'pelvis', 'upper-limb', 'lower-limb'] as const;

export interface Parts {
  /** every right-side or midline mesh by region and name */
  byName: Map<string, THREE.Mesh>;
}

/** Vertices as plain floats in world space (the files store quantised positions, which cannot take a matrix). */
export function bakeWorld(src: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const pa = src.getAttribute('position');
  const na = src.getAttribute('normal');
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(pa.count * 3);
  const nor = na ? new Float32Array(na.count * 3) : undefined;
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa, i).applyMatrix4(m);
    pos.set([v.x, v.y, v.z], i * 3);
    if (nor && na) {
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor.set([v.x, v.y, v.z], i * 3);
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const idx = src.getIndex();
  if (idx) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx.array as ArrayLike<number>), 1));
  if (!nor) g.computeVertexNormals();
  return g;
}

export async function loadParts(b: BodyBases): Promise<Parts> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const scenes = await Promise.all(
    REGIONS.map((r) => loader.loadAsync(`${r === 'head-neck' ? b.headBase : b.base}/${r}/bone.glb`).then((g) => [r, g.scene] as const)),
  );
  const byName = new Map<string, THREE.Mesh>();
  for (const [r, sc] of scenes) {
    sc.updateMatrixWorld(true);
    sc.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry = bakeWorld(o.geometry, o.matrixWorld); // bake the node transform: vertices are world positions
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      const nm = (o.parent?.name || o.name).replace(/_/g, ' ');
      o.name = nm;
      byName.set(`${r}:${nm}`, o);
    });
  }
  return { byName };
}

// ---------- geometry helpers ----------

const bone = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.75, metalness: 0 });

function pts(m: THREE.Mesh): THREE.Vector3[] {
  const c = m.userData.pts as THREE.Vector3[] | undefined;
  if (c) return c;
  const a = m.geometry.getAttribute('position');
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < a.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(a, i));
  m.userData.pts = out;
  return out;
}
function box(ms: THREE.Mesh | THREE.Mesh[]) {
  const b = new THREE.Box3();
  for (const m of Array.isArray(ms) ? ms : [ms]) for (const p of pts(m)) b.expandByPoint(p);
  return b;
}
const centroid = (ps: THREE.Vector3[]) => ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));

/** A mirror image of a mesh across the midline (x -> -x), with its triangles turned back outwards. */
function mirrored(m: THREE.Mesh): THREE.Mesh {
  const g = m.geometry.clone();
  g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  const idx = g.getIndex();
  if (idx) {
    const a = idx.array as unknown as number[];
    for (let i = 0; i + 2 < a.length; i += 3) {
      const t = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = t;
    }
    idx.needsUpdate = true;
  } else {
    const p = g.getAttribute('position');
    for (let i = 0; i + 2 < p.count; i += 3) {
      const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1);
      p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, x, y, z);
    }
  }
  const o = new THREE.Mesh(g, m.material);
  o.name = m.name;
  return o;
}

/** A group whose origin is its joint centre; children are placed so the bones keep their rest position. */
function joint(parent: THREE.Object3D, name: string, at: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const p = (parent.userData.at as THREE.Vector3 | undefined) ?? V();
  g.position.copy(at).sub(p);
  g.userData.at = at.clone();
  parent.add(g);
  return g;
}
/** Hang a mesh on a joint (it keeps its world rest position because the groups have no rotation yet). */
function hang(g: THREE.Group, m: THREE.Mesh | undefined) {
  if (!m) return;
  const at = g.userData.at as THREE.Vector3;
  // the mesh vertices are world positions; the group origin sits at `at` in world space, minus every ancestor offset
  const off = at.clone();
  // world position of the group origin at rest = at, so a mesh at local -at reproduces the world vertices
  m.position.copy(off).negate();
  g.add(m);
}

// ---------- the rig ----------

export interface Leg {
  side: -1 | 1; // -1 right (x < 0), +1 left
  thigh: THREE.Group;
  shank: THREE.Group;
  foot: THREE.Group;
  toes: THREE.Group;
  heel: THREE.Object3D;
  ball: THREE.Object3D;
  tip: THREE.Object3D;
  hipC: THREE.Vector3;
}
export interface Arm {
  side: -1 | 1;
  arm: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
}

const LEVELS = ['L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'] as const;
export type Level = (typeof LEVELS)[number];
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];

export interface Rig {
  root: THREE.Group;
  pelvis: THREE.Group;
  level: Record<Level, THREE.Group>;
  skull: THREE.Group;
  legs: [Leg, Leg]; // right, left
  arms: [Arm, Arm];
  floorY: number;
  hipMid: THREE.Vector3;
  ankleMid: THREE.Vector3;
  height: number;
  /** footprints (x, z) of the right and left foot on the floor */
  prints: [THREE.Vector2[], THREE.Vector2[]];
  vertex: THREE.Object3D; // top of the head
  marks: {
    ear: THREE.Vector3;
    shoulder: THREE.Vector3;
    trochanter: THREE.Vector3;
    knee: THREE.Vector3;
    malleolus: THREE.Vector3;
    occiput: THREE.Vector3;
    c7: THREE.Vector3;
    t12: THREE.Vector3;
    sacrum: THREE.Vector3;
  };
}

export function hull(points: THREE.Vector2[]): THREE.Vector2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: THREE.Vector2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: THREE.Vector2[] = [];
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

export function insideHull(h: THREE.Vector2[], p: THREE.Vector2) {
  if (h.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-12) continue;
    const s = c > 0 ? 1 : -1;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

export function buildRig(parts: Parts): Rig {
  const get = (r: string, n: string) => parts.byName.get(`${r}:${n.replace(/\./g, '')}`);
  const must = (r: string, n: string) => {
    const m = get(r, n);
    if (!m) throw new Error(`kinesiology body: missing ${r}:${n}`);
    return m;
  };
  for (const m of parts.byName.values()) m.material = bone;

  const root = new THREE.Group();
  root.name = 'kine-body';

  // ----- legs: measure the right leg, then build both (the left from a mirror image) -----
  const RL = ['Femur', 'Tibia', 'Fibula', 'Patella', 'Calcaneus', 'Talus', 'Cuboid bone', 'Navicular bone', 'Medial cuneiform bone', 'Intermediate cuneiform bone', 'Lateral cuneiform bone', 'Sesamoid bones of foot'];
  const MT = ['First', 'Second', 'Third', 'Fourth', 'Fifth'].map((n) => `${n} metatarsal bone`);
  const PH = ['first', 'second', 'third', 'fourth', 'fifth'].flatMap((f) => ['Proximal', 'Middle', 'Distal'].map((k) => `${k} phalanx of ${f} finger of foot`));

  const fem = must('lower-limb', 'Femur');
  const tal = must('lower-limb', 'Talus');
  const femB = box(fem);
  const hipTop = pts(fem).filter((p) => p.y > femB.max.y - 0.045);
  const hipTopX = hipTop.map((p) => Math.abs(p.x));
  const midAbs = (Math.min(...hipTopX) + Math.max(...hipTopX)) / 2;
  const hipR = centroid(hipTop.filter((p) => Math.abs(p.x) < midAbs));
  const kneeR = centroid(pts(fem).filter((p) => p.y < femB.min.y + 0.03));
  kneeR.y = femB.min.y + 0.02;
  const talB = box(tal);
  const ankleR = centroid(pts(tal).filter((p) => p.y > talB.max.y - 0.02));
  ankleR.y = (talB.min.y + talB.max.y) / 2 + 0.005;
  const mts = MT.map((n) => must('lower-limb', n));
  const mtp = centroid(mts.flatMap((m) => pts(m).filter((p) => p.z > box(m).max.z - 0.012)));
  const footAll = [...RL, ...MT, ...PH].map((n) => get('lower-limb', n)).filter((m): m is THREE.Mesh => !!m);
  const floorY = box(footAll).min.y;
  const calc = must('lower-limb', 'Calcaneus');
  const heelP = pts(calc).reduce((b, p) => (p.y < b.y + 0.004 && p.z < b.z ? p : b), pts(calc)[0]);
  const heelPt = V(hipR.x * 0 + centroid(pts(calc)).x, floorY, box(calc).min.z + 0.012);
  void heelP;
  const hal = must('lower-limb', 'Distal phalanx of first finger of foot');
  const tipPt = V(centroid(pts(hal)).x, floorY, box(hal).max.z);
  const ballPt = V(mtp.x, floorY, mtp.z);

  // ----- the pelvis and the spinal chain -----
  const sacrum = must('spine', 'Sacrum.001');
  const hipL = V(-hipR.x, hipR.y, hipR.z);
  const hipMid = V(0, (hipR.y + hipL.y) / 2, (hipR.z + hipL.z) / 2);
  const pelvis = joint(root, 'pelvis', hipMid);

  const vert = (l: Level): THREE.Mesh => {
    if (l === 'C1') return must('spine', 'Atlas (C1).001');
    if (l === 'C2') return must('spine', 'Axis (C2).001');
    return must('spine', `Vertebra ${l}.001`);
  };
  const level = {} as Record<Level, THREE.Group>;
  let parent: THREE.Group = pelvis;
  const sB = box(sacrum);
  let belowY = sB.max.y - 0.015;
  for (const l of LEVELS) {
    const vb = box(vert(l));
    const at = V(0, (belowY + (vb.min.y + vb.max.y) / 2) / 2 + 0.002, vb.max.z - 0.02);
    if (l === 'L5') at.y = vb.min.y + 0.004;
    const g = joint(parent, `lv-${l}`, at);
    level[l] = g;
    parent = g;
    belowY = (vb.min.y + vb.max.y) / 2;
  }
  const c1B = box(vert('C1'));
  const skull = joint(level.C1, 'skull', V(0, c1B.max.y - 0.004, (c1B.max.z + c1B.min.z) / 2 + 0.01));
  const vertex = new THREE.Object3D();
  const skullMeshes = [...parts.byName.entries()].filter(([k]) => k.startsWith('head-neck:') && !/Vertebra|Atlas|Axis|Hyoid|Thyroid|Cricoid|rytenoid|orniculate/.test(k)).map(([, m]) => m);
  const skB = box(skullMeshes);

  // ----- hang the bones -----
  hang(pelvis, get('pelvis', 'Hip bone (left)'));
  hang(pelvis, get('pelvis', 'Hip bone (right)'));
  hang(pelvis, sacrum);
  hang(pelvis, get('spine', 'Coccyx.001'));
  for (const l of LEVELS) hang(level[l], vert(l));
  for (const m of skullMeshes) hang(skull, m);
  for (const [k, m] of parts.byName) {
    if (!k.startsWith('head-neck:')) continue;
    if (/Hyoid|Thyroid|Cricoid|rytenoid|orniculate/.test(k)) hang(level.C5, m);
  }
  for (const [k, m] of parts.byName) {
    if (!k.startsWith('thorax:')) continue;
    const n = k.slice(7);
    if (/^Vertebra T/.test(n)) continue;
    const rib = ORD.findIndex((o) => new RegExp(`(^|of )${o} rib`, 'i').test(n));
    if (rib >= 0) hang(level[`T${rib + 1}` as Level], m);
    else if (/Clavicle/.test(n)) hang(level.T2, m);
    else hang(level.T5, m); // sternum
  }
  void skB;
  vertex.position.set(0, skB.max.y, (skB.max.z + skB.min.z) / 2).sub(skull.userData.at as THREE.Vector3);
  skull.add(vertex);

  // ----- legs -----
  const buildLeg = (side: -1 | 1): Leg => {
    const m = (n: string) => {
      const o = get('lower-limb', n);
      return o && side === 1 ? mirrored(o) : o;
    };
    const hip = side === -1 ? hipR : hipL;
    const knee = side === -1 ? kneeR : V(-kneeR.x, kneeR.y, kneeR.z);
    const ankle = side === -1 ? ankleR : V(-ankleR.x, ankleR.y, ankleR.z);
    const mt = side === -1 ? mtp : V(-mtp.x, mtp.y, mtp.z);
    const thigh = joint(pelvis, `thigh${side}`, hip);
    const shank = joint(thigh, `shank${side}`, knee);
    const foot = joint(shank, `foot${side}`, ankle);
    const toes = joint(foot, `toes${side}`, mt);
    hang(thigh, m('Femur'));
    hang(shank, m('Tibia'));
    hang(shank, m('Fibula'));
    hang(shank, m('Patella')); // moves with the shank here (the patella tracks the tibia through a tendon)
    for (const n of [...RL.filter((x) => !['Femur', 'Tibia', 'Fibula', 'Patella'].includes(x)), ...MT]) hang(foot, m(n));
    for (const n of PH) hang(toes, m(n));
    const mark = (p: THREE.Vector3, g: THREE.Group) => {
      const o = new THREE.Object3D();
      const q = side === -1 ? p : V(-p.x, p.y, p.z);
      o.position.copy(q).sub(g.userData.at as THREE.Vector3);
      g.add(o);
      return o;
    };
    return { side, thigh, shank, foot, toes, heel: mark(heelPt, foot), ball: mark(ballPt, foot), tip: mark(tipPt, toes), hipC: hip.clone() };
  };
  const legs: [Leg, Leg] = [buildLeg(-1), buildLeg(1)];

  // footprints: the underside of each foot (bones within 2.5 cm of the floor), as seen from above
  const prints = [-1, 1].map((side) => {
    const ps: THREE.Vector2[] = [];
    for (const n of [...RL, ...MT, ...PH]) {
      const o = get('lower-limb', n);
      if (!o) continue;
      for (const p of pts(o)) if (p.y < floorY + 0.03) ps.push(new THREE.Vector2(side === -1 ? p.x : -p.x, p.z));
    }
    return hull(ps);
  }) as [THREE.Vector2[], THREE.Vector2[]];

  // ----- arms -----
  const shoulderR = (() => {
    const hum = must('upper-limb', 'Humerus');
    const b = box(hum);
    const top = pts(hum).filter((p) => p.y > b.max.y - 0.03);
    const ax = top.map((p) => Math.abs(p.x));
    const mid = (Math.min(...ax) + Math.max(...ax)) / 2;
    return centroid(top.filter((p) => Math.abs(p.x) < mid));
  })();
  const elbowR = (() => {
    const hum = must('upper-limb', 'Humerus');
    const b = box(hum);
    return centroid(pts(hum).filter((p) => p.y < b.min.y + 0.025));
  })();
  const wristR = (() => {
    const rad = must('upper-limb', 'Radius');
    const b = box(rad);
    return centroid(pts(rad).filter((p) => p.y < b.min.y + 0.015));
  })();
  const HAND = ['Capitate bone', 'Hamate bone', 'Lunate bone', 'Pisiform bone', 'Scaphoid bone', 'Trapezium bone', 'Trapezoid bone', 'Triquetrum bone', 'First metacarpal bone', 'Second metacarpal bone', 'Third metacarpal bone', 'Fourth metacarpal bone', 'Fifth metacarpal bone', ...['first', 'second', 'third', 'fourth', 'fifth'].flatMap((f) => ['Proximal', 'Middle', 'Distal'].map((k) => `${k} phalanx of ${f} finger of hand`))];
  const buildArm = (side: -1 | 1): Arm => {
    const m = (n: string) => {
      const o = get('upper-limb', n);
      return o && side === 1 ? mirrored(o) : o;
    };
    const f = (p: THREE.Vector3) => (side === -1 ? p : V(-p.x, p.y, p.z));
    const arm = joint(level.T2, `arm${side}`, f(shoulderR));
    const fore = joint(arm, `fore${side}`, f(elbowR));
    const hand = joint(fore, `hand${side}`, f(wristR));
    hang(level.T2, m('Scapula'));
    hang(arm, m('Humerus'));
    hang(fore, m('Radius'));
    hang(fore, m('Ulna'));
    for (const n of HAND) hang(hand, m(n));
    return { side, arm, fore, hand };
  };
  const arms: [Arm, Arm] = [buildArm(-1), buildArm(1)];

  // ----- landmarks for posture lines (measured on the bones) -----
  const temporal = must('head-neck', 'Temporal bone (right)');
  const tb = box(temporal);
  const ear = V(tb.min.x, (tb.min.y + tb.max.y) / 2, tb.min.z + (tb.max.z - tb.min.z) * 0.3); // the zygomatic process reaches forward, so the meatus lies behind the middle of the bone
  const femTrochanter = pts(fem).filter((p) => p.y > femB.max.y - 0.07).reduce((b, p) => (p.x < b.x ? p : b));
  const post = (l: Level) => {
    const b = box(vert(l));
    return V(0, (b.min.y + b.max.y) / 2, b.min.z);
  };
  const occ = must('head-neck', 'Occipital bone.001');
  const ob = box(occ);
  const marks = {
    ear,
    shoulder: shoulderR.clone(),
    trochanter: femTrochanter.clone(),
    knee: kneeR.clone(),
    malleolus: ankleR.clone(),
    occiput: V(0, ob.min.y + (ob.max.y - ob.min.y) * 0.45, ob.min.z),
    c7: post('C7'),
    t12: post('T12'),
    sacrum: V(0, (sB.min.y + sB.max.y) / 2 + 0.03, sB.min.z),
  };

  return {
    root, pelvis, level, skull, legs, arms, floorY, hipMid, ankleMid: V(0, ankleR.y, ankleR.z), height: skB.max.y - floorY,
    prints, vertex, marks,
  };
}


// =====================================================================================================
// Posing
// =====================================================================================================

const rd = (d: number) => d * D2R;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 1 between a and b, easing in and out over `e` on each side. */
const window01 = (a: number, b: number, x: number, e = 0.04) => smooth(a - e, a + e, x) * (1 - smooth(b - e, b + e, x));
const fract = (x: number) => x - Math.floor(x);

/** A periodic curve through samples spaced evenly over one cycle (Catmull-Rom), phase 0..1. */
function cyc(table: number[], phase: number) {
  const n = table.length;
  const x = fract(phase) * n;
  const i = Math.floor(x);
  const t = x - i;
  const p0 = table[(i + n - 1) % n], p1 = table[i % n], p2 = table[(i + 1) % n], p3 = table[(i + 2) % n];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

export interface LegDof {
  flex: number; // hip flexion (+) / extension (-)
  abd: number; // hip abduction (+)
  rot: number; // hip lateral rotation (+)
  knee: number; // knee flexion (+)
  dorsi: number; // ankle dorsiflexion (+) / plantarflexion (-)
  toes: number; // toe extension at the metatarsophalangeal joints (+)
}
export interface ArmDof {
  flex: number;
  abd: number;
  elbow: number;
  /** stage 62: humeral rotation about its long axis (lateral +), degrees; missing = 0 */
  rot?: number;
  /** stage 62: wrist flexion (+, toward the palm) and extension (−), degrees; missing = 0 */
  wrist?: number;
  /** stage 62: horizontal adduction (+, the abducted arm swings forward) about the vertical, degrees; missing = 0 */
  hadd?: number;
}
export interface Dofs {
  tilt: number; // pelvis anterior tilt (+)
  obl: number; // pelvis: right side down (+)
  rot: number; // pelvis: right side forward (+)
  shift: number; // pelvis forward shift, metres
  curve: Partial<Record<Level, number>>; // flexion added at each spinal level
  lat: Partial<Record<Level, number>>; // lateral flexion to the right (+)
  twist: Partial<Record<Level, number>>; // rotation to the left (+)
  headLevel: boolean;
  trunkTarget: number; // forward lean of T1 the trunk should end with (levelling)
  legs: [LegDof, LegDof];
  arms: [ArmDof, ArmDof];
  keepLegsVertical: boolean;
  /** leave the trunk to tilt with the pelvis in the frontal plane (no levelling) */
  trunkFollowsPelvis?: boolean;
}
export const zeroLeg = (): LegDof => ({ flex: 0, abd: 0, rot: 0, knee: 0, dorsi: 0, toes: 0 });
export const zeroArm = (): ArmDof => ({ flex: 0, abd: 0, elbow: 0 });
export const newDofs = (): Dofs => ({
  tilt: 0, obl: 0, rot: 0, shift: 0, curve: {}, lat: {}, twist: {}, headLevel: true, trunkTarget: 0,
  legs: [zeroLeg(), zeroLeg()], arms: [zeroArm(), zeroArm()], keepLegsVertical: true,
});

export function spread(into: Partial<Record<Level, number>>, from: Level, to: Level, total: number) {
  const a = LEVELS.indexOf(from), b = LEVELS.indexOf(to);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  for (let i = lo; i <= hi; i++) into[LEVELS[i]] = (into[LEVELS[i]] ?? 0) + total / (hi - lo + 1);
}
const upTo = (m: Partial<Record<Level, number>>, last: Level) => {
  let s = 0;
  for (let i = 0; i <= LEVELS.indexOf(last); i++) s += m[LEVELS[i]] ?? 0;
  return s;
};

/** Put a pose on the rig. */
export function applyDofs(rig: Rig, d: Dofs) {
  const dofs = { ...d, curve: { ...d.curve }, lat: { ...d.lat } };
  // levelling: the trunk ends upright (or at its target lean) and the head stays level, whatever the curves are
  const sagUp = d.tilt + upTo(dofs.curve, 'T1');
  spread(dofs.curve, 'L5', 'L1', d.trunkTarget - sagUp);
  const latUp = d.obl + upTo(dofs.lat, 'T1');
  if (!d.trunkFollowsPelvis) spread(dofs.lat, 'L5', 'L1', -latUp);
  rig.pelvis.rotation.set(rd(d.tilt), rd(d.rot), rd(d.obl));
  rig.pelvis.position.copy(rig.hipMid).add(V(0, 0, d.shift));
  for (const l of LEVELS) rig.level[l].rotation.set(rd(dofs.curve[l] ?? 0), rd(d.twist[l] ?? 0), rd(dofs.lat[l] ?? 0));
  const sagHead = d.tilt + upTo(dofs.curve, 'C1');
  const latHead = d.obl + upTo(dofs.lat, 'C1');
  rig.skull.rotation.set(d.headLevel ? rd(-sagHead) : 0, 0, d.headLevel && !d.trunkFollowsPelvis ? rd(-latHead) : 0);
  for (let i = 0; i < 2; i++) {
    const L = rig.legs[i];
    const s = L.side;
    const g = d.legs[i];
    // thighs stay vertical when the pelvis tilts, drops or turns (the feet are on the floor)
    const alpha = Math.atan2(d.shift, 0.413) / D2R; // a pelvis ahead of the knees tips the thighs back
    const vx = d.keepLegsVertical ? d.tilt - alpha : 0;
    const vz = d.keepLegsVertical ? -d.obl : 0;
    const vy = d.keepLegsVertical ? -d.rot : 0;
    L.thigh.rotation.set(rd(-(g.flex + vx)), rd(s * g.rot + vy), rd(s * g.abd + vz));
    L.shank.rotation.set(rd(g.knee - (d.keepLegsVertical ? alpha : 0)), 0, 0);
    L.foot.rotation.set(rd(-g.dorsi), 0, 0);
    L.toes.rotation.set(rd(-g.toes), 0, 0);
    const A = rig.arms[i];
    const a = d.arms[i];
    A.arm.rotation.set(rd(-a.flex), rd(-s * (a.hadd ?? 0)), rd(s * a.abd));
    // stage 62: rotation of the humerus about its own long axis (lateral +), applied before abduction and flexion
    if (a.rot) A.arm.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rd(s * a.rot)));
    A.fore.rotation.set(rd(-a.elbow), 0, 0);
    A.hand.rotation.set(rd(-(a.wrist ?? 0)), 0, 0);
  }
}

// =====================================================================================================
// Posture variants (Week 6)
// =====================================================================================================

export type PostureVariant = 'normal' | 'lordosis' | 'forward-head' | 'flat-back' | 'sway-back' | 'scoliosis';

function postureDofs(variant: string, amt: number): Dofs {
  const d = newDofs();
  const a = amt;
  switch (variant) {
    case 'lordosis': // increased lumbar lordosis and thoracic kyphosis, anterior pelvic tilt (stage 63b: more marked, head forward)
      d.tilt = 18 * a;
      spread(d.curve, 'L5', 'L1', -34 * a);
      spread(d.curve, 'T12', 'T1', 16 * a);
      spread(d.curve, 'C7', 'C3', 22 * a);
      break;
    case 'forward-head':
      spread(d.curve, 'C7', 'C3', 52 * a);
      break;
    case 'flat-back':
      d.tilt = -14 * a;
      spread(d.curve, 'L5', 'L1', 26 * a);
      spread(d.curve, 'T12', 'T1', -6 * a);
      spread(d.curve, 'C7', 'C3', 22 * a);
      break;
    case 'sway-back':
      d.tilt = -8 * a;
      d.shift = 0.06 * a;
      spread(d.curve, 'L5', 'L1', 6 * a);
      spread(d.curve, 'T12', 'T1', 10 * a);
      spread(d.curve, 'C7', 'C3', 40 * a);
      d.trunkTarget = -3 * a;
      break;
    case 'scoliosis': // right thoracic curve, left lumbar curve, vertebral rotation (rib hump)
      spread(d.lat, 'L5', 'L2', -12.5 * a);
      spread(d.lat, 'T12', 'T9', 20 * a);
      spread(d.lat, 'T8', 'T4', -7.5 * a);
      spread(d.twist, 'T11', 'T6', 14 * a);
      break;
  }
  return d;
}

// =====================================================================================================
// Gait (Weeks 9 and 10)
// =====================================================================================================

export type GaitVariant = 'normal' | 'trendelenburg' | 'lurch' | 'foot-drop' | 'hemiplegic' | 'antalgic' | 'parkinsonian' | 'ataxic' | 'scissor' | 'crouch' | 'waddling';
/** The view each gait opens with: the plane its problem shows best in (stage 61). */
export const GAIT_VIEW: Record<string, string> = { 'foot-drop-fes': 'side', 'pros-bk': 'side', 'pros-ak-circ': 'back', 'pros-ak-trunk': 'back', normal: 'side', 'foot-drop': 'side', trendelenburg: 'back', parkinsonian: 'side', crouch: 'side', ataxic: 'front', scissor: 'front', waddling: 'back' };

// Typical sagittal angles over one cycle, sampled every 10% (heel strike at 0%). Textbook values (Perry; Whittle).
const HIP = [30, 25, 15, 3, -5, -10, -5, 15, 28, 33];
const KNEE = [4, 16, 10, 6, 6, 17, 40, 62, 40, 10];
const ANKLE = [0, -6, 2, 8, 11, 4, -14, -6, 0, 1];
const TOES = [0, 0, 0, 2, 12, 28, 25, 5, 0, 0];

export const GAIT_SECONDS = 2.2; // a cycle, at about half speed so the class can follow it

const PHASES: [number, string][] = [
  [0.1, 'Loading response'],
  [0.3, 'Midstance'],
  [0.5, 'Terminal stance'],
  [0.6, 'Pre-swing'],
  [0.73, 'Initial swing'],
  [0.87, 'Mid swing'],
  [1.01, 'Terminal swing'],
];
export const phaseName = (phi: number) => PHASES.find(([end]) => fract(phi) < end)?.[1] ?? 'Terminal swing';
export const isStance = (phi: number) => fract(phi) < 0.6;

/** Slow the stance on the painful side: the first 45% of the painful leg's cycle takes 60% of the real cycle. */
function antalgicWarp(phi: number) {
  const x = fract(phi);
  return x < 0.45 ? (x / 0.45) * 0.6 : 0.6 + ((x - 0.45) / 0.55) * 0.4;
}

function legCycle(phi: number): LegDof {
  return { flex: cyc(HIP, phi), abd: 0, rot: 0, knee: cyc(KNEE, phi), dorsi: cyc(ANKLE, phi), toes: cyc(TOES, phi) };
}

export function gaitDofs(variant: string, phi: number, pathology: boolean): Dofs {
  const d = newDofs();
  const v = pathology ? variant : 'normal';
  const phiR = v === 'antalgic' ? antalgicWarp(phi) : phi;
  const phiL = fract(phi + 0.5);
  const R = legCycle(phiR);
  const Lg = legCycle(phiL);
  const wSt = window01(0.0, 0.58, fract(phiR), 0.05); // right leg in stance
  const wSw = window01(0.62, 1.0, fract(phiR), 0.05); // right leg in swing
  const wHs = window01(0.0, 0.1, fract(phiR), 0.03); // just after heel strike
  const wStL = window01(0.0, 0.58, phiL, 0.05); // left leg in stance
  const wSwL = window01(0.62, 1.0, phiL, 0.05); // left leg in swing
  const c = Math.cos(2 * Math.PI * phi);
  const sn = (x: number) => Math.sin(2 * Math.PI * x);
  d.tilt = 3 + 1.5 * Math.cos(4 * Math.PI * phi);
  d.rot = 4 * c; // right side forward at right heel strike
  d.obl = 4 * sn(phi - 0.55); // the swinging side drops a little
  d.curve = {};
  d.lat = {};
  spread(d.twist, 'L5', 'T1', 10 * c * 0 + -10 * c); // the thorax turns the other way
  d.trunkTarget = 2;
  d.arms[0] = { flex: -18 * c + 3, abd: 4, elbow: 20 + 10 * (-c) };
  d.arms[1] = { flex: 18 * c + 3, abd: 4, elbow: 20 + 10 * c };

  switch (v) {
    case 'trendelenburg': // weak right gluteus medius: the pelvis drops on the left in right stance
      d.obl += -12 * wSt;
      break;
    case 'lurch': // the same weakness, compensated by leaning the trunk over the right (stance) hip
      d.obl += -4 * wSt;
      spread(d.lat, 'L5', 'L1', 10 * wSt);
      break;
    case 'foot-drop': // right dorsiflexors paralysed: steppage gait
      R.dorsi += -20 * wSw - 16 * wHs;
      R.flex += 20 * wSw;
      R.knee += 20 * wSw;
      break;
    case 'foot-drop-fes': // the same foot drop with the common fibular nerve stimulated in swing: the foot is lifted (amounts are teaching values)
      R.dorsi += -3 * wSw - 3 * wHs;
      R.flex += 6 * wSw;
      R.knee += 6 * wSw;
      break;
    case 'hemiplegic': {
      R.knee = R.knee * (1 - 0.55 * smooth(0.5, 0.7, fract(phiR)) * (1 - smooth(0.85, 1, fract(phiR))));
      R.dorsi += -12;
      R.abd += 18 * wSw; // circumduction
      d.obl += -7 * wSw; // hip hiking
      spread(d.lat, 'L5', 'L1', -7 * wSw);
      d.arms[0] = { flex: 12, abd: -4, elbow: 95 }; // the arm is held flexed and does not swing
      break;
    }
    case 'antalgic': // painful right hip: short stance, trunk leans over the painful hip
      spread(d.lat, 'L5', 'L1', 8 * wSt);
      break;
    // ----- stage 61 -----
    case 'parkinsonian': { // short shuffling steps, stooped trunk, knees bent, little arm swing and trunk turning, flat foot contact
      for (const g of [R, Lg]) {
        g.flex = 14 + 0.45 * (g.flex - 10);
        g.knee = 14 + 0.55 * g.knee;
        g.dorsi = 2 + 0.35 * g.dorsi;
        g.toes *= 0.4;
      }
      d.trunkTarget = 22;
      spread(d.curve, 'T12', 'T1', 12);
      d.rot *= 0.3;
      d.twist = {};
      spread(d.twist, 'L5', 'T1', -2 * c);
      d.arms[0] = { flex: 8 - 3 * c, abd: 6, elbow: 45 };
      d.arms[1] = { flex: 8 + 3 * c, abd: 6, elbow: 45 };
      break;
    }
    case 'ataxic': { // cerebellar: wide base, irregular steps, trunk sway, arms out for balance
      const irr = 1 + 0.25 * Math.sin(2 * Math.PI * 3 * phi + 1);
      R.flex *= irr;
      Lg.flex *= 2 - irr;
      R.abd += 4.5;
      Lg.abd += 4.5;
      spread(d.lat, 'L5', 'L1', 7 * Math.sin(2 * Math.PI * phi + 0.7) + 3 * Math.sin(6 * Math.PI * phi));
      d.obl += 3 * Math.sin(4 * Math.PI * phi + 0.3);
      d.arms[0] = { flex: 10, abd: 25, elbow: 30 };
      d.arms[1] = { flex: 10, abd: 25, elbow: 30 };
      break;
    }
    case 'scissor': { // spastic diplegia: the swinging leg crosses in front of the other; knees bent, toes down
      R.abd += -6 - 16 * wSw;
      Lg.abd += -6 - 16 * wSwL;
      for (const g of [R, Lg]) {
        g.rot -= 15;
        g.knee += 12;
        g.flex += 8;
        g.dorsi -= 12;
      }
      spread(d.lat, 'L5', 'L1', 5 * wSt - 5 * wStL);
      break;
    }
    case 'crouch': { // crouch gait: hips and knees stay bent and the ankles dorsiflexed through stance
      for (const g of [R, Lg]) {
        g.knee = Math.max(g.knee, 32) + 8;
        g.flex += 18;
        g.dorsi += 12;
      }
      d.trunkTarget = 10;
      break;
    }
    // ----- stage 70: gait with a prosthesis on the right leg (teaching values; the deviations and their causes are from Berger 1992) -----
    case 'pros-bk': // below-knee prosthesis, well aligned: the foot has no active ankle, so it moves much less than a normal ankle
      R.dorsi *= 0.25; R.toes *= 0.3;
      break;
    case 'pros-ak-circ': // above-knee prosthesis too long or with too little knee flexion in swing: the leg swings out round the side (circumduction)
      R.knee = 2 * (1 - wSw) + R.knee * 0.55 * wSw;
      R.abd += 16 * wSw;
      R.dorsi *= 0.25; R.toes *= 0.3;
      break;
    case 'pros-ak-trunk': // above-knee prosthesis, abducted socket or weak hip abductors: the trunk leans over the prosthesis in stance
      R.knee = 2 * (1 - wSw) + R.knee * wSw;
      R.abd += 5;
      spread(d.lat, 'L5', 'L1', 10 * wSt);
      R.dorsi *= 0.25; R.toes *= 0.3;
      break;
    case 'waddling': { // both hip abductors weak: the pelvis drops on the swing side and the trunk sways over each stance hip
      d.obl += -10 * wSt + 10 * wStL;
      spread(d.lat, 'L5', 'L1', 9 * wSt - 9 * wStL);
      d.tilt += 8;
      spread(d.curve, 'L5', 'L1', -10);
      d.arms[0].abd = d.arms[1].abd = 12;
      break;
    }
  }
  d.legs = [R, Lg];
  return d;
}

// =====================================================================================================
// The asset
// =====================================================================================================

export interface KineParams extends BodyBases {
  mode: 'posture' | 'balance' | 'gait';
  variant?: string;
  view?: 'side' | 'back';
  /** balance: 'lean' (lean forward over the feet) or 'one-leg' (stand on the right leg) */
  stance?: string;
}

const cylBetween = (mat: THREE.Material, r: number) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), mat);
  m.renderOrder = 8;
  return m;
};
function setBar(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const dir = b.clone().sub(a);
  m.scale.set(1, Math.max(1e-5, dir.length()), 1);
  if (dir.lengthSq() > 1e-12) m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
}
const flatMat = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false });

export async function buildKine(p: KineParams): Promise<BuiltAsset> {
  const parts = await loadParts(p);
  const rig = buildRig(parts);
  const root = new THREE.Group();
  root.add(rig.root);
  const labels: THREE.Object3D[] = [];
  const mkLabel = (text: string | (() => string), color: string, host: THREE.Object3D, at = V(), ghost = false) => {
    const o = new THREE.Object3D();
    o.position.copy(at);
    host.add(o);
    const info: OverlayLabel = { text: typeof text === 'string' ? text : text(), color, ghost, anchor: V() };
    if (typeof text !== 'string') info.dynamic = text;
    o.userData.label = info;
    labels.push(o);
    return o;
  };

  // the floor
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.002;
  root.add(floor);

  // The class's sliders and switches (see PlaySpec in types.ts), and the live numbers shown beside the model.
  let controls: PlayValues = {};
  let readoutsFn: () => Readout[] = () => [];
  let applyControls: () => void = () => undefined;
  let layerPathology = false; // the Medicine layer switch
  let problemCtl = false; // the "show the problem" switch of a playable view
  let pathology = false; // either of the two
  let render: (t: number) => void = () => undefined;
  const sideX = -0.2; // the plumb line stands outside the right side of the body

  // ---------- posture ----------
  if (p.mode === 'posture') {
    const variant = p.variant ?? 'normal';
    let curVariant = variant; // the class may compare the other side-view postures
    let sliderAmt = 0; // how marked the deviation is, 0 to 1
    const back = variant === 'scoliosis' || p.view === 'back';
    const m = rig.marks;
    const lineZ = m.trochanter.z; // the line passes through the greater trochanter
    const lineMat = flatMat(0xfacc15);
    const line = cylBetween(lineMat, 0.0025);
    const topY = rig.floorY + rig.height + 0.12;
    if (back) setBar(line, V(0, rig.floorY, m.sacrum.z - 0.05), V(0, topY, m.sacrum.z - 0.05));
    else setBar(line, V(sideX, rig.floorY, lineZ), V(sideX, topY, lineZ));
    root.add(line);
    const plumbBob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), lineMat);
    plumbBob.position.set(back ? 0 : sideX, topY, back ? m.sacrum.z - 0.05 : lineZ);
    root.add(plumbBob);

    interface Lm {
      name: string;
      host: THREE.Object3D;
      local: THREE.Vector3;
      mark: THREE.Mesh;
      bar: THREE.Mesh;
      word: string;
      words: [string, string];
      cm: number;
    }
    const lms: Lm[] = [];
    const add = (name: string, host: THREE.Group, rest: THREE.Vector3, word: [string, string]) => {
      const mark = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), flatMat(0x22c55e));
      mark.renderOrder = 9;
      const o = new THREE.Object3D();
      o.position.copy(rest).sub(host.userData.at as THREE.Vector3);
      host.add(o);
      o.add(mark);
      const bar = cylBetween(flatMat(0x22c55e, 0.9), 0.0035);
      root.add(bar);
      const lm: Lm = { name, host: o, local: V(), mark, bar, word: '', words: word, cm: 0 };
      lms.push(lm);
      const base = word;
      const lo = mkLabel(() => (Math.abs(lm.cm) < 0.5 ? `${name}: on the line` : `${name}: ${Math.abs(lm.cm).toFixed(1)} cm ${lm.cm > 0 ? base[0] : base[1]}`), '#ca8a04', o);
      Object.assign(lo.userData.label as OverlayLabel, { kind: 'measure', keyText: 'Distance of a landmark from the plumb line (green, amber or red bar)' });
    };
    // stage 58d: the plumb line, the spine's curves, the pelvis and the muscles each posture tightens or weakens, named
    // on the model (they move with their bones). Muscle names change with the posture shown.
    const plumbTag = mkLabel('Plumb line', '#ca8a04', root, back ? V(0, topY - 0.25, m.sacrum.z - 0.05) : V(sideX, topY - 0.25, lineZ));
    Object.assign(plumbTag.userData.label as OverlayLabel, { kind: 'measure', keyText: 'Plumb line (yellow)' });
    const named: { o: THREE.Object3D; text: () => string }[] = [];
    const nameAt = (host: THREE.Object3D, rest: THREE.Vector3, text: () => string) => {
      const o = mkLabel(text, '#64748b', host, rest.clone().sub(host.userData.at as THREE.Vector3));
      (o.userData.label as OverlayLabel).kind = 'name';
      named.push({ o, text });
    };
    const at = (g: THREE.Object3D) => (g.userData.at as THREE.Vector3).clone();
    const lv = rig.level;
    if (!back) {
      nameAt(lv.C4, at(lv.C4).add(V(0, 0, 0.01)), () => (curVariant === 'forward-head' ? 'Neck: lower part flexed, upper part extended' : 'Cervical spine (curve: lordosis)'));
      nameAt(lv.T7, at(lv.T7).add(V(0, 0, -0.02)), () => 'Thoracic spine (curve: kyphosis)');
      nameAt(lv.L3, at(lv.L3).add(V(0, 0, 0.01)), () => 'Lumbar spine (curve: lordosis)');
      nameAt(rig.pelvis, at(rig.pelvis).add(V(0, 0.02, 0.03)), () => 'Pelvis (its tilt sets the low back curve)');
      const vNames: Record<string, [THREE.Object3D, THREE.Vector3, string][]> = {
        lordosis: [
          [rig.pelvis, at(rig.legs[0].thigh).add(V(0, 0.04, 0.07)), 'Hip flexors (tight)'],
          [lv.L3, at(lv.L3).add(V(0, 0.02, -0.07)), 'Back extensors (tight)'],
          [lv.L3, at(lv.L3).add(V(0, -0.02, 0.13)), 'Abdominals (weak)'],
          [rig.pelvis, at(rig.legs[0].thigh).add(V(0, 0.0, -0.09)), 'Gluteals (weak)'],
        ],
        'flat-back': [[rig.legs[0].thigh, at(rig.legs[0].shank).add(V(0, 0.18, -0.06)), 'Hamstrings (tight)']],
        'sway-back': [
          [rig.legs[0].thigh, at(rig.legs[0].shank).add(V(0, 0.18, -0.06)), 'Hamstrings (tight)'],
          [rig.pelvis, at(rig.legs[0].thigh).add(V(0, 0.02, 0.05)), 'Hip ligaments (iliofemoral): the body hangs on them'],
          [rig.legs[0].shank, at(rig.legs[0].shank).add(V(0, 0, 0.05)), 'Knee pushed back (hyperextended)'],
        ],
      };
      for (const [k, list] of Object.entries(vNames)) for (const [h, rest, t] of list) nameAt(h, rest, () => (curVariant === k ? t : ''));
    } else {
      nameAt(lv.T7, at(lv.T7).add(V(0, 0, -0.03)), () => 'Thoracic vertebrae (curve sideways and rotate)');
      nameAt(lv.T9, at(lv.T9).add(V(0.09, 0, -0.06)), () => 'Ribs: the rib hump is on the convex side');
      nameAt(lv.L3, at(lv.L3).add(V(0, 0, -0.03)), () => 'Lumbar vertebrae');
    }
    const showNames = () => {
      for (const n of named) n.o.visible = n.text() !== '';
    };
    if (!back) {
      add('Ear (external acoustic meatus)', rig.skull, m.ear, ['in front of the line', 'behind the line']);
      add('Shoulder (humeral head)', rig.level.T2, m.shoulder, ['in front of the line', 'behind the line']);
      add('Hip (greater trochanter)', rig.legs[0].thigh, m.trochanter, ['in front of the line', 'behind the line']);
      add('Knee (axis)', rig.legs[0].shank, m.knee, ['in front of the line', 'behind the line']);
      add('Ankle joint', rig.legs[0].foot, m.malleolus, ['in front of the line', 'behind the line']);
    } else {
      add('Occiput', rig.skull, m.occiput, ['to the left of the line', 'to the right of the line']);
      add('C7 spinous process', rig.level.C7, m.c7, ['to the left of the line', 'to the right of the line']);
      add('T12 spinous process', rig.level.T12, m.t12, ['to the left of the line', 'to the right of the line']);
      add('Sacrum (S2 level)', rig.pelvis, m.sacrum, ['to the left of the line', 'to the right of the line']);
    }
    const tmp = V();
    const posture = (amt: number, sway = 0) => {
      const pd = postureDofs(curVariant, amt);
      pd.shift += sway; // normal standing sways a little forward and back over the feet (teaching value)
      applyDofs(rig, pd);
      root.updateMatrixWorld(true);
      for (const l of lms) {
        l.host.getWorldPosition(tmp);
        const dev = back ? tmp.x : tmp.z - lineZ; // metres, in front (+) / to the patient's left (+)
        l.cm = dev * 100;
        const ad = Math.abs(l.cm);
        const col = ad <= 2.5 ? 0x22c55e : ad <= 4 ? 0xf59e0b : 0xef4444;
        (l.mark.material as THREE.MeshBasicMaterial).color.setHex(col);
        (l.bar.material as THREE.MeshBasicMaterial).color.setHex(col);
        if (back) setBar(l.bar, V(0, tmp.y, m.sacrum.z - 0.05), V(tmp.x, tmp.y, m.sacrum.z - 0.05));
        else setBar(l.bar, V(sideX, tmp.y, lineZ), V(sideX, tmp.y, tmp.z));
      }
      showNames();
    };
    // ideal alignment has no deviation to play: playing shows postural sway instead (about 2 cm each way, a teaching value)
    render = (t) => (t > 0 && curVariant === 'normal' ? posture(0, 0.02 * Math.sin((t / 3) * 2 * Math.PI)) : posture(t > 0 ? 0.5 - 0.5 * Math.cos((t / 6) * 2 * Math.PI) : Math.max(sliderAmt, pathology ? 1 : 0)));
    applyControls = () => {
      if (!back && typeof controls.variant === 'string' && controls.variant) curVariant = controls.variant;
      sliderAmt = Math.min(1, Math.max(0, Number(controls.deviation ?? 0) / 100));
      render(0);
    };
    readoutsFn = () =>
      lms.map((l) => {
        const ad = Math.abs(l.cm);
        return {
          label: l.name,
          value: ad < 0.5 ? 'on the line' : `${ad.toFixed(1)} cm ${l.cm > 0 ? l.words[0] : l.words[1]}`,
          tone: ad <= 2.5 ? ('ok' as const) : ad <= 4 ? ('warn' as const) : ('bad' as const),
        };
      });
    posture(0);
  }

  // ---------- balance ----------
  if (p.mode === 'balance') {
    const oneLeg = p.stance === 'one-leg';
    const variant = p.variant ?? 'normal';
    let leanCtl = 0; // degrees the body leans (forward over the ankles, or over the standing foot)
    const bal = { inside: true, margin: 0, dx: 0 };
    const prints = oneLeg ? [rig.prints[0]] : [rig.prints[0], rig.prints[1]];
    const bos = hull(prints.flat());
    const y0 = rig.floorY + 0.003;
    // base of support: the area bounded by the outer edges of the feet on the floor
    const fan = new THREE.BufferGeometry();
    const c0 = bos.reduce((s, q) => s.add(q), new THREE.Vector2()).multiplyScalar(1 / bos.length);
    const verts: number[] = [];
    for (let i = 0; i < bos.length; i++) {
      const a = bos[i], b = bos[(i + 1) % bos.length];
      verts.push(c0.x, y0, c0.y, a.x, y0, a.y, b.x, y0, b.y);
    }
    fan.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const bosMesh = new THREE.Mesh(fan, new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
    root.add(bosMesh);
    const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(bos.map((q) => V(q.x, y0 + 0.001, q.y))), new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    root.add(outline);
    const bosLabel = mkLabel('Base of support: the area between the outer edges of the feet', '#0891b2', root, V(bos[0].x, y0, bos[0].y));
    void bosLabel;

    const cog = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), flatMat(0xef4444));
    cog.renderOrder = 9;
    const gline = cylBetween(flatMat(0x22c55e, 0.95), 0.003);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), flatMat(0x22c55e));
    foot.scale.y = 0.4;
    root.add(cog, gline, foot);
    const wArrow = buildOverlay({ id: 'w', kind: 'force', label: 'Body weight (W), acting at the centre of gravity', origin: [0, 0, 0], direction: [0, -1, 0], length: 0.22, color: '#dc2626' });
    const rArrow = buildOverlay({ id: 'r', kind: 'force', label: 'Ground reaction force (R): equal and opposite to W', origin: [0, 0, 0], direction: [0, 1, 0], length: 0.22, color: '#16a34a' });
    const tq = buildOverlay({ id: 'tq', kind: 'torque', label: 'Torque of W about the ankle = W × moment arm', origin: [0, 0, 0], direction: [1, 0, 0], magnitude: 8, color: '#7c3aed' });
    const arm = cylBetween(flatMat(0xa855f7, 0.9), 0.0035);
    root.add(wArrow, rArrow, tq, arm);
    for (const o of [wArrow, rArrow, tq]) {
      labels.push(o);
      o.userData.keepLabel = true;
    }
    // one-leg stance: the lever system at the right hip (Week 2): W at its moment arm against the abductors at theirs
    const hipMk = new THREE.Object3D();
    hipMk.position.set(0, 0, 0);
    rig.legs[0].thigh.add(hipMk);
    const trochMk = new THREE.Object3D();
    trochMk.position.copy(rig.marks.trochanter).sub(rig.legs[0].thigh.userData.at as THREE.Vector3);
    rig.legs[0].thigh.add(trochMk);
    const hipBars = [cylBetween(flatMat(0xa855f7, 0.9), 0.0035), cylBetween(flatMat(0xa855f7, 0.9), 0.0035)];
    let abdArrow: THREE.Object3D | undefined;
    let abdLost: THREE.Object3D | undefined;
    let jrf: THREE.Object3D | undefined;
    let dW = 0;
    let dA = 0;
    if (oneLeg) {
      abdArrow = buildOverlay({ id: 'abd', kind: 'force', label: 'Hip abductors (gluteus medius and minimus) hold the pelvis level', origin: [0, 0, 0], direction: [0.25, 1, 0], length: 0.26, color: '#16a34a' });
      abdLost = buildOverlay({ id: 'abd0', kind: 'force', label: 'Abductors weak or paralysed: no pull', origin: [0, 0, 0], direction: [0.25, 1, 0], length: 0.26, color: '#94a3b8', ghost: true });
      jrf = buildOverlay({ id: 'jrf', kind: 'force', label: 'Hip joint reaction force', origin: [0, 0, 0], direction: [0, 1, 0], length: 0.32, color: '#0ea5e9' });
      root.add(abdArrow, abdLost, jrf, ...hipBars);
      for (const o of [abdArrow, abdLost, jrf]) labels.push(o);
      mkLabel(() => `Moment arm of W: ${(dW * 100).toFixed(0)} cm`, '#7c3aed', hipBars[0], V());
      mkLabel(() => `Moment arm of abductors: ${(dA * 100).toFixed(0)} cm (shorter, so the muscle force is about ${(0.83 * dW / Math.max(dA, 0.01)).toFixed(1)} × body weight)`, '#7c3aed', hipBars[1], V());
    }
    const stable = mkLabel('Line of gravity falls inside the base: balanced', '#16a34a', foot);
    const falling = mkLabel('Line of gravity falls outside the base: the body tips over', '#dc2626', foot);
    const cogLabel = mkLabel('Centre of gravity (about 55% of height, in front of S2)', '#dc2626', cog);
    void cogLabel;

    // centre of gravity from the segment masses (Winter) and the joint centres
    const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
    const mid = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
    const tmpCog = V();
    const computeCog = () => {
      rig.root.updateMatrixWorld(true);
      const hip = wp(rig.pelvis);
      const shMid = mid(wp(rig.arms[0].arm), wp(rig.arms[1].arm), 0.5);
      const c7 = wp(rig.level.C7);
      const top = wp(rig.vertex);
      const parts: [number, THREE.Vector3][] = [
        [0.081, mid(c7, top, 0.5)],
        [0.497, mid(hip, shMid, 0.5)],
      ];
      for (const i of [0, 1]) {
        const A = rig.arms[i], L = rig.legs[i];
        const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
        parts.push([0.028, mid(sh, el, 0.436)], [0.016, mid(el, wr, 0.43)], [0.006, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
        const hp = wp(L.thigh), kn = wp(L.shank), an = wp(L.foot);
        parts.push([0.1, mid(hp, kn, 0.433)], [0.0465, mid(kn, an, 0.433)], [0.0145, mid(wp(L.heel), wp(L.tip), 0.5)]);
      }
      tmpCog.set(0, 0, 0);
      for (const [w, q] of parts) tmpCog.addScaledVector(q, w);
      return tmpCog;
    };
    const rot = (axis: 'x' | 'z', deg: number, about: THREE.Vector3) => {
      const q = new THREE.Quaternion().setFromAxisAngle(axis === 'x' ? V(1, 0, 0) : V(0, 0, 1), rd(deg));
      rig.root.quaternion.copy(q);
      rig.root.position.copy(about).sub(about.clone().applyQuaternion(q));
      // the feet stay flat on the floor
      for (const L of rig.legs) {
        const f = L.foot.rotation;
        f.set(f.x + (axis === 'x' ? rd(-deg) : 0), f.y, f.z + (axis === 'z' ? rd(-deg) : 0));
      }
    };
    const pose = (lean: number) => {
      const d = newDofs();
      if (oneLeg) {
        d.legs[1] = { ...zeroLeg(), flex: 65, knee: 80 };
        if (pathology) {
          d.obl = -12; // left side drops: weak right gluteus medius
          d.trunkFollowsPelvis = true;
        }
        d.keepLegsVertical = true;
      } else if (pathology) {
        d.tilt = 16; // stooped standing: hips and trunk flexed
        d.trunkTarget = 22;
        spread(d.curve, 'T12', 'T1', 8);
      }
      applyDofs(rig, d);
      if (oneLeg) {
        // the right foot (support) stays on its spot; the lifted leg hangs off the pelvis
      }
      const ank = V(oneLeg ? rig.legs[0].foot.userData.at.x : 0, rig.ankleMid.y, rig.ankleMid.z);
      if (oneLeg) rot('z', lean, ank);
      else rot('x', lean, ank);
      rig.root.updateMatrixWorld(true);
      const g = computeCog();
      const inside = insideHull(bos, new THREE.Vector2(g.x, g.z));
      // distance from the line of gravity to the nearest edge of the base of support (positive inside, negative outside)
      let edgeD = Infinity;
      for (let i = 0; i < bos.length; i++) {
        const a = bos[i], b = bos[(i + 1) % bos.length];
        const ab = b.clone().sub(a);
        const k = clamp01(new THREE.Vector2(g.x, g.z).sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq()));
        edgeD = Math.min(edgeD, a.clone().addScaledVector(ab, k).distanceTo(new THREE.Vector2(g.x, g.z)));
      }
      bal.inside = inside;
      bal.margin = inside ? edgeD : -edgeD;
      // nearest edge point for the reaction force when the line of gravity is outside
      let rx = g.x, rz = g.z;
      if (!inside) {
        let best = Infinity;
        for (let i = 0; i < bos.length; i++) {
          const a = bos[i], b = bos[(i + 1) % bos.length];
          const ab = b.clone().sub(a);
          const k = clamp01(new THREE.Vector2(g.x, g.z).sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq()));
          const q = a.clone().addScaledVector(ab, k);
          const dd = q.distanceTo(new THREE.Vector2(g.x, g.z));
          if (dd < best) {
            best = dd;
            rx = q.x;
            rz = q.y;
          }
        }
      }
      cog.position.copy(g);
      setBar(gline, g, V(g.x, rig.floorY, g.z));
      (gline.material as THREE.MeshBasicMaterial).color.setHex(inside ? 0x22c55e : 0xef4444);
      foot.position.set(g.x, rig.floorY + 0.004, g.z);
      (foot.material as THREE.MeshBasicMaterial).color.setHex(inside ? 0x22c55e : 0xef4444);
      stable.visible = inside;
      falling.visible = !inside;
      wArrow.position.set(g.x, g.y - 0.02, g.z);
      rArrow.position.set(rx, rig.floorY + 0.003, rz);
      // torque about the ankle: W times the horizontal distance from the ankle to the line of gravity
      const dx = oneLeg ? g.x - ank.x : g.z - ank.z;
      bal.dx = dx;
      const show = Math.abs(dx) > 0.012 && !oneLeg;
      tq.visible = show;
      arm.visible = show;
      if (oneLeg && abdArrow && abdLost && jrf) {
        const hp = wp(hipMk);
        const tr = wp(trochMk);
        dW = Math.abs(g.x - hp.x);
        dA = Math.abs(tr.x - hp.x);
        abdArrow.visible = !pathology;
        abdLost.visible = pathology;
        abdArrow.position.copy(tr);
        abdLost.position.copy(tr);
        jrf.position.set(hp.x, hp.y - 0.02, hp.z);
        setBar(hipBars[0], hp, V(g.x, hp.y, hp.z));
        setBar(hipBars[1], hp.clone().add(V(0, 0.012, 0)), V(tr.x, hp.y + 0.012, hp.z));
      }
      if (show) {
        tq.position.set(ank.x + (oneLeg ? 0 : 0.02), ank.y, ank.z);
        tq.scale.setScalar(Math.min(1.6, 0.5 + Math.abs(dx) * 7));
        tq.quaternion.setFromUnitVectors(V(0, 0, 1), oneLeg ? V(0, 0, dx > 0 ? -1 : 1) : V(dx > 0 ? 1 : -1, 0, 0));
        const a = V(ank.x, ank.y, ank.z), b = oneLeg ? V(g.x, ank.y, ank.z) : V(ank.x, ank.y, g.z);
        setBar(arm, a, b);
      }
    };
    render = (t) => {
      if (t <= 0) return pose(leanCtl);
      const x = t % 9;
      const k = x < 1.5 ? 0 : x < 6 ? smooth(1.5, 6, x) : x < 7.5 ? 1 : 1 - smooth(7.5, 9, x);
      pose(k * (oneLeg ? 6 : 16));
    };
    applyControls = () => {
      leanCtl = Math.min(oneLeg ? 6 : 16, Math.max(0, Number(controls.lean ?? 0)));
      render(0);
    };
    readoutsFn = () => {
      const mass = Number(controls.mass ?? 70);
      const r: Readout[] = [
        { label: oneLeg ? 'Shift of the body over the standing foot' : 'Lean forward over the ankles', value: `${Math.round(leanCtl)}°` },
        { label: 'Line of gravity', value: bal.inside ? 'Inside the base of support' : 'Outside the base: the body tips', tone: bal.inside ? 'ok' : 'bad' },
        { label: 'Distance to the edge of the base', value: `${(Math.abs(bal.margin) * 100).toFixed(1)} cm ${bal.inside ? 'inside' : 'outside'}`, tone: !bal.inside ? 'bad' : bal.margin < 0.03 ? 'warn' : 'ok' },
      ];
      if (oneLeg) {
        r.push({ label: 'Moment arm of body weight about the hip', value: `${(dW * 100).toFixed(1)} cm` });
        r.push({ label: 'Moment arm of the abductors about the hip', value: `${(dA * 100).toFixed(1)} cm` });
        if (dA > 0.005) r.push({ label: 'Body weight arm ÷ abductor arm', value: (dW / dA).toFixed(1) });
        r.push({ label: 'Pelvis', value: pathology ? 'Drops on the lifted (left) side' : 'Held level by the abductors', tone: pathology ? 'bad' : 'ok' });
      } else {
        r.push({ label: `Body weight (${Math.round(mass)} kg)`, value: `${Math.round(mass * 9.81)} N` });
        r.push({ label: 'Torque of body weight about the ankles', value: `${(mass * 9.81 * Math.abs(bal.dx)).toFixed(1)} N·m ${bal.dx > 0.002 ? '(forwards)' : bal.dx < -0.002 ? '(backwards)' : ''}`.trim() });
      }
      return r;
    };
    pose(0);
    // moment arm label
    void variant;
  }

  // ---------- gait ----------
  // Stage 58e: an abnormal gait opens with its problem showing, beside a see-through normal walker in step with it,
  // seen from the side, the front or the back (the frontal-plane gaits are hard to see from the side). Red labels on
  // the body give what differs and by how much, with the normal walker's value beside it.
  if (p.mode === 'gait') {
    const variant = p.variant ?? 'normal';
    let phaseCtl = 0; // position in the cycle, per cent
    let lastDofs: Dofs | undefined;
    let normDofs: Dofs | undefined;
    let lastPhi = 0;
    const stripes: THREE.Mesh[] = [];
    const sm = new THREE.MeshBasicMaterial({ color: 0x2b5961 });
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.002, 0.012), sm);
      s.position.y = rig.floorY - 0.0005;
      stripes.push(s);
      root.add(s);
    }
    floor.scale.set(2.2, 2.2, 2.2);
    const span = stripes.length * 0.25;
    let scroll = 0;
    // the walker and the normal walker, each in its own holder (moved apart across the line of sight)
    const mainG = new THREE.Group(), ghostG = new THREE.Group();
    root.add(mainG, ghostG);
    mainG.add(rig.root);
    const ghostParts: Parts = { byName: new Map() };
    for (const [k, m] of parts.byName) {
      const g = new THREE.Mesh(m.geometry, bone);
      g.name = m.name;
      g.userData = { ...m.userData };
      ghostParts.byName.set(k, g);
    }
    const ghost = buildRig(ghostParts);
    const ghostMat = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.8, transparent: true, opacity: 0.35, depthWrite: false });
    ghost.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = ghostMat;
    });
    ghostG.add(ghost.root);
    // stage 70: the right leg is a prosthesis (drawn): the bones below the knee (or the whole leg for an above-knee prosthesis) are hidden
    if (variant.startsWith('pros-')) {
      const ak = variant.startsWith('pros-ak');
      const L = rig.legs[0];
      const hide = (g: THREE.Object3D) => g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.visible = false; });
      hide(L.shank);
      if (ak) for (const c of L.thigh.children) if ((c as THREE.Mesh).isMesh) c.visible = false;
      const carbon = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.5, metalness: 0.4 });
      const sock = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.6, transparent: true, opacity: 0.55 });
      const mk = (geo: THREE.BufferGeometry, m: THREE.Material, host: THREE.Object3D, pos: THREE.Vector3) => { const o = new THREE.Mesh(geo, m); o.position.copy(pos); host.add(o); return o; };
      const ank = L.foot.position.clone(); // ankle in the shank frame
      const len = ank.length();
      if (ak) {
        const thighLen = L.shank.position.length();
        mk(new THREE.CylinderGeometry(0.075, 0.055, thighLen * 0.62, 20), sock, L.thigh, V(0, -thighLen * 0.31, 0)); // the thigh socket
        mk(new THREE.SphereGeometry(0.04, 16, 12), carbon, L.shank, V(0, 0, 0)); // the knee unit
      } else {
        mk(new THREE.CylinderGeometry(0.06, 0.045, len * 0.32, 20), sock, L.shank, V(0, -len * 0.14, 0)); // the socket
      }
      mk(new THREE.CylinderGeometry(0.017, 0.017, len * (ak ? 0.95 : 0.72), 12), carbon, L.shank, V(0, -len * (ak ? 0.475 : 0.5 + 0.0), 0)); // the pylon
      const heel = L.heel.position, ball = L.ball.position; // both in the foot frame
      const dir = ball.clone().sub(heel);
      const fl = dir.length() * 1.4;
      const foot = mk(new THREE.BoxGeometry(0.09, 0.03, Math.max(0.1, fl)), carbon, L.foot, heel.clone().addScaledVector(dir, 0.7).add(V(0, 0.012, 0)));
      foot.quaternion.setFromUnitVectors(V(0, 0, 1), dir.clone().normalize());
    }
    const contactOf = (r: Rig) => r.legs.flatMap((L) => [L.heel, L.ball, L.tip]);
    const contact = contactOf(rig), ghostContact = contactOf(ghost);
    let lastObj: THREE.Object3D | undefined;
    let lastZ = 0;
    const tmp = V();
    const side = (L: Leg) => (L.side === -1 ? 'Right' : 'Left');
    const curPhi = [0, 0.5];
    const phaseLabels = [0, 1].map((i) => mkLabel(() => `${side(rig.legs[i])} leg: ${phaseName(curPhi[i])}${isStance(curPhi[i]) ? ' (stance)' : ' (swing)'}`, i === 0 ? '#0891b2' : '#7c3aed', rig.legs[i].foot, V(0, 0.02, 0.04)));
    for (const o of phaseLabels) (o.userData.label as OverlayLabel).keyText = o === phaseLabels[0] ? 'Phase of the right leg' : 'Phase of the left leg';
    const noteLabel = mkLabel(() => (pathology && variant !== 'normal' ? GAIT_NOTE[variant] ?? '' : 'Normal gait: right heel strike starts the cycle'), '#0f766e', rig.level.T1, V(0, 0.02, 0));
    (noteLabel.userData.label as OverlayLabel).kind = 'tag';
    const ghostName = mkLabel('Normal walking, for comparison (see-through)', '#0d9488', ghost.level.T1, V(0, 0.06, 0));
    (ghostName.userData.label as OverlayLabel).kind = 'name';
    // what differs, on the body part that shows it
    const diffs: { o: THREE.Object3D; text: () => string }[] = [];
    const diff = (host: THREE.Object3D, at: THREE.Vector3, text: () => string) => {
      const o = mkLabel(text, '#dc2626', host, at);
      Object.assign(o.userData.label as OverlayLabel, { kind: 'measure', keyText: 'What differs from normal walking (red labels)' });
      diffs.push({ o, text });
    };
    const r1 = (x: number) => Math.round(Math.abs(x));
    const lean = (d?: Dofs) => (d ? Object.values(d.lat).reduce((a, b) => a + (b ?? 0), 0) : 0);
    const RL = () => lastDofs?.legs[0], NL = () => normDofs?.legs[0];
    const pelvisWords = () => {
      if (!lastDofs || !normDofs) return '';
      return `Left side of the pelvis ${lastDofs.obl <= 0 ? 'down' : 'up'} ${r1(lastDofs.obl)}° (normal ${r1(normDofs.obl)}°)`;
    };
    const trunkWords = () => `Trunk leans ${lean(lastDofs) >= 0 ? 'to the right' : 'to the left'} ${r1(lean(lastDofs))}° (normal ${r1(lean(normDofs))}°): the line of gravity moves over the right hip, so its moment arm shortens`;
    // the structures behind each problem, named on the walker (names are not answers: they stay with a question open)
    const names: { o: THREE.Object3D; when: () => boolean }[] = [];
    const nameOn = (host: THREE.Object3D, at: THREE.Vector3, text: string, when: () => boolean = () => true) => {
      const o = mkLabel(text, '#64748b', host, at);
      (o.userData.label as OverlayLabel).kind = 'name';
      names.push({ o, when });
    };
    if (variant !== 'normal') nameOn(rig.pelvis, V(0, 0.06, 0.06), 'Pelvis');
    if (variant.startsWith('pros-')) {
      nameOn(rig.legs[0].shank, V(0.03, variant.startsWith('pros-ak') ? 0.1 : -0.17, 0.04), variant.startsWith('pros-ak') ? 'Above-knee prosthesis: socket, knee unit, pylon and foot (drawn)' : 'Below-knee prosthesis: socket, pylon and foot (drawn)');
      diff(rig.legs[0].foot, V(0, -0.02, 0.1), () => (RL() && NL() ? `Prosthetic ankle ${RL()!.dorsi >= 0 ? 'up' : 'down'} ${r1(RL()!.dorsi)}° (normal ${NL()!.dorsi >= 0 ? 'up' : 'down'} ${r1(NL()!.dorsi)}°)` : ''));
    }
    if (variant === 'pros-ak-circ') diff(rig.legs[0].thigh, V(-0.06, -0.12, 0.05), () => (RL() ? `Prosthetic leg swings out ${r1(RL()!.abd)}° (circumduction; normal 0°)` : ''));
    if (variant === 'pros-ak-trunk') diff(rig.level.T7, V(0, 0, -0.06), trunkWords);
    if (variant === 'trendelenburg' || variant === 'lurch') nameOn(rig.pelvis, V(-0.13, -0.03, -0.02), 'Right gluteus medius (one of the hip abductors): weak', () => pathology);
    if (variant === 'foot-drop-fes') {
      nameOn(rig.legs[0].shank, V(-0.05, 0.0, 0), 'Electrode over the common fibular nerve (below the head of the fibula)');
      diff(rig.legs[0].shank, V(0.01, -0.12, 0.05), () => (lastPhi >= 0.62 || lastPhi < 0.02 ? (controls.stim === false ? 'Stimulator OFF in swing: the foot drops' : 'Stimulator ON (swing): the tibialis anterior lifts the foot') : controls.stim === false ? 'Stimulator off' : 'Stimulator off in stance (a heel switch times it)'));
    }
    if (variant === 'foot-drop') {
      nameOn(rig.legs[0].shank, V(0.01, -0.12, 0.05), 'Dorsiflexors (tibialis anterior): paralysed', () => pathology);
      nameOn(rig.legs[0].shank, V(-0.05, 0.0, 0), 'Common fibular nerve (winds round the head of the fibula)');
    }
    if (variant === 'antalgic') nameOn(rig.pelvis, V(-0.1, -0.06, 0.03), 'Painful right hip', () => pathology);
    if (variant === 'trendelenburg') diff(rig.pelvis, V(0.12, 0.02, 0.04), pelvisWords);
    if (variant === 'lurch') {
      diff(rig.level.T7, V(0, 0, -0.06), trunkWords);
      diff(rig.pelvis, V(0.12, 0.02, 0.04), pelvisWords);
    }
    if (variant === 'foot-drop' || variant === 'foot-drop-fes') {
      diff(rig.legs[0].foot, V(0, -0.02, 0.1), () => (RL() && NL() ? `Right ankle points ${RL()!.dorsi >= 0 ? 'up' : 'down'} ${r1(RL()!.dorsi)}° (normal ${NL()!.dorsi >= 0 ? 'up' : 'down'} ${r1(NL()!.dorsi)}°)` : ''));
      diff(rig.legs[0].thigh, V(0, -0.12, 0.08), () => (RL() && NL() ? `Right hip bends ${r1(RL()!.flex)}° (normal ${r1(NL()!.flex)}°): lifts high so the toes clear` : ''));
    }
    if (variant === 'hemiplegic') {
      diff(rig.legs[0].shank, V(0, 0.02, 0.05), () => (RL() && NL() ? `Right knee bends ${r1(RL()!.knee)}° (normal ${r1(NL()!.knee)}°): stiff knee` : ''));
      diff(rig.legs[0].foot, V(-0.06, 0, 0.05), () => (RL() ? `Leg swings out ${r1(RL()!.abd)}° (circumduction; normal 0°)` : ''));
      diff(rig.pelvis, V(-0.12, 0.04, 0), () => (lastDofs && normDofs ? `Right side of the pelvis hitched up ${r1(Math.min(0, lastDofs.obl))}° (normal ${r1(Math.min(0, normDofs.obl))}°)` : ''));
      diff(rig.arms[0].fore, V(0, 0, 0.04), () => `Right arm held bent ${Math.round(lastDofs?.arms[0].elbow ?? 0)}° and does not swing`);
    }
    if (variant === 'antalgic') {
      diff(rig.legs[0].foot, V(0, -0.02, 0.1), () => 'Stance on the painful right leg: 45% of the cycle (normal 60%)');
      diff(rig.level.T7, V(0, 0, -0.06), trunkWords);
    }
    // ----- stage 61: the new gaits -----
    // the hip's swing over a whole cycle (for step length), sampled once
    const swingOf = (v: string, path: boolean) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < 40; i++) { const f = gaitDofs(v, i / 40, path).legs[0].flex; lo = Math.min(lo, f); hi = Math.max(hi, f); } return hi - lo; };
    const exc = swingOf(variant, true), excN = swingOf('normal', false);
    const sideGap = (r: Rig, g: THREE.Group) => { const a = g.worldToLocal(r.legs[0].heel.getWorldPosition(V())), b = g.worldToLocal(r.legs[1].heel.getWorldPosition(V())); return Math.abs(a.x - b.x); };
    if (variant === 'parkinsonian') {
      nameOn(rig.skull, V(0, 0.06, 0), 'Basal ganglia (in the brain, not drawn): dopamine loss', () => pathology);
      diff(rig.level.T7, V(0, 0, -0.08), () => `Trunk stooped forward ${r1(lastDofs?.trunkTarget ?? 0)}° (normal ${r1(normDofs?.trunkTarget ?? 0)}°)`);
      diff(rig.legs[0].thigh, V(0, -0.12, 0.08), () => `Right hip swings through ${r1(exc)}° (normal ${r1(excN)}°): short, shuffling steps`);
      diff(rig.legs[0].shank, V(0, 0.02, 0.05), () => (RL() && NL() ? `Right knee stays bent ${r1(RL()!.knee)}° (normal ${r1(NL()!.knee)}°)` : ''));
      diff(rig.arms[0].fore, V(0, 0, 0.04), () => 'Arms hardly swing; elbows held bent');
    }
    if (variant === 'ataxic') {
      nameOn(rig.skull, V(0, -0.02, -0.08), 'Cerebellum (in the brain, not drawn): coordination lost', () => pathology);
      diff(rig.legs[0].foot, V(0, -0.02, 0.1), () => `Feet ${(sideGap(rig, mainG) * 100).toFixed(0)} cm apart (normal ${(sideGap(ghost, ghostG) * 100).toFixed(0)} cm): wide base`);
      diff(rig.level.T7, V(0, 0, -0.06), () => `Trunk sways ${lean(lastDofs) >= 0 ? 'right' : 'left'} ${r1(lean(lastDofs))}° (normal ${r1(lean(normDofs))}°); steps uneven`);
      diff(rig.arms[0].fore, V(0, 0, 0.04), () => 'Arms held out for balance');
    }
    if (variant === 'scissor') {
      nameOn(rig.legs[0].thigh, V(0.04, -0.12, 0), 'Hip adductors: spastic (tight)', () => pathology);
      diff(rig.legs[0].foot, V(0.06, -0.02, 0.08), () => (RL() && NL() ? `Right hip adducted ${r1(Math.min(0, RL()!.abd))}° (normal ${r1(Math.min(0, NL()!.abd))}°): the legs cross` : ''));
      diff(rig.legs[0].shank, V(0, 0.02, 0.05), () => (RL() && NL() ? `Right knee bent ${r1(RL()!.knee)}° (normal ${r1(NL()!.knee)}°)` : ''));
      diff(rig.legs[1].foot, V(0, -0.02, 0.1), () => (RL() && NL() ? `Ankle points down ${r1(Math.min(0, RL()!.dorsi))}° (normal ${r1(Math.min(0, NL()!.dorsi))}°): walks on the toes` : ''));
    }
    if (variant === 'crouch') {
      nameOn(rig.legs[0].thigh, V(0, -0.2, -0.06), 'Hamstrings: tight', () => pathology);
      nameOn(rig.legs[0].thigh, V(0, -0.24, 0.07), 'Quadriceps (not drawn): working hard to hold the bent knee', () => pathology);
      diff(rig.legs[0].shank, V(0, 0.02, 0.05), () => (RL() && NL() ? `Right knee bent ${r1(RL()!.knee)}° (normal ${r1(NL()!.knee)}°): never straightens` : ''));
      diff(rig.legs[0].thigh, V(0, -0.12, 0.08), () => (RL() && NL() ? `Right hip bent ${r1(RL()!.flex)}° (normal ${r1(NL()!.flex)}°)` : ''));
      diff(rig.legs[0].foot, V(0, -0.02, 0.1), () => (RL() && NL() ? `Right ankle dorsiflexed ${r1(RL()!.dorsi)}° (normal ${r1(NL()!.dorsi)}°)` : ''));
    }
    if (variant === 'waddling') {
      nameOn(rig.pelvis, V(-0.13, -0.03, -0.02), 'Gluteus medius on both sides (hip abductors): weak', () => pathology);
      diff(rig.pelvis, V(0.12, 0.02, 0.04), () => (lastDofs && normDofs ? `Pelvis drops on the swing side ${r1(lastDofs.obl)}° (normal ${r1(normDofs.obl)}°)` : ''));
      diff(rig.level.T7, V(0, 0, -0.06), () => `Trunk sways over each standing hip ${r1(lean(lastDofs))}° (normal ${r1(lean(normDofs))}°)`);
      diff(rig.level.L3, V(0, 0, -0.06), () => 'More lumbar lordosis');
    }
    const ghostStep = (phi: number) => {
      normDofs = gaitDofs('normal', phi, false);
      applyDofs(ghost, normDofs);
      ghost.root.position.y = 0;
      ghost.root.updateMatrixWorld(true);
      let low = Infinity;
      for (const o of ghostContact) {
        o.getWorldPosition(tmp);
        ghostG.worldToLocal(tmp);
        low = Math.min(low, tmp.y);
      }
      ghost.root.position.y = ghost.floorY - low;
      ghost.root.updateMatrixWorld(true);
    };
    const layout = () => {
      const view = String(controls.view || GAIT_VIEW[variant] || 'front');
      const compare = controls.compare !== false && variant !== 'normal';
      root.rotation.y = view === 'front' ? -Math.PI / 2 : view === 'back' ? Math.PI / 2 : 0;
      // apart across the line of sight: along the line of walking from the side, side by side from the front or back
      const gap = view === 'side' ? V(0, 0, 0.5) : V(0.45, 0, 0);
      mainG.position.copy(compare ? gap.clone().multiplyScalar(view === 'front' ? 1 : -1) : V());
      ghostG.position.copy(gap.clone().multiplyScalar(view === 'front' ? -1 : 1));
      ghostG.visible = compare;
      (ghostName.userData.label as OverlayLabel).text = 'Normal walking, for comparison (see-through)';
      return compare;
    };
    const step = (t: number, first = false) => {
      const compare = layout();
      const phi = fract(t / GAIT_SECONDS);
      curPhi[0] = variant === 'antalgic' && pathology ? antalgicWarp(phi) : phi;
      curPhi[1] = fract(phi + 0.5);
      lastPhi = phi;
      lastDofs = gaitDofs(variant === 'foot-drop-fes' && controls.stim === false ? 'foot-drop' : variant, phi, pathology);
      applyDofs(rig, lastDofs);
      rig.root.position.y = 0;
      rig.root.updateMatrixWorld(true);
      let low = Infinity;
      let lowObj = contact[0];
      for (const o of contact) {
        o.getWorldPosition(tmp);
        mainG.worldToLocal(tmp);
        if (tmp.y < low) {
          low = tmp.y;
          lowObj = o;
        }
      }
      rig.root.position.y = rig.floorY - low;
      rig.root.updateMatrixWorld(true);
      lowObj.getWorldPosition(tmp);
      mainG.worldToLocal(tmp);
      if (!first && lastObj === lowObj) scroll += tmp.z - lastZ;
      lastObj = lowObj;
      lastZ = tmp.z;
      stripes.forEach((s, i) => {
        const z = ((((i * 0.25 + scroll) % span) + span) % span) - span / 2;
        s.position.z = z;
      });
      if (compare || variant !== 'normal') ghostStep(phi);
      ghostName.visible = compare;
      const showDiffs = pathology && variant !== 'normal' && controls.hideAnswer !== true;
      for (const d of diffs) d.o.visible = showDiffs && d.text() !== '';
      for (const n of names) n.o.visible = n.when();
    };
    render = (t) => {
      if (t <= 0) step((phaseCtl / 100) * GAIT_SECONDS, true);
      else step(t, false);
    };
    applyControls = () => {
      phaseCtl = Math.min(100, Math.max(0, Number(controls.phase ?? 0)));
      render(0);
    };
    readoutsFn = () => {
      const side0 = `${phaseName(curPhi[0])} (${isStance(curPhi[0]) ? 'stance' : 'swing'})`;
      const side1 = `${phaseName(curPhi[1])} (${isStance(curPhi[1]) ? 'stance' : 'swing'})`;
      const r: Readout[] = [
        { label: 'Position in the cycle (right heel strike = 0%)', value: `${Math.round(fract(lastPhi) * 100)}%` },
        { label: 'Right leg', value: side0 },
        { label: 'Left leg', value: side1 },
      ];
      const L = lastDofs?.legs[0], N = normDofs?.legs[0];
      const cmp = pathology && variant !== 'normal' && N;
      const pair = (a: number, b?: number) => `${Math.round(a)}°${cmp && b !== undefined ? ` (normal ${Math.round(b)}°)` : ''}`;
      if (L) {
        r.push({ label: 'Right hip flexion', value: pair(L.flex, N?.flex) });
        r.push({ label: 'Right knee flexion', value: pair(L.knee, N?.knee) });
        r.push({ label: 'Right ankle (dorsiflexion +)', value: pair(L.dorsi, N?.dorsi) });
      }
      if (cmp && lastDofs && normDofs) {
        r.push({ label: 'Pelvis sideways (right side down +)', value: pair(lastDofs.obl, normDofs.obl) });
        r.push({ label: 'Trunk lean to the right (+)', value: pair(lean(lastDofs), lean(normDofs)) });
        if (variant === 'hemiplegic' && L) r.push({ label: 'Right hip abduction (circumduction)', value: pair(L.abd, N?.abd) });
        if (variant === 'antalgic') r.push({ label: 'Stance on the painful right leg', value: '45% of the cycle (normal 60%)', tone: 'bad' });
        if (variant === 'parkinsonian') r.push({ label: 'Right hip swing over the cycle', value: `${r1(exc)}° (normal ${r1(excN)}°): short steps`, tone: 'bad' });
        if (variant === 'ataxic') r.push({ label: 'Distance between the heels (side to side)', value: `${(sideGap(rig, mainG) * 100).toFixed(0)} cm (normal ${(sideGap(ghost, ghostG) * 100).toFixed(0)} cm)`, tone: 'bad' });
        if (variant === 'scissor' && L) r.push({ label: 'Right hip adduction (−) or abduction (+)', value: pair(L.abd, N?.abd) });
      }
      if (pathology && variant !== 'normal') r.push({ label: 'Problem shown', value: GAIT_NOTE[variant] ?? '', tone: 'bad' });
      return r;
    };
    step(0, true);
  }

  return {
    object: root,
    labels,
    setPathology: (on) => {
      layerPathology = on;
      const next = layerPathology || problemCtl;
      if (pathology === next) return;
      pathology = next;
      render(0);
    },
    setControls: (v) => {
      controls = v;
      problemCtl = v.problem === true;
      pathology = layerPathology || problemCtl;
      applyControls();
    },
    readouts: () => readoutsFn(),
    animate: (t) => render(t),
  };
}

const GAIT_NOTE: Record<string, string> = {
  trendelenburg: 'Weak right gluteus medius: the pelvis drops on the left in right stance',
  lurch: 'Compensated: the trunk leans over the right hip in right stance',
  'foot-drop': 'Right foot drop: high steppage in swing, foot slap after heel strike',
  'foot-drop-fes': 'Right foot drop with a stimulator: the common fibular nerve is stimulated in swing, so the foot lifts (switch the stimulator off to see the foot drop)',
  hemiplegic: 'Right hemiplegic gait: stiff knee, circumduction, hip hiking, arm held flexed',
  antalgic: 'Painful right hip: short stance and the trunk leans over the painful hip',
  parkinsonian: 'Parkinsonian gait: stooped, short shuffling steps, knees bent, little arm swing (can speed up: festination)',
  ataxic: 'Ataxic (cerebellar) gait: wide base, uneven steps, the trunk sways, arms out for balance',
  scissor: 'Scissor gait: spastic hip adductors make the legs cross; knees bent, on the toes',
  crouch: 'Crouch gait: hips and knees stay bent and the ankles dorsiflexed through stance',
  waddling: 'Waddling gait: both hip abductors weak, so the pelvis drops and the trunk sways side to side',
  'pros-bk': 'Below-knee prosthesis, well aligned: the drawn foot has no active ankle, so the ankle moves much less than normal',
  'pros-ak-circ': 'Above-knee prosthesis swings out round the side (circumduction): too long, or too little knee bend in swing',
  'pros-ak-trunk': 'Above-knee prosthesis: the trunk leans over the prosthesis in stance (abducted socket, weak hip abductors)',
};
