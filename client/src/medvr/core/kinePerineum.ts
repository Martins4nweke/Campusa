// The perineum and the whole pelvis (stage 101), on the real female pelvis from the atlas (Z-Anatomy).
//   mode 'perineum'  seen from below (lithotomy): the superficial perineal muscles, the deep transverse perineal muscles,
//                    the levator ani and coccygeus, the urethra, vagina, rectum and clitoral parts. The urogenital and anal
//                    triangles are drawn between the pubic arch, the two ischial tuberosities and the tip of the coccyx
//                    (their sizes are measured on the bones). 3D, or a flat textbook-style diagram of the same view.
//   mode 'pelvis'    the pelvis from the front: bones, then joints and ligaments, then the muscles that floor it, then the
//                    organs, built up one step at a time.
// In both, "Name it" hides the names and shows letters (as in an examination figure) and the answers can be shown.
// Nothing here is moved or resized: it is the model as it is.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

type Mesh = THREE.Mesh;
type Landmark = { name: string; at: [number, number, number]; bone?: string; side?: string };
const D2R = Math.PI / 180;
const cm = (m: number) => (m * 100).toFixed(1);

const COL = {
  bone: 0xd6d3d1, ischio: 0xb91c1c, bulbo: 0xf97316, sup: 0x7c3aed, deep: 0x2563eb, eas: 0x16a34a,
  pubo: 0xe11d48, ilio: 0xfb7185, puborect: 0xbe123c, cocc: 0x92400e, urethra: 0x38bdf8, vagina: 0xf9a8d4, rectum: 0xb45309,
  clit: 0xfbbf24, bulb: 0xfde68a, body: 0x94a3b8, lig: 0x0f766e, obt: 0xa855f7, pir: 0x0891b2, bladder: 0xfde68a, uterus: 0xec4899,
};

/** What each muscle does and its nerve: the screen reads these (Gray's Anatomy; Moore). */
const MUSCLES: Record<string, { label: string; does: string }> = {
  ischio: { label: 'Ischiocavernosus', does: 'Presses the clitoral crus against the pubic arch; pudendal nerve (S2–S4)' },
  bulbo: { label: 'Bulbospongiosus', does: 'Narrows the vaginal opening and squeezes the vestibular bulb and gland; pudendal nerve (S2–S4)' },
  sup: { label: 'Superficial transverse perineal', does: 'Helps fix the perineal body; pudendal nerve (S2–S4)' },
  deep: { label: 'Deep transverse perineal', does: 'Steadies the perineal body with the urethral sphincter; pudendal nerve (S2–S4)' },
  eas: { label: 'External anal sphincter', does: 'Closes the anal canal by will; inferior rectal branch of the pudendal nerve (S2–S4)' },
  levator: { label: 'Levator ani (pubococcygeus, iliococcygeus, puborectalis)', does: 'Supports the pelvic organs and keeps the openings closed; puborectalis holds the angle of the rectum; nerve to levator ani (S3–S4)' },
  cocc: { label: 'Coccygeus', does: 'Supports the back of the floor and draws the coccyx forward; S4–S5' },
};

export async function buildPerineum(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'perineum');
  const root = new THREE.Group();
  const view = new THREE.Group(); // turned to the view
  const inner = new THREE.Group(); // the model, centred
  root.add(view);
  view.add(inner);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  const names = Array.from({ length: 16 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (p: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(root.worldToLocal(inner.localToWorld(p.clone())), t, true); };
  const hideNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  // ------------------------------------------------------------------------------------------------ loading
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async (file: string, re?: RegExp): Promise<Mesh[]> => {
    try {
      const g = await loader.loadAsync(`${base}/pelvis-female/${file}.glb`);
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
  const [bones, muscles, organs, ligs, lms] = await Promise.all([
    load('bone'),
    load('muscle'),
    load('organ', /^(Urinary bladder|Female urethra|Vagina|Rectum|Body of uterus|Cervix of uterus|Fundus of uterus|Lower uterine segment|Cornua of uterus|Body of clitoris|Glans of clitoris|Crus of clitoris|Bulb of vestibule)/),
    load('ligament', /^(Interpubic disc|Pubic symphysis|Inferior pubic ligament|Superior pubic ligament|Sacrospinous|Sacrotuberous|.*sacro-iliac ligament|Obturator membrane|Iliolumbar|Perineal body)/),
    (async () => { try { const r = await fetch(`${base}/pelvis-female/index.json`); return ((await r.json()).landmarks || []) as Landmark[]; } catch { return [] as Landmark[]; } })(),
  ]);
  const find = (ms: Mesh[], re: RegExp) => ms.filter((m) => re.test(m.name));
  const box = (ms: Mesh[]) => { const b = new THREE.Box3(); for (const m of ms) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!); } return b; };
  const centreOf = (ms: Mesh[]) => box(ms).getCenter(V());
  const lm = (n: string, side?: string) => { const l = lms.find((x) => x.name === n && (!side || x.side === side)); return l ? V(...l.at) : undefined; };
  const hipR = find(bones, /Hip bone \(right\)/), hipL = find(bones, /Hip bone \(left\)/);
  const pelvisBox = box([...hipR, ...hipL]);
  const centre = pelvisBox.getCenter(V());
  inner.position.copy(centre).negate();
  const midX = centre.x;

  const all = [...bones, ...muscles, ...organs, ...ligs];
  for (const m of all) { m.visible = false; inner.add(m); }

  // landmarks for the triangles and the letters
  const tubR = lm('Ischial tuberosity', 'r') ?? V(midX - 0.068, centre.y - 0.1, centre.z - 0.05);
  const tubL = lm('Ischial tuberosity', 'l') ?? V(midX + 0.068, centre.y - 0.1, centre.z - 0.05);
  const coccApex = lm('Apex of coccyx') ?? V(midX, tubR.y, tubR.z - 0.02);
  const hipPts = [...hipR, ...hipL].flatMap((m) => { const pa = m.geometry.getAttribute('position'); const r: THREE.Vector3[] = []; for (let i = 0; i < pa.count; i += 2) r.push(V(pa.getX(i), pa.getY(i), pa.getZ(i))); return r; });
  const midPts = hipPts.filter((p) => Math.abs(p.x - midX) < 0.014 && p.z > centre.z);
  const arch = midPts.length ? midPts.reduce((a, p) => (p.y < a.y ? p : a)) : V(midX, tubR.y, centre.z + 0.04);
  const between = distance(tubR, tubL);
  function distance(a: THREE.Vector3, b: THREE.Vector3) { return a.distanceTo(b); }
  const baseMid = tubR.clone().add(tubL).multiplyScalar(0.5);
  if (mode === 'perineum') inner.position.copy(V(midX, baseMid.y, (arch.z + coccApex.z) / 2)).negate();
  // the organs run far up the pelvis; in the perineum view only their lowest part is drawn
  const trimBelow = (ms: Mesh[], maxY: number) => {
    for (const m of ms) {
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const pa = src.getAttribute('position'); const keep: number[] = [];
      for (let i = 0; i + 2 < pa.count; i += 3) {
        const cy = (pa.getY(i) + pa.getY(i + 1) + pa.getY(i + 2)) / 3;
        if (cy <= maxY) for (let k = 0; k < 3; k++) keep.push(pa.getX(i + k), pa.getY(i + k), pa.getZ(i + k));
      }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); ng.computeVertexNormals();
      m.geometry = ng;
    }
  };
  const ugLen = Math.hypot(arch.y - baseMid.y, arch.z - baseMid.z), anLen = Math.hypot(coccApex.y - baseMid.y, coccApex.z - baseMid.z);

  // the triangles: a faint fill and a line, drawn just below the muscles (the side that faces the viewer from below)
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: number) => {
    const g = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    const off = V(0, -0.004, 0);
    geo.setFromPoints([a.clone().add(off), b.clone().add(off), c.clone().add(off)]);
    geo.setIndex([0, 1, 2]);
    geo.computeVertexNormals();
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    fill.renderOrder = 8;
    const pts = [a, b, c].map((p) => p.clone().add(off));
    const line = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const p0 = pts[i], p1 = pts[(i + 1) % 3];
      const len = p0.distanceTo(p1);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, len, 6), new THREE.MeshBasicMaterial({ color: col, depthTest: false }));
      cyl.position.copy(p0.clone().add(p1).multiplyScalar(0.5));
      cyl.quaternion.setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize());
      cyl.renderOrder = 9;
      line.add(cyl);
    }
    line.renderOrder = 9;
    g.add(fill, line);
    return g;
  };
  const triUG = tri(arch, tubR, tubL, 0x38bdf8), triAN = tri(coccApex, tubR, tubL, 0xfacc15);
  inner.add(triUG, triAN);

  // ------------------------------------------------------------------------------------------------ the groups
  const g = {
    bones, hips: [...hipR, ...hipL],
    ischio: find(muscles, /^Ischiocavernosus/), bulbo: find(muscles, /^Bulbospongiosus/), sup: find(muscles, /^Superficial transverse perineal/), deep: find(muscles, /^Deep transverse perineal/),
    eas: find(muscles, /^External anal sphincter/), pubo: find(muscles, /^Pubococcygeus/), ilio: find(muscles, /^Iliococcygeus/), puborect: find(muscles, /^Pubo-analis/), cocc: find(muscles, /^Coccygeus/), arch: find(muscles, /^Tendinous arch/),
    obt: find(muscles, /^Obturator internus/), pir: find(muscles, /^Piriformis/),
    urethra: find(organs, /^Female urethra/), vagina: find(organs, /^Vagina/), rectum: find(organs, /^Rectum/), bladder: find(organs, /^Urinary bladder/), uterus: find(organs, /uterus|Cornua/i),
    clit: find(organs, /clitoris/), bulb: find(organs, /^Bulb of vestibule/),
    body: find(ligs, /^Perineal body/), joints: find(ligs, /^(Interpubic disc|Pubic symphysis|Inferior pubic ligament|Superior pubic ligament)/), sij: find(ligs, /sacro-iliac|Iliolumbar/), sac: find(ligs, /^(Sacrospinous|Sacrotuberous)/), obtm: find(ligs, /^Obturator membrane/),
  };
  if (mode === 'perineum') trimBelow([...g.rectum, ...g.vagina, ...g.urethra], baseMid.y + 0.04);
  const levator = [...g.pubo, ...g.ilio, ...g.puborect, ...g.arch];

  const paint = (ms: Mesh[], c: number, flat: boolean, o = 1, order = 2) => {
    for (const m of ms) {
      m.visible = true;
      m.renderOrder = order;
      m.material = flat
        ? new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
    }
  };
  const off = () => { for (const m of all) m.visible = false; triUG.visible = false; triAN.visible = false; };

  // the letters for "Name it": P, Q, R ... then the answers
  type Item = { text: string; at: THREE.Vector3 };
  const letters = (items: Item[]) => {
    const quiz = bool('quiz', false), ans = bool('answers', false);
    items.forEach((it, i) => {
      const L = 'PQRSTUVWXYZ'[i] ?? String(i + 1);
      name(it.at, quiz ? (ans ? `${L}: ${it.text}` : L) : it.text);
    });
    return quiz;
  };
  const ctr = (ms: Mesh[], pick?: (a: THREE.Vector3, b: THREE.Vector3) => boolean) => {
    if (!ms.length) return undefined;
    const one = pick ? ms.reduce((a, b) => (pick(centreOf([a]), centreOf([b])) ? a : b)) : ms[0];
    return centreOf([one]);
  };
  const rightmost = (a: THREE.Vector3, b: THREE.Vector3) => a.x < b.x; // the patient's right is the smaller x

  let update: () => void = () => {};

  if (mode === 'perineum') {
    update = () => {
      off(); hideNames();
      const flat = str('look', '3d') === 'flat';
      const layer = str('layer', 'superficial');
      const showTri = bool('triangles', true);
      // from below: turn the model so the perineum faces the viewer, the front (pubis) at the top
      view.rotation.set(flat ? -Math.PI / 2 : -Math.PI / 2 + 0.5, flat ? 0 : 0.32, 0, 'YXZ');
      view.updateMatrixWorld(true);
      const sup = layer === 'superficial' || layer === 'all', deep = layer === 'deep' || layer === 'all', lev = layer === 'levator' || layer === 'all';
      paint(g.bones, COL.bone, flat, flat ? 0.55 : 0.3, 1);
      if (sup) { paint(g.ischio, COL.ischio, flat, 1, 4); paint(g.bulbo, COL.bulbo, flat, 1, 4); paint(g.sup, COL.sup, flat, 1, 4); paint(g.eas, COL.eas, flat, 1, 4); paint(g.clit, COL.clit, flat, 1, 3); paint(g.bulb, COL.bulb, flat, 1, 3); }
      if (deep) { paint(g.deep, COL.deep, flat, 1, 4); paint(g.body, COL.body, flat, 1, 4); if (!sup) paint(g.eas, COL.eas, flat, 1, 4); }
      if (lev) { paint(g.pubo, COL.pubo, flat, 1, 3); paint(g.ilio, COL.ilio, flat, 1, 3); paint(g.puborect, COL.puborect, flat, 1, 3); paint(g.cocc, COL.cocc, flat, 1, 3); paint(g.arch, COL.ilio, flat, 1, 3); if (!sup) paint(g.eas, COL.eas, flat, 1, 4); }
      paint(g.urethra, COL.urethra, flat, 1, 5); paint(g.vagina, COL.vagina, flat, sup || deep ? 0.8 : 0.9, 5); paint(g.rectum, COL.rectum, flat, 0.85, 5);
      triUG.visible = showTri; triAN.visible = showTri;

      const items: Item[] = [];
      const add = (text: string, ms: Mesh[], pick?: (a: THREE.Vector3, b: THREE.Vector3) => boolean) => { const c = ctr(ms, pick); if (c) items.push({ text, at: c }); };
      if (sup || (!deep && !lev)) add('Clitoris', g.clit.filter((m) => /Glans/.test(m.name)).length ? g.clit.filter((m) => /Glans/.test(m.name)) : g.clit);
      add('Urethra', g.urethra); add('Vagina', g.vagina);
      if (sup) { add('Ischiocavernosus', g.ischio, rightmost); add('Bulbospongiosus', g.bulbo, rightmost); add('Superficial transverse perineal', g.sup, rightmost); add('External anal sphincter', g.eas, rightmost); }
      if (deep) { add('Deep transverse perineal', g.deep, rightmost); add('Perineal body', g.body); if (!sup) add('External anal sphincter', g.eas, rightmost); }
      if (lev) { add('Pubococcygeus', g.pubo, rightmost); add('Iliococcygeus', g.ilio, rightmost); add('Coccygeus', g.cocc, rightmost); }
      items.push({ text: 'Ischial tuberosity', at: tubR.clone() }, { text: 'Tip of the coccyx', at: coccApex.clone() });
      if (showTri) { items.push({ text: 'Urogenital triangle', at: arch.clone().lerp(baseMid, 0.5) }, { text: 'Anal triangle', at: coccApex.clone().lerp(baseMid, 0.5) }); }
      const quiz = letters(items.slice(0, bool('quiz', false) ? 11 : 13));

      const r: Readout[] = [];
      r.push({ label: 'View', value: `The female perineum from below (as in lithotomy), the front at the top; layer: ${({ superficial: 'superficial muscles', deep: 'deep transverse perineal muscles and perineal body', levator: 'levator ani and coccygeus (the skin and superficial layers taken away)', all: 'all layers' } as Record<string, string>)[layer] ?? layer}` });
      if (quiz) r.push({ label: 'Name it', value: bool('answers', false) ? 'The answers are on the labels' : 'Name each structure marked with a letter, then turn on "Show the answers"' });
      r.push({ label: 'Interischial line (measured on the bones)', value: `${cm(between)} cm between the two ischial tuberosities: the base shared by both triangles` });
      r.push({ label: 'Urogenital triangle (front)', value: `Pubic arch in front, the ischial tuberosities at the sides; ${cm(ugLen)} cm from the interischial line to the pubic arch on this model. Holds the openings of the urethra and vagina and the superficial perineal muscles` });
      r.push({ label: 'Anal triangle (behind)', value: `The ischial tuberosities and the tip of the coccyx; ${cm(anLen)} cm from the interischial line to the coccyx. Holds the anus, the external anal sphincter and the ischio-anal fossae` });
      const shown: (keyof typeof MUSCLES)[] = [];
      if (sup) shown.push('ischio', 'bulbo', 'sup', 'eas');
      if (deep) shown.push('deep');
      if (lev) shown.push('levator', 'cocc');
      if (!quiz) for (const k of shown) r.push({ label: MUSCLES[k].label, value: MUSCLES[k].does });
      r.push({ label: 'Where they meet', value: 'The perineal body (central tendon of the perineum) is where bulbospongiosus, the transverse perineal muscles and the external anal sphincter meet; childbirth tears and an episiotomy cut through this area' });
      r.push({ label: 'Not shown', value: 'The skin, fat, the perineal membrane, nerves and vessels; the triangles are drawn between bony points to show the boundaries (the real boundaries are the same points)' });
      out = r;
    };
  } else {
    update = () => {
      off(); hideNames();
      const flat = str('look', '3d') === 'flat';
      const build = str('build', 'floor');
      const lvl = ['bones', 'joints', 'floor', 'organs'].indexOf(build);
      view.rotation.set(flat ? 0 : 0.22, flat ? 0 : -0.42, 0, 'YXZ');
      view.updateMatrixWorld(true);
      paint(g.bones, COL.bone, flat, lvl >= 2 ? 0.32 : 1, 1);
      if (lvl >= 1) { paint(g.joints, COL.lig, flat, 1, 3); paint(g.sij, 0x5eead4, flat, 0.55, 3); paint(g.sac, 0x0d9488, flat, 0.9, 3); paint(g.obtm, 0x99f6e4, flat, 0.35, 2); }
      if (lvl >= 2) {
        paint(g.pubo, COL.pubo, flat, 1, 3); paint(g.ilio, COL.ilio, flat, 1, 3); paint(g.puborect, COL.puborect, flat, 1, 3); paint(g.cocc, COL.cocc, flat, 1, 3); paint(g.arch, COL.ilio, flat, 1, 3);
        paint(g.obt, COL.obt, flat, 0.85, 3); paint(g.pir, COL.pir, flat, 0.85, 3);
        paint(g.eas, COL.eas, flat, 1, 4); paint(g.sup, COL.sup, flat, 1, 4); paint(g.deep, COL.deep, flat, 1, 4); paint(g.bulbo, COL.bulbo, flat, 1, 4); paint(g.ischio, COL.ischio, flat, 1, 4); paint(g.body, COL.body, flat, 1, 4);
      }
      if (lvl >= 3) { paint(g.bladder, COL.bladder, flat, 0.6, 5); paint(g.urethra, COL.urethra, flat, 1, 6); paint(g.vagina, COL.vagina, flat, 0.65, 5); paint(g.rectum, COL.rectum, flat, 0.65, 5); paint(g.uterus, COL.uterus, flat, 0.6, 5); }

      const L = (n: string, s?: string) => lm(n, s);
      const items: Item[] = [];
      const sym = centreOf(g.joints.filter((m) => /Interpubic|Pubic symphysis/.test(m.name)).length ? g.joints.filter((m) => /Interpubic|Pubic symphysis/.test(m.name)) : [...hipR]);
      items.push({ text: 'Pubic symphysis', at: sym });
      const aur = L('Auricular surface of sacrum', 'r') ?? L('Ala of sacrum', 'r');
      if (aur) items.push({ text: 'Sacroiliac joint', at: aur });
      const cx = bones.find((m) => /^Coccyx/.test(m.name));
      if (cx) items.push({ text: 'Coccyx', at: centreOf([cx]) });
      const sc = bones.find((m) => /^Sacrum/.test(m.name));
      if (sc) items.push({ text: 'Sacrum', at: centreOf([sc]).add(V(0, 0.03, 0)) });
      const ob = L('Obturator foramen', 'r'); if (ob) items.push({ text: 'Obturator foramen', at: ob });
      const ac = L('Acetabulum', 'r'); if (ac) items.push({ text: 'Acetabulum', at: ac });
      const asis = L('Anterior superior iliac spine', 'r'); if (asis) items.push({ text: 'Anterior superior iliac spine', at: asis });
      const isp = L('Ischial spine', 'r'); if (isp) items.push({ text: 'Ischial spine', at: isp });
      if (lvl >= 1) { const sp = ctr(g.sac.filter((m) => /Sacrospinous/.test(m.name)), rightmost); if (sp) items.push({ text: 'Sacrospinous ligament', at: sp }); }
      if (lvl >= 2) { const lv = ctr(levator.filter((m) => /Pubococcygeus|Iliococcygeus/.test(m.name)), rightmost); if (lv) items.push({ text: 'Levator ani', at: lv }); const oi = ctr(g.obt, rightmost); if (oi) items.push({ text: 'Obturator internus', at: oi }); }
      if (lvl >= 3) { const bl = ctr(g.bladder); if (bl) items.push({ text: 'Urinary bladder', at: bl }); }
      const quiz = letters(items.slice(0, 11));

      const asisR = L('Anterior superior iliac spine', 'r'), asisL = L('Anterior superior iliac spine', 'l');
      const r: Readout[] = [];
      r.push({ label: 'Built up to', value: ({ bones: 'The bones: two hip bones, the sacrum and the coccyx', joints: 'Bones, joints and ligaments (pubic symphysis, sacroiliac and the sacrospinous and sacrotuberous ligaments)', floor: 'Plus the muscles that floor and line the pelvis (levator ani, coccygeus, perineal muscles, obturator internus, piriformis); the bones are made see-through', organs: 'Plus the bladder, urethra, vagina, uterus and rectum' } as Record<string, string>)[build] ?? build });
      if (quiz) r.push({ label: 'Name it', value: bool('answers', false) ? 'The answers are on the labels' : 'Name each structure marked with a letter, then turn on "Show the answers"' });
      r.push({ label: 'Pelvic girdle', value: 'Two hip bones joined in front at the pubic symphysis and behind to the sacrum at the sacroiliac joints; it carries the weight of the trunk to the hip joints' });
      if (asisR && asisL) r.push({ label: 'Between the anterior superior iliac spines (measured)', value: `${cm(asisR.distanceTo(asisL))} cm` });
      r.push({ label: 'Between the ischial tuberosities (measured)', value: `${cm(between)} cm` });
      if (lvl >= 2) r.push({ label: 'The floor', value: 'Levator ani and coccygeus form the pelvic diaphragm, a sling that supports the organs; below it the perineal muscles close the outlet; obturator internus and piriformis line the walls and leave through the sciatic foramina' });
      r.push({ label: 'Not shown', value: 'The skin, fat, nerves and vessels' });
      out = r;
    };
  }

  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; update(); },
    animate() { /* a still model */ },
    readouts: () => out,
  };
}
void D2R;
