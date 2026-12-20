import type { ComposerHandles, DomHealthReport, MessageDomHandle, SidebarConversationItem } from '../types/adapter';
import type { MediaAsset, MessageRole, NormalizedMessage, ParseWarning } from '../types/conversation';
import { BaseChatAdapter, stableHash } from './base';
import { collectAndReplaceMedia } from '../core/media/asset-collector';
import { extractAndReplaceMath } from '../core/parser/math-extractor';
import { convertCloneToMarkdown } from '../core/parser/markdown-converter';
import { buildContentBlocks, buildPlainTextSummary, estimateCharCount } from '../core/parser/dom-to-blocks';
import { sanitizeThinkingMarkdown } from '../core/exporters/thinking-renderer';

function findDeepSeekRole(el: HTMLElement, index: number): MessageRole {
  const dataRole = el.getAttribute('data-role') || el.getAttribute('data-message-author-role') || '';
  if (dataRole.includes('user')) return 'user';
  if (dataRole.includes('assistant') || dataRole.includes('bot')) return 'assistant';

  // Assistant messages contain .ds-markdown or thinking block
  if (el.querySelector('.ds-markdown, .ds-think-content, .md-code-block, .katex')) {
    return 'assistant';
  }
  const style = getComputedStyle(el);
  if (style.justifyContent === 'flex-end' || style.alignItems === 'flex-end' || el.className.includes('user')) {
    return 'user';
  }
  return index % 2 === 0 ? 'user' : 'assistant';
}

const THINK_HEADER_RE = /(已深度思考|已思考|深度思考|Thought\s+for)/i;

interface ThinkingDomInfo {
  el: HTMLElement | null;
  toggleEl: HTMLElement | null;
  durationSec?: number;
}

function parseThinkDuration(text: string): number | undefined {
  const m = text.match(/(?:用时|for)\s*(\d+(?:\.\d+)?)\s*(?:秒|s\b|sec)/i);
  return m ? Math.round(Number(m[1])) : undefined;
}

function findDeepSeekThinkingEl(rootEl: HTMLElement): ThinkingDomInfo {
  // Strategy 1: direct semantic class match
  let el = rootEl.querySelector<HTMLElement>(
    '.ds-think-content, [class*="think-content"], [class*="reasoning-content"], [class*="thought-content"]'
  );
  // Strategy 2: find toggle header text ("已思考（用时 X 秒）" / "已深度思考")
  let toggleEl: HTMLElement | null = null;
  const candidates = Array.from(rootEl.querySelectorAll<HTMLElement>('button, [role="button"], div, span'));
  for (const node of candidates) {
    if (node.children.length > 4) continue;
    const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (t.length > 0 && t.length <= 40 && THINK_HEADER_RE.test(t)) {
      toggleEl = node;
      break;
    }
  }
  if (!el && toggleEl) {
    const sibling = toggleEl.nextElementSibling as HTMLElement | null;
    if (sibling && !sibling.querySelector('.ds-markdown:last-child') && (sibling.textContent?.trim().length ?? 0) > 0) {
      el = sibling;
    } else if (toggleEl.parentElement && toggleEl.parentElement !== rootEl) {
      const pSib = toggleEl.parentElement.nextElementSibling as HTMLElement | null;
      if (pSib && !pSib.classList.contains('ds-markdown')) {
        el = pSib;
      }
    }
  }
  const durationText = toggleEl?.textContent || rootEl.textContent?.slice(0, 120) || '';
  return { el, toggleEl, durationSec: parseThinkDuration(durationText) };
}

function collectMessageContainers(doc: Document): { elements: HTMLElement[]; strategy: string } {
  // Tier 1: Primary DeepSeek semantic classes
  const primary = Array.from(doc.querySelectorAll<HTMLElement>('.ds-message'));
  if (primary.length > 0) {
    return { elements: primary, strategy: 'primary(.ds-message)' };
  }

  // Tier 2: Semantic attributes / structural markdown blocks
  const semantic = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-message-id], [data-testid*="message"]')
  ).filter((el) => !el.parentElement?.closest('[data-message-id], [data-testid*="message"]'));
  if (semantic.length > 0) {
    return { elements: semantic, strategy: 'semantic([data-message-id])' };
  }

  // Tier 3: Heuristic - walk up from .ds-markdown blocks to their common list container
  const mdNodes = Array.from(doc.querySelectorAll<HTMLElement>('.ds-markdown, .markdown-body'));
  if (mdNodes.length > 0) {
    const first = mdNodes[0];
    let listParent: HTMLElement | null = first.parentElement;
    while (listParent && listParent !== doc.body) {
      if (listParent.children.length >= mdNodes.length && listParent.children.length >= 2) {
        const items = Array.from(listParent.children).filter(
          (c): c is HTMLElement => c instanceof HTMLElement && (c.textContent?.trim().length ?? 0) > 0
        );
        if (items.length >= 2) {
          return { elements: items, strategy: 'heuristic(markdown-siblings)' };
        }
      }
      listParent = listParent.parentElement;
    }
  }
  return { elements: [], strategy: 'none' };
}

export class DeepSeekAdapter extends BaseChatAdapter {
  readonly platform = 'deepseek' as const;
  readonly displayName = 'DeepSeek';
  readonly hostPatterns = ['https://chat.deepseek.com/*'];
  readonly version = '1.0.0';

  private lastAssets = new Map<string, Record<string, MediaAsset>>();
  private lastWarnings = new Map<string, ParseWarning[]>();

  match(url: URL): boolean {
    return url.hostname === 'chat.deepseek.com';
  }

  getConversationId(url: URL): string | null {
    const m = url.pathname.match(/\/a\/chat\/s\/([^/?#]+)/);
    return m?.[1] ?? null;
  }

  getConversationTitle(doc: Document): string {
    const activeLink = doc.querySelector<HTMLElement>(
      `a[href*="${this.getConversationId(new URL(location.href)) || '__none__'}"]`
    );
    const linkTitle = activeLink?.textContent?.trim();
    if (linkTitle && linkTitle.length >= 2 && linkTitle.length <= 120) return linkTitle;

    const docTitle = doc.title.replace(/\s*[-–|]\s*DeepSeek.*$/i, '').trim();
    if (docTitle && docTitle !== 'DeepSeek' && docTitle !== '对话') return docTitle;

    const firstUser = this.getMessageElements(doc).find((m) => m.role === 'user');
    if (firstUser) {
      const text = (firstUser.contentEl.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text.slice(0, 32);
    }
    return 'DeepSeek 对话';
  }

  checkDomHealth(doc: Document): DomHealthReport {
    const { elements, strategy } = collectMessageContainers(doc);
    if (elements.length === 0) {
      const hasConvId = Boolean(this.getConversationId(new URL(location.href)));
      return {
        status: hasConvId ? 'broken' : 'ok',
        matchedStrategy: strategy,
        messageCount: 0,
        diagnostic: hasConvId
          ? '未检测到消息节点，可能是 DeepSeek 页面仍在加载或已改版。'
          : '当前为新对话空白页，发送消息后将自动生成大纲。'
      };
    }
    if (strategy.startsWith('heuristic')) {
      return {
        status: 'degraded',
        matchedStrategy: strategy,
        messageCount: elements.length,
        diagnostic: '当前使用降级结构识别策略，基础功能可用，建议关注插件更新。'
      };
    }
    return { status: 'ok', matchedStrategy: strategy, messageCount: elements.length };
  }

  getScrollContainer(doc: Document): HTMLElement | null {
    const firstMsg = collectMessageContainers(doc).elements[0];
    let el = firstMsg?.parentElement ?? null;
    while (el && el !== doc.body) {
      const style = getComputedStyle(el);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
        return el;
      }
      el = el.parentElement;
    }
    return doc.scrollingElement as HTMLElement | null;
  }

  getMessageElements(doc: Document): MessageDomHandle[] {
    const { elements } = collectMessageContainers(doc);
    const handles: MessageDomHandle[] = [];
    let turnIndex = -1;

    elements.forEach((rootEl, index) => {
      const role = findDeepSeekRole(rootEl, index);
      if (role === 'user' || turnIndex < 0) turnIndex += 1;

      const { el: thinkingEl, toggleEl } = role === 'assistant'
        ? findDeepSeekThinkingEl(rootEl)
        : { el: null, toggleEl: null };

      // Filter .ds-markdown nodes explicitly so thinking block is never mistaken for final answer
      let contentEl: HTMLElement = rootEl;
      if (role === 'assistant') {
        const mdList = Array.from(rootEl.querySelectorAll<HTMLElement>('.ds-markdown')).filter(
          (md) => (!thinkingEl || !thinkingEl.contains(md)) && (!toggleEl || !toggleEl.contains(md))
        );
        if (mdList.length > 0) contentEl = mdList[mdList.length - 1];
      }

      const rawId = rootEl.getAttribute('data-message-id') || rootEl.id;
      const id = rawId || `ds-msg-${index}-${stableHash((contentEl.textContent || '').slice(0, 80))}`;

      handles.push({
        id,
        index,
        turnIndex,
        role,
        rootEl,
        contentEl,
        thinkingEl,
        checkboxAnchorEl: rootEl
      });
    });

    return handles;
  }

  protected override isCurrentlyStreaming(doc: Document): boolean {
    const stopBtn = doc.querySelector(
      '[aria-label*="停止"], [aria-label*="Stop"], button svg rect[width="10"], button svg rect[rx="2"]'
    );
    return Boolean(stopBtn);
  }

  async extractMessageWithArtifacts(
    handle: MessageDomHandle,
    ctx: { collectMedia: boolean; includeThinking: boolean; preserveRawSvg?: boolean }
  ): Promise<{ message: NormalizedMessage; assets: Record<string, MediaAsset>; warnings: ParseWarning[] }> {
    const liveContent = handle.contentEl;
    const clone = liveContent.cloneNode(true) as HTMLElement;

    const mediaRes = await collectAndReplaceMedia(
      liveContent,
      clone,
      handle.id,
      ctx.collectMedia,
      ctx.preserveRawSvg
    );
    clone.querySelectorAll('.ds-think-content, [class*="think-content"], [class*="reasoning"]').forEach((n) => n.remove());

    const mathRes = extractAndReplaceMath(clone, handle.id);
    const mdRes = convertCloneToMarkdown(clone, handle.id, mathRes.tokens);
    const blocks = buildContentBlocks(clone, handle.id, mathRes.tokens);

    let thinking: NormalizedMessage['thinking'];
    if (ctx.includeThinking) {
      let info = findDeepSeekThinkingEl(handle.rootEl);
      let tempExpanded = false;
      // If DeepSeek collapsed the thinking block so its body isn't mounted/visible, expand temporarily
      if (info.toggleEl && (!info.el || (info.el.textContent || '').trim().length < 5)) {
        info.toggleEl.click();
        tempExpanded = true;
        await new Promise((r) => setTimeout(r, 250));
        info = findDeepSeekThinkingEl(handle.rootEl);
      }
      if (info.el && !handle.contentEl.isSameNode(info.el)) {
        const tClone = info.el.cloneNode(true) as HTMLElement;
        const tMath = extractAndReplaceMath(tClone, `${handle.id}-think`);
        const tMd = convertCloneToMarkdown(tClone, `${handle.id}-think`, tMath.tokens);
        const cleanedThinking = sanitizeThinkingMarkdown(tMd.markdown);
        if (cleanedThinking) {
          thinking = { rawHtml: tClone.innerHTML, markdown: cleanedThinking, durationSec: info.durationSec };
        }
      }
      if (tempExpanded && info.toggleEl?.isConnected) {
        info.toggleEl.click();
      }
    }

    const message: NormalizedMessage = {
      id: handle.id,
      index: handle.index,
      turnIndex: handle.turnIndex,
      role: handle.role,
      thinking,
      rawHtml: clone.innerHTML,
      blocks,
      markdown: mdRes.markdown,
      plainTextSummary: buildPlainTextSummary(liveContent.textContent || ''),
      codeBlocks: mdRes.codeBlocks,
      mathNodes: mathRes.mathNodes,
      mediaIds: mediaRes.mediaIds,
      charCount: estimateCharCount(mdRes.markdown)
    };
    this.lastAssets.set(handle.id, mediaRes.assets);
    this.lastWarnings.set(handle.id, mediaRes.warnings);
    return { message, assets: mediaRes.assets, warnings: mediaRes.warnings };
  }

  override async extractMessage(
    handle: MessageDomHandle,
    ctx: { collectMedia: boolean; includeThinking: boolean }
  ): Promise<NormalizedMessage> {
    const res = await this.extractMessageWithArtifacts(handle, ctx);
    return res.message;
  }

  drainExtractedArtifacts(msgId: string): { assets: Record<string, MediaAsset>; warnings: ParseWarning[] } {
    const assets = this.lastAssets.get(msgId) ?? {};
    const warnings = this.lastWarnings.get(msgId) ?? [];
    this.lastAssets.delete(msgId);
    this.lastWarnings.delete(msgId);
    return { assets, warnings };
  }

  getComposerElements(doc: Document): ComposerHandles | null {
    const inputEl = doc.querySelector<HTMLElement>('textarea, [contenteditable="true"]');
    if (!inputEl) return null;
    const sendButtonEl = doc.querySelector<HTMLElement>('[role="button"][aria-label*="发送"], button[type="submit"]');
    return { inputEl, sendButtonEl };
  }

  override async getSidebarConversations(doc: Document): Promise<SidebarConversationItem[]> {
    const items: SidebarConversationItem[] = [];
    const seen = new Set<string>();
    const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/a/chat/s/"]'));
    for (const a of links) {
      const m = a.getAttribute('href')?.match(/\/a\/chat\/s\/([^/?#]+)/);
      if (!m?.[1] || seen.has(m[1])) continue;
      seen.add(m[1]);
      const title = (a.textContent || '').replace(/\s+/g, ' ').trim() || '未命名对话';
      items.push({ id: m[1], title, url: a.href, elementRef: a });
    }
    return items;
  }

  override async loadMoreSidebarItems(doc: Document): Promise<boolean> {
    const firstLink = doc.querySelector('a[href*="/a/chat/s/"]');
    let el = firstLink?.parentElement ?? null;
    while (el && el !== doc.body) {
      const st = getComputedStyle(el);
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 20) {
        const before = el.scrollHeight;
        el.scrollTop = el.scrollHeight;
        await new Promise((r) => setTimeout(r, 600));
        return el.scrollHeight > before;
      }
      el = el.parentElement;
    }
    return false;
  }

  override async openConversation(item: SidebarConversationItem): Promise<void> {
    await this.clickSidebarItemAndWait(item, item.url || `/a/chat/s/${item.id}`);
  }
}
