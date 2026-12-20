import type { ChatPlatformAdapter } from '../../types/adapter';
import type { HandoffResult } from '../../types/handoff';

export const MODE_B_SUMMARY_PROMPT = `请把我们截至目前为止的全部对话，压缩成一段高密度的「跨对话上下文交接摘要」，严格使用以下 XML 标签输出，不要寒暄，只保留事实、已定决策、关键代码/参数与待办事项：

<background>
（用 2-4 句话概括任务目标、约束条件与环境背景）
</background>

<decisions>
（按要点列出已确定的技术选型、方案结论与关键修改）
</decisions>

<current_state>
（当前已完成进度、最新代码/版本要点、已知未解决问题）
</current_state>

<next_task>
（开启新对话后需要立即执行的下一步任务）
</next_task>`;

export async function injectModeBSummaryPrompt(adapter: ChatPlatformAdapter): Promise<HandoffResult> {
  const injected = await adapter.fillComposer(MODE_B_SUMMARY_PROMPT);
  if (injected) {
    return { ok: true, text: MODE_B_SUMMARY_PROMPT, injected: true, copiedToClipboard: false };
  }
  try {
    await navigator.clipboard.writeText(MODE_B_SUMMARY_PROMPT);
    return { ok: true, text: MODE_B_SUMMARY_PROMPT, injected: false, copiedToClipboard: true };
  } catch (err) {
    return {
      ok: false,
      text: MODE_B_SUMMARY_PROMPT,
      injected: false,
      copiedToClipboard: false,
      error: err instanceof Error ? err.message : '自动填入与剪贴板写入均失败'
    };
  }
}
