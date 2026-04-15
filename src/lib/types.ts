export interface Resource {
  id: string;
  name: string;
  category: "skill" | "agent" | "rule" | "command";
  rel_path: string;
  description: string | null;
  is_dir: boolean;
  children: Resource[] | null;
  mtime: number | null;
  scanned_at: string | null;
  repo_id: string | null;
}

export interface Installation {
  id: string;
  resource_id: string;
  platform: string;
  scope: "user" | "project";
  project_id: string | null;
  symlink_path: string;
  target_path: string;
  created_at: string | null;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  description?: string;
  pinned: boolean;
  created_at: string | null;
}

export interface PlatformStatus {
  id: string;
  name: string;
  detected: boolean;
}

export interface AppConfig {
  repo_path: string;
  minimize_to_tray: boolean;
  platforms: Record<string, PlatformConfig>;
}

export interface PlatformConfig {
  name: string;
  user_config_dir: string;
  project_config_dir: string;
  mappings: Record<string, MappingConfig>;
  global_rule?: GlobalRuleMapping;
}

export interface MappingConfig {
  dir: string;
  link_type: "file" | "directory";
}

export interface GlobalRuleMapping {
  source: string;
  target: string;
}

export interface HealthReport {
  installation_id: string;
  resource_name: string;
  symlink_path: string;
  status: "ok" | "broken" | "orphaned";
  detail: string | null;
}

export type Category = "skill" | "agent" | "rule" | "command";

export interface ProjectRef {
  id: string;
  path: string;
}

export interface InstallStatus {
  platform: string;
  scope: string;
  project_id: string | null;
  symlink_path: string;
  installed: boolean;
}

export interface ConfigProfile {
  name: string;
  is_active: boolean;
  content: string;
  modified_at: number;
}

export interface ConfigMeta {
  active_profile: string;
  config_file: string;
  config_path: string;
}

export interface Repo {
  id: string;
  name: string;
  url: string;
  local_path: string;
  branch: string;
  last_sync: string | null;
  has_changes: boolean;
  changed_files: string[];
  created_at: string;
  repo_type: "clone" | "local";
}

export interface RepoInstallation {
  resource_name: string;
  platform: string;
  scope: string;
  project_id: string | null;
  symlink_path: string;
}

export interface SkillEntry {
  name: string;
  description: string;
  pre_selected: boolean;
}

export interface DownloadResult {
  name: string;
  success: boolean;
  error: string | null;
}
