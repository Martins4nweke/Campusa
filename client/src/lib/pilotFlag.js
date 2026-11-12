// 3D lab pilot (stage 108): while a student is in a running pilot, the lab needs the internet so the camera check can run.
// The server tells this browser (online) that the student is in a pilot; the flag is kept here so that, with no internet,
// the offline pass does not let a pilot student open the lab unchecked. Clearing the browser's storage clears the offline pass too.
const KEY = "ossevia_pilot_flag_v1";

export function pilotKey(student) {
  const s = student || {};
  return String(s.studentId || s.id || s.matricNumber || s.matric || "1");
}
export function setPilotFlag(key, on) {
  try {
    if (on) localStorage.setItem(KEY, key);
    else if (localStorage.getItem(KEY) === key) localStorage.removeItem(KEY);
  } catch { /* storage blocked: the offline pass cannot last either */ }
}
export function hasPilotFlag(key) {
  try { return localStorage.getItem(KEY) === key; } catch { return false; }
}
