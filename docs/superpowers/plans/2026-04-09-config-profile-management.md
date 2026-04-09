# Config Profile Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-profile config management for Claude Code's `settings.json`, with form-based model/API editing and full JSON editor, integrated as a Config tab in PlatformPage.

**Architecture:** New Rust module `config_profile.rs` handles file-system-based profile CRUD (read/write JSON files in `~/.s-switch/configs/claude_code/`). Frontend adds a Config tab to PlatformPage with profile list, model/API form, and JSON editor with bidirectional sync. Profiles are plain JSON files; `meta.json` tracks the active profile.

**Tech Stack:** Tauri 2 (Rust), React 18, TypeScript, TailwindCSS v4, TanStack Query, Zustand

---

### Task 1: Rust data structures and config_profile module

**Files:**
- Create: `src-tauri/src/config_profile.rs`
- Modify: `src-tauri/src/models.rs`

- [ ] **Step 1: Add ConfigProfile and ConfigMeta structs to models.rs**

Add at the end of `src-tauri/src/models.rs`:

```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigProfile {
    pub name: String,
    pub is_active: bool,
    pub content: String,
    pub modified_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigMeta {
    pub active_profile: String,
    pub config_file: String,
    pub config_path: String,
}
```

- [ ] **Step 2: Create config_profile.rs with helper functions**

Create `src-tauri/src/config_profile.rs`:

```rust
use crate::error::AppError;
use crate::models::{ConfigMeta, ConfigProfile};
use crate::platform;
use std::fs;
use std::path::PathBuf;

/// Get the profiles directory for a platform: ~/.s-switch/configs/{platform_id}/
fn profiles_dir(repo_path: &str, platform_id: &str) -> PathBuf {
    platform::expand_tilde(repo_path)
        .join("configs")
        .join(platform_id)
}

/// Get the meta.json path for a platform
fn meta_path(repo_path: &str, platform_id: &str) -> PathBuf {
    profiles_dir(repo_path, platform_id).join("meta.json")
}

/// Get the config file path for the platform's live config (e.g. ~/.claude/settings.json)
fn live_config_path(platform_id: &str, config: &crate::models::AppConfig) -> Result<PathBuf, AppError> {
    let platform = config.platforms.get(platform_id)
        .ok_or_else(|| AppError::NotFound(format!("Platform not found: {}", platform_id)))?;
    let config_file = match platform_id {
        "claude_code" => "settings.json",
        "opencode" => "opencode.json",
        _ => return Err(AppError::Config(format!("Unknown config file for platform: {}", platform_id))),
    };
    Ok(platform::expand_tilde(&platform.user_config_dir).join(config_file))
}

/// Read meta.json, returning None if it doesn't exist
fn read_meta(repo_path: &str, platform_id: &str) -> Result<Option<ConfigMeta>, AppError> {
    let path = meta_path(repo_path, platform_id);
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path)?;
    let meta: ConfigMeta = serde_json::from_str(&content)?;
    Ok(Some(meta))
}

/// Write meta.json
fn write_meta(repo_path: &str, platform_id: &str, meta: &ConfigMeta) -> Result<(), AppError> {
    let path = meta_path(repo_path, platform_id);
    let json = serde_json::to_string_pretty(meta)?;
    fs::write(&path, json)?;
    Ok(())
}

/// Initialize config profiles for a platform.
/// Creates the directory, detects existing config, creates default profile.
pub fn init_profiles(
    platform_id: &str,
    config: &crate::models::AppConfig,
) -> Result<ConfigMeta, AppError> {
    let dir = profiles_dir(&config.repo_path, platform_id);
    fs::create_dir_all(&dir)?;

    // If meta.json already exists, just return it
    if let Some(meta) = read_meta(&config.repo_path, platform_id)? {
        return Ok(meta);
    }

    // Detect existing live config
    let live_path = live_config_path(platform_id, config)?;
    let default_content = if live_path.exists() {
        fs::read_to_string(&live_path)?
    } else {
        "{}".to_string()
    };

    // Write default.json
    let default_profile_path = dir.join("default.json");
    fs::write(&default_profile_path, &default_content)?;

    // Write meta.json
    let config_file = live_path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();
    let meta = ConfigMeta {
        active_profile: "default".to_string(),
        config_file,
        config_path: live_path.to_string_lossy().to_string(),
    };
    write_meta(&config.repo_path, platform_id, &meta)?;

    Ok(meta)
}

/// List all profiles for a platform
pub fn list_profiles(
    platform_id: &str,
    config: &crate::models::AppConfig,
) -> Result<Vec<ConfigProfile>, AppError> {
    let dir = profiles_dir(&config.repo_path, platform_id);
    if !dir.exists() {
        return Ok(vec![]);
    }

    let meta = read_meta(&config.repo_path, platform_id)?;
    let active_name = meta.as_ref().map(|m| m.active_profile.as_str()).unwrap_or("");

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().map(|e| e == "json").unwrap_or(false) {
            let file_name = path.file_stem().unwrap_or_default().to_string_lossy().to_string();
            if file_name == "meta" {
                continue;
            }
            let content = fs::read_to_string(&path)?;
            let modified_at = entry.metadata()?
                .modified()?
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            profiles.push(ConfigProfile {
                name: file_name.clone(),
                is_active: file_name == active_name,
                content,
                modified_at,
            });
        }
    }

    // Sort: active first, then alphabetical
    profiles.sort_by(|a, b| {
        if a.is_active && !b.is_active { return std::cmp::Ordering::Less; }
        if !a.is_active && b.is_active { return std::cmp::Ordering::Greater; }
        a.name.cmp(&b.name)
    });

    Ok(profiles)
}

/// Get a single profile by name
pub fn get_profile(
    platform_id: &str,
    profile_name: &str,
    config: &crate::models::AppConfig,
) -> Result<ConfigProfile, AppError> {
    let dir = profiles_dir(&config.repo_path, platform_id);
    let path = dir.join(format!("{}.json", profile_name));
    if !path.exists() {
        return Err(AppError::NotFound(format!("Profile not found: {}", profile_name)));
    }

    let meta = read_meta(&config.repo_path, platform_id)?;
    let active_name = meta.as_ref().map(|m| m.active_profile.as_str()).unwrap_or("");
    let content = fs::read_to_string(&path)?;
    let modified_at = path.metadata()?
        .modified()?
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    Ok(ConfigProfile {
        name: profile_name.to_string(),
        is_active: profile_name == active_name,
        content,
        modified_at,
    })
}

/// Save a profile (write JSON content to file).
/// If this is the active profile, also overwrite the live config.
pub fn save_profile(
    platform_id: &str,
    profile_name: &str,
    content: &str,
    config: &crate::models::AppConfig,
) -> Result<(), AppError> {
    // Validate JSON
    serde_json::from_str::<serde_json::Value>(content)?;

    let dir = profiles_dir(&config.repo_path, platform_id);
    fs::create_dir_all(&dir)?;
    let path = dir.join(format!("{}.json", profile_name));
    fs::write(&path, content)?;

    // If active profile, also write to live config
    let meta = read_meta(&config.repo_path, platform_id)?;
    if meta.as_ref().map(|m| m.active_profile.as_str()) == Some(profile_name) {
        let live_path = live_config_path(platform_id, config)?;
        if let Some(parent) = live_path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&live_path, content)?;
    }

    Ok(())
}

/// Delete a profile. Cannot delete the active profile.
pub fn delete_profile(
    platform_id: &str,
    profile_name: &str,
    config: &crate::models::AppConfig,
) -> Result<(), AppError> {
    let meta = read_meta(&config.repo_path, platform_id)?;
    if meta.as_ref().map(|m| m.active_profile.as_str()) == Some(profile_name) {
        return Err(AppError::Conflict("Cannot delete the active profile".to_string()));
    }

    let dir = profiles_dir(&config.repo_path, platform_id);
    let path = dir.join(format!("{}.json", profile_name));
    if !path.exists() {
        return Err(AppError::NotFound(format!("Profile not found: {}", profile_name)));
    }
    fs::remove_file(&path)?;
    Ok(())
}

/// Apply a profile: auto-save current live config to current active profile,
/// then write target profile content to live config, update meta.
pub fn apply_profile(
    platform_id: &str,
    profile_name: &str,
    config: &crate::models::AppConfig,
) -> Result<(), AppError> {
    let dir = profiles_dir(&config.repo_path, platform_id);
    let target_path = dir.join(format!("{}.json", profile_name));
    if !target_path.exists() {
        return Err(AppError::NotFound(format!("Profile not found: {}", profile_name)));
    }

    let live_path = live_config_path(platform_id, config)?;

    // Step 1: Auto-save current live config to the currently active profile
    let meta = read_meta(&config.repo_path, platform_id)?
        .ok_or_else(|| AppError::Config("No meta.json found. Run init first.".to_string()))?;

    if live_path.exists() {
        let live_content = fs::read_to_string(&live_path)?;
        let current_profile_path = dir.join(format!("{}.json", meta.active_profile));
        fs::write(&current_profile_path, &live_content)?;
    }

    // Step 2: Write target profile content to live config
    let target_content = fs::read_to_string(&target_path)?;
    if let Some(parent) = live_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&live_path, &target_content)?;

    // Step 3: Update meta
    let new_meta = ConfigMeta {
        active_profile: profile_name.to_string(),
        ..meta
    };
    write_meta(&config.repo_path, platform_id, &new_meta)?;

    Ok(())
}

/// Get the config meta for a platform
pub fn get_meta(
    platform_id: &str,
    config: &crate::models::AppConfig,
) -> Result<ConfigMeta, AppError> {
    read_meta(&config.repo_path, platform_id)?
        .ok_or_else(|| AppError::NotFound("Config not initialized. Call init first.".to_string()))
}
```

- [ ] **Step 3: Register the module in lib.rs**

Add `mod config_profile;` to `src-tauri/src/lib.rs` after the existing module declarations:

```rust
mod commands;
mod config_profile;
mod db;
mod error;
mod models;
mod platform;
mod scanner;
mod symlink;
```

- [ ] **Step 4: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: `Finished` with no errors

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/config_profile.rs src-tauri/src/models.rs src-tauri/src/lib.rs
git commit -m "feat: add config_profile module with profile CRUD and apply logic"
```

---

### Task 2: Tauri commands for config profiles

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add 7 new Tauri commands to commands.rs**

Add at the end of `src-tauri/src/commands.rs`, before closing:

```rust
use crate::config_profile;

#[tauri::command]
pub fn init_config_profiles(
    state: State<'_, AppState>,
    platform_id: String,
) -> Result<crate::models::ConfigMeta, String> {
    let config = state.config.lock().unwrap();
    config_profile::init_profiles(&platform_id, &config).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_config_profiles(
    state: State<'_, AppState>,
    platform_id: String,
) -> Result<Vec<crate::models::ConfigProfile>, String> {
    let config = state.config.lock().unwrap();
    config_profile::list_profiles(&platform_id, &config).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_config_profile(
    state: State<'_, AppState>,
    platform_id: String,
    profile_name: String,
) -> Result<crate::models::ConfigProfile, String> {
    let config = state.config.lock().unwrap();
    config_profile::get_profile(&platform_id, &profile_name, &config).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_config_profile(
    state: State<'_, AppState>,
    platform_id: String,
    profile_name: String,
    content: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    config_profile::save_profile(&platform_id, &profile_name, &content, &config)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_config_profile(
    state: State<'_, AppState>,
    platform_id: String,
    profile_name: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    config_profile::delete_profile(&platform_id, &profile_name, &config)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn apply_config_profile(
    state: State<'_, AppState>,
    platform_id: String,
    profile_name: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    config_profile::apply_profile(&platform_id, &profile_name, &config)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_config_meta(
    state: State<'_, AppState>,
    platform_id: String,
) -> Result<crate::models::ConfigMeta, String> {
    let config = state.config.lock().unwrap();
    config_profile::get_meta(&platform_id, &config).map_err(|e| e.to_string())
}
```

- [ ] **Step 2: Register new commands in lib.rs invoke_handler**

In `src-tauri/src/lib.rs`, add to the `invoke_handler` list:

```rust
        .invoke_handler(tauri::generate_handler![
            commands::scan_category,
            commands::refresh_category,
            commands::refresh_all,
            commands::preview_resource,
            commands::delete_resource,
            commands::install_resource,
            commands::uninstall_resource,
            commands::check_resource_installed,
            commands::register_project,
            commands::import_from_local,
            commands::list_platforms,
            commands::verify_links,
            commands::get_settings,
            commands::update_settings,
            // Config profile commands
            commands::init_config_profiles,
            commands::list_config_profiles,
            commands::get_config_profile,
            commands::save_config_profile,
            commands::delete_config_profile,
            commands::apply_config_profile,
            commands::get_config_meta,
        ])
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: `Finished` with no errors

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
git commit -m "feat: add Tauri commands for config profile management"
```

---

### Task 3: Frontend TypeScript types and Tauri API wrappers

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/tauri.ts`

- [ ] **Step 1: Add TypeScript types to types.ts**

Add at the end of `src/lib/types.ts`:

```typescript
export interface ConfigProfile {
  name: string;
  is_active: boolean;
  content: string;
  modified_at: number;
}

export interface ConfigMeta {
  active_profile: string;
  config_file: string;
  config_path: string;
}
```

- [ ] **Step 2: Add API wrappers to tauri.ts**

Add to the `api` object in `src/lib/tauri.ts`:

```typescript
  // Config profile commands
  initConfigProfiles: (platformId: string) =>
    invoke<ConfigMeta>("init_config_profiles", { platformId }),
  listConfigProfiles: (platformId: string) =>
    invoke<ConfigProfile[]>("list_config_profiles", { platformId }),
  getConfigProfile: (platformId: string, profileName: string) =>
    invoke<ConfigProfile>("get_config_profile", { platformId, profileName }),
  saveConfigProfile: (platformId: string, profileName: string, content: string) =>
    invoke<void>("save_config_profile", { platformId, profileName, content }),
  deleteConfigProfile: (platformId: string, profileName: string) =>
    invoke<void>("delete_config_profile", { platformId, profileName }),
  applyConfigProfile: (platformId: string, profileName: string) =>
    invoke<void>("apply_config_profile", { platformId, profileName }),
  getConfigMeta: (platformId: string) =>
    invoke<ConfigMeta>("get_config_meta", { platformId }),
```

Update the import line at top of `tauri.ts` to include the new types:

```typescript
import type { Resource, Installation, Project, PlatformStatus, AppConfig, HealthReport, ProjectRef, InstallStatus, ConfigProfile, ConfigMeta } from "./types";
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/lib/types.ts src/lib/tauri.ts
git commit -m "feat: add frontend types and API wrappers for config profiles"
```

---

### Task 4: TanStack Query hooks for config profiles

**Files:**
- Create: `src/hooks/useConfigProfiles.ts`

- [ ] **Step 1: Create useConfigProfiles.ts**

Create `src/hooks/useConfigProfiles.ts`:

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";

export function useInitConfigProfiles(platformId: string) {
  return useQuery({
    queryKey: ["config-meta", platformId],
    queryFn: () => api.initConfigProfiles(platformId),
    enabled: !!platformId,
  });
}

export function useConfigProfiles(platformId: string, enabled = true) {
  return useQuery({
    queryKey: ["config-profiles", platformId],
    queryFn: () => api.listConfigProfiles(platformId),
    enabled: enabled && !!platformId,
  });
}

export function useConfigProfile(platformId: string, profileName: string, enabled = true) {
  return useQuery({
    queryKey: ["config-profile", platformId, profileName],
    queryFn: () => api.getConfigProfile(platformId, profileName),
    enabled: enabled && !!platformId && !!profileName,
  });
}

export function useSaveConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ profileName, content }: { profileName: string; content: string }) =>
      api.saveConfigProfile(platformId, profileName, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platformId] });
    },
  });
}

export function useDeleteConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileName: string) =>
      api.deleteConfigProfile(platformId, profileName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
    },
  });
}

export function useApplyConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileName: string) =>
      api.applyConfigProfile(platformId, profileName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-meta", platformId] });
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useConfigProfiles.ts
git commit -m "feat: add TanStack Query hooks for config profile CRUD"
```

---

### Task 5: Zustand store update for tab state

**Files:**
- Modify: `src/stores/appStore.ts`

- [ ] **Step 1: Add platformActiveTab to store**

Add to the `AppState` interface in `src/stores/appStore.ts`:

```typescript
  // Track which tab is active on platform pages (key: platformId, value: "resources" | "config")
  platformActiveTab: Record<string, "resources" | "config">;
  setPlatformActiveTab: (platformId: string, tab: "resources" | "config") => void;
```

Add to the `create` initializer:

```typescript
  platformActiveTab: {},
  setPlatformActiveTab: (platformId, tab) =>
    set((state) => ({
      platformActiveTab: { ...state.platformActiveTab, [platformId]: tab },
    })),
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/stores/appStore.ts
git commit -m "feat: add platformActiveTab to Zustand store"
```

---

### Task 6: ProfileList component

**Files:**
- Create: `src/components/config/ProfileList.tsx`

- [ ] **Step 1: Create ProfileList component**

```bash
mkdir -p src/components/config
```

Create `src/components/config/ProfileList.tsx`:

```tsx
import { useState } from "react";
import type { ConfigProfile } from "../../lib/types";

interface ProfileListProps {
  profiles: ConfigProfile[];
  selectedProfile: string;
  onSelect: (name: string) => void;
  onCreate: (name: string) => void;
}

export function ProfileList({ profiles, selectedProfile, onSelect, onCreate }: ProfileListProps) {
  const [showInput, setShowInput] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Name is required");
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      setError("Only letters, numbers, hyphens, underscores");
      return;
    }
    if (profiles.some((p) => p.name === trimmed)) {
      setError("Profile already exists");
      return;
    }
    onCreate(trimmed);
    setNewName("");
    setShowInput(false);
    setError("");
  };

  return (
    <div className="w-[170px] shrink-0">
      <div className="text-[11px] text-gray-400 uppercase font-semibold mb-2">Profiles</div>
      <div className="space-y-1.5">
        {profiles.map((profile) => {
          const isSelected = profile.name === selectedProfile;
          const isActive = profile.is_active;
          return (
            <div
              key={profile.name}
              onClick={() => onSelect(profile.name)}
              className={`p-2.5 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? "bg-green-50 border-[1.5px] border-green-500"
                  : isSelected
                    ? "bg-blue-50 border-[1.5px] border-blue-500"
                    : "bg-gray-50 border-[1.5px] border-transparent hover:bg-gray-100"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-sm ${isSelected || isActive ? "font-medium" : ""}`}>
                  {profile.name}
                </span>
                {isActive && (
                  <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showInput ? (
        <div className="mt-1.5">
          <input
            autoFocus
            value={newName}
            onChange={(e) => { setNewName(e.target.value); setError(""); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
              if (e.key === "Escape") { setShowInput(false); setNewName(""); setError(""); }
            }}
            placeholder="profile-name"
            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
          />
          {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
          <div className="flex gap-1 mt-1">
            <button
              onClick={handleCreate}
              className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Create
            </button>
            <button
              onClick={() => { setShowInput(false); setNewName(""); setError(""); }}
              className="text-xs px-2 py-1 text-gray-500 hover:text-gray-700"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div
          onClick={() => setShowInput(true)}
          className="mt-1.5 p-2.5 border-[1.5px] border-dashed border-gray-300 rounded-lg text-center text-gray-400 text-sm cursor-pointer hover:border-gray-400 hover:text-gray-500"
        >
          + New Profile
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/config/ProfileList.tsx
git commit -m "feat: add ProfileList component for config profiles"
```

---

### Task 7: ModelForm and ApiForm components

**Files:**
- Create: `src/components/config/ModelForm.tsx`
- Create: `src/components/config/ApiForm.tsx`

- [ ] **Step 1: Create ModelForm component**

Create `src/components/config/ModelForm.tsx`:

```tsx
interface ModelFormProps {
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

const MODEL_FIELDS = [
  { key: "ANTHROPIC_MODEL", label: "ANTHROPIC_MODEL" },
  { key: "ANTHROPIC_SMALL_FAST_MODEL", label: "ANTHROPIC_SMALL_FAST_MODEL" },
  { key: "ANTHROPIC_REASONING_MODEL", label: "ANTHROPIC_REASONING_MODEL" },
  { key: "ANTHROPIC_DEFAULT_HAIKU_MODEL", label: "ANTHROPIC_DEFAULT_HAIKU_MODEL" },
  { key: "ANTHROPIC_DEFAULT_SONNET_MODEL", label: "ANTHROPIC_DEFAULT_SONNET_MODEL" },
  { key: "ANTHROPIC_DEFAULT_OPUS_MODEL", label: "ANTHROPIC_DEFAULT_OPUS_MODEL" },
];

export function ModelForm({ values, onChange }: ModelFormProps) {
  return (
    <div className="bg-gray-50 p-3.5 rounded-lg">
      <div className="text-sm font-semibold mb-2.5">Model Settings</div>
      <div className="grid grid-cols-[240px_1fr] gap-2 items-center">
        {MODEL_FIELDS.map((field) => (
          <label key={field.key} className="contents">
            <span className="text-xs text-gray-500 font-mono">{field.label}</span>
            <input
              value={values[field.key] || ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              placeholder="Optional"
              className="px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create ApiForm component**

Create `src/components/config/ApiForm.tsx`:

```tsx
import { useState } from "react";

interface ApiFormProps {
  apiKeyField: string;
  apiKeyValue: string;
  baseUrl: string;
  onApiKeyFieldChange: (field: string) => void;
  onApiKeyValueChange: (value: string) => void;
  onBaseUrlChange: (value: string) => void;
}

export function ApiForm({
  apiKeyField,
  apiKeyValue,
  baseUrl,
  onApiKeyFieldChange,
  onApiKeyValueChange,
  onBaseUrlChange,
}: ApiFormProps) {
  const [showKey, setShowKey] = useState(false);

  return (
    <div className="bg-gray-50 p-3.5 rounded-lg">
      <div className="text-sm font-semibold mb-2.5">API Settings</div>
      <div className="grid grid-cols-[240px_1fr] gap-2 items-center">
        <select
          value={apiKeyField}
          onChange={(e) => onApiKeyFieldChange(e.target.value)}
          className="text-xs font-mono text-gray-500 bg-white border border-gray-200 rounded px-1 py-1.5 focus:outline-none focus:border-blue-400"
        >
          <option value="ANTHROPIC_AUTH_TOKEN">ANTHROPIC_AUTH_TOKEN</option>
          <option value="ANTHROPIC_API_KEY">ANTHROPIC_API_KEY</option>
        </select>
        <div className="flex gap-1">
          <input
            type={showKey ? "text" : "password"}
            value={apiKeyValue}
            onChange={(e) => onApiKeyValueChange(e.target.value)}
            placeholder="sk-ant-..."
            className="flex-1 px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="px-2 py-1 text-xs border border-gray-200 rounded bg-white hover:bg-gray-50 whitespace-nowrap"
          >
            {showKey ? "Hide" : "Show"}
          </button>
        </div>
        <span className="text-xs text-gray-500 font-mono">ANTHROPIC_BASE_URL</span>
        <input
          value={baseUrl}
          onChange={(e) => onBaseUrlChange(e.target.value)}
          placeholder="https://api.anthropic.com (default)"
          className="px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/components/config/ModelForm.tsx src/components/config/ApiForm.tsx
git commit -m "feat: add ModelForm and ApiForm components"
```

---

### Task 8: ConfigEditor component with bidirectional sync

**Files:**
- Create: `src/components/config/ConfigEditor.tsx`

- [ ] **Step 1: Create ConfigEditor component**

Create `src/components/config/ConfigEditor.tsx`:

```tsx
import { useState, useEffect, useCallback } from "react";
import { ModelForm } from "./ModelForm";
import { ApiForm } from "./ApiForm";
import type { ConfigProfile } from "../../lib/types";

interface ConfigEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

const MODEL_KEYS = [
  "ANTHROPIC_MODEL",
  "ANTHROPIC_SMALL_FAST_MODEL",
  "ANTHROPIC_REASONING_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
];
const API_KEY_FIELDS = ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"];
const FORM_KEYS = [...MODEL_KEYS, ...API_KEY_FIELDS, "ANTHROPIC_BASE_URL"];

/** Parse JSON string, extract form fields from env.* */
function parseContent(content: string) {
  try {
    const obj = JSON.parse(content);
    const env = obj.env || {};
    const modelValues: Record<string, string> = {};
    for (const key of MODEL_KEYS) {
      if (env[key]) modelValues[key] = env[key];
    }
    // Detect which API key field is used
    const apiKeyField = env.ANTHROPIC_API_KEY !== undefined
      ? "ANTHROPIC_API_KEY"
      : "ANTHROPIC_AUTH_TOKEN";
    const apiKeyValue = env[apiKeyField] || "";
    const baseUrl = env.ANTHROPIC_BASE_URL || "";
    return { obj, modelValues, apiKeyField, apiKeyValue, baseUrl };
  } catch {
    return {
      obj: {},
      modelValues: {} as Record<string, string>,
      apiKeyField: "ANTHROPIC_AUTH_TOKEN",
      apiKeyValue: "",
      baseUrl: "",
    };
  }
}

/** Merge form fields back into a JSON object, return formatted string */
function mergeFormToJson(
  jsonStr: string,
  modelValues: Record<string, string>,
  apiKeyField: string,
  apiKeyValue: string,
  baseUrl: string,
): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr);
  } catch {
    obj = {};
  }
  const env = (obj.env as Record<string, unknown>) || {};

  // Remove all form-managed keys first
  for (const key of FORM_KEYS) {
    delete env[key];
  }

  // Set non-empty model values
  for (const key of MODEL_KEYS) {
    if (modelValues[key]) {
      env[key] = modelValues[key];
    }
  }

  // Set API key (only the selected field name)
  if (apiKeyValue) {
    env[apiKeyField] = apiKeyValue;
  }

  // Set base URL
  if (baseUrl) {
    env.ANTHROPIC_BASE_URL = baseUrl;
  }

  // Only include env if it has keys
  if (Object.keys(env).length > 0) {
    obj.env = env;
  } else {
    delete obj.env;
  }

  return JSON.stringify(obj, null, 2);
}

export function ConfigEditor({
  profile,
  onSave,
  onApply,
  onDuplicate,
  onDelete,
  isSaving,
}: ConfigEditorProps) {
  const parsed = parseContent(profile.content);

  const [modelValues, setModelValues] = useState(parsed.modelValues);
  const [apiKeyField, setApiKeyField] = useState(parsed.apiKeyField);
  const [apiKeyValue, setApiKeyValue] = useState(parsed.apiKeyValue);
  const [baseUrl, setBaseUrl] = useState(parsed.baseUrl);
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(parsed.obj, null, 2),
  );
  const [jsonError, setJsonError] = useState("");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");

  // Reset state when profile changes
  useEffect(() => {
    const p = parseContent(profile.content);
    setModelValues(p.modelValues);
    setApiKeyField(p.apiKeyField);
    setApiKeyValue(p.apiKeyValue);
    setBaseUrl(p.baseUrl);
    setJsonText(JSON.stringify(p.obj, null, 2));
    setJsonError("");
    setShowDuplicateInput(false);
  }, [profile.name, profile.content]);

  // Form → JSON sync
  const syncFormToJson = useCallback(
    (newModelValues: Record<string, string>, newApiKeyField: string, newApiKeyValue: string, newBaseUrl: string) => {
      const merged = mergeFormToJson(jsonText, newModelValues, newApiKeyField, newApiKeyValue, newBaseUrl);
      setJsonText(merged);
      setJsonError("");
    },
    [jsonText],
  );

  const handleModelChange = (key: string, value: string) => {
    const next = { ...modelValues, [key]: value };
    setModelValues(next);
    syncFormToJson(next, apiKeyField, apiKeyValue, baseUrl);
  };

  const handleApiKeyFieldChange = (field: string) => {
    setApiKeyField(field);
    syncFormToJson(modelValues, field, apiKeyValue, baseUrl);
  };

  const handleApiKeyValueChange = (value: string) => {
    setApiKeyValue(value);
    syncFormToJson(modelValues, apiKeyField, value, baseUrl);
  };

  const handleBaseUrlChange = (value: string) => {
    setBaseUrl(value);
    syncFormToJson(modelValues, apiKeyField, apiKeyValue, value);
  };

  // JSON → Form sync
  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const obj = JSON.parse(text);
      setJsonError("");
      const env = obj.env || {};
      // Sync model fields
      const newModelValues: Record<string, string> = {};
      for (const key of MODEL_KEYS) {
        if (env[key]) newModelValues[key] = env[key];
      }
      setModelValues(newModelValues);
      // Sync API fields
      if (env.ANTHROPIC_API_KEY !== undefined) {
        setApiKeyField("ANTHROPIC_API_KEY");
        setApiKeyValue(env.ANTHROPIC_API_KEY || "");
      } else {
        setApiKeyField("ANTHROPIC_AUTH_TOKEN");
        setApiKeyValue(env.ANTHROPIC_AUTH_TOKEN || "");
      }
      setBaseUrl(env.ANTHROPIC_BASE_URL || "");
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  const handleSave = () => {
    if (jsonError) return;
    onSave(jsonText);
  };

  const handleDuplicate = () => {
    const trimmed = duplicateName.trim();
    if (!trimmed || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) return;
    onDuplicate(trimmed);
    setShowDuplicateInput(false);
    setDuplicateName("");
  };

  return (
    <div className="flex-1 min-w-0">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div>
          <h3 className="text-base font-semibold">{profile.name}</h3>
          <div className={`text-xs ${profile.is_active ? "text-green-600" : "text-gray-400"}`}>
            {profile.is_active ? "Currently active" : "Not active"}
          </div>
        </div>
        <div className="flex gap-1.5">
          {!profile.is_active && (
            <button
              onClick={onApply}
              className="px-3 py-1.5 text-xs bg-green-500 text-white rounded-md hover:bg-green-600"
            >
              Apply
            </button>
          )}
          <button
            onClick={() => { setShowDuplicateInput(true); setDuplicateName(`${profile.name}-copy`); }}
            className="px-3 py-1.5 text-xs border border-gray-200 rounded-md hover:bg-gray-50"
          >
            Duplicate
          </button>
          {!profile.is_active && (
            <button
              onClick={onDelete}
              className="px-3 py-1.5 text-xs border border-gray-200 rounded-md text-red-500 hover:bg-red-50"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Duplicate input */}
      {showDuplicateInput && (
        <div className="mb-3 flex items-center gap-2">
          <input
            autoFocus
            value={duplicateName}
            onChange={(e) => setDuplicateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleDuplicate();
              if (e.key === "Escape") setShowDuplicateInput(false);
            }}
            placeholder="new-profile-name"
            className="px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
          />
          <button onClick={handleDuplicate} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">
            Create Copy
          </button>
          <button onClick={() => setShowDuplicateInput(false)} className="text-xs text-gray-500 hover:text-gray-700">
            Cancel
          </button>
        </div>
      )}

      {/* Model Form */}
      <div className="mb-3.5">
        <ModelForm values={modelValues} onChange={handleModelChange} />
      </div>

      {/* API Form */}
      <div className="mb-3.5">
        <ApiForm
          apiKeyField={apiKeyField}
          apiKeyValue={apiKeyValue}
          baseUrl={baseUrl}
          onApiKeyFieldChange={handleApiKeyFieldChange}
          onApiKeyValueChange={handleApiKeyValueChange}
          onBaseUrlChange={handleBaseUrlChange}
        />
      </div>

      {/* JSON Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">settings.json</div>
          <span className="text-xs text-gray-400">Form changes reflect here</span>
        </div>
        <textarea
          value={jsonText}
          onChange={(e) => handleJsonChange(e.target.value)}
          spellCheck={false}
          className={`w-full min-h-[200px] p-3.5 text-sm font-mono bg-gray-900 text-gray-200 rounded-lg border-2 resize-y focus:outline-none ${
            jsonError ? "border-red-500" : "border-transparent focus:border-blue-500"
          }`}
        />
        {jsonError && <p className="text-xs text-red-500 mt-1">{jsonError}</p>}
      </div>

      {/* Save button */}
      <div className="mt-3.5 flex justify-end">
        <button
          onClick={handleSave}
          disabled={!!jsonError || isSaving}
          className="px-5 py-2 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/config/ConfigEditor.tsx
git commit -m "feat: add ConfigEditor with form-JSON bidirectional sync"
```

---

### Task 9: ConfigPanel component (orchestration)

**Files:**
- Create: `src/components/config/ConfigPanel.tsx`

- [ ] **Step 1: Create ConfigPanel component**

Create `src/components/config/ConfigPanel.tsx`:

```tsx
import { useState, useEffect } from "react";
import { ProfileList } from "./ProfileList";
import { ConfigEditor } from "./ConfigEditor";
import {
  useInitConfigProfiles,
  useConfigProfiles,
  useSaveConfigProfile,
  useDeleteConfigProfile,
  useApplyConfigProfile,
} from "../../hooks/useConfigProfiles";

interface ConfigPanelProps {
  platformId: string;
}

export function ConfigPanel({ platformId }: ConfigPanelProps) {
  const { data: meta, isLoading: metaLoading } = useInitConfigProfiles(platformId);
  const { data: profiles = [], isLoading: profilesLoading } = useConfigProfiles(
    platformId,
    !!meta,
  );

  const [selectedProfile, setSelectedProfile] = useState("");

  const saveMutation = useSaveConfigProfile(platformId);
  const deleteMutation = useDeleteConfigProfile(platformId);
  const applyMutation = useApplyConfigProfile(platformId);

  // Auto-select active profile on first load, or when selected profile is deleted
  useEffect(() => {
    if (profiles.length === 0) return;
    const exists = profiles.some((p) => p.name === selectedProfile);
    if (!exists) {
      const active = profiles.find((p) => p.is_active);
      setSelectedProfile(active?.name || profiles[0].name);
    }
  }, [profiles, selectedProfile]);

  if (metaLoading || profilesLoading) {
    return <p className="text-sm text-gray-400 py-4">Loading config profiles...</p>;
  }

  const currentProfile = profiles.find((p) => p.name === selectedProfile);

  const handleCreate = async (name: string) => {
    await saveMutation.mutateAsync({ profileName: name, content: "{}" });
    setSelectedProfile(name);
  };

  const handleSave = async (content: string) => {
    if (!selectedProfile) return;
    await saveMutation.mutateAsync({ profileName: selectedProfile, content });
  };

  const handleApply = async () => {
    if (!selectedProfile) return;
    await applyMutation.mutateAsync(selectedProfile);
  };

  const handleDuplicate = async (newName: string) => {
    if (!currentProfile) return;
    await saveMutation.mutateAsync({ profileName: newName, content: currentProfile.content });
    setSelectedProfile(newName);
  };

  const handleDelete = async () => {
    if (!selectedProfile) return;
    if (!confirm(`Delete profile "${selectedProfile}"?`)) return;
    await deleteMutation.mutateAsync(selectedProfile);
    // Will auto-select via useEffect
  };

  return (
    <div className="flex gap-4">
      <ProfileList
        profiles={profiles}
        selectedProfile={selectedProfile}
        onSelect={setSelectedProfile}
        onCreate={handleCreate}
      />
      {currentProfile ? (
        <ConfigEditor
          profile={currentProfile}
          onSave={handleSave}
          onApply={handleApply}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          isSaving={saveMutation.isPending}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
          Select a profile to edit
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/config/ConfigPanel.tsx
git commit -m "feat: add ConfigPanel orchestrating profile list and editor"
```

---

### Task 10: Integrate Config tab into PlatformPage

**Files:**
- Modify: `src/pages/PlatformPage.tsx`

- [ ] **Step 1: Add tab UI and ConfigPanel import to PlatformPage**

At the top of `src/pages/PlatformPage.tsx`, add imports:

```tsx
import { ConfigPanel } from "../components/config/ConfigPanel";
import { useAppStore } from "../stores/appStore";
```

Note: `useAppStore` is already imported; just add `ConfigPanel`.

Replace the `PlatformPage` component body (the `return` block inside the function, after the guard clause) with:

```tsx
  const activeTab = useAppStore((s) => s.platformActiveTab[platform.id] || "resources");
  const setActiveTab = useAppStore((s) => s.setPlatformActiveTab);

  const supportedCategories = CATEGORIES.filter(
    (cat) => platformConfig.mappings[cat.key] !== undefined,
  );

  return (
    <div>
      <Header title={platform.name} />
      <PlatformInfoCard
        platformId={platform.id}
        platformName={platform.name}
        configDir={platformConfig.user_config_dir}
        mappings={platformConfig.mappings}
      />

      {/* Tab bar */}
      <div className="flex border-b-2 border-gray-200 mt-6 mb-4">
        <button
          onClick={() => setActiveTab(platform.id, "resources")}
          className={`px-4 py-2 text-sm font-medium -mb-[2px] ${
            activeTab === "resources"
              ? "border-b-2 border-blue-500 text-blue-600"
              : "text-gray-400 hover:text-gray-600"
          }`}
        >
          Resources
        </button>
        <button
          onClick={() => setActiveTab(platform.id, "config")}
          className={`px-4 py-2 text-sm font-medium -mb-[2px] ${
            activeTab === "config"
              ? "border-b-2 border-blue-500 text-blue-600"
              : "text-gray-400 hover:text-gray-600"
          }`}
        >
          Config
        </button>
      </div>

      {/* Tab content */}
      {activeTab === "resources" ? (
        <PlatformAccordion
          platformId={platform.id}
          platform={platform}
          categories={supportedCategories}
        />
      ) : (
        <ConfigPanel platformId={platform.id} />
      )}
    </div>
  );
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Test in dev**

Run: `npm run tauri dev`

Verify:
1. Navigate to Claude Code platform page
2. Two tabs visible: Resources and Config
3. Resources tab shows existing content
4. Config tab initializes, creates `~/.s-switch/configs/claude_code/` with `default.json` + `meta.json`
5. Profile list shows "default" with green dot (active)
6. Form fields populated from existing `settings.json` env values
7. JSON editor shows full settings.json content
8. Edit a model field → JSON updates in real-time
9. Edit JSON env field → form updates
10. "Save Profile" writes to profile file (and live config if active)
11. Create new profile, switch to it, Apply → live config overwritten
12. Duplicate and Delete work correctly

- [ ] **Step 4: Commit**

```bash
git add src/pages/PlatformPage.tsx
git commit -m "feat: integrate Config tab into PlatformPage with profile management"
```

---

### Task 11: Update CLAUDE.md documentation

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add v0.5.0 to development progress in CLAUDE.md**

Add after the v0.4.0 section:

```markdown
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
```

Also update the backend files table to include `config_profile.rs`:

```markdown
| `config_profile.rs` | Config profile 文件读写、meta 管理、profile 切换（apply）逻辑 |
```

And update the frontend files table to include new components:

```markdown
| `components/config/ConfigPanel.tsx` | Config Tab 主组件，profile 列表 + 编辑器编排 |
| `components/config/ProfileList.tsx` | Profile 列表组件（选择、新建） |
| `components/config/ConfigEditor.tsx` | 配置编辑器（header + ModelForm + ApiForm + JSON editor + save） |
| `components/config/ModelForm.tsx` | 模型配置表单（6 个字段） |
| `components/config/ApiForm.tsx` | API 配置表单（key 选择器 + 值 + base URL） |
| `hooks/useConfigProfiles.ts` | TanStack Query hooks（init, list, get, save, delete, apply） |
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md with v0.5.0 config profile management feature"
```
