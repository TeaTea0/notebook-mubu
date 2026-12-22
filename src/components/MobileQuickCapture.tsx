import { ArrowRight, Check, Inbox, Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { DiagramThemeId, NoteDocument } from '../core/types';

interface MobileQuickCaptureProps {
  activeDoc: NoteDocument;
  inboxDoc: NoteDocument | null;
  theme: DiagramThemeId;
  onCapture: (text: string, target: 'inbox' | 'active') => string | null;
  onJumpToDoc: (docId: string) => void;
}

export function MobileQuickCapture({
  activeDoc,
  inboxDoc,
  theme,
  onCapture,
  onJumpToDoc,
}: MobileQuickCaptureProps) {
  const [target, setTarget] = useState<'inbox' | 'active'>('inbox');
  const [text, setText] = useState('');
  const [savedTip, setSavedTip] = useState(false);

  const isDusk = theme === 'fireflies-dusk';
  const isPaper = theme === 'paper';

  const targetDoc = target === 'inbox' ? inboxDoc : activeDoc;
  const recentItems = (targetDoc?.nodes ?? [])
    .filter((n) => n.text.trim() !== '')
    .slice(0, 6);

  const handleSubmit = () => {
    if (!text.trim()) return;
    const savedDocId = onCapture(text, target);
    if (savedDocId) {
      setText('');
      setSavedTip(true);
      window.setTimeout(() => setSavedTip(false), 1600);
    }
  };

  const containerClass = isDusk
    ? 'bg-[#060712]/16 text-[#f1f5f4]'
    : isPaper
      ? 'bg-[#FBF9F5] text-stone-900'
      : 'bg-white text-slate-900';

  const cardClass = isDusk
    ? 'dusk-glass border'
    : isPaper
      ? 'border border-stone-200/90 bg-white shadow-xs'
      : 'border border-slate-200/90 bg-white shadow-xs';

  return (
    <div className={`flex h-full flex-col overflow-y-auto px-4 pt-5 pb-24 ${containerClass}`}>
      <div className="mx-auto w-full max-w-lg space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">随时速记</h1>
            <p className={`mt-0.5 text-xs ${isDusk ? 'text-[#bcc6ce]' : 'text-stone-500'}`}>
              记完自动缓存并同步至 GitHub 私有仓库
            </p>
          </div>
          <Sparkles className={`h-5 w-5 ${isDusk ? 'text-[#ffd966]' : 'text-sky-600'}`} />
        </div>

        {/* Target switcher */}
        <div
          className={`grid grid-cols-2 gap-1.5 rounded-xl p-1 ${
            isDusk ? 'border border-white/10 bg-[#090c18]/55' : 'bg-stone-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setTarget('inbox')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
              target === 'inbox'
                ? isDusk
                  ? 'bg-[#ffd966]/16 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'bg-white text-stone-900 shadow-xs'
                : isDusk
                  ? 'text-[#bcc6ce]'
                  : 'text-stone-500'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            灵感收件箱
          </button>
          <button
            type="button"
            onClick={() => setTarget('active')}
            className={`truncate rounded-lg px-2 py-2 text-xs font-medium transition ${
              target === 'active'
                ? isDusk
                  ? 'bg-[#ffd966]/16 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'bg-white text-stone-900 shadow-xs'
                : isDusk
                  ? 'text-[#bcc6ce]'
                  : 'text-stone-500'
            }`}
          >
            当前：{activeDoc.title || '未命名笔记'}
          </button>
        </div>

        {/* Capture box */}
        <div className={`rounded-2xl p-4 ${cardClass}`}>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'记下一条灵感、选题或待办...\n支持一次输入多行，每行自动生成一条大纲节点'}
            className={`w-full resize-none bg-transparent text-[15px] leading-relaxed focus:outline-none ${
              isDusk
                ? 'text-[#f1f5f4] placeholder:text-[#7c8994]'
                : 'text-stone-800 placeholder:text-stone-400'
            }`}
          />

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
            <span className={`text-[11px] ${isDusk ? 'text-[#7c8994]' : 'text-stone-400'}`}>
              {savedTip ? '已写入并排队同步' : '每行自动存为独立节点'}
            </span>
            <button
              type="button"
              disabled={!text.trim()}
              onClick={handleSubmit}
              className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-40 ${
                isDusk
                  ? 'bg-[#ffd966] text-[#0b0f20] hover:bg-[#ffe38a]'
                  : 'bg-stone-900 text-white hover:bg-stone-800'
              }`}
            >
              {savedTip ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {savedTip ? '已记下' : '记一条'}
            </button>
          </div>
        </div>

        {/* Recent items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className={`text-xs font-medium ${isDusk ? 'text-[#bcc6ce]' : 'text-stone-600'}`}>
              最近记录（{targetDoc?.title ?? '灵感收件箱'}）
            </span>
            {targetDoc && (
              <button
                type="button"
                onClick={() => onJumpToDoc(targetDoc.id)}
                className={`flex items-center gap-1 text-xs font-medium ${
                  isDusk ? 'text-[#ffd966]' : 'text-sky-700'
                }`}
              >
                去整理大纲
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className={`divide-y rounded-2xl ${cardClass} ${isDusk ? 'divide-white/8' : 'divide-stone-100'}`}>
            {recentItems.length > 0 ? (
              recentItems.map((item) => (
                <div key={item.id} className="flex items-start gap-2.5 px-4 py-3 text-sm">
                  <span
                    className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                      isDusk ? 'bg-[#ffd966]' : 'bg-sky-600'
                    }`}
                  />
                  <span className="leading-relaxed">{item.text}</span>
                </div>
              ))
            ) : (
              <div className={`px-4 py-6 text-center text-xs ${isDusk ? 'text-[#7c8994]' : 'text-stone-400'}`}>
                还没有记录，在上方写下第一条灵感吧
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
