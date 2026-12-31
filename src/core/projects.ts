import { createNode, generateId } from './markdown';
import type {
  BadgeIconId,
  LifeProject,
  OutlineNode,
  ProjectBadge,
  ProjectStatus,
  ProjectsManifest,
} from './types';

export const LIFE_PROJECTS_FOLDER = '人生项目';

const VALID_STATUSES = new Set<ProjectStatus>(['active', 'paused', 'completed']);
const VALID_ICONS = new Set<BadgeIconId>([
  'sparkles',
  'flame',
  'trophy',
  'star',
  'compass',
  'shield',
]);

export function formatLocalDateStamp(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function createLifeProjectOutlineNodes(
  goal: string,
  dateStamp = formatLocalDateStamp(),
): OutlineNode[] {
  const cleanGoal = goal.trim();
  return [
    createNode('目标与里程碑', [createNode(cleanGoal || '写下这个项目的核心目标与第一个里程碑')]),
    createNode('行动原则与清单', [createNode('把最小可执行动作缩小到 5 分钟内可启动')]),
    createNode('进度与心得日志', [createNode(`${dateStamp}：项目启动`)]),
    createNode('当前卡点与待办', [createNode('记录卡住的地方，方便复盘或与 AI 教练拆解')]),
  ];
}

/**
 * Append a dated progress entry under the project outline's "进度与心得日志" node
 * (or create that section cleanly if the user reorganized the document).
 */
export function appendProgressLogToNodes(
  nodes: OutlineNode[],
  entryText: string,
  dateStamp = formatLocalDateStamp(),
): OutlineNode[] {
  const clean = entryText.trim();
  if (!clean) return nodes;

  const formatted = /^\d{4}-\d{2}-\d{2}/.test(clean) ? clean : `${dateStamp}：${clean}`;
  const entryNode = createNode(formatted);

  const idx = nodes.findIndex((n) => n.text.includes('进度') || n.text.includes('日志'));
  if (idx !== -1) {
    return nodes.map((node, i) =>
      i === idx
        ? {
            ...node,
            collapsed: false,
            children: [entryNode, ...node.children],
          }
        : node,
    );
  }

  return [...nodes, createNode('进度与心得日志', [entryNode])];
}

export function computeStaleDays(project: LifeProject, nowMs = Date.now()): number {
  const ref = project.lastProgressAt || project.updatedAt || project.createdAt;
  const ts = new Date(ref).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / (24 * 60 * 60 * 1000)));
}

export function createProjectRecord(params: {
  title: string;
  docId: string;
  goal?: string;
  now?: string;
}): LifeProject {
  const now = params.now ?? new Date().toISOString();
  return {
    id: generateId('proj'),
    title: params.title.trim() || '未命名人生项目',
    docId: params.docId,
    goal: params.goal?.trim() ?? '',
    status: 'active',
    progress: 0,
    createdAt: now,
    updatedAt: now,
    lastProgressAt: now,
  };
}

export function createBadgeRecord(params: {
  title: string;
  reason: string;
  projectId?: string;
  icon?: BadgeIconId;
  now?: string;
}): ProjectBadge {
  const now = params.now ?? new Date().toISOString();
  return {
    id: generateId('badge'),
    ...(params.projectId ? { projectId: params.projectId } : {}),
    title: params.title.trim() || '阶段突破',
    reason: params.reason.trim() || '持续推进，值得肯定',
    icon: params.icon && VALID_ICONS.has(params.icon) ? params.icon : 'sparkles',
    awardedAt: now,
  };
}

export function parseProjectsManifest(raw: string): ProjectsManifest {
  try {
    const parsed = JSON.parse(raw) as Partial<ProjectsManifest>;
    const projects: LifeProject[] = Array.isArray(parsed.projects)
      ? parsed.projects
          .filter((p): p is LifeProject => Boolean(p && typeof p.id === 'string' && typeof p.docId === 'string'))
          .map((p) => {
            const now = new Date().toISOString();
            const status = VALID_STATUSES.has(p.status) ? p.status : 'active';
            return {
              id: p.id,
              title: String(p.title ?? '未命名人生项目').trim() || '未命名人生项目',
              docId: p.docId,
              goal: String(p.goal ?? ''),
              status,
              progress: clampProgress(Number(p.progress ?? 0)),
              ...(p.currentBlocker?.trim() ? { currentBlocker: p.currentBlocker.trim() } : {}),
              createdAt: p.createdAt || now,
              updatedAt: p.updatedAt || p.createdAt || now,
              lastProgressAt: p.lastProgressAt || p.updatedAt || p.createdAt || now,
            };
          })
      : [];

    const badges: ProjectBadge[] = Array.isArray(parsed.badges)
      ? parsed.badges
          .filter((b): b is ProjectBadge => Boolean(b && typeof b.id === 'string' && typeof b.title === 'string'))
          .map((b) => ({
            id: b.id,
            ...(b.projectId ? { projectId: String(b.projectId) } : {}),
            title: String(b.title).trim() || '阶段突破',
            reason: String(b.reason ?? ''),
            icon: VALID_ICONS.has(b.icon) ? b.icon : 'sparkles',
            awardedAt: b.awardedAt || new Date().toISOString(),
          }))
      : [];

    return {
      projects,
      badges,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { projects: [], badges: [], updatedAt: '' };
  }
}

export function serializeProjectsManifest(manifest: {
  projects: LifeProject[];
  badges: ProjectBadge[];
}): string {
  const normalized = {
    projects: manifest.projects.map((p) => ({
      id: p.id,
      title: p.title,
      docId: p.docId,
      goal: p.goal,
      status: p.status,
      progress: clampProgress(p.progress),
      ...(p.currentBlocker?.trim() ? { currentBlocker: p.currentBlocker.trim() } : {}),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      lastProgressAt: p.lastProgressAt,
    })),
    badges: manifest.badges.map((b) => ({
      id: b.id,
      ...(b.projectId ? { projectId: b.projectId } : {}),
      title: b.title,
      reason: b.reason,
      icon: b.icon,
      awardedAt: b.awardedAt,
    })),
  };
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

/**
 * Conflict-safe merge for _projects.json:
 * - Projects are merged by id (keeping the version with newer updatedAt)
 * - Badges are unioned by id (never silently drops earned badges)
 */
export function mergeProjectsManifest(
  remote: { projects: LifeProject[]; badges: ProjectBadge[] },
  local: { projects: LifeProject[]; badges: ProjectBadge[] },
): { projects: LifeProject[]; badges: ProjectBadge[] } {
  const projectMap = new Map<string, LifeProject>();
  for (const p of remote.projects) {
    projectMap.set(p.id, p);
  }
  for (const p of local.projects) {
    const existing = projectMap.get(p.id);
    if (!existing) {
      projectMap.set(p.id, p);
    } else {
      const remoteTs = new Date(existing.updatedAt).getTime() || 0;
      const localTs = new Date(p.updatedAt).getTime() || 0;
      if (localTs >= remoteTs) {
        projectMap.set(p.id, p);
      }
    }
  }

  const badgeMap = new Map<string, ProjectBadge>();
  for (const b of remote.badges) badgeMap.set(b.id, b);
  for (const b of local.badges) {
    if (!badgeMap.has(b.id)) badgeMap.set(b.id, b);
  }

  const projects = Array.from(projectMap.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const badges = Array.from(badgeMap.values()).sort(
    (a, b) => new Date(b.awardedAt).getTime() - new Date(a.awardedAt).getTime(),
  );

  return { projects, badges };
}
