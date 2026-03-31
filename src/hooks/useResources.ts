import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import type { Category } from "../lib/types";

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
