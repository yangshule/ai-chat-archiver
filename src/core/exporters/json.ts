import type { NormalizedConversation } from '../../types/conversation';
import type { ExportOptions, ExportResult } from '../../types/export';
import { buildExportBaseName, triggerBrowserDownload } from './zip-bundler';

export async function exportJson(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const payload = {
    ...conv,
    messages,
    exportedAt: Date.now(),
    exportFormatVersion: '1.0.0'
  };

  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const fileName = `${buildExportBaseName(conv.title, options.fileNamePrefix)}.json`;
  await triggerBrowserDownload(blob, fileName);

  return {
    success: true,
    fileName,
    format: 'json',
    byteSize: blob.size,
    messageCount: messages.length,
    imageCount: Object.keys(conv.mediaAssets).length,
    failedMedia: []
  };
}
