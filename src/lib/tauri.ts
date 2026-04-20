import { invoke } from "@tauri-apps/api/core";
import type { Resource, Installation, Project, PlatformStatus, AppConfig, HealthReport, ProjectRef, InstallStatus, ConfigProfile, ConfigMeta, Repo, RepoInstallation, SkillEntry, DownloadResult } from "./types";

export const api = {
  scanCategory: (category: string) => invoke<Resource[]>("scan_category", { category }),
  refreshCategory: (category: string) => invoke<Resource[]>("refresh_category", { category }),
  refreshAll: () => invoke<Resource[]>("refresh_all"),
  previewResource: (relPath: string, repoName?: string) => invoke<string>("preview_resource", { relPath, repoName: repoName ?? null }),
  saveResourceContent: (relPath: string, content: string, repoName?: string) => invoke<void>("save_resource_content", { relPath, content, repoName: repoName ?? null }),
  deleteResource: (relPath: string, category: string, name: string, projectPaths: ProjectRef[]) =>
    invoke<void>("delete_resource", { relPath, category, name, projectPaths }),
  installResource: (params: {
    resourceName: string; resourceRelPath: string; resourceIsDir: boolean;
    category: string; platformId: string; scope: string; projectPath?: string; repoName?: string;
  }) => invoke<Installation>("install_resource", params),
  uninstallResource: (symlinkPath: string) => invoke<void>("uninstall_resource", { symlinkPath }),
  checkResourceInstalled: (resourceName: string, resourceRelPath: string, category: string, projectPaths: ProjectRef[], repoName?: string) =>
    invoke<InstallStatus[]>("check_resource_installed", { resourceName, resourceRelPath, category, projectPaths, repoName: repoName ?? null }),
  registerProject: (name: string, path: string, description?: string) =>
    invoke<Project>("register_project", { name, path, description: description ?? null }),
  importFromLocal: (sourcePath: string, category: string, overwrite?: boolean) =>
    invoke<string>("import_from_local", { sourcePath, category, overwrite: overwrite ?? null }),
  checkResourceExists: (category: string, name: string) =>
    invoke<boolean>("check_resource_exists", { category, name }),
  listPlatforms: () => invoke<PlatformStatus[]>("list_platforms"),
  verifyLinks: (installations: Installation[]) => invoke<HealthReport[]>("verify_links", { installations }),
  getSettings: () => invoke<AppConfig>("get_settings"),
  updateSettings: (newConfig: AppConfig) => invoke<void>("update_settings", { newConfig }),
  // Config profile commands
  initConfigProfiles: (platformId: string) =>
    invoke<ConfigMeta>("init_config_profiles", { platformId }),
  listConfigProfiles: (platformId: string) =>
    invoke<ConfigProfile[]>("list_config_profiles", { platformId }),
  getConfigProfile: (platformId: string, profileName: string) =>
    invoke<ConfigProfile>("get_config_profile", { platformId, profileName }),
  saveConfigProfile: (platformId: string, profileName: string, content: string) =>
    invoke<void>("save_config_profile", { platformId, profileName, content }),
  deleteConfigProfile: (platformId: string, profileName: string) =>
    invoke<void>("delete_config_profile", { platformId, profileName }),
  applyConfigProfile: (platformId: string, profileName: string) =>
    invoke<void>("apply_config_profile", { platformId, profileName }),
  getConfigMeta: (platformId: string) =>
    invoke<ConfigMeta>("get_config_meta", { platformId }),
  // Git repo commands
  cloneRepo: (url: string, name?: string) =>
    invoke<Repo>("clone_repo", { url, name: name ?? null }),
  registerLocalRepo: (path: string) =>
    invoke<Repo>("register_local_repo", { path }),
  listRepos: () => invoke<Repo[]>("list_repos"),
  getRepo: (repoId: string) => invoke<Repo>("get_repo", { repoId }),
  pullRepo: (repoId: string, force: boolean) =>
    invoke<Repo>("pull_repo", { repoId, force }),
  switchBranch: (repoId: string, branch: string) =>
    invoke<Repo>("switch_branch", { repoId, branch }),
  getRepoBranches: (repoId: string) =>
    invoke<string[]>("get_repo_branches", { repoId }),
  deleteRepo: (repoId: string) =>
    invoke<void>("delete_repo", { repoId }),
  getRepoInstallations: (repoId: string) =>
    invoke<RepoInstallation[]>("get_repo_installations", { repoId }),
  // Project commands
  getProjectInstallations: (projectPath: string, projectId: string) =>
    invoke<RepoInstallation[]>("get_project_installations", { projectPath, projectId }),
  uninstallAllProjectResources: (projectPath: string) =>
    invoke<number>("uninstall_all_project_resources", { projectPath }),
  // Skills.sh integration commands
  fetchRepoSkills: (source: string) =>
    invoke<SkillEntry[]>("fetch_repo_skills", { source }),
  downloadSkills: (source: string, skills: string[]) =>
    invoke<DownloadResult[]>("download_skills", { source, skills }),
  checkSkillsExist: (names: string[]) =>
    invoke<string[]>("check_skills_exist", { names }),
  // Tray commands
  rebuildTrayMenu: () => invoke<void>("rebuild_tray_menu"),
};
