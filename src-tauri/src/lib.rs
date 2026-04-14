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

use commands::AppState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config = platform::load_config().expect("Failed to load config");
    platform::ensure_repo_dirs(&config).expect("Failed to create repo directories");

    tauri::Builder::default()
        .setup(|app| {
            let icon_bytes = include_bytes!("../icons/128x128.png");
            let icon = tauri::image::Image::from_bytes(icon_bytes)?;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_icon(icon);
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
