import type { ChatPlatformAdapter } from '../../types/adapter';
import type { BatchJobState, BatchOutputMode, SidebarItemDTO } from '../../types/batch';
import type { ThinkingExportMode } from '../../types/export';
import { getLatestBatchJob, saveBatchJob, saveConversation } from '../../storage/indexed-db';
import { extractCurrentConversation } from '../../adapters/extractor';
import { checkRiskSignals } from './risk-guard';
import { exportBatchResult } from '../exporters/batch-bundler';

const MIN_DELAY_MS = 1500;
const MAX_DELAY_MS = 3000;

function randomThrottleMs(): number {
  return MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS));
}

async function sleepWithAbort(ms: number, shouldStop: () => boolean): Promise<void> {
  const step = 150;
  let elapsed = 0;
  while (elapsed < ms) {
    if (shouldStop()) return;
    await new Promise((r) => setTimeout(r, Math.min(step, ms - elapsed)));
    elapsed += step;
  }
}

export class BatchQueueController {
  private state: BatchJobState | null = null;
  private running = false;
  private pauseRequested = false;
  private cancelRequested = false;

  constructor(
    private adapter: ChatPlatformAdapter,
    private onUpdate: (state: BatchJobState | null) => void,
    private onToast: (msg: string) => void
  ) {}

  getState(): BatchJobState | null {
    return this.state;
  }

  async restoreFromDb(): Promise<BatchJobState | null> {
    const rec = await getLatestBatchJob();
    if (!rec) return null;
    const loaded = rec.payload as BatchJobState;
    if (loaded.platform !== this.adapter.platform) return null;
    if (!loaded.thinkingMode) loaded.thinkingMode = 'collapsible';
    if (typeof loaded.hideUserPrompts !== 'boolean') loaded.hideUserPrompts = false;
    if (loaded.status === 'running') {
      loaded.status = 'paused';
      loaded.pauseReason = '页面刷新后已自动保存断点，可点击「恢复」继续';
    }
    this.state = loaded;
    this.onUpdate(this.state);
    return this.state;
  }

  private async persist(): Promise<void> {
    if (!this.state) return;
    this.state.updatedAt = Date.now();
    await saveBatchJob({
      jobId: this.state.jobId,
      status: this.state.status,
      updatedAt: this.state.updatedAt,
      payload: this.state
    });
    this.onUpdate({ ...this.state, items: [...this.state.items] });
  }

  async start(
    items: SidebarItemDTO[],
    outputMode: BatchOutputMode,
    thinkingMode: ThinkingExportMode = 'collapsible',
    hideUserPrompts = false
  ): Promise<void> {
    if (this.running) return;
    this.state = {
      jobId: `batch-${this.adapter.platform}-${Date.now()}`,
      platform: this.adapter.platform,
      status: 'running',
      outputMode,
      thinkingMode,
      hideUserPrompts,
      items: items.map((it) => ({
        id: it.id,
        title: it.title,
        url: it.url,
        status: 'pending'
      })),
      currentIndex: 0,
      startedAt: Date.now(),
      updatedAt: Date.now()
    };
    this.pauseRequested = false;
    this.cancelRequested = false;
    await this.persist();
    void this.runLoop();
  }

  async pause(): Promise<void> {
    this.pauseRequested = true;
    if (this.state && this.state.status === 'running') {
      this.state.status = 'paused';
      this.state.pauseReason = '用户手动暂停';
      await this.persist();
    }
  }

  async resume(): Promise<void> {
    if (!this.state || this.running) return;
    this.pauseRequested = false;
    this.cancelRequested = false;
    this.state.status = 'running';
    this.state.pauseReason = undefined;
    await this.persist();
    void this.runLoop();
  }

  async cancel(): Promise<void> {
    this.cancelRequested = true;
    if (this.state) {
      this.state.status = 'cancelled';
      await this.persist();
    }
  }

  async exportNow(
    mode?: BatchOutputMode,
    thinkingMode?: ThinkingExportMode,
    hideUserPrompts?: boolean
  ): Promise<void> {
    if (!this.state) return;
    const outputMode = mode || this.state.outputMode;
    const finalThinking = thinkingMode || this.state.thinkingMode || 'collapsible';
    const finalHideUser = typeof hideUserPrompts === 'boolean' ? hideUserPrompts : Boolean(this.state.hideUserPrompts);
    this.state.outputMode = outputMode;
    this.state.thinkingMode = finalThinking;
    this.state.hideUserPrompts = finalHideUser;
    const doneIds = this.state.items
      .filter((it) => it.status === 'done' && it.conversationId)
      .map((it) => it.conversationId as string);
    if (!doneIds.length) {
      this.onToast('暂无已采集完成的对话可导出');
      return;
    }
    const res = await exportBatchResult(this.adapter.platform, doneIds, outputMode, {
      thinkingMode: finalThinking,
      hideUserPrompts: finalHideUser
    });
    this.onToast(`批量导出完成：${res.fileName}（${res.conversationCount} 条对话）`);
  }

  private async runLoop(): Promise<void> {
    if (!this.state || this.running) return;
    this.running = true;
    try {
      for (let i = 0; i < this.state.items.length; i++) {
        if (this.cancelRequested || this.pauseRequested) break;
        const item = this.state.items[i];
        if (item.status === 'done') continue;

        const risk = checkRiskSignals(document);
        if (risk.blocked) {
          this.state.status = 'paused';
          this.state.pauseReason = risk.reason;
          await this.persist();
          this.onToast(risk.reason || '检测到风控风险，已暂停');
          return;
        }

        this.state.currentIndex = i;
        item.status = 'processing';
        await this.persist();

        try {
          await this.adapter.openConversation({ id: item.id, title: item.title, url: item.url });
          const conv = await extractCurrentConversation(this.adapter, {
            collectMedia: true,
            includeThinking: true
          });
          await saveConversation(conv);
          item.status = 'done';
          item.conversationId = conv.id;
          item.messageCount = conv.messages.length;
          item.error = undefined;
        } catch (err) {
          item.status = 'failed';
          item.error = err instanceof Error ? err.message : String(err);
        }
        await this.persist();

        // Anti-risk randomized throttle between conversations (1.5s - 3.0s)
        if (i < this.state.items.length - 1 && !this.cancelRequested && !this.pauseRequested) {
          await sleepWithAbort(randomThrottleMs(), () => this.cancelRequested || this.pauseRequested);
        }
      }

      if (this.cancelRequested) {
        this.state.status = 'cancelled';
      } else if (this.pauseRequested) {
        this.state.status = 'paused';
      } else {
        this.state.status = 'completed';
        const hasDone = this.state.items.some((x) => x.status === 'done');
        if (hasDone) await this.exportNow(this.state.outputMode);
      }
      await this.persist();
    } finally {
      this.running = false;
    }
  }
}
