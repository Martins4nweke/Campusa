// Physiology P5 (body fluids and kidneys): ten concepts and three links. Benchmark: Guyton and Hall, Textbook of Medical
// Physiology, 12th ed. (2011), chapters 25 to 31, cited by chapter for facts and normal values only. All wording, questions,
// drawings and graphs are Ossevia's own; every curve (glomerular filtration, autoregulation, the tubule, clearance and the
// glucose transport maximum, the medullary gradient, the water balance course, the hormone curves, the acid–base graph and
// the diuretic effects) is computed by physKidneyModel.ts, never redrawn from a figure (owner's copyright rule, 16 Nov 2026).
// Open cross-check: OpenStax Anatomy and Physiology 2e (cited by name only). P0's fluid compartments, P4's long-term
// pressure control and P1's sodium–potassium pump are linked here with alsoOn, not repeated.
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

const G = (ch: number, title: string) => ({ id: `guyton12-ch${ch}`, citation: `Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter ${ch}: ${title}. Saunders Elsevier (benchmark for facts and values; nothing reproduced).` });
const OS = (id: string, sec: string, title: string, slug: string) => ({ id, citation: `Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section ${sec}: ${title}. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/${slug}` });
export const PHYS_P5_SOURCES = [
  G(25, 'The body fluid compartments: extracellular and intracellular fluids; edema'),
  G(26, 'Urine formation by the kidneys: I. Glomerular filtration, renal blood flow, and their control'),
  G(27, 'Urine formation by the kidneys: II. Tubular reabsorption and secretion'),
  G(28, 'Urine concentration and dilution; regulation of extracellular fluid osmolarity and sodium concentration'),
  G(29, 'Renal regulation of potassium, calcium, phosphate, and magnesium; integration of renal mechanisms for control of blood volume and extracellular fluid volume'),
  G(30, 'Acid–base regulation'),
  G(31, 'Diuretics, kidney diseases'),
  OS('openstax-ap2e-25-5', '25.5', 'Physiology of urine formation', '25-5-physiology-of-urine-formation'),
  OS('openstax-ap2e-25-6', '25.6', 'Tubular reabsorption', '25-6-tubular-reabsorption'),
  OS('openstax-ap2e-25-8', '25.8', 'Endocrine regulation of kidney function', '25-8-endocrine-regulation-of-kidney-function'),
  OS('openstax-ap2e-26-4', '26.4', 'Acid–base balance', '26-4-acid-base-balance'),
];

const NOTES: Record<string, string> = {
  'phys-nephron': 'Kidney function matters for exercise and drug prescribing: check renal function before loading a person with renal disease, and remember that dehydration in hot gyms and long events strains the kidneys.',
  'phys-gfr': 'GFR is the standard measure of kidney function (estimated from creatinine). Low GFR affects drug doses, fluid tolerance and exercise capacity; strenuous exercise and dehydration lower renal blood flow for a while.',
  'phys-renal-autoregulation': 'Autoregulation protects the kidneys from everyday swings in pressure, but below about 75 mmHg (shock, heavy bleeding, over-treated hypertension) GFR and urine output fall: falling urine output is an early warning sign.',
  'phys-tubular-transport': 'Glucose in the urine means the transport maximum has been passed (uncontrolled diabetes, or SGLT2-inhibitor drugs, which block glucose reabsorption on purpose); dehydration risk rises with heavy glycosuria.',
  'phys-renal-clearance': 'Creatinine-based estimates of GFR depend on muscle mass: they overestimate kidney function in people with very little muscle (older, frail, after spinal cord injury) and underestimate it in very muscular people.',
  'phys-countercurrent': 'Older people concentrate urine less well and feel less thirst, so they dehydrate more easily in heat or illness; a loop diuretic also stops the kidney concentrating urine, so fluid losses rise.',
  'phys-water-balance-adh': 'Encourage regular drinking in older clients, in heat and during long exercise, but beware drinking far more than is lost: exercise-associated hyponatraemia comes from too much water, especially when ADH stays high.',
  'phys-raas-sodium-potassium': 'People on ACE inhibitors, angiotensin blockers or potassium-sparing diuretics can develop high potassium; those on loop or thiazide diuretics low potassium, which causes weakness and cramps. Watch for dizziness on standing with these drugs.',
  'phys-acid-base': 'Hyperventilation (anxiety, pain) causes respiratory alkalosis with tingling and cramps; COPD with CO₂ retention causes respiratory acidosis, compensated by the kidneys over days. Breathing exercises change PCO₂ within minutes.',
  'phys-diuretics': 'Diuretics are common in heart failure and hypertension: expect more urine, watch for dehydration, dizziness on standing and low potassium (cramps, weakness, palpitations), and plan sessions around the timing of the dose.',
};

export function addPhysiologyP5(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P5_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · Body fluids and kidneys';
  const REAL = 'Real Z-Anatomy kidneys, adrenal glands, renal vessels and lungs; every number and curve is computed by Ossevia\'s kidney model using teaching constants.';
  const DRAWN = 'A drawn nephron, glomerulus or loop of Henle (not to scale); every number and curve is computed by Ossevia\'s kidney model using teaching constants.';
  const K = 'phys-kidney';
  const NEPH: Cam = { position: [0.03, -0.03, 1.3], target: [0.03, -0.03, 0.0] };
  void CAM;

  const nephron: Concept = {
    ...custom('phys-nephron', 'The nephron: following the filtrate from glomerulus to collecting duct', TH,
      ['nephron', 'the nephron', 'structure of the nephron', 'urine formation', 'formation of urine', 'proximal convoluted tubule', 'proximal tubule', 'loop of henle', 'distal convoluted tubule', 'collecting duct', 'renal tubule', 'bowmans capsule', 'bowman\'s capsule', 'renal corpuscle', 'cortex and medulla of the kidney'],
      K, { mode: 'nephron', adh: 0.5, at: 0.2 }, { position: [-0.04, 0.0, 1.1], target: [-0.04, 0.0, 0.0] },
      'A real kidney beside one of its million nephrons, drawn large. Follow the filtrate from Bowman\'s capsule through the proximal tubule, the loop of Henle, the distal tubule and the collecting duct, and see how much fluid is left and how concentrated it is at each point. Turn ADH up or down.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('adh', 'ADH', 0.5, 0, 1, '', '0 = none, 1 = maximum.', 0.05),
        slider('at', 'Point along the nephron', 0.2, 0, 1, '', '0 = Bowman\'s capsule, 1 = end of the collecting duct.', 0.01),
      ],
      predict: [
        { question: 'About 180 L of filtrate is formed each day. Where is most of it taken back?', options: ['The proximal tubule (about two thirds)', 'The collecting duct', 'The bladder'], answer: 0, explain: 'The proximal tubule reabsorbs about 65% of the filtered water and sodium and nearly all the glucose and amino acids; the later parts handle smaller, more finely controlled amounts.', setup: { at: 0.05 }, reveal: { at: 0.32 } },
        { question: 'What is the osmolality of the fluid leaving the thick ascending limb?', options: ['Dilute, well below plasma (about 100 to 200 mOsm/kg)', 'The same as plasma', 'Very concentrated'], answer: 0, explain: 'The thick ascending limb pumps salt out but is impermeable to water, so its fluid becomes dilute whatever the ADH level; the medulla around it becomes salty.', setup: { at: 0.4 }, reveal: { at: 0.64 } },
      ],
      presets: [
        { when: '\\bproximal\\b', values: { at: 0.2 } },
        { when: '\\b(loop of henle|descending limb)\\b', values: { at: 0.4 } },
        { when: '\\bascending limb\\b', values: { at: 0.55 } },
        { when: '\\bdistal\\b', values: { at: 0.68 } },
        { when: '\\bcollecting duct\\w*\\b', values: { at: 0.9 } },
        { when: '\\b(dilute urine|water diuresis|no adh)\\b', values: { adh: 0 } },
        { when: '\\b(concentrated urine|dehydrat\\w*|maximum adh)\\b', values: { adh: 1 } },
      ] },
      [{ text: 'Each kidney has about a million nephrons; GFR is about 125 mL/min (180 L/day) and urine about 1 to 1.5 L/day; the proximal tubule reabsorbs about 65% of the filtered sodium and water and nearly all the glucose and amino acids, the loop about 25% of the sodium (the thin descending limb is permeable to water, the thick ascending limb is not), the early distal tubule about 5%, and the collecting ducts the final adjustment under aldosterone and ADH; urine ranges from about 50 to 1200 mOsm/kg.', sourceIds: ['guyton12-ch26', 'guyton12-ch27', 'guyton12-ch28'] },
       { text: 'Urine is formed by filtration, reabsorption and secretion along the nephron.', sourceIds: ['openstax-ap2e-25-5'] },
       { text: 'The nephron is drawn, not to scale; the share each segment takes back is a teaching value set to the textbook percentages.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bnephrons?\\b', '\\burine formation\\b|\\bformation of urine\\b', '\\b(proximal|distal) (convoluted )?tubules?\\b', '\\bloop of henle\\b', '\\bcollecting ducts?\\b', '\\bbowman\\W?s? capsule\\b', '\\brenal (corpuscle|tubules?)\\b'],
    avoid: ['\\bcountercurrent\\b', '\\bdiuretic\\w*\\b'],
  };

  const gfr: Concept = {
    ...custom('phys-gfr', 'Glomerular filtration rate: the forces and the two arterioles', TH,
      ['glomerular filtration', 'glomerular filtration rate', 'gfr', 'glomerular filtration pressure', 'net filtration pressure in the glomerulus', 'afferent arteriole', 'efferent arteriole', 'filtration fraction', 'renal blood flow', 'renal plasma flow', 'glomerular capillary pressure', 'glomerular filtration coefficient'],
      K, { mode: 'gfr', pa: 100, ra: 1, re: 1, prot: 7.4, pb: 18, kf: 1 }, { position: [0.0, 0.0, 0.62], target: [0.0, 0.0, 0.0] },
      'A glomerulus in Bowman\'s capsule with its afferent and efferent arterioles, drawn. Change the arterial pressure, the tone of each arteriole, the plasma protein, the pressure in Bowman\'s capsule and the filtration coefficient, and see the glomerular pressure, the forces along the capillary and the GFR they produce.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('pa', 'Arterial pressure', 100, 40, 200, ' mmHg'),
        slider('ra', 'Afferent arteriole tone', 1, 0.4, 3, ' × normal', 'Higher = narrower.', 0.05),
        slider('re', 'Efferent arteriole tone', 1, 0.4, 4, ' × normal', 'Higher = narrower.', 0.05),
        slider('prot', 'Plasma protein', 7.4, 3, 10, ' g/dL', undefined, 0.1),
        slider('pb', 'Bowman\'s capsule pressure', 18, 5, 50, ' mmHg', 'Rises when the urinary tract is blocked.'),
        slider('kf', 'Filtration coefficient', 1, 0.2, 2, ' × normal', 'Falls when glomeruli are lost or thickened.', 0.05),
      ],
      predict: [
        { question: 'The afferent arteriole narrows (as with strong sympathetic drive). What happens to GFR?', options: ['It falls', 'It rises', 'It does not change'], answer: 0, explain: 'A narrower afferent arteriole drops more pressure before the glomerulus and lets less blood through, so glomerular pressure and GFR both fall.', setup: { ra: 1 }, reveal: { ra: 1.3 } },
        { question: 'The efferent arteriole narrows moderately (as with angiotensin II). What happens to GFR?', options: ['It rises a little', 'It falls sharply', 'It stays the same'], answer: 0, explain: 'Narrowing the outflow raises glomerular pressure, so GFR rises a little even though blood flow falls. Very strong constriction lowers GFR again because the protein left behind pulls fluid back.', setup: { re: 1 }, reveal: { re: 1.8 } },
      ],
      presets: [
        { when: '\\b(urinary (tract )?obstruction|ureteric (stone|obstruction)|kidney stone|prostat\\w*)\\b', values: { pb: 25 } },
        { when: '\\b(sympathetic|afferent (constriction|vasoconstriction))\\b', values: { ra: 1.3 } },
        { when: '\\b(angiotensin ii|efferent (constriction|vasoconstriction))\\b', values: { re: 1.8 } },
        { when: '\\b(hypoprotein\\w*|hypoalbumin\\w*|low plasma protein)\\b', values: { prot: 6 } },
        { when: '\\b(dehydrat\\w*|high plasma protein)\\b', values: { prot: 8.5 } },
        { when: '\\b(chronic kidney disease|glomerulonephritis|diabetic nephropathy|loss of nephrons)\\b', values: { kf: 0.45 } },
      ] },
      [{ text: 'GFR is about 125 mL/min and renal blood flow about 1100 mL/min (about 22% of cardiac output), a filtration fraction of about 0.2; glomerular hydrostatic pressure about 60 mmHg, Bowman\'s capsule about 18, plasma colloid osmotic pressure about 28 rising to about 36 along the capillary, net about 10 mmHg; the filtration coefficient is about 12.5 mL/min per mmHg; afferent constriction lowers GFR, moderate efferent constriction raises it slightly and strong efferent constriction lowers it.', sourceIds: ['guyton12-ch26'] },
       { text: 'Glomerular filtration depends on net filtration pressure across the glomerular capillaries.', sourceIds: ['openstax-ap2e-25-5'] },
       { text: 'GFR is computed by integrating filtration along the capillary (Landis–Pappenheimer oncotic pressure); this model\'s oncotic pressure rises a little more steeply, giving a net pressure of about 6 rather than 10 mmHg; the glomerulus is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bglomerular filtration( rate)?\\b', '\\bgfr\\b', '\\b(afferent|efferent) arteriol\\w*( (constriction|dilat\\w*|tone|narrowing))?\\b', '\\bbowman\\W?s? capsule (hydrostatic )?pressure\\b', '\\bfiltration fraction\\b', '\\brenal (blood|plasma) flow\\b'],
    avoid: ['\\bclearance\\b', '\\bautoregulat\\w*\\b', '\\bcreatinine\\b'],
  };

  const auto: Concept = {
    ...custom('phys-renal-autoregulation', 'Renal autoregulation: holding GFR steady as pressure changes', TH,
      ['renal autoregulation', 'autoregulation of gfr', 'autoregulation of renal blood flow', 'tubuloglomerular feedback', 'macula densa', 'juxtaglomerular apparatus', 'myogenic response in the kidney', 'renal myogenic mechanism'],
      K, { mode: 'autoreg', pa: 100, auto: true }, { position: [0.0, 0.0, 0.62], target: [0.0, 0.0, 0.0] },
      'A drawn glomerulus with the macula densa beside its afferent arteriole. Raise or lower the arterial pressure and watch the afferent arteriole narrow or widen to keep GFR and renal blood flow steady; switch autoregulation off to see GFR follow pressure.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('pa', 'Arterial pressure', 100, 40, 220, ' mmHg', 'Play to sweep it.'),
        { id: 'auto', label: 'Autoregulation working', kind: 'toggle', default: true },
      ],
      predict: [
        { question: 'Arterial pressure rises from 100 to 150 mmHg. What happens to GFR?', options: ['It stays nearly the same', 'It rises by half', 'It doubles'], answer: 0, explain: 'The extra NaCl reaching the macula densa and the stretch of the afferent arteriole make it narrow, so glomerular pressure barely changes: GFR is autoregulated between about 75 and 160 mmHg.', setup: { pa: 100, auto: true }, reveal: { pa: 150, auto: true } },
        { question: 'Arterial pressure falls to 60 mmHg (shock). What happens to GFR?', options: ['It falls steeply: below the autoregulatory range', 'It stays at 125', 'It rises'], answer: 0, explain: 'The afferent arteriole is already fully relaxed below about 75 mmHg, so GFR falls with pressure and urine output drops: one reason a falling urine output is a sign of shock.', setup: { pa: 100 }, reveal: { pa: 60 } },
      ],
      presets: [
        { when: '\\b(shock|hypotension|haemorrhage|hemorrhage)\\b', values: { pa: 60 } },
        { when: '\\b(hypertension|high (blood )?pressure)\\b', values: { pa: 160 } },
        { when: '\\b(tubuloglomerular|macula densa)\\b', values: { pa: 130 } },
      ] },
      [{ text: 'GFR and renal blood flow are autoregulated between about 75 and 160 mmHg by tubuloglomerular feedback (the macula densa senses NaCl delivered to the early distal tubule, dilating the afferent arteriole and releasing renin when it falls, angiotensin II then constricting the efferent arteriole) and by the myogenic response of the afferent arteriole; urine output still rises with pressure.', sourceIds: ['guyton12-ch26'] },
       { text: 'Myogenic and tubuloglomerular feedback mechanisms keep renal blood flow and GFR fairly constant.', sourceIds: ['openstax-ap2e-25-5'] },
       { text: 'The afferent tone is computed to hold GFR near 125 mL/min within limits of 0.4 to 2.6 times normal (teaching values); the glomerulus is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\brenal autoregulation\\b', '\\bautoregulation of (gfr|renal blood flow|glomerular filtration)\\b', '\\btubuloglomerular feedback\\b', '\\bmacula densa\\b', '\\bjuxtaglomerular\\b'],
    avoid: ['\\b(cerebral|coronary|muscle) autoregulation\\b'],
  };

  const tubular: Concept = {
    ...custom('phys-tubular-transport', 'Tubular reabsorption and secretion: what goes where along the tubule', TH,
      ['tubular reabsorption', 'tubular secretion', 'reabsorption and secretion', 'proximal tubular reabsorption', 'sodium reabsorption', 'glucose reabsorption', 'reabsorption of glucose', 'potassium secretion', 'bicarbonate reabsorption', 'urea reabsorption', 'tubular fluid to plasma ratio', 'sglt2', 'glycosuria'],
      K, { mode: 'tubule', sub: 'na', adh: 0.5, glu: 100 }, NEPH,
      'The nephron with arrows showing where a chosen substance is taken back (green) or secreted (red), and how much of it is left after each part. Pick sodium, water, potassium, bicarbonate, glucose, urea, creatinine or inulin; raise the plasma glucose to pass the transport maximum.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('sub', 'Substance', 'na', [['na', 'Sodium'], ['water', 'Water'], ['k', 'Potassium'], ['hco3', 'Bicarbonate'], ['glucose', 'Glucose'], ['urea', 'Urea'], ['creat', 'Creatinine'], ['inulin', 'Inulin']]),
        slider('adh', 'ADH', 0.5, 0, 1, '', undefined, 0.05),
        slider('glu', 'Plasma glucose', 100, 50, 600, ' mg/dL', undefined, 10),
      ],
      predict: [
        { question: 'Where is filtered glucose reabsorbed, and how much is normally excreted?', options: ['All in the proximal tubule; none excreted', 'Half in the loop; half excreted', 'In the collecting duct; a little excreted'], answer: 0, explain: 'Sodium–glucose co-transporters in the proximal tubule take it all back, as long as the filtered load stays below the transport maximum (about 375 mg/min).', setup: { sub: 'glucose', glu: 100 }, reveal: { sub: 'glucose', glu: 100 } },
        { question: 'Plasma glucose rises to 400 mg/dL (uncontrolled diabetes). What happens?', options: ['Glucose appears in the urine', 'All is still reabsorbed', 'Glucose is secreted'], answer: 0, explain: 'The filtered load now exceeds the transport maximum, so the excess passes on and is excreted, taking water with it (osmotic diuresis).', setup: { sub: 'glucose', glu: 100 }, reveal: { sub: 'glucose', glu: 400 } },
      ],
      presets: [
        { when: '\\b(glucose|glycosuria|sglt2?|diabet\\w*)\\b', values: { sub: 'glucose' } },
        { when: '\\b(diabetes mellitus|hyperglyc\\w*|glycosuria)\\b', values: { sub: 'glucose', glu: 400 } },
        { when: '\\bpotassium\\b', values: { sub: 'k' } },
        { when: '\\bbicarbonate\\b', values: { sub: 'hco3' } },
        { when: '\\burea\\b', values: { sub: 'urea' } },
        { when: '\\bwater reabsorption\\b', values: { sub: 'water' } },
      ] },
      [{ text: 'About 180 L of water, about 25,560 mEq of sodium and about 180 g of glucose are filtered each day; about 65% of sodium and water is reabsorbed in the proximal tubule, about 25% of sodium in the thick ascending limb, about 5% in the early distal tubule and the rest controlled in the collecting ducts; glucose is reabsorbed by secondary active transport up to a transport maximum; about half the urea is reabsorbed; potassium excretion is set mainly by secretion in the late distal tubule and collecting ducts.', sourceIds: ['guyton12-ch27'] },
       { text: 'Most reabsorption happens in the proximal convoluted tubule, with fine regulation in the distal tubule and collecting ducts.', sourceIds: ['openstax-ap2e-25-6'] },
       { text: 'The share each part takes back is a teaching value set to the textbook percentages; the nephron is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\btubular (reabsorption|secretion|transport)\\b', '\\breabsorption and secretion\\b', '\\b(sodium|glucose|bicarbonate|urea) reabsorption\\b|\\breabsorption of (sodium|glucose|bicarbonate|urea|water)\\b', '\\bpotassium secretion\\b', '\\bsglt2?\\b', '\\bglycosuria\\b'],
    avoid: ['\\bclearance\\b', '\\bdiuretic\\w*\\b'],
  };

  const clear: Concept = {
    ...custom('phys-renal-clearance', 'Renal clearance: inulin, creatinine, PAH and glucose', TH,
      ['renal clearance', 'clearance', 'inulin clearance', 'creatinine clearance', 'pah clearance', 'para-aminohippuric acid', 'estimated gfr', 'egfr', 'renal threshold for glucose', 'glucose threshold', 'tubular maximum', 'effective renal plasma flow', 'splay'],
      K, { mode: 'clearance', sub: 'inulin', glu: 100, gfr: 1 }, NEPH,
      'A nephron with the chosen substance shown as purple dots, and the clearance computed from how much reaches the urine. Compare inulin, creatinine, PAH, urea, glucose, sodium and potassium; raise the plasma glucose to see the threshold and transport maximum; lower the GFR to mimic kidney disease.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('sub', 'Substance', 'inulin', [['inulin', 'Inulin'], ['creat', 'Creatinine'], ['pah', 'PAH'], ['urea', 'Urea'], ['glucose', 'Glucose'], ['na', 'Sodium'], ['k', 'Potassium']]),
        slider('glu', 'Plasma glucose', 100, 50, 600, ' mg/dL', undefined, 10),
        slider('gfr', 'GFR', 1, 0.2, 1.5, ' × normal', undefined, 0.05),
      ],
      predict: [
        { question: 'Why is inulin clearance used to measure GFR?', options: ['It is filtered freely and neither reabsorbed nor secreted', 'It is fully secreted', 'It is fully reabsorbed'], answer: 0, explain: 'Everything filtered reaches the urine and nothing else is added, so the volume of plasma it clears each minute equals the volume filtered.', setup: { sub: 'inulin' }, reveal: { sub: 'inulin' } },
        { question: 'PAH clearance is about 585 mL/min, far above GFR. Why?', options: ['It is filtered and also secreted, so nearly all of it leaves in one pass', 'It is reabsorbed', 'The kidney makes it'], answer: 0, explain: 'The proximal tubule secretes PAH so efficiently that about 90% is removed from the plasma in a single pass: its clearance estimates renal plasma flow.', setup: { sub: 'inulin' }, reveal: { sub: 'pah' } },
      ],
      presets: [
        { when: '\\binulin\\b', values: { sub: 'inulin' } },
        { when: '\\b(creatinine|egfr|estimated gfr)\\b', values: { sub: 'creat' } },
        { when: '\\b(pah|para-?aminohippur\\w*|renal plasma flow)\\b', values: { sub: 'pah' } },
        { when: '\\b(glucose threshold|renal threshold|transport maximum|tubular maximum|splay|glycosuria)\\b', values: { sub: 'glucose', glu: 300 } },
        { when: '\\b(chronic kidney disease|renal failure|kidney failure)\\b', values: { sub: 'creat', gfr: 0.35 } },
      ] },
      [{ text: 'Clearance is the volume of plasma cleared of a substance each minute (urine concentration × urine flow ÷ plasma concentration); inulin clearance equals GFR (about 125 mL/min); creatinine clearance slightly exceeds it because a little is secreted; PAH clearance (about 585 mL/min) estimates renal plasma flow (about 650) because about 90% is extracted; glucose is normally not excreted, appearing above a plasma level of about 200 mg/dL, with a transport maximum of about 375 mg/min.', sourceIds: ['guyton12-ch27'] },
       { text: 'Clearances are computed from Ossevia\'s tubule model; the glucose curve uses a smooth (non-rectangular) maximum to show splay, a teaching shape; the nephron is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(renal|inulin|creatinine|pah|urea|glucose|sodium) clearance\\b[^.]{0,40}', '\\bclearance of\\b', '\\b(transport|tubular) maximum\\b', '\\b(renal|glucose) threshold\\b', '\\begfr\\b|\\bestimated gfr\\b'],
    avoid: ['\\bairway clearance\\b', '\\bmucociliary\\b', '\\b(sputum|secretion) clearance\\b'],
  };

  const counter: Concept = {
    ...custom('phys-countercurrent', 'Concentrating the urine: the countercurrent multiplier', TH,
      ['countercurrent multiplier', 'countercurrent mechanism', 'countercurrent exchange', 'concentrating the urine', 'urine concentration', 'concentrated urine', 'dilute urine', 'medullary osmotic gradient', 'medullary interstitium', 'vasa recta', 'urea recycling', 'obligatory urine volume', 'maximum urine concentration'],
      K, { mode: 'countercurrent', adh: 1, pump: 100, vasa: 1 }, NEPH,
      'The loop of Henle and collecting duct in a medulla coloured by its osmolality. The thick ascending limb pumps salt out (orange) while water leaves the descending limb and, with ADH, the collecting duct (blue). Change ADH, the strength of the salt pump and the medullary blood flow, and see the gradient and the urine.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('adh', 'ADH', 1, 0, 1, '', undefined, 0.05),
        slider('pump', 'Thick ascending limb pumping', 100, 0, 130, '%', 'A loop diuretic lowers it.', 5),
        slider('vasa', 'Medullary blood flow', 1, 0.3, 4, ' × normal', 'Faster flow washes the gradient out.', 0.1),
      ],
      predict: [
        { question: 'The salt pump of the thick ascending limb is blocked (a loop diuretic). What happens to the maximum urine concentration?', options: ['It falls: the medullary gradient collapses', 'It rises', 'It does not change'], answer: 0, explain: 'The gradient is built by that pump; without it the medulla approaches plasma osmolality and ADH has nothing to concentrate the urine against.', setup: { pump: 100 }, reveal: { pump: 10 } },
        { question: 'ADH is absent. What is the urine like?', options: ['Large volume, very dilute (about 50 mOsm/kg)', 'Small volume, concentrated', 'Normal'], answer: 0, explain: 'The fluid leaving the loop is dilute; without ADH the collecting ducts stay impermeable to water and it stays dilute, so a lot of water is lost.', setup: { adh: 1 }, reveal: { adh: 0 } },
      ],
      presets: [
        { when: '\\b(loop diuretic|furosemide|frusemide|bumetanide)\\b', values: { pump: 10 } },
        { when: '\\b(diabetes insipidus|no adh|water diuresis|dilute urine)\\b', values: { adh: 0 } },
        { when: '\\bvasa recta\\b', values: { vasa: 2.5 } },
        { when: '\\b(dehydrat\\w*|concentrated urine|maximum (urine )?concentration|obligatory urine)\\b', values: { adh: 1 } },
      ] },
      [{ text: 'The thick ascending limb pumps NaCl into the medullary interstitium while staying impermeable to water, creating about 200 mOsm/kg of difference at each level, which countercurrent flow multiplies to about 1200 to 1400 mOsm/kg at the papillary tip; urea recycled with ADH supplies about 40 to 50% of the inner medullary osmolality; the vasa recta act as countercurrent exchangers and preserve the gradient; ADH lets the collecting ducts equilibrate with it; urine ranges from about 50 to 1200 mOsm/kg and the obligatory urine volume is about 0.5 L/day.', sourceIds: ['guyton12-ch28'] },
       { text: 'The gradient comes from a stepwise countercurrent model run to a steady state, with vasa recta washout and a urea term growing with ADH (teaching values); the loop and medulla are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bcountercurrent\\b', '\\bconcentrat\\w* (of )?(the )?urine\\b|\\burine concentration\\b', '\\b(concentrated|dilute) urine\\b', '\\bmedullary (osmotic )?(gradient|interstitium|osmolality)\\b', '\\bvasa recta\\b', '\\burea recycling\\b', '\\bobligatory urine\\b'],
    avoid: ['\\bcountercurrent heat\\b'],
  };

  const water: Concept = {
    ...custom('phys-water-balance-adh', 'Water balance: osmoreceptors, ADH and thirst', TH,
      ['water balance', 'adh', 'antidiuretic hormone', 'vasopressin', 'thirst', 'osmoreceptors', 'plasma osmolality', 'plasma sodium concentration', 'hyponatraemia', 'hyponatremia', 'hypernatraemia', 'hypernatremia', 'siadh', 'syndrome of inappropriate adh', 'diabetes insipidus', 'water diuresis', 'water intoxication'],
      K, { mode: 'water', event: 'drink', thirst: true, hour: 3 }, { position: [0.0, 0.06, 1.0], target: [0.0, 0.06, 0.0] },
      'The real kidneys with a drawn hypothalamus and pituitary. Drink a litre, sweat, go without water, or switch ADH on or off for good, and follow plasma sodium, ADH, thirst and the urine hour by hour for two days.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('event', 'What happens at hour 1', 'drink', [['drink', 'Drink 1 L of water'], ['sweat', 'Sweat 2 L'], ['nowater', 'No water to drink'], ['siadh', 'Too much ADH (SIADH)'], ['di', 'No ADH (diabetes insipidus)'], ['saline', 'Infuse 1 L of normal saline'], ['none', 'Nothing']]),
        { id: 'thirst', label: 'Thirst working and water available', kind: 'toggle', default: true },
        slider('hour', 'Hour', 3, 0, 48, ' h', undefined, 0.25),
      ],
      predict: [
        { question: 'A person drinks 1 L of water quickly. What happens over the next 2 to 3 hours?', options: ['ADH falls and a large volume of dilute urine excretes the water', 'ADH rises and the water is kept', 'Nothing'], answer: 0, explain: 'The water lowers plasma osmolality slightly; the osmoreceptors cut ADH release, the collecting ducts stop taking water back, and dilute urine flows until the excess is gone.', setup: { event: 'drink', hour: 0.5 }, reveal: { event: 'drink', hour: 2.5 } },
        { question: 'ADH is missing (central diabetes insipidus) and the person cannot drink. What happens to plasma sodium?', options: ['It rises steadily (hypernatraemia)', 'It falls', 'It stays normal'], answer: 0, explain: 'Without ADH several litres of dilute urine are lost a day; with thirst and water available sodium stays near normal, but without water it climbs.', setup: { event: 'di', thirst: true, hour: 24 }, reveal: { event: 'di', thirst: false, hour: 24 } },
      ],
      presets: [
        { when: '\\b(drink\\w*|water load|water intoxication|exercise[- ]associated hyponatr\\w*)\\b', values: { event: 'drink' } },
        { when: '\\b(sweat\\w*|exercise in (the )?heat)\\b', values: { event: 'sweat' } },
        { when: '\\b(dehydrat\\w*|water deprivation|no water)\\b', values: { event: 'nowater', hour: 24 } },
        { when: '\\b(siadh|inappropriate adh)\\b', values: { event: 'siadh', hour: 48 } },
        { when: '\\b(diabetes insipidus|hypernatr\\w*)\\b', values: { event: 'di', hour: 24 } },
        { when: '\\b(normal saline|isotonic saline|0\\.9%)\\b', values: { event: 'saline' } },
      ] },
      [{ text: 'Plasma osmolality (about 282 to 290 mOsm/L) and sodium (about 142 mEq/L) are held within about ±2% by the osmoreceptor–ADH system and thirst; ADH from the posterior pituitary makes the collecting ducts permeable to water; thirst is triggered when sodium rises about 2 mEq/L above normal; without ADH (diabetes insipidus) large volumes of dilute urine are lost, and too much ADH (SIADH) causes water retention and hyponatraemia.', sourceIds: ['guyton12-ch28'] },
       { text: 'Total body water is about 60% of body weight (about 42 L in a 70 kg adult).', sourceIds: ['guyton12-ch25'] },
       { text: 'ADH (antidiuretic hormone) increases water reabsorption in the collecting ducts.', sourceIds: ['openstax-ap2e-25-8'] },
       { text: 'The hour-by-hour course, ADH and thirst set points, drinking and loss rates are teaching values; the hypothalamus and pituitary are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bwater balance\\b', '\\b(adh|antidiuretic hormone|vasopressin)\\b', '\\bthirst\\b', '\\bosmoreceptors?\\b', '\\bhypo?natr(a)?emia\\b|\\bhypernatr(a)?emia\\b', '\\bsiadh\\b', '\\bdiabetes insipidus\\b', '\\bplasma osmolality\\b', '\\b(adh|antidiuretic hormone|vasopressin) (increases|raises|promotes|controls|regulates) water (reabsorption|retention)\\b'],
    avoid: ['\\bcountercurrent\\b', '\\bdiabetes mellitus\\b'],
  };

  const raas: Concept = {
    ...custom('phys-raas-sodium-potassium', 'Sodium, potassium and the renin–angiotensin–aldosterone system', TH,
      ['renin angiotensin aldosterone system', 'renin-angiotensin-aldosterone system', 'raas', 'renin', 'angiotensin ii', 'aldosterone', 'aldosterone and potassium', 'potassium balance', 'sodium balance', 'conns syndrome', 'conn\'s syndrome', 'addisons disease', 'addison\'s disease', 'primary aldosteronism', 'ace inhibitors and potassium'],
      K, { mode: 'raas', salt: 1, kin: 1, cond: 'normal' }, { position: [0.0, 0.02, 0.8], target: [0.0, 0.02, 0.0] },
      'The real kidneys and adrenal glands, coloured by renin and aldosterone. Change salt and potassium intake, or choose an ACE inhibitor, aldosterone excess or lack, or a narrowed renal artery, and see renin, angiotensin II, aldosterone, plasma potassium and pressure settle.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('salt', 'Salt intake', 1, 0.1, 6, ' × normal', undefined, 0.1),
        slider('kin', 'Potassium intake', 1, 0.3, 3, ' × normal', undefined, 0.1),
        ch('cond', 'Condition', 'normal', [['normal', 'Normal'], ['ace', 'ACE inhibitor'], ['conn', 'Aldosterone excess (Conn\'s)'], ['addison', 'Aldosterone lacking (Addison\'s)'], ['stenosis', 'Narrowed renal artery']]),
      ],
      predict: [
        { question: 'Salt intake rises five times. What happens to renin and aldosterone?', options: ['Both fall, so the kidneys excrete the extra sodium', 'Both rise', 'They do not change'], answer: 0, explain: 'More salt expands volume slightly and raises NaCl at the macula densa: renin, angiotensin II and aldosterone fall, sodium reabsorption falls and excretion rises to match intake, with little change in pressure.', setup: { salt: 1 }, reveal: { salt: 5 } },
        { question: 'An adrenal tumour makes too much aldosterone (Conn\'s syndrome). What happens to plasma potassium?', options: ['It falls (hypokalaemia)', 'It rises', 'It stays at 4.2'], answer: 0, explain: 'Aldosterone drives potassium secretion in the collecting ducts; with too much of it potassium is lost and plasma potassium falls, while sodium retention raises pressure and suppresses renin.', setup: { cond: 'normal' }, reveal: { cond: 'conn' } },
      ],
      presets: [
        { when: '\\b(high[- ]salt|salt load)\\b', values: { salt: 5 } },
        { when: '\\b(low[- ]salt|salt restriction|sodium depletion)\\b', values: { salt: 0.2 } },
        { when: '\\b(ace inhibitor|angiotensin receptor block\\w*|arb)\\b', values: { cond: 'ace' } },
        { when: '\\b(conn\\W?s|primary aldosteronism|hyperaldosteron\\w*)\\b', values: { cond: 'conn' } },
        { when: '\\b(addison\\W?s|adrenal insufficiency|hypoaldosteron\\w*)\\b', values: { cond: 'addison' } },
        { when: '\\b(renal artery stenosis|renovascular)\\b', values: { cond: 'stenosis' } },
        { when: '\\b(high[- ]potassium|potassium load|hyperkal\\w*)\\b', values: { kin: 2.5 } },
        { when: '\\b(low[- ]potassium|hypokal\\w*)\\b', values: { kin: 0.4 } },
      ] },
      [{ text: 'Renin from the juxtaglomerular cells converts angiotensinogen to angiotensin I, converted to angiotensin II mainly in the lungs; angiotensin II constricts arterioles (especially efferent), raises sodium reabsorption, stimulates aldosterone, thirst and ADH; high salt intake suppresses the system so sodium excretion rises with little change in pressure.', sourceIds: ['guyton12-ch19', 'guyton12-ch29'] },
       { text: 'Aldosterone increases sodium reabsorption and potassium secretion in the principal cells of the late distal tubule and collecting ducts and is strongly stimulated by a rise in plasma potassium; normal plasma potassium is about 4.2 mEq/L and intake and excretion about 92 mEq/day; aldosterone excess causes hypokalaemia and mild hypertension, aldosterone lack causes sodium loss and hyperkalaemia.', sourceIds: ['guyton12-ch29'] },
       { text: 'The renin–angiotensin–aldosterone system regulates blood volume and pressure through the kidneys.', sourceIds: ['openstax-ap2e-25-8'] },
       { text: 'Pressure comes from the P4 renal output curves; the hormone and potassium curves and the fluid volumes are teaching curves.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\brenin[- ]angiotensin[- ]aldosterone( system)?\\b', '\\braas\\b', '\\baldosterone\\b', '\\bangiotensin ii\\b', '\\bpotassium (balance|homeostasis|excretion)\\b', '\\bhyper?kal(a)?emia\\b|\\bhypokal(a)?emia\\b', '\\b(conn|addison)\\W?s\\b', '\\bprimary aldosteronism\\b', '\\baldosterone (increases|raises|stimulates|promotes|drives)[^.]{0,40}'],
    avoid: ['\\bpressure natriuresis\\b', '\\blong[- ]term (control|regulation)\\b'],
  };

  const ab: Concept = {
    ...custom('phys-acid-base', 'Acid–base balance: buffers, lungs and kidneys', TH,
      ['acid base balance', 'acid-base balance', 'acid–base balance', 'acid base', 'ph of blood', 'blood ph', 'henderson hasselbalch', 'henderson-hasselbalch', 'bicarbonate buffer', 'metabolic acidosis', 'metabolic alkalosis', 'respiratory acidosis', 'respiratory alkalosis', 'acidosis', 'alkalosis', 'compensation of acidosis', 'arterial blood gas', 'arterial blood gases', 'abg', 'renal compensation', 'respiratory compensation', 'ammonia buffer'],
      K, { mode: 'acidbase', disorder: 'metAcid', sev: 0.5, comp: 'full' }, { position: [0.0, 0.03, 0.8], target: [0.0, 0.03, 0.0] },
      'The real lungs and kidneys. Choose a primary disorder and its size, then let the body compensate, with the lungs within minutes and the kidneys over days, and see pH, PCO₂ and bicarbonate move on a graph computed from Henderson–Hasselbalch.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('disorder', 'Primary disorder', 'metAcid', [['normal', 'Normal'], ['metAcid', 'Metabolic acidosis'], ['metAlk', 'Metabolic alkalosis'], ['respAcid', 'Respiratory acidosis'], ['respAlk', 'Respiratory alkalosis']]),
        slider('sev', 'Severity', 0.5, 0, 1, '', undefined, 0.05),
        ch('comp', 'Compensation', 'full', [['none', 'None yet'], ['acute', 'Acute (partial)'], ['full', 'Full (lungs minutes, kidneys days)']]),
      ],
      predict: [
        { question: 'In metabolic acidosis (diabetic ketoacidosis), how do the lungs compensate?', options: ['Breathing deepens and quickens, lowering PCO₂', 'Breathing slows, raising PCO₂', 'They cannot help'], answer: 0, explain: 'Acid stimulates the respiratory centre; blowing off CO₂ lowers carbonic acid and brings pH back toward 7.4 (Kussmaul breathing), though not fully.', setup: { disorder: 'metAcid', comp: 'none' }, reveal: { disorder: 'metAcid', comp: 'full' } },
        { question: 'A person with COPD retains CO₂ (respiratory acidosis) for weeks. How is pH brought back toward normal?', options: ['The kidneys excrete more acid and make new bicarbonate', 'The lungs blow off more CO₂', 'The liver makes bicarbonate'], answer: 0, explain: 'Over days the kidneys secrete more hydrogen ion, excrete it as ammonium and add new bicarbonate to the blood, raising bicarbonate to match the high PCO₂.', setup: { disorder: 'respAcid', comp: 'acute' }, reveal: { disorder: 'respAcid', comp: 'full' } },
      ],
      presets: [
        { when: '\\b(metabolic acidosis|ketoacidosis|dka|lactic acidosis|kussmaul)\\b', values: { disorder: 'metAcid' } },
        { when: '\\b(metabolic alkalosis|vomiting)\\b', values: { disorder: 'metAlk' } },
        { when: '\\b(respiratory acidosis|copd|hypoventilat\\w*|co2 retention|co₂ retention)\\b', values: { disorder: 'respAcid' } },
        { when: '\\b(respiratory alkalosis|hyperventilat\\w*|altitude|panic)\\b', values: { disorder: 'respAlk' } },
        { when: '\\b(uncompensated|before compensation)\\b', values: { comp: 'none' } },
        { when: '\\bacute\\b', values: { comp: 'acute' } },
        { when: '\\b(chronic|compensated)\\b', values: { comp: 'full' } },
      ] },
      [{ text: 'Normal arterial pH is about 7.4 (H⁺ about 40 nmol/L), PCO₂ about 40 mmHg and bicarbonate about 24 mEq/L; pH = 6.1 + log(HCO₃⁻ ÷ 0.03 × PCO₂); three defences act: chemical buffers in seconds, the lungs in minutes, the kidneys over hours to days by secreting H⁺, reabsorbing filtered bicarbonate and making new bicarbonate with phosphate and ammonia buffers (ammonium excretion can reach about 500 mEq/day in chronic acidosis); normal non-volatile acid excretion is about 80 mEq/day.', sourceIds: ['guyton12-ch30'] },
       { text: 'The bicarbonate buffer, respiratory regulation and renal regulation together keep blood pH between about 7.35 and 7.45.', sourceIds: ['openstax-ap2e-26-4'] },
       { text: 'The size of each compensation uses the standard clinical rules (expected PCO₂ about 1.5 × HCO₃ + 8 in metabolic acidosis; bicarbonate change per 10 mmHg PCO₂ in respiratory disorders), teaching values; pH itself is computed from Henderson–Hasselbalch.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bacid[- –]base\\b', '\\b(metabolic|respiratory) (acidosis|alkalosis)\\b', '\\b(acidosis|alkalosis)\\b', '\\bhenderson[- ]hasselbalch\\b', '\\b(blood|arterial|plasma) ph\\b|\\bph of (the )?blood\\b', '\\barterial blood gas\\w*\\b|\\babgs?\\b', '\\b(renal|respiratory) compensation\\b'],
    avoid: ['\\bsoil ph\\b', '\\bcountercurrent\\b'],
  };

  const diu: Concept = {
    ...custom('phys-diuretics', 'How diuretics act: where each class blocks the tubule', TH,
      ['diuretics', 'diuretic', 'how diuretics work', 'loop diuretics', 'loop diuretic', 'thiazide diuretics', 'thiazides', 'furosemide', 'frusemide', 'hydrochlorothiazide', 'potassium sparing diuretics', 'potassium-sparing diuretic', 'spironolactone', 'amiloride', 'osmotic diuretic', 'mannitol', 'acetazolamide', 'carbonic anhydrase inhibitor'],
      K, { mode: 'diuretic', drug: 'loop', adh: 0.5 }, NEPH,
      'The nephron with a ring at the site of the chosen diuretic. See how much sodium and water each class releases, which way potassium and calcium move, whether the urine can still be concentrated, and the acid–base change that follows.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('drug', 'Diuretic', 'loop', [['none', 'None'], ['osmotic', 'Osmotic (mannitol)'], ['acetazolamide', 'Carbonic anhydrase inhibitor'], ['loop', 'Loop (furosemide)'], ['thiazide', 'Thiazide'], ['amiloride', 'Amiloride'], ['spironolactone', 'Spironolactone']]),
        slider('adh', 'ADH', 0.5, 0, 1, '', undefined, 0.05),
      ],
      predict: [
        { question: 'Which class produces the largest sodium and water loss, and why?', options: ['Loop diuretics: they block the thick ascending limb, which takes back about a quarter of filtered sodium, and collapse the medullary gradient', 'Thiazides', 'Spironolactone'], answer: 0, explain: 'The later a diuretic acts, the less sodium is left to block; loop diuretics act where a large share is reabsorbed and also stop the kidney concentrating urine.', setup: { drug: 'thiazide' }, reveal: { drug: 'loop' } },
        { question: 'A person on a thiazide gets cramps and weakness. Which electrolyte is likely low?', options: ['Potassium', 'Calcium', 'Sodium is high'], answer: 0, explain: 'More sodium reaching the collecting ducts increases potassium secretion there (helped by aldosterone from volume loss), so loop and thiazide diuretics lower potassium; potassium-sparing drugs do the opposite.', setup: { drug: 'none' }, reveal: { drug: 'thiazide' } },
      ],
      presets: [
        { when: '\\b(loop diuretic\\w*|furosemide|frusemide|bumetanide)\\b', values: { drug: 'loop' } },
        { when: '\\b(thiazide\\w*|hydrochlorothiazide|bendroflumethiazide|chlorthalidone|indapamide)\\b', values: { drug: 'thiazide' } },
        { when: '\\b(spironolactone|eplerenone|aldosterone antagonist\\w*)\\b', values: { drug: 'spironolactone' } },
        { when: '\\b(amiloride|triamterene)\\b', values: { drug: 'amiloride' } },
        { when: '\\b(mannitol|osmotic diuretic\\w*)\\b', values: { drug: 'osmotic' } },
        { when: '\\b(acetazolamide|carbonic anhydrase)\\b', values: { drug: 'acetazolamide' } },
      ] },
      [{ text: 'Osmotic diuretics hold water in the tubule; carbonic anhydrase inhibitors block proximal bicarbonate and sodium reabsorption; loop diuretics block the Na–K–2Cl co-transporter of the thick ascending limb, can raise sodium excretion to about 20 to 30% of the filtered load and abolish the medullary gradient; thiazides block the Na–Cl co-transporter of the early distal tubule (about 5 to 10%); potassium-sparing diuretics (amiloride, aldosterone antagonists) act in the collecting duct and reduce potassium secretion; loop diuretics raise and thiazides lower calcium excretion.', sourceIds: ['guyton12-ch31'] },
       { text: 'Each drug blocks one step of Ossevia\'s tubule model, with downstream parts taking back what they can within limits; block sizes and limits are teaching values; the nephron is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bdiuretics?\\b', '\\b(loop|thiazide|osmotic|potassium[- ]sparing) diuretics?\\b', '\\b(furosemide|frusemide|hydrochlorothiazide|spironolactone|amiloride|mannitol|acetazolamide)\\b', '\\bthiazides?\\b', '\\b(thiazides?|diuretics?|furosemide|frusemide|spironolactone|amiloride) \\w+ (hypo|hyper)kal(a)?emia\\b'],
    avoid: ['\\bwater diuresis\\b', '\\bpressure diuresis\\b', '\\bosmotic diuresis\\b'],
  };

  const all = [nephron, gfr, auto, tubular, clear, counter, water, raas, ab, diu];
  for (const c of all) c.clinical = NOTES[c.id];
  for (const id of ['phys-fluid-compartments', 'phys-renal-pressure-control', 'phys-na-k-pump']) {
    const c = pack.concepts.find((x) => x.id === id);
    if (c && !(c.alsoOn ?? []).includes(TH)) c.alsoOn = [...(c.alsoOn ?? []), TH];
  }
  return all;
}
