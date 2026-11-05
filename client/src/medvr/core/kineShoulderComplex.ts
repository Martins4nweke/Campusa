// The shoulder complex on real bones (Z-Anatomy clavicle, scapula, humerus): the arm raised in the plane of the
// scapula with the clavicle turning at the sternoclavicular joint, the scapula at the acromioclavicular joint and the
// humerus at the glenohumeral joint. The landmarks (joint ends of the clavicle, angles of the scapula, root of the
// spine, greater tuberosity) were taken from the bones (tools/medvr/za_stage54.py).
// The rhythm (how much of the elevation is glenohumeral and how much scapular) and the share of the scapula's turn
// taken at each clavicular joint are teaching values after Inman et al. (1944) and Ludewig et al. (2009); the space
// between the greater tuberosity and the acromion is measured on these bones as they move.
// The thorax is not shown (no ribs in this model).

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, LOST, V, V3, liveArrow, loadJoint, seeThrough, sm, tag } from './kineJointParts';
import { nameTag } from './kineMarks';

export type ComplexFocus = 'rhythm' | 'clavicle' | 'impingement' | 'couple';

const rot = (axis: THREE.Vector3, a: number) => new THREE.Matrix4().makeRotationAxis(axis, a);
const about = (p: THREE.Vector3, axis: THREE.Vector3, a: number) =>
  new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(rot(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
/** Flip an axis so that a small positive turn moves the point the wanted way. */
function signed(axis: THREE.Vector3, point: THREE.Vector3, pivot: THREE.Vector3, want: THREE.Vector3) {
  const a = axis.clone().normalize();
  const moved = point.clone().applyMatrix4(about(pivot, a, 0.05)).sub(point);
  return moved.dot(want) >= 0 ? a : a.multiplyScalar(-1);
}

/** Scapular upward rotation (degrees) for an arm elevation: little in the first 30 degrees, then 2 degrees of
 *  glenohumeral movement for every 1.3 or so of scapular rotation (about 2:1 overall by full elevation). */
const stNormal = (th: number) => (th < 30 ? th * 0.1 : 3 + (th - 30) * 0.4);

export async function buildShoulderComplex(base: string, preset: PlayValues = {}): Promise<BuiltAsset> {
  const [{ parts, info }, cx] = await Promise.all([
    loadJoint(base, 'shoulder'),
    fetch(`${base}/shoulder-complex.json`).then((r) => {
      if (!r.ok) throw new Error('Missing shoulder-complex.json');
      return r.json();
    }),
  ]);
  const root = new THREE.Group();
  const clavG = new THREE.Group(), scapG = new THREE.Group(), humG = new THREE.Group();
  for (const g of [clavG, scapG, humG]) {
    g.matrixAutoUpdate = false;
    root.add(g);
  }
  const scapMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (name === 'clavicle') clavG.add(m);
    else if (name === 'scapula') {
      scapG.add(m);
      scapMeshes.push(m);
    } else humG.add(m);
  }

  const up = V(0, 1, 0);
  const sc = V3(cx.sc_joint), ac = V3(cx.ac_joint);
  const inf = V3(cx.inferior_angle), rootSp = V3(cx.root_of_spine), acro = V3(cx.acromion_centre);
  const gt = V3(cx.greater_tuberosity);
  const acroPts: THREE.Vector3[] = (info.acromion_points ?? []).map((p: number[]) => V3(p));
  const n = V3(info.glenoid_normal).normalize();
  const shaft = V3(info.elbow_centre).multiplyScalar(-1).normalize();
  const elbow = V3(info.elbow_centre);
  const abd = up.clone().cross(n).normalize(); // glenohumeral abduction in the plane of the scapula (as in kineJoint)
  const clavAxis = ac.clone().sub(sc).normalize();

  // axes, each signed by the movement it should produce
  const elevAx = signed(clavAxis.clone().cross(up), ac, sc, up);
  const retrAx = signed(up, ac, sc, V(0, 0, -1));
  const postRotAx = signed(clavAxis, sc.clone().add(V(0, 0.01, 0)), sc, V(0, 0, -1));
  const planeN = rootSp.clone().sub(inf).cross(acro.clone().sub(inf)).normalize();
  const urAx = signed(planeN, inf, ac, V(-1, 0, 0));
  const ptAx = signed(ac.clone().sub(rootSp), inf, ac, V(0, 0, 1));
  const wingAx = signed(up, rootSp, ac, V(0, 0, -1));

  // overlays
  const tags = {
    sc: tag('#0f766e'), ac: tag('#0f766e'), gt: tag(LOST), axis: tag('#7c3aed', 'measure', 'Axis of upward rotation (purple dot)'), note: tag('#475569'),
  };
  const arrows = {
    upper: liveArrow('upper-trap', '#dc2626', 0.05), lower: liveArrow('lower-trap', '#dc2626', 0.05), serr: liveArrow('serratus', '#dc2626', 0.05),
    serrLost: liveArrow('serratus-lost', '#dc2626', 0.05, true), elev: liveArrow('clav-elev', '#16a34a', 0.03),
  };
  const axisDot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 14, 10), new THREE.MeshBasicMaterial({ color: '#7c3aed', depthTest: false, transparent: true }));
  axisDot.renderOrder = 12;
  const gtDot = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 14, 10), new THREE.MeshBasicMaterial({ color: LOST, depthTest: false, transparent: true }));
  gtDot.renderOrder = 12;
  root.add(axisDot, gtDot);
  for (const t of Object.values(tags)) root.add(t.object);
  for (const a of Object.values(arrows)) root.add(a.object);
  // stage 58d: the bones and landmarks named on the model; they move with their bones
  const nm = { clav: nameTag(), scap: nameTag(), hum: nameTag(), acro: nameTag(), inf: nameTag() };
  clavG.add(nm.clav.object);
  scapG.add(nm.scap.object, nm.acro.object, nm.inf.object);
  humG.add(nm.hum.object);
  nm.clav.set(sc.clone().lerp(ac, 0.45).add(V(0, 0.008, 0)), 'Clavicle');
  nm.scap.set(rootSp.clone().lerp(inf, 0.45).add(V(-0.02, 0, 0)), 'Scapula');
  nm.acro.set(acro.clone().add(V(0, 0.006, 0)), 'Acromion');
  nm.inf.set(inf.clone(), 'Inferior angle of the scapula (serratus anterior pulls it round)');
  nm.hum.set(elbow.clone().multiplyScalar(0.4), 'Humerus');
  const cuff = nameTag('#64748b');
  humG.add(cuff.object);
  cuff.set(V(0, 0.026, -0.012), 'Rotator cuff: wraps the humeral head (not drawn)');
  (nm as Record<string, ReturnType<typeof nameTag>>).cuff = cuff;
  const labels = [...Object.values(tags).map((t) => t.object), ...Object.values(arrows).map((a) => a.object), ...Object.values(nm).map((t) => t.object)];

  let values: PlayValues = { elev: 90, rhythm: 'normal', er: true, focus: 'rhythm', inflamed: false, through: false, ...preset };
  let out: Readout[] = [];
  let animTh: number | undefined;

  function pose(target: number) {
    const rhythm = String(values.rhythm || 'normal');
    const erOn = values.er !== false;
    let st = stNormal(target), gh = target - st, shrug = 0, wing = 0, pt = 0.15 * target;
    let note = '';
    if (rhythm === 'fixed') {
      st = 0;
      gh = Math.min(target, 120);
      pt = 0;
      note = gh < target ? 'The scapula cannot turn: the arm stops at about 120°' : '';
    } else if (rhythm === 'frozen') {
      gh = Math.min(target * 0.6, 60);
      st = Math.min(target - gh, 75);
      shrug = 12 * sm(30, 90, target);
      note = 'Glenohumeral movement limited: the scapula and clavicle do more (shoulder hitching)';
    } else if (rhythm === 'serratus') {
      st = stNormal(target) * 0.5;
      gh = Math.min(target - st, 120);
      pt = -0.05 * target;
      wing = 12 * sm(20, 90, target);
      note = 'Weak serratus anterior: less upward rotation, the scapula wings and tips forwards';
    }
    // the clavicle's share of the scapula's upward rotation, after Inman: elevation at the sternoclavicular joint,
    // posterior rotation about its long axis, a little retraction
    const elev = 0.45 * st + shrug;
    const postRot = 0.6 * st;
    const retr = 0.25 * st;
    const er = erOn ? 0.3 * gh : 0;
    const mClav = about(sc, retrAx, retr * D2R).multiply(about(sc, elevAx, elev * D2R)).multiply(about(sc, postRotAx, postRot * D2R));
    const acNow = ac.clone().applyMatrix4(mClav);
    const rTarget = rot(urAx, st * D2R).multiply(rot(ptAx, pt * D2R)).multiply(rot(wingAx, wing * D2R));
    const mScap = new THREE.Matrix4().makeTranslation(acNow.x, acNow.y, acNow.z).multiply(rTarget).multiply(new THREE.Matrix4().makeTranslation(-ac.x, -ac.y, -ac.z));
    const rGh = rot(abd, gh * D2R).multiply(rot(shaft, -er * D2R));
    const mHum = mScap.clone().multiply(rGh);
    clavG.matrix.copy(mClav);
    scapG.matrix.copy(mScap);
    humG.matrix.copy(mHum);
    for (const g of [clavG, scapG, humG]) g.matrixWorldNeedsUpdate = true;
    seeThrough(scapMeshes, values.through === true, 0.4);

    // measured on the bones
    const shaftW = elbow.clone().applyMatrix4(mHum).sub(V().applyMatrix4(mHum)).normalize();
    const armElev = Math.acos(Math.max(-1, Math.min(1, shaftW.dot(V(0, -1, 0))))) / D2R;
    const gtLocal = gt.clone().applyMatrix4(rGh); // in the scapula's frame
    const gap = acroPts.length ? Math.min(...acroPts.map((p) => p.distanceTo(gtLocal))) : Infinity;
    const acTurn = (() => {
      const rel = new THREE.Matrix4().extractRotation(mClav).invert().multiply(rTarget);
      const q = new THREE.Quaternion().setFromRotationMatrix(rel);
      return (2 * Math.acos(Math.min(1, Math.abs(q.w)))) / D2R;
    })();
    const W = (p: THREE.Vector3, m: THREE.Matrix4) => p.clone().applyMatrix4(m);
    const focus = String(values.focus || 'rhythm');
    const hidden = values.hideAnswer === true;
    const show = (f: ComplexFocus | ComplexFocus[]) => !hidden && (Array.isArray(f) ? f.includes(focus as ComplexFocus) : f === focus);
    const TENDON = 6; // mm: supraspinatus tendon and bursa (teaching value)
    const squeezed = gap * 1000 < TENDON + 1.5;

    tags.sc.set(sc.clone(), `Sternoclavicular joint: elevation ${Math.round(elev)}°`, show(['clavicle', 'rhythm']));
    tags.ac.set(W(ac, mClav), `Acromioclavicular joint: ${Math.round(acTurn)}°`, show('clavicle'));
    arrows.elev.set(W(ac, mClav).add(V(0, 0.01, 0)), V(0, 1, 0), 'Lateral end of the clavicle rises', show('clavicle') && elev > 3);
    gtDot.position.copy(W(gt, mHum));
    gtDot.visible = show('impingement');
    tags.gt.set(gtDot.position, `Greater tuberosity to acromion: ${(gap * 1000).toFixed(1)} mm${squeezed ? ' (squeezed)' : ''}`, show('impingement'));
    // the axis of upward rotation moves from near the root of the spine towards the acromioclavicular joint
    const k = sm(30, 150, target);
    axisDot.position.copy(W(rootSp.clone().lerp(ac, k), mScap));
    axisDot.visible = show(['couple', 'rhythm']);
    tags.axis.set(axisDot.position, 'Axis of upward rotation of the scapula (moves towards the AC joint)', show(['couple', 'rhythm']));
    const effort = 0.3 + 0.7 * sm(0, 120, target);
    const weak = rhythm === 'serratus';
    arrows.upper.set(W(acro, mScap), V(0.6, 1, 0), `Upper trapezius ${Math.round(effort * 100)}%`, show('couple'));
    arrows.lower.set(W(rootSp, mScap), V(0.35, -1, 0), `Lower trapezius ${Math.round(effort * 100)}%`, show('couple'));
    arrows.serr.set(W(inf, mScap), V(-1, 0.15, 0.5), `Serratus anterior ${Math.round(effort * 100)}%`, show('couple') && !weak);
    arrows.serrLost.set(W(inf, mScap), V(-1, 0.15, 0.5), 'Serratus anterior weak', show('couple') && weak);
    tags.note.set(W(inf, mScap).add(V(0, -0.02, 0)), note, !hidden && Boolean(note));

    const r: Readout[] = [];
    r.push({ label: 'Arm elevation (plane of the scapula), measured', value: `${Math.round(armElev)}°`, tone: rhythm !== 'normal' && armElev < target - 3 ? 'warn' : undefined });
    r.push({ label: 'Glenohumeral', value: `${Math.round(gh)}°` });
    r.push({ label: 'Scapular upward rotation', value: `${Math.round(st)}°` });
    if (st > 2) r.push({ label: 'Glenohumeral : scapular', value: `${(gh / st).toFixed(1)} : 1` });
    if (focus === 'clavicle' || focus === 'rhythm') {
      r.push({ label: 'Clavicle elevation (sternoclavicular)', value: `${Math.round(elev)}°` });
      r.push({ label: 'Clavicle retraction (sternoclavicular)', value: `${Math.round(retr)}°` });
      r.push({ label: 'Clavicle posterior rotation (about its long axis)', value: `${Math.round(postRot)}°` });
      r.push({ label: 'Turn at the acromioclavicular joint', value: `${Math.round(acTurn)}°` });
    }
    r.push({ label: 'Scapular tilt', value: pt >= 0 ? `${Math.round(pt)}° posterior` : `${Math.round(-pt)}° anterior`, tone: pt < 0 ? 'warn' : undefined });
    if (wing > 1) r.push({ label: 'Scapular winging (internal rotation)', value: `${Math.round(wing)}°`, tone: 'warn' });
    r.push({ label: 'Humeral external rotation', value: erOn ? `${Math.round(er)}°` : 'None', tone: erOn ? undefined : 'warn' });
    if (focus === 'impingement') {
      r.push({ label: 'Greater tuberosity to acromion (measured)', value: `${(gap * 1000).toFixed(1)} mm`, tone: squeezed ? 'bad' : gap * 1000 < TENDON + 4 ? 'warn' : 'ok' });
      r.push({ label: 'Room left for the tendon and bursa (about 6 mm thick)', value: `${Math.max(0, gap * 1000 - TENDON).toFixed(1)} mm`, tone: squeezed ? 'bad' : undefined });
      if (values.inflamed === true) r.push({ label: 'Pain', value: squeezed ? 'Yes: inside the painful arc' : 'No', tone: squeezed ? 'bad' : 'ok' });
      // the arc on these bones: where the gap is under the threshold, for this rhythm and rotation
      const arc: [number, number][] = [];
      let first = -1, last = -1;
      for (let a = 0; a <= 170; a += 5) {
        const s2 = rhythm === 'fixed' ? 0 : stNormal(a) * (rhythm === 'serratus' ? 0.5 : 1);
        const g2 = rhythm === 'fixed' ? Math.min(a, 120) : rhythm === 'frozen' ? Math.min(a * 0.6, 60) : Math.min(a - s2, 120);
        const p = gt.clone().applyMatrix4(rot(abd, g2 * D2R).multiply(rot(shaft, -(erOn ? 0.3 * g2 : 0) * D2R)));
        const d = acroPts.length ? Math.min(...acroPts.map((q) => q.distanceTo(p))) * 1000 : 99;
        arc.push([a, Math.round(d * 10) / 10]);
        if (d < TENDON + 1.5) {
          if (first < 0) first = a;
          last = a;
        }
      }
      r.push({ label: 'Tendon squeezed on these bones between', value: first < 0 ? 'Never (enough room throughout)' : `${first}° and ${last}° of arm elevation`, tone: first < 0 ? 'ok' : 'warn' });
      r.push({ label: 'Usually quoted painful arc', value: 'About 60° to 120°' });
      r.push({
        label: 'Greater tuberosity to acromion against arm elevation', value: '',
        curve: { title: 'Greater tuberosity to acromion against arm elevation', x: 'Arm elevation (°)', y: 'Gap (mm)', xMin: 0, xMax: 170, yMax: 35, series: [{ label: 'Gap', color: '#0f766e', points: arc }, { label: 'Tendon', color: '#dc2626', points: [[0, TENDON], [170, TENDON]], dashed: true }], at: [Math.round(target), Math.round(gap * 10000) / 10] },
      });
    }
    if (focus === 'couple') {
      r.push({ label: 'Force couple for upward rotation', value: weak ? 'Upper and lower trapezius only: serratus anterior weak' : 'Upper trapezius, lower trapezius and serratus anterior' });
      r.push({ label: 'Axis of upward rotation', value: target < 60 ? 'Near the root of the spine' : target < 120 ? 'Moving towards the acromioclavicular joint' : 'Near the acromioclavicular joint' });
    }
    if (note) r.push({ label: 'Note', value: note, tone: 'warn' });
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      animTh = undefined;
      pose(Number(values.elev) || 0);
    },
    animate(t) {
      if (t <= 0) {
        animTh = undefined;
        return pose(Number(values.elev) || 0);
      }
      animTh = (sm(0, 3, t % 6) * (1 - sm(3.5, 6, t % 6))) * 170;
      pose(animTh);
    },
    readouts: () => out,
  };
}
