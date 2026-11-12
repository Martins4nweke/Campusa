// Turns what the lecturer says or types ("nerve to deltoid", "nerve, deltoid", "blood supply of biceps",
// "origin and insertion of supraspinatus", "course of the median nerve") into an atlas view:
// what to bring into focus, which courses to trace, which attachments to show, and a one-line caption.
// Pure and synchronous, so it can be tested and runs instantly in the browser.

import { COURSE_PARENTS, MUSCLE_FACTS, type MuscleFact } from './atlasFacts';
import { examLevel } from './atlasNeuro';
import { findLesion } from './atlasLesions';
import type { AtlasSystem, AtlasView } from './types';

export interface AtlasStructure {
  name: string;
  system: AtlasSystem | 'attach';
  depth?: 'superficial' | 'deep';
  /** The trunk this branch comes from (nerves and vessels). */
  parent?: string;
  /** Brain: the lobe (or diencephalon) this part belongs to. */
  group?: string;
}

export interface AtlasIndex {
  region: string;
  structures: AtlasStructure[];
  /** Named bony landmarks (points on the bones), when the region has them. */
  landmarks?: { name: string; at: [number, number, number]; bone: string; side?: 'r' | 'l' }[];
}

export interface AtlasAnswer {
  /** Set when the answer belongs to another region: switch to it first, then ask again. */
  region?: string;
  view?: Omit<AtlasView, 'labels' | 'peel'>;
  /** What was understood, quoted back to the lecturer. */
  understood: string;
  /** Direction to look from when framing (e.g. from below for the circle of Willis); default keeps the current one. */
  look?: [number, number, number];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Words that only describe a structure's kind; dropped so "deltoid muscle" and "deltoid" match alike.
const FILLER = /\b(muscle|muscles|of|the|part|head|nerve|artery|vein|bone)\b/g;
/** Plural-tolerant form: "rhomboids" and "rhomboid" (also "glutes", "lats") compare alike; applied to both sides. */
const fold = (s: string) => s.replace(/\b([a-z]{4,})s\b/g, (m, w: string) => (/[suia]$/.test(w) ? m : w));
const core = (s: string) => norm(s).replace(FILLER, ' ').replace(/\s+/g, ' ').trim();

const NERVE_WORDS = /\b(nerve|nerves|innervat\w*|motor supply|nerve supply|supplied by|supplies|supply)\b/;
const BLOOD_WORDS = /\b(artery|arteries|arterial|blood|vascular)\b/;
const VEIN_WORDS = /\b(vein|veins|venous|drainage|drains)\b/;
const ATTACH_WORDS = /\b(origin|origins|insertion|insertions|attach\w*|arises?|inserts?)\b/;
const COURSE_WORDS = /\b(course|path|route|trace|runs?|travels?)\b/;

/** Everyday names and groups the lecturer may say. */
const ALIASES: Record<string, string[]> = {
  'rotator cuff': ['supraspinatus', 'infraspinatus', 'teres-minor', 'subscapularis'],
  quads: ['quadriceps'],
  quadriceps: ['quadriceps'],
  hamstring: ['hamstrings', 'biceps-femoris-short'],
  hamstrings: ['hamstrings', 'biceps-femoris-short'],
  calf: ['triceps-surae'],
  'calf muscles': ['triceps-surae'],
  'triceps surae': ['triceps-surae'],
  'biceps femoris': ['hamstrings', 'biceps-femoris-short'],
  glutes: ['gluteus-maximus', 'gluteus-medius-minimus'],
  lats: ['latissimus'],
  'pec major': ['pectoralis-major'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  'erector spinae': ['erector-spinae'],
  multifidus: ['transversospinales'],
  thenar: ['thenar'],
  hypothenar: ['hypothenar'],
  'tibialis anterior': ['anterior-leg'],
  'gastrocnemius': ['triceps-surae'],
  soleus: ['triceps-surae'],
  'adductor magnus': ['adductor-magnus'],
  'adductor longus': ['adductors'],
  gracilis: ['adductors'],
  'facial muscles': ['facial-expression'],
  'muscles of the face': ['facial-expression'],
  'muscles of mastication': ['masseter', 'temporalis', 'medial-pterygoid', 'lateral-pterygoid'],
  'mastication muscles': ['masseter', 'temporalis', 'medial-pterygoid', 'lateral-pterygoid'],
  'chewing muscles': ['masseter', 'temporalis', 'medial-pterygoid', 'lateral-pterygoid'],
  'suprahyoid muscles': ['digastric-anterior', 'digastric-posterior', 'mylohyoid', 'stylohyoid', 'geniohyoid'],
  'infrahyoid muscles': ['infrahyoid', 'thyrohyoid'],
  'strap muscles': ['infrahyoid', 'thyrohyoid'],
  digastric: ['digastric-anterior', 'digastric-posterior'],
  'extraocular muscles': ['extraocular-iii', 'superior-oblique', 'lateral-rectus'],
  'eye muscles': ['extraocular-iii', 'superior-oblique', 'lateral-rectus'],
  'tongue muscles': ['tongue'],
  scm: ['sternocleidomastoid'],
  'laryngeal muscles': ['cricothyroid', 'larynx-intrinsic'],
  frontalis: ['facial-expression'],
  buccinator: ['facial-expression'],
  'orbicularis oculi': ['facial-expression'],
  'orbicularis oris': ['facial-expression'],
  platysma: ['facial-expression'],
  'pterygoid muscles': ['medial-pterygoid', 'lateral-pterygoid'],
};
const STRUCTURE_ALIASES: Record<string, string | string[]> = {
  ovaries: ['Ovary'],
  'bulbocavernosus': ['Bulbospongiosus muscle'],
  'perineal nerve': ['Perineal nerve'],
  'fallopian tube': ['Uterine tube'],
  'fallopian tubes': ['Uterine tube'],
  'uterine tubes': ['Uterine tube'],
  cervix: ['Cervix of uterus'],
  fundus: ['Fundus of uterus'],
  rectum: ['Rectum'],
  urethra: ['Urethra', 'Female urethra'],
  'seminal vesicle': ['Seminal gland'],
  'seminal vesicles': ['Seminal gland'],
  'vas deferens': ['Ductus deferens'],
  puborectalis: ['Pubo-analis muscle'],
  'abdominal aorta': ['Abdominal aorta'],
  ivc: ['Inferior vena cava (thoracic part)', 'Inferior vena cava (abdominal part)'],
  'inferior vena cava': ['Inferior vena cava (thoracic part)', 'Inferior vena cava (abdominal part)'],
  appendix: ['Vermiform appendix'],
  'adrenal gland': ['Suprarenal gland'],
  'adrenal glands': ['Suprarenal gland'],
  'suprarenal glands': ['Suprarenal gland'],
  ureters: ['Ureter'],
  'renal arteries': ['Right renal artery', 'Left renal artery'],
  'renal veins': ['Right renal vein', 'Left renal vein'],
  'mitral valve': ['Posterior leaflet of left atrioventricular valve'],
  'tricuspid valve': ['Septal leaflet of right atrioventricular valve', 'Inferior leaflet of right atrioventricular valve'],
  'pulmonary valve': ['Anterior semilunar leaflet of pulmonary valve', 'Left semilunar leaflet of pulmonary valve', 'Right semilunar leaflet of pulmonary valve'],
  'aortic valve': ['Left coronary leaflet', 'Right coronary leaflet', 'Non-coronary leaflet'],
  aorta: ['Ascending aorta', 'Aortic arch', 'Thoracic aorta'],
  'svc': ['Superior vena cava'],
  oesophagus: ['Oesophagus'],
  esophagus: ['Oesophagus'],
  amygdala: 'Amygdaloid body',
  amygdalae: 'Amygdaloid body',
  pituitary: ['Adenohypophysis', 'Neurohypophysis'],
  'pituitary gland': ['Adenohypophysis', 'Neurohypophysis'],
  hypophysis: ['Adenohypophysis', 'Neurohypophysis'],
  'anterior pituitary': 'Adenohypophysis',
  'posterior pituitary': 'Neurohypophysis',
  'mammillary body': 'Mamillary body',
  'mammillary bodies': 'Mamillary body',
  'mamillary bodies': 'Mamillary body',
  'lentiform nucleus': ['Putamen', 'Globus pallidus'],
  striatum: ['Caudate nucleus', 'Putamen'],
  'corpus striatum': ['Caudate nucleus', 'Putamen', 'Globus pallidus'],
  thalami: 'Thalamus',
  medulla: 'Medulla oblongata',
  'pineal body': 'Pineal gland',
  pineal: 'Pineal gland',
  'gyrus rectus': 'Straight gyrus (Gyrus rectus)',
  'vertebral arteries': 'Vertebral artery',
  'internal carotid': 'Internal carotid artery',
  'internal carotids': 'Internal carotid artery',
  'lateral ventricles': 'Lateral ventricle',
  'cerebral aqueduct': 'Aqueduct of midbrain',
  'aqueduct of sylvius': 'Aqueduct of midbrain',
  'heschl gyrus': 'Transverse temporal gyri',
  'heschls gyrus': 'Transverse temporal gyri',
  acl: 'Anterior cruciate ligament',
  pcl: 'Posterior cruciate ligament',
  itb: 'Iliotibial tract',
  'achilles tendon': 'Calcaneal tendon',
  achilles: 'Calcaneal tendon',
  // Everyday names for knee, hand, foot and trunk structures (the model uses the Terminologia Anatomica names).
  'medial collateral ligament': ['Superficial part of tibial collateral ligament', 'Deep part of tibial collateral ligament'],
  mcl: ['Superficial part of tibial collateral ligament', 'Deep part of tibial collateral ligament'],
  'tibial collateral ligament': ['Superficial part of tibial collateral ligament', 'Deep part of tibial collateral ligament'],
  'lateral collateral ligament': ['Fibular collateral ligament'],
  lcl: ['Fibular collateral ligament'],
  'fibular collateral ligament': ['Fibular collateral ligament'],
  menisci: ['Medial meniscus', 'Lateral meniscus'],
  meniscus: ['Medial meniscus', 'Lateral meniscus'],
  'iliotibial band': ['Iliotibial tract'],
  'it band': ['Iliotibial tract'],
  'plantar fascia': ['Plantar aponeurosis'],
  scaphoid: ['Scaphoid bone'],
  'scaphoid bone': ['Scaphoid bone'],
};

// Short names that are also everyday words in a lecture ("the atlas" usually means this 3D atlas).
const SHORT_SKIP = new Set(['atlas', 'axis']);

// Single words too general to name a muscle on their own.
const GENERIC = new Set(['minor', 'major', 'longus', 'brevis', 'superficial', 'deep', 'long', 'short', 'lateral', 'medial', 'anterior', 'posterior', 'superior', 'inferior', 'muscles', 'interossei', 'lumbricals', 'extensors', 'flexors']);

// Cranial nerves by number or short name: "CN 7", "cranial nerve seven", "seventh cranial nerve", "vagus".
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const NTH = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const CN_SHORT = /^(olfactory|oculomotor|trochlear|trigeminal|abducens|abducent|vestibulocochlear|glossopharyngeal|vagus|hypoglossal)\b/;
function cranialNerveKeys(name: string): string[] {
  const m = /\((i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\)/i.exec(name);
  if (!m) return [];
  const i = ROMAN.indexOf(m[1].toLowerCase());
  const n = String(i + 1);
  const keys = [`cn ${n}`, `cn ${ROMAN[i]}`, `cranial nerve ${n}`, `cranial nerve ${ROMAN[i]}`, `cranial nerve ${WORDS[i]}`, `${ORDINALS[i]} cranial nerve`, `${NTH[i]} cranial nerve`];
  const short = CN_SHORT.exec(norm(name));
  if (short) keys.push(short[1]);
  return keys;
}

/** One teaching line for the main brain parts (Illustrative until reviewed), shown as the caption. */
const BRAIN_FACTS: Record<string, string> = {
  Thalamus: 'relay for sensory and motor signals to the cortex',
  Hypothalamus: 'controls the pituitary, temperature, hunger, thirst and the autonomic system',
  Adenohypophysis: 'anterior pituitary: GH, ACTH, TSH, FSH, LH and prolactin',
  Neurohypophysis: 'posterior pituitary: releases ADH and oxytocin made in the hypothalamus',
  'Pineal gland': 'secretes melatonin (day-night rhythm)',
  'Amygdaloid body': 'the amygdala; emotion, especially fear, and emotional memory',
  Hippocampus: 'forms new memories; spatial memory',
  Fornix: 'output tract of the hippocampus to the mamillary bodies',
  'Mamillary body': 'memory circuit (Papez); damaged in Wernicke-Korsakoff',
  'Caudate nucleus': 'basal nuclei: planning and control of movement, learning',
  Putamen: 'basal nuclei: control of movement (with globus pallidus = lentiform nucleus)',
  'Globus pallidus': 'basal nuclei: main output, inhibits the thalamus',
  'Internal capsule': 'white matter carrying the corticospinal and thalamocortical fibres; a small stroke here gives dense hemiplegia',
  'Corpus callosum': 'joins the two hemispheres',
  Insula: 'taste, visceral sensation, interoception',
  'Precentral gyrus': 'primary motor cortex (body map: homunculus)',
  'Postcentral gyrus': 'primary somatosensory cortex',
  'Cingulate gyrus': 'emotion, motivation and attention (limbic)',
  Midbrain: 'nuclei of CN III and IV, substantia nigra, red nucleus; visual and auditory reflexes',
  Pons: 'nuclei of CN V–VIII; links cortex to cerebellum; breathing control',
  'Medulla oblongata': 'nuclei of CN IX–XII; heart rate, blood pressure and breathing centres; pyramids decussate here',
  'Red nucleus': 'motor coordination (rubrospinal tract)',
  'Olfactory nerve': 'CN I: smell',
  'Optic nerve': 'CN II: vision',
  'Oculomotor nerve': 'CN III: most eye muscles, eyelid elevation, pupil constriction',
  'Trochlear nerve': 'CN IV: superior oblique (eye down and in)',
  'Trigeminal nerve': 'CN V: sensation of the face; muscles of mastication',
  'Abducens nerve': 'CN VI: lateral rectus (eye out)',
  'Facial nerve': 'CN VII: muscles of facial expression, taste (anterior 2/3 tongue), tears and saliva',
  'Vestibulocochlear nerve': 'CN VIII: hearing and balance',
  'Glossopharyngeal nerve': 'CN IX: taste (posterior 1/3 tongue), swallowing, carotid sinus',
  'Vagus nerve': 'CN X: larynx, pharynx, heart, lungs and gut (parasympathetic)',
  'Accessory nerve': 'CN XI: sternocleidomastoid and trapezius',
  'Hypoglossal nerve': 'CN XII: muscles of the tongue',
  'Optic chiasm': 'nasal fibres cross here (bitemporal hemianopia when compressed)',
  'Corticospinal tract': 'voluntary movement',
  'Anterior cerebral artery': 'medial frontal and parietal lobes (leg area of motor cortex)',
  'Middle cerebral artery': 'lateral cortex (face and arm areas, speech areas) and internal capsule',
  'Posterior cerebral artery': 'occipital lobe (vision) and inferior temporal lobe',
  'Basilar artery': 'brainstem and cerebellum, then the posterior cerebral arteries',
  'Vertebral artery': 'from the subclavian artery; joins its partner to form the basilar artery',
  'Internal carotid artery': 'anterior circulation: anterior and middle cerebral arteries',
};
function brainFact(name: string): string | undefined {
  const bare = name.replace(/ \((left|right)\)$/, '').replace(/\s*\([^)]*\)/g, '').replace(/ \(m\d.*$/i, '');
  return BRAIN_FACTS[bare] ?? BRAIN_FACTS[bare.replace(/\s*-?\s*segment$/i, '')];
}

/** Things taught as one but stored as several parts, and everyday names for brain areas. */
const STRUCTURE_GROUPS: { say: string[]; match: RegExp; caption: string; look?: [number, number, number]; only?: AtlasSystem[]; unless?: RegExp }[] = [
  { say: ['brachial plexus'], match: /(roots|trunk|division|cord) of brachial plexus/i, caption: 'Brachial plexus (C5–T1): roots, trunks, divisions and cords' },
  {
    say: ['lumbar plexus'],
    match: /^(femoral nerve|obturator nerve|genitofemoral nerve|ilio-inguinal nerve|iliohypogastric nerve|lateral femoral cutaneous nerve)$/i,
    caption: 'Lumbar plexus (L1–L4): femoral, obturator, genitofemoral, ilio-inguinal and lateral femoral cutaneous nerves',
  },
  {
    say: ['sacral plexus'],
    match: /^(sciatic nerve|superior gluteal nerve|inferior gluteal nerve|posterior femoral cutaneous nerve|nerve to piriformis muscle|nerve to quadratus femoris muscle|pudendal nerve)$/i,
    caption: 'Sacral plexus (L4–S4): sciatic, gluteal and posterior femoral cutaneous nerves, nerves to piriformis and quadratus femoris',
  },
  {
    say: ['lumbosacral plexus'],
    match: /^(femoral nerve|obturator nerve|genitofemoral nerve|ilio-inguinal nerve|lateral femoral cutaneous nerve|sciatic nerve|superior gluteal nerve|posterior femoral cutaneous nerve|nerve to piriformis muscle|nerve to quadratus femoris muscle)$/i,
    caption: 'Lumbosacral plexus (L1–S4): the lumbar and sacral plexuses',
  },
  {
    say: ['circle of willis', 'cerebral arterial circle'],
    match: /^(internal carotid artery|anterior cerebral artery|anterior communicating artery|middle cerebral artery \(m1|posterior communicating artery|posterior cerebral artery|basilar artery)/i,
    caption: 'Circle of Willis: internal carotid, anterior and posterior cerebral, anterior and posterior communicating, and basilar arteries',
    look: [0, -1, 0.15], // seen from below, as on the base of the brain
  },
  { say: ['middle cerebral artery', 'mca'], match: /^(middle cerebral artery|insular branches of middle|parietal branches of middle|temporal branches of middle|proximal lateral striate|distal lateral striate)/i, caption: 'Middle cerebral artery with its branches (M1–M3 and lenticulostriate)' },
  { say: ['basal ganglia', 'basal nuclei'], match: /^(caudate nucleus|putamen|globus pallidus)/i, caption: 'Basal nuclei: caudate nucleus, putamen and globus pallidus (substantia nigra and subthalamic nucleus are not in the model)' },
  { say: ['ventricular system', 'ventricles of the brain', 'cerebral ventricles', 'the ventricles', 'brain ventricles'], match: /^(lateral ventricle|third ventricle|fourth ventricle|aqueduct of midbrain)/i, caption: 'Ventricular system: lateral, third and fourth ventricles and the cerebral aqueduct' },
  { say: ['cerebellum'], match: /cerebell|vermis|quadrangular lobule|semilunar lobule|biventral|gracile lobule|flocculus|culmen|declive|folium|tuber of|pyramis|uvula|nodule|central lobule/i, caption: 'Cerebellum: hemispheres, vermis and peduncles' },
  { say: ['brainstem', 'brain stem'], match: /^(midbrain|pons|medulla oblongata)/i, caption: 'Brainstem: midbrain, pons and medulla oblongata' },
  { say: ['cranial nerves'], match: /\((i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\)/i, caption: 'Cranial nerves I–XII' },
  { say: ['motor cortex', 'primary motor cortex', 'motor area'], match: /^precentral gyrus/i, caption: 'Primary motor cortex: precentral gyrus' },
  { say: ['sensory cortex', 'somatosensory cortex', 'primary sensory cortex'], match: /^postcentral gyrus/i, caption: 'Primary somatosensory cortex: postcentral gyrus' },
  { say: ['broca', 'brocas area', 'broca area'], match: /^(triangular|opercular) part of inferior frontal gyrus/i, caption: "Broca's area: triangular and opercular parts of the inferior frontal gyrus (usually the left)" },
  { say: ['wernicke', 'wernickes area', 'wernicke area'], match: /^(superior temporal gyrus|temporal plane)/i, caption: "Wernicke's area: posterior superior temporal gyrus (usually the left)" },
  { say: ['visual cortex', 'primary visual cortex'], match: /^(cuneus|lingual gyrus|occipital pole)/i, caption: 'Visual cortex: around the calcarine sulcus (cuneus and lingual gyrus) and the occipital pole' },
  { say: ['auditory cortex', 'primary auditory cortex'], match: /^transverse temporal gyri/i, caption: 'Primary auditory cortex: transverse temporal gyri (Heschl)' },
  // Joints: the bones, capsule and ligaments together, with one teaching line (Illustrative).
  {
    say: ['glenohumeral joint', 'shoulder joint', 'glenohumeral articulation'],
    match: /^(humerus|scapula|glenoid labrum|articular capsule of glenohumeral joint|(superior|middle|inferior) glenohumeral ligament|coracohumeral ligament|transverse humeral ligament)$/i,
    caption: 'Glenohumeral (shoulder) joint: ball-and-socket synovial joint; a large humeral head on a shallow glenoid cavity, deepened by the labrum. Mobility at the cost of stability; the rotator cuff holds it',
  },
  { say: ['humeral head', 'head of humerus', 'head of the humerus'], match: /^(humerus|articular capsule of glenohumeral joint)$/i, caption: 'Head of the humerus: the "ball" of the shoulder joint, about three times the area of the glenoid cavity (shown on the humerus)' },
  { say: ['glenoid cavity', 'glenoid fossa', 'glenoid'], match: /^(scapula|glenoid labrum)$/i, caption: 'Glenoid cavity of the scapula: the shallow "socket" of the shoulder joint, deepened by the glenoid labrum' },
  {
    say: ['acromioclavicular joint', 'ac joint'],
    match: /^(clavicle|scapula|articular capsule of acromioclavicular joint|articular disc of acromioclavicular joint|acromioclavicular ligament|coracoclavicular ligament|conoid ligament|trapezoid ligament)$/i,
    caption: 'Acromioclavicular joint: plane synovial joint between clavicle and acromion; the coracoclavicular ligament gives most of its stability',
  },
  {
    say: ['sternoclavicular joint'],
    match: /^(clavicle|articular capsule of sternoclavicular joint|articular disc of sternoclavicular joint|(anterior|posterior) sternoclavicular ligament|costoclavicular ligament|interclavicular ligament)$/i,
    caption: 'Sternoclavicular joint: saddle joint with an articular disc; the only bony link between the upper limb and the trunk',
  },
  {
    say: ['elbow joint', 'elbow'],
    match: /^(humerus|radius|ulna|articular capsule of elbow joint|ulnar collateral ligament|radial collateral ligament|annular ligament of radius)$/i,
    caption: 'Elbow joint: hinge (humero-ulnar and humeroradial) for flexion and extension; the annular ligament holds the radial head for pronation and supination',
  },
  {
    say: ['wrist joint', 'radiocarpal joint', 'wrist'],
    match: /^(radius|ulna|scaphoid bone|lunate bone|triquetrum|articular capsule of radiocarpal joint|dorsal radiocarpal ligament|palmar radiocarpal ligament|radial collateral ligament of wrist joint|ulnar collateral ligament of wrist joint|ulnolunate ligament|radioscaphocapitate ligament|articular disc of distal radio-ulnar joint)$/i,
    caption: 'Wrist (radiocarpal) joint: condyloid; the radius meets the scaphoid and lunate, the ulna is separated by the articular disc',
  },
  {
    say: ['hip joint', 'hip'],
    match: /^(hip bone|femur|acetabular labrum|articular capsule of hip joint|ligament of head of femur|iliofemoral ligament|pubofemoral ligament|ischiofemoral ligament)$/i,
    caption: 'Hip joint: ball-and-socket; a deep acetabulum with its labrum and the strong iliofemoral ligament give stability over mobility',
  },
  {
    say: ['knee joint', 'knee'],
    match: /^(femur|tibia|fibula|patella|articular capsule of knee joint|anterior cruciate ligament|posterior cruciate ligament|medial meniscus|lateral meniscus|superficial part of tibial collateral ligament|deep part of tibial collateral ligament|fibular collateral ligament)$/i,
    caption: 'Knee joint: modified hinge; cruciate ligaments stop forward and backward sliding, collateral ligaments sideways movement, menisci deepen the tibial surface',
  },
  {
    say: ['ankle joint', 'talocrural joint', 'ankle'],
    match: /^(tibia|fibula|talus|anterior talofibular ligament|posterior talofibular ligament|calcaneofibular ligament|anterior tibiofibular ligament|posterior tibiofibular ligament)$/i,
    caption: 'Ankle (talocrural) joint: hinge; the tibia and fibula form a mortise around the talus; the anterior talofibular ligament is the one most often sprained',
  },
  {
    say: ['branches of the facial nerve', 'facial nerve branches', 'branches of facial nerve'],
    match: /^(facial nerve \(vii\)|(temporal|zygomatic|buccal) branches of facial nerve|marginal mandibular branch of facial nerve|cervical branch of facial nerve)$/i,
    caption: 'Facial nerve (CN VII): temporal, zygomatic, buccal, marginal mandibular and cervical branches to the muscles of facial expression (branches drawn by Ossevia, reviewed)',
  },
  {
    say: ['bells palsy', 'bell palsy', 'facial palsy', 'facial nerve palsy'],
    match: /^(facial nerve \(vii\)|(temporal|zygomatic|buccal) branches of facial nerve|marginal mandibular branch of facial nerve|cervical branch of facial nerve|frontalis|(orbital|palpebral) part of orbicularis oculi|orbicularis oris|zygomaticus|bucinator|depressor anguli oris|platysma)/i,
    caption: "Bell's palsy: lower motor neurone facial nerve lesion; all muscles of facial expression on that side are weak, forehead included (a stroke spares the forehead)",
  },
  {
    say: ['temporomandibular joint', 'tmj', 'jaw joint'],
    match: /^(mandible|temporal bone|articular capsule of temporomandibular joint|articular disc of temporomandibular joint|lateral temporomandibular ligament|sphenomandibular ligament|stylomandibular ligament)$/i,
    caption: 'Temporomandibular joint: hinge and glide (the condyle rotates, then slides forwards onto the articular eminence); articular disc between condyle and temporal bone',
  },
  { say: ['carotid arteries', 'carotid artery', 'carotid'], match: /^(right common carotid artery|left common carotid artery|internal carotid artery|external carotid artery)$/i, caption: 'Common carotid artery dividing into the internal (no branches in the neck) and external carotid arteries' },
  { say: ['jugular veins', 'jugular vein'], match: /^(internal|external|anterior) jugular vein$/i, caption: 'Internal, external and anterior jugular veins' },
  { say: ['skull', 'cranium', 'bones of the skull'], match: /^(frontal|parietal|occipital|temporal|sphenoid|ethmoid|nasal|lacrimal|zygomatic|palatine) bone$|^(maxilla|mandible|vomer|inferior nasal concha bone)$/i, caption: 'Skull: neurocranium (frontal, parietal, occipital, temporal, sphenoid, ethmoid) and facial skeleton' },
  { say: ['larynx', 'laryngeal cartilages'], match: /^(thyroid cartilage|cricoid cartilage|arytenoid cartilage|corniculate cartilage|median cricothyroid ligament|median thyrohyoid ligament|lateral thyrohyoid ligament|quadrangular membrane)$|crico-arytenoid|arytenoid muscle|thyro-arytenoid|cricothyroid muscle/i, caption: 'Larynx: thyroid, cricoid and arytenoid cartilages with the intrinsic muscles (recurrent laryngeal nerve; cricothyroid: external laryngeal)' },
  { say: ['spinal cord'], match: /spinal cord/i, caption: 'Spinal cord: grey matter (anterior and posterior horns) and white matter' },
  { say: ['substantia nigra'], match: /^midbrain/i, caption: 'Substantia nigra: a band of grey matter in the midbrain (shown); not modelled as a separate part' },
  { say: ['subthalamic nucleus'], match: /^(thalamus|hypothalamus)/i, caption: 'Subthalamic nucleus: below the thalamus, beside the hypothalamus (shown); not modelled as a separate part' },
  { say: ['dentate nucleus'], match: /cerebell|vermis/i, caption: 'Dentate nucleus: deep in each cerebellar hemisphere (shown); not modelled as a separate part' },
  { say: ['pituitary', 'pituitary gland', 'hypophysis'], match: /^(adenohypophysis|neurohypophysis)$/i, caption: 'Pituitary gland: anterior (adenohypophysis) and posterior (neurohypophysis) lobes, below the hypothalamus' },
  { say: ['cerebral cortex'], match: /gyr|insula|precuneus|cuneus|pole/i, caption: 'Cerebral cortex: frontal, parietal, temporal, occipital and limbic lobes, and the insula' },
  // Thorax
  { say: ['heart', 'chambers of the heart', 'cardiac chambers'], match: /^(right|left) (atrium|ventricle)|papillary muscle|leaflet/i, caption: 'Heart: right and left atria and ventricles, with the valve leaflets and papillary muscles' },
  { say: ['heart valves', 'valves of the heart', 'cardiac valves'], match: /leaflet|papillary muscle/i, caption: 'Heart valves: tricuspid (right atrioventricular), mitral (left atrioventricular), pulmonary and aortic valves; papillary muscles hold the atrioventricular leaflets' },
  { say: ['coronary arteries', 'coronary artery', 'coronary circulation', 'blood supply of the heart'], match: /^(right coronary artery|left coronary artery|anterior interventricular artery|circumflex artery of heart|marginal artery|right inferolateral branch|septal branches of anterior interventricular|coronary sinus|great cardiac vein|middle cardiac vein)/i, caption: 'Coronary circulation: right and left coronary arteries (anterior interventricular and circumflex), draining by the cardiac veins into the coronary sinus' },
  { say: ['lungs', 'lung', 'lobes of the lung', 'lobes of the lungs'], match: /lobe of (right|left) lung/i, caption: 'Lungs: right lung with superior, middle and inferior lobes; left lung with superior (with lingula) and inferior lobes' },
  { say: ['bronchial tree', 'tracheobronchial tree', 'bronchi', 'airways'], match: /^trachea|bronch/i, caption: 'Trachea dividing into the right and left main bronchi, then lobar and segmental bronchi' },
  { say: ['great vessels'], match: /^(ascending aorta|aortic arch|thoracic aorta|brachiocephalic trunk|left common carotid artery|left subclavian artery|pulmonary trunk|bifurcation of pulmonary trunk|(right|left) pulmonary artery|superior vena cava|inferior vena cava \(thoracic part\)|(right|left) brachiocephalic vein|(right|left) (superior|inferior) pulmonary vein)$/i, caption: 'Great vessels: aorta (ascending, arch, descending), pulmonary trunk and arteries, superior and inferior venae cavae, pulmonary veins' },
  { say: ['muscles of respiration', 'respiratory muscles', 'breathing muscles', 'muscles of breathing'], match: /^(diaphragm|external intercostal|internal intercostal|innermost intercostal|transversus thoracis|levatores)/i, caption: 'Muscles of respiration: diaphragm (main muscle of quiet breathing) and the intercostals; accessory muscles help in forced breathing' },
  { say: ['intercostal muscles', 'intercostals'], match: /intercostal muscles/i, caption: 'Intercostal muscles: external, internal and innermost layers between the ribs (intercostal nerves T1–T11)' },
  { say: ['rib cage', 'thoracic cage', 'ribs'], match: /^((first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) rib|costal cartilage|manubrium|body of sternum|xiphoid|vertebra t\d+)/i, caption: 'Thoracic cage: 12 pairs of ribs with their costal cartilages, the sternum (manubrium, body, xiphoid) and the thoracic vertebrae' },
  { say: ['sternum'], match: /^(manubrium of sternum|body of sternum|xiphoid process)$/i, caption: 'Sternum: manubrium, body and xiphoid process; the sternal angle marks the second costal cartilage' },
  { say: ['azygos system', 'azygos'], match: /azygos/i, caption: 'Azygos system: azygos, hemi-azygos and accessory hemi-azygos veins draining the chest wall into the superior vena cava' },
  { say: ['phrenic nerve', 'phrenic nerves'], match: /^(phrenic nerve|diaphragm)$/i, caption: 'Phrenic nerve (C3–C5) from the neck, beside the heart, to the diaphragm ("C3, 4, 5 keeps the diaphragm alive"; thoracic course drawn by Ossevia, reviewed)' },
  // Abdomen
  { say: ['liver', 'segments of the liver', 'liver segments', 'couinaud segments'], match: /segment of liver/i, caption: 'Liver: eight functional (Couinaud) segments, each with its own portal triad and hepatic venous drainage' },
  { say: ['small intestine', 'small bowel'], match: /^(duodenum|jejunum)$/i, caption: 'Small intestine: duodenum (C-shaped round the head of the pancreas) and jejunum and ileum (shown as one coil)' },
  { say: ['large intestine', 'large bowel', 'colon'], match: /^(ascending colon|transverse colon|descending colon|sigmoid colon|vermiform appendix)$/i, caption: 'Large intestine: appendix, ascending, transverse, descending and sigmoid colon' },
  { say: ['kidneys', 'kidney', 'urinary tract'], match: /^(kidney|ureter|suprarenal gland)/i, caption: 'Kidneys (T12–L3, the right a little lower) with the ureters and suprarenal glands (kidneys and ureters from BodyParts3D)' },
  { say: ['biliary tree', 'bile ducts', 'biliary system'], match: /^(gallbladder|bile duct|pancreatic duct|accessory pancreatic duct|duodenum)$/i, caption: 'Gallbladder and bile duct, joining the pancreatic duct to open into the second part of the duodenum' },
  { say: ['coeliac trunk', 'celiac trunk', 'foregut arteries'], match: /^(coeliac trunk|left gastric artery|splenic artery|common hepatic artery|proper hepatic artery|gastroduodenal artery)/i, caption: 'Coeliac trunk (T12): left gastric, splenic and common hepatic arteries, supplying the foregut' },
  { say: ['superior mesenteric artery', 'midgut arteries'], match: /^(superior mesenteric artery|ileocolic artery|right colic artery|middle colic artery|inferior pancreaticoduodenal artery|appendicular artery|marginal artery)/i, caption: 'Superior mesenteric artery (L1): the midgut, duodenum to the left third of the transverse colon' },
  { say: ['inferior mesenteric artery', 'hindgut arteries'], match: /^(inferior mesenteric artery|left colic artery|sigmoid arteries|ascending branch of left colic|descending branch of left colic)/i, caption: 'Inferior mesenteric artery (L3): the hindgut, left third of the transverse colon to the rectum' },
  { say: ['portal vein', 'portal system', 'hepatic portal system', 'portal venous system'], match: /^(hepatic portal vein|splenic vein|superior mesenteric vein|inferior mesenteric vein|right colic vein|middle colic vein|sigmoid veins)/i, caption: 'Hepatic portal vein, formed behind the neck of the pancreas by the splenic and superior mesenteric veins' },
  { say: ['anterior abdominal wall', 'abdominal wall muscles', 'muscles of the abdominal wall', 'abdominal muscles'], match: /^(rectus abdominis|external abdominal oblique|internal abdominal oblique|transversus abdominis|pyramidalis|linea alba)/i, caption: 'Anterior abdominal wall: rectus abdominis and pyramidalis, external and internal obliques and transversus abdominis (T7–L1)' },
  { say: ['posterior abdominal wall'], match: /^(psoas major|iliacus|quadratus lumborum|diaphragm)/i, caption: 'Posterior abdominal wall: psoas major, iliacus, quadratus lumborum and the crura of the diaphragm' },
  // Pelvis and perineum
  { say: ['pelvic floor', 'pelvic diaphragm', 'levator ani'], match: /^(iliococcygeus|pubococcygeus|pubo-analis|puborectalis|coccygeus|tendinous arch of levator ani)/i, caption: 'Pelvic floor (pelvic diaphragm): levator ani (iliococcygeus, pubococcygeus, puborectalis) and coccygeus, from the tendinous arch on obturator internus' },
  { say: ['bony pelvis', 'pelvic girdle', 'pelvic bones'], match: /^(hip bone|sacrum|coccyx|vertebra l5|pubic symphysis|sacrospinous ligament|sacrotuberous ligament|.*sacro-iliac ligament)/i, caption: 'Bony pelvis: the hip bones, sacrum and coccyx, with the sacro-iliac joints, pubic symphysis and the sacrospinous and sacrotuberous ligaments' },
  { say: ['male reproductive organs', 'male genital organs', 'reproductive organs'], match: /^(prostate|seminal gland|ductus deferens|ejaculatory duct|corpus cavernosum|corpus spongiosum|glans penis|urethra)/i, caption: 'Male reproductive organs: prostate, seminal glands, ductus deferens and ejaculatory ducts, and the penis (corpora cavernosa and corpus spongiosum with the urethra)' },
  { say: ['urinary bladder', 'bladder'], match: /^(urinary bladder|urethra|female urethra|prostate)$/i, caption: 'Urinary bladder (BodyParts3D) and urethra: in the male prostatic, membranous and spongy parts; in the female normally about 4 cm (drawn by Ossevia)' },
  { say: ['internal iliac artery', 'internal iliac branches'], match: /^(internal iliac artery|anterior division of internal iliac|posterior division of internal iliac|superior gluteal artery|inferior gluteal artery|internal pudendal artery|obturator artery|iliolumbar artery|lateral sacral)/i, caption: 'Internal iliac artery: posterior division (iliolumbar, lateral sacral, superior gluteal) and anterior division (obturator, inferior gluteal, internal pudendal and visceral branches)' },
  { say: ['uterus', 'parts of the uterus', 'womb'], match: /^(fundus of uterus|body of uterus|lower uterine segment|cervix of uterus|cornua of uterus)$/i, caption: 'Uterus: fundus, body and lower uterine segment, cervix, and the cornua where the uterine tubes enter (Human Reference Atlas, Visible Human female)' },
  { say: ['female reproductive organs', 'female genital organs', 'female reproductive system', 'adnexa'], match: /^(fundus of uterus|body of uterus|lower uterine segment|cervix of uterus|cornua of uterus|uterine tube|ovary|vagina)/i, caption: 'Female reproductive organs: uterus, uterine tubes and ovaries, and the vagina (tubes and vagina drawn by Ossevia)' },
  { say: ['vagina', 'vaginal canal', 'birth canal'], match: /^(vagina|cervix of uterus|lower uterine segment|urinary bladder|female urethra|rectum)$/i, caption: 'Vagina (drawn by Ossevia): from the cervix, which projects into its upper end (the fornices), downwards and forwards between the bladder and urethra in front and the rectum behind, to the vaginal opening', look: [1, 0.05, 0.1] },
  { say: ['female external genitalia', 'external genitalia', 'vulva', 'vestibule of the vagina', 'erectile tissue'], match: /^(glans of clitoris|body of clitoris|crus of clitoris|bulb of vestibule|greater vestibular gland|vagina|female urethra)/i, caption: 'Female external genitalia (drawn by Ossevia): clitoris (glans, body, crura), bulbs of the vestibule, greater vestibular glands, and the urethral and vaginal openings', look: [0, -1, 0.35] },
  { say: ['clitoris'], match: /^(glans of clitoris|body of clitoris|crus of clitoris|ischiocavernosus)/i, caption: 'Clitoris (drawn by Ossevia): two crura on the ischiopubic rami under ischiocavernosus, joining as the body, ending in the glans', look: [0, -1, 0.35] },
  { say: ['bulb of the vestibule', 'bulbs of the vestibule', 'vestibular bulbs', 'vestibular bulb'], match: /^(bulb of vestibule|bulbospongiosus|greater vestibular gland)/i, caption: 'Bulbs of the vestibule (drawn by Ossevia): erectile tissue each side of the vaginal and urethral openings, under bulbospongiosus; the greater vestibular glands lie behind them', look: [0, -1, 0.35] },
  { say: ['greater vestibular glands', "bartholin's glands", 'bartholin glands', 'bartholin'], match: /^(greater vestibular gland|bulb of vestibule)/i, caption: "Greater vestibular (Bartholin's) glands (drawn by Ossevia): pea-sized, behind the bulbs of the vestibule, opening beside the vaginal orifice at 4 and 8 o'clock", look: [0, -1, 0.35] },
  { say: ['female urethra'], match: /^(female urethra|urinary bladder)$/i, caption: 'Female urethra (drawn by Ossevia): from the bladder neck to the external urethral opening just in front of the vaginal opening; normally about 4 cm (shorter here, as the bladder comes from a male body)', look: [1, 0.05, 0.1] },
  { say: ['perineal muscles', 'superficial perineal muscles', 'muscles of the perineum', 'urogenital triangle', 'perineum'], match: /^(bulbospongiosus|ischiocavernosus|superficial transverse perineal|deep transverse perineal|perineal body|external anal sphincter)/i, caption: 'Female perineum (drawn by Ossevia): bulbospongiosus, ischiocavernosus, superficial and deep transverse perineal muscles meeting at the perineal body, with the external anal sphincter; perineal nerve (S2–S4)', look: [0, -1, 0.35] },
  { say: ['perineal body', 'central perineal tendon', 'central tendon of the perineum'], match: /^(perineal body|bulbospongiosus|superficial transverse perineal|deep transverse perineal|external anal sphincter)/i, caption: 'Perineal body (central perineal tendon): between the anal canal and the vaginal opening; bulbospongiosus, both transverse perineal muscles and the external anal sphincter meet in it', look: [0, -1, 0.35] },
  { say: ['dermatomes', 'dermatome map', 'the dermatomes', 'sensory map', 'skin sensation'], match: /(dermatome|skin area)$/i, caption: 'Dermatomes (approximate, after the ISNCSCI key sensory points): neighbouring dermatomes overlap and vary between people; the face is shown by trigeminal division' },
  { say: ['trigeminal skin areas', 'trigeminal divisions', 'sensory supply of the face'], match: /skin area$/i, caption: 'Skin of the face by trigeminal division: ophthalmic (V1), maxillary (V2) and mandibular (V3); behind the ear and the angle of the jaw are C2' },
  { say: ['cutaneous nerves', 'skin nerves', 'cutaneous nerve map', 'peripheral nerve map', 'cutaneous innervation', 'peripheral nerve skin areas'], match: /\(cutaneous area\)$/i, caption: 'Skin supplied by each peripheral (cutaneous) nerve: compare with the dermatomes to tell a nerve lesion from a root lesion; areas overlap and vary' },
  { say: ['skin', 'skin outline', 'body outline'], match: /^skin$/i, caption: 'Skin outline (Ossevia): this body wrapped about 8 mm over its muscles and bones' },
  { say: ['inner ear', 'internal ear', 'labyrinth', 'bony labyrinth', 'osseous labyrinth', 'vestibular apparatus', 'organ of balance', 'organs of balance'], match: /^(cochlea|vestibule|(anterior|lateral|posterior) semicircular canal|common crus|internal acoustic meatus)$/i, caption: 'Inner ear (cast of the bony labyrinth, NIH 3D): cochlea in front for hearing, vestibule in the middle and three semicircular canals behind for balance; the internal acoustic meatus carries VII and VIII', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['semicircular canals', 'semicircular ducts', 'canals of the inner ear'], match: /^((anterior|lateral|posterior) semicircular canal|common crus|vestibule)$/i, caption: 'Semicircular canals: three, at right angles. Anterior highest, posterior low and behind, lateral 30° off horizontal. Anterior and posterior share a common crus, so five openings reach the vestibule', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['anterior semicircular canal', 'superior semicircular canal'], match: /^(anterior semicircular canal|common crus|vestibule)$/i, caption: 'Anterior (superior) semicircular canal: vertical, across the long axis of the petrous bone, highest of the three; its arch makes the arcuate eminence; ampulla lateral', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['posterior semicircular canal'], match: /^(posterior semicircular canal|common crus|vestibule)$/i, caption: 'Posterior semicircular canal: vertical, along the long axis of the petrous bone, arch backwards, ampulla below; it joins the anterior canal in the common crus', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['lateral semicircular canal', 'horizontal semicircular canal'], match: /^(lateral semicircular canal|vestibule)$/i, caption: 'Lateral (horizontal) semicircular canal: 30° off horizontal, arch backwards, ampulla in front; it bulges the medial wall of the middle ear above the facial canal', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['common crus', 'crus commune', 'common limb'], match: /^(common crus|anterior semicircular canal|posterior semicircular canal)$/i, caption: 'Common crus: the fused non-ampullated ends of the anterior and posterior canals, about 4 mm long', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['cochlea', 'the cochlea', 'cochlear canal'], match: /^(cochlea|vestibule|internal acoustic meatus)$/i, caption: 'Cochlea: the spiral canal (about 2¾ turns) in front of the vestibule; its basal turn makes the promontory on the middle ear wall; the cochlear nerve enters its base from the internal acoustic meatus', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['vestibule of the inner ear', 'vestibule of the ear', 'inner ear vestibule', 'vestibule of the labyrinth'], match: /^(vestibule|cochlea|(anterior|lateral|posterior) semicircular canal|common crus)$/i, caption: 'Vestibule of the inner ear: holds the utricle and saccule; the canals open into its back, the cochlea into its front, and the oval window is on its lateral wall', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['internal acoustic meatus', 'internal auditory meatus', 'internal acoustic canal', 'internal auditory canal'], match: /^(internal acoustic meatus|cochlea|vestibule)$/i, caption: 'Internal acoustic meatus: canal in the petrous bone carrying the facial (VII) and vestibulocochlear (VIII) nerves to the inner ear; its fundus lies against the vestibule and cochlea', look: [0.15, 0.25, 1], only: ['organ'] },
  { say: ['limbic system'], match: /^(hippocampus|amygdaloid body|fornix|mamillary body|cingulate gyrus|medial occipitotemporal gyrus)/i, caption: 'Limbic system: hippocampus, amygdala, fornix, mamillary bodies and cingulate gyrus' },
  { say: ['vertebral column', 'spine', 'spinal column', 'vertebrae', 'backbone'], match: /^(atlas \(c1\)|axis \(c2\)|vertebra [ctl]\d+|sacrum|coccyx)$/i, caption: 'Vertebral column: 7 cervical, 12 thoracic and 5 lumbar vertebrae, the sacrum (5 fused) and the coccyx; seen from the side it has four curves', look: [1, 0.05, 0] },
  { say: ['spinal curves', 'curves of the spine', 'curvatures of the spine', 'spinal curvatures', 'cervical lordosis', 'thoracic kyphosis', 'lumbar lordosis'], match: /^(atlas \(c1\)|axis \(c2\)|vertebra [ctl]\d+|sacrum|coccyx)$/i, caption: 'Spinal curves from the side: cervical lordosis, thoracic kyphosis, lumbar lordosis, sacral kyphosis. Thoracic and sacral (primary) are present at birth; cervical and lumbar (secondary) develop with head control and standing', look: [1, 0.05, 0] },
  { say: ['cervical vertebrae', 'cervical spine'], match: /^(atlas \(c1\)|axis \(c2\)|vertebra c\d+)$/i, caption: 'Cervical vertebrae C1 (atlas) to C7: the most mobile part of the spine; C1 and C2 give about half of the neck rotation', look: [1, 0.05, 0] },
  { say: ['thoracic vertebrae', 'thoracic spine'], match: /^vertebra t\d+$/i, caption: 'Thoracic vertebrae T1 to T12: each carries a pair of ribs, which limits movement; the normal curve is a gentle kyphosis', look: [1, 0.05, 0] },
  { say: ['lumbar vertebrae', 'lumbar spine'], match: /^vertebra l\d+$/i, caption: 'Lumbar vertebrae L1 to L5: the largest, built for weight bearing; the normal curve is a lordosis, flexion and extension are free but rotation is small', look: [1, 0.05, 0] },
  { say: ['intervertebral discs', 'intervertebral disc', 'spinal discs', 'discs'], match: /^intervertebral disc/i, caption: 'Intervertebral discs: a fibrous ring (annulus) round a gel-like centre (nucleus); they take compression, and rise from about a quarter of the length of the column', look: [1, 0.05, 0] },
  // stage 101: "the pelvis" is the whole pelvis: the bones with their joints and ligaments and the muscles that floor it
  // (the bones alone are "bony pelvis" or "pelvic girdle" above)
  { say: ['pelvis', 'the pelvis', 'whole pelvis', 'complete pelvis', 'pelvic region'], match: /^(hip bone|sacrum|coccyx|interpubic disc|pubic symphysis|sacrospinous ligament|sacrotuberous ligament|.*sacro-iliac ligament|iliococcygeus|pubococcygeus|pubo-analis|coccygeus|tendinous arch of levator ani|external anal sphincter|obturator internus|piriformis|bulbospongiosus|ischiocavernosus|superficial transverse perineal|deep transverse perineal|perineal body)/i, caption: 'Pelvis: two hip bones, sacrum and coccyx (pubic symphysis, sacro-iliac joints, ligaments) floored by levator ani and coccygeus, with the perineal muscles below', look: [0.2, 0.1, 1], unless: /\b(bony pelvis|pelvic girdle|pelvic bones|pelvic floor|pelvic diaphragm|renal pelvis|pelvic inlet|pelvic outlet|pelvic organ)\b/ },
];

/** Speech keys for each muscle fact, worked out from its label: "Biceps brachii" -> "biceps brachii". */
function factKeys(f: MuscleFact): string[] {
  const keys = new Set<string>();
  const label = f.label.replace(/\(.*?\)/g, ' ');
  // "Rhomboid major and minor": each of them and the pair's name ("rhomboid", "rhomboids").
  const mm = f.label.match(/^([A-Za-z]+) major and minor$/i);
  if (mm) for (const k of [mm[1], `${mm[1]} major`, `${mm[1]} minor`]) keys.add(norm(k));
  for (const part of label.split(/,| and /)) {
    const k = core(part);
    if (k.length >= 4 && !GENERIC.has(k)) keys.add(k);
  }
  const inner = f.label.match(/\((.*?)\)/);
  if (inner) for (const part of inner[1].split(/,| and /)) if (core(part).length >= 4 && !GENERIC.has(core(part))) keys.add(core(part));
  return [...keys];
}

const FACT_KEYS = MUSCLE_FACTS.map((f) => ({ f, keys: factKeys(f).map(fold) }));

const PERINEAL = new Set(['bulbospongiosus', 'ischiocavernosus', 'superficial-transverse-perineal', 'deep-transverse-perineal', 'external-anal-sphincter']);

/** The muscle-fact region of an atlas region (the female pelvis shares the pelvis facts). */
export function factRegion(region: string): string {
  return region === 'pelvis-female' ? 'pelvis' : region;
}

function findFacts(text: string, atlasRegion: string): MuscleFact[] {
  const region = factRegion(atlasRegion);
  const t = ' ' + fold(core(text)) + ' ';
  const raw = ' ' + fold(norm(text)) + ' ';
  const hits: { f: MuscleFact; len: number }[] = [];
  for (const [alias, ids] of Object.entries(ALIASES)) {
    if (raw.includes(' ' + fold(alias) + ' ') && !ALIAS_NOT.some(([a, bad]) => a === alias && bad.test(raw))) for (const id of ids) {
      const f = MUSCLE_FACTS.find((x) => x.id === id && x.region === region) ?? MUSCLE_FACTS.find((x) => x.id === id);
      if (f) hits.push({ f, len: alias.length });
    }
  }
  for (const { f, keys } of FACT_KEYS) {
    for (const k of keys) if (t.includes(' ' + k + ' ')) hits.push({ f, len: k.length });
  }
  // Prefer facts from the current region when the same muscle appears in two (e.g. trapezius).
  const byLabel = new Map<string, { f: MuscleFact; len: number }>();
  for (const h of hits) {
    const prev = byLabel.get(h.f.label);
    if (!prev || (h.f.region === region && prev.f.region !== region) || (h.f.region === prev.f.region && h.len > prev.len)) byLabel.set(h.f.label, h);
  }
  return [...byLabel.values()].sort((a, b) => b.len - a.len).map((h) => h.f);
}

// "biceps femoris" is a hamstring, "triceps surae" is the calf: the plain "biceps" / "triceps" must not take them.
const ALIAS_NOT: [string, RegExp][] = [
  ['biceps', / bicep femoris /],
  ['triceps', / tricep surae /],
];

const LOBE_WORDS = /\b(frontal|parietal|temporal|occipital|limbic) (lobe|lobes|cortex)\b|\bdiencephalon\b/g;
function lobesIn(text: string, index: AtlasIndex): string[] {
  const t = norm(text);
  const out: string[] = [];
  for (const m of t.matchAll(LOBE_WORDS)) {
    const g = m[1] ? `${m[1][0].toUpperCase()}${m[1].slice(1)} lobe` : 'Diencephalon';
    if (index.structures.some((s) => s.group === g) && !out.includes(g)) out.push(g);
  }
  return out;
}

function groupsIn(text: string) {
  const raw = ' ' + fold(norm(text)) + ' ';
  return STRUCTURE_GROUPS.filter((g) => g.say.some((w) => raw.includes(' ' + fold(w) + ' ')) && !(g.unless && g.unless.test(raw)));
}

function findStructures(text: string, index: AtlasIndex): AtlasStructure[] {
  const raw = ' ' + fold(norm(text)) + ' ';
  const out: AtlasStructure[] = [];
  const taken: string[] = [];
  for (const [alias, name] of Object.entries(STRUCTURE_ALIASES)) {
    if (raw.includes(' ' + fold(alias) + ' ')) {
      const names = Array.isArray(name) ? name : [name];
      for (const x of index.structures) if (names.includes(x.name.replace(/ \((left|right)\)$/, '')) && !out.includes(x)) out.push(x);
    }
  }
  // Brain lobes: "frontal lobe" (or "frontal cortex") = all its gyri.
  for (const g of lobesIn(text, index)) for (const s of index.structures) if (s.group === g && !out.includes(s)) out.push(s);
  // Cranial nerves by number or short name.
  for (const s of index.structures) {
    if (s.system !== 'nerve' || out.includes(s)) continue;
    if (cranialNerveKeys(s.name).some((k) => raw.includes(' ' + k + ' '))) out.push(s);
  }
  // Groups the model stores as parts: "brachial plexus" = its roots, trunks, divisions and cords.
  for (const g of groupsIn(text)) for (const s of index.structures) if (g.match.test(s.name.replace(/ \((left|right)\)$/, '')) && !out.includes(s)) out.push(s);
  // Whole names first, longest first, so "deep branch of radial nerve" wins over "radial nerve".
  // Each name also without its bracketed detail: "Optic nerve (II)" answers to "optic nerve",
  // "Insula (Subcentral gyrus ...)" to "insula", "Middle cerebral artery (M1-segment)" to "middle cerebral artery".
  const named = index.structures
    .filter((s) => s.system !== 'attach')
    .flatMap((s) => {
      const bare = s.name.replace(/ \((left|right)\)$/, '');
      const keys = [norm(bare)];
      const short = norm(bare.replace(/\s*\([^)]*\)/g, ''));
      if (short && short !== keys[0]) keys.push(short);
      // "Rhomboid minor muscle" also answers to "rhomboid minor".
      const noMuscle = short.replace(/ muscles?$/, '');
      if (noMuscle && !keys.includes(noMuscle)) keys.push(noMuscle);
      return keys.map((n) => ({ s, n: fold(n) }));
    })
    .filter((x) => x.n.length >= 4 && !GENERIC.has(x.n) && !SHORT_SKIP.has(x.n))
    .sort((a, b) => b.n.length - a.n.length);
  for (const { s, n } of named) {
    // (both sides of the same structure are kept: "thalamus" shows the left and the right one)
    if (raw.includes(' ' + n + ' ') && !taken.some((t) => t !== n && t.includes(n)) && !out.includes(s)) {
      out.push(s);
      taken.push(n);
    }
  }
  return out;
}

/** A nerve or vessel with everything it comes from, trunk first (for tracing its course). */
export function courseOf(name: string, index: AtlasIndex): string[] {
  const by = new Map(index.structures.map((s) => [s.name, s]));
  const seen = new Set<string>();
  const order: string[] = [];
  const visit = (n: string) => {
    if (seen.has(n) || !by.has(n)) return;
    seen.add(n);
    const parents = [...(by.get(n)?.parent ? [by.get(n)!.parent!] : []), ...(COURSE_PARENTS[n] ?? [])];
    for (const p of parents) visit(p);
    order.push(n);
  };
  visit(name);
  return order;
}

// A name as listed, or its left and right copies (head and neck, spine and brain are stored by side).
const exists = (index: AtlasIndex, names: string[]) =>
  names.flatMap((n) => index.structures.filter((s) => s.name === n || s.name === `${n} (right)` || s.name === `${n} (left)`).map((s) => s.name));
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

function systemsOf(index: AtlasIndex, names: string[]): AtlasSystem[] {
  const by = new Map(index.structures.map((s) => [s.name, s.system]));
  return uniq(names.map((n) => by.get(n)).filter((s): s is AtlasSystem => !!s && s !== 'attach'));
}

/** Muscles in this index that belong to a fact (e.g. the three parts of deltoid). */
export function musclesOf(f: MuscleFact, index: AtlasIndex): string[] {
  return index.structures.filter((s) => s.system === 'muscle' && f.match.test(s.name.replace(/ \((left|right)\)$/, ''))).map((s) => s.name);
}

/** The fact for one atlas muscle (for the information card when a muscle is clicked). */
export function factFor(muscle: string, atlasRegion: string): MuscleFact | undefined {
  const region = factRegion(atlasRegion);
  const n = muscle.replace(/ \((left|right)\)$/, '');
  return MUSCLE_FACTS.find((f) => f.region === region && f.match.test(n)) ?? MUSCLE_FACTS.find((f) => f.match.test(n));
}

/** Muscles a nerve supplies directly (for "axillary nerve" on its own). */
function suppliedBy(nerve: string, index: AtlasIndex): MuscleFact[] {
  const bare = nerve.replace(/ \((left|right)\)$/, '');
  return MUSCLE_FACTS.filter((f) => f.region === factRegion(index.region) && f.nerves.includes(bare));
}


/** Common short names and abbreviations for bony landmarks (as said in class). */
const LANDMARK_ALIASES: Record<string, string[]> = {
  asis: ['Anterior superior iliac spine'],
  psis: ['Posterior superior iliac spine'],
  aiis: ['Anterior inferior iliac spine'],
  piis: ['Posterior inferior iliac spine'],
  'sit bone': ['Ischial tuberosity'],
  'sitting bone': ['Ischial tuberosity'],
  'shin': ['Anterior border of tibia'],
  'funny bone': ['Medial epicondyle of humerus'],
  'linea aspera': ['Linea aspera'],
  'lateral lip of linea aspera': ['Lateral lip of linea apera'],
  'medial lip of linea aspera': ['Medial lip of linea apera'],
  'medial epicondyle': ['Medial epicondyle of humerus', 'Medial epicondyle of femur'],
  'lateral epicondyle': ['Lateral epicondyle of humerus', 'Lateral epicondyle of femur'],
  epicondyles: ['Medial epicondyle of humerus', 'Lateral epicondyle of humerus', 'Medial epicondyle of femur', 'Lateral epicondyle of femur'],
  'the epicondyles': ['Medial epicondyle of humerus', 'Lateral epicondyle of humerus', 'Medial epicondyle of femur', 'Lateral epicondyle of femur'],
  malleoli: ['Medial malleolus', 'Lateral malleolus'],
  trochanters: ['Greater trochanter', 'Lesser trochanter'],
  'styloid process of radius': ['Radial styloid process'],
  'styloid process of ulna': ['Ulnar styloid process'],
  'radial styloid': ['Radial styloid process'],
  'ulnar styloid': ['Ulnar styloid process'],
  'listers tubercle': ['Dorsal radial tubercle'],
  'gerdys tubercle': ['Tubercle of iliotibial tract'],
  'mastoid': ['Mastoid process'],
  'angle of louis': ['Sternal angle'],
  'sternal notch': ['Jugular notch'],
  'suprasternal notch': ['Jugular notch'],
  'tip of the shoulder': ['Acromion'],
  'bicipital groove': ['Intertubercular sulcus'],
  'spinal groove': ['Radial groove'],
  'spiral groove': ['Radial groove'],
};

/** Bony landmarks named in the text: the longest names first ("lateral lip of linea aspera" before "linea aspera"). */
export function findLandmarks(text: string, index: AtlasIndex): string[] {
  const lms = index.landmarks ?? [];
  if (!lms.length) return [];
  const raw = ' ' + norm(text) + ' ';
  const have = new Set(lms.map((l) => l.name));
  const keys: { key: string; names: string[] }[] = [];
  for (const name of have) {
    const n = norm(name);
    keys.push({ key: n, names: [name] });
    // "Medial epicondyle of humerus" may be said as "medial epicondyle"; "of humerus" alone is not enough.
    const short = n.replace(/ of (the )?(humerus|femur|tibia|fibula|radius|ulna|scapula|ilium|ischium|pubis|sacrum|talus|calcaneus|mandible|occipital bone|temporal bone|frontal bone)$/, '');
    if (short !== n && short.split(' ').length > 1) keys.push({ key: short, names: [name] });
  }
  for (const [alias, names] of Object.entries(LANDMARK_ALIASES)) {
    const present = names.filter((x) => have.has(x));
    if (present.length) keys.push({ key: alias, names: present });
  }
  keys.sort((a, b) => b.key.length - a.key.length);
  const out: string[] = [];
  let rest = raw;
  for (const k of keys) {
    if (rest.includes(' ' + k.key + ' ')) {
      for (const n of k.names) if (!out.includes(n)) out.push(n);
      rest = rest.split(' ' + k.key + ' ').join(' | ');
    }
  }
  return out;
}

const LANDMARK_ASK = /\b(show|point|where|find|locate|palpate|mark|landmark|landmarks|identify|feel)\b/;

// Typo tolerance: a word of 5 or more letters that is not a known name is changed to the one known name one change away
// (two for 8 or more letters; same first letter; nothing when two names are equally near).
const ATLAS_VOCAB = new WeakMap<AtlasIndex, { known: Set<string>; byFirst: Map<string, string[]> }>();
function atlasVocab(index: AtlasIndex) {
  let v = ATLAS_VOCAB.get(index);
  if (!v) {
    const known = new Set<string>();
    const add = (src: string) => { for (const w of (fold(norm(src)).match(/[a-z]{5,}/g) ?? [])) known.add(w); };
    for (const s of index.structures) add(s.name);
    for (const k of [...Object.keys(ALIASES), ...Object.keys(STRUCTURE_ALIASES)]) add(k);
    for (const { keys } of FACT_KEYS) for (const k of keys) add(k);
    const byFirst = new Map<string, string[]>();
    for (const w of known) byFirst.set(w[0], [...(byFirst.get(w[0]) ?? []), w]);
    v = { known, byFirst };
    ATLAS_VOCAB.set(index, v);
  }
  return v;
}
function nearWord(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d[i] = [i];
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
// Ordinary words that sit one letter from an anatomy name ("angle" and ankle, "valgus" and vagus, "corner" and cornea): never "corrected".
const KEEP_WORDS = new Set(['angle', 'angles', 'angled', 'valgus', 'varus', 'corner', 'corners', 'lateral', 'laterally']);
function fixAtlasTypos(text: string, index: AtlasIndex) {
  const { known, byFirst } = atlasVocab(index);
  return text.replace(/[A-Za-z]{5,}/g, (word) => {
    const w = fold(word.toLowerCase());
    if (known.has(w) || known.has(word.toLowerCase()) || KEEP_WORDS.has(w)) return word;
    const max = w.length >= 8 ? 2 : 1;
    let best = max + 1;
    let pick: string[] = [];
    for (const k of byFirst.get(w[0]) ?? []) {
      const dd = nearWord(w, k, max);
      if (dd < best) { best = dd; pick = [k]; } else if (dd === best && dd <= max) pick.push(k);
    }
    return pick.length === 1 ? pick[0] : word;
  });
}

export function answerAtlas(text: string, index: AtlasIndex): AtlasAnswer | undefined {
  const exact = answerAtlasExact(text, index);
  if (exact) return exact;
  const fixed = fixAtlasTypos(text, index);
  return fixed === text ? undefined : answerAtlasExact(fixed, index);
}

function answerAtlasExact(text: string, index: AtlasIndex): AtlasAnswer | undefined {
  const t = norm(text);
  if (t.length < 3) return undefined;
  // A clinical lesion ("wrist drop", "Erb's palsy", "L5 radiculopathy"): the injured nerve traced, the site marked,
  // the paralysed muscles grey and the numb skin red; the lesion card gives reflexes, signs and tests.
  const les = findLesion(text);
  if (les) {
    if (factRegion(index.region) !== factRegion(les.region) && index.region !== les.region) return { region: les.region, understood: les.title };
    const has = (n: string) => index.structures.filter((x) => x.name === n || x.name === `${n} (right)`).map((x) => x.name);
    const nerves = les.nerves.flatMap(has);
    const weak = les.weak.flatMap((id) => {
      const f = MUSCLE_FACTS.find((x) => x.id === id && x.region === factRegion(index.region)) ?? MUSCLE_FACTS.find((x) => x.id === id);
      return f ? musclesOf(f, index) : [];
    });
    const numb = [...(les.numbNerves ?? []).flatMap((n) => has(`${n} (cutaneous area)`)), ...(les.numbLevels ?? []).flatMap((l) => has(`${l} dermatome`))];
    const site = les.siteLandmark && (index.landmarks ?? []).some((l) => l.name === les.siteLandmark) ? [les.siteLandmark] : [];
    const systems = uniq<AtlasSystem>(['bone', 'muscle', ...(nerves.length ? (['nerve'] as AtlasSystem[]) : []), ...(les.numbNerves?.length ? (['cutaneous'] as AtlasSystem[]) : []), ...(les.numbLevels?.length ? (['dermatome'] as AtlasSystem[]) : [])]);
    return {
      view: { systems, focus: uniq([...nerves, ...weak, ...numb]), trace: nerves.filter((n) => index.structures.some((x) => x.name === n && x.system === 'nerve')).slice(0, 4), attach: [], landmarks: site, lesion: les.id, weak, numb, lesionSite: site[0], caption: les.title },
      understood: les.title,
    };
  }
  // A root examined ("test C6"): its dermatome, key sensory point, key muscles and reflex together.
  const ex = examLevel(text);
  if (ex) {
    const derm = index.structures.filter((x) => x.system === 'dermatome' && x.name.replace(/ \((left|right)\)$/, '') === `${ex.level} dermatome`).map((x) => x.name);
    const point = (index.landmarks ?? []).some((l) => l.name === `${ex.level} key sensory point`) ? [`${ex.level} key sensory point`] : [];
    if (!derm.length && !point.length && factRegion(index.region) !== ex.region) {
      return { region: ex.region, understood: `${ex.level} (examined in the ${ex.region.replace('-', ' ')} view)` };
    }
    const muscles = (ex.facts ?? []).flatMap((id) => {
      const f = MUSCLE_FACTS.find((x) => x.id === id && x.region === factRegion(index.region)) ?? MUSCLE_FACTS.find((x) => x.id === id);
      return f ? musclesOf(f, index) : [];
    });
    const parts = [`${ex.level}: key sensory point ${ex.keyPoint}`];
    if (ex.keyMuscle) parts.push(`key muscles ${ex.keyMuscle}${ex.lasts ? ` (Last's: ${ex.lasts})` : ''}`);
    else if (ex.lasts) parts.push(`Last's: ${ex.lasts}`);
    if (ex.reflex) parts.push(`reflex ${ex.reflex}`);
    return {
      view: { systems: uniq<AtlasSystem>(['bone', 'dermatome', ...(muscles.length ? (['muscle'] as AtlasSystem[]) : [])]), focus: [...derm, ...muscles], trace: [], attach: [], landmarks: point, exam: ex.level, caption: parts.join(' · ').slice(0, 300) },
      understood: `${ex.level} root examination`,
    };
  }
  // The skin a named nerve supplies ("skin supplied by the median nerve", "sensory supply of the ulnar nerve").
  if (/\b(skin|cutaneous|sensory|sensation|numb\w*|sensibility)\b/.test(t)) {
    const areas = index.structures.filter((x) => x.system === 'cutaneous');
    const hit = areas.filter((x) => {
      const base = norm(x.name.replace(/ \(cutaneous area\).*$/i, '').replace(/ \((left|right)\)$/, ''));
      const short = base.replace(/ \(.*\)$/, '').replace(/ nerves?$/, '');
      return t.includes(base) || (short.length > 4 && t.includes(short + ' nerve'));
    });
    if (hit.length) {
      const nerves = uniq(hit.map((x) => x.name.replace(/ \(cutaneous area\).*$/i, '')));
      const courses = index.structures.filter((x) => x.system === 'nerve' && nerves.some((n) => x.name.replace(/ \((left|right)\)$/, '') === n)).map((x) => x.name);
      return {
        view: { systems: ['bone', 'cutaneous', ...(courses.length ? (['nerve'] as const) : [])], focus: [...hit.map((x) => x.name), ...courses], trace: courses.slice(0, 2), attach: [], caption: `Skin supplied by the ${nerves.join(', ').toLowerCase()}`.slice(0, 200) },
        understood: `${nerves.join(', ')}: skin area`,
      };
    }
  }
  // Bony landmarks ("show the ASIS", "where is the greater trochanter"): a marker on the bone, named. A
  // landmark said on its own counts too, unless the sentence is about a muscle's supply or attachments.
  const lms = findLandmarks(text, index);
  if (lms.length && (LANDMARK_ASK.test(t) || !/\b(nerve|supply|artery|blood|origin|insertion|attach\w*|arises|inserted)\b/.test(t))) {
    const bones = uniq((index.landmarks ?? []).filter((l) => lms.includes(l.name)).map((l) => l.bone));
    const keyPts = lms.some((n) => / key sensory point$/.test(n));
    return {
      view: { systems: keyPts ? ['bone', 'dermatome'] : ['bone'], focus: bones, trace: [], attach: [], landmarks: lms, caption: keyPts ? lms.join(', ') + ' (ISNCSCI)' : lms.join(', ') + ' (bony landmark' + (lms.length > 1 ? 's' : '') + ')' },
      understood: lms.join(', '),
    };
  }
  const wantsBlood = BLOOD_WORDS.test(t);
  const wantsVein = VEIN_WORDS.test(t);
  const wantsNerve = NERVE_WORDS.test(t) && !(wantsBlood && !/\bnerve|innervat/.test(t));
  const wantsAttach = ATTACH_WORDS.test(t);
  const wantsCourse = COURSE_WORDS.test(t);

  const facts = findFacts(text, index.region);
  if (facts.length) {
    const here = facts.filter((f) => f.region === factRegion(index.region));
    if (!here.length) return { region: facts[0].region, understood: facts[0].label };
    let focus: string[] = [];
    let trace: string[] = [];
    let attach: string[] = [];
    const lines: string[] = [];
    for (const f of here.slice(0, 4)) {
      const muscles = musclesOf(f, index);
      focus.push(...muscles);
      if (wantsNerve || (!wantsBlood && !wantsAttach && !wantsVein)) {
        const nerves = exists(index, f.nerves);
        if (wantsNerve) {
          for (const n of nerves) trace.push(...courseOf(n, index));
        }
        // Say so when the nerve is not drawn in the 3D model (so nothing lights up), rather than showing nothing.
        lines.push(`${f.label}: ${f.nerveText} (${f.roots})${wantsNerve && !nerves.length ? ' (nerve not drawn in this 3D model)' : ''}`);
      }
      if (wantsBlood) {
        const arts = exists(index, f.arteries ?? []);
        for (const a of arts) trace.push(...courseOf(a, index));
        lines.push(`${f.label}: ${f.arteryText ?? 'blood supply not listed yet'}`);
      }
      if (wantsAttach) {
        attach.push(...muscles);
        if (!lines.length) lines.push(`${f.label}: origin (red) and insertion (blue)`);
      }
    }
    trace = uniq(trace);
    focus = uniq([...focus, ...trace]);
    attach = uniq(attach);
    const systems = uniq<AtlasSystem>(['bone', ...systemsOf(index, focus)]);
    return {
      view: { systems, focus, trace, attach, caption: lines.join(' · ').slice(0, 200) },
      understood: here.map((f) => f.label).join(', ') + (wantsNerve ? ' and nerve supply' : wantsBlood ? ' and blood supply' : wantsAttach ? ' attachments' : ''),
      // The perineal muscles show best from below (the lithotomy view).
      look: here.some((f) => PERINEAL.has(f.id)) ? ([0, -1, 0.35] as [number, number, number]) : undefined,
    };
  }

  const found = findStructures(text, index);
  if (!found.length) return undefined;
  let focus: string[] = [];
  let trace: string[] = [];
  const lines: string[] = [];
  for (const s of found.slice(0, 80)) {
    focus.push(s.name);
    if (s.system === 'nerve' || s.system === 'artery' || s.system === 'vein') {
      trace.push(...courseOf(s.name, index));
      if (s.system === 'nerve') {
        const sup = suppliedBy(s.name, index);
        if (sup.length && (wantsCourse || !wantsAttach)) {
          for (const f of sup) focus.push(...musclesOf(f, index));
          lines.push(`${s.name}: supplies ${sup.map((f) => f.label.split(' (')[0].toLowerCase()).join(', ')}`);
        } else lines.push(s.name);
      } else lines.push(s.name);
    } else lines.push(s.name);
  }
  // One line per structure, not per side; brain parts get what they do.
  const plain = (l: string) => l.replace(/ \((left|right)\)/g, '');
  const tidy = uniq(lines.map(plain)).map((l) => {
    const f = brainFact(l);
    return f ? `${l.replace(/\s*\([^)]*\)/g, '')}: ${f}` : l;
  });
  lines.length = 0;
  lines.push(...tidy);
  trace = uniq(trace);
  focus = uniq([...focus, ...trace]);
  const systems = uniq<AtlasSystem>(['bone', ...systemsOf(index, focus)]);
  const lobes = lobesIn(text, index);
  if (lobes.length) {
    const parts = (g: string) =>
      uniq(index.structures.filter((s) => s.group === g).map((s) => s.name.replace(/ \((left|right)\)$/, '').replace(/\s*\([^)]*\)/g, '').toLowerCase()));
    return {
      view: { systems, focus, trace, attach: [], caption: lobes.map((g) => `${g}: ${parts(g).join(', ')}`).join(' · ').slice(0, 200) },
      understood: lobes.map((g) => g.toLowerCase()).join(', '),
    };
  }
  const groups = groupsIn(text).filter((g) => index.structures.some((s) => g.match.test(s.name.replace(/ \((left|right)\)$/, ''))));
  if (groups.length) {
    const onlyG = groups.filter((g) => g.only);
    if (onlyG.length) {
      // The inner ear sits inside the petrous bone: show just its parts (not the long nerves that share a name).
      const names = index.structures.filter((st) => onlyG.some((g) => g.match.test(st.name.replace(/ \((left|right)\)$/, '')))).map((st) => st.name);
      return {
        view: { systems: onlyG[0].only!, focus: names, trace: [], attach: [], caption: groups.map((g) => g.caption).join(' · ').slice(0, 200) },
        understood: groups.map((g) => g.say[0]).join(', '),
        look: groups.find((g) => g.look)?.look,
      };
    }
    return {
      view: { systems, focus, trace, attach: [], caption: groups.map((g) => g.caption).join(' · ').slice(0, 200) },
      understood: groups.map((g) => g.say[0]).join(', '),
      look: groups.find((g) => g.look)?.look,
    };
  }
  return { view: { systems, focus, trace, attach: [], caption: lines.join(' · ').slice(0, 200) }, understood: uniq(found.map((s) => plain(s.name))).join(', ') };
}
