// Layer 5 physiotherapy overlays, drawn by code from numbers. One overlay definition works on any
// joint: give it an origin, a direction and a magnitude. Labels are HTML (CSS2D) so they stay crisp.

import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { OverlaySpec } from './types';

/** Arrow length in scene units (metres) per newton, clamped so big forces stay on screen. */
export const METRES_PER_NEWTON = 0.004;
const MIN_LEN = 0.06;
const MAX_LEN = 0.35;

export function arrowLength(magnitude = 10) {
  return Math.min(MAX_LEN, Math.max(MIN_LEN, magnitude * METRES_PER_NEWTON));
}

function label(text: string, color: string, ghost = false) {
  const el = document.createElement('div');
  el.className = 'medvr-label';
  el.textContent = text;
  el.style.cssText = ghost
    ? `font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(20,30,34,0.85); border: 1.5px dashed ${color}; padding: 2px 8px; border-radius: 6px; white-space: nowrap; pointer-events: none;`
    : `font: 600 12px system-ui, sans-serif; color: #fff; background: ${color}; padding: 3px 8px; border-radius: 6px; white-space: nowrap; pointer-events: none;`;
  return new CSS2DObject(el);
}

function forceArrow(spec: OverlaySpec, color: THREE.Color, len: number, shaftR = 0.004) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3(...spec.direction).normalize();
  const headLen = Math.min(0.04, len * 0.3);
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: spec.ghost ? 0.45 : 1 });
  const shaftLen = len - headLen;
  if (spec.ghost) {
    // Dashed shaft: a missing force.
    const dash = 0.012;
    for (let y = 0; y < shaftLen - 0.002; y += dash * 2) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, Math.min(dash, shaftLen - y), 10), mat);
      d.position.y = y + Math.min(dash, shaftLen - y) / 2;
      d.renderOrder = 10;
      g.add(d);
    }
  } else {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, shaftLen, 12), mat);
    shaft.position.y = shaftLen / 2;
    shaft.renderOrder = 10;
    g.add(shaft);
  }
  const head = new THREE.Mesh(new THREE.ConeGeometry(shaftR * 3, headLen, 16), mat);
  head.position.y = len - headLen / 2;
  head.renderOrder = 10;
  g.add(head);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.renderOrder = 10;
  return g;
}

function torqueArc(spec: OverlaySpec, color: THREE.Color, radius: number) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.004, 8, 48, Math.PI * 1.5), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 16), mat);
  head.position.set(0, -radius, 0); // end of the 270° arc
  head.rotation.z = -Math.PI / 2;
  g.add(arc, head);
  const axis = new THREE.Vector3(...spec.direction).normalize();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  arc.renderOrder = head.renderOrder = 10;
  return g;
}

/** Build one overlay. The returned group sits at spec.origin. */
export function buildOverlay(spec: OverlaySpec): THREE.Object3D {
  const color = new THREE.Color(spec.color ?? (spec.kind === 'torque' || spec.kind === 'movement' ? '#7c3aed' : '#dc2626'));
  const css = '#' + color.getHexString();
  const root = new THREE.Group();
  root.name = `overlay:${spec.id}`;
  root.position.set(...spec.origin);
  root.userData.when = spec.when ?? 'always';

  let tip = new THREE.Vector3();
  if (spec.kind === 'force' || spec.kind === 'movement') {
    const len = spec.length ?? arrowLength(spec.magnitude);
    // Movement arrows are thicker, so they read as "this part moves" rather than "this force acts".
    root.add(forceArrow(spec, color, len, spec.kind === 'movement' ? 0.006 : 0.004));
    tip = new THREE.Vector3(...spec.direction).normalize().multiplyScalar(len + 0.02);
  } else if (spec.kind === 'torque') {
    const r = Math.min(0.08, 0.03 + (spec.magnitude ?? 5) * 0.004);
    root.add(torqueArc(spec, color, r));
    tip = new THREE.Vector3(r + 0.03, r, 0);
  } else {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 16, 12),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
    );
    dot.renderOrder = 10;
    root.add(dot);
    tip = new THREE.Vector3(0, 0.03, 0);
  }
  const unit = spec.kind === 'torque' ? ' N·m' : ' N';
  const withNumber = spec.magnitude != null && (spec.kind === 'force' || spec.kind === 'torque');
  const text = withNumber ? `${spec.label} · ${spec.magnitude}${unit}` : spec.label;
  const l = label(text, css, spec.ghost);
  l.position.copy(tip);
  if (spec.labelOffset) l.position.add(new THREE.Vector3(...spec.labelOffset));
  root.add(l);
  return root;
}

/** Show or hide overlays according to whether the pathology is on. */
export function applyOverlayVisibility(group: THREE.Object3D, layerOn: boolean, pathology: boolean) {
  for (const child of group.children) {
    const when = child.userData.when as OverlaySpec['when'];
    const show = layerOn && (when === 'always' || (when === 'pathology' && pathology) || (when === 'normal' && !pathology));
    child.visible = show;
    child.traverse((o) => {
      if (o instanceof CSS2DObject) o.element.style.display = show ? '' : 'none';
    });
  }
}
