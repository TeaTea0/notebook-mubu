import {
  ChevronRight,
  Columns2,
  Download,
  FileUp,
  ListTree,
  Network,
  PanelLeft,
  Redo2,
  Undo2,
} from 'lucide-react';
import { DIAGRAM_THEMES } from '../core/treeLayout';
import type { DiagramThemeId, OutlineNode, ViewMode } from '../core/types';

interface TopBarProps {
  docTitle: string;
  breadcrumbPath: OutlineNode[];
  sidebarOpen: boolean;
  viewMode: ViewMode;
  theme: DiagramThemeId;
  canUndo: boolean;
  canRedo: boolean;
  onToggleSidebar: () => void;
  onSelectBreadcrumb: (nodeId: string | null) => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeTheme: (theme: DiagramThemeId) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
}

const VIEW_MODES: Array<{ id: ViewMode; label: string; icon: typeof ListTree }> = [
  { id: 'outline', label: '大纲', icon: ListTree },
  { id: 'split', label: '分屏', icon: Columns2 },
  { id: 'diagram', label: '结构图', icon: Network },
];

const THEME_LIST: DiagramThemeId[] = ['fireflies-dusk', 'ocean', 'paper', 'minimal'];

export function TopBar({
  docTitle,
  breadcrumbPath,
  sidebarOpen,
  viewMode,
  theme,
  canUndo,
  canRedo,
  onToggleSidebar,
  onSelectBreadcrumb,
  onChangeViewMode,
  onChangeTheme,
  onUndo,
  onRedo,
  onOpenImport,
  onOpenExport,
}: TopBarProps) {
  const isDusk = theme === 'fireflies-dusk';
  const isPaper = theme === 'paper';

  const headerClasses = isDusk
    ? 'dusk-glass border-b text-[#f1f5f4]'
    : isPaper
      ? 'border-b border-stone-200/90 bg-[#FBF9F5]/95 text-stone-900 backdrop-blur-xs'
      : 'border-b border-stone-200/90 bg-white/95 text-stone-900 backdrop-blur-xs';

  const pillGroupClasses = isDusk
    ? 'border border-white/10 bg-[#090c18]/55'
    : 'bg-stone-100 border border-stone-200/70';

  const activePillClasses = isDusk
    ? 'bg-[#ffd966]/16 text-[#ffd966] ring-1 ring-[#ffd966]/35'
    : 'bg-white text-stone-900 shadow-2xs';

  const inactivePillClasses = isDusk
    ? 'text-[#bcc6ce] hover:text-[#f1f5f4]'
    : 'text-stone-500 hover:text-stone-900';

  return (
    <header className={`flex h-13 shrink-0 items-center justify-between gap-2 px-4 ${headerClasses}`}>
      {/* Left: Sidebar toggle + Breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
            isDusk
              ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
              : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <nav className="flex min-w-0 items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => onSelectBreadcrumb(null)}
            className={`max-w-[160px] truncate rounded px-1.5 py-1 transition ${
              breadcrumbPath.length === 0
                ? isDusk
                  ? 'font-medium text-[#f1f5f4]'
                  : 'font-medium text-stone-900'
                : isDusk
                  ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
                  : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            {docTitle || '未命名笔记'}
          </button>

          {breadcrumbPath.map((node, idx) => {
            const isLast = idx === breadcrumbPath.length - 1;
            return (
              <div key={node.id} className="flex min-w-0 items-center gap-1">
                <ChevronRight
                  className={`h-3.5 w-3.5 shrink-0 ${isDusk ? 'text-white/25' : 'text-stone-300'}`}
                />
                <button
                  type="button"
                  onClick={() => onSelectBreadcrumb(node.id)}
                  className={`max-w-[140px] truncate rounded px-1.5 py-1 transition ${
                    isLast
                      ? isDusk
                        ? 'bg-[#ffd966]/14 font-medium text-[#ffd966] ring-1 ring-[#ffd966]/30'
                        : 'bg-sky-50 font-medium text-sky-800 ring-1 ring-sky-200'
                      : isDusk
                        ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
                        : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  {node.text || '（空节点）'}
                </button>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Center: View mode + Theme switcher (applies to both Outline & Diagram) */}
      <div className="flex shrink-0 items-center gap-2">
        <div className={`flex items-center rounded-lg p-0.5 ${pillGroupClasses}`}>
          {VIEW_MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeViewMode(id)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                viewMode === id ? activePillClasses : inactivePillClasses
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className={`hidden items-center rounded-lg p-0.5 lg:flex ${pillGroupClasses}`}>
          {THEME_LIST.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTheme(id)}
              className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
                theme === id ? activePillClasses : inactivePillClasses
              }`}
            >
              {DIAGRAM_THEMES[id].name}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Undo/Redo + Import + Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="撤销（Cmd+Z）"
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-30 ${
            isDusk
              ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
              : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
          }`}
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="重做（Cmd+Shift+Z）"
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-30 ${
            isDusk
              ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#f1f5f4]'
              : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
          }`}
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <div className={`mx-1 h-4 w-px ${isDusk ? 'bg-white/12' : 'bg-stone-200'}`} />

        <button
          type="button"
          onClick={onOpenImport}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            isDusk
              ? 'border-white/12 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/40 hover:bg-[#ffd966]/10 hover:text-[#ffd966]'
              : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50'
          }`}
        >
          <FileUp className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">导入 MD</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-xs transition active:scale-[0.99] ${
            isDusk
              ? 'bg-[#ffd966] text-[#0b0f20] hover:bg-[#ffe38a]'
              : theme === 'paper'
                ? 'bg-stone-900 text-stone-50 hover:bg-stone-800'
                : theme === 'minimal'
                  ? 'bg-zinc-900 text-white hover:bg-zinc-800'
                  : 'bg-sky-700 text-white hover:bg-sky-800'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          导出
        </button>
      </div>
    </header>
  );
}
