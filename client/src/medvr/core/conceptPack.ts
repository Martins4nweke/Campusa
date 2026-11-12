// Loading and validating concept packs. A pack that fails validation is never shown.

import { LAYER_KEYS, type Concept, type ConceptPack, type EvidenceStatus, type LayerKey } from './types';

export interface ValidationIssue {
  path: string;
  message: string;
}

const STATUSES: EvidenceStatus[] = ['verified', 'reference_supported', 'illustrative', 'blocked'];

export function validatePack(pack: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (!pack || typeof pack !== 'object') return [{ path: '', message: 'Pack is not an object' }];
  const p = pack as ConceptPack;
  if (p.formatVersion !== 1) add('formatVersion', 'Unsupported format version');
  if (!p.id) add('id', 'Missing pack id');
  if (!Array.isArray(p.concepts) || p.concepts.length === 0) add('concepts', 'Pack has no concepts');
  if (!Array.isArray(p.sources)) add('sources', 'Missing sources list');
  const sourceIds = new Set((p.sources ?? []).map((s) => s.id));
  const conceptIds = new Set<string>();

  (p.concepts ?? []).forEach((c: Concept, i) => {
    const at = `concepts[${i}]`;
    if (!c.id) add(at, 'Concept has no id');
    if (conceptIds.has(c.id)) add(at, `Duplicate concept id "${c.id}"`);
    conceptIds.add(c.id);
    if (!STATUSES.includes(c.status)) add(`${at}.status`, `Unknown status "${c.status}"`);
    const layerKeys = Object.keys(c.layers ?? {});
    if (!layerKeys.includes('anatomy')) add(`${at}.layers`, 'Every concept needs an anatomy layer');
    for (const k of layerKeys) {
      if (!(LAYER_KEYS as readonly string[]).includes(k)) add(`${at}.layers.${k}`, 'Unknown layer');
    }
    (c.claims ?? []).forEach((cl, j) => {
      const cat = `${at}.claims[${j}]`;
      if (!STATUSES.includes(cl.status)) add(`${cat}.status`, `Unknown status "${cl.status}"`);
      for (const sid of cl.sourceIds ?? []) {
        if (!sourceIds.has(sid)) add(`${cat}.sourceIds`, `Unknown source "${sid}"`);
      }
      if (cl.status === 'verified' && (!cl.reviewer || !cl.reviewedAt || cl.sourceIds.length === 0)) {
        add(cat, 'A verified claim needs a source, a reviewer and a review date');
      }
    });
    for (const src of [...(c.patterns ?? []), ...(c.avoid ?? [])]) if (!compiled(src)) add(`${at}.patterns`, `Bad pattern "${src}"`);
    for (const pr of c.play?.presets ?? []) if (!compiled(pr.when)) add(`${at}.play.presets`, `Bad pattern "${pr.when}"`);
    if (c.play) {
      if (!c.clinical || !c.clinical.trim()) add(`${at}.clinical`, 'Every playable concept needs a short clinical implication');
      if (c.play.tier !== 'real' && c.play.tier !== 'simplified') add(`${at}.play.tier`, 'Tier must be "real" or "simplified"');
      const ids = new Set<string>();
      for (const ctl of c.play.controls ?? []) {
        if (!/^[a-zA-Z0-9-]{1,24}$/.test(ctl.id) || ids.has(ctl.id)) add(`${at}.play.controls`, `Bad or repeated control id "${ctl.id}"`);
        ids.add(ctl.id);
      }
      (c.play.predict ?? []).forEach((q, j) => {
        if (!(q.answer >= 0 && q.answer < q.options.length)) add(`${at}.play.predict[${j}]`, 'The answer is not one of the options');
      });
    }
    if (c.status === 'verified' && (c.claims ?? []).some((cl) => cl.status !== 'verified')) {
      add(`${at}.status`, 'A concept cannot be verified while any of its claims is not');
    }
  });
  return issues;
}

/** The weakest claim status decides how a concept may be labelled. Unknown counts as illustrative. */
export function effectiveStatus(concept: Concept): EvidenceStatus {
  const order: EvidenceStatus[] = ['blocked', 'illustrative', 'reference_supported', 'verified'];
  let lowest = order.indexOf(concept.status);
  if (lowest < 0) lowest = 1;
  for (const cl of concept.claims) {
    const r = order.indexOf(cl.status);
    lowest = Math.min(lowest, r < 0 ? 1 : r);
  }
  return order[lowest];
}

export function claimsForLayer(concept: Concept, layer: LayerKey) {
  return concept.claims.filter((c) => c.layer === layer);
}

export const STATUS_LABELS: Record<EvidenceStatus, string> = {
  verified: 'Verified',
  reference_supported: 'Reference-supported',
  illustrative: 'Illustrative',
  blocked: 'Blocked',
};

// Stage 74b: typo tolerance. Only used when a sentence matches nothing as typed; the corrected sentence is then tried.
let typoBusy = false;
let typoPack: ConceptPack | undefined;
const TYPO_VOCAB = new WeakMap<ConceptPack, Map<string, string[]>>();
function typoVocab(pack: ConceptPack) {
  let v = TYPO_VOCAB.get(pack);
  if (!v) {
    const words = new Set<string>();
    for (const c of pack.concepts)
      for (const src of [c.title, ...c.triggers]) for (const w of (src.toLowerCase().match(/[a-z]{5,}/g) ?? [])) words.add(w);
    v = new Map<string, string[]>();
    for (const w of words) v.set(w[0], [...(v.get(w[0]) ?? []), w]);
    TYPO_VOCAB.set(pack, v);
  }
  return v;
}
// edit distance with swapped neighbouring letters counted as one change
function typoDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
/** The sentence with each unknown word of 5 or more letters changed to the one known word it is one change away from
 *  (two for words of 8 or more letters; same first letter; no change when two known words are equally near). */
function fixTypos(pack: ConceptPack, text: string) {
  const vocab = typoVocab(pack);
  const known = new Set([...vocab.values()].flat());
  return text.replace(/[A-Za-z]{5,}/g, (word) => {
    const w = word.toLowerCase();
    if (known.has(w)) return word;
    const max = w.length >= 8 ? 2 : 1;
    let best = max + 1;
    let pick: string[] = [];
    for (const k of vocab.get(w[0]) ?? []) {
      const dd = typoDistance(w, k, max);
      if (dd < best) { best = dd; pick = [k]; } else if (dd === best && dd <= max) pick.push(k);
    }
    if (pick.length > 1 && pick.every((k) => k.slice(0, 4) === pick[0].slice(0, 4))) // one word family ("nerve", "nerves"): the nearest length
      pick = [pick.sort((x, y) => Math.abs(x.length - w.length) - Math.abs(y.length - w.length) || x.length - y.length)[0]];
    return pick.length === 1 ? pick[0] : word;
  });
}
const RE_CACHE = new Map<string, RegExp | null>();
function compiled(src: string): RegExp | null {
  if (!RE_CACHE.has(src)) {
    try {
      RE_CACHE.set(src, new RegExp(src, 'i'));
    } catch {
      RE_CACHE.set(src, null);
    }
  }
  return RE_CACHE.get(src) ?? null;
}

/** Match lecturer words (slide text or a voice transcript) to a concept by its trigger phrases and sentence patterns. */
export function matchConcept(pack: ConceptPack, text: string): Concept | undefined {
  return bestMatch(pack, text, true)?.c;
}

/** Only the sentence patterns: a whole sentence that describes what a concept shows (not just a word in it). */
export function matchPattern(pack: ConceptPack, text: string): Concept | undefined {
  return bestMatch(pack, text, false)?.c;
}

/** Stage 79: a trigger matches whole words only ("tens" is not in "extensor", "power" is not in "Powerful"); a plural
 *  ending is allowed on words of five letters or more ("pressure injuries", "levers"). */
const WORD_RE = new Map<string, RegExp>();
function wordRe(k: string) {
  let re = WORD_RE.get(k);
  if (!re) {
    const body = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    // no plural ending on short words: "tens" must not take "Tenses"
    const plural = k.length < 5 ? body : /y$/.test(k) ? `(?:${body}|${body.slice(0, -1)}ies)` : /(s|x|z|ch|sh)$/.test(k) ? `${body}(?:es)?` : `${body}s?`;
    re = new RegExp(`(?<![a-z0-9])${plural}(?![a-z0-9])`, 'i');
    WORD_RE.set(k, re);
  }
  return re;
}

/** Stage 79: true when the sentence opens this concept only through one short, general word (a single word under 9
 *  letters, such as "lying" or "power") and no sentence pattern or longer phrase. Such a sentence opens the atlas
 *  with the structures it names first; the concept only when it names none. */
export function weakMatch(pack: ConceptPack, c: Concept | undefined, text: string): boolean {
  if (!c || !pack.concepts.includes(c)) return false;
  if ((c.patterns ?? []).some((src) => compiled(src)?.test(text))) return false;
  const t = text.toLowerCase();
  const hits = c.triggers.map((x) => x.toLowerCase().trim()).filter((k) => k && wordRe(k).test(t));
  return hits.length > 0 && hits.every((k) => !/[\s-]/.test(k) && k.length < 9);
}

function bestMatch(pack: ConceptPack, text: string, withTriggers: boolean) {
  if (!typoBusy) {
    typoBusy = true;
    typoPack = pack;
    try {
      const direct = bestMatch(pack, text, withTriggers);
      if (direct) return direct;
      const fixed = fixTypos(pack, text);
      return fixed === text ? undefined : bestMatch(pack, fixed, withTriggers);
    } finally { typoBusy = false; }
  }
  const t = text.toLowerCase();
  let best: { c: Concept; score: number } | undefined;
  for (const c of pack.concepts) {
    if ((c.notFor ?? []).some((src) => compiled(src)?.test(text))) continue;
    if (withTriggers)
      for (const trig of c.triggers) {
        const k = trig.toLowerCase();
        if (k && wordRe(k).test(t)) {
          const score = k.length; // longer, more specific phrases win
          if (!best || score > best.score) best = { c, score };
        }
      }
    const skip = (c.avoid ?? []).some((src) => compiled(src)?.test(text));
    for (const src of skip ? [] : c.patterns ?? []) {
      const m = compiled(src)?.exec(text);
      if (m && m[0].length > 0) {
        const score = m[0].length; // the longer the part of the sentence it describes, the better
        if (!best || score > best.score) best = { c, score };
      }
    }
  }
  return best;
}

/** The start values a sentence asks for (see PlaySpec.presets), or undefined when it asks for none. */
export function presetValues(concept: Concept, text: string | undefined) {
  if (text && typoPack && !typoBusy && concept.play?.presets?.length) {
    typoBusy = true;
    try {
      const direct = presetValues(concept, text);
      if (direct) return direct;
      const fixed = fixTypos(typoPack, text);
      return fixed === text ? undefined : presetValues(concept, fixed);
    } finally { typoBusy = false; }
  }
  if (!text || !concept.play?.presets?.length) return undefined;
  const out: Record<string, number | boolean | string> = {};
  let any = false;
  for (const p of concept.play.presets) {
    if (compiled(p.when)?.test(text)) {
      Object.assign(out, p.values);
      any = true;
    }
  }
  return any ? out : undefined;
}

/** One part of a sentence that opens a concept (stage 63a): s and e are offsets in the text; `text` is that part, so
 *  presetValues(concept, text) gives the part's own setting ("four-point gait" opens the four-point pattern). */
export interface Segment {
  s: number;
  e: number;
  text: string;
  concept: Concept;
}

const allOf = (re: RegExp, text: string) => {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const out: [number, number][] = [];
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) {
    if (m[0].length === 0) { g.lastIndex++; continue; }
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
};
const escRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

/** A span that starts or ends inside a hyphenated word grows to take the whole word ("capsular" in "non-capsular"). */
function hyphenJoined(text: string, s: number, e: number): [number, number] {
  let a = s, b = e;
  const LINK = /^(and|or|to|of|the|vs)$/i; // "roll-and-slide" stays two ideas
  if (a > 1 && text[a - 1] === '-' && /[A-Za-z]/.test(text[a - 2])) { let x = a - 1; while (x > 0 && /[A-Za-z]/.test(text[x - 1])) x -= 1; if (!LINK.test(text.slice(x, a - 1))) a = x; }
  if (b < text.length - 1 && text[b] === '-' && /[A-Za-z]/.test(text[b + 1])) { let y = b + 1; while (y < text.length && /[A-Za-z]/.test(text[y])) y += 1; if (!LINK.test(text.slice(b + 1, y))) b = y; }
  return [a, b];
}

/** Split a sentence into the parts that open concepts (not atlas views). A part is a sentence pattern, or a trigger
 *  phrase specific enough to stand alone (two or more words, or a long word), or one of a concept's options (a preset's
 *  words) when that concept is named in the sentence. Longer parts win where parts overlap; an option inside or right
 *  next to its concept's part joins it ("flexor synergy"); parts joined by "and", "or" or a comma stay apart
 *  ("two-point and four-point gait"). Returns the parts in sentence order. */
export function segmentsOf(pack: ConceptPack, text: string): Segment[] {
  type Span = { s: number; e: number; c: Concept; opt: boolean; plain?: boolean };
  const cand: Span[] = [];
  for (const c of pack.concepts) {
    if (c.atlas) continue;
    if ((c.notFor ?? []).some((src) => compiled(src)?.test(text))) continue;
    if ((c.avoid ?? []).some((src) => compiled(src)?.test(text))) continue; // a concept that steps aside gives no part
    for (const trig of c.triggers) {
      const t = trig.trim();
      if (!t || (!/[\s-]/.test(t) && t.length < 9)) continue; // single short words ("gait", "walking") are too general
      // plural forms count ("patterns of restriction" for "pattern of restriction"), and a part never starts or ends inside a hyphenated word ("non-capsular")
      for (const [s, e] of allOf(wordRe(t.toLowerCase()), text)) { const [hs, he] = hyphenJoined(text, s, e); cand.push({ s: hs, e: he, c, opt: false, plain: hs === s && he === e && text.slice(s, e).toLowerCase().replace(/\s+/g, ' ') === t.toLowerCase().replace(/\s+/g, ' ') }); }
    }
    for (const src of c.patterns ?? []) {
      const re = compiled(src);
      if (re) for (const [s, e] of allOf(re, text)) { const [hs, he] = hyphenJoined(text, s, e); cand.push({ s: hs, e: he, c, opt: false, plain: hs === s && he === e }); }
    }
  }
  // the longest parts first; a part may not overlap one already taken
  cand.sort((a, b) => b.e - b.s - (a.e - a.s) || Number(!!b.plain) - Number(!!a.plain) || a.s - b.s); // on a tie, the phrase written exactly as the trigger wins
  const taken: Span[] = [];
  const overlaps = (x: Span, y: Span) => x.s < y.e && y.s < x.e;
  for (const x of cand) if (!taken.some((y) => overlaps(x, y))) taken.push(x);
  // options of the concepts named here; an option phrase two concepts share goes to the one named nearest to it
  const named = [...new Set(taken.map((x) => x.c))];
  const opts = new Map<string, Span[]>();
  for (const c of named) {
    for (const p of c.play?.presets ?? []) {
      const re = compiled(p.when);
      if (!re) continue;
      for (const [s, e] of allOf(re, text)) {
        const key = `${s}:${e}`;
        opts.set(key, [...(opts.get(key) ?? []), { s, e, c, opt: true }]);
      }
    }
  }
  const gap = (o: Span, c: Concept) => Math.min(...taken.filter((y) => y.c === c && !y.opt).map((y) => (o.e <= y.s ? y.s - o.e : o.s >= y.e ? o.s - y.e : 0)));
  for (const list of [...opts.values()].sort((a, b) => b[0].e - b[0].s - (a[0].e - a[0].s))) {
    const o = list.reduce((b, x) => (gap(x, x.c) < gap(b, b.c) ? x : b), list[0]);
    if (taken.some((y) => overlaps(o, y))) continue; // inside a part already (its own concept's, or another's)
    taken.push(o);
  }
  taken.sort((a, b) => a.s - b.s);
  // join a concept's neighbouring parts when only spaces or hyphens lie between them
  const out: Span[] = [];
  for (const x of taken) {
    const last = out[out.length - 1];
    if (last && last.c === x.c && /^[\s\-–/]*$/.test(text.slice(last.e, x.s))) last.e = Math.max(last.e, x.e);
    else out.push({ ...x });
  }
  // a lone option word with nothing of its concept beside it, when its concept is named elsewhere, stays a part
  return out.map((x) => ({ s: x.s, e: x.e, text: text.slice(x.s, x.e), concept: x.c }));
}

/** The parts of a note sentence and whether it needs splitting. A sentence is split ("multi") when its parts open
 *  different concepts, or the same concept with different settings ("two-point and four-point gait"). Each part's
 *  start values are the whole sentence's, overridden by the part's own words. */
/** The words of a sentence that name a concept: every trigger and pattern of the concept found in the sentence (short ones too),
 *  longest first, none inside another. Used to underline just those words, not the whole sentence. */
export function matchedPhrases(concept: Concept, sentence: string): string[] {
  const found: Array<[number, number]> = [];
  for (const trig of concept.triggers) {
    const t = trig.trim();
    if (t) for (const [s, e] of allOf(wordRe(t.toLowerCase()), sentence)) found.push(hyphenJoined(sentence, s, e));
  }
  for (const src of concept.patterns ?? []) {
    const re = compiled(src);
    if (re) for (const [s, e] of allOf(re, sentence)) found.push(hyphenJoined(sentence, s, e));
  }
  found.sort((x, y) => y[1] - y[0] - (x[1] - x[0]) || x[0] - y[0]);
  const kept: Array<[number, number]> = [];
  for (const f of found) if (f[1] - f[0] <= 80 && !kept.some((k) => f[0] < k[1] && k[0] < f[1])) kept.push(f);
  // A misspelt word ("brachail plexus", "suprspinatus"): the words one or two letters away from one of this concept's own words.
  if (!kept.length) {
    const mine = new Set<string>();
    for (const src of [concept.title, ...concept.triggers]) for (const w of (src.toLowerCase().match(/[a-z]{5,}/g) ?? [])) mine.add(w);
    for (const m of sentence.matchAll(/[A-Za-z]{5,}/g)) {
      const w = m[0].toLowerCase();
      if (mine.has(w)) continue;
      const max = w.length >= 8 ? 2 : 1;
      if ([...mine].some((k) => k[0] === w[0] && typoDistance(w, k, max) <= max)) kept.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    }
  }
  return kept.sort((x, y) => x[0] - y[0]).map(([s, e]) => sentence.slice(s, e));
}

export function noteParts(pack: ConceptPack, sentence: string) {
  const segs = segmentsOf(pack, sentence);
  const own = segs.map((g) => presetValues(g.concept, g.text) ?? {});
  const clashes = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).some((k) => k in b && a[k] !== b[k]);
  // parts whose own setting is contested by another part of the same concept ("torn ACL" and "torn PCL")
  const contested = new Set<number>();
  segs.forEach((g, i) => segs.forEach((h, j) => { if (i !== j && g.concept === h.concept && clashes(own[i], own[j])) contested.add(i); }));
  const parts = segs.map((g, i) => {
    let base = sentence;
    segs.forEach((h, j) => {
      if (j !== i && (h.concept !== g.concept || contested.has(j))) base = base.slice(0, h.s) + ' '.repeat(h.e - h.s) + base.slice(h.e);
    });
    return { ...g, values: { ...(presetValues(g.concept, base) ?? {}), ...own[i] } };
  });
  const concepts = new Set(segs.map((g) => g.concept.id));
  let clash = false;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) if (segs[i].concept === segs[j].concept && clashes(own[i], own[j])) clash = true;
  return { parts, multi: segs.length >= 2 && (concepts.size > 1 || clash) };
}

// ---- Licence eligibility (corrected filter from the blueprint) ----

const ALLOW = new Set(['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0', 'PUBLIC-DOMAIN', 'OWNED']);
const REVIEW = new Set(['CC-BY-SA-2.1-JP', 'CC-BY-SA-3.0', 'CC-BY-SA-4.0', 'STORE-STANDARD', 'CUSTOMER-SUPPLIED']);

export type LicenceDecision = { status: 'allowed' | 'needs_review' | 'blocked'; reason: string };

/** Decide from a canonical licence id; each source adapter maps its own licence field first. */
export function licenceDecision(canonicalId: string | undefined | null): LicenceDecision {
  if (!canonicalId) return { status: 'blocked', reason: 'No licence recorded' };
  const id = canonicalId.trim().toUpperCase();
  if (ALLOW.has(id)) return { status: 'allowed', reason: `${id} permits commercial use and modification` };
  if (REVIEW.has(id)) return { status: 'needs_review', reason: `${id} has share-alike or store terms` };
  return { status: 'blocked', reason: `${id} is not on the allow or review list` };
}
