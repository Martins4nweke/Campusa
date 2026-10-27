// MedVR core types. This file defines the concept-pack format, the five layers,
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
  /** For a side-by-side view: the ids of the concepts it compares (helps voice pick it for "X versus Y"). */
  compares?: string[];
  /** An anatomy atlas view: a body region of the whole-body atlas, with systems that can be switched on. */
  atlas?: AtlasSpec;
  claims: Claim[];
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
  camera: { position: Vec3; target: Vec3 };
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
