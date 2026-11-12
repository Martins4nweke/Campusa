// Stage 97: a virtual radiograph and a virtual scan slice, made from the atlas meshes in software (no second graphics
// context, so it works on the same phones and laptops as the rest of the lab and can be tested without a browser).
//
// Radiograph: a point source and a flat detector. Every triangle of a closed mesh is projected through the source onto the
// detector; its distance from the source is added where the ray leaves the mesh and taken away where it enters, so each
// pixel gets the length of the ray inside the mesh (the chord). Bones are drawn twice: as they are, and shrunk inwards along
// their normals by the cortical thickness; the difference is the path through the cortex and the inner chord the path
// through the cancellous bone. Soft tissue is the length of the ray inside the skin (the union of the spans of the skin
// pieces, which are open where the atlas regions meet), less the lungs and the airway. The attenuation is the sum of
// linear attenuation coefficient times path length; brighter means more attenuation, as on a radiograph. Divergence from the
// point source gives magnification and distortion; nothing else (scatter, the heel effect, film response) is modelled.
//
// Slice: every mesh is cut by a plane; the cut edges are filled row by row (even-odd), the tissue with the higher priority
// wins where pieces overlap, and the inside of the skin that no structure fills is fat. Bones get a cortical rim. Greys are
// set by tissue class for CT (soft-tissue and bone windows) and MRI (T1 and T2); they are teaching values, not a physical
// simulation of the scanners.

import * as THREE from 'three';

export type V3 = THREE.Vector3;

/** A mesh ready for projection: positions in its own (rest) frame, triangles, and the inner shell for bones. */
export interface FilmMesh {
  name: string;
  kind: 'bone' | 'skin' | 'lung' | 'air';
  pos: Float32Array;
  inner?: Float32Array;
  idx: Uint32Array;
  /** world (root-local) matrix, updated by the caller before each picture */
  matrix: THREE.Matrix4;
  /** included in the picture */
  on: boolean;
  /** skin: pieces of one part of the body (the trunk, one arm, one leg). The atlas splits the skin by region, so a piece is
   *  often only the front or the back; the soft-tissue path is taken from the first to the last skin surface of each
   *  group, and the groups are joined. */
  group?: string;
  /** lung and air: how much soft tissue each metre of the span replaces (default 1 - mu/mu_soft); negative puts tissue
   *  back (a collapsed lung inside air, a heart grown into the lung) */
  factor?: number;
  /** bone: share of full density (healing callus and a mending fracture line are less dense than mature bone) */
  density?: number;
  /** lung tissue: carries the vessel markings (a collapsed lung keeps them, the air of a pneumothorax has none) */
  tissue?: boolean;
  /** skin as a stack of 1 cm slices, each the convex outline of the skin points in it (the atlas skin is in open pieces,
   *  some only the front or the back, so the body outline is rebuilt from all of them) */
  hull?: { y0: number; dy: number; polys: (Float64Array | null)[]; cx: number; cz: number; box: THREE.Box3 };
}

/** A body part's outline as slices: the convex hull of the skin points in each 1 cm slice (x, z). */
export function hullMesh(name: string, geos: THREE.BufferGeometry[], keep: (p: THREE.Vector3) => boolean = () => true, dy = 0.01): FilmMesh {
  const pts: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  for (const g of geos) {
    const p = g.getAttribute('position');
    const ix = g.getIndex();
    const used = new Uint8Array(p.count);
    if (ix) for (let i = 0; i < ix.count; i++) used[ix.getX(i)] = 1;
    else used.fill(1);
    for (let i = 0; i < p.count; i++) if (used[i]) { v.fromBufferAttribute(p as THREE.BufferAttribute, i); if (keep(v)) pts.push(v.clone()); }
  }
  const box = new THREE.Box3().setFromPoints(pts);
  const y0 = box.min.y, n = Math.max(1, Math.ceil((box.max.y - y0) / dy));
  const bins: number[][] = Array.from({ length: n }, () => []);
  for (const p of pts) {
    const i = Math.floor((p.y - y0) / dy);
    for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < n) bins[j].push(p.x, p.z); // a little overlap smooths the steps
  }
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p.x; cz += p.z; }
  cx /= Math.max(1, pts.length);
  cz /= Math.max(1, pts.length);
  const polys = bins.map((b) => (b.length >= 6 ? convex(b) : null));
  return { name, kind: 'skin', pos: new Float32Array(0), idx: new Uint32Array(0), matrix: new THREE.Matrix4(), on: true, hull: { y0, dy, polys, cx, cz, box } };
}
/** Convex hull (counter-clockwise) of points given as x, z pairs (monotone chain). */
function convex(xz: number[]): Float64Array {
  const P: [number, number][] = [];
  for (let i = 0; i < xz.length; i += 2) P.push([xz[i], xz[i + 1]]);
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  const h = lo.slice(0, -1).concat(hi.slice(0, -1));
  const out = new Float64Array(h.length * 2);
  h.forEach((p, i) => { out[i * 2] = p[0]; out[i * 2 + 1] = p[1]; });
  return out;
}
/** Where a ray (from S along D, both in the hull's frame) is inside the hull: [t0, t1] along D, or null. */
function hullHit(h: NonNullable<FilmMesh['hull']>, Sx: number, Sy: number, Sz: number, Dx: number, Dy: number, Dz: number): [number, number] | null {
  // the slice: where the ray passes closest to the part's axis; blended with the next slice so the outline has no steps
  const dd = Dx * Dx + Dz * Dz;
  if (dd < 1e-12) return null;
  const tc = ((h.cx - Sx) * Dx + (h.cz - Sz) * Dz) / dd;
  const f = (Sy + tc * Dy - h.y0) / h.dy - 0.5;
  const i = Math.floor(f), w = f - i;
  const a = sliceHit(h, i, Sx, Sz, Dx, Dz), b = sliceHit(h, i + 1, Sx, Sz, Dx, Dz);
  if (a && b) return [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
  // at the end of the part: shrink toward nothing over the half slice
  const one = a ?? b;
  const ww = a ? 1 - w : w;
  if (!one || ww < 0.5) return null;
  return one;
}
function sliceHit(h: NonNullable<FilmMesh['hull']>, i: number, Sx: number, Sz: number, Dx: number, Dz: number): [number, number] | null {
  const poly = i >= 0 && i < h.polys.length ? h.polys[i] : null;
  if (!poly) return null;
  let t0 = -Infinity, t1 = Infinity;
  const m = poly.length / 2;
  for (let k = 0; k < m; k++) {
    const ax = poly[k * 2], az = poly[k * 2 + 1], bx = poly[((k + 1) % m) * 2], bz = poly[((k + 1) % m) * 2 + 1];
    // inside of a counter-clockwise edge: cross(b - a, p - a) >= 0
    const ex = bx - ax, ez = bz - az;
    const num = ex * (Sz - az) - ez * (Sx - ax);
    const den = ex * Dz - ez * Dx;
    if (Math.abs(den) < 1e-14) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 > t1) return null;
  }
  return t0 < t1 ? [t0, t1] : null;
}

/** Weld vertices (the files split them at seams) so normals are smooth, then make the inner shell `c` metres in. */
export function filmMesh(name: string, kind: FilmMesh['kind'], geo: THREE.BufferGeometry, cortex = 0): FilmMesh {
  const pa = geo.getAttribute('position');
  const key = new Map<string, number>();
  const remap = new Uint32Array(pa.count);
  const P: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa as THREE.BufferAttribute, i);
    const k = `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
    let j = key.get(k);
    if (j === undefined) { j = P.length / 3; key.set(k, j); P.push(v.x, v.y, v.z); }
    remap[i] = j;
  }
  const src = geo.getIndex();
  const n = src ? src.count : pa.count;
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = remap[src ? src.getX(i) : i];
  const pos = new Float32Array(P);
  // some atlas pieces are wound inwards (mirrored copies): turn them so every normal points out (positive volume)
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
  let inner: Float32Array | undefined;
  if (kind === 'bone' && cortex > 0) {
    const N = new Float32Array(pos.length);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; // area-weighted
      for (const q of [a, b, c]) { N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; }
    }
    inner = new Float32Array(pos.length);
    for (let q = 0; q < pos.length; q += 3) {
      const l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1;
      inner[q] = pos[q] - (cortex * N[q]) / l;
      inner[q + 1] = pos[q + 1] - (cortex * N[q + 1]) / l;
      inner[q + 2] = pos[q + 2] - (cortex * N[q + 2]) / l;
    }
  }
  return { name, kind, pos, inner, idx, matrix: new THREE.Matrix4(), on: true };
}

/** Source, detector and pixels. The image x axis is U, y axis is Wv (up); the detector normal N points at the source. */
export interface Beam {
  S: V3;
  C: V3;
  U: V3;
  Wv: V3;
  N: V3;
  w: number; // detector width (m)
  h: number; // detector height (m)
  W: number; // pixels across
  H: number; // pixels down
  /** the two hila on the picture (pixels), where the vessel markings start; with the direction of the side wall (+1 or -1) */
  hila?: { x: number; y: number; out: number }[];
}

/** Where a point lands on the detector, in pixels (x right, y down), and its distance from the source. */
export function project(b: Beam, p: V3): { x: number; y: number; d: number } | null {
  const dx = p.x - b.S.x, dy = p.y - b.S.y, dz = p.z - b.S.z;
  const den = dx * b.N.x + dy * b.N.y + dz * b.N.z;
  if (den >= -1e-9) return null; // behind the source
  const num = (b.C.x - b.S.x) * b.N.x + (b.C.y - b.S.y) * b.N.y + (b.C.z - b.S.z) * b.N.z;
  const t = num / den;
  const hx = b.S.x + t * dx - b.C.x, hy = b.S.y + t * dy - b.C.y, hz = b.S.z + t * dz - b.C.z;
  const u = hx * b.U.x + hy * b.U.y + hz * b.U.z;
  const v = hx * b.Wv.x + hy * b.Wv.y + hz * b.Wv.z;
  return { x: (u / b.w + 0.5) * b.W, y: (0.5 - v / b.h) * b.H, d: Math.sqrt(dx * dx + dy * dy + dz * dz) };
}

const SUB = 16; // sub-pixel steps: vertices snap to 1/16 pixel, so shared edges are decided exactly (no cracks, no double hits)

interface Scratch { X: Float64Array; Y: Float64Array; D: Float64Array; ok: Uint8Array }
function projectAll(b: Beam, src: Float32Array, m: THREE.Matrix4, s: Scratch) {
  const e = m.elements;
  const nx = b.N.x, ny = b.N.y, nz = b.N.z;
  const num = (b.C.x - b.S.x) * nx + (b.C.y - b.S.y) * ny + (b.C.z - b.S.z) * nz;
  for (let i = 0, q = 0; q < src.length; i++, q += 3) {
    const x0 = src[q], y0 = src[q + 1], z0 = src[q + 2];
    const px = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12];
    const py = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13];
    const pz = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14];
    const dx = px - b.S.x, dy = py - b.S.y, dz = pz - b.S.z;
    const den = dx * nx + dy * ny + dz * nz;
    if (den >= -1e-9) { s.ok[i] = 0; continue; }
    s.ok[i] = 1;
    const t = num / den;
    const hx = b.S.x + t * dx - b.C.x, hy = b.S.y + t * dy - b.C.y, hz = b.S.z + t * dz - b.C.z;
    const u = hx * b.U.x + hy * b.U.y + hz * b.U.z;
    const v = hx * b.Wv.x + hy * b.Wv.y + hz * b.Wv.z;
    s.X[i] = Math.round((u / b.w + 0.5) * b.W * SUB);
    s.Y[i] = Math.round((0.5 - v / b.h) * b.H * SUB);
    s.D[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}

/** Rasterise one mesh. mode 'chord': signed sum (exit - entry) into acc. mode 'span': the nearest surface into lo and the
 *  furthest into hi (the skin pieces are open and not always wound the same way). Returns the pixel box touched, or null. */
function raster(b: Beam, src: Float32Array, idx: Uint32Array, m: THREE.Matrix4, s: Scratch, mode: 'chord' | 'span',
  acc: Float32Array, lo?: Float32Array, hi?: Float32Array): [number, number, number, number] | null {
  projectAll(b, src, m, s);
  const { X, Y, D, ok } = s;
  const W = b.W, H = b.H;
  // which way round the picture is (the sign of (U x Wv) . N) decides which projected winding faces the source
  const hand = (b.U.y * b.Wv.z - b.U.z * b.Wv.y) * b.N.x + (b.U.z * b.Wv.x - b.U.x * b.Wv.z) * b.N.y + (b.U.x * b.Wv.y - b.U.y * b.Wv.x) * b.N.z;
  let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
  for (let t = 0; t < idx.length; t += 3) {
    let i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
    if (!ok[i0] || !ok[i1] || !ok[i2]) continue;
    let area = (X[i1] - X[i0]) * (Y[i2] - Y[i0]) - (Y[i1] - Y[i0]) * (X[i2] - X[i0]);
    if (area === 0) continue;
    // In image space (y down) a triangle that faces the source has negative area for an outward-wound mesh seen through the
    const back = hand < 0 ? area < 0 : area > 0; // a triangle seen from inside the mesh: the ray leaves here
    if (area < 0) { const k = i1; i1 = i2; i2 = k; area = -area; }
    const ax = X[i0], ay = Y[i0], bxv = X[i1], byv = Y[i1], cx = X[i2], cy = Y[i2];
    const minX = Math.max(0, Math.floor((Math.min(ax, bxv, cx) - SUB / 2) / SUB));
    const maxX = Math.min(W - 1, Math.ceil((Math.max(ax, bxv, cx) - SUB / 2) / SUB));
    const minY = Math.max(0, Math.floor((Math.min(ay, byv, cy) - SUB / 2) / SUB));
    const maxY = Math.min(H - 1, Math.ceil((Math.max(ay, byv, cy) - SUB / 2) / SUB));
    if (minX > maxX || minY > maxY) continue;
    const d0 = D[i0], d1 = D[i1], d2 = D[i2];
    // edge functions E(a,b,p) = (b.x-a.x)(p.y-a.y) - (b.y-a.y)(p.x-a.x); a tie (E = 0) goes to one side of a shared edge only
    const e0dx = cx - bxv, e0dy = cy - byv; // edge 1->2, weight of vertex 0
    const e1dx = ax - cx, e1dy = ay - cy; // edge 2->0, weight of vertex 1
    const e2dx = bxv - ax, e2dy = byv - ay; // edge 0->1, weight of vertex 2
    const t0 = e0dy < 0 || (e0dy === 0 && e0dx > 0), t1 = e1dy < 0 || (e1dy === 0 && e1dx > 0), t2 = e2dy < 0 || (e2dy === 0 && e2dx > 0);
    for (let py = minY; py <= maxY; py++) {
      const sy = py * SUB + SUB / 2;
      for (let px = minX; px <= maxX; px++) {
        const sx = px * SUB + SUB / 2;
        const w0 = e0dx * (sy - byv) - e0dy * (sx - bxv);
        if (w0 < 0 || (w0 === 0 && !t0)) continue;
        const w1 = e1dx * (sy - cy) - e1dy * (sx - cx);
        if (w1 < 0 || (w1 === 0 && !t1)) continue;
        const w2 = e2dx * (sy - ay) - e2dy * (sx - ax);
        if (w2 < 0 || (w2 === 0 && !t2)) continue;
        const d = (w0 * d0 + w1 * d1 + w2 * d2) / area;
        const k = py * W + px;
        if (mode === 'chord') acc[k] += back ? d : -d;
        else { if (d > hi![k]) hi![k] = d; if (d < lo![k]) lo![k] = d; } // span: first and last surface met, whichever way they face
      }
    }
    if (minX < bx0) bx0 = minX;
    if (minY < by0) by0 = minY;
    if (maxX > bx1) bx1 = maxX;
    if (maxY > by1) by1 = maxY;
  }
  return bx1 < 0 ? null : [bx0, by0, bx1, by1];
}

/** Linear attenuation coefficients, per cm, near the effective energy of a general radiograph (teaching values). */
export const MU = { soft: 0.2, cortex: 0.5, cancellous: 0.27, lung: 0.055, air: 0 };

export interface Film {
  W: number;
  H: number;
  /** attenuation (sum of mu times cm) at each pixel */
  A: Float32Array;
  /** index of the bone that attenuates most at each pixel, or -1 */
  id: Int16Array;
  /** soft-tissue path in cm (for the exposure check) */
  soft: Float32Array;
}

/** Make the radiograph of the meshes that are switched on. */
export function radiograph(b: Beam, meshes: FilmMesh[]): Film {
  const W = b.W, H = b.H, n = W * H;
  let maxV = 0;
  for (const m of meshes) if (m.on) maxV = Math.max(maxV, m.pos.length / 3);
  const s: Scratch = { X: new Float64Array(maxV), Y: new Float64Array(maxV), D: new Float64Array(maxV), ok: new Uint8Array(maxV) };
  const A = new Float32Array(n);
  const best = new Float32Array(n);
  const id = new Int16Array(n).fill(-1);
  const tmp = new Float32Array(n), tmp2 = new Float32Array(n);
  const lung = new Float32Array(n);
  const tissueL = new Float32Array(n); // cm of lung tissue along the ray (for the vessel markings)
  const spans = new Map<string, { lo: Float32Array; hi: Float32Array }>();
  const clampBox = (box: [number, number, number, number], f: (k: number) => void) => {
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) f(y * W + x);
  };
  meshes.forEach((m, mi) => {
    if (!m.on) return;
    if (m.kind === 'skin') {
      const key = m.group ?? m.name;
      let sp = spans.get(key);
      if (!sp) { sp = { lo: new Float32Array(n).fill(Infinity), hi: new Float32Array(n).fill(-Infinity) }; spans.set(key, sp); }
      if (!m.hull) { raster(b, m.pos, m.idx, m.matrix, s, 'span', tmp, sp.lo, sp.hi); return; }
      // the outline slices: the ray's way through them, pixel by pixel, in the part's own frame
      const inv = new THREE.Matrix4().copy(m.matrix).invert();
      const Sl = b.S.clone().applyMatrix4(inv);
      const pix = (x: number, y: number) => b.C.clone().addScaledVector(b.U, ((x + 0.5) / W - 0.5) * b.w).addScaledVector(b.Wv, (0.5 - (y + 0.5) / H) * b.h).applyMatrix4(inv);
      const P00 = pix(0, 0), dX = pix(1, 0).sub(P00), dY = pix(0, 1).sub(P00);
      // the pixels the part can cover
      let x0 = W, x1 = -1, y0 = H, y1 = -1;
      const bb = m.hull.box;
      for (let c = 0; c < 8; c++) {
        const q = project(b, new THREE.Vector3(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrix));
        if (!q) { x0 = 0; x1 = W - 1; y0 = 0; y1 = H - 1; break; }
        x0 = Math.min(x0, Math.floor(q.x)); x1 = Math.max(x1, Math.ceil(q.x)); y0 = Math.min(y0, Math.floor(q.y)); y1 = Math.max(y1, Math.ceil(q.y));
      }
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const Px = P00.x + dX.x * x + dY.x * y, Py = P00.y + dX.y * x + dY.y * y, Pz = P00.z + dX.z * x + dY.z * y;
          const Dx = Px - Sl.x, Dy = Py - Sl.y, Dz = Pz - Sl.z;
          const hit = hullHit(m.hull, Sl.x, Sl.y, Sl.z, Dx, Dy, Dz);
          if (!hit) continue;
          const L = Math.sqrt(Dx * Dx + Dy * Dy + Dz * Dz);
          const k = y * W + x;
          sp.lo[k] = Math.min(sp.lo[k], hit[0] * L);
          sp.hi[k] = Math.max(sp.hi[k], hit[1] * L);
        }
      return;
    }
    if (m.kind === 'air' || m.kind === 'lung') {
      // a lobe: the chord, kept between 0 and the span from its first to its last surface (some lobes have small holes,
      // which upset a chord, and they are curved round the heart, which a span alone would count); the airway: its span
      const lo = new Float32Array(n).fill(Infinity), hi = new Float32Array(n).fill(-Infinity);
      const box = raster(b, m.pos, m.idx, m.matrix, s, 'span', tmp, lo, hi);
      if (m.kind === 'lung') raster(b, m.pos, m.idx, m.matrix, s, 'chord', tmp);
      const f = 100 * (m.factor ?? 1 - MU[m.kind] / MU.soft);
      if (box) clampBox(box, (k) => {
        const chord = tmp[k];
        tmp[k] = 0;
        if (hi[k] <= lo[k]) return;
        const L = m.kind === 'lung' ? Math.min(Math.max(chord, 0), hi[k] - lo[k], 0.3) : Math.min(hi[k] - lo[k], 0.3);
        lung[k] += L * f;
        if (m.tissue) tissueL[k] += L * 100;
      });
      // (the lung total is kept at zero or more below)
      return;
    }
    const box = raster(b, m.pos, m.idx, m.matrix, s, 'chord', tmp);
    if (!box) return;
    // bone: outer chord, then the inner shell
    let box2: [number, number, number, number] | null = null;
    if (m.inner) box2 = raster(b, m.inner, m.idx, m.matrix, s, 'chord', tmp2);
    clampBox(box, (k) => {
      const out = Math.min(Math.max(tmp[k], 0), 0.3);
      const inn = Math.min(Math.max(tmp2[k], 0), out);
      tmp[k] = 0;
      tmp2[k] = 0;
      const a = ((out - inn) * (MU.cortex - MU.soft) + inn * (MU.cancellous - MU.soft)) * 100 * (m.density ?? 1);
      if (a > 0) {
        A[k] += a;
        if (a > best[k]) { best[k] = a; id[k] = mi; }
      }
    });
    if (box2) clampBox(box2, (k) => { tmp2[k] = 0; });
  });
  // soft tissue: the union of the skin spans along each ray
  const soft = new Float32Array(n);
  if (spans.size) {
    const groups = [...spans.values()];
    const iv: [number, number][] = [];
    for (let k = 0; k < n; k++) {
      iv.length = 0;
      for (const sp of groups) if (sp.hi[k] > sp.lo[k]) iv.push([sp.lo[k], sp.hi[k]]);
      if (!iv.length) continue;
      iv.sort((p, q) => p[0] - q[0]);
      let tot = 0, a0 = iv[0][0], a1 = iv[0][1];
      for (let i = 1; i < iv.length; i++) {
        if (iv[i][0] <= a1) a1 = Math.max(a1, iv[i][1]);
        else { tot += a1 - a0; a0 = iv[i][0]; a1 = iv[i][1]; }
      }
      tot += a1 - a0;
      soft[k] = tot * 100;
    }
    // where the atlas has the skin on one side only (a gap between region pieces) the ray meets one surface: fill those
    // pixels from their neighbours (thickness changes smoothly), so the picture has no false black holes
    const hit = new Uint8Array(n), known = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      for (const sp of groups) if (sp.lo[k] !== Infinity) { hit[k] = 1; break; }
      known[k] = soft[k] > 0.5 ? 1 : 0;
    }
    const todo: number[] = [];
    for (let k = 0; k < n; k++) if (hit[k] && !known[k]) todo.push(k);
    for (let it = 0; it < 200 && todo.length; it++) {
      const next: number[] = [];
      const fillv: [number, number][] = [];
      for (const k of todo) {
        const x = k % W, y = (k - x) / W;
        let sum = 0, c = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const q = yy * W + xx;
          if (known[q]) { sum += soft[q]; c++; }
        }
        if (c >= 2) fillv.push([k, sum / c]);
        else next.push(k);
      }
      for (const [k, v] of fillv) { soft[k] = v; known[k] = 1; }
      todo.length = 0;
      todo.push(...next);
      if (!fillv.length) break;
    }
  }
  // vessel markings: blood vessels branch out from each hilum and thin toward the edge of the lung
  if (b.hila?.length) {
    const vf = vesselField(W, H, b.hila);
    for (let k = 0; k < n; k++) if (tissueL[k] > 0) A[k] += Math.min(tissueL[k], 25) * MU.soft * 0.22 * vf[k];
  }
  for (let k = 0; k < n; k++) {
    const st = Math.max(soft[k] * 0.15, soft[k] - Math.max(0, lung[k])); // the chest wall is always crossed
    A[k] += st * MU.soft;
    soft[k] = st;
  }
  return { W, H, A, id, soft };
}

/** A branching pattern (0 to 1) from each hilum out toward the side wall, the apex and the base: a picture of the lung
 *  vessels, made the same every time (fixed seed). Not the real vessel anatomy. */
export function vesselField(W: number, H: number, hila: { x: number; y: number; out: number }[]): Float32Array {
  const F = new Float32Array(W * H);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const scale = H / 360;
  const seg = (x0: number, y0: number, x1: number, y1: number, r: number, v: number) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      const R = Math.ceil(r);
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = Math.round(x + dx), yy = Math.round(y + dy);
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const d = Math.hypot(dx, dy);
          if (d > r + 0.5) continue;
          const k = yy * W + xx;
          F[k] = Math.max(F[k], v * (1 - (d / (r + 0.5)) * 0.6));
        }
    }
  };
  const branch = (x: number, y: number, ang: number, len: number, r: number, depth: number) => {
    if (depth === 0 || len < 3) return;
    const x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len;
    seg(x, y, x1, y1, r, 0.25 + 0.12 * depth);
    const spread = 0.3 + rnd() * 0.35;
    const bend = (rnd() - 0.5) * 0.3;
    ang += bend;
    branch(x1, y1, ang - spread, len * (0.68 + rnd() * 0.12), Math.max(0.5, r * 0.72), depth - 1);
    branch(x1, y1, ang + spread * (0.8 + rnd() * 0.4), len * (0.62 + rnd() * 0.12), Math.max(0.5, r * 0.7), depth - 1);
  };
  for (const h of hila) {
    // fan from straight up, through the side wall, to straight down
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      const a = -Math.PI / 2 + t * Math.PI; // -90° (up) to +90° (down), toward the side wall
      const ang = h.out > 0 ? a : Math.PI - a;
      branch(h.x, h.y, ang + (rnd() - 0.5) * 0.35, 30 * scale * (0.75 + 0.5 * Math.sin(t * Math.PI)), 1.8 * scale, 6);
    }
  }
  return F;
}

/** Greys for display: 0 (black, no attenuation) to 1 (white). `hi` is the attenuation shown as white. */
export function filmToRGBA(f: Film, hi: number, out: Uint8Array, tint?: (k: number) => [number, number, number] | null) {
  const { W, H, A } = f;
  // a light blur (the focal spot and the detector are not points)
  const B = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0, w = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const xx = x + i, yy = y + j;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const ww = i === 0 && j === 0 ? 4 : i === 0 || j === 0 ? 2 : 1;
          s += A[yy * W + xx] * ww;
          w += ww;
        }
      B[y * W + x] = s / w;
    }
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  for (let k = 0; k < W * H; k++) {
    let g = Math.min(1, Math.max(0, B[k] / hi));
    g = Math.pow(g, 0.85) + rnd() * 0.025;
    g = Math.min(1, Math.max(0, g));
    let r = g * 255, gg = g * 255, bb = g * 255;
    const t = tint?.(k);
    if (t) { r = r * 0.55 + t[0] * 0.45; gg = gg * 0.55 + t[1] * 0.45; bb = bb * 0.55 + t[2] * 0.45; }
    out[k * 4] = r;
    out[k * 4 + 1] = gg;
    out[k * 4 + 2] = bb;
    out[k * 4 + 3] = 255;
  }
}

/** The attenuation below which `share` of the pixels with any attenuation lie (for setting the window). */
export function percentile(f: Film, share: number): number {
  const v: number[] = [];
  for (let k = 0; k < f.A.length; k += 3) if (f.A[k] > 0.05) v.push(f.A[k]);
  if (!v.length) return 1;
  v.sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(share * v.length))];
}

// ===================================================================================================================
// Slices
// ===================================================================================================================

export type Tissue = 'fat' | 'muscle' | 'tendon' | 'nerve' | 'artery' | 'vein' | 'organ' | 'fluid' | 'air' | 'cartilage' | 'disc' | 'cortex' | 'marrow' | 'brain' | 'outside'
  | 'white' | 'grey' | 'blood' | 'sdh' | 'infarct' | 'plaque' | 'oedema';
/** Which tissue wins where two cut pieces overlap (higher wins). A subdural collection only fills the space outside the
 *  brain, so it ranks just above fat; a bleed or an infarct wins over brain. */
export const PRIORITY: Record<Tissue, number> = { outside: 0, fat: 1, sdh: 2, muscle: 3, oedema: 4, organ: 4, brain: 4, grey: 5, white: 5, fluid: 6, air: 7, vein: 8, artery: 9, nerve: 10, plaque: 11, infarct: 11, blood: 12, tendon: 12, cartilage: 13, disc: 13, marrow: 14, cortex: 15 };

export type Contrast = 'ct-soft' | 'ct-bone' | 'ct-brain' | 't1' | 't2' | 'flair' | 'dwi';
/** Greys (0 black to 1 white) for each tissue. CT from typical Hounsfield units through the window (soft tissue W400 L40,
 *  bone W2000 L500, brain W80 L40); MRI from the usual description of each tissue on T1, T2 (fast spin echo), FLAIR (T2 with
 *  free water dark) and diffusion (bright where diffusion is restricted, as in an acute infarct). Teaching values. */
const G = (o: Partial<Record<Tissue, number>>, base: Record<Tissue, number>) => ({ ...base, ...o });
const CTS: Record<Tissue, number> = { outside: 0, fat: 0.15, muscle: 0.52, tendon: 0.62, nerve: 0.47, artery: 0.5, vein: 0.5, organ: 0.53, fluid: 0.4, air: 0, cartilage: 0.6, disc: 0.6, cortex: 1, marrow: 0.95, brain: 0.5, grey: 0.5, white: 0.47, blood: 0.6, sdh: 0.6, infarct: 0.43, plaque: 0.47, oedema: 0.46 };
const T1: Record<Tissue, number> = { outside: 0, fat: 0.95, muscle: 0.35, tendon: 0.05, nerve: 0.4, artery: 0.04, vein: 0.06, organ: 0.45, fluid: 0.18, air: 0.02, cartilage: 0.4, disc: 0.33, cortex: 0.02, marrow: 0.85, brain: 0.45, grey: 0.45, white: 0.62, blood: 0.42, sdh: 0.42, infarct: 0.3, plaque: 0.28, oedema: 0.3 };
const T2: Record<Tissue, number> = { outside: 0, fat: 0.72, muscle: 0.25, tendon: 0.05, nerve: 0.5, artery: 0.04, vein: 0.06, organ: 0.33, fluid: 0.97, air: 0.02, cartilage: 0.5, disc: 0.8, cortex: 0.02, marrow: 0.55, brain: 0.52, grey: 0.52, white: 0.36, blood: 0.18, sdh: 0.2, infarct: 0.85, plaque: 0.88, oedema: 0.82 };
export const GREY: Record<Contrast, Record<Tissue, number>> = {
  'ct-soft': CTS,
  'ct-bone': { outside: 0, fat: 0.2, muscle: 0.28, tendon: 0.29, nerve: 0.27, artery: 0.27, vein: 0.27, organ: 0.28, fluid: 0.25, air: 0, cartilage: 0.3, disc: 0.29, cortex: 1, marrow: 0.42, brain: 0.27, grey: 0.27, white: 0.27, blood: 0.29, sdh: 0.29, infarct: 0.26, plaque: 0.27, oedema: 0.27 },
  'ct-brain': G({ fat: 0, muscle: 0.6, fluid: 0.12, brain: 0.62, grey: 0.62, white: 0.44, blood: 0.97, sdh: 0.92, infarct: 0.22, plaque: 0.42, oedema: 0.4, organ: 0.6, artery: 0.6, vein: 0.6, nerve: 0.5, tendon: 0.8, cartilage: 0.9, disc: 0.85, cortex: 1, marrow: 1 }, CTS),
  t1: T1,
  t2: T2,
  flair: G({ fluid: 0.05, disc: 0.3 }, T2),
  dwi: { outside: 0, fat: 0.08, muscle: 0.22, tendon: 0.05, nerve: 0.3, artery: 0.05, vein: 0.05, organ: 0.25, fluid: 0.06, air: 0.02, cartilage: 0.2, disc: 0.25, cortex: 0.02, marrow: 0.1, brain: 0.32, grey: 0.32, white: 0.28, blood: 0.35, sdh: 0.3, infarct: 0.97, plaque: 0.3, oedema: 0.35 },
};

export interface SliceMesh {
  name: string;
  tissue: Tissue;
  /** paint only over these tissues (an infarct or a plaque is in the brain only) */
  onlyOver?: Tissue[];
  /** a shell (inner and outer wall): fill the holes its cut encloses */
  solid?: boolean;
  /** stage 98: an abnormality drawn on top of the structure it lies in (fluid in a torn ligament or tendon), whatever
   *  the usual order of the tissues; within `onlyOver` when that is given */
  over?: boolean;
  pos: Float32Array; // root-local positions (static)
  idx: Uint32Array;
}

export interface SlicePlane {
  O: V3; // centre of the picture
  a: V3; // picture x (right)
  b: V3; // picture y (up)
  n: V3; // normal (a x b)
  size: number; // field of view (m), square
  N: number; // pixels
}

export interface Slice {
  N: number;
  tissue: Uint8Array; // index into TISSUES
  id: Int16Array; // structure index or -1 (fat inside the skin) or -2 (outside)
}
export const TISSUES: Tissue[] = ['outside', 'fat', 'muscle', 'tendon', 'nerve', 'artery', 'vein', 'organ', 'fluid', 'air', 'cartilage', 'disc', 'cortex', 'marrow', 'brain', 'white', 'grey', 'blood', 'sdh', 'infarct', 'plaque', 'oedema'];

/** Cut the meshes with the plane and fill the cut, row by row. `skin` meshes mark the inside of the body (fat). */
export function slice(p: SlicePlane, meshes: SliceMesh[], skins: SliceMesh[], cortexM: number, post?: (s: Slice, px: number) => void): Slice {
  const N = p.N, n = N * N;
  const tissue = new Uint8Array(n); // 0 outside
  const id = new Int16Array(n).fill(-2);
  const pri = new Uint8Array(n);
  const mask = new Uint8Array(n);
  const px = p.size / N;
  const toPix = (s: number, t: number): [number, number] => [(s / p.size + 0.5) * N, (0.5 - t / p.size) * N];
  const fill = (m: SliceMesh): number => {
    // segments of the cut in pixel coordinates
    const segs: number[] = [];
    const P = m.pos, I = m.idx;
    const d = new Float32Array(P.length / 3);
    const Ox = p.O.x, Oy = p.O.y, Oz = p.O.z;
    for (let i = 0, q = 0; q < P.length; i++, q += 3) d[i] = (P[q] - Ox) * p.n.x + (P[q + 1] - Oy) * p.n.y + (P[q + 2] - Oz) * p.n.z;
    const half = p.size * 0.75;
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t], ib = I[t + 1], ic = I[t + 2];
      const da = d[ia], db = d[ib], dc = d[ic];
      if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue;
      const pts: [number, number][] = [];
      const edge = (i: number, j: number, di: number, dj: number) => {
        if ((di > 0) === (dj > 0) && di !== 0 && dj !== 0) return;
        if (di === dj) return;
        const u = di / (di - dj);
        const x = P[i * 3] + (P[j * 3] - P[i * 3]) * u - Ox, y = P[i * 3 + 1] + (P[j * 3 + 1] - P[i * 3 + 1]) * u - Oy, z = P[i * 3 + 2] + (P[j * 3 + 2] - P[i * 3 + 2]) * u - Oz;
        const s = x * p.a.x + y * p.a.y + z * p.a.z, tt = x * p.b.x + y * p.b.y + z * p.b.z;
        if (Math.abs(s) > half || Math.abs(tt) > half) return;
        pts.push(toPix(s, tt));
      };
      edge(ia, ib, da, db);
      edge(ib, ic, db, dc);
      edge(ic, ia, dc, da);
      if (pts.length >= 2) segs.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
    }
    if (!segs.length) return 0;
    mask.fill(0);
    let count = 0;
    const xs: number[] = [];
    for (let y = 0; y < N; y++) {
      const yc = y + 0.5;
      xs.length = 0;
      for (let k = 0; k < segs.length; k += 4) {
        const y0 = segs[k + 1], y1 = segs[k + 3];
        if ((y0 <= yc && yc < y1) || (y1 <= yc && yc < y0)) xs.push(segs[k] + ((yc - y0) / (y1 - y0)) * (segs[k + 2] - segs[k]));
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, Math.ceil(xs[k] - 0.5)), x1 = Math.min(N - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = x0; x <= x1; x++) { mask[y * N + x] = 1; count++; }
      }
    }
    if (m.solid && count) {
      // flood the outside from the picture's edge; whatever it cannot reach and is not wall is inside the shell
      const out = new Uint8Array(n);
      const q: number[] = [];
      for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!mask[k] && !out[k]) { out[k] = 1; q.push(k); }
      for (let i = 0; i < q.length; i++) {
        const k = q[i], x = k % N;
        for (const j of [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) if (j >= 0 && j < n && !mask[j] && !out[j]) { out[j] = 1; q.push(j); }
      }
      for (let k = 0; k < n; k++) if (!mask[k] && !out[k]) { mask[k] = 1; count++; }
    }
    return count;
  };
  for (const s of skins) {
    if (!fill(s)) continue;
    for (let k = 0; k < n; k++) if (mask[k] && pri[k] < PRIORITY.fat) { pri[k] = PRIORITY.fat; tissue[k] = TISSUES.indexOf('fat'); id[k] = -1; }
  }
  const boneIx = TISSUES.indexOf('marrow'), cortexIx = TISSUES.indexOf('cortex');
  const rim = Math.max(1, Math.round(cortexM / px));
  meshes.forEach((m, mi) => {
    if (!fill(m)) return;
    const isBone = m.tissue === 'cortex' || m.tissue === 'marrow';
    const pr = PRIORITY[isBone ? 'marrow' : m.tissue];
    const ti = isBone ? boneIx : TISSUES.indexOf(m.tissue);
    const over = m.onlyOver?.map((t) => TISSUES.indexOf(t));
    for (let k = 0; k < n; k++) {
      if (!mask[k] || (pri[k] > pr && !m.over)) continue;
      if (over && !over.includes(tissue[k])) continue;
      let t = ti, pp = pr;
      if (isBone) {
        // cortex: within `rim` pixels of the edge of this bone's cut
        const x = k % N, y = (k - x) / N;
        let edge = false;
        for (let j = -rim; j <= rim && !edge; j++)
          for (let i = -rim; i <= rim; i++) {
            if (i * i + j * j > rim * rim) continue;
            const xx = x + i, yy = y + j;
            if (xx < 0 || yy < 0 || xx >= N || yy >= N || !mask[yy * N + xx]) { edge = true; break; }
          }
        if (edge) { t = cortexIx; pp = PRIORITY.cortex; }
      }
      pri[k] = m.over ? 99 : pp; // (stage 98) what is drawn on top stays on top
      tissue[k] = t;
      id[k] = mi;
    }
  });
  const out = { N, tissue, id };
  post?.(out, px);
  return out;
}

export function sliceToRGBA(s: Slice, c: Contrast, out: Uint8Array, tint?: (k: number) => [number, number, number] | null) {
  const G = GREY[c];
  let seed = 777;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  for (let k = 0; k < s.N * s.N; k++) {
    const tname = TISSUES[s.tissue[k]];
    let g = G[tname] + (tname === 'outside' ? 0 : rnd() * 0.04);
    g = Math.min(1, Math.max(0, g));
    let r = g * 255, gg = g * 255, bb = g * 255;
    const t = tint?.(k);
    if (t) { r = r * 0.5 + t[0] * 0.5; gg = gg * 0.5 + t[1] * 0.5; bb = bb * 0.5 + t[2] * 0.5; }
    out[k * 4] = r;
    out[k * 4 + 1] = gg;
    out[k * 4 + 2] = bb;
    out[k * 4 + 3] = tname === 'outside' ? 0 : 255;
  }
}
