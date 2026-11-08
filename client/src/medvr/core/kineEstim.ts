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

  async function setup() {
    if (mode === 'nmes' || mode === 'sd' || mode === 'safety') {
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
    const pick = str('zone', 'all');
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
    else safetyView(r);
    out = r;
  }

  // the electrode section is rebuilt on every change (its sizes follow the controls)
  const sec = new THREE.Group();
  root.add(sec);
  function electrodeViewFull(r: Readout[]) {
    const size = num('size', 20), space = num('space', 10), fat = num('fat', 10), amp = num('amp', 20), tgt = num('target', 30);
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
