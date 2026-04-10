import { invoke } from "@tauri-apps/api/core";
import type { Resource, Installation, Project, PlatformStatus, AppConfig, HealthReport, ProjectRef, InstallStatus, ConfigProfile, ConfigMeta } from "./types";

export const api = {
  scanCategory: (category: string) => invoke<Resource[]>("scan_category", { category }),
  refreshCategory: (category: string) => invoke<Resource[]>("refresh_category", { category }),
  refreshAll: () => invoke<Resource[]>("refresh_all"),
  previewResource: (relPath: string) => invoke<string>("preview_resource", { relPath }),
  saveResourceContent: (relPath: string, content: string) => invoke<void>("save_resource_content", { relPath, content }),
  deleteResource: (relPath: string) => invoke<void>("delete_resource", { relPath }),
  installResource: (params: {
    resourceName: string; resourceRelPath: string; resourceIsDir: boolean;
    category: string; platformId: string; scope: string; projectPath?: string;
  }) => invoke<Installation>("install_resource", params),
  uninstallResource: (symlinkPath: string) => invoke<void>("uninstall_resource", { symlinkPath }),
  checkResourceInstalled: (resourceName: string, resourceRelPath: string, category: string, projectPaths: ProjectRef[]) =>
    invoke<InstallStatus[]>("check_resource_installed", { resourceName, resourceRelPath, category, projectPaths }),
  registerProject: (name: string, path: string, description?: string) =>
    invoke<Project>("register_project", { name, path, description: description ?? null }),
  importFromLocal: (sourcePath: string, category: string) => invoke<string>("import_from_local", { sourcePath, category }),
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
};
