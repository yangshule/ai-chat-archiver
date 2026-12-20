import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx';
import type { ContentBlock, MediaAsset, NormalizedConversation } from '../../types/conversation';
import type { ExportOptions, ExportResult, FailedMediaItem } from '../../types/export';
import { getMediaBlob } from '../../storage/indexed-db';
import { convertBlobToPngIfNeeded } from '../media/image-processor';
import { buildExportBaseName, triggerBrowserDownload } from './zip-bundler';

const MAX_DOCX_IMG_WIDTH = 560; // Fits comfortably inside A4 printable width (~600px at 96dpi)
const CODE_FONT = 'Consolas';
const BODY_FONT = 'Microsoft YaHei';

function makeCodeBlockParagraphs(language: string, code: string): Paragraph[] {
  const paras: Paragraph[] = [];
  if (language) {
    paras.push(
      new Paragraph({
        shading: { type: ShadingType.CLEAR, fill: 'E2E8F0' },
        spacing: { before: 120, after: 0 },
        children: [new TextRun({ text: `  ${language}`, font: CODE_FONT, size: 16, bold: true, color: '475569' })]
      })
    );
  }
  const lines = code.split('\n');
  lines.forEach((line, idx) => {
    paras.push(
      new Paragraph({
        shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
        spacing: { before: idx === 0 && !language ? 120 : 0, after: idx === lines.length - 1 ? 120 : 0, line: 260 },
        children: [new TextRun({ text: line || ' ', font: CODE_FONT, size: 18, color: '0F172A' })]
      })
    );
  });
  return paras;
}

function makeTableElement(headers: string[], rows: string[][]): Table {
  const border = { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const tableRows: TableRow[] = [];

  if (headers.length > 0) {
    tableRows.push(
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h) =>
            new TableCell({
              borders,
              shading: { type: ShadingType.CLEAR, fill: 'EEF2FF' },
              children: [new Paragraph({ children: [new TextRun({ text: h, font: BODY_FONT, size: 20, bold: true })] })]
            })
        )
      })
    );
  }
  for (const row of rows) {
    tableRows.push(
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              borders,
              children: [new Paragraph({ children: [new TextRun({ text: cell, font: BODY_FONT, size: 20 })] })]
            })
        )
      })
    );
  }
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: tableRows });
}

async function getDocxImageParagraph(
  asset: MediaAsset | undefined,
  failedMedia: FailedMediaItem[]
): Promise<{ para: Paragraph; embedded: boolean }> {
  if (!asset || asset.status !== 'ready' || !asset.blobKey) {
    if (asset) {
      failedMedia.push({
        assetId: asset.id,
        originalUrl: asset.originalUrl,
        reason: asset.errorReason || '图片未成功抓取'
      });
    }
    const label = asset?.alt || '图片缺失';
    return {
      embedded: false,
      para: new Paragraph({
        children: [new TextRun({ text: `[图片无法嵌入：${label}]`, font: BODY_FONT, size: 20, italics: true, color: 'DC2626' })]
      })
    };
  }
  const rec = await getMediaBlob(asset.blobKey);
  if (!rec) {
    failedMedia.push({ assetId: asset.id, originalUrl: asset.originalUrl, reason: '本地缓存缺失' });
    return {
      embedded: false,
      para: new Paragraph({ children: [new TextRun({ text: `[图片缓存缺失：${asset.alt || '图片'}]`, color: 'DC2626' })] })
    };
  }
  const normalizedBlob = await convertBlobToPngIfNeeded(rec.blob);
  const bitmap = await createImageBitmap(normalizedBlob);
  const rawW = bitmap.width || asset.width || 400;
  const rawH = bitmap.height || asset.height || 300;
  bitmap.close();
  const scale = rawW > MAX_DOCX_IMG_WIDTH ? MAX_DOCX_IMG_WIDTH / rawW : 1;
  const width = Math.max(24, Math.round(rawW * scale));
  const height = Math.max(24, Math.round(rawH * scale));
  const data = new Uint8Array(await normalizedBlob.arrayBuffer());
  const mime = (normalizedBlob.type || rec.mimeType).toLowerCase();
  const type = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('gif') ? 'gif' : 'png';

  return {
    embedded: true,
    para: new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [new ImageRun({ data, transformation: { width, height }, type })]
    })
  };
}

function mapHeadingLevel(level: number) {
  switch (level) {
    case 1: return HeadingLevel.HEADING_1;
    case 2: return HeadingLevel.HEADING_2;
    case 3: return HeadingLevel.HEADING_3;
    case 4: return HeadingLevel.HEADING_4;
    case 5: return HeadingLevel.HEADING_5;
    default: return HeadingLevel.HEADING_6;
  }
}

async function blockToDocxNodes(
  block: ContentBlock,
  conv: NormalizedConversation,
  failedMedia: FailedMediaItem[]
): Promise<{ nodes: (Paragraph | Table)[]; images: number }> {
  switch (block.type) {
    case 'heading':
      return {
        images: 0,
        nodes: [
          new Paragraph({
            heading: mapHeadingLevel(block.level),
            spacing: { before: 160, after: 80 },
            children: [new TextRun({ text: block.text, font: BODY_FONT, bold: true })]
          })
        ]
      };
    case 'paragraph':
      return {
        images: 0,
        nodes: [
          new Paragraph({
            spacing: { before: 60, after: 80, line: 300 },
            children: [new TextRun({ text: block.markdown, font: BODY_FONT, size: 21 })]
          })
        ]
      };
    case 'blockquote':
      return {
        images: 0,
        nodes: [
          new Paragraph({
            indent: { left: 360 },
            border: { left: { style: BorderStyle.SINGLE, size: 12, color: '6366F1' } },
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: block.markdown, font: BODY_FONT, size: 20, color: '475569' })]
          })
        ]
      };
    case 'list':
      return {
        images: 0,
        nodes: block.items.map(
          (item, i) =>
            new Paragraph({
              indent: { left: 360 },
              spacing: { before: 40, after: 40 },
              children: [
                new TextRun({
                  text: `${block.ordered ? `${i + 1}. ` : '• '}${item.markdown}`,
                  font: BODY_FONT,
                  size: 21
                })
              ]
            })
        )
      };
    case 'code':
      return { images: 0, nodes: makeCodeBlockParagraphs(block.language, block.code) };
    case 'math':
      return {
        images: 0,
        nodes: [
          new Paragraph({
            alignment: block.displayMode ? AlignmentType.CENTER : AlignmentType.LEFT,
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: block.displayMode ? `$$ ${block.latex} $$` : `$${block.latex}$`, font: CODE_FONT, size: 20, color: '1E293B' })]
          })
        ]
      };
    case 'table':
      return { images: 0, nodes: [makeTableElement(block.headers, block.rows)] };
    case 'media': {
      const res = await getDocxImageParagraph(conv.mediaAssets[block.assetId], failedMedia);
      return { images: res.embedded ? 1 : 0, nodes: [res.para] };
    }
    case 'hr':
      return {
        images: 0,
        nodes: [
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' } },
            spacing: { before: 80, after: 80 }
          })
        ]
      };
  }
}

export async function exportDocx(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: conv.title, font: BODY_FONT, size: 36, bold: true, color: '0F172A' })]
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `平台：${conv.platform}  |  导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}  |  共 ${messages.length} 条消息`,
          font: BODY_FONT, size: 18, color: '64748B'
        })
      ]
    })
  ];

  const failedMedia: FailedMediaItem[] = [];
  let imageCount = 0;

  for (const msg of messages) {
    const label = msg.role === 'user' ? '提问' : '回答';
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 100 },
        children: [
          new TextRun({
            text: `#${msg.turnIndex + 1} · ${label}`,
            font: BODY_FONT,
            size: 26,
            bold: true,
            color: msg.role === 'user' ? '4F46E5' : '0F172A'
          })
        ]
      })
    );
    if (msg.thinking && options.thinkingMode !== 'hidden') {
      children.push(
        new Paragraph({
          indent: { left: 240 },
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          spacing: { before: 60, after: 100 },
          children: [new TextRun({ text: `[深度思考] ${msg.thinking.markdown}`, font: BODY_FONT, size: 18, color: '64748B' })]
        })
      );
    }
    for (const block of msg.blocks) {
      const converted = await blockToDocxNodes(block, conv, failedMedia);
      children.push(...converted.nodes);
      imageCount += converted.images;
    }
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  const blob = await Packer.toBlob(doc);
  const fileName = `${buildExportBaseName(conv.title, options.fileNamePrefix)}.docx`;
  await triggerBrowserDownload(blob, fileName);

  return {
    success: true,
    fileName,
    format: 'docx',
    byteSize: blob.size,
    messageCount: messages.length,
    imageCount,
    failedMedia
  };
}
