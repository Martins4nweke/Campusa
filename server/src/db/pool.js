import pg from "pg";
import dotenv from "dotenv";
dotenv.config();

// Supabase (and most hosted Postgres) requires SSL on the connection;
// a local Postgres during development does not, and will often reject
// an SSL request outright, so this can't be a flat `ssl: true`.
//
// Approach: derive it from DATABASE_URL itself rather than a separate
// on/off flag â€” a connection string pointing at localhost/127.0.0.1 is
// local dev by definition, and anything else (a real hostname, e.g.
// Supabase's *.supabase.co / pooler.supabase.com) is treated as hosted
// and gets SSL. This is more robust than keying off NODE_ENV alone,
// since it still does the right thing if someone runs `NODE_ENV=production`
// locally (or forgets to set it against a real deployment) â€” the actual
// connection target, not an easily-mismatched env flag, decides. An
// explicit DATABASE_SSL=true/false, if set, always wins over the
// auto-detection, as an escape hatch for an unusual setup (e.g. a local
// Postgres that IS configured to require SSL, or a hosted one that isn't
// reachable by hostname pattern-matching).
function useSsl() {
  const override = process.env.DATABASE_SSL;
  if (override === "true") return true;
  if (override === "false") return false;

  const url = process.env.DATABASE_URL || "";
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return !isLocal;
}

// rejectUnauthorized: false is the standard, documented way Node apps
// connect to Supabase's connection pooler â€” its certificate chain isn't
// reliably verifiable from a generic Node client without bundling
// Supabase's own CA, and this is what Supabase's own docs show. It does
// NOT downgrade the connection to plaintext: TLS is still negotiated and
// the traffic is still encrypted, it's just not certificate-pinned. This
// is a pragmatic choice for talking to a known, trusted hosted provider,
// not a general "disable TLS verification" pattern to reuse elsewhere.
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl() ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) > 0 ? Number(process.env.DB_POOL_MAX) : 10, // the Study server sets a small cap (e.g. 3)
  idleTimeoutMillis: 600000, // keep connections open 10 min: opening a new one over a weak link can take many seconds
  connectionTimeoutMillis: 15000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// A connection that dies while idle is discarded by the pool; just log it.
pool.on("error", (err) => console.error("DB idle connection error:", err.message));

// A weak or flaky connection to the hosted database fails in short bursts (the DNS
// lookup misses, or the connect times out). Two small helps, neither changes any query:
//
// 1. A request that fails while CONNECTING (before any SQL ran) is tried once more.
//    Errors that happen after the query started are never retried, so nothing runs twice.
// 2. A light "SELECT 1" every 20 s keeps one connection warm, so the next request does
//    not pay for a fresh connect. It logs only when the database goes away or comes back.
const CONNECT_ERRORS = ["ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "ECONNREFUSED"];
function failedWhileConnecting(err) {
  if (!err) return false;
  if (CONNECT_ERRORS.includes(err.code)) return true;
  return /timeout exceeded when trying to connect|Connection terminated due to connection timeout/i.test(err.message || "");
}
const rawQuery = pool.query.bind(pool);
pool.query = async (...args) => {
  if (typeof args[args.length - 1] === "function") return rawQuery(...args); // callback style: leave alone
  try {
    return await rawQuery(...args);
  } catch (err) {
    // A deadlock (40P01) rolls the whole statement back before anything is changed, so running it again is safe.
    // It happens when a page's read overlaps a table change made elsewhere; one or two tries clear it.
    if (err && err.code === "40P01") {
      for (let i = 0; i < 2; i++) {
        await new Promise((r) => setTimeout(r, 150 + Math.random() * 350));
        try {
          return await rawQuery(...args);
        } catch (again) {
          if (!again || again.code !== "40P01") throw again;
        }
      }
      throw err;
    }
    if (!failedWhileConnecting(err)) throw err;
    await new Promise((r) => setTimeout(r, 400));
    return rawQuery(...args);
  }
};

let dbWasUp = true;
const keepWarm = setInterval(async () => {
  try {
    await rawQuery("SELECT 1");
    if (!dbWasUp) console.log("Database reachable again.");
    dbWasUp = true;
  } catch (err) {
    if (dbWasUp) console.error("Database not reachable (will keep trying):", err.message);
    dbWasUp = false;
  }
}, 20000);
keepWarm.unref?.();
