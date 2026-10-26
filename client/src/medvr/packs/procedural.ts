// Placeholder anatomy built from simple shapes. These stand in until reviewed GLB models replace
// them; every concept using them is labelled "Illustrative". Units are metres, y is up, and the
// right shoulder sits at the origin with the arm hanging down -y.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BuiltAsset, ProceduralRegistry } from '../core/viewer';

const BONE = 0xe8dcc4;
const MUSCLE = 0xb8463f;
const NERVE = 0xf3d36b;
const ARTERY = 0xd8343a;

const std = (color: number, opacity = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0, transparent: opacity < 1, opacity });

/** Point a unit-height cylinder from a to b. */
function stretchBetween(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const dir = b.clone().sub(a);
  mesh.position.copy(mid);
  mesh.scale.set(1, dir.length(), 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

// ---------- Shoulder ----------

function shoulder(): BuiltAsset {
  const root = new THREE.Group();

  const scapShape = new THREE.Shape();
  scapShape.moveTo(0, 0.05);
  scapShape.lineTo(-0.11, 0.04);
  scapShape.lineTo(-0.07, -0.13);
  scapShape.lineTo(0, -0.02);
  scapShape.closePath();
  const scapula = new THREE.Mesh(new THREE.ExtrudeGeometry(scapShape, { depth: 0.008, bevelEnabled: false }), std(BONE));
  scapula.name = 'scapula';
  scapula.position.set(-0.025, 0, -0.035);
  scapula.rotation.y = 0.5;

  const glenoid = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.008, 32), std(BONE));
  glenoid.name = 'glenoid';
  glenoid.rotation.z = Math.PI / 2;
  glenoid.position.set(-0.018, 0, 0);

  const acromion = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.035), std(BONE));
  acromion.name = 'acromion';
  acromion.position.set(-0.005, 0.042, -0.012);

  // Humerus hangs from a pivot at the centre of the humeral head.
  const base = new THREE.Vector3(0.01, 0, 0);
  const pivot = new THREE.Group();
  pivot.name = 'humerus';
  pivot.position.copy(base);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.024, 32, 20), std(BONE));
  head.name = 'humeral-head';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.01, 0.27, 20), std(BONE));
  shaft.name = 'humeral-shaft';
  shaft.position.set(0.006, -0.15, 0);
  const condyles = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.022), std(BONE));
  condyles.position.set(0.006, -0.29, 0);
  pivot.add(head, shaft, condyles);

  // Deltoid: a translucent sleeve over the humeral head and upper shaft.
  const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.032, 32, 20), std(MUSCLE, 0.4));
  deltoid.name = 'deltoid';
  deltoid.scale.set(1.05, 2.6, 1.05);
  deltoid.position.set(0.01, -0.045, 0);
  pivot.add(deltoid);

  const supraspinatus = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.006, 1, 16), std(MUSCLE, 0.9));
  supraspinatus.name = 'supraspinatus';
  const fossa = new THREE.Vector3(-0.1, 0.045, -0.06);
  const tubercleLocal = new THREE.Vector3(0.02, 0.018, 0);

  root.add(scapula, glenoid, acromion, pivot, supraspinatus);

  let abduction = 0;
  let pathology = false;
  const update = () => {
    pivot.position.copy(base);
    if (pathology) pivot.position.add(new THREE.Vector3(0.006, -0.022, 0)); // inferior subluxation
    pivot.rotation.z = abduction;
    pivot.updateMatrixWorld(true);
    stretchBetween(supraspinatus, fossa, tubercleLocal.clone().applyMatrix4(pivot.matrix));
  };
  update();

  return {
    object: root,
    animate: (t) => {
      // Slow abduction 0 to 90 degrees and back, about 5 s per cycle.
      abduction = ((1 - Math.cos(t * 1.25)) / 2) * (Math.PI / 2) * (pathology ? 0.15 : 1);
      update();
    },
    setPathology: (on) => {
      pathology = on;
      for (const m of [supraspinatus, deltoid]) {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.set(on ? 0x8a7f7d : MUSCLE); // flaccid muscle shown grey
      }
      if (on) abduction = 0;
      update();
    },
  };
}

/** Action potentials travelling down a nerve path (physiology layer). */
function nervePulse(params: Record<string, number | string | boolean>): BuiltAsset {
  const pts = (JSON.parse(String(params.path)) as number[][]).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts);
  const root = new THREE.Group();
  const nerve = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.0025, 8), std(NERVE, 0.9));
  nerve.name = String(params.name ?? 'nerve');
  root.add(nerve);
  const pulses = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.006, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff3a0 }),
    );
    root.add(m);
    return m;
  });
  let rate = 1;
  const place = (t: number) =>
    pulses.forEach((p, i) => {
      const u = (t * 0.6 * rate + i / 3) % 1;
      p.position.copy(curve.getPointAt(u));
      p.visible = rate > 0;
    });
  place(0);
  return {
    object: root,
    animate: place,
    setPathology: (on) => {
      rate = on && params.silencedByPathology ? 0 : 1; // upper motor neuron lesion: no drive
      place(0);
    },
  };
}

/** Marks the subluxation gap between the humeral head and the glenoid (medicine layer). */
function subluxationGap(): BuiltAsset {
  const gap = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.02, 0.035),
    new THREE.MeshStandardMaterial({ color: 0x9b5de5, transparent: true, opacity: 0.4, emissive: 0x9b5de5, emissiveIntensity: 0.4, depthWrite: false }),
  );
  gap.name = 'subluxation-gap';
  // Space between the acromion and the dropped humeral head (real shoulder model, head centre at the origin).
  gap.position.set(-0.008, 0.016, 0.004);
  return { object: gap };
}

// ---------- Brain and MCA ----------

const mcaPath = [
  [-0.012, -0.03, 0.01],
  [-0.03, -0.022, 0.012],
  [-0.055, -0.006, 0.006],
  [-0.068, 0.01, -0.004],
  [-0.07, 0.03, -0.02],
];

function brain(): BuiltAsset {
  const root = new THREE.Group();
  const hemi = (side: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 48, 32, 0, Math.PI), std(0xe7b8b0, 0.85));
    m.scale.set(1.15, 0.95, 1.45);
    m.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    m.position.x = side * 0.002;
    m.name = side < 0 ? 'left-hemisphere' : 'right-hemisphere';
    return m;
  };
  root.add(hemi(-1), hemi(1));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.06, 20), std(0xd9a59c));
  stem.position.set(0, -0.075, -0.01);
  stem.name = 'brainstem';
  root.add(stem);

  const curve = new THREE.CatmullRomCurve3(mcaPath.map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  const proximal = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.0035, 8, false), std(ARTERY));
  proximal.name = 'mca';
  root.add(proximal);

  const clot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), std(0x3b0a0a));
  clot.name = 'thrombus';
  clot.position.copy(curve.getPointAt(0.45));
  clot.visible = false;
  root.add(clot);

  return {
    object: root,
    setPathology: (on) => {
      clot.visible = on;
    },
  };
}

/** Red cells flowing along the MCA; they stop at the clot when the pathology is on. */
function bloodFlow(): BuiltAsset {
  const curve = new THREE.CatmullRomCurve3(mcaPath.map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  const root = new THREE.Group();
  const cells = Array.from({ length: 10 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.003, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff6b6b }));
    root.add(m);
    return m;
  });
  let blocked = false;
  const place = (t: number) =>
    cells.forEach((c, i) => {
      let u = (t * 0.35 + i / cells.length) % 1;
      if (blocked) u = Math.min(u, 0.42 - (i % 5) * 0.012);
      c.position.copy(curve.getPointAt(Math.max(0, u)));
    });
  place(0);
  return {
    object: root,
    animate: place,
    setPathology: (on) => {
      blocked = on;
      place(0);
    },
  };
}

/** Ischaemic core and penumbra on the lateral left hemisphere (medicine layer). */
function mcaTerritory(): BuiltAsset {
  const root = new THREE.Group();
  const penumbra = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 32, 16),
    new THREE.MeshStandardMaterial({ color: 0x9b5de5, transparent: true, opacity: 0.35, emissive: 0x9b5de5, emissiveIntensity: 0.3, depthWrite: false }),
  );
  penumbra.name = 'penumbra';
  penumbra.scale.set(0.45, 1, 1.2);
  penumbra.position.set(-0.062, 0.012, -0.005);
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 32, 16),
    new THREE.MeshStandardMaterial({ color: 0x4c1d95, transparent: true, opacity: 0.75, emissive: 0x4c1d95, emissiveIntensity: 0.3 }),
  );
  core.name = 'ischaemic-core';
  core.scale.set(0.5, 1, 1.1);
  core.position.set(-0.066, 0.012, -0.005);
  root.add(penumbra, core);
  return { object: root };
}

// ---------- Biochemistry pane ----------

/** Stylised energy pane: a mitochondrion releasing ATP. In ischaemia, production nearly stops. */
function atpCycle(): BuiltAsset {
  const root = new THREE.Group();
  const mito = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 8, 24), std(0xe76f51, 0.9));
  mito.rotation.z = Math.PI / 2;
  mito.name = 'mitochondrion';
  const cristae = new THREE.Mesh(new THREE.TorusKnotGeometry(0.04, 0.006, 80, 8, 2, 5), std(0xf4a261));
  cristae.scale.set(1.6, 0.7, 0.7);
  root.add(mito, cristae);
  const atp = Array.from({ length: 14 }, () => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.012, 0), new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 0.5 }));
    root.add(m);
    return m;
  });
  let rate = 1;
  return {
    object: root,
    animate: (t) => {
      cristae.rotation.x = t * 0.6;
      atp.forEach((m, i) => {
        const phase = ((t * 0.25 + i / atp.length) % 1) * rate;
        const a = (i / atp.length) * Math.PI * 2;
        const r = 0.07 + phase * 0.16;
        m.position.set(Math.cos(a) * r * 1.4, Math.sin(a) * r, 0.02);
        m.visible = rate > 0.2 || i % 5 === 0;
        m.scale.setScalar(1 - phase * 0.4);
      });
    },
    setPathology: (on) => {
      rate = on ? 0.15 : 1;
      (mito.material as THREE.MeshStandardMaterial).color.set(on ? 0x6d597a : 0xe76f51);
    },
  };
}

export const demoRegistry: ProceduralRegistry = {
  shoulder,
  'nerve-pulse': nervePulse,
  'subluxation-gap': subluxationGap,
  brain,
  'blood-flow': bloodFlow,
  'mca-territory': mcaTerritory,
  'atp-cycle': atpCycle,
};

// ---------- Real shoulder from Z-Anatomy (CC BY-SA 4.0), see public/medvr/MODELS-LICENCE.txt ----------
// The GLB is centred on the humeral head; front of body faces +Z and the right side is -X.
// Soft tissues carry a per-vertex weight (_weight): 0 follows the scapula, 1 follows the humerus,
// so the deltoid and cuff stretch between the two bones instead of moving rigidly.


const MUSCLES = ['deltoid-acromial', 'deltoid-clavicular', 'deltoid-spinal', 'supraspinatus', 'infraspinatus', 'teres-minor', 'subscapularis'];
const SUBLUX = new THREE.Vector3(-0.003, -0.018, 0.003); // inferior (and slightly lateral/anterior) translation, metres

async function shoulderGlb(params: Record<string, number | string | boolean>): Promise<BuiltAsset> {
  const gltf = await new GLTFLoader().loadAsync(String(params.url));
  const root = gltf.scene;
  // For side-by-side comparisons: shift the shoulder sideways and fix it as normal or as hemiplegic.
  root.position.x = Number(params.offsetX ?? 0);
  // Mirror image (a left shoulder), so in a side-by-side comparison both lateral sides face outward.
  if (params.mirror) root.scale.x = -1;
  const fixed = params.state === 'normal' ? false : params.state === 'hemiplegic' ? true : undefined;
  let humerus: THREE.Object3D | undefined;
  const soft: { mesh: THREE.Mesh; orig: Float32Array; w: Float32Array }[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.name === 'humerus') humerus = o;
    const w = o.geometry.getAttribute('_weight');
    if (w) {
      const pos = o.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setUsage(THREE.DynamicDrawUsage);
      soft.push({ mesh: o, orig: Float32Array.from(pos.array as ArrayLike<number>), w: Float32Array.from(w.array as ArrayLike<number>) });
    }
  });
  if (!humerus) throw new Error('shoulder model has no humerus');

  let abduction = 0;
  let pathology = false;
  let lastKey = '';
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const update = () => {
    const off = pathology ? SUBLUX : new THREE.Vector3();
    const key = `${abduction.toFixed(4)}|${pathology}`;
    if (key === lastKey) return;
    lastKey = key;
    // Right arm: abduction lifts the humerus laterally (-X), i.e. a negative rotation about the AP (Z) axis
    // through the head centre (the origin).
    m.makeRotationZ(-abduction).setPosition(off);
    humerus!.matrix.copy(m);
    humerus!.matrixAutoUpdate = false;
    humerus!.matrixWorldNeedsUpdate = true;
    for (const s of soft) {
      const pos = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const a = pos.array as Float32Array;
      for (let i = 0, n = s.w.length; i < n; i++) {
        const w = s.w[i];
        const x = s.orig[3 * i], y = s.orig[3 * i + 1], z = s.orig[3 * i + 2];
        if (w === 0) {
          a[3 * i] = x; a[3 * i + 1] = y; a[3 * i + 2] = z;
          continue;
        }
        v.set(x, y, z).applyMatrix4(m);
        a[3 * i] = x + w * (v.x - x);
        a[3 * i + 1] = y + w * (v.y - y);
        a[3 * i + 2] = z + w * (v.z - z);
      }
      pos.needsUpdate = true;
      s.mesh.geometry.computeVertexNormals();
      s.mesh.geometry.computeBoundingSphere();
    }
  };
  update();

  const tint = (on: boolean) =>
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && MUSCLES.includes(o.name)) {
        // The viewer gives every mesh its own material copy, so look it up each time.
        const mat = o.material as THREE.MeshStandardMaterial;
        mat.color.set(on ? 0x8a7f7d : 0x9e2b26); // flaccid muscle shown grey
        // With the pathology on, the deltoid becomes see-through so the dropped humeral head and the gap
        // under the acromion are visible. The viewer multiplies this base by the opacity slider.
        if (o.name.startsWith('deltoid')) mat.userData.baseOpacity = on ? 0.28 : 1;
      }
    });

  return {
    object: root,
    animate: (t) => {
      // Abduction 0 to 90 degrees and back, about 5 s per cycle (glenohumeral only; scapular rotation not shown).
      // When flaccid, only a flicker of movement is possible.
      abduction = ((1 - Math.cos(t * 1.25)) / 2) * (Math.PI / 2) * (pathology ? 0.1 : 1);
      update();
    },
    setPathology: (on) => {
      pathology = fixed ?? on;
      if (pathology) abduction = 0;
      tint(pathology);
      update();
    },
  };
}

demoRegistry['shoulder-glb'] = shoulderGlb;
