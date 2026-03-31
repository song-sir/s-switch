import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "../lib/types";

let projectsCache: Project[] = [];

export function useProjects() {
  return useQuery({ queryKey: ["projects"], queryFn: () => Promise.resolve(projectsCache) });
}

export function useAddProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (project: Project) => { projectsCache = [...projectsCache, project]; return project; },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["projects"] }); },
  });
}
