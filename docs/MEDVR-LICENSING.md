# Ossevia licensing: what we may and must do (plain-language guide)

Not legal advice. Have a lawyer check the contract template before the first sale.

## What is what

| Part | Owner / licence | What that means |
|---|---|---|
| 3D model files (`client/public/medvr/`) | Adapted from Z-Anatomy, BodyParts3D, Brainder, Dundee CAHID. **CC BY-SA 4.0** | Anyone receiving them may reuse them, also commercially, under the same licence. We must give credit and keep the licence. |
| Varsitor / Ossevia software (code) | Ours | Not covered by CC BY-SA. Licensed on our own terms. |
| Our teaching content (nerve/blood-supply table, actions and movements, captions, concept packs) | Ours (our own wording; the underlying anatomical facts belong to no one) | Can be licensed on our own terms. Do not copy wording from Wikipedia or textbooks into it. |

## When we sell Ossevia or its API to another LMS

We can:
- Charge for access to Ossevia, the API, hosting, support, updates and integration.
- Keep the software and our own teaching content proprietary.

We must:
1. **Keep the credits** with the models wherever they appear: the 3D lab shows them, and every delivery of
   model files (API, SDK, download) includes `MODELS-LICENCE.txt`.
2. **License the model files under CC BY-SA 4.0** to whoever receives them. The contract must not forbid the
   customer from reusing the model files themselves (it can restrict our software and our content).
3. **Not lock the model files** with DRM or encryption that stops recipients using them as the licence allows.
   Ordinary sign-in to our service is fine; the files themselves stay openly licensed.
4. **Share our changes to the models** under the same licence (they are already public in the app and listed in
   `MODELS-LICENCE.txt`).

We must never:
- Add material from **non-commercial** sources. Z-Anatomy contains two (inner ear, kidney); the exporter refuses
  them. Check the licence of any new model before using it.
- Present the models as our own original work.

## Replacements for the excluded models (checked 2026-10-26)

- **Kidney:** done (2026-10-27). The abdomen uses BodyParts3D's own kidneys and ureters (FMA7204, FMA7205, FMA15571,
  FMA15572, CC BY-SA 2.1 JP), imported by the exporter (set MEDVR_BP3D_STL to the folder of BodyParts3D STL files).
  Z-Anatomy's kidney, renal pelvis and ureters are removed before export; the licence guard still refuses them.
  A copy of the BodyParts3D files is on GitHub (Kevin-Mattheus-Moerman/BodyParts3D).
- **Inner ear:** done (2026-10-27). "Cochlea and vestibular system" (NIH 3D 3DPX-002432, nevitdilmen, MRI, **CC BY 4.0**) is
  cut into its parts and fitted into the temporal bone (tools/medvr/inner_ear/*.npz, left ear in metres; the exporter
  mirrors it). The "ie v2.5" print-flat schematic (3DPX-011385, CC BY 4.0) and the hair-cell relief ("3649-hair", licence
  not checked) were sent too and are not used: neither is a usable 3D inner ear.
- **Ossicles (malleus, incus, stapes):** not in BodyParts3D (its "ear" is the auricle only). A source with a
  commercial-use licence is still needed.

## Business consequence

A competitor could legally reuse our adapted model files. Our advantage is the software (live synchronised
teaching, voice, note-led views, movement engine), our teaching content, and the service. If exclusive models
are ever needed, they would have to be commissioned or bought under a proprietary licence and kept in separate
files.

## Where things are

- Credits, changes, exclusions: `client/public/medvr/MODELS-LICENCE.txt` (served at `/medvr/MODELS-LICENCE.txt`).
- Overview for developers: `THIRD_PARTY_NOTICES.md`.
- Export guard: `excluded_licence()` in `tools/medvr/za_atlas.py`.
