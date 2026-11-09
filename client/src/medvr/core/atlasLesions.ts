// Clinical lesion views: peripheral nerve, plexus and root lesions of the limbs. Each shows the injured nerve (traced),
// the site (a red marker on a bony landmark), the paralysed muscles (greyed), the skin that loses sensation, and a
// card with reflexes, signs, a bedside test and how to tell it from a root lesion. Written in Ossevia's own words from
// standard clinical anatomy and checked against Last's Anatomy (9th ed., p. 126-127, 163, 213-214).

import { ROOT_EXAMS } from './atlasNeuro';

export interface Lesion {
  id: string;
  title: string;
  say: string[];
  region: 'upper-limb' | 'lower-limb' | 'pelvis';
  /** Where and how it happens. */
  site: string;
  /** Atlas nerve structures to trace (trunk first). */
  nerves: string[];
  /** A bony landmark marked in red at the site. */
  siteLandmark?: string;
  /** Muscle-fact ids paralysed or weak. */
  weak: string[];
  weakText: string;
  /** Skin that loses sensation: cutaneous-area nerve names (… (cutaneous area)) or dermatome levels. */
  numbNerves?: string[];
  numbLevels?: string[];
  sensoryText: string;
  reflexes: string;
  signs: string;
  test: string;
  /** Nerve lesion versus root lesion. */
  tellApart: string;
  /** The deformity or posture, played as a held position. */
  pose?: { label: string; to: Record<string, number> };
}

export const LESIONS: Lesion[] = [
  // ---- Upper limb ----
  {
    id: 'radial-groove', title: 'Radial nerve in the radial (spiral) groove', say: ['wrist drop', 'radial nerve palsy', 'radial nerve injury', 'saturday night palsy', 'radial nerve lesion'], region: 'upper-limb',
    site: 'Mid-shaft fracture of the humerus, or pressure on the arm ("Saturday night palsy").', nerves: ['Radial nerve', 'Deep branch of radial nerve', 'Posterior interosseous nerve of forearm', 'Superficial branch of radial nerve'], siteLandmark: 'Radial groove',
    weak: ['brachioradialis', 'ecrl', 'ecrb', 'supinator', 'ext-digitorum', 'edm', 'ecu', 'thumb-extensors', 'extensor-indicis'],
    weakText: 'Brachioradialis and all the forearm extensors (wrist, fingers, thumb) and supinator. Triceps usually spared (its branches leave above the groove).',
    numbNerves: ['Superficial branch of radial nerve'], sensoryText: 'Dorsum of the lateral hand; often only a coin-sized area over the first dorsal interosseous (Last\'s).',
    reflexes: 'Brachioradialis (supinator) jerk reduced; triceps jerk usually normal.', signs: 'Wrist drop: cannot extend the wrist or the MCP joints; the IP joints still extend (interossei and lumbricals). Grip is weak because the wrist cannot be held extended.',
    test: 'Ask the patient to extend the wrist and fingers against resistance.', tellApart: 'C7 root: triceps and the triceps jerk are also weak, wrist flexors may be involved, and sensory loss follows the C7 dermatome (middle finger).',
    pose: { label: 'Wrist drop', to: { 'wrist.flex': 65, 'fingers.mcp': 40, 'thumb.flex': 20 } },
  },
  {
    id: 'radial-axilla', title: 'Radial nerve in the axilla', say: ['crutch palsy', 'radial nerve in the axilla', 'high radial nerve'], region: 'upper-limb',
    site: 'Pressure in the axilla (badly used crutch) or a high fracture.', nerves: ['Posterior cord of brachial plexus', 'Radial nerve', 'Deep branch of radial nerve', 'Superficial branch of radial nerve'], siteLandmark: 'Infraglenoid tubercle',
    weak: ['triceps', 'anconeus', 'brachioradialis', 'ecrl', 'ecrb', 'supinator', 'ext-digitorum', 'edm', 'ecu', 'thumb-extensors', 'extensor-indicis'],
    weakText: 'Triceps and anconeus as well as all the forearm extensors and supinator.',
    numbNerves: ['Posterior cutaneous nerve of arm', 'Lower lateral cutaneous nerve of arm', 'Posterior cutaneous nerve of forearm', 'Superficial branch of radial nerve'], sensoryText: 'Back of the arm and forearm and the dorsum of the lateral hand.',
    reflexes: 'Triceps and brachioradialis jerks lost.', signs: 'Wrist drop with loss of elbow extension.', test: 'Extend the elbow against resistance, then the wrist.',
    tellApart: 'C7 root: wrist flexors and FCR may be weak too; sensory loss is the C7 dermatome.',
    pose: { label: 'Wrist drop (elbow cannot be extended)', to: { 'wrist.flex': 65, 'elbow.flex': 70 } },
  },
  {
    id: 'pin', title: 'Posterior interosseous nerve', say: ['posterior interosseous nerve', 'finger drop', 'pin palsy', 'deep branch of radial nerve'], region: 'upper-limb',
    site: 'Under the supinator arch (arcade of Frohse) or with a fracture of the radial neck.', nerves: ['Deep branch of radial nerve', 'Posterior interosseous nerve of forearm'], siteLandmark: 'Neck of radius',
    weak: ['supinator', 'ext-digitorum', 'edm', 'ecu', 'thumb-extensors', 'extensor-indicis'],
    weakText: 'Finger and thumb extensors and extensor carpi ulnaris. ECRL (and usually ECRB) and brachioradialis are spared.',
    sensoryText: 'None: the nerve is motor (the superficial radial branch is spared).',
    reflexes: 'Normal.', signs: 'Finger drop without wrist drop; the wrist deviates radially when extended (ECRL unopposed).', test: 'Extend the fingers at the MCP joints with the wrist held.',
    tellApart: 'C7 root: triceps weak, sensory loss present.',
    pose: { label: 'Finger drop', to: { 'fingers.mcp': 50, 'thumb.flex': 25 } },
  },
  {
    id: 'median-wrist', title: 'Median nerve at the wrist (carpal tunnel)', say: ['carpal tunnel', 'carpal tunnel syndrome', 'median nerve at the wrist', 'ape hand', 'low median nerve'], region: 'upper-limb',
    site: 'Compression in the carpal tunnel, or a cut at the wrist.', nerves: ['Median nerve', 'Common palmar digital branches of median nerve', 'Proper palmar digital branches of median nerve'], siteLandmark: 'Tubercle of trapezium bone',
    weak: ['thenar'], weakText: 'Thenar muscles (abductor pollicis brevis, opponens pollicis, superficial head of flexor pollicis brevis) and the 1st and 2nd lumbricals.',
    numbNerves: ['Median nerve'], sensoryText: 'Palmar thumb, index, middle and the lateral half of the ring finger (the pulps of index and middle are the only autonomous areas, Last\'s). The palm is spared in carpal tunnel syndrome (the palmar branch passes above the tunnel).',
    reflexes: 'Normal.', signs: 'Thenar wasting (abductor pollicis brevis), weak thumb abduction and opposition ("ape hand" when severe); night pain and tingling in carpal tunnel syndrome.', test: 'Abduct the thumb at right angles to the palm against resistance (abductor pollicis brevis); Phalen and Tinel tests.',
    tellApart: 'C6 root: thumb numb but also the radial forearm; biceps/brachioradialis jerks reduced; thenar muscles spared.',
    pose: { label: 'Ape hand (thumb lies in the plane of the palm)', to: { 'thumb.abd': -10, 'thumb.flex': -5 } },
  },
  {
    id: 'median-elbow', title: 'Median nerve at the elbow', say: ['median nerve at the elbow', 'high median nerve', 'hand of benediction', 'pointing finger', 'supracondylar fracture median'], region: 'upper-limb',
    site: 'Supracondylar fracture of the humerus or elbow dislocation.', nerves: ['Median nerve', 'Muscular branches of median nerve', 'Anterior interosseous nerve of forearm', 'Common palmar digital branches of median nerve'], siteLandmark: 'Medial supracondylar ridge',
    weak: ['pronator-teres', 'fcr', 'palmaris-longus', 'fds', 'fpl', 'pronator-quadratus', 'thenar'], weakText: 'Pronators, FCR, palmaris longus, flexor digitorum superficialis, the lateral half of profundus, FPL and the thenar muscles.',
    numbNerves: ['Median nerve'], sensoryText: 'Lateral palm and the palmar lateral 3½ digits.',
    reflexes: 'Normal (finger jerk may be reduced).', signs: 'Wasting of the front of the forearm; on making a fist the index (and often middle) finger stays straight: the "pointing finger" or "hand of benediction"; the forearm stays supinated.', test: 'Pinch the pads of thumb and index together (FPL and index FDP); make a fist.',
    tellApart: 'C7 root: triceps weak; C6 root: biceps jerk reduced, no thenar wasting.',
    pose: { label: 'Pointing index finger when making a fist', to: { 'f5.flex': 80, 'fingers.pip': 40, 'forearm.pron': 0 } },
  },
  {
    id: 'ain', title: 'Anterior interosseous nerve', say: ['anterior interosseous nerve', 'ain palsy', 'ok sign'], region: 'upper-limb',
    site: 'Forearm fractures, fibrous bands, or neuralgic amyotrophy.', nerves: ['Anterior interosseous nerve of forearm'],
    weak: ['fpl', 'fdp', 'pronator-quadratus'], weakText: 'Flexor pollicis longus, the lateral half of flexor digitorum profundus (index, middle) and pronator quadratus.',
    sensoryText: 'None: the nerve is motor.', reflexes: 'Normal.', signs: 'Cannot make an "O" with thumb and index tip: the tips straighten and the pads meet instead.', test: 'Ask for an "OK" sign; flex the thumb IP joint against resistance.',
    tellApart: 'A tendon rupture gives the same sign but tenodesis is normal; C8 root also weakens the intrinsics and numbs the little finger.',
    pose: { label: 'Failed "OK" sign: thumb IP and index DIP stay straight', to: { 'thumb.ip': -10, 'f2.flex': 30 } },
  },
  {
    id: 'ulnar-elbow', title: 'Ulnar nerve at the elbow', say: ['ulnar nerve at the elbow', 'cubital tunnel', 'high ulnar nerve', 'ulnar nerve palsy', 'ulnar nerve injury', 'funny bone'], region: 'upper-limb',
    site: 'Behind the medial epicondyle (cubital tunnel, fracture, pressure).', nerves: ['Ulnar nerve', 'Muscular branches of ulnar nerve', 'Deep branch of ulnar nerve', 'Dorsal branch of ulnar nerve', 'Superficial branch of ulnar nerve'], siteLandmark: 'Groove for ulnar nerve',
    weak: ['fcu', 'fdp', 'hypothenar', 'interossei-hand', 'lumbricals-hand', 'adductor-pollicis'], weakText: 'FCU and the medial half of FDP, the hypothenar muscles, all interossei, the 3rd and 4th lumbricals, adductor pollicis and the deep head of FPB.',
    numbNerves: ['Ulnar nerve'], sensoryText: 'Medial 1½ fingers and the medial hand, front and back (the dorsal branch is involved in a lesion this high).',
    reflexes: 'Normal (finger jerk may be reduced).', signs: 'Claw of the ring and little fingers, but less than in a wrist lesion: FDP to them is paralysed too ("ulnar paradox", Last\'s). Guttering between the metacarpals; Froment\'s sign; Wartenberg\'s sign (little finger abducted).', test: 'Abduct the index finger against resistance (1st dorsal interosseous); flex the little finger DIP joint (FDP, high lesion); hold paper between thumb and index (Froment).',
    tellApart: 'C8/T1 root: also weakens the median-supplied thenar muscles and FDP index; sensory loss extends up the medial forearm.',
    pose: { label: 'Mild claw of ring and little fingers', to: { 'f5.flex': 35, 'fingers.pip': 25 } },
  },
  {
    id: 'ulnar-wrist', title: 'Ulnar nerve at the wrist (Guyon\'s canal)', say: ['ulnar nerve at the wrist', 'guyon', 'guyons canal', 'claw hand', 'ulnar claw', 'low ulnar nerve'], region: 'upper-limb',
    site: 'Cut at the wrist or compression in Guyon\'s canal beside the pisiform and hook of the hamate.', nerves: ['Ulnar nerve', 'Deep branch of ulnar nerve', 'Superficial branch of ulnar nerve'], siteLandmark: 'Hook of hamate bone',
    weak: ['hypothenar', 'interossei-hand', 'lumbricals-hand', 'adductor-pollicis'], weakText: 'Hypothenar muscles, interossei, 3rd and 4th lumbricals, adductor pollicis (FCU and FDP spared).',
    numbNerves: ['Ulnar nerve'], sensoryText: 'Palmar medial 1½ fingers; the dorsum is spared (the dorsal branch leaves above the wrist).',
    reflexes: 'Normal.', signs: 'Marked claw of the ring and little fingers (MCP hyperextension, IP flexion) from the unopposed extensors and FDP (Last\'s); guttering; Froment\'s sign.', test: 'Abduct the index finger against resistance; Froment\'s sign.',
    tellApart: 'T1 root: weak thenar muscles too and numbness of the medial forearm.',
    pose: { label: 'Claw of the ring and little fingers', to: { 'fingers.mcp': -15, 'fingers.pip': 70, 'f5.flex': 50 } },
  },
  {
    id: 'axillary', title: 'Axillary nerve', say: ['axillary nerve', 'axillary nerve injury', 'regimental badge', 'surgical neck fracture', 'shoulder dislocation nerve'], region: 'upper-limb',
    site: 'Anterior dislocation of the shoulder or fracture of the surgical neck of the humerus (Last\'s: about 5% of dislocations).', nerves: ['Posterior cord of brachial plexus', 'Axillary nerve', 'Muscular branches of axillary nerve', 'Superior lateral brachial cutaneous nerve'], siteLandmark: 'Surgical neck of humerus',
    weak: ['deltoid', 'teres-minor'], weakText: 'Deltoid and teres minor.',
    numbNerves: ['Upper lateral cutaneous nerve of arm'], sensoryText: 'The "regimental badge" area over the lower deltoid (egg-shaped, Last\'s).',
    reflexes: 'Normal.', signs: 'Flattened shoulder contour as deltoid wastes; abduction weak beyond the first 15° (supraspinatus starts it).', test: 'Abduct the shoulder against resistance; test sensation over the lower deltoid.',
    tellApart: 'C5 root: biceps, supraspinatus and the biceps jerk are also weak, and sensory loss runs down the lateral arm.',
    pose: { label: 'Cannot hold the arm abducted', to: { 'shoulder.abd': 10 } },
  },
  {
    id: 'musculocutaneous', title: 'Musculocutaneous nerve', say: ['musculocutaneous nerve', 'musculocutaneous nerve injury'], region: 'upper-limb',
    site: 'Rare: penetrating wounds or traction (Last\'s).', nerves: ['Lateral cord of brachial plexus', 'Musculocutaneous nerve', 'Lateral antebrachial cutaneous nerve'],
    weak: ['biceps', 'brachialis', 'coracobrachialis'], weakText: 'Biceps, brachialis, coracobrachialis (brachioradialis can still flex the elbow, Last\'s).',
    numbNerves: ['Lateral cutaneous nerve of forearm'], sensoryText: 'Lateral forearm.',
    reflexes: 'Biceps jerk lost.', signs: 'Weak elbow flexion and supination with the elbow bent.', test: 'Flex the elbow with the forearm supinated and feel biceps.',
    tellApart: 'C5/C6 root: deltoid and brachioradialis are also weak.',
  },
  {
    id: 'long-thoracic', title: 'Long thoracic nerve', say: ['long thoracic nerve', 'winged scapula', 'winging of the scapula', 'serratus anterior palsy'], region: 'upper-limb',
    site: 'Traction or blows to the side of the neck/chest wall, carrying heavy loads on the shoulder, surgery in the axilla.', nerves: ['Long thoracic nerve'],
    weak: ['serratus-anterior'], weakText: 'Serratus anterior.', sensoryText: 'None: the nerve is motor.',
    reflexes: 'Normal.', signs: 'Winged scapula: the medial border lifts off the chest wall when pushing forwards; difficulty raising the arm above the head.', test: 'Push against a wall with the arms straight.',
    tellApart: 'C5–C7 root lesions weaken other muscles and give sensory loss; accessory nerve palsy (trapezius) gives lateral winging.',
  },
  {
    id: 'suprascapular', title: 'Suprascapular nerve', say: ['suprascapular nerve', 'suprascapular nerve entrapment'], region: 'upper-limb',
    site: 'At the suprascapular notch (or the spinoglenoid notch, infraspinatus only).', nerves: ['Superior trunk of brachial plexus', 'Suprascapular nerve'], siteLandmark: 'Scapular notch',
    weak: ['supraspinatus', 'infraspinatus'], weakText: 'Supraspinatus and infraspinatus.', sensoryText: 'None on the skin (it supplies the shoulder joint).',
    reflexes: 'Normal.', signs: 'Wasting above and below the spine of the scapula; weak start of abduction and lateral rotation.', test: 'Resisted lateral rotation with the elbow at the side.',
    tellApart: 'C5 root: deltoid and biceps also weak, biceps jerk reduced, lateral arm numb.',
  },
  {
    id: 'erb', title: "Erb's palsy (upper trunk, C5–C6)", say: ['erb', 'erbs palsy', 'erb palsy', 'erb duchenne', 'upper trunk', 'upper brachial plexus', 'waiters tip'], region: 'upper-limb',
    site: 'Traction widening the angle between neck and shoulder: birth injury, falls on the shoulder (Last\'s: the commonest plexus traction injury).', nerves: ['Roots of brachial plexus', 'Superior trunk of brachial plexus', 'Suprascapular nerve', 'Musculocutaneous nerve', 'Axillary nerve'],
    weak: ['deltoid', 'supraspinatus', 'infraspinatus', 'teres-minor', 'biceps', 'brachialis', 'coracobrachialis', 'brachioradialis', 'supinator'], weakText: 'Abductors and lateral rotators of the shoulder, elbow flexors and supinators (deltoid, supraspinatus, infraspinatus, teres minor, biceps, brachialis, brachioradialis, supinator).',
    numbLevels: ['C5', 'C6'], sensoryText: 'Lateral arm and forearm (C5, C6).',
    reflexes: 'Biceps and brachioradialis jerks lost.', signs: '"Waiter\'s tip": the arm hangs by the side, medially rotated, the elbow extended and the forearm pronated (Last\'s).', test: 'Shoulder abduction, elbow flexion and supination.',
    tellApart: 'A single C5 or C6 root (disc) gives a smaller deficit; an avulsion near the cord also weakens rhomboids (dorsal scapular) and serratus anterior (long thoracic).',
    pose: { label: "Waiter's tip posture", to: { 'shoulder.rot': -60, 'shoulder.abd': 0, 'elbow.flex': 0, 'forearm.pron': 90, 'wrist.flex': 40, 'fingers.flex': 30 } },
  },
  {
    id: 'klumpke', title: "Klumpke's palsy (lower trunk, C8–T1)", say: ['klumpke', 'klumpkes palsy', 'lower trunk', 'lower brachial plexus', 'cervical rib'], region: 'upper-limb',
    site: 'Traction with the arm above the head (breech birth, catching a fall from a height), cervical rib, apical lung tumour (Last\'s).', nerves: ['Roots of brachial plexus', 'Inferior trunk of brachial plexus', 'Medial cord of brachial plexus', 'Ulnar nerve', 'Medial antebrachial cutaneous nerve'],
    weak: ['hypothenar', 'interossei-hand', 'lumbricals-hand', 'adductor-pollicis', 'thenar', 'fdp', 'fcu'], weakText: 'All the small muscles of the hand, with long finger flexors and FCU.',
    numbLevels: ['C8', 'T1'], sensoryText: 'Medial (ulnar) side of the forearm and hand (C8, T1).',
    reflexes: 'Finger jerk reduced.', signs: 'Claw hand with inability to extend the fingers; possible Horner\'s syndrome (T1 sympathetic outflow): ptosis, small pupil (Last\'s).', test: 'Finger abduction and grip; look at the eye on the same side.',
    tellApart: 'Ulnar nerve: thenar muscles spared and no forearm numbness.',
    pose: { label: 'Claw hand', to: { 'fingers.mcp': -15, 'fingers.pip': 75, 'thumb.abd': -5 } },
  },
  // ---- Lower limb ----
  {
    id: 'common-fibular', title: 'Common fibular (peroneal) nerve at the neck of the fibula', say: ['foot drop', 'common fibular nerve', 'common peroneal nerve', 'peroneal nerve palsy', 'fibular nerve injury', 'neck of fibula'], region: 'lower-limb',
    site: 'Winding round the neck of the fibula: fracture, tight plaster, crossing the legs (Last\'s: the commonest lower-limb nerve injury).', nerves: ['Sciatic nerve', 'Common fibular nerve', 'Deep fibular nerve', 'Superficial fibular nerve'], siteLandmark: 'Neck of fibula',
    weak: ['anterior-leg', 'lateral-leg', 'dorsum-foot', 'biceps-femoris-short'], weakText: 'Anterior compartment (tibialis anterior, toe extensors, fibularis tertius), lateral compartment (fibularis longus and brevis) and the short toe extensors.',
    numbNerves: ['Superficial fibular nerve', 'Deep fibular nerve', 'Lateral sural cutaneous nerve'], sensoryText: 'Lower lateral leg and the dorsum of the foot (may be small, Last\'s).',
    reflexes: 'Ankle jerk normal.', signs: 'Foot drop: the foot hangs plantarflexed and inverted; high-stepping gait so the toes clear the ground (Last\'s).', test: 'Dorsiflex and evert the foot against resistance.',
    tellApart: 'L5 root: tibialis posterior (inversion) and gluteus medius are weak too; sciatic nerve: the ankle jerk and hamstrings are affected.',
    pose: { label: 'Foot drop', to: { 'ankle.dorsi': -35, 'ankle.inv': 15, 'toes.flex': 15 } },
  },
  {
    id: 'deep-fibular', title: 'Deep fibular nerve', say: ['deep fibular nerve', 'deep peroneal nerve', 'anterior tarsal tunnel'], region: 'lower-limb',
    site: 'Anterior compartment syndrome or compression on the dorsum of the ankle.', nerves: ['Deep fibular nerve', 'Muscular branches of deep fibular nerve', 'Dorsal digital branches of deep fibular nerve'],
    weak: ['anterior-leg', 'dorsum-foot'], weakText: 'Tibialis anterior, extensor hallucis and digitorum longus, fibularis tertius, extensor digitorum brevis.',
    numbNerves: ['Deep fibular nerve'], sensoryText: 'The first web space only.', reflexes: 'Normal.', signs: 'Foot drop with eversion preserved.', test: 'Dorsiflexion and great toe extension.',
    tellApart: 'L5 root: eversion and inversion also weak, numbness over the lateral leg and dorsum.',
    pose: { label: 'Foot drop (eversion kept)', to: { 'ankle.dorsi': -30 } },
  },
  {
    id: 'superficial-fibular', title: 'Superficial fibular nerve', say: ['superficial fibular nerve', 'superficial peroneal nerve'], region: 'lower-limb',
    site: 'Where it pierces the deep fascia in the lower third of the leg; ankle sprains.', nerves: ['Superficial fibular nerve', 'Dorsal digital branches of superficial fibular nerve'],
    weak: ['lateral-leg'], weakText: 'Fibularis longus and brevis.', numbNerves: ['Superficial fibular nerve'], sensoryText: 'Lower lateral leg and most of the dorsum of the foot (not the first web space).',
    reflexes: 'Normal.', signs: 'Weak eversion; the foot tends to invert.', test: 'Evert the foot against resistance.', tellApart: 'L5 root: dorsiflexion and great toe extension also weak.',
  },
  {
    id: 'tibial', title: 'Tibial nerve', say: ['tibial nerve', 'tibial nerve injury', 'cannot stand on tiptoe'], region: 'lower-limb',
    site: 'Popliteal fossa injuries (uncommon, Last\'s).', nerves: ['Sciatic nerve', 'Tibial nerve', 'Medial plantar nerve', 'Lateral plantar nerve'], siteLandmark: 'Popliteal surface of femur',
    weak: ['triceps-surae', 'popliteus', 'deep-posterior-leg', 'medial-plantar', 'lateral-plantar', 'lumbricals-foot'], weakText: 'Calf muscles, popliteus, tibialis posterior, the long toe flexors and the muscles of the sole.',
    numbNerves: ['Medial plantar nerve', 'Lateral plantar nerve', 'Medial calcaneal branches of tibial nerve'], sensoryText: 'The sole and heel.',
    reflexes: 'Ankle jerk lost.', signs: 'Cannot stand on tiptoe or push off; the foot is held dorsiflexed and everted (calcaneovalgus) in time; claw toes.', test: 'Stand on tiptoe (Last\'s).',
    tellApart: 'S1 root: also numbs the lateral foot and weakens gluteus maximus; the sole is not the whole deficit.',
    pose: { label: 'Cannot plantarflex: foot held dorsiflexed', to: { 'ankle.dorsi': 15, 'ankle.inv': -10 } },
  },
  {
    id: 'tarsal-tunnel', title: 'Tibial nerve in the tarsal tunnel', say: ['tarsal tunnel', 'tarsal tunnel syndrome'], region: 'lower-limb',
    site: 'Behind the medial malleolus under the flexor retinaculum.', nerves: ['Tibial nerve', 'Medial plantar nerve', 'Lateral plantar nerve'], siteLandmark: 'Medial malleolus',
    weak: ['medial-plantar', 'lateral-plantar', 'lumbricals-foot'], weakText: 'Intrinsic muscles of the sole.', numbNerves: ['Medial plantar nerve', 'Lateral plantar nerve'], sensoryText: 'Sole of the foot (the heel may be spared: calcaneal branches often leave above).',
    reflexes: 'Ankle jerk normal.', signs: 'Burning pain and numbness in the sole, worse on standing; Tinel\'s sign behind the medial malleolus.', test: 'Tap behind the medial malleolus; toe abduction.',
    tellApart: 'S1 root: the lateral foot and calf and the ankle jerk are involved.',
  },
  {
    id: 'sciatic', title: 'Sciatic nerve', say: ['sciatic nerve injury', 'sciatic nerve palsy', 'sciatic nerve lesion', 'injection injury'], region: 'lower-limb',
    site: 'Posterior dislocation of the hip, pelvic fractures, misplaced buttock injections.', nerves: ['Sciatic nerve', 'Common fibular nerve', 'Tibial nerve'], siteLandmark: 'Greater sciatic notch',
    weak: ['hamstrings', 'biceps-femoris-short', 'triceps-surae', 'popliteus', 'deep-posterior-leg', 'anterior-leg', 'lateral-leg', 'dorsum-foot', 'medial-plantar', 'lateral-plantar', 'lumbricals-foot'], weakText: 'Hamstrings and every muscle below the knee (Last\'s).',
    numbNerves: ['Superficial fibular nerve', 'Deep fibular nerve', 'Lateral sural cutaneous nerve', 'Sural nerve', 'Medial plantar nerve', 'Lateral plantar nerve', 'Medial calcaneal branches of tibial nerve'], sensoryText: 'Everything below the knee except the medial side of the leg and foot (saphenous, femoral nerve) (Last\'s).',
    reflexes: 'Ankle jerk lost; knee jerk normal.', signs: 'Foot drop and a flail foot; knee flexion weak.', test: 'Knee flexion, dorsiflexion, plantarflexion.',
    tellApart: 'L5/S1 roots: gluteal muscles weak too and the back of the thigh is numb (S1–S2), saphenous area may be numb (L4).',
    pose: { label: 'Flail foot (foot drop)', to: { 'ankle.dorsi': -30, 'ankle.inv': 10 } },
  },
  {
    id: 'femoral', title: 'Femoral nerve', say: ['femoral nerve', 'femoral nerve injury', 'femoral nerve palsy', 'femoral neuropathy'], region: 'lower-limb',
    site: 'Penetrating wounds of the lower abdomen and groin, pelvic surgery, iliacus haematoma (Last\'s).', nerves: ['Femoral nerve', 'Anterior cutaneous branches of femoral nerve', 'Saphenous nerve'], siteLandmark: 'Anterior inferior iliac spine',
    weak: ['quadriceps', 'sartorius', 'pectineus', 'iliopsoas'], weakText: 'Quadriceps and sartorius (with iliacus and pectineus if high).',
    numbNerves: ['Anterior cutaneous branches of femoral nerve', 'Saphenous nerve'], sensoryText: 'Front of the thigh and the medial leg and foot (saphenous).',
    reflexes: 'Knee jerk lost.', signs: 'Knee gives way, especially downstairs; weak hip flexion (Last\'s).', test: 'Extend the knee against resistance.',
    tellApart: 'L3/L4 root: hip adductors (obturator) are weak too.',
    pose: { label: 'Cannot extend the knee', to: { 'knee.flex': 25 } },
  },
  {
    id: 'obturator', title: 'Obturator nerve', say: ['obturator nerve', 'obturator nerve injury'], region: 'lower-limb',
    site: 'Pelvic surgery or tumours, childbirth, obturator hernia.', nerves: ['Obturator nerve', 'Anterior branch of obturator nerve', 'Posterior branch of obturator nerve'], siteLandmark: 'Obturator groove',
    weak: ['adductors', 'adductor-magnus', 'obturator-externus'], weakText: 'Adductor longus, brevis and (adductor part of) magnus, gracilis, obturator externus.',
    numbNerves: ['Obturator nerve'], sensoryText: 'A patch on the medial thigh.',
    reflexes: 'Adductor jerk reduced; knee jerk normal.', signs: 'Little trouble walking, but the affected leg cannot be crossed over the other when sitting (Last\'s).', test: 'Adduct the hip against resistance.',
    tellApart: 'L3/L4 root: the quadriceps and knee jerk are also affected.',
  },
  {
    id: 'superior-gluteal', title: 'Superior gluteal nerve', say: ['superior gluteal nerve', 'trendelenburg', 'trendelenburg sign', 'gluteus medius weakness'], region: 'lower-limb',
    site: 'Hip surgery, misplaced injections in the upper buttock, posterior hip dislocation.', nerves: ['Superior gluteal nerve'], siteLandmark: 'Greater sciatic notch',
    weak: ['gluteus-medius-minimus', 'tfl'], weakText: 'Gluteus medius, gluteus minimus and tensor fasciae latae.', sensoryText: 'None: the nerve is motor.',
    reflexes: 'Normal.', signs: 'Positive Trendelenburg sign: standing on the affected leg, the pelvis drops on the other side; waddling gait with the trunk swaying towards the stance leg (Last\'s).', test: 'Trendelenburg test: stand on one leg.',
    tellApart: 'L5 root: foot dorsiflexion and great toe extension also weak.',
    pose: { label: 'Hip cannot hold the pelvis level (abductors)', to: { 'hip.abd': -10 } },
  },
  {
    id: 'inferior-gluteal', title: 'Inferior gluteal nerve', say: ['inferior gluteal nerve', 'gluteus maximus weakness'], region: 'lower-limb',
    site: 'Hip surgery (posterior approach), injections.', nerves: ['Inferior gluteal nerve'],
    weak: ['gluteus-maximus'], weakText: 'Gluteus maximus.', sensoryText: 'None: the nerve is motor.',
    reflexes: 'Normal.', signs: 'Difficulty rising from sitting and climbing stairs; the trunk lurches backwards in stance (gluteus maximus gait).', test: 'Extend the hip prone against resistance.',
    tellApart: 'S1 root: plantarflexion and the ankle jerk are weak too.',
  },
  {
    id: 'lfcn', title: 'Lateral cutaneous nerve of the thigh (meralgia paraesthetica)', say: ['meralgia paraesthetica', 'meralgia paresthetica', 'lateral femoral cutaneous nerve', 'lateral cutaneous nerve of thigh'], region: 'lower-limb',
    site: 'Compressed below and medial to the anterior superior iliac spine (tight belts, obesity, pregnancy) (Last\'s).', nerves: ['Lateral femoral cutaneous nerve'], siteLandmark: 'Anterior superior iliac spine',
    weak: [], weakText: 'None: the nerve is sensory.', numbNerves: ['Lateral cutaneous nerve of thigh'], sensoryText: 'Burning, tingling or numbness over the upper lateral thigh.',
    reflexes: 'Normal.', signs: 'Pain and paraesthesia only; no weakness.', test: 'Map the sensory change; pressure just medial to the ASIS reproduces it.',
    tellApart: 'L2/L3 root: hip flexion or knee extension weak, knee jerk may be reduced.',
  },
];

/** Root (radicular) lesions, from the examination table: dermatome numb, myotome weak, reflex reduced. */
const DISC: Record<string, string> = {
  C5: 'C4/C5 disc', C6: 'C5/C6 disc', C7: 'C6/C7 disc', C8: 'C7/T1 disc', T1: 'T1/T2 disc (rare)',
  L2: 'L1/L2 disc (rare)', L3: 'L2/L3 disc', L4: 'L3/L4 disc (or far-lateral L4/L5)', L5: 'L4/L5 disc (posterolateral)', S1: 'L5/S1 disc (posterolateral)',
};
for (const r of ROOT_EXAMS) {
  if (!DISC[r.level] || !r.facts) continue;
  LESIONS.push({
    id: `root-${r.level}`, title: `${r.level} root lesion (radiculopathy)`, say: [`${r.level.toLowerCase()} radiculopathy`, `${r.level.toLowerCase()} root lesion`, `${r.level.toLowerCase()} nerve root compression`, `${r.level.toLowerCase()} root compression`],
    region: r.region === 'upper-limb' ? 'upper-limb' : 'lower-limb',
    site: `Usually a prolapsed ${DISC[r.level]} or foraminal narrowing. In the neck a root leaves above its own vertebra, so the C5/C6 disc presses on C6; in the lumbar spine a posterolateral disc presses on the root of the level below (L4/L5 disc on L5).`,
    nerves: [], weak: r.facts, weakText: `Myotome ${r.level}: ${r.keyMuscle}${r.lasts ? ` (Last's: ${r.lasts})` : ''}; usually weakness rather than paralysis, as muscles have more than one root.`,
    numbLevels: [r.level], sensoryText: `The ${r.level} dermatome; the key sensory point is the ${r.keyPoint}. Overlap of neighbouring roots makes the area smaller than the map.`,
    reflexes: r.reflex ? `${r.reflex[0].toUpperCase()}${r.reflex.slice(1)}: reduced or lost.` : 'No reflex tests this root well.', signs: 'Pain radiating in the dermatome, made worse by coughing, neck movement (Spurling) or straight-leg raising (L5, S1).', test: `Key sensory point (${r.keyPoint}) and the key muscle (${r.keyMuscle}).`,
    tellApart: 'A peripheral nerve lesion follows the nerve\'s own skin area and muscles (see the Skin nerves layer), not the dermatome and myotome.',
  });
}

/** The lesion named in the text, if any (the longest phrase wins). */
export function findLesion(text: string): Lesion | undefined {
  const t = ' ' + text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  let best: { l: Lesion; n: number } | undefined;
  for (const l of LESIONS) for (const s of l.say) if (t.includes(' ' + s + ' ') && (!best || s.length > best.n)) best = { l, n: s.length };
  return best?.l;
}
