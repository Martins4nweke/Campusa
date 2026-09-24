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
function makeBucket(bucketName) {
  return {
    bucketName,

    // Upload a buffer (from multer's memoryStorage) to the private bucket
    // at `key`, returning that same key. The DB stores this key (not a
    // URL — see schema.sql's image_path/video_path column comments) so a
    // signed URL can be minted fresh on every read rather than one being
    // baked in and going stale.
    async uploadBuffer(key, buffer, contentType) {
      const supabase = client();
      const { error } = await supabase.storage
        .from(bucketName)
        .upload(key, buffer, { contentType: contentType || "application/octet-stream", upsert: true });
      if (error) {
        const wrapped = new Error(`Failed to upload to storage: ${error.message}`);
        wrapped.status = 502;
        throw wrapped;
      }
      return key;
    },

    // One signed URL. Returns null (rather than throwing) on a missing
    // key or a per-object signing failure, since this is normally called
    // while building a list response where one bad/missing file
    // shouldn't 500 the whole page — the caller just shows "not
    // available" for that one item.
    async signedUrl(key, expiresInSeconds = DEFAULT_SIGNED_URL_EXPIRY_SECONDS) {
      if (!key) return null;
      const supabase = client();
      const { data, error } = await supabase.storage.from(bucketName).createSignedUrl(key, expiresInSeconds);
      if (error) {
        console.error(`Failed to sign storage URL for ${key} in ${bucketName}:`, error.message);
        return null;
      }
      return data.signedUrl;
    },

    // Batch version — one round trip for many keys instead of N. Returns
    // a { key -> signedUrl } map; a key that fails to sign or wasn't
    // found is simply absent from the map rather than throwing.
    async signedUrls(keys, expiresInSeconds = DEFAULT_SIGNED_URL_EXPIRY_SECONDS) {
      const uniqueKeys = [...new Set((keys || []).filter(Boolean))];
      if (!uniqueKeys.length) return {};
      const supabase = client();
      const { data, error } = await supabase.storage.from(bucketName).createSignedUrls(uniqueKeys, expiresInSeconds);
      if (error) {
        console.error(`Failed to sign storage URLs in ${bucketName}:`, error.message);
        return {};
      }
      const map = {};
      for (const entry of data || []) {
        if (entry.signedUrl && !entry.error) map[entry.path] = entry.signedUrl;
      }
      return map;
    },

    // Used by the retention purge job in place of fs.rm — deletes the
    // underlying object but leaves the DB row (with purged_at stamped)
    // exactly as the existing retention design already does for local
    // files.
    async removeObject(key) {
      if (!key) return;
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

export { StorageNotConfiguredError };
