import { useState, useEffect } from "react";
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
  const cloneMutation = useCloneRepo();
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (url) setName(extractName(url));
  }, [url]);

  const handleClone = async () => {
    if (!url.trim()) return;
    try {
      const repo = await cloneMutation.mutateAsync({ url: url.trim(), name: name.trim() || undefined });
      showToast(`Repository '${repo.name}' cloned successfully`, "success");
      onSuccess(repo);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Clone failed: ${msg}`, "error");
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
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Auto-extracted from URL"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === "Enter" && handleClone()}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={handleClone} disabled={!url.trim() || cloneMutation.isPending}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {cloneMutation.isPending ? "Cloning..." : "Clone"}
          </button>
        </div>
      </div>
    </div>
  );
}
