# Gym tracker exercise photos
Branch: `feat/gym-tracker-foundation`; baseline `7e92ddd`; local delivery `ask-on-risk`.
Tests: Node, Svelte checks, production build and mobile Chromium; forecast ~620 authored lines.

## Specs

- S1: “Lead with **Take photo**, with **Choose photo** and **Skip for now** beside it.” “If capture is unavailable or canceled, preserve the form and offer the picker or skip.”
- S2: “Normalize orientation, resize without upscaling the full image, re-encode as WebP where supported or JPEG otherwise, and discard original metadata.” “Start with a proposed 1,600 px long-edge cap and a 240 × 200 px thumbnail for the 96 × 80 routine slot.”
- S3: “Hash the resulting full-image bytes *before* opening the write transaction.” “Write the photo reference and thumbnail together.” “When replacing a photo, remove the old blob only if no exercise still references it, in the same transaction.”
- S4: “Verify recropping changes the thumbnail but not the logger’s full photo or history. Reload offline and confirm both images render.” “interfaz en español, código en inglés”.

## Tasks

- T1 · S1–S4 · inline (photo processing and transactional editor are one dependent flow) · functionally verified · `817d75e`

## Log

- L1: “sigue con el paso 4”
- L2: Risk items 1 and 4: replacement may remove an orphaned blob and concurrent updates must preserve shared references. No dependencies, schema version change, timer, wake lock, backup, or publication.
- L3: RED: focused test could not load the missing photo modules. GREEN: five photo tests and 26 total passed, with `npm run check` and `npm run build`; build retained generated warnings. Tests cover dimensions/crop, exact-byte deduplication, shared references, rollback during orphan deletion, stable history and stale recrop rejection.
- L4: Mobile Chromium at 390 CSS px used synthetic inputs: empty camera selection and invalid file retained the form; EXIF 6 turned a 2000 × 1200 JPEG into a 960 × 1600 full image without the orientation tag; simulated missing WebP produced JPEG without upscaling. Real canvas recropping changed persisted thumbnail bytes without changing full bytes. With the server stopped, the 240 × 200 thumbnail and 960 × 1600 logger image decoded after reload; no external requests. Native camera and physical phone behavior not checked.
- L5: Independent verifier met S1–S4 without blockers. The no-photo transcript matched baseline `7e92ddd`; two connections preserved shared/winning photo bundles and byte-identical rollback. Parent reran all five verifier probes in its scratch copy, then added durable codec/concurrency/rollback cases. Typecheck and all 29 tests passed.
- L6: Local photo commit `817d75e`. Native review refused runtime eligibility without an executable continuation; no receipt, switch change, publication, or Step 5 work.
