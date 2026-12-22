import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { FirefliesDuskBg } from './components/FirefliesDuskBg';
import { ImportModal } from './components/ImportModal';
import { OutlineEditor } from './components/OutlineEditor';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TreeDiagramView } from './components/TreeDiagramView';
import { useNotesStore } from './store/useNotesStore';

export function App() {
  const {
    docs,
    activeDoc,
    focusNodeId,
    focusedNode,
    breadcrumbPath,
    viewMode,
    diagramTheme,
    canUndo,
    canRedo,
    selectDoc,
    setFocusNodeId,
    setViewMode,
    setDiagramTheme,
    createDocument,
    importMarkdownBatch,
    deleteDocument,
    renameDocument,
    updateActiveNodes,
    undo,
    redo,
  } = useNotesStore();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [windowFileDrag, setWindowFileDrag] = useState(false);

  if (!activeDoc) return null;

  const isDusk = diagramTheme === 'fireflies-dusk';
  const diagramTitle = focusedNode ? focusedNode.text || activeDoc.title : activeDoc.title;
  const diagramNodes = focusedNode ? focusedNode.children : activeDoc.nodes;

  const handleWindowDragOver = (e: React.DragEvent) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      if (!windowFileDrag) setWindowFileDrag(true);
    }
  };

  const handleWindowDrop = async (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    setWindowFileDrag(false);

    const files = Array.from(e.dataTransfer.files).filter(
      (f) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/'),
    );
    if (files.length === 0) return;

    const loaded = await Promise.all(
      files.map(async (f) => ({ raw: await f.text(), filename: f.name })),
    );
    importMarkdownBatch(loaded, 'new-doc');
  };

  return (
    <div
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setWindowFileDrag(false);
      }}
      onDrop={(e) => void handleWindowDrop(e)}
      className="relative flex h-screen w-screen overflow-hidden"
    >
      {/* Leftmost navigation sidebar -- solid opaque, isolated from workspace theme */}
      {sidebarOpen && (
        <Sidebar
          docs={docs}
          activeDocId={activeDoc.id}
          onSelectDoc={selectDoc}
          onCreateDoc={() => createDocument()}
          onDeleteDoc={deleteDocument}
          onOpenImport={() => setImportOpen(true)}
        />
      )}

      {/* Right workspace -- both Outline page and Tree Diagram share the active theme */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {isDusk && <FirefliesDuskBg />}

        <div className="relative z-10 flex h-full w-full flex-col overflow-hidden">
          <TopBar
            docTitle={activeDoc.title}
            breadcrumbPath={breadcrumbPath}
            sidebarOpen={sidebarOpen}
            viewMode={viewMode}
            theme={diagramTheme}
            canUndo={canUndo}
            canRedo={canRedo}
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            onSelectBreadcrumb={setFocusNodeId}
            onChangeViewMode={setViewMode}
            onChangeTheme={setDiagramTheme}
            onUndo={undo}
            onRedo={redo}
            onOpenImport={() => setImportOpen(true)}
            onOpenExport={() => setExportOpen(true)}
          />

          <main className="flex min-h-0 flex-1 overflow-hidden">
            {(viewMode === 'outline' || viewMode === 'split') && (
              <section
                className={`min-w-0 flex-1 ${
                  viewMode === 'split'
                    ? isDusk
                      ? 'border-r border-white/10'
                      : 'border-r border-stone-200/90'
                    : ''
                }`}
              >
                <OutlineEditor
                  doc={activeDoc}
                  focusNodeId={focusNodeId}
                  focusedNode={focusedNode}
                  theme={diagramTheme}
                  onRenameDoc={(title) => renameDocument(activeDoc.id, title)}
                  onUpdateNodes={updateActiveNodes}
                  onFocusNode={setFocusNodeId}
                  onUndo={undo}
                  onRedo={redo}
                />
              </section>
            )}

            {(viewMode === 'diagram' || viewMode === 'split') && (
              <section className="min-w-0 flex-1">
                <TreeDiagramView
                  rootTitle={diagramTitle}
                  nodes={diagramNodes}
                  isFocusedScope={Boolean(focusedNode)}
                  theme={diagramTheme}
                  onChangeTheme={setDiagramTheme}
                />
              </section>
            )}
          </main>
        </div>
      </div>

      {/* Global drag-drop .md overlay */}
      {windowFileDrag && (
        <div
          onDragLeave={() => setWindowFileDrag(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060712]/75 backdrop-blur-sm"
        >
          <div className="dusk-glass-accent flex flex-col items-center gap-3 rounded-2xl border px-10 py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#ffd966]/18 text-[#ffd966] ring-1 ring-[#ffd966]/40">
              <FileUp className="h-6 w-6" />
            </div>
            <div className="text-base font-semibold text-[#f1f5f4]">
              松开即可导入 Markdown 笔记
            </div>
            <div className="text-xs text-[#bcc6ce]">
              支持单个或多个 .md 文件，自动还原大纲与树状结构图
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <ImportModal
          activeDocTitle={activeDoc.title}
          onImport={importMarkdownBatch}
          onClose={() => setImportOpen(false)}
        />
      )}

      {exportOpen && (
        <ExportModal
          doc={activeDoc}
          focusedNode={focusedNode}
          diagramTheme={diagramTheme}
          onChangeDiagramTheme={setDiagramTheme}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
