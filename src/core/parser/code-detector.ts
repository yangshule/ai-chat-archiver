const LANG_ALIAS: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  'c++': 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  text: 'plaintext',
  txt: 'plaintext',
  plain: 'plaintext'
};

const TOOLBAR_TEXT_RE = /^(复制|下载|运行|预览|展开|收起|已复制|copy|copied|download|run|preview|wrap|unwrap|collapse|expand)$/i;

export function normalizeLanguage(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = raw.trim().toLowerCase().replace(/^language-/, '').replace(/^lang-/, '');
  if (!cleaned || cleaned.length > 24 || /\s/.test(cleaned)) return '';
  if (TOOLBAR_TEXT_RE.test(cleaned)) return '';
  return LANG_ALIAS[cleaned] || cleaned;
}

export function detectCodeLanguage(preEl: Element): string {
  const preCached = preEl.getAttribute('data-aica-lang');
  if (preCached) return normalizeLanguage(preCached);

  const codeEl = preEl.querySelector('code');
  const classCandidates = [codeEl?.className, preEl.className].filter(Boolean).join(' ');
  const langMatch = classCandidates.match(/\b(?:language|lang)-([a-zA-Z0-9_+#.-]+)/);
  if (langMatch?.[1]) return normalizeLanguage(langMatch[1]);

  const dataLang = codeEl?.getAttribute('data-lang') || preEl.getAttribute('data-lang');
  if (dataLang) return normalizeLanguage(dataLang);

  const blockWrapper = preEl.closest('.md-code-block, [class*="code-block"], [class*="codeBlock"], figure');
  if (blockWrapper) {
    const infoEl = blockWrapper.querySelector(
      '.md-code-block-infostring, [class*="infostring"], [class*="code-lang"], [class*="lang-label"]'
    );
    const infoText = infoEl?.textContent?.trim();
    if (infoText && infoText.length <= 24) {
      const normalized = normalizeLanguage(infoText);
      if (normalized) return normalized;
    }
    const banner = blockWrapper.querySelector(
      '.md-code-block-banner, .md-code-block-banner-wrap, [class*="code-block-banner"], [class*="code-header"]'
    );
    if (banner) {
      const firstToken = (banner.textContent || '').trim().split(/\s+/)[0];
      const normalized = normalizeLanguage(firstToken);
      if (normalized) return normalized;
    }
  }
  return '';
}

export function cleanCodeBlockChrome(cloneRoot: HTMLElement): void {
  // 1. Pre-tag every <pre> with its detected language before stripping headers/banners
  cloneRoot.querySelectorAll('pre').forEach((pre) => {
    const lang = detectCodeLanguage(pre);
    if (lang) pre.setAttribute('data-aica-lang', lang);
  });

  // 2. Remove known DeepSeek and common Markdown code block header/toolbar wrappers
  const chromeSelectors = [
    '.md-code-block-banner-wrap',
    '.md-code-block-banner',
    '.md-code-block-action',
    '.md-code-block-infostring',
    '[class*="code-block-banner"]',
    '[class*="code-block-header"]',
    '[class*="code-block-action"]',
    '[class*="code-header"]',
    '[class*="codeHeader"]',
    '[class*="copy-btn"]',
    '[class*="download-btn"]',
    'button'
  ].join(', ');
  cloneRoot.querySelectorAll(chromeSelectors).forEach((el) => {
    if (!el.querySelector('pre, code')) el.remove();
  });

  // 3. Remove div/span role="button" controls whose text is purely action chrome (复制 / 下载 / Copy / Download)
  cloneRoot.querySelectorAll('[role="button"]').forEach((el) => {
    if (el.querySelector('pre, code, img, table')) return;
    const text = (el.textContent || '').replace(/\s+/g, '').trim();
    if (!text || TOOLBAR_TEXT_RE.test(text) || /^(复制|下载)(代码|文件)?$/i.test(text)) {
      el.remove();
    }
  });

  // 4. Heuristic: strip compact header sibling right before <pre> when hashed classes hide the banner
  cloneRoot.querySelectorAll('pre').forEach((pre) => {
    const prev = pre.previousElementSibling;
    if (!prev || prev.querySelector('pre, code, img, table')) return;
    const text = (prev.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length > 0 && text.length <= 40 && /(复制|下载|copy|download)/i.test(text)) {
      if (!pre.getAttribute('data-aica-lang')) {
        const firstWord = text.split(/\s+/)[0];
        const lang = normalizeLanguage(firstWord);
        if (lang) pre.setAttribute('data-aica-lang', lang);
      }
      prev.remove();
    }
  });
}

export function extractCodeText(preEl: Element): string {
  const codeEl = preEl.querySelector('code');
  const target = codeEl ?? preEl;
  const raw = target.textContent ?? '';
  return raw.replace(/\r\n/g, '\n').replace(/\n$/, '');
}
