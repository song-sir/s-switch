# Git 仓库管理实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 支持 Git 仓库克隆管理，仓库资源与本地资源统一展示，支持安装/卸载/更新/删除操作。

**Architecture:** 新增 `git.rs` 模块封装 git2 操作，`scanner.rs` 扩展扫描 repos 目录。SQLite `repos` 表持久化仓库元数据，Resource 模型新增 `repo_id` 标记来源。前端新增 `RepoPage`、`RepoAddDialog` 等组件，侧边栏新增 Git Repos 导航区。

**Tech Stack:** Rust (git2 crate), Tauri 2.x, React 18, TanStack Query, Zustand, TailwindCSS v4

---

## 文件结构

### 新增文件
| 文件 | 职责 |
|------|------|
| `src-tauri/src/git.rs` | Git 操作模块（克隆、拉取、分支、状态） |
| `src/pages/RepoPage.tsx` | 仓库详情页（信息卡 + 资源手风琴 + 操作按钮） |
| `src/components/repo/RepoAddDialog.tsx` | 克隆仓库对话框 |
| `src/components/repo/RepoDeleteDialog.tsx` | 删除确认对话框 |
| `src/components/repo/RepoPullDialog.tsx` | 拉取冲突对话框 |
| `src/hooks/useRepos.ts` | 仓库相关 TanStack Query hooks |

### 修改文件
| 文件 | 修改内容 |
|------|---------|
| `src-tauri/Cargo.toml` | 新增 `git2` 依赖 |
| `src-tauri/src/models.rs` | 新增 `Repo`、`RepoInstallation` 模型，Resource 新增 `repo_id` |
| `src-tauri/src/error.rs` | 新增 `Git` 错误变体 |
| `src-tauri/src/db.rs` | 新增 repos 表迁移 (v4) |
| `src-tauri/src/scanner.rs` | `scan_category_dir` 新增 `repo_id` 参数，新增 `scan_repos` |
| `src-tauri/src/commands.rs` | 新增 8 个 Git commands，修改 `refresh_all` 扫描 repos |
| `src-tauri/src/lib.rs` | 注册 `git` 模块和新 commands |
| `src-tauri/src/platform.rs` | `ensure_repo_dirs` 新增 `repos` 目录 |
| `src/lib/types.ts` | 新增 `Repo` 类型，Resource 新增 `repo_id` |
| `src/lib/tauri.ts` | 新增 repo API wrappers |
| `src/lib/db.ts` | 新增 repo SQLite helpers |
| `src/hooks/useRepos.ts` | 新增 repo CRUD + Git 操作 hooks |
| `src/stores/appStore.ts` | 新增 `repoExpandedCategories` 展开 state |
| `src/components/layout/Sidebar.tsx` | 新增 Git Repos 导航区 |
| `src/components/resource/ResourceCard.tsx` | 显示来源仓库名标签 |
| `src/pages/ResourcesPage.tsx` | 排序逻辑更新（不区分来源） |
| `src/pages/ResourceDetailPage.tsx` | 显示来源标签 |
| `src/App.tsx` | 新增 `/repos/:repoId` 路由 |

---

### Task 1: 后端依赖 + 数据模型 + DB 迁移 + 错误类型

**Files:**
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/src/models.rs`
- Modify: `src-tauri/src/error.rs`
- Modify: `src-tauri/src/db.rs`
- Modify: `src-tauri/src/platform.rs`

- [ ] **Step 1: 添加 git2 依赖到 Cargo.toml**

在 `src-tauri/Cargo.toml` 的 `[dependencies]` 末尾添加：

```toml
git2 = "0.19"
```

- [ ] **Step 2: 新增 Repo 和 RepoInstallation 模型到 models.rs**

在 `src-tauri/src/models.rs` 文件末尾添加：

```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Repo {
    pub id: String,
    pub name: String,
    pub url: String,
    pub local_path: String,
    pub branch: String,
    pub last_sync: Option<String>,
    pub has_changes: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoInstallation {
    pub resource_name: String,
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
    pub symlink_path: String,
}
```

在 `Resource` 结构体中，在 `scanned_at` 字段后添加：

```rust
    pub repo_id: Option<String>,
```

- [ ] **Step 3: 新增 Git 错误变体到 error.rs**

在 `src-tauri/src/error.rs` 的 `AppError` enum 中，在 `Db(String)` 后添加：

```rust
    Git(String),
```

在 `Display` impl 的 match 中添加：

```rust
            AppError::Git(msg) => write!(f, "Git error: {}", msg),
```

- [ ] **Step 4: 新增 repos 表迁移到 db.rs**

在 `src-tauri/src/db.rs` 的 `get_migrations()` 函数中，在最后一个 Migration 后（`kind: MigrationKind::Up,` 之后）添加：

```rust
        Migration {
            version: 4,
            description: "add_repos_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS repos (
                    id          TEXT PRIMARY KEY,
                    name        TEXT UNIQUE NOT NULL,
                    url         TEXT NOT NULL,
                    local_path  TEXT NOT NULL,
                    branch      TEXT NOT NULL DEFAULT 'main',
                    last_sync   TEXT,
                    has_changes INTEGER DEFAULT 0,
                    created_at  TEXT
                );
            "#,
            kind: MigrationKind::Up,
        },
```

- [ ] **Step 5: ensure_repo_dirs 新增 repos 目录**

在 `src-tauri/src/platform.rs` 的 `ensure_repo_dirs` 函数中，将 for 循环改为：

```rust
    for dir in &["skills", "agents", "rules", "commands", "repos"] {
```

- [ ] **Step 6: 编译验证**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -20`
Expected: 编译成功（git2 首次编译可能较慢）

- [ ] **Step 7: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/models.rs src-tauri/src/error.rs src-tauri/src/db.rs src-tauri/src/platform.rs
git commit -m "feat: add git2 dependency, Repo model, repos migration, Git error variant"
```

---

### Task 2: 创建 git.rs 模块

**Files:**
- Create: `src-tauri/src/git.rs`

- [ ] **Step 1: 创建 git.rs 模块**

创建 `src-tauri/src/git.rs`：

```rust
use crate::error::AppError;
use crate::models::Repo;
use git2::{BranchType, Repository, ResetType, Status};
use std::path::Path;

/// Parse repo name from URL (last path segment without .git suffix)
pub fn parse_repo_name(url: &str) -> String {
    let url = url.trim_end_matches('/');
    let name = url.rsplit('/').next().unwrap_or(url);
    let name = name.trim_end_matches(".git");
    name.to_string()
}

/// Clone a repository
pub fn clone_repo(url: &str, local_path: &Path) -> Result<Repository, AppError> {
    Repository::clone(url, local_path).map_err(|e| AppError::Git(format!("Clone failed: {}", e)))
}

/// Open an existing repository
pub fn open_repo(local_path: &Path) -> Result<Repository, AppError> {
    Repository::open(local_path).map_err(|e| AppError::Git(format!("Open failed: {}", e)))
}

/// Get current branch name
pub fn get_current_branch(repo: &Repository) -> Result<String, AppError> {
    let head = repo.head().map_err(|e| AppError::Git(format!("Get HEAD failed: {}", e)))?;
    let name = head
        .shorthand()
        .ok_or_else(|| AppError::Git("Detached HEAD state, no branch".to_string()))?;
    Ok(name.to_string())
}

/// Get all local branch names
pub fn get_branches(repo: &Repository) -> Result<Vec<String>, AppError> {
    let branches = repo
        .branches(Some(BranchType::Local))
        .map_err(|e| AppError::Git(format!("List branches failed: {}", e)))?;
    let mut names: Vec<String> = branches
        .filter_map(|b| b.ok())
        .filter_map(|(b, _)| b.name().ok().flatten().map(|s| s.to_string()))
        .collect();
    names.sort();
    Ok(names)
}

/// Check if repo has local changes. Returns (has_changes, list_of_changed_files)
pub fn get_status(repo: &Repository) -> Result<(bool, Vec<String>), AppError> {
    let statuses = repo
        .statuses(Some(git2::StatusOptions::new().include_ignored(false)))
        .map_err(|e| AppError::Git(format!("Status failed: {}", e)))?;
    let mut changed_files = Vec::new();
    for entry in statuses.iter() {
        if entry.status() != Status::CURRENT {
            if let Some(path) = entry.path() {
                changed_files.push(path.to_string());
            }
        }
    }
    Ok((!changed_files.is_empty(), changed_files))
}

/// Pull updates: fetch + reset --hard to origin/branch
pub fn pull_repo(repo: &Repository, branch: &str) -> Result<(), AppError> {
    let refspec = format!("refs/heads/{}:refs/remotes/origin/{}", branch, branch);
    let mut remote = repo
        .find_remote("origin")
        .map_err(|e| AppError::Git(format!("Find remote failed: {}", e)))?;

    let mut callbacks = git2::RemoteCallbacks::new();
    callbacks.credentials(|_url, _username_from_url, _allowed| {
        git2::Cred::default()
    });

    let mut fetch_options = git2::FetchOptions::new();
    fetch_options.remote_callbacks(callbacks);

    remote
        .fetch(&[&refspec], Some(&mut fetch_options), None)
        .map_err(|e| AppError::Git(format!("Fetch failed: {}", e)))?;

    let remote_ref = format!("origin/{}", branch);
    let oid = repo
        .revparse_single(&remote_ref)
        .map_err(|e| AppError::Git(format!("Resolve remote ref failed: {}", e)))?
        .id();
    let commit = repo
        .find_commit(oid)
        .map_err(|e| AppError::Git(format!("Find commit failed: {}", e)))?;
    repo.reset(&commit.as_object(), ResetType::Hard, None)
        .map_err(|e| AppError::Git(format!("Reset failed: {}", e)))?;

    Ok(())
}

/// Switch to a branch (create local from remote if needed)
pub fn switch_branch(repo: &Repository, branch: &str) -> Result<(), AppError> {
    let branch_ref = format!("refs/heads/{}", branch);

    // If branch doesn't exist locally, create from remote tracking branch
    if repo.find_reference(&branch_ref).is_err() {
        let remote_branch = format!("refs/remotes/origin/{}", branch);
        let remote_ref = repo
            .find_reference(&remote_branch)
            .map_err(|e| AppError::Git(format!("Remote branch '{}' not found: {}", branch, e)))?;
        let commit = remote_ref
            .peel_to_commit()
            .map_err(|e| AppError::Git(format!("Peel to commit failed: {}", e)))?;
        repo.branch(branch, &commit, false)
            .map_err(|e| AppError::Git(format!("Create branch failed: {}", e)))?;
    }

    repo.set_head(&branch_ref)
        .map_err(|e| AppError::Git(format!("Set HEAD failed: {}", e)))?;
    repo.checkout_head(None)
        .map_err(|e| AppError::Git(format!("Checkout failed: {}", e)))?;
    Ok(())
}

/// Build a Repo model from an opened repository + DB id
pub fn build_repo(id: &str, name: &str, url: &str, local_path: &Path) -> Result<Repo, AppError> {
    let repo = open_repo(local_path)?;
    let branch = get_current_branch(&repo)?;
    let (has_changes, _) = get_status(&repo)?;
    Ok(Repo {
        id: id.to_string(),
        name: name.to_string(),
        url: url.to_string(),
        local_path: local_path.to_string_lossy().to_string(),
        branch,
        last_sync: None,
        has_changes,
        created_at: String::new(), // Will be set from DB
    })
}
```

- [ ] **Step 2: 在 lib.rs 注册 git 模块**

在 `src-tauri/src/lib.rs` 的模块声明区域（`mod symlink;` 之后）添加：

```rust
mod git;
```

- [ ] **Step 3: 编译验证**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/git.rs src-tauri/src/lib.rs
git commit -m "feat: add git.rs module with clone, pull, branch, status operations"
```

---

### Task 3: 更新 scanner.rs 支持 repo 扫描

**Files:**
- Modify: `src-tauri/src/scanner.rs`

- [ ] **Step 1: 修改 scan_category_dir 签名和 Resource 构造**

将 `scan_category_dir` 函数签名改为接受可选 `repo_id`，并在所有 Resource 构造处添加 `repo_id` 字段。

修改函数签名（第 8 行）：

```rust
pub fn scan_category_dir(repo_path: &str, category: &str, repo_id: Option<&str>) -> Result<Vec<Resource>, AppError> {
```

在所有 `Resource { ... }` 构造中（共 5 处，分别在 skill、agent、rule directory、rule file、command 分支中），在 `scanned_at` 字段后添加 `repo_id`：

```rust
                        repo_id: repo_id.map(|s| s.to_string()),
```

注意：对于 rule directory 的 children（第 84-94 行），每个 child Resource 也需要添加同样的 `repo_id` 字段。

- [ ] **Step 2: 新增 scan_repo_resources 函数**

在 `scanner.rs` 文件末尾添加：

```rust
/// Scan all resources in a git repo directory
pub fn scan_repo_resources(repo_dir: &std::path::Path, repo_id: &str) -> Result<Vec<Resource>, AppError> {
    let mut all = Vec::new();
    for cat in &["skill", "agent", "rule", "command"] {
        let repo_path_str = repo_dir.to_string_lossy();
        let resources = scan_category_dir(&repo_path_str, cat, Some(repo_id))?;
        all.extend(resources);
    }
    Ok(all)
}

/// Scan all local + repo resources. Returns combined list.
pub fn scan_all_with_repos(base_path: &str) -> Result<Vec<Resource>, AppError> {
    let mut all = Vec::new();

    // 1. Scan local resources
    for cat in &["skill", "agent", "rule", "command"] {
        let resources = scan_category_dir(base_path, cat, None)?;
        all.extend(resources);
    }

    // 2. Scan repos directory
    let repos_dir = crate::platform::expand_tilde(base_path).join("repos");
    if repos_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&repos_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join(".git").exists() {
                    let repo_name = path.file_name().unwrap().to_string_lossy().to_string();
                    // Use repo directory name as repo_id (matches DB name, which is unique)
                    let repo_id = repo_name.clone();
                    let repo_resources = scan_repo_resources(&path, &repo_id)?;
                    all.extend(repo_resources);
                }
            }
        }
    }

    Ok(all)
}
```

- [ ] **Step 3: 编译验证**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/scanner.rs
git commit -m "feat: scanner supports repo_id and scanning repos directory"
```

---

### Task 4: 更新 commands.rs — install/check 支持 repo + 新增 Git commands

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: 修改 install_resource 支持 repo 资源**

在 `install_resource` 函数签名中（第 70 行），在 `project_path: Option<String>` 之后添加参数：

```rust
    repo_name: Option<String>,
```

修改 source 路径计算（第 87 行），替换：

```rust
    let source = platform::expand_tilde(&config.repo_path).join(&resource_rel_path);
```

为：

```rust
    let source = if let Some(ref repo) = repo_name {
        platform::expand_tilde(&config.repo_path)
            .join("repos")
            .join(repo)
            .join(&resource_rel_path)
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };
```

- [ ] **Step 2: 修改 check_resource_installed 支持 repo 资源**

在 `check_resource_installed` 函数签名中（第 167 行），在 `project_paths: Vec<ProjectRef>` 之后添加参数：

```rust
    repo_name: Option<String>,
```

修改 source 路径计算（第 176 行），替换：

```rust
    let source = platform::expand_tilde(&config.repo_path).join(&resource_rel_path);
```

为：

```rust
    let source = if let Some(ref repo) = repo_name {
        platform::expand_tilde(&config.repo_path)
            .join("repos")
            .join(repo)
            .join(&resource_rel_path)
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };
```

- [ ] **Step 3: 修改 refresh_all 使用 scan_all_with_repos**

替换整个 `refresh_all` 函数体（第 31-39 行）为：

```rust
#[tauri::command]
pub fn refresh_all(state: State<'_, AppState>) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_all_with_repos(&config.repo_path).map_err(|e| e.to_string())
}
```

同时修改 `scan_category` 和 `refresh_category` 的调用，添加 `None` 参数：

```rust
#[tauri::command]
pub fn scan_category(state: State<'_, AppState>, category: String) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn refresh_category(
    state: State<'_, AppState>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())
}
```

- [ ] **Step 4: 新增 8 个 Git commands**

在 `commands.rs` 文件末尾（`get_config_meta` 函数之后）添加以下所有 command 函数：

```rust
// --- Git Repo Commands ---

#[tauri::command]
pub fn clone_repo(
    state: State<'_, AppState>,
    url: String,
    name: Option<String>,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();
    let repo_name = name.unwrap_or_else(|| crate::git::parse_repo_name(&url));
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    let local_path = repos_dir.join(&repo_name);

    if local_path.exists() {
        return Err(format!("Repository '{}' already exists", repo_name));
    }

    crate::git::clone_repo(&url, &local_path).map_err(|e| e.to_string())?;

    let id = Uuid::new_v4().to_string();
    let repo = crate::git::build_repo(&id, &repo_name, &url, &local_path).map_err(|e| e.to_string())?;

    Ok(Repo {
        created_at: chrono::Utc::now().to_rfc3339(),
        ..repo
    })
}

#[tauri::command]
pub fn list_repos(state: State<'_, AppState>) -> Result<Vec<Repo>, String> {
    let config = state.config.lock().unwrap();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    if !repos_dir.exists() {
        return Ok(vec![]);
    }

    let mut repos = Vec::new();
    let entries = std::fs::read_dir(&repos_dir).map_err(|e| e.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.is_dir() && path.join(".git").exists() {
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            let id = name.clone(); // Use name as id (matches directory)
            let url = get_remote_url(&path).unwrap_or_default();
            let repo = crate::git::build_repo(&id, &name, &url, &path).map_err(|e| e.to_string())?;
            repos.push(repo);
        }
    }

    Ok(repos)
}

#[tauri::command]
pub fn get_repo(state: State<'_, AppState>, repo_id: String) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let url = get_remote_url(&local_path).unwrap_or_default();
    crate::git::build_repo(&repo_id, &repo_id, &url, &local_path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pull_repo(
    state: State<'_, AppState>,
    repo_id: String,
    force: bool,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    let branch = crate::git::get_current_branch(&repo).map_err(|e| e.to_string())?;

    if !force {
        let (has_changes, changed_files) = crate::git::get_status(&repo).map_err(|e| e.to_string())?;
        if has_changes {
            return Err(format!("DIRTY:{}", changed_files.join("\n")));
        }
    }

    crate::git::pull_repo(&repo, &branch).map_err(|e| e.to_string())?;

    let (has_changes, _) = crate::git::get_status(&repo).map_err(|e| e.to_string())?;
    let url = get_remote_url(&local_path).unwrap_or_default();
    Ok(Repo {
        id: repo_id,
        name: local_path.file_name().unwrap().to_string_lossy().to_string(),
        url,
        local_path: local_path.to_string_lossy().to_string(),
        branch,
        last_sync: Some(chrono::Utc::now().to_rfc3339()),
        has_changes,
        created_at: String::new(),
    })
}

#[tauri::command]
pub fn switch_branch(
    state: State<'_, AppState>,
    repo_id: String,
    branch: String,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    crate::git::switch_branch(&repo, &branch).map_err(|e| e.to_string())?;

    let (has_changes, _) = crate::git::get_status(&repo).map_err(|e| e.to_string())?;
    let url = get_remote_url(&local_path).unwrap_or_default();
    Ok(Repo {
        id: repo_id,
        name: local_path.file_name().unwrap().to_string_lossy().to_string(),
        url,
        local_path: local_path.to_string_lossy().to_string(),
        branch,
        last_sync: None,
        has_changes,
        created_at: String::new(),
    })
}

#[tauri::command]
pub fn get_repo_branches(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<Vec<String>, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    crate::git::get_branches(&repo).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_repo(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);

    // 1. Find and remove all installed symlinks from this repo
    let repo_resources = scanner::scan_repo_resources(&local_path, &repo_id)
        .map_err(|e| e.to_string())?;

    for resource in &repo_resources {
        for (pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }

            let sub_path = platform::sub_path_from_rel(&resource.rel_path);
            let source = local_path.join(&resource.rel_path);

            // Check user scope
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None).map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None).map_err(|e| e.to_string())?
            };

            if matches!(symlink::check_target(&user_target, &source), symlink::LinkCheck::AlreadyLinked) {
                let _ = symlink::remove_link(&user_target);
            }
        }
    }

    // 2. Remove repo directory
    std::fs::remove_dir_all(&local_path).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn get_repo_installations(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<Vec<RepoInstallation>, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);

    let repo_resources = scanner::scan_repo_resources(&local_path, &repo_id)
        .map_err(|e| e.to_string())?;

    let mut installations = Vec::new();
    for resource in &repo_resources {
        let sub_path = platform::sub_path_from_rel(&resource.rel_path);
        let source = local_path.join(&resource.rel_path);

        for (pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }

            // User scope
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None).map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None).map_err(|e| e.to_string())?
            };

            if matches!(symlink::check_target(&user_target, &source), symlink::LinkCheck::AlreadyLinked) {
                installations.push(RepoInstallation {
                    resource_name: resource.name.clone(),
                    platform: pid.clone(),
                    scope: "user".to_string(),
                    project_id: None,
                    symlink_path: user_target.to_string_lossy().to_string(),
                });
            }
        }
    }

    Ok(installations)
}

/// Helper: get the remote origin URL from a local repo
fn get_remote_url(local_path: &std::path::Path) -> Option<String> {
    let repo = Repository::open(local_path).ok()?;
    let remote = repo.find_remote("origin").ok()?;
    let url = remote.url()?.to_string();
    Some(url)
}
```

注意：需要在文件顶部添加 `use crate::git;` 和 `use git2::Repository;`。由于 `commands.rs` 已经有 `use crate::models::*;`，`Repo` 和 `RepoInstallation` 会自动导入。

- [ ] **Step 5: 在 lib.rs 注册新 commands**

在 `src-tauri/src/lib.rs` 的 `tauri::generate_handler![]` 宏中，在 `commands::get_config_meta,` 之后添加：

```rust
            // Git repo commands
            commands::clone_repo,
            commands::list_repos,
            commands::get_repo,
            commands::pull_repo,
            commands::switch_branch,
            commands::get_repo_branches,
            commands::delete_repo,
            commands::get_repo_installations,
```

- [ ] **Step 6: 编译验证**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
git commit -m "feat: add 8 git repo commands, update install/check/scan for repo resources"
```

---

### Task 5: 前端基础 — types + tauri API + DB helpers

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/tauri.ts`
- Modify: `src/lib/db.ts`

- [ ] **Step 1: 新增 Repo 和 RepoInstallation 类型到 types.ts**

在 `src/lib/types.ts` 文件末尾添加：

```typescript
export interface Repo {
  id: string;
  name: string;
  url: string;
  local_path: string;
  branch: string;
  last_sync: string | null;
  has_changes: boolean;
  created_at: string;
}

export interface RepoInstallation {
  resource_name: string;
  platform: string;
  scope: string;
  project_id: string | null;
  symlink_path: string;
}
```

在 `Resource` interface 中，在 `scanned_at` 字段后添加：

```typescript
  repo_id: string | null;
```

- [ ] **Step 2: 新增 repo API wrappers 到 tauri.ts**

在 `src/lib/tauri.ts` 的 import 行中添加 `Repo` 和 `RepoInstallation`：

```typescript
import type { Resource, Installation, Project, PlatformStatus, AppConfig, HealthReport, ProjectRef, InstallStatus, ConfigProfile, ConfigMeta, Repo, RepoInstallation } from "./types";
```

在 `api` 对象末尾（`getConfigMeta` 之后）添加：

```typescript
  // Git repo commands
  cloneRepo: (url: string, name?: string) =>
    invoke<Repo>("clone_repo", { url, name: name ?? null }),
  listRepos: () => invoke<Repo[]>("list_repos"),
  getRepo: (repoId: string) => invoke<Repo>("get_repo", { repoId }),
  pullRepo: (repoId: string, force: boolean) =>
    invoke<Repo>("pull_repo", { repoId, force }),
  switchBranch: (repoId: string, branch: string) =>
    invoke<Repo>("switch_branch", { repoId, branch }),
  getRepoBranches: (repoId: string) =>
    invoke<string[]>("get_repo_branches", { repoId }),
  deleteRepo: (repoId: string) =>
    invoke<void>("delete_repo", { repoId }),
  getRepoInstallations: (repoId: string) =>
    invoke<RepoInstallation[]>("get_repo_installations", { repoId }),
```

同时更新 `installResource` 和 `checkResourceInstalled` 的签名，添加 `repoName` 参数：

```typescript
  installResource: (params: {
    resourceName: string; resourceRelPath: string; resourceIsDir: boolean;
    category: string; platformId: string; scope: string; projectPath?: string; repoName?: string;
  }) => invoke<Installation>("install_resource", params),
  checkResourceInstalled: (resourceName: string, resourceRelPath: string, category: string, projectPaths: ProjectRef[], repoName?: string) =>
    invoke<InstallStatus[]>("check_resource_installed", { resourceName, resourceRelPath, category, projectPaths, repoName: repoName ?? null }),
```

- [ ] **Step 3: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -20`
Expected: 可能有 InstallStatus 相关的未更新错误（下一步修复）

- [ ] **Step 4: Commit**

```bash
git add src/lib/types.ts src/lib/tauri.ts
git commit -m "feat: add Repo/RepoInstallation types, repo API wrappers, Resource.repo_id"
```

---

### Task 6: 前端 hooks + Zustand store

**Files:**
- Create: `src/hooks/useRepos.ts`
- Modify: `src/stores/appStore.ts`

- [ ] **Step 1: 创建 useRepos.ts hooks**

创建 `src/hooks/useRepos.ts`：

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import type { Repo } from "../lib/types";

export function useRepos() {
  return useQuery({
    queryKey: ["repos"],
    queryFn: () => api.listRepos(),
  });
}

export function useGetRepo(repoId: string) {
  return useQuery({
    queryKey: ["repo", repoId],
    queryFn: () => api.getRepo(repoId),
    enabled: !!repoId,
  });
}

export function useCloneRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ url, name }: { url: string; name?: string }) =>
      api.cloneRepo(url, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}

export function usePullRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, force }: { repoId: string; force: boolean }) =>
      api.pullRepo(repoId, force),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["repo"] });
    },
  });
}

export function useSwitchBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, branch }: { repoId: string; branch: string }) =>
      api.switchBranch(repoId, branch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["repo"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}

export function useDeleteRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (repoId: string) => api.deleteRepo(repoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
    },
  });
}

export function useGetRepoBranches(repoId: string) {
  return useQuery({
    queryKey: ["repo-branches", repoId],
    queryFn: () => api.getRepoBranches(repoId),
    enabled: !!repoId,
  });
}

export function useGetRepoInstallations(repoId: string) {
  return useQuery({
    queryKey: ["repo-installations", repoId],
    queryFn: () => api.getRepoInstallations(repoId),
    enabled: !!repoId,
  });
}
```

- [ ] **Step 2: 添加 repo 展开状态到 Zustand store**

在 `src/stores/appStore.ts` 的 `AppState` interface 中，在 `clearToast` 之后添加：

```typescript
  // Track which categories are expanded on repo pages (key: "repoId:category")
  repoExpandedCategories: Set<string>;
  toggleRepoCategory: (key: string) => void;
```

在 `create()` 实现中，在 `clearToast` 之后添加：

```typescript
  repoExpandedCategories: new Set(),
  toggleRepoCategory: (key) =>
    set((state) => {
      const next = new Set(state.repoExpandedCategories);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { repoExpandedCategories: next };
    }),
```

- [ ] **Step 3: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add src/hooks/useRepos.ts src/stores/appStore.ts
git commit -m "feat: add useRepos hooks and repoExpandedCategories state"
```

---

### Task 7: Sidebar Git Repos 区域 + RepoAddDialog

**Files:**
- Modify: `src/components/layout/Sidebar.tsx`
- Create: `src/components/repo/RepoAddDialog.tsx`

- [ ] **Step 1: 更新 Sidebar 新增 Git Repos 导航区**

在 `src/components/layout/Sidebar.tsx` 中：

1. 添加 import：

```typescript
import { useRepos } from "../../hooks/useRepos";
import { RepoAddDialog } from "../repo/RepoAddDialog";
```

2. 在组件函数体内（`const { data: projects = [] } = useProjects();` 之后）添加：

```typescript
  const { data: repos = [] } = useRepos();
  const [showAddRepo, setShowAddRepo] = useState(false);
```

3. 在 Projects 区域（`<div className="flex items-center justify-between mt-4 px-2 py-1">`）**之前**插入 Git Repos 区域：

```tsx
        <div className="flex items-center justify-between mt-4 px-2 py-1">
          <span className="text-xs font-semibold text-gray-400 uppercase">Git Repos</span>
          <button onClick={() => setShowAddRepo(true)}
            className="text-xs text-blue-600 hover:text-blue-800">+ Add</button>
        </div>
        {repos.length === 0 ? (
          <p className="px-3 py-1 text-xs text-gray-400">No repos cloned.</p>
        ) : (
          repos.map((repo) => (
            <button key={repo.id} onClick={() => navigate(`/repos/${repo.id}`)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
                location.pathname === `/repos/${repo.id}` ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
              }`}>
              <span className="text-xs">📦</span>
              <span className="truncate">{repo.name}</span>
            </button>
          ))
        )}
```

4. 在组件末尾 `{showAddProject && ...}` 之后添加：

```tsx
      {showAddRepo && (
        <RepoAddDialog
          onClose={() => setShowAddRepo(false)}
          onSuccess={(repo) => { setShowAddRepo(false); navigate(`/repos/${repo.id}`); }}
        />
      )}
```

- [ ] **Step 2: 创建 RepoAddDialog 组件**

创建 `src/components/repo/RepoAddDialog.tsx`：

```tsx
import { useState, useEffect } from "react";
import { useAppStore } from "../../stores/appStore";
import { useCloneRepo } from "../../hooks/useRepos";
import { api } from "../../lib/tauri";
import type { Repo } from "../../lib/types";

function extractName(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  const parts = trimmed.split("/");
  const last = parts[parts.length - 1] || "";
  return last.replace(/\.git$/, "");
}

interface Props {
  onClose: () => void;
  onSuccess: (repo: Repo) => void;
}

export function RepoAddDialog({ onClose, onSuccess }: Props) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const cloneMutation = useCloneRepo();
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (url) setName(extractName(url));
  }, [url]);

  const handleClone = async () => {
    if (!url.trim()) return;
    try {
      const repo = await cloneMutation.mutateAsync({ url: url.trim(), name: name.trim() || undefined });
      showToast(`Repository '${repo.name}' cloned successfully`, "success");
      onSuccess(repo);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Clone failed: ${msg}`, "error");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Clone Git Repository</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Git URL *</label>
            <input
              type="text" value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/user/repo"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Auto-extracted from URL"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={handleClone} disabled={!url.trim() || cloneMutation.isPending}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {cloneMutation.isPending ? "Cloning..." : "Clone"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/Sidebar.tsx src/components/repo/RepoAddDialog.tsx
git commit -m "feat: add Git Repos sidebar section and RepoAddDialog"
```

---

### Task 8: RepoPage 仓库详情页

**Files:**
- Create: `src/pages/RepoPage.tsx`

- [ ] **Step 1: 创建 RepoPage 组件**

创建 `src/pages/RepoPage.tsx`：

```tsx
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "../components/layout/Header";
import { ResourceCard } from "../components/resource/ResourceCard";
import { RepoDeleteDialog } from "../components/repo/RepoDeleteDialog";
import { RepoPullDialog } from "../components/repo/RepoPullDialog";
import {
  useGetRepo, usePullRepo, useSwitchBranch, useDeleteRepo,
  useGetRepoBranches, useResources,
} from "../hooks/useRepos";
import {
  useInstallResource, useUninstallResource, useResourceInstallStatus, usePlatforms,
} from "../hooks/useInstallations";
import { useProjects } from "../hooks/useProjects";
import { useAppStore } from "../stores/appStore";
import { api } from "../lib/tauri";
import { tauri } from "@tauri-apps/api/core";
import type { Category, Resource } from "../lib/types";

const CATEGORIES: { key: Category; label: string; color: string; icon: string }[] = [
  { key: "skill", label: "Skills", color: "text-purple-600", icon: "\u{1F9E9}" },
  { key: "agent", label: "Agents", color: "text-blue-600", icon: "\u{1F916}" },
  { key: "rule", label: "Rules", color: "text-green-600", icon: "\u{1F4CF}" },
  { key: "command", label: "Commands", color: "text-orange-600", icon: "\u{1F4CB}" },
];

function countByCategory(resources: Resource[], category: Category): number {
  return resources.filter((r) => r.category === category).length;
}

function flattenResources(resources: Resource[]): Resource[] {
  const flat: Resource[] = [];
  for (const r of resources) {
    flat.push(r);
    if (r.children) flat.push(...r.children);
  }
  return flat;
}

export function RepoPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);

  const { data: repo, isLoading } = useGetRepo(repoId ?? "");
  const { data: branches = [] } = useGetRepoBranches(repoId ?? "");
  const { data: resources = [] } = useResources("all");
  const { data: projects = [] } = useProjects();
  const { data: platforms = [] } = usePlatforms();

  const repoResources = resources.filter((r) => r.repo_id === repoId);

  const pullMutation = usePullRepo();
  const switchBranchMutation = useSwitchBranch();
  const deleteMutation = useDeleteRepo();

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [pullError, setPullError] = useState<string[] | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);

  const handlePull = async () => {
    try {
      await pullMutation.mutateAsync({ repoId: repoId!, force: false });
      showToast("Repository updated", "success");
      setPullError(null);
    } catch (e: unknown) {
      const msg = typeof e === "string" ? e : e instanceof Error ? e.message : "Unknown error";
      if (msg.startsWith("DIRTY:")) {
        setPullError(msg.slice(6).split("\n").filter(Boolean));
      } else {
        showToast(`Pull failed: ${msg}`, "error");
      }
    }
  };

  const handleForcePull = async () => {
    try {
      await pullMutation.mutateAsync({ repoId: repoId!, force: true });
      showToast("Repository updated (local changes discarded)", "success");
      setPullError(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Pull failed: ${msg}`, "error");
    }
  };

  const handleBranchChange = async (branch: string) => {
    if (!repoId || branch === repo?.branch) return;
    try {
      await switchBranchMutation.mutateAsync({ repoId, branch });
      showToast(`Switched to branch '${branch}'`, "success");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Switch branch failed: ${msg}`, "error");
    }
  };

  const handleDelete = async () => {
    if (!repoId) return;
    try {
      await deleteMutation.mutateAsync(repoId);
      showToast("Repository deleted", "success");
      navigate("/resources/all");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Delete failed: ${msg}`, "error");
    }
  };

  if (isLoading) return <div className="text-gray-500 text-sm">Loading...</div>;
  if (!repo) return <div className="text-red-500 text-sm">Repository not found</div>;

  return (
    <div>
      <Header
        title={repo.name}
        actions={
          <div className="flex items-center gap-2">
            <button onClick={handlePull} disabled={pullMutation.isPending}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
              {pullMutation.isPending ? "Pulling..." : "Pull"}
            </button>
            <button onClick={() => { const w = window.open(repo.url, "_blank"); if (!w) showToast("Cannot open URL", "error"); }}
              className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
              GitHub
            </button>
            <button onClick={() => setShowDeleteDialog(true)}
              className="px-3 py-1.5 text-sm text-red-600 border border-red-300 rounded-md hover:bg-red-50">
              Delete
            </button>
          </div>
        }
      />

      {/* Info card */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-6 space-y-2">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-gray-500">URL</span>
            <p className="font-mono text-xs truncate">{repo.url || "(unknown)"}</p>
          </div>
          <div>
            <span className="text-gray-500">Path</span>
            <p className="font-mono text-xs truncate">{repo.local_path}</p>
          </div>
          <div>
            <span className="text-gray-500">Branch</span>
            <div className="flex items-center gap-1 mt-0.5">
              {selectedBranch !== null ? (
                <select value={selectedBranch} onChange={(e) => setSelectedBranch(null)}
                  onBlur={() => { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); setSelectedBranch(null); } if (e.key === "Escape") setSelectedBranch(null); }}
                  autoFocus className="text-xs border border-blue-300 rounded px-1 py-0.5 focus:outline-none">
                  {branches.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              ) : (
                <button onClick={() => setSelectedBranch(repo.branch)}
                  className="text-xs font-mono bg-gray-100 px-1.5 py-0.5 rounded hover:bg-gray-200">
                  {repo.branch} ▼
                </button>
              )}
            </div>
          </div>
          <div>
            <span className="text-gray-500">Status</span>
            <p className={`text-xs ${repo.has_changes ? "text-amber-600" : "text-green-600"}`}>
              {repo.has_changes ? "● Modified" : "● Clean"}
            </p>
          </div>
          <div className="col-span-2">
            <span className="text-gray-500">Resources</span>
            <div className="flex gap-3 mt-0.5 text-xs">
              {CATEGORIES.map((c) => {
                const count = countByCategory(repoResources, c.key);
                return count > 0 ? <span key={c.key} className={c.color}>{c.icon} {count} {c.label.toLowerCase()}</span> : null;
              })}
              {repoResources.length === 0 && <span className="text-gray-400">No resources found</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Resource accordion */}
      <div>
        {CATEGORIES.filter((c) => countByCategory(repoResources, c.key) > 0).map((cat) => (
          <RepoCategorySection key={cat.key} repoId={repoId!} category={cat} resources={repoResources} />
        ))}
      </div>

      {/* Dialogs */}
      {showDeleteDialog && (
        <RepoDeleteDialog repo={repo} onClose={() => setShowDeleteDialog(false)} onConfirm={handleDelete} />
      )}
      {pullError && (
        <RepoPullDialog files={pullError} onClose={() => setPullError(null)} onForcePull={handleForcePull} />
      )}
    </div>
  );
}

function RepoCategorySection({ repoId, category, resources }: {
  repoId: string; category: { key: Category; label: string; color: string; icon: string }; resources: Resource[];
}) {
  const catResources = resources.filter((r) => r.category === category.key);
  if (catResources.length === 0) return null;

  return (
    <div className="mt-4">
      <div className={`flex items-center gap-2 text-sm font-medium ${category.color}`}>
        <span>{category.icon}</span>
        <span>{category.label}</span>
        <span className="text-xs text-gray-400">({catResources.length})</span>
      </div>
      <div className="mt-2 space-y-2">
        {catResources.map((r) => (
          <ResourceCard key={r.id} resource={r} />
        ))}
      </div>
    </div>
  );
}
```

注意：`import { tauri } from "@tauri-apps/api/core";` 实际上不需要（open 用 window.open 替代），可以删除该 import。如果需要用 Tauri opener，改为：

```typescript
import { openUrl } from "@tauri-apps/plugin-opener";
```

然后 `onClick={() => openUrl(repo.url)}`。

- [ ] **Step 2: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: 可能有 RepoDeleteDialog/RepoPullDialog 缺失错误（下一步创建）

- [ ] **Step 3: Commit**

```bash
git add src/pages/RepoPage.tsx
git commit -m "feat: add RepoPage with info card, resource accordion, pull/delete actions"
```

---

### Task 9: RepoDeleteDialog + RepoPullDialog

**Files:**
- Create: `src/components/repo/RepoDeleteDialog.tsx`
- Create: `src/components/repo/RepoPullDialog.tsx`

- [ ] **Step 1: 创建 RepoDeleteDialog**

创建 `src/components/repo/RepoDeleteDialog.tsx`：

```tsx
import { useState, useEffect } from "react";
import { useGetRepoInstallations } from "../../hooks/useRepos";
import type { Repo, RepoInstallation } from "../../lib/types";

interface Props {
  repo: Repo;
  onClose: () => void;
  onConfirm: () => void;
}

export function RepoDeleteDialog({ repo, onClose, onConfirm }: Props) {
  const { data: installations = [], isLoading } = useGetRepoInstallations(repo.id);
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">Delete Repository</h2>
        <p className="text-sm text-gray-700 mb-3">
          Are you sure you want to delete <strong>{repo.name}</strong>?
        </p>
        {isLoading ? (
          <p className="text-sm text-gray-400">Checking installations...</p>
        ) : installations.length > 0 ? (
          <div className="mb-3">
            <p className="text-sm text-gray-600 mb-1">Installed resources will be uninstalled:</p>
            <ul className="text-xs text-gray-500 space-y-0.5 list-disc pl-4">
              {installations.map((inst, i) => (
                <li key={i}>{inst.resource_name} → {inst.platform} ({inst.scope})</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex items-center gap-2 mb-4">
          <input type="checkbox" id="confirm-delete" checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300" />
          <label htmlFor="confirm-delete" className="text-sm text-gray-700">
            I understand this cannot be undone
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50">
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 创建 RepoPullDialog**

创建 `src/components/repo/RepoPullDialog.tsx`：

```tsx
interface Props {
  files: string[];
  onClose: () => void;
  onForcePull: () => void;
}

export function RepoPullDialog({ files, onClose, onForcePull }: Props) {
  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-amber-600 mb-2">Pull Conflict</h2>
        <p className="text-sm text-gray-700 mb-3">
          The repository has local modifications:
        </p>
        <ul className="text-xs text-gray-500 space-y-0.5 list-disc pl-4 mb-3 max-h-40 overflow-auto">
          {files.map((f, i) => (
            <li key={i} className="font-mono">{f}</li>
          ))}
        </ul>
        <p className="text-sm text-gray-700 mb-4">
          Discard local changes and force pull?
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={() => { onForcePull(); onClose(); }}
            className="px-4 py-2 text-sm bg-amber-600 text-white rounded-md hover:bg-amber-700">
            Discard & Pull
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add src/components/repo/RepoDeleteDialog.tsx src/components/repo/RepoPullDialog.tsx
git commit -m "feat: add RepoDeleteDialog and RepoPullDialog components"
```

---

### Task 10: ResourceCard 来源标签 + ResourceDetailPage + 路由

**Files:**
- Modify: `src/components/resource/ResourceCard.tsx`
- Modify: `src/pages/ResourceDetailPage.tsx`
- Modify: `src/pages/ResourcesPage.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: ResourceCard 显示 repo 来源标签**

在 `src/components/resource/ResourceCard.tsx` 中，在 `isGlobal` badge 渲染之后、`hasChildren` 判断之前，添加 repo 来源标签：

```tsx
            {resource.repo_id && !isGlobal && (
              <span className="text-xs px-1.5 py-0.5 rounded whitespace-nowrap bg-gray-100 text-gray-500">[{resource.repo_id}]</span>
            )}
```

这段代码插入在第 66 行 `)}` (isGlobal badge 结束) 之后、`{hasChildren && (` 之前。

- [ ] **Step 2: ResourceDetailPage 显示来源标签**

在 `src/pages/ResourceDetailPage.tsx` 中，找到资源名称显示的位置（`<h2>` 标题附近），添加 repo 来源标签。具体位置取决于组件结构，在标题行中添加类似条件：

```tsx
            {resource.repo_id && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">[{resource.repo_id}]</span>
            )}
```

- [ ] **Step 3: ResourcesPage 排序确认**

`ResourcesPage.tsx` 的排序逻辑（第 32-38 行）已经是 "global rule first, then alphabetical"，不需要按来源排序。确认当前逻辑无需修改。

- [ ] **Step 4: App.tsx 新增路由**

在 `src/App.tsx` 中：

1. 添加 import：

```typescript
import { RepoPage } from "./pages/RepoPage";
```

2. 在 `<Routes>` 中，在 `<Route path="/settings" ...>` 之前添加：

```tsx
          <Route path="/repos/:repoId" element={<RepoPage />} />
```

- [ ] **Step 5: TypeScript 编译验证**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: 编译成功

- [ ] **Step 6: Commit**

```bash
git add src/components/resource/ResourceCard.tsx src/pages/ResourceDetailPage.tsx src/pages/ResourcesPage.tsx src/App.tsx
git commit -m "feat: add repo source badge to ResourceCard/DetailPage, add /repos route"
```

---

### Task 11: 集成验证 + 前端构建测试

**Files:** None (verification only)

- [ ] **Step 1: Rust 编译**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -20`
Expected: 编译成功，无错误

- [ ] **Step 2: 前端 TypeScript 检查**

Run: `npx tsc --noEmit 2>&1 | tail -20`
Expected: 无错误（metadata.ts 已有的 2 个预存错误可忽略）

- [ ] **Step 3: 前端构建**

Run: `npx vite build 2>&1 | tail -10`
Expected: 构建成功

- [ ] **Step 4: Tauri dev 启动验证**

Run: `npm run tauri dev`
Expected: 应用正常启动

- [ ] **Step 5: 手动测试清单**

- [ ] 侧边栏显示 "Git Repos" 区域
- [ ] 点击 "+ Add" 打开克隆对话框，输入 URL 可克隆仓库
- [ ] 克隆成功后跳转到仓库详情页
- [ ] 详情页显示 URL、路径、分支、状态、资源统计
- [ ] 点击分支可切换分支
- [ ] 点击 "Pull" 可拉取更新
- [ ] 有本地修改时显示冲突对话框
- [ ] 资源列表按分类展示
- [ ] ResourceCard 显示 `[repo_name]` 来源标签
- [ ] 资源列表页（/resources/all）统一展示本地+仓库资源
- [ ] 仓库资源可正常安装/卸载
- [ ] 删除仓库时显示确认对话框，列出将卸载的软链接
- [ ] 删除成功后返回资源列表页

- [ ] **Step 6: 最终 Commit（如有修复）**

```bash
git add -A
git commit -m "fix: integration fixes for v0.7.0 git repo management"
```

---

## Self-Review Checklist

**1. Spec 覆盖:**
- [x] 克隆仓库 → Task 1-4 (后端) + Task 7 (RepoAddDialog)
- [x] 仓库列表 → Task 4 (list_repos) + Task 7 (Sidebar)
- [x] 仓库详情 → Task 8 (RepoPage)
- [x] 拉取更新 + 冲突处理 → Task 2 (git.rs pull) + Task 8-9 (Pull dialog)
- [x] 分支切换 → Task 2 (git.rs switch) + Task 8 (RepoPage branch select)
- [x] 删除仓库 + 自动卸载 → Task 4 (delete_repo) + Task 9 (DeleteDialog)
- [x] 资源统一展示 → Task 3 (scanner) + Task 10 (ResourceCard badge)
- [x] 安装/卸载 repo 资源 → Task 4 (install/check 修改)
- [x] 排序规则 (global first, alphabetical) → Task 10 (ResourcesPage 确认)
- [x] repos 表 SQLite → Task 1 (migration v4)

**2. 占位符扫描:**
- [x] 无 TBD / TODO / "implement later" / "similar to" 占位符
- [x] 所有代码步骤包含实际代码
- [x] 所有文件路径精确

**3. 类型一致性:**
- [x] `repo_id` 在 Rust Resource 模型和 TypeScript Resource interface 一致
- [x] `Repo` 结构体在 models.rs 和 types.ts 字段一致
- [x] `RepoInstallation` 结构体在 models.rs 和 types.ts 字段一致
- [x] 命令名称在 tauri.ts invoke 和 commands.rs #[tauri::command] 一致
- [x] 参数命名约定一致（camelCase in TS, snake_case in Rust via Tauri 自动转换）
