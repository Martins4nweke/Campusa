// Physiology P0 (foundation): the Physiology group's first two concepts. Benchmark: Guyton and Hall, Textbook of Medical
// Physiology, 12th ed. (2011), cited by chapter for facts and normal values only. All wording, questions and drawings are
// Ossevia's own; nothing is copied from the book (owner's copyright rule, 16 Nov 2026). Open cross-check: OpenStax
// Anatomy and Physiology 2e (cited by name only; its text is not used).
import type { Concept, PlayControl, PlaySpec } from '../core/types';
import { addPhysiologyP1 } from './physiologyP1'; // physiology P1
import { addPhysiologyP2 } from './physiologyP2'; // physiology P2
import { addPhysiologyP3 } from './physiologyP3'; // physiology P3
import { addPhysiologyP4 } from './physiologyP4'; // physiology P4
import { addPhysiologyP5 } from './physiologyP5'; // physiology P5
import { addPhysiologyP6 } from './physiologyP6'; // physiology P6
import { addPhysiologyP7 } from './physiologyP7'; // physiology P7

export type Cam = { position: [number, number, number]; target: [number, number, number] };
type Claim = { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' };
export type Helpers = {
  pack: { concepts: Concept[]; sources: { id: string; citation: string }[] };
  custom: (id: string, title: string, theme: string, triggers: string[], key: string, params: Record<string, string | number | boolean>, cam: Cam, caption: string, play: PlaySpec, claims: Claim[]) => Concept;
  ch: (id: string, label: string, def: string, opts: [string, string][], help?: string) => PlayControl;
  slider: (id: string, label: string, def: number, min: number, max: number, unit: string, help?: string, step?: number) => PlayControl;
};

export const PHYS_SOURCES = [
  { id: 'guyton12-ch1', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 1: Functional organization of the human body and control of the internal environment. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch25', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 25: The body fluid compartments. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'openstax-ap2e-26', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 26.1: Body fluids and fluid compartments. OpenStax (body water about 75% of body mass in infants, 50 to 60% in adults, as low as 45% in old age; intracellular fluid about 60% of body water). https://openstax.org/books/anatomy-and-physiology-2e/pages/26-1-body-fluids-and-fluid-compartments' },
  { id: 'wang1999-ffm', citation: 'Wang, Z., Deurenberg, P., Wang, W., Pietrobelli, A., Baumgartner, R. N., & Heymsfield, S. B. (1999). Hydration of fat-free body mass: review and critique of a classic body-composition constant. American Journal of Clinical Nutrition, 69(5), 833-841 (about 73% water in the fat-free mass).' },
];

const NOTES: Record<string, string> = {
  'phys-feedback': 'Most treatments either help a failing control loop or break a harmful one: oxygen and fluids support a loop that is losing, while stopping bleeding breaks the vicious cycle of shock. Watch for the signs that a loop is near its limit, such as a rising heart rate with a falling blood pressure.',
  'phys-fluid-compartments': 'Choose the fluid by where it should go: isotonic saline stays outside the cells and refills the circulation, water or 5% glucose spreads through all body water, and hypertonic saline pulls water out of swollen cells. Older people and people with little muscle hold less water, so they dehydrate faster.',
};

export function addPhysiologyConcepts(h: Helpers): void {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · Foundation';
  const CAM: Cam = { position: [0.02, 0.0, 0.62], target: [0.0, -0.01, 0.0] };
  const TIER = 'Drawn by Ossevia to teach the idea; the values are the textbook ones, and the time course and splits are teaching values.';

  const feedback: Concept = {
    ...custom('phys-feedback', 'Feedback control and homeostasis: set point, error and gain', TH,
      ['homeostasis', 'feedback control', 'negative feedback', 'positive feedback', 'feedback loop', 'control system', 'set point', 'gain of a control system', 'vicious cycle', 'internal environment', 'milieu interieur'],
      'phys-foundation', { mode: 'feedback', loop: 'neg', sys: 'pressure', gain: 2, dist: 50 }, CAM,
      'A control loop around one quantity: a sensor detects the change, a control centre compares it with the set point, and effectors push it back. Apply a disturbance and watch how much is corrected. Raise the gain to correct more; switch to positive feedback to see a change feed itself.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('loop', 'Feedback', 'neg', [['neg', 'Negative (opposes the change)'], ['pos', 'Positive (adds to the change)']]),
        ch('sys', 'Controlled quantity', 'pressure', [['pressure', 'Arterial pressure'], ['temp', 'Body temperature'], ['glucose', 'Blood glucose']]),
        { ...slider('gain', 'Gain (size)', 2, 0, 40, '', 'Negative feedback: 0 to 40. Positive feedback: 0 to 3.', 0.5), rangeBy: { control: 'loop', ranges: { neg: [0, 40], pos: [0, 3] } } },
        { ...slider('dist', 'Disturbance', 50, -60, 60, '', 'The change the disturbance would cause with no control (in the quantity\'s own units).', 1), rangeBy: { control: 'sys', ranges: { pressure: [-60, 60], temp: [-12, 12], glucose: [-3, 10] } } },
      ],
      predict: [
        { question: 'A transfusion would raise arterial pressure by 50 mmHg with no control. With a baroreceptor reflex gain of −2, how much of the rise is left?', options: ['About a third (about 17 mmHg)', 'None of it', 'Half (25 mmHg)'], answer: 0, explain: 'The error left is the disturbance divided by (1 − gain): 50 ÷ 3. A negative feedback loop never removes all of a disturbance; a bigger gain leaves less.', setup: { loop: 'neg', sys: 'pressure', gain: 0, dist: 50 }, reveal: { loop: 'neg', sys: 'pressure', gain: 2, dist: 50 } },
        { question: 'In a positive feedback loop, what decides whether the change settles or runs away?', options: ['Whether the gain is less than 1', 'Whether the disturbance is small', 'Nothing: positive feedback always runs away'], answer: 0, explain: 'With a gain under 1 each round adds less than the round before, so it settles (further from the set point); at 1 or more each round adds as much or more, a vicious cycle.', setup: { loop: 'pos', sys: 'pressure', gain: 0.5, dist: 20 }, reveal: { loop: 'pos', sys: 'pressure', gain: 2, dist: 20 } },
      ],
      presets: [
        { when: '\\bpositive feedback\\b|\\bvicious (cycle|circle)\\b', values: { loop: 'pos', gain: 2 } },
        { when: '\\b(temperature|thermoregulat\\w*|cold|shiver\\w*)\\b', values: { sys: 'temp', gain: 33, dist: -10 } },
        { when: '\\b(glucose|insulin|blood sugar)\\b', values: { sys: 'glucose', gain: 3, dist: 5 } },
        { when: '\\b(baroreceptor\\w*|blood pressure|arterial pressure)\\b', values: { sys: 'pressure', gain: 2, dist: 50 } },
      ] },
      [{ text: 'A negative feedback loop leaves part of any disturbance uncorrected; its gain is the correction divided by the error that remains, about −2 for the baroreceptor control of arterial pressure and about −33 for body temperature in moderate cold.', sourceIds: ['guyton12-ch1'] },
       { text: 'Positive feedback with a gain of 1 or more makes a change grow (a vicious cycle, as in severe blood loss); it is useful in the body only where something ends it, as in blood clotting, childbirth and the nerve impulse.', sourceIds: ['guyton12-ch1'] },
       { text: 'The time course and the glucose gain are teaching values; the loop is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bhomeosta\\w*\\b', '\\b(negative|positive) feedback\\b', '\\bfeedback (loop|control|system|mechanism)s?\\b', '\\bset[- ]?point\\b', '\\bgain of (the|a) (control|feedback|baroreceptor)\\b', '\\bvicious (cycle|circle)\\b', '\\binternal environment\\b', '\\bmilieu int\\w*\\b'],
    avoid: ['\\b(fever|hypothalamic set point)\\b[^.]{0,20}\\b(raised|reset)\\b'],
  };

  const fluids: Concept = {
    ...custom('phys-fluid-compartments', 'Body fluid compartments and where an infusion goes', TH,
      ['body fluid compartments', 'fluid compartments', 'total body water', 'intracellular fluid', 'extracellular fluid', 'interstitial fluid', 'plasma volume', 'blood volume', 'icf and ecf', 'isotonic saline', 'hypertonic saline', 'fluid shift', 'osmotic equilibrium'],
      'phys-foundation', { mode: 'fluids', weight: 70, fat: 15, hct: 0.42, give: 'none', vol: 1 }, CAM,
      'The body\'s water as three tanks to one scale: inside the cells, between the cells, and in the plasma, separated by cell membranes and capillary walls. Change body weight, body fat and haematocrit, then give a litre of water, isotonic saline or hypertonic saline and watch where it goes.',
      { tier: 'simplified', tierNote: TIER, controls: [
        slider('weight', 'Body weight', 70, 3, 160, ' kg'),
        slider('fat', 'Body fat', 15, 3, 60, '%', 'Fat holds little water, so more fat means less water for the same weight.'),
        slider('hct', 'Haematocrit', 0.42, 0.2, 0.7, '', 'The share of blood that is red cells.', 0.01),
        ch('give', 'Give into the blood', 'none', [['none', 'Nothing'], ['water', 'Water (or 5% glucose)'], ['iso', 'Isotonic saline 0.9%'], ['hyper', 'Hypertonic saline 3%']]),
        slider('vol', 'Volume given', 1, 0, 3, ' L', undefined, 0.5),
      ],
      predict: [
        { question: 'One litre of isotonic saline is given into a vein. Where does it end up?', options: ['Outside the cells: interstitial fluid and plasma', 'About two thirds inside the cells', 'All of it stays in the plasma'], answer: 0, explain: 'It has the same osmolality as body fluid, so no water is pulled across cell membranes; the capillary wall lets it spread through the extracellular fluid, about a quarter staying in the plasma.', setup: { give: 'none', vol: 1 }, reveal: { give: 'iso', vol: 1 } },
        { question: 'One litre of 3% saline is given. What happens to the cells?', options: ['They shrink: water leaves them', 'They swell', 'Nothing happens to them'], answer: 0, explain: 'The extra salt stays outside the cells and raises the osmolality there, so water moves out of the cells until both sides match; the extracellular fluid grows by more than the litre given.', setup: { give: 'none', vol: 1 }, reveal: { give: 'hyper', vol: 1 } },
      ],
      presets: [
        { when: '\\b(isotonic|normal) saline\\b|\\b0\\.9 ?%', values: { give: 'iso' } },
        { when: '\\bhypertonic saline\\b|\\b3 ?% saline\\b', values: { give: 'hyper' } },
        { when: '\\b(drink\\w*|free water|5 ?% (dextrose|glucose)|hypotonic)\\b', values: { give: 'water' } },
        { when: '\\b(infant|baby|newborn)\\b', values: { weight: 4, fat: 14 } },
        { when: '\\b(elderly|older (adult|person)|old age)\\b', values: { fat: 35 } },
        { when: '\\bobes\\w*\\b', values: { weight: 120, fat: 40 } },
      ] },
      [{ text: 'In a typical 70 kg adult about 60% of body weight is water, about 42 L: about two thirds inside the cells and one third outside, the outside part about three quarters interstitial fluid and one quarter plasma; blood is about 7% of body weight, about 5 L.', sourceIds: ['guyton12-ch25'] },
       { text: 'Body water is about 75% of body mass in infants, 50 to 60% in adults and as low as 45% in old age; an open textbook puts intracellular fluid at about 60% of body water rather than two thirds.', sourceIds: ['openstax-ap2e-26'] },
       { text: 'The fat-free mass is about 73% water, so body water is worked out from weight and fat.', sourceIds: ['wang1999-ffm'] },
       { text: 'Water moves across cell membranes until the osmolality is the same on both sides; the 290 mOsm start, the saline strengths and the splits are teaching values, and the tanks are drawn.', sourceIds: ['guyton12-ch25'], status: 'illustrative' }]),
    patterns: ['\\b(body )?fluid compartments?\\b', '\\btotal body water\\b', '\\b(intracellular|extracellular|interstitial) (fluid|volume|water)\\b', '\\b(icf|ecf)\\b', '\\bplasma volume\\b', '\\b(isotonic|hypertonic|normal) saline\\b', '\\bfluid shifts?\\b', '\\bblood volume\\b'],
  };

  const all = [feedback, fluids];
  for (const c of all) c.clinical = NOTES[c.id];
  pack.concepts.push(...all, ...addPhysiologyP1(h, CAM)); // P1: cell and membranes
  pack.concepts.push(...addPhysiologyP2(h, CAM)); // P2: nerve and muscle (links three concepts from other shelves)
  pack.concepts.push(...addPhysiologyP3(h, CAM)); // P3: the heart (links auscultation and ECG electrodes)
  pack.concepts.push(...addPhysiologyP4(h, CAM)); // P4: the circulation (links blood-pressure measurement, exercise pressure, lymphatic drainage, leg ulcers)
  pack.concepts.push(...addPhysiologyP5(h, CAM)); // P5: body fluids and kidneys (links fluid compartments, renal pressure control, Na-K pump)
  pack.concepts.push(...addPhysiologyP6(h, CAM)); // P6: blood cells, immunity and clotting (links local blood flow, shock, fluid compartments)
  pack.concepts.push(...addPhysiologyP7(h, CAM)); // P7: respiration (links capillary exchange and acid-base balance)
}
