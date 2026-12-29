import type { Crop, Exercise, Photo } from './types.ts';

export const PHOTO_LONG_EDGE = 1600;
export const THUMBNAIL_WIDTH = 240;
export const THUMBNAIL_HEIGHT = 200;
export const MAX_PHOTO_BYTES = 24 * 1024 * 1024;
export const MAX_PHOTO_PIXELS = 50_000_000;

export type PreparedPhoto = { photo: Photo; crop: Crop; thumbnail: Blob };
export type PhotoChange = { image: PreparedPhoto; expected: Pick<Exercise, 'photoId' | 'crop'> };
export type CropSettings = { zoom: number; horizontal: number; vertical: number };
export const defaultCrop = (): CropSettings => ({ zoom: 1, horizontal: 0.5, vertical: 0.5 });

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

export function resizedDimensions(width: number, height: number) {
  const scale = Math.min(1, PHOTO_LONG_EDGE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function cropFor(width: number, height: number, settings: CropSettings): Crop {
  const ratio = THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT;
  const zoom = clamp(settings.zoom, 1, 3);
  const w = Math.min(1, height * ratio / width) / zoom;
  const h = Math.min(1, width / (height * ratio)) / zoom;
  return { x: (1 - w) * clamp(settings.horizontal), y: (1 - h) * clamp(settings.vertical), width: w, height: h };
}

export function settingsFor(width: number, height: number, crop: Crop): CropSettings {
  const full = cropFor(width, height, defaultCrop());
  return {
    zoom: clamp(full.width / crop.width, 1, 3),
    horizontal: crop.width === 1 ? 0.5 : clamp(crop.x / (1 - crop.width)),
    vertical: crop.height === 1 ? 0.5 : clamp(crop.y / (1 - crop.height))
  };
}

export function sameCrop(a: Crop | null, b: Crop | null) {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
