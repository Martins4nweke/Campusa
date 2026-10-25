// Demo concept pack: "Stroke and the hemiplegic shoulder". All concepts use placeholder models and
// are labelled Illustrative. Sources are real works but MUST be confirmed by a reviewer (page
// locators, current edition) before any claim is raised above Illustrative.

import type { ConceptPack } from '../core/types';

// Suprascapular nerve (illustrative path): from above the suprascapular notch down over the supraspinatus.
const suprascapularNerve = JSON.stringify([
  [0.1, 0.045, -0.055],
  [0.09, 0.03, -0.06],
  [0.07, 0.015, -0.05],
  [0.04, 0.008, -0.035],
]);

const SHOULDER = { kind: 'procedural', key: 'shoulder-glb', params: { url: '/medvr/shoulder-r.glb' } } as const;

export const strokeShoulderPack: ConceptPack = {
  formatVersion: 1,
  id: 'stroke-shoulder',
  title: 'Stroke and the hemiplegic shoulder',
  version: '0.1.0',
  credits: [
    {
      text: 'Shoulder model derived from Z-Anatomy (Gauthier Kervyn, Marcin Zielinski), based on BodyParts3D. Modified for MedVR.',
      licence: 'CC BY-SA 4.0',
      url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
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
      theme: 'Kinesiology',
      triggers: ['glenohumeral joint', 'rotator cuff', 'supraspinatus', 'shoulder abduction', 'normal shoulder'],
      status: 'illustrative',
      camera: { position: [-0.36, 0.0, 0.42], target: [0.0, -0.11, 0] },
      layers: {
        anatomy: { assets: [SHOULDER], highlights: ['glenoid-labrum'], caption: 'Right shoulder: scapula, clavicle, humerus, deltoid and rotator cuff' },
        physiology: {
          assets: [{ kind: 'procedural', key: 'nerve-pulse', params: { path: suprascapularNerve, name: 'suprascapular-nerve' } }],
          caption: 'Suprascapular nerve drives supraspinatus during abduction (press Play; glenohumeral movement only, scapular rotation not shown)',
        },
        biochemistry: { assets: [{ kind: 'procedural', key: 'atp-cycle' }], caption: 'Muscle contraction is powered by ATP' },
        physiotherapy: {
          caption: 'Weight of the arm is balanced by rotator cuff and deltoid tone',
          overlays: [
            { id: 'arm-weight', kind: 'force', label: 'Weight of arm', origin: [-0.05, -0.07, 0.035], direction: [0, -1, 0], magnitude: 34, color: '#dc2626' },
            { id: 'cuff-support', kind: 'force', label: 'Rotator cuff support', origin: [-0.13, -0.075, 0.035], direction: [1, 0.55, 0], magnitude: 34, color: '#16a34a' },
          ],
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
      theme: 'Neurological physiotherapy',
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
      theme: 'Neurological physiotherapy',
      triggers: ['subluxation', 'hemiplegic shoulder', 'shoulder after stroke', 'sling', 'arm support'],
      status: 'illustrative',
      camera: { position: [-0.5, -0.17, 0.6], target: [0.0, -0.2, 0] },
      layers: {
        anatomy: { assets: [SHOULDER], highlights: ['glenohumeral-capsule'], caption: 'Switch on Medicine to show the flaccid, subluxed shoulder' },
        physiology: {
          assets: [{ kind: 'procedural', key: 'nerve-pulse', params: { path: suprascapularNerve, name: 'suprascapular-nerve', silencedByPathology: true } }],
          caption: 'After an upper motor neuron lesion, voluntary drive to the cuff is lost (flaccid stage)',
        },
        medicine: { assets: [{ kind: 'procedural', key: 'subluxation-gap' }], caption: 'Inferior subluxation: a gap opens below the acromion' },
        physiotherapy: {
          caption: 'Gravity is no longer opposed by the cuff; external support is needed',
          overlays: [
            { id: 'arm-weight', kind: 'force', label: 'Weight of arm', origin: [-0.05, -0.07, 0.035], direction: [0, -1, 0], magnitude: 34, color: '#dc2626' },
            { id: 'cuff-support', kind: 'force', label: 'Rotator cuff support', origin: [-0.13, -0.075, 0.035], direction: [1, 0.55, 0], magnitude: 34, color: '#16a34a', when: 'normal' },
            { id: 'lost-support', kind: 'marker', label: 'Cuff support lost', origin: [-0.005, 0.028, 0.03], direction: [0, 1, 0], color: '#9b5de5', when: 'pathology' },
            { id: 'external-support', kind: 'force', label: 'Arm support (armrest or sling)', origin: [-0.035, -0.47, 0.045], direction: [0, 1, 0], magnitude: 34, color: '#16a34a', when: 'pathology' },
          ],
        },
      },
      claims: [
        { id: 'c1', layer: 'medicine', text: 'Inferior glenohumeral subluxation is common after stroke, especially in the flaccid stage.', sourceIds: ['paci2005'], status: 'illustrative' },
        { id: 'c2', layer: 'physiology', text: 'Loss of supraspinatus and deltoid activity removes the main dynamic support of the humeral head.', sourceIds: ['paci2005', 'moore-coa'], status: 'illustrative' },
        { id: 'c3', layer: 'physiotherapy', text: 'Positioning and supporting the arm aims to reduce the downward pull of gravity on the joint.', sourceIds: ['paci2005'], status: 'illustrative' },
      ],
    },
  ],
};
