// Roll, slide and spin on joint surfaces (Week 5): a schematic of two joint surfaces seen from the side.
// Not a real joint: a disc, a plate and a cup, with tick marks of equal spacing so the class can see whether
// the same points meet (roll) or not (slide). Illustrative.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import { buildOverlay, type OverlayLabel } from './overlays';

const D2R = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const bone = () => new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.7 });
const tickA = () => new THREE.MeshBasicMaterial({ color: 0xf97316 }); // moving surface
const tickB = () => new THREE.MeshBasicMaterial({ color: 0x38bdf8 }); // fixed surface
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type ArthroMode = 'roll' | 'slide' | 'spin' | 'convex' | 'concave';

function disc(r: number, depth = 0.05) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 64), bone());
  m.rotation.x = Math.PI / 2;
  return m;
}
/** Annular sector (a cup) in the xy plane, opening towards +y at angle 0 (the cup bottom points to -y). */
function cup(rIn: number, thick: number, half: number, depth = 0.05) {
  const s = new THREE.Shape();
  const a0 = -Math.PI / 2 - half, a1 = -Math.PI / 2 + half;
  s.absarc(0, 0, rIn + thick, a0, a1, false);
  s.absarc(0, 0, rIn, a1, a0, true);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, bone());
}
function tick(parent: THREE.Object3D, mat: THREE.Material, r: number, ang: number, len = 0.012) {
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.005, len, 0.056), mat);
  t.position.set(Math.cos(ang) * (r - len / 2 + 0.002), Math.sin(ang) * (r - len / 2 + 0.002), 0);
  t.rotation.z = ang - Math.PI / 2;
  parent.add(t);
}
function bar(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, r = 0.006) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const d = b.clone().sub(a);
  m.scale.y = d.length();
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}

export function buildArthro(p: { mode: ArthroMode }): BuiltAsset {
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let pathology = false;
  let render: (t: number) => void = () => undefined;
  const lab = (text: string, color: string, host: THREE.Object3D, at = V()) => {
    const o = new THREE.Object3D();
    o.position.copy(at);
    host.add(o);
    o.userData.label = { text, color, ghost: false, anchor: V() } as OverlayLabel;
    labels.push(o);
    return o;
  };
  const arrow = (id: string, text: string, color: string, dir: [number, number, number], len = 0.1) => {
    const a = buildOverlay({ id, kind: 'force', label: text, origin: [0, 0, 0], direction: dir, length: len, color });
    root.add(a);
    labels.push(a);
    return a;
  };
  const r = 0.08;
  const stepAng = 30 * D2R;

  if (p.mode === 'roll' || p.mode === 'slide' || p.mode === 'spin') {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.05), bone());
    plate.position.set(0.1, -0.015, 0);
    root.add(plate);
    const mt = tickA(), ft = tickB();
    for (let i = -6; i <= 10; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.056), ft);
      t.position.set(i * r * stepAng, 0.001, 0);
      root.add(t);
    }
    const ball = new THREE.Group();
    ball.add(disc(r));
    for (let i = 0; i < 12; i++) tick(ball, mt, r, i * stepAng - Math.PI / 2); // tick 0 is at the contact point
    const spoke = bar(V(0, 0, 0), V(0, r - 0.01, 0), tickA(), 0.004);
    ball.add(spoke);
    root.add(ball);
    const rollA = arrow('a1', p.mode === 'roll' ? 'Roll: new points of each surface meet, and the arcs are equal' : p.mode === 'slide' ? 'Slide: one point of the moving surface meets many points of the fixed one' : 'Spin: one point of contact; the surface turns about its own axis', '#16a34a', p.mode === 'spin' ? [0, 1, 0] : [1, 0, 0], 0.12);
    void lab;
    render = (t) => {
      const k = t > 0 ? sm(0, 1, (t % 6) / 5) * (1 - sm(5.2, 6, t % 6)) : 0;
      const th = k * (Math.PI * 1.2);
      if (p.mode === 'roll') {
        ball.position.set(th * r, r, 0);
        ball.rotation.z = -th;
      } else if (p.mode === 'slide') {
        ball.position.set(th * r, r, 0);
        ball.rotation.z = 0;
      } else {
        ball.position.set(0, r, 0);
        ball.rotation.z = -th;
      }
      rollA.position.set(ball.position.x, r * 2 + 0.04, 0);
    };
    render(0);
  } else if (p.mode === 'convex') {
    // a convex head turning in a concave socket (e.g. humeral head in the glenoid)
    const R = 0.13;
    const socket = cup(R, 0.03, 80 * D2R);
    socket.position.set(0, R, 0);
    socket.rotation.z = Math.PI; // opens downward: socket above the head, like the glenoid
    root.add(socket);
    const centre = V(0, R, 0);
    const head = new THREE.Group();
    head.add(disc(r));
    const mt = tickA();
    for (let i = 0; i < 12; i++) tick(head, mt, r, i * stepAng);
    const shaft = bar(V(0, 0, 0), V(0, -0.3, 0), bone(), 0.022);
    head.add(shaft);
    root.add(head);
    const rollA = arrow('c1', 'Roll: the head rolls up the socket', '#16a34a', [1, 1, 0], 0.1);
    const slideA = arrow('c2', 'Slide: the head glides the opposite way (down)', '#2563eb', [-1, -0.6, 0], 0.1);
    lab('Convex head on a concave socket: slide is opposite to the bone’s swing', '#0891b2', head, V(-r, 0, 0));
    const lost = lab('Slide lost (tight capsule): the head only rolls, rides up and jams against the roof', '#dc2626', head, V(r, 0, 0));
    render = (t) => {
      const k = t > 0 ? sm(0, 1, (t % 7) / 5) * (1 - sm(6, 7, t % 7)) : pathology ? 0.0 : 0;
      const th = k * 70 * D2R; // the bone swings out
      const alpha = pathology ? (th * r) / (R - r) : 0; // only a roll: the centre of the head climbs
      // socket is above the head: head centre hangs below the socket centre
      head.position.set(centre.x + Math.sin(alpha) * (R - r) * 1, centre.y - Math.cos(alpha) * (R - r), 0);
      head.rotation.z = -th;
      lost.visible = pathology;
      rollA.position.set(head.position.x, head.position.y + r + 0.01, 0);
      slideA.position.set(head.position.x + 0.02, head.position.y - r - 0.01, 0);
    };
    render(0);
  } else {
    // a concave surface moving on a convex one (e.g. tibia on femur)
    const Rf = 0.08, Rc = 0.11;
    const fixedDisc = disc(Rf);
    root.add(fixedDisc);
    const ft = tickB();
    for (let i = 0; i < 12; i++) tick(fixedDisc.parent === root ? root : root, ft, Rf, i * stepAng);
    const mover = new THREE.Group();
    const c = cup(Rc, 0.025, 55 * D2R);
    mover.add(c);
    root.add(mover);
    const shaft = bar(V(0, -Rc - 0.02, 0), V(0, -Rc - 0.34, 0), bone(), 0.022);
    mover.add(shaft);
    const rollA = arrow('d1', 'Roll: the cup rolls forward on the convex surface', '#16a34a', [1, 0, 0], 0.1);
    const slideA = arrow('d2', 'Slide: it glides the same way, in step with the bone', '#2563eb', [1, 0, 0], 0.1);
    const lost = lab('Slide lost: the cup only rolls and the bone cannot follow through its full swing', '#dc2626', mover, V(0.1, -0.2, 0));
    lab('Concave on convex: slide is in the same direction as the bone’s swing', '#0891b2', mover, V(-0.1, -0.2, 0));
    render = (t) => {
      // the cup sits under the fixed disc here (like the tibial plateau seen from below): bone swings by th
      const k = t > 0 ? sm(0, 1, (t % 7) / 5) * (1 - sm(6, 7, t % 7)) : 0;
      const th = k * 60 * D2R;
      const beta = pathology ? th * (Rc / (Rc + Rf)) : th * 0.85;
      // bone hangs below: swinging forward is a rotation about z of -th; contact angle beta around the disc
      const n = V(Math.sin(beta), -Math.cos(beta), 0);
      mover.position.copy(n.clone().multiplyScalar(Rf - Rc)); // the cup wraps the disc: its centre lies on the disc side
      mover.rotation.z = th; // the bone's own swing; the contact point slides along the cup by (beta - th)
      c.rotation.z = 0;
      lost.visible = pathology;
      rollA.position.set(n.x * Rf + 0.1, n.y * Rf - 0.0, 0);
      slideA.position.set(n.x * Rf + 0.1, n.y * Rf - 0.08, 0);
    };
    render(0);
  }
  return { object: root, labels, setPathology: (on) => { pathology = on; render(0); }, animate: (t) => render(t) };
}
