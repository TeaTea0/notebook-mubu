import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Focus,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  ListCollapse,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendChildToNode,
  backspaceAtStart,
  captureCollapsedState,
  deleteNode,
  expandAllInScope,
  foldToLevel,
  getNodeCapabilities,
  getScopeChildren,
  getVisibleFlatNodes,
  hasAnyCollapsedInScope,
  indentNode,
  insertNodeAfterOrSplit,
  moveNode,
  moveNodeSibling,
  outdentNode,
  restoreCollapsedState,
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

interface ContextMenuState {
  nodeId: string;
  x: number;
  y: number;
}

type FoldLevelOption = 'all' | 1 | 2 | 3;

interface FoldToggleSnapshot {
  activeLevel: FoldLevelOption;
  previousCollapsed: Record<string, boolean>;
}

interface EditorPalette {
  containerBg: string;
  titleColor: string;
  titlePlaceholder: string;
  titleBorder: string;
  textColor: string;
  textColorRoot: string;
  textPlaceholder: string;
  rowHover: string;
  rowActive: string;
  dropInside: string;
  dropLine: string;
  guideLine: string;
  iconMuted: string;
  iconHover: string;
  dotRoot: string;
  dotRootCollapsed: string;
  dotChild: string;
  dotChildCollapsed: string;
  dotHaloHover: string;
  focusBanner: string;
  focusButton: string;
  footerBar: string;
  actionBtn: string;
  actionBtnAccent: string;
}

function getEditorPalette(theme: DiagramThemeId): EditorPalette {
  if (theme === 'fireflies-dusk') {
    return {
      containerBg: 'bg-[#060712]/14',
      titleColor: 'text-[#f6f8fa] drop-shadow-[0_1px_10px_rgba(6,7,18,0.75)]',
      titlePlaceholder: 'placeholder:text-[#7c8994]',
      titleBorder: 'border-white/12',
      textColor: 'text-[#dde4eb] drop-shadow-[0_1px_6px_rgba(6,7,18,0.85)]',
      textColorRoot: 'text-[#f8fafc] drop-shadow-[0_1px_6px_rgba(6,7,18,0.85)]',
      textPlaceholder: 'placeholder:text-[#7c8994]/75',
      rowHover: 'hover:bg-[#0b1019]/42',
      rowActive: 'bg-[#0b1019]/52 ring-1 ring-[#ffd966]/22',
      dropInside: 'bg-[#ffd966]/14 ring-1 ring-[#ffd966]/45',
      dropLine: 'bg-[#ffd966]',
      guideLine: 'border-white/14 hover:border-[#ffd966]/35',
      iconMuted: 'text-[#8c99a6]',
      iconHover: 'hover:bg-white/10 hover:text-[#ffd966]',
      dotRoot:
        'h-[7px] w-[7px] bg-[#ffd966] shadow-[0_0_6px_rgba(255,217,102,0.45)] group-hover/dot:scale-125',
      dotRootCollapsed:
        'h-[6px] w-[6px] bg-[#ffd966] ring-[4px] ring-[#ffd966]/24 group-hover/dot:scale-110',
      dotChild:
        'h-[5px] w-[5px] bg-[#9aa7b4]/90 group-hover/dot:scale-125 group-hover/dot:bg-[#ffd966]',
      dotChildCollapsed:
        'h-[5px] w-[5px] bg-[#d8e1ea] ring-[4px] ring-white/15 group-hover/dot:scale-110 group-hover/dot:bg-[#ffd966]',
      dotHaloHover: 'hover:bg-white/10',
      focusBanner: 'dusk-glass-accent border text-[#f1f5f4]',
      focusButton:
        'bg-[#ffd966]/16 text-[#ffd966] ring-1 ring-[#ffd966]/35 hover:bg-[#ffd966]/25',
      footerBar: 'border-t border-white/10 bg-[#090c18]/72 text-[#bcc6ce] backdrop-blur-md',
      actionBtn:
        'border border-white/10 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/40 hover:bg-[#ffd966]/12 hover:text-[#ffd966]',
      actionBtnAccent:
        'border border-[#ffd966]/35 bg-[#ffd966]/14 text-[#ffd966] hover:bg-[#ffd966]/24',
    };
  }

  // paper
  return {
    containerBg: 'bg-[#FBF9F5]',
    titleColor: 'text-[#1C1917]',
    titlePlaceholder: 'placeholder:text-stone-300',
    titleBorder: 'border-stone-200/80',
    textColor: 'text-[#292524]',
    textColorRoot: 'text-[#1C1917]',
    textPlaceholder: 'placeholder:text-stone-400',
    rowHover: 'hover:bg-amber-900/[0.04]',
    rowActive: 'bg-orange-50/75 ring-1 ring-orange-200/80',
    dropInside: 'bg-orange-50 ring-1 ring-orange-400/70',
    dropLine: 'bg-[#C2410C]',
    guideLine: 'border-stone-300/70 hover:border-[#C2410C]/45',
    iconMuted: 'text-stone-400',
    iconHover: 'hover:bg-stone-200/70 hover:text-[#C2410C]',
    dotRoot: 'h-[7px] w-[7px] bg-[#C2410C] group-hover/dot:scale-125',
    dotRootCollapsed: 'h-[6px] w-[6px] bg-[#C2410C] ring-[4px] ring-orange-200/90 group-hover/dot:scale-110',
    dotChild:
      'h-[5px] w-[5px] bg-stone-400 group-hover/dot:scale-125 group-hover/dot:bg-[#C2410C]',
    dotChildCollapsed:
      'h-[5px] w-[5px] bg-stone-500 ring-[4px] ring-stone-300/80 group-hover/dot:scale-110 group-hover/dot:bg-[#C2410C]',
    dotHaloHover: 'hover:bg-stone-200/60',
    focusBanner: 'border border-orange-200/80 bg-orange-50/80 text-stone-900',
    focusButton: 'bg-white text-[#C2410C] ring-1 ring-orange-200 hover:bg-orange-50',
    footerBar: 'border-t border-stone-200/90 bg-[#F5F1E8]/95 text-stone-600',
    actionBtn: 'border border-stone-200 bg-white text-stone-700 hover:border-orange-300 hover:text-[#C2410C]',
    actionBtnAccent: 'border border-orange-300 bg-orange-50 text-[#C2410C] hover:bg-orange-100',
  };
}

function AutoResizeTextarea({
  value,
  placeholder,
  textClassName,
  weightClassName = 'font-normal',
  inputRef,
  onChange,
  onFocus,
  onBlur,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
}: {
  value: string;
  placeholder?: string;
  textClassName: string;
  weightClassName?: string;
  inputRef: (el: HTMLTextAreaElement | null) => void;
  onChange: (val: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
}) {
  return (
    <div className="grid min-w-0">
      <div
        aria-hidden="true"
        className={`invisible col-start-1 row-start-1 min-w-0 py-1 text-[15px] leading-6 break-words whitespace-pre-wrap ${weightClassName}`}
      >
        {value ? `${value}\u200b` : '\u200b'}
      </div>
      <textarea
        ref={inputRef}
        rows={1}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        className={`col-start-1 row-start-1 h-full w-full min-w-0 resize-none overflow-hidden bg-transparent py-1 text-[15px] leading-6 break-words focus:outline-none ${weightClassName} ${textClassName}`}
      />
    </div>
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

  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [foldMenuOpen, setFoldMenuOpen] = useState(false);
  const [foldSnapshot, setFoldSnapshot] = useState<FoldToggleSnapshot | null>(null);
  const [keyboardBarTop, setKeyboardBarTop] = useState<number | null>(null);
  const foldMenuRef = useRef<HTMLDivElement>(null);

  const isDusk = theme === 'fireflies-dusk';
  const palette = useMemo(() => getEditorPalette(theme), [theme]);

  // Clear fold-restore memory when switching document or zoom scope
  useEffect(() => {
    setFoldSnapshot(null);
    setFoldMenuOpen(false);
  }, [doc.id, focusNodeId]);

  useEffect(() => {
    if (!foldMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (foldMenuRef.current && !foldMenuRef.current.contains(e.target as Node)) {
        setFoldMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFoldMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [foldMenuOpen]);

  const handleToggleFoldLevel = useCallback(
    (level: FoldLevelOption) => {
      // Second click on the same level -> restore exact pre-fold state!
      if (foldSnapshot && foldSnapshot.activeLevel === level) {
        onUpdateNodes(restoreCollapsedState(doc.nodes, foldSnapshot.previousCollapsed), false);
        setFoldSnapshot(null);
        setFoldMenuOpen(false);
        return;
      }

      // Preserve the original state before level-folding (so switching 1 -> 2 -> 2 still restores cleanly)
      const baseSnapshot = foldSnapshot?.previousCollapsed ?? captureCollapsedState(doc.nodes);

      if (level === 'all') {
        const anyCollapsed = hasAnyCollapsedInScope(doc.nodes, focusNodeId);
        if (anyCollapsed) {
          onUpdateNodes(expandAllInScope(doc.nodes, focusNodeId), false);
          setFoldSnapshot(null);
        } else {
          onUpdateNodes(foldToLevel(doc.nodes, 1, focusNodeId), false);
          setFoldSnapshot({ activeLevel: 'all', previousCollapsed: baseSnapshot });
        }
        setFoldMenuOpen(false);
        return;
      }

      onUpdateNodes(foldToLevel(doc.nodes, level, focusNodeId), false);
      setFoldSnapshot({ activeLevel: level, previousCollapsed: baseSnapshot });
      setFoldMenuOpen(false);
    },
    [doc.nodes, focusNodeId, foldSnapshot, onUpdateNodes],
  );

  // Keyboard shortcuts matching Mubu: Cmd+Alt+1 / 2 / 3 and Cmd+Alt+0 (all)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (!((e.metaKey || e.ctrlKey) && e.altKey)) return;
      if (e.code === 'Digit1') {
        e.preventDefault();
        handleToggleFoldLevel(1);
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        handleToggleFoldLevel(2);
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        handleToggleFoldLevel(3);
      } else if (e.code === 'Digit0' || (e.shiftKey && e.code === 'Period')) {
        e.preventDefault();
        handleToggleFoldLevel('all');
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [handleToggleFoldLevel]);

  // Track iOS / mobile software keyboard via VisualViewport so the hierarchy bar floats right above it
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;

    const updateKeyboardPosition = () => {
      const isNarrow = window.innerWidth < 768;
      const occluded = window.innerHeight - (vv.height + vv.offsetTop);
      if (isNarrow && occluded > 110) {
        // Place floating bar right above the iOS keyboard & native accessory bar
        setKeyboardBarTop(Math.max(8, Math.round(vv.offsetTop + vv.height - 54)));
      } else {
        setKeyboardBarTop(null);
      }
    };

    updateKeyboardPosition();
    vv.addEventListener('resize', updateKeyboardPosition);
    vv.addEventListener('scroll', updateKeyboardPosition);
    window.addEventListener('resize', updateKeyboardPosition);
    return () => {
      vv.removeEventListener('resize', updateKeyboardPosition);
      vv.removeEventListener('scroll', updateKeyboardPosition);
      window.removeEventListener('resize', updateKeyboardPosition);
    };
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [contextMenu]);

  const scopeNodes = useMemo(
    () => getScopeChildren(doc.nodes, focusNodeId),
    [doc.nodes, focusNodeId],
  );

  const visibleFlat = useMemo(
    () => getVisibleFlatNodes(doc.nodes, focusNodeId),
    [doc.nodes, focusNodeId],
  );

  // Keep activeNodeId pointing to a valid visible node in current document
  const effectiveActiveId = useMemo(() => {
    if (activeNodeId && visibleFlat.some((item) => item.node.id === activeNodeId)) {
      return activeNodeId;
    }
    return visibleFlat[0]?.node.id ?? null;
  }, [activeNodeId, visibleFlat]);

  const activeCaps = useMemo(
    () => getNodeCapabilities(doc.nodes, effectiveActiveId, focusNodeId),
    [doc.nodes, effectiveActiveId, focusNodeId],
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
    setActiveNodeId(id);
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

  const runIndent = (id: string, keepOffset?: number) => {
    const res = indentNode(doc.nodes, id, focusNodeId);
    if (res.nodes !== doc.nodes) {
      onUpdateNodes(res.nodes);
      scheduleFocus(res.focusId, keepOffset);
    }
  };

  const runOutdent = (id: string, keepOffset?: number) => {
    const res = outdentNode(doc.nodes, id, focusNodeId);
    if (res.nodes !== doc.nodes) {
      onUpdateNodes(res.nodes);
      scheduleFocus(res.focusId, keepOffset);
    }
  };

  const runMoveSibling = (id: string, direction: 'up' | 'down', keepOffset?: number) => {
    const res = moveNodeSibling(doc.nodes, id, direction);
    if (res.nodes !== doc.nodes) {
      onUpdateNodes(res.nodes);
      scheduleFocus(res.focusId, keepOffset);
    }
  };

  const runAddChild = (parentId: string) => {
    const res = appendChildToNode(doc.nodes, parentId, '');
    onUpdateNodes(res.nodes);
    scheduleFocus(res.focusId, 0);
  };

  const handleKeyDown = (node: OutlineNode, e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }

    const isMod = e.metaKey || e.ctrlKey;
    const target = e.currentTarget;
    const selStart = target.selectionStart ?? 0;
    const selEnd = target.selectionEnd ?? 0;

    if (isMod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) onRedo();
      else onUndo();
      return;
    }

    // Cmd+] / Cmd+[ also indent / outdent (familiar Mac editor shortcut)
    if (isMod && e.key === ']') {
      e.preventDefault();
      runIndent(node.id, selStart);
      return;
    }
    if (isMod && e.key === '[') {
      e.preventDefault();
      runOutdent(node.id, selStart);
      return;
    }

    // Alt+ArrowUp / Alt+ArrowDown move sibling up/down
    if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault();
      runMoveSibling(node.id, 'up', selStart);
      return;
    }
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      runMoveSibling(node.id, 'down', selStart);
      return;
    }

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
      if (e.shiftKey) {
        runOutdent(node.id, selStart);
      } else {
        runIndent(node.id, selStart);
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

  const contextCaps = useMemo(
    () => getNodeCapabilities(doc.nodes, contextMenu?.nodeId ?? null, focusNodeId),
    [doc.nodes, contextMenu?.nodeId, focusNodeId],
  );

  const handleOpenContextMenu = (nodeId: string, e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveNodeId(nodeId);
    const menuWidth = 216;
    const menuHeight = 300;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setContextMenu({
      nodeId,
      x: Math.max(12, x),
      y: Math.max(12, y),
    });
  };

  const renderNodes = (list: OutlineNode[], depth: number) => {
    return list.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = Boolean(node.collapsed);
      const isDragging = draggingId === node.id;
      const isActiveRow = activeNodeId === node.id || contextMenu?.nodeId === node.id;
      const isDropHere = dropTarget?.targetId === node.id;
      const dropPos = isDropHere ? dropTarget.position : null;

      return (
        <div key={node.id} className="relative">
          <div
            onContextMenu={(e) => handleOpenContextMenu(node.id, e)}
            onDragOver={(e) => handleDragOver(node.id, e)}
            onDrop={(e) => handleDrop(node.id, e)}
            onDragLeave={() => {
              if (dropTarget?.targetId === node.id) setDropTarget(null);
            }}
            className={`group relative flex items-start rounded-md pr-2 transition-colors ${
              isDragging ? 'opacity-40' : ''
            } ${
              dropPos === 'inside'
                ? palette.dropInside
                : isActiveRow
                  ? palette.rowActive
                  : palette.rowHover
            }`}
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

            {/* Left controls: floating drag grip (desktop) + compact collapse chevron + zoom bullet */}
            <div className="relative flex h-8 shrink-0 items-center">
              <div
                draggable
                onDragStart={(e) => handleDragStart(node.id, e)}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDropTarget(null);
                }}
                title="拖拽调整顺序或层级"
                className={`absolute top-1 -left-3.5 hidden h-6 w-3.5 cursor-grab items-center justify-center opacity-0 transition group-hover:opacity-100 active:cursor-grabbing md:flex ${palette.iconMuted}`}
              >
                <GripVertical className="h-3 w-3" />
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!hasChildren) return;
                  setFoldSnapshot(null);
                  onUpdateNodes(toggleNodeCollapsed(doc.nodes, node.id), false);
                }}
                title={isCollapsed ? '展开子节点' : '折叠子节点'}
                className={`flex h-5 w-3.5 items-center justify-center rounded transition ${palette.iconMuted} ${palette.iconHover} ${
                  hasChildren
                    ? isCollapsed
                      ? 'opacity-55 md:opacity-40 md:group-hover:opacity-100'
                      : 'opacity-45 md:opacity-0 md:group-hover:opacity-90'
                    : 'pointer-events-none opacity-0'
                }`}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onFocusNode(node.id)}
                title="点击聚焦到该节点"
                className={`group/dot mr-1.5 flex h-5 w-4 items-center justify-center rounded-full transition ${palette.dotHaloHover}`}
              >
                <span
                  className={`block rounded-full transition ${
                    hasChildren && isCollapsed
                      ? depth === 0
                        ? palette.dotRootCollapsed
                        : palette.dotChildCollapsed
                      : depth === 0
                        ? palette.dotRoot
                        : palette.dotChild
                  }`}
                />
              </button>
            </div>

            {/* Editable node content */}
            <div className="min-w-0 flex-1">
              <AutoResizeTextarea
                value={node.text}
                placeholder={depth === 0 ? '输入大纲内容，Tab 缩进，Enter 换行...' : '输入子项内容...'}
                weightClassName={depth === 0 ? 'font-medium' : 'font-normal'}
                textClassName={`${depth === 0 ? palette.textColorRoot : palette.textColor} ${palette.textPlaceholder}`}
                inputRef={(el) => registerInputRef(node.id, el)}
                onChange={(val) => onUpdateNodes(updateNodeText(doc.nodes, node.id, val))}
                onFocus={() => setActiveNodeId(node.id)}
                onBlur={() => {
                  composingRef.current = false;
                }}
                onKeyDown={(e) => handleKeyDown(node, e)}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={() => {
                  composingRef.current = false;
                }}
              />
            </div>
          </div>

          {/* Children subtree with vertical guide aligned directly beneath parent bullet */}
          {hasChildren && !isCollapsed && (
            <div className={`ml-[21.5px] border-l pl-[6px] transition-colors ${palette.guideLine}`}>
              {renderNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <div className={`flex h-full flex-col transition-colors duration-200 ${palette.containerBg}`}>
      <div className="flex-1 overflow-auto px-5 py-6 sm:px-10 sm:py-7">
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
          <div
            className={`mb-5 flex items-start justify-between gap-4 border-b pb-4 ${palette.titleBorder}`}
          >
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

            {/* Mubu-style fold/expand level menu */}
            <div ref={foldMenuRef} className="relative shrink-0 pt-1">
              <button
                type="button"
                onClick={() => setFoldMenuOpen((o) => !o)}
                title="展开 / 折叠主题层级"
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  foldSnapshot
                    ? palette.actionBtnAccent
                    : isDusk
                      ? 'border-white/10 bg-white/5 text-[#bcc6ce] hover:border-[#ffd966]/35 hover:text-[#ffd966]'
                      : 'border-stone-200 bg-white text-stone-600 hover:border-orange-300 hover:text-[#C2410C]'
                }`}
              >
                <ListCollapse className="h-3.5 w-3.5" />
                <span>
                  {foldSnapshot && foldSnapshot.activeLevel !== 'all'
                    ? `${foldSnapshot.activeLevel} 级`
                    : '层级'}
                </span>
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>

              {foldMenuOpen && (
                <div
                  className={`absolute top-full right-0 z-40 mt-1.5 w-52 rounded-xl border p-1.5 text-xs shadow-2xl select-none ${
                    isDusk
                      ? 'border-white/15 bg-[#0e1222]/96 text-[#f1f5f4] shadow-[0_20px_50px_rgba(0,0,0,0.68)] backdrop-blur-xl'
                      : 'border-stone-200 bg-white/98 text-stone-800 shadow-xl backdrop-blur-md'
                  }`}
                >
                  <div
                    className={`px-2.5 py-1.5 text-[11px] font-medium ${
                      isDusk ? 'text-[#7c8994]' : 'text-stone-400'
                    }`}
                  >
                    展开 / 折叠主题
                  </div>
                  {(
                    [
                      { id: 'all' as const, label: '全部主题', shortcut: '⌘⌥0' },
                      { id: 1 as const, label: '1 级主题', shortcut: '⌘⌥1' },
                      { id: 2 as const, label: '2 级主题', shortcut: '⌘⌥2' },
                      { id: 3 as const, label: '3 级主题', shortcut: '⌘⌥3' },
                    ] as const
                  ).map((item) => {
                    const isActive = foldSnapshot?.activeLevel === item.id;
                    return (
                      <button
                        key={String(item.id)}
                        type="button"
                        onClick={() => handleToggleFoldLevel(item.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition ${
                          isActive
                            ? isDusk
                              ? 'bg-[#ffd966]/14 font-medium text-[#ffd966]'
                              : 'bg-orange-50 font-medium text-[#C2410C]'
                            : isDusk
                              ? 'hover:bg-white/10 hover:text-[#ffd966]'
                              : 'hover:bg-stone-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="flex h-3.5 w-3.5 items-center justify-center">
                            {isActive && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <span>{item.label}</span>
                        </span>
                        <span className="font-mono text-[10px] opacity-55">
                          {isActive ? '再点恢复' : item.shortcut}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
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

      {/* Hierarchy & order toolbar: docks at bottom normally, floats right above iOS keyboard when typing */}
      <div
        style={
          keyboardBarTop !== null
            ? { position: 'fixed', top: `${keyboardBarTop}px`, left: '10px', right: '10px', zIndex: 45 }
            : undefined
        }
        className={`flex shrink-0 items-center justify-between gap-2 px-3 py-2 sm:px-5 ${
          keyboardBarTop !== null
            ? isDusk
              ? 'rounded-2xl border border-white/15 bg-[#0e1222]/94 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-xl'
              : 'rounded-2xl border border-stone-200 bg-white/95 shadow-xl backdrop-blur-md'
            : palette.footerBar
        }`}
      >
        <div className="flex w-full items-center justify-between gap-1.5 overflow-x-auto md:w-auto md:justify-start">
          <button
            type="button"
            disabled={!effectiveActiveId || !activeCaps.canOutdent}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => effectiveActiveId && runOutdent(effectiveActiveId)}
            title="向左升级一层（Shift+Tab / Cmd+[）"
            className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${palette.actionBtn}`}
          >
            <IndentDecrease className="h-3.5 w-3.5" />
            <span>升级</span>
          </button>

          <button
            type="button"
            disabled={!effectiveActiveId || !activeCaps.canIndent}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => effectiveActiveId && runIndent(effectiveActiveId)}
            title="向右降级为子项（Tab / Cmd+]）"
            className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${palette.actionBtn}`}
          >
            <IndentIncrease className="h-3.5 w-3.5" />
            <span>降级</span>
          </button>

          <button
            type="button"
            disabled={!effectiveActiveId || !activeCaps.canMoveUp}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => effectiveActiveId && runMoveSibling(effectiveActiveId, 'up')}
            title="同级上移（Alt+↑）"
            className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${palette.actionBtn}`}
          >
            <ArrowUp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">上移</span>
          </button>

          <button
            type="button"
            disabled={!effectiveActiveId || !activeCaps.canMoveDown}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => effectiveActiveId && runMoveSibling(effectiveActiveId, 'down')}
            title="同级下移（Alt+↓）"
            className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${palette.actionBtn}`}
          >
            <ArrowDown className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">下移</span>
          </button>

          <button
            type="button"
            disabled={!effectiveActiveId}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => effectiveActiveId && runAddChild(effectiveActiveId)}
            title="在当前节点下新建子项"
            className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${palette.actionBtnAccent}`}
          >
            <CornerDownRight className="h-3.5 w-3.5" />
            <span>加子项</span>
          </button>
        </div>

        <span className="hidden shrink-0 text-[11px] opacity-65 md:inline">
          右键节点菜单 · {visibleFlat.length} 节点
        </span>
      </div>

      {/* Desktop right-click context menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className={`fixed z-50 w-52 rounded-xl border p-1.5 text-xs shadow-2xl select-none ${
            isDusk
              ? 'border-white/15 bg-[#0e1222]/96 text-[#f1f5f4] shadow-[0_20px_50px_rgba(0,0,0,0.68)] backdrop-blur-xl'
              : 'border-stone-200 bg-white/98 text-stone-800 shadow-xl backdrop-blur-md'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onFocusNode(contextMenu.nodeId);
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <Focus className="h-3.5 w-3.5 opacity-80" />
              聚焦此节点
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              runAddChild(contextMenu.nodeId);
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <CornerDownRight className="h-3.5 w-3.5 opacity-80" />
              新增子项
            </span>
          </button>

          <div className={`my-1 h-px ${isDusk ? 'bg-white/10' : 'bg-stone-200/80'}`} />

          <button
            type="button"
            disabled={!contextCaps.canOutdent}
            onClick={() => {
              runOutdent(contextMenu.nodeId);
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition disabled:cursor-not-allowed disabled:opacity-35 ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <IndentDecrease className="h-3.5 w-3.5 opacity-80" />
              升级（反缩进）
            </span>
            <span className="text-[10px] opacity-55">Shift+Tab</span>
          </button>

          <button
            type="button"
            disabled={!contextCaps.canIndent}
            onClick={() => {
              runIndent(contextMenu.nodeId);
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition disabled:cursor-not-allowed disabled:opacity-35 ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <IndentIncrease className="h-3.5 w-3.5 opacity-80" />
              降级（缩进）
            </span>
            <span className="text-[10px] opacity-55">Tab</span>
          </button>

          <button
            type="button"
            disabled={!contextCaps.canMoveUp}
            onClick={() => {
              runMoveSibling(contextMenu.nodeId, 'up');
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition disabled:cursor-not-allowed disabled:opacity-35 ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <ArrowUp className="h-3.5 w-3.5 opacity-80" />
              同级上移
            </span>
            <span className="text-[10px] opacity-55">Alt+↑</span>
          </button>

          <button
            type="button"
            disabled={!contextCaps.canMoveDown}
            onClick={() => {
              runMoveSibling(contextMenu.nodeId, 'down');
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition disabled:cursor-not-allowed disabled:opacity-35 ${
              isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <ArrowDown className="h-3.5 w-3.5 opacity-80" />
              同级下移
            </span>
            <span className="text-[10px] opacity-55">Alt+↓</span>
          </button>

          {contextCaps.hasChildren && (
            <button
              type="button"
              onClick={() => {
                onUpdateNodes(toggleNodeCollapsed(doc.nodes, contextMenu.nodeId), false);
                setContextMenu(null);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition ${
                isDusk ? 'hover:bg-white/10 hover:text-[#ffd966]' : 'hover:bg-stone-100'
              }`}
            >
              <span className="flex items-center gap-2">
                {contextCaps.isCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 opacity-80" />
                )}
                {contextCaps.isCollapsed ? '展开子节点' : '折叠子节点'}
              </span>
            </button>
          )}

          <div className={`my-1 h-px ${isDusk ? 'bg-white/10' : 'bg-stone-200/80'}`} />

          <button
            type="button"
            onClick={() => {
              const res = deleteNode(doc.nodes, contextMenu.nodeId, focusNodeId);
              onUpdateNodes(res.nodes);
              scheduleFocus(res.focusId);
              setContextMenu(null);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition ${
              isDusk
                ? 'text-rose-300 hover:bg-rose-500/20 hover:text-rose-200'
                : 'text-rose-600 hover:bg-rose-50'
            }`}
          >
            <span className="flex items-center gap-2">
              <Trash2 className="h-3.5 w-3.5" />
              删除节点
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
