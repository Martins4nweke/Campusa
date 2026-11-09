// Ossevia Dissection engine (stage D0). One region at a time, layer by layer, on the real Z-Anatomy models:
//   - the skin is opened inside a window: the incision lines are drawn on the skin (dashed), Play cuts along them (a red
//     line runs along each cut) and then turns the two flaps outwards on hinges at their outer edges;
//   - under the opened skin, a layer of fat (drawn by us from the skin shell, 3 mm under it) fades as it is cleaned;
//   - the deep fascia (real model) fades as it is opened; edge muscles turn see-through when reflected;
//   - Guided mode: one step at a time (control `step`); Play does the step's action; going back a step undoes it.
//   - Free mode: each layer on or off.
//   - Identify: tap a structure on the model (or choose it in `find`) to light it and tick it off; ticks stay on this device.
// Steps, words and lists: ../dissection/regions.ts. Live lectures: the controls are part of the shared view, so students
// see the same step and layer and can still turn the model.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { nameTag } from './kineMarks';
import { DISSECT_REGIONS, LAYER_LABELS, type DissectLayer, type DissectRegion } from '../dissection/regions';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const STEP_SECONDS = 4; // how long Play takes to do a step's action

const COLORS: Record<string, number> = {
  skin: 0xd9a98c, fat: 0xf1cf6b, vein: 0x3f5fbf, artery: 0xc8322f, nerve: 0xf2c200, muscle: 0xb4554b, fascia: 0xe9e4da,
  bone: 0xe8e0cc, ligament: 0xcfd6d2,
};
const FILES = ['skin', 'vein', 'nerve', 'artery', 'muscle', 'fascia', 'bone', 'ligament'] as const;
const SUPERFICIAL_VEIN = /^(cephalic|basilic|median cubital|median antebrachial|dorsal venous|great saphenous|small saphenous)/i;

async function loadNamed(url: string): Promise<THREE.Mesh[]> {
  try {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    g.scene.updateMatrixWorld(true);
    const out: THREE.Mesh[] = [];
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
      m.name = (o.parent?.name && o.parent.type !== 'Scene' ? o.parent.name : o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      out.push(m);
    });
    return out;
  } catch {
    return [];
  }
}

function layerOf(file: string, name: string): DissectLayer {
  if (file === 'skin') return 'skin';
  if (file === 'vein') return SUPERFICIAL_VEIN.test(name) ? 'super' : 'nv';
  if (file === 'nerve') return /cutaneous/i.test(name) ? 'super' : 'nv';
  if (file === 'artery') return 'nv';
  if (file === 'muscle') return 'muscle';
  if (file === 'fascia') return 'fascia';
  return 'bone';
}

// The viewer gives every model its own copy of each material (and dims anatomy with the opacity slider): read the
// mesh's current material, and keep the slider off the layers this engine fades itself.
const matOf = (m: THREE.Mesh) => {
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.userData.anatomy = false;
  return mat;
};
const material = (c: number, side: THREE.Side = THREE.FrontSide) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, side, transparent: true, opacity: 1 });

interface Part {
  name: string;
  layer: DissectLayer;
  mesh: THREE.Mesh;
  near: THREE.Vector3; // the point of the structure nearest the middle of the window (for its label)
}

export async function buildDissection(base: string, params: PlayValues = {}): Promise<BuiltAsset> {
  const region: DissectRegion = DISSECT_REGIONS[String(params.region || 'cubital-fossa')] ?? DISSECT_REGIONS['cubital-fossa'];
  const root = new THREE.Group();
  const box = new THREE.Box3(new THREE.Vector3(...region.box.min), new THREE.Vector3(...region.box.max));
  const lists = await Promise.all(FILES.map((f) => loadNamed(`${base}/${region.folder}/${f}.glb`)));
  const parts: Part[] = [];
  let skinGeo: THREE.BufferGeometry | null = null;
  const axisPts: THREE.Vector3[] = [];
  FILES.forEach((file, i) => {
    for (const m of lists[i]) {
      if (file === 'skin') {
        skinGeo = m.geometry;
        continue;
      }
      m.geometry.computeBoundingBox();
      if (!m.geometry.boundingBox!.intersectsBox(box) || region.exclude?.test(m.name)) continue;
      if (file === 'bone' && region.axisBones.includes(m.name)) {
        const p = m.geometry.getAttribute('position');
        for (let k = 0; k < p.count; k += 3) axisPts.push(new THREE.Vector3().fromBufferAttribute(p, k));
      }
      m.material = material(COLORS[file] ?? 0xcccccc, file === 'fascia' ? THREE.DoubleSide : THREE.FrontSide);
      // drawing order from deep to superficial, so each see-through layer covers what lies under it
      m.renderOrder = file === 'fascia' ? 3 : layerOf(file, m.name) === 'super' ? 4 : 1;
      root.add(m);
      parts.push({ name: m.name, layer: layerOf(file, m.name), mesh: m, near: new THREE.Vector3() });
    }
  });

  // ---- the limb's axis at the window: the middle of the bones, slice by slice ----
  const { yBottom: yB, yTop: yT, half } = region.window;
  const yMid = (yB + yT) / 2;
  const centreAt = (() => {
    const slices = new Map<number, { x: number; z: number; n: number }>();
    for (const p of axisPts) {
      if (p.y < yB - 0.04 || p.y > yT + 0.04) continue;
      const k = Math.round(p.y / 0.01);
      const s = slices.get(k) ?? { x: 0, z: 0, n: 0 };
      s.x += p.x; s.z += p.z; s.n++;
      slices.set(k, s);
    }
    // a straight line fitted through the middle of each slice (a smooth axis, so the cuts run straight)
    const pts = [...slices.entries()].map(([k, s]) => [k * 0.01, s.x / s.n, s.z / s.n]);
    if (pts.length < 2) return () => new THREE.Vector2(pts[0]?.[1] ?? -0.22, pts[0]?.[2] ?? 0);
    const my = pts.reduce((a, q) => a + q[0], 0) / pts.length;
    const mx = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    const mz = pts.reduce((a, q) => a + q[2], 0) / pts.length;
    const vy = pts.reduce((a, q) => a + (q[0] - my) ** 2, 0) || 1;
    const bx = pts.reduce((a, q) => a + (q[0] - my) * (q[1] - mx), 0) / vy;
    const bz = pts.reduce((a, q) => a + (q[0] - my) * (q[2] - mz), 0) / vy;
    return (y: number) => new THREE.Vector2(mx + bx * (y - my), mz + bz * (y - my));
  })();
  // angle round the limb from the front (+z): negative towards -x
  const angleOf = (p: THREE.Vector3) => {
    const c = centreAt(p.y);
    return Math.atan2(p.x - c.x, p.z - c.y) / D2R;
  };
  const radialOf = (p: THREE.Vector3) => {
    const c = centreAt(p.y);
    return new THREE.Vector3(p.x - c.x, 0, p.z - c.y);
  };

  // only structures that come near the limb at the window (the box also catches muscles of the trunk)
  for (let i = parts.length - 1; i >= 0; i--) {
    const pa = parts[i].mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let near = false;
    for (let k = 0; k < pa.count && !near; k += 2) {
      v.fromBufferAttribute(pa, k);
      if (v.y > yB - 0.04 && v.y < yT + 0.04 && radialOf(v).length() < 0.05 && Math.abs(angleOf(v)) < half + 30) near = true;
    }
    if (!near) {
      root.remove(parts[i].mesh);
      parts.splice(i, 1);
    }
  }

  // ---- the skin: the rest, two flaps inside the window, and the fat under them ----
  const skinOuter = material(COLORS.skin, THREE.BackSide); // the atlas skin shells face inwards: the back face is the outside
  const skinInner = material(COLORS.fat, THREE.FrontSide); // the cut edge and the underside of a flap
  // each flap: its geometry, and for every vertex its height y, radius r and distance s from the hinge round the limb
  const flapGroups: { geo: THREE.BufferGeometry; y: Float32Array; r: Float32Array; s: Float32Array; sign: number; done: number }[] = [];
  let fatMesh: THREE.Mesh | null = null;
  let foldR = 0.04;
  // fold a flap: e = 0 (in place) to 1 (turned right back and lying on the skin beside the window)
  const fold = (f: (typeof flapGroups)[number], e: number) => {
    if (Math.abs(f.done - e) < 1e-4) return;
    f.done = e;
    const pa = f.geo.getAttribute('position') as THREE.BufferAttribute;
    const phi = e * Math.PI * 0.97;
    for (let i = 0; i < pa.count; i++) {
      const sOut = f.s[i] * Math.cos(phi); // along the skin from the hinge (negative: beyond it, outside the window)
      const lift = f.s[i] * Math.sin(phi) + 0.0025 * e; // off the skin
      const ang = (f.sign * half - f.sign * (sOut / foldR) / D2R) * D2R;
      const c = centreAt(f.y[i]);
      const rr = f.r[i] + lift;
      pa.setXYZ(i, c.x + rr * Math.sin(ang), f.y[i], c.y + rr * Math.cos(ang));
    }
    pa.needsUpdate = true;
    f.geo.computeVertexNormals();
    f.geo.computeBoundingSphere();
  };
  const fatMat = new THREE.MeshStandardMaterial({ color: COLORS.fat, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false });
  const skinGroup = new THREE.Group();
  root.add(skinGroup);
  const probe: THREE.Mesh[] = [];
  if (skinGeo) {
    const g = (skinGeo as THREE.BufferGeometry).index ? (skinGeo as THREE.BufferGeometry).toNonIndexed() : (skinGeo as THREE.BufferGeometry);
    const pos = g.getAttribute('position');
    const rest: number[] = [];
    const restNear: number[] = []; // the cut edge around the window, seen from inside (the rest of the shell's inside stays hidden)
    const flaps: number[][] = [[], []]; // lateral (angle < 0), medial (angle > 0)
    const fat: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    let rSum = 0, rN = 0;
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      const tri = [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
      const r = radialOf(m).length();
      const ang = angleOf(m);
      const inWin = m.y >= yB && m.y <= yT && Math.abs(ang) <= half && r < 0.075;
      if (!inWin) {
        rest.push(...tri);
        if (m.y > yB - 0.02 && m.y < yT + 0.02 && Math.abs(ang) < half + 25 && r < 0.075) restNear.push(...tri);
        continue;
      }
      rSum += r; rN++;
      flaps[ang < 0 ? 0 : 1].push(...tri);
      for (const v of [a, b, c]) {
        const d = radialOf(v).normalize().multiplyScalar(0.003);
        fat.push(v.x - d.x, v.y, v.z - d.z);
      }
    }
    const mk = (arr: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      geo.computeVertexNormals();
      return geo;
    };
    const restGeo = mk(rest);
    skinGroup.add(new THREE.Mesh(restGeo, skinOuter), new THREE.Mesh(mk(restNear), skinInner));
    probe.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    const rMid = rN ? rSum / rN : 0.04;
    flaps.forEach((arr, k) => {
      const sign = k === 0 ? -1 : 1; // lateral flap: hinge at -half; medial flap: hinge at +half
      const geo = mk(arr);
      const pa = geo.getAttribute('position');
      const y = new Float32Array(pa.count), r = new Float32Array(pa.count), sArr = new Float32Array(pa.count);
      const v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        y[i] = v.y;
        r[i] = radialOf(v).length();
        sArr[i] = Math.max(0, (half - sign * angleOf(v)) * D2R) * rMid; // distance from the hinge, into the window
      }
      skinGroup.add(new THREE.Mesh(geo, skinOuter), new THREE.Mesh(geo, skinInner));
      flapGroups.push({ geo, y, r, s: sArr, sign, done: -1 });
    });
    foldR = rMid;
    fatMesh = new THREE.Mesh(mk(fat), fatMat);
    fatMesh.renderOrder = 6;
    root.add(fatMesh);
  }

  // ---- the incision lines, found on the skin with rays from outside ----
  const ray = new THREE.Raycaster();
  const onSkin = (y: number, angDeg: number) => {
    const c = centreAt(y);
    const dir = new THREE.Vector3(Math.sin(angDeg * D2R), 0, Math.cos(angDeg * D2R));
    const from = new THREE.Vector3(c.x, y, c.y).addScaledVector(dir, 0.2);
    ray.set(from, dir.clone().negate());
    const hit = probe.length ? ray.intersectObjects(probe, false)[0] : undefined;
    const p = hit ? hit.point : new THREE.Vector3(c.x, y, c.y).addScaledVector(dir, 0.045);
    return p.addScaledVector(dir, 0.0015);
  };
  const cuts: THREE.Vector3[][] = [];
  const N = 40;
  cuts.push(Array.from({ length: N + 1 }, (_, i) => onSkin(yT - ((yT - yB) * i) / N, 0))); // down the middle
  for (const y of [yT, yB]) cuts.push(Array.from({ length: N + 1 }, (_, i) => onSkin(y, -half + (2 * half * i) / N))); // across each end
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
  const cutMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
  const dashes = new THREE.Group();
  const cutLines: THREE.Mesh[] = [];
  for (const pts of cuts) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const L = curve.getLength();
    const n = Math.max(4, Math.round(L / 0.008));
    for (let i = 0; i < n; i += 2) {
      const seg = Array.from({ length: 4 }, (_, k) => curve.getPointAt(Math.min(1, (i + k / 3) / n)));
      dashes.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seg), 3, 0.0011, 5, false), dashMat));
    }
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.0013, 6, false), cutMat);
    line.geometry.setDrawRange(0, 0);
    cutLines.push(line);
    root.add(line);
  }
  root.add(dashes);

  // ---- labels and identify ----
  const winCentre = (() => {
    const c = centreAt(yMid);
    return new THREE.Vector3(c.x, yMid, c.y + 0.03);
  })();
  for (const p of parts) {
    const pa = p.mesh.geometry.getAttribute('position');
    let best = Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      const d = v.distanceToSquared(winCentre);
      if (d < best) { best = d; p.near.copy(v); }
    }
  }
  const byName = new Map(parts.map((p) => [p.name, p]));
  const tags = Array.from({ length: 8 }, () => nameTag('#334155'));
  for (const t of tags) root.add(t.object);
  const ticked = new Set<string>(); // ticked off on this device
  let lit: string | null = null; // tapped or chosen
  let shown: { v: PlayValues; t: number } = { v: {}, t: 0 };

  const stepIndex = (v: PlayValues) => clamp(Math.round(Number(v.step ?? 1)), 1, region.steps.length);
  const guided = (v: PlayValues) => String(v.mode ?? 'guided') !== 'free';

  function apply(v: PlayValues, t: number) {
    shown = { v, t };
    const free = !guided(v);
    const s = stepIndex(v);
    const step = region.steps[s - 1];
    const p = clamp(t / STEP_SECONDS, 0, 1);
    const on = (l: DissectLayer) => (free ? v[`l-${l}`] !== false : s >= region.appears[l]);
    // skin: closed, or opened inside the window
    let cut = 0, open = 0;
    if (free) open = v['l-skin'] === false ? 1 : 0;
    else if (s > 1) open = 1;
    else { cut = clamp(p / 0.4, 0, 1); open = clamp((p - 0.4) / 0.6, 0, 1); }
    if (free && open) cut = 1;
    const e = open < 0.5 ? 2 * open * open : 1 - Math.pow(-2 * open + 2, 2) / 2;
    for (const f of flapGroups) fold(f, e);
    dashes.visible = !free && s === 1 && cut < 1;
    cutLines.forEach((l) => {
      const idx = (l.geometry.index?.count ?? 0);
      l.geometry.setDrawRange(0, Math.floor(idx * cut));
      l.visible = cut > 0 && open < 0.98;
    });
    // fat: thick until it is cleaned
    let fat = on('fat') ? 0.92 : 0;
    if (!free) fat = s < 2 ? 0.92 : s === 2 ? 0.92 * (1 - p) : 0;
    if (fatMesh) { matOf(fatMesh).opacity = fat; fatMesh.visible = fat > 0.01 && open > 0.02; }
    // deep fascia: until it is opened
    let fascia = on('fascia') ? 0.85 : 0;
    if (!free && s >= 2) fascia = s < 3 ? 0.85 : s === 3 ? 0.85 * (1 - p) : 0;
    const reflected = new Set(!free && s === region.steps.length && step.action === 'reflect' ? step.reflect ?? [] : []);
    // the structure lit by Play (find: each in turn)
    let playLit: string | null = null;
    if (!free && step.action === 'find' && step.identify.length && t > 0 && p < 1) playLit = step.identify[Math.min(step.identify.length - 1, Math.floor(p * step.identify.length))].name;
    const glow = new Set([lit, playLit, String(v.find || '') || null].filter(Boolean) as string[]);
    for (const part of parts) {
      let vis = on(part.layer);
      let op = 1;
      if (part.layer === 'fascia') { op = fascia; vis = vis && fascia > 0.01; }
      if (reflected.has(part.name)) op = 1 - 0.8 * p;
      part.mesh.visible = vis;
      const mat = matOf(part.mesh);
      mat.opacity = op;
      mat.depthWrite = op > 0.95;
      const g = glow.has(part.name);
      mat.emissive.setHex(g ? 0xffffff : 0x000000);
      mat.emissiveIntensity = g ? 0.35 : 0;
    }
    // names: the ones ticked or lit in this step's list, and whatever is lit
    const names = [...new Set([...glow, ...step.identify.map((x) => x.name).filter((n) => ticked.has(n))])].filter((n) => byName.get(n)?.mesh.visible);
    tags.forEach((tg, i) => {
      const n = names[i];
      const part = n ? byName.get(n) : undefined;
      tg.set(part ? part.near : winCentre, part ? part.name.replace(/ muscle$/, '') : '', !!part);
    });
  }

  function readouts(): Readout[] {
    const v = shown.v;
    const s = stepIndex(v);
    const step = region.steps[s - 1];
    const out: Readout[] = [];
    if (!guided(v)) {
      out.push({ label: 'Free mode', value: 'Turn the layers on and off to see what lies under what. Tap a structure to name it.' });
      if (lit) out.push({ label: 'Tapped', value: lit });
      return out;
    }
    out.push({ label: `Step ${s} of ${region.steps.length}`, value: step.title });
    out.push({ label: 'Do this', value: step.todo });
    if (step.identify.length) {
      const done = step.identify.filter((x) => ticked.has(x.name)).length;
      out.push({
        label: `Identify (${done} of ${step.identify.length})`,
        value: step.identify.map((x) => `${ticked.has(x.name) ? '✓' : '○'} ${x.name.replace(/ muscle$/, '')}: ${x.say}`).join('\n'),
        tone: done === step.identify.length ? 'ok' : undefined,
      });
    }
    for (const gap of step.gaps ?? []) out.push({ label: 'Not in the 3D model yet', value: gap, tone: 'warn' });
    if (step.clinical) out.push({ label: 'Clinical note', value: step.clinical });
    if (lit && !step.identify.some((x) => x.name === lit)) out.push({ label: 'Tapped', value: lit });
    return out;
  }

  // tap: the first visible, solid-enough structure under the finger is named, lit and ticked
  const tapRay = new THREE.Raycaster();
  function pick(r: THREE.Raycaster) {
    tapRay.ray.copy(r.ray);
    const hits = tapRay.intersectObjects(parts.filter((x) => x.mesh.visible && matOf(x.mesh).opacity > 0.3).map((x) => x.mesh), false);
    // a structure on this step's list wins over a see-through sheet just in front of it (the deep fascia over a vein)
    const v = shown.v;
    const want = new Set(guided(v) ? region.steps[stepIndex(v) - 1].identify.map((x) => x.name) : []);
    const hit = hits.find((h) => want.has(h.object.name) && h.distance - hits[0].distance < 0.012) ?? hits[0];
    lit = hit ? hit.object.name : null;
    if (lit) ticked.add(lit);
    apply(shown.v, shown.t);
    return true;
  }

  apply({ mode: 'guided', step: 1 }, 0);
  return {
    object: root,
    labels: tags.map((t) => t.object),
    setControls(v) {
      if (v.find) ticked.add(String(v.find));
      if (String(v.step) !== String(shown.v.step) || String(v.mode) !== String(shown.v.mode)) lit = null; // a new step: nothing tapped yet
      apply(v, 0);
    },
    animate(t) {
      apply(shown.v, t);
    },
    readouts,
    pick,
  };
}

export const DISSECT_LAYERS = Object.entries(LAYER_LABELS) as [DissectLayer, string][];
