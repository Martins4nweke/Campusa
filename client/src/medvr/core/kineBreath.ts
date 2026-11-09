// Breathing on the atlas skeleton (stage 63). Each rib (with its costal cartilage) turns about its own neck: the line
// from the head of the rib to the tubercle, found on the Z-Anatomy rib. Upper ribs, whose necks point sideways, lift the
// front of the chest (pump handle); lower ribs, whose necks point more backwards, swing outwards (bucket handle). The
// sternum follows the front ends of the upper costal cartilages. Diameters and the chest's girth at the 4th rib and at
// the xiphoid are measured on the posed bones (convex outline of the ribs, cartilages and sternum at that height).
// The diaphragm is a simplified dome (said on screen).
//   mode 'ribs'        pump and bucket handle: rib elevation and the change in front-to-back and side-to-side diameter.
//   mode 'diaphragm'   the dome descends and the abdomen moves out; the volume moved by the descent.
//   mode 'volumes'     lung volumes and capacities on a spirogram (normal, restrictive, obstructive), the chest moving with them.
//   mode 'expansion'   chest expansion with a tape: normal, ankylosing spondylitis, after surgery, hyperinflation.
//   mode 'exercises'   breathing exercises: diaphragmatic, lateral basal, apical, pursed-lip, incentive spirometry.
//   mode 'positions'   positions that ease breathlessness: forward lean sitting, leaning on a table, standing leaning, high side lying.
//   mode 'acbt'        (stage 77) the active cycle of breathing: breathing control, deep breaths and huffs, with the real trachea and
//                      right bronchial tree (atlas thorax organ file). In a forced breath out the equal pressure point is drawn on
//                      the airway: it sits near the trachea when the lungs are full and moves toward the small airways as they
//                      empty (its position for each lung volume is a teaching value). Mucus on the mouth side of the point moves.
// Teaching values (said so on screen): the rib turn at full inspiration, the dome size and descent, the lung volumes.
// Sources: De Troyer et al. 2005; Levangie and Norkin; Moll and Wright 1972; West and Luks 2016; Quanjer et al. 2012;
// Pryor and Prasad 2008; Sharp et al. 1980.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, hull, loadParts, newDofs, spread, zeroLeg, type BodyBases, type Dofs, type Rig } from './kineBody';
import { D2R, V, forceArrow, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';
import { rigTools } from './kineRigTools';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const AIR_NAMES = /^(Trachea|Right main bronchus|Intermediate bronchus \(right\)|Right inferior lobar bronchus|Posterior basal segmental bronchus of right lung.*|(Superior|Inferior|Middle) lobe of right lung)$/;
const MAX_TURN = 11; // degrees each rib turns about its neck from rest (end of a quiet breath out) to full inspiration (teaching value)
// lung volumes (litres): total lung capacity, residual volume, functional residual capacity, tidal volume, FEV1/FVC
const VOL: Record<string, { name: string; TLC: number; RV: number; FRC: number; TV: number; ratio: number }> = {
  normal: { name: 'Healthy adult', TLC: 6.0, RV: 1.5, FRC: 3.0, TV: 0.5, ratio: 0.8 },
  restrictive: { name: 'Restrictive (e.g. lung fibrosis, chest wall stiffness)', TLC: 4.0, RV: 1.1, FRC: 2.0, TV: 0.45, ratio: 0.88 },
  obstructive: { name: 'Obstructive (e.g. COPD: air trapped)', TLC: 7.2, RV: 3.2, FRC: 4.3, TV: 0.5, ratio: 0.5 },
};

export async function buildBreath(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'ribs');
  // stage 77: the airway tree for the active cycle of breathing (trachea, right main, intermediate and lower lobe bronchi, one
  // segmental bronchus, the lobes faintly), carried with the thorax like the drainage view
  const air = new Map<string, THREE.Mesh>();
  if (mode === 'acbt') {
    try {
      const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${bases.base}/thorax/organ.glb`);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (!AIR_NAMES.test(nm) || air.has(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        air.set(nm, m);
      });
    } catch { /* said on screen */ }
    const host = rig.level.T6;
    const at = (host.userData.at as THREE.Vector3 | undefined) ?? V();
    const airMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const lobeMat = new THREE.MeshStandardMaterial({ color: 0xf59e9e, roughness: 0.8, transparent: true, opacity: 0.1, depthWrite: false });
    for (const [nm, m] of air) { m.position.copy(at).negate(); m.material = /lobe of/.test(nm) ? lobeMat : airMat; m.renderOrder = 6; host.add(m); }
    const faintBone = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.16, depthWrite: false });
    const ribBone = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.32, depthWrite: false });
    rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !air.has(o.name)) (o as THREE.Mesh).material = /rib|sternum|Xiphoid|Manubrium/i.test(o.name) ? ribBone : faintBone; });
  }
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const T = rigTools(rig, wp);
  const F0 = rig.floorY;
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  add(floor);
  const stool = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.4), mat(0x334155));
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.5), mat(0x475569));
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 1), mat(0xe2e8f0));
  add(pillow);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 1.95), mat(0x1e3a8a));
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.06), mat(0x64748b));
  add(stool, table, bed, rail);

  // ---------- the ribs on pivots ----------
  type RibPiv = { n: number; side: number; piv: THREE.Group; axis: THREE.Vector3; tipLocal: THREE.Vector3; samples: THREE.Vector3[]; mesh: THREE.Mesh[] };
  const ribs: RibPiv[] = [];
  const byName = new Map<string, THREE.Mesh>();
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name) byName.set(o.name, o as THREE.Mesh); });
  applyDofs(rig, newDofs());
  T.placePelvis(V(0, F0 + T.hipH - 0.005, 0));
  const localVerts = (m: THREE.Mesh, step = 1) => {
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) o.push(new THREE.Vector3().fromBufferAttribute(a, i).add(m.position));
    return o;
  };
  for (let n = 1; n <= 12; n++) {
    const lv = rig.level[`T${n}` as keyof typeof rig.level];
    const vm = byName.get(`Vertebra T${n}`) ?? [...byName.entries()].find(([k, m]) => /^Vertebra T/.test(k) && m.parent === lv)?.[1];
    const vc = V();
    if (vm) { const vv = localVerts(vm, 7); for (const p of vv) vc.add(p); vc.multiplyScalar(1 / Math.max(1, vv.length)); }
    for (const [side, sname] of [[-1, 'right'], [1, 'left']] as const) {
      const rib = byName.get(`${ORD[n - 1]} rib (${sname})`);
      if (!rib || rib.parent !== lv) continue;
      const cart = byName.get(`Costal cartilage of ${ORD[n - 1].toLowerCase()} rib (${sname})`);
      const rv = localVerts(rib);
      // the head of the rib: the point nearest the vertebra; the tubercle: the rib 2-3.5 cm along from the head
      let head = rv[0];
      for (const p of rv) if (p.distanceTo(vc) < head.distanceTo(vc)) head = p;
      const tub = V();
      let k = 0;
      for (const p of rv) { const d = p.distanceTo(head); if (d > 0.02 && d < 0.035) { tub.add(p); k++; } }
      if (k) tub.multiplyScalar(1 / k);
      else tub.copy(head).add(V(side * 0.03, 0, -0.01));
      const axis = tub.clone().sub(head).normalize();
      const piv = new THREE.Group();
      piv.position.copy(head);
      lv.add(piv);
      const meshes = [rib, ...(cart && cart.parent === lv ? [cart] : [])];
      for (const m of meshes) { m.position.sub(head); piv.add(m); }
      // the front end: the cartilage's (or the rib's) point nearest the midline at the front
      const front = cart ? localVerts(cart) : rv.map((p) => p.clone());
      let tip = front[0];
      for (const p of front) if (p.z - 2 * Math.abs(p.x) > tip.z - 2 * Math.abs(tip.x)) tip = p;
      const tipLocal = tip.clone().sub(head);
      // turn so the front end rises
      const test = tipLocal.clone().applyAxisAngle(axis, 0.1);
      if (test.y < tipLocal.y) axis.multiplyScalar(-1);
      // sample points in the pivot's frame (the meshes now sit in the pivot)
      ribs.push({ n, side, piv, axis, tipLocal, samples: meshes.flatMap((m) => localVerts(m, 3)), mesh: meshes });
    }
  }
  // sternum on its own group
  const sternum = new THREE.Group();
  rig.level.T5.add(sternum);
  const sternMeshes = ['Manubrium of sternum001', 'Body of sternum001', 'Xiphoid process001'].map((n) => byName.get(n)).filter((m): m is THREE.Mesh => !!m);
  for (const m of sternMeshes) sternum.add(m);
  rig.root.updateMatrixWorld(true);
  const sternSamples = sternMeshes.flatMap((m) => localVerts(m, 3));
  let xiphY = 0, rib4Y = 0;
  {
    const xm = byName.get('Xiphoid process001');
    if (xm) { const v = localVerts(xm); xiphY = wp(rig.level.T5).y + v.reduce((s, p) => s + p.y, 0) / v.length; }
    const r4 = ribs.filter((r) => r.n === 4);
    rib4Y = r4.length ? r4.reduce((s, r) => s + wp(r.piv).y + r.tipLocal.y, 0) / r4.length : xiphY + 0.1;
  }

  // ---------- drawn parts ----------
  // the dome and the abdomen are placed in the standing frame and carried with the lower thorax (T12) when the trunk moves
  const relM = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return root.matrixWorld.clone().invert().multiply(o.matrixWorld); };
  const T12S = relM(rig.level.T12), t12S = wp(rig.level.T12), t5S = wp(rig.level.T5), l3S = wp(rig.level.L3);
  const domeG = new THREE.Group();
  domeG.matrixAutoUpdate = false;
  add(domeG);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdc2626, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  domeG.add(dome);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xf9a8d4, transparent: true, opacity: 0.18, depthWrite: false }));
  domeG.add(belly);
  const tapeA = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfacc15, depthTest: false, transparent: true }));
  const tapeB = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x22d3ee, depthTest: false, transparent: true }));
  for (const t of [tapeA, tapeB]) { t.renderOrder = 12; t.frustumCulled = false; add(t); }
  const arrows = { ab: forceArrow('#db2777', 0.004), st: forceArrow('#7c3aed', 0.004), lat: forceArrow('#0d9488', 0.004) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const tags = { a: tag('#334155'), b: tag('#0f766e') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 9 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 3 }, (_, i) => measureLine(['#7c3aed', '#0d9488', '#b45309'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const pts = Array.from({ length: 3 }, () => pointMark('#0f172a', 0.004));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }

  let values: PlayValues = { mode, breath: 100, cond: 'normal', exercise: 'diaphragmatic', pos: 'sitlean', ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;

  /** Set the ribs: f = share of a full breath in (−0.4 = full breath out, 0 = rest, 1 = full in); up/low weight upper and lower ribs. */
  function setRibs(f: number, up = 1, low = 1, stiff = 1) {
    for (const r of ribs) {
      const w = r.n <= 6 ? up : r.n >= 11 ? low * 0.5 : low;
      r.piv.quaternion.setFromAxisAngle(r.axis, f * w * stiff * MAX_TURN * D2R);
    }
    rig.root.updateMatrixWorld(true);
    // the sternum follows the front ends of costal cartilages 2 to 6 (both sides)
    const d = V();
    let k = 0;
    for (const r of ribs) if (r.n >= 2 && r.n <= 6) { d.add(r.piv.localToWorld(r.tipLocal.clone()).sub(r.piv.localToWorld(r.tipLocal.clone().applyQuaternion(r.piv.quaternion.clone().invert())))); k++; }
    if (k) d.multiplyScalar(1 / k);
    const par = rig.level.T5;
    const o = par.worldToLocal(par.localToWorld(V()).add(d));
    sternum.position.copy(o);
    rig.root.updateMatrixWorld(true);
  }
  /** World points of the ribs, cartilages and sternum. */
  function chestPoints() {
    const pts2: THREE.Vector3[] = [];
    for (const r of ribs) for (const p of r.samples) pts2.push(root.worldToLocal(r.piv.localToWorld(p.clone())));
    for (const p of sternSamples) pts2.push(root.worldToLocal(sternum.localToWorld(p.clone())));
    return pts2;
  }
  /** The chest's girth at height y: the convex outline of the bones within 1.2 cm of it, seen from above. */
  function girth(all: THREE.Vector3[], y: number) {
    const ring = all.filter((p) => Math.abs(p.y - y) < 0.012).map((p) => new THREE.Vector2(p.x, p.z));
    if (ring.length < 4) return { len: 0, loop: [] as THREE.Vector3[] };
    const h = hull(ring);
    let len = 0;
    for (let i = 0; i < h.length; i++) len += h[i].distanceTo(h[(i + 1) % h.length]);
    return { len, loop: h.map((q) => V(q.x, y, q.y)) };
  }
  const diam = (all: THREE.Vector3[], y: number) => {
    const ring = all.filter((p) => Math.abs(p.y - y) < 0.015);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of ring) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    return { lat: x1 - x0, ap: z1 - z0, x0, x1, z0, z1 };
  };

  // the diaphragm dome: under the lower ribs; descent in metres
  const DOME = { rx: 0.115, rz: 0.085, h: 0.075 };
  function setDome(descent: number, raise = 0) {
    rig.root.updateMatrixWorld(true);
    domeG.matrix.copy(relM(rig.level.T12).multiply(T12S.clone().invert()));
    domeG.matrixWorldNeedsUpdate = true;
    root.updateMatrixWorld(true);
    const top = xiphY + 0.015 + raise - descent;
    dome.visible = true;
    dome.scale.set(DOME.rx, DOME.h, DOME.rz);
    dome.position.set(0, top - DOME.h, (t12S.z + 0.03 + t5S.z) / 2 + 0.03);
    const out = Math.max(0, descent) * 0.9 + 0.004;
    belly.visible = true;
    belly.scale.set(0.15, 0.13, 0.08 + out);
    belly.position.set(0, l3S.y, l3S.z + 0.02);
    /** a point given in the standing frame, where it is now */
    const at = (p: THREE.Vector3) => p.clone().applyMatrix4(domeG.matrix);
    return { top, area: Math.PI * DOME.rx * DOME.rz, at };
  }

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const p of pts) p.set(V(), '', false);
    dome.visible = belly.visible = tapeA.visible = tapeB.visible = false;
    stool.visible = table.visible = bed.visible = rail.visible = pillow.visible = false;
    rig.root.rotation.set(0, 0, 0);
    for (const t of tubes) t.visible = false;
    mucus.visible = false;
  }
  function standUp() {
    applyDofs(rig, newDofs());
    T.placePelvis(V(0, F0 + T.hipH - 0.005, 0));
  }
  const setLoop = (l: THREE.LineLoop, pts2: THREE.Vector3[]) => { l.geometry.dispose(); l.geometry = new THREE.BufferGeometry().setFromPoints(pts2); l.visible = pts2.length > 2; };
  const ribNames = () => {
    const r2 = ribs.find((r) => r.n === 3 && r.side === -1), r8 = ribs.find((r) => r.n === 8 && r.side === -1);
    if (r2) names[0].set(root.worldToLocal(r2.piv.localToWorld(r2.tipLocal.clone().multiplyScalar(0.6))), 'Upper ribs (2nd to 6th): pump handle', true);
    if (r8) names[1].set(root.worldToLocal(r8.piv.localToWorld(r8.tipLocal.clone().multiplyScalar(0.55))), 'Lower ribs (7th to 10th): bucket handle', true);
    names[2].set(root.worldToLocal(sternum.localToWorld(V(0, 0.02, 0.03))), 'Sternum', true);
    names[3].set(wp(rig.level.T6).add(V(0, 0, -0.03)), 'Thoracic vertebrae: each rib turns about its neck here', true);
  };

  // breath state over time: quiet breaths, then a full breath in and out
  const breathAt = (t: number) => {
    const ph = fract(t / 12);
    if (ph < 0.5) return 0.18 * (0.5 - 0.5 * Math.cos((ph / 0.125) * Math.PI * 2 * 0.5 * 2)); // two quiet breaths
    if (ph < 0.7) return 0.18 + 0.82 * Math.sin(((ph - 0.5) / 0.2) * Math.PI / 2);
    if (ph < 0.9) return 1 - 1.4 * Math.sin(((ph - 0.7) / 0.2) * Math.PI / 2);
    return -0.4 + 0.4 * ((ph - 0.9) / 0.1);
  };

  function ribsMode(r: Readout[], show: boolean, f: number, stiff = 1) {
    standUp();
    setRibs(0);
    const rest = chestPoints();
    const d4r = diam(rest, rib4Y), d8r = diam(rest, xiphY - 0.03);
    setRibs(f, 1, 1, stiff);
    const now = chestPoints();
    const d4 = diam(now, rib4Y), d8 = diam(now, xiphY - 0.03);
    ribNames();
    const sF = root.worldToLocal(sternum.localToWorld(V(0, 0, 0.03)));
    meas[0].set(V(0, rib4Y, d4.z0), V(0, rib4Y, d4.z1), show ? `Front to back at the 4th rib: ${cm(d4.ap)} (${d4.ap >= d4r.ap ? '+' : '−'}${((Math.abs(d4.ap - d4r.ap)) * 1000).toFixed(0)} mm)` : 'Front-to-back diameter at the 4th rib', true);
    meas[1].set(V(d8.x0, xiphY - 0.03, 0.02), V(d8.x1, xiphY - 0.03, 0.02), show ? `Side to side at the lower ribs: ${cm(d8.lat)} (${d8.lat >= d8r.lat ? '+' : '−'}${((Math.abs(d8.lat - d8r.lat)) * 1000).toFixed(0)} mm)` : 'Side-to-side diameter at the lower ribs', true);
    if (f > 0.05) {
      arrows.st.set(sF, V(0, 0.4, 1).normalize().multiplyScalar(0.06 + 0.06 * f), 'Sternum moves up and forward (pump handle)', show);
      arrows.lat.set(V(d8.x0, xiphY - 0.03, 0.04), V(-1, 0.3, 0).normalize().multiplyScalar(0.05 + 0.05 * f), 'Lower ribs swing out (bucket handle)', show);
    }
    r.push({ label: 'Breath', value: f >= 0 ? `${Math.round(f * 100)}% of a full breath in` : `Breathing out below rest (${Math.round(-f * 100 / 0.4)}% of a full breath out)` });
    r.push({ label: 'Rib turn about its neck', value: `${(f * MAX_TURN * stiff).toFixed(1)}° (full breath in: ${MAX_TURN}°, a teaching value)` });
    r.push({ label: 'Front-to-back diameter at the 4th rib (measured on the posed ribs)', value: show ? `${cm(d4.ap)} (${(d4.ap - d4r.ap) * 1000 >= 0 ? '+' : ''}${((d4.ap - d4r.ap) * 1000).toFixed(0)} mm from rest)` : 'Reveal to see' });
    r.push({ label: 'Side-to-side diameter at the lower ribs', value: show ? `${cm(d8.lat)} (${(d8.lat - d8r.lat) * 1000 >= 0 ? '+' : ''}${((d8.lat - d8r.lat) * 1000).toFixed(0)} mm from rest)` : 'Reveal to see' });
    return { rest, now };
  }

  function ribs1(r: Readout[], show: boolean, f: number) {
    ribsMode(r, show, f);
    // how each rib's neck points: across (pump) or backwards (bucket)
    const angleOf = (n: number) => { const rr = ribs.find((x) => x.n === n && x.side === -1); return rr ? Math.abs(Math.atan2(rr.axis.z, Math.abs(rr.axis.x)) / D2R) : 0; };
    r.push({ label: 'How far back each rib\'s neck points (0° = straight across)', value: `2nd rib ${angleOf(2).toFixed(0)}°, 4th ${angleOf(4).toFixed(0)}°, 8th ${angleOf(8).toFixed(0)}°, 10th ${angleOf(10).toFixed(0)}° (measured on these ribs)` });
    r.push({ label: 'Why they differ', value: 'A rib turns about its own neck. Upper necks point across the body, so the front end rises and moves forward (pump handle); lower necks angle back, so the side of the rib swings up and out (bucket handle)' });
  }

  function diaphragm(r: Readout[], show: boolean, f: number) {
    standUp();
    setRibs(f * 0.6, 0.5, 1);
    const descent = f >= 0 ? f * 0.07 : f * 0.05; // 7 cm at full breath in (teaching value)
    const D = setDome(descent);
    ribNames();
    names[4].set(V(0, D.top, dome.position.z + 0.02), 'Diaphragm (drawn simply): contracts and moves down', true);
    names[5].set(belly.position.clone().add(V(0, 0, 0.12)), 'Abdominal contents pushed down and forward', true);
    names[6].set(wp(rig.level.T12).add(V(0.0, 0.0, 0.02)), 'Lower ribs: the diaphragm\'s edge attaches here and lifts them out (zone of apposition)', true);
    arrows.ab.set(belly.position.clone().add(V(0, 0, 0.1 + Math.max(0, descent))), V(0, 0, 0.04 + Math.max(0, descent)), 'Abdominal wall moves out', show && f > 0.05);
    meas[2].set(V(0.14, D.top + descent, dome.position.z), V(0.14, D.top, dome.position.z), show ? `Dome down ${cm(descent)}` : 'Dome movement', f > 0.02);
    const vol = D.area * descent * 1000;
    r.push({ label: 'Breath', value: `${Math.round(f * 100)}% of a full breath in` });
    r.push({ label: 'Diaphragm descent', value: show ? `${cm(descent)} (about 1–2 cm in quiet breathing, up to 7–10 cm in a deep breath)` : 'Reveal to see' });
    r.push({ label: 'Air moved by the descent alone = dome area × descent', value: show ? `${Math.round(vol * 1000)} mL (dome ${(D.area * 1e4).toFixed(0)} cm², a teaching size)` : 'Reveal to see' });
    r.push({ label: 'Main muscle of quiet breathing', value: 'The diaphragm does most of the work of a quiet breath; the external intercostals and scalenes help, and the abdominal muscles and the elastic recoil of the lungs bring the breath out' });
  }

  function volumes(r: Readout[], show: boolean, t: number) {
    const C = VOL[String(values.cond)] ?? VOL.normal;
    const VC = C.TLC - C.RV;
    // volume through a recording: tidal breaths, then a full breath in, then a full breath out
    const volAt = (ph: number) => {
      if (ph < 0.45) return C.FRC + C.TV * 0.5 * (1 - Math.cos((ph / 0.15) * Math.PI * 2));
      if (ph < 0.6) return C.FRC + (C.TLC - C.FRC) * Math.sin(((ph - 0.45) / 0.15) * Math.PI / 2);
      if (ph < 0.8) return C.TLC - VC * (1 - Math.exp(-((ph - 0.6) / 0.2) * 6 * (C.ratio / 0.8)));
      return C.RV + (C.FRC - C.RV) * ((ph - 0.8) / 0.2);
    };
    const ph = fract(t);
    const v = volAt(ph);
    const f = v >= C.FRC ? (v - C.FRC) / (C.TLC - C.FRC) : -0.4 * (C.FRC - v) / (C.FRC - C.RV);
    standUp();
    setRibs(f * (C === VOL.restrictive ? 0.7 : 1) + (C === VOL.obstructive ? 0.35 : 0));
    setDome(f * 0.06 - (C === VOL.obstructive ? -0.02 : 0));
    ribNames();
    names[4].set(V(0, xiphY - 0.03, 0.1), 'Diaphragm (drawn simply)', true);
    const pts2: [number, number][] = [];
    for (let x = 0; x <= 1.0001; x += 0.01) pts2.push([x * 100, volAt(x)]);
    r.push({ label: 'Lungs', value: C.name });
    r.push({ label: 'Volume in the lungs now', value: `${v.toFixed(2)} L` });
    r.push({ label: 'Tidal volume / inspiratory reserve / expiratory reserve / residual volume', value: show ? `${C.TV.toFixed(1)} / ${(C.TLC - C.FRC - C.TV).toFixed(1)} / ${(C.FRC - C.RV).toFixed(1)} / ${C.RV.toFixed(1)} L` : 'Reveal to see' });
    r.push({ label: 'Vital capacity / functional residual capacity / total lung capacity', value: show ? `${VC.toFixed(1)} / ${C.FRC.toFixed(1)} / ${C.TLC.toFixed(1)} L` : 'Reveal to see', tone: show ? (C === VOL.normal ? 'ok' : 'warn') : undefined });
    r.push({ label: 'FEV1 ÷ FVC (air out in the first second of a forced breath out)', value: show ? `${Math.round(C.ratio * 100)}%${C.ratio < 0.7 ? ': below 70%, obstruction' : ''}` : 'Reveal to see', tone: show ? (C.ratio < 0.7 ? 'bad' : 'ok') : undefined });
    r.push({ label: 'Spirogram', value: `${v.toFixed(2)} L`, curve: { title: 'Lung volume through quiet breaths, a full breath in and a full breath out (typical values)', x: 'Time (% of the recording)', y: 'Lung volume (L)', xMin: 0, xMax: 100, yMin: 0, yMax: 7.5,
      series: [{ label: 'Volume', color: '#0d9488', points: pts2 }, { label: 'Total lung capacity', color: '#dc2626', points: [[0, C.TLC], [100, C.TLC]], dashed: true }, { label: 'Residual volume', color: '#7c3aed', points: [[0, C.RV], [100, C.RV]], dashed: true }], at: [ph * 100, v] } });
    r.push({ label: 'Note', value: 'The residual volume cannot be breathed out, so a spirometer cannot measure it (or the total lung capacity) directly' });
  }

  function expansion(r: Readout[], show: boolean, f: number) {
    const cond = String(values.cond || 'normal');
    const stiff = cond === 'as' ? 0.3 : cond === 'surgery' ? 0.55 : cond === 'hyper' ? 0.5 : 1;
    const base = cond === 'hyper' ? 0.45 : 0;
    standUp();
    // full breath out and full breath in
    const K = 0.6; // the tape protocol's full breath, scaled so a healthy chest expands about 6 cm (teaching value)
    setRibs(base - 0.4 * K * stiff, 1, 1, 1);
    const outP = chestPoints();
    setRibs(base + 1 * K * stiff, 1, 1, 1);
    const inP = chestPoints();
    const gOut4 = girth(outP, rib4Y), gIn4 = girth(inP, rib4Y), gOutX = girth(outP, xiphY), gInX = girth(inP, xiphY);
    setRibs(base + f * K * stiff, 1, 1, 1);
    const now = chestPoints();
    const g4 = girth(now, rib4Y), gX = girth(now, xiphY);
    setLoop(tapeA, g4.loop);
    setLoop(tapeB, gX.loop);
    ribNames();
    names[4].set(g4.loop.length ? g4.loop[0] : V(0, rib4Y, 0), 'Tape at the 4th rib (under the armpits)', true);
    names[5].set(gX.loop.length ? gX.loop[Math.floor(gX.loop.length / 2)] : V(0, xiphY, 0), 'Tape at the xiphoid', true);
    pts[0].set(root.worldToLocal(sternum.localToWorld(V(0, -0.08, 0.02))), 'Xiphoid process', true);
    const e4 = (gIn4.len - gOut4.len) * 100, eX = (gInX.len - gOutX.len) * 100;
    r.push({ label: 'Chest', value: cond === 'as' ? 'Ankylosing spondylitis: the rib joints at the spine stiffen' : cond === 'surgery' ? 'After chest or upper abdominal surgery: pain limits the breath' : cond === 'hyper' ? 'Hyperinflation (e.g. COPD): the chest is already held up and out' : 'Healthy' });
    r.push({ label: 'Girth of the ribs now at the 4th rib / at the xiphoid (bones only)', value: show ? `${cm(g4.len)} / ${cm(gX.len)}` : 'Reveal to see' });
    r.push({ label: 'Chest expansion: full breath in minus full breath out (measured on the posed ribs)', value: show ? `${e4.toFixed(1)} cm at the 4th rib, ${eX.toFixed(1)} cm at the xiphoid` : 'Reveal to see', tone: show ? (eX < 2.5 ? 'bad' : eX < 4 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Usual values', value: 'Healthy young adults expand about 5–7 cm (less with age); under about 2.5 cm suggests stiffness of the chest, as in ankylosing spondylitis (Moll and Wright 1972)' });
    r.push({ label: 'How to measure', value: 'A tape round the chest at the 4th rib level and at the xiphoid; record after a full breath out and a full breath in, the arms by the side, the same tester each time' });
  }

  const EX: Record<string, { name: string; up: number; low: number; dome: number; text: string; outSlow?: boolean }> = {
    diaphragmatic: { name: 'Diaphragmatic (abdominal) breathing', up: 0.3, low: 0.6, dome: 1, text: 'Hand on the upper abdomen: the abdomen rises as the breath comes in; the upper chest stays quiet' },
    lateral: { name: 'Lateral basal expansion', up: 0.4, low: 1.3, dome: 0.7, text: 'Hands on the sides of the lower ribs: breathe out against them, then breathe in to push them out (bucket handle)' },
    apical: { name: 'Apical (upper chest) expansion', up: 1.3, low: 0.4, dome: 0.4, text: 'Hands below the collarbones: breathe into the upper chest (pump handle); used for upper lobe problems' },
    pursed: { name: 'Pursed-lip breathing', up: 0.6, low: 0.7, dome: 0.7, text: 'Breathe in through the nose, out slowly through pursed lips: the back pressure helps keep the small airways open and slows the breath', outSlow: true },
    incentive: { name: 'Incentive spirometry (sustained deep breath)', up: 1, low: 1, dome: 1, text: 'A slow, deep breath held for 3–5 seconds, watching the device; used to open the lung bases after surgery' },
  };
  function exercises(r: Readout[], show: boolean, t: number) {
    const E = EX[String(values.exercise)] ?? EX.diaphragmatic;
    const ph = fract(t / 6);
    const inF = E.outSlow ? 0.35 : 0.45;
    const f = ph < inF ? Math.sin((ph / inF) * Math.PI / 2) : Math.cos(((ph - inF) / (1 - inF)) * Math.PI / 2);
    standUp();
    setRibs(f * 0.8, E.up, E.low);
    const D = setDome(f * 0.06 * E.dome);
    ribNames();
    names[4].set(V(0, D.top, 0.1), 'Diaphragm (drawn simply)', true);
    const r8 = ribs.find((x) => x.n === 8 && x.side === -1);
    if (String(values.exercise) === 'lateral' && r8) tags.b.set(root.worldToLocal(r8.piv.localToWorld(r8.tipLocal.clone().multiplyScalar(0.5))).add(V(-0.06, 0, 0)), 'Therapist\'s hands on the lower ribs', true);
    if (String(values.exercise) === 'diaphragmatic') tags.b.set(belly.position.clone().add(V(0, 0.05, 0.14)), 'Hand on the upper abdomen', true);
    if (String(values.exercise) === 'apical') tags.b.set(root.worldToLocal(sternum.localToWorld(V(-0.07, 0.05, 0.03))), 'Hands below the collarbones', true);
    if (String(values.exercise) === 'pursed') tags.b.set(wp(rig.skull).add(V(0, -0.05, 0.12)), 'Lips pursed: slow breath out', true);
    r.push({ label: 'Exercise', value: E.name });
    r.push({ label: 'Now', value: ph < inF ? 'Breathing in' : 'Breathing out' + (E.outSlow ? ' (slowly, about twice as long)' : '') });
    r.push({ label: 'How', value: E.text });
    r.push({ label: 'Movement emphasised', value: show ? `Upper ribs ${Math.round(E.up * 100)}%, lower ribs ${Math.round(E.low * 100)}%, diaphragm ${Math.round(E.dome * 100)}% of a usual deep breath (teaching values)` : 'Reveal to see' });
  }

  const POS: Record<string, { name: string; text: string }> = {
    upright: { name: 'Sitting upright (for comparison)', text: 'The diaphragm sits lower and flatter; the arms hang' },
    sitlean: { name: 'Sitting, leaning forward, forearms on the thighs', text: 'The abdominal contents push the diaphragm up into a better dome (a better length for force); with the arms fixed, pectoralis major and minor and serratus anterior can help lift the ribs' },
    table: { name: 'Sitting, leaning forward onto a table or pillows', text: 'As above, with the head and arms supported, so the person can rest' },
    stand: { name: 'Standing, leaning forward on a rail or wall', text: 'Hands or forearms fixed: the shoulder muscles can work on the ribs; the abdomen raises the diaphragm' },
    side: { name: 'High side lying (trunk raised on pillows)', text: 'Supported side lying with the trunk raised: relaxed, and the abdominal contents push the lower side of the diaphragm higher' },
  };
  function positions(r: Readout[], show: boolean, t: number) {
    const key = POS[String(values.pos)] ? String(values.pos) : 'sitlean';
    const P = POS[key];
    const d: Dofs = newDofs();
    d.keepLegsVertical = false;
    const lean = key === 'sitlean' ? 35 : key === 'table' ? 40 : key === 'stand' ? 30 : 0;
    if (key !== 'stand' && key !== 'side') for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 90 - lean * 0.2, knee: 90, abd: 8 };
    if (key === 'stand') for (let i = 0; i < 2; i++) d.legs[i] = { ...zeroLeg(), flex: 10, knee: 5, abd: 4 };
    d.tilt = lean * 0.5;
    d.trunkTarget = lean;
    spread(d.curve, 'T12', 'T1', lean * 0.3);
    d.headLevel = true;
    applyDofs(rig, d);
    if (key === 'side') {
      const ds = newDofs();
      ds.keepLegsVertical = false;
      ds.legs[0] = { ...zeroLeg(), flex: 60, knee: 75 };
      ds.legs[1] = { ...zeroLeg(), flex: 45, knee: 60 };
      ds.arms[0] = ds.arms[1] = { flex: 35, abd: 0, elbow: 100 };
      applyDofs(rig, ds);
      // on the side (turned about the front-back axis), the trunk raised on pillows, the body along the bed
      rig.root.quaternion.setFromAxisAngle(V(0, 1, 0), -Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2 - 0.2));
      bed.visible = true;
      bed.position.set(0, F0 + 0.45, 0);
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      // rest the lowest bone point on the bed (the points along the bones, not the bounding box)
      const P: THREE.Vector3[] = [wp(rig.pelvis), ...[rig.level.L5, rig.level.L3, rig.level.T12].map((o) => wp(o))];
      for (const Lg of rig.legs) for (const o of [Lg.thigh, Lg.shank, Lg.foot, Lg.heel, Lg.ball]) P.push(wp(o));
      let lo = Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of P) lo = Math.min(lo, p.y);
      for (const p of [wp(rig.vertex), ...P]) { z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      rig.root.position.set(0, bed.position.y + 0.04 - lo + 0.07, -(z0 + z1) / 2);
      rig.root.updateMatrixWorld(true);
      // the pillows under the raised trunk
      const pv = wp(rig.pelvis), c7 = wp(rig.level.C7), dir = c7.clone().sub(pv);
      pillow.visible = true;
      pillow.scale.set(1, 1, dir.length() + 0.2);
      pillow.position.copy(pv.clone().lerp(c7, 0.55)).add(V(0, -0.11, 0));
      pillow.rotation.set(Math.atan2(-dir.y, dir.z), 0, 0);
    } else if (key === 'stand') {
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      let low = Infinity;
      for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball]) low = Math.min(low, wp(o).y);
      rig.root.position.y += F0 - low;
      rig.root.updateMatrixWorld(true);
      const s = wp(rig.arms[0].arm);
      rail.visible = true;
      rail.position.set(0, s.y - 0.25, s.z + 0.42);
      T.reach(d, 0, V(s.x, s.y - 0.24, s.z + 0.4));
      T.reach(d, 1, V(-s.x, s.y - 0.24, s.z + 0.4));
    } else {
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      let low = Infinity;
      for (const Lg of rig.legs) for (const o of [Lg.heel, Lg.ball]) low = Math.min(low, wp(o).y);
      rig.root.position.y += F0 - low;
      rig.root.updateMatrixWorld(true);
      const th = wp(rig.legs[0].thigh);
      stool.visible = true;
      stool.position.set(0, th.y - 0.07, th.z - 0.02);
      if (key === 'sitlean') {
        const k0 = wp(rig.legs[0].shank), k1 = wp(rig.legs[1].shank);
        T.reach(d, 0, k0.clone().lerp(th, 0.3).add(V(0, 0.07, 0)), 0, 0.12);
        T.reach(d, 1, k1.clone().lerp(wp(rig.legs[1].thigh), 0.3).add(V(0, 0.07, 0)), 0, 0.12);
      } else if (key === 'table') {
        const s = wp(rig.arms[0].arm);
        table.visible = true;
        table.position.set(0, s.y - 0.2, s.z + 0.32);
        T.reach(d, 0, V(s.x - 0.05, s.y - 0.17, s.z + 0.33), 0, 0.12);
        T.reach(d, 1, V(-s.x + 0.05, s.y - 0.17, s.z + 0.33), 0, 0.12);
      }
    }
    const f = 0.5 + 0.5 * Math.sin((t / 4) * Math.PI * 2);
    setRibs(0.3 * f);
    const raise = key === 'upright' ? 0 : key === 'side' ? 0.015 : 0.02; // the abdomen lifts the dome (teaching value)
    const D = setDome(0.025 * f, raise);
    names[4].set(D.at(V(dome.position.x, D.top, dome.position.z + 0.02)), `Diaphragm (drawn simply)${raise > 0 ? ': pushed up into a higher dome' : ''}`, true);
    if (key !== 'upright' && key !== 'side') {
      names[5].set(wp(rig.arms[0].arm).add(V(0, -0.05, 0.08)), 'Pectoralis major and minor (not drawn): with the arms fixed they can lift the ribs', true);
      names[6].set(wp(rig.arms[0].arm).add(V(-0.03, -0.12, -0.02)), 'Serratus anterior (not drawn)', true);
    }
    names[7].set(D.at(belly.position.clone().add(V(0, -0.05, 0.12))), 'Abdominal contents', true);
    if (key === 'sitlean' || key === 'table' || key === 'stand') names[0].set(wp(rig.arms[1].fore).lerp(wp(rig.arms[1].hand), 0.5), key === 'sitlean' ? 'Forearms rest on the thighs: the arms are fixed' : key === 'table' ? 'Forearms rest on the table: the arms are fixed' : 'Hands and forearms on the rail: the arms are fixed', true);
    else names[0].set(wp(rig.arms[1].fore).lerp(wp(rig.arms[1].hand), 0.5), 'Forearms', true);
    r.push({ label: 'Position', value: P.name });
    r.push({ label: 'Why it helps', value: show ? P.text : 'Reveal to see' });
    r.push({ label: 'Diaphragm at rest', value: show ? (raise > 0 ? `${cm(raise)} higher than sitting upright (a teaching value): a more curved dome, a better length for force` : 'Lower and flatter') : 'Reveal to see' });
    r.push({ label: 'Evidence', value: 'In severe COPD, leaning forward with the arms supported reduces breathlessness and the work of the neck and shoulder muscles, and improves the diaphragm\'s pressure (Sharp et al. 1980)' });
  }


  // ---------- stage 77: the active cycle of breathing techniques ----------
  // The path along the airway: top of the trachea (0), carina (1), end of the right main bronchus (2), of the intermediate
  // bronchus (3), of the right lower lobe bronchus (4), of the posterior basal segmental bronchus (5), then 3.5 cm of smaller
  // airways drawn simply (6). Found on the meshes in the atlas frame and carried with the thorax.
  const airPath: THREE.Vector3[] = [];
  if (mode === 'acbt') {
    const vs = (m?: THREE.Mesh) => { if (!m) return [] as THREE.Vector3[]; const a = m.geometry.getAttribute('position'); const o: THREE.Vector3[] = []; for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i)); return o; };
    const avgOf = (ps: THREE.Vector3[]) => ps.reduce((q, p) => q.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
    const farEnd = (m: THREE.Mesh | undefined, from: THREE.Vector3) => { const p = vs(m).sort((a, b) => a.distanceTo(from) - b.distanceTo(from)); return p.length ? avgOf(p.slice(-Math.max(3, Math.floor(p.length * 0.12)))) : null; };
    const tr = vs(air.get('Trachea')).sort((a, b) => b.y - a.y);
    if (tr.length) {
      const top = avgOf(tr.slice(0, Math.max(3, Math.floor(tr.length * 0.08))));
      const car = tr[tr.length - 1].clone();
      const seg = [...air.entries()].find(([n]) => /^Posterior basal segmental bronchus/.test(n))?.[1];
      const ends = [farEnd(air.get('Right main bronchus'), car), farEnd(air.get('Intermediate bronchus (right)'), car), farEnd(air.get('Right inferior lobar bronchus'), car), farEnd(seg, car)];
      if (ends.every((e) => e)) {
        airPath.push(top, car, ...(ends as THREE.Vector3[]));
        const d = airPath[5].clone().sub(airPath[4]).normalize();
        airPath.push(airPath[5].clone().addScaledVector(d, 0.035));
      }
    }
  }
  const airHost = rig.level.T6;
  const airAt = (airHost.userData.at as THREE.Vector3 | undefined) ?? V();
  /** a point s along the airway path (0 trachea top ... 6 small airways), in the root frame */
  const airPoint = (s: number) => {
    const k = clamp(s, 0, airPath.length - 1.0001);
    const i = Math.floor(k);
    const p = airPath[i].clone().lerp(airPath[i + 1], k - i);
    return root.worldToLocal(airHost.localToWorld(p.sub(airAt)));
  };
  const tubeMats = { squeeze: new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.95, depthTest: false }), up: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, depthTest: false }), quiet: new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.7, depthTest: false }) };
  const tubes = [new THREE.Mesh(new THREE.BufferGeometry(), tubeMats.squeeze), new THREE.Mesh(new THREE.BufferGeometry(), tubeMats.up)];
  for (const t of tubes) { t.renderOrder = 13; t.visible = false; add(t); }
  const mucus = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.5 }));
  mucus.renderOrder = 14; mucus.visible = false; add(mucus);
  const setTube = (t: THREE.Mesh, s0: number, s1: number, r: number, m: THREE.Material) => {
    if (s1 - s0 < 0.02) { t.visible = false; return; }
    const n = Math.max(2, Math.ceil((s1 - s0) * 8));
    const ps = Array.from({ length: n + 1 }, (_, i) => airPoint(s0 + ((s1 - s0) * i) / n));
    t.geometry.dispose();
    t.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps), n * 3, r, 8, false);
    t.material = m;
    t.visible = true;
  };
  const AIR_WORD = (s: number) => (s < 1 ? 'in the trachea' : s < 2 ? 'in the right main bronchus' : s < 3 ? 'in the intermediate bronchus' : s < 4 ? 'in the right lower lobe bronchus' : s < 5 ? 'in the segmental bronchus' : 'in the smaller airways beyond the segmental bronchus');
  type Seg = [number, number, number, number, 'in' | 'hold' | 'out' | 'forced' | 'tidal' | 'shut'];
  const ACBT: Record<string, { name: string; segs: Seg[]; how: string; epp: (v: number) => number }> = {
    bc: { name: 'Breathing control', segs: [[0, 6, 0.37, 0.51, 'tidal']], how: 'Gentle breaths of a normal size, using the lower chest, with the shoulders relaxed; it rests the person between the more active parts and should go on until they are ready to move on.', epp: () => 0 },
    tee: { name: 'Deep breathing (thoracic expansion exercises)', segs: [[0, 3, 0.37, 0.95, 'in'], [3, 6, 0.95, 0.95, 'hold'], [6, 9, 0.95, 0.37, 'out']], how: 'A slow deep breath in, a short hold, then a relaxed breath out like a sigh; about 3 or 4 deep breaths, back to breathing control if light-headed. The larger lung volume helps air reach behind the mucus.', epp: () => 0 },
    low: { name: 'Huff from a normal breath in (low to mid lung volume)', segs: [[0, 1.5, 0.37, 0.55, 'in'], [1.5, 4.5, 0.55, 0.08, 'forced'], [4.5, 6, 0.08, 0.37, 'in']], how: 'A normal-sized breath in, then, with the mouth and throat open, a long steady huff out until the lungs feel almost empty (as if steaming up a mirror). It moves mucus from the smaller, more distant airways toward the larger ones.', epp: (v) => 0.5 + 6.0 * Math.pow(1 - v, 1.1) },
    high: { name: 'Huff from a deep breath in (high lung volume)', segs: [[0, 2, 0.37, 0.95, 'in'], [2, 3, 0.95, 0.5, 'forced'], [3, 5, 0.5, 0.37, 'out']], how: 'A deep breath in, then a short, sharp huff out through an open mouth. It moves mucus that is already in the large central airways; use it when the mucus feels ready to come up.', epp: (v) => 0.5 + 6.0 * Math.pow(1 - v, 1.1) },
    cough: { name: 'Cough', segs: [[0, 2, 0.37, 0.9, 'in'], [2, 2.4, 0.9, 0.9, 'shut'], [2.4, 2.9, 0.9, 0.5, 'forced'], [2.9, 4.5, 0.5, 0.37, 'in']], how: 'A deep breath in, the throat closed while the pressure builds, then a sudden opening. The squeeze is strongest in the central airways, so a cough clears mucus that has already reached them; too much coughing tires the person.', epp: (v) => 0.3 + 4.0 * (1 - v) },
  };
  const MUCUS: Record<string, { s: number; word: string }> = { small: { s: 5.4, word: 'smaller airways of the right lower lobe' }, segmental: { s: 4.6, word: 'segmental bronchus of the right lower lobe' }, central: { s: 1.6, word: 'right main bronchus (a central airway)' } };
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1));
  function acbtAt(part: (typeof ACBT)[string], t: number) {
    const dur = part.segs[part.segs.length - 1][1];
    const tt = clamp(t, 0, dur);
    let v = part.segs[0][2], kind: Seg[4] = part.segs[0][4], sMax = -1, forcedDone = false;
    for (const [t0, t1, v0, v1, k] of part.segs) {
      if (tt < t0) break;
      const x = (Math.min(tt, t1) - t0) / Math.max(1e-6, t1 - t0);
      if (k === 'tidal') v = v0 + (v1 - v0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * x * 2));
      else if (k === 'forced') v = v1 + (v0 - v1) * Math.pow(1 - x, 2);
      else v = v0 + (v1 - v0) * ease(x);
      kind = k;
      if (k === 'forced') { sMax = part.epp(v); if (tt >= t1) forcedDone = true; }
    }
    return { v, kind, sMax, forcedDone, dur, inForced: kind === 'forced' && !forcedDone };
  }
  function acbt(r: Readout[], show: boolean) {
    const key = ACBT[String(values.part)] ? String(values.part) : 'low';
    const P = ACBT[key];
    const M = MUCUS[String(values.mucus)] ?? MUCUS.small;
    const dur = P.segs[P.segs.length - 1][1];
    const t = tAnim !== undefined ? tAnim % (dur + 1) : (clamp(num('time', 60), 0, 100) / 100) * dur;
    const S = acbtAt(P, t);
    standUp();
    const f = S.v >= 0.37 ? (S.v - 0.37) / 0.63 : ((S.v - 0.37) / 0.37) * 0.4;
    setRibs(f);
    const D = setDome(0.055 * clamp(f, -0.4, 1));
    names[6].set(D.at(V(dome.position.x, D.top, dome.position.z + 0.02)), 'Diaphragm (drawn simply)', true);
    if (airPath.length < 7) { r.push({ label: 'Note', value: 'The airway meshes did not load, so the airway cannot be drawn.' }); return; }
    // the airway, coloured by the equal pressure point during a forced breath out
    const forced = S.inForced;
    const sE = forced ? clamp(S.sMax, 0.3, 5.95) : -1;
    if (forced) { setTube(tubes[0], 0, sE, 0.0032, tubeMats.squeeze); setTube(tubes[1], sE, 6, 0.0022, tubeMats.up); }
    else { setTube(tubes[0], 0, 6, 0.0022, tubeMats.quiet); tubes[1].visible = false; }
    names[0].set(airPoint(0.4), 'Trachea', true);
    names[1].set(airPoint(1.55), 'Right main bronchus', true);
    names[2].set(airPoint(3.5), 'Right lower lobe bronchus', true);
    names[3].set(airPoint(4.6), 'Segmental bronchus (posterior basal, right lower lobe)', true);
    names[4].set(airPoint(5.7), 'Smaller airways (drawn simply)', true);
    if (forced) pts[0].set(airPoint(sE), `Equal pressure point: ${AIR_WORD(sE).replace(/^in the /, '')}`, true);
    // the mucus moves toward the mouth once the squeezed part of the airway (mouth side of the point) has reached it
    let sM = M.s, moved = 0;
    if (S.sMax >= 0) { moved = clamp((S.sMax - M.s + 0.15) / 0.6, 0, 1); sM = M.s - 1.5 * moved; }
    if (S.kind === 'hold' && key === 'tee') sM = M.s - 0.12;
    mucus.visible = true;
    mucus.position.copy(airPoint(sM));
    pts[1].set(airPoint(sM), moved > 0.05 ? 'Mucus: moving toward the mouth' : 'Mucus', true);
    if (forced || S.kind === 'out') arrows.ab.set(wp(rig.skull).add(V(0, -0.075, 0.1)), V(0, -0.01, forced ? 0.09 : 0.04), forced ? 'Air out: fast' : 'Air out: gentle', true);
    if (S.kind === 'in') arrows.ab.set(wp(rig.skull).add(V(0, -0.075, 0.19)), V(0, 0, -0.07), 'Air in', true);
    tags.a.set(airPoint(0).add(V(0, 0.09, 0.05)), P.name, true);
    const now = S.kind === 'tidal' ? 'Quiet breaths of a normal size' : S.kind === 'in' ? 'Breathing in' : S.kind === 'hold' ? 'Holding the breath in for a moment' : S.kind === 'shut' ? 'Throat closed: pressure builds in the chest' : S.kind === 'forced' ? (key === 'cough' ? 'Coughing out' : 'Huffing out through an open mouth and throat') : 'Breathing out gently';
    const curve = { title: 'Lung volume during this part', x: 'time (s)', y: '% of vital capacity', xMin: 0, xMax: dur, yMin: 0, yMax: 100,
      series: [{ label: 'Lung volume', color: '#0ea5e9', points: Array.from({ length: 61 }, (_, i) => { const tt = (dur * i) / 60; return [tt, Math.round(acbtAt(P, tt).v * 100)] as [number, number]; }) }],
      at: [Math.min(t, dur), Math.round(S.v * 100)] as [number, number] };
    r.push({ label: 'Part of the cycle', value: P.name });
    r.push({ label: 'Now', value: now });
    r.push({ label: 'Lung volume', value: `${Math.round(S.v * 100)}% of the vital capacity (above the air that always stays in, the residual volume)`, curve });
    r.push({ label: 'Equal pressure point', value: !forced && S.sMax >= 0 ? `The forced breath is over; at its end the point had reached ${AIR_WORD(S.sMax).replace(/^in /, '')}. It is shown only while the air is being forced out.` : forced ? `${AIR_WORD(sE).charAt(0).toUpperCase()}${AIR_WORD(sE).slice(1)}. Mouth side of it (orange): the airway is squeezed and the air is fast, which drags mucus along. Lung side (blue): wider airway, slower air. As the lungs empty, the point moves out toward the smaller airways.` : 'Not now: in quiet or relaxed breathing the pressure inside the airways stays above the pressure around them, so nothing is squeezed. The point appears only in a forced breath out (a huff or a cough).' });
    r.push({ label: 'Mucus', value: show ? `Placed in the ${M.word}. ${S.sMax < 0 ? (key === 'tee' ? 'Deep breaths do not move it on their own; they get air in behind it, ready for the huff.' : 'No forced breath yet, so it has not moved.') : moved > 0.95 ? 'This forced breath reached it: it has been moved up toward the larger airways.' : moved > 0.05 ? 'The squeezed part of the airway is reaching it: it is starting to move.' : `This forced breath does not reach it: the equal pressure point only got as far as ${AIR_WORD(S.sMax).replace(/^in /, '')}.`}` : 'Reveal to see' });
    r.push({ label: 'How to do it', value: P.how });
    r.push({ label: 'The cycle', value: 'Breathing control, then 3 or 4 deep breaths, then 1 or 2 huffs, each followed by breathing control; repeat until the chest feels clear. It can be done sitting or in a drainage position (the postural drainage view).' });
    r.push({ label: 'Take care', value: 'Avoid excessive coughing: it tires the person and makes the technique less effective. If deep breathing makes the person light-headed, fewer deep breaths and back to breathing control. Do not huff over and over: it can tighten the chest.' });
    r.push({ label: 'Teaching values', value: 'The lung volumes of each part and the place of the equal pressure point for each volume are teaching values; the airway is the real atlas trachea and right bronchial tree, and the smaller airways beyond the segmental bronchus are drawn simply. Shown standing; usually done sitting or in a drainage position.' });
  }
  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    const tt = tAnim ?? 0;
    const f = tAnim !== undefined ? breathAt(tAnim) : clamp(num('breath', 100), -40, 100) / 100;
    if (mode === 'diaphragm') diaphragm(r, show, f);
    else if (mode === 'volumes') volumes(r, show, tAnim !== undefined ? tAnim / 14 : clamp(num('time', 52), 0, 100) / 100);
    else if (mode === 'expansion') expansion(r, show, f);
    else if (mode === 'exercises') exercises(r, show, tt);
    else if (mode === 'positions') positions(r, show, tt);
    else if (mode === 'acbt') acbt(r, show);
    else ribs1(r, show, f);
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
