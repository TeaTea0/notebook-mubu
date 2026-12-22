import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  appendChildToNode,
  backspaceAtStart,
  deleteNode,
  getScopeChildren,
  getVisibleFlatNodes,
  indentNode,
  insertNodeAfterOrSplit,
  moveNode,
  outdentNode,
  setAllCollapsed,
  toggleNodeCollapsed,
  updateNodeText,
} from '../core/outlineOps';
import type { DiagramThemeId, NoteDocument, OutlineNode } from '../core/types';

interface OutlineEditorProps {
  doc: NoteDocument;
  focusNodeId: string | null;
  focusedNode: OutlineNode | null;
  theme: DiagramThemeId;
  onRenameDoc: (title: string) => void;
  onUpdateNodes: (nodes: OutlineNode[], recordHistory?: boolean) => void;
  onFocusNode: (nodeId: string | null) => void;
  onUndo: () => void;
  onRedo: () => void;
}

type DropPosition = 'before' | 'after' | 'inside';

interface DropTargetState {
  targetId: string;
  position: DropPosition;
}

interface PendingFocus {
  id: string;
  offset?: number;
}

interface EditorPalette {
  containerBg: string;
  titleColor: string;
  titlePlaceholder: string;
  titleBorder: string;
  textColor: string;
  textPlaceholder: string;
  rowHover: string;
  dropInside: string;
  dropLine: string;
  guideLine: string;
  iconMuted: string;
  iconHover: string;
  dotRoot: string;
  dotChild: string;
  dotCollapsed: string;
  dotHaloHover: string;
  focusBanner: string;
  focusButton: string;
  footerBar: string;
}

function getEditorPalette(theme: DiagramThemeId): EditorPalette {
  if (theme === 'fireflies-dusk') {
    return {
      // Crystal clear dusk canvas so the starry sky, reeds & fireflies shine directly on the outline page
      containerBg: 'bg-[#060712]/14',
      titleColor: 'text-[#f6f8fa] drop-shadow-[0_1px_10px_rgba(6,7,18,0.75)]',
      titlePlaceholder: 'placeholder:text-[#7c8994]',
      titleBorder: 'border-white/12',
      textColor: 'text-[#f1f5f4] drop-shadow-[0_1px_6px_rgba(6,7,18,0.85)]',
      textPlaceholder: 'placeholder:text-[#7c8994]/75',
      rowHover: 'hover:bg-[#0b1019]/42',
      dropInside: 'bg-[#ffd966]/14 ring-1 ring-[#ffd966]/45',
      dropLine: 'bg-[#ffd966]',
      guideLine: 'border-white/14 hover:border-[#ffd966]/35',
      iconMuted: 'text-[#8c99a6]',
      iconHover: 'hover:bg-white/10 hover:text-[#ffd966]',
      dotRoot: 'h-2 w-2 bg-[#ffd966] shadow-[0_0_8px_rgba(255,217,102,0.55)] group-hover/dot:scale-125',
      dotChild: 'h-1.5 w-1.5 bg-[#bcc6ce]/85 group-hover/dot:scale-125 group-hover/dot:bg-[#ffd966]',
      dotCollapsed: 'h-2.5 w-2.5 bg-[#ffd966] ring-3 ring-[#ffd966]/25',
      dotHaloHover: 'hover:bg-[#ffd966]/18',
      focusBanner: 'dusk-glass-accent border text-[#f1f5f4]',
      focusButton:
        'bg-[#ffd966]/16 text-[#ffd966] ring-1 ring-[#ffd966]/35 hover:bg-[#ffd966]/25',
      footerBar: 'border-t border-white/10 bg-[#090c18]/45 text-[#8c99a6] backdrop-blur-md',
    };
  }

  if (theme === 'paper') {
    return {
      containerBg: 'bg-[#FBF9F5]',
      titleColor: 'text-[#1C1917]',
      titlePlaceholder: 'placeholder:text-stone-300',
      titleBorder: 'border-stone-200/80',
      textColor: 'text-[#292524]',
      textPlaceholder: 'placeholder:text-stone-400',
      rowHover: 'hover:bg-amber-900/[0.04]',
      dropInside: 'bg-orange-50 ring-1 ring-orange-400/70',
      dropLine: 'bg-[#C2410C]',
      guideLine: 'border-stone-300/70 hover:border-[#C2410C]/45',
      iconMuted: 'text-stone-400',
      iconHover: 'hover:bg-stone-200/70 hover:text-[#C2410C]',
      dotRoot: 'h-2 w-2 bg-[#C2410C] group-hover/dot:scale-125',
      dotChild: 'h-1.5 w-1.5 bg-stone-500 group-hover/dot:scale-125 group-hover/dot:bg-[#C2410C]',
      dotCollapsed: 'h-2.5 w-2.5 bg-[#C2410C] ring-3 ring-orange-200',
      dotHaloHover: 'hover:bg-orange-100',
      focusBanner: 'border border-orange-200/80 bg-orange-50/80 text-stone-900',
      focusButton: 'bg-white text-[#C2410C] ring-1 ring-orange-200 hover:bg-orange-50',
      footerBar: 'border-t border-stone-200/80 bg-[#F5F1E8]/80 text-stone-500',
    };
  }

  if (theme === 'minimal') {
    return {
      containerBg: 'bg-white',
      titleColor: 'text-zinc-950',
      titlePlaceholder: 'placeholder:text-zinc-300',
      titleBorder: 'border-zinc-200',
      textColor: 'text-zinc-800',
      textPlaceholder: 'placeholder:text-zinc-400',
      rowHover: 'hover:bg-zinc-100/70',
      dropInside: 'bg-zinc-100 ring-1 ring-zinc-400',
      dropLine: 'bg-zinc-900',
      guideLine: 'border-zinc-200 hover:border-zinc-400',
      iconMuted: 'text-zinc-400',
      iconHover: 'hover:bg-zinc-200/70 hover:text-zinc-900',
      dotRoot: 'h-2 w-2 bg-zinc-900 group-hover/dot:scale-125',
      dotChild: 'h-1.5 w-1.5 bg-zinc-500 group-hover/dot:scale-125 group-hover/dot:bg-zinc-900',
      dotCollapsed: 'h-2.5 w-2.5 bg-zinc-900 ring-3 ring-zinc-200',
      dotHaloHover: 'hover:bg-zinc-200',
      focusBanner: 'border border-zinc-200 bg-zinc-50 text-zinc-800',
      focusButton: 'bg-white text-zinc-900 ring-1 ring-zinc-300 hover:bg-zinc-100',
      footerBar: 'border-t border-zinc-100 bg-zinc-50/80 text-zinc-400',
    };
  }

  // ocean
  return {
    containerBg: 'bg-white',
    titleColor: 'text-slate-900',
    titlePlaceholder: 'placeholder:text-slate-300',
    titleBorder: 'border-slate-200/80',
    textColor: 'text-slate-800',
    textPlaceholder: 'placeholder:text-slate-400',
    rowHover: 'hover:bg-sky-50/60',
    dropInside: 'bg-sky-50 ring-1 ring-sky-400/70',
    dropLine: 'bg-sky-600',
    guideLine: 'border-slate-200 hover:border-sky-300',
    iconMuted: 'text-slate-400',
    iconHover: 'hover:bg-sky-100/70 hover:text-sky-700',
    dotRoot: 'h-2 w-2 bg-[#0284C7] group-hover/dot:scale-125',
    dotChild: 'h-1.5 w-1.5 bg-slate-500 group-hover/dot:scale-125 group-hover/dot:bg-[#0284C7]',
    dotCollapsed: 'h-2.5 w-2.5 bg-[#0284C7] ring-3 ring-sky-200',
    dotHaloHover: 'hover:bg-sky-100',
    focusBanner: 'border border-sky-200/80 bg-sky-50/75 text-sky-900',
    focusButton: 'bg-white text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100',
    footerBar: 'border-t border-slate-100 bg-slate-50/70 text-slate-400',
  };
}

function AutoResizeTextarea({
  value,
  placeholder,
  textClassName,
  inputRef,
  onChange,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
}: {
  value: string;
  placeholder?: string;
  textClassName: string;
  inputRef: (el: HTMLTextAreaElement | null) => void;
  onChange: (val: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={(el) => {
        localRef.current = el;
        inputRef(el);
      }}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      className={`w-full resize-none overflow-hidden bg-transparent py-1 text-[15px] leading-6 focus:outline-none ${textClassName}`}
    />
  );
}

export function OutlineEditor({
  doc,
  focusNodeId,
  focusedNode,
  theme,
  onRenameDoc,
  onUpdateNodes,
  onFocusNode,
  onUndo,
  onRedo,
}: OutlineEditorProps) {
  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const pendingFocusRef = useRef<PendingFocus | null>(null);
  const composingRef = useRef(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetState | null>(null);

  const palette = useMemo(() => getEditorPalette(theme), [theme]);

  const scopeNodes = useMemo(
    () => getScopeChildren(doc.nodes, focusNodeId),
    [doc.nodes, focusNodeId],
  );

  const visibleFlat = useMemo(
    () => getVisibleFlatNodes(doc.nodes, focusNodeId),
    [doc.nodes, focusNodeId],
  );

  const registerInputRef = useCallback((id: string, el: HTMLTextAreaElement | null) => {
    if (el) {
      inputRefs.current.set(id, el);
    } else {
      inputRefs.current.delete(id);
    }
  }, []);

  const scheduleFocus = useCallback((id: string | null, offset?: number) => {
    if (!id) return;
    pendingFocusRef.current = { id, offset };
  }, []);

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const el = inputRefs.current.get(pending.id);
    if (!el) return;
    pendingFocusRef.current = null;
    el.focus();
    const pos =
      pending.offset !== undefined ? Math.min(pending.offset, el.value.length) : el.value.length;
    el.setSelectionRange(pos, pos);
  });

  const handleKeyDown = (node: OutlineNode, e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }

    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        onRedo();
      } else {
        onUndo();
      }
      return;
    }

    const target = e.currentTarget;
    const selStart = target.selectionStart ?? 0;
    const selEnd = target.selectionEnd ?? 0;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const before = node.text.slice(0, selStart);
      const after = node.text.slice(selEnd);
      const res = insertNodeAfterOrSplit(doc.nodes, node.id, before, after, focusNodeId);
      onUpdateNodes(res.nodes);
      scheduleFocus(res.focusId, res.cursorOffset);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const res = e.shiftKey
        ? outdentNode(doc.nodes, node.id, focusNodeId)
        : indentNode(doc.nodes, node.id, focusNodeId);
      if (res.nodes !== doc.nodes) {
        onUpdateNodes(res.nodes);
        scheduleFocus(res.focusId, selStart);
      }
      return;
    }

    if (e.key === 'Backspace' && selStart === 0 && selEnd === 0) {
      e.preventDefault();
      const res = backspaceAtStart(doc.nodes, node.id, focusNodeId);
      if (res.nodes !== doc.nodes) {
        onUpdateNodes(res.nodes);
        scheduleFocus(res.focusId, res.cursorOffset);
      }
      return;
    }

    if (e.key === 'ArrowUp' && selStart === 0 && selEnd === 0) {
      const idx = visibleFlat.findIndex((item) => item.node.id === node.id);
      if (idx > 0) {
        e.preventDefault();
        const prevNode = visibleFlat[idx - 1].node;
        const prevEl = inputRefs.current.get(prevNode.id);
        if (prevEl) {
          prevEl.focus();
          prevEl.setSelectionRange(prevEl.value.length, prevEl.value.length);
        }
      }
      return;
    }

    if (e.key === 'ArrowDown' && selStart === node.text.length && selEnd === node.text.length) {
      const idx = visibleFlat.findIndex((item) => item.node.id === node.id);
      if (idx >= 0 && idx < visibleFlat.length - 1) {
        e.preventDefault();
        const nextNode = visibleFlat[idx + 1].node;
        const nextEl = inputRefs.current.get(nextNode.id);
        if (nextEl) {
          nextEl.focus();
          nextEl.setSelectionRange(0, 0);
        }
      }
    }
  };

  const handleDragStart = (nodeId: string, e: React.DragEvent) => {
    setDraggingId(nodeId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', nodeId);
  };

  const handleDragOver = (targetId: string, e: React.DragEvent<HTMLDivElement>) => {
    if (!draggingId || draggingId === targetId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    let position: DropPosition = 'inside';
    if (ratio < 0.28) position = 'before';
    else if (ratio > 0.72) position = 'after';

    setDropTarget((prev) =>
      prev?.targetId === targetId && prev?.position === position
        ? prev
        : { targetId, position },
    );
  };

  const handleDrop = (targetId: string, e: React.DragEvent) => {
    e.preventDefault();
    if (!draggingId || !dropTarget || dropTarget.targetId !== targetId) {
      setDraggingId(null);
      setDropTarget(null);
      return;
    }

    const nextNodes = moveNode(doc.nodes, draggingId, targetId, dropTarget.position);
    if (nextNodes !== doc.nodes) {
      onUpdateNodes(nextNodes);
    }
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleAddBottomNode = () => {
    const res = appendChildToNode(doc.nodes, focusNodeId, '');
    onUpdateNodes(res.nodes);
    scheduleFocus(res.focusId, 0);
  };

  const renderNodes = (list: OutlineNode[], depth: number) => {
    return list.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = Boolean(node.collapsed);
      const isDragging = draggingId === node.id;
      const isDropHere = dropTarget?.targetId === node.id;
      const dropPos = isDropHere ? dropTarget.position : null;

      return (
        <div key={node.id} className="relative">
          <div
            onDragOver={(e) => handleDragOver(node.id, e)}
            onDrop={(e) => handleDrop(node.id, e)}
            onDragLeave={() => {
              if (dropTarget?.targetId === node.id) setDropTarget(null);
            }}
            className={`group relative flex items-start rounded-md pr-2 transition-colors ${
              isDragging ? 'opacity-40' : ''
            } ${dropPos === 'inside' ? palette.dropInside : palette.rowHover}`}
          >
            {dropPos === 'before' && (
              <div
                className={`pointer-events-none absolute top-0 right-2 left-6 h-0.5 rounded-full ${palette.dropLine}`}
              />
            )}

            {dropPos === 'after' && (
              <div
                className={`pointer-events-none absolute right-2 bottom-0 left-6 h-0.5 rounded-full ${palette.dropLine}`}
              />
            )}

            {/* Left controls: drag grip + collapse chevron + zoom bullet */}
            <div className="flex h-8 shrink-0 items-center">
              <div
                draggable
                onDragStart={(e) => handleDragStart(node.id, e)}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDropTarget(null);
                }}
                title="拖拽调整顺序或层级"
                className={`flex h-6 w-4 cursor-grab items-center justify-center opacity-0 transition group-hover:opacity-100 active:cursor-grabbing ${palette.iconMuted}`}
              >
                <GripVertical className="h-3.5 w-3.5" />
              </div>

              <button
                type="button"
                onClick={() =>
                  hasChildren && onUpdateNodes(toggleNodeCollapsed(doc.nodes, node.id), false)
                }
                title={isCollapsed ? '展开子节点' : '折叠子节点'}
                className={`flex h-5 w-4 items-center justify-center rounded transition ${palette.iconMuted} ${palette.iconHover} ${
                  hasChildren ? 'opacity-80 group-hover:opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onFocusNode(node.id)}
                title="点击聚焦到该节点"
                className={`group/dot mx-1 flex h-5 w-5 items-center justify-center rounded-full transition ${palette.dotHaloHover}`}
              >
                <span
                  className={`block rounded-full transition ${
                    hasChildren && isCollapsed
                      ? palette.dotCollapsed
                      : depth === 0
                        ? palette.dotRoot
                        : palette.dotChild
                  }`}
                />
              </button>
            </div>

            {/* Editable node content */}
            <div className="min-w-0 flex-1 pr-2">
              <AutoResizeTextarea
                value={node.text}
                placeholder={depth === 0 ? '输入大纲内容，Tab 缩进，Enter 换行...' : '输入子项内容...'}
                textClassName={`${palette.textColor} ${palette.textPlaceholder}`}
                inputRef={(el) => registerInputRef(node.id, el)}
                onChange={(val) => onUpdateNodes(updateNodeText(doc.nodes, node.id, val))}
                onKeyDown={(e) => handleKeyDown(node, e)}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={() => {
                  composingRef.current = false;
                }}
              />
            </div>

            {/* Quick delete on hover */}
            <button
              type="button"
              onClick={() => {
                const res = deleteNode(doc.nodes, node.id, focusNodeId);
                onUpdateNodes(res.nodes);
                scheduleFocus(res.focusId);
              }}
              title="删除该节点"
              className={`mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-0 transition group-hover:opacity-100 hover:text-rose-500 ${palette.iconMuted}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>

          {/* Children subtree with indent guide */}
          {hasChildren && !isCollapsed && (
            <div className={`ml-[27px] border-l pl-3 transition-colors ${palette.guideLine}`}>
              {renderNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <div className={`flex h-full flex-col transition-colors duration-200 ${palette.containerBg}`}>
      <div className="flex-1 overflow-y-auto px-6 py-7 sm:px-10">
        <div className="mx-auto max-w-3xl">
          {/* Focus banner */}
          {focusedNode && (
            <div
              className={`mb-4 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs ${palette.focusBanner}`}
            >
              <span>当前处于节点聚焦视图 -- 切到结构图或导出时仅处理该子树</span>
              <button
                type="button"
                onClick={() => onFocusNode(null)}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${palette.focusButton}`}
              >
                <ArrowLeft className="h-3 w-3" />
                退出聚焦
              </button>
            </div>
          )}

          {/* Document or focused node title + fold actions */}
          <div className={`mb-5 flex items-start justify-between gap-4 border-b pb-4 ${palette.titleBorder}`}>
            {focusedNode ? (
              <input
                type="text"
                value={focusedNode.text}
                onChange={(e) =>
                  onUpdateNodes(updateNodeText(doc.nodes, focusedNode.id, e.target.value))
                }
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddBottomNode();
                  }
                }}
                placeholder="输入聚焦主题..."
                className={`w-full bg-transparent text-2xl font-bold tracking-tight focus:outline-none ${palette.titleColor} ${palette.titlePlaceholder}`}
              />
            ) : (
              <input
                type="text"
                value={doc.title}
                onChange={(e) => onRenameDoc(e.target.value)}
                placeholder="输入笔记标题..."
                className={`w-full bg-transparent text-2xl font-bold tracking-tight focus:outline-none ${palette.titleColor} ${palette.titlePlaceholder}`}
              />
            )}

            <div className="flex shrink-0 items-center gap-1 pt-1">
              <button
                type="button"
                onClick={() => onUpdateNodes(setAllCollapsed(doc.nodes, false), false)}
                title="全部展开"
                className={`rounded-md p-1.5 transition ${palette.iconMuted} ${palette.iconHover}`}
              >
                <ChevronsUpDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateNodes(setAllCollapsed(doc.nodes, true), false)}
                title="全部折叠"
                className={`rounded-md p-1.5 transition ${palette.iconMuted} ${palette.iconHover}`}
              >
                <ChevronsDownUp className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Outline list */}
          <div className="space-y-0.5">{renderNodes(scopeNodes, 0)}</div>

          {/* Add node helper */}
          <button
            type="button"
            onClick={handleAddBottomNode}
            className={`mt-4 ml-6 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition ${palette.iconMuted} ${palette.iconHover}`}
          >
            <Plus className="h-3.5 w-3.5" />
            添加节点
          </button>
        </div>
      </div>

      {/* Subtle keyboard shortcut footer (desktop only) */}
      <div className={`hidden shrink-0 items-center justify-between px-5 py-2 text-[11px] md:flex ${palette.footerBar}`}>
        <span>Enter 换行 · Tab / Shift+Tab 缩进 · 点击圆点聚焦子树 · 拖拽手柄调序</span>
        <span className="hidden sm:inline">{visibleFlat.length} 个可见节点</span>
      </div>
    </div>
  );
}
