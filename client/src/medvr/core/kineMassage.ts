// Massage (stage 102), on the real right leg and arm from the atlas (Z-Anatomy: bones, muscles and the skin surface).
//   mode 'strokes'   the hand's path over the skin and what it does, for effleurage (long stroke toward the regional lymph nodes, firm up,
//                    light back), petrissage (kneading: lift, squeeze, roll, work up the muscle belly) and tapotement (rhythmic percussion in
//                    one place: hacking, clapping, pounding, beating). The lymph nodes are DRAWN (the atlas has none) at positions worked out
//                    from bony landmarks, and are said to be approximate on screen.
//   mode 'depth'     a drawn column through skin, fat, muscle and bone. The thickness of the fat is chosen; the pressure (light, medium, deep)
//                    says which layers the hand reaches by teaching convention. No tissue depth in millimetres is claimed as a result.
//   mode 'friction'  Cyriax transverse friction on a real tendon or ligament (calcaneal tendon, superficial tibial collateral ligament, anterior
//                    talofibular ligament, supraspinatus, extensor carpi radialis brevis): the fibre direction is measured on the mesh (its long
//                    axis) and the sweep is drawn at right angles to it; the angle between sweep and fibres is computed. "Along the fibres" shows the
//                    wrong way.
// The skin is the atlas surface, the fat is not in the atlas and is drawn only in the depth column. Evidence statements are on screen.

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
const cm = (m: number) => (m * 100).toFixed(1);
const frac = (x: number) => x - Math.floor(x);

const COL = { bone: 0xe5e0d2, muscle: 0xb4534a, skin: 0xf1c9a5, node: 0x7c3aed, path: 0x2563eb, back: 0x94a3b8, hand: 0xf59e0b, tendon: 0xf97316, sweep: 0x16a34a, wrong: 0xdc2626 };

/** Structures for transverse friction: the mesh, where to sit on it and the landmark it is measured from. */
const FRICTION: Record<string, { region: 'lower-limb' | 'upper-limb'; file: 'muscle' | 'ligament'; mesh: RegExp; near: string; offset: number; label: string; where: string; lesion: string }> = {
  achilles: { region: 'lower-limb', file: 'muscle', mesh: /^Calcaneal tendon/, near: 'Calcaneal tuberosity', offset: 0.04, label: 'Calcaneal (Achilles) tendon', where: 'about 4 cm above its attachment to the calcaneus, from behind', lesion: 'tendinopathy of the main body of the tendon' },
  mcl: { region: 'lower-limb', file: 'ligament', mesh: /^Superficial part of tibial collateral ligament/, near: 'Medial epicondyle of femur', offset: 0.03, label: 'Superficial part of the tibial (medial) collateral ligament', where: 'on the medial side of the knee, over the ligament', lesion: 'a sprain of the medial collateral ligament' },
  atfl: { region: 'lower-limb', file: 'ligament', mesh: /^Anterior talofibular ligament/, near: 'Lateral malleolus', offset: 0.012, label: 'Anterior talofibular ligament', where: 'just in front of the lateral malleolus', lesion: 'a lateral ankle sprain' },
  supraspinatus: { region: 'upper-limb', file: 'muscle', mesh: /^Supraspinatus muscle/, near: 'Acromion', offset: 0.0, label: 'Supraspinatus tendon', where: 'at its lateral end, below the acromion', lesion: 'supraspinatus tendinopathy' },
  ecrb: { region: 'upper-limb', file: 'muscle', mesh: /^Extensor carpi radialis brevis/, near: 'Lateral epicondyle of humerus', offset: 0.0, label: 'Extensor carpi radialis brevis, at its origin', where: 'at the lateral epicondyle of the humerus', lesion: 'lateral epicondylalgia (tennis elbow)' },
};
export const FRICTION_IDS = Object.keys(FRICTION);

export async function buildMassage(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'strokes');
  const root = new THREE.Group();
  const view = new THREE.Group();
  const inner = new THREE.Group();
  root.add(view);
  view.add(inner);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  let tPlay: number | undefined;
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  const names = Array.from({ length: 8 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (p: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(root.worldToLocal(inner.localToWorld(p.clone())), t, true); };
  const hideNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  const mat = (c: number, o = 1, lit = true) => (lit
    ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1, depthTest: false, side: THREE.DoubleSide }));

  // ------------------------------------------------------------------------------------------------ loading
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async (region: string, file: string, re?: RegExp): Promise<Mesh[]> => {
    try {
      const g = await loader.loadAsync(`${base}/${region}/${file}.glb`);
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
  const loadLm = async (region: string): Promise<Landmark[]> => { try { const r = await fetch(`${base}/${region}/index.json`); return ((await r.json()).landmarks || []) as Landmark[]; } catch { return []; } };
  const pts = (ms: Mesh[]) => ms.flatMap((m) => { const a = m.geometry.getAttribute('position'); const r: THREE.Vector3[] = []; for (let i = 0; i < a.count; i++) r.push(V(a.getX(i), a.getY(i), a.getZ(i))); return r; });
  const boxOf = (ps: THREE.Vector3[]) => { const b = new THREE.Box3(); for (const p of ps) b.expandByPoint(p); return b; };
  /** a right-side landmark if there is one (the right limb has the smaller x) */
  const pick = (lms: Landmark[], n: string) => { const l = lms.filter((x) => x.name === n); if (!l.length) return undefined; const r = l.find((x) => x.side === 'r') ?? l.reduce((a, b) => (a.at[0] < b.at[0] ? a : b)); return V(...r.at); };

  let update: () => void = () => {};
  let move: (t: number | undefined) => void = () => {};
  let notes: string[] = [];

  // ================================================================================================ strokes
  if (mode === 'strokes') {
    const [legSkin, legBone, legMus, legLm, armSkin, armBone, armMus, armLm] = await Promise.all([
      load('lower-limb', 'skin'), load('lower-limb', 'bone'), load('lower-limb', 'muscle'), loadLm('lower-limb'),
      load('upper-limb', 'skin'), load('upper-limb', 'bone'), load('upper-limb', 'muscle'), loadLm('upper-limb'),
    ]);
    type Reg = { skin: Mesh[]; bone: Mesh[]; mus: Mesh[]; skinP: THREE.Vector3[]; boneP: THREE.Vector3[]; start: THREE.Vector3; end: THREE.Vector3; knee: THREE.Vector3; node1: string; node2: string; n1: THREE.Vector3; n2: THREE.Vector3; sx: number; frame: THREE.Box3 };
    const build = (skin: Mesh[], bone: Mesh[], mus: Mesh[], lms: Landmark[], leg: boolean): Reg => {
      const skinP = pts(skin), boneP = pts(bone);
      const fb = boxOf(boneP);
      const pt = (n: string, d: THREE.Vector3) => pick(lms, n) ?? d;
      const start = leg ? pt('Medial malleolus', V(fb.min.x, fb.min.y, 0)) : pt('Radial styloid process', V(fb.min.x, fb.min.y, 0));
      const end = leg ? pt('Pubic tubercle', V(fb.min.x, fb.max.y, 0)) : pt('Infraglenoid tubercle', V(fb.min.x, fb.max.y, 0));
      const knee = leg ? pt('Medial condyle of femur', V(fb.min.x, (fb.min.y + fb.max.y) / 2, 0)) : pt('Medial epicondyle of humerus', V(fb.min.x, (fb.min.y + fb.max.y) / 2, 0));
      return { skin, bone, mus, skinP, boneP, start, end, knee, node1: leg ? 'Popliteal nodes (drawn)' : 'Epitrochlear node (drawn)', node2: leg ? 'Superficial inguinal nodes (drawn)' : 'Axillary nodes (drawn)', n1: V(), n2: V(), sx: start.x, frame: fb };
    };
    const regs: Record<string, Reg> = { leg: build(legSkin, legBone, legMus, legLm, true), arm: build(armSkin, armBone, armMus, armLm, false) };
    const asisR = pick(legLm, 'Anterior superior iliac spine');
    const all: Mesh[] = [...legSkin, ...legBone, ...legMus, ...armSkin, ...armBone, ...armMus];
    for (const m of all) { m.visible = false; inner.add(m); }

    // the surface of the skin facing `dir` (+z front, -z back) at height y, around the bone's middle at that height
    const surface = (r: Reg, y: number, dir: 1 | -1) => {
      const bs = r.boneP.filter((p) => Math.abs(p.y - y) < 0.012 && Math.abs(p.x - r.sx) < 0.11);
      const c = bs.length ? bs.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / bs.length) : V(r.sx, y, 0);
      let best: THREE.Vector3 | undefined, bd = -Infinity;
      for (const p of r.skinP) {
        if (Math.abs(p.y - y) > 0.012 || Math.hypot(p.x - c.x, p.z - c.z) > 0.16) continue;
        const d = (p.z - c.z) * dir;
        if (d > bd) { bd = d; best = p; }
      }
      return { c, p: best ?? V(c.x, y, c.z + 0.05 * dir) };
    };

    // meshes, path, nodes, hand
    const pathMat = new THREE.MeshBasicMaterial({ color: COL.path, depthTest: false, transparent: true, opacity: 0.9 });
    const retMat = new THREE.MeshBasicMaterial({ color: COL.back, depthTest: false, transparent: true, opacity: 0.55 });
    const pathG = new THREE.Group(); inner.add(pathG);
    const nodeMats = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: COL.node, depthTest: false, transparent: true, opacity: 0.9 }));
    const nodes = [0, 1].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), nodeMats[i]); m.renderOrder = 10; inner.add(m); return m; });
    const hand = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat(COL.hand, 0.95, false)); hand.renderOrder = 12; inner.add(hand);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 28), mat(COL.hand, 0.95, false)); ring.renderOrder = 12; inner.add(ring);
    const press = new THREE.Mesh(new THREE.ConeGeometry(1, 2, 14), mat(COL.hand, 0.8, false)); press.renderOrder = 11; inner.add(press);

    type St = { curve: THREE.CatmullRomCurve3; reg: Reg; dir: 1 | -1; key: string };
    let st: St | undefined;
    let sweepLen = 0.5;
    const rebuild = () => {
      const key = `${str('region', 'leg')}-${str('surface', 'front')}`;
      if (st && st.key === key) return;
      const reg = regs[str('region', 'leg')] ?? regs.leg;
      const dir: 1 | -1 = str('surface', 'front') === 'back' ? -1 : 1;
      const y0 = reg.start.y + 0.03, y1 = reg.end.y - 0.05;
      const ps: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) { const y = y0 + (y1 - y0) * (i / 24); ps.push(surface(reg, y, dir).p.clone().add(V(0, 0, 0.006 * dir))); }
      st = { curve: new THREE.CatmullRomCurve3(ps), reg, dir, key };
      sweepLen = st.curve.getLength();
      // the lymph nodes: drawn at points worked out from landmarks, inside the skin
      const leg = str('region', 'leg') === 'leg';
      const kneeP = surface(reg, reg.knee.y, -1).p.clone().add(V(0, 0, 0.032));
      const epi = surface(reg, reg.knee.y + 0.035, 1).p.clone().add(V(0.004, 0, -0.012));
      reg.n1 = leg ? kneeP : epi;
      const groin = leg && asisR ? V((asisR.x + reg.end.x) / 2, reg.end.y - 0.012, surface(reg, reg.end.y - 0.012, 1).p.z - 0.022) : surface(reg, reg.end.y, 1).p.clone().add(V(0.012, 0, -0.03));
      reg.n2 = groin;
      nodes[0].position.copy(reg.n1); nodes[1].position.copy(reg.n2);
      nodes[0].scale.setScalar(0.011); nodes[1].scale.setScalar(0.014);
      // frame: centre the limb, scale to a fixed height so one camera does for both
      const fb = reg.frame;
      const c = fb.getCenter(V());
      inner.position.copy(c).negate();
      view.scale.setScalar(0.72 / (fb.max.y - fb.min.y));
      view.rotation.set(0, dir === -1 ? Math.PI : 0.0, 0);
    };
    const drawPath = (stroke: string) => {
      while (pathG.children.length) { const c = pathG.children[0] as Mesh; pathG.remove(c); c.geometry.dispose(); }
      if (!st) return;
      if (stroke === 'tapotement') return;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(st.curve, 60, 0.0045, 6, false), stroke === 'effleurage' ? pathMat : retMat);
      tube.renderOrder = 9; pathG.add(tube);
      const tan = st.curve.getTangent(1).normalize();
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 14), stroke === 'effleurage' ? pathMat : retMat);
      head.position.copy(st.curve.getPoint(1)).addScaledVector(tan, 0.012); head.quaternion.setFromUnitVectors(V(0, 1, 0), tan); head.renderOrder = 9; pathG.add(head);
    };
    // where the hand is and how it moves, at a given time (null = the slider's place, paused)
    let lastU = 0;
    const place = (u: number, tt: number) => {
      if (!st) return;
      const stroke = str('stroke', 'effleurage');
      const tap = str('tap', 'hacking');
      const along = (x: number) => st!.curve.getPoint(clamp(x, 0, 1));
      let pos: THREE.Vector3, normal = V(0, 0, st.dir), sc = 0.018, ringOn = false, pr = 1;
      if (stroke === 'effleurage') {
        const up = u < 0.72; const s = up ? u / 0.72 : 1 - (u - 0.72) / 0.28; // firm on the way up, a light return
        pos = along(s); pr = up ? 1 : 0.25; sc = up ? 0.02 : 0.014;
      } else if (stroke === 'petrissage') {
        const s = 0.08 + 0.84 * u; pos = along(s); ringOn = true;
        const ang = tt * 5.2; const t = st.curve.getTangent(clamp(s, 0, 1)).normalize(); const side = V(1, 0, 0).sub(t.clone().multiplyScalar(t.x)).normalize();
        const up2 = t.clone().cross(side).normalize();
        pos = pos.clone().addScaledVector(side, Math.cos(ang) * 0.012).addScaledVector(up2, Math.sin(ang) * 0.012);
        ring.position.copy(along(s)); ring.quaternion.setFromUnitVectors(V(0, 0, 1), t); ring.scale.setScalar(0.03);
      } else {
        const site = along(str('region', 'leg') === 'leg' ? 0.7 : 0.72); // one place: the thigh or the upper arm, where the muscle belly is large
        const f = ({ hacking: 6, clapping: 3.2, pounding: 2.2, beating: 2.6 } as Record<string, number>)[tap] ?? 4;
        const a = ({ hacking: 0.009, clapping: 0.016, pounding: 0.02, beating: 0.016 } as Record<string, number>)[tap] ?? 0.012;
        const lift = Math.abs(Math.sin(tt * f * Math.PI)) * a;
        pos = site.clone().addScaledVector(normal, lift); sc = ({ hacking: 0.007, clapping: 0.022, pounding: 0.017, beating: 0.019 } as Record<string, number>)[tap] ?? 0.014;
      }
      hand.position.copy(pos); hand.scale.set(sc, sc, stroke === 'tapotement' && tap === 'hacking' ? sc * 3 : sc);
      ring.visible = ringOn; hand.visible = true;
      press.visible = stroke === 'effleurage';
      if (stroke === 'effleurage') { press.position.copy(pos).addScaledVector(normal, 0.018 + 0.02 * pr); press.quaternion.setFromUnitVectors(V(0, 1, 0), normal.clone().negate()); press.scale.set(0.006 + 0.01 * pr, 0.01 + 0.02 * pr, 0.006 + 0.01 * pr); }
      lastU = u;
    };
    update = () => {
      rebuild();
      hideNames();
      if (!st) return;
      const reg = st.reg;
      const stroke = str('stroke', 'effleurage');
      for (const m of all) m.visible = false;
      for (const m of reg.skin) { m.visible = true; m.material = mat(COL.skin, 0.2); m.renderOrder = 1; }
      for (const m of reg.bone) { m.visible = true; m.material = mat(COL.bone, 0.95); m.renderOrder = 2; }
      for (const m of reg.mus) { m.visible = true; m.material = mat(COL.muscle, 0.2); m.renderOrder = 3; }
      drawPath(stroke);
      const showNodes = stroke === 'effleurage' || bool('nodes', false);
      for (const n of nodes) n.visible = showNodes;
      for (const m of nodeMats) m.opacity = 0.9; // set once here, never animated
      if (showNodes) { name(reg.n1, reg.node1); name(reg.n2, reg.node2); }
      if (tPlay === undefined) place(num('along', 40) / 100, 0);
      const leg = str('region', 'leg') === 'leg';
      const r: Readout[] = [];
      r.push({ label: 'Region', value: `${leg ? 'Right leg' : 'Right arm'}, ${st.dir === 1 ? 'front' : 'back'} surface (bones, muscles and skin surface from the atlas; the fat and the lymph nodes are not in the atlas)` });
      if (stroke === 'effleurage') {
        r.push({ label: 'Effleurage', value: `A long, smooth, gliding stroke with the whole hand, from the ${leg ? 'foot to the groin' : 'hand to the armpit'}: firm on the way up, in the direction of venous and lymph flow toward the regional nodes (${leg ? 'popliteal, then superficial inguinal' : 'epitrochlear, then axillary'}), and a light return that keeps contact. The path here is ${cm(sweepLen)} cm long on this model` });
        r.push({ label: 'Used for', value: 'Beginning and ending a treatment, spreading the lubricant, feeling the tissue, relaxation, and helping the return of blood and lymph from a limb' });
      } else if (stroke === 'petrissage') {
        r.push({ label: 'Petrissage', value: 'Kneading: the muscle belly is lifted from the bone, squeezed, rolled and released, the hands moving in small circles up the muscle toward the heart, then the next part' });
        r.push({ label: 'Used for', value: 'Stiff, tight or fatigued muscle, to stretch the tissue and help the circulation through it; the grip is on the muscle, not a pinch of skin' });
      } else {
        const tap = str('tap', 'hacking');
        const T: Record<string, string> = { hacking: 'Hacking: the ulnar border of the loose hands strikes in turn, light and fast', clapping: 'Clapping (cupping): the cupped hands strike alternately, trapping a cushion of air; a hollow sound', pounding: 'Pounding: the loosely closed fists strike alternately, slower and heavier', beating: 'Beating: the hands, loosely cupped, strike with the wrist loose' };
        r.push({ label: 'Tapotement', value: `${T[tap] ?? T.hacking}. The hands bounce off in one place, they do not slide, and the rhythm is springy` });
        r.push({ label: 'Used for', value: 'Stimulating muscle and skin; clapping on the chest wall is also used to help loosen secretions (with positioning, in respiratory care)' });
        r.push({ label: 'Avoid', value: 'Over bony points, the kidneys, thin or fragile skin, recent fractures and severe osteoporosis; stop for pain' });
      }
      r.push({ label: 'Do not massage', value: 'A limb with a suspected or confirmed deep vein thrombosis (a hot, swollen, painful calf needs medical assessment first), over infection, an open wound, a fracture that has not healed, acute inflammation, or a tumour site, unless the doctor has cleared it. This list is not complete: follow your local protocol' });
      if (showNodes) r.push({ label: 'Lymph nodes (drawn)', value: 'Placed from bony landmarks and inside the skin, so they are approximate; the atlas has no lymph nodes. Real nodes vary in number and position' });
      r.push({ label: 'Evidence', value: 'Benefits are mostly short-term (pain, relaxation, a feeling of ease); studies are often small and of low quality. The names, directions and order of the strokes are teaching convention' });
      out = r;
    };
    move = (t) => {
      tPlay = t;
      if (!st) return;
      if (t === undefined || t <= 0) { place(num('along', 40) / 100, 0); return; }
      const period = ({ effleurage: 5, petrissage: 9, tapotement: 4 } as Record<string, number>)[str('stroke', 'effleurage')] ?? 5;
      place(frac(t / period), t);
    };
  }

  // ================================================================================================ depth
  else if (mode === 'depth') {
    const col = new THREE.Group(); inner.add(col);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.12), mat(COL.hand, 0.95)); inner.add(hand);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 14), mat(0xdc2626, 0.95, false)); arrow.renderOrder = 12; inner.add(arrow);
    let dSink = 0;
    const K = 0.0065; // drawing metres per millimetre
    const MUSCLE = 40, BONE = 12, SKIN = 2; // drawn thicknesses (mm), a teaching drawing
    const TARGET: Record<string, { layer: 'fat' | 'muscle' | 'tendon'; text: string }> = {
      effleurage: { layer: 'fat', text: 'The skin and the fat just under it, where the superficial veins and lymph vessels run' },
      petrissage: { layer: 'muscle', text: 'The muscle belly itself' },
      tapotement: { layer: 'muscle', text: 'The skin and the muscle under it' },
      friction: { layer: 'tendon', text: 'A tendon or ligament, deep to the skin and fat (shown here as the top of the muscle layer)' },
    };
    update = () => {
      hideNames();
      while (col.children.length) { const c = col.children[0] as Mesh; col.remove(c); c.geometry.dispose(); }
      const fat = clamp(num('fat', 12), 3, 40);
      const pressure = str('pressure', 'medium');
      const stroke = str('stroke', 'effleurage');
      const layers: { id: string; t: number; c: number; label: string }[] = [
        { id: 'skin', t: SKIN, c: 0xe8b894, label: 'Skin' }, { id: 'fat', t: fat, c: 0xfde68a, label: 'Fat (subcutaneous)' }, { id: 'muscle', t: MUSCLE, c: 0xb4534a, label: 'Muscle' }, { id: 'bone', t: BONE, c: 0xe5e0d2, label: 'Bone' },
      ];
      // by teaching convention: light reaches the skin and the top of the fat; medium goes through the fat to the muscle surface; deep presses into the muscle
      const reach = pressure === 'light' ? 'skin' : pressure === 'medium' ? 'fat' : 'muscle';
      const reached = (id: string) => (reach === 'muscle') ? id !== 'bone' : reach === 'fat' ? id === 'skin' || id === 'fat' : id === 'skin';
      let y = 0; const mid: Record<string, number> = {};
      for (const l of layers) {
        const h = Math.max(l.t * K, 0.012);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.1), new THREE.MeshStandardMaterial({ color: l.c, roughness: 0.7, emissive: reached(l.id) ? 0x7c2d12 : 0x000000, emissiveIntensity: reached(l.id) ? 0.35 : 0 }));
        m.position.set(0, -(y + h / 2), 0); col.add(m); mid[l.id] = -(y + h / 2); y += h;
      }
      const skinH = Math.max(SKIN * K, 0.012), fatH = fat * K;
      const topY = 0;
      const sink = pressure === 'light' ? 0.004 : pressure === 'medium' ? 0.012 + Math.min(fatH * 0.3, 0.04) : 0.02 + Math.min(fatH * 0.55, 0.09);
      dSink = sink;
      hand.position.set(0, topY + 0.015 - sink, 0);
      arrow.position.set(0, topY + 0.07 - sink, 0); arrow.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI);
      const tg = TARGET[stroke] ?? TARGET.effleurage;
      const ty = tg.layer === 'fat' ? mid.fat : mid.muscle;
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.22, Math.max(tg.layer === 'fat' ? fatH : MUSCLE * K, 0.02) + 0.004, 0.12)), new THREE.LineBasicMaterial({ color: 0x7c3aed, depthTest: false }));
      edge.position.set(0, ty, 0); edge.renderOrder = 11; col.add(edge);
      const tot = SKIN + fat;
      name(V(0.11, mid.skin, 0.05), 'Skin'); name(V(0.11, mid.fat, 0.05), 'Fat'); name(V(0.11, mid.muscle, 0.05), 'Muscle'); name(V(0.11, mid.bone, 0.05), 'Bone');
      inner.position.set(0, (skinH + fatH + MUSCLE * K + BONE * K) / 2 - 0.02, 0);
      view.rotation.set(0.0, -0.5, 0, 'YXZ'); view.scale.setScalar(1.1);
      const hits = tg.layer === 'fat' ? reached('fat') : reached('muscle');
      const r: Readout[] = [];
      r.push({ label: 'Pressure', value: `${({ light: 'Light', medium: 'Medium', deep: 'Deep' } as Record<string, string>)[pressure] ?? 'Medium'}: by teaching convention it reaches ${reach === 'skin' ? 'the skin and the top of the fat' : reach === 'fat' ? 'through the fat to the surface of the muscle' : 'into the muscle'}` });
      r.push({ label: 'Layers (as drawn)', value: `Skin ${SKIN} mm and fat ${Math.round(fat)} mm: the muscle surface lies ${tot} mm below the skin in this drawing. These thicknesses are what you chose, not measurements of a person; they differ between people and body sites` });
      r.push({ label: `${stroke === 'friction' ? 'Friction' : stroke.charAt(0).toUpperCase() + stroke.slice(1)}: main target`, value: tg.text });
      r.push({ label: 'Does this pressure reach it?', value: hits ? 'Yes: the target layer is within the layers the pressure reaches' : `No: at this pressure the hand stays above the ${tg.layer === 'fat' ? 'fat' : 'muscle'}; use a firmer, slower pressure (never to pain) or a different stroke`, tone: hits ? 'ok' : 'warn' });
      if (fat >= 25) r.push({ label: 'Thick fat layer', value: 'With a thick fat layer the muscle lies further from the hand, so the same pressure reaches the fat more than the muscle; a broader hand or a slower, deeper stroke is used rather than a harder jab' });
      r.push({ label: 'What is not claimed', value: 'No depth in millimetres is given for any stroke: how far a hand reaches depends on the pressure, the contact area and the person. The picture shows the layers a stroke is meant to act on' });
      out = r;
    };
    move = (t) => {
      tPlay = t;
      // the hand presses in and lifts off (the layers do not change)
      const k = t === undefined || t <= 0 ? 1 : 0.5 - 0.5 * Math.cos(t * 2.4);
      hand.position.y = 0.015 - dSink * k; arrow.position.y = 0.07 - dSink * k;
    };
  }

  // ================================================================================================ friction
  else {
    const loadAll = async (reg: 'lower-limb' | 'upper-limb') => Promise.all([load(reg, 'skin'), load(reg, 'bone'), loadLm(reg)]);
    const [[lSkin, lBone, lLm], [aSkin, aBone, aLm]] = await Promise.all([loadAll('lower-limb'), loadAll('upper-limb')]);
    const structs: Record<string, Mesh[]> = {};
    await Promise.all(FRICTION_IDS.map(async (id) => { const f = FRICTION[id]; structs[id] = await load(f.region, f.file, f.mesh); }));
    const everything: Mesh[] = [...lSkin, ...lBone, ...aSkin, ...aBone, ...Object.values(structs).flat()];
    for (const m of everything) { m.visible = false; inner.add(m); }
    const fiberMat = new THREE.MeshBasicMaterial({ color: COL.tendon, depthTest: false, transparent: true, opacity: 0.9 });
    const sweepMat = new THREE.MeshBasicMaterial({ color: COL.sweep, depthTest: false, transparent: true, opacity: 0.95 });
    const wrongMat = new THREE.MeshBasicMaterial({ color: COL.wrong, depthTest: false, transparent: true, opacity: 0.95 });
    const fiberG = new THREE.Group(), sweepG = new THREE.Group(); inner.add(fiberG, sweepG);
    const finger = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat(COL.hand, 0.95, false)); finger.renderOrder = 12; inner.add(finger);
    type Geo = { c: THREE.Vector3; axis: THREE.Vector3; perp: THREE.Vector3; out: THREE.Vector3; site: THREE.Vector3; length: number; ok: boolean };
    const geoCache: Record<string, Geo> = {};
    const geo = (id: string): Geo => {
      if (geoCache[id]) return geoCache[id];
      const f = FRICTION[id], ms = structs[id] ?? [], ps = pts(ms), leg = f.region === 'lower-limb';
      if (!ps.length) return (geoCache[id] = { c: V(), axis: V(0, 1, 0), perp: V(1, 0, 0), out: V(0, 0, 1), site: V(), length: 0, ok: false });
      // the long axis of the mesh (power iteration on the covariance) is the direction of its fibres
      const c = ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / ps.length);
      let axis = V(0.3, 1, 0.2).normalize();
      for (let k = 0; k < 40; k++) { const n = V(); for (const p of ps) { const d = p.clone().sub(c); n.addScaledVector(d, d.dot(axis)); } axis = n.normalize(); }
      let lo = Infinity, hi = -Infinity; for (const p of ps) { const s = p.clone().sub(c).dot(axis); lo = Math.min(lo, s); hi = Math.max(hi, s); }
      const lms = leg ? lLm : aLm, nl = pick(lms, f.near) ?? ps[0];
      // the end of the mesh that is nearer the landmark; the site sits `offset` along from that end
      const endSign = nl.clone().sub(c).dot(axis) >= 0 ? 1 : -1;
      const sAt = endSign > 0 ? hi - f.offset : lo + f.offset;
      const onAxis = c.clone().addScaledVector(axis, sAt);
      // the surface point of the mesh near that place, on the side facing the skin (away from the bone)
      const skinP = pts(leg ? lSkin : aSkin);
      // outward = toward the nearest skin, the side the finger touches, taken at right angles to the fibres
      const ns = skinP.reduce((a, p) => (p.distanceTo(onAxis) < a.distanceTo(onAxis) ? p : a), skinP[0] ?? onAxis.clone().add(V(0, 0, 0.02)));
      const out = ns.clone().sub(onAxis); out.addScaledVector(axis, -out.dot(axis)); if (out.length() < 1e-5) out.set(0, 0, 1); out.normalize();
      let site = onAxis.clone(), bd = -Infinity;
      for (const p of ps) { if (Math.abs(p.clone().sub(c).dot(axis) - sAt) > 0.006) continue; const d = p.clone().sub(onAxis).dot(out); if (d > bd) { bd = d; site = p; } }
      const perp = axis.clone().cross(out).normalize();
      return (geoCache[id] = { c, axis, perp, out: perp.clone().cross(axis).normalize(), site: site.clone(), length: hi - lo, ok: true });
    };
    const drawBar = (g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, m: THREE.Material, r = 0.0022) => {
      const len = a.distanceTo(b); const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), m);
      cyl.position.copy(a).add(b).multiplyScalar(0.5); cyl.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); cyl.renderOrder = 10; g.add(cyl);
    };
    let curId = '', curRegion: 'lower-limb' | 'upper-limb' = 'lower-limb';
    const clear = (g: THREE.Group) => { while (g.children.length) { const c = g.children[0] as Mesh; g.remove(c); c.geometry.dispose(); } };
    update = () => {
      hideNames(); clear(fiberG); clear(sweepG);
      const id = FRICTION[str('structure', 'achilles')] ? str('structure', 'achilles') : 'achilles';
      const f = FRICTION[id]; const G = geo(id);
      curId = id; curRegion = f.region;
      const leg = f.region === 'lower-limb';
      for (const m of everything) m.visible = false;
      for (const m of leg ? lSkin : aSkin) { m.visible = true; m.material = mat(COL.skin, 0.15); m.renderOrder = 1; }
      for (const m of leg ? lBone : aBone) { m.visible = true; m.material = mat(COL.bone, 1); m.renderOrder = 2; }
      for (const m of structs[id] ?? []) { m.visible = true; m.material = mat(f.file === 'ligament' ? 0xfde68a : COL.muscle, 0.9); m.renderOrder = 4; }
      // frame: the site at the centre, enlarged
      inner.position.copy(G.site).negate();
      view.scale.setScalar(bool('close', true) ? 3.2 : 1.6);
      // turn the view so the surface the finger touches faces the viewer and the fibres run up the screen
      view.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(G.perp, G.axis, G.out).invert());
      const along = str('direction', 'across') === 'along';
      const sweepDir = along ? G.axis.clone() : G.perp.clone();
      const half = 0.012;
      // the fibres: the measured long axis drawn through the site; the sweep: where the finger goes
      drawBar(fiberG, G.site.clone().addScaledVector(G.axis, -0.03), G.site.clone().addScaledVector(G.axis, 0.03), fiberMat, 0.0016);
      drawBar(sweepG, G.site.clone().addScaledVector(sweepDir, -half), G.site.clone().addScaledVector(sweepDir, half), along ? wrongMat : sweepMat, 0.0026);
      const ang = Math.acos(clamp(Math.abs(sweepDir.dot(G.axis)), 0, 1)) / D2R;
      name(G.site.clone().addScaledVector(G.axis, 0.034), `Fibres: ${f.label}`);
      name(G.site.clone().addScaledVector(sweepDir, half + 0.006), along ? 'Finger: along the fibres (wrong)' : 'Finger: across the fibres');
      finger.scale.setScalar(0.0075);
      const place = (s: number) => finger.position.copy(G.site).addScaledVector(sweepDir, half * s).addScaledVector(G.axis.clone().cross(sweepDir).normalize(), 0.0);
      if (tPlay === undefined || tPlay <= 0) place(0); else place(Math.sin(tPlay * 5));
      const r: Readout[] = [];
      r.push({ label: 'Structure', value: `${f.label}: friction ${f.where}. Used in ${f.lesion}` });
      r.push({ label: 'Fibre direction (measured on the mesh)', value: G.ok ? `${cm(G.length)} cm of the structure on this model; its long axis is the fibre direction (orange line)` : 'The structure mesh did not load', tone: G.ok ? undefined : 'bad' });
      r.push({ label: 'Angle between the finger\'s sweep and the fibres', value: `${Math.round(ang)}°`, tone: ang > 75 ? 'ok' : 'bad' });
      r.push({ label: 'Transverse friction', value: along ? 'Along the fibres is not transverse friction: it glides over the fibres without moving them against one another. Switch back to "Across the fibres"' : 'In transverse friction (Cyriax) the fingertip sweeps across the fibres, to and fro, small and deep; the finger and the skin move together over the tissue beneath, so the skin is not rubbed' });
      r.push({ label: 'In practice (from the textbook)', value: 'The limb is placed so the structure can be reached and the right fibres are drawn out under the finger, the sweep is deep enough to reach the structure, and the session is brief; the exact position for each structure, the time and the number of sessions are taken from the text and the clinician\'s assessment, not from this drawing' });
      r.push({ label: 'Evidence', value: 'Systematic reviews of deep transverse friction for tendon problems have found little good evidence that it works better than other treatment; it is taught as a Cyriax technique and used with exercise and loading' });
      r.push({ label: 'Not shown', value: 'The skin thickness, the tendon sheath, nerves, vessels and the exact depth; the finger is a ball' });
      out = r;
      void curId; void curRegion; void notes;
    };
    move = (t) => {
      tPlay = t;
      const G = geo(curId || 'achilles');
      if (!G.ok) return;
      const f = FRICTION[curId || 'achilles'];
      void f;
      const along = str('direction', 'across') === 'along';
      const sweepDir = along ? G.axis.clone() : G.perp.clone();
      const s = t === undefined || t <= 0 ? 0 : Math.sin(t * 5);
      finger.position.copy(G.site).addScaledVector(sweepDir, 0.012 * s);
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
