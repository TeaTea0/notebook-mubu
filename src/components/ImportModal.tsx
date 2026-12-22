import { Check, ClipboardPaste, FileText, FileUp, Sparkles, Upload, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { countOutlineNodes, parseMarkdownDocument } from '../core/markdown';

export type ImportTargetMode = 'new-doc' | 'append-current';

interface ImportModalProps {
  activeDocTitle: string;
  onImport: (items: Array<{ raw: string; filename?: string }>, mode: ImportTargetMode) => void;
  onClose: () => void;
}

const SAMPLE_PASTE = `# 产品复盘笔记

## 本周亮点
- 完成大纲转树状图核心功能
  - 支持暮色萤火主题
  - 支持高清 PNG 与 Mermaid 导出
- 梳理了 GitHub 私有仓库同步方案

## 下周计划
- 接入 GitHub Fine-grained Token 同步
- 适配 iPhone 轻量速记视图`;

export function ImportModal({ activeDocTitle, onImport, onClose }: ImportModalProps) {
  const [activeTab, setActiveTab] = useState<'file' | 'paste'>('file');
  const [targetMode, setTargetMode] = useState<ImportTargetMode>('new-doc');
  const [pastedText, setPastedText] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<Array<{ name: string; raw: string }>>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const readFileList = async (files: FileList | File[]) => {
    const valid = Array.from(files).filter((f) =>
      /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/'),
    );
    if (valid.length === 0) {
      setError('请选择 .md、.markdown 或 .txt 文本文件');
      return;
    }
    setError(null);
    const loaded = await Promise.all(
      valid.map(async (f) => ({
        name: f.name,
        raw: await f.text(),
      })),
    );
    setSelectedFiles(loaded);
  };

  const pastePreview = useMemo(() => {
    if (!pastedText.trim()) return null;
    const parsed = parseMarkdownDocument(pastedText);
    return {
      title: parsed.title,
      nodeCount: countOutlineNodes(parsed.nodes),
      topNodes: parsed.nodes.slice(0, 5),
    };
  }, [pastedText]);

  const filePreviews = useMemo(
    () =>
      selectedFiles.map((file) => {
        const parsed = parseMarkdownDocument(file.raw);
        const title =
          parsed.title === '未命名笔记'
            ? file.name.replace(/\.(md|markdown|txt)$/i, '')
            : parsed.title;
        return {
          name: file.name,
          title,
          nodeCount: countOutlineNodes(parsed.nodes),
        };
      }),
    [selectedFiles],
  );

  const canConfirm =
    activeTab === 'file' ? selectedFiles.length > 0 : pastedText.trim().length > 0;

  const handleConfirm = () => {
    if (activeTab === 'file') {
      if (selectedFiles.length === 0) return;
      onImport(
        selectedFiles.map((f) => ({ raw: f.raw, filename: f.name })),
        targetMode,
      );
      onClose();
      return;
    }

    if (!pastedText.trim()) return;
    onImport([{ raw: pastedText }], targetMode);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060712]/70 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="dusk-glass-strong flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border text-[#f1f5f4]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#f1f5f4]">导入 Markdown 笔记</h2>
            <p className="text-xs text-[#7c8994]">
              自动识别 # / ## 标题层级、缩进列表、有序列表与 YAML frontmatter
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c8994] transition hover:bg-white/8 hover:text-[#f1f5f4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs + target mode */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#090c18]/55 px-5 py-2.5">
          <div className="flex items-center rounded-lg bg-white/6 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('file')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'file'
                  ? 'bg-[#ffd966]/15 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'text-[#bcc6ce] hover:text-[#f1f5f4]'
              }`}
            >
              <FileUp className="h-3.5 w-3.5" />
              上传 .md 文件
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('paste')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'paste'
                  ? 'bg-[#ffd966]/15 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'text-[#bcc6ce] hover:text-[#f1f5f4]'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              粘贴 Markdown 文本
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTargetMode('new-doc')}
              className={`rounded-md px-2.5 py-1 transition ${
                targetMode === 'new-doc'
                  ? 'bg-white/12 font-medium text-[#f1f5f4]'
                  : 'text-[#7c8994] hover:text-[#bcc6ce]'
              }`}
            >
              新建笔记
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('append-current')}
              title={`追加到「${activeDocTitle}」末尾`}
              className={`rounded-md px-2.5 py-1 transition ${
                targetMode === 'append-current'
                  ? 'bg-white/12 font-medium text-[#f1f5f4]'
                  : 'text-[#7c8994] hover:text-[#bcc6ce]'
              }`}
            >
              追加到当前笔记
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'file' ? (
            <div className="space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files.length > 0) {
                    void readFileList(e.dataTransfer.files);
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition ${
                  isDragging
                    ? 'border-[#ffd966] bg-[#ffd966]/10'
                    : 'border-white/15 bg-[#090c18]/45 hover:border-[#ffd966]/45 hover:bg-[#101423]/70'
                }`}
              >
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#ffd966]/12 text-[#ffd966] ring-1 ring-[#ffd966]/30">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-[#f1f5f4]">
                  点击选择或将 .md 文件拖放到这里
                </div>
                <div className="mt-1 text-xs text-[#7c8994]">
                  支持同时导入多个 .md / .markdown / .txt 文件，原层级无损转为大纲节点
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".md,.markdown,.txt"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void readFileList(e.target.files);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-400/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              {filePreviews.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#bcc6ce]">
                    已就绪（{filePreviews.length} 个文件）
                  </div>
                  <div className="space-y-1.5">
                    {filePreviews.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1019]/70 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#ffd966]" />
                          <span className="truncate font-medium text-[#f1f5f4]">{item.title}</span>
                          <span className="truncate text-[#7c8994]">({item.name})</span>
                        </div>
                        <span className="shrink-0 text-[#ffd966]">{item.nodeCount} 个节点</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#bcc6ce]">
                  粘贴任意 Markdown 大纲或文章内容
                </span>
                <button
                  type="button"
                  onClick={() => setPastedText(SAMPLE_PASTE)}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#ffd966] transition hover:bg-[#ffd966]/10"
                >
                  <Sparkles className="h-3 w-3" />
                  填入示例
                </button>
              </div>

              <textarea
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={'# 标题\n\n## 第一部分\n- 要点 1\n  - 细节点'}
                className="w-full rounded-xl border border-white/12 bg-[#090c18]/80 p-3.5 font-mono text-xs leading-relaxed text-[#eef2f8] placeholder:text-[#7c8994]/70 focus:border-[#ffd966]/50 focus:outline-none"
              />

              {pastePreview && (
                <div className="rounded-xl border border-[#ffd966]/25 bg-[#ffd966]/6 p-3 text-xs">
                  <div className="flex items-center justify-between text-[#ffd966]">
                    <span className="font-medium">解析预览：{pastePreview.title}</span>
                    <span>共 {pastePreview.nodeCount} 个节点</span>
                  </div>
                  <div className="mt-2 space-y-1 text-[#bcc6ce]">
                    {pastePreview.topNodes.map((n) => (
                      <div key={n.id} className="truncate">
                        • {n.text || '（空节点）'}
                        {n.children.length > 0 && (
                          <span className="ml-1.5 text-[#7c8994]">
                            （含 {n.children.length} 个子项）
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#090c18]/45 px-5 py-3">
          <span className="text-[11px] text-[#7c8994]">
            {targetMode === 'append-current'
              ? `将追加到当前笔记「${activeDocTitle || '未命名笔记'}」末尾`
              : '将作为独立笔记加入左侧目录并立即打开'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/12 px-3.5 py-1.5 text-xs text-[#bcc6ce] transition hover:bg-white/6 hover:text-[#f1f5f4]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="flex items-center gap-1.5 rounded-lg bg-[#ffd966] px-4 py-1.5 text-xs font-semibold text-[#0b0f20] transition hover:bg-[#ffe38a] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              确认导入
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
