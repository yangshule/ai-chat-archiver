import type { ComposerHandles, DomHealthReport, MessageDomHandle } from '../../types/adapter';
import { BaseChatAdapter } from '../base';

/** 预留扩展位：ChatGPT（chatgpt.com） */
export class ChatGptStubAdapter extends BaseChatAdapter {
  readonly platform = 'chatgpt' as const;
  readonly displayName = 'ChatGPT';
  readonly hostPatterns = ['https://chatgpt.com/*'];
  readonly version = '0.1.0-stub';

  match(url: URL): boolean { return url.hostname === 'chatgpt.com'; }
  getConversationId(url: URL): string | null {
    const m = url.pathname.match(/\/c\/([^/?#]+)/);
    return m?.[1] ?? null;
  }
  getConversationTitle(doc: Document): string { return doc.title || 'ChatGPT 对话'; }
  checkDomHealth(): DomHealthReport {
    return { status: 'broken', matchedStrategy: 'stub', messageCount: 0, diagnostic: 'ChatGPT 适配器为预留扩展位，尚未启用。' };
  }
  getScrollContainer(): HTMLElement | null { return null; }
  getMessageElements(): MessageDomHandle[] { return []; }
  getComposerElements(): ComposerHandles | null { return null; }
}
