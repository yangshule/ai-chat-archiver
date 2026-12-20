import type { ChatPlatformAdapter } from '../types/adapter';
import type { MediaAsset, NormalizedConversation, NormalizedMessage, ParseWarning } from '../types/conversation';
import { BaseChatAdapter, stableHash } from './base';
import { DeepSeekAdapter } from './deepseek';

export async function extractCurrentConversation(
  adapter: ChatPlatformAdapter,
  options: { collectMedia: boolean; includeThinking: boolean; preserveRawSvg?: boolean; targetIds?: string[] }
): Promise<NormalizedConversation> {
  await adapter.ensureAllMessagesLoaded();
  const handles = adapter.getMessageElements(document);
  const filterSet = options.targetIds?.length ? new Set(options.targetIds) : null;
  const targets = filterSet ? handles.filter((h) => filterSet.has(h.id)) : handles;

  const messages: NormalizedMessage[] = [];
  const mediaAssets: Record<string, MediaAsset> = {};
  const warnings: ParseWarning[] = [];

  const health = adapter.checkDomHealth(document);
  if (health.status === 'degraded') {
    warnings.push({ code: 'DOM_DEGRADED', message: health.diagnostic || '使用降级选择器提取' });
  }

  for (const handle of targets) {
    if (adapter instanceof DeepSeekAdapter) {
      const res = await adapter.extractMessageWithArtifacts(handle, {
        collectMedia: options.collectMedia,
        includeThinking: options.includeThinking,
        preserveRawSvg: options.preserveRawSvg
      });
      messages.push(res.message);
      Object.assign(mediaAssets, res.assets);
      warnings.push(...res.warnings);
      adapter.drainExtractedArtifacts(handle.id);
    } else if (adapter instanceof BaseChatAdapter) {
      const res = await adapter.extractMessageWithArtifacts(handle, {
        collectMedia: options.collectMedia,
        includeThinking: options.includeThinking,
        preserveRawSvg: options.preserveRawSvg
      });
      messages.push(res.message);
      Object.assign(mediaAssets, res.assets);
      warnings.push(...res.warnings);
    } else {
      const msg = await adapter.extractMessage(handle, {
        collectMedia: options.collectMedia,
        includeThinking: options.includeThinking
      });
      messages.push(msg);
    }
  }

  const url = location.href;
  const convId =
    adapter.getConversationId(new URL(url)) ||
    `${adapter.platform}-${stableHash(url)}`;

  return {
    id: convId,
    platform: adapter.platform,
    title: adapter.getConversationTitle(document),
    url,
    capturedAt: Date.now(),
    adapterVersion: adapter.version,
    messages,
    mediaAssets,
    warnings
  };
}
