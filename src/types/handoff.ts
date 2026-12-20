export interface HandoffCompressOptions {
  foldOlderCodeBlocks: boolean;
  stripGreetings: boolean;
  includeThinking: boolean;
  nextTaskHint: string;
}

export const DEFAULT_HANDOFF_OPTIONS: HandoffCompressOptions = {
  foldOlderCodeBlocks: true,
  stripGreetings: true,
  includeThinking: false,
  nextTaskHint: ''
};

export interface ByokConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat'
};

export interface HandoffResult {
  ok: boolean;
  text: string;
  injected?: boolean;
  copiedToClipboard?: boolean;
  error?: string;
}
