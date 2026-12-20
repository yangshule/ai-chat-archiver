import JSZip from 'jszip';
import type { ContentBlock, NormalizedConversation, NormalizedMessage } from '../../types/conversation';
import type { ExportOptions, ExportResult, FailedMediaItem, LongImageTheme } from '../../types/export';
import { getMediaBlob } from '../../storage/indexed-db';
import { buildExportBaseName, triggerBrowserDownload } from './zip-bundler';

const WIDTH = 820;
const PADDING = 40;
const CONTENT_W = WIDTH - PADDING * 2;
const DPR = 2;
const MAX_SLICE_HEIGHT = 5600; // 11200px physical at 2x DPR (safely < 16384px limit)
const BODY_FONT = '"PingFang SC", "Microsoft YaHei", -apple-system, sans-serif';
const CODE_FONT = 'Consolas, "Courier New", monospace';

interface Palette {
  bg: string;
  cardBg: string;
  userBg: string;
  assistantBg: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  codeBg: string;
}

const PALETTES: Record<LongImageTheme, Palette> = {
  light: {
    bg: '#f8fafc', cardBg: '#ffffff', userBg: '#eef2ff', assistantBg: '#ffffff',
    border: '#e2e8f0', text: '#0f172a', muted: '#64748b', accent: '#4f46e5', codeBg: '#f1f5f9'
  },
  dark: {
    bg: '#0f172a', cardBg: '#1e293b', userBg: '#1e1b4b', assistantBg: '#1e293b',
    border: '#334155', text: '#f1f5f9', muted: '#94a3b8', accent: '#818cf8', codeBg: '#0f172a'
  },
  card: {
    bg: '#e0e7ff', cardBg: '#ffffff', userBg: '#f8fafc', assistantBg: '#ffffff',
    border: '#c7d2fe', text: '#1e1b4b', muted: '#6366f1', accent: '#4338ca', codeBg: '#f1f5f9'
  }
};

type DrawCmd =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill: string; stroke?: string; r?: number }
  | { kind: 'text'; x: number; y: number; text: string; font: string; color: string }
  | { kind: 'image'; x: number; y: number; w: number; h: number; bitmap: ImageBitmap };

interface SlicePage {
  height: number;
  cmds: DrawCmd[];
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const result: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) { result.push(''); continue; }
    let line = '';
    for (const ch of para) {
      const next = line + ch;
      if (ctx.measureText(next).width > maxW && line) {
        result.push(line);
        line = ch;
      } else {
        line = next;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function createSlice(): SlicePage {
  return { height: PADDING, cmds: [] };
}

function renderSliceToBlob(slice: SlicePage, palette: Palette, footerText: string | null): Promise<Blob> {
  const totalH = slice.height + PADDING + (footerText ? 34 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WIDTH * DPR);
  canvas.height = Math.round(totalH * DPR);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.scale(DPR, DPR);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, WIDTH, totalH);
  ctx.textBaseline = 'top';

  for (const cmd of slice.cmds) {
    if (cmd.kind === 'rect') {
      ctx.fillStyle = cmd.fill;
      ctx.beginPath();
      ctx.roundRect(cmd.x, cmd.y, cmd.w, cmd.h, cmd.r ?? 0);
      ctx.fill();
      if (cmd.stroke) {
        ctx.strokeStyle = cmd.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else if (cmd.kind === 'text') {
      ctx.font = cmd.font;
      ctx.fillStyle = cmd.color;
      ctx.fillText(cmd.text, cmd.x, cmd.y);
    } else if (cmd.kind === 'image') {
      ctx.drawImage(cmd.bitmap, cmd.x, cmd.y, cmd.w, cmd.h);
    }
  }

  if (footerText) {
    ctx.font = `500 12px ${BODY_FONT}`;
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.fillText(footerText, WIDTH / 2, totalH - 28);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('长图渲染失败'));
    }, 'image/png');
  });
}

async function layoutBlock(
  ctx: CanvasRenderingContext2D,
  block: ContentBlock,
  conv: NormalizedConversation,
  palette: Palette,
  failedMedia: FailedMediaItem[],
  bitmaps: ImageBitmap[]
): Promise<{ cmds: DrawCmd[]; height: number; images: number }> {
  const cmds: DrawCmd[] = [];
  const innerW = CONTENT_W - 36;
  const x0 = PADDING + 18;

  if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'blockquote') {
    const isH = block.type === 'heading';
    const fontSize = isH ? Math.max(16, 23 - block.level * 1.2) : 14;
    const font = `${isH ? '700' : '400'} ${fontSize}px ${BODY_FONT}`;
    ctx.font = font;
    const raw = block.type === 'heading' ? block.text : block.markdown;
    const lines = wrapLines(ctx, raw, block.type === 'blockquote' ? innerW - 14 : innerW);
    const lh = fontSize * 1.65;
    if (block.type === 'blockquote') {
      cmds.push({ kind: 'rect', x: x0, y: 0, w: 3, h: lines.length * lh, fill: palette.accent });
    }
    lines.forEach((line, i) => {
      cmds.push({
        kind: 'text',
        x: block.type === 'blockquote' ? x0 + 12 : x0,
        y: i * lh,
        text: line,
        font,
        color: block.type === 'blockquote' ? palette.muted : palette.text
      });
    });
    return { cmds, height: lines.length * lh + 8, images: 0 };
  }
  if (block.type === 'list') {
    const font = `400 14px ${BODY_FONT}`;
    ctx.font = font;
    let y = 0;
    block.items.forEach((it, idx) => {
      const prefix = block.ordered ? `${idx + 1}. ` : '• ';
      const lines = wrapLines(ctx, `${prefix}${it.markdown}`, innerW - 12);
      lines.forEach((line) => {
        cmds.push({ kind: 'text', x: x0 + 8, y, text: line, font, color: palette.text });
        y += 23;
      });
    });
    return { cmds, height: y + 6, images: 0 };
  }
  if (block.type === 'code' || block.type === 'math') {
    const font = `400 12.5px ${CODE_FONT}`;
    ctx.font = font;
    const raw = block.type === 'code' ? block.code : block.latex;
    const lines = wrapLines(ctx, raw, innerW - 24);
    const boxH = lines.length * 19 + 20;
    cmds.push({ kind: 'rect', x: x0, y: 0, w: innerW, h: boxH, fill: palette.codeBg, stroke: palette.border, r: 8 });
    lines.forEach((line, i) => {
      cmds.push({ kind: 'text', x: x0 + 12, y: 10 + i * 19, text: line, font, color: palette.text });
    });
    return { cmds, height: boxH + 10, images: 0 };
  }
  if (block.type === 'table') {
    const font = `400 12.5px ${BODY_FONT}`;
    ctx.font = font;
    const allRows = block.headers.length ? [block.headers, ...block.rows] : block.rows;
    let y = 0;
    allRows.forEach((r, idx) => {
      const line = r.join('  |  ');
      const wrapped = wrapLines(ctx, line, innerW - 16);
      wrapped.forEach((w) => {
        cmds.push({ kind: 'text', x: x0 + 8, y, text: w, font: idx === 0 ? `700 12.5px ${BODY_FONT}` : font, color: palette.text });
        y += 20;
      });
    });
    return { cmds, height: y + 10, images: 0 };
  }
  if (block.type === 'media') {
    const asset = conv.mediaAssets[block.assetId];
    if (!asset || asset.status !== 'ready' || !asset.blobKey) {
      if (asset) failedMedia.push({ assetId: asset.id, originalUrl: asset.originalUrl, reason: asset.errorReason || '图片未就绪' });
      cmds.push({ kind: 'text', x: x0, y: 0, text: `[图片缺失：${asset?.alt || '图片'}]`, font: `400 13px ${BODY_FONT}`, color: '#dc2626' });
      return { cmds, height: 26, images: 0 };
    }
    const rec = await getMediaBlob(asset.blobKey);
    if (!rec) return { cmds, height: 26, images: 0 };
    const bmp = await createImageBitmap(rec.blob);
    bitmaps.push(bmp);
    const scale = bmp.width > innerW ? innerW / bmp.width : 1;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    cmds.push({ kind: 'image', x: x0 + Math.round((innerW - w) / 2), y: 0, w, h, bitmap: bmp });
    return { cmds, height: h + 12, images: 1 };
  }
  cmds.push({ kind: 'rect', x: x0, y: 6, w: innerW, h: 1, fill: palette.border });
  return { cmds, height: 14, images: 0 };
}

function offsetCmds(cmds: DrawCmd[], dy: number): DrawCmd[] {
  return cmds.map((c) => ({ ...c, y: c.y + dy }));
}

export async function exportLongImage(
  conv: NormalizedConversation,
  options: ExportOptions
): Promise<ExportResult> {
  const palette = PALETTES[options.longImageTheme || 'light'];
  const selectedSet = options.selectedMessageIds ? new Set(options.selectedMessageIds) : null;
  const messages: NormalizedMessage[] = conv.messages
    .filter((m) => (selectedSet ? selectedSet.has(m.id) : true))
    .filter((m) => (options.hideUserPrompts ? m.role !== 'user' : true))
    .sort((a, b) => a.index - b.index);

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Canvas 2D unavailable');

  const slices: SlicePage[] = [];
  let current = createSlice();
  const failedMedia: FailedMediaItem[] = [];
  const bitmaps: ImageBitmap[] = [];
  let totalImages = 0;

  // Title banner on first slice
  mctx.font = `700 24px ${BODY_FONT}`;
  const titleLines = wrapLines(mctx, conv.title, CONTENT_W - 24);
  const titleH = titleLines.length * 34 + 36;
  current.cmds.push({ kind: 'rect', x: PADDING, y: current.height, w: CONTENT_W, h: titleH, fill: palette.cardBg, stroke: palette.border, r: 12 });
  titleLines.forEach((line, i) => {
    current.cmds.push({ kind: 'text', x: PADDING + 16, y: current.height + 14 + i * 34, text: line, font: `700 24px ${BODY_FONT}`, color: palette.text });
  });
  current.cmds.push({
    kind: 'text',
    x: PADDING + 16,
    y: current.height + titleH - 22,
    text: `${conv.platform} · ${new Date().toLocaleDateString('zh-CN')} · ${messages.length} 条消息`,
    font: `400 12px ${BODY_FONT}`,
    color: palette.muted
  });
  current.height += titleH + 18;

  for (const msg of messages) {
    const blockLayouts: DrawCmd[] = [];
    let innerY = 38;
    blockLayouts.push({
      kind: 'text',
      x: PADDING + 18,
      y: 14,
      text: `#${msg.turnIndex + 1} · ${msg.role === 'user' ? '提问' : '回答'}`,
      font: `700 13px ${BODY_FONT}`,
      color: msg.role === 'user' ? palette.accent : palette.text
    });

    for (const block of msg.blocks) {
      const laid = await layoutBlock(mctx, block, conv, palette, failedMedia, bitmaps);
      blockLayouts.push(...offsetCmds(laid.cmds, innerY));
      innerY += laid.height;
      totalImages += laid.images;
    }
    const cardH = innerY + 12;

    if (current.height + cardH > MAX_SLICE_HEIGHT && current.cmds.length > 0) {
      slices.push(current);
      current = createSlice();
    }
    current.cmds.push({
      kind: 'rect',
      x: PADDING,
      y: current.height,
      w: CONTENT_W,
      h: cardH,
      fill: msg.role === 'user' ? palette.userBg : palette.assistantBg,
      stroke: palette.border,
      r: 12
    });
    current.cmds.push(...offsetCmds(blockLayouts, current.height));
    current.height += cardH + 14;
  }
  slices.push(current);

  try {
    const baseName = buildExportBaseName(conv.title, options.fileNamePrefix);
    const footer = options.showFooterBadge ? options.footerBadgeText || '由 AI 对话管家导出' : null;
    if (slices.length === 1) {
      const pngBlob = await renderSliceToBlob(slices[0], palette, footer);
      const fileName = `${baseName}.png`;
      await triggerBrowserDownload(pngBlob, fileName);
      return {
        success: true, fileName, format: 'image_long', byteSize: pngBlob.size,
        messageCount: messages.length, imageCount: totalImages, sliceCount: 1, failedMedia
      };
    }

    const zip = new JSZip();
    for (let i = 0; i < slices.length; i++) {
      const label = footer ? `${footer} · (${i + 1}/${slices.length})` : null;
      const sliceBlob = await renderSliceToBlob(slices[i], palette, label);
      zip.file(`${baseName}-part-${String(i + 1).padStart(2, '0')}.png`, sliceBlob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const fileName = `${baseName}-long-images.zip`;
    await triggerBrowserDownload(zipBlob, fileName);
    return {
      success: true, fileName, format: 'image_long', byteSize: zipBlob.size,
      messageCount: messages.length, imageCount: totalImages, sliceCount: slices.length, failedMedia
    };
  } finally {
    bitmaps.forEach((b) => b.close());
  }
}
