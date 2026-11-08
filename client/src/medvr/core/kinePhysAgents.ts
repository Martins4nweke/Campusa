// Physical agents (stage 73). Drawings of how each agent delivers energy to tissue, with the real rig where a body is shown.
//   mode 'usd'   therapeutic ultrasound in depth: intensity falling through skin, fat and muscle by the half-value depth of each tissue (1 and 3 MHz),
//                with the reflection at bone and the air gap when no gel is used.
//   mode 'usb'   the ultrasound beam: near field length (exact: D squared / 4 lambda), hot spots (beam non-uniformity ratio), duty cycle and the pulse train.
//   mode 'swd'   shortwave diathermy on a thigh section: capacitive plates heat low-water fat, an inductive coil heats high-water muscle.
//   mode 'pbm'   laser (photobiomodulation): dose falling with depth, dose = power density x time.
//   mode 'hc'    heat and cold: temperature through fat and muscle against time (a diffusion model) and the slowing of nerve conduction.
//   mode 'swv'   shockwave: a radial wave strongest at the skin against a focused wave strongest at a chosen depth.
//   mode 'hyd'   hydrotherapy: the rig standing in water; the weight carried at each depth and the pressure of the water.
//   mode 'ncs'   a median nerve conduction study on the rig's arm: latency, distance, velocity, carpal tunnel and skin temperature.
// Teaching values are said on screen. The atlas has no skin or fat: the layers here are drawn from the thickness chosen.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, buildRig, loadParts, newDofs, type BodyBases, type Rig } from './kineBody';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const UNIT = new THREE.CylinderGeometry(1, 1, 1, 12, 1).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0);
const mat = (c: number | string, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
const basic = (c: number | string, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false });
function place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = b.clone().sub(a);
  const len = d.length();
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(Y, len > 1e-9 ? d.divideScalar(len) : Y);
  m.scale.set(r, Math.max(len, 1e-6), r);
}
// the error function (Abramowitz and Stegun 7.1.26), for the diffusion model
function erfc(x: number) {
  const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return 1 - s * y;
}
const color = (c0: string, c1: string, k: number) => new THREE.Color(c0).lerp(new THREE.Color(c1), clamp(k, 0, 1));

// ---- teaching and sourced values ---------------------------------------------------------------------------------------------
// half-value thickness (mm): the depth at which the intensity falls to one half. Skin and fat from a lecture handout (fat is the same in two sources);
// muscle differs between the sources (9 mm and 3 mm in one, 24.6 mm and 8 mm in the other), so both are offered.
const HVL = {
  skin: { 1: 11.1, 3: 4 },
  fat: { 1: 50, 3: 16.5 },
  muscle: { pp: { 1: 9, 3: 3 }, ksu: { 1: 24.6, 3: 8 } },
} as const;
const SOUND_SPEED = 1540; // m/s in soft tissue (a standard teaching value; one source quotes 1500 in saline)

export async function buildPhysAgents(bases: BodyBases, _jointBase: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  void _jointBase;
  const mode = String(preset.mode || 'usd');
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
  const SCOPE_NOTE = 'Settings are teaching values for a drawing, not a prescription: doses, times and contraindications are set by the clinician, the device manual and local rules';

  // ---- a column of slices: a beam or a temperature drawn down through tissue --------------------------------------------------
  const NS = 90;
  const slices: THREE.Mesh[] = [];
  const layers = new THREE.Group();
  function buildColumn() {
    root.add(layers);
    for (let i = 0; i < NS; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basic('#facc15', 0.5));
      m.renderOrder = 6;
      root.add(m);
      slices.push(m);
    }
  }
  const SY = (depthMax: number) => 0.34 / depthMax; // metres of drawing per millimetre of depth
  function layerBox(w: number, y0: number, y1: number, c: string, o: number) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(y1 - y0, 1e-4), 0.04), mat(c, o));
    m.position.set(0, -(y0 + y1) / 2, -0.01);
    layers.add(m);
  }
  const clearLayers = () => { while (layers.children.length) { const c = layers.children[0] as THREE.Mesh; layers.remove(c); c.geometry?.dispose(); } };

  // ---- shared bodies ---------------------------------------------------------------------------------------------------------------
  let rig: Rig | undefined;
  // swd
  const swdG = new THREE.Group();
  // usb
  const usbG = new THREE.Group();
  const hot: THREE.Mesh[] = [];
  const nearM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), basic('#38bdf8', 0.22));
  const farM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), basic('#38bdf8', 0.12));
  const faceM = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1, 0.04), mat('#475569'));
  // hyd
  const water = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.2), mat('#38bdf8', 0.28));
  const waterLines: THREE.Mesh[] = [];
  // ncs
  const ncsObjs: Record<string, THREE.Mesh> = {};

  async function setup() {
    if (mode === 'usd' || mode === 'pbm' || mode === 'hc' || mode === 'swv') buildColumn();
    if (mode === 'swd') {
      root.add(swdG);
    }
    if (mode === 'usb') {
      root.add(usbG);
      usbG.add(nearM, farM, faceM);
      for (let i = 0; i < 6; i++) { const h = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), basic('#fef08a', 0.9)); h.renderOrder = 7; usbG.add(h); hot.push(h); }
    }
    if (mode === 'hyd' || mode === 'ncs') {
      rig = buildRig(await loadParts(bases));
      root.add(rig.root);
      applyDofs(rig, newDofs());
      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
    }
    if (mode === 'hyd') {
      root.add(water);
      for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.004, 0.004), basic(['#dc2626', '#d97706', '#16a34a', '#2563eb'][i], 0.9)); l.renderOrder = 9; root.add(l); waterLines.push(l); }
    }
    if (mode === 'ncs') {
      const sph = (k: string, c: string, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), basic(c, 0.95)); m.renderOrder = 9; root.add(m); ncsObjs[k] = m; };
      sph('wrist', '#16a34a', 0.012); sph('elbow', '#16a34a', 0.012); sph('rec', '#2563eb', 0.012); sph('cts', '#dc2626', 0.02); sph('pulse', '#f97316', 0.016); ncsObjs.pulse.visible = false;
      for (const k of ['n1', 'n2']) { const m = new THREE.Mesh(UNIT, basic('#facc15', 0.95)); m.renderOrder = 8; root.add(m); ncsObjs[k] = m; }
    }
    isReady = true;
    update();
  }

  // ================================================================ ultrasound in depth ===========================================
  function usIntensity(z: number, fat: number, f: 1 | 3, table: 'pp' | 'ksu', gel: boolean) {
    const m = HVL.muscle[table][f];
    const bone = 2 + fat + 40; // depth of the bone surface, mm
    if (z >= bone) return 0;
    let halves = 0;
    halves += Math.min(z, 2) / HVL.skin[f];
    if (z > 2) halves += (Math.min(z, 2 + fat) - 2) / HVL.fat[f];
    if (z > 2 + fat) halves += (z - 2 - fat) / m;
    return (gel ? 1 : 0.001) * Math.pow(0.5, halves);
  }
  function usdView(r: Readout[]) {
    const f = Number(values.freq ?? 1) >= 2 ? 3 : 1;
    const fat = num('fat', 10), tgt = tAnim !== undefined ? 5 + tAnim * 70 : num('target', 30);
    const table = str('table', 'pp') === 'ksu' ? 'ksu' : 'pp';
    const gel = bool('gel', true);
    const DM = 90, sy = SY(DM), bone = 2 + fat + 40;
    clearLayers();
    layerBox(0.22, 0, 2 * sy, '#e2b8a0', 0.95);
    if (fat > 0) layerBox(0.22, 2 * sy, (2 + fat) * sy, '#fde68a', 0.8);
    layerBox(0.22, (2 + fat) * sy, bone * sy, '#b91c1c', 0.45);
    layerBox(0.22, bone * sy, (bone + 10) * sy, '#e9dfc9', 1);
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.04), mat('#475569')); tr.position.set(0, 0.009 + (gel ? 0.0 : 0.012), 0); layers.add(tr);
    if (gel) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, 0.04), mat('#bae6fd', 0.8)); g.position.set(0, 0.002, 0); layers.add(g); }
    slices.forEach((m, i) => {
      const z = ((i + 0.5) / NS) * DM;
      const k = usIntensity(z, fat, f, table, gel);
      m.scale.set(0.05, (DM / NS) * sy, 0.045);
      m.position.set(0, -z * sy, 0.01);
      (m.material as THREE.MeshBasicMaterial).color.copy(color('#7c3aed', '#fde047', k));
      (m.material as THREE.MeshBasicMaterial).opacity = z >= bone ? 0 : 0.1 + 0.85 * k;
    });
    const pts = (ff: 1 | 3) => { const p: [number, number][] = []; for (let z = 0; z <= DM; z += 1.5) p.push([z, +(usIntensity(z, fat, ff, table, gel) * 100).toFixed(1)]); return p; };
    const at = usIntensity(tgt, fat, f, table, gel);
    const half = (ff: 1 | 3) => { for (let z = 0; z < bone; z += 0.5) if (usIntensity(z, fat, ff, table, true) <= 0.5) return z; return NaN; };
    const hv = half(f);
    names[0].set(V(0.075, 0.02, 0.03), gel ? 'Transducer with coupling gel' : 'Transducer with an air gap', true);
    names[1].set(V(0.15, -(2 + fat / 2) * sy, 0.03), fat > 0 ? `Fat ${fat.toFixed(0)} mm` : 'No fat', true);
    names[2].set(V(0.15, -(2 + fat + 20) * sy, 0.03), 'Muscle', true);
    names[3].set(V(0.15, -(bone + 5) * sy, 0.03), 'Bone', true);
    names[4].set(V(-0.2, -tgt * sy, 0.03), `Target at ${tgt.toFixed(0)} mm: ${(at * 100).toFixed(0)}% of the surface intensity`, true);
    const tm = Math.min(tgt, bone - 0.1);
    void tm;
    r.push({ label: 'Frequency', value: `${f} MHz: half-value depths skin ${HVL.skin[f]} mm, fat ${HVL.fat[f]} mm, muscle ${HVL.muscle[table][f]} mm` });
    r.push({ label: 'Coupling', value: gel ? 'Gel between the transducer and the skin: about 0.1 to 0.2% of the beam is reflected' : 'An air gap: about 99.9% of the beam is reflected at the skin, almost nothing enters', tone: gel ? 'ok' : 'bad' });
    r.push({ label: `Intensity at ${tgt.toFixed(0)} mm`, value: tgt >= bone ? 'Beyond the bone surface: the beam does not reach' : `${(at * 100).toFixed(0)}% of the surface intensity`, tone: at < 0.1 ? 'warn' : undefined, bar: { share: at, color: '#facc15' }, curve: { title: 'Ultrasound intensity against depth', x: 'Depth (mm)', y: 'Intensity (% of the surface)', xMin: 0, xMax: DM, yMin: 0, yMax: 100, series: [{ label: '1 MHz', color: '#7c3aed', points: pts(1) }, { label: '3 MHz', color: '#d97706', points: pts(3) }], at: [tgt, at * 100] } });
    r.push({ label: 'Depth where the intensity has halved', value: Number.isNaN(hv) ? 'The beam reaches the bone first' : `${hv.toFixed(0)} mm with ${fat.toFixed(0)} mm of fat (${f} MHz)` });
    r.push({ label: 'Bone', value: `The bone surface is at ${bone.toFixed(0)} mm. The reflection at the muscle to bone surface is about 35% on average (a range of 15 to 70%): the beam is drawn as stopping there` });
    r.push({ label: 'Choosing a frequency', value: 'One source: 1 MHz for deeper lesions (3 to 5 cm) and 3 MHz for superficial lesions (2 to 3 cm); another gives the half-value depth as about 4 cm at 1 MHz and about 2 cm at 3 MHz and warns that these averages are not universally accepted and may be much lower in practice' });
    r.push({ label: 'The two sources disagree on muscle', value: 'The half-value depth of muscle is 9 mm (1 MHz) and 3 mm (3 MHz) in one source and 24.6 mm and 8 mm in another: choose between them with the table control. Skin and fat figures are the same or from one source' });
    r.push({ label: 'Evidence', value: 'The source for the depth figures is an educational review, not a systematic review: several claims rest on animal, laboratory or older studies, anti-inflammatory effects were not demonstrated in the studies cited, and micromassage has little if any hard evidence' });
    r.push({ label: 'What is drawn', value: 'The layers are drawn from the thickness chosen (the atlas has no skin or fat); the muscle is 40 mm thick here; intensities are the half-value arithmetic and ignore scatter and the beam width' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  // ================================================================ ultrasound beam ===============================================
  function usbView(r: Readout[]) {
    const f = Number(values.freq ?? 1) >= 2 ? 3 : 1;
    // playing widens the transducer from 10 to 40 mm (longer near field, narrower far field)
    const D = tAnim !== undefined ? 10 + 30 * tAnim : num('diam', 25), bnr = num('bnr', 5), I0 = num('inten', 1), duty = clamp(Number(values.duty ?? 100), 5, 100);
    const lambda = (SOUND_SPEED / (f * 1e6)) * 1000; // mm
    const N = (D * D) / (4 * lambda); // near field length (mm), exact for a circular source
    const theta = Math.asin(Math.min(1, (1.22 * lambda) / D)); // far field spread (half angle)
    const sx = 0.001, sl = 0.003; // metres per mm along the beam and across it (across is stretched three times)
    // the beam lies along +x from x = 0
    faceM.position.set(-0.004, 0, 0);
    faceM.scale.set(1, D * sl, 1);
    nearM.rotation.z = -Math.PI / 2;
    nearM.position.set(0, 0, 0);
    nearM.scale.set((D / 2) * sl, N * sx, (D / 2) * sl);
    const farLen = Math.max(150, N * 0.6);
    const r1 = (D / 2) * sl, r2 = ((D / 2) + farLen * Math.tan(theta)) * sl;
    farM.geometry.dispose();
    farM.geometry = new THREE.CylinderGeometry(r2, r1, farLen * sx, 24, 1, true).translate(0, (farLen * sx) / 2, 0);
    farM.rotation.z = -Math.PI / 2;
    farM.position.set(N * sx, 0, 0);
    farM.scale.set(1, 1, 1);
    const nh = Math.min(6, Math.max(1, Math.round(1 + (bnr - 1) * 1.2)));
    hot.forEach((h, i) => {
      h.visible = i < nh;
      const ph = (i + 1) / (nh + 1);
      h.position.set(N * sx * (0.15 + 0.8 * ph), (i % 2 ? 1 : -1) * (D / 2) * sl * 0.3 * (i % 3) * 0.6, 0);
      const s = (0.003 + 0.004 * clamp((bnr - 1) / 5, 0, 1));
      h.scale.set(s, s, s);
    });
    const avg = I0 * (duty / 100), peak = I0 * bnr;
    const per = 2 / (duty / 100); // ms: the pulse is 2 ms long in the sources
    const pts: [number, number][] = [];
    for (let t = 0; t <= 20.001; t += 0.1) { const on = duty >= 100 || (t % per) < 2; pts.push([+t.toFixed(1), on ? I0 : 0]); }
    names[0].set(V(-0.01, (D / 2) * sl + 0.02, 0.03), `Transducer face ${D.toFixed(0)} mm`, true);
    names[1].set(V(N * sx * 0.5, -(D / 2) * sl - 0.03, 0.03), `Near field ${N.toFixed(0)} mm: uneven, with hot spots`, true);
    names[2].set(V(N * sx + farLen * sx * 0.45, (D / 2) * sl + farLen * Math.tan(theta) * sl * 0.8 + 0.02, 0.03), 'Far field: spreads out', true);
    r.push({ label: 'Wavelength', value: `${lambda.toFixed(2)} mm (speed of sound ${SOUND_SPEED} m/s in soft tissue divided by ${f} MHz)` });
    r.push({ label: 'Near field length (exact: diameter squared / 4 x wavelength)', value: `${N.toFixed(0)} mm for a ${D.toFixed(0)} mm transducer at ${f} MHz`, tone: N > 200 ? 'warn' : undefined });
    r.push({ label: 'Far field spread (half angle)', value: `${((theta * 180) / Math.PI).toFixed(1)}° (sin of the angle = 1.22 x wavelength / diameter)` });
    r.push({ label: 'Beam non-uniformity ratio', value: `${bnr.toFixed(1)}: the highest intensity is ${bnr.toFixed(1)} times the average; ${bnr.toFixed(1)} x ${I0.toFixed(1)} = ${peak.toFixed(1)} W/cm² at a hot spot`, tone: peak > 3 ? 'bad' : bnr > 4 ? 'warn' : 'ok' });
    r.push({ label: 'Set intensity and duty cycle', value: `${I0.toFixed(1)} W/cm² at ${duty.toFixed(0)}% on: time-averaged ${avg.toFixed(2)} W/cm²` , curve: { title: 'Ultrasound output over 20 ms', x: 'Time (ms)', y: 'Intensity (W/cm²)', xMin: 0, xMax: 20, yMin: 0, yMax: Math.max(3, I0 * 1.1), series: [{ label: 'Output', color: '#2563eb', points: pts }] } });
    r.push({ label: 'Heating', value: duty >= 100 ? 'Continuous: thermal effects above about 0.5 W/cm²; below that it is a non-thermal dose' : duty <= 10 ? 'About 10% (1:9): no heating' : duty <= 20 ? 'About 20% (1:4): minimal heating' : duty <= 25 ? 'About 25% (1:3): mild heating' : 'About 33 to 50% (1:2, 1:1): moderate heating' });
    r.push({ label: 'Limits quoted', value: 'An intensity above about 2.5 to 3 W/cm² is too high; an effective dose is often 1.5 W/cm² or less; pulses are 2 ms long and the 1:3 and 1:4 ratios are used for acute lesions; 1:9 and 1:20 are not supported by the literature (one source)' });
    r.push({ label: 'The effective radiating area', value: 'The part of the transducer face that actually emits: smaller than the face, and a source notes that its variability at 1 MHz changes the intensity delivered; the treated area should be larger than it. No figure is drawn' });
    r.push({ label: 'What is drawn', value: 'The near and far fields are drawn to scale along the beam and three times wider across it; the number and place of the hot spots are a drawing; the beam uniformity ratio of most applicators is about 4 to 6' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  // ================================================================ shortwave diathermy ===========================================
  function swdView(r: Readout[]) {
    const ind = str('swd', 'cap') === 'ind', fat = num('fat', 10), pw = (tAnim !== undefined ? 100 * tAnim : num('power', 60)) / 100; // playing turns the power up
    while (swdG.children.length) { const c = swdG.children[0] as THREE.Mesh; swdG.remove(c); c.geometry?.dispose(); }
    const R = 0.11, s = 0.004;
    const ring = (rad: number, c: string, o: number, dz = 0, emissive?: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.02, 48), mat(c, o)); m.rotation.x = Math.PI / 2; m.position.z = dz; if (emissive !== undefined) { (m.material as THREE.MeshStandardMaterial).emissive.set('#ef4444'); (m.material as THREE.MeshStandardMaterial).emissiveIntensity = emissive; } swdG.add(m); return m; };
    const skinR = R, fatR = R - 0.002, musR = R - 0.002 - fat * s;
    // rises in temperature (degrees C): the fat and the muscle at 4 to 5 cm are the figures quoted in one source; the split by mode is a teaching value
    const dFat = (ind ? 0.1 : 1) * 15 * pw, dMus = (ind ? 1 : 0.33) * 5 * pw;
    ring(skinR, '#e2b8a0', 1, -0.002);
    ring(fatR, '#fde68a', 1, 0, clamp(dFat / 15, 0, 1) * 0.9);
    ring(Math.max(musR, 0.01), '#b91c1c', 1, 0.002, clamp(dMus / 6, 0, 1) * 0.9);
    const bone = ring(0.014, '#e9dfc9', 1, 0.004); bone.position.set(0.0, 0.01, 0.004);
    if (!ind) {
      for (const sg of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.15, 0.03), mat('#475569')); p.position.set(sg * (R + 0.03), 0, 0); swdG.add(p); const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.15, 0.03), mat('#e5e7eb')); sp.position.set(sg * (R + 0.015), 0, 0); swdG.add(sp); }
      for (let i = -3; i <= 3; i++) { const l = new THREE.Mesh(UNIT, basic('#facc15', 0.8)); place(l, V(-R - 0.01, i * 0.025, 0.02), V(R + 0.01, i * 0.025, 0.02), 0.0012); l.renderOrder = 8; swdG.add(l); }
    } else {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(R + 0.02, 0.005, 12, 64), mat('#475569')); coil.position.z = 0.0; swdG.add(coil);
      for (const rr of [0.04, 0.065, 0.09]) { const e = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0012, 8, 48), basic('#facc15', 0.85)); e.position.z = 0.02; e.renderOrder = 8; swdG.add(e); }
    }
    names[0].set(V(ind ? 0.0 : R + 0.07, ind ? R + 0.07 : 0.0, 0.03), ind ? 'Coil (induction): circular currents in the limb' : 'Condenser plates (capacitive): the field passes through', true);
    names[1].set(V(-R - 0.08, 0.04, 0.03), `Fat ${fat.toFixed(0)} mm: ${(33 + dFat).toFixed(0)} °C`, true);
    names[2].set(V(-R - 0.08, -0.03, 0.03), `Muscle: ${(34 + dMus).toFixed(1)} °C`, true);
    names[3].set(V(0.0, 0.0, 0.03), 'Bone', true);
    r.push({ label: 'Method', value: ind ? 'Inductive (coil): the changing magnetic field induces circular (eddy) currents, which heat tissue with a high water content, such as muscle' : 'Capacitive (condenser plates): the limb lies between two plates as in a capacitor; the electric field heats tissue of low water content, such as fat' });
    r.push({ label: 'Frequency', value: '27.12 MHz, a wavelength of about 11 m (the usual shortwave frequency)' });
    r.push({ label: 'Temperature rise in the fat', value: `${dFat.toFixed(1)} °C (${(33 + dFat).toFixed(0)} °C from 33 °C)`, tone: 33 + dFat > 45 ? 'warn' : undefined, bar: { share: clamp(dFat / 15, 0, 1), color: '#f59e0b' } });
    r.push({ label: 'Temperature rise in the muscle', value: `${dMus.toFixed(1)} °C (${(34 + dMus).toFixed(1)} °C from 34 °C)`, tone: 34 + dMus > 45 ? 'warn' : undefined, bar: { share: clamp(dMus / 6, 0, 1), color: '#dc2626' } });
    r.push({ label: 'Figures quoted', value: 'One source says shortwave diathermy can raise the subcutaneous fat by 15 °C and the muscle at 4 to 5 cm by 4 to 6 °C; the target tissue temperature is 40 to 45 °C with only comfortable warmth felt; treatment takes 20 to 30 minutes at the lowest power the person tolerates' });
    r.push({ label: 'Do not use', value: 'Malignancy, loss of feeling, metal implants or metal touching the skin, pacemakers, pregnancy, active menstruation, moist dressings, poor circulation, the growth plates of children; the most common harm is a burn (the same source)' });
    r.push({ label: 'Evidence', value: 'The source gives no study results or effect sizes: the benefits (warmth, pain relief, muscle relaxation) are described as physiological effects without references' });
    r.push({ label: 'What is teaching', value: 'The split of the quoted rises between the capacitive and the inductive method, the starting temperatures, and the layer thicknesses are teaching values; the atlas has no skin or fat, so the rings are drawn from the thickness chosen' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  // ================================================================ laser (photobiomodulation) ====================================
  const LOSS: Record<string, number> = { '660': 0.14, '780': 0.11, '808': 0.1 }; // per mm: 11% is the simulated average; the split by wavelength is a teaching trend
  function pbmView(r: Readout[]) {
    const wl = ['660', '780', '808'].includes(str('wl', '808')) ? str('wl', '808') : '808';
    const D0 = num('dose', 4), P = num('power', 15.6), tgt = tAnim !== undefined ? tAnim * 40 : num('depth', 10);
    const DM = 40, sy = SY(DM), loss = LOSS[wl];
    clearLayers();
    layerBox(0.22, 0, 2 * sy, '#e2b8a0', 0.95);
    layerBox(0.22, 2 * sy, 10 * sy, '#fde68a', 0.8);
    layerBox(0.22, 10 * sy, DM * sy, '#b91c1c', 0.45);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.04), mat('#7c3aed')); lens.position.set(0, 0.008, 0); layers.add(lens);
    const dose = (z: number) => D0 * Math.pow(1 - loss, z);
    slices.forEach((m, i) => {
      const z = ((i + 0.5) / NS) * DM;
      const k = dose(z) / D0;
      m.scale.set(0.03, (DM / NS) * sy, 0.045);
      m.position.set(0, -z * sy, 0.01);
      (m.material as THREE.MeshBasicMaterial).color.copy(color(wl === '660' ? '#7f1d1d' : '#4c1d95', wl === '660' ? '#f87171' : '#fecaca', k));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.85 * k;
    });
    const seconds = (D0 / P) * 1000; // J/cm2 divided by W/cm2
    const pts: [number, number][] = [];
    for (let z = 0; z <= DM; z += 1) pts.push([z, +dose(z).toFixed(3)]);
    names[0].set(V(0.08, 0.02, 0.03), `Laser applicator, ${wl} nm`, true);
    names[1].set(V(-0.19, -tgt * sy, 0.03), `Dose at ${tgt.toFixed(0)} mm: ${dose(tgt).toFixed(2)} J/cm²`, true);
    names[2].set(V(0.15, -6 * sy, 0.03), 'Skin and fat (drawn)', true);
    names[3].set(V(0.15, -25 * sy, 0.03), 'Muscle', true);
    const limit = P > 10 ? 480 : 600;
    r.push({ label: 'Wavelength', value: `${wl} nm (the simulated study used 660, 780 and 808 nm); light of a longer wavelength is drawn as reaching deeper (a teaching trend: the loss per millimetre is ${(loss * 100).toFixed(0)}% here)` });
    r.push({ label: 'Dose at the surface', value: `${D0.toFixed(1)} J/cm² (simulated effective doses ranged from 0.38 to 9.37 J/cm²)` });
    r.push({ label: `Dose at ${tgt.toFixed(0)} mm`, value: `${dose(tgt).toFixed(2)} J/cm², ${((dose(tgt) / D0) * 100).toFixed(0)}% of the surface dose`, bar: { share: dose(tgt) / D0, color: '#dc2626' }, curve: { title: 'Laser dose against depth', x: 'Depth (mm)', y: 'Dose (J/cm²)', xMin: 0, xMax: DM, yMin: 0, yMax: Math.max(10, D0 * 1.05), series: [{ label: `${wl} nm`, color: '#dc2626', points: pts }], at: [tgt, dose(tgt)] } });
    r.push({ label: 'Time (exact: dose / power density)', value: `${D0.toFixed(1)} J/cm² / ${P.toFixed(1)} mW/cm² = ${seconds.toFixed(0)} s (${(seconds / 60).toFixed(1)} min)`, tone: seconds > limit ? 'warn' : 'ok' });
    r.push({ label: 'Heating limit in the simulation', value: 'At 15.6 mW/cm² the time should not exceed 6 to 8 minutes (480 s), and at 3.1 mW/cm² up to 10 minutes (600 s) kept tissue at or below 40 °C' });
    r.push({ label: 'Average loss', value: 'The simulation found about 11% of the energy lost for each millimetre of tissue, so the dose at the target is far below the dose at the skin; report the dose in joules, watts, W/cm² and J/cm²' });
    r.push({ label: 'The source', value: 'A 2025 computer simulation (a finite element model of light in tissue), not a trial in people; its doses are described as consistent with the World Association for Laser Therapy recommendations. The evidence for the clinical benefit of laser is not reviewed here' });
    r.push({ label: 'What is teaching', value: 'The split of the loss by wavelength, the layers (skin and fat drawn 10 mm) and the slice drawing are teaching values; the real loss depends on skin colour, fat, and the beam' });
    r.push({ label: 'Note', value: SCOPE_NOTE + '; eye protection is needed with a laser' });
  }

  // ================================================================ heat and cold ================================================
  const ALPHA = 1.4e-7; // thermal diffusivity of tissue, m2/s (a teaching value)
  function hcTemp(agent: string, zMm: number, minutes: number, fat: number) {
    const T0 = 34, Ts = agent === 'cold' ? 5 : 45;
    const zeff = (zMm + 0.5 * fat) / 1000; // fat is drawn as extra distance: it conducts heat poorly (teaching)
    const t = Math.max(minutes * 60, 1);
    return T0 + (Ts - T0) * erfc(zeff / (2 * Math.sqrt(ALPHA * t)));
  }
  function hcView(r: Readout[]) {
    const agent = str('agent', 'cold') === 'hot' ? 'hot' : 'cold';
    const fat = num('fat', 10), tgt = num('depth', 15), min = tAnim !== undefined ? 1 + tAnim * 29 : num('min', 15);
    const DM = 60, sy = SY(DM);
    clearLayers();
    layerBox(0.22, 0, 2 * sy, '#e2b8a0', 0.4);
    if (fat > 0) layerBox(0.22, 2 * sy, (2 + fat) * sy, '#fde68a', 0.25);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.04), mat(agent === 'cold' ? '#38bdf8' : '#f97316')); pack.position.set(0, 0.01, 0); layers.add(pack);
    slices.forEach((m, i) => {
      const z = ((i + 0.5) / NS) * DM;
      const T = hcTemp(agent, z, min, fat);
      m.scale.set(0.2, (DM / NS) * sy, 0.045);
      m.position.set(0, -z * sy, 0.01);
      (m.material as THREE.MeshBasicMaterial).color.copy(color('#1d4ed8', '#dc2626', (T - 5) / 40));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.75;
    });
    const T = hcTemp(agent, tgt, min, fat);
    const prof: [number, number][] = []; for (let z = 0; z <= DM; z += 2) prof.push([z, +hcTemp(agent, z, min, fat).toFixed(1)]);
    const ser: [number, number][] = []; for (let t = 0; t <= 30; t += 1) ser.push([t, +hcTemp(agent, tgt, t || 0.2, fat).toFixed(1)]);
    const slow = Math.max(0, 34 - T) * 2; // m/s per degree of cooling (one source: roughly 2 m/s per degree C; another 1.7)
    names[0].set(V(0.09, 0.02, 0.03), agent === 'cold' ? 'Ice pack on the skin' : 'Hot pack on the skin', true);
    names[1].set(V(0.15, -(2 + fat / 2) * sy, 0.03), fat > 0 ? `Fat (skinfold) ${fat.toFixed(0)} mm` : 'No fat', true);
    names[2].set(V(-0.19, -tgt * sy, 0.03), `${tgt.toFixed(0)} mm: ${T.toFixed(1)} °C`, true);
    r.push({ label: 'Agent', value: agent === 'cold' ? 'Ice pack: the skin is held near 5 °C (a teaching value)' : 'Hot pack: the skin is held near 45 °C (a teaching value; the target tissue temperature for heat is 40 to 45 °C)' });
    r.push({ label: `Temperature at ${tgt.toFixed(0)} mm after ${min.toFixed(0)} min`, value: `${T.toFixed(1)} °C (from 34 °C at rest)`, tone: agent === 'hot' && T > 45 ? 'warn' : undefined, curve: { title: 'Temperature at the chosen depth against time', x: 'Time (min)', y: 'Temperature (°C)', xMin: 0, xMax: 30, yMin: 0, yMax: 50, series: [{ label: `${tgt.toFixed(0)} mm deep`, color: agent === 'cold' ? '#2563eb' : '#dc2626', points: ser }], at: [min, T] } });
    r.push({ label: 'Temperature against depth now', value: `The surface ${hcTemp(agent, 0, min, fat).toFixed(0)} °C, 20 mm ${hcTemp(agent, 20, min, fat).toFixed(0)} °C, 40 mm ${hcTemp(agent, 40, min, fat).toFixed(0)} °C`, curve: { title: 'Temperature against depth', x: 'Depth (mm)', y: 'Temperature (°C)', xMin: 0, xMax: DM, yMin: 0, yMax: 50, series: [{ label: `After ${min.toFixed(0)} min`, color: '#7c3aed', points: prof }], at: [tgt, T] } });
    r.push({ label: 'Nerve conduction at this depth', value: agent === 'cold' ? `Slower by about ${slow.toFixed(0)} m/s (about 2 m/s for each degree of cooling; another study found 1.7 m/s per degree of surface temperature)` : 'Faster when warmed (the same relation in reverse)' });
    r.push({ label: 'Study of cooling (6 healthy men)', value: 'A 1 kg ice bag after 30 minutes of cycling returned the rectus femoris to its pre-exercise temperature at 1 cm and 2 cm below the fat in about 7 minutes; without ice it took about 35 and 47 minutes longer; the deeper site always cooled more slowly (about 13.5 minutes longer); the skinfold was 20 to 30 mm and the authors caution that the result may not apply to injured muscle' });
    r.push({ label: 'Fat', value: 'Fat conducts heat poorly, so a thicker layer slows the change in the muscle below it (the study above kept the skinfold constant; the effect of fat is drawn as a teaching value)' });
    r.push({ label: 'What is teaching', value: 'The curves come from a simple diffusion model (a diffusivity of 1.4 x 10^-7 m²/s, fat drawn as extra distance, a fixed surface temperature); they show the trends, not the temperature in a patient' });
    r.push({ label: 'Note', value: SCOPE_NOTE + '; check the skin and the feeling first' });
  }

  // ================================================================ shockwave ====================================================
  function swvField(type: string, z: number, F: number) {
    if (type === 'radial') return Math.exp(-z / 17); // about 10% at 40 mm: the depth the radial wave is said to reach in water (teaching shape)
    return 0.12 + 0.88 * Math.exp(-Math.pow((z - F) / 8, 2)); // a focused wave concentrates its energy at the focus (teaching shape)
  }
  function swvView(r: Readout[]) {
    const type = str('type', 'radial') === 'focused' ? 'focused' : 'radial';
    const F = num('focus', 40), tgt = tAnim !== undefined ? 5 + 75 * tAnim : num('target', 30), // playing moves the target deeper
      E = num('energy', 0.2), n = num('pulses', 1500), hz = num('rate', 8);
    const DM = 90, sy = SY(DM);
    clearLayers();
    layerBox(0.3, 0, DM * sy, '#b91c1c', 0.3);
    const ap = new THREE.Mesh(new THREE.BoxGeometry(type === 'radial' ? 0.05 : 0.09, 0.024, 0.04), mat('#475569')); ap.position.set(0, 0.012, 0); layers.add(ap);
    slices.forEach((m, i) => {
      const z = ((i + 0.5) / NS) * DM;
      const k = swvField(type, z, F);
      const w = type === 'radial' ? 0.04 + z * 0.0012 : Math.max(0.012, Math.abs(z - F) * 0.0022 + 0.012);
      m.scale.set(w, (DM / NS) * sy, 0.045);
      m.position.set(0, -z * sy, 0.01);
      (m.material as THREE.MeshBasicMaterial).color.copy(color('#4c1d95', '#fde047', k));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.8 * k;
    });
    const prof: [number, number][] = []; for (let z = 0; z <= DM; z += 1.5) prof.push([z, +(swvField(type, z, F) * 100).toFixed(1)]);
    const at = swvField(type, tgt, F);
    const seconds = n / hz;
    names[0].set(V(0.1, 0.02, 0.03), type === 'radial' ? 'Radial applicator (pressure wave from the tip)' : 'Focused applicator (waves converge)', true);
    names[1].set(V(-0.19, -tgt * sy, 0.03), `Target at ${tgt.toFixed(0)} mm: ${(at * 100).toFixed(0)}% of the peak`, true);
    if (type === 'focused') names[2].set(V(0.17, -F * sy, 0.03), `Focus at ${F.toFixed(0)} mm`, true);
    r.push({ label: 'Type', value: type === 'radial' ? 'Radial: the energy is greatest at the skin under the applicator and falls with depth (reported to reach about 40 mm in water)' : 'Focused: the waves converge so that the energy is greatest at the focus, deeper in the tissue (reported to reach about twice as far as the radial wave), and affect a smaller area' });
    r.push({ label: `Energy at ${tgt.toFixed(0)} mm`, value: `${(at * 100).toFixed(0)}% of the peak`, bar: { share: at, color: '#facc15' }, tone: at < 0.2 ? 'warn' : 'ok', curve: { title: 'Shockwave energy against depth (a teaching shape)', x: 'Depth (mm)', y: 'Energy (% of the peak)', xMin: 0, xMax: DM, yMin: 0, yMax: 100, series: [{ label: type === 'radial' ? 'Radial' : 'Focused', color: '#7c3aed', points: prof }], at: [tgt, at * 100] } });
    r.push({ label: 'Session (exact arithmetic)', value: `${n.toFixed(0)} pulses at ${hz.toFixed(0)} Hz = ${seconds.toFixed(0)} s; ${n.toFixed(0)} x ${E.toFixed(2)} mJ/mm² = ${(n * E).toFixed(0)} mJ/mm² delivered in all (the trial used 0.02 to 0.60 mJ/mm², 8 Hz and 1500 pulses)` });
    r.push({ label: 'Trial (60 people with coccyx pain, sham-controlled)', value: 'Focused, radial and sham groups of 20: at 4 weeks the pain score was worse in the focused group (7.4) than the radial (6.7); at 16 weeks the disability score was 33.6 (focused), 21.8 (radial) and 39.8 (sham); at 8 and 16 weeks only radial was significantly better than sham for pain; the authors note a small sample and a sex split reported inconsistently in the paper' });
    r.push({ label: 'Mechanism', value: 'Uncertain: the paper lists anti-inflammatory effects, growth factors (TGF-beta 1, IGF-1) and new vessel growth as ideas, none tested. This is one trial of one condition: it does not show that one type is better in general' });
    r.push({ label: 'What is teaching', value: 'The energy against depth for each type is a drawn shape with the stated depths (about 40 mm, and twice that); the real field depends on the device, the gel and the tissue' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  // ================================================================ hydrotherapy =================================================
  function hydView(r: Readout[]) {
    const rg = rig!;
    const h = (tAnim !== undefined ? 10 + 140 * tAnim : num('level', 100)) / 100; // water level above the floor, metres (playing fills the pool)
    const mass = num('mass', 70);
    const floor = rg.floorY;
    const c7 = rg.marks.c7.y - floor, xi = c7 - 0.2, asis = rg.hipMid.y - floor + 0.05;
    const wbAt = (y: number) => {
      const P: [number, number][] = [[0, 100], [asis, 50], [xi, 33], [c7, 10], [c7 + 0.2, 5]];
      for (let i = 1; i < P.length; i++) if (y <= P[i][0]) return P[i - 1][1] + ((y - P[i - 1][0]) / (P[i][0] - P[i - 1][0])) * (P[i][1] - P[i - 1][1]);
      return P[P.length - 1][1];
    };
    const wb = wbAt(h);
    water.scale.set(1.2, Math.max(h, 0.001), 1.2);
    water.position.set(0, floor + h / 2, 0);
    [c7, xi, asis, h].forEach((y, i) => { const l = waterLines[i]; l.position.set(0.25, floor + y, 0.25); l.visible = i < 3 || false; });
    waterLines[3].visible = false;
    const pkPa = (1000 * 9.81 * h) / 1000, mmHg = pkPa * 7.5006;
    names[0].set(V(0.65, floor + h, 0.6), `Water surface ${(h * 100).toFixed(0)} cm`, true);
    names[1].set(V(0.4, floor + c7, 0.25), 'C7 level (neck)', true);
    names[2].set(V(0.4, floor + xi, 0.25), 'Xiphoid level (chest)', true);
    names[3].set(V(0.4, floor + asis, 0.25), 'ASIS level (waist)', true);
    r.push({ label: 'Water depth', value: `${(h * 100).toFixed(0)} cm: ${h < asis ? 'below the waist' : h < xi ? 'between the waist and the chest' : h < c7 ? 'between the chest and the neck' : 'at the neck or higher'}` });
    r.push({ label: 'Weight carried by the legs', value: `${wb.toFixed(0)}% of body weight, about ${((wb / 100) * mass).toFixed(0)} kg of ${mass.toFixed(0)} kg`, bar: { share: wb / 100, color: '#16a34a' }, tone: wb < 35 ? 'ok' : undefined });
    r.push({ label: 'Buoyancy (exact principle)', value: `Upthrust = the weight of the water displaced: about ${(((100 - wb) / 100) * mass).toFixed(0)} kg of the ${mass.toFixed(0)} kg is carried by the water at this depth` });
    r.push({ label: 'Hydrostatic pressure at the feet (exact: density x gravity x depth)', value: `${pkPa.toFixed(1)} kPa, about ${mmHg.toFixed(0)} mmHg at ${(h * 100).toFixed(0)} cm`, tone: undefined });
    r.push({ label: 'Values quoted for standing in water', value: 'About 10% of body weight at the neck (C7), 33% at the xiphoid and 50% at the ASIS (lecture notes). A study of 18 people measured several levels; its abstract gives only the earlier 10% figure for neck depth, so the full values were not seen' });
    r.push({ label: 'Between the quoted levels', value: 'The weight is drawn as a straight line between the quoted levels (100% on the floor to 50% at the ASIS): this is a teaching assumption, not measured' });
    r.push({ label: 'Pressure and breathing', value: 'The lecture notes link hydrostatic pressure to improved respiratory muscle work; the pressure itself is physics and is shown above' });
    r.push({ label: 'What is drawn', value: 'The levels on the body are approximate heights from the rig (the xiphoid is drawn 20 cm below C7 and the ASIS 5 cm above the hip joint); the water is a transparent box' });
    r.push({ label: 'Note', value: SCOPE_NOTE + '; check the wound, heart, chest and the person\'s ability to stand safely before pool work' });
  }

  // ================================================================ nerve conduction study =======================================
  function ncsView(r: Readout[]) {
    const rg = rig!;
    const site = ['wrist', 'elbow', 'both'].includes(str('site', 'both')) ? str('site', 'both') : 'both';
    const cts = bool('cts', false), T = num('temp', 33);
    const arm = rg.arms[0];
    const el = arm.fore.getWorldPosition(V()), wr = arm.hand.getWorldPosition(V());
    const rec = wr.clone().add(V(0.01, -0.07, 0.02));
    const dist = el.distanceTo(wr) * 100; // cm, along the forearm (a straight line)
    const vel = 58 + 2 * (T - 33); // m/s: a teaching value with the quoted 2 m/s per degree
    const dml = 3.4 * (58 / vel) + (cts ? 1.4 : 0); // distal motor latency, ms
    const lat = dml + (dist / 100 / vel) * 1000; // elbow latency
    const mcv = dist / 100 / ((lat - dml) / 1000);
    ncsObjs.wrist.position.copy(wr); ncsObjs.elbow.position.copy(el); ncsObjs.rec.position.copy(rec);
    ncsObjs.cts.position.copy(wr); ncsObjs.cts.visible = cts;
    ncsObjs.wrist.visible = site !== 'elbow'; ncsObjs.elbow.visible = site !== 'wrist';
    place(ncsObjs.n1, el, wr, 0.003); place(ncsObjs.n2, wr, rec, 0.003);
    // playing: the impulse (orange) runs from the stimulating electrode down the nerve to the muscle, slowed many times so it can be seen
    ncsObjs.pulse.visible = tAnim !== undefined;
    if (tAnim !== undefined) {
      const from = site === 'wrist' ? wr : el;
      const a = from.distanceTo(wr), b = wr.distanceTo(rec), u = tAnim * (a + b);
      ncsObjs.pulse.position.copy(u < a ? from.clone().lerp(wr, a > 0 ? u / a : 1) : wr.clone().lerp(rec, b > 0 ? (u - a) / b : 1));
    }
    const trace = (L: number): [number, number][] => { const p: [number, number][] = []; for (let t = 0; t <= 14; t += 0.2) { const x = (t - L) / 1.6; p.push([+t.toFixed(1), t < L ? 0 : +(-8 * Math.exp(-x * x * 0.5) * (x < 0 ? 1 : 1) + (x > 1.5 ? 1.5 * Math.exp(-(x - 1.5)) : 0)).toFixed(2)]); } return p; };
    const ser: { label: string; color: string; points: [number, number][] }[] = [];
    if (site !== 'elbow') ser.push({ label: `Wrist: ${dml.toFixed(1)} ms`, color: '#16a34a', points: trace(dml) });
    if (site !== 'wrist') ser.push({ label: `Elbow: ${lat.toFixed(1)} ms`, color: '#2563eb', points: trace(lat) });
    names[0].set(wr.clone(), 'Stimulating electrode at the wrist', true);
    names[1].set(el.clone(), 'Stimulating electrode at the elbow', true);
    names[2].set(rec.clone(), 'Recording electrode over the abductor pollicis brevis', true);
    r.push({ label: 'Skin temperature', value: `${T.toFixed(0)} °C (the study kept the skin at 32 to 34 °C): about 2 m/s of velocity is lost for each degree of cooling`, tone: T < 32 ? 'warn' : 'ok' });
    r.push({ label: 'Distal motor latency (wrist to muscle)', value: `${dml.toFixed(1)} ms${dml >= 4.2 ? ': at or above 4.2 ms, one of the criteria for carpal tunnel syndrome in the study' : ''}`, tone: dml >= 4.2 ? 'bad' : 'ok', curve: { title: 'The muscle response after a stimulus', x: 'Time (ms)', y: 'Response (mV, drawn)', xMin: 0, xMax: 14, yMin: -10, yMax: 4, series: ser } });
    r.push({ label: 'Distance, wrist to elbow (from the rig)', value: `${dist.toFixed(0)} cm` });
    r.push({ label: 'Motor conduction velocity (exact: distance / the difference in latency)', value: `${dist.toFixed(0)} cm / (${lat.toFixed(1)} - ${dml.toFixed(1)} ms) = ${mcv.toFixed(0)} m/s`, bar: { share: clamp(mcv / 70, 0, 1), color: '#2563eb' } });
    r.push({ label: 'Carpal tunnel syndrome', value: cts ? 'Drawn: the delay is in the segment under the wrist (a longer distal latency), so the forearm velocity is unchanged' : 'Not drawn: switch it on to see the distal latency lengthen' });
    r.push({ label: 'Criteria used in the study', value: 'Carpal tunnel syndrome was defined by a sensory distal latency of 3.6 ms or more, a sensory velocity of 40 m/s or less, or a distal motor latency of 4.2 ms or more; the motor recording was over the abductor pollicis brevis with the wrist stimulus 8 cm away; skin temperature 32 to 34 °C (a study of 100 healthy and 64 carpal tunnel hands)' });
    r.push({ label: 'What is teaching', value: 'The resting latency (3.4 ms) and the forearm velocity (58 m/s) are typical teaching values: the study gave criteria, not normal values; the response shape is drawn; the distance follows the rig\'s forearm' });
    r.push({ label: 'Note', value: SCOPE_NOTE });
  }

  function update() {
    if (!isReady) return;
    hideNames();
    const r: Readout[] = [];
    if (mode === 'usd') usdView(r);
    else if (mode === 'usb') usbView(r);
    else if (mode === 'swd') swdView(r);
    else if (mode === 'pbm') pbmView(r);
    else if (mode === 'hc') hcView(r);
    else if (mode === 'swv') swvView(r);
    else if (mode === 'hyd') hydView(r);
    else ncsView(r);
    out = r;
  }

  void setup();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? clamp((t % 5) / 5, 0, 1) : undefined; update(); },
    readouts: () => out,
  };
}
