# Training reports
Branch: `feat/training-reports`; baseline `14be8b6`; delivery `ask-on-risk`; estimated 480 authored lines. Preview and verify before delivery.
Runner: Node, Svelte check, production build, and isolated Chromium.

## Specs
- S1: «los dias en los que fui racha y estadisticas de progreso de entrenamiento»; use saved sessions, actual training dates, and distinct calendar days; omit drafts.
- S2: «3 días por semana como meta inicial editable» and «Si la cambias, la app recalcula la racha con el nuevo objetivo y lo indica.»; Monday–Sunday; an ongoing week does not break the streak.
- S3: «rangos de 4 y 12 semanas» and «No mezclar kg y lb ni inventar puntos para días sin registros.»; use the existing best-set rule, with an accessible series list.
- S4: «recuerda que como ya tienes el diseño tiene que quedar tal cual»; approved local reference `.impeccable/mocks/reportes.html` and its 390/320 px captures. Keep calendar, streak, chart, spacing, colors and typography; replace demo-only text and data with live equivalents.
- S5: «Todo funciona sin conexión y sin cambiar el flujo de Registrar.» and «no cambiar el formato de las copias de seguridad»; serve and reload the new route offline.

## Tasks
- T1 · S1–S3 · inline · `884a8cf`; pure rules and read-only data access checked.
- T2 · S2–S5 · inline · `4cb7010`; functional and independent verification passed; receipt unavailable.

## Log
- L1: «vale ahora que ya tienes el diseño procede con la implementacion, recuerda que como ya tienes el diseño tiene que quedar tal cual»
- L2: Existing Dexie records contain real local dates and persisted sets. Use the existing `topSet` rule and keep the weekly goal as a device preference outside the backup. The reference is an approved HTML sketch, not a new visual identity.
- L3: RED: report tests could not import the new repository and the baseline navigation rule rejected `/reports`. GREEN: four focused Node tests, 53 full Node tests and 29 Chromium checks passed. Final closed-state layout refinement passed the focused browser scenario, typecheck, build, Impeccable detector and diff check. Captures at 390 and 320 px use isolated sample history. Risk: item 5 (production and service-worker navigation fallback). Native assessment refused due to runtime eligibility; independent verification requested.
- L4: Independent verification met S1–S5. A fresh offline tab opened all `/reports` URL variants from the service worker, while unmatched routes and assets still missed; Rutina and Ajustes worked on base and candidate. An offline Tuesday routine saved on Wednesday in New York counted only on Wednesday; the goal changed the streak and left backup bytes identical. Week boundaries, date deduplication, range cutoffs and separate units passed. Compared both viewport captures to the approved reference. Added durable regressions for these offline and backup seams; the combined Chromium suite passed 30/30. Kept the screen and its browser tests in one coherent delivery despite 525 authored changed lines. No physical-device check, mode change, push, or PR.
