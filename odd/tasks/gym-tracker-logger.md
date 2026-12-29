# Gym tracker set logger
Branch: `feat/gym-tracker-foundation`; baseline `51876e7`; local delivery `ask-on-risk`.
Tests: Node test runner, Svelte checks, production build and mobile Chromium smoke; forecast ~750 authored lines.

## Specs

- S1: “Add set parsing, drafts, steppers, bulk entry, comparison, corrections, and recent sessions.” “Store what happened on each set, but make identical sets as quick to enter as a single line.”
- S2: “Open in this order: existing draft → current saved log → prior session suggestions → routine defaults.” “An explicitly entered `0` counts as a recorded load.” “Require at least one recorded set and explicitly confirm a short session, e.g. **Complete with 2 of 3 sets**.”
- S3: “Completion is derived from the existence of the log, not a second checkbox flag.” “Only show the checkmark after the transaction commits. On failure, retain the draft and prior saved state.” “On midnight rollover, don’t silently move an open draft to the new date”.
- S4: “Compare those two sets in the same order: **weight first, reps second**.” “Don’t convert units or skip an incompatible latest session to find an older match”. “A correction reuses that snapshot, including a `null` baseline. Show up to five earlier sessions in a collapsed list, expandable to exact sets.”
- S5: “interfaz en español, código en inglés”. Logger uses the existing photo and setup notes, theme and touch targets. No implementation of camera/crop, timer, wake lock or backup.

## Tasks

- T1 · S1–S5 · inline (repository, domain, and dependent sheet are one behavior) · functionally verified · `1d4ec53`

## Log

- L1: “procede con el paso 3”
- L2: Preserve the established IndexedDB version and keys. Risk item 4: concurrent edits and transactional log/draft writes. No new dependencies, network install, or publication.
- L3: RED: logger suite initially failed loading the missing repository; added an explicit RED for resuming and saving a dated draft after routine targets change, then made the original draft count authoritative. GREEN: `npm run check` (0 diagnostics), `npm run build` (retained generated warnings), and `TZ=Pacific/Auckland npm test` (18 passed).
- L4: A production Chromium context at 390 CSS px exercised a first session, explicit zero, close and draft reopen, short-session confirmation, cross-routine suggestions, steppers, bulk fill, expandable exact history, and a 56 CSS px save control. With the server stopped and network emulated offline, saved the second session, corrected one set, reloaded and observed the correction and unchanged comparison baseline; no external resources. No physical-device check.
- L5: Independent verification met S1, S2, S4, S5 and reproduced an S3 stale-write bug after discarding and recreating a draft at the same wall time. Observed targeted RED, then GREEN: use a distinct opaque revision per draft write and preserve compatibility with drafts without that field. Regression covers stale save, discard, and commit with unchanged persisted state, alongside full-photo and shared-workout probes. Typecheck and production build passed; all 21 tests passed.
- L6: Independent targeted recheck cleared S3. All three stale operations reject and leave serialized data unchanged; the new revision saves to the original workout. Baseline routine and schema behavior matched in the initial independent verification. No physical-device test.
- L7: Local logger commit `1d4ec53`. Native assessment refused runtime eligibility without an executable continuation; no receipt, switch change, publication, or Step 4 work.
