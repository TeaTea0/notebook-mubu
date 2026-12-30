# notebook-mubu

面向个人写作与思考场景的类幕布大纲笔记工具：Mac 端主力编辑与画图，iPhone 端轻量速记与浏览，以标准 Markdown 文件为单一真源，支持大纲一键生成树状结构图与高清配图导出。

## 核心功能

- 类幕布大纲编辑：多文档目录、`Enter` 换行、`Tab` / `Shift+Tab` 缩进、折叠展开、拖拽排序、撤销重做与节点聚焦（Zoom in）
- 多主题工作区：内置「暮色萤火（Fireflies Dusk）」动态星河与「暖纸墨」双主题，大纲页与树状结构图同步换肤，左侧目录栏保持纯净实底独立隔离
- 大纲一键转树状结构图：严格按大纲父子层级横向展开，支持画布缩放拖拽、主题切换与仅渲染聚焦子树
- Markdown 双向导入与导出：支持拖拽/上传多文件或粘贴文本导入（智能识别多级标题与列表）；支持标准列表 / 标题大纲双模式 Markdown 导出，以及结构图 2x / 3x 高清 PNG、矢量 SVG 与 Mermaid 代码复制
- GitHub 私有仓库同步：每篇笔记直接存为标准 `.md` 文件，支持单仓库最小权限 Token、停笔自动防抖同步与 `sha` 冲突副本保护
- iPhone 轻量端与 PWA：移动端自动切换底部导航与随时速记收件箱视图，支持添加到主屏幕独立运行

## 快速开始

运行前提：Node.js 22+ 与 npm。

```bash
npm install
npm run dev
```

打开本地地址即可体验阶段 1 全部大纲编辑、结构图与导出能力。

## 验证命令

```bash
npm run test
npm run typecheck
npm run build
```

## 相关文档

- [项目进度与验证](ROADMAP.md)
- [MVP 需求与架构方案](docs/plans/2026-12-22-mvp-spec.md)
