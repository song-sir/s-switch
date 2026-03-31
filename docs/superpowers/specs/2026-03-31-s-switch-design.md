# S-Switch Design Spec

**Date**: 2026-03-31
**Status**: Approved
**MVP Version**: v0.1.0

---

## 1. Overview

S-Switch is a cross-platform desktop app (macOS / Windows) that manages AI coding agent resources (skills, agents, rules, common) from a single repository (`~/.s-switch/`), distributing them to platforms like Claude Code and OpenCode via symlinks at user-level or project-level scope.

### Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Tech stack | Tauri 2.x + React 18 + TypeScript + shadcn/ui + SQLite | Cross-platform, lightweight (~10MB), reference cc-switch |
| Architecture | Flat single-crate (Plan A), split when files exceed ~500 lines | Fast MVP, low refactor cost later |
| Data source | Filesystem as truth, SQLite for metadata/cache | No import gate; drop-in resources work after refresh |
| Scan strategy | Lazy-load per category + manual refresh | Fast startup, immediate response to new resources |
| MVP scope | US-1 through US-6 | Core resource management, no MCP/market/cloud |
| MVP platforms | Claude Code + OpenCode | Codex/Gemini in v0.3 |

---

## 2. Data Flow

```
~/.s-switch/             Lazy scan            SQLite (metadata)
  skills/           ───────────────►       resources table
  agents/            on first click +       installations table
  rules/             manual refresh         projects table
  common/                                   scan_state table

      │                                          │
      │  create_symlink()                        │  record installation
      ▼                                          ▼

User-level:
  ~/.claude/skills/security-review  →  ~/.s-switch/skills/security-review/
  ~/.claude/agents/security-reviewer.md  →  ~/.s-switch/agents/security-reviewer.md

Project-level:
  <project>/.claude/skills/xxx  →  ~/.s-switch/skills/xxx/
```

---

## 3. Scan Strategy (Lazy Load + Refresh)

### Startup

- Read `~/.s-switch/config.json` (repo path, platform definitions)
- Verify the four subdirectories exist (`skills/`, `agents/`, `rules/`, `common/`)
- Do NOT scan contents — all categories start as `unloaded`

### First Click on a Category

1. User clicks "Skills" in sidebar
2. Frontend calls `scan_category("skill")`
3. Backend scans `~/.s-switch/skills/`, identifies resources by convention:
   - `skills/` — each **subdirectory** containing `SKILL.md` is a skill
   - `agents/` — each `.md` **file** is an agent
   - `rules/` — each **subdirectory** is a rule group
   - `common/` — each `.md` **file** is a common resource
4. Results written to `resources` table, `scan_state` updated to `loaded`
5. Frontend displays results, caches via TanStack Query

### Manual Refresh

- Each category has a refresh button; top bar has a global refresh
- `refresh_category(category)` re-scans the directory
- Incremental diff against SQLite:
  - New files → insert into `resources`
  - Deleted files → remove from `resources`, mark related installations as orphaned
  - Changed files (mtime) → update record
- Global refresh only re-scans categories already in `loaded` state

### Scan State Table

```sql
CREATE TABLE scan_state (
    category    TEXT PRIMARY KEY,  -- skill | agent | rule | common
    status      TEXT NOT NULL DEFAULT 'unloaded',  -- unloaded | loaded
    scanned_at  DATETIME
);
```

---

## 4. Platform Adapter

### Configuration (`~/.s-switch/config.json`)

```json
{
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
}
```

### Link Type Behavior

| `link_type` | Behavior | Example |
|-------------|----------|---------|
| `directory` | Symlink entire directory | `~/.claude/skills/prd` → `~/.s-switch/skills/prd/` |
| `file` | Symlink single file | `~/.claude/agents/foo.md` → `~/.s-switch/agents/foo.md` |

### Platform Detection

- On startup, check if each platform's `user_config_dir` exists
- `detected` — directory exists, ready for installation
- `not_installed` — directory absent, prompt user to confirm creation before first install

---

## 5. Symlink Engine

### Install Flow

```
install(resource_id, platform, scope, project_id?) →
  1. Resolve source path: repo_path + resource.rel_path
  2. Resolve target path:
     - user:    platform.user_config_dir / mappings[category].dir / resource.name
     - project: project.path / platform.project_config_dir / mappings[category].dir / resource.name
  3. Conflict check:
     - Target does not exist → proceed
     - Target is symlink pointing to same source → skip (idempotent)
     - Target is symlink pointing elsewhere → ConflictError (replace / skip)
     - Target is regular file/dir → ConflictError (overwrite / skip)
  4. Ensure parent directories exist (create recursively)
  5. Create symlink (platform-specific, see Windows section)
  6. Insert into installations table
  7. Return Installation record
```

### Uninstall Flow

```
uninstall(installation_id) →
  1. Read installation record
  2. Verify target is still a symlink pointing to expected source
  3. Remove symlink
  4. Delete installation record
  5. Do NOT touch source file
```

### Cross-Platform Symlink Creation

```rust
fn create_link(source: &Path, target: &Path, is_dir: bool) -> Result<()> {
    #[cfg(unix)]
    std::os::unix::fs::symlink(source, target)?;

    #[cfg(windows)]
    {
        if is_dir {
            // Try symlink first, fall back to junction
            match std::os::windows::fs::symlink_dir(source, target) {
                Ok(_) => {},
                Err(_) => junction::create(source, target)?,
            }
        } else {
            std::os::windows::fs::symlink_file(source, target)?;
        }
    }
    Ok(())
}
```

### Windows Specifics

- First launch: test symlink capability by creating a temp link
- If fails: show one-time guide to enable Developer Mode (Windows 10 1703+)
- Directory links fall back to NTFS junctions (no special permissions needed)

---

## 6. Rust Backend Structure

### File Layout (Flat, Plan A)

```
src-tauri/src/
├── main.rs          # Tauri entry, register all commands
├── commands.rs      # All Tauri command functions
├── scanner.rs       # Filesystem scan (lazy load + refresh)
├── symlink.rs       # Symlink create/remove/verify
├── platform.rs      # Platform adapter (read config.json)
├── db.rs            # SQLite CRUD
├── models.rs        # Data structs: Resource, Installation, Project, etc.
└── error.rs         # Unified error type
```

Split into modules (Plan B structure) when any file exceeds ~500 lines.

### Tauri Commands (Complete MVP List)

```rust
// Scan — lazy load entry points
scan_category(category: &str)
refresh_category(category: &str)
refresh_all()

// Resource CRUD
list_resources(category: Option<&str>) -> Vec<Resource>
get_resource(id: &str) -> Resource
delete_resource(id: &str)
preview_resource(id: &str) -> String

// Installation management
install_resource(resource_id, platform, scope, project_id?) -> Installation
uninstall(installation_id)
batch_install(requests: Vec<InstallRequest>) -> Vec<Result<Installation>>
get_installations(resource_id?) -> Vec<Installation>

// Project management
register_project(path: &str) -> Project
remove_project(id: &str)
list_projects() -> Vec<Project>

// Import
import_from_local(source_path, category) -> Resource
import_from_github(url, category) -> Resource  // shallow clone, copy matching files into repo, delete clone

// Health check
verify_links() -> Vec<HealthReport>

// Platform
list_platforms() -> Vec<Platform>
detect_platforms() -> Vec<PlatformStatus>

// Settings
get_settings() -> Settings
update_settings(settings)
```

---

## 7. Database Schema

```sql
CREATE TABLE resources (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    category   TEXT NOT NULL,   -- skill | agent | rule | common
    rel_path   TEXT NOT NULL,   -- relative to repo root
    is_dir     BOOLEAN NOT NULL,
    mtime      INTEGER,         -- file mtime for incremental scan
    scanned_at DATETIME
);

CREATE TABLE installations (
    id           TEXT PRIMARY KEY,
    resource_id  TEXT NOT NULL REFERENCES resources(id),
    platform     TEXT NOT NULL,  -- claude_code | opencode
    scope        TEXT NOT NULL,  -- user | project
    project_id   TEXT REFERENCES projects(id),
    symlink_path TEXT NOT NULL,
    target_path  TEXT NOT NULL,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE projects (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    path       TEXT NOT NULL UNIQUE,
    pinned     BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE scan_state (
    category    TEXT PRIMARY KEY,
    status      TEXT NOT NULL DEFAULT 'unloaded',
    scanned_at  DATETIME
);
```

---

## 8. Frontend Structure

### Tech Stack

| Concern | Solution |
|---------|----------|
| Routing | React Router v6 (4 routes) |
| Data fetching | TanStack Query — wraps Tauri commands, auto-caching + invalidation |
| State | Zustand — global UI state (selected platform, sidebar collapse) |
| UI components | shadcn/ui (Dialog, Card, Button, Badge, Select, Toast) |
| Styling | TailwindCSS, light mode for MVP |

### Page Structure

```
src/
├── App.tsx
├── main.tsx
├── pages/
│   ├── ResourcesPage.tsx      # Resource list (filtered by category)
│   ├── ProjectPage.tsx        # Single project resource view
│   └── SettingsPage.tsx       # Settings
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   └── Header.tsx
│   ├── resource/
│   │   ├── ResourceList.tsx
│   │   ├── ResourceCard.tsx
│   │   └── ImportDialog.tsx
│   ├── install/
│   │   └── InstallDialog.tsx
│   └── project/
│       ├── ProjectList.tsx
│       └── ProjectAddDialog.tsx
├── hooks/
│   ├── useResources.ts        # TanStack Query hooks for resources
│   ├── useInstallations.ts
│   └── useProjects.ts
├── stores/
│   └── appStore.ts            # Zustand: selected platform, UI state
├── lib/
│   ├── tauri.ts               # Tauri invoke wrappers (typed)
│   └── types.ts               # Shared TypeScript types
└── styles/
    └── globals.css
```

### Key Interactions

1. **Sidebar click "Skills"** → `useResources("skill")` → TanStack Query calls `scan_category("skill")` if `unloaded`, else `list_resources("skill")` → render ResourceList
2. **Click refresh** → invalidate TanStack Query cache → call `refresh_category` → re-render
3. **Click Install on a resource card** → open InstallDialog → select platform + scope → call `install_resource` → Toast success → invalidate installations query
4. **Click sidebar project** → `list_resources` filtered by project installations → show with inherited user-level resources dimmed

---

## 9. Error Handling

| Scenario | Error Type | User-Facing Behavior |
|----------|-----------|---------------------|
| Target path has existing file/dir (not symlink) | `ConflictError` | Dialog: Overwrite / Skip / Cancel |
| Target path has symlink to different source | `ConflictError` | Dialog: Replace / Skip |
| Repo path does not exist | `ConfigError` | Redirect to Settings with message |
| Windows: no symlink permission | `PermissionError` | One-time guide: enable Developer Mode |
| Source file deleted externally | `NotFoundError` | Mark stale, prompt refresh |
| GitHub import fails | `ImportError` | Toast with error detail + retry |

---

## 10. Testing Strategy

| Layer | Scope | Tool |
|-------|-------|------|
| Rust unit tests | scanner, symlink, platform, db | `cargo test` with tempdir |
| Tauri integration | End-to-end command calls | Tauri test utils |
| Frontend components | UI rendering and interactions | Vitest + Testing Library |
| E2E | Critical user flows | Manual (MVP) |

### Core Test Scenarios

1. Scan empty repo → returns empty list
2. Add resource file, refresh → new resource appears
3. Install to user-level → symlink exists, points to correct source
4. Install to project-level → symlink in `<project>/.claude/`
5. Uninstall → symlink removed, source file untouched
6. Conflict: same-name resource exists → correct error with options
7. Orphan detection: delete source → verify_links reports broken link
8. Windows: junction fallback when symlink fails (Windows CI)

---

## 11. Repository Layout (`~/.s-switch/`)

```
~/.s-switch/
├── config.json              # App config (repo path, platform definitions)
├── s-switch.db              # SQLite database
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

---

## 12. Future Roadmap (Non-MVP)

### v0.2 — Enhanced Experience
- Platform resource view (US-7): see all resources installed on a specific agent
- Project resource view (US-8): see full resource config for a project (with user-level inheritance)
- Project pinning
- Monaco editor for resource files
- Batch operations, drag-and-drop import
- Health check and auto-fix
- Dark mode

### v0.3 — Multi-Platform & MCP
- Codex CLI + Gemini CLI platform support
- MCP Server management (US-9)
- MCP Server templates
- GitHub URL import
- Custom platform adapter GUI
- System tray, i18n

### v1.0 — Full Release
- Resource marketplace
- Version management (Git integration)
- Cloud sync
- CLI tool (headless mode)
