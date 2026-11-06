// Forces on the whole body and stability, on the kinesiology skeleton (atlas bones, core/kineBody.ts) standing on a
// force plate. One pose routine (stance, squat, lean, stoop, a step, the arms) and one centre-of-gravity routine
// (segment masses and centres from Winter 2009) serve every view:
//   newton   Newton's laws on a force plate: weight, ground reaction force (GRF) and acceleration, F = m a
//   grf      the GRF under each foot through the walking cycle (vertical and fore-aft, teaching curves)
//   cog      centre of gravity, line of gravity and base of support: stance, lean in any direction, stooping
//   factors  what makes a body stable: height of the centre of gravity, size of the base, mass, friction
//   cop      centre of pressure on the force plate in quiet standing, against the centre of gravity (sway)
//   balance  static and dynamic balance: quiet standing, functional reach, the ankle, hip and stepping strategies
//   falls    falls in older adults: the lean that the ankle muscles can still recover, young against older
//   aids     walking aids: how a cane, a quad cane, crutches or a frame enlarge the base of support
//   stroke   standing after stroke: weight borne on each leg (two force plates)
// The base of support is the hull of the soles (bones within 3 cm of the floor) and of any aid tips, in the pose.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, gaitDofs, hull, insideHull, loadParts, newDofs, spread, zeroLeg, type ArmDof, type BodyBases, type Rig } from './kineBody';
import { forceArrow, line, setLine, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';
import { bmiOf, bmiWords, bodyOutline } from './kineBuild';

const D2R = Math.PI / 180;
const G = 9.81;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fract = (x: number) => x - Math.floor(x);

type Stance = 'normal' | 'together' | 'wide' | 'tandem' | 'one-leg';
type Aid = 'none' | 'cane' | 'quad' | 'crutches' | 'frame';

interface PoseSpec {
  stance?: Stance;
  squat?: number; // knee flexion, degrees (feet flat)
  leanX?: number; // whole body forward (+) over the ankles, degrees
  leanZ?: number; // whole body to the right (+), degrees
  stoop?: number; // 0..1 hips and trunk flexed (stooped standing)
  kyphosis?: number; // 0..1 older posture: thoracic kyphosis, slight knee flexion
  hipStrategy?: number; // 0..1 hips back and trunk forward
  step?: number; // 0..1 a step forward with the left foot
  reach?: number; // 0..1 functional reach with the right arm (arm at 90°, trunk and ankles lean)
  arms?: [ArmDof, ArmDof];
  rightKnee?: number; // extra right knee flexion (− hyperextension)
  gait?: number; // a phase of normal walking (0..1) instead of standing
  anchorRight?: boolean; // keep the right foot on its spot (not the middle of both)
  trunk?: number; // extra forward lean of the trunk at the hips, degrees (to keep the centre of gravity over the feet)
}

// Teaching tables for the GRF of one foot in walking, in body weights, over its stance (0..1), every 5%
// (shape after Winter 2009 and Perry and Burnfield 2010: two vertical peaks of about 1.1, a trough of about 0.8,
// braking then propulsion of about 0.2).
const FZ = [0, 0.55, 0.95, 1.1, 1.12, 1.02, 0.9, 0.82, 0.79, 0.8, 0.85, 0.93, 1.02, 1.08, 1.06, 0.95, 0.85, 0.62, 0.38, 0.14, 0];
const FY = [0, -0.12, -0.2, -0.19, -0.15, -0.11, -0.08, -0.05, -0.02, 0, 0.03, 0.06, 0.1, 0.15, 0.2, 0.22, 0.2, 0.15, 0.08, 0.03, 0];
const table = (t: number[], s: number) => {
  const x = clamp(s, 0, 1) * (t.length - 1);
  const i = Math.min(t.length - 2, Math.floor(x));
  return t[i] + (t[i + 1] - t[i]) * (x - i);
};

// Quiet-standing sway: amplitudes in millimetres (anteroposterior, mediolateral) for the centre of gravity. Teaching
// values in the range of published posturography (Prieto et al. 1996): eyes closed and foam increase sway; feet
// together increases the side-to-side sway.
const SWAY: Record<string, [number, number, string]> = {
  open: [3, 1.8, 'Eyes open, feet apart'],
  closed: [4.6, 2.6, 'Eyes closed, feet apart'],
  foam: [8.5, 6, 'Standing on foam, eyes closed'],
  together: [3.6, 4.6, 'Eyes open, feet together'],
};
const SWAY_F: [number, number, number][] = [ // amplitude share, frequency (Hz), phase
  [0.62, 0.17, 0.3], [0.3, 0.41, 1.1], [0.14, 0.93, 2.1],
];

export async function buildStability(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const root = new THREE.Group();
  root.add(rig.root);
  const labels: THREE.Object3D[] = [];
  const mode = String(preset.mode || 'cog');
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  // stage 63b: the see-through outline (in the views that have the body build controls) and its BMI
  const outline = bodyOutline(rig);
  outline.setVisible(false);
  root.add(outline.tag.object);
  labels.push(outline.tag.object);
  let tAnim: number | undefined;

  // ---- the floor and the force plates ----
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = rig.floorY - 0.012;
  root.add(floor);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x3b4b54, roughness: 0.6, metalness: 0.2 });
  const twoPlates = mode === 'stroke';
  const plates = (twoPlates ? [-1, 1] : [0]).map((sd) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(twoPlates ? 0.26 : 0.6, 0.01, 0.5), plateMat);
    m.position.set(sd * 0.14, rig.floorY - 0.0055, rig.ankleMid.z + 0.05);
    root.add(m);
    return m;
  });
  const showPlates = ['newton', 'grf', 'cop', 'stroke', 'factors'].includes(mode);
  for (const p of plates) p.visible = showPlates;

  // ---- rest measurements ----
  rig.root.updateMatrixWorld(true);
  const restAnkle = rig.legs.map((L) => (L.foot.userData.at as THREE.Vector3).clone());
  const legLen = rig.legs[0].hipC.y - restAnkle[0].y;
  const ankleX0 = Math.abs(restAnkle[0].x);
  const printLocal = [0, 1].map((i) => rig.prints[i].map((q) => V(q.x, rig.floorY, q.y).sub(restAnkle[i])));
  const asin = (x: number) => Math.asin(clamp(x, -0.95, 0.95)) / D2R;

  // ---- posing ----
  const wp = (o: THREE.Object3D) => o.getWorldPosition(V());
  const lean = (degX: number, degZ: number, pivot: THREE.Vector3) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(degX * D2R, 0, degZ * D2R, 'XYZ'));
    const pos = rig.root.position.clone();
    rig.root.quaternion.copy(q);
    rig.root.position.copy(pivot).add(pos.sub(pivot).applyQuaternion(q));
    for (const L of rig.legs) {
      L.foot.rotation.x -= degX * D2R;
      L.foot.rotation.z -= degZ * D2R;
    }
    rig.root.updateMatrixWorld(true);
  };
  let support: number[] = [0, 1];
  function pose(sp: PoseSpec) {
    rig.root.position.set(0, 0, 0);
    rig.root.quaternion.identity();
    const stance = sp.stance ?? 'normal';
    let d = newDofs();
    support = stance === 'one-leg' ? [0] : [0, 1];
    if (sp.gait !== undefined) {
      d = gaitDofs('normal', sp.gait, false);
    } else {
      d.keepLegsVertical = false;
      const k = (sp.squat ?? 0) + 8 * (sp.kyphosis ?? 0);
      const alpha = 0.55 * k, beta = 0.45 * k; // thigh and shank tilt from vertical (feet flat)
      const st = sp.stoop ?? 0, ky = sp.kyphosis ?? 0, hs = sp.hipStrategy ?? 0, rc = sp.reach ?? 0;
      const tr = sp.trunk ?? 0;
      const tilt = 0.5 * alpha + 16 * st + 6 * ky + 26 * hs + 18 * rc + tr;
      d.tilt = tilt;
      d.trunkTarget = 0.6 * alpha + 22 * st + 26 * ky + 34 * hs + 26 * rc + tr;
      if (st) spread(d.curve, 'T12', 'T1', 8 * st);
      if (ky) spread(d.curve, 'T12', 'T1', 26 * ky);
      const gamma = 7 * hs; // the legs tilt back as the hips go back
      let width = ankleX0;
      if (stance === 'together') width = 0.05;
      if (stance === 'wide') width = ankleX0 + 0.14;
      if (stance === 'tandem') width = 0.014;
      const abd = asin((width - ankleX0) / legLen);
      const tand = stance === 'tandem' ? asin(0.135 / legLen) : 0;
      const stp = 13 * (sp.step ?? 0);
      for (let i = 0; i < 2; i++) {
        const fx = (i === 1 ? 1 : -1) * (tand + stp); // the left leg forwards, the right back
        const a = alpha + gamma + fx, b = beta - gamma;
        const kneeExtra = i === 0 ? (sp.rightKnee ?? 0) : 0;
        d.legs[i] = { ...zeroLeg(), flex: a + tilt, knee: k + kneeExtra, dorsi: b - fx + kneeExtra * 0.5, abd: stance === 'one-leg' ? 0 : abd };
      }
      if (stance === 'one-leg') d.legs[1] = { ...zeroLeg(), flex: 65 + tilt, knee: 80 };
      if (rc) d.arms[0] = { flex: 90 + 6 * rc - tilt * 0.7, abd: 0, elbow: 0 };
      if (sp.arms) d.arms = sp.arms;
    }
    applyDofs(rig, d);
    if (sp.gait === undefined) for (let i = 0; i < 2; i++) rig.legs[i].foot.rotation.z = -rig.legs[i].side * d.legs[i].abd * D2R;
    rig.root.updateMatrixWorld(true);
    // plant: the supporting feet keep their spot, and the lowest contact touches the floor
    if (sp.gait === undefined) {
      const ids = sp.anchorRight || stance === 'one-leg' ? [0] : [0, 1];
      const now = ids.reduce((s, i) => s.add(wp(rig.legs[i].foot)), V()).multiplyScalar(1 / ids.length);
      const want = ids.reduce((s, i) => s.add(restAnkle[i]), V()).multiplyScalar(1 / ids.length);
      if (stance === 'tandem' && !sp.anchorRight) want.z = restAnkle[0].z;
      rig.root.position.x += want.x - now.x;
      rig.root.position.z += want.z - now.z;
    }
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const i of sp.gait === undefined ? support : [0, 1]) for (const o of [rig.legs[i].heel, rig.legs[i].ball, rig.legs[i].tip]) low = Math.min(low, wp(o).y);
    rig.root.position.y += rig.floorY - low;
    rig.root.updateMatrixWorld(true);
    const lx = sp.leanX ?? 0, lz = sp.leanZ ?? 0;
    if (lx || lz) {
      const piv = support.reduce((s, i) => s.add(wp(rig.legs[i].foot)), V()).multiplyScalar(1 / support.length);
      lean(lx, lz, piv);
    }
  }

  // the whole-body centre of gravity (Winter 2009 segment fractions and centres)
  const cog = () => {
    rig.root.updateMatrixWorld(true);
    const mid = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
    const hip = wp(rig.pelvis);
    const shMid = mid(wp(rig.arms[0].arm), wp(rig.arms[1].arm), 0.5);
    const parts: [number, THREE.Vector3][] = [[0.081, mid(wp(rig.level.C7), wp(rig.vertex), 0.5)], [0.497, mid(hip, shMid, 0.5)]];
    for (const i of [0, 1]) {
      const A = rig.arms[i], Lg = rig.legs[i];
      const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
      parts.push([0.028, mid(sh, el, 0.436)], [0.016, mid(el, wr, 0.43)], [0.006, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
      const hp = wp(Lg.thigh), kn = wp(Lg.shank), an = wp(Lg.foot);
      parts.push([0.1, mid(hp, kn, 0.433)], [0.0465, mid(kn, an, 0.433)], [0.0145, mid(wp(Lg.heel), wp(Lg.tip), 0.5)]);
    }
    const g = V();
    for (const [w, q] of parts) g.addScaledVector(q, w);
    // stage 63b: mass above BMI 25 is carried mostly in front of the belly, which moves the centre of gravity forward
    if (values.height !== undefined) {
      const m = Number(values.mass ?? 70), h = Number(values.height) / 100;
      const e = Math.max(0, (m - 25 * h * h) / m);
      if (e > 0) {
        const belly = rig.level.L3.localToWorld(V(0, 0, 0.1 + 0.1 * Math.min(1, (bmiOf(m, h * 100) - 25) / 15)));
        g.multiplyScalar(1 - e).addScaledVector(belly, e);
      }
    }
    return g;
  };
  const footPrint = (i: number) => {
    const f = rig.legs[i].foot;
    f.updateWorldMatrix(true, false);
    return printLocal[i].map((p) => p.clone().applyMatrix4(f.matrixWorld));
  };
  const footCentre = (i: number) => {
    const ps = footPrint(i);
    return ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
  };
  const v2 = (p: THREE.Vector3) => new THREE.Vector2(p.x, p.z);
  /** Distance from p to the hull edge along a direction (x, z); negative when p is outside. */
  function edgeAlong(h: THREE.Vector2[], p: THREE.Vector2, dir: THREE.Vector2) {
    const inside = insideHull(h, p);
    let best = Infinity;
    const dd = inside ? dir : dir.clone().multiplyScalar(-1);
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      const e = b.clone().sub(a);
      const den = dd.x * e.y - dd.y * e.x;
      if (Math.abs(den) < 1e-12) continue;
      const w = a.clone().sub(p);
      const t = (w.x * e.y - w.y * e.x) / den;
      const u = (w.x * dd.y - w.y * dd.x) / den;
      if (t >= 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
    }
    if (!Number.isFinite(best)) return 0;
    return inside ? best : -best;
  }
  function nearestEdge(h: THREE.Vector2[], p: THREE.Vector2) {
    let best = Infinity;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      const ab = b.clone().sub(a);
      const k = clamp(p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()), 0, 1);
      best = Math.min(best, a.clone().addScaledVector(ab, k).distanceTo(p));
    }
    return insideHull(h, p) ? best : -best;
  }
  const area = (h: THREE.Vector2[]) => {
    let s = 0;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  };

  // ---- drawings ----
  const y0 = rig.floorY + 0.003;
  const MAXV = 96;
  const fanGeo = new THREE.BufferGeometry();
  fanGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXV * 9), 3));
  const fan = new THREE.Mesh(fanGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
  fan.frustumCulled = false;
  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MAXV + 1) * 3), 3));
  const rim = new THREE.Line(rimGeo, new THREE.LineBasicMaterial({ color: 0x22d3ee }));
  rim.frustumCulled = false;
  root.add(fan, rim);
  const drawHull = (h: THREE.Vector2[], show: boolean) => {
    fan.visible = rim.visible = show && h.length >= 3;
    if (!fan.visible) return;
    const c = h.reduce((s, q) => s.add(q), new THREE.Vector2()).multiplyScalar(1 / h.length);
    const fp = fanGeo.getAttribute('position') as THREE.BufferAttribute;
    const rp = rimGeo.getAttribute('position') as THREE.BufferAttribute;
    const n = Math.min(MAXV, h.length);
    for (let i = 0; i < n; i++) {
      const a = h[i], b = h[(i + 1) % n];
      fp.setXYZ(i * 3, c.x, y0, c.y);
      fp.setXYZ(i * 3 + 1, a.x, y0, a.y);
      fp.setXYZ(i * 3 + 2, b.x, y0, b.y);
      rp.setXYZ(i, a.x, y0 + 0.001, a.y);
    }
    rp.setXYZ(n, h[0].x, y0 + 0.001, h[0].y);
    fanGeo.setDrawRange(0, n * 3);
    rimGeo.setDrawRange(0, n + 1);
    fp.needsUpdate = rp.needsUpdate = true;
  };
  const flat = (c: number) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true });
  const cogBall = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), flat(0xef4444));
  cogBall.renderOrder = 12;
  const gLine = line('#22c55e', 0.95);
  const gDot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 8), flat(0x22c55e));
  gDot.scale.y = 0.35;
  const copDot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 8), flat(0xf97316));
  copDot.scale.y = 0.35;
  root.add(cogBall, gLine, gDot, copDot);
  const aW = forceArrow('#dc2626', 0.005), aR = forceArrow('#16a34a', 0.005), aNet = forceArrow('#f59e0b', 0.006);
  const aR2 = forceArrow('#0d9488', 0.005), aPush = forceArrow('#7c3aed', 0.006), aFric = forceArrow('#0ea5e9', 0.004);
  const aFloor = forceArrow('#64748b', 0.005, true), aAid = forceArrow('#a855f7', 0.004), aAid2 = forceArrow('#a855f7', 0.004);
  const allArrows = [aW, aR, aNet, aR2, aPush, aFric, aFloor, aAid, aAid2];
  for (const a of allArrows) {
    root.add(a.object, a.label);
    labels.push(a.label);
  }
  const cogTag = tag('#dc2626'), bosTag = tag('#0891b2'), noteTag = tag('#16a34a'), noteBad = tag('#dc2626'), plateTag = tag('#475569'), plateTag2 = tag('#475569');
  /** A note at a point: green when all is well, red when not. */
  const note = (at: THREE.Vector3, text: string, good: boolean, show: boolean) => {
    noteTag.set(at, text, show && good);
    noteBad.set(at, text, show && !good);
  };
  for (const t of [cogTag, bosTag, noteTag, noteBad, plateTag, plateTag2]) {
    root.add(t.object);
    labels.push(t.object);
  }
  // stage 58c: the joints, the centre of pressure and the line of the ground reaction force named on the model
  const kneeMark = pointMark('#334155', 0.006), ankleMark = pointMark('#334155', 0.006), copMark = pointMark('#f97316', 0.007);
  const lineTag = tag('#22c55e', 'measure', 'Line of gravity (green inside the base, red outside)');
  const ankleArm = measureLine('#7c3aed', 'Moment arm of the weight about the ankles (dashed purple)');
  root.add(lineTag.object, ankleArm.object, ankleArm.label);
  labels.push(lineTag.object, ankleArm.label);
  const cogName = nameTag('#dc2626'), quadName = nameTag(), grfLine = measureLine('#16a34a', 'Line of the right ground reaction force (dashed green)');
  for (const m of [kneeMark, ankleMark, copMark]) {
    root.add(m.object, m.label);
    labels.push(m.label);
  }
  root.add(quadName.object, cogName.object, grfLine.object, grfLine.label);
  labels.push(quadName.object, cogName.object, grfLine.label);
  // sway traces on the plate (drawn larger than life)
  const TRACE = 200;
  const mkTrace = (c: string) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACE * 3), 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true }));
    l.renderOrder = 11;
    l.frustumCulled = false;
    root.add(l);
    return l;
  };
  const traceP = mkTrace('#f97316'), traceG = mkTrace('#22c55e');
  // walking aids (simplified tubes)
  const aidMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.4, metalness: 0.6 });
  const tubes: THREE.Mesh[] = [];
  const tube = (i: number, a: THREE.Vector3, b: THREE.Vector3, r = 0.011) => {
    while (tubes.length <= i) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), aidMat);
      root.add(m);
      tubes.push(m);
    }
    const m = tubes[i];
    m.visible = true;
    m.position.copy(a).add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    m.scale.set(r, Math.max(1e-4, dir.length()), r);
    if (dir.lengthSq() > 1e-12) m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  };

  const BWscale = 0.42; // metres of arrow per body weight
  const hideAll = () => {
    for (const a of allArrows) a.set(V(), V(), '', false);
    for (const t of [cogTag, bosTag, noteTag, noteBad, plateTag, plateTag2]) t.set(V(), '', false);
    fan.visible = rim.visible = false;
    traceP.visible = traceG.visible = false;
    copDot.visible = false;
    for (const m of tubes) m.visible = false;
    for (const m of [kneeMark, ankleMark, copMark]) m.set(V(), '', false);
    quadName.set(V(), '', false);
    cogName.set(V(), '', false);
    lineTag.set(V(), '', false);
    ankleArm.set(V(), V(), '', false);
    grfLine.set(V(), V(), '', false);
  };
  /** Mark the centre of gravity, its line and where it meets the floor. */
  const markCog = (g: THREE.Vector3, inside: boolean, show: boolean) => {
    cogBall.visible = gLine.visible = gDot.visible = show;
    // stage 58e: the line of gravity named on the model
    lineTag.set(V(g.x, (g.y + rig.floorY) * 0.5 - 0.15, g.z), inside ? 'Line of gravity (inside the base of support)' : 'Line of gravity (outside the base of support)', show);
    cogBall.position.copy(g);
    setLine(gLine, g, V(g.x, rig.floorY + 0.004, g.z));
    (gLine.material as THREE.LineBasicMaterial).color.set(inside ? '#22c55e' : '#ef4444');
    gDot.position.set(g.x, rig.floorY + 0.004, g.z);
    (gDot.material as THREE.MeshBasicMaterial).color.set(inside ? '#22c55e' : '#ef4444');
  };
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
  const Nn = (n: number) => `${Math.round(n)} N`;

  // aid tips and the arms that hold them
  function aidGeometry(aid: Aid) {
    const tips: THREE.Vector3[] = [];
    const feetTips: THREE.Vector2[] = [];
    if (aid === 'none') return { tips, feetTips };
    const hl = wp(rig.arms[1].hand), hr = wp(rig.arms[0].hand);
    const F = rig.floorY;
    let k = 0;
    if (aid === 'cane' || aid === 'quad') {
      const tip = V(hl.x + 0.07, F, hl.z + 0.1);
      tips.push(tip);
      tube(k++, hl.clone().add(V(0, -0.03, 0.01)), tip.clone().add(V(0, aid === 'quad' ? 0.06 : 0, 0)));
      if (aid === 'quad') {
        const foot = [[-0.06, -0.05], [0.06, -0.05], [0.06, 0.05], [-0.06, 0.05]];
        for (const [dx, dz] of foot) {
          const t = V(tip.x + dx, F, tip.z + dz);
          feetTips.push(v2(t));
          tube(k++, tip.clone().add(V(0, 0.06, 0)), t, 0.007);
        }
      } else feetTips.push(v2(tip));
    } else if (aid === 'crutches') {
      for (const [i, h] of [[0, hr], [1, hl]] as [number, THREE.Vector3][]) {
        const s = i === 0 ? -1 : 1;
        const tip = V(h.x + s * 0.12, F, h.z + 0.16);
        const pit = wp(rig.arms[i].arm).add(V(s * 0.04, -0.07, 0));
        tips.push(tip);
        feetTips.push(v2(tip));
        tube(k++, tip, pit, 0.01);
        tube(k++, h.clone().add(V(-s * 0.04, -0.02, 0)), h.clone().add(V(s * 0.06, -0.02, 0)), 0.008);
      }
    } else {
      const zf = Math.max(hl.z, hr.z) + 0.16, zb = Math.min(hl.z, hr.z) - 0.12, yh = (hl.y + hr.y) / 2 - 0.03;
      for (const s of [-1, 1]) {
        const x = s * 0.27;
        const tf = V(x, F, zf), tb = V(x, F, zb);
        tips.push(tf, tb);
        feetTips.push(v2(tf), v2(tb));
        tube(k++, V(x, yh, zf), tf);
        tube(k++, V(x, yh, zb), tb);
        tube(k++, V(x, yh, zb), V(x, yh, zf));
      }
      tube(k++, V(-0.27, yh, zf), V(0.27, yh, zf));
      tube(k++, V(-0.27, F + 0.25, zf), V(0.27, F + 0.25, zf), 0.008);
    }
    return { tips, feetTips };
  }
  const AID_ARMS: Record<Aid, [ArmDof, ArmDof] | undefined> = {
    none: undefined,
    cane: [{ flex: 0, abd: 0, elbow: 0 }, { flex: 12, abd: 8, elbow: 28 }],
    quad: [{ flex: 0, abd: 0, elbow: 0 }, { flex: 12, abd: 8, elbow: 28 }],
    crutches: [{ flex: 14, abd: 10, elbow: 26 }, { flex: 14, abd: 10, elbow: 26 }],
    frame: [{ flex: 28, abd: 6, elbow: 30 }, { flex: 28, abd: 6, elbow: 30 }],
  };
  const AID_NAME: Record<Aid, string> = { none: 'No aid', cane: 'Walking stick (cane) in the left hand', quad: 'Quadripod (quad) cane in the left hand', crutches: 'Two elbow (axillary-height) crutches', frame: 'Walking frame' };
  const AID_MAX: Record<Aid, number> = { none: 0, cane: 25, quad: 30, crutches: 50, frame: 50 };

  // ======================= the views =======================
  function update() {
    hideAll();
    outline.fromValues(values);
    const hidden = values.hideAnswer === true;
    const show = !hidden;
    const mass = clamp(Number(values.mass ?? 70), 30, 160);
    const W = mass * G;
    const r: Readout[] = [];
    const floorP = (p: THREE.Vector3) => V(p.x, rig.floorY + 0.004, p.z);

    if (mode === 'newton') {
      const law = String(values.law ?? 'second');
      const a = clamp(Number(values.accel ?? 0), -G, 15);
      pose({ squat: Math.abs(a) > 0.2 ? 18 : 0 });
      const g = cog();
      markCog(g, true, show);
      cogName.set(g, 'Centre of mass (the weight acts here)', true);
      const R = Math.max(0, mass * (G + a));
      const net = R - W;
      const cop = floorP(g);
      aW.set(g, V(0, -BWscale, 0), `Weight W = m × g = ${Nn(W)}`, show);
      aR.set(cop, V(0, (R / W) * BWscale, 0), `Ground reaction force R = ${Nn(R)}`, show && R > 1);
      if (Math.abs(net) > 1) aNet.set(g.clone().add(V(0.28, 0, 0)), V(0, (net / W) * BWscale, 0), `Net force R − W = m × a = ${Nn(net)}`, show);
      if (law === 'third') aFloor.set(cop.clone().add(V(0.06, 0, 0)), V(0, -(R / W) * BWscale * 0.6, 0), `The feet push down on the plate with ${Nn(R)} (action); the plate pushes up equally (reaction)`, show && R > 1);
      plateTag.set(plates[0].position.clone().add(V(0.3, 0, 0.2)), `Force plate reads ${Nn(R)}`, show);
      const lawText: Record<string, string> = {
        first: 'First law (inertia): a body stays at rest, or moves at a steady speed, unless a net force acts on it',
        second: 'Second law: net force = mass × acceleration (F = m a); the acceleration is in the direction of the net force',
        third: 'Third law: for every action there is an equal and opposite reaction; the two forces act on different bodies',
      };
      r.push({ label: 'Law', value: lawText[law] ?? lawText.second });
      r.push({ label: `Weight (${Math.round(mass)} kg × 9.81)`, value: Nn(W) });
      r.push({ label: 'Vertical acceleration (up +)', value: `${a.toFixed(1)} m/s²`, tone: Math.abs(a) < 0.05 ? 'ok' : undefined });
      r.push({ label: 'Ground reaction force R = m (g + a)', value: `${Nn(R)} (${(R / W).toFixed(2)} × body weight)`, tone: R > W * 1.05 ? 'warn' : undefined });
      r.push({ label: 'Net force R − W', value: Math.abs(net) < 1 ? '0 N: the forces balance' : `${Nn(net)} ${net > 0 ? 'upwards' : 'downwards'}` });
      r.push({ label: 'What the body does', value: Math.abs(a) < 0.05 ? 'Stays still (or moves at a steady speed): no net force' : a > 0 ? 'Speeds up upwards (pushing off) or slows a fall (landing)' : a <= -G + 0.05 ? 'Free fall: the feet leave the plate, R = 0' : 'Speeds up downwards (dropping into a squat) or slows on the way up' });
    } else if (mode === 'grf') {
      const phase = tAnim !== undefined ? fract(tAnim / 2.2) * 100 : clamp(Number(values.phase ?? 15), 0, 100);
      const phi = phase / 100;
      pose({ gait: phi });
      const g = cog();
      markCog(g, true, false);
      const showAp = values.ap !== false;
      const res: { fz: number; fy: number; cop: THREE.Vector3; stance: boolean }[] = [];
      for (const i of [0, 1]) {
        const ph = fract(phi + (i === 1 ? 0.5 : 0));
        const stance = ph < 0.6;
        const s = ph / 0.6;
        const fz = stance ? table(FZ, s) : 0, fy = stance ? table(FY, s) : 0;
        const Lg = rig.legs[i];
        const h = wp(Lg.heel), b = wp(Lg.ball), t = wp(Lg.tip);
        const c = s < 0.8 ? h.lerp(b, s / 0.8) : b.lerp(t, (s - 0.8) / 0.2);
        const cop = floorP(c);
        res.push({ fz, fy, cop, stance });
        const vec = V(0, fz, showAp ? fy : 0).multiplyScalar(BWscale);
        (i === 0 ? aR : aR2).set(cop, vec, `${i === 0 ? 'Right' : 'Left'} foot ground reaction force (GRF): ${Nn(fz * W)} up${showAp && Math.abs(fy) > 0.02 ? `, ${Nn(Math.abs(fy) * W)} ${fy < 0 ? 'backwards (braking)' : 'forwards (propulsion)'}` : ''}`, show && stance && fz > 0.02);
      }
      // where the right GRF passes the right knee and ankle (sagittal plane)
      const R0 = res[0];
      const F = V(0, R0.fz, showAp ? R0.fy : 0);
      const side = (j: THREE.Vector3) => {
        const dlt = j.clone().sub(R0.cop);
        return dlt.y * F.z - dlt.z * F.y; // x of (j − cop) × F: < 0 when the force passes behind the joint
      };
      const knee = wp(rig.legs[0].shank), ankle = wp(rig.legs[0].foot);
      kneeMark.set(knee, 'Right knee', true);
      ankleMark.set(ankle, 'Right ankle', true);
      if (R0.stance && R0.fz > 0.05) {
        copMark.set(R0.cop, 'Centre of pressure (where the right GRF acts)', show);
        grfLine.set(R0.cop, R0.cop.clone().add(F.clone().normalize().multiplyScalar(0.95)), 'Line of the ground reaction force', show);
        if (side(knee) < 0) quadName.set(wp(rig.legs[0].thigh).lerp(knee, 0.55).add(V(0, 0, 0.06)), 'Quadriceps (front of the thigh) working', show);
      }
      const pts: [number, number][] = [], ptsY: [number, number][] = [];
      for (let x = 0; x <= 100; x += 2) {
        const s = x / 60;
        pts.push([x, x <= 60 ? table(FZ, s) : 0]);
        ptsY.push([x, x <= 60 ? table(FY, s) : 0]);
      }
      r.push({ label: 'Position in the cycle (right heel strike = 0%)', value: `${Math.round(phase)}%` });
      r.push({ label: 'Right foot', value: R0.stance ? `Stance, ${Math.round((phi / 0.6) * 100)}% through` : 'Swing: no ground reaction' });
      r.push({ label: 'Right vertical GRF', value: `${Nn(R0.fz * W)} (${R0.fz.toFixed(2)} × body weight)`, tone: R0.fz > 1.05 ? 'warn' : undefined, curve: {
        title: 'Ground reaction force of the right foot over the walking cycle', x: 'Cycle (%)', y: '× body weight', xMin: 0, xMax: 100, yMin: -0.3, yMax: 1.3,
        series: [{ label: 'Vertical', color: '#16a34a', points: pts }, { label: 'Fore-aft', color: '#0ea5e9', points: ptsY, dashed: true }], at: [phase, R0.fz], marks: [{ x: 60, label: 'toe off' }] } });
      r.push({ label: 'Right fore-aft GRF', value: R0.stance && Math.abs(R0.fy) > 0.01 ? `${Nn(Math.abs(R0.fy) * W)} ${R0.fy < 0 ? 'backwards: braking' : 'forwards: propulsion'}` : 'About 0' });
      r.push({ label: 'Both feet together (vertical)', value: `${((res[0].fz + res[1].fz)).toFixed(2)} × body weight${res[0].stance && res[1].stance ? ' (double support)' : ''}` });
      if (R0.stance && R0.fz > 0.05) {
        const k = side(knee), an = side(ankle);
        r.push({ label: 'Right GRF at the knee', value: k < 0 ? 'Passes behind it: it would flex the knee, so the quadriceps work' : 'Passes in front of it: it extends the knee (little quadriceps work)' });
        r.push({ label: 'Right GRF at the ankle', value: an < 0 ? 'Passes behind it: it would drop the forefoot, so the dorsiflexors control the foot' : 'Passes in front of it: it would dorsiflex the ankle, so the calf muscles work' });
      }
      r.push({ label: 'For comparison (teaching values)', value: 'Standing: 1 × body weight; running: one peak of about 2–3 × body weight' });
    } else if (mode === 'cog' || mode === 'factors' || mode === 'falls' || mode === 'aids' || mode === 'stroke') {
      const stance = (String(values.stance ?? 'normal') as Stance);
      const aid: Aid = mode === 'aids' ? (String(values.aid ?? 'cane') as Aid) : mode === 'stroke' && values.cane === true ? 'quad' : 'none';
      let leanX = 0, leanZ = 0, squat = 0, stoop = 0, ky = 0;
      const dir = String(values.dir ?? 'forward');
      if (mode === 'cog') {
        const l = clamp(Number(values.lean ?? 0), 0, 16);
        if (dir === 'back') leanX = -l;
        else if (dir === 'side') leanZ = l;
        else leanX = l;
        if (values.problem === true) stoop = 1;
      }
      const person = String(values.person ?? 'young');
      if (mode === 'falls') {
        leanX = clamp(Number(values.lean ?? 0), 0, 12);
        if (person === 'stooped') ky = 1;
        else if (person === 'older') ky = 0.35;
      }
      if (mode === 'factors') squat = clamp(Number(values.crouch ?? 0), 0, 100);
      const arms = AID_ARMS[aid];
      const strokeArms: [ArmDof, ArmDof] | undefined = mode === 'stroke' ? [values.arm !== false ? { flex: 12, abd: -4, elbow: 95 } : { flex: 0, abd: 0, elbow: 0 }, aid !== 'none' ? { flex: 12, abd: 8, elbow: 28 } : { flex: 0, abd: 0, elbow: 0 }] : undefined;
      const spec: PoseSpec = { stance: mode === 'stroke' || mode === 'aids' ? 'normal' : stance, leanX, leanZ, squat, stoop, kyphosis: ky, arms: strokeArms ?? arms, rightKnee: mode === 'stroke' && values.knee === true ? -8 : 0 };
      pose(spec);
      if (mode === 'factors' && squat > 0) {
        // crouching: the trunk leans just enough to keep the centre of gravity over the same spot as in standing
        pose({ ...spec, squat: 0 });
        const z0 = cog().z;
        let tr = 0;
        for (let it = 0; it < 4; it++) {
          pose({ ...spec, trunk: tr });
          const z1 = cog().z;
          pose({ ...spec, trunk: tr + 2 });
          const z2 = cog().z;
          const slope = (z2 - z1) / 2;
          if (Math.abs(slope) < 1e-6) break;
          tr = clamp(tr - (z1 - z0) / slope, -30, 40);
        }
        spec.trunk = tr;
        pose(spec);
      }
      // after stroke: shift sideways until the affected (right) leg bears the set share
      let wR = 0.5;
      if (mode === 'stroke') {
        const want = clamp(Number(values.share ?? 35), 15, 60) / 100;
        for (let it = 0; it < 3; it++) {
          const g = cog();
          const xR = footCentre(0).x, xL = footCentre(1).x;
          const target = xL + want * (xR - xL);
          spec.leanZ = (spec.leanZ ?? 0) + Math.atan2(g.x - target, g.y - rig.floorY) / D2R;
          pose(spec);
        }
        const g = cog();
        const xR = footCentre(0).x, xL = footCentre(1).x;
        wR = clamp((xL - g.x) / (xL - xR), 0, 1);
      }
      if (stance === 'one-leg' && mode !== 'stroke' && mode !== 'aids') {
        // stand over the right foot
        for (let it = 0; it < 3; it++) {
          const g = cog();
          const c = footCentre(0);
          spec.leanZ = (spec.leanZ ?? 0) + Math.atan2(g.x - c.x, g.y - rig.floorY) / D2R;
          pose(spec);
        }
      }
      const g = cog();
      const feet = support.flatMap((i) => footPrint(i).map(v2));
      const { tips, feetTips } = aidGeometry(aid);
      const bosFeet = hull(feet);
      const bos = hull([...feet, ...feetTips]);
      const gp = v2(g);
      const inside = insideHull(bos, gp);
      const margin = nearestEdge(bos, gp);
      const h = g.y - rig.floorY;
      drawHull(bos, true);
      markCog(g, inside, show);
      if (mode === 'stroke' || mode === 'aids') cogName.set(g, 'Centre of gravity', true);
      if (mode === 'aids') quadName.set(wp(rig.legs[0].thigh).add(V(-0.12, 0.02, 0)), 'Right hip abductors (a cane in the left hand eases them)', true);
      if (mode === 'cog' || mode === 'falls') {
        const ank = wp(rig.legs[0].foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
        const fa = V(ank.x, rig.floorY + 0.006, ank.z), fg = V(g.x, rig.floorY + 0.006, g.z);
        ankleArm.set(fa, fg, `Moment arm of the weight about the ankles ${cm(fa.distanceTo(fg))}`, show && fa.distanceTo(fg) > 0.01);
      }
      bosTag.set(V(bos[0].x, y0, bos[0].y), aid !== 'none' ? 'Base of support, enlarged by the aid' : 'Base of support: the area within the outer edges of the feet', true);

      if (mode === 'cog') {
        const dv = dir === 'back' ? new THREE.Vector2(0, -1) : dir === 'side' ? new THREE.Vector2(-1, 0) : new THREE.Vector2(0, 1);
        const along = edgeAlong(bos, gp, dv);
        const ankle = support.reduce((s, i) => s.add(wp(rig.legs[i].foot)), V()).multiplyScalar(1 / support.length);
        const arm = dir === 'side' ? g.x - ankle.x : g.z - ankle.z;
        aW.set(g, V(0, -BWscale, 0), 'Body weight (W), acting at the centre of gravity', show);
        aR.set(floorP(g), V(0, BWscale, 0), inside ? 'Ground reaction force (R): equal and opposite to W' : 'R can only act inside the base: W and R now turn the body over', show);
        cogTag.set(g.clone().add(V(0, 0.04, 0)), `Centre of gravity: ${cm(h)} above the floor (${Math.round((h / rig.height) * 100)}% of height)`, show);
        note(floorP(g), inside ? 'Line of gravity inside the base: balanced' : 'Line of gravity outside the base: the body tips over', inside, show);
        const STN: Record<string, string> = { normal: 'Feet apart (normal)', together: 'Feet together', wide: 'Wide stance', tandem: 'Tandem (heel to toe)', 'one-leg': 'One leg (right)' };
        r.push({ label: 'Stance', value: STN[stance] ?? stance });
        r.push({ label: 'Lean', value: `${Math.abs(Math.round(dir === 'side' ? leanZ : leanX))}° ${dir === 'back' ? 'backwards' : dir === 'side' ? 'to the right' : 'forwards'}` });
        r.push({ label: 'Line of gravity', value: inside ? 'Inside the base of support' : 'Outside the base: the body tips', tone: inside ? 'ok' : 'bad' });
        r.push({ label: `Distance to the edge of the base (${dir === 'back' ? 'behind' : dir === 'side' ? 'to the side' : 'in front'})`, value: `${cm(Math.abs(along))} ${along >= 0 ? 'inside' : 'outside'}`, tone: along < 0 ? 'bad' : along < 0.03 ? 'warn' : 'ok' });
        r.push({ label: 'Base of support (measured on the soles)', value: `${Math.round(area(bos) * 1e4)} cm²` });
        r.push({ label: 'Height of the centre of gravity', value: `${cm(h)} (${Math.round((h / rig.height) * 100)}% of height)` });
        r.push({ label: 'Limit of stability this way = tan⁻¹(distance to edge ÷ height)', value: along > 0 ? `${(Math.atan2(along, h) / D2R).toFixed(1)}° more lean` : 'Passed' });
        r.push({ label: `Body weight (${Math.round(mass)} kg)`, value: Nn(W) });
        r.push({ label: 'Torque of body weight about the ankles = W × moment arm', value: `${(W * Math.abs(arm)).toFixed(1)} N·m` });
      } else if (mode === 'factors') {
        const push = clamp(Number(values.push ?? 0), 0, 600);
        const pdir = String(values.pushDir ?? 'forward');
        const floorK: Record<string, [number, string]> = { dry: [0.6, 'Dry floor (rubber sole)'], wet: [0.25, 'Wet tiles'], ice: [0.06, 'Ice'] };
        const [mu, floorName] = floorK[String(values.floor ?? 'dry')] ?? floorK.dry;
        const dv = pdir === 'side' ? new THREE.Vector2(-1, 0) : new THREE.Vector2(0, 1);
        const dEdge = Math.max(0, edgeAlong(bos, gp, dv));
        const sh = wp(rig.level.T4);
        const hp = sh.y - rig.floorY;
        const pTip = (W * dEdge) / Math.max(0.1, hp);
        const pSlide = mu * W;
        const outcome = push <= Math.min(pTip, pSlide) ? 'stays' : pSlide < pTip ? 'slides' : 'tips';
        const pv = pdir === 'side' ? V(-1, 0, 0) : V(0, 0, 1);
        aPush.set(sh.clone().addScaledVector(pv, -0.18 - (push / W) * BWscale), pv.clone().multiplyScalar(Math.max(0.02, (push / W) * BWscale)), `Push ${Nn(push)} at shoulder height`, show && push > 0);
        const fr = Math.min(push, pSlide);
        aFric.set(floorP(g).addScaledVector(pv, 0.05), pv.clone().multiplyScalar(-Math.max(0.02, (fr / W) * BWscale)), `Friction at the feet: up to μ × W = ${Nn(pSlide)}`, show && push > 0);
        aW.set(g, V(0, -BWscale, 0), 'Weight (W)', show);
        cogTag.set(g.clone().add(V(0, 0.04, 0)), `Centre of gravity ${cm(h)} up`, show);
        note(floorP(g), outcome === 'stays' ? 'Stable: the push is resisted' : outcome === 'tips' ? 'The push tips the body over the edge of the base' : 'The feet slide before the body tips', outcome === 'stays', show && push > 0);
        r.push({ label: 'Crouch (knee flexion)', value: `${Math.round(squat)}°` });
        r.push({ label: 'Height of the centre of gravity', value: `${cm(h)}`, tone: h < 0.85 ? 'ok' : undefined });
        r.push({ label: `Distance from the line of gravity to the edge of the base (${pdir === 'side' ? 'sideways' : 'forwards'})`, value: cm(dEdge) });
        r.push({ label: 'Base of support', value: `${Math.round(area(bos) * 1e4)} cm²` });
        r.push({ label: 'Limit of stability = tan⁻¹(distance ÷ height)', value: `${(Math.atan2(dEdge, h) / D2R).toFixed(1)}°` });
        r.push({ label: 'Push that would tip the body = W × distance ÷ push height', value: `${Nn(pTip)} (push at ${cm(hp)})` });
        r.push({ label: `Push that would slide the feet = μ × W (${floorName}, μ ≈ ${mu})`, value: Nn(pSlide) });
        r.push({ label: 'With this push', value: push === 0 ? 'No push' : outcome === 'stays' ? 'Stays upright' : outcome === 'tips' ? 'Tips over' : 'Feet slide', tone: push === 0 || outcome === 'stays' ? 'ok' : 'bad' });
        r.push({ label: 'More stable with', value: 'A lower centre of gravity, a larger base (in the direction of the push), more mass, more friction, and the line of gravity at the centre of the base' });
      } else if (mode === 'falls') {
        const k: Record<string, [number, string]> = { young: [1.3, 'Young adult'], older: [0.85, 'Older adult'], stooped: [0.85, 'Older adult, stooped posture'] };
        const [perKg, name] = k[person] ?? k.young;
        const avail = perKg * mass;
        const ankle = wp(rig.legs[0].foot).add(wp(rig.legs[1].foot)).multiplyScalar(0.5);
        const arm = g.z - ankle.z;
        const need = W * Math.max(0, arm);
        const front = edgeAlong(bos, gp, new THREE.Vector2(0, 1));
        const ok = need <= avail && inside;
        aW.set(g, V(0, -BWscale, 0), `Weight ${Nn(W)}`, show);
        note(floorP(g), !inside ? 'Outside the base: only a step can save the fall' : ok ? 'The calf muscles can still pull the body back' : 'Beyond what the ankle muscles can recover quickly: a step is needed', ok, show);
        cogTag.set(g.clone().add(V(0, 0.04, 0)), `Centre of gravity ${cm(Math.max(0, arm))} in front of the ankles`, show);
        // torque needed against lean, for this posture, and the available torques
        const pts: [number, number][] = [];
        const save = { ...spec };
        let limit = 12;
        for (let a = 0; a <= 12; a += 1) {
          pose({ ...save, leanX: a });
          const gg = cog();
          const t = W * Math.max(0, gg.z - ankle.z);
          pts.push([a, t]);
          if (t > avail && limit === 12) limit = Math.max(0, a - 1);
        }
        pose(spec);
        cog();
        const yMax = Math.max(1.4 * mass, ...pts.map((p) => p[1])) * 1.1;
        r.push({ label: 'Person', value: name });
        r.push({ label: 'Forward lean', value: `${Math.round(leanX)}°` });
        r.push({ label: 'Torque needed at the ankles = W × distance in front', value: `${need.toFixed(0)} N·m`, tone: ok ? 'ok' : 'bad', curve: {
          title: 'Ankle torque needed to hold the lean, against the torque the calf muscles can give quickly', x: 'Forward lean (°)', y: 'Torque (N·m)', xMin: 0, xMax: 12, yMin: 0, yMax,
          series: [{ label: 'Needed', color: '#dc2626', points: pts }, { label: 'Young adult', color: '#16a34a', points: [[0, 1.3 * mass], [12, 1.3 * mass]], dashed: true }, { label: 'Older adult', color: '#f59e0b', points: [[0, 0.85 * mass], [12, 0.85 * mass]], dashed: true }],
          at: [leanX, need] } });
        r.push({ label: 'Torque the calf muscles can give quickly (teaching value)', value: `${avail.toFixed(0)} N·m (${perKg} N·m per kg)` });
        r.push({ label: 'Largest lean the ankles can recover', value: `About ${limit}°` });
        r.push({ label: 'Distance from the line of gravity to the toes', value: front > 0 ? cm(front) : 'Past the toes', tone: front < 0.03 ? 'bad' : front < 0.06 ? 'warn' : 'ok' });
        r.push({ label: 'Why older adults fall more', value: 'Weaker and slower muscles (torque builds more slowly), a stooped posture that moves the centre of gravity forwards, slower steps, poorer vision and sensation, several medicines, and fear of falling' });
      } else if (mode === 'aids') {
        const share = clamp(Number(values.share ?? 20), 0, 50) / 100;
        const maxS = AID_MAX[aid] / 100;
        const w = aid === 'none' ? 0 : Math.min(share, maxS);
        const legLoad = W * (1 - w);
        // the legs' centre of pressure: the total moment of W must equal that of the legs and the aid together
        const tipC = tips.length ? tips.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / tips.length) : floorP(g);
        const legCop = w < 1 ? floorP(g).sub(tipC.clone().multiplyScalar(w)).multiplyScalar(1 / (1 - w)) : floorP(g);
        aW.set(g, V(0, -BWscale, 0), `Weight ${Nn(W)}`, show);
        aR.set(floorP(legCop), V(0, BWscale * (1 - w), 0), `Through the legs: ${Nn(legLoad)}`, show);
        if (w > 0) {
          const per = (W * w) / tips.length;
          aAid.set(tips[0], V(0, (per / W) * BWscale * tips.length * (tips.length > 1 ? 0.5 : 1), 0), `Through the aid: ${Nn(W * w)}`, show);
          if (tips.length > 1) aAid2.set(tips[tips.length - 1], V(0, (per / W) * BWscale * tips.length * 0.5, 0), '', show);
        }
        const a0 = area(bosFeet), a1 = area(bos);
        r.push({ label: 'Aid', value: AID_NAME[aid] });
        r.push({ label: 'Base of support without / with the aid', value: `${Math.round(a0 * 1e4)} / ${Math.round(a1 * 1e4)} cm² (${(a1 / a0).toFixed(1)} ×)` });
        r.push({ label: 'Distance from the line of gravity to the nearest edge', value: cm(margin), tone: margin > 0.08 ? 'ok' : 'warn' });
        r.push({ label: 'Weight through the aid', value: aid === 'none' ? 'None' : `${Nn(W * w)} (${Math.round(w * 100)}% of body weight)${share > maxS ? `: about ${AID_AMX(aid)} is the most this aid takes` : ''}`, tone: share > maxS && aid !== 'none' ? 'warn' : undefined });
        r.push({ label: 'Weight through the legs', value: `${Nn(legLoad)} (${Math.round((1 - w) * 100)}%)` });
        r.push({ label: 'Most stable to least', value: 'Walking frame, crutches, quad cane, walking stick' });
        r.push({ label: 'Holding a stick', value: 'In the hand opposite the weak or painful leg, moved forwards with that leg' });
      } else {
        // stroke
        const xR = footCentre(0), xL = footCentre(1);
        const wAid = aid !== 'none' ? 0.1 : 0;
        const legsW = W * (1 - wAid);
        const loadR = legsW * wR, loadL = legsW * (1 - wR);
        aR.set(floorP(xR), V(0, BWscale * wR, 0), `Right (affected) leg: ${Nn(loadR)}`, show);
        aR2.set(floorP(xL), V(0, BWscale * (1 - wR), 0), `Left leg: ${Nn(loadL)}`, show);
        aW.set(g, V(0, -BWscale, 0), `Weight ${Nn(W)}`, show);
        if (aid !== 'none' && tips.length) aAid.set(tips[0], V(0, BWscale * 0.2, 0), `Quad cane: ${Nn(W * wAid)}`, show);
        plateTag.set(plates[0].position.clone().add(V(-0.1, 0, 0.22)), `Plate under the right foot: ${Nn(loadR)}`, show);
        plateTag2.set(plates[1].position.clone().add(V(0.1, 0, 0.22)), `Plate under the left foot: ${Nn(loadL)}`, show);
        const shift = g.x - (xR.x + xL.x) / 2;
        const toLeft = edgeAlong(bos, gp, new THREE.Vector2(1, 0)), toRight = edgeAlong(bos, gp, new THREE.Vector2(-1, 0));
        r.push({ label: 'Weight on the right (affected) leg', value: `${Math.round(wR * 100)}% (${Nn(loadR)})`, tone: wR < 0.4 ? 'warn' : 'ok' });
        r.push({ label: 'Weight on the left leg', value: `${Math.round((1 - wR) * 100)}% (${Nn(loadL)})` });
        r.push({ label: 'Asymmetry (difference between the legs)', value: `${Math.abs(Math.round((1 - 2 * wR) * 100))}% of the weight on the legs` });
        r.push({ label: 'Centre of gravity shifted', value: `${cm(Math.abs(shift))} towards the ${shift > 0 ? 'left (stronger)' : 'right (affected)'} side` });
        r.push({ label: 'Room to the side edges of the base (left / right)', value: `${cm(Math.max(0, toLeft))} / ${cm(Math.max(0, toRight))}`, tone: Math.min(toLeft, toRight) < 0.04 ? 'warn' : undefined });
        if (values.knee === true) r.push({ label: 'Affected knee', value: 'Held in hyperextension (locked back) to bear weight', tone: 'warn' });
        r.push({ label: 'Training aims', value: 'More, and more even, weight on the affected leg; less sway; weight shifts in every direction (force plate or mirror feedback)' });
      }
    } else if (mode === 'cop') {
      const cond = String(values.cond ?? 'open');
      const [ap0, ml0, cname] = SWAY[cond] ?? SWAY.open;
      // stage 63c: healthy older adults sway about 1.5 times as much (Prieto et al. 1996; Era et al. 2006; teaching value)
      const older = values.age === 'older';
      const ap = ap0 * (older ? 1.5 : 1), ml = ml0 * (older ? 1.6 : 1);
      const t = tAnim !== undefined ? tAnim % 30 : clamp(Number(values.time ?? 10), 0, 30);
      pose({ stance: cond === 'together' ? 'together' : 'normal', kyphosis: older ? 0.35 : 0 });
      const g0 = cog();
      const h = g0.y - rig.floorY;
      // centre of gravity (x side, z forwards) and centre of pressure: p − x = −(h/g)·ẍ for an inverted pendulum
      const at = (tt: number) => {
        let gz = 0, gx = 0, pz = 0, px = 0;
        SWAY_F.forEach(([a, f, ph], i) => {
          const w = 2 * Math.PI * f;
          const k = 1 + (h * w * w) / G;
          const sz = Math.sin(w * tt + ph), sx = Math.sin(w * 1.13 * tt + ph * 1.7 + i);
          gz += ap * a * sz;
          pz += ap * a * k * sz;
          const kx = 1 + (h * (w * 1.13) ** 2) / G;
          gx += ml * a * sx;
          px += ml * a * kx * sx;
        });
        return { gz: gz / 1000, gx: gx / 1000, pz: pz / 1000, px: px / 1000 };
      };
      const now = at(t);
      pose({ stance: cond === 'together' ? 'together' : 'normal', kyphosis: older ? 0.35 : 0, leanX: Math.atan2(now.gz, h) / D2R, leanZ: -Math.atan2(now.gx, h) / D2R });
      const g = cog();
      const feet = support.flatMap((i) => footPrint(i).map(v2));
      const bos = hull(feet);
      drawHull(bos, true);
      markCog(g, true, show);
      const mag = 8; // traces drawn 8 times larger, about the starting point
      const c0 = V(g0.x, rig.floorY + 0.006, g0.z);
      const setTrace = (l: THREE.Line, pick: (s: ReturnType<typeof at>) => [number, number]) => {
        const p = l.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < TRACE; i++) {
          const tt = Math.max(0, t - 10 + (10 * i) / (TRACE - 1));
          const [x, z] = pick(at(tt));
          p.setXYZ(i, c0.x + x * mag, c0.y, c0.z + z * mag);
        }
        p.needsUpdate = true;
        l.visible = show;
      };
      setTrace(traceP, (s) => [s.px, s.pz]);
      setTrace(traceG, (s) => [s.gx, s.gz]);
      copDot.visible = show;
      copDot.position.set(c0.x + now.px * mag, c0.y + 0.002, c0.z + now.pz * mag);
      gDot.position.set(c0.x + now.gx * mag, c0.y + 0.002, c0.z + now.gz * mag);
      aR.set(V(g0.x + now.px, rig.floorY + 0.004, g0.z + now.pz), V(0, BWscale, 0), 'Ground reaction force at the centre of pressure', show);
      aW.set(g, V(0, -BWscale, 0), 'Weight at the centre of gravity', show);
      plateTag.set(c0.clone().add(V(0.22, 0, 0.15)), 'Force plate: orange = centre of pressure, green = centre of gravity (paths drawn 8 × larger)', show);
      // path length and ranges over 30 s
      let path = 0, zmin = Infinity, zmax = -Infinity, xmin = Infinity, xmax = -Infinity, prev = at(0);
      const ptsP: [number, number][] = [], ptsG: [number, number][] = [];
      for (let i = 1; i <= 600; i++) {
        const s = at(i * 0.05);
        path += Math.hypot(s.px - prev.px, s.pz - prev.pz);
        zmin = Math.min(zmin, s.pz);
        zmax = Math.max(zmax, s.pz);
        xmin = Math.min(xmin, s.px);
        xmax = Math.max(xmax, s.px);
        prev = s;
      }
      for (let i = 0; i <= 80; i++) {
        const tt = Math.max(0, t - 10) + (10 * i) / 80;
        const s = at(tt);
        ptsP.push([tt, s.pz * 1000]);
        ptsG.push([tt, s.gz * 1000]);
      }
      const open = SWAY.open;
      const ratio = (ap * 1.0 + ml * 0.4) / (open[0] + open[1] * 0.4);
      const ratioSame = (ap0 * 1.0 + ml0 * 0.4) / (open[0] + open[1] * 0.4);
      const yM = Math.max(6, ap * 1.9);
      r.push({ label: 'Condition', value: `${cname}${older ? '; older adult (about 70 years)' : ''}` });
      r.push({ label: 'Centre of pressure: forwards / to the left', value: `${(now.pz * 1000).toFixed(1)} / ${(now.px * 1000).toFixed(1)} mm` });
      r.push({ label: 'Centre of gravity: forwards / to the left', value: `${(now.gz * 1000).toFixed(1)} / ${(now.gx * 1000).toFixed(1)} mm`, curve: {
        title: 'Forward-backward position of the centre of pressure and of the centre of gravity over 10 seconds', x: 'Time (s)', y: 'Forwards (mm)', xMin: Math.max(0, t - 10), xMax: Math.max(10, t), yMin: -yM, yMax: yM,
        series: [{ label: 'Centre of pressure', color: '#f97316', points: ptsP }, { label: 'Centre of gravity', color: '#16a34a', points: ptsG }], at: [t, now.pz * 1000] } });
      r.push({ label: 'Sway range of the centre of pressure (forwards-backwards / side to side)', value: `${((zmax - zmin) * 1000).toFixed(0)} / ${((xmax - xmin) * 1000).toFixed(0)} mm` });
      r.push({ label: 'Path length of the centre of pressure in 30 s', value: `${(path * 1000).toFixed(0)} mm` });
      if (cond !== 'open' || older) r.push({ label: older ? 'Compared with a young adult, eyes open, feet apart' : 'Compared with eyes open, feet apart', value: `About ${ratio.toFixed(1)} × the sway${older && cond !== 'open' ? ` (the condition alone: ${ratioSame.toFixed(1)} ×)` : ''}` });
      if (older) r.push({ label: 'Why sway grows with age', value: 'Slower reactions, less sensation from the feet and joints, weaker ankle muscles and changes in the inner ear; older adults also rely more on vision, so closing the eyes or standing on foam adds more sway (Era et al. 2006)', tone: 'warn' });
      r.push({ label: 'Why the centre of pressure moves more', value: 'It moves past the centre of gravity and back to push it back towards the middle (the body as an inverted pendulum over the ankles)' });
    } else {
      // static and dynamic balance
      const task = String(values.task ?? 'reach');
      const u = clamp(Number(values.amount ?? 0), 0, 100) / 100;
      let spec: PoseSpec = {};
      let strategy = '';
      if (task === 'reach') spec = { reach: Math.max(0.0001, u), leanX: Number(values.reachLean ?? 3) * u };
      if (task === 'push') {
        if (u <= 0.35) {
          strategy = 'ankle';
          spec = { leanX: 9 * (u / 0.35) };
        } else if (u <= 0.7) {
          strategy = 'hip';
          spec = { leanX: 9 * (1 - (u - 0.35) / 0.35) * 0.4, hipStrategy: (u - 0.35) / 0.35 };
        } else {
          strategy = 'step';
          spec = { step: Math.min(1, (u - 0.7) / 0.2), anchorRight: true, leanX: 4 };
        }
      }
      if (task === 'still') spec = {};
      pose(spec);
      // the arm at 90° before any reach, to measure the reach distance
      let reach = 0;
      if (task === 'reach') {
        const fing = () => {
          const hnd = wp(rig.arms[0].hand), el = wp(rig.arms[0].fore);
          return hnd.add(hnd.clone().sub(el).normalize().multiplyScalar(0.18)); // fingertips beyond the wrist
        };
        const now = fing();
        pose({ reach: 0.0001, leanX: 0 });
        const start = fing();
        pose(spec);
        reach = now.z - start.z;
      }
      const g = cog();
      const feet = support.flatMap((i) => footPrint(i).map(v2));
      const bos = hull(feet);
      const gp = v2(g);
      const inside = insideHull(bos, gp);
      const front = edgeAlong(bos, gp, new THREE.Vector2(0, 1));
      drawHull(bos, true);
      markCog(g, inside, show);
      aW.set(g, V(0, -BWscale, 0), 'Weight at the centre of gravity', show);
      if (task === 'push' && u > 0) aPush.set(wp(rig.level.T8).add(V(0, 0, -0.32)), V(0, 0, 0.2), 'Push from behind', show);
      const STRAT: Record<string, string> = {
        ankle: 'Ankle strategy: the body sways as one piece about the ankles; the calf muscles (then hamstrings and back extensors) pull it back',
        hip: 'Hip strategy: the hips move back and the trunk forwards, keeping the centre of gravity over the feet (abdominals and quadriceps lead)',
        step: 'Stepping strategy: the centre of gravity would leave the base, so a step makes a new base under it',
      };
      if (strategy) noteTag.set(floorP(g).add(V(0, 0, 0.1)), STRAT[strategy], show);
      r.push({ label: 'Task', value: task === 'still' ? 'Quiet standing: static balance (a fixed base, the centre of gravity held over it)' : task === 'reach' ? 'Functional reach: dynamic balance (the centre of gravity moves, the base stays)' : 'Pushed from behind: reactive balance' });
      r.push({ label: 'Line of gravity', value: inside ? 'Inside the base of support' : 'Outside: a step is needed', tone: inside ? 'ok' : 'bad' });
      r.push({ label: 'Distance to the front edge of the base', value: front > 0 ? cm(front) : 'Passed', tone: front < 0.03 ? 'bad' : front < 0.06 ? 'warn' : 'ok' });
      if (task === 'reach') {
        r.push({ label: 'Reach (fingertips, from the arm at 90°)', value: cm(Math.max(0, reach)), tone: reach < 0.15 ? 'warn' : 'ok' });
        r.push({ label: 'Functional reach test', value: 'Reach forwards as far as possible without a step; under about 15 cm suggests a higher risk of falls in older adults' });
      }
      if (task === 'push') r.push({ label: 'Strategy', value: strategy ? STRAT[strategy] : 'No push' });
      r.push({ label: 'Static balance', value: 'Holding a position on a fixed base' });
      r.push({ label: 'Dynamic balance', value: 'Controlling the centre of gravity while it, or the base, moves' });
    }
    if (values.height !== undefined) {
      const m = Number(values.mass ?? 70), hh = Number(values.height);
      const b = bmiOf(m, hh);
      outline.updateTag();
      r.push({ label: 'Body build', value: `${Math.round(hh)} cm, ${Math.round(m)} kg: BMI ${b.toFixed(1)} (${bmiWords(b)})${b > 25 ? '. The extra mass sits mostly in front of the belly, so the centre of gravity moves forward and the margin of stability shrinks' : ''}` });
    }
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t <= 0 ? undefined : mode === 'grf' ? t : mode === 'cop' ? t : undefined;
      if (t > 0 && mode !== 'grf' && mode !== 'cop') {
        // run the main slider out and back
        const k = smooth(0, 3, t % 7) * (1 - smooth(4, 7, t % 7));
        const key = mode === 'newton' ? 'accel' : mode === 'factors' ? 'crouch' : mode === 'aids' || mode === 'stroke' ? 'share' : mode === 'balance' ? 'amount' : 'lean';
        const max: Record<string, number> = { accel: 6, crouch: 90, share: mode === 'stroke' ? 50 : 40, amount: 100, lean: mode === 'falls' ? 12 : 16 };
        const saved = values[key];
        values[key] = (max[key] ?? 10) * k;
        update();
        values[key] = saved;
        return;
      }
      update();
    },
    readouts: () => out,
  };
}

const AID_AMX = (aid: Aid) => ({ none: '0%', cane: '25%', quad: '30%', crutches: '50%', frame: '50%' })[aid];
