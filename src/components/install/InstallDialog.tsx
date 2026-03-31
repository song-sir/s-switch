import { useState } from "react";
import type { Resource } from "../../lib/types";
import { usePlatforms, useInstallResource } from "../../hooks/useInstallations";

interface InstallDialogProps {
  resource: Resource;
  onClose: () => void;
  onSuccess: () => void;
}

export function InstallDialog({ resource, onClose, onSuccess }: InstallDialogProps) {
  const { data: platforms = [] } = usePlatforms();
  const installMutation = useInstallResource();
  const [platformId, setPlatformId] = useState("claude_code");
  const [scope, setScope] = useState<"user" | "project">("user");
  const [projectPath, setProjectPath] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleInstall = async () => {
    setError(null);
    try {
      await installMutation.mutateAsync({
        resourceName: resource.name,
        resourceRelPath: resource.rel_path,
        resourceIsDir: resource.is_dir,
        category: resource.category,
        platformId,
        scope,
        projectPath: scope === "project" ? projectPath : undefined,
      });
      onSuccess();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Install failed";
      setError(msg);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Install: {resource.name}</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">Platform</label>
        <select value={platformId} onChange={(e) => setPlatformId(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm">
          {platforms.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.detected}>
              {p.name} {!p.detected && "(not detected)"}
            </option>
          ))}
        </select>

        <label className="block text-sm font-medium text-gray-700 mb-1">Scope</label>
        <div className="flex gap-4 mb-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="scope" value="user" checked={scope === "user"} onChange={() => setScope("user")} />
            User Level (all projects)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="scope" value="project" checked={scope === "project"} onChange={() => setScope("project")} />
            Project Level
          </label>
        </div>

        {scope === "project" && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">Project Path</label>
            <input type="text" value={projectPath} onChange={(e) => setProjectPath(e.target.value)}
              placeholder="/Users/you/workspace/my-project"
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm" />
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">{error}</div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Cancel</button>
          <button onClick={handleInstall} disabled={installMutation.isPending || (scope === "project" && !projectPath)}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {installMutation.isPending ? "Installing..." : "Install"}
          </button>
        </div>
      </div>
    </div>
  );
}
