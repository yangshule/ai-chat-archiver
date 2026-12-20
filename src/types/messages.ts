import type { DomHealthReport } from './adapter';
import type { BatchJobState, BatchOutputMode, SidebarItemDTO } from './batch';
import type { MessageRole, PlatformId } from './conversation';
import type { ClipboardCopyMode, ExportOptions, ExportResult, ThinkingExportMode } from './export';
import type { HandoffCompressOptions } from './handoff';
import type { PrintJobRecord } from '../storage/indexed-db';

export interface OutlineItem {
  id: string;
  index: number;
  turnIndex: number;
  role: MessageRole;
  summary: string;
  charCount: number;
  mediaCount: number;
  hasThinking: boolean;
}

export interface SelectionStats {
  active: boolean;
  selectedCount: number;
  selectedTurnCount: number;
  totalCount: number;
  charCount: number;
  imageCount: number;
  selectedIds: string[];
}

export interface TabStatusPayload {
  tabId?: number;
  supported: boolean;
  platform?: PlatformId;
  displayName?: string;
  conversationId?: string | null;
  title?: string;
  url?: string;
  theme?: 'light' | 'dark';
  isStreaming?: boolean;
  health?: DomHealthReport;
  outline?: OutlineItem[];
  selection?: SelectionStats;
  batchState?: BatchJobState | null;
}

export type RuntimeMessage =
  | { type: 'TAB_STATUS_QUERY' }
  | { type: 'TAB_STATUS_UPDATE'; payload: TabStatusPayload }
  | { type: 'SCROLL_TO_MESSAGE'; messageId: string }
  | { type: 'TOGGLE_SELECTION_MODE'; active?: boolean }
  | { type: 'SELECTION_ACTION'; action: 'all' | 'none' | 'invert' | 'ai_only' | 'pair_toggle' }
  | { type: 'EXPORT_CONVERSATION'; options: ExportOptions }
  | { type: 'COPY_CONVERSATION'; mode: ClipboardCopyMode; options: ExportOptions }
  | { type: 'GET_SIDEBAR_CONVERSATIONS' }
  | { type: 'LOAD_MORE_SIDEBAR' }
  | {
      type: 'BATCH_START';
      items: SidebarItemDTO[];
      outputMode: BatchOutputMode;
      thinkingMode: ThinkingExportMode;
      hideUserPrompts: boolean;
      resumeJobId?: string;
    }
  | {
      type: 'BATCH_CONTROL';
      action: 'pause' | 'resume' | 'cancel' | 'export_now';
      outputMode?: BatchOutputMode;
      thinkingMode?: ThinkingExportMode;
      hideUserPrompts?: boolean;
    }
  | { type: 'BATCH_STATUS_QUERY' }
  | { type: 'BATCH_STATUS_UPDATE'; state: BatchJobState | null }
  | { type: 'HANDOFF_MODE_A'; options: HandoffCompressOptions; selectedMessageIds?: string[] }
  | { type: 'HANDOFF_MODE_B' }
  | { type: 'GET_EXTRACTED_FOR_BYOK'; selectedMessageIds?: string[] }
  | { type: 'FETCH_MEDIA_VIA_SW'; url: string; referer?: string }
  | { type: 'OPEN_PRINT_PREVIEW'; job: PrintJobRecord }
  | { type: 'OPEN_SIDE_PANEL' };

export interface MediaFetchResponse {
  ok: boolean;
  mimeType?: string;
  base64?: string;
  error?: string;
}
