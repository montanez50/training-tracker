# Gym tracker foundation
Branch: `feat/gym-tracker-foundation`; delivery: `ask-on-risk` (local only), forecast ~650 authored lines.
Tests: Node test runner, Svelte checks, production build and browser smoke.

## Specs

- S1: “Scaffold SvelteKit, Tailwind, local assets, and the mobile layout. Prove the production PWA path early.” Verify “after **Offline ready**, a previously unvisited `/settings` and a cold reload work offline. No runtime third-party requests.”
- S2: “Add the schema, repository, local dates, weekday switcher, routine editing, and reuse of existing exercises.” Verify “Monday’s routine trained Tuesday records Tuesday; switching days never changes the actual date; midnight shows a fresh day without losing history. Rename and remove from a routine without deleting logs.”
- S3: “interfaz en español, código en inglés”. Implement the approved dark contact-sheet tokens, including the elevated outline `#7889A0`.

## Tasks

- T1 · S1/S3 · inline (foundation required by T2) · functionally verified · `ce7737d`
- T2 · S2/S3 · inline (depends on T1) · functionally verified · `ce7737d`

## Log

- L1: “vale entonces, procede con el plan de implementacion”
- L2: Previous scope: “Si aún no está cerrado, escríbeme una tabla breve con los tokens del tema oscuro de alto contraste y luego sí arrancamos con el Paso 1 y el Paso 2 (interfaz en español, código en inglés).”
- L3: User authorized public npm dependency retrieval without credentials. The workspace had no Git repository; initialized a local feature branch without staging existing tooling. No publishing. Set-entry UI, camera, timer, wake lock and backup implementation remain out of scope.
- L4: Vite preview did not serve `200.html`, which prevented the worker from installing. The loopback preview now serves the static adapter output, including the fallback. Production shell tests and Chromium client navigation to previously unvisited settings and reload passed under the DevTools offline profile.
- L5: `npm run check` passed with no diagnostics. Production build passed; generated SvelteKit const-tag and Workbox empty prerender-glob warnings remain. `TZ=Pacific/Auckland npm test` passed all 6 checks. In an isolated Chromium context at 390 CSS pixels, created, reused, renamed, and removed a routine assignment; separate day targets and the current local date held. With the loopback server stopped, directly opened settings, reloaded, created an exercise, and verified persistence on reload and no third-party resources.
- L6: Independent verifier found a concurrent assignment could discard differing targets while the UI reported success. This was reproduced, corrected, and pinned with a two-connection regression; identical assignments are still idempotent. The verifier's staging observation is explained by the parent adding the authorized files and README; existing tooling stays untracked. Added its other worker, style, and persisted-state probes. Typecheck, production build, and all 10 tests passed after correction.
- L7: Targeted independent recheck cleared both reported blockers. Conflicting writes preserve the winner and show an alert; identical retries are byte-identical and show the already-added notice. Verified with two database connections and actual submit/save handlers in Node. No physical-device or deployed-host verification was performed.
- L8: Local foundation commit `ce7737d`. Risk item 5: initial dependencies and static service-worker deployment. Native immutable review is unavailable here: its assessment exited 1 with the documented runtime eligibility refusal and no executable continuation. No receipt, switch change, remote operation, or further implementation.
