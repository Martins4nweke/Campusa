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
  bone: 0xe8e0cc, ligament: 0xcfd6d2, organ: 0xd99a8f,
};
const FILES = ['skin', 'vein', 'nerve', 'artery', 'muscle', 'fascia', 'bone', 'ligament', 'organ'] as const;
// Stage D7: the organs have their own colours (lungs, heart, airways, gut)
const organColor = (name: string) =>
  /lobe of .* lung/i.test(name) ? 0xe2a7a0 : /atrium|ventricle|papillary|leaflet/i.test(name) ? 0xa9473f : /bronch|trachea/i.test(name) ? 0xd9cdb8 : COLORS.organ;
const SUPERFICIAL_VEIN = /^(cephalic|basilic|median cubital|median antebrachial|dorsal venous|great saphenous|small saphenous|external jugular|anterior jugular)/i; // stage D6: the jugular veins of the neck lie in the superficial fascia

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
  if (/^superficial epigastric/i.test(name)) return 'super'; // stage D8: in the fat of the abdominal wall
  if (file === 'vein') return SUPERFICIAL_VEIN.test(name) ? 'super' : 'nv';
  if (file === 'nerve') return /cutaneous/i.test(name) ? 'super' : 'nv';
  if (file === 'artery') return 'nv';
  if (file === 'muscle') return 'muscle';
  if (file === 'fascia') return 'fascia';
  if (file === 'organ') return 'nv'; // stage D6: the trachea and oesophagus show with the deep contents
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

// Stage D3b: body segments of the skin, by atlas folder (heights in model space)
export const SEGMENT_WORDS: Record<string, string> = {
  arm: 'shoulder and arm', forearm: 'forearm', hand: 'hand', thigh: 'buttock and thigh', leg: 'leg', foot: 'foot',
  chest: 'chest', back: 'back', abdomen: 'abdomen', pelvis: 'hips and buttocks', head: 'head and neck', skin: 'skin',
};
function segmentOf(folder: string, p: THREE.Vector3): string {
  if (folder === 'upper-limb') return p.y >= 1.09 ? 'arm' : p.y >= 0.86 ? 'forearm' : 'hand';
  if (folder === 'lower-limb') return p.y >= 0.45 ? 'thigh' : p.y >= 0.075 ? 'leg' : 'foot';
  if (folder === 'thorax') return p.z >= -0.015 ? 'chest' : 'back';
  if (folder === 'spine') return 'back';
  if (folder === 'abdomen') return 'abdomen';
  if (folder === 'pelvis') return 'pelvis';
  if (folder === 'head-neck') return 'head';
  return 'skin';
}

interface Part {
  name: string;
  layer: DissectLayer;
  mesh: THREE.Mesh;
  near: THREE.Vector3; // the point of the structure nearest the middle of the window (for its label)
}

export async function buildDissection(base: string, params: PlayValues = {}): Promise<BuiltAsset> {
  const region: DissectRegion = DISSECT_REGIONS[String(params.region || 'cubital-fossa')] ?? DISSECT_REGIONS['cubital-fossa'];
  // Stage D6: the head and neck models are in the newer atlas folder (v11, beside the v10 base), as in the other views
  const dirOf = (folder: string) => (folder === 'head-neck' ? `${base}/../v11/head-neck` : `${base}/${folder}`);
  const root = new THREE.Group();
  // a soft light from behind and from the side away from the main light, so back views (the back of the arm,
  // forearm and hand) are not in shadow
  const fill = new THREE.DirectionalLight(0xffffff, 0.7);
  fill.position.set(-1, 1.2, -1.6);
  root.add(fill);
  // the sole is seen from below: a light from under the foot (in the turned frame of a foot region, "down" is +z)
  if (region.tilt === 'foot') {
    const under = new THREE.DirectionalLight(0xffffff, 0.9);
    under.position.set(0.2, 0.4, 1.5);
    root.add(under);
  }
  const box = new THREE.Box3(new THREE.Vector3(...region.box.min), new THREE.Vector3(...region.box.max));
  // Stage D7: a region loads its folder's organs only when it asks for them (organs: true)
  const lists = await Promise.all(FILES.map((f) => (f === 'organ' && !region.organs ? Promise.resolve([]) : loadNamed(`${dirOf(region.folder)}/${f}.glb`))));
  // other folders: their skin (cut too) and the named structures taken from them
  const moreSkins = await Promise.all((region.skins ?? []).map((f) => loadNamed(`${dirOf(f)}/skin.glb`)));
  const more = await Promise.all((region.more ?? []).map((x) => loadNamed(`${dirOf(x.folder)}/${x.file}.glb`).then((l) => l.filter((m) => x.match.test(m.name)).map((m) => [x.file, m] as const))));
  // Stage D4: a foot region is worked in a turned frame (model z becomes up); the group is turned back for display
  const TILT = region.tilt === 'foot' ? new THREE.Matrix4().makeRotationX(-Math.PI / 2) : null;
  if (TILT) {
    for (const m of [...lists.flat(), ...moreSkins.flat(), ...more.flat().map((x) => x[1])]) m.geometry.applyMatrix4(TILT);
    root.quaternion.setFromRotationMatrix(TILT.clone().invert());
  }
  const UNTILT = TILT ? TILT.clone().invert() : null; // back to model space (body segments are named in model space)
  const parts: Part[] = [];
  const skinGeos: THREE.BufferGeometry[] = moreSkins.flat().map((m) => m.geometry);
  const skinFolders: string[] = moreSkins.flatMap((l, i) => l.map(() => (region.skins ?? [])[i]));
  const axisPts: THREE.Vector3[] = [];
  const entries: (readonly [string, THREE.Mesh])[] = [...FILES.flatMap((file, i) => lists[i].map((m) => [file, m] as const)), ...more.flat()];
  {
    for (const [file, m] of entries) {
      if (file === 'skin') {
        skinGeos.push(m.geometry);
        skinFolders.push(region.folder);
        continue;
      }
      m.name = m.name.replace(/ \(right\)$/, '');
      // Stage D5: Z-Anatomy calls the upper fibres of trapezius (neck to the tip of the shoulder) "ascending part" and
      // the lower fibres "descending part"; Terminologia Anatomica names them the other way round, as our text does
      if (/^Ascending part of trapezius muscle/.test(m.name)) m.name = m.name.replace('Ascending', 'Descending');
      else if (/^Descending part of trapezius muscle/.test(m.name)) m.name = m.name.replace('Descending', 'Ascending');
      m.geometry.computeBoundingBox();
      if (!m.geometry.boundingBox!.intersectsBox(box) || region.exclude?.test(m.name)) continue;
      if (file === 'bone' && region.axisBones?.includes(m.name)) {
        const p = m.geometry.getAttribute('position');
        for (let k = 0; k < p.count; k += 3) axisPts.push(new THREE.Vector3().fromBufferAttribute(p, k));
      }
      m.material = material(file === 'organ' ? organColor(m.name) : COLORS[file] ?? 0xcccccc, file === 'fascia' ? THREE.DoubleSide : THREE.FrontSide);
      // drawing order from deep to superficial, so each see-through layer covers what lies under it
      m.renderOrder = file === 'fascia' ? 3 : layerOf(file, m.name) === 'super' ? 4 : 1;
      root.add(m);
      parts.push({ name: m.name, layer: layerOf(file, m.name), mesh: m, near: new THREE.Vector3() });
    }
  }

  // Stage D5: cut planes (each 'clip' step): the back of the named structures goes, between the window's heights.
  // A point is cut only when it is behind the cut AND inside the heights (clipIntersection). Planes are kept in the
  // region's own space and moved to world space before each picture.
  // Stage D6: a cut can also come from the side (x: the outer part, towards the right side of the body, is taken away,
  // as when the zygomatic arch and the ramus of the mandible are removed). Stage D7: or from the front (front: what
  // lies in front of it goes, as when the front of the chest wall is lifted off)
  const clips = region.steps.map((x, i) => ({ k: i + 1, c: x.action === 'clip' ? x.clip : undefined })).filter((x) => x.c) as { k: number; c: { match: RegExp; z?: number; x?: number; front?: number } }[];
  const clipLocal = clips.map((x) => [new THREE.Plane(x.c.x !== undefined ? new THREE.Vector3(1, 0, 0) : x.c.front !== undefined ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 0, 1), 1), new THREE.Plane(new THREE.Vector3(0, -1, 0), region.window.yBottom), new THREE.Plane(new THREE.Vector3(0, 1, 0), -region.window.yTop)]);
  const clipWorld = clipLocal.map((l) => l.map((x) => x.clone()));
  const clipOf = new Map<Part, number>();
  for (const part of parts) {
    const i = clips.findIndex((x) => x.c.match.test(part.name));
    if (i >= 0) clipOf.set(part, i);
  }
  const BEHIND = -0.3; // a cut this far back takes nothing away
  // Stage D8: the step that takes each part out by its name (liftMatch), if any
  const liftAt = new Map<Part, number>();
  for (const part of parts) {
    const k = region.steps.findIndex((x) => x.liftMatch?.test(part.name)) + 1;
    if (k) liftAt.set(part, k);
  }

  // ---- the limb's axis at the window: the middle of the bones, slice by slice ----
  const { yBottom: yB, yTop: yT, half } = region.window;
  const C0 = region.window.centre ?? 0; // the middle of the window, as an angle round the axis
  const rMax = region.window.rMax ?? 0.075;
  const yMid = (yB + yT) / 2;
  const centreAt = (() => {
    if (region.axis) { const a = region.axis; return () => new THREE.Vector2(a.x, a.z); }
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
  // angle round the axis from the middle of the window (the front, +z, is 0; negative towards -x)
  const angleOf = (p: THREE.Vector3) => {
    const c = centreAt(p.y);
    let a = Math.atan2(p.x - c.x, p.z - c.y) / D2R - C0;
    while (a > 180) a -= 360;
    while (a < -180) a += 360;
    return a;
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
      if (v.y > yB - 0.04 && v.y < yT + 0.04 && radialOf(v).length() < rMax * 0.7 && Math.abs(angleOf(v)) < half + 30) near = true;
      else if (region.axis && v.y > yB - 0.04 && v.y < yT + 0.04 && Math.abs(angleOf(v)) < half + 40 && radialOf(v).length() < rMax) near = true;
    }
    if (!near && !region.keep?.test(parts[i].name)) {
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
      const ang = (C0 + f.sign * half - f.sign * (sOut / foldR) / D2R) * D2R;
      const c = centreAt(f.y[i]);
      const rr = f.r[i] + lift;
      pa.setXYZ(i, c.x + rr * Math.sin(ang), f.y[i], c.y + rr * Math.cos(ang));
    }
    pa.needsUpdate = true;
    f.geo.computeVertexNormals();
    f.geo.computeBoundingSphere();
  };
  const fatMat = new THREE.MeshStandardMaterial({ color: COLORS.fat, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false });
  // Stage D3b: the skin outside the window is kept as body segments, so a tap on the skin can take off one segment
  const skinSegs = new Map<string, THREE.Mesh[]>();
  const windowSeg = (() => {
    const c = centreAt(yMid);
    const p = new THREE.Vector3(c.x + rMax * 0.6 * Math.sin(C0 * D2R), yMid, c.y + rMax * 0.6 * Math.cos(C0 * D2R));
    return segmentOf(region.skins?.length ? region.skins[0] : region.folder, TILT ? p.applyMatrix4(UNTILT!) : p);
  })();
  const skinGroup = new THREE.Group();
  root.add(skinGroup);
  const probe: THREE.Mesh[] = [];
  if (skinGeos.length) {
    const rest = new Map<string, number[]>(); // body segment -> triangles of skin outside the window
    const restNear = new Map<string, number[]>(); // the cut edge around the window, seen from inside (the rest of the shell's inside stays hidden)
    const flaps: number[][] = [[], []]; // lateral (angle < 0), medial (angle > 0)
    const fat: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    let rSum = 0, rN = 0;
    for (const [gi, sg] of skinGeos.entries()) {
    const folder = skinFolders[gi] ?? region.folder;
    const g = sg.index ? sg.toNonIndexed() : sg;
    probe.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      // Stage D6: the head and neck skin and the trunk's skin both cover the neck; one is kept above the join, the other below
      if (region.skinJoin !== undefined && (folder === region.folder ? m.y < region.skinJoin : m.y >= region.skinJoin)) continue;
      const tri = [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
      const r = radialOf(m).length();
      const ang = angleOf(m);
      const inWin = m.y >= yB && m.y <= yT && Math.abs(ang) <= half && r < rMax;
      if (!inWin) {
        const seg = segmentOf(folder, TILT ? m.clone().applyMatrix4(UNTILT!) : m);
        if (!rest.has(seg)) { rest.set(seg, []); restNear.set(seg, []); }
        rest.get(seg)!.push(...tri);
        if (m.y > yB - 0.02 && m.y < yT + 0.02 && Math.abs(ang) < half + 25 && r < rMax) restNear.get(seg)!.push(...tri);
        continue;
      }
      rSum += r; rN++;
      flaps[ang < 0 ? 0 : 1].push(...tri);
      for (const v of [a, b, c]) {
        const d = radialOf(v).normalize().multiplyScalar(0.003);
        fat.push(v.x - d.x, v.y, v.z - d.z);
      }
    }
    }
    const mk = (arr: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      geo.computeVertexNormals();
      return geo;
    };
    for (const [seg, arr] of rest) {
      const outer = new THREE.Mesh(mk(arr), skinOuter);
      const inner = new THREE.Mesh(mk(restNear.get(seg) ?? []), skinInner);
      outer.userData.skinSeg = inner.userData.skinSeg = seg;
      skinGroup.add(outer, inner);
      skinSegs.set(seg, [...(skinSegs.get(seg) ?? []), outer, inner]);
    }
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
      const fo = new THREE.Mesh(geo, skinOuter), fi = new THREE.Mesh(geo, skinInner);
      fo.userData.skinSeg = fi.userData.skinSeg = windowSeg;
      skinGroup.add(fo, fi);
      skinSegs.set(windowSeg, [...(skinSegs.get(windowSeg) ?? []), fo, fi]);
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
    const dir = new THREE.Vector3(Math.sin((angDeg + C0) * D2R), 0, Math.cos((angDeg + C0) * D2R));
    const from = new THREE.Vector3(c.x, y, c.y).addScaledVector(dir, rMax + 0.15);
    ray.set(from, dir.clone().negate());
    // the skin surface nearest the axis on this side (not the trunk, which a ray beside a limb may cross first)
    const hits = probe.length ? ray.intersectObjects(probe, false).filter((h) => h.distance < rMax + 0.15) : [];
    const hit = hits[hits.length - 1];
    const p = hit ? hit.point : new THREE.Vector3(c.x, y, c.y).addScaledVector(dir, rMax * 0.6);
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
    const r = rMax * 0.45;
    return new THREE.Vector3(c.x + r * Math.sin(C0 * D2R), yMid, c.y + r * Math.cos(C0 * D2R));
  })();
  // each label points at the middle of the part of the structure that lies in the window (a point on it), so the
  // leader lines spread out instead of meeting at one spot; a structure outside the window points at its nearest point
  for (const p of parts) {
    const pa = p.mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    const mid = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      if (v.y >= yB && v.y <= yT && Math.abs(angleOf(v)) <= half + 10) { mid.add(v); n++; }
    }
    const target = n ? mid.multiplyScalar(1 / n) : winCentre;
    let best = Infinity;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      // nearest point to the target, favouring the front of the window (towards the viewer)
      const d = v.distanceToSquared(target) - 0.3 * radialOf(v).length() * 0.001;
      if (d < best) { best = d; p.near.copy(v); }
    }
  }
  // Stage D3a: a few points on each structure inside the window; its name points at one the camera can see, and is
  // hidden (with a note) when the structure is hidden behind others from this side
  const cands = new Map<string, THREE.Vector3[]>();
  const inWindow = new Set<string>(); // stage D10: the structures that reach into the window (named when they are sheets or lifted)
  for (const p of parts) {
    const pa = p.mesh.geometry.getAttribute('position');
    const inWin: THREE.Vector3[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      if (v.y >= yB - 0.01 && v.y <= yT + 0.01 && Math.abs(angleOf(v)) <= half + 10) inWin.push(v.clone());
    }
    if (inWin.length) inWindow.add(p.name);
    const src = inWin.length ? inWin : [p.near.clone()];
    const step = Math.max(1, Math.floor(src.length / 24));
    const list = [p.near.clone()];
    for (let i = 0; i < src.length && list.length < 25; i += step) list.push(src[i]);
    cands.set(p.name, list);
  }
  const byName = new Map(parts.map((p) => [p.name, p]));
  // stage D10: the name of the fat points at the point of the fat nearest the middle of the window
  const fatAt = winCentre.clone();
  if (fatMesh) {
    const fa = fatMesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let best = Infinity;
    for (let i = 0; i < fa.count; i += 3) {
      v.fromBufferAttribute(fa, i);
      const d = v.distanceToSquared(winCentre);
      if (d < best) { best = d; fatAt.copy(v); }
    }
  }
  const tags = Array.from({ length: 16 }, () => nameTag('#334155')); // stage D10: 16 (was 12), the sheets and the lifted parts are named too
  for (const t of tags) root.add(t.object);
  const ticked = new Set<string>(); // ticked off on this device
  let lit: string | null = null; // tapped or chosen
  let shown: { v: PlayValues; t: number } = { v: {}, t: 0 };
  let skinOffNow: string[] = [];
  // Stage 83: what Guided mode had already removed when Free mode was chosen (Free mode starts from there)
  let freeBase = { skin: false, fat: false, fascia: false };

  const stepIndex = (v: PlayValues) => clamp(Math.round(Number(v.step ?? 1)), 1, region.steps.length);
  const guided = (v: PlayValues) => String(v.mode ?? 'guided') !== 'free';

  // Stage D10 (owner, 16 Nov): choosing a step shows it done; Play is optional and shows it happening from the start
  let playingNow = false;
  function apply(v: PlayValues, t: number) {
    shown = { v, t };
    const free = !guided(v);
    const s = stepIndex(v);
    const step = region.steps[s - 1];
    const p = !free && !playingNow && t <= 0 ? 1 : clamp(t / STEP_SECONDS, 0, 1);
    const on = (l: DissectLayer) => (free ? v[`l-${l}`] !== false : s >= region.appears[l]);
    // Stage 83, Free mode: Play peels the layers away in order, about a second each (skin, fat, superficial veins and
    // nerves, deep fascia, then the muscles turn see-through); a layer switched off is away; the layers already
    // removed in Guided mode, when Free mode was chosen, stay removed.
    const PEEL: DissectLayer[] = ['skin', 'fat', 'super', 'fascia', 'muscle'];
    const gone = (l: DissectLayer) => (free ? clamp(t / 1.2 - PEEL.indexOf(l), 0, 1) : 0);
    // skin: closed, or opened inside the window
    let cut = 0, open = 0;
    if (free) open = v['l-skin'] === false || freeBase.skin ? 1 : gone('skin');
    else if (s > 1) open = 1;
    else { cut = clamp(p / 0.4, 0, 1); open = clamp((p - 0.4) / 0.6, 0, 1); }
    if (free && open) cut = 1;
    const e = open < 0.5 ? 2 * open * open : 1 - Math.pow(-2 * open + 2, 2) / 2;
    for (const f of flapGroups) fold(f, e);
    // Stage D3b: skin taken off (the "Skin" control: '' on, 'all', or the segments tapped, e.g. "forearm,hand")
    const skinV = String(v.skin ?? '');
    const off = new Set(skinV === 'all' ? [...skinSegs.keys()] : skinV.split(',').filter(Boolean));
    for (const [seg, meshes] of skinSegs) for (const m of meshes) m.visible = !off.has(seg);
    skinOffNow = [...off].filter((x) => skinSegs.has(x));
    const windowOff = off.has(windowSeg);
    dashes.visible = !free && s === 1 && cut < 1 && !windowOff;
    cutLines.forEach((l) => {
      const idx = (l.geometry.index?.count ?? 0);
      l.geometry.setDrawRange(0, Math.floor(idx * cut));
      l.visible = cut > 0 && open < 0.98 && !windowOff;
    });
    // fat: thick until it is cleaned
    let fat = on('fat') && !freeBase.fat ? 0.92 * (1 - gone('fat')) : 0;
    if (!free) fat = s < 2 ? 0.92 : s === 2 ? 0.92 * (1 - p) : 0;
    if (fatMesh) { matOf(fatMesh).opacity = fat; fatMesh.visible = fat > 0.01 && (open > 0.02 || windowOff); }
    // deep fascia: until it is opened
    // deep fascia: each sheet stays until the step that opens it (a 'fascia' step; its open list, or every sheet)
    const fasciaOp = (name: string) => {
      if (free) return on('fascia') && !freeBase.fascia ? 0.85 * (1 - gone('fascia')) : 0;
      const k = region.steps.findIndex((x) => x.action === 'fascia' && (!x.open || x.open.includes(name))) + 1;
      if (!k || s < k) return 0.85;
      return s === k ? 0.85 * (1 - p) : 0;
    };
    // muscles lifted aside: in the step that does it (as Play runs), and in every later step (already aside)
    const reflectNow = new Set(!free && step.action === 'reflect' ? step.reflect ?? [] : []);
    const reflectDone = new Set(free ? [] : region.steps.slice(0, s - 1).flatMap((x) => (x.action === 'reflect' ? x.reflect ?? [] : [])));
    // Stage D7: parts taken right out (a step with lift: the lungs lifted out of the chest) go completely, not see-through
    const liftedOut = new Set(free ? [] : region.steps.slice(0, s).flatMap((x) => (x.action === 'reflect' && x.lift ? x.reflect ?? [] : [])));
    // Stage D5: the cuts (Guided: from their step on, moving in as Play runs; Free: once the muscles are off)
    clips.forEach((x, i) => {
      const f = free ? gone('muscle') : s < x.k ? 0 : s === x.k ? p : 1;
      if (x.c.front !== undefined) { clipLocal[i][0].constant = -BEHIND + (x.c.front + BEHIND) * f; return; } // cut where z > the cut's place
      const at = x.c.x ?? x.c.z ?? BEHIND;
      clipLocal[i][0].constant = -(BEHIND + (at - BEHIND) * f); // cut where z (or x) < the cut's place
    });
    // the structure lit by Play (find: each in turn)
    let playLit: string | null = null;
    if (!free && step.action === 'find' && step.identify.length && t > 0 && p < 1) playLit = step.identify[Math.min(step.identify.length - 1, Math.floor(p * step.identify.length))].name;
    const glow = new Set([lit, playLit, String(v.find || '') || null].filter(Boolean) as string[]);
    for (const part of parts) {
      let vis = on(part.layer);
      let op = 1;
      if (part.layer === 'fascia') { op = fasciaOp(part.name); vis = vis && op > 0.01; }
      if (free && part.layer === 'super') { op = 1 - gone('super'); vis = vis && op > 0.01; }
      if (free && part.layer === 'muscle') op = 1 - 0.85 * gone('muscle');
      if (reflectDone.has(part.name)) op = liftedOut.has(part.name) ? 0 : 0.15;
      else if (reflectNow.has(part.name)) op = liftedOut.has(part.name) ? 1 - p : 1 - 0.85 * p;
      // Stage D8: a step can take out every part whose name matches (liftMatch: the gut lifted out of the abdomen)
      const lk = liftAt.get(part);
      if (!free && lk !== undefined && s >= lk) op = s === lk ? Math.min(op, 1 - p) : 0;
      if ((liftedOut.has(part.name) || lk !== undefined) && op < 0.01) vis = false;
      part.mesh.visible = vis;
      const mat = matOf(part.mesh);
      // Stage D5: the viewer copies materials, so the cut planes are put on the copy in use
      const ci = clipOf.get(part);
      if (ci !== undefined && mat.clippingPlanes !== clipWorld[ci]) {
        mat.clippingPlanes = clipWorld[ci];
        mat.clipIntersection = true;
        mat.side = THREE.DoubleSide; // the inside shows at the cut
        mat.needsUpdate = true;
      }
      mat.opacity = op;
      mat.depthWrite = op > 0.95;
      const g = glow.has(part.name);
      mat.emissive.setHex(g ? 0xffffff : 0x000000);
      mat.emissiveIntensity = g ? 0.35 : 0;
    }
    // names: the ones ticked or lit in this step's list, and whatever is lit
    // Stage D2a: in Guided mode every structure on the step's list is named on the model (the lab's "Hide labels"
    // hides them); in Free mode only what is tapped or lit. The lit or tapped one comes first.
    const listed = free ? [] : step.identify.map((x) => x.name);
    // Stage D10 (owner: "label everything"): in Guided mode the deep fascia still over the window and every part lifted
    // aside (reflected) are named too, so nothing on the screen is unexplained
    const opensLater = (name: string) => region.steps.some((x, i) => i + 1 >= s && x.action === 'fascia' && (!x.open || x.open.includes(name)));
    const sheets = free ? [] : parts.filter((x) => x.layer === 'fascia' && inWindow.has(x.name) && opensLater(x.name)).map((x) => x.name);
    const cutAway = (n: string) => { const pt = byName.get(n); const ci = pt ? clipOf.get(pt) : undefined; return ci !== undefined && clips[ci].k <= s; };
    const lifted = free ? [] : [...reflectNow, ...reflectDone].filter((n) => !liftedOut.has(n) && inWindow.has(n) && !cutAway(n));
    const names = [...new Set([...glow, ...listed, ...sheets, ...lifted])].filter((n) => byName.get(n)?.mesh.visible && matOf(byName.get(n)!.mesh).opacity > 0.05);
    const fatShown = !free && !!fatMesh && fatMesh.visible && matOf(fatMesh).opacity > 0.3;
    tagged = names.slice(0, tags.length - (fatShown ? 1 : 0));
    tags.forEach((tg, i) => {
      if (fatShown && i === tags.length - 1) { tg.set(fatAt, 'Superficial fascia (fat)', true); return; }
      const n = tagged[i];
      const part = n ? byName.get(n) : undefined;
      const text = part ? part.name.replace(/ muscle( \(left\))?$/, '$1') + (lifted.includes(part.name) && !listed.includes(part.name) && !glow.has(part.name) ? ' (lifted aside)' : '') : '';
      tagText[i] = text;
      tg.set(part ? anchorOf.get(n!) ?? part.near : winCentre, text, !!part);
    });
  }
  // which named structures the camera can see from where it is now (checked a few times a second while it moves)
  let tagged: string[] = [];
  const tagText: string[] = []; // stage D10: each name's words (with "(lifted aside)" where it applies)
  const anchorOf = new Map<string, THREE.Vector3>();
  const hiddenNow = new Set<string>();
  const seeRay = new THREE.Raycaster();
  const camAt = new THREE.Vector3();
  let lastCam = '';
  let lastCheck = 0;
  // stage 84b: the hidden-name check fires many rays at the models, which stalled the picture while someone turned the
  // model. It now waits until the camera has been still for a moment (or runs at most every 0.8 s while moving), and
  // leaves a gap of eight times what the last check cost.
  let lastMoveAt = 0;
  let dirty = false;
  let checkCost = 0;
  function frame(camera: THREE.Camera) {
    camera.getWorldPosition(camAt);
    root.updateMatrixWorld();
    clipLocal.forEach((l, i) => l.forEach((pl, j) => clipWorld[i][j].copy(pl).applyMatrix4(root.matrixWorld)));
    root.worldToLocal(camAt);
    const key = `${camAt.x.toFixed(3)},${camAt.y.toFixed(3)},${camAt.z.toFixed(3)}|${tagged.join(',')}|${shown.t.toFixed(1)}`;
    const now = performance.now();
    if (key !== lastCam) {
      lastCam = key;
      lastMoveAt = now;
      dirty = true;
    }
    if (!dirty) return;
    const settled = now - lastMoveAt > 150;
    if (now - lastCheck < Math.max(settled ? 250 : 800, checkCost * 8)) return;
    dirty = !settled; // a check made while still moving is followed by one when it has stopped
    lastCheck = now;
    // stage D10: rays do not see the cut planes, so a part that has been cut (the chest wall lifted off, the laminae
    // removed) must not hide the names behind it
    const sNow = stepIndex(shown.v);
    const isCut = (x: Part) => { const ci = clipOf.get(x); return ci !== undefined && (!guided(shown.v) || clips[ci].k <= sNow); };
    const solid = parts.filter((x) => x.mesh.visible && matOf(x.mesh).opacity > 0.5 && !isCut(x)).map((x) => x.mesh);
    const skins = skinGroup.children.filter((o) => o.visible);
    tags.forEach((tg, i) => {
      const n = tagged[i];
      const part = n ? byName.get(n) : undefined;
      if (!part) return;
      let seen: THREE.Vector3 | null = null;
      for (const pt of cands.get(n!) ?? []) {
        const dir = pt.clone().sub(camAt);
        const dist = dir.length();
        seeRay.set(camAt, dir.normalize());
        seeRay.far = dist - 0.002;
        const block = seeRay.intersectObjects([...solid.filter((m) => m !== part.mesh), ...skins], false)[0];
        if (!block) { seen = pt; break; }
      }
      if (seen) {
        anchorOf.set(n!, seen);
        hiddenNow.delete(n!);
        tg.set(seen, tagText[i] || part.name.replace(/ muscle( \(left\))?$/, '$1'), true);
      } else {
        hiddenNow.add(n!);
        tg.set(part.near, '', false);
      }
    });
    checkCost = performance.now() - now;
  }

  function readouts(): Readout[] {
    const v = shown.v;
    const s = stepIndex(v);
    const step = region.steps[s - 1];
    const out: Readout[] = [];
    if (skinOffNow.length) out.push({ label: 'Skin taken off', value: `${skinOffNow.length >= skinSegs.size ? 'all of it' : skinOffNow.map((x) => SEGMENT_WORDS[x] ?? x).join(', ')}. To put it back: Skin, "On (as dissected)".` });
    if (!guided(v)) {
      out.push({ label: 'Free mode', value: 'Turn the layers on and off to see what lies under what. Tap a structure to name it, or the skin to take that part off.' });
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
    const behind = tagged.filter((n) => hiddenNow.has(n));
    if (behind.length) out.push({ label: 'Hidden from this side', value: `${behind.map((n) => n.replace(/ muscle$/, '')).join(', ')}: turn the model, or go on to a later step, which lifts what lies over it.` });
    for (const gap of step.gaps ?? []) out.push({ label: 'Not in the 3D model yet', value: gap, tone: 'warn' });
    if (step.clinical) out.push({ label: 'Clinical note', value: step.clinical });
    if (lit) out.push({ label: 'Tapped', value: lit.replace(/ muscle$/, '') });
    return out;
  }

  // tap: the first visible, solid-enough structure under the finger is named, lit and ticked
  const tapRay = new THREE.Raycaster();
  function pick(r: THREE.Raycaster): boolean | { play: PlayValues } {
    tapRay.ray.copy(r.ray);
    root.updateMatrixWorld();
    tapRay.ray.applyMatrix4(root.matrixWorld.clone().invert());
    const skinHit = tapRay.intersectObjects(skinGroup.children.filter((o) => o.visible && o.userData.skinSeg), false)[0];
    const partHit = tapRay.intersectObjects(parts.filter((x) => x.mesh.visible && matOf(x.mesh).opacity > 0.3).map((x) => x.mesh), false)[0];
    if (skinHit && (!partHit || skinHit.distance < partHit.distance)) {
      const seg = skinHit.object.userData.skinSeg as string;
      const cur = String(shown.v.skin ?? '');
      const list = cur === 'all' ? [] : cur.split(',').filter(Boolean);
      if (!list.includes(seg)) list.push(seg);
      return { play: { skin: list.length >= skinSegs.size ? 'all' : list.join(',') } };
    }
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
      if (!guided(v) && guided(shown.v) && shown.v.step !== undefined) {
        const done = region.steps.slice(0, stepIndex(shown.v) - 1).map((x) => x.action);
        freeBase = { skin: done.includes('cut'), fat: done.includes('fat'), fascia: done.includes('fascia') };
      } else if (guided(v)) freeBase = { skin: false, fat: false, fascia: false };
      if (String(v.step) !== String(shown.v.step) || String(v.mode) !== String(shown.v.mode)) lit = null; // a new step: nothing tapped yet
      apply(v, 0);
    },
    animate(t) {
      apply(shown.v, t);
    },
    setPlaying(playing) {
      playingNow = playing;
    },
    readouts,
    pick,
    frame,
  };
}

export const DISSECT_LAYERS = Object.entries(LAYER_LABELS) as [DissectLayer, string][];
