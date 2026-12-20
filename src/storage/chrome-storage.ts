import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../types/export';

const EXPORT_OPTIONS_KEY = 'aica_export_options';
const DRAWER_OPEN_KEY = 'aica_drawer_open';

export async function getStoredExportOptions(): Promise<ExportOptions> {
  try {
    const res = await chrome.storage.local.get(EXPORT_OPTIONS_KEY);
    const saved = res[EXPORT_OPTIONS_KEY] as Partial<ExportOptions> | undefined;
    return { ...DEFAULT_EXPORT_OPTIONS, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_EXPORT_OPTIONS };
  }
}

export async function saveExportOptions(partial: Partial<ExportOptions>): Promise<ExportOptions> {
  const current = await getStoredExportOptions();
  const next: ExportOptions = { ...current, ...partial };
  await chrome.storage.local.set({ [EXPORT_OPTIONS_KEY]: next });
  return next;
}

export async function getDrawerOpenState(): Promise<boolean> {
  try {
    const res = await chrome.storage.local.get(DRAWER_OPEN_KEY);
    return typeof res[DRAWER_OPEN_KEY] === 'boolean' ? res[DRAWER_OPEN_KEY] : false;
  } catch {
    return false;
  }
}

export async function setDrawerOpenState(open: boolean): Promise<void> {
  try {
    await chrome.storage.local.set({ [DRAWER_OPEN_KEY]: open });
  } catch {
    // Ignore storage quota / context invalidated errors
  }
}

import { DEFAULT_BYOK_CONFIG, type ByokConfig } from '../types/handoff';

const BYOK_CONFIG_KEY = 'aica_byok_config';

export async function getByokConfig(): Promise<ByokConfig> {
  try {
    const res = await chrome.storage.local.get(BYOK_CONFIG_KEY);
    const saved = res[BYOK_CONFIG_KEY] as Partial<ByokConfig> | undefined;
    return { ...DEFAULT_BYOK_CONFIG, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_BYOK_CONFIG };
  }
}

export async function saveByokConfig(partial: Partial<ByokConfig>): Promise<ByokConfig> {
  const current = await getByokConfig();
  const next: ByokConfig = { ...current, ...partial };
  await chrome.storage.local.set({ [BYOK_CONFIG_KEY]: next });
  return next;
}
