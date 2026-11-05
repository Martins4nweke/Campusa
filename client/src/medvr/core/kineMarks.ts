// Marks that put on the model what the notes and numbers talk about (stage 58c), so a student can find each word:
//   nameTag     the name of a bone, muscle or landmark (white label, dark text), joined to a point
//   pointMark   a small dot with its name (an origin, an insertion, a centre of mass)
//   measureLine a dashed line with its length (a moment arm, a lever arm, a distance)
//   angleArc    an arc between two directions with its size (an angle of pull, a joint angle)
//   muscleBand  a muscle drawn as a see-through band between two points, with its name
//   axisMark    a joint axis drawn as a short rod through the joint, with its name
// Every label sits in the side margins like the arrow labels. Names are not in the colour key; measures are.

import * as THREE from 'three';
import type { OverlayLabel } from './overlays';
import { V } from './kineJointParts';

type Kind = NonNullable<OverlayLabel['kind']>;

function labelled(color: string, kind: Kind, keyText?: string) {
  const o = new THREE.Object3D();
  let text = '';
  o.userData.label = { text: '', color, ghost: false, anchor: V(), dynamic: () => text, kind, keyText } as OverlayLabel;
  o.visible = false;
  return { o, setText: (t: string) => (text = t) };
}

/** The name of a structure at a point. Grey border by default. */
export function nameTag(color = '#64748b') {
  const { o, setText } = labelled(color, 'name');
  return {
    object: o,
    set(at: THREE.Vector3, t: string, show = true) {
      o.visible = show && t !== '';
      o.position.copy(at);
      setText(t);
    },
  };
}

/** A small dot with its name (kind 'name'), e.g. "Insertion: radial tuberosity". */
export function pointMark(color = '#0f172a', r = 0.0025) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  m.renderOrder = 13;
  const ring = new THREE.Mesh(new THREE.SphereGeometry(r * 1.6, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.7 }));
  ring.renderOrder = 12;
  g.add(ring, m);
  g.visible = false;
  const { o, setText } = labelled(color, 'name');
  return {
    object: g,
    label: o,
    set(at: THREE.Vector3, t: string, show = true) {
      g.visible = o.visible = show;
      g.position.copy(at);
      o.position.copy(at);
      o.visible = show && t !== '';
      setText(t);
    },
  };
}

/** Put points into a line's geometry. three.js keeps a geometry's buffer size, so a fixed buffer is made large enough
 *  once and only the points in use are drawn (setFromPoints on a live geometry only fills what it already has). */
function putPoints(obj: THREE.Line | THREE.LineSegments, pts: THREE.Vector3[]) {
  let attr = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!attr || attr.count < pts.length) {
    obj.geometry.dispose();
    const g = new THREE.BufferGeometry();
    attr = new THREE.BufferAttribute(new Float32Array(Math.max(pts.length, 64) * 3), 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr);
    obj.geometry = g;
  }
  for (let i = 0; i < pts.length; i++) attr.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
  attr.needsUpdate = true;
  obj.geometry.setDrawRange(0, pts.length);
}

function dashed(color: string, opacity = 0.95) {
  const geo = new THREE.BufferGeometry().setFromPoints([V(), V(0, 1, 0)]);
  const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  l.renderOrder = 12;
  l.frustumCulled = false;
  return l;
}
function setDashes(l: THREE.LineSegments, a: THREE.Vector3, b: THREE.Vector3, dash = 0.004) {
  const pts: THREE.Vector3[] = [];
  const len = a.distanceTo(b);
  const n = Math.max(1, Math.floor(len / (dash * 2)));
  for (let i = 0; i < n; i++) {
    pts.push(a.clone().lerp(b, (i * 2 * dash) / len), a.clone().lerp(b, Math.min(1, (i * 2 + 1) * dash / len)));
  }
  putPoints(l, pts);
}

/** A dashed line from a to b with a label at its middle (kind 'measure'), e.g. "Moment arm 25 mm". Small end ticks. */
export function measureLine(color: string, keyText?: string) {
  const g = new THREE.Group();
  const l = dashed(color);
  const tickMat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
  const t1 = new THREE.Mesh(new THREE.SphereGeometry(0.0015, 10, 8), tickMat);
  const t2 = t1.clone();
  t1.renderOrder = t2.renderOrder = 12;
  g.add(l, t1, t2);
  g.visible = false;
  const { o, setText } = labelled(color, 'measure', keyText);
  return {
    object: g,
    label: o,
    set(a: THREE.Vector3, b: THREE.Vector3, t: string, show = true) {
      g.visible = show && a.distanceToSquared(b) > 1e-8;
      o.visible = g.visible && t !== '';
      if (!g.visible) return;
      setDashes(l, a, b);
      t1.position.copy(a);
      t2.position.copy(b);
      o.position.copy(a).lerp(b, 0.5);
      setText(t);
    },
  };
}

/** An arc at `at` from direction d1 to direction d2 (radius r metres), with its size as a label (kind 'measure'). */
export function angleArc(color: string, keyText?: string) {
  const geo = new THREE.BufferGeometry().setFromPoints([V(), V()]);
  const arc = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95, linewidth: 2 }));
  arc.renderOrder = 13;
  arc.frustumCulled = false;
  arc.visible = false;
  const { o, setText } = labelled(color, 'measure', keyText);
  return {
    object: arc,
    label: o,
    set(at: THREE.Vector3, d1: THREE.Vector3, d2: THREE.Vector3, r: number, t: string, show = true) {
      const a = d1.clone().normalize(), b = d2.clone().normalize();
      const ang = a.angleTo(b);
      arc.visible = show && ang > 1e-3;
      o.visible = arc.visible && t !== '';
      if (!arc.visible) return;
      const axis = a.clone().cross(b);
      if (axis.lengthSq() < 1e-10) axis.set(0, 0, 1);
      axis.normalize();
      const pts: THREE.Vector3[] = [];
      const n = Math.max(6, Math.ceil(ang / 0.05));
      for (let i = 0; i <= n; i++) pts.push(at.clone().addScaledVector(a.clone().applyAxisAngle(axis, (ang * i) / n), r));
      // two short spokes so the arc reads as an angle
      putPoints(arc, [at.clone(), pts[0], ...pts, at.clone()]);
      o.position.copy(at).addScaledVector(a.clone().applyAxisAngle(axis, ang / 2), r);
      setText(t);
    },
  };
}

/** A muscle as a see-through band from a to b (radius r), with its name (kind 'name'). */
export function muscleBand(color = '#b91c1c', r = 0.006) {
  const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.45, roughness: 0.7, depthWrite: false });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 1, 16, 1, true), mat);
  m.renderOrder = 6;
  m.visible = false;
  const { o, setText } = labelled(color, 'name');
  return {
    object: m,
    label: o,
    /** labelAt: 0..1 along the band (0 = a). */
    set(a: THREE.Vector3, b: THREE.Vector3, t: string, show = true, labelAt = 0.6) {
      const len = a.distanceTo(b);
      m.visible = show && len > 1e-4;
      o.visible = m.visible && t !== '';
      if (!m.visible) return;
      m.scale.set(1, len, 1);
      m.position.copy(a).lerp(b, 0.5);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
      o.position.copy(a).lerp(b, labelAt);
      setText(t);
    },
  };
}

/** A joint axis: a short rod through the joint centre along the axis, with its name (kind 'measure', in the key). */
export function axisMark(color = '#7c3aed', keyText = 'Joint axis') {
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 1, 10), mat);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 14, 10), mat);
  rod.renderOrder = cap.renderOrder = 13;
  const g = new THREE.Group();
  g.add(rod, cap);
  g.visible = false;
  const { o, setText } = labelled(color, 'measure', keyText);
  return {
    object: g,
    label: o,
    set(at: THREE.Vector3, dir: THREE.Vector3, len: number, t: string, show = true) {
      g.visible = o.visible = show;
      if (!show) return;
      rod.scale.set(1, len, 1);
      g.position.copy(at);
      rod.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
      o.position.copy(at).addScaledVector(dir.clone().normalize(), len / 2);
      setText(t);
    },
  };
}
