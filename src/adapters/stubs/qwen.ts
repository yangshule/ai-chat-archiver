import type { ComposerHandles, DomHealthReport, MessageDomHandle } from '../../types/adapter';
import { BaseChatAdapter } from '../base';

/** 预留扩展位：通义千问（tongyi.aliyun.com） */
export class QwenStubAdapter extends BaseChatAdapter {
  readonly platform = 'qwen' as const;
  readonly displayName = '通义千问';
  readonly hostPatterns = ['https://tongyi.aliyun.com/*'];
  readonly version = '0.1.0-stub';

  match(url: URL): boolean { return url.hostname === 'tongyi.aliyun.com'; }
  getConversationId(url: URL): string | null { return url.searchParams.get('sessionId'); }
  getConversationTitle(doc: Document): string { return doc.title || '通义千问对话'; }
  checkDomHealth(): DomHealthReport {
    return { status: 'broken', matchedStrategy: 'stub', messageCount: 0, diagnostic: '通义千问适配器为预留扩展位，尚未启用。' };
  }
  getScrollContainer(): HTMLElement | null { return null; }
  getMessageElements(): MessageDomHandle[] { return []; }
  getComposerElements(): ComposerHandles | null { return null; }
}
