// Link previews for application links (/apply/KFU).
//
// WhatsApp, Facebook, LinkedIn, Telegram and friends build their preview
// by fetching the link and reading <meta property="og:..."> tags from the
// HTML — they do NOT run JavaScript, and the app's index.html is the same
// for every page. So Vercel sends /apply/:short here (see vercel.json):
// this function fetches the app's normal index.html and the university's
// name and logo from the API, injects the university's tags into <head>,
// and returns that. People still get the normal app (the page boots
// exactly as before); crawlers get a preview with the right name and logo.
//
// Needs the same VITE_API_URL setting the app already uses.

const API = (process.env.VITE_API_URL || "").replace(/\/+$/, "");

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

async function fetchWithTimeout(url, ms, asJson) {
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

function prettyDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function buildTags({ origin, short, card }) {
  const url = `${origin}/apply/${encodeURIComponent(short)}`;
  const haveCard = !!(card && card.found && card.name);
  const title = haveCard ? `Apply to ${card.name}` : "Apply online | Varsitor";
  const closes = haveCard ? prettyDate(card.closeDate) : "";
  const description = haveCard
    ? `Start your application to ${card.name} online: create your applicant account, choose your programme and submit your documents${closes ? ` — applications close ${closes}` : ""}.`
    : "Apply to your university online: create your applicant account, choose your programme and submit your documents.";
  const siteName = haveCard ? `${card.name} · Admissions` : "Varsitor";
  const logo = haveCard && card.logoPath && API.startsWith("http") ? `${API}${card.logoPath}` : null;
  const image = logo || `${origin}/og-default.png`;
  const tags = [
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(siteName)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:alt" content="${esc(haveCard ? `${card.name} logo` : "Varsitor")}">`,
    `<meta name="twitter:card" content="${logo ? "summary" : "summary_large_image"}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<meta name="theme-color" content="#b4842a">`,
  ];
  return { title, tags: tags.join("\n    "), haveCard };
}

export function injectTags(html, { title, tags }) {
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  if (!/<title>/i.test(out)) out = out.replace(/<\/head>/i, `<title>${esc(title)}</title></head>`);
  return out.replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

export default async function handler(req, res) {
  const reqUrl = new URL(req.url, "http://x");
  let short = reqUrl.searchParams.get("short") || (req.query && req.query.short) || "";
  if (!short) {
    const m = reqUrl.pathname.match(/\/apply\/([^/]+)/);
    if (m) short = decodeURIComponent(m[1]);
  }
  short = String(short).trim().slice(0, 40);
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0];
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0];
  const origin = `${proto}://${host}`;

  const [indexHtml, card] = await Promise.all([
    fetchWithTimeout(`${origin}/index.html`, 6000, false),
    API.startsWith("http") && short ? fetchWithTimeout(`${API}/share/apply/${encodeURIComponent(short)}`, 4000, true) : null,
  ]);

  if (!indexHtml) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("The page is temporarily unavailable — please try again.");
  }

  const built = buildTags({ origin, short, card });
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // A real university card is cached for 10 minutes at the edge; a generic
  // fallback (API asleep or unreachable) only for a minute so it corrects itself quickly.
  res.setHeader("Cache-Control", built.haveCard ? "public, s-maxage=600, stale-while-revalidate=86400" : "public, s-maxage=60");
  res.end(injectTags(indexHtml, built));
}
