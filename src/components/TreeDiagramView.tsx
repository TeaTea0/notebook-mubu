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
const MIN_SCALE = 0.3;
const MAX_SCALE = 2.5;

function clampScale(val: number): number {
  return Number(Math.max(MIN_SCALE, Math.min(MAX_SCALE, val)).toFixed(2));
}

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
  const [toast, setToast] = useState<string | null>(null);

  const scaleRef = useRef(scale);
  const offsetRef = useRef(offset);
  scaleRef.current = scale;
  offsetRef.current = offset;

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const pinchStartRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    ox: number;
    oy: number;
  } | null>(null);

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

    const pad = 28;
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

  // Zoom anchored to viewport center (or a given focal point inside container)
  const zoomAroundPoint = useCallback((nextRawScale: number, cx?: number, cy?: number) => {
    const el = containerRef.current;
    const rect = el?.getBoundingClientRect();
    const focalX = cx ?? (rect ? rect.width / 2 : 0);
    const focalY = cy ?? (rect ? rect.height / 2 : 0);

    const prevScale = scaleRef.current;
    const nextScale = clampScale(nextRawScale);
    if (nextScale === prevScale) return;

    const ratio = nextScale / prevScale;
    const prevOffset = offsetRef.current;
    const nextX = focalX - (focalX - prevOffset.x) * ratio;
    const nextY = focalY - (focalY - prevOffset.y) * ratio;

    setScale(nextScale);
    setOffset({ x: Math.round(nextX), y: Math.round(nextY) });
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const delta = e.deltaY > 0 ? -0.12 : 0.12;
      zoomAroundPoint(scaleRef.current + delta, e.clientX - rect.left, e.clientY - rect.top);
    } else {
      setOffset((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const startSinglePanFrom = (pt: { x: number; y: number }) => {
    setPanning(true);
    pinchStartRef.current = null;
    panStartRef.current = {
      x: pt.x,
      y: pt.y,
      ox: offsetRef.current.x,
      oy: offsetRef.current.y,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic touch/pointer events
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pointers = Array.from(activePointersRef.current.values());
    if (pointers.length === 1) {
      startSinglePanFrom(pointers[0]);
    } else if (pointers.length === 2) {
      const rect = e.currentTarget.getBoundingClientRect();
      const [p1, p2] = pointers;
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      pinchStartRef.current = {
        dist,
        scale: scaleRef.current,
        midX,
        midY,
        ox: offsetRef.current.x,
        oy: offsetRef.current.y,
      };
      setPanning(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pointers = Array.from(activePointersRef.current.values());
    if (pointers.length === 1 && panning) {
      const pt = pointers[0];
      setOffset({
        x: panStartRef.current.ox + (pt.x - panStartRef.current.x),
        y: panStartRef.current.oy + (pt.y - panStartRef.current.y),
      });
    } else if (pointers.length >= 2 && pinchStartRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const [p1, p2] = pointers;
      const newDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const newMidX = (p1.x + p2.x) / 2 - rect.left;
      const newMidY = (p1.y + p2.y) / 2 - rect.top;

      const start = pinchStartRef.current;
      const nextScale = clampScale(start.scale * (newDist / start.dist));
      const ratio = nextScale / start.scale;
      const nextX = newMidX - (start.midX - start.ox) * ratio;
      const nextY = newMidY - (start.midY - start.oy) * ratio;

      setScale(nextScale);
      setOffset({ x: Math.round(nextX), y: Math.round(nextY) });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.delete(e.pointerId);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const remaining = Array.from(activePointersRef.current.values());
    if (remaining.length === 1) {
      startSinglePanFrom(remaining[0]);
    } else if (remaining.length === 0) {
      setPanning(false);
      pinchStartRef.current = null;
    }
  };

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
      <div className={`z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4 ${toolbarClasses}`}>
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
          {/* Zoom controls (center-anchored) */}
          <div
            className={`flex items-center rounded-lg border ${
              isDusk ? 'border-white/12 bg-[#090c18]/55' : 'border-stone-200 bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => zoomAroundPoint(scaleRef.current - 0.15)}
              title="缩小"
              className={`px-2 py-1 ${
                isDusk
                  ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
                  : 'text-stone-500 hover:bg-stone-50 hover:text-stone-900'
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
              onClick={() => zoomAroundPoint(scaleRef.current + 0.15)}
              title="放大"
              className={`px-2 py-1 ${
                isDusk
                  ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
                  : 'text-stone-500 hover:bg-stone-50 hover:text-stone-900'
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

      {/* Interactive SVG viewport -- Pointer Events support iPhone touch pan & two-finger pinch zoom */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          backgroundColor: isDusk ? 'rgba(6, 7, 18, 0.14)' : themeBg,
          touchAction: 'none',
        }}
        className={`relative flex-1 touch-none overflow-hidden transition-colors duration-200 ${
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
