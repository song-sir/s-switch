# S-Switch

AI Agent 资源管理器 — 通过软链接管理 skills、agents、rules、commands 到 Claude Code / OpenCode 等平台。

## 关键术语

四种资源类型（**category 值为单数，目录名为复数**）：
- **skills** (category: `"skill"`) — 目录型资源，每个 skill 是一个包含 `SKILL.md` 的目录
- **agents** (category: `"agent"`) — 文件型资源，每个 agent 是一个 `.md` 文件
- **rules** (category: `"rule"`) — 可以是文件（单个 `.md`）或目录（包含多个 `.md` 文件）。目录型 rule 在 UI 中可展开显示子文件
- **commands** (category: `"command"`) — 文件型资源，每个 command 是一个 `.md` 文件（**注意：不是 common**）

Description 提取：所有 `.md` 文件通过 YAML frontmatter 中的 `description:` 字段提取描述。目录型 rule 自身不显示 description，其子文件各自显示。

## 技术栈

- Tauri 2.x (Rust) + React 18 + TypeScript + Vite
- UI: TailwindCSS v4 + 原生组件（MVP 未使用 shadcn/ui）
- 数据：文件系统扫描 + SQLite 持久化（项目、安装记录）
- 状态：Zustand (全局 UI) + TanStack Query (数据获取)
- 对话框：tauri-plugin-dialog（文件/目录选择）
- SQLite：前端通过 `@tauri-apps/plugin-sql` 直接操作

## 架构

- **入口**: `src-tauri/src/lib.rs`（Tauri 2 使用 `lib.rs` + `main.rs`，不是单独 `main.rs`）
- **后端**: 单层架构，所有模块在 `src-tauri/src/` 下平铺，超过 ~500 行时按模块拆分
- **前端**: `src/` 下按 pages/components/hooks/stores/lib 组织
- **数据流**: Rust 后端处理文件系统操作（扫描、软链接），前端通过 plugin-sql 直接读写 SQLite（项目、安装记录）

### 后端文件 (`src-tauri/src/`)

| 文件 | 职责 |
|------|------|
| `lib.rs` | Tauri 入口，加载配置，注册插件和所有 commands |
| `main.rs` | 调用 `lib.rs` 的 `run()` |
| `commands.rs` | 所有 `#[tauri::command]` 函数（13 个），使用 `AppState` 管理共享配置 |
| `scanner.rs` | 文件系统扫描（懒加载 + 刷新），description 提取 |
| `symlink.rs` | 跨平台软链接创建/删除/验证，冲突检测 |
| `platform.rs` | 配置加载/保存，平台检测，路径解析，`expand_tilde()` |
| `db.rs` | SQLite 迁移定义（4 张表 + migration v2） |
| `models.rs` | 数据结构：Resource, Installation, Project, AppConfig 等 |
| `error.rs` | 统一错误类型 AppError |

### 前端文件 (`src/`)

| 文件/目录 | 职责 |
|-----------|------|
| `pages/ResourcesPage.tsx` | 资源列表页（按分类过滤，懒加载，刷新，导入入口） |
| `pages/ResourceDetailPage.tsx` | 资源详情页（frontmatter 展示 + 图标式安装/卸载管理） |
| `pages/ProjectPage.tsx` | 项目详情页（占位） |
| `pages/SettingsPage.tsx` | 设置页（仓库路径，平台列表） |
| `components/layout/Sidebar.tsx` | 侧边栏（分类导航 + 项目列表 + 设置） |
| `components/layout/Header.tsx` | 页面头部（标题 + 刷新按钮 + 操作按钮插槽） |
| `components/resource/ResourceCard.tsx` | 资源卡片（点击跳转详情页，目录型 rule 可展开子文件） |
| `components/resource/ResourceList.tsx` | 资源列表（loading/empty 状态） |
| `components/resource/ImportDialog.tsx` | 导入对话框（分类选择 + 本地路径浏览） |
| `components/resource/PlatformIcon.tsx` | 平台图标按钮（亮色渐变=已安装，暗色=未安装，点击切换） |
| `components/project/ProjectAddDialog.tsx` | 添加项目对话框（通过 SQLite 持久化） |
| `hooks/useResources.ts` | TanStack Query hooks，懒加载 + 刷新 |
| `hooks/useInstallations.ts` | 安装/卸载 mutations + 安装状态查询（SQLite 持久化） |
| `hooks/useProjects.ts` | 项目 CRUD hooks（SQLite 持久化） |
| `stores/appStore.ts` | Zustand 全局状态（选中平台、侧边栏） |
| `lib/types.ts` | TypeScript 类型定义（与 Rust models 对应） |
| `lib/tauri.ts` | Tauri invoke 封装（typed API wrappers） |
| `lib/db.ts` | 前端 SQLite helper（singleton Database，项目/安装记录的 typed query wrappers） |

## 资源仓库

- 默认路径: `~/.s-switch/`
- 目录结构: `skills/`, `agents/`, `rules/`, `commands/`
- 配置文件: `~/.s-switch/config.json`
- 数据库: SQLite `s-switch.db`（通过 tauri-plugin-sql 管理，存在应用数据目录下）

## SQLite 表结构

- **resources** — 扫描到的资源缓存（id, name, category, rel_path, is_dir, mtime, scanned_at）
- **installations** — 安装记录（id, resource_id, resource_name, category, platform, scope, project_id, symlink_path, target_path, created_at）。migration v2 新增 resource_name 和 category 列
- **projects** — 注册的项目（id, name, path UNIQUE, pinned, created_at）
- **scan_state** — 分类扫描状态跟踪

## 扫描策略

- **懒加载**: 启动时不扫描内容，点击分类时才加载
- **手动刷新**: 每个分类有刷新按钮，支持全局刷新
- Resource 有 `children` 字段支持目录型 rule 的子文件列表

## 平台映射

通过 `config.json` 中的 `platforms` 配置定义各平台的目录结构。平台可扩展。

| 平台 | 用户配置目录 | 项目配置目录 | 支持的资源类型 |
|------|-------------|-------------|--------------|
| Claude Code | `~/.claude` | `.claude` | skills, agents, rules, commands |
| OpenCode | `~/.config/opencode` | `.opencode` | skills, agents, commands（不支持 rules） |

软链接安装支持两种作用域：
- **user** — 安装到 `~/.claude/skills/` 等，所有项目可用
- **project** — 安装到 `<project>/.claude/skills/` 等，仅该项目可用

## 安装/卸载交互

在资源详情页通过平台图标切换安装状态（类似 cc-switch）：
- **亮色渐变 + 发光** = 已安装，点击卸载
- **暗色背景** = 未安装，点击安装
- 不支持当前资源类型的平台图标不显示
- 布局：用户级别图标左对齐（无文字标签），项目级别逐行列出（项目名 + 图标）
- 平台颜色：Claude Code 琥珀色，OpenCode 绿色

## 路由

| 路径 | 页面 |
|------|------|
| `/` | 重定向到 `/resources/all` |
| `/resources/:category` | 资源列表页 |
| `/resources/detail/:category/:name` | 资源详情页 |
| `/projects/:id` | 项目详情页（占位） |
| `/settings` | 设置页 |

## 开发命令

```bash
npm run tauri dev    # 启动开发服务器（Tauri 窗口）
cargo build --manifest-path src-tauri/Cargo.toml  # 只编译 Rust
npx vite build       # 只编译前端
npx tsc --noEmit     # TypeScript 类型检查
```

## 当前开发进度

### MVP v0.1.0 — 已完成 (2026-03-31)

13 个 Task 全部实现，核心功能可用：

| 功能 | 状态 | 说明 |
|------|------|------|
| 项目脚手架 | ✅ | Tauri 2.x + React + TS + 所有依赖 |
| 数据模型 + 错误类型 | ✅ | Resource, Installation, Project, AppConfig |
| SQLite 迁移 | ✅ | resources, installations, projects, scan_state 四张表 |
| 平台适配器 | ✅ | Claude Code + OpenCode，配置化可扩展 |
| 文件系统扫描 | ✅ | 懒加载 + 手动刷新 + YAML frontmatter description 提取 |
| 软链接引擎 | ✅ | 跨平台创建/删除/验证，冲突检测，Windows junction 降级 |
| Tauri Commands | ✅ | 13 个 command 连接所有后端模块 |
| 前端基础设施 | ✅ | Tailwind v4 + Router + TanStack Query + Zustand |
| 侧边栏 + 资源列表 | ✅ | 分类导航，懒加载，刷新 |
| 安装对话框 | ✅ | 平台选择 + 用户/项目级作用域 |
| 导入对话框 | ✅ | 本地路径导入 + 原生文件选择器 |
| 设置页 | ✅ | 仓库路径配置 + 平台展示 |
| 项目管理 | ✅ | 注册项目 + 侧边栏列表（内存缓存） |

### MVP 后续优化 — 已完成 (2026-03-31)

| 优化 | 说明 |
|------|------|
| common → commands 重命名 | 全局替换，category 值 `"command"`，目录 `commands/` |
| Description 显示 | 从 frontmatter 提取，单行截断 + hover tooltip |
| Rules 文件/目录支持 | 文件型直接显示，目录型可展开子文件列表 |
| 移除 rel_path 显示 | 卡片不再显示 `skills/xxx` 等路径 |

### v0.2 增强体验 — 已完成 (2026-04-01)

| 功能 | 状态 | 说明 |
|------|------|------|
| OpenCode 路径修正 | ✅ | `user_config_dir` 从 `~/.opencode` 改为 `~/.config/opencode` |
| OpenCode 资源扩展 | ✅ | 新增 skill 和 command 支持（不支持 rule，后续计划） |
| SQLite migration v2 | ✅ | installations 表新增 resource_name 和 category 列 |
| 前端 DB helper | ✅ | `src/lib/db.ts` — singleton Database + typed query wrappers |
| 项目持久化 | ✅ | 项目保存到 SQLite，重启后不丢失。去掉前端内存缓存 |
| 安装记录持久化 | ✅ | 安装/卸载操作同步写入 SQLite，支持按资源名查询安装状态 |
| PlatformIcon 组件 | ✅ | 亮色渐变=已安装，暗色=未安装，hover tooltip，点击切换 |
| 资源详情页 | ✅ | 新路由，展示 YAML frontmatter + 图标式安装管理 |
| ResourceCard 跳转 | ✅ | 点击卡片跳转详情页，移除原 Install 按钮 |
| 移除 InstallDialog | ✅ | 安装/卸载完全在详情页完成，删除旧对话框组件 |

### 待实现功能（路线图）

**v0.2.x — 体验完善**
- OpenCode 支持 rules
- 项目置顶
- 批量操作、拖拽导入
- 暗色模式

**v0.3 — 多平台 & MCP**
- Codex CLI / Gemini CLI 平台支持
- MCP Server 管理
- GitHub URL 一键导入
- 系统托盘、国际化

**v1.0 — 完整版本**
- 资源市场、版本管理、云同步、CLI 工具

## 文档

| 文件 | 说明 |
|------|------|
| `PRD.md` | 产品需求文档（完整版，含竞品分析和路线图） |
| `requirements.md` | 原始需求描述 |
| `docs/superpowers/specs/2026-03-31-s-switch-design.md` | MVP 架构设计 spec |
| `docs/superpowers/specs/2026-04-01-s-switch-v0.2-design.md` | v0.2 设计 spec（详情页、项目持久化、图标安装） |
| `docs/superpowers/plans/2026-03-31-s-switch-mvp.md` | MVP 实现计划（13 个 Task） |
| `docs/superpowers/plans/2026-04-01-s-switch-v0.2.md` | v0.2 实现计划（10 个 Task） |
