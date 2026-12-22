# notebook-mubu 项目规范

## 项目定位与核心功能

个人大纲笔记与树状结构图工具（React + TypeScript + Vite + Tailwind CSS，后续封装 Tauri v2 Mac 桌面端与 GitHub Pages iPhone PWA，数据通过 GitHub 私有仓库以纯 `.md` 同步）。

- 类幕布大纲编辑：多文档管理、缩进、折叠、拖拽重排、撤销重做、节点聚焦（Zoom in）
- 大纲一键转树状结构图：按父子层级自动布局渲染纯 SVG 结构图，支持缩放、拖拽与多主题
- 面向写作的导出与同步：双模式 Markdown 导出（列表 / 标题大纲）、高清 PNG / SVG / Mermaid 导出，以及 GitHub 私有仓库纯文本同步

## 核心目录结构

```text
notebook-mubu/
├── src/                   # 前端源码
│   ├── core/              # 纯业务逻辑：大纲树模型、MD 双向解析、树布局、导出与同步
│   ├── store/             # 状态管理、本地持久化与撤销重做历史
│   └── components/        # UI 组件：侧边栏目录、大纲编辑器、树状图画布、导出面板
├── tests/                 # 单元测试（覆盖 core 解析、树操作、布局与导出）
└── docs/                  # 现行产品与架构文档
    └── plans/             # 阶段方案（落地后回流现行文档并归档）
```

## 文档入口

- 项目说明与使用手册：`README.md`
- 当前进度与验证快照：`ROADMAP.md`
- MVP 需求与架构方案：`docs/plans/2026-12-22-mvp-spec.md`

## 约定与注意事项

- 工具与风格：使用 npm + Vite + TypeScript（strict 模式）+ Tailwind CSS；`src/core/` 必须保持纯函数与框架无关，方便单测与跨端复用
- 单源格式：文档持久化与 GitHub 同步均以「极简 YAML frontmatter + 2 空格缩进 `- ` 无序列表」为单一真源，避免专有 JSON 格式锁死
- 常见雷区：中文输入法（IME）组合输入期间禁止触发 `Enter` / `Tab` / `Backspace` 节点结构快捷键，必须检查 `isComposing`；导出高清 PNG 时需内联样式与字体回退，避免 SVG 转 Canvas 丢样式

## 项目红线

- GitHub 同步仅使用单仓库最小权限 Fine-grained Token，令牌绝不得写入源码、提交记录或日志
- 远端同步发生 `sha` 冲突时严禁静默覆盖，必须保留冲突副本供用户人工确认

## 常用命令与验证

安装与开发启动：

```bash
npm install
npm run dev
```

日常局部改动（定向快验）：

```bash
npm run test -- tests/<file>.test.ts
```

跨模块核心改动或发布前（全量校验）：

```bash
npm run test && npm run typecheck && npm run build
```
