// Layer 5 physiotherapy overlays, drawn by code from numbers. One overlay definition works on any
// joint: give it an origin, a direction and a magnitude.
//
// Labels are NOT drawn on the model (they would hide muscle and bone). Each overlay records its label text
// and an anchor point; the viewer stacks the labels in the side margins and joins each to its arrow with a
// thin line (see labelLayout.ts).

import * as THREE from 'three';
import type { OverlaySpec } from './types';

/** Arrow length in scene units (metres) per newton, clamped so big forces stay on screen. */
export const METRES_PER_NEWTON = 0.004;
const MIN_LEN = 0.06;
const MAX_LEN = 0.35;

export function arrowLength(magnitude = 10) {
  return Math.min(MAX_LEN, Math.max(MIN_LEN, magnitude * METRES_PER_NEWTON));
}

export interface OverlayLabel {
  text: string;
  color: string; // css colour
  ghost: boolean;
  /** Point (in the overlay's local space) that the label's line points to. */
  anchor: THREE.Vector3;
  /** Text that changes while the model moves (e.g. a distance); read each frame. */
  dynamic?: () => string;
  /** What the label marks: an arrow (the default), a line or angle drawn on the model ('measure'), a point ('tag'),
   *  or the name of a bone, muscle or landmark ('name', drawn white with dark text). The view's key lists arrows and
   *  measures by colour; names are not in the key. */
  kind?: 'arrow' | 'measure' | 'tag' | 'name';
  /** The words for this colour in the key, when they differ from the label without its number. */
  keyText?: string;
}

function arrow(spec: OverlaySpec, color: THREE.Color, len: number, shaftR: number) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3(...spec.direction).normalize();
  const headLen = Math.min(0.03, len * 0.3);
  // Slightly see-through, so anatomy behind an arrow is still visible.
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: spec.ghost ? 0.5 : 0.85 });
  const shaftLen = len - headLen;
  if (spec.ghost) {
    // Dashed shaft: a missing force.
    const dash = 0.01;
    for (let y = 0; y < shaftLen - 0.002; y += dash * 2) {
      const h = Math.min(dash, shaftLen - y);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, h, 10), mat);
      d.position.y = y + h / 2;
      d.renderOrder = 10;
      g.add(d);
    }
  } else {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, shaftLen, 12), mat);
    shaft.position.y = shaftLen / 2;
    shaft.renderOrder = 10;
    g.add(shaft);
  }
  const head = new THREE.Mesh(new THREE.ConeGeometry(shaftR * 2.6, headLen, 16), mat);
  head.position.y = len - headLen / 2;
  head.renderOrder = 10;
  g.add(head);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  return g;
}

function torqueArc(spec: OverlaySpec, color: THREE.Color, radius: number) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.85 });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.003, 8, 48, Math.PI * 1.5), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.024, 16), mat);
  head.position.set(0, -radius, 0); // end of the 270° arc
  head.rotation.z = -Math.PI / 2;
  g.add(arc, head);
  const axis = new THREE.Vector3(...spec.direction).normalize();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  arc.renderOrder = head.renderOrder = 10;
  return g;
}

/** Build one overlay. The returned group sits at spec.origin; its label is in userData.label. */
export function buildOverlay(spec: OverlaySpec): THREE.Object3D {
  const color = new THREE.Color(spec.color ?? (spec.kind === 'torque' || spec.kind === 'movement' ? '#7c3aed' : '#dc2626'));
  const root = new THREE.Group();
  root.name = `overlay:${spec.id}`;
  root.position.set(...spec.origin);
  root.userData.when = spec.when ?? 'always';

  let anchor = new THREE.Vector3();
  if (spec.kind === 'force' || spec.kind === 'movement') {
    const len = spec.length ?? arrowLength(spec.magnitude);
    // Movement arrows are thicker, so they read as "this part moves" rather than "this force acts".
    root.add(arrow(spec, color, len, spec.kind === 'movement' ? 0.0045 : 0.003));
    anchor = new THREE.Vector3(...spec.direction).normalize().multiplyScalar(len * 0.45); // middle of the arrow
  } else if (spec.kind === 'torque') {
    const r = Math.min(0.08, 0.03 + (spec.magnitude ?? 5) * 0.004);
    root.add(torqueArc(spec, color, r));
    anchor = new THREE.Vector3(r, 0, 0);
  } else {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.006, 16, 12),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
    );
    dot.renderOrder = 10;
    root.add(dot);
  }
  const unit = spec.kind === 'torque' ? ' N·m' : ' N';
  const withNumber = spec.magnitude != null && (spec.kind === 'force' || spec.kind === 'torque');
  const label: OverlayLabel = {
    text: withNumber ? `${spec.label} · ${spec.magnitude}${unit}` : spec.label,
    color: '#' + color.getHexString(),
    ghost: Boolean(spec.ghost),
    anchor,
  };
  root.userData.label = label;
  return root;
}

/** Show or hide overlays according to whether the layer is on and whether the pathology is on. */
export function applyOverlayVisibility(group: THREE.Object3D, layerOn: boolean, pathology: boolean) {
  for (const child of group.children) {
    const when = child.userData.when as OverlaySpec['when'];
    child.visible = layerOn && (when === 'always' || (when === 'pathology' && pathology) || (when === 'normal' && !pathology));
  }
}
