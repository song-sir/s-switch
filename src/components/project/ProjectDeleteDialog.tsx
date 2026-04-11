import { useState } from "react";
import { useGetProjectInstallations } from "../../hooks/useProjects";
import type { Project } from "../../lib/types";

interface Props {
  project: Project;
  onClose: () => void;
  onConfirm: () => void;
}

export function ProjectDeleteDialog({ project, onClose, onConfirm }: Props) {
  const { data: installations = [], isLoading } = useGetProjectInstallations(project.path, project.id);
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">Remove Project</h2>
        <p className="text-sm text-gray-700 mb-3">
          Are you sure you want to remove <strong>{project.name}</strong> from S-Switch?
          The project files on disk will not be deleted.
        </p>
        {isLoading ? (
          <p className="text-sm text-gray-400">Checking installations...</p>
        ) : installations.length > 0 ? (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-md">
            <p className="text-sm font-medium text-amber-800 mb-1">
              {installations.length} installed symlink{installations.length > 1 ? "s" : ""} will be automatically removed:
            </p>
            <ul className="text-xs text-amber-700 space-y-0.5 list-disc pl-4 max-h-40 overflow-auto">
              {installations.map((inst, i) => (
                <li key={i}>{inst.resource_name} &rarr; {inst.platform} ({inst.scope})</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-gray-500 mb-3">No installed symlinks found for this project.</p>
        )}
        <div className="flex items-center gap-2 mb-4">
          <input type="checkbox" id="confirm-delete-project" checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300" />
          <label htmlFor="confirm-delete-project" className="text-sm text-gray-700">
            I understand this will remove the project and uninstall all symlinks
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50">
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
