import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

// Stage 84: the list of everything the 3D lab needs to work without internet, by region (written to
// medvr-offline.json at build time). The "Use without internet" page downloads from it into the same two caches the
// service worker already reads (medvr-lab for the lab's scripts, medvr-models for the models).
const LAB_CHUNK = /(^|\/)assets\/(MedVRLab|pdf|pdf\.worker\.min|kinesiologyPack|mammoth\.browser|MedVRDocument|PrepareLab|medvrConcepts)-[^/]+\.(m?js|css)$/;
const REGION_LABELS = {
  "upper-limb": ["Upper limb", "shoulder to hand, with the dissections"],
  "lower-limb": ["Lower limb", "hip to foot, with the dissections"],
  thorax: ["Chest (thorax)", "ribs, lungs, heart"],
  abdomen: ["Abdomen", "abdominal wall and organs"],
  pelvis: ["Pelvis (male)", "pelvis and pelvic floor"],
  "pelvis-female": ["Pelvis (female)", "pelvis, pelvic floor, uterus"],
  spine: ["Spine and back", "vertebrae, back muscles, spinal cord"],
  "head-neck": ["Head and neck", "skull, face, neck, ear"],
  brain: ["Brain", "brain and cranial nerves"],
  joints: ["Joints and movement", "shoulder, elbow, hand, spine, hip, knee, ankle, foot, jaw"],
  other: ["Other models", "the stroke shoulder and other small models"],
};
function medvrOfflineManifest() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "public", "medvr");
  const walk = (dir) =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
      : [];
  return {
    name: "medvr-offline-manifest",
    generateBundle(_o, bundle) {
      const groups = new Map();
      for (const f of walk(root)) {
        const rel = path.relative(root, f).split(path.sep).join("/");
        if (!/\.(glb|json)$/.test(rel)) continue;
        const parts = rel.split("/");
        const id = parts[0] === "atlas" && parts.length === 4 ? parts[2] : parts[0] === "joints" ? "joints" : parts.length === 1 ? "other" : null;
        if (!id) continue;
        const g = groups.get(id) ?? [];
        g.push([`/medvr/${rel}`, fs.statSync(f).size]);
        groups.set(id, g);
      }
      const lab = Object.values(bundle)
        .filter((c) => LAB_CHUNK.test(c.fileName))
        .map((c) => [`/${c.fileName}`, c.type === "chunk" ? c.code.length : String(c.source).length]);
      const list = [...groups.entries()]
        .map(([id, urls]) => ({ id, label: (REGION_LABELS[id] ?? [id])[0], about: (REGION_LABELS[id] ?? [id, ""])[1], bytes: urls.reduce((a, u) => a + u[1], 0), urls: urls.sort() }))
        .sort((a, b) => Object.keys(REGION_LABELS).indexOf(a.id) - Object.keys(REGION_LABELS).indexOf(b.id));
      const body = { lab: { bytes: lab.reduce((a, u) => a + u[1], 0), urls: lab }, groups: list };
      const v = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "medvr-offline.json", source: JSON.stringify({ v, ...body }) });
    },
  };
}

// Stage 98: this build's id, stamped into the code (__APP_BUILD__) and written to /version.json. A page compares the
// two when it comes back on the screen and loads the newest version if they differ (src/lib/appVersion.js). Not
// pre-cached by the service worker (only js, css, html, svg and woff2 are), so it is always read from the server.
const BUILT_AT = new Date().toISOString();
const BUILD_ID = `${(process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7)}-${Date.now().toString(36)}`;
function appVersionFile() {
  return {
    name: "app-version-file",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ id: BUILD_ID, at: BUILT_AT }) });
    },
  };
}

// MedVR Study (VITE_APP_MODE=study) is the same code with its own page title, icon and link-preview picture:
// WhatsApp and other apps read these tags from the raw page, so they are written into index.html at build time.
function medvrStudyHtml() {
  if (process.env.VITE_APP_MODE !== "study") return null;
  const site = (process.env.VITE_SITE_URL || "https://divinetech-medvr.vercel.app").replace(/\/$/, "");
  const desc = "The 3D lab for rehabilitation sciences. Your notes beside a 3D lab. 14 days free.";
  const head = [
    "<title>Ossevia: the 3D lab for rehabilitation sciences</title>",
    `<meta name="description" content="${desc}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Ossevia" />',
    '<meta property="og:title" content="Ossevia: the 3D lab for rehabilitation sciences" />',
    `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${site}/" />`,
    `<meta property="og:image" content="${site}/ossevia-og-v2.jpg" />`,
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Ossevia, the 3D lab for rehabilitation sciences" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="Ossevia: the 3D lab for rehabilitation sciences" />',
    `<meta name="twitter:description" content="${desc}" />`,
    `<meta name="twitter:image" content="${site}/ossevia-og-v2.jpg" />`,
    '<link rel="apple-touch-icon" href="/medvr-mark-192.png" />',
    '<link rel="manifest" href="/medvr-study.webmanifest" />',
    '<meta name="theme-color" content="#0b1a20" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-title" content="Ossevia" />',
    // hidden from search engines for now (13 Nov 2026): noindex, nofollow, noarchive
    '<meta name="robots" content="noindex, nofollow, noarchive" />',
  ].join("\n    ");
  return {
    name: "medvr-study-html",
    // robots.txt for the Ossevia site only: asks search engines not to list any page
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "robots.txt", source: "User-agent: *\nDisallow: /\n" });
    },
    transformIndexHtml(html) {
      return html
        .replace('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />', '<link rel="icon" type="image/svg+xml" href="/medvr-mark.svg" />')
        .replace(/<title>[\s\S]*?<meta name="apple-mobile-web-app-status-bar-style"[^>]*>/, `${head}\n    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`);
    },
  };
}

// Low-bandwidth caching (service worker). Only active in a production
// build / `npm run preview` - plain `npm run dev` is unchanged.
//
// Safety rules baked in:
//  - registerType "prompt": a new version never replaces the running one
//    mid-session. It waits; UpdateWatcher switches it on at a safe moment
//    (page change, tab switch, or "Update now") and never on exam/lecture pages.
//  - Only the app's own static files and a few known model/font hosts are
//    cached. /api, /uploads and /ws are never cached or intercepted.
//  - manifest: false - this adds caching only, not "install as app".
export default defineConfig({
  define: {
    __APP_BUILD__: JSON.stringify(BUILD_ID),
    __APP_BUILT_AT__: JSON.stringify(BUILT_AT),
  },
  plugins: [
    react(),
    medvrStudyHtml(),
    medvrOfflineManifest(),
    appVersionFile(),
    VitePWA({
      registerType: "prompt", // new version waits; UpdateWatcher switches it on at a safe moment
      injectRegister: false, // UpdateWatcher registers the service worker
      manifest: false,
      workbox: {
        importScripts: ["/push-sw.js"], // push + notification-click handlers (public/push-sw.js)
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // The MedVR 3D lab is large and used by few lectures: never pre-download it (saves students' data);
        // it is cached the first time a lecture opens it (runtime rule below).
        // Stage 82: also the 3D lessons (kinesiologyPack, 2.3 MB, with the 3D engine) and the note readers used only
        // by the lab (mammoth for Word notes, MedVRDocument, PrepareLab): 2.6 MB of the 5.6 MB every phone took on its
        // first visit, even students who only write exams.
        globIgnores: ["reset-cache.html", "**/MedVRLab-*.js", "**/pdf-*.js", "**/pdf.worker*", "**/kinesiologyPack-*.js", "**/mammoth*.js", "**/MedVRDocument-*.js", "**/PrepareLab-*.js", "**/medvrConcepts-*.js", "**/krispFilter-*.js", "**/pptx-preview*.js", "**/html-to-image*.js"], // krispFilter: meeting noise removal (6 MB), fetched only when someone unmutes
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/downloads\//, /^\/ws/, /^\/reset-cache\.html$/, /\.txt$/], // licence and other text files open as themselves
        runtimeCaching: [
          {
            // MedVR 3D lab script: cached after first use; file names change with each version.
            // (also the PDF reader for lecture documents, fetched only when a PDF is opened)
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/(MedVRLab|pdf|pdf\.worker\.min|kinesiologyPack|mammoth\.browser|MedVRDocument|PrepareLab|medvrConcepts)-[^/]+\.(m?js|css)$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "medvr-lab", expiration: { maxEntries: 24 } }, // stage 82: room for two versions of each
          },
          {
            // MedVR 3D models (public/medvr/*.glb) and the anatomy atlas (public/medvr/atlas/vN/...: model pieces
            // and their name lists): downloaded once, then kept, so later lectures cost no data. Atlas updates go
            // in a new vN folder, so they are fetched again.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/medvr\/([^/]+\.glb|atlas\/v\d+\/[^/]+\/[^/]+\.(glb|json)|joints\/v\d+\/[^/]+\.(glb|json))$/.test(url.pathname), // stage 84: the joint models too
            handler: "CacheFirst",
            // stage 82: 400 (was 120): the library has 150 model files, so older ones were thrown out and downloaded again
            options: { cacheName: "medvr-models", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 400 } }, // stage 84: 400 days (was 90): a downloaded model must not go stale before the offline pass can be renewed
          },
          {
            // Stage 84: the list of what can be downloaded for offline use (the network first, the saved copy when offline).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === "/medvr-offline.json",
            handler: "NetworkFirst",
            options: { cacheName: "medvr-offline-list", networkTimeoutSeconds: 4 },
          },
          {
            // Google Fonts stylesheet: show the saved copy, refresh quietly.
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-css" },
          },
          {
            // The font files themselves never change for a given URL.
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-files",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Face/voice detection model + WASM files (version-pinned URLs).
            // Narrow on purpose; adjust once the real URLs are confirmed.
            urlPattern: ({ url }) =>
              (url.origin === "https://cdn.jsdelivr.net" &&
                /^\/npm\/(@mediapipe\/|@ricky0123\/|onnxruntime-web)/.test(url.pathname)) ||
              (url.origin === "https://storage.googleapis.com" &&
                url.pathname.startsWith("/mediapipe-models/")),
            handler: "CacheFirst",
            options: {
              cacheName: "proctor-model-files",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    host: true,
    proxy: {
      "/api": "http://127.0.0.1:4000",
      "/uploads": "http://127.0.0.1:4000",
      "/ws": { target: "ws://127.0.0.1:4000", ws: true },
    },
  },
});
