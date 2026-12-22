import { Check, Copy, Download, FileCode2, ImageDown, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  copyToClipboard,
  downloadTextFile,
  exportSvgToPng,
  sanitizeFilename,
} from '../core/exportUtils';
import { exportDocumentToMarkdown } from '../core/markdown';
import {
  DIAGRAM_THEMES,
  exportDiagramToMermaid,
  layoutTreeDiagram,
  renderDiagramSvg,
} from '../core/treeLayout';
import type {
  DiagramThemeId,
  MarkdownExportMode,
  MermaidExportStyle,
  NoteDocument,
  OutlineNode,
} from '../core/types';

interface ExportModalProps {
  doc: NoteDocument;
  focusedNode: OutlineNode | null;
  diagramTheme: DiagramThemeId;
  onChangeDiagramTheme: (theme: DiagramThemeId) => void;
  onClose: () => void;
}

const THEME_IDS: DiagramThemeId[] = ['fireflies-dusk', 'ocean', 'paper', 'minimal'];

export function ExportModal({
  doc,
  focusedNode,
  diagramTheme,
  onChangeDiagramTheme,
  onClose,
}: ExportModalProps) {
  const [activeTab, setActiveTab] = useState<'markdown' | 'diagram'>('markdown');
  const [useFocusedScope, setUseFocusedScope] = useState(Boolean(focusedNode));
  const [mdMode, setMdMode] = useState<MarkdownExportMode>('headings');
  const [headingDepth, setHeadingDepth] = useState<1 | 2 | 3>(1);
  const [pngScale, setPngScale] = useState<2 | 3>(2);
  const [transparentBg, setTransparentBg] = useState(false);
  const [mermaidStyle, setMermaidStyle] = useState<MermaidExportStyle>('flowchart');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveRootId = useFocusedScope && focusedNode ? focusedNode.id : null;
  const effectiveTitle = useFocusedScope && focusedNode ? focusedNode.text || doc.title : doc.title;
  const effectiveNodes = useFocusedScope && focusedNode ? focusedNode.children : doc.nodes;

  const markdownPreview = useMemo(
    () =>
      exportDocumentToMarkdown(doc, {
        mode: mdMode,
        headingDepth,
        rootNodeId: effectiveRootId,
        includeTitle: true,
      }),
    [doc, mdMode, headingDepth, effectiveRootId],
  );

  const diagramLayout = useMemo(
    () => layoutTreeDiagram(effectiveTitle, effectiveNodes),
    [effectiveTitle, effectiveNodes],
  );

  const svgString = useMemo(
    () => renderDiagramSvg(diagramLayout, diagramTheme, { transparentBg }),
    [diagramLayout, diagramTheme, transparentBg],
  );

  const mermaidCode = useMemo(
    () => exportDiagramToMermaid(effectiveTitle, effectiveNodes, mermaidStyle),
    [effectiveTitle, effectiveNodes, mermaidStyle],
  );

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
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
            <h2 className="text-base font-semibold text-[#f1f5f4]">导出笔记与结构图</h2>
            <p className="text-xs text-[#7c8994]">面向文章写作与归档 -- 干净无冗余格式</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c8994] transition hover:bg-white/8 hover:text-[#f1f5f4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs + Scope toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#090c18]/55 px-5 py-2.5">
          <div className="flex items-center rounded-lg bg-white/6 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('markdown')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'markdown'
                  ? 'bg-[#ffd966]/15 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'text-[#bcc6ce] hover:text-[#f1f5f4]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Markdown 文本
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('diagram')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'diagram'
                  ? 'bg-[#ffd966]/15 text-[#ffd966] ring-1 ring-[#ffd966]/35'
                  : 'text-[#bcc6ce] hover:text-[#f1f5f4]'
              }`}
            >
              <ImageDown className="h-3.5 w-3.5" />
              树状结构图 / Mermaid
            </button>
          </div>

          {focusedNode && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#ffd966]">
              <input
                type="checkbox"
                checked={useFocusedScope}
                onChange={(e) => setUseFocusedScope(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#ffd966]"
              />
              仅导出聚焦子树「{focusedNode.text.slice(0, 12)}」
            </label>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'markdown' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMdMode('headings')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      mdMode === 'headings'
                        ? 'border-[#ffd966]/45 bg-[#ffd966]/14 text-[#ffd966]'
                        : 'border-white/12 bg-white/5 text-[#bcc6ce] hover:border-white/25'
                    }`}
                  >
                    标题大纲（公众号推荐）
                  </button>
                  <button
                    type="button"
                    onClick={() => setMdMode('list')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      mdMode === 'list'
                        ? 'border-[#ffd966]/45 bg-[#ffd966]/14 text-[#ffd966]'
                        : 'border-white/12 bg-white/5 text-[#bcc6ce] hover:border-white/25'
                    }`}
                  >
                    标准嵌套列表
                  </button>
                </div>

                {mdMode === 'headings' && (
                  <div className="flex items-center gap-1.5 text-xs text-[#7c8994]">
                    <span>标题层级：</span>
                    {([1, 2, 3] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setHeadingDepth(d)}
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          headingDepth === d
                            ? 'bg-[#ffd966] text-[#0b0f20]'
                            : 'bg-white/8 text-[#bcc6ce] hover:bg-white/14'
                        }`}
                      >
                        前 {d} 级
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <pre className="max-h-72 overflow-auto rounded-xl border border-white/10 bg-[#090c18]/85 p-4 font-mono text-xs leading-relaxed text-[#eef2f8]">
                {markdownPreview}
              </pre>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(markdownPreview);
                    if (ok) markCopied('md');
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-3.5 py-2 text-xs font-medium text-[#f1f5f4] transition hover:bg-white/10"
                >
                  {copiedKey === 'md' ? (
                    <Check className="h-3.5 w-3.5 text-[#ffd966]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'md' ? '已复制' : '复制 Markdown'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      markdownPreview,
                      `${sanitizeFilename(effectiveTitle)}.md`,
                      'text/markdown;charset=utf-8',
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-[#ffd966] px-3.5 py-2 text-xs font-semibold text-[#0b0f20] transition hover:bg-[#ffe38a]"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载 .md 文件
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Image export options */}
              <div className="rounded-xl border border-white/10 bg-[#090c18]/55 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#f1f5f4]">
                    高清图片 / 矢量图导出（{diagramLayout.width} × {diagramLayout.height}）
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {THEME_IDS.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeDiagramTheme(id)}
                        className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                          diagramTheme === id
                            ? 'bg-[#ffd966] text-[#0b0f20]'
                            : 'bg-white/8 text-[#bcc6ce] hover:bg-white/14'
                        }`}
                      >
                        {DIAGRAM_THEMES[id].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#bcc6ce]">
                  <div className="flex items-center gap-1.5">
                    <span>清晰度：</span>
                    {([2, 3] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPngScale(s)}
                        className={`rounded px-2 py-0.5 font-medium ${
                          pngScale === s
                            ? 'bg-[#ffd966] text-[#0b0f20]'
                            : 'bg-white/8 text-[#bcc6ce]'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>

                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={transparentBg}
                      onChange={(e) => setTransparentBg(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#ffd966]"
                    />
                    透明背景
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportSvgToPng(
                        svgString,
                        diagramLayout.width,
                        diagramLayout.height,
                        pngScale,
                        `${sanitizeFilename(effectiveTitle)}-${pngScale}x.png`,
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-[#ffd966] px-3.5 py-2 text-xs font-semibold text-[#0b0f20] transition hover:bg-[#ffe38a]"
                  >
                    <ImageDown className="h-3.5 w-3.5" />
                    下载 {pngScale}x 高清 PNG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        svgString,
                        `${sanitizeFilename(effectiveTitle)}.svg`,
                        'image/svg+xml;charset=utf-8',
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-3.5 py-2 text-xs font-medium text-[#f1f5f4] transition hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载 SVG 矢量图
                  </button>
                </div>
              </div>

              {/* Mermaid code block */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#f1f5f4]">Mermaid 代码</span>
                    <div className="flex rounded-md bg-white/8 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setMermaidStyle('flowchart')}
                        className={`rounded px-2 py-0.5 font-medium ${
                          mermaidStyle === 'flowchart'
                            ? 'bg-[#ffd966]/18 text-[#ffd966]'
                            : 'text-[#bcc6ce]'
                        }`}
                      >
                        flowchart LR
                      </button>
                      <button
                        type="button"
                        onClick={() => setMermaidStyle('mindmap')}
                        className={`rounded px-2 py-0.5 font-medium ${
                          mermaidStyle === 'mindmap'
                            ? 'bg-[#ffd966]/18 text-[#ffd966]'
                            : 'text-[#bcc6ce]'
                        }`}
                      >
                        mindmap
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(`\`\`\`mermaid\n${mermaidCode}\`\`\``);
                      if (ok) markCopied('mermaid');
                    }}
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/6 px-2.5 py-1 text-xs font-medium text-[#f1f5f4] hover:bg-white/10"
                  >
                    {copiedKey === 'mermaid' ? (
                      <Check className="h-3.5 w-3.5 text-[#ffd966]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'mermaid' ? '已复制' : '复制代码块'}
                  </button>
                </div>

                <pre className="max-h-48 overflow-auto rounded-xl border border-white/10 bg-[#090c18]/85 p-3.5 font-mono text-xs leading-relaxed text-[#eef2f8]">
                  {mermaidCode}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
