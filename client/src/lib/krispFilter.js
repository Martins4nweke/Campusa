// Krisp noise removal for meetings (16 Nov 2026), loaded only when someone unmutes (lib/meetingSound.js).
// Kept in its own file so the built chunk is named krispFilter-*.js: it is about 6 MB (2 MB compressed), so it is
// left out of the offline copy the service worker keeps (vite.config.js, globIgnores) and is fetched only when needed.
export { KrispNoiseFilter, isKrispNoiseFilterSupported } from "@livekit/krisp-noise-filter";
