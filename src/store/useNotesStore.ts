import { useCallback, useEffect, useMemo, useState } from 'react';
import { createNode, generateId, parseMarkdownDocument } from '../core/markdown';
import { findNodeById, findNodePath } from '../core/outlineOps';
import {
  LIFE_PROJECTS_FOLDER,
  appendProgressLogToNodes,
  clampProgress,
  createBadgeRecord,
  createLifeProjectOutlineNodes,
  createProjectRecord,
  parseProjectsManifest,
  serializeProjectsManifest,
} from '../core/projects';
import { createInitialSampleDocs } from '../core/sampleDocs';
import type {
  BadgeIconId,
  DiagramThemeId,
  LifeProject,
  NoteDocument,
  OutlineNode,
  ProjectBadge,
  ProjectStatus,
  ViewMode,
} from '../core/types';

const STORAGE_KEY = 'notebook_mubu_docs_v1';
const DELETED_IDS_KEY = 'notebook_mubu_deleted_ids_v1';
const FOLDERS_KEY = 'notebook_mubu_folders_v1';
const PROJECTS_KEY = 'notebook_mubu_projects_v1';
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

function loadDeletedIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadCustomFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed)
      ? parsed.map((f) => String(f).trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function loadProjectsState(): { projects: LifeProject[]; badges: ProjectBadge[] } {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return { projects: [], badges: [] };
    const parsed = parseProjectsManifest(raw);
    return { projects: parsed.projects, badges: parsed.badges };
  } catch {
    return { projects: [], badges: [] };
  }
}

export function useNotesStore() {
  const [docs, setDocs] = useState<NoteDocument[]>(() => loadInitialDocs());
  const [customFolders, setCustomFolders] = useState<string[]>(() => loadCustomFolders());
  const [projectsState, setProjectsState] = useState<{
    projects: LifeProject[];
    badges: ProjectBadge[];
  }>(() => loadProjectsState());
  const [deletedDocIds, setDeletedDocIds] = useState<string[]>(() => loadDeletedIds());
  const [activeDocId, setActiveDocId] = useState<string>(() => docs[0]?.id ?? '');
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('outline');
  const [diagramTheme, setDiagramTheme] = useState<DiagramThemeId>('fireflies-dusk');
  const [historyByDoc, setHistoryByDoc] = useState<Record<string, HistoryState>>({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [docs]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(customFolders));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [customFolders]);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_KEY, serializeProjectsManifest(projectsState));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [projectsState]);

  useEffect(() => {
    try {
      localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(deletedDocIds));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [deletedDocIds]);

  // Unified folder list: explicit custom folders + any folder present in synced documents
  const folders = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const f of customFolders) {
      const clean = f.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    for (const doc of docs) {
      const clean = doc.folder?.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    return list;
  }, [customFolders, docs]);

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

  const createDocument = useCallback((title = '未命名笔记', folder?: string) => {
    const now = new Date().toISOString();
    const cleanFolder = folder?.trim() || undefined;
    const newDoc: NoteDocument = {
      id: generateId('doc'),
      title,
      ...(cleanFolder ? { folder: cleanFolder } : {}),
      createdAt: now,
      updatedAt: now,
      nodes: [createNode('')],
    };
    setDocs((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    setFocusNodeId(null);
    return newDoc;
  }, []);

  const createFolder = useCallback((name: string): string | null => {
    const clean = name.trim();
    if (!clean) return null;
    setCustomFolders((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    return clean;
  }, []);

  const renameFolder = useCallback((oldName: string, newName: string) => {
    const cleanNew = newName.trim();
    if (!cleanNew || cleanNew === oldName) return;
    const now = new Date().toISOString();
    setCustomFolders((prev) => {
      const mapped = prev.map((f) => (f === oldName ? cleanNew : f));
      if (!mapped.includes(cleanNew)) mapped.push(cleanNew);
      return Array.from(new Set(mapped));
    });
    setDocs((prev) =>
      prev.map((d) =>
        d.folder === oldName ? { ...d, folder: cleanNew, updatedAt: now } : d,
      ),
    );
  }, []);

  const deleteFolder = useCallback((name: string) => {
    const now = new Date().toISOString();
    setCustomFolders((prev) => prev.filter((f) => f !== name));
    setDocs((prev) =>
      prev.map((d) => {
        if (d.folder !== name) return d;
        const next = { ...d, updatedAt: now };
        delete next.folder;
        return next;
      }),
    );
  }, []);

  const moveDocumentToFolder = useCallback((docId: string, folder?: string) => {
    const clean = folder?.trim() || undefined;
    const now = new Date().toISOString();
    if (clean) {
      setCustomFolders((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    }
    setDocs((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        if ((d.folder?.trim() || undefined) === clean) return d;
        const next: NoteDocument = { ...d, updatedAt: now };
        if (clean) {
          next.folder = clean;
        } else {
          delete next.folder;
        }
        return next;
      }),
    );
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

  const quickCapture = useCallback(
    (rawText: string, target: 'inbox' | 'active'): string | null => {
      const lines = rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 0) return null;

      const newNodes = lines.map((line) => createNode(line));
      const now = new Date().toISOString();

      if (target === 'active' && activeDoc) {
        const existingClean =
          activeDoc.nodes.length === 1 &&
          activeDoc.nodes[0].text.trim() === '' &&
          activeDoc.nodes[0].children.length === 0
            ? []
            : activeDoc.nodes;
        setDocs((prev) =>
          prev.map((d) =>
            d.id === activeDoc.id
              ? { ...d, nodes: [...newNodes, ...existingClean], updatedAt: now }
              : d,
          ),
        );
        return activeDoc.id;
      }

      const existingInbox = docs.find((d) => d.title === '灵感收件箱');
      if (existingInbox) {
        const existingClean =
          existingInbox.nodes.length === 1 &&
          existingInbox.nodes[0].text.trim() === '' &&
          existingInbox.nodes[0].children.length === 0
            ? []
            : existingInbox.nodes;
        setDocs((prev) =>
          prev.map((d) =>
            d.id === existingInbox.id
              ? { ...d, nodes: [...newNodes, ...existingClean], updatedAt: now }
              : d,
          ),
        );
        return existingInbox.id;
      }

      const inboxDoc: NoteDocument = {
        id: generateId('doc'),
        title: '灵感收件箱',
        createdAt: now,
        updatedAt: now,
        nodes: newNodes,
      };
      setDocs((prev) => [inboxDoc, ...prev]);
      return inboxDoc.id;
    },
    [activeDoc, docs],
  );

  const openOrCreateInbox = useCallback(() => {
    const existing = docs.find((d) => d.title === '灵感收件箱');
    if (existing) {
      setActiveDocId(existing.id);
      setFocusNodeId(null);
      return existing.id;
    }
    const now = new Date().toISOString();
    const inboxDoc: NoteDocument = {
      id: generateId('doc'),
      title: '灵感收件箱',
      createdAt: now,
      updatedAt: now,
      nodes: [createNode('')],
    };
    setDocs((prev) => [inboxDoc, ...prev]);
    setActiveDocId(inboxDoc.id);
    setFocusNodeId(null);
    return inboxDoc.id;
  }, [docs]);

  const deleteDocument = useCallback(
    (id: string) => {
      setDeletedDocIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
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
            ? {
                ...d,
                nodes: nextNodes,
                updatedAt: recordHistory ? new Date().toISOString() : d.updatedAt,
              }
            : d,
        ),
      );
    },
    [activeDoc],
  );

  const applySyncedDocs = useCallback(
    (
      syncedDocs: NoteDocument[] | undefined,
      remainingDeletedIds: string[],
      syncedFolders?: string[],
      syncedProjects?: LifeProject[],
      syncedBadges?: ProjectBadge[],
    ) => {
      setDeletedDocIds(remainingDeletedIds);
      if (syncedFolders !== undefined) {
        setCustomFolders(syncedFolders);
      }
      if (syncedProjects !== undefined || syncedBadges !== undefined) {
        setProjectsState((prev) => ({
          projects: syncedProjects ?? prev.projects,
          badges: syncedBadges ?? prev.badges,
        }));
      }
      if (!syncedDocs || syncedDocs.length === 0) return;

      setDocs(syncedDocs);
      setActiveDocId((curr) =>
        syncedDocs.some((d) => d.id === curr) ? curr : syncedDocs[0].id,
      );
    },
    [],
  );

  const createLifeProject = useCallback((params: { title: string; goal?: string }) => {
    const title = params.title.trim() || '未命名人生项目';
    const goal = params.goal?.trim() ?? '';
    const now = new Date().toISOString();
    const docId = generateId('doc');

    const newDoc: NoteDocument = {
      id: docId,
      title,
      folder: LIFE_PROJECTS_FOLDER,
      createdAt: now,
      updatedAt: now,
      nodes: createLifeProjectOutlineNodes(goal),
    };

    const project = createProjectRecord({ title, docId, goal, now });

    setCustomFolders((prev) =>
      prev.includes(LIFE_PROJECTS_FOLDER) ? prev : [...prev, LIFE_PROJECTS_FOLDER],
    );
    setDocs((prev) => [newDoc, ...prev]);
    setProjectsState((prev) => ({
      ...prev,
      projects: [project, ...prev.projects],
    }));

    return project;
  }, []);

  const updateLifeProject = useCallback(
    (
      projectId: string,
      patch: Partial<Pick<LifeProject, 'title' | 'goal' | 'status' | 'progress' | 'currentBlocker'>>,
    ) => {
      const now = new Date().toISOString();
      setProjectsState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const nextStatus: ProjectStatus = patch.status ?? p.status;
          const nextProgress =
            patch.progress !== undefined
              ? clampProgress(patch.progress)
              : nextStatus === 'completed'
                ? 100
                : p.progress;
          const nextBlocker =
            patch.currentBlocker !== undefined
              ? patch.currentBlocker.trim() || undefined
              : p.currentBlocker;
          const updated: LifeProject = {
            ...p,
            title: patch.title !== undefined ? patch.title.trim() || p.title : p.title,
            goal: patch.goal !== undefined ? patch.goal.trim() : p.goal,
            status: nextStatus,
            progress: nextProgress,
            updatedAt: now,
            lastProgressAt:
              patch.progress !== undefined && nextProgress > p.progress ? now : p.lastProgressAt,
          };
          if (nextBlocker) {
            updated.currentBlocker = nextBlocker;
          } else {
            delete updated.currentBlocker;
          }
          return updated;
        }),
      }));
    },
    [],
  );

  const logProjectProgress = useCallback(
    (projectId: string, entryText: string, nextProgress?: number) => {
      const clean = entryText.trim();
      const target = projectsState.projects.find((p) => p.id === projectId);
      if (!target) return;
      const now = new Date().toISOString();

      if (clean) {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === target.docId
              ? {
                  ...d,
                  nodes: appendProgressLogToNodes(d.nodes, clean),
                  updatedAt: now,
                }
              : d,
          ),
        );
      }

      setProjectsState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const resolvedProgress =
            nextProgress !== undefined ? clampProgress(nextProgress) : p.progress;
          return {
            ...p,
            progress: resolvedProgress,
            status: resolvedProgress >= 100 ? 'completed' : p.status === 'paused' ? 'active' : p.status,
            updatedAt: now,
            lastProgressAt: now,
          };
        }),
      }));
    },
    [projectsState.projects],
  );

  const deleteLifeProject = useCallback((projectId: string) => {
    // Only removes the project card; preserves the underlying .md note safely
    setProjectsState((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== projectId),
    }));
  }, []);

  const awardBadge = useCallback(
    (params: { title: string; reason: string; projectId?: string; icon?: BadgeIconId }) => {
      const badge = createBadgeRecord(params);
      setProjectsState((prev) => ({
        ...prev,
        badges: [badge, ...prev.badges],
      }));
      return badge;
    },
    [],
  );

  const deleteBadge = useCallback((badgeId: string) => {
    setProjectsState((prev) => ({
      ...prev,
      badges: prev.badges.filter((b) => b.id !== badgeId),
    }));
  }, []);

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
    folders,
    projects: projectsState.projects,
    badges: projectsState.badges,
    deletedDocIds,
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
    createFolder,
    renameFolder,
    deleteFolder,
    moveDocumentToFolder,
    importMarkdownBatch,
    quickCapture,
    openOrCreateInbox,
    deleteDocument,
    renameDocument,
    updateActiveNodes,
    applySyncedDocs,
    createLifeProject,
    updateLifeProject,
    logProjectProgress,
    deleteLifeProject,
    awardBadge,
    deleteBadge,
    undo,
    redo,
  };
}
