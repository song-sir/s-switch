# Local Repo Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow users to register local directories as resource repositories in S-Switch (in addition to cloning remote repos).

**Architecture:** Extend the existing `Repo` model with a `repo_type` field ("clone" | "local"). Add a new `register_local_repo` backend command. Modify `list_repos` to use SQLite as the primary data source. Modify `RepoAddDialog` to accept both URLs and local paths (with a Browse button). Adjust `RepoPage` and `RepoDeleteDialog` to handle local repos (no pull/branch, no directory deletion).

**Tech Stack:** Tauri 2.x (Rust), React 18, TypeScript, SQLite (tauri-plugin-sql), git2 crate

---

### Task 1: Add `repo_type` field to Repo model

**Files:**
- Modify: `src-tauri/src/models.rs:131-141`
- Modify: `src/lib/types.ts:99-109`

- [ ] **Step 1: Add `repo_type` to Rust Repo struct**

In `src-tauri/src/models.rs`, add `repo_type` field to the `Repo` struct after `created_at`:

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
    pub changed_files: Vec<String>,
    pub created_at: String,
    #[serde(default = "default_repo_type")]
    pub repo_type: String,
}

fn default_repo_type() -> String {
    "clone".to_string()
}
```

- [ ] **Step 2: Update `build_repo` in git.rs to include `repo_type`**

In `src-tauri/src/git.rs`, update `build_repo` to accept and pass through `repo_type`:

```rust
pub fn build_repo(id: &str, name: &str, url: &str, local_path: &Path, repo_type: &str) -> Result<Repo, AppError> {
    let repo = open_repo(local_path)?;
    let branch = get_current_branch(&repo)?;
    let (has_changes, changed_files) = get_status(&repo)?;
    let last_sync = read_last_sync(local_path);
    Ok(Repo {
        id: id.to_string(),
        name: name.to_string(),
        url: url.to_string(),
        local_path: local_path.to_string_lossy().to_string(),
        branch,
        last_sync,
        has_changes,
        changed_files,
        created_at: String::new(),
        repo_type: repo_type.to_string(),
    })
}
```

- [ ] **Step 3: Update all callers of `build_repo` in commands.rs**

In `src-tauri/src/commands.rs`, update the three call sites to pass `"clone"` as the `repo_type` parameter:

1. `clone_repo` command (~line 579-584):
```rust
let repo = crate::git::build_repo(&repo_name, &repo_name, &url, &local_path, "clone").map_err(|e| e.to_string())?;
```

2. `list_repos` command (~line 603-604):
```rust
let repo = crate::git::build_repo(&id, &name, &url, &path, "clone").map_err(|e| e.to_string())?;
```

3. `get_repo` command (~line 618):
```rust
crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
```

4. `pull_repo` command (~line 648):
```rust
crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
```

5. `switch_branch` command (~line 664):
```rust
crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
```

- [ ] **Step 4: Verify Rust compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully (may have warnings about unused imports, that's fine).

- [ ] **Step 5: Add `repo_type` to TypeScript Repo interface**

In `src/lib/types.ts`, update the `Repo` interface:

```typescript
export interface Repo {
  id: string;
  name: string;
  url: string;
  local_path: string;
  branch: string;
  last_sync: string | null;
  has_changes: boolean;
  changed_files: string[];
  created_at: string;
  repo_type: "clone" | "local";
}
```

- [ ] **Step 6: Verify TypeScript compilation**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No new type errors (pre-existing errors in metadata.ts are OK).

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/models.rs src-tauri/src/git.rs src-tauri/src/commands.rs src/lib/types.ts
git commit -m "feat: add repo_type field to Repo model (clone | local)"
```

---

### Task 2: SQLite migration v5 — add `repo_type` column

**Files:**
- Modify: `src-tauri/src/db.rs:68-84`

- [ ] **Step 1: Add migration v5**

In `src-tauri/src/db.rs`, add a new migration after the v4 migration:

```rust
Migration {
    version: 5,
    description: "add_repo_type",
    sql: "ALTER TABLE repos ADD COLUMN repo_type TEXT NOT NULL DEFAULT 'clone';",
    kind: MigrationKind::Up,
},
```

- [ ] **Step 2: Verify compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -20`
Expected: Compiles successfully.

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/db.rs
git commit -m "feat: add SQLite migration v5 for repo_type column"
```

---

### Task 3: Backend — `register_local_repo` command + `build_local_repo` helper

**Files:**
- Modify: `src-tauri/src/git.rs`
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add `build_local_repo` to git.rs**

In `src-tauri/src/git.rs`, add a function that builds a Repo from a local path without requiring git2 (but uses it if `.git` exists):

```rust
/// Build a Repo model from a local directory path (may or may not be a git repo)
pub fn build_local_repo(id: &str, name: &str, path: &Path) -> Result<Repo, AppError> {
    let canonical = path.canonicalize().map_err(|e| AppError::Io(format!("Cannot resolve path: {}", e)))?;
    let path_str = canonical.to_string_lossy().to_string();

    if canonical.join(".git").exists() {
        // Has .git — use git2 to read status
        let repo = open_repo(&canonical)?;
        let branch = get_current_branch(&repo).unwrap_or_default();
        let (has_changes, changed_files) = get_status(&repo).unwrap_or((false, vec![]));
        Ok(Repo {
            id: id.to_string(),
            name: name.to_string(),
            url: path_str,
            local_path: path_str,
            branch,
            last_sync: None,
            has_changes,
            changed_files,
            created_at: String::new(),
            repo_type: "local".to_string(),
        })
    } else {
        // No .git — basic info only
        Ok(Repo {
            id: id.to_string(),
            name: name.to_string(),
            url: path_str.clone(),
            local_path: path_str,
            branch: String::new(),
            last_sync: None,
            has_changes: false,
            changed_files: vec![],
            created_at: String::new(),
            repo_type: "local".to_string(),
        })
    }
}
```

- [ ] **Step 2: Add `register_local_repo` command in commands.rs**

In `src-tauri/src/commands.rs`, add the new command before the `clone_repo` function:

```rust
#[tauri::command]
pub fn register_local_repo(
    state: State<'_, AppState>,
    path: String,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // Expand ~ and resolve to absolute path
    let expanded = platform::expand_tilde(&path);
    let canonical = expanded.canonicalize().map_err(|e| format!("Invalid path '{}': {}", path, e))?;

    if !canonical.is_dir() {
        return Err(format!("Path is not a directory: {}", path));
    }

    // Extract name from directory name
    let name = canonical
        .file_name()
        .ok_or("Cannot extract directory name from path")?
        .to_string_lossy()
        .to_string();

    // Check for name collision (scan both repos/ dir and existing clone repos on disk)
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    if repos_dir.join(&name).exists() {
        return Err(format!("Repository '{}' already exists in repos directory", name));
    }

    // Build the Repo model
    let repo = crate::git::build_local_repo(&name, &name, &canonical).map_err(|e| e.to_string())?;

    Ok(Repo {
        created_at: chrono::Utc::now().to_rfc3339(),
        ..repo
    })
}
```

- [ ] **Step 3: Register the new command in lib.rs**

In `src-tauri/src/lib.rs`, add `commands::register_local_repo` to the `invoke_handler` list, right after `commands::clone_repo`:

```rust
// Git repo commands
commands::clone_repo,
commands::register_local_repo,
commands::list_repos,
```

- [ ] **Step 4: Verify compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/git.rs src-tauri/src/commands.rs src-tauri/src/lib.rs
git commit -m "feat: add register_local_repo command and build_local_repo helper"
```

---

### Task 4: Backend — modify `list_repos` to include local repos

**Files:**
- Modify: `src-tauri/src/commands.rs:588-609`

- [ ] **Step 1: Add `register_local_repo` to the `use` imports if needed**

No new imports needed — `platform` and `crate::git` are already imported.

- [ ] **Step 2: Modify `list_repos` to include local repos from repos/ dir scan**

Replace the existing `list_repos` function in `commands.rs`:

```rust
#[tauri::command]
pub fn list_repos(state: State<'_, AppState>) -> Result<Vec<Repo>, String> {
    let config = state.config.lock().unwrap();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");

    // Collect clone repos (directories with .git under repos/)
    let mut repos: Vec<Repo> = Vec::new();
    if repos_dir.exists() {
        let entries = std::fs::read_dir(&repos_dir).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.is_dir() && path.join(".git").exists() {
                let name = path.file_name().unwrap().to_string_lossy().to_string();
                let id = name.clone();
                let url = get_remote_url(&path).unwrap_or_default();
                let repo =
                    crate::git::build_repo(&id, &name, &url, &path, "clone").map_err(|e| e.to_string())?;
                repos.push(repo);
            }
        }
    }

    Ok(repos)
}
```

**Note:** This keeps the existing directory-scan approach for clone repos. Local repos registered via `register_local_repo` are ephemeral (only returned from the command, not persisted to disk in this MVP). The `list_repos` only returns clone repos from disk. Local repos will be handled by the frontend's `useRepos` query combining both sources in Task 8.

**Correction — simpler approach:** Since we're not using SQLite for repos (per the existing architecture), and local repos don't live under `repos/`, we need a way to persist them. The simplest approach: **local repos also go into `repos/` directory as symlinks**. This way `list_repos` naturally discovers them.

Wait — the design says local repos are "direct references, not copies". The scanner checks `path.join(".git").exists()` which won't match a symlink to a non-git directory. Let me adjust.

- [ ] **Step 3: Adjust approach — local repos stored as data, not scanned**

Given the constraint that local repos don't live under `repos/`, we need a lightweight persistence mechanism. The simplest: **save a local repos manifest file** at `~/.s-switch/repos/local_repos.json`.

Actually, we already have the `repos` SQLite table from migration v4. Let's use it for local repos only (clone repos stay filesystem-scanned for backwards compatibility). This keeps the change minimal.

- [ ] **Step 4: Final `list_repos` implementation**

Replace `list_repos` in `commands.rs` with this version that combines filesystem clone repos with SQLite local repos:

```rust
#[tauri::command]
pub fn list_repos(state: State<'_, AppState>) -> Result<Vec<Repo>, String> {
    let config = state.config.lock().unwrap();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");

    // 1. Clone repos from filesystem scan
    let mut repos: Vec<Repo> = Vec::new();
    if repos_dir.exists() {
        let entries = std::fs::read_dir(&repos_dir).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.is_dir() && path.join(".git").exists() {
                let name = path.file_name().unwrap().to_string_lossy().to_string();
                let id = name.clone();
                let url = get_remote_url(&path).unwrap_or_default();
                let repo =
                    crate::git::build_repo(&id, &name, &url, &path, "clone").map_err(|e| e.to_string())?;
                repos.push(repo);
            }
        }
    }

    Ok(repos)
}
```

**Wait** — we need SQLite access in commands.rs for local repos. Currently commands.rs doesn't import or use the SQL plugin. The SQL operations are done from the frontend via `@tauri-apps/plugin-sql`. This is a significant constraint.

**Revised approach:** Instead of adding SQLite access to Rust, persist local repos in a simple JSON file: `~/.s-switch/repos/local_repos.json`.

- [ ] **Step 5: Add `LOCAL_REPOS_PATH` helper and `LocalRepoEntry` struct**

Add to `commands.rs` (top of file, after imports):

```rust
use std::path::PathBuf;

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct LocalRepoEntry {
    name: String,
    path: String,
    created_at: String,
}
```

Add helper functions at the bottom of `commands.rs` (after `get_remote_url`):

```rust
fn local_repos_path(repo_base: &str) -> PathBuf {
    crate::platform::expand_tilde(repo_base).join("repos").join("local_repos.json")
}

fn load_local_repos(repo_base: &str) -> Vec<LocalRepoEntry> {
    let path = local_repos_path(repo_base);
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_local_repos(repo_base: &str, entries: &[LocalRepoEntry]) -> Result<(), String> {
    let path = local_repos_path(repo_base);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(entries).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())
}
```

- [ ] **Step 6: Update `register_local_repo` to persist to JSON**

Replace the `register_local_repo` command (from Task 3, Step 2) with this version that persists:

```rust
#[tauri::command]
pub fn register_local_repo(
    state: State<'_, AppState>,
    path: String,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // Expand ~ and resolve to absolute path
    let expanded = platform::expand_tilde(&path);
    let canonical = expanded.canonicalize().map_err(|e| format!("Invalid path '{}': {}", path, e))?;

    if !canonical.is_dir() {
        return Err(format!("Path is not a directory: {}", path));
    }

    // Extract name from directory name
    let name = canonical
        .file_name()
        .ok_or("Cannot extract directory name from path")?
        .to_string_lossy()
        .to_string();

    // Check for name collision
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    if repos_dir.join(&name).exists() {
        return Err(format!("Repository '{}' already exists in repos directory", name));
    }

    // Check existing local repos for name collision
    let mut local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == name) {
        return Err(format!("Local repository '{}' is already registered", name));
    }

    // Check path collision (same path registered under different name)
    let path_str = canonical.to_string_lossy().to_string();
    if local_entries.iter().any(|e| e.path == path_str) {
        return Err(format!("Path '{}' is already registered", path));
    }

    // Persist
    let created_at = chrono::Utc::now().to_rfc3339();
    local_entries.push(LocalRepoEntry {
        name: name.clone(),
        path: path_str.clone(),
        created_at: created_at.clone(),
    });
    save_local_repos(&config.repo_path, &local_entries)?;

    // Build response
    let repo = crate::git::build_local_repo(&name, &name, &canonical).map_err(|e| e.to_string())?;
    Ok(Repo {
        created_at,
        ..repo
    })
}
```

- [ ] **Step 7: Update `list_repos` to include local repos from JSON**

Replace `list_repos`:

```rust
#[tauri::command]
pub fn list_repos(state: State<'_, AppState>) -> Result<Vec<Repo>, String> {
    let config = state.config.lock().unwrap();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    let mut repos: Vec<Repo> = Vec::new();

    // 1. Clone repos from filesystem
    if repos_dir.exists() {
        let entries = std::fs::read_dir(&repos_dir).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.is_dir() && path.join(".git").exists() {
                let name = path.file_name().unwrap().to_string_lossy().to_string();
                let id = name.clone();
                let url = get_remote_url(&path).unwrap_or_default();
                let repo =
                    crate::git::build_repo(&id, &name, &url, &path, "clone").map_err(|e| e.to_string())?;
                repos.push(repo);
            }
        }
    }

    // 2. Local repos from JSON manifest
    let local_entries = load_local_repos(&config.repo_path);
    for entry in &local_entries {
        let local_path = std::path::Path::new(&entry.path);
        if !local_path.exists() {
            continue; // Skip stale entries (path no longer exists)
        }
        match crate::git::build_local_repo(&entry.name, &entry.name, local_path) {
            Ok(mut repo) => {
                repo.created_at = entry.created_at.clone();
                repos.push(repo);
            }
            Err(_) => {
                // Path exists but can't be read — still show basic info
                repos.push(Repo {
                    id: entry.name.clone(),
                    name: entry.name.clone(),
                    url: entry.path.clone(),
                    local_path: entry.path.clone(),
                    branch: String::new(),
                    last_sync: None,
                    has_changes: false,
                    changed_files: vec![],
                    created_at: entry.created_at.clone(),
                    repo_type: "local".to_string(),
                });
            }
        }
    }

    Ok(repos)
}
```

- [ ] **Step 8: Verify compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully.

- [ ] **Step 9: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat: persist local repos in JSON manifest, list_repos returns both types"
```

---

### Task 5: Backend — modify `get_repo`, `pull_repo`, `switch_branch`, `delete_repo` for `repo_type`

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: Modify `get_repo` to support local repos**

Replace the existing `get_repo` function:

```rust
#[tauri::command]
pub fn get_repo(state: State<'_, AppState>, repo_id: String) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // First check if it's a local repo
    let local_entries = load_local_repos(&config.repo_path);
    if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
        let local_path = std::path::Path::new(&entry.path);
        if !local_path.exists() {
            return Err(format!("Local repository '{}' path no longer exists: {}", repo_id, entry.path));
        }
        match crate::git::build_local_repo(&repo_id, &entry.name, local_path) {
            Ok(mut repo) => {
                repo.created_at = entry.created_at.clone();
                Ok(repo)
            }
            Err(_) => {
                // Fallback basic info
                Ok(Repo {
                    id: repo_id.clone(),
                    name: entry.name.clone(),
                    url: entry.path.clone(),
                    local_path: entry.path.clone(),
                    branch: String::new(),
                    last_sync: None,
                    has_changes: false,
                    changed_files: vec![],
                    created_at: entry.created_at.clone(),
                    repo_type: "local".to_string(),
                })
            }
        }
    } else {
        // Clone repo: look in repos/ directory
        let local_path = platform::expand_tilde(&config.repo_path)
            .join("repos")
            .join(&repo_id);
        if !local_path.exists() {
            return Err(format!("Repository '{}' not found", repo_id));
        }
        let url = get_remote_url(&local_path).unwrap_or_default();
        crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
    }
}
```

- [ ] **Step 2: Modify `pull_repo` to reject local repos**

Add a guard at the top of the existing `pull_repo` function:

```rust
#[tauri::command]
pub fn pull_repo(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    repo_id: String,
    force: bool,
) -> Result<Repo, String> {
    // Reject local repos
    let config = state.config.lock().unwrap();
    let local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == repo_id) {
        return Err("Pull is not supported for local repositories".to_string());
    }
    // ... rest of existing pull_repo logic unchanged ...
}
```

- [ ] **Step 3: Modify `switch_branch` to reject local repos**

Add a guard at the top of the existing `switch_branch` function:

```rust
#[tauri::command]
pub fn switch_branch(
    state: State<'_, AppState>,
    repo_id: String,
    branch: String,
) -> Result<Repo, String> {
    // Reject local repos
    let config = state.config.lock().unwrap();
    let local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == repo_id) {
        return Err("Branch switching is not supported for local repositories".to_string());
    }
    // ... rest of existing switch_branch logic unchanged ...
}
```

- [ ] **Step 4: Modify `delete_repo` to handle local repos**

Replace the existing `delete_repo` function:

```rust
#[tauri::command]
pub fn delete_repo(state: State<'_, AppState>, repo_id: String) -> Result<(), String> {
    let config = state.config.lock().unwrap();

    // Determine if this is a local or clone repo
    let local_entries = load_local_repos(&config.repo_path);
    if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
        // Local repo: uninstall symlinks only, don't delete directory
        let local_path = std::path::Path::new(&entry.path);
        if local_path.exists() {
            let repo_resources =
                scanner::scan_repo_resources(local_path, &repo_id).map_err(|e| e.to_string())?;
            for resource in &repo_resources {
                for (_pid, pconfig) in &config.platforms {
                    let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
                    if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                        continue;
                    }
                    let sub_path = platform::sub_path_from_rel(&resource.rel_path);
                    let source = local_path.join(&resource.rel_path);
                    let user_target = if is_global {
                        platform::resolve_global_rule_target(pconfig, "user", None)
                            .map_err(|e| e.to_string())?
                    } else {
                        platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                            .map_err(|e| e.to_string())?
                    };
                    if matches!(
                        symlink::check_target(&user_target, &source),
                        symlink::LinkCheck::AlreadyLinked
                    ) {
                        let _ = symlink::remove_link(&user_target);
                    }
                }
            }
        }
        // Remove from local_repos.json
        let updated: Vec<LocalRepoEntry> = local_entries.iter().filter(|e| e.name != repo_id).cloned().collect();
        save_local_repos(&config.repo_path, &updated)?;
        return Ok(());
    }

    // Clone repo: existing logic (uninstall symlinks + delete directory)
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);

    let repo_resources =
        scanner::scan_repo_resources(&local_path, &repo_id).map_err(|e| e.to_string())?;
    for resource in &repo_resources {
        for (_pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }
            let sub_path = platform::sub_path_from_rel(&resource.rel_path);
            let source = local_path.join(&resource.rel_path);
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None)
                    .map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                    .map_err(|e| e.to_string())?
            };
            if matches!(
                symlink::check_target(&user_target, &source),
                symlink::LinkCheck::AlreadyLinked
            ) {
                let _ = symlink::remove_link(&user_target);
            }
        }
    }

    std::fs::remove_dir_all(&local_path).map_err(|e| e.to_string())?;
    Ok(())
}
```

- [ ] **Step 5: Modify `get_repo_installations` to support local repos**

Update `get_repo_installations` to also look up local repo paths:

```rust
#[tauri::command]
pub fn get_repo_installations(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<Vec<RepoInstallation>, String> {
    let config = state.config.lock().unwrap();

    // Resolve local path
    let local_path = {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
            std::path::PathBuf::from(&entry.path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(&repo_id)
        }
    };

    let repo_resources =
        scanner::scan_repo_resources(&local_path, &repo_id).map_err(|e| e.to_string())?;
    let mut installations = Vec::new();
    for resource in &repo_resources {
        let sub_path = platform::sub_path_from_rel(&resource.rel_path);
        let source = local_path.join(&resource.rel_path);
        for (pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None)
                    .map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                    .map_err(|e| e.to_string())?
            };
            if matches!(
                symlink::check_target(&user_target, &source),
                symlink::LinkCheck::AlreadyLinked
            ) {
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
```

- [ ] **Step 6: Verify compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully.

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat: modify repo commands to handle local repos (reject pull/branch, no dir delete)"
```

---

### Task 6: Backend — scanner supports local repo resource paths

**Files:**
- Modify: `src-tauri/src/commands.rs:17-36` (scan_category)
- Modify: `src-tauri/src/commands.rs:39-62` (refresh_category)
- Modify: `src-tauri/src/scanner.rs:246-272` (scan_all_with_repos)

- [ ] **Step 1: Update `scan_all_with_repos` to include local repos**

Replace `scan_all_with_repos` in `scanner.rs`:

```rust
/// Scan all local + repo resources. Returns combined list.
pub fn scan_all_with_repos(base_path: &str) -> Result<Vec<Resource>, AppError> {
    let mut all = Vec::new();

    // 1. Scan local resources
    for cat in &["skill", "agent", "rule", "command"] {
        let resources = scan_category_dir(base_path, cat, None)?;
        all.extend(resources);
    }

    // 2. Scan clone repos directory
    let repos_dir = crate::platform::expand_tilde(base_path).join("repos");
    if repos_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&repos_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join(".git").exists() {
                    let repo_name = path.file_name().unwrap().to_string_lossy().to_string();
                    let repo_id = repo_name.clone();
                    let repo_resources = scan_repo_resources(&path, &repo_id)?;
                    all.extend(repo_resources);
                }
            }
        }
    }

    // 3. Scan local repos from manifest
    let local_repos_path = repos_dir.join("local_repos.json");
    if local_repos_path.exists() {
        if let Ok(content) = std::fs::read_to_string(&local_repos_path) {
            if let Ok(entries) = serde_json::from_str::<Vec<LocalRepoEntryInner>>(&content) {
                for entry in entries {
                    let local_path = std::path::Path::new(&entry.path);
                    if local_path.exists() {
                        let repo_resources = scan_repo_resources(local_path, &entry.name)?;
                        all.extend(repo_resources);
                    }
                }
            }
        }
    }

    Ok(all)
}
```

Add a helper struct at the top of `scanner.rs` (after imports):

```rust
#[derive(serde::Deserialize)]
struct LocalRepoEntryInner {
    name: String,
    #[allow(dead_code)]
    path: String,
    #[allow(dead_code)]
    created_at: String,
}
```

- [ ] **Step 2: Also update `scan_category` and `refresh_category` in commands.rs**

Both functions duplicate the repo-scanning logic. Update them to also scan local repos. Add a helper function to `commands.rs` to DRY this up:

```rust
/// Scan repos for a specific category, including local repos
fn scan_repos_for_category(config: &AppConfig, category: &str) -> Result<Vec<Resource>, String> {
    let mut resources = Vec::new();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");

    // Clone repos
    if repos_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&repos_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join(".git").exists() {
                    let repo_name = path.file_name().unwrap().to_string_lossy().to_string();
                    let repo_resources = scanner::scan_category_dir(
                        &path.to_string_lossy(), category, Some(&repo_name),
                    ).map_err(|e| e.to_string())?;
                    resources.extend(repo_resources);
                }
            }
        }
    }

    // Local repos
    let local_entries = load_local_repos(&config.repo_path);
    for entry in &local_entries {
        let local_path = std::path::Path::new(&entry.path);
        if local_path.exists() {
            let repo_resources = scanner::scan_category_dir(
                &entry.path, category, Some(&entry.name),
            ).map_err(|e| e.to_string())?;
            resources.extend(repo_resources);
        }
    }

    Ok(resources)
}
```

Then simplify `scan_category`:

```rust
#[tauri::command]
pub fn scan_category(state: State<'_, AppState>, category: String) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut resources = scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())?;
    resources.extend(scan_repos_for_category(&config, &category)?);
    Ok(resources)
}
```

And simplify `refresh_category` (identical logic):

```rust
#[tauri::command]
pub fn refresh_category(
    state: State<'_, AppState>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut resources = scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())?;
    resources.extend(scan_repos_for_category(&config, &category)?);
    Ok(resources)
}
```

- [ ] **Step 3: Update `install_resource` and `check_resource_installed` source path resolution**

These functions resolve the source path using `repo_name` → `repos/{repo_name}`. For local repos, the source path is the original local directory, not under `repos/`. Update the source resolution in both functions.

In `install_resource`, replace the source resolution block:

```rust
    let source = if let Some(ref repo) = repo_name {
        // Check if it's a local repo
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&resource_rel_path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(repo)
                .join(&resource_rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };
```

In `check_resource_installed`, same change for the source resolution block:

```rust
    let source = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&resource_rel_path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(repo)
                .join(&resource_rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };
```

Also update the same pattern in `preview_resource` and `save_resource_content`:

In `preview_resource`:

```rust
    let full_path = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&rel_path)
        } else {
            platform::expand_tilde(&config.repo_path).join("repos").join(repo).join(&rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&rel_path)
    };
```

In `save_resource_content`:

```rust
    let full_path = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&rel_path)
        } else {
            platform::expand_tilde(&config.repo_path).join("repos").join(repo).join(&rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&rel_path)
    };
```

- [ ] **Step 4: Update `get_project_installations` and `uninstall_all_project_resources` source resolution**

Both have the same pattern. Update each:

```rust
        let source = if let Some(ref repo_id) = resource.repo_id {
            let local_entries = load_local_repos(&config.repo_path);
            if let Some(entry) = local_entries.iter().find(|e| e.name == *repo_id) {
                std::path::PathBuf::from(&entry.path).join(&resource.rel_path)
            } else {
                base.join("repos").join(repo_id).join(&resource.rel_path)
            }
        } else {
            base.join(&resource.rel_path)
        };
```

- [ ] **Step 5: Verify compilation**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/scanner.rs
git commit -m "feat: scanner and resource operations support local repo paths"
```

---

### Task 7: Frontend — API wrapper and hooks for `registerLocalRepo`

**Files:**
- Modify: `src/lib/tauri.ts:40-54`
- Modify: `src/hooks/useRepos.ts`

- [ ] **Step 1: Add `registerLocalRepo` to tauri.ts**

In `src/lib/tauri.ts`, add after the `cloneRepo` line:

```typescript
  // Git repo commands
  cloneRepo: (url: string, name?: string) =>
    invoke<Repo>("clone_repo", { url, name: name ?? null }),
  registerLocalRepo: (path: string) =>
    invoke<Repo>("register_local_repo", { path }),
  listRepos: () => invoke<Repo[]>("list_repos"),
```

- [ ] **Step 2: Add `useRegisterLocalRepo` hook**

In `src/hooks/useRepos.ts`, add after `useCloneRepo`:

```typescript
export function useRegisterLocalRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => api.registerLocalRepo(path),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/tauri.ts src/hooks/useRepos.ts
git commit -m "feat: add registerLocalRepo API wrapper and hook"
```

---

### Task 8: Frontend — RepoAddDialog unified input + Browse button

**Files:**
- Modify: `src/components/repo/RepoAddDialog.tsx`

- [ ] **Step 1: Rewrite RepoAddDialog**

Replace the entire file with:

```tsx
import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useAppStore } from "../../stores/appStore";
import { useCloneRepo, useRegisterLocalRepo } from "../../hooks/useRepos";
import type { Repo } from "../../lib/types";

function isLocalPath(input: string): boolean {
  const trimmed = input.trim();
  return trimmed.startsWith("~/") || trimmed.startsWith("/") || trimmed.startsWith("./");
}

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
  const [input, setInput] = useState("");
  const [name, setName] = useState("");
  const [cloneProgress, setCloneProgress] = useState<{ received: number; total: number } | null>(null);
  const cloneMutation = useCloneRepo();
  const registerMutation = useRegisterLocalRepo();
  const isPending = cloneMutation.isPending || registerMutation.isPending;
  const showToast = useAppStore((s) => s.showToast);

  const isLocal = isLocalPath(input);

  useEffect(() => {
    if (input) setName(extractName(input));
  }, [input]);

  const handleBrowse = async () => {
    try {
      const selected = await open({ directory: true, multiple: false });
      if (selected) {
        setInput(selected as string);
      }
    } catch {
      // User cancelled
    }
  };

  const handleSubmit = async () => {
    if (!input.trim()) return;

    if (isLocal) {
      // Register local repo
      try {
        const repo = await registerMutation.mutateAsync(input.trim());
        showToast(`Local repository '${repo.name}' registered`, "success");
        onSuccess(repo);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
        showToast(`Register failed: ${msg}`, "error");
      }
    } else {
      // Clone remote repo
      setCloneProgress({ received: 0, total: 1 });
      const unlisten = await listen<{ received_bytes: number; total_bytes: number }>("clone-progress", (event) => {
        setCloneProgress({ received: event.payload.received_bytes, total: Math.max(event.payload.total_bytes, 1) });
      });
      try {
        const repo = await cloneMutation.mutateAsync({ url: input.trim(), name: name.trim() || undefined });
        showToast(`Repository '${repo.name}' cloned successfully`, "success");
        setCloneProgress(null);
        unlisten();
        onSuccess(repo);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
        showToast(`Clone failed: ${msg}`, "error");
        setCloneProgress(null);
        unlisten();
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Add Repository</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Git URL or Local Path *</label>
            <div className="flex gap-2">
              <input
                type="text" value={input} onChange={(e) => setInput(e.target.value)}
                placeholder="https://github.com/user/repo or ~/projects/my-skills"
                disabled={isPending}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              />
              <button onClick={handleBrowse} disabled={isPending}
                className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap">
                Browse
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Auto-extracted from input"
              disabled={isPending}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            />
          </div>
          {input.trim() && (
            <p className="text-xs text-gray-400">
              {isLocal ? "Will register as local reference (no copy)" : "Will clone to local storage"}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} disabled={isPending}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={handleSubmit} disabled={!input.trim() || isPending}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {isPending ? (isLocal ? "Registering..." : "Cloning...") : (isLocal ? "Register" : "Clone")}
          </button>
        </div>
        {cloneProgress && (
          <div className="mt-3">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Cloning...</span>
              <span>{Math.round((cloneProgress.received / cloneProgress.total) * 100)}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${Math.min((cloneProgress.received / cloneProgress.total) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compilation**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No new type errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/repo/RepoAddDialog.tsx
git commit -m "feat: RepoAddDialog supports both URL clone and local path registration"
```

---

### Task 9: Frontend — RepoPage adapts to `repo_type`

**Files:**
- Modify: `src/pages/RepoPage.tsx`

- [ ] **Step 1: Update RepoPage to conditionally show/hide elements based on `repo_type`**

Key changes to the `RepoPage` component:

1. Add `isLocal` derived variable after repo data loads:

```typescript
const isLocal = repo.repo_type === "local";
```

2. Hide Pull button for local repos — replace the Pull button with a conditional:

```tsx
{!isLocal && (
  <button onClick={handlePull} disabled={pullMutation.isPending}
    className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
    {pullMutation.isPending ? "Pulling..." : "Pull"}
  </button>
)}
```

3. Change "GitHub" button to "Open" for local repos, and change `openUrl` to open the local path (or hide for local):

```tsx
{isLocal ? (
  <button onClick={() => openUrl(`file://${repo.local_path}`)}
    className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
    Open
  </button>
) : (
  <button onClick={() => openUrl(repo.url)}
    className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
    GitHub
  </button>
)}
```

4. Change Delete button text for local repos:

```tsx
<button onClick={() => setShowDeleteDialog(true)}
  className="px-3 py-1.5 text-sm text-red-600 border border-red-300 rounded-md hover:bg-red-50">
  {isLocal ? "Remove" : "Delete"}
</button>
```

5. Change the info card badge:

```tsx
<span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-600">
  {isLocal ? "Local Repo" : "Git Repo"}
</span>
```

6. Hide branch switcher for local repos without a branch:

Replace the branch display section with:

```tsx
<div>
  <span className="text-gray-500">Branch</span>
  <div className="flex items-center gap-1 mt-0.5">
    {isLocal && !repo.branch ? (
      <span className="text-xs text-gray-400">&mdash;</span>
    ) : selectedBranch !== null ? (
      <select value={selectedBranch} onChange={() => setSelectedBranch(null)}
        onBlur={() => { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); }}
        onKeyDown={(e) => { if (e.key === "Enter") { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); setSelectedBranch(null); } if (e.key === "Escape") setSelectedBranch(null); }}
        autoFocus className="text-xs border border-blue-300 rounded px-1 py-0.5 focus:outline-none">
        {branches.map((b) => <option key={b} value={b}>{b}</option>)}
      </select>
    ) : (
      <button onClick={() => setSelectedBranch(repo.branch)}
        className="text-xs font-mono bg-gray-100 px-1.5 py-0.5 rounded hover:bg-gray-200">
        {repo.branch} &#9660;
      </button>
    )}
  </div>
</div>
```

7. Hide Last Sync for local repos:

```tsx
{!isLocal && (
  <div>
    <span className="text-gray-500">Last Sync</span>
    <p className="text-xs">{repo.last_sync ? new Date(repo.last_sync).toLocaleString() : "Never"}</p>
  </div>
)}
```

8. Hide status for local repos without .git:

```tsx
{!(isLocal && !repo.branch) && (
  <div>
    <span className="text-gray-500">Status</span>
    <p className={`text-xs ${repo.has_changes ? "text-amber-600" : "text-green-600"}`}>
      {repo.has_changes ? `\u25CF ${repo.changed_files.length} modified files` : "\u25CF Clean"}
    </p>
  </div>
)}
```

- [ ] **Step 2: Verify TypeScript compilation**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No new type errors.

- [ ] **Step 3: Commit**

```bash
git add src/pages/RepoPage.tsx
git commit -m "feat: RepoPage adapts UI for local repos (hide pull/branch/sync)"
```

---

### Task 10: Frontend — RepoDeleteDialog adapts to `repo_type`

**Files:**
- Modify: `src/components/repo/RepoDeleteDialog.tsx`

- [ ] **Step 1: Update RepoDeleteDialog**

Replace the entire file:

```tsx
import { useGetRepoInstallations } from "../../hooks/useRepos";
import type { Repo } from "../../lib/types";
import { useState } from "react";

interface Props {
  repo: Repo;
  onClose: () => void;
  onConfirm: () => void;
}

export function RepoDeleteDialog({ repo, onClose, onConfirm }: Props) {
  const { data: installations = [], isLoading } = useGetRepoInstallations(repo.id);
  const [confirmed, setConfirmed] = useState(false);
  const isLocal = repo.repo_type === "local";

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">
          {isLocal ? "Remove Reference" : "Delete Repository"}
        </h2>
        <p className="text-sm text-gray-700 mb-3">
          {isLocal ? (
            <>Are you sure you want to remove the reference to <strong>{repo.name}</strong>? Installed symlinks will be removed, but the directory on disk will not be deleted.</>
          ) : (
            <>Are you sure you want to delete <strong>{repo.name}</strong>? This will remove the repository directory and all its files.</>
          )}
        </p>
        {isLoading ? (
          <p className="text-sm text-gray-400">Checking installations...</p>
        ) : installations.length > 0 ? (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-md">
            <p className="text-sm font-medium text-amber-800 mb-1">
              {installations.length} installed symlink{installations.length > 1 ? "s" : ""} will be automatically removed:
            </p>
            <ul className="text-xs text-amber-700 space-y-0.5 list-disc pl-4">
              {installations.map((inst, i) => (
                <li key={i}>{inst.resource_name} &rarr; {inst.platform} ({inst.scope})</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-gray-500 mb-3">No installed symlinks found for this repository.</p>
        )}
        <div className="flex items-center gap-2 mb-4">
          <input type="checkbox" id="confirm-delete" checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300" />
          <label htmlFor="confirm-delete" className="text-sm text-gray-700">
            {isLocal ? "I understand installed symlinks will be removed" : "I understand this cannot be undone"}
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50">
            {isLocal ? "Remove" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compilation**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No new type errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/repo/RepoDeleteDialog.tsx
git commit -m "feat: RepoDeleteDialog adapts messaging for local repos"
```

---

### Task 11: Full integration test

- [ ] **Step 1: Build and run the app**

Run: `npm run tauri dev`
Expected: App starts without errors.

- [ ] **Step 2: Test clone repo (existing functionality)**

1. Click "+" in Git Repos sidebar
2. Enter a GitHub URL (e.g. a known public repo)
3. Verify Clone button appears and progress bar works
4. Verify repo appears in list and detail page

- [ ] **Step 3: Test local repo registration**

1. Click "+" in Git Repos sidebar
2. Click "Browse" button → select a local directory with skills/agents/rules/commands
3. Verify "Register" button appears
4. Verify repo appears in list with "Local Repo" badge
5. Verify detail page shows resources, hides Pull/Branch/Sync

- [ ] **Step 4: Test local repo without .git**

1. Register a local directory that does NOT contain `.git`
2. Verify it registers successfully
3. Verify branch shows "—" and status is hidden

- [ ] **Step 5: Test local repo delete**

1. Click Remove on a local repo
2. Verify dialog says "Remove Reference" (not "Delete Repository")
3. Confirm deletion
4. Verify original directory still exists on disk
5. Verify installed symlinks were removed

- [ ] **Step 6: Test local repo pull/branch rejection**

1. Try pull on a local repo → should show error toast
2. Verify Pull button is hidden for local repos

- [ ] **Step 7: Test resource installation from local repo**

1. Go to resources page
2. Find resources from a local repo (with [repo-name] tag)
3. Install a resource → verify symlink points to local repo path
4. Go to detail page → verify install status shows correctly

- [ ] **Step 8: Commit all remaining changes**

```bash
git add -A
git commit -m "feat: local repo support - integration verified"
```
