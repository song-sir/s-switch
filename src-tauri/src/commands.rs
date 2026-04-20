use crate::config_profile;
use crate::models::*;
use crate::platform;
use crate::scanner;
use crate::symlink;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, State};
use uuid::Uuid;

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct LocalRepoEntry {
    name: String,
    path: String,
    created_at: String,
}

pub struct AppState {
    pub config: Mutex<AppConfig>,
}

/// Scan repos for a specific category, including local repos
fn scan_repos_for_category(config: &AppConfig, category: &str) -> Result<Vec<Resource>, String> {
    let mut resources = Vec::new();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");

    // Clone repos
    if repos_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&repos_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join(".git").exists() {
                    let repo_name = path.file_name().unwrap().to_string_lossy().to_string();
                    let repo_resources = scanner::scan_category_dir(
                        &path.to_string_lossy(), category, Some(&repo_name),
                    ).map_err(|e| e.to_string())?;
                    resources.extend(repo_resources);
                }
            }
        }
    }

    // Local repos
    let local_entries = load_local_repos(&config.repo_path);
    for entry in &local_entries {
        let local_path = std::path::Path::new(&entry.path);
        if local_path.exists() {
            let repo_resources = scanner::scan_category_dir(
                &entry.path, category, Some(&entry.name),
            ).map_err(|e| e.to_string())?;
            resources.extend(repo_resources);
        }
    }

    Ok(resources)
}

#[tauri::command]
pub fn scan_category(state: State<'_, AppState>, category: String) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut resources = scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())?;
    resources.extend(scan_repos_for_category(&config, &category)?);
    Ok(resources)
}

#[tauri::command]
pub fn refresh_category(
    state: State<'_, AppState>,
    category: String,
) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    let mut resources = scanner::scan_category_dir(&config.repo_path, &category, None).map_err(|e| e.to_string())?;
    resources.extend(scan_repos_for_category(&config, &category)?);
    Ok(resources)
}

#[tauri::command]
pub fn refresh_all(state: State<'_, AppState>) -> Result<Vec<Resource>, String> {
    let config = state.config.lock().unwrap();
    scanner::scan_all_with_repos(&config.repo_path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn preview_resource(state: State<'_, AppState>, rel_path: String, repo_name: Option<String>) -> Result<String, String> {
    let config = state.config.lock().unwrap();
    let full_path = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&rel_path)
        } else {
            platform::expand_tilde(&config.repo_path).join("repos").join(repo).join(&rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&rel_path)
    };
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
pub fn delete_resource(
    state: State<'_, AppState>,
    rel_path: String,
    category: String,
    name: String,
    project_paths: Vec<ProjectRef>,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let repo = platform::expand_tilde(&config.repo_path);
    let source_path = repo.join(&rel_path);

    if !source_path.exists() {
        return Err(format!("Resource not found: {}", rel_path));
    }

    let is_dir = source_path.is_dir();

    // Auto-uninstall all active symlinks across all platforms and scopes
    for (_pid, pconfig) in &config.platforms {
        let is_global = platform::is_global_rule(pconfig, &category, &name);
        if !is_global && !pconfig.mappings.contains_key(&category) {
            continue;
        }

        let sub_path = platform::sub_path_from_rel(&rel_path);

        // Check user scope
        let user_target = if is_global {
            platform::resolve_global_rule_target(pconfig, "user", None)
                .map_err(|e| e.to_string())?
        } else {
            platform::resolve_target_path(pconfig, &category, sub_path, "user", None)
                .map_err(|e| e.to_string())?
        };
        if matches!(
            symlink::check_target(&user_target, &source_path),
            symlink::LinkCheck::AlreadyLinked
        ) {
            let _ = symlink::remove_link(&user_target);
        }

        // Check project scopes (skip global rules)
        if !is_global {
            for proj in &project_paths {
                let proj_target = platform::resolve_target_path(
                    pconfig, &category, sub_path, "project", Some(&proj.path),
                ).map_err(|e| e.to_string())?;
                if matches!(
                    symlink::check_target(&proj_target, &source_path),
                    symlink::LinkCheck::AlreadyLinked
                ) {
                    let _ = symlink::remove_link(&proj_target);
                }
            }
        }
    }

    // Delete the source file/directory
    if is_dir {
        fs::remove_dir_all(&source_path).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&source_path).map_err(|e| e.to_string())?;
    }

    // Clean up empty parent directory (for child files of directory rules)
    if let Some(parent) = source_path.parent() {
        if parent != repo && parent.exists() {
            if let Ok(entries) = fs::read_dir(parent) {
                if entries.count() == 0 {
                    let _ = fs::remove_dir(parent);
                }
            }
        }
    }

    Ok(())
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
    repo_name: Option<String>,
) -> Result<Installation, String> {
    let config = state.config.lock().unwrap();
    let platform_config = config
        .platforms
        .get(&platform_id)
        .ok_or_else(|| format!("Unknown platform: {}", platform_id))?;

    let sub_path = platform::sub_path_from_rel(&resource_rel_path);
    let source = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&resource_rel_path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(repo)
                .join(&resource_rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };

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
    repo_name: Option<String>,
) -> Result<Vec<InstallStatus>, String> {
    let config = state.config.lock().unwrap();
    let sub_path = platform::sub_path_from_rel(&resource_rel_path);
    let source = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&resource_rel_path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(repo)
                .join(&resource_rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&resource_rel_path)
    };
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
pub fn get_project_installations(
    state: State<'_, AppState>,
    project_path: String,
    project_id: String,
) -> Result<Vec<RepoInstallation>, String> {
    let config = state.config.lock().unwrap();
    let base = platform::expand_tilde(&config.repo_path);
    let all_resources = scanner::scan_all_with_repos(&config.repo_path).map_err(|e| e.to_string())?;
    let mut installations = Vec::new();

    for resource in &all_resources {
        let is_global = config.platforms.values().any(|p| platform::is_global_rule(p, &resource.category, &resource.name));
        if is_global { continue; }

        let sub_path = platform::sub_path_from_rel(&resource.rel_path);
        let source = if let Some(ref repo_id) = resource.repo_id {
            let local_entries = load_local_repos(&config.repo_path);
            if let Some(entry) = local_entries.iter().find(|e| e.name == *repo_id) {
                std::path::PathBuf::from(&entry.path).join(&resource.rel_path)
            } else {
                base.join("repos").join(repo_id).join(&resource.rel_path)
            }
        } else {
            base.join(&resource.rel_path)
        };

        for (pid, pconfig) in &config.platforms {
            if !pconfig.mappings.contains_key(&resource.category) { continue; }
            let target = platform::resolve_target_path(
                pconfig, &resource.category, sub_path, "project", Some(&project_path),
            ).map_err(|e| e.to_string())?;
            if matches!(symlink::check_target(&target, &source), symlink::LinkCheck::AlreadyLinked) {
                installations.push(RepoInstallation {
                    resource_name: resource.name.clone(),
                    platform: pid.clone(),
                    scope: "project".to_string(),
                    project_id: Some(project_id.clone()),
                    symlink_path: target.to_string_lossy().to_string(),
                });
            }
        }
    }
    Ok(installations)
}

#[tauri::command]
pub fn uninstall_all_project_resources(
    state: State<'_, AppState>,
    project_path: String,
) -> Result<u32, String> {
    let config = state.config.lock().unwrap();
    let base = platform::expand_tilde(&config.repo_path);
    let all_resources = scanner::scan_all_with_repos(&config.repo_path).map_err(|e| e.to_string())?;
    let mut count = 0u32;

    for resource in &all_resources {
        let is_global = config.platforms.values().any(|p| platform::is_global_rule(p, &resource.category, &resource.name));
        if is_global { continue; }

        let sub_path = platform::sub_path_from_rel(&resource.rel_path);
        let source = if let Some(ref repo_id) = resource.repo_id {
            let local_entries = load_local_repos(&config.repo_path);
            if let Some(entry) = local_entries.iter().find(|e| e.name == *repo_id) {
                std::path::PathBuf::from(&entry.path).join(&resource.rel_path)
            } else {
                base.join("repos").join(repo_id).join(&resource.rel_path)
            }
        } else {
            base.join(&resource.rel_path)
        };

        for (_pid, pconfig) in &config.platforms {
            if !pconfig.mappings.contains_key(&resource.category) { continue; }
            let target = platform::resolve_target_path(
                pconfig, &resource.category, sub_path, "project", Some(&project_path),
            ).map_err(|e| e.to_string())?;
            if matches!(symlink::check_target(&target, &source), symlink::LinkCheck::AlreadyLinked) {
                let _ = symlink::remove_link(&target);
                count += 1;
            }
        }
    }
    Ok(count)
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
    overwrite: Option<bool>,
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
        if overwrite.unwrap_or(false) {
            // Remove existing resource before overwriting
            if target.is_dir() {
                fs::remove_dir_all(&target).map_err(|e| e.to_string())?;
            } else {
                fs::remove_file(&target).map_err(|e| e.to_string())?;
            }
        } else {
            return Err(format!("Resource already exists: {}", name));
        }
    }

    if source.is_dir() {
        copy_dir_recursive(&source, &target).map_err(|e| e.to_string())?;
    } else {
        fs::copy(&source, &target).map_err(|e| e.to_string())?;
    }

    Ok(name)
}

#[tauri::command]
pub fn check_resource_exists(
    state: State<'_, AppState>,
    category: String,
    name: String,
) -> bool {
    let config = state.config.lock().unwrap();
    let repo = platform::expand_tilde(&config.repo_path);

    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => return false,
    };
    repo.join(dirname).join(&name).exists()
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
    repo_name: Option<String>,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let full_path = if let Some(ref repo) = repo_name {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == *repo) {
            std::path::PathBuf::from(&entry.path).join(&rel_path)
        } else {
            platform::expand_tilde(&config.repo_path).join("repos").join(repo).join(&rel_path)
        }
    } else {
        platform::expand_tilde(&config.repo_path).join(&rel_path)
    };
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

// ===== Git repo commands =====

#[tauri::command]
pub fn register_local_repo(
    state: State<'_, AppState>,
    path: String,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // Expand ~ and resolve to absolute path
    let expanded = platform::expand_tilde(&path);
    let canonical = expanded.canonicalize().map_err(|e| format!("Invalid path '{}': {}", path, e))?;

    if !canonical.is_dir() {
        return Err(format!("Path is not a directory: {}", path));
    }

    // Extract name from directory name
    let name = canonical
        .file_name()
        .ok_or("Cannot extract directory name from path")?
        .to_string_lossy()
        .to_string();

    // Check for name collision in repos/ directory
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    if repos_dir.join(&name).exists() {
        return Err(format!("Repository '{}' already exists in repos directory", name));
    }

    // Check existing local repos for name collision
    let mut local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == name) {
        return Err(format!("Local repository '{}' is already registered", name));
    }

    // Check path collision (same path registered under different name)
    let path_str = canonical.to_string_lossy().to_string();
    if local_entries.iter().any(|e| e.path == path_str) {
        return Err(format!("Path '{}' is already registered", path));
    }

    // Persist
    let created_at = chrono::Utc::now().to_rfc3339();
    local_entries.push(LocalRepoEntry {
        name: name.clone(),
        path: path_str.clone(),
        created_at: created_at.clone(),
    });
    save_local_repos(&config.repo_path, &local_entries)?;

    // Build response
    let repo = crate::git::build_local_repo(&name, &name, &canonical).map_err(|e| e.to_string())?;
    Ok(Repo {
        created_at,
        ..repo
    })
}

#[tauri::command]
pub fn clone_repo(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    url: String,
    name: Option<String>,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();
    let repo_name = name.unwrap_or_else(|| crate::git::parse_repo_name(&url));
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    let local_path = repos_dir.join(&repo_name);
    if local_path.exists() {
        return Err(format!("Repository '{}' already exists", repo_name));
    }
    let app_handle = app.clone();
    crate::git::clone_repo(&url, &local_path, move |progress| {
        let _ = app_handle.emit("clone-progress", progress);
    })
    .map_err(|e| e.to_string())?;
    crate::git::write_last_sync(&local_path);
    let repo =
        crate::git::build_repo(&repo_name, &repo_name, &url, &local_path, "clone").map_err(|e| e.to_string())?;
    Ok(Repo {
        created_at: chrono::Utc::now().to_rfc3339(),
        ..repo
    })
}

#[tauri::command]
pub fn list_repos(state: State<'_, AppState>) -> Result<Vec<Repo>, String> {
    let config = state.config.lock().unwrap();
    let repos_dir = platform::expand_tilde(&config.repo_path).join("repos");
    let mut repos: Vec<Repo> = Vec::new();

    // 1. Clone repos from filesystem
    if repos_dir.exists() {
        let entries = std::fs::read_dir(&repos_dir).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.is_dir() && path.join(".git").exists() {
                let name = path.file_name().unwrap().to_string_lossy().to_string();
                let id = name.clone();
                let url = get_remote_url(&path).unwrap_or_default();
                let repo =
                    crate::git::build_repo(&id, &name, &url, &path, "clone").map_err(|e| e.to_string())?;
                repos.push(repo);
            }
        }
    }

    // 2. Local repos from JSON manifest
    let local_entries = load_local_repos(&config.repo_path);
    for entry in &local_entries {
        let local_path = std::path::Path::new(&entry.path);
        if !local_path.exists() {
            continue; // Skip stale entries
        }
        match crate::git::build_local_repo(&entry.name, &entry.name, local_path) {
            Ok(mut repo) => {
                repo.created_at = entry.created_at.clone();
                repos.push(repo);
            }
            Err(_) => {
                // Path exists but can't be read — still show basic info
                repos.push(Repo {
                    id: entry.name.clone(),
                    name: entry.name.clone(),
                    url: entry.path.clone(),
                    local_path: entry.path.clone(),
                    branch: String::new(),
                    last_sync: None,
                    has_changes: false,
                    changed_files: vec![],
                    created_at: entry.created_at.clone(),
                    repo_type: "local".to_string(),
                });
            }
        }
    }

    Ok(repos)
}

#[tauri::command]
pub fn get_repo(state: State<'_, AppState>, repo_id: String) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // First check if it's a local repo
    let local_entries = load_local_repos(&config.repo_path);
    if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
        let local_path = std::path::Path::new(&entry.path);
        if !local_path.exists() {
            return Err(format!("Local repository '{}' path no longer exists: {}", repo_id, entry.path));
        }
        match crate::git::build_local_repo(&repo_id, &entry.name, local_path) {
            Ok(mut repo) => {
                repo.created_at = entry.created_at.clone();
                Ok(repo)
            }
            Err(_) => {
                Ok(Repo {
                    id: repo_id.clone(),
                    name: entry.name.clone(),
                    url: entry.path.clone(),
                    local_path: entry.path.clone(),
                    branch: String::new(),
                    last_sync: None,
                    has_changes: false,
                    changed_files: vec![],
                    created_at: entry.created_at.clone(),
                    repo_type: "local".to_string(),
                })
            }
        }
    } else {
        // Clone repo: look in repos/ directory
        let local_path = platform::expand_tilde(&config.repo_path)
            .join("repos")
            .join(&repo_id);
        if !local_path.exists() {
            return Err(format!("Repository '{}' not found", repo_id));
        }
        let url = get_remote_url(&local_path).unwrap_or_default();
        crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn pull_repo(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    repo_id: String,
    force: bool,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // Reject local repos
    let local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == repo_id) {
        return Err("Pull is not supported for local repositories".to_string());
    }

    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    let branch = crate::git::get_current_branch(&repo).map_err(|e| e.to_string())?;
    if !force {
        let (has_changes, changed_files) =
            crate::git::get_status(&repo).map_err(|e| e.to_string())?;
        if has_changes {
            return Err(format!("DIRTY:{}", changed_files.join("\n")));
        }
    }
    let app_handle = app.clone();
    crate::git::pull_repo(&repo, &branch, move |progress| {
        let _ = app_handle.emit("pull-progress", progress);
    })
    .map_err(|e| e.to_string())?;
    crate::git::write_last_sync(&local_path);
    let url = get_remote_url(&local_path).unwrap_or_default();
    crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn switch_branch(
    state: State<'_, AppState>,
    repo_id: String,
    branch: String,
) -> Result<Repo, String> {
    let config = state.config.lock().unwrap();

    // Reject local repos
    let local_entries = load_local_repos(&config.repo_path);
    if local_entries.iter().any(|e| e.name == repo_id) {
        return Err("Branch switching is not supported for local repositories".to_string());
    }

    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    crate::git::switch_branch(&repo, &branch).map_err(|e| e.to_string())?;
    let url = get_remote_url(&local_path).unwrap_or_default();
    crate::git::build_repo(&repo_id, &repo_id, &url, &local_path, "clone").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_repo_branches(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<Vec<String>, String> {
    let config = state.config.lock().unwrap();
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);
    let repo = crate::git::open_repo(&local_path).map_err(|e| e.to_string())?;
    crate::git::get_branches(&repo).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_repo(state: State<'_, AppState>, repo_id: String) -> Result<(), String> {
    let config = state.config.lock().unwrap();

    // Determine if this is a local or clone repo
    let local_entries = load_local_repos(&config.repo_path);
    if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
        // Local repo: uninstall symlinks only, don't delete directory
        let local_path = std::path::Path::new(&entry.path);
        if local_path.exists() {
            let repo_resources =
                scanner::scan_repo_resources(local_path, &repo_id).map_err(|e| e.to_string())?;
            for resource in &repo_resources {
                for (_pid, pconfig) in &config.platforms {
                    let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
                    if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                        continue;
                    }
                    let sub_path = platform::sub_path_from_rel(&resource.rel_path);
                    let source = local_path.join(&resource.rel_path);
                    let user_target = if is_global {
                        platform::resolve_global_rule_target(pconfig, "user", None)
                            .map_err(|e| e.to_string())?
                    } else {
                        platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                            .map_err(|e| e.to_string())?
                    };
                    if matches!(
                        symlink::check_target(&user_target, &source),
                        symlink::LinkCheck::AlreadyLinked
                    ) {
                        let _ = symlink::remove_link(&user_target);
                    }
                }
            }
        }
        // Remove from local_repos.json
        let updated: Vec<LocalRepoEntry> = local_entries.iter().filter(|e| e.name != repo_id).cloned().collect();
        save_local_repos(&config.repo_path, &updated)?;
        return Ok(());
    }

    // Clone repo: existing logic (uninstall symlinks + delete directory)
    let local_path = platform::expand_tilde(&config.repo_path)
        .join("repos")
        .join(&repo_id);

    let repo_resources =
        scanner::scan_repo_resources(&local_path, &repo_id).map_err(|e| e.to_string())?;
    for resource in &repo_resources {
        for (_pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }
            let sub_path = platform::sub_path_from_rel(&resource.rel_path);
            let source = local_path.join(&resource.rel_path);
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None)
                    .map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                    .map_err(|e| e.to_string())?
            };
            if matches!(
                symlink::check_target(&user_target, &source),
                symlink::LinkCheck::AlreadyLinked
            ) {
                let _ = symlink::remove_link(&user_target);
            }
        }
    }

    std::fs::remove_dir_all(&local_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_repo_installations(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<Vec<RepoInstallation>, String> {
    let config = state.config.lock().unwrap();

    // Resolve local path
    let local_path = {
        let local_entries = load_local_repos(&config.repo_path);
        if let Some(entry) = local_entries.iter().find(|e| e.name == repo_id) {
            std::path::PathBuf::from(&entry.path)
        } else {
            platform::expand_tilde(&config.repo_path)
                .join("repos")
                .join(&repo_id)
        }
    };

    let repo_resources =
        scanner::scan_repo_resources(&local_path, &repo_id).map_err(|e| e.to_string())?;
    let mut installations = Vec::new();
    for resource in &repo_resources {
        let sub_path = platform::sub_path_from_rel(&resource.rel_path);
        let source = local_path.join(&resource.rel_path);
        for (pid, pconfig) in &config.platforms {
            let is_global = platform::is_global_rule(pconfig, &resource.category, &resource.name);
            if !is_global && !pconfig.mappings.contains_key(&resource.category) {
                continue;
            }
            let user_target = if is_global {
                platform::resolve_global_rule_target(pconfig, "user", None)
                    .map_err(|e| e.to_string())?
            } else {
                platform::resolve_target_path(pconfig, &resource.category, sub_path, "user", None)
                    .map_err(|e| e.to_string())?
            };
            if matches!(
                symlink::check_target(&user_target, &source),
                symlink::LinkCheck::AlreadyLinked
            ) {
                installations.push(RepoInstallation {
                    resource_name: resource.name.clone(),
                    platform: pid.clone(),
                    scope: "user".to_string(),
                    project_id: None,
                    symlink_path: user_target.to_string_lossy().to_string(),
                });
            }
        }
    }
    Ok(installations)
}

fn get_remote_url(local_path: &std::path::Path) -> Option<String> {
    let repo = git2::Repository::open(local_path).ok()?;
    let remote = repo.find_remote("origin").ok()?;
    Some(remote.url()?.to_string())
}

fn local_repos_path(repo_base: &str) -> PathBuf {
    crate::platform::expand_tilde(repo_base).join("repos").join("local_repos.json")
}

fn load_local_repos(repo_base: &str) -> Vec<LocalRepoEntry> {
    let path = local_repos_path(repo_base);
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_local_repos(repo_base: &str, entries: &[LocalRepoEntry]) -> Result<(), String> {
    let path = local_repos_path(repo_base);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(entries).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())
}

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

    if !skills_dir.exists() {
        std::fs::create_dir_all(&skills_dir).map_err(|e| e.to_string())?;
    }

    let results =
        crate::github::download_skills_from_repo(&app, &source, &skills, &skills_dir).await;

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

    let existing: Vec<String> = names
        .into_iter()
        .filter(|name| skills_dir.join(name).join("SKILL.md").exists())
        .collect();

    Ok(existing)
}

#[tauri::command]
pub fn rebuild_tray_menu(app_handle: tauri::AppHandle) -> Result<(), String> {
    crate::tray::rebuild_tray_menu(&app_handle).map_err(|e| e.to_string())
}
