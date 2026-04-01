import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import { dbGetResourceInstallations, dbInsertInstallation, dbDeleteInstallation } from "../lib/db";
import type { Installation } from "../lib/types";

export function usePlatforms() {
  return useQuery({ queryKey: ["platforms"], queryFn: api.listPlatforms });
}

export function useResourceInstallations(resourceName: string, category: string) {
  return useQuery({
    queryKey: ["installations", resourceName, category],
    queryFn: async (): Promise<Installation[]> => {
      const rows = await dbGetResourceInstallations(resourceName, category);
      return rows.map((r) => ({
        id: r.id,
        resource_id: r.resource_id,
        platform: r.platform,
        scope: r.scope as "user" | "project",
        project_id: r.project_id,
        symlink_path: r.symlink_path,
        target_path: r.target_path,
        created_at: r.created_at,
      }));
    },
  });
}

export function useInstallResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      resourceName: string;
      resourceRelPath: string;
      resourceIsDir: boolean;
      category: string;
      platformId: string;
      scope: string;
      projectPath?: string;
      projectId?: string;
    }) => {
      // Backend creates symlink
      const installation = await api.installResource({
        resourceName: params.resourceName,
        resourceRelPath: params.resourceRelPath,
        resourceIsDir: params.resourceIsDir,
        category: params.category,
        platformId: params.platformId,
        scope: params.scope,
        projectPath: params.projectPath,
      });
      // Persist to SQLite
      await dbInsertInstallation({
        id: installation.id,
        resourceName: params.resourceName,
        category: params.category,
        platform: params.platformId,
        scope: params.scope,
        projectId: params.projectId ?? null,
        symlinkPath: installation.symlink_path,
        targetPath: installation.target_path,
      });
      return installation;
    },
    onSuccess: (_data, params) => {
      queryClient.invalidateQueries({ queryKey: ["installations", params.resourceName, params.category] });
    },
  });
}

export function useUninstallResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { installationId: string; symlinkPath: string; resourceName: string; category: string }) => {
      // Backend removes symlink
      await api.uninstallResource(params.symlinkPath);
      // Remove from SQLite
      await dbDeleteInstallation(params.installationId);
    },
    onSuccess: (_data, params) => {
      queryClient.invalidateQueries({ queryKey: ["installations", params.resourceName, params.category] });
    },
  });
}
