// Neurological examination by root level: the ISNCSCI key sensory point and key muscles (myotome) of each level,
// with the reflex and Last's Anatomy's own key muscle where it differs (Last's 9th ed., p. 27-29). "Test C6" shows
// the C6 dermatome, its key sensory point and its key muscles together.

export interface RootExam {
  level: string;
  /** Atlas region where this level is examined. */
  region: 'upper-limb' | 'lower-limb' | 'head-neck' | 'thorax' | 'abdomen' | 'pelvis';
  keyPoint: string;
  /** ISNCSCI key muscles (movement), with the muscle-fact ids to highlight. */
  keyMuscle?: string;
  facts?: string[];
  /** Last's key muscle or movement where it differs from ISNCSCI. */
  lasts?: string;
  reflex?: string;
}

export const ROOT_EXAMS: RootExam[] = [
  { level: 'C2', region: 'head-neck', keyPoint: 'at least 1 cm lateral to the occipital protuberance' },
  { level: 'C3', region: 'head-neck', keyPoint: 'supraclavicular fossa (midclavicular line)' },
  { level: 'C4', region: 'head-neck', keyPoint: 'top of the acromioclavicular joint', lasts: 'diaphragm (respiration)' },
  { level: 'C5', region: 'upper-limb', keyPoint: 'lateral side of the antecubital fossa', keyMuscle: 'elbow flexors (biceps, brachialis)', facts: ['biceps', 'brachialis'], lasts: 'deltoid (shoulder abduction)', reflex: 'biceps jerk (C5–C6; mainly C6, Last\'s)' },
  { level: 'C6', region: 'upper-limb', keyPoint: 'dorsal surface of the proximal phalanx of the thumb', keyMuscle: 'wrist extensors (extensor carpi radialis longus and brevis)', facts: ['ecrl', 'ecrb'], lasts: 'biceps (elbow flexion)', reflex: 'biceps jerk (mainly C6, Last\'s); brachioradialis (supinator) jerk C5–C6' },
  { level: 'C7', region: 'upper-limb', keyPoint: 'dorsal surface of the proximal phalanx of the middle finger', keyMuscle: 'elbow extensors (triceps)', facts: ['triceps'], reflex: 'triceps jerk (C7)' },
  { level: 'C8', region: 'upper-limb', keyPoint: 'dorsal surface of the proximal phalanx of the little finger', keyMuscle: 'finger flexors (flexor digitorum profundus to the middle finger)', facts: ['fdp'], lasts: 'flexor digitorum profundus and extensor digitorum' },
  { level: 'T1', region: 'upper-limb', keyPoint: 'medial side of the antecubital fossa, just above the medial epicondyle', keyMuscle: 'small finger abductors (abductor digiti minimi)', facts: ['hypothenar'], lasts: 'abductor pollicis brevis (small muscles of the hand)' },
  { level: 'T2', region: 'thorax', keyPoint: 'apex of the axilla' },
  { level: 'T3', region: 'thorax', keyPoint: 'third intercostal space, midclavicular line' },
  { level: 'T4', region: 'thorax', keyPoint: 'fourth intercostal space (nipple line)' },
  { level: 'T5', region: 'thorax', keyPoint: 'fifth intercostal space, midclavicular line' },
  { level: 'T6', region: 'thorax', keyPoint: 'sixth intercostal space (level of the xiphisternum)' },
  { level: 'T7', region: 'thorax', keyPoint: 'seventh intercostal space, midclavicular line', reflex: 'abdominal reflexes (T7–T12)' },
  { level: 'T8', region: 'thorax', keyPoint: 'eighth intercostal space, midclavicular line' },
  { level: 'T9', region: 'abdomen', keyPoint: 'ninth intercostal space, midclavicular line' },
  { level: 'T10', region: 'abdomen', keyPoint: 'level of the umbilicus', reflex: 'abdominal reflexes (T7–T12)' },
  { level: 'T11', region: 'abdomen', keyPoint: 'between the umbilicus and the inguinal ligament' },
  { level: 'T12', region: 'abdomen', keyPoint: 'midpoint of the inguinal ligament' },
  { level: 'L1', region: 'lower-limb', keyPoint: 'halfway between the T12 and L2 points', lasts: 'lowest fibres of internal oblique and transversus' },
  { level: 'L2', region: 'lower-limb', keyPoint: 'mid-anterior thigh', keyMuscle: 'hip flexors (iliopsoas)', facts: ['iliopsoas'] },
  { level: 'L3', region: 'lower-limb', keyPoint: 'medial femoral condyle', keyMuscle: 'knee extensors (quadriceps femoris)', facts: ['quadriceps'], reflex: 'knee jerk (L3–L4; mainly L3, Last\'s)' },
  { level: 'L4', region: 'lower-limb', keyPoint: 'medial malleolus', keyMuscle: 'ankle dorsiflexors (tibialis anterior)', facts: ['anterior-leg'], lasts: 'tibialis anterior and posterior (inversion)' },
  { level: 'L5', region: 'lower-limb', keyPoint: 'dorsum of the foot at the third metatarsophalangeal joint', keyMuscle: 'long toe extensors (extensor hallucis longus)', facts: ['anterior-leg'], lasts: 'extensor hallucis longus and the fibular (peroneal) muscles' },
  { level: 'S1', region: 'lower-limb', keyPoint: 'lateral heel', keyMuscle: 'ankle plantar flexors (gastrocnemius, soleus)', facts: ['triceps-surae'], reflex: 'ankle jerk (S1)' },
  { level: 'S2', region: 'lower-limb', keyPoint: 'midline of the popliteal fossa', lasts: 'small muscles of the foot' },
  { level: 'S3', region: 'pelvis', keyPoint: 'ischial tuberosity (infragluteal fold)', lasts: 'perineal muscles; bladder', reflex: 'anal and bulbocavernosus reflexes (mainly S3, Last\'s)' },
  { level: 'S4-S5', region: 'pelvis', keyPoint: 'perianal skin, within 1 cm of the mucocutaneous junction', reflex: 'anal reflex; voluntary anal contraction (S4–S5)' },
];

/** The root level asked to be examined ("test C6", "C6 root", "L5 radiculopathy", "myotome S1"), if any. */
export function examLevel(text: string): RootExam | undefined {
  const t = ' ' + text.toLowerCase().replace(/[^a-z0-9 -]+/g, ' ') + ' ';
  if (!/\b(test|tests|testing|exam\w*|assess\w*|root|roots|myotome|myotomes|level|radiculopath\w*|lesion|key muscle|key sensory|sensory point|neurological)\b/.test(t)) return undefined;
  const m = t.match(/\b(s4 ?-? ?s?5|c[2-8]|t1[0-2]|t[1-9]|l[1-5]|s[1-5])\b/);
  if (!m) return undefined;
  const lvl = m[1].replace(/\s/g, '').toUpperCase().replace(/^S4-?S?5$/, 'S4-S5');
  return ROOT_EXAMS.find((r) => r.level === lvl);
}
