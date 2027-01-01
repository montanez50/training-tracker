# Workout audit follow-up
Branch: `feat/audit-workout-usability`; baseline `5c3f1fc`; local delivery `ask-on-risk`; forecast ~850 authored lines.
Verification: Node, Svelte check, production build, isolated Chromium at 390 and 320 px and 200% text.

## Specs

- S1: “**Copiar a todas** rellenará solo las filas completamente vacías. Una fila con peso o reps escritos no se toca. El botón estará desactivado hasta que la serie de origen sea válida.”
- S2: “En `⋯` quedará **Reemplazar N series**, con confirmación y opción de **Deshacer**. Quitar una serie con datos también se podrá deshacer.”
- S3: “Introducir peso ya no rellenará las reps. El objetivo se verá como sugerencia, con una acción explícita como **Usar 10 reps**. Para una serie sin carga, habrá un acceso **Sin peso** que introduzca `0`.”
- S4: “Marcar, explicar y enfocar **solo el campo incorrecto**. Mantener **Reps** también en su nombre accesible.” “Al confirmar un guardado parcial o un descarte, llevar el foco al aviso, no directamente a **Guardar**. Al cancelar, devolverlo al control que abrió la confirmación.”
- S5: “Mostrar **Borrador guardado** después de que el autoguardado termine correctamente” and “Dejar **Descartar borrador** en un lugar fijo de la sesión, no en el menú de una serie.”
- S6: “Acercar las **notas de la máquina** al nombre sin empujar las primeras series fuera de pantalla.”
- S7: “una marca **Continuar registro** en la ficha correspondiente.” “En una rutina vacía, sugerir **Elegir existente** solo si hay ejercicios disponibles.”
- S8: “Avisar al cerrar **Añadir/Editar ejercicio** solo si hay cambios sin guardar. Si no hay foto, pedir un nombre para identificar el ejercicio.”
- S9: “Cargar las miniaturas fuera de pantalla cuando hagan falta” (retain eager loading of the first visible machine images).
- S10: “Ajustar la vista previa de **Restaurar copia** para que la comparación y el botón de reemplazo sean accesibles a **320 px con texto al 200 %**, sin cambiar cómo funciona la restauración.”
- S11: “**El temporizador se queda fuera de Registrar.** Solo corregiremos el foco al iniciarlo o detenerlo desde Rutina.”
- S12: “alinear el color de la barra del navegador con el fondo.”
- S13: “Probar con datos de ejemplo, a **390 y 320 px**, con **texto al 200 %** y navegación por teclado. La prueba clave: si ya anotaste **40 kg × 8**, copiar otra serie no debe cambiarla; y si introduces solo el peso, **las reps deben seguir vacías**.”

## Tasks

- T1 · S1–S6, S13 · delegated inline workspace (logger unit in parallel with T2) with inline correction · `c58c032`; functional and independent proof passed; receipt unavailable
- T2 · S7–S9, S13 · delegated inline workspace (exercise editor/routine unit in parallel with T1) with inline correction · `5d2542e`, `d0c63ba`; functional and independent proof passed; receipt unavailable
- T3 · S10–S12, S13 · inline (isolated settings/rest/chrome changes) · `ddce211`; focused proof passed; receipt unavailable

## Log

- L1: “procede”
- L2: “si, quitalo, lo demas me parece bien hazme un plan de implementacion para todo eso”. The accepted plan's exact criteria are above. The timer is intentionally not surfaced in Registrar. No storage schema, backup format, or publishing changes.
- L3: Baseline evidence: delegated critiques scored 24/40 and 25/40; the technical browser audit scored 14/20. Restore preview reached 497 CSS px on a 320 px viewport at 200% text. The focus failures and accidental copy/rep behavior were observed on isolated data. The work is divided by independent UI behavior, not file count.
- L4: T3 RED 0/3 against the baseline preview; the long-filename restore fixture expanded to 1577 px, timer focus did not move, and theme color differed. GREEN 3/3 in isolated production Chromium; typecheck/build passed and existing backup/rest checks passed 15/15. Scope is restore layout, rest focus, and browser chrome only. Risk: none (no change to replacement semantics, timer persistence, or release configuration). Native assessment exited 1 before returning a transition because this runtime is ineligible; no mode change or publication.
- L5: T2 RED 6/7 Node and 0/5 Chromium; GREEN 7/7 Node and 5/5 Chromium on an isolated production build, with typecheck/build passing. Parent spot check reran `TZ=Pacific/Auckland node --test tests/integration/routines.test.ts` (7/7). Existing exercise sharing and targets, editing without changes, and photo-only saves were preserved. A distant test thumbnail did not decode until scroll. Risk: none (new indexed read and UI guards, not data migration or changed store writes). Native assessment refused before issuing a transition; no mode change or publication. Seam between logger saves and the routine badge is pending.
- L6: T1 RED 13/14 Node and 10/19 Chromium; GREEN 14/14 Node, 19/19 Chromium, and typecheck/build in the isolated writer snapshot. Parent spot check reran `TZ=Pacific/Auckland node --test tests/integration/logger.test.ts` (14/14). Risk: item 1 (replace, remove, and undo can alter already-persisted draft rows; schema and session save path are unchanged). Escalated assessment returned no native transition because this runtime is ineligible. Independent verification and combined-browser seam are pending.
- L7: Combined candidate: `npm run check` reported zero diagnostics; `npm run build` passed; `TZ=Pacific/Auckland npm test` passed 49/49; `node --test tests/integration/{mobile-logger,routine-audit,shell-audit}.browser.mjs` against isolated production preview passed 27/27, including same-day draft resume, 320 px / 200% logging and restore preview, and stale undo preserving newer draft values. `git diff --check` passed. Independent verification is in progress.
- L8: Independent probes passed 14/16 combined and 13/13 baseline comparison checks. They found no persisted-draft integrity failure but found S6 (the first set was clipped at 320×568 with 200% text) and S9 (photo-less rows promoted offscreen photos to eager). The focused regression tests failed on the pre-correction candidate (0/2). The correction compacts logger chrome only on short, narrow viewports and assigns eager image priority by row position. The regression tests passed 2/2; the combined suites passed 49/49 Node and 28/28 Chromium. Typecheck, production build and diff check passed. Independent targeted recheck of S6/S9 requested.
- L9: Independent recheck passed 2/2: the first set header fit above the scroll boundary at 320×568/200%; the offscreen mixed-list thumbnail had no source and was lazy, while the first was eager. All S1–S13 now have functional evidence. Risk: item 1 for `c58c032` (changes to persisted draft rows), none for the thumbnail correction `d0c63ba`. Final receipt assessment refused before issuing a transition due to runtime eligibility; no mode change, push, or PR. No physical-phone checks were run.
