# S-Switch

AI Agent 资源管理器 — 通过软链接管理 skills、agents、rules、commands 到 Claude Code / OpenCode 等平台。

## 关键术语

四种资源类型（**category 值为单数，目录名为复数**）：
- **skills** (category: `"skill"`) — 目录型资源，每个 skill 是一个包含 `SKILL.md` 的目录
- **agents** (category: `"agent"`) — 文件型资源，每个 agent 是一个 `.md` 文件
- **rules** (category: `"rule"`) — 可以是文件（单个 `.md`）或目录（包含多个 `.md` 文件）。目录型 rule 在 UI 中可展开显示子文件，子文件也支持独立安装/卸载。特殊：`SONG.md` 为全局 rule（见下文）
- **commands** (category: `"command"`) — 文件型资源，每个 command 是一个 `.md` 文件（**注意：不是 common**）

Description 提取：所有 `.md` 文件通过 YAML frontmatter 中的 `description:` 字段提取描述（支持单行和 YAML 多行 `|`/`>` 语法）。目录型 rule 自身不显示 description，其子文件各自显示。

## 技术栈

- Tauri 2.x (Rust) + React 18 + TypeScript + Vite
- UI: TailwindCSS v4 + 原生组件（MVP 未使用 shadcn/ui）
- 数据：文件系统扫描 + SQLite 持久化（项目） + 文件系统实时检测（安装状态）
- 状态：Zustand (全局 UI + 展开状态 + Toast) + TanStack Query (数据获取)
- 对话框：tauri-plugin-dialog（文件/目录选择）
- SQLite：前端通过 `@tauri-apps/plugin-sql` 直接操作（仅用于项目管理，**不用于安装状态**）

## 架构

- **入口**: `src-tauri/src/lib.rs`（Tauri 2 使用 `lib.rs` + `main.rs`，不是单独 `main.rs`）
- **后端**: 单层架构，所有模块在 `src-tauri/src/` 下平铺，超过 ~500 行时按模块拆分
- **前端**: `src/` 下按 pages/components/hooks/stores/lib 组织
- **数据流**: Rust 后端处理文件系统操作（扫描、软链接创建/删除/检测），前端通过 plugin-sql 直接读写 SQLite（仅项目和仓库管理）。**安装状态通过 Rust command `check_resource_installed` 实时检测文件系统上的软链接是否存在，不依赖 SQLite**。`scan_category` 同时扫描本地目录、`repos/*/` 克隆仓库和 `local_repos.json` 注册的本地仓库。

### 后端文件 (`src-tauri/src/`)

| 文件 | 职责 |
|------|------|
| `lib.rs` | Tauri 入口，加载配置，注册插件和所有 commands，`setup()` 设置窗口图标（`include_bytes!` + `set_icon`） |
| `main.rs` | 调用 `lib.rs` 的 `run()` |
| `commands.rs` | 所有 `#[tauri::command]` 函数（36 个：15 个资源管理 + 2 个项目管理 + 7 个配置 profile + 9 个 Git 仓库 + 3 个 skills.sh），使用 `AppState` 管理共享配置。内部维护 `LocalRepoEntry` 结构和 `load_local_repos`/`save_local_repos` 辅助函数（JSON 持久化本地仓库到 `local_repos.json`），`scan_repos_for_category` 辅助函数同时扫描 clone 和 local repos |
| `scanner.rs` | 文件系统扫描（懒加载 + 刷新），description 提取（含 YAML 多行 `|`/`>` 支持），同时扫描本地目录、`repos/*/` 克隆仓库和 `local_repos.json` 注册的本地仓库资源 |
| `symlink.rs` | 跨平台软链接创建/删除/验证，冲突检测，目录清理（`clean_dir_for_symlink`） |
| `platform.rs` | 配置加载/保存/合并，平台检测，路径解析（`resolve_target_path`、`resolve_global_rule_target`、`is_global_rule`、`sub_path_from_rel`、`expand_tilde`） |
| `config_profile.rs` | Config profile 文件读写、meta 管理、profile 切换（apply）逻辑。`live_config_path()` 支持 claude_code/opencode/opencode_oh_my 三种 config_type |
| `git.rs` | Git 操作模块（`git2` crate）：clone（含进度回调）、pull、branch switch、working tree status、last_sync 标记文件（`.s-switch-sync`）读写、`build_repo`（clone 仓库）和 `build_local_repo`（本地仓库，可选 `.git` 检测）模型构建 |
| `github.rs` | GitHub API 交互模块：`parse_skill_source`（输入解析）、`fetch_repo_skills`（扫描仓库 skills 列表）、`download_skills_from_repo`（下载 skill 目录到本地），使用 `reqwest` + `base64` |
| `db.rs` | SQLite 迁移定义（5 张表 + migration v5，含 repos 表 + `repo_type` 列） |
| `models.rs` | 数据结构：Resource, Installation, Project, Repo, RepoInstallation, AppConfig, PlatformConfig, GlobalRuleMapping, InstallStatus, ProjectRef, ConfigProfile, ConfigMeta, SkillEntry, DownloadResult 等 |
| `error.rs` | 统一错误类型 AppError |

### 前端文件 (`src/`)

| 文件/目录 | 职责 |
|-----------|------|
| `App.tsx` | 路由定义 + `ScrollRestorer` 组件（保存/恢复各页面滚动位置）+ `Toast` 渲染 |
| `pages/ResourcesPage.tsx` | 资源列表页（按分类过滤，懒加载，刷新+Toast反馈，导入入口，全局 rule 排顶部） |
| `pages/ResourceDetailPage.tsx` | 资源详情页（安装管理 + 可编辑资源内容，全局 rule 隐藏项目级别、显示 Global 标志） |
| `pages/ProjectPage.tsx` | 项目详情页（信息卡 + 可编辑 description + 四分类资源手风琴 + project scope 安装/卸载 + 删除项目，排除全局 rule） |
| `pages/PlatformPage.tsx` | 平台管理页（信息卡 + Resources/Config 双 Tab，Resources tab: 资源手风琴 + user scope 安装/卸载 + 全局 rule 排顶部+Global 标志；Config tab: 多 profile 配置管理） |
| `pages/SettingsPage.tsx` | 设置页（仓库路径，平台列表） |
| `pages/RepoPage.tsx` | 仓库详情页（信息卡 + 四分类资源手风琴（纯展示，无安装按钮）+ pull/delete/switch branch 操作 + clone 进度条，根据 `repo_type` 适配 UI：local 类型隐藏 Pull/Branch Switcher/Last Sync，Delete 改为 Remove） |
| `components/layout/Sidebar.tsx` | 侧边栏（分类导航 + 智能体/平台列表 + Git Repos 列表 + 项目列表 + 设置，各区域均有蓝色高亮选中态） |
| `components/layout/Header.tsx` | 页面头部（标题 + 带旋转动画的 SVG 刷新按钮 + 操作按钮插槽） |
| `components/layout/Toast.tsx` | Toast 通知组件（固定右下角，3s 自动消失，slide-up 动画，成功绿色/失败红色） |
| `components/resource/ResourceCard.tsx` | 资源卡片（点击跳转详情页，目录型 rule 可展开子文件，展开状态存 Zustand，全局 rule 显示 Global 标志，仓库资源显示来源标签如 `[superpowers]`） |
| `components/resource/ResourceList.tsx` | 资源列表（loading/empty 状态） |
| `components/resource/ImportDialog.tsx` | 导入对话框（支持 `defaultCategory` 锁定分类、按资源类型区分文件/目录浏览、支持多选、批量导入、部分失败提示） |
| `components/resource/SkillAddDialog.tsx` | 从 skills.sh 添加 skill 对话框（三阶段：输入源 → 选择 skills → 下载进度，支持 owner/repo 和 skills.sh URL 输入格式） |
| `components/resource/PlatformIcon.tsx` | 平台图标按钮（使用 `src/icons/extracted/` 下的实际 SVG，cc-switch 风格：安装=原色+平台色背景，未安装=opacity-30+grayscale） |
| `components/project/ProjectAddDialog.tsx` | 添加项目对话框（通过 SQLite 持久化） |
| `components/project/ProjectResourceCard.tsx` | 项目资源卡片（ResourceCard 风格 + PlatformIcon 安装控制） |
| `components/project/ProjectDeleteDialog.tsx` | 删除项目确认对话框（列出将卸载的 project scope 软链接，不删除磁盘文件） |
| `components/repo/RepoAddDialog.tsx` | 添加仓库对话框（统一输入框支持 Git URL 和本地路径 + Browse 按钮 + 名称自动解析，自动判断 clone/register + 进度条） |
| `components/repo/RepoDeleteDialog.tsx` | 删除/移除仓库确认对话框（列出将卸载的软链接，根据 `repo_type` 适配文案：local 显示 "Remove Reference"、不提及删除目录） |
| `components/repo/RepoPullDialog.tsx` | 拉取冲突提示对话框 |
| `components/config/ConfigPanel.tsx` | Config Tab 主组件，根据 platformId 分发：Claude Code 直接渲染 ConfigEditor；OpenCode 渲染 sub-tab + OpenCodeConfigEditor/OhMyOpenCodeEditor。保存 profile 时显示 Toast 反馈 |
| `components/config/OpenCodeConfigEditor.tsx` | OpenCode opencode.json 编辑器（model 表单 + 动态 Provider 卡片 + JSON） |
| `components/config/OhMyOpenCodeEditor.tsx` | oh-my-openagent.json 编辑器（动态 Agents/Categories + JSON） |
| `components/config/ProfileList.tsx` | Profile 列表组件（选择、新建） |
| `components/config/ConfigEditor.tsx` | 配置编辑器（header + ModelForm + ApiForm + JSON editor + save） |
| `components/config/ModelForm.tsx` | 模型配置表单（6 个字段） |
| `components/config/ApiForm.tsx` | API 配置表单（key 选择器 + 值 + base URL） |
| `hooks/useResources.ts` | TanStack Query hooks，懒加载 + 刷新 |
| `hooks/useInstallations.ts` | `useResourceInstallStatus`（文件系统检测）、`useInstallResource`/`useUninstallResource` mutations |
| `hooks/useProjects.ts` | 项目 CRUD hooks（SQLite 持久化）+ `useDeleteProject`（卸载所有 project scope 软链接 + 删除 DB 记录）+ `useGetProjectInstallations` |
| `hooks/useConfigProfiles.ts` | TanStack Query hooks（init, list, get, save, delete, apply） |
| `hooks/useRepos.ts` | TanStack Query hooks（list, get repos + clone/registerLocalRepo/pull/delete/switch_branch mutations） |
| `stores/appStore.ts` | Zustand 全局状态（选中平台、侧边栏折叠、资源卡片展开状态 `expandedResources`、项目手风琴 `projectExpandedCategories`、平台手风琴 `platformExpandedCategories`、仓库手风琴 `repoExpandedCategories`、平台 Tab 状态 `platformActiveTab`、OpenCode Config sub-tab 状态 `opencodeConfigSubTab`、Toast 通知状态） |
| `lib/types.ts` | TypeScript 类型定义（Resource, Repo, RepoInstallation, CloneProgress, InstallStatus, ProjectRef, Category, ConfigProfile, ConfigMeta, PlatformConfig, GlobalRuleMapping, SkillEntry, DownloadResult 等） |
| `lib/tauri.ts` | Tauri invoke 封装（typed API wrappers，含 `checkResourceInstalled`、`saveResourceContent`、config profile 系列、repo 系列（含 `registerLocalRepo`）、project 系列、skills.sh 系列（`fetchRepoSkills`、`downloadSkills`、`checkSkillsExist`），多个函数新增 `repoName` 参数） |
| `lib/db.ts` | 前端 SQLite helper（singleton Database，仅项目的 typed query wrappers） |
| `styles/globals.css` | 全局样式（Tailwind 导入 + `animate-slide-up` 动画） |
| `icons/extracted/` | 平台 SVG 图标集（claude.svg, opencode-logo-light.svg 等） |

## 资源仓库

- 默认路径: `~/.s-switch/`
- 目录结构: `skills/`, `agents/`, `rules/`, `commands/`, `repos/`（Git 仓库克隆目录 + `local_repos.json` 本地仓库清单）, `configs/`（配置 profile 存储）
- 配置文件: `~/.s-switch/config.json`（启动时自动与 `default_config()` 合并，修正过期路径和补充缺失 mappings/global_rule）
- 数据库: SQLite `s-switch.db`（通过 tauri-plugin-sql 管理，存在 `~/Library/Application Support/com.s-switch.app/`）
- **配置保存始终写入 `~/.s-switch/config.json`**（canonical 路径），即使 `repo_path` 被修改也不会丢失

## SQLite 用途

SQLite **仅用于项目和仓库管理**，不用于安装状态跟踪：
- **projects** — 注册的项目（id, name, path UNIQUE, pinned, created_at）
- **repos** — Git 仓库（id = repo_name UNIQUE, url, branch, local_path, last_sync, created_at, repo_type DEFAULT 'clone'）。**注意：clone 类型仓库的元数据通过文件系统扫描 `repos/` 目录获得（非 SQLite），local 类型仓库通过 `local_repos.json` 持久化**
- **resources / installations / scan_state** — 表存在但**不再使用**（安装状态改为文件系统实时检测）

## 安装/卸载核心流程

### 安装状态检测（source of truth = 文件系统）

```
前端 useResourceInstallStatus()
  → Rust check_resource_installed(name, rel_path, category, projects)
    → 对每个平台:
        is_global = is_global_rule(platform, category, name)
        如果 !is_global 且平台无该 category mapping → 跳过
        user scope:
          target = is_global ? resolve_global_rule_target(...) : resolve_target_path(...)
          installed = symlink::check_target(target, source) == AlreadyLinked
        project scope（仅非全局 rule）:
          target = resolve_target_path(...)
          installed = symlink::check_target(target, source) == AlreadyLinked
    → 返回 Vec<InstallStatus>
```

### 安装

```
前端 useInstallResource.mutateAsync(params)
  → Rust install_resource(name, rel_path, is_dir, category, platform_id, scope)
    → is_global = is_global_rule(...)
    → 如果 is_global && scope != "user" → 报错（全局 rule 仅支持 user scope）
    → target = is_global ? resolve_global_rule_target(...) : resolve_target_path(...)
    → check_target:
        Clear → create_link(source, target)
        AlreadyLinked → 返回已有记录
        RegularExists + is_dir → clean_dir_for_symlink(target) → create_link
        RegularExists + !is_dir → 报错冲突
  → onSettled: invalidateQueries(["install-status"]) → 自动重新检测
```

### 卸载

```
前端 useUninstallResource.mutateAsync({ symlinkPath })
  → Rust uninstall_resource(symlink_path)
    → symlink::remove_link(path)  // fs::remove_file 对文件和目录软链接都有效
  → onSettled: invalidateQueries(["install-status"]) → 自动重新检测
```

### Rules 特殊处理

- **目录 rule 安装**：如果目标已存在为普通目录（含其他软链接），先调用 `clean_dir_for_symlink` 清理目录内所有软链接后删除空目录，再创建目录软链接
- **子文件 rule 安装**：通过 `sub_path_from_rel` 保留父目录路径，如 `"rules/common/security.md"` → target `~/.claude/rules/common/security.md`
- **详情页查找**：`ResourceDetailPage` 同时搜索顶层 resources 和 `children` 数组，确保子文件也能打开详情页

### 全局 Rule（Global Rule）

通过 `PlatformConfig.global_rule` 配置，支持将一个特殊的 rule 文件安装到平台根配置目录（而非 `rules/` 子目录），且目标文件名按平台不同。

| 源文件 | Claude Code 目标 | OpenCode 目标 |
|--------|-----------------|---------------|
| `SONG.md` | `~/.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` |

**配置格式**（在 `config.json` 的 platform 中）：
```json
"global_rule": { "source": "SONG.md", "target": "CLAUDE.md" }
```

**工作原理**：
- `is_global_rule()` 检测资源是否为全局 rule（category == "rule" && name == global_rule.source）
- 全局 rule 使用 `resolve_global_rule_target()` 解析目标路径（`base_dir/target`），而非标准的 `base_dir/rules/sub_path`
- **仅支持 user scope**：后端 `install_resource` 拒绝 project scope，`check_resource_installed` 不为全局 rule 生成 project scope 状态
- 前端各页面对全局 rule 的处理：
  - **ResourceDetailPage**：显示所有平台图标，隐藏项目级别安装区域，显示 amber "Global" 标志
  - **ResourcesPage**：全局 rule 排在 rules 列表顶部，显示 "Global" 标志
  - **PlatformPage**：全局 rule 排在 rules 分类顶部，显示 "Global" 标志；若平台无 `rule` mapping 则仅显示全局 rule
  - **ProjectPage**：不显示全局 rule（仅 user scope，不适用于项目级别安装）

### 资源内容编辑

`ResourceDetailPage` 支持在线编辑资源文件内容：
- **Skills**：显示并编辑 `SKILL.md` 文件内容，保存路径为 `{rel_path}/SKILL.md`
- **Agents / Commands / 文件型 Rules**：显示并编辑 `.md` 文件内容
- **目录型 Rules**：不显示内容编辑区域
- 后端 `save_resource_content` command 将内容写回磁盘
- 编辑器：深色主题 monospace textarea，"Unsaved changes" 提示 + Save 按钮 + Toast 反馈

## Toast 通知系统

全局 Toast 通知，用于操作反馈：
- **状态管理**：Zustand store（`toast`、`showToast`、`clearToast`），3s 自动消失
- **组件**：`Toast.tsx` 固定在右下角，slide-up 动画，成功=绿色、失败=红色+原因
- **渲染位置**：`App.tsx` 中 `<Toast />` 组件
- **使用场景**：
  - Config profile 保存（成功/失败+原因）
  - 资源刷新（成功/失败+原因）
  - 资源内容保存（成功/失败+原因）

## 配置 Profile 管理（v0.5.0 + v0.5.1）

管理平台配置文件的多 profile 切换。**不是软链接，而是直接覆盖源文件**。

### 支持的配置文件

| config_type (后端参数) | 配置文件 | live 路径 | 所属平台 |
|---|---|---|---|
| `claude_code` | `settings.json` | `~/.claude/settings.json` | Claude Code |
| `opencode` | `opencode.json` | `~/.config/opencode/opencode.json` | OpenCode |
| `opencode_oh_my` | `oh-my-openagent.json` | `~/.config/opencode/oh-my-openagent.json` | OpenCode (oh-my-openagent 插件) |

`opencode_oh_my` 是虚拟 config_type，不是真正的 platform。`live_config_path()` 对其特殊处理，使用 `opencode` 平台的 `user_config_dir`。

### 存储结构

```
~/.s-switch/configs/
  claude_code/                  # settings.json profiles
    meta.json                   # { "active_profile": "default", "config_file": "settings.json", "config_path": "~/.claude/settings.json" }
    default.json                # profile 文件 = 完整的 settings.json 内容
    minimal.json
  opencode/                     # opencode.json profiles
    meta.json
    default.json
  opencode_oh_my/               # oh-my-openagent.json profiles
    meta.json
    default.json
```

### 核心流程

**Init（进入 Config Tab 时 `init_config_profiles`）**：
1. 创建 `~/.s-switch/configs/{config_type}/` 目录
2. 如 `meta.json` 不存在：检测 live 文件，存在则复制为 `default.json`，不存在则创建空 `{}`，写入 `meta.json`
3. 如 `meta.json` 已存在：**同步 live 文件到 active profile**（将 live 文件当前内容覆盖写入 active profile 文件，确保外部修改被反映）

**切换 profile**（`apply_config_profile`）：
1. 读取当前 live 文件 → 自动保存到当前活跃 profile 文件（防丢失外部修改）
2. 读取目标 profile 文件 → 覆盖写入 live 文件
3. 更新 `meta.json` 的 `active_profile`

**保存 profile**（`save_config_profile`）：
1. 验证 JSON 格式 → 写入 profile 文件
2. 如果是活跃 profile，同时写入 live 文件

### UI 设计

**ConfigPanel 根据 platformId 分发**：
- `claude_code` → 直接渲染 ProfileList + ConfigEditor（无 sub-tab）
- `opencode` → 渲染 sub-tab bar（"OpenCode Config" / "oh-my-openagent"），各自独立的 ProfileList + 编辑器

**Claude Code ConfigEditor**（`ConfigEditor.tsx`）：
- Model Settings 表单：6 个 `env.ANTHROPIC_*` 字段
- API Settings 表单：AUTH_TOKEN/API_KEY 选择 + 密码输入 + Base URL
- settings.json 编辑器，Form ↔ JSON 双向同步

**OpenCode ConfigEditor**（`OpenCodeConfigEditor.tsx`）：
- Model Settings 表单：`model` + `small_model`
- Providers 区域：动态 provider 卡片（可折叠），每个含：
  - Connection：name / npm / baseURL / apiKey（show/hide）
  - Models 列表：每个 model 可编辑 ID / Name / Context limit / Output limit
  - Provider ID 和 Model ID 可编辑（onBlur 触发 rename = 删旧 key + 建新 key）
  - 支持增删 Provider 和 Model
- opencode.json 编辑器，Form ↔ JSON 双向同步，非表单字段（plugin, mcp, permission 等）保持不变

**oh-my-openagent Editor**（`OhMyOpenCodeEditor.tsx`）：
- Agents 区域：动态行列表，每行 = Agent Name (editable) + Model (editable) + Remove
- Categories 区域：同上
- Agent/Category name 可增删改（name 是 JSON object key）
- oh-my-openagent.json 编辑器，Form ↔ JSON 双向同步，`$schema` 等字段保持不变

**JSON 无效处理**：当 profile 内容是无效 JSON 时，JSON editor 显示原始内容 + "Invalid JSON" 错误提示，表单为空，用户可在编辑器中修复语法错误后保存。

### 当前范围

支持 Claude Code（`settings.json`）和 OpenCode（`opencode.json` + `oh-my-openagent.json`）。平台配置文件路径在 `config_profile.rs` 的 `live_config_path()` 中硬编码。

## UX 细节

- **导入行为**：
  - Skills → 仅浏览目录；Agents/Commands → 仅浏览文件；Rules → 同时提供"Browse Files"和"Browse Directories"两个按钮
  - ALL 页面 Import 显示分类选择器；特定分类页面 Import 自动锁定当前分类（通过 `defaultCategory` prop）
  - 支持一次选择多个文件/目录（`open({ multiple: true })`），选中后以列表展示，可逐个移除
  - 批量导入逐个调用 `import_from_local`，部分失败时显示错误详情，成功部分仍触发刷新
- **刷新动画 + 反馈**：`Header` 中使用内联 SVG 刷新图标，刷新时添加 Tailwind `animate-spin` 旋转动画，完成后显示 Toast 成功/失败通知
- **滚动位置恢复**：`App.tsx` 中的 `ScrollRestorer` 组件通过 scroll 事件实时记录位置，路由变化时用 MutationObserver + rAF + 300ms timeout 等待异步内容渲染后恢复
- **展开状态持久化**：目录型 rule 的展开/折叠状态存在 Zustand store（`expandedResources: Set<string>`），导航离开再返回后不丢失
- **配置自动合并**：`load_config()` 加载 `config.json` 后与 `default_config()` 合并，自动修正过期路径（如 `~/.opencode` → `~/.config/opencode`）、删除废弃 mapping（`common`）、补充新增 mapping（`command`、`skill`、`rule`）、补充缺失的 `global_rule`
- **全局 rule 标志**：全局 rule 资源在所有卡片和详情页标题旁显示 amber "Global" 标志

## 平台映射

通过 `config.json` 中的 `platforms` 配置定义各平台的目录结构。平台可扩展。

| 平台 | 用户配置目录 | 项目配置目录 | 支持的资源类型 | global_rule |
|------|-------------|-------------|--------------|-------------|
| Claude Code | `~/.claude` | `.claude` | skills, agents, rules, commands | SONG.md → CLAUDE.md |
| OpenCode | `~/.config/opencode` | `.opencode` | skills, agents, rules, commands | SONG.md → AGENTS.md |

软链接安装支持两种作用域：
- **user** — 安装到 `~/.claude/skills/` 等，所有项目可用
- **project** — 安装到 `<project>/.claude/skills/` 等，仅该项目可用（**全局 rule 不支持 project scope**）

## 路由

| 路径 | 页面 |
|------|------|
| `/` | 重定向到 `/resources/all` |
| `/resources/:category` | 资源列表页 |
| `/resources/detail/:category/:name` | 资源详情页（安装管理 + 可编辑内容，支持顶层资源和目录 rule 子文件） |
| `/platforms/:platformId` | 平台管理页（如 `/platforms/claude_code`） |
| `/projects/:id` | 项目详情页 |
| `/repos/:repoId` | 仓库详情页 |
| `/settings` | 设置页 |

## 开发命令

```bash
npm run tauri dev    # 启动开发服务器（Tauri 窗口）
cargo build --manifest-path src-tauri/Cargo.toml  # 只编译 Rust
npx vite build       # 只编译前端
npx tsc --noEmit     # TypeScript 类型检查（metadata.ts 有 2 个预存错误可忽略）

# 图标生成（修改 app-icon.svg 后）
npx sharp-cli -i src-tauri/icons/app-icon.svg -o src-tauri/icons/icon.png -- resize 1024 1024
npx tauri icon src-tauri/icons/icon.png
```

## 应用图标

- **源文件**：`src-tauri/icons/app-icon.svg`（SVG 矢量图标，卡通风格，融合 Claude Code 星形光芒 + S 字母，Google 四色配色）
- **生成**：通过 `sharp-cli` 转 PNG + `tauri icon` 生成所有尺寸（icns/ico/各分辨率 PNG）
- **Dev 模式图标**：`lib.rs` 的 `setup()` 中通过 `include_bytes!("../icons/128x128.png")` + `set_icon()` 设置窗口图标（dev 模式不使用 bundle 中的 icns）

## 当前开发进度

### MVP v0.1.0 — 已完成 (2026-03-31)

13 个 Task 全部实现，核心功能可用：项目脚手架、数据模型、SQLite 迁移、平台适配器、文件系统扫描、软链接引擎、Tauri Commands、前端基础设施（Tailwind v4 + Router + TanStack Query + Zustand）、侧边栏 + 资源列表、安装/导入对话框、设置页、项目管理。

### MVP 后续优化 — 已完成 (2026-03-31)

common → commands 重命名、Description 显示、Rules 文件/目录支持、移除 rel_path 显示。

### v0.2 增强体验 — 已完成 (2026-04-01)

OpenCode 路径修正、OpenCode 资源扩展、SQLite migration v2、前端 DB helper、项目持久化、安装记录持久化、PlatformIcon 组件、资源详情页、ResourceCard 跳转、移除 InstallDialog。

### v0.2.1 Bug 修复 — 已完成 (2026-04-02)

| 修复 | 说明 |
|------|------|
| 配置自动合并 | `load_config()` 合并默认配置，修正 OpenCode 路径、补充缺失 mappings、删除废弃 `common` |
| 安装状态改为文件系统检测 | 抛弃 SQLite 检测（`dbInsertInstallation` 从未成功写入），新增 Rust `check_resource_installed` 命令实时检测软链接 |
| 平台图标换为实际 SVG | 从 `src/icons/extracted/` 导入 claude.svg / opencode-logo-light.svg，cc-switch 风格高亮/置灰 |
| Rules 路径解析修复 | `resolve_target_path` 改用 `sub_path_from_rel(rel_path)` 替代 `resource_name`，修复子文件路径丢失父目录问题 |
| Rules 目录冲突处理 | 安装目录 rule 时如目标已存在为普通目录，先 `clean_dir_for_symlink` 清理再安装 |
| Rules 子文件详情页 | `ResourceDetailPage` 查找资源时同时搜索 `children` 数组 |
| 展开状态持久化 | `ResourceCard` 展开状态从 `useState` 改为 Zustand store |
| 滚动位置恢复 | `ScrollRestorer` 组件通过 scroll 事件 + MutationObserver 保存/恢复各页面滚动位置 |

### v0.2.2 导入增强 & 刷新动画 — 已完成 (2026-04-02)

| 功能 | 说明 |
|------|------|
| 导入分类感知 | ALL 页面显示分类选择器；特定分类页面自动锁定当前分类（`defaultCategory` prop） |
| 导入类型区分 | Skills 仅浏览目录、Agents/Commands 仅浏览文件、Rules 提供文件+目录两个浏览按钮 |
| 批量导入 | `open({ multiple: true })` 支持一次选多个，选中列表可逐个移除，逐个调用后端导入 |
| 部分失败处理 | 批量导入部分失败时显示失败详情，成功部分仍触发刷新 |
| 刷新动画 | Header 刷新按钮改用 SVG 图标 + Tailwind `animate-spin`，刷新时旋转提供视觉反馈 |

### v0.3.0 项目管理 — 已完成 (2026-04-02)

| 功能 | 说明 |
|------|------|
| Project Description | 项目增加 description 字段（SQLite migration v3），添加时可选填，项目页面支持编辑 |
| ProjectPage 重写 | 项目信息卡（Name/Path/Description/Registered）+ 四分类手风琴 |
| ProjectResourceCard | 新组件，ResourceCard 风格 + 右侧 PlatformIcon 安装/卸载按钮 |
| Project scope 安装 | 安装/卸载固定 project scope，操作 `<project>/.claude/skills/` 等目录 |
| 已安装排序 | 已安装资源排最前，组内按名称字母序 |
| 懒加载 install status | 折叠分类不查询 install status，展开时按需加载 |

### v0.4.0 平台管理（智能体管理）— 已完成 (2026-04-03)

| 功能 | 说明 |
|------|------|
| 侧边栏"Agents"分区 | Resources 和 Projects 之间新增智能体/平台导航区，从 config 动态读取平台列表 |
| PlatformPage | 平台信息卡（名称/图标/配置目录/支持资源类型）+ 资源手风琴 |
| User scope 安装/卸载 | 固定 `scope: "user"`，安装到 `~/.claude/skills/` 等用户级目录 |
| 平台分类过滤 | 仅展示平台支持的资源类型 |
| 已安装排序 + 懒加载 | 同 ProjectPage：已安装排前，折叠时不查询安装状态 |
| 单平台安装按钮 | 每个资源只显示当前平台的安装图标（非多平台图标） |
| Zustand 展开状态 | `platformExpandedCategories` 按 `platformId:category` 格式存储，各平台独立 |

### v0.5.0 配置文件管理 — 已完成 (2026-04-09)

| 功能 | 说明 |
|------|------|
| Config Tab | PlatformPage 新增 Resources / Config 双 Tab |
| Profile 管理 | 多配置 profile（新建、复制、删除、切换），文件存储在 `~/.s-switch/configs/{platform}/` |
| 首次检测 | 进入 Config Tab 时自动检测并导入现有 settings.json 为 default profile |
| Model/API 表单 | 6 个模型字段 + API Key（AUTH_TOKEN/API_KEY 可选）+ Base URL，自由文本输入 |
| JSON 编辑器 | 显示完整 settings.json，与表单双向同步 |
| Apply 自动保存 | 切换 profile 前自动将当前 live config 保存到当前活跃 profile |
| 本版范围 | 仅 Claude Code，OpenCode 后续扩展 |

### v0.5.1 OpenCode 配置管理 — 已完成 (2026-04-09)

| 功能 | 说明 |
|------|------|
| OpenCode Config Sub-tabs | Config Tab 内双 sub-tab：OpenCode Config / oh-my-openagent，各自独立 profile |
| opencode.json Profile 管理 | model/small_model 表单 + 动态 Provider 卡片（可折叠，含 name/npm/baseURL/apiKey + 可增删改 Models）+ JSON 编辑器 |
| oh-my-openagent.json Profile 管理 | 动态 Agents + Categories 列表（key 可增删改）+ JSON 编辑器 |
| 后端 config_type 扩展 | `opencode_oh_my` 虚拟 config_type，复用 opencode 平台的 user_config_dir |
| Form ↔ JSON 双向同步 | 两个编辑器均支持表单和 JSON 编辑器双向同步 |
| Init 同步 live config | `init_profiles` 每次都将 live 文件同步到 active profile，确保外部修改被反映 |
| 无效 JSON 处理 | profile 含无效 JSON 时，JSON editor 显示原始内容 + 错误提示，不静默显示空对象 |

### v0.6.0 体验完善 & 全局 Rule — 已完成 (2026-04-11)

| 功能 | 说明 |
|------|------|
| Settings 路径持久化修复 | `save_config()` 始终写入 canonical `~/.s-switch/config.json`，修复修改 repo_path 后重启丢失的问题 |
| Toast 通知系统 | 全局 Toast（Zustand + `Toast.tsx`），slide-up 动画，3s 自动消失，成功绿色/失败红色+原因 |
| Profile 保存反馈 | ConfigPanel save profile 后显示 Toast 成功/失败通知 |
| 资源刷新反馈 | ResourcesPage 刷新按钮完成后显示 Toast 成功/失败通知 |
| 资源详情页重设计 | 布局从 Frontmatter + 安装管理 改为 安装管理 + 可编辑资源内容 |
| 资源内容编辑 | 新增 `save_resource_content` 后端 command，详情页支持在线编辑并保存 `.md` 文件内容 |
| 全局 Rule (SONG.md) | `PlatformConfig.global_rule` 映射：SONG.md → CLAUDE.md (Claude Code) / AGENTS.md (OpenCode) |
| 全局 Rule 仅 user scope | 后端拒绝 project scope 安装，详情页隐藏项目级别区域，ProjectPage 排除全局 rule |
| 全局 Rule 排序置顶 | ResourcesPage / PlatformPage 全局 rule 排在 rules 列表最顶部 |
| 全局 Rule "Global" 标志 | ResourceCard / PlatformResourceCard / ResourceDetailPage 显示 amber "Global" badge |
| OpenCode 支持 rules | OpenCode 新增 `rule` mapping（`dir: "rules"`），支持普通 rules 安装/卸载 |

### v0.7.0 Git 仓库管理 — 已完成 (2026-04-14)

**设计文档**：`docs/superpowers/specs/2026-04-11-git-repo-management-design.md` ✅ 已完成
**实现计划**：`docs/superpowers/plans/2026-04-11-git-repo-management.md` ✅ 已完成（11 tasks，subagent-driven）

**功能概述**：
- 支持从 GitHub 克隆资源仓库到 `~/.s-switch/repos/{repo_name}/`
- **支持注册本地目录作为资源仓库（直接引用，不复制、不克隆）**
- 仓库资源与本地资源在现有页面统一展示（`scan_category` 同时扫描本地和 repos 目录）
- 标记资源来源（ResourceCard 显示仓库名标签如 `[superpowers]`）
- 支持仓库更新（pull）、分支切换、删除（自动卸载已安装的软链接）
- 克隆进度条（`git2::RemoteCallbacks` → Tauri event → 前端 `listen`）

**设计决策**：
| 决策项 | 结论 |
|--------|------|
| Repo ID | 使用 `repo_name`（非 UUID），全链路一致 |
| 存储路径 | clone: `~/.s-switch/repos/{repo_name}/`；local: 原始目录（不复制） |
| 目录结构 | 仓库必须包含 `skills/`、`agents/`、`rules/`、`commands/` 目录 |
| 元数据存储 | clone: 文件系统扫描 `repos/` 目录；local: `~/.s-switch/repos/local_repos.json` JSON 清单 |
| Repo 模型 | 新增 `repo_type` 字段（`"clone"` \| `"local"`），Rust `Repo` struct + TS `Repo` interface |
| 本地仓库 .git | 不强制要求。有 `.git` → 读取 branch/status；无 `.git` → branch 为空、status 隐藏 |
| 本地仓库 pull/branch | 不支持（后端拒绝，前端隐藏按钮） |
| 本地仓库删除 | 仅移除引用 + 卸载软链接，**不删除用户原始目录** |
| UI 入口 | RepoAddDialog 统一输入框 + Browse 按钮，自动判断 URL/路径 |
| 输入判断 | 路径开头（`/`、`~`、`./`）→ local；URL 开头（`http`、`git@`）→ clone |
| 资源标记 | Resource 模型新增 `repo_id` 字段 |
| 侧边栏 | 新增 Git Repos 独立区域（类似 Projects），统一显示 clone 和 local |
| 排序规则 | 全局 rule → 其余按名称字母序（不区分来源） |
| 拉取更新 | 显示本地修改状态，冲突时提示是否放弃本地修改 |
| 安装方式 | 与本地资源一致，多平台图标支持 user/project scope |
| Last Sync | 从 `.s-switch-sync` 标记文件读取（clone/pull 时写入当前时间），非 HEAD commit time |

**新增文件**（7 个）：
- `src-tauri/src/git.rs` — Git 操作模块（clone/pull/branch/status/build_repo/build_local_repo，使用 `git2` + `chrono`）
- `src/pages/RepoPage.tsx` — 仓库详情页（信息卡 + 四分类资源手风琴（纯展示）+ pull/delete/switch branch，repo_type 感知）
- `src/components/repo/RepoAddDialog.tsx` — 添加仓库对话框（统一输入框 + Browse 按钮，自动判断 clone/register）
- `src/components/repo/RepoDeleteDialog.tsx` — 删除/移除确认对话框（列出将卸载的软链接，repo_type 感知文案）
- `src/components/repo/RepoPullDialog.tsx` — 拉取冲突对话框
- `src/components/project/ProjectDeleteDialog.tsx` — 删除项目确认对话框（卸载 project scope 软链接）
- `src/hooks/useRepos.ts` — 仓库相关 TanStack Query hooks（CRUD + clone/registerLocalRepo/pull/delete/switch_branch）

**修改文件**（16+ 个）：
- 后端：`commands.rs`（+9 个 repo commands + 2 个 project commands + `LocalRepoEntry`/`load_local_repos`/`save_local_repos`/`scan_repos_for_category` 辅助函数 + 6 处源路径解析支持 local repo）、`scanner.rs`（同时扫描 repos + local repos + YAML 多行 description）、`models.rs`（Repo 新增 `repo_type` 字段 + `default_repo_type` + RepoInstallation）、`db.rs`（migration v4 + v5）、`error.rs`（Git variant）、`lib.rs`（注册 commands + clone-progress event + 窗口图标设置）、`platform.rs`（install 路径解析支持 repo）、`Cargo.toml`（`git2` + `chrono` + `image-png` feature）
- 前端：`App.tsx`（`/repos/:repoId` 路由）、`Sidebar.tsx`（Git Repos 区域 + 各区域蓝色高亮）、`ResourceCard.tsx`（来源标签）、`ResourceDetailPage.tsx`（传递 repoName）、`ProjectPage.tsx`（删除按钮）、`types.ts`（Repo 含 `repo_type` + RepoInstallation/CloneProgress 类型）、`tauri.ts`（repo API 含 `registerLocalRepo` + project API + repoName 参数）、`appStore.ts`（repoExpandedCategories）、`useInstallations.ts`（传递 repoName）、`useProjects.ts`（delete + getProjectInstallations）

### v0.8.0 Skills.sh Integration — 已完成 (2026-04-14)

**设计文档**：`docs/superpowers/specs/2026-04-14-skills-sh-integration-design.md`
**实现计划**：`docs/superpowers/plans/2026-04-14-skills-sh-integration.md`

| 功能 | 说明 |
|------|------|
| skills.sh 支持 | 从 GitHub 仓库获取 skills 到 ~/.s-switch/skills/，通过 GitHub Contents API（`reqwest` + `base64`） |
| SkillAddDialog | 三步交互：输入源（owner/repo 或 skills.sh URL）→ 选择 skills（多选+已存在检测）→ 下载进度 |
| 输入格式 | 支持 `owner/repo`（GitHub 简写）、`https://skills.sh/owner/repo/skill`（skills.sh URL）、`https://github.com/owner/repo` |
| 错误处理 | 仓库 404、无 skills 目录、API 速率限制、网络错误、部分下载失败 |
| 与现有集成 | 下载到 ~/.s-switch/skills/ 后自动被 scanner 识别，复用现有安装/卸载流程，无需修改 SQLite |

**新增文件**（2 个）：
- `src-tauri/src/github.rs` — GitHub API 交互模块
- `src/components/resource/SkillAddDialog.tsx` — skills.sh 添加对话框

**修改文件**（6 个）：
- 后端：`Cargo.toml`（`reqwest` + `base64`）、`error.rs`（`GitHub` variant）、`models.rs`（`SkillEntry` + `DownloadResult`）、`commands.rs`（+3 个 skills.sh commands）、`lib.rs`（注册 commands + mod）
- 前端：`types.ts`（新类型）、`tauri.ts`（新 API wrappers）、`ResourcesPage.tsx`（"+ skills.sh" 按钮）

### 待实现功能（路线图）

**v0.6.x — 体验完善**
- ~~OpenCode 配置 profile 支持~~ ✅ 已在 v0.5.1 实现
- ~~OpenCode 支持 rules~~ ✅ 已在 v0.6.0 实现
- ~~全局 Rule (SONG.md)~~ ✅ 已在 v0.6.0 实现
- ~~资源内容编辑~~ ✅ 已在 v0.6.0 实现
- ~~操作反馈 (Toast)~~ ✅ 已在 v0.6.0 实现
- 项目置顶
- 拖拽导入
- 暗色模式

**v0.7+ — 多平台 & MCP**
- ~~**Git 仓库管理**~~ ✅ 已在 v0.7.0 实现（含本地仓库支持）
- Codex CLI / Gemini CLI 平台支持
- ~~智能体管理~~ ✅ 已在 v0.4.0 实现
- ~~配置文件管理~~ ✅ 已在 v0.5.0 实现（Claude Code）
- MCP Server 管理
- 系统托盘、国际化

**v1.0 — 完整版本**
- 资源市场、版本管理、云同步、CLI 工具

## 参考项目

- **cc-switch**（`/Users/user/Downloads/workspace/usong/cc-switch`）— 类似功能的参考实现，可参考其图标样式、toggle 交互、平台配置

## 文档

| 文件 | 说明 |
|------|------|
| `PRD.md` | 产品需求文档（完整版，含竞品分析和路线图） |
| `requirements.md` | 原始需求描述 |
| `docs/superpowers/specs/2026-03-31-s-switch-design.md` | MVP 架构设计 spec |
| `docs/superpowers/specs/2026-04-01-s-switch-v0.2-design.md` | v0.2 设计 spec |
| `docs/superpowers/specs/2026-04-03-platform-management-design.md` | v0.4.0 平台管理设计 spec |
| `docs/superpowers/plans/2026-03-31-s-switch-mvp.md` | MVP 实现计划 |
| `docs/superpowers/plans/2026-04-01-s-switch-v0.2.md` | v0.2 实现计划 |
| `docs/superpowers/plans/2026-04-03-platform-management.md` | v0.4.0 平台管理实现计划 |
| `docs/superpowers/specs/2026-04-09-config-profile-management-design.md` | v0.5.0 配置 profile 管理设计 spec |
| `docs/superpowers/plans/2026-04-09-config-profile-management.md` | v0.5.0 配置 profile 管理实现计划 |
| `docs/superpowers/specs/2026-04-09-opencode-config-management-design.md` | v0.5.1 OpenCode 配置管理设计 spec |
| `docs/superpowers/plans/2026-04-09-opencode-config-management.md` | v0.5.1 OpenCode 配置管理实现计划 |
| `docs/superpowers/specs/2026-04-11-git-repo-management-design.md` | v0.7.0 Git 仓库管理设计 spec |
| `docs/superpowers/plans/2026-04-11-git-repo-management.md` | v0.7.0 Git 仓库管理实现计划（11 tasks） |
| `docs/superpowers/specs/2026-04-14-local-repo-support-design.md` | v0.7.0 本地仓库支持设计 spec |
| `docs/superpowers/plans/2026-04-14-local-repo-support.md` | v0.7.0 本地仓库支持实现计划（11 tasks） |
| `docs/superpowers/specs/2026-04-14-skills-sh-integration-design.md` | v0.8.0 Skills.sh Integration 设计 spec |
| `docs/superpowers/plans/2026-04-14-skills-sh-integration.md` | v0.8.0 Skills.sh Integration 实现计划（9 tasks） |

## 踩坑记录与修复原则

### 修复原则（必须遵守）

1. **Bug 修复前先验证运行时状态**：查磁盘文件（`cat`/`ls -la`）、查数据库（`sqlite3 "~/Library/Application Support/com.s-switch.app/s-switch.db"`）、看 Tauri dev console 日志。不要只看代码推理。
2. **不要猜测 bug 原因**：如果不确定问题在哪，加 `console.log`/`println!` 或直接查数据来定位，不要基于"可能是"来写修复代码。
3. **Source of truth 选择**：文件系统操作（软链接）的状态应该通过文件系统检测，不要用数据库做中间层。数据库适合存业务数据（项目列表），不适合做"缓存文件系统状态"。
4. **一次修不好就停下来查数据**：如果用户报告同一个问题第二次，说明之前的修复是无效的。此时必须停止猜测，直接查运行时数据。
5. **参考现有实现**：项目里有 cc-switch 作为参考实现，应该第一时间看它怎么做（图标样式、toggle 逻辑），而不是自己从头写。
6. **React hooks 规则**：所有 hooks 调用必须在组件顶层、条件返回（early return）之前。v0.5.0 曾因 `useAppStore` 放在 guard clause 之后导致整个应用白屏崩溃。
7. **配置 profile 的 live 同步**：用户可能在 S-Switch 外部直接编辑 live 配置文件（如 `settings.json`、`opencode.json`）。`init_profiles` 必须在每次进入 Config Tab 时将 live 文件同步到 active profile，否则会显示过期的 stale 数据。v0.5.1 修复了此问题。
8. **配置文件可能含无效 JSON**：用户手动编辑的配置文件可能有语法错误。前端 `parseContent` 的 catch 分支不能将 jsonText 设为 `{}`（会丢失原始内容），必须保留原始文本让用户在 JSON editor 中修复。
9. **配置保存路径必须 canonical**：`save_config()` 必须始终写入 `~/.s-switch/config.json`（canonical 位置），不能写到 `config.repo_path/config.json`。否则修改 repo_path 后重启会丢失配置。v0.6.0 修复了此问题。
10. **Last Sync 不是 commit time**：`last_sync` 应为实际的 clone/pull 操作时间，不是 HEAD commit timestamp。使用 `.s-switch-sync` 标记文件存储在 repo 目录下，`build_repo` 从中读取。`get_repo`/`list_repos` 不应覆盖此值。
11. **Tauri dev 模式不使用 bundle 图标**：macOS dev 模式运行的是裸二进制而非 .app bundle，`tauri.conf.json` 中的 `bundle.icon` 不会生效。需要在 `lib.rs` 的 `setup()` 中用 `include_bytes!` + `set_icon()` 手动设置窗口图标。
12. **删除项目不删除磁盘文件**：`useDeleteProject` 先调用 `uninstall_all_project_resources`（扫描并移除所有 project scope 软链接），再删除 SQLite 记录。不触及项目目录本身。
13. **本地仓库使用 JSON 持久化而非 SQLite**：`commands.rs` 中的 `load_local_repos`/`save_local_repos` 读写 `~/.s-switch/repos/local_repos.json`。因为 clone 仓库通过文件系统扫描 `repos/` 目录发现（不依赖 SQLite），为保持一致性和避免在 Rust 端引入 SQL plugin 依赖，local repos 也用文件持久化。`list_repos` 合并两种来源。
14. **本地仓库源路径解析**：所有需要解析资源源路径的 command（`install_resource`、`check_resource_installed`、`preview_resource`、`save_resource_content`、`get_project_installations`、`uninstall_all_project_resources`）都必须先检查 `load_local_repos` 判断 repo 是否为 local 类型，local 类型使用原始目录路径而非 `repos/{name}` 路径。
