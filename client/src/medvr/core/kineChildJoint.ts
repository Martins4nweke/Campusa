// Children's hip and foot conditions on real bones (stage 76).
//   mode 'hip'   Perthes disease and slipped capital femoral epiphysis on the limb model (Z-Anatomy hip bone and femur;
//                origin = centre of the femoral head). The head is cut at a growth plate (physis) placed across the
//                neck near the head (a plane on the real bone). Perthes: the head (epiphysis) loses its blood supply,
//                softens and flattens through four stages and remodels; the height of its lateral third (the lateral
//                pillar) is measured as it changes. SCFE: the head stays in the socket and the neck and shaft slip
//                forward, up and into external rotation; Klein's line (along the top of the neck, seen from the front)
//                and how much of the head lies beyond it are measured on the posed bones.
//   mode 'club'  clubfoot (congenital talipes equinovarus) on the foot model (Z-Anatomy lower leg and right foot): the
//                four parts of the deformity (cavus, adductus, varus, equinus) put on the real chain of joints (ankle,
//                subtalar, midtarsal), then the Ponseti steps in their order: cavus first (forefoot lifted into line),
//                then the foot abducted under the talus about the talar head (varus corrects with it), the Achilles
//                tenotomy and final cast, then boots and bar. The ankle angle, forefoot adduction and heel tilt are
//                measured on the posed bones.
// Teaching values (said on screen): the physis plane, the amount of flattening for each lateral pillar group, the slip
// direction and the external rotation that comes with it, the sizes of the four deformities and of each correction.
// An infant's or child's bones are largely cartilage: these are adult bones (said on screen).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, V3, forceArrow, loadJoint, sm, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis.clone().normalize(), a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

/** Ponseti steps: [label, cavus, adductus (+ toward the midline), varus (+ heel turned in), equinus (+ toes down)] in degrees */
export const PONSETI: [string, number, number, number, number][] = [
  ['Untreated clubfoot: cavus, adductus, varus and equinus', 20, 35, 30, 40],
  ['First cast: the first metatarsal lifted (forefoot supinated) to correct the cavus', 0, 35, 30, 40],
  ['Casts 2 to 4: the foot abducted under the talus, the thumb on the outer side of the talar head', 0, 0, 12, 32],
  ['Last abduction cast: the foot about 60–70° out; the heel varus has corrected with it', 0, -35, -5, 28],
  ['Achilles tenotomy and the final cast: the ankle brought up to about 15° dorsiflexion', 0, -35, -5, -15],
  ['Boots and bar: feet held about 70° out, 23 hours a day for 3 months, then at night and naps for years', 0, -35, -5, -10],
];

export async function buildChildJoint(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'hip');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const arrows = [0, 1, 2].map((i) => forceArrow(['#dc2626', '#2563eb', '#16a34a'][i], 0.0025));
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  const tags = [0, 1].map((i) => tag(['#334155', '#dc2626'][i]));
  for (const t of tags) { add(t.object); labels.push(t.object); }
  const names = Array.from({ length: 9 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const meas = Array.from({ length: 3 }, (_, i) => measureLine(['#dc2626', '#0d9488', '#7c3aed'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const arcs = [0, 1].map((i) => angleArc(['#0d9488', '#7c3aed'][i]));
  for (const a of arcs) { add(a.object, a.label); labels.push(a.label); }
  const pts = Array.from({ length: 3 }, () => pointMark('#7c3aed', 0.0025));
  for (const p of pts) { add(p.object, p.label); labels.push(p.label); }

  let values: PlayValues = { mode, cond: 'scfe', amount: 50, pillar: 'B', flex: 0, step: 0, ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const str = (k: string, d: string) => String(values[k] ?? d);
  const hideAll = () => {
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const t of tags) t.set(V(), '', false);
    for (const t of names) t.set(V(), '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const a of arcs) a.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    for (const p of pts) p.set(V(), '', false);
  };
  const worldVerts = (m: THREE.Mesh) => {
    m.updateMatrix();
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i++) o.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrix));
    return o;
  };

  let update: () => void = () => undefined;

  if (mode === 'hip') {
    const { parts, info } = await loadJoint(base, 'limb');
    const pelvisG = new THREE.Group(), femurG = new THREE.Group(), epiG = new THREE.Group();
    femurG.matrixAutoUpdate = false;
    add(pelvisG, femurG, epiG);
    const n = V3(info.neck_axis).normalize();
    const shaftDown = V3(info.shaft_axis_down).normalize();
    const r: number = info.head_radius;
    const medial = V((info.medial_side_sign as number) || 1, 0, 0);
    const physC = -0.25 * r; // the growth plate: a plane across the neck at this distance along the neck axis (teaching value)
    let epi: THREE.Mesh | undefined, neckPart: THREE.Mesh | undefined;
    for (const [name, m] of parts) {
      if (name === 'hip-bone') { pelvisG.add(m); (m.material as THREE.MeshStandardMaterial).transparent = true; (m.material as THREE.MeshStandardMaterial).opacity = 0.45; (m.material as THREE.Material).userData.baseOpacity = 0.45; }
      else if (name === 'femur-head') {
        // cut the head and neck at the growth plate on the real bone
        const [neck, cap] = (() => { const [a, b] = splitAt(m, (p) => p.dot(n) > physC); return [a, b]; })();
        neckPart = neck; epi = cap;
        femurG.add(neck);
        epiG.add(cap);
      } else if (name === 'femur' || name === 'femur-low') femurG.add(m);
    }
    function splitAt(m: THREE.Mesh, cap: (p: THREE.Vector3) => boolean): [THREE.Mesh, THREE.Mesh] {
      m.updateMatrix();
      const src = m.geometry, pa = src.getAttribute('position');
      const arr = new Float32Array(pa.count * 3);
      const v = V();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa as THREE.BufferAttribute, i).applyMatrix4(m.matrix); arr.set([v.x, v.y, v.z], i * 3); }
      const index = src.index ? Array.from(src.index.array) : Array.from({ length: pa.count }, (_, i) => i);
      const a: number[] = [], b: number[] = [];
      const c = V();
      for (let i = 0; i < index.length; i += 3) {
        c.set(0, 0, 0);
        for (let k = 0; k < 3; k++) c.add(V(arr[index[i + k] * 3], arr[index[i + k] * 3 + 1], arr[index[i + k] * 3 + 2]));
        c.multiplyScalar(1 / 3);
        (cap(c) ? b : a).push(index[i], index[i + 1], index[i + 2]);
      }
      const make = (ix: number[], own: boolean) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(own ? arr.slice() : arr, 3));
        g.setIndex(ix);
        g.computeVertexNormals();
        const mm = new THREE.Mesh(g, (m.material as THREE.Material).clone());
        mm.name = m.name;
        return mm;
      };
      return [make(a, false), make(b, true)];
    }
    const epiPos = epi ? (epi.geometry.getAttribute('position') as THREE.BufferAttribute) : undefined;
    const epiRest = epiPos ? Float32Array.from(epiPos.array as Float32Array) : new Float32Array();
    const epiIdx = epi?.geometry.index ? new Set(Array.from(epi.geometry.index.array)) : new Set<number>();
    const capIdx = [...epiIdx];
    // the weight-bearing dome: up and a little lateral
    const lateral = medial.clone().multiplyScalar(-1);
    const dome = V(0, 1, 0).addScaledVector(lateral, 0.35).normalize();
    // the lateral third of the head (seen from the front): the lateral pillar
    const latPillar = () => {
      if (!epiPos) return 0;
      let top = -Infinity;
      for (const i of capIdx) { const x = epiPos.getX(i), y = epiPos.getY(i); if (x * lateral.x > r * 0.33) top = Math.max(top, y); }
      return top;
    };
    const pillar0 = latPillar();
    const pillarBase = -r * 0.2;
    // the top of the neck (Klein's line) found at rest on the femur
    const neckV = neckPart ? worldVerts(neckPart) : [];
    // Klein's line: along the superior border of the neck, parallel to the neck axis (seen from the front), touching
    // the top of the neck at its narrowest part
    const uF = new THREE.Vector2(-n.y, n.x);
    if (uF.y < 0) uF.multiplyScalar(-1);
    const sup = (t: number) => {
      const near = neckV.filter((p) => Math.abs(p.dot(n) - t) < 0.003);
      return near.length ? near.reduce((b, p) => (p.x * uF.x + p.y * uF.y > b.x * uF.x + b.y * uF.y ? p : b)) : V();
    };
    const k1 = sup(-1.25 * r), k2 = k1.clone().addScaledVector(V(n.x, n.y, 0).normalize(), -0.02);
    // neck width at the growth plate
    const neckW = (() => {
      const near = neckV.filter((p) => Math.abs(p.dot(n) - physC + 0.004) < 0.003);
      let w = 0;
      for (const p of near) for (const q of near) w = Math.max(w, p.distanceTo(q));
      return w || 2 * r;
    })();
    // external rotation of the thigh: + turns the front of the knee outward
    const kneeC = V3(info.knee_centre);
    let erAx = shaftDown.clone();
    { const k2r = kneeC.clone().add(V(0, 0, 0.05)).applyMatrix4(about(V(), erAx, 0.2)); if ((k2r.x - kneeC.x) * lateral.x < 0) erAx = erAx.multiplyScalar(-1); }
    const flexAx = medial.clone(); // flexion brings the knee forward
    { const k2r = kneeC.clone().applyMatrix4(about(V(), flexAx, 0.2)); if (k2r.z < kneeC.z) flexAx.multiplyScalar(-1); }
    const slipDir = V(0, 0, 1).multiplyScalar(0.6).add(V(0, 1, 0).multiplyScalar(0.75));
    slipDir.addScaledVector(n, -slipDir.dot(n)).normalize();

    update = () => {
      hideAll();
      const show = values.hideAnswer !== true;
      const cond = str('cond', 'scfe');
      const amt = tAnim !== undefined ? sm(0, 0.8, fract(tAnim / 8)) : clamp(num('amount', 50), 0, 100) / 100;
      const flex = clamp(num('flex', 0), 0, 90);
      const rr: Readout[] = [];
      // Perthes: flatten the dome of the head (and widen it in the late stages)
      const pillarGroup = str('pillar', 'B');
      const maxFlat = pillarGroup === 'A' ? 0.12 : pillarGroup === 'B' ? 0.4 : 0.7;
      const stage = amt < 0.25 ? 0 : amt < 0.5 ? 1 : amt < 0.8 ? 2 : 3;
      const flat = cond === 'perthes' ? maxFlat * (amt < 0.25 ? 0.1 * amt / 0.25 : amt < 0.5 ? lerp(0.1, 1, (amt - 0.25) / 0.25) : amt < 0.8 ? lerp(1, 0.85, (amt - 0.5) / 0.3) : 0.85) : 0;
      const widen = cond === 'perthes' ? (amt > 0.5 ? 0.12 * maxFlat * sm(0.5, 1, amt) / 0.7 : 0) : 0;
      if (epiPos) {
        const v = V();
        for (const i of capIdx) {
          v.set(epiRest[i * 3], epiRest[i * 3 + 1], epiRest[i * 3 + 2]);
          const h = v.dot(dome);
          if (h > pillarBase) v.addScaledVector(dome, -(h - pillarBase) * flat);
          const radial = v.clone().addScaledVector(n, -v.dot(n));
          v.addScaledVector(radial, widen);
          epiPos.setXYZ(i, v.x, v.y, v.z);
        }
        epiPos.needsUpdate = true;
        epi!.geometry.computeVertexNormals();
        const col = cond !== 'perthes' ? 0xe9dfc9 : [0xffffff, 0x9ca3af, 0xd6d3d1, 0xe9dfc9][stage];
        (epi!.material as THREE.MeshStandardMaterial).color.set(col);
      }
      // SCFE: the neck and shaft move forward, up and into external rotation; the head stays in the socket
      const slip = cond === 'scfe' ? amt : 0;
      const er = 30 * slip + (cond === 'scfe' ? flex * 0.6 * slip : 0); // with a slip, flexing the hip turns it out (teaching value)
      const shift = slipDir.clone().multiplyScalar(slip * 0.55 * neckW);
      const m = new THREE.Matrix4().makeTranslation(shift.x, shift.y, shift.z).multiply(about(V(), flexAx, flex * D2R)).multiply(about(V(), erAx, er * D2R));
      femurG.matrix.copy(m);
      femurG.matrixWorldNeedsUpdate = true;
      root.updateMatrixWorld(true);
      // Klein's line (front view: x and y)
      const K1 = k1.clone().applyMatrix4(m), K2 = k2.clone().applyMatrix4(m);
      const dir2 = new THREE.Vector2(K1.x - K2.x, K1.y - K2.y).normalize();
      const nrm = new THREE.Vector2(-dir2.y, dir2.x); // points up for a neck pointing medially and up
      if (nrm.y < 0) nrm.multiplyScalar(-1);
      let beyond = -Infinity;
      if (epiPos) for (const i of capIdx) { const d = (epiPos.getX(i) - K1.x) * nrm.x + (epiPos.getY(i) - K1.y) * nrm.y; beyond = Math.max(beyond, d); }
      const ext = V(K1.x + dir2.x * 0.03, K1.y + dir2.y * 0.03, K1.z);
      const st = V(K2.x - dir2.x * 0.03, K2.y - dir2.y * 0.03, K2.z);
      const kleinOn = cond === 'scfe' || cond === 'normal';
      meas[0].set(st, ext, show ? `Klein's line: ${beyond > 0.0005 ? `${(beyond * 1000).toFixed(0)} mm of the head above it` : 'misses the head'}` : "Klein's line (along the top of the neck)", kleinOn);
      // Perthes: the lateral pillar
      const pil = latPillar();
      const pilPct = ((pil - pillarBase) / Math.max(1e-6, pillar0 - pillarBase)) * 100;
      const pilX = lateral.x * r * 0.6;
      if (cond === 'perthes') meas[1].set(V(pilX, pillarBase, r * 0.9), V(pilX, pil, r * 0.9), show ? `Lateral pillar height ${Math.round(pilPct)}%` : 'Lateral pillar height', true);
      // names
      names[0].set(V(0, r * 1.3, 0).addScaledVector(lateral, r * 0.4), cond === 'perthes' ? `Femoral head (epiphysis): ${['dense (initial stage)', 'soft and breaking up (fragmentation)', 'new bone forming (reossification)', 'healed, reshaped'][stage]}` : cond === 'scfe' ? 'Femoral head (epiphysis): stays in the socket' : 'Femoral head (epiphysis)', true);
      names[1].set(V(0, 0, 0).addScaledVector(n, physC - 0.002).add(V(0, -r * 0.9, 0)).applyMatrix4(cond === 'scfe' ? new THREE.Matrix4() : m), 'Growth plate (physis): drawn as a cut', true);
      names[2].set(V(0, 0, 0).addScaledVector(n, -1.3 * r).add(V(0, -0.012, 0.01)).applyMatrix4(m), cond === 'scfe' && slip > 0.1 ? 'Femoral neck: slipped forward and up under the head' : 'Femoral neck', true);
      names[3].set(medial.clone().multiplyScalar(0.03).add(V(0, 0.05, 0)), 'Hip bone (see-through)', true);
      names[4].set(V(0, -0.11, 0.012).applyMatrix4(m), er > 3 ? `Femoral shaft: thigh turned out ${Math.round(er)}°` : 'Femoral shaft', true);
      if (cond === 'scfe' && slip > 0.02) arrows[0].set(V(0, 0, 0).addScaledVector(n, physC).add(V(0, 0, 0.015)), shift.clone().normalize().multiplyScalar(-0.025), 'The head is left behind and below the neck (posterior and inferior slip)', show);
      // readouts
      if (cond === 'perthes') {
        rr.push({ label: 'Condition', value: 'Perthes (Legg-Calvé-Perthes) disease: the blood supply to the femoral head is lost; the bone dies, softens, is replaced and remodels over about 2 to 4 years' });
        rr.push({ label: 'Stage (Waldenström)', value: ['Initial: the head is dense; may be a painless limp', 'Fragmentation: the head softens and flattens', 'Reossification: new bone fills in', 'Healed: the final shape (may be wide and flat)'][stage] });
        rr.push({ label: 'Lateral pillar height (measured on the deformed head)', value: show ? `${Math.round(pilPct)}% of the starting height: Herring group ${pilPct > 75 ? 'A (over 75%)' : pilPct >= 50 ? 'B (50–75%)' : 'C (under 50%)'}` : 'Answer hidden until the reveal', tone: show ? (pilPct > 75 ? 'ok' : pilPct >= 50 ? 'warn' : 'bad') : undefined, bar: { share: clamp(pilPct / 100, 0, 1), color: '#0d9488' } });
        rr.push({ label: 'Who', value: 'Mostly boys (about 4 to 5 boys for each girl) aged about 4 to 8 years; usually one hip' });
        rr.push({ label: 'Warning signs', value: 'A limp, pain in the groin, thigh or knee, loss of hip abduction and internal rotation' });
        rr.push({ label: 'Outlook', value: 'Better under about 6 years and with more of the lateral pillar kept; treatment aims to keep the head round and inside the socket' });
      } else if (cond === 'scfe') {
        const pctW = slip * 55;
        rr.push({ label: 'Condition', value: 'Slipped capital femoral epiphysis: the neck slips forward and up through the growth plate while the head stays in the socket (seen as the head slipping back and down)' });
        rr.push({ label: 'Slip', value: `About ${Math.round(pctW)}% of the neck width (teaching scale)` });
        rr.push({ label: "Klein's line (front view, measured on the posed bones)", value: show ? (beyond > 0.0005 ? `${(beyond * 1000).toFixed(1)} mm of the head lies above the line` : 'The line misses the head: abnormal') : 'Answer hidden until the reveal', tone: show ? (beyond < 0.002 ? 'bad' : beyond < 0.005 ? 'warn' : 'ok') : undefined });
        rr.push({ label: 'Thigh turned out (external rotation)', value: `${Math.round(er)}°${flex > 0 && slip > 0.05 ? ' (more as the hip is flexed: the Drehmann sign)' : ''}` });
        rr.push({ label: 'Who', value: 'Adolescents in the growth spurt, about 10 to 16 years (boys more often), most of all with obesity; up to a third of slips happen on the other side too' });
        rr.push({ label: 'Warning signs', value: 'A limp and pain in the hip, groin, thigh or only the knee (pain referred along the obturator nerve): a teenager with knee pain and a normal knee needs the hip examined. Stop weight bearing and refer urgently: a further slip can cut off the head\'s blood supply' });
      } else {
        rr.push({ label: 'Hip', value: 'A typical hip: Klein\'s line along the top of the neck crosses part of the head' });
        rr.push({ label: "Klein's line (front view, measured)", value: show ? `${(beyond * 1000).toFixed(1)} mm of the head lies above the line` : 'Answer hidden until the reveal' });
      }
      rr.push({ label: 'Model', value: 'Adult bones (a child\'s head and growth plate are partly cartilage); the growth plate plane, the slip direction, the turn-out and the flattening are teaching values; Klein\'s line, the lateral pillar and the angles are measured on the bones' });
      out = rr;
    };
  } else {
    // ================= clubfoot =================
    const { parts, info } = await loadJoint(base, 'foot');
    const MID = new Set(['navicular', 'cuboid', 'cuneiform-m', 'cuneiform-i', 'cuneiform-l']);
    const legG = new THREE.Group(), talusG = new THREE.Group(), rearG = new THREE.Group(), foreG = new THREE.Group(), whole = new THREE.Group();
    for (const g of [talusG, rearG, foreG]) g.matrixAutoUpdate = false;
    whole.add(legG, talusG, rearG, foreG);
    add(whole);
    for (const [name, m] of parts) {
      if (name === 'tibia' || name === 'fibula') legG.add(m);
      else if (name === 'talus') talusG.add(m);
      else if (name === 'calcaneus') rearG.add(m);
      else if (MID.has(name) || /^(mt|pp|mp|dp)\d/.test(name)) foreG.add(m);
      else rearG.add(m);
    }
    const ankleAx0 = V3(info.ankle_axis).normalize();
    const stAx0 = V3(info.subtalar_axis).normalize(), stPt = V3(info.subtalar_point);
    const tHead = V3(info.talar_head), cc = V3(info.cc_joint), mtHead = V3(info.mt1_head_centre);
    const ground: number = info.ground_y;
    const up = V(0, 1, 0), medial = V(1, 0, 0);
    const signed = (axis: THREE.Vector3, pt: THREE.Vector3, pivot: THREE.Vector3, want: THREE.Vector3) => {
      const moved = pt.clone().applyMatrix4(about(pivot, axis, 0.05)).sub(pt);
      return moved.dot(want) >= 0 ? axis.clone() : axis.clone().multiplyScalar(-1);
    };
    const pfAx = signed(ankleAx0, mtHead, V(), up.clone().multiplyScalar(-1)); // + points the toes down (equinus)
    const invAx = medial.clone().applyAxisAngle(stAx0, 0.05).y > 0 ? stAx0.clone() : stAx0.clone().multiplyScalar(-1); // + inverts
    const addAx = signed(up, mtHead, tHead, medial); // + swings the forefoot toward the midline about the talar head
    const midAx0 = tHead.clone().sub(cc).normalize();
    const cavAx = signed(midAx0, mtHead, cc, up.clone().multiplyScalar(-1)); // + drops the forefoot (cavus)
    // measuring points (rest)
    let heelP = V();
    for (const [name, m] of parts) if (name === 'calcaneus') { const v = worldVerts(m); heelP = v.reduce((b, p) => (p.z < b.z ? p : b), v[0]); }
    let mt2 = mtHead.clone();
    for (const [name, m] of parts) if (name === 'mt2') { const v = worldVerts(m); mt2 = v.reduce((b, p) => (p.z > b.z ? p : b), v[0]); }
    const footDir0 = mt2.clone().sub(heelP);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.25, 12), mat(0x64748b));
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.2), mat(0x93c5fd, { transparent: true, opacity: 0.35, depthWrite: false }));
    (shoe.material as THREE.Material).userData.baseOpacity = 0.35;
    const cast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.16, 20, 1, true), mat(0xf8fafc, { transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    (cast.material as THREE.Material).userData.baseOpacity = 0.22;
    add(bar, shoe, cast);

    update = () => {
      hideAll();
      const show = values.hideAnswer !== true;
      const sv = tAnim !== undefined ? clamp(fract(tAnim / 12) * 6.4, 0, 5) : clamp(num('step', 0), 0, 5);
      const i0 = Math.floor(Math.min(4.999, sv)), f = sm(0, 1, sv - i0);
      const A = PONSETI[i0], B = PONSETI[Math.min(5, i0 + 1)];
      const cav = lerp(A[1], B[1], f), add_ = lerp(A[2], B[2], f), varus = lerp(A[3], B[3], f), eq = lerp(A[4], B[4], f);
      const step = Math.round(sv);
      const mTal = about(V(), pfAx, eq * D2R);
      const mRear = mTal.clone().multiply(about(stPt, invAx, varus * D2R));
      const mFore = mRear.clone().multiply(about(tHead, addAx, add_ * D2R)).multiply(about(cc, cavAx, cav * D2R));
      const turn = sv > 4.5 ? sm(4.5, 5, sv) * 35 : 0; // in boots and bar the whole leg is turned out from the hip
      whole.rotation.y = -turn * D2R;
      talusG.matrix.copy(mTal); rearG.matrix.copy(mRear); foreG.matrix.copy(mFore);
      for (const g of [talusG, rearG, foreG]) g.matrixWorldNeedsUpdate = true;
      root.updateMatrixWorld(true);
      // measured
      const heel = heelP.clone().applyMatrix4(mRear);
      const rot = (m: THREE.Matrix4) => new THREE.Matrix4().extractRotation(m);
      // the ankle: the talus in the mortise (a talar line from the back to the head, against rest)
      const tl0 = tHead.clone().sub(V(0, 0, -0.02)).normalize();
      const tl1 = tl0.clone().applyMatrix4(rot(mTal));
      const ankleDeg = (Math.atan2(-tl1.y, tl1.z) - Math.atan2(-tl0.y, tl0.z)) / D2R; // + toes down
      // the forefoot against the heel (calcaneus frame), seen from above
      const relF = new THREE.Matrix4().copy(mRear).invert().multiply(mFore);
      const fd = mt2.clone().applyMatrix4(relF).sub(heelP);
      const addDeg = (Math.atan2(fd.x, fd.z) - Math.atan2(footDir0.x, footDir0.z)) / D2R; // + toward the midline
      // the heel against the talus, seen from behind
      const relR = new THREE.Matrix4().copy(mTal).invert().multiply(mRear);
      const hx = medial.clone().applyMatrix4(rot(relR));
      const heelTilt = Math.atan2(hx.y, hx.x) / D2R; // + heel turned in (medial side up)
      // drawings
      const tl = tHead.clone().add(V(-0.014, 0, 0)).applyMatrix4(mTal);
      if (step >= 2 && step <= 3) {
        pts[0].set(tl, "Thumb: counter-pressure on the outer side of the talar head (the pivot)", true);
        arrows[1].set(tl.clone().add(V(-0.03, 0, 0)), V(0.025, 0, 0), 'Counter-pressure on the talar head', show);
        const fh = mtHead.clone().applyMatrix4(mFore);
        arrows[0].set(fh.clone().add(V(0.035, 0, 0)), V(-0.03, 0, 0), 'Forefoot pushed outward (abducted) in supination', show);
      }
      if (step === 1 || (sv > 0.3 && sv < 1.5)) {
        const fh = mtHead.clone().applyMatrix4(mFore);
        arrows[2].set(fh.clone().add(V(0, -0.035, 0)), V(0, 0.028, 0), 'First metatarsal lifted (forefoot supinated)', show);
      }
      cast.visible = sv >= 0.5 && sv < 4.6;
      if (cast.visible) { const c = V(0, 0.02, 0.02).applyMatrix4(mTal); cast.position.copy(c); cast.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 1, 0)); }
      bar.visible = shoe.visible = sv >= 4.6;
      if (bar.visible) {
        const c = V(0, ground - 0.012, 0.02).applyMatrix4(mFore).applyAxisAngle(V(0, 1, 0), -turn * D2R);
        shoe.position.copy(V(0, ground + 0.012, 0.03).applyMatrix4(mFore).applyAxisAngle(V(0, 1, 0), -turn * D2R));
        shoe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeRotationY(-turn * D2R).multiply(rot(mFore)));
        shoe.scale.set(0.8, 0.6, 0.9);
        bar.scale.y = 0.5;
        bar.position.copy(c.clone().add(V(0.06, 0, 0)));
        bar.rotation.set(0, 0, Math.PI / 2);
      }
      const ach = V(0, 0.06, -0.035);
      names[0].set(ach, step >= 4 ? 'Achilles tendon: cut (tenotomy) and healing longer (not drawn)' : 'Achilles tendon (tight; not drawn)', true);
      names[1].set(tHead.clone().add(V(0.012, 0.012, 0)).applyMatrix4(mTal), 'Talus: its head is the pivot', true);
      names[7].set(V(0.0, 0.025, -0.01).applyMatrix4(mTal), 'Ankle joint (talus in the mortise)', true);
      names[2].set(heel.clone().add(V(0, -0.01, -0.01)), 'Calcaneus (heel)', true);
      names[3].set(mtHead.clone().applyMatrix4(mFore).add(V(0.015, 0, 0)), 'First metatarsal', true);
      names[4].set(V3(info.navicular_tuberosity).applyMatrix4(mFore), 'Navicular (sits on the inner side of the talar head in clubfoot)', true);
      names[5].set(V(0.005, 0.09, 0), 'Tibia and fibula', true);
      if (cast.visible) names[6].set(cast.position.clone().add(V(0.05, 0.05, 0)), 'Plaster cast, changed weekly (drawing)', true);
      if (bar.visible) names[6].set(bar.position.clone().add(V(0.03, 0, 0)), 'Boots and bar (drawing)', true);
      names[8].set(V(-0.01, -0.045, 0.16).applyMatrix4(mFore), 'Toes', true);
      const rr: Readout[] = [];
      rr.push({ label: 'Step', value: PONSETI[step][0] });
      rr.push({ label: 'Ankle (measured: the talus in the ankle mortise)', value: show ? `${Math.abs(ankleDeg).toFixed(0)}° ${ankleDeg > 0.5 ? 'pointing down (equinus)' : ankleDeg < -0.5 ? 'dorsiflexion' : 'neutral'}` : 'Answer hidden until the reveal', tone: show ? (ankleDeg > 10 ? 'bad' : undefined) : undefined });
      rr.push({ label: 'Forefoot against the heel (measured from above)', value: show ? `${Math.abs(addDeg).toFixed(0)}° ${addDeg > 0.5 ? 'toward the midline (adductus)' : addDeg < -0.5 ? 'outward (abduction)' : 'straight'}` : 'Answer hidden until the reveal' });
      rr.push({ label: 'Heel under the talus (measured: tilt of the calcaneus seen from behind)', value: show ? `${Math.abs(heelTilt).toFixed(0)}° ${heelTilt > 0.5 ? 'turned in (varus)' : heelTilt < -0.5 ? 'turned out (valgus)' : 'straight'}` : 'Answer hidden until the reveal' });
      if (turn > 1) rr.push({ label: 'Whole leg turned out at the hip in the boots and bar', value: `${Math.round(turn)}° here, so the foot sits about 70° out on the bar` });
      rr.push({ label: 'Set on the model (degrees)', value: `cavus ${cav.toFixed(0)}, adductus ${add_.toFixed(0)}, varus ${varus.toFixed(0)}, equinus ${eq.toFixed(0)}` });
      rr.push({ label: 'The order matters', value: 'Cavus first by lifting the first metatarsal; then abduction about the talar head with the thumb on its outer side, never pronating the foot or pushing on the heel: the heel varus corrects as the foot swings out; the ankle equinus last, usually with an Achilles tenotomy (in most babies) and a final cast for 3 weeks' });
      rr.push({ label: 'Keeping the correction', value: 'Boots on a bar 23 hours a day for 3 months, then at night and naps for several years; not wearing it is the main cause of relapse' });
      rr.push({ label: 'Model', value: 'Adult bones (a baby\'s foot is largely cartilage); the sizes of the four deformities and of each correction are teaching values; the angles are measured on the posed bones' });
      out = rr;
    };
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
