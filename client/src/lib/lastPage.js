// Return to the page you were on (2026-11-17). On phones the installed app is often closed in the background; when it
// is opened again it starts at /app, which used to send everyone to their dashboard. Now the last page is noted on
// the device (per signed-in person) and /app goes back there if it was within 12 hours. A meeting or live lecture is
// never rejoined by itself: you land on its list page with a Rejoin button.
const KEEP_MS = 12 * 3600 * 1000;
const KEY = { staff: "varsitor_last_page_staff", student: "varsitor_last_page_student" };
const REJOIN_KEY = "varsitor_rejoin";

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function personId(role) {
  const u = read(role === "staff" ? "varsitor_staff" : "varsitor_student");
  return u?.id || u?.staffId || u?.studentId || null;
}
const hasToken = (role) => {
  try {
    return !!localStorage.getItem(role === "staff" ? "varsitor_staff_token" : "varsitor_student_token");
  } catch {
    return false;
  }
};

// Pages that are rooms: where to land instead, and what the Rejoin button says.
function roomOf(path) {
  if (/^\/meet\/[^/]+/.test(path)) return { label: "the meeting" };
  if (/^\/staff\/classroom\/(live|meet)\/[^/]+/.test(path)) return { label: "your live lecture", land: "/staff/classroom" };
  if (/^\/lecture\/[^/]+\/meet/.test(path)) return { label: "the live lecture", land: "/student" };
  return null;
}
// Never remembered: sign-in and password pages, join forms, exams (they have their own resume), the start page.
const SKIP = [/^\/staff\/login/, /^\/student\/login/, /reset-password/, /^\/staff\/(forgot|signup|register)/, /^\/student\/(forgot|signup|register)/, /^\/session\//, /^\/staff\/builder/];

function roleFor(path) {
  if (path.startsWith("/student") || path.startsWith("/lecture/")) return "student";
  if (path.startsWith("/staff")) return "staff";
  if (path.startsWith("/meet/")) return hasToken("staff") ? "staff" : hasToken("student") ? "student" : null;
  return null;
}

export function rememberPage(pathname, search = "") {
  if (SKIP.some((r) => r.test(pathname))) return;
  const role = roleFor(pathname);
  if (!role || !hasToken(role)) return;
  try {
    localStorage.setItem(KEY[role], JSON.stringify({ path: pathname + (search || ""), at: Date.now(), who: personId(role) }));
  } catch {
    /* storage full or blocked */
  }
}

// Where /app should send this person: their last page (within 12 h), else their dashboard.
export function returnPathFor(role) {
  const home = role === "staff" ? "/staff" : "/student";
  const last = read(KEY[role]);
  if (!last?.path || Date.now() - last.at > KEEP_MS || (last.who && last.who !== personId(role))) return home;
  const room = roomOf(last.path.split("?")[0]);
  if (room) {
    try {
      sessionStorage.setItem(REJOIN_KEY, JSON.stringify({ path: last.path, label: room.label }));
    } catch {
      /* no Rejoin button then */
    }
    return room.land || (role === "staff" ? "/staff/meetings" : "/student/meetings");
  }
  return last.path;
}

export function takeRejoin() {
  try {
    return JSON.parse(sessionStorage.getItem(REJOIN_KEY) || "null");
  } catch {
    return null;
  }
}
export function clearRejoin() {
  try {
    sessionStorage.removeItem(REJOIN_KEY);
  } catch {
    /* ignore */
  }
}
export const isRoomPath = (p) => !!roomOf(p);
