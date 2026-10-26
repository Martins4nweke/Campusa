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

const STRUCTURE_GROUPS: Record<string, RegExp> = {
  'brachial plexus': /(roots|trunk|division|cord) of brachial plexus|^(anterior|posterior) division of .* trunk of brachial plexus/i,
};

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

function findStructures(text: string, index: AtlasIndex): AtlasStructure[] {
  const raw = ' ' + norm(text) + ' ';
  const out: AtlasStructure[] = [];
  const taken: string[] = [];
  for (const [alias, name] of Object.entries(STRUCTURE_ALIASES)) {
    if (raw.includes(' ' + alias + ' ')) {
      const s = index.structures.find((x) => x.name === name);
      if (s) out.push(s);
    }
  }
  // Groups the model stores as parts: "brachial plexus" = its roots, trunks, divisions and cords.
  for (const [group, re] of Object.entries(STRUCTURE_GROUPS)) {
    if (raw.includes(' ' + group + ' ')) for (const s of index.structures) if (re.test(s.name) && !out.includes(s)) out.push(s);
  }
  // Whole names first, longest first, so "deep branch of radial nerve" wins over "radial nerve".
  const named = index.structures
    .filter((s) => s.system !== 'attach')
    .map((s) => ({ s, n: norm(s.name.replace(/ \((left|right)\)$/, '')) }))
    .filter((x) => x.n.length >= 5)
    .sort((a, b) => b.n.length - a.n.length);
  for (const { s, n } of named) {
    if (raw.includes(' ' + n + ' ') && !taken.some((t) => t.includes(n))) {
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
  for (const s of found.slice(0, 14)) {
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
  if (/ brachial plexus /.test(' ' + t + ' ') && found.length > 3) {
    return { view: { systems, focus, trace, attach: [], caption: 'Brachial plexus (C5–T1): roots, trunks, divisions and cords' }, understood: 'the brachial plexus' };
  }
  return { view: { systems, focus, trace, attach: [], caption: lines.join(' · ').slice(0, 200) }, understood: found.map((s) => s.name).join(', ') };
}
