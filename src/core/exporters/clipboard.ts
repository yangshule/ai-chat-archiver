import type { NormalizedConversation } from '../../types/conversation';
import type { ClipboardCopyMode, ExportOptions } from '../../types/export';
import { escapeHtml, renderBlockToHtml } from './html';
import { renderThinkingMarkdown } from './thinking-renderer';

function buildPlainMarkdown(conv: NormalizedConversation, options: ExportOptions): string {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const lines: string[] = [`# ${conv.title}`, ''];
  for (const msg of messages) {
    lines.push(`### ${msg.role === 'user' ? '提问' : '回答'}`);
    lines.push('');
    if (msg.thinking && options.thinkingMode !== 'hidden') {
      lines.push(renderThinkingMarkdown(msg.thinking, options.thinkingMode).trim(), '');
    }
    let body = msg.markdown;
    for (const id of msg.mediaIds) {
      const asset = conv.mediaAssets[id];
      const url = asset?.originalUrl || '';
      const alt = asset?.alt || '图片';
      const re = new RegExp(`!\\[[^\\]]*\\]\\(asset://${id}\\)`, 'g');
      body = body.replace(re, url ? `![${alt}](${url})` : `[图片：${alt}]`);
    }
    lines.push(body, '', '---', '');
  }
  return lines.join('\n').trim();
}

export async function copyConversationToClipboard(
  conv: NormalizedConversation,
  mode: ClipboardCopyMode,
  options: ExportOptions
): Promise<{ ok: boolean; error?: string; charCount: number }> {
  const mdText = buildPlainMarkdown(conv, options);
  try {
    if (mode === 'markdown') {
      await navigator.clipboard.writeText(mdText);
      return { ok: true, charCount: mdText.length };
    }

    const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
    const messages = conv.messages
      .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
      .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
      .sort((a, b) => a.index - b.index);

    const htmlParts = [`<h1>${escapeHtml(conv.title)}</h1>`];
    for (const msg of messages) {
      htmlParts.push(`<h3>${msg.role === 'user' ? '提问' : '回答'}</h3>`);
      htmlParts.push(...msg.blocks.map((b) => renderBlockToHtml(b, conv, {})));
      htmlParts.push('<hr/>');
    }
    const htmlBlob = new Blob([htmlParts.join('\n')], { type: 'text/html' });
    const textBlob = new Blob([mdText], { type: 'text/plain' });
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })]);
    return { ok: true, charCount: mdText.length };
  } catch (err) {
    try {
      await navigator.clipboard.writeText(mdText);
      return { ok: true, charCount: mdText.length };
    } catch {
      return { ok: false, error: err instanceof Error ? err.message : String(err), charCount: 0 };
    }
  }
}
