// Origin, insertion and main actions of each muscle group in the atlas, for the muscle card. Written in
// Ossevia's own words from standard anatomy and checked against Last's Anatomy (9th ed.); where Last's and
// current texts differ, the card follows current usage and the difference is noted in DECISIONS.md.
// Keys are muscle-fact ids (atlasFacts.ts); facts repeated in another region share one entry (DETAIL_OF).

export interface MuscleDetail {
  origin: string;
  insertion: string;
  actions: string;
}

export const MUSCLE_DETAILS: Record<string, MuscleDetail> = {
  // ---- Shoulder girdle and shoulder ----
  deltoid: { origin: 'Lateral third of the clavicle, acromion and spine of the scapula', insertion: 'Deltoid tuberosity of the humerus', actions: 'Abducts the arm (middle fibres, after the first 15°); anterior fibres flex and medially rotate, posterior fibres extend and laterally rotate' },
  supraspinatus: { origin: 'Supraspinous fossa of the scapula', insertion: 'Upper facet of the greater tubercle of the humerus', actions: 'Starts abduction of the arm; holds the head of the humerus in the glenoid (rotator cuff)' },
  infraspinatus: { origin: 'Infraspinous fossa of the scapula', insertion: 'Middle facet of the greater tubercle of the humerus', actions: 'Laterally rotates the arm; rotator cuff' },
  'teres-minor': { origin: 'Upper two-thirds of the lateral border of the scapula (dorsal surface)', insertion: 'Lower facet of the greater tubercle of the humerus', actions: 'Laterally rotates the arm; rotator cuff' },
  subscapularis: { origin: 'Subscapular fossa', insertion: 'Lesser tubercle of the humerus', actions: 'Medially rotates the arm; rotator cuff' },
  'teres-major': { origin: 'Dorsal surface of the inferior angle of the scapula', insertion: 'Medial lip of the intertubercular sulcus of the humerus', actions: 'Adducts, medially rotates and extends the arm' },
  latissimus: { origin: 'Spines of T7–T12, thoracolumbar fascia, posterior iliac crest, lower 3–4 ribs (and often the inferior angle of the scapula)', insertion: 'Floor of the intertubercular sulcus of the humerus', actions: 'Extends, adducts and medially rotates the arm; pulls the body up when climbing' },
  trapezius: { origin: 'Superior nuchal line, external occipital protuberance, ligamentum nuchae, spines of C7–T12', insertion: 'Lateral third of the clavicle, acromion and spine of the scapula', actions: 'Upper fibres elevate and, with serratus anterior, rotate the scapula upwards; middle fibres retract; lower fibres depress' },
  'levator-scapulae': { origin: 'Transverse processes of C1–C4', insertion: 'Medial border of the scapula from the superior angle to the spine', actions: 'Elevates the scapula and rotates it downwards (glenoid turns down)' },
  rhomboids: { origin: 'Spines of C7–T5 (minor C7–T1, major T2–T5)', insertion: 'Medial border of the scapula from the spine to the inferior angle', actions: 'Retract the scapula and rotate it downwards' },
  'serratus-anterior': { origin: 'Outer surfaces of the upper eight or nine ribs', insertion: 'Costal surface of the medial border of the scapula', actions: 'Protracts the scapula (punching) and, with trapezius, rotates it upwards for raising the arm above the head; holds it to the chest wall' },
  'pectoralis-major': { origin: 'Clavicular head: medial half of the clavicle; sternocostal head: sternum, upper six costal cartilages and the external oblique aponeurosis', insertion: 'Lateral lip of the intertubercular sulcus of the humerus', actions: 'Adducts and medially rotates the arm; the clavicular head flexes it, the sternocostal head extends it from flexion' },
  'pectoralis-minor': { origin: 'Ribs 3–5 near their costal cartilages', insertion: 'Coracoid process of the scapula', actions: 'Draws the scapula forwards and down; lifts the ribs in forced inspiration' },
  subclavius: { origin: 'First rib and its costal cartilage', insertion: 'Groove on the under surface of the clavicle', actions: 'Steadies the clavicle at the sternoclavicular joint, pulling it down and in' },
  // ---- Arm ----
  biceps: { origin: 'Long head: supraglenoid tubercle; short head: tip of the coracoid process', insertion: 'Radial tuberosity, and through the bicipital aponeurosis into the deep fascia of the forearm', actions: 'Supinates the forearm (strongest with the elbow bent) and flexes the elbow; weakly flexes the shoulder' },
  coracobrachialis: { origin: 'Tip of the coracoid process', insertion: 'Middle of the medial border of the humerus', actions: 'Flexes and adducts the arm' },
  brachialis: { origin: 'Lower half of the front of the humerus', insertion: 'Coronoid process and tuberosity of the ulna', actions: 'Flexes the elbow in every position of the forearm' },
  triceps: { origin: 'Long head: infraglenoid tubercle; lateral head: back of the humerus above the radial groove; medial head: back of the humerus below the radial groove', insertion: 'Olecranon of the ulna', actions: 'Extends the elbow; the long head also helps extend and adduct the arm' },
  anconeus: { origin: 'Back of the lateral epicondyle of the humerus', insertion: 'Lateral side of the olecranon and upper back of the ulna', actions: 'Helps triceps extend the elbow; steadies the elbow joint' },
  // ---- Forearm, front ----
  'pronator-teres': { origin: 'Humeral head: medial epicondyle (common flexor origin); ulnar head: coronoid process', insertion: 'Middle of the lateral surface of the radius', actions: 'Pronates the forearm; helps flex the elbow' },
  fcr: { origin: 'Medial epicondyle of the humerus (common flexor origin)', insertion: 'Bases of the second (and third) metacarpals', actions: 'Flexes the wrist and abducts it (radial deviation)' },
  'palmaris-longus': { origin: 'Medial epicondyle of the humerus (common flexor origin)', insertion: 'Flexor retinaculum and palmar aponeurosis', actions: 'Flexes the wrist; tenses the palmar aponeurosis. Absent in some people' },
  fcu: { origin: 'Humeral head: medial epicondyle; ulnar head: olecranon and upper posterior border of the ulna', insertion: 'Pisiform, and through it the hook of the hamate and base of the fifth metacarpal', actions: 'Flexes the wrist and adducts it (ulnar deviation)' },
  fds: { origin: 'Humero-ulnar head: medial epicondyle and coronoid process; radial head: anterior oblique line of the radius', insertion: 'Sides of the middle phalanges of the four fingers', actions: 'Flexes the proximal interphalangeal joints of the fingers, then the metacarpophalangeal joints and the wrist' },
  fdp: { origin: 'Upper three-quarters of the front and medial surfaces of the ulna and the interosseous membrane', insertion: 'Bases of the distal phalanges of the four fingers', actions: 'Flexes the distal interphalangeal joints of the fingers, then the other finger joints and the wrist' },
  fpl: { origin: 'Front of the radius and the interosseous membrane', insertion: 'Base of the distal phalanx of the thumb', actions: 'Flexes the interphalangeal joint of the thumb, then its other joints' },
  'pronator-quadratus': { origin: 'Lower quarter of the front of the ulna', insertion: 'Lower quarter of the front of the radius', actions: 'Pronates the forearm (the main pronator); holds the radius and ulna together' },
  // ---- Forearm, back ----
  brachioradialis: { origin: 'Upper two-thirds of the lateral supracondylar ridge of the humerus', insertion: 'Lateral side of the lower end of the radius, above the styloid process', actions: 'Flexes the elbow, strongest with the forearm midway between pronation and supination' },
  ecrl: { origin: 'Lower third of the lateral supracondylar ridge of the humerus', insertion: 'Back of the base of the second metacarpal', actions: 'Extends and abducts the wrist; steadies the wrist when the fist is clenched' },
  ecrb: { origin: 'Lateral epicondyle of the humerus (common extensor origin)', insertion: 'Back of the base of the third metacarpal', actions: 'Extends and abducts the wrist' },
  supinator: { origin: 'Lateral epicondyle, radial collateral and annular ligaments, and the supinator crest of the ulna', insertion: 'Lateral, back and front surfaces of the upper third of the radius', actions: 'Supinates the forearm (alone when the elbow is straight and the movement slow)' },
  'ext-digitorum': { origin: 'Lateral epicondyle of the humerus (common extensor origin)', insertion: 'Extensor expansions of the four fingers, to the middle and distal phalanges', actions: 'Extends the fingers, mainly at the metacarpophalangeal joints, and helps extend the wrist' },
  edm: { origin: 'Lateral epicondyle of the humerus (common extensor origin)', insertion: 'Extensor expansion of the little finger', actions: 'Extends the little finger' },
  ecu: { origin: 'Lateral epicondyle of the humerus and the posterior border of the ulna', insertion: 'Base of the fifth metacarpal', actions: 'Extends and adducts the wrist' },
  'thumb-extensors': { origin: 'Backs of the radius and ulna and the interosseous membrane', insertion: 'Abductor pollicis longus: base of the first metacarpal; extensor pollicis brevis: base of the proximal phalanx; extensor pollicis longus: base of the distal phalanx of the thumb', actions: 'Abduct and extend the thumb; the long extensor extends its interphalangeal joint (and hooks round the dorsal radial tubercle)' },
  'extensor-indicis': { origin: 'Back of the lower ulna and the interosseous membrane', insertion: 'Extensor expansion of the index finger', actions: 'Extends the index finger independently' },
  // ---- Hand ----
  thenar: { origin: 'Flexor retinaculum and the tubercles of the scaphoid and trapezium', insertion: 'Abductor and flexor brevis: base of the proximal phalanx of the thumb; opponens: lateral border of the first metacarpal', actions: 'Abduct, flex and oppose the thumb' },
  'adductor-pollicis': { origin: 'Oblique head: capitate and bases of the second and third metacarpals; transverse head: shaft of the third metacarpal', insertion: 'Medial side of the base of the proximal phalanx of the thumb', actions: 'Adducts the thumb (pinch and grip)' },
  hypothenar: { origin: 'Pisiform, hook of the hamate and the flexor retinaculum', insertion: 'Abductor and flexor: base of the proximal phalanx of the little finger; opponens: medial border of the fifth metacarpal', actions: 'Abduct, flex and oppose the little finger' },
  'lumbricals-hand': { origin: 'Tendons of flexor digitorum profundus in the palm', insertion: 'Radial side of the extensor expansions of the fingers', actions: 'Flex the metacarpophalangeal joints and extend the interphalangeal joints' },
  'interossei-hand': { origin: 'Palmar: one side of the second, fourth and fifth metacarpals; dorsal: adjacent sides of the metacarpals', insertion: 'Bases of the proximal phalanges and the extensor expansions', actions: 'Palmar adduct the fingers (PAD), dorsal abduct them (DAB); both flex the metacarpophalangeal and extend the interphalangeal joints' },
  // ---- Gluteal region and hip ----
  'gluteus-maximus': { origin: 'Ilium behind the posterior gluteal line, back of the sacrum and coccyx, sacrotuberous ligament', insertion: 'Iliotibial tract (most) and the gluteal tuberosity of the femur', actions: 'Extends the hip (rising from sitting, climbing); laterally rotates; steadies the extended knee through the iliotibial tract' },
  'gluteus-medius-minimus': { origin: 'Outer surface of the ilium between the gluteal lines', insertion: 'Greater trochanter (medius: lateral surface; minimus: anterior surface)', actions: 'Abduct the hip and medially rotate it; keep the pelvis level when the other foot is off the ground' },
  tfl: { origin: 'Anterior superior iliac spine and the front of the outer lip of the iliac crest', insertion: 'Iliotibial tract', actions: 'Helps flex, abduct and medially rotate the hip; steadies the extended knee' },
  piriformis: { origin: 'Front of the sacrum (S2–S4)', insertion: 'Upper border of the greater trochanter', actions: 'Laterally rotates the extended hip; abducts the flexed hip' },
  'obturator-internus': { origin: 'Inner surface of the obturator membrane and the surrounding bone (superior gemellus: ischial spine)', insertion: 'Medial surface of the greater trochanter (with the gemelli)', actions: 'Laterally rotates the extended hip; abducts the flexed hip; steadies the head of the femur' },
  'quadratus-femoris': { origin: 'Lateral border of the ischial tuberosity (inferior gemellus: upper ischial tuberosity)', insertion: 'Quadrate tubercle on the intertrochanteric crest (gemellus: medial greater trochanter)', actions: 'Laterally rotates the hip' },
  'obturator-externus': { origin: 'Outer surface of the obturator membrane and the surrounding bone', insertion: 'Trochanteric fossa of the femur', actions: 'Laterally rotates the hip' },
  iliopsoas: { origin: 'Psoas major: bodies, discs and transverse processes of T12–L5; iliacus: iliac fossa', insertion: 'Lesser trochanter of the femur', actions: 'Flexes the hip (the strongest flexor); flexes the trunk on the thigh, as in sitting up' },
  // ---- Thigh ----
  sartorius: { origin: 'Anterior superior iliac spine', insertion: 'Upper medial surface of the tibia (pes anserinus)', actions: 'Flexes, abducts and laterally rotates the hip and flexes the knee (sitting cross-legged)' },
  quadriceps: { origin: 'Rectus femoris: anterior inferior iliac spine and above the acetabulum; vasti: shaft of the femur (lateralis: greater trochanter and lateral lip of the linea aspera; medialis: intertrochanteric line and medial lip; intermedius: front and lateral shaft)', insertion: 'Patella, and through the patellar ligament the tibial tuberosity', actions: 'Extends the knee; rectus femoris also flexes the hip; the lowest fibres of vastus medialis help keep the patella in line' },
  pectineus: { origin: 'Pecten pubis', insertion: 'Pectineal line of the femur', actions: 'Adducts and flexes the hip' },
  adductors: { origin: 'Body and inferior ramus of the pubis (gracilis: the lower body of the pubis and its inferior ramus)', insertion: 'Longus and brevis: linea aspera; gracilis: upper medial surface of the tibia (pes anserinus)', actions: 'Adduct the hip; gracilis also flexes the knee and medially rotates the leg' },
  'adductor-magnus': { origin: 'Adductor part: ischiopubic ramus; hamstring part: ischial tuberosity', insertion: 'Adductor part: gluteal tuberosity, linea aspera and medial supracondylar line; hamstring part: adductor tubercle', actions: 'Adducts the hip; the hamstring part also extends it' },
  hamstrings: { origin: 'Ischial tuberosity', insertion: 'Semitendinosus: upper medial tibia (pes anserinus); semimembranosus: back of the medial condyle of the tibia; biceps femoris: head of the fibula', actions: 'Extend the hip and flex the knee; with the knee bent, semitendinosus and semimembranosus rotate the leg medially, biceps laterally' },
  'biceps-femoris-short': { origin: 'Lateral lip of the linea aspera and the lateral supracondylar line', insertion: 'Head of the fibula (with the long head)', actions: 'Flexes the knee and laterally rotates the bent leg' },
  // ---- Leg ----
  'anterior-leg': { origin: 'Lateral surface of the tibia, front of the fibula and the interosseous membrane', insertion: 'Tibialis anterior: medial cuneiform and base of the first metatarsal; extensor hallucis longus: distal phalanx of the big toe; extensor digitorum longus: extensor expansions of the lateral four toes; fibularis tertius: base of the fifth metatarsal', actions: 'Dorsiflex the ankle and extend the toes; tibialis anterior inverts the foot, fibularis tertius everts it' },
  'lateral-leg': { origin: 'Lateral surface of the fibula (longus upper two-thirds, brevis lower two-thirds)', insertion: 'Longus: medial cuneiform and base of the first metatarsal (crossing the sole); brevis: tuberosity of the base of the fifth metatarsal', actions: 'Evert the foot; longus also supports the arches; both help plantarflex' },
  'triceps-surae': { origin: 'Gastrocnemius: above the medial and lateral femoral condyles; soleus: soleal line of the tibia and back of the upper fibula; plantaris: above the lateral femoral condyle', insertion: 'Calcaneal tuberosity through the calcaneal (Achilles) tendon', actions: 'Plantarflex the ankle (push-off in walking, standing on tiptoe); gastrocnemius also flexes the knee; soleus steadies the leg on the foot in standing' },
  popliteus: { origin: 'Lateral surface of the lateral femoral condyle (and the lateral meniscus)', insertion: 'Back of the tibia above the soleal line', actions: 'Unlocks the extended knee by laterally rotating the femur on the tibia (or medially rotating the tibia)' },
  'deep-posterior-leg': { origin: 'Back of the tibia, fibula and interosseous membrane', insertion: 'Tibialis posterior: tuberosity of the navicular and most tarsal bones; flexor digitorum longus: distal phalanges of the lateral four toes; flexor hallucis longus: distal phalanx of the big toe', actions: 'Plantarflex the ankle; tibialis posterior inverts the foot and supports the medial arch; the long flexors flex the toes' },
  // ---- Foot ----
  'dorsum-foot': { origin: 'Upper surface of the calcaneus', insertion: 'Extensor hallucis brevis: proximal phalanx of the big toe; extensor digitorum brevis: long extensor tendons of toes 2–4', actions: 'Help extend the toes' },
  'medial-plantar': { origin: 'Medial process of the calcaneal tuberosity (flexor hallucis brevis: cuboid and lateral cuneiform)', insertion: 'Abductor hallucis and flexor hallucis brevis: base of the proximal phalanx of the big toe; flexor digitorum brevis: middle phalanges of toes 2–5', actions: 'Abduct and flex the big toe, flex the toes, and support the arches' },
  'lateral-plantar': { origin: 'Calcaneus, bases of the metatarsals and the long plantar ligament', insertion: 'Quadratus plantae: flexor digitorum longus tendon; adductor hallucis: base of the proximal phalanx of the big toe; fifth-toe muscles: proximal phalanx of the fifth toe; interossei: proximal phalanges', actions: 'Flex and move the toes, adduct the big toe, and support the arches' },
  'lumbricals-foot': { origin: 'Tendons of flexor digitorum longus', insertion: 'Medial sides of the extensor expansions of toes 2–5', actions: 'Flex the metatarsophalangeal joints and extend the interphalangeal joints' },
  // ---- Back ----
  'erector-spinae': { origin: 'A thick tendon from the sacrum, iliac crest and lumbar spines', insertion: 'Iliocostalis: angles of the ribs; longissimus: transverse processes and the mastoid process; spinalis: spines higher up', actions: 'Extends and laterally bends the vertebral column; controls bending forwards' },
  transversospinales: { origin: 'Transverse processes (multifidus also the sacrum and iliac crest)', insertion: 'Spines one to six vertebrae higher (semispinalis capitis: the occipital bone)', actions: 'Extend and rotate the vertebral column; steady the vertebrae (multifidus)' },
  'segmental-back': { origin: 'Interspinales: spines; intertransversarii: transverse processes', insertion: 'The next vertebra up', actions: 'Steady adjacent vertebrae; help extend and bend the spine sideways' },
  splenius: { origin: 'Lower ligamentum nuchae and spines of C7–T6', insertion: 'Capitis: mastoid process and superior nuchal line; cervicis: transverse processes of C1–C3', actions: 'Extend the head and neck and rotate them to the same side' },
  suboccipital: { origin: 'Spine of the axis (rectus major, inferior oblique), posterior tubercle of the atlas (rectus minor), transverse process of the atlas (superior oblique)', insertion: 'Occipital bone below the inferior nuchal line, and the transverse process of the atlas (inferior oblique)', actions: 'Extend the head and rotate it at the atlanto-axial joints; fine posture control' },
  'quadratus-lumborum': { origin: 'Iliolumbar ligament and the back of the iliac crest', insertion: 'Twelfth rib and the transverse processes of L1–L4', actions: 'Fixes the twelfth rib in inspiration; bends the trunk to the same side; hip hitching' },
  'serratus-posterior': { origin: 'Superior: spines of C7–T3; inferior: spines of T11–L2', insertion: 'Superior: ribs 2–5; inferior: ribs 9–12', actions: 'Respiratory role is doubtful; thought to raise (superior) and lower (inferior) the ribs' },
  // ---- Head and neck ----
  'facial-expression': { origin: 'Mostly bones of the face and the fascia', insertion: 'The skin of the face', actions: 'Move the skin to make expressions; close the eyes (orbicularis oculi) and the lips (orbicularis oris); buccinator keeps food between the teeth' },
  masseter: { origin: 'Zygomatic arch', insertion: 'Lateral surface of the ramus and angle of the mandible', actions: 'Elevates the mandible (closes the jaw)' },
  temporalis: { origin: 'Floor of the temporal fossa and the temporal fascia', insertion: 'Coronoid process and front of the ramus of the mandible', actions: 'Elevates the mandible; the posterior fibres retract it' },
  'medial-pterygoid': { origin: 'Medial surface of the lateral pterygoid plate and the tuberosity of the maxilla', insertion: 'Medial surface of the ramus and angle of the mandible', actions: 'Elevates and protrudes the mandible; with the lateral pterygoid moves it from side to side' },
  'lateral-pterygoid': { origin: 'Upper head: infratemporal surface of the greater wing of the sphenoid; lower head: lateral surface of the lateral pterygoid plate', insertion: 'Neck of the mandible, articular disc and capsule of the temporomandibular joint', actions: 'Protrudes the mandible and opens the jaw (pulls the condyle forwards); side-to-side grinding' },
  'digastric-anterior': { origin: 'Digastric fossa of the mandible', insertion: 'Intermediate tendon, held to the hyoid by a fibrous loop', actions: 'Opens the jaw; raises the hyoid' },
  'digastric-posterior': { origin: 'Mastoid notch of the temporal bone', insertion: 'Intermediate tendon, held to the hyoid by a fibrous loop', actions: 'Raises and draws back the hyoid; helps open the jaw' },
  mylohyoid: { origin: 'Mylohyoid line of the mandible', insertion: 'Midline raphe and body of the hyoid', actions: 'Raises the floor of the mouth and the hyoid in swallowing; helps open the jaw' },
  stylohyoid: { origin: 'Styloid process of the temporal bone', insertion: 'Junction of the body and greater horn of the hyoid (splitting round the digastric tendon)', actions: 'Raises and draws back the hyoid in swallowing' },
  geniohyoid: { origin: 'Inferior mental spine of the mandible', insertion: 'Body of the hyoid', actions: 'Draws the hyoid forwards and up; helps open the jaw' },
  infrahyoid: { origin: 'Sternohyoid and sternothyroid: back of the manubrium; omohyoid: upper border of the scapula near the suprascapular notch', insertion: 'Sternohyoid and omohyoid: body of the hyoid; sternothyroid: oblique line of the thyroid cartilage', actions: 'Depress the hyoid and larynx after swallowing and in speech' },
  thyrohyoid: { origin: 'Oblique line of the thyroid cartilage', insertion: 'Greater horn and body of the hyoid', actions: 'Depresses the hyoid, or raises the larynx when the hyoid is fixed' },
  tongue: { origin: 'Genioglossus: superior mental spine of the mandible; hyoglossus: body and greater horn of the hyoid', insertion: 'Into the tongue', actions: 'Genioglossus protrudes the tongue (paralysis: it deviates to the weak side); hyoglossus depresses it' },
  stylopharyngeus: { origin: 'Styloid process of the temporal bone', insertion: 'Wall of the pharynx and the thyroid cartilage', actions: 'Raises the pharynx and larynx in swallowing' },
  sternocleidomastoid: { origin: 'Sternal head: front of the manubrium; clavicular head: medial third of the clavicle', insertion: 'Mastoid process and the lateral half of the superior nuchal line', actions: 'One side: tilts the head to the same side and turns the face to the other side; both: flex the neck, and lift the sternum in forced inspiration' },
  scalenes: { origin: 'Transverse processes of the cervical vertebrae', insertion: 'Anterior and medius: first rib; posterior: second rib', actions: 'Raise the first two ribs in inspiration; bend the neck to the same side' },
  prevertebral: { origin: 'Fronts of the cervical and upper thoracic vertebrae and their transverse processes', insertion: 'Higher vertebrae and the base of the occipital bone (rectus capitis lateralis: jugular process)', actions: 'Flex the head and neck; bend them sideways' },
  'extraocular-iii': { origin: 'Recti and levator: common tendinous ring and the lesser wing of the sphenoid; inferior oblique: floor of the orbit near the lacrimal groove', insertion: 'Recti: the sclera in front of the equator; inferior oblique: the sclera behind the equator; levator: the upper eyelid', actions: 'Superior rectus elevates, inferior rectus depresses, medial rectus adducts, inferior oblique elevates the adducted eye and extorts; levator raises the upper eyelid' },
  'superior-oblique': { origin: 'Body of the sphenoid above the optic canal', insertion: 'Sclera behind the equator, after its tendon turns through the trochlea', actions: 'Depresses the adducted eye (looking down and in, as when reading or going downstairs) and intorts' },
  'lateral-rectus': { origin: 'Common tendinous ring', insertion: 'Lateral sclera in front of the equator', actions: 'Abducts the eye' },
  cricothyroid: { origin: 'Front and side of the arch of the cricoid cartilage', insertion: 'Lower border and inferior horn of the thyroid cartilage', actions: 'Tilts the thyroid cartilage forwards, lengthening and tensing the vocal folds (raises the pitch)' },
  'larynx-intrinsic': { origin: 'Cricoid, arytenoid and thyroid cartilages', insertion: 'Arytenoid cartilages and the vocal folds', actions: 'Posterior crico-arytenoid opens the vocal folds (the only abductor); the others close them and adjust their tension' },
  // ---- Thorax ----
  diaphragm: { origin: 'Back of the xiphoid process, inner surfaces of the lower six costal cartilages and ribs, the arcuate ligaments, and the crura from L1–L3 (right) and L1–L2 (left)', insertion: 'Central tendon', actions: 'Main muscle of inspiration: contracts and descends, enlarging the chest; helps raise abdominal pressure' },
  'external-intercostals': { origin: 'Lower border of each rib', insertion: 'Upper border of the rib below (fibres run down and forwards)', actions: 'Raise the ribs in inspiration; keep the intercostal spaces from being drawn in' },
  'internal-intercostals': { origin: 'Lower border of each rib', insertion: 'Upper border of the rib below (fibres run down and backwards)', actions: 'Lower the ribs in forced expiration (the parts between the costal cartilages help inspiration)' },
  'innermost-intercostals': { origin: 'Inner surfaces of the ribs', insertion: 'Inner surface of the rib below', actions: 'Act with the internal intercostals' },
  'transversus-thoracis': { origin: 'Back of the lower sternum and xiphoid process', insertion: 'Inner surfaces of costal cartilages 2–6', actions: 'Pulls the costal cartilages down; weak expiratory muscle' },
  'levatores-costarum': { origin: 'Transverse processes of C7–T11', insertion: 'Outer surface of the rib below, between the tubercle and the angle', actions: 'Raise the ribs; help bend and rotate the spine' },
  // ---- Abdomen ----
  'rectus-abdominis': { origin: 'Pubic crest and pubic symphysis', insertion: 'Xiphoid process and costal cartilages 5–7', actions: 'Flexes the trunk; with the other wall muscles raises abdominal pressure (coughing, straining, forced expiration)' },
  'external-oblique': { origin: 'Outer surfaces of the lower eight ribs', insertion: 'Linea alba, pubic tubercle and front half of the iliac crest; its lower border forms the inguinal ligament', actions: 'Flexes and rotates the trunk (to the opposite side); compresses the abdomen' },
  'internal-oblique': { origin: 'Thoracolumbar fascia, front two-thirds of the iliac crest and lateral two-thirds of the inguinal ligament', insertion: 'Lower three or four ribs, linea alba, and with transversus the pubic crest (conjoint tendon)', actions: 'Flexes and rotates the trunk (to the same side); compresses the abdomen' },
  'transversus-abdominis': { origin: 'Inner surfaces of the lower six costal cartilages, thoracolumbar fascia, iliac crest and lateral third of the inguinal ligament', insertion: 'Linea alba and, with internal oblique, the pubic crest (conjoint tendon)', actions: 'Compresses the abdomen like a corset; core stability' },
  pyramidalis: { origin: 'Pubic crest, in front of rectus abdominis', insertion: 'Linea alba', actions: 'Tenses the linea alba. Absent in some people' },
  psoas: { origin: 'Bodies, discs and transverse processes of T12–L5', insertion: 'Lesser trochanter of the femur (with iliacus)', actions: 'Flexes the hip; bends the lumbar spine to the same side; with the other side flexes the trunk' },
  iliacus: { origin: 'Iliac fossa and the ala of the sacrum', insertion: 'Lesser trochanter of the femur (with psoas)', actions: 'Flexes the hip' },
  // ---- Pelvis and perineum ----
  'levator-ani': { origin: 'Back of the body of the pubis, the tendinous arch over obturator internus, and the ischial spine', insertion: 'Perineal body, the anal canal, the anococcygeal body and the coccyx; puborectalis loops behind the anorectal junction', actions: 'Supports the pelvic organs; resists rises in abdominal pressure; puborectalis keeps the anorectal angle (continence)' },
  coccygeus: { origin: 'Ischial spine', insertion: 'Lower sacrum and coccyx', actions: 'Supports the pelvic floor; pulls the coccyx forwards' },
  'external-anal-sphincter': { origin: 'Surrounds the anal canal; deep, superficial and subcutaneous parts (superficial part from the coccyx)', insertion: 'Perineal body', actions: 'Closes the anal canal (voluntary continence)' },
  bulbospongiosus: { origin: 'Perineal body', insertion: 'Round the vaginal and urethral openings, over the bulb of the vestibule, to the clitoris (in the male, round the bulb of the penis)', actions: 'Narrows the vaginal opening; compresses the bulb; in the male empties the urethra' },
  ischiocavernosus: { origin: 'Ischial ramus and the back of the perineal membrane', insertion: 'Crus of the clitoris (or penis)', actions: 'Maintains erection by compressing the crus' },
  'superficial-transverse-perineal': { origin: 'Ischial ramus just behind the perineal membrane', insertion: 'Perineal body', actions: 'Steadies the perineal body' },
  'deep-transverse-perineal': { origin: 'Ischial ramus, above the perineal membrane', insertion: 'Perineal body', actions: 'Steadies the perineal body; in women mostly smooth muscle' },
};

/** Facts repeated in another region (same muscle, region-specific match) share one entry. */
const DETAIL_OF: Record<string, string> = {
  'trapezius-back': 'trapezius',
  'latissimus-back': 'latissimus',
  'rhomboids-back': 'rhomboids',
  'levator-scapulae-back': 'levator-scapulae',
  'quadratus-lumborum-abd': 'quadratus-lumborum',
  'psoas-abd': 'psoas',
  'iliacus-abd': 'iliacus',
  'piriformis-pel': 'piriformis',
  'obturator-internus-pel': 'obturator-internus',
};

export function detailFor(factId: string): MuscleDetail | undefined {
  return MUSCLE_DETAILS[DETAIL_OF[factId] ?? factId];
}
