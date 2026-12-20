export interface RiskCheckResult {
  blocked: boolean;
  reason?: string;
}

const CAPTCHA_SELECTORS = [
  'iframe[src*="captcha"]',
  'iframe[src*="recaptcha"]',
  'iframe[src*="turnstile"]',
  '[class*="captcha-modal"]',
  '[class*="verify-wrap"]',
  '#secsdk-captcha-drag-wrapper',
  '.geetest_holder'
].join(', ');

const LOGIN_TEXT_RE = /(请先登录|登录已过期|重新登录|扫码登录|安全验证|拖动滑块|完成人机验证|操作过于频繁|请求过于频繁|too many requests)/i;

export function checkRiskSignals(doc: Document): RiskCheckResult {
  const captchaEl = doc.querySelector<HTMLElement>(CAPTCHA_SELECTORS);
  if (captchaEl && captchaEl.offsetParent !== null) {
    return { blocked: true, reason: '检测到人机验证码弹窗，已自动暂停队列，请人工完成后点击「恢复」' };
  }

  const modals = Array.from(doc.querySelectorAll<HTMLElement>('[role="dialog"], [class*="modal"], [class*="popup"]'));
  for (const modal of modals) {
    const rect = modal.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 80) continue;
    const text = (modal.textContent || '').slice(0, 200);
    if (LOGIN_TEXT_RE.test(text)) {
      return { blocked: true, reason: `检测到风控或登录提示（${text.match(LOGIN_TEXT_RE)?.[0]}），已自动暂停` };
    }
  }

  return { blocked: false };
}
