# Third-party notices

## Ossevia 3D model files (`client/public/medvr/`)

The 3D anatomy models used by the Ossevia 3D lab are adapted from openly licensed sources and are shared under
**CC BY-SA 4.0**. Full credits, the list of changes and what is excluded are in
[`client/public/medvr/MODELS-LICENCE.txt`](client/public/medvr/MODELS-LICENCE.txt), which is also served with
the app at `/medvr/MODELS-LICENCE.txt` and linked from the 3D lab.

Sources: Z-Anatomy (CC BY-SA 4.0), BodyParts3D by the Database Center for Life Science (CC BY-SA 2.1 Japan),
Brainder brain meshes by Anderson M. Winkler (CC BY-SA 3.0), and "Cranial Nerves and Foramina" by the University
of Dundee, CAHID (CC BY 4.0).

**Never add** material from non-commercial sources. Z-Anatomy includes two: "Anatomy of the Inner Ear"
(University of Dundee, CC BY-NC-SA 4.0) and "Kidney" (Lissie Cowley, CC BY-NC 4.0). The exporter
`tools/medvr/za_atlas.py` refuses them (`excluded_licence()`); keep that check when adding regions, and check
any new source's licence before using it.

The CC BY-SA licence of the model files does not extend to the Varsitor or Ossevia software. The models are kept
as separate files, loaded at run time.

## Software libraries

The client and server use open-source libraries listed in `client/package.json` and `server/package.json`, each
under its own licence (mostly MIT, Apache-2.0 or BSD). Notable: three.js (MIT), LiveKit client SDKs
(Apache-2.0), pdf.js (Apache-2.0), mammoth (BSD-2-Clause), meshoptimizer decoder (MIT).
