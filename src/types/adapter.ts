import type { MessageRole, NormalizedMessage, PlatformId } from './conversation';

export interface MessageDomHandle {
  id: string;
  index: number;
  turnIndex: number;
  role: MessageRole;
  rootEl: HTMLElement;
  contentEl: HTMLElement;
  thinkingEl?: HTMLElement | null;
  checkboxAnchorEl: HTMLElement;
}

export interface DomHealthReport {
  status: 'ok' | 'degraded' | 'broken';
  matchedStrategy: string;
  messageCount: number;
  diagnostic?: string;
}

export interface SidebarConversationItem {
  id: string;
  title: string;
  url?: string;
  updatedAtText?: string;
  elementRef?: HTMLElement;
}

export interface ScrollLoadOptions {
  signal?: AbortSignal;
  onProgress?: (loadedCount: number, phase: 'scrolling_top' | 'harvesting') => void;
}

export interface ComposerHandles {
  inputEl: HTMLElement;
  sendButtonEl: HTMLElement | null;
}

export interface ExtractContext {
  collectMedia: boolean;
  includeThinking: boolean;
  preserveRawSvg?: boolean;
}

export interface ChatPlatformAdapter {
  readonly platform: PlatformId;
  readonly displayName: string;
  readonly hostPatterns: string[];
  readonly version: string;

  match(url: URL): boolean;
  getConversationId(url: URL): string | null;
  getConversationTitle(doc: Document): string;
  detectTheme(doc: Document): 'light' | 'dark';

  observeRouteChange(callback: (url: URL, conversationId: string | null) => void): () => void;
  observeStreaming(callback: (isStreaming: boolean) => void): () => void;

  checkDomHealth(doc: Document): DomHealthReport;
  getScrollContainer(doc: Document): HTMLElement | null;
  getMessageElements(doc: Document): MessageDomHandle[];

  ensureAllMessagesLoaded(options?: ScrollLoadOptions): Promise<{
    totalFound: number;
    usedIncrementalHarvest: boolean;
  }>;
  extractMessage(handle: MessageDomHandle, ctx: ExtractContext): Promise<NormalizedMessage>;

  getSidebarConversations(doc: Document): Promise<SidebarConversationItem[]>;
  loadMoreSidebarItems(doc: Document): Promise<boolean>;
  openConversation(item: SidebarConversationItem): Promise<void>;

  getComposerElements(doc: Document): ComposerHandles | null;
  fillComposer(text: string): Promise<boolean>;
}
