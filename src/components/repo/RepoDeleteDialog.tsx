import { useGetRepoInstallations } from "../../hooks/useRepos";
import type { Repo } from "../../lib/types";
import { useState } from "react";

interface Props {
  repo: Repo;
  onClose: () => void;
  onConfirm: () => void;
}

export function RepoDeleteDialog({ repo, onClose, onConfirm }: Props) {
  const { data: installations = [], isLoading } = useGetRepoInstallations(repo.id);
  const [confirmed, setConfirmed] = useState(false);
  const isLocal = repo.repo_type === "local";

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">
          {isLocal ? "Remove Reference" : "Delete Repository"}
        </h2>
        <p className="text-sm text-gray-700 mb-3">
          {isLocal ? (
            <>Are you sure you want to remove the reference to <strong>{repo.name}</strong>? Installed symlinks will be removed, but the directory on disk will not be deleted.</>
          ) : (
            <>Are you sure you want to delete <strong>{repo.name}</strong>? This will remove the repository directory and all its files.</>
          )}
        </p>
        {isLoading ? (
          <p className="text-sm text-gray-400">Checking installations...</p>
        ) : installations.length > 0 ? (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-md">
            <p className="text-sm font-medium text-amber-800 mb-1">
              {installations.length} installed symlink{installations.length > 1 ? "s" : ""} will be automatically removed:
            </p>
            <ul className="text-xs text-amber-700 space-y-0.5 list-disc pl-4">
              {installations.map((inst, i) => (
                <li key={i}>{inst.resource_name} &rarr; {inst.platform} ({inst.scope})</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-gray-500 mb-3">No installed symlinks found for this repository.</p>
        )}
        <div className="flex items-center gap-2 mb-4">
          <input type="checkbox" id="confirm-delete" checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300" />
          <label htmlFor="confirm-delete" className="text-sm text-gray-700">
            {isLocal ? "I understand installed symlinks will be removed" : "I understand this cannot be undone"}
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50">
            {isLocal ? "Remove" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
