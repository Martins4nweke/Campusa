// Spine conditions (stage 75) on the real lower lumbar spine: Z-Anatomy L3, L4, L5, the upper sacrum and the three discs
// (the 'lumbar' model of stage 54, joints/v1/lumbar.glb). The vertebrae turn about the same centres as in kineLumbar.ts.
//   mode 'disc'    disc herniation at L3-L4, L4-L5 or L5-S1: paracentral (presses the root that crosses the disc and
//                  leaves one level lower), foraminal or far lateral (presses the root leaving at the same level) or a large
//                  central herniation (presses the dural sac: the cauda equina). The dural sac and the roots are drawings
//                  placed on the real bones; the herniation is a drawn bulge on the real disc.
//   mode 'sten'    lumbar stenosis, central or foraminal, in different postures. The foramen height (between the pedicles,
//                  at L4-L5) and the back of the disc are measured on the posed bones; the canal depth is a teaching value
//                  (normal about 15 mm at the disc) narrowed by the severity and by the posture.
//   mode 'spondy'  spondylolisthesis: isthmic at L5-S1 (L5 is cut at the pars on the real bone: the body slides forward,
//                  the arch stays with the sacrum), degenerative at L4-L5 (the whole of L4 slides), or a pars defect with
//                  no slip. Slip in millimetres and per cent of the S1 (or L5) endplate, the Meyerding grade, the foramen
//                  height and the step between the spinous processes are measured on the bones.
// Sources in the pack: Physiopedia (lumbar radiculopathy), Berra et al. 2021 (far lateral herniation), Inufusa et al. 1996
// (canal and foramen with flexion and extension), AAPM&R (neurogenic claudication), Koslosky and Gendelberg 2020 (Meyerding).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, loadJoint, sm, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';

type Seg = 'L3-L4' | 'L4-L5' | 'L5-S1';
const SEGS: Seg[] = ['L5-S1', 'L4-L5', 'L3-L4'];
const UPPER: Record<Seg, string> = { 'L5-S1': 'L5', 'L4-L5': 'L4', 'L3-L4': 'L3' };
const LOWER: Record<Seg, string> = { 'L5-S1': 'sacrum', 'L4-L5': 'L5', 'L3-L4': 'L4' };
const SHARE: Record<Seg, number> = { 'L5-S1': 0.35, 'L4-L5': 0.35, 'L3-L4': 0.3 };
const EXITS: Record<Seg, string> = { 'L3-L4': 'L3', 'L4-L5': 'L4', 'L5-S1': 'L5' }; // the root leaving through the foramen at this level
const CROSSES: Record<Seg, string> = { 'L3-L4': 'L4', 'L4-L5': 'L5', 'L5-S1': 'S1' }; // the root crossing the back of this disc

/** What each root serves (Physiopedia; Berra et al. 2021). */
export const ROOTS: Record<string, { skin: string; muscle: string; reflex: string; test: string }> = {
  L3: { skin: 'Front of the thigh to the inner side of the knee', muscle: 'Hip flexors and quadriceps (knee extension)', reflex: 'Knee jerk may be reduced', test: 'Femoral nerve stretch (prone knee bend)' },
  L4: { skin: 'Front of the knee and the inner (medial) shin to the inner ankle', muscle: 'Quadriceps and ankle dorsiflexors (tibialis anterior)', reflex: 'Knee jerk reduced', test: 'Femoral nerve stretch (prone knee bend)' },
  L5: { skin: 'Outer shin and the top of the foot to the big toe', muscle: 'Big toe extension (extensor hallucis longus) and ankle dorsiflexion', reflex: 'No reliable reflex', test: 'Straight leg raise' },
  S1: { skin: 'Back of the calf, the outer border and the sole of the foot', muscle: 'Calf (plantarflexion) and the fibular muscles (eversion)', reflex: 'Ankle jerk reduced', test: 'Straight leg raise' },
};
/** Lumbar extension (+) or flexion (-) across L3 to S1 for each posture (teaching values). */
export const STEN_POSTURES: Record<string, { label: string; ext: number }> = {
  stand: { label: 'Standing upright', ext: 0 },
  walk: { label: 'Walking upright', ext: 4 },
  back: { label: 'Bending backwards', ext: 14 },
  downhill: { label: 'Walking downhill', ext: 8 },
  sit: { label: 'Sitting', ext: -14 },
  trolley: { label: 'Leaning on a shopping trolley', ext: -18 },
  cycle: { label: 'Cycling bent forwards', ext: -24 },
};
const MEYERDING = (p: number) => (p <= 0.5 ? 'None' : p <= 25 ? 'Grade I' : p <= 50 ? 'Grade II' : p <= 75 ? 'Grade III' : p <= 100 ? 'Grade IV' : 'Grade V (spondyloptosis)');

const rot = (axis: THREE.Vector3, a: number) => new THREE.Matrix4().makeRotationAxis(axis, a);
const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(rot(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
const T = (v: THREE.Vector3) => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);

/** A tube along a path with a radius that may change along it (0..1 along the path). Rebuilt on every change. */
export function tube(color: number, opacity = 1) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  mat.userData.baseOpacity = opacity;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.renderOrder = 5;
  return {
    mesh,
    /** the viewer clones materials when it loads the model, so colour the mesh's current material */
    col(c: number) { (mesh.material as THREE.MeshStandardMaterial).color.set(c); },
    set(pts: THREE.Vector3[], r: (t: number, p: THREE.Vector3) => number, seg = 48, rad = 12) {
      if (pts.length < 2) { mesh.visible = false; return; }
      mesh.visible = true;
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const P = curve.getSpacedPoints(seg);
      const pos: number[] = [], idx: number[] = [];
      let n0 = V(1, 0, 0);
      for (let i = 0; i <= seg; i++) {
        const t = curve.getTangentAt(i / seg).normalize();
        let n = n0.clone().sub(t.clone().multiplyScalar(n0.dot(t)));
        if (n.lengthSq() < 1e-6) n = V(0, 0, 1).sub(t.clone().multiplyScalar(t.z));
        n.normalize();
        n0 = n;
        const b = t.clone().cross(n).normalize();
        const rr = r(i / seg, P[i]);
        for (let j = 0; j < rad; j++) {
          const a = (j / rad) * Math.PI * 2;
          const q = P[i].clone().addScaledVector(n, Math.cos(a) * rr).addScaledVector(b, Math.sin(a) * rr);
          pos.push(q.x, q.y, q.z);
        }
      }
      for (let i = 0; i < seg; i++)
        for (let j = 0; j < rad; j++) {
          const a = i * rad + j, b = i * rad + ((j + 1) % rad), c = (i + 1) * rad + j, d = (i + 1) * rad + ((j + 1) % rad);
          idx.push(a, c, b, b, c, d);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      mesh.geometry.dispose();
      mesh.geometry = g;
    },
  };
}

/** Split a loaded mesh into two by a test on each triangle's centre (in the model's frame). Positions are baked. */
export function splitMesh(m: THREE.Mesh, back: (p: THREE.Vector3) => boolean): [THREE.Mesh, THREE.Mesh] {
  m.updateMatrix();
  const src = m.geometry;
  const pa = src.getAttribute('position');
  const arr = new Float32Array(pa.count * 3);
  const v = V();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(m.matrix);
    arr.set([v.x, v.y, v.z], i * 3);
  }
  const attr = new THREE.BufferAttribute(arr, 3);
  const index = src.index ? Array.from(src.index.array) : Array.from({ length: pa.count }, (_, i) => i);
  const a: number[] = [], b: number[] = [];
  const c = V();
  for (let i = 0; i < index.length; i += 3) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) c.add(V(arr[index[i + k] * 3], arr[index[i + k] * 3 + 1], arr[index[i + k] * 3 + 2]));
    c.multiplyScalar(1 / 3);
    (back(c) ? b : a).push(index[i], index[i + 1], index[i + 2]);
  }
  const make = (ix: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attr);
    g.setIndex(ix);
    g.computeVertexNormals();
    const mm = new THREE.Mesh(g, (m.material as THREE.Material).clone());
    mm.name = m.name;
    return mm;
  };
  return [make(a), make(b)];
}

export async function buildSpineCond(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'disc');
  const { parts, info } = await loadJoint(base, 'lumbar');
  const segInfo = info.segments as Record<Seg, any>;
  const sc = (s: Seg) => V3(segInfo[s].centre);
  const pz = (s: Seg) => segInfo[s].posterior_z as number;
  const root = new THREE.Group();
  const groups: Record<string, THREE.Group> = {};
  for (const k of ['sacrum', 'L5', 'L5arch', 'L4', 'L3']) {
    groups[k] = new THREE.Group();
    groups[k].matrixAutoUpdate = false;
    root.add(groups[k]);
  }
  // the L5 body (with the pedicles) and the arch behind the pars, cut on the real bone by a plane behind the body
  const backA = V(0, 0, segInfo['L4-L5'].posterior_z), backB = V(0, sc('L5-S1').y, pz('L5-S1'));
  const backDir = backB.clone().sub(backA).normalize();
  const nBack = V(0, -backDir.z, backDir.y); // perpendicular to the back of the body, in the sagittal plane
  if (nBack.z > 0) nBack.multiplyScalar(-1); // pointing backwards
  const backMid = backA.clone().lerp(backB, 0.5);
  const PARS_DEPTH = 0.016; // where the pars is cut, behind the back of the body (placed on these bones)
  interface Soft { mesh: THREE.Mesh; base: Float32Array; seg: Seg; hmin: number; hmax: number }
  const soft: Soft[] = [];
  const bones: Record<string, THREE.Mesh[]> = { sacrum: [], L5: [], L5arch: [], L4: [], L3: [] };
  for (const [name, m] of parts) {
    if (/^(L3|L4|sacrum)$/.test(name)) {
      groups[name].add(m);
      bones[name].push(m);
      continue;
    }
    if (name === 'L5') {
      const [front, arch] = splitMesh(m, (p) => p.clone().sub(backMid).dot(nBack) > PARS_DEPTH);
      groups.L5.add(front);
      groups.L5arch.add(arch);
      bones.L5.push(front);
      bones.L5arch.push(arch);
      continue;
    }
    if (name.startsWith('nucleus')) continue; // the nucleus is not needed here
    const seg = name.replace(/^disc-/, '') as Seg;
    const g = m.geometry;
    const pos = g.getAttribute('position');
    m.updateMatrix();
    const arr = new Float32Array(pos.count * 3);
    const v = V();
    const c = sc(seg), nrm = V3(segInfo[seg].normal).normalize();
    let hmin = Infinity, hmax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrix);
      arr.set([v.x, v.y, v.z], i * 3);
      const h = v.clone().sub(c).dot(nrm);
      hmin = Math.min(hmin, h);
      hmax = Math.max(hmax, h);
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(arr.slice(), 3));
    if (g.index) ng.setIndex(g.index.clone());
    ng.computeVertexNormals();
    m.geometry = ng;
    m.position.set(0, 0, 0);
    m.quaternion.identity();
    m.scale.set(1, 1, 1);
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.color.set(0x9ec5e8);
    mat.transparent = true;
    mat.opacity = 0.6;
    mat.userData.baseOpacity = 0.6;
    mat.depthWrite = false;
    root.add(m);
    soft.push({ mesh: m, base: arr, seg, hmin, hmax });
  }
  const X = (() => {
    const s = segInfo['L4-L5'];
    const front = sc('L4-L5').add(V(0, 0.01, 0.02));
    const moved = front.clone().applyMatrix4(about(V3(s.rotation_centre), V(1, 0, 0), 0.05)).sub(front);
    return moved.y >= 0 ? V(1, 0, 0) : V(-1, 0, 0);
  })();

  // ---------- drawings: dural sac, roots, herniation, ligamentum flavum ----------
  const sac = tube(0xf4d58d, 0.55);
  root.add(sac.mesh);
  const rootTubes: Record<string, ReturnType<typeof tube>> = {};
  for (const r of ['L3', 'L4', 'L5', 'S1']) for (const s of ['R', 'L']) {
    rootTubes[r + s] = tube(0xf0b429, 0.95);
    root.add(rootTubes[r + s].mesh);
  }
  const hern = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5, transparent: true, opacity: 0.85 }));
  hern.renderOrder = 6;
  root.add(hern);
  const flav = [tube(0xeab308, 0.9), tube(0xeab308, 0.9)];
  for (const f of flav) root.add(f.mesh);
  const osteo = [new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd6c7a1, roughness: 0.8 })), new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd6c7a1, roughness: 0.8 }))];
  for (const o of osteo) root.add(o);

  // labels
  const nmV = { L3: nameTag(), L4: nameTag(), L5: nameTag(), sacrum: nameTag() };
  const nmSac = nameTag('#a16207'), nmRoot = nameTag('#b45309'), nmRoot2 = nameTag('#b45309'), nmDisc = nameTag('#2563eb'), nmHern = tag('#e11d48'), nmFlav = nameTag('#a16207'), nmPars = tag('#dc2626'), nmFor = nameTag('#0f766e');
  const forLine = [measureLine('#0f766e', 'Foramen height (dashed teal line)'), measureLine('#0f766e', 'Foramen height (dashed teal line)')];
  const canalLine = measureLine('#7c3aed', 'Canal depth at the disc (dashed purple line)');
  const stepLine = measureLine('#dc2626', 'Step between the spinous processes (dashed red line)');
  const parsLine = measureLine('#b91c1c', 'Gap at the pars (dashed dark red line)');
  const discLine = measureLine('#2563eb', 'Height at the back of the disc (dashed blue line)');
  const press = pointMark('#e11d48', 0.002);
  const labels: THREE.Object3D[] = [];
  for (const t of [...Object.values(nmV), nmSac, nmRoot, nmRoot2, nmDisc, nmHern, nmFlav, nmPars, nmFor]) { root.add(t.object); labels.push(t.object); }
  for (const l of [...forLine, canalLine, stepLine, parsLine, discLine]) { root.add(l.object, l.label); labels.push(l.label); }
  root.add(press.object, press.label);
  labels.push(press.label);

  let values: PlayValues = { level: 'L4-L5', type: 'para', side: 'right', size: 70, kind: 'central', severity: 'moderate', posture: 'stand', stype: 'isthmic', slip: 30, ...preset, mode };
  let out: Readout[] = [];
  let anim: number | undefined;

  // ---------- posing ----------
  function pose(totalExt: number, slipM: { seg: Seg | null; d: number }) {
    const m: Record<string, THREE.Matrix4> = { sacrum: new THREE.Matrix4() };
    const segAngle: Record<Seg, number> = { 'L5-S1': 0, 'L4-L5': 0, 'L3-L4': 0 };
    let lower = m.sacrum;
    for (const s of SEGS) {
      const a = totalExt * SHARE[s];
      segAngle[s] = a;
      let local = about(V3(segInfo[s].rotation_centre), X, a * D2R);
      if (slipM.seg === s && slipM.d !== 0) {
        // forwards along the lower vertebra's upper endplate
        const nrm = V3(segInfo[s].normal).normalize();
        const fw = V(0, 0, 1).sub(nrm.clone().multiplyScalar(nrm.z)).normalize();
        local = T(fw.multiplyScalar(slipM.d)).multiply(local);
      }
      const up = lower.clone().multiply(local);
      m[UPPER[s]] = up;
      lower = up;
    }
    // the L5 arch: with the sacrum when the pars is broken, else with the L5 body
    const isthmic = slipM.seg === 'L5-S1' && mode === 'spondy' && String(values.stype) !== 'degen';
    m.L5arch = isthmic ? about(V3(segInfo['L5-S1'].rotation_centre), X, segAngle['L5-S1'] * 0.6 * D2R) : m.L5;
    for (const k of Object.keys(groups)) {
      groups[k].matrix.copy(m[k]);
      groups[k].matrixWorldNeedsUpdate = true;
    }
    const p = V(), a = V(), b = V();
    for (const sf of soft) {
      const c = sc(sf.seg), nrm = V3(segInfo[sf.seg].normal).normalize();
      const ml = m[LOWER[sf.seg]], mu = m[UPPER[sf.seg]];
      const attr = sf.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        p.set(sf.base[i * 3], sf.base[i * 3 + 1], sf.base[i * 3 + 2]);
        const w = Math.min(1, Math.max(0, (p.clone().sub(c).dot(nrm) - sf.hmin) / (sf.hmax - sf.hmin)));
        a.copy(p).applyMatrix4(ml);
        b.copy(p).applyMatrix4(mu);
        a.lerp(b, w);
        attr.setXYZ(i, a.x, a.y, a.z);
      }
      attr.needsUpdate = true;
      sf.mesh.geometry.computeVertexNormals();
      sf.mesh.geometry.computeBoundingSphere();
    }
    root.updateMatrixWorld(true);
    return { m, segAngle };
  }
  /** A rest-frame point carried by a vertebra (or blended between two) to the posed frame. */
  const carry = (m: Record<string, THREE.Matrix4>, p: THREE.Vector3) => {
    const ys: [string, number][] = [['L3', sc('L3-L4').y + 0.018], ['L4', sc('L3-L4').y * 0.5], ['L5', sc('L5-S1').y * 0.5], ['sacrum', sc('L5-S1').y - 0.02]];
    if (p.y >= ys[0][1]) return p.clone().applyMatrix4(m.L3);
    if (p.y <= ys[3][1]) return p.clone().applyMatrix4(m.sacrum);
    for (let i = 0; i < 3; i++) {
      const [k1, y1] = ys[i], [k2, y2] = ys[i + 1];
      if (p.y <= y1 && p.y >= y2) {
        const w = (y1 - p.y) / (y1 - y2);
        return p.clone().applyMatrix4(m[k1]).lerp(p.clone().applyMatrix4(m[k2]), w);
      }
    }
    return p.clone();
  };
  /** Foramen height between two landmark points on the pedicles above and below the level, each carried by its own bone.
   *  At rest they are 21 mm apart (a typical lumbar foramen height); the change with posture or slip is measured. */
  function foramen(m: Record<string, THREE.Matrix4>, s: Seg, side: number) {
    const c = sc(s);
    const pu = V(side * 0.018, c.y + 0.0105, pz(s) - 0.006), pl = V(side * 0.018, c.y - 0.0105, pz(s) - 0.006);
    const up = s === 'L5-S1' ? 'L5' : UPPER[s];
    const top = pu.applyMatrix4(m[up]), bot = pl.applyMatrix4(m[LOWER[s]]);
    return { h: top.distanceTo(bot), top, bot, ok: true };
  }
  /** Height at the back of the disc, between the two endplates (measured on the posed bones). */
  function backHeight(m: Record<string, THREE.Matrix4>, s: Seg) {
    const si = segInfo[s];
    const c = sc(s), nrm = V3(si.normal).normalize(), h = si.height_mm / 1000;
    const bz = V(0, 0, si.posterior_z - si.centre[2] + 0.003);
    const a = c.clone().add(bz).add(nrm.clone().multiplyScalar(h / 2)).applyMatrix4(m[UPPER[s]]);
    const b = c.clone().add(bz).add(nrm.clone().multiplyScalar(-h / 2)).applyMatrix4(m[LOWER[s]]);
    return { h: a.distanceTo(b), a, b };
  }

  // rest-frame paths of the sac and the roots
  const canalZ = (s: Seg) => pz(s) - 0.009;
  const sacRest = [V(0, 0.07, canalZ('L3-L4') + 0.002), V(0, sc('L3-L4').y, canalZ('L3-L4')), V(0, sc('L4-L5').y, canalZ('L4-L5')), V(0, sc('L5-S1').y, canalZ('L5-S1')), V(0, -0.065, -0.048)];
  const rootRest = (r: string, s: number): THREE.Vector3[] => {
    const exitAt = (seg: Seg) => [V(s * 0.024, sc(seg).y + 0.009, pz(seg) - 0.002), V(s * 0.038, sc(seg).y - 0.006, pz(seg) + 0.006), V(s * 0.05, sc(seg).y - 0.024, pz(seg) + 0.014)];
    if (r === 'L3') return [V(s * 0.004, 0.064, canalZ('L3-L4') + 0.001), V(s * 0.012, 0.05, pz('L3-L4') - 0.006), ...exitAt('L3-L4')];
    if (r === 'L4') return [V(s * 0.004, sc('L3-L4').y + 0.004, canalZ('L3-L4')), V(s * 0.011, sc('L3-L4').y - 0.003, pz('L3-L4') - 0.004), V(s * 0.014, sc('L3-L4').y * 0.45, pz('L4-L5') - 0.005), ...exitAt('L4-L5')];
    if (r === 'L5') return [V(s * 0.004, sc('L4-L5').y + 0.006, canalZ('L4-L5')), V(s * 0.011, sc('L4-L5').y - 0.002, pz('L4-L5') - 0.004), V(s * 0.014, sc('L5-S1').y * 0.5, pz('L5-S1') + 0.002), ...exitAt('L5-S1')];
    return [V(s * 0.004, sc('L5-S1').y + 0.007, canalZ('L5-S1')), V(s * 0.011, sc('L5-S1').y - 0.002, pz('L5-S1') - 0.004), V(s * 0.016, -0.055, -0.04), V(s * 0.024, -0.068, -0.03), V(s * 0.032, -0.075, -0.012)];
  };

  const numV = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : Number(values[k] ?? d));
  const str = (k: string, d: string) => (values[k] !== undefined ? String(values[k]) : d);
  const mm = (m: number) => `${(m * 1000).toFixed(1)} mm`;

  function update() {
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    for (const t of [nmSac, nmRoot, nmRoot2, nmDisc, nmHern, nmFlav, nmPars, nmFor]) t.set(V(), '', false);
    for (const l of [...forLine, canalLine, stepLine, parsLine, discLine]) l.set(V(), V(), '', false);
    press.set(V(), '', false);
    hern.visible = false;
    for (const f of flav) f.mesh.visible = false;
    for (const o of osteo) o.visible = false;
    for (const t of Object.values(rootTubes)) { t.mesh.visible = false; t.col(0xf0b429); }
    sac.col(0xf4d58d);

    let ext = 0;
    let slip = { seg: null as Seg | null, d: 0 };
    let slipPct = 0;
    const stype = str('stype', 'isthmic');
    if (mode === 'sten') {
      const P = STEN_POSTURES[str('posture', 'stand')] ?? STEN_POSTURES.stand;
      ext = anim !== undefined ? 14 * Math.sin(anim * Math.PI * 2) * (anim < 0.5 ? 1 : 1.7) : P.ext;
    } else if (mode === 'spondy') {
      const seg: Seg = stype === 'degen' ? 'L4-L5' : 'L5-S1';
      slipPct = stype === 'lysis' ? 0 : Math.max(0, Math.min(100, numV('slip', 30))) * (anim ?? 1);
      slip = { seg, d: (slipPct / 100) * (segInfo[seg].depth_mm / 1000) };
    } else if (mode === 'disc') {
      ext = anim !== undefined ? -12 * Math.sin(Math.min(1, anim * 2) * Math.PI / 2) * (1 - sm(0.7, 1, anim)) : 0;
    }
    const { m, segAngle } = pose(ext, slip);

    // names on the bones
    nmV.L3.set(sc('L3-L4').add(V(0, 0.022, 0.012)).applyMatrix4(m.L3), 'L3 vertebra', true);
    nmV.L4.set(sc('L3-L4').lerp(sc('L4-L5'), 0.5).add(V(0, 0, 0.016)).applyMatrix4(m.L4), 'L4 vertebra', true);
    nmV.L5.set(sc('L4-L5').lerp(sc('L5-S1'), 0.5).add(V(0, 0, 0.016)).applyMatrix4(m.L5), mode === 'spondy' && stype !== 'degen' ? 'L5 vertebral body' : 'L5 vertebra', true);
    nmV.sacrum.set(sc('L5-S1').add(V(0, -0.03, 0.005)), 'Sacrum (S1)', true);

    // the dural sac and the roots, carried by the bones
    const sacPts = sacRest.map((p) => carry(m, p));
    const side = str('side', 'right') === 'left' ? 1 : -1; // the person's right is -x
    let squeezeSac = (_t: number) => 1;
    const level = (['L3-L4', 'L4-L5', 'L5-S1'].includes(str('level', 'L4-L5')) ? str('level', 'L4-L5') : 'L4-L5') as Seg;

    if (mode === 'disc') {
      const type = str('type', 'para');
      const size = Math.max(0, Math.min(100, numV('size', 70))) / 100 * (anim !== undefined ? sm(0, 0.5, anim) : 1);
      const c = sc(level);
      const rr = 0.0025 + 0.004 * size;
      let hc: THREE.Vector3;
      if (type === 'central') hc = V(0, c.y, pz(level) - 0.001 - 0.006 * size);
      else if (type === 'far') hc = V(side * 0.023, c.y + 0.004, pz(level) + 0.001 - 0.003 * size);
      else hc = V(side * 0.010, c.y, pz(level) - 0.001 - 0.004 * size);
      const hw = hc.clone().applyMatrix4(m[LOWER[level]]).lerp(hc.clone().applyMatrix4(m[UPPER[level]]), 0.5);
      hern.visible = size > 0.02;
      hern.position.copy(hw);
      hern.scale.set(rr * (type === 'central' ? 1.5 : 1), rr * 0.8, rr);
      const target = type === 'central' ? 'sac' : type === 'far' ? EXITS[level] : CROSSES[level];
      const pressed = size > 0.25;
      // the roots; the one pressed is pushed aside by the bulge and drawn red
      for (const rn of ['L3', 'L4', 'L5', 'S1']) for (const [sd, s] of [['R', -1], ['L', 1]] as [string, number][]) {
        const t = rootTubes[rn + sd];
        let pts = rootRest(rn, s).map((p) => carry(m, p));
        const isHit = pressed && ((target === rn && s === side) || (target === 'sac' && size > 0.55 && rn !== 'L3' && ['L3-L4', 'L4-L5', 'L5-S1'].indexOf(level) <= ['L4', 'L5', 'S1'].indexOf(rn)));
        if (hern.visible) pts = pts.map((p) => {
          const d = p.clone().sub(hw);
          const lim = rr * 1.6;
          return d.length() < lim ? hw.clone().add(d.setLength(lim)) : p;
        });
        t.set(pts, () => (isHit ? 0.0021 : 0.0017), 40, 8);
        if (isHit) t.col(0xdc2626);
      }
      if (type === 'central' && size > 0.4) squeezeSac = (tt) => 1 - 0.55 * size * Math.exp(-(((tt - [0.3, 0.5, 0.75][['L3-L4', 'L4-L5', 'L5-S1'].indexOf(level)]) / 0.08) ** 2));
      if (type === 'central' && size > 0.4) sac.col(0xf87171);
      nmDisc.set(c.clone().add(V(0, 0, 0.014)).applyMatrix4(m[LOWER[level]]).lerp(c.clone().add(V(0, 0, 0.014)).applyMatrix4(m[UPPER[level]]), 0.5), `Disc ${level}`, true);
      nmHern.set(hw, type === 'central' ? 'Central herniation' : type === 'far' ? 'Foraminal (far lateral) herniation' : 'Paracentral herniation', hern.visible && show);
      const rootName = target === 'sac' ? '' : target;
      if (rootName) {
        const rp = rootRest(rootName, side).map((p) => carry(m, p));
        nmRoot.set(rp[type === 'far' ? rp.length - 2 : 1], `${rootName} nerve root (${side < 0 ? 'right' : 'left'})${show && pressed ? ': pressed' : ''}`, true);
      } else nmRoot.set(sacPts[1].clone().add(V(0.01, 0.01, 0)), 'Nerve roots in the dural sac (cauda equina)', true);
      const other = type === 'far' ? CROSSES[level] : EXITS[level];
      const op = rootRest(other, side).map((p) => carry(m, p));
      nmRoot2.set(op[op.length - 1], `${other} nerve root (${type === 'far' ? 'crosses this disc' : 'leaves at this level'})`, type !== 'central');
      nmSac.set(sacPts[0].clone().add(V(0, 0.004, 0)), 'Dural sac', true);
      press.set(hw.clone().add(V(0, rr * 0.9, 0)), '', false);

      const R0 = target === 'sac' ? null : ROOTS[target];
      r.push({ label: 'Level and type', value: `${level}, ${type === 'central' ? 'large central' : type === 'far' ? 'foraminal or far lateral' : 'paracentral (posterolateral)'}, ${side < 0 ? 'right' : 'left'} side` });
      r.push({ label: 'Size of the bulge (teaching drawing)', value: `${Math.round(size * 100)}%`, bar: { share: size, color: '#e11d48' } });
      if (!show) r.push({ label: 'Root pressed', value: 'Answer hidden until the reveal' });
      else if (!pressed) r.push({ label: 'Root pressed', value: 'None yet: the bulge does not reach a root', tone: 'ok' });
      else if (R0) {
        r.push({ label: 'Root pressed', value: `${target} (${type === 'far' ? 'the root leaving at this level' : 'the root crossing this disc, leaving one level lower'})`, tone: 'bad' });
        r.push({ label: 'Skin (dermatome)', value: R0.skin });
        r.push({ label: 'Weak muscles (key muscles)', value: R0.muscle });
        r.push({ label: 'Reflex', value: R0.reflex });
        r.push({ label: 'Nerve tension test', value: R0.test });
      } else {
        r.push({ label: 'Pressed', value: size > 0.55 ? 'The dural sac and the roots below in it (cauda equina), both sides' : 'The front of the dural sac', tone: 'bad' });
        r.push({ label: 'Red flags (refer urgently)', value: 'Numbness in the saddle area, new bladder or bowel trouble, weakness in both legs: cauda equina syndrome', tone: 'bad' });
      }
      r.push({ label: 'Rule', value: 'A paracentral herniation presses the root that crosses the disc (L4-L5 presses L5); a foraminal one presses the root leaving at that level (L4-L5 presses L4)' });
      r.push({ label: 'How common', value: 'About 95% of lumbar herniations are at L4-L5 or L5-S1; most are paracentral; far lateral ones are about 7 to 12%' });
      r.push({ label: 'Playing', value: 'The bulge grows while the spine bends forwards (sitting, lifting): flexion pushes the nucleus backwards' });
      r.push({ label: 'Drawn, not measured', value: 'The dural sac, the roots and the bulge are drawings placed on the real bones and discs' });
    }

    if (mode === 'sten') {
      const kind = str('kind', 'central');
      const sev = str('severity', 'moderate');
      const sevMm = sev === 'none' ? 0 : sev === 'severe' ? 0.0065 : 0.0035;
      const flexion = -segAngle['L4-L5'];
      // canal depth at the L4-L5 disc: a teaching value: 15 mm normal, less the bulge and the thick flavum, which
      // buckles in extension and is stretched flat in flexion (Inufusa 1996 gives the direction, not these sizes)
      const buckleAt = (fl: number) => (fl < 0 ? -fl * 0.22 : -fl * 0.12) / 1000 * (sev === 'none' ? 0.6 : 1);
      const buckle = buckleAt(flexion);
      const canalAt = (fl: number) => Math.max(0.004, 0.015 - (kind === 'central' ? sevMm : sevMm * 0.3) - buckleAt(fl));
      const canal = canalAt(flexion);
      const forR = foramen(m, 'L4-L5', -1), forL = foramen(m, 'L4-L5', 1);
      const back = backHeight(m, 'L4-L5');
      const rest = pose(0, { seg: null, d: 0 });
      const for0 = foramen(rest.m, 'L4-L5', -1), back0 = backHeight(rest.m, 'L4-L5');
      pose(ext, slip);
      // foraminal stenosis: a flatter disc (its back loses height) and a spur at the facet joint (teaching values)
      const discLoss = kind === 'foraminal' ? sevMm * 0.8 : sevMm * 0.15;
      const spur = kind === 'foraminal' ? sevMm * 0.6 : sevMm * 0.15;
      const forEff = forR.h - discLoss - spur;
        const sacR = 0.0065;
      squeezeSac = (tt) => {
        const k = Math.min(1, (canal * 0.5) / sacR);
        return 1 - (1 - k) * Math.exp(-(((tt - 0.5) / 0.1) ** 2));
      };
      const tightCanal = canal <= 0.01;
      const tightFor = forEff <= 0.015;
      if (tightCanal) sac.col(0xf87171);
      for (const rn of ['L3', 'L4', 'L5', 'S1']) for (const [sd, s] of [['R', -1], ['L', 1]] as [string, number][]) {
        const t = rootTubes[rn + sd];
        t.set(rootRest(rn, s).map((p) => carry(m, p)), () => 0.0017, 40, 8);
        if (show && rn === 'L4' && tightFor) t.col(0xdc2626);
        if (show && rn !== 'L3' && kind === 'central' && tightCanal) t.col(0xef4444);
      }
      // flavum (both sides) from the L4 arch to the L5 arch, bulging forwards when it buckles
      for (const [i, s] of [[0, -1], [1, 1]] as [number, number][]) {
        const a0 = V(s * 0.007, sc('L4-L5').y + 0.009, pz('L4-L5') - 0.019), b0 = V(s * 0.007, sc('L4-L5').y - 0.011, pz('L4-L5') - 0.021);
        const a = a0.clone().applyMatrix4(m.L4), b = b0.clone().applyMatrix4(m.L5);
        const mid = a.clone().lerp(b, 0.5).add(V(0, 0, buckle * 1.2 + (kind === 'central' ? sevMm * 0.5 : 0)));
        flav[i].set([a, mid, b], () => 0.0018 + (kind === 'central' ? sevMm * 0.25 : 0), 16, 8);
      }
      for (const [i, s] of [[0, -1], [1, 1]] as [number, number][]) {
        osteo[i].visible = spur > 0.0005;
        osteo[i].position.copy(V(s * 0.019, sc('L4-L5').y + 0.002, pz('L4-L5') - 0.011).applyMatrix4(m.L5));
        osteo[i].scale.setScalar(spur * 0.8 + 0.0008);
      }
      forLine[0].set(forR.top, forR.bot, `Foramen height L4-L5 (right) ${mm(forEff)}`, true);
      forLine[1].set(forL.top, forL.bot, '', true);
      discLine.set(back.a, back.b, `Back of the disc ${back.h >= back0.h ? '+' : '−'}${mm(Math.abs(back.h - back0.h))}`, true);
      const discBack = V(0, sc('L4-L5').y, pz('L4-L5')).applyMatrix4(m.L5).lerp(V(0, sc('L4-L5').y, pz('L4-L5')).applyMatrix4(m.L4), 0.5);
      canalLine.set(discBack, discBack.clone().add(V(0, 0, -canal)), `Canal depth ${mm(canal)}`, true);
      nmFlav.set(V(0.007, sc('L4-L5').y - 0.001, pz('L4-L5') - 0.02).applyMatrix4(m.L5), 'Ligamentum flavum (drawn)', true);
      nmSac.set(sacPts[0], 'Dural sac with the nerve roots (drawn)', true);
      nmRoot.set(rootRest('L4', -1).map((p) => carry(m, p))[3], 'L4 root in the foramen', true);
      if (spur > 0.0005) nmFor.set(osteo[1].position.clone(), 'Bony spur at the facet joint (drawn)', true);
      const P = STEN_POSTURES[str('posture', 'stand')] ?? STEN_POSTURES.stand;
      const pct = (x: number, x0: number) => `${x >= x0 ? '+' : '−'}${Math.abs(((x - x0) / x0) * 100).toFixed(0)}%`;
      r.push({ label: anim !== undefined ? 'Playing' : 'Posture', value: anim !== undefined ? 'Bending backwards then forwards' : P.label });
      r.push({ label: 'Lumbar movement L3 to S1 (teaching value for the posture)', value: ext >= 0 ? `${ext.toFixed(0)}° extension` : `${(-ext).toFixed(0)}° flexion` });
      r.push({ label: 'Foramen height L4-L5, right (21 mm upright set; the change is measured on the bones)', value: `${mm(forEff)} (posture ${pct(forR.h, for0.h)})`, tone: show ? (forEff <= 0.015 ? 'bad' : forR.h < for0.h - 0.0003 ? 'warn' : 'ok') : undefined, bar: { share: Math.min(1, forEff / 0.025), color: forEff <= 0.015 ? '#b91c1c' : '#0f766e' } });
      r.push({ label: 'Back of the L4-L5 disc: change from upright (measured on the bones)', value: `${back.h >= back0.h ? 'opens' : 'closes'} ${mm(Math.abs(back.h - back0.h))}${discLoss > 0.0003 ? `; a worn disc takes off a further ${mm(discLoss)} (teaching)` : ''}` });
      r.push({ label: 'Central canal depth at the L4-L5 disc (teaching value)', value: `${mm(canal)} ${canal <= 0.01 ? '(absolute stenosis: 10 mm or less)' : canal < 0.013 ? '(relative stenosis: 10 to 13 mm)' : '(normal: over 13 mm)'}`, tone: show ? (canal <= 0.01 ? 'bad' : canal < 0.013 ? 'warn' : 'ok') : undefined, bar: { share: Math.min(1, canal / 0.018), color: canal <= 0.01 ? '#b91c1c' : canal < 0.013 ? '#b45309' : '#15803d' } });
      const pts: [number, number][] = [];
      for (let e = -25; e <= 15; e += 2.5) pts.push([e, canalAt(-e * SHARE['L4-L5']) * 1000]);
      r.push({ label: 'Canal depth against posture', value: mm(canal), curve: { title: 'Canal depth against lumbar extension', x: 'Flexion (−) / extension (+) (°)', y: 'Depth (mm)', xMin: -25, xMax: 15, yMin: 0, yMax: 18, series: [{ label: 'Canal depth (teaching)', color: '#7c3aed', points: pts }], at: [ext, canal * 1000], marks: [{ x: 0, label: 'upright' }] } });
      r.push({ label: 'Critical sizes (Hasegawa et al. 1995, cadavers)', value: 'Roots were pressed in 8 of 10 foramina with the back of the disc 4 mm or less, and in 4 of 5 with a foramen 15 mm or less high' });
      r.push({ label: 'Flexion and extension (Inufusa et al. 1996, cadavers)', value: 'Foramen area 12% larger in flexion and 15% smaller in extension; roots pressed in the foramen in 15% in flexion, 21% neutral, 33% in extension' });
      r.push({ label: 'Symptoms (neurogenic claudication)', value: show ? (tightCanal || tightFor ? (ext > 0 ? 'Leg pain, heaviness or tingling with standing and walking upright' : 'Easing: bending forwards opens the canal and the foramen') : 'Room enough in this posture') : 'Answer hidden until the reveal', tone: show && (tightCanal || tightFor) && ext > 0 ? 'bad' : undefined });
      r.push({ label: 'Drawn, not measured', value: 'The dural sac, roots, ligamentum flavum, disc wear and spurs; the canal depth and its change with posture are teaching values' });
    }

    if (mode === 'spondy') {
      const seg: Seg = stype === 'degen' ? 'L4-L5' : 'L5-S1';
      const up = UPPER[seg], lo = LOWER[seg];
      // measured: slip of the back of the upper body over the lower one, per cent of the lower endplate depth
      const depth = segInfo[seg].depth_mm / 1000;
      const slipMm = slip.d;
      // canal room at the slipped level: from the back of the lower body to the arch of the upper vertebra (15 mm set
      // without a slip; the change is measured as the arch moves with the slip or stays behind)
      const archRest = V(0, sc(seg).y + 0.004, pz(seg) - 0.02), bodyRest = V(0, sc(seg).y - 0.004, pz(seg));
      const archM = stype === 'degen' ? m[up] : m.L5arch;
      const archMove = archRest.clone().applyMatrix4(archM).sub(archRest).z - bodyRest.clone().applyMatrix4(m[lo]).sub(bodyRest).z;
      const canalRoom = Math.max(0.002, 0.015 - archMove);
      const rest = pose(0, { seg: null, d: 0 });
      const tips = info.spinous_tips as Record<string, number[]>;
      const tipRestL5 = V3(tips.L5), tipRestL4 = V3(tips.L4);
      pose(ext, slip);
      const tipL4 = tipRestL4.clone().applyMatrix4(m.L4), tipL5 = tipRestL5.clone().applyMatrix4(m.L5arch);
      const tipL4r = tipRestL4.clone(), tipL5r = tipRestL5.clone();
      const step = (tipL4.z - tipL5.z) - (tipL4r.z - tipL5r.z);
      for (const rn of ['L3', 'L4', 'L5', 'S1']) for (const [sd, s] of [['R', -1], ['L', 1]] as [string, number][]) {
        const t = rootTubes[rn + sd];
        t.set(rootRest(rn, s).map((p) => carry(m, p)), () => 0.0017, 40, 8);
        if (show && slipPct > 25 && stype === 'isthmic' && rn === 'L5') t.col(0xdc2626);
        if (show && canalRoom <= 0.01 && stype === 'degen' && (rn === 'L5' || rn === 'S1')) t.col(0xef4444);
      }
      const ab = archRest.clone().applyMatrix4(archM), bb = bodyRest.clone().applyMatrix4(m[lo]);
      canalLine.set(bb, V(bb.x, bb.y, bb.z - canalRoom), `Canal room ${mm(canalRoom)}`, true);
      void ab;
      if (stype === 'degen' && canalRoom <= 0.01) sac.col(0xf87171);
      // the gap at the pars
      if (stype !== 'degen') {
        const parsRest = backMid.clone().addScaledVector(nBack, PARS_DEPTH).add(V(-0.016, 0, 0));
        const pa = parsRest.clone().applyMatrix4(m.L5), pb = parsRest.clone().applyMatrix4(m.L5arch);
        parsLine.set(pa, pb, '', pa.distanceTo(pb) > 0.0005);
        nmPars.set(pa.clone().lerp(pb, 0.5), stype === 'lysis' ? 'Pars defect (spondylolysis), no slip yet' : `Pars defect: the two parts are ${mm(pa.distanceTo(pb))} apart`, true);
      }
      stepLine.set(V(0, tipL4.y, tipL4.z), V(0, tipL4.y, tipL5.z + (tipL4r.z - tipL5r.z)), Math.abs(step) > 0.001 ? `Step ${mm(Math.abs(step))}` : '', show && Math.abs(step) > 0.001);
      nmSac.set(sacPts[0], 'Dural sac (drawn)', true);
      nmRoot.set(rootRest(EXITS[seg], -1).map((p) => carry(m, p))[stype === 'degen' ? 3 : 3], `${EXITS[seg]} root (leaves at ${seg})`, true);
      const pct = slipPct;
      r.push({ label: 'Type and level', value: stype === 'degen' ? 'Degenerative at L4-L5: the facet joints and disc wear and the whole of L4 slides' : stype === 'lysis' ? 'Pars defect at L5 without a slip (spondylolysis)' : 'Isthmic at L5-S1: a break in the pars lets the L5 body slide while its arch stays' });
      r.push({ label: `Slip of ${up} on ${lo === 'sacrum' ? 'S1' : lo}`, value: `${mm(slipMm)} = ${pct.toFixed(0)}% of the ${depth * 1000 | 0} mm endplate`, bar: { share: Math.min(1, pct / 100), color: pct > 50 ? '#b91c1c' : pct > 25 ? '#b45309' : '#15803d' } });
      r.push({ label: 'Meyerding grade', value: show ? MEYERDING(pct) : 'Answer hidden until the reveal', tone: show && pct > 50 ? 'bad' : show && pct > 25 ? 'warn' : undefined });
      r.push({ label: `Canal room at ${seg} (15 mm without a slip set; the change is measured)`, value: `${mm(canalRoom)}${stype === 'degen' ? ': the L4 arch comes forwards with its body' : ': the L5 arch stays behind, so the canal is not narrowed'}`, tone: show && canalRoom <= 0.01 ? 'bad' : show && canalRoom < 0.013 ? 'warn' : undefined });
      r.push({ label: 'Step between the spinous processes (measured)', value: Math.abs(step) > 0.001 ? `${mm(Math.abs(step))}: ${stype === 'degen' ? 'L4 forward of L5' : 'L4 forward of L5 (the L5 spinous process stays with its arch)'}` : 'None' });
      r.push({ label: 'What it endangers', value: stype === 'degen' ? 'The central canal (the L4 arch moves forwards with its body): stenosis and neurogenic claudication; the L5 roots' : 'The L5 roots as they leave at L5-S1 (the slid body and the tissue at the pars defect crowd the foramen); the canal is spared because the arch stays behind' });
      r.push({ label: 'Meyerding grades', value: 'I up to 25%, II 25 to 50%, III 50 to 75%, IV 75 to 100%, V more than 100%; I and II are low grade' });
      r.push({ label: 'On these bones', value: 'L5 is cut at the pars by a plane 16 mm behind the back of its body; the slip runs along the lower endplate' });
    }

    // the sac (with any narrowing)
    sac.set(sacPts, (t) => 0.0065 * squeezeSac(t), 64, 14);
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : (t % 6) / 6;
      update();
    },
    readouts: () => out,
  };
}
