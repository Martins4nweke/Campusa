// Joint mobilisation on the real shoulder (kineJoint.ts ball builder with its capsule and ligaments):
//   mode 'maitland'  Maitland grades I to V as oscillations of an inferior glide of the humeral head, placed in the
//                    available joint play by where resistance is first felt (R1) and where the movement ends (L).
//   mode 'glide'     which way to glide for a stiff movement, from the convex-concave rule, with the capsule fibres
//                    lengthening as the head glides.
//   mode 'manage'    managing a shoulder whose roll and slide are out of balance (subacromial pain): the problem
//                    (slide lost: the head rides up), the rotator cuff holding the head down, the sleeper and cross-body
//                    stretches of the posterior capsule (its fibres measured), and a posterior glide.
// The amount of joint play (6 mm, 3 mm when stiff) and the grade bands are teaching values; the capsule and ligament
// length changes are measured on these bones.

import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { V, liveArrow, loadJoint, sm } from './kineJointParts';
import { loadLigaments } from './kineLigaments';
import { buildBall } from './kineJoint';

export type MobiliseMode = 'maitland' | 'glide' | 'manage';
const MANAGE: Record<string, { title: string; what: string; why: string }> = {
  ir90: { title: 'Examination: internal rotation at 90° of abduction', what: 'The arm abducted to 90° and turned inwards. A tight posterior capsule stops it early with a firm end-feel (often 20–30° less than the other side in throwers and swimmers)', why: 'The posterior capsule lengthens as the arm turns inwards (see the numbers); when it is tight it also pushes the head forwards and up' },
  problem: { title: 'The problem: the slide is lost', what: 'Abduction with the inferior slide lost (a tight posterior and inferior capsule, a weak or painful cuff)', why: 'The head rolls up without sliding down, rides towards the acromion and squeezes the cuff tendon and bursa' },
  cuff: { title: 'Strengthen the rotator cuff', what: 'Abduction with the cuff working: it presses the head into the glenoid and draws it down (external rotation and abduction exercises in a pain-free range)', why: 'The cuff provides the inferior slide that keeps the head centred under the acromion' },
  sleeper: { title: 'Sleeper stretch (posterior capsule)', what: 'Lying on the side, the shoulder at 90° of flexion, the forearm pressed down into internal rotation', why: 'Lengthens the posterior capsule, so the head is not pushed forwards and up when the arm moves' },
  crossbody: { title: 'Cross-body stretch (posterior capsule)', what: 'The arm at 90° of flexion is drawn across the body (horizontal adduction)', why: 'Lengthens the posterior capsule and posterior cuff' },
  glide: { title: 'Posterior glide of the humeral head (mobilisation)', what: 'The head glided backwards, parallel to the glenoid', why: 'Restores the backward slide that internal rotation and flexion need and is used to stretch the posterior capsule. On this model the straight capsule fibres change little: the capsule wrapping over the head is not modelled' },
};

/** Grade bands as fractions of the available play: r1 = where resistance is first felt (fraction of L). */
function band(grade: string, r1: number): [number, number] {
  switch (grade) {
    case 'I': return [0.02, 0.02 + 0.12 * r1];
    case 'II': return [0.1 * r1, 0.95 * r1];
    case 'III': return [0.45 * r1, 1];
    case 'IV': return [0.86, 1];
    default: return [0.97, 1.08]; // V: a small, quick thrust at and just beyond the limit
  }
}
const GRADE_TEXT: Record<string, { what: string; use: string }> = {
  I: { what: 'Small amplitude at the start of the range', use: 'Pain: very gentle, mainly for pain relief' },
  II: { what: 'Large amplitude within the free range, not reaching resistance', use: 'Pain: movement without stretching' },
  III: { what: 'Large amplitude from the free range into resistance, up to the limit', use: 'Stiffness (and pain with stiffness)' },
  IV: { what: 'Small amplitude at the limit, into resistance', use: 'Stiffness' },
  V: { what: 'A small, high-speed thrust at the end of the range (manipulation)', use: 'Only by trained clinicians, after screening for contraindications' },
};
const GLIDE_FOR: Record<string, { dir: string; why: string }> = {
  abduction: { dir: 'inferior', why: 'In abduction the convex head rolls up and slides down: glide it downwards (inferiorly)' },
  external: { dir: 'anterior', why: 'In external rotation the head rolls backwards and slides forwards: by the rule, glide it forwards (anteriorly)' },
  internal: { dir: 'posterior', why: 'In internal rotation the head rolls forwards and slides backwards: glide it backwards (posteriorly)' },
};

export async function buildMobilise(base: string, mode: MobiliseMode): Promise<BuiltAsset> {
  const [{ parts, info }, ligs] = await Promise.all([loadJoint(base, 'shoulder'), loadLigaments(base, 'shoulder')]);
  const ball = buildBall('shoulder', parts, info, ligs);
  let values: PlayValues = {};
  let out: Readout[] = [];
  let phase: number | undefined; // while playing: seconds
  const cuffA = liveArrow('cuff', '#dc2626', 0.03);
  ball.object.add(cuffA.object);

  function apply() {
    const stiff = values.stiff === true;
    const L = stiff ? 3 : 6; // mm of joint play available (teaching value)
    const r1 = stiff ? 0.15 : 0.45;
    const head: Readout[] = [];
    let glideMm = 0;
    let dir = 'inferior';
    if (mode === 'maitland') {
      const grade = ['I', 'II', 'III', 'IV', 'V'].includes(String(values.grade)) ? String(values.grade) : 'III';
      const [lo, hi] = band(grade, r1);
      let f: number;
      if (phase === undefined) f = hi;
      else if (grade === 'V') {
        const c = phase % 2.5; // hold at the limit, then one quick thrust
        f = c < 1.6 ? 0.97 : c < 1.75 ? 0.97 + (1.08 - 0.97) * sm(1.6, 1.75, c) : 1.08 - (1.08 - 0.97) * sm(1.75, 2.2, c);
      } else f = lo + (hi - lo) * (0.5 - 0.5 * Math.cos(phase * Math.PI * 2 * 1.2)); // about 1 to 2 per second
      glideMm = f * L;
      const res = f <= r1 ? 0 : Math.min(100, Math.round(100 * Math.pow((f - r1) / (1 - r1), 1.6)));
      head.push({ label: 'Grade', value: `${grade}: ${GRADE_TEXT[grade].what}` });
      head.push({ label: 'Used for', value: GRADE_TEXT[grade].use, tone: grade === 'V' ? 'warn' : undefined });
      head.push({ label: 'Oscillation', value: `${(lo * L).toFixed(1)} to ${(Math.min(hi, 1.08) * L).toFixed(1)} mm of inferior glide` });
      head.push({ label: 'Joint play available (L)', value: `${L} mm${stiff ? ' (stiff joint)' : ''}` });
      head.push({ label: 'First resistance (R1)', value: `at ${(r1 * L).toFixed(1)} mm` });
      head.push({ label: 'Resistance felt now', value: res === 0 ? 'None' : `${res}%`, tone: res > 80 ? 'warn' : undefined });
      const curve = Array.from({ length: 23 }, (_, i) => {
        const x = (i / 20) * 1.1;
        return [Math.round(x * L * 100) / 100, x <= r1 ? 0 : Math.min(100, Math.round(100 * Math.pow((Math.min(x, 1) - r1) / (1 - r1), 1.6)))] as [number, number];
      });
      head.push({
        label: 'Movement diagram', value: '',
        curve: {
          title: 'Movement diagram: resistance against the glide, with the grade', x: 'Inferior glide (mm)', y: 'Resistance (%)', xMin: 0, xMax: Math.round(L * 1.1 * 10) / 10, yMax: 100,
          series: [{ label: 'Resistance', color: '#0f766e', points: curve }, { label: `Grade ${grade}`, color: '#ea580c', points: [[lo * L, 6], [Math.min(hi, 1.08) * L, 6]] }],
          at: [Math.round(glideMm * 100) / 100, res], marks: [{ x: r1 * L, label: 'R1' }, { x: L, label: 'L' }],
        },
      });
    } else if (mode === 'manage') {
      const step = MANAGE[String(values.step)] ? String(values.step) : 'problem';
      const k = phase !== undefined ? sm(0, 1.8, phase % 5) * (1 - sm(2.8, 5, phase % 5)) : Math.min(1, Math.max(0, Number(values.amount ?? 100) / 100));
      const m = MANAGE[step];
      const hidden = values.hideAnswer === true;
      const base = { blendLast: false, slide: true, through: values.through !== false, fit: false, arrows: false, ligs: values.ligs !== false, ligLabels: false, capSides: true, ghostOn: false, glideDir: 'posterior', glideMm: 0, hideAnswer: hidden, stopNote: '' };
      if (step === 'problem' || step === 'cuff') {
        ball.setControls?.({ ...base, combo: '', motion: 'abduction', angle: 90 * k, slide: step === 'cuff', arrows: true });
      } else if (step === 'ir90') {
        const tight = values.tight !== false;
        ball.setControls?.({ ...base, combo: 'ir90', blendLast: true, blend: 100 * k * (tight ? 0.5 : 1), stopNote: tight && k > 0.95 ? 'A tight posterior capsule stops it here: firm end-feel' : '' });
      } else if (step === 'glide') {
        ball.setControls?.({ ...base, combo: '', motion: 'abduction', angle: 30, glideMm: 6 * k });
      } else {
        ball.setControls?.({ ...base, combo: step, blend: 100 * k });
      }
      cuffA.set(V(0.004, -0.004, 0), V(0.5, -1, 0), 'Rotator cuff: presses the head in and down', step === 'cuff' && !hidden && k > 0.1);
      head.push({ label: 'Step', value: m.title });
      head.push({ label: 'What is done', value: m.what });
      head.push({ label: 'Why', value: m.why });
      head.push({ label: 'Whole plan', value: 'Manage load; strengthen the cuff and scapular muscles; stretch the posterior capsule; mobilise the thoracic spine; correct the technique of the sport or task' });
      head.push({ label: 'Not shown on this model', value: 'Scapular muscles (see Scapular force couple) and thoracic spine extension, which tilts the scapula back and opens the space under the acromion' });
      out = [...head, ...(ball.readouts?.() ?? []).filter((r) => /acromion|Centre of the head|capsule|Position now|Abduction|Slide/.test(r.label))];
      return;
    } else {
      const move = (['abduction', 'external', 'internal'].includes(String(values.move)) ? String(values.move) : 'abduction');
      const g = GLIDE_FOR[move];
      dir = g.dir;
      glideMm = (phase !== undefined ? sm(0, 1.5, phase % 4) * (1 - sm(2.2, 4, phase % 4)) : Math.min(1, Math.max(0, Number(values.amount ?? 100) / 100))) * L;
      head.push({ label: 'Stiff movement', value: move === 'abduction' ? 'Abduction' : move === 'external' ? 'External rotation' : 'Internal rotation' });
      head.push({ label: 'Glide of the humeral head', value: `${dir} (${glideMm.toFixed(1)} mm)` });
      head.push({ label: 'Why', value: g.why });
      if (move === 'external') head.push({ label: 'Note', value: 'A trial in adhesive capsulitis found a posterior glide gained more external rotation than an anterior glide: the rule is a starting point, not a law', tone: 'warn' });
      head.push({ label: 'Treatment plane', value: 'Parallel to the glenoid surface; the head is first pulled gently away (grade I distraction)' });
    }
    ball.setControls?.({
      motion: 'abduction', angle: mode === 'maitland' ? 40 : 30, slide: true, through: values.through !== false, fit: false, combo: '', arrows: false,
      ligs: values.ligs !== false, ligLabels: true, ghostOn: false, glideDir: dir, glideMm, hideAnswer: values.hideAnswer === true,
    });
    out = head;
  }

  return {
    object: ball.object,
    labels: [...(ball.labels ?? []), cuffA.object],
    setControls(v) {
      values = { ...values, ...v };
      phase = undefined;
      apply();
    },
    animate(t) {
      phase = t <= 0 ? undefined : t;
      apply();
    },
    readouts: () => (mode === 'manage' ? out : [...out, ...(ball.readouts?.() ?? []).filter((r) => /ligament|Capsule/.test(r.label))]),
  };
}
