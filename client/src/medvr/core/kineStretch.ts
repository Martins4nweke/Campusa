// Stretching, facilitation and traction (stage 67) on the atlas skeleton.
//   mode 'pnf'    PNF diagonals D1 and D2 for the arm or the leg (flexion or extension pattern): the whole limb moves through three
//                 movements at once and the hand or foot draws a diagonal path. Angles are teaching values, not measured ones.
//   mode 'tech'   PNF stretching and other ways of lengthening the hamstrings in lying: hold-relax, contract-relax, agonist-contract,
//                 muscle energy technique, static and dynamic stretching. The hip angle against time is drawn; the sizes of the gains are
//                 examples, not data (the review says the size differs between studies).
//   mode 'trac'   lumbar or cervical traction: the pull, the friction under the body and the force left to act on the spine, worked out
//                 from Winter's segment masses and a friction coefficient (teaching values). The vertebrae are not drawn moving apart.
// What is not shown is said on screen: the examiner's hands and grips, the shoulder blade, the wrist and fingers, and the true
// separation of the vertebrae.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, zeroArm, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { muscleBand, nameTag, pointMark } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const G = 9.81;
// Winter (2009) segment masses, share of body mass
const M = { head: 0.081, pelvis: 0.142, thigh: 0.1, shank: 0.0465, foot: 0.0145 };

type Tri = { flex: number; abd: number; rot: number };
/** Start and end of each diagonal (the flexion pattern runs a to b; the extension pattern runs b to a). Teaching values. */
const PAT: Record<string, Record<string, { a: Tri; b: Tri }>> = {
  arm: {
    d1: { a: { flex: -25, abd: 30, rot: -45 }, b: { flex: 140, abd: -20, rot: 45 } },
    d2: { a: { flex: -15, abd: -25, rot: -45 }, b: { flex: 20, abd: 150, rot: 45 } },
  },
  leg: {
    d1: { a: { flex: -10, abd: 30, rot: -25 }, b: { flex: 90, abd: -15, rot: 25 } },
    d2: { a: { flex: -10, abd: -15, rot: 25 }, b: { flex: 90, abd: 35, rot: -25 } },
  },
};

export async function buildStretch(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'pnf');
  const rig: Rig = buildRig(await loadParts(bases));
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
  const R = rig.arms[0], RL = rig.legs[0];
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const faint = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.3, depthWrite: false });
  const boneMat = allMeshes[0]?.material as THREE.Material;

  // ---------- marks ----------
  const names = Array.from({ length: 7 }, () => nameTag());
  const dots = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.006));
  const arrows = [forceArrow('#2563eb', 0.006), forceArrow('#dc2626', 0.006), forceArrow('#0f766e', 0.006), forceArrow('#7c2d12', 0.006)];
  const band = muscleBand('#b91c1c', 0.014);
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  add(band.object, band.label); labels.push(band.label);
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0x7c3aed, depthTest: false, transparent: true, opacity: 0.95 }));
  trail.renderOrder = 11; trail.frustumCulled = false; trail.visible = false;
  add(trail);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.3), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false;
  add(plinth);
  const hideAll = () => {
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    band.object.visible = false; band.label.visible = false;
    for (const t of notes) t.object.visible = false;
    trail.visible = false;
    plinth.visible = false;
  };

  // ---------- placing the body ----------
  const ANCHOR = V(0, 1.0, 0);
  const placeAt = (p: THREE.Vector3) => { rig.root.position.add(ANCHOR.clone().sub(p)); rig.root.updateMatrixWorld(true); };
  const setRoot = (q: THREE.Quaternion) => { rig.root.quaternion.copy(q); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };
  const STAND = new THREE.Quaternion();
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const axes = () => {
    const q = rig.root.quaternion;
    return { front: V(0, 0, 1).applyQuaternion(q), up: V(0, 1, 0).applyQuaternion(q), right: V(-1, 0, 0).applyQuaternion(q), head: V(0, 1, 0).applyQuaternion(q) };
  };
  const trunkBones = allMeshes.filter((m) => /Hip bone|Sacrum|Body of sternum/.test(m.name));
  const lieOn = (zc: number) => {
    let lo = Infinity;
    for (const m of trunkBones) lo = Math.min(lo, new THREE.Box3().setFromObject(m).min.y);
    plinth.visible = true;
    plinth.position.set(0.05, root.worldToLocal(V(0, lo, 0)).y - 0.06, zc);
  };
  const D = (v: number) => `${Math.round(v)}°`;

  // =====================================================================================================
  // PNF diagonals
  function pnf(r: Readout[], show: boolean) {
    const limb = str('limb', 'arm') === 'leg' ? 'leg' : 'arm';
    const pat = ['d1f', 'd1e', 'd2f', 'd2e'].includes(str('pat', 'd1f')) ? str('pat', 'd1f') : 'd1f';
    const diag = pat.slice(0, 2), flexion = pat[2] === 'f';
    const ph = tAnim === undefined ? clamp(num('phase', 100), 0, 100) / 100 : 0.5 - 0.5 * Math.cos(((tAnim / 5) % 1) * Math.PI * 2);
    const P = PAT[limb][diag];
    const from = flexion ? P.a : P.b, to = flexion ? P.b : P.a;
    const at = (t: number): Dofs => {
      const d = newDofs();
      const q = { flex: lerp(from.flex, to.flex, t), abd: lerp(from.abd, to.abd, t), rot: lerp(from.rot, to.rot, t) };
      if (limb === 'arm') d.arms[0] = { ...zeroArm(), flex: q.flex, abd: q.abd, rot: q.rot };
      else d.legs[0] = { ...zeroLeg(), flex: q.flex, abd: q.abd, rot: q.rot };
      d.keepLegsVertical = false;
      return d;
    };
    setRoot(STAND);
    const tip = () => wp(limb === 'arm' ? R.hand : RL.foot);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 25; i++) { applyDofs(rig, at(i / 25)); rig.root.updateMatrixWorld(true); pts.push(tip().clone()); }
    applyDofs(rig, at(ph));
    rig.root.updateMatrixWorld(true);
    placeAt(wp(limb === 'arm' ? R.arm : RL.thigh).add(V(0, limb === 'arm' ? -0.1 : -0.25, 0)));
    const shift = rig.root.position.clone();
    const pa = trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    pts.forEach((p, i) => pa.setXYZ(i, p.x + shift.x, p.y + shift.y, p.z + shift.z));
    pa.needsUpdate = true; trail.geometry.computeBoundingSphere();
    trail.visible = true;
    const cur = at(ph);
    const q = limb === 'arm' ? cur.arms[0] : cur.legs[0];
    const ax = axes();
    const joint = wp(limb === 'arm' ? R.arm : RL.thigh);
    const end = tip();
    for (const m of allMeshes) m.material = boneMat;
    dots[0].set(pts[0].clone().add(shift), 'Start of the diagonal', true);
    dots[1].set(pts[25].clone().add(shift), 'End of the diagonal', true);
    names[0].set(joint, limb === 'arm' ? 'Shoulder' : 'Hip', true);
    names[1].set(end, limb === 'arm' ? 'Hand' : 'Foot', true);
    notes[0].set(joint.clone().addScaledVector(ax.up, 0.22).addScaledVector(ax.right, -0.2), `${DIAG[limb][diag].name} ${flexion ? 'flexion' : 'extension'} pattern`, true);
    const f = (v: number, p: string, n: string) => `${v >= 0 ? p : n} ${D(Math.abs(v))}`;
    const rotW = limb === 'arm' ? ['lateral rotation', 'medial rotation'] : ['lateral rotation', 'medial rotation'];
    const move = limb === 'arm'
      ? `Shoulder: ${f(q.flex, 'flexion', 'extension')}, ${f(q.abd, 'abduction', 'adduction')}, ${f(q.rot ?? 0, rotW[0], rotW[1])}`
      : `Hip: ${f(q.flex, 'flexion', 'extension')}, ${f(q.abd, 'abduction', 'adduction')}, ${f(q.rot ?? 0, rotW[0], rotW[1])}`;
    r.push({ label: 'Pattern', value: `${DIAG[limb][diag].name} ${flexion ? 'flexion' : 'extension'}: ${flexion ? DIAG[limb][diag].f : DIAG[limb][diag].e}` });
    r.push({ label: 'Now', value: `${D(ph * 100).replace('°', '%')} of the way; ${move}` });
    r.push({ label: 'Path', value: `The purple line is the path of the ${limb === 'arm' ? 'hand' : 'foot'} through the whole diagonal; the dots mark the start and the end. ${flexion ? DIAG[limb][diag].fPath : DIAG[limb][diag].ePath}` });
    r.push({ label: 'Why a diagonal', value: 'Three movements are done together (bending or straightening, moving toward or away from the middle of the body, and turning), as in throwing, reaching or kicking. The examiner gives resistance along the whole path; the stronger parts of the movement help the weaker.' });
    r.push({ label: 'Size of the angles', value: 'Teaching values for a typical full pattern, not measured ones. The elbow (or knee) is kept straight here; it may also be bent or straightened in the pattern.' });
    r.push({ label: 'Not shown', value: 'The examiner\'s hands and grips, the resistance, the shoulder blade and the trunk, and the wrist and fingers (or ankle and toes), which also move in the full pattern. The person is shown standing; the pattern is usually done lying.' });
  }
  const DIAG: Record<string, Record<string, { name: string; f: string; e: string; fPath: string; ePath: string }>> = {
    arm: {
      d1: { name: 'Diagonal 1 (D1)', f: 'shoulder flexion, adduction (across the body) and lateral rotation; the extension pattern is the reverse', e: 'shoulder extension, abduction (out from the body) and medial rotation', fPath: 'It starts down and out on the same side and ends up and across the face.', ePath: 'It starts up and across the face and ends down and out on the same side.' },
      d2: { name: 'Diagonal 2 (D2)', f: 'shoulder flexion, abduction (out from the body) and lateral rotation; the extension pattern is the reverse', e: 'shoulder extension, adduction (across the body) and medial rotation', fPath: 'It starts down and across the body and ends up and out above the head on the same side.', ePath: 'It starts up and out above the head and ends down and across the body.' },
    },
    leg: {
      d1: { name: 'Diagonal 1 (D1)', f: 'hip flexion, adduction (across the body) and lateral rotation; the extension pattern is the reverse', e: 'hip extension, abduction and medial rotation', fPath: 'The foot starts out behind and swings forward and across the front of the body.', ePath: 'The foot starts across the front and swings back and out.' },
      d2: { name: 'Diagonal 2 (D2)', f: 'hip flexion, abduction (out from the body) and medial rotation; the extension pattern is the reverse', e: 'hip extension, adduction and lateral rotation', fPath: 'The foot starts behind and across the body and swings forward and out.', ePath: 'The foot starts forward and out and swings back and across.' },
    },
  };

  // =====================================================================================================
  // PNF stretching and other ways to lengthen the hamstrings (right leg raised, knee straight, lying)
  const B0 = 55; // hip angle of the first barrier, a teaching value
  const GAIN: Record<string, number> = { hr: 8, cr: 8, ac: 11, met: 6, st: 3, dy: 0 }; // example gains (degrees), not data
  const TECH: Record<string, { name: string; how: string; effort: string; contraction: string }> = {
    hr: { name: 'Hold-relax (PNF)', how: 'The leg is stretched to the first barrier. The hamstrings then contract against an examiner who does not let the leg move (an isometric contraction), you relax, and the leg is stretched further.', effort: 'You push the leg down; the examiner does not let it move', contraction: 'The hamstrings contract; the leg does not move' },
    cr: { name: 'Contract-relax (PNF)', how: 'Like hold-relax, but the examiner lets the leg move down a little as the hamstrings contract against the resistance (the muscle shortens), you relax, and the leg is stretched further.', effort: 'You push the leg down; the examiner lets it move down a little', contraction: 'The hamstrings contract and the leg moves down a little' },
    ac: { name: 'Agonist-contract (PNF, active)', how: 'The leg is stretched to the first barrier. You then lift it yourself with the hip flexors and quadriceps (the opposing muscles shorten), hold with the hamstrings, relax, and the leg is stretched further.', effort: 'You lift the leg with the opposing muscles', contraction: 'You lift the leg yourself (the muscles opposite to the hamstrings shorten)' },
    met: { name: 'Muscle energy technique', how: 'The leg is taken to the point where the first resistance is felt (the barrier). You then make a gentle contraction against a matching resistance, relax, and the slack is taken up to a new barrier.', effort: 'A gentle push against a matching resistance', contraction: 'A gentle isometric contraction at the barrier' },
    st: { name: 'Static stretch', how: 'The leg is taken to the barrier and held. The muscle slowly gives a little at the same load (stress relaxation; see the creep and stress relaxation concept).', effort: '', contraction: 'Held still at the barrier' },
    dy: { name: 'Dynamic stretch', how: 'The leg is swung up and down through the range again and again without holding; the muscle is lengthened and shortened by the movement.', effort: '', contraction: 'Swinging through the range' },
  };
  /** hip angle (degrees) at a time (seconds, 0 to 9) for each technique */
  const hipAt = (k: string, t: number) => {
    const g = GAIN[k];
    if (k === 'dy') return 0.5 * (B0 + 25) * (1 - Math.cos((t / 2) * Math.PI * 2)) * 0.5 + 5;
    if (k === 'st') return t < 2 ? lerp(0, B0, t / 2) : B0 + g * (1 - Math.exp(-(t - 2) / 2.5));
    if (t < 2) return lerp(0, B0, t / 2);
    const mid = k === 'cr' ? B0 - 6 : k === 'ac' ? B0 + 0.5 * g : B0;
    if (t < 5) return lerp(B0, mid, clamp((t - 2) / 0.8, 0, 1));
    if (t < 7) return mid;
    return lerp(mid, B0 + g, (t - 7) / 2);
  };
  function tech(r: Readout[], show: boolean) {
    const k = Object.keys(TECH).includes(str('tech', 'hr')) ? str('tech', 'hr') : 'hr';
    const tt = tAnim === undefined ? clamp(num('time', 3.5), 0, 9) : (tAnim % 11) / 11 * 9;
    const hip = hipAt(k, tt);
    const d = newDofs();
    d.legs[0] = { ...zeroLeg(), flex: hip };
    d.keepLegsVertical = false;
    applyDofs(rig, newDofs());
    rig.root.updateMatrixWorld(true);
    setRoot(SUPINE);
    const len0 = hamLen();
    applyDofs(rig, d);
    placeAt(wp(RL.thigh));
    rig.root.updateMatrixWorld(true);
    lieOn(0.3);
    for (const m of allMeshes) m.material = m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot || m.parent === rig.pelvis ? boneMat : faint;
    const ax = axes();
    const [a, b] = hamEnds();
    const len = a.distanceTo(b);
    band.set(a, b, 'Hamstrings (line from the sit bone to below the knee)', true, 0.5);
    names[0].set(wp(RL.thigh), 'Hip', true);
    names[1].set(wp(RL.shank), 'Knee (kept straight)', true);
    names[2].set(wp(RL.foot), 'Ankle', true);
    const phase = k === 'st' || k === 'dy' ? -1 : tt < 2 ? 0 : tt < 5 ? 1 : tt < 7 ? 2 : 3;
    const heel = wp(RL.foot).addScaledVector(ax.up, -0.03);
    if (k !== 'dy') arrows[0].set(heel.clone().addScaledVector(ax.up, -0.0), ax.up.clone().multiplyScalar(phase === 0 || phase === 3 ? 0.1 : phase === 1 ? 0.0 : 0.0), 'Examiner lifts the leg', show && (phase === 0 || phase === 3) && tt > 0.05);
    if (k === 'hr' || k === 'cr' || k === 'met') arrows[1].set(heel.clone().addScaledVector(ax.up, 0.12), ax.up.clone().multiplyScalar(-0.1), TECH[k].effort, phase === 1);
    if (k === 'hr' || k === 'cr' || k === 'met') arrows[2].set(heel.clone().addScaledVector(ax.up, -0.0), ax.up.clone().multiplyScalar(0.1), 'Examiner resists', phase === 1);
    if (k === 'ac') arrows[1].set(heel.clone().addScaledVector(ax.up, -0.0), ax.up.clone().multiplyScalar(0.1), TECH[k].effort, phase === 1);
    const stages = ['Step 1 of 4: stretch to the first barrier', 'Step 2 of 4: contraction (about 3 seconds)', 'Step 3 of 4: relax', 'Step 4 of 4: stretch to the new barrier'];
    const now = phase < 0 ? (k === 'st' ? (tt < 2 ? 'Taking the leg to the barrier' : 'Holding at the barrier') : 'Swinging the leg up and down') : stages[phase];
    const barrier = k === 'dy' ? '' : phase < 3 && tt < 7 ? B0 : hip;
    notes[0].set(wp(RL.thigh).addScaledVector(ax.up, 0.45).addScaledVector(ax.front, -0.05), `Hip bent ${D(hip)}`, true);
    r.push({ label: 'Technique', value: `${TECH[k].name}: ${TECH[k].how}` });
    r.push({ label: 'Now', value: `${now} (${tt.toFixed(1)} s of 9)` });
    r.push({ label: 'Hip bend and hamstring length', value: `Hip bent ${D(hip)}; the hamstring line is ${((len / len0 - 1) * 100).toFixed(1)}% longer than lying flat (measured on this model)${barrier === '' ? '' : `; first barrier at ${D(B0)}`}` });
    r.push({ label: 'Hip bend against time', value: `${D(hip)} at ${tt.toFixed(1)} s`, curve: {
      title: `Hip bend against time: ${TECH[k].name}`, x: 'Time (seconds)', y: 'Hip bend, knee straight (°)', xMin: 0, xMax: 9, yMin: 0, yMax: 80,
      series: [{ label: TECH[k].name, color: '#dc2626', points: Array.from({ length: 37 }, (_, i) => [i / 4, hipAt(k, i / 4)] as [number, number]) }],
      at: [tt, hip], marks: k === 'st' || k === 'dy' ? [] : [{ x: 1, label: 'Barrier' }, { x: 3.5, label: 'Contract' }, { x: 6, label: 'Relax' }, { x: 8, label: 'New barrier' }] } });
    r.push({ label: 'The gain shown', value: k === 'dy' ? 'No range is held; dynamic stretching moves the leg through the range repeatedly.' : `+${GAIN[k]}° beyond the first barrier is an example only (teaching illustration). The size of the gain differs between studies; the review below found the largest short-term gains with the active technique (agonist-contract), most of it after the first repetition.` });
    r.push({ label: 'How hard to contract', value: 'The static contraction is held about 3 seconds at no more than 20% of the most you can do (Sharman et al. 2006), so it is gentle.' });
    r.push({ label: 'Why it works', value: 'The old explanation (the muscle is switched off by its tendon organs, or by the opposing muscle: autogenic or reciprocal inhibition) is not supported by the research. The current view is that PNF changes how far the stretch is tolerated before it is felt as too much; the cause is not known (Sharman et al. 2006). The spindle loop the old explanation relied on is in the stretch reflex concept.' });
    r.push({ label: 'Not shown', value: 'The examiner\'s hands, the knee kept straight by the examiner, the pelvis and the other leg held down, and the real curve of the hamstring muscles (shown as a straight line from the sit bone to below the knee).' });
  }
  const hamEnds = (): [THREE.Vector3, THREE.Vector3] => {
    rig.root.updateMatrixWorld(true);
    const pq = rig.pelvis.getWorldQuaternion(new THREE.Quaternion());
    const sq = RL.shank.getWorldQuaternion(new THREE.Quaternion());
    return [wp(RL.thigh).add(V(0, -0.045, -0.07).applyQuaternion(pq)), wp(RL.shank).add(V(0, -0.04, -0.03).applyQuaternion(sq))];
  };
  const hamLen = () => { const [a, b] = hamEnds(); return a.distanceTo(b); };

  // =====================================================================================================
  // traction
  function trac(r: Readout[], show: boolean) {
    const reg = str('reg', 'lumbar') === 'cervical' ? 'cervical' : 'lumbar';
    const mass = clamp(num('mass', 70), 40, 130), W = mass * G;
    const F = (clamp(num('force', reg === 'lumbar' ? 40 : 10), 0, reg === 'lumbar' ? 80 : 25) / 100) * W * (tAnim === undefined ? 1 : 0.5 - 0.5 * Math.cos(((tAnim / 4) % 1) * Math.PI * 2));
    const table = str('table', 'fixed');
    const mu = table === 'split' ? 0.1 : 0.5; // teaching values
    const legsUp = values.legsUp === true;
    d0();
    const d = newDofs();
    if (reg === 'lumbar' && legsUp) { d.legs[0] = { ...zeroLeg(), flex: 90, knee: 90 }; d.legs[1] = { ...zeroLeg(), flex: 90, knee: 90 }; }
    d.keepLegsVertical = false;
    setRoot(SUPINE);
    applyDofs(rig, d);
    placeAt(wp(reg === 'lumbar' ? rig.level.L3 : rig.level.C4));
    lieOn(reg === 'lumbar' ? 0.35 : 0.0);
    for (const m of allMeshes) m.material = boneMat;
    const ax = axes();
    const cranial = ax.head.clone(); // toward the head
    const S = 1.0 / W; // metres of arrow per newton (an arrow of one metre is the person's whole weight)
    let fric = 0, net = 0, lines: string;
    if (reg === 'lumbar') {
      const below = M.pelvis + (legsUp ? 0 : 2 * (M.thigh + M.shank + M.foot)); // the mass resting on the table below L3
      fric = mu * below * W;
      net = Math.max(0, F - fric);
      const pel = wp(rig.pelvis);
      arrows[0].set(pel.clone().addScaledVector(ax.front, 0.0), cranial.clone().multiplyScalar(-F * S), `Pull: ${(F / W * 100).toFixed(0)}% of body weight`, F > 1);
      arrows[1].set(pel.clone().addScaledVector(ax.up, -0.0).addScaledVector(cranial, 0.0).add(V(0, 0, 0)).addScaledVector(ax.right, -0.12), cranial.clone().multiplyScalar(fric * S), `Friction on the table: ${(fric / W * 100).toFixed(0)}% of body weight`, fric > 1);
      arrows[2].set(wp(rig.level.L3).addScaledVector(ax.right, -0.12).addScaledVector(ax.front, 0.0), cranial.clone().multiplyScalar(-net * S), `Left to act on the spine: ${(net / W * 100).toFixed(0)}%`, net > 1);
      arrows[3].set(wp(rig.level.T7).addScaledVector(ax.right, 0.12), cranial.clone().multiplyScalar(F * S), 'Chest harness holds the body', F > 1);
      names[0].set(wp(rig.level.L3), 'L3 level', true);
      names[1].set(pel, 'Pelvis (pelvic belt pulled down)', true);
      lines = `Mass resting on the table below L3: pelvis ${(M.pelvis * 100).toFixed(1)}%${legsUp ? ' (the legs are on a stool, so they add no friction)' : ` and both legs ${(2 * (M.thigh + M.shank + M.foot) * 100).toFixed(1)}%`} of body mass (Winter 2009); the part of the abdomen below L3 is not counted.`;
    } else {
      const head = M.head * W;
      const th = 12 * Math.PI / 180; // pull direction raised from the table: teaching value
      const ang = clamp(num('angle', 15), 0, 35) * Math.PI / 180;
      const N = Math.max(0, head - F * Math.sin(ang));
      fric = mu * N;
      net = Math.max(0, F * Math.cos(ang) - fric);
      void th;
      const skull = wp(rig.skull);
      const dir = cranial.clone().multiplyScalar(Math.cos(ang)).addScaledVector(ax.front, Math.sin(ang)).normalize();
      arrows[0].set(skull.clone(), dir.clone().multiplyScalar(F * S * 3), `Pull: ${(F / W * 100).toFixed(1)}% of body weight, ${Math.round(ang * 180 / Math.PI)}° from the table`, F > 0.5);
      arrows[1].set(skull.clone().addScaledVector(ax.right, -0.1), cranial.clone().multiplyScalar(-fric * S * 3), `Friction of the head on the table: ${(fric / W * 100).toFixed(1)}%`, fric > 0.3);
      arrows[2].set(wp(rig.level.C4).addScaledVector(ax.right, -0.1), cranial.clone().multiplyScalar(net * S * 3), `Left to act on the neck: ${(net / W * 100).toFixed(1)}%`, net > 0.3);
      names[0].set(wp(rig.level.C4), 'Neck (cervical spine)', true);
      names[1].set(skull, 'Head (halter)', true);
      lines = `The head and neck weigh ${(M.head * 100).toFixed(1)}% of body mass (Winter 2009); pulling at an angle raises the head a little and lessens the weight on the table (normal force ${(N / W * 100).toFixed(1)}% of body weight).`;
    }
    r.push({ label: 'Region', value: reg === 'lumbar' ? 'Lumbar traction (lying on the back)' : 'Cervical traction (lying on the back)' });
    r.push({ label: 'Pull', value: `${F.toFixed(0)} N (${(F / W * 100).toFixed(1)}% of body weight, ${mass} kg person)` });
    r.push({ label: 'Friction to overcome', value: `${fric.toFixed(0)} N (${(fric / W * 100).toFixed(1)}% of body weight), using a friction coefficient of ${mu} (${table === 'split' ? 'split table, the lower half rolls on its track' : 'fixed table'}; a teaching value)` });
    r.push({ label: 'Left to act on the spine', value: net > 0 ? `${net.toFixed(0)} N: the pull is larger than the friction, so the rest reaches the spine` : 'None: the pull is smaller than the friction, so it only drags on the body (no effect on the spine)', tone: net > 0 ? 'ok' : 'warn' });
    r.push({ label: 'How it is worked out', value: lines });
    r.push({ label: 'What it means', value: 'Friction under the body must be beaten before any pull reaches the spine; a split table, or lifting the legs onto a stool, lessens it. The force that is left separates the vertebrae and stretches the discs, ligaments and muscles.' });
    r.push({ label: 'Not shown', value: 'The vertebrae moving apart: the real gap is small and differs between people, so no figure is used and none is drawn. The harness and belts, the table and the traction machine are not drawn. No safe or effective dose is stated here.' });
  }
  const d0 = () => { applyDofs(rig, newDofs()); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'tech') tech(r, show);
    else if (mode === 'trac') trac(r, show);
    else pnf(r, show);
    out = r;
  }
  d0();
  update();

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v, mode }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
