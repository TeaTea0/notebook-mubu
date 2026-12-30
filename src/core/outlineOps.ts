import { createNode } from './markdown';
import type { OutlineNode } from './types';

export interface VisibleFlatItem {
  node: OutlineNode;
  depth: number;
  parentId: string | null;
}

export interface EditResult {
  nodes: OutlineNode[];
  focusId: string | null;
  cursorOffset?: number;
}

export function findNodeById(nodes: OutlineNode[], targetId: string): OutlineNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    const found = findNodeById(node.children, targetId);
    if (found) return found;
  }
  return null;
}

export function findNodePath(nodes: OutlineNode[], targetId: string): OutlineNode[] | null {
  for (const node of nodes) {
    if (node.id === targetId) return [node];
    const subPath = findNodePath(node.children, targetId);
    if (subPath) return [node, ...subPath];
  }
  return null;
}

export function isDescendant(node: OutlineNode, possibleDescendantId: string): boolean {
  for (const child of node.children) {
    if (child.id === possibleDescendantId || isDescendant(child, possibleDescendantId)) {
      return true;
    }
  }
  return false;
}

export function getScopeChildren(nodes: OutlineNode[], rootNodeId?: string | null): OutlineNode[] {
  if (!rootNodeId) return nodes;
  const focused = findNodeById(nodes, rootNodeId);
  return focused ? focused.children : nodes;
}

export function getVisibleFlatNodes(
  nodes: OutlineNode[],
  rootNodeId?: string | null,
): VisibleFlatItem[] {
  const scope = getScopeChildren(nodes, rootNodeId);
  const result: VisibleFlatItem[] = [];

  function walk(list: OutlineNode[], depth: number, parentId: string | null) {
    for (const node of list) {
      result.push({ node, depth, parentId });
      if (!node.collapsed && node.children.length > 0) {
        walk(node.children, depth + 1, node.id);
      }
    }
  }

  walk(scope, 0, rootNodeId ?? null);
  return result;
}

function mapTree(
  nodes: OutlineNode[],
  updater: (node: OutlineNode) => OutlineNode,
): OutlineNode[] {
  return nodes.map((node) => {
    const nextChildren = node.children.length > 0 ? mapTree(node.children, updater) : node.children;
    const withChildren = nextChildren === node.children ? node : { ...node, children: nextChildren };
    return updater(withChildren);
  });
}

export function updateNodeText(nodes: OutlineNode[], id: string, text: string): OutlineNode[] {
  return mapTree(nodes, (node) => (node.id === id ? { ...node, text } : node));
}

export function toggleNodeCollapsed(nodes: OutlineNode[], id: string): OutlineNode[] {
  return mapTree(nodes, (node) =>
    node.id === id ? { ...node, collapsed: !node.collapsed } : node,
  );
}

export function setAllCollapsed(nodes: OutlineNode[], collapsed: boolean): OutlineNode[] {
  return mapTree(nodes, (node) =>
    node.children.length > 0 ? { ...node, collapsed } : node,
  );
}

/**
 * Snapshot collapsed state of every node in the tree so a second click on the same
 * fold level restores the exact pre-fold expansion state (Mubu behavior).
 */
export function captureCollapsedState(nodes: OutlineNode[]): Record<string, boolean> {
  const snapshot: Record<string, boolean> = {};
  function walk(list: OutlineNode[]) {
    for (const node of list) {
      if (node.children.length > 0) {
        snapshot[node.id] = Boolean(node.collapsed);
        walk(node.children);
      }
    }
  }
  walk(nodes);
  return snapshot;
}

export function restoreCollapsedState(
  nodes: OutlineNode[],
  snapshot: Record<string, boolean>,
): OutlineNode[] {
  return mapTree(nodes, (node) => {
    if (node.children.length === 0) return node;
    const saved = snapshot[node.id];
    if (saved === undefined) return node;
    return { ...node, collapsed: saved };
  });
}

/**
 * Fold nodes within current view scope down to `maxVisibleLevel` (1 = show only level-1,
 * 2 = expand level-1 and fold level-2, 3 = expand level-1..2 and fold level-3).
 */
export function foldToLevel(
  nodes: OutlineNode[],
  maxVisibleLevel: 1 | 2 | 3,
  rootNodeId?: string | null,
): OutlineNode[] {
  function applyFold(list: OutlineNode[], currentLevel: number): OutlineNode[] {
    return list.map((node) => {
      if (node.children.length === 0) return node;
      const shouldCollapse = currentLevel >= maxVisibleLevel;
      return {
        ...node,
        collapsed: shouldCollapse,
        children: applyFold(node.children, currentLevel + 1),
      };
    });
  }

  if (!rootNodeId) {
    return applyFold(nodes, 1);
  }

  return mapTree(nodes, (node) =>
    node.id === rootNodeId ? { ...node, children: applyFold(node.children, 1) } : node,
  );
}

export function hasAnyCollapsedInScope(
  nodes: OutlineNode[],
  rootNodeId?: string | null,
): boolean {
  const scope = getScopeChildren(nodes, rootNodeId);
  function check(list: OutlineNode[]): boolean {
    for (const node of list) {
      if (node.children.length > 0 && node.collapsed) return true;
      if (check(node.children)) return true;
    }
    return false;
  }
  return check(scope);
}

export function expandAllInScope(
  nodes: OutlineNode[],
  rootNodeId?: string | null,
): OutlineNode[] {
  if (!rootNodeId) {
    return setAllCollapsed(nodes, false);
  }
  return mapTree(nodes, (node) =>
    node.id === rootNodeId
      ? { ...node, children: setAllCollapsed(node.children, false) }
      : node,
  );
}

export function appendChildToNode(
  nodes: OutlineNode[],
  parentId: string | null,
  text = '',
): EditResult {
  const created = createNode(text);
  if (!parentId) {
    return {
      nodes: [...nodes, created],
      focusId: created.id,
      cursorOffset: text.length,
    };
  }
  const next = mapTree(nodes, (node) =>
    node.id === parentId
      ? { ...node, collapsed: false, children: [...node.children, created] }
      : node,
  );
  return {
    nodes: next,
    focusId: created.id,
    cursorOffset: text.length,
  };
}

interface ParentLookup {
  parent: OutlineNode | null;
  siblings: OutlineNode[];
  index: number;
}

function locateNode(
  nodes: OutlineNode[],
  targetId: string,
  parent: OutlineNode | null = null,
): ParentLookup | null {
  for (let i = 0; i < nodes.length; i += 1) {
    const current = nodes[i];
    if (current.id === targetId) {
      return { parent, siblings: nodes, index: i };
    }
    const found = locateNode(current.children, targetId, current);
    if (found) return found;
  }
  return null;
}

function replaceChildrenByParentId(
  nodes: OutlineNode[],
  parentId: string | null,
  newChildren: OutlineNode[],
): OutlineNode[] {
  if (parentId === null) {
    return newChildren;
  }
  return mapTree(nodes, (node) =>
    node.id === parentId ? { ...node, children: newChildren } : node,
  );
}

export interface NodeCapabilities {
  canIndent: boolean;
  canOutdent: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  hasChildren: boolean;
  isCollapsed: boolean;
}

export function getNodeCapabilities(
  nodes: OutlineNode[],
  id: string | null,
  rootNodeId?: string | null,
): NodeCapabilities {
  if (!id) {
    return {
      canIndent: false,
      canOutdent: false,
      canMoveUp: false,
      canMoveDown: false,
      hasChildren: false,
      isCollapsed: false,
    };
  }
  const loc = locateNode(nodes, id);
  if (!loc) {
    return {
      canIndent: false,
      canOutdent: false,
      canMoveUp: false,
      canMoveDown: false,
      hasChildren: false,
      isCollapsed: false,
    };
  }
  const current = loc.siblings[loc.index];
  return {
    canIndent: loc.index > 0 && !(rootNodeId && id === rootNodeId),
    canOutdent: Boolean(loc.parent) && !(rootNodeId && loc.parent?.id === rootNodeId),
    canMoveUp: loc.index > 0,
    canMoveDown: loc.index < loc.siblings.length - 1,
    hasChildren: current.children.length > 0,
    isCollapsed: Boolean(current.collapsed),
  };
}

export function moveNodeSibling(
  nodes: OutlineNode[],
  id: string,
  direction: 'up' | 'down',
): EditResult {
  const loc = locateNode(nodes, id);
  if (!loc) return { nodes, focusId: id };

  const targetIndex = direction === 'up' ? loc.index - 1 : loc.index + 1;
  if (targetIndex < 0 || targetIndex >= loc.siblings.length) {
    return { nodes, focusId: id };
  }

  const nextSiblings = [...loc.siblings];
  const [moved] = nextSiblings.splice(loc.index, 1);
  nextSiblings.splice(targetIndex, 0, moved);

  return {
    nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
    focusId: id,
  };
}

export function indentNode(
  nodes: OutlineNode[],
  id: string,
  rootNodeId?: string | null,
): EditResult {
  const loc = locateNode(nodes, id);
  if (!loc || loc.index === 0) {
    return { nodes, focusId: id };
  }
  // Never indent the focused root itself
  if (rootNodeId && id === rootNodeId) {
    return { nodes, focusId: id };
  }

  const target = loc.siblings[loc.index];
  const prevSibling = loc.siblings[loc.index - 1];
  const updatedPrev: OutlineNode = {
    ...prevSibling,
    collapsed: false,
    children: [...prevSibling.children, target],
  };

  const nextSiblings = [
    ...loc.siblings.slice(0, loc.index - 1),
    updatedPrev,
    ...loc.siblings.slice(loc.index + 1),
  ];

  return {
    nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
    focusId: id,
  };
}

export function outdentNode(
  nodes: OutlineNode[],
  id: string,
  rootNodeId?: string | null,
): EditResult {
  const loc = locateNode(nodes, id);
  if (!loc || !loc.parent) {
    return { nodes, focusId: id };
  }
  // Cannot outdent a direct child of the focused root beyond current scope
  if (rootNodeId && loc.parent.id === rootNodeId) {
    return { nodes, focusId: id };
  }

  const parentLoc = locateNode(nodes, loc.parent.id);
  if (!parentLoc) {
    return { nodes, focusId: id };
  }

  const target = loc.siblings[loc.index];
  const updatedParent: OutlineNode = {
    ...loc.parent,
    children: [...loc.siblings.slice(0, loc.index), ...loc.siblings.slice(loc.index + 1)],
  };

  const nextGrandSiblings = [
    ...parentLoc.siblings.slice(0, parentLoc.index),
    updatedParent,
    target,
    ...parentLoc.siblings.slice(parentLoc.index + 1),
  ];

  return {
    nodes: replaceChildrenByParentId(
      nodes,
      parentLoc.parent ? parentLoc.parent.id : null,
      nextGrandSiblings,
    ),
    focusId: id,
  };
}

export function insertNodeAfterOrSplit(
  nodes: OutlineNode[],
  id: string,
  beforeText: string,
  afterText: string,
  rootNodeId?: string | null,
): EditResult {
  const loc = locateNode(nodes, id);
  if (!loc) return { nodes, focusId: id };

  const current = loc.siblings[loc.index];

  // Empty nested bullet + Enter -> outdent up one level (Mubu behavior)
  if (
    beforeText === '' &&
    afterText === '' &&
    current.children.length === 0 &&
    loc.parent !== null &&
    loc.parent.id !== (rootNodeId ?? null)
  ) {
    return outdentNode(nodes, id, rootNodeId);
  }

  // Enter at the very start of a non-empty bullet -> insert empty sibling before it
  if (beforeText === '' && afterText !== '') {
    const inserted = createNode('');
    const nextSiblings = [
      ...loc.siblings.slice(0, loc.index),
      inserted,
      { ...current, text: afterText },
      ...loc.siblings.slice(loc.index + 1),
    ];
    return {
      nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
      focusId: current.id,
      cursorOffset: 0,
    };
  }

  // Enter at end of a bullet that has visible expanded children -> insert as first child
  if (afterText === '' && current.children.length > 0 && !current.collapsed) {
    const newChild = createNode('');
    const updatedCurrent: OutlineNode = {
      ...current,
      text: beforeText,
      children: [newChild, ...current.children],
    };
    const nextSiblings = [
      ...loc.siblings.slice(0, loc.index),
      updatedCurrent,
      ...loc.siblings.slice(loc.index + 1),
    ];
    return {
      nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
      focusId: newChild.id,
      cursorOffset: 0,
    };
  }

  // Default: split text into next sibling
  const nextNode = createNode(afterText);
  const updatedCurrent: OutlineNode = {
    ...current,
    text: beforeText,
  };
  const nextSiblings = [
    ...loc.siblings.slice(0, loc.index),
    updatedCurrent,
    nextNode,
    ...loc.siblings.slice(loc.index + 1),
  ];

  return {
    nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
    focusId: nextNode.id,
    cursorOffset: 0,
  };
}

export function backspaceAtStart(
  nodes: OutlineNode[],
  id: string,
  rootNodeId?: string | null,
): EditResult {
  const flat = getVisibleFlatNodes(nodes, rootNodeId);
  const flatIdx = flat.findIndex((item) => item.node.id === id);
  if (flatIdx === -1) return { nodes, focusId: id };

  const current = flat[flatIdx].node;
  // Never destroy a subtree via Backspace
  if (current.children.length > 0) {
    return { nodes, focusId: id, cursorOffset: 0 };
  }

  const loc = locateNode(nodes, id);
  if (!loc) return { nodes, focusId: id };

  // Keep at least one node in the document root
  if (!rootNodeId && loc.parent === null && loc.siblings.length === 1 && current.text === '') {
    return { nodes, focusId: id, cursorOffset: 0 };
  }

  if (flatIdx === 0) {
    // First item in scope: only delete if empty and there is another item after it
    if (current.text === '' && flat.length > 1) {
      const nextSiblings = [
        ...loc.siblings.slice(0, loc.index),
        ...loc.siblings.slice(loc.index + 1),
      ];
      return {
        nodes: replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings),
        focusId: flat[1].node.id,
        cursorOffset: 0,
      };
    }
    return { nodes, focusId: id, cursorOffset: 0 };
  }

  const prev = flat[flatIdx - 1].node;
  const mergeOffset = prev.text.length;

  // Remove current node first
  const withoutCurrent = replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, [
    ...loc.siblings.slice(0, loc.index),
    ...loc.siblings.slice(loc.index + 1),
  ]);

  // Append current's text to previous visible node if non-empty
  const merged =
    current.text.length > 0
      ? updateNodeText(withoutCurrent, prev.id, `${prev.text}${current.text}`)
      : withoutCurrent;

  return {
    nodes: merged,
    focusId: prev.id,
    cursorOffset: mergeOffset,
  };
}

export function deleteNode(
  nodes: OutlineNode[],
  id: string,
  rootNodeId?: string | null,
): EditResult {
  const flat = getVisibleFlatNodes(nodes, rootNodeId);
  const flatIdx = flat.findIndex((item) => item.node.id === id);
  const loc = locateNode(nodes, id);
  if (!loc) return { nodes, focusId: null };

  const nextSiblings = [
    ...loc.siblings.slice(0, loc.index),
    ...loc.siblings.slice(loc.index + 1),
  ];

  // Ensure document root always has at least one empty node
  if (loc.parent === null && nextSiblings.length === 0) {
    const empty = createNode('');
    return { nodes: [empty], focusId: empty.id, cursorOffset: 0 };
  }

  const updated = replaceChildrenByParentId(nodes, loc.parent ? loc.parent.id : null, nextSiblings);
  const prevFocus = flatIdx > 0 ? flat[flatIdx - 1].node.id : flat[flatIdx + 1]?.node.id ?? null;

  return {
    nodes: updated,
    focusId: prevFocus,
  };
}

export function moveNode(
  nodes: OutlineNode[],
  sourceId: string,
  targetId: string,
  position: 'before' | 'after' | 'inside',
): OutlineNode[] {
  if (sourceId === targetId) return nodes;

  const sourceNode = findNodeById(nodes, sourceId);
  if (!sourceNode) return nodes;
  if (isDescendant(sourceNode, targetId)) return nodes;

  const sourceLoc = locateNode(nodes, sourceId);
  if (!sourceLoc) return nodes;

  // Step 1: remove source node
  const withoutSource = replaceChildrenByParentId(
    nodes,
    sourceLoc.parent ? sourceLoc.parent.id : null,
    [
      ...sourceLoc.siblings.slice(0, sourceLoc.index),
      ...sourceLoc.siblings.slice(sourceLoc.index + 1),
    ],
  );

  // Step 2: insert relative to target
  if (position === 'inside') {
    return mapTree(withoutSource, (node) =>
      node.id === targetId
        ? { ...node, collapsed: false, children: [...node.children, sourceNode] }
        : node,
    );
  }

  const targetLoc = locateNode(withoutSource, targetId);
  if (!targetLoc) return nodes;

  const insertIdx = position === 'before' ? targetLoc.index : targetLoc.index + 1;
  const nextSiblings = [
    ...targetLoc.siblings.slice(0, insertIdx),
    sourceNode,
    ...targetLoc.siblings.slice(insertIdx),
  ];

  return replaceChildrenByParentId(
    withoutSource,
    targetLoc.parent ? targetLoc.parent.id : null,
    nextSiblings,
  );
}
