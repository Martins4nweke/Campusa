// Self-check for the timetable clash resolver: node scripts/resolveCheck.mjs
import assert from "node:assert/strict";
import { resolve, weekClashCounts } from "../src/lib/timetable/resolve.js";
const S = { startDate: "2027-01-05", weeks: 6, holidays: [], days: [1, 2, 3, 4, 5], dayStart: "08:00", dayEnd: "18:00", breakStart: "13:00", breakEnd: "14:00", slotMinutes: 60, sessionHours: 2 };
const it = (key, level, lecturers, slots) => ({ key, courseId: key, code: key, level, group: "", lecturers, hoursPerWeek: slots.length, sessionHours: null, venue: "", slots: slots.map(([day, h]) => ({ day, start: h * 60, len: 60, venue: "", locked: false })) });
const outline = (rot) => Array.from({ length: 6 }, (_, k) => ({ week: k + 1, topic: "t", lecturerId: rot[k % rot.length] }));

// 1. two team courses at the same hour sharing A and B: weeks can be shared out so nobody overlaps
let items = [it("X", 400, ["A", "B"], [[1, 9]]), it("Y", 400, ["A", "B"], [[1, 9]])];
// (same level at the same hour is a hard clash, so use two levels)
items[1].level = 500;
let outlines = new Map([["X", outline(["A", "B"])], ["Y", outline(["A", "B"])]]); // both A in week 1, B in week 2...: 6 clashes
assert.equal(weekClashCounts(items, S, outlines).get("X|Y"), 6);
let r = resolve(items, S, outlines, {});
assert.equal(r.after.clashes, 0, "weekly assignment removes every clash");
assert.ok(r.weekChanges.length > 0 && r.weekChanges.length <= 6);
assert.equal(r.slotChanges.length, 0);

// 2. a pinned week stays put
outlines = new Map([["X", outline(["A", "B"])], ["Y", outline(["A", "B"])]]);
r = resolve(items, S, outlines, { pins: new Set(["X|1"]) });
assert.ok(!r.weekChanges.some((c) => c.courseId === "X" && c.week === 1), "pinned week is not changed");

// 3. one lecturer alone on two courses at the same hour cannot be fixed by weeks: a swap is suggested, applied only when asked
items = [it("P", 400, ["A"], [[1, 9]]), it("Q", 500, ["A"], [[1, 9]]), it("R", 500, ["C"], [[2, 10]])];
outlines = new Map([["P", outline(["A"])], ["Q", outline(["A"])], ["R", outline(["C"])]]);
r = resolve(items, S, outlines, {});
assert.equal(r.after.clashes, 6);
assert.equal(r.slotChanges.length, 0, "nothing moves unless asked");
assert.equal(r.suggestions.length, 1, "a move is suggested");
r = resolve(items, S, outlines, { allowMoves: true });
assert.equal(r.after.clashes, 0, "the move removes the clash");
assert.equal(r.slotChanges.length, 1);

// 4. sessions fixed by hand never move
items = [it("P", 400, ["A"], [[1, 9]]), it("Q", 500, ["A"], [[1, 9]])];
items[0].slots[0].locked = true;
items[1].slots[0].locked = true;
r = resolve(items, S, new Map([["P", outline(["A"])], ["Q", outline(["A"])]]), { allowMoves: true });
assert.equal(r.slotChanges.length, 0);
assert.equal(r.remaining.length, 1);

// 5. courses the person does not manage keep their lecturers
items = [it("X", 400, ["A", "B"], [[1, 9]]), it("Y", 500, ["A", "B"], [[1, 9]])];
r = resolve(items, S, new Map([["X", outline(["A", "B"])], ["Y", outline(["A", "B"])]]), { fixedCourses: new Set(["X", "Y"]) });
assert.equal(r.weekChanges.length, 0);
console.log("resolver checks passed");
