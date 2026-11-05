// Roll, slide and spin, made playable: a ball (the moving joint surface) on a plate (the fixed one), seen from the
// side. This is a drawing, labelled "Simplified model"; the same movements on real bones are under Joint mechanics.
//
// The class chooses the movement (roll, slide, spin, or a roll with a slide) and how far it goes. The numbers come
// straight from the definitions, so nothing on screen can disagree with them:
//   arc on the moving surface   = radius × the turn of the ball          (how much of the ball has touched the plate)
//   distance on the fixed surface = how far the ball's centre has moved  (how much of the plate has been touched)
//   roll   the two are equal             new points meet new points
//   slide  moving arc is 0               one point of the moving surface meets many of the fixed one
//   spin   fixed distance is 0           one point of the fixed surface meets many of the moving one
// (Neumann 2017; Kendall et al. 2005). Tick marks of equal spacing light up as they meet.

import * as THREE from 'three';
import type { BuiltAsset } from './viewer';
import type { PlayValues, Readout } from './types';
import { D2R, V, liveArrow, mm, sm, tag } from './kineJointParts';
import { axisMark, nameTag, pointMark } from './kineMarks';

export type ArthroMode = 'roll' | 'slide' | 'spin';

const R = 0.08; // radius of the moving surface, metres
const STEP = 30 * D2R; // spacing of the tick marks
const LMAX = 1.2 * Math.PI; // the full movement: 216° of turn
const bone = () => new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.7 });
const TICK_M = 0xf97316; // moving surface
const TICK_F = 0x38bdf8; // fixed surface
const HIT_M = 0xfef08a;
const HIT_F = 0xe0f2fe;

function bar(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, r = 0.006) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const d = b.clone().sub(a);
  m.scale.y = d.length();
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}

export function buildArthro(p: { mode: ArthroMode }): BuiltAsset {
  const root = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.05), bone());
  plate.position.set(0.1, -0.015, 0);
  root.add(plate);

  // fixed ticks, one every R × STEP along the plate
  const fixedTicks: { m: THREE.Mesh; at: number }[] = [];
  for (let i = -6; i <= 10; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.056), new THREE.MeshBasicMaterial({ color: TICK_F }));
    t.position.set(i * R * STEP, 0.001, 0);
    root.add(t);
    fixedTicks.push({ m: t, at: i * R * STEP });
  }
  // the ball and its ticks: tick 0 is at the contact point, the next ones lie in the direction the contact moves over the ball
  const ball = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.05, 64), bone());
  disc.rotation.x = Math.PI / 2;
  ball.add(disc);
  const movingTicks: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const ang = i * STEP - Math.PI / 2;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.056), new THREE.MeshBasicMaterial({ color: TICK_M }));
    t.position.set(Math.cos(ang) * (R - 0.004), Math.sin(ang) * (R - 0.004), 0);
    t.rotation.z = ang - Math.PI / 2;
    ball.add(t);
    movingTicks.push(t);
  }
  ball.add(bar(V(0, 0, 0), V(0, R - 0.01, 0), new THREE.MeshBasicMaterial({ color: TICK_M }), 0.004)); // a spoke, to show the turn
  root.add(ball);

  const move = liveArrow('move', '#16a34a', 0.1);
  const verdict = tag('#0891b2');
  root.add(move.object, verdict.object);
  // stage 58d: the two surfaces, the contact point and (for spin) the axis named on the model
  const nmBall = nameTag('#f97316'), nmPlate = nameTag('#38bdf8'), contact = pointMark('#0f172a', 0.004);
  const spinAx = axisMark('#7c3aed', 'Axis of spin (purple rod)');
  root.add(nmBall.object, nmPlate.object, contact.object, contact.label, spinAx.object, spinAx.label);
  nmPlate.set(V(-0.3, 0, 0.025), 'Fixed surface (blue ticks)');
  const labels = [move.object, verdict.object, nmBall.object, nmPlate.object, contact.label, spinAx.label];

  let values: PlayValues = { movement: p.mode, amount: 0, slip: 50 };
  let out: Readout[] = [];

  function pose(amount: number) {
    const movement = String(values.movement || p.mode);
    const slip = Math.min(1, Math.max(0, Number(values.slip ?? 50) / 100));
    const th = movement === 'slide' ? 0 : amount * LMAX; // turn of the ball
    const x = movement === 'roll' ? R * th : movement === 'slide' ? amount * LMAX * R : movement === 'spin' ? 0 : R * th * (1 - slip);
    ball.position.set(x, R, 0);
    ball.rotation.z = -th;
    const arcM = R * th, arcF = Math.abs(x);
    // ticks that have met the other surface
    const nM = th / STEP, nF = arcF / (R * STEP);
    movingTicks.forEach((t, i) => {
      const hit = i <= nM + 0.0001 && th > 0.0001 && i < 12;
      (t.material as THREE.MeshBasicMaterial).color.setHex(hit ? HIT_M : TICK_M);
      t.scale.y = hit ? 1.7 : 1;
    });
    fixedTicks.forEach(({ m, at }) => {
      const hit = arcF > 0.0001 && at >= -0.0001 && at <= x + 0.0001;
      (m.material as THREE.MeshBasicMaterial).color.setHex(hit ? HIT_F : TICK_F);
      m.scale.y = hit ? 1.7 : 1;
    });
    const resting = arcM < 0.0003 && arcF < 0.0003;
    let name: string;
    if (resting) name = 'At rest';
    else if (movement === 'rollslide' && arcF < 0.0003) name = 'Roll cancelled by an equal slide: the centre of the ball stays in place';
    else if (movement === 'rollslide') name = 'Roll with slide: the arcs are not equal';
    else if (arcM < 0.0003) name = 'Slide: one point of the moving surface meets many of the fixed one';
    else if (arcF < 0.0003) name = 'Spin: one point of the fixed surface meets many of the moving one';
    else if (Math.abs(arcM - arcF) < 0.0005) name = 'Roll: equal arcs, new points meet new points';
    else name = 'Roll with slide: the arcs are not equal';
    const verdictWord = name.startsWith('Roll cancelled') ? 'Roll with an equal slide' : name.split(':')[0];
    const count = (n: number) => String(Math.floor(n + 0.0001) + (n > 0.0001 ? 1 : 0));
    out = [
      { label: 'Turn of the moving surface', value: `${Math.round(th / D2R)}°` },
      { label: 'Arc of the moving surface that has touched', value: `${mm(arcM)} mm` },
      { label: 'Distance covered on the fixed surface', value: `${mm(arcF)} mm` },
      { label: 'Orange ticks that have met the plate', value: arcM > 0.0003 ? count(Math.min(nM, 11)) : '1 (the same one)' },
      { label: 'Blue ticks that have met the ball', value: arcF > 0.0003 ? count(nF) : '1 (the same one)' },
      { label: 'Unmatched part (the slide or spin)', value: `${mm(Math.abs(arcM - arcF))} mm`, tone: Math.abs(arcM - arcF) > 0.0005 ? 'warn' : 'ok' },
      { label: 'This movement is', value: verdictWord, tone: 'ok' },
    ];
    move.set(V(x, R * 2 + 0.03, 0), V(Math.sign(x) || 1, 0, 0), `Moves ${mm(arcF)} mm over the fixed surface`, arcF > 0.003);
    verdict.set(V(x, R * 2 + 0.07, 0), name, !resting);
    nmBall.set(V(x - R * 0.7, R * 1.5, 0.025), 'Moving surface (orange ticks)');
    contact.set(V(x, 0, 0.026), 'Contact point');
    spinAx.set(V(x, 0, 0), V(0, 1, 0), 2.6 * R, 'Axis of spin: at right angles to the surfaces, through the contact point', movement === 'spin');
  }

  return {
    object: root,
    labels,
    setControls(v) {
      values = { ...values, ...v };
      pose(Math.min(1, Math.max(0, Number(values.amount) / 100)));
    },
    animate(t) {
      if (t <= 0) return pose(Math.min(1, Math.max(0, Number(values.amount) / 100)));
      pose(sm(0, 1, (t % 6) / 5) * (1 - sm(5.2, 6, t % 6)));
    },
    readouts: () => out,
  };
}
