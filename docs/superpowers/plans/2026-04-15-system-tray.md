# System Tray Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a system tray with profile quick-switch, minimize-to-tray on close, and frontend sync.

**Architecture:** Tauri 2 built-in `tray-icon` feature with native system menu. New `tray.rs` module handles menu building and event handling. Config extended with `minimize_to_tray` bool. Tray menu events apply profiles directly via `config_profile.rs`, emit Tauri events to sync frontend React Query caches.

**Tech Stack:** Tauri 2.x (Rust), React 18, TanStack Query, Zustand

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `src-tauri/Cargo.toml` | Modify | Add `tray-icon` feature flag |
| `src-tauri/src/models.rs` | Modify | Add `minimize_to_tray` field to `AppConfig` |
| `src-tauri/src/platform.rs` | Modify | Add `minimize_to_tray` to `default_config()` JSON |
| `src-tauri/src/tray.rs` | Create | Tray module: menu building, event handling, rebuild |
| `src-tauri/src/lib.rs` | Modify | Register tray module, call setup, add close intercept |
| `src-tauri/src/commands.rs` | Modify | Add `rebuild_tray_menu` command |
| `src/lib/types.ts` | Modify | Add `minimize_to_tray` to `AppConfig` interface |
| `src/lib/tauri.ts` | Modify | Add `rebuildTrayMenu` API wrapper |
| `src/pages/SettingsPage.tsx` | Modify | Add minimize-to-tray toggle |
| `src/hooks/useConfigProfiles.ts` | Modify | Call `rebuildTrayMenu` in mutation `onSuccess` |
| `src/App.tsx` | Modify | Listen for `profile-changed` event |

---

### Task 1: Add `tray-icon` Feature Flag and `minimize_to_tray` Config Field

**Files:**
- Modify: `src-tauri/Cargo.toml:21`
- Modify: `src-tauri/src/models.rs:48-52`
- Modify: `src-tauri/src/platform.rs:16-46`
- Modify: `src/lib/types.ts:40-44`

- [ ] **Step 1: Add `tray-icon` feature to Cargo.toml**

In `src-tauri/Cargo.toml`, change line 21 from:
```toml
tauri = { version = "2", features = ["image-png"] }
```
to:
```toml
tauri = { version = "2", features = ["image-png", "tray-icon"] }
```

- [ ] **Step 2: Add `minimize_to_tray` to `AppConfig` in `models.rs`**

In `src-tauri/src/models.rs`, change lines 48-52 from:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub repo_path: String,
    pub platforms: HashMap<String, PlatformConfig>,
}
```
to:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub repo_path: String,
    pub platforms: HashMap<String, PlatformConfig>,
    #[serde(default)]
    pub minimize_to_tray: bool,
}
```

- [ ] **Step 3: Add `minimize_to_tray` to `default_config()` in `platform.rs`**

In `src-tauri/src/platform.rs`, change the JSON string in `default_config()` (lines 16-46) from:
```rust
pub fn default_config() -> AppConfig {
    let json = r#"{
        "repo_path": "~/.s-switch",
        "platforms": {
```
to:
```rust
pub fn default_config() -> AppConfig {
    let json = r#"{
        "repo_path": "~/.s-switch",
        "minimize_to_tray": false,
        "platforms": {
```

- [ ] **Step 4: Add `minimize_to_tray` to frontend `AppConfig` type**

In `src/lib/types.ts`, change lines 40-44 from:
```typescript
export interface AppConfig {
  repo_path: string;
  platforms: Record<string, PlatformConfig>;
}
```
to:
```typescript
export interface AppConfig {
  repo_path: string;
  platforms: Record<string, PlatformConfig>;
  minimize_to_tray: boolean;
}
```

- [ ] **Step 5: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: successful compilation (warnings OK)

- [ ] **Step 6: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/models.rs src-tauri/src/platform.rs src/lib/types.ts
git commit -m "feat: add tray-icon feature flag and minimize_to_tray config field"
```

---

### Task 2: Create `tray.rs` Module — Menu Building and Event Handling

**Files:**
- Create: `src-tauri/src/tray.rs`

- [ ] **Step 1: Create `tray.rs` with full implementation**

Create `src-tauri/src/tray.rs`:

```rust
use crate::commands::AppState;
use crate::config_profile;
use crate::error::AppError;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, Wry};

/// Build the tray menu with profile quick-switch items.
/// Reads all platforms' profile lists and active states.
pub fn build_tray_menu(app: &AppHandle) -> Result<Menu<Wry>, AppError> {
    let state = app.state::<AppState>();
    let config = state.config.lock().unwrap();

    let menu = Menu::new(app)?;

    // "打开主界面"
    let open_item = MenuItem::with_id(app, "open", "打开主界面", true, None::<&str>)?;
    menu.append(&open_item)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    // For each platform, add section header + profile items
    let mut platform_ids: Vec<String> = config.platforms.keys().cloned().collect();
    platform_ids.sort();

    for platform_id in &platform_ids {
        let platform_config = &config.platforms[platform_id];

        // Platform header (disabled menu item as section title)
        let header_text = format!("— {} —", platform_config.name);
        let header_item = MenuItem::with_id(
            app,
            &format!("header_{}", platform_id),
            &header_text,
            false, // disabled
            None::<&str>,
        )?;
        menu.append(&header_item)?;

        // List profiles for this platform
        let profiles = config_profile::list_profiles(platform_id, &config).unwrap_or_default();

        for profile in &profiles {
            let item_id = format!("profile:{}:{}", platform_id, profile.name);
            let check_item = CheckMenuItem::with_id(
                app,
                &item_id,
                &format!("  {}", profile.name),
                true, // enabled
                profile.is_active,
                None::<&str>,
            )?;
            menu.append(&check_item)?;
        }
    }

    // Separator + Quit
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    menu.append(&quit_item)?;

    Ok(menu)
}

/// Initialize the system tray. Call this in lib.rs setup().
pub fn setup_tray(app: &AppHandle) -> Result<(), AppError> {
    let menu = build_tray_menu(app)?;

    let icon_bytes = include_bytes!("../icons/32x32.png");
    let icon = tauri::image::Image::from_bytes(icon_bytes)
        .map_err(|e| AppError::Config(format!("Failed to load tray icon: {}", e)))?;

    TrayIconBuilder::new()
        .icon(icon)
        .menu(&menu)
        .menu_on_left_click(true)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "open" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.unminimize();
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
                "quit" => {
                    app.exit(0);
                }
                _ if id.starts_with("profile:") => {
                    handle_profile_switch(app, id);
                }
                _ => {}
            }
        })
        .build(app)
        .map_err(|e| AppError::Config(format!("Failed to build tray icon: {}", e)))?;

    Ok(())
}

/// Handle a profile switch from the tray menu.
/// id format: "profile:{platform_id}:{profile_name}"
fn handle_profile_switch(app: &AppHandle, id: &str) {
    // Parse "profile:{platform_id}:{profile_name}"
    let rest = match id.strip_prefix("profile:") {
        Some(r) => r,
        None => return,
    };

    // Split on first ':' to get platform_id and profile_name
    let (platform_id, profile_name) = match rest.find(':') {
        Some(pos) => (&rest[..pos], &rest[pos + 1..]),
        None => return,
    };

    // Apply the profile
    let state = app.state::<AppState>();
    let config = state.config.lock().unwrap();
    if let Err(e) = config_profile::apply_profile(platform_id, profile_name, &config) {
        eprintln!("Failed to apply profile: {}", e);
        return;
    }
    drop(config); // Release lock before rebuild

    // Rebuild tray menu to update check marks
    if let Err(e) = rebuild_tray_menu(app) {
        eprintln!("Failed to rebuild tray menu: {}", e);
    }

    // Emit event to notify frontend
    let _ = app.emit(
        "profile-changed",
        serde_json::json!({ "platform_id": platform_id }),
    );
}

/// Rebuild the tray menu (e.g. after profile change).
/// Replaces the menu on the existing tray icon.
pub fn rebuild_tray_menu(app: &AppHandle) -> Result<(), AppError> {
    let menu = build_tray_menu(app)?;
    // Get the tray icon by the default ID and set the new menu
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_menu(Some(menu))
            .map_err(|e| AppError::Config(format!("Failed to set tray menu: {}", e)))?;
    }
    Ok(())
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: may fail because `mod tray` not yet added to `lib.rs`. That's expected — next task wires it in.

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/tray.rs
git commit -m "feat: create tray.rs module with menu building and event handling"
```

---

### Task 3: Wire Tray into `lib.rs` and Add Close Intercept

**Files:**
- Modify: `src-tauri/src/lib.rs:1-84`

- [ ] **Step 1: Add `mod tray` and wire up setup + close intercept**

Replace the entire content of `src-tauri/src/lib.rs` with:

```rust
mod commands;
mod config_profile;
mod db;
mod error;
mod git;
mod github;
mod models;
mod platform;
mod scanner;
mod symlink;
mod tray;

use commands::AppState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config = platform::load_config().expect("Failed to load config");
    platform::ensure_repo_dirs(&config).expect("Failed to create repo directories");

    tauri::Builder::default()
        .setup(|app| {
            // Set window icon (for dev mode)
            let icon_bytes = include_bytes!("../icons/128x128.png");
            let icon = tauri::image::Image::from_bytes(icon_bytes)?;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_icon(icon);
            }

            // Initialize system tray
            let app_handle = app.handle().clone();
            tray::setup_tray(&app_handle).expect("Failed to setup system tray");

            // Intercept window close: minimize to tray if enabled
            if let Some(window) = app.get_webview_window("main") {
                let app_handle_close = app.handle().clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        let config = app_handle_close.state::<AppState>();
                        let minimize = config.config.lock().unwrap().minimize_to_tray;
                        if minimize {
                            api.prevent_close();
                            if let Some(win) = app_handle_close.get_webview_window("main") {
                                let _ = win.hide();
                            }
                        }
                    }
                });
            }

            Ok(())
        })
        .manage(AppState {
            config: Mutex::new(config),
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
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
            commands::save_resource_content,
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
            // Git repo commands
            commands::clone_repo,
            commands::register_local_repo,
            commands::list_repos,
            commands::get_repo,
            commands::pull_repo,
            commands::switch_branch,
            commands::get_repo_branches,
            commands::delete_repo,
            commands::get_repo_installations,
            // Project commands
            commands::get_project_installations,
            commands::uninstall_all_project_resources,
            // Skills.sh integration commands
            commands::fetch_repo_skills,
            commands::download_skills,
            commands::check_skills_exist,
            // Tray commands
            commands::rebuild_tray_menu,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: may fail if `commands::rebuild_tray_menu` doesn't exist yet. That's OK — next task adds it.

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: wire tray module into lib.rs with close intercept"
```

---

### Task 4: Add `rebuild_tray_menu` Command

**Files:**
- Modify: `src-tauri/src/commands.rs` (add new command at end, before closing)

- [ ] **Step 1: Add `rebuild_tray_menu` command**

Add the following at the end of `src-tauri/src/commands.rs`, after the last existing command function:

```rust
#[tauri::command]
pub fn rebuild_tray_menu(app_handle: tauri::AppHandle) -> Result<(), String> {
    crate::tray::rebuild_tray_menu(&app_handle).map_err(|e| e.to_string())
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: successful compilation

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat: add rebuild_tray_menu Tauri command"
```

---

### Task 5: Fix Tray Icon ID

**Files:**
- Modify: `src-tauri/src/tray.rs` (setup_tray function)

The `TrayIconBuilder::new()` creates a tray with auto-generated ID. The `rebuild_tray_menu` function looks for `app.tray_by_id("main")`. We need to set a consistent ID.

- [ ] **Step 1: Add `.id("main")` to TrayIconBuilder**

In `src-tauri/src/tray.rs`, in the `setup_tray` function, change:
```rust
    TrayIconBuilder::new()
        .icon(icon)
```
to:
```rust
    TrayIconBuilder::with_id(app, "main")
        .icon(icon)
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: successful compilation

- [ ] **Step 3: Run the app to verify tray appears**

Run: `npm run tauri dev`
Expected: App launches, system tray icon appears in menu bar. Clicking it shows the menu with "打开主界面", platform headers, profile items with checkmarks on active ones, and "退出". Clicking "退出" quits the app.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/tray.rs
git commit -m "fix: set consistent tray icon ID for menu rebuild"
```

---

### Task 6: Add Frontend API and Settings Toggle

**Files:**
- Modify: `src/lib/tauri.ts:69`
- Modify: `src/pages/SettingsPage.tsx:1-58`

- [ ] **Step 1: Add `rebuildTrayMenu` to frontend API**

In `src/lib/tauri.ts`, add after the `checkSkillsExist` line (line 68), before the closing `};`:

```typescript
  // Tray commands
  rebuildTrayMenu: () => invoke<void>("rebuild_tray_menu"),
```

- [ ] **Step 2: Add minimize-to-tray toggle to SettingsPage**

Replace the entire content of `src/pages/SettingsPage.tsx` with:

```typescript
import { useState, useEffect } from "react";
import { api } from "../lib/tauri";
import type { AppConfig } from "../lib/types";
import { Header } from "../components/layout/Header";

export function SettingsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [repoPath, setRepoPath] = useState("");
  const [minimizeToTray, setMinimizeToTray] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.getSettings().then((c) => {
      setConfig(c);
      setRepoPath(c.repo_path);
      setMinimizeToTray(c.minimize_to_tray);
    });
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      await api.updateSettings({ ...config, repo_path: repoPath, minimize_to_tray: minimizeToTray });
      setMessage("Settings saved!");
      setTimeout(() => setMessage(null), 3000);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Save failed";
      setMessage("Error: " + msg);
    } finally { setSaving(false); }
  };

  if (!config) return <div>Loading...</div>;

  return (
    <div>
      <Header title="Settings" />
      <div className="max-w-lg">
        <label className="block text-sm font-medium text-gray-700 mb-1">Resource Repository Path</label>
        <input type="text" value={repoPath} onChange={(e) => setRepoPath(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4" />

        <div className="flex items-center justify-between mb-6 p-3 border border-gray-200 rounded-md">
          <div>
            <div className="text-sm font-medium text-gray-700">关闭时最小化到托盘</div>
            <div className="text-xs text-gray-500">关闭窗口时隐藏到系统托盘，而不是退出应用</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={minimizeToTray}
            onClick={() => setMinimizeToTray(!minimizeToTray)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
              minimizeToTray ? "bg-blue-600" : "bg-gray-200"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                minimizeToTray ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <h3 className="text-sm font-semibold text-gray-700 mb-2">Platforms</h3>
        <div className="space-y-2 mb-6">
          {Object.entries(config.platforms).map(([id, p]) => (
            <div key={id} className="border border-gray-200 rounded-md p-3">
              <div className="font-medium text-sm">{p.name}</div>
              <div className="text-xs text-gray-500">User config: {p.user_config_dir}</div>
              <div className="text-xs text-gray-500">Categories: {Object.keys(p.mappings).join(", ")}</div>
            </div>
          ))}
        </div>

        <button onClick={handleSave} disabled={saving}
          className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
          {saving ? "Saving..." : "Save"}
        </button>
        {message && <p className="mt-2 text-sm text-green-600">{message}</p>}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: no new errors (existing metadata.ts errors OK)

- [ ] **Step 4: Commit**

```bash
git add src/lib/tauri.ts src/pages/SettingsPage.tsx
git commit -m "feat: add minimize-to-tray toggle in Settings and rebuildTrayMenu API"
```

---

### Task 7: Frontend Sync — Event Listener and Tray Menu Rebuild on Profile Changes

**Files:**
- Modify: `src/App.tsx:1-103`
- Modify: `src/hooks/useConfigProfiles.ts:1-62`

- [ ] **Step 1: Add `profile-changed` event listener in App.tsx**

In `src/App.tsx`, add the import at the top (after existing imports):

```typescript
import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
```

Then, inside the `App` component, add a `useEffect` before the `return` statement. Change the `App` function from:

```typescript
function App() {
  const mainRef = useRef<HTMLElement>(null);

  return (
```

to:

```typescript
function App() {
  const mainRef = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const unlisten = listen<{ platform_id: string }>("profile-changed", (event) => {
      const { platform_id } = event.payload;
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platform_id] });
      queryClient.invalidateQueries({ queryKey: ["config-meta", platform_id] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platform_id] });
    });
    return () => { unlisten.then((fn) => fn()); };
  }, [queryClient]);

  return (
```

- [ ] **Step 2: Add `rebuildTrayMenu` calls to profile mutation hooks**

Replace the entire content of `src/hooks/useConfigProfiles.ts` with:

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
      api.rebuildTrayMenu().catch(() => {});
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
      api.rebuildTrayMenu().catch(() => {});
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
      api.rebuildTrayMenu().catch(() => {});
    },
  });
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: no new errors

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx src/hooks/useConfigProfiles.ts
git commit -m "feat: add profile-changed event listener and tray menu rebuild on profile mutations"
```

---

### Task 8: End-to-End Verification

**Files:** None (manual testing only)

- [ ] **Step 1: Start the app**

Run: `npm run tauri dev`
Expected: App launches with system tray icon visible in macOS menu bar.

- [ ] **Step 2: Test tray menu structure**

Click the tray icon.
Expected: Menu shows "打开主界面", separator, platform sections (— Claude Code —, — OpenCode —) with profile items, separator, "退出". Active profiles have checkmarks.

- [ ] **Step 3: Test profile quick-switch via tray**

Click a non-active profile in the tray menu.
Expected: Profile is applied (checkmark moves), and if PlatformPage Config tab is open, it updates to show the new active profile.

- [ ] **Step 4: Test "打开主界面"**

Minimize the app window, then click "打开主界面" in the tray menu.
Expected: Window restores and comes to focus.

- [ ] **Step 5: Test minimize-to-tray setting (disabled by default)**

Close the app window (Cmd+W or red button).
Expected: App quits entirely (default behavior, minimize_to_tray is false).

- [ ] **Step 6: Enable minimize-to-tray**

Go to Settings, toggle on "关闭时最小化到托盘", click Save. Then close the window.
Expected: Window hides, tray icon remains. Click "打开主界面" to restore.

- [ ] **Step 7: Test "退出" from tray**

Click "退出" in the tray menu.
Expected: App fully exits, tray icon disappears.

- [ ] **Step 8: Test frontend → tray sync**

Open PlatformPage Config tab. Apply a different profile via the UI.
Expected: Tray menu updates to reflect new active profile (checkmark moves).

- [ ] **Step 9: Commit verification done**

```bash
git log --oneline -5
```
Expected: See all commits from Tasks 1-7.
