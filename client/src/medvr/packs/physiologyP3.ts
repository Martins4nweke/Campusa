// Physiology P3 (the heart): eleven concepts and two links. Benchmark: Guyton and Hall, Textbook of Medical Physiology,
// 12th ed. (2011), chapters 9 to 13, 21 and 23, cited by chapter for facts and normal values only. All wording, questions,
// drawings and graphs are Ossevia's own; every curve (the cardiac cycle, the pressure–volume loop, the ECG) is computed by
// Ossevia's heart model, never redrawn from a figure (owner's copyright rule, 16 Nov 2026). Open cross-check: OpenStax
// Anatomy and Physiology 2e (cited by name only). Auscultation areas and ECG electrode placement already exist on the
// Cardiorespiratory shelf and are linked here with alsoOn.
import type { Concept } from '../core/types';
import type { Cam, Helpers } from './physiologyConcepts';

export const PHYS_P3_SOURCES = [
  { id: 'guyton12-ch9', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 9: Cardiac muscle; the heart as a pump and function of the heart valves. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch10', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 10: Rhythmical excitation of the heart. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch11', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 11: The normal electrocardiogram. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch12', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 12: Electrocardiographic interpretation of cardiac muscle and coronary blood flow abnormalities: vectorial analysis. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch13', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 13: Cardiac arrhythmias and their electrocardiographic interpretation. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch21', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 21: Muscle blood flow and cardiac output during exercise; the coronary circulation and ischemic heart disease. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'guyton12-ch23', citation: 'Hall, J. E. (2011). Guyton and Hall Textbook of Medical Physiology (12th ed.), chapter 23: Heart valves and heart sounds; valvular and congenital heart defects. Saunders Elsevier (benchmark for facts and values; nothing reproduced).' },
  { id: 'suga1973', citation: 'Suga, H., Sagawa, K., & Shoukas, A. A. (1973). Load independence of the instantaneous pressure-volume ratio of the canine left ventricle and effects of epinephrine and heart rate on the ratio. Circulation Research, 32(3), 314-322 (the time-varying elastance idea behind Ossevia\'s heart model).' },
  { id: 'openstax-ap2e-19-2', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 19.2: Cardiac muscle and electrical activity. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/19-2-cardiac-muscle-and-electrical-activity' },
  { id: 'openstax-ap2e-19-3', citation: 'Betts, J. G., et al. (2022). Anatomy and Physiology 2e, section 19.3: Cardiac cycle. OpenStax (cited by name for facts only). https://openstax.org/books/anatomy-and-physiology-2e/pages/19-3-cardiac-cycle' },
];

const NOTES: Record<string, string> = {
  'phys-cardiac-ap': 'Many heart drugs act on these channels. Beta-blockers flatten the sinus node\'s climb and blunt the rise in heart rate with exercise, so set intensity by perceived exertion (Borg) rather than a heart-rate target; verapamil and diltiazem slow the sinus and AV nodes.',
  'phys-conduction-system': 'A heart attack or heart surgery can damage the conduction system: during early mobilisation watch for dizziness, a slow pulse or new irregularity. A pacemaker sets a minimum rate, and rate-responsive pacemakers raise it as the person moves.',
  'phys-ecg': 'Before monitoring exercise, know the normal trace: count the rate, check that every QRS follows a P wave, and watch for new ectopic beats or ST-segment change. Chest pain with ST depression means stop and report.',
  'phys-ecg-axis': 'Axis deviation is a clue, not a diagnosis: left axis deviation points to left ventricular hypertrophy (often from long-standing hypertension) or conduction disease; right axis deviation to strain on the right ventricle, as in chronic lung disease or pulmonary embolism.',
  'phys-arrhythmias': 'Take the pulse for a full minute before and after exercise: an irregular pulse may be atrial fibrillation. A very slow or very fast pulse with dizziness, chest pain or breathlessness means stop and get help; a collapse without a pulse means CPR and the defibrillator.',
  'phys-cardiac-cycle': 'At fast heart rates diastole is cut short, so the ventricle fills less and the left coronary arteries, which fill in diastole, get less time. This is one reason to be cautious with a fast heart rate in heart disease.',
  'phys-pv-loop': 'Lowering afterload lets a weak ventricle eject more, which is part of why blood-pressure drugs help in heart failure. Heavy straining and breath-holding (the Valsalva manoeuvre) raise afterload sharply: teach breathing out on effort.',
  'phys-frank-starling': 'A failing heart sits on a flat Starling curve: extra fluid raises filling pressure (breathlessness, ankle swelling) with little gain in output. Daily weights matter, and lying flat raises filling, which can worsen breathlessness (orthopnoea).',
  'phys-autonomic-heart': 'A transplanted heart has no nerves: it rests fast (about 90 to 110 a minute) and speeds up only slowly in exercise, relying on adrenaline in the blood. Use longer warm-ups and cool-downs, and perceived exertion rather than heart rate.',
  'phys-valves-murmurs': 'Severe aortic stenosis limits how much the output can rise: breathlessness, chest pain or fainting on effort are warning signs, so avoid sudden hard exercise and stop at symptoms. After valve surgery, sternal precautions and anticoagulation shape the rehabilitation plan.',
  'phys-coronary-flow': 'Angina comes when demand outruns a narrowed artery. Exercise below the angina threshold, warm up gradually, and keep the person\'s glyceryl trinitrate spray to hand; chest pain at rest, or lasting more than 15 minutes, is an emergency.',
};

export function addPhysiologyP3(h: Helpers, CAM: Cam): Concept[] {
  const { pack, custom, ch, slider } = h;
  for (const s of PHYS_P3_SOURCES) if (!pack.sources.some((x) => x.id === s.id)) pack.sources.push(s);
  const TH = 'Physiology · The heart';
  const REAL = 'The real Z-Anatomy heart; the pathway, valve rings and vectors are drawn, and every curve is computed by Ossevia\'s heart model with teaching constants.';
  const DRAWN = 'Drawn cells; the action-potential shapes are teaching curves built phase by phase.';
  const K = 'phys-heart';
  const HCAM: Cam = { position: [0.0, 0.0, 0.62], target: [0.0, 0.0, 0.0] };
  void CAM;

  const cardiacAp: Concept = {
    ...custom('phys-cardiac-ap', 'Cardiac action potentials: ventricular muscle and the sinus node', TH,
      ['cardiac action potential', 'cardiac muscle action potential', 'ventricular action potential', 'myocardial action potential', 'plateau phase', 'pacemaker potential', 'sinus node action potential', 'sa node action potential', 'funny current', 'l-type calcium channels', 'cardiac refractory period', 'why the heart cannot be tetanised', 'phases of the cardiac action potential'],
      K, { mode: 'cardiacap', tone: 'rest', at: 0.15 }, HCAM,
      'A ventricular muscle cell and a sinus node cell side by side, with their voltages and the sodium, calcium and potassium currents. The muscle cell jumps up and holds a long plateau; the pacemaker cell climbs slowly by itself until it fires. Change the autonomic drive and watch the rate follow.',
      { tier: 'simplified', tierNote: DRAWN, controls: [
        ch('tone', 'Autonomic drive', 'rest', [['rest', 'At rest'], ['symp', 'Sympathetic'], ['vagal', 'Strong vagal']]),
        slider('at', 'Moment shown', 0.15, 0, 2, ' s', undefined, 0.01),
      ],
      predict: [
        { question: 'Skeletal muscle can be held in a tetanus. Why can heart muscle not be?', options: ['Its long plateau keeps it refractory until the contraction is nearly over', 'It has no calcium', 'Its nerves stop it'], answer: 0, explain: 'The calcium-carried plateau lasts about 0.3 s, and the cell cannot be excited again until it has nearly repolarised, so each contraction must almost finish (and the heart refill) before the next can begin.', setup: { tone: 'rest', at: 0.15 }, reveal: { tone: 'rest', at: 0.3 } },
        { question: 'Sympathetic drive reaches the sinus node. What happens to its slow climb towards threshold?', options: ['It gets steeper, so the node fires sooner: a faster heart rate', 'It gets flatter', 'It disappears'], answer: 0, explain: 'Noradrenaline increases the sodium and calcium leak of the pacemaker cells, so the voltage reaches threshold sooner after each beat; vagal acetylcholine does the opposite and also starts the climb from a more negative voltage.', setup: { tone: 'rest', at: 0.15 }, reveal: { tone: 'symp', at: 0.15 } },
      ],
      presets: [
        { when: '\\b(sympathetic|noradrenalin\\w*|adrenalin\\w*|exercise)\\b', values: { tone: 'symp' } },
        { when: '\\b(vagal|vagus|parasympathetic|acetylcholine)\\b', values: { tone: 'vagal' } },
        { when: '\\bplateau\\b', values: { at: 0.3 } },
      ] },
      [{ text: 'Ventricular muscle rests near −85 to −90 mV, rises to about +20 mV and holds a plateau of about 0.3 s carried by slow calcium channels, so its refractory period outlasts most of the contraction; the sinus node rests at only −55 to −60 mV, leaks sodium in until about −40 mV and fires 70 to 80 times a minute.', sourceIds: ['guyton12-ch9', 'guyton12-ch10'] },
       { text: 'Sympathetic stimulation speeds the sinus node and vagal stimulation slows it.', sourceIds: ['guyton12-ch10', 'openstax-ap2e-19-2'] },
       { text: 'The action-potential shapes are teaching curves built phase by phase and the heart rates come from teaching autonomic gains; the cells are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(cardiac|heart|ventricular|myocardial|sinus node|sa node|nodal|pacemaker) (muscle )?action potentials?\\b', '\\bplateau phase\\b', '\\bpacemaker potentials?\\b', '\\bfunny current\\b', '\\b(cardiac|myocardial) refractory\\b', '\\b(cardiac|heart) muscle (cannot|can ?not|can\\W?t) be tetani[sz]ed\\b', '\\b(cardiac|heart|myocardial) (muscle )?(has a |with a )?long refractory\\b'],
  };

  const conduction: Concept = {
    ...custom('phys-conduction-system', 'The conduction system: sinus node to Purkinje fibres', TH,
      ['conduction system of the heart', 'cardiac conduction system', 'sinoatrial node', 'sino-atrial node', 'sinus node', 'sa node', 'atrioventricular node', 'av node', 'av nodal delay', 'bundle of his', 'bundle branches', 'purkinje fibres', 'purkinje fibers', 'bundle branch block', 'left bundle branch block', 'right bundle branch block', 'first degree heart block', 'first-degree heart block', 'heart block', 'pacemaker of the heart'],
      K, { mode: 'conduction', block: 'none', at: 0.1 }, HCAM,
      'The real heart with its conduction pathway drawn on it: the sinus node, the AV node, the bundle of His, the bundle branches and the Purkinje fibres. Follow one impulse millisecond by millisecond, see where it is held up, and block the AV node or a bundle branch.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('block', 'Block', 'none', [['none', 'None'], ['av1', 'Slow AV node (first-degree)'], ['lbbb', 'Left bundle branch block'], ['rbbb', 'Right bundle branch block'], ['chb', 'Complete heart block']]),
        slider('at', 'Moment shown', 0.1, 0, 0.4, ' s', 'Time since the sinus node fired.', 0.005),
      ],
      predict: [
        { question: 'Where is the impulse held up longest on its way from the sinus node to the ventricles?', options: ['In the AV node', 'In the Purkinje fibres', 'In the atrial muscle'], answer: 0, explain: 'The AV node conducts very slowly, holding the impulse about a tenth of a second, so the atria can finish emptying before the ventricles contract. The Purkinje fibres are the fastest part of the system.', setup: { block: 'none', at: 0.05 }, reveal: { block: 'none', at: 0.1 } },
        { question: 'The left bundle branch is blocked. What happens to the left ventricle and the QRS?', options: ['The left ventricle is excited late, through muscle, and the QRS widens', 'The left ventricle never contracts', 'The QRS becomes narrower'], answer: 0, explain: 'The impulse still reaches the left ventricle, but slowly, spreading from the right side through ordinary muscle; ventricular excitation takes longer, so the QRS is wider than 0.12 s.', setup: { block: 'none', at: 0.3 }, reveal: { block: 'lbbb', at: 0.3 } },
      ],
      presets: [
        { when: '\\b(first[- ]degree|prolonged pr)\\b', values: { block: 'av1' } },
        { when: '\\b(left bundle|lbbb)\\b', values: { block: 'lbbb' } },
        { when: '\\b(right bundle|rbbb)\\b', values: { block: 'rbbb' } },
        { when: '\\b(complete|third[- ]degree) heart block\\b', values: { block: 'chb' } },
        { when: '\\b(av node|atrioventricular node|av delay|nodal delay)\\b', values: { at: 0.1 } },
      ] },
      [{ text: 'The impulse reaches the AV node about 0.03 s after leaving the sinus node, is held there about 0.09 s and in the penetrating bundle about 0.04 s more, and reaches the ventricles about 0.16 s after it began; Purkinje fibres conduct at 1.5 to 4 m/s, about six times faster than ventricular muscle; if the sinus node fails, the AV node fires 40 to 60 and the Purkinje fibres 15 to 40 times a minute.', sourceIds: ['guyton12-ch10'] },
       { text: 'The pathway is drawn on the real heart at approximate positions; the extra delays for each block are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(sino-?atrial|sinus|sa|atrio-?ventricular|av) node\\b', '\\bbundle of his\\b', '\\bpurkinje\\b', '\\b(left|right) bundle branch\\b', '\\bconduction (system|pathway) of the heart\\b'],
  };

  const ecg: Concept = {
    ...custom('phys-ecg', 'The ECG: waves from the spread of excitation', TH,
      ['electrocardiogram', 'electrocardiography', 'ecg', 'ekg', 'p wave', 'qrs complex', 't wave', 'pr interval', 'qt interval', 'st segment', 'ecg waves', 'reading an ecg', 'normal ecg', 'heart rate from the ecg'],
      K, { mode: 'ecg', hr: 75, at: 0.42 }, HCAM,
      'A lead II trace beside the real heart, which is coloured by what is depolarised at each moment. Step along the trace: the P wave as the atria are excited, the pause in the AV node, the QRS as the ventricles are excited and the T wave as they recover. Change the heart rate and see which parts shorten.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('hr', 'Heart rate', 75, 40, 180, ' /min', undefined, 1),
        slider('at', 'Moment shown', 0.42, 0, 2.4, ' s', undefined, 0.01),
      ],
      predict: [
        { question: 'What is happening in the heart during the T wave?', options: ['The ventricles are repolarising', 'The atria are contracting', 'The AV node is firing'], answer: 0, explain: 'The T wave is the ventricles recovering (repolarising). The P wave is atrial depolarisation and the QRS ventricular depolarisation; atrial repolarisation is hidden inside the QRS.', setup: { hr: 75, at: 0.42 }, reveal: { hr: 75, at: 0.64 } },
        { question: 'The heart rate doubles from 75 to 150. Which part of the cycle shortens most?', options: ['The gap after the T wave (diastole)', 'The QRS complex', 'The PR interval'], answer: 0, explain: 'The QT interval shortens only a little (here from 0.36 to 0.25 s); most of the time saved comes from diastole, the rest period after the T wave, which is when the ventricles fill.', setup: { hr: 75, at: 0.42 }, reveal: { hr: 150, at: 0.42 } },
      ],
      presets: [
        { when: '\\bp waves?\\b', values: { at: 0.24 } },
        { when: '\\bqrs\\b', values: { at: 0.4 } },
        { when: '\\bt waves?\\b', values: { at: 0.64 } },
        { when: '\\b(tachycardia|fast heart rate)\\b', values: { hr: 130 } },
        { when: '\\b(bradycardia|slow heart rate)\\b', values: { hr: 48 } },
      ] },
      [{ text: 'The P wave is atrial depolarisation, the QRS ventricular depolarisation and the T wave ventricular repolarisation; the PR interval is about 0.16 s and the QT interval about 0.35 s; the QRS is about 1.0 to 1.5 mV, the P wave 0.1 to 0.3 mV and the T wave 0.2 to 0.3 mV.', sourceIds: ['guyton12-ch11'] },
       { text: 'The trace is Ossevia\'s synthetic lead II built wave by wave, not a recording; QT follows a teaching rule (0.4 × the square root of the R–R interval).', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(electrocardiogra\\w*|ecg|ekg)\\b', '\\b(p|t) waves?\\b', '\\bqrs( complex(es)?)?\\b', '\\b(pr|qt|rr) intervals?\\b', '\\bst segment\\b'],
    avoid: ['\\b(electrodes?|placement|place the|stick(ers)?|v1|v6|precordial)\\b', '\\baxis\\b', '\\b(fibrillation|flutter|tachycardia|bradycardia|block|ectopic\\w*|arrhythmi\\w*)\\b'],
  };

  const axis: Concept = {
    ...custom('phys-ecg-axis', 'ECG leads and the electrical axis', TH,
      ['electrical axis', 'cardiac axis', 'mean electrical axis', 'qrs axis', 'axis deviation', 'left axis deviation', 'right axis deviation', 'hexaxial', 'hexaxial reference system', 'einthoven law', 'einthoven\'s law', 'augmented leads', 'avr avl avf', 'vectorial analysis'],
      K, { mode: 'axis', axis: 60 }, HCAM,
      'The real heart with the six limb leads drawn round it and the mean QRS vector as an arrow. Swing the axis and watch each lead\'s QRS grow, shrink or turn upside down, because each lead sees the vector from its own angle.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('axis', 'Mean QRS axis', 60, -90, 180, '°', '0° points to the left arm, +90° straight down.', 5),
      ],
      predict: [
        { question: 'Lead I is upright, but lead II and aVF point down. Where is the axis?', options: ['Left axis deviation (beyond −30°)', 'Normal', 'Right axis deviation'], answer: 0, explain: 'Upright in I means the vector points to the left; downward in aVF means it points up. Together that is beyond −30°: left axis deviation, here −60°.', setup: { axis: 60 }, reveal: { axis: -60 } },
        { question: 'The axis is +60°. In which limb lead is the QRS as much up as down (equiphasic)?', options: ['aVL', 'II', 'aVF'], answer: 0, explain: 'A lead at right angles to the vector sees none of it. aVL is at −30°, exactly 90° from +60°, so its QRS is equiphasic, while lead II, which lies along the vector, is the tallest.', setup: { axis: 0 }, reveal: { axis: 60 } },
      ],
      presets: [
        { when: '\\bleft axis\\b', values: { axis: -60 } },
        { when: '\\bright axis\\b', values: { axis: 130 } },
        { when: '\\bnormal axis\\b', values: { axis: 60 } },
      ] },
      [{ text: 'The mean QRS vector of the normal heart points down and to the left, about +59°; it swings to the left when the left ventricle is enlarged and to the right when the right ventricle is; the limb leads look at the heart from 0° (I), +60° (II), +120° (III), +90° (aVF), −30° (aVL) and −150° (aVR), and lead II equals lead I plus lead III (Einthoven\'s law).', sourceIds: ['guyton12-ch11', 'guyton12-ch12'] },
       { text: 'Each lead\'s QRS is the projection of a 1.5 mV mean vector, and the lead lines and vector are drawn: teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(electrical|cardiac|qrs|mean) axis\\b', '\\baxis deviation\\b', '\\bhexaxial\\b', '\\beinthoven\\W{0,3}s? law\\b', '\\b(limb|augmented) leads\\b'],
    avoid: ['\\b(electrodes?|placement|place the)\\b'],
  };

  const arrh: Concept = {
    ...custom('phys-arrhythmias', 'Common arrhythmias: the heart and the trace together', TH,
      ['arrhythmia', 'arrhythmias', 'cardiac arrhythmia', 'dysrhythmia', 'atrial fibrillation', 'atrial flutter', 'sinus tachycardia', 'sinus bradycardia', 'tachycardia', 'bradycardia', 'ventricular tachycardia', 'ventricular fibrillation', 'ectopic beats', 'ventricular ectopics', 'ventricular ectopic beats', 'premature ventricular contraction', 'premature ventricular contractions', 'wenckebach', 'mobitz', 'second degree heart block', 'second-degree heart block', 'complete heart block', 'third degree heart block', 'third-degree heart block', 'irregularly irregular'],
      K, { mode: 'arrhythmia', rhythm: 'sinus', at: 1.5 }, HCAM,
      'Choose a rhythm and see a six-second strip of lead II beside the real heart, whose atria and ventricles light up as they are excited. Compare fibrillating atria with a racing circuit, a block that drops beats, a complete block, and the ventricular rhythms that stop the circulation.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('rhythm', 'Rhythm', 'sinus', [['sinus', 'Normal sinus'], ['tachy', 'Sinus tachycardia'], ['brady', 'Sinus bradycardia'], ['af', 'Atrial fibrillation'], ['flutter', 'Atrial flutter'], ['av1', 'First-degree block'], ['wenck', 'Wenckebach'], ['chb', 'Complete block'], ['pvc', 'Ventricular ectopics'], ['vt', 'Ventricular tachycardia'], ['vf', 'Ventricular fibrillation']]),
        slider('at', 'Moment shown', 1.5, 0, 6, ' s', undefined, 0.02),
      ],
      predict: [
        { question: 'A strip has no P waves and the QRS complexes come at irregular intervals with no pattern. What is the rhythm?', options: ['Atrial fibrillation', 'Sinus tachycardia', 'Complete heart block'], answer: 0, explain: 'Chaotic atrial activity leaves no P waves, and the AV node lets impulses through at random: an irregularly irregular ventricular rhythm.', setup: { rhythm: 'sinus' }, reveal: { rhythm: 'af' } },
        { question: 'The person collapses and the monitor shows ventricular fibrillation. What comes first?', options: ['Start CPR and use a defibrillator', 'Wait for it to settle', 'Give a glass of water and rest'], answer: 0, explain: 'In ventricular fibrillation the ventricles quiver without pumping: there is no output and no pulse. Chest compressions keep some blood moving until a defibrillator can stop the chaos and let the sinus node take over.', setup: { rhythm: 'sinus' }, reveal: { rhythm: 'vf' } },
      ],
      presets: [
        { when: '\\batrial fibrillation\\b|\\bAF\\b', values: { rhythm: 'af' } },
        { when: '\\batrial flutter\\b', values: { rhythm: 'flutter' } },
        { when: '\\bsinus tachycardia\\b', values: { rhythm: 'tachy' } },
        { when: '\\bsinus bradycardia\\b', values: { rhythm: 'brady' } },
        { when: '\\b(wenckebach|mobitz|second[- ]degree)\\b', values: { rhythm: 'wenck' } },
        { when: '\\b(complete|third[- ]degree) heart block\\b', values: { rhythm: 'chb' } },
        { when: '\\b(ectopic\\w*|premature ventricular|pvcs?|extrasystol\\w*)\\b', values: { rhythm: 'pvc' } },
        { when: '\\bventricular tachycardia\\b', values: { rhythm: 'vt' } },
        { when: '\\bventricular fibrillation\\b|\\bcardiac arrest\\b', values: { rhythm: 'vf' } },
        { when: '\\bfirst[- ]degree\\b', values: { rhythm: 'av1' } },
      ] },
      [{ text: 'Abnormal rhythms arise from an abnormal pacemaker, block of the impulse (at the AV node or a bundle branch), re-entry (atrial flutter, fibrillation and many tachycardias) or ectopic foci; in complete AV block a slow pacemaker below the block drives the ventricles; in atrial fibrillation the ventricular rhythm is irregular; ventricular fibrillation stops effective pumping.', sourceIds: ['guyton12-ch13'] },
       { text: 'The strips are Ossevia\'s synthetic teaching traces, not recordings; the rates, the irregularity and the wave shapes are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\barrhythmi\\w*\\b', '\\b(atrial|ventricular|sinus) (fibrillation|flutter|tachycardia|bradycardia)\\b', '\\b(ventricular|atrial) ectopics?\\b', '\\b(second|third)[- ]degree (av |heart )?block\\b', '\\birregularly irregular\\b'],
    avoid: ['\\b(electric(al)? shock|electrical safety|earth leakage|mains)\\b'],
  };

  const cycle: Concept = {
    ...custom('phys-cardiac-cycle', 'The cardiac cycle: pressures, volumes, valves and sounds', TH,
      ['cardiac cycle', 'the cardiac cycle', 'phases of the cardiac cycle', 'wiggers diagram', 'systole and diastole', 'systole', 'diastole', 'isovolumic contraction', 'isovolumetric contraction', 'isovolumic relaxation', 'isovolumetric relaxation', 'ventricular ejection', 'ventricular filling', 'end-diastolic volume', 'end diastolic volume', 'end-systolic volume', 'stroke volume', 'ejection fraction', 'atrial kick'],
      K, { mode: 'cycle', hr: 72, at: 0.3 }, HCAM,
      'One heartbeat, computed: left ventricular, aortic and atrial pressures, the ventricle\'s volume and the ECG on one time scale, beside the real heart whose ventricles swell and shrink and whose valves open and shut. Step through the phases, and see what a faster heart rate takes away.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('hr', 'Heart rate', 72, 40, 180, ' /min', undefined, 1),
        slider('at', 'Moment shown', 0.3, 0, 1, ' of the beat', 'From the start of the P wave (0) to the next one (1).', 0.01),
      ],
      predict: [
        { question: 'Early in systole the ventricle\'s pressure is rising fast but its volume is not changing. What are the valves doing?', options: ['Both the mitral and aortic valves are shut', 'The aortic valve is open', 'The mitral valve is open'], answer: 0, explain: 'This is isovolumic contraction: the mitral valve has shut (the first heart sound) and the ventricular pressure has not yet reached the aortic pressure, so the aortic valve stays shut until it does.', setup: { hr: 72, at: 0.15 }, reveal: { hr: 72, at: 0.255 } },
        { question: 'The heart rate goes from 72 to 150 a minute. What happens to the stroke volume?', options: ['It falls, because the ventricle has less time to fill', 'It rises', 'It stays the same'], answer: 0, explain: 'Diastole shortens much more than systole, so the end-diastolic volume falls (here 108 to 87 mL) and the stroke volume with it (65 to 40 mL), although the output per minute still rises.', setup: { hr: 72, at: 0.3 }, reveal: { hr: 150, at: 0.3 } },
      ],
      presets: [
        { when: '\\bisovol\\w* contraction\\b', values: { at: 0.255 } },
        { when: '\\b(ejection|systole)\\b', values: { at: 0.35 } },
        { when: '\\bisovol\\w* relaxation\\b', values: { at: 0.48 } },
        { when: '\\b(filling|diastole)\\b', values: { at: 0.65 } },
        { when: '\\batrial (kick|contraction|systole)\\b', values: { at: 0.11 } },
        { when: '\\b(tachycardia|fast heart rate)\\b', values: { hr: 140 } },
      ] },
      [{ text: 'End-diastolic volume is about 110 to 120 mL, stroke volume about 70 mL and end-systolic volume 40 to 50 mL (ejection fraction about 60%); aortic pressure is about 120/80 mmHg; the first heart sound comes as the AV valves close and the second as the semilunar valves close; at fast rates diastole shortens far more than systole.', sourceIds: ['guyton12-ch9', 'guyton12-ch23'] },
       { text: 'The pressures and volumes come from Ossevia\'s heart model: a time-varying elastance ventricle with a compliant atrium and a two-element aorta.', sourceIds: ['suga1973', 'openstax-ap2e-19-3'] },
       { text: 'The model\'s constants (elastances, resistances, compliances, timing) are teaching values; the valve rings are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bcardiac cycle\\b', '\\bwiggers\\b', '\\b(systole|diastole)\\b', '\\bisovol\\w* (contraction|relaxation)\\b', '\\b(end[- ](diastolic|systolic) volume|stroke volume|ejection fraction)\\b'],
    avoid: ['\\b(blood pressure (cuff|measurement)|korotkoff|sphygmomanometer)\\b', '\\bexercise\\b', '\\bpressure[- ]volume\\b', '\\bstarling\\b'],
  };

  const pv: Concept = {
    ...custom('phys-pv-loop', 'The pressure–volume loop: preload, afterload and contractility', TH,
      ['pressure volume loop', 'pressure-volume loop', 'pressure–volume loop', 'pv loop', 'pv loops', 'stroke work', 'preload', 'afterload', 'contractility', 'inotropy', 'end-systolic pressure-volume relationship', 'espvr', 'work of the heart'],
      K, { mode: 'pvloop', fill: 9, after: 1, contr: 1 }, HCAM,
      'The left ventricle\'s pressure against its volume, one loop per beat, computed beside the real heart. Raise the filling (preload), the arterial resistance (afterload) or the force of contraction, and watch the loop widen, lift or slide, and its area, the work of the beat, change.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('fill', 'Preload (filling pressure)', 9, 3, 25, ' mmHg', 'The pressure in the lung veins that fills the left heart.', 1),
        slider('after', 'Afterload (arterial resistance)', 1, 0.5, 2, '×', undefined, 0.05),
        slider('contr', 'Contractility', 1, 0.4, 2, '×', undefined, 0.05),
      ],
      predict: [
        { question: 'Arterial resistance (afterload) nearly doubles. What happens to the loop?', options: ['It rises and narrows: higher pressure, a smaller stroke volume', 'It widens: more blood ejected', 'Nothing changes'], answer: 0, explain: 'Against a higher pressure the ventricle stops ejecting earlier, at a larger end-systolic volume (here 43 to 55 mL), so the stroke volume falls while the pressure of each beat rises.', setup: { fill: 9, after: 1, contr: 1 }, reveal: { fill: 9, after: 1.8, contr: 1 } },
        { question: 'Contractility rises (as with adrenaline). Which side of the loop moves?', options: ['The left side: the ventricle empties further', 'The right side: it fills more', 'The bottom: filling pressure falls'], answer: 0, explain: 'Greater contractility steepens the end-systolic pressure–volume line, so the ventricle ejects down to a smaller volume (here 43 to 31 mL) and the ejection fraction rises.', setup: { fill: 9, after: 1, contr: 1 }, reveal: { fill: 9, after: 1, contr: 1.8 } },
      ],
      presets: [
        { when: '\\b(increased|raised|high) preload\\b', values: { fill: 18 } },
        { when: '\\b(increased|raised|high) afterload\\b|\\bhypertension\\b', values: { after: 1.7 } },
        { when: '\\b(increased|raised|positive) (contractility|inotrop\\w*)\\b|\\b(adrenalin\\w*|dobutamine)\\b', values: { contr: 1.7 } },
        { when: '\\b(reduced|low|poor) contractility\\b|\\bheart failure\\b', values: { contr: 0.5 } },
      ] },
      [{ text: 'The area of the pressure–volume loop is the external work of a beat; greater filling (preload) moves its right side outwards, a higher arterial pressure (afterload) raises it, and greater contractility steepens the end-systolic line so the ventricle empties further.', sourceIds: ['guyton12-ch9'] },
       { text: 'The loop is computed by Ossevia\'s time-varying elastance model; preload is the lung vein pressure, afterload the systemic resistance and contractility the peak elastance.', sourceIds: ['suga1973'] },
       { text: 'The model\'s constants are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bpressure[- –]volume (loop|curve|diagram)s?\\b', '\\bpv loops?\\b', '\\bstroke work\\b', '\\b(pre|after)load\\b', '\\bcontractility\\b', '\\binotrop\\w*\\b'],
  };

  const starling: Concept = {
    ...custom('phys-frank-starling', 'The Frank–Starling mechanism: more filling, a stronger beat', TH,
      ['frank starling', 'frank-starling', 'frank–starling', 'frank starling mechanism', 'frank-starling law', 'starling law of the heart', 'starling\'s law of the heart', 'starlings law of the heart', 'starling curve', 'starling curves', 'ventricular function curve', 'heterometric regulation'],
      K, { mode: 'starling', fill: 9, state: 'normal' }, HCAM,
      'Fill the ventricle more and the next beat is stronger. Raise the filling pressure and read the stroke volume off computed Starling curves for a normal heart, a heart driven by sympathetic nerves and a failing heart.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('fill', 'Filling pressure', 9, 3, 25, ' mmHg', undefined, 1),
        ch('state', 'Heart', 'normal', [['normal', 'Normal'], ['symp', 'Sympathetic drive'], ['fail', 'Failing']]),
      ],
      predict: [
        { question: 'Filling pressure doubles, from 9 to 18 mmHg. What happens to the stroke volume of a normal heart?', options: ['It rises: the stretched muscle contracts more strongly', 'It falls', 'It stays the same'], answer: 0, explain: 'More filling stretches the fibres towards the best overlap of actin and myosin and raises their sensitivity to calcium, so the next beat is stronger: here the stroke volume rises from 65 to 80 mL.', setup: { fill: 9, state: 'normal' }, reveal: { fill: 18, state: 'normal' } },
        { question: 'The same filling, but the heart is failing. Where does it sit?', options: ['On a lower, flatter curve: less stroke volume for the same filling', 'On the same curve', 'On a higher curve'], answer: 0, explain: 'A weakened ventricle makes less force at every length, so its curve is lower and flatter: filling it more gains little output and mainly raises the filling pressure.', setup: { fill: 18, state: 'normal' }, reveal: { fill: 18, state: 'fail' } },
      ],
      presets: [
        { when: '\\b(heart failure|failing heart)\\b', values: { state: 'fail' } },
        { when: '\\b(sympathetic|adrenalin\\w*|noradrenalin\\w*|exercise)\\b', values: { state: 'symp' } },
        { when: '\\b(more|increased) (filling|venous return)\\b|\\bfluid (bolus|overload)\\b', values: { fill: 18 } },
      ] },
      [{ text: 'Within physiological limits the heart pumps all the blood that returns to it: the more the muscle is stretched during filling, the greater the force of contraction and the stroke volume (the Frank–Starling mechanism); sympathetic stimulation raises the curve and heart failure lowers it.', sourceIds: ['guyton12-ch9'] },
       { text: 'The curves are computed by Ossevia\'s heart model at filling pressures of 3 to 25 mmHg; the sympathetic and failing contractilities are teaching values.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bfrank\\W{0,3}starling\\b', '\\bstarling\\W{0,3}s? (law|curve|mechanism)\\b', '\\bventricular function curves?\\b'],
  };

  const autonomic: Concept = {
    ...custom('phys-autonomic-heart', 'Autonomic control of the heart: rate and force', TH,
      ['autonomic control of the heart', 'nervous control of the heart', 'sympathetic stimulation of the heart', 'sympathetic control of the heart', 'parasympathetic control of the heart', 'vagal stimulation', 'vagal stimulation of the heart', 'vagal tone', 'vagus nerve and the heart', 'chronotropic', 'inotropic effect', 'beta 1 receptors', 'beta-1 receptors', 'vagal escape', 'denervated heart', 'transplanted heart'],
      K, { mode: 'autonomic', symp: 15, vagal: 60 }, HCAM,
      'The real heart with its real vagus and sympathetic trunks, lit by how hard each is driving. Turn the sympathetic and vagal drive up and down and read the heart rate, the stroke volume, the cardiac output and the pressure from the computed heart.',
      { tier: 'real', tierNote: REAL, controls: [
        slider('symp', 'Sympathetic drive', 15, 0, 100, '%', undefined, 5),
        slider('vagal', 'Vagal drive', 60, 0, 100, '%', undefined, 5),
      ],
      predict: [
        { question: 'The vagal drive is removed (as by atropine) while the sympathetic drive stays low. What happens to the resting heart rate?', options: ['It rises, to about 115 a minute', 'It falls', 'It stays at 75'], answer: 0, explain: 'At rest the vagus holds the sinus node below its own rate; take the brake off and the rate rises to the node\'s intrinsic rate and above.', setup: { symp: 15, vagal: 60 }, reveal: { symp: 15, vagal: 0 } },
        { question: 'Strong sympathetic drive with no vagal brake: what happens to the cardiac output?', options: ['It about doubles', 'It halves', 'It does not change'], answer: 0, explain: 'The rate rises steeply and each beat is more forceful, and more blood returns from the squeezed veins: output roughly doubles, here from 5.2 to 10.8 L/min.', setup: { symp: 15, vagal: 60 }, reveal: { symp: 90, vagal: 5 } },
      ],
      presets: [
        { when: '\\b(sympathetic|noradrenalin\\w*|adrenalin\\w*|beta[- ]?1|fight or flight|exercise)\\b', values: { symp: 80, vagal: 10 } },
        { when: '\\b(vagal|vagus|parasympathetic|acetylcholine)\\b', values: { symp: 0, vagal: 95 } },
        { when: '\\b(atropine|vagal block\\w*|denervat\\w*|transplant\\w*)\\b', values: { symp: 15, vagal: 0 } },
      ] },
      [{ text: 'Strong sympathetic stimulation can raise the heart rate of a young adult from about 70 to 180 to 200 a minute and double the force of contraction, raising cardiac output two to three times; strong vagal stimulation can stop the heart for a few seconds before the ventricles escape at 20 to 40 a minute; vagal tone holds the resting rate below the sinus node\'s own rate.', sourceIds: ['guyton12-ch9', 'guyton12-ch10'] },
       { text: 'The rate, force, filling and resistance gains for each drive are teaching values; the heart and nerves are real models.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(sympathetic|parasympathetic|vagal|autonomic|nervous) (control|stimulation|regulation|supply|innervation) of the heart\\b', '\\bvag(al|us) (tone|stimulation|escape)\\b', '\\b(chronotrop|inotrop|dromotrop)\\w*\\b'],
    avoid: ['\\bpressure[- ]volume\\b'],
  };

  const valves: Concept = {
    ...custom('phys-valves-murmurs', 'Heart valves and murmurs: what narrowing and leaking do', TH,
      ['heart valves', 'valves of the heart', 'valvular heart disease', 'heart murmur', 'heart murmurs', 'aortic stenosis', 'aortic regurgitation', 'aortic incompetence', 'mitral stenosis', 'mitral regurgitation', 'mitral incompetence', 's1 and s2', 'lub dub', 'ejection systolic murmur', 'pansystolic murmur', 'early diastolic murmur', 'mid-diastolic murmur', 'opening snap', 'phonocardiogram'],
      K, { mode: 'valves', lesion: 'normal', sev: 'moderate', at: 0.3 }, HCAM,
      'Narrow or leak the aortic or mitral valve on the real heart and watch the computed pressures change, the leak flow back, and the murmur appear in the heart sounds. Each murmur\'s timing comes straight from when blood is forced through the narrowed valve or back through the leaking one.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('lesion', 'Valve', 'normal', [['normal', 'Normal'], ['as', 'Aortic stenosis'], ['ar', 'Aortic regurgitation'], ['ms', 'Mitral stenosis'], ['mr', 'Mitral regurgitation']]),
        ch('sev', 'Severity', 'moderate', [['mild', 'Mild'], ['moderate', 'Moderate'], ['severe', 'Severe']]),
        slider('at', 'Moment shown', 0.3, 0, 1, ' of the beat', undefined, 0.01),
      ],
      predict: [
        { question: 'In aortic stenosis, when is the murmur heard?', options: ['In systole, rising and falling between S1 and S2', 'In diastole, after S2', 'All the time'], answer: 0, explain: 'Blood is forced through the narrow aortic valve only while the ventricle ejects, so the murmur sits between the first and second sounds and swells and fades with the flow: an ejection systolic murmur.', setup: { lesion: 'normal', sev: 'moderate' }, reveal: { lesion: 'as', sev: 'moderate' } },
        { question: 'In mitral regurgitation, what does the murmur sound like?', options: ['Even, right through systole (pansystolic), loudest at the apex', 'A rumble in diastole', 'A short click after S2'], answer: 0, explain: 'Blood leaks back from the ventricle into the atrium for the whole of systole, from the moment the ventricle contracts until it relaxes, so the murmur fills the gap from S1 to S2.', setup: { lesion: 'normal', sev: 'moderate' }, reveal: { lesion: 'mr', sev: 'moderate' } },
      ],
      presets: [
        { when: '\\baortic stenosis\\b', values: { lesion: 'as' } },
        { when: '\\baortic (regurgitation|incompetence|insufficiency)\\b', values: { lesion: 'ar' } },
        { when: '\\bmitral stenosis\\b', values: { lesion: 'ms' } },
        { when: '\\bmitral (regurgitation|incompetence|insufficiency)\\b', values: { lesion: 'mr' } },
        { when: '\\bsevere\\b', values: { sev: 'severe' } },
        { when: '\\bmild\\b', values: { sev: 'mild' } },
      ] },
      [{ text: 'The first heart sound comes from the closing AV valves and the second from the closing semilunar valves; aortic stenosis gives a loud systolic ejection murmur, aortic regurgitation a soft diastolic blowing murmur, mitral regurgitation a systolic murmur and mitral stenosis a weak, low rumble in diastole; the ventricle hypertrophies against a stenosis and dilates with regurgitation.', sourceIds: ['guyton12-ch23'] },
       { text: 'The pressures, flows and sound envelopes come from Ossevia\'s heart model; the severities, the rise in lung pressure that comes with each lesion and the sound shape are teaching values; the valve rings and leak are drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\b(aortic|mitral|tricuspid|pulmonary) (stenosis|regurgitation|incompetence|insufficiency)\\b', '\\bmurmurs?\\b', '\\b(first|second|third|fourth) heart sound\\b', '\\bs1 and s2\\b', '\\bheart valves?\\b', '\\bvalvular\\b'],
    avoid: ['\\b(auscultation|listening (area|point)s?|stethoscope)\\b'],
  };

  const coronary: Concept = {
    ...custom('phys-coronary-flow', 'Coronary blood flow: when the heart feeds itself', TH,
      ['coronary blood flow', 'coronary circulation', 'coronary flow', 'coronary perfusion', 'coronary reserve', 'angina pectoris', 'stable angina', 'myocardial ischaemia', 'myocardial ischemia', 'coronary artery disease', 'coronary heart disease', 'coronary stenosis', 'ischaemic heart disease', 'ischemic heart disease', 'myocardial infarction', 'heart attack'],
      K, { mode: 'coronary', demand: 'rest', sten: 0 }, HCAM,
      'The real coronary arteries on the real heart. Left coronary flow is squeezed off in systole and pours in during diastole. Narrow the anterior interventricular artery and raise the demand from rest to hard exercise, and see when the supply can no longer keep up: angina.',
      { tier: 'real', tierNote: REAL, controls: [
        ch('demand', 'Demand', 'rest', [['rest', 'At rest'], ['mod', 'Brisk walking'], ['hard', 'Hard exercise']]),
        slider('sten', 'Narrowing of the LAD', 0, 0, 95, '%', 'Reduction in the artery\'s diameter.', 5),
      ],
      predict: [
        { question: 'When in the heartbeat does most blood flow into the left coronary arteries?', options: ['In diastole, when the muscle relaxes', 'In systole, when the aortic pressure is highest', 'Evenly through the beat'], answer: 0, explain: 'In systole the contracting left ventricle squeezes the vessels running through it, so flow nearly stops; it pours in during diastole, when the muscle relaxes and aortic pressure is still high.', setup: { demand: 'rest', sten: 0 }, reveal: { demand: 'rest', sten: 0 } },
        { question: 'A 70% narrowing of the LAD causes no symptoms at rest. What happens in hard exercise?', options: ['Ischaemia: angina, which settles with rest', 'Nothing: 70% is not enough', 'The artery opens wider'], answer: 0, explain: 'At rest the small vessels beyond the narrowing dilate enough to make up for it. In exercise they are already fully dilated and the narrowing limits the flow, so the muscle\'s need outruns its supply.', setup: { demand: 'rest', sten: 70 }, reveal: { demand: 'hard', sten: 70 } },
      ],
      presets: [
        { when: '\\b(exercise|exertion|effort|stable angina)\\b', values: { demand: 'hard', sten: 70 } },
        { when: '\\b(unstable angina|rest pain|myocardial infarction|heart attack)\\b', values: { demand: 'rest', sten: 92 } },
        { when: '\\b(stenosis|narrow\\w*|atheroma|plaque)\\b', values: { sten: 70 } },
      ] },
      [{ text: 'Resting coronary flow is about 225 mL/min, about 4 to 5% of the cardiac output, and can rise three to four times in exercise; left ventricular flow falls in systole, when the muscle compresses its vessels, and is greatest in diastole; flow follows the muscle\'s need for oxygen through local dilators such as adenosine.', sourceIds: ['guyton12-ch21'] },
       { text: 'Flows come from Ossevia\'s model (aortic pressure minus the muscle\'s squeeze); the vessel resistances, the fourfold dilator reserve and the rule for the narrowing are teaching values; the narrowing is drawn.', sourceIds: [], status: 'illustrative' }]),
    patterns: ['\\bcoronary (blood )?(flow|circulation|perfusion|reserve)\\b', '\\bangina\\b', '\\bmyocardial (ischaemi\\w*|ischemi\\w*|infarct\\w*|oxygen)\\b', '\\bcoronary (artery|heart) disease\\b'],
    avoid: ['\\bdissect\\w*\\b'],
  };

  const all = [cardiacAp, conduction, ecg, axis, arrh, cycle, pv, starling, autonomic, valves, coronary];
  for (const c of all) c.clinical = NOTES[c.id];
  for (const id of ['heart-auscultation', 'ecg-electrode-placement']) {
    const c = pack.concepts.find((x) => x.id === id);
    if (c && !(c.alsoOn ?? []).includes(TH)) c.alsoOn = [...(c.alsoOn ?? []), TH];
  }
  return all;
}
