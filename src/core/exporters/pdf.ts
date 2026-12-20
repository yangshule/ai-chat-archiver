import type { NormalizedConversation } from '../../types/conversation';
import type { ExportOptions, ExportResult, FailedMediaItem } from '../../types/export';
import type { PrintJobRecord } from '../../storage/indexed-db';
import { buildMediaDataUrlMap } from './html';

export function slimConversationForPrint(conv: NormalizedConversation): NormalizedConversation {
  return {
    ...conv,
    messages: conv.messages.map((m) => ({
      ...m,
      rawHtml: '',
      blocks: [],
      thinking: m.thinking ? { ...m.thinking, rawHtml: '' } : undefined
    }))
  };
}

export async function openPrintPreviewJob(job: PrintJobRecord): Promise<void> {
  const resp = (await chrome.runtime.sendMessage({
    type: 'OPEN_PRINT_PREVIEW',
    job
  })) as { ok?: boolean; error?: string } | undefined;
  if (!resp?.ok) {
    throw new Error(resp?.error || '无法保存打印快照或打开预览页');
  }
}

export async function exportPdfViaPreview(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const failedMedia: FailedMediaItem[] = [];
  const mediaDataUrls = await buildMediaDataUrlMap(conv, options, failedMedia);
  const jobId = `print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await openPrintPreviewJob({
    jobId,
    conversation: slimConversationForPrint({ ...conv, messages }),
    options: {
      thinkingMode: options.thinkingMode,
      includeTimestamp: options.includeTimestamp
    },
    mediaDataUrls,
    createdAt: Date.now()
  });

  return {
    success: true,
    fileName: `${conv.title} (打印预览)`,
    format: 'pdf',
    byteSize: 0,
    messageCount: messages.length,
    imageCount: Object.keys(mediaDataUrls).length,
    failedMedia
  };
}
