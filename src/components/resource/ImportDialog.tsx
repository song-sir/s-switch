import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  defaultCategory?: Category;
}

export function ImportDialog({ onClose, onSuccess, defaultCategory }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>(defaultCategory || "skill");
  const [sourcePaths, setSourcePaths] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleBrowse = async (directory: boolean) => {
    const selected = await open({ directory, multiple: true });
    if (selected) {
      const paths = Array.isArray(selected) ? selected : [selected];
      setSourcePaths((prev) => [...prev, ...paths.filter((p) => !prev.includes(p))]);
    }
  };

  const removePath = (path: string) => {
    setSourcePaths((prev) => prev.filter((p) => p !== path));
  };

  const handleImport = async () => {
    if (sourcePaths.length === 0) return;
    setLoading(true);
    setError(null);
    const errors: string[] = [];
    let successCount = 0;
    for (const path of sourcePaths) {
      try {
        await api.importFromLocal(path, category);
        successCount++;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
        const name = path.split("/").pop() || path;
        errors.push(`${name}: ${msg}`);
      }
    }
    if (errors.length > 0) {
      setError(errors.join("\n"));
      // Partial success — still refresh but keep dialog open to show errors
      if (successCount > 0) {
        onSuccess();
      }
    } else {
      onSuccess();
    }
    setLoading(false);
  };

  const browseLabel = (directory: boolean) =>
    directory ? "Browse Directories" : "Browse Files";

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Import Resource</h3>

        {/* Category selector — only show on ALL page */}
        {!defaultCategory && (
          <>
            <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as Category);
                setSourcePaths([]);
                setError(null);
              }}
              className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm"
            >
              <option value="skill">Skill (directory)</option>
              <option value="agent">Agent (file)</option>
              <option value="rule">Rule (file or directory)</option>
              <option value="command">Command (file)</option>
            </select>
          </>
        )}

        {/* Browse buttons */}
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Select {category === "skill" ? "directories" : category === "rule" ? "files or directories" : "files"}
        </label>
        <div className="flex gap-2 mb-3">
          {category === "rule" ? (
            <>
              <button
                onClick={() => handleBrowse(false)}
                className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
              >
                {browseLabel(false)}
              </button>
              <button
                onClick={() => handleBrowse(true)}
                className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
              >
                {browseLabel(true)}
              </button>
            </>
          ) : (
            <button
              onClick={() => handleBrowse(category === "skill")}
              className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
            >
              {browseLabel(category === "skill")}
            </button>
          )}
        </div>

        {/* Selected paths */}
        {sourcePaths.length > 0 && (
          <div className="mb-4 max-h-40 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
            {sourcePaths.map((p) => (
              <div key={p} className="flex items-center justify-between px-3 py-2 text-sm group hover:bg-gray-50">
                <span className="truncate flex-1 text-gray-700" title={p}>
                  {p.split("/").pop()}
                </span>
                <button
                  onClick={() => removePath(p)}
                  className="ml-2 text-gray-400 hover:text-red-500 shrink-0"
                  title="Remove"
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        )}

        {sourcePaths.length === 0 && (
          <p className="mb-4 text-sm text-gray-400">No files selected</p>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700 whitespace-pre-line">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={handleImport}
            disabled={loading || sourcePaths.length === 0}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {loading
              ? "Importing..."
              : `Import ${sourcePaths.length > 0 ? `(${sourcePaths.length})` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}
