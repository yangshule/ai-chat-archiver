import type { MediaFetchResponse } from '../../types/messages';

export function resolveAbsoluteUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl, location.href).href;
  } catch {
    return rawUrl;
  }
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) throw new Error('Invalid data URL');
  const mimeType = match[1] || 'image/png';
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || '';
  if (isBase64) {
    return { blob: base64ToBlob(payload, mimeType), mimeType };
  }
  const decoded = decodeURIComponent(payload);
  return { blob: new Blob([decoded], { type: mimeType }), mimeType };
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

export async function fetchBlobViaContentOrSW(rawUrl: string): Promise<{ blob: Blob; mimeType: string }> {
  const url = resolveAbsoluteUrl(rawUrl);

  // Tier 0: inline data: URL direct decode
  if (url.startsWith('data:')) {
    return dataUrlToBlob(url);
  }

  // Tier 1: Direct fetch with credentials (same-origin / authenticated CDN)
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) return { blob, mimeType: blob.type || guessMimeFromUrl(url) };
    }
  } catch {
    // Continue to anonymous CORS attempt
  }

  // Tier 2: Anonymous CORS fetch (fixes servers returning Access-Control-Allow-Origin: *)
  if (!url.startsWith('blob:')) {
    try {
      const res = await fetch(url, { credentials: 'omit', mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) return { blob, mimeType: blob.type || guessMimeFromUrl(url) };
      }
    } catch {
      // Continue to SW proxy
    }

    // Tier 3: Background Service Worker proxy fetch (uses host_permissions)
    const swResp = (await chrome.runtime.sendMessage({
      type: 'FETCH_MEDIA_VIA_SW',
      url,
      referer: location.href
    })) as MediaFetchResponse | undefined;

    if (swResp?.ok && swResp.base64) {
      const mimeType = swResp.mimeType || guessMimeFromUrl(url);
      return { blob: base64ToBlob(swResp.base64, mimeType), mimeType };
    }
    throw new Error(swResp?.error || `无法拉取图片资源: ${url}`);
  }

  throw new Error(`无法读取本地 blob 图片: ${url}`);
}

export function guessMimeFromUrl(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.avif')) return 'image/avif';
  return 'image/png';
}

export function extFromMime(mimeType: string): string {
  if (mimeType.includes('jpeg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('svg')) return 'svg';
  if (mimeType.includes('avif')) return 'avif';
  return 'png';
}
