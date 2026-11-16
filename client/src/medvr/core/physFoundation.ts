// Physiology P0 (foundation). Benchmark: Guyton and Hall, Textbook of Medical Physiology, 12th ed. (facts and normal values
// only, restated in Ossevia's own words; no text, figures or tables from the book). Everything here is drawn by Ossevia.
//   mode 'feedback'  a control loop (sensor, control centre, effector) around one controlled quantity. A disturbance is
//                    applied and the loop answers with negative or positive feedback; the gain (correction ÷ error) sets how
//                    much of the disturbance is left. Simulated: x' = (D + G·x − x) / τ, which settles at D / (1 − G).
//   mode 'fluids'    the body water compartments as tanks (intracellular, interstitial, plasma) with a cell and a
//                    capillary between them; body weight, body fat and haematocrit; give a litre of water, isotonic or
//                    hypertonic saline and watch water move by osmosis (two-compartment osmotic balance).
// The physiology kit below (tank, box, arrow, gauge) is shared by later physiology stages.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------------------------------------------------------------
// Physiology kit (shared)
export const PCOL = { icf: 0x2563eb, isf: 0x0ea5e9, plasma: 0xdc2626, glass: 0xcbd5e1, box: 0xf8fafc, edge: 0x334155, ok: 0x16a34a, warn: 0xf59e0b, bad: 0xdc2626, arrow: 0x475569 };

/** A glass tank with a coloured fill that can rise and fall (height in metres at full scale). */
export function physTank(color: number, radius: number, height: number) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 40, 1, true),
    new THREE.MeshStandardMaterial({ color: PCOL.glass, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = height / 2;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, 0.004, 40), new THREE.MeshStandardMaterial({ color: PCOL.edge }));
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.97, radius * 0.97, 1, 40), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.8 }));
  g.add(glass, base, fill);
  return {
    object: g,
    /** share 0..1 of the tank height */
    level(share: number) { const h = Math.max(0.0005, clamp(share, 0, 1) * height); fill.scale.y = h; fill.position.y = h / 2; },
    top: (share: number) => V(0, clamp(share, 0, 1) * height, 0),
    color(c: number) { (fill.material as THREE.MeshStandardMaterial).color.setHex(c); },
  };
}

/** A flat labelled block for a step in a loop (the label is a margin name tag). */
export function physBox(color: number, w = 0.11, h = 0.05, d = 0.02) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: PCOL.edge }));
  m.add(edge);
  return m;
}

/** An arrow from a to b (shaft + head), re-settable. */
export function physArrow(color: number, r = 0.003) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 12), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(r * 3, r * 7, 16), mat);
  g.add(shaft, head);
  return {
    object: g,
    set(a: THREE.Vector3, b: THREE.Vector3, show = true) {
      g.visible = show;
      const d = b.clone().sub(a), len = d.length();
      if (len < 1e-6) { g.visible = false; return; }
      const u = d.clone().normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), u);
      const hl = r * 7, sl = Math.max(0.0001, len - hl);
      shaft.scale.y = sl; shaft.position.copy(a.clone().addScaledVector(u, sl / 2)); shaft.quaternion.copy(q);
      head.position.copy(a.clone().addScaledVector(u, sl + hl / 2)); head.quaternion.copy(q);
    },
    color(c: number) { mat.color.setHex(c); },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
export async function buildPhysFoundation(_base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  return String(preset.mode || 'feedback') === 'fluids' ? buildFluids(preset) : buildFeedback(preset);
}

// ---- feedback control ------------------------------------------------------------------------------------------------
type Sys = { unit: string; set: number; name: string; sensor: string; centre: string; effector: string; dist: number; gainN: number; decimals: number };
const SYSTEMS: Record<string, Sys> = {
  pressure: { unit: 'mmHg', set: 100, name: 'Mean arterial pressure', sensor: 'Sensor: baroreceptors (carotid sinus, aortic arch)', centre: 'Control centre: vasomotor centre (brainstem)', effector: 'Effectors: heart rate and force, vessel tone', dist: 50, gainN: 2, decimals: 0 },
  temp: { unit: '°C', set: 37, name: 'Core body temperature', sensor: 'Sensor: temperature receptors (skin, hypothalamus)', centre: 'Control centre: hypothalamus', effector: 'Effectors: shivering, skin vessels narrow, heat kept in', dist: -10, gainN: 33, decimals: 2 },
  glucose: { unit: 'mmol/L', set: 5, name: 'Blood glucose', sensor: 'Sensor: beta cells of the pancreatic islets', centre: 'Control centre: the islets themselves', effector: 'Effectors: insulin moves glucose into muscle, fat and liver', dist: 5, gainN: 3, decimals: 1 },
};

function buildFeedback(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const R = 0.13;
  const pos = { sensor: V(R, 0.02, 0), centre: V(0, R + 0.02, 0), effector: V(-R, 0.02, 0) };
  const sensor = physBox(0xdbeafe), centre = physBox(0xfef3c7), effector = physBox(0xdcfce7);
  sensor.position.copy(pos.sensor); centre.position.copy(pos.centre); effector.position.copy(pos.effector);
  root.add(sensor, centre, effector);
  // the controlled quantity: a gauge column at the bottom of the loop with a set-point ring
  const GH = 0.12, gauge = physTank(PCOL.ok, 0.022, GH);
  gauge.object.position.set(0, -0.17, 0);
  const setRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.002, 8, 40), new THREE.MeshStandardMaterial({ color: PCOL.edge }));
  setRing.rotation.x = Math.PI / 2; setRing.position.set(0, -0.17 + GH / 2, 0);
  root.add(gauge.object, setRing);
  const a1 = physArrow(PCOL.arrow), a2 = physArrow(PCOL.arrow), a3 = physArrow(PCOL.arrow), a4 = physArrow(PCOL.arrow), dArrow = physArrow(PCOL.bad, 0.004);
  root.add(a1.object, a2.object, a3.object, a4.object, dArrow.object);
  const gTop = V(0, -0.17 + GH, 0);
  a1.set(V(0.03, -0.17 + GH * 0.8, 0), pos.sensor.clone().add(V(0, -0.03, 0)));
  a2.set(pos.sensor.clone().add(V(-0.02, 0.03, 0)), pos.centre.clone().add(V(0.06, -0.005, 0)));
  a3.set(pos.centre.clone().add(V(-0.06, -0.005, 0)), pos.effector.clone().add(V(0.02, 0.03, 0)));
  a4.set(pos.effector.clone().add(V(0, -0.03, 0)), V(-0.03, -0.17 + GH * 0.8, 0));
  const tags = { s: nameTag(), c: nameTag(), e: nameTag(), g: nameTag('#0f172a'), d: nameTag('#b91c1c'), sp: nameTag() };
  const labels = Object.values(tags).map((t) => t.object);
  for (const t of Object.values(tags)) root.add(t.object);

  let values: PlayValues = { loop: 'neg', sys: 'pressure', gain: 2, dist: 50, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  function sim(D: number, G: number, steps = 120) {
    // x' = (D·on + G·x − x)/τ ; disturbance switched on at step 10; τ = 8 steps; values relative to the set point
    const pts: [number, number][] = []; let x = 0;
    for (let i = 0; i <= steps; i++) {
      const on = i >= 10 ? 1 : 0;
      x += (D * on + G * x - x) / 8;
      if (!Number.isFinite(x) || Math.abs(x) > Math.abs(D) * 50) x = Math.sign(x || 1) * Math.abs(D) * 50;
      pts.push([i, x]);
    }
    return pts;
  }
  function update() {
    const show = values.hideAnswer !== true;
    const S = SYSTEMS[String(values.sys)] ?? SYSTEMS.pressure;
    const neg = values.loop !== 'pos';
    const gMag = clamp(Number(values.gain ?? S.gainN), 0, neg ? 40 : 3);
    const G = neg ? -gMag : gMag;
    const D = Number(values.dist ?? S.dist);
    const pts = sim(D, G);
    const open = sim(D, 0);
    const iNow = anim === undefined ? pts.length - 1 : Math.round(anim * (pts.length - 1));
    const xNow = pts[iNow][1];
    const runaway = !neg && G >= 1;
    const steady = runaway ? NaN : D / (1 - G); // error left once settled
    const corr = runaway ? NaN : steady - D;
    // gauge: the set point is half-way; a full-range move of 2×|D| fills or empties it
    const span = Math.max(1e-6, Math.abs(D) * 2.2);
    const share = clamp(0.5 + xNow / span, 0, 1);
    gauge.level(share);
    const err = Math.abs(xNow) / Math.max(1e-6, Math.abs(D));
    gauge.color(err < 0.4 ? PCOL.ok : err < 1.05 ? PCOL.warn : PCOL.bad);
    dArrow.set(V(0.07, -0.17 + GH / 2, 0), V(0.035, -0.17 + GH / 2 + (D >= 0 ? 0.03 : -0.03), 0), iNow >= 10);
    a3.color(neg ? PCOL.arrow : PCOL.bad);
    tags.s.set(pos.sensor.clone().add(V(0.05, 0, 0)), S.sensor);
    tags.c.set(pos.centre.clone().add(V(0, 0.03, 0)), S.centre);
    tags.e.set(pos.effector.clone().add(V(-0.05, 0, 0)), neg ? S.effector : 'Effector pushes the same way as the change (positive feedback)');
    tags.g.set(gTop.clone().add(V(0.02, 0, 0)), `${S.name} (controlled quantity)`);
    tags.sp.set(V(-0.03, -0.17 + GH / 2, 0), `Set point ${S.set} ${S.unit}`);
    tags.d.set(V(0.07, -0.17 + GH / 2, 0), iNow >= 10 ? `Disturbance ${D > 0 ? '+' : ''}${D} ${S.unit}` : '');
    const f = (v: number) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(S.decimals)} ${S.unit}` : 'none: it keeps growing');
    const r: Readout[] = [];
    r.push({ label: 'Loop', value: neg ? 'Negative feedback: the response opposes the change' : 'Positive feedback: the response adds to the change' });
    r.push({ label: 'Now', value: `${(S.set + xNow).toFixed(S.decimals)} ${S.unit} (${f(xNow)} from the set point)` });
    r.push({ label: 'Disturbance (the change with no control)', value: f(D) });
    r.push({ label: 'Error left once settled', value: show ? f(steady) : 'Answer hidden until the reveal', tone: show && (runaway || Math.abs(steady) > Math.abs(D)) ? 'bad' : undefined,
      bar: show && Number.isFinite(steady) ? { share: clamp(Math.abs(steady) / Math.abs(D || 1) / 2, 0, 1), color: '#dc2626' } : undefined });
    r.push({ label: 'Correction made by the loop', value: show ? f(corr) : 'Answer hidden until the reveal' });
    r.push({ label: 'Gain = correction ÷ error', value: show ? (runaway ? `+${gMag.toFixed(1)}: 1 or more, so each round makes it bigger (a vicious cycle)` : `${G.toFixed(1)} (only 1/${(1 - G).toFixed(1)} of the disturbance is left)`) : 'Answer hidden until the reveal' });
    if (show) r.push({ label: 'Over time', value: neg ? 'Settles near the set point' : runaway ? 'Runs away' : 'Settles, further from the set point than with no control', curve: {
      title: `${S.name} after a disturbance, with and without the loop`, x: 'Time (steps)', y: `Change (${S.unit})`, xMin: 0, xMax: 120,
      yMin: Math.min(0, ...pts.map((p) => p[1]), ...open.map((p) => p[1])) * 1.1, yMax: Math.max(0.0001, ...pts.map((p) => p[1]), ...open.map((p) => p[1])) * 1.1,
      series: [{ label: 'No control (gain 0)', color: '#94a3b8', points: open, dashed: true }, { label: neg ? 'With negative feedback' : 'With positive feedback', color: neg ? '#16a34a' : '#dc2626', points: pts }],
      at: [iNow, xNow], marks: [{ x: 10, label: 'Disturbance' }] } });
    r.push({ label: 'Guyton values', value: 'Gain of the baroreceptor reflex about −2; of temperature control in moderate cold about −33. Positive feedback is useful only when something ends it (clotting, childbirth, the nerve impulse)' });
    r.push({ label: 'On this view', value: 'A drawn teaching loop. The gains are the textbook values; the time course and the glucose gain are teaching values' });
    out = r;
  }
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 6) / 6; update(); },
    readouts: () => out,
  };
}

// ---- body fluid compartments -----------------------------------------------------------------------------------------
const FFM_WATER = 0.73; // water share of fat-free mass (teaching value)
function buildFluids(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group();
  const H = 0.24, LMAX = 40; // a tank full = 40 L
  const tICF = physTank(PCOL.icf, 0.06, H), tISF = physTank(PCOL.isf, 0.045, H), tPl = physTank(PCOL.plasma, 0.03, H);
  tICF.object.position.set(-0.13, -0.12, 0); tISF.object.position.set(0.0, -0.12, 0); tPl.object.position.set(0.11, -0.12, 0);
  root.add(tICF.object, tISF.object, tPl.object);
  // the barriers: a cell membrane between intracellular and interstitial, a capillary wall between interstitial and plasma
  const mem = new THREE.Mesh(new THREE.BoxGeometry(0.004, H * 0.9, 0.08), new THREE.MeshStandardMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.7 }));
  mem.position.set(-0.067, -0.12 + H * 0.45, 0);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.004, H * 0.9, 0.08), new THREE.MeshStandardMaterial({ color: 0x9333ea, transparent: true, opacity: 0.6 }));
  cap.position.set(0.058, -0.12 + H * 0.45, 0);
  root.add(mem, cap);
  const flow1 = physArrow(PCOL.icf, 0.003), flow2 = physArrow(PCOL.icf, 0.003);
  root.add(flow1.object, flow2.object);
  const tags = { icf: nameTag('#1d4ed8'), isf: nameTag('#0369a1'), pl: nameTag('#b91c1c'), mem: nameTag('#b45309'), cap: nameTag('#7e22ce'), add: nameTag('#0f172a') };
  const labels = Object.values(tags).map((t) => t.object);
  for (const t of Object.values(tags)) root.add(t.object);

  let values: PlayValues = { weight: 70, fat: 15, hct: 0.42, give: 'none', vol: 1, ...preset };
  let out: Readout[] = [];
  let anim: number | undefined;
  const OSM = 290; // mOsm per kg water, both sides
  const GIVE: Record<string, { label: string; osm: number }> = {
    none: { label: 'Nothing given', osm: 0 },
    water: { label: 'Water (drunk, or 5% glucose once the glucose is used)', osm: 0 },
    iso: { label: 'Isotonic saline (0.9%)', osm: 290 },
    hyper: { label: 'Hypertonic saline (3%)', osm: 1026 },
  };
  function update() {
    const show = values.hideAnswer !== true;
    const W = clamp(Number(values.weight ?? 70), 3, 160), fat = clamp(Number(values.fat ?? 15), 3, 60) / 100, hct = clamp(Number(values.hct ?? 0.42), 0.2, 0.7);
    const tbw = W * (1 - fat) * FFM_WATER;
    const icf0 = (tbw * 2) / 3, ecf0 = tbw / 3;
    const g = GIVE[String(values.give)] ?? GIVE.none;
    let vol = g === GIVE.none ? 0 : clamp(Number(values.vol ?? 1), 0, 3);
    const k = anim === undefined ? 1 : clamp(anim * 1.6, 0, 1); // animation: fluid goes in, then water shifts
    // all of it lands in the extracellular fluid first, then water moves until both sides have the same osmolality
    const solICF = icf0 * OSM, solECF = ecf0 * OSM + vol * g.osm;
    const tbw1 = tbw + vol, osm1 = (solICF + solECF) / tbw1;
    const icf1 = solICF / osm1, ecf1 = tbw1 - icf1;
    const icf = icf0 + (icf1 - icf0) * k, ecf = ecf0 + vol + (ecf1 - ecf0 - vol) * k;
    const isf = ecf * 0.75, pl = ecf * 0.25, blood = pl / (1 - hct);
    tICF.level(icf / LMAX); tISF.level(isf / LMAX); tPl.level(pl / LMAX);
    const dI = icf - icf0;
    flow1.set(V(-0.035, -0.12 + H * 0.6, 0.05), V(-0.1, -0.12 + H * 0.6, 0.05), Math.abs(dI) > 0.05 && dI > 0);
    flow2.set(V(-0.1, -0.12 + H * 0.6, 0.05), V(-0.035, -0.12 + H * 0.6, 0.05), Math.abs(dI) > 0.05 && dI < 0);
    tags.icf.set(tICF.top(icf / LMAX).add(V(-0.13, -0.12, 0)), `Intracellular fluid ${icf.toFixed(1)} L`);
    tags.isf.set(tISF.top(isf / LMAX).add(V(0, -0.12, 0)), `Interstitial fluid ${isf.toFixed(1)} L`);
    tags.pl.set(tPl.top(pl / LMAX).add(V(0.11, -0.12, 0)), `Plasma ${pl.toFixed(1)} L`);
    tags.mem.set(V(-0.067, -0.12 + H * 0.88, 0), 'Cell membranes: water crosses freely, sodium is pumped out');
    tags.cap.set(V(0.058, -0.12 + H * 0.88, 0), 'Capillary walls: water and salts cross, proteins mostly stay in plasma');
    tags.add.set(V(0.11, -0.12 + H + 0.02, 0), vol > 0 ? `${vol} L given into the blood` : '');
    const L = (x: number) => `${x.toFixed(1)} L`;
    const pct = (x: number) => `${Math.round((x / W) * 100)}% of body weight`;
    const r: Readout[] = [];
    r.push({ label: 'Total body water (73% of the fat-free mass)', value: `${L(tbw + vol)} (${pct(tbw + vol)})` });
    r.push({ label: 'Intracellular fluid (two thirds at the start)', value: show ? `${L(icf)} (${dI >= 0 ? '+' : ''}${dI.toFixed(2)} L)` : 'Answer hidden until the reveal' });
    r.push({ label: 'Extracellular fluid: interstitial (three quarters) and plasma (one quarter)', value: show ? `${L(ecf)}: ${L(isf)} interstitial, ${L(pl)} plasma` : 'Answer hidden until the reveal' });
    r.push({ label: 'Blood volume = plasma ÷ (1 − haematocrit)', value: `${L(blood)} (${pct(blood)})` });
    r.push({ label: 'Body fluid osmolality', value: show ? `${osm1.toFixed(0)} mOsm/kg water (${OSM} before)` : 'Answer hidden until the reveal', tone: show && Math.abs(osm1 - OSM) > 5 ? 'warn' : undefined });
    if (g !== GIVE.none && vol > 0) r.push({ label: 'Where the litre went', value: g.osm === 0 ? 'Spread through all body water: about two thirds into cells (cells swell a little)' : g.osm === OSM ? 'Stays outside the cells: it raises the extracellular volume only' : 'Draws water out of the cells: the extracellular fluid grows by more than the volume given, the cells shrink' });
    r.push({ label: 'Guyton values (70 kg adult)', value: 'Body water about 60% of body weight (about 42 L): about 28 L inside cells, about 14 L outside (about 11 L interstitial, about 3 L plasma); blood about 7% of body weight (about 5 L)' });
    r.push({ label: 'Body water by age and fat', value: 'About 75% of body mass in infants, 50 to 60% in adults, as low as 45% in old age; fat holds little water, so leaner bodies hold more' });
    r.push({ label: 'On this view', value: 'Drawn tanks to the same scale (a full tank is 40 L). Teaching values: 73% water in the fat-free mass, the two-thirds and quarter splits, both sides at 290 mOsm, saline taken as 290 (0.9%) and 1026 (3%) mOsm per litre' });
    out = r;
  }
  return {
    object: root, labels,
    setControls(v) { values = { ...values, ...v }; anim = undefined; update(); },
    animate(t) { anim = t <= 0 ? undefined : (t % 5) / 5; update(); },
    readouts: () => out,
  };
}
