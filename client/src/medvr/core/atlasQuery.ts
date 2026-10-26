// Turns what the lecturer says or types ("nerve to deltoid", "nerve, deltoid", "blood supply of biceps",
// "origin and insertion of supraspinatus", "course of the median nerve") into an atlas view:
// what to bring into focus, which courses to trace, which attachments to show, and a one-line caption.
// Pure and synchronous, so it can be tested and runs instantly in the browser.

import { COURSE_PARENTS, MUSCLE_FACTS, type MuscleFact } from './atlasFacts';
import type { AtlasSystem, AtlasView } from './types';

export interface AtlasStructure {
  name: string;
  system: AtlasSystem | 'attach';
  depth?: 'superficial' | 'deep';
  /** The trunk this branch comes from (nerves and vessels). */
  parent?: string;
}

export interface AtlasIndex {
  region: string;
  structures: AtlasStructure[];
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
};
const STRUCTURE_ALIASES: Record<string, string> = {
  acl: 'Anterior cruciate ligament',
  pcl: 'Posterior cruciate ligament',
  mcl: 'Tibial collateral ligament',
  lcl: 'Fibular collateral ligament',
  itb: 'Iliotibial tract',
  'it band': 'Iliotibial tract',
  'achilles tendon': 'Calcaneal tendon',
  achilles: 'Calcaneal tendon',
};

// Single words too general to name a muscle on their own.
const GENERIC = new Set(['minor', 'major', 'longus', 'brevis', 'superficial', 'deep', 'long', 'short', 'lateral', 'medial', 'anterior', 'posterior', 'superior', 'inferior', 'muscles', 'interossei', 'lumbricals', 'extensors', 'flexors']);

/** Things taught as one but stored as several parts, and everyday names for brain areas. */
const STRUCTURE_GROUPS: { say: string[]; match: RegExp; caption: string; look?: [number, number, number] }[] = [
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
  { say: ['ventricles', 'ventricular system'], match: /^(lateral ventricle|third ventricle|fourth ventricle|aqueduct of midbrain)/i, caption: 'Ventricular system: lateral, third and fourth ventricles and the cerebral aqueduct' },
  { say: ['cerebellum'], match: /cerebell|vermis|quadrangular lobule|semilunar lobule|biventral|gracile lobule|flocculus|culmen|declive|folium|tuber of|pyramis|uvula|nodule|central lobule/i, caption: 'Cerebellum: hemispheres, vermis and peduncles' },
  { say: ['brainstem', 'brain stem'], match: /^(midbrain|pons|medulla oblongata)/i, caption: 'Brainstem: midbrain, pons and medulla oblongata' },
  { say: ['cranial nerves'], match: /\((i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\)/i, caption: 'Cranial nerves I–XII' },
  { say: ['motor cortex', 'primary motor cortex', 'motor area'], match: /^precentral gyrus/i, caption: 'Primary motor cortex: precentral gyrus' },
  { say: ['sensory cortex', 'somatosensory cortex', 'primary sensory cortex'], match: /^postcentral gyrus/i, caption: 'Primary somatosensory cortex: postcentral gyrus' },
  { say: ['broca', 'brocas area', 'broca area'], match: /^(triangular|opercular) part of inferior frontal gyrus/i, caption: "Broca's area: triangular and opercular parts of the inferior frontal gyrus (usually the left)" },
  { say: ['wernicke', 'wernickes area', 'wernicke area'], match: /^(superior temporal gyrus|temporal plane)/i, caption: "Wernicke's area: posterior superior temporal gyrus (usually the left)" },
  { say: ['visual cortex', 'primary visual cortex'], match: /^(cuneus|lingual gyrus|occipital pole)/i, caption: 'Visual cortex: around the calcarine sulcus (cuneus and lingual gyrus) and the occipital pole' },
  { say: ['auditory cortex', 'primary auditory cortex'], match: /^transverse temporal gyri/i, caption: 'Primary auditory cortex: transverse temporal gyri (Heschl)' },
  { say: ['limbic system'], match: /^(hippocampus|amygdaloid body|fornix|mamillary body|cingulate gyrus|medial occipitotemporal gyrus)/i, caption: 'Limbic system: hippocampus, amygdala, fornix, mamillary bodies and cingulate gyrus' },
];

/** Speech keys for each muscle fact, worked out from its label: "Biceps brachii" -> "biceps brachii". */
function factKeys(f: MuscleFact): string[] {
  const keys = new Set<string>();
  const label = f.label.replace(/\(.*?\)/g, ' ');
  for (const part of label.split(/,| and /)) {
    const k = core(part);
    if (k.length >= 4 && !GENERIC.has(k)) keys.add(k);
  }
  const inner = f.label.match(/\((.*?)\)/);
  if (inner) for (const part of inner[1].split(/,| and /)) if (core(part).length >= 4 && !GENERIC.has(core(part))) keys.add(core(part));
  return [...keys];
}

const FACT_KEYS = MUSCLE_FACTS.map((f) => ({ f, keys: factKeys(f) }));

function findFacts(text: string, region: string): MuscleFact[] {
  const t = ' ' + core(text) + ' ';
  const raw = ' ' + norm(text) + ' ';
  const hits: { f: MuscleFact; len: number }[] = [];
  for (const [alias, ids] of Object.entries(ALIASES)) {
    if (raw.includes(' ' + alias + ' ')) for (const id of ids) {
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

function groupsIn(text: string) {
  const raw = ' ' + norm(text) + ' ';
  return STRUCTURE_GROUPS.filter((g) => g.say.some((w) => raw.includes(' ' + w + ' ')));
}

function findStructures(text: string, index: AtlasIndex): AtlasStructure[] {
  const raw = ' ' + norm(text) + ' ';
  const out: AtlasStructure[] = [];
  const taken: string[] = [];
  for (const [alias, name] of Object.entries(STRUCTURE_ALIASES)) {
    if (raw.includes(' ' + alias + ' ')) {
      for (const x of index.structures) if (x.name.replace(/ \((left|right)\)$/, '') === name && !out.includes(x)) out.push(x);
    }
  }
  // Groups the model stores as parts: "brachial plexus" = its roots, trunks, divisions and cords.
  for (const g of groupsIn(text)) for (const s of index.structures) if (g.match.test(s.name.replace(/ \((left|right)\)$/, '')) && !out.includes(s)) out.push(s);
  // Whole names first, longest first, so "deep branch of radial nerve" wins over "radial nerve".
  const named = index.structures
    .filter((s) => s.system !== 'attach')
    .map((s) => ({ s, n: norm(s.name.replace(/ \((left|right)\)$/, '')) }))
    .filter((x) => x.n.length >= 5)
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

const exists = (index: AtlasIndex, names: string[]) => names.filter((n) => index.structures.some((s) => s.name === n));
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
export function factFor(muscle: string, region: string): MuscleFact | undefined {
  const n = muscle.replace(/ \((left|right)\)$/, '');
  return MUSCLE_FACTS.find((f) => f.region === region && f.match.test(n)) ?? MUSCLE_FACTS.find((f) => f.match.test(n));
}

/** Muscles a nerve supplies directly (for "axillary nerve" on its own). */
function suppliedBy(nerve: string, index: AtlasIndex): MuscleFact[] {
  return MUSCLE_FACTS.filter((f) => f.region === index.region && f.nerves.includes(nerve));
}

export function answerAtlas(text: string, index: AtlasIndex): AtlasAnswer | undefined {
  const t = norm(text);
  if (t.length < 3) return undefined;
  const wantsBlood = BLOOD_WORDS.test(t);
  const wantsVein = VEIN_WORDS.test(t);
  const wantsNerve = NERVE_WORDS.test(t) && !(wantsBlood && !/\bnerve|innervat/.test(t));
  const wantsAttach = ATTACH_WORDS.test(t);
  const wantsCourse = COURSE_WORDS.test(t);

  const facts = findFacts(text, index.region);
  if (facts.length) {
    const here = facts.filter((f) => f.region === index.region);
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
        lines.push(`${f.label}: ${f.nerveText} (${f.roots})`);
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
    };
  }

  const found = findStructures(text, index);
  if (!found.length) return undefined;
  let focus: string[] = [];
  let trace: string[] = [];
  const lines: string[] = [];
  for (const s of found.slice(0, 40)) {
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
  trace = uniq(trace);
  focus = uniq([...focus, ...trace]);
  const systems = uniq<AtlasSystem>(['bone', ...systemsOf(index, focus)]);
  const groups = groupsIn(text).filter((g) => index.structures.some((s) => g.match.test(s.name.replace(/ \((left|right)\)$/, ''))));
  if (groups.length) {
    return {
      view: { systems, focus, trace, attach: [], caption: groups.map((g) => g.caption).join(' · ').slice(0, 200) },
      understood: groups.map((g) => g.say[0]).join(', '),
      look: groups.find((g) => g.look)?.look,
    };
  }
  return { view: { systems, focus, trace, attach: [], caption: lines.join(' · ').slice(0, 200) }, understood: found.map((s) => s.name).join(', ') };
}
