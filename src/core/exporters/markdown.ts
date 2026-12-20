import JSZip from 'jszip';
import type { MediaAsset, NormalizedConversation, NormalizedMessage } from '../../types/conversation';
import type { ExportOptions, ExportResult, FailedMediaItem } from '../../types/export';
import { getMediaBlob } from '../../storage/indexed-db';
import { blobToDataUrl, extFromMime } from '../media/media-bridge';
import { compressImageBlob } from '../media/image-processor';
import { renderThinkingMarkdown } from './thinking-renderer';
import { buildExportBaseName, triggerBrowserDownload } from './zip-bundler';

function formatMessageHeader(msg: NormalizedMessage, includeTimestamp: boolean): string {
  const roleLabel = msg.role === 'user' ? '### 提问' : '### 回答';
  if (includeTimestamp && msg.timestamp) {
    const timeStr = new Date(msg.timestamp).toLocaleString('zh-CN', { hour12: false });
    return `${roleLabel} · ${timeStr}`;
  }
  return roleLabel;
}

function renderThinking(msg: NormalizedMessage, mode: ExportOptions['thinkingMode']): string {
  return renderThinkingMarkdown(msg.thinking, mode);
}

function buildMarkdownHeader(conv: NormalizedConversation, messages: NormalizedMessage[]): string {
  const lines = [
    `# ${conv.title}`,
    '',
    `- **来源平台**：${conv.platform}`,
    `- **原文链接**：${conv.url}`,
    `- **导出时间**：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `- **消息条数**：${messages.length}`,
    '',
    '---',
    ''
  ];
  return lines.join('\n');
}

async function resolveAssetReplacement(
  asset: MediaAsset,
  idx: number,
  options: ExportOptions,
  zip: JSZip | null,
  failedMedia: FailedMediaItem[]
): Promise<string> {
  const alt = (asset.alt || `图片 ${idx + 1}`).replace(/[\[\]]/g, '');
  if (options.markdownImageMode === 'remote_link') {
    if (!asset.originalUrl) return `> [图片缺失：${alt}]`;
    return `![${alt}](${asset.originalUrl})\n\n> 提示：此图片为平台原始外链，可能因鉴权或签名过期无法显示。`;
  }
  if (asset.status !== 'ready' || !asset.blobKey) {
    failedMedia.push({
      assetId: asset.id,
      originalUrl: asset.originalUrl,
      reason: asset.errorReason || '图片未成功抓取'
    });
    return asset.originalUrl
      ? `> [图片抓取失败：${alt}（[查看原链接](${asset.originalUrl})）]`
      : `> [图片抓取失败：${alt}]`;
  }
  const rec = await getMediaBlob(asset.blobKey);
  if (!rec) {
    failedMedia.push({ assetId: asset.id, originalUrl: asset.originalUrl, reason: '本地缓存缺失' });
    return `> [图片本地缓存缺失：${alt}]`;
  }
  const finalBlob = options.compressImages
    ? await compressImageBlob(rec.blob, { maxWidth: options.maxImageWidth, quality: options.imageQuality })
    : rec.blob;
  if (options.markdownImageMode === 'base64') {
    const dataUrl = await blobToDataUrl(finalBlob);
    return `![${alt}](${dataUrl})`;
  }
  const ext = extFromMime(finalBlob.type || rec.mimeType);
  const relPath = `assets/img-${String(idx + 1).padStart(3, '0')}.${ext}`;
  zip?.file(relPath, finalBlob);
  if (options.preserveRawSvg && asset.svgSource) {
    zip?.file(`assets/img-${String(idx + 1).padStart(3, '0')}.svg`, asset.svgSource);
  }
  return `![${alt}](${relPath})`;
}

export async function exportMarkdown(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const zip = options.markdownImageMode === 'zip_assets' ? new JSZip() : null;
  const failedMedia: FailedMediaItem[] = [];
  const assetReplacementCache = new Map<string, string>();
  let assetCounter = 0;

  const chunks: string[] = [buildMarkdownHeader(conv, messages)];

  for (const msg of messages) {
    let body = msg.markdown;
    for (const assetId of msg.mediaIds) {
      const asset = conv.mediaAssets[assetId];
      if (!asset) continue;
      let replacement = assetReplacementCache.get(assetId);
      if (!replacement) {
        replacement = await resolveAssetReplacement(asset, assetCounter++, options, zip, failedMedia);
        assetReplacementCache.set(assetId, replacement);
      }
      const placeholderRegex = new RegExp(`!\\[[^\\]]*\\]\\(asset://${assetId}\\)`, 'g');
      body = body.replace(placeholderRegex, replacement);
    }

    const header = formatMessageHeader(msg, options.includeTimestamp);
    const thinking = msg.role === 'assistant' ? renderThinking(msg, options.thinkingMode) : '';
    chunks.push(`${header}\n\n${thinking}${body}\n\n---\n`);
  }

  const fullMarkdown = chunks.join('\n');
  const baseName = buildExportBaseName(conv.title, options.fileNamePrefix);

  let outputBlob: Blob;
  let fileName: string;
  if (zip) {
    zip.file(`${baseName}.md`, fullMarkdown);
    outputBlob = await zip.generateAsync({ type: 'blob' });
    fileName = `${baseName}.zip`;
  } else {
    outputBlob = new Blob([fullMarkdown], { type: 'text/markdown;charset=utf-8' });
    fileName = `${baseName}.md`;
  }

  await triggerBrowserDownload(outputBlob, fileName);

  return {
    success: true,
    fileName,
    format: 'markdown',
    byteSize: outputBlob.size,
    messageCount: messages.length,
    imageCount: assetCounter,
    failedMedia
  };
}
