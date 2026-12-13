// Clash resolver for a department timetable (2026-12).
//
// Two kinds of clash:
//  1. A lecturer who is on two courses that meet at the same time. In a team-taught course the lecturer is only needed in the
//     weeks the outline gives them, so most of these go away by choosing who teaches which week. Step 1 does that and
//     changes as little as possible: it keeps each lecturer's share of weeks close to what the outline already had.
//  2. What step 1 cannot fix (the same person is the only lecturer of two courses at the same time). Step 2 looks for a swap of
//     two equal-length sessions of one level, or a move to a free hour, that removes it without making a new clash.
//     Moves are suggestions unless the caller asks for them to be applied; sessions fixed by hand ("locked") never move.
//
// Pure functions: nothing here touches the database. The route applies what this returns.
import { cleanSettings, overlap, clashWhy, outlineLastWeek } from "./schedule.js";

const toMin = (x) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(x || ""));
  return m ? +m[1] * 60 + +m[2] : null;
};
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The lecturer a week gets when the timetable is added to the department (same rule as publishing).
export function weekLecturer(item, ow, week) {
  const own = ow?.lecturerId || null;
  return own || (item.lecturers.length ? item.lecturers[(week - 1) % item.lecturers.length] : null);
}

const slotsOverlap = (a, b) => a.slots.some((x) => b.slots.some((y) => overlap(x, y)));

// The model: who teaches which week of which course, and which pairs of courses meet at the same time.
function buildModel(items, settings, outlines, own = items.length) {
  const n = items.length;
  const lasts = items.map((it) => outlineLastWeek(outlines.get(it.courseId)));
  const W = Math.max(settings.weeks, ...lasts.map((x) => x || 0)); // each course runs to its own outline's last week
  const assign = [], cand = [], orig = [];
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const ow = new Map((outlines.get(it.courseId) || []).map((w) => [Number(w.week), w]));
    const hasOutline = ow.size > 0;
    const team = new Set(it.lecturers);
    for (const w of ow.values()) if (w.lecturerId) team.add(w.lecturerId);
    const a = [null], c = [null];
    for (let w = 1; w <= W; w++) {
      if (w > (lasts[i] || settings.weeks)) { a.push(null); c.push([]); continue; }
      const cur = weekLecturer(it, ow.get(w), w);
      a.push(cur);
      // only a week that exists in the outline can carry a chosen lecturer; others keep the rotation
      c.push(hasOutline && ow.has(w) && team.size > 1 ? [...team] : cur ? [cur] : []);
    }
    assign.push(a);
    cand.push(c);
    orig.push([...a]);
  }
  const pairs = [];
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if ((i < own || j < own) && slotsOverlap(items[i], items[j])) {
        pairs.push([i, j]);
        adj[i].push(j);
        adj[j].push(i);
      }
  return { W, n, assign, cand, orig, pairs, adj };
}
const countClashes = (m) => {
  let k = 0;
  for (const [i, j] of m.pairs) for (let w = 1; w <= m.W; w++) if (m.assign[i][w] && m.assign[i][w] === m.assign[j][w]) k++;
  return k;
};
// How far each lecturer's number of weeks has drifted from what the outline had (editable weeks only).
const driftOf = (m) => {
  let d = 0;
  for (let i = 0; i < m.n; i++) {
    const a = new Map(), b = new Map();
    for (let w = 1; w <= m.W; w++)
      if (m.cand[i][w].length > 1) {
        a.set(m.assign[i][w], (a.get(m.assign[i][w]) || 0) + 1);
        b.set(m.orig[i][w], (b.get(m.orig[i][w]) || 0) + 1);
      }
    for (const k of new Set([...a.keys(), ...b.keys()])) d += Math.abs((a.get(k) || 0) - (b.get(k) || 0));
  }
  return d / 2;
};
const pain = (m) => 1000 * countClashes(m) + 12 * driftOf(m);
// weeks that cannot be helped even by re-choosing: both courses have only the same one lecturer that week
const forcedClashes = (m) => {
  let k = 0;
  for (const [i, j] of m.pairs)
    for (let w = 1; w <= m.W; w++) {
      const a = m.cand[i][w], b = m.cand[j][w];
      if (a.length === 1 && b.length === 1 && a[0] === b[0]) k++;
    }
  return k;
};

// Step 1: choose who teaches each week. Simulated annealing; clashes cost most, then changes, then drifting from the outline's shares.
function optimise(m, { iters = 60000, seed = 1 } = {}) {
  const R = rng(seed);
  const counts = m.assign.map((a, i) => {
    const c = new Map();
    for (let w = 1; w <= m.W; w++) if (a[w]) c.set(a[w], (c.get(a[w]) || 0) + 1);
    return c;
  });
  const oc = m.orig.map((a) => {
    const c = new Map();
    for (let w = 1; w <= m.W; w++) if (a[w]) c.set(a[w], (c.get(a[w]) || 0) + 1);
    return c;
  });
  const clashAt = (i, w, l) => {
    let k = 0;
    for (const j of m.adj[i]) if (m.assign[j][w] === l) k++;
    return k;
  };
  const movable = [];
  for (let i = 0; i < m.n; i++) for (let w = 1; w <= m.W; w++) if (m.cand[i][w].length > 1) movable.push([i, w]);
  if (!movable.length) return;
  const drift = (i, l) => Math.abs((counts[i].get(l) || 0) - (oc[i].get(l) || 0));
  for (let it = 0; it < iters; it++) {
    const [i, w] = movable[Math.floor(R() * movable.length)];
    const old = m.assign[i][w];
    const opts = m.cand[i][w];
    const next = opts[Math.floor(R() * opts.length)];
    if (next === old) continue;
    const dClash = clashAt(i, w, next) - clashAt(i, w, old);
    const before = drift(i, next) + drift(i, old);
    counts[i].set(old, (counts[i].get(old) || 0) - 1);
    counts[i].set(next, (counts[i].get(next) || 0) + 1);
    const after = drift(i, next) + drift(i, old);
    const dChange = (next !== m.orig[i][w] ? 1 : 0) - (old !== m.orig[i][w] ? 1 : 0);
    const delta = 1000 * dClash + 3 * (after - before) + 5 * dChange;
    const T = Math.max(0.05, 3 * (1 - it / iters));
    if (delta <= 0 || R() < Math.exp(-delta / T)) m.assign[i][w] = next;
    else {
      counts[i].set(old, (counts[i].get(old) || 0) + 1);
      counts[i].set(next, (counts[i].get(next) || 0) - 1);
    }
  }
  // tidy: any clash a single change can still remove
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const [i, w] of movable) {
      const cur = m.assign[i][w];
      const ck = clashAt(i, w, cur);
      if (!ck) continue;
      const best = m.cand[i][w].map((l) => [clashAt(i, w, l), l]).sort((a, b) => a[0] - b[0])[0];
      if (best[0] < ck) {
        m.assign[i][w] = best[1];
        moved = true;
      }
    }
    if (!moved) break;
  }
}

const cloneModel = (m) => ({ ...m, assign: m.assign.map((a) => [...a]) });

// ---- step 2: slot moves
const hardClash = (items, i, slot, ignoreIdx) => {
  for (let j = 0; j < items.length; j++)
    for (const s of items[j].slots) {
      if (j === i && s === ignoreIdx) continue;
      const why = clashWhy(items[i], slot, items[j], s);
      if (why && why.some((x) => x !== "same lecturer")) return true;
    }
  return false;
};
function candidateMoves(items, settings, i, k, own = items.length) {
  const it = items[i], s = it.slots[k];
  const out = [];
  const dayStart = toMin(settings.dayStart), dayEnd = toMin(settings.dayEnd);
  const brk = settings.breakStart ? [toMin(settings.breakStart), toMin(settings.breakEnd)] : null;
  // (a) swap with an equal-length unlocked session of the same level
  for (let j = 0; j < own; j++) {
    if (j === i || items[j].level !== it.level || (items[j].group || "") !== (it.group || "")) continue;
    items[j].slots.forEach((t, l) => {
      if (t.locked || t.len !== s.len) return;
      out.push({ kind: "swap", i, k, j, l });
    });
  }
  // (b) move to a free time
  for (const day of settings.days)
    for (let start = dayStart; start + s.len <= dayEnd; start += settings.slotMinutes) {
      if (brk && start < brk[1] && brk[0] < start + s.len) continue;
      if (day === s.day && start === s.start) continue;
      out.push({ kind: "move", i, k, to: { day, start } });
    }
  return out;
}
function applyMove(items, mv) {
  const next = items.map((it) => ({ ...it, slots: it.slots.map((x) => ({ ...x })) }));
  if (mv.kind === "swap") {
    const a = next[mv.i].slots[mv.k], b = next[mv.j].slots[mv.l];
    const ad = { day: a.day, start: a.start }, bd = { day: b.day, start: b.start };
    Object.assign(a, bd, { locked: false });
    Object.assign(b, ad, { locked: false });
  } else Object.assign(next[mv.i].slots[mv.k], mv.to, { locked: false });
  return next;
}
function moveIsClean(items, mv) {
  const next = applyMove(items, mv);
  const touched = mv.kind === "swap" ? [[mv.i, mv.k], [mv.j, mv.l]] : [[mv.i, mv.k]];
  return touched.every(([i, k]) => !hardClash(next, i, next[i].slots[k], next[i].slots[k]));
}

const describeSlot = (s) => ({ day: s.day, start: s.start, len: s.len });

// items: cleaned timetable items; outlines: Map(courseId -> weeks[{week, topic, lecturerId}]); opts: { allowMoves, pins:Set("courseId|week"), seed }
export function resolve(items0, settings0, outlines, opts = {}) {
  const settings = cleanSettings(settings0);
  // sessions of the institution's other timetables (other programmes) are fixed: a lecturer cannot be in two places across them
  const own = items0.length;
  let items = [...items0, ...(opts.extraItems || [])].map((it) => ({ ...it, slots: it.slots.map((s) => ({ ...s })) }));
  const pins = opts.pins || new Set();
  const fixed = opts.fixedCourses || new Set();
  const isPinned = (it, w) => pins.has(`${it.courseId}|${w}`) || fixed.has(it.courseId);
  const build = () => {
    const m = buildModel(items, settings, outlines, own);
    for (let i = 0; i < m.n; i++) for (let w = 1; w <= m.W; w++) if (i >= own || isPinned(items[i], w) && m.cand[i][w].length > 1) m.cand[i][w] = [m.assign[i][w]];
    return m;
  };
  const base = build();
  const before = { clashes: countClashes(base), forced: forcedClashes(base) };

  const slotChanges = [];
  let m = cloneModel(base);
  optimise(m, { seed: opts.seed || 1 });
  let remaining = countClashes(m);

  // Step 2: for what step 1 could not remove, or could only remove by moving a lecturer's weeks away from the outline's shares
  const suggestions = [];
  const pinFix = (mm, its) => {
    for (let a = 0; a < mm.n; a++) for (let w = 1; w <= mm.W; w++) if (a >= own || isPinned(its[a], w) && mm.cand[a][w].length > 1) mm.cand[a][w] = [mm.assign[a][w]];
  };
  let curPain = pain(m);
  const trouble = () => {
    const set = new Set();
    for (const [i, j] of m.pairs) for (let w = 1; w <= m.W; w++) if (m.assign[i][w] && m.assign[i][w] === m.assign[j][w]) (set.add(i), set.add(j));
    for (let i = 0; i < m.n; i++) for (let w = 1; w <= m.W; w++) if (m.cand[i][w].length > 1 && m.assign[i][w] !== m.orig[i][w]) set.add(i);
    return [...set];
  };
  if (curPain >= 12) {
    for (let round = 0; round < (opts.maxMoves ?? 6) && curPain >= 12; round++) {
      let best = null;
      for (const i of trouble().filter((x) => x < own)) {
        items[i].slots.forEach((s, k) => {
          if (s.locked) return;
          for (const mv of candidateMoves(items, settings, i, k, own)) {
            if (mv.kind === "swap" && items[mv.j].slots[mv.l].locked) continue;
            if (!moveIsClean(items, mv)) continue;
            const trial = applyMove(items, mv);
            const tm = buildModel(trial, settings, outlines, own);
            pinFix(tm, trial);
            optimise(tm, { iters: 2500, seed: 3 });
            const p = pain(tm) + (mv.kind === "swap" ? 0 : 3); // prefer a swap to moving into a free hour
            if (p < curPain - 5 && (!best || p < best.p)) best = { mv, p, left: countClashes(tm) };
          }
        });
      }
      if (!best) break;
      const mv = best.mv;
      const from = describeSlot(items[mv.i].slots[mv.k]);
      const partner = mv.kind === "swap" ? { key: items[mv.j].key, code: items[mv.j].code, slot: mv.l, from: describeSlot(items[mv.j].slots[mv.l]) } : null;
      const rec = { kind: mv.kind, key: items[mv.i].key, code: items[mv.i].code, slot: mv.k, from, to: mv.kind === "swap" ? describeSlot(items[mv.j].slots[mv.l]) : { ...from, ...mv.to }, with: partner, clashesLeft: best.left };
      if (opts.allowMoves) {
        items = applyMove(items, mv);
        m = buildModel(items, settings, outlines, own);
        pinFix(m, items);
        optimise(m, { seed: opts.seed || 1 });
        curPain = pain(m);
        remaining = countClashes(m);
        slotChanges.push(rec);
      } else {
        suggestions.push(rec);
        break; // preview: show the best first move; once it is applied the next one is worked out again
      }
    }
  }

  const weekChanges = [];
  const shares = [];
  for (let i = 0; i < own; i++) {
    const it = items[i];
    let changed = false;
    for (let w = 1; w <= m.W; w++)
      if (m.assign[i][w] !== base.orig[i][w] && m.cand[i][w].length > 1) {
        weekChanges.push({ courseId: it.courseId, key: it.key, code: it.code, week: w, from: base.orig[i][w], to: m.assign[i][w] });
        changed = true;
      }
    if (changed) {
      const cnt = (a) => {
        const c = {};
        for (let w = 1; w <= m.W; w++) if (a[w] && m.cand[i][w].length > 1) c[a[w]] = (c[a[w]] || 0) + 1;
        return c;
      };
      shares.push({ courseId: it.courseId, code: it.code, before: cnt(base.orig[i]), after: cnt(m.assign[i]) });
    }
  }
  // what is still wrong, for the coordinator
  const left = [];
  for (const [i, j] of m.pairs) {
    const weeks = [];
    let who = null;
    for (let w = 1; w <= m.W; w++) if (m.assign[i][w] && m.assign[i][w] === m.assign[j][w]) (weeks.push(w), (who = m.assign[i][w]));
    if (weeks.length) left.push({ a: items[i].code, b: items[j].code, aKey: items[i].key, bKey: items[j].key, lecturerId: who, weeks });
  }
  return { items: items.slice(0, own), weekChanges, slotChanges, suggestions, shares, remaining: left, before, after: { clashes: countClashes(m), forced: forcedClashes(m) } };
}

// For the timetable view: for each pair of courses clashing only on a shared lecturer, in how many weeks it really happens.
export function weekClashCounts(items, settings0, outlines) {
  const settings = cleanSettings(settings0);
  const m = buildModel(items, settings, outlines);
  const out = new Map();
  for (const [i, j] of m.pairs) {
    let k = 0;
    for (let w = 1; w <= m.W; w++) if (m.assign[i][w] && m.assign[i][w] === m.assign[j][w]) k++;
    out.set(`${items[i].key}|${items[j].key}`, k);
    out.set(`${items[j].key}|${items[i].key}`, k);
  }
  return out;
}
