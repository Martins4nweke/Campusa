// Muscle models shared by the stage 59 views. Each one is a published shape, stated where it is used on screen.
//   activeFL   the active force-length curve, from the sarcomere length-tension relation (Gordon, Huxley and Julian
//              1966), written against fibre length as a share of its best (optimal) length, so that it does not
//              depend on the species: zero at 60%, 82% at 79%, the plateau from 94% to 106%, zero again at 172%.
//   passiveFL  the passive (elastic) tension of the stretched muscle: none below the best length, rising
//              exponentially to the muscle's maximum force at 160% (a Zajac 1989 style curve; a teaching shape).
//   hillFV     force against shortening speed (Hill 1938): (F + a)(v + b) = (F0 + a) b with a = 0.25 F0, so
//              F / F0 = (1 − v) / (1 + v / 0.25) with v a share of the fastest speed. Lengthening (eccentric): the force
//              rises above F0 to a ceiling of 1.5 F0 (Katz 1939: 1.5 to 1.8 F0).
//   rohmert    how long a hold can last at a share of the maximum (Rohmert 1960): t (min) = −1.5 + 2.1/f − 0.6/f² + 0.1/f³,
//              for f above 0.15; below about 15% a hold can go on for a long time.
//   motor units  the size principle (Henneman et al. 1957) as in Fuglevand et al. (1993): units recruited in order of
//              size; each unit's twitch force and recruitment threshold rise exponentially with its rank; once recruited
//              its firing rate rises with the effort (rate coding) up to a peak.

export const clampN = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Active force (share of the maximum) at fibre length lam = L / L_best. */
export function activeFL(lam: number) {
  const pts: [number, number][] = [[0.6, 0], [0.79, 0.82], [0.94, 1], [1.06, 1], [1.72, 0]];
  if (lam <= pts[0][0] || lam >= pts[pts.length - 1][0]) return 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (lam <= x1) return y0 + ((y1 - y0) * (lam - x0)) / (x1 - x0);
  }
  return 0;
}
/** Passive tension (share of the maximum active force) at lam = L / L_best. */
export function passiveFL(lam: number) {
  if (lam <= 1) return 0;
  const k = 5;
  return (Math.exp(k * (lam - 1)) - 1) / (Math.exp(k * 0.6) - 1);
}
/** Force (share of F0) at speed v, a share of the fastest shortening speed: + shortening, − lengthening. */
export function hillFV(v: number) {
  if (v >= 1) return 0;
  if (v >= 0) return (1 - v) / (1 + v / 0.25);
  const s = Math.min(1, -v);
  return 1.5 - (0.5 * (1 - s)) / (1 + 6 * s);
}
/** The speed (share of the fastest) at which a muscle moves a load that needs `f` of its maximum (F0 = 1). */
export function speedForLoad(f: number) {
  if (f <= 0) return 1;
  if (f <= 1) return (1 - f) / (1 + f / 0.25); // Hill solved for v (a = b = 0.25 in shares)
  if (f >= 1.5) return -1;
  // lengthening: solve 1.5 − 0.5 (1 − s) / (1 + 6 s) = f for s
  const c = (1.5 - f) / 0.5; // (1 − s) / (1 + 6 s) = c
  const s = (1 - c) / (1 + 6 * c);
  return -s;
}
/** Minutes a hold can last at share f of the maximum (Rohmert 1960); Infinity below 15%. */
export function rohmertMin(f: number) {
  if (f <= 0.15) return Infinity;
  const x = Math.min(1, f);
  return Math.max(0.05, -1.5 + 2.1 / x - 0.6 / (x * x) + 0.1 / (x * x * x));
}
export function holdText(f: number) {
  const t = rohmertMin(f);
  if (!Number.isFinite(t)) return 'A long time: below about 15% of the maximum the blood flow keeps up';
  if (t < 1) return `About ${Math.round(t * 60)} seconds`;
  return `About ${t < 10 ? t.toFixed(1) : Math.round(t)} minutes`;
}

/** A pool of motor units (Fuglevand et al. 1993): n units, twitch forces spread over `forceRange`, the last unit recruited at
 *  `lastAt` (share of the maximum effort). Firing from 8 Hz at recruitment, up to 35 Hz. */
export function motorPool(n = 120, forceRange = 100, lastAt = 0.6) {
  const units = [] as { P: number; RT: number }[];
  const b = Math.log(forceRange) / n, c = Math.log(30) / n;
  for (let i = 1; i <= n; i++) units.push({ P: Math.exp(b * i), RT: (Math.exp(c * i) / 30) * lastAt });
  const MIN = 8, PEAK = 35; // Hz; the rate rises 1 Hz for each 1% of effort above the unit's threshold (Fuglevand 1993)
  const rate = (u: { RT: number }, E: number) => (E < u.RT ? 0 : Math.min(PEAK, MIN + 100 * (E - u.RT)));
  // a unit's force against its firing rate: a sigmoid that is near its tetanic force by about 30 Hz (Fuglevand 1993)
  const fr = (hz: number, P: number) => (hz <= 0 ? 0 : P * (1 - Math.exp(-2 * Math.pow(hz / 18, 3))));
  const total = (E: number) => units.reduce((s, u) => s + fr(rate(u, E), u.P), 0);
  const maxF = total(1);
  return {
    units,
    rate,
    /** force (share of the maximum) at effort E (0..1) */
    force: (E: number) => total(E) / maxF,
    active: (E: number) => units.filter((u) => E >= u.RT).length,
    meanRate: (E: number) => {
      const on = units.filter((u) => E >= u.RT);
      return on.length ? on.reduce((s, u) => s + rate(u, E), 0) / on.length : 0;
    },
  };
}
