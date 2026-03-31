import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function ImportDialog({ onClose, onSuccess }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>("skill");
  const [sourcePath, setSourcePath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleBrowse = async () => {
    const selected = await open({
      directory: category === "skill" || category === "rule",
      multiple: false,
    });
    if (selected) {
      setSourcePath(selected as string);
    }
  };

  const handleImport = async () => {
    if (!sourcePath) return;
    setLoading(true);
    setError(null);
    try {
      await api.importFromLocal(sourcePath, category);
      onSuccess();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Import Resource</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
        <select value={category} onChange={(e) => setCategory(e.target.value as Category)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm">
          <option value="skill">Skill (directory)</option>
          <option value="agent">Agent (file)</option>
          <option value="rule">Rule (directory)</option>
          <option value="command">Command (file)</option>
        </select>

        <label className="block text-sm font-medium text-gray-700 mb-1">Source Path</label>
        <div className="flex gap-2 mb-4">
          <input type="text" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)}
            placeholder="/path/to/resource" className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm" />
          <button onClick={handleBrowse} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Browse</button>
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Cancel</button>
          <button onClick={handleImport} disabled={loading || !sourcePath}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {loading ? "Importing..." : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
