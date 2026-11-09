// Children's conditions on the atlas skeleton (stage 76): Z-Anatomy bones posed through the kineBody.ts rig and
// scaled to a child's proportions (childShape below).
//   mode 'cp'      cerebral palsy types: spastic hemiplegia, diplegia and quadriplegia, dyskinetic and ataxic. The
//                  limbs affected are coloured; the walking types walk beside a see-through typically developing child.
//   mode 'gmfcs'   GMFCS levels I to V in five age bands: what a child at each level does, posed on the rig with the aid
//                  it uses (a walker, a powered or a pushed wheelchair: simplified drawings).
//   mode 'reflex'  primitive reflexes on a newborn: Moro, ATNR, palmar and plantar grasp, rooting, stepping, Galant;
//                  the response fades over the months it is expected to go (and can be set to persist).
//   mode 'tort'    congenital muscular torticollis: the sternocleidomastoid drawn between its attachments found on the
//                  bones (mastoid process, manubrium and medial clavicle); its length is measured as the head tilts,
//                  turns and is stretched.
//   mode 'brace'   scoliosis bracing in an adolescent: the curve, growth left (Risser), the three-point forces of the
//                  brace and the in-brace correction; the BrAIST results by hours of wear.
// Child proportions: the adult bones are scaled so that head height and sitting height are the stated shares of
// stature for the age (sitting height: 0.67 at birth, 0.57 at 4 years, 0.52 from 12 years; head: about a quarter of
// length at birth to about a seventh in adults; the ages between are interpolated). This is a teaching shape (a
// child's bones are not scaled adult bones): said on screen.
// Teaching values (said on screen): the poses, the brace forces and in-brace correction, the tightness of the
// muscle, the reflex responses' sizes. Sources in kinesiologyPack.ts (Stage 76 block).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, gaitDofs, loadParts, newDofs, spread, zeroLeg, type BodyBases, type Dofs, type Level, type Parts, type Rig } from './kineBody';
import { D2R, V, forceArrow, sm, tag } from './kineJointParts';
import { measureLine, muscleBand, nameTag, pointMark } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const LV: Level[] = ['L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];

/** Proportions by age (years): head height / stature, sitting height / stature, stature (cm, approximate median of boys and girls). */
export const CHILD_SHAPE: { age: number; rh: number; rs: number; cm: number }[] = [
  { age: 0, rh: 0.25, rs: 0.67, cm: 50 },
  { age: 1, rh: 0.215, rs: 0.62, cm: 75 },
  { age: 2, rh: 0.195, rs: 0.6, cm: 87 },
  { age: 4, rh: 0.175, rs: 0.57, cm: 103 },
  { age: 6, rh: 0.16, rs: 0.555, cm: 116 },
  { age: 9, rh: 0.15, rs: 0.535, cm: 133 },
  { age: 12, rh: 0.143, rs: 0.52, cm: 150 },
  { age: 15, rh: 0.137, rs: 0.52, cm: 165 },
];
export function shapeAt(age: number) {
  const t = CHILD_SHAPE;
  if (age <= t[0].age) return { ...t[0] };
  for (let i = 1; i < t.length; i++) if (age <= t[i].age) {
    const k = (age - t[i - 1].age) / (t[i].age - t[i - 1].age);
    return { age, rh: lerp(t[i - 1].rh, t[i].rh, k), rs: lerp(t[i - 1].rs, t[i].rs, k), cm: lerp(t[i - 1].cm, t[i].cm, k) };
  }
  return { ...t[t.length - 1] };
}

export const REFLEXES: Record<string, { label: string; gone: [number, number]; stim: string; resp: string }> = {
  moro: { label: 'Moro', gone: [4, 6], stim: 'The head is allowed to drop back a little (supported) while lying on the back', resp: 'The arms swing out and straighten with the hands open, then come back in as if to hug' },
  atnr: { label: 'Asymmetrical tonic neck (ATNR)', gone: [4, 6], stim: 'The head is turned to one side while lying on the back', resp: 'The arm and leg on the face side straighten and the arm and leg on the back-of-head side bend: the "fencing" posture' },
  palmar: { label: 'Palmar grasp', gone: [5, 6], stim: 'A finger is pressed into the palm', resp: 'The fingers close around it' },
  plantar: { label: 'Plantar grasp', gone: [9, 12], stim: 'A thumb presses on the sole just behind the toes', resp: 'The toes curl down' },
  rooting: { label: 'Rooting', gone: [3, 4], stim: 'The cheek near the mouth is stroked', resp: 'The head turns toward the touch (and the mouth opens: not drawn)' },
  stepping: { label: 'Stepping (walking)', gone: [1.5, 2], stim: 'Held upright with the feet on a surface and tipped slightly forward', resp: 'The legs make alternate stepping movements' },
  galant: { label: 'Galant (trunk incurvation)', gone: [4, 6], stim: 'Held face down, the skin beside the spine is stroked', resp: 'The trunk curves toward the stroked side' },
};

export const GMFCS_BANDS: { id: string; label: string; age: number }[] = [
  { id: 'u2', label: 'Under 2 years', age: 1.5 }, { id: '2-4', label: '2 to 4 years', age: 3 }, { id: '4-6', label: '4 to 6 years', age: 5 },
  { id: '6-12', label: '6 to 12 years', age: 9 }, { id: '12-18', label: '12 to 18 years', age: 14 },
];
const GMFCS_HEAD = ['Walks without limitations', 'Walks with limitations', 'Walks using a hand-held mobility device', 'Self-mobility with limitations; may use powered mobility', 'Transported in a manual wheelchair'];
// What a child at each level can usually do, by age band (written in our own words from the GMFCS E&R descriptions)
const GMFCS_DO: Record<string, string[]> = {
  u2: [
    'Gets in and out of sitting and sits on the floor with both hands free; crawls on hands and knees, pulls to stand and steps holding furniture; walks without an aid between about 18 months and 2 years.',
    'Sits on the floor but may need the hands for balance; creeps on the tummy or crawls on hands and knees; may pull to stand and step holding furniture.',
    'Sits on the floor when the lower back is supported; rolls and creeps forward on the tummy.',
    'Has head control but needs the trunk supported to sit; can roll onto the back and may roll onto the front.',
    'Physical impairments limit voluntary control: cannot hold the head and trunk up against gravity lying on the front or sitting; needs an adult to roll.',
  ],
  '2-4': [
    'Sits on the floor with both hands free to play; gets in and out of sitting and standing without help; walking is the preferred way of moving, without an aid.',
    'Sits on the floor but balance may be hard when both hands are busy; pulls to stand on a stable surface; crawls on hands and knees, cruises along furniture; walking with an aid is the usual way of moving.',
    'Sits on the floor, often in a "W" (between the knees), and may need help to get into sitting; creeps or crawls; may walk short distances indoors with a hand-held aid and an adult to help steer and turn.',
    'Sits on the floor when placed but needs the hands for support; needs adapted seating and standing equipment; moves short distances indoors by rolling, creeping or crawling without reciprocal leg movement.',
    'Physical impairments limit voluntary control of movement; cannot hold the head and trunk up; every area of motor function is limited; no independent mobility: transported.',
  ],
  '4-6': [
    'Gets in and out of a chair and stands up from the floor without using the hands; walks indoors and outdoors and climbs stairs; is starting to run and jump.',
    'Sits in a chair with both hands free; walks indoors and short distances outdoors on level ground without an aid; climbs stairs holding a rail; cannot yet run or jump.',
    'Sits in an ordinary chair but may need pelvic or trunk support to free the hands; walks with a hand-held aid on level surfaces; is usually transported for longer distances.',
    'Sits in a chair with adaptations for trunk control; at best walks short distances with a walker and an adult; is transported in the community; may move on its own in a powered wheelchair.',
    'Has limited control of the head, trunk and limbs; is transported; some children move on their own in a powered wheelchair with extensive adaptations.',
  ],
  '6-12': [
    'Walks at home, at school, outdoors and in the community; climbs stairs without a rail; can run and jump, but speed, balance and coordination are limited.',
    'Walks in most settings but long distances, uneven ground, slopes, crowds and tight spaces are hard; uses a rail on stairs; may use wheeled mobility for long distances; at most a little running and jumping.',
    'Walks indoors with a hand-held mobility device (a walker or crutches); uses wheeled mobility for longer distances; may climb stairs holding a rail with supervision.',
    'Uses methods that need physical help or powered mobility in most settings; may walk short distances at home with help or a body-support walker; uses a powered or a pushed wheelchair at school and outdoors.',
    'Is transported in a manual wheelchair in all settings; has limited control of the head and trunk and of the arms and legs.',
  ],
  '12-18': [
    'Walks at home, school, outdoors and in the community; climbs stairs; runs and jumps, with limits in speed, balance and coordination.',
    'Walks in most settings; may choose a hand-held aid for safety or wheeled mobility for long distances; uses a rail on stairs.',
    'Walks with a hand-held mobility device; often chooses a wheelchair at school, outdoors and in the community; may climb stairs holding a rail with supervision or help.',
    'Uses wheeled mobility in most settings, often a powered wheelchair; needs one or two people (or a hoist) to transfer.',
    'Is transported in a manual wheelchair in all settings; needs extensive adapted equipment and physical help.',
  ],
};

export async function buildChild(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const parts: Parts = await loadParts(bases);
  const rig: Rig = buildRig(parts);
  const mode = String(preset.mode || 'cp');
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const F0 = rig.floorY;
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.004;
  add(floor);

  // ---------- measure the adult rig at rest, then mark landmarks on their bones ----------
  rig.root.updateMatrixWorld(true);
  const verts = (m: THREE.Mesh) => {
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    m.updateMatrixWorld(true);
    for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld));
    return o;
  };
  const meshOf = (k: string) => parts.byName.get(k);
  const jY = wp(rig.skull).y, vY = wp(rig.vertex).y;
  const chinY = new THREE.Box3().setFromObject(rig.skull).min.y;
  const H = vY - chinY;
  const hipBone = meshOf('pelvis:Hip bone (right)');
  const ischY = hipBone ? Math.min(...verts(hipBone).map((p) => p.y)) : rig.hipMid.y - 0.1;
  const hipY = rig.hipMid.y;
  /** a point fixed to a group, found at rest */
  const pin = (g: THREE.Object3D, p: THREE.Vector3) => { const o = new THREE.Object3D(); o.position.copy(g.worldToLocal(p.clone())); g.add(o); return o; };
  const sideLm = (s: -1 | 1) => {
    const temp = meshOf(`head-neck:Temporal bone (${s === -1 ? 'right' : 'left'})`);
    const clav = meshOf(`thorax:Clavicle (${s === -1 ? 'right' : 'left'})`);
    const man = meshOf('thorax:Manubrium of sternum001');
    let mast = V(s * 0.05, jY, -0.02), sternal = V(s * 0.01, jY - 0.15, 0.05), clavic = V(s * 0.03, jY - 0.15, 0.04);
    if (temp) {
      const tv = verts(temp);
      const ear = rig.marks.ear;
      const back = tv.filter((p) => p.z < ear.z + 0.002);
      const low = back.reduce((b, p) => (p.y < b.y ? p : b), back[0] ?? tv[0]);
      mast = low.clone();
    }
    if (man) {
      const mv = verts(man);
      const top = Math.max(...mv.map((p) => p.y));
      const near = mv.filter((p) => p.y > top - 0.012 && s * p.x > 0.004);
      sternal = near.length ? near.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / near.length) : sternal;
      sternal.z = Math.max(...mv.filter((p) => p.y > top - 0.02).map((p) => p.z)) - 0.003;
    }
    if (clav) {
      const cv = verts(clav);
      const medialX = Math.min(...cv.map((p) => Math.abs(p.x)));
      const near = cv.filter((p) => Math.abs(p.x) < medialX + 0.02);
      clavic = near.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / Math.max(1, near.length));
      clavic.y = Math.max(...near.map((p) => p.y));
    }
    return { mast: pin(rig.skull, mast), stern: pin(rig.level.T5, sternal), clav: pin(rig.level.T2, clavic) };
  };
  const scm = [sideLm(-1), sideLm(1)];
  const chinPin = (() => {
    const mand = meshOf('head-neck:Mandible001');
    if (!mand) return pin(rig.skull, V(0, chinY + 0.01, 0.08));
    const mv = verts(mand);
    const low = Math.min(...mv.map((p) => p.y));
    const near = mv.filter((p) => p.y < low + 0.012);
    return pin(rig.skull, near.reduce((b, p) => (p.z > b.z ? p : b), near[0]));
  })();
  const scmIns = (s: 0 | 1) => wp(scm[s].stern).lerp(wp(scm[s].clav), 0.45);
  const scmLen = (s: 0 | 1) => wp(scm[s].mast).distanceTo(scmIns(s));

  // finger pivots (for the grasp): each finger's phalanges turn at the base of the proximal phalanx, the middle and
  // distal ones again at the base of the middle phalanx
  const ORDF = ['first', 'second', 'third', 'fourth', 'fifth'];
  const fingers = rig.arms.map((A) => ORDF.map((f) => {
    const byKind = (k: string) => A.hand.children.find((c) => (c as THREE.Mesh).isMesh && c.name === `${k} phalanx of ${f} finger of hand`) as THREE.Mesh | undefined;
    const pp = byKind('Proximal'), mp = byKind('Middle'), dp = byKind('Distal');
    if (!pp) return undefined;
    const base = (m: THREE.Mesh) => {
      const v = verts(m);
      const top = Math.max(...v.map((p) => p.y));
      const near = v.filter((p) => p.y > top - 0.003);
      return near.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / near.length);
    };
    const g1 = new THREE.Group();
    g1.position.copy(A.hand.worldToLocal(base(pp)));
    A.hand.add(g1);
    g1.updateMatrixWorld(true);
    const second = mp ?? dp;
    const g2 = new THREE.Group();
    if (second) { g2.position.copy(g1.worldToLocal(base(second))); }
    g1.add(g2);
    g1.updateMatrixWorld(true);
    g1.attach(pp);
    if (mp) g2.attach(mp);
    if (dp) g2.attach(dp);
    return { g1, g2, thumb: f === 'first' };
  }));
  const curl = (i: 0 | 1, k: number) => {
    for (const f of fingers[i]) if (f) {
      f.g1.rotation.x = -(f.thumb ? 40 : 75) * k * D2R;
      f.g2.rotation.x = -(f.thumb ? 45 : 80) * k * D2R;
    }
  };

  // limbs for colouring
  const meshesUnder = (g: THREE.Object3D) => { const o: THREE.Mesh[] = []; g.traverse((x) => { if ((x as THREE.Mesh).isMesh) o.push(x as THREE.Mesh); }); return o; };
  const legM = rig.legs.map((L) => meshesUnder(L.thigh));
  const armM = rig.arms.map((A) => meshesUnder(A.arm));
  const allM = meshesUnder(rig.root);
  const inLimb = new Set([...legM.flat(), ...armM.flat()]);
  const trunkM = allM.filter((m) => !inLimb.has(m));
  const boneMat = allM[0]?.material as THREE.Material;
  const colMat = { red: mat(0xef4444), orange: mat(0xf59e0b), purple: mat(0xa855f7), amber: mat(0xeab308) };
  const paint = (ms: THREE.Mesh[], m: THREE.Material) => { for (const x of ms) x.material = m; };

  // the see-through typically developing child (cerebral palsy view)
  const ghostParts: Parts = { byName: new Map() };
  for (const [k, m] of parts.byName) {
    const g = new THREE.Mesh(m.geometry, boneMat);
    g.name = m.name;
    g.userData = { ...m.userData };
    ghostParts.byName.set(k, g);
  }
  const ghost = mode === 'cp' ? buildRig(ghostParts) : undefined;
  if (ghost) {
    const gm = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.8, transparent: true, opacity: 0.32, depthWrite: false });
    gm.userData.baseOpacity = 0.32;
    ghost.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = gm; });
    add(ghost.root);
  }

  // drawn equipment (simplified)
  const eq = new THREE.Group();
  add(eq);
  const box = (w: number, h: number, d: number, c: number, o = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); eq.add(m); return m; };
  const cyl = (r: number, h: number, c: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat(c)); eq.add(m); return m; };
  const seat = box(0.36, 0.035, 0.34, 0x334155), back = box(0.36, 0.42, 0.03, 0x334155), headRest = box(0.2, 0.14, 0.03, 0x475569), foot = box(0.32, 0.02, 0.14, 0x475569);
  const wheel = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 36), mat(0x1f2937)); eq.add(m); return m; });
  const caster = [0, 1].map(() => cyl(0.04, 0.025, 0x1f2937));
  const handle = [0, 1].map(() => cyl(0.012, 0.16, 0x64748b));
  const joystick = box(0.05, 0.06, 0.06, 0x0f766e), battery = box(0.28, 0.12, 0.22, 0x0f766e);
  const walkerRail = [0, 1].map(() => box(0.025, 0.025, 0.36, 0x94a3b8)), walkerBar = box(0.48, 0.025, 0.025, 0x94a3b8);
  const walkerLeg = [0, 1, 2, 3].map(() => cyl(0.01, 1, 0x94a3b8));
  const wedge = box(0.3, 0.16, 0.06, 0x7c3aed, 0.85);
  const examiner = cyl(0.008, 0.07, 0xfbbf24);
  const strokeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineDashedMaterial({ color: 0xfbbf24, dashSize: 0.008, gapSize: 0.005, depthTest: false, transparent: true }));
  strokeLine.renderOrder = 12;
  strokeLine.frustumCulled = false;
  add(strokeLine);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfdbfe, roughness: 0.4, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  (shell.material as THREE.Material).userData.baseOpacity = 0.28;
  add(shell);
  const pads = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.1), mat(0x2563eb)); add(m); return m; });

  const arrows = [0, 1, 2, 3].map((i) => forceArrow(['#2563eb', '#16a34a', '#16a34a', '#dc2626'][i], 0.004));
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  const tags = [0, 1, 2].map((i) => tag(['#334155', '#dc2626', '#0f766e'][i]));
  for (const t of tags) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 10 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 3 }, (_, i) => measureLine(['#dc2626', '#0d9488', '#2563eb'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const pts = Array.from({ length: 4 }, () => pointMark('#7c3aed', 0.005));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }
  const bands = [muscleBand('#dc2626', 0.006), muscleBand('#0d9488', 0.006)];
  for (const b of bands) { add(b.object, b.label); labels.push(b.label); }

  let values: PlayValues = { mode, type: 'hemi', compare: true, phase: 0, level: '3', band: '6-12', reflex: 'moro', months: 1, persist: false, resp: 100, side: 'right', tight: 60, stretch: 0, cobb: 30, risser: 1, brace: true, hours: 18, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const str = (k: string, d: string) => String(values[k] ?? d);

  // ---------- child proportions ----------
  /** Scale the rig to a child of `age` years. Returns the stature and ratios set. */
  function childShape(r: Rig, age: number) {
    const s = shapeAt(age);
    const A = jY - ischY, B = vY - jY;
    const Z = A / (s.rs - (s.rh * B) / H);
    const kH = (s.rh * Z) / H;
    const kL = (Z - (jY - hipY) - kH * B) / (hipY - F0);
    r.skull.scale.setScalar(kH);
    for (const L of r.legs) L.thigh.scale.setScalar(kL);
    for (const Ar of r.arms) Ar.arm.scale.setScalar(kL);
    r.root.scale.setScalar(s.cm / 100 / Z);
    return s;
  }
  function resetShape(r: Rig) {
    r.skull.scale.setScalar(1);
    for (const L of r.legs) L.thigh.scale.setScalar(1);
    for (const Ar of r.arms) Ar.arm.scale.setScalar(1);
    r.root.scale.setScalar(1);
    r.root.rotation.set(0, 0, 0);
    r.root.position.set(0, 0, 0);
  }
  /** Put the lowest foot point on the floor (or y), pelvis over x = cx. */
  function plant(r: Rig, cx = 0, y = F0) {
    r.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const L of r.legs) for (const o of [L.heel, L.ball, L.tip]) low = Math.min(low, wp(o).y);
    const p = wp(r.pelvis);
    r.root.position.x += cx - p.x;
    r.root.position.y += y - low;
    r.root.updateMatrixWorld(true);
  }
  /** Lowest bone on the floor (lying poses). */
  function restBox(r: Rig, y = F0) {
    r.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(r.root);
    const p = wp(r.pelvis);
    r.root.position.x -= p.x;
    r.root.position.z -= p.z;
    r.root.position.y += y - root.worldToLocal(b.min.clone()).y;
    r.root.updateMatrixWorld(true);
  }
  function hideAll() {
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const t of tags) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const p of pts) p.set(V(), '', false);
    for (const b of bands) b.set(V(), V(1, 0, 0), '', false);
    eq.children.forEach((c) => (c.visible = false));
    strokeLine.visible = shell.visible = false;
    for (const p of pads) p.visible = false;
    paint(allM, boneMat);
    curl(0, 0);
    curl(1, 0);
    resetShape(rig);
  }
  const lerpDofs = (a: Dofs, b: Dofs, k: number): Dofs => {
    const d = newDofs();
    for (const key of ['tilt', 'obl', 'rot', 'shift', 'trunkTarget'] as const) d[key] = lerp(a[key], b[key], k);
    for (const key of ['curve', 'lat', 'twist'] as const) for (const l of LV) { const x = lerp(a[key][l] ?? 0, b[key][l] ?? 0, k); if (x) d[key][l] = x; }
    for (let i = 0; i < 2; i++) {
      for (const j of Object.keys(a.legs[i]) as (keyof typeof d.legs[0])[]) d.legs[i][j] = lerp(a.legs[i][j], b.legs[i][j], k);
      const aa = a.arms[i], bb = b.arms[i];
      d.arms[i] = { flex: lerp(aa.flex, bb.flex, k), abd: lerp(aa.abd, bb.abd, k), elbow: lerp(aa.elbow, bb.elbow, k), rot: lerp(aa.rot ?? 0, bb.rot ?? 0, k), wrist: lerp(aa.wrist ?? 0, bb.wrist ?? 0, k) };
    }
    d.headLevel = a.headLevel;
    d.keepLegsVertical = a.keepLegsVertical;
    return d;
  };
  /** seated in a chair: hips and knees 90; returns the chair placed under the pelvis */
  function seated(d: Dofs, chair: 'plain' | 'powered' | 'pushed' | 'support', recline = 0) {
    d.keepLegsVertical = false;
    for (let k = 0; k < 2; k++) d.legs[k] = { ...d.legs[k], flex: d.legs[k].flex || 90, knee: d.legs[k].knee || 90 };
    applyDofs(rig, d);
    if (recline) rig.root.rotation.x = -recline * D2R;
    plant(rig, 0, F0 + 0.07);
    const p = wp(rig.pelvis);
    const sh = wp(rig.arms[0].arm), sl = wp(rig.arms[1].arm);
    const sc = Math.max(0.55, rig.root.scale.x * 1.6);
    const seatY = p.y - 0.06 * sc;
    seat.visible = back.visible = foot.visible = true;
    seat.scale.set(sc, 1, sc);
    seat.position.set(0, seatY, p.z + 0.04 * sc);
    back.scale.set(sc, sc, 1);
    back.position.set(0, seatY + 0.21 * sc, p.z - 0.12 * sc);
    back.rotation.x = -recline * D2R;
    const heel = wp(rig.legs[0].heel);
    foot.scale.set(sc, 1, sc);
    foot.position.set(0, F0 + 0.06, heel.z + 0.04);
    if (chair !== 'plain') {
      for (const [i, w] of wheel.entries()) {
        w.visible = true;
        w.scale.setScalar(sc * 0.9);
        w.position.set((i ? 1 : -1) * 0.21 * sc, F0 + 0.24 * sc * 0.9, p.z - 0.05 * sc);
        w.rotation.y = Math.PI / 2;
      }
      for (const [i, c] of caster.entries()) { c.visible = true; c.position.set((i ? 1 : -1) * 0.15 * sc, F0 + 0.04, heel.z - 0.02); c.rotation.z = Math.PI / 2; }
    }
    if (chair === 'powered') { joystick.visible = true; joystick.position.set(-0.2 * sc, seatY + 0.16 * sc, p.z + 0.15 * sc); battery.visible = true; battery.scale.setScalar(sc); battery.position.set(0, F0 + 0.1, p.z - 0.02); }
    if (chair === 'pushed' || chair === 'support') {
      headRest.visible = true;
      headRest.position.copy(wp(rig.skull).add(V(0, 0, -0.07)));
      headRest.rotation.x = -recline * D2R;
    }
    if (chair === 'pushed') for (const [i, h] of handle.entries()) { h.visible = true; h.position.set((i ? 1 : -1) * 0.16 * sc, seatY + 0.45 * sc, p.z - 0.2 * sc); h.rotation.x = Math.PI / 2; }
    void sh; void sl;
  }

  // ================= cerebral palsy types =================
  function cp(r: Readout[], show: boolean) {
    const type = str('type', 'hemi');
    const walking = type === 'hemi' || type === 'di' || type === 'ataxic';
    const phi = tAnim !== undefined ? fract(tAnim / 2.2) : clamp(num('phase', 0), 0, 100) / 100;
    const shape = childShape(rig, 6);
    let d: Dofs;
    if (type === 'hemi') d = gaitDofs('hemiplegic', phi, true);
    else if (type === 'di') { d = gaitDofs('scissor', phi, true); for (const g of d.legs) { g.knee += 8; g.flex += 4; } }
    else if (type === 'ataxic') d = gaitDofs('ataxic', phi, true);
    else {
      d = newDofs();
      const w = 2 * Math.PI * phi;
      if (type === 'quad') {
        for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 95, knee: 80, abd: -10, rot: -12, dorsi: -25 };
        d.arms = [{ flex: 25, abd: 10, elbow: 110, wrist: 60, rot: -30 }, { flex: 25, abd: 10, elbow: 110, wrist: 60, rot: -30 }];
        spread(d.curve, 'T12', 'T1', 18);
        spread(d.curve, 'C7', 'C3', 18);
        d.headLevel = false;
      } else {
        // dyskinetic: slow writhing movements of the arms, neck and trunk (several overlapping rhythms)
        for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 90, knee: 85 + 10 * Math.sin(w * 2 + k), dorsi: -15 + 15 * Math.sin(w * 3 + k), rot: 8 * Math.sin(w + k) };
        d.arms = [0, 1].map((k) => ({ flex: 35 + 30 * Math.sin(w * 2 + k * 1.7), abd: 25 + 20 * Math.sin(w * 3 + 0.4 + k), elbow: 50 + 40 * Math.sin(w * 2.5 + k * 2.1), wrist: 40 * Math.sin(w * 3 + k), rot: 35 * Math.sin(w * 1.5 + k) })) as Dofs['arms'];
        spread(d.twist, 'C7', 'C1', 35 * Math.sin(w * 1.3));
        spread(d.lat, 'C7', 'C1', 15 * Math.sin(w * 2.1 + 1));
        spread(d.lat, 'T12', 'T1', 8 * Math.sin(w * 1.7));
        d.headLevel = false;
      }
    }
    if (walking) { applyDofs(rig, d); plant(rig, ghost && values.compare !== false ? -0.22 : 0); }
    else seated(d, 'support');
    if (type === 'hemi' && walking) curl(0, 0.8);
    if (type === 'quad') { curl(0, 0.9); curl(1, 0.9); }
    // the limbs affected
    const sideName = 'right';
    if (type === 'hemi') { paint([...armM[0], ...legM[0]], colMat.red); }
    else if (type === 'di') { paint([...legM[0], ...legM[1]], colMat.red); paint([...armM[0], ...armM[1]], colMat.orange); }
    else if (type === 'quad') paint([...legM[0], ...legM[1], ...armM[0], ...armM[1], ...trunkM.filter((m) => !/skull|Temporal|Mandible|Occipital|Frontal|Parietal/.test(m.name))], colMat.red);
    else if (type === 'dysk') paint([...legM[0], ...legM[1], ...armM[0], ...armM[1]], colMat.purple);
    else paint([...legM[0], ...legM[1], ...armM[0], ...armM[1], ...trunkM.filter((m) => /Vertebra|Sacrum|Hip bone/.test(m.name))], colMat.amber);
    // the typically developing child beside
    if (ghost) {
      ghost.root.visible = walking && values.compare !== false;
      if (ghost.root.visible) {
        childShape(ghost, 6);
        applyDofs(ghost, gaitDofs('normal', phi, false));
        ghost.root.position.set(0, 0, 0);
        plant(ghost, 0.22);
      }
    }
    const R = rig.legs[0], Lg = rig.legs[1];
    const head = wp(rig.vertex);
    names[0].set(head.clone().add(V(0, 0.05, 0)), `Child of about 6 years (${Math.round(shape.cm)} cm; scaled adult bones)`, true);
    if (ghost?.root.visible) names[1].set(wp(ghost.vertex).add(V(0, 0.04, 0)), 'Typically developing child, for comparison (see-through)', true);
    const legMid = (L: typeof R) => wp(L.thigh).lerp(wp(L.shank), 0.6);
    if (type === 'hemi') {
      names[2].set(wp(rig.arms[0].fore), 'Right arm: affected (red): elbow, wrist and fingers held bent; no arm swing', true);
      names[3].set(legMid(R), 'Right leg: affected (red)', true);
      names[4].set(wp(R.foot).add(V(0, -0.02, 0.05)), 'Right ankle: toes down (equinus); the knee stays stiffer in swing', true);
    } else if (type === 'di') {
      names[2].set(legMid(R), 'Both legs: most affected (red)', true);
      names[3].set(wp(rig.arms[0].fore), 'Arms: less affected (orange)', true);
      names[4].set(wp(R.shank).lerp(wp(Lg.shank), 0.5), 'Knees bent and thighs crossing (adductors tight: scissoring)', true);
      names[5].set(wp(Lg.foot).add(V(0, -0.02, 0.05)), 'Ankles: toes down (calf tight)', true);
    } else if (type === 'quad') {
      names[2].set(wp(rig.arms[0].fore), 'All four limbs and the trunk affected (red)', true);
      names[3].set(wp(R.shank), 'Hips and knees bent, thighs drawn together', true);
      names[4].set(wp(rig.arms[1].hand), 'Wrists and fingers bent', true);
      names[5].set(seat.position.clone().add(V(0.22, 0, 0)), 'Supportive seat (drawing)', true);
    } else if (type === 'dysk') {
      names[2].set(wp(rig.arms[0].hand), 'Arms: slow writhing movements the child cannot stop (purple)', true);
      names[3].set(wp(rig.skull).add(V(-0.08, 0, 0)), 'Head and neck: twisting postures', true);
      names[4].set(wp(R.foot), 'Legs: changing tone (purple)', true);
    } else {
      names[2].set(wp(rig.arms[0].hand), 'Arms held out for balance (amber: all limbs and trunk)', true);
      names[3].set(wp(R.foot).lerp(wp(Lg.foot), 0.5).add(V(0, 0.03, 0)), 'Feet wide apart: a wide base', true);
    }
    void sideName;
    if (walking) {
      const hs = wp(R.heel), hl = wp(Lg.heel);
      meas[0].set(V(hs.x, F0 + 0.002, hs.z), V(hl.x, F0 + 0.002, hs.z), show ? `Width between the heels ${Math.round(Math.abs(hs.x - hl.x) * 100)} cm` : 'Width between the heels', type !== 'hemi');
    }
    const TYPES: Record<string, [string, string, string, string]> = {
      hemi: ['Spastic hemiplegia (unilateral spastic)', 'One side: the arm usually more than the leg', 'The motor cortex and its pathways on the opposite side', 'Toes down on the affected side, stiff knee in swing, the arm held bent; usually walks (often GMFCS I or II)'],
      di: ['Spastic diplegia (bilateral spastic)', 'Both legs, much more than the arms', 'The motor pathways to the legs (often the white matter near the ventricles, in babies born early)', 'Scissoring, bent knees (crouch) or toe walking; most walk, some with aids (Stage 61 scissor and crouch gaits)'],
      quad: ['Spastic quadriplegia (bilateral spastic)', 'All four limbs and the trunk, often the face and mouth too', 'Widespread damage to the motor areas', 'Usually does not walk; needs supportive seating (often GMFCS IV or V); hips at risk of dislocating'],
      dysk: ['Dyskinetic (dystonic or choreo-athetoid)', 'All four limbs, often the face, mouth and trunk', 'The basal ganglia and thalamus', 'Tone changes from moment to moment with movements the child cannot stop, worse with effort or excitement'],
      ataxic: ['Ataxic', 'All four limbs and the trunk', 'The cerebellum', 'Poor balance and coordination: a wide base, unsteady steps, intention tremor (Stage 62 ataxia view)'],
    };
    const t = TYPES[type] ?? TYPES.hemi;
    r.push({ label: 'Type', value: t[0] });
    r.push({ label: 'Limbs affected (coloured on the model)', value: show ? t[1] : 'Answer hidden until the reveal' });
    r.push({ label: 'Where the brain is damaged', value: t[2] });
    r.push({ label: 'Movement', value: t[3] });
    r.push({ label: 'How common each type is', value: 'Spastic 70–80%, dyskinetic 10–20%, ataxic 5–10% (mixed forms occur)', bar: { share: type === 'dysk' ? 0.15 : type === 'ataxic' ? 0.07 : 0.75, color: '#0d9488' } });
    r.push({ label: 'Cerebral palsy', value: 'A lasting, non-progressive disorder of movement and posture from damage to the developing brain; the damage does not get worse, but muscles, bones and joints can change with growth' });
    r.push({ label: 'Model', value: `Adult bones scaled to a 6-year-old's proportions (head ${Math.round(shape.rh * 100)}% and sitting height ${Math.round(shape.rs * 100)}% of stature): a teaching shape. Poses are teaching values` });
  }

  // ================= GMFCS =================
  function gmfcs(r: Readout[], show: boolean) {
    const lev = clamp(Math.round(num('level', 3)), 1, 5);
    const band = GMFCS_BANDS.find((b) => b.id === str('band', '6-12')) ?? GMFCS_BANDS[3];
    const shape = childShape(rig, band.age);
    const phi = tAnim !== undefined ? fract(tAnim / 2.2) : clamp(num('phase', 0), 0, 100) / 100;
    let aid = 'None';
    const young = band.id === 'u2';
    if (young) {
      const d = newDofs();
      d.keepLegsVertical = false;
      d.headLevel = false;
      if (lev === 1) {
        const g = gaitDofs('normal', phi, false);
        Object.assign(d, g);
        d.arms = [{ flex: 40, abd: 60, elbow: 80 }, { flex: 40, abd: 60, elbow: 80 }];
        for (const L of d.legs) L.abd += 6;
        applyDofs(rig, d);
        plant(rig);
        aid = 'None: early independent walking (wide base, arms held up)';
      } else if (lev === 2 || lev === 3) {
        d.tilt = lev === 2 ? 10 : 25;
        d.trunkTarget = lev === 2 ? 12 : 35;
        spread(d.curve, 'T12', 'T1', lev === 2 ? 4 : 20);
        for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 90, knee: 20, abd: 30, rot: 20 };
        d.arms = lev === 2 ? [{ flex: 30, abd: 25, elbow: 10 }, { flex: 30, abd: 25, elbow: 10 }] : [{ flex: 35, abd: 15, elbow: 5 }, { flex: 35, abd: 15, elbow: 5 }];
        d.headLevel = true;
        applyDofs(rig, d);
        restBox(rig);
        if (lev === 3) {
          wedge.visible = true;
          const p = wp(rig.pelvis);
          wedge.scale.setScalar(rig.root.scale.x * 1.6);
          wedge.position.set(0, p.y + 0.06, p.z - 0.08);
          aid = 'Support at the lower back to sit (cushion: drawing)';
        } else aid = 'None; the hands help with balance';
      } else {
        // IV: supported sitting in a seat; V: lying on the back
        if (lev === 4) {
          spread(d.curve, 'T12', 'T1', 15);
          d.arms = [{ flex: 20, abd: 15, elbow: 60 }, { flex: 20, abd: 15, elbow: 60 }];
          seated(d, 'support', 10);
          aid = 'Seat with trunk support';
        } else {
          for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 30, knee: 40, abd: 25, rot: 25 };
          d.arms = [{ flex: 10, abd: 70, elbow: 70 }, { flex: 10, abd: 70, elbow: 70 }];
          spread(d.twist, 'C7', 'C1', 50);
          spread(d.curve, 'C7', 'C1', -15);
          applyDofs(rig, d);
          rig.root.rotation.x = -Math.PI / 2;
          restBox(rig);
          aid = 'Positioning supports; an adult moves and turns the child';
        }
      }
    } else if (lev <= 3) {
      let d = gaitDofs('normal', phi, false);
      if (lev === 2) d = lerpDofs(d, gaitDofs('scissor', phi, true), 0.45);
      if (lev === 3) { d = gaitDofs('crouch', phi, true); d.trunkTarget = 18; }
      if (lev === 1 && (band.id === '6-12' || band.id === '12-18' || band.id === '4-6')) for (const L of d.legs) L.flex *= 1.1;
      if (lev === 3) d.arms = [{ flex: 35, abd: 12, elbow: 45 }, { flex: 35, abd: 12, elbow: 45 }];
      applyDofs(rig, d);
      plant(rig);
      if (lev === 3) {
        // the walker is drawn where the hands are
        const hR = wp(rig.arms[0].hand), hL = wp(rig.arms[1].hand);
        const gy = (hR.y + hL.y) / 2 - 0.02, gz = (hR.z + hL.z) / 2;
        for (const [i, rail] of walkerRail.entries()) { rail.visible = true; rail.scale.z = 0.8; rail.position.set(i ? hL.x + 0.02 : hR.x - 0.02, gy, gz + 0.04); }
        walkerBar.visible = true;
        walkerBar.scale.x = Math.abs(hL.x - hR.x + 0.04) / 0.48;
        walkerBar.position.set((hR.x + hL.x) / 2, gy, gz + 0.18);
        for (const [i, l] of walkerLeg.entries()) {
          const x = i % 2 ? hL.x + 0.02 : hR.x - 0.02, z = gz + (i < 2 ? -0.1 : 0.18);
          l.visible = true;
          l.scale.y = gy - F0;
          l.position.set(x, (gy + F0) / 2, z);
        }
        aid = band.id === '2-4' ? 'Hand-held walker with an adult to help steer and turn (drawing)' : 'Hand-held walker indoors (drawing); wheeled mobility for longer distances';
      } else aid = lev === 2 ? (band.id === '2-4' ? 'Often a hand-held aid at this age' : 'A rail on stairs; wheeled mobility for long distances') : 'None';
    } else {
      const d = newDofs();
      if (lev === 4) {
        d.arms = [{ flex: 30, abd: 10, elbow: 80 }, { flex: 20, abd: 10, elbow: 70 }];
        spread(d.curve, 'T12', 'T1', 10);
        seated(d, 'powered');
        aid = band.id === '2-4' ? 'Adapted seating; rolls, creeps or crawls short distances' : 'Powered wheelchair (drawing; joystick under the right hand)';
      } else {
        d.arms = [{ flex: 15, abd: 10, elbow: 60, wrist: 40 }, { flex: 15, abd: 10, elbow: 60, wrist: 40 }];
        for (let k = 0; k < 2; k++) d.legs[k] = { ...zeroLeg(), flex: 90, knee: 85, abd: -6, dorsi: -20 };
        spread(d.curve, 'C7', 'C1', 12);
        d.headLevel = false;
        seated(d, 'pushed', 18);
        aid = 'Manual wheelchair pushed by an adult, with head and trunk support (drawing)';
      }
    }
    const head = wp(rig.vertex);
    names[0].set(head.clone().add(V(0, 0.05, 0)), `Child of about ${band.age} years (${Math.round(shape.cm)} cm; scaled adult bones)`, true);
    names[1].set(wp(rig.legs[0].shank), lev <= 3 && !young ? 'Legs: walking' : 'Legs', true);
    if (walkerBar.visible) names[2].set(walkerBar.position.clone().add(V(0, 0.03, 0)), 'Walker (hand-held mobility device)', true);
    if (wheel[0].visible) names[2].set(wheel[0].position.clone(), lev === 4 ? 'Powered wheelchair' : 'Manual wheelchair, pushed', true);
    if (wedge.visible) names[2].set(wedge.position.clone(), 'Cushion supporting the lower back', true);
    r.push({ label: 'Level', value: `GMFCS level ${['I', 'II', 'III', 'IV', 'V'][lev - 1]}: ${GMFCS_HEAD[lev - 1]} (general heading)` });
    r.push({ label: 'Age band', value: band.label });
    r.push({ label: 'What a child at this level usually does in this age band', value: show ? (GMFCS_DO[band.id] ?? GMFCS_DO['6-12'])[lev - 1] : 'Answer hidden until the reveal' });
    r.push({ label: 'Aid shown', value: aid });
    r.push({ label: 'Levels', value: 'I to V, I the most able; the level describes what the child usually does (self-initiated movement, especially sitting, transfers and walking), not the best it can do on a good day', bar: { share: (6 - lev) / 5, color: '#0d9488' } });
    r.push({ label: 'Stable over time', value: 'Levels are fairly stable after about 2 years of age; therapy goals differ (function and walking at I to III; health, positioning, preventing secondary problems and equipment at IV and V)' });
    r.push({ label: 'Model', value: 'Adult bones scaled to the age band\'s proportions; the poses and the equipment are teaching drawings, not one child' });
  }

  // ================= primitive reflexes =================
  function reflex(r: Readout[], show: boolean) {
    const id = str('reflex', 'moro');
    const R0 = REFLEXES[id] ?? REFLEXES.moro;
    const months = clamp(num('months', 1), 0, 12);
    const persist = values.persist === true;
    const fade = persist ? 1 : 1 - sm(R0.gone[0] * 0.6, R0.gone[1], months);
    const t = tAnim !== undefined ? sm(0, 0.45, fract(tAnim / 4)) * (1 - sm(0.7, 1, fract(tAnim / 4))) : clamp(num('resp', 100), 0, 100) / 100;
    const k = t * fade;
    const shape = childShape(rig, Math.min(1, months / 12));
    const d = newDofs();
    d.keepLegsVertical = false;
    d.headLevel = false;
    const flexed = () => { for (let j = 0; j < 2; j++) d.legs[j] = { ...zeroLeg(), flex: 60, knee: 75, abd: 25, rot: 20 }; d.arms = [{ flex: 30, abd: 40, elbow: 90 }, { flex: 30, abd: 40, elbow: 90 }]; };
    let lie: 'back' | 'front' | 'up' = 'back';
    flexed();
    if (id === 'moro') {
      const out1 = Math.min(1, k / 0.6), in2 = Math.max(0, (k - 0.6) / 0.4);
      for (let j = 0; j < 2; j++) d.arms[j] = { flex: lerp(30, 35, out1) + 40 * in2, abd: lerp(40, 80, out1) - 55 * in2, elbow: lerp(90, 10, out1) + 70 * in2 };
      spread(d.curve, 'C7', 'C1', -15 * out1);
      curl(0, 0.6 * (1 - out1) + 0.7 * in2);
      curl(1, 0.6 * (1 - out1) + 0.7 * in2);
      for (let j = 0; j < 2; j++) { d.legs[j].flex = lerp(60, 30, out1); d.legs[j].knee = lerp(75, 35, out1); }
    } else if (id === 'atnr' || id === 'rooting') {
      const turn = id === 'atnr' ? 75 : 45;
      const sgn = str('side', 'right') === 'right' ? -1 : 1; // rotation to the left is +
      spread(d.twist, 'C7', 'C1', sgn * turn * (id === 'atnr' ? 1 : k));
      if (id === 'atnr') {
        const face = sgn === -1 ? 0 : 1, skull = 1 - face;
        d.arms[face] = { flex: lerp(30, 20, k), abd: lerp(40, 75, k), elbow: lerp(90, 5, k) };
        d.arms[skull] = { flex: lerp(30, 5, k), abd: lerp(40, 95, k), elbow: lerp(90, 130, k) };
        d.legs[face] = { ...d.legs[face], flex: lerp(60, 15, k), knee: lerp(75, 10, k) };
        d.legs[skull] = { ...d.legs[skull], flex: lerp(60, 90, k), knee: lerp(75, 110, k) };
      }
    } else if (id === 'palmar') {
      d.arms[0] = { flex: 75, abd: 15, elbow: 50, rot: 0 };
      curl(0, 0.15 + 0.8 * k);
    } else if (id === 'plantar') {
      d.legs[0] = { ...zeroLeg(), flex: 50, knee: 60, abd: 15, dorsi: 15, toes: -45 * k };
    } else if (id === 'stepping') {
      lie = 'up';
      const w = 2 * Math.PI * (tAnim !== undefined ? tAnim / 1.6 : 0.25);
      for (let j = 0; j < 2; j++) { const s = Math.max(0, Math.sin(w + j * Math.PI)) * k; d.legs[j] = { ...zeroLeg(), flex: 15 + 55 * s, knee: 20 + 65 * s, dorsi: 5 + 10 * s, abd: 6 }; }
      d.arms = [{ flex: 10, abd: 30, elbow: 70 }, { flex: 10, abd: 30, elbow: 70 }];
      d.tilt = 10;
      d.trunkTarget = 15;
    } else if (id === 'galant') {
      lie = 'front';
      const sgn = str('side', 'right') === 'right' ? 1 : -1;
      spread(d.lat, 'L5', 'T6', sgn * 30 * k);
      d.trunkFollowsPelvis = true;
      d.obl = -sgn * 8 * k;
      for (let j = 0; j < 2; j++) d.legs[j] = { ...zeroLeg(), flex: 20, knee: 40, abd: 10 };
      d.arms = [{ flex: 60, abd: 30, elbow: 60 }, { flex: 60, abd: 30, elbow: 60 }];
    }
    applyDofs(rig, d);
    if (lie === 'back') { rig.root.rotation.x = -Math.PI / 2; restBox(rig); }
    else if (lie === 'front') { rig.root.rotation.x = Math.PI / 2; restBox(rig, F0 + 0.2); }
    else { plant(rig, 0, F0); }
    const head = wp(rig.vertex);
    // the stimulus
    if (id === 'palmar') {
      const h = wp(rig.arms[0].hand);
      examiner.visible = true;
      examiner.position.copy(h.clone().add(V(0, 0, 0.012)));
      examiner.rotation.z = Math.PI / 2;
      pts[0].set(h.clone().add(V(0, 0, 0.012)), "Examiner's finger in the palm", true);
    } else if (id === 'plantar') {
      const b = wp(rig.legs[0].ball);
      examiner.visible = true;
      examiner.position.copy(b.clone().add(V(0, -0.006, 0)));
      examiner.rotation.z = Math.PI / 2;
      pts[0].set(b, "Examiner's thumb on the sole behind the toes", true);
    } else if (id === 'rooting') {
      const sgn = str('side', 'right') === 'right' ? -1 : 1;
      const c = wp(rig.skull).add(V(sgn * 0.035 * rig.root.scale.x / 0.3, 0.0, 0.03));
      pts[0].set(c, 'Cheek stroked here', true);
    } else if (id === 'galant') {
      const sgn = str('side', 'right') === 'right' ? -1 : 1;
      const a = wp(rig.level.T6).add(V(sgn * 0.025, 0.02, 0)), b = wp(rig.level.L4).add(V(sgn * 0.025, 0.02, 0));
      const g = strokeLine.geometry as THREE.BufferGeometry;
      g.setFromPoints([a, b]);
      strokeLine.computeLineDistances();
      strokeLine.visible = true;
      pts[0].set(a.clone().lerp(b, 0.5), 'Skin stroked beside the spine', true);
    } else if (id === 'stepping') {
      pts[0].set(wp(rig.arms[0].arm).add(V(-0.03, 0, 0)), 'Held under the arms (hands not drawn)', true);
    } else if (id === 'moro') {
      pts[0].set(wp(rig.skull).add(V(0, -0.02, -0.02)), 'Head supported, allowed to drop back a little', true);
    } else if (id === 'atnr') {
      pts[0].set(head, 'Head turned to the side', true);
    }
    names[0].set(head.clone().add(V(0, 0.06, 0.03)), `Baby of ${months.toFixed(1)} months (${Math.round(shape.cm)} cm; scaled adult bones)`, true);
    if (id === 'moro' || id === 'palmar') names[1].set(wp(rig.arms[0].hand), 'Hand and fingers', true);
    if (id === 'atnr') { names[1].set(wp(rig.arms[str('side', 'right') === 'right' ? 0 : 1].hand), 'Face-side arm: straightens', true); names[2].set(wp(rig.arms[str('side', 'right') === 'right' ? 1 : 0].fore), 'Back-of-head-side arm: bends', true); }
    if (id === 'plantar') names[1].set(wp(rig.legs[0].tip), 'Toes', true);
    if (id === 'stepping' || id === 'galant') names[1].set(wp(rig.legs[0].foot), id === 'galant' ? 'Hip on the stroked side lifts' : 'Feet on the surface', true);
    const status = persist ? `Persisting at ${months.toFixed(1)} months: abnormal if past ${R0.gone[1]} months` : months < R0.gone[0] ? 'Present (expected)' : months <= R0.gone[1] ? 'Fading (expected to go now)' : 'Gone (expected)';
    r.push({ label: 'Reflex', value: R0.label });
    r.push({ label: 'Stimulus', value: R0.stim });
    r.push({ label: 'Response', value: R0.resp });
    r.push({ label: 'Present from', value: 'Birth (most appear before birth)' });
    r.push({ label: 'Usually gone by', value: show ? `${R0.gone[0]}–${R0.gone[1]} months (sources vary)` : 'Answer hidden until the reveal' });
    r.push({ label: 'At this age', value: show ? status : 'Answer hidden until the reveal', tone: show ? (persist && months > R0.gone[1] ? 'bad' : undefined) : undefined, bar: { share: fade, color: '#0d9488' } });
    r.push({ label: 'Why it matters', value: 'A reflex that is absent, one-sided or that persists past its usual age needs assessment: persistence (for example the Moro or the ATNR past about 6 months) is a sign seen in cerebral palsy' });
    r.push({ label: 'Model', value: 'Adult bones scaled to a newborn\'s proportions (head a quarter of length); the size of each response is a teaching value. The examiner\'s hands are not drawn' });
  }

  // ================= torticollis =================
  function tort(r: Readout[], show: boolean) {
    const sideR = str('side', 'right') === 'right';
    const s: 0 | 1 = sideR ? 0 : 1;
    const tight = clamp(num('tight', 60), 0, 100) / 100;
    const stretch = tAnim !== undefined ? sm(0, 0.45, fract(tAnim / 6)) * (1 - sm(0.6, 1, fract(tAnim / 6))) : clamp(num('stretch', 0), 0, 100) / 100;
    const shape = childShape(rig, 0.5);
    const d = newDofs();
    d.keepLegsVertical = false;
    d.headLevel = false;
    // sitting, supported
    for (let j = 0; j < 2; j++) d.legs[j] = { ...zeroLeg(), flex: 90, knee: 20, abd: 25, rot: 15 };
    d.arms = [{ flex: 25, abd: 20, elbow: 40 }, { flex: 25, abd: 20, elbow: 40 }];
    // lateral flexion (+ to the right) and rotation (+ to the left)
    const sg = sideR ? 1 : -1;
    const lat0 = 22 * tight, rot0 = 25 * tight; // the torticollis posture
    const latS = -35, rotS = -60; // the stretch: tilt away and turn toward the tight side
    const lat = sg * lerp(lat0, latS, stretch), rot = sg * lerp(rot0, rotS, stretch);
    spread(d.lat, 'C7', 'C1', lat);
    spread(d.twist, 'C7', 'C1', rot);
    applyDofs(rig, d);
    restBox(rig);
    // the neutral length, for comparison
    const len = scmLen(s), lenO = scmLen(s ? 0 : 1);
    const d0 = newDofs();
    d0.keepLegsVertical = false;
    d0.headLevel = false;
    d0.legs = d.legs;
    d0.arms = d.arms;
    applyDofs(rig, d0);
    rig.root.updateMatrixWorld(true);
    const n0 = scmLen(s), n0o = scmLen(s ? 0 : 1);
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
    const pct = (a: number, b: number) => ((a - b) / b) * 100;
    const ch = pct(len, n0), chO = pct(lenO, n0o);
    const word = (p: number) => (Math.abs(p) < 0.5 ? 'about the same as in neutral' : p < 0 ? `${Math.abs(p).toFixed(0)}% shorter than in neutral` : `${p.toFixed(0)}% longer than in neutral`);
    bands[0].set(scmIns(s), wp(scm[s].mast), `${sideR ? 'Right' : 'Left'} sternocleidomastoid (tight side): ${show ? word(ch) : 'length hidden'}`, true, 0.55);
    bands[1].set(scmIns(s ? 0 : 1), wp(scm[s ? 0 : 1].mast), `${sideR ? 'Left' : 'Right'} sternocleidomastoid: ${show ? word(chO) : 'length hidden'}`, true, 0.55);
    pts[0].set(wp(scm[s].mast), 'Mastoid process (top attachment)', true);
    pts[1].set(wp(scm[s].stern), 'Manubrium of the sternum (sternal head)', true);
    pts[2].set(wp(scm[s].clav), 'Medial clavicle (clavicular head)', true);
    names[0].set(wp(rig.vertex).add(V(0, 0.04, 0)), `Baby of about 6 months (${Math.round(shape.cm)} cm; scaled adult bones)`, true);
    const chin = wp(chinPin);
    names[1].set(chin, stretch > 0.5 ? 'Chin turned toward the tight side (stretch)' : `Chin turned toward the ${sideR ? 'left' : 'right'} shoulder`, true);
    names[2].set(wp(rig.skull).add(V(sg * -0.06, 0.03, 0)), stretch > 0.5 ? 'Head tilted away from the tight side (stretch)' : `Head tilted toward the ${sideR ? 'right' : 'left'} shoulder`, true);
    r.push({ label: 'Posture', value: stretch > 0.5 ? 'Stretch: the chin is turned toward the tight side and the head tilted away from it' : `Torticollis: tight ${sideR ? 'right' : 'left'} sternocleidomastoid; the head tilts toward it and the chin turns away` });
    r.push({ label: 'Head tilt (side bend of the neck)', value: `${Math.abs(lat).toFixed(0)}° toward the ${lat * sg >= 0 ? (sideR ? 'right' : 'left') : sideR ? 'left' : 'right'}` });
    r.push({ label: 'Head turn (rotation of the neck)', value: `${Math.abs(rot).toFixed(0)}° toward the ${rot * sg >= 0 ? (sideR ? 'left' : 'right') : sideR ? 'right' : 'left'}` });
    r.push({ label: 'Length of the tight muscle (mastoid to sternum and clavicle, measured on the posed bones)', value: show ? word(ch) : 'Answer hidden until the reveal', tone: show ? (ch > 2 ? 'ok' : ch < -2 ? 'warn' : undefined) : undefined, bar: { share: clamp(0.5 + ch / 40, 0, 1), color: '#dc2626' } });
    r.push({ label: 'Why', value: 'One sternocleidomastoid tilts the head to its own side and turns the face to the other; a short, fibrous muscle holds the head that way, and the stretch reverses both movements' });
    r.push({ label: 'Care', value: 'Gentle stretching, positioning and handling that encourage turning toward the tight side, taught to the family; release surgery for the few that do not respond or present after about 12 months. Check the hips: hip dysplasia comes with it in up to 20%' });
    r.push({ label: 'Model', value: 'Adult bones scaled to a baby\'s proportions; the muscle is drawn as a band between the attachments found on the bones; the size of the tilt and turn is a teaching value' });
  }

  // ================= scoliosis bracing =================
  function brace(r: Readout[], show: boolean) {
    const C = clamp(num('cobb', 30), 0, 60);
    const risser = clamp(Math.round(num('risser', 1)), 0, 5);
    const hours = clamp(num('hours', 18), 0, 23);
    const braceOn = tAnim !== undefined ? fract(tAnim / 6) > 0.4 : values.brace !== false;
    const corr = braceOn ? 0.4 : 0; // in-brace correction (teaching value)
    const Ci = C * (1 - corr);
    const shape = childShape(rig, 12);
    const d = newDofs();
    spread(d.lat, 'T11', 'T8', 0.5 * Ci);
    spread(d.lat, 'T7', 'T5', 0.5 * Ci);
    spread(d.lat, 'T4', 'T1', -0.45 * Ci);
    spread(d.lat, 'L4', 'T12', -0.55 * Ci);
    spread(d.twist, 'T10', 'T6', -0.5 * Ci);
    applyDofs(rig, d);
    plant(rig);
    const vDir = (l: Level, v: THREE.Vector3) => v.clone().transformDirection(rig.level[l].matrixWorld);
    const tiltOf = (l: Level) => { const x = vDir(l, V(1, 0, 0)); return Math.atan2(x.dot(vDir('L5', V(0, 1, 0))), x.dot(V(1, 0, 0))) / D2R; };
    const tl = LV.map((l) => ({ l, t: tiltOf(l) }));
    let best = { a: tl[0], b: tl[0], c: 0 };
    for (let i = LV.indexOf('T12'); i <= LV.indexOf('T1'); i++) for (let j = i + 1; j <= LV.indexOf('T1'); j++) { const c = Math.abs(tl[i].t - tl[j].t); if (c > best.c) best = { a: tl[i], b: tl[j], c }; }
    const sc = rig.root.scale.x;
    // brace shell and pads; three-point forces (thoracic curve convex to the right)
    const apex = wp(rig.level.T8), top = wp(rig.level.T3), low = wp(rig.level.L3);
    const halfW = 0.15 * sc / 0.85;
    if (braceOn) {
      shell.visible = true;
      const pel = wp(rig.pelvis);
      const h = top.y - pel.y + 0.02;
      shell.scale.set(halfW * 1.1, h, 0.11 * sc / 0.85);
      shell.position.set(apex.x * 0.3, pel.y + h / 2 - 0.04, apex.z);
    }
    const Fa = 60; // force at the apex pad, N (teaching value)
    const dTop = Math.abs(top.y - apex.y), dLow = Math.abs(apex.y - low.y);
    const Ft = (Fa * dLow) / (dTop + dLow), Fl = (Fa * dTop) / (dTop + dLow);
    const L = (f: number) => 0.06 + 0.12 * (f / 60);
    const pR = V(apex.x - halfW, apex.y, apex.z), pT = V(top.x + halfW * 0.8, top.y, top.z), pL = V(low.x + halfW * 0.9, low.y, low.z);
    if (braceOn) {
      for (const [i, p] of [pR, pT, pL].entries()) { pads[i].visible = true; pads[i].scale.setScalar(sc / 0.85); pads[i].position.copy(p); }
      arrows[0].set(pR.clone().add(V(-L(Fa), 0, 0)), V(L(Fa), 0, 0), show ? `Pad at the apex (right ribs): ${Math.round(Fa)} N` : 'Pad at the apex (right ribs)', true);
      arrows[1].set(pT.clone().add(V(L(Ft), 0, 0)), V(-L(Ft), 0, 0), show ? `Counter-pad high on the left: ${Math.round(Ft)} N` : 'Counter-pad high on the left', true);
      arrows[2].set(pL.clone().add(V(L(Fl), 0, 0)), V(-L(Fl), 0, 0), show ? `Counter-pad low on the left: ${Math.round(Fl)} N` : 'Counter-pad low on the left', true);
    }
    const epl = (l: Level, topEnd: boolean, mi: number, text: string) => {
      const g = rig.level[l];
      const c = g.localToWorld(V(0, topEnd ? 0.012 : -0.01, -0.03));
      const x = vDir(l, V(1, 0, 0));
      meas[mi].set(c.clone().addScaledVector(x, -0.1 * sc), c.clone().addScaledVector(x, 0.1 * sc), text, best.c > 1);
    };
    epl(best.b.l, true, 0, `Upper end vertebra: ${best.b.l}`);
    epl(best.a.l, false, 1, `Lower end vertebra: ${best.a.l}`);
    names[0].set(wp(rig.vertex).add(V(0, 0.05, 0)), `Adolescent of about 12 years (${Math.round(shape.cm)} cm; scaled adult bones)`, true);
    names[1].set(apex.clone().add(V(0, 0, -0.06)), 'Thoracic curve: convex to the right, apex near T8', C > 1);
    names[2].set(wp(rig.pelvis).add(V(0, 0.03, -0.09)), `Pelvis (iliac crest: Risser grade ${risser})`, true);
    if (braceOn) names[3].set(shell.position.clone().add(V(halfW * 1.2, 0.1, 0)), 'Brace shell (drawing)', true);
    const indicated = C >= 20 && C <= 40 && risser <= 2;
    const success = !braceOn ? 48 : hours <= 6 ? 41 : hours >= 13 ? 91 : Math.round(41 + ((hours - 6) / 7) * 50);
    r.push({ label: 'Cobb angle out of the brace (set)', value: `${Math.round(C)}°` });
    r.push({ label: braceOn ? 'Cobb angle in the brace (measured on the posed vertebrae)' : 'Cobb angle (measured on the posed vertebrae)', value: show ? `${Math.round(best.c)}° (end vertebrae ${best.b.l} and ${best.a.l})` : 'Answer hidden until the reveal', tone: show ? (best.c >= 40 ? 'bad' : best.c >= 20 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Growth left (Risser grade: ossification of the iliac crest, 0 to 5)', value: risser <= 2 ? `${risser}: much growth left, high risk of progression` : `${risser}: little growth left`, bar: { share: (5 - risser) / 5, color: '#0d9488' } });
    r.push({ label: 'Bracing indicated? (the BrAIST trial group)', value: indicated ? 'Yes: Cobb 20–40° in a growing child (Risser 0–2, age 10–15)' : C < 20 ? 'Usually watched: curve under 20°' : C > 40 ? 'Curve over 40°: bracing works less well; 50° or more is the usual threshold for surgery' : 'Little growth left: progression less likely', tone: indicated ? 'ok' : undefined });
    if (braceOn) r.push({ label: 'Three-point forces (pad at the apex, counter-pads above and below)', value: show ? `Apex ${Math.round(Fa)} N = ${Math.round(Ft)} N + ${Math.round(Fl)} N; each counter-force shares the apex force in inverse proportion to its distance (statics)` : 'Answer hidden until the reveal' });
    r.push({ label: 'Chance of not reaching 50° (BrAIST)', value: show ? `About ${success}%${braceOn ? ` with ${hours} hours a day` : ' without a brace'}` : 'Answer hidden until the reveal', bar: show ? { share: success / 100, color: success > 70 ? '#16a34a' : '#f59e0b' } : undefined });
    r.push({ label: 'BrAIST results', value: '72% success with the brace and 48% with observation; 41% when it was hardly worn (0–6 hours a day) against about 90–93% at 13 hours or more a day. Values between 6 and 13 hours are drawn on a straight line (teaching)' });
    r.push({ label: 'Teaching values', value: 'The 60 N apex force, the in-brace correction of 40% (a Boston-type brace corrected thoracic curves about four times more than a Milwaukee brace\'s 10%), the curve shape; the shell and pads are drawings' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'gmfcs') gmfcs(r, show);
    else if (mode === 'reflex') reflex(r, show);
    else if (mode === 'tort') tort(r, show);
    else if (mode === 'brace') brace(r, show);
    else cp(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t > 0 ? t : undefined;
      update();
    },
    readouts: () => out,
  };
}
