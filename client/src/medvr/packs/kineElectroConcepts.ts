// Stage 107: electrophysical additions. Infrared and ultraviolet lamps (inverse square and cosine laws, erythema doses), microwave diathermy,
// paraffin wax and contrast baths, basic circuits, and electrical safety. Added from here so the main pack file only gets a few lines.
// All statements are teaching statements (status illustrative, no sources): the distances, times, temperatures and currents are typical
// textbook values, not one patient or one machine; follow the local protocol and the equipment manual.
import type { Concept, PlayControl, PlaySpec } from '../core/types';

type Cam = { position: [number, number, number]; target: [number, number, number] };
type Claim = { text: string; sourceIds: string[]; status?: 'reference_supported' | 'illustrative' };
type Helpers = {
  pack: { concepts: Concept[] };
  custom: (id: string, title: string, theme: string, triggers: string[], key: string, params: Record<string, string | number | boolean>, cam: Cam, caption: string, play: PlaySpec, claims: Claim[]) => Concept;
  ch: (id: string, label: string, def: string, opts: [string, string][], help?: string) => PlayControl;
  slider: (id: string, label: string, def: number, min: number, max: number, unit: string, help?: string, step?: number) => PlayControl;
  toggle: (id: string, label: string, help?: string) => PlayControl;
};

const NOTES: Record<string, string> = {
  'ir-uv-lamps': 'Set the lamp square to the part, measure the distance and keep it fixed; give ultraviolet only after a test dose on the person, protect the eyes of both of you, and check the skin before and during an infrared treatment (normal feeling and blood supply are needed).',
  'microwave-diathermy': 'Microwave is little used now; if the equipment is available follow its manual and the local rules: remove metal and implants from the field, keep the skin dry, check feeling, use only where the skin and the part are safe to heat, and never over the eyes, a pacemaker, the testes or a pregnant abdomen.',
  'paraffin-wax': 'Check the skin and feeling first, keep the bath at the set temperature, remove rings, and do not use wax on open or infected skin or on a hand with poor feeling or poor blood supply; move the hand while it is still warm.',
  'contrast-baths': 'Use a thermometer for both baths and check the skin before and after; avoid where feeling or blood supply is poor, with open wounds, in cold sensitivity or Raynaud\'s disease, and with a possible deep vein thrombosis, and expect the benefit to be mostly comfort and a change in the skin.',
  'basic-circuits': 'Use the rules to reason about a machine: the current follows the voltage and the resistance, a poor electrode contact raises the resistance and local heating, and treatment currents are in milliamperes.',
  'electrical-safety': 'Check the plug, flex and test label before use, keep water and electrical equipment apart, use an RCD where the equipment calls for it, and switch off and unplug before looking at a fault; follow the local policy for equipment testing.',
};

export function addElectroConcepts(h: Helpers): void {
  const { pack, custom, ch, slider, toggle } = h;
  const CAMS: Cam = { position: [0.0, 0.0, 0.9], target: [0.0, 0.0, 0.0] };
  const TE = 'Clinical rehabilitation · Electrophysical agents';
  const ill = (text: string): Claim => ({ text, sourceIds: [], status: 'illustrative' });
  const SIMPLE = 'A drawn teaching model, not a measurement. The numbers are the usual textbook values for teaching, not one machine or one person. ';
  const ATLAS = 'The skin of the hand and foot is from the atlas (Z-Anatomy, CC BY-SA); the baths and the wax are drawn to teach the idea. ';

  const lamp: Concept = {
    ...custom('ir-uv-lamps', 'Infrared and ultraviolet lamps: the inverse square law, the cosine law and erythema doses', TE,
      ['infrared lamp', 'infra red lamp', 'infrared radiation', 'ultraviolet lamp', 'ultraviolet radiation', 'uv lamp', 'uv radiation', 'uv therapy', 'inverse square law', 'cosine law', 'law of cosines', 'angle of incidence', 'erythema dose', 'minimal erythema dose', 'e1 dose', 'e2 dose', 'ultraviolet erythema', 'test dose'],
      'kine-electro', { mode: 'lamp', lamp: 'ir', dist: 50, tilt: 0, t0: 60, grade: 'e2' }, CAMS,
      'A lamp above a patch of skin with a ruler. Move the lamp nearer and farther to see the inverse square law, tilt the skin to see the cosine law, and switch to ultraviolet to find the time for an erythema dose. Press Play to move the lamp away and back.',
      { tier: 'simplified', tierNote: SIMPLE + 'The lamp is a small source; a real lamp has a size and a reflector.', controls: [
        ch('lamp', 'Lamp', 'ir', [['ir', 'Infrared'], ['uv', 'Ultraviolet']], 'Infrared warms; ultraviolet reddens the skin after a delay.'),
        slider('dist', 'Distance of lamp from skin', 50, 20, 100, ' cm', 'The inverse square law: double the distance, a quarter of the intensity.', 5),
        slider('tilt', 'Angle of the skin to the beam', 0, 0, 80, '°', 'The cosine law: the intensity is greatest when the skin is square to the beam.', 5),
        slider('t0', 'E1 test dose at 30 cm (ultraviolet)', 60, 15, 240, ' s', 'The time found by a test dose at 30 cm for a just visible redness.', 15),
        ch('grade', 'Erythema grade (ultraviolet)', 'e2', [['e1', 'E1 (minimal)'], ['e2', 'E2'], ['e3', 'E3'], ['e4', 'E4']], 'Each grade is a multiple of the E1 dose.'),
      ],
      predict: [
        { question: 'A lamp is moved from 30 cm to 60 cm from the skin. What happens to the intensity on the skin?', options: ['It falls to a quarter', 'It falls to a half', 'It does not change'], answer: 0, explain: 'The intensity falls with the square of the distance, so twice the distance gives one quarter of the intensity (and four times the time is needed for the same dose).', setup: { dist: 30, tilt: 0 }, reveal: { dist: 60, tilt: 0 } },
        { question: 'When is the intensity on the skin greatest?', options: ['When the beam strikes at a right angle to the skin', 'When the beam grazes the skin', 'It does not depend on the angle'], answer: 0, explain: 'The intensity falls with the cosine of the angle of incidence: it is greatest when the beam is square to the skin and falls as the skin is tilted away.', setup: { dist: 40, tilt: 60 }, reveal: { dist: 40, tilt: 0 } },
      ] },
      [ill('The intensity from a small lamp falls with the square of the distance (inverse square law), and with the cosine of the angle of incidence (cosine law), so it is greatest when the lamp is near and the skin is square to the beam.'),
        ill('Ultraviolet doses are graded by erythema: E1 is a just visible redness, E2 about 2.5 times the E1 dose, E3 about 5 times and E4 about 10 times; the E1 dose is found by a test dose on the patient\'s skin, and the time changes with the square of the distance and the cosine of the angle.'),
        ill('An infrared lamp is set to give a mild comfortable warmth, commonly about 45 to 75 cm for 10 to 15 minutes, with the skin checked first and during the treatment; the eyes are protected for ultraviolet and for infrared near the face.')]),
    patterns: ['\\b(inverse square|cosine) law\\b', '\\b(infra ?red|ultra ?violet|uv|ir) (lamp|radiation|therapy|light|irradiation)s?\\b', '\\b(minimal )?erythema (dose|grade)s?\\b', '\\be[1-4] (dose|erythema)\\b', '\\bangle of incidence\\b', '\\buv[- ]?(a|b|c)\\b[^.]{0,30}\\b(skin|treatment|therapy)\\b'],
    avoid: [],
    notFor: ['\\bgravity\\b', '\\bgravitation\\w*\\b', '\\bnewton\\w*\\b', '\\blaser\\b', '\\bphotobiomodulation\\b', '\\bsunburn\\b', '\\bsunscreen\\b', '\\bvitamin d\\b'],
  };
  lamp.play!.presets = [{ when: '\\b(ultra ?violet|uv|erythema)\\b', values: { lamp: 'uv' } }, { when: '\\b(infra ?red|ir lamp)\\b', values: { lamp: 'ir' } }, { when: '\\be4\\b', values: { grade: 'e4' } }, { when: '\\be3\\b', values: { grade: 'e3' } }, { when: '\\be1\\b|\\bminimal erythema\\b', values: { grade: 'e1' } }];

  const mw: Concept = {
    ...custom('microwave-diathermy', 'Microwave diathermy: where the energy is absorbed and the cautions', TE,
      ['microwave diathermy', 'microwave therapy', 'microwave heating', 'microwave', 'microwaves', 'microwave radiation', 'microwave physiotherapy', '2450 mhz', 'radar', 'microwave applicator'],
      'kine-electro', { mode: 'mw', fat: 1, dist: 10, metal: false, wet: false }, CAMS,
      'A block of skin, fat, muscle and bone under a microwave applicator, coloured by the energy absorbed. Change the fat thickness and the distance, then turn on a metal implant or a wet skin to see the hot spot. Press Play to move the applicator.',
      { tier: 'simplified', tierNote: SIMPLE + 'The block is simple and the absorption follows a plain exponential fall with depth.', controls: [
        slider('fat', 'Fat thickness', 1, 0.3, 4, ' cm', 'Fat absorbs less than muscle but the beam must cross it.', 0.1),
        slider('dist', 'Applicator to skin', 10, 5, 15, ' cm', 'Further away spreads the beam and lowers the intensity.', 1),
        toggle('metal', 'Metal implant in the field', 'Metal reflects and concentrates the energy and can heat up.'),
        toggle('wet', 'Wet skin or a wet towel', 'Water absorbs strongly, so wet areas heat most.'),
      ],
      predict: [
        { question: 'Which tissue in the beam absorbs the most microwave energy?', options: ['Muscle and other tissue with plenty of water', 'Fat and dry bone', 'They all absorb the same'], answer: 0, explain: 'Microwaves at 2450 MHz are absorbed by water-rich tissue such as muscle and skin, and little by fat or bone, and the energy falls away within a few centimetres of the surface.', setup: { fat: 1 }, reveal: { fat: 1 } },
        { question: 'Why is a wet towel or a metal implant a danger in the beam?', options: ['Both make a hot spot', 'Both shield the patient', 'Neither matters'], answer: 0, explain: 'Wet material absorbs the energy and overheats; metal reflects and concentrates it. Both can burn, so the field is kept dry and free of metal.', setup: { metal: false, wet: false }, reveal: { metal: true, wet: true } },
      ] },
      [ill('Microwave diathermy uses radio waves at 2450 MHz (and 915 MHz in some countries) from an applicator held at a distance, and heats mostly the water-rich tissues of the skin and muscle.'),
        ill('The energy is absorbed within a few centimetres of the surface, falling away exponentially with depth, so it heats the more superficial muscle; fat in the way lowers the energy reaching the muscle but not so much as in shortwave capacitive heating.'),
        ill('Metal implants, wet dressings or sweat make hot spots, and the field must keep clear of the eyes, a pacemaker, the testes, a pregnant abdomen and areas of poor feeling or blood supply; the equipment is little used now.')]),
    patterns: ['\\bmicrowave\\w*\\b[^.]{0,30}\\b(diathermy|therapy|heating|treatment|applicator|radiation)\\b', '\\bmicrowave diathermy\\b', '\\b2450 ?mhz\\b', '\\bmicrowaves?\\b'],
    avoid: [],
    notFor: ['\\boven\\b', '\\bcook\\w*\\b', '\\bfood\\b', '\\bwifi\\b', '\\bphone\\b', '\\bsurgical\\b'],
  };
  mw.play!.presets = [{ when: '\\bmetal\\b|\\bimplant\\b', values: { metal: true } }, { when: '\\bwet\\b|\\bsweat\\b|\\btowel\\b', values: { wet: true } }];

  const wax: Concept = {
    ...custom('paraffin-wax', 'Paraffin wax bath: dips, the wax glove and the cautions', TE,
      ['paraffin wax', 'paraffin wax bath', 'paraffin bath', 'wax bath', 'wax therapy', 'wax glove', 'paraffin', 'dip and wrap', 'wax dipping', 'hand wax'],
      'kine-electro', { mode: 'bath', bath: 'wax', dips: 6, wtemp: 52 }, CAMS,
      'The real hand skin dipped in a wax bath. Change the number of dips to build the wax glove and change the wax temperature. Press Play to dip, lift and dip again.',
      { tier: 'real', tierNote: ATLAS, controls: [
        slider('dips', 'Number of dips', 6, 0, 10, ' dips', 'Each dip adds a layer of wax.', 1),
        slider('wtemp', 'Wax temperature', 52, 46, 58, ' °C', 'The usual range is about 52 to 54 degrees; hotter than that risks a burn.', 1),
      ],
      predict: [
        { question: 'Why is the hand dipped several times and then wrapped, and not left in the hot wax?', options: ['The first dip makes an insulating skin, so the layers build a heat store without scalding', 'The wax would be wasted', 'It is quicker to leave it in'], answer: 0, explain: 'The first dip sets a thin layer of wax that insulates the skin, so later dips add heat in a tolerable way; the glove is wrapped to hold the heat for 15 to 20 minutes.', setup: { dips: 1 }, reveal: { dips: 8 } },
        { question: 'In which case is a wax bath not used?', options: ['Over open or infected skin or a hand with impaired feeling', 'For a stiff, painful hand before exercise', 'For softening scar tissue'], answer: 0, explain: 'Wax is not used on broken or infected skin or on a limb with poor feeling or blood supply, where heat could injure unnoticed.', setup: { dips: 6 }, reveal: { dips: 6 } },
      ] },
      [ill('Paraffin wax mixed with a little mineral oil melts at a low temperature and is kept at about 52 to 54 degrees; the hand or foot is dipped about 6 to 10 times so that a glove of wax builds up, which is then wrapped for about 15 to 20 minutes.'),
        ill('Wax gives a deep, even heat to the small joints of the hand and foot, used for stiff or painful joints, for example in arthritis, and to soften skin and scars before movement.'),
        ill('Wax is not used on open wounds, infected skin, skin disease or a limb with impaired feeling or poor blood supply, rings are removed, and the temperature of the bath is checked.')]),
    patterns: ['\\bparaffin( wax)?\\b', '\\bwax (bath|therapy|glove|treatment|dip\\w*)\\b'],
    avoid: [],
    notFor: ['\\bcandle\\w*\\b', '\\bhair removal\\b', '\\bwaxing\\b', '\\bearwax\\b', '\\bcerumen\\b'],
  };
  wax.play!.presets = [];

  const con: Concept = {
    ...custom('contrast-baths', 'Contrast baths: hot and cold in turn, and what they do', TE,
      ['contrast bath', 'contrast baths', 'contrast therapy', 'contrast bathing', 'hot and cold baths', 'hot and cold water', 'alternating hot and cold', 'hot cold immersion'],
      'kine-electro', { mode: 'bath', bath: 'contrast', where: 'hot', hot: 40, cold: 15 }, CAMS,
      'The real foot skin between a hot and a cold bath. Choose the bath, change the temperatures, and watch the skin colour and the skin blood flow bar. Press Play to cycle four minutes hot and one minute cold.',
      { tier: 'real', tierNote: ATLAS + 'The skin colour and the flow bar are drawn to teach; real skin blood flow changes with the person and the part.', controls: [
        ch('where', 'In the', 'hot', [['hot', 'Hot bath'], ['cold', 'Cold bath']], 'Which bath the foot is in.'),
        slider('hot', 'Hot bath', 40, 36, 46, ' °C', 'Usually about 38 to 44 degrees.', 1),
        slider('cold', 'Cold bath', 15, 8, 20, ' °C', 'Usually about 10 to 18 degrees.', 1),
      ],
      predict: [
        { question: 'What does the cold bath do to the skin vessels?', options: ['Narrows them and reduces the skin blood flow', 'Widens them', 'Nothing'], answer: 0, explain: 'Cold makes the skin vessels narrow so the skin goes pale and cool; warmth widens them and the skin goes red and warm.', setup: { where: 'hot' }, reveal: { where: 'cold' } },
        { question: 'Which is true of the evidence for contrast baths?', options: ['The change is mostly in the skin and the clinical benefit is not strongly shown', 'They are proven to pump out all swelling', 'They are the best treatment for acute injury'], answer: 0, explain: 'The vessel changes happen mainly in the skin and good evidence of a clinical benefit is limited, so contrast baths are used for comfort and in selected chronic conditions.', setup: { where: 'hot' }, reveal: { where: 'cold' } },
      ] },
      [ill('In a contrast bath the limb is put in a warm bath (about 38 to 44 degrees) and a cold bath (about 10 to 18 degrees) in turn, with a longer time in the warm bath, for about 20 minutes in all.'),
        ill('Warmth widens the skin vessels and cold narrows them; the aim of the "pumping" effect is to reduce swelling, stiffness and pain in sub-acute and chronic conditions of the hand and foot, but the effect is mainly in the skin and the evidence of clinical benefit is limited.'),
        ill('Contrast baths are not used with open wounds, infection, impaired feeling or poor blood supply, diabetic neuropathy, Raynaud\'s disease or a possible deep vein thrombosis; both baths are checked with a thermometer.')]),
    patterns: ['\\bcontrast (bath\\w*|therapy|bathing)\\b', '\\bhot (and|then) cold (baths?|water|immersion)\\b', '\\balternating (hot|warm) and cold\\b'],
    avoid: [],
    notFor: ['\\bmedia\\b', '\\bdye\\b', '\\bscan\\b', '\\bangiogra\\w*\\b', '\\bmri\\b', '\\bct\\b', '\\bsensitivity\\b'],
  };
  con.play!.presets = [{ when: '\\bcold\\b', values: { where: 'cold' } }];

  const cir: Concept = {
    ...custom('basic-circuits', 'Basic circuits: Ohm\'s law, series and parallel, and power', TE,
      ['ohms law', 'ohm\'s law', 'simple circuit', 'basic circuit', 'electric circuit', 'electrical circuit', 'series circuit', 'parallel circuit', 'resistors in series', 'resistors in parallel', 'series and parallel', 'voltage current resistance', 'electrical power', 'electrical resistance', 'tissue resistance'], // the bare words "resistance" and "current" opened this in any sentence ("the resistance felt by the examiner")
      'kine-electro', { mode: 'circuit', wiring: 'series', volt: 12, r1: 30, r2: 60 }, CAMS,
      'A battery and two resistors. Switch between series and parallel, change the voltage and the resistances, and read the current, the voltage across each resistor and the power. Press Play to watch the charge move at the speed of the current.',
      { tier: 'simplified', tierNote: SIMPLE + 'The circuit is direct current with ideal wires and no internal resistance.', controls: [
        ch('wiring', 'Wiring', 'series', [['series', 'Series'], ['parallel', 'Parallel']], 'One path, or two branches.'),
        slider('volt', 'Battery voltage', 12, 1, 24, ' V', 'The push on the charge.', 1),
        slider('r1', 'Resistor 1', 30, 5, 100, ' Ω', 'The resistance of the first resistor.', 5),
        slider('r2', 'Resistor 2', 60, 5, 100, ' Ω', 'The resistance of the second resistor.', 5),
      ],
      predict: [
        { question: 'Two resistors are joined in series to a battery. How does the current in the first compare with the current in the second?', options: ['It is the same', 'It is larger', 'It is smaller'], answer: 0, explain: 'In series there is one path, so the same current flows through both, and the battery voltage is shared between them.', setup: { wiring: 'series' }, reveal: { wiring: 'series' } },
        { question: 'When two resistors are joined in parallel, what is the voltage across each?', options: ['The full battery voltage', 'Half the battery voltage', 'Zero'], answer: 0, explain: 'Each parallel branch is connected straight across the battery, so each has the full voltage and its own current, and the branch currents add.', setup: { wiring: 'series' }, reveal: { wiring: 'parallel' } },
      ] },
      [ill('Ohm\'s law gives the voltage across a resistor as the current times the resistance (V = I × R); the power is the voltage times the current (P = V × I).'),
        ill('In a series circuit the same current flows through each resistor, the resistances add and the battery voltage is shared among them; in a parallel circuit each branch has the full voltage and its own current, the branch currents add, and the total resistance is less than the smallest branch.'),
        ill('Current is the rate of flow of charge (one ampere is one coulomb each second); in a metal the conventional current is drawn from the positive terminal and the electrons move the other way.')]),
    patterns: ['\\bohm\\W?s law\\b', '\\b(series|parallel) (circuit|resistors?|connection|wiring)s?\\b', '\\bresistors? (in|joined in) (series|parallel)\\b', '\\b(simple|basic|electric|electrical) circuits?\\b', '\\b(voltage|current|resistance)\\b[^.]{0,30}\\b(voltage|current|resistance)\\b'],
    avoid: [],
    notFor: ['\\belectrodes?\\b', '\\bstimulat\\w*\\b', '\\bnerve\\w*\\b', '\\btens\\b', '\\bmuscle\\w*\\b', '\\becg\\b', '\\bblood\\b', '\\bvascular\\b', '\\bairway\\b', '\\bpulmonary\\b', '\\bshortwave\\b', '\\bdiathermy\\b', '\\bpressure\\b', '\\bresistance (training|exercise|band)s?\\b'],
  };
  cir.play!.presets = [{ when: '\\bparallel\\b', values: { wiring: 'parallel' } }, { when: '\\bseries\\b', values: { wiring: 'series' } }];

  const saf: Concept = {
    ...custom('electrical-safety', 'Electrical safety: the earth wire, the fuse, the RCD and what a current does to the body', TE,
      ['electrical safety', 'electric shock', 'electrical shock', 'earth wire', 'earthing', 'earthed', 'rcd', 'residual current device', 'fuse', 'mains electricity', 'mains supply', 'live wire', 'neutral wire', 'class i', 'class ii', 'double insulated', 'macroshock', 'microshock', 'let go current', 'ventricular fibrillation from shock', 'electrocution'],
      'kine-electro', { mode: 'safety', view: 'scenario', earth: true, fault: false, rcd: false, wet: false, ma: 30 }, CAMS,
      'An appliance with a metal case, its live, neutral and earth wires, and a person touching it. Switch a fault on and off, take the earth wire away, add an RCD, wet the hands, or switch to the current scale to see what each amount of current does to the body. Press Play to see a fault and how it is cleared.',
      { tier: 'simplified', tierNote: SIMPLE + 'The times, the resistances and the current effects are round numbers; the effects of current differ between sources and between people.', controls: [
        ch('view', 'View', 'scenario', [['scenario', 'Appliance and person'], ['current', 'Effects of current']], 'The wiring picture or the scale of current effects.'),
        toggle('earth', 'Earth wire connected', 'The earth wire gives a fault current an easy path to earth.'),
        toggle('fault', 'Live wire touches the case', 'A fault inside the appliance.'),
        toggle('rcd', 'RCD (30 mA)', 'A residual current device that cuts the supply in about 30 ms.'),
        toggle('wet', 'Wet hands', 'Wet skin has a lower resistance.'),
        slider('ma', 'Current through the body', 30, 0.5, 1000, ' mA', 'Used in the effects-of-current view.', 0.5),
      ],
      predict: [
        { question: 'A live wire touches the metal case of an earthed appliance. What happens?', options: ['A large current flows by the earth wire and the fuse blows, cutting the supply', 'Nothing, the case becomes live for good', 'The neutral wire melts'], answer: 0, explain: 'The earth wire gives the fault current an easy path to earth, so the current is large enough to blow the 13 A fuse at once and the case does not stay live.', setup: { fault: false, earth: true }, reveal: { fault: true, earth: true } },
        { question: 'The same fault happens with no earth wire and no RCD. Does the fuse blow?', options: ['No, the current through a person is far below the fuse rating, so the shock goes on', 'Yes, at once', 'The case stays safe'], answer: 0, explain: 'A person gives a path of a few kilohms, so the current is only some tens of milliamperes: enough to be dangerous and far too small to blow a 13 A fuse.', setup: { fault: false, earth: false }, reveal: { fault: true, earth: false } },
      ] },
      [ill('The live wire carries the supply to an appliance, the neutral wire returns it and the earth wire is a safety wire joined to the metal case; if the live wire touches the case the earth wire gives the fault current an easy path to earth, so the large current blows the fuse (13 A in a plug) and cuts the supply.'),
        ill('A fuse protects the wiring and the appliance and does not protect a person; a residual current device (RCD) compares the live and neutral currents and cuts the supply in about 30 ms if 30 mA or more leaks to earth, for example through a person.'),
        ill('The harm from current depends on its size, the time, the path and the frequency: about 1 mA is felt, about 5 to 10 mA is painful, about 10 to 30 mA grips the muscles so that the person may not let go, and above about 30 to 75 mA the breathing and the heart are at risk (ventricular fibrillation); wet skin has a much lower resistance than dry skin.')]),
    patterns: ['\\belectrical (safety|shock|hazards?)\\b', '\\belectric(al)? shock\\b', '\\belectrocut\\w*\\b', '\\bearth(ing| wire)\\b', '\\b(rcd|residual current (device|breaker))\\b', '\\b(live|neutral) wires?\\b', '\\bmains (electricity|supply|voltage|power)\\b', '\\bmacro ?shock\\b', '\\bmicro ?shock\\b', '\\b(class (i|ii)|double[- ]insulated) (appliance|equipment)s?\\b', '\\blet[- ]go (current|threshold)\\b', '\\bfuse\\b'],
    avoid: [],
    notFor: ['\\belectrode (placement|position)s?\\b', '\\bcontraindicat\\w*\\b', '\\bpacemaker\\b', '\\bnerve\\b', '\\bstimulat\\w*\\b', '\\becg\\b', '\\bfuse[ds]?\\b[^.]{0,20}\\b(vertebra\\w*|bone|joint|spine|spinal)\\b', '\\bfusion\\b', '\\bspinal fusion\\b'],
  };
  saf.play!.presets = [{ when: '\\bno earth\\b|\\bwithout (an )?earth\\b|\\bunearthed\\b', values: { earth: false, fault: true } }, { when: '\\brcd\\b|\\bresidual current\\b', values: { rcd: true } }, { when: '\\bwet\\b', values: { wet: true } }, { when: '\\b(effects?|what does|how much)\\b[^.]{0,30}\\b(milliamp\\w*|ma|current)\\b', values: { view: 'current' } }];

  const all = [lamp, mw, wax, con, cir, saf];
  pack.concepts.push(...all);
  for (const c of all) if (NOTES[c.id]) c.clinical = NOTES[c.id];
  // microwave diathermy has its own concept; the shortwave one keeps shortwave, and the heat and cold one keeps ice and heat packs
  const swd = pack.concepts.find((c) => c.id === 'shortwave-diathermy');
  if (swd) swd.notFor = [...(swd.notFor ?? []), '\\bmicrowave\\w*\\b'];
  const hc = pack.concepts.find((c) => c.id === 'heat-and-cold-depth');
  if (hc) hc.notFor = [...(hc.notFor ?? []), '\\bcontrast (bath\\w*|therapy)\\b', '\\bparaffin\\b', '\\bwax bath\\b'];
  const esz = pack.concepts.find((c) => c.id === 'estim-safety-zones');
  if (esz) esz.notFor = [...(esz.notFor ?? []), '\\b(rcd|residual current)\\b', '\\bearth wire\\b', '\\bmains\\b'];
}
