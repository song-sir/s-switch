import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useAppStore } from "../../stores/appStore";
import { useCloneRepo } from "../../hooks/useRepos";
import type { Repo } from "../../lib/types";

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
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [cloneProgress, setCloneProgress] = useState<{ received: number; total: number } | null>(null);
  const cloneMutation = useCloneRepo();
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (url) setName(extractName(url));
  }, [url]);

  const handleClone = async () => {
    if (!url.trim()) return;
    setCloneProgress({ received: 0, total: 1 });
    const unlisten = await listen<{ received_bytes: number; total_bytes: number }>("clone-progress", (event) => {
      setCloneProgress({ received: event.payload.received_bytes, total: Math.max(event.payload.total_bytes, 1) });
    });
    try {
      const repo = await cloneMutation.mutateAsync({ url: url.trim(), name: name.trim() || undefined });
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
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Clone Git Repository</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Git URL *</label>
            <input
              type="text" value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/user/repo"
              disabled={cloneMutation.isPending}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Auto-extracted from URL"
              disabled={cloneMutation.isPending}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} disabled={cloneMutation.isPending}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={handleClone} disabled={!url.trim() || cloneMutation.isPending}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {cloneMutation.isPending ? "Cloning..." : "Clone"}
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
