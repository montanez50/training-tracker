import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const build = new URL('../../build/', import.meta.url);
const read = (file) => readFile(new URL(file, build), 'utf8');

test('the local display font is shipped and available with the precached shell', async () => {
  const fontPath = 'fonts/montserrat-latin.woff2';
  const [font, worker] = await Promise.all([readFile(new URL(fontPath, build)), read('sw.js')]);
  assert.equal(font.subarray(0, 4).toString(), 'wOF2');
  assert.ok(worker.includes(`url:"${fontPath}"`));
});

test('the production shell precaches the navigation fallback and all shipped client chunks', async () => {
  const [html, worker, files] = await Promise.all([
    read('200.html'),
    read('sw.js'),
    readdir(new URL('_app/immutable/', build), { recursive: true }),
  ]);
  assert.match(html, /<html lang="es"/);
  assert.match(worker, /createHandlerBoundToURL\(["']200\.html["']\)/);
  assert.match(worker, /url:["']200\.html["']/);
  const chunks = files.filter((file) => /\.(?:js|css)$/.test(file));
  assert.ok(chunks.length > 3);
  for (const chunk of chunks) {
    assert.ok(worker.includes(`_app/immutable/${chunk}`), `${chunk} is not precached`);
  }
});

test('install metadata points at local, precached icons in the declared sizes', async () => {
  const [text, worker] = await Promise.all([read('manifest.webmanifest'), read('sw.js')]);
  const manifest = JSON.parse(text);
  assert.equal(new URL(manifest.start_url, 'https://tracker.test').pathname, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.lang, 'es');
  for (const [size, purpose] of [[192, 'any'], [512, 'any'], [512, 'maskable']]) {
    const icon = manifest.icons.find((entry) => entry.purpose === purpose && entry.sizes === `${size}x${size}`);
    assert.ok(icon);
    assert.match(icon.src, /^\/icons\/[\w-]+\.png$/);
    assert.ok(worker.includes(icon.src.slice(1)));
    const png = await readFile(new URL(icon.src.slice(1), build));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test('generated navigation fallback uses precached local assets and only handles app routes', async () => {
  const [worker, html, manifestText] = await Promise.all([read('sw.js'), read('200.html'), read('manifest.webmanifest')]);
  let navigation;
  let precached;
  runInNewContext(worker, {
    self: { define() {}, addEventListener() {} },
    define([module], setup) {
      assert.match(module, /^\.\/workbox-[\da-f]+$/);
      setup({
        clientsClaim() {}, cleanupOutdatedCaches() {},
        precacheAndRoute(entries) { precached = new Set(entries.map(({ url }) => url)); },
        createHandlerBoundToURL(url) { return url; },
        NavigationRoute: class { constructor(url, options) { this.url = url; this.options = options; } },
        registerRoute(route) { navigation = route; }
      });
    }
  });
  assert.equal(navigation.url, '200.html');
  assert.ok(precached.has(navigation.url));
  const allows = (url) => navigation.options.allowlist.some((pattern) => pattern.test(url));
  for (const url of ['/', '/?source=icon', '/settings', '/settings/', '/settings?from=offline',
    '/reports', '/reports/', '/reports?from=offline']) assert.ok(allows(url), url);
  for (const url of ['/settings-old', '/settings/extra', '/reports/extra', '/_app/missing.js', '/api/typo']) assert.ok(!allows(url), url);
  const references = [...html.matchAll(/(?:href=|import\()"([^"]+)"/g)].map((match) => match[1]);
  for (const url of [...references, ...JSON.parse(manifestText).icons.map(({ src }) => src), '/manifest.webmanifest']) {
    assert.match(url, /^\/(?!\/)/);
    assert.ok(precached.has(url.slice(1)), url);
  }
});

test('shipped theme applies the elevated outline to data-entry controls', async () => {
  const assets = new URL('_app/immutable/assets/', build);
  const css = (await Promise.all((await readdir(assets)).filter((name) => name.endsWith('.css'))
    .map((name) => readFile(new URL(name, assets), 'utf8')))).join('\n');
  assert.match(css, /--color-outline-raised:\s*#7889a0\b/i);
  assert.match(css, /input[^{}]*select[^{}]*textarea[^{}]*\{[^}]*border:[^;}]*var\(--color-outline-raised\)/);
});
