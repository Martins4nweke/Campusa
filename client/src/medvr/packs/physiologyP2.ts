// Physiology P2 (nerve and muscle): seven concepts and three links. Benchmark: Guyton and Hall, Textbook of Medical
// Physiology, 12th ed. (2011), chapters 5 to 8, cited by chapter for facts and normal values only. All wording, questions
// and drawings are Ossevia's own; nothing is copied from the book (owner's copyright rule, 16 Nov 2026). Open cross-check:
// OpenStax Anatomy and Physiology 2e (cited by name only). Where another shelf already teaches a topic (length-tension,
// motor units, the nerve conduction study), the concept is linked onto this shelf with alsoOn instead of being rebuilt.
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

export const PHYS_P2_SOURCES = [
  { id: 'guyton12-ch6', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 6: Contraction of skeletal muscle. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch7', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 7: Excitation of skeletal muscle: neuromuscular transmission and excitation-contraction coupling. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch8', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 8: Excitation and contraction of smooth muscle. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'hodgkin-huxley1952', citation: 'Hodgkin, A. L., & Huxley, A. F. (1952). A quantitative description of membrane current and its application to conduction and excitation in nerve. Journal of Physiology, 117(4), 500-544 (the equations Ossevia solves for the action potential).' },
  { id: 'hursh1939', citation: 'Hursh, J. B. (1939). Conduction velocity and diameter of nerve fibers. American Journal of Physiology, 127(1), 131-139 (about 6 m/s for each micrometre of myelinated fibre diameter).' },
  { id: 'openstax-ap2e-10-3', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 10.3: Muscle fiber contraction and relaxation. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/10-3-muscle-fiber-contraction-and-relaxation' },
  { id: 'openstax-ap2e-10-5', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 10.5: Types of muscle fibers. OpenStax (cited by name for facts only: slow oxidative, fast oxidative and fast glycolytic fibres). https://openstax.org/books/anatomy-and-physiology-2e/pages/10-5-types-of-muscle-fibers' },
  { id: 'openstax-ap2e-10-8', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 10.8: Smooth muscle. OpenStax (cited by name for facts only: no sarcomeres, thin filaments anchored to dense bodies). https://openstax.org/books/anatomy-and-physiology-2e/pages/10-8-smooth-muscle' },
];

const NOTES: Record<string, string> = {
  'phys-action-potential': 'Local anaesthetics block sodium channels, and thin pain fibres are blocked before large motor and position fibres. After a nerve block or spinal anaesthetic, check sensation, strength and balance before the patient stands or walks.',
  'phys-refractory': 'The refractory period caps how fast a nerve can fire and keeps an impulse from running backwards. Drugs such as carbamazepine and phenytoin slow the recovery of sodium channels, which damps the rapid, repeated firing of a seizure; they can cause dizziness and unsteadiness, so watch balance during exercise.',
  'phys-conduction': 'In Guillain–Barré syndrome and multiple sclerosis, damaged myelin slows conduction or blocks it: weakness, numbness and slowed or absent reflexes follow. Warmth makes conduction in damaged nerves fail sooner, so in multiple sclerosis keep exercise sessions cool, with rests and fluids.',
  'phys-nmj': 'In myasthenia gravis weakness grows with repeated effort and later in the day. Treat soon after a pyridostigmine dose, use short sets with rests, and watch breathing and swallowing. After botulinum toxin for spasticity, the weeks of greatest weakness are the time for stretching, splinting and task practice.',
  'phys-sliding-filaments': 'A muscle kept short (in a cast, or by spasticity) loses sarcomeres in series, so it becomes stiff and works best at a shorter length; a muscle kept long adds them. Positioning, splinting and stretching aim to keep the working length of muscles near normal.',
  'phys-twitch-tetanus': 'Choose an electrical stimulation frequency that gives a fused contraction (often 30 to 50 Hz) without going higher, which only tires the muscle faster. Bed rest and immobilisation waste postural muscles rich in slow fibres, such as the soleus, early: start standing and calf work soon.',
  'phys-smooth-muscle': 'Many blood pressure drugs relax vascular smooth muscle (calcium channel blockers, alpha blockers, nitrates); after starting or raising them, sit patients up and stand them slowly, as they can feel dizzy. Airway smooth muscle is what tightens in asthma, and inhaled bronchodilators relax it.',
};

export function addPhysiologyP2(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P2_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · Nerve and muscle';
  const TIER = 'Drawn by Ossevia to teach the idea; the equations and normal values are the textbook ones, and the drawn sizes and rates are teaching values.';
  const REAL = 'A real Z-Anatomy model with a drawing beside it; the curves are computed by Ossevia, with teaching values marked.';
  const N = 'phys-nerve', M = 'phys-muscle';

  const ap: Concept = {
    ...custom('phys-action-potential', 'The action potential: sodium and potassium channels', TH,
      ['action potential', 'nerve action potential', 'the action potential', 'depolarisation', 'depolarization', 'repolarisation', 'repolarization', 'overshoot', 'after-hyperpolarisation', 'after-hyperpolarization', 'voltage-gated sodium channels', 'voltage gated sodium channels', 'voltage-gated potassium channels', 'sodium channel inactivation', 'threshold potential', 'all or none', 'all-or-none law', 'hodgkin huxley', 'hodgkin-huxley', 'local anaesthetic', 'local anesthetic', 'tetrodotoxin'],
      N, { mode: 'ap', stim: 1.5, block: 'none', at: 2.05 }, CAM,
      'A patch of nerve membrane with its sodium and potassium channels. Give a stimulus and watch the sodium gates open, the inside swing positive, the sodium channels shut and the potassium channels bring it back. Change the stimulus, block the sodium channels, or scrub through the milliseconds.',
      { tier: 'simplified', tierNote: TIER, controls: [
        slider('stim', 'Stimulus strength', 1.5, 0, 3, '× threshold', 'A 0.5 ms pulse; 1 is just enough to fire the resting nerve.', 0.1),
        ch('block', 'Sodium channel blocker', 'none', [['none', 'None'], ['la', 'Local anaesthetic (half blocked)'], ['ttx', 'Tetrodotoxin (all blocked)']]),
        slider('at', 'Moment shown', 2.05, 0, 6, ' ms', 'Paused, the view shows this moment; Play runs the 6 ms slowly.', 0.05),
      ],
      predict: [
        { question: 'The stimulus is doubled, from 1.5 to 3 times threshold. What happens to the action potential?', options: ['It stays about the same size', 'It becomes twice as tall', 'It splits into two'], answer: 0, explain: 'Once threshold is passed, the sodium channels open each other in a runaway, and the spike\'s size is set by the sodium and potassium channels, not the stimulus: all or none. A stronger stimulus only starts it a little sooner.', setup: { stim: 1.5, block: 'none', at: 2.05 }, reveal: { stim: 3, block: 'none', at: 2.05 } },
        { question: 'A local anaesthetic blocks half the sodium channels. What does a normal stimulus now do?', options: ['Nothing: no action potential', 'A normal action potential', 'A longer action potential'], answer: 0, explain: 'With half the sodium current gone, the inflow of sodium cannot outrun the outflow of potassium, so the runaway never starts. Only a much stronger stimulus fires a smaller spike.', setup: { stim: 1.5, block: 'none', at: 2.05 }, reveal: { stim: 1.5, block: 'la', at: 2.05 } },
      ],
      presets: [
        { when: '\\b(local an(a)?esthe\\w*|lidocaine|lignocaine|bupivacaine|nerve block)\\b', values: { block: 'la' } },
        { when: '\\b(tetrodotoxin|ttx|puffer ?fish)\\b', values: { block: 'ttx' } },
        { when: '\\b(sub-?threshold|below threshold|local response)\\b', values: { stim: 0.8 } },
        { when: '\\brepolari[sz]\\w*\\b', values: { at: 2.4 } },
        { when: '\\bafter-?hyperpolari[sz]\\w*\\b', values: { at: 3.2 } },
      ] },
      [{ text: 'A large nerve fibre rests at about −90 mV; a rise of 15 to 30 mV opens enough voltage-gated sodium channels to start a runaway; the spike overshoots to about +35 mV, the sodium channels inactivate within a fraction of a millisecond, and slower potassium channels repolarise the membrane.', sourceIds: ['guyton12-ch5'] },
       { text: 'The trace and the conductances are computed from the Hodgkin–Huxley equations.', sourceIds: ['hodgkin-huxley1952'] },
       { text: 'The gates are sped up 3.8 times (as at about 18.5 °C) and the voltage is rescaled to Guyton\'s large nerve (rest −90, peak about +35 mV); half-blocked for a local anaesthetic is a teaching value; the channels and ions are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(nerve |muscle )?action potentials?\\b', '\\b(de|re)polari[sz](e|es|ed|ing|ation)\\b', '\\bvoltage[- ]gated (sodium|potassium|na|k)\\b', '\\ball[- ]or[- ]none\\b', '\\bthreshold (potential|stimulus|voltage)\\b', '\\bsub-?threshold stimul\\w*\\b', '\\bsodium channels? (open|inactivat\\w*|block\\w*)\\b'],
    avoid: ['\\b(electrical stimulation|electrotherapy|tens|nmes|electrodes?)\\b', '\\b(cardiac|heart|ventricular|pacemaker|sa node)\\b', '\\brefractory\\b'],
  };

  const refractory: Concept = {
    ...custom('phys-refractory', 'Refractory periods: when a nerve cannot fire again', TH,
      ['refractory period', 'refractory periods', 'absolute refractory period', 'relative refractory period', 'refractoriness', 'maximum firing rate of a nerve', 'second stimulus'],
      N, { mode: 'refractory', gap: 3, s2: 1.5 }, CAM,
      'Two stimuli, one after the other. Shorten the gap between them and raise the second one\'s strength: soon after a spike no stimulus works, then only a strong one, then a normal one again. The graph shows how strong the second stimulus must be at each interval.',
      { tier: 'simplified', tierNote: TIER, controls: [
        slider('gap', 'Interval between stimuli', 3, 0.5, 10, ' ms', undefined, 0.1),
        slider('s2', 'Second stimulus strength', 1.5, 0.5, 8, '× threshold', undefined, 0.1),
      ],
      predict: [
        { question: 'A second stimulus, eight times threshold, comes 1.5 ms after the first spike. Does the nerve fire again?', options: ['No: it is in the absolute refractory period', 'Yes: it is strong enough', 'Yes, but the spike is smaller'], answer: 0, explain: 'Just after a spike the sodium channels are inactivated: their inner gates stay shut whatever the voltage, so no stimulus can start another spike until they recover.', setup: { gap: 3, s2: 1.5 }, reveal: { gap: 1.5, s2: 8 } },
        { question: 'At 3 ms, a 1.5 × threshold stimulus fails. What will fire the nerve at that interval?', options: ['A stronger stimulus', 'Nothing until 10 ms', 'A weaker but longer stimulus'], answer: 0, explain: 'This is the relative refractory period: some sodium channels have recovered, but potassium channels are still open and fighting back, so the threshold is raised; here about 3 times threshold works.', setup: { gap: 3, s2: 1.5 }, reveal: { gap: 3, s2: 4 } },
      ],
      presets: [
        { when: '\\babsolute refractory\\b', values: { gap: 1.5, s2: 8 } },
        { when: '\\brelative refractory\\b', values: { gap: 3, s2: 4 } },
      ] },
      [{ text: 'During the absolute refractory period no second spike can be started, because the sodium channels are inactivated; in large myelinated fibres it lasts about 1/2500 s, capping firing near 2500 impulses a second; in the relative period a stronger stimulus is needed.', sourceIds: ['guyton12-ch5'] },
       { text: 'The strengths needed are computed from the Hodgkin–Huxley equations, sped up 3.8 times; this model\'s refractory times are longer than a large mammalian fibre\'s (teaching values).', sourceIds: ['hodgkin-huxley1952'], status: 'illustrative' }]),
    patterns: ['\\brefractory (period|phase|state)s?\\b', '\\brefractoriness\\b'],
    avoid: ['\\b(cardiac|heart|ventricular|myocardial|atrial)\\b'],
  };

  const conduction: Concept = {
    ...custom('phys-conduction', 'Conduction speed: myelin and fibre size', TH,
      ['myelination', 'myelinated fibres', 'myelinated fibers', 'myelinated axons', 'unmyelinated fibres', 'unmyelinated fibers', 'unmyelinated axons', 'nerve fibre types', 'nerve fiber types', 'classification of nerve fibres', 'classification of nerve fibers', 'types of nerve fibres', 'a delta fibres', 'a delta fibers', 'fibre diameter and conduction', 'speed of nerve conduction', 'how fast nerves conduct'],
      N, { mode: 'conduction', diam: 15, myelin: 'myel', dist: 1 }, CAM,
      'A real median nerve, and one of its fibres drawn beside it. Change the fibre\'s diameter, take its myelin away or damage it, and watch the impulse jump from node to node or creep along. The graph shows conduction speed against diameter, with and without myelin.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('diam', 'Fibre diameter', 15, 0.2, 20, ' µm', undefined, 0.2),
        ch('myelin', 'Myelin', 'myel', [['myel', 'Myelinated'], ['unmyel', 'Unmyelinated'], ['demyel', 'Myelin damaged']]),
        slider('dist', 'Distance', 1, 0.1, 1.2, ' m', 'About 1 m from the spinal cord to the foot.', 0.1),
      ],
      predict: [
        { question: 'A myelinated fibre twice as wide (6 to 12 µm) conducts:', options: ['About twice as fast', 'About four times as fast', 'At the same speed'], answer: 0, explain: 'In myelinated fibres speed rises in proportion to diameter, about 6 m/s for each micrometre: 36 m/s becomes about 72 m/s. In bare fibres it rises only with the square root.', setup: { diam: 6, myelin: 'myel' }, reveal: { diam: 12, myelin: 'myel' } },
        { question: 'The myelin of a large motor fibre is damaged, as in Guillain–Barré syndrome. What happens to conduction?', options: ['It slows, and can fail altogether', 'It speeds up', 'Nothing: the axon is intact'], answer: 0, explain: 'Without insulation the current leaks out between nodes, so it takes longer to reach the next node or never reaches threshold there: slowed conduction and conduction block.', setup: { diam: 15, myelin: 'myel' }, reveal: { diam: 15, myelin: 'demyel' } },
      ],
      presets: [
        { when: '\\b(unmyelinated|c fib(re|er)s?|slow pain|burning pain)\\b', values: { myelin: 'unmyel', diam: 1 } },
        { when: '\\b(demyelinat\\w*|multiple sclerosis|guillain\\W*barr\\w*|myelin (damage|loss))\\b', values: { myelin: 'demyel' } },
        { when: '\\ba[- ]?(delta|δ) fib(re|er)s?\\b|\\bsharp pain\\b', values: { myelin: 'myel', diam: 3 } },
        { when: '\\ba[- ]?(beta|β) fib(re|er)s?\\b|\\btouch fib(re|er)s?\\b', values: { myelin: 'myel', diam: 9 } },
        { when: '\\ba[- ]?(alpha|α) fib(re|er)s?\\b|\\bmotor fib(re|er)s?\\b', values: { myelin: 'myel', diam: 15 } },
      ] },
      [{ text: 'Conduction ranges from about 0.25 m/s in the smallest unmyelinated fibres to about 100 m/s in the largest myelinated ones; nodes of Ranvier lie about every 1 to 3 mm, and saltatory conduction both speeds conduction and saves energy.', sourceIds: ['guyton12-ch5'] },
       { text: 'Myelinated fibres conduct at about 6 m/s for each micrometre of diameter.', sourceIds: ['hursh1939'] },
       { text: 'Unmyelinated speed taken as the square root of the diameter, damaged myelin as a quarter of the normal speed, and the fibre-class labels are teaching values; the median nerve is a real model and the fibre is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bsaltatory conduction (in|along|of|between|from) (the )?\\w+( \\w+)?\\b', '\\bunmyelinated c fib(re|er)s\\b', '\\b(un)?myelinated (nerve )?(fib(re|er)s?|axons?)\\b', '\\bnodes? of ranvier\\b', '\\bconduction (velocity|speed) (and|depends on|with|of) (fib(re|er) )?(diameter|size|myelin\\w*)\\b', '\\bfib(re|er) (diameter|size)\\b', '\\b(classif\\w*|types?) of (nerve )?fib(re|er)s\\b', '\\ba[- ]?(alpha|beta|gamma|delta|α|β|γ|δ) fib(re|er)s?\\b', '\\bc fib(re|er)s\\b'],
    avoid: ['\\bnerve conduction (study|studies|test)\\b', '\\b(latency|electrodes?)\\b'],
  };

  const nmj: Concept = {
    ...custom('phys-nmj', 'The neuromuscular junction: from nerve impulse to muscle', TH,
      ['neuromuscular junction', 'neuromuscular transmission', 'motor end plate', 'end plate potential', 'end-plate potential', 'acetylcholine release', 'acetylcholine receptors', 'acetylcholinesterase', 'nicotinic receptor', 'nicotinic receptors', 'myasthenia gravis', 'myasthenia', 'curare', 'neuromuscular blocker', 'neuromuscular blocking drugs', 'neostigmine', 'pyridostigmine', 'anticholinesterase', 'botulinum toxin', 'botulinum', 'botox', 'repetitive nerve stimulation', 'safety factor of the neuromuscular junction'],
      N, { mode: 'nmj', state: 'normal', imp: 1, step: 4 }, CAM,
      'A motor nerve terminal and the muscle fibre beneath it. Step through calcium entry, the release of acetylcholine, the end-plate potential and the muscle action potential. Then switch to myasthenia gravis, a blocking drug, neostigmine or botulinum toxin, and follow the end-plate potential over a train of impulses.',
      { tier: 'simplified', tierNote: TIER, controls: [
        ch('state', 'Condition or drug', 'normal', [['normal', 'Normal'], ['mg', 'Myasthenia gravis'], ['neo', 'Neostigmine'], ['mgneo', 'Myasthenia + neostigmine'], ['curare', 'Curare-like blocker'], ['botox', 'Botulinum toxin']]),
        slider('imp', 'Impulse in a train', 1, 1, 10, '', 'Impulses at 3 per second, as in a repetitive nerve stimulation test.', 1),
        ch('step', 'Step', '4', [['1', '1: impulse arrives'], ['2', '2: calcium enters'], ['3', '3: acetylcholine released'], ['4', '4: end-plate potential'], ['5', '5: muscle fires']]),
      ],
      predict: [
        { question: 'In myasthenia gravis the first impulse of a train makes the muscle fire. What about the fifth?', options: ['It fails: the end-plate potential falls below threshold', 'It fires more strongly', 'It fires just the same'], answer: 0, explain: 'Release of acetylcholine falls over the first few impulses of a train. Normally the safety factor covers that; with too few receptors the end-plate potential starts barely above threshold and then drops below it: fatigable weakness.', setup: { state: 'mg', imp: 1 }, reveal: { state: 'mg', imp: 5 } },
        { question: 'Neostigmine is given to the person with myasthenia gravis. What happens at the fifth impulse?', options: ['Transmission holds: the muscle fires', 'It still fails', 'The muscle cannot relax'], answer: 0, explain: 'Neostigmine slows acetylcholinesterase, so each burst of acetylcholine acts for longer on the receptors that remain, and the end-plate potential stays above threshold.', setup: { state: 'mg', imp: 5 }, reveal: { state: 'mgneo', imp: 5 } },
      ],
      presets: [
        { when: '\\bmyasthen\\w*\\b', values: { state: 'mg', imp: 5 } },
        { when: '\\b(curare|tubocurarine|rocuronium|vecuronium|neuromuscular block\\w*)\\b', values: { state: 'curare' } },
        { when: '\\b(neostigmine|pyridostigmine|anticholinesterase\\w*|edrophonium)\\b', values: { state: 'neo' } },
        { when: '\\bmyasthen\\w*\\b[^.]{0,60}\\b(neostigmine|pyridostigmine|anticholinesterase\\w*)\\b|\\b(neostigmine|pyridostigmine|anticholinesterase\\w*)\\b[^.]{0,60}\\bmyasthen\\w*\\b', values: { state: 'mgneo', imp: 5 } },
        { when: '\\b(botul\\w*|botox)\\b', values: { state: 'botox' } },
        { when: '\\bcalcium\\b', values: { step: '2' } },
        { when: '\\b(acetylcholine release|vesicles?)\\b', values: { step: '3' } },
      ] },
      [{ text: 'An impulse opens voltage-gated calcium channels in the terminal; about 125 vesicles release acetylcholine, which opens the muscle\'s nicotinic receptor channels; the end-plate potential (about 50 to 75 mV) is normally about three times what is needed, and acetylcholinesterase removes the acetylcholine within milliseconds.', sourceIds: ['guyton12-ch7'] },
       { text: 'In myasthenia gravis antibodies damage the acetylcholine receptors, and anticholinesterase drugs such as neostigmine improve transmission; curare-like drugs block the receptors and botulinum toxin stops acetylcholine release.', sourceIds: ['guyton12-ch7'] },
       { text: 'The 60 mV end-plate potential, the 20 mV needed, the run-down of release to 75% over a 3-per-second train and the receptor and drug factors are teaching values; the junction is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bneuromuscular (junction|transmission|synapse)s?\\b', '\\bend[- ]plate potentials?\\b', '\\bmotor end[- ]plates?\\b', '\\bacetylcholin\\w*\\b', '\\bmyasthen\\w*\\b', '\\bnicotinic\\b'],
    avoid: ['\\b(lumbar|vertebra\\w*|x-?ray|spine|spinal)\\b', '\\belectrical stimulation\\b'],
  };

  const sliding: Concept = {
    ...custom('phys-sliding-filaments', 'Sliding filaments and cross-bridges, and the sarcomere\'s length–tension', TH,
      ['sliding filament', 'sliding filament theory', 'sliding filament mechanism', 'cross-bridge cycle', 'cross bridge cycle', 'cross-bridge cycling', 'crossbridge cycling', 'actin and myosin', 'myosin heads', 'troponin', 'tropomyosin', 'excitation-contraction coupling', 'excitation contraction coupling', 'sarcoplasmic reticulum', 'rigor mortis', 'sarcomere', 'filament overlap', 'h zone', 'a band and i band', 'z disc'],
      M, { mode: 'sliding', ca: 'low', atp: 'on', len: 2.2 }, CAM,
      'A real biceps and one of its sarcomeres drawn large. Raise calcium and the myosin heads bind actin and pull, sliding the thin filaments in; take away ATP and they lock. Change the sarcomere\'s length to see how filament overlap sets the force it can make.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('ca', 'Calcium', 'low', [['low', 'Low (at rest)'], ['high', 'High (after a nerve impulse)']]),
        ch('atp', 'ATP', 'on', [['on', 'Present'], ['off', 'Used up']]),
        slider('len', 'Sarcomere length', 2.2, 1.4, 3.8, ' µm', undefined, 0.05),
      ],
      predict: [
        { question: 'A sarcomere shortens from 2.6 to 2.1 µm. Which part keeps the same length?', options: ['The A band (the thick filaments)', 'The I band', 'The H zone'], answer: 0, explain: 'Neither filament shortens: the thin filaments slide in over the thick ones. The A band is the length of the thick filaments, so it stays the same, while the I band and H zone shrink.', setup: { ca: 'low', atp: 'on', len: 2.6 }, reveal: { ca: 'high', atp: 'on', len: 2.1 } },
        { question: 'A muscle runs out of ATP. What happens to its cross-bridges?', options: ['They stay bound: the muscle locks (rigor)', 'They let go: the muscle goes limp', 'They cycle faster'], answer: 0, explain: 'A myosin head needs a fresh ATP to let go of actin. With none, the heads stay attached, as in rigor mortis after death.', setup: { ca: 'low', atp: 'on', len: 2.2 }, reveal: { ca: 'low', atp: 'off', len: 2.2 } },
      ],
      presets: [
        { when: '\\b(contract\\w*|calcium|cross[- ]?bridge cycl\\w*|power stroke|excitation[- ]contraction)\\b', values: { ca: 'high' } },
        { when: '\\b(rigor|no atp|atp (runs out|depletion))\\b', values: { atp: 'off', ca: 'low' } },
        { when: '\\b(over-?stretch\\w*|stretched|lengthened|long sarcomere)\\b', values: { len: 3.0 } },
        { when: '\\b(short(ened)? sarcomere|fully shortened)\\b', values: { len: 1.6 } },
        { when: '\\b(optim\\w+ length|best overlap)\\b', values: { len: 2.1 } },
      ] },
      [{ text: 'Calcium released from the sarcoplasmic reticulum binds troponin C, tropomyosin moves off actin\'s active sites, and myosin heads walk along actin using ATP; without ATP the heads stay bound (rigor); the A band stays the same length while the I band and H zone shorten.', sourceIds: ['guyton12-ch6', 'guyton12-ch7', 'openstax-ap2e-10-3'] },
       { text: 'A sarcomere makes its greatest force at about 2.0 to 2.2 µm, where every head can reach actin, and less when stretched or shortened.', sourceIds: ['guyton12-ch6'] },
       { text: 'The force curve is computed from teaching filament lengths (thick 1.6 µm with a 0.2 µm bare zone, thin 1.0 µm), with a teaching passive curve; the biceps is a real model and the sarcomere is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bsliding[- ]filaments?\\b', '\\bcross[- ]?bridges? (cycl\\w*|formation|attach\\w*)\\b', '\\b(actin|myosin) (and|with) (actin|myosin)\\b', '\\b(troponin|tropomyosin)\\b', '\\bexcitation[- ]contraction\\b', '\\bsarcoplasmic reticulum\\b', '\\brigor mortis\\b'],
    avoid: ['\\bsmooth muscle\\b', '\\b(cardiac|heart)\\b', '\\blength[- ]tension\\b', '\\bsarcomere length\\b'],
  };

  const twitch: Concept = {
    ...custom('phys-twitch-tetanus', 'Twitch, summation and tetanus; slow and fast fibres', TH,
      ['muscle twitch', 'single twitch', 'summation of contractions', 'wave summation', 'frequency summation', 'tetanic contraction', 'fused tetanus', 'unfused tetanus', 'incomplete tetanus', 'complete tetanus', 'tetanisation', 'tetanization', 'muscle fibre types', 'muscle fiber types', 'skeletal muscle fibre types', 'slow twitch', 'fast twitch', 'slow twitch fibres', 'fast twitch fibres', 'type i fibres', 'type ii fibres', 'type 1 fibres', 'type 2 fibres', 'slow oxidative', 'fast glycolytic', 'red and white muscle', 'soleus and gastrocnemius'],
      M, { mode: 'twitch', muscle: 'soleus', rate: 10 }, CAM,
      'A real soleus and gastrocnemius. Send nerve impulses to one of them and raise the rate: single twitches, then twitches that add, then a smooth tetanus. The slow soleus fuses at a lower rate than the faster gastrocnemius, because each of its twitches lasts longer.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('muscle', 'Muscle', 'soleus', [['soleus', 'Soleus (mostly slow fibres)'], ['gastroc', 'Gastrocnemius (many fast fibres)']]),
        slider('rate', 'Impulses per second', 10, 1, 100, ' /s', undefined, 1),
      ],
      predict: [
        { question: 'Impulses to the soleus speed up from 10 to 40 a second. What happens to its force?', options: ['The twitches fuse into a smooth contraction and the force rises steeply', 'Each twitch gets smaller', 'Nothing: each twitch is all or none'], answer: 0, explain: 'Each new contraction starts before the last has relaxed, so the forces add; above about 27 a second the soleus twitches fuse into a smooth tetanus of several times a single twitch.', setup: { muscle: 'soleus', rate: 10 }, reveal: { muscle: 'soleus', rate: 40 } },
        { question: 'At 30 impulses a second, which muscle gives a smooth, fused contraction?', options: ['The soleus', 'The gastrocnemius', 'Both'], answer: 0, explain: 'The soleus twitch lasts about 1/5 s, the gastrocnemius twitch about 1/15 s; the longer the twitch, the lower the rate at which twitches fuse. The gastrocnemius needs about 76 a second here.', setup: { muscle: 'gastroc', rate: 30 }, reveal: { muscle: 'soleus', rate: 30 } },
      ],
      presets: [
        { when: '\\b(soleus|slow[- ]twitch|slow oxidative|type (i|1)\\b|postur\\w*|red muscle)\\b', values: { muscle: 'soleus' } },
        { when: '\\b(gastrocnemius|fast[- ]twitch|fast glycolytic|type (ii|2)\\b|sprint\\w*|white muscle)\\b', values: { muscle: 'gastroc' } },
        { when: '\\b(single|a) twitch\\b', values: { rate: 1 } },
        { when: '\\b(unfused|incomplete) tetanus\\b|\\bsummation\\b', values: { rate: 15 } },
        { when: '\\b(fused|complete) tetanus\\b|\\btetani[sz]ation\\b|\\btetanic\\b', values: { rate: 60 } },
      ] },
      [{ text: 'A twitch lasts under 1/50 s in eye muscles, about 1/15 s in the gastrocnemius and about 1/5 s in the soleus; as the rate rises the contractions add (summation) and fuse into a smooth tetanus; every muscle mixes slow and fast fibres in proportions that suit its work.', sourceIds: ['guyton12-ch6'] },
       { text: 'Skeletal muscle fibres are slow oxidative, fast oxidative or fast glycolytic.', sourceIds: ['openstax-ap2e-10-5'] },
       { text: 'The force is computed from summed twitches that saturate; the twitch shape, the saturation curve and a single twitch at 20% of the maximum are teaching values; the muscles are real models.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(muscle )?twitch(es)?\\b', '\\b(wave|frequency|temporal) summation of (muscle )?contractions?\\b', '\\btetan(ic|i[sz]ation)\\b', '\\b(fused|unfused|complete|incomplete) tetanus\\b', '\\b(slow|fast)[- ]twitch\\b', '\\b(muscle )?fib(re|er) types?\\b', '\\btype (i|ii|1|2|iia|iib|iix) (muscle )?fib(re|er)s\\b'],
    avoid: ['\\b(clostridium|lockjaw|tetanus (toxin|vaccin\\w*|immuni[sz]ation|jab|shot|toxoid))\\b', '\\b(electrical stimulation|nmes|electrodes?)\\b', '\\bnerve fib(re|er)\\b'],
  };

  const smooth: Concept = {
    ...custom('phys-smooth-muscle', 'Smooth muscle: calcium–calmodulin and slow, sustained tone', TH,
      ['smooth muscle', 'smooth muscle contraction', 'calmodulin', 'calcium calmodulin', 'calcium-calmodulin', 'myosin light chain kinase', 'myosin light-chain kinase', 'mlck', 'latch state', 'latch bridge', 'vascular smooth muscle', 'dense bodies', 'visceral smooth muscle', 'single unit smooth muscle', 'multi unit smooth muscle'],
      M, { mode: 'smooth', stim: 'rest' }, CAM,
      'A real brachial artery and a cross-section of its wall, with its smooth muscle cells. Give noradrenaline or nitric oxide and watch the vessel narrow or widen, and the flow change with the fourth power of the radius. The graph sets one slow smooth muscle contraction beside a skeletal twitch.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('stim', 'Signal to the vessel', 'rest', [['rest', 'Resting tone'], ['na', 'Noradrenaline'], ['no', 'Nitric oxide']]),
      ],
      predict: [
        { question: 'Noradrenaline narrows the artery to 83% of its resting radius. What happens to blood flow through it?', options: ['It roughly halves', 'It falls to 83%', 'It does not change'], answer: 0, explain: 'Flow follows the fourth power of the radius (Poiseuille\'s law): 0.83 × 0.83 × 0.83 × 0.83 is about 0.48, so a small narrowing makes a large change in flow.', setup: { stim: 'rest' }, reveal: { stim: 'na' } },
        { question: 'Smooth muscle has no troponin. How does calcium switch on its contraction?', options: ['Calcium binds calmodulin, which activates myosin light-chain kinase', 'Calcium binds tropomyosin directly', 'It does not need calcium'], answer: 0, explain: 'Calcium–calmodulin switches on myosin light-chain kinase, which phosphorylates the myosin heads so they can bind actin and cycle; myosin phosphatase turns them off again.', setup: { stim: 'rest' }, reveal: { stim: 'na' } },
      ],
      presets: [
        { when: '\\b(noradrenalin\\w*|norepinephrin\\w*|sympathetic|vasoconstrict\\w*|alpha[- ]?1?)\\b', values: { stim: 'na' } },
        { when: '\\b(nitric oxide|nitrates?|glyceryl trinitrate|gtn|vasodilat\\w*|cgmp)\\b', values: { stim: 'no' } },
      ] },
      [{ text: 'In smooth muscle calcium binds calmodulin, which activates myosin light-chain kinase to phosphorylate the myosin heads; in the latch state tone is held with 1/10 to 1/300 of the energy skeletal muscle would use; contraction starts 50 to 100 ms after excitation, peaks about 0.5 s later and relaxes over 1 to 2 s, about 30 times as long as a skeletal twitch.', sourceIds: ['guyton12-ch8'] },
       { text: 'Smooth muscle has no sarcomeres; its thin filaments are anchored to dense bodies.', sourceIds: ['openstax-ap2e-10-8'] },
       { text: 'The tone levels, the radius change of up to 30% and the contraction curve are teaching values; flow is computed from Poiseuille\'s law; the artery is a real model and the cross-section is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bsmooth muscles?\\b', '\\bcalmodulin\\b', '\\bmyosin light[- ]chain\\b', '\\blatch (state|bridge)s?\\b', '\\bdense bod(y|ies)\\b'],
  };

  const all = [ap, refractory, conduction, nmj, sliding, twitch, smooth];
  for (const c of all) c.clinical = NOTES[c.id];
  // links, not repeats: these concepts live on other shelves and are also listed on this one
  for (const id of ['length-tension', 'motor-units', 'nerve-conduction-study']) {
    const c = pack.concepts.find((x) => x.id === id);
    if (c && !(c.alsoOn ?? []).includes(TH)) c.alsoOn = [...(c.alsoOn ?? []), TH];
  }
  return all;
}
