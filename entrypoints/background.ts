import type { MediaFetchResponse, RuntimeMessage } from '../src/types/messages';
import { savePrintJob } from '../src/storage/indexed-db';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function handleMediaFetch(url: string): Promise<MediaFetchResponse> {
  const attempts: RequestInit[] = [
    { credentials: 'include' },
    { credentials: 'omit' }
  ];
  let lastError = 'Unknown fetch error';
  for (const init of attempts) {
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const buf = await res.arrayBuffer();
      if (!buf.byteLength) {
        lastError = 'Empty response body';
        continue;
      }
      const mimeType = res.headers.get('content-type')?.split(';')[0] || 'image/png';
      return { ok: true, mimeType, base64: arrayBufferToBase64(buf) };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastError };
}

export default defineBackground(() => {
  // Open Side Panel directly when clicking the toolbar action icon (no default_popup in manifest)
  chrome.runtime.onInstalled.addListener(async () => {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (err) {
      console.error('setPanelBehavior failed:', err);
    }
  });

  // Also ensure behavior is registered when SW wakes up
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
    if (message.type === 'FETCH_MEDIA_VIA_SW') {
      (async () => {
        const result = await handleMediaFetch(message.url);
        sendResponse(result);
      })();
      return true;
    }

    if (message.type === 'OPEN_PRINT_PREVIEW') {
      (async () => {
        try {
          await savePrintJob(message.job);
          const url = chrome.runtime.getURL(`print-preview.html?jobId=${encodeURIComponent(message.job.jobId)}`);
          await chrome.tabs.create({ url });
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    if (message.type === 'OPEN_SIDE_PANEL') {
      (async () => {
        try {
          const windowId = sender.tab?.windowId;
          if (windowId !== undefined) {
            await chrome.sidePanel.open({ windowId });
          }
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    return false;
  });
});
