// Muscle tone on real bones (stage 62): the examiner moves the right elbow passively from full flexion to full
// extension and back, on the Z-Anatomy elbow (kineElbowRig.ts), and feels the resistance.
//   normal       a little resistance from the tissues, rising at the end of range.
//   spastic      velocity-dependent: the faster the stretch of the elbow flexors, the earlier the stretch reflex
//                "catches" (R1); after the catch the resistance can give way (clasp-knife). Graded by the Modified
//                Ashworth Scale; R1 at a fast stretch and R2 (the full passive range at a slow stretch) as in the
//                Modified Tardieu Scale. The threshold speed and size of the reflex for each grade are teaching
//                values.
//   rigid        lead-pipe: an even resistance through the range, in both directions, at any speed; cogwheel: the
//                same with a ratchety give at about 5 per second (tremor riding on the rigidity).
//   hypotonic    less resistance than normal; the joint can be pushed a little past its usual end of range.
// The forearm's weight is taken as supported by the examiner (not counted). Sources: Lance 1980; Bohannon and Smith
// 1987; Boyd and Graham 1999; Kandel et al. 2021; O'Sullivan et al. 2019.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { V, forceArrow, loadJoint, tag } from './kineJointParts';
import { elbowRig } from './kineElbowRig';
import { elbowMarks } from './kineElbowMarks';
import { muscleBand } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x: number) => x - Math.floor(x);

// Modified Ashworth grade: threshold speed (°/s), reflex gain (N·m per °/s above it), catch shift (°), what is left
// after the catch (share of the peak), range limit (° of flexion the elbow cannot straighten past)
const MAS: Record<string, { th: number; k: number; shift: number; keep: number; stop: number; text: string }> = {
  '1': { th: 160, k: 0.012, shift: 0, keep: 0, stop: 0, text: '1: a catch and release, or a little resistance at the end of the range' },
  '1+': { th: 120, k: 0.02, shift: 25, keep: 0.25, stop: 0, text: '1+: a catch, then a little resistance through less than half the range' },
  '2': { th: 80, k: 0.03, shift: 50, keep: 0.6, stop: 0, text: '2: more resistance through most of the range, but the part moves easily' },
  '3': { th: 45, k: 0.045, shift: 75, keep: 0.85, stop: 0, text: '3: considerable resistance; passive movement is difficult' },
  '4': { th: 20, k: 0.06, shift: 95, keep: 1, stop: 70, text: '4: the part is rigid (here held in flexion)' },
};
const TONE_NAME: Record<string, string> = {
  normal: 'Normal tone', spastic: 'Spasticity', rigid: 'Rigidity: lead-pipe', cogwheel: 'Rigidity: cogwheel', hypo: 'Hypotonia (low tone)',
};
const FLEX0 = 140;

export async function buildTone(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  const { parts, info } = await loadJoint(base, 'elbow');
  const arm = new THREE.Group(), forearm = new THREE.Group();
  forearm.matrixAutoUpdate = false;
  arm.add(forearm);
  add(arm);
  for (const [name, m] of parts) (name === 'humerus' ? arm : forearm).add(m);
  const rig = elbowRig(parts, info);
  const marks = elbowMarks(rig, info);
  add(...marks.objects);
  labels.push(...marks.labels);
  const bic = muscleBand('#b91c1c', 0.008), tri = muscleBand('#9f1239', 0.008);
  for (const b of [bic, tri]) { add(b.object, b.label); labels.push(b.label); }
  const push = forceArrow('#0f766e', 0.0022), res = forceArrow('#dc2626', 0.0022);
  for (const a of [push, res]) { add(a.object, a.label); labels.push(a.label); }
  const catchTag = tag('#dc2626'), noteTag = tag('#334155'), wristTag = tag('#64748b', 'name');
  for (const t of [catchTag, noteTag, wristTag]) { add(t.object); labels.push(t.object); }

  let values: PlayValues = { tone: 'spastic', mas: '2', speed: 200, pos: 0, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const num = (k: string, d: number) => { const x = Number(values[k]); return Number.isFinite(x) ? x : d; };

  /** Resistance (N·m) to the examiner at flexion θ, moving at ω °/s (+ straightening the elbow, stretching the flexors). */
  function resist(tone: string, g: (typeof MAS)[string], th: number, w: number, tReal: number) {
    const ext = w > 0;
    const endExt = 0.25 * Math.exp((4 - th) / 6) + (ext ? 0 : 0); // tissues tighten at full extension
    const endFlex = 0.2 * Math.exp((th - 140) / 6);
    let passive = 0.35 + endExt + endFlex + 0.0015 * Math.abs(w);
    let reflex = 0, catchAt: number | undefined;
    if (tone === 'hypo') passive = 0.12 + 0.3 * Math.exp((-8 - th) / 5) + 0.05 * Math.exp((th - 140) / 6);
    if (tone === 'spastic' && ext) {
      const over = Math.max(0, w - g.th);
      if (over > 0) {
        catchAt = clamp(30 + 0.12 * over + 0.7 * g.shift, 10, FLEX0 - 5);
        const peak = g.k * over + 0.5;
        const into = catchAt - th; // degrees past the catch
        if (into > 0) reflex = peak * (into < 8 ? into / 8 : g.keep + (1 - g.keep) * Math.exp(-(into - 8) / 14));
      }
    }
    if (tone === 'rigid' || tone === 'cogwheel') {
      const kr = 2.2;
      reflex = tone === 'rigid' ? kr : kr * (0.55 + 0.75 * Math.max(0, Math.sin(2 * Math.PI * 5 * tReal)) ** 2);
    }
    return { total: passive + reflex, passive, reflex, catchAt };
  }

  function update() {
    marks.hide();
    for (const a of [push, res]) a.set(V(), V(), '', false);
    for (const t of [catchTag, noteTag]) t.set(V(), '', false);
    const show = values.hideAnswer !== true;
    const tone = TONE_NAME[String(values.tone)] ? String(values.tone) : 'normal';
    const g = MAS[String(values.mas)] ?? MAS['2'];
    const speed = clamp(num('speed', 200), 10, 400);
    const minFlex = tone === 'hypo' ? -10 : tone === 'spastic' && g.stop ? g.stop : 0;
    // the movement: straighten (0-45%), hold, bend back (55-100%)
    const u = anim !== undefined ? anim : clamp(num('pos', 0), 0, 100) / 100;
    const goingOut = u < 0.5;
    const sOut = sm(0, 0.45, u), sBack = sm(0.55, 1, u);
    const th = goingOut ? FLEX0 - (FLEX0 - minFlex) * sOut : minFlex + (FLEX0 - minFlex) * sBack;
    const moving = (u > 0.0 && u < 0.45) || (u > 0.55 && u < 1);
    const w = moving ? (goingOut ? speed : -speed) : 0;
    const tReal = goingOut ? (FLEX0 - th) / speed : (th - minFlex) / speed;
    const R = resist(tone, g, th, w, tReal);
    const s = rig.solve(th, 0, 70, 'biceps', { g: rig.flexAx.clone() });
    forearm.matrix.copy(s.mF);
    forearm.matrixWorldNeedsUpdate = true;
    marks.update(s, { muscle: 'biceps', show: true, noBand: true });
    // the examiner's hand at the wrist pushes the way the elbow moves; the resistance points the other way
    const lever = s.w.length();
    const dir = s.fhat.clone().cross(rig.flexAx).normalize(); // toward extension
    const sgn = goingOut ? 1 : -1;
    const F = R.total / lever;
    const L = (n: number) => 0.03 + 0.08 * Math.sqrt(Math.min(n, 120) / 60);
    const at = s.fhat.clone().multiplyScalar(lever);
    wristTag.set(at, 'Wrist: the examiner holds the forearm here', true);
    if (moving) {
      push.set(at.clone().addScaledVector(dir, -sgn * L(F)), dir.clone().multiplyScalar(sgn * L(F)), show ? `Examiner's hand moves the forearm: ${F.toFixed(0)} N needed` : "Examiner's hand moves the forearm", true);
      if (R.reflex > 0.05) res.set(s.ins.clone().addScaledVector(s.u, 0.01), s.u.clone().multiplyScalar(0.025 + 0.02 * Math.min(1, R.reflex / 3)), tone === 'spastic' ? 'Stretch reflex: the flexors contract and resist' : 'Flexors and extensors both active (they resist both ways)', true);
    }
    // muscle bands: red when active
    const actB = tone === 'spastic' ? Math.min(1, R.reflex / 3) : tone === 'rigid' || tone === 'cogwheel' ? 0.6 : 0;
    const actT = tone === 'rigid' || tone === 'cogwheel' ? 0.6 : 0;
    const top = s.ins.clone().addScaledVector(s.u, 0.15);
    bic.set(s.ins, top, actB > 0.05 && show ? 'Biceps brachii (elbow flexor): contracting, to its origin at the shoulder (off the model)' : 'Biceps brachii (elbow flexor), to its origin at the shoulder (off the model)', true, 0.85);
    const tIns = rig.triIns.clone().applyMatrix4(s.mF);
    tri.set(tIns, rig.triOrig.clone().multiplyScalar(0.5).add(tIns.clone().multiplyScalar(0.5)), actT > 0.05 && show ? 'Triceps brachii (elbow extensor): contracting' : 'Triceps brachii (elbow extensor)', true, 0.7);
    (bic.object.material as THREE.MeshStandardMaterial).opacity = 0.3 + 0.6 * actB;
    (tri.object.material as THREE.MeshStandardMaterial).opacity = 0.3 + 0.6 * actT;
    if (tone === 'spastic' && R.catchAt !== undefined && goingOut && th <= R.catchAt && show) catchTag.set(at.clone().add(V(0, 0.03, 0)), `Catch at ${Math.round(R.catchAt)}° of flexion (R1)`, true);
    if (tone === 'spastic' && g.stop && th <= g.stop + 0.5 && show) noteTag.set(V(0.02, -0.06, 0.06), `The elbow will not straighten past ${g.stop}°`, true);
    if (tone === 'hypo' && th < 0 && show) noteTag.set(V(0.02, -0.06, 0.06), `Pushed past straight: ${Math.round(-th)}° of hyperextension`, true);
    if (tone === 'cogwheel' && moving && show) noteTag.set(V(0.02, -0.06, 0.06), 'Ratchet-like give, about 5 times a second', true);

    // curves: resistance against the angle while straightening, at this speed and at a slow speed
    const curve = (wv: number) => {
      const pts: [number, number][] = [];
      for (let a = FLEX0; a >= minFlex; a -= 2) pts.push([a, resist(tone, g, a, wv, (FLEX0 - a) / wv).total]);
      return pts;
    };
    const fast = curve(speed), slow = curve(20);
    const r: Readout[] = [];
    r.push({ label: 'Tone', value: TONE_NAME[tone] });
    if (tone === 'spastic') r.push({ label: 'Modified Ashworth grade', value: g.text });
    r.push({ label: 'Examiner\'s speed', value: `${Math.round(speed)}°/s (${speed >= 150 ? 'fast' : speed >= 60 ? 'moderate' : 'slow'}); shown slowed down` });
    r.push({ label: 'Elbow flexion now', value: `${Math.round(th)}°, ${moving ? (goingOut ? 'straightening' : 'bending') : 'held'}` });
    r.push({ label: 'Resistance the examiner feels now', value: show ? `${R.total.toFixed(1)} N·m (${F.toFixed(0)} N at the wrist)` : 'Reveal to see', bar: show ? { share: clamp(R.total / 5, 0, 1), color: '#dc2626' } : undefined });
    if (tone === 'spastic') {
      const R1 = resist('spastic', g, 0, 300, 0).catchAt;
      r.push({ label: 'Modified Tardieu: R1 (catch at a fast stretch) and R2 (range at a slow stretch)', value: show ? `R1 ${R1 !== undefined ? Math.round(R1) + '° of flexion' : 'no catch'}; R2 ${g.stop ? g.stop + '° (the elbow stops there)' : 'the full range (to 0°)'}; the gap of ${R1 !== undefined ? Math.round(R1 - (g.stop || 0)) : 0}° is the part the reflex causes` : 'Reveal to see' });
      r.push({ label: 'Faster stretch', value: 'Lowers the speed needed and moves the catch earlier: spasticity depends on velocity' });
    }
    r.push({ label: 'Resistance through the range', value: `${Math.round(th)}°`, curve: { title: 'Resistance while the examiner straightens the elbow: at this speed and at a slow 20°/s', x: 'Elbow flexion (°)', y: 'Resistance (N·m)', xMin: Math.min(0, minFlex), xMax: FLEX0, yMin: 0, yMax: 6,
      series: [{ label: `At ${Math.round(speed)}°/s`, color: '#dc2626', points: fast }, { label: 'At 20°/s', color: '#2563eb', points: slow }], at: goingOut && moving ? [th, R.total] : undefined } });
    const where: Record<string, string> = {
      normal: 'A little resistance from the muscles and tissues, the same at any speed',
      spastic: 'Upper motor neuron lesion (e.g. stroke, spinal cord injury, cerebral palsy, multiple sclerosis): overactive stretch reflexes; often the clasp-knife: a catch, then a give',
      rigid: 'Basal ganglia (e.g. Parkinson\'s disease): even resistance through the whole range, both ways, whatever the speed',
      cogwheel: 'Basal ganglia (e.g. Parkinson\'s disease): rigidity with a tremor riding on it, felt as a ratchet',
      hypo: 'Cerebellar disease, a lower motor neuron lesion, or early after a stroke or spinal cord injury: floppy, the joint goes past its usual end of range',
    };
    r.push({ label: 'What it points to', value: where[tone] });
    if (tone === 'rigid' || tone === 'cogwheel') r.push({ label: 'Speed', value: 'Rigidity does not change with the speed of the stretch (spasticity does)' });
    r.push({ label: 'As drawn', value: 'The forearm\'s weight is held by the examiner and not counted; the sizes of the resistance are teaching values' });
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      anim = undefined;
      update();
    },
    animate(t) {
      anim = t > 0 ? fract(t / 6) : undefined;
      update();
    },
    readouts: () => out,
  };
}
