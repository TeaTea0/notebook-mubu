import {
  Check,
  Clock,
  FileText,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  Inbox,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { countOutlineNodes } from '../core/markdown';
import type { DiagramThemeId, NoteDocument, OutlineNode } from '../core/types';

interface MobileDocsListProps {
  docs: NoteDocument[];
  folders: string[];
  activeDocId: string;
  inboxDoc: NoteDocument | null;
  theme: DiagramThemeId;
  onSelectDoc: (id: string) => void;
  onOpenInbox: () => void;
  onCreateDoc: (folder?: string) => void;
  onDeleteDoc: (id: string) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (name: string) => void;
  onMoveDocToFolder: (docId: string, folder?: string) => void;
  onOpenImport: () => void;
}

type FolderFilter = '__all__' | '__recent__' | '__unfiled__' | string;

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
  folders,
  activeDocId,
  inboxDoc,
  theme,
  onSelectDoc,
  onOpenInbox,
  onCreateDoc,
  onDeleteDoc,
  onCreateFolder,
  onDeleteFolder,
  onMoveDocToFolder,
  onOpenImport,
}: MobileDocsListProps) {
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FolderFilter>('__all__');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [movingDocId, setMovingDocId] = useState<string | null>(null);

  const isDusk = theme === 'fireflies-dusk';

  const inboxCount = useMemo(() => {
    if (!inboxDoc) return 0;
    return inboxDoc.nodes.filter((n) => n.text.trim() !== '' || n.children.length > 0).length;
  }, [inboxDoc]);

  const effectiveFilter =
    activeFilter === '__all__' ||
    activeFilter === '__recent__' ||
    activeFilter === '__unfiled__' ||
    folders.includes(activeFilter)
      ? activeFilter
      : '__all__';

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = docs.filter((doc) => {
      const folder = doc.folder?.trim();
      if (effectiveFilter === '__unfiled__' && folder) return false;
      if (
        effectiveFilter !== '__all__' &&
        effectiveFilter !== '__recent__' &&
        effectiveFilter !== '__unfiled__' &&
        folder !== effectiveFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        (folder?.toLowerCase().includes(q) ?? false) ||
        nodeMatchesQuery(doc.nodes, q)
      );
    });
    if (effectiveFilter === '__recent__') {
      return [...list].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    }
    return list;
  }, [docs, effectiveFilter, query]);

  const submitFolder = () => {
    const clean = newFolderName.trim();
    if (clean) {
      onCreateFolder(clean);
      setActiveFilter(clean);
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const containerClass = isDusk
    ? 'bg-[#060712]/16 text-[#f1f5f4]'
    : 'bg-[#FBF9F5] text-stone-900';

  const activeFolderForCreate =
    effectiveFilter !== '__all__' &&
    effectiveFilter !== '__recent__' &&
    effectiveFilter !== '__unfiled__'
      ? effectiveFilter
      : undefined;

  return (
    <div className={`flex h-full flex-col overflow-y-auto px-4 pt-4 pb-24 ${containerClass}`}>
      <div className="mx-auto w-full max-w-lg space-y-3.5">
        {/* Header + actions */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight">我的文档</h1>
            <p className={`mt-0.5 text-xs ${isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'}`}>
              共 {docs.length} 篇文档 · {folders.length} 个文件夹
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
              onClick={() => onCreateDoc(activeFolderForCreate)}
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
            placeholder="搜索笔记标题、文件夹或大纲内容..."
            className={`w-full rounded-xl border py-2.5 pr-3 pl-9 text-sm focus:outline-none ${
              isDusk
                ? 'border-white/12 bg-[#0b1019]/70 text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/45'
                : 'border-stone-200 bg-white text-stone-900 placeholder:text-stone-400 focus:border-[#C2410C]'
            }`}
          />
        </div>

        {/* Pinned 灵感收件箱 entry */}
        <button
          type="button"
          onClick={onOpenInbox}
          className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
            isDusk
              ? 'dusk-glass border-white/14 text-[#f1f5f4] hover:border-[#ffd966]/40'
              : 'border-stone-200/90 bg-white text-stone-900 shadow-2xs'
          }`}
        >
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Inbox className={`h-4 w-4 ${isDusk ? 'text-[#ffd966]' : 'text-[#C2410C]'}`} />
            灵感收件箱
          </span>
          <span className={`text-xs ${isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'}`}>
            {inboxCount > 0 ? `${inboxCount} 条待整理` : '随时记录'}
          </span>
        </button>

        {/* Horizontal folder filter bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: '__all__', label: `全部文档 ${docs.length}`, recent: false },
            { id: '__recent__', label: '最近编辑', recent: true },
            ...folders.map((f) => ({
              id: f,
              label: `${f} ${docs.filter((d) => d.folder === f).length}`,
              recent: false,
            })),
            {
              id: '__unfiled__',
              label: `未归档 ${docs.filter((d) => !d.folder).length}`,
              recent: false,
            },
          ].map((chip) => {
            const active = effectiveFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveFilter(chip.id)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? isDusk
                      ? 'border-[#ffd966]/45 bg-[#ffd966]/16 text-[#ffd966]'
                      : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                    : isDusk
                      ? 'border-white/12 bg-white/5 text-[#bcc6ce]'
                      : 'border-stone-200 bg-white text-stone-600'
                }`}
              >
                {chip.recent && <Clock className="h-3 w-3" />}
                {chip.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className={`flex shrink-0 items-center gap-1 rounded-full border border-dashed px-2.5 py-1.5 text-xs transition ${
              isDusk
                ? 'border-white/20 text-[#bcc6ce] hover:border-[#ffd966]/45 hover:text-[#ffd966]'
                : 'border-stone-300 text-stone-500 hover:border-stone-400'
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            文件夹
          </button>
        </div>

        {/* Inline new folder form */}
        {creatingFolder && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-2 ${
              isDusk ? 'dusk-glass border-white/15' : 'border-stone-200 bg-white'
            }`}
          >
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') submitFolder();
                if (e.key === 'Escape') setCreatingFolder(false);
              }}
              placeholder="输入新文件夹名称..."
              className="min-w-0 flex-1 bg-transparent px-2 text-sm focus:outline-none"
            />
            <button
              type="button"
              onClick={submitFolder}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
              }`}
            >
              创建
            </button>
          </div>
        )}

        {/* Active custom folder quick delete bar */}
        {activeFolderForCreate && (
          <div className="flex items-center justify-between px-1 text-xs">
            <span className={isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'}>
              文件夹：{activeFolderForCreate}
            </span>
            <button
              type="button"
              onClick={() => {
                onDeleteFolder(activeFolderForCreate);
                setActiveFilter('__all__');
              }}
              className="text-rose-400 hover:text-rose-300"
            >
              删除此文件夹（保留笔记）
            </button>
          </div>
        )}

        {/* Notes list */}
        <div className="space-y-2.5">
          {filteredDocs.map((doc) => {
            const isActive = doc.id === activeDocId;
            const isConfirming = confirmDeleteId === doc.id;
            const isMoving = movingDocId === doc.id;
            const previewLine = doc.nodes.find((n) => n.text.trim())?.text ?? '';

            return (
              <div
                key={doc.id}
                onClick={() => {
                  setConfirmDeleteId(null);
                  setMovingDocId(null);
                  onSelectDoc(doc.id);
                }}
                className={`cursor-pointer rounded-2xl border px-4 py-3.5 transition ${
                  isDusk
                    ? isActive
                      ? 'dusk-glass-accent border text-[#f1f5f4]'
                      : 'dusk-glass border text-[#f1f5f4] hover:border-white/20'
                    : isActive
                      ? 'border-orange-300 bg-orange-50/70 text-stone-900'
                      : 'border-stone-200/90 bg-white text-stone-900 shadow-2xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <FileText
                        className={`h-4 w-4 shrink-0 ${
                          isActive
                            ? isDusk
                              ? 'text-[#ffd966]'
                              : 'text-[#C2410C]'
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
                      className={`mt-1.5 flex flex-wrap items-center gap-2 pl-6 text-[11px] ${
                        isDusk ? 'text-[#7c8994]' : 'text-stone-400'
                      }`}
                    >
                      {doc.folder && (
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${
                            isDusk
                              ? 'bg-white/8 text-[#ffd966]'
                              : 'bg-orange-100/70 text-[#C2410C]'
                          }`}
                        >
                          <Folder className="h-2.5 w-2.5" />
                          {doc.folder}
                        </span>
                      )}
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
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        title="归档到文件夹"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(null);
                          setMovingDocId((curr) => (curr === doc.id ? null : doc.id));
                        }}
                        className={`rounded-lg p-1.5 transition ${
                          isDusk
                            ? 'text-[#8c99a6] hover:bg-white/10 hover:text-[#ffd966]'
                            : 'text-stone-400 hover:bg-stone-100 hover:text-[#C2410C]'
                        }`}
                      >
                        <FolderInput className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="删除笔记"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMovingDocId(null);
                          setConfirmDeleteId(doc.id);
                        }}
                        className={`rounded-lg p-1.5 transition ${
                          isDusk
                            ? 'text-[#7c8994] hover:bg-white/10 hover:text-rose-400'
                            : 'text-stone-400 hover:bg-stone-100 hover:text-rose-600'
                        }`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline folder picker on card */}
                {isMoving && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`mt-3 flex flex-wrap items-center gap-1.5 border-t pt-2.5 ${
                      isDusk ? 'border-white/10' : 'border-stone-200/80'
                    }`}
                  >
                    <span className="text-[11px] opacity-65">归档至：</span>
                    {folders.map((folderName) => {
                      const selected = doc.folder === folderName;
                      return (
                        <button
                          key={folderName}
                          type="button"
                          onClick={() => {
                            onMoveDocToFolder(doc.id, folderName);
                            setMovingDocId(null);
                          }}
                          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                            selected
                              ? isDusk
                                ? 'border-[#ffd966]/45 bg-[#ffd966]/16 text-[#ffd966]'
                                : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                              : isDusk
                                ? 'border-white/12 bg-white/6 text-[#f1f5f4]'
                                : 'border-stone-200 bg-stone-50 text-stone-700'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                          {folderName}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        onMoveDocToFolder(doc.id, undefined);
                        setMovingDocId(null);
                      }}
                      className={`rounded-lg border px-2 py-1 text-xs ${
                        !doc.folder
                          ? isDusk
                            ? 'border-[#ffd966]/45 bg-[#ffd966]/16 text-[#ffd966]'
                            : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                          : isDusk
                            ? 'border-white/12 bg-white/5 text-[#bcc6ce]'
                            : 'border-stone-200 text-stone-500'
                      }`}
                    >
                      未归档
                    </button>
                  </div>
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
              当前分类下还没有笔记
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
