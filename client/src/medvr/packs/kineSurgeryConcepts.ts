// Stage 106b: the surgery concepts (amputation levels, high tibial osteotomy, arthrodesis, the Ilizarov frame, and casts, external
// fixators and traction). They are added from here so that the main pack file only gets a few lines. All statements are teaching
// statements (status illustrative, no sources): the levels, positions, rates and times are typical values, not one patient.
import type { Concept, PlayControl, PlaySpec } from '../core/types';
import { CLINICAL } from './kinesiologyClinical';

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
  'amputation-levels': 'Plan the level with the surgeon and the prosthetist: the length of the stump, the skin over the end and the joint above decide how the limb can be fitted and controlled; keep the joint above moving and strong (a hip or knee that is allowed to bend and stay bent will not fit a socket), shape and care for the stump, and send for a stump that is red, hot, draining or breaking down.',
  'high-tibial-osteotomy': 'Follow the surgeon\'s plan for protecting the wedge: how much weight is allowed and when, and how soon the knee is moved, because the bone is held by a plate while the gap fills; send for a hot swollen calf, signs of infection, or a sudden increase in pain or deformity.',
  'arthrodesis-positions': 'A fused joint cannot be moved, so look to the joints above and below, the lower back, the gait and the leg length (a shoe raise may be needed); check the union as the surgeon advises and ask about pain in the neighbouring joints over the years.',
  'ilizarov-frame': 'Keep the knee, ankle and foot moving and the muscles working through the frame, teach daily pin-site care and the signs of infection, and follow the weight-bearing and the turning schedule that the surgeon sets; the person or the family turns the nuts, so check they have it right.',
  'cast-fixator-traction': 'Check the limb below a cast or frame for colour, warmth, pulse, feeling and movement, and send urgently for pain that is worse or comes on stretching the toes, a cold pale or numb foot, or a tight swollen limb; keep the free joints and the muscles working and clean the pin sites as taught.',
};

export function addSurgeryConcepts(h: Helpers): void {
  const { pack, custom, ch, slider, toggle } = h;
  const CAMS: Cam = { position: [0.0, 0.0, 0.9], target: [0.0, 0.0, 0.0] };
  const TH = 'Clinical rehabilitation · Orthopaedics and surgery';
  const SKIN = { ...toggle('skin', 'Skin', 'Show or hide the skin surface.'), default: false };
  const ill = (text: string): Claim => ({ text, sourceIds: [], status: 'illustrative' });
  const TIER = (extra: string) => `The bones are from the atlas (Z-Anatomy, CC BY-SA), cut where the operation cuts them. ${extra}`;

  const amp: Concept = {
    ...custom('amputation-levels', 'Amputation levels and the stump lever', TH,
      ['amputation', 'amputation levels', 'levels of amputation', 'stump lever', 'stump length', 'below knee amputation', 'above knee amputation', 'transtibial', 'transfemoral', 'syme amputation', 'knee disarticulation', 'residual limb', 'prosthesis socket'],
      'kine-surgery', { mode: 'amputation', level: 'bk', prosthesis: true, ghost: true, skin: false }, CAMS,
      'The real leg bones cut at the level you choose, with the socket, pylon and foot of a prosthesis. The green line is the stump lever, from the joint the muscles still work to the end of the bone. Press Play to go through the levels.',
      { tier: 'real', tierNote: TIER('The cuts, the socket and the prosthesis are drawn to teach the idea; the levels are typical teaching values.'), controls: [
        ch('level', 'Level of amputation', 'bk', [['syme', 'Ankle (Syme)'], ['bk_short', 'Short below-knee'], ['bk', 'Below-knee'], ['bk_long', 'Long below-knee'], ['knee', 'Knee disarticulation'], ['ak_short', 'Short above-knee'], ['ak', 'Above-knee'], ['ak_long', 'Long above-knee']], 'Where the leg is taken off. Play goes through them in turn.'),
        toggle('prosthesis', 'Prosthesis', 'Show the socket, pylon and foot.'),
        toggle('ghost', 'Removed part', 'Show the part that is taken away as a ghost.'),
        SKIN,
      ],
      predict: [
        { question: 'For the same turning effect, how does the push the stump must put on the socket change as the stump gets shorter?', options: ['It rises, because the lever is shorter', 'It falls', 'It does not change'], answer: 0, explain: 'The push needed is the turning effect divided by the lever, so a shorter stump needs a larger push on a smaller area.', setup: { level: 'bk_long' }, reveal: { level: 'bk_short' } },
        { question: 'In general, which level costs more energy to walk on?', options: ['Above-knee, as the knee is lost and must be replaced', 'Below-knee', 'They cost the same'], answer: 0, explain: 'The more joints and muscles lost, the more the walking costs; keeping the knee is a large gain.', setup: { level: 'bk' }, reveal: { level: 'ak' } },
      ] },
      [ill('The level of an amputation is where the limb is taken off: through the ankle (Syme), below the knee (short, standard or long), through the knee (disarticulation) or above the knee (short, standard or long).'),
        ill('The stump lever is the length of bone from the joint the muscles still work (the knee for a below-knee stump, the hip for an above-knee stump) to the end of the bone; a longer lever gives better control of the socket, while the push needed on the socket rises as the lever shortens.'),
        ill('Keeping the knee gives a lower energy cost of walking; very long stumps leave little room for the prosthetic parts and have thin cover over the bone end, and very short stumps are hard to fit and control.')]),
    patterns: ['\\bamputat\\w+\\b', '\\b(transtibial|transfemoral|trans-?tibial|trans-?femoral)\\b', '\\bsyme\\W?s? (amputation|disarticulation)\\b', '\\bstump (lever|length)\\b', '\\bknee disarticulation\\b', '\\b(below|above)[- ]knee (amputation|prosthe\\w+|stump)\\b', '\\bresidual limb\\b'],
    avoid: [],
    notFor: [],
  };
  amp.play!.presets = [
    { when: '\\bsyme\\b|\\bankle disarticulation\\b', values: { level: 'syme' } }, { when: '\\bshort below\\b|\\bshort transtibial\\b', values: { level: 'bk_short' } }, { when: '\\blong below\\b', values: { level: 'bk_long' } },
    { when: '\\bbelow[- ]knee\\b|\\btranstibial\\b', values: { level: 'bk' } }, { when: '\\bknee disarticulation\\b|\\bthrough[- ]knee\\b', values: { level: 'knee' } },
    { when: '\\bshort above\\b|\\bshort transfemoral\\b', values: { level: 'ak_short' } }, { when: '\\blong above\\b', values: { level: 'ak_long' } }, { when: '\\babove[- ]knee\\b|\\btransfemoral\\b', values: { level: 'ak' } },
  ];

  const hto: Concept = {
    ...custom('high-tibial-osteotomy', 'High tibial osteotomy: moving the load line', TH,
      ['high tibial osteotomy', 'hto', 'opening wedge osteotomy', 'closing wedge osteotomy', 'osteotomy', 'tibial osteotomy', 'varus knee correction', 'mechanical axis', 'load line of the knee', 'fujisawa point', 'unloading the medial compartment'],
      'kine-surgery', { mode: 'hto', varus: 8, correction: 10, skin: false }, CAMS,
      'A varus (bow-legged) right knee on the real bones. The tibia is cut below the knee and opened on the inner side, and the blue line from the hip to the ankle shows where the load crosses the knee. Move the sliders, or press Play to open the wedge a little at a time.',
      { tier: 'real', tierNote: TIER('The wedge, plate and screws are drawn, and the angles are exaggerated so they can be seen; the target point is a teaching value.'), controls: [
        slider('varus', 'Varus of the knee', 8, 0, 14, '°', 'How far the lower leg is bowed in at the knee.'),
        slider('correction', 'Opening of the wedge', 10, 0, 16, '°', 'How far the cut is opened on the inner side.'),
        SKIN,
      ],
      predict: [
        { question: 'In a varus knee, where does the load line from the hip to the ankle fall?', options: ['Towards the inner (medial) side of the knee', 'Towards the outer (lateral) side', 'Exactly through the middle'], answer: 0, explain: 'The bow in brings the ankle in, so the line passes the inner side of the joint and loads the inner compartment.', setup: { varus: 0, correction: 0 }, reveal: { varus: 10, correction: 0 } },
        { question: 'Opening the wedge on the inner side moves the load line:', options: ['Outwards, towards the outer side of the knee', 'Inwards', 'It does not move'], answer: 0, explain: 'The lower leg swings out, so the line moves outwards, off the worn inner side.', setup: { varus: 8, correction: 0 }, reveal: { varus: 8, correction: 10 } },
      ] },
      [ill('A high tibial osteotomy cuts the upper tibia and tilts the lower leg to move the load line away from the worn compartment; opening the inner side moves the line outwards, off a worn inner compartment in a varus knee.'),
        ill('The load (mechanical axis) runs from the centre of the hip to the centre of the ankle; in the corrected knee it is often aimed at a point just outside the middle of the tibial plateau, about 62 per cent of the width from the inner edge (the Fujisawa point), and over-correction loads the outer side.'),
        ill('The wedge is held with a plate and screws and takes weeks to fill with bone, so weight-bearing and knee movement are set by the surgeon.')]),
    patterns: ['\\b(high )?tibial osteotom\\w+\\b', '\\b(opening|closing)[- ]wedge\\b', '\\bhto\\b', '\\bmechanical axis\\b', '\\bfujisawa\\b', '\\bosteotom\\w+\\b'],
    avoid: [],
    notFor: [],
  };

  const art: Concept = {
    ...custom('arthrodesis-positions', 'Arthrodesis: the position a fused joint is set in', TH,
      ['arthrodesis', 'joint fusion', 'fused joint', 'hip fusion', 'knee fusion', 'ankle fusion', 'position of fusion', 'fusion position', 'hip arthrodesis', 'knee arthrodesis', 'ankle arthrodesis'],
      'kine-surgery', { mode: 'arthrodesis', joint: 'knee', pos: 10, skin: false }, CAMS,
      'A hip, knee or ankle fused on the real bones. The green dots mark the usual range of the fusion position, and the dot on the leg shows where you have set it. Change the position, or press Play to sweep across it.',
      { tier: 'real', tierNote: TIER('The positions are typical teaching values, which differ between surgeons and people; the fusion mass is drawn as a ball.'), controls: [
        ch('joint', 'Joint', 'knee', [['hip', 'Hip'], ['knee', 'Knee'], ['ankle', 'Ankle']], 'Which joint is fused.'),
        slider('pos', 'Position', 10, -20, 60, '°', 'Flexion for the hip and knee; for the ankle, negative is the foot tilted up and positive is pointing down.'),
        SKIN,
      ],
      predict: [
        { question: 'Which is the usual position for a fused hip?', options: ['About 20 to 30 degrees of flexion', 'Fully straight', 'About 90 degrees of flexion'], answer: 0, explain: 'Enough bend to sit and keep the leg level, without throwing the trunk forward.', setup: { joint: 'hip', pos: 0 }, reveal: { joint: 'hip', pos: 25 } },
        { question: 'An ankle fused with the foot pointing down (plantarflexed) makes the person:', options: ['Walk on the toes and throw the knee back', 'Walk normally', 'Unable to stand'], answer: 0, explain: 'The heel is off the ground, so the knee is thrown back and the knee and lower back take strain.', setup: { joint: 'ankle', pos: 0 }, reveal: { joint: 'ankle', pos: 25 } },
      ] },
      [ill('Arthrodesis fuses a joint so that it no longer moves, to take away pain or give stability when a replacement is not suitable; it is set in a position that gives the best function.'),
        ill('A fused hip is usually set in about 20 to 30 degrees of flexion, a fused knee in about 5 to 15 degrees of flexion, and a fused ankle with the foot at a right angle and the heel slightly turned out; the exact position is the surgeon\'s choice.'),
        ill('The joints above and below a fusion take over the lost movement and may wear and become painful over the years.')]),
    patterns: ['\\barthrodes\\w+\\b', '\\b(joint|hip|knee|ankle|subtalar) fusions?\\b', '\\bfused (hip|knee|ankle|joint)\\b'],
    avoid: [],
    notFor: ['\\bspinal fusion\\b', '\\blumbar fusion\\b'],
  };
  art.play!.presets = [{ when: '\\bhip\\b', values: { joint: 'hip' } }, { when: '\\bknee\\b', values: { joint: 'knee' } }, { when: '\\bankle\\b', values: { joint: 'ankle' } }];

  const ilz: Concept = {
    ...custom('ilizarov-frame', 'The Ilizarov frame: lengthening bone', TH,
      ['ilizarov', 'ilizarov frame', 'ring fixator', 'circular fixator', 'bone lengthening', 'distraction osteogenesis', 'limb lengthening', 'corticotomy', 'latency period', 'taylor spatial frame'],
      'kine-surgery', { mode: 'ilizarov', day: 30, rate: 1, length: 30, skin: false }, CAMS,
      'The tibia in a ring frame: rings held on tensioned wires, joined by rods. The bone is cut and the rings are moved apart a little each day, and new bone grows in the gap. Move the day slider or press Play to see the weeks go by.',
      { tier: 'real', tierNote: TIER('The frame is drawn with two rings on each side and the new bone as a plain cylinder; the rates and times are typical teaching values.'), controls: [
        slider('day', 'Day', 30, 0, 220, ' days', 'The day after the operation.'),
        slider('rate', 'Rate of lengthening', 1, 0.25, 1.5, ' mm a day', 'How far the bone is pulled apart each day.', 0.25),
        slider('length', 'Length to gain', 30, 5, 60, ' mm', 'How much the bone is lengthened in all.'),
        SKIN,
      ],
      predict: [
        { question: 'What is the usual rate of lengthening in distraction osteogenesis?', options: ['About 1 mm a day', 'About 1 cm a day', 'About 1 mm a week'], answer: 0, explain: 'About a millimetre a day, in small steps, is the rate usually taught; much faster gives poor bone, much slower lets the ends fuse.', setup: { day: 0 }, reveal: { day: 40 } },
        { question: 'What happens in the first week or so after the cut, before the frame is turned?', options: ['Latency: the first healing forms before the bone is pulled apart', 'Consolidation', 'The frame is removed'], answer: 0, explain: 'A latency of about a week lets the first healing cells and blood vessels form.', setup: { day: 20 }, reveal: { day: 5 } },
      ] },
      [ill('An Ilizarov frame holds the bone with rings fixed by thin tensioned wires and joined by rods; turning the nuts on the rods moves the bone pieces, so that the bone can be lengthened, straightened or compressed.'),
        ill('In lengthening the bone is cut (a corticotomy), left for a latency of about a week, then pulled apart at about 1 mm a day; new bone forms in the gap (distraction osteogenesis) and then hardens in a consolidation phase that is often at least as long as the lengthening.'),
        ill('Pin-site infection, stiff joints, contracture and nerve irritation are the commonest problems, so care of the pin sites and keeping the joints moving are part of the treatment.')]),
    patterns: ['\\bilizarov\\b', '\\b(ring|circular) fixators?\\b', '\\b(bone|limb) lengthening\\b', '\\bdistraction osteogenesis\\b', '\\bcorticotomy\\b', '\\bspatial frame\\b'],
    avoid: [],
    notFor: [],
  };

  const imm: Concept = {
    ...custom('cast-fixator-traction', 'Casts, external fixators and skeletal traction', TH,
      ['cast', 'plaster cast', 'below knee cast', 'long leg cast', 'external fixator', 'external fixation', 'skeletal traction', 'traction', 'steinmann pin', 'traction bow', 'pin site', 'pin site care', 'immobilisation', 'immobilization of fractures'],
      'kine-surgery', { mode: 'immobilise', device: 'cast', cast: 'below', bar: 7, weight: 5, pin: 'tibia', skin: false }, CAMS,
      'Three ways of holding a broken leg still on the real bones: a plaster cast, an external fixator with pins and a bar, and skeletal traction with a pin through the bone and a weight. Choose one, and change the cast, the bar distance, the weight or the pin.',
      { tier: 'real', tierNote: TIER('The cast, pins, bar, rope and weight are drawn to teach the idea; the limb is shown standing although traction is applied lying down.'), controls: [
        ch('device', 'Method', 'cast', [['cast', 'Cast'], ['exfix', 'External fixator'], ['traction', 'Skeletal traction']], 'How the break is held.'),
        ch('cast', 'Cast (cast only)', 'below', [['below', 'Below-knee'], ['long', 'Long-leg']], 'How far the cast reaches.'),
        slider('bar', 'Bar distance (fixator only)', 7, 2, 12, ' cm', 'How far the bar is from the leg.'),
        slider('weight', 'Weight (traction only)', 5, 0, 15, ' kg', 'The weight on the rope.'),
        ch('pin', 'Pin through (traction only)', 'tibia', [['tibia', 'Upper tibia'], ['femur', 'Lower femur']], 'Where the pin passes.'),
        SKIN,
      ],
      predict: [
        { question: 'A cast for a break of the tibial shaft must hold:', options: ['The joint above and the joint below the break', 'Only the break', 'The ankle alone'], answer: 0, explain: 'The joints above and below are held so the bone cannot twist or bend at either end.', setup: { device: 'cast', cast: 'below' }, reveal: { device: 'cast', cast: 'long' } },
        { question: 'What is the commonest problem with an external fixator?', options: ['Infection at the pin sites', 'The bar bends', 'The bone grows too fast'], answer: 0, explain: 'The pins go through the skin, so pin-site infection is common and needs regular care.', setup: { device: 'exfix' }, reveal: { device: 'exfix' } },
      ] },
      [ill('A cast holds a fracture by holding the joint above and the joint below; a below-knee cast leaves the knee free, and a long-leg cast holds the knee as well.'),
        ill('An external fixator holds the bone with pins screwed into it above and below the break, joined outside the skin by clamps and a bar; the closer the bar to the bone and the wider the pin groups, the stiffer the frame.'),
        ill('Skeletal traction passes a pin through the bone and pulls with a weight over a pulley, which holds a long-bone fracture out to length or takes load off a joint until it is fixed or healed.'),
        ill('The therapist checks colour, warmth, pulse, feeling and movement below the device, cares for the pin sites, and keeps the free joints and muscles working.')]),
    patterns: ['\\b(plaster|pop|fibreglass|fiberglass)? ?casts?\\b(?=[^.]{0,40}\\b(fracture|leg|knee|ankle|immobili[sz]\\w+)\\b)', '\\b(below|long)[- ](knee|leg) casts?\\b', '\\bexternal (fixator|fixation)\\b', '\\b(skeletal )?traction\\b(?=[^.]{0,40}\\b(pin|weight|femur|fracture|bow)\\b)', '\\bskeletal traction\\b', '\\bsteinmann\\b', '\\bpin[- ]?site\\b'],
    avoid: [],
    notFor: ['\\bserial casting\\b', '\\bcervical traction\\b', '\\blumbar traction\\b', '\\bspinal traction\\b', '\\bmanual traction\\b', '\\bnerve traction\\b'],
  };
  imm.play!.presets = [
    { when: '\\bexternal fix\\w+\\b|\\bpin[- ]?site\\b', values: { device: 'exfix' } }, { when: '\\btraction\\b|\\bsteinmann\\b', values: { device: 'traction' } }, { when: '\\blong[- ]leg\\b', values: { device: 'cast', cast: 'long' } },
    { when: '\\bbelow[- ]knee\\b', values: { device: 'cast', cast: 'below' } },
  ];

  pack.concepts.push(amp, hto, art, ilz, imm);
  // the prosthetic gait concept keeps gait questions; the levels and the stump lever come here
  const pg = pack.concepts.find((c) => c.id === 'gait-prosthetic-bk');
  if (pg) pg.notFor = [...(pg.notFor ?? []), '\\bstump (lever|length)\\b', '\\blevels? of amputation\\b', '\\bamputation levels?\\b'];
  for (const c of [amp, hto, art, ilz, imm]) if (NOTES[c.id]) c.clinical = NOTES[c.id];
  void CLINICAL;
}
