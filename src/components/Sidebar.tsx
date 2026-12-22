import { Cloud, CloudOff, FileText, FileUp, Network, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { countOutlineNodes } from '../core/markdown';
import type { NoteDocument, OutlineNode } from '../core/types';
import type { SyncUiStatus } from '../store/useGitHubSync';

interface SidebarProps {
  docs: NoteDocument[];
  activeDocId: string;
  syncStatus: SyncUiStatus;
  syncRepoLabel?: string;
  isMobileDrawer?: boolean;
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onDeleteDoc: (id: string) => void;
  onOpenImport: () => void;
  onOpenSync: () => void;
  onCloseMobile?: () => void;
}

function nodeMatchesQuery(nodes: OutlineNode[], query: string): boolean {
  for (const n of nodes) {
    if (n.text.toLowerCase().includes(query)) return true;
    if (nodeMatchesQuery(n.children, query)) return true;
  }
  return false;
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${m}-${d} ${h}:${min}`;
}

export function Sidebar({
  docs,
  activeDocId,
  syncStatus,
  syncRepoLabel,
  isMobileDrawer = false,
  onSelectDoc,
  onCreateDoc,
  onDeleteDoc,
  onOpenImport,
  onOpenSync,
  onCloseMobile,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (doc) => doc.title.toLowerCase().includes(q) || nodeMatchesQuery(doc.nodes, q),
    );
  }, [docs, query]);

  const isSyncedOrConnected = syncStatus !== 'unconfigured';

  return (
    /* Solid opaque neutral sidebar -- intentionally isolated from workspace themes */
    <aside className="relative z-20 flex h-full w-64 shrink-0 flex-col border-r border-zinc-800 bg-[#14161b] text-zinc-200 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700">
            <Network className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-zinc-100">Mubu Note</div>
            <div className="text-[11px] text-zinc-500">大纲笔记目录</div>
          </div>
        </div>
        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary actions */}
      <div className="grid grid-cols-2 gap-2 px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onCreateDoc();
            onCloseMobile?.();
          }}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-2.5 py-2 text-xs font-semibold text-zinc-900 transition hover:bg-white active:scale-[0.99]"
        >
          <Plus className="h-3.5 w-3.5" />
          新建笔记
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseMobile?.();
            onOpenImport();
          }}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 hover:text-white"
        >
          <FileUp className="h-3.5 w-3.5" />
          导入 MD
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pb-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标题或节点内容..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900/90 py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Document list */}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <div className="px-2 py-1.5 text-[11px] font-medium tracking-wide text-zinc-500">
          全部笔记（{filteredDocs.length}）
        </div>
        <div className="space-y-1">
          {filteredDocs.map((doc) => {
            const isActive = doc.id === activeDocId;
            const isConfirming = confirmDeleteId === doc.id;
            return (
              <div
                key={doc.id}
                onClick={() => {
                  setConfirmDeleteId(null);
                  onSelectDoc(doc.id);
                  onCloseMobile?.();
                }}
                className={`group relative flex cursor-pointer items-start justify-between rounded-lg px-2.5 py-2 transition ${
                  isActive
                    ? 'border border-zinc-700/90 bg-zinc-800/90 text-white'
                    : 'border border-transparent text-zinc-400 hover:bg-zinc-800/45 hover:text-zinc-200'
                }`}
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="flex items-center gap-1.5">
                    <FileText
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-zinc-100' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate text-[13px] font-medium">
                      {doc.title || '未命名笔记'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 pl-5 text-[11px] text-zinc-500">
                    <span>{countOutlineNodes(doc.nodes)} 个节点</span>
                    <span>·</span>
                    <span>{formatShortTime(doc.updatedAt)}</span>
                  </div>
                </div>

                {isConfirming ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteId(null);
                      onDeleteDoc(doc.id);
                    }}
                    className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
                  >
                    确认删
                  </button>
                ) : (
                  <button
                    type="button"
                    title="删除笔记"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteId(doc.id);
                    }}
                    className="shrink-0 rounded p-1 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:bg-zinc-700 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {filteredDocs.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              没有匹配的笔记
            </div>
          )}
        </div>
      </div>

      {/* Footer: clickable GitHub Sync entry */}
      <button
        type="button"
        onClick={() => {
          onCloseMobile?.();
          onOpenSync();
        }}
        className="flex items-center justify-between border-t border-zinc-800 px-4 py-2.5 text-left text-[11px] text-zinc-400 transition hover:bg-zinc-800/70 hover:text-zinc-100"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {isSyncedOrConnected ? (
            <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <CloudOff className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          )}
          <span className="truncate">
            {isSyncedOrConnected && syncRepoLabel
              ? syncRepoLabel
              : '配置 GitHub 私有仓库同步'}
          </span>
        </span>
        <span className="shrink-0 text-zinc-500">设置</span>
      </button>
    </aside>
  );
}
