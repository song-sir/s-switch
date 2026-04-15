# System Tray Design Spec

## 概述

为 S-Switch 添加系统托盘功能，包括：
- 托盘图标常驻显示
- 托盘菜单：打开主界面、快捷切换 Config Profile、退出
- Settings 中可配置「关闭时最小化到托盘」
- 托盘与前端状态实时同步

## 方案

使用 Tauri 2 内置 `tray-icon` feature + 原生系统菜单。无需额外插件。

## 配置变更

### AppConfig 扩展

`models.rs` 中 `AppConfig` 新增字段：

```rust
pub struct AppConfig {
    pub repo_path: String,
    pub platforms: HashMap<String, PlatformConfig>,
    pub minimize_to_tray: bool,  // 新增，默认 false
}
```

### Config 合并

`platform.rs` 中：
- `default_config()` 设置 `minimize_to_tray: false`
- `load_config()` 合并逻辑自动处理旧配置缺少该字段的情况（serde default）

### Settings 页面

`SettingsPage.tsx` 添加 toggle 开关「关闭时最小化到托盘」，调用 `update_settings` 保存。

## 系统托盘

### 依赖

`Cargo.toml` 中 `tauri` features 添加 `"tray-icon"`：

```toml
tauri = { version = "2", features = ["image-png", "tray-icon"] }
```

### 新模块 `tray.rs`

职责：托盘构建、菜单构建、事件处理。

#### 菜单结构

```
打开主界面
───────────────────
— Claude Code —
  ✓ default          (CheckMenuItem, checked = active)
    custom           (CheckMenuItem)
    minimal          (CheckMenuItem)
— OpenCode —
  ✓ default          (CheckMenuItem, checked = active)
    fast             (CheckMenuItem)
───────────────────
退出
```

- 「打开主界面」→ `MenuItem` with id `"open"`
- 平台标题 → `MenuItem`（disabled，作为分组标题）
- 每个 profile → `CheckMenuItem` with id `"profile:{platform_id}:{profile_name}"`
- 分隔线 → `PredefinedMenuItem::separator`
- 「退出」→ `MenuItem` with id `"quit"`

#### 核心函数

```rust
/// 构建托盘菜单，读取所有平台的 profile 列表和 active 状态
pub fn build_tray_menu(app: &AppHandle) -> Result<Menu<Wry>, AppError>

/// 初始化托盘（在 lib.rs setup 中调用）
pub fn setup_tray(app: &AppHandle) -> Result<(), AppError>

/// 重建菜单（profile 变更时调用）
pub fn rebuild_tray_menu(app: &AppHandle) -> Result<(), AppError>
```

#### 菜单事件处理

- `"open"` → `window.unminimize()` + `window.show()` + `window.set_focus()`
- `"quit"` → `app.exit(0)`
- `"profile:{platform_id}:{name}"` → 调用 `config_profile::apply_profile(platform_id, name, config)` → 重建菜单 → emit `"profile-changed"` event

#### 托盘图标

复用现有图标：`include_bytes!("icons/icon.png")`，通过 `TrayIconBuilder::icon()` 设置。

#### 左键点击行为

`menu_on_left_click(true)` — 左键点击直接弹出菜单。

## 关闭行为拦截

### lib.rs on_window_event

```rust
let window = app.get_webview_window("main").unwrap();
let app_handle = app.handle().clone();
window.on_window_event(move |event| {
    if let WindowEvent::CloseRequested { api, .. } = event {
        let config = app_handle.state::<AppState>().config.lock().unwrap();
        if config.minimize_to_tray {
            api.prevent_close();
            if let Some(win) = app_handle.get_webview_window("main") {
                let _ = win.hide();
            }
        }
        // minimize_to_tray = false 时，正常关闭退出
    }
});
```

`minimize_to_tray` 从 AppState 实时读取，Settings 中切换后立即生效，无需重启。

## 前端同步

### Tauri Event

托盘切换 profile 后，Rust 端 emit：

```rust
app.emit("profile-changed", json!({ "platform_id": platform_id }))?;
```

### 前端监听（App.tsx）

```typescript
import { listen } from "@tauri-apps/api/event";

useEffect(() => {
    const unlisten = listen("profile-changed", (event) => {
        const { platform_id } = event.payload;
        queryClient.invalidateQueries({ queryKey: ["config-profiles", platform_id] });
        queryClient.invalidateQueries({ queryKey: ["config-meta", platform_id] });
    });
    return () => { unlisten.then(fn => fn()); };
}, []);
```

### 前端触发菜单重建

`useConfigProfiles.ts` 中以下 mutations 的 `onSuccess` 添加 `invoke("rebuild_tray_menu")`：
- `useApplyConfigProfile`
- `useSaveConfigProfile`
- `useDeleteConfigProfile`

## 文件变更清单

### 新文件

| 文件 | 职责 |
|------|------|
| `src-tauri/src/tray.rs` | 托盘模块：菜单构建、事件处理、重建 |

### 修改文件

| 文件 | 变更 |
|------|------|
| `src-tauri/Cargo.toml` | `tauri` features 添加 `"tray-icon"` |
| `src-tauri/src/models.rs` | `AppConfig` 添加 `minimize_to_tray: bool`（serde default false） |
| `src-tauri/src/platform.rs` | `default_config()` 添加 `minimize_to_tray: false` |
| `src-tauri/src/lib.rs` | `mod tray;`，setup 中调用 `tray::setup_tray()`，添加 `on_window_event` 拦截关闭 |
| `src-tauri/src/commands.rs` | 新增 `rebuild_tray_menu` command |
| `src/pages/SettingsPage.tsx` | 添加 minimize_to_tray toggle 开关 |
| `src/hooks/useConfigProfiles.ts` | mutations onSuccess 调用 `rebuild_tray_menu` |
| `src/App.tsx` | 监听 `profile-changed` event，invalidate React Query |
| `src/lib/tauri.ts` | 添加 `rebuildTrayMenu` API wrapper |

## 边界情况

1. **无 profile 的平台**：菜单中仅显示平台标题，无 profile 项。不影响其他平台显示。
2. **profile 名含特殊字符**：menu item id 使用 `profile:{platform}:{name}`，profile 名已有字母数字+横线下划线限制（前端验证）。
3. **并发操作**：菜单重建和 profile apply 都在 Rust 主线程，不会出现竞态。
4. **图标路径**：复用 `setup()` 中已有的 `include_bytes!` 方式，确保 dev 和 bundle 模式都能加载。
