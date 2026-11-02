// Real-bone joints for the convex-concave rule, roll, slide and spin: the shoulder, the hip and the knee.
// The bones are Z-Anatomy meshes (CC BY-SA 4.0), cut to the joint ends; the articular surfaces were fitted to
// the real bone shapes offline (tools/medvr/za_joints.py): spheres for the humeral and femoral heads, the
// socket's direction from the glenoid and acetabular surface points, circles for the posterior femoral
// condyles (the flexion facets) and the edges of the tibial plateaus. Every number on screen is measured on
// these bones as they move; the movement rules are cited in the concept pack.
//
// Ball joints (shoulder, hip): the moving bone turns about the centre of its head. The turn is split into
//   spin            the part about the line from the head centre to the socket (one contact point, turning)
//   roll and slide  the rest: the head would roll a distance R x angle; with a normal slide the same distance
//                   is taken back in the opposite direction, so the head stays centred in the socket.
// "Slide lost" leaves only the roll: the head climbs out of the centre of the socket.
// Knee: flexion about the axis through the centres of the two posterior condyles, with the lateral femoral
// condyle moving back on the tibia (about 15 mm by 120 degrees) while the medial contact stays nearly in place
// (Freeman and Pinskerova 2005). The difference turns the tibia inwards as the knee bends. Either bone can move.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import { buildOverlay, type OverlayLabel } from './overlays';
import type { PlayValues, Readout } from './types';

const D2R = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const V3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const mm = (m: number) => (Math.abs(m * 1000) < 0.05 ? '0' : (m * 1000).toFixed(Math.abs(m) < 0.01 ? 1 : 0));
const deg = (r: number) => Math.round(r / D2R);
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type JointKey = 'shoulder' | 'hip' | 'knee';
export interface JointParams {
  base: string; // folder of the joint files, e.g. /medvr/joints/v1
  joint: JointKey;
}

// ---------- shared pieces ----------

const MOVING = '#f97316'; // orange: the moving surface
const FIXED = '#0ea5e9'; // blue: the fixed surface
const ROLL = '#16a34a';
const SLIDE = '#2563eb';
const LOST = '#dc2626';
const AXIS = '#7c3aed';

function boneMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
}
function cartilageMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x8fb3cf, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.8 });
}
function dot(color: string, r = 0.0016) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  m.renderOrder = 12;
  return m;
}
/** A row of small dots: the points of a surface that have touched the other surface. */
class Trail {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  constructor(color: string, readonly max = 40, r = 0.0009) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }), max);
    this.mesh.renderOrder = 11;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }
  set(points: THREE.Vector3[]) {
    const n = Math.min(this.max, points.length);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m.makeTranslation(points[i].x, points[i].y, points[i].z));
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
function line(color: string, opacity = 0.9) {
  const g = new THREE.BufferGeometry().setFromPoints([V(), V(0, 1, 0)]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  l.renderOrder = 11;
  l.frustumCulled = false;
  return l;
}
function setLine(l: THREE.Line, a: THREE.Vector3, b: THREE.Vector3) {
  const p = l.geometry.getAttribute('position') as THREE.BufferAttribute;
  p.setXYZ(0, a.x, a.y, a.z);
  p.setXYZ(1, b.x, b.y, b.z);
  p.needsUpdate = true;
}
/** An arrow whose direction and text can change; its label sits in the margin like every other label. */
function liveArrow(id: string, color: string, len: number, ghost = false) {
  const o = buildOverlay({ id, kind: 'force', label: '', origin: [0, 0, 0], direction: [0, 1, 0], length: len, color, ghost });
  const info = o.userData.label as OverlayLabel;
  let text = '';
  info.dynamic = () => text;
  return {
    object: o,
    set(at: THREE.Vector3, dir: THREE.Vector3, t: string, show: boolean) {
      o.visible = show && dir.lengthSq() > 1e-12;
      if (!o.visible) return;
      o.position.copy(at);
      o.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
      text = t;
    },
  };
}
/** A label on a fixed point (no arrow). */
function tag(color: string) {
  const o = new THREE.Object3D();
  let text = '';
  o.userData.label = { text: '', color, ghost: false, anchor: V(), dynamic: () => text } as OverlayLabel;
  return {
    object: o,
    set(at: THREE.Vector3, t: string, show: boolean) {
      o.visible = show;
      o.position.copy(at);
      text = t;
    },
  };
}
/** A small ring with an arrowhead: spin about the contact line. */
function spinRing(color: string) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0009, 6, 40, Math.PI * 1.5), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.005, 12), mat);
  head.position.set(0, -0.008, 0);
  head.rotation.z = -Math.PI / 2;
  arc.renderOrder = head.renderOrder = 12;
  g.add(arc, head);
  return g;
}

/** Plain anatomical direction words for a vector (right limb: medial is +X). */
function dirWord(v: THREE.Vector3, medialSign = 1) {
  const c = [
    [Math.abs(v.y), v.y > 0 ? 'up (superiorly)' : 'down (inferiorly)'],
    [Math.abs(v.z), v.z > 0 ? 'forwards (anteriorly)' : 'backwards (posteriorly)'],
    [Math.abs(v.x), v.x * medialSign > 0 ? 'inwards (medially)' : 'outwards (laterally)'],
  ] as [number, string][];
  c.sort((a, b) => b[0] - a[0]);
  return c[0][1];
}
const short = (w: string) => w.replace(/ \(.*\)$/, '');

async function loadJoint(base: string, joint: JointKey) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, info] = await Promise.all([
    loader.loadAsync(`${base}/${joint}.glb`),
    fetch(`${base}/${joint}.json`).then((r) => {
      if (!r.ok) throw new Error(`Missing ${joint}.json`);
      return r.json();
    }),
  ]);
  const parts = new Map<string, THREE.Mesh>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.name && !/^mesh/i.test(o.name) ? o.name : o.parent?.name || o.name).replace(/\.\d+$/, '');
    const m = new THREE.Mesh(o.geometry, /menisc|labrum/.test(name) ? cartilageMaterial() : boneMaterial());
    // the files store quantised positions with a node scale and offset: keep that transform on the mesh
    o.matrixWorld.decompose(m.position, m.quaternion, m.scale);
    m.name = name;
    parts.set(name, m);
  });
  return { parts, info };
}

/** Make the socket (fixed) bone see-through, or solid again. The viewer multiplies by the class opacity. */
function seeThrough(meshes: THREE.Mesh[], on: boolean, amount = 0.32) {
  for (const m of meshes)
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const base = on ? amount : 1;
      mat.userData.baseOpacity = base;
      mat.transparent = true;
      mat.opacity = base;
      mat.depthWrite = base > 0.95;
    }
}

// ---------- ball joints: shoulder and hip ----------

interface BallMotion {
  label: string;
  axis: THREE.Vector3; // unit; a positive angle is the first named movement (abduction, flexion, internal rotation)
  pos: string;
  neg: string;
}

function buildBall(joint: 'shoulder' | 'hip', parts: Map<string, THREE.Mesh>, info: Record<string, any>): BuiltAsset {
  const root = new THREE.Group();
  const R: number = info.head_radius;
  const n = V3(joint === 'shoulder' ? info.glenoid_normal : info.socket_axis).normalize(); // head centre -> socket
  const up = V(0, 1, 0);
  const fixedGroup = new THREE.Group();
  const mover = new THREE.Group(); // pivot: centre of the head (the origin)
  root.add(fixedGroup, mover);
  const movingNames = joint === 'shoulder' ? ['humerus'] : ['femur'];
  const fixedMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (movingNames.includes(name)) mover.add(m);
    else {
      fixedGroup.add(m);
      if (name === 'scapula' || name === 'hip-bone') fixedMeshes.push(m);
    }
  }

  let motions: Record<string, BallMotion>;
  if (joint === 'shoulder') {
    const shaft = V3(info.elbow_centre).multiplyScalar(-1).normalize(); // elbow -> head: up the humerus
    const abd = up.clone().cross(n).normalize(); // perpendicular to the plane of the scapula
    const flex = n.clone().setY(0).normalize().multiplyScalar(-1); // horizontal, in the plane of the scapula
    motions = {
      abduction: { label: 'Abduction (plane of the scapula)', axis: abd, pos: 'abduction', neg: 'adduction' },
      flexion: { label: 'Flexion and extension', axis: flex, pos: 'flexion', neg: 'extension' },
      rotation: { label: 'Internal and external rotation', axis: shaft, pos: 'internal rotation', neg: 'external rotation' },
    };
  } else {
    const mech = V3(info.mechanical_axis).normalize();
    motions = {
      flexion: { label: 'Flexion and extension', axis: V(-1, 0, 0), pos: 'flexion', neg: 'extension' },
      abduction: { label: 'Abduction and adduction', axis: V(0, 0, -1), pos: 'abduction', neg: 'adduction' },
      rotation: { label: 'Internal and external rotation', axis: mech, pos: 'internal rotation', neg: 'external rotation' },
    };
  }

  // the parts drawn on top
  const fit = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshBasicMaterial({ color: 0x14b8a6, wireframe: true, transparent: true, opacity: 0.35, depthTest: false }));
  fit.renderOrder = 9;
  mover.add(fit);
  const movingDot = dot(MOVING);
  const movingTrail = new Trail(MOVING);
  mover.add(movingDot, movingTrail.mesh);
  const fixedDot = dot(FIXED, 0.0019);
  const fixedTrail = new Trail(FIXED);
  fixedGroup.add(fixedDot, fixedTrail.mesh);
  const axisLine = line(AXIS);
  const contactLine = line('#94a3b8', 0.7);
  const ring = spinRing(AXIS);
  root.add(axisLine, contactLine, ring);
  const rollA = liveArrow('roll', ROLL, 0.024);
  const slideA = liveArrow('slide', SLIDE, 0.024);
  const lostA = liveArrow('lost', LOST, 0.024, true);
  const axisTag = tag(AXIS);
  const spinTag = tag(AXIS);
  const warnTag = tag(LOST);
  root.add(rollA.object, slideA.object, lostA.object, axisTag.object, spinTag.object, warnTag.object);
  const labels = [rollA.object, slideA.object, lostA.object, axisTag.object, spinTag.object, warnTag.object];

  // shoulder: the underside of the acromion, for the space above the head
  const acro: THREE.Vector3[] = (info.acromion_points ?? []).map((p: number[]) => V3(p));
  const gapAt = (c: THREE.Vector3) => (acro.length ? Math.min(...acro.map((p) => p.distanceTo(c))) - R : Infinity);
  const glenUp = joint === 'shoulder' ? V3(info.glenoid_up).normalize() : up;
  const rimTowards = (dir: THREE.Vector3) => {
    if (joint !== 'shoulder') return R * (info.socket_cover_deg ?? 90) * D2R; // arc from the socket centre to the rim
    const f = n.clone().cross(glenUp).normalize();
    const s = dir.dot(glenUp), a = dir.dot(f);
    const reach = (s >= 0 ? info.glenoid_superior_mm : info.glenoid_inferior_mm) * Math.abs(s) + (a >= 0 ? info.glenoid_anterior_mm : info.glenoid_posterior_mm) * Math.abs(a);
    return reach / 1000;
  };

  let values: PlayValues = { motion: 'abduction', angle: 0, slide: true, through: true, fit: false };
  let shownAngle = 0; // the angle on screen (the slider, or the moving value while playing)
  let out: Readout[] = [];
  let pathology = false;

  const q = new THREE.Quaternion();
  const qk = new THREE.Quaternion();
  function pose(angleDeg: number) {
    shownAngle = angleDeg;
    const mo = motions[String(values.motion)] ?? Object.values(motions)[0];
    const u = mo.axis;
    const th = angleDeg * D2R;
    q.setFromAxisAngle(u, th);
    const spinPart = u.dot(n); // share of the turn that is spin
    const cross = u.clone().cross(n); // |cross| = share that is roll and slide
    const swing = Math.abs(th) * cross.length();
    const slideV = cross.clone().multiplyScalar(R * th); // movement of the head surface over the socket
    const rollV = slideV.clone().multiplyScalar(-1); // where the head would go if it only rolled
    const lost = values.slide === false || pathology;
    // with the slide lost, the head climbs out of the centre of the socket (stopped by the acromion at the shoulder)
    let t = V();
    let blocked = false;
    if (lost && rollV.lengthSq() > 0) {
      t = rollV.clone();
      if (joint === 'shoulder' && acro.length && gapAt(t) < 0) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 14; i++) {
          const k = (lo + hi) / 2;
          if (gapAt(rollV.clone().multiplyScalar(k)) < 0) hi = k;
          else lo = k;
        }
        t = rollV.clone().multiplyScalar(lo);
        blocked = true;
      }
      if (joint === 'hip' && t.length() > 0.008) {
        t.setLength(0.008); // drawn shortened: the socket and labrum would stop it; the number below is the full roll
        blocked = true;
      }
    }
    mover.quaternion.copy(q);
    mover.position.copy(t);

    // contact: on the socket (fixed bone) and on the head (moving bone)
    const contactFixed = t.clone().add(n.clone().multiplyScalar(R));
    fixedDot.position.copy(contactFixed);
    fixedTrail.set(lost ? Array.from({ length: 24 }, (_, i) => n.clone().multiplyScalar(R).add(t.clone().multiplyScalar(i / 23))) : []);
    const inv = q.clone().invert();
    movingDot.position.copy(n.clone().multiplyScalar(R).applyQuaternion(inv));
    const steps = Math.max(2, Math.min(40, Math.round(Math.abs(angleDeg) / 3)));
    const trail: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      qk.setFromAxisAngle(u, (th * i) / steps).invert();
      trail.push(n.clone().multiplyScalar(R).applyQuaternion(qk));
    }
    movingTrail.set(trail);

    // the axis, the contact line and the spin ring
    setLine(axisLine, u.clone().multiplyScalar(-0.05).add(t), u.clone().multiplyScalar(0.05).add(t));
    setLine(contactLine, t, contactFixed);
    ring.position.copy(contactFixed).add(n.clone().multiplyScalar(0.003));
    ring.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone().multiplyScalar(Math.sign(th * spinPart) || 1));
    const spinShare = Math.abs(spinPart);
    ring.visible = Math.abs(angleDeg) > 2 && spinShare > 0.15 && values.hideAnswer !== true;
    fit.visible = values.fit === true;

    const moving = Math.abs(angleDeg) > 1.5 && values.hideAnswer !== true;
    for (const o of [movingDot, movingTrail.mesh, fixedDot, fixedTrail.mesh, contactLine]) o.visible = values.hideAnswer !== true;
    const rollW = dirWord(rollV), slideW = dirWord(slideV);
    const name = joint === 'shoulder' ? 'humeral head' : 'femoral head';
    rollA.set(contactFixed, rollV, `Roll ${short(rollW)}: ${mm(rollV.length())} mm`, moving && swing > 2 * D2R);
    slideA.set(contactFixed, slideV, `Slide ${short(slideW)}: ${mm(slideV.length())} mm`, moving && swing > 2 * D2R && !lost);
    lostA.set(contactFixed, slideV, 'Slide lost: no glide back', moving && swing > 2 * D2R && lost);
    axisTag.set(u.clone().multiplyScalar(0.05).add(t), `Axis of ${angleDeg >= 0 ? mo.pos : mo.neg}`, moving);
    spinTag.set(ring.position, `Spin ${Math.round(Math.abs(angleDeg) * spinShare)}°`, ring.visible);
    const gap = joint === 'shoulder' ? gapAt(t) : Infinity;
    warnTag.set(
      contactFixed.clone().add(rollV.clone().setLength(0.012)),
      joint === 'shoulder' ? 'The head jams under the acromion' : 'The head levers towards the rim of the socket',
      lost && moving && (blocked || gap < 0.002),
    );

    // numbers
    const r: Readout[] = [];
    r.push({ label: angleDeg >= 0 ? cap(mo.pos) : cap(mo.neg), value: `${Math.abs(Math.round(angleDeg))}°` });
    r.push({ label: 'Axis from the contact line', value: `${Math.round(Math.acos(Math.min(1, spinShare)) / D2R)}° (0° = pure spin, 90° = pure roll and slide)` });
    r.push({ label: 'Spin part / roll-and-slide part', value: `${Math.round(Math.abs(angleDeg) * spinShare)}° / ${deg(swing)}°` });
    r.push({ label: `Roll of the ${name}`, value: moving ? `${mm(rollV.length())} mm ${short(rollW)}` : '0 mm' });
    r.push(lost ? { label: 'Slide', value: 'Lost', tone: 'bad' } : { label: `Slide of the ${name}`, value: moving ? `${mm(slideV.length())} mm ${short(slideW)}` : '0 mm' });
    const stop = blocked ? (joint === 'hip' ? ` (drawn shortened; would be ${mm(rollV.length())} mm)` : ', then stopped by the acromion') : '';
    r.push({ label: 'Centre of the head moved', value: `${mm(t.length())} mm${stop}`, tone: t.length() > 0.001 ? 'bad' : 'ok' });
    r.push({ label: 'Contact point on the socket', value: lost && t.length() > 0.0005 ? `Moved ${mm(t.length())} mm` : 'Stays in place (new head points meet it)' });
    if (joint === 'shoulder') {
      r.push({ label: 'Space under the acromion', value: `${Math.max(0, gap * 1000).toFixed(1)} mm`, tone: gap < 0.0005 ? 'bad' : gap < 0.003 ? 'warn' : 'ok' });
      if (lost && cross.length() > 0.2) {
        const rim = rimTowards(rollV.clone().normalize());
        r.push({ label: 'Rolls past the rim of the glenoid at', value: `about ${Math.round(rim / (R * cross.length()) / D2R)}°`, tone: 'warn' });
      }
    }
    r.push({ label: `Radius of the ${name} (fitted)`, value: `${(R * 1000).toFixed(1)} mm` });
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      seeThrough(fixedMeshes, values.through !== false, joint === 'hip' ? 0.28 : 0.35);
      pose(Number(values.angle) || 0);
    },
    setPathology(on) {
      pathology = on;
      pose(shownAngle);
    },
    animate(t) {
      if (t <= 0) return pose(Number(values.angle) || 0);
      const mo = String(values.motion);
      const top = joint === 'shoulder' ? (mo === 'abduction' ? 90 : mo === 'flexion' ? 90 : 60) : mo === 'flexion' ? 100 : mo === 'abduction' ? 40 : 35;
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      pose(k * top);
    },
    readouts: () => out,
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the knee ----------

function buildKnee(parts: Map<string, THREE.Mesh>, info: Record<string, any>): BuiltAsset {
  const root = new THREE.Group();
  const femurG = new THREE.Group();
  const tibiaG = new THREE.Group();
  const patG = new THREE.Group(); // in the femur's frame
  femurG.add(patG);
  root.add(femurG, tibiaG);
  const femurMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (name === 'femur') {
      femurG.add(m);
      femurMeshes.push(m);
    } else if (name === 'patella') patG.add(m);
    else tibiaG.add(m);
  }
  const axis = V3(info.flexion_axis).normalize(); // points medially
  const med = info.medial_condyle, lat = info.lateral_condyle;
  const cMed = V3(med.centre), cLat = V3(lat.centre);
  const rMed: number = med.radius, rLat: number = lat.radius;
  const sep = cMed.distanceTo(cLat);
  const restMed = V3(info.medial_plateau.contact_rest), restLat = V3(info.lateral_plateau.contact_rest);
  const backMed = restMed.z - info.medial_plateau.posterior_z; // room behind the contact on each plateau
  const backLat = restLat.z - info.lateral_plateau.posterior_z;
  const tub = V3(info.tibial_tuberosity), pole = V3(info.patella_inferior_pole);
  const troch = info.trochlea_centre ? V3(info.trochlea_centre) : V(); // the patella stays on the groove: it turns about its centre
  const tendon = tub.distanceTo(pole);
  const ROLLBACK = 0.015; // lateral condyle, by 120 degrees (Freeman and Pinskerova 2005)

  const dMed = dot(MOVING), dLat = dot(MOVING); // on the femur
  const tMed = dot(FIXED, 0.0019), tLat = dot(FIXED, 0.0019); // on the tibia
  const trMed = new Trail(FIXED), trLat = new Trail(FIXED);
  const fMedTrail = new Trail(MOVING), fLatTrail = new Trail(MOVING);
  femurG.add(dMed, dLat, fMedTrail.mesh, fLatTrail.mesh);
  tibiaG.add(tMed, tLat, trMed.mesh, trLat.mesh);
  const axisLine = line(AXIS);
  femurG.add(axisLine);
  setLine(axisLine, axis.clone().multiplyScalar(-0.05), axis.clone().multiplyScalar(0.05));
  const rollM = liveArrow('roll-m', ROLL, 0.018), slideM = liveArrow('slide-m', SLIDE, 0.018);
  const rollL = liveArrow('roll-l', ROLL, 0.018), slideL = liveArrow('slide-l', SLIDE, 0.018);
  const axisTag = tag(AXIS), warnTag = tag(LOST);
  root.add(rollM.object, slideM.object, rollL.object, slideL.object, axisTag.object, warnTag.object);
  const labels = [rollM.object, slideM.object, rollL.object, slideL.object, axisTag.object, warnTag.object];

  let values: PlayValues = { mover: 'tibia', angle: 0, slide: true, through: true, patella: false };
  let pathology = false;
  let out: Readout[] = [];
  let shownAngle = 0;

  /** The tibia in the femur's frame at a flexion angle. */
  function tibiaPose(th: number, lost: boolean) {
    const k = Math.min(1, Math.max(0, th / (120 * D2R)));
    const dm = lost ? rMed * th : 0; // how far the contact has moved back on each plateau
    const dl = lost ? rLat * th : ROLLBACK * k;
    const m = new THREE.Matrix4();
    // tibia frame: back the tibia off by the contact movement (the femur sits further back on it), then rotate it
    // about its long axis by the difference between the two sides, then flex the whole about the condyle axis.
    const turn = Math.atan2(dl - dm, sep); // tibial internal rotation (lateral side forwards relative to the femur)
    const pivot = cMed.clone();
    const tz = new THREE.Matrix4().makeTranslation(0, 0, dm);
    const rot = new THREE.Matrix4().makeTranslation(pivot.x, 0, pivot.z).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, 0, -pivot.z));
    const flex = new THREE.Matrix4().makeRotationAxis(axis, th);
    m.multiply(flex).multiply(rot).multiply(tz);
    return { m, dm, dl, turn };
  }

  function pose(angleDeg: number) {
    shownAngle = angleDeg;
    const th = Math.max(0, angleDeg) * D2R;
    const lost = values.slide === false || pathology;
    let { m, dm, dl, turn } = tibiaPose(th, lost);
    // with the slide lost the femur rolls off the back of the plateau: stop the drawing 3 mm past the edge
    let offMed = false, offLat = false;
    if (lost) {
      offMed = dm > backMed;
      offLat = dl > backLat;
      if (offMed || offLat) {
        const lim = Math.min((backMed + 0.003) / rMed, (backLat + 0.003) / rLat);
        if (th > lim) ({ m, dm, dl, turn } = tibiaPose(lim, true));
      }
    }
    // patella: keep the patellar tendon its resting length, turning the patella about the condyle axis
    const tubNow = tub.clone().applyMatrix4(m);
    let lo = 0, hi = th * 1.3 + 0.01;
    const f = (a: number) => pole.clone().sub(troch).applyAxisAngle(axis, a).add(troch).distanceTo(tubNow) - tendon;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) > 0) lo = mid;
      else hi = mid;
    }
    const pa = (lo + hi) / 2;
    patG.quaternion.setFromAxisAngle(axis, pa);
    patG.position.copy(troch).sub(troch.clone().applyAxisAngle(axis, pa)); // turn about the groove centre, not the origin

    const femurMoves = values.mover === 'femur';
    if (femurMoves) {
      tibiaG.matrix.identity();
      femurG.matrix.copy(m.clone().invert());
    } else {
      femurG.matrix.identity();
      tibiaG.matrix.copy(m);
    }
    for (const g of [femurG, tibiaG]) {
      g.matrixAutoUpdate = false;
      g.matrixWorldNeedsUpdate = true;
    }
    seeThrough(femurMeshes, values.through === true, 0.35);
    patG.visible = values.patella === true;

    // contact points: on the tibia (moves back by d), and on the femur (the lowest point of each condyle relative to the tibia)
    const tUp = V(0, 1, 0).transformDirection(m);
    const tFwd = V(0, 0, 1).transformDirection(m);
    tMed.position.copy(restMed).add(V(0, 0, -dm));
    tLat.position.copy(restLat).add(V(0, 0, -dl));
    trMed.set(dm > 0.0004 ? Array.from({ length: 16 }, (_, i) => restMed.clone().add(V(0, 0, (-dm * i) / 15))) : []);
    trLat.set(dl > 0.0004 ? Array.from({ length: 16 }, (_, i) => restLat.clone().add(V(0, 0, (-dl * i) / 15))) : []);
    const condPt = (c: THREE.Vector3, r: number, a: number) => c.clone().add(V(0, -1, 0).applyAxisAngle(axis, a).multiplyScalar(r));
    dMed.position.copy(condPt(cMed, rMed, th));
    dLat.position.copy(condPt(cLat, rLat, th));
    const arc = (c: THREE.Vector3, r: number) => Array.from({ length: 24 }, (_, i) => condPt(c, r, (th * i) / 23));
    fMedTrail.set(th > 0.02 ? arc(cMed, rMed) : []);
    fLatTrail.set(th > 0.02 ? arc(cLat, rLat) : []);

    // roll and slide in each compartment (femoral arc r x angle = roll + slide; the roll is the movement on the tibia)
    const arcMed = rMed * th, arcLat = rLat * th;
    const slideMed = Math.max(0, arcMed - dm), slideLat = Math.max(0, arcLat - dl);
    const moving = angleDeg > 1.5 && values.hideAnswer !== true;
    for (const o of [dMed, dLat, tMed, tLat, trMed.mesh, trLat.mesh, fMedTrail.mesh, fLatTrail.mesh]) o.visible = values.hideAnswer !== true;
    // arrows at the tibial contacts, in world space; words for the bone that moves
    const toWorld = (p: THREE.Vector3) => (femurMoves ? p.clone() : p.clone().applyMatrix4(m));
    const back = femurMoves ? V(0, 0, -1) : tFwd.clone().multiplyScalar(-1);
    const fwd = back.clone().multiplyScalar(-1);
    const wMed = toWorld(tMed.position.clone()).add(V(0.004, 0, 0));
    const wLat = toWorld(tLat.position.clone()).add(V(-0.004, 0, 0));
    if (femurMoves) {
      // convex femur on concave tibia: roll back, slide forwards (opposite)
      rollM.set(wMed, back, `Medial: femur rolls back ${mm(dm)} mm`, moving && dm > 0.0005);
      slideM.set(wMed, fwd, `Medial: femur slides forwards ${mm(slideMed)} mm`, moving && !lost && slideMed > 0.0005);
      rollL.set(wLat, back, `Lateral: femur rolls back ${mm(dl)} mm`, moving && dl > 0.0005);
      slideL.set(wLat, fwd, `Lateral: femur slides forwards ${mm(slideLat)} mm`, moving && !lost && slideLat > 0.0005);
    } else {
      // concave tibia on convex femur: roll and slide the same way (back, as the knee bends)
      rollM.set(wMed, back, `Medial: tibia rolls back ${mm(dm)} mm`, moving && dm > 0.0005);
      slideM.set(wMed.clone().add(V(0, -0.005, 0)), back, `Medial: tibia slides back ${mm(slideMed)} mm`, moving && !lost && slideMed > 0.0005);
      rollL.set(wLat, back, `Lateral: tibia rolls back ${mm(dl)} mm`, moving && dl > 0.0005);
      slideL.set(wLat.clone().add(V(0, -0.005, 0)), back, `Lateral: tibia slides back ${mm(slideLat)} mm`, moving && !lost && slideLat > 0.0005);
    }
    const axisW = femurMoves ? axis.clone().multiplyScalar(0.05).applyMatrix4(m.clone().invert()) : axis.clone().multiplyScalar(0.05);
    axisTag.set(axisW, 'Flexion axis (through both condyle centres)', moving);
    warnTag.set(toWorld(offLat ? tLat.position.clone() : tMed.position.clone()).add(V(0, 0.004, -0.006)), 'The femur rolls off the back of the tibia', lost && (offMed || offLat) && values.hideAnswer !== true);
    void tUp;

    const r: Readout[] = [];
    r.push({ label: 'Knee flexion', value: `${Math.round(angleDeg)}°` });
    r.push({ label: 'Bone that moves', value: femurMoves ? 'Femur on a fixed tibia (e.g. squatting)' : 'Tibia on a fixed femur (e.g. kicking)' });
    r.push({ label: 'Medial: contact moved back on the tibia', value: `${mm(dm)} mm`, tone: offMed ? 'bad' : undefined });
    r.push(lost ? { label: 'Medial: roll / slide', value: `${mm(dm)} / lost`, tone: 'bad' } : { label: 'Medial: roll / slide', value: `${mm(dm)} / ${mm(slideMed)} mm` });
    r.push({ label: 'Lateral: contact moved back on the tibia', value: `${mm(dl)} mm`, tone: offLat ? 'bad' : undefined });
    r.push(lost ? { label: 'Lateral: roll / slide', value: `${mm(dl)} / lost`, tone: 'bad' } : { label: 'Lateral: roll / slide', value: `${mm(dl)} / ${mm(slideLat)} mm` });
    if (!lost) r.push({ label: 'Tibia turned inwards (relative to the femur)', value: `${Math.round(turn / D2R)}°` });
    if (lost) {
      r.push({ label: 'Femur rolls off the back of the lateral plateau at', value: `about ${Math.round(backLat / rLat / D2R)}°`, tone: 'warn' });
      r.push({ label: 'and off the medial plateau at', value: `about ${Math.round(backMed / rMed / D2R)}°`, tone: 'warn' });
    }
    r.push({ label: 'Condyle radius (fitted): medial / lateral', value: `${(rMed * 1000).toFixed(1)} / ${(rLat * 1000).toFixed(1)} mm` });
    if (values.patella === true) r.push({ label: 'Patella turned along the groove (simplified)', value: `${Math.round(pa / D2R)}°` });
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      pose(Number(values.angle) || 0);
    },
    setPathology(on) {
      pathology = on;
      pose(shownAngle);
    },
    animate(t) {
      if (t <= 0) return pose(Number(values.angle) || 0);
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      pose(k * 110);
    },
    readouts: () => out,
  };
}

export async function buildJoint(p: JointParams): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(p.base, p.joint);
  return p.joint === 'knee' ? buildKnee(parts, info) : buildBall(p.joint, parts, info);
}
