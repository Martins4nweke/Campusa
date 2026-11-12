// Two neurology schematics (stage 100). These are drawn models, not atlas dissections; every size and number is a
// teaching value and the screen says so.
//   mode 'gbs'   Guillain-Barré syndrome in the nerve: four nerve fibres (axons) wrapped in myelin with a gap (node of
//                Ranvier) between sleeves, a nerve impulse that jumps from node to node, and a time course in weeks. In
//                the demyelinating form (AIDP) the sleeves are stripped patchily; a bare stretch conducts slowly and three
//                bare sleeves in a row block the impulse. In the axonal form (AMAN) the myelin is intact but the axon is
//                cut. Velocity, latency and the share of fibres that conduct are measured on the drawn fibres.
//   mode 'pain'  the pain pathway from skin to cortex with the descending control from the brainstem, and what peripheral
//                and central sensitisation change: a lower threshold, wind-up with repeated stimuli, pain from light
//                touch (allodynia) and a hypersensitive area that grows beyond the injury.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const hash = (a: number, b: number, c = 0) => {
  let h = (Math.imul(a + 1, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 13, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const basic = (c: number | string, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
const lit = (c: number | string, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.05, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });

// ------------------------------------------------------------------------------------------------ Guillain-Barré

export type GbsType = 'normal' | 'aidp' | 'aman';
export const GBS_LANES = 4;
export const GBS_N = 10;
/** Severity of the illness at a week (0 to 1): up over the first 3 weeks to the worst point, a plateau to week 5, then a slow recovery. */
export const gbsCourse = (week: number) => (week <= 3 ? clamp(week / 3, 0, 1) : week <= 5 ? 1 : 1 - 0.8 * clamp((week - 5) / 21, 0, 1));
export const gbsStage = (week: number) =>
  week < 0.5 ? 'Before the illness: usually a chest or gut infection 1 to 4 weeks earlier'
  : week < 1.5 ? 'Onset: tingling, then weakness in the feet and legs'
  : week < 3 ? 'Ascending weakness: legs, then arms, then face and breathing muscles'
  : week <= 5 ? 'Worst point (nadir) and plateau, within 4 weeks by definition'
  : week < 12 ? 'Recovery starts: remyelination, the legs usually regain strength first'
  : 'Slow recovery over months: some people keep fatigue and weakness';

/** The state of each fibre, internode by internode, at a week. 0 whole sleeve, 1 stripped, 2 thin new sleeve (remyelinated), 3 axon cut. */
export function gbsState(type: GbsType, week: number, severity: number) {
  const s = gbsCourse(week);
  const peak = clamp(severity, 0.1, 0.9) * 0.7;
  const rise = clamp(week / 3, 0, 1);
  const rem = clamp((week - 5) / 21, 0, 1) * (type === 'aman' ? 0.5 : 1); // the axonal form recovers more slowly
  const lanes: number[][] = [];
  for (let l = 0; l < GBS_LANES; l++) {
    const row: number[] = [];
    let cutAt = -1;
    if (type === 'aman') {
      const dead = hash(l, 3, 1) < peak * 1.05 * rise * (1 - 0.4 * rem);
      if (dead) cutAt = 1 + Math.floor(hash(l, 7, 2) * (GBS_N - 2));
    }
    for (let i = 0; i < GBS_N; i++) {
      let st = 0;
      if (type === 'aidp') {
        const stripped = hash(l, i) < peak * rise;
        st = stripped ? (hash(l, i, 5) < rem ? 2 : 1) : 0;
      } else if (type === 'aman' && cutAt >= 0 && i >= cutAt) st = 3;
      row.push(st);
    }
    lanes.push(row);
  }
  return { s, lanes };
}
/** Time each internode takes (1 = normal), and where a fibre blocks (index of the internode where the impulse stops, or -1). */
export function gbsConduction(row: number[]) {
  let t = 0;
  for (let i = 0; i < row.length; i++) {
    if (row[i] === 3) return { time: t, block: i, times: row.map((_, j) => (j < i ? 1 : 0)) };
    if (row[i] === 1 && i > 1 && row[i - 1] === 1 && row[i - 2] === 1) return { time: t, block: i, times: row.map((r, j) => (j < i ? (r === 1 ? 4 : r === 2 ? 1.6 : 1) : 0)) };
    t += row[i] === 1 ? 4 : row[i] === 2 ? 1.6 : 1;
  }
  return { time: t, block: -1, times: row.map((r) => (r === 1 ? 4 : r === 2 ? 1.6 : 1)) };
}

// ------------------------------------------------------------------------------------------------ pain pathway

export type PainState = 'normal' | 'peripheral' | 'central' | 'chronic';
export const PAIN_STATES: Record<PainState, { label: string; thr: Record<string, number>; windup: number; area: number; inhib: number; note: string }> = {
  normal: { label: 'Healthy', thr: { touch: 0, pin: 3, heat: 5 }, windup: 0.03, area: 1, inhib: 1, note: 'Light touch is felt as touch. Pain needs a harmful stimulus, and descending control from the brainstem damps the signal.' },
  peripheral: { label: 'Peripheral sensitisation (inflamed tissue)', thr: { touch: 0, pin: 4.5, heat: 7 }, windup: 0.05, area: 1, inhib: 1, note: 'Inflammatory chemicals lower the threshold of the nociceptors in the injured tissue (primary hyperalgesia). Light touch is still touch, and the effect stays at the injury.' },
  central: { label: 'Central sensitisation', thr: { touch: 3, pin: 6, heat: 8 }, windup: 0.15, area: 3, inhib: 0.7, note: 'The dorsal horn is amplifying: light touch (Aβ fibres) now hurts (allodynia), a pinprick hurts more (hyperalgesia), the sensitive area spreads beyond the injury, and repeated stimuli build up (wind-up).' },
  chronic: { label: 'Central sensitisation with weak descending inhibition', thr: { touch: 4, pin: 7, heat: 9 }, windup: 0.2, area: 4, inhib: 0.25, note: 'As central sensitisation, and the brainstem\'s damping has weakened (or turned to facilitation), so nothing holds the amplified signal down. Typical of long-lasting pain.' },
};
export const painScore = (state: PainState, stim: string, site: string, n: number) => {
  const st = PAIN_STATES[state];
  let base = st.thr[stim] ?? 0;
  if (state === 'peripheral' && site === 'beside') base = PAIN_STATES.normal.thr[stim] ?? 0; // primary hyperalgesia stays at the injury
  if (base <= 0) return 0;
  const wind = stim === 'touch' ? 0 : st.windup;
  return Math.min(10, base * (1 + wind * (n - 1)));
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function buildNeuroLab(preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'gbs');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  let tAnim: number | undefined;
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);

  const names = Array.from({ length: 16 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (at: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(at, t, true); };
  const resetNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  let update: () => void = () => {};
  let animateT: (t: number | undefined) => void = () => {};

  if (mode === 'gbs') {
    const X0 = -0.22, X1 = 0.22, LEN = X1 - X0;
    const slot = LEN / GBS_N;
    const laneY = (l: number) => 0.075 - l * 0.05;
    const sleeves: THREE.Mesh[][] = [];
    const axons: THREE.Mesh[][] = [];
    const macro: THREE.Mesh[][] = [];
    const sleeveGeo = new THREE.CylinderGeometry(0.0155, 0.0155, slot * 0.84, 20, 1, false);
    sleeveGeo.rotateZ(Math.PI / 2);
    const axGeo = new THREE.CylinderGeometry(0.0055, 0.0055, slot, 12, 1, false);
    axGeo.rotateZ(Math.PI / 2);
    const mGeo = new THREE.SphereGeometry(0.0085, 14, 10);
    const matMy = lit(0xf3e2a0), matThin = lit(0xe9d7a8, 0.85), matAx = lit(0x4b7bb5), matDead = lit(0x9ca3af, 0.5);
    for (let l = 0; l < GBS_LANES; l++) {
      sleeves.push([]); axons.push([]); macro.push([]);
      for (let i = 0; i < GBS_N; i++) {
        const cx = X0 + slot * (i + 0.5);
        const sl = new THREE.Mesh(sleeveGeo, matMy);
        sl.position.set(cx, laneY(l), 0);
        const ax = new THREE.Mesh(axGeo, matAx);
        ax.position.set(cx, laneY(l), 0);
        const mc = new THREE.Mesh(mGeo, lit(0xea580c));
        mc.position.set(cx, laneY(l) + 0.019, 0.006);
        root.add(ax, sl, mc);
        sleeves[l].push(sl); axons[l].push(ax); macro[l].push(mc);
      }
    }
    // the cord end (left) and the muscle (right)
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.05), lit(0xcbd5e1));
    cord.position.set(X0 - 0.03, 0, 0);
    const muscle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), lit(0xb91c1c));
    muscle.scale.set(0.8, 1.7, 0.8);
    muscle.position.set(X1 + 0.07, 0, 0);
    root.add(cord, muscle);
    // impulses (one per fibre), and a marker at the end of each fibre: green reached the muscle, red stopped
    const pulses = Array.from({ length: GBS_LANES }, () => new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 10), basic(0xfacc15)));
    const ends = Array.from({ length: GBS_LANES }, () => new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), basic(0x16a34a)));
    for (const p of [...pulses, ...ends]) { p.renderOrder = 6; root.add(p); }

    type Lane = { c: ReturnType<typeof gbsConduction>; xs: number[] };
    let lanes: Lane[] = [];
    const placePulse = (l: number, tt: number) => {
      // tt = time in internode units since the impulse left the cord; x by cumulative time over the internodes
      const ln = lanes[l];
      let acc = 0;
      for (let i = 0; i < GBS_N; i++) {
        const d = ln.c.times[i];
        if (ln.c.block >= 0 && i >= ln.c.block) {
          pulses[l].position.set(X0 + slot * ln.c.block, laneY(l), 0.002);
          pulses[l].visible = tt < acc + 0.01 ? true : false;
          pulses[l].scale.setScalar(clamp(1 - (tt - acc) / 3, 0.0001, 1));
          pulses[l].visible = tt >= acc && tt < acc + 3;
          return;
        }
        if (tt <= acc + d) { pulses[l].position.set(X0 + slot * (i + clamp((tt - acc) / d, 0, 1)), laneY(l), 0.002); pulses[l].scale.setScalar(1); pulses[l].visible = tt >= 0; return; }
        acc += d;
      }
      pulses[l].position.set(X1, laneY(l), 0.002); pulses[l].scale.setScalar(1); pulses[l].visible = tt < acc + 1.2;
    };

    update = () => {
      resetNames();
      const type = (['normal', 'aidp', 'aman'].includes(str('type', 'aidp')) ? str('type', 'aidp') : 'aidp') as GbsType;
      const week = type === 'normal' ? 0 : clamp(num('week', 3), 0, 26);
      const sev = ({ mild: 0.35, moderate: 0.6, severe: 0.9 } as Record<string, number>)[str('severity', 'moderate')] ?? 0.6;
      const stt = gbsState(type, week, sev);
      lanes = stt.lanes.map((row) => ({ c: gbsConduction(row), xs: [] }));
      let nStripped = 0;
      for (let l = 0; l < GBS_LANES; l++) {
        for (let i = 0; i < GBS_N; i++) {
          const st = stt.lanes[l][i];
          const sl = sleeves[l][i], ax = axons[l][i], mc = macro[l][i];
          sl.visible = st === 0 || st === 2;
          sl.material = st === 2 ? matThin : matMy;
          sl.scale.set(1, st === 2 ? 0.55 : 1, st === 2 ? 0.55 : 1);
          ax.material = st === 3 ? matDead : matAx;
          ax.scale.set(1, st === 3 ? 0.6 : 1, st === 3 ? 0.6 : 1);
          mc.visible = st === 1;
          if (st === 1) nStripped++;
        }
        ends[l].position.set(lanes[l].c.block >= 0 ? X0 + slot * lanes[l].c.block : X1 + 0.006, laneY(l), 0.002);
        (ends[l].material as THREE.MeshBasicMaterial).color.set(lanes[l].c.block >= 0 ? 0xdc2626 : 0x16a34a);
        pulses[l].visible = false;
      }
      // measured: the fastest fibre that reaches the muscle gives the velocity (as in a nerve conduction study)
      const reach = lanes.filter((l) => l.c.block < 0);
      const best = reach.length ? Math.min(...reach.map((l) => l.c.time)) : NaN;
      const slowest = reach.length ? Math.max(...reach.map((l) => l.c.time)) : NaN;
      const v = reach.length ? 55 * (GBS_N / best) : NaN;
      const lat = reach.length ? 3.5 * (best / GBS_N) : NaN;
      const amp = Math.round((reach.length / GBS_LANES) * 100);
      const disp = reach.length ? (slowest - best) / best : 0;
      name(V(X0 - 0.03, 0.125, 0), 'Spinal cord (root)');
      name(V(X1 + 0.07, 0.125, 0), 'Muscle');
      name(V(X0 + slot * 2.5, laneY(0) + 0.03, 0.01), 'Myelin sleeve (Schwann cell)');
      name(V(X0 + slot * 5.0, laneY(3) - 0.03, 0.01), 'Node of Ranvier (the gap)');
      name(V(X0 + slot * 7.5, laneY(2) - 0.012, 0.01), 'Axon');
      const firstStripped = (() => { for (let l = 0; l < GBS_LANES; l++) for (let i = 0; i < GBS_N; i++) if (stt.lanes[l][i] === 1) return { l, i }; return null; })();
      if (firstStripped) name(V(X0 + slot * (firstStripped.i + 0.5) + 0.02, laneY(firstStripped.l) + 0.04, 0.01), 'Macrophage stripping the myelin');
      const firstBlock = lanes.findIndex((l) => l.c.block >= 0);
      if (firstBlock >= 0) name(V(X0 + slot * lanes[firstBlock].c.block, laneY(firstBlock) - 0.034, 0.01), type === 'aman' ? 'Axon cut: no conduction beyond' : 'Conduction block (impulse stops)');
      const r: Readout[] = [];
      r.push({ label: 'Form', value: type === 'normal' ? 'Healthy nerve' : type === 'aidp' ? 'AIDP: acute inflammatory demyelinating polyneuropathy (the commonest form in Europe and North America)' : 'AMAN: acute motor axonal neuropathy (more often seen in parts of Asia, and after Campylobacter infection)' });
      if (type !== 'normal') {
        r.push({ label: 'Week', value: `${week.toFixed(week % 1 ? 1 : 0)}: ${gbsStage(week)}` });
        r.push({ label: 'Severity now (teaching scale)', value: `${Math.round(stt.s * 100)}% of the worst point` });
      }
      r.push({ label: 'Fibres reaching the muscle (measured on the drawn fibres)', value: `${reach.length} of ${GBS_LANES} (${amp}% of the response size)` });
      r.push({ label: 'Conduction velocity (fastest fibre)', value: Number.isNaN(v) ? 'None: every fibre blocked' : `${v.toFixed(0)} m/s (healthy: 50 or more)` });
      r.push({ label: 'Distal latency', value: Number.isNaN(lat) ? 'No response' : `${lat.toFixed(1)} ms (healthy: about 3.5)` });
      r.push({ label: 'Spread of arrival times', value: reach.length > 1 ? `${Math.round(disp * 100)}% (slow and fast fibres arrive apart: temporal dispersion)` : '—' });
      r.push({ label: 'Bare stretches', value: `${nStripped} sleeves stripped` });
      if (type === 'aidp') r.push({ label: 'What the nerve study shows', value: 'Slow velocity, long latency, conduction block and dispersion; the response size can fall because fibres are blocked' });
      if (type === 'aman') r.push({ label: 'What the nerve study shows', value: 'Normal or near-normal velocity but a small response: fewer fibres conduct, because the axons are cut' });
      if (type !== 'normal') {
        r.push({ label: 'Also found', value: 'Reflexes lost or reduced; protein raised in the cerebrospinal fluid with a normal cell count; weakness more than numbness; the autonomic nerves may be affected (blood pressure, heart rate)' });
        r.push({ label: 'Physiotherapy', value: 'Watch the breathing (vital capacity falls as the weakness climbs) and teach breathing exercises and secretion clearance; keep joints moving and limbs positioned; prevent pressure sores and clots; build exercise gently and avoid over-fatigue, which can set strength back; support the return to walking' });
      }
      r.push({ label: 'Not shown', value: 'The blood-nerve barrier and the immune attack on the nerve (antibodies against gangliosides); the time course, the share of fibres hit and the speeds are teaching values' });
      out = r;
    };
    animateT = (t) => {
      if (t === undefined) return;
      const T = (t % 9);
      for (let l = 0; l < GBS_LANES; l++) placePulse(l, T * 1.6 - 0.5);
    };
  } else {
    // ---------------------------------------------------------------------------------------------------- pain
    const cordMat = lit(0xe2e8f0, 0.45);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.19, 28, 1, true), cordMat);
    cord.position.set(0.0, -0.01, 0);
    root.add(cord);
    // skin patch with the injury and the hypersensitive area
    const skin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.006, 40), lit(0xf1c9a5));
    skin.position.set(-0.19, -0.23, 0);
    const injury = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.009, 28), lit(0xdc2626));
    injury.position.copy(skin.position).add(V(0, 0.004, 0));
    const area = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.007, 40), lit(0xf59e0b, 0.5));
    area.position.copy(skin.position).add(V(0, 0.003, 0));
    const stim = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 10), basic(0x111827));
    root.add(skin, area, injury, stim);
    stim.renderOrder = 7;

    // fibres from skin to the cord: Aβ, Aδ, C
    const FIB: Record<string, { col: number; label: string; pts: THREE.Vector3[] }> = {
      touch: { col: 0x2563eb, label: 'Aβ fibre (touch, fast, myelinated)', pts: [V(-0.19, -0.222, 0.02), V(-0.15, -0.14, 0.02), V(-0.095, -0.075, 0.02), V(-0.03, -0.03, 0.0)] },
      pin: { col: 0xf59e0b, label: 'Aδ fibre (sharp first pain, thin myelin)', pts: [V(-0.19, -0.222, 0), V(-0.145, -0.145, 0), V(-0.09, -0.085, 0), V(-0.03, 0.015, 0)] },
      heat: { col: 0xdc2626, label: 'C fibre (slow burning pain, unmyelinated)', pts: [V(-0.19, -0.222, -0.02), V(-0.14, -0.15, -0.02), V(-0.085, -0.095, -0.02), V(-0.03, 0.03, 0.0)] },
    };
    const tubeAt = (pts: THREE.Vector3[], r: number, col: number, o = 1) => {
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 10, false);
      void o;
      return new THREE.Mesh(g, basic(col));
    };
    // the viewer keeps each material's opacity from when the model was built, so a tube is dimmed by its colour, not its opacity
    const tubeLevel = (m: THREE.Mesh, col: number, k: number) => (m.material as THREE.MeshBasicMaterial).color.set(0x0f1f2b).lerp(new THREE.Color(col), clamp(k, 0, 1));
    const fibMesh: Record<string, THREE.Mesh> = {};
    for (const [k, f] of Object.entries(FIB)) { fibMesh[k] = tubeAt(f.pts, 0.0035, f.col, 0.35); root.add(fibMesh[k]); }

    // dorsal horn neurons: wide dynamic range (deeper) and nociceptive-specific (surface)
    const wdr = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), lit(0x64748b));
    wdr.position.set(-0.025, -0.03, 0);
    const ns = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), lit(0x64748b));
    ns.position.set(-0.025, 0.03, 0);
    root.add(wdr, ns);

    // ascending path: cross the cord, climb to the thalamus then the cortex
    const UP = [V(-0.025, 0.03, 0), V(0.0, 0.034, 0), V(0.03, 0.03, 0), V(0.035, 0.08, 0), V(0.04, 0.15, 0), V(0.04, 0.2, 0), V(0.02, 0.26, 0), V(0.0, 0.31, 0)];
    const up = tubeAt(UP, 0.0045, 0x7c3aed, 0.45);
    const wUp = tubeAt([V(-0.025, -0.03, 0), V(0.0, -0.02, 0), V(0.03, 0.0, 0), V(0.032, 0.03, 0)], 0.0035, 0x7c3aed, 0.3);
    root.add(up, wUp);
    const thal = new THREE.Mesh(new THREE.SphereGeometry(0.024, 20, 14), lit(0x64748b));
    thal.position.set(0.04, 0.17, 0);
    const ctx = new THREE.Mesh(new THREE.SphereGeometry(0.04, 24, 16), lit(0x64748b));
    ctx.scale.set(1.5, 0.8, 0.8);
    ctx.position.set(0.0, 0.335, 0);
    const pag = new THREE.Mesh(new THREE.SphereGeometry(0.016, 18, 12), lit(0x16a34a));
    pag.position.set(-0.13, 0.17, 0);
    root.add(thal, ctx, pag);
    // descending control
    let down: THREE.Mesh | null = null;
    const downPts = [V(-0.13, 0.17, 0), V(-0.12, 0.09, 0), V(-0.075, 0.04, 0), V(-0.03, 0.04, 0.0)];
    const rebuildDown = (k: number) => {
      if (down) { root.remove(down); down.geometry.dispose(); }
      down = tubeAt(downPts, 0.0012 + 0.0075 * k, 0x16a34a);
      tubeLevel(down, 0x16a34a, 0.35 + 0.65 * k);
      root.add(down);
    };
    // impulses along the chosen fibre, up to the cortex
    const NP = 10;
    const pulse = Array.from({ length: NP }, () => new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), basic(0xfacc15)));
    for (const p of pulse) { p.renderOrder = 8; p.visible = false; root.add(p); }
    const pathFor = (stim_: string) => new THREE.CatmullRomCurve3([...FIB[stim_].pts, ...(stim_ === 'touch' ? [V(-0.025, -0.03, 0), V(0.032, 0.03, 0), V(0.04, 0.17, 0)] : UP.slice(0)), V(0.0, 0.33, 0)].filter((p, i, a) => i === 0 || p.distanceTo(a[i - 1]) > 1e-6));
    let curve = pathFor('pin');
    let shown = { n: 1, level: 0 };
    const glow = (m: THREE.Mesh, k: number, base = 0x64748b) => {
      const c = new THREE.Color(base).lerp(new THREE.Color(0xef4444), clamp(k, 0, 1));
      (m.material as THREE.MeshStandardMaterial).color.copy(c);
      (m.material as THREE.MeshStandardMaterial).emissive.set(new THREE.Color(0xef4444).multiplyScalar(clamp(k, 0, 1) * 0.55));
      m.scale.setScalar(1 + clamp(k, 0, 1) * 0.35);
    };

    // the train of impulses, frozen on the fibre (one dot for each repeated stimulus), when nothing is playing
    const placeStatic = () => {
      for (let i = 0; i < NP; i++) {
        const p = pulse[i];
        p.visible = i < shown.n;
        if (p.visible) {
          p.position.copy(curve.getPointAt(clamp(0.06 + 0.075 * i, 0, 1)));
          p.scale.setScalar(0.7 + 0.8 * clamp(shown.level * (0.5 + 0.5 * (i + 1) / shown.n), 0, 1));
        }
      }
    };
    update = () => {
      resetNames();
      const state = (str('state', 'normal') in PAIN_STATES ? str('state', 'normal') : 'normal') as PainState;
      const stimK = ['touch', 'pin', 'heat'].includes(str('stimulus', 'pin')) ? str('stimulus', 'pin') : 'pin';
      const site = str('site', 'injury') === 'beside' ? 'beside' : 'injury';
      const n = clamp(Math.round(num('repeats', 1)), 1, 10);
      const S = PAIN_STATES[state];
      const pain = painScore(state, stimK, site, n);
      const k = pain / 10;
      shown = { n, level: k };
      curve = pathFor(stimK);
      for (const [fk, m] of Object.entries(fibMesh)) tubeLevel(m, FIB[fk].col, fk === stimK ? 1 : 0.12);
      // the neurons glow with the response; touch lights the deeper (WDR) neuron, harmful stimuli the surface one
      const nsK = stimK === 'touch' ? (pain > 0 ? k : 0) : k;
      glow(ns, nsK);
      glow(wdr, stimK === 'touch' ? 0.5 + 0.5 * k : stimK === 'pin' ? 0.3 + 0.5 * k : 0.2 + 0.4 * k, 0x64748b);
      glow(thal, k * 0.9);
      glow(ctx, k);
      tubeLevel(up, 0x7c3aed, 0.3 + 0.7 * k);
      tubeLevel(wUp, 0x7c3aed, 0.2 + 0.6 * (stimK === 'touch' ? 0.8 : 0.4 * k));
      rebuildDown(S.inhib);
      // the skin: injury, and how far the hypersensitive area reaches
      const R = 0.022 * S.area * (state === 'peripheral' ? 1 : 1);
      area.scale.set(S.area, 1, S.area);
      area.visible = S.area > 1;
      stim.position.copy(skin.position).add(site === 'injury' ? V(0, 0.011, 0) : V(0.06, 0.008, 0.0));
      name(skin.position.clone().add(V(-0.11, 0.025, 0)), 'Skin');
      name(injury.position.clone().add(V(0, 0.03, 0.03)), 'Injury');
      if (area.visible) name(skin.position.clone().add(V(0.04, 0.03, -0.08)), 'Area that has become sensitive');
      name(stim.position.clone().add(V(0.05, 0.03, 0.02)), `Stimulus: ${stimK === 'touch' ? 'light touch' : stimK === 'pin' ? 'pinprick' : 'heat or sustained pressure'}`);
      name(FIB[stimK].pts[1].clone().add(V(-0.1, 0.0, 0.0)), FIB[stimK].label);
      name(V(-0.12, -0.035, 0), 'Wide dynamic range neuron (lamina V)');
      name(V(-0.12, 0.03, 0), 'Nociceptive-specific neuron (lamina I–II)');
      name(V(0.085, 0.07, 0), 'Spinothalamic tract (crosses the cord)');
      name(V(0.09, 0.17, 0), 'Thalamus');
      name(V(0.0, 0.385, 0), 'Somatosensory cortex and the pain network');
      name(V(-0.13, 0.205, 0), 'Midbrain and medulla: descending control');
      void R;
      const r: Readout[] = [];
      r.push({ label: 'State', value: S.label });
      r.push({ label: 'Stimulus / where', value: `${stimK === 'touch' ? 'Light touch' : stimK === 'pin' ? 'Pinprick' : 'Heat or sustained pressure'} ${site === 'injury' ? 'on the injury' : 'on normal-looking skin beside the injury'}${n > 1 ? `, ${n} times in a row` : ''}` });
      r.push({ label: 'Pain felt (teaching scale 0 to 10)', value: pain === 0 ? '0: felt as touch, no pain' : `${pain.toFixed(1)} of 10` });
      if (n > 1 && stimK !== 'touch') r.push({ label: 'Wind-up', value: `${n} repeated stimuli raise the response by ${Math.round(S.windup * (n - 1) * 100)}% (the dorsal horn adds each one to the last)` });
      if (stimK === 'touch' && pain > 0) r.push({ label: 'Allodynia', value: 'Pain from a stimulus that should not hurt: touch (Aβ) signals now reach the pain pathway' });
      if (state !== 'normal' && pain > 0 && stimK !== 'touch') r.push({ label: 'Hyperalgesia', value: `A pinprick or heat that hurts more than it should (healthy: ${(PAIN_STATES.normal.thr[stimK] ?? 0).toFixed(0)} of 10)` });
      r.push({ label: 'Hypersensitive area', value: S.area > 1 ? `About ${S.area} times the width of the injury: the sensitivity has spread beyond it (secondary hyperalgesia)` : 'The injury itself only' });
      r.push({ label: 'Descending control', value: S.inhib >= 0.7 ? 'Strong: the brainstem damps the signal in the dorsal horn (serotonin, noradrenaline, the body\'s own opioids)' : S.inhib >= 0.5 ? 'Reduced' : 'Weak: little damping of the signal' });
      r.push({ label: 'What is happening', value: S.note });
      if (state === 'central' || state === 'chronic') r.push({ label: 'Clues', value: 'Pain larger than the tissue injury explains, widespread or spreading pain, pain from light touch, sensitivity to light, sound and stress, poor sleep' });
      if (state !== 'normal') r.push({ label: 'Physiotherapy', value: 'Explain the pain (pain neuroscience education), graded activity and graded exposure rather than rest, exercise (which turns on the descending control), sleep and stress advice; treat the tissue too, but expect it not to be the whole story' });
      r.push({ label: 'Not shown', value: 'The glia and chemicals in the dorsal horn (NMDA receptors, substance P, BDNF) and the many brain areas of the pain network; the scores and sizes are teaching values' });
      out = r;
      placeStatic();
    };
    animateT = (t) => {
      if (t === undefined) { placeStatic(); return; }
      const n = Math.min(NP, shown.n);
      for (let i = 0; i < NP; i++) {
        const p = pulse[i];
        if (i >= n) { p.visible = false; continue; }
        const u = ((t * 0.42) - i * 0.1) % 1.4;
        const f = clamp(u, 0, 1);
        p.visible = u >= 0 && u <= 1.05;
        if (p.visible) {
          p.position.copy(curve.getPointAt(f));
          p.scale.setScalar(0.7 + 0.8 * clamp(shown.level * (0.5 + 0.5 * (i + 1) / n), 0, 1));
        }
      }
    };
  }

  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); animateT(undefined); },
    animate(t) { tAnim = t > 0 ? t : undefined; animateT(tAnim); },
    readouts: () => out,
  };
}
void cap;
