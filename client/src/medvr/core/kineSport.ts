// Running, jumping and landing, and throwing (stage 62), on the atlas skeleton (Z-Anatomy bones posed through the
// kineBody.ts rig; legs and arms placed by kineRigTools).
//   mode 'run'    walking, jogging and sprinting on a treadmill: running has a flight phase and a shorter stance;
//                 joint angles after Novacheck (1998); the vertical ground reaction force is a typical shape
//                 (Cavanagh and Lafortune 1980; Munro et al. 1987), with an impact peak for a heel (rearfoot) strike.
//   mode 'jump'   a countermovement vertical jump and its landing. Take-off speed v = √(2 g h), flight time 2v/g; the
//                 average force while stopping = m g (1 + h ÷ d), d the distance the body's centre drops after touchdown
//                 (measured on the posed skeleton): soft landings (deep knee bend) spread the stop over a longer
//                 distance. Dynamic knee valgus (knees falling in) shown and measured in the frontal plane.
//   mode 'throw'  an overarm throw (right-handed): wind-up, stride, arm cocking, acceleration, deceleration, follow-
//                 through. The pelvis, trunk, elbow and shoulder turn in sequence (the kinetic chain), each with a
//                 bell-shaped speed whose peak and timing follow Fleisig et al. (1995, 1999); the ball speed is
//                 measured from the hand's movement on the model.
// Teaching values are said so on screen.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, gaitDofs, loadParts, newDofs, spread, type BodyBases, type Dofs, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { angleArc, measureLine, nameTag, pointMark } from './kineMarks';
import { rigTools } from './kineRigTools';
import { bmiOf, bmiWords, bodyOutline, rigHeight } from './kineBuild';

const G = 9.81;
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpTable = (t: [number, number][], x: number) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 0; i < t.length - 1; i++) if (x <= t[i + 1][0]) return t[i][1] + ((t[i + 1][1] - t[i][1]) * (x - t[i][0])) / (t[i + 1][0] - t[i][0]);
  return t[t.length - 1][1];
};
function cyc(table: number[], phase: number) {
  const n = table.length;
  const x = fract(phase) * n;
  const i = Math.floor(x);
  const t = x - i;
  const p0 = table[(i + n - 1) % n], p1 = table[i % n], p2 = table[(i + 1) % n], p3 = table[(i + 2) % n];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
/** The normal (Gaussian) cumulative curve: a turn whose speed is bell-shaped. */
const Phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x: number) {
  const s = Math.sign(x), a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

// ---------- running: angles every 10% of the cycle from right foot strike (jogging; Novacheck 1998) ----------
const RUN = {
  hip: [35, 28, 15, 0, -10, 0, 25, 40, 45, 42],
  knee: [20, 38, 35, 25, 18, 50, 85, 95, 70, 35],
  ankRear: [0, 15, 20, 10, -20, -15, -5, 5, 8, 5],
  ankFore: [-15, 12, 20, 10, -20, -15, -5, 0, -5, -10],
  toes: [0, 0, 5, 25, 30, 10, 0, 0, 0, 0],
};
const GAITS: Record<string, { name: string; speed: number; cadence: number; stance: number; peak: number; amp: number; knee: number }> = {
  walk: { name: 'Walking', speed: 1.3, cadence: 110, stance: 0.6, peak: 1.15, amp: 1, knee: 1 },
  jog: { name: 'Jogging', speed: 3.3, cadence: 166, stance: 0.38, peak: 2.5, amp: 1, knee: 1 },
  sprint: { name: 'Sprinting', speed: 8, cadence: 200, stance: 0.27, peak: 3.0, amp: 1.35, knee: 1.25 },
};
const WALK_GRF: [number, number][] = [[0, 0], [0.04, 0.5], [0.2, 1.12], [0.5, 0.78], [0.8, 1.1], [0.95, 0.25], [1, 0]];

export async function buildSport(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const rig: Rig = buildRig(await loadParts(bases));
  const mode = String(preset.mode || 'run');
  const root = new THREE.Group();
  const holder = new THREE.Group(); // turns with the body in the throw; legs and arms are placed in its frame
  root.add(holder);
  holder.add(rig.root);
  const wp = (o: THREE.Object3D) => holder.worldToLocal(o.getWorldPosition(V()));
  const wd = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V())); // drawing frame
  const toH = (p: THREE.Vector3) => holder.worldToLocal(root.localToWorld(p.clone()));
  const T = rigTools(rig, wp);
  const F0 = rig.floorY;
  const R = rig.legs[0], L = rig.legs[1];
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5), new THREE.MeshBasicMaterial({ color: 0x17353b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F0 - 0.012;
  add(floor);
  // treadmill stripes (they move back at the running speed, slowed like the movement)
  const stripes = Array.from({ length: 14 }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.002, 0.03), new THREE.MeshBasicMaterial({ color: 0x2e5a62 }));
    m.position.y = F0 - 0.009;
    add(m);
    return m;
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.037, 20, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
  ball.visible = false;
  add(ball);
  const ballTrail = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(80 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true }));
  ballTrail.frustumCulled = false;
  ballTrail.renderOrder = 11;
  ballTrail.visible = false;
  add(ballTrail);

  const arrows = { grf: forceArrow('#16a34a', 0.007), grf2: forceArrow('#16a34a', 0.007), w: forceArrow('#334155', 0.006) };
  for (const a of Object.values(arrows)) { add(a.object, a.label); labels.push(a.label); }
  const tags = { phase: tag('#0891b2'), a: tag('#b45309'), b: tag('#dc2626') };
  for (const t of Object.values(tags)) { add(t.object); labels.push(t.object); }
  const arcs = Array.from({ length: 3 }, (_, i) => angleArc(['#0d9488', '#dc2626', '#7c3aed'][i]));
  for (const a of arcs) { add(a.object, a.label); labels.push(a.label); }
  const meas = Array.from({ length: 4 }, (_, i) => measureLine(['#2563eb', '#7c3aed', '#dc2626', '#0891b2'][i]));
  for (const m of meas) { add(m.object, m.label); labels.push(m.label); }
  const names = Array.from({ length: 9 }, () => nameTag());
  for (const t of names) { add(t.object); labels.push(t.object); }
  const cogPt = pointMark('#ef4444', 0.012);
  add(cogPt.object, cogPt.label);
  labels.push(cogPt.label);

  // stage 63b: body build in the running view (the outline and the height; 'stature' because 'height' is the jump height)
  const H0 = rigHeight(rig);
  const outline = mode === 'run' || mode === 'jump' ? bodyOutline(rig) : undefined;
  outline?.setVisible(false);
  let values: PlayValues = { mode, stature: 175, outline: true, gait: 'jog', strike: 'rear', slope: 'level', phase: 0, mass: 70, land: 'soft', valgus: false, height: 35, view: 'side', chain: 'full', ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };
  const PT = (o: THREE.Object3D, x: number, y: number, z: number) => root.worldToLocal(o.localToWorld(V(x, y, z)));

  function hideAll() {
    for (const a of Object.values(arrows)) a.set(V(), V(), '', false);
    for (const t of Object.values(tags)) t.set(V(), '', false);
    for (const a of arcs) a.set(V(), V(1, 0, 0), V(0, 1, 0), 0, '', false);
    for (const m of meas) m.set(V(), V(), '', false);
    for (const t of names) t.set(V(), '', false);
    cogPt.set(V(), '', false);
    for (const s of stripes) { s.visible = false; s.rotation.x = 0; s.position.y = F0 - 0.009; }
    floor.rotation.x = -Math.PI / 2;
    ball.visible = ballTrail.visible = false;
    holder.rotation.set(0, 0, 0);
    holder.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
  }
  const contacts = [R.heel, R.ball, R.tip, L.heel, L.ball, L.tip];
  /** lowest contact point, after posing with the root at height 0 */
  // stage 63c: the belt can slope (grade t: rise per metre forward); the lowest contact is measured from the belt
  let grade = 0;
  const lowest = () => { rig.root.updateMatrixWorld(true); let low = Infinity; for (const o of contacts) { const p = wp(o); low = Math.min(low, p.y - p.z * grade); } return low; };
  const SLOPES: Record<string, { t: number; name: string }> = { level: { t: 0, name: 'Level' }, up: { t: 0.1, name: 'Uphill, 10% grade (about 6°)' }, down: { t: -0.1, name: 'Downhill, 10% grade (about 6°)' } };
  const kneeArc = (Lg: typeof R, a: (typeof arcs)[number], show: boolean, word = 'Knee bend') => {
    const hip = wd(Lg.thigh), knee = wd(Lg.shank), ank = wd(Lg.foot);
    const ang = knee.clone().sub(hip).angleTo(ank.clone().sub(knee)) / D2R;
    a.set(knee, knee.clone().sub(hip), ank.clone().sub(knee), 0.08, show ? `${word} ${Math.round(ang)}°` : word, true);
    return ang;
  };

  // ======================= running =======================
  const runCache = new Map<string, { y: number[]; osc: number }>();
  function runDofs(g: string, strike: string, ph: number) {
    const r = runDofs0(g, strike, ph);
    if (grade !== 0) {
      // stage 63c: uphill the trunk leans forward and the hip and ankle flex more to meet the rising belt; downhill the
      // trunk is more upright and the knee bends more as it brakes (Gottschall and Kram 2005; Vernillo et al. 2017)
      const up = grade > 0, d = r.d;
      d.trunkTarget += up ? 6 : -4;
      d.tilt += up ? 3 : -2;
      for (const Lg of d.legs) {
        if (up) { Lg.flex += 7; Lg.dorsi += 6; } else { Lg.flex -= 3; Lg.knee += 7; Lg.dorsi -= 5; }
      }
    }
    return r;
  }
  function runDofs0(g: string, strike: string, ph: number): { d: Dofs; stanceR: boolean; stanceL: boolean; uR: number; uL: number } {
    const G0 = GAITS[g];
    if (g === 'walk') {
      const d = gaitDofs('normal', ph, false);
      const fR = fract(ph), fL = fract(ph + 0.5);
      return { d, stanceR: fR < 0.6, stanceL: fL < 0.6, uR: fR / 0.6, uL: fL / 0.6 };
    }
    const sf = G0.stance;
    const warp = (x: number) => (x < sf ? (x / sf) * 0.4 : 0.4 + ((x - sf) / (1 - sf)) * 0.6);
    const leg = (x: number) => {
      const w = warp(fract(x));
      const hip = cyc(RUN.hip, w), knee = cyc(RUN.knee, w);
      return {
        flex: 10 + G0.amp * (hip - 10), abd: 0, rot: 0,
        knee: w < 0.4 ? knee : Math.min(125, knee * G0.knee),
        dorsi: cyc(strike === 'fore' ? RUN.ankFore : RUN.ankRear, w), toes: cyc(RUN.toes, w),
      };
    };
    const d = newDofs();
    d.legs = [leg(ph), leg(ph + 0.5)];
    const c = Math.cos(2 * Math.PI * ph);
    d.tilt = 6;
    d.trunkTarget = g === 'sprint' ? 12 : 7;
    d.rot = 6 * c;
    spread(d.twist, 'L5', 'T1', -12 * c);
    d.obl = 3 * Math.sin(2 * Math.PI * (ph - 0.5));
    const sw = g === 'sprint' ? 45 : 30;
    d.arms[0] = { flex: -sw * c + 5, abd: 8, elbow: 90 + 10 * c };
    d.arms[1] = { flex: sw * c + 5, abd: 8, elbow: 90 - 10 * c };
    const fR = fract(ph), fL = fract(ph + 0.5);
    return { d, stanceR: fR < sf, stanceL: fL < sf, uR: fR / sf, uL: fL / sf };
  }
  function runHeights(g: string, strike: string) {
    const key = `${g}|${strike}|${rig.root.scale.x.toFixed(3)}|${grade}`;
    const hit = runCache.get(key);
    if (hit) return hit;
    const N = 100;
    const base: number[] = [];
    const st: boolean[] = [];
    for (let i = 0; i < N; i++) {
      const r = runDofs(g, strike, i / N);
      applyDofs(rig, r.d);
      rig.root.position.set(0, 0, 0);
      base.push(F0 - lowest());
      st.push(r.stanceR || r.stanceL);
    }
    // flight: a ballistic arc between take-off and landing (real flight time), never letting a foot below the floor
    const G0 = GAITS[g];
    const Tstride = 120 / G0.cadence;
    const y = [...base];
    for (let i = 0; i < N; i++) {
      if (st[i] || !st[(i + N - 1) % N]) continue;
      let j = i;
      while (!st[j % N] && j < i + N) j++;
      const n = j - i;
      const tf = (n / N) * Tstride;
      const y0 = base[(i + N - 1) % N], y1 = base[j % N];
      for (let k = 0; k < n; k++) {
        const s = (k + 1) / (n + 1);
        const arc = lerp(y0, y1, s) + 4 * (G * tf * tf / 8) * s * (1 - s);
        y[(i + k) % N] = Math.max(arc, base[(i + k) % N]);
      }
    }
    const osc = Math.max(...y) - Math.min(...y);
    const res = { y, osc };
    runCache.set(key, res);
    return res;
  }
  function runView(r: Readout[], show: boolean, ph: number) {
    const hCm = clamp(num('stature', 175), 140, 205);
    rig.root.scale.setScalar(hCm / 100 / H0);
    const bmi = bmiOf(clamp(num('mass', 70), 30, 160), hCm);
    outline?.setBuild(bmi);
    outline?.setVisible(values.outline !== false);
    if (values.outline !== false) names[6].set(PT(rig.level.L3, 0.1, 0, 0.16), 'Body outline (simplified): wider with a higher BMI', true);
    const g = GAITS[String(values.gait)] ? String(values.gait) : 'jog';
    const G0 = GAITS[g];
    const strike = g === 'walk' ? 'rear' : String(values.strike) === 'fore' ? 'fore' : 'rear';
    const mass = clamp(num('mass', 70), 30, 160);
    const SL = SLOPES[String(values.slope)] ?? SLOPES.level;
    grade = SL.t;
    const ga = Math.atan(grade);
    floor.rotation.x = -Math.PI / 2 - ga;
    const h = runHeights(g, strike);
    const rr = runDofs(g, strike, ph);
    applyDofs(rig, rr.d);
    rig.root.position.set(0, 0, 0);
    rig.root.position.y = h.y[Math.round(fract(ph) * 100) % 100];
    rig.root.updateMatrixWorld(true);
    // treadmill stripes
    const stride = (G0.speed * 120) / G0.cadence;
    for (let i = 0; i < stripes.length; i++) {
      const s = stripes[i];
      s.visible = true;
      s.position.z = 2.4 - fract(i / stripes.length - (ph * stride) / 4.8) * 4.8;
      s.position.y = F0 - 0.009 + s.position.z * grade;
      s.rotation.x = -ga;
    }
    names[0].set(V(0.4, F0 + 1.2 * grade, 1.2), grade === 0 ? 'Treadmill belt (moves backward)' : `Treadmill belt (moves backward), ${grade > 0 ? 'uphill' : 'downhill'} 10%`, true);
    // ground reaction force under each foot in stance
    const grfShape = (u: number) => {
      if (g === 'walk') return lerpTable(WALK_GRF, u);
      // impact peak: larger downhill, smaller uphill (teaching multipliers after Gottschall and Kram 2005)
      const imp = (strike === 'rear' ? (g === 'sprint' ? 2.0 : 1.6) : 0) * (grade > 0 ? 0.7 : grade < 0 ? 1.35 : 1);
      const act = G0.peak * Math.sin(Math.PI * clamp(u, 0, 1)) ** 1.5;
      const im = imp * Math.exp(-(((u - 0.07) / 0.035) ** 2));
      return Math.max(act, im + act * 0.4);
    };
    const W = mass * G;
    const flight = !rr.stanceR && !rr.stanceL;
    const both = rr.stanceR && rr.stanceL;
    let Fnow = 0;
    for (const [i, on, u] of [[0, rr.stanceR, rr.uR], [1, rr.stanceL, rr.uL]] as [number, boolean, number][]) {
      if (!on) continue;
      const Lg = rig.legs[i];
      const f = grfShape(u);
      Fnow += f;
      const cop = wd(Lg.heel).lerp(wd(Lg.tip), strike === 'fore' && g !== 'walk' ? 0.55 + 0.4 * u : 0.15 + 0.75 * u);
      cop.y = F0 + cop.z * grade;
      (i === 0 ? arrows.grf : arrows.grf2).set(cop, V(0, 0.28 * f * (mass / 70), 0), show ? `Force from the ground: ${Math.round(f * mass * G)} N (${f.toFixed(1)} × body weight)` : 'Force from the ground', true);
    }
    tags.phase.set(V(0, F0 + 0.7 * grade, 0.7), flight ? 'Flight: no foot on the ground' : both ? 'Double support: both feet on the ground' : `Right foot: ${rr.stanceR ? 'stance' : 'swing'}`, true);
    const kf = kneeArc(R, arcs[0], show, 'Right knee bend');
    names[1].set(PT(R.thigh, 0, -0.2, 0.06), 'Quadriceps', true);
    names[2].set(PT(R.shank, 0, -0.12, -0.06), 'Calf (gastrocnemius and soleus) and Achilles tendon', true);
    names[3].set(PT(L.shank, 0, -0.2, 0.03), 'Left leg', true);
    names[4].set(PT(R.shank, 0, -0.25, 0.03), 'Right leg', true);
    names[5].set(wd(R.heel), strike === 'rear' || g === 'walk' ? 'Right heel (strikes first)' : 'Right heel (forefoot lands first)', true);
    // curves
    const cR: [number, number][] = [];
    for (let k = 0; k <= 50; k++) cR.push([k * 2, grfShape(k / 50)]);
    const contactT = (G0.stance * 120) / G0.cadence;
    r.push({ label: 'Gait', value: `${G0.name}: about ${G0.speed} m/s, ${G0.cadence} steps a minute` });
    r.push({ label: 'Right foot', value: `${rr.stanceR ? 'Stance' : 'Swing'}; ${flight ? 'both feet off the ground (flight)' : both ? 'both feet on the ground (double support)' : 'one foot on the ground'}` });
    r.push({ label: 'Stance as a share of the cycle', value: `${Math.round(G0.stance * 100)}% (${(contactT * 1000).toFixed(0)} ms on the ground each step)${g === 'walk' ? '; walking always has a foot down' : '; under 50%, so there is a flight phase'}` });
    r.push({ label: 'Force from the ground now', value: show ? `${Fnow.toFixed(1)} × body weight = ${Math.round(Fnow * W)} N` : 'Reveal to see' });
    r.push({ label: 'Peak force from the ground', value: show ? `About ${G0.peak.toFixed(1)} × body weight${strike === 'rear' && g !== 'walk' ? ', with a sharp impact peak at heel strike' : ''}` : 'Reveal to see', tone: show && G0.peak > 2 ? 'warn' : undefined });
    r.push({ label: 'Force under one foot through stance', value: `${Math.round((rr.stanceR ? rr.uR : 0) * 100)}%`, curve: { title: `Vertical force from the ground under one foot through stance (${G0.name.toLowerCase()}${g !== 'walk' ? `, ${strike === 'fore' ? 'forefoot' : 'heel'} strike` : ''}; typical shape)`, x: 'Stance (%)', y: '× body weight', xMin: 0, xMax: 100, yMin: 0, yMax: 3.5, series: [{ label: 'Force', color: '#16a34a', points: cR }], at: rr.stanceR ? [rr.uR * 100, grfShape(rr.uR)] : undefined } });
    r.push({ label: 'Right knee bend now', value: show ? `${Math.round(rr.d.legs[0].knee)}°` : 'Reveal to see' });
    r.push({ label: 'Knee bend in mid-stance', value: g === 'walk' ? 'About 15–20°' : 'About 40–45°: the knee acts as a spring and absorbs the larger force' });
    r.push({ label: 'Rise and fall of the body (measured on the model)', value: `${(h.osc * 100).toFixed(1)} cm per step` });
    if (grade !== 0) {
      const lift = mass * G * G0.speed * Math.sin(ga);
      r.push({ label: 'Slope', value: grade > 0
        ? `${SL.name}: the trunk leans forward, the hip and ankle flex more to meet the belt, and the heel impact is smaller; the muscles also lift the body: about ${Math.round(lift)} W more work (mass × g × speed × sine of the slope), mostly from the hip and knee extensors and the calf`
        : `${SL.name}: the trunk is more upright, the knee bends more and the heel impact is larger; the quadriceps work lengthening (eccentrically) to brake, about ${Math.round(Math.abs(lift))} W absorbed, which is why downhill running brings more muscle soreness`, tone: 'warn' });
    }
    r.push({ label: 'Body build', value: `${Math.round(hCm)} cm, ${Math.round(mass)} kg: BMI ${bmi.toFixed(1)} (${bmiWords(bmi)}). The force from the ground is about the same multiple of body weight, so in newtons it rises with the mass (the arrows are drawn in newtons)` });
    void kf;
  }

  // ======================= jump and landing =======================
  const J = { stand: 0.12, down: 0.32, takeoff: 0.44, land: 0.66, deep: 0.8 };
  function jumpPose(u: number, soft: boolean, valgus: boolean, hJ: number) {
    const d = newDofs();
    const dC = 0.27; // pelvis drop in the countermovement
    const dL = soft ? 0.3 : 0.07; // pelvis drop after touchdown
    const heel = 0.07; // heel rise at take-off
    const v = Math.sqrt(2 * G * hJ), tf = (2 * v) / G;
    let py = F0 + T.hipH - 0.005, pz = 0, lean = 4, pitch = 0, ankY = F0 + T.ankleH, airborne = false;
    let armF = 0, elbow = 15, vv = 0;
    let phase = 'Standing';
    if (u < J.stand) { /* standing */ }
    else if (u < J.down) {
      const s = sm(J.stand, J.down, u);
      py -= dC * s; pz = -0.09 * s; lean = 4 + 36 * s; armF = -45 * s; phase = 'Countermovement: crouching down (muscles lengthening)';
    } else if (u < J.takeoff) {
      const s = sm(J.down, J.takeoff, u);
      py = py - dC + (dC + heel) * s; pz = -0.09 * (1 - s); lean = 40 - 36 * s; armF = -45 + 200 * s; phase = 'Propulsion: hips, knees and ankles straighten (triple extension)';
      const hs = sm(0.6, 1, s);
      ankY += heel * hs; pitch = -32 * hs;
    } else if (u < J.land) {
      const s = (u - J.takeoff) / (J.land - J.takeoff);
      const t = s * tf;
      py = py + heel + v * t - 0.5 * G * t * t; lean = 4; armF = 155 - 120 * s; airborne = true; vv = v - G * t;
      pitch = -32 + 14 * s; phase = s < 0.5 ? 'Flight: rising' : 'Flight: falling';
    } else if (u < J.deep) {
      const s = sm(J.land, J.deep, u);
      py = py + heel * (1 - sm(0, 0.25, s)) - dL * s; lean = 4 + (soft ? 30 : 8) * s; armF = 35 + 10 * s; pz = -(soft ? 0.07 : 0.02) * s;
      pitch = -18 * (1 - sm(0, 0.3, s)); ankY += heel * (1 - sm(0, 0.25, s)); phase = soft ? 'Landing: hips and knees bend to stop the body (muscles lengthening)' : 'Landing: stiff, little bend: the body stops over a short distance';
    } else {
      const s = sm(J.deep, 1, u);
      py = py - dL * (1 - s); lean = 4 + (soft ? 30 : 8) * (1 - s); armF = 45 * (1 - s); pz = -(soft ? 0.07 : 0.02) * (1 - s); phase = 'Standing up again';
    }
    d.trunkTarget = lean;
    d.tilt = lean * 0.35;
    d.arms[0] = { flex: armF, abd: 6, elbow };
    d.arms[1] = { flex: armF, abd: 6, elbow };
    applyDofs(rig, d);
    T.placePelvis(V(0, py, pz));
    const footX = [wp(R.thigh).x, wp(L.thigh).x];
    for (const i of [0, 1] as const) {
      const legLen = T.lt + T.ls;
      const A = airborne ? V(footX[i], py - legLen * 0.985, pz + 0.02) : V(footX[i] + (i === 0 ? 0.0 : 0.0), ankY, 0.0);
      T.legIK(d, i, A, pitch);
    }
    // dynamic knee valgus in the landing: the thighs turn in and the knees fall in, the feet stay put
    const vg = valgus && u >= J.land ? sm(J.land, J.deep, u) * (u > J.deep ? 1 - sm(J.deep, 1, u) : 1) : 0;
    for (const i of [0, 1] as const) { d.legs[i].abd -= 7 * vg; d.legs[i].rot -= 8 * vg; }
    applyDofs(rig, d);
    if (vg > 0) for (const i of [0, 1] as const) { const Lg = rig.legs[i]; Lg.shank.rotation.z += Lg.side * 15 * vg * D2R; }
    rig.root.updateMatrixWorld(true);
    return { d, phase, airborne, v, tf, dL, vv, vg };
  }
  function jumpView(r: Readout[], show: boolean, u: number) {
    const soft = String(values.land) !== 'stiff';
    const valgus = values.valgus === true;
    const hJ = clamp(num('height', 35), 5, 70) / 100;
    const mass = clamp(num('mass', 70), 30, 160);
    const W = mass * G;
    // the stopping distance: how far the pelvis drops from touchdown to the deepest point, measured on the posed skeleton
    jumpPose(J.land + 1e-4, soft, false, hJ);
    const yTouch = wp(rig.pelvis).y;
    jumpPose(J.deep, soft, false, hJ);
    const dMeas = Math.max(0.02, yTouch - wp(rig.pelvis).y);
    const p = jumpPose(u, soft, valgus, hJ);
    outline?.setBuild(bmiOf(mass, clamp(num('stature', 175), 140, 205)));
    outline?.setVisible(values.outline !== false);
    if (values.outline !== false) names[6].set(PT(rig.level.L3, 0.1, 0, 0.16), 'Body outline (simplified): wider with a higher BMI', true);
    if (String(values.view) === 'front') holder.rotation.y = -Math.PI / 2 + 0.25;
    root.updateMatrixWorld(true);
    const Favg = 1 + hJ / dMeas; // × body weight, average while stopping
    // force from the ground through the task (teaching shape, × body weight)
    const grfAt = (x: number) => {
      if (x < J.stand) return 1;
      if (x < J.down) { const s = (x - J.stand) / (J.down - J.stand); return s < 0.45 ? 1 - 0.6 * Math.sin((Math.PI * s) / 0.9) : 0.4 + 1.9 * sm(0.45, 1, s); }
      if (x < J.takeoff) { const s = (x - J.down) / (J.takeoff - J.down); return 2.3 * (1 - sm(0.55, 1, s)); }
      if (x < J.land) return 0;
      if (x < J.deep) { const s = (x - J.land) / (J.deep - J.land); const pk = Favg * (soft ? 1.35 : 1.6); return soft ? pk * Math.sin(Math.PI * Math.min(1, s / 0.9)) + (s > 0.9 ? 1 : 0) * 0 : (s < 0.35 ? pk * Math.sin((Math.PI * s) / 0.7) : lerp(pk * Math.sin(Math.PI / 2), 1, sm(0.35, 1, s))); }
      return 1;
    };
    const cur: [number, number][] = [];
    for (let k = 0; k <= 100; k++) cur.push([k, grfAt(k / 100)]);
    const fNow = Math.max(grfAt(u), 0);
    if (!p.airborne && fNow > 0.02) {
      for (const [i, a] of [[0, arrows.grf], [1, arrows.grf2]] as const) {
        const Lg = rig.legs[i];
        const at = wd(Lg.heel).lerp(wd(Lg.tip), 0.55).setY(F0);
        a.set(at, V(0, 0.16 * fNow, 0), i === 1 ? '' : show ? `Force from the ground (each foot): ${(fNow / 2).toFixed(1)} × body weight` : 'Force from the ground (each foot)', true);
      }
    }
    const kf = kneeArc(R, arcs[0], show, 'Knee bend');
    const c = T.cog();
    cogPt.set(root.worldToLocal(holder.localToWorld(c.clone())), 'Centre of gravity', true);
    tags.phase.set(V(0, F0, 0.45), p.phase, true);
    names[0].set(PT(R.thigh, 0, -0.2, 0.06), 'Quadriceps', true);
    names[1].set(PT(rig.pelvis, -0.07, -0.02, -0.11), 'Gluteus maximus', true);
    names[2].set(PT(R.shank, 0, -0.12, -0.06), 'Calf (gastrocnemius and soleus)', true);
    names[3].set(wd(R.shank).add(V(-0.04, 0.02, 0)), 'ACL (anterior cruciate ligament), inside the knee; not drawn', true);
    names[4].set(wd(rig.pelvis).add(V(0, 0.06, 0.06)), 'Pelvis (its drop after touchdown is the stopping distance)', true);
    names[5].set(wd(R.thigh), 'Hip joint', true);
    if (valgus) {
      // frontal-plane projection angle at the right knee, in the body's own frame (x across, y up)
      const hip = wp(R.thigh), knee = wp(R.shank), ank = wp(R.foot);
      const a1 = V(knee.x - hip.x, knee.y - hip.y, 0), a2 = V(ank.x - knee.x, ank.y - knee.y, 0);
      const fppa = a1.angleTo(a2) / D2R;
      const inside = (knee.x - lerp(hip.x, ank.x, (hip.y - knee.y) / Math.max(1e-3, hip.y - ank.y))) * R.side * -1;
      meas[0].set(wd(R.thigh), wd(R.foot), show ? `Hip–ankle line: the knee is ${(Math.abs(inside) * 100).toFixed(0)} cm ${inside >= 0 ? 'inside' : 'outside'} it` : 'Hip–ankle line', true);
      r.push({ label: 'Knee falling in (frontal plane angle at the knee)', value: show ? `${Math.round(fppa)}°${p.vg > 0.3 ? ': dynamic knee valgus' : ''}` : 'Reveal to see', tone: show && p.vg > 0.3 ? 'warn' : undefined });
    }
    r.push({ label: 'Now', value: p.phase });
    r.push({ label: 'Jump height (rise of the centre of gravity)', value: `${Math.round(hJ * 100)} cm` });
    r.push({ label: 'Take-off speed v = √(2 g h)', value: show ? `${p.v.toFixed(2)} m/s; time in the air 2v/g = ${p.tf.toFixed(2)} s` : 'Reveal to see' });
    r.push({ label: 'Stopping distance after touchdown (pelvis drop on the model)', value: `${Math.round(dMeas * 100)} cm (${soft ? 'soft landing: deep bend' : 'stiff landing: little bend'})` });
    r.push({ label: 'Average force while stopping = m g (1 + h ÷ d)', value: show ? `${Favg.toFixed(1)} × body weight = ${Math.round(Favg * W)} N; the first peak is higher` : 'Reveal to see', tone: show ? (Favg > 3 ? 'warn' : 'ok') : undefined });
    r.push({ label: 'Force from the ground through the jump', value: `${Math.round(u * 100)}%`, curve: { title: 'Vertical force from the ground (both feet) through a countermovement jump and landing (teaching shape)', x: 'Time through the task (%)', y: '× body weight', xMin: 0, xMax: 100, yMin: 0, yMax: Math.max(3, Favg * 1.7), series: [{ label: 'Force', color: '#16a34a', points: cur }], at: [u * 100, fNow], marks: [{ x: J.takeoff * 100, label: 'Take-off' }, { x: J.land * 100, label: 'Touchdown' }] } });
    r.push({ label: 'Knee bend now', value: show ? `${Math.round(p.d.legs[0].knee)}°` : 'Reveal to see' });
    void kf;
  }

  // ======================= throwing =======================
  // real time t (s): foot contact at 0, ball release at 0.145 (Fleisig et al. 1995)
  const REL = 0.145;
  const tOf = (u: number) => (u < 0.35 ? lerp(-1.0, 0, u / 0.35) : u < 0.85 ? lerp(0, 0.2, (u - 0.35) / 0.5) : lerp(0.2, 0.6, (u - 0.85) / 0.15));
  const key = (t: number, k: [number, number][]) => {
    if (t <= k[0][0]) return k[0][1];
    for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) { const s = sm(k[i][0], k[i + 1][0], t); return lerp(k[i][1], k[i + 1][1], s); }
    return k[k.length - 1][1];
  };
  function throwAngles(t: number, full: boolean) {
    const pel = full ? -90 + 30 * sm(-0.45, -0.05, t) + 60 * Phi((t - 0.03) / 0.035) + 20 * sm(0.2, 0.5, t) : -25;
    const tru = full ? -95 + 105 * Phi((t - 0.07) / 0.035) + 25 * sm(0.2, 0.5, t) : -25;
    const k = full ? 1 : 1 / 0.7; // arm only: the elbow and shoulder turn about 30% slower (teaching value)
    const er = key(t, [[-1, 0], [-0.45, 20], [-0.15, 60], [0, 75], [0.11, 165], [0.6, 165]]) - 120 * Phi((t - 0.14) / (0.007 * k)) - 20 * sm(0.2, 0.5, t);
    const elbow = key(t, [[-1, 100], [-0.45, 85], [0, 95], [0.6, 95]]) - 75 * Phi((t - 0.12) / (0.013 * k)) + 20 * sm(0.22, 0.5, t);
    const abd = key(t, [[-1, 20], [-0.45, 45], [-0.15, 88], [0.145, 95], [0.25, 75], [0.6, 45]]);
    const hadd = key(t, [[-1, 10], [-0.45, -30], [0, -18], [0.11, 5], [0.145, 12], [0.25, 35], [0.6, 65]]);
    return { pel, tru, er, elbow, abd, hadd };
  }
  const STRIDE = 1.0; // metres (about 60–85% of height in pitchers; teaching value)
  function throwPose(t: number, full: boolean) {
    const a = throwAngles(t, full);
    const d = newDofs();
    // the trunk leans back in the stride and forward over the front leg at release and after
    const lean = key(t, [[-1, 0], [-0.3, -6], [0, 0], [0.145, 25], [0.4, 40], [0.6, 35]]);
    d.trunkTarget = lean;
    d.tilt = lean * 0.3;
    spread(d.twist, 'L5', 'T1', a.tru - a.pel);
    spread(d.lat, 'L5', 'L1', key(t, [[-1, 0], [0, -8], [0.145, -18], [0.6, -10]])); // lean away from the throwing arm
    d.arms[0] = { flex: 0, abd: a.abd, elbow: a.elbow, rot: a.er, hadd: a.hadd };
    d.arms[1] = { flex: key(t, [[-1, 30], [-0.45, 50], [0, 80], [0.145, 30], [0.6, 10]]), abd: key(t, [[-1, 20], [0, 30], [0.6, 10]]), elbow: key(t, [[-1, 100], [-0.45, 40], [0, 50], [0.145, 100], [0.6, 90]]) };
    // the body: pelvis yaw turns the holder; the pelvis moves toward the target
    holder.rotation.set(0, a.pel * D2R, 0);
    holder.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const pzW = key(t, [[-1, 0.1], [-0.45, 0.05], [0, 0.5 * STRIDE], [0.145, 0.62 * STRIDE], [0.6, 0.8 * STRIDE]]);
    const pyW = F0 + T.hipH - key(t, [[-1, 0.02], [-0.5, 0.06], [0, 0.17], [0.145, 0.16], [0.6, 0.12]]);
    applyDofs(rig, d);
    T.placePelvis(toH(V(0, pyW, pzW)));
    // feet (in the drawing frame): the back (right) foot stays, then follows; the front (left) foot lifts and strides
    const back = V(0.0, F0 + T.ankleH, 0.0);
    if (t > 0.2) { const s = sm(0.2, 0.6, t); back.set(lerp(0, -0.25, s), F0 + T.ankleH + 0.12 * Math.sin(Math.PI * s), lerp(0, 0.75 * STRIDE, s)); }
    const front = t < -0.45 ? V(0.05, F0 + T.ankleH + 0.35 * sm(-1, -0.6, t), 0.12) : t < 0 ? V(0.05, F0 + T.ankleH + 0.35 * (1 - sm(-0.45, 0, t)) + 0.05 * Math.sin(Math.PI * sm(-0.45, 0, t)), lerp(0.12, STRIDE, sm(-0.45, 0, t))) : V(0.05, F0 + T.ankleH, STRIDE);
    T.legIK(d, 0, toH(back), t > 0.05 && t < 0.2 ? -20 * sm(0.05, 0.15, t) : t >= 0.2 ? -15 : 0);
    T.legIK(d, 1, toH(front), t < 0 && t > -0.9 ? -10 : 0);
    applyDofs(rig, d);
    rig.root.updateMatrixWorld(true);
    return { a, d };
  }
  const ballAt = () => { const h = rig.arms[0].hand; return root.worldToLocal(h.localToWorld(V(0.0, -0.08, 0.02))); };
  let relCache: { key: string; vRel: number; path: THREE.Vector3[]; vel: THREE.Vector3; pRel: THREE.Vector3 } | undefined;
  function throwRelease(full: boolean) {
    const k = String(full);
    if (relCache && relCache.key === k) return relCache;
    const dt = 0.002;
    throwPose(REL - dt, full);
    const p0 = ballAt();
    throwPose(REL, full);
    const p1 = ballAt();
    const vel = p1.clone().sub(p0).multiplyScalar(1 / dt);
    const path: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) { throwPose(lerp(-0.2, REL, i / 39), full); path.push(ballAt()); }
    relCache = { key: k, vRel: vel.length(), path, vel, pRel: p1 };
    return relCache;
  }
  function throwView(r: Readout[], show: boolean, u: number) {
    const full = String(values.chain) !== 'arm';
    const rel = throwRelease(full);
    const t = tOf(u);
    const { a } = throwPose(t, full);
    const view = String(values.view);
    // the ball: in the hand until release, then off along its release velocity (slowed like the movement)
    ball.visible = true;
    if (t < REL) ball.position.copy(ballAt());
    else { const s = (t - REL) * 0.25; ball.position.copy(rel.pRel).addScaledVector(rel.vel, s).add(V(0, -0.5 * G * s * s, 0)); }
    const attr = ballTrail.geometry.getAttribute('position') as THREE.BufferAttribute;
    rel.path.forEach((p, i) => attr.setXYZ(i, p.x, p.y, p.z));
    attr.needsUpdate = true;
    ballTrail.geometry.setDrawRange(0, rel.path.length);
    ballTrail.visible = t > -0.2;
    // lines across the hips and the shoulders: the separation between them
    const hR = wd(R.thigh), hL = wd(L.thigh), sR = wd(rig.arms[0].arm), sL = wd(rig.arms[1].arm);
    const sep = a.tru - a.pel;
    meas[0].set(hR, hL, show ? `Line across the hips (pelvis turned ${Math.round(a.pel + 90)}° from side-on)` : 'Line across the hips', true);
    meas[1].set(sR, sL, show ? `Line across the shoulders: ${Math.abs(Math.round(sep))}° behind the hips` : 'Line across the shoulders', true);
    names[0].set(wd(rig.pelvis).add(V(0, 0.1, 0)), 'Pelvis', true);
    names[1].set(wd(rig.level.T7), 'Trunk (thorax)', true);
    names[2].set(PT(rig.arms[0].arm, 0, -0.12, 0), 'Rotator cuff (not drawn): its back part slows the arm after release, working lengthening', true);
    names[3].set(wd(rig.arms[0].fore), 'Elbow: its inner (ulnar collateral) ligament is strained in cocking (not drawn)', true);
    names[4].set(PT(L.shank, 0, -0.2, 0.03), 'Front (stride) leg', true);
    names[5].set(PT(R.shank, 0, -0.2, 0.03), 'Back leg', true);
    names[6].set(ball.position.clone(), 'Ball', true);
    names[7].set(wd(L.foot), 'Front foot', true);
    names[8].set(wd(rig.arms[0].hand), 'Right hand', true);
    if (view === 'above') {
      // turn the scene so the class's camera looks down on the thrower
      const cam = V(-2.4, 1.5, 2.6), tgt = V(0, 0.95, 0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), cam.clone().sub(tgt).normalize());
      root.quaternion.copy(q);
      root.position.copy(tgt).sub(V(0, F0 + 0.9, 0.45).applyQuaternion(q));
      root.updateMatrixWorld(true);
    }
    const phase = t < -0.45 ? 'Wind-up' : t < 0 ? 'Stride (early cocking)' : t < 0.11 ? 'Arm cocking: the arm turns back (external rotation)' : t < REL ? 'Acceleration: the arm whips forward' : t < 0.25 ? 'Deceleration: the arm is slowed (rotator cuff working lengthening)' : 'Follow-through';
    tags.phase.set(wd(rig.vertex).add(V(0, 0.1, 0)), phase, true);
    // speeds of each turn (°/s), from the angle curves
    const vel = (f: (x: number) => number, x: number) => (f(x + 0.0005) - f(x - 0.0005)) / 0.001;
    const fP = (x: number) => throwAngles(x, full).pel, fT = (x: number) => throwAngles(x, full).tru, fE = (x: number) => -throwAngles(x, full).elbow, fS = (x: number) => -throwAngles(x, full).er;
    const series = [['Pelvis turning', '#2563eb', fP], ['Trunk turning', '#7c3aed', fT], ['Elbow straightening', '#0d9488', fE], ['Shoulder turning in (internal rotation)', '#dc2626', fS]] as const;
    const curves = series.map(([label, color, f]) => { const pts: [number, number][] = []; for (let k = 0; k <= 60; k++) { const x = -0.05 + (k / 60) * 0.25; pts.push([x * 1000, Math.max(0, vel(f, x)) / 1000]); } return { label, color, points: pts }; });
    // ball speed now
    const dt = 0.002;
    let vNow = 0;
    if (t < REL) { throwPose(t - dt, full); const p0 = ballAt(); throwPose(t, full); vNow = ballAt().distanceTo(p0) / dt; }
    r.push({ label: 'Phase', value: phase });
    r.push({ label: 'Time from front foot contact', value: `${Math.round(t * 1000)} ms (ball release at ${REL * 1000} ms)` });
    r.push({ label: 'Hips ahead of the shoulders (separation)', value: show ? `${Math.abs(Math.round(sep))}°` : 'Reveal to see' });
    r.push({ label: 'Shoulder external rotation (arm turned back)', value: show ? `${Math.round(Math.max(0, a.er))}°${t > 0.09 && t < 0.13 ? ': near its greatest (about 165–180° with the trunk and shoulder blade)' : ''}` : 'Reveal to see' });
    r.push({ label: 'Elbow bend', value: show ? `${Math.round(a.elbow)}°` : 'Reveal to see' });
    r.push({ label: 'Ball speed now (measured from the hand\'s movement on the model)', value: show ? (t < REL ? `${vNow.toFixed(1)} m/s` : 'Released') : 'Reveal to see' });
    r.push({ label: 'Ball speed at release (model)', value: show ? `${rel.vRel.toFixed(0)} m/s (${(rel.vRel * 3.6).toFixed(0)} km/h)${full ? ': a recreational thrower; elite pitchers reach about 35–40 m/s' : ': lower; without the legs and trunk the elbow and shoulder turn more slowly (set about 30% slower here, a teaching value)'}` : 'Reveal to see', tone: show ? (full ? 'ok' : 'warn') : undefined });
    r.push({ label: 'Speeds of each turn: the kinetic chain', value: `${Math.round(t * 1000)} ms`, curve: { title: 'How fast each part turns around ball release (thousands of degrees a second; after Fleisig et al.)', x: 'Time from front foot contact (ms)', y: '1000 °/s', xMin: -50, xMax: 200, yMin: 0, yMax: 8, series: curves.map((c) => ({ ...c, points: c.points })), at: t > -0.05 && t < 0.2 ? [t * 1000, 0.2] : undefined, marks: [{ x: REL * 1000, label: 'Release' }] } });
    r.push({ label: 'Peaks in order (Fleisig et al.)', value: full ? 'Pelvis about 650 °/s, then trunk about 1100, elbow about 2300, shoulder about 7000: each part starts as the one before it peaks' : 'Arm only: the pelvis and trunk do not turn, so the chain starts at the shoulder' });
  }

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    const ph = tAnim !== undefined ? tAnim : clamp(num('phase', 0), 0, 100) / 100;
    if (mode === 'jump') jumpView(r, show, ph);
    else if (mode === 'throw') throwView(r, show, ph);
    else runView(r, show, ph);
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
      const dur = mode === 'run' ? (String(values.gait) === 'walk' ? 2.2 : 1.6) : mode === 'jump' ? 5 : 6;
      tAnim = t > 0 ? fract(t / dur) : undefined;
      update();
    },
    readouts: () => out,
  };
}
