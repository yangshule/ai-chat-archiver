import JSZip from 'jszip';
import type { NormalizedConversation, PlatformId } from '../../types/conversation';
import type { BatchOutputMode } from '../../types/batch';
import type { ThinkingExportMode } from '../../types/export';
import { getConversation, getMediaBlob } from '../../storage/indexed-db';
import { blobToDataUrl, extFromMime } from '../media/media-bridge';
import { compressImageBlob } from '../media/image-processor';
import { openPrintPreviewJob, slimConversationForPrint } from './pdf';
import { renderThinkingMarkdown } from './thinking-renderer';
import { sanitizeFileName, triggerBrowserDownload } from './zip-bundler';

export interface BatchExportOptions {
  thinkingMode: ThinkingExportMode;
  hideUserPrompts: boolean;
}

async function buildConversationMarkdownForBatch(
  conv: NormalizedConversation,
  zip: JSZip | null,
  assetFolder: string,
  exportOpts: BatchExportOptions
): Promise<{ markdown: string; imageCount: number }> {
  const messages = conv.messages
    .filter((m) => (exportOpts.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const lines: string[] = [
    `# ${conv.title}`,
    '',
    `- **平台**：${conv.platform}`,
    `- **链接**：${conv.url}`,
    `- **采集时间**：${new Date(conv.capturedAt).toLocaleString('zh-CN', { hour12: false })}`,
    `- **消息数**：${messages.length}`,
    '',
    '---',
    ''
  ];

  let imgIdx = 0;
  for (const msg of messages) {
    let body = msg.markdown;
    for (const assetId of msg.mediaIds) {
      const asset = conv.mediaAssets[assetId];
      if (!asset) continue;
      const alt = (asset.alt || `图片 ${imgIdx + 1}`).replace(/[\[\]]/g, '');
      let replacement = asset.originalUrl ? `> [图片未下载：${alt}（${asset.originalUrl}）]` : `> [图片缺失：${alt}]`;
      if (zip && asset.status === 'ready' && asset.blobKey) {
        const rec = await getMediaBlob(asset.blobKey);
        if (rec) {
          imgIdx++;
          const ext = extFromMime(rec.mimeType || rec.blob.type);
          const relName = `assets/img-${String(imgIdx).padStart(3, '0')}.${ext}`;
          zip.file(`${assetFolder}/${relName}`, rec.blob);
          replacement = `![${alt}](${relName})`;
        }
      } else if (asset.originalUrl) {
        replacement = `![${alt}](${asset.originalUrl})`;
      }
      body = body.replace(new RegExp(`!\\[[^\\]]*\\]\\(asset://${assetId}\\)`, 'g'), replacement);
    }

    const role = msg.role === 'user' ? '### 提问' : '### 回答';
    const thinking = msg.role === 'assistant'
      ? renderThinkingMarkdown(msg.thinking, exportOpts.thinkingMode)
      : '';
    lines.push(`${role}\n\n${thinking}${body}\n\n---\n`);
  }
  return { markdown: lines.join('\n'), imageCount: imgIdx };
}

export async function exportBatchResult(
  platform: PlatformId,
  conversationIds: string[],
  mode: BatchOutputMode,
  exportOpts: BatchExportOptions = { thinkingMode: 'collapsible', hideUserPrompts: false }
): Promise<{ fileName: string; conversationCount: number }> {
  const convs: NormalizedConversation[] = [];
  for (const id of conversationIds) {
    const rec = await getConversation(id);
    if (rec) convs.push(rec);
  }
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  if (mode === 'merged_pdf') {
    const filteredConvs: NormalizedConversation[] = [];
    const mediaDataUrlsByConv: Record<string, Record<string, string>> = {};
    for (const conv of convs) {
      const messages = conv.messages
        .filter((m) => (exportOpts.hideUserPrompts ? m.role !== 'user' : true))
        .sort((a, b) => a.index - b.index);
      filteredConvs.push(slimConversationForPrint({ ...conv, messages }));
      const dataMap: Record<string, string> = {};
      for (const [assetId, asset] of Object.entries(conv.mediaAssets)) {
        if (asset.status === 'ready' && asset.blobKey) {
          const rec = await getMediaBlob(asset.blobKey);
          if (rec) {
            const blob = await compressImageBlob(rec.blob, { maxWidth: 1600, quality: 0.85 });
            dataMap[assetId] = await blobToDataUrl(blob);
          }
        }
      }
      mediaDataUrlsByConv[conv.id] = dataMap;
    }
    const batchTitle = `${platform} 对话合集（共 ${filteredConvs.length} 篇）`;
    const jobId = `print-batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await openPrintPreviewJob({
      jobId,
      conversation: filteredConvs[0],
      conversations: filteredConvs,
      batchTitle,
      options: {
        thinkingMode: exportOpts.thinkingMode,
        includeTimestamp: true
      },
      mediaDataUrls: mediaDataUrlsByConv[filteredConvs[0]?.id ?? ''] ?? {},
      mediaDataUrlsByConv,
      createdAt: Date.now()
    });
    return { fileName: `${batchTitle} (PDF 打印预览)`, conversationCount: filteredConvs.length };
  }

  if (mode === 'merged_markdown') {
    const sections: string[] = [
      `# ${platform} 对话合集（共 ${convs.length} 篇）`,
      '',
      '## 目录',
      ...convs.map((c, i) => `${i + 1}. ${c.title}（${c.messages.length} 条消息）`),
      '',
      '---',
      ''
    ];
    for (const conv of convs) {
      const built = await buildConversationMarkdownForBatch(conv, null, '', exportOpts);
      sections.push(built.markdown);
    }
    const fileName = `${platform}_batch_merged_${stamp}.md`;
    await triggerBrowserDownload(new Blob([sections.join('\n')], { type: 'text/markdown;charset=utf-8' }), fileName);
    return { fileName, conversationCount: convs.length };
  }

  const zip = new JSZip();
  const indexLines: string[] = [
    `# ${platform} 批量导出总目录（共 ${convs.length} 篇）`,
    '',
    `- **导出时间**：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    '',
    '| 序号 | 标题 | 消息数 | 图片数 | 目录 |',
    '| :--- | :--- | :---: | :---: | :--- |'
  ];

  for (let i = 0; i < convs.length; i++) {
    const conv = convs[i];
    const folder = `${String(i + 1).padStart(3, '0')}_${sanitizeFileName(conv.title, 40)}`;
    const built = await buildConversationMarkdownForBatch(conv, zip, folder, exportOpts);
    const exportedCount = exportOpts.hideUserPrompts
      ? conv.messages.filter((m) => m.role !== 'user').length
      : conv.messages.length;
    zip.file(`${folder}/conversation.md`, built.markdown);
    indexLines.push(`| ${i + 1} | ${conv.title.replace(/\|/g, '｜')} | ${exportedCount} | ${built.imageCount} | [查看](./${encodeURI(folder)}/conversation.md) |`);
  }
  zip.file('INDEX.md', indexLines.join('\n'));
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const fileName = `${platform}_batch_${convs.length}chats_${stamp}.zip`;
  await triggerBrowserDownload(zipBlob, fileName);
  return { fileName, conversationCount: convs.length };
}
