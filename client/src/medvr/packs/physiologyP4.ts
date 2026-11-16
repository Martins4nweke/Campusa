// Physiology P4 (the circulation): eleven concepts and four links. Benchmark: Guyton and Hall, Textbook of Medical
// Physiology, 12th ed. (2011), chapters 14 to 22 and 24 (and 38 for lung oedema), cited by chapter for facts and normal
// values only. All wording, questions, drawings and graphs are Ossevia's own; every curve (pressures round the circulation,
// the cardiac output and venous return curves, the renal output curve, the courses of heart failure and shock) is computed by
// Ossevia's circulation model, which runs the P3 heart model, never redrawn from a figure (owner's copyright rule, 16 Nov
// 2026). Open cross-check: OpenStax Anatomy and Physiology 2e (cited by name only). Blood-pressure measurement, exercise
// heart rate and pressure, lymphoedema and leg ulcers already live on other shelves and are linked here with alsoOn.
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

const G = (ch: number, title: string) => ({ id: `guyton12-ch${ch}`, citation: `Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter ${ch}: ${title}. Saunders Elsevier (benchmark for facts and values; nothing reproduced).` });
export const PHYS_P4_SOURCES = [
  G(14, 'Overview of the circulation; medical physics of pressure, flow, and resistance'),
  G(15, 'Vascular distensibility and functions of the arterial and venous systems'),
  G(16, 'The microcirculation and lymphatic system: capillary fluid exchange, interstitial fluid, and lymph flow'),
  G(17, 'Local and humoral control of tissue blood flow'),
  G(18, 'Nervous regulation of the circulation, and rapid control of arterial pressure'),
  G(19, 'Role of the kidneys in long-term control of arterial pressure and in hypertension: the integrated system for arterial pressure regulation'),
  G(20, 'Cardiac output, venous return, and their regulation'),
  G(22, 'Cardiac failure'),
  G(24, 'Circulatory shock and its treatment'),
  G(38, 'Pulmonary circulation, pulmonary edema, pleural fluid'),
  { id: 'openstax-ap2e-20-2', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 20.2: Blood flow, blood pressure, and resistance. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/20-2-blood-flow-blood-pressure-and-resistance' },
  { id: 'openstax-ap2e-20-3', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 20.3: Capillary exchange. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/20-3-capillary-exchange' },
  { id: 'openstax-ap2e-20-4', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 20.4: Homeostatic regulation of the vascular system. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/20-4-homeostatic-regulation-of-the-vascular-system' },
];

const NOTES: Record<string, string> = {
  'phys-flow-resistance': 'Small changes in vessel width have large effects: a narrowed artery (peripheral arterial disease) limits flow most when demand rises, which is why claudication comes on with walking and settles with rest. Dehydration and a high haematocrit thicken the blood and add to the resistance.',
  'phys-pressures-circulation': 'Standing still loads the leg veins with the weight of the blood column; walking empties them through the calf pump. Teach ankle pumps and walking for people with varicose veins or who stand all day, and remember that a raised limb drains by gravity.',
  'phys-compliance-pulse-pressure': 'A wide pulse pressure in an older person usually means stiff arteries (isolated systolic hypertension). Aerobic exercise over months can make the arteries a little more compliant; heavy straining raises systolic pressure sharply in stiff vessels.',
  'phys-capillary-starling': 'Fluid moves out of capillaries where the pressure is high and returns where it is low. Elevation and compression lower capillary filtration in a swollen limb; low plasma protein (malnutrition, liver or kidney disease) lets fluid leak out even at normal pressures.',
  'phys-oedema-lymph': 'Ask why a limb is swollen before treating it: heart failure, venous disease, low protein and lymphoedema need different care. Elevation, muscle pumping and compression help most kinds; manual lymphatic drainage is for lymphatic oedema, and swelling from untreated heart failure needs medical review first.',
  'phys-local-blood-flow': 'Working muscle opens its own vessels, so exercise brings blood where it is needed; warmth and exercise both raise local flow. After a tourniquet or cuff is released, a short rush of extra flow (reactive hyperaemia) is normal; absent hyperaemia can point to arterial disease.',
  'phys-baroreceptor-reflex': 'Sit people up in stages after bed rest, and watch for dizziness on standing (orthostatic hypotension), especially with blood-pressure drugs, diabetes, spinal cord injury or after long immobility. Ankle pumps before standing and a tilt table help the reflex and the calf pump catch up.',
  'phys-renal-pressure-control': 'Long-term blood pressure follows the kidneys\' salt balance, which is why salt restriction, diuretics and drugs that block angiotensin lower it. Regular aerobic exercise lowers resting pressure by a few mmHg, a useful addition to medication.',
  'phys-co-venous-return': 'Venous return sets the cardiac output: the calf pump, breathing and limb position all help the blood back. Lying flat after exercise, leg elevation in hypotension and a gradual cool-down (rather than stopping suddenly) all work through venous return.',
  'phys-heart-failure': 'Daily weights catch fluid build-up early: a gain of more than about 2 kg in three days needs review. Breathlessness lying flat, swollen ankles and fatigue are the signs; graded aerobic exercise in cardiac rehabilitation improves capacity in stable heart failure.',
  'phys-shock': 'Recognise shock early: a fast weak pulse, cold pale skin, confusion and falling urine output come before the blood pressure drops. Lie the person flat, raise the legs if there is no injury against it, call for help and stop any bleeding; never give food or drink.',
};

export function addPhysiologyP4(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P4_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · The circulation';
  const REAL = 'Real Z-Anatomy vessels and organs; every number and curve is computed by Ossevia\'s circulation model (with the P3 heart model) using teaching constants.';
  const DRAWN = 'A drawn capillary and tissue; the forces and arrows are computed from the four Starling pressures.';
  const K = 'phys-circ';
  const BODY: Cam = { position: [0.0, 0.0, 0.98], target: [0.0, 0.0, 0.0] };
  void CAM;

  const flow: Concept = {
    ...custom('phys-flow-resistance', 'Pressure, flow and resistance: Poiseuille\'s law', TH,
      ['poiseuille', 'poiseuilles law', 'poiseuille\'s law', 'pressure flow and resistance', 'vascular resistance', 'resistance to blood flow', 'fourth power of the radius', 'laminar flow', 'turbulent flow', 'reynolds number', 'blood viscosity', 'haematocrit and viscosity', 'resistances in series', 'resistances in parallel', 'ohms law of blood flow'],
      K, { mode: 'poiseuille', dp: 10, r: 1, len: 10, hct: 0.42, arr: 'one' }, { position: [0.08, 0.0, 0.75], target: [0.08, 0.0, 0.0] },
      'The real arteries of the leg beside a magnified segment of one of them. Change the pressure difference, the radius, the length and the haematocrit, or join two segments in series or in parallel, and watch the flow and the velocity profile follow Poiseuille\'s law.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('dp', 'Pressure difference', 10, 0, 100, ' mmHg'),
        slider('r', 'Radius', 1, 0.25, 4, ' mm', undefined, 0.05),
        slider('len', 'Length', 10, 2, 40, ' cm'),
        slider('hct', 'Haematocrit', 0.42, 0.1, 0.7, '', 'The share of the blood that is red cells: it sets the viscosity.', 0.01),
        ch('arr', 'Arrangement', 'one', [['one', 'One vessel'], ['series', 'Two in series'], ['parallel', 'Two in parallel']]),
      ],
      predict: [
        { question: 'The radius of an arteriole halves. What happens to the flow through it at the same pressure difference?', options: ['It falls to about a sixteenth', 'It halves', 'It falls to a quarter'], answer: 0, explain: 'Resistance varies with the fourth power of the radius: half the radius gives 16 times the resistance, so a sixteenth of the flow. This is why arterioles control flow so powerfully.', setup: { r: 1 }, reveal: { r: 0.5 } },
        { question: 'A second, identical vessel is added in parallel. What happens to the total resistance?', options: ['It halves', 'It doubles', 'It stays the same'], answer: 0, explain: 'In parallel each vessel carries flow at the full pressure difference, so the conductances add: two equal vessels have half the resistance of one. Series resistances add instead.', setup: { arr: 'one' }, reveal: { arr: 'parallel' } },
      ],
      presets: [
        { when: '\\bin parallel\\b', values: { arr: 'parallel' } },
        { when: '\\bin series\\b', values: { arr: 'series' } },
        { when: '\\b(polycythaemia|polycythemia|high haematocrit|thick blood)\\b', values: { hct: 0.65 } },
        { when: '\\b(anaemia|anemia)\\b', values: { hct: 0.22 } },
        { when: '\\b(turbulen\\w*|reynolds|bruit|murmur)\\b', values: { r: 4, dp: 60 } },
        { when: '\\b(halv\\w*|half) (the )?radius\\b', values: { r: 0.5 } },
      ] },
      [{ text: 'Flow equals the pressure difference divided by the resistance; resistance is proportional to length and viscosity and inversely to the fourth power of the radius (Poiseuille), so a fourfold rise in diameter raises flow about 256 times; resistances in series add and in parallel the total conductance is the sum of the conductances; blood viscosity is about 3 times water at a haematocrit of 40% and about 10 times at 70%; turbulence becomes likely as the Reynolds number rises, especially above about 2000.', sourceIds: ['guyton12-ch14'] },
       { text: 'Blood flow is proportional to the pressure difference and inversely to the resistance, and resistance depends on vessel length, viscosity and, above all, diameter.', sourceIds: ['openstax-ap2e-20-2'] },
       { text: 'The viscosity curve is a teaching fit through the textbook anchors; the magnified segment is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bpoiseuille\\w*\\b', '\\b(vascular|peripheral|blood flow) resistance\\b', '\\bresistance to (blood )?flow\\b', '\\bfourth power\\b', '\\b(laminar|turbulent|streamline\\w*) flow\\b', '\\breynolds\\b', '\\bviscosity of (the )?blood\\b|\\bblood viscosity\\b'],
    avoid: ['\\bsmooth muscle\\b', '\\b(airway|bronch\\w*) resistance\\b'],
  };

  const pressures: Concept = {
    ...custom('phys-pressures-circulation', 'Pressures round the circulation: from the aorta to the right atrium', TH,
      ['pressures in the circulation', 'pressure in the systemic circulation', 'pressure profile of the circulation', 'arteriolar pressure drop', 'capillary pressure', 'venous pressure', 'central venous pressure', 'right atrial pressure', 'pulmonary artery pressure', 'pulmonary circulation pressures', 'hydrostatic pressure in the veins', 'venous pressure in the feet', 'calf muscle pump', 'venous pump', 'velocity of blood flow', 'cross-sectional area and velocity', 'blood reservoir', 'distribution of blood volume'],
      K, { mode: 'pressures', posture: 'lying', tone: 1, at: 0.3 }, BODY,
      'The real arteries and veins of the body, coloured by the pressure computed at their height. Follow a marker from the aortic valve through the arteries, arterioles and capillaries and back to the right atrium; stand up or walk to see gravity and the calf pump at work.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('posture', 'Posture', 'lying', [['lying', 'Lying down'], ['standing', 'Standing still'], ['walking', 'Walking']]),
        slider('tone', 'Arteriolar tone', 1, 0.4, 2.5, ' × normal', 'Narrower arterioles take a bigger share of the pressure drop.', 0.05),
        slider('at', 'Point along the circulation', 0.3, 0, 1, '', '0 = aortic valve, 1 = right atrium.', 0.01),
      ],
      predict: [
        { question: 'Where in the systemic circulation does the pressure fall most steeply?', options: ['Across the arterioles', 'Along the aorta', 'In the capillaries'], answer: 0, explain: 'The arterioles carry about half of the systemic resistance, so the mean pressure drops from about 85 to about 30 mmHg across them; the large arteries lose only a few mmHg.', setup: { at: 0.1 }, reveal: { at: 0.36 } },
        { question: 'A person stands still for a minute. What is the pressure in the veins of the foot?', options: ['About 90 mmHg', 'About 0 mmHg', 'About 10 mmHg'], answer: 0, explain: 'The column of blood from the heart to the foot adds its weight: about 0.77 mmHg per cm, about 90 mmHg in an adult. Walking empties the veins through the calf pump and valves, dropping it below about 20.', setup: { posture: 'lying', at: 0.75 }, reveal: { posture: 'standing', at: 0.75 } },
      ],
      presets: [
        { when: '\\b(stand\\w*|upright|gravity|hydrostatic)\\b', values: { posture: 'standing', at: 0.75 } },
        { when: '\\b(walk\\w*|calf (muscle )?pump|venous pump|muscle pump)\\b', values: { posture: 'walking', at: 0.75 } },
        { when: '\\barteriol\\w*\\b', values: { at: 0.36 } },
        { when: '\\bcapillar\\w*\\b', values: { at: 0.5 } },
        { when: '\\b(central venous|right atrial|vena\\w* cava\\w*)\\b', values: { at: 0.98 } },
        { when: '\\b(vasoconstrict\\w*|high (peripheral )?resistance)\\b', values: { tone: 2 } },
      ] },
      [{ text: 'Mean aortic pressure is about 100 mmHg (120/80), capillary pressure falls from about 35 to about 10 mmHg, the right atrium is about 0; the pulmonary artery is about 25/8 and lung capillaries about 7 mmHg; about 84% of the blood is in the systemic circulation, 64% of it in the veins; velocity is lowest in the capillaries, whose total cross-section is about 2500 cm².', sourceIds: ['guyton12-ch14'] },
       { text: 'Standing still adds about 0.77 mmHg per cm below the heart, so foot veins reach about +90 mmHg; walking with competent valves keeps them below about 20 mmHg; the veins are the circulation\'s blood reservoir.', sourceIds: ['guyton12-ch15'] },
       { text: 'The share of resistance in each segment, the damping of the pulse and the path of the marker are teaching values; the vessels are real models.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bpressures? (round|around|through|along) the circulation\\b', '\\b(central venous|right atrial|pulmonary arter\\w*|capillary) pressures?\\b', '\\b(calf|venous|skeletal) (muscle )?pump\\b', '\\bvenous pressure\\b', '\\bvelocity of (blood )?flow\\b', '\\bblood reservoir\\b'],
    avoid: ['\\b(measur\\w*|cuff|sphygmomanometer|korotkoff)\\b', '\\bjugular venous pressure\\b'],
  };

  const compliance: Concept = {
    ...custom('phys-compliance-pulse-pressure', 'Vascular compliance and pulse pressure: why stiff arteries widen the pulse', TH,
      ['vascular compliance', 'arterial compliance', 'vascular distensibility', 'pulse pressure', 'arterial stiffness', 'stiff arteries', 'arteriosclerosis and pulse pressure', 'isolated systolic hypertension', 'windkessel', 'pulse wave velocity', 'pressure pulse', 'venous compliance', 'delayed compliance', 'stress relaxation of vessels'],
      K, { mode: 'compliance', comp: 1, hr: 72, svk: 1 }, { position: [0.05, 0.02, 1.05], target: [0.02, 0.02, 0.0] },
      'The real aorta and its branches, widening with each beat. The heart\'s own ejection fills an arterial tree whose compliance you choose: stiffen it and watch the systolic pressure climb, the diastolic fall and the pulse wave speed up.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('comp', 'Arterial compliance', 1, 0.25, 2, ' × young adult', 'Lower = stiffer arteries, as in old age.', 0.05),
        slider('svk', 'Stroke volume', 1, 0.5, 1.6, ' × normal', undefined, 0.05),
        slider('hr', 'Heart rate', 72, 40, 160, ' /min'),
      ],
      predict: [
        { question: 'The aorta stiffens with age to a third of its young compliance. What happens to the pulse pressure?', options: ['It roughly doubles or more, while the mean barely changes', 'It falls', 'It stays the same'], answer: 0, explain: 'A stiff aorta cannot stretch to hold the stroke volume, so systolic pressure rises; less is stored to drive flow in diastole, so diastolic pressure falls. The mean depends on output and resistance, so it barely moves.', setup: { comp: 1 }, reveal: { comp: 0.33 } },
        { question: 'Stroke volume rises (as in exercise or aortic regurgitation). What happens to the pulse pressure?', options: ['It rises', 'It falls', 'It does not change'], answer: 0, explain: 'Pulse pressure is roughly stroke volume divided by arterial compliance: more blood into the same arteries in each beat gives a bigger swing.', setup: { svk: 1 }, reveal: { svk: 1.5 } },
      ],
      presets: [
        { when: '\\b(old age|elderly|ageing|aging|stiff\\w*|arteriosclero\\w*|isolated systolic)\\b', values: { comp: 0.35 } },
        { when: '\\b(exercise|aortic regurgitation|large stroke volume)\\b', values: { svk: 1.5 } },
        { when: '\\b(shock|haemorrhage|hemorrhage|small stroke volume)\\b', values: { svk: 0.6 } },
      ] },
      [{ text: 'Compliance is the volume stored per mmHg; veins are about 8 times as distensible as arteries and hold about 3 times the volume, so about 24 times as compliant; pulse pressure (about 40 mmHg) is set mainly by stroke volume and arterial compliance, and can double in old age; the pressure pulse travels at 3 to 5 m/s in the aorta, faster in smaller and stiffer arteries; vessels show delayed compliance (stress relaxation).', sourceIds: ['guyton12-ch15'] },
       { text: 'The aortic pressure is computed from the P3 heart model\'s ejection into a two-element windkessel; compliance values, wave speed and the aorta\'s widening are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(vascular|arterial|venous|aortic) (compliance|distensibility|stiffness)\\b', '\\bpulse pressure\\b', '\\bstiff (arteries|aorta)\\b', '\\bwindkessel\\b', '\\bpulse wave\\b', '\\bisolated systolic\\b'],
    avoid: ['\\blung compliance\\b', '\\b(chest wall|pulmonary) compliance\\b'],
  };

  const starling: Concept = {
    ...custom('phys-capillary-starling', 'Capillary exchange: the four Starling forces', TH,
      ['starling forces', 'capillary exchange', 'capillary filtration', 'capillary fluid exchange', 'filtration and reabsorption', 'net filtration pressure', 'oncotic pressure', 'colloid osmotic pressure', 'plasma colloid osmotic pressure', 'interstitial fluid pressure', 'capillary hydrostatic pressure', 'filtration coefficient', 'starling equilibrium'],
      K, { mode: 'capillary', pa: 30, pv: 10, pip: 28, pif: -3, piif: 8 }, { position: [0.0, 0.02, 0.55], target: [0.0, 0.02, 0.0] },
      'One capillary and the tissue round it. Four pressures decide whether fluid leaves or returns at each point: the capillary pressure and the protein pull outside push fluid out; the plasma protein pull draws it back. Change them and watch the arrows turn.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        slider('pa', 'Pressure at the arteriolar end', 30, 10, 60, ' mmHg'),
        slider('pv', 'Pressure at the venular end', 10, 0, 40, ' mmHg'),
        slider('pip', 'Plasma colloid osmotic pressure', 28, 8, 40, ' mmHg', 'The pull of the plasma proteins (mostly albumin).'),
        slider('pif', 'Interstitial fluid pressure', -3, -8, 10, ' mmHg'),
        slider('piif', 'Interstitial colloid osmotic pressure', 8, 0, 25, ' mmHg'),
      ],
      predict: [
        { question: 'Venous pressure rises (as in heart failure), lifting the venular end to 25 mmHg. What happens?', options: ['Filtration rises along the whole capillary; little or no fluid returns', 'More fluid is reabsorbed', 'Nothing changes'], answer: 0, explain: 'Capillary pressure follows venous pressure closely, so the net outward pressure rises everywhere and the point where filtration turns into reabsorption moves off the end of the capillary. The lymph must carry the excess, or oedema follows.', setup: { pv: 10 }, reveal: { pv: 25 } },
        { question: 'Plasma protein falls (as in liver failure or starvation). What happens to the balance?', options: ['Net filtration rises', 'Net reabsorption rises', 'It stays balanced'], answer: 0, explain: 'The plasma proteins are the only force pulling fluid back in; with less of them the outward forces win along more of the capillary.', setup: { pip: 28 }, reveal: { pip: 15 } },
      ],
      presets: [
        { when: '\\b(heart failure|venous (pressure|obstruction|hypertension)|dvt|thrombos\\w*)\\b', values: { pv: 25, pa: 40 } },
        { when: '\\b(hypoalbumin\\w*|low (plasma )?protein|liver (failure|cirrhosis)|nephrotic|starvation|malnutrition|kwashiorkor)\\b', values: { pip: 15 } },
        { when: '\\b(arteriolar dilat\\w*|vasodilat\\w*|inflammation)\\b', values: { pa: 45 } },
        { when: '\\b(haemorrhage|hemorrhage|blood loss|vasoconstrict\\w*)\\b', values: { pa: 20, pv: 6 } },
      ] },
      [{ text: 'The four forces are the capillary pressure (functional mean about 17 mmHg), the interstitial fluid pressure (about −3), the plasma colloid osmotic pressure (about 28) and the interstitial colloid osmotic pressure (about 8); their sum gives a small net outward pressure of about 0.3 mmHg and a whole-body filtration of about 2 mL/min, returned by the lymph; the capillary filtration coefficient is about 6.67 mL/min per mmHg.', sourceIds: ['guyton12-ch16'] },
       { text: 'Net filtration pressure is the balance of hydrostatic and osmotic pressures: fluid leaves at the arterial end and largely returns at the venous end.', sourceIds: ['openstax-ap2e-20-3'] },
       { text: 'The shape of the pressure fall along the capillary is a teaching curve that puts the mean at the textbook value; the capillary is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bstarling (forces?|equilibrium|hypothesis|principle)\\b', '\\bcapillary (exchange|filtration|fluid)\\b', '\\b(oncotic|colloid osmotic) pressure\\b', '\\bnet filtration\\b', '\\binterstitial (fluid )?pressure\\b'],
    avoid: ['\\bglomerul\\w*\\b', '\\bstarling\\W+s? (law|curve|mechanism)\\b', '\\bfrank\\W'],
  };

  const oedema: Concept = {
    ...custom('phys-oedema-lymph', 'Oedema and lymph: the safety factors that keep tissues dry', TH,
      ['oedema', 'edema', 'causes of oedema', 'pitting oedema', 'peripheral oedema', 'ankle swelling', 'swollen ankles', 'lymph flow', 'lymph formation', 'safety factors against oedema', 'interstitial fluid volume', 'hypoproteinaemia', 'capillary leak'],
      K, { mode: 'oedema', venous: 0, pip: 28, leak: 1, lymph: 100 }, { position: [0.0, 0.0, 0.95], target: [0.0, 0.0, 0.0] },
      'The real leg with its veins and arteries, and drawn lymph vessels running to the groin. Raise the venous pressure, lower the plasma protein, make the capillaries leak or block the lymph, and see when the safety factors run out and the leg swells.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('venous', 'Rise in venous pressure', 0, 0, 30, ' mmHg'),
        slider('pip', 'Plasma colloid osmotic pressure', 28, 8, 32, ' mmHg'),
        slider('leak', 'Capillary leakiness', 1, 1, 6, ' × normal', 'As in inflammation, burns or sepsis.', 0.5),
        slider('lymph', 'Working lymph vessels', 100, 0, 100, '%'),
      ],
      predict: [
        { question: 'Venous pressure rises by 10 mmHg. Does the ankle swell?', options: ['No: the safety factors absorb it', 'Yes, at once', 'Only if the person lies down'], answer: 0, explain: 'The interstitial pressure rises from about −3 towards zero, lymph flow climbs steeply and washes protein out of the tissue. Together these protect against a rise in capillary pressure of about 17 mmHg.', setup: { venous: 0 }, reveal: { venous: 10 } },
        { question: 'The lymph vessels of the leg are damaged (after node removal or filariasis). What happens?', options: ['Fluid and protein build up: lymphoedema', 'Nothing, because capillaries reabsorb everything', 'The leg shrinks'], answer: 0, explain: 'Without lymph flow the protein that leaks out cannot leave, its pull rises, and fluid collects even at normal capillary pressure.', setup: { lymph: 100 }, reveal: { lymph: 10 } },
      ],
      presets: [
        { when: '\\b(heart failure|right[- ]sided failure|venous (insufficiency|obstruction|hypertension)|dvt|deep vein)\\b', values: { venous: 25 } },
        { when: '\\b(hypoalbumin\\w*|hypoprotein\\w*|nephrotic|liver (failure|cirrhosis)|starvation|malnutrition|kwashiorkor)\\b', values: { pip: 12 } },
        { when: '\\b(inflamm\\w*|burns?|sepsis|septic|capillary leak|allerg\\w*|anaphyla\\w*)\\b', values: { leak: 4 } },
        { when: '\\b(lymphoedema|lymphedema|lymph node (removal|dissection)|filaria\\w*|lymphatic (obstruction|blockage))\\b', values: { lymph: 10 } },
      ] },
      [{ text: 'Oedema needs a rise in capillary pressure of more than about 17 mmHg: the negative interstitial pressure gives about 3, the rise in lymph flow about 7 and the washout of interstitial protein about 7 mmHg of protection; lymph flow (about 2 to 3 L a day) rises 10 to 50 times as the interstitial pressure rises to just above zero; oedema follows high capillary pressure, low plasma protein, leaky capillaries or blocked lymphatics.', sourceIds: ['guyton12-ch16'] },
       { text: 'The lymph and interstitial volume curves are teaching curves through the textbook anchors; the swelling of the leg and the lymph vessels are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(pitting |peripheral |dependent )?o?edema of the (ankles?|legs?|feet|limbs?|lower limbs?)\\b', '\\b(o?edema|oedema)\\b', '\\bswollen (ankles?|legs?|feet)\\b', '\\bankle swelling\\b', '\\blymph (flow|formation)\\b', '\\blymphatic system\\b', '\\bsafety factors?\\b'],
    avoid: ['\\bmanual lymph\\w* drainage\\b', '\\b(pulmonary|cerebral|macular|bone marrow) o?edema\\b'],
  };

  const local: Concept = {
    ...custom('phys-local-blood-flow', 'Local control of blood flow: metabolism, autoregulation and reactive hyperaemia', TH,
      ['local control of blood flow', 'local blood flow', 'autoregulation of blood flow', 'metabolic control of blood flow', 'active hyperaemia', 'active hyperemia', 'reactive hyperemia', 'functional hyperaemia', 'exercise hyperaemia', 'muscle blood flow', 'myogenic response', 'myogenic autoregulation', 'adenosine and blood flow', 'precapillary sphincter'],
      K, { mode: 'localflow', metab: 1, press: 100, auto: true, occl: 0 }, { position: [0.0, 0.0, 0.9], target: [0.0, 0.0, 0.0] },
      'The real calf muscles with their arteries and veins. Make the muscle work and its arteries open; raise or lower the arterial pressure and see autoregulation hold the flow steady; put on a cuff and see the rush of flow when it comes off.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('metab', 'Muscle metabolism', 1, 1, 20, ' × rest'),
        slider('press', 'Arterial pressure', 100, 30, 220, ' mmHg', undefined, 5),
        { id: 'auto', label: 'Autoregulation', kind: 'toggle', default: true },
        slider('occl', 'Cuff occlusion', 0, 0, 300, ' s', 'Play to see the cuff released.', 10),
      ],
      predict: [
        { question: 'Arterial pressure rises from 100 to 150 mmHg. What happens to resting muscle blood flow within a minute?', options: ['It rises a little, then settles near its old value', 'It rises by half and stays there', 'It falls'], answer: 0, explain: 'The arterioles respond to the extra stretch and to the washout of dilator substances by narrowing, so flow returns almost to normal: autoregulation.', setup: { press: 100, auto: true }, reveal: { press: 150, auto: true } },
        { question: 'A cuff stops blood flow to the calf for a minute and is then released. What does flow do?', options: ['It jumps to several times normal and slowly settles', 'It returns straight to normal', 'It stays low for an hour'], answer: 0, explain: 'During the occlusion dilators build up and the vessels relax; on release flow rushes in (reactive hyperaemia), roughly repaying the flow that was missed.', setup: { occl: 0 }, reveal: { occl: 60 } },
      ],
      presets: [
        { when: '\\b(exercise|working muscle|contraction|active hyper\\w*|functional hyper\\w*)\\b', values: { metab: 15 } },
        { when: '\\breactive hyper\\w*|\\b(cuff|tourniquet|occlu\\w*)\\b', values: { occl: 60 } },
        { when: '\\b(hypertension|high (blood )?pressure)\\b', values: { press: 170 } },
        { when: '\\b(hypotension|low (blood )?pressure)\\b', values: { press: 60 } },
      ] },
      [{ text: 'Resting skeletal muscle flow is about 3 to 4 mL/min per 100 g and can rise to 50 to 80 in strenuous exercise; tissues adjust their own flow to their metabolic need (vasodilator substances such as adenosine, CO₂ and potassium, and lack of oxygen); acute autoregulation keeps flow nearly constant between about 70 and 175 mmHg (metabolic and myogenic mechanisms); after an occlusion, reactive hyperaemia repays most of the oxygen debt; long-term control adds or removes vessels.', sourceIds: ['guyton12-ch17'] },
       { text: 'Muscle flow can rise many times in exercise as local metabolites relax the arterioles.', sourceIds: ['guyton12-ch21'] },
       { text: 'The autoregulation curve and the hyperaemia rule are teaching curves; the cuff is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\blocal (control of )?blood flow\\b', '\\bautoregulat\\w*\\b', '\\b(active|reactive|functional|exercise|metabolic) hyper(a)?emia\\b', '\\bmyogenic (response|mechanism|autoregulation)\\b', '\\bmuscle blood flow\\b', '\\bprecapillary sphincters?\\b'],
    avoid: ['\\b(cerebral|renal|glomerular|coronary) autoregulation\\b'],
  };

  const baro: Concept = {
    ...custom('phys-baroreceptor-reflex', 'The baroreceptor reflex: holding the pressure steady second by second', TH,
      ['baroreceptor reflex', 'baroreceptors', 'baroreflex', 'carotid sinus', 'carotid sinus massage', 'aortic arch baroreceptors', 'vasomotor centre', 'vasomotor center', 'orthostatic hypotension', 'postural hypotension', 'standing up and blood pressure', 'short-term control of blood pressure', 'cns ischaemic response', 'cns ischemic response', 'buffer nerves'],
      K, { mode: 'baroreflex', event: 'stand', reflex: true, sec: 20 }, BODY,
      'The real heart, arteries, veins, vagus and sympathetic trunks, with the carotid sinus marked on the carotid artery. Stand up, bleed, press on the carotid sinus or transfuse, and watch the reflex speed or slow the heart and squeeze or relax the vessels within seconds. Switch the reflex off to compare.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('event', 'What happens at 5 s', 'stand', [['stand', 'Stand up quickly'], ['bleed', 'Lose 500 mL of blood'], ['press', 'Press on the carotid sinus'], ['transfuse', 'Transfuse 1 L quickly']]),
        { id: 'reflex', label: 'Baroreceptor reflex working', kind: 'toggle', default: true },
        slider('sec', 'Moment shown', 20, 0, 60, ' s'),
      ],
      predict: [
        { question: 'A person stands up quickly. What does the baroreceptor reflex do in the next few seconds?', options: ['Speeds the heart and tightens the vessels, bringing the pressure back most of the way', 'Slows the heart', 'Nothing until the kidneys act'], answer: 0, explain: 'Blood pools in the leg veins, so venous return, output and pressure fall. The baroreceptors fire less; the brainstem lifts sympathetic and cuts vagal drive. Without the reflex the pressure stays low and the person may faint.', setup: { event: 'stand', reflex: true, sec: 4 }, reveal: { event: 'stand', reflex: true, sec: 30 } },
        { question: 'Firm pressure is put on one carotid sinus. What happens to heart rate and arterial pressure?', options: ['Both fall: the brain reads the pressure as too high', 'Both rise', 'Nothing'], answer: 0, explain: 'Pressing on the sinus stretches it as a high pressure would, so the brainstem slows the heart and relaxes the vessels. This is why carotid massage can stop some fast rhythms, and why it can make an older person faint.', setup: { event: 'press', sec: 4 }, reveal: { event: 'press', sec: 25 } },
      ],
      presets: [
        { when: '\\b(orthostatic|postural) hypotension\\b|\\b(stand\\w*|tilt\\w*|sit\\w* up)\\b', values: { event: 'stand' } },
        { when: '\\b(haemorrhage|hemorrhage|bleed\\w*|blood loss)\\b', values: { event: 'bleed' } },
        { when: '\\bcarotid (sinus )?(massage|pressure)\\b|\\bpress\\w* on the carotid\\b', values: { event: 'press' } },
        { when: '\\b(transfus\\w*|infusion|fluid (bolus|load))\\b', values: { event: 'transfuse' } },
        { when: '\\b(denervat\\w*|autonomic (failure|neuropathy)|without the reflex|cut the (buffer )?nerves)\\b', values: { reflex: false } },
      ] },
      [{ text: 'Baroreceptors in the carotid sinus (glossopharyngeal nerve) and aortic arch (vagus) respond to stretch from about 60 to 180 mmHg, most sensitively near the normal mean pressure; a fall in pressure reduces their firing, so the vasomotor centre increases sympathetic drive (faster, stronger heart; constricted arterioles and veins) and reduces vagal drive, within a second or so; the reflex buffers short-term swings, resets over days, and below about 60 mmHg the CNS ischaemic response adds strong sympathetic drive.', sourceIds: ['guyton12-ch18'] },
       { text: 'The baroreceptor control of arterial pressure has a feedback gain of about −2.', sourceIds: ['guyton12-ch1'] },
       { text: 'Baroreceptor reflexes adjust heart rate, contractility and vessel tone to keep pressure steady.', sourceIds: ['openstax-ap2e-20-4'] },
       { text: 'The pooled volume on standing, the firing curve, the reflex gains and the 4-second time constant are teaching values; the carotid sinus marker is drawn on the real carotid.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bbaroreceptor\\w*\\b', '\\bbaroreflex\\w*\\b', '\\bcarotid sinus\\b', '\\b(orthostatic|postural) hypotension\\b', '\\bvasomotor cent(re|er)\\b', '\\bcns isch(a)?emic response\\b'],
    avoid: ['\\bgain of (the|a) (control|feedback|baroreceptor)\\b', '\\bcarotid (endarterectomy|stenosis|pulse)\\b'],
  };

  const renal: Concept = {
    ...custom('phys-renal-pressure-control', 'Long-term pressure control by the kidneys: pressure natriuresis', TH,
      ['long-term control of blood pressure', 'long-term control of arterial pressure', 'pressure natriuresis', 'pressure diuresis', 'renal body fluid feedback', 'renal output curve', 'renal function curve', 'salt intake and blood pressure', 'salt sensitivity', 'renin angiotensin system and blood pressure', 'kidneys and hypertension', 'renovascular hypertension', 'essential hypertension'],
      K, { mode: 'renal', intake: 1, kidney: 'normal', tpr: 1, day: 14 }, { position: [0.0, 0.0, 0.8], target: [0.0, 0.0, 0.0] },
      'The real kidneys, ureters, adrenal glands, aorta and renal vessels. The kidneys excrete more salt and water as pressure rises; the pressure settles where output meets intake. Change the salt intake, damage or reset the kidneys, or raise the resistance alone, and follow the pressure day by day.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('intake', 'Salt and water intake', 1, 0.2, 6, ' × normal', undefined, 0.1),
        ch('kidney', 'Kidneys', 'normal', [['normal', 'Normal, renin–angiotensin working'], ['fixed', 'Angiotensin held at its usual level'], ['ace', 'ACE inhibitor'], ['mass', 'Two thirds of kidney tissue lost'], ['shift', 'Kidneys needing a higher pressure']]),
        slider('tpr', 'Total peripheral resistance', 1, 1, 2, ' × normal', 'Raise the resistance alone and watch the kidneys undo it.', 0.1),
        slider('day', 'Day', 14, -2, 14, '', undefined, 0.25),
      ],
      predict: [
        { question: 'With normal kidneys, salt intake rises six times. What happens to the long-term arterial pressure?', options: ['It rises only a few mmHg', 'It rises by about 50 mmHg', 'It falls'], answer: 0, explain: 'The extra salt suppresses renin, angiotensin and aldosterone, making the renal output curve very steep: the kidneys excrete the extra salt with only a small rise in pressure.', setup: { intake: 1, kidney: 'normal' }, reveal: { intake: 6, kidney: 'normal' } },
        { question: 'Total peripheral resistance doubles but the kidneys are normal. What happens to the pressure over days?', options: ['It jumps, then the kidneys excrete fluid and it returns close to normal', 'It stays doubled', 'It never changes'], answer: 0, explain: 'The higher pressure drives salt and water out (pressure natriuresis) until volume and output fall enough to bring the pressure back to where renal output equals intake.', setup: { tpr: 1, day: 0.5 }, reveal: { tpr: 2, day: 10 } },
      ],
      presets: [
        { when: '\\b(high[- ]salt|salt (load|loading)|salt sensitiv\\w*)\\b', values: { intake: 5 } },
        { when: '\\b(low[- ]salt|salt restrict\\w*)\\b', values: { intake: 0.3 } },
        { when: '\\b(ace inhibitor|angiotensin receptor block\\w*|arb)\\b', values: { kidney: 'ace' } },
        { when: '\\b(renal artery stenosis|renovascular|aldosteron\\w*|conn\\W?s syndrome|goldblatt)\\b', values: { kidney: 'shift' } },
        { when: '\\b(chronic kidney disease|kidney mass|nephron loss|renal failure)\\b', values: { kidney: 'mass', intake: 2 } },
        { when: '\\b(total peripheral resistance|vasoconstrict\\w*)\\b', values: { tpr: 1.6, day: 1 } },
      ] },
      [{ text: 'The renal–body fluid feedback system sets long-term arterial pressure where the renal output curve for salt and water meets the intake line; acute pressure rises from 100 to 200 mmHg raise output six to eightfold; with the renin–angiotensin–aldosterone system working the chronic curve is very steep, so large changes in salt intake change pressure only a few mmHg; when angiotensin cannot change, pressure becomes salt sensitive; raising peripheral resistance alone does not raise long-term pressure if the kidneys are normal.', sourceIds: ['guyton12-ch19'] },
       { text: 'The renal output curves, the time course and the effect of each kidney change are teaching curves through the textbook anchors; the drops in the ureters are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\blong[- ]term (control|regulation) of (arterial |blood )?pressure\\b', '\\bpressure (natriuresis|diuresis)\\b', '\\brenal (output|function) curve\\b', '\\b(renal[- ]body fluid|renal-fluid) feedback\\b', '\\bsalt (intake|sensitiv\\w*)\\b', '\\b(high|low)[- ]salt (diet|intake)\\b', '\\brenin[- ]angiotensin\\b'],
    avoid: ['\\bglomerular filtration\\b', '\\btubul\\w*\\b'],
  };

  const covr: Concept = {
    ...custom('phys-co-venous-return', 'Cardiac output and venous return: where the two curves meet', TH,
      ['cardiac output', 'venous return', 'venous return curve', 'cardiac output curve', 'mean systemic filling pressure', 'mean circulatory filling pressure', 'resistance to venous return', 'regulation of cardiac output', 'guyton curves', 'cardiac output and venous return curves', 'equilibrium of cardiac output and venous return'],
      K, { mode: 'covr', vol: 5000, heart: 1, rvr: 1, symp: 15, reflex: false }, BODY,
      'The real heart and the whole body\'s vessels. The heart pumps out what returns to it, and the veins return blood according to the filling pressure and resistance. Change blood volume, the heart\'s strength, sympathetic drive or resistance to venous return, and see where the two computed curves cross.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('vol', 'Blood volume', 5000, 3500, 7000, ' mL', undefined, 50),
        slider('heart', 'Heart strength', 1, 0.3, 1.6, ' × normal', undefined, 0.05),
        slider('symp', 'Sympathetic drive', 15, 0, 100, '%', 'Faster, stronger heart and tighter veins.'),
        slider('rvr', 'Resistance to venous return', 1, 0.5, 2, ' × normal', undefined, 0.05),
        { id: 'reflex', label: 'Let the baroreceptor reflex act', kind: 'toggle', default: false },
      ],
      predict: [
        { question: 'A litre of blood is transfused. What happens to the venous return curve?', options: ['It shifts right: the mean systemic filling pressure rises', 'It shifts left', 'Only the cardiac output curve moves'], answer: 0, explain: 'More blood in the same vessels stretches them more, raising the mean systemic filling pressure; the venous return curve moves right and the new crossing is at a higher output and right atrial pressure.', setup: { vol: 5000 }, reveal: { vol: 6000 } },
        { question: 'The heart weakens to half strength with no reflexes. What happens at the crossing point?', options: ['Output falls and right atrial pressure rises', 'Output rises', 'Right atrial pressure falls'], answer: 0, explain: 'The cardiac output curve drops, so it meets the unchanged venous return curve lower down and further right: less output, more blood backed up in the veins.', setup: { heart: 1 }, reveal: { heart: 0.5 } },
      ],
      presets: [
        { when: '\\b(transfus\\w*|hypervolaemia|hypervolemia|fluid overload)\\b', values: { vol: 6000 } },
        { when: '\\b(haemorrhage|hemorrhage|blood loss|hypovolaemia|hypovolemia|dehydrat\\w*)\\b', values: { vol: 4300 } },
        { when: '\\b(sympathetic|venoconstrict\\w*)\\b', values: { symp: 60 } },
        { when: '\\b(heart failure|weak heart|myocardial infarction)\\b', values: { heart: 0.45 } },
        { when: '\\b(anaemia|anemia|arteriovenous fistula|av fistula|beriberi|thyrotoxicosis)\\b', values: { rvr: 0.6 } },
      ] },
      [{ text: 'Cardiac output is controlled mainly by venous return (the heart pumps what returns to it); venous return equals the mean systemic filling pressure (about 7 mmHg) minus the right atrial pressure, divided by the resistance to venous return (about 1.4 mmHg per L/min); return levels off below a right atrial pressure of about −2 to −4 mmHg as the great veins collapse; strong sympathetic stimulation raises the filling pressure about 2.5 times; the normal heart\'s output curve levels off near 13 L/min and sympathetic stimulation raises it further.', sourceIds: ['guyton12-ch20'] },
       { text: 'The output curve is computed from the P3 heart model at each filling pressure and levels off at about 7 L/min with resting drive, lower than the textbook\'s 13, because the model\'s ventricle stiffens more as it fills; the drive gains, the lung offset between right atrial and lung-vein pressure and the venous constants are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bvenous return\\b', '\\bmean (systemic|circulatory) filling pressure\\b', '\\bresistance to venous return\\b', '\\bregulation of cardiac output\\b', '\\bcardiac output curves?\\b'],
    avoid: ['\\b(stroke volume|ejection fraction|exercise heart rate)\\b', '\\bmeasur\\w* (of )?cardiac output\\b'],
  };

  const failure: Concept = {
    ...custom('phys-heart-failure', 'Heart failure: compensation, decompensation and oedema', TH,
      ['heart failure', 'cardiac failure', 'congestive heart failure', 'compensated heart failure', 'decompensated heart failure', 'left heart failure', 'right heart failure', 'pulmonary oedema', 'pulmonary edema', 'fluid retention in heart failure', 'cardiac reserve', 'low output failure'],
      K, { mode: 'failure', heart: 0.4, treat: 'none', day: 14 }, { position: [0.0, 0.02, 0.95], target: [0.0, 0.02, 0.0] },
      'The real heart, lungs and great vessels. Weaken the heart and follow the circulation from the first seconds (sympathetic reflexes) through the days (the kidneys keep salt and water). A moderately weak heart compensates; a very weak one goes on filling the lungs. Add a drug that strengthens the heart or a diuretic.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('heart', 'Heart strength left', 0.4, 0.15, 0.9, ' × normal', undefined, 0.05),
        ch('treat', 'Treatment from day 7', 'none', [['none', 'None'], ['inotrope', 'Strengthen the heart (inotrope)'], ['diuretic', 'Diuretic']]),
        slider('day', 'Day', 14, -1, 14, '', undefined, 0.5),
      ],
      predict: [
        { question: 'After a moderate heart attack, how does the body bring the output back over the following days?', options: ['The kidneys keep salt and water; more blood raises filling pressure and output', 'The heart muscle regrows', 'The arteries widen'], answer: 0, explain: 'Low renal flow and angiotensin and aldosterone make the kidneys retain fluid. Blood volume and mean filling pressure rise, the weak heart is filled harder, and output returns toward normal at a higher right atrial pressure.', setup: { heart: 0.4, day: 0 }, reveal: { heart: 0.4, day: 14 } },
        { question: 'The heart is left with only a fifth of its strength. What happens over two weeks without treatment?', options: ['Fluid keeps building up and the lungs flood (decompensation)', 'It compensates as before', 'The output becomes normal'], answer: 0, explain: 'Even with a high filling pressure the heart cannot restore a normal pressure at the kidneys, so they never stop retaining fluid; filling pressures rise until lung capillary pressure passes about 28 mmHg and pulmonary oedema follows.', setup: { heart: 0.2, day: 2 }, reveal: { heart: 0.2, day: 14 } },
      ],
      presets: [
        { when: '\\b(decompensat\\w*|pulmonary o?edema|acute pulmonary)\\b', values: { heart: 0.2 } },
        { when: '\\bcompensat\\w*\\b', values: { heart: 0.45 } },
        { when: '\\b(digitalis|digoxin|inotrop\\w*)\\b', values: { treat: 'inotrope', heart: 0.2 } },
        { when: '\\b(diuretic|furosemide|frusemide)\\b', values: { treat: 'diuretic', heart: 0.2 } },
        { when: '\\b(acute|first (minutes|seconds)|moments after)\\b', values: { day: 0 } },
      ] },
      [{ text: 'After acute damage output may fall from about 5 to 2 L/min with right atrial pressure about 4 mmHg; sympathetic reflexes restore output toward 4 L/min within a minute; over days, renal retention of fluid raises blood volume and right atrial pressure and returns output to normal (compensated failure); a heart too weak to restore normal renal function leads to progressive retention (decompensated failure), treated by strengthening the heart or by diuretics; pulmonary oedema follows when lung capillary pressure exceeds about 28 mmHg.', sourceIds: ['guyton12-ch22', 'guyton12-ch38'] },
       { text: 'The course is computed by Ossevia\'s circulation model (the P3 heart, the venous return curve, the reflex and fluid-retaining kidneys); daily retention rates, drug effects and lung capillary pressure (lung-vein pressure + 1) are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(heart|cardiac|congestive) failure\\b', '\\b(compensated|decompensated) (heart )?failure\\b', '\\bpulmonary o?edema\\b', '\\bcardiac reserve\\b'],
    avoid: ['\\b(ejection fraction|pressure[- ]volume loop|starling curve)\\b'],
  };

  const shock: Concept = {
    ...custom('phys-shock', 'Circulatory shock: compensation, the vicious circle and the point of no return', TH,
      ['circulatory shock', 'shock', 'hypovolaemic shock', 'hypovolemic shock', 'haemorrhagic shock', 'hemorrhagic shock', 'cardiogenic shock', 'septic shock', 'anaphylactic shock', 'neurogenic shock', 'irreversible shock', 'progressive shock', 'nonprogressive shock', 'compensated shock', 'distributive shock'],
      K, { mode: 'shock', cause: 'haemorrhage', loss: 30, sev: 'moderate', tx: -1, min: 60 }, BODY,
      'The real heart and the body\'s vessels, coloured by the computed pressure, over four hours. Choose a cause and its size: watch the reflexes and fluid shifts compensate, or the vicious circle of a failing heart and leaking vessels take over. Give blood at different times to find the point of no return.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('cause', 'Cause', 'haemorrhage', [['haemorrhage', 'Haemorrhage'], ['plasma', 'Plasma loss (burns)'], ['cardiogenic', 'Cardiogenic'], ['septic', 'Septic'], ['anaphylactic', 'Anaphylactic'], ['neurogenic', 'Neurogenic']]),
        slider('loss', 'Volume lost (haemorrhage, plasma loss)', 30, 0, 50, '% of blood volume'),
        ch('sev', 'Severity (other causes)', 'moderate', [['mild', 'Mild'], ['moderate', 'Moderate'], ['severe', 'Severe']]),
        ch('tx', 'Give blood at', '-1', [['-1', 'Never'], ['30', '30 min'], ['60', '60 min'], ['90', '90 min'], ['120', '2 hours']]),
        slider('min', 'Minute', 60, 0, 240, ' min', undefined, 2),
      ],
      predict: [
        { question: 'A person loses 30% of their blood volume. With intact reflexes, what usually happens over the next hours?', options: ['It compensates: pressure and output recover (nonprogressive shock)', 'Death within minutes', 'Nothing at all'], answer: 0, explain: 'Sympathetic reflexes tighten arterioles and veins and speed the heart, fluid is drawn in from the tissues and the kidneys keep water: the pressure recovers without the vicious circle taking hold.', setup: { cause: 'haemorrhage', loss: 30, tx: '-1', min: 2 }, reveal: { cause: 'haemorrhage', loss: 30, tx: '-1', min: 240 } },
        { question: 'After a 40% loss, blood is given at 90 minutes, after the heart has started to fail on its own. What happens?', options: ['The pressure recovers for a while, then falls: irreversible shock', 'Full recovery', 'The pressure stays normal'], answer: 0, explain: 'Once the heart muscle, vasomotor centre and capillaries are damaged enough, the deterioration feeds itself; restoring volume no longer stops it. Given at 30 minutes, the same transfusion saves the person.', setup: { cause: 'haemorrhage', loss: 40, tx: '30', min: 240 }, reveal: { cause: 'haemorrhage', loss: 40, tx: '90', min: 240 } },
      ],
      presets: [
        { when: '\\b(burns?|plasma loss|vomiting|diarrho?ea|dehydrat\\w*)\\b', values: { cause: 'plasma' } },
        { when: '\\bcardiogenic\\b', values: { cause: 'cardiogenic', sev: 'severe' } },
        { when: '\\b(septic|sepsis|endotox\\w*)\\b', values: { cause: 'septic' } },
        { when: '\\b(anaphyla\\w*|allerg\\w*)\\b', values: { cause: 'anaphylactic' } },
        { when: '\\b(neurogenic|spinal (cord )?(injury|shock)|spinal anaesthe\\w*)\\b', values: { cause: 'neurogenic' } },
        { when: '\\birreversible\\b', values: { cause: 'haemorrhage', loss: 40, tx: '90' } },
        { when: '\\b(progressive|vicious (cycle|circle))\\b', values: { cause: 'haemorrhage', loss: 40 } },
        { when: '\\b(nonprogressive|compensated)\\b', values: { cause: 'haemorrhage', loss: 25 } },
      ] },
      [{ text: 'About 10% of the blood volume can be removed with almost no effect on pressure or output; greater losses lower output first and then pressure, both reaching zero at about 40 to 45%; sympathetic reflexes allow about 30 to 40% to be survived, against 15 to 20% without them; shock may be nonprogressive (compensated), progressive (cardiac depression, vasomotor failure, capillary leak, acidosis feeding back) or irreversible, when even transfusion fails; septic shock often begins with a high cardiac output, anaphylactic and neurogenic shock follow loss of vascular tone.', sourceIds: ['guyton12-ch24'] },
       { text: 'The course is computed minute by minute by Ossevia\'s circulation model; the rates of fluid shift, heart-muscle damage, vasomotor failure and capillary leak, and the size of each cause, are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(circulatory|hypovol(a)?emic|ha?emorrhagic|cardiogenic|septic|anaphylactic|neurogenic|irreversible|progressive|distributive|compensated) shock\\b([^.]{0,12}\\b(after|from|with|due to|despite|following|caused by)\\b[^.]{0,50})?', '\\bstages? of shock\\b'],
    avoid: ['\\bshockwave\\w*\\b', '\\belectric(al)? shock\\b', '\\bshock absor\\w*\\b', '\\bspinal shock\\b'],
  };

  const all = [flow, pressures, compliance, starling, oedema, local, baro, renal, covr, failure, shock];
  for (const c of all) c.clinical = NOTES[c.id];
  for (const id of ['blood-pressure-cuff', 'exercise-heart-rate-bp', 'lymphatic-drainage', 'leg-ulcers-buerger']) {
    const c = pack.concepts.find((x) => x.id === id);
    if (c && !(c.alsoOn ?? []).includes(TH)) c.alsoOn = [...(c.alsoOn ?? []), TH];
  }
  return all;
}
