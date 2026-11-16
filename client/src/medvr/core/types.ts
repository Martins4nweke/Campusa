// Ossevia core types. This file defines the concept-pack format, the five layers,
// evidence records and the live view state. Nothing here depends on Varsitor.

export const LAYER_KEYS = ['anatomy', 'physiology', 'biochemistry', 'medicine', 'physiotherapy'] as const;
export type LayerKey = (typeof LAYER_KEYS)[number];

export const LAYER_LABELS: Record<LayerKey, string> = {
  anatomy: 'Anatomy',
  physiology: 'Physiology',
  biochemistry: 'Biochemistry',
  medicine: 'Medicine',
  physiotherapy: 'Physiotherapy',
};

/** How far a concept or claim may be trusted. Fails closed: anything unknown is 'illustrative'. */
export type EvidenceStatus = 'verified' | 'reference_supported' | 'illustrative' | 'blocked';

export type Vec3 = [number, number, number];

/** A 3D asset: either a GLB file (URL or storage path) or a procedural builder registered by key. */
export type AssetRef =
  | { kind: 'glb'; url: string; licenceId: string; attribution?: string }
  | { kind: 'procedural'; key: string; params?: Record<string, number | string | boolean> };

/** Layer 5 overlays are drawn by code from numbers, so one overlay works on any joint. */
export interface OverlaySpec {
  id: string;
  /** force: a push or pull (newtons) · movement: where a part moves · torque: a turning effect · marker: a labelled point */
  kind: 'force' | 'movement' | 'torque' | 'marker';
  label: string;
  origin: Vec3;
  /** Direction for forces; rotation axis for torques. Need not be normalised. */
  direction: Vec3;
  /** Newtons for forces, newton-metres for torques. Sets arrow length (see overlays.ts). */
  magnitude?: number;
  color?: string;
  /** Only show when the pathology (medicine layer) is on, or only when it is off. */
  when?: 'always' | 'pathology' | 'normal';
  /** Draw the arrow faded and dashed: a force that is missing (e.g. lost muscle support). */
  ghost?: boolean;
  /** Arrow length in metres; overrides the length worked out from the magnitude. */
  length?: number;
}

export interface LayerSpec {
  /** Optional: a Layer 5 overlay-only layer needs no models. */
  assets?: AssetRef[];
  /** Mesh names to highlight in this layer. */
  highlights?: string[];
  opacity?: number;
  /** Named animation provided by a procedural builder (physiology layer). */
  animation?: string;
  overlays?: OverlaySpec[];
  /** Short caption shown when this layer is active. */
  caption?: string;
}

export interface Source {
  id: string;
  /** Full citation, APA style. */
  citation: string;
  doi?: string;
  url?: string;
  /** Where in the source the claim comes from, e.g. "p. 560, Table 2". */
  locator?: string;
}

export interface Claim {
  id: string;
  layer: LayerKey;
  text: string;
  sourceIds: string[];
  status: EvidenceStatus;
  reviewer?: string;
  reviewedAt?: string; // ISO date
}

export interface Concept {
  id: string;
  title: string;
  theme: string;
  /** Words or phrases a lecturer might say; used for slide/voice triggering. */
  triggers: string[];
  status: EvidenceStatus;
  layers: Partial<Record<LayerKey, LayerSpec>>;
  camera?: { position: Vec3; target: Vec3 };
  /** Layers switched on when the concept is first shown (anatomy is always on). */
  defaultLayers?: Partial<Record<LayerKey, boolean>>;
  /** Physiology P2: other shelves (themes) that also list this concept, as a link, so a topic built once is not repeated
   *  (e.g. the Kinesiology length-tension concept also appears on "Physiology · Nerve and muscle"). */
  alsoOn?: string[];
  /** For a side-by-side view: the ids of the concepts it compares (helps voice pick it for "X versus Y"). */
  compares?: string[];
  /** An anatomy atlas view: a body region of the whole-body atlas, with systems that can be switched on. */
  atlas?: AtlasSpec;
  /** A playable concept: controls the class can change, live numbers, predict-then-reveal, model tier. */
  play?: PlaySpec;
  /** Sentence patterns (regular expressions, case-insensitive) that also open this concept, besides the exact trigger phrases:
   *  "the humeral head rolls upward and slides downward" has no trigger phrase in it, but a pattern can catch it. */
  patterns?: string[];
  /** If any of these (regular expressions) matches the sentence, the patterns above are skipped: another concept owns that wording
   *  (a mobilisation technique, or the ankle). The trigger phrases still work. */
  avoid?: string[];
  /** If any of these (regular expressions) matches, this concept is not chosen at all, trigger phrases included: its
   *  demonstration uses one joint and the sentence is about another (e.g. end-feels on the knee, a sentence about the
   *  shoulder). */
  notFor?: string[];
  /** A short clinical implication (one or two sentences), shown in the note beside the 3D view as "In the clinic".
   *  Every playable concept carries one (agreed 5 Nov 2026). */
  clinical?: string;
  claims: Claim[];
}

// ---- Playable concepts (biomechanics and kinesiology) ----

/** How close the model is to a real body: real bones with fitted joint surfaces, or a simplified drawing. */
export type ModelTier = 'real' | 'simplified';
export type PlayValue = number | boolean | string;
export type PlayValues = Record<string, PlayValue>;

export interface PlayControl {
  /** Key in ViewState.play (letters, digits and dashes). */
  id: string;
  label: string;
  kind: 'slider' | 'toggle' | 'choice';
  default: PlayValue;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  /** One short line shown under the control. */
  help?: string;
  /** Stage 63b: this control changes the numbers only, not the 3D model (said under the control). */
  numbersOnly?: boolean;
  /** Stage 63b: this control only acts with another setting, e.g. "With the first law" (said under the control). */
  needs?: string;
  /** Stage 83: show this control only while another control has this value (e.g. the layer switches in Free mode). */
  showWhen?: { control: string; value: string };
  /** Slider range for some choices only, e.g. { abduction: [-20, 120] }: the range follows another control. */
  rangeBy?: { control: string; ranges: Record<string, [number, number]> };
}

export interface PredictSpec {
  question: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Why, shown at the reveal. */
  explain: string;
  /** Control values set at the reveal (the model moves there), e.g. { angle: 90 }. */
  reveal?: PlayValues;
  /** Control values set when the question is asked (e.g. back to the start). */
  setup?: PlayValues;
}

export interface PlaySpec {
  tier: ModelTier;
  /** What the label means here, e.g. "Z-Anatomy bones; head and socket fitted as spheres". */
  tierNote: string;
  controls: PlayControl[];
  /** Stage D10: Play starts by itself when a control is changed to one of these values (choosing Free mode in a
   *  dissection peels the layers without pressing Play). */
  autoPlay?: { control: string; value: string }[];
  predict?: PredictSpec[];
  /** Start values chosen by the words of the sentence that opened the concept, e.g. "open-chain" starts with the tibia moving.
   *  Every preset whose pattern matches is applied, in order (a later one wins). */
  presets?: { when: string; values: PlayValues }[];
}

/** One live number beside the model. */
export interface Readout {
  label: string;
  value: string;
  tone?: 'ok' | 'warn' | 'bad';
  /** A small graph drawn under the number (e.g. resistance against angle), with the current point marked. */
  curve?: ReadoutCurve;
  /** A short horizontal bar under the number (share 0..1 of the full width), e.g. two torques compared. */
  bar?: { share: number; color: string };
}

export interface ReadoutCurve {
  /** Read aloud by screen readers. */
  title: string;
  x: string;
  y: string;
  xMin: number;
  xMax: number;
  yMin?: number;
  yMax: number;
  series: { label: string; color: string; points: [number, number][]; dashed?: boolean }[];
  /** The current point. */
  at?: [number, number];
  /** Short vertical marks, e.g. where the end of range is. */
  marks?: { x: number; label: string }[];
}

export interface ConceptPack {
  formatVersion: 1;
  id: string;
  title: string;
  version: string;
  concepts: Concept[];
  sources: Source[];
  /** Credits for models and media, shown wherever the pack is displayed (required by CC BY licences). */
  /** Who made the models and under which licence; url = the source, licenceUrl = the licence text. */
  credits?: { text: string; licence: string; url?: string; licenceUrl?: string }[];
}

/** Everything a student's screen needs to mirror the lecturer. Kept small on purpose. */
export interface ViewState {
  conceptId: string;
  layers: Record<LayerKey, boolean>;
  /** Anatomy layer opacity, 0.15 to 1. */
  opacity: number;
  /** Physiology animation playing. The medicine layer switch is the pathology switch. */
  playing: boolean;
  /** Seconds into the movement: where a paused movement stopped, or where playing started from. Missing means the start. */
  playT?: number;
  /** Arrow labels shown (in the side margins). Missing means shown. */
  labels?: boolean;
  /** Slides or whiteboard shown beside the model (left) for everyone. Missing means 3D only. */
  side?: boolean;
  /** With the slides or note beside the model: how much of the width the note takes, in per cent (30 to 78). Missing means 50. */
  split?: number;
  /** A lecture document shown in the left pane (PDF page, picture, or a scrolled notes page). */
  doc?: { id: string; page: number; scroll?: number; zoom?: number; fit?: 'page' | 'width' };
  /** Atlas views only: which systems are on, what is in focus, how labels are shown. */
  atlas?: AtlasView;
  /** Playable concepts: the control values (missing keys use the concept's defaults). */
  play?: PlayValues;
  /** Predict-then-reveal: which question is open (index into play.predict) and whether its answer is shown. */
  predict?: { i: number; revealed: boolean };
  camera: { position: Vec3; target: Vec3 };
}

/** The control values of a playable concept: its defaults, overridden by the shared view state. */
export function playValues(concept: Concept | undefined, state: Pick<ViewState, 'play'> | undefined): PlayValues {
  const out: PlayValues = {};
  for (const c of concept?.play?.controls ?? []) out[c.id] = c.default;
  for (const [k, v] of Object.entries(state?.play ?? {})) if (k in out) out[k] = v;
  return out;
}

export function defaultLayers(): Record<LayerKey, boolean> {
  return { anatomy: true, physiology: false, biochemistry: false, medicine: false, physiotherapy: false };
}

// ---- Anatomy atlas ----

export const ATLAS_SYSTEMS = ['bone', 'muscle', 'organ', 'ligament', 'fascia', 'nerve', 'artery', 'vein', 'skin', 'dermatome', 'cutaneous'] as const;
export type AtlasSystem = (typeof ATLAS_SYSTEMS)[number];
export const ATLAS_SYSTEM_LABELS: Record<AtlasSystem, string> = {
  bone: 'Bones',
  muscle: 'Muscles',
  organ: 'Organs',
  ligament: 'Joints & ligaments',
  fascia: 'Fascia',
  nerve: 'Nerves',
  artery: 'Arteries',
  vein: 'Veins',
  skin: 'Skin',
  dermatome: 'Dermatomes',
  cutaneous: 'Skin nerves',
};

export interface AtlasSpec {
  /** Region folder under the atlas base URL, e.g. "upper-limb". */
  region: string;
  /** Base URL of the atlas files, e.g. "/medvr/atlas". */
  base: string;
  /** Systems switched on when the view opens. */
  systems: AtlasSystem[];
  /** Names for the system buttons when a region uses them differently (the brain: cortex, deep structures...). */
  systemLabels?: Partial<Record<AtlasSystem, string>>;
  /** Colour key shown beside the model: [colour, meaning]. */
  legend?: [string, string][];
  /** Offer "Peel outer muscles" and "Both sides" (limbs and back). */
  limbControls?: boolean;
  /** The region has organs (heart, lungs...): show the Organs button. */
  organs?: boolean;
  /** Show the Skin and Dermatomes buttons (the region has the skin outline and dermatome map). */
  skin?: boolean;
}

export type AtlasLabelMode = 'off' | 'key' | 'all';

/** The shared atlas view. Focus names are structure names from the region's index. */
export interface AtlasView {
  systems: AtlasSystem[];
  /** Hide the superficial muscles to show the deep ones. */
  peel?: boolean;
  /** Limbs: show the left side too (a mirror image of the right). */
  both?: boolean;
  labels?: AtlasLabelMode;
  /** Structures in focus (everything else fades back). */
  focus?: string[];
  /** Courses traced with a moving pulse (nerves or vessels, from trunk to branch). */
  trace?: string[];
  /** Muscles whose origin (red) and insertion (blue) areas are shown on the bones. */
  attach?: string[];
  /** A short line explaining the focus, e.g. "Deltoid: axillary nerve (C5–C6)". */
  caption?: string;
  /** Muscle whose actions play while the view is playing (an id from atlasFacts, e.g. "biceps"). */
  action?: string;
  /** Bony landmarks pointed out with a marker and a name (names from the region's index). */
  landmarks?: string[];
  /** The muscle card open for everyone (a muscle-fact id), after the lecturer taps a muscle. */
  card?: string;
  /** A root level being examined ("test C6"): its myotome movement can be played. */
  exam?: string;
  /** A clinical lesion shown (id from atlasLesions): its card is open for everyone. */
  lesion?: string;
  /** Paralysed or weak muscles (greyed). */
  weak?: string[];
  /** Skin that loses sensation (tinted red). */
  numb?: string[];
  /** The landmark marking the lesion site (shown red). */
  lesionSite?: string;
}
