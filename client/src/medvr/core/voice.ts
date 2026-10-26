// Voice suggestions for the 3D lab (Suggest mode): turn what the lecturer just said into ONE suggested change,
// which the lecturer accepts with a tap. Nothing changes on screen by itself.
// Pure functions, so the rules can be tested without a microphone.

import { matchConcept } from './conceptPack';
import { LAYER_KEYS, LAYER_LABELS, type AtlasView, type Concept, type ConceptPack, type LayerKey, type ViewState } from './types';

export type Suggestion =
  | { kind: 'concept'; concept: Concept; layers: Partial<Record<LayerKey, boolean>>; heard: string; text: string }
  | { kind: 'layer'; layer: LayerKey; on: boolean; heard: string; text: string }
  | { kind: 'layers'; patch: Partial<Record<LayerKey, boolean>>; play: boolean; heard: string; text: string }
  | { kind: 'play'; on: boolean; heard: string; text: string }
  // Anatomy atlas: bring structures into focus (and switch to another atlas region first when needed).
  | { kind: 'atlas'; conceptId?: string; view: Partial<AtlasView>; heard: string; text: string };

// "X versus Y", "compare", "the difference between": the lecturer wants a side-by-side view.
const COMPARE = /\b(compar\w*|versus|vs\.?|contrast\w*|difference|differ\w*|side by side|against)\b/i;

/** A comparison concept the phrase asks for: compare words plus one compared subject, or two compared subjects named. */
function compareConcept(pack: ConceptPack, text: string): Concept | undefined {
  const lower = text.toLowerCase();
  const said = (c: Concept | undefined) => !!c && c.triggers.some((t) => lower.includes(t.toLowerCase()));
  for (const c of pack.concepts) {
    if (!c.compares?.length) continue;
    const named = c.compares.map((id) => pack.concepts.find((x) => x.id === id)).filter(said).length;
    const normalWord = /\bnormal\b/i.test(text) ? 1 : 0; // "normal versus hemiplegic": the normal side is often just "normal"
    if (named >= 2 || (COMPARE.test(text) && named + normalWord >= 1)) return c;
  }
  return undefined;
}

// Words that mean the lecturer is talking about the disease state, so the Medicine layer should come on.
const PATHOLOGY = /\b(clot|thromb|block|occlu|sublux|after (a )?stroke|hemipleg|flaccid|ischa?em)/i;
const LAYER_WORDS: Record<LayerKey, RegExp> = {
  anatomy: /\banatom/i,
  physiology: /\bphysiolog/i,
  biochemistry: /\bbiochem|\batp\b/i,
  medicine: /\b(patholog|medicine layer|disease)/i,
  physiotherapy: /\b(physiotherap|forces?|arrows?)\b/i,
};
const OFF = /\b(hide|remove|switch off|turn off|close)\b/i;
const ON = /\b(show|switch on|turn on|look at|add|open)\b/i;

/** The phrase (a few words around the match) to quote back to the lecturer. */
function quote(text: string, re: RegExp) {
  const m = text.match(re);
  if (!m || m.index == null) return text.slice(0, 40);
  const start = Math.max(0, text.lastIndexOf(' ', Math.max(0, m.index - 12)) + 1);
  const end = Math.min(text.length, (text.indexOf(' ', m.index + m[0].length + 12) + 1 || text.length + 1) - 1);
  return text.slice(start, end).trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One suggestion for a finished phrase, or none.
 * Priority: a different concept > a layer switched on/off by name > play/pause movement.
 */
export function suggestFromSpeech(pack: ConceptPack, said: string, state: ViewState | null): Suggestion | undefined {
  const text = said.trim();
  if (text.length < 3) return undefined;
  const current = state ? pack.concepts.find((c) => c.id === state.conceptId) : undefined;

  const lower = text.toLowerCase();
  // Still talking about what is on screen? (its own words, or disease words for a concept with a pathology view)
  const aboutCurrent =
    !!current && (current.triggers.some((t) => lower.includes(t.toLowerCase())) || (PATHOLOGY.test(text) && !!current.layers.medicine));
  const cmp = compareConcept(pack, text);
  const c = cmp ?? matchConcept(pack, text);
  const trig = c ? c.triggers.filter((t) => lower.includes(t.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? c.title : '';
  // While on topic, or within the same subject area, only a specific name (e.g. "middle cerebral artery",
  // not just "stroke") suggests a switch. Asking for a comparison is always specific.
  const specific = !!cmp || trig.length >= 10;
  const sameTheme = !!current && !!c && c.theme === current.theme;
  if (c && c.id !== current?.id && (specific || (!aboutCurrent && !sameTheme))) {
    const pathology = PATHOLOGY.test(text);
    return {
      kind: 'concept',
      concept: c,
      layers: { medicine: pathology && !!c.layers.medicine, physiotherapy: pathology && !!c.layers.physiotherapy },
      heard: cmp ? text.slice(0, 80) : quote(text, new RegExp(escape(trig), 'i')),
      text: `Show "${c.title}"${pathology && c.layers.medicine ? ' with the pathology' : ''}?`,
    };
  }

  if (current && state) {
    // Talking about the disease state within the current concept: suggest switching Medicine on.
    if (PATHOLOGY.test(text) && current.layers.medicine && !state.layers.medicine) {
      return { kind: 'layer', layer: 'medicine', on: true, heard: quote(text, PATHOLOGY), text: 'Switch on Medicine (show the pathology)?' };
    }
    for (const k of LAYER_KEYS) {
      if (!LAYER_WORDS[k].test(text) || !current.layers[k] || k === 'anatomy') continue;
      const wantOff = OFF.test(text);
      const wantOn = ON.test(text) || !wantOff;
      if (wantOff && state.layers[k]) return { kind: 'layer', layer: k, on: false, heard: quote(text, LAYER_WORDS[k]), text: `Switch off ${LAYER_LABELS[k]}?` };
      if (wantOn && !state.layers[k]) return { kind: 'layer', layer: k, on: true, heard: quote(text, LAYER_WORDS[k]), text: `Switch on ${LAYER_LABELS[k]}?` };
    }
    const MOVE = /\b(abduct|lift(s|ing)? the arm|raise(s|d)? the arm|movement|moving)\b/i;
    if (MOVE.test(text) && current.layers.physiology && !state.playing) {
      return { kind: 'play', on: true, heard: quote(text, MOVE), text: 'Play the movement?' };
    }
  }
  return undefined;
}

// ---- The speech interpreter (server, language model) ----
// It reads what the lecturer said in context and answers with one intent; these helpers describe the pack
// to it and turn its answer into a Suggestion, checking every id against the pack (never trusted blindly).

export interface Intent {
  action: 'none' | 'concept' | 'layers' | 'play';
  conceptId: string;
  layersOn: LayerKey[];
  layersOff: LayerKey[];
  play: boolean;
}

/** What the interpreter is told about the pack: views, their words and the layers each has. */
export function describePack(pack: ConceptPack) {
  return pack.concepts.map((c) => ({
    id: c.id,
    title: c.title,
    words: c.triggers,
    compares: c.compares ?? [],
    layers: LAYER_KEYS.filter((k) => c.layers[k]).map((k) => ({ layer: k, shows: c.layers[k]?.caption ?? '' })),
  }));
}

const listLayers = (ks: LayerKey[]) => ks.map((k) => LAYER_LABELS[k]).join(' and ');

export function suggestionFromIntent(pack: ConceptPack, intent: Intent | null | undefined, said: string, state: ViewState | null): Suggestion | undefined {
  if (!intent || intent.action === 'none') return undefined;
  const heard = said.trim().slice(0, 80);
  const valid = (ks: unknown) => (Array.isArray(ks) ? ks.filter((k): k is LayerKey => (LAYER_KEYS as readonly string[]).includes(k as string)) : []);
  const on = valid(intent.layersOn);
  const off = valid(intent.layersOff).filter((k) => k !== 'anatomy' && !on.includes(k));
  if (intent.action === 'concept') {
    const c = pack.concepts.find((x) => x.id === intent.conceptId);
    if (!c) return undefined;
    const ons = on.filter((k) => c.layers[k] && k !== 'anatomy');
    if (c.id === state?.conceptId) {
      // Already showing it: only the layer part of the answer is useful.
      return suggestionFromIntent(pack, { ...intent, action: 'layers' }, said, state);
    }
    const layers: Partial<Record<LayerKey, boolean>> = {};
    for (const k of ons) layers[k] = true;
    for (const k of off) if (c.layers[k]) layers[k] = false;
    const extra = ons.filter((k) => !c.defaultLayers?.[k]);
    return { kind: 'concept', concept: c, layers, heard, text: `Show "${c.title}"${extra.length ? ` with ${listLayers(extra)}` : ''}?` };
  }
  const current = state ? pack.concepts.find((x) => x.id === state.conceptId) : undefined;
  if (!current || !state) return undefined;
  const patch: Partial<Record<LayerKey, boolean>> = {};
  for (const k of on) if (current.layers[k] && !state.layers[k]) patch[k] = true;
  for (const k of off) if (current.layers[k] && state.layers[k]) patch[k] = false;
  const play = (intent.action === 'play' || intent.play) && !!current.layers.physiology && !state.playing;
  if (play && !state.layers.physiology) patch.physiology = true;
  const keys = Object.keys(patch) as LayerKey[];
  if (!keys.length && !play) return undefined;
  const parts: string[] = [];
  const turnOn = keys.filter((k) => patch[k]);
  const turnOff = keys.filter((k) => !patch[k]);
  if (turnOn.length) parts.push(`switch on ${listLayers(turnOn)}`);
  if (turnOff.length) parts.push(`switch off ${listLayers(turnOff)}`);
  if (play) parts.push('play the movement');
  const text = parts.join(', ');
  return { kind: 'layers', patch, play, heard, text: text.charAt(0).toUpperCase() + text.slice(1) + '?' };
}

/** Stops the same suggestion repeating and spaces suggestions out. */
export class SuggestionGate {
  private lastAt = -Infinity;
  private lastKey = '';
  constructor(private minGapMs = 5000, private repeatAfterMs = 60000) {}

  allow(s: Suggestion, now = Date.now()): boolean {
    const key =
      s.kind === 'concept' ? `c:${s.concept.id}` : s.kind === 'layer' ? `l:${s.layer}:${s.on}` : s.kind === 'layers' ? `L:${JSON.stringify(s.patch)}:${s.play}` : s.kind === 'atlas' ? `a:${s.text}` : `p:${s.on}`;
    if (now - this.lastAt < this.minGapMs) return false;
    if (key === this.lastKey && now - this.lastAt < this.repeatAfterMs) return false;
    this.lastAt = now;
    this.lastKey = key;
    return true;
  }
}
