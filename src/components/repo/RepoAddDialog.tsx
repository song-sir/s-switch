import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useAppStore } from "../../stores/appStore";
import { useCloneRepo, useRegisterLocalRepo } from "../../hooks/useRepos";
import type { Repo } from "../../lib/types";

function isLocalPath(input: string): boolean {
  const trimmed = input.trim();
  return trimmed.startsWith("~/") || trimmed.startsWith("/") || trimmed.startsWith("./");
}

function extractName(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  const parts = trimmed.split("/");
  const last = parts[parts.length - 1] || "";
  return last.replace(/\.git$/, "");
}

interface Props {
  onClose: () => void;
  onSuccess: (repo: Repo) => void;
}

export function RepoAddDialog({ onClose, onSuccess }: Props) {
  const [input, setInput] = useState("");
  const [name, setName] = useState("");
  const [cloneProgress, setCloneProgress] = useState<{ received: number; total: number } | null>(null);
  const cloneMutation = useCloneRepo();
  const registerMutation = useRegisterLocalRepo();
  const isPending = cloneMutation.isPending || registerMutation.isPending;
  const showToast = useAppStore((s) => s.showToast);

  const isLocal = isLocalPath(input);

  useEffect(() => {
    if (input) setName(extractName(input));
  }, [input]);

  const handleBrowse = async () => {
    try {
      const selected = await open({ directory: true, multiple: false });
      if (selected) {
        setInput(selected as string);
      }
    } catch {
      // User cancelled
    }
  };

  const handleSubmit = async () => {
    if (!input.trim()) return;

    if (isLocal) {
      try {
        const repo = await registerMutation.mutateAsync(input.trim());
        showToast(`Local repository '${repo.name}' registered`, "success");
        onSuccess(repo);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
        showToast(`Register failed: ${msg}`, "error");
      }
    } else {
      setCloneProgress({ received: 0, total: 1 });
      const unlisten = await listen<{ received_bytes: number; total_bytes: number }>("clone-progress", (event) => {
        setCloneProgress({ received: event.payload.received_bytes, total: Math.max(event.payload.total_bytes, 1) });
      });
      try {
        const repo = await cloneMutation.mutateAsync({ url: input.trim(), name: name.trim() || undefined });
        showToast(`Repository '${repo.name}' cloned successfully`, "success");
        setCloneProgress(null);
        unlisten();
        onSuccess(repo);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
        showToast(`Clone failed: ${msg}`, "error");
        setCloneProgress(null);
        unlisten();
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Add Repository</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Git URL or Local Path *</label>
            <div className="flex gap-2">
              <input
                type="text" value={input} onChange={(e) => setInput(e.target.value)}
                placeholder="https://github.com/user/repo or ~/projects/my-skills"
                disabled={isPending}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              />
              <button onClick={handleBrowse} disabled={isPending}
                className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap">
                Browse
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Auto-extracted from input"
              disabled={isPending}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            />
          </div>
          {input.trim() && (
            <p className="text-xs text-gray-400">
              {isLocal ? "Will register as local reference (no copy)" : "Will clone to local storage"}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} disabled={isPending}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={handleSubmit} disabled={!input.trim() || isPending}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {isPending ? (isLocal ? "Registering..." : "Cloning...") : (isLocal ? "Register" : "Clone")}
          </button>
        </div>
        {cloneProgress && (
          <div className="mt-3">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Cloning...</span>
              <span>{Math.round((cloneProgress.received / cloneProgress.total) * 100)}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${Math.min((cloneProgress.received / cloneProgress.total) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
