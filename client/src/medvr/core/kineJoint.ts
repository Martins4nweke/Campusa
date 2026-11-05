// Real-bone joints for the convex-concave rule, roll, slide and spin: the shoulder, the hip and the knee.
// The bones are Z-Anatomy meshes (CC BY-SA 4.0), cut to the joint ends; the articular surfaces were fitted to
// the real bone shapes offline (tools/medvr/za_joints.py): spheres for the humeral and femoral heads, the
// socket's direction from the glenoid and acetabular surface points, circles for the posterior femoral
// condyles (the flexion facets) and the edges of the tibial plateaus. Every number on screen is measured on
// these bones as they move; the movement rules are cited in the concept pack.
//
// Ball joints (shoulder, hip): the moving bone turns about the centre of its head. The turn is split into
//   spin            the part about the line from the head centre to the socket (one contact point, turning)
//   roll and slide  the rest: the head would roll a distance R x angle; with a normal slide the same distance
//                   is taken back in the opposite direction, so the head stays centred in the socket.
// "Slide lost" leaves only the roll: the head climbs out of the centre of the socket.
// Knee: flexion about the axis through the centres of the two posterior condyles, with the lateral femoral
// condyle moving back on the tibia (about 15 mm by 120 degrees) while the medial contact stays nearly in place
// (Freeman and Pinskerova 2005). The difference turns the tibia inwards as the knee bends. Either bone can move.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { AXIS, D2R, FIXED, LOST, MOVING, ROLL, SLIDE, Trail, V, V3, cap, deg, dirWord, dot, line, liveArrow, loadJoint, mm, seeThrough, setLine, short, sm, spinRing, tag, type JointKey } from './kineJointParts';
import { LigamentSet, loadLigaments, type LigamentFile } from './kineLigaments';
import { buildKnee } from './kineKnee';
import { nameTag } from './kineMarks';

export type { JointKey } from './kineJointParts';
export interface JointParams {
  base: string; // folder of the joint files, e.g. /medvr/joints/v1
  joint: JointKey;
  /** Fixed settings for a concept (e.g. which knee test), merged under the control values. */
  preset?: PlayValues;
}

// ---------- ball joints: shoulder and hip ----------

interface BallMotion {
  label: string;
  axis: THREE.Vector3; // unit; a positive angle is the first named movement (abduction, flexion, internal rotation)
  pos: string;
  neg: string;
}

/** Ligaments drawn at the ball joints (key in the ligament file: name on screen). */
export const BALL_LIGS: Record<'shoulder' | 'hip', Record<string, string>> = {
  shoulder: {
    capsule: 'Capsule',
    sghl: 'Superior glenohumeral ligament',
    mghl: 'Middle glenohumeral ligament',
    ighl: 'Inferior glenohumeral ligament',
    chl: 'Coracohumeral ligament',
  },
  hip: {
    capsule: 'Capsule',
    'iliofemoral-t': 'Iliofemoral ligament (upper band)',
    'iliofemoral-d': 'Iliofemoral ligament (lower band)',
    pubofemoral: 'Pubofemoral ligament',
    ischiofemoral: 'Ischiofemoral ligament',
  },
};

/** Combined positions (packed positions): movements applied in order, each about the bone's own axis. */
export const BALL_COMBOS: Record<'shoulder' | 'hip', Record<string, { label: string; parts: [string, number][] }>> = {
  shoulder: {
    loose: { label: 'Loose-packed: about 55° of abduction in the plane of the scapula, neutral rotation', parts: [['abduction', 55]] },
    close: { label: 'Close-packed: abduction with full external rotation', parts: [['abduction', 90], ['rotation', -90]] },
    // posterior capsule stretches (shoulder management)
    sleeper: { label: 'Sleeper stretch: 90° of flexion, then internal rotation', parts: [['flexion', 90], ['rotation', 50]] },
    crossbody: { label: 'Cross-body stretch: 90° of flexion, then horizontal adduction', parts: [['horizontal', 45], ['flexion', 90]] },
    ir90: { label: 'Internal rotation with the arm abducted to 90°', parts: [['abduction', 90], ['rotation', 60]] },
  },
  hip: {
    loose: { label: 'Loose-packed: about 30° of flexion, 30° of abduction, slight external rotation', parts: [['flexion', 30], ['abduction', 30], ['rotation', -10]] },
    close: { label: 'Close-packed: full extension with slight abduction and internal rotation', parts: [['flexion', -15], ['abduction', 10], ['rotation', 15]] },
  },
};

export function buildBall(joint: 'shoulder' | 'hip', parts: Map<string, THREE.Mesh>, info: Record<string, any>, ligs?: LigamentFile): BuiltAsset {
  const root = new THREE.Group();
  const R: number = info.head_radius;
  const n = V3(joint === 'shoulder' ? info.glenoid_normal : info.socket_axis).normalize(); // head centre -> socket
  const up = V(0, 1, 0);
  const fixedGroup = new THREE.Group();
  const mover = new THREE.Group(); // pivot: centre of the head (the origin)
  root.add(fixedGroup, mover);
  const movingNames = joint === 'shoulder' ? ['humerus'] : ['femur'];
  const fixedMeshes: THREE.Mesh[] = [];
  for (const [name, m] of parts) {
    if (movingNames.includes(name)) mover.add(m);
    else {
      fixedGroup.add(m);
      if (name === 'scapula' || name === 'hip-bone') fixedMeshes.push(m);
    }
  }

  let motions: Record<string, BallMotion>;
  if (joint === 'shoulder') {
    const shaft = V3(info.elbow_centre).multiplyScalar(-1).normalize(); // elbow -> head: up the humerus
    const abd = up.clone().cross(n).normalize(); // perpendicular to the plane of the scapula
    const flex = n.clone().setY(0).normalize().multiplyScalar(-1); // horizontal, in the plane of the scapula
    motions = {
      abduction: { label: 'Abduction (plane of the scapula)', axis: abd, pos: 'abduction', neg: 'adduction' },
      flexion: { label: 'Flexion and extension', axis: flex, pos: 'flexion', neg: 'extension' },
      rotation: { label: 'Internal and external rotation', axis: shaft, pos: 'internal rotation', neg: 'external rotation' },
      // about the vertical: with the arm forwards, a positive turn carries the elbow across the body (towards medial)
      horizontal: {
        label: 'Horizontal adduction and abduction',
        axis: V3(info.elbow_centre).applyAxisAngle(up, 0.1).x > V3(info.elbow_centre).x ? up.clone() : up.clone().multiplyScalar(-1),
        pos: 'horizontal adduction', neg: 'horizontal abduction',
      },
    };
  } else {
    const mech = V3(info.mechanical_axis).normalize();
    motions = {
      flexion: { label: 'Flexion and extension', axis: V(-1, 0, 0), pos: 'flexion', neg: 'extension' },
      abduction: { label: 'Abduction and adduction', axis: V(0, 0, -1), pos: 'abduction', neg: 'adduction' },
      rotation: { label: 'Internal and external rotation', axis: mech, pos: 'internal rotation', neg: 'external rotation' },
    };
  }

  // a faint copy of the moving bone: where a movement would end in a normal joint (capsular patterns)
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.16, depthWrite: false });
  const ghost = new THREE.Group();
  for (const m of mover.children as THREE.Mesh[]) {
    const g = new THREE.Mesh(m.geometry, ghostMat);
    g.position.copy(m.position);
    g.quaternion.copy(m.quaternion);
    g.scale.copy(m.scale);
    ghost.add(g);
  }
  ghost.visible = false;
  root.add(ghost);
  const ligSet = ligs ? new LigamentSet(ligs, BALL_LIGS[joint], { fixed: fixedGroup, moving: mover, femur: mover }) : undefined;
  if (ligSet) root.add(ligSet.group);
  // the capsule is named too (stage 58d), so "capsule" in the notes can be found
  const ligTags = Object.keys(BALL_LIGS[joint]).map((k) => ({ key: k, t: tag('#475569', 'name') }));
  for (const lt of ligTags) root.add(lt.t.object);

  // the parts drawn on top
  const fit = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshBasicMaterial({ color: 0x14b8a6, wireframe: true, transparent: true, opacity: 0.35, depthTest: false }));
  fit.renderOrder = 9;
  mover.add(fit);
  const movingDot = dot(MOVING);
  const movingTrail = new Trail(MOVING);
  mover.add(movingDot, movingTrail.mesh);
  const fixedDot = dot(FIXED, 0.0019);
  const fixedTrail = new Trail(FIXED);
  fixedGroup.add(fixedDot, fixedTrail.mesh);
  const axisLine = line(AXIS);
  const contactLine = line('#94a3b8', 0.7);
  const ring = spinRing(AXIS);
  root.add(axisLine, contactLine, ring);
  const rollA = liveArrow('roll', ROLL, 0.024);
  const slideA = liveArrow('slide', SLIDE, 0.024);
  const lostA = liveArrow('lost', LOST, 0.024, true);
  const axisTag = tag(AXIS, 'measure', 'Axis of the movement (purple line)');
  const spinTag = tag(AXIS);
  const warnTag = tag(LOST);
  root.add(rollA.object, slideA.object, lostA.object, axisTag.object, spinTag.object, warnTag.object);

  // shoulder: the underside of the acromion, for the space above the head
  const acro: THREE.Vector3[] = (info.acromion_points ?? []).map((p: number[]) => V3(p));
  const gapAt = (c: THREE.Vector3) => (acro.length ? Math.min(...acro.map((p) => p.distanceTo(c))) - R : Infinity);
  const glenUp = joint === 'shoulder' ? V3(info.glenoid_up).normalize() : up;
  // glide directions in the treatment plane (perpendicular to the line into the socket)
  const glideDir = (d: string) => {
    const flat = (v: THREE.Vector3) => v.clone().sub(n.clone().multiplyScalar(v.dot(n))).normalize();
    const inferior = flat(glenUp.clone().multiplyScalar(-1));
    const anterior = flat(V(0, 0, 1));
    return d === 'anterior' ? anterior : d === 'posterior' ? anterior.multiplyScalar(-1) : d === 'superior' ? inferior.multiplyScalar(-1) : inferior;
  };
  const contactFixed0 = () => n.clone().multiplyScalar(R);
  const glideA = liveArrow('glide', '#ea580c', 0.024);
  root.add(glideA.object);
  // stage 58c/d: the bones and the two joint surfaces named on the model (the convex head moves on the concave socket)
  const shoulder = joint === 'shoulder';
  const nShaft = nameTag(), nHead = nameTag('#0d9488'), nSocket = nameTag('#0d9488'), nBone = nameTag(), nAcro = nameTag();
  mover.add(nShaft.object, nHead.object);
  fixedGroup.add(nSocket.object, nBone.object, nAcro.object);
  const acroMid = (info.acromion_points ?? []).reduce((a: THREE.Vector3, p: number[]) => a.add(V3(p)), V()).multiplyScalar(1 / Math.max(1, (info.acromion_points ?? []).length));
  nShaft.set(V3(shoulder ? info.elbow_centre : info.knee_centre).multiplyScalar(0.3), shoulder ? 'Humerus' : 'Femur');
  nHead.set(n.clone().multiplyScalar(-R * 0.85).add(V(0, R * 0.4, 0)), shoulder ? 'Humeral head (convex: it moves)' : 'Femoral head (convex: it moves)');
  nSocket.set(n.clone().multiplyScalar(R * 1.15), shoulder ? 'Glenoid fossa of the scapula (concave socket)' : 'Acetabulum (concave socket)');
  nBone.set(n.clone().multiplyScalar(shoulder ? 0.045 : 0.05).add(V(0, shoulder ? -0.03 : 0.03, 0)), shoulder ? 'Scapula' : 'Hip bone (pelvis)');
  nAcro.set(acroMid, 'Acromion', shoulder && (info.acromion_points ?? []).length > 0);
  const nCap = nameTag('#94a3b8');
  fixedGroup.add(nCap.object);
  const labels = [rollA.object, slideA.object, lostA.object, axisTag.object, spinTag.object, warnTag.object, glideA.object, ...ligTags.map((l) => l.t.object), nShaft.object, nHead.object, nSocket.object, nBone.object, nAcro.object, nCap.object];
  const rimTowards = (dir: THREE.Vector3) => {
    if (joint !== 'shoulder') return R * (info.socket_cover_deg ?? 90) * D2R; // arc from the socket centre to the rim
    const f = n.clone().cross(glenUp).normalize();
    const s = dir.dot(glenUp), a = dir.dot(f);
    const reach = (s >= 0 ? info.glenoid_superior_mm : info.glenoid_inferior_mm) * Math.abs(s) + (a >= 0 ? info.glenoid_anterior_mm : info.glenoid_posterior_mm) * Math.abs(a);
    return reach / 1000;
  };

  let values: PlayValues = { motion: 'abduction', angle: 0, slide: true, through: true, fit: false };
  let shownAngle = 0; // the angle on screen (the slider, or the moving value while playing)
  let out: Readout[] = [];
  let pathology = false;

  const q = new THREE.Quaternion();
  const qk = new THREE.Quaternion();
  /** The back and lower parts of the capsule on their own (shoulder management), when asked for. */
  const capRows = (): Readout[] => {
    if (values.capSides !== true || !ligSet) return [];
    // sectors of the capsule round the face of the socket: each fibre's middle, seen along the line into the socket
    const down = glideDir('inferior'), back = glideDir('posterior');
    const sector = (dir: THREE.Vector3) => (mid: THREE.Vector3) => {
      const m = mid.clone().sub(n.clone().multiplyScalar(mid.dot(n))).normalize();
      return m.dot(dir) > Math.cos(55 * D2R);
    };
    const rows: Readout[] = [];
    for (const [dir, label] of [[back, 'Posterior capsule'], [down, 'Inferior capsule']] as const) {
      const st = ligSet.statsWhere('capsule', sector(dir));
      if (st) rows.push({ label, value: `average fibre ${st.mean >= 0 ? '+' : '−'}${Math.abs(st.mean).toFixed(1)} mm (${st.n} fibres)`, tone: st.mean >= 4 ? 'bad' : st.mean >= 1.5 ? 'warn' : undefined });
    }
    return rows;
  };
  const qc = new THREE.Quaternion();
  function pose(angleDeg: number) {
    shownAngle = angleDeg;
    const mo = motions[String(values.motion)] ?? Object.values(motions)[0];
    const combo = values.combo ? BALL_COMBOS[joint][String(values.combo)] : undefined;
    const blend = Math.min(1, Math.max(0, Number(values.blend ?? 100) / 100));
    let u = mo.axis;
    let th = angleDeg * D2R;
    if (combo) {
      // the combined turn, then expressed as one turn about one axis (so roll, slide and spin still apply)
      qc.identity();
      // blendLast: the earlier movements are made in full and only the last one follows the slider (e.g. rotation at 90°)
      const part = (i: number) => (values.blendLast === true && i < combo.parts.length - 1 ? 1 : blend);
      combo.parts.forEach(([k, a], i) => qc.multiply(qk.setFromAxisAngle(motions[k].axis, a * part(i) * D2R)));
      if (qc.w < 0) qc.set(-qc.x, -qc.y, -qc.z, -qc.w);
      th = 2 * Math.acos(Math.min(1, qc.w));
      const sn = Math.sin(th / 2);
      u = sn > 1e-6 ? V(qc.x / sn, qc.y / sn, qc.z / sn) : mo.axis;
      angleDeg = th / D2R;
    }
    q.setFromAxisAngle(u, th);
    const spinPart = u.dot(n); // share of the turn that is spin
    const cross = u.clone().cross(n); // |cross| = share that is roll and slide
    const swing = Math.abs(th) * cross.length();
    const slideV = cross.clone().multiplyScalar(R * th); // movement of the head surface over the socket
    const rollV = slideV.clone().multiplyScalar(-1); // where the head would go if it only rolled
    const lost = values.slide === false || pathology;
    // with the slide lost, the head climbs out of the centre of the socket (stopped by the acromion at the shoulder)
    let t = V();
    let blocked = false;
    if (lost && rollV.lengthSq() > 0) {
      t = rollV.clone();
      if (joint === 'shoulder' && acro.length && gapAt(t) < 0) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 14; i++) {
          const k = (lo + hi) / 2;
          if (gapAt(rollV.clone().multiplyScalar(k)) < 0) hi = k;
          else lo = k;
        }
        t = rollV.clone().multiplyScalar(lo);
        blocked = true;
      }
      if (joint === 'hip' && t.length() > 0.008) {
        t.setLength(0.008); // drawn shortened: the socket and labrum would stop it; the number below is the full roll
        blocked = true;
      }
    }
    // an accessory glide (joint mobilisation): the head moved parallel to the socket's surface (the treatment plane)
    const glideMm = Number(values.glideMm || 0);
    const glideV = glideMm > 0 ? glideDir(String(values.glideDir || 'inferior')).multiplyScalar(glideMm / 1000) : V();
    t.add(glideV);
    mover.quaternion.copy(q);
    mover.position.copy(t);
    glideA.set(contactFixed0().add(glideV), glideV, `Glide ${String(values.glideDir || 'inferior')}: ${glideMm.toFixed(1)} mm`, glideMm > 0.05 && values.hideAnswer !== true);

    // contact: on the socket (fixed bone) and on the head (moving bone)
    const contactFixed = t.clone().add(n.clone().multiplyScalar(R));
    fixedDot.position.copy(contactFixed);
    fixedTrail.set(lost ? Array.from({ length: 24 }, (_, i) => n.clone().multiplyScalar(R).add(t.clone().multiplyScalar(i / 23))) : []);
    const inv = q.clone().invert();
    movingDot.position.copy(n.clone().multiplyScalar(R).applyQuaternion(inv));
    const steps = Math.max(2, Math.min(40, Math.round(Math.abs(angleDeg) / 3)));
    const trail: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      qk.setFromAxisAngle(u, (th * i) / steps).invert();
      trail.push(n.clone().multiplyScalar(R).applyQuaternion(qk));
    }
    movingTrail.set(trail);

    // the axis, the contact line and the spin ring
    setLine(axisLine, u.clone().multiplyScalar(-0.05).add(t), u.clone().multiplyScalar(0.05).add(t));
    setLine(contactLine, t, contactFixed);
    ring.position.copy(contactFixed).add(n.clone().multiplyScalar(0.003));
    ring.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone().multiplyScalar(Math.sign(th * spinPart) || 1));
    const spinShare = Math.abs(spinPart);
    ring.visible = Math.abs(angleDeg) > 2 && spinShare > 0.15 && values.hideAnswer !== true;
    fit.visible = values.fit === true;

    const moving = Math.abs(angleDeg) > 1.5 && values.hideAnswer !== true && !combo && values.arrows !== false;
    for (const o of [movingDot, movingTrail.mesh, fixedDot, fixedTrail.mesh, contactLine]) o.visible = values.hideAnswer !== true;
    if (combo || values.arrows === false) ring.visible = false;
    // the normal end of the movement (capsular patterns)
    ghost.visible = values.ghostOn === true && values.hideAnswer !== true;
    if (ghost.visible) ghost.quaternion.setFromAxisAngle(mo.axis, Number(values.ghostAngle || 0) * D2R);
    const showLigs = values.ligs === true && values.hideAnswer !== true;
    ligSet?.update(showLigs);
    nCap.set(n.clone().multiplyScalar(R * 1.05).add(glenUp.clone().multiplyScalar(R * 0.9)), 'Joint capsule: wraps round the joint from the socket rim to the neck (not drawn here)', !showLigs);
    for (const lt of ligTags) {
      const at = ligSet?.middle(lt.key);
      const st = ligSet?.stats(lt.key);
      lt.t.set(at ?? V(), st ? `${st.label}: ${st.mean >= 0 ? '+' : '−'}${Math.abs(st.mean).toFixed(0)} mm` : '', showLigs && Boolean(at) && values.ligLabels !== false);
    }
    const rollW = dirWord(rollV), slideW = dirWord(slideV);
    const name = joint === 'shoulder' ? 'humeral head' : 'femoral head';
    rollA.set(contactFixed, rollV, `Roll ${short(rollW)}: ${mm(rollV.length())} mm`, moving && swing > 2 * D2R);
    slideA.set(contactFixed, slideV, `Slide ${short(slideW)}: ${mm(slideV.length())} mm`, moving && swing > 2 * D2R && !lost);
    lostA.set(contactFixed, slideV, 'Slide lost: no glide back', moving && swing > 2 * D2R && lost);
    // the axis is named at rest too, so the student sees where the movement will turn
    axisTag.set(u.clone().multiplyScalar(0.05).add(t), `Axis of ${angleDeg >= 0 ? mo.pos : mo.neg} (through the centre of the head)`, !combo && values.hideAnswer !== true);
    spinTag.set(ring.position, `Spin ${Math.round(Math.abs(angleDeg) * spinShare)}°`, ring.visible);
    const gap = joint === 'shoulder' ? gapAt(t) : Infinity;
    warnTag.set(
      contactFixed.clone().add(rollV.clone().setLength(0.012)),
      joint === 'shoulder' ? 'The head jams under the acromion' : 'The head levers towards the rim of the socket',
      lost && moving && (blocked || gap < 0.002),
    );
    if (values.stopNote && values.hideAnswer !== true) warnTag.set(contactFixed.clone().add(n.clone().multiplyScalar(-0.03)), String(values.stopNote), true);

    // numbers
    const r: Readout[] = [];
    if (combo) {
      const words = combo.parts.map(([k, a], i) => {
        const m2 = motions[k];
        const v2 = a * (values.blendLast === true && i < combo.parts.length - 1 ? 1 : blend);
        return `${Math.round(Math.abs(v2))}° ${v2 >= 0 ? m2.pos : m2.neg}`;
      });
      r.push({ label: 'Position now', value: words.join(', ') });
      r.push({ label: 'The same turn about one axis', value: `${Math.round(angleDeg)}°` });
      if (ligSet && values.ligs === true) r.push(...capRows(), ...ligSet.readouts(Object.keys(BALL_LIGS[joint])));
      out = r;
      return;
    }
    r.push({ label: angleDeg >= 0 ? cap(mo.pos) : cap(mo.neg), value: `${Math.abs(Math.round(angleDeg))}°` });
    r.push({ label: 'Axis from the contact line', value: `${Math.round(Math.acos(Math.min(1, spinShare)) / D2R)}° (0° = pure spin, 90° = pure roll and slide)` });
    r.push({ label: 'Spin part / roll-and-slide part', value: `${Math.round(Math.abs(angleDeg) * spinShare)}° / ${deg(swing)}°` });
    r.push({ label: `Roll of the ${name}`, value: moving ? `${mm(rollV.length())} mm ${short(rollW)}` : '0 mm' });
    r.push(lost ? { label: 'Slide', value: 'Lost', tone: 'bad' } : { label: `Slide of the ${name}`, value: moving ? `${mm(slideV.length())} mm ${short(slideW)}` : '0 mm' });
    const stop = blocked ? (joint === 'hip' ? ` (drawn shortened; would be ${mm(rollV.length())} mm)` : ', then stopped by the acromion') : '';
    r.push({ label: 'Centre of the head moved', value: `${mm(t.length())} mm${stop}`, tone: t.length() > 0.001 ? 'bad' : 'ok' });
    r.push({ label: 'Contact point on the socket', value: lost && t.length() > 0.0005 ? `Moved ${mm(t.length())} mm` : 'Stays in place (new head points meet it)' });
    if (joint === 'shoulder') {
      r.push({ label: 'Space under the acromion', value: `${Math.max(0, gap * 1000).toFixed(1)} mm`, tone: gap < 0.0005 ? 'bad' : gap < 0.003 ? 'warn' : 'ok' });
      if (lost && cross.length() > 0.2) {
        const rim = rimTowards(rollV.clone().normalize());
        r.push({ label: 'Rolls past the rim of the glenoid at', value: `about ${Math.round(rim / (R * cross.length()) / D2R)}°`, tone: 'warn' });
      }
    }
    r.push({ label: `Radius of the ${name} (fitted)`, value: `${(R * 1000).toFixed(1)} mm` });
    if (ligSet && values.ligs === true) r.push(...capRows(), ...ligSet.readouts(Object.keys(BALL_LIGS[joint])));
    out = r;
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      seeThrough(fixedMeshes, values.through !== false, joint === 'hip' ? 0.28 : 0.35);
      pose(Number(values.angle) || 0);
    },
    setPathology(on) {
      pathology = on;
      pose(shownAngle);
    },
    animate(t) {
      if (t <= 0) return pose(Number(values.angle) || 0);
      const mo = String(values.motion);
      const top = joint === 'shoulder' ? (mo === 'abduction' ? 90 : mo === 'flexion' ? 90 : 60) : mo === 'flexion' ? 100 : mo === 'abduction' ? 40 : 35;
      const k = sm(0, 2.2, t % 5) * (1 - sm(2.8, 5, t % 5));
      pose(k * top);
    },
    readouts: () => out,
  };
}


export async function buildJoint(p: JointParams): Promise<BuiltAsset> {
  const [{ parts, info }, ligs] = await Promise.all([loadJoint(p.base, p.joint), loadLigaments(p.base, p.joint)]);
  return p.joint === 'knee' ? buildKnee(parts, info, ligs, p.preset) : buildBall(p.joint, parts, info, ligs);
}
