// The lower lumbar spine on real bones: Z-Anatomy L3, L4, L5, the upper sacrum, the L3-L4, L4-L5 and L5-S1 discs and
// their nuclei (tools/medvr/za_stage54.py). Each vertebra turns on the one below about a centre of rotation in the
// back third of the disc, at the lower vertebra's upper endplate. The discs change shape between the two vertebrae
// (each point follows the lower vertebra at the bottom and the upper at the top), so their front and back heights are
// measured as the spine moves. The nucleus shift (forwards in extension, backwards in flexion) is a teaching value
// after imaging studies. The spine is shown upright; in the press-up the person lies face down.
//   mode 'mckenzie': positions from sitting slumped to the press-up (extension in lying)
//   mode 'load':     intradiscal pressure at L4-L5 in daily positions, measured in vivo by Wilke et al. (1999); the
//                    lumbar angle for each position is a teaching value
//   mode 'snag':     a Mulligan sustained natural apophyseal glide: the upper vertebra of a level is glided
//                    upwards along the facet planes while the person bends; the glide is held throughout

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, LOST, V, V3, liveArrow, loadJoint, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

type Seg = 'L3-L4' | 'L4-L5' | 'L5-S1';
const SEGS: Seg[] = ['L5-S1', 'L4-L5', 'L3-L4']; // from the bottom up
const UPPER: Record<Seg, string> = { 'L5-S1': 'L5', 'L4-L5': 'L4', 'L3-L4': 'L3' };
const SHARE: Record<Seg, number> = { 'L5-S1': 0.35, 'L4-L5': 0.35, 'L3-L4': 0.3 };
/** Lumbar extension (+) or flexion (-) across L3 to S1, degrees, for each McKenzie position (teaching values). */
export const POSITIONS: Record<string, { label: string; ext: number }> = {
  slumped: { label: 'Sitting slumped', ext: -25 },
  standing: { label: 'Standing', ext: 0 },
  prone: { label: 'Lying face down', ext: 4 },
  elbows: { label: 'Lying on the elbows', ext: 10 },
  pressup: { label: 'Press-up (extension in lying)', ext: 18 },
};
/** Intradiscal pressure at L4-L5 (MPa), Wilke et al. (1999), with a lumbar angle for each (teaching values). */
export const DISC_LOAD: Record<string, { label: string; mpa: number; ext: number }> = {
  supine: { label: 'Lying on the back', mpa: 0.1, ext: 2 },
  side: { label: 'Lying on the side', mpa: 0.12, ext: 0 },
  prone: { label: 'Lying face down', mpa: 0.1, ext: 4 },
  standing: { label: 'Standing relaxed', mpa: 0.5, ext: 0 },
  'stand-ext': { label: 'Standing, bent backwards', mpa: 0.6, ext: 12 },
  'stand-flex': { label: 'Standing, bent forwards', mpa: 1.1, ext: -35 },
  sit: { label: 'Sitting relaxed, no back rest', mpa: 0.46, ext: -12 },
  'sit-straight': { label: 'Sitting, back actively straightened', mpa: 0.55, ext: -2 },
  'sit-flex': { label: 'Sitting, bent fully forwards', mpa: 0.83, ext: -32 },
  slouch: { label: 'Sitting slouched in an armchair', mpa: 0.3, ext: -20 },
  'lift-round': { label: 'Lifting 20 kg, back rounded', mpa: 2.3, ext: -35 },
  'lift-knees': { label: 'Lifting 20 kg, knees bent', mpa: 1.7, ext: -15 },
  'hold-close': { label: 'Holding 20 kg close to the body', mpa: 1.1, ext: 0 },
};
const DISC_AREA_MM2 = 1800; // L4-L5 cross-section of Wilke's volunteer
const NUCLEUS_MM_PER_DEG = 0.12; // forwards per degree of segment extension (teaching value)

const rot = (axis: THREE.Vector3, a: number) => new THREE.Matrix4().makeRotationAxis(axis, a);
const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(rot(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

export async function buildLumbar(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const { parts, info } = await loadJoint(base, 'lumbar');
  const root = new THREE.Group();
  const groups: Record<string, THREE.Group> = {};
  for (const k of ['sacrum', 'L5', 'L4', 'L3']) {
    groups[k] = new THREE.Group();
    groups[k].matrixAutoUpdate = false;
    root.add(groups[k]);
  }
  // discs and nuclei: baked into the spine's frame (full-precision positions) so they can change shape
  interface Soft { mesh: THREE.Mesh; base: Float32Array; seg: Seg; nucleus: boolean; hmin: number; hmax: number }
  const soft: Soft[] = [];
  const segInfo = info.segments as Record<Seg, any>;
  for (const [name, m] of parts) {
    const vb = /^(L3|L4|L5|sacrum)$/.exec(name);
    if (vb) {
      groups[name].add(m);
      continue;
    }
    const seg = name.replace(/^(disc|nucleus)-/, '') as Seg;
    const g = m.geometry;
    const pos = g.getAttribute('position');
    m.updateMatrix();
    const arr = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    const s = segInfo[seg];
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
    if (g.index) ng.setIndex(g.index.clone());
    ng.computeVertexNormals();
    m.geometry = ng;
    m.position.set(0, 0, 0);
    m.quaternion.identity();
    m.scale.set(1, 1, 1);
    const mat = m.material as THREE.MeshStandardMaterial;
    if (name.startsWith('disc')) {
      mat.transparent = true;
      mat.opacity = 0.55;
      mat.userData.baseOpacity = 0.55;
      mat.depthWrite = false;
    }
    root.add(m);
    soft.push({ mesh: m, base: arr, seg, nucleus: name.startsWith('nucleus'), hmin, hmax });
  }

  // extension turns each upper vertebra so that its front rises: sign the mediolateral axis by that
  const X = (() => {
    const s = segInfo['L4-L5'];
    const front = V3(s.centre).add(V(0, 0.01, 0.02));
    const moved = front.clone().applyMatrix4(about(V3(s.rotation_centre), V(1, 0, 0), 0.05)).sub(front);
    return moved.y >= 0 ? V(1, 0, 0) : V(-1, 0, 0);
  })();

  const handA = liveArrow('hand', '#ea580c', 0.03);
  const nucA = liveArrow('nucleus', '#db2777', 0.016);
  const levelTag = tag('#0f766e'), painTag = tag(LOST), noteTag = tag('#475569');
  root.add(handA.object, nucA.object, levelTag.object, painTag.object, noteTag.object);
  // stage 58d: the vertebrae, the discs, the nucleus and the facet joints named on the model (they move with the bones)
  const segC = (k: Seg) => V3(segInfo[k].centre);
  const nmV = { L3: nameTag(), L4: nameTag(), L5: nameTag(), sacrum: nameTag() };
  nmV.L3.set(segC('L3-L4').add(V(0, 0.022, 0.012)), 'L3 vertebra');
  nmV.L4.set(segC('L3-L4').lerp(segC('L4-L5'), 0.5).add(V(0, 0, 0.014)), 'L4 vertebra (body)');
  nmV.L5.set(segC('L4-L5').lerp(segC('L5-S1'), 0.5).add(V(0, 0, 0.014)), 'L5 vertebra');
  nmV.sacrum.set(segC('L5-S1').add(V(0, -0.03, 0)), 'Sacrum');
  for (const k of ['L3', 'L4', 'L5', 'sacrum'] as const) groups[k].add(nmV[k].object);
  const nmDisc = nameTag('#64748b'), nmNuc = nameTag('#db2777'), nmFacet = nameTag(), nmSp = nameTag();
  groups.L5.add(nmDisc.object, nmNuc.object);
  groups.L4.add(nmFacet.object, nmSp.object);
  nmDisc.set(segC('L4-L5').add(V(0.012, 0, (segInfo['L4-L5'].anterior_z as number) * 0.9)), 'Intervertebral disc L4–L5 (annulus)');
  nmNuc.set(V3(segInfo['L4-L5'].nucleus_centre).add(V(0, 0.004, 0)), 'Nucleus pulposus (inside the disc)');
  nmFacet.set(V3((info.spinous_tips as Record<string, number[]>).L4).lerp(segC('L4-L5'), 0.55).add(V(0.018, 0, 0)), 'Facet joint L4–L5 (the glide runs along it)');
  nmSp.set(V3((info.spinous_tips as Record<string, number[]>).L4), 'Spinous process of L4');

  let values: PlayValues = { mode: 'mckenzie', pos: 'pressup', blend: 100, move: 0, level: 'L4-L5', glide: true, discs: true, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;

  function pose(totalExt: number, glideOn: boolean, glideLevel: Seg) {
    const m: Record<string, THREE.Matrix4> = { sacrum: new THREE.Matrix4() };
    const segAngle: Record<Seg, number> = { 'L5-S1': 0, 'L4-L5': 0, 'L3-L4': 0 };
    let lower = m.sacrum;
    const GLIDE = 0.0015; // metres along the facet planes (teaching value)
    for (const s of SEGS) {
      const a = totalExt * SHARE[s];
      segAngle[s] = a;
      const si = segInfo[s];
      let local = about(V3(si.rotation_centre), X, a * D2R);
      if (glideOn && s === glideLevel) {
        const t = V3(si.normal).normalize().multiplyScalar(GLIDE);
        local = new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(local);
      }
      const up = lower.clone().multiply(local);
      m[UPPER[s]] = up;
      lower = up;
    }
    for (const k of Object.keys(groups)) {
      groups[k].matrix.copy(m[k]);
      groups[k].matrixWorldNeedsUpdate = true;
    }
    const lowerOf: Record<Seg, string> = { 'L5-S1': 'sacrum', 'L4-L5': 'L5', 'L3-L4': 'L4' };
    const showDiscs = values.discs !== false;
    // discs and nuclei follow the two vertebrae; the nucleus also shifts forwards in extension
    const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const sf of soft) {
      const si = segInfo[sf.seg];
      const c = V3(si.centre), nrm = V3(si.normal).normalize();
      const ml = m[lowerOf[sf.seg]], mu = m[UPPER[sf.seg]];
      const attr = sf.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const shift = sf.nucleus ? V(0, 0, segAngle[sf.seg] * NUCLEUS_MM_PER_DEG / 1000) : V();
      for (let i = 0; i < attr.count; i++) {
        p.set(sf.base[i * 3], sf.base[i * 3 + 1], sf.base[i * 3 + 2]);
        const w = sf.nucleus ? 0.5 : Math.min(1, Math.max(0, (p.clone().sub(c).dot(nrm) - sf.hmin) / (sf.hmax - sf.hmin)));
        a.copy(p).add(shift).applyMatrix4(ml);
        b.copy(p).add(shift).applyMatrix4(mu);
        a.lerp(b, w);
        attr.setXYZ(i, a.x, a.y, a.z);
      }
      attr.needsUpdate = true;
      sf.mesh.geometry.computeVertexNormals();
      sf.mesh.geometry.computeBoundingSphere();
      sf.mesh.visible = showDiscs;
    }
    // disc heights at the front and the back, measured between the two vertebrae
    const heights: Record<Seg, { front: number; back: number; rest: number }> = {} as never;
    for (const s of SEGS) {
      const si = segInfo[s];
      const c = V3(si.centre), nrm = V3(si.normal).normalize();
      const h = si.height_mm / 1000;
      const fz = V(0, 0, si.anterior_z - si.centre[2] - 0.003), bz = V(0, 0, si.posterior_z - si.centre[2] + 0.003);
      const ml = m[lowerOf[s]], mu = m[UPPER[s]];
      const hAt = (dz: THREE.Vector3) => c.clone().add(dz).add(nrm.clone().multiplyScalar(h / 2)).applyMatrix4(mu).distanceTo(c.clone().add(dz).add(nrm.clone().multiplyScalar(-h / 2)).applyMatrix4(ml));
      heights[s] = { front: hAt(fz), back: hAt(bz), rest: h };
    }
    return { m, segAngle, heights };
  }

  const TOUR = ['supine', 'standing', 'stand-flex', 'sit', 'sit-flex', 'lift-round', 'lift-knees', 'hold-close'];
  let tourPos: string | undefined;
  function update() {
    const mode = String(values.mode || 'mckenzie');
    const hidden = values.hideAnswer === true;
    const r: Readout[] = [];
    let total: number;
    const level = (['L3-L4', 'L4-L5', 'L5-S1'].includes(String(values.level)) ? values.level : 'L4-L5') as Seg;
    if (mode === 'snag') {
      total = anim !== undefined ? -30 * anim : Number(values.move ?? 0);
    } else if (mode === 'load') {
      const dl = DISC_LOAD[tourPos ?? String(values.pos)] ?? DISC_LOAD.standing;
      total = dl.ext * (anim ?? 1);
    } else {
      const ps = POSITIONS[String(values.pos)] ?? POSITIONS.pressup;
      const k = anim ?? Math.min(1, Math.max(0, Number(values.blend ?? 100) / 100));
      total = ps.ext * k;
    }
    const glideOn = mode === 'snag' && values.glide !== false;
    const { m, segAngle, heights } = pose(total, glideOn, level);

    // overlays
    const upper = UPPER[level];
    const tip = V3((info.spinous_tips as Record<string, number[]>)[upper]).applyMatrix4(m[upper]);
    const along = V3(segInfo[level].normal).normalize().transformDirection(m[upper]);
    handA.set(tip.clone().add(along.clone().multiplyScalar(-0.03)).add(V(0, 0, -0.004)), along, `Therapist glides ${upper} upwards along the facet planes`, mode === 'snag' && glideOn && !hidden);
    levelTag.set(V3(segInfo[level].centre).applyMatrix4(m[upper]), `${level}${mode === 'snag' ? ': treated level' : ''}`, !hidden && mode === 'snag');
    const nucW = V3(segInfo['L4-L5'].nucleus_centre).applyMatrix4(m.L5);
    const nShift = segAngle['L4-L5'] * NUCLEUS_MM_PER_DEG;
    nucA.set(nucW, V(0, 0, nShift >= 0 ? 1 : -1), `Nucleus (L4-L5) ${nShift >= 0 ? 'forwards' : 'backwards'} ${Math.abs(nShift).toFixed(1)} mm`, (mode === 'mckenzie' || mode === 'load') && Math.abs(nShift) > 0.3 && !hidden);
    // a teaching scenario for the SNAG: flexion is painful at the treated level beyond 15 degrees without the glide
    const flex = Math.max(0, -total);
    const painful = mode === 'snag' && !glideOn && flex > 15;
    painTag.set(tip.clone().add(V(0, 0.02, -0.02)), 'Pain on bending', painful && !hidden);
    noteTag.set(V(0, -0.07, 0.04), '', false);

    if (mode === 'snag') {
      r.push({ label: 'Movement', value: total < 0 ? `Flexion ${Math.round(-total)}° (L3 to S1)` : `Extension ${Math.round(total)}° (L3 to S1)` });
      r.push({ label: 'Treated level', value: level });
      r.push({ label: 'Glide', value: glideOn ? `${upper} held glided upwards along the facet planes (about 1.5 mm) through the whole movement` : 'None', tone: glideOn ? 'ok' : undefined });
      r.push({ label: 'Pain (teaching example)', value: painful ? 'Yes, beyond about 15° of bending' : glideOn ? 'None: the movement is pain-free with the glide' : 'None yet', tone: painful ? 'bad' : 'ok' });
      r.push({ label: 'Rule', value: 'The glide must make the movement pain-free; if it does not, change the level, direction or force, or stop' });
      r.push({ label: 'Then', value: 'Repeat the movement with the glide (often 6 to 10 times), then recheck without it' });
    } else if (mode === 'load') {
      const dl = DISC_LOAD[tourPos ?? String(values.pos)] ?? DISC_LOAD.standing;
      if (tourPos) r.push({ label: 'Playing', value: 'A tour of the positions in turn (lying, standing, bending, sitting, lifting); pause to stay on one' });
      const pct = (dl.mpa / 0.5) * 100;
      r.push({ label: 'Position or task', value: dl.label });
      r.push({ label: 'Pressure in the L4-L5 nucleus (measured in a living person, Wilke et al. 1999)', value: `${dl.mpa.toFixed(2)} MPa`, tone: dl.mpa >= 1.5 ? 'bad' : dl.mpa > 0.6 ? 'warn' : 'ok', bar: { share: dl.mpa / 2.3, color: dl.mpa >= 1.5 ? '#b91c1c' : dl.mpa > 0.6 ? '#b45309' : '#15803d' } });
      r.push({ label: 'Compared with standing relaxed (0.5 MPa)', value: `${Math.round(pct)}%` });
      r.push({ label: 'Approximate force on the disc = pressure × disc area (1800 mm²)', value: `${Math.round(dl.mpa * DISC_AREA_MM2)} N` });
      r.push({ label: 'Lumbar angle shown (teaching value)', value: total >= 0 ? `${total.toFixed(0)}° extension` : `${(-total).toFixed(0)}° flexion` });
      r.push({ label: 'Nachemson (1960s) and Wilke', value: 'Both: lowest lying down, higher bending forwards, highest lifting with a rounded back. Nachemson found sitting about 40% above standing; Wilke found relaxed sitting slightly below it' });
    } else {
      const ps = POSITIONS[String(values.pos)] ?? POSITIONS.pressup;
      r.push({ label: 'Position', value: ps.label });
      r.push({ label: 'Lumbar extension, L3 to S1', value: total >= 0 ? `${total.toFixed(0)}°` : `${(-total).toFixed(0)}° of flexion` });
      r.push({ label: 'Nucleus at L4-L5 (teaching value)', value: `${Math.abs(nShift).toFixed(1)} mm ${nShift >= 0 ? 'forwards' : 'backwards'}`, tone: nShift < -0.5 ? 'warn' : undefined });
      r.push({ label: 'McKenzie aim', value: 'Repeated extension that moves pain from the leg or buttock towards the centre of the back (centralisation)' });
    }
    for (const s of ['L3-L4', 'L4-L5', 'L5-S1'] as Seg[]) {
      const h = heights[s];
      const df = (h.front - h.rest) * 1000, db = (h.back - h.rest) * 1000;
      const sign = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
      r.push({ label: `${s}: ${segAngle[s] >= 0 ? 'extension' : 'flexion'} ${Math.abs(segAngle[s]).toFixed(0)}°; disc front / back`, value: `${sign(df)} / ${sign(db)} mm`, tone: db < -1.5 ? 'warn' : undefined });
    }
    r.push({ label: 'Disc height change', value: 'Measured between the vertebrae on these bones; the back of the disc closes in extension and opens in flexion' });
    out = r;
  }

  return {
    object: root,
    labels: [handA.object, nucA.object, levelTag.object, painTag.object, noteTag.object, ...Object.values(nmV).map((t) => t.object), nmDisc.object, nmNuc.object, nmFacet.object, nmSp.object],
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      tourPos = undefined;
      update();
    },
    animate(t) {
      if (t <= 0) {
        anim = undefined;
        tourPos = undefined;
        return update();
      }
      if (String(values.mode) === 'load') {
        // disc pressure: playing tours the positions, 2.5 s each, each one easing in from upright
        const i = Math.floor(t / 2.5) % TOUR.length;
        tourPos = TOUR[i];
        anim = sm(0, 1.2, t % 2.5);
        return update();
      }
      anim = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      update();
    },
    readouts: () => out,
  };
}
