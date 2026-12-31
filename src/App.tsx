import { Cloud, FileUp, FolderOpen, ListTree, Network, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { FirefliesDuskBg } from './components/FirefliesDuskBg';
import { ImportModal } from './components/ImportModal';
import { LifeProjectsView } from './components/LifeProjectsView';
import { MobileDocsList } from './components/MobileDocsList';
import { MobileQuickCapture } from './components/MobileQuickCapture';
import { OutlineEditor } from './components/OutlineEditor';
import { Sidebar } from './components/Sidebar';
import { SyncModal } from './components/SyncModal';
import { TopBar } from './components/TopBar';
import { TreeDiagramView } from './components/TreeDiagramView';
import { useGitHubSync } from './store/useGitHubSync';
import { useNotesStore } from './store/useNotesStore';

type MobileTab = 'docs' | 'capture' | 'outline' | 'diagram' | 'projects';

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export function App() {
  const {
    docs,
    folders,
    projects,
    badges,
    deletedDocIds,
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
    createFolder,
    renameFolder,
    deleteFolder,
    moveDocumentToFolder,
    importMarkdownBatch,
    quickCapture,
    openOrCreateInbox,
    deleteDocument,
    renameDocument,
    updateActiveNodes,
    applySyncedDocs,
    createLifeProject,
    updateLifeProject,
    logProjectProgress,
    deleteLifeProject,
    awardBadge,
    deleteBadge,
    undo,
    redo,
  } = useNotesStore();

  const sync = useGitHubSync({
    docs,
    folders,
    projects,
    badges,
    deletedDocIds,
    onApplySynced: applySyncedDocs,
  });

  const isMobile = useIsMobileViewport();
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('docs');
  const [desktopProjectsOpen, setDesktopProjectsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [windowFileDrag, setWindowFileDrag] = useState(false);

  if (!activeDoc) return null;

  const isDusk = diagramTheme === 'fireflies-dusk';
  const diagramTitle = focusedNode ? focusedNode.text || activeDoc.title : activeDoc.title;
  const diagramNodes = focusedNode ? focusedNode.children : activeDoc.nodes;
  const inboxDoc = docs.find((d) => d.title === '灵感收件箱') ?? null;
  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;
  const syncRepoLabel =
    sync.config.owner && sync.config.repo
      ? `${sync.config.owner}/${sync.config.repo}`
      : undefined;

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

  const showProjects = isMobile ? mobileTab === 'projects' : desktopProjectsOpen;
  const showOutline = !showProjects && (isMobile
    ? mobileTab === 'outline'
    : viewMode === 'outline' || viewMode === 'split');
  const showDiagram = !showProjects && (isMobile
    ? mobileTab === 'diagram'
    : viewMode === 'diagram' || viewMode === 'split');

  return (
    <div
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setWindowFileDrag(false);
      }}
      onDrop={(e) => void handleWindowDrop(e)}
      className="relative flex h-[100dvh] w-screen overflow-hidden"
    >
      {/* Desktop persistent left sidebar -- solid opaque, isolated from workspace theme */}
      {!isMobile && desktopSidebarOpen && (
        <Sidebar
          docs={docs}
          folders={folders}
          activeDocId={activeDoc.id}
          inboxDoc={inboxDoc}
          projectsViewOpen={desktopProjectsOpen}
          activeProjectsCount={activeProjectsCount}
          badgesCount={badges.length}
          syncStatus={sync.status}
          syncRepoLabel={syncRepoLabel}
          onSelectDoc={(id) => {
            setDesktopProjectsOpen(false);
            selectDoc(id);
          }}
          onOpenInbox={() => {
            setDesktopProjectsOpen(false);
            openOrCreateInbox();
          }}
          onOpenProjects={() => setDesktopProjectsOpen(true)}
          onQuickCaptureInbox={(text) => {
            quickCapture(text, 'inbox');
          }}
          onCreateDoc={(folder) => {
            setDesktopProjectsOpen(false);
            createDocument(undefined, folder);
          }}
          onDeleteDoc={deleteDocument}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={deleteFolder}
          onMoveDocToFolder={moveDocumentToFolder}
          onOpenImport={() => setImportOpen(true)}
          onOpenSync={() => setSyncOpen(true)}
        />
      )}

      {/* Mobile slide-over drawer sidebar */}
      {isMobile && mobileDrawerOpen && (
        <div
          onClick={() => setMobileDrawerOpen(false)}
          className="fixed inset-0 z-40 flex bg-black/60 backdrop-blur-[1px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            <Sidebar
              docs={docs}
              folders={folders}
              activeDocId={activeDoc.id}
              inboxDoc={inboxDoc}
              projectsViewOpen={mobileTab === 'projects'}
              activeProjectsCount={activeProjectsCount}
              badgesCount={badges.length}
              syncStatus={sync.status}
              syncRepoLabel={syncRepoLabel}
              isMobileDrawer
              onSelectDoc={(id) => {
                selectDoc(id);
                setMobileTab('outline');
              }}
              onOpenInbox={() => {
                openOrCreateInbox();
                setMobileTab('outline');
              }}
              onOpenProjects={() => setMobileTab('projects')}
              onQuickCaptureInbox={(text) => {
                quickCapture(text, 'inbox');
              }}
              onCreateDoc={(folder) => {
                createDocument(undefined, folder);
                setMobileTab('outline');
              }}
              onDeleteDoc={deleteDocument}
              onCreateFolder={createFolder}
              onRenameFolder={renameFolder}
              onDeleteFolder={deleteFolder}
              onMoveDocToFolder={moveDocumentToFolder}
              onOpenImport={() => setImportOpen(true)}
              onOpenSync={() => setSyncOpen(true)}
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main workspace -- Outline, Quick Capture & Tree Diagram share active theme */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {isDusk && <FirefliesDuskBg />}

        <div className="relative z-10 flex h-full w-full flex-col overflow-hidden">
          <TopBar
            docTitle={showProjects ? '人生项目' : activeDoc.title}
            breadcrumbPath={showProjects ? [] : breadcrumbPath}
            sidebarOpen={isMobile ? mobileDrawerOpen : desktopSidebarOpen}
            viewMode={viewMode}
            theme={diagramTheme}
            syncStatus={sync.status}
            canUndo={canUndo}
            canRedo={canRedo}
            onToggleSidebar={() =>
              isMobile
                ? setMobileDrawerOpen((o) => !o)
                : setDesktopSidebarOpen((o) => !o)
            }
            onSelectBreadcrumb={(nodeId) => {
              setDesktopProjectsOpen(false);
              setFocusNodeId(nodeId);
            }}
            onChangeViewMode={(mode) => {
              setDesktopProjectsOpen(false);
              setViewMode(mode);
            }}
            onChangeTheme={setDiagramTheme}
            onUndo={undo}
            onRedo={redo}
            onOpenSync={() => setSyncOpen(true)}
            onOpenImport={() => setImportOpen(true)}
            onOpenExport={() => setExportOpen(true)}
          />

          <main className="flex min-h-0 flex-1 overflow-hidden">
            {isMobile && mobileTab === 'docs' && (
              <section className="min-w-0 flex-1">
                <MobileDocsList
                  docs={docs}
                  folders={folders}
                  activeDocId={activeDoc.id}
                  inboxDoc={inboxDoc}
                  activeProjectsCount={activeProjectsCount}
                  badgesCount={badges.length}
                  theme={diagramTheme}
                  onSelectDoc={(id) => {
                    selectDoc(id);
                    setMobileTab('outline');
                  }}
                  onOpenInbox={() => {
                    openOrCreateInbox();
                    setMobileTab('outline');
                  }}
                  onOpenProjects={() => setMobileTab('projects')}
                  onCreateDoc={(folder) => {
                    createDocument(undefined, folder);
                    setMobileTab('outline');
                  }}
                  onDeleteDoc={deleteDocument}
                  onCreateFolder={createFolder}
                  onDeleteFolder={deleteFolder}
                  onMoveDocToFolder={moveDocumentToFolder}
                  onOpenImport={() => setImportOpen(true)}
                />
              </section>
            )}

            {showProjects && (
              <section className="min-w-0 flex-1">
                <LifeProjectsView
                  projects={projects}
                  badges={badges}
                  docs={docs}
                  theme={diagramTheme}
                  onCreateProject={createLifeProject}
                  onUpdateProject={updateLifeProject}
                  onLogProgress={logProjectProgress}
                  onDeleteProject={deleteLifeProject}
                  onAwardBadge={awardBadge}
                  onDeleteBadge={deleteBadge}
                  onOpenProjectDoc={(docId) => {
                    selectDoc(docId);
                    setDesktopProjectsOpen(false);
                    if (isMobile) setMobileTab('outline');
                  }}
                />
              </section>
            )}

            {isMobile && mobileTab === 'capture' && (
              <section className="min-w-0 flex-1">
                <MobileQuickCapture
                  activeDoc={activeDoc}
                  inboxDoc={inboxDoc}
                  theme={diagramTheme}
                  onCapture={quickCapture}
                  onJumpToDoc={(docId) => {
                    selectDoc(docId);
                    setMobileTab('outline');
                  }}
                />
              </section>
            )}

            {showOutline && (
              <section
                className={`min-w-0 flex-1 ${
                  !isMobile && viewMode === 'split'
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

            {showDiagram && (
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

          {/* Mobile iPhone-style bottom tab bar */}
          {isMobile && (
            <nav
              className={`grid shrink-0 grid-cols-5 border-t pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${
                isDusk
                  ? 'dusk-glass border-white/10 text-[#bcc6ce]'
                  : 'border-stone-200 bg-white/95 text-stone-500 backdrop-blur-xs'
              }`}
            >
              {[
                { id: 'docs' as const, label: '目录', icon: FolderOpen },
                { id: 'capture' as const, label: '速记', icon: Zap },
                { id: 'outline' as const, label: '大纲', icon: ListTree },
                { id: 'diagram' as const, label: '结构图', icon: Network },
              ].map(({ id, label, icon: Icon }) => {
                const active = mobileTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMobileTab(id)}
                    className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? isDusk
                          ? 'text-[#ffd966]'
                          : 'text-sky-700'
                        : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setSyncOpen(true)}
                className="flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium transition"
              >
                <Cloud
                  className={`h-4 w-4 ${
                    sync.status === 'synced'
                      ? 'text-emerald-400'
                      : sync.status === 'conflict'
                        ? 'text-amber-400'
                        : sync.status === 'error'
                          ? 'text-rose-400'
                          : ''
                  }`}
                />
                <span>同步</span>
              </button>
            </nav>
          )}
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

      {syncOpen && (
        <SyncModal
          config={sync.config}
          configured={sync.configured}
          status={sync.status}
          lastSummary={sync.lastSummary}
          lastError={sync.lastError}
          onTestConnection={sync.testConnection}
          onSaveAndSync={async (draft) => {
            const saved = sync.saveConfig(draft);
            await sync.runSync(saved);
          }}
          onSyncNow={async () => {
            await sync.runSync();
          }}
          onDisconnect={sync.clearConfig}
          onClose={() => setSyncOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
