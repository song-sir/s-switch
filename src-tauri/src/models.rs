use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Resource {
    pub id: String,
    pub name: String,
    pub category: String,
    pub rel_path: String,
    pub description: Option<String>,
    pub is_dir: bool,
    pub children: Option<Vec<Resource>>,
    pub mtime: Option<i64>,
    pub scanned_at: Option<String>,
    #[serde(default)]
    pub repo_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Installation {
    pub id: String,
    pub resource_id: String,
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
    pub symlink_path: String,
    pub target_path: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
    pub description: Option<String>,
    pub pinned: bool,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanState {
    pub category: String,
    pub status: String,
    pub scanned_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub repo_path: String,
    #[serde(default)]
    pub minimize_to_tray: bool,
    pub platforms: HashMap<String, PlatformConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformConfig {
    pub name: String,
    pub user_config_dir: String,
    pub project_config_dir: String,
    pub mappings: HashMap<String, MappingConfig>,
    #[serde(default)]
    pub global_rule: Option<GlobalRuleMapping>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MappingConfig {
    pub dir: String,
    pub link_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalRuleMapping {
    pub source: String,
    pub target: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformStatus {
    pub id: String,
    pub name: String,
    pub detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallRequest {
    pub resource_id: String,
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthReport {
    pub installation_id: String,
    pub resource_name: String,
    pub symlink_path: String,
    pub status: String,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectRef {
    pub id: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallStatus {
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
    pub symlink_path: String,
    pub installed: bool,
}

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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Repo {
    pub id: String,
    pub name: String,
    pub url: String,
    pub local_path: String,
    pub branch: String,
    pub last_sync: Option<String>,
    pub has_changes: bool,
    pub changed_files: Vec<String>,
    pub created_at: String,
    #[serde(default = "default_repo_type")]
    pub repo_type: String,
}

fn default_repo_type() -> String {
    "clone".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoInstallation {
    pub resource_name: String,
    pub platform: String,
    pub scope: String,
    pub project_id: Option<String>,
    pub symlink_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillEntry {
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub pre_selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadResult {
    pub name: String,
    pub success: bool,
    pub error: Option<String>,
}
