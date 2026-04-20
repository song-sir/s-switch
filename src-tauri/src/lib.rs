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
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config = platform::load_config().expect("Failed to load config");
    platform::ensure_repo_dirs(&config).expect("Failed to create repo directories");

    let force_quit = Arc::new(AtomicBool::new(false));
    let force_quit_run = Arc::clone(&force_quit);

    tauri::Builder::default()
        .setup(move |app| {
            let icon_bytes = include_bytes!("../icons/128x128.png");
            let icon = tauri::image::Image::from_bytes(icon_bytes)?;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_icon(icon);
            }

            let app_handle = app.handle().clone();
            tray::setup_tray(&app_handle, Arc::clone(&force_quit))
                .expect("Failed to setup system tray");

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
            commands::check_resource_exists,
            commands::list_platforms,
            commands::verify_links,
            commands::get_settings,
            commands::update_settings,
            commands::init_config_profiles,
            commands::list_config_profiles,
            commands::get_config_profile,
            commands::save_config_profile,
            commands::delete_config_profile,
            commands::apply_config_profile,
            commands::get_config_meta,
            commands::clone_repo,
            commands::register_local_repo,
            commands::list_repos,
            commands::get_repo,
            commands::pull_repo,
            commands::switch_branch,
            commands::get_repo_branches,
            commands::delete_repo,
            commands::get_repo_installations,
            commands::get_project_installations,
            commands::uninstall_all_project_resources,
            commands::fetch_repo_skills,
            commands::download_skills,
            commands::check_skills_exist,
            commands::rebuild_tray_menu,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(move |app_handle, event| {
            if let RunEvent::ExitRequested { api, .. } = &event {
                let state = app_handle.state::<AppState>();
                let minimize = state.config.lock().unwrap().minimize_to_tray;
                if minimize && !force_quit_run.load(Ordering::Relaxed) {
                    api.prevent_exit();
                }
            }
        });
}
