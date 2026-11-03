// Link previews for meeting links (/meet/:code), the same way /apply/:short works.
// WhatsApp, Telegram, Facebook and LinkedIn read the preview tags from the page's
// first HTML and do not run the app. Vercel sends those crawlers here (see
// vercel.json); people get the normal app. The server returns only the title,
// the host and the start time, and nothing at all for staff-only or approval
// meetings.

import { injectTags } from "./share-apply.js";

const API = (process.env.VITE_API_URL || "").replace(/\/+$/, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

async function get(url, ms, asJson) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: asJson ? "application/json" : "text/html" } });
    if (!res.ok) return null;
    return asJson ? await res.json() : await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function when(value) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
  return `${day}, ${time} (WAT)`;
}

export function buildCard({ origin, code, info }) {
  let title = "Varsitor Meeting";
  let description = "You have been invited to a meeting. Tap to join. No download needed.";
  let image = "og-meet2.jpg";
  if (info && info.found) {
    if (info.ended) {
      title = "This meeting has ended | Varsitor";
      description = "Please ask the host for a new link.";
    } else if (info.private) {
      image = "og-meet2-private.jpg";
    } else {
      const who = info.brand ? info.brand.name : "Varsitor";
      title = `${!info.title || (info.brand && info.title === "Staff meeting") ? "Meeting" : info.title} · ${who}`;
      const host = (info.brand ? `Part of ${info.brand.parent}. ` : "") + (info.host ? `Hosted by ${info.host}. ` : "");
      const start = info.scheduledAt ? `Starts ${when(info.scheduledAt)}. ` : "";
      description = info.music ? `${host}${start}Best with headphones. Tap to join.` : `${host}${start}Tap to join. No download needed.`;
    }
    if (info.music && !info.private && !info.ended) image = "og-meet2-music.jpg";
  }
  const url = `${origin}/meet/${encodeURIComponent(code)}`;
  const custom = !!(info && info.brand && info.brand.logoPath && API.startsWith("http"));
  const img = custom ? `${API}${info.brand.logoPath}` : `${origin}/${image}`;
  const tags = [
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Varsitor">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    ...(custom ? [] : [`<meta property="og:image:type" content="image/jpeg">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`]),
    `<meta property="og:image:alt" content="Varsitor meeting">`,
    `<meta name="twitter:card" content="${custom ? "summary" : "summary_large_image"}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    `<meta name="theme-color" content="#1e342d">`,
  ];
  return { title, tags: tags.join("\n    "), found: !!(info && info.found) };
}

export default async function handler(req, res) {
  const reqUrl = new URL(req.url, "http://x");
  let code = reqUrl.searchParams.get("code") || (req.query && req.query.code) || "";
  if (!code) {
    const m = reqUrl.pathname.match(/\/meet\/([^/]+)/);
    if (m) code = decodeURIComponent(m[1]);
  }
  code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0];
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0];
  const origin = `${proto}://${host}`;

  const [indexHtml, info] = await Promise.all([
    get(`${origin}/index.html`, 6000, false),
    API.startsWith("http") && code ? get(`${API}/share/meet/${encodeURIComponent(code)}`, 4000, true) : null,
  ]);
  if (!indexHtml) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("The page is temporarily unavailable - please try again.");
  }
  const built = buildCard({ origin, code, info });
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", built.found ? "public, s-maxage=60, stale-while-revalidate=300" : "public, s-maxage=30");
  res.end(injectTags(indexHtml, built));
}