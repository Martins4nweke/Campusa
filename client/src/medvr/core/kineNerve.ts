// Nerves and neurodynamics (stage 65) on the atlas skeleton, with the Z-Anatomy nerve paths (atlas paths.json: brachial
// plexus, median, ulnar, radial, musculocutaneous, axillary, sciatic, tibial, common fibular, femoral nerves) carried by
// the bones: each point of a path moves with the bone it is nearest, blended between two bones near a joint, so a nerve
// bed lengthens or shortens as the joints move. Lengths are measured on the posed paths.
//   mode 'paths'    the chosen nerve on the skeleton: its roots, what it supplies and where it is commonly trapped.
//   mode 'ultt'     upper limb neurodynamic tests 1, 2a, 2b and 3, step by step, lying on the back; neck side bending
//                   away as structural differentiation. The nerve bed length change is measured.
//   mode 'slr'      straight leg raise (lying) and slump (sitting), with ankle dorsiflexion and neck flexion; the sciatic
//                   and tibial nerve bed and the spinal canal (C1 to the sacrum, through each vertebra's canal) measured.
//   mode 'spurling' Spurling's test: neck extension, side bending and rotation to the painful side with pressure down; the
//                   C5-C6 foramen depth on each side measured (the C5 body edge to the C5-C6 facet joint, facets.json).
//   mode 'derm'     dermatomes (Z-Anatomy skin areas), the key muscle (Z-Anatomy muscle) and the reflex for C5 to T1 and
//                   L2 to S1, and where each root leaves the spine.
//   mode 'carpal'   the carpal tunnel: the median nerve under the flexor retinaculum (Z-Anatomy); Phalen's, reverse
//                   Phalen's, Tinel's and carpal compression; canal pressure by wrist angle (Gelberman et al. 1981).
//   mode 'entrap'   other entrapments: cubital tunnel (elbow flexion), thoracic outlet (arm raised and turned out) and
//                   piriformis (the FAIR position), each measured on the model.
// What the rig cannot pose is said on screen: shoulder girdle depression, the clavicle and scapula, forearm turning, fingers.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, spread, zeroArm, zeroLeg, type BodyBases, type Level, type Rig } from './kineBody';
import { V, V3, forceArrow, tag } from './kineJointParts';
import { nameTag, pointMark } from './kineMarks';

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const LV: Level[] = ['L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];

// the nerves of the right limbs (the atlas paths are for the right side), their roots, supply and common trap sites
export const NERVES: Record<string, { name: string; region: 'upper-limb' | 'lower-limb'; paths: string[]; roots: string; motor: string; sensory: string; site: string; at: 'wrist' | 'elbow' | 'arm' | 'shoulder' | 'hip' | 'knee' | 'ankle' }> = {
  median: { name: 'Median nerve', region: 'upper-limb', paths: ['Median nerve'], roots: 'C6 to T1 (lateral and medial cords)', motor: 'Most forearm flexors and pronators; the thenar muscles (abductor pollicis brevis) and the lateral two lumbricals', sensory: 'The palm side of the thumb, index, middle and half the ring finger', site: 'The carpal tunnel at the wrist (carpal tunnel syndrome)', at: 'wrist' },
  ulnar: { name: 'Ulnar nerve', region: 'upper-limb', paths: ['Ulnar nerve'], roots: 'C8 and T1 (medial cord)', motor: 'Flexor carpi ulnaris, half of flexor digitorum profundus, most small hand muscles (interossei, abductor digiti minimi)', sensory: 'The little finger and half the ring finger', site: 'The cubital tunnel behind the medial epicondyle at the elbow', at: 'elbow' },
  radial: { name: 'Radial nerve', region: 'upper-limb', paths: ['Radial nerve', 'Superficial branch of radial nerve', 'Deep branch of radial nerve'], roots: 'C5 to T1 (posterior cord)', motor: 'Triceps, brachioradialis, the wrist and finger extensors', sensory: 'The back of the hand on the thumb side', site: 'The spiral groove of the humerus (mid-shaft fracture, "Saturday night palsy"): wrist drop', at: 'arm' },
  musculocutaneous: { name: 'Musculocutaneous nerve', region: 'upper-limb', paths: ['Musculocutaneous nerve'], roots: 'C5 to C7 (lateral cord)', motor: 'Biceps brachii, brachialis, coracobrachialis', sensory: 'The outer forearm', site: 'Rarely injured alone (heavy lifting, shoulder dislocation)', at: 'arm' },
  axillary: { name: 'Axillary nerve', region: 'upper-limb', paths: ['Axillary nerve'], roots: 'C5 and C6 (posterior cord)', motor: 'Deltoid and teres minor', sensory: 'The "regimental badge" patch over the deltoid', site: 'Around the surgical neck of the humerus (shoulder dislocation, neck fracture)', at: 'shoulder' },
  plexus: { name: 'Brachial plexus', region: 'upper-limb', paths: ['Roots of brachial plexus', 'Superior trunk of brachial plexus', 'Middle trunk of brachial plexus', 'Inferior trunk of brachial plexus', 'Lateral cord of brachial plexus', 'Medial cord of brachial plexus', 'Posterior cord of brachial plexus'], roots: 'C5 to T1: roots, trunks, divisions, cords, branches', motor: 'The whole upper limb', sensory: 'The whole upper limb', site: 'Upper trunk (C5-C6) when the head and shoulder are forced apart (Erb\'s palsy); lower trunk (C8-T1) when the arm is pulled up (Klumpke\'s); the thoracic outlet', at: 'shoulder' },
  sciatic: { name: 'Sciatic nerve', region: 'lower-limb', paths: ['Sciatic nerve'], roots: 'L4 to S3', motor: 'The hamstrings (and, through its branches, every muscle below the knee)', sensory: 'Through its branches, most of the leg below the knee and the foot', site: 'Under or through piriformis in the buttock; hip dislocation or surgery; injections', at: 'hip' },
  tibial: { name: 'Tibial nerve', region: 'lower-limb', paths: ['Tibial nerve', 'Medial plantar nerve', 'Lateral plantar nerve'], roots: 'L4 to S3', motor: 'The calf (gastrocnemius, soleus), tibialis posterior, the long toe flexors, the sole of the foot', sensory: 'The sole of the foot', site: 'The tarsal tunnel behind the medial malleolus', at: 'ankle' },
  fibular: { name: 'Common fibular (peroneal) nerve', region: 'lower-limb', paths: ['Common fibular nerve', 'Deep fibular nerve', 'Superficial fibular nerve'], roots: 'L4 to S2', motor: 'Tibialis anterior and the toe extensors (deep); the fibular muscles (superficial)', sensory: 'The outer leg and the top of the foot', site: 'Around the neck of the fibula (crossed legs, tight casts, knee injury): foot drop', at: 'knee' },
  femoral: { name: 'Femoral nerve', region: 'lower-limb', paths: ['Femoral nerve'], roots: 'L2 to L4', motor: 'Quadriceps, sartorius, iliacus, pectineus', sensory: 'The front of the thigh and, by the saphenous nerve, the inner leg', site: 'Under the inguinal ligament (pelvic surgery, haematoma)', at: 'hip' },
};

// dermatome, key muscle (ISNCSCI) and reflex for each root
export const ROOTS: Record<string, { derm: string; skin: string; muscle: string; muscleMesh: string[]; region: 'upper-limb' | 'lower-limb'; test: string; reflex: string; reflexAt?: 'biceps' | 'brachioradialis' | 'triceps' | 'patellar' | 'achilles' | 'hamstring'; exits: string }> = {
  C5: { derm: 'C5', skin: 'Outer side of the arm above the elbow', muscle: 'Elbow flexors (biceps brachii)', muscleMesh: ['Long head of biceps brachii', 'Short head of biceps brachii'], region: 'upper-limb', test: 'Bend the elbow against resistance', reflex: 'Biceps reflex (C5, C6)', reflexAt: 'biceps', exits: 'Between C4 and C5' },
  C6: { derm: 'C6', skin: 'The thumb', muscle: 'Wrist extensors (extensor carpi radialis longus and brevis)', muscleMesh: ['Extensor carpi radialis longus', 'Extensor carpi radialis brevis'], region: 'upper-limb', test: 'Lift the back of the wrist against resistance', reflex: 'Brachioradialis reflex (C6)', reflexAt: 'brachioradialis', exits: 'Between C5 and C6' },
  C7: { derm: 'C7', skin: 'The middle finger', muscle: 'Elbow extensors (triceps brachii)', muscleMesh: ['Long head of triceps brachii', 'Lateral head of triceps brachii', 'Medial head of triceps brachii'], region: 'upper-limb', test: 'Straighten the elbow against resistance', reflex: 'Triceps reflex (C7)', reflexAt: 'triceps', exits: 'Between C6 and C7' },
  C8: { derm: 'C8', skin: 'The little finger', muscle: 'Finger flexors (flexor digitorum profundus of the middle finger)', muscleMesh: ['Flexor digitorum profundus'], region: 'upper-limb', test: 'Bend the tip of the middle finger against resistance', reflex: 'No routine reflex', exits: 'Between C7 and T1' },
  T1: { derm: 'T1', skin: 'Inner side of the forearm and elbow', muscle: 'Small finger abductors (abductor digiti minimi)', muscleMesh: ['Abductor digiti minimi of hand'], region: 'upper-limb', test: 'Spread the little finger against resistance', reflex: 'No routine reflex', exits: 'Between T1 and T2' },
  L2: { derm: 'L2', skin: 'Upper front of the thigh', muscle: 'Hip flexors (iliopsoas)', muscleMesh: ['Psoas major', 'Iliacus muscle'], region: 'lower-limb', test: 'Lift the bent hip against resistance', reflex: 'No routine reflex', exits: 'Between L2 and L3' },
  L3: { derm: 'L3', skin: 'Front of the thigh to the inner knee', muscle: 'Knee extensors (quadriceps)', muscleMesh: ['Rectus femoris muscle', 'Vastus lateralis muscle', 'Vastus medialis muscle', 'Vastus intermedius muscle'], region: 'lower-limb', test: 'Straighten the knee against resistance', reflex: 'Patellar (knee) reflex (L3, L4)', reflexAt: 'patellar', exits: 'Between L3 and L4' },
  L4: { derm: 'L4', skin: 'Inner leg to the medial malleolus', muscle: 'Ankle dorsiflexors (tibialis anterior)', muscleMesh: ['Tibialis anterior muscle'], region: 'lower-limb', test: 'Pull the foot up against resistance', reflex: 'Patellar (knee) reflex (L4)', reflexAt: 'patellar', exits: 'Between L4 and L5' },
  L5: { derm: 'L5', skin: 'Outer leg and the top of the foot to the big toe', muscle: 'Long toe extensors (extensor hallucis longus)', muscleMesh: ['Extensor hallucis longus'], region: 'lower-limb', test: 'Lift the big toe against resistance', reflex: 'Medial hamstring reflex (L5; not always present)', reflexAt: 'hamstring', exits: 'Between L5 and S1' },
  S1: { derm: 'S1', skin: 'Outer edge and sole of the foot, the heel', muscle: 'Ankle plantarflexors (gastrocnemius, soleus)', muscleMesh: ['Medial head of gastrocnemius', 'Lateral head of gastrocnemius', 'Soleus muscle'], region: 'lower-limb', test: 'Rise on the toes of one foot, several times', reflex: 'Ankle (Achilles) reflex (S1)', reflexAt: 'achilles', exits: 'Through the first sacral foramen' },
};

// carpal canal pressure (mmHg) at neutral, 90° flexion, 90° extension (Gelberman et al. 1981)
const CANAL = { normal: [2.5, 31, 30], cts: [32, 94, 110] };
export const canalPressure = (wristFlex: number, cts: boolean) => {
  const [n, f, e] = cts ? CANAL.cts : CANAL.normal;
  const a = clamp(Math.abs(wristFlex) / 90, 0, 1);
  return n + ((wristFlex >= 0 ? f : e) - n) * a * a; // rising faster toward the end of the range (teaching curve)
};

type Host = { g: THREE.Object3D; pts: THREE.Vector3[] };
type Carried = { p: THREE.Vector3; h: [THREE.Object3D, number][] }; // point at rest and its bones with weights

export async function buildNerve(bases: BodyBases, jointBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'paths');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const json = <T,>(u: string, d: T) => fetch(u).then((r) => (r.ok ? (r.json() as Promise<T>) : d)).catch(() => d);
  const loadSet = async (url: string, re: RegExp) => {
    const out = new Map<string, THREE.Mesh>();
    try {
      const g = await loader.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (!re.test(nm) || out.has(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        out.set(nm, m);
      });
    } catch { /* the view works without them */ }
    return out;
  };
  type Paths = Record<string, number[][][]>;
  const needLeg = mode === 'slr' || mode === 'entrap' || mode === 'paths' || mode === 'derm';
  const [parts, ulP, llP, spP, facets, derms, ulMus, llMus, extra] = await Promise.all([
    loadParts(bases),
    json<Paths>(`${bases.base}/upper-limb/paths.json`, {}),
    needLeg ? json<Paths>(`${bases.base}/lower-limb/paths.json`, {}) : Promise.resolve({} as Paths),
    json<Paths>(`${bases.base}/spine/paths.json`, {}),
    mode === 'spurling' ? json<{ pairs: Record<string, { left?: { c: number[] }; right?: { c: number[] } }> }>(`${jointBase}/facets.json`, { pairs: {} }) : Promise.resolve({ pairs: {} } as { pairs: Record<string, { left?: { c: number[] }; right?: { c: number[] } }> }),
    mode === 'derm'
      ? Promise.all(['upper-limb', 'lower-limb', 'thorax', 'spine', 'pelvis'].map((r) => loadSet(`${bases.base}/${r}/dermatome.glb`, /dermatome/))).then((ms) => { const all = new Map<string, THREE.Mesh[]>(); ms.forEach((m) => m.forEach((v, k) => all.set(k, [...(all.get(k) ?? []), v]))); return all; })
      : Promise.resolve(new Map<string, THREE.Mesh[]>()),
    mode === 'derm' ? loadSet(`${bases.base}/upper-limb/muscle.glb`, /biceps brachii|triceps brachii|Extensor carpi radialis|Flexor digitorum profundus|Abductor digiti minimi of hand/) : Promise.resolve(new Map<string, THREE.Mesh>()),
    mode === 'derm' || mode === 'entrap' ? loadSet(`${bases.base}/lower-limb/muscle.glb`, /Psoas major|Iliacus|Rectus femoris|Vastus|Tibialis anterior|Extensor hallucis longus|gastrocnemius|Soleus|Piriformis/) : Promise.resolve(new Map<string, THREE.Mesh>()),
    mode === 'carpal' ? loadSet(`${bases.base}/upper-limb/fascia.glb`, /Flexor retinaculum of wrist/)
      : mode === 'entrap' ? Promise.all([loadSet(`${bases.headBase}/head-neck/muscle.glb`, /Scalenus (anterior|medius) muscle \(right\)/), loadSet(`${bases.base}/thorax/muscle.glb`, /Pectoralis minor muscle \(right\)/)]).then(([a, b]) => new Map([...a, ...b]))
      : Promise.resolve(new Map<string, THREE.Mesh>()),
  ]);
  const rig: Rig = buildRig(parts);
  const root = new THREE.Group();
  root.add(rig.root);
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const labels: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => root.add(...o);
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  applyDofs(rig, newDofs());
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const rel = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return root.matrixWorld.clone().invert().multiply(o.matrixWorld); };
  const allMeshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) allMeshes.push(o as THREE.Mesh); });
  // the neck joints turn about the middle of each vertebral body (the rig puts them near the front of the canal, which
  // would hide the canal's lengthening in neck flexion); the bones keep their places, only the turning point moves
  for (const l of ['C7', 'C6', 'C5', 'C4', 'C3', 'C2'] as Level[]) {
    const g = rig.level[l];
    const m = g.children.find((o) => (o as THREE.Mesh).isMesh && /Vertebra|Axis/.test(o.name)) as THREE.Mesh | undefined;
    if (!m) continue;
    const a = m.geometry.getAttribute('position');
    const zs: number[] = [];
    const at = g.userData.at as THREE.Vector3;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i) + m.position.x + at.x; if (Math.abs(x) < 0.005) zs.push(a.getZ(i) + m.position.z + at.z); }
    zs.sort((x, y) => x - y);
    let gap = 0, back = at.z;
    for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > gap) { gap = zs[i] - zs[i - 1]; back = zs[i]; }
    const front = zs[zs.length - 1] ?? at.z;
    const dz = (back + front) / 2 - at.z;
    if (!(Math.abs(dz) < 0.03)) continue;
    g.position.z += dz;
    for (const c of g.children) c.position.z -= dz;
    g.userData.at = at.clone().add(V(0, 0, dz));
  }
  rig.root.updateMatrixWorld(true);
  const boneMat = allMeshes[0]?.material as THREE.Material;
  const see = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.4, depthWrite: false });
  const faint = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8, transparent: true, opacity: 0.16, depthWrite: false });
  const setMats = (f: (m: THREE.Mesh) => THREE.Material) => { for (const m of allMeshes) m.material = f(m); };
  const meshPts = (m: THREE.Mesh, step = 1) => {
    m.updateWorldMatrix(true, false);
    const a = m.geometry.getAttribute('position');
    const o: THREE.Vector3[] = [];
    for (let i = 0; i < a.count; i += step) o.push(root.worldToLocal(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)));
    return o;
  };

  // ---------- the bones that carry things: every rig group with its own meshes ----------
  const R = rig.arms[0], RL = rig.legs[0];
  const hostGroups: THREE.Object3D[] = [rig.skull, ...LV.map((l) => rig.level[l]), rig.pelvis, R.arm, R.fore, R.hand, RL.thigh, RL.shank, RL.foot, RL.toes];
  const hosts: Host[] = hostGroups.map((g) => ({ g, pts: g.children.filter((o) => (o as THREE.Mesh).isMesh).flatMap((m) => meshPts(m as THREE.Mesh, 3)) })).filter((h) => h.pts.length);
  const rest0 = new Map<THREE.Object3D, THREE.Matrix4>();
  for (const h of hosts) rest0.set(h.g, rel(h.g).invert());
  const wpRest = new Map<THREE.Object3D, THREE.Vector3>(hostGroups.map((g) => [g, wp(g)] as const));
  const CHAINS: THREE.Object3D[][] = [];
  const isChain = (l: THREE.Object3D[]) => CHAINS.includes(l);
  const nearestHosts = (p: THREE.Vector3, only?: THREE.Object3D[]): [THREE.Object3D, number][] => {
    const ds = (only ? hosts.filter((h) => only.includes(h.g)) : hosts).map((h) => { let d = Infinity; for (const q of h.pts) { const e = q.distanceToSquared(p); if (e < d) d = e; } return { g: h.g, d: Math.sqrt(d) }; }).sort((a, b) => a.d - b.d);
    const [a, b] = ds;
    if (!b || b.d > a.d * 1.6 + 0.004) return [[a.g, 1]];
    const wa = b.d / (a.d + b.d);
    return [[a.g, wa], [b.g, 1 - wa]];
  };
  const carryPt = (c: Carried) => {
    const o = V();
    for (const [g, w] of c.h) o.addScaledVector(c.p.clone().applyMatrix4(rest0.get(g)!).applyMatrix4(rel(g)), w);
    return o;
  };
  // along a limb, each point goes to one bone, by which side of each joint it lies on (the plane through the joint centre
  // across the bone): blending at a joint would cancel the lengthening of a nerve that passes in front of or behind it
  const chainHost = (p: THREE.Vector3, chain: THREE.Object3D[]): [THREE.Object3D, number][] => {
    let g = chain[0];
    for (let i = 1; i < chain.length; i++) {
      // the plane through this joint across the bone that starts there (the last joint: across the bone that ends there)
      const j = wpRest.get(chain[i])!, nxt = chain[i + 1] ? wpRest.get(chain[i + 1])! : undefined;
      const n = (nxt ? nxt.clone().sub(j) : j.clone().sub(wpRest.get(chain[i - 1])!)).normalize();
      if (p.clone().sub(j).dot(n) > 0) g = chain[i]; else break;
    }
    return [[g, 1]];
  };
  const carriedOf = (pts: THREE.Vector3[], only?: THREE.Object3D[]) => pts.map((p) => ({ p, h: only && isChain(only) ? chainHost(p, only) : nearestHosts(p, only) }));
  // the bones each nerve or muscle may move with: a limb nerve with its limb's bones, the plexus between the neck, the
  // shoulder girdle (hung on T2) and the arm, so a point is never carried by a rib it merely passes
  const NECK: THREE.Object3D[] = [rig.skull, rig.level.C1, rig.level.C2, rig.level.C3, rig.level.C4, rig.level.C5, rig.level.C6, rig.level.C7, rig.level.T1, rig.level.T2];
  const ARM: THREE.Object3D[] = [R.arm, R.fore, R.hand], LEG: THREE.Object3D[] = [RL.thigh, RL.shank, RL.foot, RL.toes];
  const HIPLEG: THREE.Object3D[] = [rig.pelvis, RL.thigh, RL.shank, RL.foot, RL.toes];
  CHAINS.push(ARM, HIPLEG);
  const hostsFor = (name: string): THREE.Object3D[] | undefined => {
    if (/plexus|cord|trunk/i.test(name)) return /Roots/.test(name) ? NECK : [rig.level.T1, rig.level.T2, R.arm];
    if (/median|ulnar|radial|musculocutaneous|axillary|biceps|triceps|carpi|digitorum profundus|digiti minimi of hand|retinaculum of wrist/i.test(name)) return /axillary/i.test(name) ? [rig.level.T2, R.arm] : /median|ulnar|radial|musculocutaneous/i.test(name) && !/muscle|retinac/i.test(name) ? ARM : [R.arm, R.fore, R.hand];
    if (/sciatic|femoral nerve|tibial|fibular|peroneal/i.test(name)) return HIPLEG;
    if (/piriformis|psoas|iliacus/i.test(name)) return [rig.pelvis, RL.thigh];
    if (/gastrocnemius|soleus|extensor hallucis|rectus femoris|vastus/i.test(name)) return [rig.pelvis, ...LEG];
    if (/scalen/i.test(name)) return NECK;
    if (/pectoralis minor/i.test(name)) return [rig.level.T2, rig.level.T3, rig.level.T4, rig.level.T5];
    return undefined;
  };

  // ---------- nerve paths ----------
  type NPath = { name: string; segs: Carried[][]; tubes: THREE.Mesh[]; rest: number };
  const nerveMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.35, roughness: 0.5, depthTest: false, transparent: true });
  const nerveDim = new THREE.MeshStandardMaterial({ color: 0xd6b84a, emissive: 0x6b5a14, emissiveIntensity: 0.2, roughness: 0.6, transparent: true, opacity: 0.6, depthWrite: false });
  const nerveHot = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.4, roughness: 0.5, depthTest: false, transparent: true });
  const lenOf = (ps: THREE.Vector3[]) => { let s = 0; for (let i = 1; i < ps.length; i++) s += ps[i].distanceTo(ps[i - 1]); return s; };
  const mkPath = (src: Paths, name: string, alias = name): NPath | undefined => {
    const raw = src[name];
    if (!raw) return undefined;
    const segs = raw.filter((s) => s.length >= 2).map((s) => carriedOf(s.map((a) => V3(a)), hostsFor(name)));
    const tubes = segs.map(() => { const t = new THREE.Mesh(new THREE.BufferGeometry(), nerveDim); t.renderOrder = 9; t.visible = false; t.frustumCulled = false; add(t); return t; });
    return { name: alias, segs, tubes, rest: segs.reduce((s, sg) => s + lenOf(sg.map((c) => c.p)), 0) };
  };
  const pathCache = new Map<string, NPath>();
  const getPath = (region: string, name: string) => {
    const key = `${region}:${name}`;
    if (!pathCache.has(key)) { const p = mkPath(region === 'upper-limb' ? ulP : region === 'lower-limb' ? llP : spP, name); if (p) pathCache.set(key, p); }
    return pathCache.get(key);
  };
  /** Pose a path; draw it (r metres, material); return its posed segments and length. */
  const drawN = (p: NPath | undefined, show: boolean, r = 0.0018, mat: THREE.Material = nerveMat) => {
    if (!p) return { segs: [] as THREE.Vector3[][], len: 0 };
    const segs = p.segs.map((sg) => sg.map(carryPt));
    p.segs.forEach((_, i) => {
      const t = p.tubes[i];
      t.visible = show;
      if (!show) return;
      t.material = mat;
      t.geometry.dispose();
      t.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(segs[i]), Math.max(8, segs[i].length * 6), r, 8, false);
    });
    return { segs, len: segs.reduce((s, sg) => s + lenOf(sg), 0) };
  };
  /** A nerve bed made of several paths: their posed lengths plus the gaps that open where one path joins another (their
   *  ends meet at rest but may be carried by different bones). */
  const bed = (ps: (NPath | undefined)[], posed: { segs: THREE.Vector3[][] }[]) => {
    let len = posed.reduce((s2, p) => s2 + p.segs.reduce((t, sg) => t + lenOf(sg), 0), 0);
    const ends: { r: THREE.Vector3; n: THREE.Vector3; k: number }[] = [];
    ps.forEach((p, k) => p?.segs.forEach((sg, i) => { const q = posed[k].segs[i]; if (!q?.length) return; ends.push({ r: sg[0].p, n: q[0], k }, { r: sg[sg.length - 1].p, n: q[q.length - 1], k }); }));
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i].k !== ends[j].k && ends[i].r.distanceTo(ends[j].r) < 0.0015) len += ends[i].n.distanceTo(ends[j].n);
    const rest = ps.reduce((s2, p) => s2 + (p?.rest ?? 0), 0);
    return { len, rest };
  };
  const hideAllPaths = () => { for (const p of pathCache.values()) for (const t of p.tubes) t.visible = false; };
  /** The part of a path within `rad` of a point at rest (for local strain at a joint). */
  const localLen = (p: NPath, at: THREE.Vector3, rad: number, posed?: THREE.Vector3[][]) => {
    let s = 0;
    p.segs.forEach((sg, i) => { for (let k = 1; k < sg.length; k++) { if (sg[k].p.clone().lerp(sg[k - 1].p, 0.5).distanceTo(at) < rad) s += posed ? posed[i][k].distanceTo(posed[i][k - 1]) : sg[k].p.distanceTo(sg[k - 1].p); } });
    return s;
  };

  // ---------- the spinal canal: the middle of each vertebra's canal, found on the bone (the widest front-to-back gap
  // between the midline points of the body and of the arch) ----------
  const canal: Carried[] = [];
  {
    const levels: [THREE.Object3D, THREE.Mesh | undefined][] = [rig.skull, ...[...LV].reverse().map((l) => rig.level[l])].map((g) => [g, g.children.find((o) => (o as THREE.Mesh).isMesh && /Vertebra|Atlas|Axis/.test(o.name)) as THREE.Mesh | undefined]);
    for (const [g, m] of levels) {
      if (!m) continue;
      const mid = meshPts(m).filter((p) => Math.abs(p.x) < 0.005);
      if (mid.length < 6) continue;
      const yc = mid.reduce((s, p) => s + p.y, 0) / mid.length;
      const zs = mid.filter((p) => Math.abs(p.y - yc) < 0.012).map((p) => p.z).sort((a, b) => a - b);
      let gap = 0, zg = 0;
      for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > gap) { gap = zs[i] - zs[i - 1]; zg = (zs[i] + zs[i - 1]) / 2; }
      canal.push({ p: V(0, yc, zg), h: [[g, 1]] });
    }
    const sac = rig.pelvis.children.find((o) => (o as THREE.Mesh).isMesh && /Sacrum/.test(o.name)) as THREE.Mesh | undefined;
    if (sac) { const b = new THREE.Box3().setFromPoints(meshPts(sac, 3)); canal.push({ p: V(0, b.max.y - 0.03, b.min.z + 0.022), h: [[rig.pelvis, 1]] }); }
  }
  const canalTube = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0e7490, emissiveIntensity: 0.3, transparent: true, opacity: 0.85, depthTest: false }));
  canalTube.renderOrder = 9; canalTube.visible = false; add(canalTube);
  const canalRest = lenOf(canal.map((c) => c.p));
  const drawCanal = (show: boolean) => {
    const ps = canal.map(carryPt);
    canalTube.visible = show && ps.length > 2;
    if (canalTube.visible) { canalTube.geometry.dispose(); canalTube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps), 120, 0.004, 8, false); }
    return lenOf(ps);
  };

  // ---------- skinned extras (a mesh blended between the bones near each vertex) ----------
  type Skin = { mesh: THREE.Mesh; base: Float32Array; h: [THREE.Object3D, number][][] };
  const skins: Skin[] = [];
  const skin = (m: THREE.Mesh, mat: THREE.Material, step = 1) => {
    const only = hostsFor(m.name);
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new Float32Array(a.array as ArrayLike<number>);
    const h: [THREE.Object3D, number][][] = [];
    let last: [THREE.Object3D, number][] = [];
    for (let i = 0; i < a.count; i++) { if (i % step === 0) last = nearestHosts(V(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]), only); h.push(last); }
    m.material = mat;
    m.renderOrder = 6;
    m.frustumCulled = false;
    m.visible = false;
    add(m);
    const s = { mesh: m, base, h };
    skins.push(s);
    return s;
  };
  const poseSkin = (s: Skin, show: boolean) => {
    s.mesh.visible = show;
    if (!show) return;
    const a = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const M = new Map<THREE.Object3D, THREE.Matrix4>();
    const Mof = (g: THREE.Object3D) => { let m = M.get(g); if (!m) { m = rel(g).multiply(rest0.get(g)!); M.set(g, m); } return m; };
    const p = V(), q = V(), o = V();
    for (let i = 0; i < a.count; i++) {
      p.set(s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]);
      o.set(0, 0, 0);
      for (const [g, w] of s.h[i]) o.addScaledVector(q.copy(p).applyMatrix4(Mof(g)), w);
      a.setXYZ(i, o.x, o.y, o.z);
    }
    a.needsUpdate = true;
    s.mesh.geometry.computeBoundingSphere();
  };
  const muscleMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6, transparent: true, opacity: 0.75, depthWrite: false });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.6, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  const skinsByName = new Map<string, Skin>();
  for (const [n, m] of [...ulMus, ...llMus]) skinsByName.set(n, skin(m, muscleMat, mode === 'derm' ? 4 : 1));
  for (const [n, m] of extra) skinsByName.set(n, skin(m, /retinac/i.test(n) ? fasciaMat : muscleMat));
  const dermMat = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.7, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const dermFaint = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
  for (const [, ms] of derms) for (const m of ms) { m.visible = false; m.material = dermFaint; m.renderOrder = 5; add(m); }

  // ---------- marks ----------
  const names = Array.from({ length: 10 }, () => nameTag());
  const dots = Array.from({ length: 4 }, () => pointMark('#0f172a', 0.003));
  const arrows = [forceArrow('#dc2626', mode === 'spurling' ? 0.007 : 0.004), forceArrow('#2563eb', 0.004), forceArrow('#7c3aed', 0.004)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { add(n.object); labels.push(n.object); }
  for (const d of dots) { add(d.object, d.label); labels.push(d.label); }
  for (const a of arrows) { add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { add(t.object); labels.push(t.object); }
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
  plinth.visible = false;
  add(plinth);
  const hideAll = () => {
    for (const n of names) n.object.visible = false;
    for (const d of dots) { d.object.visible = false; d.label.visible = false; }
    for (const a of arrows) { a.object.visible = false; a.label.visible = false; }
    for (const t of notes) t.object.visible = false;
    plinth.visible = false;
    canalTube.visible = false;
    hideAllPaths();
    for (const s of skins) s.mesh.visible = false;
    for (const [, ms] of derms) for (const m of ms) m.visible = false;
  };
  const ANCHOR = V(0, 1.0, 0);
  const placeAt = (p: THREE.Vector3) => { rig.root.position.add(ANCHOR.clone().sub(p)); rig.root.updateMatrixWorld(true); };
  const cycle = (period: number) => (tAnim === undefined ? 1 : 0.5 - 0.5 * Math.cos((tAnim / period) * Math.PI * 2));
  const setRoot = (q: THREE.Quaternion) => { rig.root.quaternion.copy(q); rig.root.position.set(0, 0, 0); rig.root.updateMatrixWorld(true); };
  const SUPINE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const lowestY = (ms: THREE.Object3D[]) => { let lo = Infinity; for (const m of ms) lo = Math.min(lo, new THREE.Box3().setFromObject(m).min.y); return root.worldToLocal(V(0, lo, 0)).y; };
  const trunkBones = allMeshes.filter((m) => /Hip bone|Sacrum|Body of sternum/.test(m.name));
  const mm = (x: number) => `${x >= 0 ? '+' : ''}${(x * 1000).toFixed(1)} mm`;
  const pct = (a: number, b: number) => `${a >= b ? '+' : ''}${((a / b - 1) * 100).toFixed(1)}%`;
  const near = (ps: THREE.Vector3[][], p: THREE.Vector3) => { let b = ps[0]?.[0] ?? p, d = Infinity; for (const s of ps) for (const q of s) { const e = q.distanceTo(p); if (e < d) { d = e; b = q; } } return b; };

  // =====================================================================================================
  function pathsView(r: Readout[], show: boolean) {
    const key = NERVES[str('nerve', 'median')] ? str('nerve', 'median') : 'median';
    const N = NERVES[key];
    const arm = N.region === 'upper-limb';
    const d = newDofs();
    if (arm) d.arms[0] = { ...zeroArm(), abd: 30 * cycle(4), elbow: 20 };
    applyDofs(rig, d);
    setRoot(new THREE.Quaternion());
    const centre = arm ? wp(R.fore) : wp(RL.shank).add(V(0, -0.05, 0));
    placeAt(centre);
    setMats((m) => (arm ? (m.parent === R.arm || m.parent === R.fore || m.parent === R.hand ? see : faint) : (m.parent === RL.thigh || m.parent === RL.shank || m.parent === RL.foot || m.parent === RL.toes || m.parent === rig.pelvis ? see : faint)));
    // the other nerves of the limb dimmed, this one bright
    const others = Object.entries(NERVES).filter(([k, n]) => n.region === N.region && k !== key).flatMap(([, n]) => n.paths);
    for (const nm of others) drawN(getPath(N.region, nm), true, 0.001, nerveDim);
    const posed = N.paths.map((nm) => drawN(getPath(N.region, nm), true, arm ? 0.0042 : 0.005));
    const all = posed.flatMap((p) => p.segs);
    const site = N.at === 'wrist' ? wp(R.hand) : N.at === 'elbow' ? wp(R.fore) : N.at === 'arm' ? wp(R.arm).lerp(wp(R.fore), 0.5) : N.at === 'shoulder' ? wp(R.arm) : N.at === 'hip' ? wp(RL.thigh).add(V(0, -0.02, -0.06)) : N.at === 'knee' ? wp(RL.shank) : wp(RL.foot);
    const sp = near(all, site);
    dots[0].set(sp, `Common trap site: ${N.site.split(' (')[0].split(':')[0]}`, true);
    if (all[0]?.length) names[0].set(all[0][Math.floor(all[0].length * (arm ? 0.35 : 0.75))], N.name, true);
    names[1].set(arm ? wp(R.arm) : wp(RL.thigh), arm ? 'Shoulder' : 'Hip', true);
    names[2].set(arm ? wp(R.fore) : wp(RL.shank), arm ? 'Elbow' : 'Knee', true);
    names[3].set(arm ? wp(R.hand) : wp(RL.foot), arm ? 'Wrist and hand' : 'Ankle and foot', true);
    names[4].set(arm ? wp(R.arm).add(V(-0.02, -0.12, 0.03)) : wp(RL.thigh).add(V(0, -0.15, 0.04)), `Other nerves of the ${arm ? 'upper' : 'lower'} limb (dim)`, true);
    names[5].set(arm ? wp(R.arm).lerp(wp(R.fore), 0.35) : wp(RL.thigh).lerp(wp(RL.shank), 0.35), arm ? 'Humerus' : 'Femur', true);
    names[6].set(arm ? wp(R.fore).lerp(wp(R.hand), 0.5) : wp(RL.shank).lerp(wp(RL.foot), 0.3).add(V(-0.03, 0, 0)), arm ? 'Forearm (radius and ulna)' : 'Tibia and fibula (the fibular neck at the top)', true);
    if (!arm) names[7].set(wp(RL.shank).lerp(wp(RL.foot), 0.5).add(V(0, 0, 0.04)), 'Ankle dorsiflexors and tibialis anterior (front of the leg; not drawn)', true);
    if (!arm) names[8].set(wp(RL.thigh).lerp(wp(RL.shank), 0.6).add(V(0, 0, -0.05)), 'Hamstrings (back of the thigh; not drawn)', true);
    r.push({ label: 'Nerve', value: N.name });
    r.push({ label: 'Roots', value: N.roots });
    r.push({ label: 'Main muscles', value: N.motor });
    r.push({ label: 'Skin', value: N.sensory });
    r.push({ label: 'Commonly trapped or injured', value: show ? N.site : 'Reveal to see' });
    r.push({ label: 'Length on this model', value: `${(posed.reduce((s, p) => s + p.len, 0) * 100).toFixed(1)} cm (the right ${arm ? 'arm' : 'leg'}; Z-Anatomy path)` });
  }

  // =====================================================================================================
  // ULTT components (degrees), applied one after another as the step slider rises; the rig cannot depress the shoulder
  // girdle, turn the forearm or move the fingers, so those parts are named, not posed
  const ULTT: Record<string, { name: string; nerve: string; comps: { text: string; set: Partial<{ abd: number; elbow: number; rot: number; wrist: number }> }[]; skip: string; acc: string }> = {
    ultt1: { name: 'ULTT 1 (median nerve)', nerve: 'median', comps: [
      { text: 'Shoulder abducted to 110° with the elbow bent', set: { abd: 110, elbow: 90 } },
      { text: 'Wrist (and fingers) extended', set: { wrist: -60 } },
      { text: 'Shoulder turned outwards (lateral rotation)', set: { rot: 60 } },
      { text: 'Elbow straightened', set: { elbow: 0 } }],
      skip: 'Shoulder girdle depression, finger extension and forearm supination are part of the test but not posed here (the forearm already faces up).', acc: 'For cervical radiculopathy: sensitivity 97%, specificity 22% (Wainner et al. 2003). A negative test helps rule it out.' },
    ultt2a: { name: 'ULTT 2a (median nerve)', nerve: 'median', comps: [
      { text: 'Arm by the side, elbow straight, shoulder abducted 10°', set: { abd: 10, elbow: 0 } },
      { text: 'Whole arm turned outwards (lateral rotation)', set: { rot: 60 } },
      { text: 'Wrist (and fingers and thumb) extended', set: { wrist: -60 } },
      { text: 'Shoulder abducted further', set: { abd: 30 } }],
      skip: 'Shoulder girdle depression (the first step), forearm supination and finger extension are not posed here.', acc: 'Not well studied for accuracy; used with the other tests and the history.' },
    ultt2b: { name: 'ULTT 2b (radial nerve)', nerve: 'radial', comps: [
      { text: 'Arm by the side, elbow straight, shoulder abducted 10°', set: { abd: 10, elbow: 0 } },
      { text: 'Whole arm turned inwards (medial rotation)', set: { rot: -60 } },
      { text: 'Wrist (and fingers and thumb) flexed', set: { wrist: 60 } },
      { text: 'Shoulder abducted further', set: { abd: 40 } }],
      skip: 'Shoulder girdle depression, forearm pronation and ulnar deviation are not posed here.', acc: 'Not well studied for accuracy; used with the other tests and the history.' },
    ultt3: { name: 'ULTT 3 (ulnar nerve)', nerve: 'ulnar', comps: [
      { text: 'Wrist (and fingers) extended', set: { wrist: -60 } },
      { text: 'Elbow fully bent', set: { elbow: 130 } },
      { text: 'Shoulder turned outwards (lateral rotation)', set: { rot: 60 } },
      { text: 'Shoulder abducted, the hand toward the ear', set: { abd: 90 } }],
      skip: 'Forearm pronation and shoulder girdle depression are part of the test but not posed here.', acc: 'Not well studied for accuracy; used with the other tests and the history.' },
  };
  function ulttView(r: Readout[], show: boolean) {
    const key = ULTT[str('test', 'ultt1')] ? str('test', 'ultt1') : 'ultt1';
    const T = ULTT[key];
    const N = NERVES[T.nerve];
    const step = clamp(num('step', 100), 0, 100) / 100 * cycle(5);
    const neck = bool('neck', false);
    const a = { abd: 0, elbow: 0, rot: 0, wrist: 0 };
    const n = T.comps.length;
    const done: string[] = [];
    T.comps.forEach((c, i) => {
      const f = clamp(step * n - i, 0, 1);
      if (f > 0.5) done.push(c.text);
      for (const [k, v] of Object.entries(c.set)) { const kk = k as keyof typeof a; a[kk] = a[kk] + (v - a[kk]) * f; }
    });
    const d = newDofs();
    d.headLevel = false;
    d.arms[0] = { ...zeroArm(), abd: a.abd, elbow: a.elbow, rot: a.rot, wrist: a.wrist };
    if (neck) spread(d.lat, 'C7', 'C1', -45); // side bending to the left, away from the right arm
    applyDofs(rig, d);
    setRoot(SUPINE);
    placeAt(wp(R.arm).lerp(wp(R.fore), 0.7));
    setMats((m) => (m.parent === R.arm || m.parent === R.fore || m.parent === R.hand ? boneMat : see));
    plinth.visible = true;
    plinth.position.set(0.05, lowestY(trunkBones) - 0.06, ANCHOR.z + 0.6);
    // the measured nerve and the plexus (roots to cords)
    const P = N.paths.map((nm) => getPath('upper-limb', nm));
    const posed = P.map((p) => drawN(p, true, 0.0024, step > 0.98 ? nerveHot : nerveMat));
    const BN = bed(P, posed);
    const len = BN.len, rest = BN.rest;
    const plex = NERVES.plexus.paths.map((nm) => getPath('upper-limb', nm));
    const plexPosed = plex.map((p) => drawN(p, true, 0.0018));
    const BP = bed(plex, plexPosed);
    const pl = BP.len, plRest = BP.rest;
    const all = posed.flatMap((p) => p.segs);
    if (all[0]?.length) names[0].set(all[0][Math.floor(all[0].length * 0.6)], `${N.name}: ${show ? pct(len, rest) : 'stretched'}`, true);
    names[1].set(wp(R.arm), 'Shoulder', true);
    names[2].set(wp(R.fore), 'Elbow', true);
    names[3].set(wp(R.hand), 'Wrist and hand', true);
    names[7].set(wp(R.fore).lerp(wp(R.hand), 0.5), 'Forearm', true);
    if (plexPosed[4]?.segs[0]) names[4].set(plexPosed[4].segs[0][0], 'Brachial plexus (roots, trunks, cords)', true);
    names[5].set(wp(rig.level.C6).lerp(wp(R.arm), 0.45), neck ? 'Neck side-bent away from the arm' : 'Neck straight', true);
    names[6].set(V(ANCHOR.x + 0.15, plinth.position.y + 0.03, ANCHOR.z + 0.25), 'Lying on the back on a plinth', true);
    notes[0].set(wp(R.arm).add(V(0.04, 0.08, -0.05)), 'Examiner holds and moves the arm (hands not drawn)', true);
    r.push({ label: 'Test', value: T.name });
    r.push({ label: 'Steps done', value: done.length ? done.join('; ') : 'Start: arm by the side' });
    r.push({ label: `${N.name} bed (measured)`, value: show ? `${mm(len - rest)} (${pct(len, rest)})` : 'Reveal to see', bar: show ? { share: clamp((len / rest - 1) / 0.12, 0.02, 1), color: '#facc15' } : undefined });
    r.push({ label: 'Plexus, roots to cords (measured)', value: show ? `${mm(pl - plRest)} (${pct(pl, plRest)})${neck ? ': the neck adds tension here' : ''}` : 'Reveal to see' });
    r.push({ label: 'Structural differentiation', value: 'If side bending the neck away changes the arm symptoms, without moving the arm, the nerve is the likely source: only the nerve runs from the neck to the hand.' });
    r.push({ label: 'Not posed', value: T.skip });
    r.push({ label: 'Accuracy', value: T.acc });
    r.push({ label: 'For comparison', value: 'In cadavers the median nerve at the wrist stretched about 7.6% in the full median test, most with elbow extension (Byl et al. 2002).' });
  }

  // =====================================================================================================
  function slrView(r: Readout[], show: boolean) {
    const test = str('test', 'slr') === 'slump' ? 'slump' : 'slr';
    const lift = clamp(num('lift', 70), 0, 90) * cycle(5);
    const dorsi = bool('dorsi', false), neck = bool('neck', false);
    const d = newDofs();
    d.headLevel = false;
    d.keepLegsVertical = false;
    if (test === 'slr') {
      d.legs[0] = { ...zeroLeg(), flex: lift, dorsi: dorsi ? 30 : 0 };
      if (neck) spread(d.curve, 'C7', 'C1', 45);
      applyDofs(rig, d);
      setRoot(SUPINE);
    } else {
      // slumped sitting: trunk and lumbar spine flexed, the leg straightened from 90° of knee flexion
      spread(d.curve, 'L5', 'T1', 40);
      d.trunkTarget = 40;
      if (neck) spread(d.curve, 'C7', 'C1', 45);
      for (const i of [0, 1]) d.legs[i] = { ...zeroLeg(), flex: 90 - 40 * 0.5, knee: i === 0 ? 90 - lift : 90, dorsi: i === 0 && dorsi ? 30 : 0 };
      d.tilt = -20;
      d.arms[0] = d.arms[1] = { ...zeroArm(), flex: 20, elbow: 30 };
      applyDofs(rig, d);
      setRoot(new THREE.Quaternion());
    }
    placeAt(test === 'slr' ? wp(rig.pelvis).lerp(wp(RL.shank), 0.35) : wp(rig.pelvis));
    setMats(() => see);
    plinth.visible = true;
    names[9].set(wp(RL.thigh).lerp(wp(RL.shank), 0.5).add(V(0, test === 'slr' ? -0.04 : 0, test === 'slr' ? 0 : -0.04)), 'Hamstrings (not drawn): tight hamstrings limit the SLR too, but neck flexion does not change them', true);
    notes[1].set(wp(rig.pelvis).add(V(-0.1, 0.05, 0)), 'Pelvis', true);
    if (test === 'slr') plinth.position.set(0, lowestY(trunkBones) - 0.06, ANCHOR.z - 0.3);
    else { const th = wp(RL.thigh); plinth.position.set(0, th.y - 0.09, th.z + 0.1); }
    const sci = getPath('lower-limb', 'Sciatic nerve'), tib = getPath('lower-limb', 'Tibial nerve'), pla = getPath('lower-limb', 'Medial plantar nerve');
    const ps = drawN(sci, true, 0.003), pt = drawN(tib, true, 0.0024), pp = drawN(pla, true, 0.002);
    const B = bed([sci, tib, pla], [ps, pt, pp]);
    const restN = B.rest, lenN = B.len;
    if (pp.segs[0]) names[8].set(pp.segs[0][pp.segs[0].length - 1], 'Medial plantar nerve (the tibial nerve in the sole)', true);
    const cl = drawCanal(true);
    if (ps.segs[0]) names[0].set(ps.segs[0][Math.floor(ps.segs[0].length * 0.6)], `Sciatic nerve${show ? `: ${pct(ps.len, sci?.rest ?? 1)}` : ''}`, true);
    if (pt.segs[0]) names[1].set(pt.segs[0][Math.floor(pt.segs[0].length * 0.5)], `Tibial nerve and its plantar branch${show ? `: ${pct(bed([tib, pla], [pt, pp]).len, bed([tib, pla], [pt, pp]).rest)}` : ''}`, true);
    names[2].set(wp(rig.level.T8), `Spinal canal inside the spine (C1 to the sacrum)${show ? `: ${mm(cl - canalRest)}` : ''}`, true);
    names[3].set(wp(RL.thigh), 'Hip', true);
    names[4].set(wp(RL.shank), 'Knee', true);
    names[5].set(wp(RL.foot), dorsi ? 'Ankle pulled up (dorsiflexion)' : 'Ankle', true);
    names[6].set(wp(rig.level.C3), neck ? 'Neck bent forward (flexion)' : 'Neck', true);
    names[7].set(wp(rig.pelvis).add(V(0.12, -0.05, 0)), test === 'slr' ? 'Lying on the back' : 'Sitting slumped on the edge of a plinth', true);
    const legAng = test === 'slr' ? lift : 90 - lift;
    r.push({ label: 'Test', value: test === 'slr' ? `Straight leg raise: hip flexed ${lift.toFixed(0)}° with the knee straight` : `Slump: trunk and neck slumped, knee bent ${legAng.toFixed(0)}°` });
    r.push({ label: 'Sciatic and tibial nerve bed, to the sole (measured)', value: show ? `${mm(lenN - restN)} (${pct(lenN, restN)})` : 'Reveal to see', bar: show ? { share: clamp((lenN / restN - 1) / 0.12, 0.02, 1), color: '#facc15' } : undefined });
    r.push({ label: 'Spinal canal, C1 to the sacrum (measured)', value: show ? `${mm(cl - canalRest)} (${pct(cl, canalRest)}): flexion of the spine and neck lengthens the canal, pulling on the cord, dura and roots` : 'Reveal to see' });
    r.push({ label: 'Sensitising', value: `${dorsi ? 'Ankle dorsiflexion adds tension at the tibial nerve; ' : ''}${neck ? 'neck flexion adds tension through the canal. ' : ''}If either changes the leg symptoms, the nerve is the likely source (structural differentiation).` });
    r.push({ label: 'When it is positive', value: test === 'slr' ? 'Familiar leg pain below the knee, usually between about 30° and 70° of hip flexion, made worse by dorsiflexion or neck flexion.' : 'Familiar symptoms that ease when the neck is lifted out of flexion.' });
    r.push({ label: 'Accuracy for a disc herniation', value: test === 'slr' ? 'Sensitivity 91%, specificity 26% (Devillé et al. 2000); the crossed SLR (pain in the painful leg when the other leg is raised) 29% and 88%.' : 'Sensitivity 84%, specificity 83% (Majlesi et al. 2008).' });
  }

  // =====================================================================================================
  function spurlingView(r: Readout[], show: boolean) {
    const amt = clamp(num('amt', 100), 0, 100) / 100 * cycle(4);
    const press = bool('press', true);
    // extension 30°, side bending 25° and rotation 20° to the right (the painful side), spread over C2-C7
    const d = newDofs();
    d.headLevel = false;
    spread(d.curve, 'C7', 'C2', -30 * amt);
    spread(d.lat, 'C7', 'C2', 25 * amt);
    spread(d.twist, 'C7', 'C2', -20 * amt);
    applyDofs(rig, d);
    setRoot(new THREE.Quaternion());
    placeAt(wp(rig.level.C5).add(V(-0.01, 0, -0.01)));
    setMats((m) => (m.parent === rig.level.C5 || m.parent === rig.level.C6 ? boneMat : m.parent === rig.skull ? faint : see));
    const F = facets.pairs['C5-C6'];
    const vm5 = rig.level.C5.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
    const res: { side: string; d0: number; d1: number; a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const [side, f] of [['right', F?.right], ['left', F?.left]] as const) {
      if (!f || !vm5) continue;
      const fc = V3(f.c);
      // the C5 body edge at the front of this foramen: the point of C5 nearest a point 12 mm in front of the facet
      const target = fc.clone().add(V(0, 0, 0.012));
      const c5rest = rest5 ?? (rest5 = (() => { const m = rel(rig.level.C5).multiply(rest0.get(rig.level.C5)!).invert(); return meshPts(vm5, 1).map((p) => p.applyMatrix4(m)); })());
      const A = c5rest.reduce((b, p) => (p.distanceTo(target) < b.distanceTo(target) ? p : b), c5rest[0]).clone();
      const a = carryPt({ p: A, h: [[rig.level.C5, 1]] }), b = carryPt({ p: fc, h: [[rig.level.C6, 1]] });
      res.push({ side, d0: A.distanceTo(fc), d1: a.distanceTo(b), a, b });
    }
    for (const x of res) dots[x.side === 'right' ? 0 : 1].set(x.a.clone().lerp(x.b, 0.5), `C5-C6 foramen (${x.side})${show ? `: ${pct(x.d1, x.d0)}` : ''}`, true);
    const roots = getPath('spine', 'Roots of brachial plexus (right)');
    const rp = drawN(roots, true, 0.002);
    if (rp.segs[0]) names[0].set(rp.segs[0][rp.segs[0].length - 1], 'Nerve roots of the brachial plexus (right): the C6 root leaves through the C5-C6 foramen', true);
    names[1].set(wp(rig.level.C5).add(V(0, 0.005, 0.02)), 'C5', true);
    names[2].set(wp(rig.level.C6).add(V(0, -0.005, 0.02)), 'C6', true);
    const head = wp(rig.vertex);
    arrows[0].set(head.clone().add(V(0.0, 0.035, 0)), V(0, -0.035, 0), 'Examiner presses down on the head (hands not drawn)', press && amt > 0.3);
    names[3].set(wp(rig.level.C2).add(V(0, 0.02, 0.03)), 'Head turned and tipped toward the painful (right) side, neck extended', true);
    const R5 = res.find((x) => x.side === 'right'), L5 = res.find((x) => x.side === 'left');
    r.push({ label: 'Neck position', value: `extension ${(30 * amt).toFixed(0)}°, side bending ${(25 * amt).toFixed(0)}° and rotation ${(20 * amt).toFixed(0)}° to the right${press ? ', pressure down on the head' : ''}` });
    r.push({ label: 'Right C5-C6 foramen depth (measured)', value: show && R5 ? `${(R5.d1 * 1000).toFixed(1)} mm from ${(R5.d0 * 1000).toFixed(1)} mm (${pct(R5.d1, R5.d0)})` : 'Reveal to see', tone: show && R5 && R5.d1 < R5.d0 ? 'warn' : undefined });
    r.push({ label: 'Left C5-C6 foramen depth (measured)', value: show && L5 ? `${(L5.d1 * 1000).toFixed(1)} mm from ${(L5.d0 * 1000).toFixed(1)} mm (${pct(L5.d1, L5.d0)})` : 'Reveal to see' });
    r.push({ label: 'How it is measured', value: 'From the edge of the C5 body to the C5-C6 facet joint (the front and back of the foramen), found on these bones; the downward pressure is not modelled as movement.' });
    r.push({ label: 'When it is positive', value: 'The familiar arm pain (not neck pain alone) is reproduced on the side the head is turned toward.' });
    r.push({ label: 'Accuracy for cervical radiculopathy', value: 'Sensitivity 50%, specificity 86% (Wainner et al. 2003): a positive test helps rule it in. The neck distraction test (lifting the head eases arm pain): 44% and 90%.' });
  }
  let rest5: THREE.Vector3[] | undefined;

  // =====================================================================================================
  function dermView(r: Readout[], show: boolean) {
    const chosen = ROOTS[str('root', 'C6')] ? str('root', 'C6') : 'C6';
    // playing steps through the roots of the same limb, 2 s each (the camera stays on that limb)
    const same = Object.keys(ROOTS).filter((k) => ROOTS[k].region === ROOTS[chosen].region);
    const key = tAnim !== undefined ? same[Math.floor(tAnim / 2) % same.length] : chosen;
    const Rt = ROOTS[key];
    const arm = Rt.region === 'upper-limb';
    const d = newDofs();
    applyDofs(rig, d);
    setRoot(new THREE.Quaternion());
    placeAt(arm ? wp(R.fore).add(V(0.05, 0.05, 0)) : wp(RL.shank).add(V(0.05, 0.08, 0)));
    setMats(() => see);
    const all = bool('all', false);
    for (const [nm, ms] of derms) {
      const mine = nm.startsWith(`${Rt.derm} dermatome`);
      for (const m of ms) { m.visible = mine || all; m.material = mine ? dermMat : dermFaint; m.position.copy(rig.root.position); m.updateMatrixWorld(true); }
    }
    const mus = Rt.muscleMesh.map((n) => skinsByName.get(n)).filter((s): s is Skin => !!s);
    for (const s of mus) poseSkin(s, true);
    // the label goes on the longest piece of the right dermatome (the strip down the limb, not a patch on the back)
    const span = (m: THREE.Mesh) => new THREE.Box3().setFromObject(m).getSize(V()).length();
    const derm = [...(derms.get(`${Rt.derm} dermatome`) ?? []), ...(derms.get(`${Rt.derm} dermatome (right)`) ?? [])].reduce<THREE.Mesh | undefined>((b, m) => (!b || span(m) > span(b) ? m : b), undefined);
    if (derm) {
      // a point on the skin itself, near the middle of the piece
      const b = new THREE.Box3().setFromObject(derm), c = b.getCenter(V());
      const a = derm.geometry.getAttribute('position');
      let best = V(), bd = Infinity;
      for (let i = 0; i < a.count; i += 3) { const q = V().fromBufferAttribute(a, i).applyMatrix4(derm.matrixWorld); const d = q.distanceToSquared(c); if (d < bd) { bd = d; best = q; } }
      names[0].set(root.worldToLocal(best), `${key} dermatome (purple): ${Rt.skin}`, true);
    }
    if (mus[0]) { const b = new THREE.Box3().setFromObject(mus[0].mesh); names[1].set(root.worldToLocal(b.getCenter(V())), `Key muscle (red): ${Rt.muscle}`, true); }
    // the reflex tap
    const tapAt = (() => {
      switch (Rt.reflexAt) {
        case 'biceps': return { p: wp(R.fore).add(V(0, 0.01, 0.025)), dir: V(0, 0, -1), t: 'Tap the biceps tendon at the front of the elbow' };
        case 'brachioradialis': return { p: wp(R.hand).add(V(-0.015, 0.05, 0.0)), dir: V(1, 0, 0), t: 'Tap the radius just above the wrist' };
        case 'triceps': return { p: wp(R.fore).add(V(0, 0.03, -0.03)), dir: V(0, 0, 1), t: 'Tap the triceps tendon above the olecranon' };
        case 'patellar': return { p: wp(RL.shank).add(V(0, -0.04, 0.045)), dir: V(0, 0, -1), t: 'Tap the patellar tendon below the kneecap' };
        case 'achilles': return { p: wp(RL.foot).add(V(0, 0.03, -0.06)), dir: V(0, 0, 1), t: 'Tap the Achilles tendon behind the ankle' };
        case 'hamstring': return { p: wp(RL.shank).add(V(0.02, 0.04, -0.05)), dir: V(0, 0, 1), t: 'Tap the medial hamstring tendon behind the knee' };
        default: return undefined;
      }
    })();
    if (tapAt) arrows[0].set(tapAt.p.clone().addScaledVector(tapAt.dir, -0.05), tapAt.dir.clone().multiplyScalar(0.045), `Reflex: ${tapAt.t}`, show);
    // where the root leaves the spine
    const lvlMap: Record<string, Level> = { C5: 'C5', C6: 'C6', C7: 'C7', C8: 'T1', T1: 'T1', L2: 'L2', L3: 'L3', L4: 'L4', L5: 'L5', S1: 'L5' };
    dots[0].set(wp(rig.level[lvlMap[key]]).add(V(-0.03, key === 'S1' ? -0.04 : 0, -0.02)), `The ${key} root leaves the spine ${key === 'S1' ? 'through the sacrum' : `${Rt.exits.toLowerCase()} vertebrae`}`, true);
    names[2].set(arm ? wp(R.fore) : wp(RL.shank), arm ? 'Elbow' : 'Knee', true);
    names[3].set(arm ? wp(R.hand) : wp(RL.foot), arm ? 'Hand' : 'Foot', true);
    r.push({ label: 'Root', value: key });
    r.push({ label: 'Dermatome (skin)', value: `${Rt.skin}; test light touch and pinprick on the key point` });
    r.push({ label: 'Key muscle (myotome)', value: `${Rt.muscle}: ${Rt.test}` });
    r.push({ label: 'Reflex', value: show ? Rt.reflex : 'Reveal to see' });
    r.push({ label: 'Leaves the spine', value: `${Rt.exits}${key.startsWith('C') ? ' (in the neck each root leaves above the vertebra of the same number; C8 below C7)' : ' (below the vertebra of the same number); a disc between L4 and L5 usually presses the L5 root'}` });
    r.push({ label: 'Note', value: 'Dermatome maps differ between sources and overlap; one root lost often leaves only a small numb patch (Lee et al. 2008). The key muscles and points follow the international standards (ISNCSCI).' });
  }

  // =====================================================================================================
  const CARPAL: Record<string, { name: string; wrist: number; t: string }> = {
    phalen: { name: 'Phalen\'s test', wrist: 90, t: 'Wrists held fully bent (backs of the hands together) for up to 60 s' },
    reverse: { name: 'Reverse Phalen\'s test', wrist: -90, t: 'Wrists held fully extended (palms together) for up to 60 s' },
    tinel: { name: 'Tinel\'s sign', wrist: 0, t: 'Tapping over the median nerve at the wrist' },
    compression: { name: 'Carpal compression test', wrist: 0, t: 'Firm thumb pressure over the carpal tunnel for up to 30 s' },
  };
  function carpalView(r: Readout[], show: boolean) {
    const key = CARPAL[str('test', 'phalen')] ? str('test', 'phalen') : 'phalen';
    const C = CARPAL[key];
    const cts = bool('cts', true);
    const f = cycle(4);
    const wrist = C.wrist * f;
    const d = newDofs();
    d.arms[0] = { ...zeroArm(), flex: 60, elbow: 60, wrist };
    applyDofs(rig, d);
    setRoot(new THREE.Quaternion());
    placeAt(wp(R.hand));
    setMats((m) => (m.parent === R.hand || m.parent === R.fore ? see : faint));
    const P = canalPressure(wrist, cts);
    const med = getPath('upper-limb', 'Median nerve');
    // in carpal tunnel syndrome the median nerve is swollen just before the tunnel (seen on ultrasound): drawn thicker
    const pm = drawN(med, true, cts ? 0.0036 : 0.002, P > 30 ? nerveHot : nerveMat);
    const ret = skinsByName.get('Flexor retinaculum of wrist');
    if (ret) poseSkin(ret, true);
    const wr = wp(R.hand);
    const wLocal = med ? localLen(med, rigWristRest, 0.06, pm.segs) : 0, wRest = med ? localLen(med, rigWristRest, 0.06) : 1;
    if (ret) { const b = new THREE.Box3().setFromObject(ret.mesh); names[0].set(root.worldToLocal(b.getCenter(V())), 'Flexor retinaculum (roof of the carpal tunnel)', true); }
    const nearWrist = near(pm.segs, wr);
    names[1].set(nearWrist, `Median nerve in the carpal tunnel${cts ? ' (swollen)' : ''}${P > 30 ? ': squeezed' : ''}`, true);
    names[2].set(wr.clone().add(V(0, -0.06, 0.02)), 'Hand: thumb, index, middle and half the ring finger are the median nerve\'s', true);
    names[3].set(wp(R.fore), 'Forearm', true);
    names[4].set(wr, 'Wrist', true);
    if (key === 'tinel' || key === 'compression') {
      const top = nearWrist.clone().add(V(0, 0.0, 0.05));
      arrows[0].set(top, V(0, 0, -0.04), key === 'tinel' ? 'Tap over the nerve at the wrist' : 'Thumb pressure over the tunnel', show);
    }
    r.push({ label: 'Test', value: `${C.name}: ${C.t}` });
    r.push({ label: 'Carpal canal pressure', value: `${P.toFixed(0)} mmHg ${cts ? 'with carpal tunnel syndrome' : 'in a healthy wrist'}${key === 'compression' ? ', plus the thumb pressure' : ''}`, bar: { share: clamp(P / 110, 0.02, 1), color: P > 30 ? '#dc2626' : '#0d9488' } });
    r.push({ label: 'Published values (Gelberman et al. 1981)', value: 'Healthy: 2.5 mmHg in neutral, about 30 bent or extended 90°. Carpal tunnel syndrome: 32 in neutral, 94 bent, 110 extended. Above about 30 mmHg the nerve\'s blood flow begins to suffer.' });
    r.push({ label: 'Median nerve at the wrist (measured)', value: show ? `${pct(wLocal, wRest)} over the 12 cm across the wrist: extension stretches it, flexion slackens it` : 'Reveal to see' });
    r.push({ label: 'When it is positive', value: key === 'tinel' ? 'Tingling into the thumb, index and middle fingers' : 'Numbness or tingling in the median nerve\'s fingers within the time held' });
    r.push({ label: 'Accuracy (MacDermid and Wessel 2004)', value: key === 'phalen' ? 'Sensitivity 68%, specificity 73%' : key === 'tinel' ? 'Sensitivity 50%, specificity 77%' : 'Use with Phalen\'s and Tinel\'s and the symptom diagram; nerve conduction tests confirm' });
  }
  let rigWristRest = V();

  // =====================================================================================================
  function entrapView(r: Readout[], show: boolean) {
    const site = ['cubital', 'outlet', 'piriformis'].includes(str('site', 'cubital')) ? str('site', 'cubital') : 'cubital';
    const amt = clamp(num('amt', 100), 0, 100) / 100 * cycle(4);
    const d = newDofs();
    d.headLevel = false;
    if (site === 'cubital') d.arms[0] = { ...zeroArm(), flex: 30, elbow: 130 * amt, wrist: -40 * amt };
    else if (site === 'outlet') d.arms[0] = { ...zeroArm(), abd: 90 * amt, rot: 90 * amt, elbow: 90 * amt };
    else { d.keepLegsVertical = false; d.legs[0] = { ...zeroLeg(), flex: 60 * amt, abd: -20 * amt, rot: -30 * amt, knee: 70 * amt }; }
    applyDofs(rig, d);
    setRoot(new THREE.Quaternion());
    if (site === 'cubital') {
      placeAt(wp(R.fore));
      setMats((m) => (m.parent === R.arm || m.parent === R.fore ? see : faint));
      const ul = getPath('upper-limb', 'Ulnar nerve');
      const pu = drawN(ul, true, 0.0024);
      const loc = ul ? localLen(ul, elbowRest, 0.06, pu.segs) : 0, loc0 = ul ? localLen(ul, elbowRest, 0.06) : 1;
      const el = wp(R.fore);
      names[0].set(near(pu.segs, el), `Ulnar nerve in the cubital tunnel${show ? `: ${pct(loc, loc0)} across the elbow` : ''}`, true);
      names[1].set(el.clone().add(V(0.0, 0.0, -0.02)), 'Medial epicondyle and elbow (the nerve runs behind it)', true);
      names[2].set(el.clone().add(V(0.03, 0, 0)), 'Elbow axis: the nerve lies behind it, so flexion stretches it', true);
      names[3].set(wp(R.fore).lerp(wp(R.hand), 0.55), 'Toward the hand: tingling in the little finger; weak small hand muscles', true);
      r.push({ label: 'Position', value: `Elbow flexion ${(130 * amt).toFixed(0)}° with the wrist extended: the elbow flexion test, held up to 60 s` });
      r.push({ label: 'Ulnar nerve across the elbow, 12 cm (measured)', value: show ? `${mm(loc - loc0)} (${pct(loc, loc0)})` : 'Reveal to see', bar: show ? { share: clamp((loc / loc0 - 1) / 0.2, 0.02, 1), color: '#facc15' } : undefined });
      r.push({ label: 'For comparison', value: 'In cadavers the ulnar nerve at the elbow stretched 15% or more with elbow flexion and slid about 5 mm (Wright et al. 2001); the tunnel also narrows, raising the pressure on it.' });
      r.push({ label: 'Signs', value: 'Tingling in the little and half the ring finger; weak small hand muscles (interossei, abductor digiti minimi); Tinel\'s sign behind the medial epicondyle.' });
      r.push({ label: 'Advice', value: 'Avoid long periods with the elbow bent (phone holding, sleeping with the arms bent); pad the elbow; nerve gliding.' });
    } else if (site === 'outlet') {
      placeAt(wp(R.arm).add(V(0.05, 0.03, 0)));
      setMats((m) => (m.parent === R.arm || m.parent === R.fore || m.parent === R.hand ? see : /First rib|Clavicle|Costal cartilage of first/.test(m.name) ? boneMat : faint));
      const plex = NERVES.plexus.paths.map((nm) => getPath('upper-limb', nm));
      const pp = plex.map((p) => drawN(p, true, 0.0024));
      const BO = bed(plex, pp);
      const pl = BO.len, pl0 = BO.rest;
      for (const n of ['Scalenus anterior muscle (right)', 'Scalenus medius muscle (right)', 'Pectoralis minor muscle (right)']) { const s = skinsByName.get(n); if (s) poseSkin(s, true); }
      const sa = skinsByName.get('Scalenus anterior muscle (right)'), pm = skinsByName.get('Pectoralis minor muscle (right)');
      if (sa) { const b = new THREE.Box3().setFromObject(sa.mesh); names[0].set(root.worldToLocal(b.getCenter(V())), 'Scalene triangle: between scalenus anterior and medius, over the first rib', true); }
      if (pm) { const b = new THREE.Box3().setFromObject(pm.mesh); names[1].set(root.worldToLocal(b.getCenter(V())), 'Under pectoralis minor', true); }
      const rib = allMeshes.find((m) => /First rib \(right\)/.test(m.name));
      if (rib) { const b = new THREE.Box3().setFromObject(rib); names[2].set(root.worldToLocal(b.getCenter(V())), 'Costoclavicular space: between the clavicle and the first rib', true); }
      if (pp[4]?.segs[0]) names[3].set(pp[4].segs[0][2] ?? pp[4].segs[0][0], `Brachial plexus${show ? `: ${pct(pl, pl0)}` : ''}`, true);
      names[4].set(wp(R.arm), 'Shoulder', true);
      r.push({ label: 'Position', value: `Arm abducted ${(90 * amt).toFixed(0)}° and turned out ${(90 * amt).toFixed(0)}°, elbow bent (the position of the elevated arm stress test, opening and closing the hands for 3 minutes)` });
      r.push({ label: 'Brachial plexus, roots to cords (measured)', value: show ? `${mm(pl - pl0)} (${pct(pl, pl0)}): it is drawn around the coracoid and under pectoralis minor` : 'Reveal to see' });
      r.push({ label: 'The three tight spots', value: 'The scalene triangle, the costoclavicular space and the space under pectoralis minor; the subclavian artery and vein share the first two.' });
      r.push({ label: 'Not modelled', value: 'The clavicle and scapula do not move on this skeleton, so the narrowing of the costoclavicular space as the clavicle drops back is not shown.' });
      r.push({ label: 'Accuracy', value: 'Provocation tests are positive in many people without the condition: use the history, several tests and, if needed, imaging and nerve tests.' });
    } else {
      placeAt(wp(RL.thigh).add(V(0.06, 0.05, -0.04)));
      setMats((m) => (m.parent === rig.pelvis || m.parent === RL.thigh ? see : faint));
      const sci = getPath('lower-limb', 'Sciatic nerve');
      const ps = drawN(sci, true, 0.003);
      const pir = skinsByName.get('Piriformis muscle');
      let len = 0, len0 = 1;
      if (pir) {
        poseSkin(pir, true);
        // its length: from the end on the sacrum to the end on the femur (vertices carried mostly by each)
        const a = pir.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const A0: THREE.Vector3[] = [], B0: THREE.Vector3[] = [], A1: THREE.Vector3[] = [], B1: THREE.Vector3[] = [];
        for (let i = 0; i < a.count; i++) {
          const top = pir.h[i][0];
          const p0 = V(pir.base[i * 3], pir.base[i * 3 + 1], pir.base[i * 3 + 2]), p1 = V().fromBufferAttribute(a, i);
          if (top[0] === rig.pelvis && top[1] > 0.9) { A0.push(p0); A1.push(p1); } else if (top[0] === RL.thigh && top[1] > 0.9) { B0.push(p0); B1.push(p1); }
        }
        const c = (ps2: THREE.Vector3[]) => ps2.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps2.length));
        if (A0.length && B0.length) { len0 = c(A0).distanceTo(c(B0)); len = c(A1).distanceTo(c(B1)); }
        const b = new THREE.Box3().setFromObject(pir.mesh);
        names[0].set(root.worldToLocal(b.getCenter(V())), `Piriformis${show ? `: ${pct(len, len0)}` : ''}`, true);
      }
      if (ps.segs[0]) names[1].set(ps.segs[0][Math.floor(ps.segs[0].length * 0.3)], 'Sciatic nerve: leaves the pelvis under piriformis', true);
      names[2].set(wp(RL.thigh), 'Hip', true);
      r.push({ label: 'Position', value: `FAIR: hip flexion ${(60 * amt).toFixed(0)}°, adduction ${(20 * amt).toFixed(0)}° and internal rotation ${(30 * amt).toFixed(0)}° (done lying on the other side)` });
      r.push({ label: 'Piriformis length (measured)', value: show ? `${pct(len, len0)} (from the sacrum to the greater trochanter)` : 'Reveal to see' });
      r.push({ label: 'Why it can hurt', value: 'Piriformis is stretched over the sciatic nerve, which runs under it (and in some people through it).' });
      r.push({ label: 'Accuracy', value: 'Against nerve conduction findings, the FAIR test: sensitivity 88%, specificity 83% (Fishman et al. 2002). Piriformis syndrome is debated; rule out the lumbar spine first.' });
    }
  }
  let elbowRest = V();
  // rest points of the wrist and elbow (for local nerve lengths)
  rigWristRest = wp(R.hand);
  elbowRest = wp(R.fore);

  function update() {
    hideAll();
    const show = values.hideAnswer !== true;
    const r: Readout[] = [];
    if (mode === 'ultt') ulttView(r, show);
    else if (mode === 'slr') slrView(r, show);
    else if (mode === 'spurling') spurlingView(r, show);
    else if (mode === 'derm') dermView(r, show);
    else if (mode === 'carpal') carpalView(r, show);
    else if (mode === 'entrap') entrapView(r, show);
    else pathsView(r, show);
    out = r;
  }
  update();

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v, mode };
      tAnim = undefined;
      update();
    },
    animate(t) {
      tAnim = t > 0 ? t : undefined;
      update();
    },
    readouts: () => out,
  };
}
