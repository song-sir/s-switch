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
    // opencode_oh_my is a virtual config type — use opencode platform's dir
    let (real_platform_id, config_file) = match platform_id {
        "claude_code" => ("claude_code", "settings.json"),
        "opencode" => ("opencode", "opencode.json"),
        "opencode_oh_my" => ("opencode", "oh-my-openagent.json"),
        _ => return Err(AppError::Config(format!("Unknown config file for platform: {}", platform_id))),
    };
    let platform = config.platforms.get(real_platform_id)
        .ok_or_else(|| AppError::NotFound(format!("Platform not found: {}", real_platform_id)))?;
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

    // If meta.json already exists, sync live config to active profile and return
    if let Some(meta) = read_meta(&config.repo_path, platform_id)? {
        // Sync: if live config exists, update the active profile with its current content
        // This ensures external edits to the live config are reflected in the profile
        let live_path = live_config_path(platform_id, config)?;
        if live_path.exists() {
            let live_content = fs::read_to_string(&live_path)?;
            let active_path = dir.join(format!("{}.json", meta.active_profile));
            fs::write(&active_path, &live_content)?;
        }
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
