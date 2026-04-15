# Local Repo Support Design

## Background

v0.7.0 实现了 Git 仓库管理，但仅支持从远程 URL 克隆仓库到 `~/.s-switch/repos/`。用户的资源仓库不一定在 GitHub 上，也可能是本地已有的目录。本设计扩展仓库管理，支持直接引用本地目录作为资源仓库。

## Goals

1. 支持引用本地已有目录作为资源仓库（不复制、不克隆）
2. 复用现有 Repo 模型和 UI，最小化改动
3. 本地仓库不支持 pull/switch branch（纯只读）
4. 删除时只移除引用和软链接，不删除用户目录

## Design Decisions

| 决策项 | 结论 | 理由 |
|--------|------|------|
| 本地仓库模式 | 直接引用，不复制 | 用户希望管理已有目录，不需要额外存储 |
| Pull 支持 | 不支持 | 本地仓库由用户自行管理 |
| 数据模型 | 复用 Repo，新增 `repo_type` 字段 | 统一管理，减少代码复杂度 |
| 删除行为 | 移除引用 + 卸载软链接 | 不应删除用户原始目录 |
| `.git` 要求 | 不强制 | 本地目录可能是普通资源目录而非 git 仓库 |
| UI 入口 | 统一输入框 + Browse 按钮 | 一个入口两种行为，代码改动最小 |
| 输入判断 | 路径开头（`/`、`~`）→ local；URL 开头（`http`、`git@`）→ clone | 简单可靠 |

## Data Model

### Repo 新增字段

```rust
pub struct Repo {
    // ... 现有字段 ...
    pub repo_type: String,  // "clone" | "local"
}
```

### SQLite Migration v5

```sql
ALTER TABLE repos ADD COLUMN repo_type TEXT NOT NULL DEFAULT 'clone';
```

### local 类型的字段语义

| 字段 | 值 |
|------|----|
| `id` | `repo_name`（目录名） |
| `name` | 目录名 |
| `url` | canonical 绝对路径（如 `/Users/user/projects/my-skills`） |
| `local_path` | 同 `url` |
| `branch` | 有 `.git` 则读取当前分支，否则空字符串 |
| `has_changes` | 有 `.git` 则读取，否则 `false` |
| `last_sync` | `None`（本地仓库没有 clone/pull 操作） |
| `repo_type` | `"local"` |

## Backend Commands

### 新增 `register_local_repo(path: String) -> Result<Repo, AppError>`

流程：
1. **验证路径**：必须是有效目录（不强制要求 `.git`）
2. **Canonicalize**：解析为绝对路径（支持 `~` 展开）
3. **提取名称**：路径最后一段目录名作为 `repo_name`
4. **重名检测**：SQLite 中 `name` 已存在 → 报错
5. **Git 状态检测**（可选）：
   - 路径含 `.git` 子目录 → 用 `git2` 打开并读取 branch、has_changes、changed_files
   - 不含 `.git` → `branch = ""`, `has_changes = false`, `changed_files = []`
6. **写入 SQLite**：`INSERT INTO repos` with `repo_type = "local"`
7. **返回 Repo**

### 现有 Commands 的 `repo_type` 感知

| Command | clone 类型 | local 类型（有 .git） | local 类型（无 .git） |
|---------|-----------|---------------------|---------------------|
| `clone_repo` | 正常克隆 | — | — |
| `register_local_repo` | — | 注册 + 读 git 状态 | 注册 + 跳过 git |
| `list_repos` | SQLite 读取 | SQLite 读取 | SQLite 读取 |
| `get_repo` | git2 打开 `repos/{name}` | git2 打开 `local_path` | 返回基本信息 |
| `pull_repo` | 正常 pull | **拒绝**（返回错误） | **拒绝** |
| `switch_branch` | 正常切换 | **拒绝** | **拒绝** |
| `get_repo_branches` | 正常返回 | 正常返回 | 返回空列表 |
| `delete_repo` | 删目录 + 卸载软链接 | 只卸载软链接 | 只卸载软链接 |

### `list_repos` 数据源迁移

当前 `list_repos` 扫描 `repos/` 目录。改为 **SQLite 优先**：
1. 扫描 `repos/` 目录 → 发现的 clone 仓库自动注册到 SQLite（如果缺失）
2. 从 SQLite 读取所有仓库（clone + local）

## Frontend

### RepoAddDialog 改造

- **输入框标签**：`Git URL or Local Path`
- **Placeholder**：`https://github.com/user/repo or ~/projects/my-skills`
- **新增 Browse 按钮**：输入框右侧，调用 `open({ directory: true })` 选择本地目录，选中后自动填入路径
- **提交逻辑**：
  - 输入以 `~` 开头或以 `/` 开头 → `register_local_repo(path)`
  - 输入以 `http`/`https`/`git@` 开头 → `clone_repo(url)`（现有逻辑不变）

### RepoPage 差异

| 元素 | clone 类型 | local 类型 |
|------|-----------|-----------|
| Pull 按钮 | 显示 | 隐藏 |
| Switch Branch 按钮 | 显示 | 隐藏 |
| Branch 显示 | 当前分支名 | 有则显示，无则显示 "—" |
| Last Sync | clone/pull 时间 | 不显示 |
| 删除按钮文案 | "Delete Repo" | "Remove Reference" |
| 删除对话框 | 列出将卸载的软链接 + 删除目录警告 | 列出将卸载的软链接（不提及删除目录） |

### Sidebar / ResourceCard

- 侧边栏 Git Repos 列表：统一显示 clone 和 local 类型，无区分
- 可选：local 类型显示 `[Local]` 标签（类似 clone 仓库的 `[repo-name]` 来源标签）
- ResourceCard 的来源标签：统一格式 `[repo-name]`，不区分 clone/local

## Scanner

### `scan_all_with_repos` 变更

- clone 仓库：扫描 `~/.s-switch/repos/{name}/{category}/` → 无变化
- local 仓库：扫描 `{local_path}/{category}/`

路径解析和 symlink 创建逻辑不变，只是资源 source 路径的前缀不同。

## Files to Change

### Backend (src-tauri/src/)

| 文件 | 变更 |
|------|------|
| `models.rs` | Repo 新增 `repo_type` 字段 |
| `db.rs` | Migration v5：repos 表新增 `repo_type` 列 |
| `git.rs` | 新增 `register_local_repo` 辅助函数（检测 .git、读取状态） |
| `commands.rs` | 新增 `register_local_repo` command；修改 `list_repos`（SQLite 优先）、`get_repo`（感知 repo_type）、`pull_repo`/`switch_branch`（拒绝 local）、`delete_repo`（local 不删目录） |

### Frontend (src/)

| 文件 | 变更 |
|------|------|
| `lib/types.ts` | Repo interface 新增 `repo_type` |
| `lib/tauri.ts` | 新增 `registerLocalRepo` API wrapper |
| `hooks/useRepos.ts` | 新增 `useRegisterLocalRepo` mutation |
| `components/repo/RepoAddDialog.tsx` | 输入框改为统一入口 + Browse 按钮 + 自动判断 clone/local |
| `pages/RepoPage.tsx` | 根据 `repo_type` 隐藏 pull/switch branch，调整删除文案 |
| `components/repo/RepoDeleteDialog.tsx` | local 类型不显示"删除目录"警告 |
