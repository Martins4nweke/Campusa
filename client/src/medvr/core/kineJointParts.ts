// Shared pieces for the real-bone joints (kineJoint.ts, kineKnee.ts, kineJointSet.ts): loading, dots, trails, arrows
// whose labels sit in the side margins, and see-through bones.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildOverlay, type OverlayLabel } from './overlays';

export const D2R = Math.PI / 180;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const V3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
export const mm = (m: number) => (Math.abs(m * 1000) < 0.05 ? '0' : (m * 1000).toFixed(Math.abs(m) < 0.01 ? 1 : 0));
export const deg = (r: number) => Math.round(r / D2R);
export const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type JointKey = 'shoulder' | 'hip' | 'knee';

// ---------- shared pieces ----------

export const MOVING = '#f97316'; // orange: the moving surface
export const FIXED = '#0ea5e9'; // blue: the fixed surface
export const ROLL = '#16a34a';
export const SLIDE = '#2563eb';
export const LOST = '#dc2626';
export const AXIS = '#7c3aed';

export function boneMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
}
export function cartilageMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x8fb3cf, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.8 });
}
export function dot(color: string, r = 0.0016) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  m.renderOrder = 12;
  return m;
}
/** A row of small dots: the points of a surface that have touched the other surface. */
export class Trail {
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
export function line(color: string, opacity = 0.9) {
  const g = new THREE.BufferGeometry().setFromPoints([V(), V(0, 1, 0)]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  l.renderOrder = 11;
  l.frustumCulled = false;
  return l;
}
export function setLine(l: THREE.Line, a: THREE.Vector3, b: THREE.Vector3) {
  const p = l.geometry.getAttribute('position') as THREE.BufferAttribute;
  p.setXYZ(0, a.x, a.y, a.z);
  p.setXYZ(1, b.x, b.y, b.z);
  p.needsUpdate = true;
}
/** An arrow whose direction and text can change; its label sits in the margin like every other label. */
export function liveArrow(id: string, color: string, len: number, ghost = false) {
  const o = buildOverlay({ id, kind: 'force', label: '', origin: [0, 0, 0], direction: [0, 1, 0], length: len, color, ghost });
  const info = o.userData.label as OverlayLabel;
  let text = '';
  info.dynamic = () => text;
  o.visible = false; // hidden until it is set (an arrow never set showed as a blank pill)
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
/** A label on a fixed point (no arrow). kind: 'tag' (a point or note, the default), 'measure' (a line or angle drawn
 *  on the model) or 'name' (a bone, muscle or landmark; white label). */
export function tag(color: string, kind: OverlayLabel['kind'] = 'tag', keyText?: string) {
  const o = new THREE.Object3D();
  let text = '';
  o.userData.label = { text: '', color, ghost: false, anchor: V(), dynamic: () => text, kind, keyText } as OverlayLabel;
  o.visible = false; // hidden until it is given words (an empty label used to show as a blank pill)
  return {
    object: o,
    set(at: THREE.Vector3, t: string, show: boolean) {
      o.visible = show && t !== '';
      o.position.copy(at);
      text = t;
    },
  };
}
/** A small ring with an arrowhead: spin about the contact line. */
export function spinRing(color: string) {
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
export function dirWord(v: THREE.Vector3, medialSign = 1) {
  const c = [
    [Math.abs(v.y), v.y > 0 ? 'up (superiorly)' : 'down (inferiorly)'],
    [Math.abs(v.z), v.z > 0 ? 'forwards (anteriorly)' : 'backwards (posteriorly)'],
    [Math.abs(v.x), v.x * medialSign > 0 ? 'inwards (medially)' : 'outwards (laterally)'],
  ] as [number, string][];
  c.sort((a, b) => b[0] - a[0]);
  return c[0][1];
}
export const short = (w: string) => w.replace(/ \(.*\)$/, '');

export async function loadJoint(base: string, joint: JointKey | 'ankle' | 'lumbar' | 'elbow' | 'hand' | 'spine' | 'limb' | 'foot' | 'jaw') {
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
export function seeThrough(meshes: THREE.Mesh[], on: boolean, amount = 0.32) {
  for (const m of meshes)
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const base = on ? amount : 1;
      mat.userData.baseOpacity = base;
      mat.transparent = true;
      mat.opacity = base;
      mat.depthWrite = base > 0.95;
    }
}


export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** A force arrow whose length follows the force: a shaft and a head of fixed size, drawn from a point along a vector.
 *  Its label (in the side margins) is joined to the middle of the shaft. Used by the forces and stability views. */
export function forceArrow(color: string, radius = 0.003, ghost = false) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: ghost ? 0.55 : 0.95 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 10), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.6, radius * 7, 14), mat);
  shaft.renderOrder = head.renderOrder = 12;
  g.add(shaft, head);
  g.visible = false;
  const lab = new THREE.Object3D();
  let text = '';
  lab.userData.label = { text: '', color, ghost, anchor: V(), dynamic: () => text } as OverlayLabel;
  lab.visible = false;
  return {
    object: g,
    label: lab,
    /** from: the tail; vec: direction and length in metres (the head ends at from + vec). */
    set(from: THREE.Vector3, vec: THREE.Vector3, t: string, show: boolean) {
      const len = vec.length();
      g.visible = show && len > 1e-4;
      lab.visible = g.visible && t !== '';
      if (!g.visible) return;
      const hl = Math.min(radius * 7, len * 0.5);
      const sl = Math.max(1e-4, len - hl);
      shaft.scale.set(1, sl, 1);
      shaft.position.set(0, sl / 2, 0);
      head.scale.setScalar(hl / (radius * 7));
      head.position.set(0, sl + hl / 2, 0);
      g.position.copy(from);
      g.quaternion.setFromUnitVectors(V(0, 1, 0), vec.clone().normalize());
      lab.position.copy(from).addScaledVector(vec, 0.5);
      text = t;
    },
  };
}
