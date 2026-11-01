// Who may use an add-on, and the "banked days" rule (2026-11-01). Pure functions, no database:
// every decision is made from the facts passed in, so it can be tested on its own.
//
// Cover comes from three places: the institution's plan, the lecturer's department plan, or the
// person's own paid / trial entitlement. Higher cover wins. While a person is covered from above,
// their own paid days PAUSE (they are "banked") and start counting down again if that cover ends.
//
// A personal entitlement stores `remainingSec` (paid time left) and `clockStartedAt` (ms) which is
// set only while the clock is running. Nothing needs a daily job: every check settles the clock.

export const DAY_MS = 86_400_000;

// ent: { remainingSec, clockStartedAt }  covered: true when institution/department already covers.
// Returns the settled entitlement and whether the person's OWN plan is giving access right now.
export function settleEntitlement(ent, covered, now = Date.now()) {
  let remainingSec = Math.max(0, Number(ent?.remainingSec) || 0);
  let clock = ent?.clockStartedAt ? Number(new Date(ent.clockStartedAt).getTime()) : null;
  if (clock !== null) {
    const elapsed = Math.max(0, Math.floor((now - clock) / 1000));
    remainingSec = Math.max(0, remainingSec - elapsed);
    clock = null; // everything up to now has been counted
  }
  if (!covered && remainingSec > 0) clock = now; // running: nobody else is covering them
  const active = !covered && remainingSec > 0;
  return { remainingSec, clockStartedAt: clock, active, endsAt: active ? now + remainingSec * 1000 : null };
}

// feature: "medvr" | "meetings" | "pdf"
// layers:  { institution: [features], department: [features] }  (what each covering plan includes)
// personal: array of personal entitlements, each { features, remainingSec, clockStartedAt, source }
// Returns { allowed, via, settled } where settled lists the personal entitlements with updated clocks.
export function resolveAccess(feature, layers, personal, now = Date.now()) {
  const inst = (layers?.institution || []).includes(feature);
  const dept = (layers?.department || []).includes(feature);
  const covered = inst || dept;
  // Only ONE of a person's own entitlements counts down at a time: a free trial is used up first, then
  // paid or granted days. (Without this, paying during the trial would burn both at once.)
  const order = (personal || []).map((p, i) => i).sort((x, y) => {
    const tx = personal[x].source === "trial" ? 0 : 1;
    const ty = personal[y].source === "trial" ? 0 : 1;
    return tx - ty || x - y;
  });
  const out = new Array((personal || []).length);
  let blocked = covered;
  for (const i of order) {
    const p = personal[i];
    const bears = (p.features || []).includes(feature);
    // An entitlement that does not include this feature is left exactly as it is.
    if (!bears) {
      out[i] = { ...p, active: false, changed: false };
      continue;
    }
    const s = settleEntitlement(p, blocked, now);
    if (s.active) blocked = true; // the ones after this wait their turn
    const changed = s.remainingSec !== Number(p.remainingSec) || (s.clockStartedAt ?? null) !== (p.clockStartedAt ? new Date(p.clockStartedAt).getTime() : null);
    out[i] = { ...p, remainingSec: s.remainingSec, clockStartedAt: s.clockStartedAt, active: s.active, endsAt: s.endsAt, changed };
  }
  const settled = out;
  const personalActive = settled.some((p) => p.active);
  const via = inst ? "institution" : dept ? "department" : personalActive ? "personal" : null;
  return { allowed: covered || personalActive, via, settled };
}

// Adds paid time to a personal entitlement (a payment, a top-up of days, or a grant).
export function addPaidDays(ent, days) {
  return { ...ent, remainingSec: Math.max(0, Number(ent?.remainingSec) || 0) + Math.round(days * 86_400) };
}

// Short sentence for the "My subscription" page.
export function describeCover(result, now = Date.now()) {
  const p = result.settled.find((x) => x.active) || result.settled.find((x) => x.remainingSec > 0);
  const banked = p ? Math.ceil(p.remainingSec / 86_400) : 0;
  if (result.via === "institution") return banked ? `Covered by your institution. ${banked} paid days saved.` : "Covered by your institution.";
  if (result.via === "department") return banked ? `Covered by your department. ${banked} paid days saved.` : "Covered by your department.";
  if (result.via === "personal") return `Your own plan: ${banked} days left.`;
  return banked ? `Not covered. ${banked} paid days saved.` : "Not covered.";
}