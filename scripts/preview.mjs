import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';

// Serve the adapter output, including the actual fallback required by the precache.
const output = new URL('../build/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2'
};
const port = Number(process.env.PORT ?? 4173);

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (!/^[\w/.-]+$/.test(pathname) || pathname.startsWith('//')) {
      response.writeHead(404).end();
      return;
    }
    const file = new URL(/^\/(?:(?:settings|reports)\/?)?$/.test(pathname) ? '200.html' : `.${pathname}`, output);
    if (!file.href.startsWith(output.href) || !(await stat(file)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': types[extname(file.pathname)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${port}`));
