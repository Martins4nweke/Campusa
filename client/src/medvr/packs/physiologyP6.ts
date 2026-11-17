// Physiology P6 (blood cells, immunity and clotting): nine concepts and links. Benchmark: Guyton and Hall, Textbook of Medical
// Physiology, 12th ed. (2011), chapters 32 to 36, cited by chapter for facts and normal values only. All wording, questions,
// drawings and graphs are Ossevia's own; every curve (the red cell response to a bleed or altitude, viscosity and oxygen
// delivery, the white cell counts, the course of an infection, the antibody response, the allergic reaction, blood group
// compatibility and inheritance, bleeding time, the clotting tests) is computed by physBloodModel.ts, never redrawn from a
// figure (owner's copyright rule, 16 Nov 2026). Open cross-check: OpenStax Anatomy and Physiology 2e (cited by name only).
// P4's blood viscosity, shock and local blood flow are linked here with alsoOn, not repeated.
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

const G = (ch: number, title: string) => ({ id: `guyton12-ch${ch}`, citation: `Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter ${ch}: ${title}. Saunders Elsevier (benchmark for facts and values; nothing reproduced).` });
const OS = (id: string, sec: string, title: string, slug: string) => ({ id, citation: `Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section ${sec}: ${title}. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/${slug}` });
export const PHYS_P6_SOURCES = [
  G(32, 'Red blood cells, anemia, and polycythemia'),
  G(33, 'Resistance of the body to infection: I. Leukocytes, granulocytes, the monocyte-macrophage system, and inflammation'),
  G(34, 'Resistance of the body to infection: II. Immunity and allergy'),
  G(35, 'Blood types; transfusion; tissue and organ transplantation'),
  G(36, 'Hemostasis and blood coagulation'),
  OS('openstax-ap2e-18-3', '18.3', 'Erythrocytes', '18-3-erythrocytes'),
  OS('openstax-ap2e-18-4', '18.4', 'Leukocytes and platelets', '18-4-leukocytes-and-platelets'),
  OS('openstax-ap2e-18-6', '18.6', 'Blood typing', '18-6-blood-typing'),
  OS('openstax-ap2e-21-5', '21.5', 'The adaptive immune response: T lymphocytes and their functional types', '21-5-the-adaptive-immune-response-t-lymphocytes-and-their-functional-types'),
  OS('openstax-ap2e-21-6', '21.6', 'The adaptive immune response: B lymphocytes and antibodies', '21-6-the-adaptive-immune-response-b-lymphocytes-and-antibodies'),
];

const NOTES: Record<string, string> = {
  'phys-erythropoiesis': 'Tiredness, breathlessness on effort and a pale look can come from anaemia, and exercise tolerance falls with it: ask about it before loading someone with these signs. Blood loss takes weeks to replace, and iron lack is common in endurance athletes, in heavy periods and in vegetarians who do not plan their iron.',
  'phys-haematocrit-oxygen': 'Dehydration raises the haematocrit and thickens the blood, and so does blood doping or testosterone misuse, with a risk of clots; being a little below normal is not harmful by itself. A high haematocrit on a blood test in an athlete is a reason to check hydration and ask about doping, not to train harder.',
  'phys-white-cells': 'A high neutrophil count points to a bacterial infection, a high lymphocyte count to a viral one, and a high eosinophil count to allergy or worms; a very low count (neutropenia) means infections come fast and fevers need urgent care. Steroids raise the neutrophils without any infection.',
  'phys-inflammation': 'Heat, redness, swelling and pain are the signs of acute inflammation and are a useful part of healing; rest, ice and anti-inflammatory drugs are used to relieve them, but stopping inflammation too early or for too long can slow repair of tendons and muscles. A hot, spreading, painful swelling with fever needs medical care.',
  'phys-antibody-response': 'This is why vaccines need a second or third dose, and why the gap between doses matters: a booster that is too early finds too little memory. Fever and an aching arm after a vaccine are signs that the response is working, and should settle in a day or two.',
  'phys-allergy': 'Know the plan for severe allergy before training or treating someone with it: hives, swelling of the lips or tongue, wheeze or faintness after a food, sting or drug are an emergency: call for help, lay the person flat and use their adrenaline auto-injector if they have one. Exercise can trigger some allergic reactions.',
  'phys-blood-groups': 'Blood group is never guessed: transfusion always needs the person\'s own blood tested and cross-matched. In an Rh negative woman, anti-D is given after a birth or bleed in pregnancy to protect the next baby; group inheritance cannot be used to prove who a parent is.',
  'phys-platelet-plug': 'Easy bruising, nosebleeds and gum bleeding can mean few or poorly working platelets: aspirin and other anti-inflammatory drugs lengthen bleeding time, and very low counts make contact sports and heavy manual therapy unsafe; ask about drugs and check the count before deep soft-tissue work.',
  'phys-clotting-cascade': 'People on warfarin need regular INR checks and are told to avoid a sudden change in leafy green vegetables (vitamin K); newer anticoagulants work differently. Anyone on a blood thinner bruises and bleeds more: avoid deep friction, and treat any head knock or fall seriously.',
};

export function addPhysiologyP6(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P6_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · Blood, immunity and clotting';
  const DRAWN = 'A drawn picture (not to scale); every number and curve is computed by Ossevia\'s blood model using teaching constants.';
  const K = 'phys-blood';
  const CAMV: Cam = { position: [0, 0, 1.1], target: [0, 0, 0] };
  void CAM;
  const tog = (id: string, label: string, def: boolean, help?: string) => ({ id, label, kind: 'toggle' as const, default: def, help });
  const when = (c: ReturnType<typeof slider>, control: string, value: string) => ({ ...c, showWhen: { control, value } });
  const whenCh = (c: ReturnType<typeof ch>, control: string, value: string) => ({ ...c, showWhen: { control, value } });

  const ery: Concept = {
    ...custom('phys-erythropoiesis', 'Red cells and erythropoietin: how the body keeps its oxygen carrying steady', TH,
      ['erythropoietin', 'erythropoiesis', 'red cell production', 'red blood cell production', 'making red blood cells', 'iron deficiency anaemia', 'iron deficiency anemia', 'pernicious anaemia', 'pernicious anemia', 'vitamin b12 deficiency anaemia', 'aplastic anaemia', 'aplastic anemia', 'haemolytic anaemia', 'hemolytic anemia', 'polycythaemia vera', 'polycythemia vera', 'altitude acclimatisation', 'altitude acclimatization', 'recovery after blood loss'],
      K, { mode: 'erythro', cond: 'bleed', alt: 4000, day: 0 }, CAMV,
      'A drawn kidney, bone marrow and blood vessel. Pick a cause (a bleed, living at altitude, a lack of iron or vitamin B12, marrow failure, destroyed cells, kidney disease or a marrow disorder) and press Play or move the day slider: oxygen delivery falls, the kidney releases erythropoietin, the marrow speeds up, and new red cells arrive about five days later.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('cond', 'Cause', 'bleed', [['normal', 'Normal'], ['bleed', 'After a bleed (a unit of blood lost)'], ['altitude', 'Living at altitude'], ['iron', 'Iron lack'], ['b12', 'Vitamin B12 or folate lack'], ['aplastic', 'Marrow failure (aplastic anaemia)'], ['haemolysis', 'Cells destroyed early (haemolysis)'], ['kidney', 'Kidney disease (little erythropoietin)'], ['vera', 'Polycythaemia vera (marrow overactive)']]),
        when(slider('alt', 'Altitude', 4000, 1000, 6000, ' m', 'Only for living at altitude.', 250), 'cond', 'altitude'),
        slider('day', 'Day', 0, 0, 120, '', 'Play to sweep through 120 days.', 1),
      ],
      predict: [
        { question: 'A person loses a unit of blood. About how long until the red cell count is back to normal?', options: ['A few hours, as blood is topped up by the liver', 'About 4 to 6 weeks, as the marrow makes new cells', 'Never fully'], answer: 1, explain: 'The plasma is replaced within a day, so the haematocrit is lowest at first. The kidney then releases erythropoietin, the marrow speeds up (new cells appear after about 5 days) and the count returns over some weeks, as long as there is enough iron.', setup: { cond: 'bleed', day: 0 }, reveal: { cond: 'bleed', day: 42 } },
        { question: 'A person moves to live at 4,000 m. What happens to the haematocrit over the next weeks?', options: ['It rises', 'It stays the same', 'It falls'], answer: 0, explain: 'The blood carries less oxygen at altitude, so the kidney releases more erythropoietin and the marrow makes more red cells until the oxygen supply is restored: a rise that carries on for weeks.', setup: { cond: 'altitude', alt: 4000, day: 0 }, reveal: { cond: 'altitude', alt: 4000, day: 60 } },
        { question: 'In iron lack, what are the new red cells like?', options: ['Small and pale, with less haemoglobin in each', 'Larger than normal', 'Normal; only fewer'], answer: 0, explain: 'Haemoglobin needs iron, so each cell is built with less of it: the cells are small (microcytic) and pale, and the haemoglobin falls even if the marrow works hard.', setup: { cond: 'iron', day: 0 }, reveal: { cond: 'iron', day: 120 } },
      ],
      presets: [
        { when: '\\b(altitude|high[- ]altitude|mountains?|acclimati[sz]\\w*)\\b', values: { cond: 'altitude' } },
        { when: '\\b(iron)\\b', values: { cond: 'iron' } },
        { when: '\\b(b12|folate|folic|pernicious|megaloblastic)\\b', values: { cond: 'b12' } },
        { when: '\\b(aplastic|marrow failure)\\b', values: { cond: 'aplastic' } },
        { when: '\\b(haemoly\\w*|hemoly\\w*|sickle|thalassaemi\\w*)\\b', values: { cond: 'haemolysis' } },
        { when: '\\b(kidney|renal) (disease|failure)\\b', values: { cond: 'kidney' } },
        { when: '\\b(vera|polycyth\\w*)\\b', values: { cond: 'vera' } },
        { when: '\\b(bleed\\w*|haemorrhage|hemorrhage|blood loss|donat\\w*)\\b', values: { cond: 'bleed' } },
      ] },
      [{ text: 'Red cells live about 120 days; erythropoietin comes mainly (about 90%) from the kidney and rises when oxygen delivery falls; new red cells appear in the blood about 5 days after the marrow is stimulated; iron, vitamin B12 and folate are needed to make them; low red cells (anaemia) follow blood loss, lack of these, marrow failure or early destruction, and an excess of them (polycythaemia) follows altitude or a marrow disorder.', sourceIds: ['guyton12-ch32', 'openstax-ap2e-18-3'] },
       { text: 'The kidney, marrow and vessel are drawn; the strength of the feedback, the ceiling on marrow output (2.5 times normal), the size of each condition and the altitude curve are teaching values, so the haematocrit course is typical, not exact.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\berythropoie\\w+\\b', '\\bred (blood )?cell (production|formation|lifespan|life span)\\b', '\\b(iron[- ]deficiency|pernicious|aplastic|haemolytic|hemolytic|megaloblastic|sickle[- ]cell) an(a)?emia\\b', '\\bpolycyth(a)?emia (vera|rubra vera)\\b', '\\b(altitude|high[- ]altitude) (acclimati[sz]ation|training|sickness|adaptation)\\b', '\\brecover\\w* (from|after) (a )?(blood loss|haemorrhage|hemorrhage|bleed\\w*)\\b'],
    avoid: ['\\bviscosity\\b', '\\bshock\\b'],
  };

  const visc: Concept = {
    ...custom('phys-haematocrit-oxygen', 'Haematocrit: more oxygen carried, thicker blood', TH,
      ['optimal haematocrit', 'best haematocrit', 'haematocrit and oxygen delivery', 'hematocrit and oxygen delivery', 'oxygen delivery and viscosity', 'blood doping', 'why not more red cells', 'haematocrit: more oxygen carried, thicker blood'],
      K, { mode: 'viscosity', hct: 0.45 }, { position: [0, 0, 1.0], target: [0, 0, 0] },
      'A drawn vessel full of red cells. Raise the haematocrit and watch the viscosity climb steeply while the oxygen carried per mL of blood rises: the oxygen delivered at the same driving pressure peaks near a haematocrit of 0.34, and falls again as the blood thickens.',
      { tier: 'simplified', tierNote: DRAWN, controls: [slider('hct', 'Haematocrit', 0.45, 0.1, 0.7, '', 'The share of blood that is red cells. Play to sweep it.', 0.01)],
      predict: [
        { question: 'The haematocrit goes from 0.45 to 0.65. About how much thicker does the blood become?', options: ['About 10%', 'About 3 times', 'Not at all'], answer: 1, explain: 'Viscosity rises steeply with the share of red cells: from about 3.3 times water at 0.45 to about 10 times at 0.65, which is why very high counts slow the blood and strain the heart.', setup: { hct: 0.45 }, reveal: { hct: 0.65 } },
        { question: 'At the same driving pressure, what haematocrit delivers the most oxygen in this model?', options: ['The highest possible (0.7)', 'About 0.34, lower than normal', 'Zero'], answer: 1, explain: 'More red cells carry more oxygen per mL, but thicker blood flows more slowly. The two balance near 0.34 at a fixed pressure; the body also changes vessel width and the heart\'s work, so a normal value is not "wrong".', setup: { hct: 0.7 }, reveal: { hct: 0.34 } },
      ],
      presets: [{ when: '\\b(blood doping|polycyth\\w*|dehydrat\\w*|high)\\b', values: { hct: 0.62 } }, { when: '\\b(anaemi\\w*|anemi\\w*|low)\\b', values: { hct: 0.28 } }] },
      [{ text: 'Blood is about 3 times as viscous as water at a normal haematocrit and about 10 times at a haematocrit of 0.6 to 0.7; a very high count slows the flow and the heart works harder; a low count lowers the oxygen carried but thins the blood.', sourceIds: ['guyton12-ch32'] },
       { text: 'The smooth curve through the textbook viscosities and the delivery estimate (haematocrit divided by viscosity, at one pressure) are teaching values computed by Ossevia; the body also adjusts vessel width and cardiac output, so this is the blood\'s side only.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(optimal|ideal|best) ha?ematocrit\\b', '\\bha?ematocrit (and|against|versus|vs\\.?) (oxygen|o2)( delivery| carrying| transport)?\\b', '^\\W*(what is )?(the )?ha?ematocrit\\W*$', '\\bblood doping\\b', '\\bwhy (doesn.?t|not|can.?t) (we|the body|you) (have|make) more red (blood )?cells\\b'],
    avoid: ['\\bflow resistance\\b', '\\bpoiseuille\\b'],
  };

  const wbc: Concept = {
    ...custom('phys-white-cells', 'White blood cells: the five kinds and what raises each', TH,
      ['white blood cells', 'white blood cell count', 'white cell count', 'differential count', 'differential white cell count', 'leukocytes', 'leucocytes', 'neutrophils', 'eosinophils', 'basophils', 'monocytes', 'lymphocytes', 'neutrophilia', 'neutropenia', 'leukocytosis', 'leukaemia', 'leukemia', 'full blood count'],
      K, { mode: 'wbc', cond: 'bacterial' }, { position: [0, 0.03, 1.0], target: [0, 0.03, 0] },
      'Five drawn columns, one for each kind of white cell, for a typical count in the condition you pick. Compare a bacterial infection, a viral one, an allergy, a steroid course, a failing marrow and leukaemia with the normal differential.',
      { tier: 'simplified', tierNote: DRAWN, controls: [ch('cond', 'Condition', 'bacterial', [['normal', 'Normal'], ['bacterial', 'Bacterial infection'], ['viral', 'Viral infection'], ['allergy', 'Allergy or worms'], ['chronic', 'Long-lasting infection'], ['steroid', 'Steroid treatment'], ['agranulocytosis', 'Marrow failure (very low neutrophils)'], ['leukaemia', 'Leukaemia (very many lymphocytes)']])],
      predict: [
        { question: 'Which white cell rises first and most in a bacterial infection?', options: ['Neutrophils', 'Eosinophils', 'Basophils'], answer: 0, explain: 'Neutrophils are the first cells to reach bacteria and the marrow releases its store within hours, so the count and the neutrophil share both rise.', setup: { cond: 'normal' }, reveal: { cond: 'bacterial' } },
        { question: 'A person has a raised eosinophil count. What is a likely cause?', options: ['An allergy or a parasitic worm infection', 'A bacterial abscess', 'A steroid course'], answer: 0, explain: 'Eosinophils act against parasites and take part in allergic reactions, so they rise in both; steroids lower them.', setup: { cond: 'normal' }, reveal: { cond: 'allergy' } },
      ],
      presets: [
        { when: '\\b(bacteri\\w*)\\b', values: { cond: 'bacterial' } }, { when: '\\b(viral|virus)\\b', values: { cond: 'viral' } }, { when: '\\b(allerg\\w*|worms?|parasit\\w*|eosinophil\\w*)\\b', values: { cond: 'allergy' } },
        { when: '\\b(chronic|tuberculosis|long[- ]lasting)\\b', values: { cond: 'chronic' } }, { when: '\\b(steroid\\w*|prednisolone|cortisol)\\b', values: { cond: 'steroid' } },
        { when: '\\b(neutropeni\\w*|agranulocyt\\w*|aplastic|chemotherapy)\\b', values: { cond: 'agranulocytosis' } }, { when: '\\b(leuk(a)?emi\\w*)\\b', values: { cond: 'leukaemia' } },
      ] },
      [{ text: 'A typical count is about 7,000 white cells per microlitre: neutrophils 62%, eosinophils 2.3%, basophils 0.4%, monocytes 5.3% and lymphocytes 30%; granulocytes live hours in the blood and days in the tissues, monocytes become long-lived macrophages, and lymphocytes live weeks to years.', sourceIds: ['guyton12-ch33', 'openstax-ap2e-18-4'] },
       { text: 'The counts in each condition are typical patterns set by Ossevia, not diagnoses; the columns are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bwhite (blood )?(cell|cells) count\\b', '\\b(white blood cells?|wbc|leuko?cytes?)\\b', '\\bdifferential (white (blood )?cell )?count\\b', '\\b(neutrophils?|eosinophils?|basophils?|monocytes?|lymphocytes?)\\b', '\\bneutropeni\\w*\\b', '\\bleuk(a)?emia\\b'],
    avoid: ['\\bphagocyt\\w*\\b', '\\bantibod\\w*\\b', '\\bwound\\b', '\\bhealing\\b'],
  };

  const infl: Concept = {
    ...custom('phys-inflammation', 'Infection and inflammation: neutrophils, macrophages and pus', TH,
      ['phagocytosis', 'diapedesis', 'chemotaxis', 'pus formation', 'how pus forms', 'tissue macrophages', 'acute inflammation', 'immune response to bacteria', 'how the body fights infection', 'neutrophil response', 'infection and inflammation: neutrophils, macrophages and pus'],
      K, { mode: 'inflammation', dose: 0.1, ncap: 1, mcap: 1, abx: false, hour: 6 }, CAMV,
      'A drawn piece of tissue with a capillary below it. Bacteria arrive; macrophages raise the alarm, the capillary widens and leaks, neutrophils squeeze out and kill, and pus collects. Change the dose of bacteria, weaken the neutrophils or macrophages, add an antibiotic, and press Play or move the hour slider.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('dose', 'Starting bacteria', 0.1, 0.01, 0.8, '', 'The share of the most the tissue could hold.', 0.01),
        slider('ncap', 'Neutrophil supply', 1, 0.05, 1.5, '', '1 = normal; 0.05 = almost none (neutropenia).', 0.05),
        slider('mcap', 'Macrophage supply', 1, 0.05, 1.5, '', '1 = normal.', 0.05),
        tog('abx', 'Antibiotic given', false),
        slider('hour', 'Hour', 6, 0, 96, '', 'Play to sweep through 4 days.', 1),
      ],
      predict: [
        { question: 'Which cell arrives in the tissue in largest numbers in the first hours?', options: ['Neutrophils', 'Lymphocytes', 'Red cells'], answer: 0, explain: 'Tissue macrophages raise the alarm and neutrophils follow within hours, leaving the capillary and following the chemical signals to the bacteria; macrophages from blood monocytes come over the next days.', setup: { hour: 0 }, reveal: { hour: 9 } },
        { question: 'With almost no neutrophils (neutropenia), how long does the infection take to clear?', options: ['About the same time as normal', 'Several times longer, or not at all', 'Faster'], answer: 1, explain: 'Without neutrophils the macrophages alone must clear the bacteria, which are growing meanwhile: the infection clears slowly or is not controlled, which is why a very low neutrophil count is dangerous.', setup: { ncap: 1, hour: 0 }, reveal: { ncap: 0.1, hour: 48 } },
      ],
      presets: [{ when: '\\b(neutropeni\\w*|chemotherapy|agranulocyt\\w*)\\b', values: { ncap: 0.1 } }, { when: '\\b(antibiotic\\w*)\\b', values: { abx: true } }, { when: '\\b(pus|abscess)\\b', values: { hour: 24 } }] },
      [{ text: 'Tissue macrophages are the first line of defence; neutrophils then move into the tissue in large numbers within hours (leaving the capillary by diapedesis and following chemical signals), and monocytes from the blood become macrophages over days; each phagocyte can swallow bacteria and kill them; pus is a collection of dead neutrophils, macrophages, tissue fluid and debris; the signs of inflammation are heat, redness, swelling and pain.', sourceIds: ['guyton12-ch33'] },
       { text: 'The tissue and cells are drawn; growth, killing, recruitment and death rates are teaching values, so the timing is typical, not exact.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bphagocyt\\w+\\b', '\\bdiapedesis\\b', '\\bchemotaxis\\b', '\\bpus (formation|forms?|is made)\\b|\\bhow pus\\b', '\\btissue macrophages?\\b', '\\bhow (does )?the body (fight|fights|defend\\w*)( against)? (an )?infection\\b', '\\b(neutrophils?|macrophages?) (kill|swallow|engulf|migrate|move)\\w*', '\\bwhat does a (neutrophil|macrophage) do\\b'],
    avoid: ['\\bwound healing\\b', '\\binflammatory phase\\b', '\\btendon\\b', '\\bfracture\\b', '\\bscar\\w*\\b', '\\bshock\\b', '\\bantibod\\w*\\b'],
  };

  const ab: Concept = {
    ...custom('phys-antibody-response', 'Antibodies and memory: why a second dose works', TH,
      ['antibody response', 'primary and secondary response', 'primary immune response', 'secondary immune response', 'immunological memory', 'immune memory', 'memory cells', 'memory b cells', 'booster dose', 'booster vaccine', 'how vaccines work', 'how vaccination works', 'acquired immunity', 'humoral immunity', 'adaptive immunity', 'b lymphocytes', 't lymphocytes', 'antibodies and memory: why a second dose works'],
      K, { mode: 'antibody', second: 0, third: 0, day: 14 }, CAMV,
      'A drawn lymph node and the blood. A first exposure to an antigen (an infection or a vaccine) brings antibodies slowly; memory cells then wait. Give a second dose some weeks later, or a third, and see the faster, bigger and longer response. Try a second dose only 3 days later.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('second', 'Second exposure on day', 0, 0, 90, '', '0 = none. Try 30, then 3.', 1),
        slider('third', 'Third exposure on day', 0, 0, 110, '', '0 = none.', 1),
        slider('day', 'Day', 14, 0, 150, '', 'Play to sweep through 150 days.', 1),
      ],
      predict: [
        { question: 'How does the antibody response to a second exposure, 30 days after the first, compare with the first?', options: ['Faster, bigger and longer lasting', 'The same', 'Weaker, since the body is tired'], answer: 0, explain: 'The first exposure leaves memory B and T cells. A second exposure finds many of them, so antibodies appear within a day or two, rise much higher and last longer. This is why booster doses work.', setup: { second: 30, third: 0, day: 0 }, reveal: { second: 30, day: 40 } },
        { question: 'A second dose is given only 3 days after the first. What happens?', options: ['A large secondary response', 'It acts like a first dose: memory has not built yet', 'The body rejects it'], answer: 1, explain: 'Memory cells need time to form (a week or more), so a booster that comes too soon meets a response that is still the first one: gaps between doses are chosen for this reason.', setup: { second: 30, day: 0 }, reveal: { second: 3, day: 20 } },
      ],
      presets: [{ when: '\\b(booster|second dose|secondary)\\b', values: { second: 30 } }, { when: '\\b(third dose|third)\\b', values: { second: 30, third: 70 } }] },
      [{ text: 'The first exposure to an antigen gives antibodies after several days, rising over a week or two; a second exposure gives a faster, larger and longer-lasting response because memory B and T lymphocytes remain; B lymphocytes make antibodies (humoral immunity) and T lymphocytes act on cells (cell-mediated immunity); vaccination uses this memory.', sourceIds: ['guyton12-ch34', 'openstax-ap2e-21-6'] },
       { text: 'The lymph node and antibodies are drawn; the delay, rise, height and decay of each response and the effect of the gap between doses are teaching values computed by Ossevia.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(primary|secondary) (immune )?(response|antibody response)\\b', '\\bantibody (response|production|levels?)\\b', '\\bimmun(e|ological) memory\\b', '\\bwhat are antibodies\\b|\\bantibodies\\b', '\\bmemory (b )?cells?\\b', '\\bbooster (dose|shot|jab|vaccine)s?\\b', '\\bhow (do )?(vaccines?|vaccination) works?\\b', '\\b(humoral|adaptive|acquired) immunity\\b'],
    avoid: ['\\btetanus\\b', '\\bwound\\b'],
  };

  const allergy: Concept = {
    ...custom('phys-allergy', 'Allergy and anaphylaxis: mast cells, IgE and the treatments', TH,
      ['allergic reaction', 'allergy', 'allergies', 'type 1 hypersensitivity', 'immediate hypersensitivity', 'mast cell', 'mast cells', 'histamine release', 'ige', 'anaphylaxis', 'hay fever', 'epinephrine auto-injector', 'epipen', 'adrenaline auto-injector'],
      K, { mode: 'allergy', sens: 0.8, dose: 0.5, ah: false, epi: false, st: false }, CAMV,
      'A drawn mast cell coated with IgE. When an allergen meets the IgE the cell releases histamine and other chemicals; the skin, the airway and the blood pressure respond. Change how sensitised the person is and how much allergen they meet, and try an antihistamine, adrenaline (epinephrine) or a steroid.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('sens', 'Sensitisation (IgE already made)', 0.8, 0, 1, '', '0 = a first exposure. Play to sweep the dose.', 0.05),
        slider('dose', 'Allergen dose', 0.5, 0, 1, '', 'The amount met.', 0.05),
        tog('ah', 'Antihistamine', false), tog('epi', 'Adrenaline (epinephrine)', false), tog('st', 'Steroid', false),
      ],
      predict: [
        { question: 'A person meets an allergen for the very first time. Is there an allergic reaction?', options: ['Usually not: the first exposure only builds the IgE', 'Always, and a severe one', 'Only on the skin'], answer: 0, explain: 'IgE for the allergen must first be made and sit on mast cells. A first exposure sensitises; a later exposure meets the waiting IgE and starts the reaction within minutes.', setup: { sens: 0.8, dose: 0.5 }, reveal: { sens: 0, dose: 0.5 } },
        { question: 'In severe anaphylaxis, which treatment comes first?', options: ['Adrenaline (epinephrine)', 'An antihistamine tablet', 'A steroid, to wait for it to work'], answer: 0, explain: 'Adrenaline narrows the leaking vessels, opens the airway and raises the pressure within minutes. An antihistamine helps itching only, and a steroid works over hours: neither replaces it. Call for emergency help as well.', setup: { sens: 0.9, dose: 0.8, epi: false }, reveal: { sens: 0.9, dose: 0.8, epi: true } },
      ],
      presets: [{ when: '\\b(anaphyla\\w*|severe)\\b', values: { sens: 0.9, dose: 0.8 } }, { when: '\\b(hay fever|rhinitis|hives|urticaria|itch\\w*)\\b', values: { sens: 0.8, dose: 0.1 } }, { when: '\\b(epinephrine|adrenaline|epipen|auto-?injector)\\b', values: { sens: 0.9, dose: 0.8, epi: true } }] },
      [{ text: 'In immediate (type I) allergy an allergen meets IgE bound to mast cells and basophils, which release histamine, slow-reacting substance of anaphylaxis and other mediators within minutes; widened leaky vessels, airway narrowing and itching follow; in severe cases (anaphylaxis) the blood pressure can fall and the airway close; adrenaline is the first treatment.', sourceIds: ['guyton12-ch34'] },
       { text: 'The mast cell is drawn; release rising with sensitisation and dose, and the size of each treatment effect, are teaching values computed by Ossevia, not dosing advice; follow local emergency guidance.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\ballerg(y|ies|ic)( reaction)?\\b', '\\bmast cells?\\b', '\\b(type (1|i|one)|immediate) hypersensitivity\\b', '\\bhistamine\\b', '\\banaphylaxis\\b', '\\bige\\b', '\\bhay fever\\b'],
    avoid: ['\\bshock\\b', '\\banaphylactic shock\\b', '\\bcapillary leak\\b'],
  };

  const grp: Concept = {
    ...custom('phys-blood-groups', 'Blood groups: ABO, Rhesus and transfusion', TH,
      ['blood groups', 'blood group', 'blood types', 'blood type', 'abo blood group', 'abo blood groups', 'rhesus factor', 'rh factor', 'rh negative', 'blood typing', 'transfusion reaction', 'blood transfusion', 'universal donor', 'universal recipient', 'haemolytic disease of the newborn', 'hemolytic disease of the newborn', 'cross matching', 'inheritance of blood groups'],
      K, { mode: 'groups', gmode: 'transfusion', dabo: 'A', drh: '+', rabo: 'O', rrh: '-', sens: false, p1: 'AO', p2: 'BO' }, { position: [0, 0.02, 1.0], target: [0, 0.02, 0] },
      'Two drawn tubes: donor red cells and a recipient\'s plasma. Choose the groups and see whether the donor cells clump. Switch to inheritance to see what blood groups two parents can pass on.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('gmode', 'Show', 'transfusion', [['transfusion', 'A transfusion'], ['inherit', 'Inheritance']]),
        whenCh(ch('dabo', 'Donor group', 'A', [['O', 'O'], ['A', 'A'], ['B', 'B'], ['AB', 'AB']]), 'gmode', 'transfusion'),
        whenCh(ch('drh', 'Donor Rhesus', '+', [['+', 'Positive'], ['-', 'Negative']]), 'gmode', 'transfusion'),
        whenCh(ch('rabo', 'Recipient group', 'O', [['O', 'O'], ['A', 'A'], ['B', 'B'], ['AB', 'AB']]), 'gmode', 'transfusion'),
        whenCh(ch('rrh', 'Recipient Rhesus', '-', [['+', 'Positive'], ['-', 'Negative']]), 'gmode', 'transfusion'),
        { ...tog('sens', 'Rh negative recipient already has anti-D', false), showWhen: { control: 'gmode', value: 'transfusion' } },
        whenCh(ch('p1', 'First parent genes', 'AO', [['OO', 'OO (group O)'], ['AO', 'AO (group A)'], ['AA', 'AA (group A)'], ['BO', 'BO (group B)'], ['BB', 'BB (group B)'], ['AB', 'AB (group AB)']]), 'gmode', 'inherit'),
        whenCh(ch('p2', 'Second parent genes', 'BO', [['OO', 'OO (group O)'], ['AO', 'AO (group A)'], ['AA', 'AA (group A)'], ['BO', 'BO (group B)'], ['BB', 'BB (group B)'], ['AB', 'AB (group AB)']]), 'gmode', 'inherit'),
      ],
      predict: [
        { question: 'A group A person has no antibodies against which antigen on the red cells?', options: ['A', 'B', 'Both'], answer: 0, explain: 'The plasma carries antibodies against the antigens the person lacks: a group A person has anti-B and no anti-A.', setup: { gmode: 'transfusion', dabo: 'B', rabo: 'A', drh: '+', rrh: '+' }, reveal: { dabo: 'A', rabo: 'A' } },
        { question: 'Group O Rh negative red cells given to a group AB Rh positive recipient: what happens?', options: ['Nothing: they carry none of the three antigens', 'The cells clump', 'The recipient becomes Rh negative'], answer: 0, explain: 'Group O Rh negative cells have no A, B or D antigen for the recipient\'s plasma to attack, which is why they are the emergency blood; real transfusion is still cross-matched.', setup: { dabo: 'A', rabo: 'AB', drh: '+', rrh: '+' }, reveal: { dabo: 'O', drh: '-', rabo: 'AB', rrh: '+' } },
        { question: 'Can two group A parents have a group O child?', options: ['Yes, if both carry an O gene (AO and AO)', 'No, never', 'Only if one is Rh negative'], answer: 0, explain: 'A and B override O, so a group A parent may be AA or AO. Two AO parents each pass on O in one chance in two, giving a group O child one time in four.', setup: { gmode: 'inherit', p1: 'AA', p2: 'AA' }, reveal: { gmode: 'inherit', p1: 'AO', p2: 'AO' } },
      ],
      presets: [{ when: '\\b(inherit\\w*|parents?|child|children|baby|genes?|genetic\\w*)\\b', values: { gmode: 'inherit' } }, { when: '\\b(universal donor)\\b', values: { gmode: 'transfusion', dabo: 'O', drh: '-', rabo: 'A', rrh: '+' } }, { when: '\\b(universal recipient)\\b', values: { gmode: 'transfusion', dabo: 'A', drh: '+', rabo: 'AB', rrh: '+' } }, { when: '\\b(newborn|rh(esus)? negative|anti-?d|sensiti[sz]\\w*)\\b', values: { gmode: 'transfusion', dabo: 'O', drh: '+', rabo: 'O', rrh: '-', sens: true } }] },
      [{ text: 'Red cells carry the A antigen, the B antigen, both, or neither (group O); the plasma carries agglutinins (anti-A, anti-B) against the antigens that the person lacks, so a mismatched transfusion makes the donor cells clump and burst; the Rhesus (D) antigen decides positive or negative, and an Rh negative person makes anti-D only after meeting Rh positive cells, which can harm a later Rh positive baby (haemolytic disease of the newborn); a child inherits one A, B or O gene from each parent.', sourceIds: ['guyton12-ch35', 'openstax-ap2e-18-6'] },
       { text: 'The tubes and cells are drawn; the compatibility test and the inheritance chances are computed by Ossevia from the rules above and are teaching, not a substitute for cross-matching.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bblood (groups?|types?|typing)\\b', '\\babo\\b( blood)?( group| system)?', '\\b(rh|rhesus)( factor| negative| positive| incompatibility| disease)?\\b', '\\btransfusion( reactions?| compatibility)?\\b', '\\buniversal (donor|recipient)\\b', '\\bhaemolytic disease of the newborn\\b|\\bhemolytic disease of the newborn\\b', '\\b(cross[- ]?match\\w*)\\b'],
    avoid: ['\\bshock\\b', '\\bblood pressure\\b', '\\bsurgical\\b'],
  };

  const plt: Concept = {
    ...custom('phys-platelet-plug', 'Platelets and the plug: stopping a small cut', TH,
      ['platelet plug', 'platelets', 'thrombocytes', 'thrombocytopenia', 'bleeding time', 'haemostasis', 'hemostasis', 'vascular spasm', 'platelet function', 'platelet count', 'aspirin and bleeding'],
      K, { mode: 'platelets', plt: 250, fn: 1, min: 0 }, { position: [0, -0.02, 1.0], target: [0, -0.02, 0] },
      'A drawn small vessel with a cut. Play the minutes: the vessel narrows, platelets stick to the damaged wall and gather in a plug, and fibrin strengthens it. Lower the platelet count or their function (aspirin) and see the bleeding time lengthen.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('plt', 'Platelet count', 250, 5, 450, ' thousand/µL', 'Normal about 150 to 400.', 5),
        slider('fn', 'Platelet function', 1, 0.1, 1.2, '', '1 = normal; about 0.4 with aspirin.', 0.05),
        slider('min', 'Minute', 0, 0, 12, '', 'Play to run the minutes.', 0.1),
      ],
      predict: [
        { question: 'A person with a very low platelet count (30 thousand per µL) gets a small cut. What happens to the bleeding time?', options: ['It is much longer', 'It is normal', 'It is shorter'], answer: 0, explain: 'The platelet plug is the first seal of a small cut. With too few platelets the plug builds slowly and bleeding goes on for many minutes.', setup: { plt: 250, fn: 1, min: 0 }, reveal: { plt: 30, fn: 1, min: 12 } },
        { question: 'Does aspirin change the bleeding time?', options: ['Yes: it lengthens it by weakening the platelets', 'No', 'It shortens it'], answer: 0, explain: 'Aspirin blocks the platelets\' production of thromboxane A₂, a signal that makes them stick and gather, so the plug forms more slowly even though the count is normal.', setup: { plt: 250, fn: 1, min: 0 }, reveal: { plt: 250, fn: 0.4, min: 12 } },
      ],
      presets: [{ when: '\\b(aspirin|nsaid\\w*|ibuprofen|clopidogrel)\\b', values: { fn: 0.4 } }, { when: '\\b(thrombocytopeni\\w*|low platelet\\w*|itp)\\b', values: { plt: 30 } }] },
      [{ text: 'Haemostasis has three steps: vascular spasm, a platelet plug (platelets stick to damaged collagen, swell, release ADP and thromboxane A₂ and gather), and a blood clot; platelets number about 150,000 to 450,000 per microlitre; bleeding time is about 1 to 6 minutes; a low count or poor function lengthens it.', sourceIds: ['guyton12-ch36', 'openstax-ap2e-18-4'] },
       { text: 'The vessel, platelets and plug are drawn; how bleeding time grows as the count or function falls is a teaching curve computed by Ossevia, not a lab result.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bplatelets?( plug| count| function| aggregation| adhesion)?\\b', '\\bthrombocyt\\w+\\b', '\\bbleeding time\\b', '\\bha?emostasis\\b', '\\bvascular spasm\\b'],
    avoid: ['\\bwound healing\\b', '\\binflammatory phase\\b', '\\bcoagulation cascade\\b', '\\bclotting factors?\\b'],
  };

  const clot: Concept = {
    ...custom('phys-clotting-cascade', 'Blood clotting: the factors, and PT, aPTT and INR', TH,
      ['blood clotting', 'clotting cascade', 'coagulation cascade', 'coagulation', 'clotting factors', 'coagulation factors', 'prothrombin time', 'inr', 'aptt', 'haemophilia', 'hemophilia', 'warfarin', 'heparin', 'vitamin k', 'intrinsic pathway', 'extrinsic pathway', 'anticoagulants', 'clotting tests'],
      K, { mode: 'clotting', cond: 'warfarin', dose: 0.8 }, { position: [0, -0.04, 1.1], target: [0, -0.04, 0] },
      'Nine drawn clotting factors in the order they act, coloured by how much each is left. Pick a cause (warfarin, vitamin K lack, liver disease, heparin, haemophilia A or B, low or poorly working platelets) and read the prothrombin time, INR, aPTT and bleeding time.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('cond', 'Cause', 'warfarin', [['normal', 'Normal'], ['vitk', 'Vitamin K lack'], ['warfarin', 'Warfarin'], ['heparin', 'Heparin'], ['haemA', 'Haemophilia A (factor VIII)'], ['haemB', 'Haemophilia B (factor IX)'], ['liver', 'Liver disease'], ['platelet', 'Very low platelets'], ['aspirin', 'Aspirin']]),
        slider('dose', 'Drug dose', 0.8, 0, 1.5, '', 'For warfarin and heparin.', 0.05),
      ],
      predict: [
        { question: 'Which test is lengthened by warfarin first and most?', options: ['The prothrombin time (INR)', 'Bleeding time', 'The platelet count'], answer: 0, explain: 'Warfarin blocks the vitamin K step that finishes factors II, VII, IX and X. Factor VII is shortest-lived and is in the extrinsic pathway, so the prothrombin time and INR rise first.', setup: { cond: 'normal' }, reveal: { cond: 'warfarin', dose: 0.8 } },
        { question: 'In haemophilia A, which test is long and which is normal?', options: ['aPTT long, prothrombin time normal', 'Prothrombin time long, aPTT normal', 'Both long'], answer: 0, explain: 'Factor VIII works in the intrinsic pathway, which the aPTT tests; the prothrombin time tests the extrinsic and common pathways and stays normal.', setup: { cond: 'normal' }, reveal: { cond: 'haemA' } },
        { question: 'A person has normal PT and aPTT but a long bleeding time. Where is the fault likely to be?', options: ['The platelets', 'Factor VIII', 'Vitamin K'], answer: 0, explain: 'The clotting tests measure the factors. If those are normal and bleeding goes on, the platelet plug (number or function) is the likely cause.', setup: { cond: 'normal' }, reveal: { cond: 'platelet' } },
      ],
      presets: [
        { when: '\\b(warfarin|coumarin|inr)\\b', values: { cond: 'warfarin' } }, { when: '\\b(vitamin k)\\b', values: { cond: 'vitk' } }, { when: '\\b(heparin)\\b', values: { cond: 'heparin' } },
        { when: '\\b(hae?mophilia a|factor viii)\\b', values: { cond: 'haemA' } }, { when: '\\b(hae?mophilia b|christmas disease|factor ix)\\b', values: { cond: 'haemB' } }, { when: '\\b(hae?mophilia)\\b', values: { cond: 'haemA' } },
        { when: '\\b(liver)\\b', values: { cond: 'liver' } }, { when: '\\b(aspirin)\\b', values: { cond: 'aspirin' } }, { when: '\\b(thrombocytopeni\\w*)\\b', values: { cond: 'platelet' } },
      ] },
      [{ text: 'Clotting runs in three steps: a prothrombin activator forms by the extrinsic (tissue factor, factor VII) or intrinsic (factors XII, XI, IX, VIII) pathway; it turns prothrombin into thrombin; thrombin turns fibrinogen into fibrin threads that trap blood cells; vitamin K is needed for factors II, VII, IX and X; haemophilia A is a lack of factor VIII; heparin acts at once through antithrombin, and warfarin blocks vitamin K recycling over days.', sourceIds: ['guyton12-ch36'] },
       { text: 'The factors are drawn in order; the weight each has in the PT and aPTT, the normal times (about 12 and 30 seconds) and the drug effects are teaching values computed by Ossevia, and laboratories use their own reference ranges.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bblood clots?\\b', '\\b(blood )?clotting( cascade| factors?| tests?| pathway)?\\b', '\\bcoagulation( cascade| factors?| pathway| tests?)?\\b', '\\bprothrombin( time)?\\b', '\\b(pt|aptt|inr)\\b', '\\bha?emophilia( a| b)?\\b', '\\b(warfarin|heparin|anticoagulants?|blood thinners?)\\b', '\\bvitamin k\\b', '\\b(intrinsic|extrinsic|common) pathway\\b', '\\bfibrin(ogen)?\\b'],
    avoid: ['\\bwound healing\\b', '\\binflammatory phase\\b', '\\bplatelet plug\\b', '\\bbleeding time\\b'],
  };

  const all = [ery, visc, wbc, infl, ab, allergy, grp, plt, clot];
  for (const c of all) c.clinical = NOTES[c.id];
  for (const id of ['phys-local-blood-flow', 'phys-shock', 'phys-fluid-compartments']) {
    const c = pack.concepts.find((x) => x.id === id);
    if (c && !(c.alsoOn ?? []).includes(TH)) c.alsoOn = [...(c.alsoOn ?? []), TH];
  }
  return all;
}
