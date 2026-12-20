import React, { useEffect, useState } from 'react';
import {
  DEFAULT_BYOK_CONFIG,
  DEFAULT_HANDOFF_OPTIONS,
  type ByokConfig,
  type HandoffCompressOptions
} from '../../types/handoff';
import type { RuntimeMessage } from '../../types/messages';
import { getByokConfig, saveByokConfig } from '../../storage/chrome-storage';
import { summarizeViaByok } from '../../core/handoff/byok-client';

interface HandoffTabProps {
  sendToTab: (msg: RuntimeMessage) => Promise<unknown>;
  selectedIds?: string[];
}

export const HandoffTab: React.FC<HandoffTabProps> = ({ sendToTab, selectedIds }) => {
  const [opts, setOpts] = useState<HandoffCompressOptions>(DEFAULT_HANDOFF_OPTIONS);
  const [byok, setByok] = useState<ByokConfig>(DEFAULT_BYOK_CONFIG);
  const [output, setOutput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      setByok(await getByokConfig());
    })();
  }, []);

  const runModeA = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const resp = (await sendToTab({
        type: 'HANDOFF_MODE_A',
        options: opts,
        selectedMessageIds: selectedIds?.length ? selectedIds : undefined
      })) as { ok?: boolean; text?: string } | null;
      if (resp?.ok && resp.text) {
        setOutput(resp.text);
        await navigator.clipboard.writeText(resp.text).catch(() => {});
        setStatusMsg('模式 A 交接提示词已生成并复制到剪贴板');
      }
    } finally {
      setBusy(false);
    }
  };

  const runModeB = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const resp = (await sendToTab({ type: 'HANDOFF_MODE_B' })) as {
        ok?: boolean; injected?: boolean; copiedToClipboard?: boolean; text?: string; error?: string;
      } | null;
      if (resp?.text) setOutput(resp.text);
      if (resp?.injected) setStatusMsg('已填入当前平台输入框，确认后发送让 AI 输出交接摘要');
      else if (resp?.copiedToClipboard) setStatusMsg('无法自动写入受控编辑器，已复制到剪贴板请直接粘贴');
      else setStatusMsg(resp?.error || '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const runModeC = () => {
    // Request optional host permission synchronously inside the user gesture turn (before any await)
    let originPattern = 'https://*/*';
    try {
      const u = new URL(byok.baseUrl.trim());
      originPattern = `${u.protocol}//${u.hostname}/*`;
    } catch {
      setStatusMsg('请填写合法的 API Base URL');
      return;
    }

    chrome.permissions.request({ origins: [originPattern] }, (granted) => {
      if (!granted) {
        setStatusMsg(`未授予 ${originPattern} 网络访问权限，无法调用自有 API`);
        return;
      }
      void (async () => {
        setBusy(true);
        setStatusMsg('正在调用你的自定义模型生成交接摘要…');
        try {
          await saveByokConfig(byok);
          const ext = (await sendToTab({
            type: 'GET_EXTRACTED_FOR_BYOK',
            selectedMessageIds: selectedIds?.length ? selectedIds : undefined
          })) as { ok?: boolean; markdown?: string } | null;
          if (!ext?.markdown) {
            setStatusMsg('无法读取当前对话内容');
            return;
          }
          const res = await summarizeViaByok(byok, ext.markdown);
          if (res.ok) {
            setOutput(res.text);
            await navigator.clipboard.writeText(res.text).catch(() => {});
            setStatusMsg('模式 C 摘要生成成功，已复制到剪贴板');
          } else {
            setStatusMsg(`调用失败：${res.error}`);
          }
        } finally {
          setBusy(false);
        }
      })();
    });
  };

  return (
    <main className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
        <div className="font-semibold">模式 A：纯本地规则精简交接</div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={opts.stripGreetings} onChange={(e) => setOpts({ ...opts, stripGreetings: e.target.checked })} />
          <span>去除寒暄与冗余过渡句</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={opts.foldOlderCodeBlocks} onChange={(e) => setOpts({ ...opts, foldOlderCodeBlocks: e.target.checked })} />
          <span>折叠较早长代码块（仅保留最新版本）</span>
        </label>
        <input
          type="text"
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
          placeholder="下一步任务提示（可选）"
          value={opts.nextTaskHint}
          onChange={(e) => setOpts({ ...opts, nextTaskHint: e.target.value })}
        />
        <button
          type="button"
          disabled={busy}
          className="w-full rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-semibold py-1.5"
          onClick={() => { void runModeA(); }}
        >
          生成并复制结构化交接 Prompt
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
        <div className="font-semibold">模式 B：借当前 AI 一键总结</div>
        <div className="text-[11px] text-slate-500">将高密度 XML 总结指令填入输入框，由当前模型自行生成交接摘要。</div>
        <button
          type="button"
          disabled={busy}
          className="w-full rounded-lg border border-brand-500 text-brand-600 dark:text-indigo-300 font-semibold py-1.5 hover:bg-brand-50 dark:hover:bg-indigo-950/50 disabled:opacity-50"
          onClick={() => { void runModeB(); }}
        >
          一键填入总结指令
        </button>
      </div>

      <details className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
        <summary className="font-semibold cursor-pointer">模式 C：BYOK 自带 API Key 总结（可选）</summary>
        <div className="pt-2 space-y-1.5">
          <input
            type="text"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
            placeholder="Base URL（如 https://api.deepseek.com/v1）"
            value={byok.baseUrl}
            onChange={(e) => setByok({ ...byok, baseUrl: e.target.value })}
          />
          <input
            type="password"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
            placeholder="API Key（仅保存在本地 chrome.storage.local）"
            value={byok.apiKey}
            onChange={(e) => setByok({ ...byok, apiKey: e.target.value })}
          />
          <input
            type="text"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
            placeholder="模型名（如 deepseek-chat）"
            value={byok.model}
            onChange={(e) => setByok({ ...byok, model: e.target.value })}
          />
          <button
            type="button"
            disabled={busy || !byok.apiKey.trim()}
            className="w-full rounded-lg bg-slate-800 dark:bg-slate-700 text-white font-semibold py-1.5 disabled:opacity-50"
            onClick={runModeC}
          >
            调用自有模型生成摘要
          </button>
        </div>
      </details>

      {statusMsg && (
        <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-2 text-[11px] text-indigo-700 dark:text-indigo-200">
          {statusMsg}
        </div>
      )}
      {output && (
        <div className="space-y-1">
          <div className="flex justify-between items-center">
            <span className="font-semibold">预览结果</span>
            <button type="button" className="text-brand-600 dark:text-indigo-400" onClick={() => { void navigator.clipboard.writeText(output); setStatusMsg('已复制结果'); }}>
              复制
            </button>
          </div>
          <textarea
            readOnly
            className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2 font-mono text-[11px]"
            value={output}
          />
        </div>
      )}
    </main>
  );
};
