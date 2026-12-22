import type { DiagramThemeId, MermaidExportStyle, OutlineNode } from './types';

export interface LayoutNode {
  id: string;
  text: string;
  lines: string[];
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  branchIndex: number;
}

export interface LayoutEdge {
  id: string;
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  branchIndex: number;
}

export interface DiagramLayout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

export interface DiagramTheme {
  id: DiagramThemeId;
  name: string;
  isDark?: boolean;
  bg: string;
  bgGradient?: [string, string, string];
  rootFill: string;
  rootText: string;
  rootBorder: string;
  branchAccents: string[];
  branchBg: string[];
  level1Text: string;
  leafFill: string;
  leafBorder: string;
  leafText: string;
  edgeOpacity: number;
}

export const DIAGRAM_THEMES: Record<DiagramThemeId, DiagramTheme> = {
  'fireflies-dusk': {
    id: 'fireflies-dusk',
    name: '暮色萤火',
    isDark: true,
    bg: '#0b0f20',
    bgGradient: ['#060712', '#0b0f20', '#10162b'],
    rootFill: '#1c192a',
    rootText: '#ffd966',
    rootBorder: '#ffd966',
    branchAccents: ['#ffd966', '#ffe699', '#e5c158', '#f6d57a', '#ffd966'],
    branchBg: [
      'rgba(16, 20, 35, 0.84)',
      'rgba(16, 20, 35, 0.84)',
      'rgba(16, 20, 35, 0.84)',
      'rgba(16, 20, 35, 0.84)',
      'rgba(16, 20, 35, 0.84)',
    ],
    level1Text: '#f1f5f4',
    leafFill: 'rgba(11, 16, 25, 0.78)',
    leafBorder: 'rgba(235, 242, 248, 0.16)',
    leafText: '#bcc6ce',
    edgeOpacity: 0.62,
  },
  ocean: {
    id: 'ocean',
    name: '清雅蓝',
    bg: '#FFFFFF',
    rootFill: '#0F4C81',
    rootText: '#FFFFFF',
    rootBorder: '#0F4C81',
    branchAccents: ['#0284C7', '#0D9488', '#4F46E5', '#2563EB', '#0891B2'],
    branchBg: ['#F0F9FF', '#F0FDFA', '#EEF2FF', '#EFF6FF', '#ECFEFF'],
    level1Text: '#0F172A',
    leafFill: '#FFFFFF',
    leafBorder: '#CBD5E1',
    leafText: '#334155',
    edgeOpacity: 0.72,
  },
  paper: {
    id: 'paper',
    name: '暖纸墨',
    bg: '#FBF9F5',
    rootFill: '#292524',
    rootText: '#FAFAF9',
    rootBorder: '#292524',
    branchAccents: ['#C2410C', '#B45309', '#4D7C0F', '#0F766E', '#9A3412'],
    branchBg: ['#FFF7ED', '#FFFBEB', '#F7FEE7', '#F0FDFA', '#FEF2F2'],
    level1Text: '#1C1917',
    leafFill: '#FFFFFF',
    leafBorder: '#E7E5E4',
    leafText: '#44403C',
    edgeOpacity: 0.65,
  },
  minimal: {
    id: 'minimal',
    name: '极简灰',
    bg: '#FFFFFF',
    rootFill: '#18181B',
    rootText: '#FFFFFF',
    rootBorder: '#18181B',
    branchAccents: ['#52525B', '#3F3F46', '#71717A', '#27272A', '#52525B'],
    branchBg: ['#F4F4F5', '#F4F4F5', '#F4F4F5', '#F4F4F5', '#F4F4F5'],
    level1Text: '#18181B',
    leafFill: '#FFFFFF',
    leafBorder: '#D4D4D8',
    leafText: '#3F3F46',
    edgeOpacity: 0.6,
  },
};

function estimateCharWidth(ch: string, fontSize: number): number {
  const code = ch.charCodeAt(0);
  if (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0xff00 && code <= 0xffef)
  ) {
    return fontSize * 1.02;
  }
  if (ch === ' ') return fontSize * 0.34;
  if (/[A-Z]/.test(ch)) return fontSize * 0.68;
  if (/[a-z0-9]/.test(ch)) return fontSize * 0.56;
  return fontSize * 0.45;
}

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += estimateCharWidth(ch, fontSize);
  }
  return width;
}

export function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const clean = text.trim() || '（空节点）';
  if (estimateTextWidth(clean, fontSize) <= maxWidth) {
    return [clean];
  }

  const lines: string[] = [];
  let current = '';
  let currentWidth = 0;

  for (const ch of clean) {
    const chWidth = estimateCharWidth(ch, fontSize);
    if (current && currentWidth + chWidth > maxWidth) {
      lines.push(current.trimEnd());
      current = ch === ' ' ? '' : ch;
      currentWidth = ch === ' ' ? 0 : chWidth;
    } else {
      current += ch;
      currentWidth += chWidth;
    }
  }
  if (current) {
    lines.push(current.trimEnd());
  }

  return lines.length > 0 ? lines : ['（空节点）'];
}

interface InternalTreeNode {
  id: string;
  text: string;
  depth: number;
  branchIndex: number;
  lines: string[];
  width: number;
  height: number;
  subtreeHeight: number;
  x: number;
  y: number;
  children: InternalTreeNode[];
}

const HORIZONTAL_GAP = 54;
const VERTICAL_GAP = 16;
const BRANCH_GROUP_GAP = 26;
const CANVAS_PADDING = 44;

function getTypographyForDepth(depth: number) {
  if (depth === 0) {
    return { fontSize: 16, lineHeight: 24, padX: 22, padY: 13, maxTextWidth: 240, minWidth: 112 };
  }
  if (depth === 1) {
    return { fontSize: 14, lineHeight: 21, padX: 16, padY: 10, maxTextWidth: 250, minWidth: 96 };
  }
  return { fontSize: 13, lineHeight: 20, padX: 14, padY: 8, maxTextWidth: 280, minWidth: 84 };
}

function buildInternalTree(
  id: string,
  text: string,
  children: OutlineNode[],
  depth: number,
  branchIndex: number,
  respectCollapsed: boolean,
): InternalTreeNode {
  const typo = getTypographyForDepth(depth);
  const lines = wrapText(text, typo.maxTextWidth, typo.fontSize);
  const maxLineWidth = Math.max(...lines.map((line) => estimateTextWidth(line, typo.fontSize)));
  const width = Math.max(typo.minWidth, Math.ceil(maxLineWidth + typo.padX * 2));
  const height = Math.ceil(lines.length * typo.lineHeight + typo.padY * 2);

  const visibleChildren = children.filter(
    (child) => child.text.trim() !== '' || child.children.length > 0,
  );

  const mappedChildren = visibleChildren.map((child, idx) =>
    buildInternalTree(
      child.id,
      child.text,
      respectCollapsed && child.collapsed ? [] : child.children,
      depth + 1,
      depth === 0 ? idx : branchIndex,
      respectCollapsed,
    ),
  );

  let childrenBlockHeight = 0;
  if (mappedChildren.length > 0) {
    const gap = depth === 0 ? BRANCH_GROUP_GAP : VERTICAL_GAP;
    childrenBlockHeight =
      mappedChildren.reduce((sum, c) => sum + c.subtreeHeight, 0) +
      gap * (mappedChildren.length - 1);
  }

  return {
    id,
    text,
    depth,
    branchIndex,
    lines,
    width,
    height,
    subtreeHeight: Math.max(height, childrenBlockHeight),
    x: 0,
    y: 0,
    children: mappedChildren,
  };
}

export function layoutTreeDiagram(
  rootTitle: string,
  nodes: OutlineNode[],
  options: { respectCollapsed?: boolean } = {},
): DiagramLayout {
  const { respectCollapsed = false } = options;

  const root = buildInternalTree(
    'diagram_root',
    rootTitle || '未命名笔记',
    nodes,
    0,
    0,
    respectCollapsed,
  );

  const layoutNodes: LayoutNode[] = [];
  const layoutEdges: LayoutEdge[] = [];

  function assignCoords(node: InternalTreeNode, leftX: number, topY: number) {
    node.x = leftX;
    node.y = topY + (node.subtreeHeight - node.height) / 2;

    layoutNodes.push({
      id: node.id,
      text: node.text,
      lines: node.lines,
      depth: node.depth,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      branchIndex: node.branchIndex,
    });

    if (node.children.length === 0) return;

    const gap = node.depth === 0 ? BRANCH_GROUP_GAP : VERTICAL_GAP;
    const totalChildrenHeight =
      node.children.reduce((sum, c) => sum + c.subtreeHeight, 0) +
      gap * (node.children.length - 1);

    let cursorY = topY + (node.subtreeHeight - totalChildrenHeight) / 2;
    const childX = leftX + node.width + HORIZONTAL_GAP;

    for (const child of node.children) {
      assignCoords(child, childX, cursorY);
      layoutEdges.push({
        id: `${node.id}->${child.id}`,
        fromId: node.id,
        toId: child.id,
        x1: node.x + node.width,
        y1: node.y + node.height / 2,
        x2: child.x,
        y2: child.y + child.height / 2,
        branchIndex: child.branchIndex,
      });
      cursorY += child.subtreeHeight + gap;
    }
  }

  assignCoords(root, CANVAS_PADDING, CANVAS_PADDING);

  const maxX = Math.max(...layoutNodes.map((n) => n.x + n.width));
  const maxY = Math.max(...layoutNodes.map((n) => n.y + n.height));

  return {
    nodes: layoutNodes,
    edges: layoutEdges,
    width: Math.ceil(maxX + CANVAS_PADDING),
    height: Math.ceil(maxY + CANVAS_PADDING),
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDuskStarfield(width: number, height: number): string {
  // Deterministic subtle static starfield & soft amber firefly accents for standalone dusk exports
  const dots: string[] = [];
  const count = 34;
  for (let i = 0; i < count; i += 1) {
    const sx = ((i * 197 + 43) % 97) / 97;
    const sy = ((i * 131 + 29) % 89) / 89;
    const x = (sx * width).toFixed(1);
    const y = (sy * height).toFixed(1);
    const isFirefly = i % 9 === 0;
    if (isFirefly) {
      dots.push(
        `<circle cx="${x}" cy="${y}" r="8" fill="#ffd966" fill-opacity="0.09" />` +
          `<circle cx="${x}" cy="${y}" r="2.2" fill="#ffd966" fill-opacity="0.65" />`,
      );
    } else {
      const r = (0.7 + (i % 3) * 0.35).toFixed(2);
      const op = (0.16 + (i % 4) * 0.08).toFixed(2);
      dots.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#eaefff" fill-opacity="${op}" />`);
    }
  }
  return dots.join('\n    ');
}

export function renderDiagramSvg(
  layout: DiagramLayout,
  themeId: DiagramThemeId,
  options: { transparentBg?: boolean } = {},
): string {
  const theme = DIAGRAM_THEMES[themeId];
  const { transparentBg = false } = options;
  const fontFamily =
    '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';
  const isDusk = themeId === 'fireflies-dusk';

  const edgePaths = layout.edges
    .map((edge) => {
      const color = theme.branchAccents[edge.branchIndex % theme.branchAccents.length];
      const dx = (edge.x2 - edge.x1) * 0.52;
      const d = `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx} ${edge.y1}, ${edge.x2 - dx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
      const width = isDusk ? '1.5' : '2';
      return `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${theme.edgeOpacity}" stroke-width="${width}" stroke-linecap="round" />`;
    })
    .join('\n    ');

  const nodeElements = layout.nodes
    .map((node) => {
      const typo = getTypographyForDepth(node.depth);
      const accent = theme.branchAccents[node.branchIndex % theme.branchAccents.length];
      const bgTint = theme.branchBg[node.branchIndex % theme.branchBg.length];

      let fill = theme.leafFill;
      let stroke = theme.leafBorder;
      let textColor = theme.leafText;
      let fontWeight = '400';
      let radius = 8;
      let strokeWidth = isDusk ? 1.2 : 1.2;

      if (node.depth === 0) {
        fill = theme.rootFill;
        stroke = theme.rootBorder;
        textColor = theme.rootText;
        fontWeight = '600';
        radius = 12;
        strokeWidth = 1.5;
      } else if (node.depth === 1) {
        fill = bgTint;
        stroke = isDusk ? 'rgba(255, 217, 102, 0.38)' : accent;
        textColor = theme.level1Text;
        fontWeight = '600';
        radius = 10;
        strokeWidth = 1.3;
      }

      const startY =
        node.y +
        (node.height - node.lines.length * typo.lineHeight) / 2 +
        typo.fontSize * 0.88;

      const textSpans = node.lines
        .map(
          (line, idx) =>
            `<tspan x="${node.x + typo.padX}" y="${(startY + idx * typo.lineHeight).toFixed(1)}">${escapeXml(line)}</tspan>`,
        )
        .join('');

      const accentBar =
        node.depth === 1
          ? `<rect x="${node.x}" y="${node.y + 5}" width="3.5" height="${Math.max(8, node.height - 10)}" rx="2" fill="${accent}" />`
          : '';

      const topGlassSheen =
        isDusk
          ? `<line x1="${node.x + radius}" y1="${node.y + 0.75}" x2="${node.x + node.width - radius}" y2="${node.y + 0.75}" stroke="rgba(255,255,255,0.12)" stroke-width="1" />`
          : '';

      return `<g>
      <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" filter="url(#cardShadow)" />
      ${topGlassSheen}
      ${accentBar}
      <text font-family='${fontFamily}' font-size="${typo.fontSize}" font-weight="${fontWeight}" fill="${textColor}">${textSpans}</text>
    </g>`;
    })
    .join('\n    ');

  const duskGradientDef = theme.bgGradient
    ? `<linearGradient id="duskBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bgGradient[0]}" />
      <stop offset="52%" stop-color="${theme.bgGradient[1]}" />
      <stop offset="100%" stop-color="${theme.bgGradient[2]}" />
    </linearGradient>`
    : '';

  const shadowOpacity = isDusk ? '0.42' : '0.06';
  const bgMarkup = transparentBg
    ? ''
    : theme.bgGradient
      ? `<rect width="${layout.width}" height="${layout.height}" fill="url(#duskBg)" />
  <g>${buildDuskStarfield(layout.width, layout.height)}</g>`
      : `<rect width="${layout.width}" height="${layout.height}" fill="${theme.bg}" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">
  <defs>
    ${duskGradientDef}
    <filter id="cardShadow" x="-10%" y="-10%" width="125%" height="130%">
      <feDropShadow dx="0" dy="${isDusk ? 4 : 2}" stdDeviation="${isDusk ? 6 : 3}" flood-color="#000000" flood-opacity="${shadowOpacity}" />
    </filter>
  </defs>
  ${bgMarkup}
  <g>
    ${edgePaths}
  </g>
  <g>
    ${nodeElements}
  </g>
</svg>`;
}

function escapeMermaidLabel(text: string): string {
  return (text.trim() || '空节点').replace(/"/g, "'").replace(/\r?\n/g, ' ');
}

export function exportDiagramToMermaid(
  rootTitle: string,
  nodes: OutlineNode[],
  style: MermaidExportStyle = 'flowchart',
): string {
  const cleanTitle = escapeMermaidLabel(rootTitle || '未命名笔记');

  if (style === 'mindmap') {
    const lines = ['mindmap', `  root((${cleanTitle}))`];

    function walkMindmap(list: OutlineNode[], depth: number) {
      const indent = '  '.repeat(depth + 2);
      for (const node of list) {
        if (node.text.trim() === '' && node.children.length === 0) continue;
        lines.push(`${indent}${escapeMermaidLabel(node.text)}`);
        if (node.children.length > 0) {
          walkMindmap(node.children, depth + 1);
        }
      }
    }

    walkMindmap(nodes, 0);
    return `${lines.join('\n')}\n`;
  }

  let counter = 0;
  const lines = ['flowchart LR', `  N0["${cleanTitle}"]`];

  function walkFlow(list: OutlineNode[], parentId: string) {
    for (const node of list) {
      if (node.text.trim() === '' && node.children.length === 0) continue;
      counter += 1;
      const currentId = `N${counter}`;
      lines.push(`  ${currentId}["${escapeMermaidLabel(node.text)}"]`);
      lines.push(`  ${parentId} --> ${currentId}`);
      if (node.children.length > 0) {
        walkFlow(node.children, currentId);
      }
    }
  }

  walkFlow(nodes, 'N0');
  return `${lines.join('\n')}\n`;
}
