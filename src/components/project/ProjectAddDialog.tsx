import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { useRegisterProject } from "../../hooks/useProjects";

interface ProjectAddDialogProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function ProjectAddDialog({ onClose, onSuccess }: ProjectAddDialogProps) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const registerProject = useRegisterProject();

  const handleBrowse = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (selected) {
      setPath(selected as string);
      if (!name) {
        const parts = (selected as string).split("/");
        setName(parts[parts.length - 1] || "");
      }
    }
  };

  const handleAdd = async () => {
    if (!name || !path) return;
    setError(null);
    try {
      await registerProject.mutateAsync({
        name,
        path,
        description: description.trim() || undefined,
      });
      onSuccess();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Failed to add project";
      setError(msg);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Add Project</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">Project Name</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)}
          placeholder="my-project" className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4" />

        <label className="block text-sm font-medium text-gray-700 mb-1">Project Path</label>
        <div className="flex gap-2 mb-4">
          <input type="text" value={path} onChange={(e) => setPath(e.target.value)}
            placeholder="/Users/you/workspace/my-project"
            className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm" />
          <button onClick={handleBrowse} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Browse</button>
        </div>

        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional project description"
          rows={2}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4 resize-none" />

        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Cancel</button>
          <button onClick={handleAdd} disabled={registerProject.isPending || !name || !path}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {registerProject.isPending ? "Adding..." : "Add Project"}
          </button>
        </div>
      </div>
    </div>
  );
}
