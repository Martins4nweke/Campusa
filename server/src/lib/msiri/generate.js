// Msiri (2026-11-23): the randomisation sequence. Pure functions, no database, so it can be tested and re-run:
// the same seed and settings always give the same list (that is how the statistician verifies it).
//
// Random numbers: HMAC-SHA256 in counter mode keyed by a 256-bit secret seed (a deterministic random bit generator
// in the style of NIST SP 800-90A HMAC_DRBG), with rejection sampling so every outcome is exactly equally likely.
import crypto from "crypto";

export const MSIRI = { name: "Msiri", version: "1.0" };

export class Rng {
  constructor(seedHex, label = "") {
    this.key = Buffer.from(seedHex, "hex");
    this.label = label;
    this.counter = 0;
    this.buf = Buffer.alloc(0);
  }
  bytes(n) {
    while (this.buf.length < n) {
      const h = crypto.createHmac("sha256", this.key).update(`${this.label}|${this.counter++}`).digest();
      this.buf = Buffer.concat([this.buf, h]);
    }
    const out = this.buf.subarray(0, n);
    this.buf = this.buf.subarray(n);
    return out;
  }
  // Uniform integer in [0, n) without bias.
  int(n) {
    if (n <= 1) return 0;
    const lim = Math.floor(0x100000000 / n) * n;
    for (;;) {
      const x = this.bytes(4).readUInt32BE(0);
      if (x < lim) return x % n;
    }
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

export const newSeed = () => crypto.randomBytes(32).toString("hex");
export const seedHash = (seed) => crypto.createHash("sha256").update(String(seed)).digest("hex");

// Every combination of strata levels: [{ key: "Site=Enugu|Sex=Female", label: "Enugu · Female", levels: {...} }].
export function strataCells(strata) {
  let cells = [{ key: "", label: "All participants", levels: {} }];
  for (const s of strata || []) {
    const next = [];
    for (const c of cells)
      for (const lv of s.levels) next.push({ key: c.key ? `${c.key}|${s.name}=${lv}` : `${s.name}=${lv}`, label: c.key ? `${c.label} · ${lv}` : lv, levels: { ...c.levels, [s.name]: lv } });
    cells = next;
  }
  return cells;
}

// Check settings; returns an error message or null.
export function checkSettings(t) {
  if (t.method === "minimisation") {
    if ((t.arms || []).length < 2) return "A trial needs at least two arms.";
    if (!(t.strata || []).length) return "Add at least one factor to minimise on.";
    if (t.strata.some((s) => !s.name || (s.levels || []).length < 2)) return "Each factor needs a name and at least two levels.";
    if (!(t.probability >= 0.5 && t.probability <= 1)) return "The probability must be between 0.5 and 1.";
    if (!(Number.isInteger(t.listLength) && t.listLength >= 4 && t.listLength <= 5000)) return "The number of kits per arm must be 4 to 5,000.";
    return null;
  }
  if (t.method === "cluster") {
    if ((t.arms || []).length < 2) return "A trial needs at least two arms.";
    const n = (t.clusters || []).length;
    if (n < 2 * t.arms.length) return `Enter at least ${2 * t.arms.length} clusters (two per arm); at least 4-6 per arm is recommended.`;
    if (new Set(t.clusters.map((c) => c.name.toLowerCase())).size !== n) return "Cluster names must be different.";
    return null;
  }
  const arms = t.arms || [];
  if (arms.length < 2) return "A trial needs at least two arms.";
  if (arms.length > 12) return "Up to 12 arms.";
  if (arms.some((a) => !a.name || !(Number.isInteger(a.ratio) && a.ratio >= 1 && a.ratio <= 10))) return "Each arm needs a name and a ratio from 1 to 10.";
  if (new Set(arms.map((a) => a.name.trim().toLowerCase())).size !== arms.length) return "Arm names must be different.";
  const unit = arms.reduce((s, a) => s + a.ratio, 0);
  if (t.method !== "simple") {
    const bs = t.blockSizes || [];
    if (!bs.length) return "Choose at least one block size.";
    if (bs.some((b) => !Number.isInteger(b) || b < unit || b % unit !== 0 || b > 60)) return `Block sizes must be multiples of ${unit} (the sum of the ratio), up to 60.`;
  }
  if (t.method === "stratified") {
    if (!(t.strata || []).length) return "Add at least one stratification factor.";
    if ((t.strata || []).some((s) => !s.name || (s.levels || []).length < 2)) return "Each factor needs a name and at least two levels.";
    if (strataCells(t.strata).length > 64) return "Too many strata (over 64). Use fewer factors or levels, or minimisation.";
  }
  if (!(Number.isInteger(t.listLength) && t.listLength >= 4 && t.listLength <= 5000)) return "The list length per stratum must be 4 to 5,000.";
  return null;
}

// The sequence: for each stratum, listLength allocations. Each item: { stratum, position, block, blockSize, arm, kit, envelope }.
export function generate(t, seed) {
  const arms = t.arms;
  const unit = arms.reduce((s, a) => s + a.ratio, 0);
  const cells = t.method === "stratified" ? strataCells(t.strata) : strataCells([]);
  const out = [];
  const kitRng = new Rng(seed, "kits");
  const usedKits = new Set();
  cells.forEach((cell, ci) => {
    const rng = new Rng(seed, `stratum:${cell.key}`);
    const list = [];
    let block = 0;
    if (t.method === "simple") {
      const bag = arms.flatMap((a, i) => Array(a.ratio).fill(i));
      while (list.length < t.listLength) list.push({ arm: bag[rng.int(bag.length)], block: null, blockSize: null });
    } else {
      while (list.length < t.listLength) {
        const size = t.blockSizes[rng.int(t.blockSizes.length)];
        const reps = size / unit;
        const b = rng.shuffle(arms.flatMap((a, i) => Array(a.ratio * reps).fill(i)));
        block++;
        for (const arm of b) list.push({ arm, block, blockSize: size });
      }
      // Whole blocks are kept (balance), so the list may run a little past listLength.
    }
    const pre = t.method === "stratified" ? `S${String(ci + 1).padStart(2, "0")}-` : "";
    list.forEach((x, i) => {
      let kit = null;
      if (t.blinded) {
        do kit = `${t.kitPrefix || "K"}-${String(kitRng.int(90000) + 10000)}`;
        while (usedKits.has(kit));
        usedKits.add(kit);
      }
      out.push({ stratum: cell.key, stratumLabel: cell.label, position: i + 1, block: x.block, blockSize: x.blockSize, arm: x.arm, kit, envelope: `${pre}${String(i + 1).padStart(3, "0")}` });
    });
  });
  return out;
}

// Fingerprint of a sequence, to show it was not changed (and to verify it from the seed).
export const sequenceHash = (seq) => crypto.createHash("sha256").update(seq.map((s) => `${s.stratum};${s.position};${s.arm};${s.kit || ""}`).join("\n")).digest("hex");

// ---------------- package 3 (2026-11-23): minimisation and cluster randomisation

// Minimisation (Pocock and Simon, 1975): each new participant goes to the arm that keeps the groups most alike on the
// chosen factors, with probability p (the random element), otherwise to another arm at random. Imbalance for an arm =
// sum over factors (weight x range of the arms' counts at the participant's level, after adding the participant
// there, counts divided by the arm's ratio). The draws come from the trial's seed and the participant's number, so
// the allocations can be replayed and checked.
export function minimise(t, seed, previous, levels, n) {
  const arms = t.arms;
  const rng = new Rng(seed, `min:${n}`);
  if (!previous.length) {
    const bag = arms.flatMap((a, i) => Array(a.ratio).fill(i));
    return { arm: bag[rng.int(bag.length)], scores: null, how: "first participant: random" };
  }
  const scores = arms.map((_, cand) => {
    let g = 0;
    for (const f of t.strata) {
      const lv = levels[f.name];
      const counts = arms.map((a, i) => (previous.filter((p) => p.arm === i && p.levels?.[f.name] === lv).length + (i === cand ? 1 : 0)) / a.ratio);
      g += (Number(f.weight) || 1) * (Math.max(...counts) - Math.min(...counts));
    }
    return Math.round(g * 1e6) / 1e6;
  });
  const best = Math.min(...scores);
  const tied = scores.map((s, i) => (s === best ? i : -1)).filter((i) => i >= 0);
  if (tied.length === arms.length) {
    const bag = arms.flatMap((a, i) => Array(a.ratio).fill(i));
    return { arm: bag[rng.int(bag.length)], scores, how: "all arms equal: random" };
  }
  const draw = rng.int(1000000) / 1000000;
  if (draw < t.probability) return { arm: tied[rng.int(tied.length)], scores, how: `minimised (draw ${draw.toFixed(3)} < ${t.probability})` };
  const others = arms.map((_, i) => i).filter((i) => !tied.includes(i));
  return { arm: others[rng.int(others.length)], scores, how: `random element (draw ${draw.toFixed(3)} >= ${t.probability})` };
}

// Kit pools for minimisation: kits labelled in advance for each arm; each allocation takes the next kit of its arm.
export function kitPools(t, seed) {
  const out = [];
  const used = new Set();
  t.arms.forEach((a, i) => {
    const rng = new Rng(seed, `pool:${i}`);
    for (let k = 1; k <= t.listLength; k++) {
      let kit = null;
      if (t.blinded) {
        do kit = `${t.kitPrefix || "K"}-${String(rng.int(90000) + 10000)}`;
        while (used.has(kit));
        used.add(kit);
      }
      out.push({ stratum: `pool:${i}`, stratumLabel: `Kits for arm ${i + 1}`, position: k, block: null, blockSize: null, arm: i, kit, envelope: null });
    }
  });
  return out;
}

// Cluster randomisation: all clusters are allocated at once, as evenly as the ratio allows, within each cluster
// group if groups are given (stratified), by shuffling a balanced list of arms.
export function allocateClusters(t, seed) {
  const groups = [...new Set(t.clusters.map((c) => c.group || ""))];
  const out = [];
  for (const g of groups) {
    const members = t.clusters.filter((c) => (c.group || "") === g);
    const rng = new Rng(seed, `clusters:${g}`);
    const unit = t.arms.flatMap((a, i) => Array(a.ratio).fill(i));
    const list = [];
    while (list.length + unit.length <= members.length) list.push(...unit);
    const rest = rng.shuffle([...unit]).slice(0, members.length - list.length); // leftovers spread at random
    list.push(...rest);
    rng.shuffle(list);
    members.forEach((c, k) => out.push({ stratum: `cluster:${c.name}`, stratumLabel: c.name + (g ? ` (${g})` : ""), position: 1, block: null, blockSize: null, arm: list[k], kit: null, envelope: null }));
  }
  return out;
}
