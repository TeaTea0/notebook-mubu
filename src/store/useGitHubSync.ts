import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getDocumentFingerprint,
  reconcileSyncedDocsWithLiveLocal,
  syncNotesWithGitHub,
  testGitHubConnection,
  type ConnectionTestResult,
  type GitHubSyncConfig,
  type SyncMetadataMap,
  type SyncSummary,
} from '../core/githubSync';
import { serializeProjectsManifest } from '../core/projects';
import type { LifeProject, NoteDocument, ProjectBadge } from '../core/types';

const CONFIG_KEY = 'notebook_mubu_gh_config_v1';
const META_KEY = 'notebook_mubu_gh_meta_v1';

export type SyncUiStatus = 'unconfigured' | 'idle' | 'syncing' | 'synced' | 'conflict' | 'error';

const DEFAULT_CONFIG: GitHubSyncConfig = {
  owner: '',
  repo: '',
  branch: 'main',
  folder: 'notes',
  token: '',
  autoSync: true,
};

function loadConfig(): GitHubSyncConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<GitHubSyncConfig>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadMeta(): SyncMetadataMap {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SyncMetadataMap;
  } catch {
    return {};
  }
}

export function isSyncConfigured(config: GitHubSyncConfig): boolean {
  return Boolean(config.owner.trim() && config.repo.trim() && config.token.trim());
}

export function useGitHubSync(params: {
  docs: NoteDocument[];
  folders: string[];
  projects: LifeProject[];
  badges: ProjectBadge[];
  deletedDocIds: string[];
  onApplySynced: (
    docs: NoteDocument[] | undefined,
    remainingDeletedIds: string[],
    syncedFolders?: string[],
    syncedProjects?: LifeProject[],
    syncedBadges?: ProjectBadge[],
  ) => void;
}) {
  const { docs, folders, projects, badges, deletedDocIds, onApplySynced } = params;

  const [config, setConfig] = useState<GitHubSyncConfig>(() => loadConfig());
  const [metadata, setMetadata] = useState<SyncMetadataMap>(() => loadMeta());
  const [status, setStatus] = useState<SyncUiStatus>(() =>
    isSyncConfigured(loadConfig()) ? 'idle' : 'unconfigured',
  );
  const [lastSummary, setLastSummary] = useState<SyncSummary | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const pendingFollowUpRef = useRef(false);
  const followUpTimerRef = useRef<number | null>(null);
  const suppressAutoSyncRef = useRef(false);
  const lastForegroundSyncAtRef = useRef(0);
  const docsRef = useRef(docs);
  const foldersRef = useRef(folders);
  const projectsRef = useRef(projects);
  const badgesRef = useRef(badges);
  const deletedRef = useRef(deletedDocIds);
  const metaRef = useRef(metadata);
  const configRef = useRef(config);

  docsRef.current = docs;
  foldersRef.current = folders;
  projectsRef.current = projects;
  badgesRef.current = badges;
  deletedRef.current = deletedDocIds;
  metaRef.current = metadata;
  configRef.current = config;

  // Content-only change signature so UI-only fold/expand never schedules an auto-sync
  const contentChangeKey = useMemo(
    () =>
      `${docs.map((d) => `${d.id}:${getDocumentFingerprint(d)}`).join('\u0000')}|folders:${folders.join('\u0001')}|projects:${serializeProjectsManifest({ projects, badges })}|del:${deletedDocIds.join(',')}`,
    [docs, folders, projects, badges, deletedDocIds],
  );

  const persistMetadata = useCallback((next: SyncMetadataMap) => {
    setMetadata(next);
    try {
      localStorage.setItem(META_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota error
    }
  }, []);

  const saveConfig = useCallback((next: GitHubSyncConfig) => {
    const normalized: GitHubSyncConfig = {
      ...next,
      owner: next.owner.trim(),
      repo: next.repo.trim(),
      branch: next.branch.trim() || 'main',
      folder: next.folder.trim().replace(/^\/+|\/+$/g, '') || 'notes',
      token: next.token.trim(),
    };
    setConfig(normalized);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota error
    }
    setStatus(isSyncConfigured(normalized) ? 'idle' : 'unconfigured');
    setLastError(null);
    return normalized;
  }, []);

  const clearConfig = useCallback(() => {
    setConfig(DEFAULT_CONFIG);
    setMetadata({});
    setLastSummary(null);
    setLastError(null);
    setStatus('unconfigured');
    try {
      localStorage.removeItem(CONFIG_KEY);
      localStorage.removeItem(META_KEY);
    } catch {
      // Ignore storage error
    }
  }, []);

  const runSync = useCallback(
    async (overrideConfig?: GitHubSyncConfig): Promise<SyncSummary | null> => {
      const activeCfg = overrideConfig ?? configRef.current;
      if (!isSyncConfigured(activeCfg)) {
        setStatus('unconfigured');
        return null;
      }
      if (inFlightRef.current) {
        pendingFollowUpRef.current = true;
        return null;
      }

      if (followUpTimerRef.current !== null) {
        window.clearTimeout(followUpTimerRef.current);
        followUpTimerRef.current = null;
      }

      inFlightRef.current = true;
      let shouldFollowUp = false;
      setStatus('syncing');
      setLastError(null);

      try {
        // Capture pre-flight snapshots so any edits made while the network request is in flight are preserved
        const snapshotDocs = docsRef.current;
        const snapshotFolders = foldersRef.current;
        const snapshotProjects = projectsRef.current;
        const snapshotBadges = badgesRef.current;
        const snapshotDeletedIds = deletedRef.current;
        const snapshotFoldersSig = snapshotFolders.join('\u0001');
        const snapshotProjectsSig = serializeProjectsManifest({
          projects: snapshotProjects,
          badges: snapshotBadges,
        });

        // Reload freshest metadata from localStorage so multiple open tabs never use stale SHAs
        const freshMeta = loadMeta();
        const result = await syncNotesWithGitHub({
          config: activeCfg,
          localDocs: snapshotDocs,
          localFolders: snapshotFolders,
          localProjects: snapshotProjects,
          localBadges: snapshotBadges,
          metadata: Object.keys(freshMeta).length > 0 ? freshMeta : metaRef.current,
          deletedDocIds: snapshotDeletedIds,
        });

        persistMetadata(result.metadata);

        const reconciled = reconcileSyncedDocsWithLiveLocal({
          snapshotDocs,
          syncedDocs: result.docs,
          liveLocalDocs: docsRef.current,
          liveDeletedIds: deletedRef.current,
        });

        // Keep any deletions made locally while sync was in flight
        const snapshotDeletedSet = new Set(snapshotDeletedIds);
        const newInFlightDeletions = deletedRef.current.filter((id) => !snapshotDeletedSet.has(id));
        const nextDeletedIds = Array.from(
          new Set([...result.remainingDeletedIds, ...newInFlightDeletions]),
        );

        // Only overwrite folders / projects if they weren't edited locally during the in-flight request
        const liveFoldersSig = foldersRef.current.join('\u0001');
        const nextFolders =
          result.folders !== undefined &&
          liveFoldersSig === snapshotFoldersSig &&
          result.folders.join('\u0001') !== liveFoldersSig
            ? result.folders
            : undefined;

        const liveProjectsSig = serializeProjectsManifest({
          projects: projectsRef.current,
          badges: badgesRef.current,
        });
        const syncedProjectsSig =
          result.projects !== undefined || result.badges !== undefined
            ? serializeProjectsManifest({
                projects: result.projects ?? snapshotProjects,
                badges: result.badges ?? snapshotBadges,
              })
            : null;
        const applyProjects =
          syncedProjectsSig !== null &&
          liveProjectsSig === snapshotProjectsSig &&
          syncedProjectsSig !== liveProjectsSig;

        const hasAnyInFlightLocalEdits =
          reconciled.hasUnsavedInFlightChanges ||
          liveFoldersSig !== snapshotFoldersSig ||
          liveProjectsSig !== snapshotProjectsSig ||
          newInFlightDeletions.length > 0;

        if (hasAnyInFlightLocalEdits && activeCfg.autoSync) {
          shouldFollowUp = true;
        }

        const willMutateContentKey =
          reconciled.changed ||
          nextFolders !== undefined ||
          applyProjects ||
          nextDeletedIds.join(',') !== deletedRef.current.join(',');

        if (willMutateContentKey && !hasAnyInFlightLocalEdits) {
          suppressAutoSyncRef.current = true;
        }

        if (willMutateContentKey) {
          onApplySynced(
            reconciled.changed ? reconciled.docs : undefined,
            nextDeletedIds,
            nextFolders,
            applyProjects ? result.projects : undefined,
            applyProjects ? result.badges : undefined,
          );
        }

        setLastSummary(result.summary);
        setStatus(result.summary.conflicts > 0 ? 'conflict' : 'synced');
        lastForegroundSyncAtRef.current = Date.now();
        return result.summary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '同步失败，请检查网络或令牌权限';
        setLastError(msg);
        setStatus('error');
        return null;
      } finally {
        inFlightRef.current = false;
        if ((shouldFollowUp || pendingFollowUpRef.current) && configRef.current.autoSync) {
          pendingFollowUpRef.current = false;
          followUpTimerRef.current = window.setTimeout(() => {
            followUpTimerRef.current = null;
            if (!inFlightRef.current && navigator.onLine !== false) {
              void runSync();
            }
          }, 3500);
        }
      }
    },
    [onApplySynced, persistMetadata],
  );

  const testConnection = useCallback(
    async (draftConfig: GitHubSyncConfig): Promise<ConnectionTestResult> => {
      return testGitHubConnection(draftConfig);
    },
    [],
  );

  // Pull once on initial mount when already configured
  useEffect(() => {
    if (isSyncConfigured(configRef.current) && navigator.onLine !== false) {
      void runSync();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-sync 3.5s after actual content edits (ignores fold/expand)
  useEffect(() => {
    if (!isSyncConfigured(config) || !config.autoSync) return;
    if (suppressAutoSyncRef.current) {
      suppressAutoSyncRef.current = false;
      return;
    }

    if (followUpTimerRef.current !== null) {
      window.clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }

    const timer = window.setTimeout(() => {
      if (navigator.onLine !== false) {
        void runSync();
      }
    }, 3500);

    return () => window.clearTimeout(timer);
  }, [contentChangeKey, config, runSync]);

  // Clean up any scheduled follow-up sync timer on unmount
  useEffect(() => {
    return () => {
      if (followUpTimerRef.current !== null) {
        window.clearTimeout(followUpTimerRef.current);
      }
    };
  }, []);

  // Pull latest remote changes when returning to the app (crucial for iPhone PWA background resume!)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!isSyncConfigured(configRef.current) || !configRef.current.autoSync) return;
      if (navigator.onLine === false) return;
      if (Date.now() - lastForegroundSyncAtRef.current < 15000) return;
      void runSync();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [runSync]);

  // Re-sync automatically when device returns online
  useEffect(() => {
    const handleOnline = () => {
      if (isSyncConfigured(configRef.current) && configRef.current.autoSync) {
        void runSync();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [runSync]);

  // Cmd+S / Ctrl+S shortcut triggers immediate sync when configured
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isSyncConfigured(configRef.current)) {
          void runSync();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [runSync]);

  return {
    config,
    configured: isSyncConfigured(config),
    status,
    lastSummary,
    lastError,
    saveConfig,
    clearConfig,
    testConnection,
    runSync,
  };
}
