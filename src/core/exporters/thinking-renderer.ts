import type { ThinkingBlock } from '../../types/conversation';
import type { ThinkingExportMode } from '../../types/export';

const HEADER_LINE_RE = /^(已深度思考|已思考|深度思考|思考过程|thought\s+for)(\s*[（(]?\s*(用时\s*)?\d+(\.\d+)?\s*(秒|s|sec)[）)]?)?[：:\s]*$/i;

export function sanitizeThinkingMarkdown(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').trim();
  if (!text) return '';

  // Remove duplicated thinking header lines at the start
  const lines = text.split('\n');
  while (lines.length > 0 && (!lines[0].trim() || HEADER_LINE_RE.test(lines[0].trim()))) {
    lines.shift();
  }
  text = lines.join('\n').trim();
  if (!text) return '';

  // Escape literal <details>/<summary> tags inside thinking so outer <details> never breaks
  text = text
    .replace(/<(\/?)(details|summary)(\b[^>]*)>/gi, '&lt;$1$2$3&gt;');

  // Ensure fenced code blocks inside thinking are balanced so </details> isn't swallowed
  const fenceMatches = text.match(/^[ \t]*`{3,}/gm);
  if (fenceMatches && fenceMatches.length % 2 === 1) {
    text = `${text}\n\`\`\``;
  }

  return text;
}

export function renderThinkingMarkdown(
  thinking: ThinkingBlock | undefined,
  mode: ThinkingExportMode
): string {
  if (!thinking || mode === 'hidden') return '';
  const body = sanitizeThinkingMarkdown(thinking.markdown);
  if (!body) return '';

  const duration = thinking.durationSec ? `（用时 ${thinking.durationSec} 秒）` : '';

  if (mode === 'obsidian_callout') {
    const quoted = body
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
    return `> [!abstract]- 深度思考${duration}\n${quoted}\n\n`;
  }

  if (mode === 'expanded') {
    const quoted = body
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
    return `> **深度思考${duration}**\n>\n${quoted}\n\n`;
  }

  // Default: standards-compliant HTML <details> collapsible block
  // Blank line after </summary> and before </details> ensures Markdown inside renders properly
  return `<details>\n<summary>深度思考${duration}</summary>\n\n${body}\n\n</details>\n\n`;
}
