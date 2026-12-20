import type { MediaAsset, ParseWarning } from '../../types/conversation';
import { saveMediaBlob } from '../../storage/indexed-db';
import { fetchBlobViaContentOrSW, guessMimeFromUrl, resolveAbsoluteUrl } from './media-bridge';
import { drawImageElementToBlob } from './image-processor';
import { captureCanvasToBlob, rasterizeSvgToPng, serializeSvgElement } from './svg-rasterizer';

export interface MediaCollectResult {
  assets: Record<string, MediaAsset>;
  mediaIds: string[];
  warnings: ParseWarning[];
}

function getElementSize(el: Element): { w: number; h: number } {
  const rect = el.getBoundingClientRect();
  return {
    w: rect.width || Number(el.getAttribute('width')) || 0,
    h: rect.height || Number(el.getAttribute('height')) || 0
  };
}

function isLikelyUiIcon(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  const { w, h } = getElementSize(el);
  if (tag === 'svg') {
    if (el.closest('.katex, mjx-container, button, [role="button"], .md-code-block-banner, .md-code-block-banner-wrap')) {
      return true;
    }
    if ((w > 0 && w < 48) || (h > 0 && h < 48)) return true;
    const shapes = el.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line, text').length;
    return shapes < 2;
  }
  if (tag === 'img') {
    const src = (el.getAttribute('src') || '').toLowerCase();
    if (w > 0 && w <= 28 && h > 0 && h <= 28 && (src.includes('avatar') || src.includes('icon'))) {
      return true;
    }
    if (el.closest('button, [role="button"]') && w > 0 && w <= 32 && h > 0 && h <= 32) {
      return true;
    }
  }
  return false;
}

function replaceWithPlaceholder(doc: Document, target: Element, assetId: string, alt: string): void {
  const placeholder = doc.createElement('span');
  placeholder.setAttribute('data-aica-media-id', assetId);
  placeholder.setAttribute('data-aica-media-alt', alt);
  target.replaceWith(placeholder);
}

async function fetchImageWithFallback(
  liveImg: HTMLImageElement | undefined,
  src: string
): Promise<{ blob: Blob; mimeType: string }> {
  try {
    return await fetchBlobViaContentOrSW(src);
  } catch (fetchErr) {
    if (liveImg && liveImg.complete && liveImg.naturalWidth > 0) {
      const blob = await drawImageElementToBlob(liveImg);
      return { blob, mimeType: blob.type || 'image/png' };
    }
    throw fetchErr;
  }
}

export async function collectAndReplaceMedia(
  liveRoot: HTMLElement,
  cloneRoot: HTMLElement,
  msgId: string,
  collectMedia: boolean,
  preserveRawSvg = false
): Promise<MediaCollectResult> {
  const assets: Record<string, MediaAsset> = {};
  const mediaIds: string[] = [];
  const warnings: ParseWarning[] = [];
  const doc = cloneRoot.ownerDocument;
  let counter = 0;

  // 1. Process <img> elements (uploaded & generated images)
  const excludeThink = (el: Element) =>
    Boolean(el.closest('.ds-think-content, [class*="think-content"], [class*="reasoning"]'));
  const liveImgs = Array.from(liveRoot.querySelectorAll('img')).filter((el) => !excludeThink(el));
  const cloneImgs = Array.from(cloneRoot.querySelectorAll('img')).filter((el) => !excludeThink(el));
  for (let i = 0; i < cloneImgs.length; i++) {
    const cloneImg = cloneImgs[i];
    const liveImg = liveImgs[i];
    const rawSrc =
      liveImg?.currentSrc ||
      liveImg?.getAttribute('src') ||
      liveImg?.getAttribute('data-src') ||
      cloneImg.getAttribute('src') ||
      cloneImg.getAttribute('data-src') ||
      '';
    if (!rawSrc || (liveImg && isLikelyUiIcon(liveImg))) {
      cloneImg.remove();
      continue;
    }
    const src = resolveAbsoluteUrl(rawSrc);
    const assetId = `${msgId}-img-${counter++}`;
    const alt = cloneImg.getAttribute('alt') || `图片 ${counter}`;
    const isUploaded = Boolean(liveImg?.closest('[class*="file"], [class*="attach"], [class*="upload"]'));
    const asset: MediaAsset = {
      id: assetId,
      kind: isUploaded ? 'uploaded_image' : 'generated_image',
      originalUrl: src,
      alt,
      mimeType: guessMimeFromUrl(src),
      width: liveImg?.naturalWidth || undefined,
      height: liveImg?.naturalHeight || undefined,
      status: 'pending'
    };

    if (collectMedia) {
      try {
        const fetched = await fetchImageWithFallback(liveImg, src);
        const blobKey = `blob:${assetId}`;
        await saveMediaBlob(blobKey, fetched.blob, fetched.mimeType);
        asset.blobKey = blobKey;
        asset.mimeType = fetched.mimeType;
        asset.status = 'ready';
      } catch (err) {
        asset.status = 'failed';
        asset.errorReason = err instanceof Error ? err.message : String(err);
        warnings.push({
          code: 'MEDIA_FETCH_FAILED',
          message: `图片抓取失败：${alt}`,
          messageId: msgId,
          assetId
        });
      }
    }
    assets[assetId] = asset;
    mediaIds.push(assetId);
    replaceWithPlaceholder(doc, cloneImg, assetId, alt);
  }

  // 2. Process inline <svg> charts / Mermaid diagrams
  const liveSvgs = Array.from(liveRoot.querySelectorAll('svg')).filter((el) => !excludeThink(el));
  const cloneSvgs = Array.from(cloneRoot.querySelectorAll('svg')).filter((el) => !excludeThink(el));
  for (let i = 0; i < cloneSvgs.length; i++) {
    const liveSvg = liveSvgs[i];
    const cloneSvg = cloneSvgs[i];
    if (!liveSvg || !cloneRoot.contains(cloneSvg) || isLikelyUiIcon(liveSvg)) continue;

    const assetId = `${msgId}-svg-${counter++}`;
    const alt = liveSvg.getAttribute('aria-label') || `矢量图表 ${counter}`;
    const asset: MediaAsset = {
      id: assetId,
      kind: 'svg',
      alt,
      mimeType: 'image/png',
      status: 'pending'
    };
    if (collectMedia) {
      try {
        const result = await rasterizeSvgToPng(liveSvg, 2);
        const blobKey = `blob:${assetId}`;
        await saveMediaBlob(blobKey, result.blob, result.mimeType);
        asset.blobKey = blobKey;
        asset.mimeType = result.mimeType;
        asset.width = result.width;
        asset.height = result.height;
        if (preserveRawSvg) asset.svgSource = result.svgSource;
        asset.status = 'ready';
      } catch (err) {
        const fallback = serializeSvgElement(liveSvg);
        asset.status = 'failed';
        asset.svgSource = fallback.source;
        asset.errorReason = err instanceof Error ? err.message : String(err);
        warnings.push({ code: 'MEDIA_FETCH_FAILED', message: `矢量图光栅化失败：${alt}`, messageId: msgId, assetId });
      }
    }
    assets[assetId] = asset;
    mediaIds.push(assetId);
    replaceWithPlaceholder(doc, cloneSvg, assetId, alt);
  }

  // 3. Process <canvas> charts
  const liveCanvases = Array.from(liveRoot.querySelectorAll('canvas'));
  const cloneCanvases = Array.from(cloneRoot.querySelectorAll('canvas'));
  for (let i = 0; i < cloneCanvases.length; i++) {
    const liveCanvas = liveCanvases[i];
    const cloneCanvas = cloneCanvases[i];
    if (!liveCanvas || liveCanvas.width < 32 || liveCanvas.height < 32) continue;

    const assetId = `${msgId}-canvas-${counter++}`;
    const alt = liveCanvas.getAttribute('aria-label') || `画布图表 ${counter}`;
    const asset: MediaAsset = {
      id: assetId,
      kind: 'canvas',
      alt,
      mimeType: 'image/png',
      width: liveCanvas.width,
      height: liveCanvas.height,
      status: 'pending'
    };
    if (collectMedia) {
      try {
        const blob = await captureCanvasToBlob(liveCanvas);
        const blobKey = `blob:${assetId}`;
        await saveMediaBlob(blobKey, blob, 'image/png');
        asset.blobKey = blobKey;
        asset.status = 'ready';
      } catch (err) {
        asset.status = 'failed';
        asset.errorReason = err instanceof Error ? err.message : String(err);
        warnings.push({ code: 'MEDIA_FETCH_FAILED', message: `画布图表导出失败：${alt}`, messageId: msgId, assetId });
      }
    }
    assets[assetId] = asset;
    mediaIds.push(assetId);
    replaceWithPlaceholder(doc, cloneCanvas, assetId, alt);
  }

  return { assets, mediaIds, warnings };
}
