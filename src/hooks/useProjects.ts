import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { dbListProjects, dbInsertProject, dbDeleteProject, dbUpdateProjectDescription } from "../lib/db";
import { api } from "../lib/tauri";
import type { Project } from "../lib/types";

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: async (): Promise<Project[]> => {
      const rows = await dbListProjects();
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        path: r.path,
        description: r.description ?? undefined,
        pinned: r.pinned === 1,
        created_at: r.created_at,
      }));
    },
  });
}

export function useRegisterProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, path, description }: { name: string; path: string; description?: string }) => {
      const project = await api.registerProject(name, path, description);
      await dbInsertProject(project.id, project.name, project.path, description);
      return project;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateProjectDescription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, description }: { id: string; description: string }) => {
      await dbUpdateProjectDescription(id, description);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, path }: { id: string; path: string }) => {
      // 1. Uninstall all project-scope symlinks
      await api.uninstallAllProjectResources(path);
      // 2. Delete from DB
      await dbDeleteProject(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
    },
  });
}

export function useGetProjectInstallations(projectPath: string, projectId: string) {
  return useQuery({
    queryKey: ["project-installations", projectId],
    queryFn: () => api.getProjectInstallations(projectPath, projectId),
    enabled: !!projectId && !!projectPath,
  });
}
