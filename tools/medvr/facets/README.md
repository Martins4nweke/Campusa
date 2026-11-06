# Facet planes (stage 64)

Makes `client/public/medvr/joints/v1/facets.json` from the atlas vertebrae (Z-Anatomy, CC BY-SA 4.0).

1. Bundle `facets_dump.ts` with esbuild (three.js r186, `three` resolved to `build/three.module.js`), open it in a page served from
   `client/public` (Playwright, Chromium) and save `window.__res` as `verts.json` (every vertebra, the occipital bone, sacrum and hip
   bones, vertices in atlas metres and triangle indices).
2. `python3 facets.py verts.json` (numpy and scipy) prints each pair and writes `facets2.json`; the short step at the end of the
   script writes `facets.json` (both sides, plane angles from the transverse and frontal planes, `poor` for fits not trusted).

A facet is the set of triangles of the lower vertebra's superior articular facet that lie within 2.5-4.5 mm of the upper vertebra
(points on its surface, densified) and face it (|normal · direction| > 0.6), more than 8 mm from the midline and behind the front
2.2 cm of the vertebra. Normal = area-weighted mean, pointing up toward the upper bone. These bones have about 500 vertices each,
so a facet is 4 to 25 triangles: the angles are good to within about 10 degrees.
