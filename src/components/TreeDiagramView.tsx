import { Check, Copy, ImageDown, Maximize2, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { copyToClipboard, exportSvgToPng, sanitizeFilename } from '../core/exportUtils';
import {
  DIAGRAM_THEMES,
  exportDiagramToMermaid,
  layoutTreeDiagram,
  renderDiagramSvg,
} from '../core/treeLayout';
import type { DiagramThemeId, OutlineNode } from '../core/types';

interface TreeDiagramViewProps {
  rootTitle: string;
  nodes: OutlineNode[];
  isFocusedScope: boolean;
  theme: DiagramThemeId;
  onChangeTheme: (theme: DiagramThemeId) => void;
}

const THEME_LIST: DiagramThemeId[] = ['fireflies-dusk', 'ocean', 'paper', 'minimal'];

export function TreeDiagramView({
  rootTitle,
  nodes,
  isFocusedScope,
  theme,
  onChangeTheme,
}: TreeDiagramViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [respectCollapsed, setRespectCollapsed] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 24, y: 24 });
  const [panning, setPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const [toast, setToast] = useState<string | null>(null);

  const isDusk = theme === 'fireflies-dusk';
  const isPaper = theme === 'paper';

  const layout = useMemo(
    () => layoutTreeDiagram(rootTitle, nodes, { respectCollapsed }),
    [rootTitle, nodes, respectCollapsed],
  );

  const canvasSvgMarkup = useMemo(
    () => renderDiagramSvg(layout, theme, { transparentBg: isDusk }),
    [layout, theme, isDusk],
  );

  const exportSvgMarkup = useMemo(
    () => renderDiagramSvg(layout, theme, { transparentBg: false }),
    [layout, theme],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 1800);
  }, []);

  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pad = 32;
    const scaleX = (rect.width - pad * 2) / layout.width;
    const scaleY = (rect.height - pad * 2) / layout.height;
    const nextScale = Math.max(0.35, Math.min(1.05, Math.min(scaleX, scaleY)));
    const nextX = Math.max(16, (rect.width - layout.width * nextScale) / 2);
    const nextY = Math.max(16, (rect.height - layout.height * nextScale) / 2);

    setScale(Number(nextScale.toFixed(2)));
    setOffset({ x: Math.round(nextX), y: Math.round(nextY) });
  }, [layout.width, layout.height]);

  useEffect(() => {
    fitToView();
  }, [rootTitle, isFocusedScope, fitToView]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      setScale((prev) => Number(Math.max(0.3, Math.min(2.2, prev + delta)).toFixed(2)));
    } else {
      setOffset((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!panning) return;
    setOffset({
      x: panStartRef.current.ox + (e.clientX - panStartRef.current.x),
      y: panStartRef.current.oy + (e.clientY - panStartRef.current.y),
    });
  };

  const handleMouseUp = () => setPanning(false);

  const handleQuickPng = async () => {
    try {
      await exportSvgToPng(
        exportSvgMarkup,
        layout.width,
        layout.height,
        2,
        `${sanitizeFilename(rootTitle)}-结构图.png`,
      );
      showToast('已导出 2x 高清 PNG');
    } catch {
      showToast('导出失败，请重试');
    }
  };

  const handleQuickMermaid = async () => {
    const code = exportDiagramToMermaid(rootTitle, nodes, 'flowchart');
    const ok = await copyToClipboard(`\`\`\`mermaid\n${code}\`\`\``);
    showToast(ok ? '已复制 Mermaid 代码块' : '复制失败');
  };

  const themeBg = DIAGRAM_THEMES[theme].bg;
  const toolbarClasses = isDusk
    ? 'dusk-glass border-b text-[#f1f5f4]'
    : isPaper
      ? 'border-b border-stone-200/80 bg-[#FBF9F5]/95 text-stone-800'
      : 'border-b border-stone-200/80 bg-white/95 text-stone-800';

  const btnClasses = isDusk
    ? 'border-white/12 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/40 hover:bg-[#ffd966]/12 hover:text-[#ffd966]'
    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50';

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* Top diagram toolbar */}
      <div className={`z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2 ${toolbarClasses}`}>
        <div className="flex items-center gap-2">
          {/* Show theme selector here only on narrow screens where TopBar hides it */}
          <div
            className={`flex items-center rounded-lg p-0.5 lg:hidden ${
              isDusk ? 'border border-white/10 bg-[#090c18]/55' : 'bg-stone-100'
            }`}
          >
            {THEME_LIST.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTheme(id)}
                className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                  theme === id
                    ? isDusk
                      ? 'bg-[#ffd966]/16 text-[#ffd966]'
                      : 'bg-white text-stone-900 shadow-2xs'
                    : isDusk
                      ? 'text-[#bcc6ce]'
                      : 'text-stone-500'
                }`}
              >
                {DIAGRAM_THEMES[id].name}
              </button>
            ))}
          </div>

          <label
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs ${
              isDusk
                ? 'text-[#bcc6ce] hover:bg-white/6'
                : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <input
              type="checkbox"
              checked={respectCollapsed}
              onChange={(e) => setRespectCollapsed(e.target.checked)}
              className={`h-3.5 w-3.5 rounded ${isDusk ? 'accent-[#ffd966]' : 'accent-sky-600'}`}
            />
            跟随折叠
          </label>

          {isFocusedScope && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                isDusk
                  ? 'bg-[#ffd966]/14 text-[#ffd966] ring-1 ring-[#ffd966]/30'
                  : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
              }`}
            >
              聚焦子树
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Zoom controls */}
          <div
            className={`flex items-center rounded-lg border ${
              isDusk ? 'border-white/12 bg-[#090c18]/55' : 'border-stone-200 bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => setScale((s) => Number(Math.max(0.3, s - 0.15).toFixed(2)))}
              title="缩小"
              className={`px-2 py-1 ${
                isDusk ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]' : 'text-stone-500 hover:bg-stone-50 hover:text-stone-900'
              }`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span
              className={`min-w-[44px] text-center text-[11px] font-medium ${
                isDusk ? 'text-[#f1f5f4]' : 'text-stone-700'
              }`}
            >
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Number(Math.min(2.2, s + 0.15).toFixed(2)))}
              title="放大"
              className={`px-2 py-1 ${
                isDusk ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]' : 'text-stone-500 hover:bg-stone-50 hover:text-stone-900'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={fitToView}
            title="居中适配画布"
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${btnClasses}`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleQuickPng}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${btnClasses}`}
          >
            <ImageDown className={`h-3.5 w-3.5 ${isDusk ? 'text-[#ffd966]' : 'text-sky-600'}`} />
            存 PNG
          </button>

          <button
            type="button"
            onClick={handleQuickMermaid}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${btnClasses}`}
          >
            <Copy className="h-3.5 w-3.5 opacity-75" />
            Mermaid
          </button>
        </div>
      </div>

      {/* Interactive SVG viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{ backgroundColor: isDusk ? 'rgba(6, 7, 18, 0.14)' : themeBg }}
        className={`relative flex-1 overflow-hidden transition-colors duration-200 ${
          panning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {!isDusk && (
          <div
            className="pointer-events-none absolute inset-0 opacity-45"
            style={{
              backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.32) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />
        )}

        <div
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transformOrigin: '0 0',
          }}
          className="inline-block select-none"
          dangerouslySetInnerHTML={{ __html: canvasSvgMarkup }}
        />

        {toast && (
          <div className="dusk-glass-strong pointer-events-none absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#ffd966]/35 px-3.5 py-1.5 text-xs font-medium text-[#f1f5f4]">
            <Check className="h-3.5 w-3.5 text-[#ffd966]" />
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
