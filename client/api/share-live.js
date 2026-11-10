// Link previews for Ossevia live lecture links (/live/:code), the same way /meet/:code works (api/share-meet.js).
// WhatsApp, Telegram, Facebook and LinkedIn read the preview tags from the page's first HTML and do not run the app.
// Vercel sends those crawlers here (see vercel.json); people get the normal app. The server returns only the lecture
// title, the lecturer's name and whether it has ended.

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

export function buildCard({ origin, code, info }) {
  let title = "Live lecture on Ossevia";
  let description = "You have been invited to a live lecture. Tap to join with just your name. No account and nothing to download.";
  if (info && info.found) {
    if (info.ended) {
      title = "This lecture has ended | Ossevia";
      description = "Please ask your lecturer for a new link.";
    } else {
      const name = info.title && info.title !== "Live lecture" ? info.title : "Live lecture";
      title = `${name} \u00b7 Ossevia`;
      description = `${info.host ? `Hosted by ${info.host}. ` : ""}Tap to join with just your name. No account and nothing to download.`;
    }
  }
  const url = `${origin}/live/${encodeURIComponent(code)}`;
  const img = `${origin}/ossevia-live-og-v2.jpg`;
  const tags = [
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Ossevia">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="Ossevia live lecture">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    `<meta name="theme-color" content="#0b1a20">`,
  ];
  return { title, tags: tags.join("\n    "), found: !!(info && info.found) };
}

export default async function handler(req, res) {
  const reqUrl = new URL(req.url, "http://x");
  let code = reqUrl.searchParams.get("code") || (req.query && req.query.code) || "";
  if (!code) {
    const m = reqUrl.pathname.match(/\/live\/([^/]+)/);
    if (m) code = decodeURIComponent(m[1]);
  }
  code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0];
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0];
  const origin = `${proto}://${host}`;

  const [indexHtml, info] = await Promise.all([
    get(`${origin}/index.html`, 6000, false),
    API.startsWith("http") && code ? get(`${API}/share/live/${encodeURIComponent(code)}`, 4000, true) : null,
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
