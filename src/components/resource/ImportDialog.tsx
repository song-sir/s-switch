import { useState, useCallback } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import { ResourceOverwriteDialog } from "./ResourceOverwriteDialog";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  defaultCategory?: Category;
}

interface PendingConflict {
  sourcePath: string;
  name: string;
}

export function ImportDialog({ onClose, onSuccess, defaultCategory }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>(defaultCategory || "skill");
  const [sourcePaths, setSourcePaths] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Overwrite flow state
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const [, setPendingConflicts] = useState<PendingConflict[]>([]);
  const [stats, setStats] = useState({ imported: 0, overwritten: 0, skipped: 0 });
  const [done, setDone] = useState(false);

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

  const processNextConflict = useCallback(() => {
    setPendingConflicts((prev) => {
      const [next, ...rest] = prev;
      if (next) {
        setConflict(next);
      } else {
        setDone(true);
      }
      return rest;
    });
  }, []);

  const handleSkip = useCallback(() => {
    setStats((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    setConflict(null);
    processNextConflict();
  }, [processNextConflict]);

  const handleOverwrite = useCallback(async () => {
    if (!conflict) return;
    try {
      await api.importFromLocal(conflict.sourcePath, category, true);
      setStats((prev) => ({ ...prev, overwritten: prev.overwritten + 1 }));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
      setError(`Overwrite failed for ${conflict.name}: ${msg}`);
      setStats((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    }
    setConflict(null);
    processNextConflict();
  }, [conflict, category, processNextConflict]);

  const handleImport = async () => {
    if (sourcePaths.length === 0) return;
    setLoading(true);
    setError(null);
    setStats({ imported: 0, overwritten: 0, skipped: 0 });
    setDone(false);

    // Phase 1: Check for conflicts
    const newItems: string[] = [];
    const conflicts: PendingConflict[] = [];
    for (const path of sourcePaths) {
      const name = path.split("/").pop() || path;
      const exists = await api.checkResourceExists(category, name);
      if (exists) {
        conflicts.push({ sourcePath: path, name });
      } else {
        newItems.push(path);
      }
    }

    // Phase 2: Import non-conflicting items immediately
    const errors: string[] = [];
    let imported = 0;
    for (const path of newItems) {
      try {
        await api.importFromLocal(path, category);
        imported++;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
        const name = path.split("/").pop() || path;
        errors.push(`${name}: ${msg}`);
      }
    }

    setStats((prev) => ({ ...prev, imported }));
    setLoading(false);

    if (errors.length > 0) {
      setError(errors.join("\n"));
    }

    // Phase 3: Handle conflicts one by one
    if (conflicts.length > 0) {
      const [first, ...rest] = conflicts;
      setConflict(first);
      setPendingConflicts(rest);
    } else {
      if (imported > 0) onSuccess();
    }
  };

  // Summary screen when all conflicts resolved
  const hasActivity = stats.imported > 0 || stats.overwritten > 0 || stats.skipped > 0;
  if (done && hasActivity) {
    const parts: string[] = [];
    if (stats.imported > 0) parts.push(`${stats.imported} imported`);
    if (stats.overwritten > 0) parts.push(`${stats.overwritten} overwritten`);
    if (stats.skipped > 0) parts.push(`${stats.skipped} skipped`);
    return (
      <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md text-center">
          <h2 className="text-lg font-semibold text-green-600 mb-2">Import Complete</h2>
          <p className="text-sm text-gray-700 mb-4">{parts.join(", ")}</p>
          <button
            onClick={() => { onSuccess(); }}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  const browseLabel = (directory: boolean) =>
    directory ? "Browse Directories" : "Browse Files";

  const isConflictPhase = conflict !== null;

  return (
    <>
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
          <h3 className="text-lg font-semibold mb-4">Import Resource</h3>

          {!defaultCategory && !isConflictPhase && (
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

          {!isConflictPhase && (
            <>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Select {category === "skill" ? "directories" : category === "rule" ? "files or directories" : "files"}
              </label>
              <div className="flex gap-2 mb-3">
                {category === "rule" ? (
                  <>
                    <button onClick={() => handleBrowse(false)} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                      {browseLabel(false)}
                    </button>
                    <button onClick={() => handleBrowse(true)} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                      {browseLabel(true)}
                    </button>
                  </>
                ) : (
                  <button onClick={() => handleBrowse(category === "skill")} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                    {browseLabel(category === "skill")}
                  </button>
                )}
              </div>

              {sourcePaths.length > 0 && (
                <div className="mb-4 max-h-40 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
                  {sourcePaths.map((p) => (
                    <div key={p} className="flex items-center justify-between px-3 py-2 text-sm group hover:bg-gray-50">
                      <span className="truncate flex-1 text-gray-700" title={p}>
                        {p.split("/").pop()}
                      </span>
                      <button onClick={() => removePath(p)} className="ml-2 text-gray-400 hover:text-red-500 shrink-0" title="Remove">
                        &times;
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sourcePaths.length === 0 && (
                <p className="mb-4 text-sm text-gray-400">No files selected</p>
              )}
            </>
          )}

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700 whitespace-pre-line">
              {error}
            </div>
          )}

          {!isConflictPhase && (
            <div className="flex justify-end gap-2">
              <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={loading || sourcePaths.length === 0}
                className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? "Importing..." : `Import ${sourcePaths.length > 0 ? `(${sourcePaths.length})` : ""}`}
              </button>
            </div>
          )}
        </div>
      </div>

      {conflict && (
        <ResourceOverwriteDialog
          resourceName={conflict.name}
          sourcePath={conflict.sourcePath}
          onSkip={handleSkip}
          onOverwrite={handleOverwrite}
        />
      )}
    </>
  );
}
