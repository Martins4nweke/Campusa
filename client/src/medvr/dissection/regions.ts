// Ossevia Dissection (stage D0, 9 Nov 2026): the regions, each a stack of steps opened in the order a dissector works.
// Every step, instruction, identify list, clinical note and question here is original Ossevia text by DivineTech, written
// from anatomical facts (Terminologia Anatomica names, the Z-Anatomy models, public-domain Cunningham). Copyrighted books
// (Cunningham 1940 and 2018, Last's) are used only to check facts and order; nothing is copied from them. Sources: SOURCES.csv.
//
// Layers (the same set for every region; the engine shows them from the models):
//   skin    the skin, opened inside the window by an incision and two flaps
//   fat     the fatty superficial fascia under the opened skin (drawn by us from the skin shell)
//   super   superficial veins and the skin nerves (lie in the fat)
//   fascia  deep fascia
//   muscle  muscles
//   nv      arteries, deep veins and nerves (not the skin nerves)
//   bone    bones, joint capsules and ligaments

export type DissectLayer = 'skin' | 'fat' | 'super' | 'fascia' | 'muscle' | 'nv' | 'bone';
export const LAYER_LABELS: Record<DissectLayer, string> = {
  skin: 'Skin (closed)', fat: 'Superficial fascia (fat)', super: 'Superficial veins and skin nerves', fascia: 'Deep fascia',
  muscle: 'Muscles', nv: 'Arteries, deep veins and nerves', bone: 'Bones and ligaments',
};

export interface DissectStep {
  id: string;
  title: string;
  /** What to do, in plain words (the "Play" part is the action shown on the model). */
  todo: string;
  /** What Play shows: cut (incision then flaps), fat (the fat is cleaned away), fascia (the deep fascia is opened),
   *  find (each structure on the list lights up in turn), reflect (the named muscles are lifted aside, see-through). */
  action: 'cut' | 'fat' | 'fascia' | 'find' | 'reflect';
  /** The structures to tick off (exact model names), each with a short line. */
  identify: { name: string; say: string }[];
  /** For action 'fascia': the sheets opened (default: every sheet of deep fascia). */
  open?: string[];
  /** For action 'reflect': the muscles turned aside. */
  reflect?: string[];
  /** Structures this step needs that the 3D model does not have yet (text only, never filled from a copyrighted figure). */
  gaps?: string[];
  /** A clinical note at the end of a group of steps. */
  clinical?: string;
}

export interface DissectRegion {
  id: string;
  title: string;
  /** Atlas folder of the region (under the atlas base). */
  folder: string;
  /** The bones whose middle gives the limb's axis at the window (a limb), or a fixed upright axis (the trunk). */
  axisBones?: string[];
  axis?: { x: number; z: number };
  /** The skin window: from y bottom to y top (m, model space), its middle as an angle round the axis (0 = front, 180 =
   *  back, negative towards the right side of the body) and how far each side of that it reaches (degrees). rMax: only
   *  skin nearer the axis than this is cut (default 0.075, a limb). */
  window: { yBottom: number; yTop: number; half: number; centre?: number; rMax?: number };
  /** Other atlas folders whose skin is cut too (the chest skin over the pectoral region), and structures taken from them. */
  skins?: string[];
  more?: { folder: string; file: 'vein' | 'nerve' | 'artery' | 'muscle' | 'fascia' | 'bone' | 'ligament'; match: RegExp }[];
  /** Structures of the trunk that reach into the box but are not part of the region. */
  exclude?: RegExp;
  /** Only structures inside this box (model space) are loaded. */
  box: { min: [number, number, number]; max: [number, number, number] };
  /** The step at which each layer first shows (under the layer above it). */
  appears: Record<DissectLayer, number>;
  steps: DissectStep[];
}

// D0: the cubital fossa, the small region the engine is shown on (right upper limb, from the front).
export const CUBITAL_FOSSA: DissectRegion = {
  id: 'cubital-fossa',
  title: 'Cubital fossa (front of the elbow)',
  folder: 'upper-limb',
  axisBones: ['Humerus', 'Radius', 'Ulna'],
  window: { yBottom: 1.03, yTop: 1.19, half: 72 },
  box: { min: [-0.36, 0.95, -0.12], max: [-0.12, 1.27, 0.1] },
  exclude: /latissimus|pectoralis|serratus|subscapularis|teres major/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 5 },
  steps: [
    {
      id: 'skin', title: 'Skin', action: 'cut',
      todo: 'The dashed lines are the cuts. Make a straight cut down the middle of the front of the elbow, from about a hand-width above the elbow crease to the same distance below it, and a cross-cut at each end. Then lift the two flaps of skin and turn them outwards to each side. Cut only through the skin: the veins lie just under it.',
      identify: [],
    },
    {
      id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean the fat away gently, with blunt dissection along the line of the veins. Find the large veins and the thin skin nerves that run with them; keep them in place.',
      identify: [
        { name: 'Cephalic vein', say: 'on the lateral (thumb) side, running up the arm' },
        { name: 'Basilic vein', say: 'on the medial side, running up the arm' },
        { name: 'Median cubital vein', say: 'crosses the front of the elbow, joining the cephalic vein to the basilic vein' },
        { name: 'Median antebrachial vein', say: 'comes up the middle of the forearm' },
        { name: 'Lateral antebrachial cutaneous nerve', say: 'the end of the musculocutaneous nerve; appears beside the biceps tendon, near the cephalic vein' },
        { name: 'Anterior branch of medial antebrachial cutaneous nerve', say: 'runs down near the basilic vein' },
      ],
      clinical: 'The median cubital vein is the usual vein for taking blood and placing a cannula: it is large, near the surface and held in place. Deep to it lie the brachial artery and median nerve, so the needle goes in at a shallow angle; a needle pushed too deep can reach them.',
    },
    {
      id: 'deep-fascia', title: 'Deep fascia', action: 'fascia',
      todo: 'Under the fat is the deep fascia, a thin tough sheet over the muscles. See how the median cubital vein lies on it. Open the fascia along the line of the first cut and turn it aside.',
      identify: [
        { name: 'Brachial fascia', say: 'the deep fascia of the arm' },
        { name: 'Antebrachial fascia', say: 'the deep fascia of the forearm' },
      ],
      gaps: ['Bicipital aponeurosis: a flat band from the biceps tendon that runs medially into the deep fascia of the forearm; it lies between the median cubital vein and the brachial artery. It is not in the 3D model yet.'],
    },
    {
      id: 'boundaries', title: 'Boundaries of the fossa', action: 'find',
      todo: 'Clean the edges of the muscles. The fossa is a triangle: brachioradialis on the lateral side, pronator teres on the medial side, and its top is a line drawn between the two epicondyles of the humerus. Find the biceps tendon in the middle as it goes down to the radius. Play lights each one in turn.',
      identify: [
        { name: 'Brachioradialis muscle', say: 'the lateral boundary' },
        { name: 'Superficial head of pronator teres', say: 'the medial boundary' },
        { name: 'Long head of biceps brachii', say: 'the biceps; its tendon runs down the middle of the fossa to the radius' },
        { name: 'Short head of biceps brachii', say: 'joins the long head to form the tendon' },
      ],
    },
    {
      id: 'contents', title: 'Contents', action: 'find',
      todo: 'Find the contents from lateral to medial: the biceps tendon, the brachial artery just medial to it, and the median nerve medial to the artery. Follow the artery down until it divides into the radial and ulnar arteries. Pull brachioradialis gently aside to find the radial nerve between it and brachialis, where it splits into its superficial and deep branches. Play lights each one in turn.',
      identify: [
        { name: 'Brachial artery', say: 'just medial to the biceps tendon' },
        { name: 'Median nerve', say: 'medial to the brachial artery' },
        { name: 'Radial artery', say: 'the lateral branch of the brachial artery' },
        { name: 'Ulnar artery', say: 'the medial branch, going deep to pronator teres' },
        { name: 'Radial nerve', say: 'under the edge of brachioradialis, on brachialis' },
        { name: 'Superficial branch of radial nerve', say: 'goes on down under brachioradialis (skin of the back of the hand)' },
        { name: 'Deep branch of radial nerve', say: 'goes back into supinator (muscles of the back of the forearm)' },
      ],
      clinical: 'The pulse of the brachial artery is felt just medial to the biceps tendon; this is where the stethoscope goes when blood pressure is measured. In a child, a supracondylar fracture of the humerus can press on or tear the brachial artery and the median nerve here; poor blood flow to the forearm muscles can lead to Volkmann ischaemic contracture.',
    },
    {
      id: 'floor', title: 'Floor', action: 'reflect',
      todo: 'Lift the biceps tendon and the two edge muscles aside to see the floor of the fossa: brachialis above and supinator below. Under them are the capsule of the elbow joint and the bones. Play turns the lifted muscles see-through.',
      reflect: ['Long head of biceps brachii', 'Short head of biceps brachii', 'Brachioradialis muscle', 'Superficial head of pronator teres'],
      identify: [
        { name: 'Brachialis muscle', say: 'the upper part of the floor' },
        { name: 'Supinator', say: 'the lower part of the floor' },
        { name: 'Articular capsule of elbow joint', say: 'under brachialis' },
        { name: 'Humerus', say: 'its lower end, with the epicondyles' },
        { name: 'Radius', say: 'its head and neck, the biceps tendon reaching its tuberosity' },
        { name: 'Ulna', say: 'the coronoid process, under brachialis' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// D1 Upper limb I (9 Nov 2026): pectoral region and axilla, scapular region, front of the arm, back of the arm.
// The right side, on the trunk axis (pectoral, scapular) or the humerus (arm). Original text by DivineTech.

const TRUNK_AXIS = { x: 0, z: -0.015 };

export const PECTORAL_AXILLA: DissectRegion = {
  id: 'pectoral-axilla',
  title: 'Pectoral region, breast and axilla',
  folder: 'upper-limb',
  axis: TRUNK_AXIS,
  window: { yBottom: 1.2, yTop: 1.385, half: 38, centre: -40, rMax: 0.2 },
  skins: ['thorax', 'abdomen', 'spine'],
  more: [
    { folder: 'thorax', file: 'fascia', match: /^(Pectoral|Clavipectoral) fascia \(right\)$/ },
    { folder: 'thorax', file: 'artery', match: /^Pectoral branches of thoraco-acromial artery \(right\)$/ },
    { folder: 'thorax', file: 'bone', match: /^((First|Second|Third|Fourth|Fifth|Sixth) rib|Costal cartilage of (first|second|third|fourth|fifth|sixth) rib) \(right\)$|^(Body|Manubrium) of sternum$/ },
    { folder: 'thorax', file: 'muscle', match: /^(External|Internal) intercostal muscles \(right\)$/ },
  ],
  box: { min: [-0.24, 1.12, -0.09], max: [0.03, 1.46, 0.16] },
  exclude: /trapezius|rhomboid|levator scapulae|infraspinatus|supraspinatus|teres minor|triceps|spinal part of deltoid|acromial part of deltoid|^brachialis|pronator|brachioradialis/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 3 },
  steps: [
    {
      id: 'skin', title: 'Skin', action: 'cut',
      todo: 'The dashed lines are the cuts. Cut straight down the front of the chest on the right, from just below the middle of the clavicle to about the level of the lower end of the sternum, with a cross-cut at each end. Turn the inner flap towards the sternum and the outer flap towards the arm. Cut only through the skin.',
      identify: [],
    },
    {
      id: 'superficial', title: 'Superficial fascia and the breast', action: 'fat',
      todo: 'Clean away the fat. Look for the cephalic vein in the groove between deltoid and pectoralis major. In the body the breast lies in this layer, over pectoralis major.',
      identify: [{ name: 'Cephalic vein', say: 'in the groove between deltoid and pectoralis major (the deltopectoral groove), on its way to the axillary vein' }],
      gaps: [
        'The breast (mammary gland) lies in the superficial fascia, over pectoralis major and part of serratus anterior, from about the 2nd to the 6th rib; a part of it (the axillary tail) reaches up into the axilla. It is not in the 3D model yet.',
        'The skin nerves of the chest (supraclavicular nerves and branches of the intercostal nerves) are not in the 3D model yet.',
      ],
      clinical: 'Most of the lymph from the breast drains to the lymph nodes of the axilla, so a breast cancer often spreads there first; the nodes are felt for in every breast examination. The axillary lymph nodes are not in the 3D model yet.',
    },
    {
      id: 'deep-fascia', title: 'Deep fascia', action: 'fascia', open: ['Pectoral fascia', 'Deltoid fascia'],
      todo: 'The deep fascia over pectoralis major (pectoral fascia) and over deltoid is thin. Lift it off the muscles.',
      identify: [
        { name: 'Pectoral fascia', say: 'over pectoralis major' },
        { name: 'Deltoid fascia', say: 'over deltoid' },
      ],
    },
    {
      id: 'pectoralis-major', title: 'Pectoralis major', action: 'find',
      todo: 'Clean pectoralis major and find its parts: the clavicular head from the clavicle, the larger sternocostal head from the sternum and the upper costal cartilages, and a small abdominal part below. Its fibres twist as they run to the humerus. Find deltoid beside it. Play lights each one in turn.',
      identify: [
        { name: 'Clavicular head of pectoralis major muscle', say: 'from the inner half of the clavicle' },
        { name: 'Sternocostal head of pectoralis major muscle', say: 'from the sternum and the upper six costal cartilages' },
        { name: 'Abdominal part of pectoralis major muscle', say: 'from the sheath of the rectus abdominis' },
        { name: 'Clavicular part of deltoid muscle', say: 'the front of deltoid, beside the groove' },
        { name: 'Cephalic vein', say: 'in the groove between the two muscles' },
      ],
    },
    {
      id: 'reflect-major', title: 'Turn back pectoralis major', action: 'reflect',
      reflect: ['Clavicular head of pectoralis major muscle', 'Sternocostal head of pectoralis major muscle', 'Abdominal part of pectoralis major muscle'],
      todo: 'Cut pectoralis major near the sternum and the clavicle and turn it towards the arm (Play does this). Under it: pectoralis minor, the clavipectoral fascia above it, subclavius under the clavicle, and the nerves and vessels entering the deep surface of pectoralis major.',
      identify: [
        { name: 'Pectoralis minor muscle', say: 'from the 3rd to 5th ribs to the coracoid process' },
        { name: 'Clavipectoral fascia', say: 'the sheet from the clavicle down to pectoralis minor' },
        { name: 'Subclavius muscle', say: 'under the clavicle' },
        { name: 'Lateral pectoral nerve', say: 'pierces the clavipectoral fascia to reach pectoralis major' },
        { name: 'Medial pectoral nerve', say: 'pierces pectoralis minor and supplies both pectoral muscles' },
        { name: 'Pectoral branches of thoraco-acromial artery', say: 'come through the clavipectoral fascia' },
      ],
    },
    {
      id: 'axilla', title: 'Open the axilla', action: 'reflect',
      reflect: ['Pectoralis minor muscle', 'Clavipectoral fascia', 'Subclavius muscle'],
      todo: 'Cut pectoralis minor and the clavipectoral fascia and turn them up (Play does this). Clean the contents of the axilla: the axillary vein in front and towards the chest, the axillary artery, and the cords of the brachial plexus around the artery, named by where they lie against it. Follow the cords to the nerves of the arm.',
      identify: [
        { name: 'Axillary vein', say: 'the most medial and front of the contents' },
        { name: 'Axillary artery', say: 'from the outer border of the first rib to the lower border of teres major' },
        { name: 'Lateral cord of brachial plexus', say: 'lateral to the artery' },
        { name: 'Medial cord of brachial plexus', say: 'medial to the artery' },
        { name: 'Posterior cord of brachial plexus', say: 'behind the artery' },
        { name: 'Musculocutaneous nerve', say: 'from the lateral cord; goes into coracobrachialis' },
        { name: 'Median nerve', say: 'formed by roots from the lateral and medial cords, in front of the artery' },
        { name: 'Ulnar nerve', say: 'from the medial cord' },
        { name: 'Lateral thoracic artery', say: 'runs down on serratus anterior' },
        { name: 'Subscapular artery', say: 'the largest branch, along the lower border of subscapularis' },
      ],
      gaps: ['The lymph nodes of the axilla (in groups along the vessels and the walls) are not in the 3D model yet.'],
    },
    {
      id: 'walls', title: 'Walls of the axilla', action: 'find',
      todo: 'Find the walls. The front wall is the two pectoral muscles (now turned back); the medial wall is serratus anterior on the ribs, with the long thoracic nerve on its surface; the back wall is subscapularis, teres major and latissimus dorsi, with the thoracodorsal nerve and vessels on latissimus. Coracobrachialis and the short head of biceps run along the lateral side. Play lights each one in turn.',
      identify: [
        { name: 'Serratus anterior muscle', say: 'the medial wall' },
        { name: 'Long thoracic nerve', say: 'on serratus anterior' },
        { name: 'Subscapularis muscle', say: 'the back wall, on the scapula' },
        { name: 'Teres major muscle', say: 'the back wall, below subscapularis' },
        { name: 'Latissimus dorsi muscle', say: 'the back wall, winding round teres major' },
        { name: 'Thoracodorsal nerve', say: 'supplies latissimus dorsi' },
        { name: 'Coracobrachialis muscle', say: 'along the lateral side' },
      ],
      clinical: 'The long thoracic nerve lies on the surface of serratus anterior, where it can be hurt in surgery on the axilla (for example removing lymph nodes) or by a blow; serratus anterior then cannot hold the scapula to the chest wall, and the scapula sticks out (winging) when the person pushes against a wall.',
    },
  ],
};

export const SCAPULAR_REGION: DissectRegion = {
  id: 'scapular-region',
  title: 'Scapular region (back of the shoulder)',
  folder: 'upper-limb',
  axis: TRUNK_AXIS,
  window: { yBottom: 1.25, yTop: 1.43, half: 27, centre: -135, rMax: 0.22 },
  skins: ['thorax', 'spine'],
  box: { min: [-0.26, 1.15, -0.17], max: [0.02, 1.5, 0.02] },
  exclude: /pectoralis|serratus|subclavius|biceps|coracobrachialis|brachialis|pronator|brachioradialis/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    {
      id: 'skin', title: 'Skin', action: 'cut',
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down over the right scapula, from the level of the spine of the scapula to below its lower angle, with a cross-cut at each end. Turn the inner flap towards the spine and the outer flap towards the arm.',
      identify: [],
    },
    {
      id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat, which is thick and tough on the back. Look for the skin nerve that comes round the back of deltoid.',
      identify: [{ name: 'Superior lateral brachial cutaneous nerve', say: 'the skin branch of the axillary nerve, at the back of deltoid' }],
      gaps: ['The skin nerves of the back (branches of the dorsal rami of the spinal nerves) are not in the 3D model yet.'],
    },
    {
      id: 'deep-fascia', title: 'Deep fascia', action: 'fascia',
      todo: 'Lift the deep fascia off deltoid.',
      identify: [{ name: 'Deltoid fascia', say: 'over deltoid' }],
    },
    {
      id: 'superficial-muscles', title: 'Superficial muscles', action: 'find',
      todo: 'Clean the superficial muscles: trapezius (its upper, middle and lower parts), the back of deltoid, and latissimus dorsi below. Play lights each one in turn.',
      identify: [
        { name: 'Descending part of trapezius muscle', say: 'the upper fibres, to the outer clavicle' },
        { name: 'Transverse part of trapezius muscle', say: 'the middle fibres, to the acromion and spine of the scapula' },
        { name: 'Ascending part of trapezius muscle', say: 'the lower fibres, to the inner end of the spine of the scapula' },
        { name: 'Scapular spinal part of deltoid muscle', say: 'the back of deltoid, from the spine of the scapula' },
        { name: 'Acromial part of deltoid muscle', say: 'the middle of deltoid, from the acromion' },
        { name: 'Latissimus dorsi muscle', say: 'crosses the lower angle of the scapula' },
      ],
    },
    {
      id: 'reflect-trapezius', title: 'Turn back trapezius', action: 'reflect',
      reflect: ['Descending part of trapezius muscle', 'Transverse part of trapezius muscle', 'Ascending part of trapezius muscle'],
      todo: 'Cut trapezius from the spine of the scapula and turn it towards the vertebrae (Play does this). On its deep surface runs the accessory nerve. Under it: supraspinatus above the spine of the scapula, infraspinatus below it, and along the inner border levator scapulae and the two rhomboids.',
      identify: [
        { name: 'Accessory nerve (XI)', say: 'on the deep surface of trapezius, which it supplies' },
        { name: 'Supraspinatus muscle', say: 'in the fossa above the spine of the scapula' },
        { name: 'Infraspinatus muscle', say: 'in the fossa below the spine' },
        { name: 'Levator scapulae', say: 'to the upper part of the inner border' },
        { name: 'Rhomboid minor muscle', say: 'to the inner border at the root of the spine' },
        { name: 'Rhomboid major muscle', say: 'to the inner border below the spine' },
        { name: 'Dorsal scapular nerve', say: 'supplies levator scapulae and the rhomboids' },
      ],
    },
    {
      id: 'reflect-deltoid', title: 'Turn back deltoid: the spaces', action: 'reflect',
      reflect: ['Scapular spinal part of deltoid muscle', 'Acromial part of deltoid muscle'],
      todo: 'Cut deltoid from the spine of the scapula and turn it outwards (Play does this). Find teres minor and teres major and the long head of triceps passing between them. Above teres major and lateral to the long head is the quadrangular space, with the axillary nerve and posterior circumflex humeral artery going round the neck of the humerus; medial to the long head is the triangular space with the circumflex scapular artery. Find the suprascapular nerve going to supraspinatus and infraspinatus.',
      identify: [
        { name: 'Teres minor muscle', say: 'along the outer border of the scapula, above teres major' },
        { name: 'Teres major muscle', say: 'below teres minor' },
        { name: 'Long head of triceps brachii', say: 'passes between teres minor and teres major' },
        { name: 'Axillary nerve', say: 'through the quadrangular space, round the neck of the humerus' },
        { name: 'Posterior circumflex humeral artery', say: 'with the axillary nerve' },
        { name: 'Circumflex scapular artery', say: 'through the triangular space, onto the back of the scapula' },
        { name: 'Suprascapular nerve', say: 'to supraspinatus and infraspinatus' },
        { name: 'Scapula', say: 'its spine, acromion and the two fossae' },
      ],
      clinical: 'The axillary nerve winds round the surgical neck of the humerus, so a shoulder dislocation or a fracture of the neck of the humerus can injure it: deltoid becomes weak (the arm is hard to lift sideways) and a patch of skin over the lower part of deltoid goes numb. Injury to the accessory nerve (for example in surgery in the neck) weakens trapezius, so the shoulder droops and the arm is hard to raise above the head.',
    },
  ],
};

export const ARM_FRONT: DissectRegion = {
  id: 'arm-front',
  title: 'Front of the arm',
  folder: 'upper-limb',
  axisBones: ['Humerus'],
  window: { yBottom: 1.15, yTop: 1.3, half: 70 },
  box: { min: [-0.3, 1.08, -0.1], max: [-0.1, 1.4, 0.08] },
  exclude: /latissimus|pectoralis|serratus|teres|subscapularis|trapezius|deltoid fascia|rhomboid|infraspinatus|supraspinatus/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 6 },
  steps: [
    {
      id: 'skin', title: 'Skin', action: 'cut',
      todo: 'The dashed lines are the cuts. Cut straight down the middle of the front of the arm, from below the fold of the axilla to a little above the elbow, with a cross-cut at each end. Turn the flaps to each side.',
      identify: [],
    },
    {
      id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Find the cephalic vein on the lateral side and the basilic vein on the medial side, and the skin nerves on the medial side of the arm.',
      identify: [
        { name: 'Cephalic vein', say: 'on the lateral side, going up to the groove beside deltoid' },
        { name: 'Basilic vein', say: 'on the medial side; it goes through the deep fascia about halfway up the arm' },
        { name: 'Medial brachial cutaneous nerve', say: 'skin of the medial side of the arm' },
        { name: 'Medial antebrachial cutaneous nerve', say: 'runs down with the basilic vein to the forearm' },
      ],
    },
    {
      id: 'deep-fascia', title: 'Deep fascia', action: 'fascia', open: ['Brachial fascia'],
      todo: 'Open the deep fascia of the arm along the line of the first cut. From its deep surface two sheets (the intermuscular septa) go to the humerus and divide the arm into a front and a back compartment.',
      identify: [
        { name: 'Brachial fascia', say: 'the deep fascia of the arm' },
        { name: 'Medial intermuscular septum of arm', say: 'between the compartments, on the medial side' },
        { name: 'Lateral intermuscular septum of arm', say: 'between the compartments, on the lateral side' },
      ],
    },
    {
      id: 'muscles', title: 'Muscles of the front compartment', action: 'find',
      todo: 'Clean the muscles of the front compartment: the two heads of biceps, coracobrachialis high on the medial side, and brachialis under biceps in the lower half. Play lights each one in turn.',
      identify: [
        { name: 'Long head of biceps brachii', say: 'from above the glenoid cavity, through the joint' },
        { name: 'Short head of biceps brachii', say: 'from the coracoid process' },
        { name: 'Coracobrachialis muscle', say: 'from the coracoid process to the middle of the humerus' },
        { name: 'Brachialis muscle', say: 'from the lower half of the humerus to the ulna, under biceps' },
      ],
    },
    {
      id: 'neurovascular', title: 'Vessels and nerves on the medial side', action: 'find',
      todo: 'Along the medial side of biceps find the brachial artery with its veins. The median nerve lies lateral to the artery above and crosses in front of it to its medial side lower down. The ulnar nerve lies medial to the artery in the upper arm and then leaves it, going through the medial septum to the back of the medial epicondyle. Play lights each one in turn.',
      identify: [
        { name: 'Brachial artery', say: 'along the medial side of biceps' },
        { name: 'Brachial veins', say: 'two veins beside the artery' },
        { name: 'Median nerve', say: 'crosses in front of the artery, from lateral to medial' },
        { name: 'Ulnar nerve', say: 'medial to the artery above, then goes to the back of the medial epicondyle' },
        { name: 'Deep brachial artery', say: 'leaves the brachial artery high up, with the radial nerve to the back of the arm' },
        { name: 'Superior ulnar collateral artery', say: 'goes with the ulnar nerve' },
      ],
      clinical: 'The cuff for measuring blood pressure is put round the arm because the brachial artery can be pressed against the humerus here. In a cut on the medial side of the arm the brachial artery, median nerve and ulnar nerve lie close together and can be hurt together.',
    },
    {
      id: 'reflect-biceps', title: 'Turn back biceps', action: 'reflect',
      reflect: ['Long head of biceps brachii', 'Short head of biceps brachii'],
      todo: 'Lift biceps aside (Play does this). Find the musculocutaneous nerve coming out of coracobrachialis and running down between biceps and brachialis, which it supplies; below the elbow it becomes a skin nerve of the forearm.',
      identify: [
        { name: 'Musculocutaneous nerve', say: 'between biceps and brachialis' },
        { name: 'Brachialis muscle', say: 'the floor of the front compartment' },
        { name: 'Humerus', say: 'its shaft' },
      ],
    },
  ],
};

export const ARM_BACK: DissectRegion = {
  id: 'arm-back',
  title: 'Back of the arm',
  folder: 'upper-limb',
  axisBones: ['Humerus'],
  window: { yBottom: 1.1, yTop: 1.215, half: 60, centre: 180 },
  box: { min: [-0.3, 1.06, -0.12], max: [-0.1, 1.42, 0.06] },
  exclude: /latissimus|pectoralis|serratus|teres|subscapularis|trapezius|rhomboid|infraspinatus|supraspinatus|biceps|coracobrachialis/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 5 },
  steps: [
    {
      id: 'skin', title: 'Skin', action: 'cut',
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down the middle of the back of the arm, from below deltoid to above the elbow, with a cross-cut at each end. Turn the flaps to each side.',
      identify: [],
    },
    {
      id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat and find the skin nerves of the back and side of the arm.',
      identify: [
        { name: 'Inferior lateral brachial cutaneous nerve', say: 'from the radial nerve, on the lower lateral side of the arm' },
      ],
      gaps: ['The posterior cutaneous nerve of the arm (a skin branch of the radial nerve given off in the axilla) is not in the 3D model yet; the skin nerve over the lower part of deltoid (from the axillary nerve) lies above this window.'],
    },
    {
      id: 'deep-fascia', title: 'Deep fascia', action: 'fascia', open: ['Brachial fascia', 'Deltoid fascia'],
      todo: 'Open the deep fascia of the arm along the line of the first cut.',
      identify: [{ name: 'Brachial fascia', say: 'the deep fascia of the arm' }],
    },
    {
      id: 'triceps', title: 'Triceps', action: 'find',
      todo: 'Clean triceps and find its heads: the long head from below the glenoid cavity, the lateral head from the back of the humerus above the groove for the radial nerve, and the medial head from below the groove, mostly hidden under the other two. They join in one tendon to the olecranon. Play lights each one in turn.',
      identify: [
        { name: 'Long head of triceps brachii', say: 'from below the glenoid cavity of the scapula' },
        { name: 'Lateral head of triceps brachii', say: 'from the humerus above the radial groove' },
        { name: 'Medial head of triceps brachii', say: 'from the humerus below the radial groove (deep)' },
        { name: 'Scapular spinal part of deltoid muscle', say: 'deltoid above' },
      ],
    },
    {
      id: 'radial-nerve', title: 'Turn back the lateral head: the radial nerve', action: 'reflect',
      reflect: ['Lateral head of triceps brachii'],
      todo: 'Cut the lateral head of triceps and turn it aside (Play does this). In the groove on the back of the humerus find the radial nerve with the deep brachial artery, spiralling from the medial side to the lateral side, between the lateral and medial heads.',
      identify: [
        { name: 'Radial nerve', say: 'in the radial groove of the humerus' },
        { name: 'Deep brachial artery', say: 'goes with the radial nerve' },
        { name: 'Middle collateral artery', say: 'a branch of the deep brachial artery, down the back' },
        { name: 'Radial collateral artery', say: 'the other branch, with the radial nerve to the lateral side' },
        { name: 'Humerus', say: 'the radial groove on its back' },
      ],
      clinical: 'The radial nerve lies on the bone in the middle of the back of the humerus, so a fracture of the shaft of the humerus can injure it: the muscles that lift the wrist and fingers are weak (wrist drop), while triceps is usually spared because its branches leave the nerve higher up.',
    },
    {
      id: 'medial-side', title: 'The medial side and the elbow', action: 'find',
      todo: 'Follow the ulnar nerve down the medial side of triceps to the groove behind the medial epicondyle, where it can be rolled under the finger. Play lights each one in turn.',
      identify: [
        { name: 'Ulnar nerve', say: 'behind the medial epicondyle' },
        { name: 'Superior ulnar collateral artery', say: 'goes with the ulnar nerve' },
        { name: 'Medial intermuscular septum of arm', say: 'the ulnar nerve goes through it to the back' },
        { name: 'Medial head of triceps brachii', say: 'beside the nerve' },
      ],
      clinical: 'Behind the medial epicondyle the ulnar nerve lies just under the skin (the "funny bone"); a knock there gives tingling into the little finger, and long pressure there or a fracture of the medial epicondyle can damage it.',
    },
  ],
};

export const DISSECT_REGIONS: Record<string, DissectRegion> = {
  [CUBITAL_FOSSA.id]: CUBITAL_FOSSA, [PECTORAL_AXILLA.id]: PECTORAL_AXILLA, [SCAPULAR_REGION.id]: SCAPULAR_REGION, [ARM_FRONT.id]: ARM_FRONT, [ARM_BACK.id]: ARM_BACK,
};
