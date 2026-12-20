import React, { useMemo, useState } from 'react';
import type { DomHealthReport } from '../../types/adapter';
import type { ExportFormat } from '../../types/export';
import type { OutlineItem, SelectionStats } from '../../types/messages';

export interface ShadowAppProps {
  theme: 'light' | 'dark';
  platformName: string;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  outline: OutlineItem[];
  health: DomHealthReport;
  isStreaming: boolean;
  selection: SelectionStats;
  pairLink: boolean;
  onTogglePairLink: () => void;
  onScrollTo: (id: string) => void;
  onToggleSelectionMode: () => void;
  onSelectionAction: (action: 'all' | 'none' | 'invert' | 'ai_only') => void;
  onQuickExport: (onlySelected: boolean, formatOverride?: ExportFormat) => void;
  onOpenSidePanel: () => void;
  exporting: boolean;
  toastMessage: string | null;
}

export const ShadowApp: React.FC<ShadowAppProps> = (props) => {
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState<'user' | 'all'>('user');

  const filteredOutline = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return props.outline.filter((item) => {
      if (roleFilter === 'user' && item.role !== 'user') return false;
      if (q && !item.summary.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [props.outline, keyword, roleFilter]);

  return (
    <div className="aica-root" data-theme={props.theme}>
      {props.toastMessage && <div className="aica-toast">{props.toastMessage}</div>}

      {!props.drawerOpen && (
        <button
          type="button"
          className="aica-fab"
          title="展开 AI 对话管家大纲"
          onClick={props.onToggleDrawer}
        >
          <span>AI</span>
          {props.outline.length > 0 && (
            <span className="aica-fab-badge">
              {props.outline.filter((i) => i.role === 'user').length}
            </span>
          )}
        </button>
      )}

      {props.drawerOpen && (
        <aside className="aica-drawer" aria-label="AI 对话大纲">
          <div className="aica-drawer-header">
            <div className="aica-title">
              <span>AI 对话管家</span>
              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>
                {props.platformName}
                {props.isStreaming ? ' · 生成中' : ''}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 2 }}>
              <button type="button" className="aica-icon-btn" title="打开侧边栏" onClick={props.onOpenSidePanel}>
                面板
              </button>
              <button type="button" className="aica-icon-btn" title="收起抽屉" onClick={props.onToggleDrawer}>
                收起
              </button>
            </div>
          </div>

          {props.health.status !== 'ok' && (
            <div className={`aica-health ${props.health.status === 'broken' ? 'broken' : 'warn'}`}>
              {props.health.diagnostic || '当前页面结构识别异常'}
            </div>
          )}

          <div className="aica-search-box">
            <input
              type="search"
              className="aica-input"
              placeholder="搜索提问关键词…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <div className="aica-btn-row" style={{ marginTop: 6 }}>
              <button
                type="button"
                className={`aica-sel-chip ${roleFilter === 'user' ? 'aica-btn-primary' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setRoleFilter('user')}
              >
                仅提问 ({props.outline.filter((i) => i.role === 'user').length})
              </button>
              <button
                type="button"
                className={`aica-sel-chip ${roleFilter === 'all' ? 'aica-btn-primary' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setRoleFilter('all')}
              >
                全部 ({props.outline.length})
              </button>
            </div>
          </div>

          <div className="aica-outline-list">
            {filteredOutline.length === 0 ? (
              <div className="aica-empty">
                {props.outline.length === 0
                  ? '暂无可定位消息，开始对话后会自动更新'
                  : '没有匹配的对话轮次'}
              </div>
            ) : (
              filteredOutline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="aica-outline-item"
                  onClick={() => props.onScrollTo(item.id)}
                >
                  <div className="aica-outline-meta">
                    <span>
                      #{item.turnIndex + 1} · {item.role === 'user' ? '提问' : '回答'}
                      {item.hasThinking ? ' · 含思考' : ''}
                    </span>
                    <span>
                      {item.mediaCount > 0 ? `${item.mediaCount}图 · ` : ''}
                      {item.charCount}字
                    </span>
                  </div>
                  <div className="aica-outline-summary">{item.summary}</div>
                </button>
              ))
            )}
          </div>

          <div className="aica-drawer-footer">
            <button type="button" className="aica-btn" onClick={props.onToggleSelectionMode}>
              {props.selection.active ? '退出选择模式' : '进入选择模式（部分导出）'}
            </button>
            <div className="aica-btn-row">
              <button
                type="button"
                className="aica-btn aica-btn-primary"
                style={{ flex: 1 }}
                disabled={props.exporting || props.outline.length === 0}
                onClick={() => props.onQuickExport(props.selection.active && props.selection.selectedCount > 0, 'markdown')}
              >
                {props.exporting ? '导出中…' : props.selection.active && props.selection.selectedCount > 0 ? `MD (${props.selection.selectedCount})` : '导出 MD'}
              </button>
              <button
                type="button"
                className="aica-btn"
                style={{ flex: 1, borderColor: 'var(--brand)', color: 'var(--brand)' }}
                disabled={props.exporting || props.outline.length === 0}
                onClick={() => props.onQuickExport(props.selection.active && props.selection.selectedCount > 0, 'pdf')}
              >
                {props.exporting ? '准备中…' : props.selection.active && props.selection.selectedCount > 0 ? `PDF (${props.selection.selectedCount})` : '导出 PDF'}
              </button>
            </div>
          </div>
        </aside>
      )}

      {props.selection.active && (
        <div className="aica-selbar" role="toolbar" aria-label="批量勾选操作栏">
          <button type="button" className="aica-sel-chip" onClick={() => props.onSelectionAction('all')}>
            全选
          </button>
          <button type="button" className="aica-sel-chip" onClick={() => props.onSelectionAction('none')}>
            全不选
          </button>
          <button type="button" className="aica-sel-chip" onClick={() => props.onSelectionAction('invert')}>
            反选
          </button>
          <button type="button" className="aica-sel-chip" onClick={() => props.onSelectionAction('ai_only')}>
            仅 AI
          </button>
          <button
            type="button"
            className="aica-sel-chip"
            style={props.pairLink ? { borderColor: 'var(--brand)', color: 'var(--brand)' } : undefined}
            onClick={props.onTogglePairLink}
          >
            {props.pairLink ? '成对联动:开' : '成对联动:关'}
          </button>
          <span className="aica-sel-stat">
            已选 {props.selection.selectedTurnCount} 轮 / {props.selection.selectedCount} 条 · 约{' '}
            {props.selection.charCount} 字 · {props.selection.imageCount} 图
          </span>
          <button
            type="button"
            className="aica-btn aica-btn-primary"
            style={{ flex: 'none', padding: '5px 10px' }}
            disabled={props.exporting || props.selection.selectedCount === 0}
            onClick={() => props.onQuickExport(true, 'markdown')}
          >
            {props.exporting ? '导出中…' : '导出 MD'}
          </button>
          <button
            type="button"
            className="aica-sel-chip"
            style={{ borderColor: 'var(--brand)', color: 'var(--brand)' }}
            disabled={props.exporting || props.selection.selectedCount === 0}
            onClick={() => props.onQuickExport(true, 'pdf')}
          >
            导出 PDF
          </button>
          <button type="button" className="aica-sel-chip" onClick={props.onToggleSelectionMode}>
            退出
          </button>
        </div>
      )}
    </div>
  );
};
