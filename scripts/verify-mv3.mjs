import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), '.output', 'chrome-mv3');
const manifestPath = path.join(distDir, 'manifest.json');
const failures = [];

function check(cond, msg) {
  if (!cond) failures.push(msg);
  else console.log(`[PASS] ${msg}`);
}

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

check(fs.existsSync(manifestPath), 'manifest.json exists in .output/chrome-mv3');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

check(manifest.manifest_version === 3, 'manifest_version === 3');
check(manifest.version === '1.0.0', `manifest.version is ${manifest.version} (expected 1.0.0)`);
check((manifest.description || '').length > 0 && manifest.description.length <= 132, `manifest.description length ${manifest.description.length} <= 132`);
check(!manifest.browser_action, 'no MV2 browser_action');
check(!manifest.background?.scripts, 'no MV2 background.scripts');
check(Boolean(manifest.background?.service_worker), 'uses MV3 background.service_worker');
check(!manifest.action?.default_popup, 'no default_popup conflicting with sidePanel');
check(Boolean(manifest.side_panel?.default_path), 'side_panel.default_path configured');
check(!(manifest.host_permissions || []).includes('<all_urls>'), 'no <all_urls> in host_permissions');
check((manifest.permissions || []).includes('tabs'), 'tabs permission declared for Side Panel tab.url');
check((manifest.permissions || []).includes('sidePanel'), 'sidePanel permission declared');
check(!(manifest.permissions || []).includes('alarms'), 'no unused alarms permission');
check(!(manifest.permissions || []).includes('downloads'), 'no unused downloads permission');

for (const [sizeStr, rel] of Object.entries(manifest.icons || {})) {
  const expected = Number(sizeStr);
  const full = path.join(distDir, rel);
  check(fs.existsSync(full), `icon ${sizeStr} exists at ${rel}`);
  if (fs.existsSync(full)) {
    const dim = readPngSize(full);
    check(dim?.width === expected && dim?.height === expected, `icon ${rel} actual PNG size is ${expected}x${expected}`);
  }
}

// Check extension HTML files for inline scripts / handlers
for (const entry of fs.readdirSync(distDir)) {
  if (!entry.endsWith('.html')) continue;
  const html = fs.readFileSync(path.join(distDir, entry), 'utf8');
  check(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `${entry} has no inline <script>`);
  check(!/\son[a-z]+\s*=/i.test(html), `${entry} has no inline event handler`);
}

// Check all JS bundles for valid UTF-8 and zero Chromium-disallowed non-characters
function walkJsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkJsFiles(full));
    else if (entry.name.endsWith('.js')) results.push(full);
  }
  return results;
}
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
for (const jsPath of walkJsFiles(distDir)) {
  const rel = path.relative(distDir, jsPath);
  const buf = fs.readFileSync(jsPath);
  let text = '';
  try {
    text = utf8Decoder.decode(buf);
    check(true, `${rel} is valid UTF-8`);
  } catch (err) {
    check(false, `${rel} invalid UTF-8: ${err.message}`);
    continue;
  }
  let disallowed = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x0000 || c === 0xfffe || c === 0xffff || (c >= 0xfdd0 && c <= 0xfdef)) {
      disallowed++;
    }
  }
  check(disallowed === 0, `${rel} has zero Chromium-disallowed chars (found ${disallowed})`);
}

// Source hygiene: no .then() chains, no openPanelOnActionIconClick, no eval/new Function
function walkSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) results.push(full);
  }
  return results;
}
const srcFiles = [
  ...walkSourceFiles(path.resolve(process.cwd(), 'src')),
  ...walkSourceFiles(path.resolve(process.cwd(), 'entrypoints'))
];
const thenHits = [];
const badApiHits = [];
for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (/\.then\s*\(/.test(content)) thenHits.push(path.relative(process.cwd(), file));
  if (/openPanelOnActionIconClick|\beval\s*\(|new\s+Function\s*\(/.test(content)) {
    badApiHits.push(path.relative(process.cwd(), file));
  }
}
check(thenHits.length === 0, `no .then() chains in source (${thenHits.join(', ') || 'clean'})`);
check(badApiHits.length === 0, `no eval/new Function/openPanelOnActionIconClick (${badApiHits.join(', ') || 'clean'})`);

if (failures.length > 0) {
  console.error('\nMV3 Verification FAILED:');
  failures.forEach((f) => console.error(`  [FAIL] ${f}`));
  process.exit(1);
}
console.log('\nAll MV3 compliance checks PASSED!');
