export interface OutlineNode {
  id: string;
  text: string;
  collapsed?: boolean;
  children: OutlineNode[];
}

export interface NoteDocument {
  id: string;
  title: string;
  folder?: string;
  createdAt: string;
  updatedAt: string;
  nodes: OutlineNode[];
}

export type ViewMode = 'outline' | 'split' | 'diagram';

export type MarkdownExportMode = 'list' | 'headings';

export type DiagramThemeId = 'fireflies-dusk' | 'paper';

export type MermaidExportStyle = 'flowchart' | 'mindmap';

export interface MarkdownExportOptions {
  mode: MarkdownExportMode;
  headingDepth?: 1 | 2 | 3;
  rootNodeId?: string | null;
  includeTitle?: boolean;
}
