import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { getPrintJob, type PrintJobRecord } from '../../src/storage/indexed-db';
import type { NormalizedConversation, NormalizedMessage, PlatformId } from '../../src/types/conversation';
import { renderChatMarkdownToHtml } from '../../src/core/exporters/chat-markdown-renderer';
import './style.css';

type PreviewLayout = 'chat' | 'doc';
type PreviewTheme = 'light' | 'soft' | 'dark';

function platformBadge(platform: PlatformId): { label: string; name: string; cls: string } {
  switch (platform) {
    case 'deepseek': return { label: 'DS', name: 'DeepSeek', cls: 'deepseek' };
    case 'kimi': return { label: 'K', name: 'Kimi', cls: 'kimi' };
    case 'doubao': return { label: '豆', name: '豆包', cls: 'doubao' };
    default: return { label: 'AI', name: platform.toUpperCase(), cls: 'default' };
  }
}

const ChatMessageRow: React.FC<{
  msg: NormalizedMessage;
  conv: NormalizedConversation;
  mediaDataUrls: Record<string, string>;
  showThinking: boolean;
}> = ({ msg, conv, mediaDataUrls, showThinking }) => {
  const badge = platformBadge(conv.platform);
  const bodyHtml = useMemo(
    () => renderChatMarkdownToHtml(msg.markdown, conv, mediaDataUrls),
    [msg.markdown, conv, mediaDataUrls]
  );
  const thinkingHtml = useMemo(
    () => (msg.thinking && showThinking ? renderChatMarkdownToHtml(msg.thinking.markdown, conv, mediaDataUrls) : ''),
    [msg.thinking, showThinking, conv, mediaDataUrls]
  );

  if (msg.role === 'user') {
    return (
      <div className="chat-row user">
        <div className="chat-bubble-user">
          <div className="chat-role-label">我 · #{msg.turnIndex + 1}</div>
          <div className="chat-prose" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        </div>
        <div className="chat-avatar user" aria-hidden="true">我</div>
      </div>
    );
  }

  return (
    <div className="chat-row assistant">
      <div className={`chat-avatar ${badge.cls}`} aria-hidden="true">{badge.label}</div>
      <div className="chat-body-ai">
        <div className="chat-role-label">{badge.name} · #{msg.turnIndex + 1}</div>
        {thinkingHtml && (
          <details className="chat-thinking" open>
            <summary>
              深度思考{msg.thinking?.durationSec ? `（用时 ${msg.thinking.durationSec} 秒）` : ''}
            </summary>
            <div className="chat-prose" dangerouslySetInnerHTML={{ __html: thinkingHtml }} />
          </details>
        )}
        <div className="chat-prose" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      </div>
    </div>
  );
};
const PrintPreviewApp: React.FC = () => {
  const [job, setJob] = useState<PrintJobRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [layout, setLayout] = useState<PreviewLayout>('chat');
  const [theme, setTheme] = useState<PreviewTheme>('light');
  const [showThinking, setShowThinking] = useState(true);

  useEffect(() => {
    void (async () => {
      const jobId = new URLSearchParams(location.search).get('jobId');
      if (!jobId) {
        setError('缺少打印任务参数 jobId');
        return;
      }
      const record = await getPrintJob(jobId);
      if (!record) {
        setError('未找到对应的打印快照，请重新发起导出');
        return;
      }
      const title = record.batchTitle || record.conversation.title;
      document.title = `${title} - PDF 打印预览`;
      setShowThinking(String(record.options.thinkingMode || 'collapsible') !== 'hidden');
      setJob(record);
    })();
  }, []);

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!job) return;
    void (async () => {
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        imgs.map(async (img) => {
          if (img.complete) return;
          try { await img.decode(); } catch { /* ignore broken img */ }
        })
      );
      setReady(true);
    })();
  }, [job, layout, showThinking]);

  if (error) return <div className="paper"><h1>加载失败</h1><p>{error}</p></div>;
  if (!job) return <div className="paper"><p>正在载入排版与公式…</p></div>;

  const convList = job.conversations && job.conversations.length > 0 ? job.conversations : [job.conversation];
  const isBatch = convList.length > 1;
  const exportTimeText = new Date(job.createdAt).toLocaleString('zh-CN', { hour12: false });

  return (
    <>
      <div className="toolbar">
        <div style={{ fontSize: 12 }}>
          <strong>{ready ? '网页对话排版已就绪' : '正在解码图片…'}</strong>
          <span style={{ color: '#64748b', marginLeft: 8 }}>打印弹窗中选择「另存为 PDF」并勾选「背景图形」效果最佳</span>
        </div>
        <div className="toolbar-controls">
          <select value={layout} onChange={(e) => setLayout(e.target.value as PreviewLayout)}>
            <option value="chat">对话气泡（网页版）</option>
            <option value="doc">经典文档</option>
          </select>
          <select value={theme} onChange={(e) => setTheme(e.target.value as PreviewTheme)}>
            <option value="light">浅色网页版</option>
            <option value="soft">柔和灰底</option>
            <option value="dark">深色模式</option>
          </select>
          <label className="toggle-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={showThinking} onChange={(e) => setShowThinking(e.target.checked)} />
            <span>思考过程</span>
          </label>
          <button type="button" className="btn-print" onClick={() => window.print()}>立即打印 / 另存为 PDF</button>
        </div>
      </div>
      <article className={`paper ${layout === 'doc' ? 'layout-doc' : 'layout-chat'}`}>
        {isBatch && (
          <section className="batch-toc">
            <h2>{job.batchTitle || `对话合集（共 ${convList.length} 篇）`}</h2>
            <div className="meta" style={{ marginBottom: 10 }}>导出时间：{exportTimeText} · 另存 PDF 时每篇对话自动分页</div>
            <ol>
              {convList.map((c) => <li key={c.id}>{c.title}（{c.messages.length} 条消息）</li>)}
            </ol>
          </section>
        )}
        {convList.map((conv) => {
          const mediaMap = job.mediaDataUrlsByConv?.[conv.id] ?? job.mediaDataUrls;
          const badge = platformBadge(conv.platform);
          return (
            <section key={conv.id} className="conv-section">
              <header className="conv-header">
                <h1>{conv.title}</h1>
                <div className="meta">平台：{badge.name} · 导出时间：{exportTimeText} · 共 {conv.messages.length} 条消息</div>
              </header>
              <div className="chat-list">
                {conv.messages.map((msg) => (
                  <ChatMessageRow key={msg.id} msg={msg} conv={conv} mediaDataUrls={mediaMap} showThinking={showThinking} />
                ))}
              </div>
            </section>
          );
        })}
      </article>
    </>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) createRoot(rootEl).render(<PrintPreviewApp />);
