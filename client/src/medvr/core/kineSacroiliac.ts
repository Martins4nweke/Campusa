// The sacroiliac joints (stage 64) on the atlas skeleton: the sacrum (carrying the spine) and each hip bone (carrying its
// leg) on their own joints inside the pelvis, with the Z-Anatomy sacroiliac ligaments stretched between them.
//   mode 'nutation'  nutation (the sacral base tips forward and down) and counternutation, about a transverse axis near S2;
//                    the ligaments' length change is measured.
//   mode 'closure'   form closure (the wedge and the ridged joint surfaces) and force closure (muscles and fascia pressing the
//                    joint together); the body weight nods the sacrum forward and the ligaments tighten (self-bracing).
//   mode 'tests'     the five provocation tests (distraction, compression, thigh thrust, sacral thrust, Gaenslen's) on the
//                    whole skeleton, with the bone movement each test makes and the ligaments it stretches.
// Movements of these joints are small (about 2-3° and under 2 mm: Sturesson et al. 1989); the sizes used are teaching
// values, drawn 5 times larger when chosen. Ligament lengths are measured at the true size. Each ligament point moves
// with the bone it is nearer, blended by distance, so the ligament stretches between its two bones.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, zeroLeg, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { axisMark, muscleBand, nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// Laslett et al. 2005: sensitivity and specificity against a diagnostic block
export const SI_TESTS: Record<string, { name: string; pos: string; how: string; stress: string; sens: number; spec: number }> = {
  distraction: { name: 'Distraction', pos: 'Lying on the back', how: 'Both hands on the front of the iliac bones (ASIS), pushing down and outwards', stress: 'Gaps the front of both joints (the ilia flare outwards)', sens: 60, spec: 81 },
  compression: { name: 'Compression', pos: 'Lying on the side, the painful side up', how: 'Pushing down on the top iliac crest, toward the floor', stress: 'Squeezes the front of the joints and gaps the back', sens: 69, spec: 69 },
  thigh: { name: 'Thigh thrust', pos: 'Lying on the back, hip bent to 90°', how: 'Pushing along the thigh toward the couch, the other hand under the sacrum', stress: 'Shears that hip bone backwards on the sacrum', sens: 88, spec: 69 },
  sacral: { name: 'Sacral thrust', pos: 'Lying face down', how: 'Pushing down on the middle of the sacrum', stress: 'Shears the sacrum forwards on both hip bones and nods it forward', sens: 63, spec: 75 },
  gaenslen: { name: 'Gaenslen\'s', pos: 'Lying on the back at the edge of the couch', how: 'One hip pushed into full flexion, the other leg lowered off the edge into extension', stress: 'Twists the pelvis: the flexed side\'s hip bone turns back, the other forwards', sens: 53, spec: 71 },
};

type Move = { nut: number; sacT: THREE.Vector3; il: [{ x: number; y: number; t: THREE.Vector3 }, { x: number; y: number; t: THREE.Vector3 }] }; // il: right, left
const zeroMove = (): Move => ({ nut: 0, sacT: V(), il: [{ x: 0, y: 0, t: V() }, { x: 0, y: 0, t: V() }] });

export async function buildSacroiliac(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'nutation');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadSet = async (file: string, re: RegExp) => {
    const out = new Map<string, THREE.Mesh>();
    try {
      const g = await loader.loadAsync(`${bases.base}/pelvis/${file}`);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (!re.test(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        out.set(nm, m);
      });
    } catch { /* the view still works without them */ }
    return out;
  };
  const [parts, ligs, muscles] = await Promise.all([
    loadParts(bases),
    loadSet('ligament.glb', /sacro-iliac|Sacrotuberous|Sacrospinous|Iliolumbar/),
    mode === 'closure' ? loadSet('muscle.glb', /Piriformis|coccygeus|Iliococcygeus|Pubococcygeus/) : Promise.resolve(new Map<string, THREE.Mesh>()),
  ]);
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
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  applyDofs(rig, newDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  const boneMat = allMeshes[0]?.material as THREE.Material;
  const ghost = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.22, depthWrite: false });
  const sacMat = new THREE.MeshStandardMaterial({ color: 0xf1e2c0, roughness: 0.7 });
  const ilMat = new THREE.MeshStandardMaterial({ color: 0xd8e4dc, roughness: 0.7 });
  const find = (re: RegExp) => rig.pelvis.children.find((o) => (o as THREE.Mesh).isMesh && re.test(o.name)) as THREE.Mesh | undefined;
  const sacrum = find(/Sacrum/), coccyx = find(/Coccyx/);
  const hipR = find(/Hip bone \(right\)/), hipL = find(/Hip bone \(left\)/);
  if (!sacrum || !hipR || !hipL) throw new Error('sacroiliac view: missing pelvis bones');
  const SAC: THREE.Mesh = sacrum, HR: THREE.Mesh = hipR, HL: THREE.Mesh = hipL;
  const ptsOf = (m: THREE.Mesh, step = 1) => {
    m.updateWorldMatrix(true, false);
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) o.push(root.worldToLocal(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)));
    return o;
  };
  const sacP = ptsOf(sacrum), hipRP = ptsOf(hipR), hipLP = ptsOf(hipL);
  const l5Mesh = rig.level.L5.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const l5P = l5Mesh ? ptsOf(l5Mesh, 2) : [];
  const near = (ps: THREE.Vector3[], p: THREE.Vector3) => { let d = Infinity; for (const q of ps) d = Math.min(d, q.distanceToSquared(p)); return Math.sqrt(d); };
  const mean = (ps: THREE.Vector3[]) => ps.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
  // the joint: sacrum points within 4 mm of each hip bone
  const jointPts = (hp: THREE.Vector3[]) => { const ps = sacP.filter((p) => near(hp, p) < 0.004); return ps.length > 6 ? ps : sacP.filter((p) => near(hp, p) < 0.008); };
  const jR = jointPts(hipRP), jL = jointPts(hipLP);
  const cR = mean(jR), cL = mean(jL);
  // nutation axis: across both joints through the interosseous ligaments (the "axial" ligament, about S2), where the
  // textbooks place it; behind the joint centres if the ligaments are missing (a teaching placement either way)
  const inter = [...ligs.entries()].filter(([n]) => /Interosseous/.test(n)).map(([, m]) => { const a = m.geometry.getAttribute('position'); const ps: THREE.Vector3[] = []; for (let i = 0; i < a.count; i += 2) ps.push(new THREE.Vector3().fromBufferAttribute(a, i)); return mean(ps); });
  const axisP = inter.length === 2 ? V(0, (inter[0].y + inter[1].y) / 2, (inter[0].z + inter[1].z) / 2) : cR.clone().lerp(cL, 0.5).add(V(0, 0, -0.01));
  const sB = new THREE.Box3().setFromPoints(sacP);
  const promontory = sacP.reduce((b, p) => (p.y > sB.max.y - 0.02 && p.z > b.z ? p : b), sacP[0]).clone();
  const apex = sacP.reduce((b, p) => (p.y < b.y ? p : b), sacP[0]).clone();
  const s2 = V(0, sB.max.y - (sB.max.y - sB.min.y) * 0.4, sB.min.z + 0.012);
  const asis = (hp: THREE.Vector3[], s: number) => hp.filter((p) => Math.sign(p.x) === s && p.y > axisP.y - 0.02).reduce((b, p) => (p.z > b.z ? p : b), hp[0]).clone();
  const psis = (hp: THREE.Vector3[], s: number) => hp.filter((p) => Math.sign(p.x) === s && p.y > axisP.y - 0.03 && Math.abs(p.x) < 0.07).reduce((b, p) => (p.z < b.z ? p : b), hp[0]).clone();
  const crest = (hp: THREE.Vector3[]) => hp.reduce((b, p) => (p.y > b.y ? p : b), hp[0]).clone();
  const ASIS = [asis(hipRP, -1), asis(hipLP, 1)], PSIS = [psis(hipRP, -1), psis(hipLP, 1)], CREST = [crest(hipRP), crest(hipLP)];
  const tuber = (hp: THREE.Vector3[]) => hp.reduce((b, p) => (p.y < b.y ? p : b), hp[0]).clone();
  const TUBER = [tuber(hipRP), tuber(hipLP)];

  // ---------- groups: the sacrum carries the spine; each hip bone carries its leg ----------
  const hipMid = rig.hipMid.clone();
  const mkGroup = (name: string, at: THREE.Vector3) => { const g = new THREE.Group(); g.name = name; g.position.copy(at).sub(hipMid); rig.pelvis.add(g); g.userData.at = at.clone(); return g; };
  const sac = mkGroup('sacrum-joint', axisP);
  const ilR = mkGroup('ilium-right', cR.clone().add(V(0, 0, -0.01)));
  const ilL = mkGroup('ilium-left', cL.clone().add(V(0, 0, -0.01)));
  rig.root.updateMatrixWorld(true);
  sac.attach(sacrum);
  if (coccyx) sac.attach(coccyx);
  sac.attach(rig.level.L5);
  ilR.attach(hipR);
  ilR.attach(rig.legs[0].thigh);
  ilL.attach(hipL);
  ilL.attach(rig.legs[1].thigh);
  const IL = [ilR, ilL];
  const sacPos0 = sac.position.clone(), ilPos0 = IL.map((g) => g.position.clone());
  // a group's transform in the pelvis frame for a move m (scaled by k)
  const groupMatrix = (g: THREE.Group, rx: number, ry: number, t: THREE.Vector3) =>
    new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx * D2R, ry * D2R, 0)));
  const applyMove = (m: Move, k: number) => {
    sac.position.copy(sacPos0).addScaledVector(m.sacT, k / 1000);
    sac.rotation.set(m.nut * k * D2R, 0, 0);
    IL.forEach((g, i) => { g.position.copy(ilPos0[i]).addScaledVector(m.il[i].t, k / 1000); g.rotation.set(m.il[i].x * k * D2R, m.il[i].y * k * D2R, 0); });
  };
  /** Where a point fixed to the sacrum (s), the right or left hip bone (0, 1) or L5 ('l5') goes in the pelvis frame, for move m. */
  const moved = (who: 's' | 0 | 1, p: THREE.Vector3, m: Move, k: number) => {
    const at = who === 's' ? axisP : (IL[who].userData.at as THREE.Vector3);
    const M = who === 's' ? groupMatrix(sac, m.nut * k, 0, m.sacT.clone().multiplyScalar(k / 1000)) : groupMatrix(IL[who], m.il[who].x * k, m.il[who].y * k, m.il[who].t.clone().multiplyScalar(k / 1000));
    return p.clone().sub(at).applyMatrix4(M).add(at);
  };

  // ---------- the ligaments: each point blended between its two bones ----------
  type Lig = { name: string; side: 0 | 1; mesh: THREE.Mesh; base: Float32Array; w: Float32Array; ends: [THREE.Vector3, THREE.Vector3]; rest: number; upper: 's' | 'l5' };
  const LIG: Lig[] = [];
  const ligMatBase = { roughness: 0.6, transparent: true, opacity: 0.9 };
  for (const [nm, mesh] of ligs) {
    const side: 0 | 1 = /\(left\)/.test(nm) ? 1 : 0;
    const hp = side ? hipLP : hipRP;
    const upper: 's' | 'l5' = /Iliolumbar/.test(nm) ? 'l5' : 's';
    const up = upper === 'l5' ? l5P : sacP;
    const a = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new Float32Array(a.array as ArrayLike<number>);
    const w = new Float32Array(a.count);
    const A: THREE.Vector3[] = [], B: THREE.Vector3[] = [];
    const p = V();
    for (let i = 0; i < a.count; i++) {
      p.set(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]);
      const dU = near(up, p), dI = near(hp, p);
      w[i] = dI / (dI + dU + 1e-9);
      if (w[i] > 0.7) A.push(p.clone());
      else if (w[i] < 0.3) B.push(p.clone());
    }
    mesh.material = new THREE.MeshStandardMaterial({ color: 0xc9a27e, ...ligMatBase });
    mesh.renderOrder = 7;
    mesh.position.copy(hipMid).negate(); // the vertices are atlas positions; the pelvis origin is the hip centre
    rig.pelvis.add(mesh);
    const ends: [THREE.Vector3, THREE.Vector3] = [mean(A.length ? A : [p.clone()]), mean(B.length ? B : [p.clone()])];
    LIG.push({ name: nm, side, mesh, base, w, ends, rest: ends[0].distanceTo(ends[1]), upper });
  }
  const ligLen = (L: Lig, m: Move, k: number) => {
    const a = L.upper === 'l5' ? moved('s', L.ends[0], m, k) : moved('s', L.ends[0], m, k); // L5 moves with the sacrum here
    const b = moved(L.side, L.ends[1], m, k);
    return a.distanceTo(b);
  };
  const deformLigs = (m: Move, k: number, show: boolean, strainOf: (L: Lig) => number) => {
    const Ms = groupMatrix(sac, m.nut * k, 0, m.sacT.clone().multiplyScalar(k / 1000));
    const Mi = [0, 1].map((i) => groupMatrix(IL[i], m.il[i].x * k, m.il[i].y * k, m.il[i].t.clone().multiplyScalar(k / 1000)));
    const p = V(), ps = V(), pi = V();
    for (const L of LIG) {
      L.mesh.visible = show;
      if (!show) continue;
      const a = L.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const atI = IL[L.side].userData.at as THREE.Vector3;
      for (let i = 0; i < a.count; i++) {
        p.set(L.base[i * 3], L.base[i * 3 + 1], L.base[i * 3 + 2]);
        ps.copy(p).sub(axisP).applyMatrix4(Ms).add(axisP);
        pi.copy(p).sub(atI).applyMatrix4(Mi[L.side]).add(atI);
        p.copy(pi).lerp(ps, L.w[i]);
        a.setXYZ(i, p.x, p.y, p.z);
      }
      a.needsUpdate = true;
      L.mesh.geometry.computeBoundingSphere();
      const st = strainOf(L);
      (L.mesh.material as THREE.MeshStandardMaterial).color.set(st > 0.4 ? 0xdc2626 : st < -0.4 ? 0x2563eb : 0xc9a27e);
    }
  };

  // ---------- marks ----------
  const names = Array.from({ length: 10 }, () => nameTag());
  const dots = Array.from({ length: 2 }, () => pointMark('#0f172a', 0.003));
  const axis = axisMark('#7c3aed', 'Nutation axis');
  const arrows = [forceArrow('#dc2626', 0.006), forceArrow('#dc2626', 0.006), forceArrow('#0f766e', 0.005), forceArrow('#0f766e', 0.005), forceArrow('#7c2d12', 0.006)];
  const bands = [muscleBand('#b91c1c', 0.012), muscleBand('#b91c1c', 0.012), muscleBand('#ea580c', 0.008)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  add(axis.object, axis.label); labels.push(axis.label);
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const b of bands) { add(b.object, b.label); labels.push(b.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const muscleMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7, transparent: true, opacity: 0.55, depthWrite: false });
  for (const [, m] of muscles) { m.material = muscleMat; m.position.copy(hipMid).negate(); m.renderOrder = 6; rig.pelvis.add(m); }
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false;
  add(plinth);
  const hideAll = () => {
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    axis.object.visible = false; axis.label.visible = false;
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const b of bands) { b.object.visible = false; b.label.visible = false; }
    for (const t of notes) t.object.visible = false;
    plinth.visible = false;
  };
  /** A point on a bone (rest position p, fixed to who) in the root frame, now. */
  const nowOn = (who: THREE.Object3D, p: THREE.Vector3) => {
    rig.root.updateMatrixWorld(true);
    const g = who as THREE.Group;
    const at = (g.userData.at as THREE.Vector3 | undefined) ?? hipMid;
    return root.worldToLocal(g.localToWorld(p.clone().sub(at)));
  };
  const setMats = (f: (m: THREE.Mesh) => THREE.Material) => { for (const m of allMeshes) m.material = f(m); };
  const ilSee = new THREE.MeshStandardMaterial({ color: 0xd8e4dc, roughness: 0.7, transparent: true, opacity: 0.38, depthWrite: false });
  const pelvisMats = (seeRight = false) => setMats((m) => (m === sacrum || m === coccyx ? sacMat : m === hipR && seeRight ? ilSee : m === hipR || m === hipL ? ilMat : m.parent === rig.level.L5 ? boneMat : ghost));
  const strains = (m: Move) => LIG.map((L) => ({ L, pct: (ligLen(L, m, 1) / L.rest - 1) * 100, mm: (ligLen(L, m, 1) - L.rest) * 1000 }));
  const nice = (n: string) => n.replace('sacro-iliac', 'sacroiliac');
  const cycle = (period: number) => (tAnim === undefined ? 1 : 0.5 - 0.5 * Math.cos((tAnim / period) * Math.PI * 2));

  // =====================================================================================================
  function nutation(r: Readout[], show: boolean) {
    const big = bool('big', true), k = big ? 5 : 1;
    const v = clamp(num('nut', 100), -100, 100) / 100 * cycle(4);
    const m = zeroMove();
    m.nut = 2 * v; // up to 2° each way (teaching value; Sturesson et al. 1989 measured about 2.5° in all)
    applyDofs(rig, newDofs());
    applyMove(m, k);
    rig.root.updateMatrixWorld(true);
    pelvisMats(true);
    const st = strains(m);
    deformLigs(m, k, bool('ligs', true), (L) => st.find((x) => x.L === L)!.pct);
    for (const [, mm] of muscles) mm.visible = false;
    axis.set(nowOn(sac, axisP), V(1, 0, 0), 0.16, 'Nutation axis: through the interosseous ligaments, about S2 (teaching placement)', show);
    const prom0 = nowOn(sac, promontory), apex0 = nowOn(sac, apex);
    names[0].set(prom0, `Sacrum: its base (promontory) moves ${v >= 0 ? 'forward and down' : 'back and up'}`, true);
    names[1].set(apex0, `Sacral apex and coccyx: ${v >= 0 ? 'back and up' : 'forward and down'}`, true);
    names[2].set(nowOn(ilR, ASIS[0]), 'Hip bone (right, see-through): this side of the pelvis is held still here', true);
    dots[0].set(nowOn(ilR, PSIS[0]), 'Posterior superior iliac spine (PSIS): the long dorsal ligament runs down from it', true);
    names[3].set(nowOn(sac, cR), 'Sacroiliac joint (right)', true);
    const top = [...st].filter((x) => x.L.side === 0).sort((a, b) => b.pct - a.pct);
    const lab = (x: { L: Lig; pct: number }) => `${nice(x.L.name)}: ${Math.abs(x.pct) < 0.05 ? 'no change' : x.pct > 0 ? `stretched ${x.pct.toFixed(1)}%` : `slack ${Math.abs(x.pct).toFixed(1)}%`}`;
    const pick = (re: RegExp) => top.find((x) => re.test(x.L.name));
    const st1 = pick(/Sacrotuberous/), pos1 = pick(/Posterior sacro/), int1 = pick(/Interosseous/);
    if (st1) names[4].set(nowOn(ilR, st1.L.ends[1]).lerp(nowOn(sac, st1.L.ends[0]), 0.5), lab(st1), show);
    if (pos1) names[5].set(nowOn(ilR, pos1.L.ends[1]).lerp(nowOn(sac, pos1.L.ends[0]), 0.5), `${lab(pos1)} (with its long dorsal part)`, show);
    if (int1) names[6].set(nowOn(sac, int1.L.ends[0]), `${lab(int1)}: the axis runs through it`, show);
    const ss1 = pick(/Sacrospinous/);
    if (ss1) names[7].set(nowOn(ilR, ss1.L.ends[1]).lerp(nowOn(sac, ss1.L.ends[0]), 0.5), lab(ss1), show);
    const fmt = (x?: { pct: number; mm: number }) => (x ? (Math.abs(x.pct) < 0.05 ? 'no change' : `${x.pct > 0 ? 'stretched' : 'slack'} ${Math.abs(x.pct).toFixed(1)}% (${Math.abs(x.mm).toFixed(2)} mm ${x.pct > 0 ? 'longer' : 'shorter'})`) : 'not found');
    names[8].set(prom0.clone().add(V(0, 0.07, 0.17)), 'FRONT', true);
    names[9].set(prom0.clone().add(V(0, 0.07, -0.17)), 'BACK', true);
    r.push({ label: 'Sacrum', value: `${v >= 0 ? 'nutation' : 'counternutation'} ${Math.abs(m.nut).toFixed(1)}°${big ? ' (drawn 5 times larger)' : ''}` });
    r.push({ label: 'Sacral base moves', value: `${(promontory.clone().sub(axisP).length() * Math.abs(m.nut) * D2R * 1000).toFixed(1)} mm ${v >= 0 ? 'forward and down' : 'back and up'}` });
    r.push({ label: 'What the percentages mean', value: 'Each ligament label shows how much longer (stretched) or shorter (slack) it is than its resting length, for the movement shown. They are worked out at true size; only the drawing is made 5 times larger when "big" is on. Red = stretched, blue = slack. Side view from the right: front is on the right of the screen, back on the left.' });
    r.push({ label: 'Sacrotuberous ligament (right)', value: show ? fmt(st1) : 'Reveal to see' });
    r.push({ label: 'Sacrospinous ligament (right)', value: show ? fmt(ss1) : 'Reveal to see' });
    r.push({ label: 'Interosseous ligament (right)', value: show ? `${fmt(int1)}: little change, as the axis runs through it` : 'Reveal to see' });
    r.push({ label: 'Posterior sacroiliac ligament (right)', value: show ? `${fmt(pos1)}: its long dorsal part tightens in counternutation (Vleeming et al. 1996)` : 'Reveal to see' });
    r.push({ label: 'When it happens', value: v >= 0 ? 'Nutation: rising from lying to standing or sitting, bending forward, loading the pelvis; the most stable position (ligaments tight)' : 'Counternutation: lying on the back, bending backwards; the least stable position (most ligaments slack)' });
    r.push({ label: 'Size', value: 'Teaching value of 2° each way; measured movement is about 2.5° of rotation and 0.7 mm of translation in all (Sturesson et al. 1989).' });
  }

  // =====================================================================================================
  function closure(r: Readout[], show: boolean) {
    const big = bool('big', true), k = big ? 5 : 1;
    const form = bool('form', true);
    const mus = clamp(num('muscles', 50), 0, 100) / 100;
    const mass = 70;
    const W = mass * 9.81 * 0.6 * cycle(3); // the body above the sacrum, about 60% of body weight (Winter), standing
    // self-bracing (teaching model): the weight on the promontory nods the sacrum forward; ligaments and muscle compression
    // resist it, so the nod is smaller with more compression
    const m = zeroMove();
    m.nut = 2 * (W / 412) / (1 + 1.5 * mus);
    m.sacT.set(0, -0.6 * (W / 412) * (form ? 0.3 : 1) / (1 + 2 * mus), 0); // mm the sacrum would slide down without closure
    applyDofs(rig, newDofs());
    applyMove(m, k);
    rig.root.updateMatrixWorld(true);
    pelvisMats();
    const st = strains(m);
    deformLigs(m, k, bool('ligs', true), (L) => st.find((x) => x.L === L)!.pct);
    for (const [, mm] of muscles) mm.visible = mus > 0.02;
    muscleMat.opacity = 0.2 + 0.5 * mus;
    // forces: the weight, compression across each joint
    const C = 800 * mus; // N each side from the muscles and fascia (teaching value)
    const mu = form ? 0.6 : 0.3; // friction coefficient: ridged against smooth surfaces (teaching values)
    const lig = 150; // N each side held by the ligaments at this nod (teaching value)
    const hold = mu * C + lig;
    const shear = W / 2;
    const s1 = nowOn(sac, promontory).add(V(0, 0.02, -0.01));
    arrows[4].set(s1.clone().add(V(0, 0.02 + W / 7000, 0)), V(0, -(0.02 + W / 7000), 0), `Weight of the body above: ${W.toFixed(0)} N`, show && W > 1);
    for (const i of [0, 1]) {
      const c = nowOn(IL[i], i ? cL : cR);
      const dir = V(i ? -1 : 1, 0, 0);
      const len = 0.015 + 0.05 * mus;
      arrows[2 + i].set(c.clone().addScaledVector(dir, -len - 0.03), dir.clone().multiplyScalar(len), i ? '' : `Compression across each joint ${C.toFixed(0)} N`, show && mus > 0.02);
    }
    // muscles drawn simply: gluteus maximus from the back of the ilium and sacrum to the femur; transversus abdominis
    // across the front between the iliac crests
    const gtR = wp(rig.legs[0].thigh).add(V(-0.05, -0.06, -0.02)), gtL = wp(rig.legs[1].thigh).add(V(0.05, -0.06, -0.02));
    bands[0].set(nowOn(ilR, PSIS[0]).lerp(nowOn(sac, s2), 0.4), gtR, mus > 0.02 ? 'Gluteus maximus (drawn simply): crosses the joint, joins the thoracolumbar fascia' : '', mus > 0.02, 0.35);
    bands[1].set(nowOn(ilL, PSIS[1]).lerp(nowOn(sac, s2), 0.4), gtL, '', mus > 0.02);
    bands[2].set(nowOn(ilR, ASIS[0]).add(V(0, 0.01, 0)), nowOn(ilL, ASIS[1]).add(V(0, 0.01, 0)), mus > 0.02 ? 'Transversus abdominis (drawn simply): ties the ilia together at the front' : '', mus > 0.02);
    names[0].set(nowOn(sac, promontory), form ? 'Sacrum: a wedge, wider at the top and front, locked between the ilia (form closure)' : 'Sacrum', true);
    names[1].set(nowOn(sac, cR), form ? 'Joint surfaces: ridges and grooves interlock (form closure)' : 'Joint surfaces: as if smooth (form closure off)', true);
    if (muscles.size) names[2].set(nowOn(sac, apex).add(V(0, -0.01, 0.02)), mus > 0.02 ? 'Pelvic floor and piriformis (Z-Anatomy muscles): add compression' : '', mus > 0.02);
    names[3].set(nowOn(ilL, CREST[1]), 'Latissimus dorsi pulls the thoracolumbar fascia (not drawn)', mus > 0.02);
    names[4].set(nowOn(ilR, ASIS[0]).lerp(nowOn(ilR, CREST[0]), 0.5), 'Hip bone (right)', true);
    const topL = [...st].sort((a, b) => b.pct - a.pct)[0];
    if (topL) names[5].set(nowOn(topL.L.side ? ilL : ilR, topL.L.ends[1]).lerp(nowOn(sac, topL.L.ends[0]), 0.5), `${nice(topL.L.name)}: ${topL.pct >= 0 ? '+' : ''}${topL.pct.toFixed(1)}%`, show);
    const stl = st.filter((x) => x.L.side === 0).sort((a, b) => b.pct - a.pct).slice(0, 3);
    r.push({ label: 'Weight on the sacrum', value: `${W.toFixed(0)} N (about 60% of 70 kg, standing): it shears the sacrum down between the ilia and nods it forward` });
    r.push({ label: 'Shear down on each joint', value: `${shear.toFixed(0)} N`, bar: { share: clamp(shear / 600, 0.02, 1), color: '#7c2d12' } });
    r.push({ label: 'Held by friction and ligaments', value: show ? `${hold.toFixed(0)} N (friction ${mu} × compression ${C.toFixed(0)} N + ligaments about ${lig} N)` : 'Reveal to see', bar: show ? { share: clamp(hold / 600, 0.02, 1), color: '#0f766e' } : undefined, tone: show ? (hold >= shear ? 'ok' : 'warn') : undefined });
    r.push({ label: 'Sacrum', value: `nods forward ${m.nut.toFixed(2)}°${m.sacT.y < -0.05 ? `, slides down ${(-m.sacT.y).toFixed(2)} mm` : ''}${big ? ' (drawn 5 times larger)' : ''}` });
    r.push({ label: 'Ligaments that lengthen most (right)', value: show ? stl.map((x) => `${nice(x.L.name)} ${x.pct >= 0 ? '+' : ''}${x.pct.toFixed(1)}%`).join('; ') : 'Reveal to see' });
    r.push({ label: 'Form and force closure', value: 'Form closure: the shape and the ridged surfaces. Force closure: muscles, fascia and ligaments pressing the joint together, which raises friction (Snijders et al. 1993). Contracting transversus abdominis stiffens the joint (Richardson et al. 2002).' });
    r.push({ label: 'Teaching values', value: 'Friction 0.6 ridged, 0.3 smooth; up to 800 N of compression from the muscles each side; 150 N from the ligaments.' });
  }

  // =====================================================================================================
  const ANCHOR = V(0, 0.9, 0);
  function tests(r: Readout[], show: boolean) {
    const test = SI_TESTS[str('test', 'thigh')] ? str('test', 'thigh') : 'thigh';
    const T = SI_TESTS[test];
    const big = bool('big', true), k = big ? 5 : 1;
    const push = clamp(num('push', 100), 0, 100) / 100 * cycle(3);
    const m = zeroMove();
    const d = newDofs();
    d.headLevel = false;
    d.keepLegsVertical = false;
    // the movement each test makes (teaching values, at full push)
    if (test === 'distraction') { m.il[0].y = -1.0 * push; m.il[1].y = 1.0 * push; }
    else if (test === 'compression') { m.il[0].y = 0.8 * push; m.il[1].y = -0.5 * push; }
    else if (test === 'thigh') { m.il[0].t.set(0, 0, -1.0 * push); m.il[0].x = -0.5 * push; d.legs[0] = { ...zeroLeg(), flex: 90, knee: 95, abd: -8 }; }
    else if (test === 'sacral') { m.sacT.set(0, 0, 1.0 * push); m.nut = 1.0 * push; }
    else if (test === 'gaenslen') { m.il[1].x = -1.5 * push; m.il[0].x = 1.5 * push; d.legs[1] = { ...zeroLeg(), flex: 120, knee: 130 }; d.legs[0] = { ...zeroLeg(), flex: -20, knee: 30 }; }
    if (test === 'compression') { d.legs[0] = { ...zeroLeg(), flex: 40, knee: 60 }; d.legs[1] = { ...zeroLeg(), flex: 45, knee: 65 }; }
    d.arms[0] = d.arms[1] = { flex: 0, abd: 10, elbow: 10 };
    applyDofs(rig, d);
    applyMove(m, k);
    // lying: on the back (head toward −z), face down (head toward +z) or on the left side with the right side up
    const q = new THREE.Quaternion();
    if (test === 'sacral') q.setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
    else if (test === 'compression') q.setFromAxisAngle(V(0, 0, 1), -Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2)); // on the back, then rolled onto the left side: the right side up, the head toward −z
    else q.setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
    rig.root.quaternion.copy(q);
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const pc = nowOn(sac, axisP);
    rig.root.position.add(ANCHOR.clone().sub(pc));
    rig.root.updateMatrixWorld(true);
    setMats((mm) => (mm === sacrum || mm === coccyx ? sacMat : mm === hipR || mm === hipL ? ilMat : boneMat));
    const st = strains(m);
    deformLigs(m, k, bool('ligs', true), (L) => st.find((x) => x.L === L)!.pct);
    // the couch under the trunk: the lowest trunk bone point, less 3 cm of soft tissue
    let low = Infinity;
    for (const mm of [SAC, HR, HL]) low = Math.min(low, new THREE.Box3().setFromObject(mm).min.y);
    for (const l of ['T6', 'T10', 'L3'] as const) low = Math.min(low, new THREE.Box3().setFromObject(rig.level[l].children.find((o) => (o as THREE.Mesh).isMesh) ?? rig.level[l]).min.y);
    plinth.visible = true;
    const edge = test === 'gaenslen' ? nowOn(ilR, ASIS[0]).x + 0.04 : 0;
    plinth.position.set(test === 'gaenslen' ? edge + 0.31 : ANCHOR.x, root.worldToLocal(V(0, low, 0)).y - 0.03 - 0.03, ANCHOR.z);
    // the examiner's push
    const show2 = show && push > 0.02;
    const len = 0.04 + 0.08 * push;
    const dn = V(0, -1, 0);
    if (test === 'distraction') {
      for (const i of [0, 1]) {
        const a = nowOn(IL[i], ASIS[i]);
        const dir = V(i ? 0.6 : -0.6, -0.8, 0).normalize();
        arrows[i].set(a.clone().addScaledVector(dir, -len), dir.clone().multiplyScalar(len), i ? '' : 'Examiner\'s hands: down and out on both ASIS', show2);
        dots[i].set(a, i ? '' : 'ASIS (anterior superior iliac spine)', true);
      }
    } else if (test === 'compression') {
      const a = nowOn(ilR, CREST[0]);
      arrows[0].set(a.clone().addScaledVector(dn, -len), dn.clone().multiplyScalar(len), 'Examiner\'s hands: down on the upper iliac crest', show2);
      dots[0].set(a, 'Iliac crest (right, uppermost)', true);
    } else if (test === 'thigh') {
      const knee = wp(rig.legs[0].shank);
      const along = knee.clone().sub(wp(rig.legs[0].thigh)).normalize().negate();
      arrows[0].set(knee.clone().addScaledVector(along, -0.6 * len), along.clone().multiplyScalar(0.6 * len), 'Examiner pushes along the thigh toward the couch', show2);
      names[6].set(wp(rig.legs[0].thigh).lerp(knee, 0.5), 'Right hip bent to 90°: the femur drives the hip bone back', true);
      notes[0].set(nowOn(sac, apex).add(V(0.05, -0.03, 0)), 'Other hand under the sacrum (not drawn)', true);
    } else if (test === 'sacral') {
      const a = nowOn(sac, s2);
      arrows[0].set(a.clone().addScaledVector(dn, -len), dn.clone().multiplyScalar(len), 'Examiner pushes down on the middle of the sacrum', show2);
      dots[0].set(a, 'Middle of the sacrum (S2)', true);
    } else {
      const kL = wp(rig.legs[1].shank), kR = wp(rig.legs[0].shank);
      arrows[0].set(kL.clone().add(V(0, 0.0, -len)).add(V(0, 0.02, 0)), V(0, 0, len), 'Left knee pushed toward the chest: full hip flexion', show2);
      arrows[1].set(kR.clone().add(V(0, len, 0)), V(0, -len, 0), 'Right leg pushed down off the edge: hip extension', show2);
    }
    names[0].set(nowOn(sac, promontory), 'Sacrum', true);
    names[4].set(wp(rig.level.L3), 'Lumbar spine', true);
    names[1].set(nowOn(ilR, CREST[0]).lerp(nowOn(ilR, ASIS[0]), 0.5), 'Hip bone (right): one side of the pelvis', test !== 'compression');
    if (test !== 'thigh') names[5].set(wp(rig.legs[0].thigh).lerp(wp(rig.legs[0].shank), 0.5), 'Thigh (femur)', true);
    names[2].set(nowOn(ilL, CREST[1]).lerp(nowOn(ilL, ASIS[1]), 0.5), 'Hip bone (left)', test !== 'sacral');
    names[3].set(V(ANCHOR.x - 0.25, plinth.position.y + 0.03, ANCHOR.z + 0.2), `${T.pos}${test === 'compression' ? ' (on the left side)' : ''}`, true);
    // the ligaments it stretches most (measured on the model at the true size)
    const top = [...st].sort((a, b) => b.pct - a.pct).filter((x) => x.pct > 0.2).slice(0, 3);
    top.forEach((x, i) => names[7 + i].set(nowOn(x.L.side ? ilL : ilR, x.L.ends[1]).lerp(nowOn(sac, x.L.ends[0]), 0.5), `${nice(x.L.name)}: stretched ${x.pct.toFixed(1)}%`, show));
    r.push({ label: 'Test', value: `${T.name}: ${T.pos.toLowerCase()}` });
    r.push({ label: 'How', value: T.how });
    r.push({ label: 'What it does to the joint', value: T.stress });
    r.push({ label: 'Ligaments stretched most (measured on this model)', value: show ? (top.length ? top.map((x) => `${nice(x.L.name)} ${x.pct.toFixed(1)}%`).join('; ') : 'None at this push') : 'Reveal to see' });
    r.push({ label: 'Accuracy (Laslett et al. 2005)', value: `sensitivity ${T.sens}%, specificity ${T.spec}%${test === 'gaenslen' ? ' (right side; left 50% and 77%)' : ''}`, bar: { share: T.sens / 100, color: '#0f766e' } });
    r.push({ label: 'Use them as a cluster', value: 'Positive means the patient\'s familiar pain is reproduced. Any 2 of distraction, thigh thrust, compression and sacral thrust: sensitivity 88%, specificity 78%. If all are negative, the sacroiliac joint is an unlikely source (Laslett et al. 2005).' });
    r.push({ label: 'Teaching values', value: `Bone movements of 1-1.5° or 1 mm at full push${big ? ', drawn 5 times larger' : ''}; the stretch is measured at the true size.` });
  }

  function update() {
    hideAll();
    rig.root.quaternion.identity();
    rig.root.position.set(0, 0, 0);
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'closure') closure(r, show);
    else if (mode === 'tests') tests(r, show);
    else nutation(r, show);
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
