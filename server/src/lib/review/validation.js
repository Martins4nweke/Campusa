// Jesse (2026-11-24): statistical validation. Runs Jesse's own analysis functions on reference datasets and compares
// them with metafor (Viechtbauer 2010), the reference R package for meta-analysis. The public page /jesse/validation
// shows the live result, so any future change that broke agreement would show there at once.
import { pool, metaReg, egger } from "./meta.js";
import { poolML, eggerML, subgroupsML } from "./multilevel.js";
import { JESSE_VERSION } from "./rexport.js";

// BCG vaccine trials (Colditz et al. 1994; metafor's dat.bcg): tpos, tneg, cpos, cneg, absolute latitude
const BCG = [
  ["Aronson 1948", 4, 119, 11, 128, 44], ["Ferguson & Simes 1949", 6, 300, 29, 274, 55], ["Rosenthal 1960", 3, 228, 11, 209, 42],
  ["Hart & Sutherland 1977", 62, 13536, 248, 12619, 52], ["Frimodt-Moller 1973", 33, 5036, 47, 5761, 13], ["Stein & Aronson 1953", 180, 1361, 372, 1079, 44],
  ["Vandiviere 1973", 8, 2537, 10, 619, 19], ["TPT Madras 1980", 505, 87886, 499, 87892, 13], ["Coetzee & Berjak 1968", 29, 7470, 45, 7232, 27],
  ["Rosenthal 1961", 17, 1699, 65, 1600, 42], ["Comstock 1974", 186, 50448, 141, 27197, 18], ["Comstock & Webster 1969", 5, 2493, 3, 2338, 33],
  ["Comstock 1976", 27, 16886, 29, 17825, 33],
];
// Core body temperature, heat vs cooler conditions during exercise: 23 crossover comparisons from 16 studies
// (paired MDs in °C computed by Jesse; from a systematic review of ambient heat and exercise, manuscript under review).
const HEAT = [
    ["Altareki 2009", 0.4, 0.0185714285714, "Randomised crossover"],
    ["Hettinga 2007", 0.32, 0.03679, "Non-randomised crossover"],
    ["Snow 1993", 0.6, 0.029983, "Randomised crossover"],
    ["Alkemade 2023", 0, 0.014, "Non-randomised crossover"],
    ["Alkemade 2023", 0.5, 0.0195, "Non-randomised crossover"],
    ["Boot 2006", 1.2, 0.019825, "Randomised crossover"],
    ["Boot 2006", -0.3, 0.01295, "Randomised crossover"],
    ["Boot 2006", 0.4, 0.00757, "Randomised crossover"],
    ["Brenner 1997", 0.5, 0.00363636363636, "Randomised crossover"],
    ["Bridge 2003", 0.4, 0.0399988623077, "Randomised crossover"],
    ["Bright 2025", 0.32, 0.0481333333333, "Randomised crossover"],
    ["Chiba 2011", 0.94, 0.0195571428571, "Randomised crossover"],
    ["de Korte 2021", 0.2, 0.00266666666667, "Non-randomised crossover"],
    ["Green 2004", 0.36, 0.01194375, "Non-randomised crossover"],
    ["Morris 2000", 0.2, 0.00375, "Randomised crossover"],
    ["Morris 2000", 0.3, 0.005, "Randomised crossover"],
    ["Suzuki 1980", 1.5, 0.0039, "Non-randomised crossover"],
    ["Suzuki 1980", 1, 0.0031, "Non-randomised crossover"],
    ["Tucker 2004", 0.4, 0.028, "Non-randomised crossover"],
    ["Belval 2024", 0, 0.00442727272727, "Randomised crossover"],
    ["Belval 2024", 0.53, 0.00457777777778, "Randomised crossover"],
    ["Belval 2024", 0.4, 0.0155444444444, "Randomised crossover"],
    ["Maunder 2020b", 0.33, 0.00712749797382, "Randomised crossover"]
];

// metafor's values as it prints them; Jesse's unrounded. "same": Jesse rounds to metafor's printed value;
// "near": differs only in the last printed digit, by less than metafor's own convergence threshold could explain
// (metafor stops iterating at a change below 1e-5 by default, Jesse at 1e-10); otherwise "differs".
const decimals = (x) => (String(x).split(".")[1] || "").length;
const check = (name, metafor, jesse) => {
  const d = decimals(metafor);
  const f = 10 ** d;
  const same = Math.round(jesse * f) / f === metafor;
  const near = !same && Math.abs(jesse - metafor) < 1.5 / f && Math.abs(jesse - metafor) < 1e-4;
  return { name, metafor, jesse: Number(jesse.toFixed(Math.max(6, d + 2))), status: same ? "same" : near ? "near" : "differs" };
};

// R code that reproduces the BCG benchmarks (the three-level benchmark's script is the one Jesse exports).
const R_CODE = `library(metafor)
dat <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
rma(yi, vi, data = dat, method = "REML")
rma(yi, vi, data = dat, method = "DL")
rma(yi, vi, mods = ~ ablat, data = dat, method = "REML")
# unrounded values, e.g.:
print(rma(yi, vi, mods = ~ ablat, data = dat)$tau2, digits = 10)`;

export function runValidation() {
  const t0 = Date.now();
  const y = BCG.map(([, a, b, c, d]) => Math.log(a / (a + b) / (c / (c + d))));
  const v = BCG.map(([, a, b, c, d]) => 1 / a - 1 / (a + b) + 1 / c - 1 / (c + d));
  const reml = pool(y, v, { method: "REML" });
  const dl = pool(y, v, { method: "DL" });
  const mr = metaReg(y, v, BCG.map((r) => [r[5]]), {});
  const hy = HEAT.map((r) => r[1]);
  const hv = HEAT.map((r) => r[2]);
  const hc = HEAT.map((r) => r[0]);
  const ml = poolML(hy, hv, hc, {});
  const sg = subgroupsML(hy, hv, HEAT.map((r) => r[3]), hc, {});
  const eg = eggerML(hy, hv, hc);
  const benchmarks = [
    {
      key: "bcg-reml",
      title: "Random-effects meta-analysis (REML), log risk ratio",
      data: "BCG vaccine trials, 13 studies (Colditz et al. 1994; metafor dataset dat.bcg)",
      metafor: 'rma(yi, vi, data = dat, method = "REML"), measure = "RR"; values as published in the metafor documentation',
      rows: [check("Pooled log RR", -0.7145, reml.est), check("Standard error", 0.1798, reml.se), check("95% CI lower", -1.0669, reml.lo), check("95% CI upper", -0.3622, reml.hi), check("τ²", 0.3132, reml.tau2), check("I² (%)", 92.22, reml.I2 * 100), check("Q", 152.233, reml.Q)],
    },
    {
      key: "bcg-dl",
      title: "Random-effects meta-analysis (DerSimonian-Laird)",
      data: "BCG vaccine trials, 13 studies",
      metafor: 'rma(yi, vi, data = dat, method = "DL")',
      rows: [check("Pooled log RR", -0.7141, dl.est), check("τ²", 0.3088, dl.tau2)],
    },
    {
      key: "bcg-metareg",
      title: "Mixed-effects meta-regression (REML) on absolute latitude",
      data: "BCG vaccine trials, 13 studies",
      metafor: 'rma(yi, vi, mods = ~ ablat, data = dat, method = "REML")',
      rows: [check("Intercept", 0.2515, mr.coef[0].est), check("Slope per degree latitude", -0.0291, mr.coef[1].est), check("Residual τ²", 0.0764, mr.tau2)],
    },
    {
      key: "heat-3level",
      title: "Three-level random-effects model (comparisons within studies)",
      data: "Core body temperature, 23 crossover comparisons from 16 studies (ambient heat and exercise review)",
      metafor: 'rma.mv(yi, vi, random = ~ 1 | study/es_id, method = "REML"); run in R 4.5.2 with metafor 5.2-1 on 24 November 2026 using the script Jesse exports',
      rows: [
        check("Pooled MD (°C)", 0.4581, ml.est),
        check("Standard error", 0.0874, ml.se),
        check("95% CI lower", 0.2868, ml.lo),
        check("95% CI upper", 0.6294, ml.hi),
        check("σ² between studies", 0.0138, ml.sigma2[0]),
        check("σ² within studies", 0.1364, ml.sigma2[1]),
        check("Q", 571.7041, ml.Q),
        check("95% prediction interval, lower", -0.3206, ml.piLo),
        check("95% prediction interval, upper", 1.2368, ml.piHi),
        check("I² total (%)", 95.1, ml.I2 * 100),
        check("Subgroups by design: Q between", 0.1673, sg.test.Q),
        check("Subgroups by design: p", 0.6825, sg.test.p),
        check("Multilevel Egger test: SE slope", -0.2609, eg.intercept),
        check("Multilevel Egger test: p", 0.8841, eg.p),
      ],
    },
  ];
  const all = benchmarks.flatMap((b) => b.rows);
  return { version: JESSE_VERSION, ranAt: new Date().toISOString(), ms: Date.now() - t0, same: all.filter((r) => r.status === "same").length, near: all.filter((r) => r.status === "near").length, differs: all.filter((r) => r.status === "differs").length, total: all.length, benchmarks, rCode: R_CODE };
}
