export type EntitlementFeature =
  | 'outline_nav'
  | 'partial_export'
  | 'markdown_export'
  | 'docx_export'
  | 'pdf_export'
  | 'long_image_no_watermark'
  | 'batch_export'
  | 'handoff_byok';

export interface EntitlementState {
  tier: 'free' | 'pro';
  devUnlockAll: boolean;
  licenseKey?: string;
}

const DEFAULT_STATE: EntitlementState = {
  tier: 'free',
  // 开发期与 MVP 阶段默认全开，后续可接入本地离线激活码校验
  devUnlockAll: true
};

export function canUseFeature(_feature: EntitlementFeature, state: EntitlementState = DEFAULT_STATE): boolean {
  if (state.devUnlockAll || state.tier === 'pro') return true;
  return _feature === 'outline_nav' || _feature === 'partial_export' || _feature === 'markdown_export';
}

export async function verifyOfflineLicense(key: string): Promise<boolean> {
  // 预留离线激活码格式校验接口（Phase 4 / 商业化阶段完善）
  return /^AICA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key.trim().toUpperCase());
}
