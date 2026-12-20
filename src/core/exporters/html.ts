import katex from 'katex';
import type { ContentBlock, NormalizedConversation } from '../../types/conversation';
import type { ExportOptions, ExportResult, FailedMediaItem } from '../../types/export';
import { getMediaBlob } from '../../storage/indexed-db';
import { blobToDataUrl } from '../media/media-bridge';
import { compressImageBlob } from '../media/image-processor';
import { buildExportBaseName, triggerBrowserDownload } from './zip-bundler';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLatexToMathML(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      output: 'mathml',
      throwOnError: false,
      strict: false
    });
  } catch {
    return `<code class="math-fallback">${escapeHtml(latex)}</code>`;
  }
}

export async function buildMediaDataUrlMap(
  conv: NormalizedConversation,
  options: ExportOptions,
  failedMedia: FailedMediaItem[]
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const [id, asset] of Object.entries(conv.mediaAssets)) {
    if (asset.status !== 'ready' || !asset.blobKey) {
      failedMedia.push({
        assetId: id,
        originalUrl: asset.originalUrl,
        reason: asset.errorReason || '图片未成功抓取'
      });
      continue;
    }
    const rec = await getMediaBlob(asset.blobKey);
    if (!rec) {
      failedMedia.push({ assetId: id, originalUrl: asset.originalUrl, reason: '本地缓存缺失' });
      continue;
    }
    const blob = options.compressImages
      ? await compressImageBlob(rec.blob, { maxWidth: options.maxImageWidth, quality: options.imageQuality })
      : rec.blob;
    map[id] = await blobToDataUrl(blob);
  }
  return map;
}

export function renderBlockToHtml(
  block: ContentBlock,
  conv: NormalizedConversation,
  mediaDataUrls: Record<string, string>
): string {
  switch (block.type) {
    case 'heading': {
      const tag = `h${block.level}`;
      return `<${tag}>${escapeHtml(block.text)}</${tag}>`;
    }
    case 'paragraph':
      return `<p>${escapeHtml(block.markdown).replace(/\n/g, '<br/>')}</p>`;
    case 'blockquote':
      return `<blockquote>${escapeHtml(block.markdown).replace(/\n/g, '<br/>')}</blockquote>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items.map((it) => `<li>${escapeHtml(it.markdown)}</li>`).join('');
      return `<${tag}>${items}</${tag}>`;
    }
    case 'table': {
      const thead = block.headers.length
        ? `<thead><tr>${block.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`
        : '';
      const tbody = `<tbody>${block.rows
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      return `<div class="table-wrap"><table>${thead}${tbody}</table></div>`;
    }
    case 'code': {
      const lang = block.language ? `<div class="code-lang">${escapeHtml(block.language)}</div>` : '';
      return `<div class="code-box">${lang}<pre><code>${escapeHtml(block.code)}</code></pre></div>`;
    }
    case 'math':
      return block.displayMode
        ? `<div class="math-block">${renderLatexToMathML(block.latex, true)}</div>`
        : renderLatexToMathML(block.latex, false);
    case 'media': {
      const asset = conv.mediaAssets[block.assetId];
      const dataUrl = mediaDataUrls[block.assetId];
      const alt = escapeHtml(asset?.alt || block.caption || '图片');
      if (dataUrl) {
        return `<figure class="media-fig"><img src="${dataUrl}" alt="${alt}" /></figure>`;
      }
      const link = asset?.originalUrl
        ? `（<a href="${escapeHtml(asset.originalUrl)}" target="_blank" rel="noreferrer">查看原链接</a>）`
        : '';
      return `<div class="media-missing">[图片抓取失败：${alt}]${link}</div>`;
    }
    case 'hr':
      return '<hr/>';
  }
}

const OFFLINE_CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body {
  margin: 0; padding: 32px 20px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.7; background: #f8fafc; color: #0f172a;
}
.page { max-width: 860px; margin: 0 auto; background: #fff; padding: 36px 40px; border-radius: 16px; box-shadow: 0 8px 28px rgba(15,23,42,.08); }
h1 { margin: 0 0 8px; font-size: 26px; }
.meta { font-size: 13px; color: #64748b; padding-bottom: 18px; border-bottom: 1px solid #e2e8f0; margin-bottom: 24px; }
.msg { padding: 18px 20px; border-radius: 12px; margin-bottom: 18px; border: 1px solid #e2e8f0; }
.msg.user { background: #eef2ff; border-color: #c7d2fe; }
.msg.assistant { background: #ffffff; }
.role { font-size: 12px; font-weight: 700; color: #4f46e5; margin-bottom: 8px; }
.msg.assistant .role { color: #0f172a; }
details.thinking { margin: 8px 0 12px; padding: 10px 14px; background: #f8fafc; border-left: 3px solid #94a3b8; border-radius: 6px; font-size: 13px; color: #475569; }
details.thinking > summary { cursor: pointer; font-weight: 600; user-select: none; }
details.thinking > .thinking-body { margin-top: 8px; white-space: pre-wrap; }
.code-box { margin: 12px 0; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; background: #f1f5f9; }
.code-lang { padding: 4px 12px; font-size: 11px; font-weight: 600; background: #e2e8f0; color: #475569; text-transform: uppercase; }
.code-box pre { margin: 0; padding: 12px 14px; overflow-x: auto; font-family: Consolas, "Courier New", monospace; font-size: 13px; line-height: 1.5; }
blockquote { margin: 10px 0; padding: 6px 14px; border-left: 4px solid #6366f1; color: #475569; background: #f8fafc; }
.table-wrap { overflow-x: auto; margin: 12px 0; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
th { background: #eef2ff; }
.math-block { overflow-x: auto; text-align: center; margin: 12px 0; font-size: 1.05em; }
.media-fig { margin: 12px 0; text-align: center; }
.media-fig img { max-width: 100%; height: auto; border-radius: 8px; border: 1px solid #e2e8f0; }
.media-missing { padding: 10px 12px; background: #fef2f2; color: #b91c1c; border-radius: 8px; font-size: 13px; }
@media (prefers-color-scheme: dark) {
  body { background: #0f172a; color: #f1f5f9; }
  .page { background: #1e293b; box-shadow: none; }
  .msg.user { background: #1e1b4b; border-color: #3730a3; }
  .msg.assistant { background: #1e293b; border-color: #334155; }
  .msg.assistant .role { color: #e2e8f0; }
  .code-box { background: #0f172a; border-color: #334155; }
  .code-lang { background: #334155; color: #cbd5e1; }
  th { background: #312e81; }
  th, td { border-color: #475569; }
  blockquote, details.thinking { background: #0f172a; color: #cbd5e1; }
}
`;

export async function exportOfflineHtml(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const failedMedia: FailedMediaItem[] = [];
  const mediaDataUrls = await buildMediaDataUrlMap(conv, options, failedMedia);

  const msgHtml = messages
    .map((msg) => {
      const role = msg.role === 'user' ? '提问' : '回答';
      const dur = msg.thinking?.durationSec ? `（用时 ${msg.thinking.durationSec} 秒）` : '';
      const thinkingHtml =
        msg.thinking && options.thinkingMode !== 'hidden'
          ? `<details class="thinking" ${options.thinkingMode === 'expanded' ? 'open' : ''}><summary>深度思考${dur}</summary><div class="thinking-body">${escapeHtml(msg.thinking.markdown)}</div></details>`
          : '';
      const body = msg.blocks.map((b) => renderBlockToHtml(b, conv, mediaDataUrls)).join('\n');
      return `<section class="msg ${msg.role}"><div class="role">#${msg.turnIndex + 1} · ${role}</div>${thinkingHtml}${body}</section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(conv.title)}</title><style>${OFFLINE_CSS}</style></head>
<body><article class="page"><h1>${escapeHtml(conv.title)}</h1>
<div class="meta">平台：${escapeHtml(conv.platform)} · 导出时间：${escapeHtml(new Date().toLocaleString('zh-CN', { hour12: false }))} · 共 ${messages.length} 条消息</div>
${msgHtml}</article></body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const fileName = `${buildExportBaseName(conv.title, options.fileNamePrefix)}.html`;
  await triggerBrowserDownload(blob, fileName);

  return {
    success: true,
    fileName,
    format: 'html',
    byteSize: blob.size,
    messageCount: messages.length,
    imageCount: Object.keys(mediaDataUrls).length,
    failedMedia
  };
}
