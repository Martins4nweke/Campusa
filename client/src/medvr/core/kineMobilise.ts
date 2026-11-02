// Joint mobilisation on the real shoulder (kineJoint.ts ball builder with its capsule and ligaments):
//   mode 'maitland'  Maitland grades I to V as oscillations of an inferior glide of the humeral head, placed in the
//                    available joint play by where resistance is first felt (R1) and where the movement ends (L).
//   mode 'glide'     which way to glide for a stiff movement, from the convex-concave rule, with the capsule fibres
//                    lengthening as the head glides.
// The amount of joint play (6 mm, 3 mm when stiff) and the grade bands are teaching values; the capsule and ligament
// length changes are measured on these bones.

import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { loadJoint, sm } from './kineJointParts';
import { loadLigaments } from './kineLigaments';
import { buildBall } from './kineJoint';

export type MobiliseMode = 'maitland' | 'glide';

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
    labels: ball.labels,
    setControls(v) {
      values = { ...values, ...v };
      phase = undefined;
      apply();
    },
    animate(t) {
      phase = t <= 0 ? undefined : t;
      apply();
    },
    readouts: () => [...out, ...(ball.readouts?.() ?? []).filter((r) => /ligament|Capsule/.test(r.label))],
  };
}
