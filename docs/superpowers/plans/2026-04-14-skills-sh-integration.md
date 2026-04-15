# Skills.sh Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Add from skills.sh" feature that downloads skills from GitHub repositories via the GitHub Contents API into `~/.s-switch/skills/`, integrating seamlessly with the existing resource management system.

**Architecture:** New Rust module `github.rs` handles GitHub API interaction (fetch skill listings, download files). Three new Tauri commands expose this to the frontend. A new `SkillAddDialog` component provides a three-step UI (input → select → download). Downloaded skills land in `~/.s-switch/skills/` where the existing scanner picks them up automatically.

**Tech Stack:** Rust (`reqwest` for HTTP, `serde_json` for API parsing, `base64` for content decoding), React + TypeScript (Tauri invoke, Tauri event listener for progress)

---

## File Map

| Action | File | Responsibility |
|--------|------|----------------|
| Modify | `src-tauri/Cargo.toml` | Add `reqwest` dependency |
| Create | `src-tauri/src/github.rs` | GitHub API: parse source input, fetch skill list, download skill directories |
| Modify | `src-tauri/src/models.rs` | Add `SkillEntry`, `DownloadResult` structs |
| Modify | `src-tauri/src/error.rs` | Add `GitHub` error variant |
| Modify | `src-tauri/src/commands.rs` | Add 3 new commands: `fetch_repo_skills`, `download_skills`, `check_skills_exist` |
| Modify | `src-tauri/src/lib.rs` | Register new commands + `mod github` |
| Modify | `src/lib/types.ts` | Add `SkillEntry`, `DownloadResult` TS interfaces |
| Modify | `src/lib/tauri.ts` | Add 3 API wrappers |
| Create | `src/components/resource/SkillAddDialog.tsx` | Three-phase dialog (input → select → download) |
| Modify | `src/pages/ResourcesPage.tsx` | Add "Add from skills.sh" button for skills/all categories |

---

### Task 1: Add `reqwest` dependency and `GitHub` error variant

**Files:**
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/src/error.rs`

- [ ] **Step 1: Add reqwest to Cargo.toml**

In `src-tauri/Cargo.toml`, add to `[dependencies]`:

```toml
reqwest = { version = "0.12", features = ["json", "rustls-tls"], default-features = false }
base64 = "0.22"
```

Note: `default-features = false` avoids pulling in `native-tls` which can conflict with Tauri on macOS. `rustls-tls` is pure-Rust TLS.

- [ ] **Step 2: Add GitHub error variant to error.rs**

In `src-tauri/src/error.rs`, add a new variant to `AppError`:

```rust
#[derive(Debug, Serialize, Clone)]
pub enum AppError {
    NotFound(String),
    Conflict(String),
    Config(String),
    Permission(String),
    Import(String),
    Io(String),
    Db(String),
    Git(String),
    GitHub(String),  // NEW
}
```

Add the `Display` match arm:

```rust
AppError::GitHub(msg) => write!(f, "GitHub error: {}", msg),
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: Build succeeds (warnings OK, no errors)

- [ ] **Step 4: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/error.rs
git commit -m "feat: add reqwest dependency and GitHub error variant for skills.sh integration"
```

---

### Task 2: Add data models (`SkillEntry`, `DownloadResult`)

**Files:**
- Modify: `src-tauri/src/models.rs`
- Modify: `src/lib/types.ts`

- [ ] **Step 1: Add Rust structs to models.rs**

Append to `src-tauri/src/models.rs`:

```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillEntry {
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub pre_selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadResult {
    pub name: String,
    pub success: bool,
    pub error: Option<String>,
}
```

`pre_selected` is set to `true` when the user's input URL included this specific skill name (e.g. `skills.sh/vercel-labs/skills/find-skills`).

- [ ] **Step 2: Add TypeScript interfaces to types.ts**

Append to `src/lib/types.ts`:

```typescript
export interface SkillEntry {
  name: string;
  description: string;
  pre_selected: boolean;
}

export interface DownloadResult {
  name: string;
  success: boolean;
  error: string | null;
}
```

- [ ] **Step 3: Verify TS compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No new errors (pre-existing metadata.ts errors OK)

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/models.rs src/lib/types.ts
git commit -m "feat: add SkillEntry and DownloadResult data models"
```

---

### Task 3: Implement `github.rs` — source parser and GitHub API client

**Files:**
- Create: `src-tauri/src/github.rs`

This is the core module. Three public functions: `parse_skill_source`, `fetch_repo_skills`, `download_skills_from_repo`.

- [ ] **Step 1: Create github.rs with source parser**

Create `src-tauri/src/github.rs`:

```rust
use crate::error::AppError;
use crate::models::{DownloadResult, SkillEntry};
use serde::Deserialize;
use std::fs;
use std::path::Path;

/// Parsed GitHub source: (owner, repo, optional_skill_name)
pub struct ParsedSource {
    pub owner: String,
    pub repo: String,
    pub skill: Option<String>,
}

/// Parse user input into owner/repo/optional-skill.
///
/// Supported formats:
/// - "owner/repo"
/// - "https://skills.sh/owner/repo/skill"
/// - "https://github.com/owner/repo"
pub fn parse_skill_source(source: &str) -> Result<ParsedSource, AppError> {
    let s = source.trim().trim_end_matches('/');

    // skills.sh URL: https://skills.sh/owner/repo or https://skills.sh/owner/repo/skill
    if s.contains("skills.sh/") {
        let after = s.split("skills.sh/").nth(1)
            .ok_or_else(|| AppError::GitHub("Invalid skills.sh URL".into()))?;
        let parts: Vec<&str> = after.split('/').filter(|p| !p.is_empty()).collect();
        return match parts.len() {
            2 => Ok(ParsedSource { owner: parts[0].into(), repo: parts[1].into(), skill: None }),
            3.. => Ok(ParsedSource { owner: parts[0].into(), repo: parts[1].into(), skill: Some(parts[2].into()) }),
            _ => Err(AppError::GitHub("URL must contain owner/repo".into())),
        };
    }

    // GitHub URL: https://github.com/owner/repo
    if s.contains("github.com/") {
        let after = s.split("github.com/").nth(1)
            .ok_or_else(|| AppError::GitHub("Invalid GitHub URL".into()))?;
        let parts: Vec<&str> = after.split('/').filter(|p| !p.is_empty()).collect();
        if parts.len() >= 2 {
            return Ok(ParsedSource {
                owner: parts[0].into(),
                repo: parts[1].trim_end_matches(".git").into(),
                skill: None,
            });
        }
        return Err(AppError::GitHub("GitHub URL must contain owner/repo".into()));
    }

    // Short form: owner/repo
    let parts: Vec<&str> = s.split('/').filter(|p| !p.is_empty()).collect();
    if parts.len() == 2 {
        return Ok(ParsedSource { owner: parts[0].into(), repo: parts[1].into(), skill: None });
    }

    Err(AppError::GitHub(format!(
        "Unrecognized format '{}'. Use owner/repo or a skills.sh/GitHub URL.", s
    )))
}

/// GitHub Contents API response item
#[derive(Deserialize)]
struct GhContentItem {
    name: String,
    #[serde(rename = "type")]
    item_type: String,
    download_url: Option<String>,
    path: String,
    content: Option<String>,
}

const USER_AGENT: &str = "S-Switch/0.8.0";

/// Build a reqwest client with the GitHub User-Agent header.
fn gh_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| AppError::GitHub(e.to_string()))
}

/// Fetch the list of skills in a GitHub repo's `skills/` directory.
/// Reads each skill's SKILL.md frontmatter for description.
pub async fn fetch_repo_skills(source: &str) -> Result<(Vec<SkillEntry>, Option<String>), AppError> {
    let parsed = parse_skill_source(source)?;
    let client = gh_client()?;
    let url = format!(
        "https://api.github.com/repos/{}/{}/contents/skills",
        parsed.owner, parsed.repo
    );

    let resp = client.get(&url).send().await
        .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;

    if resp.status() == 404 {
        return Err(AppError::GitHub("Repository not found or has no skills/ directory.".into()));
    }
    if resp.status() == 403 {
        return Err(AppError::GitHub("GitHub API rate limit reached. Please try again later.".into()));
    }
    if !resp.status().is_success() {
        return Err(AppError::GitHub(format!("GitHub API error: {}", resp.status())));
    }

    let items: Vec<GhContentItem> = resp.json().await
        .map_err(|e| AppError::GitHub(format!("Failed to parse response: {}", e)))?;

    let mut skills = Vec::new();
    for item in &items {
        if item.item_type != "dir" { continue; }

        // Fetch SKILL.md for this skill
        let skill_md_url = format!(
            "https://api.github.com/repos/{}/{}/contents/skills/{}/SKILL.md",
            parsed.owner, parsed.repo, item.name
        );
        let md_resp = client.get(&skill_md_url).send().await;
        let description = match md_resp {
            Ok(r) if r.status().is_success() => {
                let md_item: GhContentItem = r.json().await.unwrap_or(GhContentItem {
                    name: String::new(), item_type: String::new(),
                    download_url: None, path: String::new(), content: None,
                });
                md_item.content
                    .and_then(|c| decode_base64_content(&c))
                    .and_then(|text| extract_frontmatter_description(&text))
                    .unwrap_or_default()
            }
            _ => String::new(),  // Skip skills without SKILL.md
        };

        // Only include if SKILL.md exists (description fetch didn't 404)
        let pre_selected = parsed.skill.as_deref() == Some(&item.name);
        skills.push(SkillEntry {
            name: item.name.clone(),
            description,
            pre_selected,
        });
    }

    if skills.is_empty() {
        return Err(AppError::GitHub("No skills found in this repository's skills/ directory.".into()));
    }

    Ok((skills, parsed.skill))
}

/// Download selected skills from a GitHub repo into `dest_dir`.
/// Emits "skill-download-progress" events via the Tauri app handle.
pub async fn download_skills_from_repo<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    source: &str,
    skill_names: &[String],
    dest_dir: &Path,
) -> Vec<DownloadResult> {
    let parsed = match parse_skill_source(source) {
        Ok(p) => p,
        Err(e) => {
            return skill_names.iter().map(|n| DownloadResult {
                name: n.clone(), success: false, error: Some(e.to_string()),
            }).collect();
        }
    };
    let client = match gh_client() {
        Ok(c) => c,
        Err(e) => {
            return skill_names.iter().map(|n| DownloadResult {
                name: n.clone(), success: false, error: Some(e.to_string()),
            }).collect();
        }
    };

    let total = skill_names.len();
    let mut results = Vec::new();

    for (i, skill_name) in skill_names.iter().enumerate() {
        // Emit progress
        let _ = app.emit("skill-download-progress", serde_json::json!({
            "current": i,
            "total": total,
            "name": skill_name,
        }));

        let result = download_single_skill(
            &client, &parsed.owner, &parsed.repo, skill_name, dest_dir,
        ).await;

        results.push(match result {
            Ok(()) => DownloadResult { name: skill_name.clone(), success: true, error: None },
            Err(e) => DownloadResult { name: skill_name.clone(), success: false, error: Some(e.to_string()) },
        });
    }

    // Emit final progress
    let _ = app.emit("skill-download-progress", serde_json::json!({
        "current": total,
        "total": total,
        "name": "",
    }));

    results
}

/// Download a single skill directory recursively.
async fn download_single_skill(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    skill_name: &str,
    dest_dir: &Path,
) -> Result<(), AppError> {
    let skill_dest = dest_dir.join(skill_name);

    // Remove existing directory if present (user chose to overwrite)
    if skill_dest.exists() {
        fs::remove_dir_all(&skill_dest)
            .map_err(|e| AppError::Io(format!("Failed to remove existing skill: {}", e)))?;
    }
    fs::create_dir_all(&skill_dest)?;

    // Fetch directory listing
    let url = format!(
        "https://api.github.com/repos/{}/{}/contents/skills/{}",
        owner, repo, skill_name
    );
    let resp = client.get(&url).send().await
        .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;

    if !resp.status().is_success() {
        return Err(AppError::GitHub(format!("Failed to list skill '{}': {}", skill_name, resp.status())));
    }

    let items: Vec<GhContentItem> = resp.json().await
        .map_err(|e| AppError::GitHub(format!("Parse error: {}", e)))?;

    // Download each file recursively
    download_directory_contents(client, owner, repo, &items, &skill_dest).await
}

/// Recursively download files from a GitHub directory listing.
async fn download_directory_contents(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    items: &[GhContentItem],
    local_dir: &Path,
) -> Result<(), AppError> {
    for item in items {
        let local_path = local_dir.join(&item.name);

        if item.item_type == "dir" {
            // Recurse into subdirectory
            fs::create_dir_all(&local_path)?;
            let url = format!(
                "https://api.github.com/repos/{}/{}/contents/{}",
                owner, repo, item.path
            );
            let resp = client.get(&url).send().await
                .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;
            if resp.status().is_success() {
                let sub_items: Vec<GhContentItem> = resp.json().await
                    .map_err(|e| AppError::GitHub(format!("Parse error: {}", e)))?;
                download_directory_contents(client, owner, repo, &sub_items, &local_path).await?;
            }
        } else if item.item_type == "file" {
            // Download file via download_url
            if let Some(dl_url) = &item.download_url {
                let file_resp = client.get(dl_url).send().await
                    .map_err(|e| AppError::GitHub(format!("Download error: {}", e)))?;
                let bytes = file_resp.bytes().await
                    .map_err(|e| AppError::GitHub(format!("Read error: {}", e)))?;
                fs::write(&local_path, &bytes)?;
            }
        }
    }
    Ok(())
}

/// Decode base64-encoded content from GitHub API (may contain newlines).
fn decode_base64_content(encoded: &str) -> Option<String> {
    use base64::Engine;
    let cleaned = encoded.replace('\n', "");
    let bytes = base64::engine::general_purpose::STANDARD.decode(cleaned).ok()?;
    String::from_utf8(bytes).ok()
}

/// Extract `description:` from YAML frontmatter.
/// Reuses the same logic as scanner.rs but works on a string.
fn extract_frontmatter_description(content: &str) -> Option<String> {
    if !content.starts_with("---") {
        return None;
    }
    let rest = &content[3..];
    let end = rest.find("---")?;
    let frontmatter = &rest[..end];

    for line in frontmatter.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("description:") {
            let desc = trimmed["description:".len()..].trim();
            let desc = desc.trim_matches('"').trim_matches('\'');
            if !desc.is_empty() {
                return Some(desc.to_string());
            }
        }
    }
    None
}
```

- [ ] **Step 2: Register the module in lib.rs**

In `src-tauri/src/lib.rs`, add after `mod git;`:

```rust
mod github;
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: Build succeeds

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/github.rs src-tauri/src/lib.rs
git commit -m "feat: add github.rs module for skills.sh GitHub API integration"
```

---

### Task 4: Add Tauri commands (`fetch_repo_skills`, `download_skills`, `check_skills_exist`)

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add commands to commands.rs**

Append these three commands at the end of `src-tauri/src/commands.rs` (before the closing of the file):

```rust
// --- Skills.sh integration commands ---

#[tauri::command]
pub async fn fetch_repo_skills(source: String) -> Result<Vec<crate::models::SkillEntry>, String> {
    crate::github::fetch_repo_skills(&source)
        .await
        .map(|(skills, _)| skills)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn download_skills(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    source: String,
    skills: Vec<String>,
) -> Result<Vec<crate::models::DownloadResult>, String> {
    let config = state.config.lock().unwrap().clone();
    let repo_path = platform::expand_tilde(&config.repo_path);
    let skills_dir = repo_path.join("skills");

    // Ensure skills directory exists
    if !skills_dir.exists() {
        std::fs::create_dir_all(&skills_dir).map_err(|e| e.to_string())?;
    }

    let results = crate::github::download_skills_from_repo(
        &app, &source, &skills, &skills_dir,
    ).await;

    Ok(results)
}

#[tauri::command]
pub fn check_skills_exist(
    state: State<'_, AppState>,
    names: Vec<String>,
) -> Result<Vec<String>, String> {
    let config = state.config.lock().unwrap();
    let repo_path = platform::expand_tilde(&config.repo_path);
    let skills_dir = repo_path.join("skills");

    let existing: Vec<String> = names.into_iter()
        .filter(|name| skills_dir.join(name).exists())
        .collect();

    Ok(existing)
}
```

- [ ] **Step 2: Register commands in lib.rs invoke_handler**

In `src-tauri/src/lib.rs`, add to the `invoke_handler` macro, after the project commands section:

```rust
            // Skills.sh integration commands
            commands::fetch_repo_skills,
            commands::download_skills,
            commands::check_skills_exist,
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: Build succeeds

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
git commit -m "feat: add fetch_repo_skills, download_skills, check_skills_exist commands"
```

---

### Task 5: Add frontend API wrappers

**Files:**
- Modify: `src/lib/tauri.ts`

- [ ] **Step 1: Add API wrappers to tauri.ts**

In `src/lib/tauri.ts`, update the import to include `SkillEntry` and `DownloadResult`:

```typescript
import type { Resource, Installation, Project, PlatformStatus, AppConfig, HealthReport, ProjectRef, InstallStatus, ConfigProfile, ConfigMeta, Repo, RepoInstallation, SkillEntry, DownloadResult } from "./types";
```

Add these three methods inside the `api` object, after the project commands section:

```typescript
  // Skills.sh integration commands
  fetchRepoSkills: (source: string) =>
    invoke<SkillEntry[]>("fetch_repo_skills", { source }),
  downloadSkills: (source: string, skills: string[]) =>
    invoke<DownloadResult[]>("download_skills", { source, skills }),
  checkSkillsExist: (names: string[]) =>
    invoke<string[]>("check_skills_exist", { names }),
```

- [ ] **Step 2: Verify TS compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add src/lib/tauri.ts
git commit -m "feat: add frontend API wrappers for skills.sh commands"
```

---

### Task 6: Create `SkillAddDialog` component

**Files:**
- Create: `src/components/resource/SkillAddDialog.tsx`

- [ ] **Step 1: Create the dialog component**

Create `src/components/resource/SkillAddDialog.tsx`:

```tsx
import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../stores/appStore";
import type { SkillEntry } from "../../lib/types";

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

type Phase = "idle" | "fetching" | "selecting" | "downloading";

export function SkillAddDialog({ onClose, onSuccess }: Props) {
  const [source, setSource] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [existingSkills, setExistingSkills] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showToast = useAppStore((s) => s.showToast);

  const handleFetch = async () => {
    if (!source.trim()) return;
    setPhase("fetching");
    setError(null);

    try {
      const entries = await api.fetchRepoSkills(source.trim());

      // Check which already exist locally
      const names = entries.map((e) => e.name);
      const existing = await api.checkSkillsExist(names);
      setExistingSkills(new Set(existing));

      // Auto-select pre_selected skills
      const preSelected = new Set(entries.filter((e) => e.pre_selected).map((e) => e.name));
      setSelected(preSelected);

      setSkills(entries);
      setPhase("selecting");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      setError(msg);
      setPhase("idle");
    }
  };

  const toggleSkill = (name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleDownload = async () => {
    if (selected.size === 0) return;
    setPhase("downloading");
    setError(null);

    const unlisten = await listen<{ current: number; total: number; name: string }>(
      "skill-download-progress",
      (event) => setProgress(event.payload),
    );

    try {
      const results = await api.downloadSkills(source.trim(), Array.from(selected));
      unlisten();

      const failed = results.filter((r) => !r.success);
      const succeeded = results.filter((r) => r.success);

      if (failed.length > 0 && succeeded.length > 0) {
        showToast(
          `Added ${succeeded.length} skill(s). Failed: ${failed.map((f) => `${f.name} (${f.error})`).join(", ")}`,
          "error",
        );
      } else if (failed.length > 0) {
        showToast(`Download failed: ${failed.map((f) => `${f.name} (${f.error})`).join(", ")}`, "error");
      } else {
        showToast(`Added ${succeeded.length} skill(s) successfully`, "success");
      }

      onSuccess();
    } catch (e: unknown) {
      unlisten();
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Download failed: ${msg}`, "error");
      setPhase("selecting");
    }
  };

  const isDisabled = phase === "fetching" || phase === "downloading";

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Add from skills.sh</h2>

        {/* Source input */}
        <div className="mb-3">
          <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="owner/repo or skills.sh URL"
              disabled={isDisabled}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && phase === "idle" && handleFetch()}
            />
          </div>
          <p className="mt-1 text-xs text-gray-400">
            e.g. vercel-labs/skills or https://skills.sh/vercel-labs/skills/find-skills
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Skill list (selecting phase) */}
        {phase === "selecting" && skills.length > 0 && (
          <div className="mb-3">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Found {skills.length} skill(s)
            </label>
            <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
              {skills.map((skill) => (
                <label
                  key={skill.name}
                  className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(skill.name)}
                    onChange={() => toggleSkill(skill.name)}
                    className="mt-0.5 rounded border-gray-300"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-900">{skill.name}</span>
                      {existingSkills.has(skill.name) && (
                        <span className="text-xs px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded">
                          already exists
                        </span>
                      )}
                    </div>
                    {skill.description && (
                      <p className="text-xs text-gray-500 truncate">{skill.description}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Download progress */}
        {phase === "downloading" && progress && (
          <div className="mb-3">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Downloading {progress.name}...</span>
              <span>{progress.current}/{progress.total}</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${Math.min((progress.current / Math.max(progress.total, 1)) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Buttons */}
        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={onClose}
            disabled={isDisabled}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>

          {phase === "idle" || phase === "fetching" ? (
            <button
              onClick={handleFetch}
              disabled={!source.trim() || phase === "fetching"}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {phase === "fetching" ? "Fetching..." : "Fetch Skills"}
            </button>
          ) : phase === "selecting" ? (
            <button
              onClick={handleDownload}
              disabled={selected.size === 0}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              Add {selected.size} Skill{selected.size !== 1 ? "s" : ""}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TS compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add src/components/resource/SkillAddDialog.tsx
git commit -m "feat: add SkillAddDialog component for skills.sh integration"
```

---

### Task 7: Add "Add from skills.sh" button to ResourcesPage

**Files:**
- Modify: `src/pages/ResourcesPage.tsx`

- [ ] **Step 1: Import SkillAddDialog and add state**

In `src/pages/ResourcesPage.tsx`:

Add import at top:

```typescript
import { SkillAddDialog } from "../components/resource/SkillAddDialog";
```

Add state after `const [showImport, setShowImport] = useState(false);`:

```typescript
const [showSkillAdd, setShowSkillAdd] = useState(false);
```

- [ ] **Step 2: Add button to Header actions**

Replace the `actions` prop in the `<Header>` component:

```tsx
        actions={
          <div className="flex gap-2">
            {(cat === "all" || cat === "skill") && (
              <button
                onClick={() => setShowSkillAdd(true)}
                className="px-3 py-1.5 text-sm border border-blue-600 text-blue-600 rounded-md hover:bg-blue-50"
              >
                + skills.sh
              </button>
            )}
            <button onClick={() => setShowImport(true)}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">
              + Import
            </button>
          </div>
        }
```

- [ ] **Step 3: Add dialog rendering**

After the `{showImport && ...}` block, add:

```tsx
      {showSkillAdd && (
        <SkillAddDialog
          onClose={() => setShowSkillAdd(false)}
          onSuccess={async () => {
            setShowSkillAdd(false);
            await refresh();
          }}
        />
      )}
```

- [ ] **Step 4: Verify TS compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No new errors

- [ ] **Step 5: Commit**

```bash
git add src/pages/ResourcesPage.tsx
git commit -m "feat: add 'Add from skills.sh' button to ResourcesPage"
```

---

### Task 8: Manual end-to-end verification

**Files:** None (testing only)

- [ ] **Step 1: Start the dev server**

Run: `npm run tauri dev`
Expected: App launches without errors

- [ ] **Step 2: Navigate to Skills page**

1. Click "Skills" in the sidebar
2. Verify "skills.sh" button appears next to "Import" in the header
3. Verify the button does NOT appear on Agents, Rules, or Commands pages

- [ ] **Step 3: Test the fetch flow**

1. Click "+ skills.sh" button
2. Enter `vercel-labs/skills` in the source input
3. Click "Fetch Skills"
4. Verify: loading state shown, then skill list appears with checkboxes
5. Verify: each skill shows name and description

- [ ] **Step 4: Test the download flow**

1. Select 1-2 skills from the list
2. Click "Add N Skills"
3. Verify: progress bar shows download progress
4. Verify: Toast notification on completion
5. Verify: dialog closes and skills appear in the resource list
6. Navigate to a downloaded skill's detail page — verify content is readable

- [ ] **Step 5: Test skills.sh URL with pre-selection**

1. Open the dialog again
2. Enter `https://skills.sh/vercel-labs/skills/find-skills`
3. Click "Fetch Skills"
4. Verify: `find-skills` is auto-checked, "already exists" badge shows (from Step 4)

- [ ] **Step 6: Test error cases**

1. Enter `nonexistent/repo123456` → Should show "Repository not found" error
2. Enter `invalid-format` → Should show format error

- [ ] **Step 7: Verify the "all" page also shows the button**

1. Navigate to "All Resources"
2. Verify "+ skills.sh" button is visible

- [ ] **Step 8: Commit any fixes found during testing**

If any issues were found and fixed during testing, commit them:
```bash
git add -A
git commit -m "fix: address issues found during skills.sh integration testing"
```

---

### Task 9: Update CLAUDE.md documentation

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add skills.sh integration section to CLAUDE.md**

Add a new section under `### v0.8.0 Skills.sh Integration — [status]` in the development progress area. Update the following areas:

1. In the **后端文件** table, add `github.rs` entry:

```markdown
| `github.rs` | GitHub API 交互模块：`parse_skill_source`（输入解析）、`fetch_repo_skills`（扫描仓库 skills 列表）、`download_skills_from_repo`（下载 skill 目录到本地），使用 `reqwest` + `base64` |
```

2. In `commands.rs` description, update command count: add 3 skills.sh commands to the total.

3. In the **前端文件** table, add:

```markdown
| `components/resource/SkillAddDialog.tsx` | 从 skills.sh 添加 skill 对话框（三阶段：输入源 → 选择 skills → 下载进度） |
```

4. Update `tauri.ts` and `types.ts` descriptions to mention the new wrappers/types.

5. Add version entry in the development progress section:

```markdown
### v0.8.0 Skills.sh Integration — 已完成

| 功能 | 说明 |
|------|------|
| skills.sh 支持 | 从 GitHub 仓库获取 skills 到 ~/.s-switch/skills/，通过 GitHub Contents API |
| SkillAddDialog | 三步交互：输入源（owner/repo 或 skills.sh URL）→ 选择 skills（多选+已存在检测）→ 下载进度 |
| 输入格式 | 支持 owner/repo、skills.sh URL、GitHub URL |
| 错误处理 | 仓库 404、无 skills 目录、API 速率限制、网络错误、部分下载失败 |
| 与现有集成 | 下载到 ~/.s-switch/skills/ 后自动被 scanner 识别，复用现有安装/卸载流程 |
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md with v0.8.0 skills.sh integration details"
```
