import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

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
    VitePWA({
      registerType: "prompt", // new version waits; UpdateWatcher switches it on at a safe moment
      injectRegister: false, // UpdateWatcher registers the service worker
      manifest: false,
      workbox: {
        importScripts: ["/push-sw.js"], // push + notification-click handlers (public/push-sw.js)
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // The MedVR 3D lab is large and used by few lectures: never pre-download it (saves students' data);
        // it is cached the first time a lecture opens it (runtime rule below).
        globIgnores: ["reset-cache.html", "**/MedVRLab-*.js", "**/pdf-*.js", "**/pdf.worker*"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/ws/, /^\/reset-cache\.html$/, /\.txt$/], // licence and other text files open as themselves
        runtimeCaching: [
          {
            // MedVR 3D lab script: cached after first use; file names change with each version.
            // (also the PDF reader for lecture documents, fetched only when a PDF is opened)
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/(MedVRLab|pdf|pdf\.worker\.min)-[^/]+\.m?js$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "medvr-lab", expiration: { maxEntries: 8 } },
          },
          {
            // MedVR 3D models (public/medvr/*.glb) and the anatomy atlas (public/medvr/atlas/vN/...: model pieces
            // and their name lists): downloaded once, then kept, so later lectures cost no data. Atlas updates go
            // in a new vN folder, so they are fetched again.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/medvr\/([^/]+\.glb|atlas\/v\d+\/[^/]+\/[^/]+\.(glb|json))$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "medvr-models", expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 90 } },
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
