# S-Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build S-Switch MVP — a Tauri 2.x desktop app that manages AI agent resources (skills/agents/rules/common) via symlinks across Claude Code and OpenCode platforms.

**Architecture:** Flat single-crate Rust backend (Plan A) with React + TypeScript frontend. Filesystem is the source of truth, SQLite stores metadata/cache. Lazy-load per category with manual refresh.

**Tech Stack:** Tauri 2.x, Rust, React 18, TypeScript, Vite, shadcn/ui, TailwindCSS, TanStack Query, Zustand, SQLite (tauri-plugin-sql)

---

## File Map

### Rust Backend (`src-tauri/src/`)

| File | Responsibility |
|------|---------------|
| `main.rs` | Tauri entry point, register all commands and plugins |
| `error.rs` | Unified error type `AppError`, conversion to Tauri `InvokeError` |
| `models.rs` | Data structs: `Resource`, `Installation`, `Project`, `Platform`, `Settings`, `ScanState` |
| `db.rs` | SQLite migrations, CRUD for all tables |
| `platform.rs` | Read/write `config.json`, platform detection, path resolution |
| `scanner.rs` | Lazy scan per category, incremental refresh, mtime diffing |
| `symlink.rs` | Cross-platform symlink create/remove/verify, conflict detection |
| `commands.rs` | All `#[tauri::command]` functions (thin wrappers calling other modules) |

### Frontend (`src/`)

| File | Responsibility |
|------|---------------|
| `main.tsx` | React entry, QueryClient + RouterProvider setup |
| `App.tsx` | Root layout with Sidebar + content area |
| `lib/types.ts` | Shared TypeScript types matching Rust models |
| `lib/tauri.ts` | Typed `invoke` wrappers for all Tauri commands |
| `stores/appStore.ts` | Zustand store: selected platform, sidebar state |
| `hooks/useResources.ts` | TanStack Query hooks for scan/list/refresh resources |
| `hooks/useInstallations.ts` | TanStack Query hooks for install/uninstall |
| `hooks/useProjects.ts` | TanStack Query hooks for project CRUD |
| `components/layout/Sidebar.tsx` | Navigation sidebar with category + project lists |
| `components/layout/Header.tsx` | Top bar with global refresh + settings link |
| `components/resource/ResourceList.tsx` | Resource grid/list with filtering |
| `components/resource/ResourceCard.tsx` | Single resource card with install status |
| `components/resource/ImportDialog.tsx` | Import from local path dialog |
| `components/install/InstallDialog.tsx` | Platform + scope selection dialog |
| `components/project/ProjectList.tsx` | Sidebar project list |
| `components/project/ProjectAddDialog.tsx` | Register new project dialog |
| `pages/ResourcesPage.tsx` | Resources page (filtered by category from URL) |
| `pages/ProjectPage.tsx` | Single project resource view |
| `pages/SettingsPage.tsx` | Settings page (repo path, platforms) |

---

## Task 1: Scaffold Tauri 2 Project

**Files:**
- Create: entire project scaffold via `create-tauri-app`
- Modify: `src-tauri/Cargo.toml` (add dependencies)
- Modify: `package.json` (add dependencies)
- Modify: `src-tauri/capabilities/default.json` (add SQL permissions)

- [ ] **Step 1: Create Tauri project with React + TypeScript**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm create tauri-app@latest . -- --template react-ts
```

When prompted:
- Project name: `s-switch`
- Identifier: `com.s-switch.app`
- Frontend language: TypeScript / JavaScript
- Package manager: npm
- UI template: React
- UI flavor: TypeScript

- [ ] **Step 2: Install frontend dependencies**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm install
npm install @tauri-apps/plugin-sql
npm install @tanstack/react-query
npm install zustand
npm install react-router-dom
npm install -D tailwindcss @tailwindcss/vite
```

- [ ] **Step 3: Add Rust dependencies**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch/src-tauri
cargo add tauri-plugin-sql --features sqlite
cargo add serde --features derive
cargo add serde_json
cargo add uuid --features v4
cargo add chrono --features serde
```

- [ ] **Step 4: Add SQL permissions to capabilities**

Edit `src-tauri/capabilities/default.json` — add to the `permissions` array:

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Capability for the main window",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "sql:default",
    "sql:allow-load",
    "sql:allow-execute",
    "sql:allow-select",
    "sql:allow-close"
  ]
}
```

- [ ] **Step 5: Verify the scaffold builds**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm run tauri dev
```

Expected: Tauri window opens with default React template.

- [ ] **Step 6: Commit**

```bash
git init
echo "node_modules/\ntarget/\ndist/\n.DS_Store" > .gitignore
git add .
git commit -m "feat: scaffold Tauri 2 project with React + TypeScript"
```

---

## Task 2: Rust Error Type and Models

**Files:**
- Create: `src-tauri/src/error.rs`
- Create: `src-tauri/src/models.rs`
- Modify: `src-tauri/src/main.rs` (add module declarations)

- [ ] **Step 1: Create error.rs**

Create `src-tauri/src/error.rs`:

```rust
use serde::Serialize;

#[derive(Debug, Serialize, Clone)]
pub enum AppError {
    NotFound(String),
    Conflict(String),
    Config(String),
    Permission(String),
    Import(String),
    Io(String),
    Db(String),
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AppError::NotFound(msg) => write!(f, "Not found: {}", msg),
            AppError::Conflict(msg) => write!(f, "Conflict: {}", msg),
            AppError::Config(msg) => write!(f, "Config error: {}", msg),
            AppError::Permission(msg) => write!(f, "Permission denied: {}", msg),
            AppError::Import(msg) => write!(f, "Import error: {}", msg),
            AppError::Io(msg) => write!(f, "IO error: {}", msg),
            AppError::Db(msg) => write!(f, "Database error: {}", msg),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Config(e.to_string())
    }
}
```

- [ ] **Step 2: Create models.rs**

Create `src-tauri/src/models.rs`:

```rust
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// --- Database models ---

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Resource {
    pub id: String,
    pub name: String,
    pub category: String, // skill | agent | rule | common
    pub rel_path: String,
    pub is_dir: bool,
    pub mtime: Option<i64>,
    pub scanned_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Installation {
    pub id: String,
    pub resource_id: String,
    pub platform: String,
    pub scope: String, // user | project
    pub project_id: Option<String>,
    pub symlink_path: String,
    pub target_path: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
    pub pinned: bool,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanState {
    pub category: String,
    pub status: String, // unloaded | loaded
    pub scanned_at: Option<String>,
}

// --- Config models ---

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub repo_path: String,
    pub platforms: HashMap<String, PlatformConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformConfig {
    pub name: String,
    pub user_config_dir: String,
    pub project_config_dir: String,
    pub mappings: HashMap<String, MappingConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MappingConfig {
    pub dir: String,
    pub link_type: String, // file | directory
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformStatus {
    pub id: String,
    pub name: String,
    pub detected: bool,
}

// --- Request/Response models ---

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallRequest {
    pub resource_id: String,
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthReport {
    pub installation_id: String,
    pub resource_name: String,
    pub symlink_path: String,
    pub status: String, // ok | broken | orphaned
    pub detail: Option<String>,
}
```

- [ ] **Step 3: Add module declarations to main.rs**

Replace `src-tauri/src/main.rs` contents:

```rust
mod commands;
mod db;
mod error;
mod models;
mod platform;
mod scanner;
mod symlink;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 4: Create stub files so it compiles**

Create empty stub files:

`src-tauri/src/commands.rs`:
```rust
// Tauri commands — implemented in later tasks
```

`src-tauri/src/db.rs`:
```rust
// SQLite operations — implemented in Task 3
```

`src-tauri/src/platform.rs`:
```rust
// Platform adapter — implemented in Task 4
```

`src-tauri/src/scanner.rs`:
```rust
// Filesystem scanner — implemented in Task 5
```

`src-tauri/src/symlink.rs`:
```rust
// Symlink engine — implemented in Task 6
```

- [ ] **Step 5: Verify it compiles**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
cargo build --manifest-path src-tauri/Cargo.toml
```

Expected: Compiles successfully with no errors.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/
git commit -m "feat: add error types and data models"
```

---

## Task 3: Database Layer (SQLite Migrations + CRUD)

**Files:**
- Modify: `src-tauri/src/db.rs`
- Modify: `src-tauri/src/main.rs` (add migrations to plugin)

- [ ] **Step 1: Write db.rs with migration SQL and CRUD functions**

Replace `src-tauri/src/db.rs`:

```rust
use tauri_plugin_sql::{Migration, MigrationKind};

pub fn get_migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create_initial_tables",
            sql: r#"
                CREATE TABLE IF NOT EXISTS resources (
                    id         TEXT PRIMARY KEY,
                    name       TEXT NOT NULL,
                    category   TEXT NOT NULL,
                    rel_path   TEXT NOT NULL,
                    is_dir     BOOLEAN NOT NULL DEFAULT 0,
                    mtime      INTEGER,
                    scanned_at DATETIME
                );

                CREATE TABLE IF NOT EXISTS installations (
                    id           TEXT PRIMARY KEY,
                    resource_id  TEXT NOT NULL,
                    platform     TEXT NOT NULL,
                    scope        TEXT NOT NULL,
                    project_id   TEXT,
                    symlink_path TEXT NOT NULL,
                    target_path  TEXT NOT NULL,
                    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (resource_id) REFERENCES resources(id),
                    FOREIGN KEY (project_id) REFERENCES projects(id)
                );

                CREATE TABLE IF NOT EXISTS projects (
                    id         TEXT PRIMARY KEY,
                    name       TEXT NOT NULL,
                    path       TEXT NOT NULL UNIQUE,
                    pinned     BOOLEAN DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS scan_state (
                    category    TEXT PRIMARY KEY,
                    status      TEXT NOT NULL DEFAULT 'unloaded',
                    scanned_at  DATETIME
                );

                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('skill', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('agent', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('rule', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('common', 'unloaded');
            "#,
            kind: MigrationKind::Up,
        },
    ]
}
```

- [ ] **Step 2: Register migrations in main.rs**

Update `src-tauri/src/main.rs`:

```rust
mod commands;
mod db;
mod error;
mod models;
mod platform;
mod scanner;
mod symlink;

fn main() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:s-switch.db", db::get_migrations())
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: Verify it compiles and runs**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm run tauri dev
```

Expected: App launches. SQLite database `s-switch.db` created in app data directory with all tables.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/db.rs src-tauri/src/main.rs
git commit -m "feat: add SQLite migrations for all tables"
```

---

## Task 4: Platform Adapter

**Files:**
- Modify: `src-tauri/src/platform.rs`

- [ ] **Step 1: Implement platform.rs**

Replace `src-tauri/src/platform.rs`:

```rust
use crate::error::AppError;
use crate::models::{AppConfig, PlatformConfig, PlatformStatus};
use std::fs;
use std::path::{Path, PathBuf};

/// Expand ~ to home directory
pub fn expand_tilde(path: &str) -> PathBuf {
    if path.starts_with("~/") || path == "~" {
        if let Some(home) = dirs::home_dir() {
            return home.join(&path[2..]);
        }
    }
    PathBuf::from(path)
}

/// Default config with Claude Code + OpenCode
pub fn default_config() -> AppConfig {
    let json = r#"{
        "repo_path": "~/.s-switch",
        "platforms": {
            "claude_code": {
                "name": "Claude Code",
                "user_config_dir": "~/.claude",
                "project_config_dir": ".claude",
                "mappings": {
                    "skill":  { "dir": "skills",       "link_type": "directory" },
                    "agent":  { "dir": "agents",       "link_type": "file" },
                    "rule":   { "dir": "rules",        "link_type": "directory" },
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
            }
        }
    }"#;
    serde_json::from_str(json).unwrap()
}

/// Load config from file, or create default if missing
pub fn load_config() -> Result<AppConfig, AppError> {
    let repo_path = expand_tilde("~/.s-switch");
    let config_path = repo_path.join("config.json");

    if config_path.exists() {
        let content = fs::read_to_string(&config_path)?;
        let config: AppConfig = serde_json::from_str(&content)?;
        Ok(config)
    } else {
        let config = default_config();
        // Ensure repo directory exists
        fs::create_dir_all(&repo_path)?;
        // Write default config
        let json = serde_json::to_string_pretty(&config)?;
        fs::write(&config_path, json)?;
        Ok(config)
    }
}

/// Save config to file
pub fn save_config(config: &AppConfig) -> Result<(), AppError> {
    let repo_path = expand_tilde(&config.repo_path);
    let config_path = repo_path.join("config.json");
    let json = serde_json::to_string_pretty(config)?;
    fs::write(&config_path, json)?;
    Ok(())
}

/// Ensure the four resource subdirectories exist
pub fn ensure_repo_dirs(config: &AppConfig) -> Result<(), AppError> {
    let repo = expand_tilde(&config.repo_path);
    for dir in &["skills", "agents", "rules", "common"] {
        fs::create_dir_all(repo.join(dir))?;
    }
    Ok(())
}

/// Detect which platforms are installed on this machine
pub fn detect_platforms(config: &AppConfig) -> Vec<PlatformStatus> {
    config
        .platforms
        .iter()
        .map(|(id, p)| {
            let dir = expand_tilde(&p.user_config_dir);
            PlatformStatus {
                id: id.clone(),
                name: p.name.clone(),
                detected: dir.exists(),
            }
        })
        .collect()
}

/// Resolve the target symlink path for an installation
pub fn resolve_target_path(
    platform: &PlatformConfig,
    category: &str,
    resource_name: &str,
    scope: &str,
    project_path: Option<&str>,
) -> Result<PathBuf, AppError> {
    let mapping = platform
        .mappings
        .get(category)
        .ok_or_else(|| {
            AppError::Config(format!(
                "Platform '{}' does not support category '{}'",
                platform.name, category
            ))
        })?;

    let base = match scope {
        "user" => expand_tilde(&platform.user_config_dir),
        "project" => {
            let proj = project_path
                .ok_or_else(|| AppError::Config("Project path required for project scope".into()))?;
            PathBuf::from(proj).join(&platform.project_config_dir)
        }
        _ => return Err(AppError::Config(format!("Invalid scope: {}", scope))),
    };

    Ok(base.join(&mapping.dir).join(resource_name))
}
```

- [ ] **Step 2: Add `dirs` crate dependency**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch/src-tauri
cargo add dirs
```

- [ ] **Step 3: Verify it compiles**

```bash
cargo build --manifest-path src-tauri/Cargo.toml
```

Expected: Compiles successfully.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/
git commit -m "feat: add platform adapter with config load/save and path resolution"
```

---

## Task 5: Filesystem Scanner (Lazy Load + Refresh)

**Files:**
- Modify: `src-tauri/src/scanner.rs`

- [ ] **Step 1: Implement scanner.rs**

Replace `src-tauri/src/scanner.rs`:

```rust
use crate::error::AppError;
use crate::models::Resource;
use crate::platform::expand_tilde;
use std::fs;
use std::path::Path;
use uuid::Uuid;

/// Scan a single category directory and return discovered resources.
/// Does NOT touch the database — caller is responsible for diffing and persisting.
pub fn scan_category_dir(repo_path: &str, category: &str) -> Result<Vec<Resource>, AppError> {
    let repo = expand_tilde(repo_path);
    let category_dir = repo.join(category_to_dirname(category));

    if !category_dir.exists() {
        return Ok(vec![]);
    }

    let mut resources = Vec::new();
    let now = chrono::Utc::now().to_rfc3339();

    match category {
        "skill" => {
            // Each subdirectory containing SKILL.md is a skill
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_dir() && path.join("SKILL.md").exists() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("skills/{}", name);
                    let mtime = get_mtime(&path.join("SKILL.md"));
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "skill".to_string(),
                        rel_path,
                        is_dir: true,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "agent" => {
            // Each .md file is an agent
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() && path.extension().map_or(false, |e| e == "md") {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("agents/{}", name);
                    let mtime = get_mtime(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "agent".to_string(),
                        rel_path,
                        is_dir: false,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "rule" => {
            // Each subdirectory is a rule group
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_dir() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("rules/{}", name);
                    let mtime = get_dir_mtime(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "rule".to_string(),
                        rel_path,
                        is_dir: true,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "common" => {
            // Each .md file is a common resource
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() && path.extension().map_or(false, |e| e == "md") {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("common/{}", name);
                    let mtime = get_mtime(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "common".to_string(),
                        rel_path,
                        is_dir: false,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        _ => return Err(AppError::Config(format!("Unknown category: {}", category))),
    }

    Ok(resources)
}

fn category_to_dirname(category: &str) -> &str {
    match category {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "common" => "common",
        _ => category,
    }
}

fn get_mtime(path: &Path) -> Option<i64> {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
}

fn get_dir_mtime(path: &Path) -> Option<i64> {
    // Use the most recent mtime of any file in the directory
    let mut max_mtime: Option<i64> = None;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            if let Some(mtime) = get_mtime(&entry.path()) {
                max_mtime = Some(max_mtime.map_or(mtime, |m: i64| m.max(mtime)));
            }
        }
    }
    max_mtime
}
```

- [ ] **Step 2: Verify it compiles**

```bash
cargo build --manifest-path src-tauri/Cargo.toml
```

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/scanner.rs
git commit -m "feat: add filesystem scanner with lazy-load per category"
```

---

## Task 6: Symlink Engine

**Files:**
- Modify: `src-tauri/src/symlink.rs`

- [ ] **Step 1: Implement symlink.rs**

Replace `src-tauri/src/symlink.rs`:

```rust
use crate::error::AppError;
use std::fs;
use std::path::Path;

/// Result of a conflict check
pub enum LinkCheck {
    /// Target does not exist, safe to create
    Clear,
    /// Target is a symlink pointing to the same source (idempotent)
    AlreadyLinked,
    /// Target is a symlink pointing to a different source
    DifferentLink(String),
    /// Target is a regular file or directory (not a symlink)
    RegularExists,
}

/// Check the state of the target path before creating a symlink
pub fn check_target(target: &Path, expected_source: &Path) -> LinkCheck {
    if !target.exists() && !target.symlink_metadata().is_ok() {
        return LinkCheck::Clear;
    }

    // Check if it's a symlink
    if let Ok(metadata) = target.symlink_metadata() {
        if metadata.file_type().is_symlink() {
            if let Ok(link_target) = fs::read_link(target) {
                if link_target == expected_source {
                    return LinkCheck::AlreadyLinked;
                } else {
                    return LinkCheck::DifferentLink(link_target.to_string_lossy().to_string());
                }
            }
        }
    }

    LinkCheck::RegularExists
}

/// Create a symlink from source to target (cross-platform)
pub fn create_link(source: &Path, target: &Path, is_dir: bool) -> Result<(), AppError> {
    // Ensure parent directory exists
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(source, target)?;
    }

    #[cfg(windows)]
    {
        if is_dir {
            // Try symlink first, fall back to junction
            if let Err(_) = std::os::windows::fs::symlink_dir(source, target) {
                junction::create(source, target).map_err(|e| AppError::Io(e.to_string()))?;
            }
        } else {
            std::os::windows::fs::symlink_file(source, target)?;
        }
    }

    Ok(())
}

/// Remove a symlink (verifies it's actually a symlink before removing)
pub fn remove_link(target: &Path) -> Result<(), AppError> {
    let metadata = target
        .symlink_metadata()
        .map_err(|_| AppError::NotFound(format!("Symlink not found: {}", target.display())))?;

    if !metadata.file_type().is_symlink() {
        return Err(AppError::Conflict(format!(
            "Path is not a symlink: {}",
            target.display()
        )));
    }

    // On Unix, remove_file works for symlinks to both files and dirs.
    // On Windows, need to check if it points to a dir.
    #[cfg(unix)]
    fs::remove_file(target)?;

    #[cfg(windows)]
    {
        if metadata.is_dir() {
            fs::remove_dir(target)?;
        } else {
            fs::remove_file(target)?;
        }
    }

    Ok(())
}

/// Verify a symlink is healthy (exists and points to correct source)
pub fn verify_link(symlink_path: &Path, expected_source: &Path) -> String {
    if !symlink_path.symlink_metadata().is_ok() {
        return "broken".to_string();
    }

    match fs::read_link(symlink_path) {
        Ok(actual) => {
            if actual == expected_source {
                if expected_source.exists() {
                    "ok".to_string()
                } else {
                    "orphaned".to_string()
                }
            } else {
                "broken".to_string()
            }
        }
        Err(_) => "broken".to_string(),
    }
}
```

- [ ] **Step 2: Verify it compiles**

```bash
cargo build --manifest-path src-tauri/Cargo.toml
```

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/symlink.rs
git commit -m "feat: add cross-platform symlink engine with conflict detection"
```

---

## Task 7: Tauri Commands (Wire Everything Together)

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/main.rs` (register commands)

- [ ] **Step 1: Implement commands.rs**

Replace `src-tauri/src/commands.rs`:

```rust
use crate::error::AppError;
use crate::models::*;
use crate::platform;
use crate::scanner;
use crate::symlink;
use std::fs;
use std::sync::Mutex;
use tauri::State;
use uuid::Uuid;

pub struct AppState {
    pub config: Mutex<AppConfig>,
}

// --- Scan commands ---

#[tauri::command]
pub fn scan_category(
    state: State<'_, AppState>,
    db: State<'_, tauri_plugin_sql::Sql>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let resources = scanner::scan_category_dir(&config.repo_path, &category)
        .map_err(|e| e.to_string())?;
    // In MVP, we return scan results directly.
    // DB persistence handled via frontend calling list_resources after scan.
    Ok(resources)
}

#[tauri::command]
pub fn refresh_category(
    state: State<'_, AppState>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_category_dir(&config.repo_path, &category).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn refresh_all(state: State<'_, AppState>) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut all = Vec::new();
    for cat in &["skill", "agent", "rule", "common"] {
        let resources =
            scanner::scan_category_dir(&config.repo_path, cat).map_err(|e| e.to_string())?;
        all.extend(resources);
    }
    Ok(all)
}

// --- Resource commands ---

#[tauri::command]
pub fn preview_resource(state: State<'_, AppState>, rel_path: String) -> Result<String, String> {
    let config = state.config.lock().unwrap();
    let full_path = platform::expand_tilde(&config.repo_path).join(&rel_path);

    if full_path.is_dir() {
        // For directories (skills), read the SKILL.md
        let skill_md = full_path.join("SKILL.md");
        if skill_md.exists() {
            fs::read_to_string(&skill_md).map_err(|e| e.to_string())
        } else {
            Ok("(no SKILL.md found)".to_string())
        }
    } else {
        fs::read_to_string(&full_path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn delete_resource(state: State<'_, AppState>, rel_path: String) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let full_path = platform::expand_tilde(&config.repo_path).join(&rel_path);

    if full_path.is_dir() {
        fs::remove_dir_all(&full_path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(&full_path).map_err(|e| e.to_string())
    }
}

// --- Install commands ---

#[tauri::command]
pub fn install_resource(
    state: State<'_, AppState>,
    resource_name: String,
    resource_rel_path: String,
    resource_is_dir: bool,
    category: String,
    platform_id: String,
    scope: String,
    project_path: Option<String>,
) -> Result<Installation, String> {
    let config = state.config.lock().unwrap();
    let platform_config = config
        .platforms
        .get(&platform_id)
        .ok_or_else(|| format!("Unknown platform: {}", platform_id))?;

    let source = platform::expand_tilde(&config.repo_path).join(&resource_rel_path);
    let target = platform::resolve_target_path(
        platform_config,
        &category,
        &resource_name,
        &scope,
        project_path.as_deref(),
    )
    .map_err(|e| e.to_string())?;

    // Conflict check
    match symlink::check_target(&target, &source) {
        symlink::LinkCheck::Clear => {}
        symlink::LinkCheck::AlreadyLinked => {
            // Idempotent — return existing installation
            return Ok(Installation {
                id: Uuid::new_v4().to_string(),
                resource_id: String::new(),
                platform: platform_id,
                scope,
                project_id: None,
                symlink_path: target.to_string_lossy().to_string(),
                target_path: source.to_string_lossy().to_string(),
                created_at: Some(chrono::Utc::now().to_rfc3339()),
            });
        }
        symlink::LinkCheck::DifferentLink(existing) => {
            return Err(format!(
                "CONFLICT:DIFFERENT_LINK:{}:Target already has symlink pointing to: {}",
                target.display(),
                existing
            ));
        }
        symlink::LinkCheck::RegularExists => {
            return Err(format!(
                "CONFLICT:REGULAR_EXISTS:{}:Target path already exists as a regular file/directory",
                target.display()
            ));
        }
    }

    // Create symlink
    symlink::create_link(&source, &target, resource_is_dir).map_err(|e| e.to_string())?;

    Ok(Installation {
        id: Uuid::new_v4().to_string(),
        resource_id: String::new(),
        platform: platform_id,
        scope,
        project_id: project_path.map(|_| Uuid::new_v4().to_string()),
        symlink_path: target.to_string_lossy().to_string(),
        target_path: source.to_string_lossy().to_string(),
        created_at: Some(chrono::Utc::now().to_rfc3339()),
    })
}

#[tauri::command]
pub fn uninstall_resource(symlink_path: String) -> Result<(), String> {
    let path = std::path::PathBuf::from(&symlink_path);
    symlink::remove_link(&path).map_err(|e| e.to_string())
}

// --- Project commands ---

#[tauri::command]
pub fn register_project(name: String, path: String) -> Result<Project, String> {
    let full_path = platform::expand_tilde(&path);
    if !full_path.exists() {
        return Err(format!("Project path does not exist: {}", path));
    }
    Ok(Project {
        id: Uuid::new_v4().to_string(),
        name,
        path: full_path.to_string_lossy().to_string(),
        pinned: false,
        created_at: Some(chrono::Utc::now().to_rfc3339()),
    })
}

// --- Import commands ---

#[tauri::command]
pub fn import_from_local(
    state: State<'_, AppState>,
    source_path: String,
    category: String,
) -> Result<String, String> {
    let config = state.config.lock().unwrap();
    let source = std::path::PathBuf::from(&source_path);
    let repo = platform::expand_tilde(&config.repo_path);

    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "common" => "common",
        _ => return Err(format!("Unknown category: {}", category)),
    };

    let name = source
        .file_name()
        .ok_or("Invalid source path")?
        .to_string_lossy()
        .to_string();
    let target = repo.join(dirname).join(&name);

    if target.exists() {
        return Err(format!("Resource already exists: {}", name));
    }

    if source.is_dir() {
        copy_dir_recursive(&source, &target).map_err(|e| e.to_string())?;
    } else {
        fs::copy(&source, &target).map_err(|e| e.to_string())?;
    }

    Ok(name)
}

fn copy_dir_recursive(src: &std::path::Path, dst: &std::path::Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let dest_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &dest_path)?;
        } else {
            fs::copy(entry.path(), &dest_path)?;
        }
    }
    Ok(())
}

// --- Platform commands ---

#[tauri::command]
pub fn list_platforms(state: State<'_, AppState>) -> Result<Vec<PlatformStatus>, String> {
    let config = state.config.lock().unwrap();
    Ok(platform::detect_platforms(&config))
}

// --- Health check ---

#[tauri::command]
pub fn verify_links(installations: Vec<Installation>) -> Vec<HealthReport> {
    installations
        .into_iter()
        .map(|inst| {
            let symlink_path = std::path::PathBuf::from(&inst.symlink_path);
            let target_path = std::path::PathBuf::from(&inst.target_path);
            let status = symlink::verify_link(&symlink_path, &target_path);
            HealthReport {
                installation_id: inst.id,
                resource_name: String::new(),
                symlink_path: inst.symlink_path,
                status,
                detail: None,
            }
        })
        .collect()
}

// --- Settings ---

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppConfig, String> {
    let config = state.config.lock().unwrap();
    Ok(config.clone())
}

#[tauri::command]
pub fn update_settings(state: State<'_, AppState>, new_config: AppConfig) -> Result<(), String> {
    platform::save_config(&new_config).map_err(|e| e.to_string())?;
    let mut config = state.config.lock().unwrap();
    *config = new_config;
    Ok(())
}
```

- [ ] **Step 2: Update main.rs to register all commands and state**

Replace `src-tauri/src/main.rs`:

```rust
mod commands;
mod db;
mod error;
mod models;
mod platform;
mod scanner;
mod symlink;

use commands::AppState;
use std::sync::Mutex;

fn main() {
    let config = platform::load_config().expect("Failed to load config");
    platform::ensure_repo_dirs(&config).expect("Failed to create repo directories");

    tauri::Builder::default()
        .manage(AppState {
            config: Mutex::new(config),
        })
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:s-switch.db", db::get_migrations())
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::scan_category,
            commands::refresh_category,
            commands::refresh_all,
            commands::preview_resource,
            commands::delete_resource,
            commands::install_resource,
            commands::uninstall_resource,
            commands::register_project,
            commands::import_from_local,
            commands::list_platforms,
            commands::verify_links,
            commands::get_settings,
            commands::update_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: Verify it compiles**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
cargo build --manifest-path src-tauri/Cargo.toml
```

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/
git commit -m "feat: add all Tauri commands wiring backend modules together"
```

---

## Task 8: Frontend Setup (TailwindCSS, Router, Zustand, TanStack Query)

**Files:**
- Modify: `src/main.tsx`
- Create: `src/App.tsx`
- Create: `src/lib/types.ts`
- Create: `src/lib/tauri.ts`
- Create: `src/stores/appStore.ts`
- Modify: `vite.config.ts` (add Tailwind plugin)
- Modify: `src/styles/globals.css` (add Tailwind directives)

- [ ] **Step 1: Configure Tailwind CSS v4**

Update `vite.config.ts`:

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(async () => ({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
}));
```

Create `src/styles/globals.css`:

```css
@import "tailwindcss";
```

- [ ] **Step 2: Create TypeScript types (src/lib/types.ts)**

```typescript
export interface Resource {
  id: string;
  name: string;
  category: "skill" | "agent" | "rule" | "common";
  rel_path: string;
  is_dir: boolean;
  mtime: number | null;
  scanned_at: string | null;
}

export interface Installation {
  id: string;
  resource_id: string;
  platform: string;
  scope: "user" | "project";
  project_id: string | null;
  symlink_path: string;
  target_path: string;
  created_at: string | null;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  pinned: boolean;
  created_at: string | null;
}

export interface PlatformStatus {
  id: string;
  name: string;
  detected: boolean;
}

export interface AppConfig {
  repo_path: string;
  platforms: Record<string, PlatformConfig>;
}

export interface PlatformConfig {
  name: string;
  user_config_dir: string;
  project_config_dir: string;
  mappings: Record<string, MappingConfig>;
}

export interface MappingConfig {
  dir: string;
  link_type: "file" | "directory";
}

export interface HealthReport {
  installation_id: string;
  resource_name: string;
  symlink_path: string;
  status: "ok" | "broken" | "orphaned";
  detail: string | null;
}

export type Category = "skill" | "agent" | "rule" | "common";
```

- [ ] **Step 3: Create Tauri invoke wrappers (src/lib/tauri.ts)**

```typescript
import { invoke } from "@tauri-apps/api/core";
import type {
  Resource,
  Installation,
  Project,
  PlatformStatus,
  AppConfig,
  HealthReport,
} from "./types";

export const api = {
  // Scan
  scanCategory: (category: string) =>
    invoke<Resource[]>("scan_category", { category }),
  refreshCategory: (category: string) =>
    invoke<Resource[]>("refresh_category", { category }),
  refreshAll: () => invoke<Resource[]>("refresh_all"),

  // Resources
  previewResource: (relPath: string) =>
    invoke<string>("preview_resource", { relPath }),
  deleteResource: (relPath: string) =>
    invoke<void>("delete_resource", { relPath }),

  // Install
  installResource: (params: {
    resourceName: string;
    resourceRelPath: string;
    resourceIsDir: boolean;
    category: string;
    platformId: string;
    scope: string;
    projectPath?: string;
  }) => invoke<Installation>("install_resource", params),
  uninstallResource: (symlinkPath: string) =>
    invoke<void>("uninstall_resource", { symlinkPath }),

  // Projects
  registerProject: (name: string, path: string) =>
    invoke<Project>("register_project", { name, path }),

  // Import
  importFromLocal: (sourcePath: string, category: string) =>
    invoke<string>("import_from_local", { sourcePath, category }),

  // Platforms
  listPlatforms: () => invoke<PlatformStatus[]>("list_platforms"),

  // Health
  verifyLinks: (installations: Installation[]) =>
    invoke<HealthReport[]>("verify_links", { installations }),

  // Settings
  getSettings: () => invoke<AppConfig>("get_settings"),
  updateSettings: (newConfig: AppConfig) =>
    invoke<void>("update_settings", { newConfig }),
};
```

- [ ] **Step 4: Create Zustand store (src/stores/appStore.ts)**

```typescript
import { create } from "zustand";
import type { Category } from "../lib/types";

interface AppState {
  selectedPlatform: string;
  setSelectedPlatform: (platform: string) => void;
  selectedCategory: Category | "all";
  setSelectedCategory: (category: Category | "all") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  selectedPlatform: "claude_code",
  setSelectedPlatform: (platform) => set({ selectedPlatform: platform }),
  selectedCategory: "all",
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  sidebarCollapsed: false,
  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
}));
```

- [ ] **Step 5: Setup main.tsx with QueryClient and Router**

Replace `src/main.tsx`:

```typescript
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/globals.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
```

- [ ] **Step 6: Create minimal App.tsx with routes**

Replace `src/App.tsx`:

```typescript
import { Routes, Route, Navigate } from "react-router-dom";

function App() {
  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <aside className="w-56 border-r border-gray-200 bg-white p-4">
        <h1 className="text-lg font-bold mb-4">S-Switch</h1>
        <p className="text-sm text-gray-500">Sidebar placeholder</p>
      </aside>
      <main className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route
            path="/resources/:category"
            element={<div>Resources Page (placeholder)</div>}
          />
          <Route
            path="/projects/:id"
            element={<div>Project Page (placeholder)</div>}
          />
          <Route
            path="/settings"
            element={<div>Settings Page (placeholder)</div>}
          />
        </Routes>
      </main>
    </div>
  );
}

export default App;
```

- [ ] **Step 7: Verify dev server runs**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm run tauri dev
```

Expected: Tauri window shows sidebar + "Resources Page (placeholder)" content area.

- [ ] **Step 8: Commit**

```bash
git add src/ vite.config.ts
git commit -m "feat: frontend setup with Router, TanStack Query, Zustand, Tailwind"
```

---

## Task 9: Frontend — Sidebar + Resource List + Lazy Load

**Files:**
- Create: `src/hooks/useResources.ts`
- Create: `src/components/layout/Sidebar.tsx`
- Create: `src/components/layout/Header.tsx`
- Create: `src/components/resource/ResourceList.tsx`
- Create: `src/components/resource/ResourceCard.tsx`
- Create: `src/pages/ResourcesPage.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Create useResources hook with lazy load logic**

Create `src/hooks/useResources.ts`:

```typescript
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import type { Category, Resource } from "../lib/types";

export function useResources(category: Category | "all") {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["resources", category],
    queryFn: async () => {
      if (category === "all") {
        return api.refreshAll();
      }
      return api.scanCategory(category);
    },
  });

  const refresh = async () => {
    if (category === "all") {
      await queryClient.invalidateQueries({ queryKey: ["resources"] });
    } else {
      const data = await api.refreshCategory(category);
      queryClient.setQueryData(["resources", category], data);
    }
  };

  return { ...query, refresh };
}

export function useResourcePreview(relPath: string | null) {
  return useQuery({
    queryKey: ["resource-preview", relPath],
    queryFn: () => (relPath ? api.previewResource(relPath) : Promise.resolve("")),
    enabled: !!relPath,
  });
}
```

- [ ] **Step 2: Create Sidebar component**

Create `src/components/layout/Sidebar.tsx`:

```typescript
import { useNavigate, useParams } from "react-router-dom";
import type { Category } from "../../lib/types";

const categories: { id: Category | "all"; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "📦" },
  { id: "skill", label: "Skills", icon: "🧩" },
  { id: "agent", label: "Agents", icon: "🤖" },
  { id: "rule", label: "Rules", icon: "📏" },
  { id: "common", label: "Common", icon: "📋" },
];

export function Sidebar() {
  const navigate = useNavigate();
  const { category } = useParams<{ category: string }>();

  return (
    <aside className="w-56 border-r border-gray-200 bg-white flex flex-col">
      <div className="p-4 border-b border-gray-200">
        <h1 className="text-lg font-bold">S-Switch</h1>
      </div>

      <nav className="flex-1 p-2">
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1">
          Resources
        </div>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => navigate(`/resources/${cat.id}`)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
              category === cat.id
                ? "bg-blue-50 text-blue-700 font-medium"
                : "text-gray-700 hover:bg-gray-100"
            }`}
          >
            <span>{cat.icon}</span>
            {cat.label}
          </button>
        ))}

        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1 mt-4">
          Projects
        </div>
        <p className="px-3 py-1 text-xs text-gray-400">Coming soon...</p>
      </nav>

      <div className="p-2 border-t border-gray-200">
        <button
          onClick={() => navigate("/settings")}
          className="w-full text-left px-3 py-2 rounded-md text-sm text-gray-700 hover:bg-gray-100"
        >
          ⚙ Settings
        </button>
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Create Header component**

Create `src/components/layout/Header.tsx`:

```typescript
interface HeaderProps {
  title: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function Header({ title, onRefresh, isRefreshing }: HeaderProps) {
  return (
    <div className="flex items-center justify-between mb-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="flex gap-2">
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 text-sm bg-white border border-gray-200 rounded-md hover:bg-gray-50 disabled:opacity-50"
          >
            {isRefreshing ? "Refreshing..." : "🔄 Refresh"}
          </button>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create ResourceCard component**

Create `src/components/resource/ResourceCard.tsx`:

```typescript
import type { Resource } from "../../lib/types";

interface ResourceCardProps {
  resource: Resource;
  onInstall: (resource: Resource) => void;
}

const categoryColors: Record<string, string> = {
  skill: "bg-purple-100 text-purple-700",
  agent: "bg-blue-100 text-blue-700",
  rule: "bg-green-100 text-green-700",
  common: "bg-orange-100 text-orange-700",
};

export function ResourceCard({ resource, onInstall }: ResourceCardProps) {
  return (
    <div className="border border-gray-200 rounded-lg p-4 bg-white hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-medium text-sm">{resource.name}</span>
            <span
              className={`text-xs px-1.5 py-0.5 rounded ${categoryColors[resource.category] || "bg-gray-100"}`}
            >
              {resource.category}
            </span>
          </div>
          <p className="text-xs text-gray-500">{resource.rel_path}</p>
        </div>
        <button
          onClick={() => onInstall(resource)}
          className="px-3 py-1 text-xs bg-blue-600 text-white rounded-md hover:bg-blue-700"
        >
          Install
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Create ResourceList component**

Create `src/components/resource/ResourceList.tsx`:

```typescript
import type { Resource } from "../../lib/types";
import { ResourceCard } from "./ResourceCard";

interface ResourceListProps {
  resources: Resource[];
  isLoading: boolean;
  onInstall: (resource: Resource) => void;
}

export function ResourceList({
  resources,
  isLoading,
  onInstall,
}: ResourceListProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-500">
        Loading resources...
      </div>
    );
  }

  if (resources.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <p>No resources found.</p>
        <p className="text-sm mt-1">
          Add resources to your repository or import from external sources.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {resources.map((resource) => (
        <ResourceCard
          key={resource.id}
          resource={resource}
          onInstall={onInstall}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Create ResourcesPage**

Create `src/pages/ResourcesPage.tsx`:

```typescript
import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import type { Category, Resource } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources",
  skill: "Skills",
  agent: "Agents",
  rule: "Rules",
  common: "Common",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  const handleInstall = (resource: Resource) => {
    // Will be implemented in Task 10 (InstallDialog)
    console.log("Install:", resource);
  };

  return (
    <div>
      <Header
        title={categoryTitles[cat] || "Resources"}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />
      <ResourceList
        resources={resources}
        isLoading={isLoading}
        onInstall={handleInstall}
      />
    </div>
  );
}
```

- [ ] **Step 7: Update App.tsx to use Sidebar and ResourcesPage**

Replace `src/App.tsx`:

```typescript
import { Routes, Route, Navigate } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { ResourcesPage } from "./pages/ResourcesPage";

function App() {
  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<ResourcesPage />} />
          <Route
            path="/projects/:id"
            element={<div>Project Page (placeholder)</div>}
          />
          <Route
            path="/settings"
            element={<div>Settings Page (placeholder)</div>}
          />
        </Routes>
      </main>
    </div>
  );
}

export default App;
```

- [ ] **Step 8: Verify the full flow**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm run tauri dev
```

Expected: Sidebar with categories. Clicking "Skills" triggers scan and shows resources from `~/.s-switch/skills/`. Refresh button re-scans.

- [ ] **Step 9: Commit**

```bash
git add src/
git commit -m "feat: add sidebar, resource list with lazy loading and refresh"
```

---

## Task 10: Frontend — Install Dialog

**Files:**
- Create: `src/hooks/useInstallations.ts`
- Create: `src/components/install/InstallDialog.tsx`
- Modify: `src/pages/ResourcesPage.tsx` (wire install dialog)

- [ ] **Step 1: Create useInstallations hook**

Create `src/hooks/useInstallations.ts`:

```typescript
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../lib/tauri";

export function usePlatforms() {
  return useQuery({
    queryKey: ["platforms"],
    queryFn: api.listPlatforms,
  });
}

export function useInstallResource() {
  return useMutation({
    mutationFn: api.installResource,
  });
}

export function useUninstallResource() {
  return useMutation({
    mutationFn: (symlinkPath: string) => api.uninstallResource(symlinkPath),
  });
}
```

- [ ] **Step 2: Create InstallDialog component**

Create `src/components/install/InstallDialog.tsx`:

```typescript
import { useState } from "react";
import type { Resource } from "../../lib/types";
import { usePlatforms, useInstallResource } from "../../hooks/useInstallations";

interface InstallDialogProps {
  resource: Resource;
  onClose: () => void;
  onSuccess: () => void;
}

export function InstallDialog({
  resource,
  onClose,
  onSuccess,
}: InstallDialogProps) {
  const { data: platforms = [] } = usePlatforms();
  const installMutation = useInstallResource();

  const [platformId, setPlatformId] = useState("claude_code");
  const [scope, setScope] = useState<"user" | "project">("user");
  const [projectPath, setProjectPath] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleInstall = async () => {
    setError(null);
    try {
      await installMutation.mutateAsync({
        resourceName: resource.name,
        resourceRelPath: resource.rel_path,
        resourceIsDir: resource.is_dir,
        category: resource.category,
        platformId,
        scope,
        projectPath: scope === "project" ? projectPath : undefined,
      });
      onSuccess();
    } catch (e: any) {
      setError(typeof e === "string" ? e : e.message || "Install failed");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">
          Install: {resource.name}
        </h3>

        {/* Platform */}
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Platform
        </label>
        <select
          value={platformId}
          onChange={(e) => setPlatformId(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm"
        >
          {platforms.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.detected}>
              {p.name} {!p.detected && "(not detected)"}
            </option>
          ))}
        </select>

        {/* Scope */}
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Scope
        </label>
        <div className="flex gap-4 mb-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="scope"
              value="user"
              checked={scope === "user"}
              onChange={() => setScope("user")}
            />
            User Level (all projects)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="scope"
              value="project"
              checked={scope === "project"}
              onChange={() => setScope("project")}
            />
            Project Level
          </label>
        </div>

        {/* Project path */}
        {scope === "project" && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Project Path
            </label>
            <input
              type="text"
              value={projectPath}
              onChange={(e) => setProjectPath(e.target.value)}
              placeholder="/Users/you/workspace/my-project"
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
            />
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={handleInstall}
            disabled={installMutation.isPending || (scope === "project" && !projectPath)}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {installMutation.isPending ? "Installing..." : "Install"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Wire InstallDialog into ResourcesPage**

Update `src/pages/ResourcesPage.tsx` — add install dialog state:

```typescript
import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import { InstallDialog } from "../components/install/InstallDialog";
import type { Category, Resource } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources",
  skill: "Skills",
  agent: "Agents",
  rule: "Rules",
  common: "Common",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [installTarget, setInstallTarget] = useState<Resource | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  return (
    <div>
      <Header
        title={categoryTitles[cat] || "Resources"}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />
      <ResourceList
        resources={resources}
        isLoading={isLoading}
        onInstall={(r) => setInstallTarget(r)}
      />
      {installTarget && (
        <InstallDialog
          resource={installTarget}
          onClose={() => setInstallTarget(null)}
          onSuccess={() => {
            setInstallTarget(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify install flow**

```bash
npm run tauri dev
```

Expected: Click "Install" on a resource card → dialog opens → select platform + scope → click Install → symlink created. Check with `ls -la ~/.claude/skills/` or `~/.claude/agents/`.

- [ ] **Step 5: Commit**

```bash
git add src/
git commit -m "feat: add install dialog with platform/scope selection"
```

---

## Task 11: Frontend — Import Dialog + Settings Page

**Files:**
- Create: `src/components/resource/ImportDialog.tsx`
- Create: `src/pages/SettingsPage.tsx`
- Modify: `src/App.tsx` (add settings route)
- Modify: `src/pages/ResourcesPage.tsx` (add import button)

- [ ] **Step 1: Create ImportDialog**

Create `src/components/resource/ImportDialog.tsx`:

```typescript
import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function ImportDialog({ onClose, onSuccess }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>("skill");
  const [sourcePath, setSourcePath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleBrowse = async () => {
    const selected = await open({
      directory: category === "skill" || category === "rule",
      multiple: false,
    });
    if (selected) {
      setSourcePath(selected as string);
    }
  };

  const handleImport = async () => {
    if (!sourcePath) return;
    setLoading(true);
    setError(null);
    try {
      await api.importFromLocal(sourcePath, category);
      onSuccess();
    } catch (e: any) {
      setError(typeof e === "string" ? e : e.message || "Import failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Import Resource</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">
          Category
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as Category)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm"
        >
          <option value="skill">Skill (directory)</option>
          <option value="agent">Agent (file)</option>
          <option value="rule">Rule (directory)</option>
          <option value="common">Common (file)</option>
        </select>

        <label className="block text-sm font-medium text-gray-700 mb-1">
          Source Path
        </label>
        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={sourcePath}
            onChange={(e) => setSourcePath(e.target.value)}
            placeholder="/path/to/resource"
            className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm"
          />
          <button
            onClick={handleBrowse}
            className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Browse
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={handleImport}
            disabled={loading || !sourcePath}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Importing..." : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Install dialog plugin dependency**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
npm install @tauri-apps/plugin-dialog
cd src-tauri
cargo add tauri-plugin-dialog
```

Register in `main.rs` — add `.plugin(tauri_plugin_dialog::init())` before `.invoke_handler(...)`.

Add to `src-tauri/capabilities/default.json`:
```json
"dialog:default"
```

- [ ] **Step 3: Create SettingsPage**

Create `src/pages/SettingsPage.tsx`:

```typescript
import { useState, useEffect } from "react";
import { api } from "../lib/tauri";
import type { AppConfig } from "../lib/types";
import { Header } from "../components/layout/Header";

export function SettingsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [repoPath, setRepoPath] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.getSettings().then((c) => {
      setConfig(c);
      setRepoPath(c.repo_path);
    });
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      await api.updateSettings({ ...config, repo_path: repoPath });
      setMessage("Settings saved!");
      setTimeout(() => setMessage(null), 3000);
    } catch (e: any) {
      setMessage("Error: " + (typeof e === "string" ? e : e.message));
    } finally {
      setSaving(false);
    }
  };

  if (!config) return <div>Loading...</div>;

  return (
    <div>
      <Header title="Settings" />

      <div className="max-w-lg">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Resource Repository Path
        </label>
        <input
          type="text"
          value={repoPath}
          onChange={(e) => setRepoPath(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4"
        />

        <h3 className="text-sm font-semibold text-gray-700 mb-2">Platforms</h3>
        <div className="space-y-2 mb-6">
          {Object.entries(config.platforms).map(([id, p]) => (
            <div key={id} className="border border-gray-200 rounded-md p-3">
              <div className="font-medium text-sm">{p.name}</div>
              <div className="text-xs text-gray-500">
                User config: {p.user_config_dir}
              </div>
              <div className="text-xs text-gray-500">
                Categories: {Object.keys(p.mappings).join(", ")}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>

        {message && (
          <p className="mt-2 text-sm text-green-600">{message}</p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Update App.tsx with SettingsPage import and import button in ResourcesPage**

Update `src/App.tsx`:

```typescript
import { Routes, Route, Navigate } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { ResourcesPage } from "./pages/ResourcesPage";
import { SettingsPage } from "./pages/SettingsPage";

function App() {
  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<ResourcesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
```

Add import button to `ResourcesPage` — in the Header area, add an import button that opens ImportDialog. Update `src/pages/ResourcesPage.tsx` to include import state:

Add after `const [installTarget, ...]`:
```typescript
const [showImport, setShowImport] = useState(false);
```

Add `ImportDialog` import at top:
```typescript
import { ImportDialog } from "../components/resource/ImportDialog";
```

In the Header, add a second button by wrapping Header and button together:
```typescript
<div className="flex items-center justify-between mb-6">
  <h2 className="text-xl font-semibold">{categoryTitles[cat] || "Resources"}</h2>
  <div className="flex gap-2">
    <button
      onClick={() => setShowImport(true)}
      className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
    >
      + Import
    </button>
    <button
      onClick={handleRefresh}
      disabled={isRefreshing}
      className="px-3 py-1.5 text-sm bg-white border border-gray-200 rounded-md hover:bg-gray-50 disabled:opacity-50"
    >
      {isRefreshing ? "Refreshing..." : "🔄 Refresh"}
    </button>
  </div>
</div>
```

Add ImportDialog render:
```typescript
{showImport && (
  <ImportDialog
    onClose={() => setShowImport(false)}
    onSuccess={() => {
      setShowImport(false);
      refresh();
    }}
  />
)}
```

- [ ] **Step 5: Verify the full MVP flow**

```bash
npm run tauri dev
```

Test:
1. Browse resources by category (lazy load)
2. Refresh a category (🔄 button)
3. Install a resource to user-level Claude Code
4. Import a resource from local path
5. Visit Settings, view repo path and platforms

- [ ] **Step 6: Commit**

```bash
git add src/ src-tauri/
git commit -m "feat: add import dialog, settings page, and dialog plugin"
```

---

## Task 12: Project Management (Register + View)

**Files:**
- Create: `src/hooks/useProjects.ts`
- Create: `src/components/project/ProjectAddDialog.tsx`
- Create: `src/pages/ProjectPage.tsx`
- Modify: `src/components/layout/Sidebar.tsx` (add project list)
- Modify: `src/App.tsx` (add project route)

- [ ] **Step 1: Create useProjects hook**

Create `src/hooks/useProjects.ts`:

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "../lib/types";

// Store projects in-memory for MVP (persisted via Tauri commands later)
let projectsCache: Project[] = [];

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => Promise.resolve(projectsCache),
  });
}

export function useAddProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (project: Project) => {
      projectsCache = [...projectsCache, project];
      return project;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useRemoveProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      projectsCache = projectsCache.filter((p) => p.id !== id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
```

- [ ] **Step 2: Create ProjectAddDialog**

Create `src/components/project/ProjectAddDialog.tsx`:

```typescript
import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import { useAddProject } from "../../hooks/useProjects";

interface ProjectAddDialogProps {
  onClose: () => void;
}

export function ProjectAddDialog({ onClose }: ProjectAddDialogProps) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const addProject = useAddProject();

  const handleBrowse = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (selected) {
      setPath(selected as string);
      if (!name) {
        const parts = (selected as string).split("/");
        setName(parts[parts.length - 1] || "");
      }
    }
  };

  const handleAdd = async () => {
    setError(null);
    try {
      const project = await api.registerProject(name, path);
      addProject.mutate(project);
      onClose();
    } catch (e: any) {
      setError(typeof e === "string" ? e : e.message);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Add Project</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">
          Project Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4"
        />

        <label className="block text-sm font-medium text-gray-700 mb-1">
          Project Path
        </label>
        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm"
          />
          <button
            onClick={handleBrowse}
            className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Browse
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button
            onClick={handleAdd}
            disabled={!name || !path}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Update Sidebar with project list**

Update `src/components/layout/Sidebar.tsx` — add project section:

```typescript
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useProjects } from "../../hooks/useProjects";
import { ProjectAddDialog } from "../project/ProjectAddDialog";
import type { Category } from "../../lib/types";

const categories: { id: Category | "all"; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "📦" },
  { id: "skill", label: "Skills", icon: "🧩" },
  { id: "agent", label: "Agents", icon: "🤖" },
  { id: "rule", label: "Rules", icon: "📏" },
  { id: "common", label: "Common", icon: "📋" },
];

export function Sidebar() {
  const navigate = useNavigate();
  const { category } = useParams<{ category: string }>();
  const { data: projects = [] } = useProjects();
  const [showAddProject, setShowAddProject] = useState(false);

  return (
    <aside className="w-56 border-r border-gray-200 bg-white flex flex-col">
      <div className="p-4 border-b border-gray-200">
        <h1 className="text-lg font-bold">S-Switch</h1>
      </div>

      <nav className="flex-1 p-2 overflow-auto">
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1">
          Resources
        </div>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => navigate(`/resources/${cat.id}`)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
              category === cat.id
                ? "bg-blue-50 text-blue-700 font-medium"
                : "text-gray-700 hover:bg-gray-100"
            }`}
          >
            <span>{cat.icon}</span>
            {cat.label}
          </button>
        ))}

        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1 mt-4">
          Projects
        </div>
        {projects.map((p) => (
          <button
            key={p.id}
            onClick={() => navigate(`/projects/${p.id}`)}
            className="w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 text-gray-700 hover:bg-gray-100"
          >
            📁 {p.name}
          </button>
        ))}
        <button
          onClick={() => setShowAddProject(true)}
          className="w-full text-left px-3 py-2 rounded-md text-sm text-blue-600 hover:bg-blue-50"
        >
          + Add Project
        </button>
      </nav>

      <div className="p-2 border-t border-gray-200">
        <button
          onClick={() => navigate("/settings")}
          className="w-full text-left px-3 py-2 rounded-md text-sm text-gray-700 hover:bg-gray-100"
        >
          ⚙ Settings
        </button>
      </div>

      {showAddProject && (
        <ProjectAddDialog onClose={() => setShowAddProject(false)} />
      )}
    </aside>
  );
}
```

- [ ] **Step 4: Create ProjectPage (placeholder with install support)**

Create `src/pages/ProjectPage.tsx`:

```typescript
import { useParams } from "react-router-dom";
import { useProjects } from "../hooks/useProjects";
import { Header } from "../components/layout/Header";

export function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { data: projects = [] } = useProjects();
  const project = projects.find((p) => p.id === id);

  if (!project) {
    return <div className="text-gray-500">Project not found</div>;
  }

  return (
    <div>
      <Header title={`📁 ${project.name}`} />
      <div className="text-sm text-gray-500 mb-4">{project.path}</div>
      <p className="text-gray-400">
        Project-level resource view will show installed resources here.
      </p>
    </div>
  );
}
```

- [ ] **Step 5: Update App.tsx routes**

```typescript
import { Routes, Route, Navigate } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { ResourcesPage } from "./pages/ResourcesPage";
import { ProjectPage } from "./pages/ProjectPage";
import { SettingsPage } from "./pages/SettingsPage";

function App() {
  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<ResourcesPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
```

- [ ] **Step 6: Verify full flow**

```bash
npm run tauri dev
```

Test: Add a project via sidebar → project appears → click to view.

- [ ] **Step 7: Commit**

```bash
git add src/
git commit -m "feat: add project registration, sidebar project list, and project page"
```

---

## Task 13: End-to-End Verification + Cleanup

**Files:**
- No new files — verification and cleanup only

- [ ] **Step 1: Full smoke test**

```bash
npm run tauri dev
```

Test the complete MVP flow:

1. **App starts** — sidebar shows categories, no resources loaded yet
2. **Click "Skills"** — lazy scan triggers, resources from `~/.s-switch/skills/` appear
3. **Click "Agents"** — agents loaded on demand
4. **Click 🔄 Refresh** — re-scans, picks up newly added files
5. **Click "Install" on a resource** — dialog opens, select Claude Code + User level → Install → verify symlink exists:
   ```bash
   ls -la ~/.claude/skills/  # or ~/.claude/agents/
   ```
6. **Uninstall** — (via Tauri command, UI support for uninstall button can be added on resource cards that are already installed)
7. **Import** — click "+ Import", browse to a local skill directory → resource appears after refresh
8. **Add Project** — click "+ Add Project", browse to a project directory → appears in sidebar
9. **Settings** — view repo path and platforms

- [ ] **Step 2: Fix any compilation warnings**

```bash
cd /Users/user/Downloads/workspace/usong/s-switch
cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | grep warning
```

Fix any unused imports, dead code warnings, etc.

- [ ] **Step 3: Run TypeScript type check**

```bash
npx tsc --noEmit
```

Fix any type errors.

- [ ] **Step 4: Final commit**

```bash
git add .
git commit -m "feat: S-Switch MVP v0.1.0 — resource management with symlink engine"
```
