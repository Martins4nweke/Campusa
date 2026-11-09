# Ossevia engine

Standalone 3D engine for the live-lecture 3D lab. It knows nothing about Varsitor; Varsitor uses it from
`components/MedVRLaunch.jsx` and `components/MedVRLab.jsx`.

- `core/types.ts` — concept-pack format, the five layers, evidence statuses, view state
- `core/conceptPack.ts` — pack validation, phrase matching, licence filter
- `core/viewer.ts`, `core/overlays.ts` — Three.js viewer and physiotherapy force overlays
- `core/sync.ts` — lecturer/student sync messages (`medvr/1`)
- `core/transports/livekit.ts` — LiveKit data channel, topic `medvr`, lecturer-only filter for students
- `adapters/mountInLiveRoom.ts` — framework-free mount, for a future LTI tool
- `packs/` — the first concept pack and its placeholder models

Unit tests live in the separate medvr-core project (`npm test` there).
