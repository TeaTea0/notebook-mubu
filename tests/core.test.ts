import { describe, expect, it } from 'vitest';
import {
  createNode,
  exportDocumentToMarkdown,
  parseMarkdownDocument,
  serializeMarkdownDocument,
} from '../src/core/markdown';
import {
  backspaceAtStart,
  captureCollapsedState,
  expandAllInScope,
  findNodePath,
  foldToLevel,
  getNodeCapabilities,
  getVisibleFlatNodes,
  hasAnyCollapsedInScope,
  indentNode,
  insertNodeAfterOrSplit,
  moveNode,
  moveNodeSibling,
  outdentNode,
  restoreCollapsedState,
  toggleNodeCollapsed,
} from '../src/core/outlineOps';
import {
  exportDiagramToMermaid,
  layoutTreeDiagram,
  renderDiagramSvg,
} from '../src/core/treeLayout';
import type { NoteDocument } from '../src/core/types';

describe('markdown parser & exporter', () => {
  it('round-trips frontmatter and nested bullet hierarchy losslessly', () => {
    const raw = `---
id: doc_test
title: "测试笔记: 深度拆解"
createdAt: 2026-12-22T00:00:00.000Z
updatedAt: 2026-12-22T00:00:00.000Z
---

- 第一章
  - 小节 A
    - 细节 1
  - 小节 B
- 第二章
`;

    const doc = parseMarkdownDocument(raw);
    expect(doc.id).toBe('doc_test');
    expect(doc.title).toBe('测试笔记: 深度拆解');
    expect(doc.nodes).toHaveLength(2);
    expect(doc.nodes[0].text).toBe('第一章');
    expect(doc.nodes[0].children).toHaveLength(2);
    expect(doc.nodes[0].children[0].children[0].text).toBe('细节 1');

    const serialized = serializeMarkdownDocument(doc);
    const reparsed = parseMarkdownDocument(serialized);
    expect(reparsed.title).toBe(doc.title);
    expect(reparsed.nodes[0].children[0].children[0].text).toBe('细节 1');
    expect(reparsed.nodes[1].text).toBe('第二章');
  });

  it('round-trips optional folder metadata in YAML frontmatter', () => {
    const doc: NoteDocument = {
      id: 'doc_folder_test',
      title: '孙子兵法',
      folder: '底层认知',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
      nodes: [createNode('计篇第一')],
    };

    const md = serializeMarkdownDocument(doc);
    expect(md).toContain('folder: 底层认知');
    const parsed = parseMarkdownDocument(md);
    expect(parsed.folder).toBe('底层认知');
    expect(parsed.title).toBe('孙子兵法');
  });

  it('parses heading-based Markdown articles with mixed lists and paragraphs', () => {
    const article = `# 微习惯养成指南

## 为什么会半途而废
> 目标太大导致大脑抗拒

- 意志力会消耗
  - 晚上更容易放弃
- 缺少即时反馈

## 如何落地
### 缩小第一步
1. 每天只做 1 个俯卧撑
2. 读 1 页书
`;

    const doc = parseMarkdownDocument(article);
    expect(doc.title).toBe('微习惯养成指南');
    expect(doc.nodes).toHaveLength(2);
    expect(doc.nodes[0].text).toBe('为什么会半途而废');
    expect(doc.nodes[0].children.map((n) => n.text)).toEqual([
      '目标太大导致大脑抗拒',
      '意志力会消耗',
      '缺少即时反馈',
    ]);
    expect(doc.nodes[0].children[1].children[0].text).toBe('晚上更容易放弃');
    expect(doc.nodes[1].text).toBe('如何落地');
    expect(doc.nodes[1].children[0].text).toBe('缩小第一步');
    expect(doc.nodes[1].children[0].children.map((n) => n.text)).toEqual([
      '每天只做 1 个俯卧撑',
      '读 1 页书',
    ]);
  });

  it('preserves multi-H1 chapter structure and nests bullets under plain root headers', () => {
    const multiH1 = `# 计篇第一
## 孙子兵法的价值观
- 孙子兵法是以实力取胜的书

# 作战第二
## 孙子的思想是“求全”
`;
    const docMulti = parseMarkdownDocument(multiH1);
    expect(docMulti.nodes.map((n) => n.text)).toEqual(['计篇第一', '作战第二']);
    expect(docMulti.nodes[0].children[0].text).toBe('孙子兵法的价值观');
    expect(docMulti.nodes[0].children[0].children[0].text).toBe('孙子兵法是以实力取胜的书');

    const plainHeaderWithBullets = `# 孙子兵法

计篇第一
- 孙子兵法的价值观，对计的理解
  - 孙子兵法是以实力取胜的书
- 孙子的敬畏之心

作战第二
- 孙子的思想是“求全”
`;
    const docPlain = parseMarkdownDocument(plainHeaderWithBullets);
    expect(docPlain.title).toBe('孙子兵法');
    expect(docPlain.nodes.map((n) => n.text)).toEqual(['计篇第一', '作战第二']);
    expect(docPlain.nodes[0].children.map((n) => n.text)).toEqual([
      '孙子兵法的价值观，对计的理解',
      '孙子的敬畏之心',
    ]);
    expect(docPlain.nodes[0].children[0].children[0].text).toBe('孙子兵法是以实力取胜的书');
  });

  it('handles blank input safely with one empty root node', () => {
    const doc = parseMarkdownDocument('');
    expect(doc.nodes).toHaveLength(1);
    expect(doc.nodes[0].text).toBe('');
  });

  it('exports headings mode and focused subtree cleanly', () => {
    const child = createNode('方法一', [createNode('具体步骤 1'), createNode('具体步骤 2')]);
    const focusTarget = createNode('核心拆解', [child]);
    const doc: NoteDocument = {
      id: 'd1',
      title: '文章大纲',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      nodes: [createNode('开篇引子'), focusTarget],
    };

    const headingMd1 = exportDocumentToMarkdown(doc, { mode: 'headings', headingDepth: 1 });
    expect(headingMd1).toContain('# 文章大纲');
    expect(headingMd1).toContain('## 核心拆解');
    expect(headingMd1).toContain('- 方法一');
    expect(headingMd1).toContain('  - 具体步骤 1');

    const headingMd = exportDocumentToMarkdown(doc, { mode: 'headings', headingDepth: 2 });
    expect(headingMd).toContain('# 文章大纲');
    expect(headingMd).toContain('## 核心拆解');
    expect(headingMd).toContain('### 方法一');
    expect(headingMd).toContain('- 具体步骤 1');

    const focusedMd = exportDocumentToMarkdown(doc, {
      mode: 'list',
      rootNodeId: focusTarget.id,
    });
    expect(focusedMd).toContain('# 核心拆解');
    expect(focusedMd).not.toContain('开篇引子');
    expect(focusedMd).toContain('- 方法一');
    expect(focusedMd).toContain('  - 具体步骤 1');
  });
});

describe('outline tree operations', () => {
  it('supports indent, outdent, collapse, and breadcrumb path lookup', () => {
    const n1 = createNode('节点 1');
    const n2 = createNode('节点 2');
    const n3 = createNode('节点 3');
    let nodes = [n1, n2, n3];

    // Indent n2 under n1
    nodes = indentNode(nodes, n2.id).nodes;
    expect(nodes).toHaveLength(2);
    expect(nodes[0].children).toHaveLength(1);
    expect(nodes[0].children[0].id).toBe(n2.id);

    // Path lookup
    const path = findNodePath(nodes, n2.id);
    expect(path?.map((n) => n.id)).toEqual([n1.id, n2.id]);

    // Collapse n1 hides n2 in visible flat list
    nodes = toggleNodeCollapsed(nodes, n1.id);
    expect(getVisibleFlatNodes(nodes).map((i) => i.node.id)).toEqual([n1.id, n3.id]);

    // Outdent n2 restores top-level order
    nodes = outdentNode(nodes, n2.id).nodes;
    expect(nodes.map((n) => n.id)).toEqual([n1.id, n2.id, n3.id]);
  });

  it('prevents outdenting direct children beyond focused root scope', () => {
    const child = createNode('子节点');
    const parent = createNode('聚焦父节点', [child]);
    const res = outdentNode([parent], child.id, parent.id);
    expect(res.nodes[0].children).toHaveLength(1);
  });

  it('handles Enter splitting and empty child auto-outdent', () => {
    const child = createNode('');
    const parent = createNode('父节点', [child]);

    // Empty child + Enter -> outdent
    const outdented = insertNodeAfterOrSplit([parent], child.id, '', '');
    expect(outdented.nodes).toHaveLength(2);
    expect(outdented.nodes[1].id).toBe(child.id);

    // Mid-text split
    const split = insertNodeAfterOrSplit([createNode('你好世界')], outdented.nodes[0].id, '你好', '世界');
    expect(split.nodes).toHaveLength(1); // non-matching id is safe no-op

    const single = createNode('你好世界');
    const splitOk = insertNodeAfterOrSplit([single], single.id, '你好', '世界');
    expect(splitOk.nodes).toHaveLength(2);
    expect(splitOk.nodes[0].text).toBe('你好');
    expect(splitOk.nodes[1].text).toBe('世界');
  });

  it('merges text on backspace at start and protects nodes with children', () => {
    const a = createNode('前半句');
    const b = createNode('后半句');
    const merged = backspaceAtStart([a, b], b.id);
    expect(merged.nodes).toHaveLength(1);
    expect(merged.nodes[0].text).toBe('前半句后半句');
    expect(merged.cursorOffset).toBe(3);

    const parentWithChild = createNode('有子节点', [createNode('子项')]);
    const protectedRes = backspaceAtStart([a, parentWithChild], parentWithChild.id);
    expect(protectedRes.nodes).toHaveLength(2);
  });

  it('moves nodes safely and rejects cyclic descendant drops', () => {
    const grand = createNode('孙节点');
    const child = createNode('子节点', [grand]);
    const root1 = createNode('根 1', [child]);
    const root2 = createNode('根 2');

    // Cyclic move rejected
    const cyclic = moveNode([root1, root2], root1.id, grand.id, 'inside');
    expect(cyclic).toHaveLength(2);
    expect(cyclic[0].id).toBe(root1.id);

    // Valid move: root2 before root1
    const reordered = moveNode([root1, root2], root2.id, root1.id, 'before');
    expect(reordered.map((n) => n.id)).toEqual([root2.id, root1.id]);

    // Valid move: root2 inside child
    const nested = moveNode([root1, root2], root2.id, child.id, 'inside');
    expect(nested).toHaveLength(1);
    expect(nested[0].children[0].children.map((n) => n.id)).toEqual([grand.id, root2.id]);
  });

  it('moves sibling up/down and reports accurate node hierarchy capabilities', () => {
    const a = createNode('第一项');
    const b = createNode('第二项', [createNode('子项')]);
    const c = createNode('第三项');
    let nodes = [a, b, c];

    expect(getNodeCapabilities(nodes, a.id)).toMatchObject({
      canIndent: false,
      canOutdent: false,
      canMoveUp: false,
      canMoveDown: true,
    });
    expect(getNodeCapabilities(nodes, b.id)).toMatchObject({
      canIndent: true,
      canOutdent: false,
      canMoveUp: true,
      canMoveDown: true,
      hasChildren: true,
    });

    nodes = moveNodeSibling(nodes, b.id, 'up').nodes;
    expect(nodes.map((n) => n.id)).toEqual([b.id, a.id, c.id]);
    expect(nodes[0].children[0].text).toBe('子项');

    nodes = moveNodeSibling(nodes, b.id, 'down').nodes;
    expect(nodes.map((n) => n.id)).toEqual([a.id, b.id, c.id]);
  });

  it('folds to level 1/2/3 and restores exact pre-fold collapsed state', () => {
    const l4 = createNode('四级节点');
    const l3 = createNode('三级节点', [l4]);
    const l2a = createNode('二级 A', [l3]);
    const l2b = createNode('二级 B', [createNode('三级 B')]);
    l2b.collapsed = true; // pre-existing manual collapsed state
    const l1 = createNode('一级节点', [l2a, l2b]);
    const tree = [l1];

    const snapshot = captureCollapsedState(tree);
    expect(snapshot[l1.id]).toBe(false);
    expect(snapshot[l2a.id]).toBe(false);
    expect(snapshot[l2b.id]).toBe(true);

    // Fold to level 1 -> only level 1 visible
    const folded1 = foldToLevel(tree, 1);
    expect(getVisibleFlatNodes(folded1).map((i) => i.node.text)).toEqual(['一级节点']);
    expect(hasAnyCollapsedInScope(folded1)).toBe(true);

    // Fold to level 2 -> level 1 expanded, level 2 nodes collapsed
    const folded2 = foldToLevel(tree, 2);
    expect(getVisibleFlatNodes(folded2).map((i) => i.node.text)).toEqual([
      '一级节点',
      '二级 A',
      '二级 B',
    ]);
    expect(folded2[0].collapsed).toBe(false);
    expect(folded2[0].children[0].collapsed).toBe(true);

    // Fold to level 3 -> level 1 & 2 expanded, level 3 collapsed
    const folded3 = foldToLevel(tree, 3);
    expect(getVisibleFlatNodes(folded3).map((i) => i.node.text)).toEqual([
      '一级节点',
      '二级 A',
      '三级节点',
      '二级 B',
      '三级 B',
    ]);
    expect(folded3[0].children[0].children[0].collapsed).toBe(true);

    // Restore exact snapshot -> l2a expanded again, l2b stays collapsed!
    const restored = restoreCollapsedState(folded1, snapshot);
    expect(restored[0].collapsed).toBe(false);
    expect(restored[0].children[0].collapsed).toBe(false);
    expect(restored[0].children[1].collapsed).toBe(true);

    // Expand all clears collapsed flags
    const expanded = expandAllInScope(folded1);
    expect(hasAnyCollapsedInScope(expanded)).toBe(false);
  });
});

describe('tree diagram layout, SVG & Mermaid export', () => {
  it('computes non-overlapping layout and valid SVG XML', () => {
    const nodes = [
      createNode('分支一', [createNode('子项 A'), createNode('子项 B -- 较长文本测试换行表现')]),
      createNode('分支二', [createNode('子项 <特殊&字符>')]),
    ];

    const layout = layoutTreeDiagram('根节点标题', nodes);
    expect(layout.nodes).toHaveLength(6);
    expect(layout.edges).toHaveLength(5);
    expect(layout.width).toBeGreaterThan(300);
    expect(layout.height).toBeGreaterThan(150);

    // Verify siblings at same depth do not overlap vertically
    const depth2 = layout.nodes.filter((n) => n.depth === 2).sort((a, b) => a.y - b.y);
    for (let i = 1; i < depth2.length; i += 1) {
      expect(depth2[i].y).toBeGreaterThanOrEqual(depth2[i - 1].y + depth2[i - 1].height);
    }

    const svg = renderDiagramSvg(layout, 'paper');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('子项 &lt;特殊&amp;字符&gt;');

    const duskSvg = renderDiagramSvg(layout, 'fireflies-dusk');
    expect(duskSvg).toContain('url(#duskBg)');
    expect(duskSvg).toContain('#ffd966');
  });

  it('exports valid Mermaid flowchart and mindmap blocks', () => {
    const nodes = [createNode('阶段 "1"', [createNode('开发')])];

    const flow = exportDiagramToMermaid('项目计划', nodes, 'flowchart');
    expect(flow).toContain('flowchart LR');
    expect(flow).toContain('N0["项目计划"]');
    expect(flow).toContain(`N1["阶段 '1'"]`);
    expect(flow).toContain('N0 --> N1');
    expect(flow).toContain('N1 --> N2');

    const mind = exportDiagramToMermaid('项目计划', nodes, 'mindmap');
    expect(mind).toContain('mindmap');
    expect(mind).toContain('root((项目计划))');
  });
});
