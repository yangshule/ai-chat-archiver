export interface CompressOptions {
  maxWidth: number;
  quality: number;
}

export async function compressImageBlob(blob: Blob, options: CompressOptions): Promise<Blob> {
  if (blob.type === 'image/svg+xml' || blob.type === 'image/gif') return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    if (bitmap.width <= options.maxWidth && blob.size < 400_000) {
      bitmap.close();
      return blob;
    }
    const scale = bitmap.width > options.maxWidth ? options.maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return blob;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const targetMime = blob.type === 'image/png' && blob.size < 600_000 ? 'image/png' : 'image/jpeg';
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, options.quality)
    );
    return out && out.size > 0 && out.size < blob.size ? out : blob;
  } catch {
    return blob;
  }
}

export function drawImageElementToBlob(img: HTMLImageElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        reject(new Error('Image has zero dimensions'));
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('canvas.toBlob returned null'));
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}

export async function convertBlobToPngIfNeeded(blob: Blob): Promise<Blob> {
  const mime = blob.type.toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/gif') {
    return blob;
  }
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, bitmap.width);
  canvas.height = Math.max(1, bitmap.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return blob;
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return out && out.size > 0 ? out : blob;
}
