// Orthotics, healing and the female pelvic floor (stage 70).
//   mode 'pf'     the female pelvic floor from the atlas (Z-Anatomy female pelvis): levator ani parts, coccygeus, the perineal muscles, the
//                 anal sphincter and the pelvic organs. A contraction lifts the floor and the organs, pregnancy draws a larger uterus and a
//                 lower floor, after a vaginal birth the floor is lower and wider. The sizes of these movements are teaching values.
//   mode 'brace'  three-point bracing: an ankle-foot orthosis (sagittal) or a knee brace (frontal). Three parallel forces in equilibrium:
//                 the middle force is the sum of the two outer ones, and each outer force times its distance gives the same moment.
//   mode 'tendon' tendon healing: a repaired Achilles tendon (drawn) on the real leg bones, with the phase, the strength curve (teaching
//                 shape) and the effect of loading.
//   mode 'bone'   fracture healing on the real tibia: haematoma, soft callus, hard callus, remodelling, with support and bone loading.
// Not shown (said on screen): skin, fat and the muscles around the bones of the leg, the real shape of an orthosis, scar tissue, blood supply.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { applyDofs, bakeWorld, buildRig, loadParts, newDofs, zeroLeg, type BodyBases, type Rig } from './kineBody';
import { V, forceArrow, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const G = 9.81;

type PfPart = { re: RegExp; colour: number; opacity: number; group: 'levator' | 'perineal' | 'organ' | 'context'; label?: string; lift: number };
const PF: PfPart[] = [
  { re: /^Pubococcygeus/, colour: 0xdc2626, opacity: 1, group: 'levator', label: 'Pubococcygeus', lift: 1 },
  { re: /^Iliococcygeus/, colour: 0xf97316, opacity: 1, group: 'levator', label: 'Iliococcygeus', lift: 1 },
  { re: /^Coccygeus/, colour: 0xeab308, opacity: 1, group: 'levator', label: 'Coccygeus', lift: 1 },
  { re: /^Pubo-analis/, colour: 0xa21caf, opacity: 1, group: 'levator', label: 'Pubo-analis (puborectalis part of levator ani)', lift: 1 },
  { re: /^Tendinous arch of levator ani/, colour: 0x94a3b8, opacity: 1, group: 'levator', label: 'Tendinous arch of levator ani', lift: 0 },
  { re: /^(Deep transverse perineal|Superficial transverse perineal|Bulbospongiosus|Ischiocavernosus)/, colour: 0x2563eb, opacity: 1, group: 'perineal', label: 'Perineal muscles', lift: 0.5 },
  { re: /^External anal sphincter/, colour: 0x16a34a, opacity: 1, group: 'perineal', label: 'External anal sphincter', lift: 0.5 },
  { re: /^(Obturator internus|Piriformis)/, colour: 0xcbd5e1, opacity: 0.35, group: 'context', lift: 0 },
  { re: /^Urinary bladder/, colour: 0xfde68a, opacity: 0.55, group: 'organ', label: 'Bladder', lift: 1 },
  { re: /^Female urethra/, colour: 0x38bdf8, opacity: 0.95, group: 'organ', label: 'Urethra', lift: 1 },
  { re: /^Vagina/, colour: 0xf9a8d4, opacity: 0.7, group: 'organ', label: 'Vagina', lift: 1 },
  { re: /^Rectum/, colour: 0xb45309, opacity: 0.55, group: 'organ', label: 'Rectum', lift: 1 },
  { re: /^(Body of uterus|Cervix of uterus|Fundus of uterus|Lower uterine segment|Cornua of uterus)/, colour: 0xec4899, opacity: 0.5, group: 'organ', label: 'Uterus', lift: 1 },
];

export async function buildRehab(bases: BodyBases, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'pf');
  const root = new THREE.Group();
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let tAnim: number | undefined;
  let out: Readout[] = [];
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
  const names = Array.from({ length: 10 }, () => nameTag());
  const arrows = [forceArrow('#dc2626', 0.004), forceArrow('#2563eb', 0.004), forceArrow('#0f766e', 0.004)];
  const notes = [tag('#334155'), tag('#b91c1c')];
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  for (const a of arrows) { root.add(a.object, a.label); labels.push(a.label); }
  for (const t of notes) { root.add(t.object); labels.push(t.object); }
  const hideMarks = () => { for (const n of names) n.object.visible = false; for (const a of arrows) { a.object.visible = false; a.label.visible = false; } for (const t of notes) t.object.visible = false; };

  // =====================================================================================================
  // female pelvic floor
  type Piece = { mesh: THREE.Mesh; part: PfPart; centre: THREE.Vector3; side: number };
  const pieces: Piece[] = [];
  let mid = V();
  const pelvisBones: THREE.Mesh[] = [];
  const setupPf = async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const get = async (f: string) => {
      try {
        const g = await loader.loadAsync(`${bases.base}/pelvis-female/${f}.glb`);
        g.scene.updateMatrixWorld(true);
        const list: THREE.Mesh[] = [];
        g.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
          m.name = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
          list.push(m);
        });
        return list;
      } catch { return []; }
    };
    const [bones, muscles, organs] = await Promise.all([get('bone'), get('muscle'), get('organ')]);
    const box = new THREE.Box3();
    for (const b of bones) { b.material = mat(0xe9dfc9, 0.5); b.renderOrder = 1; root.add(b); pelvisBones.push(b); box.expandByObject(b); }
    mid = box.getCenter(V());
    root.position.copy(mid).negate();
    for (const m of [...muscles, ...organs]) {
      const part = PF.find((p) => p.re.test(m.name));
      if (!part) { continue; }
      m.material = mat(part.colour, part.opacity);
      m.renderOrder = part.group === 'organ' ? 5 : 3;
      m.geometry.computeBoundingBox();
      const centre = m.geometry.boundingBox!.getCenter(V());
      root.add(m);
      pieces.push({ mesh: m, part, centre, side: /\(left\)/.test(m.name) ? 1 : /\(right\)/.test(m.name) ? -1 : 0 });
    }
  };

  function pfView(r: Readout[]) {
    const layer = str('layer', 'levator');
    const state = str('state', 'normal');
    const c = clamp(num('lift', 0), 0, 100) / 100;
    const cc = tAnim === undefined ? c : 0.5 - 0.5 * Math.cos((tAnim / 3) * Math.PI * 2);
    const midX = mid.x;
    const down = state === 'pregnant' ? 0.004 : state === 'postpartum' ? 0.008 : 0;
    const wide = state === 'postpartum' ? 1.07 : state === 'pregnant' ? 1.03 : 1;
    const uterusK = state === 'pregnant' ? 1.9 : 1;
    let shown = 0;
    for (const p of pieces) {
      const show = p.part.group === 'context' ? layer !== 'perineal' : p.part.group === 'organ' ? true : layer === 'both' ? true : p.part.group === layer;
      p.mesh.visible = show;
      const sx = p.part.group === 'organ' ? 1 : wide;
      const lift = cc * 0.008 * p.part.lift - (p.part.group === 'context' ? 0 : down * (p.part.group === 'organ' ? 0.6 : 1));
      const forward = cc * 0.004 * p.part.lift;
      let k = 1;
      if (/uterus/i.test(p.mesh.name) || /uterine/i.test(p.mesh.name)) k = uterusK;
      p.mesh.scale.set(sx * k, k, k);
      p.mesh.position.set(midX * (1 - sx * k) + p.centre.x * (1 - k) * 0 + (1 - k) * p.centre.x, lift + (1 - k) * p.centre.y + (state === 'pregnant' && k > 1 ? 0.03 : 0), forward + (1 - k) * p.centre.z);
      if (p.part.group !== 'context') p.mesh.material = mat(p.part.colour, p.part.group === 'organ' && layer !== 'both' && layer !== 'levator' && layer !== 'perineal' ? 0.5 : p.part.opacity);
      if (show) shown++;
    }
    // names, one for each kind shown (the right-hand piece, or the one piece)
    let k = 0;
    const seen = new Set<string>();
    for (const p of pieces) {
      if (!p.mesh.visible || !p.part.label || seen.has(p.part.label)) continue;
      if (p.part.group === 'organ' && layer === 'perineal') continue;
      if (p.part.group === 'perineal' && layer === 'levator') continue;
      if (k >= 10) break;
      if (p.side === 1 && pieces.some((q) => q.part.label === p.part.label && q.side === -1)) continue;
      seen.add(p.part.label);
      const at = p.centre.clone().add(p.mesh.position);
      names[k++].set(at, p.part.label, true);
    }
    notes[0].set(mid.clone().add(V(0, 0.12, 0)), state === 'normal' ? (cc > 0.02 ? 'Contracting: the floor lifts and squeezes' : 'At rest') : state === 'pregnant' ? 'Late pregnancy: larger uterus, floor lower' : 'After a vaginal birth: floor lower and wider', true);
    r.push({ label: 'View', value: layer === 'levator' ? 'The deep sheet: levator ani (pubococcygeus, iliococcygeus, the pubo-analis part) and coccygeus, with the organs they hold up' : layer === 'perineal' ? 'The superficial layer: the perineal muscles and the external anal sphincter' : 'Both layers' });
    r.push({ label: 'State', value: state === 'normal' ? `At rest${cc > 0.02 ? `, contracting ${Math.round(cc * 100)}%: the muscles lift and squeeze the openings (the drawn lift is 8 mm at most: a teaching value)` : ''}` : state === 'pregnant' ? 'Late pregnancy: the uterus is drawn about twice as large and the floor a little lower and wider (teaching sizes, not measurements)' : 'After a vaginal birth: the floor is drawn lower and wider (teaching sizes). Imaging studies find an injury of the levator ani in about 15 to 35% of women after a first vaginal delivery, and in one MRI model the muscle and its attachments had not returned to their original length a year after birth.' });
    r.push({ label: 'What the floor does', value: 'Together the muscles hold up the bladder, uterus and rectum and close the urethra, vagina and anus; they relax to let urine, stool and, in birth, the baby pass.' });
    r.push({ label: 'Training', value: 'Pelvic floor muscle training is a low-threshold treatment with no adverse effects that should be offered to women who have had or will have children (workshop summary, ICS 2019); in one trial group fewer women reported leaking urine in late pregnancy (42% against 53%) and at three months after birth (29% against 38%). Strength training can reduce the area of the levator hiatus.' });
    r.push({ label: 'Not shown', value: 'The fascia and ligaments, the nerves and blood vessels, the skin, and the true amount of movement: these sizes are teaching values. Each muscle is named once, on one side.' });
    void shown;
  }

  // =====================================================================================================
  // legs: the rig stands with the right leg highlighted
  let rig: Rig | undefined;
  const hold = new THREE.Group();
  const setupLeg = async () => {
    rig = buildRig(await loadParts(bases));
    hold.add(rig.root);
    root.add(hold);
  };
  const wp = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(V()));
  const faint = mat(0xe9dfc9, 0.12);
  const boneM = mat(0xe9dfc9, 1);
  const legSetup = (flexAnkle: number, knee = 0, osteo = false) => {
    const R = rig!;
    const d = newDofs();
    d.keepLegsVertical = false;
    d.legs[0] = { ...zeroLeg(), dorsi: flexAnkle, knee };
    applyDofs(R, d);
    R.root.position.set(0, 0, 0); R.root.updateMatrixWorld(true);
    const R0 = R.legs[0];
    const inLeg = (m: THREE.Object3D) => { for (let o: THREE.Object3D | null = m; o; o = o.parent) if (o === R0.shank || o === R0.foot || o === R0.toes) return true; return false; };
    R.root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const m = o as THREE.Mesh;
      m.material = inLeg(m) ? (osteo ? mat(0xe9dfc9, 0.5) : boneM) : faint;
    });
  };
  const band = (a: THREE.Vector3, b: THREE.Vector3, rad: number, m: THREE.Material) => {
    const len = a.distanceTo(b);
    const g = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 14), m);
    g.position.copy(a).add(b).multiplyScalar(0.5);
    g.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    return g;
  };
  const drawn = new THREE.Group(); root.add(drawn);
  const clearDrawn = () => { for (const c of [...drawn.children]) { drawn.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); } };

  // ---------- three-point bracing ----------
  function braceView(r: Readout[]) {
    const kind = str('brace', 'afo') === 'knee' ? 'knee' : 'afo';
    // playing: the moment the brace must resist rises from 2 to 15 N m and falls again over 6 s
    const M = tAnim !== undefined ? 2 + 13 * (0.5 - 0.5 * Math.cos(((tAnim % 6) / 6) * Math.PI * 2)) : clamp(num('moment', 5), 1, 20); // N m
    const hi = clamp(num('band', 25), 10, 35) / 100; // m
    const R0 = rig!.legs[0];
    legSetup(kind === 'afo' ? -15 : 0, 0);
    hold.rotation.y = 0;
    const shell = mat(0x0e7490, 0.35);
    const ank = wp(R0.foot), kneeP = wp(R0.shank), ball = wp(R0.ball), heel = wp(R0.heel);
    if (kind === 'afo') {
      // sagittal plane: the front of the person is +z. The foot hangs down (plantar-flexed) and the brace holds it up.
      const a = Math.abs(ball.z - ank.z) + 0.01;
      const b = hi;
      const Fd = M / a, Fp = M / b, Fm = Fp + Fd;
      const top = ank.clone().add(V(0, b, -0.045));
      drawn.add(band(ank.clone().add(V(0, 0, -0.05)), top, 0.032, shell)); // the posterior shell up the calf
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.24), shell);
      plate.position.copy(heel.clone().add(ball).multiplyScalar(0.5)).add(V(0, -0.02, 0.02)); drawn.add(plate);
      arrows[0].set(top.clone().add(V(0.06, 0, -0.06)), V(0, 0, 0.07 + Fp / 150 * 0.05), `Calf band pushes forward ${Math.round(Fp)} N`, true);
      arrows[1].set(ank.clone().add(V(0.06, 0.02, 0.11)), V(0, 0, -(0.07 + Fm / 150 * 0.05)), `Strap over the front of the ankle pushes back ${Math.round(Fm)} N`, true);
      arrows[2].set(ball.clone().add(V(0.06, -0.06, 0)), V(0, 0.07 + Fd / 150 * 0.05, 0), `Footplate lifts the forefoot ${Math.round(Fd)} N`, true);
      names[0].set(ank.clone().add(V(0.06, 0, 0)), 'Ankle joint', true);
      names[1].set(top.clone().add(V(0, 0.03, -0.07)), 'Ankle-foot orthosis (drawn)', true);
      r.push({ label: 'Brace', value: 'Ankle-foot orthosis holding a dropped foot up. Three forces act on the leg and foot in a straight line of action: the footplate lifts the forefoot, a band behind the upper calf pushes forward, and a strap over the front of the ankle pushes back with the sum of the other two.' });
      r.push({ label: 'The numbers', value: `Moment at the ankle to be resisted ${M.toFixed(0)} N·m (teaching value). Forefoot lever ${(a * 100).toFixed(0)} cm (measured on the foot bones) gives the footplate force ${M.toFixed(0)} ÷ ${a.toFixed(2)} = ${Math.round(Fd)} N. Calf band ${(b * 100).toFixed(0)} cm above the ankle gives ${M.toFixed(0)} ÷ ${b.toFixed(2)} = ${Math.round(Fp)} N. The strap carries ${Math.round(Fm)} N, the sum.` });
    } else {
      // frontal plane: the knee, with the thigh band above and the shank band below, the brace pushing the knee in or out
      const lt = hi, ls = hi;
      const Ft = M / lt, Fs = M / ls, Fk = Ft + Fs;
      const tx = kneeP.x;
      const lat = tx - 0.07, med = tx + 0.04; // person's right: lateral is −x
      drawn.add(band(kneeP.clone().add(V(-0.06, -ls, 0)), kneeP.clone().add(V(-0.06, lt, 0)), 0.012, shell));
      arrows[0].set(kneeP.clone().add(V(0.0, lt, 0.0)).add(V(-0.1, 0, 0)), V(0.06 + Ft / 300 * 0.04, 0, 0), `Thigh band pushes in ${Math.round(Ft)} N`, true);
      arrows[1].set(kneeP.clone().add(V(0.0, -ls, 0.0)).add(V(-0.1, 0, 0)), V(0.06 + Fs / 300 * 0.04, 0, 0), `Shank band pushes in ${Math.round(Fs)} N`, true);
      arrows[2].set(kneeP.clone().add(V(0.12, 0, 0)), V(-(0.07 + Fk / 300 * 0.04), 0, 0), `Knee pad pushes out ${Math.round(Fk)} N`, true);
      void lat; void med;
      names[0].set(kneeP.clone().add(V(0, 0.0, 0.08)), 'Knee joint', true);
      names[1].set(kneeP.clone().add(V(-0.12, 0.05, 0)), 'Knee brace upright (drawn)', true);
      r.push({ label: 'Brace', value: 'Knee brace controlling a sideways (frontal plane) moment at the knee. Three forces: a band above the knee, a band below it, and a pad at the joint pushing the other way with the sum of the two.' });
      r.push({ label: 'The numbers', value: `Moment at the knee to be resisted ${M.toFixed(0)} N·m (teaching value). Bands ${(lt * 100).toFixed(0)} cm above and below the joint give ${M.toFixed(0)} ÷ ${lt.toFixed(2)} = ${Math.round(Ft)} N each; the pad carries ${Math.round(Fk)} N, the sum. Moving the bands farther from the joint lowers every force.` });
    }
    r.push({ label: 'What changes', value: 'A longer lever (a band farther from the joint) means a smaller force for the same moment, and a smaller force over a wide, padded band means less pressure on the skin. A larger moment raises all three forces together.' });
    r.push({ label: 'Not shown', value: 'The real shape of an orthosis (shell, hinges, joints), the skin, the pressure on each band, and the muscle and joint forces. The forces are worked out on the three-point rule; the moment and band position are teaching values.' });
    notes[0].set(wp(R0.foot).add(V(0, 0.33, 0)), kind === 'afo' ? 'Ankle-foot orthosis: three-point forces' : 'Knee brace: three-point forces', true);
  }

  // ---------- tendon healing ----------
  const TENDON = [
    { id: 'inflam', label: 'Inflammatory phase', end: 1, colour: 0xdc2626, text: 'The first days (about 3 to 7 in the review): inflammatory cells arrive, platelets and granulation tissue form and cells move into the gap. The repair is weak.' },
    { id: 'prolif', label: 'Proliferative phase', end: 6, colour: 0xf59e0b, text: 'Cells multiply and fibroblasts become tendon cells; the review states that mechanical solicitation is essential for correct healing. Its length is not given in the review: 6 weeks is drawn as an illustration.' },
    { id: 'remod', label: 'Remodelling phase', end: 104, colour: 0x16a34a, text: 'The matrix matures and cross-links, the tendon\'s cross-section returns toward normal and its mechanical properties improve; this can take up to two years.' },
  ];
  function tendonView(r: Readout[]) {
    // playing runs the healing time line: weeks 0 to 26 over 10 s, then repeats
    const w = tAnim !== undefined ? Math.round(26 * ((tAnim % 10) / 10)) : clamp(num('week', 3), 0, 104);
    const load = str('load', 'moderate');
    legSetup(load === 'rest' ? -20 : load === 'moderate' ? 0 : 12, 0);
    const R0 = rig!.legs[0];
    const ph = TENDON.find((p) => w <= p.end) ?? TENDON[2];
    const ank = wp(R0.foot);
    const top = ank.clone().add(V(0, 0.26, -0.05));
    const attach = wp(R0.heel).add(V(0, 0.03, -0.01));
    const gap = clamp(1 - w / 6, 0, 1) * 0.03; // the gap closes as the repair tissue fills it
    const dir = attach.clone().sub(top);
    const cut = 0.55;
    const a1 = top.clone().addScaledVector(dir, cut - gap * 8), a2 = top.clone().addScaledVector(dir, cut + gap * 8);
    const grey = mat(0x94a3b8, 1);
    const thick = 0.012 + (w > 6 ? 0.004 * clamp((w - 6) / 40, 0, 1) : 0);
    drawn.add(band(top, a1, 0.012, grey), band(a2, attach, 0.012, grey));
    if (a1.distanceTo(a2) > 0.001) { const pc = band(a1, a2, 0.007, mat(0x7f1d1d, 0.8)); drawn.add(pc); }
    const rep = band(a1.clone().addScaledVector(dir, -0.02), a2.clone().addScaledVector(dir, 0.02), thick * (0.6 + 0.4 * clamp(w / 12, 0, 1)), mat(ph.colour, 0.9));
    drawn.add(rep);
    const strength = Math.min(1, w < 1 ? 0.04 + 0.06 * w : w < 6 ? 0.1 + 0.3 * ((w - 1) / 5) : 0.4 + 0.6 * Math.pow((w - 6) / 98, 0.6));
    const F = load === 'rest' ? 0.05 : load === 'moderate' ? 0.4 : 1;
    arrows[0].set(attach.clone().add(V(0.06, 0.02, 0)), V(0, 0.05 + 0.1 * F, 0), `${load === 'rest' ? 'Little' : load === 'moderate' ? 'Moderate' : 'Heavy'} pull on the repair`, true);
    names[0].set(top.clone().add(V(0.03, 0.02, 0)), 'Achilles tendon (drawn)', true);
    names[1].set(a1.clone().add(a2).multiplyScalar(0.5).add(V(0.04, 0, 0)), `Repair (${ph.label.toLowerCase()})`, true);
    notes[0].set(wp(R0.foot).add(V(0, 0.33, 0)), `Week ${Math.round(w)}: ${ph.label}`, true);
    r.push({ label: 'Time', value: `Week ${Math.round(w)}: ${ph.label}` });
    r.push({ label: 'What is happening', value: ph.text });
    r.push({ label: 'Repair strength (teaching shape)', value: `${Math.round(strength * 100)}% of the final strength on a drawn curve: a rise that is slow at first and then gradual. This is a teaching shape, not data.`, curve: { title: 'Strength of the repair against time (teaching shape, not data)', x: 'Weeks', y: '% of final strength', xMin: 0, xMax: 104, yMin: 0, yMax: 100, series: [{ label: 'Strength of the repair', color: '#16a34a', points: Array.from({ length: 53 }, (_, i) => { const x = i * 2; const s = x < 1 ? 0.04 + 0.06 * x : x < 6 ? 0.1 + 0.3 * ((x - 1) / 5) : 0.4 + 0.6 * Math.pow((x - 6) / 98, 0.6); return [x, Math.min(1, s) * 100] as [number, number]; }) }], at: [w, strength * 100] } });
    r.push({ label: 'Loading', value: load === 'rest' ? 'No loading: the tendon is protected, but the review says mechanical solicitation is essential for correct healing; long rest delays it.' : load === 'moderate' ? 'Moderate, controlled loading: gives the mechanical stimulus the healing needs without pulling the repair apart. The amount and timing are set by the surgeon and therapist.' : 'Heavy loading early: the repair is still weak, so a heavy pull risks stretching or tearing it (a general principle: the review gives no figures). The load is raised as the repair strengthens.' });
    r.push({ label: 'Pain', value: 'The review notes that continuous, intermittent or activity-related pain can occur as part of healing.' });
    r.push({ label: 'Not shown', value: 'The tendon sheath, the scar, the muscle and the blood supply; the tendon and the repair are drawn tubes, and the 6-week boundary of the proliferative phase is an illustration. Ligaments heal in a similar sequence.' });
  }

  // ---------- fracture healing ----------
  const BONE = [
    { label: 'Inflammation (haematoma)', end: 1, colour: 0xdc2626, text: 'A haematoma or fibrin clot forms at once; cells die where the blood supply was lost; inflammatory cells clear the debris and signal for repair; inflammation peaks at about 48 hours. The fracture is tender and may move.' },
    { label: 'Soft callus', end: 6, colour: 0x60a5fa, text: 'Mesenchymal cells arrive and make fibroblasts, chondroblasts and osteoblasts; fibrous and cartilage tissue joins the fragments (woven bone). Soft callus lasts about six weeks from injury, and until it hardens the fracture can still angulate unless supported by a cast, external fixator or an implant.' },
    { label: 'Hard callus', end: 13, colour: 0xfde68a, text: 'Woven bone is converted to lamellar bone; this takes about three months.' },
    { label: 'Remodelling', end: 52, colour: 0xe9dfc9, text: 'Small amounts of bone are removed and replaced; the callus is reshaped, the medullary canal restored, and the bone adapts to the loads on it (Wolff\'s law). It can continue for months or years.' },
  ];
  function boneView(r: Readout[]) {
    // playing runs the healing time line: weeks 0 to 26 over 10 s, then repeats
    const w = tAnim !== undefined ? Math.round(26 * ((tAnim % 10) / 10)) : clamp(num('week', 2), 0, 52);
    const support = str('support', 'cast');
    const osteo = values.osteo === true;
    legSetup(0, 0, osteo);
    const R0 = rig!.legs[0];
    const ph = BONE.find((p) => w <= p.end) ?? BONE[3];
    const a = wp(R0.shank), b = wp(R0.foot);
    const site = a.clone().lerp(b, 0.5).add(V(0.0, 0, 0.0));
    // the callus: a ring round the bone whose size and colour follow the phase; a dark gap until the fragments join
    const size = w < 1 ? 0.6 * w : w < 6 ? 0.6 + 1.4 * ((w - 1) / 5) * 0.6 : w < 13 ? 1.44 + 0.2 * ((w - 6) / 7) : 1.64 * Math.max(0, 1 - (w - 13) / 39 * 0.8);
    const rad = 0.014 + 0.018 * size;
    const callus = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.05 + 0.03 * size, 24), mat(ph.colour, w < 1 ? 0.7 : 0.85));
    callus.position.copy(site); drawn.add(callus);
    const gapM = clamp(1 - w / 8, 0, 1);
    if (gapM > 0.02) { const g = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.006 * gapM + 0.001, 20), mat(0x111827, 1)); g.position.copy(site); drawn.add(g); }
    if (support === 'cast') {
      const cast = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, a.distanceTo(b) * 0.9, 24, 1, true), mat(0x38bdf8, 0.18));
      cast.position.copy(a.clone().lerp(b, 0.5)); drawn.add(cast);
    } else if (support === 'fixation') {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.22, 0.026), mat(0x9ca3af, 1));
      plate.position.copy(site).add(V(-0.026, 0, 0.0)); drawn.add(plate);
      for (let i = -2; i <= 2; i++) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8), mat(0x6b7280, 1)); sc.rotation.z = Math.PI / 2; sc.position.copy(site).add(V(-0.012, i * 0.04, 0)); drawn.add(sc); }
    }
    const sup = w > 6 && w <= 13 ? 'partly' : '';
    names[0].set(site.clone().add(V(0.06, 0.0, 0)), `Fracture site: ${ph.label.toLowerCase()}`, true);
    notes[0].set(wp(R0.foot).add(V(0, 0.33, 0)), `Week ${Math.round(w)}: ${ph.label}`, true);
    r.push({ label: 'Time', value: `Week ${Math.round(w)}: ${ph.label}` });
    r.push({ label: 'What is happening', value: ph.text });
    r.push({ label: 'Support', value: support === 'none' ? (w <= 6 ? 'None: while the callus is soft the fracture can still angulate, so an unsupported fracture risks a poor position.' : 'None: from the hard callus stage the fracture is much more stable.') : `${support === 'cast' ? 'A cast' : 'A fixator or implant'} holds the fragments while the soft callus forms${sup ? '; it is usually reduced as the callus hardens' : ''}.` });
    r.push({ label: 'Bone loading', value: 'Bone adapts to the loads it carries (Wolff\'s law): in remodelling, load helps the callus become strong, well-shaped bone. When and how much to load a healing bone is decided for each fracture by the surgeon; this view gives no figures.' });
    r.push({ label: 'Osteoporosis', value: osteo ? 'Drawn thinner and see-through: less bone mass. The fracture heals through the same stages, but the same load is a larger share of what the bone can bear, and loading the skeleton through the whole of life is what keeps bone mass.' : 'Switch on "Osteoporosis" to draw the bone with less mass.' });
    r.push({ label: 'Timings', value: 'About 6 weeks for soft callus, about 3 months for hard callus and months to years for remodelling, as given on the teaching page used (Queen\'s University); real timings vary with the bone, the age and the fracture. The callus size drawn is a teaching shape.' });
    r.push({ label: 'Not shown', value: 'The fracture itself in the bone mesh (the bone is drawn whole with a dark gap ring), the angulation, the periosteum and the blood supply, the fixation hardware, and the muscles. Callus sizes are teaching shapes.' });
  }

  async function setup() {
    if (mode === 'pf') await setupPf(); else await setupLeg();
  }
  await setup();

  function update() {
    hideMarks(); clearDrawn();
    const r: Readout[] = [];
    if (mode === 'pf') { if (pieces.length < 10) r.push({ label: 'Note', value: 'The pelvic floor meshes did not load.' }); else pfView(r); }
    else if (mode === 'brace') braceView(r);
    else if (mode === 'tendon') tendonView(r);
    else boneView(r);
    out = r;
  }
  update();
  void G;

  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; tAnim = undefined; update(); },
    animate(t) { tAnim = t > 0 ? t : undefined; update(); },
    readouts: () => out,
  };
}
