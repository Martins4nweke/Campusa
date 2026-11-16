// Physiology P5, body fluids and kidneys (Guyton and Hall, 12th ed., ch. 25 to 31, for facts and normal values only; all
// wording, drawings and graphs are Ossevia's own, computed by physKidneyModel.ts). Real Z-Anatomy parts: the kidneys,
// ureters, adrenal glands, renal vessels and abdominal aorta, and the lungs. Drawn: the nephron and its cortex and medulla,
// the glomerulus with its arterioles, the macula densa, the pituitary.
//   modes: nephron, gfr, autoreg, tubule, clearance, countercurrent, water, raas, acidbase, diuretic.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { physArrow } from './physFoundation';
import { real, asset, tubeAlong, dots, lerpHex, memo, centreline, ARTCOL, type Real, type Spec } from './physCirc';
import * as K from './physKidneyModel';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const HIDDEN = 'Answer hidden until the reveal';
const f0 = (x: number) => x.toFixed(0).replace('-', '−'), f1 = (x: number) => x.toFixed(1).replace('-', '−'), f2 = (x: number) => x.toFixed(2).replace('-', '−');
const num = (v: PlayValues, k: string, d: number, a: number, b: number) => clamp(Number(v[k] ?? d), a, b);
const pick = <T extends string>(v: unknown, keys: readonly T[], d: T): T => (keys.includes(String(v) as T) ? (String(v) as T) : d);
const mat = (color: number, opacity = 1) => new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.85, roughness: 0.6 });

// ---- real parts ---------------------------------------------------------------------------------------------------------
const KIDNEYS: Spec[] = [
  { url: 'abdomen/organ.glb', names: { kidney: (n) => /^Kidney/.test(n), ureter: (n) => /^Ureter/.test(n), adrenal: (n) => /Suprarenal gland/.test(n) }, color: { kidney: 0x9f1239, ureter: 0xfacc15, adrenal: 0xd97706 }, opacity: 0.92 },
  { url: 'abdomen/artery.glb', names: { renal: (n) => /renal artery/i.test(n), aorta: (n) => /Abdominal aorta/.test(n) }, color: { renal: ARTCOL, aorta: ARTCOL }, opacity: 1 },
  { url: 'abdomen/vein.glb', names: { vein: (n) => /renal vein|Inferior vena cava/i.test(n) }, color: { vein: 0x1d4ed8 }, opacity: 0.9 },
];
const LUNGS: Spec = { url: 'thorax/organ.glb', names: { lung: (n) => /lobe of (left|right) lung/.test(n) }, color: { lung: 0xf9a8d4 }, opacity: 0.55 };
const KPLACE = { c: V(0, 1.1, 0.0), s: 2.6 };

// ---- the drawn nephron --------------------------------------------------------------------------------------------------
// Local units: cortex y 0.06 to 0.2, outer medulla 0.06 to −0.08, inner medulla to −0.24. Drawn, not to scale.
// Materials are always reached through their mesh: the viewer clones the materials of a scene when it loads a concept.
const mm = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;
type Neph = { group: THREE.Group; seg: Record<K.SegId, THREE.Mesh>; path: THREE.CatmullRomCurve3; band: THREE.Mesh[]; glom: THREE.Mesh; site: THREE.Mesh; pointOf: (x: number) => THREE.Vector3 };
const SEGPTS: Record<K.SegId, [number, number][]> = {
  glom: [[0.0, 0.16], [0.01, 0.155]],
  pt: [[0.01, 0.155], [0.035, 0.175], [0.055, 0.15], [0.04, 0.125], [0.065, 0.11], [0.08, 0.13], [0.09, 0.1], [0.085, 0.06]],
  tdl: [[0.085, 0.06], [0.085, -0.08], [0.088, -0.2], [0.1, -0.225]],
  tal: [[0.1, -0.225], [0.112, -0.2], [0.115, -0.08], [0.115, 0.06], [0.11, 0.13]],
  dct: [[0.11, 0.13], [0.06, 0.18], [0.02, 0.19], [-0.02, 0.17], [-0.04, 0.14]],
  cd: [[-0.04, 0.14], [-0.045, 0.06], [-0.045, -0.1], [-0.045, -0.24]],
};
function drawNephron(): Neph {
  const group = new THREE.Group(), seg = {} as Record<K.SegId, THREE.Mesh>;
  const col: Record<K.SegId, number> = { glom: 0xdc2626, pt: 0xf59e0b, tdl: 0x60a5fa, tal: 0x2563eb, dct: 0x10b981, cd: 0x8b5cf6 };
  const all: THREE.Vector3[] = [];
  for (const s of K.SEGMENTS) {
    const pts = SEGPTS[s.id].map(([x, y]) => V(x, y, 0));
    if (s.id !== 'glom') { const m = tubeAlong(pts, s.id === 'tdl' ? 0.0035 : 0.005, col[s.id], 0.9); seg[s.id] = m; group.add(m); }
    for (const p of pts) if (!all.length || all[all.length - 1].distanceTo(p) > 1e-4) all.push(p);
  }
  const glom = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), mat(col.glom)); glom.position.set(-0.005, 0.165, 0); group.add(glom);
  seg.glom = glom;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), mat(0xfde68a, 0.25)); cap.position.copy(glom.position); group.add(cap);
  const band: THREE.Mesh[] = [];
  const cortex = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.02), mat(0xfde2e4, 0.18)); cortex.position.set(0.035, 0.135, -0.02); group.add(cortex);
  for (let k = 0; k < 8; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.0375, 0.02), mat(0xfef3c7, 0.85)); band.push(b); b.position.set(0.035, 0.06 - 0.0375 * (k + 0.5), -0.02); group.add(b); }
  const site = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 10, 30), mat(0xef4444)); site.visible = false; group.add(site);
  const path = new THREE.CatmullRomCurve3(all);
  const pointOf = (x: number) => { const s = K.SEGMENTS.find((q) => x >= q.x0 && x <= q.x1) ?? K.SEGMENTS[K.SEGMENTS.length - 1], pts = SEGPTS[s.id].map(([a, b]) => V(a, b, 0)); return new THREE.CatmullRomCurve3(pts.length > 1 ? pts : [pts[0], pts[0].clone().add(V(1e-4))]).getPointAt(clamp((x - s.x0) / (s.x1 - s.x0), 0, 1)); };
  return { group, seg, path, band, glom, site, pointOf };
}
const osmHex = (o: number) => lerpHex(0xfef3c7, 0x9a3412, Math.pow(clamp((o - 300) / 1100, 0, 1), 0.7)); // pale = 300, dark = 1400 mOsm/kg
function tintMedulla(n: Neph, inter: number[]) { inter.forEach((o, k) => mm(n.band[k]).color.setHex(osmHex(o))); }
/** Tubular fluid osmolality along the nephron (0 to 1) for a medulla and a urine osmolality. */
function fluidOsm(x: number, med: ReturnType<typeof K.medulla>, uOsm: number) {
  const n = med.inter.length, s = K.SEGMENTS.find((q) => x >= q.x0 && x <= q.x1) ?? K.SEGMENTS[5], f = clamp((x - s.x0) / (s.x1 - s.x0), 0, 1);
  if (s.id === 'glom' || s.id === 'pt') return 300;
  if (s.id === 'tdl') return med.inter[Math.min(n - 1, Math.floor(f * n))];
  if (s.id === 'tal') return med.asc[Math.max(0, Math.min(n - 1, Math.floor((1 - f) * n)))] * (1 - 0.3 * f) + med.earlyDistal * 0.3 * f;
  if (s.id === 'dct') return med.earlyDistal * (1 - 0.3 * f) + Math.min(300, uOsm) * 0.3 * f;
  return Math.min(300, uOsm) + (uOsm - Math.min(300, uOsm)) * f;
}
/** Dots flowing along the nephron, denser where more fluid remains. */
function flowDots(n: Neph, d: ReturnType<typeof dots>, waterLeft: number[], t: number, color?: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 140; i++) {
    const x = ((i / 140) + t * 0.04) % 1, s = K.SEGMENTS.findIndex((q) => x >= q.x0 && x <= q.x1), share = waterLeft[Math.max(0, s)] / waterLeft[0];
    if (((i * 0.6180339) % 1) < Math.max(0.03, Math.sqrt(share))) pts.push(n.pointOf(x));
  }
  d.set(pts); void color;
}

export async function buildPhysKidney(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'nephron')) {
    case 'gfr': return buildGfr(preset);
    case 'autoreg': return buildAutoreg(preset);
    case 'tubule': return buildTubule(preset);
    case 'clearance': return buildClearance(preset);
    case 'countercurrent': return buildCounter(preset);
    case 'water': return buildWater(base, preset);
    case 'raas': return buildRaas(base, preset);
    case 'acidbase': return buildAcidBase(base, preset);
    case 'diuretic': return buildDiuretic(preset);
    default: return buildNephron(base, preset);
  }
}
const segAt = (x: number) => K.SEGMENTS.find((q) => x >= q.x0 && x <= q.x1) ?? K.SEGMENTS[5];
const SEGMARK = K.SEGMENTS.slice(1).map((s) => ({ x: s.x0, label: s.id === 'pt' ? 'PT' : s.id === 'tdl' ? 'Desc.' : s.id === 'tal' ? 'Asc.' : s.id === 'dct' ? 'DCT' : 'CD' }));
const stepPts = (vals: number[]) => { const out: [number, number][] = []; K.SEGMENTS.forEach((s, i) => { out.push([s.x0, vals[Math.max(0, i - 1)] ?? vals[0]], [s.x1, vals[i]]); }); return out; };

// ---- 1. the nephron ------------------------------------------------------------------------------------------------------
function buildNephron(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, { c: V(0.07, 1.1, 0.0), s: 1.5 }, KIDNEYS.slice(0, 2), () => redraw.now()); R.group.position.x = -0.24; root.add(R.group);
  const n = drawNephron(); n.group.scale.setScalar(1.25); n.group.position.set(0.05, -0.02, 0); root.add(n.group);
  const flow = dots(0x0ea5e9, 140, 0.0035); n.group.add(flow.object);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), mat(0xfacc15)); n.group.add(marker);
  const tags = { kid: nameTag('#9f1239'), here: nameTag('#0f172a'), cortex: nameTag('#9f1239'), med: nameTag('#7c2d12') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, adh = num(v, 'adh', 0.5, 0, 1);
    const x = anim === undefined ? num(v, 'at', 0.2, 0, 1) : (anim % 12) / 12;
    const t = K.tubule({ adh }), med = K.medulla({ adh }), s = segAt(x), si = K.SEGMENTS.indexOf(s);
    tintMedulla(n, med.inter); flowDots(n, flow, t.left.water, anim ?? 0);
    marker.position.copy(n.pointOf(x)); for (const q of K.SEGMENTS) mm(n.seg[q.id]).emissive?.setHex(q.id === s.id ? 0x7c2d12 : 0x000000);
    const osm = fluidOsm(x, med, t.urineOsm), left = t.left.water[si];
    tags.kid.set(R.at(-0.03, 1.2, 0).add(R.group.position), 'Real kidney: about a million nephrons each');
    tags.here.set(marker.position.clone().multiplyScalar(1.25).add(n.group.position).add(V(0.05, 0.02, 0)), show ? `${s.name}: ${f0(osm)} mOsm/kg` : s.name);
    tags.cortex.set(V(0.25, 0.22, 0), 'Cortex'); tags.med.set(V(0.25, -0.2, 0), show ? `Medulla: up to ${f0(med.tip)} mOsm/kg` : 'Medulla');
    const xs: [number, number][] = [], ws = stepPts(t.left.water.map((w) => (w / t.left.water[0]) * 100));
    for (let i = 0; i <= 100; i++) xs.push([i / 100, fluidOsm(i / 100, med, t.urineOsm)]);
    const what: Record<K.SegId, string> = {
      glom: 'Plasma is filtered: water, salts, glucose and small molecules pass; cells and proteins stay in the blood. About 180 L a day.',
      pt: 'Takes back about two thirds of the water and sodium, and all the glucose and amino acids; secretes acids, bases and drugs. Fluid stays at about 300 mOsm/kg.',
      tdl: 'Lets water out into the salty medulla but holds solute, so the fluid becomes concentrated toward the bend.',
      tal: 'Pumps sodium, potassium and chloride out (Na–K–2Cl) but keeps water in: the fluid is diluted and the medulla made salty.',
      dct: 'Takes back more sodium and chloride (Na–Cl co-transport), still keeping water: the fluid is at its most dilute.',
      cd: 'Fine-tunes: aldosterone sets sodium uptake and potassium secretion, ADH sets how much water leaves into the medulla.',
    };
    const out: Readout[] = [];
    out.push({ label: s.name, value: what[s.id] });
    out.push({ label: 'Here', value: show ? `${f1(left)} L/day of fluid left (${f1((left / 180) * 100)}% of the filtrate), about ${f0(osm)} mOsm/kg` : HIDDEN });
    out.push({ label: 'Urine', value: show ? `${f2(t.urineL)} L/day at ${f0(t.urineOsm)} mOsm/kg (ADH ${f0(adh * 100)}%): ${f1(100 - (t.urineL / 180) * 100)}% of the filtered water is taken back` : HIDDEN, bar: show ? { share: clamp(t.urineOsm / 1400, 0, 1), color: '#a16207' } : undefined });
    if (show) out.push({ label: 'Osmolality of the tubular fluid', value: 'From Bowman\'s capsule to the end of the collecting duct', curve: { title: 'Osmolality of the tubular fluid along the nephron', x: 'Along the nephron', y: 'mOsm/kg', xMin: 0, xMax: 1, yMin: 0, yMax: 1450, series: [{ label: 'Tubular fluid', color: '#7c2d12', points: xs }], at: [x, osm], marks: SEGMARK } });
    if (show) out.push({ label: 'Fluid left', value: 'Share of the filtrate still in the tubule at the end of each part', curve: { title: 'Share of the filtered water still in the tubule', x: 'Along the nephron', y: '% of filtrate', xMin: 0, xMax: 1, yMin: 0, yMax: 100, series: [{ label: 'Water left', color: '#0ea5e9', points: ws }], at: [x, (left / 180) * 100], marks: SEGMARK } });
    out.push({ label: 'Guyton values', value: 'About 1 million nephrons in each kidney; GFR about 125 mL/min (180 L/day) and urine about 1 to 1.5 L/day, so more than 99% of the filtered water is reabsorbed; the proximal tubule takes back about 65% of the sodium and water and nearly all the glucose and amino acids; the thick ascending limb is impermeable to water; urine can range from about 50 to 1200 mOsm/kg' });
    out.push({ label: 'On this view', value: 'The kidney, ureter and adrenal gland are the real Z-Anatomy models; the nephron, cortex and medulla are drawn (not to scale) and the medulla is coloured by the computed osmolality. Every value comes from Ossevia\'s segment-by-segment tubule model and countercurrent model; the share each segment takes back is a teaching value set to the textbook percentages' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { adh: 0.5, at: 0.2, ...preset }, update, redraw);
}

// ---- 2. glomerular filtration -------------------------------------------------------------------------------------------
function glomScene() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 18), mat(0xdc2626, 0.85)); g.add(ball);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 28, 20), mat(0xfde68a, 0.22)); g.add(cap);
  const aff = tubeAlong([V(-0.28, 0.06), V(-0.14, 0.05), V(-0.05, 0.02)], 0.012, 0xdc2626, 0.95);
  const eff = tubeAlong([V(-0.05, -0.02), V(-0.14, -0.05), V(-0.28, -0.06)], 0.009, 0x9f1239, 0.95);
  const pt = tubeAlong([V(0.07, -0.02), V(0.15, -0.06), V(0.22, -0.02), V(0.28, -0.08)], 0.016, 0xf59e0b, 0.7);
  const md = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 10), mat(0x10b981)); md.position.set(-0.07, 0.045, 0.02);
  g.add(aff, eff, pt, md);
  return { g, ball, aff, eff, md };
}
function setTube(m: THREE.Mesh, k: number) { m.scale.set(1, clamp(k, 0.3, 2), clamp(k, 0.3, 2)); }
function buildGfr(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const s = glomScene(); root.add(s.g);
  const fil = dots(0xfbbf24, 120, 0.003); root.add(fil.object);
  const tags = { aff: nameTag('#b91c1c'), eff: nameTag('#9f1239'), glom: nameTag('#0f172a'), pt: nameTag('#b45309') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true;
    const inp = { pa: num(v, 'pa', 100, 40, 200), ra: num(v, 'ra', 1, 0.4, 3), re: num(v, 're', 1, 0.4, 4), prot: num(v, 'prot', 7.4, 3, 10), pb: num(v, 'pb', 18, 5, 50), kf: num(v, 'kf', 1, 0.2, 2) };
    const g = K.glomerulus(inp), g0 = K.glomerulus();
    setTube(s.aff, Math.pow(1 / inp.ra, 0.25)); setTube(s.eff, Math.pow(1 / inp.re, 0.25));
    (s.ball.material as THREE.MeshStandardMaterial).color.setHex(lerpHex(0xfca5a5, 0x7f1d1d, (g.pg - 30) / 50));
    const t = anim ?? 0, pts: THREE.Vector3[] = [], n = Math.round(clamp(g.gfr / 125, 0, 2.5) * 40);
    for (let i = 0; i < n; i++) { const f = ((i / Math.max(1, n)) + t * 0.2) % 1, a = i * 2.4; pts.push(f < 0.3 ? V(0.05 * Math.cos(a) * (1 + f), 0.05 * Math.sin(a) * (1 + f), 0.02 * Math.sin(a * 1.7)) : V(0.07 + (f - 0.3) * 0.3, -0.02 - 0.05 * Math.sin((f - 0.3) * 6), 0.006 * Math.cos(a))); }
    fil.set(pts);
    tags.aff.set(V(-0.2, 0.1, 0), show ? `Afferent arteriole (tone ${f2(inp.ra)} ×)` : 'Afferent arteriole');
    tags.eff.set(V(-0.2, -0.1, 0), show ? `Efferent arteriole (tone ${f2(inp.re)} ×)` : 'Efferent arteriole');
    tags.glom.set(V(0, 0.12, 0), show ? `Glomerulus: ${f0(g.pg)} mmHg` : 'Glomerulus in Bowman\'s capsule');
    tags.pt.set(V(0.24, 0.03, 0), show ? `Filtrate ${f0(g.gfr)} mL/min` : 'To the proximal tubule');
    const effPts: [number, number][] = [], rbfPts: [number, number][] = [];
    for (let re = 0.4; re <= 4.001; re += 0.1) { const q = K.glomerulus({ ...inp, re }); effPts.push([re, q.gfr]); rbfPts.push([re, q.rbf / 10]); }
    const out: Readout[] = [];
    out.push({ label: 'GFR', value: show ? `${f0(g.gfr)} mL/min (${f0((g.gfr * 1.44))} L/day; normal ${f0(g0.gfr)}); renal blood flow ${f0(g.rbf)} mL/min, filtration fraction ${f2(g.ff)}` : HIDDEN, bar: show ? { share: clamp(g.gfr / 250, 0, 1), color: '#dc2626' } : undefined });
    out.push({ label: 'Forces (mmHg)', value: show ? `Glomerular pressure ${f0(g.pg)} − Bowman's capsule ${f0(g.pb)} − plasma protein pull ${f0(g.piMean)} (from ${f0(g.piA)} at the start to ${f0(g.piE)} at the end, as filtering concentrates the protein) = net ${f1(g.nfp)}` : HIDDEN });
    out.push({ label: 'Arterioles', value: 'Narrowing the afferent arteriole lowers glomerular pressure, flow and GFR. Narrowing the efferent arteriole raises glomerular pressure, so GFR rises at first; but blood flow falls, the protein left behind pulls harder, and with strong constriction GFR falls again' });
    if (show) out.push({ label: 'Net filtration pressure along the capillary', value: '', curve: { title: 'Net filtration pressure from the afferent to the efferent end of the glomerular capillary', x: 'Along the glomerular capillary', y: 'mmHg', xMin: 0, xMax: 1, yMin: -5, yMax: 40, series: [{ label: 'Net filtration pressure', color: '#dc2626', points: g.along }] } });
    if (show) out.push({ label: 'GFR against efferent tone', value: 'Blood flow shown ÷ 10 to share the scale', curve: { title: 'GFR and renal blood flow (÷10) as the efferent arteriole narrows', x: 'Efferent tone (× normal)', y: 'mL/min', xMin: 0.4, xMax: 4, yMin: 0, yMax: 220, series: [{ label: 'GFR', color: '#dc2626', points: effPts }, { label: 'Renal blood flow ÷ 10', color: '#64748b', points: rbfPts, dashed: true }], at: [inp.re, g.gfr] } });
    out.push({ label: 'Guyton values', value: 'GFR about 125 mL/min; renal blood flow about 1100 mL/min (about 22% of cardiac output); filtration fraction about 0.2; glomerular pressure about 60, Bowman\'s capsule about 18, plasma colloid osmotic pressure about 28 rising to about 36, net about 10 mmHg; filtration coefficient about 12.5 mL/min per mmHg; moderate efferent constriction raises GFR a little, strong constriction lowers it' });
    out.push({ label: 'On this view', value: 'The glomerulus, its arterioles and the start of the proximal tubule are drawn. GFR is computed by integrating filtration along the capillary as the protein concentrates (the Landis–Pappenheimer relation for oncotic pressure), with the vascular resistances in series; this model\'s oncotic pressure rises a little more steeply than the textbook\'s, so its net pressure is about 6 rather than 10 mmHg for the same GFR' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { pa: 100, ra: 1, re: 1, prot: 7.4, pb: 18, kf: 1, ...preset }, update, redraw);
}

// ---- 3. renal autoregulation --------------------------------------------------------------------------------------------
function buildAutoreg(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const s = glomScene(); root.add(s.g);
  const tags = { aff: nameTag('#b91c1c'), md: nameTag('#047857'), glom: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, on = v.auto !== false;
    const pa = anim === undefined ? num(v, 'pa', 100, 40, 220) : 50 + ((anim * 12) % 170);
    const a = K.autoregulate(pa, on), off = K.autoregulate(pa, false);
    setTube(s.aff, Math.pow(1 / a.ra, 0.25));
    (s.ball.material as THREE.MeshStandardMaterial).color.setHex(lerpHex(0xfca5a5, 0x7f1d1d, (a.g.pg - 30) / 50));
    (s.md.material as THREE.MeshStandardMaterial).emissive.setHex(lerpHex(0x000000, 0x10b981, clamp((a.g.gfr - 100) / 60, 0, 1)));
    tags.aff.set(V(-0.2, 0.1, 0), show ? `Afferent tone ${f2(a.ra)} × normal` : 'Afferent arteriole');
    tags.md.set(V(-0.07, 0.1, 0.02), 'Macula densa (senses NaCl reaching the distal tubule)');
    tags.glom.set(V(0.05, -0.12, 0), show ? `Arterial pressure ${f0(pa)} mmHg → GFR ${f0(a.g.gfr)} mL/min` : `Arterial pressure ${f0(pa)} mmHg`);
    const gOn: [number, number][] = [], gOff: [number, number][] = [], bOn: [number, number][] = [];
    for (let p = 50; p <= 220; p += 5) { const q = K.autoregulate(p, true), w = K.autoregulate(p, false); gOn.push([p, q.g.gfr]); gOff.push([p, w.g.gfr]); bOn.push([p, q.g.rbf / 10]); }
    const out: Readout[] = [];
    out.push({ label: 'At this pressure', value: show ? `GFR ${f0(a.g.gfr)} mL/min and renal blood flow ${f0(a.g.rbf)} mL/min${on ? '' : ' (autoregulation off)'}; without autoregulation GFR would be ${f0(off.g.gfr)}` : HIDDEN, tone: !show ? undefined : Math.abs(a.g.gfr - 125) > 25 ? 'warn' : 'ok' });
    out.push({ label: 'How', value: 'Tubuloglomerular feedback: if GFR rises, more sodium chloride reaches the macula densa, which signals the afferent arteriole to narrow, bringing GFR back (and the reverse, with renin release when it falls). The myogenic response: the afferent arteriole\'s muscle contracts when it is stretched by a higher pressure' });
    if (show) out.push({ label: 'GFR against arterial pressure', value: 'Dashed: autoregulation off. Blood flow shown ÷ 10', curve: { title: 'GFR and renal blood flow (÷10) against arterial pressure', x: 'Mean arterial pressure (mmHg)', y: 'mL/min', xMin: 50, xMax: 220, yMin: 0, yMax: 260, series: [{ label: 'GFR, autoregulating', color: '#dc2626', points: gOn }, { label: 'GFR, no autoregulation', color: '#94a3b8', points: gOff, dashed: true }, { label: 'Blood flow ÷ 10', color: '#64748b', points: bOn }], at: [pa, a.g.gfr], marks: [{ x: 75, label: '75' }, { x: 160, label: '160' }] } });
    out.push({ label: 'Guyton values', value: 'GFR and renal blood flow are held nearly constant between about 75 and 160 mmHg; tubuloglomerular feedback works through the macula densa, which both dilates the afferent arteriole and releases renin (angiotensin II then narrows the efferent arteriole) when the NaCl reaching it falls; autoregulation is not perfect, so urine output still rises with pressure (pressure diuresis)' });
    out.push({ label: 'On this view', value: 'The glomerulus, arterioles and macula densa are drawn. The afferent tone is computed to hold GFR near 125 mL/min within limits of 0.4 to 2.6 times normal (teaching values); the glomerular filtration itself is the same computed model as the GFR view' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { pa: 100, auto: true, ...preset }, update, redraw);
}

// ---- 4. tubular reabsorption and secretion -------------------------------------------------------------------------------
const TUB_SUBS = ['na', 'water', 'k', 'hco3', 'glucose', 'urea', 'creat', 'inulin'] as const;
function buildTubule(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const n = drawNephron(); n.group.scale.setScalar(1.6); n.group.position.set(-0.05, -0.02, 0); root.add(n.group);
  const flow = dots(0x0ea5e9, 140, 0.003); n.group.add(flow.object);
  const arrows = K.SEGMENTS.slice(1).map(() => physArrow(0x16a34a, 0.0028)); for (const a of arrows) root.add(a.object);
  const tags = { sub: nameTag('#0f172a'), seg: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, sub = pick(v.sub, TUB_SUBS, 'na'), adh = num(v, 'adh', 0.5, 0, 1), glu = num(v, 'glu', 100, 50, 600);
    const t = K.tubule({ adh, glucose: glu }), med = K.medulla({ adh }), info = K.SUBST[sub], L = t.left[sub], F = t.filtered[sub];
    tintMedulla(n, med.inter); flowDots(n, flow, t.left.water, anim ?? 0);
    K.SEGMENTS.slice(1).forEach((s, i) => {
      const d = L[i] - L[i + 1], mid = n.pointOf((s.x0 + s.x1) / 2).multiplyScalar(1.6).add(n.group.position), len = clamp((Math.abs(d) / F) * 0.25, 0.008, 0.08);
      const out = d > 0; arrows[i].set(out ? mid : mid.clone().add(V(len, 0, 0)), out ? mid.clone().add(V(len, 0, 0)) : mid, show && Math.abs(d) / F > 0.002);
      ((arrows[i].object.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex(out ? 0x16a34a : 0xdc2626);
    });
    tags.sub.set(V(0.22, 0.28, 0), `${info.name}: green arrows = taken back, red = secreted`);
    tags.seg.set(V(0.22, -0.32, 0), show ? `Excreted ${f1((t.urine[sub] / F) * 100)}% of the filtered ${info.name.toLowerCase()}` : '');
    const pct = L.map((x) => (x / F) * 100), tfp = L.map((x, i) => (x / F) / (t.left.water[i] / t.left.water[0]));
    const unit = info.unit, fmt = (x: number) => (x >= 100 ? f0(x) : x >= 1 ? f1(x) : f2(x));
    const out: Readout[] = [];
    out.push({ label: `${info.name} per day`, value: show ? `Filtered ${fmt(F)} ${unit}; left after each part: ${K.SEGMENTS.slice(1).map((s, i) => `${s.name.toLowerCase()} ${fmt(L[i + 1])}`).join(', ')}; excreted ${fmt(t.urine[sub])} ${unit}` : HIDDEN });
    out.push({ label: 'Where it is handled', value: ({
      na: 'About 65% in the proximal tubule, about 25% in the thick ascending limb (Na–K–2Cl), about 5% in the early distal tubule (Na–Cl) and the last few per cent in the collecting ducts, set by aldosterone; well under 1% is excreted',
      water: 'About 65% in the proximal tubule and about 15% in the thin descending limb; none in the ascending limb or early distal tubule; the rest in the collecting ducts as ADH allows',
      k: 'Most is taken back in the proximal tubule and loop; the amount excreted is set by secretion in the late distal tubule and collecting ducts, raised by aldosterone, potassium intake and distal flow',
      hco3: 'About 85% is taken back in the proximal tubule (by secreted hydrogen ions and carbonic anhydrase), most of the rest in the loop and distal parts: normally almost none is excreted',
      glucose: 'All taken back in the proximal tubule by sodium–glucose co-transport, unless the filtered load exceeds the transport maximum (raise the plasma glucose)',
      urea: 'About half is reabsorbed passively as water leaves; with ADH the inner medullary collecting duct lets more urea out, adding to the medullary gradient',
      creat: 'Filtered and not reabsorbed; a little is secreted, so creatinine clearance slightly overestimates GFR',
      inulin: 'Filtered and neither reabsorbed nor secreted: the amount stays the same, so its concentration rises as water leaves; its clearance equals GFR',
    } as Record<string, string>)[sub] });
    if (show) out.push({ label: 'Share left along the nephron', value: 'Of the amount filtered', curve: { title: `Share of the filtered ${info.name.toLowerCase()} still in the tubule`, x: 'Along the nephron', y: '% of filtered', xMin: 0, xMax: 1, yMin: 0, yMax: Math.max(100, ...pct) * 1.05, series: [{ label: info.name, color: '#0f172a', points: stepPts(pct) }], marks: SEGMARK } });
    if (show && sub !== 'water') out.push({ label: 'Tubular fluid ÷ plasma concentration', value: 'Above 1: concentrated by water leaving faster than the solute', curve: { title: `Tubular fluid to plasma concentration ratio for ${info.name.toLowerCase()}`, x: 'Along the nephron', y: 'TF/P', xMin: 0, xMax: 1, yMin: 0, yMax: Math.min(150, Math.max(3, ...tfp) * 1.1), series: [{ label: 'TF/P', color: '#7c3aed', points: stepPts(tfp) }], marks: SEGMARK } });
    out.push({ label: 'Guyton values', value: 'Per day about 180 L of water, 25,560 mEq of sodium and 180 g of glucose are filtered; about 1.5 L, 150 mEq and none of the glucose are excreted; the proximal tubule reabsorbs about 65% of filtered sodium and water; urea about half reabsorbed; creatinine slightly secreted; potassium excretion set by distal secretion' });
    out.push({ label: 'On this view', value: 'The nephron is drawn; arrows are sized by the computed amount taken back (green) or secreted (red) in each part. The share each part takes is a teaching value set to the textbook percentages; the medulla colour is the computed osmolality' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { sub: 'na', adh: 0.5, glu: 100, ...preset }, update, redraw);
}

// ---- 5. clearance ---------------------------------------------------------------------------------------------------------
function buildClearance(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const n = drawNephron(); n.group.scale.setScalar(1.5); n.group.position.set(-0.08, -0.02, 0); root.add(n.group);
  const subDots = dots(0x7c3aed, 120, 0.004); n.group.add(subDots.object);
  const tags = { sub: nameTag('#6d28d9'), urine: nameTag('#a16207') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, sub = pick(v.sub, K.CLEAR_SUBST, 'inulin'), glu = num(v, 'glu', 100, 50, 600), gk = num(v, 'gfr', 1, 0.2, 1.5);
    const c = K.clearance(sub, { glucose: glu, gfr: 125 * gk }), t = K.tubule({ glucose: glu, gfr: 125 * gk });
    // dots of the substance: as many as remain at each point (secreted ones join in the proximal tubule)
    const share = (x: number) => { const i = K.SEGMENTS.indexOf(segAt(x)); if (sub === 'pah') return x < 0.06 ? 0.2 : 0.95; if (sub === 'glucose') return x < 0.32 ? 1 - (1 - c.ratio) * (x / 0.32) : c.ratio; const key = sub === 'creat' ? 'creat' : sub; return (t.left[key]?.[i] ?? 1) / (t.filtered[key] ?? 1); };
    const pts: THREE.Vector3[] = [], tt = anim ?? 0;
    for (let i = 0; i < 120; i++) { const x = ((i / 120) + tt * 0.04) % 1; if (((i * 0.6180339) % 1) < clamp(share(x), 0.02, 1)) pts.push(n.pointOf(x)); }
    subDots.set(pts);
    tags.sub.set(V(0.22, 0.27, 0), `${K.CLEAR_NAME[sub]} in the tubule (purple)`);
    tags.urine.set(V(-0.15, -0.35, 0), show ? `Clearance ${f0(c.c)} mL/min` : 'Urine');
    const all = K.CLEAR_SUBST.map((s) => ({ s, c: K.clearance(s, { glucose: glu, gfr: 125 * gk }).c }));
    const gPts = { f: [] as [number, number][], r: [] as [number, number][], e: [] as [number, number][] };
    for (let g = 0; g <= 800; g += 20) { const L = (125 * gk * g) / 100, r = K.gluReabs(L); gPts.f.push([g, L]); gPts.r.push([g, r]); gPts.e.push([g, Math.max(0, L - r)]); }
    const out: Readout[] = [];
    out.push({ label: `${K.CLEAR_NAME[sub]} clearance`, value: show ? `${f1(c.c)} mL/min: ${c.note}. Compared with GFR (${f0(125 * gk)} mL/min): ${f2(c.c / (125 * gk))} times` : HIDDEN, bar: show ? { share: clamp(c.c / 700, 0, 1), color: '#7c3aed' } : undefined });
    out.push({ label: 'The idea', value: 'Clearance is the volume of plasma cleared of a substance each minute: urine concentration × urine flow ÷ plasma concentration. A substance only filtered (inulin) is cleared at the GFR; one also reabsorbed is cleared less; one also secreted is cleared more; one almost wholly removed in a single pass (PAH) measures renal plasma flow' });
    if (show) out.push({ label: 'All of them now', value: all.map((x) => `${K.CLEAR_NAME[x.s].split(' (')[0]} ${x.c >= 10 ? f0(x.c) : f2(x.c)}`).join(' · ') + ' mL/min' });
    if (show) out.push({ label: 'Glucose: filtered, reabsorbed and excreted', value: 'Excretion begins near 200 mg/dL (the threshold), before the transport maximum is reached, because nephrons differ (splay)', curve: { title: 'Glucose filtered, reabsorbed and excreted against plasma glucose', x: 'Plasma glucose (mg/dL)', y: 'mg/min', xMin: 0, xMax: 800, yMin: 0, yMax: 1000 * gk + 50, series: [{ label: 'Filtered load', color: '#94a3b8', points: gPts.f, dashed: true }, { label: 'Reabsorbed', color: '#16a34a', points: gPts.r }, { label: 'Excreted', color: '#dc2626', points: gPts.e }], at: sub === 'glucose' ? [glu, Math.max(0, (125 * gk * glu) / 100 - K.gluReabs((125 * gk * glu) / 100))] : undefined, marks: [{ x: 200, label: 'Threshold' }] } });
    out.push({ label: 'Guyton values', value: 'Inulin clearance equals GFR, about 125 mL/min; creatinine clearance slightly higher; PAH clearance about 585 mL/min, about 90% of the renal plasma flow (about 650); urea about half the GFR; sodium about 1 mL/min; glucose normally zero, with a threshold of about 200 mg/dL and a transport maximum of about 375 mg/min' });
    out.push({ label: 'On this view', value: 'The nephron is drawn; the purple dots show how much of the substance remains along it. Clearances are computed from Ossevia\'s tubule model; the glucose transport curve uses a smooth (non-rectangular) maximum to give splay, a teaching shape' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { sub: 'inulin', glu: 100, gfr: 1, ...preset }, update, redraw);
}

// ---- 6. the countercurrent multiplier ------------------------------------------------------------------------------------
function buildCounter(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const n = drawNephron(); n.group.scale.setScalar(1.6); n.group.position.set(-0.05, -0.02, 0); root.add(n.group);
  const salt = dots(0xf97316, 80, 0.0035), water = dots(0x0ea5e9, 60, 0.0035); n.group.add(salt.object, water.object);
  const tags = { tip: nameTag('#7c2d12'), urine: nameTag('#a16207'), tal: nameTag('#1d4ed8'), tdl: nameTag('#2563eb') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, adh = num(v, 'adh', 1, 0, 1), pump = num(v, 'pump', 100, 0, 130) / 100, vasa = num(v, 'vasa', 1, 0.3, 4);
    const m = K.medulla({ adh, pump, vasa }), u = K.urineOsm(adh, m.tip), uL = 0.6 / (u / 1000), mx = K.medulla({ adh: 1 }), maxU = K.urineOsm(1, mx.tip);
    tintMedulla(n, m.inter);
    const t = anim ?? 0, sp: THREE.Vector3[] = [], wp: THREE.Vector3[] = [];
    for (let i = 0; i < Math.round(60 * pump); i++) { const f = ((i * 0.37 + t * 0.15) % 1), y = 0.06 - f * 0.28; sp.push(V(0.115 + 0.02 * ((i * 0.618) % 1), y, 0.004)); }
    for (let i = 0; i < 40; i++) { const f = ((i * 0.29 + t * 0.15) % 1), y = 0.06 - f * 0.28; wp.push(V(0.085 - 0.02 * ((i * 0.618) % 1), y, 0.004)); if (adh > 0.2 && i < 40 * adh) wp.push(V(-0.045 + 0.02 * ((i * 0.41) % 1), y, 0.004)); }
    salt.set(sp); water.set(wp);
    tags.tip.set(V(0.27, -0.36, 0), show ? `Papillary tip ${f0(m.tip)} mOsm/kg (urea ${f0(m.urea[m.urea.length - 1])})` : 'Inner medulla');
    tags.urine.set(V(-0.25, -0.38, 0), show ? `Urine ${f0(u)} mOsm/kg` : 'Collecting duct');
    tags.tal.set(V(0.3, 0.05, 0), 'Thick ascending limb pumps NaCl out (orange), water stays in');
    tags.tdl.set(V(-0.1, 0.32, 0), 'Descending limb and collecting duct lose water (blue)');
    const depth = m.inter.map((_, k) => (k + 0.5) / m.inter.length);
    const out: Readout[] = [];
    out.push({ label: 'Medullary gradient', value: show ? `From 300 mOsm/kg at the corticomedullary border to ${f0(m.tip)} at the papillary tip: NaCl ${f0(m.tipNaCl)}, urea ${f0(m.urea[m.urea.length - 1])}` : HIDDEN, bar: show ? { share: clamp(m.tip / 1500, 0, 1), color: '#7c2d12' } : undefined });
    out.push({ label: 'Urine', value: show ? `${f0(u)} mOsm/kg; to excrete the usual 600 mOsm of solute a day that takes ${f2(uL)} L of urine (ADH ${f0(adh * 100)}%). At the most concentrated (${f0(maxU)} mOsm/kg) only ${f2(0.6 / (maxU / 1000))} L would be needed: the obligatory urine volume` : HIDDEN });
    out.push({ label: 'How it works', value: 'The thick ascending limb pumps NaCl out but cannot let water follow, so the interstitium around it becomes saltier than the fluid inside by about 200 mOsm/kg. The descending limb loses water to that salty interstitium. As new fluid flows in and the pumping repeats, the small difference at each level is multiplied along the loop. The vasa recta, also U-shaped, carry blood through without washing the gradient away; urea recycled with ADH adds to the inner medulla. ADH then lets the collecting duct fluid lose water to the gradient' });
    if (show) out.push({ label: 'Osmolality against depth', value: 'Interstitium, and the fluid in the descending and ascending limbs', curve: { title: 'Osmolality in the medulla, from the border with the cortex to the papillary tip', x: 'Depth in the medulla', y: 'mOsm/kg', xMin: 0, xMax: 1, yMin: 0, yMax: 1500,
      series: [{ label: 'Interstitium (NaCl + urea)', color: '#7c2d12', points: depth.map((d, k) => [d, m.inter[k]] as [number, number]) }, { label: 'Descending limb', color: '#2563eb', points: depth.map((d, k) => [d, m.nacl[k]] as [number, number]), dashed: true }, { label: 'Ascending limb', color: '#f97316', points: depth.map((d, k) => [d, m.asc[k]] as [number, number]), dashed: true }] } });
    out.push({ label: 'Guyton values', value: 'The medulla reaches about 1200 to 1400 mOsm/kg at the papillary tip with ADH; urea supplies about 40 to 50% of that; the thick ascending limb can make a difference of about 200 mOsm/kg at any level; with ADH urine reaches about 1200 mOsm/kg, without it about 50; the obligatory urine volume is about 0.5 L/day (600 mOsm ÷ 1200 mOsm/L); faster medullary blood flow washes the gradient out' });
    out.push({ label: 'On this view', value: 'The loop, collecting duct, cortex and medulla are drawn; the medulla is coloured by the computed osmolality. The gradient comes from a stepwise countercurrent model (pump, equilibrate, flow, repeat) run to a steady state, with a vasa recta washout term and a urea term that grows with ADH: teaching values chosen to give the textbook numbers' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { adh: 1, pump: 100, vasa: 1, ...preset }, update, redraw);
}

// ---- 7. water balance: ADH and thirst -------------------------------------------------------------------------------------
const WATER_EV: Record<K.WaterEvent, string> = { none: 'Nothing happens', drink: 'Drink 1 L of water quickly', sweat: 'Sweat 2 L over two hours', nowater: 'No water to drink', siadh: 'Too much ADH (SIADH)', di: 'No ADH (central diabetes insipidus)', saline: 'Infuse 1 L of normal saline' };
function buildWater(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, KPLACE, KIDNEYS, () => { R.opacity('ureter', 0.45); redraw.now(); }); root.add(R.group);
  const pit = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), mat(0xa855f7)); pit.position.set(-0.22, 0.3, 0); root.add(pit);
  const hyp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), mat(0xc4b5fd, 0.8)); hyp.position.set(-0.22, 0.36, 0); root.add(hyp);
  const stalk = tubeAlong([V(-0.22, 0.345), V(-0.22, 0.315)], 0.006, 0xc4b5fd, 0.9); root.add(stalk);
  const adhDots = dots(0xa855f7, 60, 0.004), drops = dots(0xfef08a, 40, 0.007); root.add(adhDots.object, drops.object);
  const lines: THREE.CatmullRomCurve3[] = [];
  const tags = { pit: nameTag('#7e22ce'), hyp: nameTag('#6d28d9'), kid: nameTag('#9f1239') };
  for (const t of Object.values(tags)) root.add(t.object);
  const cache = new Map<string, ReturnType<typeof K.waterCourse>>();
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, ev = pick(v.event, Object.keys(WATER_EV) as K.WaterEvent[], 'drink'), thirst = v.thirst !== false;
    const c = memo(cache, `${ev}|${thirst}`, () => K.waterCourse({ event: ev, thirst }));
    const h = anim === undefined ? num(v, 'hour', 3, 0, 48) : (anim * 2) % 49, p = c.pts.reduce((a, x) => (Math.abs(x.t - h) < Math.abs(a.t - h) ? x : a), c.pts[0]);
    (pit.material as THREE.MeshStandardMaterial).emissive.setHex(lerpHex(0x000000, 0x7e22ce, p.adh));
    (hyp.material as THREE.MeshStandardMaterial).emissive.setHex(lerpHex(0x000000, 0x6d28d9, clamp((p.osm - 280) / 15, 0, 1)));
    const t = anim ?? 0, ap: THREE.Vector3[] = [];
    for (let i = 0; i < Math.round(p.adh * 50); i++) { const f = ((i / 50) + t * 0.2) % 1; ap.push(V(-0.22 + 0.2 * f + 0.02 * Math.sin(i * 2.3), 0.28 - f * 0.3, 0.02 * Math.cos(i * 1.7))); }
    adhDots.set(ap);
    if (!lines.length) for (const u of R.parts.ureter ?? []) { const cl = centreline(u); if (cl.length > 2) lines.push(new THREE.CatmullRomCurve3(cl)); }
    const dp: THREE.Vector3[] = [], nd = Math.round(2 + clamp(p.uFlow / 0.04, 0, 12));
    for (const cl of lines) for (let i = 0; i < nd; i++) dp.push(cl.getPointAt((((i / nd) + t * 0.15 * clamp(p.uFlow / 0.04, 0.3, 4)) % 1) * 0.35));
    drops.set(dp); R.tint('ureter', lerpHex(0xfefce8, 0xca8a04, (p.uOsm - 50) / 1150));
    tags.hyp.set(V(-0.12, 0.4, 0), show ? `Hypothalamus: plasma ${f0(p.osm)} mOsm/kg${p.thirst > 0.05 ? ', thirsty' : ''}` : 'Hypothalamus (drawn)');
    tags.pit.set(V(-0.12, 0.27, 0), show ? `Posterior pituitary: ADH ${f0(p.adh * 100)}% of its range` : 'Posterior pituitary (drawn)');
    tags.kid.set(R.at(0.1, 1.05, 0), show ? `Urine ${f0(p.uOsm)} mOsm/kg, ${f0(p.uFlow * 1000)} mL/h` : 'Kidneys');
    const S = (k: 'na' | 'uFlow' | 'adh') => c.pts.filter((x) => x.t >= 0).map((x) => [x.t, k === 'uFlow' ? x.uFlow * 1000 / 4 : k === 'adh' ? 130 + x.adh * 30 : x.na] as [number, number]);
    const out: Readout[] = [];
    out.push({ label: `Hour ${f1(h)} (event at hour 1)`, value: show ? `Plasma sodium ${f1(p.na)} mEq/L, osmolality ${f0(p.osm)}; ADH ${f0(p.adh * 100)}%; urine ${f0(p.uOsm)} mOsm/kg at ${f0(p.uFlow * 1000)} mL/h; body water ${f1(p.tbw)} L${p.thirst > 0.05 ? '; thirst on' : ''}` : HIDDEN, tone: !show ? undefined : p.na < 135 || p.na > 145 ? 'warn' : 'ok' });
    out.push({ label: 'The loop', value: 'Osmoreceptors in the hypothalamus shrink when plasma becomes more concentrated: ADH is released from the posterior pituitary, the collecting ducts become permeable to water, and a small volume of concentrated urine is passed; thirst brings water in. A dilute plasma does the opposite: ADH falls and a large volume of dilute urine follows' });
    if (show) out.push({ label: 'Plasma sodium over two days', value: 'Also ADH (scaled 130 to 160) and urine flow (÷ 4)', curve: { title: 'Plasma sodium, ADH and urine flow over 48 hours', x: 'Hours', y: 'mEq/L (sodium)', xMin: 0, xMax: 48, yMin: 125, yMax: 175, series: [{ label: 'Plasma sodium', color: '#0f172a', points: S('na') }, { label: 'ADH (scaled)', color: '#7e22ce', points: S('adh'), dashed: true }, { label: 'Urine flow ÷ 4 (mL/h)', color: '#ca8a04', points: S('uFlow').map(([x, y]) => [x, 125 + y / 5] as [number, number]), dashed: true }], at: [p.t, p.na], marks: [{ x: 1, label: 'Event' }] } });
    out.push({ label: 'Guyton values', value: 'Plasma sodium about 142 mEq/L and osmolality about 282 to 290 mOsm/L, kept within about ±2%; ADH responds to a change in osmolality of about 1%; thirst starts when sodium rises about 2 mEq/L above normal; urine can range from about 50 to 1200 mOsm/kg and up to about 20 L/day; without ADH (diabetes insipidus) a large volume of dilute urine is passed, and thirst usually keeps the sodium near normal if water is available' });
    out.push({ label: 'On this view', value: 'The kidneys, ureters, adrenal glands and renal vessels are the real Z-Anatomy models; the hypothalamus, pituitary and ADH particles are drawn. The course is computed hour by hour (body water, solute, ADH, thirst and urine from the concentrating model); set points, gains and drinking rates are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { event: 'drink', thirst: true, hour: 3, ...preset }, update, redraw);
}
// ---- 8. sodium, potassium and the renin–angiotensin–aldosterone system ---------------------------------------------------
function buildRaas(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R = real(base, KPLACE, KIDNEYS, () => redraw.now()); root.add(R.group);
  const chain = dots(0x16a34a, 40, 0.005); root.add(chain.object);
  const tags = { kid: nameTag('#9f1239'), adr: nameTag('#b45309'), ang: nameTag('#15803d'), k: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, salt = num(v, 'salt', 1, 0.1, 6), kIn = num(v, 'kin', 1, 0.3, 3);
    const cond = pick(v.cond, ['normal', 'ace', 'conn', 'addison', 'stenosis'] as K.RaasCond[], 'normal');
    const r = K.raas({ salt, kIntake: kIn, cond }), n0 = K.raas({});
    R.tint('kidney', lerpHex(0xfda4af, 0x881337, clamp(Math.log2(r.renin) / 4 + 0.5, 0, 1)));
    R.tint('adrenal', lerpHex(0xfde68a, 0xb45309, clamp(Math.log2(r.aldo) / 4 + 0.5, 0, 1)));
    const t = anim ?? 0, cp: THREE.Vector3[] = [], nn = Math.round(clamp(r.angII, 0.05, 4) * 8);
    for (let i = 0; i < nn; i++) { const f = ((i / nn) + t * 0.12) % 1; cp.push(R.at(0.06 - f * 0.12 * Math.sin(i), 1.13 + 0.08 * f, 0.02 + 0.02 * Math.cos(i * 2))); }
    chain.set(cp);
    tags.kid.set(R.at(0.11, 1.08, 0), show ? `Renin ${f2(r.renin)} × normal` : 'Kidneys (juxtaglomerular cells make renin)');
    tags.adr.set(R.at(0.08, 1.2, 0), show ? `Aldosterone ${f2(r.aldo)} × normal` : 'Adrenal glands');
    tags.ang.set(R.at(-0.12, 1.2, 0), show ? `Angiotensin II ${f2(r.angII)} × normal` : 'Angiotensin II (drawn particles)');
    tags.k.set(R.at(-0.12, 1.0, 0), show ? `Plasma K ${f1(r.k)} mEq/L, arterial mean ${f0(r.map)} mmHg` : '');
    const sp = { renin: [] as [number, number][], aldo: [] as [number, number][], map: [] as [number, number][] };
    for (let x = 0.1; x <= 6.001; x += 0.1) { const q = K.raas({ salt: x, kIntake: kIn, cond }); sp.renin.push([x, q.renin]); sp.aldo.push([x, q.aldo]); sp.map.push([x, q.map / 50]); }
    const kp: [number, number][] = []; for (let x = 0.3; x <= 3.001; x += 0.1) kp.push([x, K.raas({ salt, kIntake: x, cond }).k]);
    const out: Readout[] = [];
    out.push({ label: K.RAAS_NAME[cond], value: show ? `Salt ${f1(salt)} × normal (excreted ${f0(r.naExcr)} mEq/day, matching intake); renin ${f2(r.renin)}, angiotensin II ${f2(r.angII)}, aldosterone ${f2(r.aldo)} × normal; extracellular fluid ${f1(r.ecf)} L (normal ${f1(n0.ecf)}); arterial mean ${f0(r.map)} mmHg` : HIDDEN });
    out.push({ label: 'Potassium', value: show ? `Plasma K ${f2(r.k)} mEq/L (normal 4.2) with intake ${f1(kIn)} × normal: ${r.k > 5.2 ? 'hyperkalaemia' : r.k < 3.5 ? 'hypokalaemia' : 'within the normal range'}` : HIDDEN, tone: !show ? undefined : r.k > 5.2 || r.k < 3.5 ? 'bad' : 'ok' });
    out.push({ label: 'The chain', value: 'Low pressure, low sodium chloride at the macula densa or sympathetic drive → renin from the kidney → angiotensin I (from liver angiotensinogen) → angiotensin II (ACE, mainly in the lungs) → arteriolar constriction, sodium retention, thirst, ADH and aldosterone from the adrenal cortex. Aldosterone makes the collecting ducts take back sodium and secrete potassium; a rise in plasma potassium itself stimulates aldosterone strongly' });
    if (show) out.push({ label: 'Hormones against salt intake', value: 'Mean pressure shown ÷ 50', curve: { title: 'Renin, aldosterone and mean arterial pressure (÷50) against salt intake', x: 'Salt intake (× normal)', y: '× normal', xMin: 0.1, xMax: 6, yMin: 0, yMax: 6, series: [{ label: 'Renin', color: '#9f1239', points: sp.renin.map(([x, y]) => [x, Math.min(6, y)] as [number, number]) }, { label: 'Aldosterone', color: '#b45309', points: sp.aldo.map(([x, y]) => [x, Math.min(6, y)] as [number, number]) }, { label: 'Pressure ÷ 50', color: '#dc2626', points: sp.map, dashed: true }], at: [salt, Math.min(6, r.renin)] } });
    if (show) out.push({ label: 'Plasma potassium against potassium intake', value: '', curve: { title: 'Plasma potassium against potassium intake', x: 'Potassium intake (× normal)', y: 'mEq/L', xMin: 0.3, xMax: 3, yMin: 2, yMax: 8, series: [{ label: 'Plasma K', color: '#0f172a', points: kp }], at: [kIn, r.k] } });
    out.push({ label: 'Guyton values', value: 'High salt intake lowers renin, angiotensin II and aldosterone, so sodium excretion rises to match with little change in pressure or volume; normal plasma potassium about 4.2 mEq/L, intake and excretion about 92 mEq/day; aldosterone excess (Conn\'s) causes sodium retention with mild hypertension and hypokalaemia; aldosterone lack (Addison\'s) causes sodium loss, low volume and hyperkalaemia; ACE inhibitors lower angiotensin II and can raise potassium' });
    out.push({ label: 'On this view', value: 'The kidneys, adrenal glands, ureters and renal vessels are the real Z-Anatomy models (kidney colour: renin; adrenal colour: aldosterone); the angiotensin particles are drawn. Pressure comes from the P4 renal output curves; hormone curves, potassium handling and fluid volumes are teaching curves through the textbook relations' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { salt: 1, kin: 1, cond: 'normal', ...preset }, update, redraw);
}

// ---- 9. acid–base -----------------------------------------------------------------------------------------------------------
function buildAcidBase(base: string, preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const R: Real = real(base, { c: V(0, 1.22, 0.0), s: 1.25 }, [LUNGS, KIDNEYS[0]], () => redraw.now()); root.add(R.group);
  const co2 = dots(0x64748b, 60, 0.004); root.add(co2.object);
  const tags = { lung: nameTag('#be185d'), kid: nameTag('#9f1239') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, d = pick(v.disorder, ['normal', 'metAcid', 'metAlk', 'respAcid', 'respAlk'] as K.AbDisorder[], 'metAcid');
    const sev = num(v, 'sev', 0.5, 0, 1), comp = pick(v.comp, ['none', 'acute', 'full'] as const, 'full');
    const a = K.acidBase({ disorder: d, sev, comp }), raw = K.acidBase({ disorder: d, sev, comp: 'none' });
    const t = anim ?? 0, br = 1 + 0.04 * a.vent * Math.sin(t * 2 * Math.PI * 0.25 * a.vent);
    R.size('lung', br); R.tint('lung', lerpHex(0xfbcfe8, 0xbe185d, clamp((a.vent - 0.5) / 1.5, 0, 1)));
    R.tint('kidney', lerpHex(0x60a5fa, 0x9f1239, clamp((a.acidEx + 150) / 650, 0, 1)));
    const cp: THREE.Vector3[] = []; for (let i = 0; i < Math.round(clamp(a.pco2 / 40, 0.3, 2.2) * 25); i++) cp.push(R.at(0.15 * Math.sin(i * 2.4), 1.25 + 0.1 * Math.cos(i * 1.3) + 0.02 * Math.sin(t + i), 0.06 * Math.sin(i)));
    co2.set(cp);
    tags.lung.set(R.at(0.17, 1.38, 0), show ? `Ventilation ${f1(a.vent)} × normal, PCO₂ ${f0(a.pco2)} mmHg` : 'Lungs (CO₂ in grey)');
    tags.kid.set(R.at(0.14, 1.07, 0), show ? `Kidneys excrete ${f0(a.acidEx)} mEq of acid a day` : 'Kidneys');
    const iso = [20, 40, 60, 80].map((pc) => { const pts: [number, number][] = []; for (let x = 6.9; x <= 7.8001; x += 0.02) pts.push([x, 0.03 * pc * Math.pow(10, x - 6.1)]); return { pc, pts }; });
    const out: Readout[] = [];
    out.push({ label: K.AB_NAME[d], value: show ? `pH ${f2(a.pH)} ([H⁺] ${f0(a.h)} nmol/L), PCO₂ ${f0(a.pco2)} mmHg, bicarbonate ${f1(a.hco3)} mEq/L${comp !== 'none' && d !== 'normal' ? `; without compensation pH would be ${f2(raw.pH)}` : ''}` : HIDDEN, tone: !show ? undefined : a.pH < 7.35 || a.pH > 7.45 ? 'warn' : 'ok' });
    out.push({ label: 'Compensation', value: show ? (d === 'normal' ? 'None needed' : comp === 'none' ? 'None yet: the lungs and kidneys have not responded' : d.startsWith('met') ? `The lungs respond within minutes: PCO₂ ${f0(a.pco2)} (${a.pco2 < 40 ? 'breathing more blows off CO₂' : 'breathing less keeps CO₂'})` : `The kidneys respond over days: bicarbonate ${f1(a.hco3)} (${a.hco3 > 24 ? 'more acid excreted, new bicarbonate made' : 'bicarbonate excreted'})`) + `; urine pH about ${f1(a.urinePh)}, ammonium about ${f0(a.nh4)} mEq/day` : HIDDEN });
    out.push({ label: 'Three lines of defence', value: 'Chemical buffers act in seconds (bicarbonate, phosphate, proteins); breathing changes PCO₂ within minutes; the kidneys excrete acid or base over hours to days, the only way to remove fixed acid, by secreting hydrogen ions, reclaiming filtered bicarbonate, and making new bicarbonate with ammonium and phosphate buffers' });
    if (show) out.push({ label: 'Bicarbonate against pH', value: 'Lines: PCO₂ 20, 40, 60, 80 mmHg (from Henderson–Hasselbalch)', curve: { title: 'Plasma bicarbonate against pH, with lines of equal PCO₂', x: 'pH', y: 'HCO₃⁻ (mEq/L)', xMin: 6.9, xMax: 7.8, yMin: 0, yMax: 50,
      series: [...iso.map((q) => ({ label: `PCO₂ ${q.pc}`, color: q.pc === 40 ? '#64748b' : '#cbd5e1', points: q.pts.filter((p) => p[1] <= 50), dashed: q.pc !== 40 })), { label: 'Normal → uncompensated → now', color: '#dc2626', points: [[7.4, 24], [raw.pH, raw.hco3], [a.pH, a.hco3]] as [number, number][] }], at: [a.pH, a.hco3] } });
    out.push({ label: 'Guyton values', value: 'Normal arterial pH about 7.4 (H⁺ about 40 nmol/L), PCO₂ about 40 mmHg, bicarbonate about 24 mEq/L; pH = 6.1 + log(HCO₃⁻ ÷ 0.03 × PCO₂); the kidneys normally excrete about 80 mEq of non-volatile acid a day, and in chronic acidosis ammonium excretion can rise to about 500 mEq/day; respiratory compensation works within minutes, renal compensation over days' });
    out.push({ label: 'On this view', value: 'The lungs and kidneys are the real Z-Anatomy models (lung colour and size: ventilation; kidney colour: acid excretion); CO₂ particles are drawn. pH is computed from Henderson–Hasselbalch; the size of each compensation uses the standard clinical rules (expected PCO₂ about 1.5 × HCO₃ + 8 in metabolic acidosis; bicarbonate change per 10 mmHg PCO₂ in respiratory disorders), which are teaching values' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { disorder: 'metAcid', sev: 0.5, comp: 'full', ...preset }, update, redraw);
}

// ---- 10. how diuretics act ------------------------------------------------------------------------------------------------
function buildDiuretic(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const n = drawNephron(); n.group.scale.setScalar(1.6); n.group.position.set(-0.05, -0.02, 0); root.add(n.group);
  const flow = dots(0x0ea5e9, 140, 0.003); n.group.add(flow.object);
  const tags = { site: nameTag('#b91c1c'), urine: nameTag('#a16207') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, drug = pick(v.drug, Object.keys(K.DIURETIC) as K.Diuretic[], 'loop'), adh = num(v, 'adh', 0.5, 0, 1);
    const r = K.diuretic(drug, 1, adh), info = K.DIURETIC[drug], med = K.medulla({ adh, pump: 1 - 0.9 * (info.block.tal ?? 0) });
    tintMedulla(n, med.inter); flowDots(n, flow, r.t.left.water, anim ?? 0);
    for (const s of K.SEGMENTS) mm(n.seg[s.id]).emissive?.setHex(s.id === info.site ? 0x991b1b : 0x000000);
    n.site.visible = info.site !== null;
    if (info.site) { const sg = K.SEGMENTS.find((s) => s.id === info.site)!; n.site.position.copy(n.pointOf((sg.x0 + sg.x1) / 2)); }
    tags.site.set(info.site ? n.site.position.clone().multiplyScalar(1.6).add(n.group.position).add(V(0.07, 0.03, 0)) : V(0.2, 0.25, 0), info.site ? `${info.name.split(' (')[0]} acts here` : 'No diuretic');
    tags.urine.set(V(-0.15, -0.38, 0), show ? `Urine ${f1(r.t.urineL)} L/day` : 'Urine');
    const naB = r.base.left.na.map((x) => (x / r.base.filtered.na) * 100), naD = r.t.left.na.map((x) => (x / r.t.filtered.na) * 100);
    const kDir = r.kChange > 5 ? 'more potassium lost (risk of hypokalaemia)' : r.kChange < -5 ? 'potassium kept (risk of hyperkalaemia)' : 'little change in potassium';
    const out: Readout[] = [];
    out.push({ label: info.name, value: show ? `Sodium excreted ${f1(r.t.feNa * 100)}% of the filtered load (no drug ${f1(r.base.feNa * 100)}%); urine ${f1(r.t.urineL)} L/day at ${f0(r.t.urineOsm)} mOsm/kg (no drug ${f1(r.base.urineL)} L)` : HIDDEN, bar: show ? { share: clamp(r.t.feNa / 0.25, 0, 1), color: '#2563eb' } : undefined });
    out.push({ label: 'Side effects that follow', value: show ? `Potassium: ${kDir} (${f0(r.t.urine.k)} vs ${f0(r.base.urine.k)} mEq/day). Calcium excretion ${f1(r.caChange)} × (${r.caChange > 1.5 ? 'more lost' : r.caChange < 0.7 ? 'kept' : 'unchanged'}). ${r.t.hco3Fe > 0.05 ? 'Bicarbonate lost: metabolic acidosis.' : drug === 'loop' || drug === 'thiazide' ? 'Volume and potassium loss tend toward metabolic alkalosis.' : ''} ${drug === 'loop' ? `The medullary gradient falls to ${f0(r.tip)} mOsm/kg, so urine cannot be concentrated.` : ''}` : HIDDEN });
    out.push({ label: 'How it works', value: ({
      none: 'No diuretic: compare the classes.',
      osmotic: 'Mannitol is filtered but not reabsorbed; it holds water in the proximal tubule and loop, so more water and some sodium reach the urine.',
      acetazolamide: 'Blocks carbonic anhydrase in the proximal tubule, so less bicarbonate (and sodium with it) is taken back: a mild diuresis with a metabolic acidosis.',
      loop: 'Blocks the Na–K–2Cl co-transporter of the thick ascending limb, which takes back about a quarter of the filtered sodium: the strongest diuretic, and the medullary gradient collapses.',
      thiazide: 'Blocks the Na–Cl co-transporter of the early distal tubule: a moderate diuresis; calcium is kept, so thiazides are used when calcium stones form.',
      amiloride: 'Blocks the sodium channel of the collecting duct cells: a small diuresis, and potassium secretion falls.',
      spironolactone: 'Blocks the aldosterone receptor in the collecting duct: a small diuresis, potassium kept; most useful when aldosterone is high.',
    } as Record<string, string>)[drug] });
    if (show) out.push({ label: 'Sodium left along the nephron', value: 'Dashed: no drug', curve: { title: 'Share of the filtered sodium still in the tubule, with and without the diuretic', x: 'Along the nephron', y: '% of filtered', xMin: 0, xMax: 1, yMin: 0, yMax: 100, series: [{ label: 'No drug', color: '#94a3b8', points: stepPts(naB), dashed: true }, { label: info.name.split(' (')[0], color: '#2563eb', points: stepPts(naD) }], marks: SEGMARK } });
    out.push({ label: 'Guyton values', value: 'Loop diuretics can raise sodium excretion to about 20 to 30% of the filtered load; thiazides about 5 to 10%; collecting-duct (potassium-sparing) diuretics only a few per cent; loop diuretics abolish the medullary gradient; thiazides lower and loop diuretics raise calcium excretion; carbonic anhydrase inhibitors cause bicarbonate loss' });
    out.push({ label: 'On this view', value: 'The nephron, cortex and medulla are drawn; the ring marks the drug\'s site. Each drug blocks one step of Ossevia\'s tubule model, and the parts downstream take back what they can, within limits: block sizes and limits are teaching values set to the textbook ranges' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { drug: 'loop', adh: 0.5, ...preset }, update, redraw);
}
