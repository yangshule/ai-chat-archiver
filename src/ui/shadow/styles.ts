// Shadow DOM isolated CSS using explicit px units and light/dark tokens
export const SHADOW_STYLES = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.5;
  color-scheme: light;
}
:host([data-theme="dark"]) {
  color-scheme: dark;
}
.aica-root {
  --bg: #ffffff;
  --bg-muted: #f3f4f6;
  --bg-hover: #eef2ff;
  --border: #e5e7eb;
  --text: #111827;
  --text-muted: #6b7280;
  --brand: #4f46e5;
  --brand-hover: #4338ca;
  --brand-soft: rgba(79, 70, 229, 0.12);
  --danger: #dc2626;
  --ok: #059669;
  --warn: #d97706;
  --shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
  color: var(--text);
  font-size: 13px;
}
:host([data-theme="dark"]) .aica-root {
  --bg: #1e2028;
  --bg-muted: #2a2d38;
  --bg-hover: rgba(99, 102, 241, 0.22);
  --border: #374151;
  --text: #f3f4f6;
  --text-muted: #9ca3af;
  --brand: #6366f1;
  --brand-hover: #818cf8;
  --brand-soft: rgba(99, 102, 241, 0.22);
  --shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}
* { box-sizing: border-box; }
.aica-fab {
  position: fixed;
  right: 18px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2147483600;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--brand);
  box-shadow: var(--shadow);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  transition: transform 0.15s ease, background 0.15s ease;
}
.aica-fab:hover {
  transform: translateY(-50%) scale(1.06);
  background: var(--bg-hover);
}
.aica-fab-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 9px;
  background: var(--brand);
  color: #fff;
  font-size: 10px;
  line-height: 18px;
  text-align: center;
}
`;

export const SHADOW_DRAWER_STYLES = `
.aica-drawer {
  position: fixed;
  right: 12px;
  top: 64px;
  bottom: 72px;
  width: 300px;
  z-index: 2147483601;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.aica-drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
}
.aica-title {
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
}
.aica-icon-btn {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  border-radius: 6px;
  padding: 4px 7px;
  cursor: pointer;
  font-size: 12px;
}
.aica-icon-btn:hover { background: var(--bg-muted); color: var(--text); }
.aica-search-box {
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--border);
}
.aica-input {
  width: 100%;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-muted);
  color: var(--text);
  font-size: 12px;
  outline: none;
}
.aica-input:focus { border-color: var(--brand); }
.aica-outline-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aica-outline-item {
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text);
  border-radius: 8px;
  padding: 7px 9px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aica-outline-item:hover { background: var(--bg-hover); }
.aica-outline-meta {
  font-size: 11px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.aica-outline-summary {
  font-size: 12px;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
`;

export const SHADOW_BAR_STYLES = `
.aica-drawer-footer {
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aica-btn-row { display: flex; gap: 6px; }
.aica-btn {
  flex: 1;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-muted);
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.aica-btn:hover { background: var(--bg-hover); }
.aica-btn-primary {
  background: var(--brand);
  border-color: var(--brand);
  color: #fff;
}
.aica-btn-primary:hover { background: var(--brand-hover); }
.aica-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.aica-health {
  font-size: 11px;
  padding: 6px 10px;
  margin: 8px 12px 0;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-muted);
  color: var(--text-muted);
}
.aica-health.warn { border-color: var(--warn); color: var(--warn); }
.aica-health.broken { border-color: var(--danger); color: var(--danger); }
.aica-selbar {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 2147483602;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  padding: 8px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  max-width: min(92vw, 760px);
}
.aica-sel-chip {
  padding: 4px 8px;
  font-size: 11px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-muted);
  color: var(--text);
  cursor: pointer;
}
.aica-sel-chip:hover { background: var(--bg-hover); }
.aica-sel-stat {
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  margin: 0 4px;
}
.aica-toast {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483605;
  padding: 8px 16px;
  border-radius: 10px;
  background: var(--text);
  color: var(--bg);
  font-size: 12px;
  font-weight: 600;
  box-shadow: var(--shadow);
}
.aica-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}
`;
