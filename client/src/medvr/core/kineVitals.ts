// Reflexes and pulses (stage 103), on the real right limbs, neck and head from the atlas (Z-Anatomy: bones, muscles, arteries, skin surface).
//   mode 'reflex'   the five tendon reflexes (biceps, brachioradialis, triceps, patellar, ankle): the place the hammer strikes, the nerve and root,
//                   the grade (0 to 4+) drawn as the size of the response, reinforcement. The picture shows the limb in the standing atlas pose; the
//                   test is done with the joint bent and the limb supported (said on screen). The response is an arrow, not a moved limb.
//   mode 'plantar'  three signs of an upper motor neuron lesion: the plantar response (Babinski), Hoffmann's sign and ankle clonus. Normal or
//                   upper motor neuron response. The foot beats at the ankle in clonus (the real foot bones are turned about the ankle).
//   mode 'pulse'    where to feel a pulse: carotid, temporal, brachial, radial, femoral, popliteal, posterior tibial and dorsalis pedis, on the real
//                   artery, with the two finger pads and how to feel it. The site is the artery's centre at a place worked out from its own mesh
//                   and bony landmarks, so it is approximate.
// Grades, normal rates and the sign descriptions are teaching conventions, said on screen. The atlas is one body.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

type Mesh = THREE.Mesh;
type Landmark = { name: string; at: [number, number, number]; side?: string };
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

const COL = { bone: 0xe5e0d2, muscle: 0xb4534a, skin: 0xf1c9a5, tendon: 0xf59e0b, artery: 0xdc2626, other: 0xf87171, hand: 0xf59e0b, hammer: 0x475569, resp: 0x16a34a, path: 0x2563eb, bad: 0xdc2626, finger: 0xfbbf24 };

type RegionId = 'upper-limb' | 'lower-limb' | 'head-neck';

// ---------------------------------------------------------------------------------------------------------------- reflexes
export const REFLEXES: Record<string, { label: string; region: 'upper-limb' | 'lower-limb'; nerve: string; root: string; how: string; response: string; site: string }> = {
  biceps: { label: 'Biceps reflex', region: 'upper-limb', nerve: 'Musculocutaneous nerve', root: 'C5–C6', site: 'The biceps tendon in the crook of the elbow (the examiner\'s thumb rests on it and the hammer strikes the thumb)', how: 'Elbow bent about 90°, forearm resting on the examiner\'s forearm or the person\'s lap, muscles relaxed', response: 'The elbow flexes and the biceps twitches' },
  brachioradialis: { label: 'Brachioradialis (supinator) reflex', region: 'upper-limb', nerve: 'Radial nerve', root: 'C5–C6', site: 'The lower end of the radius on the thumb side, a few centimetres above the wrist', how: 'Forearm resting on the lap, halfway between pronation and supination, wrist relaxed', response: 'The forearm flexes a little and may turn toward supination' },
  triceps: { label: 'Triceps reflex', region: 'upper-limb', nerve: 'Radial nerve', root: 'C7–C8', site: 'The triceps tendon just above the olecranon', how: 'Arm supported with the elbow bent about 90° and the forearm hanging', response: 'The elbow extends and the triceps twitches' },
  patellar: { label: 'Patellar (knee jerk)', region: 'lower-limb', nerve: 'Femoral nerve', root: 'L3–L4', site: 'The patellar tendon, between the lower edge of the patella and the tibial tuberosity', how: 'Sitting with the legs hanging, or lying with the knee supported and slightly bent', response: 'The knee extends and the quadriceps twitches' },
  ankle: { label: 'Ankle (Achilles) reflex', region: 'lower-limb', nerve: 'Tibial nerve', root: 'S1–S2', site: 'The calcaneal (Achilles) tendon, a few centimetres above the heel', how: 'Foot gently dorsiflexed by the examiner\'s hand so the tendon is on a light stretch', response: 'The foot plantar-flexes and the calf twitches' },
};
export const REFLEX_IDS = Object.keys(REFLEXES);
export const GRADES: Record<number, { label: string; text: string }> = {
  0: { label: '0: absent', text: 'No response, even with reinforcement. Seen with a lower motor neuron lesion (a nerve, root or anterior horn problem), a neuropathy, or a problem of the muscle or tendon; occasionally in a healthy person' },
  1: { label: '1+: reduced', text: 'A small response, or one that shows only with reinforcement. May be normal in some people, or an early lower motor neuron or neuropathy sign' },
  2: { label: '2+: normal', text: 'A brisk response of ordinary size. The usual finding; both sides should match' },
  3: { label: '3+: brisk', text: 'A larger response. Can be normal in some people; with weakness, stiffness or other signs it points to an upper motor neuron lesion' },
  4: { label: '4+: very brisk, with clonus', text: 'A very large response with beats of clonus. Points to an upper motor neuron lesion (for example stroke, spinal cord injury, multiple sclerosis)' },
};

// ---------------------------------------------------------------------------------------------------------------- pulse sites
type PulseSite = { region: RegionId; mesh: RegExp; others?: RegExp; rule: { kind: 'end'; which: 'lo' | 'hi'; d: number } | { kind: 'mid' } | { kind: 'near'; lm: string; lmRegion?: RegionId }; label: string; where: string; how: string; use: string; scale: number; note?: string };
export const PULSES: Record<string, PulseSite> = {
  carotid: { region: 'head-neck', mesh: /^Right common carotid artery/, others: /carotid artery.*\(right\)|^Right common carotid/, rule: { kind: 'end', which: 'hi', d: 0.03 }, label: 'Carotid pulse', where: 'In the neck, beside the windpipe and just in front of the sternocleidomastoid, at about the level of the thyroid cartilage', how: 'Two finger pads, one side at a time and gently; never both sides together, and do not rub (it can slow the heart or reduce blood flow to the brain)', use: 'A large central pulse: checked in an emergency or when the arm and leg pulses cannot be felt', scale: 4 },
  temporal: { region: 'head-neck', mesh: /^Superficial temporal artery \(right\)/, rule: { kind: 'end', which: 'lo', d: 0.012 }, label: 'Temporal pulse', where: 'In front of the ear, just above the zygomatic arch', how: 'Two finger pads, light pressure against the bone of the temple', use: 'Used in infants and when the limbs cannot be used; also felt in giant cell arteritis assessment', scale: 6 },
  brachial: { region: 'upper-limb', mesh: /^Brachial artery/, rule: { kind: 'end', which: 'lo', d: 0.03 }, label: 'Brachial pulse', where: 'On the inner side of the arm, in the crook of the elbow, medial to the biceps tendon', how: 'Two finger pads on the inner side of the arm, the arm supported and slightly bent', use: 'The usual pulse in infants; the artery over which the blood pressure cuff stethoscope is placed', scale: 3 },
  radial: { region: 'upper-limb', mesh: /^Radial artery/, rule: { kind: 'end', which: 'lo', d: 0.03 }, label: 'Radial pulse', where: 'At the wrist on the thumb side, lateral to the flexor carpi radialis tendon', how: 'Two or three finger pads (not the thumb, which has its own pulse), the wrist relaxed', use: 'The usual place to count the rate and judge the rhythm', scale: 4 },
  femoral: { region: 'lower-limb', mesh: /^Femoral artery/, rule: { kind: 'near', lm: 'mid-inguinal' }, label: 'Femoral pulse', where: 'In the groin, below the midpoint of the inguinal ligament (halfway between the anterior superior iliac spine and the pubic symphysis)', how: 'Firm pressure with two or three finger pads, the person lying flat; explain what you are doing, as it is a private area', use: 'A large central pulse: shock, cardiac arrest, and comparison with the foot pulses', scale: 3 },
  popliteal: { region: 'lower-limb', mesh: /^Popliteal artery/, rule: { kind: 'mid' }, label: 'Popliteal pulse', where: 'Behind the knee, deep in the popliteal fossa', how: 'The knee slightly bent and relaxed; both hands round the knee and deep pressure with the fingertips behind it. It is the hardest to feel', use: 'After knee injury or surgery, and when the foot pulses are weak', scale: 3.5 },
  posteriortibial: { region: 'lower-limb', mesh: /^Posterior tibial artery/, rule: { kind: 'near', lm: 'Medial malleolus', lmRegion: 'lower-limb' }, label: 'Posterior tibial pulse', where: 'Behind and just below the medial malleolus (the inner ankle bone)', how: 'Two finger pads behind the ankle bone, the foot relaxed and slightly turned inward', use: 'Circulation to the foot: peripheral arterial disease, diabetes, swelling after a fracture', scale: 6 },
  dorsalis: { region: 'lower-limb', mesh: /^Dorsalis pedis artery/, rule: { kind: 'mid' }, label: 'Dorsalis pedis pulse', where: 'On the top of the foot, lateral to the tendon of extensor hallucis longus (the big toe tendon)', how: 'Two finger pads on the top of the foot with the foot relaxed. It is absent in a few healthy people', use: 'Circulation to the foot; compare both feet', scale: 6 },
};
export const PULSE_IDS = Object.keys(PULSES);

export async function buildVitals(base: string, headBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'reflex');
  const root = new THREE.Group();
  const view = new THREE.Group();
  const inner = new THREE.Group();
  root.add(view);
  view.add(inner);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  let tPlay0: number | undefined;
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  const names = Array.from({ length: 6 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (p: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(root.worldToLocal(inner.localToWorld(p.clone())), t, true); };
  const hideNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  const mat = (c: number, o = 1, lit = true) => (lit
    ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide }));

  // ------------------------------------------------------------------------------------------------ loading
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const dir = (r: RegionId) => (r === 'head-neck' ? headBase : base);
  const load = async (region: RegionId, file: string, re?: RegExp): Promise<Mesh[]> => {
    try {
      const g = await loader.loadAsync(`${dir(region)}/${region}/${file}.glb`);
      g.scene.updateMatrixWorld(true);
      const list: Mesh[] = [];
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (re && !re.test(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        list.push(m);
      });
      return list;
    } catch { return []; }
  };
  const loadLm = async (region: RegionId): Promise<Landmark[]> => { try { const r = await fetch(`${dir(region)}/${region}/index.json`); return ((await r.json()).landmarks || []) as Landmark[]; } catch { return []; } };
  const pts = (ms: Mesh[]) => ms.flatMap((m) => { const a = m.geometry.getAttribute('position'); const r: THREE.Vector3[] = []; for (let i = 0; i < a.count; i++) r.push(V(a.getX(i), a.getY(i), a.getZ(i))); return r; });
  const pick = (lms: Landmark[], n: string) => { const l = lms.filter((x) => x.name === n); if (!l.length) return undefined; const r = l.find((x) => x.side === 'r') ?? l.reduce((a, b) => (a.at[0] < b.at[0] ? a : b)); return V(...r.at); };
  const centroid = (ps: THREE.Vector3[]) => ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
  /** the long axis of a set of points (power iteration on the covariance), turned to point along `up` */
  const axisOf = (ps: THREE.Vector3[], up = V(0, 1, 0)) => {
    const c = centroid(ps);
    let a = V(0.3, 1, 0.2).normalize();
    for (let k = 0; k < 40; k++) { const n = V(); for (const p of ps) { const d = p.clone().sub(c); n.addScaledVector(d, d.dot(a)); } if (n.lengthSq() < 1e-14) break; a = n.normalize(); }
    if (a.dot(up) < 0) a.negate();
    return { c, a };
  };
  /** the centre of the cross-section of a set of points `d` metres in from its low or high end along an axis */
  const endPoint = (ps: THREE.Vector3[], c: THREE.Vector3, a: THREE.Vector3, which: 'lo' | 'hi', d: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of ps) { const s = p.clone().sub(c).dot(a); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    const tgt = which === 'lo' ? lo + d : hi - d;
    const sel = ps.filter((p) => Math.abs(p.clone().sub(c).dot(a) - tgt) < 0.006);
    return sel.length ? centroid(sel) : c.clone().addScaledVector(a, tgt);
  };
  const nearestTo = (ps: THREE.Vector3[], q: THREE.Vector3) => ps.reduce((best, p) => (p.distanceTo(q) < best.distanceTo(q) ? p : best), ps[0] ?? q);

  const arrow = (color: number) => {
    const g = new THREE.Group();
    const m = mat(color, 0.95, false);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), m);
    const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14), m);
    shaft.renderOrder = head.renderOrder = 12;
    g.add(shaft, head);
    g.visible = false;
    return {
      object: g,
      set(from: THREE.Vector3, d: THREE.Vector3, len: number, r = 0.0035) {
        g.visible = len > 1e-4;
        if (!g.visible) return;
        const hl = Math.min(r * 6, len * 0.55), sl = Math.max(1e-4, len - hl);
        shaft.scale.set(r, sl, r); shaft.position.set(0, sl / 2, 0);
        head.scale.set(r * 2.6, hl, r * 2.6); head.position.set(0, sl + hl / 2, 0);
        g.position.copy(from);
        g.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
      },
    };
  };
  const dot = (color: number, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat(color, 0.95, false)); m.scale.setScalar(r); m.renderOrder = 11; m.visible = false; return m; };

  /** the view: the site at the centre, enlarged, the side facing the skin toward the viewer and the structure's axis up the screen */
  const frame = (site: THREE.Vector3, axis: THREE.Vector3, skinP: THREE.Vector3[], scale: number) => {
    inner.position.copy(site).negate();
    view.scale.setScalar(scale);
    const ns = nearestTo(skinP, site);
    const o = ns.clone().sub(site); o.addScaledVector(axis, -o.dot(axis));
    if (o.length() < 1e-5) o.set(0, 0, 1);
    o.normalize();
    const perp = axis.clone().cross(o).normalize();
    view.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(perp, axis, o.clone().multiplyScalar(1)).invert());
    return { out: o, perp };
  };

  let update: () => void = () => {};
  let move: (t: number | undefined) => void = () => {};

  // ================================================================================================ reflexes
  if (mode === 'reflex') {
    const R: Record<'upper-limb' | 'lower-limb', { skin: Mesh[]; bone: Mesh[]; mus: Mesh[]; lm: Landmark[]; skinP: THREE.Vector3[] }> = {} as never;
    const parts = await Promise.all((['upper-limb', 'lower-limb'] as const).map(async (r) => [r, await load(r, 'skin'), await load(r, 'bone'), await load(r, 'muscle'), await loadLm(r)] as const));
    const everything: Mesh[] = [];
    for (const [r, skin, bone, mus, lm] of parts) { R[r] = { skin, bone, mus, lm, skinP: pts(skin) }; everything.push(...skin, ...bone, ...mus); }
    for (const m of everything) { m.visible = false; inner.add(m); }
    const hammer = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.12, 10), mat(COL.hammer, 1, false));
    const headM = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 16), mat(0x1e293b, 1, false));
    handle.rotation.z = Math.PI / 2; handle.position.x = 0.07; headM.rotation.z = Math.PI / 2; headM.position.x = 0;
    handle.renderOrder = headM.renderOrder = 12;
    hammer.add(handle, headM); hammer.visible = false; inner.add(hammer);
    const resp = arrow(COL.resp), mark = dot(COL.tendon, 0.007); inner.add(resp.object, mark);
    type G = { site: THREE.Vector3; axis: THREE.Vector3; start: THREE.Vector3; rdir: THREE.Vector3; ok: boolean; out: THREE.Vector3; perp: THREE.Vector3; mus: Mesh[] };
    const cache: Record<string, G> = {};
    const geo = (id: string): G => {
      if (cache[id]) return cache[id];
      const f = REFLEXES[id], d = R[f.region];
      let mus: Mesh[] = [], site = V(), axis = V(0, 1, 0), start = V(), rdir = V(0, 0.5, 0.85), ok = false;
      const mk = (re: RegExp) => d.mus.filter((m) => re.test(m.name));
      if (id === 'biceps') { mus = mk(/biceps brachii/); const a = axisOf(pts(mus)); axis = a.a; site = endPoint(pts(mus), a.c, a.a, 'lo', 0.012); rdir = V(0, 0.45, 0.89); ok = mus.length > 0; }
      else if (id === 'brachioradialis') { mus = mk(/^Brachioradialis/); const a = axisOf(pts(mus)); axis = a.a; site = endPoint(pts(mus), a.c, a.a, 'lo', 0.05); rdir = V(0, 0.45, 0.89); ok = mus.length > 0; }
      else if (id === 'triceps') { mus = mk(/triceps brachii/); const a = axisOf(pts(mus)); axis = a.a; site = endPoint(pts(mus), a.c, a.a, 'lo', 0.015); rdir = V(0, -0.3, -0.95); ok = mus.length > 0; }
      else if (id === 'patellar') { const tt = pick(d.lm, 'Tibial tuberosity'); if (tt) { site = tt.clone().add(V(0, 0.028, 0)); ok = true; } axis = V(0, 1, 0); mus = mk(/^Rectus femoris/); rdir = V(0, 0.3, 0.95); }
      else { mus = mk(/^Calcaneal tendon/); const ps = pts(mus); if (ps.length) { const a = axisOf(ps); axis = a.a; const cal = pick(d.lm, 'Calcaneal tuberosity') ?? ps[0]; const lo = cal.clone().sub(a.c).dot(a.a) < 0; site = endPoint(ps, a.c, a.a, lo ? 'lo' : 'hi', 0.04); ok = true; } rdir = V(0, -0.8, 0.45); }
      start = site.clone().addScaledVector(axis, -0.06).add(id === 'ankle' ? V(0, -0.02, 0.03) : V(0, 0, 0.0));
      return (cache[id] = { site, axis, start, rdir, ok, out: V(0, 0, 1), perp: V(1, 0, 0), mus });
    };
    let cur = 'biceps';
    update = () => {
      hideNames();
      const id = REFLEXES[str('reflex', 'biceps')] ? str('reflex', 'biceps') : 'biceps';
      cur = id;
      const f = REFLEXES[id], d = R[f.region], G = geo(id);
      for (const m of everything) m.visible = false;
      for (const m of d.skin) { m.visible = true; m.material = mat(COL.skin, 0.18); m.renderOrder = 1; }
      for (const m of d.bone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      for (const m of G.mus) { m.visible = true; m.material = mat(COL.muscle, 0.55); m.renderOrder = 3; }
      const fr = frame(G.site, G.axis, d.skinP, f.region === 'upper-limb' ? 3.4 : 2.8);
      G.out = fr.out; G.perp = fr.perp;
      mark.position.copy(G.site); mark.visible = true;
      name(G.site.clone().addScaledVector(fr.perp, 0.02), f.label.replace(/ \(.*\)/, '') + ': strike here');
      const grade = clamp(Math.round(num('grade', 2)), 0, 4);
      const lenOf = [0, 0.03, 0.06, 0.1, 0.1][grade] * (bool('reinforce', false) && grade > 0 ? 1.25 : 1);
      // the response arrow is drawn from the end of the limb that moves, in the direction it moves
      resp.set(G.start, G.rdir, lenOf, 0.0045);
      if (lenOf > 0) name(G.start.clone().addScaledVector(G.rdir.clone().normalize(), lenOf + 0.01), 'Response');
      hammer.visible = true;
      place(0, true);
      const r: Readout[] = [];
      r.push({ label: f.label, value: `${f.nerve}, ${f.root}. Strike: ${f.site}` });
      r.push({ label: 'Position', value: `${f.how}. The picture shows the limb in the standing atlas pose; the real test is done with the joint bent and the limb supported` });
      r.push({ label: 'Normal response', value: f.response });
      r.push({ label: `Grade ${GRADES[grade].label}`, value: GRADES[grade].text, tone: grade === 2 ? 'ok' : grade === 0 || grade === 4 ? 'bad' : 'warn' });
      if (bool('reinforce', false)) r.push({ label: 'Reinforcement', value: id === 'patellar' || id === 'ankle' ? 'Jendrassik manoeuvre: the person hooks the flexed fingers of both hands together and pulls them apart as the tendon is struck. It brings out a reflex that is hard to find and is not used when the reflex is plainly present' : 'The person clenches their teeth or presses their knees together as the tendon is struck. It brings out a reflex that is hard to find' });
      r.push({ label: 'Technique', value: 'Compare the two sides, and compare the arms with the legs: a difference between sides matters more than one grade on its own. Strike briskly, with the hammer swinging from the wrist, and let it bounce straight off' });
      r.push({ label: 'Reading the grades', value: 'The 0 to 4+ scale is a convention (the NINDS grading); reflexes vary a lot between healthy people, and one finding is read with strength, tone, feeling and the rest of the examination' });
      r.push({ label: 'Not shown', value: 'The spinal cord and the arc (see the knee jerk view), and the limb moving: the response is an arrow, its length set by the grade' });
      out = r;
    };
    const place = (phase: number, rest = false) => {
      const G = geo(cur);
      // the hammer rests off to one side (phase 0) and swings in to the tendon and out again (s goes 1 to 0 to 1); the handle trails away to the side and up
      const s = rest ? 1 : Math.abs(Math.cos(phase * Math.PI));
      hammer.position.copy(G.site).addScaledVector(G.out, 0.009 + 0.04 * s).addScaledVector(G.perp, 0.012 + 0.05 * s);
      hammer.quaternion.setFromUnitVectors(V(1, 0, 0), G.perp.clone().multiplyScalar(0.9).addScaledVector(G.axis, 0.45).addScaledVector(G.out, 0.25).normalize());
    };
    move = (t) => {
      tPlay0 = t;
      if (t === undefined || t <= 0) { place(0, true); return; }
      place((t / 1.6) % 1);
      const grade = clamp(Math.round(num('grade', 2)), 0, 4);
      const G = geo(cur);
      const base0 = [0, 0.03, 0.06, 0.1, 0.1][grade] * (bool('reinforce', false) && grade > 0 ? 1.25 : 1);
      const ph = (t / 1.6) % 1;
      const jerk = ph < 0.55 ? 0 : Math.min(1, (ph - 0.55) / 0.12);
      const beat = grade === 4 ? 0.7 + 0.3 * Math.sin(t * 6 * Math.PI * 2) : 1;
      resp.set(G.start, G.rdir, base0 * jerk * beat, 0.0045);
    };
  }

  // ================================================================================================ plantar, Hoffmann, clonus
  else if (mode === 'plantar') {
    const [fSkin, fBone, fLm, hSkin, hBone, hLm] = await Promise.all([load('lower-limb', 'skin'), load('lower-limb', 'bone'), loadLm('lower-limb'), load('upper-limb', 'skin'), load('upper-limb', 'bone'), loadLm('upper-limb')]);
    const footRe = /^(Calcaneus|Talus|Cuboid|Navicular|.*cuneiform|.*metatarsal bone|.*phalanx of .* finger of foot)/;
    const foot = new THREE.Group(); const leg = new THREE.Group();
    inner.add(leg, foot);
    const allMeshes = [...fSkin, ...fBone, ...hSkin, ...hBone];
    for (const m of allMeshes) m.visible = false;
    for (const m of fBone) (footRe.test(m.name) ? foot : leg).add(m);
    for (const m of [...fSkin, ...hSkin, ...hBone]) inner.add(m);
    const ankle = (() => { const a = pick(fLm, 'Medial malleolus'), b = pick(fLm, 'Lateral malleolus'); return a && b ? a.clone().add(b).multiplyScalar(0.5) : (a ?? V(-0.05, 0.08, 0)); })();
    foot.position.copy(ankle); foot.children.forEach((c) => c.position.sub(ankle)); // so the foot group turns about the ankle
    const skinFP = pts(fSkin), skinHP = pts(hSkin);
    const a1 = arrow(COL.path), a2 = arrow(COL.resp), a3 = arrow(COL.resp), a4 = arrow(COL.resp), a5 = arrow(COL.resp);
    const strokeG = new THREE.Group(); inner.add(strokeG);
    inner.add(a1.object, a2.object, a3.object, a4.object, a5.object);
    const tipDot = dot(COL.finger, 0.008); inner.add(tipDot);
    const hp = pts(hBone);
    const dig = (re: RegExp) => pts(hBone.filter((m) => re.test(m.name)));
    const top = (ps: THREE.Vector3[], k: 'y' | 'z', sign: 1 | -1) => ps.reduce((b, p) => (p[k] * sign > b[k] * sign ? p : b), ps[0] ?? V());
    let sole: THREE.Vector3[] = [];
    // the stroke along the sole: up the outer edge from the heel, then across the ball toward the big toe
    const below = (p: THREE.Vector3) => { const near = skinFP.filter((s) => Math.abs(s.x - p.x) < 0.012 && Math.abs(s.z - p.z) < 0.012); return near.length ? near.reduce((b, s) => (s.y < b.y ? s : b)) : p.clone().add(V(0, -0.03, 0)); };
    const buildSole = () => {
      const heel = top(pts(fBone.filter((m) => /^Calcaneus/.test(m.name))), 'z', -1);
      const m5 = pts(fBone.filter((m) => /^Fifth metatarsal/.test(m.name))), m1 = pts(fBone.filter((m) => /^First metatarsal/.test(m.name)));
      const m5h = top(m5, 'z', 1), m1h = top(m1, 'z', 1), m5b = top(m5, 'z', -1);
      const mid = m5b.clone().lerp(m5h, 0.7);
      sole = [heel.clone().add(V(0.004, 0, 0.02)), mid, m5h.clone(), m5h.clone().lerp(m1h, 0.5).add(V(0, 0, 0.012)), m1h.clone().add(V(0, 0, 0.004))].map((p) => below(p));
    };
    buildSole();
    update = () => {
      hideNames();
      for (const m of allMeshes) m.visible = false;
      for (const a of [a1, a2, a3, a4, a5]) a.object.visible = false;
      strokeG.children.slice().forEach((c) => { strokeG.remove(c); (c as Mesh).geometry.dispose(); });
      tipDot.visible = false;
      const test = str('test', 'babinski'), upper = str('response', 'normal') === 'umn';
      const r: Readout[] = [];
      if (test === 'babinski' || test === 'clonus') {
        if (test === 'babinski') for (const m of fSkin) { m.visible = true; m.material = mat(COL.skin, 0.16); m.renderOrder = 1; }
        for (const m of fBone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      } else {
        for (const m of hSkin) { m.visible = true; m.material = mat(COL.skin, 0.16); m.renderOrder = 1; }
        for (const m of hBone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      }
      if (test === 'babinski') {
        const curve = new THREE.CatmullRomCurve3(sole);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.0016, 6, false), mat(COL.path, 0.95, false)); tube.renderOrder = 10; strokeG.add(tube);
        // the great toe: the tip of the distal phalanx of the first toe
        const toe = top(pts(fBone.filter((m) => /^Distal phalanx of first finger of foot/.test(m.name))), 'z', 1);
        a2.set(toe.clone().add(V(0, 0.012, 0)), upper ? V(0, 1, 0.15) : V(0, -1, 0.15), upper ? 0.045 : 0.03, 0.0035);
        if (upper) {
          const fan = [a3, a4, a5];
          const others = ['second', 'fourth', 'fifth'].map((w) => top(pts(fBone.filter((m) => new RegExp(`^Distal phalanx of ${w} finger of foot`).test(m.name))), 'z', 1));
          others.forEach((p, i) => fan[i].set(p.clone().add(V(0, 0.004, 0.006)), V(i === 0 ? 0.35 : i === 1 ? -0.1 : -0.5, 0.3, 1), 0.022, 0.0022));
        }
        name(sole[2].clone().add(V(0, -0.012, 0)), 'Stroke: heel, outer edge, then across the ball');
        name(toe.clone().add(V(-0.03, upper ? 0.03 : 0.0, 0.04)), upper ? 'Great toe extends (Babinski)' : 'Toes curl down (normal)');
        // the foot is seen from below, toes up the screen
        const focus = sole[2].clone().lerp(sole[0], 0.33);
        inner.position.copy(focus).negate();
        view.scale.setScalar(2.6);
        view.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.95, 0, 0.15));
        r.push({ label: 'Plantar response (Babinski)', value: 'The sole is stroked firmly with a blunt point along the outer edge from the heel, then across the ball of the foot toward the big toe. The normal response is that the toes curl down' });
        r.push({ label: 'Response shown', value: upper ? 'Positive (Babinski): the great toe extends upward and the other toes may fan out. It points to an upper motor neuron lesion (the corticospinal pathway)' : 'Normal (flexor): the great toe and the other toes curl down', tone: upper ? 'bad' : 'ok' });
        r.push({ label: 'Also', value: 'The great toe goes up as a normal finding in infants until about 1 to 2 years of age. A new positive response in an adult needs medical assessment. The stroke should be firm but not painful, and a withdrawal of the whole foot is not a positive sign' });
      } else if (test === 'hoffmann') {
        const mid3 = dig(/(Distal|Middle) phalanx of third finger of hand/);
        const tip3 = top(mid3, 'y', -1);
        const thumbT = top(dig(/^Distal phalanx of first finger of hand/), 'y', -1);
        const idxT = top(dig(/^Distal phalanx of second finger of hand/), 'y', -1);
        a1.set(tip3.clone().add(V(0, 0.002, -0.012)), V(0, -0.2, 1), 0.028, 0.0035);
        if (upper) { a2.set(thumbT.clone().add(V(0.004, 0.002, -0.008)), V(-0.6, -0.2, 1), 0.03, 0.0035); a3.set(idxT.clone().add(V(0, 0.002, -0.008)), V(0.4, -0.2, 1), 0.03, 0.0035); }
        name(tip3.clone().add(V(0, -0.02, 0.0)), 'Flick the nail of the middle finger');
        if (upper) name(thumbT.clone().add(V(-0.02, 0.0, 0.01)), 'Thumb and index finger flex');
        const c = pick(hLm, 'Radial styloid process') ?? hp[0];
        const frameR = frame(tip3.clone().lerp(c, 0.3), V(0, 1, 0), skinHP, 2.6); void frameR;
        view.quaternion.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
        r.push({ label: 'Hoffmann\'s sign', value: 'The examiner holds the relaxed middle finger and flicks its fingernail (the end of the finger snaps down). The thumb and the index finger then flex and close in toward each other' });
        r.push({ label: 'Response shown', value: upper ? 'Positive: the thumb and index finger flex. It suggests an upper motor neuron lesion in the cervical spinal cord or brain, for example cervical myelopathy (a squeezed cord)' : 'Negative: the fingers stay still', tone: upper ? 'bad' : 'ok' });
        r.push({ label: 'Also', value: 'It can be present in some healthy people with brisk reflexes, so it is read with the other reflexes, the tone and the rest of the examination, and it counts for more when it differs between the sides or is new' });
      } else {
        for (const m of fSkin) { m.visible = true; m.material = mat(COL.skin, 0.12); m.renderOrder = 1; }
        for (const m of fBone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
        const c = ankle.clone();
        const fr = frame(c.clone().add(V(0, 0, 0.04)), V(0, 1, 0), skinFP, 2.0); void fr;
        view.quaternion.setFromEuler(new THREE.Euler(0.0, -Math.PI / 2, 0));
        name(ankle.clone().add(V(0, 0.0, -0.03)), 'Ankle');
        r.push({ label: 'Ankle clonus', value: 'The examiner dorsiflexes the foot briskly and keeps a steady stretch on the calf. In the normal state the foot stays still or gives one or two beats' });
        r.push({ label: 'Response shown', value: upper ? 'Clonus: rhythmic beats of the foot that continue while the stretch is held (a few beats a second). It points to an upper motor neuron lesion, with brisk reflexes and spasticity' : 'Normal: no sustained beats', tone: upper ? 'bad' : 'ok' });
        r.push({ label: 'Also', value: 'A few beats that die away can be normal, particularly with anxiety or a cold room; sustained beats are the sign. The same test can be done at the knee (the patella pushed down) and at the wrist' });
      }
      r.push({ label: 'Why they appear', value: 'The corticospinal tract normally holds the spinal reflexes in check. When it is damaged, as in a stroke or spinal cord injury, the reflexes become brisk and the plantar response, Hoffmann\'s sign and clonus appear' });
      r.push({ label: 'Reporting', value: 'A new sign of this kind in someone who has not had it before needs prompt medical review: tell the doctor, record which side, and do not treat it as a finding to monitor on its own' });
      r.push({ label: 'Not shown', value: 'The pathway; only the response arrows (and the foot beating at the ankle for clonus) are drawn, and the finger and toe movements are arrows, not moved bones' });
      out = r;
      apply(0);
    };
    const apply = (t: number) => {
      const test = str('test', 'babinski'), upper = str('response', 'normal') === 'umn';
      foot.rotation.set(0, 0, 0);
      if (test === 'clonus') {
        // dorsiflexion is a rotation of the foot about the (mediolateral) x axis, toes up
        const holdDorsi = 12 * D2R;
        const beat = upper ? Math.sin(t * 6 * Math.PI * 2) * 6 * D2R : 0;
        foot.rotation.x = -(holdDorsi + beat) * (t > 0 || upper ? 1 : 0.5);
      }
    };
    move = (t) => {
      tPlay0 = t;
      const test = str('test', 'babinski'), upper = str('response', 'normal') === 'umn';
      if (test === 'clonus') { apply(t === undefined || t <= 0 ? 0 : t); return; }
      if (t === undefined || t <= 0) { tipDot.visible = false; return; }
      // the examiner's stroke runs along the path and then the response shows
      const ph = (t / 3) % 1;
      if (test === 'babinski' && sole.length) {
        const curve = new THREE.CatmullRomCurve3(sole);
        tipDot.visible = ph < 0.7; tipDot.position.copy(curve.getPoint(Math.min(ph / 0.7, 1)));
        const show = ph >= 0.7; // the response follows the stroke
        a2.object.visible = show; for (const a of [a3, a4, a5]) a.object.visible = show && upper;
      }
      if (test === 'hoffmann') { const show = ph >= 0.4; a1.object.visible = true; a2.object.visible = show && upper; a3.object.visible = show && upper; }
      void upper;
    };
  }

  // ================================================================================================ pulses
  else {
    const loaded: Partial<Record<RegionId, { skin: Mesh[]; bone: Mesh[]; art: Mesh[]; lm: Landmark[]; skinP: THREE.Vector3[] }>> = {};
    const regions: RegionId[] = ['head-neck', 'upper-limb', 'lower-limb'];
    const parts = await Promise.all(regions.map(async (r) => [r, await load(r, 'skin'), await load(r, 'bone'), await load(r, 'artery'), await loadLm(r)] as const));
    const everything: Mesh[] = [];
    for (const [r, skin, bone, art, lm] of parts) { loaded[r] = { skin, bone, art, lm, skinP: pts(skin) }; everything.push(...skin, ...bone, ...art); }
    for (const m of everything) { m.visible = false; inner.add(m); }
    const f1 = dot(COL.finger, 0.0055), f2 = dot(COL.finger, 0.0055); inner.add(f1, f2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 8, 28), mat(COL.finger, 0.9, false)); ring.renderOrder = 11; ring.visible = false; inner.add(ring);
    type PG = { site: THREE.Vector3; axis: THREE.Vector3; mesh: Mesh[]; ok: boolean };
    const cache: Record<string, PG> = {};
    const geo = (id: string): PG => {
      if (cache[id]) return cache[id];
      const s = PULSES[id], L = loaded[s.region]!;
      const mesh = L.art.filter((m) => s.mesh.test(m.name));
      const ps = pts(mesh);
      if (!ps.length) return (cache[id] = { site: V(), axis: V(0, 1, 0), mesh, ok: false });
      const up = id === 'dorsalis' ? V(0, 0, 1) : V(0, 1, 0);
      const a = axisOf(ps, up);
      let site: THREE.Vector3;
      if (s.rule.kind === 'end') site = endPoint(ps, a.c, a.a, s.rule.which, s.rule.d);
      else if (s.rule.kind === 'mid') site = a.c;
      else if (s.rule.lm === 'mid-inguinal') {
        const asis = pick(L.lm, 'Anterior superior iliac spine'), pub = pick(L.lm, 'Pubic tubercle');
        site = asis && pub ? nearestTo(ps, asis.clone().add(pub).multiplyScalar(0.5).add(V(0, -0.01, 0))) : a.c;
      } else { const lm = pick(L.lm, s.rule.lm); site = lm ? nearestTo(ps, lm.clone().add(V(0.0, -0.01, -0.02))) : a.c; }
      return (cache[id] = { site, axis: a.a, mesh, ok: true });
    };
    let curP = 'radial';
    update = () => {
      hideNames();
      const id = PULSES[str('site', 'radial')] ? str('site', 'radial') : 'radial';
      curP = id;
      const s = PULSES[id], L = loaded[s.region]!, G = geo(id);
      for (const m of everything) m.visible = false;
      for (const m of L.skin) { m.visible = true; m.material = mat(COL.skin, 0.2); m.renderOrder = 1; }
      if (bool('bones', true)) for (const m of L.bone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      if (bool('others', true)) for (const m of L.art) { m.visible = true; m.material = mat(COL.other, 0.75); m.renderOrder = 3; }
      for (const m of G.mesh) { m.visible = true; m.material = mat(COL.artery, 1); m.renderOrder = 4; }
      const fr = frame(G.site, G.axis, L.skinP, s.scale);
      // two finger pads on the skin over the artery, side by side along it
      const along = G.axis.clone();
      f1.position.copy(G.site).addScaledVector(fr.out, 0.012).addScaledVector(along, 0.0075); f2.position.copy(G.site).addScaledVector(fr.out, 0.012).addScaledVector(along, -0.0075);
      f1.visible = f2.visible = G.ok;
      ring.position.copy(G.site); ring.quaternion.setFromUnitVectors(V(0, 0, 1), fr.out); ring.scale.setScalar(0.011); ring.visible = G.ok;
      name(G.site.clone().addScaledVector(fr.perp, 0.025), s.label.replace(' pulse', '') + ' artery');
      const r: Readout[] = [];
      r.push({ label: s.label, value: s.where });
      r.push({ label: 'How to feel it', value: s.how });
      r.push({ label: 'Used for', value: s.use });
      r.push({ label: 'Counting', value: 'Count for 30 seconds and double it, or for a full 60 seconds when the pulse is irregular or slow. Note the rate, the rhythm (regular or irregular) and the strength. In an adult at rest the usual rate is about 60 to 100 beats a minute: under 60 is called slow (bradycardia) and over 100 fast (tachycardia), though a fit person at rest may be under 60 without a problem' });
      r.push({ label: 'Compare', value: 'Feel both sides and compare an arm or leg with its opposite; do not use the thumb, which has a pulse of its own' });
      r.push({ label: 'Site shown', value: G.ok ? 'The marker and the finger pads sit on the real artery of this body at a place worked out from the artery\'s own mesh and bony landmarks. It is approximate: arteries run in slightly different places in different people' : 'The artery mesh did not load', tone: G.ok ? undefined : 'bad' });
      r.push({ label: 'Not shown', value: 'The tendons and veins and nerves beside the artery, the skin thickness, and the strength of the pulse' });
      out = r;
      void curP;
    };
    move = (t) => {
      tPlay0 = t;
      // the pulse beats under the finger pads (about 72 beats a minute in the drawing): the marker swells a little
      const k = t === undefined || t <= 0 ? 1 : 1 + 0.22 * Math.max(0, Math.sin((t * 72 / 60) * Math.PI * 2)) ** 3;
      ring.scale.setScalar(0.011 * k);
    };
  }

  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; update(); },
    animate(t) { move(t > 0 ? t : undefined); },
    readouts: () => out,
  };
}
void clamp;
