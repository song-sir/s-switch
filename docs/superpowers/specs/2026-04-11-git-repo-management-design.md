# Git 仓库管理设计规范

## 概述

S-Switch 增加 Git 仓库管理功能，支持从 GitHub 克隆开源项目作为资源来源。克隆的仓库资源与本地资源统一管理，但标记来源仓库。

## 目标

1. 支持从 GitHub 克隆资源仓库
2. 仓库资源与本地资源在现有页面统一展示
3. 标记资源来源，便于追溯和管理
4. 支持仓库更新、分支切换、删除等操作

## 非目标

- 不支持 Git 仓库的提交、推送操作（仅拉取）
- 不支持私有仓库认证（MVP 阶段）
- 不支持 Git 冲突的高级解决（仅提示放弃或手动处理）

## 架构设计

### 存储结构

```
~/.s-switch/
├── skills/              # 本地 skills
├── agents/              # 本地 agents
├── rules/               # 本地 rules
├── commands/            # 本地 commands
├── configs/             # 配置 profiles
├── repos/               # Git 仓库（新增）
│   ├── superpowers/     # 克隆的仓库
│   │   ├── skills/
│   │   ├── agents/
│   │   ├── rules/
│   │   ├── commands/
│   │   └── .git/
│   └── claude-code/
│       ├── skills/
│       └── ...
└── config.json
```

### 数据模型

#### 新增 Repo 模型

```typescript
interface Repo {
  id: string;           // UUID
  name: string;         // 仓库名称（唯一）
  url: string;          // Git URL
  local_path: string;   // 本地路径
  branch: string;       // 当前分支
  last_sync: string;    // 最后同步时间（ISO 8601）
  has_changes: boolean; // 是否有本地修改
  created_at: string;   // 创建时间
}
```

#### 扩展 Resource 模型

```typescript
interface Resource {
  id: string;
  name: string;
  category: "skill" | "agent" | "rule" | "command";
  rel_path: string;
  description: string | null;
  is_dir: boolean;
  children: Resource[] | null;
  mtime: number | null;
  scanned_at: string | null;
  repo_id: string | null;  // 新增：来源仓库 ID，本地资源为 null
}
```

#### SQLite 新增 repos 表

```sql
CREATE TABLE repos (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  url TEXT NOT NULL,
  local_path TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'main',
  last_sync TEXT,
  has_changes INTEGER DEFAULT 0,
  created_at TEXT
);
```

### 后端新增模块

| 文件 | 职责 |
|------|------|
| `git.rs` | Git 操作：克隆、拉取、分支切换、状态检测 |
| 修改 `scanner.rs` | 扫描 repos 目录下的资源，附加 repo_id |
| 修改 `commands.rs` | 新增 Git 相关 commands |
| 修改 `models.rs` | 新增 Repo 模型 |

### 后端新增 Commands

| Command | 参数 | 返回 | 说明 |
|---------|------|------|------|
| `clone_repo` | url, name? | Repo | 克隆仓库 |
| `list_repos` | - | Vec\<Repo\> | 列出所有仓库 |
| `get_repo` | repo_id | Repo | 获取仓库详情 |
| `pull_repo` | repo_id | Repo | 拉取更新 |
| `switch_branch` | repo_id, branch | Repo | 切换分支 |
| `delete_repo` | repo_id | - | 删除仓库 |
| `get_repo_branches` | repo_id | Vec\<String\> | 获取分支列表 |

## UI 设计

### 侧边栏更新

```
S-Switch
├── RESOURCES
│   ├── All
│   ├── Skills
│   ├── Agents
│   ├── Rules
│   └── Commands
├── Git Repos          # 新增区域
│   ├── superpowers    # 仓库列表
│   ├── claude-code
│   └── + Add Repo     # 添加按钮
├── Agents
│   ├── Claude Code
│   └── OpenCode
├── Projects
│   └── ...
└── Settings
```

### 资源来源标记

在 ResourceCard 中显示来源仓库标签：

```
┌─────────────────────────────────────┐
│ 🧩 brainstorming        [superpowers]│
│    Creative problem solving...       │
├─────────────────────────────────────┤
│ 🧩 my-local-skill                    │
│    My custom skill...                │
└─────────────────────────────────────┘
```

- 本地资源：无标签
- 仓库资源：显示仓库名标签（如 `[superpowers]`）
- 全局 rule：显示 `[Global]` 标签（现有行为）

### 新增页面：Git Repo Detail Page

**路由**：`/repos/:repoId`

**布局**：

```
┌─────────────────────────────────────────────────────┐
│ 📦 superpowers [Git Repo]    [Pull] [GitHub] [Del] │
├─────────────────────────────────────────────────────┤
│ URL: github.com/user/superpowers                    │
│ PATH: ~/.s-switch/repos/superpowers                 │
│ Branch: [main ▼]    Last Sync: 2026-04-11 14:30    │
│ Resources: 12 skills, 5 agents, 8 rules            │
│ Local Changes: ● Clean                             │
├─────────────────────────────────────────────────────┤
│ ▼ 🧩 Skills (12)                                   │
│   brainstorming              [CC] [OC]             │
│   tdd                        [CC] [OC]             │
│ ▶ 🤖 Agents (5)                                    │
│ ▶ 📏 Rules (8)                                     │
│ ▶ 📋 Commands (3)                                  │
└─────────────────────────────────────────────────────┘
```

**信息卡字段**：

| 字段 | 说明 |
|------|------|
| URL | GitHub 仓库地址，可点击跳转 |
| PATH | 本地路径 |
| Branch | 下拉选择，支持切换分支 |
| Last Sync | 最后一次拉取更新的时间 |
| Resources | 各类型资源数量统计 |
| Local Changes | 修改状态：`● Clean` 或 `● 3 modified files` |

**操作按钮**：

| 按钮 | 行为 |
|------|------|
| 🔄 Pull Updates | 拉取更新，有冲突时弹窗确认 |
| 🌐 Open GitHub | 浏览器打开仓库页面 |
| 🗑 Remove | 删除仓库，提示自动卸载软链接 |

### 新增对话框：Clone Repo Dialog

**触发**：点击侧边栏 "+ Add Repo" 按钮

**字段**：

| 字段 | 必填 | 说明 |
|------|------|------|
| Git URL | 是 | 如 `https://github.com/user/superpowers` |
| 仓库名称 | 否 | 默认从 URL 解析（最后一个路径段），可自定义 |

**行为**：

1. 输入 URL 后自动解析名称
2. 用户可修改名称
3. 点击 "Clone" 开始克隆
4. 克隆成功后刷新侧边栏，跳转到仓库详情页

### 删除仓库确认对话框

```
┌─────────────────────────────────────────┐
│ ⚠️ 确认删除仓库                          │
├─────────────────────────────────────────┤
│ 确定要删除仓库 superpowers 吗？          │
│ 已安装的软链接将自动卸载：               │
│ • brainstorming → Claude Code (user)    │
│ • tdd → OpenCode (user)                 │
│ • security → Claude Code (project: app) │
├─────────────────────────────────────────┤
│        [确认删除]  [取消]                │
└─────────────────────────────────────────┘
```

### 拉取冲突对话框

```
┌─────────────────────────────────────────┐
│ ⚠️ 拉取更新冲突                          │
├─────────────────────────────────────────┤
│ 拉取更新时检测到冲突：                   │
│ • skills/brainstorming/SKILL.md         │
│ • rules/security.md                     │
│                                         │
│ 是否放弃本地修改并强制拉取？             │
│                                         │
│ 💡 如果是自己管理的仓库，请先提交：       │
│ cd ~/.s-switch/repos/superpowers        │
│ git add . && git commit -m "message"    │
├─────────────────────────────────────────┤
│ [放弃本地修改并拉取]  [取消]             │
└─────────────────────────────────────────┘
```

## 功能流程

### 克隆仓库

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Backend
    participant Git

    User->>UI: 点击 "+ Add Repo"
    UI->>UI: 显示 Clone Dialog
    User->>UI: 输入 URL，点击 Clone
    UI->>Backend: clone_repo(url, name?)
    Backend->>Git: git clone <url>
    Git-->>Backend: clone 成功/失败
    Backend->>Backend: 保存 repo 到 SQLite
    Backend-->>UI: Repo 对象
    UI->>UI: 刷新侧边栏，跳转详情页
```

### 拉取更新

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Backend
    participant Git

    User->>UI: 点击 "Pull Updates"
    UI->>Backend: pull_repo(repo_id)
    Backend->>Git: git status
    Git-->>Backend: has_changes
    Backend->>Git: git fetch origin
    Backend->>Git: git status (check conflicts)
    alt 无冲突
        Backend->>Git: git pull
        Git-->>Backend: pull 成功
        Backend-->>UI: Repo (updated)
        UI->>UI: 显示成功 Toast
    else 有冲突
        Backend-->>UI: ConflictError
        UI->>UI: 显示冲突对话框
        User->>UI: 点击 "放弃本地修改"
        UI->>Backend: pull_repo(repo_id, force: true)
        Backend->>Git: git checkout -- . && git pull
        Git-->>Backend: pull 成功
        Backend-->>UI: Repo (updated)
    end
```

### 删除仓库

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Backend
    participant Git
    participant FS

    User->>UI: 点击 "Remove"
    UI->>Backend: get_repo_installations(repo_id)
    Backend-->>UI: 安装列表
    UI->>UI: 显示确认对话框（列出将卸载的软链接）
    User->>UI: 确认删除
    UI->>Backend: delete_repo(repo_id)
    Backend->>FS: 遍历安装列表，删除软链接
    Backend->>FS: 删除仓库目录
    Backend->>Backend: 从 SQLite 删除 repo
    Backend-->>UI: 成功
    UI->>UI: 刷新侧边栏，返回资源列表页
```

## 资源扫描逻辑修改

### 扫描流程

```rust
pub fn scan_all_resources(repo_path: &str) -> Result<Vec<Resource>> {
    let mut resources = Vec::new();

    // 1. 扫描本地资源（现有逻辑）
    for category in ["skill", "agent", "rule", "command"] {
        let local = scan_category_dir(repo_path, category, None)?;
        resources.extend(local);
    }

    // 2. 扫描 repos 目录下的仓库资源
    let repos_dir = expand_tilde(repo_path).join("repos");
    if repos_dir.exists() {
        for entry in fs::read_dir(&repos_dir)? {
            let repo_path = entry?.path();
            if repo_path.is_dir() {
                let repo_name = repo_path.file_name().unwrap().to_string_lossy();
                let repo = get_repo_by_name(&repo_name)?;
                for category in ["skill", "agent", "rule", "command"] {
                    let repo_resources = scan_category_dir(
                        &repo_path.to_string_lossy(),
                        category,
                        Some(&repo.id)
                    )?;
                    resources.extend(repo_resources);
                }
            }
        }
    }

    Ok(resources)
}
```

### 资源排序

在 ResourcesPage 中：
1. 全局 rule 排最前
2. 其余资源按名称字母序排列
3. 不区分本地/仓库来源

## 安装/卸载逻辑修改

### 安装状态检测

`check_resource_installed` 需要支持仓库资源：
- 仓库资源的 `source` 路径为 `~/.s-switch/repos/{repo}/{rel_path}`
- 其余逻辑不变

### 删除仓库时自动卸载

```rust
pub fn delete_repo(repo_id: String) -> Result<()> {
    let repo = get_repo(&repo_id)?;

    // 1. 获取该仓库所有已安装的资源
    let installations = get_repo_installations(&repo_id)?;

    // 2. 卸载所有软链接
    for inst in installations {
        symlink::remove_link(&PathBuf::from(&inst.symlink_path))?;
    }

    // 3. 删除仓库目录
    fs::remove_dir_all(&PathBuf::from(&repo.local_path))?;

    // 4. 从数据库删除
    delete_repo_from_db(&repo_id)?;

    Ok(())
}
```

## 前端文件修改

### 新增文件

| 文件 | 职责 |
|------|------|
| `src/pages/RepoPage.tsx` | 仓库详情页 |
| `src/components/repo/RepoAddDialog.tsx` | 克隆仓库对话框 |
| `src/components/repo/RepoDeleteDialog.tsx` | 删除确认对话框 |
| `src/components/repo/RepoPullDialog.tsx` | 拉取冲突对话框 |
| `src/hooks/useRepos.ts` | 仓库相关 TanStack Query hooks |
| `src-tauri/src/git.rs` | Git 操作模块 |

### 修改文件

| 文件 | 修改内容 |
|------|---------|
| `src/components/layout/Sidebar.tsx` | 新增 Git Repos 区域 |
| `src/components/resource/ResourceCard.tsx` | 显示来源标签 |
| `src/pages/ResourcesPage.tsx` | 排序逻辑更新 |
| `src/pages/ResourceDetailPage.tsx` | 显示来源标签 |
| `src/lib/types.ts` | 新增 Repo 类型，Resource 新增 repo_id |
| `src/lib/tauri.ts` | 新增 repo 相关 API |
| `src-tauri/src/scanner.rs` | 扫描 repos 目录 |
| `src-tauri/src/commands.rs` | 新增 Git commands |
| `src-tauri/src/models.rs` | 新增 Repo 模型 |
| `src-tauri/src/db.rs` | 新增 repos 表迁移 |
| `src/App.tsx` | 新增 `/repos/:repoId` 路由 |
| `src/stores/appStore.ts` | 新增仓库展开状态 |

## 路由更新

| 路径 | 页面 | 说明 |
|------|------|------|
| `/repos/:repoId` | RepoPage | 仓库详情页 |

## 依赖

- Rust: `git2` crate（Git 操作）
- 前端：无新增依赖

## 风险与缓解

| 风险 | 缓解措施 |
|------|---------|
| 私有仓库克隆失败 | MVP 仅支持公开仓库，提示用户 URL 必须公开 |
| 网络问题导致克隆超时 | 显示进度，允许取消，设置合理超时 |
| 大仓库克隆慢 | 显示进度条，后台执行 |
| 仓库名冲突 | 名称唯一约束，克隆时检查并提示 |

## 未来扩展

- 支持私有仓库（SSH key / Token 认证）
- 支持仓库内资源更新通知
- 支持多远程源（GitLab、Gitee 等）
- 资源版本管理
