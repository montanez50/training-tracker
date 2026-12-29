import {
  MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS, THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH, resizedDimensions, type PreparedPhoto
} from '../../domain/photos.ts';
import type { Crop, Photo } from '../../domain/types.ts';

export class PhotoInputError extends Error {
  readonly reason: 'size' | 'format' | 'dimensions' | 'decode' | 'encode';
  constructor(reason: PhotoInputError['reason']) {
    super(reason);
    this.reason = reason;
  }
}

export function imageFormat(bytes: Uint8Array) {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if ([0xff, 0xd8, 0xff].every((value, i) => bytes[i] === value)) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') {
    const brands = [ascii(8, 12)];
    for (let i = 16; i + 4 <= bytes.length; i += 4) brands.push(ascii(i, i + 4));
    if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'image/avif';
    if (brands.some((brand) => ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand))) return 'image/heic';
  }
  return null;
}

export async function digestPhoto(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function decode(blob: Blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* The browser's image element may support additional camera formats. */ }
  }
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new PhotoInputError('decode'));
      image.src = url;
    });
    return { image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (cause) {
    URL.revokeObjectURL(url);
    throw cause;
  }
}

async function render(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new PhotoInputError('encode');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    draw(context);
    const encode = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    const webp = await encode('image/webp', 0.82).catch(() => null);
    if (webp?.type === 'image/webp' && webp.size) return webp;
    const jpeg = await encode('image/jpeg', 0.84);
    if (jpeg?.type === 'image/jpeg' && jpeg.size) return jpeg;
    throw new PhotoInputError('encode');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function normalizePhoto(input: Blob): Promise<Photo> {
  if (!input.size || input.size > MAX_PHOTO_BYTES) throw new PhotoInputError('size');
  const mime = imageFormat(new Uint8Array(await input.slice(0, 128).arrayBuffer()));
  if (!mime) throw new PhotoInputError('format');
  const raster = await decode(input.slice(0, input.size, mime));
  try {
    if (!raster.width || !raster.height || raster.width * raster.height > MAX_PHOTO_PIXELS ||
        Math.max(raster.width, raster.height) > 12_000) throw new PhotoInputError('dimensions');
    const { width, height } = resizedDimensions(raster.width, raster.height);
    const blob = await render(width, height, (context) => context.drawImage(raster.image, 0, 0, width, height));
    return { id: await digestPhoto(blob), blob, mime: blob.type, width, height };
  } finally {
    raster.close();
  }
}

export async function prepareThumbnail(photo: Photo, crop: Crop): Promise<PreparedPhoto> {
  const raster = await decode(photo.blob);
  try {
    const thumbnail = await render(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, (context) => context.drawImage(
      raster.image, crop.x * raster.width, crop.y * raster.height, crop.width * raster.width,
      crop.height * raster.height, 0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT
    ));
    return { photo, crop, thumbnail };
  } finally {
    raster.close();
  }
}
