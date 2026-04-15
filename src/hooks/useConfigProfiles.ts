import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";


export function useInitConfigProfiles(platformId: string) {
  return useQuery({
    queryKey: ["config-meta", platformId],
    queryFn: () => api.initConfigProfiles(platformId),
    enabled: !!platformId,
  });
}

export function useConfigProfiles(platformId: string, enabled = true) {
  return useQuery({
    queryKey: ["config-profiles", platformId],
    queryFn: () => api.listConfigProfiles(platformId),
    enabled: enabled && !!platformId,
  });
}

export function useConfigProfile(platformId: string, profileName: string, enabled = true) {
  return useQuery({
    queryKey: ["config-profile", platformId, profileName],
    queryFn: () => api.getConfigProfile(platformId, profileName),
    enabled: enabled && !!platformId && !!profileName,
  });
}

export function useSaveConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ profileName, content }: { profileName: string; content: string }) =>
      api.saveConfigProfile(platformId, profileName, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platformId] });
      api.rebuildTrayMenu().catch(() => {});
    },
  });
}

export function useDeleteConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileName: string) =>
      api.deleteConfigProfile(platformId, profileName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
      api.rebuildTrayMenu().catch(() => {});
    },
  });
}

export function useApplyConfigProfile(platformId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileName: string) =>
      api.applyConfigProfile(platformId, profileName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platformId] });
      queryClient.invalidateQueries({ queryKey: ["config-meta", platformId] });
      api.rebuildTrayMenu().catch(() => {});
    },
  });
}
