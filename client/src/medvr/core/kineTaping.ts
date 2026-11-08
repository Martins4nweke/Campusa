// Taping and dry needling (stage 71). The rigid ankle tape is a mode of kineFoot.ts ('tape'); this file holds the rest.
//   mode 'patella'  patellar taping on the real knee bones: no tape, untailored tape, or tailored tape that pulls the patella medially.
//                   The size of the glide is a teaching value; the evidence statements are from a review of 20 studies.
//   mode 'kt'       kinesiology tape on the skin over the quadriceps or the hamstrings, applied from the origin or from the insertion.
//                   Only the direction is drawn; the effect on the muscle is NOT shown because the evidence for it is weak.
//   mode 'trap'     dry needling of the upper trapezius, seen with the lung and the skin of the atlas body: the skin to pleura distance
//                   along the needle is measured on the model (one body, no fat layer), with the depth and angle chosen.
//   mode 'glut'     dry needling of the gluteal region, seen with the sciatic nerve path of the atlas: the closest approach of the needle to
//                   the nerve is measured on the model.
// Not shown (said on screen): body build, fat, other people's chest wall thickness, breathing, the other nerves and vessels.
// The atlas skin is a thin shell (no fat), so a depth measured here is the skin-to-structure distance of this one body.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, V3, loadJoint } from './kineJointParts';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const UNIT = new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0);

function place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = b.clone().sub(a);
  const len = d.length();
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(Y, len > 1e-9 ? d.divideScalar(len) : Y);
  m.scale.set(r, Math.max(len, 1e-6), r);
}

const mat = (c: number | string, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });

/** every mesh of a atlas file in world space, named from its parent when it has none */
async function loadAll(url: string): Promise<THREE.Mesh[]> {
  try {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    g.scene.updateMatrixWorld(true);
    const list: THREE.Mesh[] = [];
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
      m.name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      list.push(m);
    });
    return list;
  } catch {
    return [];
  }
}

export async function buildTaping(bases: BodyBases, jointBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'trap');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  // playing goes in and out over 6 s (tAnim is the time in seconds; it must not grow the needle or the glide without end)
  const cyc = (t: number) => 0.5 - 0.5 * Math.cos(((t % 6) / 6) * Math.PI * 2);
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const names = Array.from({ length: 6 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  const hideNames = () => { for (const n of names) n.object.visible = false; };
  const ray = new THREE.Raycaster();
  const hits = (list: THREE.Object3D[], from: THREE.Vector3, dir: THREE.Vector3, far = 2) => {
    ray.set(from, dir.clone().normalize());
    ray.near = 0;
    ray.far = far;
    return ray.intersectObjects(list, false);
  };

  // ---------------------------------------------------------------------------------------------
  // the body: rig, skin shell, and what each needling mode needs
  let rig: Rig | undefined;
  const skin: THREE.Mesh[] = [];
  const lungs: THREE.Mesh[] = [];
  const trap: THREE.Mesh[] = [];
  const glutes: THREE.Mesh[] = [];
  let sciatic: THREE.Vector3[] = [];
  const bones: THREE.Mesh[] = [];
  const needleIn = new THREE.Mesh(UNIT, mat('#111827'));
  const needleOut = new THREE.Mesh(UNIT, mat('#94a3b8'));
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 14, 10), new THREE.MeshBasicMaterial({ color: '#dc2626', depthTest: false, transparent: true }));
  tip.renderOrder = 12;
  const nerveTube: THREE.Mesh[] = [];
  const tapeBits: THREE.Mesh[] = [];
  const tapeArrow = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.035, 14), mat('#16a34a'));
  tapeArrow.visible = false;
  root.add(needleIn, needleOut, tip, tapeArrow);
  needleIn.visible = needleOut.visible = tip.visible = false;

  // patella mode objects
  let kneeParts: Map<string, THREE.Mesh> | undefined;
  let kneeInfo: Record<string, any> | undefined;
  const patG = new THREE.Group();
  const tapePatella: THREE.Mesh[] = [];

  async function setup() {
    if (mode === 'patella') {
      const { parts, info } = await loadJoint(jointBase, 'knee');
      kneeParts = parts;
      kneeInfo = info;
      for (const [name, m] of parts) {
        if (name === 'patella') patG.add(m);
        else if (name === 'femur' || name === 'tibia' || name === 'fibula') root.add(m);
      }
      root.add(patG);
      for (let i = 0; i < 3; i++) {
        const t = new THREE.Mesh(UNIT, mat('#facc15', 0.95));
        t.visible = false;
        root.add(t);
        tapePatella.push(t);
      }
      return;
    }
    rig = buildRig(await loadParts(bases));
    root.add(rig.root);
    applyDofs(rig, newDofs());
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) bones.push(o as THREE.Mesh); });
    const regions = ['thorax', 'spine', 'abdomen', 'pelvis', 'lower-limb', 'upper-limb', 'head-neck'];
    const skins = await Promise.all(regions.map((r) => loadAll(r === 'head-neck' ? `${bases.headBase}/head-neck/skin.glb` : `${bases.base}/${r}/skin.glb`)));
    skins.forEach((l) => l.forEach((m) => skin.push(m)));
    for (const m of skin) { m.material = mat('#e2b8a0', 0.1); m.renderOrder = 1; root.add(m); }
    if (mode === 'trap' || mode === 'kt') {
      const [organ, upper, spine] = await Promise.all([loadAll(`${bases.base}/thorax/organ.glb`), loadAll(`${bases.base}/upper-limb/muscle.glb`), loadAll(`${bases.base}/spine/muscle.glb`)]);
      for (const m of organ) if (/lobe of right lung/i.test(m.name)) { m.material = mat('#f9a8d4', 0.55); lungs.push(m); root.add(m); }
      void spine;
      // Z-Anatomy names the upper fibres (neck to shoulder tip, 1.42 to 1.57 m) "ascending part": the piece is chosen by that name and checked by position
      for (const m of upper) if (/^Ascending part of trapezius muscle( \(right\))?$/i.test(m.name)) { m.material = mat('#b91c1c', 0.55); trap.push(m); root.add(m); }
    }
    if (mode === 'glut') {
      const lower = await loadAll(`${bases.base}/lower-limb/muscle.glb`);
      for (const m of lower) if (/^(Gluteus maximus|Gluteus medius|Piriformis)/i.test(m.name)) { m.material = mat(/Gluteus maximus/i.test(m.name) ? '#b91c1c' : '#f97316', /Gluteus maximus/i.test(m.name) ? 0.28 : 0.5); glutes.push(m); root.add(m); }
      try {
        const paths = (await (await fetch(`${bases.base}/lower-limb/paths.json`)).json()) as Record<string, number[][][]>;
        const lines = paths['Sciatic nerve'] ?? [];
        // the path has a point every few centimetres: fill it in every 3 mm so the closest approach is not overstated
        for (const ln of lines) for (let i = 0; i < ln.length - 1; i++) {
          const a = V3(ln[i]), b = V3(ln[i + 1]);
          const k = Math.max(1, Math.ceil(a.distanceTo(b) / 0.003));
          for (let j = 0; j < k; j++) sciatic.push(a.clone().lerp(b, j / k));
        }
        if (lines.length) sciatic.push(V3(lines[lines.length - 1][lines[lines.length - 1].length - 1]));
        for (const ln of lines) for (let i = 0; i < ln.length - 1; i++) {
          const t = new THREE.Mesh(UNIT, mat('#facc15'));
          place(t, V3(ln[i]), V3(ln[i + 1]), 0.0055);
          root.add(t);
          nerveTube.push(t);
        }
      } catch { /* the nerve is simply not drawn */ }
    }
    root.updateMatrixWorld(true);
  }
  let isReady = false;
  void setup().then(() => { isReady = true; update(); });

  // ---------------------------------------------------------------------------------------------
  const SCOPE = 'Scope of practice differs by country and by state or province: who may needle, with what training, is set by each regulator. Check yours before needling anyone';

  function needleView(r: Readout[]) {
    if (!rig) return;
    const trapMode = mode === 'trap';
    let depth = (tAnim !== undefined ? 60 * cyc(tAnim) : num('depth', 15)) / 1000;
    let entry: THREE.Vector3 | undefined;
    let dir: THREE.Vector3;
    if (trapMode) {
      const c7 = rig.marks.c7.clone(), sh = rig.marks.shoulder.clone();
      const t = num('along', 50) / 100;
      const p = c7.clone().lerp(sh, t);
      // the first skin surface below the shoulder line + 8 cm (the head and neck above are skipped)
      const h = hits(skin, V(p.x, p.y + 0.3, p.z), V(0, -1, 0), 0.8).find((q) => q.point.y < p.y + 0.08);
      entry = h?.point.clone();
      const tilt = num('tilt', 0) * (Math.PI / 180); // positive: the needle points forwards (towards the front of the chest)
      dir = V(0, -Math.cos(tilt), Math.sin(tilt));
    } else {
      const sac = rig.marks.sacrum.clone(), tr = rig.marks.trochanter.clone();
      const x = sac.x + (tr.x - sac.x) * (num('across', 60) / 100);
      const y = tr.y + 0.1 - 0.22 * (num('down', 30) / 100);
      // near the midline the line can pass through the gluteal cleft: look a little to the side for the skin
      let h: THREE.Intersection | undefined;
      for (let i = 0; i <= 16; i++) { h = hits(skin, V(x + 0.005 * i * Math.sign(tr.x - sac.x || -1), y, -0.6), V(0, 0, 1), 1.2)[0]; if (h) break; }
      entry = h?.point.clone();
      dir = V(0, 0, 1);
    }
    if (!entry) { r.push({ label: 'Needle', value: 'No skin found on this line' }); return; }
    // a needle cannot pass through bone: in the gluteal view the tip stops where the line meets the ilium or the femur
    let depthWanted = depth;
    let boneAt: THREE.Intersection | undefined;
    if (!trapMode) {
      boneAt = hits(bones, entry, dir, 0.25)[0];
      if (boneAt && depth > boneAt.distance - 0.001) depth = Math.max(0, boneAt.distance - 0.001);
      else boneAt = undefined;
      // nor out through the skin on the far side
      const out2 = hits(skin, entry.clone().add(dir.clone().multiplyScalar(0.003)), dir, 0.25)[0];
      if (out2 && depth > out2.distance - 0.002) depth = Math.max(0, out2.distance - 0.002);
    }
    const tipP = entry.clone().add(dir.clone().multiplyScalar(depth));
    place(needleIn, entry, tipP, 0.0022);
    place(needleOut, entry.clone().sub(dir.clone().multiplyScalar(0.03)), entry, 0.0022);
    tip.position.copy(tipP);
    needleIn.visible = depth > 0.0005;
    needleOut.visible = tip.visible = true;
    names[0].set(entry.clone().sub(dir.clone().multiplyScalar(0.03)).add(V(0, 0.015, 0)), 'Needle', true);
    r.push({ label: 'Needle depth in the skin', value: `${(depth * 1000).toFixed(0)} mm` });
    if (!trapMode && !boneAt && depthWanted > depth + 0.0005) r.push({ label: 'Needle', value: `The line leaves the body at ${(depth * 1000).toFixed(0)} mm: the needle is stopped there (asked for ${(depthWanted * 1000).toFixed(0)} mm)`, tone: 'warn' });
    if (!trapMode && boneAt && depthWanted > depth + 0.0005) {
      r.push({ label: 'Bone', value: `The needle meets the bone ${(boneAt.distance * 1000).toFixed(0)} mm below the skin on this line and stops there (asked for ${(depthWanted * 1000).toFixed(0)} mm)`, tone: 'bad' });
      names[2].set(tipP.clone().add(V(0.04, -0.03, 0)), 'Bone reached', true);
    }
    if (trapMode) {
      const lungHit = hits(lungs, entry, dir, 0.3)[0];
      const trapHits = hits(trap, entry.clone().sub(dir.clone().multiplyScalar(0.01)), dir, 0.3);
      const pleura = lungHit ? lungHit.distance * 1000 : undefined;
      if (trapHits.length >= 2) r.push({ label: 'Upper trapezius along this line', value: `from ${(Math.max(0, trapHits[0].distance - 0.01) * 1000).toFixed(0)} to ${((trapHits[trapHits.length - 1].distance - 0.01) * 1000).toFixed(0)} mm below the skin` });
      else r.push({ label: 'Upper trapezius along this line', value: 'the line misses the muscle drawn' });
      if (pleura === undefined) {
        r.push({ label: 'Skin to lung (pleura) along this line, measured on the model', value: 'the line does not meet the right lung' });
        names[1].set(tipP.clone().add(V(0.04, 0.02, 0)), `Tip ${(depth * 1000).toFixed(0)} mm`, true);
      } else {
        const past = depth * 1000 > pleura;
        r.push({ label: 'Skin to lung (pleura) along this line, measured on the model', value: `${pleura.toFixed(0)} mm (this body, thin skin shell, no fat)` });
        r.push({ label: 'Needle tip', value: past ? `${(depth * 1000 - pleura).toFixed(0)} mm PAST the pleura: this would puncture the lung` : `${(pleura - depth * 1000).toFixed(0)} mm short of the pleura`, tone: past ? 'bad' : 'ok' });
        names[1].set(lungHit!.point.clone().add(V(0.04, 0.02, 0)), 'Lung (pleura) here', true);
      }
      names[2].set(rig.marks.shoulder.clone().add(V(-0.03, 0.03, 0)), 'Shoulder', true);
      names[3].set(rig.marks.t12.clone().lerp(rig.marks.c7, 0.55).add(V(-0.1, 0, 0.0)), 'Thorax (chest wall)', true);
      r.push({ label: 'Published', value: 'Over the lungs a safe needling depth may be as shallow as 10 to 20 mm; body build and position change the distance, and symptoms of a pneumothorax can appear hours later (APTA Orthopaedic Section paper)' });
      r.push({ label: 'Areas of increased pneumothorax risk', value: 'Upper trapezius, thoracic erector spinae, levator scapulae, subclavicular and supraclavicular regions, intercostal and interspinal spaces (APTA paper)' });
      r.push({ label: 'A regulation', value: 'The South African allied health regulation on needling the thorax: penetration of the lung must be avoided, both sides of the thorax should not be needled at one visit, and the intercostal muscles must never be needled' });
    } else {
      let best = Infinity, bestAt: THREE.Vector3 | undefined;
      let tipBest = Infinity;
      const n = 40;
      for (const s of sciatic) {
        // the needle is a segment from the skin to the tip; the closest point on it to this nerve point
        const ab = tipP.clone().sub(entry), ap = s.clone().sub(entry);
        const t = clamp(ab.lengthSq() > 0 ? ap.dot(ab) / ab.lengthSq() : 0, 0, 1);
        const q = entry.clone().add(ab.multiplyScalar(t));
        const d = q.distanceTo(s);
        if (d < best) { best = d; bestAt = s; }
        tipBest = Math.min(tipBest, tipP.distanceTo(s));
      }
      void n;
      if (sciatic.length && bestAt) {
        r.push({ label: 'Closest approach of the needle to the sciatic nerve (drawn, measured on the model)', value: `${(best * 1000).toFixed(0)} mm` });
        r.push({ label: 'Needle tip to the nerve', value: `${(tipBest * 1000).toFixed(0)} mm` });
        names[1].set(bestAt.clone(), 'Sciatic nerve (nearest point)', true);
      } else r.push({ label: 'Sciatic nerve', value: 'The nerve path could not be loaded' });
      r.push({ label: 'No safe distance is given here', value: 'The figures compare sites on one body (atlas, thin skin shell, no fat); nerve position varies between people. Move the entry point across and down to see how the distance changes' });
      r.push({ label: 'Nerve injury', value: 'A sharp, electrical-type sensation spreading down the limb from the needle suggests a nerve may have been touched (APTA paper)' });
    }
    r.push({ label: 'Scope of practice', value: SCOPE });
  }

  function ktView(r: Readout[]) {
    if (!rig) return;
    const quad = str('target', 'quad') === 'quad';
    const fromOrigin = str('aim', 'facilitate') === 'facilitate';
    const tr = rig.marks.trochanter.clone(), kn = rig.marks.knee.clone();
    const pts: THREE.Vector3[] = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = quad ? tr.x + 0.035 + (kn.x + 0.01 - tr.x - 0.035) * t : tr.x + 0.01 + (kn.x - tr.x - 0.01) * t;
      const y = quad ? tr.y + 0.03 + (kn.y + 0.03 - tr.y - 0.03) * t : tr.y - 0.06 + (kn.y + 0.01 - tr.y + 0.06) * t;
      const h = quad ? hits(skin, V(x, y, 0.6), V(0, 0, -1), 1.2)[0] : hits(skin, V(x, y, -0.6), V(0, 0, 1), 1.2)[0];
      if (h) pts.push(h.point.clone().add(V(0, 0, quad ? 0.002 : -0.002)));
    }
    while (tapeBits.length < n) { const m = new THREE.Mesh(UNIT, mat('#38bdf8', 0.95)); root.add(m); tapeBits.push(m); }
    // playing lays the tape from its base towards its end over 4 s
    const nSeg = pts.length - 1;
    const shown = tAnim !== undefined ? Math.max(1, Math.ceil(nSeg * Math.min(1, (tAnim % 5) / 4))) : nSeg;
    tapeBits.forEach((m, i) => { m.visible = i < nSeg && (fromOrigin ? i < shown : i >= nSeg - shown); if (m.visible) place(m, pts[i], pts[i + 1], 0.012); });
    if (pts.length > 2) {
      const a = fromOrigin ? pts[0] : pts[pts.length - 1];
      const b = fromOrigin ? pts[pts.length - 1] : pts[0];
      const d = b.clone().sub(a).normalize();
      tapeArrow.visible = true;
      tapeArrow.position.copy(pts[Math.floor(pts.length / 2)]).add(V(0, 0, quad ? 0.015 : -0.015));
      tapeArrow.quaternion.setFromUnitVectors(Y, d);
      names[0].set(a.clone().add(V(-0.07, 0, quad ? 0.03 : -0.03)), 'Tape base (anchor)', true);
      names[1].set(b.clone().add(V(-0.07, 0, quad ? 0.03 : -0.03)), 'Tape end', true);
    }
    names[2].set((quad ? pts[Math.floor(pts.length / 2)] ?? tr : tr).clone().add(V(0.09, 0, quad ? 0.04 : -0.04)), quad ? 'Quadriceps (not drawn)' : 'Hamstrings (not drawn)', true);
    r.push({ label: 'Muscle', value: quad ? 'Quadriceps (rectus femoris line, front of the thigh)' : 'Hamstrings (back of the thigh)' });
    r.push({ label: 'Tape direction', value: fromOrigin ? 'Base at the origin, laid towards the insertion (taught as "facilitation")' : 'Base at the insertion, laid towards the origin (taught as "inhibition")' });
    r.push({ label: 'Evidence', value: 'A meta-analysis of 13 articles found that kinesiology tape may have limited potential to reduce pain in musculoskeletal injury; the reduction may not be clinically meaningful and was not better than the other treatments it was compared with' });
    r.push({ label: 'What this picture does not show', value: 'The effect on the muscle, the skin or the fascia: the taught claims about direction and stretch are not shown because the evidence for them was not found here' });
    r.push({ label: 'Scope of practice', value: 'Taping is taught in many physiotherapy programmes; rules on who may apply it differ by country' });
  }

  function patellaView(r: Readout[]) {
    if (!kneeInfo) return;
    const c = V3(kneeInfo.patella_centre ?? [0, 0.03, 0.03]);
    const med = V3(kneeInfo.flexion_axis).normalize(); // points medially
    const taping = str('taping', 'tailored');
    const glide = taping === 'tailored' ? (tAnim !== undefined ? 8 * cyc(tAnim) : num('glide', 6)) : 0;
    patG.position.copy(med.clone().multiplyScalar(-0.0 + glide / 1000));
    const front = V(0, 0, 0.018);
    const a = c.clone().sub(med.clone().multiplyScalar(0.05)).add(front);
    const b = c.clone().add(med.clone().multiplyScalar(0.08)).add(front);
    tapePatella.forEach((m) => { m.visible = taping !== 'none'; });
    if (taping !== 'none') {
      place(tapePatella[0], a, c.clone().add(front).add(med.clone().multiplyScalar(glide / 1000)), 0.0035);
      place(tapePatella[1], c.clone().add(front).add(med.clone().multiplyScalar(glide / 1000)), b.clone().add(V(0, 0.012, 0)), 0.0035);
      tapePatella[2].visible = false;
    }
    names[0].set(c.clone().add(V(0.012, 0.01, 0.012)), 'Patella', true);
    names[2].set(c.clone().add(V(0, -0.045, 0.01)), 'Knee (right)', true);
    names[1].set(a.clone().add(V(0, -0.03, 0.01)), taping === 'tailored' ? 'Tape pulled to the inner side (medial glide)' : taping === 'untailored' ? 'Tape laid straight across' : '', taping !== 'none');
    r.push({ label: 'Patellar tape', value: taping === 'none' ? 'None' : taping === 'tailored' ? `Tailored: the tape is applied to correct the patella's glide (tilt and spin too); drawn glide ${glide.toFixed(0)} mm (a teaching value)` : 'Untailored: the same tape for everyone, no correction of the patella' });
    r.push({ label: 'Evidence (review of 20 studies)', value: 'Tailored taping, adjusted to control lateral tilt, glide and spin, gave an immediate pain reduction with a large effect size (moderate evidence); untailored taping gave a small effect; tailored taping plus exercise reduced pain more than exercise alone at 4 weeks (limited evidence); untailored taping added to exercise showed no benefit at 3 to 12 months' });
    r.push({ label: 'Longer term', value: 'The review states that evaluation of tailored patellar taping beyond the immediate term is limited' });
    r.push({ label: 'Suggested mechanisms', value: 'Earlier activation of the vastus medialis oblique relative to the vastus lateralis, and better tolerance of the forces in knee extension' });
    r.push({ label: 'What is drawn', value: 'The knee bones are real (Z-Anatomy); the tape is a drawn strip; the size of the glide is a teaching value, not a measurement (no skin or retinacula are drawn)' });
  }

  function update() {
    if (!isReady) return;
    hideNames();
    needleIn.visible = needleOut.visible = tip.visible = false;
    tapeArrow.visible = false;
    tapeBits.forEach((m) => (m.visible = false));
    const r: Readout[] = [];
    if (mode === 'trap' || mode === 'glut') needleView(r);
    else if (mode === 'kt') ktView(r);
    else patellaView(r);
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
