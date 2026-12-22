import { FileText, FileUp, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { countOutlineNodes } from '../core/markdown';
import type { DiagramThemeId, NoteDocument, OutlineNode } from '../core/types';

interface MobileDocsListProps {
  docs: NoteDocument[];
  activeDocId: string;
  theme: DiagramThemeId;
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onDeleteDoc: (id: string) => void;
  onOpenImport: () => void;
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

export function MobileDocsList({
  docs,
  activeDocId,
  theme,
  onSelectDoc,
  onCreateDoc,
  onDeleteDoc,
  onOpenImport,
}: MobileDocsListProps) {
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const isDusk = theme === 'fireflies-dusk';
  const isPaper = theme === 'paper';

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (doc) => doc.title.toLowerCase().includes(q) || nodeMatchesQuery(doc.nodes, q),
    );
  }, [docs, query]);

  const containerClass = isDusk
    ? 'bg-[#060712]/16 text-[#f1f5f4]'
    : isPaper
      ? 'bg-[#FBF9F5] text-stone-900'
      : 'bg-white text-slate-900';

  return (
    <div className={`flex h-full flex-col overflow-y-auto px-4 pt-4 pb-24 ${containerClass}`}>
      <div className="mx-auto w-full max-w-lg space-y-4">
        {/* Header + actions */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight">全部大纲</h1>
            <p className={`mt-0.5 text-xs ${isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'}`}>
              共 {docs.length} 篇笔记 · 点击打开编辑或看结构图
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenImport}
              className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                isDusk
                  ? 'border-white/14 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/40 hover:text-[#ffd966]'
                  : 'border-stone-200 bg-white text-stone-700'
              }`}
            >
              <FileUp className="h-3.5 w-3.5" />
              导入
            </button>
            <button
              type="button"
              onClick={onCreateDoc}
              className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                isDusk
                  ? 'bg-[#ffd966] text-[#0b0f20] hover:bg-[#ffe38a]'
                  : 'bg-stone-900 text-white'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              新建
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search
            className={`pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 ${
              isDusk ? 'text-[#7c8994]' : 'text-stone-400'
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索笔记标题或大纲内容..."
            className={`w-full rounded-xl border py-2.5 pr-3 pl-9 text-sm focus:outline-none ${
              isDusk
                ? 'border-white/12 bg-[#0b1019]/70 text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/45'
                : 'border-stone-200 bg-white text-stone-900 placeholder:text-stone-400 focus:border-sky-500'
            }`}
          />
        </div>

        {/* Notes list */}
        <div className="space-y-2.5">
          {filteredDocs.map((doc) => {
            const isActive = doc.id === activeDocId;
            const isConfirming = confirmDeleteId === doc.id;
            const previewLine = doc.nodes.find((n) => n.text.trim())?.text ?? '';

            return (
              <div
                key={doc.id}
                onClick={() => {
                  setConfirmDeleteId(null);
                  onSelectDoc(doc.id);
                }}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 transition active:scale-[0.99] ${
                  isDusk
                    ? isActive
                      ? 'dusk-glass-accent border text-[#f1f5f4]'
                      : 'dusk-glass border text-[#f1f5f4] hover:border-white/20'
                    : isActive
                      ? 'border-sky-300 bg-sky-50/70 text-stone-900'
                      : 'border-stone-200/90 bg-white text-stone-900 shadow-2xs'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <FileText
                      className={`h-4 w-4 shrink-0 ${
                        isActive
                          ? isDusk
                            ? 'text-[#ffd966]'
                            : 'text-sky-600'
                          : isDusk
                            ? 'text-[#8c99a6]'
                            : 'text-stone-400'
                      }`}
                    />
                    <span className="truncate text-[15px] font-semibold">
                      {doc.title || '未命名笔记'}
                    </span>
                  </div>
                  {previewLine && (
                    <p
                      className={`mt-1 truncate pl-6 text-xs ${
                        isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'
                      }`}
                    >
                      {previewLine}
                    </p>
                  )}
                  <div
                    className={`mt-1.5 flex items-center gap-2 pl-6 text-[11px] ${
                      isDusk ? 'text-[#7c8994]' : 'text-stone-400'
                    }`}
                  >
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
                    className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white"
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
                    className={`shrink-0 rounded-lg p-1.5 transition ${
                      isDusk
                        ? 'text-[#7c8994] hover:bg-white/10 hover:text-rose-400'
                        : 'text-stone-400 hover:bg-stone-100 hover:text-rose-600'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}

          {filteredDocs.length === 0 && (
            <div
              className={`rounded-2xl border px-4 py-10 text-center text-xs ${
                isDusk
                  ? 'dusk-glass border text-[#7c8994]'
                  : 'border-stone-200 bg-white text-stone-400'
              }`}
            >
              没有找到匹配的笔记
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
