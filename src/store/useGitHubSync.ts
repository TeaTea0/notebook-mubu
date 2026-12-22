import { useCallback, useEffect, useRef, useState } from 'react';
import {
  syncNotesWithGitHub,
  testGitHubConnection,
  type ConnectionTestResult,
  type GitHubSyncConfig,
  type SyncMetadataMap,
  type SyncSummary,
} from '../core/githubSync';
import type { NoteDocument } from '../core/types';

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
  deletedDocIds: string[];
  onApplySynced: (docs: NoteDocument[], remainingDeletedIds: string[]) => void;
}) {
  const { docs, deletedDocIds, onApplySynced } = params;

  const [config, setConfig] = useState<GitHubSyncConfig>(() => loadConfig());
  const [metadata, setMetadata] = useState<SyncMetadataMap>(() => loadMeta());
  const [status, setStatus] = useState<SyncUiStatus>(() =>
    isSyncConfigured(loadConfig()) ? 'idle' : 'unconfigured',
  );
  const [lastSummary, setLastSummary] = useState<SyncSummary | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const suppressAutoSyncRef = useRef(false);
  const docsRef = useRef(docs);
  const deletedRef = useRef(deletedDocIds);
  const metaRef = useRef(metadata);
  const configRef = useRef(config);

  docsRef.current = docs;
  deletedRef.current = deletedDocIds;
  metaRef.current = metadata;
  configRef.current = config;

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
      if (inFlightRef.current) return null;

      inFlightRef.current = true;
      setStatus('syncing');
      setLastError(null);

      try {
        const result = await syncNotesWithGitHub({
          config: activeCfg,
          localDocs: docsRef.current,
          metadata: metaRef.current,
          deletedDocIds: deletedRef.current,
        });

        persistMetadata(result.metadata);
        suppressAutoSyncRef.current = true;
        onApplySynced(result.docs, result.remainingDeletedIds);
        setLastSummary(result.summary);
        setStatus(result.summary.conflicts > 0 ? 'conflict' : 'synced');
        return result.summary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '同步失败，请检查网络或令牌权限';
        setLastError(msg);
        setStatus('error');
        return null;
      } finally {
        inFlightRef.current = false;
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

  // Debounced auto-sync 3.5s after local edits
  useEffect(() => {
    if (!isSyncConfigured(config) || !config.autoSync) return;
    if (suppressAutoSyncRef.current) {
      suppressAutoSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      if (navigator.onLine !== false) {
        void runSync();
      }
    }, 3500);

    return () => window.clearTimeout(timer);
  }, [docs, deletedDocIds, config, runSync]);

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
