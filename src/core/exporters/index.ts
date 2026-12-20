import type { NormalizedConversation } from '../../types/conversation';
import type { ExportOptions, ExportResult } from '../../types/export';
import { exportMarkdown } from './markdown';
import { exportDocx } from './docx';
import { exportPdfViaPreview } from './pdf';
import { exportLongImage } from './image-long';
import { exportOfflineHtml } from './html';
import { exportJson } from './json';

export { copyConversationToClipboard } from './clipboard';

export async function runExport(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  switch (options.format) {
    case 'markdown':
      return exportMarkdown(conv, options);
    case 'docx':
      return exportDocx(conv, options);
    case 'pdf':
      return exportPdfViaPreview(conv, options);
    case 'image_long':
      return exportLongImage(conv, options);
    case 'html':
      return exportOfflineHtml(conv, options);
    case 'json':
      return exportJson(conv, options);
  }
}
