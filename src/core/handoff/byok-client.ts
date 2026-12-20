import type { ByokConfig, HandoffResult } from '../../types/handoff';
import { MODE_B_SUMMARY_PROMPT } from './prompt-injector';

export async function summarizeViaByok(
  config: ByokConfig,
  conversationMarkdown: string
): Promise<HandoffResult> {
  const base = config.baseUrl.trim().replace(/\/+$/, '');
  const apiKey = config.apiKey.trim();
  const model = config.model.trim() || 'gpt-4o-mini';

  if (!base || !apiKey) {
    return { ok: false, text: '', error: '请先填写 API Base URL 与 API Key' };
  }

  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const truncated = conversationMarkdown.length > 28000
    ? `${conversationMarkdown.slice(0, 8000)}\n\n...[中间部分已截断]...\n\n${conversationMarkdown.slice(-18000)}`
    : conversationMarkdown;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: '你是专业的技术上下文压缩助手，擅长提炼高密度无损交接摘要。'
          },
          {
            role: 'user',
            content: `${MODE_B_SUMMARY_PROMPT}\n\n以下是需要总结的对话记录：\n\n${truncated}`
          }
        ]
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, text: '', error: `接口返回 HTTP ${res.status}: ${errText.slice(0, 160)}` };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return { ok: false, text: '', error: '接口返回内容为空' };
    }
    return { ok: true, text: content };
  } catch (err) {
    return { ok: false, text: '', error: err instanceof Error ? err.message : String(err) };
  }
}
