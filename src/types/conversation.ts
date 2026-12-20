export type PlatformId =
  | 'deepseek'
  | 'kimi'
  | 'doubao'
  | 'qwen'
  | 'yuanbao'
  | 'chatgpt';

export type MessageRole = 'user' | 'assistant';

export interface NormalizedConversation {
  id: string;
  platform: PlatformId;
  title: string;
  url: string;
  createdAt?: number;
  updatedAt?: number;
  capturedAt: number;
  adapterVersion: string;
  messages: NormalizedMessage[];
  mediaAssets: Record<string, MediaAsset>;
  warnings: ParseWarning[];
}

export interface NormalizedMessage {
  id: string;
  index: number;
  turnIndex: number;
  role: MessageRole;
  timestamp?: number;
  thinking?: ThinkingBlock;
  rawHtml: string;
  blocks: ContentBlock[];
  markdown: string;
  plainTextSummary: string;
  codeBlocks: CodeBlockMeta[];
  mathNodes: MathNode[];
  mediaIds: string[];
  charCount: number;
}

export interface ThinkingBlock {
  rawHtml: string;
  markdown: string;
  durationSec?: number;
}

export type ContentBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; markdown: string }
  | { type: 'list'; ordered: boolean; items: ListItemNode[] }
  | { type: 'blockquote'; markdown: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; id: string; language: string; code: string }
  | { type: 'math'; id: string; displayMode: boolean; latex: string }
  | { type: 'media'; assetId: string; caption?: string }
  | { type: 'hr' };

export interface ListItemNode {
  markdown: string;
  children?: ListItemNode[];
}

export interface CodeBlockMeta {
  id: string;
  language: string;
  code: string;
  lineCount: number;
}

export interface MathNode {
  id: string;
  displayMode: boolean;
  latex: string;
  source: 'katex-annotation' | 'mathjax' | 'data-attr' | 'fallback';
}

export interface MediaAsset {
  id: string;
  kind: 'uploaded_image' | 'generated_image' | 'svg' | 'canvas';
  originalUrl?: string;
  alt?: string;
  mimeType: string;
  width?: number;
  height?: number;
  blobKey?: string;
  svgSource?: string;
  status: 'pending' | 'ready' | 'failed';
  errorReason?: string;
}

export interface ParseWarning {
  code: 'DOM_DEGRADED' | 'MATH_FALLBACK' | 'MEDIA_FETCH_FAILED' | 'VIRTUAL_LIST_GAP';
  message: string;
  messageId?: string;
  assetId?: string;
}
