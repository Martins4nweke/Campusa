// Class quiz questions, made from the data the lecturer has already checked on the review sheet (muscle nerve
// supply, spinal levels and key sensory points, clinical lesions). Nothing here is invented: every answer is a
// field of that data, or one of the short clinical pictures below, which are written from the lesion cards
// (Last's Anatomy, 9th ed.). The right answer is never sent to students until the lecturer reveals it.

import { MUSCLE_FACTS, type MuscleFact } from './atlasFacts';
import { ROOT_EXAMS } from './atlasNeuro';

export type QuizTopic = 'nerves' | 'levels' | 'injuries' | 'spot' | 'mixed';
export type QuizLimb = 'upper-limb' | 'lower-limb';

export interface QuizQuestion {
  id: string;
  topic: Exclude<QuizTopic, 'mixed'>;
  prompt: string;
  options: string[];
  /** Index into options. */
  answer: number;
  explain: string;
  /** Phrase the 3D lab understands, shown while the question is open (only when hideName: the muscle lit up). */
  show?: string;
  /** Phrase shown in 3D at the reveal (the answer, with its caption). */
  reveal?: string;
  /** The 3D view must not name the structure until the reveal. */
  hideName?: boolean;
}

export const QUIZ_TOPICS: { id: QuizTopic; label: string; hint: string }[] = [
  { id: 'mixed', label: 'Mixed', hint: 'A bit of everything' },
  { id: 'spot', label: 'Spot the muscle', hint: 'A muscle is lit up in 3D: what is it?' },
  { id: 'nerves', label: 'Nerve supply', hint: 'Which nerve supplies this muscle?' },
  { id: 'levels', label: 'Spinal levels', hint: 'Key muscle and key sensory point of each level' },
  { id: 'injuries', label: 'Nerve injuries', hint: 'From the clinical picture to the nerve' },
];

type Rng = () => number;

function shuffle<T>(a: T[], rng: Rng): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Put the right answer among the wrong ones, in a random place. */
function build(id: string, topic: QuizQuestion['topic'], prompt: string, right: string, wrong: string[], explain: string, extra: Partial<QuizQuestion>, rng: Rng): QuizQuestion {
  const options = shuffle([right, ...wrong.slice(0, 3)], rng);
  return { id, topic, prompt, options, answer: options.indexOf(right), explain, ...extra };
}

// ---- Nerve supply: only muscles with one plain nerve, so the answer is not open to argument ----

const SIMPLE_NERVE = /^[A-Z][A-Za-z ()-]*nerve( \([A-Za-z ]+\))?$/;
const STOP = new Set(['nerve', 'branch', 'of', 'the', 'and', 'deep', 'superficial', 'to', 'cn', 'nerves']);
const nerveWords = (s: string) => new Set(s.toLowerCase().replace(/[()]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));
const overlaps = (a: string, b: string) => {
  const A = nerveWords(a);
  for (const w of nerveWords(b)) if (A.has(w)) return true;
  return false;
};
/** The answer text for a muscle's nerve: "Anterior interosseous nerve (median)" is shown as is. */
const simpleNerve = (f: MuscleFact) => (SIMPLE_NERVE.test(f.nerveText) ? f.nerveText : undefined);
const inLimb = (f: MuscleFact, limb?: QuizLimb) => (limb ? f.region === limb : f.region === 'upper-limb' || f.region === 'lower-limb');
const plain = (label: string) => label.replace(/\s*\(.*\)\s*$/, '');

function nerveSupply(rng: Rng, limb?: QuizLimb, skip?: Set<string>): QuizQuestion | undefined {
  const pool = MUSCLE_FACTS.filter((f) => inLimb(f, limb) && simpleNerve(f) && !skip?.has(`nerve:${f.id}`));
  if (!pool.length) return undefined;
  const f = pool[Math.floor(rng() * pool.length)];
  const right = simpleNerve(f)!;
  const others = [...new Set(MUSCLE_FACTS.filter((g) => g.region === f.region && simpleNerve(g)).map((g) => simpleNerve(g)!))].filter((n) => !overlaps(n, right));
  if (others.length < 3) return undefined;
  return build(`nerve:${f.id}`, 'nerves', `Which nerve supplies ${plain(f.label)}?`, right, shuffle(others, rng), `${plain(f.label)}: ${f.nerveText}; roots ${f.roots}.`, { reveal: `nerve to ${plain(f.label)}` }, rng);
}

// ---- Spot the muscle: lit up in 3D, no name shown ----

function spotMuscle(rng: Rng, limb?: QuizLimb, skip?: Set<string>): QuizQuestion | undefined {
  const pool = MUSCLE_FACTS.filter((f) => inLimb(f, limb) && !/ and |,/.test(plain(f.label)) && !skip?.has(`spot:${f.id}`));
  if (!pool.length) return undefined;
  const f = pool[Math.floor(rng() * pool.length)];
  const others = shuffle(
    MUSCLE_FACTS.filter((g) => g.region === f.region && g.id !== f.id && !/ and |,/.test(plain(g.label))).map((g) => plain(g.label)),
    rng
  ).filter((n, i, all) => n !== plain(f.label) && all.indexOf(n) === i);
  if (others.length < 3) return undefined;
  return build(`spot:${f.id}`, 'spot', 'Which muscle is lit up in the 3D view?', plain(f.label), others, `${plain(f.label)}: ${f.nerveText}; roots ${f.roots}.`, { show: plain(f.label), reveal: `nerve to ${plain(f.label)}`, hideName: true }, rng);
}

// ---- Spinal levels (ISNCSCI key muscle and key sensory point; Last's where it differs) ----

function levels(rng: Rng, limb?: QuizLimb, skip?: Set<string>): QuizQuestion | undefined {
  const region = limb ?? (rng() < 0.6 ? 'upper-limb' : 'lower-limb');
  const withMuscle = ROOT_EXAMS.filter((r) => r.region === region && r.keyMuscle);
  const withPoint = ROOT_EXAMS.filter((r) => r.region === region && r.keyPoint);
  const wantMuscle = rng() < 0.5;
  const pool = (wantMuscle ? withMuscle : withPoint).filter((r) => !skip?.has(`${wantMuscle ? 'level' : 'point'}:${r.level}`));
  if (pool.length < 1) return undefined;
  const r = pool[Math.floor(rng() * pool.length)];
  const last = r.lasts ? ` Last's Anatomy gives: ${r.lasts}.` : '';
  if (wantMuscle) {
    const wrong = shuffle(withMuscle.filter((x) => x.level !== r.level).map((x) => x.level), rng);
    return build(`level:${r.level}`, 'levels', `Which spinal level has ${r.keyMuscle} as its key muscle (ISNCSCI)?`, r.level, wrong, `${r.level}: ${r.keyMuscle}.${last}`, { reveal: `test ${r.level}` }, rng);
  }
  const wrong = shuffle(withPoint.filter((x) => x.level !== r.level).map((x) => x.keyPoint), rng);
  return build(`point:${r.level}`, 'levels', `Where is the key sensory point of ${r.level}?`, r.keyPoint, wrong, `${r.level}: ${r.keyPoint}.`, { reveal: `test ${r.level}` }, rng);
}

// ---- Nerve injuries: a clinical picture to the nerve. Pictures follow the lesion cards. ----

interface Picture { id: string; limb: QuizLimb; cue: string; nerve: string; show: string; why: string }
const PICTURES: Picture[] = [
  { id: 'radial', limb: 'upper-limb', cue: 'After a mid-shaft fracture of the humerus the patient cannot extend the wrist (wrist drop).', nerve: 'Radial nerve', show: 'wrist drop', why: 'The radial nerve lies in the radial groove; it supplies the wrist and finger extensors.' },
  { id: 'median', limb: 'upper-limb', cue: 'Night-time tingling in the hand, thenar wasting and weak thumb opposition.', nerve: 'Median nerve', show: 'carpal tunnel syndrome', why: 'Median nerve compression in the carpal tunnel.' },
  { id: 'ulnar', limb: 'upper-limb', cue: 'Claw of the ring and little fingers with a positive Froment sign.', nerve: 'Ulnar nerve', show: 'ulnar nerve at the wrist', why: 'The ulnar nerve supplies most small hand muscles, the adductor pollicis included.' },
  { id: 'axillary', limb: 'upper-limb', cue: 'After an anterior shoulder dislocation the shoulder is flat and abduction is weak beyond the first 15 degrees.', nerve: 'Axillary nerve', show: 'axillary nerve injury', why: 'The axillary nerve winds round the surgical neck of the humerus to supply deltoid and teres minor.' },
  { id: 'long-thoracic', limb: 'upper-limb', cue: 'The medial border of the scapula lifts off the chest wall when the patient pushes against a wall (winged scapula).', nerve: 'Long thoracic nerve', show: 'long thoracic nerve injury', why: 'The long thoracic nerve supplies serratus anterior.' },
  { id: 'suprascapular', limb: 'upper-limb', cue: 'Wasting above and below the spine of the scapula and a weak start to abduction.', nerve: 'Suprascapular nerve', show: 'suprascapular nerve injury', why: 'The suprascapular nerve supplies supraspinatus and infraspinatus.' },
  { id: 'musculocutaneous', limb: 'upper-limb', cue: 'Weak elbow flexion and supination with the elbow bent.', nerve: 'Musculocutaneous nerve', show: 'musculocutaneous nerve injury', why: 'The musculocutaneous nerve supplies biceps, brachialis and coracobrachialis.' },
  { id: 'pin', limb: 'upper-limb', cue: 'Finger drop without wrist drop; the wrist deviates radially on extension.', nerve: 'Posterior interosseous nerve', show: 'posterior interosseous nerve', why: 'It supplies the finger extensors but not extensor carpi radialis longus.' },
  { id: 'ain', limb: 'upper-limb', cue: 'The patient cannot make an "O" with the thumb and index finger.', nerve: 'Anterior interosseous nerve', show: 'anterior interosseous nerve', why: 'It supplies flexor pollicis longus and the lateral half of flexor digitorum profundus.' },
  { id: 'common-fibular', limb: 'lower-limb', cue: 'Foot drop with a high-stepping gait after a fracture of the neck of the fibula.', nerve: 'Common fibular (peroneal) nerve', show: 'foot drop', why: 'The common fibular nerve winds round the neck of the fibula and supplies the dorsiflexors and evertors.' },
  { id: 'superior-gluteal', limb: 'lower-limb', cue: 'Positive Trendelenburg sign after a misplaced injection in the upper buttock.', nerve: 'Superior gluteal nerve', show: 'superior gluteal nerve', why: 'It supplies gluteus medius and minimus, which hold the pelvis level in stance.' },
  { id: 'femoral', limb: 'lower-limb', cue: 'The knee gives way on the stairs and hip flexion is weak after pelvic surgery.', nerve: 'Femoral nerve', show: 'femoral nerve injury', why: 'The femoral nerve supplies quadriceps and iliacus.' },
  { id: 'obturator', limb: 'lower-limb', cue: 'Little trouble walking, but the affected leg cannot be crossed over the other when sitting.', nerve: 'Obturator nerve', show: 'obturator nerve injury', why: 'The obturator nerve supplies the adductors of the thigh.' },
  { id: 'tibial', limb: 'lower-limb', cue: 'The patient cannot stand on tiptoe or push off the ground.', nerve: 'Tibial nerve', show: 'tibial nerve injury', why: 'The tibial nerve supplies the calf muscles (plantar flexors).' },
  { id: 'lfcn', limb: 'lower-limb', cue: 'Pain and tingling on the outer thigh from a tight belt, with no weakness.', nerve: 'Lateral cutaneous nerve of the thigh', show: 'meralgia paraesthetica', why: 'It is purely sensory (meralgia paraesthetica).' },
];
const TRUNKS = ['Upper trunk (C5–C6)', 'Lower trunk (C8–T1)', 'Posterior cord', 'Lateral cord'];

function injuries(rng: Rng, limb?: QuizLimb, skip?: Set<string>): QuizQuestion | undefined {
  // Two plexus pictures (Erb, Klumpke) are asked against the trunks.
  if (limb !== 'lower-limb' && rng() < 0.18) {
    const erb = rng() < 0.5;
    const id = erb ? 'injury:erb' : 'injury:klumpke';
    if (!skip?.has(id)) {
      const right = erb ? TRUNKS[0] : TRUNKS[1];
      return build(
        id,
        'injuries',
        erb ? 'After a birth traction injury the arm hangs by the side, medially rotated, elbow extended and forearm pronated (waiter\'s tip). Where is the injury?' : 'After traction on an arm held above the head: claw hand, and a small pupil with ptosis on that side (Horner). Where is the injury?',
        right,
        TRUNKS.filter((t) => t !== right),
        erb ? 'Erb\'s palsy: upper trunk, C5–C6.' : 'Klumpke\'s palsy: lower trunk, C8–T1; T1 sympathetic fibres give the Horner sign.',
        { reveal: erb ? "Erb's palsy" : 'klumpke' },
        rng
      );
    }
  }
  const pool = PICTURES.filter((p) => (!limb || p.limb === limb) && !skip?.has(`injury:${p.id}`));
  if (!pool.length) return undefined;
  const p = pool[Math.floor(rng() * pool.length)];
  const wrong = shuffle(PICTURES.filter((q) => q.limb === p.limb && q.nerve !== p.nerve && !overlaps(q.nerve, p.nerve)).map((q) => q.nerve), rng);
  return build(`injury:${p.id}`, 'injuries', `${p.cue} Which nerve is injured?`, p.nerve, wrong, `${p.nerve}. ${p.why}`, { reveal: p.show }, rng);
}

/** One question. `skip` holds ids already asked (cleared by the caller when the pool runs out). */
export function makeQuestion(topic: QuizTopic, opts: { limb?: QuizLimb; skip?: Set<string>; rng?: Rng } = {}): QuizQuestion | undefined {
  const rng = opts.rng ?? Math.random;
  const order: Exclude<QuizTopic, 'mixed'>[] = topic === 'mixed' ? shuffle(['nerves', 'levels', 'injuries', 'spot'] as Exclude<QuizTopic, 'mixed'>[], rng) : [topic];
  for (const t of order) {
    const q = t === 'nerves' ? nerveSupply(rng, opts.limb, opts.skip) : t === 'levels' ? levels(rng, opts.limb, opts.skip) : t === 'injuries' ? injuries(rng, opts.limb, opts.skip) : spotMuscle(rng, opts.limb, opts.skip);
    if (q) return q;
  }
  return undefined;
}
