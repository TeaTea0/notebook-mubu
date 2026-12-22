import { parseMarkdownDocument } from './markdown';
import type { NoteDocument } from './types';

export function createInitialSampleDocs(): NoteDocument[] {
  const welcomeMd = `---
id: doc_welcome_guide
title: 公众号选题与写作工作流
createdAt: 2026-12-22T11:30:00.000Z
updatedAt: 2026-12-22T11:30:00.000Z
---

- 选题灵感收集
  - 读者高频痛点与留言提问
  - AI 工具实测与踩坑复盘
  - 行业热点背后的产品逻辑
- 大纲结构梳理
  - 开篇抛出反常识结论或真实痛点
  - 中段拆解 3 个核心方法论
    - 方法一：场景拆解与边界定义
    - 方法二：工具链组合实操
    - 方法三：复盘指标与避坑清单
  - 结尾给出可立刻上手的行动建议
- 配图与导出发布
  - 点击任意节点圆点可聚焦该章节
  - 切到树状结构图一键导出 2x 高清 PNG
  - 导出「标题大纲」Markdown 直接粘贴排版
`;

  const productMd = `---
id: doc_product_roadmap
title: 个人知识库重构思路
createdAt: 2026-12-22T11:30:00.000Z
updatedAt: 2026-12-22T11:30:00.000Z
---

- 输入层：随时捕获碎片灵感
  - 手机端极速记录到收件箱
  - Mac 端集中整理与归类
- 加工层：大纲驱动深度思考
  - 用缩进理清因果与并列关系
  - 复杂逻辑转成树状结构图查漏补缺
- 输出层：零摩擦进入创作流
  - 源文件统一保存为标准 Markdown
  - 通过 GitHub 私有仓库跨端同步与留档
`;

  return [
    parseMarkdownDocument(welcomeMd, 'doc_welcome_guide'),
    parseMarkdownDocument(productMd, 'doc_product_roadmap'),
  ];
}
