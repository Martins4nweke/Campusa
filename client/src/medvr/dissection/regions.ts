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
  /** The bones whose middle gives the limb's axis at the window. */
  axisBones: string[];
  /** The skin window: from y bottom to y top (m, model space), and how far round the limb from the front (degrees). */
  window: { yBottom: number; yTop: number; half: number };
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

export const DISSECT_REGIONS: Record<string, DissectRegion> = { [CUBITAL_FOSSA.id]: CUBITAL_FOSSA };
