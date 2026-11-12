// Sports injuries (stage 104), on the real right limbs from the atlas (Z-Anatomy: bones, ligaments, muscles, nerve, skin surface).
//   mode 'acl'       the anterior cruciate ligament in the real knee: what it holds, how it is injured (landing, pivoting, a blow, hyperextension)
//                    and, when torn, the forward slide of the tibia (exaggerated). The torn ends are the real ligament cut in two.
//   mode 'hamstring' the four hamstring muscles from behind, the usual site of a sprinting strain (the long head of biceps femoris, near its upper
//                    tendon) and of a stretching strain (the upper free tendon of semimembranosus).
//   mode 'acjoint'   the acromioclavicular joint and the coracoclavicular ligaments: grades I to III (Rockwood), the clavicle shown a little higher.
//   mode 'ottawa'    the Ottawa ankle and knee rules: where the bone is felt for tenderness on the real bones.
//   mode 'golfer'    golfer's elbow (the common flexor origin at the medial epicondyle) and tennis elbow (the common extensor origin).
// The displacements are exaggerated for visibility and the rules and grades are teaching conventions, said on screen. The atlas is one body.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { bakeWorld } from './kineBody';
import { V } from './kineJointParts';
import { nameTag } from './kineMarks';

type Mesh = THREE.Mesh;
type Landmark = { name: string; at: [number, number, number]; side?: string };
type RegionId = 'upper-limb' | 'lower-limb';
const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const COL = { bone: 0xe5e0d2, skin: 0xf1c9a5, lig: 0xfacc15, sprain: 0xf97316, torn: 0xdc2626, meniscus: 0x38bdf8, muscle: 0xb4534a, mus2: 0xd97706, mus3: 0x7c3aed, mus4: 0x0d9488, arrow: 0x16a34a, force: 0x2563eb, mark: 0xdc2626, zone: 0xf59e0b, nerve: 0xeab308 };

export async function buildInjury(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const mode = String(preset.mode || 'acl');
  const root = new THREE.Group();
  const view = new THREE.Group();
  const inner = new THREE.Group();
  root.add(view);
  view.add(inner);
  const labels: THREE.Object3D[] = [];
  let values: PlayValues = { ...preset };
  let out: Readout[] = [];
  const str = (k: string, d: string) => (typeof values[k] === 'string' ? String(values[k]) : d);
  const num = (k: string, d: number) => (typeof values[k] === 'number' ? (values[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof values[k] === 'boolean' ? (values[k] as boolean) : d);

  const names = Array.from({ length: 6 }, () => nameTag());
  for (const n of names) { root.add(n.object); labels.push(n.object); }
  let nameI = 0;
  const name = (p: THREE.Vector3, t: string) => { if (nameI < names.length) names[nameI++].set(root.worldToLocal(inner.localToWorld(p.clone())), t, true); };
  const hideNames = () => { for (const n of names) n.object.visible = false; nameI = 0; };

  const mat = (c: number, o = 1, lit = true) => (lit
    ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide }));

  // ------------------------------------------------------------------------------------------------ loading
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const dir = (_r: RegionId) => base;
  const load = async (region: RegionId, file: string, re?: RegExp): Promise<Mesh[]> => {
    try {
      const g = await loader.loadAsync(`${dir(region)}/${region}/${file}.glb`);
      g.scene.updateMatrixWorld(true);
      const list: Mesh[] = [];
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const nm = (o.parent?.name || o.name).replace(/_/g, ' ').replace(/\.?\d{3}$/, '');
        if (re && !re.test(nm)) return;
        const m = new THREE.Mesh(bakeWorld(o.geometry, o.matrixWorld));
        m.name = nm;
        list.push(m);
      });
      return list;
    } catch { return []; }
  };
  const loadLm = async (region: RegionId): Promise<Landmark[]> => { try { const r = await fetch(`${dir(region)}/${region}/index.json`); return ((await r.json()).landmarks || []) as Landmark[]; } catch { return []; } };
  const pts = (ms: Mesh[]) => ms.flatMap((m) => { const a = m.geometry.getAttribute('position'); const r: THREE.Vector3[] = []; for (let i = 0; i < a.count; i++) r.push(V(a.getX(i), a.getY(i), a.getZ(i))); return r; });
  const pick = (lms: Landmark[], n: string) => { const l = lms.filter((x) => x.name === n); if (!l.length) return undefined; const r = l.find((x) => x.side === 'r') ?? l.reduce((a, b) => (a.at[0] < b.at[0] ? a : b)); return V(...r.at); };
  const centroid = (ps: THREE.Vector3[]) => ps.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / Math.max(1, ps.length));
  /** the long axis of a set of points (power iteration on the covariance), turned to point along `up` */
  const axisOf = (ps: THREE.Vector3[], up = V(0, 1, 0)) => {
    const c = centroid(ps);
    let a = V(0.3, 1, 0.2).normalize();
    for (let k = 0; k < 40; k++) { const n = V(); for (const p of ps) { const d = p.clone().sub(c); n.addScaledVector(d, d.dot(a)); } if (n.lengthSq() < 1e-14) break; a = n.normalize(); }
    if (a.dot(up) < 0) a.negate();
    return { c, a };
  };
  /** the centre of the cross-section of a set of points `d` metres in from its low or high end along an axis */
  const endPoint = (ps: THREE.Vector3[], c: THREE.Vector3, a: THREE.Vector3, which: 'lo' | 'hi', d: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of ps) { const s = p.clone().sub(c).dot(a); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    const tgt = which === 'lo' ? lo + d : hi - d;
    const sel = ps.filter((p) => Math.abs(p.clone().sub(c).dot(a) - tgt) < 0.006);
    return sel.length ? centroid(sel) : c.clone().addScaledVector(a, tgt);
  };
  const nearestTo = (ps: THREE.Vector3[], q: THREE.Vector3) => ps.reduce((best, p) => (p.distanceTo(q) < best.distanceTo(q) ? p : best), ps[0] ?? q);

  const arrow = (color: number) => {
    const g = new THREE.Group();
    const m = mat(color, 0.95, false);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), m);
    const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14), m);
    shaft.renderOrder = head.renderOrder = 12;
    g.add(shaft, head);
    g.visible = false;
    return {
      object: g,
      set(from: THREE.Vector3, d: THREE.Vector3, len: number, r = 0.0035) {
        g.visible = len > 1e-4;
        if (!g.visible) return;
        const hl = Math.min(r * 6, len * 0.55), sl = Math.max(1e-4, len - hl);
        shaft.scale.set(r, sl, r); shaft.position.set(0, sl / 2, 0);
        head.scale.set(r * 2.6, hl, r * 2.6); head.position.set(0, sl + hl / 2, 0);
        g.position.copy(from);
        g.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
      },
    };
  };
  const dot = (color: number, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat(color, 0.95, false)); m.scale.setScalar(r); m.renderOrder = 11; m.visible = false; return m; };


  let update: () => void = () => {};
  let move: (t: number | undefined) => void = () => {};
  let tNow: number | undefined;

  /** the triangles of a mesh whose centres lie between s0 and s1 along an axis through o (a piece of a ligament or a bone) */
  const piece = (m: Mesh, a: THREE.Vector3, o: THREE.Vector3, s0: number, s1: number): Mesh | null => {
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index;
    const n = idx ? idx.count : pos.count, out: number[] = [];
    const P = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [P(i), P(i + 1), P(i + 2)];
      let cx = 0, cy = 0, cz = 0; for (const k of t) { cx += pos.getX(k); cy += pos.getY(k); cz += pos.getZ(k); }
      cx /= 3; cy /= 3; cz /= 3;
      const s = (cx - o.x) * a.x + (cy - o.y) * a.y + (cz - o.z) * a.z;
      if (s >= s0 && s <= s1) for (const k of t) out.push(pos.getX(k), pos.getY(k), pos.getZ(k));
    }
    if (!out.length) return null;
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); ng.computeVertexNormals();
    return new THREE.Mesh(ng);
  };
  const range = (ps: THREE.Vector3[], a: THREE.Vector3, o: THREE.Vector3) => { let lo = Infinity, hi = -Infinity; for (const p of ps) { const s = p.clone().sub(o).dot(a); lo = Math.min(lo, s); hi = Math.max(hi, s); } return { lo, hi }; };
  const solid = (ms: Mesh[], color: number, o: number, order = 2) => { for (const m of ms) { m.visible = true; m.material = mat(color, o); m.renderOrder = order; } };
  const ringAt = (p: THREE.Vector3, axis: THREE.Vector3, r: number, color: number) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 8, 32), mat(color, 0.95, false)); t.position.copy(p); t.quaternion.setFromUnitVectors(V(0, 0, 1), axis.clone().normalize()); t.renderOrder = 11; return t; };
  const pz = () => (tNow !== undefined && tNow > 0 ? 1 + 0.45 * Math.abs(Math.sin(tNow * 3)) : 1);
  const dyn = new THREE.Group(); inner.add(dyn);
  const clearDyn = () => { dyn.children.slice().forEach((c) => { dyn.remove(c); const m = c as Mesh; m.geometry?.dispose(); }); };
  const addDot = (p: THREE.Vector3, color: number, r: number) => { const d = dot(color, r); d.visible = true; d.position.copy(p); dyn.add(d); return d; };
  const arrows = Array.from({ length: 4 }, () => arrow(COL.arrow)); for (const a of arrows) inner.add(a.object);
  const hideArrows = () => { for (const a of arrows) a.object.visible = false; };
  const seeAt = (c: THREE.Vector3, scale: number, yaw: number, pitch = 0) => { inner.position.copy(c).negate(); view.scale.setScalar(scale); view.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')); };
  const LATERAL = Math.PI / 2, MEDIAL = -Math.PI / 2; // the right limb seen from the outside and from the inside

  // ================================================================================================ the anterior cruciate ligament
  if (mode === 'acl') {
    const [bone, lig, skin] = await Promise.all([load('lower-limb', 'bone', /^(Femur|Tibia|Fibula|Patella)$/), load('lower-limb', 'ligament', /^(Anterior cruciate ligament|Posterior cruciate ligament|Medial meniscus|Lateral meniscus|Superficial part of tibial collateral ligament|Fibular collateral ligament)$/), load('lower-limb', 'skin')]);
    const fix = new THREE.Group(), mov = new THREE.Group(); inner.add(fix, mov);
    const by = (ms: Mesh[], re: RegExp) => ms.filter((m) => re.test(m.name));
    for (const m of skin) { m.visible = false; inner.add(m); }
    for (const m of by(bone, /^Femur$/)) fix.add(m);
    for (const m of by(bone, /^(Tibia|Fibula|Patella)$/)) mov.add(m);
    for (const m of by(lig, /meniscus/)) mov.add(m);
    for (const m of by(lig, /(Posterior cruciate|collateral)/)) fix.add(m);
    const acl = by(lig, /^Anterior cruciate/)[0];
    const ap = pts(acl ? [acl] : []);
    const A = ap.length ? axisOf(ap) : { c: V(-0.07, 0.46, 0), a: V(0, 1, 0) };
    const R = range(ap, A.a, A.c);
    const K = A.c.clone();
    const fem = acl ? piece(acl, A.a, A.c, R.lo + (R.hi - R.lo) * 0.62, R.hi) : null; // the femoral end (up)
    const tib = acl ? piece(acl, A.a, A.c, R.lo, R.lo + (R.hi - R.lo) * 0.38) : null;  // the tibial end
    const whole = acl ? piece(acl, A.a, A.c, R.lo - 1, R.hi + 1) : null;
    for (const m of [fem, tib, whole]) if (m) { m.visible = false; }
    if (fem) fix.add(fem); if (tib) mov.add(tib); if (whole) fix.add(whole);
    if (acl) acl.visible = false;
    const tt = pick(await loadLm("lower-limb"), "Tibial tuberosity") ?? V(-0.07, 0.4, 0.05);
    const arcA = new THREE.Group(); inner.add(arcA);
    const arcArrow = (c: THREE.Vector3, r: number, a0: number, len: number, color: number) => {
      const p: THREE.Vector3[] = []; for (let i = 0; i <= 24; i++) { const a = a0 + (len * i) / 24; p.push(V(c.x + r * Math.sin(a), c.y, c.z + r * Math.cos(a))); }
      const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 40, 0.0035, 8, false), mat(color, 0.95, false)); t.renderOrder = 12; arcA.add(t);
      const e = p[24], d = p[24].clone().sub(p[22]).normalize();
      const h = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.022, 14), mat(color, 0.95, false)); h.position.copy(e); h.quaternion.setFromUnitVectors(V(0, 1, 0), d); h.renderOrder = 12; arcA.add(h);
    };
    const MECH: Record<string, { title: string; text: string }> = {
      landing: { title: 'Landing or stopping, no contact', text: 'The usual way: the foot lands near a straight knee while the knee drifts inward (valgus), the tibia turns, and the quadriceps pulls the shin forward; nobody touches the player' },
      pivot: { title: 'Planting and cutting', text: 'The foot is planted and the body turns over it: the femur turns on the fixed tibia and the knee twists, loading the ligament that limits the turn and the forward slide' },
      contact: { title: 'A blow to the outside of the knee', text: 'A tackle from the side pushes the knee inward (valgus). The medial collateral ligament tears first, and the ACL and the medial meniscus may follow (the "unhappy triad" of the classic description)' },
      hyper: { title: 'Hyperextension', text: 'The knee is forced back past straight, for example by a landing on a locked knee or a blow on the front of the shin: the ACL is jammed against the notch of the femur and tears' },
    };
    update = () => {
      clearDyn(); hideArrows(); hideNames(); arcA.children.slice().forEach((c) => { arcA.remove(c); const m = c as Mesh; m.geometry?.dispose(); });
      const mech = MECH[str('mechanism', 'landing')] ? str('mechanism', 'landing') : 'landing', torn = bool('torn', false), more = bool('others', true);
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.09); m.renderOrder = 1; }
      solid(bone, COL.bone, 0.42, 2);
      for (const m of lig) { const nm = m.name; m.visible = more || /cruciate/.test(nm); if (/cruciate/.test(nm)) { m.material = mat(0xfde68a, 1); m.renderOrder = 4; } else if (/meniscus/.test(nm)) { m.material = mat(COL.meniscus, 0.85); m.renderOrder = 3; } else { m.material = mat(COL.lig, 0.9); m.renderOrder = 3; } }
      if (acl) acl.visible = false;
      if (whole) { whole.visible = !torn; whole.material = mat(COL.lig, 1, false); whole.renderOrder = 6; }
      for (const m of [fem, tib]) if (m) { m.visible = torn; m.material = mat(COL.torn, 1, false); m.renderOrder = 6; }
      // the torn state: the tibia has slid forward (the amount is exaggerated)
      mov.position.set(0, 0, torn ? 0.008 * (tNow && tNow > 0 ? 0.5 + 0.5 * Math.sin(tNow * 3) : 1) : 0);
      const q = pz(); const S = { f: 0.06 * q, r: 0.0042 };
      if (mech === 'landing') { arrows[0].set(tt.clone().add(V(0, 0.02, 0.01)), V(0, 0.35, 0.94), S.f, S.r); arrows[1].set(K.clone().add(V(-0.085, 0, 0.04)), V(1, 0, 0), 0.05 * q, S.r); name(tt.clone().add(V(0, 0.05, 0.07)), 'Quadriceps pulls the shin forward'); name(K.clone().add(V(-0.12, 0.04, 0.05)), 'Knee drifts inward (valgus)'); }
      else if (mech === 'pivot') { arcArrow(V(K.x, K.y - 0.05, K.z), 0.07, 0.4 + (tNow && tNow > 0 ? 0.6 * Math.sin(tNow * 3) : 0), 3.2, COL.force); name(K.clone().add(V(0.09, -0.02, 0.06)), 'Femur turns on the planted shin'); }
      else if (mech === 'contact') { arrows[0].set(K.clone().add(V(-0.1, -0.02, 0.0)), V(1, 0, 0), 0.07 * q, 0.006); name(K.clone().add(V(-0.15, 0.03, 0.03)), 'Blow to the outside of the knee'); }
      else { arrows[0].set(K.clone().add(V(0, 0, 0.12)), V(0, 0, -1), 0.09 * q, 0.006); name(K.clone().add(V(0, 0.05, 0.13)), 'Knee forced back past straight'); }
      for (const a of arrows) for (const c of a.object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(mech === 'landing' && a === arrows[1] ? COL.force : mech === 'landing' ? COL.arrow : COL.force);
      name(A.c.clone().add(V(0.05, 0.03, 0.0)), torn ? 'Torn ACL' : 'ACL');
      const r: Readout[] = [];
      r.push({ label: MECH[mech].title, value: MECH[mech].text });
      r.push({ label: 'What the ACL does', value: 'It runs from the inner side of the outer femoral condyle to the front of the tibial plateau. It stops the tibia sliding forward under the femur and limits the knee turning inward' });
      r.push({ label: torn ? 'Torn' : 'Intact', value: torn ? 'The ligament is shown cut in two and the shin has slid forward (the slide is exaggerated; in the Lachman and anterior drawer tests the examiner looks for this extra forward slide and a soft end-feel)' : 'The tibia stays under the femur. Switch on "ACL torn" to see the cut ends and the forward slide', tone: torn ? 'bad' : 'ok' });
      r.push({ label: 'What goes with it', value: 'Look for bone bruises, the menisci and the medial collateral ligament; swelling that comes within hours suggests bleeding into the joint. A pop, a giving way and not being able to carry on are the usual story' });
      r.push({ label: 'Rehabilitation', value: 'After rupture, treatment is by exercise, with or without reconstruction, guided by strength, control and confidence rather than by time alone; landing and cutting training (neuromuscular training) is used to lower the risk' });
      r.push({ label: 'Not shown', value: 'The pull of the muscles, the bone bruise, the swelling; the slide is drawn bigger than in life and the ligament is cut at its middle for clarity' });
      out = r;
      seeAt(K.clone().add(V(0, 0.0, 0.0)), 3.2, LATERAL + 0.55, -0.1);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ hamstring strain
  else if (mode === 'hamstring') {
    const [bone, mus, skin, lm] = await Promise.all([load('lower-limb', 'bone', /^(Hip bone|Femur|Tibia|Fibula)$/), load('lower-limb', 'muscle', /^(Long head of biceps femoris|Short head of biceps femoris|Semitendinosus muscle|Semimembranosus muscle)$/), load('lower-limb', 'skin'), loadLm('lower-limb')]);
    for (const m of [...bone, ...mus, ...skin]) { m.visible = false; inner.add(m); }
    const isch = pick(lm, 'Ischial tuberosity') ?? V(-0.06, 0.88, -0.07);
    const which = (re: RegExp) => mus.filter((m) => re.test(m.name));
    const ID: Record<string, { re: RegExp; col: number; label: string }> = {
      bflh: { re: /^Long head of biceps/, col: COL.muscle, label: 'Biceps femoris, long head' },
      bfsh: { re: /^Short head of biceps/, col: COL.mus2, label: 'Biceps femoris, short head' },
      st: { re: /^Semitendinosus/, col: COL.mus3, label: 'Semitendinosus' },
      sm: { re: /^Semimembranosus/, col: COL.mus4, label: 'Semimembranosus' },
    };
    const geoOf = (id: string) => { const ps = pts(which(ID[id].re)); const A = axisOf(ps); const R = range(ps, A.a, A.c); return { ps, ...A, len: R.hi - R.lo }; };
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const type = str('type', 'sprint') === 'stretch' ? 'stretch' : 'sprint', sel = ID[str('muscle', 'all')] ? str('muscle', 'all') : 'all';
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.08); m.renderOrder = 1; }
      solid(bone, COL.bone, 0.5, 2);
      for (const id of Object.keys(ID)) solid(which(ID[id].re), ID[id].col, sel === 'all' || sel === id ? 0.95 : 0.25, 3);
      const target = type === 'sprint' ? 'bflh' : 'sm';
      const G = geoOf(target);
      const site = type === 'sprint' ? endPoint(G.ps, G.c, G.a, 'hi', G.len * 0.3) : endPoint(G.ps, G.c, G.a, 'hi', 0.035);
      addDot(site, COL.mark, 0.009 * pz());
      dyn.add(ringAt(site, G.a, 0.03 * pz(), COL.mark)); void addDot;
      name(site.clone().add(V(0.09, 0.0, -0.05)), type === 'sprint' ? 'Usual site of a sprinting strain' : 'Usual site of a stretching strain');
      name(isch.clone().add(V(-0.07, 0.0, -0.03)), 'Ischial tuberosity (the upper tendons start here)');
      const pulse = tNow && tNow > 0 ? 0.5 + 0.5 * Math.sin(tNow * 5) : 0.5;
      const top = endPoint(G.ps, G.c, G.a, 'hi', 0.0), bot = endPoint(G.ps, G.c, G.a, 'lo', 0.0);
      arrows[0].set(top.clone().addScaledVector(G.a, 0.005), G.a, 0.03 + 0.08 * pulse, 0.0045); arrows[1].set(bot.clone().addScaledVector(G.a, -0.005), G.a.clone().negate(), 0.03 + 0.08 * pulse, 0.0045);
      for (const a of arrows) for (const c of a.object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(COL.force);
      const r: Readout[] = [];
      r.push({ label: type === 'sprint' ? 'Sprinting strain' : 'Stretching strain', value: type === 'sprint' ? 'In the late swing phase of running the hip is flexed and the knee is straightening, and the hamstrings are lengthening while they slow the leg down. The long head of biceps femoris is the muscle most often hurt, usually near the upper muscle–tendon junction' : 'A slower injury at the extreme of stretch: the hip is flexed far with the knee straight (kicking, dance, splits, slipping). It is often in the upper free tendon of semimembranosus' });
      r.push({ label: 'The four muscles', value: 'Biceps femoris (long head from the ischial tuberosity, short head from the femur), semitendinosus and semimembranosus all start at or near the ischial tuberosity (except the short head) and cross the hip and the knee; the long head, semitendinosus and semimembranosus are the two-joint muscles' });
      r.push({ label: 'On examination', value: 'Pain at the back of the thigh with a sudden onset, tenderness at the site, pain and weakness on resisted knee flexion, and pain on stretching (straight-leg raise); bruising appears later. A strain is graded I to III by how much of the muscle is torn' });
      r.push({ label: 'Rehabilitation', value: 'Load is progressed as pain allows, with eccentric and lengthened-position hamstring exercises (for example the Nordic curl), running mechanics and sprint exposure before a return to sport; earlier strains and weak or short hamstrings are linked to more injury' });
      r.push({ label: 'Not shown', value: 'The tear itself, the tendon inside the muscle, the nerve beside it; the site is worked out from the muscle shape and varies between people' });
      out = r;
      const mid = G.c.clone();
      seeAt(mid.clone().add(V(0, 0.05, 0)), 1.5, Math.PI, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ acromioclavicular sprain
  else if (mode === 'acjoint') {
    const [bone, lig, skin, lm] = await Promise.all([load('upper-limb', 'bone', /^(Clavicle|Scapula|Humerus)$/), load('upper-limb', 'ligament', /^(Acromioclavicular ligament|Conoid ligament|Trapezoid ligament|Coraco-acromial ligament)$/), load('upper-limb', 'skin'), loadLm('upper-limb')]);
    const sca = new THREE.Group(), cla = new THREE.Group(); inner.add(sca, cla);
    for (const m of skin) { m.visible = false; inner.add(m); }
    for (const m of bone) (/^Clavicle$/.test(m.name) ? cla : sca).add(m);
    const L = (re: RegExp) => lig.find((m) => re.test(m.name));
    const acL = L(/^Acromioclavicular/), con = L(/^Conoid/), trp = L(/^Trapezoid/), cac = L(/^Coraco-acromial/);
    if (cac) sca.add(cac);
    const acp = pts(acL ? [acL] : []);
    const A1 = acp.length ? axisOf(acp, V(1, 0, 0)) : { c: V(-0.16, 1.42, -0.03), a: V(1, 0, 0) };
    const split = (m: Mesh | undefined, A: { c: THREE.Vector3; a: THREE.Vector3 }) => { if (!m) return null; const ps = pts([m]); const R = range(ps, A.a, A.c); const mid = (R.lo + R.hi) / 2; return { lo: piece(m, A.a, A.c, R.lo - 1, mid), hi: piece(m, A.a, A.c, mid, R.hi + 1), whole: piece(m, A.a, A.c, R.lo - 1, R.hi + 1) }; };
    const sAC = split(acL, A1);
    const cp = (m?: Mesh) => { const ps = pts(m ? [m] : []); return ps.length ? axisOf(ps, V(0, 1, 0)) : { c: V(-0.13, 1.4, -0.03), a: V(0, 1, 0) }; };
    const sCO = split(con, cp(con)), sTR = split(trp, cp(trp));
    for (const m of [con, trp, acL]) if (m) m.visible = false;
    for (const s of [sAC, sCO, sTR]) if (s) { sca.add(s.lo!); cla.add(s.hi!); sca.add(s.whole!); }
    const J = acp.length ? A1.c : V(-0.15, 1.42, -0.03);
    const GR: Record<string, { text: string; ac: 'sprain' | 'torn'; cc: 'ok' | 'sprain' | 'torn'; up: number; title: string }> = {
      '1': { title: 'Grade I', text: 'The acromioclavicular ligament is sprained (stretched, a few fibres torn); the coracoclavicular ligaments are intact and the clavicle has not moved. Tender and swollen over the joint, X-ray normal', ac: 'sprain', cc: 'ok', up: 0 },
      '2': { title: 'Grade II', text: 'The acromioclavicular ligament is torn and the coracoclavicular ligaments are sprained: the outer end of the clavicle rides a little higher than the acromion, and the joint is more tender and unstable to a push', ac: 'torn', cc: 'sprain', up: 0.004 },
      '3': { title: 'Grade III', text: 'Both the acromioclavicular and the coracoclavicular ligaments are torn: the shoulder blade and arm drop away from the clavicle, so the clavicle looks high (a step at the joint). The clavicle springs back when pressed down (the piano-key sign)', ac: 'torn', cc: 'torn', up: 0.014 },
    };
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const gk = GR[str('grade', '1')] ? str('grade', '1') : '1', g = GR[gk];
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.08); m.renderOrder = 1; }
      solid(bone, COL.bone, 0.9, 2);
      const key = gk === '3' && tNow && tNow > 0 ? 0.006 * Math.max(0, Math.sin(tNow * 4)) : 0;
      cla.position.set(0, g.up - key, 0);
      const style = (s: ReturnType<typeof split>, state: 'ok' | 'sprain' | 'torn') => {
        if (!s) return;
        const col = state === 'ok' ? COL.lig : state === 'sprain' ? COL.sprain : COL.torn;
        s.whole!.visible = state !== 'torn'; s.lo!.visible = s.hi!.visible = state === 'torn';
        for (const m of [s.whole!, s.lo!, s.hi!]) { m.material = mat(col, 1, false); m.renderOrder = 6; }
      };
      style(sAC, g.ac); style(sCO, g.cc); style(sTR, g.cc);
      if (cac) { cac.visible = true; cac.material = mat(COL.lig, 0.6); cac.renderOrder = 3; }
      const cc = pts(con ? [con] : []); const cC = cc.length ? centroid(cc) : J.clone().add(V(0.03, -0.02, 0));
      name(J.clone().add(V(0.0, 0.06, 0.02)), 'Acromioclavicular ligament');
      name(cC.clone().add(V(0.0, 0.0, 0.06)), 'Coracoclavicular ligaments');
      name(J.clone().add(V(0.09, 0.05, 0.0)), 'Clavicle');
      arrows[0].set(J.clone().add(V(0.0, 0.1, 0.01)), V(0, -1, 0), 0.05 * pz(), 0.004);
      for (const c of arrows[0].object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(COL.force);
      const r: Readout[] = [];
      r.push({ label: g.title, value: g.text, tone: gk === '1' ? undefined : 'bad' });
      r.push({ label: 'How it happens', value: 'A fall onto the point of the shoulder with the arm at the side (a cycling fall, rugby, hockey) drives the acromion down and away from the clavicle, which is held by the coracoclavicular ligaments. The blue arrow marks the force' });
      r.push({ label: 'Other grades', value: 'Grades IV to VI (Rockwood) are more severe: the clavicle is pushed backward (IV), very high with the muscle torn off (V) or, rarely, below the coracoid (VI). They need a surgeon\'s opinion, as grade III often does' });
      r.push({ label: 'Rehabilitation', value: 'Grades I and II are usually treated by exercise: a sling for comfort for a short time, then early movement and strengthening of the shoulder blade and rotator cuff muscles; return to contact sport waits for full strength and a pain-free push' });
      r.push({ label: 'Not shown', value: 'The deltoid and trapezius attachments, the joint disc or the bleeding; the clavicle is drawn a little higher than the true step so that it can be seen, and the ligaments are cut at their middle' });
      out = r;
      seeAt(J.clone().add(V(0.02, -0.02, 0)), 4.4, 0, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ Ottawa ankle and knee rules
  else if (mode === 'ottawa') {
    const [bone, skin, lm] = await Promise.all([load('lower-limb', 'bone'), load('lower-limb', 'skin'), loadLm('lower-limb')]);
    for (const m of [...bone, ...skin]) { m.visible = false; inner.add(m); }
    const nm = (re: RegExp) => bone.filter((m) => re.test(m.name));
    const fib = nm(/^Fibula$/), tibia = nm(/^Tibia$/), pat = nm(/^Patella$/), m5 = nm(/^Fifth metatarsal bone$/);
    const fp = pts(fib), tp = pts(tibia);
    const lowF = fp.reduce((b, p) => (p.y < b.y ? p : b), fp[0] ?? V(-0.09, 0.07, -0.05)), lowT = tp.reduce((b, p) => (p.y < b.y ? p : b), tp[0] ?? V(-0.05, 0.08, -0.04));
    const post = (ps: THREE.Vector3[], y0: number, side: 'lat' | 'med') => { const s = ps.filter((p) => p.y > y0 + 0.004 && p.y < y0 + 0.03); if (!s.length) return V(); const zmin = Math.min(...s.map((p) => p.z)); const b = s.filter((p) => p.z < zmin + 0.008); return b.reduce((q, p) => (side === 'lat' ? (p.x < q.x ? p : q) : (p.x > q.x ? p : q)), b[0]); };
    const latMal = post(fp, lowF.y, 'lat'), medMal = post(tp, lowT.y, 'med');
    const m5p = pts(m5); const zmin5 = m5p.length ? Math.min(...m5p.map((p) => p.z)) : 0; const base5 = m5p.length ? m5p.filter((p) => p.z < zmin5 + 0.015).reduce((q, p) => (p.x < q.x ? p : q)) : V(-0.1, 0.03, 0.0);
    const nav = pick(lm, 'Tuberosity of navicular bone') ?? V(-0.03, 0.06, 0.03);
    const headF = fp.length ? fp.reduce((b, p) => (p.y > b.y ? p : b)) : V(-0.1, 0.4, -0.02);
    const zmat = () => { const m = new THREE.MeshStandardMaterial({ color: COL.zone, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }); return m; };
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const rule = str('rule', 'ankle') === 'knee' ? 'knee' : 'ankle', vw = str('view', 'lateral');
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.08); m.renderOrder = 1; }
      solid(bone, COL.bone, 1, 2);
      if (rule === 'ankle' && bool('zone', true)) for (const [p, y0, sg] of ([[latMal, lowF.y, -1], [medMal, lowT.y, 1]] as const).filter((_, i) => (i === 0 ? vw !== 'medial' : vw !== 'lateral'))) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.06, 10), mat(COL.zone, 0.95, false)); t.position.set(p.x + sg * 0.007, y0 + 0.03, p.z); t.renderOrder = 10; dyn.add(t); }
      if (rule === 'knee') for (const m of pat) { m.material = zmat(); m.renderOrder = 3; }
      const r: Readout[] = [];
      let c: THREE.Vector3;
      if (rule === 'ankle') {
        const showL = vw !== 'medial', showM = vw !== 'lateral';
        if (showL) { addDot(latMal.clone().add(V(-0.006, 0, 0)), COL.mark, 0.0065 * pz()); addDot(base5.clone().add(V(-0.005, 0, 0)), COL.mark, 0.0065 * pz()); }
        if (showM) { addDot(medMal.clone().add(V(0.006, 0, 0)), COL.mark, 0.0065 * pz()); addDot(nav.clone().add(V(0.004, 0, 0)), COL.mark, 0.0065 * pz()); }
        if (vw !== 'medial') { name(latMal.clone().add(V(-0.05, 0.02, -0.04)), 'Back edge and tip of the lateral malleolus'); name(base5.clone().add(V(-0.05, 0.02, 0.0)), 'Base of the 5th metatarsal'); }
        if (vw !== 'lateral') { name(medMal.clone().add(V(0.05, 0.02, -0.04)), 'Back edge and tip of the medial malleolus'); name(nav.clone().add(V(0.05, 0.03, 0.0)), 'Navicular'); }
        r.push({ label: 'Ankle rule', value: 'An ankle X-ray is needed only if there is pain near the malleoli and any of: bone tenderness at the back edge or the tip of the lateral or the medial malleolus (the lowest 6 cm, the amber bar); or, for a midfoot pain, bone tenderness at the base of the 5th metatarsal or at the navicular; or the person cannot take four steps, both just after the injury and when examined' });
        r.push({ label: 'How to examine', value: 'Press on the bone (not the ligament beside it) and ask about pain at each red spot; ask the person to take four steps. A "no" to all of them means an X-ray is not needed under the rule' });
        c = latMal.clone().lerp(medMal, 0.5).add(V(0, 0.02, 0.0));
      } else {
        addDot(headF.clone().add(V(-0.006, 0, 0)), COL.mark, 0.0075 * pz());
        name(headF.clone().add(V(-0.06, 0.02, 0)), 'Head of the fibula');
        const pc = centroid(pts(pat)); name(pc.clone().add(V(0, 0.07, 0.06)), 'Patella (isolated tenderness)');
        r.push({ label: 'Knee rule', value: 'A knee X-ray is needed only if there is acute knee injury and any of: age 55 or over; tenderness at the head of the fibula; isolated tenderness of the patella (no other bone tenderness in the knee); not able to bend the knee to 90 degrees; or not able to take four steps both just after the injury and when examined' });
        r.push({ label: 'How to examine', value: 'Press on the patella and on the head of the fibula, ask the person to bend the knee as far as 90 degrees, and watch four steps. Pain in the bones or the inability to do these is what the rule is looking for' });
        c = pc.clone();
      }
      r.push({ label: 'What the rule is for', value: 'The Ottawa rules were made to find the few people who have a fracture among the many with a sprain, so that people who do not need an X-ray are spared one; they are used with clinical judgement, and are not for people with other serious injuries, loss of feeling, or who are intoxicated or cannot cooperate' });
      r.push({ label: 'Not shown', value: 'The ligaments and the soft tissue; the spots are worked out from the atlas bones, so they are approximate, and the amber bar marks the lowest 6 cm of the back edge of the fibula and tibia' });
      out = r;
      seeAt(c, rule === 'ankle' ? 5.2 : 4.0, vw === 'medial' ? MEDIAL : vw === 'lateral' ? LATERAL : 0, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  // ================================================================================================ golfer's and tennis elbow
  else {
    const [bone, mus, skin, nerve, lm] = await Promise.all([load('upper-limb', 'bone', /^(Humerus|Radius|Ulna)$/), load('upper-limb', 'muscle', /^(Superficial head of pronator teres|Flexor carpi radialis|Palmaris longus muscle|Humeral head of flexor carpi ulnaris|Humero-ulnar head of flexor digitorum superficialis|Extensor carpi radialis brevis|Extensor carpi radialis longus|Extensor digitorum|Humeral head of extensor carpi ulnaris)$/), load('upper-limb', 'skin'), load('upper-limb', 'nerve', /^Ulnar nerve$/), loadLm('upper-limb')]);
    for (const m of [...bone, ...mus, ...skin, ...nerve]) { m.visible = false; inner.add(m); }
    const flexors = /(pronator teres|Flexor carpi radialis|Palmaris|flexor carpi ulnaris|flexor digitorum superficialis)/;
    const medE = pick(lm, 'Medial epicondyle of humerus') ?? V(-0.18, 1.11, -0.04), latE = pick(lm, 'Lateral epicondyle of humerus') ?? V(-0.25, 1.11, -0.04);
    const wrist = (() => { const a = pick(lm, 'Radial styloid process'), b = pick(lm, 'Ulnar styloid process'); return a && b ? a.clone().add(b).multiplyScalar(0.5) : V(-0.265, 0.86, 0.015); })();
    update = () => {
      clearDyn(); hideArrows(); hideNames();
      const side = str('side', 'medial') === 'lateral' ? 'lateral' : 'medial', test = str('test', 'none');
      for (const m of skin) { m.visible = bool('skin', true); m.material = mat(COL.skin, 0.08); m.renderOrder = 1; }
      solid(bone, COL.bone, 0.9, 2);
      for (const m of mus) { const isF = flexors.test(m.name); m.visible = true; m.material = mat(isF === (side === 'medial') ? COL.muscle : 0xb9a99a, isF === (side === 'medial') ? 0.9 : 0.25); m.renderOrder = 3; }
      for (const m of nerve) { m.visible = bool('nerve', true) && side === 'medial'; m.material = mat(COL.nerve, 1); m.renderOrder = 5; }
      const E = side === 'medial' ? medE : latE, sgn = side === 'medial' ? 1 : -1;
      addDot(E.clone().add(V(sgn * 0.008, 0, 0)), COL.mark, 0.008 * pz());
      dyn.add(ringAt(E.clone().add(V(0, -0.004, 0)), V(0, 1, 0), 0.028, COL.mark));
      name(E.clone().add(V(sgn * 0.06, 0.03, 0.02)), side === 'medial' ? 'Medial epicondyle: the common flexor origin' : 'Lateral epicondyle: the common extensor origin');
      if (side === 'medial' && bool('nerve', true) && nerve.length) name(E.clone().add(V(0.05, 0.0, -0.06)), 'Ulnar nerve (just behind)');
      if (test === 'resisted') { // resisted wrist flexion (medial) or extension (lateral): the hand pushes, the examiner holds
        const dir = side === 'medial' ? V(0, 0, 1) : V(0, 0, -1);
        arrows[0].set(wrist.clone().addScaledVector(dir, side === 'medial' ? -0.01 : 0.01), dir, 0.07, 0.005); arrows[1].set(wrist.clone().addScaledVector(dir, side === 'medial' ? 0.08 : -0.08), dir.clone().negate(), 0.07, 0.005);
        for (const c of arrows[0].object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(COL.arrow);
        for (const c of arrows[1].object.children) ((c as Mesh).material as THREE.Material & { color: THREE.Color }).color.setHex(COL.force);
        name(wrist.clone().add(V(0.05, 0.0, 0.0)), side === 'medial' ? 'Resisted wrist flexion: pain at the epicondyle' : 'Resisted wrist extension: pain at the epicondyle');
      }
      const r: Readout[] = [];
      if (side === 'medial') {
        r.push({ label: 'Golfer\'s elbow (medial epicondylalgia)', value: 'Pain at the inner elbow where the common flexor tendon (pronator teres, flexor carpi radialis, palmaris longus and flexor carpi ulnaris) starts on the medial epicondyle. It comes from repeated or heavy wrist flexion and forearm pronation, in golf swings, throwing, racquet sports, and manual work' });
        r.push({ label: 'Signs', value: 'Tenderness just below and in front of the medial epicondyle; pain on resisted wrist flexion and pronation; pain on stretching the wrist into extension with the elbow straight. Grip strength may be painful' });
        r.push({ label: 'Not to miss', value: 'The ulnar nerve passes just behind the medial epicondyle: tingling in the ring and little fingers, or weakness of the hand, points to the nerve (the cubital tunnel) and not only to the tendon. Check the neck as well' });
      } else {
        r.push({ label: 'Tennis elbow (lateral epicondylalgia)', value: 'Pain at the outer elbow where the common extensor tendon (extensor carpi radialis brevis above all) starts on the lateral epicondyle. It comes from repeated or heavy gripping with the wrist extended, in racquet sports, painting, computer and tool work' });
        r.push({ label: 'Signs', value: 'Tenderness over or just in front of the lateral epicondyle; pain on resisted wrist extension and on the middle-finger test (Maudsley) and Cozen\'s test; pain on gripping with the elbow straight' });
        r.push({ label: 'Not to miss', value: 'Pain from the neck (C6 and C7) or from the radial nerve in the forearm can seem like tennis elbow, so check the neck and the nerve if the signs do not fit' });
      }
      r.push({ label: 'Rehabilitation', value: 'Load is reduced and then progressed with graded wrist and grip exercises (isometric, then eccentric and heavy slow strength work), with changes to the activity and its technique; the problem is a tendon that does not cope with the load, not an inflamed tendon, and it usually settles over weeks to months' });
      r.push({ label: 'Not shown', value: 'The tendon changes at the origin, the small nerve branches or the bursa; the tendons are shown as the muscles join them' });
      out = r;
      seeAt(E.clone().add(V(0, -0.07, 0)), 2.0, side === 'medial' ? MEDIAL + 0.5 : LATERAL - 0.5, 0);
    };
    move = (t) => { if (t === tNow) return; tNow = t; update(); };
  }

  update();
  return {
    object: root,
    labels,
    setControls(v) { values = { ...values, ...v }; update(); },
    animate(t) { move(t > 0 ? t : undefined); },
    readouts: () => out,
  };
}
