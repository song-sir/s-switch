# S-Switch

AI Agent 资源管理器 — 通过软链接管理 skills、agents、rules、commands 到 Claude Code / OpenCode 等平台。

## 快速概览

| 项目 | 说明 |
|------|------|
| 技术栈 | Tauri 2.x (Rust) + React 18 + TypeScript + Vite + TailwindCSS v4 |
| 当前版本 | **v0.10.0**（2026-04-20），资源删除 + 导入覆盖功能已完成 |
| 数据存储 | 文件系统扫描 + SQLite（仅项目管理）+ 文件系统实时检测（安装状态） |
| 状态管理 | Zustand (UI) + TanStack Query (数据) |
| 资源仓库 | `~/.s-switch/`（skills/agents/rules/commands/repos/configs） |
| 数据库 | `~/Library/Application Support/com.s-switch.app/s-switch.db` |
| 配置文件 | `~/.s-switch/config.json`（启动时自动合并默认配置） |
| 参考项目 | `cc-switch`（`/Users/user/Downloads/workspace/usong/cc-switch`） |

### 已完成的功能（v0.1.0 ~ v0.10.0）

- **资源管理**：四种资源类型（skills/agents/rules/commands），文件系统扫描，导入（本地+skills.sh），在线编辑，删除
- **资源删除**（v0.10.0）：删除前自动卸载所有平台的软链接（user + project scope），支持目录型 rule 的子文件独立删除，删除子文件后自动清理空目录，仓库来源资源不可删除（由仓库管理统一处理）
- **导入覆盖**（v0.10.0）：导入时自动检测重名资源，逐个确认「跳过/覆盖」，完成后显示汇总（imported/overwritten/skipped）
- **软链接安装**：多平台（Claude Code/OpenCode）× 多作用域（user/project），实时文件系统检测
- **全局 Rule**：SONG.md → CLAUDE.md/AGENTS.md，仅 user scope，各页面特殊处理
- **项目管理**：注册/删除项目，project scope 安装/卸载，可编辑 description
- **平台管理**：平台信息卡 + 资源手风琴 + 安装管理
- **配置 Profile**：Claude Code settings.json + OpenCode opencode.json/oh-my-openagent.json 的多 profile 管理
- **Git 仓库**：克隆/注册本地仓库，pull/branch switch/delete，仓库资源统一展示
- **Skills.sh 集成**：GitHub Trees API + raw URL 下载 skills（低 API 配额消耗），三步对话框
- **UX**：Toast 通知，刷新动画，滚动位置恢复，展开状态持久化，批量导入
- **系统托盘**（v0.9.0）：托盘图标常驻，菜单含「打开主界面」/平台 Profile 快捷切换/「退出」，Settings 可开关「关闭时最小化到托盘」，托盘与前端 Profile 状态实时同步

### 待实现功能（路线图）

| 分类 | 功能 |
|------|------|
| 体验完善 | 项目置顶、拖拽导入、暗色模式 |
| 多平台 | Codex CLI / Gemini CLI 平台支持 |
| MCP | MCP Server 管理 |
| 系统级 | 国际化 |
| v1.0 | 资源市场、版本管理、云同步、CLI 工具 |

## 关键术语

四种资源类型（**category 值为单数，目录名为复数**）：
- **skills** (category: `"skill"`) — 目录型资源，每个 skill 是一个包含 `SKILL.md` 的目录
- **agents** (category: `"agent"`) — 文件型资源，每个 agent 是一个 `.md` 文件
- **rules** (category: `"rule"`) — 可以是文件（单个 `.md`）或目录（包含多个 `.md` 文件）。目录型 rule 在 UI 中可展开显示子文件，子文件也支持独立安装/卸载。特殊：`SONG.md` 为全局 rule（见下文）
- **commands** (category: `"command"`) — 文件型资源，每个 command 是一个 `.md` 文件（**注意：不是 common**）

Description 提取：所有 `.md` 文件通过 YAML frontmatter 中的 `description:` 字段提取描述（支持单行和 YAML 多行 `|`/`>` 语法）。目录型 rule 自身不显示 description，其子文件各自显示。

## 架构

- **入口**: `src-tauri/src/lib.rs`（Tauri 2 使用 `lib.rs` + `main.rs`，不是单独 `main.rs`）
- **后端**: 单层架构，所有模块在 `src-tauri/src/` 下平铺，超过 ~500 行时按模块拆分
- **前端**: `src/` 下按 pages/components/hooks/stores/lib 组织
- **数据流**: Rust 后端处理文件系统操作（扫描、软链接创建/删除/检测），前端通过 plugin-sql 直接读写 SQLite（仅项目和仓库管理）。**安装状态通过 Rust command `check_resource_installed` 实时检测文件系统上的软链接是否存在，不依赖 SQLite**。`scan_category` 同时扫描本地目录、`repos/*/` 克隆仓库和 `local_repos.json` 注册的本地仓库。

### 后端文件 (`src-tauri/src/`)

| 文件 | 职责 |
|------|------|
| `lib.rs` | Tauri 入口，加载配置，注册插件和所有 commands，`setup()` 设置窗口图标 + 初始化系统托盘，`run()` 回调拦截 `RunEvent::ExitRequested`（minimize_to_tray 时阻止退出） |
| `tray.rs` | 系统托盘模块：`build_tray_menu`（读取各平台 profile 列表构建菜单）、`setup_tray`（初始化托盘，id="main"）、`handle_profile_switch`（应用 profile + rebuild + emit event）、`rebuild_tray_menu`（重建菜单，profile 变更时调用） |
| `main.rs` | 调用 `lib.rs` 的 `run()` |
| `commands.rs` | 所有 `#[tauri::command]` 函数（38 个：16 个资源管理 + 2 个项目管理 + 7 个配置 profile + 9 个 Git 仓库 + 3 个 skills.sh + 1 个托盘 `rebuild_tray_menu`），使用 `AppState` 管理共享配置。内部维护 `LocalRepoEntry` 结构和 `load_local_repos`/`save_local_repos` 辅助函数（JSON 持久化本地仓库到 `local_repos.json`），`scan_repos_for_category` 辅助函数同时扫描 clone 和 local repos |
| `scanner.rs` | 文件系统扫描（懒加载 + 刷新），description 提取（含 YAML 多行 `|`/`>` 支持），同时扫描本地目录、`repos/*/` 克隆仓库和 `local_repos.json` 注册的本地仓库资源 |
| `symlink.rs` | 跨平台软链接创建/删除/验证，冲突检测，目录清理（`clean_dir_for_symlink`） |
| `platform.rs` | 配置加载/保存/合并，平台检测，路径解析（`resolve_target_path`、`resolve_global_rule_target`、`is_global_rule`、`sub_path_from_rel`、`expand_tilde`） |
| `config_profile.rs` | Config profile 文件读写、meta 管理、profile 切换（apply）逻辑。`live_config_path()` 支持 claude_code/opencode/opencode_oh_my 三种 config_type |
| `git.rs` | Git 操作模块（`git2` crate）：clone（含进度回调）、pull、branch switch、working tree status、last_sync 标记文件（`.s-switch-sync`）读写、`build_repo`（clone 仓库）和 `build_local_repo`（本地仓库，可选 `.git` 检测）模型构建 |
| `github.rs` | GitHub API 交互模块：`parse_skill_source`（输入解析，支持 owner/repo、skills.sh URL、GitHub URL）、`fetch_repo_skills`（Trees API 1 次请求获取仓库文件树 + raw.githubusercontent.com 读取 SKILL.md）、`download_skills_from_repo`（Trees API + raw URL 下载，不消耗 API 配额），失败时自动清理空目录 |
| `db.rs` | SQLite 迁移定义（5 张表 + migration v5，含 repos 表 + `repo_type` 列） |
| `models.rs` | 数据结构：Resource, Installation, Project, Repo, RepoInstallation, AppConfig（含 `minimize_to_tray: bool`）, PlatformConfig, GlobalRuleMapping, InstallStatus, ProjectRef, ConfigProfile, ConfigMeta, SkillEntry, DownloadResult 等 |
| `error.rs` | 统一错误类型 AppError（NotFound, Conflict, Config, Permission, Import, Io, Db, Git, GitHub） |

### 前端文件 (`src/`)

| 文件/目录 | 职责 |
|-----------|------|
| `App.tsx` | 路由定义 + `ScrollRestorer` 组件（保存/恢复各页面滚动位置）+ `Toast` 渲染 + 监听 `profile-changed` Tauri event（invalidate React Query 缓存） |
| `pages/ResourcesPage.tsx` | 资源列表页（按分类过滤，懒加载，刷新+Toast反馈，导入入口，skills.sh 入口，全局 rule 排顶部，资源删除对话框管理） |
| `pages/ResourceDetailPage.tsx` | 资源详情页（安装管理 + 可编辑资源内容 + 删除按钮，全局 rule 隐藏项目级别、显示 Global 标志，仓库资源隐藏删除按钮） |
| `pages/ProjectPage.tsx` | 项目详情页（信息卡 + 可编辑 description + 四分类资源手风琴 + project scope 安装/卸载 + 删除项目，排除全局 rule） |
| `pages/PlatformPage.tsx` | 平台管理页（信息卡 + Resources/Config 双 Tab，Resources tab: 资源手风琴 + user scope 安装/卸载 + 全局 rule 排顶部+Global 标志；Config tab: 多 profile 配置管理） |
| `pages/SettingsPage.tsx` | 设置页（仓库路径，「关闭时最小化到托盘」toggle，平台列表） |
| `pages/RepoPage.tsx` | 仓库详情页（信息卡 + 四分类资源手风琴（纯展示，无安装按钮）+ pull/delete/switch branch 操作 + clone 进度条，根据 `repo_type` 适配 UI：local 类型隐藏 Pull/Branch Switcher/Last Sync，Delete 改为 Remove） |
| `components/layout/` | Sidebar（分类导航+平台+仓库+项目+设置）、Header（标题+刷新+操作按钮）、Toast（右下角通知） |
| `components/resource/ResourceCard.tsx` | 资源卡片（点击跳转详情页，目录型 rule 可展开子文件，展开状态存 Zustand，全局 rule 显示 Global 标志，仓库资源显示来源标签如 `[superpowers]`，顶级资源和子文件都有删除按钮） |
| `components/resource/ResourceList.tsx` | 资源列表（loading/empty 状态，`onDelete` 回调透传给 ResourceCard） |
| `components/resource/ImportDialog.tsx` | 导入对话框（分类感知、文件/目录类型区分、多选批量导入、重名资源逐个确认跳过/覆盖、完成后汇总） |
| `components/resource/ResourceDeleteDialog.tsx` | 资源删除确认对话框（显示资源名称和分类，checkbox 确认后执行删除） |
| `components/resource/ResourceOverwriteDialog.tsx` | 导入覆盖确认对话框（显示重名资源名称和来源路径，跳过/覆盖两个按钮） |
| `components/resource/SkillAddDialog.tsx` | 从 skills.sh 添加 skill 对话框（三阶段：输入源 → 选择 skills → 下载进度，支持 owner/repo 和 skills.sh URL 输入格式） |
| `components/resource/PlatformIcon.tsx` | 平台图标按钮（安装=原色+平台色背景，未安装=opacity-30+grayscale） |
| `components/project/` | ProjectAddDialog、ProjectResourceCard、ProjectDeleteDialog |
| `components/repo/` | RepoAddDialog（统一入口，clone/register）、RepoDeleteDialog（repo_type 感知）、RepoPullDialog |
| `components/config/` | ConfigPanel（分发）、ConfigEditor（Claude Code）、OpenCodeConfigEditor、OhMyOpenCodeEditor、ProfileList、ModelForm、ApiForm |
| `hooks/useResources.ts` | TanStack Query hooks，懒加载 + 刷新 + `useDeleteResource` mutation（invalidate resources + install-status 缓存） |
| `hooks/useInstallations.ts` | 安装状态检测（文件系统）、安装/卸载 mutations |
| `hooks/useProjects.ts` | 项目 CRUD hooks + 删除（卸载软链接+删 DB） |
| `hooks/useConfigProfiles.ts` | Config profile CRUD + apply hooks，mutations onSuccess 调用 `rebuildTrayMenu` 同步托盘菜单 |
| `hooks/useRepos.ts` | 仓库 CRUD + clone/registerLocalRepo/pull/delete/switch_branch |
| `stores/appStore.ts` | Zustand 全局状态（选中平台、侧边栏、展开状态、Tab 状态、Toast） |
| `lib/types.ts` | TypeScript 类型定义（Resource, Repo, InstallStatus, ConfigProfile, SkillEntry, DownloadResult 等） |
| `lib/tauri.ts` | Tauri invoke 封装（38 个 typed API wrappers，含 `deleteResource`、`checkResourceExists`、`importFromLocal` overwrite、`rebuildTrayMenu`） |
| `lib/db.ts` | 前端 SQLite helper（singleton Database，仅项目 CRUD） |

## 核心流程

### 安装状态检测（source of truth = 文件系统）

```
前端 useResourceInstallStatus()
  → Rust check_resource_installed(name, rel_path, category, projects)
    → 对每个平台:
        is_global = is_global_rule(platform, category, name)
        如果 !is_global 且平台无该 category mapping → 跳过
        user scope: target → symlink::check_target → installed?
        project scope（仅非全局 rule）: target → symlink::check_target → installed?
    → 返回 Vec<InstallStatus>
```

### 安装/卸载

- **安装**: `install_resource` → 解析目标路径 → 检查冲突 → `create_link`，全局 rule 仅 user scope
- **卸载**: `uninstall_resource` → `symlink::remove_link`
- **目录 rule 冲突**: `clean_dir_for_symlink` 清理后再安装
- **子文件 rule**: `sub_path_from_rel` 保留父目录路径

### 资源删除（v0.10.0）

```
前端 useDeleteResource() → api.deleteResource(relPath, category, name, projectPaths)
  → Rust delete_resource(rel_path, category, name, project_paths)
    → 用 rel_path 定位源文件（支持子文件路径如 rules/my-dir/child.md）
    → 对每个平台 × scope:
        is_global = is_global_rule(platform, category, name)
        如果已安装 (check_target → AlreadyLinked) → symlink::remove_link
    → 删除源文件 (remove_file / remove_dir_all)
    → 如果是子文件且父目录已空 → 自动清理空目录
    → 返回 Ok(())
```

**限制**：仓库来源资源（`resource.repo_id` 不为空）不可删除，由仓库管理统一处理。

### 导入覆盖（v0.10.0）

```
前端 ImportDialog handleImport():
  → Phase 1: 对每个选中文件调用 checkResourceExists(category, name)
    → 分为 newItems（无冲突）和 conflicts（已存在）
  → Phase 2: 批量导入 newItems
  → Phase 3: 对每个 conflict 弹出 ResourceOverwriteDialog
    → 用户选择 Skip → 跳过，统计 skipped+1
    → 用户选择 Overwrite → importFromLocal(path, category, true)，统计 overwritten+1
  → 全部处理完毕 → 显示汇总（imported / overwritten / skipped）
```

### 全局 Rule（SONG.md）

| 源文件 | Claude Code 目标 | OpenCode 目标 |
|--------|-----------------|---------------|
| `SONG.md` | `~/.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` |

仅 user scope，后端拒绝 project scope，前端各页面特殊处理（排序置顶、Global 标志、ProjectPage 排除）。

### 配置 Profile 管理

管理平台配置文件的多 profile 切换（**直接覆盖源文件，不是软链接**）：

| config_type | 配置文件 | live 路径 |
|---|---|---|
| `claude_code` | `settings.json` | `~/.claude/settings.json` |
| `opencode` | `opencode.json` | `~/.config/opencode/opencode.json` |
| `opencode_oh_my` | `oh-my-openagent.json` | `~/.config/opencode/oh-my-openagent.json` |

- **Init**: 进入 Config Tab 时同步 live 文件到 active profile
- **切换**: 自动保存当前 → 覆盖 live → 更新 meta
- **保存**: 写入 profile 文件，活跃 profile 同时写 live

### Git 仓库管理

- **Clone 仓库**: `git2` clone 到 `~/.s-switch/repos/{name}/`，进度条回调
- **本地仓库**: 注册到 `local_repos.json`，不复制，直接引用原始目录
- **资源扫描**: `scan_category` 同时扫描本地 + clone repos + local repos
- **删除**: clone 删除目录+卸载软链接；local 仅移除引用+卸载软链接

### Skills.sh 集成

从 skills.sh 生态（GitHub 仓库）获取 skills 到 `~/.s-switch/skills/`：
- **API 策略**: Trees API（1 次请求获取完整文件树）+ `raw.githubusercontent.com`（不消耗 API 配额）
- **fetch**: 1 次 Trees API 调用，扫描 `skills/*/SKILL.md`，raw URL 读取 description
- **download**: 1 次 Trees API 调用获取文件列表，raw URL 逐文件下载
- **失败清理**: 下载失败自动删除空目录，避免 ghost 条目
- **存在性检测**: `check_skills_exist` 检查 `SKILL.md` 是否存在（非仅目录存在）
- **输入格式**: `owner/repo`、`https://skills.sh/owner/repo/skill`、`https://github.com/owner/repo`

## 平台映射

| 平台 | 用户配置目录 | 项目配置目录 | 支持的资源类型 | global_rule |
|------|-------------|-------------|--------------|-------------|
| Claude Code | `~/.claude` | `.claude` | skills, agents, rules, commands | SONG.md → CLAUDE.md |
| OpenCode | `~/.config/opencode` | `.opencode` | skills, agents, rules, commands | SONG.md → AGENTS.md |

## SQLite 用途

SQLite **仅用于项目管理**，不用于安装状态跟踪：
- **projects** — 注册的项目（id, name, path UNIQUE, pinned, created_at）
- **repos** — Git 仓库（id = repo_name UNIQUE, url, branch, local_path, last_sync, created_at, repo_type DEFAULT 'clone'）。**注意：clone 仓库通过文件系统扫描发现，local 仓库通过 `local_repos.json` 持久化**
- **resources / installations / scan_state** — 表存在但**不再使用**

## 路由

| 路径 | 页面 |
|------|------|
| `/` | 重定向到 `/resources/all` |
| `/resources/:category` | 资源列表页 |
| `/resources/detail/:category/:name` | 资源详情页 |
| `/platforms/:platformId` | 平台管理页 |
| `/projects/:id` | 项目详情页 |
| `/repos/:repoId` | 仓库详情页 |
| `/settings` | 设置页 |

## 开发命令

```bash
npm run tauri dev    # 启动开发服务器（Tauri 窗口）
npm run tauri build  # 构建生产版本，.dmg 在 src-tauri/target/release/bundle/dmg/
cargo build --manifest-path src-tauri/Cargo.toml  # 只编译 Rust
npx vite build       # 只编译前端（build 脚本已去掉 tsc，直接 vite build）
npx tsc --noEmit     # TypeScript 类型检查（metadata.ts 有 2 个预存错误可忽略）
```

## 版本历史

| 版本 | 日期 | 主要功能 |
|------|------|----------|
| v0.1.0 | 2026-03-31 | MVP：项目脚手架、数据模型、SQLite、平台适配、文件扫描、软链接引擎、前端基础设施 |
| v0.2.0 | 2026-04-01 | OpenCode 支持、PlatformIcon、资源详情页、项目持久化 |
| v0.2.1 | 2026-04-02 | 配置自动合并、安装状态改文件系统检测、Rules 路径修复、展开状态持久化、滚动恢复 |
| v0.2.2 | 2026-04-02 | 导入分类感知、批量导入、刷新动画 |
| v0.3.0 | 2026-04-02 | 项目管理（description、手风琴、project scope 安装、已安装排序、懒加载） |
| v0.4.0 | 2026-04-03 | 平台管理页（PlatformPage、user scope 安装、平台分类过滤） |
| v0.5.0 | 2026-04-09 | Config Profile 管理（Claude Code settings.json 多 profile 切换） |
| v0.5.1 | 2026-04-09 | OpenCode 配置管理（opencode.json + oh-my-openagent.json profile） |
| v0.6.0 | 2026-04-11 | Toast 通知、资源内容编辑、全局 Rule (SONG.md)、Settings 路径修复 |
| v0.7.0 | 2026-04-14 | Git 仓库管理（clone/local/pull/branch/delete）+ 本地仓库支持 |
| v0.8.0 | 2026-04-14 | Skills.sh 集成（GitHub Trees API + raw URL 下载） |
| v0.9.0 | 2026-04-15 | 系统托盘（托盘图标、Profile 快捷切换、minimize-to-tray、前端同步） |
| v0.10.0 | 2026-04-20 | 资源删除（自动卸载软链接、子文件独立删除、空目录清理）、导入覆盖（逐个确认跳过/覆盖、汇总统计） |

## 文档索引

| 文件 | 说明 |
|------|------|
| `PRD.md` | 产品需求文档（完整版，含竞品分析和路线图） |
| `requirements.md` | 原始需求描述 |
| `docs/superpowers/specs/` | 各版本设计 spec（见目录内日期前缀文件） |
| `docs/superpowers/plans/` | 各版本实现计划（见目录内日期前缀文件） |

## 踩坑记录与修复原则

### 修复原则（必须遵守）

1. **Bug 修复前先验证运行时状态**：查磁盘文件（`cat`/`ls -la`）、查数据库（`sqlite3 "~/Library/Application Support/com.s-switch.app/s-switch.db"`）、看 Tauri dev console 日志。不要只看代码推理。
2. **不要猜测 bug 原因**：如果不确定问题在哪，加 `console.log`/`println!` 或直接查数据来定位，不要基于"可能是"来写修复代码。
3. **Source of truth 选择**：文件系统操作（软链接）的状态应该通过文件系统检测，不要用数据库做中间层。数据库适合存业务数据（项目列表），不适合做"缓存文件系统状态"。
4. **一次修不好就停下来查数据**：如果用户报告同一个问题第二次，说明之前的修复是无效的。此时必须停止猜测，直接查运行时数据。
5. **参考现有实现**：项目里有 cc-switch 作为参考实现，应该第一时间看它怎么做（图标样式、toggle 逻辑），而不是自己从头写。
6. **React hooks 规则**：所有 hooks 调用必须在组件顶层、条件返回（early return）之前。v0.5.0 曾因 `useAppStore` 放在 guard clause 之后导致整个应用白屏崩溃。
7. **配置 profile 的 live 同步**：`init_profiles` 必须在每次进入 Config Tab 时将 live 文件同步到 active profile，否则会显示 stale 数据。
8. **配置文件可能含无效 JSON**：前端 `parseContent` 的 catch 分支不能将 jsonText 设为 `{}`，必须保留原始文本让用户在 JSON editor 中修复。
9. **配置保存路径必须 canonical**：`save_config()` 始终写入 `~/.s-switch/config.json`，不能写到 `config.repo_path/config.json`。
10. **Last Sync 不是 commit time**：使用 `.s-switch-sync` 标记文件存储实际的 clone/pull 操作时间。
11. **Tauri dev 模式不使用 bundle 图标**：需要在 `lib.rs` 的 `setup()` 中用 `include_bytes!` + `set_icon()` 手动设置。
12. **删除项目不删除磁盘文件**：先卸载所有 project scope 软链接，再删除 SQLite 记录。
13. **本地仓库使用 JSON 持久化而非 SQLite**：`load_local_repos`/`save_local_repos` 读写 `local_repos.json`，与 clone 仓库的文件系统扫描保持一致。
14. **本地仓库源路径解析**：所有需要解析资源源路径的 command 都必须先检查 `load_local_repos` 判断 repo 类型，local 类型使用原始目录路径而非 `repos/{name}` 路径。
15. **Skills.sh 下载失败清理**：`download_single_skill_raw` 失败时必须清理已创建的空目录，避免 ghost 条目。`check_skills_exist` 检查 `SKILL.md` 是否存在，而非仅检查目录。
16. **系统托盘 minimize-to-tray 必须拦截 ExitRequested**：`window.hide()` 后 Tauri 认为没有可见窗口会触发 `RunEvent::ExitRequested` 退出应用。必须在 `.build().run(callback)` 回调中读取 `minimize_to_tray` 状态，若开启则调用 `api.prevent_exit()`。仅拦截 `CloseRequested` + `prevent_close()` + `hide()` 是不够的。
17. **Tauri 2 tray API 实际签名**：`TrayIconBuilder::with_id("main")` 只接受一个参数（ID 字符串），不是 `with_id(app, "main")`。左键点击弹出菜单用 `show_menu_on_left_click(true)`，不是 `menu_on_left_click(true)`（已废弃）。
18. **托盘菜单 ID 用 `:` 分隔**：profile 菜单项 ID 格式为 `profile:{platform_id}:{profile_name}`，用 `:` 而不是 `_`，因为 `platform_id` 本身含下划线（如 `claude_code`），用 `_` 拆分会解析错误。
19. **资源删除用 rel_path 定位**：`delete_resource` 使用 `rel_path`（如 `rules/my-dir/child.md`）定位源文件，而非 `category + name` 拼接。后者对子文件会丢失中间目录层级。`category + name` 仅用于 global rule 判断和 platform mapping 检查。
20. **导入覆盖不中断已有 symlink**：`import_from_local(overwrite=true)` 直接删除旧文件再复制新文件，已有 symlink 指向同一路径会自动恢复（symlink 按路径解析，不按 inode）。仅在复制中途失败时才会短暂断链。
