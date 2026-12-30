import type { MarkdownExportOptions, NoteDocument, OutlineNode } from './types';

let idCounter = 0;

export function generateId(prefix = 'n'): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${rand}`;
}

export function createNode(text = '', children: OutlineNode[] = []): OutlineNode {
  return {
    id: generateId('node'),
    text,
    children,
  };
}

function sanitizeInlineText(text: string): string {
  return text.replace(/\r?\n/g, ' ').trimEnd();
}

function escapeYamlString(value: string): string {
  if (/[:#"'`\n\r{}[\],&*!|>%@?-]/.test(value) || value.trim() !== value || value === '') {
    return JSON.stringify(value);
  }
  return value;
}

function unquoteYamlString(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    try {
      if (trimmed.startsWith('"')) {
        return JSON.parse(trimmed);
      }
      return trimmed.slice(1, -1).replace(/''/g, "'");
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function serializeNodesAsList(nodes: OutlineNode[], depth = 0): string {
  const lines: string[] = [];
  const indent = '  '.repeat(depth);

  for (const node of nodes) {
    const cleanText = sanitizeInlineText(node.text);
    lines.push(`${indent}- ${cleanText}`);
    if (node.children.length > 0) {
      lines.push(serializeNodesAsList(node.children, depth + 1));
    }
  }

  return lines.join('\n');
}

export function serializeMarkdownDocument(doc: NoteDocument): string {
  const fmLines = [
    '---',
    `id: ${escapeYamlString(doc.id)}`,
    `title: ${escapeYamlString(doc.title)}`,
  ];
  const cleanFolder = doc.folder?.trim();
  if (cleanFolder) {
    fmLines.push(`folder: ${escapeYamlString(cleanFolder)}`);
  }
  fmLines.push(
    `createdAt: ${escapeYamlString(doc.createdAt)}`,
    `updatedAt: ${escapeYamlString(doc.updatedAt)}`,
    '---',
  );
  const frontmatter = fmLines.join('\n');

  const body = serializeNodesAsList(doc.nodes);
  return body ? `${frontmatter}\n\n${body}\n` : `${frontmatter}\n`;
}

export function parseMarkdownDocument(raw: string, fallbackId?: string): NoteDocument {
  const normalized = raw.replace(/\r\n/g, '\n');
  const now = new Date().toISOString();

  let id = fallbackId ?? generateId('doc');
  let title = '未命名笔记';
  let folder: string | undefined;
  let createdAt = now;
  let updatedAt = now;
  let body = normalized;
  let hasExplicitTitle = false;

  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (fmMatch) {
    const fmBlock = fmMatch[1];
    body = normalized.slice(fmMatch[0].length);
    for (const line of fmBlock.split('\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = unquoteYamlString(line.slice(idx + 1));
      if (key === 'id' && val) id = val;
      if (key === 'title' && val) {
        title = val;
        hasExplicitTitle = true;
      }
      if (key === 'folder' && val) folder = val.trim() || undefined;
      if (key === 'createdAt' && val) createdAt = val;
      if (key === 'updatedAt' && val) updatedAt = val;
    }
  }

  const lines = body.split('\n');
  const rootNodes: OutlineNode[] = [];
  // Count H1 headings outside code fences so multi-chapter `# Chapter 1 / # Chapter 2`
  // files preserve all H1s as level-1 outline nodes instead of swallowing the first chapter as title.
  let h1Count = 0;
  {
    let fenceScan = false;
    for (const rawLine of lines) {
      if (rawLine.trim().startsWith('```')) {
        fenceScan = !fenceScan;
        continue;
      }
      if (!fenceScan && /^#\s+\S/.test(rawLine)) {
        h1Count += 1;
      }
    }
  }

  // Track heading hierarchy (## -> level 2, ### -> level 3, ...) separately from list indentation
  const headingStack: Array<{ level: number; node: OutlineNode }> = [];
  const listStack: Array<{ indent: number; node: OutlineNode }> = [];
  // When a document uses plain text lines as section headers directly above top-level `- ` bullets
  // (common in Mubu / Word plain-outline exports), nest those bullets beneath that plain header.
  let rootPlainParent: OutlineNode | null = null;

  let inFence = false;
  let fenceBuffer: string[] = [];

  const getCurrentHeadingParent = (): OutlineNode | null =>
    headingStack.length > 0 ? headingStack[headingStack.length - 1].node : null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Handle fenced code blocks as single compact nodes so code doesn't shatter the tree
    if (trimmed.startsWith('```')) {
      if (!inFence) {
        inFence = true;
        fenceBuffer = [];
      } else {
        inFence = false;
        const codeSummary = fenceBuffer.join(' / ').trim();
        if (codeSummary) {
          const codeNode = createNode(codeSummary);
          const parent = getCurrentHeadingParent();
          if (parent) parent.children.push(codeNode);
          else rootNodes.push(codeNode);
        }
        fenceBuffer = [];
      }
      continue;
    }

    if (inFence) {
      if (trimmed) fenceBuffer.push(trimmed);
      continue;
    }

    if (!trimmed) continue;

    // Ignore horizontal rules like --- or ***
    if (/^([-*_])\1{2,}$/.test(trimmed)) continue;

    // Markdown headings (#, ##, ###, ...)
    const headingMatch = rawLine.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();

      // First H1 acts as document title only when it is the sole H1 and no frontmatter title exists
      if (level === 1 && !hasExplicitTitle && rootNodes.length === 0 && h1Count === 1) {
        title = headingText;
        hasExplicitTitle = true;
        continue;
      }

      const node = createNode(headingText);
      while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) {
        headingStack.pop();
      }
      if (headingStack.length === 0) {
        rootNodes.push(node);
      } else {
        headingStack[headingStack.length - 1].node.children.push(node);
      }
      headingStack.push({ level, node });
      listStack.length = 0;
      rootPlainParent = null;
      continue;
    }

    // Unordered bullets (-, *, +) or ordered list items (1., 2.)
    const bulletMatch = rawLine.match(/^([ \t]*)(?:[-*+]|\d+\.)\s?(.*)$/);
    if (bulletMatch) {
      const rawIndent = bulletMatch[1].replace(/\t/g, '  ');
      const indent = rawIndent.length;
      // Strip optional markdown checkbox prefix cleanly while preserving text
      const text = bulletMatch[2];
      const node = createNode(text);

      while (listStack.length > 0 && listStack[listStack.length - 1].indent >= indent) {
        listStack.pop();
      }

      if (listStack.length > 0) {
        listStack[listStack.length - 1].node.children.push(node);
      } else {
        const headingParent = getCurrentHeadingParent();
        if (headingParent) {
          headingParent.children.push(node);
        } else if (rootPlainParent) {
          rootPlainParent.children.push(node);
        } else {
          rootNodes.push(node);
        }
      }
      listStack.push({ indent, node });
      continue;
    }

    // Blockquotes (> text) or regular paragraphs attach cleanly under current heading
    const isBlockquote = /^>\s?/.test(trimmed);
    const cleanParagraph = trimmed.replace(/^>\s?/, '');
    const paragraphNode = createNode(cleanParagraph);
    const headingParent = getCurrentHeadingParent();
    if (headingParent) {
      headingParent.children.push(paragraphNode);
      rootPlainParent = null;
    } else {
      rootNodes.push(paragraphNode);
      rootPlainParent = isBlockquote ? null : paragraphNode;
    }
    listStack.length = 0;
  }

  if (rootNodes.length === 0) {
    rootNodes.push(createNode(''));
  }

  return {
    id,
    title,
    ...(folder ? { folder } : {}),
    createdAt,
    updatedAt,
    nodes: rootNodes,
  };
}

export function countOutlineNodes(nodes: OutlineNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countOutlineNodes(node.children), 0);
}

function findSubtreeById(nodes: OutlineNode[], targetId: string): OutlineNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    const found = findSubtreeById(node.children, targetId);
    if (found) return found;
  }
  return null;
}

function serializeNodesAsHeadings(
  nodes: OutlineNode[],
  headingDepth: number,
  currentLevel: number,
): string {
  const blocks: string[] = [];

  for (const node of nodes) {
    const cleanText = sanitizeInlineText(node.text);
    if (currentLevel <= headingDepth) {
      const hashes = '#'.repeat(Math.min(6, currentLevel + 1));
      blocks.push(`${hashes} ${cleanText || '未命名小节'}`);

      if (node.children.length > 0) {
        const nextLevel = currentLevel + 1;
        if (nextLevel <= headingDepth) {
          blocks.push(serializeNodesAsHeadings(node.children, headingDepth, nextLevel));
        } else {
          blocks.push(serializeNodesAsList(node.children, 0));
        }
      }
    } else {
      blocks.push(serializeNodesAsList([node], 0));
    }
  }

  return blocks.filter(Boolean).join('\n\n');
}

export function exportDocumentToMarkdown(
  doc: NoteDocument,
  options: MarkdownExportOptions,
): string {
  const { mode, headingDepth = 2, rootNodeId = null, includeTitle = true } = options;

  let title = doc.title;
  let targetNodes = doc.nodes;

  if (rootNodeId) {
    const focused = findSubtreeById(doc.nodes, rootNodeId);
    if (focused) {
      title = focused.text || doc.title;
      targetNodes = focused.children.length > 0 ? focused.children : [];
    }
  }

  const nonEmptyNodes = targetNodes.filter(
    (node) => node.text.trim() !== '' || node.children.length > 0,
  );

  const parts: string[] = [];
  if (includeTitle) {
    parts.push(`# ${sanitizeInlineText(title) || '未命名笔记'}`);
  }

  if (nonEmptyNodes.length > 0) {
    if (mode === 'headings') {
      parts.push(serializeNodesAsHeadings(nonEmptyNodes, headingDepth, 1));
    } else {
      parts.push(serializeNodesAsList(nonEmptyNodes, 0));
    }
  }

  return `${parts.join('\n\n')}\n`;
}
