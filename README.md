# Training Tracker

An offline-first gym tracker for mobile browsers. The interface is in Spanish. This release includes local weekday routines, set logging, corrections, recent exercise history, exercise photos, and rest controls. Backups are not implemented yet.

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

Open `http://127.0.0.1:4173`. Wait for **Disponible sin conexión**, then stop the preview and open `/settings` or reload `/`. Use the same origin so the browser can reach its local service worker and IndexedDB. Choose another test port with `PORT=4174 npm run preview`; browser storage is separate for each port.

## Verify set logging

1. Add an exercise, choose **Registrar**, and enter a weight (including `0` for an unloaded set). Close the sheet and reopen it to check the draft.
2. Use **Aplicar a todas** to copy a series, or remove unrecorded rows and explicitly confirm a short session.
3. Choose **Revisar** after completion to correct the same session. Earlier sessions and their exact sets appear in **Sesiones recientes**. Comparison uses the heaviest set first, then reps; it is not a total-volume score.

## Exercise photos

Use **Tomar foto** or **Elegir foto** when editing an exercise. If the browser does not launch the camera, choose an existing image instead. Adjust the thumbnail before saving; the logger shows the full frame. Images are resized and re-encoded on the device, never uploaded. A compatible JPEG, PNG, or WebP is the safest fallback if a device-specific format cannot be opened.

## Rest controls

Choose **60 s**, **90 s**, or **120 s** to start or replace the only active timer. **Detener** clears it. The timer uses a saved deadline, so navigation and reopening do not reset it. An expired timer shows **Descanso terminado** after reopening; do not rely on background vibration.

**Mantener pantalla encendida** saves a preference, not a guarantee. Its status shows whether the browser actually holds the lock. Recording sets does not require vibration or Wake Lock support.

## Static hosting

Serve `build/` at the root of an HTTPS origin. Serve `/200.html` as an ordinary file and rewrite navigation to `/` and `/settings` to that file when no asset matches. Do not rewrite missing JS, CSS, or worker assets to HTML. Serve `sw.js` with revalidation rather than a long-lived cache.

See [PRODUCT.md](PRODUCT.md) for scope and [DESIGN.md](DESIGN.md) for the theme.
