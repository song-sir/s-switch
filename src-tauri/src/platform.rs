use crate::error::AppError;
use crate::models::{AppConfig, PlatformConfig, PlatformStatus};
use std::fs;
use std::path::PathBuf;

pub fn expand_tilde(path: &str) -> PathBuf {
    if path.starts_with("~/") || path == "~" {
        if let Some(home) = dirs::home_dir() {
            return home.join(&path[2..]);
        }
    }
    PathBuf::from(path)
}

pub fn default_config() -> AppConfig {
    let json = r#"{
        "repo_path": "~/.s-switch",
        "minimize_to_tray": false,
        "platforms": {
            "claude_code": {
                "name": "Claude Code",
                "user_config_dir": "~/.claude",
                "project_config_dir": ".claude",
                "mappings": {
                    "skill":  { "dir": "skills",       "link_type": "directory" },
                    "agent":  { "dir": "agents",       "link_type": "file" },
                    "rule":   { "dir": "rules",        "link_type": "directory" },
                    "command": { "dir": "commands", "link_type": "file" }
                },
                "global_rule": { "source": "SONG.md", "target": "CLAUDE.md" }
            },
            "opencode": {
                "name": "OpenCode",
                "user_config_dir": "~/.config/opencode",
                "project_config_dir": ".opencode",
                "mappings": {
                    "skill":  { "dir": "skills",   "link_type": "directory" },
                    "agent":  { "dir": "agents",   "link_type": "file" },
                    "rule":   { "dir": "rules",    "link_type": "directory" },
                    "command": { "dir": "commands", "link_type": "file" }
                },
                "global_rule": { "source": "SONG.md", "target": "AGENTS.md" }
            }
        }
    }"#;
    serde_json::from_str(json).unwrap()
}

pub fn load_config() -> Result<AppConfig, AppError> {
    let repo_path = expand_tilde("~/.s-switch");
    let config_path = repo_path.join("config.json");
    let defaults = default_config();

    let config = if config_path.exists() {
        let content = fs::read_to_string(&config_path)?;
        let mut loaded: AppConfig = serde_json::from_str(&content)?;
        // Merge defaults: ensure all platforms and mappings exist
        for (pid, default_platform) in &defaults.platforms {
            match loaded.platforms.get_mut(pid) {
                Some(existing) => {
                    // Fix outdated paths
                    existing.user_config_dir = default_platform.user_config_dir.clone();
                    existing.project_config_dir = default_platform.project_config_dir.clone();
                    // Remove obsolete "common" mapping
                    existing.mappings.remove("common");
                    // Add any missing mappings from defaults
                    for (cat, mapping) in &default_platform.mappings {
                        existing
                            .mappings
                            .entry(cat.clone())
                            .or_insert_with(|| mapping.clone());
                    }
                    // Sync global_rule from defaults if not present
                    if existing.global_rule.is_none() {
                        existing.global_rule = default_platform.global_rule.clone();
                    }
                }
                None => {
                    loaded.platforms.insert(pid.clone(), default_platform.clone());
                }
            }
        }
        loaded
    } else {
        fs::create_dir_all(&repo_path)?;
        defaults
    };

    // Always save the merged config so the file stays up to date
    fs::create_dir_all(&repo_path)?;
    let json = serde_json::to_string_pretty(&config)?;
    fs::write(&config_path, json)?;
    Ok(config)
}

pub fn save_config(config: &AppConfig) -> Result<(), AppError> {
    // Always save to the canonical location (~/.s-switch/config.json)
    // because load_config() always reads from there on startup.
    let canonical_path = expand_tilde("~/.s-switch");
    fs::create_dir_all(&canonical_path)?;
    let json = serde_json::to_string_pretty(config)?;
    fs::write(canonical_path.join("config.json"), &json)?;

    // If repo_path differs, also ensure the new repo directory exists
    let repo_path = expand_tilde(&config.repo_path);
    if repo_path != canonical_path {
        ensure_repo_dirs(config)?;
    }
    Ok(())
}

pub fn ensure_repo_dirs(config: &AppConfig) -> Result<(), AppError> {
    let repo = expand_tilde(&config.repo_path);
    for dir in &["skills", "agents", "rules", "commands", "repos"] {
        fs::create_dir_all(repo.join(dir))?;
    }
    Ok(())
}

pub fn detect_platforms(config: &AppConfig) -> Vec<PlatformStatus> {
    config
        .platforms
        .iter()
        .map(|(id, p)| {
            let dir = expand_tilde(&p.user_config_dir);
            PlatformStatus {
                id: id.clone(),
                name: p.name.clone(),
                detected: dir.exists(),
            }
        })
        .collect()
}

pub fn resolve_target_path(
    platform: &PlatformConfig,
    category: &str,
    resource_sub_path: &str,
    scope: &str,
    project_path: Option<&str>,
) -> Result<PathBuf, AppError> {
    let mapping = platform
        .mappings
        .get(category)
        .ok_or_else(|| {
            AppError::Config(format!(
                "Platform '{}' does not support category '{}'",
                platform.name, category
            ))
        })?;

    let base = match scope {
        "user" => expand_tilde(&platform.user_config_dir),
        "project" => {
            let proj = project_path
                .ok_or_else(|| AppError::Config("Project path required for project scope".into()))?;
            PathBuf::from(proj).join(&platform.project_config_dir)
        }
        _ => return Err(AppError::Config(format!("Invalid scope: {}", scope))),
    };

    Ok(base.join(&mapping.dir).join(resource_sub_path))
}

/// Check if a resource is a global rule for this platform.
/// Returns true if category is "rule" and resource_name matches global_rule.source.
pub fn is_global_rule(platform: &PlatformConfig, category: &str, resource_name: &str) -> bool {
    if category != "rule" {
        return false;
    }
    platform
        .global_rule
        .as_ref()
        .map(|gr| gr.source == resource_name)
        .unwrap_or(false)
}

/// Resolve the target path for a global rule (e.g. SONG.md → CLAUDE.md or AGENTS.md).
pub fn resolve_global_rule_target(
    platform: &PlatformConfig,
    scope: &str,
    project_path: Option<&str>,
) -> Result<PathBuf, AppError> {
    let gr = platform.global_rule.as_ref().ok_or_else(|| {
        AppError::Config(format!("Platform '{}' has no global_rule mapping", platform.name))
    })?;

    let base = match scope {
        "user" => expand_tilde(&platform.user_config_dir),
        "project" => {
            let proj = project_path
                .ok_or_else(|| AppError::Config("Project path required for project scope".into()))?;
            PathBuf::from(proj).join(&platform.project_config_dir)
        }
        _ => return Err(AppError::Config(format!("Invalid scope: {}", scope))),
    };

    Ok(base.join(&gr.target))
}

/// Extract sub-path from rel_path by stripping the category directory prefix.
/// e.g. "rules/common/security.md" → "common/security.md"
///      "skills/my-skill" → "my-skill"
pub fn sub_path_from_rel(rel_path: &str) -> &str {
    // Strip "skills/", "agents/", "rules/", "commands/" prefix
    rel_path
        .find('/')
        .map(|i| &rel_path[i + 1..])
        .unwrap_or(rel_path)
}
