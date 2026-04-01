import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { dbListProjects, dbInsertProject, dbDeleteProject } from "../lib/db";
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
        pinned: r.pinned === 1,
        created_at: r.created_at,
      }));
    },
  });
}

export function useRegisterProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, path }: { name: string; path: string }) => {
      // Backend validates path exists and returns Project with generated id
      const project = await api.registerProject(name, path);
      // Persist to SQLite
      await dbInsertProject(project.id, project.name, project.path);
      return project;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await dbDeleteProject(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
