import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  FilePlus2,
  FileText,
  FileUp,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Inbox,
  Network,
  Pencil,
  Plus,
  Search,
  Send,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteDocument, OutlineNode } from '../core/types';
import type { SyncUiStatus } from '../store/useGitHubSync';

interface SidebarProps {
  docs: NoteDocument[];
  folders: string[];
  activeDocId: string;
  inboxDoc: NoteDocument | null;
  projectsViewOpen: boolean;
  activeProjectsCount: number;
  badgesCount: number;
  syncStatus: SyncUiStatus;
  syncRepoLabel?: string;
  isMobileDrawer?: boolean;
  onSelectDoc: (id: string) => void;
  onOpenInbox: () => void;
  onOpenProjects: () => void;
  onQuickCaptureInbox: (text: string) => void;
  onCreateDoc: (folder?: string) => void;
  onDeleteDoc: (id: string) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (oldName: string, newName: string) => void;
  onDeleteFolder: (name: string) => void;
  onMoveDocToFolder: (docId: string, folder?: string) => void;
  onOpenImport: () => void;
  onOpenSync: () => void;
  onCloseMobile?: () => void;
}

type NavSection = 'all' | 'recent';

function nodeMatchesQuery(nodes: OutlineNode[], query: string): boolean {
  for (const n of nodes) {
    if (n.text.toLowerCase().includes(query)) return true;
    if (nodeMatchesQuery(n.children, query)) return true;
  }
  return false;
}

function formatCompactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    const h = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${min}`;
  }
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}-${d}`;
}

export function Sidebar({
  docs,
  folders,
  activeDocId,
  inboxDoc,
  projectsViewOpen,
  activeProjectsCount,
  badgesCount,
  syncStatus,
  syncRepoLabel,
  isMobileDrawer = false,
  onSelectDoc,
  onOpenInbox,
  onOpenProjects,
  onQuickCaptureInbox,
  onCreateDoc,
  onDeleteDoc,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveDocToFolder,
  onOpenImport,
  onOpenSync,
  onCloseMobile,
}: SidebarProps) {
  const [navSection, setNavSection] = useState<NavSection>('all');
  const [query, setQuery] = useState('');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [quickInboxOpen, setQuickInboxOpen] = useState(false);
  const [quickInboxDraft, setQuickInboxDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [movingDocId, setMovingDocId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<string | null>(null);
  const [dragDocId, setDragDocId] = useState<string | null>(null);
  const [dropFolderTarget, setDropFolderTarget] = useState<string | '__unfiled__' | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const createMenuRef = useRef<HTMLDivElement>(null);

  // Close create menu on outside click / Escape
  useEffect(() => {
    if (!createMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [createMenuOpen]);

  // Global desktop shortcuts: Cmd+Shift+F -> focus search, Cmd+Shift+I -> quick capture to inbox
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      const lower = e.key.toLowerCase();
      if (lower === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (lower === 'i') {
        e.preventDefault();
        setQuickInboxOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const inboxCount = useMemo(() => {
    if (!inboxDoc) return 0;
    return inboxDoc.nodes.filter((n) => n.text.trim() !== '' || n.children.length > 0).length;
  }, [inboxDoc]);

  const isSearching = query.trim().length > 0;

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        (doc.folder?.toLowerCase().includes(q) ?? false) ||
        nodeMatchesQuery(doc.nodes, q),
    );
  }, [docs, query]);

  const recentDocs = useMemo(() => {
    return [...docs]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 15);
  }, [docs]);

  const docsByFolder = useMemo(() => {
    const grouped = new Map<string, NoteDocument[]>();
    for (const f of folders) grouped.set(f, []);
    const unfiled: NoteDocument[] = [];

    for (const doc of docs) {
      const f = doc.folder?.trim();
      if (f && grouped.has(f)) {
        grouped.get(f)!.push(doc);
      } else if (!inboxDoc || doc.id !== inboxDoc.id) {
        // Keep unfiled inbox pinned at top instead of duplicating it under 全部文档
        unfiled.push(doc);
      }
    }
    return { grouped, unfiled };
  }, [docs, folders, inboxDoc]);

  const isSyncedOrConnected = syncStatus !== 'unconfigured';
  const isInboxActive = Boolean(!projectsViewOpen && inboxDoc && activeDocId === inboxDoc.id);

  const submitNewFolder = () => {
    const clean = newFolderName.trim();
    if (clean) {
      onCreateFolder(clean);
      setNavSection('all');
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const submitRenameFolder = (oldName: string) => {
    const clean = renameDraft.trim();
    if (clean && clean !== oldName) {
      onRenameFolder(oldName, clean);
    }
    setRenamingFolder(null);
    setRenameDraft('');
  };

  const submitQuickInbox = () => {
    const clean = quickInboxDraft.trim();
    if (!clean) return;
    onQuickCaptureInbox(clean);
    setQuickInboxDraft('');
    setQuickInboxOpen(false);
  };

  const toggleFolderCollapse = (key: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderDocRow = (
    doc: NoteDocument,
    options: { indentClass?: string; showTime?: boolean; allowMove?: boolean } = {},
  ) => {
    const { indentClass = '', showTime = false, allowMove = true } = options;
    const isActive = !projectsViewOpen && doc.id === activeDocId;
    const isConfirming = confirmDeleteId === doc.id;
    const isMoving = movingDocId === doc.id;

    return (
      <div key={doc.id} className={indentClass}>
        <div
          draggable
          onDragStart={(e) => {
            setDragDocId(doc.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', doc.id);
          }}
          onDragEnd={() => {
            setDragDocId(null);
            setDropFolderTarget(null);
          }}
          onClick={() => {
            setConfirmDeleteId(null);
            setMovingDocId(null);
            onSelectDoc(doc.id);
            onCloseMobile?.();
          }}
          className={`group relative flex h-8 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] transition ${
            dragDocId === doc.id ? 'opacity-45' : ''
          } ${
            isActive
              ? 'bg-zinc-800/95 font-medium text-white'
              : 'text-zinc-300 hover:bg-zinc-800/55 hover:text-white'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <FileText
              className={`h-3.5 w-3.5 shrink-0 ${
                isActive ? 'text-zinc-100' : 'text-zinc-500 group-hover:text-zinc-300'
              }`}
            />
            <span className="truncate">{doc.title || '未命名笔记'}</span>
          </div>

          {showTime && !isConfirming && (
            <span className="shrink-0 text-[11px] text-zinc-500 group-hover:opacity-0">
              {formatCompactTime(doc.updatedAt)}
            </span>
          )}

          {isConfirming ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDeleteId(null);
                onDeleteDoc(doc.id);
              }}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
            >
              确认删
            </button>
          ) : (
            <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-zinc-800/95 p-0.5 opacity-0 transition group-hover:opacity-100">
              {allowMove && (
                <button
                  type="button"
                  title="归档到文件夹"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDeleteId(null);
                    setMovingDocId((curr) => (curr === doc.id ? null : doc.id));
                  }}
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                title="删除笔记"
                onClick={(e) => {
                  e.stopPropagation();
                  setMovingDocId(null);
                  setConfirmDeleteId(doc.id);
                }}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Inline compact folder picker */}
        {isMoving && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-1 mb-1.5 rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-xs shadow-lg"
          >
            <div className="mb-1 px-2 text-[10px] font-medium text-zinc-500">移动到文件夹</div>
            <div className="space-y-0.5">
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
                    className={`flex w-full items-center justify-between rounded px-2 py-1 text-left transition ${
                      selected
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-300 hover:bg-zinc-800/70 hover:text-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Folder className="h-3 w-3 shrink-0 text-zinc-400" />
                      <span className="truncate">{folderName}</span>
                    </span>
                    {selected && <Check className="h-3 w-3 shrink-0 text-zinc-200" />}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  onMoveDocToFolder(doc.id, undefined);
                  setMovingDocId(null);
                }}
                className={`flex w-full items-center justify-between rounded px-2 py-1 text-left transition ${
                  !doc.folder
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
                }`}
              >
                <span>移出文件夹（根目录）</span>
                {!doc.folder && <Check className="h-3 w-3 shrink-0 text-zinc-200" />}
              </button>

              {folders.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMovingDocId(null);
                    setCreatingFolder(true);
                  }}
                  className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                >
                  <FolderPlus className="h-3 w-3" />
                  先新建一个文件夹...
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    /* Solid opaque neutral sidebar -- intentionally isolated from workspace themes */
    <aside className="relative z-20 flex h-full w-64 shrink-0 flex-col border-r border-zinc-800 bg-[#14161b] text-zinc-200 select-none">
      {/* Compact Brand Header */}
      <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700/80">
            <Network className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">Mubu Note</span>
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

      {/* Mubu-style Search + Circular '+' Create Button */}
      <div className="flex items-center gap-2 px-3 pb-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="⌘+⇧+F 搜索"
            className="h-8 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 pr-7 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div ref={createMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((o) => !o)}
            title="新建文档 / 文件夹 / 导入"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-900 shadow-xs transition hover:bg-white active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>

          {createMenuOpen && (
            <div className="absolute top-full right-0 z-40 mt-1.5 w-40 rounded-xl border border-zinc-700/90 bg-zinc-900 p-1 text-xs text-zinc-200 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  onCreateDoc();
                  onCloseMobile?.();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-zinc-800 hover:text-white"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-zinc-400" />
                新建文档
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setNavSection('all');
                  setCreatingFolder(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-zinc-800 hover:text-white"
              >
                <FolderPlus className="h-3.5 w-3.5 text-zinc-400" />
                新建文件夹
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  onCloseMobile?.();
                  onOpenImport();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-zinc-800 hover:text-white"
              >
                <FileUp className="h-3.5 w-3.5 text-zinc-400" />
                导入 Markdown
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {isSearching ? (
          /* Instant search results across all folders + inbox */
          <div className="space-y-0.5">
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500">
              搜索结果（{filteredDocs.length}）
            </div>
            {filteredDocs.map((doc) => renderDocRow(doc, { showTime: true }))}
            {filteredDocs.length === 0 && (
              <div className="px-3 py-8 text-center text-xs text-zinc-500">没有匹配的文档</div>
            )}
          </div>
        ) : (
          <>
            {/* Top Pinned Entry: 灵感收件箱 */}
            <div className="mb-3 space-y-1">
              <div
                onClick={() => {
                  onOpenInbox();
                  onCloseMobile?.();
                }}
                className={`group flex h-9 cursor-pointer items-center justify-between rounded-lg px-2.5 text-[13px] transition ${
                  isInboxActive
                    ? 'bg-zinc-800/95 font-medium text-white'
                    : 'text-zinc-200 hover:bg-zinc-800/55 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Inbox
                    className={`h-4 w-4 shrink-0 ${
                      isInboxActive ? 'text-amber-300' : 'text-zinc-400 group-hover:text-amber-300'
                    }`}
                  />
                  <span className="truncate">灵感收件箱</span>
                </span>

                <span className="flex shrink-0 items-center gap-1">
                  {inboxCount > 0 && (
                    <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                      {inboxCount}
                    </span>
                  )}
                  <button
                    type="button"
                    title="快速记一条到收件箱（⌘⇧I）"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickInboxOpen((v) => !v);
                    }}
                    className="rounded p-1 text-zinc-500 opacity-70 transition hover:bg-zinc-700 hover:text-white group-hover:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>

              {/* Inline quick-capture input for desktop inbox */}
              {quickInboxOpen && (
                <div className="mx-0.5 rounded-lg border border-zinc-700 bg-zinc-900 p-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={quickInboxDraft}
                      onChange={(e) => setQuickInboxDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter') submitQuickInbox();
                        if (e.key === 'Escape') {
                          setQuickInboxOpen(false);
                          setQuickInboxDraft('');
                        }
                      }}
                      placeholder="随手记一条灵感，Enter 存入..."
                      className="min-w-0 flex-1 bg-transparent px-1.5 py-0.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={submitQuickInbox}
                      disabled={!quickInboxDraft.trim()}
                      title="存入灵感收件箱"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-zinc-100 text-zinc-900 transition hover:bg-white disabled:opacity-35"
                    >
                      <Send className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* Top Pinned Entry: 人生项目 */}
              <div
                onClick={() => {
                  onOpenProjects();
                  onCloseMobile?.();
                }}
                className={`group flex h-9 cursor-pointer items-center justify-between rounded-lg px-2.5 text-[13px] transition ${
                  projectsViewOpen
                    ? 'bg-zinc-800/95 font-medium text-white'
                    : 'text-zinc-200 hover:bg-zinc-800/55 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Target
                    className={`h-4 w-4 shrink-0 ${
                      projectsViewOpen ? 'text-amber-300' : 'text-zinc-400 group-hover:text-amber-300'
                    }`}
                  />
                  <span className="truncate">人生项目</span>
                </span>

                {(activeProjectsCount > 0 || badgesCount > 0) && (
                  <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                    {activeProjectsCount}
                  </span>
                )}
              </div>
            </div>

            {/* Section: 我的文档 */}
            <div className="mb-1 flex items-center justify-between px-2.5 py-1">
              <span className="text-[11px] font-medium tracking-wide text-zinc-500">我的文档</span>
              <button
                type="button"
                onClick={() => {
                  setNavSection('all');
                  setCreatingFolder((v) => !v);
                }}
                title="新建文件夹"
                className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Inline create folder box */}
            {creatingFolder && (
              <div className="mx-1 mb-2 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 p-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter') submitNewFolder();
                    if (e.key === 'Escape') {
                      setCreatingFolder(false);
                      setNewFolderName('');
                    }
                  }}
                  placeholder="输入文件夹名..."
                  className="min-w-0 flex-1 bg-transparent px-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={submitNewFolder}
                  className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-900 hover:bg-white"
                >
                  确定
                </button>
              </div>
            )}

            {/* 最近编辑 */}
            <button
              type="button"
              onClick={() => setNavSection((curr) => (curr === 'recent' ? 'all' : 'recent'))}
              className={`mb-0.5 flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-[13px] transition ${
                navSection === 'recent'
                  ? 'bg-zinc-800/90 font-medium text-white'
                  : 'text-zinc-300 hover:bg-zinc-800/50 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                <span>最近编辑</span>
              </span>
              <span className="text-[11px] text-zinc-500">{recentDocs.length}</span>
            </button>

            {/* Recent docs list when '最近编辑' is active */}
            {navSection === 'recent' && (
              <div className="mb-2 space-y-0.5 pl-2">
                {recentDocs.map((doc) => renderDocRow(doc, { showTime: true }))}
              </div>
            )}

            {/* 全部文档 (also drag-drop target to move notes back to root) */}
            <div
              onDragOver={(e) => {
                if (!dragDocId) return;
                e.preventDefault();
                setDropFolderTarget('__unfiled__');
              }}
              onDragLeave={() => {
                if (dropFolderTarget === '__unfiled__') setDropFolderTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragDocId) {
                  onMoveDocToFolder(dragDocId, undefined);
                }
                setDragDocId(null);
                setDropFolderTarget(null);
              }}
              onClick={() => setNavSection('all')}
              className={`mb-1 flex h-9 cursor-pointer items-center justify-between rounded-lg px-2.5 text-[13px] transition ${
                dropFolderTarget === '__unfiled__'
                  ? 'bg-zinc-700/80 font-medium text-white ring-1 ring-zinc-400'
                  : navSection === 'all'
                    ? 'bg-zinc-800/90 font-medium text-white'
                    : 'text-zinc-300 hover:bg-zinc-800/50 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Folder
                  className={`h-4 w-4 shrink-0 ${
                    navSection === 'all' ? 'fill-zinc-200 text-zinc-200' : 'text-zinc-400'
                  }`}
                />
                <span>全部文档</span>
              </span>
              <span className="text-[11px] text-zinc-500">{docs.length}</span>
            </div>

            {/* Folder tree + root documents under 全部文档 */}
            {navSection === 'all' && (
              <div className="space-y-0.5">
                {folders.map((folderName) => {
                  const folderDocs = docsByFolder.grouped.get(folderName) ?? [];
                  const isCollapsed = Boolean(collapsedFolders[folderName]);
                  const isRenaming = renamingFolder === folderName;
                  const isConfirmDel = confirmDeleteFolder === folderName;
                  const isDropOver = dropFolderTarget === folderName;

                  return (
                    <div key={folderName} className="space-y-0.5">
                      <div
                        onDragOver={(e) => {
                          if (!dragDocId) return;
                          e.preventDefault();
                          setDropFolderTarget(folderName);
                        }}
                        onDragLeave={() => {
                          if (dropFolderTarget === folderName) setDropFolderTarget(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragDocId) {
                            onMoveDocToFolder(dragDocId, folderName);
                            setCollapsedFolders((prev) => ({ ...prev, [folderName]: false }));
                          }
                          setDragDocId(null);
                          setDropFolderTarget(null);
                        }}
                        onClick={() => !isRenaming && toggleFolderCollapse(folderName)}
                        className={`group flex h-8 cursor-pointer items-center justify-between rounded-lg px-2 text-[13px] transition ${
                          isDropOver
                            ? 'bg-zinc-700/80 text-white ring-1 ring-zinc-400'
                            : !isCollapsed && folderDocs.length > 0
                              ? 'text-zinc-100 hover:bg-zinc-800/60'
                              : 'text-zinc-300 hover:bg-zinc-800/55 hover:text-white'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          )}
                          {isCollapsed ? (
                            <Folder className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                          )}

                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => submitRenameFolder(folderName)}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                if (e.key === 'Enter') submitRenameFolder(folderName);
                                if (e.key === 'Escape') setRenamingFolder(null);
                              }}
                              className="min-w-0 flex-1 rounded bg-zinc-900 px-1.5 py-0.5 text-xs text-white focus:outline-none"
                            />
                          ) : (
                            <>
                              <span className="truncate font-medium">{folderName}</span>
                              {folderDocs.length > 0 && (
                                <span className="text-[11px] text-zinc-500">
                                  {folderDocs.length}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {!isRenaming &&
                          (isConfirmDel ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteFolder(null);
                                onDeleteFolder(folderName);
                              }}
                              title="仅删除文件夹，内部文档保留到根目录"
                              className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white"
                            >
                              删目录
                            </button>
                          ) : (
                            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                              <button
                                type="button"
                                title="在此文件夹新建文档"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedFolders((prev) => ({
                                    ...prev,
                                    [folderName]: false,
                                  }));
                                  onCreateDoc(folderName);
                                  onCloseMobile?.();
                                }}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="重命名文件夹"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingFolder(folderName);
                                  setRenameDraft(folderName);
                                }}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="删除文件夹（文档保留到根目录）"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteFolder(folderName);
                                }}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                      </div>

                      {!isCollapsed && (
                        <div className="space-y-0.5">
                          {folderDocs.map((doc) =>
                            renderDocRow(doc, { indentClass: 'pl-5' }),
                          )}
                          {folderDocs.length === 0 && (
                            <div className="py-1 pl-8 text-[11px] text-zinc-600">
                              拖拽文档到此归档
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Root (unfiled) documents right under folders */}
                {docsByFolder.unfiled.map((doc) =>
                  renderDocRow(doc, { indentClass: folders.length > 0 ? 'pl-2' : 'pl-1' }),
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer: clickable GitHub Sync entry */}
      <button
        type="button"
        onClick={() => {
          onCloseMobile?.();
          onOpenSync();
        }}
        className="flex items-center justify-between border-t border-zinc-800 px-3.5 py-2.5 text-left text-[11px] text-zinc-400 transition hover:bg-zinc-800/70 hover:text-zinc-100"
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
