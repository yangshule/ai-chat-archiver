import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { resolveAdapter } from '../src/adapters/registry';
import { extractCurrentConversation } from '../src/adapters/extractor';
import type { MessageDomHandle } from '../src/types/adapter';
import type { ExportOptions, ExportResult } from '../src/types/export';
import type { OutlineItem, RuntimeMessage, SelectionStats, TabStatusPayload } from '../src/types/messages';
import { getDrawerOpenState, getStoredExportOptions, setDrawerOpenState } from '../src/storage/chrome-storage';
import { saveConversation } from '../src/storage/indexed-db';
import { copyConversationToClipboard, runExport } from '../src/core/exporters';
import { BatchQueueController } from '../src/core/batch/queue-controller';
import { buildModeAHandoffPrompt } from '../src/core/handoff/rule-compressor';
import { injectModeBSummaryPrompt } from '../src/core/handoff/prompt-injector';
import { buildPlainTextSummary, estimateCharCount } from '../src/core/parser/dom-to-blocks';
import { CheckboxManager, highlightMessageElement } from '../src/ui/shadow/CheckboxManager';
import { SHADOW_BAR_STYLES, SHADOW_DRAWER_STYLES, SHADOW_STYLES } from '../src/ui/shadow/styles';
import { ShadowApp } from '../src/ui/shadow/ShadowApp';

export default defineContentScript({
  matches: [
    'https://chat.deepseek.com/*',
    'https://kimi.moonshot.cn/*',
    'https://www.kimi.com/*',
    'https://www.doubao.com/*'
  ],
  runAt: 'document_idle',
  async main(ctx) {
    const adapter = resolveAdapter(location.href);
    if (!adapter) return;

    const checkboxMgr = new CheckboxManager();
    let handles: MessageDomHandle[] = [];
    let outline: OutlineItem[] = [];
    let selectedIds = new Set<string>();
    let selectionActive = false;
    let pairLink = false;
    let lastClickedIndex: number | null = null;
    let drawerOpen = await getDrawerOpenState();
    let isStreaming = false;
    let exporting = false;
    let toastMessage: string | null = null;
    let toastTimer: number | null = null;
    let theme: 'light' | 'dark' = adapter.detectTheme(document);
    let root: Root | null = null;
    let shadowHostEl: HTMLElement | null = null;

    const showToast = (msg: string, ms = 2600) => {
      toastMessage = msg;
      renderUI();
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toastMessage = null;
        renderUI();
      }, ms);
    };

    const computeSelectionStats = (): SelectionStats => {
      const selectedItems = outline.filter((item) => selectedIds.has(item.id));
      const turns = new Set(selectedItems.map((i) => i.turnIndex));
      return {
        active: selectionActive,
        selectedCount: selectedItems.length,
        selectedTurnCount: turns.size,
        totalCount: outline.length,
        charCount: selectedItems.reduce((acc, i) => acc + i.charCount, 0),
        imageCount: selectedItems.reduce((acc, i) => acc + i.mediaCount, 0),
        selectedIds: selectedItems.map((i) => i.id)
      };
    };

    const buildStatusPayload = (): TabStatusPayload => ({
      supported: true,
      platform: adapter.platform,
      displayName: adapter.displayName,
      conversationId: adapter.getConversationId(new URL(location.href)),
      title: adapter.getConversationTitle(document),
      url: location.href,
      theme,
      isStreaming,
      health: adapter.checkDomHealth(document),
      outline,
      selection: computeSelectionStats(),
      batchState: batchCtrl.getState()
    });

    const batchCtrl = new BatchQueueController(
      adapter,
      (state) => {
        void chrome.runtime.sendMessage({ type: 'BATCH_STATUS_UPDATE', state }).catch(() => {});
      },
      (msg) => showToast(msg, 3600)
    );
    void batchCtrl.restoreFromDb();

    const broadcastStatus = () => {
      void chrome.runtime
        .sendMessage({ type: 'TAB_STATUS_UPDATE', payload: buildStatusPayload() })
        .catch(() => {});
    };

    const syncCheckboxes = async () => {
      if (selectionActive) {
        await checkboxMgr.mountBatch(handles, selectedIds, theme, {
          onToggle: handleCheckboxToggle,
          onSelectToEnd: handleSelectToEnd
        });
      } else {
        checkboxMgr.unmountAll();
      }
    };

    const handleCheckboxToggle = (id: string, index: number, shiftKey: boolean) => {
      const next = new Set(selectedIds);
      const willSelect = !next.has(id);

      if (shiftKey && lastClickedIndex !== null) {
        const start = Math.min(lastClickedIndex, index);
        const end = Math.max(lastClickedIndex, index);
        for (const h of handles) {
          if (h.index >= start && h.index <= end) {
            if (willSelect) next.add(h.id);
            else next.delete(h.id);
          }
        }
      } else {
        const target = handles.find((h) => h.id === id);
        if (pairLink && target) {
          for (const h of handles) {
            if (h.turnIndex === target.turnIndex) {
              if (willSelect) next.add(h.id);
              else next.delete(h.id);
            }
          }
        } else {
          if (willSelect) next.add(id);
          else next.delete(id);
        }
      }
      lastClickedIndex = index;
      selectedIds = next;
      checkboxMgr.syncSelection(selectedIds, theme);
      renderUI();
      broadcastStatus();
    };

    const handleSelectToEnd = (startIndex: number) => {
      const next = new Set(selectedIds);
      for (const h of handles) {
        if (h.index >= startIndex) next.add(h.id);
      }
      selectedIds = next;
      lastClickedIndex = startIndex;
      checkboxMgr.syncSelection(selectedIds, theme);
      renderUI();
      broadcastStatus();
    };

    const applySelectionAction = (action: 'all' | 'none' | 'invert' | 'ai_only' | 'pair_toggle') => {
      if (action === 'pair_toggle') {
        pairLink = !pairLink;
        renderUI();
        return;
      }
      const next = new Set<string>();
      if (action === 'all') {
        handles.forEach((h) => next.add(h.id));
      } else if (action === 'invert') {
        handles.forEach((h) => {
          if (!selectedIds.has(h.id)) next.add(h.id);
        });
      } else if (action === 'ai_only') {
        handles.forEach((h) => {
          if (h.role === 'assistant') next.add(h.id);
        });
      }
      selectedIds = next;
      checkboxMgr.syncSelection(selectedIds, theme);
      renderUI();
      broadcastStatus();
    };

    const runConversationExport = async (optsOverride?: Partial<ExportOptions>): Promise<ExportResult> => {
      if (exporting) {
        return {
          success: false, fileName: '', format: 'markdown', byteSize: 0,
          messageCount: 0, imageCount: 0, failedMedia: [], error: '导出任务正在进行中'
        };
      }
      exporting = true;
      renderUI();
      try {
        const stored = await getStoredExportOptions();
        const opts: ExportOptions = { ...stored, ...(optsOverride ?? {}) };
        showToast('正在提取对话并抓取图片…', 5000);
        const conv = await extractCurrentConversation(adapter, {
          collectMedia: opts.format === 'markdown' ? opts.markdownImageMode !== 'remote_link' : true,
          includeThinking: opts.thinkingMode !== 'hidden',
          preserveRawSvg: opts.preserveRawSvg,
          targetIds: opts.selectedMessageIds
        });
        await saveConversation(conv);
        const result = await runExport(conv, opts);
        if (result.success) {
          const warnText = result.failedMedia.length ? `（${result.failedMedia.length} 张图片抓取失败，已保留占位）` : '';
          showToast(`导出完成：${result.fileName}${warnText}`, 3800);
        } else {
          showToast(`导出失败：${result.error || '未知错误'}`, 3800);
        }
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        showToast(`导出异常：${message}`, 4000);
        return {
          success: false, fileName: '', format: 'markdown', byteSize: 0,
          messageCount: 0, imageCount: 0, failedMedia: [], error: message
        };
      } finally {
        exporting = false;
        renderUI();
      }
    };

    const scanDom = async () => {
      theme = adapter.detectTheme(document);
      if (shadowHostEl) shadowHostEl.setAttribute('data-theme', theme);
      handles = adapter.getMessageElements(document);
      outline = handles.map((h) => {
        const text = (h.contentEl.textContent || '').trim();
        const mediaCount = Array.from(h.contentEl.querySelectorAll('img')).filter((img) => {
          const r = img.getBoundingClientRect();
          return r.width > 28 || r.height > 28 || r.width === 0;
        }).length;
        return {
          id: h.id,
          index: h.index,
          turnIndex: h.turnIndex,
          role: h.role,
          summary: buildPlainTextSummary(text),
          charCount: estimateCharCount(text),
          mediaCount,
          hasThinking: Boolean(h.thinkingEl)
        };
      });
      await syncCheckboxes();
      renderUI();
      broadcastStatus();
    };

    const renderUI = () => {
      if (!root) return;
      root.render(
        React.createElement(ShadowApp, {
          theme,
          platformName: adapter.displayName,
          drawerOpen,
          onToggleDrawer: async () => {
            drawerOpen = !drawerOpen;
            await setDrawerOpenState(drawerOpen);
            renderUI();
          },
          outline,
          health: adapter.checkDomHealth(document),
          isStreaming,
          selection: computeSelectionStats(),
          pairLink,
          onTogglePairLink: () => {
            pairLink = !pairLink;
            renderUI();
          },
          onScrollTo: (id: string) => {
            const target = handles.find((h) => h.id === id);
            if (target?.rootEl.isConnected) highlightMessageElement(target.rootEl);
            else showToast('未找到对应消息节点，请刷新大纲后重试');
          },
          onToggleSelectionMode: async () => {
            selectionActive = !selectionActive;
            await syncCheckboxes();
            renderUI();
            broadcastStatus();
          },
          onSelectionAction: applySelectionAction,
          onQuickExport: (onlySelected: boolean, formatOverride?: ExportOptions['format']) => {
            const targetIds = onlySelected ? Array.from(selectedIds) : undefined;
            void runConversationExport({
              selectedMessageIds: targetIds,
              ...(formatOverride ? { format: formatOverride } : {})
            });
          },
          onOpenSidePanel: () => {
            void chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }).catch(() => {});
          },
          exporting,
          toastMessage
        })
      );
    };

    const ui = await createShadowRootUi(ctx, {
      name: 'ai-chat-archiver-ui',
      position: 'inline',
      anchor: 'body',
      onMount(container, shadow, shadowHost) {
        shadowHostEl = shadowHost;
        shadowHost.setAttribute('data-theme', theme);
        const styleEl = document.createElement('style');
        styleEl.textContent = `${SHADOW_STYLES}\n${SHADOW_DRAWER_STYLES}\n${SHADOW_BAR_STYLES}`;
        shadow.appendChild(styleEl);
        const appMount = document.createElement('div');
        container.appendChild(appMount);
        root = createRoot(appMount);
        renderUI();
      },
      onRemove() {
        root?.unmount();
        root = null;
        checkboxMgr.unmountAll();
      }
    });
    ui.mount();

    // Debounced MutationObserver for DOM updates during streaming
    let scanTimer: number | null = null;
    const scheduleScan = () => {
      if (scanTimer) window.clearTimeout(scanTimer);
      scanTimer = window.setTimeout(() => {
        void scanDom();
      }, 300);
    };

    const observer = new MutationObserver((mutations) => {
      const relevant = mutations.some((m) => {
        const target = m.target as HTMLElement | null;
        return !target?.closest?.('ai-chat-archiver-ui, [data-aica-checkbox-host]');
      });
      if (relevant) scheduleScan();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const stopRoute = adapter.observeRouteChange(() => {
      selectedIds = new Set();
      lastClickedIndex = null;
      scheduleScan();
    });
    const stopStreaming = adapter.observeStreaming((streaming) => {
      isStreaming = streaming;
      renderUI();
      broadcastStatus();
      if (!streaming) scheduleScan();
    });

    chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
      if (message.type === 'TAB_STATUS_QUERY') {
        void scanDom();
        sendResponse(buildStatusPayload());
        return false;
      }
      if (message.type === 'SCROLL_TO_MESSAGE') {
        const target = handles.find((h) => h.id === message.messageId);
        if (target?.rootEl.isConnected) highlightMessageElement(target.rootEl);
        sendResponse({ ok: Boolean(target) });
        return false;
      }
      if (message.type === 'TOGGLE_SELECTION_MODE') {
        (async () => {
          selectionActive = typeof message.active === 'boolean' ? message.active : !selectionActive;
          await syncCheckboxes();
          renderUI();
          broadcastStatus();
          sendResponse({ ok: true, selection: computeSelectionStats() });
        })();
        return true;
      }
      if (message.type === 'SELECTION_ACTION') {
        applySelectionAction(message.action);
        sendResponse({ ok: true, selection: computeSelectionStats() });
        return false;
      }
      if (message.type === 'EXPORT_CONVERSATION') {
        (async () => {
          const result = await runConversationExport(message.options);
          sendResponse(result);
        })();
        return true;
      }
      if (message.type === 'COPY_CONVERSATION') {
        (async () => {
          try {
            const conv = await extractCurrentConversation(adapter, {
              collectMedia: false,
              includeThinking: message.options.thinkingMode !== 'hidden',
              targetIds: message.options.selectedMessageIds
            });
            const res = await copyConversationToClipboard(conv, message.mode, message.options);
            showToast(res.ok ? `已复制${message.mode === 'markdown' ? ' Markdown' : '富文本'}（${res.charCount} 字）` : `复制失败：${res.error}`);
            sendResponse(res);
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            showToast(`复制异常：${error}`);
            sendResponse({ ok: false, error, charCount: 0 });
          }
        })();
        return true;
      }
      if (message.type === 'GET_SIDEBAR_CONVERSATIONS') {
        (async () => {
          const list = await adapter.getSidebarConversations(document);
          sendResponse({
            ok: true,
            items: list.map(({ id, title, url, updatedAtText }) => ({ id, title, url, updatedAtText }))
          });
        })();
        return true;
      }
      if (message.type === 'LOAD_MORE_SIDEBAR') {
        (async () => {
          const loaded = await adapter.loadMoreSidebarItems(document);
          const list = await adapter.getSidebarConversations(document);
          sendResponse({
            ok: true,
            loaded,
            items: list.map(({ id, title, url, updatedAtText }) => ({ id, title, url, updatedAtText }))
          });
        })();
        return true;
      }
      if (message.type === 'BATCH_STATUS_QUERY') {
        sendResponse({ ok: true, state: batchCtrl.getState() });
        return false;
      }
      if (message.type === 'BATCH_START') {
        (async () => {
          await batchCtrl.start(
            message.items,
            message.outputMode,
            message.thinkingMode,
            message.hideUserPrompts
          );
          sendResponse({ ok: true, state: batchCtrl.getState() });
        })();
        return true;
      }
      if (message.type === 'BATCH_CONTROL') {
        (async () => {
          if (message.action === 'pause') await batchCtrl.pause();
          else if (message.action === 'resume') await batchCtrl.resume();
          else if (message.action === 'cancel') await batchCtrl.cancel();
          else if (message.action === 'export_now') {
            await batchCtrl.exportNow(message.outputMode, message.thinkingMode, message.hideUserPrompts);
          }
          sendResponse({ ok: true, state: batchCtrl.getState() });
        })();
        return true;
      }
      if (message.type === 'HANDOFF_MODE_A') {
        (async () => {
          const conv = await extractCurrentConversation(adapter, {
            collectMedia: false,
            includeThinking: message.options.includeThinking,
            targetIds: message.selectedMessageIds
          });
          const text = buildModeAHandoffPrompt(conv, message.options);
          sendResponse({ ok: true, text });
        })();
        return true;
      }
      if (message.type === 'HANDOFF_MODE_B') {
        (async () => {
          const res = await injectModeBSummaryPrompt(adapter);
          showToast(
            res.injected
              ? '已将交接总结指令填入输入框，确认后发送即可'
              : res.copiedToClipboard
                ? '已复制到剪贴板，请直接粘贴至输入框'
                : `填入失败：${res.error}`
          );
          sendResponse(res);
        })();
        return true;
      }
      if (message.type === 'GET_EXTRACTED_FOR_BYOK') {
        (async () => {
          const conv = await extractCurrentConversation(adapter, {
            collectMedia: false,
            includeThinking: false,
            targetIds: message.selectedMessageIds
          });
          const md = conv.messages
            .map((m) => `### ${m.role === 'user' ? '用户' : 'AI'}\n${m.markdown}`)
            .join('\n\n');
          sendResponse({ ok: true, markdown: md });
        })();
        return true;
      }
      return false;
    });

    ctx.onInvalidated(() => {
      observer.disconnect();
      stopRoute();
      stopStreaming();
      checkboxMgr.unmountAll();
    });

    await scanDom();
  }
});
