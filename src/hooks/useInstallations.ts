import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../lib/tauri";

export function usePlatforms() {
  return useQuery({ queryKey: ["platforms"], queryFn: api.listPlatforms });
}

export function useInstallResource() {
  return useMutation({ mutationFn: api.installResource });
}

export function useUninstallResource() {
  return useMutation({ mutationFn: (symlinkPath: string) => api.uninstallResource(symlinkPath) });
}
