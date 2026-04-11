use crate::config_profile;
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

#[tauri::command]
pub fn scan_category(state: State<'_, AppState>, category: String) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn refresh_category(
    state: State<'_, AppState>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn refresh_all(state: State<'_, AppState>) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut all = Vec::new();
    for cat in &["skill", "agent", "rule", "command"] {
        let resources =
            scanner::scan_category_dir(&config.repo_path, cat, None).map_err(|e| e.to_string())?;
        all.extend(resources);
    }
    Ok(all)
}

#[tauri::command]
pub fn preview_resource(state: State<'_, AppState>, rel_path: String) -> Result<String, String> {
    let config = state.config.lock().unwrap();
    let full_path = platform::expand_tilde(&config.repo_path).join(&rel_path);
    if full_path.is_dir() {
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

    let sub_path = platform::sub_path_from_rel(&resource_rel_path);
    let source = platform::expand_tilde(&config.repo_path).join(&resource_rel_path);

    // Global rule: SONG.md → CLAUDE.md / AGENTS.md at platform root (user scope only)
    let is_global = platform::is_global_rule(platform_config, &category, &resource_name);
    if is_global && scope != "user" {
        return Err("Global rule only supports user scope".to_string());
    }

    let target = if is_global {
        platform::resolve_global_rule_target(platform_config, &scope, project_path.as_deref())
            .map_err(|e| e.to_string())?
    } else {
        platform::resolve_target_path(
            platform_config,
            &category,
            sub_path,
            &scope,
            project_path.as_deref(),
        )
        .map_err(|e| e.to_string())?
    };

    match symlink::check_target(&target, &source) {
        symlink::LinkCheck::Clear => {}
        symlink::LinkCheck::AlreadyLinked => {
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
                "CONFLICT:DIFFERENT_LINK:{}:{}",
                target.display(),
                existing
            ));
        }
        symlink::LinkCheck::RegularExists => {
            // For directory resources, clean up existing regular dir
            // (may contain individual file symlinks from previous installs)
            if resource_is_dir {
                symlink::clean_dir_for_symlink(&target).map_err(|e| e.to_string())?;
            } else {
                return Err(format!(
                    "CONFLICT:REGULAR_EXISTS:{}:Target already exists",
                    target.display()
                ));
            }
        }
    }

    symlink::create_link(&source, &target, resource_is_dir).map_err(|e| e.to_string())?;

    Ok(Installation {
        id: Uuid::new_v4().to_string(),
        resource_id: String::new(),
        platform: platform_id,
        scope,
        project_id: None,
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

/// Check if a resource is installed for each platform+scope combination.
/// Returns a list of { platform, scope, project_id?, symlink_path, installed }.
#[tauri::command]
pub fn check_resource_installed(
    state: State<'_, AppState>,
    resource_name: String,
    resource_rel_path: String,
    category: String,
    project_paths: Vec<ProjectRef>,
) -> Result<Vec<InstallStatus>, String> {
    let config = state.config.lock().unwrap();
    let sub_path = platform::sub_path_from_rel(&resource_rel_path);
    let source = platform::expand_tilde(&config.repo_path).join(&resource_rel_path);
    let mut results = Vec::new();

    for (pid, pconfig) in &config.platforms {
        let is_global = platform::is_global_rule(pconfig, &category, &resource_name);

        // Skip platforms that don't support this category (unless it's a global rule)
        if !is_global && !pconfig.mappings.contains_key(&category) {
            continue;
        }

        // Check user scope
        let user_target = if is_global {
            platform::resolve_global_rule_target(pconfig, "user", None)
                .map_err(|e| e.to_string())?
        } else {
            platform::resolve_target_path(pconfig, &category, sub_path, "user", None)
                .map_err(|e| e.to_string())?
        };

        let installed = matches!(
            symlink::check_target(&user_target, &source),
            symlink::LinkCheck::AlreadyLinked
        );
        results.push(InstallStatus {
            platform: pid.clone(),
            scope: "user".to_string(),
            project_id: None,
            symlink_path: user_target.to_string_lossy().to_string(),
            installed,
        });

        // Check each project scope (global rules are user-scope only)
        if !is_global {
            for proj in &project_paths {
                let proj_target = platform::resolve_target_path(
                    pconfig, &category, sub_path, "project", Some(&proj.path),
                ).map_err(|e| e.to_string())?;

                let installed = matches!(
                    symlink::check_target(&proj_target, &source),
                    symlink::LinkCheck::AlreadyLinked
                );
                results.push(InstallStatus {
                    platform: pid.clone(),
                    scope: "project".to_string(),
                    project_id: Some(proj.id.clone()),
                    symlink_path: proj_target.to_string_lossy().to_string(),
                    installed,
                });
            }
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn register_project(name: String, path: String, description: Option<String>) -> Result<Project, String> {
    let full_path = platform::expand_tilde(&path);
    if !full_path.exists() {
        return Err(format!("Project path does not exist: {}", path));
    }
    Ok(Project {
        id: Uuid::new_v4().to_string(),
        name,
        path: full_path.to_string_lossy().to_string(),
        description,
        pinned: false,
        created_at: Some(chrono::Utc::now().to_rfc3339()),
    })
}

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
        "command" => "commands",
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
        let dest_path = dst.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&entry.path(), &dest_path)?;
        } else {
            fs::copy(entry.path(), &dest_path)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn list_platforms(state: State<'_, AppState>) -> Result<Vec<PlatformStatus>, String> {
    let config = state.config.lock().unwrap();
    Ok(platform::detect_platforms(&config))
}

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

#[tauri::command]
pub fn save_resource_content(
    state: State<'_, AppState>,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let full_path = platform::expand_tilde(&config.repo_path).join(&rel_path);
    if !full_path.exists() {
        return Err(format!("Resource file not found: {}", rel_path));
    }
    if full_path.is_dir() {
        return Err("Cannot save content to a directory resource".to_string());
    }
    fs::write(&full_path, content).map_err(|e| e.to_string())
}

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
