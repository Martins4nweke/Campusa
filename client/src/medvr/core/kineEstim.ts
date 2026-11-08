// Electrical stimulation (stage 72). Foot drop with a stimulator is a gait variant in kineBody.ts ('foot-drop-fes'); this file holds the rest.
//   mode 'recruit'  a cross-section: an electrode on the skin and a nerve bundle below it, axons of four sizes. The current at which each axon
//                   fires is drawn from its size and its distance from the electrode (a teaching formula); the large, near axons fire first.
//                   An action potential is drawn beside it (typical textbook values).
//   mode 'sd'       the strength-duration curve (rheobase, chronaxie) for innervated, partly denervated and denervated muscle, with a seated
//                   quadriceps that twitches when the chosen pulse is above the curve. Values are teaching values.
//   mode 'nmes'     a pulse train on the quadriceps: frequency, pulse width, current, on and off times, ramp, with twitches that sum to a
//                   tetanus and a fatigue that grows over the contractions. The force curve is a simple model (teaching shape).
//   mode 'electrode' a skin, fat and muscle section with two electrodes: current density (current / area, exact) and a rule of thumb for depth.
//   mode 'tens'     a drawing of the gate in the dorsal horn, with conventional and acupuncture-like TENS and their settings.
//   mode 'ifc'      interferential current on the knee bones: two medium-frequency currents, their beat frequency and the crossing zone.
//   mode 'safety'   places where electrical stimulation is avoided or needs care, marked on the body.
//   mode 'motor'    (72a) the seated thigh with motor points drawn on it and a movable pad: the current needed grows with the distance from a point.
//   mode 'emg'      (72a) motor units lit in order of size as the effort rises, a surface EMG bar with a target, a weak muscle with fewer units.
//   mode 'ion'      (72a) iontophoresis: a drug electrode and a dispersive pad on a skin, fat and muscle section; like charges are driven in.
//   mode 'shoulder' (72a) the real shoulder bones with the humeral head sitting low (subluxation) and stimulation of the supraspinatus and posterior deltoid.
// The seated quadriceps uses the atlas rig. What is not shown (said on screen): skin impedance, fat, the real current paths, motor points.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V, loadJoint } from './kineJointParts';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const UNIT = new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0);
const mat = (c: number | string, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
function place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = b.clone().sub(a);
  const len = d.length();
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(Y, len > 1e-9 ? d.divideScalar(len) : Y);
  m.scale.set(r, Math.max(len, 1e-6), r);
}
async function loadAll(url: string): Promise<THREE.Mesh[]> {
  try {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    g.scene.updateMatrixWorld(true);
    const list: THREE.Mesh[] = [];
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
      m.name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
      list.push(m);
    });
    return list;
  } catch {
    return [];
  }
}
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- teaching values --------------------------------------------------------------------------------------------------------
// strength-duration: I = rheobase * (1 + chronaxie / pulse width). Rheobase for normal muscle is quoted as 2 to 18 mA and chronaxie of
// innervated muscle as below 1 ms; the denervated values here are teaching values (the source gives only "higher", the curve shifted right).
const SD = {
  innervated: { label: 'Innervated muscle (nerve curve)', rheo: 5, chron: 0.3 },
  partial: { label: 'Partly denervated muscle', rheo: 8, chron: 3 },
  denervated: { label: 'Denervated muscle (muscle curve)', rheo: 14, chron: 30 },
} as const;
type SdKey = keyof typeof SD;
const threshold = (k: SdKey, pwMs: number) => SD[k].rheo * (1 + SD[k].chron / Math.max(pwMs, 1e-3));

// ---- the seated leg and its stimulation pads --------------------------------------------------------------------------------
export async function buildEstim(bases: BodyBases, jointBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'nmes');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);
  const names = Array.from({ length: 8 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  const hideNames = () => { for (const n of names) n.object.visible = false; };
  let isReady = false;

  // ---------------- shared objects ----------------
  let rig: Rig | undefined;
  const skin: THREE.Mesh[] = [];
  const pads: THREE.Mesh[] = [];
  const stool = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.42), mat('#475569'));

  // recruit mode: axons in a fascicle
  type Axon = { x: number; y: number; d: number; kind: number; m: THREE.Mesh; th: number };
  const axons: Axon[] = [];
  const KINDS = [
    { name: 'Motor fibres (A-alpha, large)', d: 14, colour: '#dc2626', n: 6 },
    { name: 'Large touch fibres (A-beta)', d: 10, colour: '#2563eb', n: 10 },
    { name: 'Pain and temperature fibres (A-delta)', d: 3, colour: '#d97706', n: 10 },
    { name: 'Slow pain fibres (C, unmyelinated)', d: 1, colour: '#7c3aed', n: 14 },
  ];
  const K_TH = 0.05; // threshold (mA) = K_TH * distance_mm^2 / diameter_um  (a teaching formula)

  // tens mode
  const tensObjs: Record<string, THREE.Object3D> = {};
  // ifc mode
  let kneeInfo: Record<string, any> | undefined;
  const ifcBands: THREE.Mesh[] = [];
  let zone: THREE.Mesh | undefined;
  // safety mode
  const zones: { key: string; mesh: THREE.Mesh; label: string }[] = [];

  // motor mode (72a): motor point positions are teaching positions (the source gives counts, not numbers)
  const MOTOR: Record<string, { name: string; colour: string; pts: { f: number; x: number }[] }> = {
    rf: { name: 'Rectus femoris', colour: '#dc2626', pts: [{ f: 0.3, x: 0 }, { f: 0.55, x: 0 }] },
    vm: { name: 'Vastus medialis', colour: '#2563eb', pts: [{ f: 0.68, x: 0.04 }, { f: 0.85, x: 0.045 }] },
    vl: { name: 'Vastus lateralis', colour: '#16a34a', pts: [{ f: 0.3, x: -0.045 }, { f: 0.5, x: -0.05 }, { f: 0.72, x: -0.045 }] },
  };
  const motorDots: { key: string; mesh: THREE.Mesh; y: number; x: number }[] = [];
  let motorPad: THREE.Mesh | undefined;
  let thighLen = 0.42;
  // emg mode (72a)
  const NU = 24;
  const unitThr = (i: number) => Math.pow((i + 0.5) / NU, 1.6); // effort at which unit i joins: small units first (teaching spacing)
  const unitSize = (i: number) => 1 + 5 * (i / (NU - 1)); // relative size and spike height (teaching)
  const units: THREE.Mesh[] = [];
  const panel = new THREE.Group();
  let emgBar: THREE.Mesh | undefined, emgTarget: THREE.Mesh | undefined;
  // ion mode (72a)
  const ionG = new THREE.Group();
  const ionPads: THREE.Mesh[] = [];
  const ionSponge = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.008, 0.04), mat('#fef3c7', 0.9));
  const ions: { m: THREE.Mesh; lat: number; rd: number }[] = [];
  const ION_SX = 0.0016, ION_SY = 0.004; // metres of drawing per millimetre, across and down (a diagram: the depth is stretched)
  // shoulder mode (72a)
  const humG = new THREE.Group();
  let shInfo: Record<string, any> | undefined;
  const shPads: THREE.Mesh[] = [];
  const shMuscle: THREE.Mesh[] = [];
  const shGap = new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ color: '#facc15', depthTest: false }));
  const shArrow = new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ color: '#16a34a', depthTest: false }));
  const shHead = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14), new THREE.MeshBasicMaterial({ color: '#16a34a', depthTest: false }));

  async function setup() {
    if (mode === 'nmes' || mode === 'sd' || mode === 'safety' || mode === 'motor' || mode === 'emg') {
      rig = buildRig(await loadParts(bases));
      root.add(rig.root);
      applyDofs(rig, newDofs());
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
    }
    if (mode === 'nmes' || mode === 'sd') {
      root.add(stool);
      const th = rig!.legs[0].thigh;
      const mk = (y: number, h: number) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.008), mat('#16a34a', 0.95)); p.position.set(0, y, 0.082); th.add(p); pads.push(p); };
      mk(-0.12, 0.09);
      mk(-0.31, 0.09);
    }
    if (mode === 'safety') {
      const regions = ['thorax', 'abdomen', 'pelvis', 'lower-limb', 'upper-limb', 'head-neck'];
      const skins = await Promise.all(regions.map((r) => loadAll(r === 'head-neck' ? `${bases.headBase}/head-neck/skin.glb` : `${bases.base}/${r}/skin.glb`)));
      skins.forEach((l) => l.forEach((m) => skin.push(m)));
      for (const m of skin) { m.material = mat('#e2b8a0', 0.12); root.add(m); }
      root.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      const onSkin = (x: number, y: number, fromFront: boolean) => {
        ray.set(V(x, y, fromFront ? 0.7 : -0.7), V(0, 0, fromFront ? -1 : 1));
        ray.far = 1.4;
        const h = ray.intersectObjects(skin, false)[0];
        return h ? h.point.clone() : V(x, y, fromFront ? 0.1 : -0.1);
      };
      const mark = (key: string, label: string, x: number, y: number, front: boolean, sx: number, sy: number, colour: string) => {
        const p = onSkin(x, y, front);
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthTest: false }));
        m.scale.set(sx, sy, 0.02);
        m.position.copy(p).add(V(0, 0, front ? 0.01 : -0.01));
        m.renderOrder = 8;
        root.add(m);
        zones.push({ key, mesh: m, label });
      };
      const r = rig!;
      const c7 = r.marks.c7, sh = r.marks.shoulder;
      mark('carotid', 'Carotid sinus (front of the neck, both sides)', -0.035, c7.y + 0.025, true, 0.022, 0.026, '#dc2626');
      mark('carotid', 'Carotid sinus (front of the neck, both sides)', 0.035, c7.y + 0.025, true, 0.022, 0.026, '#dc2626');
      mark('chest', 'Across the chest (the heart lies between the electrodes)', 0.0, c7.y - 0.2, true, 0.13, 0.1, '#dc2626');
      mark('pacemaker', 'Over or near a pacemaker or implanted device (usually below the left collarbone)', 0.09, c7.y - 0.06, true, 0.04, 0.035, '#7c3aed');
      mark('abdomen', 'Over the abdomen in pregnancy', 0.0, r.marks.t12.y - 0.12, true, 0.12, 0.09, '#db2777');
      mark('skin', 'Damaged or broken skin (an example on the left shin)', 0.075, r.marks.knee.y - 0.12, true, 0.03, 0.05, '#ea580c');
      mark('dvt', 'Over a deep vein thrombosis (an example in the right calf)', r.marks.malleolus.x, r.marks.knee.y - 0.17, false, 0.04, 0.09, '#0891b2');
    }
    if (mode === 'ifc') {
      const { parts, info } = await loadJoint(jointBase, 'knee');
      kneeInfo = info;
      for (const [name, m] of parts) if (name === 'femur' || name === 'tibia' || name === 'fibula' || name === 'patella') root.add(m);
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(UNIT, mat(i < 2 ? '#2563eb' : '#dc2626', 0.7)); root.add(b); ifcBands.push(b); }
      zone = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.35, depthTest: false }));
      zone.renderOrder = 7;
      root.add(zone);
      for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.006), mat(i % 2 === 0 ? '#2563eb' : '#dc2626')); p.name = `pad${i}`; root.add(p); pads.push(p); }
    }
    if (mode === 'recruit') {
      // a fixed pseudo-random bundle (the same every time)
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const cx = 0, cy = -0.075, R = 0.03;
      for (let k = 0; k < KINDS.length; k++) for (let i = 0; i < KINDS[k].n; i++) {
        const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * (R - 0.004);
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.01, 18), mat(KINDS[k].colour, 0.75));
        mesh.rotation.x = Math.PI / 2;
        const rad = 0.0012 + KINDS[k].d * 0.00032;
        mesh.scale.set(rad, 1, rad);
        mesh.position.set(x, y, 0);
        root.add(mesh);
        const distMm = Math.hypot(x, y) * 1000; // the electrode is at the origin, on the skin
        axons.push({ x, y, d: KINDS[k].d, kind: k, m: mesh, th: (K_TH * distMm * distMm) / KINDS[k].d });
      }
      const sk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.03), mat('#e2b8a0', 0.9)); sk.position.set(0, -0.006, 0); root.add(sk);
      const fat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.03), mat('#fde68a', 0.7)); fat.position.set(0, -0.022, 0); root.add(fat);
      const mus = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.03), mat('#b91c1c', 0.35)); mus.position.set(0, -0.082, -0.002); root.add(mus);
      const el = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.03), mat('#16a34a')); el.position.set(0, 0.004, 0); root.add(el);
      const fas = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.012, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      fas.rotation.x = Math.PI / 2; fas.position.set(cx, cy, 0); root.add(fas);
    }
    if (mode === 'tens') {
      const sph = (c: string, r: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat(c)); m.position.set(x, y, 0); root.add(m); return m; };
      const line = (name: string, c: string, a: THREE.Vector3, b: THREE.Vector3, r: number) => { const m = new THREE.Mesh(UNIT, mat(c)); place(m, a, b, r); root.add(m); tensObjs[name] = m; return m; };
      tensObjs.proj = sph('#e5e7eb', 0.028, 0, 0.0);
      tensObjs.inter = sph('#16a34a', 0.02, -0.1, 0.0);
      tensObjs.brain = sph('#94a3b8', 0.045, 0, 0.26);
      tensObjs.pag = sph('#a855f7', 0.026, 0.14, 0.15);
      line('up', '#e5e7eb', V(0, 0.028, 0), V(0, 0.22, 0), 0.006);
      line('ab', '#2563eb', V(-0.28, -0.22, 0), V(-0.1, -0.02, 0), 0.007);
      line('c', '#d97706', V(0.26, -0.22, 0), V(0.0, -0.028, 0), 0.0035);
      line('ab2', '#2563eb', V(-0.1, -0.02, 0), V(-0.01, -0.027, 0), 0.0035);
      line('inh', '#16a34a', V(-0.1, 0.02, 0), V(-0.025, 0.012, 0), 0.0045);
      line('desc', '#a855f7', V(0.14, 0.12, 0), V(0.03, 0.02, 0), 0.004);
      line('pagup', '#a855f7', V(0.04, 0.22, 0), V(0.13, 0.17, 0), 0.0035);
      const el = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.03), mat('#16a34a')); el.position.set(-0.28, -0.24, 0); root.add(el); tensObjs.pad = el;
      const sk = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.03), mat('#e2b8a0', 0.7)); sk.position.set(0, -0.255, 0); root.add(sk);
    }
    if (mode === 'motor') {
      root.add(stool);
      const th = rig!.legs[0].thigh;
      thighLen = Math.abs(rig!.legs[0].shank.position.y) || 0.42;
      for (const key of Object.keys(MOTOR)) for (const q of MOTOR[key].pts) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 16, 12), new THREE.MeshBasicMaterial({ color: MOTOR[key].colour, depthTest: false, transparent: true, opacity: 0.95 }));
        m.position.set(q.x, -q.f * thighLen, Math.sqrt(Math.max(0.085 * 0.085 - q.x * q.x, 0.0004)));
        m.renderOrder = 9;
        th.add(m);
        motorDots.push({ key, mesh: m, y: -q.f * thighLen, x: q.x });
      }
      motorPad = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.008), mat('#f59e0b', 0.9));
      th.add(motorPad);
    }
    if (mode === 'emg') {
      root.add(stool);
      for (let i = 0; i < NU; i++) {
        const rad = 0.005 + 0.0017 * unitSize(i);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.006, 24), new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 }));
        m.rotation.x = Math.PI / 2;
        m.position.set(((i % 6) - 2.5) * 0.04, Math.floor(i / 6) * 0.04, 0);
        panel.add(m);
        units.push(m);
      }
      emgBar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1, 0.01), mat('#0d9488'));
      emgBar.position.set(0.17, 0, 0);
      emgTarget = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.012), mat('#dc2626'));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.004), mat('#cbd5e1', 0.4));
      frame.position.set(0.17, 0.08, -0.006);
      panel.add(emgBar, emgTarget, frame);
      panel.rotation.y = -Math.PI / 2;
      panel.position.set(-0.3, 1.05, 0.5);
      root.add(panel);
    }
    if (mode === 'ion') {
      const W = 0.5;
      const box = (h: number, y: number, c: string, o: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(W, h, 0.04), mat(c, o)); m.position.set(0, y - h / 2, 0); ionG.add(m); };
      box(2 * ION_SY, 0, '#e2b8a0', 0.95);
      box(10 * ION_SY, -2 * ION_SY, '#fde68a', 0.75);
      box(40 * ION_SY, -12 * ION_SY, '#b91c1c', 0.4);
      for (let i = 0; i < 2; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.012, 0.04), mat('#111827')); ionG.add(p); ionPads.push(p); }
      ionG.add(ionSponge);
      let seed = 11;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 40; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), new THREE.MeshBasicMaterial({ color: '#facc15', depthTest: false }));
        m.renderOrder = 9;
        ionG.add(m);
        ions.push({ m, lat: rnd() * 2 - 1, rd: 0.25 + 0.75 * rnd() });
      }
      root.add(ionG);
    }
    if (mode === 'shoulder') {
      const { parts, info } = await loadJoint(jointBase, 'shoulder');
      shInfo = info;
      for (const [name, m] of parts) {
        if (name === 'humerus') humG.add(m);
        else if (name === 'scapula' || name === 'clavicle') root.add(m);
      }
      root.add(humG);
      const pads: [number, number, number][] = [[0.06, 0.047, -0.042], [-0.03, 0.0, -0.045]];
      const musc: [number, number, number, number, number, number][] = [[0.055, 0.035, -0.04, 0.03, 0.012, 0.02], [-0.03, -0.005, -0.04, 0.02, 0.04, 0.014]];
      pads.forEach((q) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.004), mat('#16a34a')); p.position.set(...q); root.add(p); shPads.push(p); });
      musc.forEach((q) => { const e = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat('#dc2626', 0.35)); e.position.set(q[0], q[1], q[2]); e.scale.set(q[3], q[4], q[5]); root.add(e); shMuscle.push(e); });
      shGap.renderOrder = shArrow.renderOrder = shHead.renderOrder = 12;
      root.add(shGap, shArrow, shHead);
    }
    isReady = true;
    update();
  }
  // ---------------- the seated leg ----------------
  function seat(ext: number) {
    if (!rig) return;
    const d = newDofs();
    for (const i of [0, 1]) { d.legs[i].flex = 90; d.legs[i].knee = i === 0 ? 90 * (1 - clamp(ext, 0, 1)) : 90; }
    applyDofs(rig, d);
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const hip = rig.hipMid;
    stool.position.set(0, hip.y - 0.1, hip.z - 0.02);
    root.updateMatrixWorld(true);
  }
  const SCOPE_NOTE = 'Settings are teaching values for a drawing, not a prescription: parameters, electrode sites and doses are set by the clinician, the device and the patient\'s condition';

  // ---------------- mode views ----------------
  function recruitView(r: Readout[]) {
    const amp = tAnim !== undefined ? 100 * tAnim : num('amp', 20);
    const counts = KINDS.map(() => 0);
    for (const a of axons) {
      const on = amp >= a.th;
      (a.m.material as THREE.MeshStandardMaterial).emissive.set(on ? '#facc15' : '#000000');
      (a.m.material as THREE.MeshStandardMaterial).opacity = on ? 1 : 0.55;
      if (on) counts[a.kind]++;
    }
    names[0].set(V(0.14, 0.012, 0), 'Electrode on the skin', true);
    names[1].set(V(0.1, -0.075, 0), 'Nerve bundle (axons drawn larger than life)', true);
    names[2].set(V(-0.15, -0.03, 0), 'Fat', true);
    names[3].set(V(-0.15, -0.0, 0), 'Skin', true);
    r.push({ label: 'Current', value: `${amp.toFixed(0)} mA (teaching scale)` });
    KINDS.forEach((k, i) => r.push({ label: k.name, value: `${counts[i]} of ${k.n} firing` }));
    const th0 = Math.min(...axons.filter((a) => a.kind === 0).map((a) => a.th));
    const fires = amp >= th0;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * 5; // ms
      let v = -70;
      if (fires) {
        if (t < 0.5) v = -70 + (t / 0.5) * 15; // the stimulus brings the membrane up to threshold (-55 mV)
        else if (t < 1.0) v = -55 + ((t - 0.5) / 0.5) * 85; // sodium channels open: up to about +30 mV
        else if (t < 2.0) v = 30 - ((t - 1.0) / 1.0) * 115; // potassium: down past rest (-85 mV)
        else if (t < 4.0) v = -85 + ((t - 2.0) / 2.0) * 15; // back to rest
        else v = -70;
      } else v = t < 0.5 ? -70 + (t / 0.5) * 7 : -63 + ((t - 0.5) / 1.5) * 0 - Math.min(1, (t - 0.5) / 1.5) * 7; // sub-threshold: it dies away
      pts.push([+t.toFixed(2), +v.toFixed(1)]);
    }
    r.push({ label: fires ? 'Action potential (typical values: rest -70 mV, threshold -55 mV, peak +30 mV)' : 'Below threshold: no action potential', value: fires ? 'the nerve fires' : 'the membrane returns to rest', curve: { title: 'Membrane potential of a motor axon after a stimulus', x: 'Time (ms)', y: 'Membrane potential (mV)', xMin: 0, xMax: 5, yMin: -100, yMax: 50, series: [{ label: 'Membrane potential', color: '#0d9488', points: pts }, { label: 'Threshold (-55 mV)', color: '#dc2626', points: [[0, -55], [5, -55]], dashed: true }] } });
    r.push({ label: 'Order of firing', value: 'Large fibres are recruited before small ones (diameter lowers the threshold), and fibres near the electrode before deep ones; so touch and motor fibres fire before pain fibres at low current (McMaster lecture notes on recruitment)' });
    r.push({ label: 'The threshold formula here', value: 'Threshold = 0.05 x distance squared (mm) / diameter (µm): a teaching formula with the right trends, not a measurement. Fibre diameters are typical textbook sizes and the membrane values are typical textbook values' });
    r.push({ label: 'Voluntary movement is different', value: 'In normal movement small fibres (slow oxidative fibres) are recruited before large ones; electrical stimulation reverses the order' });
  }

  function sdView(r: Readout[]) {
    const state = (['innervated', 'partial', 'denervated'].includes(str('state', 'innervated')) ? str('state', 'innervated') : 'innervated') as SdKey;
    const long = str('scale', 'short') === 'long';
    const pw = tAnim !== undefined ? 0.05 + (long ? 60 : 1.5) * tAnim : num('pw', 0.3);
    const amp = num('amp', 8);
    const need = threshold(state, pw);
    const fires = amp >= need;
    const xMax = long ? 100 : 2;
    const series = (Object.keys(SD) as SdKey[]).map((k) => {
      const pts: [number, number][] = [];
      const n = 80;
      for (let i = 0; i <= n; i++) {
        const x = Math.max(0.05, (i / n) * xMax);
        pts.push([+x.toFixed(2), +Math.min(80, threshold(k, x)).toFixed(1)]);
      }
      return { label: SD[k].label, color: k === 'innervated' ? '#2563eb' : k === 'partial' ? '#d97706' : '#dc2626', points: pts };
    });
    seat(fires ? clamp((amp - need) / (need * 1.5) + 0.25, 0.25, 1) : 0);
    names[0].set(rig!.legs[0].thigh.getWorldPosition(V()).add(V(-0.12, 0.08, 0.1)), 'Electrode pads on the quadriceps', true);
    names[1].set(rig!.legs[0].shank.getWorldPosition(V()).add(V(-0.1, -0.15, 0.1)), fires ? 'The muscle contracts: the knee extends' : 'No contraction', true);
    r.push({ label: 'Muscle state', value: SD[state].label });
    r.push({ label: 'Pulse width', value: `${pw.toFixed(pw < 1 ? 2 : 1)} ms` });
    r.push({ label: 'Current needed for this pulse width (the curve)', value: `${need.toFixed(1)} mA` });
    r.push({ label: 'Current chosen', value: `${amp.toFixed(0)} mA: ${fires ? 'above the curve, the muscle twitches' : 'below the curve, no response'}`, tone: fires ? 'ok' : 'warn' });
    r.push({ label: 'Rheobase', value: `${SD[state].rheo} mA: the lowest current that excites with a very long pulse (normal muscle: about 2 to 18 mA)` });
    r.push({ label: 'Chronaxie', value: `${SD[state].chron} ms: the pulse width needed at twice the rheobase, ${(2 * SD[state].rheo).toFixed(0)} mA here (innervated muscle: below 1 ms; denervated: higher)` });
    r.push({ label: 'Strength-duration curve', value: `I = rheobase x (1 + chronaxie / pulse width)`, curve: { title: 'Current needed to excite the muscle, by pulse width', x: 'Pulse width (ms)', y: 'Current (mA)', xMin: 0, xMax, yMin: 0, yMax: 80, series, at: [clamp(pw, 0, xMax), Math.min(80, need)] } });
    r.push({ label: 'Denervation', value: 'In complete denervation the curve is steep and shifted to the right: very long pulses are needed and short pulses fail. In partial denervation the curve has a kink (denervated fibres on the right, innervated on the left)' });
    r.push({ label: 'What is teaching', value: 'The rheobase and chronaxie of the partly and fully denervated curves are teaching values; the curve shape and the definitions are from the physiotherapy literature' });
  }

  // a force trace for a pulse train (summed twitches, saturating), with ramp, on and off times and fatigue
  function nmesTrace(freq: number, pwUs: number, amp: number, on: number, off: number, ramp: number) {
    const need = threshold('innervated', pwUs / 1000); // mA for the nerve at this pulse width
    const rec = smooth(1.0, 2.5, amp / need); // share of the muscle recruited: none at threshold, nearly all at 2.5 x threshold
    const tau = 0.055; // twitch time constant (s): a teaching value
    const total = 2 * (on + off) + 0.0001;
    const dt = 0.02;
    const pts: [number, number][] = [];
    const period = on + off;
    const contractions = Math.ceil(total / period);
    for (let t = 0; t <= total + 1e-9; t += dt) {
      const cyc = Math.floor(t / period);
      const within = t - cyc * period;
      let S = 0;
      if (rec > 0) {
        const k0 = Math.floor((t - 0.4) * freq) + 1;
        const k1 = Math.floor(t * freq);
        for (let k = Math.max(0, k0); k <= k1; k++) {
          const tk = k / freq;
          const ck = Math.floor(tk / period);
          const wk = tk - ck * period;
          if (wk >= on) continue;
          const env = clamp(wk / Math.max(ramp, 1e-3), 0, 1) * (on - wk < ramp ? clamp((on - wk) / Math.max(ramp, 1e-3), 0, 1) : 1);
          const x = (t - tk) / tau;
          S += env * x * Math.exp(1 - x);
        }
      }
      void within;
      const fat = 1 - (0.25 + 0.35 * (freq / 100)) * (1 - Math.exp(-cyc / 3)); // fatigue grows over the contractions, faster at a high frequency (teaching shape)
      const f = (1 - Math.exp(-0.45 * S * rec * 2.2)) * fat;
      pts.push([+t.toFixed(2), +clamp(f * 100, 0, 100).toFixed(1)]);
    }
    return { pts, rec, need, total, contractions };
  }

  function nmesView(r: Readout[]) {
    const freq = num('freq', 50), pw = num('pw', 300), amp = num('amp', 40), on = num('on', 3), off = num('off', 3), ramp = num('ramp', 0.5);
    const { pts, rec, need, total } = nmesTrace(freq, pw, amp, on, off, ramp);
    const idx = tAnim !== undefined ? Math.round(tAnim * (pts.length - 1)) : Math.round((on * 0.85) / 0.02);
    const cur = pts[clamp(idx, 0, pts.length - 1)];
    seat(cur[1] / 100);
    names[0].set(rig!.legs[0].thigh.getWorldPosition(V()).add(V(-0.12, 0.08, 0.1)), 'Electrode pads on the quadriceps', true);
    names[1].set(rig!.legs[0].shank.getWorldPosition(V()).add(V(-0.1, -0.15, 0.1)), `Force ${cur[1].toFixed(0)}% (drawn as knee extension)`, true);
    // fusion: the force at the end of a contraction ripples between a high and a low value
    const tail = pts.filter((p) => p[0] > on * 0.6 && p[0] <= on * 0.95).map((p) => p[1]);
    const ripple = tail.length ? Math.max(...tail) - Math.min(...tail) : 0;
    const peak = Math.max(...pts.map((p) => p[1]));
    r.push({ label: 'Pulse train', value: `${freq.toFixed(0)} Hz, ${pw.toFixed(0)} µs, ${amp.toFixed(0)} mA, ${on.toFixed(0)} s on and ${off.toFixed(0)} s off, ramp ${ramp.toFixed(1)} s` });
    r.push({ label: 'Share of the muscle recruited (from the strength-duration curve)', value: `${(rec * 100).toFixed(0)}% (the nerve needs about ${need.toFixed(0)} mA at ${pw.toFixed(0)} µs)`, tone: rec === 0 ? 'warn' : undefined });
    r.push({ label: 'Force', value: freq < 15 ? `Separate twitches (ripple ${ripple.toFixed(0)}% of the force)` : freq < 30 ? `Partly fused (ripple ${ripple.toFixed(0)}%)` : `Fused tetanus (ripple ${ripple.toFixed(0)}%)`, curve: { title: 'Force over two cycles of on and off', x: 'Time (s)', y: 'Force (% of maximum)', xMin: 0, xMax: total, yMin: 0, yMax: 100, series: [{ label: 'Force', color: '#0d9488', points: pts }], at: [cur[0], cur[1]] } });
    r.push({ label: 'Peak force', value: `${peak.toFixed(0)}% of maximum` });
    r.push({ label: 'Fatigue', value: `The force falls over the contractions, faster at a high frequency (shape and size are teaching values)` });
    r.push({ label: 'Study (7 healthy adults, quadriceps)', value: '100 Hz, 450 µs pulses, 3 s on and 3 s off gave 22% more peak torque than 60 Hz, 250 µs, 10 s on and 20 s off at the same current, which fell by 31% to 50% by the tenth contraction; the authors recommended long pulses for strength, and warn that the result is from healthy people' });
    r.push({ label: 'Not shown', value: 'Skin impedance, discomfort, the real recruitment of the thigh muscles and the motor points; the pads are drawn where electrodes are usually put on the thigh (for illustration)' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function tensView(r: Readout[]) {
    const kind = str('tens', 'conventional');
    const level = (tAnim !== undefined ? tAnim * 100 : num('level', 50)) / 100;
    const conv = kind === 'conventional', acu = kind === 'acu', off = kind === 'off';
    // activity of the fibres and the gate
    const ab = off ? 0 : conv ? level : level * 0.4;
    const gate = conv ? ab : 0; // the interneuron is driven by large fibres
    const opioid = acu ? level : 0;
    const pain = clamp(1 - 0.75 * gate - 0.6 * opioid, 0.1, 1);
    const set = (name: string, k: number, colour?: string) => { const o = tensObjs[name] as THREE.Mesh | undefined; if (!o) return; const m = o.material as THREE.MeshStandardMaterial; m.emissive.set(k > 0.05 ? (colour ?? '#facc15') : '#000000'); m.emissiveIntensity = clamp(k, 0, 1); };
    set('ab', ab, '#60a5fa'); set('ab2', ab, '#60a5fa'); set('inter', gate, '#4ade80'); set('inh', gate, '#4ade80'); set('pag', opioid, '#d8b4fe'); set('desc', opioid, '#d8b4fe'); set('pagup', opioid, '#d8b4fe');
    set('c', 0.9, '#fbbf24'); set('up', pain, '#fecaca'); set('proj', pain, '#fecaca'); set('brain', pain * 0.8, '#fecaca');
    const up = tensObjs.up as THREE.Mesh;
    up.scale.x = 0.002 + 0.007 * pain; up.scale.z = up.scale.x;
    names[0].set(V(-0.28, -0.3, 0), 'TENS electrode on the skin', true);
    names[1].set(V(-0.3, -0.12, 0), 'Large touch fibre (A-beta)', true);
    names[2].set(V(0.3, -0.12, 0), 'Small pain fibre (C or A-delta)', true);
    names[3].set(V(-0.1, 0.05, 0), 'Inhibitory interneuron (the gate)', true);
    names[4].set(V(0.05, -0.0, 0), 'Projection neuron (to the brain)', true);
    names[5].set(V(0, 0.32, 0), 'Brain: pain felt', true);
    names[6].set(V(0.2, 0.15, 0), 'Midbrain (periaqueductal grey) and raphe: endorphin pathway', true);
    r.push({ label: 'TENS', value: off ? 'Off' : conv ? 'Conventional: high frequency, low intensity, a tingling that does not hurt' : 'Acupuncture-like: low frequency, high intensity, rhythmic muscle contractions' });
    r.push({ label: 'Pain signal reaching the brain (drawn)', value: `${(pain * 100).toFixed(0)}% of the untreated signal (a teaching drawing, not a measurement)` });
    r.push({ label: 'Conventional settings', value: 'About 80 to 120 Hz, pulses up to 150 µs, low intensity (5 to 35 mA), a tingling; quick onset (within 30 minutes), effect lasting about 30 minutes to 2 hours; 30 to 60 minutes of treatment (a lecture handout; its table headings are misaligned and the columns were inferred)' });
    r.push({ label: 'Acupuncture-like settings', value: 'About 1 to 20 Hz, 150 to 400 µs pulses, high intensity (up to 60 mA), rhythmic muscle contraction; slow onset (30 to 120 minutes), effect lasting hours; 20 to 30 minutes (same handout)' });
    r.push({ label: 'Gate control', value: 'Listed as the first mechanism of TENS pain relief: large touch fibres excite an inhibitory interneuron in the dorsal horn, which closes the gate on the signal of the small pain fibres' });
    r.push({ label: 'Endogenous opioids', value: 'Stimulating A-delta and C fibres triggers release of beta-endorphins from the periaqueductal grey and the nucleus raphe magnus, which block the ascending pain signal' });
    r.push({ label: 'Placement', value: 'Over or around the painful area, over a dermatome or myotome, over the spinal segment or the course of a nerve, over a trigger point, an acupuncture point or beside a wound; one source reports that acupuncture-point placement may reduce pain more' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function ifcView(r: Readout[]) {
    const carrier = num('carrier', 4000), beat = tAnim !== undefined ? 1 + 149 * tAnim : num('beat', 100);
    const f1 = carrier + beat / 2, f2 = carrier - beat / 2;
    const c = V(0, -0.01, 0);
    const hf = 0.075;
    const el = [V(hf, -0.01, hf), V(-hf, -0.01, -hf), V(-hf, -0.01, hf), V(hf, -0.01, -hf)];
    pads.forEach((p, i) => { p.position.copy(el[i]); p.lookAt(c); });
    place(ifcBands[0], el[0], c, 0.004); place(ifcBands[1], c, el[1], 0.004);
    place(ifcBands[2], el[2], c, 0.004); place(ifcBands[3], c, el[3], 0.004);
    zone!.position.copy(c);
    zone!.scale.set(0.035, 0.035, 0.035);
    names[0].set(el[0].clone().add(V(0.03, 0.03, 0)), `Current 1: ${f1.toFixed(0)} Hz`, true);
    names[1].set(el[2].clone().add(V(-0.03, 0.03, 0)), `Current 2: ${f2.toFixed(0)} Hz`, true);
    names[2].set(c.clone().add(V(0.08, 0.04, 0)), `Crossing zone: ${beat.toFixed(0)} Hz beat (drawn)`, true);
    const pts: [number, number][] = [];
    const T = 0.04; // 40 ms
    for (let i = 0; i <= 800; i++) {
      const t = (i / 800) * T;
      const a = Math.sin(2 * Math.PI * f1 * t) + Math.sin(2 * Math.PI * f2 * t);
      pts.push([+(t * 1000).toFixed(3), +a.toFixed(3)]);
    }
    const env: [number, number][] = [];
    for (let i = 0; i <= 200; i++) { const t = (i / 200) * T; env.push([+(t * 1000).toFixed(2), +(2 * Math.abs(Math.cos(Math.PI * beat * t))).toFixed(3)]); }
    r.push({ label: 'The two currents', value: `${f1.toFixed(0)} Hz and ${f2.toFixed(0)} Hz (medium frequency)` });
    r.push({ label: 'Resulting current', value: `${carrier.toFixed(0)} Hz carrier (the average), amplitude modulated at the beat frequency ${beat.toFixed(0)} Hz (f1 - f2)` });
    r.push({ label: 'Sum of the two currents over 40 ms', value: `${(beat * T).toFixed(1)} beats in 40 ms`, curve: { title: 'Two medium-frequency currents added: the amplitude rises and falls at the beat frequency', x: 'Time (ms)', y: 'Sum of the two currents (relative)', xMin: 0, xMax: T * 1000, yMin: -2.2, yMax: 2.2, series: [{ label: 'Sum', color: '#2563eb', points: pts }, { label: 'Envelope (beat)', color: '#dc2626', points: env, dashed: true }] } });
    r.push({ label: 'Example from the source', value: '4000 Hz and 3900 Hz give a 100 Hz beat carried on a 3950 Hz amplitude-modulated current; modern machines usually offer beat frequencies of 1 to 150 Hz (some up to 250 Hz or more)' });
    r.push({ label: 'The aim', value: 'To stimulate as with a low-frequency current (under about 250 pulses a second) with less discomfort: skin impedance falls as frequency rises (about 3200 at 50 Hz against about 40 at 4000 Hz, units not stated)' });
    r.push({ label: 'Four-pole and two-pole', value: 'With four electrodes the two currents interfere in the tissues; with two electrodes the current is mixed inside the machine; no known physiological difference between them' });
    r.push({ label: 'Evidence', value: 'The source says its use is probably out of proportion to the volume and quality of the evidence, that the interference itself has no proven special effect (it is most likely another way to stimulate nerves), with substantive evidence for pain relief and none that it beats active exercise for muscle strengthening; wide sweeps of the beat frequency were not effective, only a triangular sweep has support' });
    r.push({ label: 'What is drawn', value: 'The crossing zone is drawn where the lines between the electrodes meet; the real current paths in tissue are not known from this drawing, and the knee bones are real (Z-Anatomy)' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
    void kneeInfo;
  }

  const SAFETY: Record<string, { name: string; why: string }> = {
    carotid: { name: 'Carotid sinus', why: 'Stimulating the baroreceptors may drop the heart rate and blood pressure; stimulating the vagus or phrenic nerves may cause laryngeal spasm (a low-rated contraindication in the source)' },
    chest: { name: 'Across the chest', why: 'Do not apply to the chest wall in people with cardiovascular disease: use other sites, since current across the heart is not necessary for pain relief (a precaution rated moderate)' },
    pacemaker: { name: 'Pacemaker or implanted device', why: 'TENS has been shown to interfere with these devices and should be avoided over or close to them; discuss with a cardiologist and trial with heart monitoring (moderate)' },
    abdomen: { name: 'Pregnant abdomen', why: 'Stimulation over the abdomen may cause unwanted uterine contractions, and the effects of current through the uterus are undetermined; over acupuncture points at the knee, hand or ankle TENS has been shown to increase uterine contraction (moderate)' },
    skin: { name: 'Damaged or broken skin', why: 'Lower skin impedance gives a high current flow that may cause extra pain and tissue damage (the strongest-rated item)' },
    dvt: { name: 'Deep vein thrombosis or thrombophlebitis', why: 'Stimulation may increase circulation and the risk of dislodging a thrombus (moderate)' },
  };
  function safetyView(r: Readout[]) {
    // playing shows each zone in turn
    const pick = tAnim !== undefined ? Object.keys(SAFETY)[Math.min(Object.keys(SAFETY).length - 1, Math.floor(tAnim * Object.keys(SAFETY).length))] : str('zone', 'all');
    for (const z of zones) { z.mesh.visible = pick === 'all' || pick === z.key; }
    const keys = Object.keys(SAFETY);
    const shown = pick === 'all' ? keys : [pick];
    let ni = 0;
    for (const z of zones) {
      if (!z.mesh.visible || ni >= names.length - 1) continue;
      if (zones.filter((q) => q.key === z.key)[0] !== z) continue;
      names[ni++].set(z.mesh.position.clone().add(V(z.mesh.position.x >= 0 ? 0.2 : -0.2, 0.02, 0.05)), SAFETY[z.key].name, true);
    }
    for (const k of shown) r.push({ label: SAFETY[k].name, value: SAFETY[k].why, tone: 'warn' });
    r.push({ label: 'Other precautions in the same list', value: 'Epilepsy (head, neck, shoulder: may induce seizures), recent haemorrhage, recently irradiated tissue, infection, cancer at the site, the eyes and mouth, the genitals, a person who cannot perceive a safe intensity (cognitive impairment, reduced sensation, scar tissue), extreme oedema or fat' });
    r.push({ label: 'What is drawn', value: 'The zones are approximate places on the atlas body, drawn for illustration (the skin is a thin shell without fat)' });
    r.push({ label: 'Note', value: 'The list is from a university pain-service handout on TENS; other devices, countries and manufacturers have their own lists: follow the device manual and local rules' });
  }


  // ---------------- 72a views ----------------
  function motorView(r: Readout[]) {
    const key = ['rf', 'vm', 'vl'].includes(str('muscle', 'vl')) ? str('muscle', 'vl') : 'vl';
    // playing slides the pad down the thigh from near the hip to near the knee
    const along = (tAnim !== undefined ? 10 + 80 * tAnim : num('along', 50)) / 100, across = num('across', 0) / 100, amp = num('amp', 20);
    const py = -along * thighLen, px = across;
    motorPad!.position.set(px, py, Math.sqrt(Math.max(0.085 * 0.085 - px * px, 0.0004)) + 0.004);
    let best = Infinity, bi = -1;
    motorDots.forEach((d, i) => {
      const hit = d.key === key;
      (d.mesh.material as THREE.MeshBasicMaterial).opacity = hit ? 1 : 0.3;
      d.mesh.scale.setScalar(hit ? 1.4 : 0.8);
      if (hit) { const dd = Math.hypot(d.y - py, d.x - px) * 100; if (dd < best) { best = dd; bi = i; } }
    });
    const need = 8 * (1 + Math.pow(best / 2.5, 2)); // teaching: the current needed grows with the distance from the point
    const fires = amp >= need;
    (motorPad!.material as THREE.MeshStandardMaterial).color.set(best <= 1 ? '#16a34a' : '#f59e0b');
    seat(fires ? 0.2 + 0.8 * clamp((amp - need) / (3 * need), 0, 1) : 0);
    names[0].set(motorPad!.getWorldPosition(V()).add(V(-0.12, 0.1, 0)), `Electrode pad (${best <= 1 ? 'on' : best.toFixed(1) + ' cm from'} a ${MOTOR[key].name.toLowerCase()} motor point)`, true);
    if (bi >= 0) names[1].set(motorDots[bi].mesh.getWorldPosition(V()).add(V(-0.1, 0.12, 0)), `Nearest ${MOTOR[key].name.toLowerCase()} motor point`, true);
    names[2].set(rig!.legs[0].shank.getWorldPosition(V()).add(V(-0.1, -0.15, 0.1)), fires ? 'The muscle contracts: the knee extends' : 'No contraction', true);
    r.push({ label: 'Muscle chosen', value: `${MOTOR[key].name}: ${MOTOR[key].pts.length} motor points drawn` });
    r.push({ label: 'Pad position', value: `${(along * 100).toFixed(0)}% of the way from the hip to the knee, ${Math.abs(across * 100).toFixed(0)} cm ${across > 0.0005 ? 'towards the midline' : across < -0.0005 ? 'outwards' : 'on the middle'}` });
    r.push({ label: 'Distance to the nearest motor point', value: `${best.toFixed(1)} cm`, tone: best <= 1 ? 'ok' : 'warn' });
    r.push({ label: 'Current needed here (teaching)', value: `${need.toFixed(0)} mA: it rises as the pad moves away from the point` });
    r.push({ label: 'Current chosen', value: `${amp.toFixed(0)} mA: ${fires ? 'the muscle contracts' : 'no contraction'}`, tone: fires ? 'ok' : 'warn' });
    r.push({ label: 'What a motor point is', value: 'The place on the skin where an electrical pulse evokes a muscle twitch with the least current (Brookbush Institute); stimulating over it needs less current and is more comfortable' });
    r.push({ label: 'Counts in the quadriceps', value: 'A source describes two motor points in the rectus femoris, two in the vastus medialis and three in the vastus lateralis; their positions are given as distances along a line between two landmarks, and the vastus lateralis varies more between people than the vastus medialis' });
    r.push({ label: 'What is drawn', value: 'The positions of the dots are teaching positions: the source does not give the numbers. Real motor points differ between people and are found by moving the electrode over the skin until the twitch is strongest' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function emgState(effort: number, weak: boolean) {
    const avail = weak ? Math.floor(NU * 0.4) : NU;
    const scale = weak ? unitThr(avail - 1) : 1;
    let sum = 0, total = 0, n = 0;
    for (let i = 0; i < NU; i++) {
      total += unitSize(i);
      if (i < avail && effort >= unitThr(i) / scale - 1e-9) { sum += unitSize(i); n++; }
    }
    return { emg: sum / total, n, avail };
  }
  function emgView(r: Readout[]) {
    const effort = (tAnim !== undefined ? tAnim * 100 : num('effort', 40)) / 100;
    const weak = bool('weak', false), target = num('target', 30) / 100;
    const { emg, n, avail } = emgState(effort, weak);
    units.forEach((m, i) => {
      const mm = m.material as THREE.MeshStandardMaterial;
      const on = i < avail && effort >= unitThr(i) / (weak ? unitThr(avail - 1) : 1) - 1e-9;
      const c = new THREE.Color().lerpColors(new THREE.Color('#38bdf8'), new THREE.Color('#dc2626'), i / (NU - 1));
      mm.color.set(on ? c : i < avail ? '#334155' : '#94a3b8');
      mm.emissive.set(on ? c : '#000000');
      mm.emissiveIntensity = on ? 0.6 : 0;
    });
    emgBar!.scale.y = Math.max(0.002, emg * 0.16);
    emgBar!.position.y = (Math.max(0.002, emg * 0.16)) / 2;
    emgTarget!.position.set(0.17, target * 0.16, 0);
    const reached = emg >= target;
    (emgBar!.material as THREE.MeshStandardMaterial).color.set(reached ? '#16a34a' : '#0d9488');
    seat(emg);
    const pw = panel.getWorldPosition(V());
    names[0].set(pw.clone().add(V(0, -0.06, 0.0)), 'Motor units: smallest first (blue), largest last (red)', true);
    names[1].set(emgBar!.getWorldPosition(V()).add(V(0, 0.16 * emg + 0.05, 0)), `Surface EMG ${(emg * 100).toFixed(0)}%`, true);
    names[2].set(emgTarget!.getWorldPosition(V()).add(V(0, 0.0, 0.1)), `Target ${(target * 100).toFixed(0)}%`, true);
    names[3].set(rig!.legs[0].shank.getWorldPosition(V()).add(V(-0.1, -0.15, 0.1)), `Knee extension: force ${(emg * 100).toFixed(0)}% (drawn)`, true);
    const norm: [number, number][] = [], wk: [number, number][] = [];
    for (let e = 0; e <= 100; e += 2) { norm.push([e, +(emgState(e / 100, false).emg * 100).toFixed(1)]); wk.push([e, +(emgState(e / 100, true).emg * 100).toFixed(1)]); }
    r.push({ label: 'Effort', value: `${(effort * 100).toFixed(0)}% of the most this person can do` });
    r.push({ label: 'Motor units active', value: `${n} of ${NU} drawn${weak ? ` (this weak muscle can recruit only ${avail})` : ''}` });
    r.push({ label: 'Surface EMG signal', value: `${(emg * 100).toFixed(0)}% of the normal maximum`, tone: reached ? 'ok' : 'warn', curve: { title: 'EMG signal against effort', x: 'Effort (%)', y: 'EMG (% of normal maximum)', xMin: 0, xMax: 100, yMin: 0, yMax: 100, series: [{ label: 'Normal muscle', color: '#2563eb', points: norm }, { label: 'Weak muscle', color: '#d97706', points: wk }, { label: 'Target', color: '#dc2626', points: [[0, target * 100], [100, target * 100]], dashed: true }], at: [effort * 100, emg * 100] } });
    r.push({ label: 'Feedback', value: reached ? 'Target reached: the person hears a tone or sees the bar turn green' : 'Below the target: no tone, the bar stays blue' });
    r.push({ label: 'What EMG biofeedback is', value: 'Electrodes on the skin over a muscle pick up its electrical activity; the signal is amplified and shown to the person as a sound or a picture, so that they can learn to use spared pathways to control the muscle (Cochrane review protocol)' });
    r.push({ label: 'Order of recruitment', value: 'In voluntary movement small motor units are recruited before large ones, the reverse of electrical stimulation (McMaster lecture notes); the thresholds, sizes and spike heights drawn here are teaching values' });
    r.push({ label: 'Evidence', value: 'The Cochrane protocol records that earlier reviews found no clear evidence of benefit, and that the Royal College of Physicians guideline reported no advantage of biofeedback over traditional therapy after stroke and withdrew its earlier recommendation; the review itself had not been completed' });
    r.push({ label: 'What is not modelled', value: 'Firing rate, the shape of real EMG, skin and fat, cross-talk from other muscles; the force is drawn equal to the EMG signal' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function ionView(r: Readout[]) {
    const drug = ['dex', 'lido', 'acetic'].includes(str('drug', 'dex')) ? str('drug', 'dex') : 'dex';
    const DRUG: Record<string, { name: string; charge: number; ion: string }> = {
      dex: { name: 'Dexamethasone sodium phosphate 4%', charge: -1, ion: 'the phosphate ion is negative' },
      lido: { name: 'Lidocaine HCl 4%', charge: 1, ion: 'lidocaine is a positive ion' },
      acetic: { name: 'Acetic acid 2%', charge: -1, ion: 'the acetate ion is negative' },
    };
    const charge = DRUG[drug].charge, pol = str('pol', 'neg') === 'pos' ? 1 : -1;
    const ma = num('ma', 4), minutes = num('min', 10), gap = num('gap', 15);
    const dose = ma * minutes, right = charge === pol;
    const frac = tAnim !== undefined ? tAnim : 1;
    const q = right ? (clamp(dose / 40, 0, 1.5) / 1.5) * frac : 0;
    const half = (gap * 10 * ION_SX) / 2;
    const px = -half, dx = half;
    ionPads[0].position.set(px, 0.006 + 0.008, 0);
    ionPads[1].position.set(dx, 0.006, 0);
    (ionPads[0].material as THREE.MeshStandardMaterial).color.set(pol < 0 ? '#111827' : '#dc2626');
    (ionPads[1].material as THREE.MeshStandardMaterial).color.set(pol < 0 ? '#dc2626' : '#111827');
    ionSponge.position.set(px, 0.004, 0);
    const depthTotal = 52 * ION_SY;
    for (const i of ions) {
      const x = px + i.lat * 0.028 * (1 + q * 0.6);
      const y = right ? 0.004 - i.rd * q * depthTotal * 0.95 : 0.004;
      i.m.position.set(x, y, 0.022);
    }
    names[0].set(V(px, 0.05, 0.03), `Drug electrode (${pol < 0 ? 'negative, black lead' : 'positive, red lead'})`, true);
    names[1].set(V(dx, 0.05, 0.03), `Dispersive pad (${pol < 0 ? 'positive' : 'negative'})`, true);
    names[2].set(V(0.26, -0.01, 0.03), 'Skin', true);
    names[3].set(V(0.26, -0.05, 0.03), 'Fat', true);
    names[4].set(V(0.26, -0.15, 0.03), 'Muscle', true);
    r.push({ label: 'Drug', value: `${DRUG[drug].name}: ${charge < 0 ? 'negative' : 'positive'} (${DRUG[drug].ion}: a teaching value from chemistry)` });
    r.push({ label: 'Drug electrode connected as', value: pol < 0 ? 'Negative (black lead)' : 'Positive (red lead)' });
    r.push({ label: 'Like charges repel', value: right ? 'The drug electrode has the same charge as the drug, so the ions are pushed from the pad into the skin' : 'The drug electrode has the opposite charge to the drug: the ions are held in the pad and nothing is delivered', tone: right ? 'ok' : 'warn' });
    r.push({ label: 'Dose (current x time, exact)', value: `${ma.toFixed(1)} mA x ${minutes.toFixed(0)} min = ${dose.toFixed(0)} mA-min`, tone: dose > 40 ? 'warn' : undefined });
    r.push({ label: 'Usual dose in the procedure', value: '40 mA-min (10 minutes at 4 mA); a lower current (below 4 mA) is used for a sensitive person or site, and the unit ramps the current down when the preset dose is reached' });
    r.push({ label: 'Share of the usual dose', value: right ? `${((dose / 40) * 100).toFixed(0)}% (drawn as the depth the ions reach, a schematic: real depth is not known from this)` : '0% delivered: wrong polarity' });
    r.push({ label: 'Distance between the electrodes', value: `${gap.toFixed(0)} cm: the procedure puts the dispersive pad over a major muscle at least 6 inches (about 15 cm) from the drug electrode, proximal to it`, tone: gap >= 15 ? 'ok' : 'warn' });
    r.push({ label: 'Drugs listed in the procedure', value: 'Lidocaine HCl 4%, dexamethasone sodium phosphate 4%, acetic acid 2%; the procedure tells the clinician to connect the leads for the polarity of the drug' });
    r.push({ label: 'Skin', value: 'Check both sites for broken skin (iontophoresis cannot be used over damaged skin) and clean both with alcohol before applying' });
    r.push({ label: 'Not to use', value: 'Pacemakers and other electrically sensitive support systems, sensitivity to the drug, damaged or scar tissue, over either temporal region or the orbit' });
    r.push({ label: 'What is drawn', value: 'The ions and their depth are a schematic; the section is stretched downwards and the sizes are not to scale' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function shoulderView(r: Readout[]) {
    const start = num('start', 10), on = tAnim !== undefined || bool('stim', true), early = str('timing', 'early') !== 'late', stopped = str('after', 'during') === 'stopped';
    // playing switches the stimulation on and the reduction builds up over the course of treatment
    const red = on && early && !stopped ? 4.9 * (tAnim !== undefined ? tAnim : 1) : 0;
    const sub = Math.max(0, start - red);
    humG.position.y = -sub / 1000;
    const g0 = Number(shInfo?.subacromial_gap_mm ?? 6);
    const ac = (shInfo?.acromion_points as number[][]) || [[0, 0.0255, -0.01]];
    const low = ac.reduce((a, p) => (p[1] < a[1] ? p : a), ac[0]);
    const gap = g0 + sub;
    place(shGap, V(low[0] + 0.012, low[1], low[2]), V(low[0] + 0.012, low[1] - gap / 1000, low[2]), 0.0009);
    shMuscle.forEach((m) => { (m.material as THREE.MeshStandardMaterial).emissive.set(on ? '#facc15' : '#000000'); (m.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 0.6 : 0; });
    shPads.forEach((p) => { (p.material as THREE.MeshStandardMaterial).emissive.set(on ? '#4ade80' : '#000000'); });
    const len = red > 0 ? 0.004 * red + 0.006 : on ? 0.006 : 0;
    shArrow.visible = shHead.visible = len > 0;
    if (len > 0) {
      const from = V(-0.035, -0.03 - sub / 1000, 0.0);
      place(shArrow, from, from.clone().add(V(0, len, 0)), 0.0012);
      shHead.position.copy(from).add(V(0, len + 0.002, 0));
      shHead.scale.set(0.004, 0.006, 0.004);
    }
    names[0].set(shPads[0].position.clone().add(V(0.05, 0.03, 0)), 'Electrode over the supraspinatus (approximate)', true);
    names[1].set(shPads[1].position.clone().add(V(-0.06, 0.0, -0.01)), 'Electrode over the posterior deltoid (approximate)', true);
    names[2].set(V(low[0] + 0.03, low[1] - gap / 2000, low[2]), `Gap under the acromion ${gap.toFixed(1)} mm`, true);
    names[3].set(V(0.0, -0.07 - sub / 1000, 0.0), 'Humerus', true);
    names[4].set(V(0.075, -0.06, -0.06), 'Scapula', true);
    r.push({ label: 'Subluxation (head of the humerus below its place in the socket)', value: `${sub.toFixed(1)} mm of downward displacement drawn (${start.toFixed(0)} mm before treatment, a teaching start)`, tone: sub > 5 ? 'warn' : 'ok' });
    r.push({ label: 'Gap under the acromion', value: `${gap.toFixed(1)} mm (this model's measured gap, ${g0.toFixed(1)} mm, plus the displacement)` });
    r.push({ label: 'Stimulation', value: !on ? 'Off: the weak muscles do not hold the head up' : !early ? 'Late after the stroke (over 6 months): no significant benefit found' : stopped ? 'Early, but the treatment has stopped: most studies found the benefit was not kept' : 'Early after the stroke (under 6 months): the head is lifted by about 4.9 mm on average (95% interval 3.3 to 6.6 mm)', tone: red > 0 ? 'ok' : on ? 'warn' : undefined });
    r.push({ label: 'Muscles stimulated', value: 'The supraspinatus and the posterior deltoid, which hold the head of the humerus in the socket' });
    r.push({ label: 'Evidence', value: 'A review of 10 trials: in six early trials (213 people) stimulation reduced subluxation by about 4.9 mm compared with usual care alone; two late trials showed no significant difference (low power); most follow-up found the effect was not kept after treatment stopped; it should not be used to reduce shoulder pain or improve arm movement' });
    r.push({ label: 'Settings reported', value: 'Surface electrodes at about 10 to 36 Hz, at least 5 days a week for 4 to 8 weeks; the session length varied widely (from about 1.5 hours a day building to 4 to 6 hours in early-stroke protocols, and 1 hour 5 times a day in one trial)' });
    r.push({ label: 'Guidance', value: 'One summary quotes national guidance that functional electrical stimulation should not be used on a routine basis; the evidence is sparse and dated' });
    r.push({ label: 'What is drawn', value: 'The bones are real (the shoulder joint file); the pads and muscles are approximate and drawn for illustration; the starting displacement is a teaching value and the effect is the average from the review' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function update() {
    if (!isReady) return;
    hideNames();
    const r: Readout[] = [];
    if (mode === 'recruit') recruitView(r);
    else if (mode === 'sd') sdView(r);
    else if (mode === 'nmes') nmesView(r);
    else if (mode === 'electrode') electrodeViewFull(r);
    else if (mode === 'tens') tensView(r);
    else if (mode === 'ifc') ifcView(r);
    else if (mode === 'motor') motorView(r);
    else if (mode === 'emg') emgView(r);
    else if (mode === 'ion') ionView(r);
    else if (mode === 'shoulder') shoulderView(r);
    else safetyView(r);
    out = r;
  }

  // the electrode section is rebuilt on every change (its sizes follow the controls)
  const sec = new THREE.Group();
  root.add(sec);
  function electrodeViewFull(r: Readout[]) {
    // playing: the electrodes move apart from 4 to 16 cm, so the current reaches deeper
    const size = num('size', 20), space = tAnim !== undefined ? 4 + 12 * tAnim : num('space', 10), fat = num('fat', 10), amp = num('amp', 20), tgt = num('target', 30);
    const J = amp / size;
    const reach = (space * 10) / 2; // mm: a rule of thumb, about half the distance between the electrodes
    while (sec.children.length) { const c = sec.children[0] as THREE.Mesh; sec.remove(c); c.geometry?.dispose(); }
    const S = 0.004; // metres of drawing per millimetre
    const W = 0.26;
    const box = (w: number, h: number, y: number, c: string, o: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), mat(c, o)); m.position.set(0, y - h / 2, 0); sec.add(m); return m; };
    const skinT = 2, muscleT = 60;
    box(W, skinT * S, 0, '#e2b8a0', 0.95);
    box(W, fat * S, -skinT * S, '#fde68a', 0.75);
    box(W, muscleT * S, -(skinT + fat) * S, '#b91c1c', 0.4);
    const eW = Math.sqrt(size) * 10 * S * 0.9; // an electrode drawn as a square: its width in mm is 10 x sqrt(area in cm2)
    const half = (space * 10 * S) / 2;
    for (const sgn of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(eW, 0.006, 0.04), mat(sgn < 0 ? '#16a34a' : '#2563eb')); e.position.set(sgn * half, 0.003, 0); sec.add(e); }
    // field lines: arcs between the electrodes reaching a depth of about half the spacing
    const depthDraw = reach * S;
    for (let i = 0; i < 4; i++) {
      const f = (i + 1) / 4;
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 24; j++) { const a = Math.PI * (j / 24); pts.push(V(-half * Math.cos(a), -Math.sin(a) * depthDraw * f, 0.021)); }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.9, depthTest: false }));
      ln.renderOrder = 9;
      sec.add(ln);
    }
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshBasicMaterial({ color: '#0f172a', depthTest: false }));
    t.position.set(0, -tgt * S, 0.022); t.renderOrder = 10; sec.add(t);
    const reached = reach >= tgt;
    names[0].set(V(-half, 0.02, 0.03), `Electrode ${size.toFixed(0)} cm²`, true);
    names[1].set(V(W / 2 + 0.01, -skinT * S, 0.03), 'Skin', true);
    names[2].set(V(W / 2 + 0.01, -(skinT + fat / 2) * S, 0.03), `Fat ${fat.toFixed(0)} mm`, true);
    names[3].set(V(W / 2 + 0.01, -(skinT + fat + 30) * S, 0.03), 'Muscle', true);
    names[4].set(V(0.05, -tgt * S, 0.03), `Target nerve or motor point, ${tgt.toFixed(0)} mm deep`, true);
    r.push({ label: 'Current density under each electrode (current / area, exact)', value: `${J.toFixed(2)} mA/cm² (${amp.toFixed(0)} mA over ${size.toFixed(0)} cm²)` });
    r.push({ label: 'Depth the current reaches (a rule of thumb: about half the spacing)', value: `${reach.toFixed(0)} mm for a spacing of ${space.toFixed(0)} cm`, tone: reached ? 'ok' : 'warn' });
    r.push({ label: 'Target', value: reached ? `The target at ${tgt.toFixed(0)} mm is within the reach drawn` : `The target at ${tgt.toFixed(0)} mm is deeper than the reach drawn: move the electrodes apart` });
    r.push({ label: 'Smaller electrode', value: 'The same current over a smaller area gives a higher density and a stronger, more superficial and sometimes uncomfortable sensation; a larger electrode spreads the current' });
    r.push({ label: 'Closer together', value: 'Electrodes close together keep the current near the surface; farther apart reaches deeper but the current spreads and a larger current is needed' });
    r.push({ label: 'Fat', value: `Fat (${fat.toFixed(0)} mm drawn) lies between the electrode and the muscle: it carries current poorly, so a thicker layer means more current is needed for the same effect at the muscle` });
    r.push({ label: 'What is exact and what is teaching', value: 'Current density is current divided by area. The depth rule, the reach and the field lines are teaching drawings; the real current spreads through the tissues by their conductivity and is not computed' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  void setup();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? clamp(t % 5 / 5, 0, 1) : undefined; update(); },
    readouts: () => out,
  };
}
