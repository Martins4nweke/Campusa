// Ossevia Study server: a SEPARATE small Express app (its own Render service, same repo, same database).
// It carries only what Study needs: Study accounts, the subscription routes, and the Paystack webhook,
// so a busy day of students studying cannot slow a live Varsitor lecture (and the reverse).
//
// Render: start command `node src/study.js`.
// Env: DATABASE_URL (same database), JWT_SECRET (its own random value), CORS_ORIGIN (the Study Vercel address),
//      APP_URL (the Study Vercel address, for the card page's return link), DB_POOL_MAX (e.g. 3),
//      PAYSTACK_SECRET_KEY, PAYSTACK_CURRENCY, USD_NGN_RATE (or SUBSCRIPTION_TEST_MODE=yes while testing).
import express from "express";
import "express-async-errors";
import cors from "cors";
import compression from "compression";
import dotenv from "dotenv";
import { securityHeaders } from "./lib/security.js";
import { studyAuthRouter } from "./routes/studyAuth.js";
import { studyResearchRouter } from "./routes/studyResearch.js"; // stage 93
import { ensureResearchTables } from "./lib/research.js";
import { ensureFormTables } from "./lib/researchForms.js";
import { ensureTeamTables } from "./lib/researchTeam.js";
import { subscriptionRouter, paystackWebhook } from "./routes/subscription.js";
import { make3dRouter } from "./routes/make3d.js";
import { studyLiveRouter, studyLiveNotesRouter } from "./routes/studyLive.js";
import { ensureStudyTables } from "./lib/studyAuth.js";
import { ensureEntitlementTables } from "./lib/entitlements.js";
import { ensurePaymentTables } from "./lib/payments.js";
import { pool } from "./db/pool.js";

dotenv.config();

if (process.env.NODE_ENV === "production" && (!process.env.JWT_SECRET || process.env.JWT_SECRET === "varsitor-dev-secret-change-me")) {
  console.error("Set a real, random JWT_SECRET on the Study service before deploying.");
  process.exit(1);
}
process.on("unhandledRejection", (err) => console.error("Unhandled rejection (Study kept running):", err));
process.on("uncaughtException", (err) => console.error("Uncaught exception (Study kept running):", err));

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
const origins = (process.env.CORS_ORIGIN || "").split(",").map((o) => o.trim()).filter(Boolean);
app.use(cors(origins.length ? { origin: origins } : undefined));
app.use(compression({ threshold: 1024 }));
app.use(securityHeaders);
app.post("/api/subscription/webhook/paystack", express.raw({ type: "*/*", limit: "1mb" }), paystackWebhook);
app.use("/api", studyLiveNotesRouter); // before the small JSON reader: a shared note can be several MB
app.use(express.json({ limit: "200kb" }));

// Runs a real database query (not just a process check) so a ping also counts as activity on the free Supabase project.
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, app: "study", db: "up" });
  } catch (err) {
    console.error("[study] health check: database unreachable:", err.message);
    res.status(503).json({ ok: false, app: "study", db: "down" });
  }
});
app.use("/api", studyAuthRouter);
app.use("/api", studyResearchRouter);
app.use("/api", subscriptionRouter);
app.use("/api", make3dRouter);
app.use("/api", studyLiveRouter);

app.use((err, _req, res, _next) => {
  console.error("[study] request failed:", err.message);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

try {
  await ensureStudyTables();
  await ensureEntitlementTables();
  await ensurePaymentTables();
  await ensureResearchTables();
  await ensureFormTables();
  await ensureTeamTables();
} catch (err) {
  console.error("Study schema check failed:", err.message);
}
// Warn when a Study request waits a long time for a database connection (the small connection cap is full).
setInterval(() => {
  if (pool.waitingCount > 0) console.warn(`[study] ${pool.waitingCount} request(s) waiting for a database connection (cap ${pool.options.max})`);
}, 15000).unref();

const PORT = process.env.PORT || 4100;
app.listen(PORT, () => console.log(`Ossevia Study server listening on :${PORT}`));
