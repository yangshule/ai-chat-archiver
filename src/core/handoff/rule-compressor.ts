import type { NormalizedConversation } from '../../types/conversation';
import type { HandoffCompressOptions } from '../../types/handoff';

const GREETING_LINES_RE = /^(好的|没问题|当然可以|很高兴为你|你好|您好|谢谢|感谢|不客气|下面我来|以下是|希望这对你有帮助|如有其他问题|请随时告诉我)[！!，,。.\s]*$/;

function stripFillerLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (!t) return true;
      return !GREETING_LINES_RE.test(t);
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildModeAHandoffPrompt(
  conv: NormalizedConversation,
  opts: HandoffCompressOptions
): string {
  const messages = [...conv.messages].sort((a, b) => a.index - b.index);
  const lastCodeBlockIndexByLang = new Map<string, number>();

  if (opts.foldOlderCodeBlocks) {
    messages.forEach((m, mi) => {
      const re = /```([a-zA-Z0-9_+#.-]*)\n[\s\S]*?```/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(m.markdown)) !== null) {
        if (match[0].length > 260) {
          lastCodeBlockIndexByLang.set(match[1] || 'code', mi);
        }
      }
    });
  }

  const backgroundParts: string[] = [];
  const decisionParts: string[] = [];
  const latestTurns = messages.slice(-2);

  messages.forEach((msg, mi) => {
    let body = msg.markdown;
    if (opts.stripGreetings) body = stripFillerLines(body);

    // Replace asset placeholders with concise textual markers
    for (const assetId of msg.mediaIds) {
      const asset = conv.mediaAssets[assetId];
      const label = asset?.alt || '图片';
      body = body.replace(new RegExp(`!\\[[^\\]]*\\]\\(asset://${assetId}\\)`, 'g'), `[附图：${label}]`);
    }

    if (opts.foldOlderCodeBlocks) {
      body = body.replace(/```([a-zA-Z0-9_+#.-]*)\n([\s\S]*?)```/g, (full, lang: string, code: string) => {
        const key = lang || 'code';
        const lastIdx = lastCodeBlockIndexByLang.get(key);
        if (code.length > 260 && lastIdx !== undefined && mi < lastIdx) {
          const lineCount = code.trim().split('\n').length;
          return `[已折叠较早 ${lang || 'code'} 代码块，共 ${lineCount} 行；请参考后续最新版本]`;
        }
        return full;
      });
    }

    if (msg.role === 'user') {
      backgroundParts.push(`- [轮次${msg.turnIndex + 1} 需求] ${body}`);
    } else {
      const snippet = body.length > 600 && mi < messages.length - 2 ? `${body.slice(0, 600)}…` : body;
      decisionParts.push(`- [轮次${msg.turnIndex + 1} 结论] ${snippet}`);
    }
  });

  const currentState = latestTurns
    .map((m) => `${m.role === 'user' ? '用户' : 'AI'}：${stripFillerLines(m.markdown).slice(0, 1200)}`)
    .join('\n\n');

  const nextTask = opts.nextTaskHint.trim() || '请基于以上上下文继续推进，先简要确认理解，再给出下一步建议。';

  return [
    '我正在开启一个新对话，以下是前序对话的结构化上下文交接，请完整吸收后继续协助：',
    '',
    '<background>',
    `来源平台：${conv.platform} | 原对话标题：${conv.title}`,
    ...backgroundParts.slice(0, 12),
    '</background>',
    '',
    '<decisions>',
    ...decisionParts.slice(0, 10),
    '</decisions>',
    '',
    '<current_state>',
    currentState || '（暂无最新轮次）',
    '</current_state>',
    '',
    '<next_task>',
    nextTask,
    '</next_task>'
  ].join('\n');
}
