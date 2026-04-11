import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import type { ProjectRef } from "../lib/types";

export function usePlatforms() {
  return useQuery({ queryKey: ["platforms"], queryFn: api.listPlatforms });
}

export function useResourceInstallStatus(
  resourceName: string,
  resourceRelPath: string,
  category: string,
  projects: ProjectRef[],
  repoName?: string,
) {
  const queryKey = ["install-status", resourceName, category, projects.map((p) => p.id).join(",")];
  if (repoName) queryKey.push(repoName);
  return useQuery({
    queryKey,
    queryFn: () => api.checkResourceInstalled(resourceName, resourceRelPath, category, projects, repoName),
    enabled: !!resourceName && !!category && !!resourceRelPath,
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
      repoName?: string;
    }) => {
      return api.installResource({
        resourceName: params.resourceName,
        resourceRelPath: params.resourceRelPath,
        resourceIsDir: params.resourceIsDir,
        category: params.category,
        platformId: params.platformId,
        scope: params.scope,
        projectPath: params.projectPath,
        repoName: params.repoName,
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
      queryClient.invalidateQueries({ queryKey: ["install-status-batch"] });
    },
  });
}

export function useUninstallResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { symlinkPath: string }) => {
      await api.uninstallResource(params.symlinkPath);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
      queryClient.invalidateQueries({ queryKey: ["install-status-batch"] });
    },
  });
}
