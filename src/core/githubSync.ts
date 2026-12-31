import {
  generateId,
  parseMarkdownDocument,
  serializeMarkdownDocument,
  serializeNodesAsList,
} from './markdown';
import {
  mergeProjectsManifest,
  parseProjectsManifest,
  serializeProjectsManifest,
} from './projects';
import type { LifeProject, NoteDocument, OutlineNode, ProjectBadge } from './types';

export interface GitHubSyncConfig {
  owner: string;
  repo: string;
  branch: string;
  folder: string;
  token: string;
  autoSync: boolean;
}

export interface SyncFileMeta {
  path: string;
  sha: string;
  lastSyncedContent: string;
}

export type SyncMetadataMap = Record<string, SyncFileMeta>;

export interface SyncSummary {
  pulled: number;
  pushed: number;
  deletedRemote: number;
  conflicts: number;
  skipped: number;
  syncedAt: string;
}

export interface SyncRunResult {
  docs: NoteDocument[];
  folders?: string[];
  projects?: LifeProject[];
  badges?: ProjectBadge[];
  metadata: SyncMetadataMap;
  remainingDeletedIds: string[];
  summary: SyncSummary;
}

const FOLDERS_META_KEY = '__folders__';
const PROJECTS_META_KEY = '__projects__';

function parseFoldersManifest(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as { folders?: unknown };
    if (Array.isArray(parsed?.folders)) {
      return dedupeFolders(parsed.folders.map((f) => String(f)));
    }
  } catch {
    // Ignore malformed folder manifest
  }
  return [];
}

function dedupeFolders(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function serializeFoldersManifest(folders: string[]): string {
  return `${JSON.stringify({ folders: dedupeFolders(folders) }, null, 2)}\n`;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  defaultBranch?: string;
  isPrivate?: boolean;
  fullName?: string;
}

export class GitHubApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUtf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function normalizeFolder(folder: string): string {
  return folder.trim().replace(/^\/+|\/+$/g, '') || 'notes';
}

export function buildRemoteFilePath(folder: string, doc: NoteDocument): string {
  const cleanFolder = normalizeFolder(folder);
  const safeTitle = (doc.title || 'untitled')
    .trim()
    .replace(/[\\/:*?"<>|#%]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 36);
  const shortId = doc.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-12) || 'note';
  return `${cleanFolder}/${safeTitle || 'note'}--${shortId}.md`;
}

function encodeGitHubPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

function formatGitHubError(status: number, detail?: string, contextPath?: string): string {
  if (status === 401) return 'Token 无效或已过期，请检查 Fine-grained Token';
  if (status === 403) return '权限不足：请确认 Token 已授予该仓库 Contents 读写权限';
  if (status === 404) {
    if (contextPath) {
      return `远端文件或分支路径不存在（${contextPath}${detail ? `：${detail}` : ''}）`;
    }
    return '仓库或路径不存在，请检查用户名、仓库名及 Token 授权范围';
  }
  if (status === 409) return '远端文件已被另一端修改，触发冲突保护';
  return detail
    ? `GitHub 接口请求失败（HTTP ${status}：${detail}）`
    : `GitHub 接口请求失败（HTTP ${status}）`;
}

async function readErrorDetail(res: Response): Promise<string | undefined> {
  try {
    const data = (await res.json()) as { message?: string };
    return data?.message;
  } catch {
    return undefined;
  }
}

function getDocShortId(docId: string): string {
  return docId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-12) || 'note';
}

function isUntouchedSampleDoc(doc: NoteDocument): boolean {
  return (
    (doc.id === 'doc_welcome_guide' || doc.id === 'doc_product_roadmap') &&
    doc.updatedAt === '2026-12-22T11:30:00.000Z'
  );
}

/**
 * Semantic content fingerprint ignoring volatile frontmatter timestamps (updatedAt / createdAt)
 * and YAML quoting styles, so UI-only actions (like fold/expand) never cause false conflicts.
 */
export function getDocumentFingerprint(doc: NoteDocument): string {
  const folder = doc.folder?.trim() ?? '';
  return `${folder}\n${doc.title.trim()}\n${serializeNodesAsList(doc.nodes)}`;
}

export function getMarkdownFingerprint(rawMarkdown: string): string {
  return getDocumentFingerprint(parseMarkdownDocument(rawMarkdown));
}

export async function testGitHubConnection(
  config: GitHubSyncConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<ConnectionTestResult> {
  const owner = config.owner.trim();
  const repo = config.repo.trim();
  const token = config.token.trim();

  if (!owner || !repo || !token) {
    return { ok: false, message: '请先填写 GitHub 用户名、仓库名和 Token' };
  }

  if (owner.includes('@')) {
    return {
      ok: false,
      message: '第一栏请填写 GitHub 用户名（如地址栏 github.com/后面的名字），不能填邮箱',
    };
  }

  try {
    const res = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}?_t=${Date.now()}`,
      { headers: buildHeaders(token), cache: 'no-store' },
    );

    if (!res.ok) {
      return { ok: false, message: formatGitHubError(res.status) };
    }

    const data = (await res.json()) as {
      full_name?: string;
      default_branch?: string;
      private?: boolean;
      permissions?: { push?: boolean };
    };

    if (data.permissions && data.permissions.push === false) {
      return { ok: false, message: '当前 Token 仅有只读权限，请将 Contents 设为 Read and write' };
    }

    return {
      ok: true,
      message: `连接成功：${data.full_name ?? `${owner}/${repo}`}（${data.private ? '私有仓库' : '公开仓库'}）`,
      defaultBranch: data.default_branch || 'main',
      isPrivate: Boolean(data.private),
      fullName: data.full_name,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络连接失败';
    return { ok: false, message: `无法连接 GitHub（请检查网络环境）：${msg}` };
  }
}

interface RemoteFileEntry {
  name: string;
  path: string;
  sha: string;
  type: string;
}

async function listRemoteFolderFiles(
  config: GitHubSyncConfig,
  fetchImpl: typeof fetch,
): Promise<RemoteFileEntry[]> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const folder = encodeGitHubPath(normalizeFolder(config.folder));
  const branch = encodeURIComponent(config.branch.trim() || 'main');

  const res = await fetchImpl(
    `https://api.github.com/repos/${owner}/${repo}/contents/${folder}?ref=${branch}&_t=${Date.now()}`,
    { headers: buildHeaders(config.token), cache: 'no-store' },
  );

  // Brand-new repository without notes/ folder yet
  if (res.status === 404) {
    return [];
  }

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new GitHubApiError(res.status, formatGitHubError(res.status, detail));
  }

  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) return [];

  return (data as RemoteFileEntry[]).filter((item) => item.type === 'file');
}

async function fetchRemoteFileContent(
  config: GitHubSyncConfig,
  path: string,
  fetchImpl: typeof fetch,
): Promise<{ content: string; sha: string } | null> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const branch = encodeURIComponent(config.branch.trim() || 'main');

  const res = await fetchImpl(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodeGitHubPath(path)}?ref=${branch}&_t=${Date.now()}`,
    { headers: buildHeaders(config.token), cache: 'no-store' },
  );

  // File was deleted between directory listing and content fetch (e.g. concurrent delete)
  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new GitHubApiError(res.status, formatGitHubError(res.status, detail, path));
  }

  const data = (await res.json()) as { content?: string; sha: string };
  return {
    content: data.content ? base64ToUtf8(data.content) : '',
    sha: data.sha,
  };
}

async function putRemoteFile(
  config: GitHubSyncConfig,
  path: string,
  content: string,
  message: string,
  sha: string | undefined,
  fetchImpl: typeof fetch,
): Promise<{ sha: string; path: string }> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  const body: Record<string, string> = {
    message,
    content: utf8ToBase64(content),
    branch: config.branch.trim() || 'main',
  };
  if (sha) {
    body.sha = sha;
  }

  const res = await fetchImpl(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodeGitHubPath(path)}`,
    {
      method: 'PUT',
      headers: buildHeaders(config.token),
      body: JSON.stringify(body),
    },
  );

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new GitHubApiError(res.status, formatGitHubError(res.status, detail, path));
  }

  const data = (await res.json()) as { content: { sha: string; path: string } };
  return { sha: data.content.sha, path: data.content.path };
}

async function deleteRemoteFile(
  config: GitHubSyncConfig,
  path: string,
  sha: string,
  message: string,
  fetchImpl: typeof fetch,
): Promise<void> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  const res = await fetchImpl(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodeGitHubPath(path)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(config.token),
      body: JSON.stringify({
        message,
        sha,
        branch: config.branch.trim() || 'main',
      }),
    },
  );

  if (!res.ok && res.status !== 404) {
    throw new GitHubApiError(res.status, formatGitHubError(res.status));
  }
}

function formatConflictStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function syncNotesWithGitHub(params: {
  config: GitHubSyncConfig;
  localDocs: NoteDocument[];
  localFolders?: string[];
  localProjects?: LifeProject[];
  localBadges?: ProjectBadge[];
  metadata: SyncMetadataMap;
  deletedDocIds?: string[];
  fetchImpl?: typeof fetch;
}): Promise<SyncRunResult> {
  const {
    config,
    localDocs,
    localFolders,
    localProjects,
    localBadges,
    metadata,
    deletedDocIds = [],
    fetchImpl = fetch,
  } = params;

  const allRemoteFiles = await listRemoteFolderFiles(config, fetchImpl);
  const foldersManifestPath = `${normalizeFolder(config.folder)}/_folders.json`;
  const projectsManifestPath = `${normalizeFolder(config.folder)}/_projects.json`;
  const remoteFoldersEntry = allRemoteFiles.find((item) => item.path === foldersManifestPath);
  const remoteProjectsEntry = allRemoteFiles.find((item) => item.path === projectsManifestPath);
  const remoteEntries = allRemoteFiles.filter((item) => item.name.toLowerCase().endsWith('.md'));
  const remoteByPath = new Map(remoteEntries.map((entry) => [entry.path, entry]));

  const nextMetadata: SyncMetadataMap = { ...metadata };
  const docsById = new Map<string, NoteDocument>(localDocs.map((d) => [d.id, d]));
  const handledRemotePaths = new Set<string>();
  const deletedSet = new Set(deletedDocIds);
  const remainingDeletedIds: string[] = [];

  const summary: SyncSummary = {
    pulled: 0,
    pushed: 0,
    deletedRemote: 0,
    conflicts: 0,
    skipped: 0,
    syncedAt: new Date().toISOString(),
  };

  // 1. Process explicit local deletions safely (never delete if remote changed!)
  for (const deletedId of deletedSet) {
    const meta = nextMetadata[deletedId];
    if (!meta) continue;
    const remoteEntry = remoteByPath.get(meta.path);
    if (!remoteEntry) {
      delete nextMetadata[deletedId];
      continue;
    }

    if (remoteEntry.sha === meta.sha) {
      await deleteRemoteFile(
        config,
        meta.path,
        remoteEntry.sha,
        `delete: remove note ${deletedId}`,
        fetchImpl,
      );
      handledRemotePaths.add(meta.path);
      delete nextMetadata[deletedId];
      summary.deletedRemote += 1;
    } else {
      // Remote was modified on another device -> restore it instead of deleting!
      const remoteFile = await fetchRemoteFileContent(config, remoteEntry.path, fetchImpl);
      handledRemotePaths.add(remoteEntry.path);
      if (!remoteFile) {
        delete nextMetadata[deletedId];
        continue;
      }
      const restored = parseMarkdownDocument(remoteFile.content, deletedId);
      docsById.set(restored.id, restored);
      nextMetadata[restored.id] = {
        path: remoteEntry.path,
        sha: remoteFile.sha,
        lastSyncedContent: remoteFile.content,
      };
      summary.pulled += 1;
    }
  }

  // 2. Process all local documents
  const conflictCopies: NoteDocument[] = [];

  for (const localDoc of localDocs) {
    const meta = nextMetadata[localDoc.id];
    const localSerialized = serializeMarkdownDocument(localDoc);
    const localFingerprint = getDocumentFingerprint(localDoc);
    const lastSyncedFingerprint = meta ? getMarkdownFingerprint(meta.lastSyncedContent) : null;
    const knownPath = meta?.path;
    const candidatePath = buildRemoteFilePath(config.folder, localDoc);
    const shortIdSuffix = `--${getDocShortId(localDoc.id)}.md`;
    const remoteEntry =
      (knownPath ? remoteByPath.get(knownPath) : undefined) ??
      remoteByPath.get(candidatePath) ??
      remoteEntries.find(
        (entry) => !handledRemotePaths.has(entry.path) && entry.path.endsWith(shortIdSuffix),
      );

    if (remoteEntry) {
      handledRemotePaths.add(remoteEntry.path);
      const localDirty = !meta || localFingerprint !== lastSyncedFingerprint;
      const remoteChanged = !meta || remoteEntry.sha !== meta.sha;

      if (!localDirty && !remoteChanged) {
        summary.skipped += 1;
        continue;
      }

      if (localDirty && !remoteChanged) {
        try {
          const putRes = await putRemoteFile(
            config,
            remoteEntry.path,
            localSerialized,
            `sync: update ${localDoc.title || localDoc.id}`,
            remoteEntry.sha,
            fetchImpl,
          );
          nextMetadata[localDoc.id] = {
            path: putRes.path,
            sha: putRes.sha,
            lastSyncedContent: localSerialized,
          };
          summary.pushed += 1;
          continue;
        } catch (err) {
          // If 409/422 race occurred, fall through to safe conflict handling below
          if (!(err instanceof GitHubApiError && (err.status === 409 || err.status === 422))) {
            throw err;
          }
        }
      }

      if (!localDirty && remoteChanged) {
        const remoteFile = await fetchRemoteFileContent(config, remoteEntry.path, fetchImpl);
        if (!remoteFile) {
          // File vanished on remote cleanly while local was unmodified
          docsById.delete(localDoc.id);
          delete nextMetadata[localDoc.id];
          summary.pulled += 1;
          continue;
        }
        const parsed = parseMarkdownDocument(remoteFile.content, localDoc.id);
        docsById.set(localDoc.id, { ...parsed, id: localDoc.id });
        nextMetadata[localDoc.id] = {
          path: remoteEntry.path,
          sha: remoteFile.sha,
          lastSyncedContent: remoteFile.content,
        };
        summary.pulled += 1;
        continue;
      }

      // First sync on a second device (no meta yet) OR both local & remote changed
      const remoteFile = await fetchRemoteFileContent(config, remoteEntry.path, fetchImpl);
      if (!remoteFile) {
        // Vanished on remote while local has content -> push fresh copy
        const putRes = await putRemoteFile(
          config,
          remoteEntry.path,
          localSerialized,
          `sync: restore ${localDoc.title || localDoc.id}`,
          undefined,
          fetchImpl,
        );
        nextMetadata[localDoc.id] = {
          path: putRes.path,
          sha: putRes.sha,
          lastSyncedContent: localSerialized,
        };
        summary.pushed += 1;
        continue;
      }
      const remoteFingerprint = getMarkdownFingerprint(remoteFile.content);
      if (remoteFingerprint === localFingerprint) {
        nextMetadata[localDoc.id] = {
          path: remoteEntry.path,
          sha: remoteFile.sha,
          lastSyncedContent: remoteFile.content,
        };
        summary.skipped += 1;
        continue;
      }

      // Untouched default sample doc on a newly connected device -> pull remote cleanly
      if (!meta && isUntouchedSampleDoc(localDoc)) {
        const parsed = parseMarkdownDocument(remoteFile.content, localDoc.id);
        docsById.set(localDoc.id, { ...parsed, id: localDoc.id });
        nextMetadata[localDoc.id] = {
          path: remoteEntry.path,
          sha: remoteFile.sha,
          lastSyncedContent: remoteFile.content,
        };
        summary.pulled += 1;
        continue;
      }

      // Real conflict -> SAFE CONFLICT COPY (never silently overwrite!)
      const remoteDoc = parseMarkdownDocument(remoteFile.content, localDoc.id);
      docsById.set(localDoc.id, { ...remoteDoc, id: localDoc.id });
      nextMetadata[localDoc.id] = {
        path: remoteEntry.path,
        sha: remoteFile.sha,
        lastSyncedContent: remoteFile.content,
      };

      const conflictId = generateId('doc');
      const now = new Date();
      const baseTitle = (localDoc.title || '未命名笔记').replace(/（冲突副本[^）]*）$/, '');
      const conflictDoc: NoteDocument = {
        ...localDoc,
        id: conflictId,
        title: `${baseTitle}（冲突副本 ${formatConflictStamp(now)}）`,
        updatedAt: now.toISOString(),
      };
      const conflictContent = serializeMarkdownDocument(conflictDoc);
      const conflictPath = buildRemoteFilePath(config.folder, conflictDoc);
      const putConflict = await putRemoteFile(
        config,
        conflictPath,
        conflictContent,
        `conflict: preserve local copy of ${localDoc.title || localDoc.id}`,
        undefined,
        fetchImpl,
      );
      conflictCopies.push(conflictDoc);
      nextMetadata[conflictId] = {
        path: putConflict.path,
        sha: putConflict.sha,
        lastSyncedContent: conflictContent,
      };
      summary.conflicts += 1;
      continue;
    }

    // Previously synced file was deleted remotely while local stayed clean
    if (meta && localFingerprint === lastSyncedFingerprint) {
      docsById.delete(localDoc.id);
      delete nextMetadata[localDoc.id];
      summary.pulled += 1;
      continue;
    }

    // Brand-new local doc (or locally modified after remote deletion) -> push to GitHub
    const targetPath = knownPath ?? candidatePath;
    const putRes = await putRemoteFile(
      config,
      targetPath,
      localSerialized,
      `sync: add ${localDoc.title || localDoc.id}`,
      undefined,
      fetchImpl,
    );
    handledRemotePaths.add(putRes.path);
    nextMetadata[localDoc.id] = {
      path: putRes.path,
      sha: putRes.sha,
      lastSyncedContent: localSerialized,
    };
    summary.pushed += 1;
  }

  // 3. Pull any remaining unhandled remote files (created on another device or GitHub Web)
  for (const entry of remoteEntries) {
    if (handledRemotePaths.has(entry.path)) continue;

    const remoteFile = await fetchRemoteFileContent(config, entry.path, fetchImpl);
    if (!remoteFile) continue;
    const fallbackId = entry.name.replace(/\.md$/i, '');
    const parsed = parseMarkdownDocument(remoteFile.content, fallbackId);
    if (parsed.title === '未命名笔记') {
      parsed.title = entry.name.replace(/\.md$/i, '');
    }

    // Avoid overwriting an existing unsynced local doc with same id
    const existingLocal = docsById.get(parsed.id);
    if (existingLocal) {
      if (getDocumentFingerprint(existingLocal) === getDocumentFingerprint(parsed)) {
        nextMetadata[parsed.id] = {
          path: entry.path,
          sha: remoteFile.sha,
          lastSyncedContent: remoteFile.content,
        };
        summary.skipped += 1;
        continue;
      }

      // Preserve local copy as conflict copy and take remote under original id
      const conflictId = generateId('doc');
      const now = new Date();
      const conflictDoc: NoteDocument = {
        ...existingLocal,
        id: conflictId,
        title: `${existingLocal.title || '未命名笔记'}（冲突副本 ${formatConflictStamp(now)}）`,
        updatedAt: now.toISOString(),
      };
      const conflictContent = serializeMarkdownDocument(conflictDoc);
      const conflictPath = buildRemoteFilePath(config.folder, conflictDoc);
      const putConflict = await putRemoteFile(
        config,
        conflictPath,
        conflictContent,
        `conflict: preserve local copy of ${existingLocal.title || existingLocal.id}`,
        undefined,
        fetchImpl,
      );
      conflictCopies.push(conflictDoc);
      nextMetadata[conflictId] = {
        path: putConflict.path,
        sha: putConflict.sha,
        lastSyncedContent: conflictContent,
      };
      docsById.set(parsed.id, parsed);
      nextMetadata[parsed.id] = {
        path: entry.path,
        sha: remoteFile.sha,
        lastSyncedContent: remoteFile.content,
      };
      summary.conflicts += 1;
      continue;
    }

    docsById.set(parsed.id, parsed);
    nextMetadata[parsed.id] = {
      path: entry.path,
      sha: remoteFile.sha,
      lastSyncedContent: remoteFile.content,
    };
    summary.pulled += 1;
  }

  const finalDocs = [...conflictCopies, ...Array.from(docsById.values())].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  // 4. Sync folder manifest (_folders.json) so even empty folders & order sync across devices
  let syncedFolders: string[] | undefined;
  const hasFolderInput = localFolders !== undefined;
  const cleanLocalFolders = dedupeFolders(localFolders ?? []);
  const localFoldersContent = serializeFoldersManifest(cleanLocalFolders);
  const foldersMeta = nextMetadata[FOLDERS_META_KEY];
  const localFoldersDirty = foldersMeta
    ? foldersMeta.lastSyncedContent !== localFoldersContent
    : cleanLocalFolders.length > 0;
  const remoteFoldersChanged = Boolean(
    remoteFoldersEntry && (!foldersMeta || remoteFoldersEntry.sha !== foldersMeta.sha),
  );

  if (remoteFoldersEntry || (hasFolderInput && cleanLocalFolders.length > 0) || foldersMeta) {
    if (!localFoldersDirty && remoteFoldersChanged && remoteFoldersEntry) {
      const remoteManifest = await fetchRemoteFileContent(config, remoteFoldersEntry.path, fetchImpl);
      if (remoteManifest) {
        syncedFolders = parseFoldersManifest(remoteManifest.content);
        nextMetadata[FOLDERS_META_KEY] = {
          path: remoteFoldersEntry.path,
          sha: remoteManifest.sha,
          lastSyncedContent: remoteManifest.content,
        };
      }
    } else if (localFoldersDirty && !remoteFoldersChanged) {
      const putRes = await putRemoteFile(
        config,
        foldersManifestPath,
        localFoldersContent,
        'sync: update folders',
        remoteFoldersEntry?.sha,
        fetchImpl,
      );
      syncedFolders = cleanLocalFolders;
      nextMetadata[FOLDERS_META_KEY] = {
        path: putRes.path,
        sha: putRes.sha,
        lastSyncedContent: localFoldersContent,
      };
    } else if (localFoldersDirty && remoteFoldersChanged && remoteFoldersEntry) {
      const remoteManifest = await fetchRemoteFileContent(config, remoteFoldersEntry.path, fetchImpl);
      const remoteList = remoteManifest ? parseFoldersManifest(remoteManifest.content) : [];
      const merged = dedupeFolders([...remoteList, ...cleanLocalFolders]);
      const mergedContent = serializeFoldersManifest(merged);
      if (!remoteManifest || mergedContent !== remoteManifest.content) {
        const putRes = await putRemoteFile(
          config,
          foldersManifestPath,
          mergedContent,
          'sync: merge folders',
          remoteManifest?.sha,
          fetchImpl,
        );
        nextMetadata[FOLDERS_META_KEY] = {
          path: putRes.path,
          sha: putRes.sha,
          lastSyncedContent: mergedContent,
        };
      } else {
        nextMetadata[FOLDERS_META_KEY] = {
          path: remoteFoldersEntry.path,
          sha: remoteManifest.sha,
          lastSyncedContent: remoteManifest.content,
        };
      }
      syncedFolders = merged;
    } else if (!remoteFoldersEntry && foldersMeta && !localFoldersDirty) {
      delete nextMetadata[FOLDERS_META_KEY];
      syncedFolders = [];
    }
  }

  // 5. Sync life projects & badges manifest (_projects.json) with conflict-safe merge
  let syncedProjects: LifeProject[] | undefined;
  let syncedBadges: ProjectBadge[] | undefined;
  const hasProjectsInput = localProjects !== undefined || localBadges !== undefined;
  const cleanLocalProjects = localProjects ?? [];
  const cleanLocalBadges = localBadges ?? [];
  const localProjectsContent = serializeProjectsManifest({
    projects: cleanLocalProjects,
    badges: cleanLocalBadges,
  });
  const projectsMeta = nextMetadata[PROJECTS_META_KEY];
  const localProjectsDirty = projectsMeta
    ? projectsMeta.lastSyncedContent !== localProjectsContent
    : cleanLocalProjects.length > 0 || cleanLocalBadges.length > 0;
  const remoteProjectsChanged = Boolean(
    remoteProjectsEntry && (!projectsMeta || remoteProjectsEntry.sha !== projectsMeta.sha),
  );

  if (
    remoteProjectsEntry ||
    (hasProjectsInput && (cleanLocalProjects.length > 0 || cleanLocalBadges.length > 0)) ||
    projectsMeta
  ) {
    if (!localProjectsDirty && remoteProjectsChanged && remoteProjectsEntry) {
      const remoteManifest = await fetchRemoteFileContent(
        config,
        remoteProjectsEntry.path,
        fetchImpl,
      );
      if (remoteManifest) {
        const parsed = parseProjectsManifest(remoteManifest.content);
        syncedProjects = parsed.projects;
        syncedBadges = parsed.badges;
        nextMetadata[PROJECTS_META_KEY] = {
          path: remoteProjectsEntry.path,
          sha: remoteManifest.sha,
          lastSyncedContent: remoteManifest.content,
        };
      }
    } else if (localProjectsDirty && !remoteProjectsChanged) {
      const putRes = await putRemoteFile(
        config,
        projectsManifestPath,
        localProjectsContent,
        'sync: update life projects',
        remoteProjectsEntry?.sha,
        fetchImpl,
      );
      syncedProjects = cleanLocalProjects;
      syncedBadges = cleanLocalBadges;
      nextMetadata[PROJECTS_META_KEY] = {
        path: putRes.path,
        sha: putRes.sha,
        lastSyncedContent: localProjectsContent,
      };
    } else if (localProjectsDirty && remoteProjectsChanged && remoteProjectsEntry) {
      const remoteManifest = await fetchRemoteFileContent(
        config,
        remoteProjectsEntry.path,
        fetchImpl,
      );
      const remoteParsed = remoteManifest
        ? parseProjectsManifest(remoteManifest.content)
        : { projects: [], badges: [] };
      const merged = mergeProjectsManifest(remoteParsed, {
        projects: cleanLocalProjects,
        badges: cleanLocalBadges,
      });
      const mergedContent = serializeProjectsManifest(merged);
      if (!remoteManifest || mergedContent !== remoteManifest.content) {
        const putRes = await putRemoteFile(
          config,
          projectsManifestPath,
          mergedContent,
          'sync: merge life projects',
          remoteManifest?.sha,
          fetchImpl,
        );
        nextMetadata[PROJECTS_META_KEY] = {
          path: putRes.path,
          sha: putRes.sha,
          lastSyncedContent: mergedContent,
        };
      } else {
        nextMetadata[PROJECTS_META_KEY] = {
          path: remoteProjectsEntry.path,
          sha: remoteManifest.sha,
          lastSyncedContent: remoteManifest.content,
        };
      }
      syncedProjects = merged.projects;
      syncedBadges = merged.badges;
    } else if (!remoteProjectsEntry && projectsMeta && !localProjectsDirty) {
      delete nextMetadata[PROJECTS_META_KEY];
      syncedProjects = [];
      syncedBadges = [];
    }
  }

  return {
    docs: finalDocs,
    ...(syncedFolders !== undefined ? { folders: syncedFolders } : {}),
    ...(syncedProjects !== undefined ? { projects: syncedProjects } : {}),
    ...(syncedBadges !== undefined ? { badges: syncedBadges } : {}),
    metadata: nextMetadata,
    remainingDeletedIds,
    summary,
  };
}

/**
 * Reuse existing node IDs and collapsed UI flags wherever pulled remote nodes match
 * the previous local tree structure/text, preventing unnecessary DOM remounts & focus loss.
 */
function preserveMatchingNodeIds(
  prevNodes: OutlineNode[],
  nextNodes: OutlineNode[],
): OutlineNode[] {
  const usedPrevIds = new Set<string>();

  return nextNodes.map((nextNode, idx) => {
    let matched: OutlineNode | undefined;
    const atSameIdx = prevNodes[idx];
    if (atSameIdx && !usedPrevIds.has(atSameIdx.id) && atSameIdx.text === nextNode.text) {
      matched = atSameIdx;
    } else {
      matched = prevNodes.find((p) => !usedPrevIds.has(p.id) && p.text === nextNode.text);
    }

    if (matched) {
      usedPrevIds.add(matched.id);
      return {
        ...nextNode,
        id: matched.id,
        ...(matched.collapsed ? { collapsed: true } : {}),
        children: preserveMatchingNodeIds(matched.children, nextNode.children),
      };
    }

    return nextNode;
  });
}

export interface ReconcileSyncedDocsResult {
  docs: NoteDocument[];
  changed: boolean;
  hasUnsavedInFlightChanges: boolean;
}

/**
 * Reconcile async sync results against live local documents so typing or creating notes
 * while a GitHub network request is in flight is NEVER rolled back or stripped of cursor focus.
 */
export function reconcileSyncedDocsWithLiveLocal(params: {
  snapshotDocs: NoteDocument[];
  syncedDocs: NoteDocument[];
  liveLocalDocs: NoteDocument[];
  liveDeletedIds?: string[];
}): ReconcileSyncedDocsResult {
  const { snapshotDocs, syncedDocs, liveLocalDocs, liveDeletedIds = [] } = params;

  const snapshotById = new Map(snapshotDocs.map((d) => [d.id, d]));
  const snapshotFpById = new Map(snapshotDocs.map((d) => [d.id, getDocumentFingerprint(d)]));
  const liveById = new Map(liveLocalDocs.map((d) => [d.id, d]));
  const liveDeletedSet = new Set(liveDeletedIds);

  let hasUnsavedInFlightChanges = false;
  let anyDocReplacedOrAdded = false;
  const resolvedById = new Map<string, NoteDocument>();
  const addedRemoteDocs: NoteDocument[] = [];

  for (const syncedDoc of syncedDocs) {
    if (liveDeletedSet.has(syncedDoc.id)) {
      hasUnsavedInFlightChanges = true;
      continue;
    }

    const liveDoc = liveById.get(syncedDoc.id);
    if (!liveDoc) {
      // Brand-new doc pulled from remote or newly generated conflict copy
      resolvedById.set(syncedDoc.id, syncedDoc);
      addedRemoteDocs.push(syncedDoc);
      anyDocReplacedOrAdded = true;
      continue;
    }

    const liveFp = getDocumentFingerprint(liveDoc);
    const snapshotFp = snapshotFpById.get(syncedDoc.id);
    const modifiedInFlight = snapshotFp !== undefined && liveFp !== snapshotFp;

    if (modifiedInFlight) {
      // User kept typing while sync was in flight -> keep exact live doc object untouched!
      resolvedById.set(liveDoc.id, liveDoc);
      hasUnsavedInFlightChanges = true;
      continue;
    }

    if (liveFp === getDocumentFingerprint(syncedDoc)) {
      // Semantically identical (pure push / skip) -> keep exact live doc ref (preserves node IDs & focus!)
      resolvedById.set(liveDoc.id, liveDoc);
      continue;
    }

    // Remote genuinely changed while local was untouched -> apply pulled doc while preserving matching node IDs
    resolvedById.set(syncedDoc.id, {
      ...syncedDoc,
      nodes: preserveMatchingNodeIds(liveDoc.nodes, syncedDoc.nodes),
    });
    anyDocReplacedOrAdded = true;
  }

  // Preserve any brand-new local docs created while sync was in flight
  const newInFlightLocalDocs: NoteDocument[] = [];
  for (const liveDoc of liveLocalDocs) {
    if (!snapshotById.has(liveDoc.id) && !resolvedById.has(liveDoc.id)) {
      resolvedById.set(liveDoc.id, liveDoc);
      newInFlightLocalDocs.push(liveDoc);
      hasUnsavedInFlightChanges = true;
    }
  }

  // Check if any previously existing live doc was legitimately deleted remotely
  const removedCount = liveLocalDocs.filter(
    (d) => snapshotById.has(d.id) && !resolvedById.has(d.id),
  ).length;

  if (!anyDocReplacedOrAdded && removedCount === 0) {
    return {
      docs: liveLocalDocs,
      changed: false,
      hasUnsavedInFlightChanges,
    };
  }

  // Preserve stable local ordering for untouched/updated docs; prepend newly created local & remote docs
  const ordered: NoteDocument[] = [];
  const seen = new Set<string>();

  for (const d of [...newInFlightLocalDocs, ...addedRemoteDocs]) {
    if (!seen.has(d.id)) {
      seen.add(d.id);
      ordered.push(d);
    }
  }
  for (const liveDoc of liveLocalDocs) {
    const resolved = resolvedById.get(liveDoc.id);
    if (resolved && !seen.has(resolved.id)) {
      seen.add(resolved.id);
      ordered.push(resolved);
    }
  }

  return {
    docs: ordered,
    changed: true,
    hasUnsavedInFlightChanges,
  };
}
