// The shoulder, hip and knee together in one view, one shown at a time (a choice in the controls), for concepts
// that compare joints: close- and loose-packed positions, and capsular and non-capsular patterns.
// Each joint is turned and scaled so that its usual view faces the same camera. The bones, the fitted surfaces and
// the ligament fibres are the same as in the single-joint views (kineJoint.ts, kineKnee.ts).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { loadJoint, sm, type JointKey } from './kineJointParts';
import { loadLigaments } from './kineLigaments';
import { buildBall } from './kineJoint';
import { buildKnee } from './kineKnee';

export type SetMode = 'packed' | 'capsular';

/** Each joint's usual view (camera and target in the joint's frame). The set view looks from +Z at the origin. */
const VIEWS: Record<JointKey, { position: [number, number, number]; target: [number, number, number] }> = {
  shoulder: { position: [0.16, 0.01, 0.41], target: [0.0, -0.045, 0] },
  hip: { position: [-0.24, 0.02, 0.42], target: [0.0, -0.08, 0] },
  knee: { position: [-0.5, -0.02, 0.17], target: [0, -0.06, 0.03] },
};
const SET_DISTANCE = 0.42;

// ---------- packed positions ----------
const PACKED_WORDS: Record<string, { loose: string; close: string }> = {
  shoulder: {
    loose: 'About 55° of abduction in the plane of the scapula, neutral rotation',
    close: 'Abduction with full external rotation',
  },
  hip: {
    loose: 'About 30° of flexion, 30° of abduction and slight external rotation',
    close: 'Full extension with slight abduction and internal rotation',
  },
  knee: {
    loose: 'About 25° of flexion',
    close: 'Full extension with the tibia turned outwards (screw-home)',
  },
};

// ---------- capsular patterns ----------
type Move = 'flexion' | 'extension' | 'abduction' | 'internal' | 'external';
const MOVE_WORDS: Record<Move, string> = { flexion: 'Flexion', extension: 'Extension', abduction: 'Abduction', internal: 'Internal rotation', external: 'External rotation' };
/** Normal ranges for these models (shoulder: glenohumeral only, the scapula held still). */
const NORMAL: Record<JointKey, Partial<Record<Move, number>>> = {
  shoulder: { flexion: 120, extension: 45, abduction: 120, internal: 70, external: 70 },
  hip: { flexion: 120, extension: 20, abduction: 45, internal: 40, external: 45 },
  knee: { flexion: 135, extension: 0 },
};
/** Share of each range lost at the most severe stage of the capsular pattern (teaching proportions). */
const CAPSULAR: Record<JointKey, Partial<Record<Move, number>>> = {
  shoulder: { external: 0.8, abduction: 0.55, internal: 0.3, flexion: 0.35, extension: 0.15 },
  hip: { internal: 0.7, flexion: 0.6, abduction: 0.55, extension: 0.25, external: 0.05 },
  knee: { flexion: 0.6 },
};
const CAPSULAR_ORDER: Record<JointKey, string> = {
  shoulder: 'External rotation most, then abduction, then internal rotation',
  hip: 'Flexion, abduction and internal rotation most (some texts put internal rotation first); extension a little; external rotation little or none',
  knee: 'Flexion much more than extension',
};
/** One movement limited out of proportion (non-capsular), with an example. */
const NONCAPSULAR: Record<JointKey, { move: Move; loss: number; example: string }> = {
  shoulder: { move: 'abduction', loss: 0.5, example: 'Abduction alone limited and painful, e.g. acute subacromial bursitis (outside the joint)' },
  hip: { move: 'flexion', loss: 0.45, example: 'Flexion alone limited, e.g. a loose body or a lesion outside the joint' },
  knee: { move: 'extension', loss: 15, example: 'Extension alone blocked with a springy end-feel, e.g. a displaced meniscal tear' },
};
/** For the ball joints: the builder's motion and the sign of each movement. */
const BALL_MOVE: Record<Move, { motion: string; sign: number }> = {
  flexion: { motion: 'flexion', sign: 1 },
  extension: { motion: 'flexion', sign: -1 },
  abduction: { motion: 'abduction', sign: 1 },
  internal: { motion: 'rotation', sign: 1 },
  external: { motion: 'rotation', sign: -1 },
};

export async function buildJointSet(base: string, mode: SetMode): Promise<BuiltAsset> {
  const keys: JointKey[] = ['shoulder', 'hip', 'knee'];
  const loaded = await Promise.all(keys.map(async (k) => {
    const [{ parts, info }, ligs] = await Promise.all([loadJoint(base, k), loadLigaments(base, k)]);
    return k === 'knee' ? buildKnee(parts, info, ligs) : buildBall(k, parts, info, ligs);
  }));
  const root = new THREE.Group();
  const assets = {} as Record<JointKey, BuiltAsset>;
  const holders = {} as Record<JointKey, THREE.Group>;
  keys.forEach((k, i) => {
    const v = VIEWS[k];
    const d = new THREE.Vector3(...v.position).sub(new THREE.Vector3(...v.target));
    const yaw = Math.atan2(d.x, d.z);
    const holder = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(loaded[i].object);
    inner.position.set(-v.target[0], -v.target[1], -v.target[2]);
    holder.add(inner);
    holder.rotation.y = -yaw;
    holder.scale.setScalar(SET_DISTANCE / d.length());
    root.add(holder);
    assets[k] = loaded[i];
    holders[k] = holder;
  });

  let values: PlayValues = {};
  let out: Readout[] = [];
  const active = () => (keys.includes(values.joint as JointKey) ? (values.joint as JointKey) : 'shoulder');

  function apply(v: PlayValues) {
    const j = active();
    for (const k of keys) holders[k].visible = k === j;
    const a = assets[j];
    const hide = v.hideAnswer === true;
    const head: Readout[] = [];
    if (mode === 'packed') {
      const pos = v.pos === 'loose' ? 'loose' : 'close';
      const blend = Math.min(100, Math.max(0, Number(v.blend ?? 100)));
      const common = { ligs: v.ligs !== false, through: v.through !== false, hideAnswer: hide, ligLabels: true };
      if (j === 'knee') {
        // from 45 degrees (sitting) into the position
        const end = pos === 'loose' ? 25 : 0;
        const angle = 45 + (end - 45) * (blend / 100);
        a.setControls?.({ ...common, capsule: true, mover: 'tibia', angle, slide: true, screw: true, patella: false, test: 'none', feel: 'none', arrows: false, marks: false });
      } else {
        a.setControls?.({ ...common, combo: pos, blend, motion: 'abduction', angle: 0, slide: true, fit: false, arrows: false });
      }
      head.push({ label: pos === 'close' ? 'Close-packed position' : 'Loose-packed position', value: PACKED_WORDS[j][pos] });
      head.push({ label: 'Moved into it', value: `${Math.round(blend)}%` });
      head.push(pos === 'close'
        ? { label: 'In this position', value: 'Surfaces most congruent; capsule and main ligaments taut; least joint play; the joint is most stable', tone: 'ok' }
        : { label: 'In this position', value: 'Surfaces least congruent; capsule slack; most joint play; used for resting a swollen joint and for early joint mobilisation' });
      if (pos === 'close') head.push({ label: 'Clinical note', value: 'Injuries in this position strain the taut ligaments; avoid it for mobilisation and for immobilising an injured joint' });
    } else {
      const pattern = String(v.pattern || 'capsular');
      const sev = Math.min(100, Math.max(0, Number(v.severity ?? 60))) / 100;
      const move = (String(v.move || 'external') as Move);
      const effort = Math.min(100, Math.max(0, Number(v.effort ?? 100))) / 100;
      const avail = (m: Move) => {
        const n = NORMAL[j][m];
        if (n === undefined) return undefined;
        if (pattern === 'normal') return n;
        if (pattern === 'non-capsular') {
          const nc = NONCAPSULAR[j];
          if (nc.move !== m) return n;
          return j === 'knee' && m === 'extension' ? n + nc.loss * sev : n * (1 - nc.loss * sev);
        }
        if (j === 'knee' && m === 'extension') return 10 * sev; // a loss of extension: the knee stops short of straight
        return n * (1 - (CAPSULAR[j][m] ?? 0) * sev);
      };
      const n = NORMAL[j][move];
      const ok = n !== undefined;
      const av = avail(move);
      if (j === 'knee') {
        const ext = move === 'extension';
        const angle = !ok ? 0 : ext ? 45 - (45 - (av ?? 0)) * effort : Math.min((n as number) * effort, av ?? 0);
        a.setControls?.({ mover: 'tibia', angle, slide: true, screw: false, ligs: false, patella: false, through: v.through !== false, test: 'none', feel: 'none', arrows: false, marks: false, hideAnswer: hide, ghostOn: ok && pattern !== 'normal', ghostAngle: ext ? 0 : n ?? 0 });
      } else {
        const bm = BALL_MOVE[move];
        const want = ok ? (n as number) * effort : 0;
        const angle = Math.min(want, av ?? 0) * bm.sign;
        const stopped = ok && pattern !== 'normal' && want >= (av ?? 0) - 0.5 && (av ?? 0) < (n as number) - 0.5;
        a.setControls?.({ motion: bm.motion, angle, slide: true, through: v.through !== false, fit: false, ligs: false, arrows: false, hideAnswer: hide, combo: '', ghostOn: ok && pattern !== 'normal', ghostAngle: (n ?? 0) * bm.sign, stopNote: stopped ? 'Movement stops here' : '' });
      }
      head.push({ label: 'Joint', value: j === 'shoulder' ? 'Shoulder (glenohumeral; the scapula held still)' : j === 'hip' ? 'Hip' : 'Knee' });
      head.push({ label: 'Pattern', value: pattern === 'normal' ? 'Normal ranges' : pattern === 'capsular' ? `Capsular pattern (${Math.round(sev * 100)}% severity)` : `Non-capsular pattern (${Math.round(sev * 100)}% severity)`, tone: pattern === 'normal' ? 'ok' : 'warn' });
      if (!ok) head.push({ label: MOVE_WORDS[move], value: 'Not a movement of this joint in this model', tone: 'warn' });
      for (const m of Object.keys(NORMAL[j]) as Move[]) {
        const nn = NORMAL[j][m] as number;
        const aa = avail(m) as number;
        if (j === 'knee' && m === 'extension') {
          head.push({ label: `${MOVE_WORDS[m]}${m === move ? ' (shown)' : ''}`, value: aa < 0.5 ? 'Full (straight)' : `Stops ${Math.round(aa)}° short of straight`, tone: aa >= 0.5 ? 'warn' : undefined });
          continue;
        }
        const lost = nn > 0 ? 1 - aa / nn : 0;
        head.push({ label: `${MOVE_WORDS[m]}${m === move ? ' (shown)' : ''}`, value: `${Math.round(aa)}° of ${nn}°${lost > 0.02 ? ` (−${Math.round(lost * 100)}%)` : ''}`, tone: lost > 0.4 ? 'bad' : lost > 0.1 ? 'warn' : undefined });
      }
      if (pattern === 'capsular') head.push({ label: 'Order of limitation', value: CAPSULAR_ORDER[j] });
      if (pattern === 'capsular') head.push({ label: 'Meaning', value: `The whole capsule is involved, e.g. ${j === 'shoulder' ? 'adhesive capsulitis (frozen shoulder) or arthritis' : 'osteoarthritis or inflammatory arthritis'}` });
      if (pattern === 'non-capsular') head.push({ label: 'Meaning', value: NONCAPSULAR[j].example });
      if (pattern !== 'normal') head.push({ label: 'Faint bone', value: 'Where the movement would end in a normal joint' });
    }
    out = head;
  }

  return {
    object: root,
    labels: keys.flatMap((k) => assets[k].labels ?? []),
    setControls(v) {
      values = { ...values, ...v };
      apply(values);
    },
    animate(t) {
      if (t <= 0) return apply(values);
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      apply(mode === 'packed' ? { ...values, blend: k * 100 } : { ...values, effort: k * 100 });
    },
    // packed positions: the joint's own numbers follow (the ligament lengths, the knee's locking state)
    readouts: () => [...out, ...(mode === 'packed' ? (assets[active()].readouts?.() ?? []).filter((r) => !/^Position now|^The same turn|^Bone that moves/.test(r.label)) : [])],
  };
}
