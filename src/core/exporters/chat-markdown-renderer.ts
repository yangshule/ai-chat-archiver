import { Marked, Renderer, type Tokens } from 'marked';
import katex from 'katex';
import type { NormalizedConversation } from '../../types/conversation';
import { escapeHtml } from './html';

function renderMath(latex: string, displayMode: boolean): string {
  try {
    const html = katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false
    });
    return displayMode ? `<div class="chat-math-block">${html}</div>` : html;
  } catch {
    return `<code>${escapeHtml(latex)}</code>`;
  }
}

function maskMathOutsideCode(input: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const stash = (latex: string, displayMode: boolean): string => {
    const idx = tokens.length;
    tokens.push(renderMath(latex.trim(), displayMode));
    return `AICAMATH${idx}END`;
  };

  // Preserve fenced code blocks and inline code spans untouched
  const parts = input.split(/(```[\s\S]*?```|````[\s\S]*?````|`[^`\n]+`)/g);
  const out = parts.map((part, i) => {
    if (i % 2 === 1) return part;
    let s = part.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => stash(expr, true));
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr: string) => stash(expr, true));
    s = s.replace(/\\\(([^\n]+?)\\\)/g, (_m, expr: string) => stash(expr, false));
    s = s.replace(/(?<!\\)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_m, expr: string) => stash(expr, false));
    return s;
  });

  return { masked: out.join(''), tokens };
}

export function renderChatMarkdownToHtml(
  markdown: string,
  conv: NormalizedConversation,
  mediaDataUrls: Record<string, string>
): string {
  if (!markdown || !markdown.trim()) return '';
  const { masked, tokens } = maskMathOutsideCode(markdown);

  const renderer = new Renderer();
  const baseTable = renderer.table.bind(renderer);

  renderer.html = ({ text }: Tokens.HTML | Tokens.Tag) => escapeHtml(text);

  renderer.code = ({ text, lang }: Tokens.Code) => {
    const safeLang = (lang || '').trim().split(/\s+/)[0] || '';
    const langLabel = safeLang ? escapeHtml(safeLang) : 'text';
    return `<div class="chat-code"><div class="chat-code-bar"><span class="chat-code-lang">${langLabel}</span></div><pre><code>${escapeHtml(text)}</code></pre></div>`;
  };

  renderer.image = ({ href, text }: Tokens.Image) => {
    const alt = escapeHtml(text || '图片');
    if (href && href.startsWith('asset://')) {
      const assetId = href.slice('asset://'.length);
      const dataUrl = mediaDataUrls[assetId];
      if (dataUrl) {
        return `<figure class="chat-figure"><img src="${dataUrl}" alt="${alt}" /></figure>`;
      }
      const asset = conv.mediaAssets[assetId];
      const fallbackUrl = asset?.originalUrl ? `（原链：${escapeHtml(asset.originalUrl)}）` : '';
      return `<div class="chat-media-missing">[图片未获取：${alt}]${fallbackUrl}</div>`;
    }
    if (href && /^(data:image\/|https?:\/\/)/i.test(href)) {
      return `<figure class="chat-figure"><img src="${escapeHtml(href)}" alt="${alt}" /></figure>`;
    }
    return `<div class="chat-media-missing">[图片：${alt}]</div>`;
  };

  renderer.table = (token: Tokens.Table) => `<div class="chat-table-wrap">${baseTable(token)}</div>`;

  const instance = new Marked({ gfm: true, breaks: true, renderer });
  let html = instance.parse(masked, { async: false }) as string;
  html = html.replace(/AICAMATH(\d+)END/g, (_m, idxStr: string) => tokens[Number(idxStr)] ?? '');
  return html;
}
