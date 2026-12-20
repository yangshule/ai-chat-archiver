import React, { useMemo, useState } from 'react';
import type { BatchJobState, BatchOutputMode, SidebarItemDTO } from '../../types/batch';
import type { ThinkingExportMode } from '../../types/export';
import type { RuntimeMessage } from '../../types/messages';

interface BatchTabProps {
  sendToTab: (msg: RuntimeMessage) => Promise<unknown>;
  batchState: BatchJobState | null;
  onBatchStateChange: (state: BatchJobState | null) => void;
  defaultThinkingMode: ThinkingExportMode;
  defaultHideUserPrompts: boolean;
}

export const BatchTab: React.FC<BatchTabProps> = ({
  sendToTab,
  batchState,
  onBatchStateChange,
  defaultThinkingMode,
  defaultHideUserPrompts
}) => {
  const [items, setItems] = useState<SidebarItemDTO[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState('');
  const [outputMode, setOutputMode] = useState<BatchOutputMode>('zip_indexed');
  const [thinkingMode, setThinkingMode] = useState<ThinkingExportMode>(defaultThinkingMode);
  const [hideUserPrompts, setHideUserPrompts] = useState(defaultHideUserPrompts);
  const [loading, setLoading] = useState(false);

  const loadList = async (more = false) => {
    setLoading(true);
    try {
      const resp = (await sendToTab({
        type: more ? 'LOAD_MORE_SIDEBAR' : 'GET_SIDEBAR_CONVERSATIONS'
      })) as { ok?: boolean; items?: SidebarItemDTO[] } | null;
      if (resp?.items) setItems(resp.items);
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return q ? items.filter((it) => it.title.toLowerCase().includes(q)) : items;
  }, [items, keyword]);

  const toggleItem = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const startBatch = async () => {
    const targets = items.filter((it) => selected.has(it.id));
    if (!targets.length) return;
    const resp = (await sendToTab({
      type: 'BATCH_START',
      items: targets,
      outputMode,
      thinkingMode,
      hideUserPrompts
    })) as { state?: BatchJobState | null } | null;
    if (resp?.state !== undefined) onBatchStateChange(resp.state);
  };

  const control = async (action: 'pause' | 'resume' | 'cancel' | 'export_now') => {
    const resp = (await sendToTab({
      type: 'BATCH_CONTROL',
      action,
      outputMode,
      thinkingMode,
      hideUserPrompts
    })) as { state?: BatchJobState | null } | null;
    if (resp?.state !== undefined) onBatchStateChange(resp.state);
  };

  const doneCount = batchState?.items.filter((i) => i.status === 'done').length ?? 0;
  const failCount = batchState?.items.filter((i) => i.status === 'failed').length ?? 0;
  const total = batchState?.items.length ?? 0;
  const pct = total > 0 ? Math.round(((doneCount + failCount) / total) * 100) : 0;

  return (
    <main className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={loading}
            className="flex-1 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white py-1.5 font-semibold"
            onClick={() => { void loadList(false); }}
          >
            {loading ? '读取中…' : '读取侧边栏对话'}
          </button>
          <button
            type="button"
            disabled={loading || items.length === 0}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            onClick={() => { void loadList(true); }}
          >
            加载更多
          </button>
        </div>
        <select
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
          value={outputMode}
          onChange={(e) => setOutputMode(e.target.value as BatchOutputMode)}
        >
          <option value="zip_indexed">汇总 ZIP（含总目录 INDEX.md 与独立图片目录）</option>
          <option value="merged_markdown">合并为单份合集 Markdown 文档</option>
          <option value="merged_pdf">合并为网页对话样式 PDF（打印预览合集）</option>
        </select>
        <div className="pt-1 text-[11px] font-semibold">深度思考（Reasoning）</div>
        <select
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
          value={thinkingMode}
          onChange={(e) => setThinkingMode(e.target.value as ThinkingExportMode)}
        >
          <option value="collapsible">折叠保留（HTML &lt;details&gt;）</option>
          <option value="obsidian_callout">折叠保留（Obsidian Callout）</option>
          <option value="expanded">展开保留（引用块）</option>
          <option value="hidden">隐藏思考过程（仅导正文）</option>
        </select>
        <label className="flex items-center gap-2 cursor-pointer pt-0.5">
          <input
            type="checkbox"
            checked={hideUserPrompts}
            onChange={(e) => setHideUserPrompts(e.target.checked)}
          />
          <span>隐藏用户提问，仅导出 AI 回答</span>
        </label>
        <div className="text-[10px] text-slate-400">
          防风控策略：顺序切换 + 1.5–3s 随机节流；采集完成后可随时切换思考模式并点击「导出已完成」重新打包。
        </div>
      </div>

      {batchState && batchState.items.length > 0 && (
        <div className="rounded-xl border border-indigo-300/60 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 space-y-2">
          <div className="flex justify-between font-semibold">
            <span>队列状态：{batchState.status}</span>
            <span>{doneCount} 成功 / {failCount} 失败 / 共 {total}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div className="h-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          {batchState.pauseReason && (
            <div className="text-[11px] text-amber-700 dark:text-amber-300">{batchState.pauseReason}</div>
          )}
          <div className="flex gap-1.5 flex-wrap">
            {batchState.status === 'running' && (
              <button type="button" className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" onClick={() => { void control('pause'); }}>暂停</button>
            )}
            {batchState.status === 'paused' && (
              <button type="button" className="px-2.5 py-1 rounded-md bg-brand-500 text-white" onClick={() => { void control('resume'); }}>恢复</button>
            )}
            {(batchState.status === 'running' || batchState.status === 'paused') && (
              <button type="button" className="px-2.5 py-1 rounded-md border border-red-300 text-red-600" onClick={() => { void control('cancel'); }}>取消</button>
            )}
            {doneCount > 0 && (
              <button type="button" className="px-2.5 py-1 rounded-md border border-emerald-400 text-emerald-700 dark:text-emerald-300" onClick={() => { void control('export_now'); }}>导出已完成 ({doneCount})</button>
            )}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <input
          type="search"
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 outline-none focus:border-brand-500"
          placeholder="筛选历史对话标题…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <div className="flex justify-between items-center text-[11px] text-slate-500">
          <span>已加载 {items.length} 条 · 已勾选 {selected.size} 条</span>
          <div className="flex gap-2">
            <button type="button" className="text-brand-600 dark:text-indigo-400" onClick={() => setSelected(new Set(filtered.map((x) => x.id)))}>全选当前</button>
            <button type="button" onClick={() => setSelected(new Set())}>清空</button>
          </div>
        </div>
        <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
          {filtered.length === 0 ? (
            <div className="text-center text-slate-400 py-6">请先点击「读取侧边栏对话」</div>
          ) : (
            filtered.map((it) => (
              <label
                key={it.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200/70 dark:border-slate-700/70 bg-white dark:bg-slate-800 px-2.5 py-1.5 cursor-pointer hover:border-brand-500/50"
              >
                <input type="checkbox" checked={selected.has(it.id)} onChange={() => toggleItem(it.id)} />
                <span className="truncate flex-1">{it.title}</span>
              </label>
            ))
          )}
        </div>
        <button
          type="button"
          disabled={selected.size === 0 || batchState?.status === 'running'}
          className="w-full rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-semibold py-2"
          onClick={() => { void startBatch(); }}
        >
          开始顺序批量采集（{selected.size} 条）
        </button>
      </div>
    </main>
  );
};
