# Training Tracker

An offline-first gym routine planner for mobile browsers. The interface is in Spanish. This release includes the installable shell and local weekday routines, not set entry or camera capture.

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

## Static hosting

Serve `build/` at the root of an HTTPS origin. Serve `/200.html` as an ordinary file and rewrite navigation to `/` and `/settings` to that file when no asset matches. Do not rewrite missing JS, CSS, or worker assets to HTML. Serve `sw.js` with revalidation rather than a long-lived cache.

See [PRODUCT.md](PRODUCT.md) for scope and [DESIGN.md](DESIGN.md) for the theme.
