// Physiology P1 (cell and membranes). Benchmark: Guyton and Hall, Textbook of Medical Physiology, 12th ed. (2011),
// chapters 2 to 5, for facts and normal values only, restated in Ossevia's own words; no text, figures or tables from the
// book. Every drawing and graph is Ossevia's own, computed from the equations below.
//   mode 'diffusion'  a membrane between two solutions; net flux from Fick's law, J = P · A · ΔC / Δx (relative units).
//   mode 'osmosis'    a red cell in a chosen bath; water moves until the effective osmolality matches; volume from the
//                     Boyle–van 't Hoff relation with an osmotically inactive share.
//   mode 'transport'  the six routes across a membrane (lipid, channel, carrier, pump, co- and counter-transport):
//                     direction, energy, and rate against concentration (straight line or saturating carrier).
//   mode 'pump'       the sodium–potassium pump cycle (3 Na⁺ out, 2 K⁺ in per ATP) and what happens when it stops.
//   mode 'nernst'     one ion, its two concentrations and temperature; the Nernst potential, E = (RT / zF) ln(Co / Ci).
//   mode 'goldman'    potassium and sodium leaks and the pump; the Goldman–Hodgkin–Katz voltage plus the pump's share.
//   mode 'protein'    a drawn cell: a protein followed from gene to its destination (a short overview).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { PCOL, physArrow, physBox, physTank } from './physFoundation';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const rnd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
const sgn = (x: number, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`;
const HIDDEN = 'Answer hidden until the reveal';

export const CCOL = { na: 0xf59e0b, k: 0x7c3aed, cl: 0x16a34a, ca: 0x0891b2, water: 0x38bdf8, o2: 0xdc2626, glucose: 0xea580c, atp: 0xfacc15, lipid: 0xfcd34d, protein: 0x64748b };
const ION_CSS: Record<string, string> = { na: '#b45309', k: '#6d28d9', cl: '#15803d', ca: '#0e7490' };

/** Many small spheres drawn as one instanced mesh. */
export function dots(color: number, max: number, r = 0.0035) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }), max);
  m.count = 0;
  const M = new THREE.Matrix4();
  return {
    object: m,
    set(pts: THREE.Vector3[]) {
      m.count = Math.min(max, pts.length);
      for (let i = 0; i < m.count; i++) { M.makeTranslation(pts[i].x, pts[i].y, pts[i].z); m.setMatrixAt(i, M); }
      m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** n points scattered in a box (centre c, size s), jiggling with time t. */
export function scatter(n: number, c: THREE.Vector3, s: THREE.Vector3, t: number, seed = 0) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const j = 0.004 * Math.sin(t * 2.3 + i * 1.7 + seed);
    pts.push(V(c.x + (rnd(i, seed + 1) - 0.5) * s.x + j, c.y + (rnd(i, seed + 2) - 0.5) * s.y + j * 0.7, c.z + (rnd(i, seed + 3) - 0.5) * s.z));
  }
  return pts;
}

/** A vertical membrane slab at x = 0: a yellow lipid core between two rows of heads. */
export function membrane(height = 0.2, depth = 0.08, opacity = 0.75) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: CCOL.lipid, transparent: true, opacity, depthWrite: opacity > 0.5 }));
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf97316, transparent: true, opacity: Math.min(0.85, opacity + 0.2), depthWrite: opacity > 0.5 });
  const left = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), headMat), right = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), headMat);
  g.add(core, left, right);
  const api = {
    object: g,
    size(thick: number, h = height, d = depth) {
      core.scale.set(thick, h, d);
      left.scale.set(0.002, h, d); right.scale.set(0.002, h, d);
      left.position.x = -thick / 2 - 0.001; right.position.x = thick / 2 + 0.001;
    },
  };
  api.size(0.008);
  return api;
}

/** A vertical meter for a membrane voltage from −150 to +150 mV, with a zero ring. */
export function voltMeter() {
  const H = 0.2, t = physTank(PCOL.icf, 0.012, H);
  const zero = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0015, 8, 30), new THREE.MeshStandardMaterial({ color: PCOL.edge }));
  zero.rotation.x = Math.PI / 2; zero.position.y = H / 2;
  t.object.add(zero);
  return {
    object: t.object,
    set(mv: number) { t.level(0.5 + clamp(mv, -150, 150) / 300); t.color(mv < 0 ? PCOL.icf : PCOL.bad); },
    top: (mv: number) => V(0, (0.5 + clamp(mv, -150, 150) / 300) * H, 0),
  };
}

/** + and − signs along both faces of a membrane, as many as the voltage asks (inside negative: − on the right). */
export function chargeRows() {
  const plus = dots(0xdc2626, 24, 0.0028), minus = dots(0x1d4ed8, 24, 0.0028);
  const g = new THREE.Group(); g.add(plus.object, minus.object);
  return {
    object: g,
    set(mv: number, gap: number, h = 0.18) {
      const n = Math.round(clamp(Math.abs(mv) / 10, 0, 12));
      const out: THREE.Vector3[] = [], inn: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) { const y = -h / 2 + ((i + 0.5) / n) * h; out.push(V(-gap, y, 0.03)); inn.push(V(gap, y, 0.03)); }
      if (mv < 0) { plus.set(out); minus.set(inn); } else { plus.set(inn); minus.set(out); }
    },
  };
}

// Physical constants for the Nernst and Goldman equations (dots, scatter, membrane, voltMeter, chargeRows, nernst, ghk,
// ION and PUMP_MV are shared with later physiology stages)
const R = 8.314, F = 96485;
export const nernst = (z: number, co: number, ci: number, tC = 37) => ((R * (273.15 + tC)) / (z * F)) * Math.log(co / ci) * 1000;
export const ghk = (pk: number, pna: number, ko: number, ki: number, nao: number, nai: number, tC = 37) =>
  ((R * (273.15 + tC)) / F) * Math.log((pk * ko + pna * nao) / (pk * ki + pna * nai)) * 1000;
// Normal concentrations, mmol/L (Guyton ch. 4 and 5; inside calcium is a teaching value for "about 10⁻⁴ mmol/L")
export const ION = {
  k: { z: 1, name: 'Potassium (K⁺)', short: 'K⁺', ci: 140, co: 4 },
  na: { z: 1, name: 'Sodium (Na⁺)', short: 'Na⁺', ci: 14, co: 142 },
  cl: { z: -1, name: 'Chloride (Cl⁻)', short: 'Cl⁻', ci: 4, co: 103 },
  ca: { z: 2, name: 'Calcium (Ca²⁺)', short: 'Ca²⁺', ci: 0.0001, co: 2.4 },
} as const;
export const PUMP_MV = -4; // the pump's own share of the resting potential in a large nerve fibre (Guyton ch. 5)

// ---------------------------------------------------------------------------------------------------------------------
export async function buildPhysCell(_base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'diffusion')) {
    case 'osmosis': return buildOsmosis(preset);
    case 'transport': return buildTransport(preset);
    case 'pump': return buildPump(preset);
    case 'nernst': return buildNernst(preset);
    case 'goldman': return buildGoldman(preset);
    case 'protein': return buildProtein(preset);
    default: return buildDiffusion(preset);
  }
}

function asset(root: THREE.Group, labels: THREE.Object3D[], start: PlayValues, update: (v: PlayValues, anim: number | undefined) => Readout[]): BuiltAsset {
  let values = start, anim: number | undefined, out: Readout[] = [];
  const run = () => { out = update(values, anim); };
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; run(); },
    animate(t) { anim = t <= 0 ? undefined : t; run(); },
    readouts: () => out,
  };
}

// ---- diffusion (Fick's law) ------------------------------------------------------------------------------------------
const SUBST: Record<string, { name: string; P: number; route: string; color: number }> = {
  o2: { name: 'Oxygen', P: 1, route: 'Dissolves in the lipid layer and crosses it directly', color: CCOL.o2 },
  co2: { name: 'Carbon dioxide', P: 1, route: 'Dissolves in the lipid layer and crosses it directly', color: 0x475569 },
  water: { name: 'Water', P: 0.4, route: 'Mostly through water channels (aquaporins); a little through the lipid', color: CCOL.water },
  na: { name: 'Sodium ions', P: 0.02, route: 'Only through open sodium channels: a charged ion cannot dissolve in the lipid', color: CCOL.na },
  glucose: { name: 'Glucose', P: 0.001, route: 'Hardly at all through the lipid: too large and water-loving. It needs a carrier', color: CCOL.glucose },
};
function buildDiffusion(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const mem = membrane(); root.add(mem.object);
  const hiDots = dots(CCOL.o2, 70), loDots = dots(CCOL.o2, 70), cross = dots(CCOL.o2, 10, 0.0045);
  root.add(hiDots.object, loDots.object, cross.object);
  const net = physArrow(PCOL.edge, 0.004); root.add(net.object);
  const tags = { out: nameTag('#0369a1'), inn: nameTag('#1d4ed8'), mem: nameTag('#b45309'), flux: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const S = SUBST[String(v.sub)] ?? SUBST.o2;
    const hi = clamp(Number(v.hi ?? 10), 0, 20), lo = clamp(Number(v.lo ?? 0), 0, 20);
    const area = clamp(Number(v.area ?? 1), 0.25, 4), thick = clamp(Number(v.thick ?? 1), 0.25, 4);
    const J = (S.P * area * (hi - lo)) / thick; // relative to oxygen across a normal membrane: 10 at a gradient of 10
    const t = anim ?? 0;
    for (const d of [hiDots, loDots, cross]) (d.object.material as THREE.MeshStandardMaterial).color.setHex(S.color);
    const h = 0.2 * Math.sqrt(area), dz = 0.08 * Math.sqrt(area), w = 0.008 * thick;
    mem.size(w, h, dz);
    hiDots.set(scatter(Math.round(hi * 3), V(-0.08, 0, 0), V(0.12, h * 0.9, dz), t, 1));
    loDots.set(scatter(Math.round(lo * 3), V(0.08, 0, 0), V(0.12, h * 0.9, dz), t, 7));
    const nX = Math.round(clamp(Math.abs(J) / 2.5, 0, 10)), dir = Math.sign(J);
    const cp: THREE.Vector3[] = [];
    for (let i = 0; i < nX; i++) {
      const ph = ((t * 0.5 + i / Math.max(1, nX)) % 1); // each crossing molecule goes from one side to the other
      cp.push(V(dir * (-0.03 + 0.06 * ph), (rnd(i, 9) - 0.5) * h * 0.8, (rnd(i, 11) - 0.5) * dz * 0.6));
    }
    cross.set(anim === undefined ? [] : cp);
    const len = 0.02 + 0.07 * clamp(Math.abs(J) / 20, 0, 1);
    net.set(V(-dir * len / 2, h / 2 + 0.025, 0), V(dir * len / 2, h / 2 + 0.025, 0), show && Math.abs(J) > 0.005);
    tags.out.set(V(-0.08, -h / 2 - 0.02, 0), `Outside: ${hi} units`);
    tags.inn.set(V(0.08, -h / 2 - 0.02, 0), `Inside: ${lo} units`);
    tags.mem.set(V(0, -h / 2 - 0.045, 0), `Membrane: ${thick}× as thick, ${area}× the area`);
    tags.flux.set(V(0, h / 2 + 0.045, 0), show ? (Math.abs(J) < 0.005 ? 'No net movement' : `Net flux ${J > 0 ? 'inward' : 'outward'}`) : '');
    const pts: [number, number][] = [];
    for (let x = 0.25; x <= 4.001; x += 0.05) pts.push([x, (S.P * area * Math.abs(hi - lo)) / x]);
    const r: Readout[] = [];
    r.push({ label: 'Substance', value: `${S.name}: ${S.route}` });
    r.push({ label: 'Concentration difference', value: `${Math.abs(hi - lo)} units, ${hi > lo ? 'higher outside' : hi < lo ? 'higher inside' : 'none'}` });
    r.push({ label: 'Net flux (oxygen, normal membrane, difference of 10 = 10)', value: show ? `${Math.abs(J) < 0.005 ? '0' : Math.abs(J).toFixed(Math.abs(J) < 1 ? 3 : 1)} ${Math.abs(J) < 0.005 ? '' : J > 0 ? '(inward)' : '(outward)'}` : HIDDEN,
      bar: show ? { share: clamp(Math.abs(J) / 40, 0, 1), color: '#0f172a' } : undefined });
    r.push({ label: 'Fick\'s law', value: 'Net flux = permeability × area × concentration difference ÷ thickness' });
    if (show) r.push({ label: 'Flux against membrane thickness', value: `${thick}× as thick: ${(1 / thick).toFixed(2)}× the flux`, curve: {
      title: 'Net flux against membrane thickness, other things held', x: 'Thickness (× normal)', y: 'Net flux', xMin: 0.25, xMax: 4,
      yMin: 0, yMax: Math.max(0.01, ...pts.map((p) => p[1])) * 1.05, series: [{ label: S.name, color: '#0f172a', points: pts }], at: [thick, Math.abs(J)], marks: [{ x: 1, label: 'Normal' }] } });
    r.push({ label: 'Guyton values', value: 'Net diffusion rises with the concentration difference, the area, the permeability and the temperature, and falls with membrane thickness and molecular size; fat-soluble gases (oxygen, carbon dioxide, nitrogen) cross the lipid layer itself' });
    r.push({ label: 'On this view', value: 'A drawn membrane. Teaching values: concentrations in arbitrary units and the permeabilities (oxygen 1, water 0.4, sodium through channels 0.02, glucose 0.001)' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { sub: 'o2', hi: 10, lo: 0, area: 1, thick: 1, ...preset }, update);
}

// ---- osmosis and tonicity --------------------------------------------------------------------------------------------
const CELL_OSM = 290, INACTIVE = 0.4, BURST = 1.7; // teaching values: cell osmolality, osmotically inactive share, bursting volume
const BATH: Record<string, { name: string; osm: number; eff: number }> = {
  iso: { name: '0.9% saline', osm: 290, eff: 290 },
  half: { name: '0.45% saline', osm: 145, eff: 145 },
  water: { name: 'Pure water', osm: 0, eff: 0 },
  hyper: { name: '3% saline', osm: 1026, eff: 1026 },
  urea: { name: 'Urea at 290 mOsm', osm: 290, eff: 0 },
  custom: { name: 'A chosen strength of salt', osm: NaN, eff: NaN },
};
const cellVol = (eff: number) => INACTIVE + ((1 - INACTIVE) * CELL_OSM) / Math.max(eff, 1e-3);
function crenated(r: number) {
  const g = new THREE.SphereGeometry(r, 40, 28), p = g.attributes.position as THREE.BufferAttribute, q = V();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); const u = q.clone().normalize();
    const bump = 1 + 0.12 * Math.max(0, Math.sin(u.x * 9) * Math.sin(u.y * 9) * Math.sin(u.z * 9 + 1));
    q.copy(u.multiplyScalar(r * bump)); p.setXYZ(i, q.x, q.y, q.z);
  }
  g.computeVertexNormals();
  return g;
}
function buildOsmosis(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const bath = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.14), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.12, depthWrite: false }));
  const R0 = 0.045;
  const cellMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5, transparent: true, opacity: 0.9 });
  const smooth = new THREE.Mesh(new THREE.SphereGeometry(R0, 40, 28), cellMat), shrunk = new THREE.Mesh(crenated(R0), cellMat);
  const ghost = new THREE.Mesh(new THREE.SphereGeometry(R0, 28, 20), new THREE.MeshStandardMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.25, depthWrite: false }));
  const spill = dots(0xdc2626, 40, 0.003);
  root.add(bath, smooth, shrunk, ghost, spill.object);
  const arrows = [0, 1, 2, 3].map(() => physArrow(CCOL.water, 0.0035));
  for (const a of arrows) root.add(a.object);
  const tags = { cell: nameTag('#b91c1c'), bath: nameTag('#0369a1'), water: nameTag('#0284c7') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const b = BATH[String(v.bath)] ?? BATH.iso;
    const osm = b === BATH.custom ? clamp(Number(v.osm ?? 290), 0, 900) : b.osm, eff = b === BATH.custom ? osm : b.eff;
    const final = cellVol(eff), bursts = final >= BURST;
    const k = anim === undefined ? 1 : clamp((anim % 6) / 4, 0, 1);
    const vol = 1 + (Math.min(final, BURST) - 1) * k, burstNow = bursts && k >= 1;
    const s = Math.cbrt(vol);
    smooth.visible = !burstNow && vol >= 0.93; shrunk.visible = !burstNow && vol < 0.93;
    smooth.scale.setScalar(s); shrunk.scale.setScalar(s / (1 + 0.06));
    ghost.visible = burstNow; ghost.scale.setScalar(Math.cbrt(BURST));
    spill.set(burstNow ? scatter(36, V(0, 0, 0), V(0.22, 0.18, 0.1), anim ?? 0, 3).filter((p) => p.length() > R0 * 1.25) : []);
    (bath.material as THREE.MeshStandardMaterial).color.setHex(eff > CELL_OSM + 10 ? 0x93c5fd : eff < CELL_OSM - 10 ? 0xe0f2fe : 0x7dd3fc);
    const inward = final > 1.01, outward = final < 0.99, moving = (inward || outward) && k < 1 && show;
    const rr = R0 * s;
    arrows.forEach((a, i) => {
      const u = V(Math.cos((i * Math.PI) / 2 + 0.6), Math.sin((i * Math.PI) / 2 + 0.6), 0);
      const far = u.clone().multiplyScalar(rr + 0.045), near = u.clone().multiplyScalar(rr + 0.008);
      a.set(inward ? far : near, inward ? near : far, !burstNow && (moving || (anim === undefined && show && (inward || outward))));
    });
    tags.cell.set(V(0, rr + 0.015, 0), burstNow ? 'The cell has burst (haemolysis)' : `Red cell: ${Math.round(vol * 100)}% of its normal volume`);
    tags.bath.set(V(0.14, -0.11, 0), `Bath: ${b === BATH.custom ? `${osm} mOsm of salt` : b.name}`);
    tags.water.set(V(-0.14, 0.11, 0), show && !burstNow && (inward || outward) ? (inward ? 'Water moves into the cell' : 'Water moves out of the cell') : '');
    const dP = 19.3 * (eff - CELL_OSM);
    const pts: [number, number][] = [];
    for (let x = 60; x <= 900; x += 10) pts.push([x, Math.min(cellVol(x), 2.2) * 100]);
    const r: Readout[] = [];
    r.push({ label: 'Bath osmolarity (all particles)', value: `${osm} mOsm per litre (inside the cell ${CELL_OSM})` });
    r.push({ label: 'Tonicity (particles that cannot enter the cell)', value: show ? `${eff} mOsm: ${eff > CELL_OSM + 5 ? 'hypertonic' : eff < CELL_OSM - 5 ? 'hypotonic' : 'isotonic'}${b === BATH.urea ? ' (urea crosses cell membranes, so it holds no water out)' : ''}` : HIDDEN });
    r.push({ label: 'Cell volume once water has settled', value: show ? (bursts ? (final > 5 ? `Keeps taking in water: it bursts at about ${BURST * 100}% of its volume` : `Would reach ${Math.round(final * 100)}% of normal: it bursts first, at about ${BURST * 100}%`) : `${Math.round(final * 100)}% of normal`) : HIDDEN,
      tone: show ? (bursts ? 'bad' : Math.abs(final - 1) > 0.1 ? 'warn' : 'ok') : undefined, bar: show ? { share: clamp(final / 2.2, 0, 1), color: '#dc2626' } : undefined });
    r.push({ label: 'Osmotic pressure difference (19.3 mmHg per mOsm)', value: show ? `${Math.abs(dP) < 1 ? '0' : Math.round(Math.abs(dP))} mmHg${Math.abs(dP) < 1 ? '' : dP > 0 ? ', pulling water out of the cell' : ', pulling water into the cell'}` : HIDDEN });
    if (show) r.push({ label: 'Volume against bath tonicity', value: 'The cell swells below 290 and shrinks above it', curve: {
      title: 'Red cell volume against the effective osmolality of the bath', x: 'Bath tonicity (mOsm)', y: 'Volume (% of normal)', xMin: 60, xMax: 900, yMin: 40, yMax: 220,
      series: [{ label: 'Cell volume', color: '#dc2626', points: pts }], at: [clamp(eff, 60, 900), Math.min(final, 2.2) * 100],
      marks: [{ x: CELL_OSM, label: 'Isotonic' }, { x: Math.round(((1 - INACTIVE) * CELL_OSM) / (BURST - INACTIVE)), label: 'Bursts' }] } });
    r.push({ label: 'Guyton values', value: 'Water moves by osmosis towards the side with more particles that cannot cross; 1 mOsm per litre of difference exerts about 19.3 mmHg; body fluids are about 300 mOsm per litre (about 282 once particle interactions are allowed for); 0.9% saline and 5% glucose are about isosmotic with plasma' });
    r.push({ label: 'On this view', value: 'A drawn red cell. Teaching values: the cell at 290 mOsm, 40% of its volume taken as osmotically inactive, bursting at about 170% of its volume, and the saline strengths (3% taken as 1026 mOsm)' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { bath: 'iso', osm: 290, ...preset }, update);
}

// ---- channels, carriers and pumps ------------------------------------------------------------------------------------
type Route = { name: string; ex: string; up: boolean; energy: string; sat: boolean; y: number; color: number; ion?: number };
const ROUTE: Record<string, Route> = {
  lipid: { name: 'Simple diffusion through the lipid', ex: 'Oxygen, carbon dioxide, alcohol, fat-soluble drugs', up: false, energy: 'None: down its gradient', sat: false, y: 0.075, color: CCOL.o2 },
  channel: { name: 'Diffusion through a channel', ex: 'Sodium, potassium and calcium ions (gated, selective channels); water through aquaporins', up: false, energy: 'None: down its gradient', sat: false, y: 0.045, color: CCOL.na },
  carrier: { name: 'Facilitated diffusion (carrier)', ex: 'Glucose (GLUT carriers), most amino acids', up: false, energy: 'None: down its gradient', sat: true, y: 0.015, color: CCOL.glucose },
  primary: { name: 'Primary active transport (pump)', ex: 'The sodium–potassium pump; calcium pumps; the hydrogen ion pump of the stomach', up: true, energy: 'ATP, split by the pump itself', sat: true, y: -0.015, color: CCOL.na, ion: CCOL.k },
  co: { name: 'Secondary active: co-transport', ex: 'Glucose and amino acids carried in with sodium (gut lining, kidney tubules)', up: true, energy: 'Sodium flowing down its gradient, which the pump keeps up', sat: true, y: -0.045, color: CCOL.glucose, ion: CCOL.na },
  counter: { name: 'Secondary active: counter-transport', ex: 'Calcium out as sodium comes in; hydrogen ions out as sodium comes in', up: true, energy: 'Sodium flowing down its gradient, which the pump keeps up', sat: true, y: -0.075, color: CCOL.ca, ion: CCOL.na },
};
const VMAX = 10, KM = 4;
const rateOf = (rt: Route, c: number) => (rt.sat ? (VMAX * c) / (KM + c) : c * 0.6);
function buildTransport(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const mem = membrane(0.2, 0.06, 0.35); mem.size(0.03, 0.2, 0.06); root.add(mem.object);
  const parts: Record<string, THREE.Object3D> = {};
  const mk = (geo: THREE.BufferGeometry, color: number) => new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.95 }));
  parts.lipid = new THREE.Group();
  const chan = new THREE.Group();
  chan.add(mk(new THREE.CylinderGeometry(0.01, 0.01, 0.04, 20, 1, true), 0x0ea5e9), mk(new THREE.TorusGeometry(0.01, 0.003, 8, 24), 0x0369a1));
  (chan.children[0] as THREE.Mesh).rotation.z = Math.PI / 2; (chan.children[1] as THREE.Mesh).rotation.y = Math.PI / 2;
  parts.channel = chan;
  parts.carrier = mk(new THREE.BoxGeometry(0.04, 0.022, 0.034), 0x16a34a);
  const pump = new THREE.Group(); pump.add(mk(new THREE.BoxGeometry(0.042, 0.024, 0.036), 0x7c3aed));
  const atp = mk(new THREE.SphereGeometry(0.006, 14, 10), CCOL.atp); atp.position.set(0.026, -0.01, 0); pump.add(atp);
  parts.primary = pump;
  parts.co = mk(new THREE.BoxGeometry(0.04, 0.022, 0.034), 0x0d9488);
  parts.counter = mk(new THREE.BoxGeometry(0.04, 0.022, 0.034), 0x0891b2);
  for (const [k, o] of Object.entries(parts)) { o.position.set(0, ROUTE[k].y, 0); root.add(o); }
  const main = dots(CCOL.o2, 14, 0.0035), ion = dots(CCOL.na, 14, 0.0035);
  root.add(main.object, ion.object);
  const aMain = physArrow(PCOL.edge, 0.003), aIon = physArrow(CCOL.na, 0.003);
  root.add(aMain.object, aIon.object);
  const tags = { route: nameTag('#0f172a'), out: nameTag('#0369a1'), inn: nameTag('#1d4ed8'), atp: nameTag('#a16207') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const key = String(v.route) in ROUTE ? String(v.route) : 'carrier', rt = ROUTE[key];
    const c = clamp(Number(v.conc ?? 5), 0, 20), atpOn = v.atp !== 'off';
    const factor = atpOn ? 1 : key === 'primary' ? 0 : rt.up ? 0.3 : 1;
    const rate = rateOf(rt, c) * factor;
    for (const [k, o] of Object.entries(parts)) o.traverse((m) => { if ((m as THREE.Mesh).material) ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = k === key ? 0.95 : 0.25; });
    atp.visible = atpOn;
    (main.object.material as THREE.MeshStandardMaterial).color.setHex(rt.color);
    (ion.object.material as THREE.MeshStandardMaterial).color.setHex(rt.ion ?? rt.color);
    // direction: passive routes go from high (outside) to low (inside); a pump carries Na⁺ out; co-transport carries glucose in
    // against its gradient; counter-transport carries Ca²⁺ out. The driving ion of secondary transport always goes in.
    const dirMain = key === 'primary' || key === 'counter' ? -1 : 1;
    const t = anim ?? 0, n = Math.round(clamp(rate * 1.2, 0, 12));
    const mp: THREE.Vector3[] = [], ip: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const ph = (t * 0.4 + i / Math.max(1, n)) % 1;
      mp.push(V(dirMain * (-0.06 + 0.12 * ph), rt.y + 0.004 * Math.sin(i), (rnd(i, 4) - 0.5) * 0.02));
      if (rt.ion !== undefined) ip.push(V(-0.06 + 0.12 * ((ph + 0.5) % 1), rt.y - 0.006, (rnd(i, 6) - 0.5) * 0.02));
    }
    main.set(mp); ion.set(ip); // paused, the molecules stand where they are along the route
    aMain.set(V(-dirMain * 0.07, rt.y + 0.011, 0.04), V(dirMain * 0.07, rt.y + 0.011, 0.04), rate > 0.01);
    aIon.set(V(-0.07, rt.y - 0.011, 0.04), V(0.07, rt.y - 0.011, 0.04), rt.ion !== undefined && rate > 0.01);
    aIon.color(rt.ion ?? CCOL.na);
    tags.route.set(V(0, 0.115, 0), rt.name);
    tags.out.set(V(-0.09, -0.11, 0), 'Outside the cell');
    tags.inn.set(V(0.09, -0.11, 0), 'Inside the cell');
    tags.atp.set(V(0.03, -0.03, 0), key === 'primary' ? (atpOn ? 'ATP split here' : 'No ATP: the pump stops') : '');
    const lin: [number, number][] = [], sat: [number, number][] = [];
    for (let x = 0; x <= 20.001; x += 0.5) { lin.push([x, x * 0.6]); sat.push([x, (VMAX * x) / (KM + x)]); }
    const r: Readout[] = [];
    r.push({ label: 'Route', value: rt.name });
    r.push({ label: 'Examples', value: rt.ex });
    r.push({ label: 'Direction', value: show ? (rt.up ? 'Against its concentration gradient (uphill)' : 'Down its concentration gradient (downhill)') : HIDDEN });
    r.push({ label: 'Energy', value: show ? rt.energy : HIDDEN });
    r.push({ label: 'Rate at this concentration', value: show ? `${rate.toFixed(1)} of a carrier maximum of ${VMAX}${rt.sat ? ` (${Math.round((rate / VMAX) * 100)}% of the maximum)` : ''}${!atpOn && factor < 1 ? (factor === 0 ? ': stopped' : ': falling as the sodium gradient runs down') : ''}` : HIDDEN,
      tone: show && factor === 0 ? 'bad' : show && factor < 1 ? 'warn' : undefined });
    if (show) r.push({ label: 'Rate against concentration', value: rt.sat ? 'Levels off: every carrier is busy (saturation)' : 'A straight line: no carrier to fill up', curve: {
      title: 'Transport rate against concentration: a carrier route and a route without carriers', x: 'Concentration (mmol/L)', y: 'Rate', xMin: 0, xMax: 20, yMin: 0, yMax: 12.5,
      series: [{ label: 'Through the lipid or a channel', color: '#94a3b8', points: lin, dashed: rt.sat }, { label: 'Carrier (saturates)', color: '#16a34a', points: sat, dashed: !rt.sat }], at: [c, rateOf(rt, c)] } });
    r.push({ label: 'Guyton values', value: 'Diffusion through the lipid or channels rises in step with concentration; carrier transport levels off at a maximum rate; active transport moves a substance uphill, using ATP directly (primary) or the sodium gradient the pump makes (secondary: co-transport and counter-transport)' });
    r.push({ label: 'On this view', value: 'A drawn membrane and proteins. Teaching values: the rates, the carrier maximum of 10 and the half-maximum concentration of 4 mmol/L, and 30% of secondary transport left soon after ATP runs out' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { route: 'carrier', conc: 5, atp: 'on', ...preset }, update);
}

// ---- sodium–potassium pump -------------------------------------------------------------------------------------------
const PUMP_STEPS = [
  'Step 1: the pump opens to the inside and three sodium ions bind',
  'Step 2: ATP is split, the pump changes shape and opens to the outside, and the three sodium ions are released',
  'Step 3: two potassium ions from outside bind',
  'Step 4: the phosphate comes off, the pump opens to the inside again, and the two potassium ions are released',
];
const TAU = 60; // minutes, teaching: how fast the gradients run down once the pump stops
function rundown(min: number, stopped: boolean) {
  const f = stopped ? 1 - Math.exp(-min / TAU) : 0;
  const nai = 14 + (120 - 14) * f, ki = 140 - (140 - 40) * f, vol = 1 + 0.3 * f;
  const vm = ghk(1, 0.01, 4, ki, 142, nai) + (stopped ? 0 : PUMP_MV);
  return { nai, ki, vol, vm };
}
function buildPump(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const mem = membrane(0.22, 0.08, 0.35); mem.size(0.03, 0.22, 0.08); root.add(mem.object);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.9 });
  const wallA = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.05), wallMat), wallB = wallA.clone();
  wallA.position.y = 0.022; wallB.position.y = -0.022;
  const gateOut = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.032, 0.05), wallMat), gateIn = gateOut.clone();
  const atp = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 14, 10), new THREE.MeshStandardMaterial({ color: CCOL.atp }));
  root.add(wallA, wallB, gateOut, gateIn, atp);
  const na = dots(CCOL.na, 3, 0.0055), k = dots(CCOL.k, 2, 0.0055);
  const bgNaOut = dots(CCOL.na, 40, 0.003), bgNaIn = dots(CCOL.na, 40, 0.003), bgKOut = dots(CCOL.k, 40, 0.003), bgKIn = dots(CCOL.k, 40, 0.003);
  root.add(na.object, k.object, bgNaOut.object, bgNaIn.object, bgKOut.object, bgKIn.object);
  const tags = { out: nameTag('#0369a1'), inn: nameTag('#1d4ed8'), step: nameTag('#0f172a'), na: nameTag(ION_CSS.na), k: nameTag(ION_CSS.k) };
  for (const t of Object.values(tags)) root.add(t.object);
  const cav = V(0, 0, 0), outS = V(-0.06, 0, 0), inS = V(0.06, 0, 0);
  const off = (i: number, n: number) => V(0, (i - (n - 1) / 2) * 0.012, 0);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const block = String(v.block ?? 'none'), stopped = block !== 'none';
    const min = clamp(Number(v.time ?? 0), 0, 180);
    const st = rundown(min, stopped);
    // which step, and how far through it
    let step = clamp(Math.round(Number(v.step ?? 1)) - 1, 0, 3), u = 1;
    if (anim !== undefined && !stopped) { const ph = (anim % 8) / 2; step = Math.floor(ph); u = clamp((ph - step) * 1.6, 0, 1); }
    if (stopped) { step = 0; u = 1; } // a stopped pump waits with sodium bound
    const openOut = step === 1 || step === 2;
    gateOut.position.set(-0.018, openOut ? 0.05 : 0, 0); gateIn.position.set(0.018, openOut ? 0 : 0.05, 0);
    atp.visible = !stopped && (step === 0 || step === 1); atp.position.set(0.03, -0.035, 0);
    const lerp = (a: THREE.Vector3, b: THREE.Vector3, w: number) => a.clone().lerp(b, w);
    const naP: THREE.Vector3[] = [], kP: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const c = cav.clone().add(off(i, 3)), o = outS.clone().add(off(i, 3)), ii = inS.clone().add(off(i, 3));
      naP.push(step === 0 ? lerp(ii, c, u) : step === 1 ? lerp(c, o, u) : o);
    }
    for (let i = 0; i < 2; i++) {
      const c = cav.clone().add(off(i, 2)), o = outS.clone().add(off(i, 2)).add(V(0, 0.04, 0)), ii = inS.clone().add(off(i, 2)).add(V(0, 0.04, 0));
      kP.push(step === 0 || step === 1 ? ii : step === 2 ? lerp(o, c, u) : lerp(c, ii, u));
    }
    na.set(naP); k.set(kP);
    // the background ions show the gradients (about one dot per 4 mmol/L)
    const tt = anim ?? 0;
    bgNaOut.set(scatter(Math.round(142 / 4), V(-0.1, 0, 0), V(0.08, 0.2, 0.07), tt, 1));
    bgKOut.set(scatter(1, V(-0.1, 0, 0), V(0.08, 0.2, 0.07), tt, 2));
    bgNaIn.set(scatter(Math.round(st.nai / 4), V(0.1, 0, 0), V(0.08, 0.2, 0.07), tt, 3));
    bgKIn.set(scatter(Math.round(st.ki / 4), V(0.1, 0, 0), V(0.08, 0.2, 0.07), tt, 4));
    tags.out.set(V(-0.1, -0.125, 0), 'Outside: Na⁺ 142, K⁺ 4 mmol/L');
    tags.inn.set(V(0.1, -0.125, 0), `Inside: Na⁺ ${st.nai.toFixed(0)}, K⁺ ${st.ki.toFixed(0)} mmol/L`);
    tags.step.set(V(0, 0.13, 0), stopped ? (block === 'drug' ? 'Pump blocked by a cardiac glycoside (digoxin, ouabain)' : 'No ATP: the pump stops with sodium bound') : `Step ${step + 1} of 4`);
    tags.na.set(naP[0].clone().add(V(0, 0.012, 0.01)), '3 Na⁺');
    tags.k.set(kP[0].clone().add(V(0, 0.012, 0.01)), '2 K⁺');
    const t0: [number, number][] = [], t1: [number, number][] = [];
    for (let m = 0; m <= 180; m += 5) { const s = rundown(m, stopped); t0.push([m, s.nai]); t1.push([m, s.ki]); }
    const r: Readout[] = [];
    r.push({ label: 'Now', value: stopped ? 'The pump has stopped' : PUMP_STEPS[step] });
    r.push({ label: 'Each cycle', value: 'Three sodium ions out, two potassium ions in, one ATP split' });
    r.push({ label: 'Net charge moved per cycle', value: show ? 'One positive charge out: the pump makes the inside more negative (it is electrogenic)' : HIDDEN });
    r.push({ label: 'Resting potential', value: show ? `${sgn(st.vm, 0)} mV${stopped ? ' (the pump\'s own −4 mV is lost at once; the rest fades as the gradients run down)' : ' (including the pump\'s own −4 mV)'}` : HIDDEN, tone: show && stopped && st.vm > -80 ? 'warn' : undefined });
    r.push({ label: 'Cell volume', value: show ? `${Math.round(st.vol * 100)}% of normal${stopped && min > 0 ? ': sodium, and water with it, leaks in, so the cell swells' : ''}` : HIDDEN, tone: show && st.vol > 1.1 ? 'warn' : undefined });
    if (show) r.push({ label: 'Inside the cell over time', value: stopped ? `${min} minutes after the pump stopped` : 'Steady: the pump balances the leaks', curve: {
      title: 'Sodium and potassium inside the cell after the pump stops', x: 'Minutes after the pump stopped', y: 'mmol/L inside', xMin: 0, xMax: 180, yMin: 0, yMax: 150,
      series: [{ label: 'Potassium inside', color: '#7c3aed', points: t1 }, { label: 'Sodium inside', color: '#d97706', points: t0 }], at: [min, st.nai] } });
    r.push({ label: 'Guyton values', value: 'Outside the cell sodium about 142 and potassium about 4 mmol/L; inside sodium about 14 (10 to 14) and potassium about 140. The pump moves 3 Na⁺ out for 2 K⁺ in, adds about −4 mV to the nerve\'s resting potential, and keeps the cell from swelling' });
    r.push({ label: 'On this view', value: 'A drawn pump and ions (one background dot for about 4 mmol/L). Teaching values: how fast the gradients run down (a time constant of an hour), where they end, and the swelling' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { block: 'none', time: 0, step: 1, ...preset }, update);
}

// ---- equilibrium (Nernst) potential ----------------------------------------------------------------------------------
function ionSide(ion: { ci: number; co: number }, conc: number) {
  // dots grow with the logarithm of the concentration, so 4 and 140 (or 0.0001 and 2.4) are both visible: 3 to 38 dots
  const lo = Math.log10(Math.min(ion.ci, ion.co) / 4), hi = Math.log10(Math.max(ion.ci, ion.co) * 4);
  return Math.round(clamp(3 + (35 * (Math.log10(conc) - lo)) / (hi - lo), 2, 38));
}
function buildNernst(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const mem = membrane(); mem.size(0.012); root.add(mem.object);
  const chan = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, side: THREE.DoubleSide }));
  chan.rotation.z = Math.PI / 2; root.add(chan);
  const outD = dots(CCOL.k, 40, 0.004), inD = dots(CCOL.k, 40, 0.004); root.add(outD.object, inD.object);
  const charges = chargeRows(); root.add(charges.object);
  const meter = voltMeter(); meter.object.position.set(0.17, -0.1, 0); root.add(meter.object);
  const aChem = physArrow(PCOL.edge, 0.004), aElec = physArrow(0x2563eb, 0.004); root.add(aChem.object, aElec.object);
  const tags = { out: nameTag('#0369a1'), inn: nameTag('#1d4ed8'), chem: nameTag('#334155'), elec: nameTag('#1d4ed8'), meter: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const key = (String(v.ion) in ION ? String(v.ion) : 'k') as keyof typeof ION, I = ION[key];
    const ci = I.ci * clamp(Number(v.cin ?? 100), 5, 500) / 100, co = I.co * clamp(Number(v.cout ?? 100), 5, 500) / 100;
    const tC = clamp(Number(v.temp ?? 37), 0, 45);
    const E = nernst(I.z, co, ci, tC), per = ((R * (273.15 + tC)) / (Math.abs(I.z) * F)) * Math.LN10 * 1000;
    for (const d of [outD, inD]) (d.object.material as THREE.MeshStandardMaterial).color.setHex(CCOL[key]);
    const t = anim ?? 0;
    outD.set(scatter(ionSide(I, co), V(-0.08, 0, 0), V(0.12, 0.18, 0.07), t, 1));
    inD.set(scatter(ionSide(I, ci), V(0.08, 0, 0), V(0.12, 0.18, 0.07), t, 5));
    charges.set(show ? E : 0, 0.012);
    meter.set(show ? E : 0);
    // chemical push: from the higher to the lower concentration; electrical pull: the opposite way, equal at equilibrium
    const chemDir = co > ci ? 1 : -1, L = 0.03 + 0.04 * clamp(Math.abs(Math.log10(co / ci)) / 4, 0, 1);
    aChem.set(V(-chemDir * L, 0.115, 0), V(chemDir * L, 0.115, 0), Math.abs(co - ci) > 1e-9);
    aElec.set(V(chemDir * L, 0.135, 0), V(-chemDir * L, 0.135, 0), show && Math.abs(co - ci) > 1e-9);
    const s = (x: number) => (x < 0.01 ? x.toExponential(1) : x < 10 ? x.toFixed(1) : x.toFixed(0));
    tags.out.set(V(-0.08, -0.11, 0), `Outside: ${I.short} ${s(co)} mmol/L`);
    tags.inn.set(V(0.08, -0.11, 0), `Inside: ${I.short} ${s(ci)} mmol/L`);
    tags.chem.set(V(-0.1, 0.115, 0), 'Concentration push');
    tags.elec.set(V(-0.1, 0.135, 0), show ? 'Electrical pull (equal and opposite at this voltage)' : '');
    tags.meter.set(meter.top(show ? E : 0).add(V(0.17, -0.1, 0)).add(V(0.02, 0, 0)), show ? `Inside ${sgn(E, 0)} mV` : 'Inside ? mV');
    const pts: [number, number][] = [];
    const lo = I.co * 0.05, hi = I.co * 5;
    for (let i = 0; i <= 60; i++) { const x = lo * Math.pow(hi / lo, i / 60); pts.push([x, nernst(I.z, x, ci, tC)]); }
    const r: Readout[] = [];
    r.push({ label: 'Ion', value: `${I.name}, charge ${I.z > 0 ? '+' : '−'}${Math.abs(I.z)}` });
    r.push({ label: 'Concentrations', value: `Outside ${s(co)}, inside ${s(ci)} mmol/L (${co >= ci ? `${s(co / ci)} times as much outside` : `${s(ci / co)} times as much inside`})` });
    r.push({ label: 'Equilibrium (Nernst) potential, inside', value: show ? `${sgn(E, 1)} mV` : HIDDEN, tone: show ? (E < 0 ? undefined : 'warn') : undefined, bar: show ? { share: clamp(Math.abs(E) / 150, 0, 1), color: E < 0 ? '#2563eb' : '#dc2626' } : undefined });
    r.push({ label: 'Nernst equation', value: `E = (RT ÷ zF) × ln(outside ÷ inside); at ${tC} °C for this ion, ${I.z < 0 ? '−' : ''}${per.toFixed(1)} mV × log₁₀(outside ÷ inside)` });
    r.push({ label: 'What it means', value: 'At this voltage the electrical pull on the ion just balances its push down the concentration gradient: no net flow' });
    if (show) r.push({ label: 'Equilibrium potential against the outside concentration', value: `Each tenfold change moves it ${per.toFixed(0)} mV`, curve: {
      title: `Nernst potential of ${I.short} against its outside concentration, inside held at ${s(ci)} mmol/L`, x: 'Outside concentration (mmol/L)', y: 'mV', xMin: lo, xMax: hi,
      yMin: Math.min(...pts.map((p) => p[1])) - 5, yMax: Math.max(...pts.map((p) => p[1])) + 5, series: [{ label: `${I.short} potential`, color: ION_CSS[key], points: pts }], at: [clamp(co, lo, hi), E], marks: [{ x: I.co, label: 'Normal' }] } });
    r.push({ label: 'Guyton values', value: 'At body temperature a one-charge ion\'s potential is about 61 mV for each tenfold concentration ratio: potassium (140 inside, 4 outside) about −94 mV, sodium (14 inside, 142 outside) about +61 mV' });
    r.push({ label: 'On this view', value: 'A drawn membrane with one open channel; dots grow with the logarithm of the concentration. The potential is computed from the equation; inside calcium (10⁻⁴ mmol/L) is a teaching value' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { ion: 'k', cin: 100, cout: 100, temp: 37, ...preset }, update);
}

// ---- resting membrane potential (Goldman) ----------------------------------------------------------------------------
export const restingMv = (ko: number, pnaPct: number, pumpOn: boolean) => ghk(1, pnaPct / 100, ko, ION.k.ci, ION.na.co, ION.na.ci) + (pumpOn ? PUMP_MV : 0);
function buildGoldman(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const mem = membrane(); mem.size(0.012); root.add(mem.object);
  const kCh = Array.from({ length: 6 }, (_, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 16, 1, true), new THREE.MeshStandardMaterial({ color: CCOL.k, side: THREE.DoubleSide })); m.rotation.z = Math.PI / 2; m.position.set(0, 0.075 - i * 0.025, 0.012); root.add(m); return m; });
  const naCh = Array.from({ length: 6 }, (_, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 16, 1, true), new THREE.MeshStandardMaterial({ color: CCOL.na, side: THREE.DoubleSide })); m.rotation.z = Math.PI / 2; m.position.set(0, 0.0625 - i * 0.025, -0.02); root.add(m); return m; });
  const pump = physBox(0x7c3aed, 0.03, 0.02, 0.03); pump.position.set(0, -0.085, 0); root.add(pump);
  const charges = chargeRows(); root.add(charges.object);
  const meter = voltMeter(); meter.object.position.set(0.17, -0.1, 0); root.add(meter.object);
  const aK = physArrow(CCOL.k, 0.0035), aNa = physArrow(CCOL.na, 0.0035); root.add(aK.object, aNa.object);
  const tags = { k: nameTag(ION_CSS.k), na: nameTag(ION_CSS.na), pump: nameTag('#6d28d9'), meter: nameTag('#0f172a'), out: nameTag('#0369a1'), inn: nameTag('#1d4ed8') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues): Readout[] => {
    const show = v.hideAnswer !== true;
    const ko = clamp(Number(v.ko ?? 4), 1, 12), pna = clamp(Number(v.pna ?? 1), 0.2, 20), pumpOn = v.pump !== 'off';
    const vm = restingMv(ko, pna, pumpOn), ek = nernst(1, ko, ION.k.ci), ena = nernst(1, ION.na.co, ION.na.ci);
    const nNa = Math.max(1, Math.round(clamp(pna / 2, 0, 6)));
    naCh.forEach((m, i) => { m.visible = i < nNa; });
    kCh.forEach((m) => { m.visible = true; });
    pump.visible = pumpOn;
    charges.set(show ? vm : 0, 0.012);
    meter.set(show ? vm : 0);
    // the net drive on each ion (membrane voltage minus its equilibrium potential), times its permeability
    const iK = (vm - ek) * 1, iNa = (vm - ena) * (pna / 100);
    aK.set(V(0.01, 0.1, 0.03), V(0.01 - 0.06 * clamp(Math.abs(iK) / 10, 0.2, 1), 0.1, 0.03), show);
    aNa.set(V(-0.07, -0.105, 0.03), V(-0.07 + 0.06 * clamp(Math.abs(iNa) / 1.5, 0.2, 1), -0.105, 0.03), show);
    tags.k.set(V(-0.06, 0.1, 0.03), 'Potassium leaks out (many open channels)');
    tags.na.set(V(-0.1, -0.12, 0.03), `Sodium leaks in (${pna}% of the potassium permeability)`);
    tags.pump.set(V(0.03, -0.085, 0), pumpOn ? 'Pump: 3 Na⁺ out, 2 K⁺ in' : '');
    tags.meter.set(meter.top(show ? vm : 0).add(V(0.17, -0.1, 0)).add(V(0.02, 0, 0)), show ? `Inside ${sgn(vm, 0)} mV` : 'Inside ? mV');
    tags.out.set(V(-0.08, 0.125, 0), `Outside: K⁺ ${ko} mmol/L`);
    tags.inn.set(V(0.08, 0.125, 0), 'Inside: K⁺ 140 mmol/L');
    const pg: [number, number][] = [], pk: [number, number][] = [];
    for (let x = 1; x <= 20.001; x += 0.25) { pg.push([x, restingMv(x, pna, pumpOn)]); pk.push([x, nernst(1, x, ION.k.ci)]); }
    const r: Readout[] = [];
    r.push({ label: 'Resting membrane potential, inside', value: show ? `${sgn(vm, 0)} mV` : HIDDEN, tone: show && (vm > -80 || vm < -100) ? 'warn' : undefined, bar: show ? { share: clamp(-vm / 120, 0, 1), color: '#2563eb' } : undefined });
    r.push({ label: 'Potassium equilibrium potential', value: `${sgn(ek, 0)} mV (where the resting potential would sit if only potassium could cross)` });
    r.push({ label: 'Sodium equilibrium potential', value: `${sgn(ena, 0)} mV` });
    r.push({ label: 'Why it is not at the potassium value', value: show ? `The small sodium leak pulls it ${Math.abs(ghk(1, pna / 100, ko, 140, 142, 14) - ek).toFixed(0)} mV towards the sodium potential${pumpOn ? '; the pump then adds −4 mV' : ''}` : HIDDEN });
    r.push({ label: 'Goldman equation', value: 'V = 61.5 mV × log₁₀[(P_K K_out + P_Na Na_out) ÷ (P_K K_in + P_Na Na_in)], plus the pump\'s share' });
    if (show) r.push({ label: 'Resting potential against outside potassium', value: ko > 5 ? 'Raised outside potassium makes it less negative (depolarised)' : ko < 3.5 ? 'Low outside potassium makes it more negative (hyperpolarised)' : 'Normal outside potassium', curve: {
      title: 'Resting potential and the potassium equilibrium potential against outside potassium', x: 'Outside K⁺ (mmol/L)', y: 'mV', xMin: 1, xMax: 20, yMin: -130, yMax: -30,
      series: [{ label: 'Potassium equilibrium potential', color: '#7c3aed', points: pk, dashed: true }, { label: 'Resting potential', color: '#2563eb', points: pg }], at: [ko, vm], marks: [{ x: 4, label: 'Normal' }] } });
    r.push({ label: 'Guyton values', value: 'Large nerve fibre at rest about −90 mV: potassium leak channels are about 100 times as permeable to potassium as to sodium; potassium alone would give about −94 mV, adding the sodium leak gives about −86 mV, and the pump adds about −4 mV' });
    r.push({ label: 'On this view', value: 'A drawn membrane. The voltage is computed from the Goldman–Hodgkin–Katz equation (chloride taken as at equilibrium) plus the pump\'s −4 mV; the arrows show the direction of each leak' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { ko: 4, pna: 1, pump: 'on', ...preset }, (v) => update(v));
}

// ---- organelles and protein making -----------------------------------------------------------------------------------
const PSTEP = [
  { where: 'Nucleus', what: 'The gene for the protein is copied from DNA into messenger RNA (transcription)' },
  { where: 'Nuclear pore', what: 'The messenger RNA leaves the nucleus through a nuclear pore' },
  { where: 'Ribosomes on the rough endoplasmic reticulum', what: 'Ribosomes read the RNA three bases (one codon) at a time and join the amino acids in order (translation); the growing chain is threaded into the reticulum' },
  { where: 'Endoplasmic reticulum', what: 'The chain folds and has sugars added; a small vesicle buds off and carries it on' },
  { where: 'Golgi apparatus', what: 'The protein is finished, sorted by its destination and packed into a vesicle' },
  { where: '', what: '' },
];
const DEST: Record<string, { where: string; what: string }> = {
  secrete: { where: 'Cell membrane (exocytosis)', what: 'A secretory vesicle fuses with the cell membrane and releases the protein outside (a hormone, an enzyme, an antibody); calcium triggers the fusion' },
  membrane: { where: 'Cell membrane', what: 'The vesicle fuses with the cell membrane and the protein stays in it, as a channel, carrier or receptor' },
  lysosome: { where: 'Lysosome', what: 'The vesicle becomes a lysosome: its enzymes digest worn-out parts and material taken into the cell' },
};
function buildProtein(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const cell = new THREE.Mesh(new THREE.SphereGeometry(0.15, 48, 32), new THREE.MeshStandardMaterial({ color: 0xfde68a, transparent: true, opacity: 0.18, depthWrite: false }));
  cell.scale.set(1.25, 0.9, 0.6);
  const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.045, 32, 24), new THREE.MeshStandardMaterial({ color: 0x6366f1, transparent: true, opacity: 0.8 }));
  nucleus.position.set(-0.08, 0, 0);
  root.add(cell, nucleus);
  const erMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 3; i++) { const er = new THREE.Mesh(new THREE.TorusGeometry(0.06 + i * 0.012, 0.004, 8, 40, Math.PI * 0.7), erMat); er.position.copy(nucleus.position); er.rotation.z = -Math.PI * 0.35; root.add(er); }
  const ribos = dots(0x1e293b, 30, 0.0022);
  const rp: THREE.Vector3[] = []; for (let i = 0; i < 30; i++) { const a = -Math.PI * 0.35 + (i / 30) * Math.PI * 0.7, rr = 0.06 + (i % 3) * 0.012 + 0.005; rp.push(V(-0.08 + rr * Math.cos(a), rr * Math.sin(a), 0)); }
  ribos.set(rp); root.add(ribos.object);
  const golgiMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 4; i++) { const gg = new THREE.Mesh(new THREE.TorusGeometry(0.03 - i * 0.003, 0.0035, 8, 30, Math.PI * 0.8), golgiMat); gg.position.set(0.07 + i * 0.008, 0, 0); gg.rotation.z = Math.PI * 0.6; root.add(gg); }
  const mito = [V(0.02, -0.08, 0.01), V(0.1, 0.07, 0.0), V(-0.05, 0.085, 0.0)].map((p, i) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.02, 6, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626 })); m.position.copy(p); m.rotation.z = i; root.add(m); return m; });
  const lyso = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), new THREE.MeshStandardMaterial({ color: 0x84cc16 })); lyso.position.set(0.1, -0.06, 0); root.add(lyso);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.007, 16, 12), new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x14532d }));
  root.add(marker);
  const tags = { nuc: nameTag('#4338ca'), er: nameTag('#0369a1'), golgi: nameTag('#b45309'), mito: nameTag('#b91c1c'), lyso: nameTag('#4d7c0f'), now: nameTag('#166534') };
  for (const t of Object.values(tags)) root.add(t.object);
  const pathFor = (dest: string) => [V(-0.09, 0.01, 0), V(-0.05, 0.03, 0), V(-0.02, 0.05, 0), V(0.02, 0.03, 0), V(0.07, 0.0, 0),
    dest === 'lysosome' ? lyso.position.clone() : dest === 'membrane' ? V(0.17, -0.06, 0) : V(0.19, 0.03, 0)];
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const dest = String(v.dest) in DEST ? String(v.dest) : 'secrete', D = DEST[dest];
    const path = pathFor(dest);
    let step = clamp(Math.round(Number(v.step ?? 1)) - 1, 0, 5), u = 1;
    if (anim !== undefined) { const ph = (anim % 12) / 2; step = Math.floor(ph); u = ph - step; }
    const from = path[Math.max(0, step - 1)], to = path[step];
    marker.position.copy(step === 0 ? path[0] : from.clone().lerp(to, clamp(u * 1.4, 0, 1)));
    const S = step === 5 ? D : PSTEP[step];
    tags.nuc.set(V(-0.08, 0.055, 0.02), 'Nucleus (DNA)');
    tags.er.set(V(-0.01, 0.085, 0), 'Rough endoplasmic reticulum (with ribosomes)');
    tags.golgi.set(V(0.08, 0.04, 0), 'Golgi apparatus');
    tags.mito.set(mito[0].position.clone().add(V(0, -0.015, 0)), 'Mitochondria: make most of the ATP');
    tags.lyso.set(lyso.position.clone().add(V(0.015, -0.01, 0)), 'Lysosome');
    tags.now.set(marker.position.clone().add(V(0, 0.015, 0.01)), `Step ${step + 1}`);
    const r: Readout[] = [];
    r.push({ label: `Step ${step + 1} of 6: ${S.where}`, value: S.what });
    r.push({ label: 'Destination', value: D.where });
    r.push({ label: 'The code', value: 'Three bases make one codon, which names one amino acid; 64 codons name 20 amino acids and the start and stop signals' });
    r.push({ label: 'Energy', value: 'Joining each amino acid uses energy from ATP and GTP; the mitochondria make most of the cell\'s ATP' });
    r.push({ label: 'Guyton values', value: 'Proteins made for export or for membranes are built on ribosomes of the rough endoplasmic reticulum, sent in vesicles to the Golgi apparatus, then packed into secretory vesicles or lysosomes; free ribosomes make proteins that stay in the cytosol' });
    r.push({ label: 'On this view', value: 'A drawn cell, not to scale: a short overview of protein making (the owner chose overviews for biochemistry-heavy topics)' });
    return r;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { step: 1, dest: 'secrete', ...preset }, update);
}
