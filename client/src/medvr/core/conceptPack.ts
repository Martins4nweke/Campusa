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

function bestMatch(pack: ConceptPack, text: string, withTriggers: boolean) {
  const t = text.toLowerCase();
  let best: { c: Concept; score: number } | undefined;
  for (const c of pack.concepts) {
    if ((c.notFor ?? []).some((src) => compiled(src)?.test(text))) continue;
    if (withTriggers)
      for (const trig of c.triggers) {
        const k = trig.toLowerCase();
        if (k && t.includes(k)) {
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
