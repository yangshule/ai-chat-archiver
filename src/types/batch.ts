import type { PlatformId } from './conversation';
import type { ThinkingExportMode } from './export';

export type BatchStatus = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error';
export type BatchOutputMode = 'zip_indexed' | 'merged_markdown' | 'merged_pdf';

export interface BatchQueueItem {
  id: string;
  title: string;
  url?: string;
  status: 'pending' | 'processing' | 'done' | 'failed';
  error?: string;
  conversationId?: string;
  messageCount?: number;
}

export interface BatchJobState {
  jobId: string;
  platform: PlatformId;
  status: BatchStatus;
  outputMode: BatchOutputMode;
  thinkingMode: ThinkingExportMode;
  hideUserPrompts: boolean;
  items: BatchQueueItem[];
  currentIndex: number;
  startedAt: number;
  updatedAt: number;
  pauseReason?: string;
}

export interface SidebarItemDTO {
  id: string;
  title: string;
  url?: string;
  updatedAtText?: string;
}
