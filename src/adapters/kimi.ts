import type { ComposerHandles, DomHealthReport, MessageDomHandle, SidebarConversationItem } from '../types/adapter';
import type { MessageRole } from '../types/conversation';
import { BaseChatAdapter, stableHash } from './base';

function collectKimiMessages(doc: Document): { elements: HTMLElement[]; strategy: string } {
  // Tier 1: Primary Kimi chat item selectors
  const primary = Array.from(
    doc.querySelectorAll<HTMLElement>('.chat-content-item, [class*="chat-content-item"], .segment-container')
  ).filter((el) => !el.parentElement?.closest('.chat-content-item, [class*="chat-content-item"], .segment-container'));
  if (primary.length > 0) {
    return { elements: primary, strategy: 'primary(.chat-content-item)' };
  }

  // Tier 2: Semantic attributes
  const semantic = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-message-id], [data-role="user"], [data-role="assistant"], [class*="segment-user"], [class*="segment-assistant"]')
  ).filter((el) => !el.parentElement?.closest('[data-message-id], [data-role="user"], [data-role="assistant"]'));
  if (semantic.length > 0) {
    return { elements: semantic, strategy: 'semantic([data-message-id/segment])' };
  }

  // Tier 3: Heuristic via markdown nodes
  const mdNodes = Array.from(doc.querySelectorAll<HTMLElement>('.markdown, .markdown-body, [class*="markdown-container"]'));
  if (mdNodes.length > 0) {
    let parent = mdNodes[0].parentElement;
    while (parent && parent !== doc.body) {
      if (parent.children.length >= Math.max(2, mdNodes.length)) {
        const list = Array.from(parent.children).filter(
          (c): c is HTMLElement => c instanceof HTMLElement && (c.textContent?.trim().length ?? 0) > 0
        );
        if (list.length >= 2) return { elements: list, strategy: 'heuristic(markdown-siblings)' };
      }
      parent = parent.parentElement;
    }
  }
  return { elements: [], strategy: 'none' };
}

function detectKimiRole(el: HTMLElement, idx: number): MessageRole {
  const cls = el.className || '';
  const dataRole = el.getAttribute('data-role') || '';
  if (dataRole.includes('user') || cls.includes('user') || el.querySelector('.segment-user, [class*="segment-user"], [class*="user-content"]')) {
    return 'user';
  }
  if (dataRole.includes('assistant') || cls.includes('assistant') || el.querySelector('.markdown, .segment-assistant, [class*="assistant"]')) {
    return 'assistant';
  }
  return idx % 2 === 0 ? 'user' : 'assistant';
}

export class KimiAdapter extends BaseChatAdapter {
  readonly platform = 'kimi' as const;
  readonly displayName = 'Kimi';
  readonly hostPatterns = ['https://kimi.moonshot.cn/*', 'https://www.kimi.com/*'];
  readonly version = '1.0.0';

  match(url: URL): boolean {
    return url.hostname === 'kimi.moonshot.cn' || url.hostname === 'www.kimi.com';
  }

  getConversationId(url: URL): string | null {
    const m = url.pathname.match(/\/chat\/([^/?#]+)/);
    return m?.[1] && m[1] !== 'new' ? m[1] : null;
  }

  getConversationTitle(doc: Document): string {
    const id = this.getConversationId(new URL(location.href));
    if (id) {
      const link = doc.querySelector<HTMLElement>(`a[href*="/chat/${CSS.escape(id)}"]`);
      const text = link?.textContent?.trim();
      if (text && text.length <= 120) return text;
    }
    const title = doc.title.replace(/\s*[-–|]\s*Kimi.*$/i, '').trim();
    return title && title !== 'Kimi' ? title : 'Kimi 对话';
  }

  checkDomHealth(doc: Document): DomHealthReport {
    const { elements, strategy } = collectKimiMessages(doc);
    if (elements.length === 0) {
      const hasId = Boolean(this.getConversationId(new URL(location.href)));
      return {
        status: hasId ? 'broken' : 'ok',
        matchedStrategy: strategy,
        messageCount: 0,
        diagnostic: hasId ? '未检测到 Kimi 消息节点，请等待加载或留意页面改版。' : '当前为 Kimi 新对话页面。'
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
    const first = collectKimiMessages(doc).elements[0];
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
    const { elements } = collectKimiMessages(doc);
    const handles: MessageDomHandle[] = [];
    let turnIndex = -1;
    elements.forEach((rootEl, index) => {
      const role = detectKimiRole(rootEl, index);
      if (role === 'user' || turnIndex < 0) turnIndex += 1;
      const thinkingEl = role === 'assistant'
        ? rootEl.querySelector<HTMLElement>('[class*="think"], [class*="reasoning"]')
        : null;
      const contentEl =
        (role === 'assistant'
          ? rootEl.querySelector<HTMLElement>('.markdown, .markdown-body, [class*="markdown-container"]')
          : rootEl.querySelector<HTMLElement>('[class*="user-content"], [class*="segment-content"]')) ?? rootEl;
      const rawId = rootEl.getAttribute('data-message-id') || rootEl.id;
      const id = rawId || `kimi-msg-${index}-${stableHash((contentEl.textContent || '').slice(0, 80))}`;
      handles.push({ id, index, turnIndex, role, rootEl, contentEl, thinkingEl, checkboxAnchorEl: rootEl });
    });
    return handles;
  }

  protected override isCurrentlyStreaming(doc: Document): boolean {
    return Boolean(doc.querySelector('[class*="stop"], [aria-label*="停止"], [aria-label*="Stop"]'));
  }

  getComposerElements(doc: Document): ComposerHandles | null {
    const inputEl = doc.querySelector<HTMLElement>('[data-testid="msh-chatinput-editor"], [contenteditable="true"], textarea');
    if (!inputEl) return null;
    const sendButtonEl = doc.querySelector<HTMLElement>('[data-testid="msh-chatinput-send-button"], [class*="send-button"], button[type="submit"]');
    return { inputEl, sendButtonEl };
  }

  override async getSidebarConversations(doc: Document): Promise<SidebarConversationItem[]> {
    const items: SidebarConversationItem[] = [];
    const seen = new Set<string>();
    const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/chat/"]'));
    for (const a of links) {
      const m = a.getAttribute('href')?.match(/\/chat\/([^/?#]+)/);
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
