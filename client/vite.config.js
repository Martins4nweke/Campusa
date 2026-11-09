import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// MedVR Study (VITE_APP_MODE=study) is the same code with its own page title, icon and link-preview picture:
// WhatsApp and other apps read these tags from the raw page, so they are written into index.html at build time.
function medvrStudyHtml() {
  if (process.env.VITE_APP_MODE !== "study") return null;
  const site = (process.env.VITE_SITE_URL || "https://divinetech-medvr.vercel.app").replace(/\/$/, "");
  const desc = "Study with your own notes beside a 3D lab. 14 days free.";
  const head = [
    "<title>MedVR Study</title>",
    `<meta name="description" content="${desc}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="MedVR Study" />',
    '<meta property="og:title" content="MedVR Study" />',
    `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${site}/" />`,
    `<meta property="og:image" content="${site}/medvr-og.jpg" />`,
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="MedVR Study logo" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="MedVR Study" />',
    `<meta name="twitter:description" content="${desc}" />`,
    `<meta name="twitter:image" content="${site}/medvr-og.jpg" />`,
    '<link rel="apple-touch-icon" href="/medvr-mark-192.png" />',
    '<link rel="manifest" href="/medvr-study.webmanifest" />',
    '<meta name="theme-color" content="#0b1a20" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-title" content="MedVR Study" />',
  ].join("\n    ");
  return {
    name: "medvr-study-html",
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
  plugins: [
    react(),
    medvrStudyHtml(),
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
        globIgnores: ["reset-cache.html", "**/MedVRLab-*.js", "**/pdf-*.js", "**/pdf.worker*", "**/kinesiologyPack-*.js", "**/mammoth*.js", "**/MedVRDocument-*.js", "**/PrepareLab-*.js", "**/medvrConcepts-*.js"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/ws/, /^\/reset-cache\.html$/, /\.txt$/], // licence and other text files open as themselves
        runtimeCaching: [
          {
            // MedVR 3D lab script: cached after first use; file names change with each version.
            // (also the PDF reader for lecture documents, fetched only when a PDF is opened)
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/(MedVRLab|pdf|pdf\.worker\.min|kinesiologyPack|mammoth\.browser|MedVRDocument|PrepareLab|medvrConcepts)-[^/]+\.m?js$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "medvr-lab", expiration: { maxEntries: 24 } }, // stage 82: room for two versions of each
          },
          {
            // MedVR 3D models (public/medvr/*.glb) and the anatomy atlas (public/medvr/atlas/vN/...: model pieces
            // and their name lists): downloaded once, then kept, so later lectures cost no data. Atlas updates go
            // in a new vN folder, so they are fetched again.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/medvr\/([^/]+\.glb|atlas\/v\d+\/[^/]+\/[^/]+\.(glb|json))$/.test(url.pathname),
            handler: "CacheFirst",
            // stage 82: 400 (was 120): the library has 150 model files, so older ones were thrown out and downloaded again
            options: { cacheName: "medvr-models", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 } },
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
