# Gym tracker JSON backup and restore
Branch: `feat/gym-tracker-foundation`; baseline `1edea41`; local delivery `ask-on-risk`.
Tests: Node and fake IndexedDB, Svelte checks, production build and isolated Chromium; forecast ~900 authored lines.

## Specs

- S1: “**Export JSON** downloads a dated, versioned backup including photos.” “Encode photo and thumbnail blobs as base64 only in the backup.” “Omit transient timer state and the local data generation.”
- S2: “Reject malformed, unsupported, oversized, or inconsistent files before making changes.” “Preview counts for incoming and current data, state that replacement also removes current drafts, and offer **Export current data** and **Cancel** before **Replace local data**. No merge.”
- S3: “Apply restore atomically, so a failed import leaves the current data intact.” “In other tabs, invalidate stale views and reject writes carrying the old generation.”
- S4: “interfaz en español, código en inglés”. Document backup privacy and local data loss; verify photo-bearing round trip and failed restore preservation. No deployment or Step 7.

## Tasks

- T1 · S1–S4 · inline (validation, restore and generation fencing share one transaction contract) · functionally verified · `8c43e6f`

## Log

- L1: “procede con el paso 6”
- L2: Risk items 1 and 4: replace-only restore and concurrent stale writes. No real user data replacement during development, dependencies, uploads, or publication.
- L3: RED: backup tests initially failed loading the missing repository. GREEN: six backup cases and 42 total, zero typecheck diagnostics, and production build (retained generated warnings). Covered byte-exact round trip, invalid/oversized/inconsistent input, bomb-sized encoded headers, rollback after clearing and inserting, counts changed after preview, and same-ID restores fencing stale writers.
- L4: In isolated 390 CSS px Chromium contexts, exported a real WebP photo and three sets, rejected malformed input, previewed and canceled without writes, exported current data before replace, then restored to a fresh context. A second open tab abandoned a stale editor after replacement. JPEG bytes validated separately. With the server stopped, an offline reload decoded restored thumbnail/full photo and read a stored set, with no external requests. No physical-device check.
- L5: Independent S1/S3/S4 met, and the no-restore transcript matched the baseline. S2 found two rejected-input gaps: correction drafts incompatible with their saved logs and unreferenced photo bytes. Observed RED on both; GREEN after sharing the saved-settings invariant with the logger and requiring full-image references. Removed routine memberships do not prevent retaining legitimate history or drafts. Focused cases, typecheck, build and 44 tests passed.
- L6: Targeted independent S2 recheck cleared both blockers. Invalid files left stored state byte-identical, and a valid round trip kept drafts and logs outside routine membership. No broader sweep or physical-device test.
- L7: Local backup commit `8c43e6f`. Native review refused runtime eligibility without an executable continuation. No receipt, switch change, publication, or Step 7 work.
