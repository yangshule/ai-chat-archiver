import type { ChatPlatformAdapter } from '../types/adapter';
import { DeepSeekAdapter } from './deepseek';
import { KimiAdapter } from './kimi';
import { DoubaoAdapter } from './doubao';
import { QwenStubAdapter } from './stubs/qwen';
import { YuanbaoStubAdapter } from './stubs/yuanbao';
import { ChatGptStubAdapter } from './stubs/chatgpt';

const ADAPTERS: ChatPlatformAdapter[] = [
  new DeepSeekAdapter(),
  new KimiAdapter(),
  new DoubaoAdapter(),
  new QwenStubAdapter(),
  new YuanbaoStubAdapter(),
  new ChatGptStubAdapter()
];

export const ACTIVE_HOST_PREFIXES = [
  'https://chat.deepseek.com',
  'https://kimi.moonshot.cn',
  'https://www.kimi.com',
  'https://www.doubao.com'
];

export function resolveAdapter(urlStr: string): ChatPlatformAdapter | null {
  try {
    const url = new URL(urlStr);
    return ADAPTERS.find((adapter) => adapter.match(url)) ?? null;
  } catch {
    return null;
  }
}

export function isSupportedUrl(urlStr: string): boolean {
  return ACTIVE_HOST_PREFIXES.some((prefix) => urlStr.startsWith(prefix));
}

export function getRegisteredAdapters(): ChatPlatformAdapter[] {
  return [...ADAPTERS];
}
