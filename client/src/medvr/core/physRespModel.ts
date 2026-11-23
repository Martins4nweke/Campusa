// Physiology P7: respiration. Teaching relationships only; not a clinical calculator.
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const RESTING = { tidalMl: 500, deadSpaceMl: 150, rate: 12, alveolarVentL: 4.2, co2MmHg: 40, oxygenMmHg: 100 };

export function ventilation(tidalMl = RESTING.tidalMl, rate = RESTING.rate, deadSpaceMl = RESTING.deadSpaceMl) {
  const vt = clamp(tidalMl, 200, 1000);
  const rr = clamp(rate, 4, 40);
  const dead = clamp(deadSpaceMl, 80, 250);
  const minuteL = (vt * rr) / 1000;
  const alveolarL = (Math.max(0, vt - dead) * rr) / 1000;
  // Fixed CO2 production, scaled to a typical resting teaching baseline.
  const estimatedCo2 = alveolarL > 0 ? clamp(RESTING.co2MmHg * RESTING.alveolarVentL / alveolarL, 10, 100) : 100;
  return { tidalMl: vt, rate: rr, deadSpaceMl: dead, minuteL, alveolarL, estimatedCo2 };
}

export function alveolarOxygen(co2MmHg = RESTING.co2MmHg, fio2 = 0.21, barometricMmHg = 760, rq = 0.8) {
  // Simplified alveolar gas equation at sea-level teaching conditions.
  return clamp(fio2 * (barometricMmHg - 47) - clamp(co2MmHg, 10, 100) / rq, 0, 160);
}

export function vqRatio(ventilationL = 4.2, perfusionL = 5) {
  const v = clamp(ventilationL, 0, 12), q = clamp(perfusionL, 0.1, 12);
  const ratio = v / q;
  const pattern = ratio < 0.1 ? 'shunt-like' : ratio > 10 ? 'dead-space-like' : ratio < 0.5 ? 'low V/Q' : ratio > 2 ? 'high V/Q' : 'near matched';
  return { ventilationL: v, perfusionL: q, ratio, pattern };
}

export function oxygenSaturation(po2 = 100, ph = 7.4) {
  // Hill curve teaching model; pH shifts the curve (Bohr effect). Values are illustrative.
  const p50 = 26.6 * Math.pow(10, (7.4 - clamp(ph, 7, 7.8)) * 0.48);
  const p = clamp(po2, 0, 160);
  const n = 2.7;
  const saturation = Math.pow(p, n) / (Math.pow(p, n) + Math.pow(p50, n));
  return { p50, saturation: clamp(saturation, 0, 1) };
}

export function carbonDioxideTransport(load = 1) {
  // Approximate teaching partition: most CO2 is carried as bicarbonate.
  const total = clamp(load, 0.2, 2);
  return { dissolved: 0.07 * total, carbamino: 0.23 * total, bicarbonate: 0.70 * total };
}

export function respiratoryDrive(co2 = 40, po2 = 100) {
  // Relative teaching index: CO2 has a graded effect; low O2 contributes more below ~60 mmHg.
  const co2Drive = Math.max(0, clamp(co2, 20, 80) - 40) * 0.04;
  const oxygenDrive = Math.max(0, 60 - clamp(po2, 20, 120)) * 0.015;
  return { co2Drive, oxygenDrive, index: clamp(1 + co2Drive + oxygenDrive, 0.5, 3) };
}
