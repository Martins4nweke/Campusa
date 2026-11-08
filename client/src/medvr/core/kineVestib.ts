// The balance organ in the skull (stage 68): the real Z-Anatomy semicircular canals, vestibule and cochlea (atlas head and neck
// organ file) carried by the skull of the whole-body rig, with the skull drawn see-through. The plane of each canal is measured
// on the mesh (the direction at right angles to its ring); how much a head turn stimulates a canal is the part of the turn
// that lies in that plane. Which way is "excited" for each canal follows the standard push-pull pairs (right turn excites the
// right lateral canal; nose down excites both anterior canals; right ear down excites the right anterior and left posterior).
//   mode 'canals'  the six canals, a head turn about an axis of your choice, the fluid lag in each canal, what each one signals.
//   mode 'bppv'    benign paroxysmal positional vertigo: debris (canaliths) in the right or left posterior canal falls with gravity
//                  as the head is moved through the Dix-Hallpike test or the Epley manoeuvre; the canal and the debris turn with
//                  the head, and the debris position is found by letting it slide down the measured centre line of the canal.
//   mode 'hit'     head impulse test: a small quick head turn while the person looks at the examiner's nose; the eyes either stay
//                  on the target (normal) or are carried off it and need a catch-up saccade (weak canal on the side turned to).
// Teaching values (said on screen): the size of the head turn drawn, the debris size and place, the eye speeds. What the model does
// not show: the cupula and the hair cells (too small for the atlas), the utricle and saccule, the examiner's hands, the table.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

type Canal = { key: string; name: string; side: 'right' | 'left'; kind: 'lat' | 'ant' | 'post'; mesh: THREE.Mesh; pts: THREE.Vector3[]; c: THREE.Vector3; n: THREE.Vector3; canon: THREE.Vector3; ring: THREE.Vector3[]; ampulla: number };

/** the direction of least spread of a set of points (the normal of the plane of a ring) */
function planeNormal(pts: THREE.Vector3[], c: THREE.Vector3): THREE.Vector3 {
  const C = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  for (const p of pts) { const d = p.clone().sub(c); C[0] += d.x * d.x; C[1] += d.x * d.y; C[2] += d.x * d.z; C[3] += d.y * d.y; C[4] += d.y * d.z; C[5] += d.z * d.z; }
  const tr = C[0] + C[3] + C[5];
  // power iteration on (tr I - C): its largest direction is the smallest direction of C
  const M = [tr - C[0], -C[1], -C[2], tr - C[3], -C[4], tr - C[5]];
  let v = V(0.3, 0.5, 0.8).normalize();
  for (let i = 0; i < 60; i++) {
    v = V(M[0] * v.x + M[1] * v.y + M[2] * v.z, M[1] * v.x + M[3] * v.y + M[4] * v.z, M[2] * v.x + M[4] * v.y + M[5] * v.z).normalize();
  }
  return v;
}

/** The centre line of a canal as a ring of points (a circle is fitted in the plane; vertices are binned by angle and averaged). */
function centreLine(pts: THREE.Vector3[], c: THREE.Vector3, n: THREE.Vector3): THREE.Vector3[] {
  const u = Math.abs(n.y) < 0.9 ? V(0, 1, 0).cross(n).normalize() : V(1, 0, 0).cross(n).normalize();
  const w = n.clone().cross(u);
  const q = pts.map((p) => { const d = p.clone().sub(c); return { a: d.dot(u), b: d.dot(w), p }; });
  // algebraic circle fit
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0;
  for (const { a, b } of q) { const z = a * a + b * b; sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b; sz += z; sxz += a * z; syz += b * z; }
  const k = q.length;
  const det = 2 * ((sxx - sx * sx / k) * (syy - sy * sy / k) - (sxy - sx * sy / k) ** 2);
  const ca = det > 1e-18 ? ((sxz - sx * sz / k) * (syy - sy * sy / k) - (syz - sy * sz / k) * (sxy - sx * sy / k)) / det * 1 : 0;
  const cb = det > 1e-18 ? ((syz - sy * sz / k) * (sxx - sx * sx / k) - (sxz - sx * sz / k) * (sxy - sx * sy / k)) / det * 1 : 0;
  const centre = c.clone().addScaledVector(u, ca).addScaledVector(w, cb);
  const NB = 90;
  const sum: THREE.Vector3[] = Array.from({ length: NB }, () => V());
  const cnt = new Array(NB).fill(0);
  for (const { p } of q) {
    const d = p.clone().sub(centre);
    const th = Math.atan2(d.dot(w), d.dot(u));
    const i = Math.floor(((th + Math.PI) / (2 * Math.PI)) * NB) % NB;
    sum[i].add(p); cnt[i]++;
  }
  // the longest run of occupied bins (the canal does not close the circle where it joins the vestibule)
  let best = { s: 0, len: 0 };
  for (let s = 0; s < NB; s++) { if (!cnt[s] || cnt[(s + NB - 1) % NB]) continue; let l = 0; while (l < NB && cnt[(s + l) % NB]) l++; if (l > best.len) best = { s, len: l }; }
  const out: THREE.Vector3[] = [];
  for (let l = 0; l < best.len; l++) { const i = (best.s + l) % NB; out.push(sum[i].clone().multiplyScalar(1 / cnt[i])); }
  return out.length > 3 ? out : pts.slice(0, 4);
}

const CANON: Record<string, THREE.Vector3> = {
  'lat-right': V(0, -1, 0), 'lat-left': V(0, 1, 0),
  'ant-right': V(1, 0, 1).normalize(), 'post-left': V(1, 0, 1).normalize(),
  'ant-left': V(1, 0, -1).normalize(), 'post-right': V(1, 0, -1).normalize(),
};
const KIND: Record<string, string> = { lat: 'lateral (horizontal)', ant: 'anterior', post: 'posterior' };

export async function buildVestib(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'canals');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadCanals = async () => {
    const out = new Map<string, THREE.Mesh>();
    try {
      const g = await loader.loadAsync(`${bases.headBase}/head-neck/organ.glb`);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (!/^(Anterior|Lateral|Posterior) semicircular canal \((right|left)\)$|^(Vestibule|Cochlea) \((right|left)\)$/.test(nm) || out.has(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        out.set(nm, m);
      });
    } catch { /* the view says so below */ }
    return out;
  };
  const [parts, organ] = await Promise.all([loadParts(bases), loadCanals()]);
  const rig: Rig = buildRig(parts);
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const skull = rig.skull;
  const at = (skull.userData.at as THREE.Vector3 | undefined) ?? V();

  applyDofs(rig, newDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);

  // ---------- the skull see-through, the organ carried by it ----------
  const skullMeshes: THREE.Mesh[] = [];
  skull.traverse((o) => { if ((o as THREE.Mesh).isMesh) skullMeshes.push(o as THREE.Mesh); });
  const seeSkull = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.16, depthWrite: false });
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const boneMat = allMeshes.find((m) => !skullMeshes.includes(m))?.material as THREE.Material;
  const canalMat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const GREY = 0x94a3b8, RED = 0xdc2626, BLUE = 0x2563eb;
  const canals: Canal[] = [];
  const extras: THREE.Mesh[] = [];
  const SC = 4; // the canals are drawn four times larger than life, each ear about its own centre
  const earC = { right: V(), left: V() }; const earN = { right: 0, left: 0 };
  for (const [nm, m] of organ) {
    const sd = /\(right\)/.test(nm) ? 'right' : 'left';
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const cc = V(); for (let i = 0; i < a.count; i++) cc.add(V(a.getX(i), a.getY(i), a.getZ(i)));
    earC[sd].add(cc.multiplyScalar(1 / Math.max(1, a.count))); earN[sd]++;
  }
  earC.right.multiplyScalar(1 / Math.max(1, earN.right)); earC.left.multiplyScalar(1 / Math.max(1, earN.left));
  const big = (p: THREE.Vector3, sd: 'right' | 'left') => earC[sd].clone().add(p.clone().sub(earC[sd]).multiplyScalar(SC));
  for (const [nm, m] of organ) {
    const sd0 = /\(right\)/.test(nm) ? 'right' : 'left';
    m.scale.setScalar(SC);
    m.position.copy(at).negate().sub(earC[sd0].clone().multiplyScalar(SC - 1));
    skull.add(m);
    m.renderOrder = 7;
    const mm = /^(Anterior|Lateral|Posterior) semicircular canal \((right|left)\)$/.exec(nm);
    if (!mm) { m.material = canalMat(0xcbd5e1); (m.material as THREE.Material).transparent = true; (m.material as THREE.Material).opacity = 0.5; extras.push(m); continue; }
    const kind = mm[1] === 'Anterior' ? 'ant' : mm[1] === 'Lateral' ? 'lat' : 'post';
    const side = mm[2] as 'right' | 'left';
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += 2) pts.push(V(a.getX(i), a.getY(i), a.getZ(i)));
    const c = pts.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / pts.length);
    const canon = CANON[`${kind}-${side}`];
    let n = planeNormal(pts, c);
    if (n.dot(canon) < 0) n.negate();
    let ring = centreLine(pts, c, n);
    { const rc = ring.reduce((a, q) => a.add(q), V()).multiplyScalar(1 / ring.length); const n2 = planeNormal(ring, rc); if (n2.dot(canon) < 0) n2.negate(); n = n2; ring = centreLine(pts, c, n); }
    // the ampulla is at the lower end of the posterior canal (and the front or outer end of the others); the lower end is used for the posterior canal
    const rad = (i: number) => { let t = 0, k = 0; for (const p of pts) if (p.distanceTo(ring[i]) < 0.0016) { t += p.distanceTo(ring[i]); k++; } return k ? t / k : 0; };
    const e0 = (rad(0) + rad(1) + rad(2)) / 3, e1 = (rad(ring.length - 1) + rad(ring.length - 2) + rad(ring.length - 3)) / 3;
    const ampulla = e0 >= e1 ? 0 : ring.length - 1; // the ampulla is the wider end
    canals.push({ key: `${kind}-${side}`, name: `${side === 'right' ? 'Right' : 'Left'} ${KIND[kind]} canal`, side, kind, mesh: m, pts, c, n, canon, ring, ampulla });
    m.material = canalMat(GREY);
  }
  const canalOf = (k: string) => canals.find((c) => c.key === k);
  const have = canals.length === 6;

  // ---------- marks ----------
  const names = Array.from({ length: 9 }, () => nameTag());
  const dots = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.0016));
  const arrows = Array.from({ length: 7 }, (_, i) => forceArrow(i === 6 ? '#7c3aed' : '#0f766e', 0.0014));
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const debris = new THREE.Mesh(new THREE.SphereGeometry(0.0017, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false }));
  debris.renderOrder = 12; debris.visible = false;
  skull.add(debris);
  const gaze = [0, 1].map(() => { const g = new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, 1)]); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x16a34a, depthTest: false })); l.visible = false; l.renderOrder = 11; l.frustumCulled = false; add(l); return l; });
  const target = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 10), new THREE.MeshBasicMaterial({ color: 0xdc2626, depthTest: false }));
  target.visible = false; target.renderOrder = 12; add(target);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.3), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false; add(plinth);
  const hideAll = () => {
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const t of notes) t.object.visible = false;
    debris.visible = false; gaze.forEach((g) => (g.visible = false)); target.visible = false; plinth.visible = false;
  };

  // ---------- placing the body ----------
  const STAND = new THREE.Quaternion();
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const setRoot = (q: THREE.Quaternion) => { rig.root.quaternion.copy(q); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };
  const centreOnEars = () => { const p = canalsWorld(); rig.root.position.add(V(0, 1.0, 0).sub(p)); rig.root.updateMatrixWorld(true); };
  /** the centre of the six canals now, in the view */
  const canalsWorld = () => {
    skull.updateMatrixWorld(true);
    const s = V();
    for (const c of canals) s.add(root.worldToLocal(skull.localToWorld(c.c.clone().sub(at))));
    return s.multiplyScalar(1 / Math.max(1, canals.length));
  };
  const lieOn = () => {
    let lo = Infinity;
    for (const m of allMeshes) if (/Hip bone|Sacrum|Body of sternum/.test(m.name)) lo = Math.min(lo, new THREE.Box3().setFromObject(m).min.y);
    plinth.visible = true;
    plinth.position.set(0.05, root.worldToLocal(V(0, lo, 0)).y - 0.06, 0.55);
  };
  const D = (v: number) => `${Math.round(v)}°`;
  const showCanals = (colours: Record<string, number>) => {
    for (const c of canals) (c.mesh.material as THREE.MeshStandardMaterial).color.setHex(colours[c.key] ?? GREY), ((c.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(colours[c.key] ?? GREY));
  };
  const skullWorld = (p: THREE.Vector3) => root.worldToLocal(skull.localToWorld(p.clone().sub(at)));
  const bigW = (p: THREE.Vector3, c: Canal) => skullWorld(big(p, c.side));
  const setSkullLook = () => { for (const m of skullMeshes) if (!organ.has(m.name)) m.material = seeSkull; };

  // =====================================================================================================
  // canals
  const AXES: Record<string, { v: THREE.Vector3; pos: string; neg: string }> = {
    yaw: { v: V(0, -1, 0), pos: 'turning the head to the right', neg: 'turning the head to the left' },
    pitch: { v: V(1, 0, 0), pos: 'nodding the head down (nose down)', neg: 'tipping the head back (nose up)' },
    roll: { v: V(0, 0, 1), pos: 'tilting the head to the right (right ear down)', neg: 'tilting the head to the left (left ear down)' },
    ralp: { v: V(1, 0, 1).normalize(), pos: 'nose down and right ear down together (the right anterior and left posterior plane)', neg: 'nose up and left ear up together' },
    larp: { v: V(1, 0, -1).normalize(), pos: 'nose down and left ear down together (the left anterior and right posterior plane)', neg: 'nose up and right ear up together' },
  };
  function canalView(r: Readout[], show: boolean) {
    const ax = AXES[str('axis', 'yaw')] ?? AXES.yaw;
    const sp = tAnim === undefined ? clamp(num('speed', 60), -100, 100) / 100 : Math.sin((tAnim / 4) * Math.PI * 2);
    const w = ax.v.clone().multiplyScalar(Math.sign(sp));
    skull.quaternion.setFromAxisAngle(ax.v, sp * 35 * D2R);
    setSkullLook();
    rig.root.updateMatrixWorld(true);
    setRoot(STAND);
    skull.updateMatrixWorld(true);
    centreOnEars();
    const cols: Record<string, number> = {};
    const sig: string[] = [];
    names.forEach((n) => (n.object.visible = false));
    canals.forEach((c, i) => {
      const s = Math.abs(sp) < 0.02 ? 0 : w.dot(c.n);
      cols[c.key] = s > 0.2 ? RED : s < -0.2 ? BLUE : GREY;
      const word = Math.abs(sp) < 0.02 ? 'at rest' : s > 0.2 ? 'fires faster' : s < -0.2 ? 'fires slower' : 'little change';
      sig.push(`${c.name}: ${word}`);
      // the fluid lags behind the turning canal: it moves the other way round the ring
      const ring = c.ring;
      const mid = ring[Math.floor(ring.length / 2)];
      const t = ring[Math.min(ring.length - 1, Math.floor(ring.length / 2) + 1)].clone().sub(ring[Math.max(0, Math.floor(ring.length / 2) - 1)]).normalize();
      const dir = t.multiplyScalar(-Math.sign(s) * (Math.sign(ring[1].clone().sub(ring[0]).cross(ring[2].clone().sub(ring[1])).dot(c.n)) || 1));
      const from = bigW(mid, c);
      const vec = dir.applyQuaternion(skull.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(0.06 * Math.min(1, Math.abs(s)) * Math.abs(sp));
      arrows[i].set(from, vec, '', show && Math.abs(s) > 0.2 && Math.abs(sp) > 0.05);
      if (i < 6) names[i].set(bigW(c.c, c).add(V(c.side === 'right' ? -0.012 : 0.012, c.kind === 'lat' ? -0.004 : c.kind === 'ant' ? 0.012 : 0.0, 0)), `${c.name}: ${word}`, c.side === 'right' || Math.abs(sp) < 0.02);
    });
    showCanals(cols);
    const headDir = ax.v.clone().multiplyScalar(Math.sign(sp) || 1).transformDirection(rig.root.matrixWorld);
    arrows[6].set(skullWorld(V(0, 0, 0).add(at)).add(V(0, 0.07, 0)), headDir.multiplyScalar(0.06), '', false);
    notes[0].set(skullWorld(at).add(V(0, 0.09, 0)), `Head ${Math.abs(sp) < 0.02 ? 'still' : `${D(Math.abs(sp) * 35)} ${sp > 0 ? 'turned' : 'turned the other way'}`}`, true);
    const eye = Math.abs(sp) < 0.02 ? 'The eyes stay still.' : `The eyes move the opposite way to the head (the vestibulo-ocular reflex), so the picture stays steady on the retina while you ${sp > 0 ? ax.pos : ax.neg}.`;
    r.push({ label: 'Head movement', value: Math.abs(sp) < 0.02 ? 'Still' : `${sp > 0 ? ax.pos : ax.neg} (${D(Math.abs(sp) * 35)} shown; teaching size)` });
    r.push({ label: 'What each canal does', value: sig.join('; ') });
    r.push({ label: 'The fluid', value: 'The canal turns with the head but the fluid inside (endolymph) lags behind, so it flows the opposite way round the canal (arrows) and bends the cupula, which signals the turn. A canal is stimulated by the part of the turn that lies in its own plane.' });
    r.push({ label: 'Push and pull', value: 'The canals work in pairs: when one ear\'s canal fires faster the matching canal in the other ear fires slower. The brain reads the difference between the two ears.' });
    r.push({ label: 'Eyes', value: eye });
    r.push({ label: 'Planes measured on the model', value: have ? `The right lateral canal's plane is tilted ${D(Math.acos(Math.abs(canalOf('lat-right')!.n.y)) / D2R)} from horizontal; the anterior and posterior canals stand at about 45° to the sides of the head (measured on the Z-Anatomy meshes).` : 'The canal meshes did not load.' });
    r.push({ label: 'Not shown', value: 'The cupulas and the hair cells (too small for the atlas), the utricle and saccule that sense straight-line movement and tilt (the vestibule is drawn but not animated), and the nerves. The size of the head turn is a teaching value; the colours show what the canals do while the head is moving this way.' });
  }

  // =====================================================================================================
  // BPPV: Dix-Hallpike and Epley
  type Pose = { name: string; roll: number; yaw: number; ext: number; supine: boolean; hold: string };
  const POSES = (m: number): Pose[] => [
    { name: 'Sitting upright, head turned 45° toward the affected ear', roll: 0, yaw: -45 * m, ext: 0, supine: false, hold: '' },
    { name: 'Lie back quickly, head hanging about 20° below horizontal, still turned 45° toward the affected ear (the Dix-Hallpike position)', roll: 0, yaw: -45 * m, ext: 20, supine: true, hold: 'hold 20 to 30 seconds' },
    { name: 'Turn the head 90° toward the unaffected side (45° past the middle)', roll: 0, yaw: 45 * m, ext: 20, supine: true, hold: 'hold about 20 seconds' },
    { name: 'Roll onto the unaffected side and turn the head a further 90° so that it is nearly face down', roll: 90 * m, yaw: 45 * m, ext: 20, supine: true, hold: 'hold 20 to 30 seconds' },
    { name: 'Sit up', roll: 0, yaw: 0, ext: 0, supine: false, hold: '' },
  ];
  function poseAt(p: Pose) {
    setRoot(STAND);
    skull.rotation.order = 'XYZ';
    skull.rotation.set(-p.ext * D2R, p.yaw * D2R, 0);
    if (p.supine) setRoot(SUPINE.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), p.roll * D2R)));
    skull.updateMatrixWorld(true);
  }
  // where the debris is along the canal (0 at the ampulla, 1 at the common crus end) at each step: the textbook path (a teaching drawing)
  const PATH = [0.15, 0.5, 0.75, 0.92, 1.0];
  function bppv(r: Readout[], show: boolean) {
    const ear = str('ear', 'right') === 'left' ? 'left' : 'right';
    const m = ear === 'right' ? 1 : -1;
    const poses = POSES(m);
    const maxStep = num('maxStep', 4);
    const step = clamp(Math.round(tAnim === undefined ? Number(str('step', String(num('step', 1)))) : Math.floor(((tAnim / 3) % (maxStep + 1)))), 0, maxStep);
    setSkullLook();
    const cn = canalOf(`post-${ear}`);
    poseAt(poses[step]);
    if (poses[step].supine) lieOn();
    centreOnEars();
    for (const mm of allMeshes) if (!skullMeshes.includes(mm)) mm.material = boneMat;
    setSkullLook();
    const cols: Record<string, number> = {};
    canals.forEach((c) => { cols[c.key] = c === cn ? 0xf97316 : GREY; });
    showCanals(cols);
    let move = '';
    if (cn) {
      const pos = (sv: number) => { const k = cn.ampulla === 0 ? sv : 1 - sv; return cn.ring[Math.round(clamp(k, 0, 1) * (cn.ring.length - 1))]; };
      const sNow = PATH[step], sPrev = PATH[Math.max(0, step - 1)];
      debris.position.copy(big(pos(sNow), cn.side)).sub(at);
      debris.visible = true;
      move = step === 0 ? 'The debris rests at the lowest part of the canal, near the ampulla, and the cupula is not bent.'
        : step === 4 ? 'The debris has left the canal through its upper end and settled in the vestibule (the central chamber), where it no longer bends the cupula as the head moves.'
        : step === 1 ? 'The debris slides away from the ampulla (the widened end that holds the cupula): this bends the cupula the way that excites the posterior canal, so the brain signals a turn that is not happening: vertigo and jerking eye movements (nystagmus).'
        : sNow > sPrev ? 'The debris keeps sliding along the canal toward its upper end, still away from the ampulla.' : 'The debris stays where it is.';
      dots[0].set(bigW(pos(sNow), cn), 'Debris (canalith)', true);
      names[0].set(bigW(cn.c, cn).add(V(m * -0.014, 0.02, 0)), `${cn.name} (affected)`, true);
      r.push({ label: 'Debris along the canal', value: `${Math.round(sNow * 100)}% of the way from the ampulla end to the upper end of the canal (teaching drawing)` });
    }
    notes[0].set(skullWorld(at).add(V(0, 0.1, 0)), `Step ${step + 1} of ${maxStep + 1}`, true);
    r.unshift({ label: 'Step', value: `${step + 1} of ${maxStep + 1}: ${poses[step].name}${poses[step].hold ? ` (${poses[step].hold})` : ''}` });
    r.push({ label: 'What the debris does', value: move || 'The canal did not load.' });
    r.push({ label: 'Affected ear', value: `${ear === 'right' ? 'Right' : 'Left'} posterior canal (drawn in orange, four times larger than life). Choose the other ear and every turn is the mirror image.` });
    if (maxStep === 1) {
      r.push({ label: 'The test (guideline)', value: 'The head is turned 45° toward the ear being tested and the person is moved quickly to lying with the head about 20° below horizontal. The vertigo and nystagmus start after a delay of about 5 to 20 seconds and settle within about 60 seconds of their start; the other ear is tested the same way (Bhattacharyya et al. 2017).' });
    } else {
      r.push({ label: 'The manoeuvre (guideline, Table 10)', value: 'Sit with the head turned 45° toward the affected ear; lie back quickly with the head hanging about 20° and hold 20 to 30 seconds; turn the head 90° toward the unaffected side and hold about 20 seconds; turn it a further 90° (nearly face down) and hold 20 to 30 seconds; sit up. The guideline advises treating posterior canal BPPV with a repositioning procedure and not advising postural restrictions afterwards (Bhattacharyya et al. 2017).' });
    }
    r.push({ label: 'Not shown', value: 'The cupula, the common crus and the utricle; the debris is a dot placed along the measured centre line of the real canal at the textbook position for each step (a teaching drawing, not a measurement of a living ear). Also not shown: the examiner\'s hands, the eyes and nystagmus, and the other canals\' roles.' });
  }

  // =====================================================================================================
  // head impulse test
  function hit(r: Readout[], show: boolean) {
    const weak = ['none', 'right', 'left'].includes(str('weak', 'none')) ? str('weak', 'none') : 'none';
    const toward = str('toward', 'right') === 'left' ? 'left' : 'right';
    const t = tAnim === undefined ? clamp(num('time', 40), 0, 100) / 100 : (tAnim % 4) / 4;
    const turn = toward === 'right' ? -1 : 1; // skull yaw sign (a right turn is about -y)
    const head = clamp(t / 0.35, 0, 1) * 10; // about 10° from the middle, quickly
    setSkullLook();
    const eyeAt = (x: number) => skullWorld(V(x, 0.1, 0.085).add(at));
    setRoot(STAND);
    skull.rotation.set(0, 0, 0);
    skull.updateMatrixWorld(true);
    centreOnEars();
    const rest = [eyeAt(-0.032), eyeAt(0.032)];
    const tgt = rest[0].clone().add(rest[1]).multiplyScalar(0.5).add(V(0, -0.02, 0.4));
    skull.rotation.set(0, turn * head * D2R, 0);
    skull.updateMatrixWorld(true);
    for (const mm of allMeshes) if (!skullMeshes.includes(mm)) mm.material = boneMat;
    setSkullLook();
    const carried = weak === toward;
    const saccade = t > 0.45;
    const lost = carried && !saccade;
    const weakCol = (c: Canal) => (c.kind === 'lat' && c.side === toward ? (weak === toward ? BLUE : RED) : GREY);
    canals.forEach((c) => { (c.mesh.material as THREE.MeshStandardMaterial).color.setHex(weakCol(c)); (c.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(weakCol(c)); });
    target.position.copy(tgt); target.visible = true;
    const fwd = V(0, 0, 1).applyQuaternion(skull.getWorldQuaternion(new THREE.Quaternion()));
    gaze.forEach((g, i) => {
      const e = eyeAt(i === 0 ? -0.032 : 0.032);
      const far = lost ? e.clone().addScaledVector(fwd, 0.4) : tgt.clone();
      g.geometry.setFromPoints([e, far]);
      g.visible = true;
      (g.material as THREE.LineBasicMaterial).color.setHex(lost && head > 1 ? 0xdc2626 : 0x16a34a);
    });
    names[0].set(tgt.clone().add(V(0, 0.03, 0)), 'Examiner\'s nose (the target)', true);
    names[1].set(eyeAt(toward === 'right' ? -0.032 : 0.032), 'Eye', true);
    notes[0].set(skullWorld(at).add(V(0, 0.1, 0)), `Head turned ${D(head)} ${toward}`, true);
    r.push({ label: 'Test', value: `Head impulse test: the examiner turns the head quickly, about 10° from the middle, unpredictably, while you look at the examiner's nose (turning ${toward} here).` });
    r.push({ label: 'Now', value: head < 0.5 ? 'The head is still at the middle.' : head < 9.9 ? 'The head is being turned quickly.' : saccade ? (carried ? 'The head has stopped: the eyes jump back to the nose (the catch-up saccade).' : 'The head has stopped and the eyes are still on the nose.') : 'The head has stopped.' });
    r.push({ label: 'Result', value: carried ? `Abnormal: the lateral canal on the ${toward} (blue) does not send a strong enough signal, so the eyes are carried off the nose with the head (red lines) and must jump back (green lines).` : weak === 'none' ? 'Normal: the canals send a strong signal, the eyes turn the opposite way to the head and stay on the nose (green lines).' : `Normal for this direction: the weak canal is on the ${weak}, so a turn to the ${toward} loads the healthy side and the eyes stay on the nose. Turn toward the ${weak} to see the abnormal result.`, tone: carried ? 'warn' : 'ok' });
    r.push({ label: 'Accuracy', value: 'By the bedside the test had a sensitivity of 71% (88% for a complete loss) and a specificity of 82% for a weak canal on one side in one study (Schubert et al. 2004, as summarised by the Shirley Ryan AbilityLab Rehabilitation Measures Database); other studies found lower sensitivity. A positive test points to a peripheral canal problem, but a normal test does not rule out a stroke, so it is used with other signs.' });
    r.push({ label: 'Not shown', value: 'The examiner\'s hands, the 30° neck bend used to bring the horizontal canals into the test plane, the eye movement itself (the lines show where the eyes point, drawn from an approximate eye position), and the brainstem pathway.' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (!have) r.push({ label: 'Note', value: 'The semicircular canals did not load, so this view cannot be drawn.' });
    else if (mode === 'bppv') bppv(r, show);
    else if (mode === 'hit') hit(r, show);
    else canalView(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v, mode }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
