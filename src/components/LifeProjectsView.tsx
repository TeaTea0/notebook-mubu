import {
  Award,
  CheckCircle2,
  Compass,
  ExternalLink,
  Flame,
  MessageSquareHeart,
  PauseCircle,
  Plus,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeStaleDays } from '../core/projects';
import type {
  BadgeIconId,
  DiagramThemeId,
  LifeProject,
  NoteDocument,
  ProjectBadge,
  ProjectStatus,
} from '../core/types';

interface LifeProjectsViewProps {
  projects: LifeProject[];
  badges: ProjectBadge[];
  docs: NoteDocument[];
  theme: DiagramThemeId;
  onCreateProject: (params: { title: string; goal?: string }) => LifeProject;
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<LifeProject, 'title' | 'goal' | 'status' | 'progress' | 'currentBlocker'>>,
  ) => void;
  onLogProgress: (projectId: string, entryText: string, nextProgress?: number) => void;
  onDeleteProject: (projectId: string) => void;
  onAwardBadge: (params: {
    title: string;
    reason: string;
    projectId?: string;
    icon?: BadgeIconId;
  }) => void;
  onDeleteBadge: (badgeId: string) => void;
  onOpenProjectDoc: (docId: string) => void;
}

const BADGE_ICONS: Array<{ id: BadgeIconId; label: string; Icon: typeof Sparkles }> = [
  { id: 'sparkles', label: '星火', Icon: Sparkles },
  { id: 'flame', label: '坚持', Icon: Flame },
  { id: 'trophy', label: '里程碑', Icon: Trophy },
  { id: 'star', label: '突破', Icon: Star },
  { id: 'compass', label: '破局', Icon: Compass },
  { id: 'shield', label: '稳健', Icon: Shield },
];

const QUICK_BADGE_PRESETS: Array<{ title: string; icon: BadgeIconId }> = [
  { title: '破冰起航', icon: 'sparkles' },
  { title: '攻克卡点', icon: 'compass' },
  { title: '持续推进', icon: 'flame' },
  { title: '阶段达成', icon: 'trophy' },
];

const STATUS_META: Record<ProjectStatus, { label: string }> = {
  active: { label: '进行中' },
  paused: { label: '已暂停' },
  completed: { label: '已完成' },
};

function renderBadgeIcon(iconId: BadgeIconId, className: string) {
  const found = BADGE_ICONS.find((item) => item.id === iconId) ?? BADGE_ICONS[0];
  const Icon = found.Icon;
  return <Icon className={className} />;
}

function formatDateYmd(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatRecency(days: number): string {
  if (days <= 0) return '今天有推进';
  if (days === 1) return '1 天前推进';
  return `${days} 天前推进`;
}

export function LifeProjectsView({
  projects,
  badges,
  docs,
  theme,
  onCreateProject,
  onUpdateProject,
  onLogProgress,
  onDeleteProject,
  onAwardBadge,
  onDeleteBadge,
  onOpenProjectDoc,
}: LifeProjectsViewProps) {
  const isDusk = theme === 'fireflies-dusk';

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newGoal, setNewGoal] = useState('');

  const [badgeOpen, setBadgeOpen] = useState(false);
  const [badgeTitle, setBadgeTitle] = useState('');
  const [badgeReason, setBadgeReason] = useState('');
  const [badgeProjectId, setBadgeProjectId] = useState<string>('');
  const [badgeIcon, setBadgeIcon] = useState<BadgeIconId>('sparkles');

  const [loggingProjectId, setLoggingProjectId] = useState<string | null>(null);
  const [progressNote, setProgressNote] = useState('');
  const [progressDraft, setProgressDraft] = useState<number>(0);

  const [blockerEditingId, setBlockerEditingId] = useState<string | null>(null);
  const [blockerDraft, setBlockerDraft] = useState('');

  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  const docIds = useMemo(() => new Set(docs.map((d) => d.id)), [docs]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const activeCount = useMemo(
    () => projects.filter((p) => p.status === 'active').length,
    [projects],
  );
  const completedCount = useMemo(
    () => projects.filter((p) => p.status === 'completed').length,
    [projects],
  );

  const handleCreateProject = () => {
    if (!newTitle.trim()) return;
    onCreateProject({ title: newTitle, goal: newGoal });
    setNewTitle('');
    setNewGoal('');
    setCreateOpen(false);
  };

  const handleAwardBadge = () => {
    if (!badgeTitle.trim()) return;
    onAwardBadge({
      title: badgeTitle,
      reason: badgeReason || '迈出了扎实一步，值得肯定',
      projectId: badgeProjectId || undefined,
      icon: badgeIcon,
    });
    setBadgeTitle('');
    setBadgeReason('');
    setBadgeProjectId('');
    setBadgeIcon('sparkles');
    setBadgeOpen(false);
  };

  const openProgressLogger = (project: LifeProject) => {
    if (loggingProjectId === project.id) {
      setLoggingProjectId(null);
      return;
    }
    setLoggingProjectId(project.id);
    setProgressNote('');
    setProgressDraft(project.progress);
  };

  const submitProgress = (projectId: string) => {
    onLogProgress(projectId, progressNote, progressDraft);
    setLoggingProjectId(null);
    setProgressNote('');
  };

  const surfaceClass = isDusk
    ? 'dusk-glass border text-[#f1f5f4]'
    : 'border border-stone-200/90 bg-white text-stone-900 shadow-2xs';

  const mutedText = isDusk ? 'text-[#9aa7b4]' : 'text-stone-500';
  const inputClass = isDusk
    ? 'rounded-xl border border-white/12 bg-[#090c18]/70 px-3 py-2 text-sm text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/45 focus:outline-none'
    : 'rounded-xl border border-stone-200 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#C2410C] focus:outline-none';

  return (
    <div
      className={`flex h-full flex-col overflow-y-auto px-4 py-5 pb-24 sm:px-8 sm:py-7 ${
        isDusk ? 'bg-[#060712]/16 text-[#f1f5f4]' : 'bg-[#FBF9F5] text-stone-900'
      }`}
    >
      <div className="mx-auto w-full max-w-4xl space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Target className={`h-5 w-5 ${isDusk ? 'text-[#ffd966]' : 'text-[#C2410C]'}`} />
              <h1 className="text-2xl font-bold tracking-tight">人生项目</h1>
            </div>
            <p className={`mt-1 text-xs ${mutedText}`}>
              把长期成长拆成最小动作 -- 平时随时推进，定期让本地 AI 教练复盘进展、颁勋章与拆卡点
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setBadgeOpen((v) => !v);
              }}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                isDusk
                  ? 'border-white/14 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/45 hover:text-[#ffd966]'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300 hover:text-[#C2410C]'
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              颁发勋章
            </button>

            <button
              type="button"
              onClick={() => {
                setBadgeOpen(false);
                setCreateOpen((v) => !v);
              }}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.99] ${
                isDusk
                  ? 'bg-[#ffd966] text-[#0b0f20] hover:bg-[#ffe38a]'
                  : 'bg-stone-900 text-white hover:bg-stone-800'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              新建项目
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {[
            { label: '进行中', value: activeCount, icon: Flame },
            { label: '已完成', value: completedCount, icon: CheckCircle2 },
            { label: '已获勋章', value: badges.length, icon: Trophy },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className={`flex items-center justify-between rounded-2xl px-3.5 py-3 sm:px-4 ${surfaceClass}`}
            >
              <div>
                <div className={`text-[11px] ${mutedText}`}>{label}</div>
                <div className="mt-0.5 text-xl font-bold">{value}</div>
              </div>
              <Icon
                className={`h-5 w-5 opacity-80 ${isDusk ? 'text-[#ffd966]' : 'text-[#C2410C]'}`}
              />
            </div>
          ))}
        </div>

        {/* Create Project Panel */}
        {createOpen && (
          <div className={`space-y-3 rounded-2xl p-4 sm:p-5 ${surfaceClass}`}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">新建人生项目</div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={`rounded-lg p-1 ${mutedText} hover:opacity-100`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') handleCreateProject();
                }}
                placeholder="项目名称（如：公众号持续写作、体能重塑）"
                className={inputClass}
              />
              <input
                type="text"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') handleCreateProject();
                }}
                placeholder="核心目标 / 第一个里程碑（可选）"
                className={inputClass}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] ${mutedText}`}>
                将自动在「人生项目」文件夹生成关联大纲笔记（目标 / 原则 / 日志 / 卡点）
              </span>
              <button
                type="button"
                disabled={!newTitle.trim()}
                onClick={handleCreateProject}
                className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
                }`}
              >
                创建项目
              </button>
            </div>
          </div>
        )}

        {/* Award Badge Panel */}
        {badgeOpen && (
          <div className={`space-y-3 rounded-2xl p-4 sm:p-5 ${surfaceClass}`}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">颁发一枚鼓励勋章</div>
              <button
                type="button"
                onClick={() => setBadgeOpen(false)}
                className={`rounded-lg p-1 ${mutedText}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_BADGE_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => {
                    setBadgeTitle(preset.title);
                    setBadgeIcon(preset.icon);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-xs transition ${
                    badgeTitle === preset.title
                      ? isDusk
                        ? 'border-[#ffd966]/50 bg-[#ffd966]/16 text-[#ffd966]'
                        : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                      : isDusk
                        ? 'border-white/12 bg-white/5 text-[#bcc6ce]'
                        : 'border-stone-200 bg-stone-50 text-stone-600'
                  }`}
                >
                  {preset.title}
                </button>
              ))}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                autoFocus
                value={badgeTitle}
                onChange={(e) => setBadgeTitle(e.target.value)}
                placeholder="勋章名称（如：破冰起航）"
                className={inputClass}
              />
              <select
                value={badgeProjectId}
                onChange={(e) => setBadgeProjectId(e.target.value)}
                className={inputClass}
              >
                <option value="">不限定具体项目（全局勋章）</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    关联项目：{p.title}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={badgeReason}
              onChange={(e) => setBadgeReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') handleAwardBadge();
              }}
              placeholder="颁奖词：记录这次值得肯定的具体推进..."
              className={`w-full ${inputClass}`}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {BADGE_ICONS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    onClick={() => setBadgeIcon(id)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      badgeIcon === id
                        ? isDusk
                          ? 'border-[#ffd966]/55 bg-[#ffd966]/18 text-[#ffd966]'
                          : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                        : isDusk
                          ? 'border-white/10 bg-white/5 text-[#8c99a6]'
                          : 'border-stone-200 bg-stone-50 text-stone-500'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!badgeTitle.trim()}
                onClick={handleAwardBadge}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
                }`}
              >
                点亮勋章
              </button>
            </div>
          </div>
        )}

        {/* Badge Wall */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Trophy className={`h-4 w-4 ${isDusk ? 'text-[#ffd966]' : 'text-[#C2410C]'}`} />
              勋章墙
              <span className={`text-xs font-normal ${mutedText}`}>（{badges.length}）</span>
            </h2>
          </div>

          {badges.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed px-4 py-5 text-center text-xs ${
                isDusk
                  ? 'border-white/14 text-[#8c99a6]'
                  : 'border-stone-300/80 text-stone-500'
              }`}
            >
              还没有勋章 -- 完成一次小突破，或让本地 AI 教练复盘进展后，你的第一枚勋章就会在这里亮起
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {badges.map((badge) => {
                const linkedProject = badge.projectId ? projectMap.get(badge.projectId) : null;
                return (
                  <div
                    key={badge.id}
                    className={`group relative flex items-start gap-3 rounded-2xl p-3.5 transition ${
                      isDusk
                        ? 'dusk-glass-accent border text-[#f1f5f4]'
                        : 'border border-orange-200/80 bg-gradient-to-br from-orange-50/80 to-white text-stone-900'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isDusk
                          ? 'bg-[#ffd966]/18 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                          : 'bg-orange-100 text-[#C2410C] ring-1 ring-orange-200'
                      }`}
                    >
                      {renderBadgeIcon(badge.icon, 'h-5 w-5')}
                    </div>

                    <div className="min-w-0 flex-1 pr-4">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold">{badge.title}</span>
                      </div>
                      <p className={`mt-1 line-clamp-2 text-xs leading-relaxed ${mutedText}`}>
                        {badge.reason}
                      </p>
                      <div className={`mt-1.5 flex items-center gap-2 text-[10px] ${mutedText}`}>
                        <span>{formatDateYmd(badge.awardedAt)}</span>
                        {linkedProject && (
                          <span className="truncate">· {linkedProject.title}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      title="移除勋章"
                      onClick={() => onDeleteBadge(badge.id)}
                      className={`absolute top-2.5 right-2.5 rounded p-1 opacity-0 transition group-hover:opacity-100 ${
                        isDusk
                          ? 'text-[#7c8994] hover:bg-white/10 hover:text-rose-300'
                          : 'text-stone-400 hover:bg-stone-100 hover:text-rose-600'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Life Projects List */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold">
              项目列表
              <span className={`ml-1.5 text-xs font-normal ${mutedText}`}>（{projects.length}）</span>
            </h2>
          </div>

          {projects.length === 0 ? (
            <div className={`rounded-2xl px-5 py-10 text-center ${surfaceClass}`}>
              <Target
                className={`mx-auto h-8 w-8 opacity-75 ${
                  isDusk ? 'text-[#ffd966]' : 'text-[#C2410C]'
                }`}
              />
              <div className="mt-2.5 text-sm font-semibold">建立你的第一个人生项目</div>
              <p className={`mx-auto mt-1 max-w-md text-xs leading-relaxed ${mutedText}`}>
                每个项目会自动关联一篇标准大纲笔记；平时往「灵感收件箱」随手记，定期交给本地 AI 教练复盘进展、拆解卡点并颁发勋章。
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className={`mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
                  isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                新建人生项目
              </button>
            </div>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2">
              {projects.map((project) => {
                const staleDays = computeStaleDays(project);
                const isStale = project.status === 'active' && staleDays >= 7;
                const projectBadges = badges.filter((b) => b.projectId === project.id);
                const hasLinkedDoc = docIds.has(project.docId);
                const isLogging = loggingProjectId === project.id;
                const isEditingBlocker = blockerEditingId === project.id;
                const isConfirmDel = confirmDeleteProjectId === project.id;

                return (
                  <div
                    key={project.id}
                    className={`flex flex-col justify-between gap-3.5 rounded-2xl p-4 sm:p-5 ${surfaceClass}`}
                  >
                    <div className="space-y-3">
                      {/* Card Top Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-base font-bold">{project.title}</h3>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                project.status === 'completed'
                                  ? isDusk
                                    ? 'bg-emerald-500/18 text-emerald-300'
                                    : 'bg-emerald-100 text-emerald-700'
                                  : project.status === 'paused'
                                    ? isDusk
                                      ? 'bg-white/10 text-[#9aa7b4]'
                                      : 'bg-stone-100 text-stone-500'
                                    : isDusk
                                      ? 'bg-[#ffd966]/16 text-[#ffd966]'
                                      : 'bg-orange-100 text-[#C2410C]'
                              }`}
                            >
                              {project.status === 'paused' && <PauseCircle className="h-2.5 w-2.5" />}
                              {STATUS_META[project.status].label}
                            </span>
                          </div>
                          {project.goal && (
                            <p className={`mt-1 text-xs leading-relaxed ${mutedText}`}>
                              {project.goal}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <select
                            aria-label="项目状态"
                            value={project.status}
                            onChange={(e) =>
                              onUpdateProject(project.id, {
                                status: e.target.value as ProjectStatus,
                              })
                            }
                            className={`rounded-lg border px-1.5 py-1 text-[11px] focus:outline-none ${
                              isDusk
                                ? 'border-white/12 bg-[#090c18]/75 text-[#bcc6ce]'
                                : 'border-stone-200 bg-stone-50 text-stone-600'
                            }`}
                          >
                            <option value="active">进行中</option>
                            <option value="paused">已暂停</option>
                            <option value="completed">已完成</option>
                          </select>

                          {isConfirmDel ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteProjectId(null);
                                onDeleteProject(project.id);
                              }}
                              title="仅移除项目卡片，原大纲笔记保留"
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-medium text-white"
                            >
                              确认移出
                            </button>
                          ) : (
                            <button
                              type="button"
                              title="移出项目看板（保留关联大纲笔记）"
                              onClick={() => setConfirmDeleteProjectId(project.id)}
                              className={`rounded-lg p-1.5 transition ${
                                isDusk
                                  ? 'text-[#7c8994] hover:bg-white/10 hover:text-rose-300'
                                  : 'text-stone-400 hover:bg-stone-100 hover:text-rose-600'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className={mutedText}>
                            {formatRecency(staleDays)}
                            {projectBadges.length > 0 && ` · ${projectBadges.length} 枚勋章`}
                          </span>
                          <span className="font-semibold">{project.progress}%</span>
                        </div>
                        <div
                          className={`h-2 w-full overflow-hidden rounded-full ${
                            isDusk ? 'bg-white/10' : 'bg-stone-200/80'
                          }`}
                        >
                          <div
                            style={{ width: `${project.progress}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
                              project.status === 'completed'
                                ? 'bg-emerald-400'
                                : isDusk
                                  ? 'bg-gradient-to-r from-[#ffd966]/80 to-[#ffd966]'
                                  : 'bg-[#C2410C]'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Gentle Non-Judgmental Coaching Prompt on Stale Active Projects */}
                      {isStale && (
                        <div
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
                            isDusk
                              ? 'border-[#ffd966]/25 bg-[#ffd966]/8 text-[#f1f5f4]'
                              : 'border-amber-200 bg-amber-50/80 text-stone-700'
                          }`}
                        >
                          <MessageSquareHeart
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isDusk ? 'text-[#ffd966]' : 'text-amber-600'
                            }`}
                          />
                          <span>
                            已停顿 {staleDays} 天 -- 不用评判自己，试试把下一步缩成 5 分钟能做完的小动作，或把卡点记在下方找 AI 教练一起拆解。
                          </span>
                        </div>
                      )}

                      {/* Current Blocker Box */}
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          isDusk
                            ? 'border-white/10 bg-[#090c18]/45'
                            : 'border-stone-200/80 bg-[#FBF9F5]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[11px] font-medium ${mutedText}`}>当前卡点</span>
                          {!isEditingBlocker && (
                            <button
                              type="button"
                              onClick={() => {
                                setBlockerEditingId(project.id);
                                setBlockerDraft(project.currentBlocker ?? '');
                              }}
                              className={`text-[11px] transition ${
                                isDusk
                                  ? 'text-[#ffd966]/85 hover:text-[#ffd966]'
                                  : 'text-[#C2410C] hover:underline'
                              }`}
                            >
                              {project.currentBlocker ? '修改' : '+ 记录卡点'}
                            </button>
                          )}
                        </div>

                        {isEditingBlocker ? (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={blockerDraft}
                              onChange={(e) => setBlockerDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                if (e.key === 'Enter') {
                                  onUpdateProject(project.id, { currentBlocker: blockerDraft });
                                  setBlockerEditingId(null);
                                }
                                if (e.key === 'Escape') setBlockerEditingId(null);
                              }}
                              placeholder="写下卡住的具体环节，留空表示已攻克..."
                              className={`min-w-0 flex-1 py-1.5 text-xs ${inputClass}`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateProject(project.id, { currentBlocker: blockerDraft });
                                setBlockerEditingId(null);
                              }}
                              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                                isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
                              }`}
                            >
                              保存
                            </button>
                          </div>
                        ) : (
                          <p className={`mt-1 leading-relaxed ${project.currentBlocker ? '' : mutedText}`}>
                            {project.currentBlocker || '暂无卡点 -- 保持节奏，有阻塞随时记下来'}
                          </p>
                        )}
                      </div>

                      {/* Quick Progress Log Form */}
                      {isLogging && (
                        <div
                          className={`space-y-2.5 rounded-xl border p-3 ${
                            isDusk
                              ? 'border-[#ffd966]/30 bg-[#090c18]/75'
                              : 'border-orange-200 bg-orange-50/50'
                          }`}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={progressNote}
                            onChange={(e) => setProgressNote(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                              if (e.key === 'Enter') submitProgress(project.id);
                            }}
                            placeholder="记录今天的推进或心得（将自动带日期写入项目大纲）..."
                            className={`w-full text-xs ${inputClass}`}
                          />
                          <div className="flex items-center gap-3">
                            <span className={`shrink-0 text-xs ${mutedText}`}>
                              进度：{progressDraft}%
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={progressDraft}
                              onChange={(e) => setProgressDraft(Number(e.target.value))}
                              className="flex-1 accent-amber-400"
                            />
                            <button
                              type="button"
                              onClick={() => submitProgress(project.id)}
                              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                                isDusk ? 'bg-[#ffd966] text-[#0b0f20]' : 'bg-stone-900 text-white'
                              }`}
                            >
                              存入日志
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Card Footer Actions */}
                    <div
                      className={`flex items-center justify-between gap-2 border-t pt-3 ${
                        isDusk ? 'border-white/10' : 'border-stone-200/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openProgressLogger(project)}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                          isLogging
                            ? isDusk
                              ? 'border-[#ffd966]/45 bg-[#ffd966]/18 text-[#ffd966]'
                              : 'border-orange-300 bg-orange-50 text-[#C2410C]'
                            : isDusk
                              ? 'border-white/12 bg-white/6 text-[#f1f5f4] hover:border-[#ffd966]/40 hover:text-[#ffd966]'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:text-[#C2410C]'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        记一次推进
                      </button>

                      {hasLinkedDoc && (
                        <button
                          type="button"
                          onClick={() => onOpenProjectDoc(project.docId)}
                          className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                            isDusk
                              ? 'text-[#bcc6ce] hover:bg-white/8 hover:text-[#ffd966]'
                              : 'text-stone-600 hover:bg-stone-100 hover:text-[#C2410C]'
                          }`}
                        >
                          <span>打开大纲</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
