import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import type { Category, ProjectRef } from "../lib/types";

export function useResources(category: Category | "all") {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["resources", category],
    queryFn: async () => {
      if (category === "all") return api.refreshAll();
      return api.scanCategory(category);
    },
  });

  const refresh = async () => {
    if (category === "all") {
      await queryClient.invalidateQueries({ queryKey: ["resources"] });
    } else {
      const data = await api.refreshCategory(category);
      queryClient.setQueryData(["resources", category], data);
    }
  };

  return { ...query, refresh };
}

export function useDeleteResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { relPath: string; category: string; name: string; projectPaths: ProjectRef[] }) => {
      await api.deleteResource(params.relPath, params.category, params.name, params.projectPaths);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
    },
  });
}
