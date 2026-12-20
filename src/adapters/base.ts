import type {
  ChatPlatformAdapter,
  ComposerHandles,
  DomHealthReport,
  ExtractContext,
  MessageDomHandle,
  ScrollLoadOptions,
  SidebarConversationItem
} from '../types/adapter';
import type { MediaAsset, NormalizedMessage, ParseWarning, PlatformId } from '../types/conversation';
import { extractAndReplaceMath } from '../core/parser/math-extractor';
import { convertCloneToMarkdown } from '../core/parser/markdown-converter';
import { buildContentBlocks, buildPlainTextSummary, estimateCharCount } from '../core/parser/dom-to-blocks';
import { collectAndReplaceMedia } from '../core/media/asset-collector';
import { sanitizeThinkingMarkdown } from '../core/exporters/thinking-renderer';

export function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export abstract class BaseChatAdapter implements ChatPlatformAdapter {
  abstract readonly platform: PlatformId;
  abstract readonly displayName: string;
  abstract readonly hostPatterns: string[];
  abstract readonly version: string;

  abstract match(url: URL): boolean;
  abstract getConversationId(url: URL): string | null;
  abstract getConversationTitle(doc: Document): string;
  abstract checkDomHealth(doc: Document): DomHealthReport;
  abstract getScrollContainer(doc: Document): HTMLElement | null;
  abstract getMessageElements(doc: Document): MessageDomHandle[];
  abstract getComposerElements(doc: Document): ComposerHandles | null;

  detectTheme(doc: Document): 'light' | 'dark' {
    const html = doc.documentElement;
    const body = doc.body;
    const attrTheme = html.getAttribute('data-theme') || body?.getAttribute('data-theme') || '';
    if (attrTheme.includes('dark')) return 'dark';
    if (attrTheme.includes('light')) return 'light';
    if (html.classList.contains('dark') || body?.classList.contains('dark')) return 'dark';
    if (body) {
      const bg = getComputedStyle(body).backgroundColor;
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
        if (lum < 110) return 'dark';
        if (lum > 180) return 'light';
      }
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  observeRouteChange(callback: (url: URL, conversationId: string | null) => void): () => void {
    let lastHref = location.href;
    const notify = () => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      const u = new URL(location.href);
      callback(u, this.getConversationId(u));
    };
    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    history.pushState = (...args) => {
      origPush(...args);
      setTimeout(notify, 50);
    };
    history.replaceState = (...args) => {
      origReplace(...args);
      setTimeout(notify, 50);
    };
    window.addEventListener('popstate', notify);
    const timer = window.setInterval(notify, 800);
    return () => {
      history.pushState = origPush;
      history.replaceState = origReplace;
      window.removeEventListener('popstate', notify);
      window.clearInterval(timer);
    };
  }

  observeStreaming(callback: (isStreaming: boolean) => void): () => void {
    let last = false;
    const check = () => {
      const streaming = this.isCurrentlyStreaming(document);
      if (streaming !== last) {
        last = streaming;
        callback(streaming);
      }
    };
    const observer = new MutationObserver(() => check());
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = window.setInterval(check, 600);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }

  protected isCurrentlyStreaming(_doc: Document): boolean {
    return false;
  }

  async ensureAllMessagesLoaded(options?: ScrollLoadOptions): Promise<{
    totalFound: number;
    usedIncrementalHarvest: boolean;
  }> {
    const container = this.getScrollContainer(document);
    if (container && container.scrollHeight > container.clientHeight + 80) {
      options?.onProgress?.(this.getMessageElements(document).length, 'scrolling_top');
      let prevHeight = -1;
      for (let i = 0; i < 6; i++) {
        if (options?.signal?.aborted) break;
        if (container.scrollHeight === prevHeight) break;
        prevHeight = container.scrollHeight;
        container.scrollTop = 0;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    return { totalFound: this.getMessageElements(document).length, usedIncrementalHarvest: false };
  }

  async extractMessageWithArtifacts(
    handle: MessageDomHandle,
    ctx: ExtractContext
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
    if (handle.thinkingEl && liveContent.contains(handle.thinkingEl)) {
      clone.querySelectorAll('.ds-think-content, [class*="think-content"], [class*="reasoning"], [data-aica-thinking]').forEach((n) => n.remove());
    }

    const mathRes = extractAndReplaceMath(clone, handle.id);
    const mdRes = convertCloneToMarkdown(clone, handle.id, mathRes.tokens);
    const blocks = buildContentBlocks(clone, handle.id, mathRes.tokens);

    let thinking: NormalizedMessage['thinking'];
    if (ctx.includeThinking && handle.thinkingEl && !handle.contentEl.isSameNode(handle.thinkingEl)) {
      const tClone = handle.thinkingEl.cloneNode(true) as HTMLElement;
      const tMath = extractAndReplaceMath(tClone, `${handle.id}-think`);
      const tMd = convertCloneToMarkdown(tClone, `${handle.id}-think`, tMath.tokens);
      const cleanedThinking = sanitizeThinkingMarkdown(tMd.markdown);
      if (cleanedThinking) {
        thinking = { rawHtml: tClone.innerHTML, markdown: cleanedThinking };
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
    return { message, assets: mediaRes.assets, warnings: mediaRes.warnings };
  }

  async extractMessage(handle: MessageDomHandle, ctx: ExtractContext): Promise<NormalizedMessage> {
    const res = await this.extractMessageWithArtifacts(handle, ctx);
    return res.message;
  }

  async getSidebarConversations(_doc: Document): Promise<SidebarConversationItem[]> {
    return [];
  }

  async loadMoreSidebarItems(_doc: Document): Promise<boolean> {
    return false;
  }

  async openConversation(_item: SidebarConversationItem): Promise<void> {
    // Implemented per platform in Phase 3
  }

  async fillComposer(text: string): Promise<boolean> {
    const handles = this.getComposerElements(document);
    if (!handles?.inputEl) return false;
    const el = handles.inputEl;
    el.focus();

    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const proto = el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    if (el.isContentEditable) {
      try {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        selection?.removeAllRanges();
        selection?.addRange(range);
        const inserted = document.execCommand('insertText', false, text);
        if (!inserted) {
          el.textContent = text;
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
        }
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  protected async clickSidebarItemAndWait(
    item: SidebarConversationItem,
    fallbackHref?: string
  ): Promise<void> {
    if (item.elementRef?.isConnected) {
      item.elementRef.click();
    } else if (fallbackHref) {
      const link = document.querySelector<HTMLElement>(`a[href*="${CSS.escape(item.id)}"]`);
      if (link) link.click();
      else {
        history.pushState({}, '', fallbackHref);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    }
    // Wait for SPA route update and message DOM stabilization
    await new Promise((r) => setTimeout(r, 800));
    let lastCount = -1;
    let stableTicks = 0;
    for (let i = 0; i < 16; i++) {
      const count = this.getMessageElements(document).length;
      if (count > 0 && count === lastCount) {
        stableTicks++;
        if (stableTicks >= 2) break;
      } else {
        stableTicks = 0;
        lastCount = count;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }
}
