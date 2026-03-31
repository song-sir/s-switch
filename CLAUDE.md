# S-Switch

AI Agent 资源管理器 — 通过软链接管理 skills、agents、rules、commands 到 Claude Code / OpenCode 等平台。

## 关键术语

四种资源类型：
- **skills** — 目录型资源，每个 skill 是一个包含 `SKILL.md` 的目录
- **agents** — 文件型资源，每个 agent 是一个 `.md` 文件
- **rules** — 可以是文件（单个 `.md`）或目录（包含多个 `.md` 文件）。目录型 rule 在 UI 中可展开显示子文件
- **commands** — 文件型资源，每个 command 是一个 `.md` 文件（**注意：不是 common**）

## 技术栈

- Tauri 2.x (Rust) + React 18 + TypeScript + Vite
- UI: TailwindCSS v4 + 原生组件（MVP 未使用 shadcn/ui）
- 数据：文件系统为主 + SQLite 元数据缓存
- 状态：Zustand (全局 UI) + TanStack Query (数据获取)

## 架构

- **入口**: `src-tauri/src/lib.rs`（Tauri 2 使用 `lib.rs` + `main.rs`，不是单独 `main.rs`）
- **后端**: 单层架构（Plan A），所有模块在 `src-tauri/src/` 下平铺
- **前端**: `src/` 下按 pages/components/hooks/stores/lib 组织

## 资源仓库

- 默认路径: `~/.s-switch/`
- 目录结构: `skills/`, `agents/`, `rules/`, `commands/`
- 配置文件: `~/.s-switch/config.json`
- 数据库: `~/.s-switch/s-switch.db`（应用数据目录下）

## 扫描策略

- **懒加载**: 启动时不扫描内容，点击分类时才加载
- **手动刷新**: 每个分类有刷新按钮，支持全局刷新
- 随时可能有新资源添加到仓库，刷新后即可发现

## 平台映射

通过 `config.json` 中的 `platforms` 配置定义各平台的目录结构。平台可扩展。

| 平台 | 配置目录 | 支持的资源类型 |
|------|----------|--------------|
| Claude Code | `~/.claude` | skills, agents, rules, commands |
| OpenCode | `~/.opencode` | agents |

## 开发命令

```bash
npm run tauri dev    # 启动开发服务器
cargo build --manifest-path src-tauri/Cargo.toml  # 只编译 Rust
npx vite build       # 只编译前端
npx tsc --noEmit     # TypeScript 类型检查
```
