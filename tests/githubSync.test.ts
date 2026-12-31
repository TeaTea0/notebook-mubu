import { describe, expect, it } from 'vitest';
import {
  base64ToUtf8,
  reconcileSyncedDocsWithLiveLocal,
  syncNotesWithGitHub,
  testGitHubConnection,
  utf8ToBase64,
  type GitHubSyncConfig,
  type SyncMetadataMap,
} from '../src/core/githubSync';
import { createNode, serializeMarkdownDocument } from '../src/core/markdown';
import { createInitialSampleDocs } from '../src/core/sampleDocs';
import type { NoteDocument } from '../src/core/types';

const BASE_CONFIG: GitHubSyncConfig = {
  owner: 'tt-user',
  repo: 'my-notes',
  branch: 'main',
  folder: 'notes',
  token: 'github_pat_fake_test_token',
  autoSync: true,
};

interface MockFile {
  path: string;
  sha: string;
  content: string;
}

function createMockGitHubFetch(initialFiles: MockFile[] = []) {
  const store = new Map<string, MockFile>(initialFiles.map((f) => [f.path, { ...f }]));
  let shaSeq = 100;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();

    // Repo info check
    if (url.includes('/repos/tt-user/my-notes') && !url.includes('/contents/') && method === 'GET') {
      return new Response(
        JSON.stringify({
          full_name: 'tt-user/my-notes',
          default_branch: 'main',
          private: true,
          permissions: { push: true },
        }),
        { status: 200 },
      );
    }

    // List folder contents
    if (url.includes('/contents/notes?ref=')) {
      if (store.size === 0) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      const list = Array.from(store.values()).map((f) => ({
        name: f.path.split('/').pop()!,
        path: f.path,
        sha: f.sha,
        type: 'file',
      }));
      return new Response(JSON.stringify(list), { status: 200 });
    }

    // Single file match
    const match = url.match(/\/contents\/([^?]+)/);
    if (!match) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    const filePath = decodeURIComponent(match[1]);

    if (method === 'GET') {
      const existing = store.get(filePath);
      if (!existing) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({
          sha: existing.sha,
          content: utf8ToBase64(existing.content),
        }),
        { status: 200 },
      );
    }

    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        content: string;
        sha?: string;
      };
      const existing = store.get(filePath);
      if (existing && !body.sha) {
        // Real GitHub Contents API returns HTTP 422 when updating an existing file without sha
        return new Response(
          JSON.stringify({ message: 'Invalid request. "sha" wasn\'t supplied.' }),
          { status: 422 },
        );
      }
      if (existing && body.sha && existing.sha !== body.sha) {
        return new Response(JSON.stringify({ message: 'Conflict' }), { status: 409 });
      }
      shaSeq += 1;
      const nextSha = `sha_${shaSeq}`;
      const decoded = base64ToUtf8(body.content);
      store.set(filePath, { path: filePath, sha: nextSha, content: decoded });
      return new Response(
        JSON.stringify({ content: { path: filePath, sha: nextSha } }),
        { status: 200 },
      );
    }

    if (method === 'DELETE') {
      const existing = store.get(filePath);
      if (!existing) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      store.delete(filePath);
      return new Response(JSON.stringify({}), { status: 200 });
    }

    return new Response(JSON.stringify({ message: 'Method Not Allowed' }), { status: 405 });
  };

  return { mockFetch, store };
}

describe('githubSync core engine', () => {
  it('encodes and decodes UTF-8 Chinese text cleanly via base64', () => {
    const sample = '# 暮色萤火 · 中文大纲\n\n- 第一条：同步测试 🚀\n';
    expect(base64ToUtf8(utf8ToBase64(sample))).toBe(sample);
  });

  it('tests repository connection and detects private repo & default branch', async () => {
    const { mockFetch } = createMockGitHubFetch();
    const res = await testGitHubConnection(BASE_CONFIG, mockFetch);
    expect(res.ok).toBe(true);
    expect(res.isPrivate).toBe(true);
    expect(res.defaultBranch).toBe('main');

    const invalid = await testGitHubConnection({ ...BASE_CONFIG, token: '' }, mockFetch);
    expect(invalid.ok).toBe(false);

    const emailAsOwner = await testGitHubConnection(
      { ...BASE_CONFIG, owner: 'user@example.com' },
      mockFetch,
    );
    expect(emailAsOwner.ok).toBe(false);
    expect(emailAsOwner.message).toContain('不能填邮箱');
  });

  it('pushes new local docs to an empty remote repo and skips unchanged on second sync', async () => {
    const { mockFetch, store } = createMockGitHubFetch();
    const localDoc: NoteDocument = {
      id: 'doc_local_1',
      title: '中文测试文档',
      createdAt: '2026-12-22T12:00:00.000Z',
      updatedAt: '2026-12-22T12:00:00.000Z',
      nodes: [createNode('节点一', [createNode('子节点')])],
    };

    const first = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [localDoc],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(first.summary.pushed).toBe(1);
    expect(first.summary.conflicts).toBe(0);
    expect(store.size).toBe(1);
    expect(first.metadata['doc_local_1']).toBeDefined();

    // Second sync with no edits -> skipped
    const second = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: first.docs,
      metadata: first.metadata,
      fetchImpl: mockFetch,
    });

    expect(second.summary.pushed).toBe(0);
    expect(second.summary.pulled).toBe(0);
    expect(second.summary.skipped).toBe(1);
  });

  it('pulls remote-only notes created on another device (e.g. iPhone)', async () => {
    const remoteDoc: NoteDocument = {
      id: 'doc_iphone_1',
      title: '灵感收件箱',
      createdAt: '2026-12-22T12:10:00.000Z',
      updatedAt: '2026-12-22T12:10:00.000Z',
      nodes: [createNode('地铁上想到的公众号选题')],
    };
    const { mockFetch } = createMockGitHubFetch([
      {
        path: 'notes/灵感收件箱--doc_iphone_1.md',
        sha: 'sha_remote_1',
        content: serializeMarkdownDocument(remoteDoc),
      },
    ]);

    const res = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(res.summary.pulled).toBe(1);
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0].title).toBe('灵感收件箱');
    expect(res.docs[0].nodes[0].text).toBe('地铁上想到的公众号选题');
  });

  it('never silently overwrites when both local and remote edited the same note (creates conflict copy)', async () => {
    const baseDoc: NoteDocument = {
      id: 'doc_shared',
      title: '共同编辑的笔记',
      createdAt: '2026-12-22T12:00:00.000Z',
      updatedAt: '2026-12-22T12:00:00.000Z',
      nodes: [createNode('原始内容')],
    };
    const baseSerialized = serializeMarkdownDocument(baseDoc);

    const remoteEdited: NoteDocument = {
      ...baseDoc,
      updatedAt: '2026-12-22T12:05:00.000Z',
      nodes: [createNode('iPhone 端改过的内容')],
    };
    const localEdited: NoteDocument = {
      ...baseDoc,
      updatedAt: '2026-12-22T12:06:00.000Z',
      nodes: [createNode('Mac 端改过的内容')],
    };

    const initialMeta: SyncMetadataMap = {
      doc_shared: {
        path: 'notes/共同编辑的笔记--doc_shared.md',
        sha: 'sha_v1',
        lastSyncedContent: baseSerialized,
      },
    };

    const { mockFetch, store } = createMockGitHubFetch([
      {
        path: 'notes/共同编辑的笔记--doc_shared.md',
        sha: 'sha_v2_remote',
        content: serializeMarkdownDocument(remoteEdited),
      },
    ]);

    const res = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [localEdited],
      metadata: initialMeta,
      fetchImpl: mockFetch,
    });

    expect(res.summary.conflicts).toBe(1);
    expect(res.docs).toHaveLength(2);
    expect(store.size).toBe(2);

    const original = res.docs.find((d) => d.id === 'doc_shared');
    const conflictCopy = res.docs.find((d) => d.id !== 'doc_shared');
    expect(original?.nodes[0].text).toBe('iPhone 端改过的内容');
    expect(conflictCopy?.title).toContain('冲突副本');
    expect(conflictCopy?.nodes[0].text).toBe('Mac 端改过的内容');
  });

  it('restores remote note instead of deleting if remote changed after local deletion', async () => {
    const baseDoc: NoteDocument = {
      id: 'doc_del',
      title: '待删文档',
      createdAt: '2026-12-22T12:00:00.000Z',
      updatedAt: '2026-12-22T12:00:00.000Z',
      nodes: [createNode('旧版')],
    };
    const remoteUpdated: NoteDocument = {
      ...baseDoc,
      nodes: [createNode('另一台设备刚补充的重要内容')],
    };

    const { mockFetch, store } = createMockGitHubFetch([
      {
        path: 'notes/待删文档--doc_del.md',
        sha: 'sha_newer_on_remote',
        content: serializeMarkdownDocument(remoteUpdated),
      },
    ]);

    const res = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      deletedDocIds: ['doc_del'],
      metadata: {
        doc_del: {
          path: 'notes/待删文档--doc_del.md',
          sha: 'sha_old',
          lastSyncedContent: serializeMarkdownDocument(baseDoc),
        },
      },
      fetchImpl: mockFetch,
    });

    expect(res.summary.deletedRemote).toBe(0);
    expect(res.summary.pulled).toBe(1);
    expect(store.size).toBe(1);
    expect(res.docs[0].nodes[0].text).toBe('另一台设备刚补充的重要内容');
  });

  it('syncs cleanly on a brand-new second device (iPhone) without HTTP 422 on sample docs', async () => {
    const { mockFetch } = createMockGitHubFetch();

    // Device 1 (Mac) starts with sample docs, edits doc_welcome_guide, and syncs first
    const macDocs = createInitialSampleDocs();
    macDocs[0].nodes.push(createNode('Mac 端新增的真实笔记内容'));
    macDocs[0].updatedAt = '2026-12-22T15:00:00.000Z';

    const macRes = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: macDocs,
      metadata: {},
      fetchImpl: mockFetch,
    });
    expect(macRes.summary.pushed).toBe(2);

    // Device 2 (fresh iPhone) has default untouched sample docs and empty metadata
    const iphoneDocs = createInitialSampleDocs();
    const iphoneRes = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: iphoneDocs,
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(iphoneRes.summary.conflicts).toBe(0);
    expect(iphoneRes.summary.pulled).toBe(1);
    expect(iphoneRes.summary.skipped).toBe(1);
    const welcomeOnPhone = iphoneRes.docs.find((d) => d.id === 'doc_welcome_guide');
    expect(
      welcomeOnPhone?.nodes.some((n) => n.text === 'Mac 端新增的真实笔记内容'),
    ).toBe(true);
  });

  it('does not create false conflict copies when only updatedAt timestamp differs (e.g. fold/expand)', async () => {
    const docV1: NoteDocument = {
      id: 'doc_sunzi',
      title: '孙子兵法',
      createdAt: '2026-12-23T00:00:00.000Z',
      updatedAt: '2026-12-23T07:37:00.000Z',
      nodes: [createNode('始计篇', [createNode('道：上下同欲者胜')])],
    };

    const docRemoteSameContentNewTime: NoteDocument = {
      ...docV1,
      updatedAt: '2026-12-23T07:38:00.000Z',
    };

    const docLocalSameContentNewerTime: NoteDocument = {
      ...docV1,
      updatedAt: '2026-12-23T19:48:00.000Z',
    };

    const { mockFetch, store } = createMockGitHubFetch([
      {
        path: 'notes/孙子兵法--doc_sunzi.md',
        sha: 'sha_remote_2',
        content: serializeMarkdownDocument(docRemoteSameContentNewTime),
      },
    ]);

    const res = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [docLocalSameContentNewerTime],
      metadata: {
        doc_sunzi: {
          path: 'notes/孙子兵法--doc_sunzi.md',
          sha: 'sha_remote_1',
          lastSyncedContent: serializeMarkdownDocument(docV1),
        },
      },
      fetchImpl: mockFetch,
    });

    expect(res.summary.conflicts).toBe(0);
    expect(res.summary.pushed).toBe(0);
    expect(res.docs).toHaveLength(1);
    expect(store.size).toBe(1);
  });

  it('bypasses 60s cache with _t param and skips vanished 404 files gracefully during pull', async () => {
    const requestedUrls: string[] = [];
    const flakyFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      // Stale listing includes a file that was just deleted on GitHub
      if (url.includes('/contents/notes?ref=')) {
        return new Response(
          JSON.stringify([
            {
              name: '已删除的旧副本.md',
              path: 'notes/已删除的旧副本.md',
              sha: 'sha_gone',
              type: 'file',
            },
          ]),
          { status: 200 },
        );
      }
      // Fetching that vanished file returns 404
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    };

    const res = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      metadata: {},
      fetchImpl: flakyFetch,
    });

    expect(requestedUrls.every((u) => u.includes('_t='))).toBe(true);
    expect(res.docs).toHaveLength(0);
    expect(res.summary.pulled).toBe(0);
  });

  it('syncs empty and ordered folders across devices via _folders.json without treating it as a note', async () => {
    const { mockFetch, store } = createMockGitHubFetch();

    // Mac creates 3 folders (2 empty, 1 with a note) and syncs
    const docInFolder: NoteDocument = {
      id: 'doc_f1',
      title: '孙子兵法',
      folder: '检验清单',
      createdAt: '2026-12-30T08:00:00.000Z',
      updatedAt: '2026-12-30T08:00:00.000Z',
      nodes: [createNode('计篇第一')],
    };

    const macSync = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [docInFolder],
      localFolders: ['检验清单', '模型', '日拱一卒'],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(store.has('notes/_folders.json')).toBe(true);
    expect(macSync.folders).toEqual(['检验清单', '模型', '日拱一卒']);

    // iPhone (brand new device, empty local folders) pulls from GitHub
    const iphoneSync = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      localFolders: [],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(iphoneSync.docs).toHaveLength(1);
    expect(iphoneSync.docs[0].folder).toBe('检验清单');
    expect(iphoneSync.folders).toEqual(['检验清单', '模型', '日拱一卒']);
  });

  it('syncs life projects and badges via _projects.json and merges concurrent badge awards safely', async () => {
    const { mockFetch, store } = createMockGitHubFetch();

    const proj = {
      id: 'proj_writing',
      title: '公众号持续写作',
      docId: 'doc_proj_w',
      goal: '每周 1 篇深度文章',
      status: 'active' as const,
      progress: 30,
      createdAt: '2026-12-30T08:00:00.000Z',
      updatedAt: '2026-12-30T08:00:00.000Z',
      lastProgressAt: '2026-12-30T08:00:00.000Z',
    };
    const badgeMac = {
      id: 'badge_1',
      projectId: 'proj_writing',
      title: '破冰起航',
      reason: '完成首周推进',
      icon: 'sparkles' as const,
      awardedAt: '2026-12-30T09:00:00.000Z',
    };

    const macSync = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      localProjects: [proj],
      localBadges: [badgeMac],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(store.has('notes/_projects.json')).toBe(true);
    expect(macSync.projects).toHaveLength(1);
    expect(macSync.badges).toHaveLength(1);

    // iPhone pulls projects & badges cleanly without treating _projects.json as a note
    const iphoneSync = await syncNotesWithGitHub({
      config: BASE_CONFIG,
      localDocs: [],
      localProjects: [],
      localBadges: [],
      metadata: {},
      fetchImpl: mockFetch,
    });

    expect(iphoneSync.docs).toHaveLength(0);
    expect(iphoneSync.projects?.[0].title).toBe('公众号持续写作');
    expect(iphoneSync.badges?.[0].title).toBe('破冰起航');
  });

  it('never rolls back in-flight typing or unmounts node IDs when background sync completes', () => {
    const nodeA = createNode('今天天气真');
    const snapshotDoc: NoteDocument = {
      id: 'doc_typing',
      title: '随手记',
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z',
      nodes: [nodeA],
    };

    // Case 1: User typed more chars & pressed Enter while sync was in-flight
    const newLineNode = createNode('刚刚回车新建的一行');
    const liveTypingDoc: NoteDocument = {
      ...snapshotDoc,
      updatedAt: '2026-12-31T00:00:02.000Z',
      nodes: [{ ...nodeA, text: '今天天气真不错，出去散步' }, newLineNode],
    };

    const inFlightRes = reconcileSyncedDocsWithLiveLocal({
      snapshotDocs: [snapshotDoc],
      syncedDocs: [snapshotDoc],
      liveLocalDocs: [liveTypingDoc],
    });

    expect(inFlightRes.changed).toBe(false);
    expect(inFlightRes.hasUnsavedInFlightChanges).toBe(true);
    expect(inFlightRes.docs[0]).toBe(liveTypingDoc);
    expect(inFlightRes.docs[0].nodes[0].text).toBe('今天天气真不错，出去散步');
    expect(inFlightRes.docs[0].nodes[1].id).toBe(newLineNode.id);

    // Case 2: Pure push / identical content returns changed=false and preserves exact ref
    const purePushRes = reconcileSyncedDocsWithLiveLocal({
      snapshotDocs: [snapshotDoc],
      syncedDocs: [{ ...snapshotDoc, nodes: [createNode('今天天气真')] }],
      liveLocalDocs: [snapshotDoc],
    });
    expect(purePushRes.changed).toBe(false);
    expect(purePushRes.docs[0]).toBe(snapshotDoc);

    // Case 3: Genuine remote pull preserves existing node IDs for unchanged rows so cursor/fold state survives
    const pulledDoc: NoteDocument = {
      ...snapshotDoc,
      updatedAt: '2026-12-31T00:05:00.000Z',
      nodes: [createNode('今天天气真'), createNode('手机端新补的一条')],
    };
    const pullRes = reconcileSyncedDocsWithLiveLocal({
      snapshotDocs: [snapshotDoc],
      syncedDocs: [pulledDoc],
      liveLocalDocs: [snapshotDoc],
    });
    expect(pullRes.changed).toBe(true);
    expect(pullRes.docs[0].nodes[0].id).toBe(nodeA.id);
    expect(pullRes.docs[0].nodes[1].text).toBe('手机端新补的一条');
  });
});
