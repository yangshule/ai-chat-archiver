import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { cleanCodeBlockChrome, detectCodeLanguage, extractCodeText } from './code-detector';
import type { CodeBlockMeta, MathNode } from '../../types/conversation';
import { restoreMathTokens } from './math-extractor';

export interface MarkdownConvertResult {
  markdown: string;
  codeBlocks: CodeBlockMeta[];
}

export function createTurndownService(
  msgId: string,
  codeBlocks: CodeBlockMeta[]
): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*'
  });
  td.use(gfm);

  // Strip UI noise buttons/toolbars from code blocks and messages
  td.remove(['script', 'style', 'noscript', 'button']);

  // Preserve DeepSeek / standard fenced code blocks with language
  td.addRule('fencedCodeWithLang', {
    filter(node) {
      return node.nodeName === 'PRE';
    },
    replacement(_content, node) {
      const preEl = node as Element;
      const language = detectCodeLanguage(preEl);
      const code = extractCodeText(preEl);
      const id = `${msgId}-code-${codeBlocks.length}`;
      codeBlocks.push({
        id,
        language,
        code,
        lineCount: code ? code.split('\n').length : 0
      });
      const fence = code.includes('```') ? '````' : '```';
      return `\n\n${fence}${language}\n${code}\n${fence}\n\n`;
    }
  });

  // Preserve media asset placeholders inserted prior to conversion
  td.addRule('aicaMediaPlaceholder', {
    filter(node) {
      return node.nodeName === 'SPAN' && (node as Element).hasAttribute('data-aica-media-id');
    },
    replacement(_content, node) {
      const el = node as Element;
      const id = el.getAttribute('data-aica-media-id') || '';
      const alt = (el.getAttribute('data-aica-media-alt') || 'image').replace(/[\[\]]/g, '');
      return `\n\n![${alt}](asset://${id})\n\n`;
    }
  });

  // Preserve math placeholder tokens untouched (prevent underscore escaping)
  td.addRule('aicaMathPlaceholder', {
    filter(node) {
      return node.nodeName === 'SPAN' && (node as Element).hasAttribute('data-aica-math-token');
    },
    replacement(_content, node) {
      return (node as Element).getAttribute('data-aica-math-token') || '';
    }
  });

  return td;
}

export function convertCloneToMarkdown(
  cloneRoot: HTMLElement,
  msgId: string,
  mathTokens: Record<string, MathNode>
): MarkdownConvertResult {
  cleanCodeBlockChrome(cloneRoot);
  const codeBlocks: CodeBlockMeta[] = [];
  const td = createTurndownService(msgId, codeBlocks);
  let md = td.turndown(cloneRoot);
  md = restoreMathTokens(md, mathTokens);
  md = md.replace(/\n{3,}/g, '\n\n').trim();
  return { markdown: md, codeBlocks };
}
