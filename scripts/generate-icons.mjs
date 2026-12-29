import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync, crc32 } from 'node:zlib';

const out = new URL('../static/icons/', import.meta.url);
await mkdir(out, { recursive: true });

function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(payload));
  return Buffer.concat([length, payload, checksum]);
}

for (const [name, size] of [['app-192', 192], ['app-512', 512], ['maskable-512', 512], ['apple-180', 180]]) {
  const pixels = Buffer.alloc(size * (size * 3 + 1));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const rect = (x, y, l, t, r, b) => x >= l && x < r && y >= t && y < b;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = col / size, y = row / size;
      const frame = rect(x, y, .22, .27, .78, .73) && !rect(x, y, .25, .30, .75, .70);
      const bar = rect(x, y, .34, .48, .66, .52) || rect(x, y, .33, .39, .39, .61) || rect(x, y, .61, .39, .67, .61);
      pixels.set(bar ? [189, 235, 255] : frame ? [120, 137, 160] : [12, 20, 36], row * (size * 3 + 1) + col * 3 + 1);
    }
  }
  await writeFile(new URL(`${name}.png`, out), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))
  ]));
}
