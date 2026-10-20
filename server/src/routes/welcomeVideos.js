// Welcome videos for an institution, made by VideoScript (see lib/videoscript.js). Platform admin only, except
// the "video ready" message from VideoScript, which is checked by its signature instead of a sign-in.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import {
  videoscriptConfig,
  ensureWelcomeVideoTable,
  orderWelcomeVideos,
  refreshOpenOrders,
  fetchWelcomeVideo,
  saveOrderState,
  verifyVideoscriptSignature,
  welcomeLanguages,
} from "../lib/videoscript.js";

export const welcomeVideosRouter = Router();
// Path-scoped, like platformAdminRouter, so it never stands in the way of other routers' requests.
welcomeVideosRouter.use("/platform-admin/welcome-videos", requireStaff, requirePlatformAdmin);

const view = (r) => ({
  orderId: r.order_id,
  video: r.video,
  languages: r.languages,
  readyLanguages: r.ready_languages,
  status: r.status,
  watchUrl: r.watch_url,
  error: r.error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// The panel: is it set up, which tutorials, and the orders for one institution (progress refreshed first).
welcomeVideosRouter.get(
  "/platform-admin/welcome-videos",
  ah(async (req, res) => {
    const c = videoscriptConfig();
    const institutionId = String(req.query.institutionId || "");
    let orders = [];
    if (c.configured && /^[0-9a-f-]{36}$/i.test(institutionId)) {
      await ensureWelcomeVideoTable();
      await refreshOpenOrders(institutionId);
      orders = (await pool.query("SELECT * FROM institution_welcome_videos WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 30", [institutionId])).rows.map(view);
    }
    res.json({ configured: c.configured, videos: c.videos, languages: welcomeLanguages(), auto: process.env.VIDEOSCRIPT_AUTO === "on", orders });
  })
);

// Make the welcome videos for one institution.
welcomeVideosRouter.post(
  "/platform-admin/welcome-videos",
  ah(async (req, res) => {
    const { institutionId, languages, background, accent } = req.body || {};
    if (!/^[0-9a-f-]{36}$/i.test(String(institutionId || ""))) return res.status(400).json({ error: "Choose an institution." });
    try {
      const rows = await orderWelcomeVideos(institutionId, { languages, background, accent });
      res.status(202).json({ orders: rows.map(view) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  })
);

// Download one language of a finished video (fetched from VideoScript with the server's key).
welcomeVideosRouter.get(
  "/platform-admin/welcome-videos/:orderId/download",
  ah(async (req, res) => {
    const orderId = String(req.params.orderId);
    if (!/^ord_[a-f0-9]{16}$/.test(orderId)) return res.status(404).json({ error: "Not found." });
    const language = String(req.query.language || "en");
    const r = await fetchWelcomeVideo(orderId, language);
    if (!r.ok) return res.status(r.status === 404 ? 404 : 502).json({ error: "That video is not ready yet." });
    res.set("Content-Type", "video/mp4");
    res.set("Content-Disposition", `attachment; filename="welcome-${orderId}.${language}.mp4"`);
    res.send(Buffer.from(await r.arrayBuffer()));
  })
);

// POST /api/videoscript/webhook: mounted in index.js BEFORE express.json, with express.raw, so the signature is
// checked against the exact bytes VideoScript sent.
export async function videoscriptWebhook(req, res) {
  try {
    if (!verifyVideoscriptSignature(req.body, req.get("x-videoscript-signature"))) return res.status(401).json({ error: "Bad signature." });
    const msg = JSON.parse(req.body.toString("utf8"));
    await saveOrderState(msg.order);
    res.json({ ok: true });
  } catch (err) {
    console.error("VideoScript message could not be saved:", err.message);
    res.status(400).json({ error: "Could not read the message." });
  }
}
