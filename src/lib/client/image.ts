import { IMAGE_MAX_BYTES } from '../linkmeta';

export const THUMB_SIDE = 640;
export const PHOTO_SIDE = 1280;

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export async function prepareImage(file: File, maxSide: number = THUMB_SIDE): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('type');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.82, 0.68, 0.5]) {
      const blob = await encode(canvas, quality);
      if (blob && blob.size <= IMAGE_MAX_BYTES) return blob;
    }
  } catch {}
  if (file.size <= IMAGE_MAX_BYTES && /^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) return file;
  throw new Error('image');
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(blob);
  });
}
