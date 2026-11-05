// The lumbar spine and pelvis on real bones (Z-Anatomy L1-L5, sacrum, both hip bones, the tops of both femurs and the
// five lumbar discs; tools/medvr/za_stage55a.py). The femurs stay still; the pelvis and sacrum turn about the line
// through the two femoral head centres; each vertebra turns on the one below about a centre near the back of its
// disc, and each disc changes shape between its two vertebrae (front and back heights and side heights measured).
//   mode 'rhythm'    lumbopelvic rhythm in forward bending: how much comes from the lumbar spine and how much from
//                    the pelvis turning at the hips (normal, tight hamstrings, stiff lumbar spine)
//   mode 'coupling'  side bending with coupled axial rotation (none, opposite side, same side)
// The shares and the coupling ratio are teaching values; the disc heights and the tilt of the pelvis are measured.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

type Seg = 'L1-L2' | 'L2-L3' | 'L3-L4' | 'L4-L5' | 'L5-S1';
const SEGS: Seg[] = ['L5-S1', 'L4-L5', 'L3-L4', 'L2-L3', 'L1-L2']; // from the bottom up
const UPPER: Record<Seg, string> = { 'L5-S1': 'L5', 'L4-L5': 'L4', 'L3-L4': 'L3', 'L2-L3': 'L2', 'L1-L2': 'L1' };
const LOWER: Record<Seg, string> = { 'L5-S1': 'pelvis', 'L4-L5': 'L5', 'L3-L4': 'L4', 'L2-L3': 'L3', 'L1-L2': 'L2' };
/** Share of lumbar flexion at each level (teaching values; most at L4-L5 and L5-S1). */
const FLEX_SHARE: Record<Seg, number> = { 'L5-S1': 0.24, 'L4-L5': 0.24, 'L3-L4': 0.2, 'L2-L3': 0.17, 'L1-L2': 0.15 };

const rot = (axis: THREE.Vector3, a: number) => new THREE.Matrix4().makeRotationAxis(axis, a);
const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(rot(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

export async function buildSpine(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'spine');
  const root = new THREE.Group();
  const groups: Record<string, THREE.Group> = {};
  for (const k of ['pelvis', 'L5', 'L4', 'L3', 'L2', 'L1']) {
    groups[k] = new THREE.Group();
    groups[k].matrixAutoUpdate = false;
    root.add(groups[k]);
  }
  const segInfo = info.segments as Record<Seg, any>;
  interface Soft { mesh: THREE.Mesh; base: Float32Array; seg: Seg; hmin: number; hmax: number }
  const soft: Soft[] = [];
  for (const [name, m] of parts) {
    if (/^femur/.test(name)) {
      root.add(m);
      continue;
    }
    if (name === 'sacrum' || /^hip-/.test(name)) {
      groups.pelvis.add(m);
      continue;
    }
    if (/^L[1-5]$/.test(name)) {
      groups[name].add(m);
      continue;
    }
    const seg = name.replace(/^disc-/, '') as Seg;
    const s = segInfo[seg];
    const pos = m.geometry.getAttribute('position');
    m.updateMatrix();
    const arr = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    const c = V3(s.centre), nrm = V3(s.normal).normalize();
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
    if (m.geometry.index) ng.setIndex(m.geometry.index.clone());
    ng.computeVertexNormals();
    m.geometry = ng;
    m.position.set(0, 0, 0);
    m.quaternion.identity();
    m.scale.set(1, 1, 1);
    root.add(m);
    soft.push({ mesh: m, base: arr, seg, hmin, hmax });
  }
  // axes, signed: flexion moves the front of the upper vertebra down; the pelvis tilts forwards (ASIS down);
  // side bending to the right (the patient's right, -X) tilts the top to the right; rotation to the right turns the
  // front of the vertebra to the right
  const asis = V3(info.asis), psis = V3(info.psis);
  const sideOf = (axis: THREE.Vector3, pt: THREE.Vector3, pivot: THREE.Vector3, want: THREE.Vector3) => {
    const moved = pt.clone().applyMatrix4(about(pivot, axis, 0.05)).sub(pt);
    return moved.dot(want) >= 0 ? axis.clone() : axis.clone().multiplyScalar(-1);
  };
  const X = sideOf(V(1, 0, 0), V3(segInfo['L4-L5'].centre).add(V(0, 0.01, 0.02)), V3(segInfo['L4-L5'].rotation_centre), V(0, -1, 0));
  const pelvisAx = sideOf(V(1, 0, 0), asis, V(), V(0, -1, 0));
  const Zs = sideOf(V(0, 0, 1), V3(segInfo['L1-L2'].centre), V3(segInfo['L5-S1'].rotation_centre), V(-1, 0, 0));

  // stage 58d: the vertebrae, the discs, the pelvis, the hip joints and the hamstrings named on the model
  const segC = (k: Seg) => V3(segInfo[k].centre);
  const vNames: Record<string, ReturnType<typeof nameTag>> = {};
  const vAt: Record<string, THREE.Vector3> = {
    L1: segC('L1-L2').add(V(0, 0.016, 0.012)),
    L2: segC('L1-L2').lerp(segC('L2-L3'), 0.5).add(V(0, 0, 0.014)),
    L3: segC('L2-L3').lerp(segC('L3-L4'), 0.5).add(V(0, 0, 0.014)),
    L4: segC('L3-L4').lerp(segC('L4-L5'), 0.5).add(V(0, 0, 0.014)),
    L5: segC('L4-L5').lerp(segC('L5-S1'), 0.5).add(V(0, 0, 0.014)),
  };
  for (const k of ['L1', 'L2', 'L3', 'L4', 'L5']) {
    vNames[k] = nameTag();
    groups[k].add(vNames[k].object);
    vNames[k].set(vAt[k], k === 'L3' ? 'L3 vertebra' : k);
  }
  const nmDisc = nameTag(), nmPelvis = nameTag(), nmHip = nameTag(), nmHam = nameTag('#dc2626');
  groups.L5.add(nmDisc.object);
  groups.pelvis.add(nmPelvis.object);
  root.add(nmHip.object, nmHam.object);
  nmDisc.set(segC('L4-L5').add(V(0.014, 0, (segInfo['L4-L5'].anterior_z as number) * 0.9)), 'Intervertebral disc (L4–L5)');
  nmPelvis.set(V3(info.psis).add(V(0, 0.02, 0)), 'Pelvis (hip bone and sacrum)');
  nmHip.set(V3(info.femoral_heads[1]), 'Hip joint (the pelvis tilts about it)');
  const hamA = liveArrow('ham', '#dc2626', 0.06), tiltTag = tag('#0f766e'), noteTag = tag('#475569'), rotA = liveArrow('rot', '#ea580c', 0.025);
  root.add(hamA.object, tiltTag.object, noteTag.object, rotA.object);

  let values: PlayValues = { mode: 'rhythm', bend: 60, pattern: 'normal', side: 20, couple: 'opposite', ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function pose(pelvisDeg: number, lumbarFlex: number, side: number, rotPerSide: number) {
    const m: Record<string, THREE.Matrix4> = { pelvis: about(V(), pelvisAx, pelvisDeg * D2R) };
    let lower = m.pelvis;
    for (const s of SEGS) {
      const si = segInfo[s];
      const rc = V3(si.rotation_centre);
      const share = FLEX_SHARE[s];
      const local = about(rc, X, lumbarFlex * share * D2R).multiply(about(rc, Zs, (side / 5) * D2R)).multiply(about(rc, V3(si.normal).normalize(), (rotPerSide * side / 5) * D2R));
      m[UPPER[s]] = lower.clone().multiply(local);
      lower = m[UPPER[s]];
    }
    for (const k of Object.keys(groups)) {
      groups[k].matrix.copy(m[k]);
      groups[k].matrixWorldNeedsUpdate = true;
    }
    const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const sf of soft) {
      const si = segInfo[sf.seg];
      const c = V3(si.centre), nrm = V3(si.normal).normalize();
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
    // disc heights: front, back, right and left edges, between the two vertebrae
    const heights: Record<Seg, Record<string, number>> = {} as never;
    for (const s of SEGS) {
      const si = segInfo[s];
      const c = V3(si.centre), nrm = V3(si.normal).normalize();
      const h = si.height_mm / 1000;
      const half = (si.anterior_z - si.posterior_z) / 2 - 0.003;
      const ml = m[LOWER[s]], mu = m[UPPER[s]];
      const at = (d: THREE.Vector3) => c.clone().add(d).add(nrm.clone().multiplyScalar(h / 2)).applyMatrix4(mu).distanceTo(c.clone().add(d).add(nrm.clone().multiplyScalar(-h / 2)).applyMatrix4(ml));
      heights[s] = { front: at(V(0, 0, half)) - h, back: at(V(0, 0, -half)) - h, right: at(V(-0.018, 0, 0)) - h, left: at(V(0.018, 0, 0)) - h };
    }
    const tilt = (() => {
      const A = asis.clone().applyMatrix4(m.pelvis), Pp = psis.clone().applyMatrix4(m.pelvis);
      return Math.atan2(Pp.y - A.y, A.z - Pp.z) / D2R; // positive: ASIS lower than PSIS (anterior tilt)
    })();
    return { m, heights, tilt };
  }

  function update() {
    const mode = String(values.mode || 'rhythm');
    const hidden = values.hideAnswer === true;
    const r: Readout[] = [];
    const mm = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 1000).toFixed(1)}`;
    hamA.set(V(), V(), '', false);
    rotA.set(V(), V(), '', false);
    nmHam.set(V(-0.09, -0.12, -0.05), 'Hamstrings (back of the thigh, from the ischial tuberosity)', mode === 'rhythm');
    if (mode === 'rhythm') {
      const pattern = String(values.pattern || 'normal');
      const T = anim !== undefined ? anim * 110 : Number(values.bend ?? 60); // trunk flexion wanted
      // lumbar flexion leads early; the pelvis takes over (teaching values after Esola et al. 1996)
      let L: number;
      if (pattern === 'hamstrings') L = Math.min(60, T * 0.7);
      else if (pattern === 'stiff') L = Math.min(15, T * 0.3);
      else L = Math.min(50, T < 40 ? 0.62 * T : 24.8 + 0.4 * (T - 40));
      const Pv = Math.min(pattern === 'hamstrings' ? 30 : pattern === 'stiff' ? 85 : 70, T - L);
      const reached = L + Pv;
      const { tilt, heights } = pose(Pv, L, 0, 0);
      tiltTag.set(asis.clone().applyMatrix4(about(V(), pelvisAx, Pv * D2R)), `Pelvis tilted forwards ${Math.round(Pv)}° at the hips`, !hidden);
      if (pattern === 'hamstrings') hamA.set(V(-0.09, -0.05, -0.05), V(0, -1, 0), 'Tight hamstrings hold the pelvis back', !hidden);
      r.push({ label: 'Forward bending reached', value: `${Math.round(reached)}°${reached < T - 1 ? ` (aimed for ${Math.round(T)}°)` : ''}`, tone: reached < T - 1 ? 'warn' : undefined });
      r.push({ label: 'Lumbar flexion (L1 to S1)', value: `${Math.round(L)}°` });
      r.push({ label: 'Pelvis turning at the hips', value: `${Math.round(Pv)}°` });
      if (Pv > 1) r.push({ label: 'Lumbar : pelvic', value: `${(L / Pv).toFixed(1)} : 1` });
      r.push({ label: 'Pelvic tilt (ASIS below PSIS, measured)', value: `${tilt.toFixed(0)}°` });
      r.push({ label: 'L4-L5 disc front / back', value: `${mm(heights['L4-L5'].front)} / ${mm(heights['L4-L5'].back)} mm` });
      r.push({ label: 'Pattern', value: pattern === 'normal' ? 'Normal: the lumbar spine leads early, the pelvis contributes more later' : pattern === 'hamstrings' ? 'Tight hamstrings: the pelvis turns little, so the lumbar spine bends more' : 'Stiff lumbar spine: the hips do most of the bending' });
      r.push({ label: 'Coming back up', value: 'Usually the reverse: the pelvis and hips extend first, the lumbar spine last' });
    } else {
      const couple = String(values.couple || 'opposite');
      const s = anim !== undefined ? (anim * 2 - 1) * 25 : Number(values.side ?? 20); // + to the right
      const k = couple === 'same' ? 0.5 : couple === 'opposite' ? -0.5 : 0;
      const { heights, m } = pose(0, 0, s, k);
      const rotDeg = k * s;
      const l3 = V3(segInfo['L2-L3'].centre).applyMatrix4(m.L3).add(V(0, 0, 0.05));
      rotA.set(l3, V(rotDeg >= 0 ? -1 : 1, 0, 0), `Vertebral bodies turn to the ${rotDeg >= 0 ? 'right' : 'left'}`, !hidden && Math.abs(rotDeg) > 1);
      r.push({ label: 'Side bending (L1 to S1)', value: s >= 0 ? `${Math.round(s)}° to the right` : `${Math.round(-s)}° to the left` });
      r.push({ label: 'Coupled axial rotation', value: couple === 'none' ? 'None' : `${Math.abs(rotDeg).toFixed(0)}° to the ${rotDeg * s >= 0 ? 'same' : 'opposite'} side` });
      r.push({ label: 'L4-L5 disc right / left side', value: `${mm(heights['L4-L5'].right)} / ${mm(heights['L4-L5'].left)} mm` });
      r.push({ label: 'Lumbar spine (evidence)', value: 'Studies disagree: the direction of coupling varies with level, posture and person' });
      r.push({ label: 'Cervical spine (C2 to C7)', value: 'Side bending and rotation couple to the same side consistently' });
      r.push({ label: 'Clinical note', value: 'Do not base lumbar treatment on a fixed coupling rule' });
    }
    noteTag.set(V(), '', false);
    out = r;
  }

  return {
    object: root,
    labels: [hamA.object, tiltTag.object, noteTag.object, rotA.object, ...Object.values(vNames).map((t) => t.object), nmDisc.object, nmPelvis.object, nmHip.object, nmHam.object],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t <= 0 ? undefined : sm(0, 2.5, t % 6) * (1 - sm(3.2, 6, t % 6));
      update();
    },
    readouts: () => out,
  };
}
