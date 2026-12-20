import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_EXPORT_OPTIONS,
  type ClipboardCopyMode,
  type ExportFormat,
  type ExportOptions,
  type ExportResult,
  type LongImageTheme,
  type MarkdownImageMode,
  type ThinkingExportMode
} from '../../src/types/export';
import type { BatchJobState } from '../../src/types/batch';
import type { RuntimeMessage, TabStatusPayload } from '../../src/types/messages';
import { isSupportedUrl } from '../../src/adapters/registry';
import { getStoredExportOptions, saveExportOptions } from '../../src/storage/chrome-storage';
import { clearAllLocalData } from '../../src/storage/indexed-db';
import { BatchTab } from '../../src/ui/sidepanel/BatchTab';
import { HandoffTab } from '../../src/ui/sidepanel/HandoffTab';

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

export const App: React.FC = () => {
  const [tabId, setTabId] = useState<number | null>(null);
  const [status, setStatus] = useState<TabStatusPayload | null>(null);
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [tab, setTab] = useState<'outline' | 'export' | 'batch' | 'handoff'>('outline');
  const [batchState, setBatchState] = useState<BatchJobState | null>(null);
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState<'user' | 'all'>('user');
  const [exporting, setExporting] = useState(false);
  const [lastResult, setLastResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  const handleClearCache = async () => {
    try {
      await clearAllLocalData();
      await chrome.storage.local.clear();
      setBatchState(null);
      setOptions(DEFAULT_EXPORT_OPTIONS);
      setLastResult(null);
      setCacheNotice('已清除全部本地缓存与设置');
      window.setTimeout(() => setCacheNotice(null), 3000);
    } catch {
      setErrorMsg('清除本地缓存失败，请稍后重试');
    }
  };

  const queryActiveTab = useCallback(async () => {
    setErrorMsg(null);
    const active = await getActiveTab();
    if (!active?.id) {
      setTabId(null);
      setStatus({ supported: false });
      return;
    }
    setTabId(active.id);
    const url = active.url || '';
    if (!isSupportedUrl(url)) {
      setStatus({ supported: false, url });
      return;
    }
    try {
      const resp = (await chrome.tabs.sendMessage(active.id, {
        type: 'TAB_STATUS_QUERY'
      } satisfies RuntimeMessage)) as TabStatusPayload | undefined;
      if (resp) {
        setStatus(resp);
        if (resp.batchState !== undefined) setBatchState(resp.batchState ?? null);
      }
    } catch {
      setStatus({
        supported: true,
        url,
        health: {
          status: 'broken',
          matchedStrategy: 'none',
          messageCount: 0,
          diagnostic: '页面脚本尚未就绪，请刷新当前 AI 对话页面后重试。'
        }
      });
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const saved = await getStoredExportOptions();
      setOptions(saved);
      await queryActiveTab();
    })();

    const onMsg = (msg: RuntimeMessage, sender: chrome.runtime.MessageSender) => {
      if (msg.type === 'TAB_STATUS_UPDATE') {
        if (!sender.tab?.active) return;
        setStatus(msg.payload);
        if (msg.payload.batchState !== undefined) setBatchState(msg.payload.batchState ?? null);
        if (sender.tab.id) setTabId(sender.tab.id);
      } else if (msg.type === 'BATCH_STATUS_UPDATE') {
        setBatchState(msg.state);
      }
    };
    const onTabActivated = () => { void queryActiveTab(); };
    const onTabUpdated = (_id: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.status === 'complete' || info.url) void queryActiveTab();
    };
    chrome.runtime.onMessage.addListener(onMsg);
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    return () => {
      chrome.runtime.onMessage.removeListener(onMsg);
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [queryActiveTab]);

  const updateOption = async <K extends keyof ExportOptions>(key: K, val: ExportOptions[K]) => {
    const next = await saveExportOptions({ [key]: val });
    setOptions(next);
  };

  const sendToTab = async (msg: RuntimeMessage) => {
    if (!tabId) return null;
    try {
      return await chrome.tabs.sendMessage(tabId, msg);
    } catch {
      setErrorMsg('与当前标签页通信失败，请刷新网页后重试。');
      return null;
    }
  };

  const handleExport = async (onlySelected: boolean) => {
    setExporting(true);
    setErrorMsg(null);
    setLastResult(null);
    try {
      const selectedIds = onlySelected ? status?.selection?.selectedIds : undefined;
      const result = (await sendToTab({
        type: 'EXPORT_CONVERSATION',
        options: { ...options, selectedMessageIds: selectedIds }
      })) as ExportResult | null;
      if (result) {
        setLastResult(result);
        if (!result.success) setErrorMsg(result.error || '导出失败');
      }
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = async (mode: ClipboardCopyMode) => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const onlySel = Boolean(status?.selection?.active && status.selection.selectedCount > 0);
      const selectedIds = onlySel ? status?.selection?.selectedIds : undefined;
      const res = (await sendToTab({
        type: 'COPY_CONVERSATION',
        mode,
        options: { ...options, selectedMessageIds: selectedIds }
      })) as { ok: boolean; error?: string; charCount: number } | null;
      if (res && !res.ok) setErrorMsg(res.error || '复制失败');
    } finally {
      setExporting(false);
    }
  };

  const outline = status?.outline ?? [];
  const filteredOutline = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return outline.filter((item) => {
      if (roleFilter === 'user' && item.role !== 'user') return false;
      if (q && !item.summary.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [outline, keyword, roleFilter]);

  if (!status?.supported) {
    const rawUrl = status?.url || '';
    const isRestricted = /^(chrome|edge|about|chrome-extension|brave):/i.test(rawUrl);
    return (
      <div className="p-4 flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">AI 对话管家</h1>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isRestricted
              ? '浏览器内置页面不支持运行扩展功能。请切换到以下任意 AI 网页版开始使用：'
              : '当前页面暂不在支持列表中。目前已深度适配 '}
            {!isRestricted && (<><strong>DeepSeek</strong>、<strong>Kimi</strong> 与 <strong>豆包</strong> 网页版。</>)}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <button type="button" className="rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold py-2" onClick={() => { void chrome.tabs.create({ url: 'https://chat.deepseek.com/' }); }}>DeepSeek</button>
            <button type="button" className="rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold py-2" onClick={() => { void chrome.tabs.create({ url: 'https://kimi.moonshot.cn/' }); }}>Kimi</button>
            <button type="button" className="rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold py-2" onClick={() => { void chrome.tabs.create({ url: 'https://www.doubao.com/' }); }}>豆包</button>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] text-slate-500">
            <span>所有数据仅保存在本机</span>
            <button type="button" className="underline hover:text-slate-700 dark:hover:text-slate-200" onClick={() => { void handleClearCache(); }}>
              清除本地缓存
            </button>
          </div>
          {cacheNotice && <div className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-400">{cacheNotice}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col text-slate-900 dark:text-slate-100">
      <header className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold truncate">AI 对话管家</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-50 dark:bg-indigo-950 text-brand-600 dark:text-indigo-300 font-semibold">
              {status.displayName}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {status.title || '未命名对话'}
            {status.isStreaming ? ' · 生成中…' : ''}
          </div>
        </div>
        <button
          type="button"
          className="text-xs px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          onClick={() => { void queryActiveTab(); }}
        >
          刷新
        </button>
      </header>
      <nav className="flex border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold">
        <button type="button" className={`flex-1 py-2 border-b-2 ${tab === 'outline' ? 'border-brand-500 text-brand-600 dark:text-indigo-400' : 'border-transparent text-slate-500'}`} onClick={() => setTab('outline')}>
          大纲 ({outline.filter((i) => i.role === 'user').length})
        </button>
        <button type="button" className={`flex-1 py-2 border-b-2 ${tab === 'export' ? 'border-brand-500 text-brand-600 dark:text-indigo-400' : 'border-transparent text-slate-500'}`} onClick={() => setTab('export')}>
          导出
        </button>
        <button type="button" className={`flex-1 py-2 border-b-2 ${tab === 'batch' ? 'border-brand-500 text-brand-600 dark:text-indigo-400' : 'border-transparent text-slate-500'}`} onClick={() => setTab('batch')}>
          批量
        </button>
        <button type="button" className={`flex-1 py-2 border-b-2 ${tab === 'handoff' ? 'border-brand-500 text-brand-600 dark:text-indigo-400' : 'border-transparent text-slate-500'}`} onClick={() => setTab('handoff')}>
          交接
        </button>
      </nav>
      {status.health && status.health.status !== 'ok' && (
        <div className="mx-3 mt-2.5 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          {status.health.diagnostic}
        </div>
      )}
      {errorMsg && (
        <div className="mx-3 mt-2.5 rounded-lg border border-red-400/60 bg-red-50 dark:bg-red-950/40 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {tab === 'batch' ? (
        <BatchTab
          sendToTab={sendToTab}
          batchState={batchState}
          onBatchStateChange={setBatchState}
          defaultThinkingMode={options.thinkingMode}
          defaultHideUserPrompts={options.hideUserPrompts}
        />
      ) : tab === 'handoff' ? (
        <HandoffTab sendToTab={sendToTab} selectedIds={status.selection?.active ? status.selection.selectedIds : undefined} />
      ) : tab === 'outline' ? (
        <main className="flex-1 overflow-hidden flex flex-col">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <input
              type="search"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs outline-none focus:border-brand-500"
              placeholder="搜索对话关键词…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <div className="flex gap-1.5 text-[11px]">
              <button
                type="button"
                className={`flex-1 py-1 rounded-md border ${roleFilter === 'user' ? 'bg-brand-500 border-brand-500 text-white' : 'border-slate-200 dark:border-slate-700'}`}
                onClick={() => setRoleFilter('user')}
              >
                仅提问
              </button>
              <button
                type="button"
                className={`flex-1 py-1 rounded-md border ${roleFilter === 'all' ? 'bg-brand-500 border-brand-500 text-white' : 'border-slate-200 dark:border-slate-700'}`}
                onClick={() => setRoleFilter('all')}
              >
                全部 ({outline.length})
              </button>
              <button
                type="button"
                className={`flex-1 py-1 rounded-md border ${status.selection?.active ? 'border-brand-500 text-brand-600 dark:text-indigo-300' : 'border-slate-200 dark:border-slate-700'}`}
                onClick={() => { void sendToTab({ type: 'TOGGLE_SELECTION_MODE' }); }}
              >
                {status.selection?.active ? '退出勾选' : '勾选导出'}
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredOutline.length === 0 ? (
              <div className="text-center text-xs text-slate-400 py-10">暂无匹配轮次</div>
            ) : (
              filteredOutline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="w-full text-left rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800 px-2.5 py-2"
                  onClick={() => { void sendToTab({ type: 'SCROLL_TO_MESSAGE', messageId: item.id }); }}
                >
                  <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span>#{item.turnIndex + 1} · {item.role === 'user' ? '提问' : '回答'}{item.hasThinking ? ' · 含思考' : ''}</span>
                    <span>{item.mediaCount > 0 ? `${item.mediaCount}图 · ` : ''}{item.charCount}字</span>
                  </div>
                  <div className="text-xs line-clamp-2 mt-0.5">{item.summary}</div>
                </button>
              ))
            )}
          </div>
        </main>
      ) : (
        <main className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2.5">
            <div className="font-semibold">导出格式</div>
            <select
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
              value={options.format}
              onChange={(e) => { void updateOption('format', e.target.value as ExportFormat); }}
            >
              <option value="markdown">Markdown（.zip / .md）</option>
              <option value="docx">Word 文档（.docx 原生可编辑）</option>
              <option value="pdf">矢量 PDF（网页版对话气泡排版）</option>
              <option value="image_long">分享长图（PNG，超长自动切片）</option>
              <option value="html">独立离线 HTML（单文件内嵌）</option>
              <option value="json">结构化 JSON 备份</option>
            </select>

            {options.format === 'markdown' && (
              <>
                <div className="font-semibold pt-1">Markdown 图片处理策略</div>
                <select
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
                  value={options.markdownImageMode}
                  onChange={(e) => { void updateOption('markdownImageMode', e.target.value as MarkdownImageMode); }}
                >
                  <option value="zip_assets">ZIP（.md + assets/ 本地图片，推荐）</option>
                  <option value="base64">单文件 .md（Base64 内嵌压缩）</option>
                  <option value="remote_link">单文件 .md（保留原链，标注风险）</option>
                </select>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.preserveRawSvg}
                    onChange={(e) => { void updateOption('preserveRawSvg', e.target.checked); }}
                  />
                  <span>同时保留原始 SVG 矢量源码</span>
                </label>
              </>
            )}

            {options.format === 'image_long' && (
              <>
                <div className="font-semibold pt-1">长图主题</div>
                <select
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
                  value={options.longImageTheme}
                  onChange={(e) => { void updateOption('longImageTheme', e.target.value as LongImageTheme); }}
                >
                  <option value="light">浅色清爽</option>
                  <option value="dark">深色护眼</option>
                  <option value="card">极简卡片</option>
                </select>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.showFooterBadge}
                    onChange={(e) => { void updateOption('showFooterBadge', e.target.checked); }}
                  />
                  <span>显示底部导出角标</span>
                </label>
              </>
            )}

            <div className="font-semibold pt-1">深度思考（Reasoning）</div>
            <select
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
              value={options.thinkingMode}
              onChange={(e) => { void updateOption('thinkingMode', e.target.value as ThinkingExportMode); }}
            >
              <option value="collapsible">折叠保留（HTML &lt;details&gt;）</option>
              <option value="obsidian_callout">折叠保留（Obsidian Callout）</option>
              <option value="expanded">展开保留（引用块）</option>
              <option value="hidden">仅导出最终回答（隐藏思考）</option>
            </select>

            <div className="font-semibold pt-1">文件名前缀（可选）</div>
            <input
              type="text"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
              placeholder="例如：项目调研"
              value={options.fileNamePrefix}
              onChange={(e) => { void updateOption('fileNamePrefix', e.target.value); }}
            />

            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={options.includeTimestamp}
                onChange={(e) => { void updateOption('includeTimestamp', e.target.checked); }}
              />
              <span>包含导出时间戳</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={options.hideUserPrompts}
                onChange={(e) => { void updateOption('hideUserPrompts', e.target.checked); }}
              />
              <span>隐藏用户提问，仅导出 AI 回答</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={options.compressImages}
                onChange={(e) => { void updateOption('compressImages', e.target.checked); }}
              />
              <span>压缩超宽大图（≤1600px，质量 0.85）</span>
            </label>
          </div>

          {lastResult?.success && (
            <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 p-3 space-y-1">
              <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                导出成功：{lastResult.fileName}
              </div>
              <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                共 {lastResult.messageCount} 条消息 · {lastResult.imageCount} 张图片
                {lastResult.sliceCount && lastResult.sliceCount > 1 ? ` · 自动切片 ${lastResult.sliceCount} 张` : ''}
                {lastResult.byteSize > 0 ? ` · ${(lastResult.byteSize / 1024).toFixed(1)} KB` : ''}
              </div>
              {lastResult.failedMedia.length > 0 && (
                <div className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  以下 {lastResult.failedMedia.length} 张图片抓取失败（已在原位保留占位）：
                  <ul className="list-disc pl-4 mt-1">
                    {lastResult.failedMedia.slice(0, 5).map((f) => (
                      <li key={f.assetId}>{f.reason}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {(tab === 'outline' || tab === 'export') && (
      <footer className="p-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2">
        {status.selection && status.selection.active && (
          <div className="text-[11px] text-slate-600 dark:text-slate-300 flex justify-between">
            <span>已选 {status.selection.selectedTurnCount} 轮 / {status.selection.selectedCount} 条</span>
            <span>约 {status.selection.charCount} 字 · {status.selection.imageCount} 图</span>
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={exporting || outline.length === 0}
            className="flex-1 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold py-2"
            onClick={() => {
              const onlySel = Boolean(status.selection?.active && status.selection.selectedCount > 0);
              void handleExport(onlySel);
            }}
          >
            {exporting
              ? '正在导出…'
              : status.selection?.active && status.selection.selectedCount > 0
                ? `导出已选 (${status.selection.selectedCount}条)`
                : '导出完整对话'}
          </button>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={exporting || outline.length === 0}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-[11px] font-semibold py-1.5"
            onClick={() => { void handleCopy('markdown'); }}
          >
            复制 Markdown
          </button>
          <button
            type="button"
            disabled={exporting || outline.length === 0}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-[11px] font-semibold py-1.5"
            onClick={() => { void handleCopy('rich_text'); }}
          >
            复制富文本
          </button>
        </div>
        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>{cacheNotice || '纯本地运行 · 零数据上传'}</span>
          <button type="button" className="underline hover:text-slate-600 dark:hover:text-slate-200" onClick={() => { void handleClearCache(); }}>
            清除本地缓存
          </button>
        </div>
      </footer>
      )}
    </div>
  );
};
