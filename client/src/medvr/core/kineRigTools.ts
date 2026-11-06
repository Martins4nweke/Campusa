// Tools shared by the stage 62 whole-skeleton views (crutch gaits, running and jumping, throwing, neurological
// movement problems), on the kineBody.ts rig (Z-Anatomy bones).
//   rigTools(rig, wp)   lengths measured on the bones; legIK (put an ankle at a point with the foot at a pitch);
//                       reach (put a wrist at a point: the elbow from the distance, then the shoulder aimed);
//                       cog (whole-body centre of gravity from Winter's segment masses).
//   shareWeight         how the body weight is shared between the points touching the floor: the vertical forces that
//                       balance the weight with no turning (sum of forces and sum of moments about two axes = 0). With
//                       more than three points the answer is not unique; the one with the least sum of weighted squares
//                       is taken (legs preferred to crutches). Points that would pull are dropped.
// Winter (2009) Table 4.1 for the segment masses and centres.

import * as THREE from 'three';
import { applyDofs, type Dofs, type Rig } from './kineBody';
import { V } from './kineJointParts';

const D2R = Math.PI / 180;
export const SEG = { head: 0.081, trunk: 0.355, pelvis: 0.142, upperArm: 0.028, forearm: 0.016, hand: 0.006, thigh: 0.1, shank: 0.0465, foot: 0.0145 };

export type WP = (o: THREE.Object3D) => THREE.Vector3;

export function rigTools(rig: Rig, wp: WP) {
  // lengths and resting directions with every joint at zero
  const saved = rig.root.position.clone();
  applyDofs(rig, zeroDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const R = rig.legs[0];
  const H0 = wp(R.thigh), K0 = wp(R.shank), A0 = wp(R.foot);
  const lt = Math.hypot(K0.y - H0.y, K0.z - H0.z), ls = Math.hypot(A0.y - K0.y, A0.z - K0.z);
  const bt = Math.atan2(K0.z - H0.z, H0.y - K0.y), bs = Math.atan2(A0.z - K0.z, K0.y - A0.y);
  const ankleH = A0.y - rig.floorY; // ankle centre above the floor, standing
  const footMid = wp(R.heel).lerp(wp(R.ball), 0.5).sub(A0); // middle of the foot from the ankle
  const toeFromAnkle = wp(R.tip).sub(A0);
  const hipH = H0.y - rig.floorY;
  const S0 = wp(rig.arms[0].arm), E0 = wp(rig.arms[0].fore), W0 = wp(rig.arms[0].hand);
  const lu = S0.distanceTo(E0), lf = E0.distanceTo(W0);
  const handRestY = W0.y;
  const armUp = [0, 1].map((i) => wp(rig.arms[i].fore).sub(wp(rig.arms[i].arm)));
  const foreDown = [0, 1].map((i) => wp(rig.arms[i].hand).sub(wp(rig.arms[i].fore)));
  rig.root.position.copy(saved);
  rig.root.updateMatrixWorld(true);

  /** Fill d.legs[i] so that leg's ankle is at `A` (same frame as wp) with the foot pitched `pitch` degrees toes-up.
   *  The hip must already be placed (pose the rig with d first). Sagittal plane; the knee bends forward. */
  function legIK(d: Dofs, i: 0 | 1, A: THREE.Vector3, pitch = 0) {
    const H = wp(rig.legs[i].thigh);
    const s = rig.legs[i].side;
    const r = A.clone().sub(H);
    const dist = Math.min(Math.max(r.length(), Math.abs(lt - ls) + 0.02), (lt + ls) * 0.9995);
    // the knee from the distance (law of cosines)
    const cK = Math.min(1, Math.max(-1, (lt * lt + ls * ls - dist * dist) / (2 * lt * ls)));
    const knee = Math.max(0, 180 - Math.acos(cK) / D2R - (bt - bs) / D2R);
    // the ankle in the leg's own plane with the hip at zero: h down, q forward
    const kz = lt * Math.sin(bt), ky = -lt * Math.cos(bt);
    const sa = bs - knee * D2R;
    const az = kz + ls * Math.sin(sa), ay = ky - ls * Math.cos(sa);
    const h = -ay, q = az;
    // abduction (+ outward) carries the ankle sideways by s·sin(abd)·h; flexion then turns the rest forward
    const sinA = Math.min(1, Math.max(-1, r.x / (s * Math.max(h, 1e-3))));
    const abd = Math.asin(sinA);
    const v0 = Math.atan2(q, Math.cos(abd) * h), vt = Math.atan2(r.z, -r.y);
    const leg = d.legs[i];
    leg.flex = (vt - v0) / D2R;
    leg.abd = abd / D2R;
    leg.knee = knee;
    leg.dorsi = pitch - (leg.flex - leg.knee);
  }

  /** Put the right (0) or left (1) wrist at `T` (or a point tipExt metres beyond the wrist along the forearm, e.g. a
   *  fingertip): the elbow from the distance, then abduction and flexion solved exactly. */
  function reach(d: Dofs, i: 0 | 1, T: THREE.Vector3, rot = 0, tipExt = 0, freeRot = false) {
    const A = rig.arms[i];
    const s = A.side;
    const a = d.arms[i];
    a.rot = rot;
    a.hadd = 0;
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
    // the target as seen from the shoulder, in the frame the arm turns in (its parent: the upper thorax)
    const par = A.arm.parent!;
    const want = par.worldToLocal(rig.root.parent ? rig.root.parent.localToWorld(T.clone()) : T.clone()).sub(A.arm.position);
    // the wrist from the shoulder in the arm's own frame, for an elbow bend e (degrees)
    const fd = foreDown[s === -1 ? 0 : 1].clone().multiplyScalar(1 + tipExt / lf); // to the wrist, or past it to a fingertip
    const lf2 = lf + tipExt;
    const wl = (e: number) => armUp[s === -1 ? 0 : 1].clone().add(fd.clone().applyAxisAngle(V(1, 0, 0), -e * D2R));
    const dist = Math.min(want.length(), (lu + lf2) * 0.999);
    let e = 180 - Math.acos(Math.min(1, Math.max(-1, (lu * lu + lf2 * lf2 - dist * dist) / (2 * lu * lf2)))) / D2R;
    for (let it = 0; it < 4; it++) {
      const l0 = wl(e).length(), l1 = wl(e + 0.5).length();
      if (Math.abs(l1 - l0) < 1e-7) break;
      e = Math.min(160, Math.max(0, e + ((dist - l0) / (l1 - l0)) * 0.5));
    }
    const w0 = wl(e);
    const k = want.length() > 1e-6 ? w0.length() / want.length() : 1;
    const X = want.x * k;
    // humeral rotation (about the arm's long axis, applied first), abduction about z (s·abd), then flexion about x.
    // With freeRot, the rotation is chosen too (the smallest abduction that reaches; needed to bring a bent arm across).
    let best: { phi: number; rot: number; v: THREE.Vector3; cost: number } | undefined;
    const rots = freeRot ? Array.from({ length: 37 }, (_, j) => rot - 90 + j * 5) : [rot];
    for (const ro of rots) {
      const w = w0.clone().applyAxisAngle(V(0, 1, 0), s * ro * D2R);
      const R0 = Math.hypot(w.x, w.y), del = Math.atan2(w.y, w.x);
      const cc = X / Math.max(R0, 1e-6);
      const c = Math.min(1, Math.max(-1, cc));
      const miss = Math.abs(cc - c);
      for (const p0 of [Math.acos(c) - del, -Math.acos(c) - del]) {
        const p = Math.atan2(Math.sin(p0), Math.cos(p0));
        const cost = Math.abs(p) / D2R + 0.4 * Math.abs(ro - rot) + 1000 * miss;
        if (!best || cost < best.cost) best = { phi: p, rot: ro, v: w.clone().applyAxisAngle(V(0, 0, 1), p), cost };
      }
    }
    const phi = best!.phi, v = best!.v;
    a.rot = best!.rot;
    const f = Math.atan2(want.z, -want.y) - Math.atan2(v.z, -v.y);
    a.elbow = e;
    a.abd = (s * phi) / D2R;
    a.flex = Math.atan2(Math.sin(f), Math.cos(f)) / D2R;
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
  }

  /** Whole-body centre of gravity (Winter's segment masses on the posed skeleton); extra: [mass share, point]. */
  function cog(extra: [number, THREE.Vector3][] = []) {
    rig.root.updateMatrixWorld(true);
    const l5 = wp(rig.level.L5), c7 = wp(rig.level.C7), vx = wp(rig.vertex), hip = wp(rig.pelvis);
    const list: [number, THREE.Vector3][] = [[SEG.head, c7.clone().lerp(vx, 0.5)], [SEG.trunk, l5.clone().lerp(c7, 0.45)], [SEG.pelvis, hip.clone().lerp(l5, 0.4)]];
    for (const A of rig.arms) {
      const sh = wp(A.arm), el = wp(A.fore), wr = wp(A.hand);
      list.push([SEG.upperArm, sh.clone().lerp(el, 0.436)], [SEG.forearm, el.clone().lerp(wr, 0.43)], [SEG.hand, wr.clone().add(wr.clone().sub(el).normalize().multiplyScalar(0.045))]);
    }
    for (const Lg of rig.legs) {
      const h = wp(Lg.thigh), k = wp(Lg.shank), a = wp(Lg.foot);
      list.push([SEG.thigh, h.clone().lerp(k, 0.433)], [SEG.shank, k.clone().lerp(a, 0.433)], [SEG.foot, wp(Lg.heel).lerp(wp(Lg.tip), 0.44)]);
    }
    let m = 0;
    const c = V();
    for (const [f, p] of [...list, ...extra]) { m += f; c.addScaledVector(p, f); }
    return c.multiplyScalar(1 / m);
  }

  /** Place the rig root so the pelvis (hip centre) is at P (wp frame). */
  function placePelvis(P: THREE.Vector3) {
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const now = wp(rig.pelvis);
    rig.root.position.add(P.clone().sub(now));
    rig.root.updateMatrixWorld(true);
  }

  return { lt, ls, lu, lf, ankleH, hipH, footMid, toeFromAnkle, handRestY, legIK, reach, cog, placePelvis };
}

export function zeroDofs(): Dofs {
  return {
    tilt: 0, obl: 0, rot: 0, shift: 0, curve: {}, lat: {}, twist: {}, headLevel: true, trunkTarget: 0,
    legs: [{ flex: 0, abd: 0, rot: 0, knee: 0, dorsi: 0, toes: 0 }, { flex: 0, abd: 0, rot: 0, knee: 0, dorsi: 0, toes: 0 }],
    arms: [{ flex: 0, abd: 0, elbow: 0 }, { flex: 0, abd: 0, elbow: 0 }], keepLegsVertical: true,
  };
}

/** Vertical forces at floor points (x, z) that carry weight W with its line through c (x, z). weights: cost of loading
 *  each point (higher = used less). fixed: points whose force is set beforehand (e.g. a prescribed partial weight).
 *  Returns the force at every point (N) and whether the weight could be balanced statically. */
export function shareWeight(pts: THREE.Vector2[], c: THREE.Vector2, W: number, weights: number[], fixed: (number | undefined)[] = []): { F: number[]; balanced: boolean } {
  const n = pts.length;
  const F = new Array(n).fill(0);
  let Wr = W, Mx = W * c.x, Mz = W * c.y;
  const free: number[] = [];
  for (let i = 0; i < n; i++) {
    if (fixed[i] !== undefined) { F[i] = fixed[i]!; Wr -= F[i]; Mx -= F[i] * pts[i].x; Mz -= F[i] * pts[i].y; } else free.push(i);
  }
  if (Wr <= 1e-6 || !free.length) return { F, balanced: Math.abs(Wr) < 1e-3 };
  // the point the remaining weight acts through
  const cr = new THREE.Vector2(Mx / Wr, Mz / Wr);
  let act = [...free];
  for (let guard = 0; guard < 8 && act.length; guard++) {
    const sol = solveLS(act.map((i) => pts[i]), cr, Wr, act.map((i) => weights[i]));
    const neg = sol.findIndex((f) => f < -1e-6);
    if (neg < 0) {
      act.forEach((i, k) => (F[i] = sol[k]));
      // check the balance (with fewer than 3 points the moments may not close)
      let ex = 0, ez = 0;
      act.forEach((i, k) => { ex += sol[k] * pts[i].x; ez += sol[k] * pts[i].y; });
      const err = Math.hypot(ex / Wr - cr.x, ez / Wr - cr.y);
      return { F, balanced: err < 0.01 };
    }
    // drop the most negative point and try again
    let worst = 0;
    sol.forEach((f, k) => { if (f < sol[worst]) worst = k; });
    act = act.filter((_, k) => k !== worst);
  }
  // nothing balanced it: the nearest point takes it all (the body is falling or swinging)
  let best = free[0];
  for (const i of free) if (pts[i].distanceTo(cr) < pts[best].distanceTo(cr)) best = i;
  F[best] = Wr;
  return { F, balanced: false };
}

/** Least weighted squares: minimise Σ w_i f_i² with Σ f = W, Σ f x = W cx, Σ f z = W cz (fewer points: fewer rows). */
function solveLS(p: THREE.Vector2[], c: THREE.Vector2, W: number, w: number[]): number[] {
  const n = p.length;
  if (n === 1) return [W];
  // rows of the constraint matrix
  const rows: number[][] = [p.map(() => 1), p.map((q) => q.x), p.map((q) => q.y)];
  const rhs = [W, W * c.x, W * c.y];
  // with two points use the line through them only (two rows: the total and the moment along the line)
  let A = rows, b = rhs;
  if (n === 2) {
    const d = p[1].clone().sub(p[0]).normalize();
    A = [[1, 1], p.map((q) => q.dot(d))];
    b = [W, W * c.dot(d)];
  }
  const m = A.length;
  // f = Winv Aᵀ λ, with (A Winv Aᵀ) λ = b
  const M = Array.from({ length: m }, (_, r) => Array.from({ length: m }, (_, s) => A[r].reduce((acc, a, i) => acc + (a * A[s][i]) / w[i], 0)));
  const lam = solveSmall(M, b);
  if (!lam) return p.map(() => W / n);
  return p.map((_, i) => A.reduce((acc, row, r) => acc + (row[i] * lam[r]) / w[i], 0));
}

function solveSmall(M: number[][], b: number[]): number[] | undefined {
  const n = b.length;
  const a = M.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
    if (Math.abs(a[piv][c]) < 1e-12) return undefined;
    [a[c], a[piv]] = [a[piv], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((r, i) => r[n] / a[i][i]);
}
