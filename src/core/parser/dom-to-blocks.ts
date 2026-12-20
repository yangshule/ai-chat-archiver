import type { ContentBlock, MathNode } from '../../types/conversation';
import { detectCodeLanguage, extractCodeText } from './code-detector';

export function buildContentBlocks(
  cloneRoot: HTMLElement,
  msgId: string,
  mathTokens: Record<string, MathNode>
): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let codeCounter = 0;

  const walkChildren = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      const tag = child.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;
        const text = (child.textContent || '').trim();
        if (text) blocks.push({ type: 'heading', level, text });
      } else if (tag === 'pre') {
        const code = extractCodeText(child);
        blocks.push({
          type: 'code',
          id: `${msgId}-code-${codeCounter++}`,
          language: detectCodeLanguage(child),
          code
        });
      } else if (tag === 'hr') {
        blocks.push({ type: 'hr' });
      } else if (tag === 'table') {
        const headers = Array.from(child.querySelectorAll('thead th, tr:first-child th')).map((th) =>
          (th.textContent || '').trim()
        );
        const bodyRows = Array.from(child.querySelectorAll('tbody tr'));
        const rows = (bodyRows.length ? bodyRows : Array.from(child.querySelectorAll('tr')).slice(headers.length ? 1 : 0))
          .map((tr) => Array.from(tr.querySelectorAll('td, th')).map((cell) => (cell.textContent || '').trim()));
        blocks.push({ type: 'table', headers, rows });
      } else if (tag === 'blockquote') {
        const text = (child.textContent || '').trim();
        if (text) blocks.push({ type: 'blockquote', markdown: text });
      } else if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(child.children)
          .filter((li) => li.tagName.toLowerCase() === 'li')
          .map((li) => ({ markdown: (li.textContent || '').trim() }));
        if (items.length) blocks.push({ type: 'list', ordered: tag === 'ol', items });
      } else if (tag === 'span' && child.hasAttribute('data-aica-math-token')) {
        const token = child.getAttribute('data-aica-math-token') || '';
        const math = mathTokens[token];
        if (math) blocks.push({ type: 'math', id: math.id, displayMode: math.displayMode, latex: math.latex });
      } else if (tag === 'span' && child.hasAttribute('data-aica-media-id')) {
        blocks.push({
          type: 'media',
          assetId: child.getAttribute('data-aica-media-id') || '',
          caption: child.getAttribute('data-aica-media-alt') || undefined
        });
      } else if (tag === 'p') {
        const text = (child.textContent || '').trim();
        if (text) blocks.push({ type: 'paragraph', markdown: text });
      } else if (child.children.length > 0) {
        walkChildren(child);
      } else {
        const text = (child.textContent || '').trim();
        if (text) blocks.push({ type: 'paragraph', markdown: text });
      }
    }
  };

  walkChildren(cloneRoot);
  return blocks;
}

export function buildPlainTextSummary(text: string, maxLen = 64): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '（空消息 / 仅含图片或代码块）';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export function estimateCharCount(markdown: string): number {
  return markdown.replace(/\s+/g, '').length;
}
