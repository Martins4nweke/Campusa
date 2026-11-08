// Postural drainage on the real bronchial tree (stage 68): the Z-Anatomy trachea, main, lobar and segmental bronchi and the lobes of
// the lungs (atlas thorax organ file) are carried by the thorax of the whole-body rig. The body is posed in the position chosen
// (sitting, leaning forward, lying on the back, the front or a side, with the foot of the bed raised); for the segment chosen, the
// direction of its bronchus (from the nearer to the farther end, measured on the mesh) is compared with gravity: a segment drains
// when its bronchus points downhill, toward the main airway, which is measured as the angle from straight down. Of the positions
// offered, the one that points the bronchus most nearly downhill is found from the same measurement.
// Sources for the usual positions are two teaching pages that differ in places (said on screen); where they agree the position is
// marked; where they differ, or say nothing, the model's own measurement is the guide. No head-down tilt is advised for anyone here.
// Not shown: the segments' lung tissue (only the bronchus and the lobe), the pillows and bed, the person's tolerance of the position.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, zeroLeg, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

type Seg = { id: string; label: string; side: 'right' | 'left'; mesh: RegExp; lobe: RegExp; src: { pos: string; tilt: number; text: string } | null };
const L = (s: string) => new RegExp(s);
export const SEGMENTS: Seg[] = [
  { id: 'r-apical', label: 'Right upper lobe, apical segment (BI)', side: 'right', mesh: L('^Apical segmental bronchus of right lung'), lobe: L('^Superior lobe of right lung'), src: { pos: 'sit', tilt: 0, text: 'Sitting upright (both sources).' } },
  { id: 'r-post', label: 'Right upper lobe, posterior segment (BII)', side: 'right', mesh: L('^Posterior segmental bronchus of right lung'), lobe: L('^Superior lobe of right lung'), src: { pos: 'sitfwd', tilt: 0, text: 'Sitting, leaning forward about 30° over a pillow (both sources).' } },
  { id: 'r-ant', label: 'Right upper lobe, anterior segment (BIII)', side: 'right', mesh: L('^Anterior segmental bronchus of right lung'), lobe: L('^Superior lobe of right lung'), src: { pos: 'supine', tilt: 0, text: 'Lying flat on the back, a pillow under the knees (both sources).' } },
  { id: 'r-lat', label: 'Right middle lobe, lateral segment (BIV)', side: 'right', mesh: L('^Lateral segmental bronchus of right lung \\(BIV\\)'), lobe: L('^Middle lobe of right lung'), src: { pos: 'left-back', tilt: 15, text: 'Lying on the left side (right side up), turned about a quarter back, foot of the bed raised (one source gives 15°, the other about 12 inches).' } },
  { id: 'r-med', label: 'Right middle lobe, medial segment (BV)', side: 'right', mesh: L('^Medial segmental bronchus of right lung \\(BV\\)'), lobe: L('^Middle lobe of right lung'), src: { pos: 'left-back', tilt: 15, text: 'As for the lateral segment of the middle lobe.' } },
  { id: 'r-sup', label: 'Right lower lobe, superior segment (BVI)', side: 'right', mesh: L('^Superior segmental bronchus of right lung'), lobe: L('^Inferior lobe of right lung'), src: { pos: 'prone', tilt: 0, text: 'Lying on the front, flat, a pillow under the hips (one source adds a pillow under the abdomen).' } },
  { id: 'r-medbasal', label: 'Right lower lobe, medial basal segment (BVII)', side: 'right', mesh: L('^Medial basal segmental bronchus of right lung'), lobe: L('^Inferior lobe of right lung'), src: null },
  { id: 'r-antbasal', label: 'Right lower lobe, anterior basal segment (BVIII)', side: 'right', mesh: L('^Anterior basal segmental bronchus of right lung'), lobe: L('^Inferior lobe of right lung'), src: { pos: 'supine', tilt: 30, text: 'The two sources differ: one has the person on the back with the foot of the bed raised (18 inches), the other on the side with a pillow behind (30°). Use the measurement.' } },
  { id: 'r-latbasal', label: 'Right lower lobe, lateral basal segment (BIX)', side: 'right', mesh: L('^Lateral basal segmental bronchus of right lung'), lobe: L('^Inferior lobe of right lung'), src: { pos: 'left-side', tilt: 30, text: 'Lying on the opposite side so that the affected lung is uppermost, foot of the bed raised (one source gives 30°; the other gives no figure).' } },
  { id: 'r-postbasal', label: 'Right lower lobe, posterior basal segment (BX)', side: 'right', mesh: L('^Posterior basal segmental bronchus of right lung'), lobe: L('^Inferior lobe of right lung'), src: { pos: 'prone', tilt: 30, text: 'Lying on the front with the lower body raised (no figure in the source; 30° is a teaching value).' } },
  { id: 'l-apicopost', label: 'Left upper lobe, apicoposterior segment (BI+II)', side: 'left', mesh: L('^Apicoposterior segmental bronchus of left lung'), lobe: L('^Superior lobe of left lung'), src: { pos: 'sit', tilt: 0, text: 'Sitting upright, then leaning forward (the apical and posterior positions).' } },
  { id: 'l-ant', label: 'Left upper lobe, anterior segment (BIII)', side: 'left', mesh: L('^Anterior segmental bronchus of left lung'), lobe: L('^Superior lobe of left lung'), src: { pos: 'supine', tilt: 0, text: 'Lying flat on the back (both sources).' } },
  { id: 'l-suplin', label: 'Left upper lobe, superior lingular segment (BIV)', side: 'left', mesh: L('^Superior lingular segmental bronchus of left lung'), lobe: L('^Superior lobe of left lung'), src: { pos: 'right-back', tilt: 15, text: 'Lying on the right side (left side up), turned about a quarter back, foot of the bed raised (one source gives 15°).' } },
  { id: 'l-inflin', label: 'Left upper lobe, inferior lingular segment (BV)', side: 'left', mesh: L('^Inferior lingular segmental bronchus of left lung'), lobe: L('^Superior lobe of left lung'), src: { pos: 'right-back', tilt: 15, text: 'As for the superior lingular segment.' } },
  { id: 'l-sup', label: 'Left lower lobe, superior segment (BVI)', side: 'left', mesh: L('^Superior segmental bronchus of left lung'), lobe: L('^Inferior lobe of left lung'), src: { pos: 'prone', tilt: 0, text: 'Lying on the front, flat, a pillow under the hips.' } },
  { id: 'l-medbasal', label: 'Left lower lobe, medial basal segment (BVII)', side: 'left', mesh: L('^Medial basal segmental bronchus of left lung'), lobe: L('^Inferior lobe of left lung'), src: null },
  { id: 'l-antbasal', label: 'Left lower lobe, anterior basal segment (BVIII)', side: 'left', mesh: L('^Anterior basal segmental bronchus of left lung'), lobe: L('^Inferior lobe of left lung'), src: { pos: 'supine', tilt: 30, text: 'The two sources differ (back with the foot of the bed raised, or the side with a pillow behind). Use the measurement.' } },
  { id: 'l-latbasal', label: 'Left lower lobe, lateral basal segment (BIX)', side: 'left', mesh: L('^Lateral basal segmental bronchus of left lung'), lobe: L('^Inferior lobe of left lung'), src: { pos: 'right-side', tilt: 30, text: 'Lying on the opposite side so that the affected lung is uppermost, foot of the bed raised (one source gives 30°).' } },
  { id: 'l-postbasal', label: 'Left lower lobe, posterior basal segment (BX)', side: 'left', mesh: L('^Posterior basal segmental bronchus of left lung'), lobe: L('^Inferior lobe of left lung'), src: { pos: 'prone', tilt: 30, text: 'Lying on the front with the lower body raised (no figure in the source; 30° is a teaching value).' } },
];
/** body positions: roll about the long axis from lying on the back (positive toward the left side down), or sitting */
export const POSITIONS: Record<string, { label: string; roll: number; sit?: boolean; lean?: number }> = {
  sit: { label: 'Sitting upright', roll: 0, sit: true },
  sitfwd: { label: 'Sitting, leaning forward 30°', roll: 0, sit: true, lean: 30 },
  supine: { label: 'Lying on the back', roll: 0 },
  prone: { label: 'Lying on the front', roll: 180 },
  'left-side': { label: 'Lying on the left side', roll: 90 },
  'right-side': { label: 'Lying on the right side', roll: -90 },
  'left-back': { label: 'Left side down, a quarter turn back', roll: 45 },
  'right-back': { label: 'Right side down, a quarter turn back', roll: -45 },
  'left-front': { label: 'Left side down, a quarter turn forward', roll: 135 },
  'right-front': { label: 'Right side down, a quarter turn forward', roll: -135 },
};
const SUPINE_Q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
/** the rotation of the body (atlas frame to the room) for a position and a foot-up tilt */
const poseQ = (pos: string, tilt: number) => {
  const P = POSITIONS[pos] ?? POSITIONS.supine;
  if (P.sit) return new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (P.lean ?? 0) * D2R);
  const roll = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), P.roll * D2R);
  const bed = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -tilt * D2R); // the foot of the bed up
  return bed.multiply(SUPINE_Q.clone().multiply(roll));
};
const NAMES = /^(Trachea|Right main bronchus|Left main bronchus|(Right|Left) (superior|inferior) lobar bronchus|Middle lobar bronchus \(right\)|Intermediate bronchus \(right\)|.* segmental bronchus of (right|left) lung.*|(Superior|Inferior|Middle) lobe of (right|left) lung)$/;

export async function buildDrainage(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadOrgans = async () => {
    const out = new Map<string, THREE.Mesh>();
    try {
      const g = await loader.loadAsync(`${bases.base}/thorax/organ.glb`);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (!NAMES.test(nm) || out.has(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        out.set(nm, m);
      });
    } catch { /* said on screen */ }
    return out;
  };
  const [parts, organs] = await Promise.all([loadParts(bases), loadOrgans()]);
  const rig: Rig = buildRig(parts);
  const root = new THREE.Group();
  const bed = new THREE.Group();
  root.add(bed);
  bed.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const host = rig.level.T6;
  const at = (host.userData.at as THREE.Vector3 | undefined) ?? V();
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const faint = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.2, depthWrite: false });
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
  const lungMat = mat(0xf3c1c1, 0.14), lobeMat = mat(0xf59e9e, 0.32), airMat = mat(0xcbd5e1, 0.9), hotMat = mat(0xdc2626, 1);
  for (const [nm, m] of organs) { m.position.copy(at).negate(); m.renderOrder = /lobe of/.test(nm) ? 5 : 8; host.add(m); }
  const ok = organs.size > 20;

  // ---------- the direction of each segmental bronchus, measured on its mesh (atlas frame) ----------
  const trachea = organs.get('Trachea');
  const carina = (() => {
    if (!trachea) return V();
    const a = trachea.geometry.getAttribute('position') as THREE.BufferAttribute;
    let lo = Infinity, p = V();
    for (let i = 0; i < a.count; i++) if (a.getY(i) < lo) { lo = a.getY(i); p = V(a.getX(i), a.getY(i), a.getZ(i)); }
    return p;
  })();
  const axisOf = (m: THREE.Mesh) => {
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pts: { p: THREE.Vector3; d: number }[] = [];
    for (let i = 0; i < a.count; i++) { const p = V(a.getX(i), a.getY(i), a.getZ(i)); pts.push({ p, d: p.distanceTo(carina) }); }
    pts.sort((x, y) => x.d - y.d);
    const k = Math.max(3, Math.floor(pts.length * 0.15));
    const near = pts.slice(0, k).reduce((s, q) => s.add(q.p), V()).multiplyScalar(1 / k);
    const far = pts.slice(-k).reduce((s, q) => s.add(q.p), V()).multiplyScalar(1 / k);
    return { dir: far.clone().sub(near).normalize(), near, far };
  };
  const segMesh = (s: Seg) => [...organs.entries()].find(([n]) => s.mesh.test(n))?.[1];
  // mucus leaves a segment toward the carina, so the way it flows is from the far end of the bronchus to the near end
  const angleDown = (dir: THREE.Vector3, q: THREE.Quaternion) => Math.acos(clamp(dir.clone().negate().applyQuaternion(q).dot(V(0, -1, 0)), -1, 1)) / D2R;

  // ---------- marks ----------
  const names = Array.from({ length: 6 }, () => nameTag());
  const arrows = [forceArrow('#7c3aed', 0.004), forceArrow('#0f766e', 0.004)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const hideAll = () => { for (const n of names) n.object.visible = false; for (const a of arrows) { a.object.visible = false; a.label.visible = false; } for (const t of notes) t.object.visible = false; };

  function view(r: Readout[], show: boolean) {
    const seg = SEGMENTS.find((s) => s.id === str('seg', 'r-apical')) ?? SEGMENTS[0];
    const pos = POSITIONS[str('pos', 'sit')] ? str('pos', 'sit') : 'sit';
    const P = POSITIONS[pos];
    const tilt = P.sit ? 0 : clamp(tAnim === undefined ? num('tilt', 0) : 17 * (0.5 - 0.5 * Math.cos((tAnim / 4) * Math.PI * 2)), 0, 35);
    // posing
    const d = newDofs();
    if (P.sit && !P.lean) { d.legs[0] = { ...zeroLeg(), flex: 90, knee: 90 }; d.legs[1] = { ...zeroLeg(), flex: 90, knee: 90 }; }
    d.keepLegsVertical = false;
    applyDofs(rig, d);
    const q = poseQ(pos, tilt);
    // the bed carries the foot-up tilt; the body keeps its own position on it
    const bedQ = P.sit ? new THREE.Quaternion() : new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -tilt * D2R);
    const bodyQ = P.sit ? q : SUPINE_Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), P.roll * D2R));
    bed.quaternion.copy(bedQ); bed.position.set(0, 0, 0);
    rig.root.quaternion.copy(bodyQ); rig.root.position.set(0, 0, 0);
    bed.updateMatrixWorld(true);
    // centre on the middle of the chest
    const chest = wp(rig.level.T6);
    bed.position.add(V(0, 1.0, 0).sub(chest));
    bed.updateMatrixWorld(true);
    for (const m of allMeshes) m.material = faint;
    const chosen = segMesh(seg);
    const lobe = [...organs.entries()].find(([n]) => seg.lobe.test(n))?.[1];
    for (const [nm, m] of organs) {
      m.visible = true;
      if (/lobe of/.test(nm)) m.material = m === lobe ? lobeMat : lungMat;
      else m.material = m === chosen ? hotMat : airMat;
    }
    const ax = chosen ? axisOf(chosen) : null;
    const worldQ = bed.quaternion.clone().multiply(rig.root.quaternion);
    const ang = ax ? angleDown(ax.dir, worldQ) : NaN;
    const verdict = !ax ? '' : ang < 30 ? 'drains well: its bronchus slopes steeply down toward the windpipe' : ang < 60 ? 'drains fairly: its bronchus slopes partly down toward the windpipe' : ang < 90 ? 'drains poorly: its bronchus is nearly level' : 'does not drain: mucus would have to climb to reach the windpipe';
    if (ax && chosen) {
      const p0 = wp(rig.level.T6).clone();
      const segW = (p: THREE.Vector3) => root.worldToLocal(host.localToWorld(p.clone().sub(at)));
      const a = segW(ax.near), b = segW(ax.far);
      const nm = seg.label.split(',')[1]?.trim() ?? seg.label;
      names[0].set(a.clone().lerp(b, 0.5), `${nm.charAt(0).toUpperCase()}${nm.slice(1)}: bronchus`, true);
      const flowW = a.clone().sub(b).normalize();
      arrows[0].set(b.clone(), flowW.multiplyScalar(0.07), 'Way the mucus must flow (toward the windpipe)', true);
      arrows[1].set(p0.clone().add(V(-0.28, 0.2, 0)), V(0, -0.12, 0), 'Gravity', true);
    }
    if (carina) names[1].set(root.worldToLocal(host.localToWorld(carina.clone().sub(at))), 'Carina (where the trachea divides)', true);
    notes[0].set(wp(rig.level.T6).add(V(0.0, 0.3, 0)), `${P.label}${P.sit ? '' : tilt > 0 ? `, foot of the bed raised ${Math.round(tilt)}°` : ', bed flat'}`, true);
    // the best of the positions offered at this tilt, from the same measurement
    const offer = Object.keys(POSITIONS).map((k) => ({ k, a: ax ? angleDown(ax.dir, POSITIONS[k].sit ? poseQ(k, 0) : poseQ(k, tilt)) : 180 })).sort((x, y) => x.a - y.a);
    r.push({ label: 'Segment', value: seg.label });
    r.push({ label: 'Position', value: `${P.label}${P.sit ? '' : tilt > 0 ? `, foot of the bed raised ${Math.round(tilt)}°` : ', bed flat'}` });
    r.push({ label: 'Mucus flow against gravity', value: ax ? `${Math.round(ang)}° from straight down (the way mucus must flow, measured on the bronchus mesh): this segment ${verdict}.` : 'The bronchus mesh did not load.', tone: ax && ang < 45 ? 'ok' : 'warn' });
    r.push({ label: 'Best position offered here', value: show && ax ? `${POSITIONS[offer[0].k].label} (${Math.round(offer[0].a)}° from straight down), then ${POSITIONS[offer[1].k].label} (${Math.round(offer[1].a)}°)${tilt > 0 ? ` at this bed tilt` : ' on a flat bed (raise the foot of the bed to see the lying positions improve)'}.` : 'Reveal to see' });
    r.push({ label: 'Position in the teaching sources', value: seg.src ? `${POSITIONS[seg.src.pos].label}${seg.src.tilt ? `, foot of the bed raised about ${seg.src.tilt}°` : ''}. ${seg.src.text}` : 'Not given by the sources used here; use the measurement above.' });
    if (seg.src && ax) {
      const sp = seg.src.pos, sa = angleDown(ax.dir, POSITIONS[sp].sit ? poseQ(sp, 0) : poseQ(sp, seg.src.tilt));
      r.push({ label: 'The sourced position on this model', value: `${Math.round(sa)}° from straight down in the position the teaching pages give. ${sa < 45 ? 'The measurement agrees with the sources.' : 'The measurement does not agree well with the sources here: each bronchus is drawn as one straight line from its first to its last part, but real segmental bronchi curve and branch, so treat the position in the sources as the guide and the number as a rough check.'}` });
    }
    r.push({ label: 'Why it works', value: 'Gravity moves mucus toward the main airway only when the segmental bronchus slopes down toward it; the position is chosen to make the bronchus of the affected segment point downhill. The positions in textbooks and teaching pages differ in places and in the tilt they give; the measurement on the model shows the reason for each.' });
    r.push({ label: 'Take care', value: 'Not every person can be tipped head down or lain flat. Teaching pages list as reasons not to use postural drainage, among others: coughing up blood, heart failure or lung water, a recent heart attack or surgery, a head or spinal injury, raised pressure in the head, unstable blood pressure and a high risk of aspiration. Stop if the person becomes breathless, dizzy or in pain.' });
    r.push({ label: 'Not shown', value: 'The lung tissue of each segment (only the lobe and the bronchus are drawn), the pillows, the bed and the percussion or vibration that is given; the person\'s tolerance of the position. A sitting position is drawn without a chair.' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (!ok) r.push({ label: 'Note', value: 'The airway meshes did not load, so this view cannot be drawn.' });
    else view(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
