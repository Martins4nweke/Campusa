// Author initials for a co-graded exam's coordinator view (see
// DECISIONS.md "Co-teaching: co-grading"). Confirmed with the user:
// auto-disambiguate on a collision (two "Martins Nweke"-shaped names
// both landing on "MN") rather than requiring a manual per-examiner
// tag — the second (and third, ...) colliding lecturer just gets a
// number appended.
//
// Deterministic on purpose: which lecturer gets the plain "MN" vs
// "MN2" depends only on the set of names involved, sorted
// alphabetically — never on database/query row order, so the same
// exam's questions always show the same initials across reloads
// regardless of which order rows happened to come back in.
export function computeInitials(examiners) {
  const base = (name) => {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "??";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };
  const sorted = [...examiners].sort((a, b) => String(a.full_name || "").localeCompare(String(b.full_name || "")));
  const counts = {};
  const map = {};
  for (const e of sorted) {
    const b = base(e.full_name);
    counts[b] = (counts[b] || 0) + 1;
    map[e.id] = counts[b] === 1 ? b : `${b}${counts[b]}`;
  }
  return map; // { examinerId: "MN" | "MN2" | ... }
}

// The exam-level badge (e.g. "MN-UC-MO") shown on the examiner-side exam
// list for a co-graded exam — one combined tag naming every lecturer who
// has contributed at least one question, so far (grows as more lecturers
// add questions; see DECISIONS.md "Co-teaching: co-grading badge"). Same
// alphabetical-by-name ordering and disambiguation as computeInitials,
// just joined into one string instead of returned per-examiner.
export function computeInitialsBadge(examiners) {
  if (!examiners.length) return null;
  const map = computeInitials(examiners);
  const sorted = [...examiners].sort((a, b) => String(a.full_name || "").localeCompare(String(b.full_name || "")));
  return sorted.map((e) => map[e.id]).join("-");
}
