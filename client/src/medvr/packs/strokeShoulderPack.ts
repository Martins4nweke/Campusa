// Demo concept pack: "Stroke and the hemiplegic shoulder". All concepts use placeholder models and
// are labelled Illustrative. Sources are real works but MUST be confirmed by a reviewer (page
// locators, current edition) before any claim is raised above Illustrative.

import type { ConceptPack, OverlaySpec, Vec3 } from '../core/types';

// Suprascapular nerve (illustrative path): from above the suprascapular notch down over the supraspinatus.
const suprascapularNerve = JSON.stringify([
  [0.1, 0.045, -0.055],
  [0.09, 0.03, -0.06],
  [0.07, 0.015, -0.05],
  [0.04, 0.008, -0.035],
]);

const SHOULDER = { kind: 'procedural', key: 'shoulder-glb', params: { url: '/medvr/shoulder-r.glb' } } as const;

// Arrow story for the shoulder. Red = load (weight of the arm). Green = what holds the humeral head up and in.
// Dashed and faded = that support is missing. Thick purple = where the head moves.
// mode 'normal' / 'hemiplegic' draws one state; 'switch' follows the Medicine layer. dx shifts everything sideways.
function shoulderArrows(mode: 'normal' | 'hemiplegic' | 'switch', dx = 0, idPrefix = '', mirror = false): OverlaySpec[] {
  const m = mirror ? -1 : 1; // mirror image: x positions and x directions flip
  const at = (x: number, y: number, z: number): Vec3 => [dx + m * x, y, z];
  const dirx = (d: Vec3): Vec3 => [m * d[0], d[1], d[2]];
  const normalWhen = mode === 'switch' ? 'normal' : 'always';
  const lostWhen = mode === 'switch' ? 'pathology' : 'always';
  const showNormal = mode !== 'hemiplegic';
  const showLost = mode !== 'normal';
  // Every arrow sits just outside the bone and muscle (front view), so the anatomy stays visible.
  const support = [
    { key: 'cuff', o: at(-0.115, 0.0, 0.03), d: [1, 0, 0] as Vec3, len: 0.04, on: 'Cuff presses head into glenoid', off: 'No cuff support' },
    { key: 'supra', o: at(-0.06, 0.066, 0.0), d: [1, 0, 0] as Vec3, len: 0.045, on: 'Supraspinatus holds head up', off: 'No supraspinatus pull' },
    { key: 'deltoid', o: at(-0.1, -0.13, 0.02), d: [0, 1, 0] as Vec3, len: 0.055, on: 'Deltoid tone', off: 'No deltoid tone' },
  ];
  const out: OverlaySpec[] = [
    { id: `${idPrefix}arm-weight`, kind: 'force', label: 'Weight of arm', origin: at(-0.088, -0.16, 0.03), direction: [0, -1, 0], magnitude: 34, color: '#dc2626' },
  ];
  for (const a of support) {
    if (showNormal) out.push({ id: `${idPrefix}${a.key}`, kind: 'force', label: a.on, origin: a.o, direction: dirx(a.d), length: a.len, color: '#16a34a', when: normalWhen });
    if (showLost) out.push({ id: `${idPrefix}${a.key}-lost`, kind: 'force', label: a.off, origin: a.o, direction: dirx(a.d), length: a.len, color: '#94a3b8', ghost: true, when: lostWhen });
  }
  if (showLost) {
    out.push(
      { id: `${idPrefix}head-slides`, kind: 'movement', label: 'Head slides down', origin: at(-0.078, 0.012, 0.04), direction: [0, -1, 0], length: 0.04, color: '#9b5de5', when: lostWhen },
      { id: `${idPrefix}arm-support`, kind: 'force', label: 'Arm support (armrest or sling)', origin: at(-0.038, -0.46, 0.04), direction: [0, 1, 0], magnitude: 34, color: '#16a34a', when: lostWhen },
    );
  }
  return out;
}

export const strokeShoulderPack: ConceptPack = {
  formatVersion: 1,
  id: 'stroke-shoulder',
  title: 'Stroke and the hemiplegic shoulder',
  version: '0.1.0',
  credits: [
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
  ],
  sources: [
    {
      id: 'paci2005',
      citation: 'Paci, M., Nannetti, L., & Rinaldi, L. A. (2005). Glenohumeral subluxation in hemiplegia: An overview. Journal of Rehabilitation Research and Development, 42(4), 557–568.',
      locator: 'To confirm',
    },
    {
      id: 'powers2019',
      citation: 'Powers, W. J., et al. (2019). Guidelines for the early management of patients with acute ischemic stroke: 2019 update to the 2018 guidelines. Stroke, 50(12), e344–e418.',
      locator: 'To confirm',
    },
    {
      id: 'lipton1999',
      citation: 'Lipton, P. (1999). Ischemic cell death in brain neurons. Physiological Reviews, 79(4), 1431–1568.',
      locator: 'To confirm',
    },
    {
      id: 'winter2009',
      citation: 'Winter, D. A. (2009). Biomechanics and motor control of human movement (4th ed.). Wiley.',
      locator: 'Anthropometric tables; to confirm',
    },
    {
      id: 'moore-coa',
      citation: 'Moore, K. L., Dalley, A. F., & Agur, A. M. R. Clinically oriented anatomy. Wolters Kluwer (edition to confirm).',
      locator: 'Upper limb chapter; to confirm',
    },
  ],
  concepts: [
    {
      id: 'shoulder-normal',
      title: 'Normal shoulder: stability and abduction',
      theme: 'Kinesiology · Shoulder complex',
      triggers: ['glenohumeral joint', 'rotator cuff', 'supraspinatus', 'shoulder abduction', 'normal shoulder'],
      status: 'illustrative',
      camera: { position: [0.0, -0.14, 0.66], target: [0.0, -0.15, 0] },
      layers: {
        anatomy: { assets: [SHOULDER], highlights: ['glenoid-labrum'], caption: 'Right shoulder: scapula, clavicle, humerus, deltoid and rotator cuff' },
        physiology: {
          assets: [{ kind: 'procedural', key: 'nerve-pulse', params: { path: suprascapularNerve, name: 'suprascapular-nerve' } }],
          caption: 'Suprascapular nerve drives supraspinatus during abduction (press Play; glenohumeral movement only, scapular rotation not shown)',
        },
        biochemistry: { assets: [{ kind: 'procedural', key: 'atp-cycle' }], caption: 'Muscle contraction is powered by ATP' },
        physiotherapy: {
          caption: 'Green holds the head up and in; red is the weight of the arm pulling down. Balanced, so the head stays centred.',
          overlays: shoulderArrows('normal'),
        },
      },
      claims: [
        { id: 'c1', layer: 'anatomy', text: 'The glenoid fossa is shallow, so glenohumeral stability depends heavily on the rotator cuff and capsule.', sourceIds: ['moore-coa'], status: 'illustrative' },
        { id: 'c2', layer: 'physiology', text: 'Supraspinatus, supplied by the suprascapular nerve, initiates abduction and holds the humeral head in the glenoid.', sourceIds: ['moore-coa'], status: 'illustrative' },
        { id: 'c3', layer: 'physiotherapy', text: 'The whole upper limb is roughly 5% of body mass, about 34 N for a 70 kg adult.', sourceIds: ['winter2009'], status: 'illustrative' },
      ],
    },
    {
      id: 'mca-stroke',
      title: 'Middle cerebral artery ischaemic stroke',
      theme: 'Neurology · Stroke and the hemiplegic shoulder',
      triggers: ['middle cerebral artery', 'mca', 'ischaemic stroke', 'ischemic stroke', 'stroke', 'penumbra'],
      status: 'illustrative',
      camera: { position: [-0.3, 0.08, 0.16], target: [-0.02, 0, 0] },
      layers: {
        anatomy: { assets: [{ kind: 'procedural', key: 'brain' }], highlights: ['mca'], caption: 'Cerebral hemispheres and the left middle cerebral artery' },
        physiology: { assets: [{ kind: 'procedural', key: 'blood-flow' }], caption: 'Blood flow along the MCA (press Play)' },
        biochemistry: { assets: [{ kind: 'procedural', key: 'atp-cycle' }], caption: 'Switch on Medicine to see energy failure: ATP production falls' },
        medicine: { assets: [{ kind: 'procedural', key: 'mca-territory' }], caption: 'Thrombus in the MCA; ischaemic core (dark) and penumbra (light)' },
      },
      claims: [
        { id: 'c1', layer: 'anatomy', text: 'The MCA supplies much of the lateral cerebral hemisphere, including motor areas for the face and upper limb.', sourceIds: ['moore-coa'], status: 'illustrative' },
        { id: 'c2', layer: 'medicine', text: 'Occlusion produces an ischaemic core surrounded by a potentially salvageable penumbra.', sourceIds: ['powers2019'], status: 'illustrative' },
        { id: 'c3', layer: 'biochemistry', text: 'Loss of blood flow causes rapid ATP depletion and failure of ion pumps in neurons.', sourceIds: ['lipton1999'], status: 'illustrative' },
      ],
    },
    {
      id: 'hemiplegic-shoulder',
      title: 'Hemiplegic shoulder subluxation',
      theme: 'Neurology · Stroke and the hemiplegic shoulder',
      triggers: ['subluxation', 'hemiplegic shoulder', 'shoulder after stroke', 'sling', 'arm support'],
      status: 'illustrative',
      camera: { position: [0.0, -0.17, 0.72], target: [0.0, -0.18, 0] },
      layers: {
        anatomy: { assets: [SHOULDER], highlights: ['glenohumeral-capsule'], caption: 'Switch on Medicine to show the flaccid, subluxed shoulder' },
        physiology: {
          assets: [{ kind: 'procedural', key: 'nerve-pulse', params: { path: suprascapularNerve, name: 'suprascapular-nerve', silencedByPathology: true } }],
          caption: 'After an upper motor neuron lesion, voluntary drive to the cuff is lost (flaccid stage)',
        },
        medicine: { assets: [{ kind: 'procedural', key: 'subluxation-gap' }], caption: 'Inferior subluxation: a gap opens below the acromion' },
        physiotherapy: {
          caption: 'Medicine off: the normal supports (green). Medicine on: the supports are lost (dashed), the weight wins and the head slides down; external arm support takes over.',
          overlays: shoulderArrows('switch'),
        },
      },
      claims: [
        { id: 'c1', layer: 'medicine', text: 'Inferior glenohumeral subluxation is common after stroke, especially in the flaccid stage.', sourceIds: ['paci2005'], status: 'illustrative' },
        { id: 'c2', layer: 'physiology', text: 'Loss of supraspinatus and deltoid activity removes the main dynamic support of the humeral head.', sourceIds: ['paci2005', 'moore-coa'], status: 'illustrative' },
        { id: 'c3', layer: 'physiotherapy', text: 'Positioning and supporting the arm aims to reduce the downward pull of gravity on the joint.', sourceIds: ['paci2005'], status: 'illustrative' },
      ],
    },
    {
      id: 'shoulder-compare',
      title: 'Compare: normal vs hemiplegic shoulder',
      theme: 'Neurology · Stroke and the hemiplegic shoulder',
      triggers: ['compare', 'side by side', 'normal and hemiplegic', 'normal versus hemiplegic', 'normal vs hemiplegic', 'difference between'],
      compares: ['shoulder-normal', 'hemiplegic-shoulder'],
      status: 'illustrative',
      camera: { position: [0.0, -0.13, 1.0], target: [0.0, -0.15, 0] },
      defaultLayers: { physiotherapy: true },
      layers: {
        anatomy: {
          assets: [
            { kind: 'procedural', key: 'shoulder-glb', params: { url: '/medvr/shoulder-r.glb', offsetX: 0.2, state: 'normal', mirror: true } },
            { kind: 'procedural', key: 'shoulder-glb', params: { url: '/medvr/shoulder-r.glb', offsetX: -0.2, state: 'hemiplegic' } },
          ],
          caption: 'Left: after stroke, flaccid. Right: normal, shown as a mirror image so both are labelled from the outside.',
        },
        physiology: {
          caption: 'Movement: the normal arm lifts into abduction; the flaccid arm after stroke can barely move (glenohumeral movement only).',
        },
        physiotherapy: {
          caption: 'Same weight of arm on both. Normal: green supports hold the head. After stroke: supports lost (dashed), head slides down, arm needs external support.',
          overlays: [
            { id: 'title-normal', kind: 'marker', label: 'Normal', origin: [0.17, 0.1, 0], direction: [0, 1, 0], color: '#16a34a' },
            { id: 'title-hemi', kind: 'marker', label: 'After stroke (flaccid)', origin: [-0.17, 0.1, 0], direction: [0, 1, 0], color: '#9b5de5' },
            ...shoulderArrows('normal', 0.2, 'n-', true),
            ...shoulderArrows('hemiplegic', -0.2, 'h-'),
          ],
        },
      },
      claims: [
        { id: 'c1', layer: 'physiotherapy', text: 'In the normal shoulder, rotator cuff and deltoid activity hold the humeral head in the glenoid against the weight of the arm.', sourceIds: ['moore-coa', 'paci2005'], status: 'illustrative' },
        { id: 'c2', layer: 'physiotherapy', text: 'In the flaccid hemiplegic shoulder this muscular support is lost, so the weight of the arm draws the head inferiorly.', sourceIds: ['paci2005'], status: 'illustrative' },
        { id: 'c3', layer: 'physiology', text: 'In the flaccid stage after stroke, voluntary drive to the shoulder muscles is lost, so active abduction is absent or minimal.', sourceIds: ['paci2005'], status: 'illustrative' },
      ],
    },
  ],
};
