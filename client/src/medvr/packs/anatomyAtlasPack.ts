// Anatomy atlas pack (Stage 1): the upper limb, lower limb and spine of the whole-body atlas, built from
// Z-Anatomy (tools/medvr/za_atlas.py). Structure names follow the source model (Terminologia Anatomica);
// the nerve and blood supply table is in core/atlasFacts.ts. All Illustrative until reviewed.

import type { AtlasSpec, Concept, ConceptPack } from '../core/types';

const BASE = '/medvr/atlas/v10'; // v10 (27 Oct 2026): skin nerve map, ISNCSCI key sensory points; v9 (27 Oct 2026): skin outline and dermatomes; v8 (27 Oct 2026): bony landmarks, female pelvis completed; v7 (27 Oct 2026): nerves added (drawn from anatomical facts, checked against Last's text); v2 before // new folder for each model update, so phones fetch it once
const BRAIN_BASE = '/medvr/atlas/v4';
const THORAX_BASE = '/medvr/atlas/v10';
const ABDOMEN_BASE = '/medvr/atlas/v10';
const PELVIS_BASE = '/medvr/atlas/v10'; // pelvis (first exported in v7); bladder, urethra and rectum from BodyParts3D // abdomen (first exported in v7); kidneys and ureters from BodyParts3D // thorax (first exported in v5): chest wall, heart, lungs, great vessels
const HEAD_BASE = '/medvr/atlas/v11'; // head and neck v11: inner ear (NIH 3D, CC BY); head and neck v6: lingual artery redrawn from Last's description, not its figures (loop along the greater horn); v5: with the eyeball's outer coat (sclera, cornea) for eye movements
// brain v4: as v3 (pituitary, pineal, hypothalamus, vertebral arteries, lobes) without the inner-ear cochlear nerve solid (non-commercial source)

const ALL_BODY_SYSTEMS: AtlasSpec['systems'] = ['bone', 'muscle', 'ligament', 'nerve', 'artery', 'vein']; // fascia off: it covers everything

function atlasConcept(id: string, title: string, region: string, triggers: string[], camera: Concept['camera'], caption: string, atlas: Partial<AtlasSpec> = {}): Concept {
  const base = atlas.base ?? BASE;
  return {
    id,
    title,
    theme: 'Anatomy atlas',
    triggers,
    status: 'illustrative',
    camera,
    atlas: { region, base, systems: ALL_BODY_SYSTEMS, limbControls: true, skin: base !== BRAIN_BASE, ...atlas },
    layers: {
      anatomy: { assets: [{ kind: 'procedural', key: 'atlas', params: { region, base } }], caption },
    },
    claims: [
      { id: 'c1', layer: 'anatomy', text: 'Structures, names and positions follow the Z-Anatomy model (from BodyParts3D, a single adult reference body); sizes are typical, not one patient.', sourceIds: ['z-anatomy', 'bodyparts3d'], status: 'illustrative' },
      { id: 'c2', layer: 'anatomy', text: 'Nerve and blood supply of each muscle as in standard anatomy texts, checked against Last\'s Anatomy; spinal roots give the full range, with the main segments (Last\'s) in brackets; roots vary between sources and people.', sourceIds: ['lasts', 'moore-coa'], status: 'illustrative' },
      { id: 'c3', layer: 'anatomy', text: 'Dermatomes are approximate: placed on a skin outline made from this body, after the ISNCSCI key sensory points and the usual dermatome areas. Neighbouring dermatomes overlap and their borders vary between people and between published maps.', sourceIds: ['isncsci', 'lasts'], status: 'illustrative' },
    ],
  };
}

export const anatomyAtlasPack: ConceptPack = {
  formatVersion: 1,
  id: 'anatomy-atlas',
  title: 'Anatomy atlas',
  version: '0.1.0',
  credits: [
    {
      text: 'Uterus and ovaries: Human Reference Atlas 3D Reference Object Library (HRA), from the Visible Human Dataset (National Library of Medicine), NIH 3D 3DPX-020996, 3DPX-020980 and 3DPX-020979. Modified for Ossevia: placed in the atlas pelvis, simplified, recoloured',
      licence: 'CC BY 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    },
    {
      text: 'Inner ear: "Cochlea and vestibular system" (NIH 3D 3DPX-002432, by nevitdilmen, made from MRI data). Modified for Ossevia: cut into cochlea, vestibule, semicircular canals, common crus and internal acoustic meatus, placed in the temporal bone, mirrored for the other side, simplified, recoloured',
      licence: 'CC BY 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    },
    {
      text: 'Z-Anatomy, the libre 3D atlas of anatomy (Gauthier Kervyn, Marcin Zielinski and contributors). Modified for Ossevia: parts selected, simplified, recoloured and compressed',
      licence: 'CC BY-SA 4.0',
      url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
      licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    },
    {
      text: 'BodyParts3D, Copyright © The Database Center for Life Science',
      licence: 'CC BY-SA 2.1 Japan',
      url: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
      licenceUrl: 'https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en',
    },
    {
      text: 'Brain surfaces adapted (via Z-Anatomy) from Brainder brain meshes, Anderson M. Winkler',
      licence: 'CC BY-SA 3.0',
      url: 'https://brainder.org',
      licenceUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    },
    {
      text: 'Cranial nerves adapted (via Z-Anatomy) from "Cranial Nerves and Foramina", University of Dundee, CAHID',
      licence: 'CC BY 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    },
  ],
  sources: [
    { id: 'z-anatomy', citation: 'Kervyn, G., & Zielinski, M. Z-Anatomy: Models of human anatomy (CC BY-SA 4.0).', url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy' },
    { id: 'bodyparts3d', citation: 'BodyParts3D, Database Center for Life Science (DBCLS), Japan (CC BY-SA 2.1 JP).', url: 'https://lifesciencedb.jp/bp3d/' },
    {
      id: 'isncsci',
      citation: 'American Spinal Injury Association. International Standards for Neurological Classification of Spinal Cord Injury (ISNCSCI), revised 2019.',
      locator: 'Key sensory points for each dermatome (used to place the dermatome map)',
    },
    {
      id: 'lasts',
      citation: "McMinn, R. M. H. (Ed.). Last's anatomy: Regional and applied (9th ed.). Churchill Livingstone, 1994.",
      locator: 'Nerve supply of each muscle; main spinal segments; courses of the phrenic nerve and of the lingual and superior thyroid arteries (benchmark, October 2026)',
    },
    {
      id: 'moore-coa',
      citation: 'Moore, K. L., Dalley, A. F., & Agur, A. M. R. Clinically oriented anatomy. Wolters Kluwer (edition to confirm).',
      locator: 'Muscle tables of the upper limb, lower limb and back; to confirm',
    },
  ],
  concepts: [
    atlasConcept(
      'atlas-upper-limb',
      'Atlas: upper limb',
      'upper-limb',
      ['anatomy of the upper limb', 'upper limb anatomy', 'brachial plexus', 'muscles of the arm', 'muscles of the forearm', 'muscles of the hand'],
      { position: [-0.17, 1.08, 1.45], target: [-0.17, 1.08, 0] },
      'Upper limb (right; Both sides adds the left). Tap any structure to name it.',
    ),
    atlasConcept(
      'atlas-lower-limb',
      'Atlas: lower limb',
      'lower-limb',
      ['anatomy of the lower limb', 'lower limb anatomy', 'lumbosacral plexus', 'muscles of the thigh', 'muscles of the leg', 'muscles of the foot', 'gluteal muscles'],
      { position: [-0.08, 0.5, 1.75], target: [-0.08, 0.5, 0] },
      'Lower limb (right; Both sides adds the left). Tap any structure to name it.',
    ),
    atlasConcept(
      'atlas-spine',
      'Atlas: spine and back',
      'spine',
      ['anatomy of the spine', 'vertebral column', 'back muscles', 'muscles of the back', 'spinal cord', 'intervertebral disc'],
      { position: [0, 1.19, -1.3], target: [0, 1.19, 0.03] },
      'Vertebral column and back, seen from behind. Tap any structure to name it.',
    ),
    atlasConcept(
      'atlas-head-neck',
      'Atlas: head and neck',
      'head-neck',
      ['anatomy of the head and neck', 'head and neck anatomy', 'muscles of the face', 'muscles of facial expression', 'muscles of mastication', 'neck muscles', 'skull', 'temporomandibular joint', 'facial nerve branches', 'carotid'],
      { position: [-0.32, 1.58, 0.42], target: [0, 1.56, 0.02] },
      'Head and neck, both sides. Courses marked "added by Ossevia" (facial nerve branches, phrenic nerve, lingual and superior thyroid arteries) are drawn from landmarks in the model and were checked by an anatomy reviewer (October 2026).',
      { base: HEAD_BASE, limbControls: false },
    ),
    atlasConcept(
      'atlas-thorax',
      'Atlas: thorax',
      'thorax',
      ['anatomy of the thorax', 'thorax anatomy', 'thoracic cage', 'chest wall', 'heart and lungs', 'anatomy of the heart', 'anatomy of the lungs', 'muscles of respiration', 'mediastinum'],
      { position: [-0.3, 1.24, 0.95], target: [0, 1.24, 0.0] },
      'Thorax, both sides: chest wall, diaphragm, heart, lungs and the great vessels. Switch Muscles and Bones off to see inside; the thoracic course of the phrenic nerve is drawn by Ossevia and was checked by an anatomy reviewer.',
      {
        base: THORAX_BASE,
        limbControls: false,
        organs: true,
        systems: ['bone', 'muscle', 'organ', 'nerve', 'artery', 'vein'],
        legend: [
          ['#9e332e', 'Heart'],
          ['#e0a8a8', 'Lungs'],
          ['#dbd1b3', 'Trachea and bronchi'],
          ['#cc8c7a', 'Oesophagus'],
        ],
      },
    ),
    atlasConcept(
      'atlas-abdomen',
      'Atlas: abdomen',
      'abdomen',
      ['anatomy of the abdomen', 'abdomen anatomy', 'abdominal wall', 'abdominal viscera', 'abdominal organs', 'gastrointestinal tract', 'posterior abdominal wall'],
      { position: [-0.3, 1.07, 0.95], target: [0, 1.07, 0.0] },
      'Abdomen, both sides: abdominal walls, the gut, liver (by segment), pancreas, spleen, kidneys and ureters, the aorta and its branches, the portal system and the lumbar plexus. Kidneys and ureters are from BodyParts3D.',
      {
        base: ABDOMEN_BASE,
        limbControls: false,
        organs: true,
        systems: ['bone', 'muscle', 'organ', 'nerve', 'artery', 'vein'],
        legend: [
          ['#80332a', 'Liver and gallbladder'],
          ['#9e4d3d', 'Kidneys and ureters'],
          ['#732e47', 'Spleen'],
          ['#e6c78c', 'Pancreas'],
          ['#cc8c7a', 'Stomach and intestines'],
        ],
      },
    ),
    atlasConcept(
      'atlas-pelvis',
      'Atlas: pelvis and perineum',
      'pelvis',
      ['anatomy of the pelvis', 'pelvis anatomy', 'pelvic floor', 'pelvic organs', 'perineum', 'bony pelvis', 'pelvic girdle'],
      { position: [-0.3, 0.86, 0.72], target: [0, 0.87, 0.0] },
      "Pelvis and perineum of a male body (the source model has no female organs): bony pelvis and ligaments, pelvic walls and floor, bladder, urethra and rectum (from BodyParts3D), prostate and genital organs, iliac vessels, pudendal and obturator nerves.",
      {
        base: PELVIS_BASE,
        limbControls: false,
        organs: true,
        systems: ['bone', 'muscle', 'organ', 'nerve', 'artery', 'vein'],
        legend: [
          ['#dbbd66', 'Bladder and urethra'],
          ['#c78594', 'Prostate and genital organs'],
          ['#cc8c7a', 'Rectum and sigmoid colon'],
        ],
      },
    ),
    atlasConcept(
      'atlas-pelvis-female',
      'Atlas: female pelvis',
      'pelvis-female',
      ['female pelvis', 'female pelvic organs', 'female reproductive organs', 'uterus', 'ovaries', 'ovary', 'uterine tubes', 'fallopian tubes', 'womens health', 'pelvic floor female'],
      { position: [-0.3, 0.88, 0.62], target: [0, 0.88, 0.0] },
      'Female pelvic organs from the Human Reference Atlas (Visible Human female, CC BY 4.0): uterus by region and ovaries, placed in the pelvis of the atlas body (whose bones are male, so the pelvis is narrower than a female one). Uterine tubes are drawn by Ossevia (illustrative).',
      {
        base: PELVIS_BASE,
        limbControls: false,
        organs: true,
        systems: ['bone', 'muscle', 'organ', 'nerve', 'artery', 'vein'],
        legend: [
          ['#cc808c', 'Uterus, uterine tubes and ovaries'],
          ['#dbbd66', 'Bladder'],
          ['#cc8c7a', 'Rectum and sigmoid colon'],
        ],
      },
    ),
    atlasConcept(
      'atlas-brain',
      'Atlas: brain',
      'brain',
      ['anatomy of the brain', 'brain anatomy', 'neuroanatomy', 'lobes of the brain', 'circle of willis', 'internal capsule', 'basal ganglia', 'cranial nerves'],
      { position: [-0.3, 1.64, 0.0], target: [0, 1.62, -0.01] },
      'Brain, seen from the right. Switch the cortex off to see the deep structures; tap any structure to name it.',
      {
        base: BRAIN_BASE,
        systems: ['muscle', 'bone', 'ligament', 'nerve', 'artery'],
        limbControls: false,
        systemLabels: { muscle: 'Cerebral cortex', bone: 'Brainstem & cerebellum', ligament: 'Deep structures', fascia: 'Ventricles & meninges', nerve: 'Cranial nerves', artery: 'Arteries', vein: 'Venous sinuses' },
        legend: [
          ['#deb8b3', 'Cerebral cortex'],
          ['#b899d6', 'Deep structures (basal nuclei, thalamus, hypothalamus, pituitary...)'],
          ['#f5f2e6', 'Internal capsule (added by Ossevia)'],
          ['#e0c799', 'Brainstem and cerebellum'],
          ['#73bfeb', 'Ventricles (CSF) and meninges'],
          ['#f2cf40', 'Cranial nerves'],
          ['#d91f1f', 'Arteries'],
          ['#3359cc', 'Venous sinuses'],
        ],
      },
    ),
  ],
};
