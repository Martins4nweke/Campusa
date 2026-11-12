// Stage 106c: rehabilitation after ACL reconstruction, the rule of nines, wound healing and scars, and venous and arterial ulcers with
// Buerger's test. Added from here so the main pack file only gets a few lines. All statements are teaching statements (status
// illustrative, no sources): the weeks, percentages, angles and times are typical values, not one patient.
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
  'acl-reconstruction-rehab': 'Follow the surgeon\'s protocol and move on by criteria, not by the calendar: swelling, full extension, quadriceps control, strength and movement quality first, and hop tests and confidence before return to sport; send for a hot swollen knee with fever, a swollen tender calf, or a knee that gives way.',
  'rule-of-nines': 'Estimate quickly with the rule, then confirm with the burns team\'s own chart; a burn over the local threshold, to the face, hands, feet or genitals, or any burn with an airway concern, needs urgent specialist care, and the therapist\'s later work is positioning, splinting, range and scar management.',
  'wound-healing-scars': 'Look at which phase the wound is in and what is holding it back (infection, swelling, pressure, poor supply, nutrition); protect a healing wound from shear and tension, keep movement within what the surgeon allows, and send a wound that is hot, spreading, draining or not progressing.',
  'leg-ulcers-buerger': 'Check the pulses and the ankle-brachial index before any compression, and do not compress an ischaemic leg; send an arterial ulcer, a cold painful leg or an ulcer that is not healing for medical and vascular assessment, and support wound care, calf-pump and ankle movement and skin care.',
};

export function addRehabSkinConcepts(h: Helpers): void {
  const { pack, custom, ch, slider, toggle } = h;
  const CAMS: Cam = { position: [0.0, 0.0, 0.9], target: [0.0, 0.0, 0.0] };
  const TH = 'Clinical rehabilitation · Orthopaedics and surgery';
  const TS = 'Clinical rehabilitation · Skin and wounds';
  const SKIN = { ...toggle('skin', 'Skin', 'Show or hide the skin surface.'), default: false };
  const ill = (text: string): Claim => ({ text, sourceIds: [], status: 'illustrative' });
  const BONES = 'The bones and skin are from the atlas (Z-Anatomy, CC BY-SA). ';

  const acl: Concept = {
    ...custom('acl-reconstruction-rehab', 'Rehab after ACL reconstruction: the graft and the phases', TH,
      ['acl reconstruction', 'acl rehab', 'acl rehabilitation', 'rehab after acl', 'acl graft', 'hamstring graft', 'patellar tendon graft', 'ligamentisation', 'ligamentization', 'return to sport after acl', 'open chain exercise', 'closed chain exercise', 'tibial tunnel', 'femoral tunnel'],
      'kine-rehabskin', { mode: 'acl', week: 8, flex: 30, chain: 'open', skin: false }, CAMS,
      'The real knee bones with the graft in its tunnels. Move the week slider to see the graft heal and the rehab phase for that week, change the knee angle, and compare an open-chain with a closed-chain load by the arrow that pulls the shin forward. Press Play to run the weeks.',
      { tier: 'real', tierNote: BONES + 'The tunnels, graft and fixation are drawn to teach the idea; the weeks and the loads are typical teaching values.', controls: [
        slider('week', 'Weeks after surgery', 8, 0, 40, ' weeks', 'The time since the operation.'),
        slider('flex', 'Knee bend', 30, 0, 120, '°', 'How far the knee is bent.'),
        ch('chain', 'Exercise type', 'open', [['open', 'Open chain (foot free)'], ['closed', 'Closed chain (foot fixed)']], 'The pull on the shin is larger in open-chain work near straight.'),
        SKIN,
      ],
      predict: [
        { question: 'When is the graft usually at its weakest and most cellular?', options: ['About weeks 6 to 12', 'The day of surgery', 'After one year'], answer: 0, explain: 'The graft is remodelled with new vessels and cells in the first months, and is weakest at about 6 to 12 weeks, so loading must not be rushed.', setup: { week: 1 }, reveal: { week: 9 } },
        { question: 'Which exercise pulls the shin forward most, and so loads the graft most, near a straight knee?', options: ['Open chain, such as a leg extension against resistance', 'Closed chain, such as a squat', 'Both the same'], answer: 0, explain: 'With the foot free, the quadriceps pull the shin forward most near extension; in a squat the foot is fixed and the hamstrings and calf share the load.', setup: { chain: 'closed', flex: 20 }, reveal: { chain: 'open', flex: 20 } },
      ] },
      [ill('In an ACL reconstruction a graft (often hamstring or patellar tendon) is passed through tunnels in the tibia and femur and fixed at each end; the tunnels are placed where the original ligament attached.'),
        ill('The graft heals by revascularisation and remodelling (ligamentisation): it is weakest and most cellular at about 6 to 12 weeks and goes on maturing for a year or more, so rehab moves by phases and criteria and not only by the calendar.'),
        ill('Open-chain quadriceps work near full extension pulls the shin forward most; closed-chain work with the foot fixed gives a smaller forward pull and is used early; return to sport is usually after about nine months and when strength, hop tests and confidence meet the criteria.')]),
    patterns: ['\\bacl (reconstruction|rehab\\w*|graft|surgery|repair)\\b', '\\b(rehab\\w*|physio\\w*|exercise\\w*)\\b[^.]{0,30}\\bacl (reconstruction|surgery|repair)\\b', '\\bafter (an )?acl\\b', '\\bligamenti[sz]ation\\b', '\\b(hamstring|patellar tendon|bone-patellar tendon-bone|bptb) graft\\b', '\\b(open|closed)[- ]chain\\b'],
    avoid: [],
    notFor: ['\\bmri\\b', '\\bhop tests?\\b', '\\bmechanism\\b', '\\bgait\\b'],
  };
  acl.play!.presets = [{ when: '\\bclosed[- ]chain\\b|\\bsquat\\w*\\b|\\bleg press\\b', values: { chain: 'closed' } }, { when: '\\bopen[- ]chain\\b|\\bleg extension\\b', values: { chain: 'open' } }, { when: '\\bweek (\\d+)\\b', values: {} }];

  const non: Concept = {
    ...custom('rule-of-nines', 'The rule of nines: estimating the size of a burn, adult and child', TS,
      ['rule of nines', 'rule of 9', 'rule of nine', 'burn size', 'size of a burn', 'total body surface area', 'tbsa', 'percentage of burn', 'burn surface area', 'lund and browder'],
      'kine-rehabskin', { mode: 'burn', age: 'adult', view: 'front', head: false, trunkF: false, trunkB: false, armR: false, armL: false, legR: false, legL: false, peri: false }, CAMS,
      'A simple figure divided by the rule of nines. Switch between an adult and a child, choose the burnt regions and read the total body surface area. Turn the figure to the back. Press Play to add the regions one at a time.',
      { tier: 'simplified', tierNote: 'A simple drawn figure, not the atlas body. The percentages are the usual teaching values for the rule of nines, for an adult and for a child.', controls: [
        ch('age', 'Age', 'adult', [['adult', 'Adult'], ['child', 'Child']], 'A child has a larger head and shorter legs.'),
        ch('view', 'Seen from', 'front', [['front', 'Front'], ['back', 'Back']], 'Turn the figure round.'),
        toggle('head', 'Head and neck'), toggle('trunkF', 'Front of the trunk'), toggle('trunkB', 'Back of the trunk'), toggle('armR', 'Right arm'), toggle('armL', 'Left arm'), toggle('legR', 'Right leg'), toggle('legL', 'Left leg'), toggle('peri', 'Genitals and perineum'),
      ],
      predict: [
        { question: 'In an adult, what percentage of the body surface is the whole of one leg (front and back)?', options: ['18%', '9%', '36%'], answer: 0, explain: 'Each leg is 18% in an adult (9% for the front and 9% for the back); in a child it is about 14%.', setup: { age: 'adult', legR: false }, reveal: { age: 'adult', legR: true } },
        { question: 'Why is the rule changed for a child?', options: ['A child has a larger head and shorter legs for the body size', 'A child has more skin on the arms', 'It is not changed'], answer: 0, explain: 'The head is taken as 18% and each leg as 14% in a child, so the head does not under-count and the legs do not over-count.', setup: { age: 'adult', head: true }, reveal: { age: 'child', head: true } },
      ] },
      [ill('By the rule of nines an adult\'s head and neck are 9%, each arm 9%, the front of the trunk 18%, the back of the trunk 18%, each leg 18% and the genitals 1%, a total of 100%.'),
        ill('A child has a larger head and shorter legs, so the head is taken as 18% and each leg as 14%; the arms and trunk stay the same, and charts such as Lund and Browder adjust for age more finely.'),
        ill('Only partial-thickness and full-thickness burns are counted; plain redness is left out, and the patient\'s palm and fingers are about 1% of the body surface for small or patchy burns.')]),
    patterns: ['\\brule of (nines|9s?|nine)\\b', '\\b(tbsa|total body surface area)\\b', '\\b(size|extent|percentage|surface area) of (a |the )?burns?\\b', '\\bburn (size|extent|surface area)\\b', '\\blund (and|&) browder\\b'],
    avoid: [],
    notFor: ['\\bposition\\w*\\b', '\\bcontracture\\b', '\\bsplint\\w*\\b'],
  };

  const wnd: Concept = {
    ...custom('wound-healing-scars', 'Wound healing and scars: the phases and the scar types', TS,
      ['wound healing', 'phases of wound healing', 'stages of wound healing', 'inflammatory phase', 'proliferative phase', 'granulation tissue', 'first intention', 'second intention', 'primary intention', 'secondary intention', 'hypertrophic scar', 'keloid', 'keloid scar', 'scar formation', 'scarring', 'epithelialisation', 'skin layers'],
      'kine-rehabskin', { mode: 'wound', heal: 'first', phase: '1', scar: 'normal' }, CAMS,
      'A block of skin (drawn about ten times larger than life) with a cut. Choose a clean cut closed by first intention or an open wound healing by second intention, step through the four phases, and in the last phase compare a normal, a hypertrophic and a keloid scar. Press Play to go through the phases.',
      { tier: 'simplified', tierNote: 'A drawn block of skin, not the atlas. The phases and the times are the usual teaching values.', controls: [
        ch('heal', 'How it heals', 'first', [['first', 'First intention (edges brought together)'], ['second', 'Second intention (left open)']], 'A closed clean cut against an open wound.'),
        ch('phase', 'Phase', '1', [['0', 'Fresh wound'], ['1', 'Inflammation'], ['2', 'Proliferation'], ['3', 'Remodelling']], 'Play goes through the phases.'),
        ch('scar', 'Scar (remodelling phase)', 'normal', [['normal', 'Normal'], ['hyper', 'Hypertrophic'], ['keloid', 'Keloid']], 'The kind of scar.'),
      ],
      predict: [
        { question: 'Which phase of wound healing makes red, granular tissue and new capillaries?', options: ['Proliferation', 'Inflammation', 'Remodelling'], answer: 0, explain: 'In proliferation fibroblasts lay down collagen and capillaries grow in, making granulation tissue.', setup: { phase: '1' }, reveal: { phase: '2' } },
        { question: 'How does a keloid differ from a hypertrophic scar?', options: ['A keloid grows beyond the edges of the wound; a hypertrophic scar stays within it', 'A keloid is flat', 'There is no difference'], answer: 0, explain: 'Both are raised and firm, but a keloid extends beyond the original wound and does not settle by itself.', setup: { phase: '3', scar: 'hyper' }, reveal: { phase: '3', scar: 'keloid' } },
      ] },
      [ill('A wound heals in overlapping phases: haemostasis, inflammation (about the first four days), proliferation (about day 4 to week 3) and remodelling (from about week 3, up to two years).'),
        ill('A clean cut with its edges brought together heals by first intention with little scar; a wound left open heals by second intention, filling from the bottom with granulation tissue and contracting, and leaves a larger scar.'),
        ill('A hypertrophic scar is raised and red but stays within the wound edges and tends to settle; a keloid grows beyond the wound edges and does not settle by itself.')]),
    patterns: ['\\bwound (healing|repair|care)\\b', '\\b(phases|stages) of (wound )?healing\\b', '\\b(first|second|primary|secondary) intention\\b', '\\bgranulation tissue\\b', '\\b(hypertrophic|keloid)\\b', '\\bscar (formation|tissue|types?)\\b', '\\bepitheli[sz]ation\\b'],
    avoid: [],
    notFor: ['\\bpressure (injur\\w*|ulcer\\w*|sore\\w*)\\b', '\\bfracture\\b', '\\bbone\\b', '\\btendon\\b', '\\bligament\\b', '\\bmuscle\\b'],
  };

  const ulc: Concept = {
    ...custom('leg-ulcers-buerger', 'Venous and arterial leg ulcers, and Buerger\'s test', TS,
      ['venous ulcer', 'arterial ulcer', 'leg ulcer', 'leg ulcers', 'venous leg ulcer', 'ischaemic ulcer', 'ischemic ulcer', 'gaiter area', 'buerger', 'buerger test', 'buerger\'s test', 'buerger\'s angle', 'reactive hyperaemia', 'rubor on dependency', 'haemosiderin'],
      'kine-rehabskin', { mode: 'ulcer', ulcer: 'arterial', angle: 0, bang: 25, peak: 45, bones: false }, CAMS,
      'The real right leg with a venous or an arterial ulcer. Raise and lower the leg, or press Play to run Buerger\'s test: raise the leg, hold it, then let it hang, and watch the colour. Compare the two kinds of ulcer, and set the Buerger\'s angle.',
      { tier: 'real', tierNote: BONES + 'The ulcers and the colour changes are drawn to teach; the angles and times are typical teaching values.', controls: [
        ch('ulcer', 'Ulcer', 'arterial', [['arterial', 'Arterial'], ['venous', 'Venous']], 'Where it sits and what the leg does on raising and lowering.'),
        slider('angle', 'Leg angle', 0, -90, 60, '°', 'Above flat (positive) is raised; -90 is hanging down.'),
        slider('bang', "Buerger's angle (arterial)", 25, 10, 60, '°', 'The angle at which the foot goes pale: lower is worse.'),
        slider('peak', 'Raise to (Play)', 45, 20, 60, '°', 'How high Play lifts the leg.'),
        toggle('bones', 'Bones', 'Show the bones inside the leg.'),
      ],
      predict: [
        { question: 'Where is a venous ulcer most often found?', options: ['In the gaiter area, above the inner ankle bone', 'On the toe tips', 'Over the heel only'], answer: 0, explain: 'Venous ulcers sit in the gaiter area, most often on the inner side above the ankle, with brown staining round them.', setup: { ulcer: 'arterial' }, reveal: { ulcer: 'venous' } },
        { question: 'In Buerger\'s test, what does a foot that goes pale on raising and dusky red on hanging suggest?', options: ['Arterial insufficiency', 'A venous ulcer', 'A normal foot'], answer: 0, explain: 'Pallor on elevation and slow colour return with rubor on dependency point to poor arterial supply.', setup: { ulcer: 'arterial', angle: 0 }, reveal: { ulcer: 'arterial', angle: -90 } },
      ] },
      [ill('A venous ulcer is shallow with an irregular edge and a wet base in the gaiter area, with brown staining, swelling and present pulses; it aches and is eased by raising the leg.'),
        ill('An arterial ulcer is deep, punched out, dry and painful, at the toe tips, heel or over the outer ankle bone, in a cold, pale, hairless foot with weak or absent pulses; it is eased by hanging the foot down.'),
        ill('In Buerger\'s test the leg is raised to about 45 degrees for one to two minutes and the foot is watched for pallor (the Buerger\'s angle, lower meaning worse), then the legs hang: slow return of colour and then dusky red (rubor) point to arterial insufficiency.')]),
    patterns: ['\\b(venous|arterial|ischaemic|ischemic|leg) ulcers?\\b', '\\bbuerger\\W?s?\\b', '\\bgaiter (area|region)\\b', '\\bhaemosiderin\\b', '\\brubor\\b', '\\bulcers? (of|on|in) the (leg|foot|ankle)\\b'],
    avoid: [],
    notFor: ['\\bpressure (injur\\w*|ulcer\\w*|sore\\w*)\\b', '\\bankle[- ]brachial\\b', '\\bdiabetic foot\\b', '\\babi\\b', '\\bstomach\\b', '\\bpeptic\\b', '\\bcolitis\\b'],
  };
  ulc.play!.presets = [{ when: '\\bvenous\\b', values: { ulcer: 'venous' } }, { when: '\\barterial|ischaemic|ischemic|buerger\\b', values: { ulcer: 'arterial' } }];

  pack.concepts.push(acl, non, wnd, ulc);
  for (const c of [acl, non, wnd, ulc]) if (NOTES[c.id]) c.clinical = NOTES[c.id];
  // Buerger's test and the ulcer types come here; the ankle-brachial index keeps its own questions
  const abi = pack.concepts.find((c) => c.id === 'ankle-brachial-index');
  if (abi) abi.notFor = [...(abi.notFor ?? []), '\\bbuerger\\w*\\b', '\\b(venous|arterial) ulcers?\\b'];
  // the burn positioning and pressure injury concepts keep their own questions
  const bp = pack.concepts.find((c) => c.id === 'burn-positioning');
  if (bp) bp.notFor = [...(bp.notFor ?? []), '\\brule of (nines|9s?)\\b', '\\b(tbsa|total body surface area)\\b', '\\bburn (size|surface area)\\b'];
}
