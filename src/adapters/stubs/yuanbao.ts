import type { ComposerHandles, DomHealthReport, MessageDomHandle } from '../../types/adapter';
import { BaseChatAdapter } from '../base';

/** 预留扩展位：腾讯元宝（yuanbao.tencent.com） */
export class YuanbaoStubAdapter extends BaseChatAdapter {
  readonly platform = 'yuanbao' as const;
  readonly displayName = '腾讯元宝';
  readonly hostPatterns = ['https://yuanbao.tencent.com/*'];
  readonly version = '0.1.0-stub';

  match(url: URL): boolean { return url.hostname === 'yuanbao.tencent.com'; }
  getConversationId(url: URL): string | null { return url.pathname.split('/').filter(Boolean).pop() ?? null; }
  getConversationTitle(doc: Document): string { return doc.title || '腾讯元宝对话'; }
  checkDomHealth(): DomHealthReport {
    return { status: 'broken', matchedStrategy: 'stub', messageCount: 0, diagnostic: '腾讯元宝适配器为预留扩展位，尚未启用。' };
  }
  getScrollContainer(): HTMLElement | null { return null; }
  getMessageElements(): MessageDomHandle[] { return []; }
  getComposerElements(): ComposerHandles | null { return null; }
}
