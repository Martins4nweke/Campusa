// Physiology P6, blood cells, immunity and clotting (Guyton and Hall, 12th ed., ch. 32 to 36, for facts and normal values only; all
// wording, drawings and graphs are Ossevia's own, computed by physBloodModel.ts). Everything on screen is drawn (no real anatomy parts
// are used in this stage): the kidney and marrow, the vessel with its cells, the tissue and its capillary, the lymph node, the cut vessel
// with its platelets, the clotting factors in their cascade.
//   modes: erythro, viscosity, wbc, inflammation, antibody, allergy, groups, platelets, clotting.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { nameTag } from './kineMarks';
import { physArrow, physBox } from './physFoundation';
import { asset, dots, lerpHex, tubeAlong } from './physCirc';
import * as B from './physBloodModel';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const HIDDEN = 'Answer hidden until the reveal';
const f0 = (x: number) => x.toFixed(0).replace('-', '−'), f1 = (x: number) => x.toFixed(1).replace('-', '−'), f2 = (x: number) => x.toFixed(2).replace('-', '−');
const num = (v: PlayValues, k: string, d: number, a: number, b: number) => clamp(Number(v[k] ?? d), a, b);
const pick = <T extends string>(v: unknown, keys: readonly T[], d: T): T => (keys.includes(String(v) as T) ? (String(v) as T) : d);
const mat = (color: number, opacity = 1) => new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 0.85, roughness: 0.6 });
const mm = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;
const dm = (d: { object: THREE.InstancedMesh }) => d.object.material as THREE.MeshStandardMaterial;
/** n points along a horizontal tube from x0 to x1 at height y, moving with time t (a unit per second), spread across the tube width. */
const flow = (n: number, x0: number, x1: number, y: number, w: number, t: number, speed: number, seed = 0) => {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) { const u = (((i * 0.61803 + seed) % 1) + t * speed) % 1; pts.push(V(x0 + (x1 - x0) * u, y + w * (((i * 0.37 + seed) % 1) - 0.5), 0.004 * ((i * 7) % 3))); }
  return pts;
};
const scatter = (n: number, cx: number, cy: number, w: number, h: number, t: number, seed = 0) => {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) pts.push(V(cx + w * (((i * 0.6180339 + seed) % 1) - 0.5) + 0.004 * Math.sin(t * 2 + i), cy + h * (((i * 0.4142 + seed * 1.7) % 1) - 0.5) + 0.004 * Math.cos(t * 1.7 + i * 1.3), 0.004 * ((i * 5) % 3)));
  return pts;
};
const text = (s: string) => s;

export async function buildPhysBlood(_base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  switch (String(preset.mode || 'erythro')) {
    case 'viscosity': return buildVisc(preset);
    case 'wbc': return buildWbc(preset);
    case 'inflammation': return buildInflam(preset);
    case 'antibody': return buildAb(preset);
    case 'allergy': return buildAllergy(preset);
    case 'groups': return buildGroups(preset);
    case 'platelets': return buildPlatelets(preset);
    case 'clotting': return buildClot(preset);
    default: return buildEry(preset);
  }
}

// ---- 1. red cells and erythropoietin ---------------------------------------------------------------------------------------------
const ERY_KEYS = Object.keys(B.ERY_NAME) as B.EryCond[];
function buildEry(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const kid = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 18), mat(0xfcd34d)); kid.scale.set(0.75, 1.1, 0.6); kid.position.set(-0.22, 0.13, 0); root.add(kid);
  const marrow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), mat(0xfde68a)); marrow.position.set(0.2, 0.13, 0); root.add(marrow);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(marrow.geometry), new THREE.LineBasicMaterial({ color: 0x92400e })); marrow.add(edge);
  const arrow = physArrow(0xd97706, 0.004); arrow.set(V(-0.15, 0.13, 0), V(0.12, 0.13, 0), true); root.add(arrow.object);
  const tube = tubeAlong([V(-0.32, -0.08, 0), V(0.32, -0.08, 0)], 0.045, 0xfecaca, 0.3); root.add(tube);
  const cells = dots(0xdc2626, 200, 0.0042); root.add(cells.object);
  const tags = { kid: nameTag('#92400e'), mar: nameTag('#92400e'), blood: nameTag('#b91c1c') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, cond = pick(v.cond, ERY_KEYS, 'bleed'), alt = num(v, 'alt', 4000, 1000, 6000), shown = anim === undefined ? num(v, 'day', 0, 0, 120) : (anim * 4) % 121;
    const e = B.erythro({ cond, alt, days: 120 }), d = clamp(Math.round(shown), 0, 120), hct = e.hct[d], hb = e.hb[d], epo = e.epo[d], pm = e.prod[d];
    mm(kid).color.setHex(lerpHex(0xfde68a, 0xb45309, Math.log10(Math.max(1, epo)) / 2)); mm(marrow).color.setHex(lerpHex(0xfef3c7, 0xdc2626, clamp((pm - 0.2) / 2.2, 0, 1)));
    arrow.object.visible = show && epo > 1.3; arrow.object.scale.set(1, 1, 1);
    const n = Math.round(clamp(hct / 0.45, 0.05, 1.6) * 110), t = anim ?? 0;
    cells.set(flow(n, -0.3, 0.3, -0.08, 0.07, t, 0.05)); dm(cells).color.setHex(lerpHex(0xfca5a5, 0xb91c1c, clamp((hb / (e.mass[d] || 1) - 8) / 8, 0, 1)));
    tags.kid.set(V(-0.22, 0.24, 0), show ? `Kidney: erythropoietin ×${epo < 10 ? f1(epo) : f0(epo)} normal` : 'Kidney (makes erythropoietin)');
    tags.mar.set(V(0.2, 0.24, 0), show ? `Marrow: red cell output ×${f1(pm)} (day ${d})` : 'Bone marrow (makes red cells)');
    tags.blood.set(V(0, -0.17, 0), show ? `Haematocrit ${f2(hct)}, haemoglobin ${f1(hb)} g/dL` : 'Blood');
    const hS: [number, number][] = e.day.map((x, i) => [x, e.hct[i]]), eS: [number, number][] = e.day.map((x, i) => [x, Math.min(30, e.epo[i])]);
    const out: Readout[] = [];
    out.push({ label: B.ERY_NAME[cond], value: show ? `Day ${d}: haematocrit ${f2(hct)}, haemoglobin ${f1(hb)} g/dL, erythropoietin ×${epo < 10 ? f1(epo) : f0(epo)}, marrow output ×${f1(pm)}${cond === 'iron' || cond === 'b12' ? `; cells are ${cond === 'iron' ? 'smaller' : 'bigger'} than normal` : ''}` : HIDDEN, tone: !show ? undefined : hct < 0.37 ? 'bad' : hct > 0.55 ? 'warn' : 'ok' });
    out.push({ label: 'How the loop works', value: 'Less oxygen reaching the tissues makes the kidney release more erythropoietin; it speeds the marrow, and new red cells appear about 5 days later. More red cells restore the oxygen and switch the signal off. A red cell lives about 120 days.' });
    if (show) out.push({ label: 'Haematocrit over 120 days', value: 'Dashed: erythropoietin (× normal, cut at 30)', curve: { title: 'Haematocrit and erythropoietin against days', x: 'Days', y: 'Haematocrit; EPO (× normal, ÷ 100 not applied)', xMin: 0, xMax: 120, yMin: 0, yMax: 30, series: [{ label: 'EPO × normal', color: '#d97706', points: eS, dashed: true }, { label: 'Haematocrit × 50', color: '#b91c1c', points: hS.map(([x, y]) => [x, y * 50] as [number, number]) }], at: [d, hct * 50] } });
    out.push({ label: 'Guyton values', value: 'Red cells live about 120 days; about 90% of erythropoietin comes from the kidney and it rises when oxygen delivery falls; new cells follow in about 5 days; recovery after a bleed takes weeks; a lack of iron, vitamin B12 or folate, or marrow failure, lowers the count; polycythaemia vera raises it, with the haematocrit up to 0.6 to 0.7. (Guyton ch. 32)' });
    out.push({ label: 'On this view', value: 'The kidney, marrow and vessel are drawn. The response strength, the 2.5 times ceiling on marrow output, the altitude curve and the size of each condition are teaching values; the haematocrit course is computed.' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { cond: 'bleed', alt: 4000, day: 0, ...preset }, update, redraw);
}

// ---- 2. haematocrit, viscosity and oxygen delivery --------------------------------------------------------------------------------
function buildVisc(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  root.add(tubeAlong([V(-0.32, 0, 0), V(0.32, 0, 0)], 0.07, 0xfecaca, 0.28));
  const cells = dots(0xdc2626, 300, 0.0045); root.add(cells.object);
  const tags = { a: nameTag('#b91c1c'), b: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  let phase = 0, last: number | undefined;
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, h = anim === undefined ? num(v, 'hct', 0.45, 0.1, 0.7) : 0.1 + 0.6 * (0.5 - 0.5 * Math.cos(anim * 0.4));
    const eta = B.visc(h), del = B.o2Delivery(h), best = B.bestHct();
    if (anim === undefined) last = undefined; else { phase += ((anim - (last ?? anim)) * 0.35) / (eta / 3.3); last = anim; }
    cells.set(flow(Math.round(h / 0.45 * 120), -0.3, 0.3, 0, 0.1, phase, 1, 0.3));
    tags.a.set(V(0, 0.12, 0), show ? `Haematocrit ${f2(h)}: ${f1(eta)} × the viscosity of water` : `Haematocrit ${f2(h)}`);
    tags.b.set(V(0, -0.12, 0), show ? `Flow at one pressure ×${f2((3.3 / eta))}, oxygen delivered ×${f2(del)} (normal = 1)` : '');
    const vs: [number, number][] = [], ds: [number, number][] = []; for (let x = 0.1; x <= 0.7001; x += 0.01) { vs.push([x, B.visc(x)]); ds.push([x, B.o2Delivery(x) * 10]); }
    const out: Readout[] = [];
    out.push({ label: 'Blood viscosity', value: show ? `${f1(eta)} × water at a haematocrit of ${f2(h)} (about 3.3 at 0.45)` : HIDDEN, tone: !show ? undefined : eta > 6 ? 'bad' : 'ok', bar: show ? { share: clamp(eta / 14.5, 0, 1), color: '#b91c1c' } : undefined });
    out.push({ label: 'Oxygen delivered at the same driving pressure', value: show ? `×${f2(del)} of normal. Each mL of blood carries more oxygen as the haematocrit rises, but it flows less easily; in this model delivery peaks near a haematocrit of ${f2(best)}.` : HIDDEN, tone: !show ? undefined : del < 0.7 ? 'bad' : 'ok', bar: show ? { share: clamp(del / 1.3, 0, 1), color: '#2563eb' } : undefined });
    if (show) out.push({ label: 'Viscosity and delivery against haematocrit', value: 'Red: viscosity (× water). Blue: oxygen delivery × 10 (normal 0.45 = 10)', curve: { title: 'Viscosity and oxygen delivery against haematocrit', x: 'Haematocrit', y: 'Viscosity (× water); delivery × 10', xMin: 0.1, xMax: 0.7, yMin: 0, yMax: 15, series: [{ label: 'Viscosity', color: '#b91c1c', points: vs }, { label: 'Oxygen delivery × 10', color: '#2563eb', points: ds }], at: [h, eta], marks: [{ x: 0.45, label: 'normal' }] } });
    out.push({ label: 'In the body', value: 'This shows what the blood alone does at a fixed pressure. People with a low haematocrit widen their vessels and the heart pumps more; people with a very high one have thick, slow blood and a heart that works harder, with a risk of clots. Neither extreme is a benefit.' });
    out.push({ label: 'Guyton values', value: 'Blood is about 3 times as viscous as water at a normal haematocrit, and when the haematocrit reaches 0.6 to 0.7 as in polycythaemia it can be as much as about 10 times; plasma alone is about 1.5 to 1.8 times. (Guyton ch. 14 and 32)' });
    out.push({ label: 'On this view', value: 'The vessel and its cells are drawn. The smooth curve through the two textbook viscosities, and delivery as (haematocrit ÷ viscosity), are teaching values computed by Ossevia.' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { hct: 0.45, ...preset }, update, redraw);
}

// ---- 3. white cells ------------------------------------------------------------------------------------------------------------------
const WBC_KEYS = Object.keys(B.WBC_NAME) as B.WbcCond[];
const WBC_COL = [0xf59e0b, 0xdc2626, 0x1d4ed8, 0x7c3aed, 0x0d9488];
const WBC_LAB = ['Neutrophils', 'Eosinophils', 'Basophils', 'Monocytes', 'Lymphocytes'];
function buildWbc(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const bars = WBC_COL.map((c, i) => { const m = physBox(c, 0.07, 1, 0.04); m.position.x = -0.26 + i * 0.13; root.add(m); return m; });
  const tags = WBC_LAB.map((l, i) => { const t = nameTag('#0f172a'); root.add(t.object); void l; void i; return t; });
  const tot = nameTag('#0f172a'); root.add(tot.object);
  const update = (v: PlayValues): Readout[] => {
    const show = v.hideAnswer !== true, cond = pick(v.cond, WBC_KEYS, 'bacterial'), w = B.wbc(cond), n = B.wbc('normal');
    bars.forEach((b, i) => { const h = show ? clamp(Math.sqrt(w.counts[i] / 8000), 0.02, 1.2) * 0.3 : 0.02; b.scale.y = h; b.position.y = h / 2 - 0.12; });
    tags.forEach((t, i) => t.set(V(-0.26 + i * 0.13, -0.16, 0), WBC_LAB[i]));
    tot.set(V(0, 0.27, 0), show ? `Total ${f0(w.total)} per µL (normal about 7,000). Bar height is the square root of the count.` : 'White cells');
    const out: Readout[] = [];
    out.push({ label: B.WBC_NAME[cond], value: show ? `Total ${f0(w.total)} per µL; ${WBC_LAB.map((l, i) => `${l.toLowerCase()} ${f1(w.pct[i])}% (${f0(w.counts[i])})`).join(', ')}` : HIDDEN, tone: !show ? undefined : cond === 'normal' ? 'ok' : cond === 'leukaemia' || cond === 'agranulocytosis' ? 'bad' : 'warn' });
    out.push({ label: 'What each cell does', value: 'Neutrophils and monocytes (as macrophages) swallow bacteria and debris; eosinophils act against parasites and in allergy; basophils release histamine and heparin; lymphocytes make the immune response.' });
    out.push({ label: 'Normal differential', value: `${WBC_LAB.map((l, i) => `${l} ${f1(n.pct[i])}%`).join(', ')}` });
    out.push({ label: 'How long they live', value: WBC_LAB.map((l, i) => `${l}: ${B.WBC_LIFE[B.WBC_TYPES[i]]}`).join('. ') + '.' });
    out.push({ label: 'Guyton values', value: 'About 7,000 white cells per µL: neutrophils 62%, eosinophils 2.3%, basophils 0.4%, monocytes 5.3%, lymphocytes 30%; granulocytes live about 4 to 8 hours in the blood and 4 to 5 days in the tissues; monocytes 10 to 20 hours in the blood and then months as macrophages. (Guyton ch. 33)' });
    out.push({ label: 'On this view', value: 'The columns are drawn from counts computed by Ossevia; the total and the shares for each condition are teaching values, typical patterns rather than diagnoses.' });
    return out;
  };
  return asset(root, [...tags, tot].map((x) => x.object), { cond: 'bacterial', ...preset }, update, redraw);
}

// ---- 4. inflammation -------------------------------------------------------------------------------------------------------------------
function buildInflam(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const tissue = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.02), mat(0xfde2e4, 0.4)); tissue.position.set(0, 0.1, -0.02); root.add(tissue);
  const vess = tubeAlong([V(-0.35, -0.12, 0), V(0.35, -0.12, 0)], 0.035, 0xfecaca, 0.5); root.add(vess);
  const bact = dots(0x16a34a, 160, 0.0035), neut = dots(0xf59e0b, 120, 0.0048), mac = dots(0x7c3aed, 60, 0.007), rbc = dots(0xdc2626, 60, 0.0035); root.add(bact.object, neut.object, mac.object, rbc.object);
  const pus = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), mat(0xfef08a, 0.8)); pus.position.set(0.2, 0.12, 0.01); root.add(pus);
  const tags = { t: nameTag('#9f1239'), v: nameTag('#b91c1c'), s: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, dose = num(v, 'dose', 0.1, 0.01, 0.8), nCap = num(v, 'ncap', 1, 0.05, 1.5), mCap = num(v, 'mcap', 1, 0.05, 1.5), abx = v.abx === true ? 1 : 0;
    const r = B.inflam({ dose, neutCap: nCap, macCap: mCap, abx, hours: 96 }), hr = anim === undefined ? num(v, 'hour', 6, 0, 96) : (anim * 4) % 97, k = clamp(Math.round(hr), 0, 96), t = anim ?? 0;
    bact.set(scatter(Math.round(r.bact[k] * 150), 0, 0.1, 0.62, 0.18, t, 0.1));
    neut.set(scatter(Math.round(clamp(r.neut[k] * 22, 0, 110)), 0, 0.02, 0.62, 0.3, t, 0.5));
    mac.set(scatter(Math.round(clamp(r.mac[k] * 14, 0, 55)), 0, 0.12, 0.6, 0.18, t, 0.8));
    rbc.set(flow(30, -0.33, 0.33, -0.12, 0.05, t, 0.04, 0.2));
    pus.scale.setScalar(clamp(r.pus[k] / 6, 0.01, 1.6)); pus.visible = r.pus[k] > 0.3;
    mm(vess).color.setHex(lerpHex(0xfecaca, 0xdc2626, r.cyt[k])); vess.scale.set(1, 1 + 0.6 * r.cyt[k], 1);
    tags.t.set(V(0, 0.25, 0), show ? `Tissue at hour ${k}: bacteria ${f0(r.bact[k] * 100)}% of the most it could hold` : 'Tissue');
    tags.v.set(V(0, -0.22, 0), 'Capillary: widens and leaks as the signal grows (redder, wider)');
    tags.s.set(V(0.2, 0.2, 0), pus.visible ? 'Pus: dead neutrophils and bacteria' : '');
    const bS: [number, number][] = r.hour.map((x, i) => [x, r.bact[i] * 100]), nS: [number, number][] = r.hour.map((x, i) => [x, Math.min(100, r.neut[i] * 25)]), mS: [number, number][] = r.hour.map((x, i) => [x, Math.min(100, r.mac[i] * 33)]);
    const out: Readout[] = [];
    out.push({ label: `Hour ${k}`, value: show ? `Bacteria ${f0(r.bact[k] * 100)}%, neutrophils ${f1(r.neut[k])} units, macrophages ${f1(r.mac[k])} units${r.clearHour !== null ? `; the bacteria fall below 2% at hour ${f0(r.clearHour)}` : '; the bacteria are not cleared within 4 days'}` : HIDDEN, tone: !show ? undefined : r.clearHour === null ? 'bad' : r.clearHour > 30 ? 'warn' : 'ok' });
    out.push({ label: 'The sequence', value: 'Tissue macrophages answer first and release signals. The capillary widens and leaks, neutrophils squeeze out of it (diapedesis) and follow the signal to the bacteria, then new macrophages arrive over the next days and clear the debris. Dead neutrophils and bacteria make pus.' });
    if (show) out.push({ label: 'Course over 4 days', value: 'Red: bacteria (% of the most possible). Orange: neutrophils (× 25). Purple: macrophages (× 33)', curve: { title: 'Bacteria, neutrophils and macrophages against hours', x: 'Hours', y: 'Share of scale', xMin: 0, xMax: 96, yMin: 0, yMax: 100, series: [{ label: 'Bacteria', color: '#dc2626', points: bS }, { label: 'Neutrophils', color: '#f59e0b', points: nS }, { label: 'Macrophages', color: '#7c3aed', points: mS }], at: [k, r.bact[k] * 100] } });
    out.push({ label: 'Guyton values', value: 'Tissue macrophages are the first line of defence; within hours neutrophils pour into the tissue and the blood neutrophil count can rise several-fold; macrophages from blood monocytes arrive over days; pus is dead neutrophils, macrophages, tissue fluid and tissue debris. (Guyton ch. 33)' });
    out.push({ label: 'On this view', value: 'The tissue, capillary and cells are drawn. Every rate (bacterial growth, killing, recruitment, cell death) is a teaching value, so the timing is typical, not exact; the course is computed.' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { dose: 0.1, ncap: 1, mcap: 1, abx: false, hour: 6, ...preset }, update, redraw);
}

// ---- 5. antibodies ----------------------------------------------------------------------------------------------------------------------
function buildAb(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const node = new THREE.Mesh(new THREE.SphereGeometry(0.1, 26, 20), mat(0xddd6fe, 0.45)); node.position.set(-0.17, 0.02, 0); root.add(node);
  const memD = dots(0x7c3aed, 80, 0.006), abD = dots(0x2563eb, 200, 0.0035), agD = dots(0x16a34a, 20, 0.006); root.add(memD.object, abD.object, agD.object);
  const tags = { n: nameTag('#5b21b6'), b: nameTag('#1d4ed8') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, s2 = Math.round(num(v, 'second', 0, 0, 90)), s3 = Math.round(num(v, 'third', 0, 0, 110));
    const doses = [0, ...(s2 > 0 ? [s2] : []), ...(s3 > 0 && s3 > s2 + 5 ? [s3] : [])];
    const r = B.antibody({ doses, days: 150 }), day = clamp(Math.round(anim === undefined ? num(v, 'day', 14, 0, 150) : (anim * 5) % 151), 0, 150), t = anim ?? 0;
    const nAb = Math.round(clamp(r.ab[day] * 10, 0, 190)), nMem = Math.round(r.memory[day] * 60), recent = doses.some((d) => day >= d && day < d + 3);
    abD.set(scatter(nAb, 0.17, 0.0, 0.34, 0.26, t, 0.3)); memD.set(scatter(nMem, -0.17, 0.02, 0.14, 0.14, t, 0.6)); agD.set(recent ? scatter(8, -0.3, 0.12, 0.05, 0.05, t, 0.2) : []);
    tags.n.set(V(-0.17, 0.16, 0), show ? `Lymph node: memory cells ${f0(r.memory[day] * 100)}% built` : 'Lymph node (B cells; memory cells in purple)');
    tags.b.set(V(0.17, 0.17, 0), show ? `Blood: antibody level ${f1(r.ab[day])} at day ${day}` : 'Blood (antibodies in blue)');
    const pts: [number, number][] = r.day.map((x, i) => [x, r.ab[i]]), mx = Math.max(2, ...r.ab);
    const out: Readout[] = [];
    out.push({ label: `Day ${day}`, value: show ? `Antibody level ${f1(r.ab[day])} (the first response peaks at 1)${doses.length > 1 ? `; exposures on day ${doses.join(', ')}` : '; one exposure on day 0'}` : HIDDEN, tone: !show ? undefined : r.ab[day] > 3 ? 'ok' : undefined });
    out.push({ label: 'Primary and secondary response', value: 'The first exposure finds few cells that fit the antigen: antibodies appear after several days and rise slowly. Memory cells then wait. A second exposure after a few weeks finds many of them: the response starts within a day or two, climbs higher and lasts longer. A second dose given too soon finds little memory and acts like a first.' });
    if (show) out.push({ label: 'Antibody level over 150 days', value: 'Arbitrary units; the first peak is 1', curve: { title: 'Antibody level against days after the first exposure', x: 'Days', y: 'Antibody level (first peak = 1)', xMin: 0, xMax: 150, yMin: 0, yMax: Math.ceil(mx), series: [{ label: 'Antibody', color: '#2563eb', points: pts }], at: [day, r.ab[day]], marks: doses.map((d) => ({ x: d, label: d === 0 ? 'dose 1' : 'dose' })) } });
    out.push({ label: 'Guyton values', value: 'After a first exposure antibodies appear after several days and rise for a week or two; after a second exposure the response is faster, larger and longer lasting because memory B and T cells remain; this is why booster doses work. (Guyton ch. 34)' });
    out.push({ label: 'On this view', value: 'The lymph node and antibodies are drawn. The delay, rise, height and decay of each response, the memory build-up and the effect of the gap between doses are teaching values for the textbook description, not measurements.' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { second: 0, third: 0, day: 14, ...preset }, update, redraw);
}

// ---- 6. allergy ----------------------------------------------------------------------------------------------------------------------------
function buildAllergy(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const mast = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 18), mat(0xfbbf24)); mast.position.set(-0.2, 0.08, 0); root.add(mast);
  const granules = dots(0x92400e, 60, 0.004); root.add(granules.object);
  const allergen = dots(0x16a34a, 30, 0.006); root.add(allergen.object);
  const bars = [0xf97316, 0x2563eb, 0xdc2626].map((c, i) => { const m = physBox(c, 0.07, 1, 0.04); m.position.set(0.12 + i * 0.1, 0, 0); root.add(m); return m; });
  const tags = { m: nameTag('#92400e'), s: nameTag('#9a3412'), a: nameTag('#1d4ed8'), p: nameTag('#b91c1c') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, sens = num(v, 'sens', 0.8, 0, 1), dose = anim === undefined ? num(v, 'dose', 0.5, 0, 1) : 0.5 + 0.5 * Math.sin(anim * 0.8);
    const a = B.allergy({ sens, dose, antihist: v.ah === true, adrenaline: v.epi === true, steroid: v.st === true }), t = anim ?? 0;
    mm(mast).color.setHex(lerpHex(0xfbbf24, 0xb45309, a.release));
    const burst: THREE.Vector3[] = []; for (let i = 0; i < Math.round(a.release * 55); i++) { const ang = i * 2.399, rr = 0.065 + 0.1 * a.release * ((i * 0.37) % 1) + 0.004 * Math.sin(t * 3 + i); burst.push(V(-0.2 + rr * Math.cos(ang), 0.08 + rr * Math.sin(ang), 0)); } granules.set(burst);
    allergen.set(scatter(Math.round(dose * 28), -0.3, 0.08, 0.12, 0.16, t, 0.9));
    [a.skin, a.airway, a.pressure].forEach((x, i) => { const h = show ? Math.max(0.01, x) * 0.28 : 0.01; bars[i].scale.y = h; bars[i].position.y = h / 2 - 0.1; });
    tags.m.set(V(-0.2, 0.19, 0), sens <= 0 ? 'Mast cell: no IgE for this allergen yet' : show ? `Mast cell with IgE: releases ${f0(a.release * 100)}% of its granules` : 'Mast cell with IgE');
    tags.s.set(V(0.12, -0.14, 0), 'Skin'); tags.a.set(V(0.22, -0.14, 0), 'Airway'); tags.p.set(V(0.32, -0.14, 0), 'Pressure');
    const out: Readout[] = [];
    out.push({ label: 'Reaction', value: show ? (sens <= 0 ? 'No reaction on a first exposure: the body only makes the IgE now, so the next exposure can react.' : `${a.grade === 'none' ? 'No visible reaction' : a.grade === 'mild' ? 'Mild (skin itching, hives, swelling)' : a.grade === 'moderate' ? 'Moderate (skin plus wheeze or a fall in pressure)' : 'Severe (anaphylaxis: airway narrowing and a fall in blood pressure)'}; skin ${f0(a.skin * 100)}%, airway narrowing ${f0(a.airway * 100)}%, pressure fall ${f0(a.pressure * 100)}%, oxygen saturation about ${f0(a.spo2)}%`) : HIDDEN, tone: !show ? undefined : a.grade === 'severe' ? 'bad' : a.grade === 'moderate' ? 'warn' : 'ok' });
    out.push({ label: 'What each treatment does here', value: 'An antihistamine eases itching and hives but does little for the airway or the pressure. Adrenaline (epinephrine) works on the airway and the pressure and is the first treatment for anaphylaxis, with a call for emergency help. A steroid acts slowly and helps later. This is teaching; follow your local emergency guidance.' });
    out.push({ label: 'Guyton values', value: 'Allergy of the immediate kind: an allergen meets IgE already bound to mast cells and basophils, which release histamine, slow-reacting substance and other mediators within minutes; widened leaky vessels, airway narrowing and itching follow; severe cases (anaphylaxis) can drop the pressure and close the airway. (Guyton ch. 34)' });
    out.push({ label: 'On this view', value: 'The mast cell and its granules are drawn. How release grows with allergen dose and with the amount of IgE, and the size of each treatment effect, are teaching values computed by Ossevia.' });
    return out;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { sens: 0.8, dose: 0.5, ah: false, epi: false, st: false, ...preset }, update, redraw);
}

// ---- 7. blood groups ------------------------------------------------------------------------------------------------------------------------
const gOf = (v: PlayValues, k: string, d: B.Abo): B.Abo => pick(v[k], B.ABO, d);
const ABOCOL: Record<B.Abo, number> = { O: 0xe5e7eb, A: 0x60a5fa, B: 0xfacc15, AB: 0xa78bfa };
function buildGroups(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const tubes = [tubeAlong([V(-0.3, 0.1, 0), V(-0.06, 0.1, 0)], 0.05, 0xfecaca, 0.3), tubeAlong([V(0.06, 0.1, 0), V(0.3, 0.1, 0)], 0.05, 0xfef9c3, 0.45)]; tubes.forEach((x) => root.add(x));
  const cellsD = dots(0xdc2626, 40, 0.0075), mix = dots(0xdc2626, 40, 0.0075); root.add(cellsD.object, mix.object);
  const bars = (['O', 'A', 'B', 'AB'] as B.Abo[]).map((g, i) => { const m = physBox(ABOCOL[g], 0.07, 1, 0.04); m.position.set(-0.2 + i * 0.13, 0, 0); root.add(m); return m; });
  const tags = { d: nameTag('#b91c1c'), r: nameTag('#a16207'), m: nameTag('#0f172a'), k: [0, 1, 2, 3].map(() => nameTag('#0f172a')) };
  for (const t of [tags.d, tags.r, tags.m, ...tags.k]) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, mode = pick(v.gmode, ['transfusion', 'inherit'] as const, 'transfusion'), t = anim ?? 0;
    const out: Readout[] = [];
    const don = { abo: gOf(v, 'dabo', 'A'), rh: String(v.drh ?? '+') !== '-' }, rec = { abo: gOf(v, 'rabo', 'O'), rh: String(v.rrh ?? '-') !== '-' };
    const rx = B.reaction(don, rec, v.sens === true);
    const g1 = pick(v.p1, B.GENES, 'AO'), g2 = pick(v.p2, B.GENES, 'BO'), kid = B.child(g1, g2);
    const inh = mode === 'inherit';
    tubes.forEach((x) => (x.visible = !inh));
    cellsD.object.visible = mix.object.visible = !inh; bars.forEach((b) => (b.visible = inh));
    if (!inh) {
      cellsD.set(scatter(18, -0.18, 0.1, 0.2, 0.07, t, 0.2)); dm(cellsD).color.setHex(lerpHex(0xdc2626, ABOCOL[don.abo], don.abo === 'O' ? 0.5 : 0.35));
      const pts: THREE.Vector3[] = []; if (show && rx.clumps) { for (let i = 0; i < 18; i++) { const c = i % 3; pts.push(V(0.1 + 0.07 * c + 0.012 * Math.cos(i * 2.2), 0.1 + 0.014 * Math.sin(i * 2.2), 0.004 * (i % 3))); } } else pts.push(...scatter(18, 0.18, 0.1, 0.22, 0.07, t, 0.7));
      mix.set(pts); dm(mix).color.setHex(lerpHex(0xdc2626, ABOCOL[don.abo], don.abo === 'O' ? 0.5 : 0.35));
      tags.d.set(V(-0.18, 0.21, 0), `Donor red cells: ${B.gname(don)} (carry ${[B.hasA(don.abo) ? 'A' : '', B.hasB(don.abo) ? 'B' : '', don.rh ? 'D' : ''].filter(Boolean).join(', ') || 'neither A, B nor D'})`);
      tags.r.set(V(0.18, 0.21, 0), `Recipient plasma: ${B.gname(rec)} (${[!B.hasA(rec.abo) ? 'anti-A' : '', !B.hasB(rec.abo) ? 'anti-B' : '', !rec.rh && v.sens === true ? 'anti-D' : ''].filter(Boolean).join(', ') || 'no agglutinins'})`);
      tags.m.set(V(0, -0.02, 0), show ? (rx.clumps ? 'The donor cells clump (agglutinate) and burst: dangerous' : 'No clumping') : 'Mix them: do the donor cells clump?');
      tags.k.forEach((k) => k.set(V(), '', false));
      out.push({ label: `${B.gname(don)} donor to ${B.gname(rec)} recipient`, value: show ? (rx.clumps ? `Reaction: ${rx.why.filter((w) => !w.startsWith('no anti-D')).join('; ')}.` : `Compatible: no agglutinin in the recipient's plasma meets an antigen on the donor cells.${rx.sensitises ? ' The Rh positive cells will make this Rh negative recipient form anti-D, so a later Rh positive transfusion would react.' : ''}`) : HIDDEN, tone: !show ? undefined : rx.clumps ? 'bad' : rx.sensitises ? 'warn' : 'ok' });
      out.push({ label: 'The rule', value: 'Check the donor red cells against the recipient\'s plasma. O negative red cells carry none of the three antigens, so they suit anyone (in emergency blood); AB positive people have no agglutinins to A or B and can receive any group. Real transfusion also cross-matches the actual blood.' });
    } else {
      const ph = (['O', 'A', 'B', 'AB'] as B.Abo[]);
      bars.forEach((b, i) => { const h = show ? Math.max(0.005, kid[ph[i]]) * 0.3 : 0.005; b.scale.y = h; b.position.y = h / 2 - 0.1; });
      tags.k.forEach((k, i) => k.set(V(-0.2 + i * 0.13, -0.14, 0), show ? `${ph[i]} ${f0(kid[ph[i]] * 100)}%` : ph[i]));
      tags.d.set(V(0, 0.2, 0), `Parents: ${g1} and ${g2}`); tags.r.set(V(), '', false); tags.m.set(V(), '', false);
      out.push({ label: `Parents ${g1} and ${g2}`, value: show ? `Chances for each child: ${ph.map((g) => `${g} ${f0(kid[g] * 100)}%`).join(', ')}` : HIDDEN });
      out.push({ label: 'How it is inherited', value: 'Each parent passes on one gene, A, B or O. A and B each override O, and A with B give AB, so O blood needs two O genes; a child can have a group neither parent shows only when the parents carry O genes. Blood groups are never proof of who a parent is; DNA testing is used for that.' });
    }
    out.push({ label: 'Rhesus (Rh) factor', value: 'An Rh negative person makes anti-D only after meeting Rh positive cells, for instance in a first transfusion or when an Rh negative mother carries an Rh positive baby; the next Rh positive baby can then be attacked (haemolytic disease of the newborn), which is prevented by giving the mother anti-D after the first birth.' });
    out.push({ label: 'Guyton values', value: 'Red cells carry the A and B antigens or neither (O); plasma carries agglutinins against the antigens a person lacks (anti-A, anti-B), made in the first months of life; the Rh (D) antigen decides positive or negative, and anti-D forms only after exposure. (Guyton ch. 35)' });
    out.push({ label: 'On this view', value: 'The tubes and cells are drawn. The compatibility test and the inheritance chances are computed by Ossevia from the rules above; clumping is shown as a cluster.' });
    return out;
  };
  return asset(root, [tags.d, tags.r, tags.m, ...tags.k].map((x) => x.object), { gmode: 'transfusion', dabo: 'A', drh: '+', rabo: 'O', rrh: '-', sens: false, p1: 'AO', p2: 'BO', ...preset }, update, redraw);
}

// ---- 8. platelets and the plug -----------------------------------------------------------------------------------------------------------------
function buildPlatelets(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.04), mat(0xb91c1c)); wallL.position.set(-0.19, 0.0, 0); const wallR = wallL.clone(); wallR.material = mat(0xb91c1c); wallR.position.x = 0.19; root.add(wallL, wallR);
  const wallB = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.025, 0.04), mat(0xb91c1c)); wallB.position.set(0, -0.2, 0); root.add(wallB);
  const flowing = dots(0xfda4af, 120, 0.0045), plt = dots(0xfacc15, 160, 0.0055), plug = dots(0xf59e0b, 120, 0.0055), out = dots(0xdc2626, 60, 0.005); root.add(flowing.object, plt.object, plug.object, out.object);
  const fibrin: THREE.Mesh[] = []; for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.09, 6), mat(0xfbbf24)); m.position.set(-0.04 + 0.01 * i, 0.01, 0.01); m.rotation.z = (i - 4) * 0.35; m.visible = false; root.add(m); fibrin.push(m); }
  const tags = { c: nameTag('#92400e'), s: nameTag('#0f172a'), v: nameTag('#b91c1c') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues, anim: number | undefined): Readout[] => {
    const show = v.hideAnswer !== true, p = num(v, 'plt', 250, 5, 450), fn = num(v, 'fn', 1, 0.1, 1.2), bt = B.bleedingTime(p, fn), m = anim === undefined ? num(v, 'min', 0, 0, 12) : (anim * 0.6) % 12, t = anim ?? 0;
    const frac = clamp(m / bt, 0, 1), sealed = m >= bt;
    flowing.set(flow(Math.round(clamp(p / 250, 0.05, 1.5) * 60), -0.33, 0.33, -0.1, 0.18, t, 0.05, 0.4));
    plt.set(flow(Math.round(clamp(p / 250, 0.02, 1.8) * 40), -0.33, 0.33, -0.1, 0.18, t, 0.07, 0.9));
    const pl: THREE.Vector3[] = []; for (let i = 0; i < Math.round(frac * 90); i++) { const a = i * 2.2, r = 0.012 + 0.0007 * i; pl.push(V(0.012 * Math.cos(a) * (1 + r * 6), 0.0 + 0.012 * Math.sin(a) * 0.9 + 0.004 * Math.min(10, i * 0.2), 0.006)); } plug.set(pl);
    fibrin.forEach((f, i) => (f.visible = sealed && i < 9));
    const lost: THREE.Vector3[] = []; if (!sealed) for (let i = 0; i < 22; i++) { const u = ((i * 0.618 + t * 0.4) % 1) * (1 - 0.8 * frac); lost.push(V(0.01 * Math.sin(i * 1.7), 0.01 + 0.2 * u, 0.006)); } out.set(lost);
    tags.c.set(V(0, 0.27, 0), show ? `Minute ${f1(m)}: ${sealed ? 'sealed by a platelet plug and fibrin' : `plug ${f0(frac * 100)}% built`}` : `Minute ${f1(m)}`);
    tags.s.set(V(0, -0.27, 0), `Platelets ${f0(p)} thousand per µL (normal about 150 to 400), function ${f2(fn)} × normal`);
    tags.v.set(V(-0.25, -0.02, 0), 'Vessel wall with a cut');
    const out2: Readout[] = [];
    out2.push({ label: 'Bleeding time', value: show ? `About ${f1(bt)} minutes${bt > 7 ? ' (prolonged: bleeding goes on for too long)' : bt > 4 ? ' (longer than this model\'s normal of about 2.5 minutes, though still inside the textbook range of 1 to 6)' : ' (within the usual 1 to 6 minutes)'}` : HIDDEN, tone: !show ? undefined : bt > 7 ? 'bad' : bt > 4 ? 'warn' : 'ok' });
    out2.push({ label: 'Three steps', value: '1. The cut vessel narrows (spasm). 2. Platelets stick to the damaged wall, swell, release signals and gather in a plug. 3. A blood clot forms in the plug: fibrin threads strengthen it. Too few platelets, or platelets that do not work (for instance with aspirin), lengthen bleeding time.' });
    out2.push({ label: 'Guyton values', value: 'Platelets (thrombocytes) number about 150,000 to 450,000 per µL and live about a week to 10 days; they stick to collagen, release ADP and thromboxane A₂, and form a platelet plug that closes small cuts; bleeding time is about 1 to 6 minutes. (Guyton ch. 36)' });
    out2.push({ label: 'On this view', value: 'The cut vessel and platelets are drawn. How bleeding time grows as platelet number or function falls is a teaching curve computed by Ossevia, not a lab result.' });
    return out2;
  };
  return asset(root, Object.values(tags).map((x) => x.object), { plt: 250, fn: 1, min: 0, ...preset }, update, redraw);
}

// ---- 9. clotting factors and the tests -------------------------------------------------------------------------------------------------------------
const CLOT_KEYS = Object.keys(B.CLOT_NAME) as B.Clot[];
const POS: Record<B.Fac, [number, number]> = { f12: [-0.25, 0.2], f11: [-0.25, 0.1], f9: [-0.25, 0.0], f8: [-0.14, -0.05], f7: [0.25, 0.1], f10: [0.0, -0.1], f5: [0.0, -0.18], f2: [0.0, -0.26], f1: [0.0, -0.34] };
function buildClot(preset: PlayValues): BuiltAsset {
  const root = new THREE.Group(), redraw = { now: () => {} };
  const box = {} as Record<B.Fac, THREE.Mesh>, tg = {} as Record<B.Fac, ReturnType<typeof nameTag>>;
  for (const f of B.FACS) { const b = physBox(0x16a34a, 0.1, 0.05, 0.02); b.position.set(POS[f][0], POS[f][1], 0); root.add(b); box[f] = b; tg[f] = nameTag('#0f172a'); root.add(tg[f].object); }
  const arrows = [['f12', 'f11'], ['f11', 'f9'], ['f9', 'f10'], ['f8', 'f10'], ['f7', 'f10'], ['f10', 'f5'], ['f5', 'f2'], ['f2', 'f1']].map(([a, b]) => { const r = physArrow(0x475569, 0.0022); r.set(V(POS[a as B.Fac][0], POS[a as B.Fac][1] - 0.03, 0), V(POS[b as B.Fac][0], POS[b as B.Fac][1] + 0.03, 0)); root.add(r.object); return r; });
  void arrows;
  const tags = { i: nameTag('#1d4ed8'), e: nameTag('#92400e'), c: nameTag('#0f172a') };
  for (const t of Object.values(tags)) root.add(t.object);
  const update = (v: PlayValues): Readout[] => {
    const show = v.hideAnswer !== true, cond = pick(v.cond, CLOT_KEYS, 'warfarin'), dose = num(v, 'dose', 0.8, 0, 1.5), k = B.clotting(cond, dose);
    for (const f of B.FACS) { mm(box[f]).color.setHex(lerpHex(0xdc2626, 0x16a34a, clamp(k.lv[f] / 100, 0, 1))); tg[f].set(V(POS[f][0], POS[f][1] + 0.043, 0), show ? `${B.FAC_NAME[f]} ${f0(k.lv[f])}%` : B.FAC_NAME[f]); }
    tags.i.set(V(-0.25, 0.28, 0), 'Intrinsic pathway (aPTT)'); tags.e.set(V(0.25, 0.18, 0), 'Extrinsic pathway (PT)'); tags.c.set(V(0.2, -0.18, 0), 'Common pathway (both tests)');
    const out: Readout[] = [];
    out.push({ label: `${B.CLOT_NAME[cond]}${cond === 'warfarin' || cond === 'heparin' ? ` (dose ${f1(dose)})` : ''}`, value: show ? `PT ${f1(k.pt)} s (normal about 12), INR ${f2(k.inr)}, aPTT ${f1(k.aptt)} s (normal about 30), bleeding time ${f1(k.bt)} min` : HIDDEN, tone: !show ? undefined : k.inr > 1.5 || k.aptt > 45 || k.bt > 7 ? 'warn' : 'ok', bar: show ? { share: clamp(k.aptt / 140, 0, 1), color: '#1d4ed8' } : undefined });
    out.push({ label: 'Reading the tests', value: 'A long PT (high INR) points to the extrinsic or common pathway: factor VII first, as in vitamin K lack, warfarin or liver disease. A long aPTT points to the intrinsic or common pathway: factors XII, XI, IX or VIII (haemophilia) or heparin. A long bleeding time with normal PT and aPTT points to the platelets.' });
    out.push({ label: 'Why vitamin K', value: 'The liver needs vitamin K to finish factors II, VII, IX and X; warfarin blocks that step, so VII (shortest-lived) falls first and the INR rises before the others; heparin works at once by helping antithrombin block thrombin and factor X, so it lengthens the aPTT mostly.' });
    out.push({ label: 'Guyton values', value: 'Clotting runs in three steps: a prothrombin activator forms by the extrinsic (tissue factor, VII) or intrinsic (XII, XI, IX, VIII) pathway; it turns prothrombin into thrombin; thrombin turns fibrinogen into fibrin threads that trap cells. Vitamin K is needed for factors II, VII, IX and X; haemophilia A is lack of factor VIII; prothrombin time is about 12 seconds. (Guyton ch. 36)' });
    out.push({ label: 'On this view', value: 'The factors are drawn as boxes in the order they act. The weight each factor has in the PT and aPTT, the aPTT of about 30 seconds and the drug effects are teaching values computed by Ossevia; laboratories use their own reference ranges.' });
    return out;
  };
  return asset(root, [...B.FACS.map((f) => tg[f].object), tags.i.object, tags.e.object, tags.c.object], { cond: 'warfarin', dose: 0.8, ...preset }, update, redraw);
}
void text; void f2;
