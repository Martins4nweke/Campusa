// Basic protections for the public API (2026-10-06). No extra packages needed.
//
//  - securityHeaders: standard browser-safety headers on every reply.
//  - rateLimit: slows down guessing of passwords and floods of reset emails.
//    The count is kept in memory, so it restarts when the server restarts
//    (fine for one Render server). Logins are counted per person AND per
//    internet address, so one classroom sharing one Wi-Fi is not locked out
//    because a few students typed a wrong password.

export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
}

const buckets = new Map(); // key -> { count, resetAt }

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}, 60_000).unref();

function clientIp(req) {
  return req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
}

// name:   label for this limit (keeps different limits apart)
// max:    how many tries are allowed in the window
// minutes: window length
// who:    optional (req) => string, e.g. the email or matric number typed in
// message: what the person sees when they hit the limit
export function rateLimit({ name, max, minutes, who, message }) {
  const windowMs = minutes * 60_000;
  return function limiter(req, res, next) {
    let id = "";
    try {
      id = who ? String(who(req) || "").trim().toLowerCase().slice(0, 120) : "";
    } catch {
      id = "";
    }
    const key = `${name}|${clientIp(req)}|${id}`;
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + windowMs };
      buckets.set(key, b);
    }
    b.count += 1;
    if (b.count > max) {
      const wait = Math.max(1, Math.ceil((b.resetAt - now) / 60_000));
      res.setHeader("Retry-After", String(Math.ceil((b.resetAt - now) / 1000)));
      return res
        .status(429)
        .json({ error: message || `Too many attempts. Please wait about ${wait} minute${wait === 1 ? "" : "s"} and try again.` });
    }
    next();
  };
}

const body = (req) => (req.body && typeof req.body === "object" ? req.body : {});

// Mounted once in index.js, right after express.json().
export function mountSecurity(app) {
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Render sits in front: use the visitor's real address
  app.use(securityHeaders);

  const loginWho = (r) => body(r).email || body(r).matricNumber || "";
  const slow = "Too many sign-in attempts. Please wait 15 minutes and try again, or use Forgot password.";

  // Sign-in: 8 tries per person per 15 minutes, plus a very generous cap per address
  // (a whole campus can share one address, e.g. 400 students signing in for an exam).
  for (const path of ["/api/auth/login", "/api/student/login", "/api/apply/:short/login"]) {
    app.post(path, rateLimit({ name: "login-person", max: 8, minutes: 15, who: loginWho, message: slow }));
    app.post(path, rateLimit({ name: "login-ip", max: 2000, minutes: 15, message: slow }));
  }

  // Emails that could be flooded: reset links, sign-up, demo requests.
  const mailWho = loginWho;
  for (const path of ["/api/auth/forgot-password", "/api/student/forgot-password", "/api/apply/:short/forgot-password"]) {
    app.post(path, rateLimit({ name: "forgot", max: 5, minutes: 60, who: mailWho, message: "Too many reset requests. Please wait an hour and try again." }));
    app.post(path, rateLimit({ name: "forgot-ip", max: 300, minutes: 60, message: "Too many reset requests from this network. Please try again later." }));
  }
  for (const path of ["/api/auth/reset-password", "/api/student/reset-password", "/api/apply/reset-password"]) {
    app.post(path, rateLimit({ name: "reset", max: 200, minutes: 60, message: "Too many attempts. Please try again later." }));
  }
  for (const path of ["/api/staff/register", "/api/student/register", "/api/student/register/send-code", "/api/apply/:short/register"]) {
    app.post(path, rateLimit({ name: "register", max: 20, minutes: 60, who: mailWho, message: "Too many sign-up attempts. Please try again later." }));
    app.post(path, rateLimit({ name: "register-ip", max: 1000, minutes: 60, message: "Too many sign-up attempts from this network. Please try again later." }));
  }
  app.post("/api/demo-request", rateLimit({ name: "demo", max: 5, minutes: 60, message: "Thanks - we already have your request. Please try again later." }));
}
