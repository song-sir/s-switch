# S-Switch — AI Agent 资源管理器

## Product Requirements Document (PRD)

**版本**: v0.1.0 (MVP)
**日期**: 2026-03-31
**状态**: 草案

---

## 1. Executive Summary

### 问题陈述

开发者使用 Claude Code、OpenCode 等 AI 编程智能体时，需要在多个项目间管理和复用 skills、agents、rules、common 等资��文件。目前只能通过手动创建软链接（symlink）来实现共享，操作繁琐、易出错，且缺乏统一的可视化管理界面。

### 解决方案

**S-Switch** 是一个跨平台（macOS / Windows）桌面应用，提供统一的资源仓库 (`~/.s-switch/`) 和可视化界面，通过软链接机制将 skills、agents、rules、common 资源按需分发到用户级别或项目级别，实现一处维护、多处生效。

### 成功指标

| 指标 | 目标 |
|------|------|
| 资源安装/卸载操作耗时 | < 3 秒 |
| 软链接创建成功率 | 100%（含权限检测和错误恢复） |
| 支持的智能体平台 | >= 2（Claude Code, OpenCode） |
| 首次启动到完成首个资源安装 | < 2 分钟 |
| macOS + Windows 双平台功能一致性 | 100% |

---

## 2. 竞品分析

### 现有解决方案

| 项目 | 类型 | 特点 | 不足 |
|------|------|------|------|
| [cc-switch](https://github.com/farion1231/cc-switch) | 桌面 GUI (Tauri + React) | 功能全面：Provider 切换、MCP 管理、Skills、云同步 | 功能过重，学习成本高 |
| [claude-code-tool-manager](https://github.com/tylergraydev/claude-code-tool-manager) | 桌面 GUI (Tauri + Svelte) | 自带 MCP Server、多编辑器同步 | 偏向 MCP 管理，资源管理非核心 |
| [cc-switch-cli](https://github.com/SaladDay/cc-switch-cli) | CLI (Rust) | 轻量、SSOT 架构 | 无 GUI，对非技术用户不友好 |
| [claude-code-config](https://github.com/drewipson/claude-code-config) | VS Code 扩展 | 可视化配置管理 | 仅限 VS Code，功能有限 |

### S-Switch 差异化定位

- **聚焦资源管理**：不做 Provider 切换、MCP 管理等重功能，专注做好 skills/agents/rules/common 的分发管理
- **软链接为核心机制**：透明、无侵入，卸载后不影响已存在的资源
- **用户级 + 项目级双层管理**：清晰的作用域控制
- **轻量快速**：启动快、操作快、占用低

---

## 3. 用户体验与功能

### 用户画像

| 角色 | 描述 | 痛点 |
|------|------|------|
| **独立开发者** | 使用 Claude Code 的全栈开发者，同时维护 3-10 个项目 | 每个项目手动配置 skills/agents，重复劳动 |
| **技术���队 Lead** | 管理团队的 AI 编程规范和最佳实践 | 无法快速将统一的 rules 分发到所有项目 |
| **AI 工具爱好者** | 同时使用 Claude Code + OpenCode 等多个 AI 编程工具 | 跨工具共享资源困难 |

### 用户故事

#### US-1: 资源仓库管理

> **As a** 开发者，**I want to** 在统一目录下管理所有 skills/agents/rules/common 资源，**so that** 我有一个 Single Source of Truth。

**验收标准**:
- [ ] 默认资源仓库路径为 `~/.s-switch/`
- [ ] 支持在设置中修改资源仓库路径
- [ ] 资源按类型分目录存放：`skills/`、`agents/`、`rules/`、`common/`
- [ ] 支持在 GUI 中浏览、搜索、预览资源文件内容
- [ ] 支持在 GUI 中新建、编辑、删除资源

#### US-2: 用户级别资源安装

> **As a** 开发者，**I want to** 将资源安装到用户级别，**so that** 所有项目都能使用该资源。

**验收标准**:
- [ ] 一键将资源软链接到 `~/.claude/skills/`、`~/.claude/agents/`、`~/.claude/rules/` 等对应目录
- [ ] 支持选择目标智能体平台（Claude Code / OpenCode）
- [ ] 安装前检测目标目录是否存在，不存在则自动创建
- [ ] 安装前检测同名资源是否已存在，给出冲突提示
- [ ] 卸载时仅删除软链接，不影响源文件

**软链接映射规则**:

| 资源类型 | 源路径 (示例) | 用户级目标路径 (Claude Code) |
|----------|---------------|------------------------------|
| Skills (目录) | `~/.s-switch/skills/security-review/` | `~/.claude/skills/security-review` → 软链接 |
| Agents (文件) | `~/.s-switch/agents/security-reviewer.md` | `~/.claude/agents/security-reviewer.md` → 软链接 |
| Rules (目录) | `~/.s-switch/rules/common/` | `~/.claude/rules/common` → 软链接 |
| Common (文件) | `~/.s-switch/common/security.md` | `~/.claude/rules/common/security.md` → 软链接 |

#### US-3: 项目级别资源安装

> **As a** 开发者，**I want to** 将资源安装到特定项目，**so that** 只有该项目能使用该资源。

**验收标准**:
- [ ] 支持选择或输入目标项目路径
- [ ] 维护"已注册项目"列表，方便快速选择
- [ ] 项目级软链接创建在 `<project>/.claude/skills/`、`<project>/.claude/agents/` 等目录下
- [ ] 支持一个资源同时安装到多个项目
- [ ] 支持查看某个资源已安装到哪些项目

#### US-4: 资源状态总览

> **As a** 开发者，**I want to** 在一个界面看到所有资源的安装状态，**so that** 我能快速了解哪些资源在哪里被使用。

**验收标准**:
- [ ] 资源列表展示：名称、类型、描述、安装状态（用户级/项目级/未安装）
- [ ] 支持按类型 (skills/agents/rules/common) 筛选
- [ ] 支持按安装状态筛选
- [ ] 支持检测"孤立软链接"（源文件已不存在的软链接）
- [ ] 支持批量安装/卸载

#### US-5: 多智能体平台支持

> **As a** 开发者，**I want to** 管理资源到不同的 AI 编程工具，**so that** 我能跨工具复用资源。

**验收标准**:
- [ ] 支持 Claude Code（`~/.claude/` 目录结构）
- [ ] 支持 OpenCode（对应的目录结构）
- [ ] 平台可扩展，通过配置文件定义新平台的目录映射规则
- [ ] 同一资源可同时安装到多个平台

#### US-6: 资源导入

> **As a** 开发者，**I want to** 从外部导入资源到仓库，**so that** 我能使用社区或团队共享的资源。

**验收标准**:
- [ ] 支持从本地目录/文件导入（复制或移动）
- [ ] 支持从 GitHub URL 导入（克隆到资源仓库）
- [ ] 导入时自动检测资源类型（通过目录结构或文件名）
- [ ] 导入前检测同名冲突

#### US-7: 智能体资源视图

> **As a** 开发者，**I want to** 查看指定智能体（如 Claude Code）当前已安装了哪些 skills/agents/rules/common，**so that** 我能快速了解某个平台的完整配置状态。

**验收标准**:
- [ ] 选择一个智能体平台后，展示该平台用户级别已安装的所有资源
- [ ] 区分"来自 S-Switch 管理的"和"平台自带 / 手动创建的"资源
- [ ] 展示每个资源的来源路径（软链接指向）
- [ ] 支持直接在该视图中安装/卸载资源

#### US-8: 项目资源视图

> **As a** 开发者，**I want to** 查看指定项目已安装了哪些 skills/agents/rules/common，**so that** 我能清楚该项目的 AI 配置全貌。

**验收标准**:
- [ ] 选择一个已注册项目后，展示该项目 `.claude/` 下的所有资源
- [ ] 同时展示用户级资源（继承关系：项目级 + 用户级 = 完整可用资源）
- [ ] 标识资源来源：用户级继承 / 项目级安装 / 手动创建
- [ ] 支持从该视图直接安装/卸载项目级资源
- [ ] 支持置顶常用项目，置顶项目显示在列表顶部

#### US-9: MCP Server 管理（计划功能）

> **As a** 开发者，**I want to** 在 S-Switch 中统一管理各智能体平台的 MCP Server 配置，**so that** 我不需要手动编辑各平台的 JSON 配置文件。

**验收标准**:
- [ ] 读取并展示各平台的 MCP Server 配置（如 Claude Code 的 `settings.json` 中的 `mcpServers`）
- [ ] 支持添加、编辑、删除 MCP Server 配置
- [ ] 支持在平台间复制 MCP Server 配置
- [ ] 配置变更前自动备份原文件
- [ ] 支持 MCP Server 模板（常用 Server 的预设配置）

### 非目标 (Non-Goals) — MVP 不做

- ❌ Provider 切换（API Key / Model 管理）
- ❌ ~~MCP Server 管理~~ → 已纳入路线图 v0.3
- ❌ 云同步（Dropbox / iCloud / WebDAV）
- ❌ 内置资源市场 / 商店
- ❌ 资源版本管理（Git 集成）
- ❌ 多用户协作
- ❌ 系统托盘常驻

---

## 4. 技术规格

### 4.1 技术选型

| 组件 | 技术 | 理由 |
|------|------|------|
| **框架** | [Tauri 2.x](https://v2.tauri.app/) (Rust) | 跨平台、轻量（~10MB）、原生性能、文件系统操作安全 |
| **前端** | React 18 + TypeScript + Vite | 生态成熟、组件丰富、参考 cc-switch 技术栈 |
| **UI 组件** | [shadcn/ui](https://ui.shadcn.com/) + TailwindCSS | 美观、可定制、无运行时开销 |
| **状态管理** | [Zustand](https://github.com/pmndrs/zustand) | 轻量、简洁、TypeScript 友好 |
| **数据存储** | SQLite (via `tauri-plugin-sql`) | 结构化数据、查询灵活、参考 cc-switch 的 SSOT 模式 |
| **文件操作** | Tauri FS API + Rust 后端 | 安全的文件系统访问、软链接创建 |

### 4.2 架构概览

```
┌─────────────────────────────────────────────┐
│                S-Switch App                  │
├──────────────────┬──────────────────────────┤
│   Frontend       │       Backend (Rust)      │
│   (React + TS)   │                          │
│                  │  ┌────────────────────┐   │
│  ┌────────────┐  │  │  Resource Manager  │   │
│  │ Resource    │◄─┼──│  - scan()          │   │
│  │ Browser     │  │  │  - install()       │   │
│  ├────────────┤  │  │  - uninstall()     │   │
│  │ Install     │──┼──│  - import()        │   │
│  │ Manager     │  │  └────────┬───────────┘   │
│  ├────────────┤  │           │               │
│  │ Project     │  │  ┌───────▼────────────┐   │
│  │ Manager     │  │  │  Symlink Engine    │   │
│  ├────────────┤  │  │  - create_symlink() │   │
│  │ Settings    │  │  │  - remove_symlink() │   │
│  └────────────┘  │  │  - verify_symlink() │   │
│                  │  │  - detect_orphan()  │   │
│                  │  └────────┬───────────┘   │
│                  │           │               │
│                  │  ┌───────▼────────────┐   │
│                  │  │  Platform Adapter   │   │
│                  │  │  - claude_code      │   │
│                  │  │  - opencode         │   │
│                  │  │  - custom...        │   │
│                  │  └────────────────────┘   │
│                  │                           │
│                  │  ┌────────────────────┐   │
│                  │  │  SQLite Database    │   │
│                  │  │  (cc-switch.db)     │   │
│                  │  └────────────────────┘   │
└──────────────────┴──────────────────────────┘
```

### 4.3 数据模型

```sql
-- 资源仓库中的资源
CREATE TABLE resources (
    id          TEXT PRIMARY KEY,          -- UUID
    name        TEXT NOT NULL,             -- e.g., "security-review"
    type        TEXT NOT NULL,             -- "skill" | "agent" | "rule" | "common"
    path        TEXT NOT NULL,             -- 相对于仓库根目录的路径
    description TEXT,                      -- 资源描述
    is_dir      BOOLEAN NOT NULL DEFAULT 0,-- 是文件还是目录
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 已注册的项目
CREATE TABLE projects (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,             -- 项目名称（取目录名）
    path        TEXT NOT NULL UNIQUE,      -- 项目绝对路径
    pinned      BOOLEAN NOT NULL DEFAULT 0,-- 是否置顶
    sort_order  INTEGER NOT NULL DEFAULT 0,-- 排序权重（置顶项目排前）
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 软链接安装记录
CREATE TABLE installations (
    id           TEXT PRIMARY KEY,
    resource_id  TEXT NOT NULL REFERENCES resources(id),
    platform     TEXT NOT NULL,             -- "claude_code" | "opencode"
    scope        TEXT NOT NULL,             -- "user" | "project"
    project_id   TEXT REFERENCES projects(id), -- scope="project" 时必填
    symlink_path TEXT NOT NULL,             -- 软链接的绝对路径
    target_path  TEXT NOT NULL,             -- 指向的源文件绝对路径
    status       TEXT NOT NULL DEFAULT 'active', -- "active" | "broken" | "removed"
    installed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 平台配置（可扩展）
CREATE TABLE platforms (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,             -- "Claude Code"
    config_dir   TEXT NOT NULL,             -- "~/.claude"
    skill_dir    TEXT NOT NULL DEFAULT 'skills',
    agent_dir    TEXT NOT NULL DEFAULT 'agents',
    rule_dir     TEXT NOT NULL DEFAULT 'rules',
    enabled      BOOLEAN NOT NULL DEFAULT 1
);

-- MCP Server 配置（v0.3）
CREATE TABLE mcp_servers (
    id           TEXT PRIMARY KEY,
    platform_id  TEXT NOT NULL REFERENCES platforms(id),
    scope        TEXT NOT NULL,             -- "user" | "project"
    project_id   TEXT REFERENCES projects(id),
    name         TEXT NOT NULL,             -- Server 名称
    command      TEXT NOT NULL,             -- 启动命令
    args         TEXT,                      -- JSON 数组：命令参数
    env          TEXT,                      -- JSON 对象：环境变量
    enabled      BOOLEAN NOT NULL DEFAULT 1,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 4.4 核心 API (Tauri Commands)

```rust
// 资源管理
#[tauri::command]
fn scan_resources(repo_path: &str) -> Result<Vec<Resource>, Error>;

#[tauri::command]
fn get_resource(id: &str) -> Result<Resource, Error>;

#[tauri::command]
fn import_resource(source: &str, resource_type: &str) -> Result<Resource, Error>;

#[tauri::command]
fn delete_resource(id: &str) -> Result<(), Error>;

// 安装管理
#[tauri::command]
fn install_resource(
    resource_id: &str,
    platform: &str,
    scope: &str,           // "user" | "project"
    project_id: Option<&str>,
) -> Result<Installation, Error>;

#[tauri::command]
fn uninstall_resource(installation_id: &str) -> Result<(), Error>;

#[tauri::command]
fn batch_install(requests: Vec<InstallRequest>) -> Result<Vec<Installation>, Error>;

// 健康检查
#[tauri::command]
fn verify_installations() -> Result<Vec<HealthReport>, Error>;

#[tauri::command]
fn fix_broken_links() -> Result<Vec<FixResult>, Error>;

// 项目管理
#[tauri::command]
fn register_project(path: &str) -> Result<Project, Error>;

#[tauri::command]
fn list_projects() -> Result<Vec<Project>, Error>;

// 设置
#[tauri::command]
fn get_settings() -> Result<Settings, Error>;

#[tauri::command]
fn update_settings(settings: Settings) -> Result<(), Error>;

// 智能体平台资源视图
#[tauri::command]
fn get_platform_resources(platform: &str) -> Result<PlatformResources, Error>;

// 项目资源视图（含用户级继承）
#[tauri::command]
fn get_project_resources(
    project_id: &str,
    platform: &str,
) -> Result<ProjectResources, Error>;

#[tauri::command]
fn toggle_project_pin(project_id: &str, pinned: bool) -> Result<(), Error>;

// MCP Server 管理（v0.3）
#[tauri::command]
fn list_mcp_servers(platform: &str, scope: &str, project_id: Option<&str>) -> Result<Vec<McpServer>, Error>;

#[tauri::command]
fn add_mcp_server(server: McpServerInput) -> Result<McpServer, Error>;

#[tauri::command]
fn update_mcp_server(id: &str, server: McpServerInput) -> Result<McpServer, Error>;

#[tauri::command]
fn delete_mcp_server(id: &str) -> Result<(), Error>;

#[tauri::command]
fn sync_mcp_to_platform(platform: &str) -> Result<(), Error>;  // 写入平台配置文件
```

### 4.5 软链接引擎关键逻辑

```rust
/// 创建软链接（跨平台兼容）
fn create_symlink(source: &Path, target: &Path) -> Result<()> {
    // 1. 验证 source 存在
    // 2. 检测 target 是否已存在
    //    - 已存在且是相同软链接 → 跳过
    //    - 已存在且不同 → 返回冲突错误
    //    - 不存在 → 继续
    // 3. 确保 target 的父目录存在（自动创建）
    // 4. 创建软链接
    //    - macOS/Linux: std::os::unix::fs::symlink
    //    - Windows: std::os::windows::fs::symlink_file / symlink_dir
    //      (注意: Windows 需要开发者模式或管理员权限)
    // 5. 验证软链接创建成功
    // 6. 记录到数据库
}

/// 检测孤立软链接
fn detect_orphans(platform_dir: &Path) -> Vec<OrphanLink> {
    // 遍历目标目录中的所有软链接
    // 检查每个软链接指向的源是否仍然存在
    // 返回源已不存在的软链接列表
}
```

### 4.6 平台适配器配置

```json
{
  "platforms": {
    "claude_code": {
      "name": "Claude Code",
      "user_config_dir": "~/.claude",
      "project_config_dir": ".claude",
      "mappings": {
        "skill": { "dir": "skills", "link_type": "directory" },
        "agent": { "dir": "agents", "link_type": "file" },
        "rule":  { "dir": "rules",  "link_type": "directory" },
        "common": { "dir": "rules/common", "link_type": "file" }
      }
    },
    "opencode": {
      "name": "OpenCode",
      "user_config_dir": "~/.opencode",
      "project_config_dir": ".opencode",
      "mappings": {
        "agent": { "dir": "agents", "link_type": "file" }
      }
    },
    "codex": {
      "name": "Codex CLI",
      "user_config_dir": "~/.codex",
      "project_config_dir": ".codex",
      "mappings": {
        "agent": { "dir": "agents", "link_type": "file" }
      }
    },
    "gemini_cli": {
      "name": "Gemini CLI",
      "user_config_dir": "~/.gemini",
      "project_config_dir": ".gemini",
      "mappings": {
        "agent": { "dir": "agents", "link_type": "file" }
      }
    }
  }
}
```

### 4.7 Windows 特殊处理

Windows 上创建软链接需要注意：

1. **开发者模式**：Windows 10 1703+ 开启开发者模式后，普通用户可以创建软链接
2. **管理员权限**：未开启开发者模式时需要管理员权限
3. **启动检测**：应用首次启动时检测是否可以创建软链接，不可以时引导用户开启开发者模式
4. **Junction 降级**：对于目录链接，可以考虑使用 Junction 作为降级方案（不需要特殊权限）

### 4.8 安全与隐私

- 所有数据本地存储，不上传任何数据到远端
- 文件操作通过 Tauri 的安全沙箱 API 进行
- 只操作用户显式授权的目录路径
- 删除操作仅删除软链接，永不删除源文件（除非用户在仓库中主动删除）
- 资源文件不做内容解析，避免执行恶意代码

---

## 5. UI 设计草案

### 5.1 主界面布局

```
┌─────────────────────────────────────────────────────────┐
│  S-Switch                              [⚙] Settings     │
├──────────┬──────────────────────────────────────────────┤
│          │                                              │
│  📦 All  │  Resources                    [+ Import]     │
│          │  ┌──────────────────────────────────────┐    │
│  🧩 Skills│  │ 🧩 security-review         [Skill]   │    │
│          │  │    ├─ 🟢 User (Claude Code)          │    │
│  🤖 Agents│  │    └─ 🟡 project-a (Claude Code)    │    │
│          │  ├──────────────────────────────────────┤    │
│  📏 Rules │  │ 🤖 security-reviewer.md    [Agent]   │    │
│          │  │    └─ 🟢 User (Claude Code)          │    │
│  📋 Common│  ├──────────────────────────────────────┤    │
│          │  │ 📋 security.md              [Common]  │    │
│          │  │    └─ ⚪ Not installed                │    │
│          │  └──────────────────────────────────────┘    │
│          │                                              │
├──────────┤                                              ��
│ Projects │                                              │
│  📁 usong│                                              │
│  📁 api  │                                              │
│  [+ Add] │                                              │
└──────────┴──────────────────────────────────────────────┘
```

### 5.2 安装操作面板

```
┌─────────────────────────────────────────┐
│  Install: security-review (Skill)        │
│                                          │
│  Platform:  [Claude Code ▼]              │
│                                          │
│  Scope:                                  │
│    ○ User Level (all projects)           │
│    ● Project Level                       │
│                                          │
│  Target Project:                         │
│    [~/workspace/usong-server      ▼]     │
│                                          │
│  Preview:                                │
│  ~/.s-switch/skills/security-review/     │
│    → ~/workspace/usong-server/           │
│      .claude/skills/security-review      │
│                                          │
│          [Cancel]  [Install]             │
└─────────────────────────────────────────┘
```

### 5.3 智能体资源视图

```
┌─────────────────────────────────────────────────────────┐
│  S-Switch                              [⚙] Settings     │
├──────────┬──────────────────────────────────────────────┤
│          │                                              │
│ Platforms│  Claude Code — User Level Resources          │
│  🟢 Claude│  ┌──────────────────────────────────────┐    │
│  ⚪ Open  │  │ Skills (3)                            │    │
│  ⚪ Codex │  │  🧩 security-review    [S-Switch]     │    │
│  ⚪ Gemini│  │  🧩 prd                [S-Switch]     │    │
│          │  │  🧩 agent-browser      [S-Switch]     │    │
│          │  ├──────────────────────────────────────┤    │
│          │  │ Agents (1)                            │    │
│          │  │  🤖 security-reviewer  [S-Switch]     │    │
│          │  ├──────────────────────────────────────┤    │
│          │  │ Rules (1)                             │    │
│          │  │  📏 common/            [S-Switch]     │    │
│          │  ├──────────────────────────────────────┤    │
│          │  │ MCP Servers (2)        [+ Add]        │    │
│          │  │  🔌 context7           [Active]       │    │
│          │  │  🔌 filesystem         [Active]       │    │
│          │  └──────────────────────────────────────┘    │
└──────────┴──────────────────────────────────────────────┘
```

### 5.4 项目资源视图

```
┌─────────────────────────────────────────────────────────┐
│  S-Switch                              [⚙] Settings     │
├──────────┬──────────────────────────────────────────────┤
│          │                                              │
│ Projects │  📁 usong-server — Resources                 │
│ ⭐ usong │  ┌──────────────────────────────────────┐    │
│ ⭐ api   │  │ Project Level                         │    │
│  📁 blog │  │  🧩 db-migration       [S-Switch]     │    │
│  📁 docs │  │  🤖 api-reviewer       [S-Switch]     │    │
│          │  ├──────────────────────────────────────┤    │
│ [+ Add]  │  │ Inherited (User Level)    [dimmed]    │    │
│          │  │  🧩 security-review    [User]         │    │
│          │  │  🤖 security-reviewer  [User]         │    │
│          │  │  📏 common/security    [User]         │    │
│          │  └──────────────────────────────────────┘    │
│          │                                              │
└──────────┴──────────────────────────────────────────────┘
```

---

## 6. 目录结构

### 6.1 资源仓库 (`~/.s-switch/`)

```
~/.s-switch/
├── config.json              # 应用配置
├── s-switch.db              # SQLite 数据库
├── skills/
│   ├── security-review/
│   │   └── SKILL.md
│   ├── prd/
│   │   └── SKILL.md
│   └── agent-browser/
│       └── SKILL.md
├── agents/
│   ├── security-reviewer.md
│   └── code-reviewer.md
├── rules/
│   └── common/
│       └── security.md
└── common/
    ├── git-conventions.md
    └── testing-standards.md
```

### 6.2 项目目录结构

```
src-tauri/
├── Cargo.toml
├── src/
│   ├── main.rs
│   ├── commands/           # Tauri commands
│   │   ├── mod.rs
│   │   ├── resource.rs
│   │   ├── installation.rs
│   │   ├── project.rs
│   │   └── settings.rs
│   ├── symlink/            # 软链接引擎
│   │   ├── mod.rs
│   │   ├── engine.rs
│   │   └── platform.rs
│   ├── db/                 # 数据库
│   │   ├── mod.rs
│   │   ├── migration.rs
│   │   └── models.rs
│   └── error.rs
└── tauri.conf.json

src/                        # React 前端
├── App.tsx
├── main.tsx
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   └── Header.tsx
│   ├── resource/
│   │   ├── ResourceList.tsx
│   │   ├── ResourceCard.tsx
│   │   ├── ResourceDetail.tsx
│   │   └── ImportDialog.tsx
│   ├── install/
│   │   ├── InstallDialog.tsx
│   │   └── InstallStatus.tsx
│   ├── project/
│   │   ├── ProjectList.tsx
│   │   └── ProjectAdd.tsx
│   └── settings/
│       └── SettingsPage.tsx
├── hooks/
│   ├── useResources.ts
│   ├── useInstallations.ts
│   └── useProjects.ts
├── stores/
│   └── appStore.ts
├── lib/
│   ├── tauri.ts            # Tauri command wrappers
│   └── types.ts
└── styles/
    └── globals.css
```

---

## 7. 风险与路线图

### 7.1 技术风险

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| Windows 软链接权限问题 | 高 | 首次启动引导开启开发者模式；目录使用 Junction 降级 |
| 用户手动修改/删除软链接 | 中 | 启动时健康检查；孤立链接检测 |
| 资源仓库路径包含特殊字符 / 空格 | 中 | 路径处理统一使用 `PathBuf`，充分转义 |
| 不同智能体平台的目录结构变化 | 低 | 平台适配器配置化，易于更新 |

### 7.2 路线图

#### MVP (v0.1) — 核心功能

- [x] 资源仓库扫描和浏览
- [x] 用户级/项目级软链接安装/卸载
- [x] Claude Code 平台支持
- [x] 基础 GUI（资源列表 + 安装面板）
- [x] macOS + Windows 构建

#### v0.2 — 增强体验

- [ ] **智能体资源视图**：查看指定智能体已安装的所有 skills/agents/rules/common
- [ ] **项目资源视图**：查看指定项目的完整资源配置（含用户级继承）
- [ ] **项目置顶**：支持置顶常用项目
- [ ] OpenCode 平台支持
- [ ] 资源文件内容编辑器（Monaco Editor）
- [ ] 批量操作
- [ ] 拖拽导入
- [ ] 健康检查与自动修复
- [ ] 暗色模式

#### v0.3 — 多平台 & MCP

- [ ] **Codex CLI 平台支持**
- [ ] **Gemini CLI 平台支持**
- [ ] **MCP Server 管理**：统一管理各平台的 MCP Server 配置
- [ ] MCP Server 模板（常用 Server 预设）
- [ ] GitHub URL 一键导入
- [ ] 资源导出/分享（打包为 zip）
- [ ] 自定义平台适配器（GUI 配置）
- [ ] 系统托盘 + 快捷操作
- [ ] 国际化 (i18n: 中/英)

#### v1.0 — 完整版本

- [ ] 资源市场（社区共享）
- [ ] 资源版本管理（Git 集成）
- [ ] 云同步
- [ ] CLI 工具（headless 模式）

---

## 8. 参考资源

| 项目 | 链接 | 参考价值 |
|------|------|----------|
| cc-switch | [github.com/farion1231/cc-switch](https://github.com/farion1231/cc-switch) | 技术栈选型、SSOT 架构、Skills 管理 |
| claude-code-tool-manager | [github.com/tylergraydev/claude-code-tool-manager](https://github.com/tylergraydev/claude-code-tool-manager) | 多编辑器同步、MCP Server 集成 |
| cc-switch-cli | [github.com/SaladDay/cc-switch-cli](https://github.com/SaladDay/cc-switch-cli) | Rust 后端实现参考 |
| claude-code-config (VS Code) | [github.com/drewipson/claude-code-config](https://github.com/drewipson/claude-code-config) | 配置管理 UI 设计 |
| plugins-plus-skills | [github.com/jeremylongshore/claude-code-plugins-plus-skills](https://github.com/jeremylongshore/claude-code-plugins-plus-skills) | 技能市场概念 |
| Tauri 2.x 文档 | [v2.tauri.app](https://v2.tauri.app/) | 框架 API |
| shadcn/ui | [ui.shadcn.com](https://ui.shadcn.com/) | UI 组件库 |
