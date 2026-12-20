import type { MessageDomHandle } from '../../types/adapter';

const HOST_ATTR = 'data-aica-checkbox-host';

const checkboxSheet = new CSSStyleSheet();
checkboxSheet.replaceSync(`
:host {
  position: absolute;
  left: -34px;
  top: 6px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.cb-wrap {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
input[type="checkbox"] {
  width: 17px;
  height: 17px;
  cursor: pointer;
  accent-color: #4f46e5;
  margin: 0;
}
.to-end {
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #4f46e5;
  font-size: 9px;
  line-height: 12px;
  padding: 1px 3px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  opacity: 0.78;
}
.to-end:hover { opacity: 1; background: #eef2ff; }
:host([data-theme="dark"]) .to-end {
  background: #1f2937;
  border-color: #4b5563;
  color: #a5b4fc;
}
`);

export interface CheckboxCallbacks {
  onToggle: (id: string, index: number, shiftKey: boolean) => void;
  onSelectToEnd: (index: number) => void;
}

export class CheckboxManager {
  private hosts = new Map<string, HTMLElement>();
  private mountedAnchors = new Map<HTMLElement, string>();

  async mountBatch(
    handles: MessageDomHandle[],
    selectedIds: Set<string>,
    theme: 'light' | 'dark',
    callbacks: CheckboxCallbacks
  ): Promise<void> {
    const activeIds = new Set(handles.map((h) => h.id));
    for (const [id, host] of this.hosts.entries()) {
      if (!activeIds.has(id)) {
        host.remove();
        this.hosts.delete(id);
      }
    }

    const BATCH = 20;
    for (let i = 0; i < handles.length; i += BATCH) {
      const slice = handles.slice(i, i + BATCH);
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          for (const h of slice) {
            this.mountSingle(h, selectedIds.has(h.id), theme, callbacks);
          }
          resolve();
        });
      });
      const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
      if (sched?.yield) await sched.yield();
    }
  }

  private mountSingle(
    handle: MessageDomHandle,
    checked: boolean,
    theme: 'light' | 'dark',
    callbacks: CheckboxCallbacks
  ): void {
    const existing = this.hosts.get(handle.id);
    if (existing && existing.isConnected) {
      existing.setAttribute('data-theme', theme);
      const input = existing.shadowRoot?.querySelector('input');
      if (input) input.checked = checked;
      return;
    }

    const anchor = handle.checkboxAnchorEl;
    if (getComputedStyle(anchor).position === 'static') {
      anchor.style.position = 'relative';
      this.mountedAnchors.set(anchor, 'relative');
    }

    const host = document.createElement('span');
    host.setAttribute(HOST_ATTR, handle.id);
    host.setAttribute('data-theme', theme);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.adoptedStyleSheets = [checkboxSheet];

    const wrap = document.createElement('span');
    wrap.className = 'cb-wrap';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.title = '勾选此条消息（按住 Shift 连续勾选）';
    input.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onToggle(handle.id, handle.index, e.shiftKey);
    });

    const toEndBtn = document.createElement('button');
    toEndBtn.type = 'button';
    toEndBtn.className = 'to-end';
    toEndBtn.textContent = '↓尾';
    toEndBtn.title = '从本条选到末尾';
    toEndBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onSelectToEnd(handle.index);
    });

    wrap.append(input, toEndBtn);
    shadow.append(wrap);
    anchor.appendChild(host);
    this.hosts.set(handle.id, host);
  }

  syncSelection(selectedIds: Set<string>, theme: 'light' | 'dark'): void {
    for (const [id, host] of this.hosts.entries()) {
      host.setAttribute('data-theme', theme);
      const input = host.shadowRoot?.querySelector('input');
      if (input) input.checked = selectedIds.has(id);
    }
  }

  unmountAll(): void {
    for (const host of this.hosts.values()) {
      host.remove();
    }
    this.hosts.clear();
    for (const [anchor] of this.mountedAnchors.entries()) {
      if (anchor.isConnected && anchor.style.position === 'relative') {
        anchor.style.position = '';
      }
    }
    this.mountedAnchors.clear();
  }
}

export function highlightMessageElement(el: HTMLElement): void {
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const prevOutline = el.style.outline;
  const prevTransition = el.style.transition;
  const prevRadius = el.style.borderRadius;
  el.style.transition = 'outline-color 0.25s ease';
  el.style.borderRadius = prevRadius || '10px';
  el.style.outline = '2px solid #4f46e5';
  window.setTimeout(() => {
    el.style.outline = '2px solid rgba(79, 70, 229, 0.25)';
  }, 900);
  window.setTimeout(() => {
    el.style.outline = prevOutline;
    el.style.transition = prevTransition;
    el.style.borderRadius = prevRadius;
  }, 1600);
}
