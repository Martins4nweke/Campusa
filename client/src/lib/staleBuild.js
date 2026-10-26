// When Varsitor is updated while a page stays open (a live lecture is never reloaded for an update), the parts
// of the app that load on demand (3D lab, PDF reader) belong to the old version and are no longer on the
// server. Loading them then fails. This tells the update bar to offer a reload instead of failing silently.
export function reportStaleBuild() {
  try {
    window.dispatchEvent(new Event("varsitor:stale"));
  } catch {
    /* no window (tests) */
  }
}

/** A dynamic import that reports an outdated page when it cannot be loaded. */
export function importOrStale(load) {
  return load().catch((e) => {
    reportStaleBuild();
    throw e;
  });
}
