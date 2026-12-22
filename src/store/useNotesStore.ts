import { useCallback, useEffect, useMemo, useState } from 'react';
import { createNode, generateId, parseMarkdownDocument } from '../core/markdown';
import { findNodeById, findNodePath } from '../core/outlineOps';
import { createInitialSampleDocs } from '../core/sampleDocs';
import type { DiagramThemeId, NoteDocument, OutlineNode, ViewMode } from '../core/types';

const STORAGE_KEY = 'notebook_mubu_docs_v1';
const MAX_HISTORY = 60;

interface HistoryState {
  past: OutlineNode[][];
  future: OutlineNode[][];
}

function loadInitialDocs(): NoteDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSampleDocs();
    const parsed = JSON.parse(raw) as NoteDocument[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fall back to sample docs on corrupted storage
  }
  return createInitialSampleDocs();
}

export function useNotesStore() {
  const [docs, setDocs] = useState<NoteDocument[]>(() => loadInitialDocs());
  const [activeDocId, setActiveDocId] = useState<string>(() => docs[0]?.id ?? '');
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'split' : 'outline',
  );
  const [diagramTheme, setDiagramTheme] = useState<DiagramThemeId>('fireflies-dusk');
  const [historyByDoc, setHistoryByDoc] = useState<Record<string, HistoryState>>({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [docs]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeDocId) ?? docs[0] ?? null,
    [docs, activeDocId],
  );

  useEffect(() => {
    if (!activeDoc || !focusNodeId) return;
    if (!findNodeById(activeDoc.nodes, focusNodeId)) {
      setFocusNodeId(null);
    }
  }, [activeDoc, focusNodeId]);

  const selectDoc = useCallback((id: string) => {
    setActiveDocId(id);
    setFocusNodeId(null);
  }, []);

  const createDocument = useCallback((title = '未命名笔记') => {
    const now = new Date().toISOString();
    const newDoc: NoteDocument = {
      id: generateId('doc'),
      title,
      createdAt: now,
      updatedAt: now,
      nodes: [createNode('')],
    };
    setDocs((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    setFocusNodeId(null);
    return newDoc;
  }, []);

  const importMarkdownBatch = useCallback(
    (items: Array<{ raw: string; filename?: string }>, mode: 'new-doc' | 'append-current') => {
      if (items.length === 0) return;

      const parsedDocs = items.map((item) => {
        const parsed = parseMarkdownDocument(item.raw);
        if (item.filename && parsed.title === '未命名笔记') {
          parsed.title = item.filename.replace(/\.(md|markdown|txt)$/i, '');
        }
        parsed.id = generateId('doc');
        parsed.updatedAt = new Date().toISOString();
        return parsed;
      });

      if (mode === 'append-current' && activeDoc) {
        const docId = activeDoc.id;
        const incomingNodes = parsedDocs.flatMap((d) => d.nodes);
        const existingClean =
          activeDoc.nodes.length === 1 &&
          activeDoc.nodes[0].text.trim() === '' &&
          activeDoc.nodes[0].children.length === 0
            ? []
            : activeDoc.nodes;
        const nextNodes = [...existingClean, ...incomingNodes];

        setHistoryByDoc((prev) => {
          const entry = prev[docId] ?? { past: [], future: [] };
          return {
            ...prev,
            [docId]: {
              past: [...entry.past.slice(-(MAX_HISTORY - 1)), activeDoc.nodes],
              future: [],
            },
          };
        });

        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId
              ? { ...d, nodes: nextNodes, updatedAt: new Date().toISOString() }
              : d,
          ),
        );
        setFocusNodeId(null);
        return;
      }

      setDocs((prev) => [...parsedDocs, ...prev]);
      setActiveDocId(parsedDocs[0].id);
      setFocusNodeId(null);
    },
    [activeDoc],
  );

  const deleteDocument = useCallback(
    (id: string) => {
      setDocs((prev) => {
        const remaining = prev.filter((d) => d.id !== id);
        if (remaining.length === 0) {
          const now = new Date().toISOString();
          const fresh: NoteDocument = {
            id: generateId('doc'),
            title: '未命名笔记',
            createdAt: now,
            updatedAt: now,
            nodes: [createNode('')],
          };
          setActiveDocId(fresh.id);
          return [fresh];
        }
        if (id === activeDocId) {
          setActiveDocId(remaining[0].id);
        }
        return remaining;
      });
      setFocusNodeId(null);
    },
    [activeDocId],
  );

  const renameDocument = useCallback((id: string, title: string) => {
    setDocs((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, title, updatedAt: new Date().toISOString() } : d,
      ),
    );
  }, []);

  const updateActiveNodes = useCallback(
    (nextNodes: OutlineNode[], recordHistory = true) => {
      if (!activeDoc) return;
      const docId = activeDoc.id;
      const currentNodes = activeDoc.nodes;

      if (recordHistory) {
        setHistoryByDoc((prev) => {
          const entry = prev[docId] ?? { past: [], future: [] };
          const nextPast = [...entry.past.slice(-(MAX_HISTORY - 1)), currentNodes];
          return {
            ...prev,
            [docId]: { past: nextPast, future: [] },
          };
        });
      }

      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? { ...d, nodes: nextNodes, updatedAt: new Date().toISOString() }
            : d,
        ),
      );
    },
    [activeDoc],
  );

  const canUndo = activeDoc ? (historyByDoc[activeDoc.id]?.past.length ?? 0) > 0 : false;
  const canRedo = activeDoc ? (historyByDoc[activeDoc.id]?.future.length ?? 0) > 0 : false;

  const undo = useCallback(() => {
    if (!activeDoc) return;
    const docId = activeDoc.id;
    const entry = historyByDoc[docId];
    if (!entry || entry.past.length === 0) return;

    const previous = entry.past[entry.past.length - 1];
    const nextPast = entry.past.slice(0, -1);

    setHistoryByDoc((prev) => ({
      ...prev,
      [docId]: {
        past: nextPast,
        future: [activeDoc.nodes, ...entry.future.slice(0, MAX_HISTORY - 1)],
      },
    }));

    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, nodes: previous, updatedAt: new Date().toISOString() } : d,
      ),
    );
  }, [activeDoc, historyByDoc]);

  const redo = useCallback(() => {
    if (!activeDoc) return;
    const docId = activeDoc.id;
    const entry = historyByDoc[docId];
    if (!entry || entry.future.length === 0) return;

    const next = entry.future[0];
    const nextFuture = entry.future.slice(1);

    setHistoryByDoc((prev) => ({
      ...prev,
      [docId]: {
        past: [...entry.past.slice(-(MAX_HISTORY - 1)), activeDoc.nodes],
        future: nextFuture,
      },
    }));

    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, nodes: next, updatedAt: new Date().toISOString() } : d,
      ),
    );
  }, [activeDoc, historyByDoc]);

  const breadcrumbPath = useMemo(() => {
    if (!activeDoc || !focusNodeId) return [];
    return findNodePath(activeDoc.nodes, focusNodeId) ?? [];
  }, [activeDoc, focusNodeId]);

  const focusedNode = breadcrumbPath.length > 0 ? breadcrumbPath[breadcrumbPath.length - 1] : null;

  return {
    docs,
    activeDoc,
    focusNodeId,
    focusedNode,
    breadcrumbPath,
    viewMode,
    diagramTheme,
    canUndo,
    canRedo,
    selectDoc,
    setFocusNodeId,
    setViewMode,
    setDiagramTheme,
    createDocument,
    importMarkdownBatch,
    deleteDocument,
    renameDocument,
    updateActiveNodes,
    undo,
    redo,
  };
}
