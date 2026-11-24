// Supabase Storage access, factored as one bucket-generic implementation
// so a second private bucket (lecture-media, added for Classroom — see
// DECISIONS.md) doesn't mean copy-pasting the whole upload/sign/remove
// dance a second time. Everything below the factory is unchanged
// behavior from the original proctor-only version: private buckets,
// short-lived signed URLs on read, keys (never bare URLs) stored in the
// DB — see the original comments, preserved on makeBucket, for why.
//
// Called server-side only — SUPABASE_SERVICE_ROLE_KEY is deliberately
// the *service role* key, not the anon key, since this trusted server
// code is what's allowed to write into a private bucket; it must never
// reach the client, same trust boundary as GEMINI_API_KEY.

import { RULES, checkUpload } from "./uploadRules.js";
import { createClient } from "@supabase/supabase-js";

class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      "Media storage needs configuration. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to server/.env (or your hosting platform's environment variables) and restart the server."
    );
    this.name = "StorageNotConfiguredError";
    this.status = 503;
  }
}

// Read from process.env at call time, not import time — same reasoning
// as gemini.js's requireKey(): a key added after the server started
// (edit .env + restart) is picked up without any other code change, and
// a missing key produces one clear error instead of a confusing failure
// deep inside the Supabase client. One client is shared across every
// bucket instance below — buckets are just a `.from(name)` call away on
// the same client, no reason to open a connection per bucket.
let cachedClient = null;
let cachedForKey = null;
function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !url.trim() || !key || !key.trim()) throw new StorageNotConfiguredError();
  const cacheKey = `${url}::${key}`;
  if (!cachedClient || cachedForKey !== cacheKey) {
    cachedClient = createClient(url.trim(), key.trim(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedForKey = cacheKey;
  }
  return cachedClient;
}

const DEFAULT_SIGNED_URL_EXPIRY_SECONDS = 10 * 60; // 10 minutes — long enough to load a dashboard tile or a page thumbnail, short enough that a copied link goes stale quickly

// Builds the { uploadBuffer, signedUrl, signedUrls, removeObject } set for
// one private bucket. The bucket itself has to exist already — created
// once by hand in the Supabase dashboard (see DEPLOYMENT.md) — this code
// only ever writes into or reads out of an existing bucket, never
// creates one.
// Signed-link cache (2026-09-29 speed pass). Every page header asked
// storage for a fresh logo link, and lists re-signed the same files on
// every load — each a round trip to Supabase. A link is reused for 80% of
// its lifetime, so repeat views skip the trip AND the browser can reuse
// the image it already downloaded (same URL). Storage calls are also
// capped at 5 seconds so a slow response can't hang a page.
const SIGN_TIMEOUT_MS = 5000;
const SIGN_CACHE_MAX = 5000;
const signCache = new Map(); // `${bucket}|${expires}|${key}` -> { url, until }

function cacheGet(id) {
  const hit = signCache.get(id);
  if (!hit) return null;
  if (hit.until <= Date.now()) {
    signCache.delete(id);
    return null;
  }
  return hit.url;
}

function cacheSet(id, url, expiresInSeconds) {
  if (!url || expiresInSeconds < 120) return;
  if (signCache.size >= SIGN_CACHE_MAX) {
    // Drop the oldest tenth rather than growing without limit.
    let n = Math.ceil(SIGN_CACHE_MAX / 10);
    for (const k of signCache.keys()) {
      signCache.delete(k);
      if (--n <= 0) break;
    }
  }
  signCache.set(id, { url, until: Date.now() + expiresInSeconds * 800 });
}

function forgetKey(bucketName, key) {
  for (const k of signCache.keys()) if (k.startsWith(`${bucketName}|`) && k.endsWith(`|${key}`)) signCache.delete(k);
}

function withTimeout(promise, fallback) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), SIGN_TIMEOUT_MS))]);
}

function makeBucket(bucketName) {
  const rules = RULES[bucketName] || null; // what files this bucket accepts (lib/uploadRules.js)
  return {
    bucketName,

    // Upload a buffer (from multer's memoryStorage) to the private bucket
    // at `key`, returning that same key. The DB stores this key (not a
    // URL — see schema.sql's image_path/video_path column comments) so a
    // signed URL can be minted fresh on every read rather than one being
    // baked in and going stale.
    async uploadBuffer(key, buffer, contentType) {
      // Refuse files of the wrong type or size, and store the type we actually detected.
      if (rules) contentType = checkUpload(bucketName, buffer, contentType);
      const supabase = client();
      const doUpload = () =>
        supabase.storage
          .from(bucketName)
          .upload(key, buffer, { contentType: contentType || "application/octet-stream", upsert: true });
      let { error } = await doUpload();
      // First upload into a bucket that hasn't been created yet: create it
      // (private) and retry once, so nobody has to make buckets by hand in
      // the Supabase dashboard.
      if (error && /bucket not found/i.test(error.message || "")) {
        const created = await supabase.storage.createBucket(bucketName, { public: false });
        if (created.error && !/already exists/i.test(created.error.message || "")) {
          const wrapped = new Error(`Couldn't create the "${bucketName}" storage bucket: ${created.error.message}`);
          wrapped.status = 502;
          throw wrapped;
        }
        ({ error } = await doUpload());
      }
      if (error) {
        const wrapped = new Error(`Failed to upload to storage: ${error.message}`);
        wrapped.status = 502;
        throw wrapped;
      }
      forgetKey(bucketName, key);
      return key;
    },

    // One signed URL. Returns null (rather than throwing) on a missing
    // key or a per-object signing failure, since this is normally called
    // while building a list response where one bad/missing file
    // shouldn't 500 the whole page — the caller just shows "not
    // available" for that one item.
    async signedUrl(key, expiresInSeconds = DEFAULT_SIGNED_URL_EXPIRY_SECONDS) {
      if (!key) return null;
      const id = `${bucketName}|${expiresInSeconds}|${key}`;
      const cached = cacheGet(id);
      if (cached) return cached;
      const supabase = client();
      const result = await withTimeout(supabase.storage.from(bucketName).createSignedUrl(key, expiresInSeconds), {
        data: null,
        error: { message: "timed out" },
      });
      const { data, error } = result;
      if (error) {
        console.error(`Failed to sign storage URL for ${key} in ${bucketName}:`, error.message);
        return null;
      }
      cacheSet(id, data.signedUrl, expiresInSeconds);
      return data.signedUrl;
    },

    // Batch version — one round trip for many keys instead of N. Returns
    // a { key -> signedUrl } map; a key that fails to sign or wasn't
    // found is simply absent from the map rather than throwing.
    async signedUrls(keys, expiresInSeconds = DEFAULT_SIGNED_URL_EXPIRY_SECONDS) {
      const uniqueKeys = [...new Set((keys || []).filter(Boolean))];
      if (!uniqueKeys.length) return {};
      const map = {};
      const missing = [];
      for (const k of uniqueKeys) {
        const cached = cacheGet(`${bucketName}|${expiresInSeconds}|${k}`);
        if (cached) map[k] = cached;
        else missing.push(k);
      }
      if (!missing.length) return map;
      const supabase = client();
      const { data, error } = await withTimeout(supabase.storage.from(bucketName).createSignedUrls(missing, expiresInSeconds), {
        data: null,
        error: { message: "timed out" },
      });
      if (error) {
        console.error(`Failed to sign storage URLs in ${bucketName}:`, error.message);
        return map;
      }
      for (const entry of data || []) {
        if (entry.signedUrl && !entry.error) {
          map[entry.path] = entry.signedUrl;
          cacheSet(`${bucketName}|${expiresInSeconds}|${entry.path}`, entry.signedUrl, expiresInSeconds);
        }
      }
      return map;
    },

    // Raw bytes for a stored object — used where we need to actually
    // handle the file server-side (proxying a forced-download response
    // with the right Content-Disposition, or bundling several objects
    // into a zip) rather than just handing back a signed URL for the
    // browser to fetch directly. Throws (rather than returning null like
    // signedUrl does) since both current callers have nothing sensible
    // to do with a missing file other than 404.
    async downloadObject(key) {
      const supabase = client();
      const { data, error } = await supabase.storage.from(bucketName).download(key);
      if (error) {
        const wrapped = new Error(`Failed to download ${key} from storage: ${error.message}`);
        wrapped.status = 502;
        throw wrapped;
      }
      return Buffer.from(await data.arrayBuffer());
    },

    // Used by the retention purge job in place of fs.rm — deletes the
    // underlying object but leaves the DB row (with purged_at stamped)
    // exactly as the existing retention design already does for local
    // files.
    async removeObject(key) {
      if (!key) return;
      forgetKey(bucketName, key);
      const supabase = client();
      const { error } = await supabase.storage.from(bucketName).remove([key]);
      if (error) {
        // Non-fatal: log and continue — a purge run shouldn't abort over
        // one already-missing object.
        console.error(`Failed to remove storage object ${key} from ${bucketName}:`, error.message);
      }
    },
  };
}

// ---- Proctor media — exam-integrity surveillance media (face/screen
// snapshots, handwritten answer pages). PRIVATE bucket: none of it
// should be reachable by anyone who merely guesses or scrapes a URL. See
// DECISIONS.md "Production hosting readiness" for the one-time manual
// bucket setup this requires in the Supabase dashboard (application code
// cannot create a Storage bucket itself).
export const PROCTOR_MEDIA_BUCKET = "proctor-media";
const proctorBucket = makeBucket(PROCTOR_MEDIA_BUCKET);
export const uploadBuffer = proctorBucket.uploadBuffer;
export const signedUrl = proctorBucket.signedUrl;
export const signedUrls = proctorBucket.signedUrls;
export const downloadObject = proctorBucket.downloadObject;
export const removeObject = proctorBucket.removeObject;

// ---- Lecture media — Classroom lecture notes' attached files and
// uploaded pre-recorded videos (see DECISIONS.md "Classroom"). Same
// private-bucket-plus-signed-URL treatment as proctor media: course
// material isn't proctoring-sensitive the same way, but it's still
// institution-scoped content that shouldn't be a guessable public link.
// Needs its own one-time bucket creation in the Supabase dashboard,
// named exactly "lecture-media" (see DEPLOYMENT.md).
export const LECTURE_MEDIA_BUCKET = "lecture-media";
export const lectureMedia = makeBucket(LECTURE_MEDIA_BUCKET);

// ---- Admission documents — candidates' signed acceptance-letter scans
// (see DECISIONS.md "Phase 5"). Private bucket, same reasoning as the
// other two: a scanned document with a real name and signature on it is
// exactly the kind of thing that shouldn't be a guessable public link.
// Needs its own one-time bucket creation in the Supabase dashboard,
// named exactly "admission-documents" (see DEPLOYMENT.md).
export const ADMISSION_DOCUMENTS_BUCKET = "admission-documents";
export const admissionDocuments = makeBucket(ADMISSION_DOCUMENTS_BUCKET);

// ---- Institution assets — letterhead + VC/Registrar/Accounts
// signature images (see DECISIONS.md "Phase 5b"). Private, same as the
// other three: an institution's signature images shouldn't be a
// guessable public link either (they're exactly what a forged document
// would want to copy). Needs its own one-time bucket creation in the
// Supabase dashboard, named exactly "institution-assets" (see
// DEPLOYMENT.md).
export const INSTITUTION_ASSETS_BUCKET = "institution-assets";
export const institutionAssets = makeBucket(INSTITUTION_ASSETS_BUCKET);

// ---- Department documents — a department's own shared general
// paperwork (minutes, memos, forms), see routes/departmentDocuments.js
// and schema.sql's department_documents comment (2026-09-29). Private,
// same reasoning as the other four: gated to logged-in department
// staff, not a bare link. Needs its own one-time bucket creation in the
// Supabase dashboard, named exactly "department-documents" (see
// DEPLOYMENT.md).
export const DEPARTMENT_DOCUMENTS_BUCKET = "department-documents";
export const departmentDocuments = makeBucket(DEPARTMENT_DOCUMENTS_BUCKET);

// Jesse (review workspace) full-text PDFs (2026-11-24). Private; created automatically on the first upload.
export const REVIEW_FILES_BUCKET = "review-files";
export const reviewFiles = makeBucket(REVIEW_FILES_BUCKET);

export { StorageNotConfiguredError };
