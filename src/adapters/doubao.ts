import type { ComposerHandles, DomHealthReport, MessageDomHandle, SidebarConversationItem } from '../types/adapter';
import type { MessageRole } from '../types/conversation';
import { BaseChatAdapter, stableHash } from './base';

function collectDoubaoMessages(doc: Document): { elements: HTMLElement[]; strategy: string } {
  // Tier 1: Primary Doubao data-testid / semantic containers
  const primary = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-testid="send_message"], [data-testid="receive_message"], [data-testid="union_message"]')
  );
  if (primary.length > 0) {
    return { elements: primary, strategy: 'primary([data-testid=*_message])' };
  }

  // Tier 2: Message box semantic wrappers
  const semantic = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-testid="message_text_content"], [class*="message-block-container"], [data-message-id]')
  ).filter((el) => !el.parentElement?.closest('[data-message-id], [class*="message-block-container"]'));
  if (semantic.length > 0) {
    return { elements: semantic, strategy: 'semantic([data-message-id/block])' };
  }

  // Tier 3: Heuristic container fallback
  const mdNodes = Array.from(doc.querySelectorAll<HTMLElement>('[class*="flow-markdown"], .markdown-body'));
  if (mdNodes.length > 0) {
    let parent = mdNodes[0].parentElement;
    while (parent && parent !== doc.body) {
      if (parent.children.length >= Math.max(2, mdNodes.length)) {
        const list = Array.from(parent.children).filter(
          (c): c is HTMLElement => c instanceof HTMLElement && (c.textContent?.trim().length ?? 0) > 0
        );
        if (list.length >= 2) return { elements: list, strategy: 'heuristic(flow-markdown-siblings)' };
      }
      parent = parent.parentElement;
    }
  }
  return { elements: [], strategy: 'none' };
}

function detectDoubaoRole(el: HTMLElement, idx: number): MessageRole {
  const testId = el.getAttribute('data-testid') || '';
  if (testId.includes('send_message')) return 'user';
  if (testId.includes('receive_message')) return 'assistant';
  const cls = el.className || '';
  if (cls.includes('send') || cls.includes('user')) return 'user';
  if (cls.includes('receive') || cls.includes('assistant') || el.querySelector('[class*="flow-markdown"], .katex')) {
    return 'assistant';
  }
  return idx % 2 === 0 ? 'user' : 'assistant';
}

export class DoubaoAdapter extends BaseChatAdapter {
  readonly platform = 'doubao' as const;
  readonly displayName = '豆包';
  readonly hostPatterns = ['https://www.doubao.com/*'];
  readonly version = '1.0.0';

  match(url: URL): boolean {
    return url.hostname === 'www.doubao.com' || url.hostname.endsWith('.doubao.com');
  }

  getConversationId(url: URL): string | null {
    const m = url.pathname.match(/\/chat\/(\d+|[a-zA-Z0-9_-]+)/);
    return m?.[1] && m[1] !== 'new' ? m[1] : null;
  }

  getConversationTitle(doc: Document): string {
    const id = this.getConversationId(new URL(location.href));
    if (id) {
      const link = doc.querySelector<HTMLElement>(`a[href*="/chat/${CSS.escape(id)}"]`);
      const text = link?.textContent?.trim();
      if (text && text.length <= 120) return text;
    }
    const title = doc.title.replace(/\s*[-–|]\s*豆包.*$/i, '').trim();
    return title && title !== '豆包' ? title : '豆包对话';
  }

  checkDomHealth(doc: Document): DomHealthReport {
    const { elements, strategy } = collectDoubaoMessages(doc);
    if (elements.length === 0) {
      const hasId = Boolean(this.getConversationId(new URL(location.href)));
      return {
        status: hasId ? 'broken' : 'ok',
        matchedStrategy: strategy,
        messageCount: 0,
        diagnostic: hasId ? '未检测到豆包消息节点，请等待加载或留意页面改版。' : '当前为豆包新对话页面。'
      };
    }
    return {
      status: strategy.startsWith('heuristic') ? 'degraded' : 'ok',
      matchedStrategy: strategy,
      messageCount: elements.length,
      diagnostic: strategy.startsWith('heuristic') ? '当前使用降级结构识别策略。' : undefined
    };
  }

  getScrollContainer(doc: Document): HTMLElement | null {
    const first = collectDoubaoMessages(doc).elements[0];
    let el = first?.parentElement ?? null;
    while (el && el !== doc.body) {
      const st = getComputedStyle(el);
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
        return el;
      }
      el = el.parentElement;
    }
    return doc.scrollingElement as HTMLElement | null;
  }

  getMessageElements(doc: Document): MessageDomHandle[] {
    const { elements } = collectDoubaoMessages(doc);
    const handles: MessageDomHandle[] = [];
    let turnIndex = -1;
    elements.forEach((rootEl, index) => {
      const role = detectDoubaoRole(rootEl, index);
      if (role === 'user' || turnIndex < 0) turnIndex += 1;
      const thinkingEl = role === 'assistant'
        ? rootEl.querySelector<HTMLElement>('[data-testid*="think"], [class*="think-block"], [class*="reasoning"]')
        : null;
      const contentEl =
        rootEl.querySelector<HTMLElement>('[data-testid="message_text_content"], [class*="flow-markdown"], .markdown-body') ?? rootEl;
      const rawId = rootEl.getAttribute('data-message-id') || rootEl.id;
      const id = rawId || `db-msg-${index}-${stableHash((contentEl.textContent || '').slice(0, 80))}`;
      handles.push({ id, index, turnIndex, role, rootEl, contentEl, thinkingEl, checkboxAnchorEl: rootEl });
    });
    return handles;
  }

  protected override isCurrentlyStreaming(doc: Document): boolean {
    return Boolean(doc.querySelector('[data-testid="chat_input_local_break_button"], [aria-label*="停止"]'));
  }

  getComposerElements(doc: Document): ComposerHandles | null {
    const inputEl = doc.querySelector<HTMLElement>('[data-testid="chat_input_input"], textarea, [contenteditable="true"]');
    if (!inputEl) return null;
    const sendButtonEl = doc.querySelector<HTMLElement>('[data-testid="chat_input_send_button"], button[type="submit"]');
    return { inputEl, sendButtonEl };
  }

  override async getSidebarConversations(doc: Document): Promise<SidebarConversationItem[]> {
    const items: SidebarConversationItem[] = [];
    const seen = new Set<string>();
    const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/chat/"]'));
    for (const a of links) {
      const m = a.getAttribute('href')?.match(/\/chat\/(\d+|[a-zA-Z0-9_-]+)/);
      if (!m?.[1] || m[1] === 'new' || seen.has(m[1])) continue;
      seen.add(m[1]);
      items.push({
        id: m[1],
        title: (a.textContent || '').replace(/\s+/g, ' ').trim() || '未命名对话',
        url: a.href,
        elementRef: a
      });
    }
    return items;
  }

  override async openConversation(item: SidebarConversationItem): Promise<void> {
    await this.clickSidebarItemAndWait(item, item.url || `/chat/${item.id}`);
  }
}
