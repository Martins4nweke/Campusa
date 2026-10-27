// Nerve and blood supply of the muscles in the atlas regions, for "nerve to deltoid", "blood supply to
// biceps" and the information card. Standard textbook anatomy (e.g. Moore, Clinically Oriented Anatomy);
// status Illustrative until a reviewer verifies each row (variation between people is common, and some
// sources give different spinal roots).
//
// `match` finds the atlas structures of the muscle (several parts, e.g. the three parts of deltoid).
// `nerves` / `arteries` are atlas structure names, so they can be shown and traced; the text fields are
// what the card says, and also cover nerves or vessels the atlas does not contain (e.g. accessory nerve).

export interface MuscleFact {
  id: string;
  label: string;
  region: 'upper-limb' | 'lower-limb' | 'spine' | 'head-neck' | 'thorax' | 'abdomen' | 'pelvis';
  match: RegExp;
  nerveText: string;
  roots: string;
  nerves: string[];
  arteryText?: string;
  arteries?: string[];
}

const UL = 'upper-limb' as const;
const LL = 'lower-limb' as const;
const SP = 'spine' as const;
const HN = 'head-neck' as const;
const TH = 'thorax' as const;
const AB = 'abdomen' as const;
const PV = 'pelvis' as const;

export const MUSCLE_FACTS: MuscleFact[] = [
  // ---- Shoulder girdle and shoulder ----
  { id: 'deltoid', label: 'Deltoid', region: UL, match: /deltoid muscle/i, nerveText: 'Axillary nerve', roots: 'C5–C6', nerves: ['Axillary nerve', 'Muscular branches of axillary nerve'], arteryText: 'Posterior circumflex humeral artery', arteries: ['Posterior circumflex humeral artery'] },
  { id: 'supraspinatus', label: 'Supraspinatus', region: UL, match: /^supraspinatus muscle/i, nerveText: 'Suprascapular nerve', roots: 'C5–C6', nerves: ['Suprascapular nerve'], arteryText: 'Suprascapular artery' },
  { id: 'infraspinatus', label: 'Infraspinatus', region: UL, match: /^infraspinatus muscle/i, nerveText: 'Suprascapular nerve', roots: 'C5–C6', nerves: ['Suprascapular nerve'], arteryText: 'Suprascapular and circumflex scapular arteries', arteries: ['Circumflex scapular artery'] },
  { id: 'teres-minor', label: 'Teres minor', region: UL, match: /^teres minor/i, nerveText: 'Axillary nerve', roots: 'C5–C6', nerves: ['Axillary nerve'], arteryText: 'Circumflex scapular artery', arteries: ['Circumflex scapular artery'] },
  { id: 'subscapularis', label: 'Subscapularis', region: UL, match: /^subscapularis muscle/i, nerveText: 'Upper and lower subscapular nerves', roots: 'C5–C6', nerves: ['Superior subscapular nerve', 'Inferior subscapular nerve'], arteryText: 'Subscapular artery', arteries: ['Subscapular artery'] },
  { id: 'teres-major', label: 'Teres major', region: UL, match: /^teres major/i, nerveText: 'Lower subscapular nerve', roots: 'C5–C7 (mainly C5, C6)', nerves: ['Inferior subscapular nerve'], arteryText: 'Circumflex scapular artery', arteries: ['Circumflex scapular artery'] },
  { id: 'latissimus', label: 'Latissimus dorsi', region: UL, match: /latissimus dorsi/i, nerveText: 'Thoracodorsal nerve', roots: 'C6–C8', nerves: ['Thoracodorsal nerve'], arteryText: 'Thoracodorsal artery', arteries: ['Thoracodorsal artery'] },
  { id: 'trapezius', label: 'Trapezius', region: UL, match: /trapezius muscle/i, nerveText: 'Accessory nerve (CN XI), with sensory fibres from C3–C4', roots: 'CN XI; C3–C4', nerves: ['Accessory nerve (XI)'], arteryText: 'Transverse cervical artery' },
  { id: 'levator-scapulae', label: 'Levator scapulae', region: UL, match: /^levator scapulae/i, nerveText: 'Dorsal scapular nerve and cervical nerves', roots: 'C3–C5', nerves: ['Dorsal scapular nerve'], arteryText: 'Dorsal scapular artery' },
  { id: 'rhomboids', label: 'Rhomboid major and minor', region: UL, match: /^rhomboid (major|minor)/i, nerveText: 'Dorsal scapular nerve', roots: 'C4–C5 (mainly C5)', nerves: ['Dorsal scapular nerve'], arteryText: 'Dorsal scapular artery' },
  { id: 'serratus-anterior', label: 'Serratus anterior', region: UL, match: /^serratus anterior/i, nerveText: 'Long thoracic nerve', roots: 'C5–C7', nerves: ['Long thoracic nerve'], arteryText: 'Lateral thoracic artery', arteries: ['Lateral thoracic artery'] },
  { id: 'pectoralis-major', label: 'Pectoralis major', region: UL, match: /pectoralis major/i, nerveText: 'Lateral and medial pectoral nerves', roots: 'C5–T1', nerves: ['Lateral pectoral nerve', 'Medial pectoral nerve'], arteryText: 'Thoraco-acromial artery (pectoral branch)' },
  { id: 'pectoralis-minor', label: 'Pectoralis minor', region: UL, match: /^pectoralis minor/i, nerveText: 'Medial and lateral pectoral nerves (mainly the medial, which pierces it)', roots: 'C6–C8', nerves: ['Medial pectoral nerve', 'Lateral pectoral nerve'], arteryText: 'Thoraco-acromial artery (pectoral branch)' },
  { id: 'subclavius', label: 'Subclavius', region: UL, match: /^subclavius/i, nerveText: 'Nerve to subclavius', roots: 'C5–C6', nerves: ['Subclavian nerve'] },
  // ---- Arm ----
  { id: 'biceps', label: 'Biceps brachii', region: UL, match: /biceps brachii/i, nerveText: 'Musculocutaneous nerve', roots: 'C5–C6', nerves: ['Musculocutaneous nerve'], arteryText: 'Brachial artery (muscular branches)', arteries: ['Brachial artery'] },
  { id: 'coracobrachialis', label: 'Coracobrachialis', region: UL, match: /^coracobrachialis/i, nerveText: 'Musculocutaneous nerve', roots: 'C5–C7 (mainly C5, C6)', nerves: ['Musculocutaneous nerve'], arteryText: 'Brachial artery', arteries: ['Brachial artery'] },
  { id: 'brachialis', label: 'Brachialis', region: UL, match: /^brachialis/i, nerveText: 'Musculocutaneous nerve (and a small branch of the radial nerve)', roots: 'C5–C6', nerves: ['Musculocutaneous nerve'], arteryText: 'Brachial artery', arteries: ['Brachial artery'] },
  { id: 'triceps', label: 'Triceps brachii', region: UL, match: /triceps brachii/i, nerveText: 'Radial nerve', roots: 'C6–C8 (mainly C7, C8)', nerves: ['Radial nerve', 'Muscular branches of radial nerve'], arteryText: 'Deep brachial artery', arteries: ['Deep brachial artery'] },
  { id: 'anconeus', label: 'Anconeus', region: UL, match: /^anconeus/i, nerveText: 'Radial nerve', roots: 'C7–T1 (mainly C7, C8)', nerves: ['Radial nerve'], arteryText: 'Middle collateral artery', arteries: ['Middle collateral artery'] },
  // ---- Forearm, anterior ----
  { id: 'pronator-teres', label: 'Pronator teres', region: UL, match: /pronator teres/i, nerveText: 'Median nerve', roots: 'C6–C7', nerves: ['Median nerve'], arteryText: 'Ulnar and radial arteries', arteries: ['Ulnar artery'] },
  { id: 'fcr', label: 'Flexor carpi radialis', region: UL, match: /^flexor carpi radialis/i, nerveText: 'Median nerve', roots: 'C6–C7', nerves: ['Median nerve'], arteryText: 'Radial artery', arteries: ['Radial artery'] },
  { id: 'palmaris-longus', label: 'Palmaris longus', region: UL, match: /^palmaris longus/i, nerveText: 'Median nerve', roots: 'C7–C8', nerves: ['Median nerve'], arteryText: 'Ulnar artery', arteries: ['Ulnar artery'] },
  { id: 'fcu', label: 'Flexor carpi ulnaris', region: UL, match: /flexor carpi ulnaris/i, nerveText: 'Ulnar nerve', roots: 'C7–T1 (mainly C7, C8)', nerves: ['Ulnar nerve'], arteryText: 'Ulnar artery', arteries: ['Ulnar artery'] },
  { id: 'fds', label: 'Flexor digitorum superficialis', region: UL, match: /flexor digitorum superficialis/i, nerveText: 'Median nerve', roots: 'C7–T1 (mainly C7, C8)', nerves: ['Median nerve'], arteryText: 'Ulnar and radial arteries', arteries: ['Ulnar artery', 'Radial artery'] },
  { id: 'fdp', label: 'Flexor digitorum profundus', region: UL, match: /^flexor digitorum profundus/i, nerveText: 'Medial part: ulnar nerve. Lateral part: anterior interosseous nerve (median)', roots: 'C7–T1 (mainly C8)', nerves: ['Ulnar nerve', 'Anterior interosseous nerve of forearm'], arteryText: 'Ulnar and anterior interosseous arteries', arteries: ['Ulnar artery', 'Common interosseous artery'] },
  { id: 'fpl', label: 'Flexor pollicis longus', region: UL, match: /^flexor pollicis longus/i, nerveText: 'Anterior interosseous nerve (median)', roots: 'C8–T1', nerves: ['Anterior interosseous nerve of forearm'], arteryText: 'Anterior interosseous artery', arteries: ['Common interosseous artery'] },
  { id: 'pronator-quadratus', label: 'Pronator quadratus', region: UL, match: /^pronator quadratus/i, nerveText: 'Anterior interosseous nerve (median)', roots: 'C8–T1', nerves: ['Anterior interosseous nerve of forearm'], arteryText: 'Anterior interosseous artery', arteries: ['Common interosseous artery'] },
  // ---- Forearm, posterior ----
  { id: 'brachioradialis', label: 'Brachioradialis', region: UL, match: /^brachioradialis/i, nerveText: 'Radial nerve', roots: 'C5–C6', nerves: ['Radial nerve'], arteryText: 'Radial recurrent artery', arteries: ['Radial artery'] },
  { id: 'ecrl', label: 'Extensor carpi radialis longus', region: UL, match: /^extensor carpi radialis longus/i, nerveText: 'Radial nerve', roots: 'C6–C7', nerves: ['Radial nerve'], arteryText: 'Radial artery', arteries: ['Radial artery'] },
  { id: 'ecrb', label: 'Extensor carpi radialis brevis', region: UL, match: /^extensor carpi radialis brevis/i, nerveText: 'Deep branch of radial nerve', roots: 'C6–C8 (mainly C7)', nerves: ['Deep branch of radial nerve'], arteryText: 'Radial artery', arteries: ['Radial artery'] },
  { id: 'supinator', label: 'Supinator', region: UL, match: /^supinator/i, nerveText: 'Deep branch of radial nerve', roots: 'C5–C6', nerves: ['Deep branch of radial nerve'], arteryText: 'Recurrent interosseous artery', arteries: ['Recurrent interosseous artery'] },
  { id: 'ext-digitorum', label: 'Extensor digitorum', region: UL, match: /^extensor digitorum$|^extensor digitorum muscle/i, nerveText: 'Posterior interosseous nerve (radial)', roots: 'C7–C8', nerves: ['Posterior interosseous nerve of forearm'], arteryText: 'Posterior interosseous artery', arteries: ['Posterior interosseous artery'] },
  { id: 'edm', label: 'Extensor digiti minimi', region: UL, match: /^extensor digiti minimi/i, nerveText: 'Posterior interosseous nerve (radial)', roots: 'C7–C8', nerves: ['Posterior interosseous nerve of forearm'], arteryText: 'Posterior interosseous artery', arteries: ['Posterior interosseous artery'] },
  { id: 'ecu', label: 'Extensor carpi ulnaris', region: UL, match: /extensor carpi ulnaris/i, nerveText: 'Posterior interosseous nerve (radial)', roots: 'C6–C8 (mainly C7)', nerves: ['Posterior interosseous nerve of forearm'], arteryText: 'Posterior interosseous artery', arteries: ['Posterior interosseous artery'] },
  { id: 'thumb-extensors', label: 'Abductor pollicis longus and the thumb extensors', region: UL, match: /^(abductor pollicis longus|extensor pollicis (brevis|longus))/i, nerveText: 'Posterior interosseous nerve (radial)', roots: 'C7–C8', nerves: ['Posterior interosseous nerve of forearm'], arteryText: 'Posterior interosseous artery', arteries: ['Posterior interosseous artery'] },
  { id: 'extensor-indicis', label: 'Extensor indicis', region: UL, match: /^extensor indicis/i, nerveText: 'Posterior interosseous nerve (radial)', roots: 'C7–C8', nerves: ['Posterior interosseous nerve of forearm'], arteryText: 'Posterior interosseous artery', arteries: ['Posterior interosseous artery'] },
  // ---- Hand ----
  { id: 'thenar', label: 'Thenar muscles (abductor pollicis brevis, opponens pollicis, flexor pollicis brevis superficial head)', region: UL, match: /^(abductor pollicis brevis|opponens pollicis|superficial head of flexor pollicis brevis)/i, nerveText: 'Recurrent branch of the median nerve', roots: 'C8–T1', nerves: ['Median nerve', 'Muscular branches of median nerve'], arteryText: 'Superficial palmar branch of the radial artery', arteries: ['Radial artery'] },
  { id: 'adductor-pollicis', label: 'Adductor pollicis (and deep head of flexor pollicis brevis)', region: UL, match: /adductor pollicis|deep head of flexor pollicis brevis/i, nerveText: 'Deep branch of ulnar nerve', roots: 'C8–T1', nerves: ['Ulnar nerve', 'Deep branch of ulnar nerve'], arteryText: 'Deep palmar arch', arteries: ['Deep palmar arch'] },
  { id: 'hypothenar', label: 'Hypothenar muscles', region: UL, match: /(abductor|flexor) digiti minimi of hand|opponens digiti minimi muscle of hand/i, nerveText: 'Deep branch of ulnar nerve', roots: 'C8–T1', nerves: ['Ulnar nerve', 'Deep branch of ulnar nerve'], arteryText: 'Ulnar artery (deep palmar branch)', arteries: ['Ulnar artery'] },
  { id: 'lumbricals-hand', label: 'Lumbricals of the hand', region: UL, match: /lumbrical muscles of hand/i, nerveText: '1st and 2nd: median nerve. 3rd and 4th: deep branch of ulnar nerve', roots: 'C8–T1', nerves: ['Median nerve', 'Deep branch of ulnar nerve'], arteryText: 'Superficial and deep palmar arches', arteries: ['Superficial palmar arch', 'Deep palmar arch'] },
  { id: 'interossei-hand', label: 'Interossei of the hand', region: UL, match: /(dorsal interossei muscles of hand|palmar interossei)/i, nerveText: 'Deep branch of ulnar nerve', roots: 'C8–T1', nerves: ['Ulnar nerve', 'Deep branch of ulnar nerve'], arteryText: 'Deep palmar arch and metacarpal arteries', arteries: ['Deep palmar arch', 'Palmar metacarpal arteries'] },

  // ---- Hip and gluteal region ----
  { id: 'gluteus-maximus', label: 'Gluteus maximus', region: LL, match: /^gluteus maximus/i, nerveText: 'Inferior gluteal nerve', roots: 'L5–S2', nerves: ['Inferior gluteal nerve'], arteryText: 'Inferior and superior gluteal arteries', arteries: ['Inferior gluteal artery', 'Superior gluteal artery'] },
  { id: 'gluteus-medius-minimus', label: 'Gluteus medius and minimus', region: LL, match: /^gluteus (medius|minimus)/i, nerveText: 'Superior gluteal nerve', roots: 'L4–S1', nerves: ['Superior gluteal nerve'], arteryText: 'Superior gluteal artery', arteries: ['Superior gluteal artery'] },
  { id: 'tfl', label: 'Tensor fasciae latae', region: LL, match: /tensor fasciae latae/i, nerveText: 'Superior gluteal nerve', roots: 'L4–S1', nerves: ['Superior gluteal nerve'], arteryText: 'Superior gluteal and lateral circumflex femoral arteries', arteries: ['Superior gluteal artery', 'Lateral circumflex femoral artery'] },
  { id: 'piriformis', label: 'Piriformis', region: LL, match: /^piriformis muscle/i, nerveText: 'Nerve to piriformis', roots: 'S1–S2', nerves: ['Nerve to piriformis muscle'], arteryText: 'Superior and inferior gluteal arteries', arteries: ['Superior gluteal artery', 'Inferior gluteal artery'] },
  { id: 'obturator-internus', label: 'Obturator internus and superior gemellus', region: LL, match: /^(obturator internus|superior gemellus)/i, nerveText: 'Nerve to obturator internus', roots: 'L5–S2', nerves: ['Nerve to obturator internus'], arteryText: 'Internal pudendal and obturator arteries', arteries: ['Obturator artery'] },
  { id: 'quadratus-femoris', label: 'Quadratus femoris and inferior gemellus', region: LL, match: /^(quadratus femoris|inferior gemellus)/i, nerveText: 'Nerve to quadratus femoris', roots: 'L4–S1', nerves: ['Nerve to quadratus femoris muscle'], arteryText: 'Medial circumflex femoral artery', arteries: ['Medial circumflex femoral artery'] },
  { id: 'obturator-externus', label: 'Obturator externus', region: LL, match: /^obturator externus/i, nerveText: 'Obturator nerve', roots: 'L3–L4', nerves: ['Obturator nerve', 'Posterior branch of obturator nerve'], arteryText: 'Obturator artery', arteries: ['Obturator artery'] },
  { id: 'iliopsoas', label: 'Iliopsoas (psoas major and iliacus)', region: LL, match: /^(psoas major|iliacus)/i, nerveText: 'Psoas major: anterior rami of L1–L3. Iliacus: femoral nerve (L2–L3)', roots: 'L1–L3', nerves: ['Femoral nerve'], arteryText: 'Lumbar arteries and iliolumbar artery', arteries: ['Iliacus branch of iliolumbar artery'] },
  // ---- Thigh ----
  { id: 'sartorius', label: 'Sartorius', region: LL, match: /^sartorius/i, nerveText: 'Femoral nerve', roots: 'L2–L4 (mainly L2, L3)', nerves: ['Femoral nerve'], arteryText: 'Femoral artery', arteries: ['Femoral artery'] },
  { id: 'quadriceps', label: 'Quadriceps femoris (rectus femoris and the vasti)', region: LL, match: /^(rectus femoris|vastus (lateralis|medialis|intermedius))/i, nerveText: 'Femoral nerve', roots: 'L2–L4 (mainly L3, L4)', nerves: ['Femoral nerve'], arteryText: 'Lateral circumflex femoral and deep femoral arteries', arteries: ['Lateral circumflex femoral artery', 'Deep femoral artery'] },
  { id: 'pectineus', label: 'Pectineus', region: LL, match: /^pectineus/i, nerveText: 'Femoral nerve (sometimes also obturator nerve)', roots: 'L2–L3', nerves: ['Femoral nerve'], arteryText: 'Medial circumflex femoral artery', arteries: ['Medial circumflex femoral artery'] },
  { id: 'adductors', label: 'Adductor longus, brevis and gracilis', region: LL, match: /^(adductor (longus|brevis)|gracilis)/i, nerveText: 'Obturator nerve', roots: 'L2–L4 (mainly L2, L3)', nerves: ['Obturator nerve', 'Anterior branch of obturator nerve'], arteryText: 'Deep femoral and obturator arteries', arteries: ['Deep femoral artery', 'Obturator artery'] },
  { id: 'adductor-magnus', label: 'Adductor magnus', region: LL, match: /^adductor (magnus|minimus)/i, nerveText: 'Adductor part: obturator nerve (L2–L4). Hamstring part: tibial part of sciatic nerve (L4)', roots: 'L2–L4', nerves: ['Obturator nerve', 'Sciatic nerve'], arteryText: 'Deep femoral artery (perforating branches)', arteries: ['Perforating femoral arteries'] },
  { id: 'hamstrings', label: 'Hamstrings (semitendinosus, semimembranosus, long head of biceps femoris)', region: LL, match: /^(semitendinosus|semimembranosus|long head of biceps femoris)/i, nerveText: 'Tibial part of sciatic nerve', roots: 'L5–S2 (mainly L5, S1)', nerves: ['Sciatic nerve', 'Tibial nerve'], arteryText: 'Perforating branches of deep femoral artery', arteries: ['Perforating femoral arteries'] },
  { id: 'biceps-femoris-short', label: 'Short head of biceps femoris', region: LL, match: /^short head of biceps femoris/i, nerveText: 'Common fibular part of sciatic nerve', roots: 'L5–S2 (mainly L5, S1)', nerves: ['Sciatic nerve', 'Common fibular nerve'], arteryText: 'Perforating femoral arteries', arteries: ['Perforating femoral arteries'] },
  // ---- Leg ----
  { id: 'anterior-leg', label: 'Anterior leg muscles (tibialis anterior, extensors, fibularis tertius)', region: LL, match: /^(tibialis anterior|extensor digitorum longus|extensor hallucis longus|fibularis tertius)/i, nerveText: 'Deep fibular nerve', roots: 'L4–S1 (tibialis anterior mainly L4; toe extensors L5, S1)', nerves: ['Common fibular nerve', 'Deep fibular nerve'], arteryText: 'Anterior tibial artery', arteries: ['Anterior tibial artery'] },
  { id: 'lateral-leg', label: 'Fibularis longus and brevis', region: LL, match: /^fibularis (longus|brevis)/i, nerveText: 'Superficial fibular nerve', roots: 'L5–S2 (mainly L5, S1)', nerves: ['Common fibular nerve', 'Superficial fibular nerve'], arteryText: 'Fibular artery', arteries: ['Fibular artery'] },
  { id: 'triceps-surae', label: 'Triceps surae (gastrocnemius and soleus) and plantaris', region: LL, match: /gastrocnemius|^soleus|^plantaris/i, nerveText: 'Tibial nerve', roots: 'S1–S2', nerves: ['Tibial nerve'], arteryText: 'Popliteal and posterior tibial arteries (sural branches)', arteries: ['Popliteal artery', 'Posterior tibial artery'] },
  { id: 'popliteus', label: 'Popliteus', region: LL, match: /^popliteus/i, nerveText: 'Tibial nerve', roots: 'L4–S1', nerves: ['Tibial nerve'], arteryText: 'Inferior genicular arteries', arteries: ['Inferior medial genicular artery', 'Inferior lateral genicular artery'] },
  { id: 'deep-posterior-leg', label: 'Tibialis posterior and the long toe flexors', region: LL, match: /^(tibialis posterior|flexor digitorum longus|flexor hallucis longus)/i, nerveText: 'Tibial nerve', roots: 'L4–S3 (tibialis posterior mainly L4; toe flexors S1, S2)', nerves: ['Tibial nerve'], arteryText: 'Posterior tibial and fibular arteries', arteries: ['Posterior tibial artery', 'Fibular artery'] },
  // ---- Foot ----
  { id: 'dorsum-foot', label: 'Extensor digitorum brevis and extensor hallucis brevis', region: LL, match: /^extensor (digitorum|hallucis) brevis/i, nerveText: 'Deep fibular nerve', roots: 'S1–S2', nerves: ['Deep fibular nerve', 'Muscular branches of deep fibular nerve'], arteryText: 'Dorsalis pedis artery (lateral tarsal artery)', arteries: ['Dorsalis pedis artery', 'Lateral tarsal artery'] },
  { id: 'medial-plantar', label: 'Abductor hallucis, flexor digitorum brevis, flexor hallucis brevis', region: LL, match: /^(abductor hallucis|flexor digitorum brevis|(medial|lateral) head of flexor hallucis brevis)/i, nerveText: 'Medial plantar nerve', roots: 'S2–S3', nerves: ['Tibial nerve', 'Medial plantar nerve'], arteryText: 'Medial plantar artery', arteries: ['Medial plantar artery'] },
  { id: 'lateral-plantar', label: 'Quadratus plantae, adductor hallucis, the fifth-toe muscles and interossei of the foot', region: LL, match: /^(quadratus plantae|(oblique|transverse) head of adductor hallucis|abductor digiti minimi of foot|flexor digiti minimi of foot|opponens digiti minimi muscle of foot|dorsal interossei muscles of foot|plantar interossei)/i, nerveText: 'Lateral plantar nerve', roots: 'S2–S3', nerves: ['Tibial nerve', 'Lateral plantar nerve'], arteryText: 'Lateral plantar artery and plantar arch', arteries: ['Lateral plantar artery', 'Plantar arch'] },
  { id: 'lumbricals-foot', label: 'Lumbricals of the foot', region: LL, match: /lumbrical muscles of foot/i, nerveText: '1st: medial plantar nerve. 2nd–4th: lateral plantar nerve', roots: 'S2–S3', nerves: ['Medial plantar nerve', 'Lateral plantar nerve'], arteryText: 'Plantar metatarsal arteries', arteries: ['Plantar metatarsal arteries'] },

  // ---- Back ----
  { id: 'erector-spinae', label: 'Erector spinae (iliocostalis, longissimus, spinalis)', region: SP, match: /^(iliocostalis|longissimus|spinalis) /i, nerveText: 'Posterior rami of the spinal nerves', roots: 'Segmental', nerves: ['Posterior rami of spinal nerves'], arteryText: 'Posterior branches of the intercostal and lumbar arteries' },
  { id: 'transversospinales', label: 'Transversospinales (semispinalis, multifidus, rotatores)', region: SP, match: /^(semispinalis|multifidus|rotatores)/i, nerveText: 'Posterior rami of the spinal nerves', roots: 'Segmental', nerves: ['Posterior rami of spinal nerves'], arteryText: 'Posterior branches of the intercostal and lumbar arteries' },
  { id: 'segmental-back', label: 'Interspinales and intertransversarii', region: SP, match: /^(interspinales|dorsal parts of lateral intertransversarii|ventral parts of lateral intertransversarii)/i, nerveText: 'Posterior rami (intertransversarii lumborum: also anterior rami)', roots: 'Segmental', nerves: ['Posterior rami of spinal nerves'] },
  { id: 'splenius', label: 'Splenius capitis and cervicis', region: SP, match: /^splenius/i, nerveText: 'Posterior rami of the middle cervical nerves', roots: 'C3–C6', nerves: ['Posterior rami of spinal nerves'] },
  { id: 'suboccipital', label: 'Suboccipital muscles', region: SP, match: /^(obliquus (inferior|superior) capitis|rectus posterior (major|minor) capitis)/i, nerveText: 'Suboccipital nerve (posterior ramus of C1)', roots: 'C1', nerves: ['Suboccipital nerve'] },
  { id: 'quadratus-lumborum', label: 'Quadratus lumborum', region: SP, match: /^quadratus lumborum/i, nerveText: 'Anterior rami of T12–L4 (shown: the iliohypogastric and ilio-inguinal nerves from L1, which cross it)', roots: 'T12–L4', nerves: ['Iliohypogastric nerve', 'Ilio-inguinal nerve'] },
  { id: 'serratus-posterior', label: 'Serratus posterior superior and inferior', region: SP, match: /^serratus posterior/i, nerveText: 'Superior: intercostal nerves T2–T5. Inferior: T9–T12', roots: 'T2–T5; T9–T12', nerves: ['Intercostal nerves'] },
  { id: 'trapezius-back', label: 'Trapezius', region: SP, match: /trapezius muscle/i, nerveText: 'Accessory nerve (CN XI), with sensory fibres from C3–C4', roots: 'CN XI; C3–C4', nerves: ['Accessory nerve (XI)'] },
  { id: 'latissimus-back', label: 'Latissimus dorsi', region: SP, match: /latissimus dorsi/i, nerveText: 'Thoracodorsal nerve', roots: 'C6–C8', nerves: ['Thoracodorsal nerve'] },
  { id: 'rhomboids-back', label: 'Rhomboid major and minor', region: SP, match: /^rhomboid (major|minor)/i, nerveText: 'Dorsal scapular nerve', roots: 'C4–C5 (mainly C5)', nerves: ['Dorsal scapular nerve'] },
  { id: 'levator-scapulae-back', label: 'Levator scapulae', region: SP, match: /^levator scapulae/i, nerveText: 'Dorsal scapular nerve and cervical nerves', roots: 'C3–C5', nerves: ['Dorsal scapular nerve'] },
  // ---- Head and neck ----
  { id: 'facial-expression', label: 'Muscles of facial expression', region: HN, match: /^(frontalis|occipitalis|temporoparietalis|procerus|corrugator|nasalis|depressor septi|(orbital|palpebral) part of orbicularis oculi|orbicularis oris|levator labii|levator nasolabialis|levator anguli oris|zygomaticus|risorius|bucinator|depressor anguli oris|depressor labii|mentalis|platysma)/i, nerveText: 'Facial nerve (CN VII): temporal, zygomatic, buccal, marginal mandibular and cervical branches', roots: 'CN VII', nerves: ['Facial nerve (VII)', 'Temporal branches of facial nerve', 'Zygomatic branches of facial nerve', 'Buccal branches of facial nerve', 'Marginal mandibular branch of facial nerve', 'Cervical branch of facial nerve'], arteryText: 'Facial and superficial temporal arteries', arteries: ['Facial artery', 'Superficial temporal artery'] },
  { id: 'masseter', label: 'Masseter', region: HN, match: /(superficial|deep) part of masseter/i, nerveText: 'Masseteric nerve (mandibular nerve, CN V3)', roots: 'CN V3', nerves: ['Anterior division of mandibular nerve'], arteryText: 'Masseteric artery (maxillary artery), facial and transverse facial arteries', arteries: ['Maxillary artery', 'Transverse facial artery'] },
  { id: 'temporalis', label: 'Temporalis', region: HN, match: /^temporalis muscle/i, nerveText: 'Deep temporal nerves (mandibular nerve, CN V3)', roots: 'CN V3', nerves: ['Anterior division of mandibular nerve'], arteryText: 'Anterior and posterior deep temporal arteries (maxillary artery)', arteries: ['Anterior deep temporal artery', 'Posterior deep temporal artery'] },
  { id: 'medial-pterygoid', label: 'Medial pterygoid', region: HN, match: /^medial pterygoid/i, nerveText: 'Nerve to medial pterygoid (mandibular nerve, CN V3)', roots: 'CN V3', nerves: ['Trigeminal nerve (V)'], arteryText: 'Pterygoid branches of the maxillary artery', arteries: ['Maxillary artery'] },
  { id: 'lateral-pterygoid', label: 'Lateral pterygoid', region: HN, match: /head of lateral pterygoid/i, nerveText: 'Nerve to lateral pterygoid (anterior division of mandibular nerve, CN V3)', roots: 'CN V3', nerves: ['Anterior division of mandibular nerve'], arteryText: 'Pterygoid branches of the maxillary artery', arteries: ['Maxillary artery'] },
  { id: 'digastric-anterior', label: 'Anterior belly of digastric', region: HN, match: /^anterior belly of digastric/i, nerveText: 'Nerve to mylohyoid (inferior alveolar nerve, CN V3)', roots: 'CN V3', nerves: ['Nerve to mylohyoid muscle'], arteryText: 'Submental artery', arteries: ['Submental artery'] },
  { id: 'digastric-posterior', label: 'Posterior belly of digastric', region: HN, match: /^(posterior belly of digastric|intermediate tendon of digastric)/i, nerveText: 'Facial nerve (CN VII), digastric branch', roots: 'CN VII', nerves: ['Facial nerve (VII)'], arteryText: 'Occipital and posterior auricular arteries', arteries: ['Occipital artery'] },
  { id: 'mylohyoid', label: 'Mylohyoid', region: HN, match: /^mylohyoid muscle/i, nerveText: 'Nerve to mylohyoid (inferior alveolar nerve, CN V3)', roots: 'CN V3', nerves: ['Nerve to mylohyoid muscle'], arteryText: 'Mylohyoid branch of inferior alveolar artery, submental artery', arteries: ['Mylohyoid branch of inferior alveolar artery', 'Submental artery'] },
  { id: 'stylohyoid', label: 'Stylohyoid', region: HN, match: /^stylohyoid muscle/i, nerveText: 'Facial nerve (CN VII)', roots: 'CN VII', nerves: ['Facial nerve (VII)'], arteryText: 'Facial and occipital arteries', arteries: ['Facial artery'] },
  { id: 'geniohyoid', label: 'Geniohyoid', region: HN, match: /^geniohyoid/i, nerveText: 'C1 fibres carried by the hypoglossal nerve', roots: 'C1', nerves: ['Hypoglossal nerve (XII)'], arteryText: 'Lingual artery', arteries: ['Lingual artery'] },
  { id: 'infrahyoid', label: 'Infrahyoid muscles (sternohyoid, sternothyroid, omohyoid)', region: HN, match: /^(sternohyoid|sternothyroid|omohyoid)/i, nerveText: 'Ansa cervicalis (C1–C3): superior root with the hypoglossal nerve, inferior root from C2–C3', roots: 'C1–C3', nerves: ['Ansa cervicalis'], arteryText: 'Superior thyroid artery', arteries: ['Superior thyroid artery'] },
  { id: 'thyrohyoid', label: 'Thyrohyoid', region: HN, match: /^thyrohyoid muscle/i, nerveText: 'C1 fibres carried by the hypoglossal nerve', roots: 'C1', nerves: ['Hypoglossal nerve (XII)'], arteryText: 'Superior thyroid artery', arteries: ['Superior thyroid artery'] },
  { id: 'tongue', label: 'Extrinsic tongue muscles (genioglossus, hyoglossus)', region: HN, match: /^(genioglossus|hyoglossus|styloglossus)/i, nerveText: 'Hypoglossal nerve (CN XII)', roots: 'CN XII', nerves: ['Hypoglossal nerve (XII)'], arteryText: 'Lingual artery', arteries: ['Lingual artery'] },
  { id: 'stylopharyngeus', label: 'Stylopharyngeus', region: HN, match: /^stylopharyngeus/i, nerveText: 'Glossopharyngeal nerve (CN IX), its only muscle', roots: 'CN IX', nerves: ['Glossopharyngeal nerve (IX)'], arteryText: 'Ascending pharyngeal artery', arteries: ['Ascending pharyngeal artery'] },
  { id: 'sternocleidomastoid', label: 'Sternocleidomastoid', region: HN, match: /^sternocleidomastoid/i, nerveText: 'Accessory nerve (CN XI); sensory fibres from C2–C3', roots: 'CN XI; C2–C3', nerves: ['Accessory nerve (XI)'], arteryText: 'Occipital and superior thyroid arteries', arteries: ['Occipital artery', 'Superior thyroid artery'] },
  { id: 'scalenes', label: 'Scalene muscles', region: HN, match: /^scalenus (anterior|medius|posterior)/i, nerveText: 'Anterior rami of the cervical nerves (shown: C1–C4 of the cervical plexus and the C5–T1 roots of the brachial plexus)', roots: 'C3–C8', nerves: ['Anterior rami of C1-C4 (cervical plexus)', 'Roots of brachial plexus'], arteryText: 'Ascending cervical and transverse cervical arteries', arteries: ['Transverse cervical artery'] },
  { id: 'prevertebral', label: 'Prevertebral muscles (longus colli and capitis, rectus capitis anterior and lateralis)', region: HN, match: /^(longus (colli|capitis)|rectus (anterior|lateralis) capitis)/i, nerveText: 'Anterior rami of C1–C6', roots: 'C1–C6', nerves: ['Anterior rami of C1-C4 (cervical plexus)'], arteryText: 'Ascending cervical and vertebral arteries', arteries: ['Vertebral artery'] },
  { id: 'extraocular-iii', label: 'Superior, inferior and medial rectus, inferior oblique, levator palpebrae superioris', region: HN, match: /^(superior rectus|inferior rectus|medial rectus|inferior oblique|levator palpebrae)/i, nerveText: 'Oculomotor nerve (CN III)', roots: 'CN III', nerves: ['Oculomotor nerve (III)'], arteryText: 'Ophthalmic artery (muscular branches)', arteries: ['Ophthalmic artery'] },
  { id: 'superior-oblique', label: 'Superior oblique', region: HN, match: /^(superior oblique muscle|trochlea of superior oblique)/i, nerveText: 'Trochlear nerve (CN IV)', roots: 'CN IV', nerves: ['Trochlear nerve (IV)'], arteryText: 'Ophthalmic artery (muscular branches)', arteries: ['Ophthalmic artery'] },
  { id: 'lateral-rectus', label: 'Lateral rectus', region: HN, match: /^lateral rectus/i, nerveText: 'Abducens nerve (CN VI)', roots: 'CN VI', nerves: ['Abducens nerve (VI)'], arteryText: 'Ophthalmic and lacrimal arteries', arteries: ['Ophthalmic artery', 'Lacrimal artery'] },
  { id: 'cricothyroid', label: 'Cricothyroid', region: HN, match: /part of cricothyroid/i, nerveText: 'External laryngeal nerve (vagus, CN X)', roots: 'CN X', nerves: ['Vagus nerve (X)'], arteryText: 'Superior thyroid artery (cricothyroid branch)', arteries: ['Superior thyroid artery'] },
  { id: 'larynx-intrinsic', label: 'Intrinsic muscles of the larynx (except cricothyroid)', region: HN, match: /(crico-arytenoid|arytenoid muscle|thyro-arytenoid|thyro-epiglottic|ary-epiglottic)/i, nerveText: 'Recurrent laryngeal nerve (vagus, CN X)', roots: 'CN X', nerves: ['Vagus nerve (X)'], arteryText: 'Superior and inferior laryngeal arteries', arteries: ['Superior thyroid artery', 'Inferior thyroid artery'] },
];

// Brachial plexus links the source model does not record (branch -> where it arises), so a nerve's course
// can be traced back to the plexus: roots -> trunks -> divisions -> cords -> terminal branches.
export const COURSE_PARENTS: Record<string, string[]> = {
  'Superior trunk of brachial plexus': ['Roots of brachial plexus'],
  'Middle trunk of brachial plexus': ['Roots of brachial plexus'],
  'Inferior trunk of brachial plexus': ['Roots of brachial plexus'],
  'Posterior cord of brachial plexus': ['Posterior division of superior trunk of brachial plexus', 'Posterior division of middle trunk of brachial plexus', 'Posterior division of inferior trunk of brachial plexus'],
  'Axillary nerve': ['Posterior cord of brachial plexus'],
  'Radial nerve': ['Posterior cord of brachial plexus'],
  'Thoracodorsal nerve': ['Posterior cord of brachial plexus'],
  'Superior subscapular nerve': ['Posterior cord of brachial plexus'],
  'Inferior subscapular nerve': ['Posterior cord of brachial plexus'],
  // Lateral and medial cords: added by MedVR (the source model has none), see tools/medvr/za_atlas.py.
  'Lateral cord of brachial plexus': ['Anterior division of superior trunk of brachial plexus', 'Anterior division of middle trunk of brachial plexus'],
  'Medial cord of brachial plexus': ['Anterior division of inferior trunk of brachial plexus'],
  'Musculocutaneous nerve': ['Lateral cord of brachial plexus'],
  'Lateral pectoral nerve': ['Lateral cord of brachial plexus'],
  'Median nerve': ['Lateral cord of brachial plexus', 'Medial cord of brachial plexus'],
  'Ulnar nerve': ['Medial cord of brachial plexus'],
  'Medial pectoral nerve': ['Medial cord of brachial plexus'],
  'Medial brachial cutaneous nerve': ['Medial cord of brachial plexus'],
  'Medial antebrachial cutaneous nerve': ['Medial cord of brachial plexus'],
  'Suprascapular nerve': ['Superior trunk of brachial plexus'],
  'Subclavian nerve': ['Superior trunk of brachial plexus'],
  'Dorsal scapular nerve': ['Roots of brachial plexus'],
  'Long thoracic nerve': ['Roots of brachial plexus'],
};

// Thorax (2026-10-27): the chest wall and the diaphragm; the pectoral muscles and serratus anterior repeat here
// with the chest's own nerves and vessels.
MUSCLE_FACTS.push(
  { id: 'diaphragm', label: 'Diaphragm', region: TH, match: /^diaphragm$/i, nerveText: 'Phrenic nerve (motor and central sensory); lower intercostal nerves (sensory, periphery)', roots: 'C3–C5', nerves: ['Phrenic nerve'], arteryText: 'Pericardiacophrenic, musculophrenic and superior and inferior phrenic arteries', arteries: ['Musculophrenic artery', 'Superior phrenic arteries'] },
  { id: 'external-intercostals', label: 'External intercostals', region: TH, match: /^external intercostal muscles/i, nerveText: 'Intercostal nerves', roots: 'T1–T11', nerves: ['Intercostal nerves'], arteryText: 'Posterior intercostal arteries and anterior intercostal branches of the internal thoracic artery', arteries: ['Posterior intercostal arteries', 'Internal thoracic artery'] },
  { id: 'internal-intercostals', label: 'Internal intercostals', region: TH, match: /^internal intercostal muscles/i, nerveText: 'Intercostal nerves', roots: 'T1–T11', nerves: ['Intercostal nerves'], arteryText: 'Posterior intercostal arteries and anterior intercostal branches of the internal thoracic artery', arteries: ['Posterior intercostal arteries', 'Internal thoracic artery'] },
  { id: 'innermost-intercostals', label: 'Innermost intercostals', region: TH, match: /^innermost intercostal muscles/i, nerveText: 'Intercostal nerves', roots: 'T1–T11', nerves: ['Intercostal nerves'], arteryText: 'Posterior intercostal arteries', arteries: ['Posterior intercostal arteries'] },
  { id: 'transversus-thoracis', label: 'Transversus thoracis', region: TH, match: /^transversus thoracis/i, nerveText: 'Intercostal nerves', roots: 'T2–T6', nerves: ['Intercostal nerves'], arteryText: 'Internal thoracic artery', arteries: ['Internal thoracic artery'] },
  { id: 'levatores-costarum', label: 'Levatores costarum', region: TH, match: /^levatores (breves|longi) costarum/i, nerveText: 'Posterior rami of the thoracic spinal nerves', roots: 'C8–T11', nerves: ['Posterior rami of spinal nerves'], arteryText: 'Posterior intercostal arteries', arteries: ['Posterior intercostal arteries'] },
  { id: 'pectoralis-major', label: 'Pectoralis major', region: TH, match: /pectoralis major/i, nerveText: 'Lateral and medial pectoral nerves', roots: 'C5–T1', nerves: ['Lateral pectoral nerve', 'Medial pectoral nerve'], arteryText: 'Pectoral branches of the thoraco-acromial artery', arteries: ['Pectoral branches of thoraco-acromial artery', 'Thoraco-acromial artery'] },
  { id: 'pectoralis-minor', label: 'Pectoralis minor', region: TH, match: /^pectoralis minor/i, nerveText: 'Medial and lateral pectoral nerves (mainly the medial, which pierces it)', roots: 'C6–C8', nerves: ['Medial pectoral nerve', 'Lateral pectoral nerve'], arteryText: 'Pectoral branches of the thoraco-acromial artery', arteries: ['Pectoral branches of thoraco-acromial artery'] },
  { id: 'serratus-anterior', label: 'Serratus anterior', region: TH, match: /^serratus anterior/i, nerveText: 'Long thoracic nerve', roots: 'C5–C7', nerves: ['Long thoracic nerve'], arteryText: 'Lateral thoracic artery', arteries: ['Lateral thoracic artery'] },
  { id: 'subclavius', label: 'Subclavius', region: TH, match: /^subclavius/i, nerveText: 'Nerve to subclavius', roots: 'C5–C6', nerves: ['Subclavian nerve'] },
);

// Abdomen (2026-10-27): anterior and posterior abdominal walls; the diaphragm again for its abdominal surface.
MUSCLE_FACTS.push(
  { id: 'rectus-abdominis', label: 'Rectus abdominis', region: AB, match: /^rectus abdominis/i, nerveText: 'Thoraco-abdominal (lower intercostal) nerves and the subcostal nerve', roots: 'T7–T12', nerves: ['Intercostal nerves'], arteryText: 'Superior and inferior epigastric arteries', arteries: ['Superior epigastric artery', 'Inferior epigastric artery'] },
  { id: 'external-oblique', label: 'External oblique', region: AB, match: /^external abdominal oblique/i, nerveText: 'Thoraco-abdominal (lower intercostal) nerves and the subcostal nerve', roots: 'T7–T12', nerves: ['Intercostal nerves'], arteryText: 'Lower posterior intercostal and subcostal arteries, superior and inferior epigastric arteries', arteries: ['Subcostal artery', 'Superior epigastric artery', 'Inferior epigastric artery'] },
  { id: 'internal-oblique', label: 'Internal oblique', region: AB, match: /^internal abdominal oblique/i, nerveText: 'Thoraco-abdominal nerves, subcostal nerve, iliohypogastric and ilio-inguinal nerves', roots: 'T7–L1', nerves: ['Intercostal nerves', 'Iliohypogastric nerve', 'Ilio-inguinal nerve'], arteryText: 'Subcostal, inferior epigastric and deep circumflex iliac arteries', arteries: ['Subcostal artery', 'Inferior epigastric artery'] },
  { id: 'transversus-abdominis', label: 'Transversus abdominis', region: AB, match: /^transversus abdominis/i, nerveText: 'Thoraco-abdominal nerves, subcostal nerve, iliohypogastric and ilio-inguinal nerves', roots: 'T7–L1', nerves: ['Intercostal nerves', 'Iliohypogastric nerve', 'Ilio-inguinal nerve'], arteryText: 'Lower posterior intercostal, subcostal and deep circumflex iliac arteries', arteries: ['Subcostal artery'] },
  { id: 'pyramidalis', label: 'Pyramidalis', region: AB, match: /^pyramidalis/i, nerveText: 'Subcostal nerve', roots: 'T12', nerves: [], arteryText: 'Inferior epigastric artery', arteries: ['Inferior epigastric artery'] },
  { id: 'quadratus-lumborum-abd', label: 'Quadratus lumborum', region: AB, match: /^quadratus lumborum/i, nerveText: 'Anterior rami of T12–L4 (shown: the iliohypogastric and ilio-inguinal nerves from L1, which cross it)', roots: 'T12–L4', nerves: ['Iliohypogastric nerve', 'Ilio-inguinal nerve'], arteryText: 'Lumbar and subcostal arteries', arteries: ['Lumbar arteries', 'Subcostal artery'] },
  { id: 'psoas-abd', label: 'Psoas major', region: AB, match: /^psoas major/i, nerveText: 'Anterior rami of the lumbar nerves (the lumbar plexus forms within the muscle)', roots: 'L1–L3 (mainly L2)', nerves: [], arteryText: 'Lumbar arteries', arteries: ['Lumbar arteries'] },
  { id: 'iliacus-abd', label: 'Iliacus', region: AB, match: /^iliacus/i, nerveText: 'Femoral nerve', roots: 'L2–L3', nerves: ['Femoral nerve'], arteryText: 'Iliacus branch of the iliolumbar artery', arteries: ['Iliacus branch of iliolumbar artery'] },
  { id: 'diaphragm', label: 'Diaphragm', region: AB, match: /^diaphragm$/i, nerveText: 'Phrenic nerve (shown in the thorax view); lower intercostal nerves (sensory, periphery)', roots: 'C3–C5', nerves: ['Intercostal nerves'], arteryText: 'Inferior phrenic, musculophrenic and lower intercostal arteries', arteries: ['Musculophrenic artery'] },
);

// Pelvis and perineum (2026-10-27), checked against Last's Anatomy (9th ed., p. 373-374, 396, 407).
MUSCLE_FACTS.push(
  { id: 'levator-ani', label: 'Levator ani (iliococcygeus, pubococcygeus, puborectalis)', region: PV, match: /^(iliococcygeus|pubococcygeus|pubo-analis|puborectalis)/i, nerveText: "Perineal branches of S3 and S4 (nerve to levator ani) on its pelvic surface; Last's: not the pudendal nerve", roots: 'S3–S4', nerves: ['Nerve to levator ani'], arteryText: 'Inferior gluteal and internal pudendal arteries', arteries: ['Inferior gluteal artery', 'Internal pudendal artery'] },
  { id: 'coccygeus', label: 'Coccygeus', region: PV, match: /^coccygeus/i, nerveText: 'Perineal branches of S4 and S5 (with the nerve to levator ani)', roots: 'S4–S5', nerves: ['Nerve to levator ani'], arteryText: 'Inferior gluteal artery', arteries: ['Inferior gluteal artery'] },
  { id: 'external-anal-sphincter', label: 'External anal sphincter', region: PV, match: /^external anal sphincter/i, nerveText: "Inferior rectal (anal) branch of the pudendal nerve; Last's: not S4", roots: 'S2', nerves: ['Pudendal nerve'], arteryText: 'Inferior rectal branch of the internal pudendal artery', arteries: ['Internal pudendal artery'] },
  { id: 'piriformis-pel', label: 'Piriformis', region: PV, match: /^piriformis muscle/i, nerveText: 'Nerve to piriformis (anterior rami of S1 and S2)', roots: 'S1–S2', nerves: ['Nerve to piriformis muscle'], arteryText: 'Superior and inferior gluteal arteries', arteries: ['Superior gluteal artery', 'Inferior gluteal artery'] },
  { id: 'obturator-internus-pel', label: 'Obturator internus', region: PV, match: /^obturator internus/i, nerveText: 'Nerve to obturator internus', roots: 'L5–S2', nerves: ['Nerve to obturator internus'], arteryText: 'Internal pudendal and obturator arteries', arteries: ['Internal pudendal artery', 'Obturator artery'] },
);

export const ATLAS_REGIONS: Record<MuscleFact['region'], string> = {
  'upper-limb': 'Upper limb',
  'lower-limb': 'Lower limb',
  spine: 'Spine and back',
  'head-neck': 'Head and neck',
  thorax: 'Thorax',
  abdomen: 'Abdomen',
  pelvis: 'Pelvis and perineum',
};
