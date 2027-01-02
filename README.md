# Training Tracker

An offline-first gym tracker for mobile browsers. The interface is in Spanish. It supports local weekday routines, set logging, corrections, exercise history and photos, rest controls, and backup and restore.

## Run locally

Use Node.js 24 or later.

```sh
npm ci
npm run dev
```

To exercise the service worker, use the production output instead:

```sh
npm run check
npm run build
npm test
npm run preview
```

Open `http://127.0.0.1:4173`. Wait for **Disponible sin conexión**, then stop the preview and open `/settings` or `/reports`, or reload `/`. Use the same origin so the browser can reach its local service worker and IndexedDB. Choose another test port with `PORT=4174 npm run preview`; browser storage is separate for each port.

Open **Reportes** from **Rutina** to review saved training dates and reveal the sets for a selected day. **Opciones de reportes** changes the month or the device’s weekly goal (three days by default). Streaks use the current goal for all weeks and count real dates, not assigned routine days or drafts. Exercise progress shows the best saved set per session for the chosen period and unit. Reports use existing history; the goal is a device preference and is not included in JSON backups.

## Verify set logging

1. Tap an exercise to enter the weight and actual reps for each set. **Sin peso** enters `0`, and **Usar … reps** fills the suggested target only when tapped. A completed row shows its own last recorded set. An unfinished row can show a dated reference from another session. Long setup notes are available under **Notas de la máquina** next to the machine name.
2. **Copiar a todas** fills only completely blank sets. To overwrite filled values, open the expanded set's options and confirm **Reemplazar N series**. You can undo a replacement or removal until your next edit. **+ Serie** adds a set, and **Borrador guardado** appears only after the draft saves on the device. Draft discard is in the session footer; saving a partial session requires confirmation.
3. Choose **Revisar** after completion to correct the same session. **Historial** shows the previous sets grouped by date. The separate **Mejor anterior** comparison uses the heaviest set first, then reps; it is not a total-volume score.

Use **Elegir existente** beside **+ Añadir** to reuse an exercise from another day. To edit this routine, select **Editar rutina**, tap a card, then select **Listo** to return to logging. The editor uses the same title, scrolling body and anchored save action as the set logger.

In Rutina, **Continuar registro** marks a saved draft for the selected routine and training date. Empty routines offer reuse only when an eligible exercise exists. The exercise editor warns before discarding unsaved changes and requires a name only when there is no photo.

The routine selector shows Monday through Friday. To make up a workout on Saturday, select the missed routine; the session is still recorded on Saturday. Hiding the weekend from the selector does not remove previous workouts.

With a running production preview and a local Playwright driver and Chromium installation, the responsive logger checks can be run separately:

```sh
TRACKER_PREVIEW_URL=http://127.0.0.1:4173 \
TRACKER_BROWSER_DRIVER=/absolute/path/to/playwright-core/index.mjs \
TRACKER_CHROMIUM=/absolute/path/to/chromium \
node --test tests/integration/mobile-logger.browser.mjs
```

## Exercise photos

Use **Tomar foto** or **Elegir foto** when editing an exercise. If the browser does not launch the camera, choose an existing image instead. Adjust the thumbnail before saving; the logger shows the full frame. Images are resized and re-encoded on the device, never uploaded. A compatible JPEG, PNG, or WebP is the safest fallback if a device-specific format cannot be opened.

## Rest controls

Choose **60 s**, **90 s**, or **120 s** to start the timer. To choose a different duration, press **Detener** and pick another preset. The timer uses a saved deadline, so navigation and reopening do not reset it. An expired timer shows **Descanso terminado** after reopening; do not rely on background vibration.

Tap **Pantalla** to turn **Mantener pantalla encendida** on or off. The badge highlights only while the browser holds the lock; if unavailable, the app shows a status message instead. Recording sets does not require vibration or Wake Lock support.

## Backup and restore

In **Ajustes**, choose **Exportar JSON** for a dated copy of routines, exercises, logs, drafts, photos, and the screen preference. Photos are included; store the file privately. Backups do not include a running timer.

Choose **Restaurar JSON** to validate a copy and compare its counts with your current data. You can export the current data or cancel without changing anything. **Reemplazar datos locales** is replace-only and stops the timer. Unsupported, invalid, or oversized files (over 32 MB) are rejected. If the device cannot write an otherwise valid copy, the existing dataset is retained.

## Static hosting

Serve `build/` at the root of an HTTPS origin. Serve `/200.html` as an ordinary file and rewrite navigation to `/`, `/settings`, and `/reports` to that file when no asset matches. Do not rewrite missing JS, CSS, or worker assets to HTML. Serve `sw.js` with revalidation rather than a long-lived cache.

See [PRODUCT.md](PRODUCT.md) for scope and [DESIGN.md](DESIGN.md) for the theme.

The bundled Montserrat display face is served and precached locally; its license is in `static/fonts/LICENSE-Montserrat.txt`.
# training-tracker
# training-tracker
# training-tracker
