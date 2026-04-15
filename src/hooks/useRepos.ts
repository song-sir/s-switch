import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri";

export function useRepos() {
  return useQuery({
    queryKey: ["repos"],
    queryFn: () => api.listRepos(),
  });
}

export function useGetRepo(repoId: string) {
  return useQuery({
    queryKey: ["repo", repoId],
    queryFn: () => api.getRepo(repoId),
    enabled: !!repoId,
  });
}

export function useCloneRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ url, name }: { url: string; name?: string }) =>
      api.cloneRepo(url, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}

export function useRegisterLocalRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => api.registerLocalRepo(path),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}

export function usePullRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, force }: { repoId: string; force: boolean }) =>
      api.pullRepo(repoId, force),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["repo"] });
    },
  });
}

export function useSwitchBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, branch }: { repoId: string; branch: string }) =>
      api.switchBranch(repoId, branch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["repo"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
    },
  });
}

export function useDeleteRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (repoId: string) => api.deleteRepo(repoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
    },
  });
}

export function useGetRepoBranches(repoId: string) {
  return useQuery({
    queryKey: ["repo-branches", repoId],
    queryFn: () => api.getRepoBranches(repoId),
    enabled: !!repoId,
  });
}

export function useGetRepoInstallations(repoId: string) {
  return useQuery({
    queryKey: ["repo-installations", repoId],
    queryFn: () => api.getRepoInstallations(repoId),
    enabled: !!repoId,
  });
}
