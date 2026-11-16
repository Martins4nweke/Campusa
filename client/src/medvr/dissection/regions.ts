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
   *  find (each structure on the list lights up in turn), reflect (the named muscles are lifted aside, see-through),
   *  clip (the back of the named structures is cut away, as when the laminae are removed). */
  action: 'cut' | 'fat' | 'fascia' | 'find' | 'reflect' | 'clip';
  /** Stage D5, for action 'clip': the structures cut away behind a flat cut (model z; the back of the body is -z),
   *  only between the window's heights (the laminae and spines taken off to open the vertebral canal; the dura opened).
   *  Stage D6: or x, a cut from the side: the outer part (x below it, the right side) goes (the ramus of the mandible). */
  clip?: { match: RegExp; z?: number; x?: number };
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
  /** Stage D4: the foot lies along the floor, so its regions are worked in a frame turned 90 degrees (the length of the
   *  foot becomes "up"): yBottom/yTop are then distances along the foot (model z), and angle 0 is the sole, 180 the
   *  top of the foot. */
  tilt?: 'foot';
  /** Other atlas folders whose skin is cut too (the chest skin over the pectoral region), and structures taken from them. */
  skins?: string[];
  /** Stage D6: the height where the region's own skin (above) meets the skins of the other folders (below), where both
   *  cover the neck. */
  skinJoin?: number;
  more?: { folder: string; file: 'vein' | 'nerve' | 'artery' | 'muscle' | 'fascia' | 'bone' | 'ligament' | 'organ'; match: RegExp }[];
  /** Structures kept even when they lie away from the window (seen by turning the model, e.g. the medial ligaments of
   *  the ankle from a lateral window). */
  keep?: RegExp;
  /** Structures of the trunk that reach into the box but are not part of the region. */
  exclude?: RegExp;
  /** Only structures inside this box (model space; for a foot region, the turned frame: x, along the foot, down) are loaded. */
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

// ---------------------------------------------------------------------------------------------------------------------
// D2 Upper limb II (9 Nov 2026): front and back of the forearm, palm and back of the hand, and the shoulder, elbow and
// wrist joints. Right side. Original text by DivineTech.

const FOREARM = ['Radius', 'Ulna'];
const NOT_TRUNK = /latissimus|pectoralis|serratus|teres|subscapularis|trapezius|rhomboid|infraspinatus|supraspinatus|deltoid|triceps|biceps|coracobrachialis|^brachialis/i;

export const FOREARM_FRONT: DissectRegion = {
  id: 'forearm-front',
  title: 'Front of the forearm',
  folder: 'upper-limb',
  axisBones: FOREARM,
  window: { yBottom: 0.89, yTop: 1.02, half: 75 },
  box: { min: [-0.33, 0.84, -0.09], max: [-0.18, 1.08, 0.07] },
  exclude: NOT_TRUNK,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the middle of the front of the forearm, from below the elbow to above the wrist, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Follow the veins up the forearm and find the skin nerves that run with them.',
      identify: [
        { name: 'Cephalic vein', say: 'up the lateral (thumb) side' },
        { name: 'Basilic vein', say: 'up the medial side' },
        { name: 'Median antebrachial vein', say: 'up the middle' },
        { name: 'Lateral antebrachial cutaneous nerve', say: 'skin of the lateral side (from the musculocutaneous nerve)' },
        { name: 'Anterior branch of medial antebrachial cutaneous nerve', say: 'skin of the medial side' },
      ] },
    { id: 'deep-fascia', title: 'Deep fascia', action: 'fascia', open: ['Antebrachial fascia'],
      todo: 'Open the deep fascia of the forearm along the line of the first cut.',
      identify: [{ name: 'Antebrachial fascia', say: 'the deep fascia of the forearm' }] },
    { id: 'superficial-flexors', title: 'Superficial muscles', action: 'find',
      todo: 'Clean the superficial muscles, which come mostly from the common flexor origin on the medial epicondyle. From lateral to medial: pronator teres, flexor carpi radialis, palmaris longus and flexor carpi ulnaris. Brachioradialis lies along the lateral side. Play lights each one in turn.',
      identify: [
        { name: 'Flexor carpi radialis', say: 'to the base of the 2nd metacarpal' },
        { name: 'Palmaris longus muscle', say: 'a thin tendon to the palmar aponeurosis (missing in some people)' },
        { name: 'Humeral head of flexor carpi ulnaris', say: 'the most medial; to the pisiform' },
        { name: 'Brachioradialis muscle', say: 'along the lateral side' },
      ] },
    { id: 'intermediate', title: 'Flexor digitorum superficialis; vessels and nerves', action: 'reflect',
      reflect: ['Superficial head of pronator teres', 'Flexor carpi radialis', 'Palmaris longus muscle', 'Humeral head of flexor carpi ulnaris', 'Ulnar head of flexor carpi ulnaris'],
      todo: 'Lift the superficial muscles aside (Play does this). Under them is flexor digitorum superficialis. Find the radial artery under brachioradialis with the superficial branch of the radial nerve beside it, the ulnar artery and ulnar nerve under flexor carpi ulnaris, and the median nerve deep to flexor digitorum superficialis.',
      identify: [
        { name: 'Humero-ulnar head of flexor digitorum superficialis', say: 'the intermediate layer' },
        { name: 'Radial head of flexor digitorum superficialis', say: 'its thin head from the radius' },
        { name: 'Radial artery', say: 'under brachioradialis, then on the front of the radius' },
        { name: 'Superficial branch of radial nerve', say: 'lateral to the radial artery' },
        { name: 'Ulnar artery', say: 'goes deep to pronator teres, then down with the ulnar nerve' },
        { name: 'Ulnar nerve', say: 'under flexor carpi ulnaris' },
        { name: 'Median nerve', say: 'deep to flexor digitorum superficialis' },
      ],
      clinical: 'The radial pulse is felt at the wrist where the radial artery lies on the front of the radius, lateral to the tendon of flexor carpi radialis. A cut on the front of the wrist can divide the tendons, the median or ulnar nerve and the arteries together.' },
    { id: 'deep', title: 'Deep muscles', action: 'reflect',
      reflect: ['Humero-ulnar head of flexor digitorum superficialis', 'Radial head of flexor digitorum superficialis'],
      todo: 'Lift flexor digitorum superficialis aside (Play does this). The deep layer is flexor digitorum profundus on the ulna, flexor pollicis longus on the radius, and pronator quadratus across the lower end of both bones. The anterior interosseous nerve and vessels run down on the interosseous membrane between them.',
      identify: [
        { name: 'Flexor digitorum profundus', say: 'on the ulna; to the last joints of the fingers' },
        { name: 'Flexor pollicis longus', say: 'on the radius; to the end of the thumb' },
        { name: 'Pronator quadratus', say: 'across the lower ends of radius and ulna' },
        { name: 'Anterior interosseous nerve of forearm', say: 'the deep branch of the median nerve' },
        { name: 'Interosseous membrane of forearm', say: 'between radius and ulna' },
      ] },
  ],
};

export const FOREARM_BACK: DissectRegion = {
  id: 'forearm-back',
  title: 'Back of the forearm',
  folder: 'upper-limb',
  axisBones: FOREARM,
  window: { yBottom: 0.89, yTop: 1.02, half: 75, centre: 180 },
  box: { min: [-0.33, 0.84, -0.1], max: [-0.18, 1.08, 0.06] },
  exclude: NOT_TRUNK,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the middle of the back of the forearm, from below the olecranon to above the wrist, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat and find the skin nerves of the back of the forearm.',
      identify: [
        { name: 'Posterior antebrachial cutaneous nerve', say: 'from the radial nerve, down the middle of the back' },
        { name: 'Posterior branch of medial antebrachial cutaneous nerve', say: 'the medial side' },
      ] },
    { id: 'deep-fascia', title: 'Deep fascia', action: 'fascia', open: ['Antebrachial fascia'],
      todo: 'Open the deep fascia along the line of the first cut.',
      identify: [{ name: 'Antebrachial fascia', say: 'the deep fascia of the forearm' }] },
    { id: 'superficial-extensors', title: 'Superficial muscles', action: 'find',
      todo: 'Clean the superficial muscles. From lateral to medial: brachioradialis, extensor carpi radialis longus and brevis, extensor digitorum, extensor digiti minimi and extensor carpi ulnaris; anconeus lies behind the elbow. Most come from the common extensor origin on the lateral epicondyle. Play lights each one in turn.',
      identify: [
        { name: 'Brachioradialis muscle', say: 'the most lateral' },
        { name: 'Extensor carpi radialis longus', say: 'to the base of the 2nd metacarpal' },
        { name: 'Extensor carpi radialis brevis', say: 'to the base of the 3rd metacarpal' },
        { name: 'Extensor digitorum', say: 'four tendons to the fingers' },
        { name: 'Extensor digiti minimi', say: 'to the little finger' },
        { name: 'Humeral head of extensor carpi ulnaris', say: 'the most medial; to the 5th metacarpal' },
        { name: 'Anconeus muscle', say: 'a small triangle behind the elbow' },
      ],
      clinical: 'Tennis elbow (lateral epicondylalgia) is pain where the extensor muscles, chiefly extensor carpi radialis brevis, attach to the lateral epicondyle; gripping and lifting the wrist against resistance bring it on.' },
    { id: 'deep-extensors', title: 'Deep muscles and the posterior interosseous nerve', action: 'reflect',
      reflect: ['Extensor digitorum', 'Extensor digiti minimi', 'Humeral head of extensor carpi ulnaris', 'Ulnar head of extensor carpi ulnaris'],
      todo: 'Lift extensor digitorum and the muscles beside it aside (Play does this). The deep layer: supinator wrapping the upper radius, and below it the three muscles of the thumb (abductor pollicis longus, extensor pollicis brevis, extensor pollicis longus) and extensor indicis. The posterior interosseous nerve comes out of supinator with the posterior interosseous artery and supplies these muscles.',
      identify: [
        { name: 'Supinator', say: 'wraps round the upper radius' },
        { name: 'Posterior interosseous nerve of forearm', say: 'comes out of supinator' },
        { name: 'Abductor pollicis longus', say: 'to the base of the 1st metacarpal' },
        { name: 'Extensor pollicis brevis', say: 'to the base of the thumb\'s first phalanx' },
        { name: 'Extensor pollicis longus', say: 'to the end of the thumb, round the dorsal tubercle of the radius' },
        { name: 'Extensor indicis', say: 'to the index finger' },
      ],
      clinical: 'The posterior interosseous nerve can be squeezed as it passes through supinator: the fingers and thumb cannot be straightened at their knuckles, but the wrist can still be lifted (towards the thumb side), and there is no numbness, because the nerve to the radial wrist extensors and the skin branch leave before it.' },
    { id: 'bones', title: 'Bones and membrane', action: 'find',
      todo: 'Find the radius and ulna and the interosseous membrane between them. Play lights each one in turn.',
      identify: [
        { name: 'Radius', say: 'on the lateral side' },
        { name: 'Ulna', say: 'on the medial side' },
        { name: 'Interosseous membrane of forearm', say: 'joins the two bones' },
      ] },
  ],
};

const HAND = ['Second metacarpal bone', 'Third metacarpal bone', 'Fourth metacarpal bone', 'Fifth metacarpal bone'];

export const PALM: DissectRegion = {
  id: 'palm',
  title: 'Palm of the hand',
  folder: 'upper-limb',
  axisBones: HAND,
  window: { yBottom: 0.775, yTop: 0.85, half: 75, rMax: 0.07 },
  box: { min: [-0.35, 0.69, -0.02], max: [-0.21, 0.9, 0.11] },
  exclude: NOT_TRUNK,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the middle of the palm from the wrist crease to the bases of the fingers, with a cross-cut at each end. Turn the flaps to each side. The skin of the palm is thick and held down to the fascia under it.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the tough fat of the palm. Find the palmar branch of the median nerve, which crosses the wrist in front of the flexor retinaculum.',
      identify: [{ name: 'Palmar branch of median nerve', say: 'skin of the centre of the palm; it does not go through the carpal tunnel' }] },
    { id: 'aponeurosis', title: 'Palmar aponeurosis and flexor retinaculum', action: 'fascia', open: ['Palmar aponeurosis'],
      todo: 'Find the palmar aponeurosis, a strong triangle of fascia that fans out to the fingers, and the flexor retinaculum across the front of the wrist. Then lift the aponeurosis away (Play does this).',
      identify: [
        { name: 'Palmar aponeurosis', say: 'the strong fascia of the centre of the palm' },
        { name: 'Flexor retinaculum of wrist', say: 'the roof of the carpal tunnel' },
      ],
      clinical: 'In Dupuytren\'s contracture the palmar aponeurosis thickens into cords that pull the ring and little fingers into the palm.' },
    { id: 'superficial-arch', title: 'Superficial arch, nerves and the short muscles', action: 'find',
      todo: 'Find the superficial palmar arch, formed mainly by the ulnar artery, and the digital branches of the median and ulnar nerves to the fingers. At the sides find the short muscles of the thumb (thenar) and of the little finger (hypothenar). Play lights each one in turn.',
      identify: [
        { name: 'Superficial palmar arch', say: 'mainly the ulnar artery; level with the outstretched thumb' },
        { name: 'Common palmar digital branches of median nerve', say: 'to the thumb side three and a half fingers' },
        { name: 'Superficial branch of ulnar nerve', say: 'to the little finger and half the ring finger' },
        { name: 'Abductor pollicis brevis', say: 'thenar group' },
        { name: 'Superficial head of flexor pollicis brevis', say: 'thenar group' },
        { name: 'Opponens pollicis muscle', say: 'thenar group, under the others; turns the thumb to face the fingers' },
        { name: 'Abductor digiti minimi of hand', say: 'hypothenar group' },
        { name: 'Flexor digiti minimi of hand', say: 'hypothenar group' },
      ],
      clinical: 'In carpal tunnel syndrome the median nerve is squeezed under the flexor retinaculum: tingling of the thumb, index and middle fingers, worse at night, and later weakness and wasting of the thenar muscles; the skin of the centre of the palm is spared because its branch passes in front of the retinaculum.' },
    { id: 'deep', title: 'Lumbricals and the deep palm', action: 'reflect',
      reflect: ['Superficial palmar arch', 'Superficial venous palmar arch', 'Common palmar digital arteries'],
      todo: 'Lift the superficial arch aside (Play does this). Find the lumbricals on the tendons of flexor digitorum profundus, adductor pollicis across the palm, and the deep palmar arch (mainly the radial artery) with the deep branch of the ulnar nerve running across with it.',
      identify: [
        { name: 'Lumbrical muscles of hand', say: 'from the profundus tendons; bend the knuckles and straighten the finger joints' },
        { name: 'Oblique head of adductor pollicis', say: 'pulls the thumb to the palm' },
        { name: 'Transverse head of adductor pollicis', say: 'from the 3rd metacarpal' },
        { name: 'Deep palmar arch', say: 'mainly the radial artery, higher than the superficial arch' },
        { name: 'Deep branch of ulnar nerve', say: 'supplies most of the small muscles of the hand' },
      ] },
    { id: 'interossei', title: 'Interossei and bones', action: 'find',
      todo: 'Between the metacarpals find the palmar interossei (they bring the fingers together) and, behind them, the dorsal interossei (they spread the fingers). Play lights each one in turn.',
      identify: [
        { name: 'Palmar interossei muscles', say: 'bring the fingers together (adduct)' },
        { name: 'Dorsal interossei muscles of hand', say: 'spread the fingers (abduct)' },
        { name: 'Third metacarpal bone', say: 'the middle finger\'s metacarpal' },
      ],
      clinical: 'The ulnar nerve supplies the interossei, the medial two lumbricals and adductor pollicis; when it is injured the fingers cannot be spread or brought together and the ring and little fingers curl (the ulnar claw).' },
  ],
};

export const HAND_BACK: DissectRegion = {
  id: 'hand-back',
  title: 'Back of the hand',
  folder: 'upper-limb',
  axisBones: HAND,
  window: { yBottom: 0.775, yTop: 0.87, half: 75, centre: 180, rMax: 0.07 },
  box: { min: [-0.35, 0.69, -0.04], max: [-0.21, 0.92, 0.1] },
  exclude: NOT_TRUNK,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the middle of the back of the hand from above the wrist to the knuckles, with a cross-cut at each end. Turn the flaps to each side. The skin here is thin and moves freely.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the thin fat. Find the dorsal venous network and the skin nerves: branches of the radial nerve on the thumb side and the dorsal branch of the ulnar nerve on the little-finger side.',
      identify: [
        { name: 'Dorsal venous network of hand', say: 'drains into the cephalic and basilic veins' },
        { name: 'Superficial branch of radial nerve', say: 'over the thumb side' },
        { name: 'Dorsal digital branches of radial nerve', say: 'to the backs of the thumb and fingers' },
        { name: 'Dorsal branch of ulnar nerve', say: 'over the little-finger side' },
      ],
      clinical: 'The veins on the back of the hand are often used for a drip (cannula), because they are easy to see and lie on the tendons.' },
    { id: 'retinaculum', title: 'Extensor retinaculum and fascia', action: 'fascia', open: ['Dorsal fascia of hand'],
      todo: 'Find the extensor retinaculum, a band across the back of the wrist that holds the extensor tendons down in their sheaths. Lift the thin fascia of the back of the hand (Play does this).',
      identify: [
        { name: 'Extensor retinaculum of wrist', say: 'across the back of the wrist' },
        { name: 'Dorsal fascia of hand', say: 'over the tendons' },
      ] },
    { id: 'tendons', title: 'Extensor tendons and the snuffbox', action: 'find',
      todo: 'Find the extensor tendons and their sheaths under the retinaculum. On the thumb side find the anatomical snuffbox, the hollow between the tendons of extensor pollicis longus and of abductor pollicis longus with extensor pollicis brevis; the radial artery crosses its floor. Play lights each one in turn.',
      identify: [
        { name: 'Extensor digitorum', say: 'its tendons to the fingers' },
        { name: 'Extensor pollicis longus', say: 'the back edge of the snuffbox' },
        { name: 'Extensor pollicis brevis', say: 'the front edge of the snuffbox' },
        { name: 'Abductor pollicis longus', say: 'beside extensor pollicis brevis' },
        { name: 'Radial artery', say: 'crosses the floor of the snuffbox' },
        { name: 'Tendon sheath of extensor digitorum and extensor indicis', say: 'under the retinaculum' },
      ],
      clinical: 'Tenderness in the anatomical snuffbox after a fall on the outstretched hand suggests a fracture of the scaphoid, which lies in its floor. Its blood supply enters from the far end, so the near part can lose its blood supply and die if the fracture is missed.' },
    { id: 'deep', title: 'Dorsal interossei and bones', action: 'reflect',
      reflect: ['Extensor digitorum', 'Extensor indicis', 'Extensor digiti minimi'],
      todo: 'Lift the finger extensors aside (Play does this) and find the dorsal interossei between the metacarpals, and the dorsal arteries on them.',
      identify: [
        { name: 'Dorsal interossei muscles of hand', say: 'spread the fingers' },
        { name: 'Dorsal metacarpal arteries', say: 'on the interossei' },
        { name: 'Second metacarpal bone', say: 'index finger' },
        { name: 'Scaphoid bone', say: 'in the floor of the snuffbox' },
      ] },
  ],
};

export const SHOULDER_JOINT: DissectRegion = {
  id: 'shoulder-joint',
  title: 'Shoulder joint (from the front)',
  folder: 'upper-limb',
  axis: { x: 0, z: -0.015 },
  window: { yBottom: 1.32, yTop: 1.43, half: 17, centre: -84, rMax: 0.26 },
  skins: ['thorax'],
  box: { min: [-0.24, 1.25, -0.08], max: [-0.08, 1.46, 0.05] },
  exclude: /trapezius|rhomboid|levator scapulae|infraspinatus|teres|triceps|latissimus|serratus|spinal part of deltoid|pectoralis minor|sternocostal|abdominal part|subclavius/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 9, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the front of the shoulder from the clavicle, over deltoid, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Find the cephalic vein in the groove between deltoid and pectoralis major.',
      identify: [{ name: 'Cephalic vein', say: 'in the deltopectoral groove' }] },
    { id: 'deep-fascia', title: 'Deep fascia', action: 'fascia',
      todo: 'Lift the deep fascia off deltoid.',
      identify: [{ name: 'Deltoid fascia', say: 'over deltoid' }] },
    { id: 'reflect-deltoid', title: 'Turn back deltoid', action: 'reflect',
      reflect: ['Clavicular part of deltoid muscle', 'Acromial part of deltoid muscle', 'Clavicular head of pectoralis major muscle'],
      todo: 'Cut the front of deltoid from the clavicle and turn it outwards, with the clavicular head of pectoralis major (Play does this). Under deltoid lies the subdeltoid bursa; above the joint, the coraco-acromial ligament and the acromion form an arch over the joint.',
      identify: [
        { name: 'Subdeltoid bursa', say: 'under deltoid' },
        { name: 'Subacromial bursa', say: 'under the acromion, over supraspinatus' },
        { name: 'Coraco-acromial ligament', say: 'from the coracoid process to the acromion' },
      ],
      clinical: 'In impingement, the supraspinatus tendon and the subacromial bursa are squeezed under the coraco-acromial arch when the arm is raised, giving pain in the middle of the movement (a painful arc).' },
    { id: 'cuff', title: 'Muscles over the joint', action: 'reflect',
      reflect: ['Coracobrachialis muscle', 'Short head of biceps brachii'],
      todo: 'Coracobrachialis and the short head of biceps come down together from the coracoid process and cover the front of the joint. Lift them aside (Play does this). Behind them lies subscapularis, from the front of the scapula (the subscapular fossa) across the front of the joint to the lesser tubercle of the humerus; above the joint is supraspinatus. These two, with infraspinatus and teres minor behind, are the rotator cuff. Find the long head of biceps in its groove on the humerus, under the transverse humeral ligament.',
      identify: [
        { name: 'Subscapularis muscle', say: 'from the front of the scapula, across the front of the joint, to the lesser tubercle; turns the arm inwards' },
        { name: 'Supraspinatus muscle', say: 'over the top of the joint to the greater tubercle; starts abduction' },
        { name: 'Long head of biceps brachii', say: 'its tendon in the groove, into the joint' },
        { name: 'Transverse humeral ligament', say: 'holds the biceps tendon in the groove' },
        { name: 'Humerus', say: 'the lesser tubercle (subscapularis) and greater tubercle (supraspinatus)' },
      ] },
    { id: 'capsule', title: 'Capsule and ligaments', action: 'reflect',
      reflect: ['Subscapularis muscle', 'Supraspinatus muscle'],
      todo: 'Turn subscapularis and supraspinatus aside (Play does this) to see the loose capsule of the joint, strengthened in front by the superior, middle and inferior glenohumeral ligaments and above by the coracohumeral ligament. The capsule is weakest below.',
      identify: [
        { name: 'Articular capsule of glenohumeral joint', say: 'loose, so the joint moves widely' },
        { name: 'Coracohumeral ligament', say: 'from the coracoid process to the top of the humerus' },
        { name: 'Superior glenohumeral ligament', say: 'thickening of the front of the capsule' },
        { name: 'Middle glenohumeral ligament', say: 'thickening of the front of the capsule' },
        { name: 'Inferior glenohumeral ligament', say: 'the strongest; holds the head when the arm is raised and turned out' },
      ],
      clinical: 'Most dislocations of the shoulder are forwards and downwards, where the capsule is weakest, often with the arm raised and turned out; the axillary nerve can be stretched and the labrum torn at the front (a Bankart lesion).' },
    { id: 'inside', title: 'Open the joint', action: 'reflect',
      reflect: ['Articular capsule of glenohumeral joint', 'Superior glenohumeral ligament', 'Middle glenohumeral ligament', 'Inferior glenohumeral ligament', 'Coracohumeral ligament'],
      todo: 'Open the capsule at the front (Play does this). Find the shallow glenoid cavity deepened by the glenoid labrum, the large head of the humerus, and the long head of biceps crossing over the head to its attachment above the glenoid.',
      identify: [
        { name: 'Glenoid labrum', say: 'a rim of fibrocartilage that deepens the socket' },
        { name: 'Humerus', say: 'its head, about three times the area of the socket' },
        { name: 'Scapula', say: 'the glenoid cavity and coracoid process' },
      ] },
  ],
};

export const ELBOW_JOINT: DissectRegion = {
  id: 'elbow-joint',
  title: 'Elbow joint (from the front)',
  folder: 'upper-limb',
  axisBones: ['Humerus', 'Radius', 'Ulna'],
  window: { yBottom: 1.035, yTop: 1.16, half: 85 },
  box: { min: [-0.33, 0.98, -0.1], max: [-0.15, 1.22, 0.06] },
  exclude: /latissimus|pectoralis|serratus|teres major|subscapularis|trapezius|deltoid|rhomboid|spinal/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the front of the elbow and turn the flaps to each side, as for the cubital fossa but wider.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat and the superficial veins (move the veins aside).',
      identify: [{ name: 'Median cubital vein', say: 'across the front of the elbow' }] },
    { id: 'deep-fascia', title: 'Deep fascia', action: 'fascia',
      todo: 'Open the deep fascia over the front of the elbow.',
      identify: [{ name: 'Antebrachial fascia', say: 'below the elbow' }, { name: 'Brachial fascia', say: 'above it' }] },
    { id: 'muscles', title: 'Muscles over the joint', action: 'find',
      todo: 'Find the muscles that cross the front of the joint: biceps and brachialis (which bend the elbow), brachioradialis on the lateral side and pronator teres on the medial side, with the flexor muscles below the medial epicondyle. Play lights each one in turn.',
      identify: [
        { name: 'Long head of biceps brachii', say: 'its tendon to the radius' },
        { name: 'Brachialis muscle', say: 'on the front of the capsule; to the ulna' },
        { name: 'Brachioradialis muscle', say: 'lateral' },
        { name: 'Superficial head of pronator teres', say: 'medial' },
      ] },
    { id: 'capsule', title: 'Capsule and ligaments', action: 'reflect',
      reflect: ['Long head of biceps brachii', 'Short head of biceps brachii', 'Brachialis muscle', 'Brachioradialis muscle', 'Superficial head of pronator teres', 'Deep head of pronator teres', 'Flexor carpi radialis', 'Palmaris longus muscle', 'Humero-ulnar head of flexor digitorum superficialis', 'Humeral head of flexor carpi ulnaris', 'Extensor carpi radialis longus', 'Extensor carpi radialis brevis', 'Supinator'],
      todo: 'Lift away the muscles over the joint (Play does this). Find the capsule, thin in front and behind; the ulnar collateral ligament on the medial side, a strong triangle from the medial epicondyle to the ulna; the radial collateral ligament on the lateral side, blending with the annular ligament, which holds the head of the radius against the ulna.',
      identify: [
        { name: 'Articular capsule of elbow joint', say: 'one capsule for the elbow and the upper radio-ulnar joint' },
        { name: 'Ulnar collateral ligament', say: 'medial side' },
        { name: 'Radial collateral ligament', say: 'lateral side' },
        { name: 'Annular ligament of radius', say: 'a ring round the head of the radius' },
      ],
      clinical: 'In a "pulled elbow" in a young child, a sudden pull on the hand slips the head of the radius partly out of the annular ligament; the child holds the arm still, slightly bent and turned palm down. Throwing athletes can strain the ulnar collateral ligament.' },
    { id: 'inside', title: 'Open the joint', action: 'reflect',
      reflect: ['Articular capsule of elbow joint', 'Annular ligament of radius'],
      todo: 'Open the capsule (Play does this). Find the three joints inside one capsule: the trochlea of the humerus with the trochlear notch of the ulna (the hinge), the capitulum with the head of the radius, and the head of the radius with the radial notch of the ulna (where the forearm turns).',
      identify: [
        { name: 'Humerus', say: 'the trochlea (medial) and capitulum (lateral)' },
        { name: 'Ulna', say: 'the trochlear notch and coronoid process' },
        { name: 'Radius', say: 'its head, turning in the annular ligament' },
      ] },
  ],
};

export const WRIST_JOINT: DissectRegion = {
  id: 'wrist-joint',
  title: 'Wrist joint (from the front)',
  folder: 'upper-limb',
  axisBones: ['Radius', 'Ulna', 'Scaphoid bone', 'Lunate bone', 'Capitate bone'],
  window: { yBottom: 0.83, yTop: 0.9, half: 80, rMax: 0.065 },
  box: { min: [-0.33, 0.78, -0.04], max: [-0.2, 0.95, 0.08] },
  exclude: NOT_TRUNK,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the front of the wrist across the creases, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Find the palmar branch of the median nerve crossing in front of the flexor retinaculum.',
      identify: [{ name: 'Palmar branch of median nerve', say: 'in front of the retinaculum' }] },
    { id: 'retinaculum', title: 'Flexor retinaculum: the carpal tunnel', action: 'fascia', open: ['Flexor retinaculum of wrist', 'Antebrachial fascia', 'Palmar aponeurosis'],
      todo: 'Find the flexor retinaculum, the roof of the carpal tunnel, from the scaphoid and trapezium to the pisiform and hamate. Divide it (Play does this), as a surgeon does to free the median nerve.',
      identify: [{ name: 'Flexor retinaculum of wrist', say: 'roof of the carpal tunnel' }] },
    { id: 'tunnel', title: 'Contents of the carpal tunnel', action: 'find',
      todo: 'In the tunnel find the median nerve and the long flexor tendons: four of flexor digitorum superficialis, four of flexor digitorum profundus and the tendon of flexor pollicis longus. The tendon of flexor carpi radialis runs in its own canal. The ulnar nerve and artery pass outside the tunnel, on the little-finger side. Play lights each one in turn.',
      identify: [
        { name: 'Median nerve', say: 'in the tunnel, just under the retinaculum' },
        { name: 'Humero-ulnar head of flexor digitorum superficialis', say: 'its tendons in the tunnel' },
        { name: 'Flexor digitorum profundus', say: 'its tendons, deepest' },
        { name: 'Flexor pollicis longus', say: 'its tendon on the thumb side' },
        { name: 'Ulnar nerve', say: 'outside the tunnel' },
        { name: 'Ulnar artery', say: 'outside the tunnel, with the nerve' },
      ],
      clinical: 'Anything that crowds the carpal tunnel (swollen tendon sheaths, pregnancy, an old fracture, arthritis) squeezes the median nerve: carpal tunnel syndrome.' },
    { id: 'ligaments', title: 'Capsule and ligaments', action: 'reflect',
      reflect: ['Humero-ulnar head of flexor digitorum superficialis', 'Radial head of flexor digitorum superficialis', 'Flexor digitorum profundus', 'Flexor pollicis longus', 'Flexor carpi radialis', 'Palmaris longus muscle', 'Pronator quadratus', 'Humeral head of flexor carpi ulnaris', 'Ulnar head of flexor carpi ulnaris'],
      todo: 'Lift the tendons aside (Play does this). Find the capsule of the wrist joint and its strong palmar ligaments running from the radius to the carpal bones, and the collateral ligaments at each side.',
      identify: [
        { name: 'Articular capsule of radiocarpal joint', say: 'the wrist joint' },
        { name: 'Radioscaphocapitate ligament', say: 'from the radius across the scaphoid to the capitate' },
        { name: 'Radiocapitate ligament', say: 'from the radius to the capitate' },
        { name: 'Radial collateral ligament of wrist joint', say: 'thumb side' },
        { name: 'Ulnar collateral ligament of wrist joint', say: 'little-finger side' },
      ] },
    { id: 'inside', title: 'Open the joint', action: 'reflect',
      reflect: ['Articular capsule of radiocarpal joint', 'Radioscaphocapitate ligament', 'Radiocapitate ligament'],
      todo: 'Open the capsule (Play does this). The radius and the articular disc below the ulna form the upper surface; the scaphoid, lunate and triquetrum form the lower. The ulna itself does not touch the carpal bones.',
      identify: [
        { name: 'Radius', say: 'its lower end' },
        { name: 'Articular disc of distal radio-ulnar joint', say: 'between the ulna and the carpal bones' },
        { name: 'Scaphoid bone', say: 'on the thumb side' },
        { name: 'Lunate bone', say: 'in the middle' },
      ],
      clinical: 'After a fall on the outstretched hand the lunate can dislocate forwards into the carpal tunnel and press on the median nerve.' },
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// D3 Lower limb I (9 Nov 2026): front of the thigh with the femoral triangle and adductor canal, medial thigh, gluteal
// region, back of the thigh, popliteal fossa. Right side. Original text by DivineTech.

const NOT_UPPER = /pelvic|bladder|rectum|uterus|prostate|levator ani|coccygeus|psoas|iliacus|obturator internus$|external oblique|internal oblique|transversus|rectus abdominis/i;

export const THIGH_FRONT: DissectRegion = {
  id: 'thigh-front',
  title: 'Front of the thigh and the femoral triangle',
  folder: 'lower-limb',
  axisBones: ['Femur'],
  window: { yBottom: 0.62, yTop: 0.85, half: 75, rMax: 0.12 },
  box: { min: [-0.2, 0.55, -0.12], max: [0.02, 0.92, 0.1] },
  exclude: NOT_UPPER,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the front of the right thigh from just below the groin crease to the middle of the thigh, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia: great saphenous vein', action: 'fat',
      todo: 'Clean away the fat. Find the great saphenous vein on the medial side, running up to the saphenous opening just below the groin, where it joins the femoral vein (small veins from the abdominal wall and the genitals join it there, just above this window). Find the skin nerves of the front of the thigh.',
      identify: [
        { name: 'Great saphenous vein', say: 'up the medial side to the saphenous opening' },
        { name: 'Lateral femoral cutaneous nerve', say: 'skin of the lateral thigh' },
        { name: 'Anterior cutaneous branches of femoral nerve', say: 'skin of the front of the thigh' },
        { name: 'Femoral branch of genitofemoral nerve', say: 'skin just below the groin' },
      ],
      clinical: 'The great saphenous vein is the vein most often affected by varicose veins, and it is taken for heart bypass grafts. The lateral femoral cutaneous nerve can be pressed as it passes near the anterior superior iliac spine (meralgia paraesthetica): burning numbness of the outer thigh.' },
    { id: 'fascia-lata', title: 'Fascia lata', action: 'fascia', open: ['Fascia lata'],
      todo: 'The deep fascia of the thigh (fascia lata) wraps the whole thigh; on the lateral side it is thickened into the iliotibial tract, which stays. Open the fascia lata along the line of the first cut.',
      identify: [
        { name: 'Fascia lata', say: 'the deep fascia of the thigh' },
        { name: 'Iliotibial tract', say: 'its thick lateral band, from the iliac crest to the tibia' },
      ] },
    { id: 'femoral-triangle', title: 'Femoral triangle', action: 'find',
      todo: 'Find the femoral triangle: sartorius on the lateral side, adductor longus on the medial side, and the inguinal ligament above. In it, from lateral to medial, lie the femoral nerve, femoral artery and femoral vein. Find the deep femoral artery and its circumflex branches. Play lights each one in turn.',
      identify: [
        { name: 'Sartorius muscle', say: 'the lateral side of the triangle' },
        { name: 'Adductor longus', say: 'the medial side of the triangle' },
        { name: 'Femoral nerve', say: 'the most lateral; quickly divides into branches' },
        { name: 'Femoral artery', say: 'in the middle; its pulse is felt below the mid-inguinal point' },
        { name: 'Femoral vein', say: 'medial to the artery' },
        { name: 'Deep femoral artery', say: 'the large branch to the muscles of the thigh' },
        { name: 'Lateral circumflex femoral artery', say: 'round the front of the femur' },
        { name: 'Medial circumflex femoral artery', say: 'round the back; main blood supply of the head of the femur' },
      ],
      gaps: ['The inguinal ligament (the top of the triangle) and the femoral sheath and canal are not in the 3D model yet.'],
      clinical: 'The femoral pulse is felt just below the middle of the inguinal ligament, and the femoral artery and vein are used here for catheters (for example heart catheterisation). A femoral hernia comes down through the femoral canal, medial to the vein.' },
    { id: 'quadriceps', title: 'Quadriceps', action: 'find',
      todo: 'Clean the muscles of the front of the thigh: rectus femoris in the middle, vastus lateralis and vastus medialis at the sides, and tensor fasciae latae at the top on the lateral side. Play lights each one in turn.',
      identify: [
        { name: 'Rectus femoris muscle', say: 'from the hip bone; crosses the hip and the knee' },
        { name: 'Vastus lateralis muscle', say: 'lateral side' },
        { name: 'Vastus medialis muscle', say: 'medial side, low down near the knee' },
        { name: 'Tensor fasciae latae', say: 'into the iliotibial tract' },
      ] },
    { id: 'adductor-canal', title: 'Adductor canal', action: 'reflect',
      reflect: ['Sartorius muscle', 'Rectus femoris muscle'],
      todo: 'Lift sartorius and rectus femoris aside (Play does this). Under sartorius runs the adductor canal, between vastus medialis and the adductors: in it the femoral artery and vein go down to the back of the knee, with the saphenous nerve. Under rectus femoris lies vastus intermedius on the femur.',
      identify: [
        { name: 'Femoral artery', say: 'in the adductor canal' },
        { name: 'Femoral vein', say: 'behind the artery in the canal' },
        { name: 'Saphenous nerve', say: 'in the canal; skin of the medial leg' },
        { name: 'Vastus intermedius muscle', say: 'on the front of the femur' },
        { name: 'Femur', say: 'its shaft' },
      ] },
  ],
};

export const THIGH_MEDIAL: DissectRegion = {
  id: 'thigh-medial',
  title: 'Medial side of the thigh',
  folder: 'lower-limb',
  axisBones: ['Femur'],
  window: { yBottom: 0.58, yTop: 0.78, half: 50, centre: 90, rMax: 0.12 },
  box: { min: [-0.17, 0.55, -0.12], max: [0.03, 0.92, 0.1] },
  exclude: NOT_UPPER,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the thigh turned out, the dashed lines are the cuts. Cut straight down the medial side of the thigh, with a cross-cut at each end, and turn the flaps forwards and backwards.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. The great saphenous vein runs up this side.',
      identify: [{ name: 'Great saphenous vein', say: 'up the medial side' }] },
    { id: 'fascia-lata', title: 'Fascia lata', action: 'fascia', open: ['Fascia lata'],
      todo: 'Open the fascia lata.',
      identify: [{ name: 'Fascia lata', say: 'the deep fascia of the thigh' }] },
    { id: 'superficial-adductors', title: 'Superficial adductors', action: 'find',
      todo: 'Find the muscles of the medial compartment in their first layer: pectineus high up, adductor longus, and gracilis, the long thin strap along the medial side down to the tibia. Play lights each one in turn.',
      identify: [
        { name: 'Pectineus muscle', say: 'high up, beside adductor longus' },
        { name: 'Adductor longus', say: 'from the pubis to the middle of the femur' },
        { name: 'Gracilis muscle', say: 'down to the tibia (one of the "pes anserinus" tendons)' },
      ],
      clinical: 'A groin strain is most often a tear of adductor longus near its origin on the pubis, from kicking or a quick change of direction.' },
    { id: 'brevis', title: 'Turn back adductor longus', action: 'reflect',
      reflect: ['Adductor longus', 'Pectineus muscle'],
      todo: 'Cut adductor longus and turn it aside (Play does this). Under it lies adductor brevis, with the anterior branch of the obturator nerve on its front.',
      identify: [
        { name: 'Adductor brevis', say: 'the second layer' },
        { name: 'Anterior branch of obturator nerve', say: 'on the front of adductor brevis' },
      ] },
    { id: 'magnus', title: 'Turn back adductor brevis', action: 'reflect',
      reflect: ['Adductor brevis'],
      todo: 'Lift adductor brevis aside (Play does this). Behind it are the posterior branch of the obturator nerve and adductor magnus, the large deep adductor, with its gap (the adductor hiatus) where the femoral vessels pass to the back of the knee. Obturator externus lies at the top.',
      identify: [
        { name: 'Posterior branch of obturator nerve', say: 'behind adductor brevis' },
        { name: 'Adductor magnus', say: 'the largest adductor; its lower part acts with the hamstrings' },
        { name: 'Obturator externus', say: 'deep at the top' },
      ],
      clinical: 'The obturator nerve can be injured in surgery on the pelvis or by the head of a baby during labour: the thigh is weak at bringing in, and a patch of skin on the inner thigh is numb.' },
  ],
};

export const GLUTEAL_REGION: DissectRegion = {
  id: 'gluteal-region',
  title: 'Gluteal region (buttock)',
  folder: 'lower-limb',
  axis: { x: -0.075, z: -0.015 },
  window: { yBottom: 0.79, yTop: 0.97, half: 52, centre: 180, rMax: 0.16 },
  skins: ['pelvis'],
  box: { min: [-0.19, 0.72, -0.14], max: [0.01, 1.02, 0.03] },
  exclude: /psoas|iliacus|pectineus|adductor longus|adductor brevis|sartorius|rectus femoris|vastus|gracilis|tensor/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down over the middle of the right buttock from the iliac crest to below the fold of the buttock, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the thick fat of the buttock.',
      identify: [],
      gaps: ['The skin nerves of the buttock (the cluneal nerves) are not in the 3D model yet.'] },
    { id: 'fascia', title: 'Deep fascia', action: 'fascia', open: ['Fascia lata'],
      todo: 'Lift the deep fascia over gluteus maximus; above it, the fascia is thick over gluteus medius.',
      identify: [{ name: 'Fascia lata', say: 'continues up over the buttock' }] },
    { id: 'maximus', title: 'Gluteus maximus', action: 'find',
      todo: 'Clean gluteus maximus, the large muscle of the buttock, running down and out to the iliotibial tract and the femur. Play lights each one in turn.',
      identify: [
        { name: 'Gluteus maximus muscle', say: 'extends the hip (climbing, rising from a chair)' },
        { name: 'Iliotibial tract', say: 'gluteus maximus inserts partly into it' },
        { name: 'Gluteus medius muscle', say: 'above gluteus maximus' },
      ] },
    { id: 'under-maximus', title: 'Turn back gluteus maximus', action: 'reflect',
      reflect: ['Gluteus maximus muscle'],
      todo: 'Cut gluteus maximus and turn it towards the side (Play does this). Under it, from above down: gluteus medius, piriformis, the small muscles that turn the hip out (superior gemellus, obturator internus, inferior gemellus, quadratus femoris). The sciatic nerve comes out below piriformis and runs down over these muscles; the inferior gluteal nerve and artery, and the posterior cutaneous nerve of the thigh, come out with it. Find the sacrotuberous ligament.',
      identify: [
        { name: 'Piriformis muscle', say: 'the key to the region: structures come out above or below it' },
        { name: 'Sciatic nerve', say: 'comes out below piriformis' },
        { name: 'Superior gemellus muscle', say: 'below piriformis' },
        { name: 'Obturator internus', say: 'its tendon between the gemelli' },
        { name: 'Inferior gemellus muscle', say: 'below obturator internus' },
        { name: 'Quadratus femoris muscle', say: 'the lowest' },
        { name: 'Inferior gluteal nerve', say: 'supplies gluteus maximus' },
        { name: 'Inferior gluteal artery', say: 'below piriformis' },
        { name: 'Posterior femoral cutaneous nerve', say: 'beside the sciatic nerve' },
        { name: 'Sacrotuberous ligament', say: 'from the sacrum to the ischial tuberosity' },
      ],
      clinical: 'Injections into the buttock are given in the upper outer quarter, well away from the sciatic nerve, which lies in the lower inner part. A misplaced injection can injure the nerve.' },
    { id: 'under-medius', title: 'Turn back gluteus medius', action: 'reflect',
      reflect: ['Gluteus medius muscle'],
      todo: 'Lift gluteus medius aside (Play does this). Under it lies gluteus minimus, with the superior gluteal nerve and artery, which come out above piriformis and run between the two muscles.',
      identify: [
        { name: 'Gluteus minimus muscle', say: 'under gluteus medius' },
        { name: 'Superior gluteal nerve', say: 'supplies gluteus medius, minimus and tensor fasciae latae' },
        { name: 'Superior gluteal artery', say: 'above piriformis' },
        { name: 'Hip bone', say: 'its outer (gluteal) surface' },
      ],
      clinical: 'Gluteus medius and minimus hold the pelvis level when standing on one leg. If they are weak or their nerve (the superior gluteal nerve) is injured, the pelvis drops on the other side (a positive Trendelenburg sign) and the person walks with a lurch.' },
  ],
};

export const THIGH_BACK: DissectRegion = {
  id: 'thigh-back',
  title: 'Back of the thigh',
  folder: 'lower-limb',
  axisBones: ['Femur'],
  window: { yBottom: 0.58, yTop: 0.78, half: 70, centre: 180, rMax: 0.12 },
  box: { min: [-0.19, 0.5, -0.14], max: [0.01, 0.86, 0.05] },
  exclude: NOT_UPPER,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down the middle of the back of the thigh, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat.',
      identify: [],
      gaps: ['The skin branches of the posterior cutaneous nerve of the thigh are not in the 3D model yet (the nerve itself lies under the deep fascia and shows in step 5).'] },
    { id: 'fascia', title: 'Deep fascia', action: 'fascia', open: ['Fascia lata'],
      todo: 'Open the fascia lata along the line of the first cut. The posterior cutaneous nerve of the thigh runs down just under it.',
      identify: [{ name: 'Fascia lata', say: 'the deep fascia' }] },
    { id: 'hamstrings', title: 'Hamstrings', action: 'find',
      todo: 'Find the hamstrings, which come from the ischial tuberosity and cross the hip and the knee: biceps femoris on the lateral side, semitendinosus and semimembranosus on the medial side. Play lights each one in turn.',
      identify: [
        { name: 'Long head of biceps femoris', say: 'lateral; to the head of the fibula' },
        { name: 'Semitendinosus muscle', say: 'medial; a long tendon to the tibia' },
        { name: 'Semimembranosus muscle', say: 'medial, under semitendinosus' },
      ],
      clinical: 'Hamstring strains are common in sprinting, usually where the muscle joins its tendon in the long head of biceps femoris; the hamstrings work hardest at the end of the swing, slowing the leg before the foot lands.' },
    { id: 'sciatic', title: 'Turn back biceps: the sciatic nerve', action: 'reflect',
      reflect: ['Long head of biceps femoris'],
      todo: 'Lift the long head of biceps femoris aside (Play does this). Under it runs the sciatic nerve, on adductor magnus, supplying the hamstrings; it divides into the tibial and common fibular nerves, usually above the knee. Find the short head of biceps and the perforating arteries coming through from the front.',
      identify: [
        { name: 'Sciatic nerve', say: 'on adductor magnus' },
        { name: 'Short head of biceps femoris', say: 'from the femur' },
        { name: 'Adductor magnus', say: 'the floor here' },
        { name: 'Perforating femoral arteries', say: 'branches of the deep femoral artery' },
      ] },
    { id: 'division', title: 'The two branches', action: 'find',
      todo: 'Follow the sciatic nerve down to where it divides into the tibial nerve (straight down the middle) and the common fibular nerve (along the lateral side, with biceps). Play lights each one in turn.',
      identify: [
        { name: 'Tibial nerve', say: 'straight down to the back of the knee' },
        { name: 'Common fibular nerve', say: 'along the medial edge of biceps femoris' },
        { name: 'Femur', say: 'the linea aspera, where the muscles attach' },
      ] },
  ],
};

export const POPLITEAL_FOSSA: DissectRegion = {
  id: 'popliteal-fossa',
  title: 'Popliteal fossa (back of the knee)',
  folder: 'lower-limb',
  axisBones: ['Femur', 'Tibia'],
  window: { yBottom: 0.39, yTop: 0.54, half: 75, centre: 180, rMax: 0.1 },
  box: { min: [-0.17, 0.3, -0.13], max: [0.0, 0.62, 0.05] },
  exclude: NOT_UPPER,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down the back of the knee, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Find the small saphenous vein coming up the middle of the calf and going through the deep fascia, and the skin nerves beside it.',
      identify: [
        { name: 'Small saphenous vein', say: 'up the back of the calf into the popliteal vein' },
        { name: 'Medial sural cutaneous nerve', say: 'from the tibial nerve; joins to form the sural nerve' },
        { name: 'Sural communicating branch of common fibular nerve', say: 'joins the medial sural cutaneous nerve' },
      ] },
    { id: 'fascia', title: 'Popliteal fascia', action: 'fascia',
      todo: 'Open the tough popliteal fascia, the roof of the fossa.',
      identify: [{ name: 'Popliteal fascia', say: 'the roof of the fossa' }] },
    { id: 'boundaries', title: 'Boundaries', action: 'find',
      todo: 'The fossa is diamond-shaped: biceps femoris above and lateral, semitendinosus and semimembranosus above and medial, and the two heads of gastrocnemius below (with plantaris on the lateral side). Play lights each one in turn.',
      identify: [
        { name: 'Long head of biceps femoris', say: 'upper lateral side' },
        { name: 'Semimembranosus muscle', say: 'upper medial side' },
        { name: 'Semitendinosus muscle', say: 'upper medial side, on semimembranosus' },
        { name: 'Lateral head of gastrocnemius', say: 'lower lateral side' },
        { name: 'Medial head of gastrocnemius', say: 'lower medial side' },
        { name: 'Plantaris muscle', say: 'with the lateral head' },
      ] },
    { id: 'contents', title: 'Contents', action: 'find',
      todo: 'Find the contents from the surface inwards: the tibial nerve, then the popliteal vein, then the popliteal artery, deepest, on the back of the knee joint. The common fibular nerve leaves along the medial edge of biceps femoris towards the neck of the fibula. Play lights each one in turn.',
      identify: [
        { name: 'Tibial nerve', say: 'the most superficial, in the middle' },
        { name: 'Popliteal vein', say: 'between the nerve and the artery' },
        { name: 'Popliteal artery', say: 'the deepest, on the joint' },
        { name: 'Common fibular nerve', say: 'along biceps femoris to the neck of the fibula' },
      ],
      clinical: 'The common fibular nerve winds round the neck of the fibula just under the skin, so a fracture there, a tight plaster or crossing the legs for a long time can injure it: the foot cannot be lifted (foot drop) and the person walks with a high step.' },
    { id: 'floor', title: 'Floor', action: 'reflect',
      reflect: ['Lateral head of gastrocnemius', 'Medial head of gastrocnemius', 'Plantaris muscle'],
      todo: 'Lift the heads of gastrocnemius aside (Play does this). The floor of the fossa is the back of the femur, the oblique popliteal ligament on the back of the capsule, and popliteus below. Find the genicular arteries round the knee.',
      identify: [
        { name: 'Oblique popliteal ligament', say: 'on the back of the capsule, from semimembranosus' },
        { name: 'Articular capsule of knee joint', say: 'behind the joint' },
        { name: 'Popliteus muscle', say: 'the lower part of the floor; unlocks the knee' },
        { name: 'Superior medial genicular artery', say: 'round the knee' },
        { name: 'Superior lateral genicular artery', say: 'round the knee' },
        { name: 'Femur', say: 'its back, the popliteal surface' },
      ],
      clinical: 'A Baker\'s cyst is a swelling of the bursa between semimembranosus and the medial head of gastrocnemius, often joined to the knee joint. A popliteal aneurysm is a pulsing swelling; the popliteal pulse is hard to feel because the artery lies deep, on the bone.' },
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// D4 Lower limb II (9 Nov 2026): front and back of the leg, top and sole of the foot, hip, knee and ankle joints.
// Right side. Original text by DivineTech.

const LEG = ['Tibia', 'Fibula'];
const FOOT_BONES = ['First metatarsal bone', 'Second metatarsal bone', 'Third metatarsal bone', 'Fourth metatarsal bone', 'Fifth metatarsal bone', 'Navicular bone', 'Cuboid bone', 'Medial cuneiform bone', 'Intermediate cuneiform bone', 'Lateral cuneiform bone'];
const NOT_THIGH_TOP = /psoas|iliacus|gluteus|piriformis|gemellus|obturator|quadratus femoris|pectineus|adductor (longus|brevis|minimus)|\btensor/i;

export const LEG_FRONT: DissectRegion = {
  id: 'leg-front',
  title: 'Front and lateral side of the leg',
  folder: 'lower-limb',
  axisBones: LEG,
  window: { yBottom: 0.15, yTop: 0.38, half: 75, centre: -35, rMax: 0.09 },
  box: { min: [-0.17, 0.08, -0.12], max: [0.0, 0.45, 0.06] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down the front of the leg, just lateral to the sharp front edge of the tibia (which lies under the skin), from below the knee to above the ankle, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. On the medial side find the great saphenous vein with the saphenous nerve; low on the lateral side the superficial fibular nerve comes through the deep fascia.',
      identify: [
        { name: 'Great saphenous vein', say: 'up the medial side of the leg' },
        { name: 'Saphenous nerve', say: 'with the vein; skin of the medial leg' },
        { name: 'Superficial fibular nerve', say: 'comes out through the fascia low on the lateral side' },
      ] },
    { id: 'fascia', title: 'Deep fascia', action: 'fascia', open: ['Crural fascia'],
      todo: 'Open the deep fascia of the leg (crural fascia). It is tight, and with the bones and septa it closes the compartments.',
      identify: [
        { name: 'Crural fascia', say: 'the deep fascia of the leg' },
        { name: 'Anterior intermuscular septum of leg', say: 'between the front and lateral compartments' },
      ],
      clinical: 'The compartments of the leg are closed by bone and tight fascia, so bleeding or swelling inside one (after a fracture of the tibia, or a crush) raises the pressure and cuts off the blood to its muscles: compartment syndrome, with pain out of proportion that is worse when the muscles are stretched. It needs urgent opening of the fascia.' },
    { id: 'anterior', title: 'Front compartment', action: 'find',
      todo: 'Clean the muscles of the front compartment, from medial to lateral: tibialis anterior on the tibia, extensor hallucis longus (deep, appearing lower down), extensor digitorum longus, and fibularis tertius at its lower lateral end. Play lights each one in turn.',
      identify: [
        { name: 'Tibialis anterior muscle', say: 'lifts the foot (dorsiflexion) and turns the sole in' },
        { name: 'Extensor hallucis longus', say: 'lifts the big toe' },
        { name: 'Extensor digitorum longus', say: 'lifts the four small toes' },
        { name: 'Fibularis tertius muscle', say: 'part of extensor digitorum longus; to the 5th metatarsal' },
      ] },
    { id: 'vessels', title: 'Vessels and nerve of the front', action: 'reflect',
      reflect: ['Tibialis anterior muscle', 'Extensor digitorum longus'],
      todo: 'Pull tibialis anterior and extensor digitorum longus apart (Play does this). Deep between them, on the interosseous membrane, run the anterior tibial artery and the deep fibular nerve, which supplies the muscles of the front.',
      identify: [
        { name: 'Anterior tibial artery', say: 'on the interosseous membrane' },
        { name: 'Deep fibular nerve', say: 'with the artery; the nerve of the front compartment' },
        { name: 'Interosseous membrane of leg', say: 'between tibia and fibula' },
      ],
      clinical: 'If the deep fibular nerve (or the common fibular nerve higher up) is injured, the foot cannot be lifted: it slaps down and the person lifts the knee high to clear the toes (foot drop).' },
    { id: 'lateral', title: 'Lateral compartment', action: 'find',
      todo: 'On the lateral side, behind the front compartment, find fibularis longus and fibularis brevis on the fibula, supplied by the superficial fibular nerve. Their tendons pass behind the lateral malleolus. Play lights each one in turn.',
      identify: [
        { name: 'Fibularis longus muscle', say: 'its tendon crosses the sole to the 1st metatarsal' },
        { name: 'Fibularis brevis muscle', say: 'to the base of the 5th metatarsal' },
        { name: 'Superficial fibular nerve', say: 'between the fibular muscles' },
        { name: 'Fibula', say: 'the lateral bone of the leg' },
        { name: 'Tibia', say: 'the medial bone; its front lies under the skin' },
      ],
      clinical: 'The fibular muscles turn the sole outwards (eversion) and protect the ankle against rolling over; a sudden inversion can pull off the base of the 5th metatarsal where fibularis brevis attaches.' },
  ],
};

export const LEG_BACK: DissectRegion = {
  id: 'leg-back',
  title: 'Back of the leg (calf)',
  folder: 'lower-limb',
  axisBones: LEG,
  window: { yBottom: 0.07, yTop: 0.37, half: 75, centre: 180, rMax: 0.1 },
  box: { min: [-0.17, 0.05, -0.13], max: [0.0, 0.45, 0.05] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut straight down the middle of the calf from below the knee to above the heel, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Find the small saphenous vein up the middle of the calf with the sural nerve beside it.',
      identify: [
        { name: 'Small saphenous vein', say: 'from behind the lateral malleolus up to the knee' },
        { name: 'Sural nerve', say: 'with the vein; skin of the lateral foot (used for nerve grafts)' },
      ] },
    { id: 'fascia', title: 'Deep fascia', action: 'fascia', open: ['Crural fascia'],
      todo: 'Open the deep fascia of the calf.',
      identify: [{ name: 'Crural fascia', say: 'the deep fascia of the leg' }] },
    { id: 'superficial-calf', title: 'Superficial muscles of the calf', action: 'find',
      todo: 'Find gastrocnemius with its two heads, soleus under it, and the thin plantaris; their tendons join as the calcaneal (Achilles) tendon to the heel. Play lights each one in turn.',
      identify: [
        { name: 'Medial head of gastrocnemius', say: 'from above the medial condyle of the femur' },
        { name: 'Lateral head of gastrocnemius', say: 'from above the lateral condyle' },
        { name: 'Soleus muscle', say: 'under gastrocnemius; from the tibia and fibula' },
        { name: 'Plantaris muscle', say: 'a thin muscle with a long tendon' },
        { name: 'Calcaneal tendon', say: 'the Achilles tendon, to the back of the calcaneus' },
      ],
      clinical: 'The Achilles tendon can rupture with a sudden push-off (often in middle-aged people playing sport): a gap can be felt and squeezing the calf does not point the foot down (Thompson test).' },
    { id: 'deep-calf', title: 'Turn back gastrocnemius and soleus', action: 'reflect',
      reflect: ['Medial head of gastrocnemius', 'Lateral head of gastrocnemius', 'Soleus muscle', 'Plantaris muscle'],
      todo: 'Cut gastrocnemius and soleus and turn them aside (Play does this). Under them lie the tibial nerve and the posterior tibial artery with the fibular artery, and the deep muscles: flexor digitorum longus (medial), tibialis posterior (middle, deepest) and flexor hallucis longus (lateral).',
      identify: [
        { name: 'Tibial nerve', say: 'the nerve of the back of the leg' },
        { name: 'Posterior tibial artery', say: 'with the nerve' },
        { name: 'Fibular artery', say: 'its branch along the fibula' },
        { name: 'Flexor digitorum longus', say: 'medial deep muscle; to the toes' },
        { name: 'Tibialis posterior muscle', say: 'the deepest; holds up the arch of the foot' },
        { name: 'Flexor hallucis longus', say: 'lateral deep muscle; to the big toe' },
      ] },
    { id: 'malleolus', title: 'Behind the medial malleolus', action: 'find',
      todo: 'Follow the deep tendons, the vessels and the nerve down behind the medial malleolus, under the flexor retinaculum (the tarsal tunnel). From front to back: tibialis posterior, flexor digitorum longus, the posterior tibial artery and veins, the tibial nerve, flexor hallucis longus. Play lights each one in turn.',
      identify: [
        { name: 'Flexor retinaculum of ankle', say: 'the roof of the tarsal tunnel' },
        { name: 'Posterior tibial artery', say: 'its pulse is felt behind the medial malleolus' },
        { name: 'Tibial nerve', say: 'divides into the medial and lateral plantar nerves' },
        { name: 'Posterior tibial veins', say: 'with the artery' },
      ],
      clinical: 'Deep vein thrombosis usually starts in the deep veins of the calf: the calf is swollen, warm and tender. The posterior tibial pulse, felt behind the medial malleolus, is checked when the blood supply of the foot is in doubt.' },
  ],
};

// The foot: worked in the turned frame (x; along the foot = model z; down = minus model y). Angle 0 = sole, 180 = top.
export const FOOT_TOP: DissectRegion = {
  id: 'foot-top',
  title: 'Top of the foot (dorsum)',
  folder: 'lower-limb',
  tilt: 'foot',
  axisBones: FOOT_BONES,
  window: { yBottom: 0.015, yTop: 0.095, half: 65, centre: 180, rMax: 0.07 },
  box: { min: [-0.17, -0.11, -0.16], max: [-0.02, 0.15, 0.02] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight along the top of the foot from the front of the ankle to the toes, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the thin fat. Find the dorsal venous arch, from which the great saphenous vein starts in front of the medial malleolus and the small saphenous vein behind the lateral malleolus, and the skin nerves.',
      identify: [
        { name: 'Dorsal venous arch of foot', say: 'across the top of the foot' },
        { name: 'Great saphenous vein', say: 'starts at the medial end, in front of the medial malleolus' },
        { name: 'Dorsal digital branches of superficial fibular nerve', say: 'skin of most of the top of the foot' },
        { name: 'Dorsal digital branches of deep fibular nerve', say: 'skin between the big and second toes' },
      ],
      clinical: 'The great saphenous vein lies constantly in front of the medial malleolus, where it can be found for an emergency cut-down when no other vein can be reached.' },
    { id: 'retinacula', title: 'Extensor retinacula', action: 'find',
      todo: 'Find the inferior extensor retinaculum, the Y-shaped band in front of the ankle that holds the long tendons down (the superior band lies higher, above the ankle). Play lights it.',
      identify: [
        { name: 'Inferior extensor retinaculum of ankle', say: 'Y-shaped, in front of the ankle' },
      ] },
    { id: 'tendons', title: 'Tendons, short muscles and the dorsalis pedis artery', action: 'find',
      todo: 'Find the tendons from medial to lateral: tibialis anterior, extensor hallucis longus, extensor digitorum longus. Under them lie extensor digitorum brevis and extensor hallucis brevis. The dorsalis pedis artery runs between the tendons of extensor hallucis longus and extensor digitorum longus, with the deep fibular nerve. Play lights each one in turn.',
      identify: [
        { name: 'Tibialis anterior muscle', say: 'the most medial tendon' },
        { name: 'Extensor hallucis longus', say: 'to the big toe' },
        { name: 'Tendon of extensor digitorum longus', say: 'to the four small toes' },
        { name: 'Extensor digitorum brevis', say: 'a short muscle on the top of the foot' },
        { name: 'Extensor hallucis brevis', say: 'its part to the big toe' },
        { name: 'Dorsalis pedis artery', say: 'between the tendons of the big toe and the toes' },
        { name: 'Deep fibular nerve', say: 'with the artery' },
      ],
      clinical: 'The dorsalis pedis pulse is felt just lateral to the tendon of extensor hallucis longus; it is checked in every examination of the circulation of the foot (for example in diabetes).' },
    { id: 'deep', title: 'Interossei and bones', action: 'reflect',
      reflect: ['Extensor digitorum brevis', 'Extensor hallucis brevis', 'Tendon of extensor digitorum longus'],
      todo: 'Lift the short extensor and the tendons aside (Play does this). Find the dorsal interossei between the metatarsals and the arcuate artery across their bases.',
      identify: [
        { name: 'Dorsal interossei muscles of foot', say: 'between the metatarsals' },
        { name: 'Arcuate artery', say: 'from the dorsalis pedis artery, across the bases of the metatarsals' },
        { name: 'Second metatarsal bone', say: 'the longest metatarsal' },
        { name: 'Navicular bone', say: 'on the medial side of the midfoot' },
      ] },
  ],
};

export const FOOT_SOLE: DissectRegion = {
  id: 'foot-sole',
  title: 'Sole of the foot',
  folder: 'lower-limb',
  tilt: 'foot',
  axisBones: FOOT_BONES,
  window: { yBottom: -0.05, yTop: 0.075, half: 65, centre: 0, rMax: 0.07 },
  box: { min: [-0.17, -0.11, -0.16], max: [-0.02, 0.15, 0.02] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 6 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the sole turned up, the dashed lines are the cuts. Cut straight along the middle of the sole from the heel to the base of the toes, with a cross-cut at each end. Turn the flaps to each side. The skin and fat of the sole are thick and divided into firm pads.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the tough fat pads of the sole.',
      identify: [] },
    { id: 'aponeurosis', title: 'Plantar aponeurosis', action: 'fascia', open: ['Plantar aponeurosis'],
      todo: 'Find the plantar aponeurosis, the strong fascia from the calcaneus to the toes that helps hold up the arch. Lift it away (Play does this).',
      identify: [{ name: 'Plantar aponeurosis', say: 'from the calcaneus to the toes' }],
      clinical: 'Plantar fasciitis is pain where the plantar aponeurosis attaches to the calcaneus, worst with the first steps in the morning.' },
    { id: 'layer1', title: 'First layer', action: 'find',
      todo: 'The muscles of the sole lie in four layers. The first: abductor hallucis (medial), flexor digitorum brevis (middle) and abductor digiti minimi (lateral). Play lights each one in turn.',
      identify: [
        { name: 'Abductor hallucis', say: 'medial; to the big toe' },
        { name: 'Flexor digitorum brevis', say: 'middle; bends the small toes' },
        { name: 'Abductor digiti minimi of foot', say: 'lateral; to the little toe' },
        { name: 'Medial plantar nerve', say: 'supplies abductor hallucis and flexor digitorum brevis' },
        { name: 'Lateral plantar nerve', say: 'supplies most of the other small muscles' },
      ] },
    { id: 'layer2', title: 'Second layer', action: 'reflect',
      reflect: ['Abductor hallucis', 'Flexor digitorum brevis', 'Abductor digiti minimi of foot'],
      todo: 'Lift the first layer aside (Play does this). The second layer: the long tendons of flexor digitorum longus and flexor hallucis longus, quadratus plantae pulling on the flexor tendon, and the lumbricals from it. The medial and lateral plantar arteries and nerves run here.',
      identify: [
        { name: 'Flexor digitorum longus', say: 'its tendons to the toes' },
        { name: 'Flexor hallucis longus', say: 'its tendon to the big toe' },
        { name: 'Quadratus plantae muscle', say: 'straightens the pull of the long flexor' },
        { name: 'Lumbrical muscles of foot', say: 'from the long flexor tendons' },
        { name: 'Medial plantar artery', say: 'medial side' },
        { name: 'Lateral plantar artery', say: 'lateral side; forms the plantar arch' },
      ] },
    { id: 'layers34', title: 'Third and fourth layers', action: 'reflect',
      reflect: ['Flexor digitorum longus', 'Quadratus plantae muscle', 'Lumbrical muscles of foot'],
      todo: 'Lift the second layer aside (Play does this). The third layer: flexor hallucis brevis, adductor hallucis (oblique and transverse heads) and flexor digiti minimi. The fourth: the interossei, with the plantar arch and the tendons of fibularis longus and tibialis posterior deep in the sole.',
      identify: [
        { name: 'Medial head of flexor hallucis brevis', say: 'third layer' },
        { name: 'Oblique head of adductor hallucis', say: 'third layer' },
        { name: 'Transverse head of adductor hallucis', say: 'third layer, across the metatarsal heads' },
        { name: 'Flexor digiti minimi of foot', say: 'third layer' },
        { name: 'Plantar interossei muscles', say: 'fourth layer' },
        { name: 'Plantar arch', say: 'the deep arch, from the lateral plantar artery' },
      ] },
  ],
};

export const HIP_JOINT: DissectRegion = {
  id: 'hip-joint',
  title: 'Hip joint (from the front)',
  folder: 'lower-limb',
  axis: { x: -0.09, z: -0.01 },
  window: { yBottom: 0.79, yTop: 0.93, half: 42, centre: 0, rMax: 0.16 },
  skins: ['pelvis'],
  box: { min: [-0.19, 0.72, -0.1], max: [0.0, 1.0, 0.08] },
  exclude: /gluteus|piriformis|gemellus|obturator internus|quadratus femoris|biceps|semi|gracilis|adductor magnus|vastus|bladder|rectum/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down over the front of the hip, below the groin crease, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat.',
      identify: [{ name: 'Great saphenous vein', say: 'on its way to the femoral vein' }] },
    { id: 'fascia', title: 'Fascia lata', action: 'fascia', open: ['Fascia lata', 'Iliopsoas fascia'],
      todo: 'Open the fascia lata.',
      identify: [{ name: 'Fascia lata', say: 'the deep fascia of the thigh' }] },
    { id: 'muscles', title: 'Muscles in front of the joint', action: 'find',
      todo: 'Find the muscles in front of the joint: iliopsoas (psoas major and iliacus) passing over the front of the capsule to the lesser trochanter, rectus femoris from above the acetabulum, sartorius, pectineus and tensor fasciae latae. The femoral vessels and nerve lie in front. Play lights each one in turn.',
      identify: [
        { name: 'Psoas major', say: 'over the front of the joint; the main flexor of the hip' },
        { name: 'Iliacus muscle', say: 'joins psoas major' },
        { name: 'Rectus femoris muscle', say: 'from above the acetabulum' },
        { name: 'Sartorius muscle', say: 'from the anterior superior iliac spine' },
        { name: 'Pectineus muscle', say: 'medial' },
        { name: 'Femoral artery', say: 'in front of the joint' },
        { name: 'Femoral nerve', say: 'lateral to the artery' },
      ] },
    { id: 'capsule', title: 'Capsule and ligaments', action: 'reflect',
      reflect: ['Psoas major', 'Iliacus muscle', 'Rectus femoris muscle', 'Sartorius muscle', 'Pectineus muscle', 'Tensor fasciae latae', 'Femoral artery', 'Femoral vein', 'Femoral nerve', 'Deep femoral artery', 'Lateral circumflex femoral artery', 'Medial circumflex femoral artery', 'Lateral circumflex femoral veins', 'Medial circumflex femoral veins', 'Deep femoral vein'],
      todo: 'Lift away the muscles and vessels in front (Play does this). Find the strong capsule and its ligaments: the iliofemoral ligament in front, shaped like an upside-down Y, the strongest ligament in the body; the pubofemoral ligament below it; and, at the back, the ischiofemoral ligament.',
      identify: [
        { name: 'Transverse part of iliofemoral ligament', say: 'the upper limb of the Y' },
        { name: 'Descending part of iliofemoral ligament', say: 'the lower limb of the Y' },
        { name: 'Pubofemoral ligament', say: 'from the pubis, below' },
        { name: 'Ischiofemoral ligament', say: 'at the back, from the ischium' },
        { name: 'Articular capsule of hip joint', say: 'strong; reaches down the neck of the femur' },
      ],
      clinical: 'The iliofemoral ligament stops the hip extending too far, so we can stand with little muscle effort. The medial circumflex femoral artery runs to the head of the femur along the neck, inside the capsule: a displaced fracture of the neck of the femur can tear it and the head can lose its blood supply.' },
    { id: 'inside', title: 'Open the joint', action: 'reflect',
      reflect: ['Articular capsule of hip joint', 'Transverse part of iliofemoral ligament', 'Descending part of iliofemoral ligament', 'Pubofemoral ligament', 'Ischiofemoral ligament'],
      todo: 'Open the capsule (Play does this). Find the deep acetabulum deepened by the acetabular labrum, the transverse acetabular ligament across its notch, the head of the femur and the small ligament of the head of the femur.',
      identify: [
        { name: 'Acetabular labrum', say: 'a rim of fibrocartilage round the acetabulum' },
        { name: 'Transverse acetabular ligament', say: 'across the acetabular notch' },
        { name: 'Ligament of head of femur', say: 'carries a small artery to the head' },
        { name: 'Femur', say: 'its head and neck' },
        { name: 'Hip bone', say: 'the acetabulum' },
      ],
      clinical: 'Most dislocations of the hip are backwards (for example the knee striking the dashboard in a car crash); the sciatic nerve, just behind the joint, can be injured.' },
  ],
};

export const KNEE_JOINT: DissectRegion = {
  id: 'knee-joint',
  title: 'Knee joint (from the front)',
  folder: 'lower-limb',
  axisBones: ['Femur', 'Tibia'],
  window: { yBottom: 0.38, yTop: 0.52, half: 88, centre: 0, rMax: 0.1 },
  keep: /cruciate|meniscus|meniscotibial/i,
  box: { min: [-0.17, 0.3, -0.12], max: [0.0, 0.6, 0.06] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 9, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut straight down over the front of the knee from above the patella to below the tibial tuberosity, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia and bursae', action: 'fat',
      todo: 'Clean away the fat. In front of the patella and below it lie bursae, small sacs that let the skin slide. The infrapatellar branch of the saphenous nerve crosses below the patella.',
      identify: [
        { name: 'Subcutaneous prepatellar bursa', say: 'in front of the patella' },
        { name: 'Subcutaneous infrapatellar bursa', say: 'in front of the tibial tuberosity' },
        { name: 'Infrapatellar branch of saphenous nerve', say: 'skin below the patella' },
      ],
      clinical: 'Kneeling for long periods can inflame the prepatellar bursa ("housemaid\'s knee"). The infrapatellar branch of the saphenous nerve is often cut in operations on the front of the knee, leaving a numb patch.' },
    { id: 'fascia', title: 'Deep fascia and retinacula', action: 'fascia', open: ['Fascia lata', 'Crural fascia'],
      todo: 'Open the deep fascia. At each side of the patella it is strengthened by the medial and lateral patellar retinacula, which come from the vasti.',
      identify: [
        { name: 'Medial patellar retinaculum', say: 'beside the patella, medial' },
        { name: 'Lateral patellar retinaculum', say: 'beside the patella, lateral' },
        { name: 'Iliotibial tract', say: 'to the lateral condyle of the tibia' },
      ] },
    { id: 'quadriceps', title: 'Quadriceps and the patella', action: 'find',
      todo: 'Find the quadriceps coming down to the patella, and the patella in its tendon; below the patella the tendon continues to the tibial tuberosity as the patellar ligament. On the medial side, sartorius, gracilis and semitendinosus reach the tibia together (the pes anserinus). Play lights each one in turn.',
      identify: [
        { name: 'Rectus femoris muscle', say: 'to the patella' },
        { name: 'Vastus medialis muscle', say: 'its low fibres pull the patella medially' },
        { name: 'Vastus lateralis muscle', say: 'lateral' },
        { name: 'Patella', say: 'the largest sesamoid bone' },
        { name: 'Sartorius muscle', say: 'pes anserinus' },
        { name: 'Gracilis muscle', say: 'pes anserinus' },
      ],
      gaps: ['The quadriceps tendon and the patellar ligament are not separate structures in the 3D model yet.'] },
    { id: 'ligaments', title: 'Capsule and collateral ligaments', action: 'reflect',
      reflect: ['Rectus femoris muscle', 'Vastus medialis muscle', 'Vastus lateralis muscle', 'Vastus intermedius muscle', 'Sartorius muscle', 'Gracilis muscle', 'Semitendinosus muscle', 'Medial patellar retinaculum', 'Lateral patellar retinaculum', 'Iliotibial tract', 'Subcutaneous prepatellar bursa', 'Subcutaneous infrapatellar bursa', 'Subfacial prepatellar bursa', 'Subtendinous prepatellar bursa'],
      todo: 'Lift away the muscles and retinacula (Play does this). Find the capsule, the tibial (medial) collateral ligament, broad and joined to the capsule and the medial meniscus, and the fibular (lateral) collateral ligament, a round cord to the head of the fibula, separate from the capsule. Above the patella the suprapatellar bursa opens into the joint.',
      identify: [
        { name: 'Superficial part of tibial collateral ligament', say: 'medial; broad and flat' },
        { name: 'Deep part of tibial collateral ligament', say: 'joined to the medial meniscus' },
        { name: 'Fibular collateral ligament', say: 'lateral; a round cord to the head of the fibula' },
        { name: 'Articular capsule of knee joint', say: 'the joint capsule' },
        { name: 'Suprapatellar bursa', say: 'above the patella; part of the joint cavity' },
      ],
      clinical: 'A blow to the outside of the knee stretches the tibial collateral ligament; because it is joined to the medial meniscus, both can be injured together, often with the anterior cruciate ligament.' },
    { id: 'inside', title: 'Open the joint', action: 'reflect',
      reflect: ['Articular capsule of knee joint', 'Patella', 'Suprapatellar bursa', 'Infrapatellar fat pad', 'Deep infrapatellar bursa'],
      todo: 'Open the capsule and turn the patella down (Play does this). Inside: the C-shaped medial meniscus and the more circular lateral meniscus on the top of the tibia, the anterior cruciate ligament (from the front of the tibia to the back of the lateral condyle of the femur) and the posterior cruciate ligament behind it.',
      identify: [
        { name: 'Medial meniscus', say: 'C-shaped; joined to the tibial collateral ligament, so less mobile and more often torn' },
        { name: 'Lateral meniscus', say: 'nearly circular; more mobile' },
        { name: 'Anterior cruciate ligament', say: 'stops the tibia sliding forwards on the femur' },
        { name: 'Posterior cruciate ligament', say: 'stops the tibia sliding backwards' },
        { name: 'Transverse ligament of knee', say: 'joins the front of the two menisci' },
        { name: 'Femur', say: 'its condyles' },
        { name: 'Tibia', say: 'its plateau' },
      ],
      clinical: 'The anterior cruciate ligament is torn by twisting on a planted foot or landing badly: a pop, quick swelling (blood in the joint) and the tibia slides forward too far (Lachman and anterior drawer tests).' },
  ],
};

export const ANKLE_JOINT: DissectRegion = {
  id: 'ankle-joint',
  title: 'Ankle joint (from the front and the lateral side)',
  folder: 'lower-limb',
  axisBones: ['Tibia', 'Fibula', 'Talus'],
  window: { yBottom: 0.035, yTop: 0.14, half: 80, centre: -55, rMax: 0.08 },
  keep: /tibiocalcaneal|tibionavicular|posterior tibiotalar/i,
  box: { min: [-0.17, -0.02, -0.12], max: [-0.02, 0.2, 0.1] },
  exclude: NOT_THIGH_TOP,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 9, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut down over the front and lateral side of the ankle, over the lateral malleolus, with a cross-cut at each end. Turn the flaps to each side.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat',
      todo: 'Clean away the fat. Behind the lateral malleolus find the small saphenous vein and the sural nerve.',
      identify: [
        { name: 'Small saphenous vein', say: 'behind the lateral malleolus' },
        { name: 'Sural nerve', say: 'with the vein' },
      ] },
    { id: 'retinacula', title: 'Retinacula', action: 'fascia', open: ['Crural fascia'],
      todo: 'Lift the deep fascia; keep the bands that hold the tendons: the extensor retinacula in front and the fibular retinacula behind the lateral malleolus.',
      identify: [
        { name: 'Superior extensor retinaculum of ankle', say: 'in front, above the ankle' },
        { name: 'Inferior extensor retinaculum of ankle', say: 'in front of the ankle' },
        { name: 'Superior fibular retinaculum', say: 'holds the fibular tendons behind the malleolus' },
        { name: 'Inferior fibular retinaculum', say: 'on the side of the calcaneus' },
      ] },
    { id: 'tendons', title: 'Tendons crossing the ankle', action: 'find',
      todo: 'Find the tendons that cross the joint: in front, tibialis anterior, extensor hallucis longus and extensor digitorum longus; behind the lateral malleolus, fibularis longus and brevis in their common sheath. Play lights each one in turn.',
      identify: [
        { name: 'Tibialis anterior muscle', say: 'front, medial' },
        { name: 'Extensor hallucis longus', say: 'front' },
        { name: 'Extensor digitorum longus', say: 'front, lateral' },
        { name: 'Fibularis longus muscle', say: 'behind the lateral malleolus' },
        { name: 'Fibularis brevis muscle', say: 'behind the lateral malleolus, in front of longus' },
      ] },
    { id: 'lateral-ligaments', title: 'Lateral ligaments', action: 'reflect',
      reflect: ['Tibialis anterior muscle', 'Extensor hallucis longus', 'Extensor digitorum longus', 'Fibularis tertius muscle', 'Fibularis longus muscle', 'Fibularis brevis muscle', 'Superior extensor retinaculum of ankle', 'Inferior extensor retinaculum of ankle', 'Superior fibular retinaculum', 'Inferior fibular retinaculum', 'Common tendon sheath of fibularis muscles', 'Extensor digitorum brevis', 'Extensor hallucis brevis'],
      todo: 'Lift away the tendons and retinacula (Play does this). Find the three lateral ligaments from the lateral malleolus: the anterior talofibular ligament (to the talus, in front), the calcaneofibular ligament (down to the calcaneus) and the posterior talofibular ligament (to the talus, behind). Turn the model to see the deltoid ligament on the medial side.',
      identify: [
        { name: 'Anterior talofibular ligament', say: 'the weakest and the one most often torn' },
        { name: 'Calcaneofibular ligament', say: 'down to the calcaneus' },
        { name: 'Posterior talofibular ligament', say: 'the strongest of the three' },
        { name: 'Tibiocalcaneal ligament', say: 'part of the deltoid ligament (medial)' },
        { name: 'Tibionavicular ligament', say: 'part of the deltoid ligament (medial)' },
        { name: 'Posterior tibiotalar ligament', say: 'part of the deltoid ligament (medial)' },
      ],
      clinical: 'The common ankle sprain is an inversion injury (rolling over on the outside of the foot, with the foot pointed down): the anterior talofibular ligament tears first, then the calcaneofibular ligament. The strong deltoid ligament on the medial side is seldom torn; a twist outwards more often breaks the medial malleolus.' },
    { id: 'bones', title: 'The joint surfaces', action: 'find',
      todo: 'The ankle joint is the talus held in a mortise formed by the lower end of the tibia and the two malleoli. The front of the talus is wider, so the joint is most stable with the foot pulled up. Play lights each one in turn.',
      identify: [
        { name: 'Talus', say: 'held in the mortise' },
        { name: 'Tibia', say: 'the medial malleolus and the roof of the mortise' },
        { name: 'Fibula', say: 'the lateral malleolus' },
        { name: 'Calcaneus', say: 'below the talus' },
      ] },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// D5: the back (body face down, right side). Original text by DivineTech; the trapezius parts are named as in
// Terminologia Anatomica (the engine corrects the model's swapped names). The vertebral canal is opened with a cut
// plane (action 'clip'): the laminae and spines go, then the dura is opened.
const NOT_LEFT = /\((left)\)$/;
// long nerves that run out round the body or away from the region (they would draw across the skin outside the window)
const FAR_NERVES = /\((left)\)$|^(Intercostal nerves|Ilio-inguinal nerve|Iliohypogastric nerve|Nerve to quadratus femoris muscle|Sympathetic trunk|Roots of brachial plexus|Long thoracic nerve|Thoracodorsal nerve)/;
const LOW_RIBS = /^(Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth) rib \(right\)$/;

export const BACK_SUPERFICIAL: DissectRegion = {
  id: 'back-superficial',
  title: 'Back: superficial and intermediate muscles',
  folder: 'spine',
  axis: TRUNK_AXIS,
  window: { yBottom: 1.16, yTop: 1.42, half: 26, centre: -160, rMax: 0.2 },
  more: [
    { folder: 'upper-limb', file: 'bone', match: /^Scapula$/ },
    { folder: 'thorax', file: 'bone', match: LOW_RIBS },
  ],
  box: { min: [-0.2, 1.08, -0.17], max: [0.03, 1.5, 0.02] },
  exclude: FAR_NERVES,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 4, bone: 4 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut down just to the right of the spines of the vertebrae, from the root of the neck to the level of the lowest ribs, with a cross-cut at each end running out towards the side. Turn the flap outwards.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat', identify: [],
      todo: 'Clean away the fat; on the back it is thick and held by tough strands to the skin. Small nerves and vessels come through it close to the midline.',
      gaps: ['The skin branches of the posterior rami of the spinal nerves are not separate in the 3D model yet.'] },
    { id: 'superficial-muscles', title: 'Superficial muscles', action: 'find',
      todo: 'Clean the two broad sheets that cover the back: trapezius above (three parts) and latissimus dorsi below. Play lights each one in turn.',
      identify: [
        { name: 'Descending part of trapezius muscle', say: 'the upper fibres, from the back of the neck down to the outer clavicle' },
        { name: 'Transverse part of trapezius muscle', say: 'the middle fibres, running across to the acromion and spine of the scapula' },
        { name: 'Ascending part of trapezius muscle', say: 'the lower fibres, rising from the lower thoracic spines to the inner end of the spine of the scapula' },
        { name: 'Latissimus dorsi muscle', say: 'the wide sheet from the lower spines and the thoracolumbar fascia, sweeping up to the arm' },
      ] },
    { id: 'reflect-trapezius', title: 'Turn back trapezius', action: 'reflect',
      reflect: ['Descending part of trapezius muscle', 'Transverse part of trapezius muscle', 'Ascending part of trapezius muscle'],
      todo: 'Free trapezius from the spines and turn it outwards towards the scapula (Play does this). On its deep surface find the accessory nerve. Under it, running from the spines to the inner border of the scapula, are levator scapulae at the top and the two rhomboids below it.',
      identify: [
        { name: 'Accessory nerve (XI)', say: 'on the under surface of trapezius, the nerve that works it' },
        { name: 'Levator scapulae', say: 'from the upper neck vertebrae to the top of the inner border of the scapula' },
        { name: 'Rhomboid minor muscle', say: 'the narrow band to the inner border at the root of the spine of the scapula' },
        { name: 'Rhomboid major muscle', say: 'the wider band below it, to the rest of the inner border' },
        { name: 'Dorsal scapular nerve', say: 'runs down along the inner border, supplying levator scapulae and the rhomboids' },
        { name: 'Scapula', say: 'its inner (medial) border, where these muscles attach' },
      ] },
    { id: 'intermediate', title: 'Turn back the rhomboids and latissimus: the intermediate layer', action: 'reflect',
      reflect: ['Rhomboid major muscle', 'Rhomboid minor muscle', 'Latissimus dorsi muscle'],
      todo: 'Lift the rhomboids off the spines and latissimus dorsi off its lower attachments (Play does this). Under them lie two thin muscles running to the ribs: serratus posterior superior near the top and serratus posterior inferior near the bottom. Between them the posterior layer of the thoracolumbar fascia covers the long muscles of the back.',
      identify: [
        { name: 'Serratus posterior superior muscle', say: 'from the lower neck and upper thoracic spines down and out to the upper ribs' },
        { name: 'Serratus posterior inferior muscle', say: 'from the lower thoracic and upper lumbar spines up and out to the lowest ribs' },
        { name: 'Splenius colli muscle', say: 'appearing at the top, wrapping round the deeper muscles of the neck' },
        { name: 'Posterior layer of thoracolumbar fascia', say: 'the tough sheet over the long muscles of the back' },
        { name: 'Ninth rib', say: 'the lower ribs, where serratus posterior inferior attaches' },
      ],
      clinical: 'Latissimus dorsi, with its own nerve (thoracodorsal) and artery, can be moved round to the front of the chest to rebuild a breast or cover a wound (a muscle flap). If the accessory nerve is cut, trapezius is weak: the shoulder droops and the arm is hard to raise above the head. Weak rhomboids (dorsal scapular nerve) let the inner border of the scapula drift away from the ribs.' },
  ],
};

export const BACK_DEEP: DissectRegion = {
  id: 'back-deep',
  title: 'Back: the deep muscles (erector spinae and below)',
  folder: 'spine',
  axis: TRUNK_AXIS,
  window: { yBottom: 0.98, yTop: 1.24, half: 24, centre: -162, rMax: 0.18 },
  more: [
    { folder: 'thorax', file: 'bone', match: LOW_RIBS },
    { folder: 'pelvis', file: 'bone', match: /^Hip bone \(right\)$/ },
  ],
  box: { min: [-0.16, 0.88, -0.16], max: [0.03, 1.32, 0.02] },
  exclude: FAR_NERVES,
  appears: { skin: 1, fat: 1, super: 2, fascia: 3, muscle: 3, nv: 6, bone: 4 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut down just to the right of the spines, from the level of the lowest ribs to the iliac crest, with a cross-cut at each end towards the side. Turn the flap outwards.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat', identify: [],
      todo: 'Clean away the thick fat of the lower back.' },
    { id: 'superficial-muscles', title: 'The muscles over the lower back', action: 'find',
      todo: 'Find the lowest fibres of trapezius, latissimus dorsi arising from the thoracolumbar fascia, and serratus posterior inferior under it at the lowest ribs. Play lights each one in turn.',
      identify: [
        { name: 'Ascending part of trapezius muscle', say: 'its lower point, from the lower thoracic spines' },
        { name: 'Latissimus dorsi muscle', say: 'arising from the lower spines and the thoracolumbar fascia' },
        { name: 'Serratus posterior inferior muscle', say: 'thin slips to the lowest ribs' },
        { name: 'Posterior layer of thoracolumbar fascia', say: 'the white sheet covering the long muscles, joined to the spines in the midline' },
      ] },
    { id: 'reflect-superficial', title: 'Turn back latissimus and the thin muscles', action: 'reflect',
      reflect: ['Ascending part of trapezius muscle', 'Latissimus dorsi muscle', 'Serratus posterior inferior muscle'],
      todo: 'Lift latissimus dorsi, the lower trapezius and serratus posterior inferior aside (Play does this). The posterior layer of the thoracolumbar fascia is now bare, stretched between the spines and the iliac crest.',
      identify: [
        { name: 'Posterior layer of thoracolumbar fascia', say: 'from the spines in the midline out to the side' },
        { name: 'Hip bone', say: 'the iliac crest below, where the fascia and the long muscles attach' },
        { name: 'Twelfth rib', say: 'the lowest rib above' },
      ] },
    { id: 'erector', title: 'Open the fascia: erector spinae', action: 'fascia', open: ['Posterior layer of thoracolumbar fascia'],
      todo: 'Cut the posterior layer of the thoracolumbar fascia down its length and turn it aside (Play does this). Under it is erector spinae, a thick column on each side of the spines, in three strips: iliocostalis on the outside (to the ribs), longissimus in the middle (to the transverse processes) and spinalis next to the spines.',
      identify: [
        { name: 'Iliocostalis lumborum muscle', say: 'the outer strip in the loin, to the angles of the lower ribs' },
        { name: 'Iliocostalis thoracis muscle', say: 'the outer strip continued up the chest' },
        { name: 'Longissimus thoracis muscle', say: 'the middle strip, the largest' },
        { name: 'Spinalis thoracis muscle', say: 'the narrow inner strip beside the spines' },
      ] },
    { id: 'transversospinalis', title: 'Turn back erector spinae: the deepest layer', action: 'reflect',
      reflect: ['Iliocostalis lumborum muscle', 'Iliocostalis thoracis muscle', 'Longissimus thoracis muscle', 'Spinalis thoracis muscle'],
      todo: 'Lift erector spinae aside (Play does this). In the groove between the spines and the transverse processes lie short muscles running up and in from one vertebra to the ones above it: semispinalis, multifidus (thickest in the loin) and the small rotatores. Beside them the posterior rami of the spinal nerves come out to supply the back muscles. Out at the side, under the middle layer of the fascia, is quadratus lumborum.',
      identify: [
        { name: 'Multifidus lumborum muscle', say: 'thick in the loin, from the sacrum and the transverse processes up to the spines' },
        { name: 'Multifidus thoracis muscle', say: 'thinner, in the chest' },
        { name: 'Semispinalis thoracis muscle', say: 'longer fibres over multifidus in the chest' },
        { name: 'Rotatores', say: 'the shortest, in the depth of the groove' },
        { name: 'Posterior rami of spinal nerves', say: 'the nerves to the back muscles and the skin of the back' },
        { name: 'Middle layer of thoracolumbar fascia', say: 'from the tips of the transverse processes, between erector spinae and quadratus lumborum' },
        { name: 'Quadratus lumborum muscle', say: 'from the iliac crest up to the twelfth rib' },
      ],
      clinical: 'In people with low back pain, multifidus is often smaller and partly replaced by fat on the painful side, and it can switch on late; exercises that train it are part of many rehabilitation programmes. The posterior rami also supply the facet joints, so they are the target of nerve blocks for pain from those joints.' },
  ],
};

export const BACK_NECK: DissectRegion = {
  id: 'back-neck',
  title: 'Back of the neck and the suboccipital triangle',
  folder: 'spine',
  axis: TRUNK_AXIS,
  window: { yBottom: 1.42, yTop: 1.58, half: 28, centre: -162, rMax: 0.12 },
  box: { min: [-0.12, 1.36, -0.13], max: [0.02, 1.62, 0.03] },
  exclude: FAR_NERVES,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 3, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down and the head bent forward, the dashed lines are the cuts. Cut down just to the right of the midline from the back of the skull to the root of the neck, with a cross-cut at each end. Turn the flap outwards.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat', identify: [],
      todo: 'Clean away the dense fat of the back of the neck.',
      gaps: ['The greater occipital nerve and the occipital artery are not in the 3D model yet.'] },
    { id: 'superficial-muscles', title: 'Trapezius and splenius', action: 'find',
      todo: 'Find the upper part of trapezius in the midline, and below and to the side of it splenius, whose fibres run up and out. Levator scapulae runs down to the scapula at the side. Play lights each one in turn.',
      identify: [
        { name: 'Descending part of trapezius muscle', say: 'the upper fibres, from the back of the skull and the nuchal ligament' },
        { name: 'Splenius capitis muscle', say: 'from the nuchal ligament and upper thoracic spines up and out to the skull behind the ear' },
        { name: 'Levator scapulae', say: 'at the side, down to the scapula' },
        { name: 'Accessory nerve (XI)', say: 'crossing the side of the neck to trapezius' },
      ] },
    { id: 'semispinalis', title: 'Turn back trapezius and splenius', action: 'reflect',
      reflect: ['Descending part of trapezius muscle', 'Splenius capitis muscle', 'Splenius colli muscle'],
      todo: 'Lift trapezius and splenius aside (Play does this). The long muscles under them run up the neck: semispinalis next to the midline and longissimus capitis further out. The nuchal ligament lies in the midline.',
      identify: [
        { name: 'Semispinalis colli muscle', say: 'beside the spines of the neck vertebrae' },
        { name: 'Longissimus capitis muscle', say: 'further out, up to the skull behind the ear' },
        { name: 'Nuchal ligament', say: 'the midline sheet from the skull to the spine of C7' },
      ],
      gaps: ['Semispinalis capitis, the big muscle that usually covers this area, is not in the 3D model yet.'] },
    { id: 'suboccipital', title: 'The suboccipital triangle', action: 'reflect',
      reflect: ['Semispinalis colli muscle', 'Longissimus capitis muscle'],
      todo: 'Lift the long muscles aside (Play does this). Under them, between the skull and the first two vertebrae, are four small muscles. Three of them bound the suboccipital triangle: rectus capitis posterior major (inner side), obliquus capitis superior (upper outer side) and obliquus capitis inferior (lower side). The suboccipital nerve enters the triangle to supply them.',
      identify: [
        { name: 'Rectus posterior major capitis muscle', say: 'from the spine of C2 up to the skull: the inner side of the triangle' },
        { name: 'Rectus posterior minor capitis muscle', say: 'from the back of C1, close to the midline' },
        { name: 'Obliquus superior capitis muscle', say: 'from the transverse process of C1 up to the skull: the upper side' },
        { name: 'Obliquus inferior capitis muscle', say: 'from the spine of C2 to the transverse process of C1: the lower side' },
        { name: 'Suboccipital nerve', say: 'the posterior ramus of C1, entering the triangle' },
        { name: 'Atlas (C1)', say: 'its back arch, in the floor of the triangle' },
        { name: 'Axis (C2)', say: 'its large spine below' },
      ],
      gaps: ['The skull (occipital bone) and the vertebral artery, which runs across the floor of the triangle on the arch of C1, are not in the 3D model yet.'],
      clinical: 'The small suboccipital muscles are packed with stretch receptors that help sense the position of the head; tight or tender suboccipital muscles are a common finding in headache that comes from the neck (cervicogenic headache), which manual therapy and exercise target.' },
  ],
};

export const VERTEBRAL_CANAL: DissectRegion = {
  id: 'vertebral-canal',
  title: 'Vertebral canal and spinal cord (lumbar)',
  folder: 'spine',
  axis: TRUNK_AXIS,
  window: { yBottom: 1.0, yTop: 1.2, half: 20, centre: -170, rMax: 0.16 },
  box: { min: [-0.09, 0.92, -0.16], max: [0.05, 1.28, 0.02] },
  exclude: /\(left\)$|^(Intercostal nerves|Ilio-inguinal nerve|Iliohypogastric nerve|Nerve to quadratus femoris muscle|Sympathetic trunk|Roots of brachial plexus|Posterior rami of spinal nerves)|iliocostalis|quadratus|serratus|latissimus|trapezius|rib|interspinales|intertransversarii/i,
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 5, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the body face down, the dashed lines are the cuts. Cut down the midline over the spines of the lumbar vertebrae, from the lowest thoracic spine to the top of the sacrum, with a cross-cut at each end. Turn the flap to the right.' },
    { id: 'superficial', title: 'Superficial fascia', action: 'fat', identify: [],
      todo: 'Clean away the fat down to the spines and the thoracolumbar fascia.' },
    { id: 'muscles', title: 'Strip the muscles off the spines and laminae', action: 'reflect',
      reflect: ['Posterior layer of thoracolumbar fascia', 'Longissimus thoracis muscle', 'Spinalis thoracis muscle', 'Multifidus lumborum muscle', 'Multifidus thoracis muscle', 'Semispinalis thoracis muscle', 'Rotatores'],
      todo: 'Cut the fascia and the back muscles away from the spines and laminae on the right and push them outwards (Play does this), so the back of the vertebrae is bare. The spines are joined at their tips by the supraspinous ligament and between them by the interspinous ligaments.',
      identify: [
        { name: 'Supraspinous ligament', say: 'along the tips of the spines' },
        { name: 'Interspinous ligaments', say: 'between neighbouring spines' },
        { name: 'Vertebra L2', say: 'its spine and laminae' },
        { name: 'Vertebra L3', say: 'the next one down' },
      ] },
    { id: 'flava', title: 'The back wall of the canal', action: 'find',
      todo: 'Look at the back wall of the vertebral canal: the laminae of each vertebra, joined to the next by the yellow ligaments (ligamenta flava). Play lights each one in turn.',
      identify: [
        { name: 'Ligamenta flava', say: 'between the laminae, elastic and yellow' },
        { name: 'Vertebra L1', say: 'the highest lumbar vertebra' },
        { name: 'Vertebra L4', say: 'lower down' },
      ] },
    { id: 'laminectomy', title: 'Take off the laminae: the dura', action: 'clip',
      clip: { match: /^(Vertebra (T12|L[1-5])|Supraspinous ligament|Interspinous ligaments|Ligamenta flava)$/, z: -0.036 },
      todo: 'Saw through the laminae on both sides close to the pedicles and lift off the spines and laminae in one piece with their ligaments (Play does this: the back of the vertebrae is cut away). The canal is open. In it lies the dural sac, a tough tube holding the end of the spinal cord and the nerve roots. In life it is cushioned by fat and veins (the epidural space).',
      identify: [
        { name: 'Spinal dura', say: 'the dural sac, filling most of the canal' },
        { name: 'Vertebra L2', say: 'cut through: its body in front, the cut pedicles at the sides' },
      ],
      gaps: ['The epidural fat and the internal vertebral venous plexus are not in the 3D model yet.'] },
    { id: 'open-dura', title: 'Open the dura: the cord and the cauda equina', action: 'clip',
      clip: { match: /^Spinal dura$/, z: -0.03 },
      todo: 'Cut the dura down the midline and pin it aside (Play does this). The spinal cord ends at about the level of the first or second lumbar vertebra. Below it the canal holds the cauda equina: the long roots of the lower spinal nerves running down to leave at their own levels. Each nerve has a posterior (sensory) and an anterior (motor) root.',
      identify: [
        { name: 'White matter of spinal cord', say: 'the lower end of the cord, about the level of L1 to L2' },
        { name: 'Cauda equina', say: 'the bundle of roots below the end of the cord' },
        { name: 'Posterior root of spinal nerve', say: 'the sensory root, behind' },
        { name: 'Anterior root of spinal nerve', say: 'the motor root, in front' },
        { name: 'Posterior longitudinal ligament', say: 'on the backs of the vertebral bodies, the front wall of the canal' },
      ],
      gaps: ['The arachnoid and pia, the filum terminale and the ganglia on the posterior roots are not separate in the 3D model yet.'],
      clinical: 'Because the cord ends at about L1 to L2, a needle for a lumbar puncture or spinal anaesthetic is put in lower down (between L3 and L4, or L4 and L5), where it passes among the floating roots of the cauda equina. A disc that bulges backwards presses on the roots; a large one can squeeze the whole cauda equina (saddle numbness, trouble passing urine, weak legs): an emergency.' },
  ],
};

// Stage D6: head and neck (16 Nov 2026). The models are the head and neck atlas (v11) with the skin, clavicle, first rib,
// subclavian vessels, trachea and oesophagus of the thorax. Right side, as in every region.
const NECK_AXIS = { x: 0, z: -0.015 };
const HEAD_AXIS = { x: 0, z: -0.005 };
// long structures of the trunk and the deep back that reach into the neck from below or behind
// the face, the jaw muscles and the teeth, which reach down into the box of a neck region
const NECK_FACE = /masseter|pterygoid|^(Buccinator|Temporalis|Temporoparietalis|Genioglossus|Depressor|Mentalis|Orbicularis|Risorius|Zygomaticus|Levator (anguli|labii|nasolabialis)|Nasalis|Upper |Lower |Maxilla|Palatine|Vomer|Inferior alveolar|Lingual nerve|Buccal|Mental|Inferior labial|Superior labial|Angular|Transverse facial|Maxillary|Descending palatine|Greater palatine|Posterior superior alveolar|Infra-orbital|Mylohyoid branch)/;
const NECK_FAR = /\(left\)$|^(Long thoracic nerve|Dorsal scapular nerve|Sympathetic|Ganglia of sympathetic|Iliocostalis|Longissimus colli|Rotatores|Multifidus|Interspinales|Semispinalis|Spinalis|Left |Anterior longitudinal ligament|Posterior longitudinal ligament|Interspinous ligaments|Ligamenta flava|Splenius colli)/;

export const NECK_POSTERIOR: DissectRegion = {
  id: 'neck-posterior',
  title: 'Side of the neck: the posterior triangle',
  folder: 'head-neck',
  skins: ['spine', 'thorax', 'upper-limb'],
  skinJoin: 1.5,
  axis: NECK_AXIS,
  window: { yBottom: 1.392, yTop: 1.5, half: 32, centre: -95, rMax: 0.11 },
  more: [
    { folder: 'thorax', file: 'bone', match: /^(Clavicle|First rib) \(right\)$/ },
    { folder: 'thorax', file: 'artery', match: /^Right subclavian artery$/ },
    { folder: 'thorax', file: 'vein', match: /^Right subclavian vein$/ },
  ],
  box: { min: [-0.17, 1.37, -0.12], max: [0.0, 1.56, 0.07] },
  exclude: NECK_FAR,
  appears: { skin: 1, fat: 1, super: 2, fascia: 3, muscle: 2, nv: 5, bone: 4 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the head turned to the left, the dashed lines are the cuts. Cut along the side of the neck from just behind the angle of the jaw down to the middle of the clavicle, with a cross-cut at each end. Turn the flaps forwards and backwards. Keep the cut shallow: the platysma and the external jugular vein lie just under the skin.' },
    { id: 'superficial', title: 'Superficial fascia: platysma and external jugular vein', action: 'fat',
      todo: 'Clean away the thin fat. In it lie the platysma, a thin sheet of muscle that runs from the chest over the clavicle up to the jaw, and the external jugular vein running down across the sternocleidomastoid to pierce the deep fascia just above the clavicle.',
      identify: [
        { name: 'Platysma', say: 'the thin muscle sheet in the superficial fascia, from the chest to the jaw' },
        { name: 'External jugular vein', say: 'down across sternocleidomastoid, to pierce the deep fascia above the clavicle' },
      ],
      gaps: ['The skin nerves of the cervical plexus (lesser occipital, great auricular, transverse cervical and supraclavicular nerves), which come out round the middle of the back edge of sternocleidomastoid, are not separate in the 3D model yet.'] },
    { id: 'platysma', title: 'Turn back the platysma: the investing fascia', action: 'reflect',
      reflect: ['Platysma'],
      todo: 'Lift the platysma off the deep fascia and turn it upwards (Play does this). Under it is the investing layer of deep cervical fascia, the sheet that wraps the whole neck and splits round sternocleidomastoid and trapezius. Over the triangle it forms the roof.',
      identify: [
        { name: 'Superficial investing cervical fascia', say: 'the roof of the triangle, joining sternocleidomastoid to trapezius' },
        { name: 'External jugular vein', say: 'on the fascia, which it pierces low down' },
      ] },
    { id: 'boundaries', title: 'Open the fascia: the boundaries', action: 'fascia',
      todo: 'Open the investing fascia between the two muscles and turn it aside (Play does this). The triangle has the back edge of sternocleidomastoid in front, the front edge of trapezius behind, and the middle third of the clavicle as its base. Its apex is high up, where the two muscles meet on the back of the skull. The thin inferior belly of omohyoid crosses its lower part.',
      identify: [
        { name: 'Sternocleidomastoid muscle', say: 'the front boundary' },
        { name: 'Descending part of trapezius muscle', say: 'the back boundary (the upper fibres)' },
        { name: 'Clavicle', say: 'the base: its middle third' },
        { name: 'Omohyoid muscle', say: 'its inferior belly crosses the lower part of the triangle' },
      ] },
    { id: 'contents', title: 'Contents', action: 'find',
      todo: 'Clean the contents gently, starting high up. The accessory nerve crosses the triangle downwards and backwards, from about the middle of the back of sternocleidomastoid to the front of trapezius, lying on levator scapulae. Low down, between the scalene muscles, the trunks of the brachial plexus come out and run down towards the axilla behind the clavicle; the subclavian artery arches over the first rib below them. The transverse cervical artery runs back across the floor. Play lights each one in turn.',
      identify: [
        { name: 'Accessory nerve (XI)', say: 'from sternocleidomastoid across the triangle to trapezius, which it supplies' },
        { name: 'Roots of brachial plexus', say: 'coming out between scalenus anterior and medius, low in the triangle' },
        { name: 'Right subclavian artery', say: 'arching over the first rib behind scalenus anterior' },
        { name: 'Transverse cervical artery', say: 'running back across the floor to trapezius' },
        { name: 'Omohyoid muscle', say: 'its inferior belly, above the clavicle' },
        { name: 'External jugular vein', say: 'ending in the subclavian vein behind the clavicle' },
      ],
      gaps: ['The lymph nodes along the accessory nerve and the suprascapular artery are not in the 3D model yet.'],
      clinical: 'The accessory nerve lies just under the investing fascia here, among lymph nodes, so it can be cut when a node is taken out for biopsy: trapezius is then weak, the shoulder droops and the arm is hard to lift above the head. The trunks of the brachial plexus are reached here for a nerve block (above the clavicle, or between the scalene muscles) to numb the arm.' },
    { id: 'floor', title: 'Floor of the triangle', action: 'find',
      todo: 'Clean the muscles that form the floor, covered by the prevertebral layer of fascia. From above down: splenius capitis, levator scapulae, then scalenus posterior and scalenus medius. Scalenus anterior lies in front, mostly under sternocleidomastoid, with the phrenic nerve running down on its front surface. Play lights each one in turn.',
      identify: [
        { name: 'Splenius capitis muscle', say: 'the top of the floor' },
        { name: 'Levator scapulae', say: 'down to the scapula, with the accessory nerve on it' },
        { name: 'Scalenus posterior muscle', say: 'lowest and furthest back' },
        { name: 'Scalenus medius muscle', say: 'the brachial plexus comes out in front of it' },
        { name: 'Scalenus anterior muscle', say: 'in front, mostly under sternocleidomastoid' },
        { name: 'Phrenic nerve', say: 'down the front of scalenus anterior, to the diaphragm (C3, C4, C5)' },
      ],
      gaps: ['The prevertebral layer of fascia is not a separate sheet in the 3D model yet.'],
      clinical: 'The phrenic nerve (C3, C4 and C5) lies on scalenus anterior under the prevertebral fascia; a nerve block between the scalene muscles often numbs it for a few hours, so the diaphragm on that side stops working for a while. An extra (cervical) rib or a tight scalenus anterior can press on the lowest trunk of the plexus and the subclavian artery (thoracic outlet syndrome).' },
  ],
};

export const NECK_ANTERIOR: DissectRegion = {
  id: 'neck-anterior',
  title: 'Front of the neck: the anterior triangle',
  folder: 'head-neck',
  skins: ['spine', 'thorax'],
  skinJoin: 1.5,
  axis: NECK_AXIS,
  window: { yBottom: 1.4, yTop: 1.512, half: 34, centre: -34, rMax: 0.105 },
  more: [
    { folder: 'thorax', file: 'bone', match: /^(Clavicle \(right\)|Manubrium of sternum)$/ },
    { folder: 'thorax', file: 'organ', match: /^(Trachea|Oesophagus)$/ },
  ],
  box: { min: [-0.1, 1.37, -0.06], max: [0.03, 1.545, 0.11] },
  exclude: new RegExp(`${NECK_FAR.source}|${NECK_FACE.source}`),
  appears: { skin: 1, fat: 1, super: 2, fascia: 3, muscle: 2, nv: 5, bone: 4 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'With the head tilted back, the dashed lines are the cuts. Cut down the front of the right side of the neck, from just under the chin to the top of the sternum and clavicle, with a cross-cut at each end. Turn the flaps to each side. Keep the cut shallow: the platysma lies just under the skin.' },
    { id: 'superficial', title: 'Superficial fascia: platysma and anterior jugular vein', action: 'fat',
      todo: 'Clean away the thin fat. The platysma covers most of the front of the neck, its fibres running up from the chest to the jaw. Find the anterior jugular vein running down near the midline.',
      identify: [
        { name: 'Platysma', say: 'the thin muscle sheet over the front of the neck' },
        { name: 'Anterior jugular vein', say: 'down near the midline, turning outwards low down behind sternocleidomastoid' },
      ],
      gaps: ['The transverse cervical nerve (the skin nerve of the front of the neck) and the cervical branch of the facial nerve to the platysma are not separate in the 3D model yet.'] },
    { id: 'platysma', title: 'Turn back the platysma', action: 'reflect',
      reflect: ['Platysma'],
      todo: 'Lift the platysma off the deep fascia and turn it upwards over the jaw (Play does this). Under it, the investing layer of deep cervical fascia covers the front of the neck and splits round sternocleidomastoid. The anterior triangle lies in front of sternocleidomastoid: its other sides are the midline of the neck and the lower border of the mandible.',
      identify: [
        { name: 'Superficial investing cervical fascia', say: 'the roof of the triangle' },
        { name: 'Sternocleidomastoid muscle', say: 'the back boundary of the anterior triangle' },
        { name: 'Anterior jugular vein', say: 'on the fascia near the midline' },
      ] },
    { id: 'strap', title: 'Open the fascia: the strap muscles', action: 'fascia',
      todo: 'Open the investing fascia along the line of the first cut and turn it aside (Play does this). Clean the thin strap (infrahyoid) muscles that run up from the sternum to the larynx and the hyoid: sternohyoid next to the midline, the superior belly of omohyoid beside it, and under them sternothyroid and thyrohyoid. Find the loop of the ansa cervicalis, which supplies them, on the carotid sheath. Play lights each one in turn.',
      identify: [
        { name: 'Sternohyoid muscle', say: 'next to the midline, from the sternum to the hyoid' },
        { name: 'Omohyoid muscle', say: 'its superior belly, beside sternohyoid, up to the hyoid' },
        { name: 'Sternothyroid muscle', say: 'under sternohyoid, up to the thyroid cartilage' },
        { name: 'Thyrohyoid muscle', say: 'continues it from the thyroid cartilage to the hyoid' },
        { name: 'Ansa cervicalis', say: 'the nerve loop (C1 to C3) on the carotid sheath that supplies the strap muscles' },
        { name: 'Hyoid bone', say: 'the U-shaped bone at the top of the strap muscles' },
      ] },
    { id: 'larynx', title: 'Turn the strap muscles aside: larynx and trachea', action: 'reflect',
      reflect: ['Sternohyoid muscle', 'Sternothyroid muscle', 'Omohyoid muscle'],
      todo: 'Cut sternohyoid, sternothyroid and omohyoid low down and turn them upwards (Play does this). In the midline are the cartilages of the larynx: the thyroid cartilage (the Adam\'s apple), the ring of the cricoid cartilage below it, joined by the cricothyroid ligament, and below them the rings of the trachea. The thyroid gland lies across the upper rings of the trachea, with its arteries coming to its upper and lower poles. Play lights each one in turn.',
      identify: [
        { name: 'Thyroid cartilage', say: 'the largest cartilage; its two plates meet in front' },
        { name: 'Cricoid cartilage', say: 'the complete ring below it, at the level of C6' },
        { name: 'Median cricothyroid ligament', say: 'the soft gap between the thyroid and cricoid cartilages' },
        { name: 'Straight part of cricothyroid muscle', say: 'on the outside of the larynx; the only muscle of the larynx supplied by the external laryngeal nerve (all the others by the recurrent laryngeal nerve)' },
        { name: 'Trachea', say: 'below the cricoid, its rings felt in the midline' },
        { name: 'Superior thyroid artery', say: 'down from the external carotid to the upper pole of the thyroid gland' },
        { name: 'Inferior thyroid artery', say: 'from below and behind, to the lower pole' },
      ],
      gaps: ['The thyroid and parathyroid glands, the external and recurrent laryngeal nerves and the thyroid veins are not in the 3D model yet.'],
      clinical: 'In an emergency when the airway is blocked above the larynx, a cut or a wide needle through the median cricothyroid ligament (cricothyroidotomy) reaches the airway quickly, because it lies just under the skin with few vessels over it. In thyroid surgery the recurrent laryngeal nerve, close to the inferior thyroid artery, and the external laryngeal nerve, close to the superior thyroid artery, must be kept safe: damage gives a hoarse or weak voice.' },
    { id: 'carotid', title: 'Turn back sternocleidomastoid: the carotid sheath', action: 'reflect',
      reflect: ['Sternocleidomastoid muscle'],
      todo: 'Lift sternocleidomastoid backwards (Play does this) and open the carotid sheath under it. In it lie the common carotid artery (inside), the internal jugular vein (outside) and the vagus nerve between them at the back. At about the upper border of the thyroid cartilage the common carotid divides into the internal carotid (no branches in the neck) and the external carotid, which gives the superior thyroid, lingual and facial arteries forwards. The hypoglossal nerve crosses both carotids high up. Play lights each one in turn.',
      identify: [
        { name: 'Right common carotid artery', say: 'inside the sheath; its pulse is felt beside the larynx' },
        { name: 'Internal jugular vein', say: 'on the outer side of the artery, the largest vein of the neck' },
        { name: 'Vagus nerve (X)', say: 'behind, between the artery and the vein' },
        { name: 'Internal carotid artery', say: 'behind and outside after the division; no branches in the neck' },
        { name: 'External carotid artery', say: 'in front after the division; its branches run forwards' },
        { name: 'Lingual artery', say: 'to the tongue, at the level of the hyoid' },
        { name: 'Facial artery', say: 'up under the mandible to the face' },
        { name: 'Hypoglossal nerve (XII)', say: 'crossing both carotids high up, forwards to the tongue' },
      ],
      gaps: ['The carotid sinus and carotid body (at the division) and the deep cervical lymph nodes along the vein are not in the 3D model yet.'],
      clinical: 'The carotid pulse is felt at the front edge of sternocleidomastoid at the level of the thyroid cartilage. The swelling of the artery at the division, the carotid sinus, senses blood pressure, so firm pressure there can slow the heart. The internal jugular vein is a common route for a central venous line, put in between the two heads of sternocleidomastoid.' },
    { id: 'submandibular', title: 'Under the jaw: the digastric and the floor of the mouth', action: 'find',
      todo: 'Clean the area under the mandible. The digastric has two bellies joined by a tendon held to the hyoid: the anterior belly runs forward to the chin, the posterior belly back to the mastoid process, with stylohyoid along it. Between the two anterior bellies is the flat mylohyoid, the floor of the mouth, with hyoglossus deep to it and the hypoglossal nerve lying on hyoglossus. The submandibular gland sits in the space between the two bellies and the mandible. Play lights each one in turn.',
      identify: [
        { name: 'Anterior belly of digastric muscle', say: 'forwards to the inside of the chin' },
        { name: 'Posterior belly of digastric muscle', say: 'back to the mastoid process' },
        { name: 'Intermediate tendon of digastric muscle', say: 'held down to the hyoid' },
        { name: 'Stylohyoid muscle', say: 'along the posterior belly' },
        { name: 'Mylohyoid muscle', say: 'the floor of the mouth' },
        { name: 'Hyoglossus muscle', say: 'deep to mylohyoid, up into the tongue, with the hypoglossal nerve on it' },
        { name: 'Submental artery', say: 'branch of the facial artery under the chin' },
      ],
      gaps: ['The submandibular gland and its duct, the submandibular lymph nodes and the lingual nerve here are not in the 3D model yet.'],
      clinical: 'When the submandibular gland is removed (for a stone or a lump), the cut is made two finger-widths below the mandible to keep clear of the marginal mandibular branch of the facial nerve, which supplies the muscles of the lower lip; the lingual and hypoglossal nerves lie deep to the gland.' },
  ],
};

// deep structures of the head (orbit, skull base, inside the skull, tongue and larynx) left out of the face views
const HEAD_DEEP = /\(left\)$|^(Left |Superior rectus|Inferior rectus|Medial rectus|Lateral rectus|Superior oblique|Inferior oblique|Levator palpebrae|Common tendinous|Trochlea|Superior tarsus|Inferior tarsus|Optic|Oculomotor|Trochlear|Abducens|Olfactory|Sensory root|Motor root|Trigeminal|Vestibul|Cochlea|Ophthalmic|Central retinal|Long posterior ciliary|Short posterior ciliary|Lacrimal artery|Anterior ethmoidal|Posterior ethmoidal|Septal|Anterior septal|Posterior septal|Posterior lateral nasal|Superior ophthalmic|Inferior ophthalmic|Meningeal branch|Internal carotid|Anterior spinal|Vertebral|Genioglossus|Geniohyoid|Hyoglossus|Mylohyoid|Anterior belly|Intermediate tendon|Thyro|Crico|Arytenoid|Ary-|Posterior crico|Lateral crico|Transverse arytenoid|External part of thyro|Oblique part|Straight part|Longus|Rectus anterior|Rectus lateralis|Rectus posterior|Obliquus|Splenius|Semispinalis|Spinalis|Longissimus|Multifidus|Interspinales|Iliocostalis|Rotatores|Scalenus|Levator scapulae|Sympathetic|Ganglia|Vagus|Glossopharyngeal|Hypoglossal|Accessory|Ansa|Anterior rami|Roots of brachial|Phrenic|Long thoracic|Dorsal scapular|Vertebra|Atlas|Axis|Ethmoid|Sphenoid|Sinus of|Vomer|Inferior nasal concha|Palatine|Nasal septal|Lateral process of nasal|Hyoid|Thyroid cartilage|Cricoid|Arytenoid|Corniculate|Sclera|Cornea|Anterior semicircular|Lateral semicircular|Posterior semicircular|Common crus|Internal acoustic|Ascending pharyngeal|Inferior thyroid|Superior thyroid|Lingual artery|Lingual vein|Right common|Left common|Deep cervical|Transverse cervical|Internal jugular|Superior thyroid vein|Anterior jugular|External jugular|Ascending part of trapezius|Descending part of trapezius|Sternocleidomastoid|Sternohyoid|Sternothyroid|Omohyoid|Platysma|Intervertebral|Nucleus pulposus|Anterior longitudinal|Posterior longitudinal|Interspinous|Ligamenta flava|Nuchal|Cricopharyngeal|Median|Lateral thyrohyoid|Quadrangular|Stylohyoid ligament)/;

export const FACE: DissectRegion = {
  id: 'face',
  title: 'Face and parotid region',
  folder: 'head-neck',
  axis: HEAD_AXIS,
  window: { yBottom: 1.505, yTop: 1.625, half: 36, centre: -40, rMax: 0.125 },
  box: { min: [-0.1, 1.48, -0.04], max: [0.01, 1.66, 0.12] },
  exclude: new RegExp(`${HEAD_DEEP.source}|^(Temporalis|Temporoparietalis|Medial pterygoid|Inferior head of lateral|Superior head of lateral|Occipitalis|Upper |Lower |Inferior alveolar|Lingual nerve|Chorda|Nerve to mylohyoid|Anterior division|Posterior division|Maxillary nerve|Maxillary artery|Middle meningeal|Accessory branch|Anterior deep temporal|Posterior deep temporal|Artery of pterygoid|Descending palatine|Greater palatine|Posterior superior alveolar|Mylohyoid branch|Pterygospinous|Sphenomandibular|Stylomandibular|Articular|Lateral temporomandibular|Epicranial|Superficial layer of temporal|Superficial investing|Stylohyoid muscle|Posterior belly)`),
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 2, nv: 3, bone: 5 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Make an upright cut from the side of the forehead down over the cheek to the lower border of the mandible, with a cross-cut at each end: one along the eyebrow towards the nose, one along the jaw towards the chin. Turn the flaps forwards and backwards. The skin of the face is thin and the muscles are fixed into it, so lift it slowly with the knife held flat.' },
    { id: 'expression', title: 'Superficial fascia: the muscles of facial expression', action: 'fat',
      todo: 'Clean away the fat. The muscles of facial expression lie in it and pull on the skin: the rings round the eye (orbicularis oculi) and the mouth (orbicularis oris), and the muscles that pull the corner and the lips of the mouth: zygomaticus major and minor and levator labii superioris upwards, risorius sideways, depressor anguli oris down. Frontalis lifts the eyebrows. Play lights each one in turn.',
      identify: [
        { name: 'Orbital part of orbicularis oculi', say: 'the ring round the eye; closes the eye tight' },
        { name: 'Orbicularis oris muscle', say: 'the ring round the mouth; closes and purses the lips' },
        { name: 'Zygomaticus major muscle', say: 'from the cheekbone to the corner of the mouth: smiling' },
        { name: 'Zygomaticus minor muscle', say: 'beside it, to the upper lip' },
        { name: 'Levator labii superioris', say: 'lifts the upper lip' },
        { name: 'Risorius muscle', say: 'pulls the corner of the mouth sideways' },
        { name: 'Depressor anguli oris', say: 'pulls the corner of the mouth down' },
        { name: 'Frontalis muscle', say: 'lifts the eyebrows and wrinkles the forehead' },
      ] },
    { id: 'vessels', title: 'Vessels of the face', action: 'find',
      todo: 'Find the facial artery where it crosses the lower border of the mandible just in front of masseter (its pulse is felt here), and follow it, twisting, up past the corner of the mouth (giving the labial arteries) towards the inner corner of the eye, where it ends as the angular artery. The facial vein runs a straighter course behind it. In front of the ear find the superficial temporal artery and the transverse facial artery. Play lights each one in turn.',
      identify: [
        { name: 'Facial artery', say: 'across the mandible in front of masseter, then winding up the face' },
        { name: 'Facial vein', say: 'behind the artery, straighter' },
        { name: 'Superior labial artery', say: 'into the upper lip' },
        { name: 'Inferior labial artery', say: 'into the lower lip' },
        { name: 'Angular artery', say: 'the end of the facial artery beside the nose' },
        { name: 'Transverse facial artery', say: 'across the face below the cheekbone' },
        { name: 'Superficial temporal artery', say: 'in front of the ear, up to the scalp' },
        { name: 'Retromandibular vein', say: 'behind the ramus of the mandible, in the parotid gland' },
      ],
      clinical: 'The veins of the face have no valves and join the veins of the orbit, which drain into the cavernous sinus inside the skull. An infection on the face between the nose and the corners of the mouth can therefore spread back into the skull; this area is called the danger area of the face.' },
    { id: 'facial-nerve', title: 'Branches of the facial nerve', action: 'find',
      todo: 'The facial nerve comes out of the skull behind the jaw and passes forward into the parotid gland, which lies in front of the ear and over the back of the ramus. Inside the gland it splits into five branches that come out of its front edge and spread like a hand over the face: temporal, zygomatic, buccal, marginal mandibular and cervical. Find each as it leaves the edge of the gland. Play lights each one in turn.',
      identify: [
        { name: 'Facial nerve (VII)', say: 'the trunk, entering the parotid gland behind the ramus' },
        { name: 'Temporal branches of facial nerve', say: 'up over the cheekbone to frontalis and the upper part of orbicularis oculi' },
        { name: 'Zygomatic branches of facial nerve', say: 'to orbicularis oculi: they close the eye' },
        { name: 'Buccal branches of facial nerve', say: 'to buccinator and the muscles of the upper lip' },
        { name: 'Marginal mandibular branch of facial nerve', say: 'along the lower border of the mandible, to the lower lip' },
        { name: 'Cervical branch of facial nerve', say: 'down into the neck to the platysma' },
      ],
      gaps: ['The parotid gland and its duct (which crosses masseter and pierces buccinator to open opposite the upper second molar) are not in the 3D model yet.'],
      clinical: 'The facial nerve works the muscles of expression only; the skin of the face feels through the trigeminal nerve. In Bell\'s palsy the facial nerve stops working on one side: the forehead cannot wrinkle, the eye does not close and the mouth droops. A tumour of the parotid gland, or surgery on it, can damage the branches; a stroke, which affects the brain above the nerve, usually spares the forehead.' },
    { id: 'masseter', title: 'Masseter and buccinator', action: 'fascia',
      open: ['Masseteric fascia'],
      todo: 'Open the masseteric fascia (Play does this) to show masseter, the thick muscle from the cheekbone (zygomatic arch) to the outer side of the angle and ramus of the mandible; its superficial part runs down and back, its deep part straight down. Clench the teeth and it hardens under the fingers. In front of it, deeper, buccinator forms the wall of the cheek, holding food between the teeth.',
      identify: [
        { name: 'Superficial part of masseter', say: 'from the cheekbone down and back to the angle of the mandible' },
        { name: 'Deep part of masseter', say: 'behind and under it, running straight down' },
        { name: 'Zygomatic bone', say: 'the cheekbone' },
        { name: 'Mandible', say: 'its ramus and angle under masseter' },
        { name: 'Maxilla', say: 'the upper jaw' },
      ],
      gaps: ['Buccinator (the muscle of the cheek) is not in the 3D model yet.'] },
    { id: 'sensory', title: 'Turn aside the lip muscles: the nerves of the skin', action: 'reflect',
      reflect: ['Orbicularis oris muscle', 'Depressor anguli oris', 'Depressor labii inferioris', 'Zygomaticus major muscle', 'Zygomaticus minor muscle', 'Levator labii superioris', 'Risorius muscle', 'Levator anguli oris'],
      todo: 'Lift the muscles round the mouth aside (Play does this). The skin of the face is supplied by the three divisions of the trigeminal nerve, which come out through small holes in the skull in a line above one another: the supra-orbital (ophthalmic, V1) above the eye, the infra-orbital (maxillary, V2) below it, and the mental nerve (mandibular, V3) on the mandible below the premolar teeth. Play lights each one in turn.',
      identify: [
        { name: 'Mental nerve', say: 'out of the mental foramen of the mandible, to the skin of the chin and lower lip (V3)' },
        { name: 'Infra-orbital artery', say: 'out of the infra-orbital foramen below the eye, with the infra-orbital nerve (V2)' },
        { name: 'Buccal nerve', say: 'on buccinator, to the skin and lining of the cheek (V3)' },
        { name: 'Levator anguli oris', say: 'from the maxilla below the infra-orbital foramen, to the corner of the mouth' },
        { name: 'Maxilla', say: 'with the infra-orbital foramen' },
        { name: 'Mandible', say: 'with the mental foramen' },
      ],
      gaps: ['The supra-orbital and supratrochlear nerves and the infra-orbital nerve itself are not separate in the 3D model yet (the infra-orbital artery shows where the nerve comes out).'],
      clinical: 'In trigeminal neuralgia, brief electric-shock pains shoot through the area of one division (most often V2 or V3), set off by touching the face, chewing or brushing the teeth. The three foramina lie on a line drawn down through the pupil, which helps to find them for a nerve block.' },
  ],
};

export const INFRATEMPORAL: DissectRegion = {
  id: 'infratemporal',
  title: 'Scalp, temporal and infratemporal fossae and the jaw joint',
  folder: 'head-neck',
  axis: HEAD_AXIS,
  window: { yBottom: 1.515, yTop: 1.665, half: 38, centre: -62, rMax: 0.125 },
  box: { min: [-0.1, 1.49, -0.08], max: [0.0, 1.7, 0.09] },
  exclude: new RegExp(`${HEAD_DEEP.source}|^(Orbicularis|Zygomaticus|Risorius|Depressor|Levator (anguli|labii|nasolabialis)|Nasalis|Procerus|Mentalis|Corrugator|Frontalis|Upper |Lower |Mental|Superior labial|Inferior labial|Angular|Lingual vein|Stylohyoid muscle|Posterior belly|Occipitalis|Occipital artery|Occipital vein|Posterior auricular|Superficial investing|Facial vein|Facial artery|Submental|Buccinator|Orbital part|Palpebral part|Zygomatic branches|Buccal branches|Marginal mandibular|Cervical branch|Facial nerve)`),
  appears: { skin: 1, fat: 1, super: 2, fascia: 2, muscle: 3, nv: 2, bone: 3 },
  steps: [
    { id: 'skin', title: 'Skin', action: 'cut', identify: [],
      todo: 'The dashed lines are the cuts. Cut upwards from the angle of the mandible, in front of the ear, over the temple to the side of the scalp, with a cross-cut at each end. Turn the flaps forwards and backwards. Over the temple and the scalp the skin is bound tightly to the dense layer under it.' },
    { id: 'scalp', title: 'Superficial fascia: vessels and nerves of the temple', action: 'fat',
      todo: 'Clean the dense fat. The scalp has five layers: Skin, dense Connective tissue (carrying the vessels and nerves), the Aponeurosis (epicranial aponeurosis, joining frontalis to occipitalis), Loose connective tissue, and the Pericranium on the bone. In front of the ear find the superficial temporal artery and veins running up in the dense layer, and the temporal branches of the facial nerve crossing the zygomatic arch. Play lights each one in turn.',
      identify: [
        { name: 'Superficial temporal artery', say: 'up in front of the ear; its pulse is felt here' },
        { name: 'Superficial temporal veins', say: 'with the artery' },
        { name: 'Frontal branch of superficial temporal artery', say: 'forwards across the temple' },
        { name: 'Temporal branches of facial nerve', say: 'crossing the zygomatic arch to frontalis' },
        { name: 'Transverse facial artery', say: 'forwards below the arch' },
      ],
      gaps: ['The auriculotemporal nerve (with the superficial temporal artery) and the parotid gland are not in the 3D model yet.'],
      clinical: 'Because the vessels of the scalp lie in the dense layer, held open by it, cuts of the scalp bleed freely. The loose layer under the aponeurosis is the "danger layer": blood or infection spreads easily through it, and from it veins pass into the skull.' },
    { id: 'temporal', title: 'Temporal fascia: temporalis and masseter', action: 'fascia',
      open: ['Superficial layer of temporal fascia', 'Masseteric fascia', 'Epicranial aponeurosis'],
      todo: 'Open the tough temporal fascia, fixed above to the skull and below to the zygomatic arch, and the masseteric fascia (Play does this). Under them are the two big closing muscles of the jaw: temporalis, fanning out over the side of the skull (the temporal fossa) and running down under the arch to the coronoid process of the mandible, and masseter on the outside of the ramus.',
      identify: [
        { name: 'Temporalis muscle', say: 'fills the temporal fossa; its back fibres pull the jaw back' },
        { name: 'Superficial part of masseter', say: 'from the zygomatic arch to the angle of the mandible' },
        { name: 'Deep part of masseter', say: 'straight down to the ramus' },
        { name: 'Zygomatic bone', say: 'the front part of the zygomatic arch' },
        { name: 'Temporal bone', say: 'with the jaw joint below the arch, in front of the ear' },
      ] },
    { id: 'tmj', title: 'Turn back masseter: the jaw joint', action: 'reflect',
      reflect: ['Superficial part of masseter', 'Deep part of masseter'],
      todo: 'Lift masseter away from the ramus (Play does this). Just in front of the ear find the capsule of the temporomandibular joint between the head of the mandible and the temporal bone. Inside, an articular disc divides it into an upper and a lower joint: in the lower one the head turns (hinge), in the upper one the head and disc glide forwards onto the articular eminence when the mouth opens wide.',
      identify: [
        { name: 'Articular capsule of temporomandibular joint', say: 'the loose capsule in front of the ear' },
        { name: 'Articular disc of temporomandibular joint', say: 'inside the joint, between the head of the mandible and the temporal bone' },
        { name: 'Mandible', say: 'its ramus, now bare; the coronoid process in front, the head behind' },
        { name: 'Temporalis muscle', say: 'its tendon going under the arch to the coronoid process' },
      ],
      clinical: 'When the mouth opens very wide (a yawn, a long dental visit) the head of the mandible can slip forwards over the articular eminence and lock there: the jaw is dislocated and the mouth cannot close. It is put back by pressing the back teeth down and then backwards.' },
    { id: 'infratemporal', title: 'Remove the arch and the ramus: the infratemporal fossa', action: 'clip',
      clip: { match: /^(Mandible|Zygomatic bone)$/, x: -0.038 },
      todo: 'Saw through the ramus of the mandible and take away its outer part, with the front of the zygomatic arch (Play does this; the cut bone is taken away from the outside in; the back of the arch stays, so turn the model to look under it). Under the ramus is the infratemporal fossa. Across it run the two heads of lateral pterygoid, forwards from the joint, and below them medial pterygoid. The maxillary artery winds forwards past lateral pterygoid. Coming down between the pterygoids are the branches of the mandibular nerve: the inferior alveolar nerve going into the mandible with its artery, the lingual nerve in front of it, and the buccal nerve forwards to the cheek. Play lights each one in turn.',
      identify: [
        { name: 'Superior head of lateral pterygoid muscle', say: 'into the disc and capsule of the jaw joint' },
        { name: 'Inferior head of lateral pterygoid muscle', say: 'into the neck of the mandible: it pulls the jaw forwards and opens the mouth' },
        { name: 'Medial pterygoid muscle', say: 'below, down to the inside of the angle: it closes the jaw' },
        { name: 'Maxillary artery', say: 'winding forwards past lateral pterygoid' },
        { name: 'Inferior alveolar nerve', say: 'down into the mandibular foramen, to the lower teeth' },
        { name: 'Inferior alveolar artery', say: 'with the nerve into the mandible' },
        { name: 'Lingual nerve', say: 'in front of the inferior alveolar nerve, forwards to the tongue' },
        { name: 'Buccal nerve', say: 'forwards between the two heads of lateral pterygoid to the cheek' },
      ],
      clinical: 'For a dental block of the lower teeth, local anaesthetic is put next to the inferior alveolar nerve where it enters the mandibular foramen on the inside of the ramus; the lingual nerve lies just in front, so the side of the tongue usually goes numb too.' },
    { id: 'deep', title: 'Turn aside lateral pterygoid: the deep nerves and the middle meningeal artery', action: 'reflect',
      reflect: ['Superior head of lateral pterygoid muscle', 'Inferior head of lateral pterygoid muscle', 'Temporalis muscle'],
      todo: 'Lift the lateral pterygoid forwards (Play does this). Behind it, the mandibular nerve comes down from the foramen ovale and divides into a small front part (to the muscles of chewing, and the buccal nerve) and a large back part (inferior alveolar, lingual and auriculotemporal nerves). The chorda tympani, carrying taste from the front of the tongue, joins the lingual nerve here. The middle meningeal artery goes up from the maxillary artery into the skull through the foramen spinosum. The sphenomandibular ligament runs down to the inside of the ramus.',
      identify: [
        { name: 'Anterior division of mandibular nerve', say: 'small: the nerves of the chewing muscles and the buccal nerve' },
        { name: 'Posterior division of mandibular nerve', say: 'large: the inferior alveolar, lingual and auriculotemporal nerves' },
        { name: 'Chorda tympani', say: 'from the facial nerve, joining the lingual nerve (taste to the front of the tongue)' },
        { name: 'Middle meningeal artery', say: 'up from the maxillary artery into the skull' },
        { name: 'Nerve to mylohyoid muscle', say: 'from the inferior alveolar nerve just before it enters the mandible' },
        { name: 'Sphenomandibular ligament', say: 'from the skull base to the inside of the ramus' },
        { name: 'Medial pterygoid muscle', say: 'with the lingual and inferior alveolar nerves on its outer surface' },
      ],
      clinical: 'Inside the skull the middle meningeal artery runs under the pterion, the thin part of the side of the skull where four bones meet. A blow there can tear the artery and cause bleeding between the skull and the dura (extradural haematoma): typically a short return to normal (a lucid interval) and then rapid loss of consciousness, needing urgent surgery.' },
  ],
};

export const DISSECT_REGIONS: Record<string, DissectRegion> = {
  [CUBITAL_FOSSA.id]: CUBITAL_FOSSA, [PECTORAL_AXILLA.id]: PECTORAL_AXILLA, [SCAPULAR_REGION.id]: SCAPULAR_REGION, [ARM_FRONT.id]: ARM_FRONT, [ARM_BACK.id]: ARM_BACK,
  [FOREARM_FRONT.id]: FOREARM_FRONT, [FOREARM_BACK.id]: FOREARM_BACK, [PALM.id]: PALM, [HAND_BACK.id]: HAND_BACK,
  [SHOULDER_JOINT.id]: SHOULDER_JOINT, [ELBOW_JOINT.id]: ELBOW_JOINT, [WRIST_JOINT.id]: WRIST_JOINT,
  [THIGH_FRONT.id]: THIGH_FRONT, [THIGH_MEDIAL.id]: THIGH_MEDIAL, [GLUTEAL_REGION.id]: GLUTEAL_REGION, [THIGH_BACK.id]: THIGH_BACK, [POPLITEAL_FOSSA.id]: POPLITEAL_FOSSA,
  [LEG_FRONT.id]: LEG_FRONT, [LEG_BACK.id]: LEG_BACK, [FOOT_TOP.id]: FOOT_TOP, [FOOT_SOLE.id]: FOOT_SOLE, [HIP_JOINT.id]: HIP_JOINT, [KNEE_JOINT.id]: KNEE_JOINT, [ANKLE_JOINT.id]: ANKLE_JOINT,
  [BACK_SUPERFICIAL.id]: BACK_SUPERFICIAL, [BACK_DEEP.id]: BACK_DEEP, [BACK_NECK.id]: BACK_NECK, [VERTEBRAL_CANAL.id]: VERTEBRAL_CANAL,
  [NECK_POSTERIOR.id]: NECK_POSTERIOR, [NECK_ANTERIOR.id]: NECK_ANTERIOR, [FACE.id]: FACE, [INFRATEMPORAL.id]: INFRATEMPORAL,
};
