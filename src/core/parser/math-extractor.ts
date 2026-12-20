import type { MathNode } from '../../types/conversation';

export interface MathExtractionResult {
  mathNodes: MathNode[];
  tokens: Record<string, MathNode>;
}

const TOKEN_PREFIX = 'AICA_MATH_TOKEN_';

function isDisplayMath(el: Element): boolean {
  if (el.classList.contains('katex-display')) return true;
  if (el.parentElement?.classList.contains('katex-display')) return true;
  if (el.getAttribute('display') === 'block') return true;
  if (el.tagName.toLowerCase() === 'mjx-container' && el.hasAttribute('display')) return true;
  const tag = el.tagName.toLowerCase();
  return tag === 'div' || tag === 'section';
}

function readLatexFromElement(el: Element): { latex: string; source: MathNode['source'] } | null {
  const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  if (annotation?.textContent?.trim()) {
    return { latex: annotation.textContent.trim(), source: 'katex-annotation' };
  }
  const dataLatex = el.getAttribute('data-latex') || el.getAttribute('data-tex') || el.getAttribute('data-math');
  if (dataLatex?.trim()) {
    return { latex: dataLatex.trim(), source: 'data-attr' };
  }
  const mjxAssist = el.querySelector('mjx-assistive-mml annotation[encoding="application/x-tex"]');
  if (mjxAssist?.textContent?.trim()) {
    return { latex: mjxAssist.textContent.trim(), source: 'mathjax' };
  }
  const scriptTex = el.querySelector('script[type^="math/tex"]');
  if (scriptTex?.textContent?.trim()) {
    return { latex: scriptTex.textContent.trim(), source: 'mathjax' };
  }
  return null;
}

export function extractAndReplaceMath(root: HTMLElement, msgId: string): MathExtractionResult {
  const mathNodes: MathNode[] = [];
  const tokens: Record<string, MathNode> = {};
  const candidates = Array.from(
    root.querySelectorAll('.katex-display, .katex, mjx-container, [data-latex], [data-tex], [data-math]')
  );

  // Process outer elements first and skip nested children already replaced
  let counter = 0;
  for (const el of candidates) {
    if (!root.contains(el)) continue;
    if (el.classList.contains('katex') && el.closest('.katex-display') && el.closest('.katex-display') !== el) {
      continue;
    }
    const found = readLatexFromElement(el);
    if (!found) continue;

    const displayMode = isDisplayMath(el);
    const id = `${msgId}-math-${counter++}`;
    const node: MathNode = { id, displayMode, latex: found.latex, source: found.source };
    mathNodes.push(node);

    const token = `${TOKEN_PREFIX}${id}__`;
    tokens[token] = node;

    const placeholder = root.ownerDocument.createElement('span');
    placeholder.setAttribute('data-aica-math-token', token);
    placeholder.textContent = token;
    el.replaceWith(placeholder);
  }

  return { mathNodes, tokens };
}

export function restoreMathTokens(markdown: string, tokens: Record<string, MathNode>): string {
  let out = markdown;
  for (const [token, node] of Object.entries(tokens)) {
    const wrapped = node.displayMode ? `\n\n$$\n${node.latex}\n$$\n\n` : `$${node.latex}$`;
    const escapedToken = token.replace(/_/g, '\\_');
    out = out.split(token).join(wrapped).split(escapedToken).join(wrapped);
  }
  return out;
}
