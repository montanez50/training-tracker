# Gym tracker mobile visual redesign
Branch: `feat/gym-tracker-foundation`; baseline `1e84502`; local delivery `ask-on-risk`.
Tests: Node, Svelte check, production build and isolated mobile Chromium; forecast ~540 authored lines.

## Specs

- S1: “todo muy plano con mucho boton no hay animaciones y con fuentes genericas”. Apply “tambien el mismo diseño en todo” as one visual system for the mobile workflow, editor, rest controls and settings.
- S2: Approved Rutina sketch: “la máquina es lo primero que ves y toda la fila lleva al registro”; editing and setup retain separate, accessible paths.
- S3: Approved Registrar sketch: “la primera serie ya está a la vista: las cifras ganan protagonismo, las demás series se pliegan y **Guardar** queda abajo.” “La transición propuesta conecta la miniatura con la cabecera del registro.”
- S4: “sin cambiar cómo se guardan tus entrenamientos”. Preserve dates, actual sets, drafts, progress, offline storage, existing photos, timers and backup. Keep the best-set reps shortcut deferred. Keep the UI Spanish, with readable scaled text, touch targets, focus and reduced motion.
- S5: “lo que entregaste no coincide en nada con el boceto”. “procede” authorizes correcting Rutina and Registrar against the approved first image: compact headers, condensed display, photo-first rows and side-by-side steppers where they fit. Compare production screenshots at 390 CSS px with the approved artwork. Keep stored data and the narrow/scaled-text fallbacks.

## Tasks

- T1 · S1–S4 · inline (shared system and one continuous routine-to-logger flow) · implemented and functionally verified in `b0208af`; receipt unavailable
- T2 · S5 · inline (one existing flow, no storage or production configuration changes) · `d811aa3`; functional and visual evidence captured; receipt unavailable

## Log

- L1: “si y bueno creo que tambien el mismo diseño en todo no?”
- L2: The viewed sketches are design-direction references, not literal phone art to ship. No new photo assets, no storage migration, no dependency additions or publishing. File assets must remain local and be available offline.
- L3: Independent Chromium verification passed the production worker, offline font, baseline-to-current upgrade with a live draft, and data preservation. It found clipped weights and displaced first inputs; the browser probes observed RED before correction. The steppers now stack when needed and longer setup notes use a disclosure. The final independent recheck verified both 9- and 46-character notes at 320×844 and 200%, with both first-set inputs visible and keyboard access to the full notes. All S# were met by functional verification.
- L4: Final checks: `npm run check` (zero diagnostics), `npm run build` (success, existing unmatched prerender glob warning), `TZ=Pacific/Auckland npm test` (45/45), production mobile smoke (passed), `node --test tests/integration/mobile-logger.browser.mjs` with the documented local browser settings (4/4), and `git diff --check` (clean). Physical device installation, camera, Wake Lock and vibration remain unverified.
- L5: Risk: item 5 (production precache configuration). Independent verification passed, but the native assessment exited 1 before issuing a review transition because this runtime is not eligible for immutable receipt review. No receipt, mode change, or publication. The work unit stays together to keep the shared system, both screens, offline font, and regression probes reviewable as one flow.
- L6: “lo que entregaste no coincide en nada con el boceto”. “supongo que debe de ser relativamente sencillo porque el diseño ya lo tiene”. “procede”. The approved reference is the first image, not the previous implementation. Dependencies, state schema, photos, and workout logic are out of scope. Use the exact approved local SVG/PNG sketches for visual comparison.
- L7: RED reproduced the separate header at 390×844 and, during the visual pass, clipping of two-digit repetitions. GREEN: four production browser cases at 390×844, 320×568, and 320×844 at 200% passed, including large reps and three-decimal weights. `npm run check` (zero diagnostics), `npm run build` (success), `TZ=Pacific/Auckland npm test` (45/45), and `git diff --check` passed. The separate Chromium capture run passed add/apply/remove/save, settings navigation, and access to screen options. Both 390 px comparisons use isolated comparable sample data and the existing approved illustration only as demo input, not shipping assets. Remaining visual differences include secondary controls that are not depicted in the sketch and the native device-home indicator omitted from the app.
- L8: Risk: none (presentation and disclosure changes in the approved UI; unchanged storage, workflow logic, dependencies, and build configuration). Native assessment refused before returning a transition because the runtime was not eligible; no receipt, mode change, or publication.
