// Welcome videos made by VideoScript for a new institution (Platform admin -> Welcome videos).
//
// Varsitor (the live site) only SENDS an order to VideoScript: which tutorials, the institution's names, its logo
// and the languages. VideoScript films the tutorials on its own DEMO copy of Varsitor, never on this site, so
// nothing here touches the institution's real data. The only thing this adds to the database is the small
// institution_welcome_videos table below, which remembers each order and its links.
//
// Settings (server .env / Render environment variables). Leave VIDEOSCRIPT_URL empty and the feature is off.
//   VIDEOSCRIPT_URL              VideoScript's address, e.g. http://localhost:4300 (or its hosted address)
//   VIDEOSCRIPT_API_KEY          the key made in VideoScript -> Settings -> API keys (vs_...)
//   VIDEOSCRIPT_SIGNING_SECRET   the signing secret shown with it (whsec_...), to check "video ready" messages
//   VIDEOSCRIPT_VIDEOS           the tutorials to make, comma-separated VideoScript video names
//                                (e.g. show-how-the-admission-office-sets-up-an.json,how-a-lecturer-sets-up-an-exam.json)
//                                RULES for this list:
//                                - words that say the demo institution's names (VIDEOSCRIPT_TEMPLATE_NAME /
//                                  VIDEOSCRIPT_TEMPLATE_SHORT, exact capital letters) change in the narration;
//                                  the SCREENS change because VideoScript's reset runs dressDemoInstitution.js on the
//                                  demo copy first, so a video whose narration never says the name still works;
//                                - one finished video per topic: not partial-* or needs-review-*, and not older
//                                  repeats (-2, -3 ...): every institution gets the video named here;
//                                - not videos planned for another institution (e.g. a St Luke video): they were
//                                  filmed on other demo data, so their copies would show the wrong institution;
//                                - to check one: VideoScript -> Edit & preview -> Copy with other names shows how
//                                  many places each name changes, without making anything.
//   VIDEOSCRIPT_TEMPLATE_NAME    the demo institution's full name in those tutorials
//                                (default: David Umahi Federal University of Health Sciences)
//   VIDEOSCRIPT_TEMPLATE_SHORT   its short name (default: DUFUHS)
//   VARSITOR_API_PUBLIC_URL      this server's public address, for the "video ready" message
//                                (e.g. https://varsitor-api.onrender.com). Optional: without it, the panel
//                                checks progress itself when opened.
//   VIDEOSCRIPT_AUTO             "on" to order the videos automatically when a platform admin adds an institution
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { institutionAssets } from "./storage.js";

export function videoscriptConfig() {
  const url = (process.env.VIDEOSCRIPT_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.VIDEOSCRIPT_API_KEY || "").trim();
  const videos = (process.env.VIDEOSCRIPT_VIDEOS || "").split(",").map((v) => v.trim()).filter(Boolean);
  return {
    url,
    key,
    secret: (process.env.VIDEOSCRIPT_SIGNING_SECRET || "").trim(),
    videos,
    templateName: (process.env.VIDEOSCRIPT_TEMPLATE_NAME || "David Umahi Federal University of Health Sciences").trim(),
    templateShort: (process.env.VIDEOSCRIPT_TEMPLATE_SHORT || "DUFUHS").trim(),
    publicUrl: (process.env.VARSITOR_API_PUBLIC_URL || "").trim().replace(/\/+$/, ""),
    configured: !!(url && key && videos.length),
  };
}

let tableReady = null;
export function ensureWelcomeVideoTable() {
  if (!tableReady) {
    tableReady = pool.query(`CREATE TABLE IF NOT EXISTS institution_welcome_videos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      order_id TEXT NOT NULL UNIQUE,
      video TEXT NOT NULL,
      languages TEXT[] NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'queued',
      watch_url TEXT,
      ready_languages TEXT[] NOT NULL DEFAULT '{}',
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`).catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

async function vs(path, options = {}) {
  const c = videoscriptConfig();
  if (!c.url || !c.key) throw new Error("VideoScript is not set up (VIDEOSCRIPT_URL and VIDEOSCRIPT_API_KEY).");
  let res;
  try {
    res = await fetch(`${c.url}${path}`, { ...options, headers: { Authorization: `Bearer ${c.key}`, "Content-Type": "application/json", ...(options.headers || {}) }, signal: AbortSignal.timeout(30000) });
  } catch (err) {
    throw new Error(`VideoScript could not be reached at ${c.url} (${err.message}). Is it running?`);
  }
  return res;
}
async function vsJson(path, options) {
  const res = await vs(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `VideoScript answered ${res.status}.`);
  return data;
}

function typeFor(key) {
  const k = String(key).toLowerCase();
  if (k.endsWith(".png")) return "image/png";
  if (k.endsWith(".jpg") || k.endsWith(".jpeg")) return "image/jpeg";
  if (k.endsWith(".svg")) return "image/svg+xml";
  if (k.endsWith(".webp")) return "image/webp";
  return "";
}

const LANGUAGES = ["en", "yo", "ig", "ha", "fr", "pcm", "sw", "ar", "pt"];
export const welcomeLanguages = () => LANGUAGES;

/** Sends one order per tutorial for this institution. Returns the rows saved. */
export async function orderWelcomeVideos(institutionId, { languages = ["en"], background, accent } = {}) {
  const c = videoscriptConfig();
  if (!c.configured) throw new Error("Welcome videos are not set up yet: add VIDEOSCRIPT_URL, VIDEOSCRIPT_API_KEY and VIDEOSCRIPT_VIDEOS to the server settings.");
  await ensureWelcomeVideoTable();
  const inst = (await pool.query("SELECT id, name, short_name, logo_key FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!inst) throw new Error("Institution not found.");
  const langs = [...new Set((Array.isArray(languages) && languages.length ? languages : ["en"]).map(String))].filter((l) => LANGUAGES.includes(l)).slice(0, 5);
  if (!langs.length) throw new Error("Choose at least one language.");

  const names = [{ from: c.templateName, to: inst.name }];
  if (inst.short_name && c.templateShort) names.push({ from: c.templateShort, to: inst.short_name });
  const brand = {};
  if (/^#[0-9a-f]{6}$/i.test(background || "")) brand.background = background;
  if (/^#[0-9a-f]{6}$/i.test(accent || "")) brand.accent = accent;
  if (inst.logo_key && typeFor(inst.logo_key)) {
    try {
      const buf = await institutionAssets.downloadObject(inst.logo_key);
      if (buf && buf.length <= 2 * 1024 * 1024) brand.logo = `data:${typeFor(inst.logo_key)};base64,${Buffer.from(buf).toString("base64")}`;
    } catch {
      // No logo is better than no video: the videos are made with the usual look.
    }
  }

  const saved = [];
  for (const video of c.videos) {
    const body = { video, names, languages: langs, reference: inst.id };
    if (Object.keys(brand).length) body.brand = brand;
    if (c.publicUrl) body.webhook = `${c.publicUrl}/api/videoscript/webhook`;
    const order = await vsJson("/v1/orders", { method: "POST", body: JSON.stringify(body) });
    const row = (await pool.query(
      `INSERT INTO institution_welcome_videos (institution_id, order_id, video, languages, status)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [inst.id, order.id, order.video || video, langs, order.status || "queued"]
    )).rows[0];
    saved.push(row);
  }
  return saved;
}

/** Saves what VideoScript says about an order (from a "video ready" message or a progress check). */
export async function saveOrderState(order) {
  if (!order?.id) return;
  await ensureWelcomeVideoTable();
  const ready = (order.languages || []).filter((l) => l.ready).map((l) => l.language);
  await pool.query(
    `UPDATE institution_welcome_videos
       SET status = $2, watch_url = $3, ready_languages = $4, error = $5, updated_at = now()
     WHERE order_id = $1`,
    [order.id, order.status || "queued", order.watch || null, ready, order.error || order.note || null]
  );
}

/** Asks VideoScript about orders that are not finished yet (used when the panel opens). */
export async function refreshOpenOrders(institutionId) {
  if (!videoscriptConfig().configured) return;
  await ensureWelcomeVideoTable();
  const open = await pool.query("SELECT order_id FROM institution_welcome_videos WHERE institution_id = $1 AND status IN ('queued','working')", [institutionId]);
  for (const r of open.rows) {
    try {
      await saveOrderState(await vsJson(`/v1/orders/${encodeURIComponent(r.order_id)}`));
    } catch {
      // VideoScript asleep or unreachable: the saved state stays until next time.
    }
  }
}

/** The MP4 from VideoScript (the key stays on this server; the browser never sees it). */
export async function fetchWelcomeVideo(orderId, language) {
  return vs(`/v1/orders/${encodeURIComponent(orderId)}/video?language=${encodeURIComponent(language)}`);
}

/** True when the message really came from VideoScript (HMAC-SHA256 of the raw body with the signing secret). */
export function verifyVideoscriptSignature(rawBody, header) {
  const secret = videoscriptConfig().secret;
  if (!secret || !header || !Buffer.isBuffer(rawBody)) return false;
  const want = Buffer.from(`sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`);
  const got = Buffer.from(String(header));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
