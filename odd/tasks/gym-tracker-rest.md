# Gym tracker rest controls
Branch: `feat/gym-tracker-foundation`; baseline `8d385d2`; local delivery `ask-on-risk`.
Tests: Node with controlled clock and fake IndexedDB, Svelte checks, production build and Chromium; forecast ~585 authored lines.

## Specs

- S1: “Tap **60s**, **90s**, or **120s** to start one timer. Show remaining time and **Stop**. Keep it running when switching days or opening the logger.”
- S2: “Store a deadline and recalculate from it after backgrounding or reopening. If the timer expired while away, show the finished state on return; don’t promise a background buzz.” “At zero, show **Rest finished** and vibrate where available.”
- S3: “Show wake-lock status explicitly.” “If wake lock is unsupported or released, reflect that state and retry on return when the toggle is still on. Neither capability blocks logging.”
- S4: “interfaz en español, código en inglés”. Header control and compact bottom timer across views. No export or restore.

## Tasks

- T1 · S1–S4 · inline (persistent state and dependent shell controls) · functionally verified · `f3ab3c7`

## Log

- L1: “sigue con el paso 5”
- L2: Risk item 4: timer transitions, cross-tab completion, and in-flight Wake Lock acquisition. Keep the app-state schema unchanged. No dependency install or publication.
- L3: RED: focused test could not load the missing modules. GREEN: five focused tests, all 34 tests, typecheck with zero diagnostics, and production build (retained generated warnings). Controlled tests cover stale stop, one completion claim, deadline/visibility, late Wake Lock cleanup and unsupported, denied and released states.
- L4: Chromium at 390 CSS px used a stub Wake Lock and vibration to verify release/retry and no background buzz, replaced presets and confirmed one timer held across a weekday switch and opening the logger. With the server stopped, reloaded the same deadline (1:06 left), simulated unavailable Wake Lock/vibration, and successfully saved a session offline. No third-party requests. Physical screen-sleep/vibration behavior not checked.
- L5: Independent S1/S3/S4 met; S2 RED reproduced a skipped vibration after a continuously foreground callback arrived 1,501 ms after the deadline. The fix bases eligibility on foreground continuity rather than an elapsed grace period and ignores stale callbacks across transitions. Added late-tick/obsolete-callback and logger-isolation regressions. GREEN: focused cases, zero typecheck diagnostics, production build and 35 tests.
- L6: Targeted S2 recheck cleared the blocker. Late foreground vibrated once; return/reopen after expiry did not; an obsolete callback after hide/return did not consume the fresh tick. Parent spot check and the durable obsolete-callback regression passed with typecheck and all 36 tests. The initial independent verifier confirmed normalized logger output matched baseline.
- L7: Local rest controls commit `f3ab3c7`. Native assessment refused runtime eligibility without an executable continuation. No receipt, switch change, publication, or Step 6 work.
