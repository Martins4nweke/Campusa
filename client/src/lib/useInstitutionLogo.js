import { useEffect, useState } from "react";
import { getToken as getStaffToken, getStoredStaff, staffApi } from "./staffApi.js";
import { getStudentToken, studentApi } from "./studentApi.js";

/*
 * Institution logo loader
 *
 * IMPORTANT:
 * - This is a multi-tenant application.
 * - The logo must belong to the currently authenticated institution.
 * - We do NOT use a generic "last logo" fallback because that can
 *   display Institution A's logo while viewing Institution B.
 *
 * The server provides an institution-specific, versioned logo path:
 *
 *   /logo/:institutionId?v=<version>
 *
 * The version changes when the institution replaces its logo.
 * This allows the browser to cache the image for a long period while
 * still obtaining the new image after the logo is changed.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";

/*
 * In-memory cache for the current browser session.
 *
 * Separated by authenticated user type, and each entry remembers the
 * login token it was loaded for ({ token, logo }). Signing in as someone
 * from a different university in the same tab therefore never reuses the
 * previous university's logo.
 */
let memo = {
  staff: undefined,
  student: undefined,
};

/*
 * Convert a server-returned logo path into a usable browser URL.
 *
 * Supported server responses:
 *
 *   { path: "/logo/123?v=..." }
 *   { url: "/logo/123?v=..." }
 *
 * Also supports an already absolute URL.
 */
function toUrl(value) {
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  if (value.startsWith("/")) {
    return `${BASE}${value}`;
  }

  return `${BASE}/${value}`;
}

/*
 * Determine which authenticated portal is currently active.
 *
 * Returns null (= no logo) when nobody is signed in, and also for the
 * platform admin: that account belongs to the platform, not to any one
 * university, so it must never show a university's logo.
 */
function currentSession() {
  const staffToken = getStaffToken();
  if (staffToken) {
    if (getStoredStaff()?.isPlatformAdmin) return null;
    return { kind: "staff", token: staffToken };
  }
  const studentToken = getStudentToken();
  if (studentToken) return { kind: "student", token: studentToken };
  return null;
}

/*
 * Get the institution logo for the currently authenticated
 * institution. Pass { enabled: false } on public pages (home, login) to
 * skip the lookup entirely.
 */
export function useInstitutionLogo({ enabled = true } = {}) {
  const session = enabled ? currentSession() : null;
  const kind = session ? session.kind : null;
  const token = session ? session.token : null;

  const [logo, setLogo] = useState(() => {
    if (!kind) return null;

    if (memo[kind] !== undefined && memo[kind].token === token) {
      return memo[kind].logo;
    }

    return null;
  });

  useEffect(() => {
    if (!kind) {
      setLogo(null);
      return undefined;
    }

    /*
     * Already loaded for this same login during this browser session.
     */
    if (memo[kind] !== undefined && memo[kind].token === token) {
      setLogo(memo[kind].logo);
      return undefined;
    }

    let cancelled = false;

    const api = kind === "staff" ? staffApi : studentApi;

    api
      .getInstitutionLogo()
      .then((data) => {
        if (cancelled) return;

        /*
         * Different versions of the API may return different
         * property names. Support all known forms.
         */
        const rawPath =
          data?.path ??
          data?.url ??
          data?.logoPath ??
          data?.logoUrl ??
          null;

        const resolvedLogo = toUrl(rawPath);

        memo[kind] = { token, logo: resolvedLogo };

        if (!cancelled) {
          setLogo(resolvedLogo);
        }
      })
      .catch((error) => {
        /*
         * A missing/unavailable logo must NEVER make the
         * institution dashboard fail to load.
         */
        console.warn("Institution logo could not be loaded:", error);

        memo[kind] = { token, logo: null };

        if (!cancelled) {
          setLogo(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [kind, token]);

  return logo;
}

/*
 * Convert a server-provided logo path to a complete URL.
 *
 * Example:
 *
 *   /logo/abc123?v=1727690000
 *
 * becomes:
 *
 *   /api/logo/abc123?v=1727690000
 */
export function logoSrc(path) {
  return toUrl(path);
}

/*
 * Clear the in-memory logo cache.
 *
 * Call this after logout or when the application explicitly
 * changes institution context.
 */
export function clearInstitutionLogoCache() {
  memo = {
    staff: undefined,
    student: undefined,
  };
}