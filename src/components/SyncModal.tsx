import {
  AlertTriangle,
  Check,
  Cloud,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ConnectionTestResult,
  GitHubSyncConfig,
  SyncSummary,
} from '../core/githubSync';
import type { SyncUiStatus } from '../store/useGitHubSync';

interface SyncModalProps {
  config: GitHubSyncConfig;
  configured: boolean;
  status: SyncUiStatus;
  lastSummary: SyncSummary | null;
  lastError: string | null;
  onTestConnection: (draft: GitHubSyncConfig) => Promise<ConnectionTestResult>;
  onSaveAndSync: (draft: GitHubSyncConfig) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onDisconnect: () => void;
  onClose: () => void;
}

function formatSyncTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function SyncModal({
  config,
  configured,
  status,
  lastSummary,
  lastError,
  onTestConnection,
  onSaveAndSync,
  onSyncNow,
  onDisconnect,
  onClose,
}: SyncModalProps) {
  const [draft, setDraft] = useState<GitHubSyncConfig>(config);
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const isBusy = status === 'syncing' || testing;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestConnection(draft);
      setTestResult(res);
      if (res.ok && res.defaultBranch && draft.branch !== res.defaultBranch) {
        setDraft((prev) => ({ ...prev, branch: res.defaultBranch! }));
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    await onSaveAndSync(draft);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060712]/72 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="dusk-glass-strong flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border text-[#f1f5f4]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ffd966]/14 text-[#ffd966] ring-1 ring-[#ffd966]/35">
              <Cloud className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#f1f5f4]">GitHub 私有仓库同步</h2>
              <p className="text-xs text-[#7c8994]">
                纯 .md 单源存储 · 仅使用单仓库最小权限 Fine-grained Token
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c8994] transition hover:bg-white/8 hover:text-[#f1f5f4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Status summary */}
          {lastSummary && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                lastSummary.conflicts > 0
                  ? 'border-amber-400/40 bg-amber-950/35 text-amber-200'
                  : 'border-[#ffd966]/25 bg-[#ffd966]/8 text-[#f1f5f4]'
              }`}
            >
              <div className="flex items-center justify-between font-medium">
                <span className="flex items-center gap-1.5">
                  {lastSummary.conflicts > 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <Check className="h-3.5 w-3.5 text-[#ffd966]" />
                  )}
                  上次同步：{formatSyncTime(lastSummary.syncedAt)}
                </span>
                <span className="text-[#bcc6ce]">
                  推送 {lastSummary.pushed} · 拉取 {lastSummary.pulled} · 冲突 {lastSummary.conflicts}
                </span>
              </div>
              {lastSummary.conflicts > 0 && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-amber-200/90">
                  检测到两端同时编辑了同一篇笔记：已保留远端版本，并将本机改动另存为「冲突副本」同步至仓库，请人工核对后合并，绝不会静默覆盖。
                </p>
              )}
            </div>
          )}

          {lastError && (
            <div className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
              {lastError}
            </div>
          )}

          {/* Form fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#bcc6ce]">
                GitHub 用户名（Owner）
              </label>
              <input
                type="text"
                value={draft.owner}
                onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
                placeholder="例如 your-username"
                className="w-full rounded-lg border border-white/12 bg-[#090c18]/75 px-3 py-2 text-xs text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#bcc6ce]">
                私有仓库名（Repo）
              </label>
              <input
                type="text"
                value={draft.repo}
                onChange={(e) => setDraft({ ...draft, repo: e.target.value })}
                placeholder="例如 my-notes"
                className="w-full rounded-lg border border-white/12 bg-[#090c18]/75 px-3 py-2 text-xs text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#bcc6ce]">分支（Branch）</label>
              <input
                type="text"
                value={draft.branch}
                onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
                placeholder="main"
                className="w-full rounded-lg border border-white/12 bg-[#090c18]/75 px-3 py-2 text-xs text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#bcc6ce]">
                笔记存放目录（Folder）
              </label>
              <input
                type="text"
                value={draft.folder}
                onChange={(e) => setDraft({ ...draft, folder: e.target.value })}
                placeholder="notes"
                className="w-full rounded-lg border border-white/12 bg-[#090c18]/75 px-3 py-2 text-xs text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#bcc6ce]">
              Fine-grained Personal Access Token
            </label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={draft.token}
                onChange={(e) => setDraft({ ...draft, token: e.target.value })}
                placeholder="github_pat_..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-lg border border-white/12 bg-[#090c18]/75 py-2 pr-10 pl-3 font-mono text-xs text-[#f1f5f4] placeholder:text-[#7c8994] focus:border-[#ffd966]/50 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                title={showToken ? '隐藏令牌' : '显示令牌'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#7c8994] hover:text-[#f1f5f4]"
              >
                {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#7c8994]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#ffd966]/80" />
              <span>令牌仅保存在当前设备的本地浏览器存储中，直接与 api.github.com 通信</span>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#090c18]/45 px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-medium text-[#f1f5f4]">编辑停顿后自动同步</div>
              <div className="text-[11px] text-[#7c8994]">
                停笔 3.5 秒自动提交，也可随时按 Cmd+S 手动触发
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.autoSync}
              onChange={(e) => setDraft({ ...draft, autoSync: e.target.checked })}
              className="h-4 w-4 rounded accent-[#ffd966]"
            />
          </label>

          {testResult && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                testResult.ok
                  ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-200'
                  : 'border-rose-400/35 bg-rose-950/35 text-rose-200'
              }`}
            >
              {testResult.message}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#090c18]/45 px-5 py-3">
          <div>
            {configured &&
              (confirmClear ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    onDisconnect();
                    setDraft({ ...draft, token: '' });
                  }}
                  className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                >
                  确认清除本地令牌
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[#7c8994] transition hover:bg-white/6 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  断开同步
                </button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleTest()}
              className="rounded-lg border border-white/12 bg-white/6 px-3 py-1.5 text-xs font-medium text-[#f1f5f4] transition hover:bg-white/12 disabled:opacity-45"
            >
              {testing ? '测试中...' : '测试连接'}
            </button>

            {configured && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onSyncNow()}
                className="flex items-center gap-1.5 rounded-lg border border-[#ffd966]/35 bg-[#ffd966]/12 px-3 py-1.5 text-xs font-medium text-[#ffd966] transition hover:bg-[#ffd966]/20 disabled:opacity-45"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`} />
                立即同步
              </button>
            )}

            <button
              type="button"
              disabled={isBusy || !draft.owner.trim() || !draft.repo.trim() || !draft.token.trim()}
              onClick={() => void handleSave()}
              className="flex items-center gap-1.5 rounded-lg bg-[#ffd966] px-4 py-1.5 text-xs font-semibold text-[#0b0f20] transition hover:bg-[#ffe38a] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {status === 'syncing' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              保存并同步
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
