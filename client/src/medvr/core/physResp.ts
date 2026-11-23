// Physiology P7: drawn respiratory models. All adjustable values are teaching models, not diagnostic tools.
import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { asset, tubeAlong } from './physCirc';
import * as R from './physRespModel';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const num = (v: PlayValues, k: string, d: number, a: number, b: number) => clamp(Number(v[k] ?? d), a, b);
const mat = (color: number, opacity = 1) => new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.85, roughness: 0.62 });
const sphere = (root: THREE.Group, color: number, pos: [number, number, number], scale: [number, number, number], opacity = 1) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), mat(color, opacity));
  m.position.set(...pos); m.scale.set(...scale); root.add(m); return m;
};
const tube = (root: THREE.Group, points: THREE.Vector3[], radius: number, color: number, opacity = 1) => {
  const m = tubeAlong(points, radius, color, opacity); root.add(m); return m;
};
const f0 = (x: number) => String(Math.round(x));
const f1 = (x: number) => x.toFixed(1);

export async function buildPhysResp(_base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'mechanics');
  const root = new THREE.Group();
  const redraw = { now: () => {} };
  const labels: THREE.Object3D[] = [];
  const tag = (at: THREE.Vector3, text: string) => { const m = nameTag('#475569'); m.set(at, text); root.add(m.object); labels.push(m.object); };
  const addLine = (a: THREE.Vector3, b: THREE.Vector3, color = 0x64748b, radius = 0.003) => tube(root, [a, b], radius, color);

  if (mode === 'mechanics') {
    const left = sphere(root, 0xf9a8d4, [-0.09, 0.02, 0], [0.075, 0.16, 0.045], 0.78);
    const right = sphere(root, 0xf9a8d4, [0.09, 0.02, 0], [0.075, 0.16, 0.045], 0.78);
    addLine(V(0, 0.24), V(0, -0.1), 0x94a3b8, 0.004);
    const diaphragm = sphere(root, 0xfbbf24, [0, -0.18, 0], [0.2, 0.025, 0.055]);
    tag(V(-0.23, 0.12), 'Lungs'); tag(V(-0.16, -0.22), 'Diaphragm');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const effort = num(v, 'effort', 55, 0, 100), resistance = num(v, 'resistance', 1, 0, 4);
      const breath = t === undefined ? 0 : (Math.sin(t * 2.8) + 1) / 2;
      const expansion = (0.88 + effort / 500) * (0.96 + breath * effort / 900);
      left.scale.set(0.075 * expansion, 0.16 * expansion, 0.045);
      right.scale.set(0.075 * expansion, 0.16 * expansion, 0.045);
      diaphragm.position.y = -0.18 - breath * effort / 900;
      const tv = 250 + (effort * 7.5) / (1 + resistance * 0.32);
      return [{ label: 'Tidal volume (teaching estimate)', value: `${f0(tv)} mL` }, { label: 'Inspiration', value: t === undefined ? 'Paused' : breath > 0.5 ? 'Air in' : 'Air out' }];
    }, redraw);
  }

  if (mode === 'volumes') {
    sphere(root, 0xf9a8d4, [0, 0.04, 0], [0.12, 0.22, 0.06], 0.55);
    const stack: THREE.Mesh[] = [];
    const colors = [0xef4444, 0xf97316, 0xfbbf24, 0x94a3b8];
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.02), mat(colors[i], 0.9)); m.position.set(0.24, -0.13 + i * 0.06, 0.03); root.add(m); stack.push(m); }
    tube(root, [V(-0.19, 0.06), V(-0.28, 0.06), V(-0.28, 0.13), V(-0.2, 0.13)], 0.009, 0x64748b);
    const air = sphere(root, 0x38bdf8, [-0.28, 0.1, 0], [0.025, 0.025, 0.025]);
    tag(V(0.34, 0.1), 'Inspiratory reserve'); tag(V(0.34, 0.04), 'Tidal volume'); tag(V(0.34, -0.02), 'Expiratory reserve'); tag(V(0.34, -0.08), 'Residual volume');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const tv = num(v, 'tidal', 500, 200, 900);
      const irv = num(v, 'irv', 2500, 800, 3500);
      const erv = num(v, 'erv', 1000, 300, 1500);
      const rv = num(v, 'rv', 1200, 700, 1800);
      const vals = [rv, erv, tv, irv], max = 6500;
      for (let i = 0; i < stack.length; i++) { stack[i].scale.y = vals[i] / max * 5.5; stack[i].position.y = -0.13 + i * 0.06; }
      air.position.x = t === undefined ? -0.28 : -0.28 + 0.06 * Math.sin(t * 3);
      return [{ label: 'Vital capacity (IRV + tidal + ERV)', value: `${f0(irv + tv + erv)} mL` }, { label: 'Residual volume', value: `${f0(rv)} mL · not measured by simple spirometry` }];
    }, redraw);
  }

  if (mode === 'ventilation') {
    const airway = tube(root, [V(-0.22, 0.08), V(-0.12, 0.08), V(-0.04, 0.08)], 0.018, 0x38bdf8, 0.85);
    const lung = sphere(root, 0xf9a8d4, [0.12, 0.05, 0], [0.13, 0.17, 0.06], 0.7);
    const dead = sphere(root, 0x94a3b8, [-0.14, 0.08, 0.025], [0.025, 0.025, 0.025]);
    const alveolar = sphere(root, 0xfda4af, [0.19, 0.03, 0.05], [0.07, 0.06, 0.035]);
    tag(V(-0.25, 0.18), 'Conducting airway'); tag(V(0.2, -0.12), 'Gas-exchanging alveoli');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const x = R.ventilation(num(v, 'tidal', 500, 200, 1000), num(v, 'rate', 12, 4, 40), num(v, 'dead', 150, 80, 250));
      const k = 0.78 + x.alveolarL / 25;
      lung.scale.set(0.13 * k, 0.17 * k, 0.06);
      const pulse = t === undefined ? 0 : Math.sin(t * 4) * 0.008;
      dead.position.x = -0.14 + pulse;
      alveolar.position.x = 0.19 + pulse;
      airway.scale.setScalar(1 + Math.min(1, x.alveolarL / 8) * 0.18);
      return [{ label: 'Minute ventilation', value: `${f1(x.minuteL)} L/min` }, { label: 'Alveolar ventilation', value: `${f1(x.alveolarL)} L/min` }, { label: 'Estimated PaCO₂ (fixed production)', value: `${f0(x.estimatedCo2)} mmHg` }];
    }, redraw);
  }

  if (mode === 'exchange') {
    const alv = sphere(root, 0xfda4af, [-0.1, 0.02, 0], [0.16, 0.13, 0.045], 0.84);
    const cap = tube(root, [V(-0.25, -0.12), V(-0.16, -0.16), V(0, -0.16), V(0.18, -0.12)], 0.022, 0x2563eb, 0.86);
    const membrane = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.25, 0.012), mat(0xfbbf24)); membrane.position.set(0.08, 0.01, 0.02); root.add(membrane);
    const oxy = sphere(root, 0xef4444, [-0.08, 0.02, 0.05], [0.012, 0.012, 0.012]);
    const co2 = sphere(root, 0x64748b, [0.16, -0.1, 0.05], [0.012, 0.012, 0.012]);
    addLine(V(-0.12, -0.02, 0.06), V(0.02, -0.1, 0.06), 0xef4444, 0.002);
    addLine(V(0.14, -0.08, 0.06), V(0.03, -0.01, 0.06), 0x64748b, 0.002);
    tag(V(-0.2, 0.2), 'Alveolar air'); tag(V(-0.23, -0.23), 'Pulmonary capillary'); tag(V(0.1, 0.22), 'Respiratory membrane');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const co2p = num(v, 'co2', 40, 20, 80), pao = R.alveolarOxygen(co2p);
      const thick = num(v, 'thickness', 1, 0.5, 3);
      const diffusion = clamp(1 / thick, 0.33, 2);
      const shift = t === undefined ? 0 : 0.018 * Math.sin(t * 2 * diffusion);
      oxy.position.set(-0.08 + shift, 0.02 + shift, 0.05);
      co2.position.set(0.16 - shift, -0.1 + shift, 0.05);
      alv.scale.x = 0.16 * clamp(diffusion, 0.65, 1.4);
      (cap.material as THREE.MeshStandardMaterial).color.setHex(pao < 65 ? 0x64748b : 0x2563eb);
      return [{ label: 'Estimated alveolar PO₂', value: `${f0(pao)} mmHg` }, { label: 'Alveolus-to-venous O₂ gradient', value: `${f0(Math.max(0, pao - 40))} mmHg` }, { label: 'Relative diffusion factor', value: `${f1(diffusion)}× · teaching model` }];
    }, redraw);
  }

  if (mode === 'vq') {
    const alveolus = sphere(root, 0xfda4af, [-0.09, 0.03, 0], [0.15, 0.13, 0.055], 0.82);
    const capillary = tube(root, [V(-0.23, -0.14), V(-0.13, -0.17), V(0.03, -0.17), V(0.18, -0.13)], 0.022, 0x2563eb, 0.84);
    const airDots = Array.from({ length: 5 }, (_, i) => sphere(root, 0x38bdf8, [-0.26 + i * 0.045, 0.03, 0.06], [0.012, 0.012, 0.012]));
    const bloodDots = Array.from({ length: 5 }, (_, i) => sphere(root, 0xef4444, [-0.2 + i * 0.07, -0.17, 0.03], [0.013, 0.013, 0.013]));
    tag(V(-0.22, 0.2), 'Ventilation · air'); tag(V(-0.23, -0.23), 'Perfusion · blood');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const vent = num(v, 'vent', 4.2, 0.1, 10), perf = num(v, 'perf', 5, 0.1, 10);
      const q = R.vqRatio(vent, perf), pulse = t === undefined ? 0 : (t * 0.18) % 1;
      airDots.forEach((m, i) => { m.position.x = -0.27 + ((i / airDots.length + pulse) % 1) * 0.22; });
      bloodDots.forEach((m, i) => { m.position.x = -0.22 + ((i / bloodDots.length + pulse) % 1) * 0.37; });
      alveolus.scale.set(0.12 + Math.min(vent, 8) * 0.004, 0.13, 0.055);
      capillary.material = mat(q.ratio < 0.3 ? 0x64748b : q.ratio > 3 ? 0x7c3aed : 0x2563eb, 0.84);
      return [{ label: 'Ventilation / perfusion', value: `${f2(q.ratio)} · ${q.pattern}` }, { label: 'Interpretation', value: q.ratio < 0.1 ? 'Perfusion with almost no ventilation' : q.ratio > 10 ? 'Ventilation with almost no perfusion' : 'Regional matching varies across the lung' }];
    }, redraw);
  }

  if (mode === 'oxygen') {
    const cell = sphere(root, 0xb91c1c, [0, 0, 0], [0.2, 0.11, 0.06]);
    const sites = Array.from({ length: 4 }, (_, i) => sphere(root, 0xfca5a5, [-0.1 + i * 0.067, 0, 0.07], [0.018, 0.018, 0.018]));
    const oxy = Array.from({ length: 4 }, (_, i) => sphere(root, 0x38bdf8, [-0.1 + i * 0.067, 0.07, 0.07], [0.011, 0.011, 0.011]));
    sphere(root, 0xfbbf24, [0.31, 0, 0], [0.08, 0.12, 0.04], 0.8);
    addLine(V(0.2, 0), V(0.25, 0), 0x64748b, 0.003);
    tag(V(-0.14, 0.2), 'Haemoglobin'); tag(V(0.23, 0.17), 'Tissue');
    return asset(root, labels, preset, (v): Readout[] => {
      const po2 = num(v, 'po2', 100, 0, 160), ph = num(v, 'ph', 7.4, 7, 7.8), s = R.oxygenSaturation(po2, ph);
      const bound = Math.round(s.saturation * 4);
      for (let i = 0; i < sites.length; i++) { sites[i].visible = i >= bound; oxy[i].visible = i < bound; }
      (cell.material as THREE.MeshStandardMaterial).color.setHex(po2 < 40 ? 0x7f1d1d : po2 < 80 ? 0x991b1b : 0xdc2626);
      return [{ label: 'Modelled Hb O₂ saturation', value: `${f0(s.saturation * 100)}% · illustrative curve` }, { label: 'P₅₀ after pH shift', value: `${f1(s.p50)} mmHg` }, { label: 'Effect', value: ph < 7.4 ? 'Lower pH shifts the curve right' : ph > 7.4 ? 'Higher pH shifts the curve left' : 'Reference pH for this model' }];
    }, redraw);
  }

  if (mode === 'transport') {
    const rbc = sphere(root, 0xb91c1c, [-0.07, 0.02, 0], [0.16, 0.1, 0.055]);
    tube(root, [V(-0.25, -0.16), V(-0.08, -0.2), V(0.12, -0.18), V(0.25, -0.12)], 0.035, 0xfca5a5, 0.55);
    const co2 = Array.from({ length: 6 }, (_, i) => sphere(root, 0x64748b, [-0.24 + i * 0.07, -0.13, 0.05], [0.012, 0.012, 0.012]));
    const bicarbonate = Array.from({ length: 6 }, (_, i) => sphere(root, 0x38bdf8, [-0.24 + i * 0.07, -0.2, 0.05], [0.014, 0.014, 0.014]));
    const bound = Array.from({ length: 3 }, (_, i) => sphere(root, 0xfbbf24, [-0.14 + i * 0.07, 0.02, 0.06], [0.018, 0.018, 0.018]));
    tag(V(-0.2, 0.18), 'Red blood cell'); tag(V(0.1, -0.27), 'Plasma');
    return asset(root, labels, preset, (v, t): Readout[] => {
      const load = R.carbonDioxideTransport(num(v, 'load', 1, 0.2, 2));
      const phase = t === undefined ? 0 : (t * 0.16) % 1;
      co2.forEach((m, i) => { m.position.x = -0.24 + ((i / co2.length + phase) % 1) * 0.42; });
      bicarbonate.forEach((m, i) => { m.position.x = -0.24 + ((i / bicarbonate.length + phase * 0.8) % 1) * 0.42; });
      const boundN = Math.round(load.carbamino / Math.max(0.01, load.dissolved + load.carbamino + load.bicarbonate) * bound.length);
      bound.forEach((m, i) => { m.visible = i < boundN; });
      rbc.scale.x = 0.14 + load.carbamino * 0.02;
      return [{ label: 'As bicarbonate', value: `${f0(load.bicarbonate / (load.dissolved + load.carbamino + load.bicarbonate) * 100)}% · teaching partition` }, { label: 'Bound to haemoglobin', value: `${f0(load.carbamino / (load.dissolved + load.carbamino + load.bicarbonate) * 100)}% · teaching partition` }, { label: 'Dissolved in plasma', value: `${f0(load.dissolved / (load.dissolved + load.carbamino + load.bicarbonate) * 100)}% · teaching partition` }];
    }, redraw);
  }

  // Regulation: brainstem feedback to the respiratory muscles, influenced by CO2 and low O2.
  const brain = sphere(root, 0xfbbf24, [0, 0.22, 0], [0.13, 0.1, 0.08]);
  const lungL = sphere(root, 0xf9a8d4, [-0.13, -0.12, 0], [0.075, 0.12, 0.045], 0.78);
  const lungR = sphere(root, 0xf9a8d4, [0.13, -0.12, 0], [0.075, 0.12, 0.045], 0.78);
  const sensor = sphere(root, 0x38bdf8, [0.24, 0.13, 0], [0.045, 0.045, 0.035]);
  addLine(V(0.1, 0.2), V(0.21, 0.15), 0x2563eb, 0.004);
  addLine(V(0, 0.12), V(-0.13, -0.01), 0x2563eb, 0.004);
  addLine(V(0, 0.12), V(0.13, -0.01), 0x2563eb, 0.004);
  tag(V(-0.13, 0.34), 'Brainstem'); tag(V(0.19, 0.23), 'Chemoreceptors'); tag(V(-0.22, -0.29), 'Ventilation changes');
  return asset(root, labels, preset, (v, t): Readout[] => {
    const co2 = num(v, 'co2', 40, 20, 80), po2 = num(v, 'po2', 100, 20, 120), d = R.respiratoryDrive(co2, po2);
    const breath = t === undefined ? 0 : (Math.sin(t * 2.4 * d.index) + 1) / 2;
    const k = 0.82 + d.index * 0.08 + breath * 0.08;
    lungL.scale.set(0.075 * k, 0.12 * k, 0.045); lungR.scale.set(0.075 * k, 0.12 * k, 0.045);
    (sensor.material as THREE.MeshStandardMaterial).color.setHex(po2 < 60 ? 0xf97316 : 0x38bdf8);
    (brain.material as THREE.MeshStandardMaterial).color.setHex(co2 > 45 ? 0xef4444 : 0xfbbf24);
    return [{ label: 'Relative respiratory drive', value: `${f1(d.index)}× · teaching index` }, { label: 'CO₂ contribution', value: `${f1(d.co2Drive)} index units` }, { label: 'Low-O₂ contribution', value: `${f1(d.oxygenDrive)} index units` }];
  }, redraw);
}
