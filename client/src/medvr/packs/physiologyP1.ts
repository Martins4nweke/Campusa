// Physiology P1 (cell and membranes): seven concepts. Benchmark: Guyton and Hall, Textbook of Medical Physiology, 12th ed.
// (2011), chapters 2 to 5, cited by chapter for facts and normal values only. All wording, questions and drawings are
// Ossevia's own; nothing is copied from the book (owner's copyright rule, 16 Nov 2026). Open cross-check: OpenStax
// Anatomy and Physiology 2e (cited by name only; its text is not used).
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

export const PHYS_P1_SOURCES = [
  { id: 'guyton12-ch2', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 2: The cell and its functions. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch3', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 3: Genetic control of protein synthesis, cell function, and cell reproduction. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch4', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 4: Transport of substances through cell membranes. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch5', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 5: Membrane potentials and action potentials. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'openstax-ap2e-3-1', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 3.1: The cell membrane. OpenStax (cited by name for facts only: small non-polar molecules cross the lipid bilayer, ions and large polar molecules need membrane proteins). https://openstax.org/books/anatomy-and-physiology-2e/pages/3-1-the-cell-membrane' },
  { id: 'openstax-ap2e-3-4', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 3.4: Protein synthesis. OpenStax (cited by name for facts only: transcription in the nucleus, translation on ribosomes, codons of three bases). https://openstax.org/books/anatomy-and-physiology-2e/pages/3-4-protein-synthesis' },
  { id: 'openstax-ap2e-12-4', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 12.4: The action potential. OpenStax (cited by name for facts only: the resting potential varies between cells and is commonly given as about −70 mV). https://openstax.org/books/anatomy-and-physiology-2e/pages/12-4-the-action-potential' },
];

const NOTES: Record<string, string> = {
  'phys-diffusion': 'Gas exchange in the lung follows the same law: a thicker barrier (fibrosis, fluid in the lung) or less surface (emphysema, part of a lung removed) cuts diffusion. At rest there is spare capacity, so the fall often shows first on exertion: check oxygen saturation during a walk test, not only at rest.',
  'phys-osmosis': 'Water and hypotonic fluids given fast into a vein, or a fast fall in plasma sodium, make cells swell; the brain suffers first (headache, confusion, fits). Low sodium that has lasted for days must be corrected slowly, because brain cells have adapted and shrink harmfully if it rises too fast.',
  'phys-transport': 'Oral rehydration solution works because sodium–glucose co-transport in the gut keeps working in diarrhoea such as cholera: the glucose carries sodium in and water follows. SGLT2-inhibitor drugs for diabetes and heart failure block the same kind of carrier in the kidney, so glucose is lost in the urine.',
  'phys-na-k-pump': 'Digoxin partly blocks the pump in heart muscle: more sodium inside means less calcium is pushed out by the sodium–calcium exchanger, so each beat is stronger. Low plasma potassium makes digoxin more toxic. When blood flow stops (a stroke, a heart attack), pumps run out of ATP and cells swell within minutes.',
  'phys-nernst': 'Plasma potassium sets the potassium equilibrium potential, so a change in it alters the excitability of heart, nerve and muscle. Check the latest potassium before exercising a patient on diuretics, in kidney failure or after vomiting and diarrhoea.',
  'phys-resting-potential': 'High plasma potassium (kidney failure, some drugs) depolarises cells: muscles weaken and the heart can stop. Low potassium hyperpolarises them and causes weakness, cramps and rhythm problems. Either one is a reason to hold exercise and check with the medical team.',
  'phys-protein-synthesis': 'Many diseases come from one faulty protein: in the commonest cystic fibrosis mutation the chloride channel folds badly, is held in the endoplasmic reticulum and broken down, so airway mucus thickens (hence airway clearance physiotherapy). Resistance training builds muscle by raising protein making in the trained fibres.',
};

export function addPhysiologyP1(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P1_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · Cell and membranes';
  const TIER = 'Drawn by Ossevia to teach the idea; the equations and normal values are the textbook ones, and the drawn sizes and rates are teaching values.';
  const K = 'phys-cell';

  const diffusion: Concept = {
    ...custom('phys-diffusion', 'Diffusion across a membrane (Fick\'s law)', TH,
      ['diffusion across a membrane', 'diffusion across membranes', 'diffusion through the cell membrane', 'simple diffusion', 'net diffusion', 'fick\'s law', 'ficks law', 'fick law of diffusion', 'concentration gradient', 'membrane permeability', 'lipid bilayer permeability'],
      K, { mode: 'diffusion', sub: 'o2', hi: 10, lo: 0, area: 1, thick: 1 }, CAM,
      'A membrane between two solutions. Molecules wander both ways, and more go from the crowded side to the less crowded side. Change the concentrations, the membrane area and its thickness, or pick another substance, and see the net flux that Fick\'s law gives.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('sub', 'Substance', 'o2', [['o2', 'Oxygen'], ['co2', 'Carbon dioxide'], ['water', 'Water'], ['na', 'Sodium ions'], ['glucose', 'Glucose']]),
        slider('hi', 'Concentration outside', 10, 0, 20, ' units', undefined, 1),
        slider('lo', 'Concentration inside', 0, 0, 20, ' units', undefined, 1),
        slider('area', 'Membrane area', 1, 0.25, 4, '×', 'Times the normal area.', 0.25),
        slider('thick', 'Membrane thickness', 1, 0.25, 4, '×', 'Times the normal thickness.', 0.25),
      ],
      predict: [
        { question: 'The membrane becomes twice as thick; the concentrations stay the same. What happens to the net flux of oxygen?', options: ['It halves', 'It doubles', 'It stays the same'], answer: 0, explain: 'Flux is inversely proportional to the distance to be crossed: twice the thickness, half the flux. Area works the other way: twice the area, twice the flux.', setup: { sub: 'o2', hi: 10, lo: 0, area: 1, thick: 1 }, reveal: { sub: 'o2', hi: 10, lo: 0, area: 1, thick: 2 } },
        { question: 'The concentration is the same on both sides. What is the net movement?', options: ['None: molecules still cross, but as many each way', 'It keeps going inwards at the same rate', 'It reverses and flows outwards'], answer: 0, explain: 'Diffusion is random movement. With no concentration difference the crossings in each direction are equal, so the net flux is zero although molecules keep moving.', setup: { sub: 'o2', hi: 10, lo: 0, area: 1, thick: 1 }, reveal: { sub: 'o2', hi: 10, lo: 10, area: 1, thick: 1 } },
      ],
      presets: [
        { when: '\\bcarbon dioxide\\b|\\bco2\\b', values: { sub: 'co2' } },
        { when: '\\bwater\\b|\\baquaporins?\\b', values: { sub: 'water' } },
        { when: '\\b(sodium|ions?)\\b', values: { sub: 'na' } },
        { when: '\\bglucose\\b', values: { sub: 'glucose' } },
        { when: '\\b(thick\\w*|fibros\\w*)\\b', values: { thick: 2 } },
        { when: '\\b(surface area|area)\\b', values: { area: 2 } },
        { when: '\\bequilibrium\\b|\\bequal concentrations?\\b', values: { lo: 10 } },
      ] },
      [{ text: 'Net diffusion across a membrane is proportional to the concentration difference and to the membrane\'s permeability, which rises with the area, the lipid solubility or number of open channels, and temperature, and falls with thickness and molecular size.', sourceIds: ['guyton12-ch4'] },
       { text: 'Oxygen, carbon dioxide and other fat-soluble substances cross the lipid layer itself; water crosses mainly through water channels (aquaporins); ions need channels, and glucose needs a carrier.', sourceIds: ['guyton12-ch4', 'openstax-ap2e-3-1'] },
       { text: 'The concentrations are in arbitrary units and the relative permeabilities (oxygen 1, water 0.4, sodium 0.02, glucose 0.001) are teaching values; the membrane is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bfick\\W{0,2}s? (first )?law\\b', '\\b(simple|net|passive) diffusion\\b', '\\bdiffus\\w+ (across|through) (a |the )?(cell |plasma |lipid )?(membranes?|bilayer)\\b', '\\brate of diffusion\\b', '\\bdown (its|a|the) concentration gradient\\b'],
    avoid: ['\\bdiffusion[- ]weighted\\b', '\\b(mri|dwi)\\b', '\\bdiffusing capacity\\b', '\\bfacilitated diffusion\\b'],
  };

  const osmosis: Concept = {
    ...custom('phys-osmosis', 'Osmosis and tonicity: a red cell in different solutions', TH,
      ['osmosis', 'osmotic pressure', 'tonicity', 'isotonic solution', 'hypotonic solution', 'hypertonic solution', 'osmolarity', 'osmolality', 'osmole', 'haemolysis', 'hemolysis', 'crenation', 'cell swelling', 'cell shrinkage', 'red cell in water', 'effective osmole'],
      K, { mode: 'osmosis', bath: 'iso', osm: 290 }, CAM,
      'A red cell in a bath. Water crosses the membrane freely, so it moves until the particles that cannot cross are equally concentrated on both sides. Choose the bath and watch the cell swell, shrink or burst, and see why a solution with the same osmolarity can still be hypotonic.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('bath', 'Bath', 'iso', [['iso', '0.9% saline'], ['half', '0.45% saline'], ['water', 'Pure water'], ['hyper', '3% saline'], ['urea', 'Urea at 290 mOsm'], ['custom', 'Choose the strength']]),
        { ...slider('osm', 'Salt strength', 290, 0, 900, ' mOsm', 'Used when the bath is "Choose the strength".', 10), showWhen: { control: 'bath', value: 'custom' } },
      ],
      predict: [
        { question: 'A red cell is put into 0.45% saline. What happens to it?', options: ['It swells, to about one and a half times its volume', 'It shrinks', 'Nothing: saline is safe for cells'], answer: 0, explain: 'Half-strength saline has about half the particles of the cell\'s contents, so water moves in. Part of the cell (its proteins and solids) does not take part, so the volume rises to about 160%, not 200%.', setup: { bath: 'iso' }, reveal: { bath: 'half' } },
        { question: 'A urea solution has the same osmolarity as the cell (290 mOsm). What happens to a red cell in it?', options: ['It swells and bursts', 'Nothing: the osmolarity matches', 'It shrinks'], answer: 0, explain: 'Urea crosses cell membranes, so it soon has the same concentration inside and out and holds no water outside. The bath acts like water: isosmotic is not the same as isotonic.', setup: { bath: 'iso' }, reveal: { bath: 'urea' } },
      ],
      presets: [
        { when: '\\bhypotonic\\b|\\b0\\.45 ?%', values: { bath: 'half' } },
        { when: '\\b(pure|distilled) water\\b|\\b(haemolys\\w*|hemolys\\w*|burst\\w*)\\b', values: { bath: 'water' } },
        { when: '\\bhypertonic\\b|\\b3 ?% saline\\b|\\bcrenat\\w*\\b|\\bshrink\\w*\\b', values: { bath: 'hyper' } },
        { when: '\\bisotonic\\b|\\b0\\.9 ?%', values: { bath: 'iso' } },
        { when: '\\burea\\b|\\beffective osmol\\w*\\b|\\bisosmotic\\b', values: { bath: 'urea' } },
      ] },
      [{ text: 'Water moves by osmosis towards the side with the higher concentration of particles that cannot cross the membrane; each mOsm per litre of difference exerts about 19.3 mmHg of osmotic pressure.', sourceIds: ['guyton12-ch4'] },
       { text: 'Body fluids are about 300 mOsm per litre (about 282 once particle interactions are allowed for); 0.9% saline and 5% glucose are about isosmotic with them; cells swell in hypotonic solutions and shrink in hypertonic ones; substances that cross cell membranes, such as urea, add to osmolarity but not to tonicity.', sourceIds: ['guyton12-ch25'] },
       { text: 'The cell\'s 290 mOsm, the 40% of its volume taken as osmotically inactive, bursting at about 170% of its volume and 3% saline taken as 1026 mOsm are teaching values; the cell is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bosmo(sis|tic (pressure|gradient|movement))\\b', '\\b(iso|hypo|hyper)tonic (solution|fluid|bath|environment)s?\\b', '\\b(red (blood )?cells?|erythrocytes?|cells?) (placed |put )?in (pure |distilled )?(water|a (hypo|hyper|iso)tonic)\\b', '\\btonicity\\b', '\\b(haemolys|hemolys|crenat)\\w*\\b', '\\bosmol(arity|ality)\\b'],
  };

  const transport: Concept = {
    ...custom('phys-transport', 'Channels, carriers and pumps: the routes across a membrane', TH,
      ['channels, carriers and pumps', 'membrane transport', 'transport across the cell membrane', 'transport across membranes', 'passive transport', 'active transport', 'primary active transport', 'secondary active transport', 'facilitated diffusion', 'carrier mediated transport', 'carrier protein', 'channel protein', 'ion channels', 'co-transport', 'cotransport', 'counter-transport', 'countertransport', 'symport', 'antiport', 'sodium glucose cotransport', 'sglt', 'glucose transporter', 'transport maximum', 'saturation of carriers'],
      K, { mode: 'transport', route: 'carrier', conc: 5, atp: 'on' }, CAM,
      'Six ways across a membrane: through the lipid, through a channel, by a carrier, by a pump, and by the two kinds of secondary active transport. Choose a route and see which way it moves its substance, what drives it, and why carrier routes level off while diffusion keeps rising.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('route', 'Route', 'carrier', [['lipid', 'Through the lipid'], ['channel', 'Through a channel'], ['carrier', 'Carrier (facilitated)'], ['primary', 'Pump (primary active)'], ['co', 'Co-transport (secondary)'], ['counter', 'Counter-transport (secondary)']]),
        slider('conc', 'Concentration', 5, 0, 20, ' mmol/L', 'Of the substance carried, on the side it comes from.', 0.5),
        ch('atp', 'ATP supply', 'on', [['on', 'Normal'], ['off', 'Runs out']]),
      ],
      predict: [
        { question: 'Glucose enters a cell by a carrier. Its concentration doubles from 10 to 20 mmol/L. What happens to the rate of entry?', options: ['It rises by much less than double', 'It doubles', 'It falls'], answer: 0, explain: 'A carrier has a limited number of binding sites. At 10 mmol/L most are already busy, so doubling the concentration raises the rate only from about 71% to about 83% of the maximum (saturation).', setup: { route: 'carrier', conc: 10, atp: 'on' }, reveal: { route: 'carrier', conc: 20, atp: 'on' } },
        { question: 'A cell runs out of ATP. Which route stops at once?', options: ['The pump (primary active transport)', 'Diffusion of oxygen through the lipid', 'Glucose entry by facilitated diffusion'], answer: 0, explain: 'Only primary active transport splits ATP itself. Secondary active transport slows as the sodium gradient runs down over minutes; passive routes carry on.', setup: { route: 'primary', conc: 5, atp: 'on' }, reveal: { route: 'primary', conc: 5, atp: 'off' } },
      ],
      presets: [
        { when: '\\b(simple diffusion|lipid[- ]soluble|through the lipid)\\b', values: { route: 'lipid' } },
        { when: '\\b(ion )?channels?\\b|\\baquaporins?\\b', values: { route: 'channel' } },
        { when: '\\bfacilitated\\b|\\bcarrier\\b|\\bglut\\d?\\b|\\bsaturat\\w*\\b|\\btransport maximum\\b', values: { route: 'carrier' } },
        { when: '\\bprimary active\\b|\\bpumps?\\b|\\batpase\\b', values: { route: 'primary' } },
        { when: '\\b(co-?transport\\w*|symport\\w*|sglt\\d?|sodium[- ]glucose)\\b', values: { route: 'co' } },
        { when: '\\b(counter-?transport\\w*|antiport\\w*|exchanger)\\b', values: { route: 'counter' } },
        { when: '\\b(no atp|atp (runs out|depletion)|ischaemi\\w*|ischemi\\w*|anoxi\\w*)\\b', values: { atp: 'off' } },
      ] },
      [{ text: 'Substances cross membranes by simple diffusion through the lipid or through protein channels, by facilitated diffusion on carriers (which saturate at a maximum rate), or by active transport against their gradient.', sourceIds: ['guyton12-ch4'] },
       { text: 'Primary active transport splits ATP directly (the sodium–potassium pump, calcium pumps, the hydrogen ion pump); secondary active transport uses the sodium gradient, carrying glucose or amino acids in with sodium (co-transport) or moving calcium or hydrogen ions out as sodium enters (counter-transport).', sourceIds: ['guyton12-ch4'] },
       { text: 'Ions and large polar molecules cross only through membrane proteins.', sourceIds: ['openstax-ap2e-3-1'] },
       { text: 'The rates, a carrier maximum of 10 with half its maximum at 4 mmol/L, and 30% of secondary transport left soon after ATP runs out are teaching values; the proteins are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(primary|secondary) active transport\\b', '\\b(passive|active) transport\\b', '\\bfacilitated diffusion\\b', '\\b(carrier|channel|transport) proteins?\\b', '\\b(co|counter)-?transport\\w*\\b', '\\b(symport|antiport)\\w*\\b', '\\btransport (across|through) (the |a )?(cell )?membranes?\\b', '\\bsodium[- ](glucose|amino acid) co-?transport\\w*\\b'],
    avoid: ['\\bsodium[- ]potassium (pump|atpase)\\b', '\\bna\\W{0,3}k\\W{0,3}(pump|atpase)\\b'],
  };

  const pump: Concept = {
    ...custom('phys-na-k-pump', 'The sodium–potassium pump: 3 out, 2 in', TH,
      ['sodium potassium pump', 'sodium-potassium pump', 'sodium–potassium pump', 'na k pump', 'na-k pump', 'na+/k+ pump', 'na+ k+ atpase', 'na+/k+ atpase', 'na-k atpase', 'sodium potassium atpase', 'sodium pump', 'electrogenic pump', 'ouabain', 'cardiac glycoside'],
      K, { mode: 'pump', block: 'none', time: 0, step: 1 }, CAM,
      'The pump in four steps: it takes three sodium ions from inside, splits ATP, turns to face outside and lets them go, then takes in two potassium ions. Step through the cycle or play it, then stop the pump and follow the gradients and the cell volume over the next three hours.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('step', 'Step of the cycle', '1', [['1', '1: three Na⁺ bind'], ['2', '2: ATP split, Na⁺ out'], ['3', '3: two K⁺ bind'], ['4', '4: K⁺ released inside']]),
        ch('block', 'Pump', 'none', [['none', 'Working'], ['atp', 'No ATP (ischaemia)'], ['drug', 'Blocked by digoxin or ouabain']]),
        slider('time', 'Time since the pump stopped', 0, 0, 180, ' min', 'Used when the pump has stopped.', 5),
      ],
      predict: [
        { question: 'In one cycle the pump moves three sodium ions out and two potassium ions in. What does that do to the charge across the membrane?', options: ['One positive charge leaves: the inside becomes more negative', 'Nothing: the charges balance', 'One positive charge enters: the inside becomes more positive'], answer: 0, explain: 'Three positive charges go out and two come in, so each cycle moves one net positive charge out. The pump is electrogenic: in a large nerve fibre it adds about −4 mV to the resting potential.', setup: { block: 'none', step: '1' }, reveal: { block: 'none', step: '2' } },
        { question: 'Blood flow to a tissue stops and its cells run out of ATP. An hour later, what has happened inside the cells?', options: ['Sodium has built up and the cells have swollen', 'Potassium has built up inside', 'Nothing yet: the gradients last for days'], answer: 0, explain: 'The leaks carry on without the pump: sodium (and chloride and water with it) seeps in and potassium seeps out. The cell swells and its resting potential becomes less negative.', setup: { block: 'none', time: 0 }, reveal: { block: 'atp', time: 60 } },
      ],
      presets: [
        { when: '\\b(ischaemi\\w*|ischemi\\w*|no atp|atp (runs out|depletion)|anoxi\\w*|cytotoxic oedema|cytotoxic edema)\\b', values: { block: 'atp', time: 60 } },
        { when: '\\b(digoxin|digitalis|ouabain|cardiac glycosides?)\\b', values: { block: 'drug' } },
        { when: '\\belectrogenic\\b', values: { step: '2' } },
      ] },
      [{ text: 'The sodium–potassium pump moves three sodium ions out and two potassium ions in for each ATP it splits; it keeps sodium low and potassium high inside the cell, is electrogenic, and keeps the cell from swelling.', sourceIds: ['guyton12-ch4'] },
       { text: 'Sodium is about 142 mmol/L outside and about 14 inside, potassium about 4 outside and about 140 inside; the pump adds about −4 mV to the resting potential of a large nerve fibre.', sourceIds: ['guyton12-ch4', 'guyton12-ch5'] },
       { text: 'How fast the gradients run down after the pump stops (a time constant of an hour), where they end and how much the cell swells are teaching values; the pump is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bsodium\\W{1,3}potassium (pump|atpase|exchange pump)\\b', '\\bna\\W{0,3}k\\W{0,3}(pump|atpase)\\b', '\\b(3|three) (na|sodium)\\w* (ions )?out\\b', '\\belectrogenic pump\\b', '\\b(digoxin|ouabain|digitalis) (blocks|inhibits)\\b'],
  };

  const nernst: Concept = {
    ...custom('phys-nernst', 'Equilibrium potential: the Nernst equation', TH,
      ['nernst equation', 'nernst potential', 'equilibrium potential', 'potassium equilibrium potential', 'sodium equilibrium potential', 'chloride equilibrium potential', 'calcium equilibrium potential', 'diffusion potential', 'electrochemical gradient', 'electrochemical equilibrium', 'reversal potential'],
      K, { mode: 'nernst', ion: 'k', cin: 100, cout: 100, temp: 37 }, CAM,
      'One ion and a membrane with open channels for it only. The ion spreads down its concentration gradient until the charge it carries builds a voltage strong enough to stop it. Choose the ion, change the concentrations on each side and the temperature, and read the voltage from the Nernst equation.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('ion', 'Ion', 'k', [['k', 'Potassium'], ['na', 'Sodium'], ['cl', 'Chloride'], ['ca', 'Calcium']]),
        slider('cout', 'Outside concentration', 100, 5, 500, '% of normal', 'Normal: K⁺ 4, Na⁺ 142, Cl⁻ 103, Ca²⁺ 2.4 mmol/L.', 5),
        slider('cin', 'Inside concentration', 100, 5, 500, '% of normal', 'Normal: K⁺ 140, Na⁺ 14, Cl⁻ 4, Ca²⁺ 0.0001 mmol/L.', 5),
        slider('temp', 'Temperature', 37, 0, 45, ' °C', undefined, 1),
      ],
      predict: [
        { question: 'Potassium is 140 mmol/L inside and 4 outside, and only potassium can cross. What voltage does the inside settle at?', options: ['About −94 mV', 'About +61 mV', 'About 0 mV'], answer: 0, explain: 'Potassium leaves down its 35-fold gradient, taking positive charge out until the inside is negative enough to hold it back: 61.5 × log₁₀(4 ÷ 140) is about −95 mV at body temperature (Guyton, rounding the constant to 61, gives −94).', setup: { ion: 'k', cin: 100, cout: 100, temp: 37 }, reveal: { ion: 'k', cin: 100, cout: 100, temp: 37 } },
        { question: 'Outside potassium doubles, from 4 to 8 mmol/L. What happens to the potassium equilibrium potential?', options: ['It becomes about 18 mV less negative (about −76 mV)', 'It becomes twice as negative', 'Nothing: only the inside concentration counts'], answer: 0, explain: 'The potential follows the logarithm of the ratio: halving the ratio shifts it by 61.5 × log₁₀ 2, about 18 mV, towards zero. This is why high plasma potassium depolarises cells.', setup: { ion: 'k', cin: 100, cout: 100, temp: 37 }, reveal: { ion: 'k', cin: 100, cout: 200, temp: 37 } },
      ],
      presets: [
        { when: '\\bsodium\\b|\\bna\\+?\\b', values: { ion: 'na' } },
        { when: '\\bchloride\\b|\\bcl-?\\b', values: { ion: 'cl' } },
        { when: '\\bcalcium\\b|\\bca2?\\+?\\b', values: { ion: 'ca' } },
        { when: '\\bpotassium\\b|\\bk\\+\\b', values: { ion: 'k' } },
        { when: '\\b(hyperkal\\w*|high (plasma )?potassium)\\b', values: { ion: 'k', cout: 200 } },
        { when: '\\b(hypokal\\w*|low (plasma )?potassium)\\b', values: { ion: 'k', cout: 60 } },
      ] },
      [{ text: 'An ion\'s equilibrium (Nernst) potential is the voltage that just balances its concentration gradient; at body temperature it is about 61 mV for each tenfold ratio of a singly charged ion: potassium about −94 mV, sodium about +61 mV.', sourceIds: ['guyton12-ch5'] },
       { text: 'The voltage is computed from E = (RT ÷ zF) ln(outside ÷ inside) with the gas constant, Faraday\'s constant and the chosen temperature; the chloride and calcium values follow from the same equation.', sourceIds: ['guyton12-ch5'] },
       { text: 'Inside calcium of 0.0001 mmol/L is a teaching value for "about 10⁻⁴ mmol/L"; the membrane and the dots are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bnernst\\b', '\\b(equilibrium|reversal) potentials?\\b', '\\belectrochemical (gradient|equilibrium|driving force)\\b', '\\bdiffusion potential\\b'],
  };

  const resting: Concept = {
    ...custom('phys-resting-potential', 'Resting membrane potential: the Goldman equation', TH,
      ['resting membrane potential', 'resting potential', 'membrane potential', 'goldman equation', 'goldman-hodgkin-katz', 'goldman hodgkin katz', 'ghk equation', 'leak channels', 'potassium leak channels', 'potassium leak', 'hyperkalaemia', 'hyperkalemia', 'hypokalaemia', 'hypokalemia', 'resting membrane potential of nerve'],
      K, { mode: 'goldman', ko: 4, pna: 1, pump: 'on' }, CAM,
      'A nerve membrane at rest: many open potassium leak channels, a few sodium ones, and the pump. The voltage settles near the potassium potential, pulled a little towards sodium\'s. Change outside potassium, the sodium leak and the pump to see where it sits, worked out with the Goldman equation.',
      { tier: 'simplified', tierNote: TIER, controls: [
        slider('ko', 'Outside potassium', 4, 1, 12, ' mmol/L', 'Normal plasma potassium is about 3.5 to 5 mmol/L.', 0.5),
        slider('pna', 'Sodium permeability', 1, 0.2, 20, '% of potassium\'s', 'At rest the membrane is about 100 times as permeable to potassium.', 0.2),
        ch('pump', 'Sodium–potassium pump', 'on', [['on', 'Working'], ['off', 'Stopped']]),
      ],
      predict: [
        { question: 'Potassium alone would hold the membrane at −94 mV, but a large nerve fibre rests at about −90 mV. What makes the difference?', options: ['A small sodium leak pulls it towards +61 mV; the pump then adds about −4 mV', 'Chloride pumps', 'The cell is warmer than the body'], answer: 0, explain: 'The few open sodium channels let some sodium in, bringing the voltage to about −86 mV; the pump\'s net outward charge adds about −4 mV, giving about −90 mV.', setup: { ko: 4, pna: 0.2, pump: 'off' }, reveal: { ko: 4, pna: 1, pump: 'on' } },
        { question: 'Plasma potassium rises from 4 to 8 mmol/L (hyperkalaemia). What happens to the resting potential?', options: ['It becomes less negative (depolarised)', 'It becomes more negative', 'It does not change'], answer: 0, explain: 'With more potassium outside, less leaks out, so the voltage moves towards zero, here by about 15 mV. Cells first become easier to excite, then sodium channels inactivate and they fail: muscle weakness and a heart that can stop.', setup: { ko: 4, pna: 1, pump: 'on' }, reveal: { ko: 8, pna: 1, pump: 'on' } },
      ],
      presets: [
        { when: '\\b(hyperkal\\w*|high (plasma |serum )?potassium)\\b', values: { ko: 8 } },
        { when: '\\b(hypokal\\w*|low (plasma |serum )?potassium)\\b', values: { ko: 2.5 } },
        { when: '\\b(pump (stops|stopped|blocked)|ouabain|no atp)\\b', values: { pump: 'off' } },
      ] },
      [{ text: 'A large nerve fibre rests at about −90 mV: its potassium leak channels are about 100 times as permeable to potassium as to sodium, so potassium alone would give about −94 mV, adding the sodium leak gives about −86 mV, and the sodium–potassium pump adds about −4 mV.', sourceIds: ['guyton12-ch5'] },
       { text: 'The resting potential varies between cells; an open textbook gives about −70 mV as the usual figure, while Ossevia follows Guyton\'s value for a large nerve fibre.', sourceIds: ['openstax-ap2e-12-4'] },
       { text: 'The voltage is computed with the Goldman–Hodgkin–Katz equation for potassium and sodium, chloride taken as at equilibrium, plus the pump\'s −4 mV; the membrane is drawn.', sourceIds: ['guyton12-ch5'], status: 'illustrative' }]),
    patterns: ['\\bresting (membrane )?potentials?\\b', '\\bgoldman\\b', '\\b(potassium |k\\+? )?leak (channels?|currents?)\\b', '\\bmembrane potential at rest\\b', '\\b(hyperkal|hypokal)a?emi\\w*\\b'],
  };

  const protein: Concept = {
    ...custom('phys-protein-synthesis', 'Cell organelles and protein making: from gene to destination', TH,
      ['protein synthesis', 'protein making', 'transcription and translation', 'gene expression', 'messenger rna', 'mrna', 'ribosomes', 'ribosome', 'rough endoplasmic reticulum', 'endoplasmic reticulum', 'golgi apparatus', 'golgi', 'cell organelles', 'organelles', 'mitochondria', 'lysosomes', 'exocytosis', 'secretory vesicles', 'genetic code', 'codon', 'codons'],
      K, { mode: 'protein', step: 1, dest: 'secrete' }, CAM,
      'A cell drawn with its main organelles. Follow one protein in six steps: copied from its gene in the nucleus, built on ribosomes of the rough endoplasmic reticulum, finished in the Golgi apparatus, and sent out of the cell, into the membrane or to a lysosome. A short overview.',
      { tier: 'simplified', tierNote: 'A drawn cell, not to scale: a short overview of protein making, as the owner chose for biochemistry-heavy topics.', controls: [
        ch('step', 'Step', '1', [['1', '1: nucleus'], ['2', '2: nuclear pore'], ['3', '3: ribosomes'], ['4', '4: endoplasmic reticulum'], ['5', '5: Golgi apparatus'], ['6', '6: destination']]),
        ch('dest', 'Destination', 'secrete', [['secrete', 'Secreted (exocytosis)'], ['membrane', 'Stays in the membrane'], ['lysosome', 'Lysosome']]),
      ],
      predict: [
        { question: 'A gland cell makes a hormone for export. After the endoplasmic reticulum, which organelle finishes and packs it?', options: ['The Golgi apparatus', 'The mitochondria', 'The nucleus'], answer: 0, explain: 'Vesicles from the endoplasmic reticulum carry the new protein to the Golgi apparatus, which modifies it, sorts it and packs it into secretory vesicles.', setup: { step: '4', dest: 'secrete' }, reveal: { step: '5', dest: 'secrete' } },
        { question: 'Where are the amino acids of a secreted protein joined together?', options: ['On ribosomes attached to the rough endoplasmic reticulum', 'In the nucleus', 'In the Golgi apparatus'], answer: 0, explain: 'The messenger RNA leaves the nucleus and is read by ribosomes. For proteins that are secreted or go into membranes, those ribosomes sit on the rough endoplasmic reticulum and thread the chain into it.', setup: { step: '2', dest: 'secrete' }, reveal: { step: '3', dest: 'secrete' } },
      ],
      presets: [
        { when: '\\btranscri\\w*\\b|\\bnucleus\\b', values: { step: '1' } },
        { when: '\\b(translat\\w*|ribosomes?|codons?)\\b', values: { step: '3' } },
        { when: '\\b(endoplasmic reticulum)\\b', values: { step: '4' } },
        { when: '\\b(exocytosis|secret\\w*)\\b', values: { step: '6', dest: 'secrete' } },
        { when: '\\bgolgi\\b', values: { step: '5' } },
        { when: '\\blysosom\\w*\\b', values: { step: '6', dest: 'lysosome' } },
        { when: '\\b(membrane proteins?|receptors?|channels?)\\b', values: { step: '6', dest: 'membrane' } },
      ] },
      [{ text: 'A gene is copied into messenger RNA in the nucleus (transcription); ribosomes read it three bases (one codon) at a time and join the amino acids (translation).', sourceIds: ['guyton12-ch3', 'openstax-ap2e-3-4'] },
       { text: 'Proteins for export or for membranes are made on ribosomes of the rough endoplasmic reticulum, carried in vesicles to the Golgi apparatus, then packed into secretory vesicles (released by exocytosis) or lysosomes; the mitochondria make most of the cell\'s ATP.', sourceIds: ['guyton12-ch2'] },
       { text: 'The cell and the path are drawn, not to scale, as a short overview.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bprotein (synthesis|making|production)\\b', '\\btranscription (and|then) translation\\b', '\\b(rough )?endoplasmic reticulum\\b', '\\bgolgi (apparatus|body|complex)\\b', '\\b(cell|cellular) organelles?\\b', '\\bsecretory (pathway|vesicles?)\\b', '\\bgenetic code\\b'],
    avoid: ['\\bsarcoplasmic reticulum\\b'],
  };

  const all = [diffusion, osmosis, transport, pump, nernst, resting, protein];
  for (const c of all) c.clinical = NOTES[c.id];
  return all;
}
