export type MarkdownImageMode = 'zip_assets' | 'base64' | 'remote_link';
export type ThinkingExportMode = 'collapsible' | 'obsidian_callout' | 'expanded' | 'hidden';
export type ExportFormat = 'markdown' | 'docx' | 'pdf' | 'image_long' | 'html' | 'json';
export type LongImageTheme = 'light' | 'dark' | 'card';
export type ClipboardCopyMode = 'markdown' | 'rich_text';

export interface ExportOptions {
  format: ExportFormat;
  markdownImageMode: MarkdownImageMode;
  thinkingMode: ThinkingExportMode;
  includeTimestamp: boolean;
  hideUserPrompts: boolean;
  fileNamePrefix: string;
  compressImages: boolean;
  maxImageWidth: number;
  imageQuality: number;
  preserveRawSvg: boolean;
  longImageTheme: LongImageTheme;
  showFooterBadge: boolean;
  footerBadgeText: string;
  selectedMessageIds?: string[];
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: 'markdown',
  markdownImageMode: 'zip_assets',
  thinkingMode: 'collapsible',
  includeTimestamp: true,
  hideUserPrompts: false,
  fileNamePrefix: '',
  compressImages: true,
  maxImageWidth: 1600,
  imageQuality: 0.85,
  preserveRawSvg: false,
  longImageTheme: 'light',
  showFooterBadge: true,
  footerBadgeText: '由 AI 对话管家导出'
};

export interface FailedMediaItem {
  assetId: string;
  messageId?: string;
  originalUrl?: string;
  reason: string;
}

export interface ExportResult {
  success: boolean;
  fileName: string;
  format: ExportFormat;
  byteSize: number;
  messageCount: number;
  imageCount: number;
  sliceCount?: number;
  failedMedia: FailedMediaItem[];
  error?: string;
}
