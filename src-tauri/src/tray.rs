use crate::commands::AppState;
use crate::config_profile;
use crate::error::AppError;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, Wry};

/// Build the tray menu with profile quick-switch items.
pub fn build_tray_menu(app: &AppHandle) -> Result<Menu<Wry>, AppError> {
    let state = app.state::<AppState>();
    let config = state.config.lock().unwrap();

    let menu = Menu::new(app)
        .map_err(|e| AppError::Config(format!("Failed to create menu: {}", e)))?;

    // "打开主界面"
    let open_item = MenuItem::with_id(app, "open", "打开主界面", true, None::<&str>)
        .map_err(|e| AppError::Config(format!("Failed to create menu item: {}", e)))?;
    menu.append(&open_item)
        .map_err(|e| AppError::Config(format!("Failed to append menu item: {}", e)))?;
    menu.append(
        &PredefinedMenuItem::separator(app)
            .map_err(|e| AppError::Config(format!("Failed to create separator: {}", e)))?,
    )
    .map_err(|e| AppError::Config(format!("Failed to append separator: {}", e)))?;

    // For each platform, add section header + profile items
    let mut platform_ids: Vec<String> = config.platforms.keys().cloned().collect();
    platform_ids.sort();

    for platform_id in &platform_ids {
        let platform_config = &config.platforms[platform_id];

        let header_text = format!("— {} —", platform_config.name);
        let header_item = MenuItem::with_id(
            app,
            &format!("header_{}", platform_id),
            &header_text,
            false,
            None::<&str>,
        )
        .map_err(|e| AppError::Config(format!("Failed to create header item: {}", e)))?;
        menu.append(&header_item)
            .map_err(|e| AppError::Config(format!("Failed to append header: {}", e)))?;

        let profiles = config_profile::list_profiles(platform_id, &config).unwrap_or_default();

        for profile in &profiles {
            let item_id = format!("profile:{}:{}", platform_id, profile.name);
            let check_item = CheckMenuItem::with_id(
                app,
                &item_id,
                &format!("  {}", profile.name),
                true,
                profile.is_active,
                None::<&str>,
            )
            .map_err(|e| AppError::Config(format!("Failed to create check item: {}", e)))?;
            menu.append(&check_item)
                .map_err(|e| AppError::Config(format!("Failed to append check item: {}", e)))?;
        }
    }

    menu.append(
        &PredefinedMenuItem::separator(app)
            .map_err(|e| AppError::Config(format!("Failed to create separator: {}", e)))?,
    )
    .map_err(|e| AppError::Config(format!("Failed to append separator: {}", e)))?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)
        .map_err(|e| AppError::Config(format!("Failed to create quit item: {}", e)))?;
    menu.append(&quit_item)
        .map_err(|e| AppError::Config(format!("Failed to append quit item: {}", e)))?;

    Ok(menu)
}

/// Initialize the system tray.
pub fn setup_tray(
    app: &AppHandle,
    force_quit: Arc<AtomicBool>,
) -> Result<(), AppError> {
    let menu = build_tray_menu(app)?;

    let icon_bytes = include_bytes!("../icons/32x32.png");
    let icon = tauri::image::Image::from_bytes(icon_bytes)
        .map_err(|e| AppError::Config(format!("Failed to load tray icon: {}", e)))?;

    TrayIconBuilder::with_id("main")
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(move |app, event| {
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
                    force_quit.store(true, Ordering::Relaxed);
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

fn handle_profile_switch(app: &AppHandle, id: &str) {
    let rest = match id.strip_prefix("profile:") {
        Some(r) => r,
        None => return,
    };

    let (platform_id, profile_name) = match rest.find(':') {
        Some(pos) => (&rest[..pos], &rest[pos + 1..]),
        None => return,
    };

    let state = app.state::<AppState>();
    let config = state.config.lock().unwrap();
    if let Err(e) = config_profile::apply_profile(platform_id, profile_name, &config) {
        eprintln!("Failed to apply profile: {}", e);
        return;
    }
    drop(config);

    if let Err(e) = rebuild_tray_menu(app) {
        eprintln!("Failed to rebuild tray menu: {}", e);
    }

    let _ = app.emit(
        "profile-changed",
        serde_json::json!({ "platform_id": platform_id }),
    );
}

pub fn rebuild_tray_menu(app: &AppHandle) -> Result<(), AppError> {
    let menu = build_tray_menu(app)?;
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_menu(Some(menu))
            .map_err(|e| AppError::Config(format!("Failed to set tray menu: {}", e)))?;
    }
    Ok(())
}
