// Self-check for the banked-days rules: node scripts/entitlementCheck.mjs
import assert from "node:assert/strict";
import { resolveAccess, addPaidDays, DAY_MS } from "../src/lib/entitlementLogic.js";
import { extraStaffMonthlyUsd } from "../src/lib/pricing.js";

const T0 = Date.UTC(2026, 10, 1);
const none = { institution: [], department: [] };
const inst = { institution: ["medvr"], department: [] };
const dept = { institution: [], department: ["medvr"] };
const mk = (days) => ({ id: "p", features: ["medvr"], remainingSec: days * 86400, clockStartedAt: null, source: "paid" });

// 1. Alone: clock starts, access allowed, days count down.
let r = resolveAccess("medvr", none, [mk(30)], T0);
assert.equal(r.allowed, true); assert.equal(r.via, "personal");
let p = r.settled[0];
r = resolveAccess("medvr", none, [p], T0 + 10 * DAY_MS);
assert.equal(Math.round(r.settled[0].remainingSec / 86400), 20);

// 2. Institution subscribes on day 10: days pause at 20 and stay 20 for 60 days.
r = resolveAccess("medvr", inst, [r.settled[0]], T0 + 10 * DAY_MS);
assert.equal(r.via, "institution"); p = r.settled[0];
assert.equal(p.clockStartedAt, null);
r = resolveAccess("medvr", inst, [p], T0 + 70 * DAY_MS);
assert.equal(Math.round(r.settled[0].remainingSec / 86400), 20);

// 3. Institution lapses on day 70: personal resumes with 20 days, runs out at day 90.
p = r.settled[0];
r = resolveAccess("medvr", none, [p], T0 + 70 * DAY_MS);
assert.equal(r.via, "personal");
r = resolveAccess("medvr", none, [r.settled[0]], T0 + 89 * DAY_MS);
assert.equal(r.allowed, true);
r = resolveAccess("medvr", none, [r.settled[0]], T0 + 91 * DAY_MS);
assert.equal(r.allowed, false); assert.equal(r.settled[0].remainingSec, 0);

// 4. Department cover pauses days too; institution + department together is fine.
r = resolveAccess("medvr", dept, [mk(5)], T0);
assert.equal(r.via, "department"); assert.equal(r.settled[0].clockStartedAt, null);

// 5. A different feature is untouched.
r = resolveAccess("pdf", inst, [mk(5)], T0);
assert.equal(r.settled[0].changed, false);

// 6. Paying again adds days.
assert.equal(addPaidDays(mk(10), 5).remainingSec, 15 * 86400);

// 7. Extra staff price is tiered and cheaper per head.
assert.deepEqual(extraStaffMonthlyUsd(500), { usd: 500, quoted: false });
assert.deepEqual(extraStaffMonthlyUsd(1500), { usd: 1200, quoted: false });
assert.equal(extraStaffMonthlyUsd(2000).quoted, true);
console.log("entitlement checks passed");