// Women's health (stage 99), on the real Z-Anatomy models. Two model frames are used and never mixed: the female pelvis
// (atlas pelvis-female) and the male trunk (abdomen, thorax, pelvis), which share one frame with each other.
//   mode 'diastasis'  the two rectus abdominis muscles and the linea alba of the abdomen. The gap between the recti
//                     (inter-recti distance) is measured on the muscles at three levels: 4.5 cm above, at and 4.5 cm below
//                     the umbilicus (drawn level with the L3-L4 disc). Pregnancy and after birth widen it (teaching sizes);
//                     the curl-up test narrows it and, when it is wide, the linea alba bulges.
//   mode 'fundal'     the uterus (drawn) rising out of the pelvis by week: at the symphysis at 12 weeks, the umbilicus at
//                     about 20 and the xiphoid at 36, dropping a little before birth; the tape from the top of the symphysis
//                     to the fundus over the bump (drawn so that it reads the textbook value, weeks in cm from 24 weeks).
//   mode 'supine'     lying on the back in later pregnancy: the uterus (drawn) sinks back onto the real inferior vena cava
//                     and aorta in front of the lumbar spine; a left tilt or lying on the side moves it off them.
//   mode 'prolapse'   the female pelvis: a cystocele (bladder), rectocele (rectum) or uterine prolapse bulging down the
//                     vagina, staged by where the leading point lies against the hymen (POP-Q stages 0 to 4).
//   mode 'labour'     the female pelvis: the obstetric diameters measured on the bones; the sacrum turns (nutation) and the
//                     coccyx moves back; a baby's head (drawn) descends and turns from across the inlet to front-to-back at
//                     the outlet.
//   mode 'pgp'        pelvic girdle pain and symphysis pubis dysfunction: the gap at the pubic symphysis in and out of
//                     pregnancy, the shear when standing on one leg, and the tests.
//   mode 'continence' stress and urge incontinence: a cough pushes the bladder down; with weak support the bladder neck
//                     drops and urine leaks; "the knack" (a pelvic floor squeeze before the cough) holds it; an urge is the
//                     bladder muscle contracting.
// Sizes of the movements (how far an organ descends, how much the symphysis opens, how far the uterus sinks) are teaching
// values and are said to be on screen. Distances between bony points are measured on the meshes.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { measureLine, nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const cm = (m: number) => (m * 100).toFixed(1);

type Mesh = THREE.Mesh;
type Landmark = { name: string; at: [number, number, number]; bone?: string; side?: string };

export async function buildWomen(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'diastasis');
  const root = new THREE.Group();
  const scene = new THREE.Group(); // everything that turns with the body (the 'supine' positions turn it)
  root.add(scene);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });

  // ---------------------------------------------------------------------------------------------------------- labels
  const names = Array.from({ length: 12 }, () => nameTag());
  const points = Array.from({ length: 5 }, () => pointMark('#0f172a', 0.0028));
  const measures = [measureLine('#2563eb'), measureLine('#0f766e'), measureLine('#7c3aed'), measureLine('#b45309'), measureLine('#be185d'), measureLine('#334155')];
  const arrows = [forceArrow('#dc2626', 0.0032), forceArrow('#2563eb', 0.0032), forceArrow('#0f766e', 0.0032)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { scene.add(n.object); labels.push(n.object); }
  for (const p of points) { scene.add(p.object, p.label); labels.push(p.label); }
  for (const m of measures) { scene.add(m.object, m.label); labels.push(m.label); }
  for (const a of arrows) { scene.add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { scene.add(t.object); labels.push(t.object); }
  const hideMarks = () => {
    for (const n of names) n.object.visible = false;
    for (const p of points) p.set(V(), '', false);
    for (const m of measures) m.set(V(), V(), '', false);
    for (const a of arrows) a.set(V(), V(), '', false);
    for (const t of notes) t.set(V(), '', false);
  };
  let nameI = 0;
  const name = (at: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(at, t, true); };

  // ---------------------------------------------------------------------------------------------------------- loading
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
  const landmarks = async (region: string): Promise<Landmark[]> => {
    try { const r = await fetch(`${base}/${region}/index.json`); const j = await r.json(); return (j.landmarks || []) as Landmark[]; } catch { return []; }
  };
  const ptsOf = (m: Mesh, step = 1): THREE.Vector3[] => {
    const pa = m.geometry.getAttribute('position');
    const r: THREE.Vector3[] = [];
    for (let i = 0; i < pa.count; i += step) r.push(V(pa.getX(i), pa.getY(i), pa.getZ(i)));
    return r;
  };
  const box = (ms: Mesh[]) => { const b = new THREE.Box3(); for (const m of ms) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!); } return b; };
  const centreOf = (ms: Mesh[]) => box(ms).getCenter(V());
  const find = (ms: Mesh[], re: RegExp) => ms.filter((m) => re.test(m.name));
  const first = (ms: Mesh[], re: RegExp) => ms.find((m) => re.test(m.name));
  const show = (ms: Mesh[], c: number, o: number, order = 2) => { for (const m of ms) { m.material = mat(c, o); m.renderOrder = order; scene.add(m); } };
  /** a mesh whose vertices can be moved and put back */
  const soft = (m: Mesh) => {
    const pa = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const orig = Float32Array.from(pa.array as ArrayLike<number>);
    return {
      m,
      orig,
      count: pa.count,
      get: (i: number) => V(orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]),
      apply(f: (p: THREE.Vector3, i: number) => THREE.Vector3) {
        const a = pa.array as Float32Array;
        for (let i = 0; i < pa.count; i++) {
          const q = f(V(orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]), i);
          a[i * 3] = q.x; a[i * 3 + 1] = q.y; a[i * 3 + 2] = q.z;
        }
        pa.needsUpdate = true;
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingBox();
        m.geometry.computeBoundingSphere();
      },
    };
  };
  type Soft = ReturnType<typeof soft>;
  const ellipsoid = (c: number, o: number) => { const e = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), mat(c, o)); e.renderOrder = 4; scene.add(e); return e; };
  let freeLine: THREE.Mesh | undefined;
  /** a tape along points (a thin tube, drawn over everything) */
  const drawLine = (pts: THREE.Vector3[], colour: number) => {
    if (freeLine) { scene.remove(freeLine); freeLine.geometry.dispose(); freeLine = undefined; }
    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts);
    freeLine = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.004, 8, false), new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.95 }));
    freeLine.renderOrder = 12;
    scene.add(freeLine);
  };

  const BONE = 0xe9dfc9;
  let update: () => void = () => {};

  // ================================================================================================= male trunk models
  const trunk = async (withMuscles: boolean, vessels: boolean) => {
    const [abBones, thBones, pvBones, muscles, arteries, veins] = await Promise.all([
      load('abdomen', 'bone'),
      load('thorax', 'bone', /rib|Costal cartilage|sternum|Xiphoid|Vertebra T(9|1[0-2])/i),
      load('pelvis', 'bone', /Hip bone|Sacrum|Coccyx/),
      withMuscles ? load('abdomen', 'muscle', /Rectus abdominis|Linea alba|Pyramidalis|Transversus abdominis/) : Promise.resolve([] as Mesh[]),
      vessels ? load('abdomen', 'artery', /^(Abdominal aorta|Common iliac artery)/) : Promise.resolve([] as Mesh[]),
      vessels ? load('abdomen', 'vein', /^(Inferior vena cava|Common iliac vein)/) : Promise.resolve([] as Mesh[]),
    ]);
    const ribs = thBones.filter((m) => !/^(First|Second|Third|Fourth) rib|of (first|second|third|fourth) rib/i.test(m.name));
    const L3 = first(abBones, /^Vertebra L3$/), L4 = first(abBones, /^Vertebra L4$/);
    const yU = L3 && L4 ? (centreOf([L3]).y + centreOf([L4]).y) / 2 : 1.0;
    const hips = find(pvBones, /Hip bone/);
    const midX = hips.length ? centreOf(hips).x : 0;
    // top of the pubic symphysis: the highest hip bone point near the midline at the front
    let sym = V(midX, 0.85, 0.05);
    for (const h of hips) for (const p of ptsOf(h, 2)) if (Math.abs(p.x - midX) < 0.012 && p.z > 0.02 && p.y > sym.y - 0.2 && (sym.z === 0.05 || p.y > sym.y)) sym = p;
    const xiph = (() => { const x = first(thBones, /Xiphoid/); if (!x) return V(midX, 1.13, 0.1); return ptsOf(x).reduce((a, p) => (p.y < a.y ? p : a)); })();
    // the front of the lumbar bodies at a height (where the vessels lie on the spine)
    const lumbar = find(abBones, /^Vertebra L[1-5]$/);
    const spineFront = (y: number) => {
      let z = -Infinity;
      for (const v of lumbar) for (const p of ptsOf(v, 3)) if (Math.abs(p.y - y) < 0.012 && Math.abs(p.x - midX) < 0.025) z = Math.max(z, p.z);
      return z === -Infinity ? 0 : z;
    };
    return { abBones, ribs, pvBones, muscles, arteries, veins, yU, midX, sym, xiph, lumbar, spineFront, L3, L4 };
  };

  /** the uterus (drawn) at a week: its fundus level and size, and the tape from the top of the symphysis over the bump */
  const uterusAt = (week: number, T: { sym: THREE.Vector3; xiph: THREE.Vector3; yU: number; midX: number; spineFront: (y: number) => number }) => {
    const yS = T.sym.y, yUm = T.yU, yX = T.xiph.y;
    const w = clamp(week, 6, 40);
    let yF: number;
    if (w <= 12) yF = yS + (w - 12) * 0.006;
    else if (w <= 20) yF = yS + ((w - 12) / 8) * (yUm - yS);
    else if (w <= 36) yF = yUm + ((w - 20) / 16) * (yX - yUm);
    else yF = yX - ((w - 36) / 4) * 0.035; // drops a little as the head goes down into the pelvis
    const yB = yS - 0.035;
    const b = (yF - yB) / 2, cy = (yF + yB) / 2;
    const a = Math.max(0.025, 0.55 * b + 0.02);
    const back = T.spineFront(clamp(cy, yS + 0.02, yUm + 0.05)) + 0.022; // in front of the spine and the vessels
    // the tape: top of the symphysis, then over the front of the uterus to the fundus
    const tapeOf = (c: number) => {
      const cz = back + c;
      const pts: THREE.Vector3[] = [T.sym.clone()];
      const s0 = clamp((yS - cy) / b, -0.999, 0.999);
      const p0 = Math.asin(s0);
      for (let i = 0; i <= 30; i++) {
        const ph = p0 + ((Math.PI / 2 - p0) * i) / 30;
        pts.push(V(T.midX, cy + b * Math.sin(ph), cz + c * Math.cos(ph)));
      }
      let L = 0;
      for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
      return { pts, L };
    };
    const c = Math.max(0.025, 0.42 * b + 0.015);
    const tape = tapeOf(c);
    return { yF, yB, cy, a, b, c, cz: back + c, back, tape, fundus: V(T.midX, yF, back + c * 0.15) };
  };

  // ================================================================================================= diastasis recti
  if (mode === 'diastasis') {
    const T = await trunk(true, false);
    show([...T.abBones, ...T.ribs, ...T.pvBones], BONE, 0.3, 1);
    const ra = find(T.muscles, /Rectus abdominis/), la = first(T.muscles, /Linea alba/);
    const tra = find(T.muscles, /Transversus abdominis/), pyr = find(T.muscles, /Pyramidalis/);
    show(ra, 0xdc2626, 0.92, 3);
    if (la) show([la], 0xf8fafc, 0.95, 4);
    show(tra, 0xf59e0b, 0.28, 2);
    show(pyr, 0xdc2626, 0.5, 3);
    const raR = ra.find((m) => /right/.test(m.name)), raL = ra.find((m) => /left/.test(m.name));
    const sR = raR ? soft(raR) : undefined, sL = raL ? soft(raL) : undefined, sA = la ? soft(la) : undefined;
    const mid = centreOf(ra.length ? ra : T.abBones);
    root.position.copy(mid).negate();
    // the gap between the medial edges at a height, measured on the muscles as they are now
    const edges = (y: number) => {
      let xr = -Infinity, xl = Infinity, z = -Infinity;
      if (raR) for (const p of ptsOf(raR)) if (Math.abs(p.y - y) < 0.008) { xr = Math.max(xr, p.x); z = Math.max(z, p.z); }
      if (raL) for (const p of ptsOf(raL)) if (Math.abs(p.y - y) < 0.008) { xl = Math.min(xl, p.x); z = Math.max(z, p.z); }
      return { xr, xl, z, gap: xl - xr };
    };
    const yU = T.yU;
    const g0 = new Map<number, number>();
    const gap0 = (y: number) => {
      const k = Math.round(y * 200);
      if (!g0.has(k)) { const g = edges(k / 200).gap; g0.set(k, Number.isFinite(g) ? Math.max(0.002, g) : 0.01); } // past the ends of the recti
      return g0.get(k)!;
    };
    for (let y = yU - 0.2; y <= yU + 0.25; y += 0.005) gap0(y);
    const G0u = gap0(yU);
    const STATES: Record<string, { label: string; gap: number; text: string }> = {
      none: { label: 'Not pregnant', gap: 0, text: 'The recti lie close together, joined by the narrow linea alba.' },
      late: { label: 'Late pregnancy (about 35 weeks)', gap: 0.045, text: 'The growing uterus stretches the abdominal wall; the linea alba widens and thins and the recti move apart.' },
      sixweeks: { label: '6 weeks after birth', gap: 0.035, text: 'The gap is often still wide in the first weeks after birth and narrows over the following months.' },
      year: { label: '12 months after birth, still present', gap: 0.03, text: 'In about a third of women a diastasis is still present a year after the birth (Sperstad et al. 2016).' },
    };
    update = () => {
      const st = STATES[str('state', 'late')] ?? STATES.late;
      const curl = bool('curl', false);
      const cc = tAnim === undefined ? (curl ? 1 : 0) : 0.5 - 0.5 * Math.cos((tAnim / 3) * Math.PI * 2);
      const extraU = Math.max(0, st.gap - G0u);
      const prof = (y: number) => Math.exp(-(((y - (yU + 0.015)) / 0.11) ** 2));
      const narrow = 1 - 0.25 * cc; // the curl-up pulls the recti together (Lee and Hodges 2016)
      const extra = (y: number) => extraU * prof(y) * narrow;
      const yLow = T.sym.y;
      const shorten = (p: THREE.Vector3) => { if (cc <= 0) return p; const k = clamp((p.y - yLow) / 0.35, 0, 1); p.y -= 0.02 * cc * k; p.z += 0.006 * cc * Math.sin(k * Math.PI); return p; };
      sR?.apply((p) => shorten(V(p.x - extra(p.y) / 2, p.y, p.z)));
      sL?.apply((p) => shorten(V(p.x + extra(p.y) / 2, p.y, p.z)));
      const wide = extraU * narrow;
      sA?.apply((p) => {
        const g = gap0(p.y);
        const q = V(T.midX + (p.x - T.midX) * ((g + extra(p.y)) / g), p.y, p.z);
        // doming: a wide, thin linea alba bulges forward when the recti contract
        if (cc > 0 && wide > 0.015) q.z += 0.012 * cc * prof(p.y) * clamp((wide - 0.015) / 0.02, 0, 1);
        return shorten(q);
      });
      hideMarks(); nameI = 0;
      const r: Readout[] = [];
      const lv = [[yU + 0.045, '4.5 cm above the umbilicus'], [yU, 'At the umbilicus'], [yU - 0.045, '4.5 cm below the umbilicus']] as const;
      const gaps: number[] = [];
      lv.forEach(([y, lab], i) => {
        const e = edges(y);
        const g = Math.max(0, e.gap);
        gaps.push(g);
        const fw = g / 0.015;
        measures[i].set(V(e.xr, y, e.z + 0.004), V(e.xl, y, e.z + 0.004), `${lab}: ${cm(g)} cm (about ${fw < 0.5 ? 'less than 1' : Math.round(fw)} finger width${Math.round(fw) === 1 ? '' : 's'})`, true);
      });
      const eU = edges(yU);
      points[0].set(V(T.midX, yU, eU.z + 0.006), 'Umbilicus (drawn, level with the L3-L4 disc)', true);
      if (raR) name(centreOf([raR]).add(V(-0.02, 0.06, 0.02)), 'Rectus abdominis (right)');
      if (raL) name(centreOf([raL]).add(V(0.02, 0.06, 0.02)), 'Rectus abdominis (left)');
      if (la) name(V(T.midX, yU + 0.11, edges(yU + 0.11).z + 0.005), 'Linea alba');
      if (tra.length) name(centreOf([tra[0]]).add(V(0, -0.04, 0)), 'Transversus abdominis');
      const maxFw = Math.max(...gaps) / 0.015;
      notes[0].set(V(T.midX, yU + 0.2, eU.z), `${st.label}${cc > 0.5 ? ': curl-up' : ''}`, true);
      if (cc > 0.5 && wide > 0.015) notes[1].set(V(T.midX + 0.08, yU + 0.02, eU.z + 0.02), 'Doming: the thin linea alba bulges between the recti', true);
      r.push({ label: 'State', value: `${st.label}. ${st.text}` });
      r.push({ label: 'Gap between the recti (inter-recti distance)', value: lv.map(([, lab], i) => `${lab}: ${cm(gaps[i])} cm`).join('; ') + ` (measured between the inner edges of the muscles on the model; a finger width is taken as 1.5 cm). Widest: about ${Math.max(1, Math.round(maxFw))} finger width${Math.max(1, Math.round(maxFw)) === 1 ? '' : 's'}.` });
      r.push({ label: 'Diastasis?', value: maxFw >= 2 ? 'Yes: a gap of 2 finger widths or more at any of the three levels counts as a diastasis in the study by Sperstad et al. (2016).' : 'No: under 2 finger widths at all three levels.' });
      r.push({ label: 'The curl-up test', value: 'Lying on the back with the knees bent, the person lifts the head and shoulders until the shoulder blades leave the couch; the examiner lays the fingers across the midline at the three levels and counts the finger widths between the inner edges of the recti.' + (cc > 0.5 ? ' Curling up pulls the recti together' + (wide > 0.015 ? '; when the linea alba is thin and wide it also bulges (doming), so the narrower gap is not the whole story (Lee and Hodges 2016).' : '.') : '') });
      r.push({ label: 'How common', value: 'In one cohort of 300 first-time mothers, a diastasis was found in 33% at 21 weeks of pregnancy, 60% at 6 weeks after birth, 45% at 6 months and 33% at 12 months (Sperstad et al. 2016).' });
      r.push({ label: 'Not shown', value: 'The skin, fat and rectus sheath; the umbilicus is drawn at the L3-L4 level. The widths drawn for pregnancy and after birth are teaching values, not measurements.' });
      out = r;
    };
  }

  // ================================================================================================= fundal height
  if (mode === 'fundal' || mode === 'supine') {
    const T = await trunk(false, mode === 'supine');
    show([...T.abBones, ...T.ribs, ...T.pvBones], BONE, mode === 'supine' ? 0.55 : 0.35, 1);
    const ut = ellipsoid(0xec4899, 0.42);
    if (mode === 'fundal') {
      const mid = V(T.midX, (T.sym.y + T.xiph.y) / 2, T.sym.z);
      root.position.copy(mid).negate();
      update = () => {
        const week = clamp(num('week', 28), 8, 40);
        const U = uterusAt(week, T);
        ut.scale.set(U.a, U.b, U.c);
        ut.position.set(T.midX, U.cy, U.cz);
        hideMarks(); nameI = 0;
        const tapeOn = bool('tape', true);
        drawLine(tapeOn ? U.tape.pts : [], 0x2563eb);
        const top = U.tape.pts[U.tape.pts.length - 1];
        points[0].set(T.sym.clone().add(V(0, 0, 0.004)), 'Top of the pubic symphysis', true);
        // the umbilicus on the front of the bump when the uterus reaches it, else on a flat abdominal wall
        const vu = (T.yU - U.cy) / U.b;
        const zU = Math.abs(vu) < 1 ? Math.max(U.cz + U.c * Math.sqrt(1 - vu * vu), T.spineFront(T.yU) + 0.09) : T.spineFront(T.yU) + 0.09;
        points[1].set(V(T.midX, T.yU, zU + 0.004), 'Umbilicus (drawn, level with the L3-L4 disc)', true);
        points[2].set(T.xiph.clone().add(V(0, 0, 0.005)), 'Xiphoid process', true);
        points[3].set(top.clone(), 'Fundus (the top of the uterus)', true);
        name(V(T.midX + U.a * 0.7, U.cy, U.cz), 'Uterus (drawn)');
        if (T.L3) name(centreOf([T.L3]).add(V(0, 0, -0.02)), 'Lumbar spine (L3)');
        if (tapeOn) notes[0].set(U.tape.pts[Math.floor(U.tape.pts.length * 0.6)].clone().add(V(0.02, 0, 0.01)), week >= 24 ? `Expected tape: about ${week} cm (± 2)` : 'Before 24 weeks the level is judged, not taped', true);
        const lvl = week < 12 ? 'still inside the pelvis, not felt above the symphysis' : week < 16 ? 'just above the symphysis' : week < 20 ? 'between the symphysis and the umbilicus' : week < 24 ? 'at about the umbilicus' : week < 36 ? 'between the umbilicus and the xiphoid' : week < 38 ? 'at the xiphoid' : 'a little lower than at 36 weeks as the head moves down into the pelvis';
        const r: Readout[] = [];
        r.push({ label: 'Week', value: `${week} weeks: the fundus is ${lvl}.` });
        r.push({ label: 'Landmarks', value: 'About 12 weeks: at the symphysis. About 20 weeks: at the umbilicus. About 36 weeks: at the xiphoid. Near term the head moves down into the pelvis and the fundus drops a little.' });
        r.push({ label: 'Symphysis-fundal height', value: week >= 24 ? `Expected about ${week} cm (± 2 cm): from about 24 weeks the height in centimetres is about the week of pregnancy. The tape on this drawing is ${Math.round(U.tape.L * 100)} cm because the skeleton is a tall male one; on a woman of average size it reads close to the week.` : 'Taped and plotted from 24 weeks; before that the level is judged against the symphysis and the umbilicus.' });
        r.push({ label: 'In practice', value: 'Measured from the top of the symphysis to the fundus with the tape\'s numbers face down, and plotted on a growth chart at each appointment from 24 weeks (NICE 2021). A single low value, or growth that slows or stops on the chart, leads to an ultrasound scan of the baby\'s growth (RCOG 2014).' });
        r.push({ label: 'Not shown', value: 'The baby, the placenta, the skin and the abdominal wall. The uterus is a drawn shape whose height by week follows the textbook landmarks; the bones are from a male skeleton.' });
        out = r;
      };
    } else {
      // ----- lying on the back in later pregnancy
      const ivc = first(T.veins, /^Inferior vena cava/), ao = first(T.arteries, /^Abdominal aorta/);
      show(T.veins, 0x2563eb, 0.95, 3);
      show(T.arteries, 0xdc2626, 0.95, 3);
      const sV = ivc ? soft(ivc) : undefined, sAo = ao ? soft(ao) : undefined;
      // late in pregnancy the uterus is broad and its back lies flat on the spine: the back half of the drawn shape is
      // flattened (the same shape is used for the contact below)
      const FLAT = 0.18;
      const backOf = (k: number) => Math.pow(Math.max(0, k), FLAT);
      {
        const pa = ut.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); if (z < 0) pa.setZ(i, -backOf(1 - x * x - y * y)); }
        pa.needsUpdate = true; ut.geometry.computeVertexNormals();
      }
      const mid = V(T.midX, T.yU - 0.02, T.spineFront(T.yU));
      root.position.set(0, 0, 0);
      scene.position.copy(mid).negate();
      const pivot = new THREE.Group(); // turns the body to the chosen position about its long axis
      root.remove(scene); pivot.add(scene); root.add(pivot);
      const POS: Record<string, { label: string; roll: number }> = {
        supine: { label: 'Lying flat on the back', roll: 0 },
        tilt: { label: 'Left lateral tilt, 15° (a wedge under the right hip)', roll: -15 },
        left: { label: 'Lying on the left side', roll: -90 },
        right: { label: 'Lying on the right side', roll: 90 },
      };
      // the most a vessel is narrowed front to back, slice by slice (1 cm slices) along its length
      const squeezed = (s: Soft | undefined) => {
        if (!s) return 0;
        const pa = s.m.geometry.getAttribute('position');
        const sl = new Map<number, [number, number, number, number]>(); // z min and max, before and after
        for (let i = 0; i < s.count; i++) {
          const k = Math.round(s.orig[i * 3 + 1] * 100);
          const e = sl.get(k) ?? [Infinity, -Infinity, Infinity, -Infinity];
          const z0 = s.orig[i * 3 + 2], z1 = pa.getZ(i);
          e[0] = Math.min(e[0], z0); e[1] = Math.max(e[1], z0); e[2] = Math.min(e[2], z1); e[3] = Math.max(e[3], z1);
          sl.set(k, e);
        }
        let worst = 0;
        for (const e of sl.values()) { const d0 = e[1] - e[0], d1 = e[3] - e[2]; if (d0 > 0.004) worst = Math.max(worst, 1 - d1 / d0); }
        return Math.round(100 * worst);
      };
      update = () => {
        const p = POS[str('position', 'supine')] ?? POS.supine;
        const week = clamp(num('week', 34), 16, 40);
        // the body lies with its front up, seen from the feet; then it rolls to the side chosen
        pivot.rotation.set(-90 * D2R, 0, 0);
        const roll = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), p.roll * D2R);
        pivot.quaternion.premultiply(roll);
        pivot.updateMatrixWorld(true);
        // gravity in the body's own frame
        const gB = V(0, -1, 0).applyQuaternion(pivot.quaternion.clone().invert());
        const U = uterusAt(week, T);
        const sink = 0.03 * clamp((week - 16) / 18, 0, 1); // teaching: how far the heavy uterus can sink toward the floor
        const cx = T.midX + gB.x * sink * 2.2; // it slides sideways more easily than it sinks back (teaching value)
        // lying toward the right, the soft uterus also sags back onto the vena cava, which lies on the right of the spine
        // (teaching value): this is why the left side is advised
        let cz = U.cz + gB.z * sink - 0.35 * sink * Math.max(0, -gB.x);
        // it cannot pass through the spine
        const minBack = T.spineFront(U.cy) + 0.004;
        if (cz - U.c < minBack) cz = minBack + U.c;
        ut.scale.set(U.a, U.b, U.c);
        ut.position.set(cx, U.cy, cz);
        // vessels in front of the spine are pressed back to the uterus's back surface where it lies over them
        const press = (s: Soft | undefined, give: number) => s?.apply((q) => {
          const u = (q.x - cx) / U.a, v = (q.y - U.cy) / U.b;
          const k = 1 - u * u - v * v;
          if (k <= 0) return q;
          const zBack = cz - U.c * backOf(k);
          if (q.z <= zBack) return q;
          const floor = T.spineFront(q.y) - 0.002;
          const target = Math.max(zBack, floor);
          return V(q.x, q.y, q.z - (q.z - target) * give);
        });
        press(sV, 1);
        press(sAo, 0.5); // the aorta's thick wall gives less (teaching value)
        const sqV = squeezed(sV), sqA = squeezed(sAo);
        hideMarks(); nameI = 0;
        if (ivc) name(centreOf([ivc]).add(V(-0.01, -0.03, 0)), 'Inferior vena cava');
        if (ao) name(centreOf([ao]).add(V(0.01, -0.03, 0)), 'Abdominal aorta');
        name(V(cx + U.a * 0.6, U.cy + U.b * 0.3, cz), `Uterus (drawn, ${week} weeks)`);
        if (T.L3) name(centreOf([T.L3]).add(V(0.03, 0, -0.02)), 'Lumbar spine (L3)');
        // gravity, drawn from the uterus in the body's frame
        const gArrow = gB.clone().setY(0).normalize().multiplyScalar(0.06);
        arrows[0].set(V(cx, U.cy + U.b * 0.5, cz + U.c * 0.2), gArrow, 'Weight of the uterus (gravity)', gArrow.length() > 0.01);
        notes[0].set(V(T.midX, U.cy + U.b + 0.03, cz), `${p.label}: inferior vena cava narrowed by ${Math.max(0, sqV)}%`, true);
        const r: Readout[] = [];
        r.push({ label: 'Position', value: `${p.label}, ${week} weeks. Seen from the feet: the patient's right is on the left of the picture.` });
        r.push({ label: 'Vessels', value: `The inferior vena cava lies on the right of the spine, the aorta on the left. In this position the drawn uterus narrows the vena cava by about ${Math.max(0, sqV)}% and the aorta by about ${Math.max(0, sqA)}% (measured on the model; how far the uterus sinks is a teaching value).` });
        r.push({ label: 'Why it matters', value: 'Pressing on the vena cava lowers the blood returning to the heart, so the heart pumps less; some women lying flat late in pregnancy feel faint, sick, sweaty or breathless, and the blood flow to the uterus can fall (supine hypotensive syndrome; Kinsella and Lohmann 1994). Turning onto the left side relieves it.' });
        r.push({ label: 'Which side', value: 'A 15° left tilt moves the uterus only part of the way off the vena cava. Lying on the left side relieves it most; on the right side the uterus still sags toward the vena cava, which lies on the right of the spine.' });
        r.push({ label: 'Exercise in pregnancy', value: 'Pregnant and postpartum women are advised at least 150 minutes of moderate activity a week (WHO 2020). After about 20 weeks, avoid long periods lying flat on the back during exercise; use side lying, sitting or a tilt. Stop and seek advice with vaginal bleeding, regular painful contractions, fluid leaking, dizziness or fainting, chest pain, a headache, calf pain or swelling, or breathlessness before exertion (ACOG 2020).' });
        r.push({ label: 'Not shown', value: 'The baby, placenta, skin and abdominal wall; the uterus is a drawn shape and its sinking a teaching value; the vessels and spine are real (male model).' });
        out = r;
      };
    }
  }

  // ================================================================================================= female pelvis
  if (mode === 'prolapse' || mode === 'labour' || mode === 'pgp' || mode === 'continence') {
    const [bones, organs, muscles, ligs, lms] = await Promise.all([
      load('pelvis-female', 'bone'),
      load('pelvis-female', 'organ', /^(Urinary bladder|Female urethra|Vagina|Rectum|Body of uterus|Cervix of uterus|Fundus of uterus|Lower uterine segment|Cornua of uterus|Sigmoid colon)/),
      load('pelvis-female', 'muscle', /^(Pubococcygeus|Iliococcygeus|Pubo-analis|Coccygeus)/),
      load('pelvis-female', 'ligament', /^(Interpubic disc|Pubic symphysis|Sacrospinous|Sacrotuberous|Perineal body)/),
      landmarks('pelvis-female'),
    ]);
    const hipR = first(bones, /Hip bone \(right\)/), hipL = first(bones, /Hip bone \(left\)/);
    const sacrum = first(bones, /^Sacrum/), coccyx = first(bones, /^Coccyx/), l5 = first(bones, /Vertebra L5/);
    const lm = (n: string, side?: string) => lms.find((l) => l.name === n && (!side || l.side === side));
    const lmV = (n: string, side?: string) => { const l = lm(n, side); return l ? V(...l.at) : undefined; };
    const pelvisBox = box([hipR, hipL].filter(Boolean) as Mesh[]);
    const midX = pelvisBox.getCenter(V()).x;
    root.position.copy(pelvisBox.getCenter(V())).negate();
    const uterus = find(organs, /uterus|Cervix|Cornua/);
    const bladder = first(organs, /Urinary bladder/), urethra = first(organs, /Female urethra/), vagina = first(organs, /^Vagina/), rectum = first(organs, /^Rectum/);
    const levator = muscles;
    // points on the symphysis: the midline hip bone points at the front
    const hipPts = [...(hipR ? ptsOf(hipR, 2) : []), ...(hipL ? ptsOf(hipL, 2) : [])];
    const midPts = hipPts.filter((p) => Math.abs(p.x - midX) < 0.012 && p.z > pelvisBox.getCenter(V()).z);
    const symTop = midPts.reduce((a, p) => (p.y > a.y ? p : a), midPts[0] ?? V());
    const symBot = midPts.reduce((a, p) => (p.y < a.y ? p : a), midPts[0] ?? V());

    // ------------------------------------------------------------------------- prolapse and continence
    if (mode === 'prolapse' || mode === 'continence') {
      show([...bones], BONE, 0.22, 1);
      show(levator, 0xdc2626, 0.35, 2);
      show(find(ligs, /Perineal body/), 0x94a3b8, 0.6, 2);
      if (bladder) show([bladder], 0xfde68a, 0.75, 5);
      if (urethra) show([urethra], 0x38bdf8, 0.95, 6);
      if (vagina) show([vagina], 0xf9a8d4, 0.6, 5);
      if (rectum) show([rectum], 0xb45309, 0.6, 5);
      show(uterus, 0xec4899, 0.6, 5);
      show(find(organs, /Sigmoid colon/), 0xb45309, 0.25, 4);
      const sB = bladder ? soft(bladder) : undefined, sU = urethra ? soft(urethra) : undefined, sV = vagina ? soft(vagina) : undefined, sR = rectum ? soft(rectum) : undefined;
      const sUt = uterus.map(soft);
      const vPts = vagina ? ptsOf(vagina) : [];
      const hymen = vPts.length ? vPts.reduce((a, p) => (p.y < a.y ? p : a)) : V();
      const apex = vPts.length ? vPts.reduce((a, p) => (p.y > a.y ? p : a)) : V(0, 0.1, 0);
      const axis = apex.clone().sub(hymen).normalize();
      const vCentre = vagina ? centreOf([vagina]) : V();
      const nearest = (s: Soft | undefined, to: THREE.Vector3) => { let best = V(), d = Infinity; if (s) for (let i = 0; i < s.count; i++) { const p = s.get(i); const dd = p.distanceToSquared(to); if (dd < d) { d = dd; best = p; } } return best; };
      const cervix = uterus.find((m) => /Cervix/.test(m.name));
      const os = cervix ? ptsOf(cervix).reduce((a, p) => (p.dot(axis) < a.dot(axis) ? p : a)) : apex.clone();
      const lead0 = { cystocele: nearest(sB, vCentre), rectocele: nearest(sR, vCentre), uterine: os };
      const above = (p: THREE.Vector3) => p.clone().sub(hymen).dot(axis); // + above (inside) the hymen
      const gauss = (p: THREE.Vector3, c: THREE.Vector3, s: number) => Math.exp(-p.distanceToSquared(c) / (2 * s * s));
      const meatus = urethra ? ptsOf(urethra).reduce((a, p) => (p.y < a.y ? p : a)) : hymen.clone();
      const drops = Array.from({ length: 4 }, () => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 10, 8), new THREE.MeshBasicMaterial({ color: 0x0284c7 })); d.renderOrder = 9; d.visible = false; scene.add(d); return d; });

      if (mode === 'prolapse') {
        update = () => {
          const type = str('type', 'cystocele') as 'cystocele' | 'rectocele' | 'uterine';
          const stage = Math.round(clamp(num('stage', 2), 0, 4));
          const L = lead0[type] ?? lead0.cystocele;
          const s0 = above(L);
          const target = [s0, 0.02, 0, -0.02, type === 'uterine' ? -0.05 : -0.035][stage];
          const along = stage === 0 ? 0 : target - s0;
          // the leading point moves along the vagina toward and past the hymen, and toward its middle
          const off = L.clone().sub(hymen).sub(axis.clone().multiplyScalar(s0));
          const toward = clamp((s0 - target) / Math.max(0.01, s0), 0, 1);
          const D = axis.clone().multiplyScalar(along).addScaledVector(off, -0.8 * toward);
          for (const s of [sB, sR, sV, sU, ...sUt]) s?.apply((p) => p);
          const bulge = (s: Soft | undefined, sig: number, k = 1) => s?.apply((p) => p.clone().addScaledVector(D, k * gauss(p, L, sig)));
          if (type === 'cystocele') { bulge(sB, 0.022); bulge(sV, 0.02, 0.9); bulge(sU, 0.02, 0.4); }
          if (type === 'rectocele') { bulge(sR, 0.022); bulge(sV, 0.02, 0.9); }
          if (type === 'uterine') {
            for (const s of sUt) s.apply((p) => p.clone().add(D));
            const len = apex.clone().sub(hymen).length();
            sV?.apply((p) => p.clone().addScaledVector(D, clamp(above(p) / len, 0, 1)));
            bulge(sB, 0.03, 0.25); bulge(sR, 0.03, 0.2);
          }
          const Ld = L.clone().add(D);
          const sNow = above(Ld);
          hideMarks(); nameI = 0;
          points[0].set(hymen.clone(), 'Hymen (the opening of the vagina)', true);
          points[1].set(Ld, 'Leading point of the prolapse', true);
          const foot = hymen.clone().addScaledVector(axis, 0).add(Ld.clone().sub(hymen).sub(axis.clone().multiplyScalar(sNow)));
          measures[0].set(Ld, foot, `${Math.abs(sNow * 100) < 0.3 ? 'At the hymen' : `${cm(Math.abs(sNow))} cm ${sNow > 0 ? 'above (inside)' : 'beyond (outside)'} the hymen`}`, Math.abs(sNow) > 0.001);
          if (bladder) name(centreOf([bladder]).add(V(0, 0.02, 0.01)), 'Bladder');
          if (vagina) name(vCentre.clone().add(V(0.01, 0, 0)), 'Vagina');
          if (uterus.length) name(centreOf(uterus).add(V(0, 0.02, 0)), 'Uterus');
          if (rectum) name(centreOf([rectum]).add(V(0, 0, -0.01)), 'Rectum');
          if (levator.length) name(centreOf(levator).add(V(0.03, -0.01, 0)), 'Levator ani (pelvic floor)');
          const TYPE = { cystocele: 'Cystocele: the bladder bulges into the front wall of the vagina', rectocele: 'Rectocele: the rectum bulges into the back wall of the vagina', uterine: 'Uterine prolapse: the uterus and cervix come down the vagina' };
          notes[0].set(apex.clone().add(V(0, 0.05, 0)), `${TYPE[type]}: stage ${stage}`, true);
          const STG = [
            'Stage 0: no prolapse.',
            'Stage 1: the lowest part of the prolapse is more than 1 cm above the hymen.',
            'Stage 2: the lowest part is within 1 cm of the hymen, above or below it.',
            'Stage 3: the lowest part is more than 1 cm beyond the hymen, but the vagina is not fully turned out.',
            'Stage 4: complete: the whole length of the vagina is turned out.',
          ];
          const r: Readout[] = [];
          r.push({ label: 'Type', value: TYPE[type] + '.' });
          r.push({ label: 'Stage (POP-Q)', value: `${STG[stage]} The leading point is measured against the hymen while the woman strains (Bump et al. 1996). On this model it is now ${Math.abs(sNow * 100) < 0.3 ? 'at the hymen' : `${cm(Math.abs(sNow))} cm ${sNow > 0 ? 'above' : 'beyond'} it`}.` });
          r.push({ label: 'Symptoms', value: 'A feeling of a bulge or something coming down, dragging, and, by type, difficulty emptying the bladder or the bowel; often worse at the end of the day and after standing.' });
          r.push({ label: 'Risk factors', value: 'Vaginal childbirth, older age, obesity and long-term straining (constipation, chronic cough, heavy lifting) (Jelovsek et al. 2007).' });
          r.push({ label: 'Physiotherapy', value: 'Individual pelvic floor muscle training over 16 weeks reduced prolapse symptoms in women with stage 1 to 3 prolapse in a large trial (Hagen et al. 2014); a pessary or surgery are the other options.' });
          r.push({ label: 'Not shown', value: 'The fascia and ligaments that support the organs, and straining. How far each organ comes down at each stage is a teaching shape; the organs and bones are the Z-Anatomy female pelvis.' });
          out = r;
        };
      } else {
        // ----- continence
        update = () => {
          const type = str('type', 'stress');
          const event = str('event', 'cough');
          const knack = bool('knack', false);
          const cc = tAnim === undefined ? 1 : 0.5 - 0.5 * Math.cos((tAnim / 2) * Math.PI * 2);
          const cough = event === 'cough' ? cc : 0, urge = event === 'urge' ? cc : 0;
          const weak = type === 'stress' || type === 'mixed';
          const overactive = type === 'urge' || type === 'mixed';
          // a cough pushes the bladder and urethra down; weak support lets the bladder neck drop further (teaching mm)
          const drop = cough * (weak ? 0.009 : 0.003) - (knack ? cough * (weak ? 0.007 : 0.002) : 0) - (knack && urge ? 0.003 * urge : 0);
          const down = V(0, -1, 0).multiplyScalar(drop);
          const squeeze = urge * (overactive ? 0.12 : 0.03); // the bladder muscle (detrusor) contracts
          const bc = bladder ? centreOf([bladder]) : V();
          sB?.apply((p) => p.clone().sub(bc).multiplyScalar(1 - squeeze).add(bc).add(down));
          sU?.apply((p) => p.clone().add(down.clone().multiplyScalar(clamp((p.y - meatus.y) / 0.03, 0, 1))));
          for (const s of [sV, sR, ...sUt]) s?.apply((p) => p);
          const lift = knack ? 0.004 * Math.max(cough, urge) : 0;
          for (const m of levator) m.position.set(0, lift, 0);
          const leak = (cough > 0.5 && weak && !knack) || (urge > 0.5 && overactive && !knack);
          drops.forEach((d, i) => { d.visible = leak; d.position.copy(meatus).add(V(0, -0.008 - i * 0.008, 0.004 + i * 0.002)); });
          hideMarks(); nameI = 0;
          if (bladder) name(bc.clone().add(V(0, 0.02, 0.01)), overactive && urge > 0.5 ? 'Bladder (its muscle, the detrusor, contracting)' : 'Bladder');
          if (urethra) name(centreOf([urethra]).add(V(0.012, 0, 0.01)), 'Urethra');
          if (levator.length) name(centreOf(levator).add(V(0.03, -0.01, 0)), knack ? 'Levator ani squeezing ("the knack")' : 'Levator ani (pelvic floor)');
          if (vagina) name(centreOf([vagina]).add(V(0.012, 0, -0.005)), 'Vagina');
          if (cough > 0.05) arrows[0].set(bc.clone().add(V(0, 0.07, 0)), V(0, -0.045, 0), 'Pressure in the abdomen (cough)', true);
          if (urge > 0.05) arrows[1].set(bc.clone().add(V(0, 0.005, 0.065)), V(0, 0, -0.035), 'Detrusor contraction (urge)', true);
          if (leak) points[0].set(meatus.clone().add(V(0, -0.01, 0.004)), 'Urine leaking', true);
          const TYPE: Record<string, string> = {
            stress: 'Stress urinary incontinence: leaking on effort, a cough, a sneeze or exercise, because the support of the bladder neck and urethra is weak.',
            urge: 'Urgency urinary incontinence: leaking with a sudden strong need to pass urine, because the bladder muscle contracts when it should not (overactive bladder).',
            mixed: 'Mixed urinary incontinence: both, leaking on effort and with urgency.',
            none: 'Continent: the pelvic floor and the urethra hold during a cough and an urge.',
          };
          notes[0].set(bc.clone().add(V(0, 0.09, 0)), leak ? 'Urine leaks' : event === 'rest' ? 'At rest' : 'No leak', true);
          const r: Readout[] = [];
          r.push({ label: 'Type', value: TYPE[type] ?? TYPE.stress });
          r.push({ label: 'What happens now', value: event === 'rest' ? 'At rest nothing leaks.' : event === 'cough' ? `A cough raises the pressure in the abdomen and pushes the bladder down${weak ? '; with weak support the bladder neck drops further and the urethra cannot stay closed' : ''}.${knack ? ' Squeezing the pelvic floor just before and during the cough ("the knack") lifts and closes the urethra.' : ''}` : `A strong urge: ${overactive ? 'the bladder muscle contracts on its own' : 'the bladder fills, but its muscle stays relaxed'}.${knack ? ' A quick squeeze of the pelvic floor helps calm the urge and hold until the toilet is reached.' : ''}` });
          r.push({ label: 'Definitions', value: 'Stress incontinence is involuntary loss of urine on effort or exertion, or on sneezing or coughing; urgency incontinence is involuntary loss with urgency (Haylen et al. 2010).' });
          r.push({ label: 'Physiotherapy', value: 'For stress or mixed incontinence: supervised pelvic floor muscle training for at least 3 months, at least 8 contractions 3 times a day; for urgency or mixed: bladder training for at least 6 weeks; reduce caffeine, and lose weight if the BMI is over 30 (NICE 2019).' });
          r.push({ label: 'Not shown', value: 'The sphincter of the urethra, the nerves and the fascia. How far the bladder neck moves and how much the bladder squeezes are teaching sizes; the organs are the Z-Anatomy female pelvis.' });
          out = r;
        };
      }
    }

    // ------------------------------------------------------------------------- labour: diameters, nutation and the head
    if (mode === 'labour') {
      const sacG = new THREE.Group(), cocG = new THREE.Group();
      scene.add(sacG); sacG.add(cocG);
      for (const h of [hipR, hipL]) if (h) show([h], BONE, 0.55, 1);
      const sacMeshes = [sacrum, l5].filter(Boolean) as Mesh[];
      for (const m of sacMeshes) { m.material = mat(BONE, 0.85); sacG.add(m); }
      if (coccyx) { coccyx.material = mat(0xd6c7a6, 0.9); cocG.add(coccyx); }
      show(find(ligs, /Sacrospinous|Sacrotuberous/), 0x94a3b8, 0.35, 2);
      show(find(ligs, /Interpubic disc|Pubic symphysis/), 0x60a5fa, 0.6, 2);
      const sacPts = sacrum ? ptsOf(sacrum, 2) : [];
      const yTop = sacPts.length ? Math.max(...sacPts.map((p) => p.y)) : 0;
      const prom = sacPts.filter((p) => p.y > yTop - 0.02 && Math.abs(p.x - midX) < 0.015).reduce((a, p) => (p.z > a.z ? p : a), sacPts[0] ?? V());
      // the axis of nutation: across the sacrum at the middle of its joint surfaces (about S2)
      const lat = sacPts.filter((p) => Math.abs(p.x - midX) > 0.035);
      const s2 = lat.length ? V(midX, lat.reduce((a, p) => a + p.y, 0) / lat.length, lat.reduce((a, p) => a + p.z, 0) / lat.length) : prom.clone();
      const cocPts = coccyx ? ptsOf(coccyx) : [];
      const cocBase = cocPts.length ? cocPts.reduce((a, p) => (p.y > a.y ? p : a)) : V();
      const cocTip0 = lmV('Apex of coccyx') ?? (cocPts.length ? cocPts.reduce((a, p) => (p.y < a.y ? p : a)) : V());
      const spineR = lmV('Ischial spine', 'r'), spineL = lmV('Ischial spine', 'l');
      const tubR = lmV('Ischial tuberosity', 'r'), tubL = lmV('Ischial tuberosity', 'l');
      // set the pivots
      sacG.position.copy(s2); for (const m of sacMeshes) m.position.copy(s2).negate();
      cocG.position.copy(cocBase.clone().sub(s2)); if (coccyx) coccyx.position.copy(cocBase).negate();
      const head = ellipsoid(0xfbcfe8, 0.85);
      head.renderOrder = 6;
      // the transverse diameter of the inlet: the widest gap between the two sides of the brim in the inlet plane
      const inletTransverse = () => {
        const n = prom.clone().sub(symTop).cross(V(1, 0, 0)).normalize();
        const u = prom.clone().sub(symTop); const L = u.length(); u.normalize();
        const bins = new Map<number, { l: number; r: number }>();
        for (const p of hipPts) {
          const d = p.clone().sub(symTop);
          if (Math.abs(d.dot(n)) > 0.007) continue;
          const t = d.dot(u) / L;
          if (t < 0.3 || t > 0.75 || Math.abs(p.x - midX) > 0.085) continue; // the brim, not the iliac wings
          const k = Math.round(t * 20);
          const b = bins.get(k) ?? { l: Infinity, r: -Infinity };
          if (p.x > midX) b.l = Math.min(b.l, p.x); else b.r = Math.max(b.r, p.x);
          bins.set(k, b);
        }
        let best = { w: 0, a: V(), b: V() };
        for (const [k, b] of bins) if (b.l < Infinity && b.r > -Infinity && b.l - b.r > best.w) {
          const at = symTop.clone().addScaledVector(u, (k / 20) * L);
          best = { w: b.l - b.r, a: V(b.r, at.y, at.z), b: V(b.l, at.y, at.z) };
        }
        return best;
      };
      const tr = inletTransverse();
      const POS: Record<string, { label: string; nut: number; text: string }> = {
        back: { label: 'Lying on the back, legs straight', nut: -2, text: 'Hips straight: the sacrum counternutates (its top tips back), which widens the inlet a little and narrows the outlet.' },
        neutral: { label: 'Standing', nut: 0, text: 'The sacrum in its standing position.' },
        squat: { label: 'Squatting, kneeling forward or on all fours', nut: 3, text: 'Hips bent: the sacrum nutates (its top tips forward and the tip moves back), which widens the outlet and narrows the inlet a little.' },
      };
      update = () => {
        const p = POS[str('position', 'neutral')] ?? POS.neutral;
        const cocBack = bool('coccyx', false);
        sacG.rotation.set(p.nut * D2R, 0, 0);
        cocG.rotation.set(cocBack ? 14 * D2R : 0, 0, 0);
        if (coccyx) coccyx.material = mat(cocBack ? 0xf59e0b : 0xd6c7a6, 0.95);
        scene.updateMatrixWorld(true);
        const toScene = (o: THREE.Object3D, local: THREE.Vector3) => scene.worldToLocal(o.localToWorld(local.clone()));
        const promNow = sacrum ? toScene(sacrum, prom) : prom;
        const tipNow = coccyx ? toScene(coccyx, cocTip0) : cocTip0;
        // the obstetric conjugate: the promontory to the nearest point on the back of the symphysis
        const back = midPts.reduce((a, q) => (q.distanceTo(promNow) < a.distanceTo(promNow) ? q : a), midPts[0] ?? V());
        const oc = promNow.distanceTo(back), op = tipNow.distanceTo(symBot);
        const isp = spineR && spineL ? spineR.distanceTo(spineL) : 0, itb = tubR && tubL ? tubR.distanceTo(tubL) : 0;
        hideMarks(); nameI = 0;
        measures[0].set(promNow, back, `Obstetric conjugate ${cm(oc)} cm`, true);
        measures[1].set(tr.a, tr.b, `Inlet, side to side ${cm(tr.w)} cm`, tr.w > 0);
        if (spineR && spineL) measures[2].set(spineR, spineL, `Between the ischial spines ${cm(isp)} cm`, true);
        measures[3].set(tipNow, symBot, `Outlet, front to back ${cm(op)} cm`, true);
        if (tubR && tubL) measures[4].set(tubR, tubL, `Between the ischial tuberosities ${cm(itb)} cm`, true);
        points[0].set(promNow, 'Sacral promontory', true);
        points[1].set(tipNow, 'Tip of the coccyx', true);
        points[2].set(symTop.clone(), 'Pubic symphysis', true);
        if (spineR) name(spineR.clone().add(V(-0.015, -0.01, 0)), 'Ischial spine');
        if (tubR) name(tubR.clone().add(V(-0.02, -0.01, 0)), 'Ischial tuberosity');
        if (sacrum) name(toScene(sacrum, s2.clone().add(V(0.04, 0.01, -0.02))), 'Sacrum');
        if (coccyx) name(toScene(coccyx, cocBase.clone().add(V(0.02, -0.01, -0.01))), cocBack ? 'Coccyx, moved back' : 'Coccyx');
        // nutation arrow at the promontory: which way it moved
        if (cocBack) arrows[2].set(tipNow, V(0, -0.2, -1).normalize().multiplyScalar(0.035), 'The coccyx bends back', true);
        if (p.nut !== 0) arrows[1].set(promNow, V(0, p.nut > 0 ? -1 : 1, p.nut > 0 ? 1 : -1).normalize().multiplyScalar(0.045), p.nut > 0 ? 'Nutation: the top of the sacrum tips forward' : 'Counternutation: the top of the sacrum tips back', true);
        // the baby's head (drawn): down the curved pelvic axis, turning from across to front-to-back
        const showHead = bool('head', true);
        const d = clamp(num('descent', 0), 0, 100) / 100;
        const inletC = promNow.clone().add(symTop).multiplyScalar(0.5);
        const nIn = promNow.clone().sub(symTop).cross(V(1, 0, 0)).normalize(); if (nIn.y < 0) nIn.negate();
        const P0 = inletC.clone().addScaledVector(nIn, 0.03);
        const P1 = spineR && spineL ? spineR.clone().add(spineL).multiplyScalar(0.5) : inletC.clone().add(V(0, -0.04, -0.01));
        const outC = tipNow.clone().add(symBot).multiplyScalar(0.5);
        const P2 = outC.clone().add(V(0, -0.02, 0.025));
        const bez = (t: number) => P0.clone().multiplyScalar((1 - t) ** 2).addScaledVector(P1, 2 * t * (1 - t)).addScaledVector(P2, t * t);
        const c = bez(d), tan = bez(Math.min(1, d + 0.01)).sub(bez(Math.max(0, d - 0.01))).normalize();
        const turn = clamp((d - 0.35) / 0.4, 0, 1) * 90; // internal rotation from about the level of the spines
        const across = V(1, 0, 0);
        const ap = tan.clone().cross(across).normalize();
        const longDir = across.clone().multiplyScalar(Math.cos(turn * D2R)).addScaledVector(ap, Math.sin(turn * D2R)).normalize();
        const third = tan.clone().cross(longDir).normalize();
        head.visible = showHead;
        head.scale.set(0.0575, 0.0475, 0.045); // 11.5 cm long (occipitofrontal) by 9.5 cm across (biparietal)
        head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(longDir, third, tan));
        head.position.copy(c);
        if (showHead) notes[1].set(c.clone().add(V(0.07, 0.02, 0)), turn < 10 ? 'Baby\'s head (drawn): its long diameter across the inlet' : turn > 80 ? 'Baby\'s head (drawn): turned front-to-back for the outlet' : 'Baby\'s head (drawn): turning', true);
        notes[0].set(symTop.clone().add(V(0, 0.09, 0)), `${p.label}${cocBack ? ', coccyx back' : ''}`, true);
        const r: Readout[] = [];
        r.push({ label: 'Position', value: `${p.label}. ${p.text} The angles drawn (${p.nut}° of the sacrum${cocBack ? ', 14° of the coccyx' : ''}) are teaching values.` });
        r.push({ label: 'Measured on this pelvis', value: `Obstetric conjugate ${cm(oc)} cm; inlet side to side ${cm(tr.w)} cm; between the ischial spines ${cm(isp)} cm; outlet front to back ${cm(op)} cm; between the ischial tuberosities ${cm(itb)} cm (between the landmark points on the bones).` });
        r.push({ label: 'Shape', value: 'The inlet is widest from side to side, the outlet from front to back, and the narrowest part is between the ischial spines. So the head enters with its long diameter across and turns front-to-back as it comes down (internal rotation). An inlet is taken as contracted when the obstetric conjugate is under 10 cm or its widest side-to-side diameter under 12 cm (Williams Obstetrics).' });
        r.push({ label: 'The head', value: 'Drawn 11.5 cm long (occipitofrontal) and 9.5 cm across (biparietal); a well-flexed head presents 9.5 cm (suboccipitobregmatic) instead of 11.5, which is why flexion helps.' });
        r.push({ label: 'Positions in birth', value: 'For women without an epidural, upright positions in the second stage gave fewer assisted births and episiotomies than lying on the back, with a possible increase in second-degree tears and blood loss (Gupta et al. 2017).' });
        r.push({ label: 'Not shown', value: 'The pelvic floor, the soft tissues and the moulding of the baby\'s skull; the head is a drawn shape. The bones and landmarks are the Z-Anatomy female pelvis.' });
        out = r;
      };
    }

    // ------------------------------------------------------------------------- pelvic girdle pain and the symphysis
    if (mode === 'pgp') {
      const gR = new THREE.Group(), gL = new THREE.Group();
      scene.add(gR, gL);
      for (const m of [sacrum, coccyx, l5]) if (m) show([m], BONE, 0.85, 1);
      const hipsG: [Mesh | undefined, THREE.Group][] = [[hipR, gR], [hipL, gL]];
      const sacPts = sacrum ? ptsOf(sacrum, 3) : [];
      const sacMaxX = sacPts.length ? Math.max(...sacPts.map((p) => Math.abs(p.x - midX))) : 0.05;
      const sacZ = sacrum ? centreOf([sacrum]).z : 0;
      const siOf = (h: Mesh | undefined) => {
        if (!h) return V();
        const q = ptsOf(h, 2).filter((p) => p.z < sacZ + 0.02 && Math.abs(p.x - midX) < sacMaxX + 0.012 && Math.abs(p.x - midX) > sacMaxX - 0.02);
        return q.length ? q.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / q.length) : centreOf([h]);
      };
      for (const [h, g] of hipsG) if (h) { const si = siOf(h); g.position.copy(si); h.position.copy(si).negate(); h.material = mat(BONE, 0.9); h.renderOrder = 1; g.add(h); g.userData.si = si; }
      const disc = find(ligs, /Interpubic disc/);
      show(disc, 0x2563eb, 0.85, 3);
      show(find(ligs, /Sacrospinous|Sacrotuberous/), 0x94a3b8, 0.3, 2);
      const discC = disc.length ? centreOf(disc) : symTop.clone();
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.05, 6, 12), mat(0xf2c6a0, 1));
      finger.rotation.set(Math.PI / 2, 0, 0); finger.visible = false; scene.add(finger);
      const symY = (symTop.y + symBot.y) / 2;
      const surf = (h: Mesh | undefined, side: number) => {
        if (!h) return V();
        let best: THREE.Vector3 | undefined;
        for (const p of ptsOf(h)) {
          if (Math.abs(p.y - symY) > 0.012 || p.z < symTop.z - 0.03) continue;
          if (!best || (side < 0 ? p.x > best.x : p.x < best.x)) best = p;
        }
        return best ?? V();
      };
      const sR0 = surf(hipR, -1), sL0 = surf(hipL, 1);
      const gap0 = Math.max(0.001, sL0.x - sR0.x);
      const STATE: Record<string, { label: string; gap: number }> = {
        normal: { label: 'Not pregnant', gap: gap0 },
        pregnant: { label: 'Late pregnancy', gap: gap0 + 0.003 },
        separation: { label: 'Separation of the symphysis (diastasis of the pubic symphysis)', gap: Math.max(0.013, gap0 + 0.008) },
      };
      const TEST: Record<string, { label: string; how: string }> = {
        none: { label: 'None', how: '' },
        oneleg: { label: 'Standing on the right leg', how: 'Standing on one leg, the weight goes down through that side: the pubic bone of the standing leg shears upward against the other at the symphysis. Pain on single-leg standing, walking and stairs is typical.' },
        trendelenburg: { label: 'Modified Trendelenburg test', how: 'Standing on one leg with the other hip and knee bent to 90°: pain at the symphysis is positive (European guidelines, Vleeming et al. 2008).' },
        palpation: { label: 'Palpation of the symphysis', how: 'Pressing gently on the front of the whole symphysis, lying on the back: pain that lasts more than 5 seconds after the hand is taken away counts as pain (Vleeming et al. 2008).' },
        aslr: { label: 'Active straight leg raise (ASLR)', how: 'Lying on the back, the woman lifts one straight leg 20 cm and scores the difficulty from 0 (not difficult) to 5 (unable). The hip flexors pull the hip bone forward on that side; compressing the pelvis with a belt often makes it easier. Sensitivity 87% and specificity 94% for pelvic girdle pain after pregnancy (Mens et al. 2001).' },
        p4: { label: 'P4 (posterior pelvic pain provocation, thigh thrust)', how: 'Lying on the back with the hip bent to 90°, the examiner pushes along the thigh toward the couch: the hip bone shears backward on the sacrum. Deep gluteal pain on that side is positive (Vleeming et al. 2008).' },
      };
      update = () => {
        const st = STATE[str('state', 'pregnant')] ?? STATE.pregnant;
        const test = str('test', 'none');
        const t = TEST[test] ?? TEST.none;
        const DRAW = 3; // the widening is drawn 3 times larger than the true few millimetres
        const extra = (st.gap - gap0) * DRAW;
        for (const [h, g] of hipsG) {
          if (!h) continue;
          const si = g.userData.si as THREE.Vector3;
          const reach = Math.max(0.05, Math.hypot(discC.x - si.x, discC.z - si.z));
          const ang = (extra / 2) / reach;
          const side = h === hipR ? -1 : 1;
          g.rotation.set(0, side * ang * (discC.z > si.z ? 1 : -1), 0);
          g.position.copy(si);
        }
        // tests: each moves the right hip bone (drawn 3 times larger than the true few millimetres)
        const k = 3;
        if (test === 'oneleg' || test === 'trendelenburg') gR.position.y += 0.002 * k;
        if (test === 'aslr') gR.rotation.x += 2.5 * D2R;
        if (test === 'p4') gR.position.z -= 0.0015 * k;
        scene.updateMatrixWorld(true);
        const toScene = (o: THREE.Object3D, p: THREE.Vector3) => scene.worldToLocal(o.localToWorld(p.clone()));
        const sR = hipR ? toScene(hipR, sR0) : sR0, sL = hipL ? toScene(hipL, sL0) : sL0;
        const drawnGap = sL.x - sR.x, gap = gap0 + (drawnGap - gap0) / DRAW, shear = sR.y - sL.y;
        for (const m of disc) { const k = Math.max(0.3, drawnGap / gap0); m.scale.set(k, 1, 1); m.position.set(discC.x * (1 - k) + (sR.x + sL.x) / 2 - discC.x, (sR.y + sL.y) / 2 - (sR0.y + sL0.y) / 2, 0); }
        hideMarks(); nameI = 0;
        measures[0].set(sR, sL, `Gap at the symphysis ${(gap * 1000).toFixed(0)} mm${gap - gap0 > 0.0005 ? ' (widening drawn ×3)' : ''}`, true);
        if (Math.abs(shear) > 0.001) measures[1].set(sL, V(sL.x, sR.y, sL.z), `Step between the pubic bones ${(Math.abs(shear) * 1000).toFixed(0)} mm (drawn ×3)`, true);
        name(discC.clone().add(V(0, -0.03, 0.01)), 'Interpubic disc (pubic symphysis)');
        if (hipR) name(toScene(hipR, centreOf([hipR])).add(V(-0.04, 0.02, 0)), 'Hip bone (right)');
        if (hipL) name(toScene(hipL, centreOf([hipL])).add(V(0.04, 0.02, 0)), 'Hip bone (left)');
        if (sacrum) name(centreOf([sacrum]).add(V(0, 0.03, -0.02)), 'Sacrum');
        name((gR.userData.si as THREE.Vector3).clone().add(V(-0.01, -0.03, -0.01)), 'Sacroiliac joint (right)');
        const acet = hipR ? toScene(hipR, centreOf([hipR]).add(V(-0.01, -0.03, 0.01))) : V();
        if (test === 'oneleg' || test === 'trendelenburg') { arrows[0].set(acet.clone().add(V(0, -0.08, 0)), V(0, 0.06, 0), 'Force up through the standing leg', true); arrows[1].set(V(midX, symTop.y + 0.14, sacZ), V(0, -0.06, 0), 'Body weight', true); }
        if (test === 'aslr') arrows[0].set(acet.clone().add(V(0, 0.03, 0.04)), V(0, -0.04, 0.03), 'Pull of the hip flexors on the hip bone', true);
        if (test === 'p4') arrows[0].set(acet.clone().add(V(0, 0, 0.09)), V(0, 0, -0.06), 'Push along the thigh (hip at 90°)', true);
        finger.visible = test === 'palpation';
        if (test === 'palpation') { finger.position.copy(symTop).add(V(0, -0.01, 0.036)); points[0].set(symTop.clone().add(V(0, -0.01, 0.006)), 'Press here: the front of the symphysis', true); }
        notes[0].set(V(midX, symTop.y + 0.2, 0), `${st.label}${test !== 'none' ? `: ${t.label}` : ''}`, true);
        const r: Readout[] = [];
        r.push({ label: 'Symphysis', value: `${st.label}: a gap of ${(gap * 1000).toFixed(0)} mm between the pubic bones on this model (the gap without pregnancy is measured; the widening in pregnancy and with separation are teaching values). In pregnancy, hormones loosen the ligaments and the joint widens by a few millimetres; a gap of more than about 10 mm is usually called a separation.` });
        if (test !== 'none') r.push({ label: t.label, value: t.how });
        r.push({ label: 'Pelvic girdle pain', value: 'Pain between the top of the iliac crests and the gluteal folds, near the sacroiliac joints, which may also be felt at the symphysis; it limits standing, walking and sitting. About 20% of pregnant women have it (European guidelines, Vleeming et al. 2008).' });
        r.push({ label: 'Advice', value: 'Keep the knees together when turning in bed or getting out of a car, avoid standing on one leg (sit to dress), take smaller steps, and use a pelvic belt or crutches if needed; an individual exercise programme is recommended in pregnancy (Vleeming et al. 2008).' });
        r.push({ label: 'Not shown', value: 'The ligaments around the symphysis and the muscles; the widening and the movements are drawn 3 times larger than the true few millimetres (the numbers are the true sizes). The finger is drawn. The bones are the Z-Anatomy female pelvis.' });
        out = r;
      };
    }
  }

  const run = () => { update(); };
  run();

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; run(); },
    animate(t) { tAnim = t > 0 ? t : undefined; run(); },
    readouts: () => out,
  };
}
