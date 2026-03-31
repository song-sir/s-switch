import { useState, useEffect } from "react";
import { api } from "../lib/tauri";
import type { AppConfig } from "../lib/types";
import { Header } from "../components/layout/Header";

export function SettingsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [repoPath, setRepoPath] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.getSettings().then((c) => { setConfig(c); setRepoPath(c.repo_path); });
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      await api.updateSettings({ ...config, repo_path: repoPath });
      setMessage("Settings saved!");
      setTimeout(() => setMessage(null), 3000);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Save failed";
      setMessage("Error: " + msg);
    } finally { setSaving(false); }
  };

  if (!config) return <div>Loading...</div>;

  return (
    <div>
      <Header title="Settings" />
      <div className="max-w-lg">
        <label className="block text-sm font-medium text-gray-700 mb-1">Resource Repository Path</label>
        <input type="text" value={repoPath} onChange={(e) => setRepoPath(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4" />

        <h3 className="text-sm font-semibold text-gray-700 mb-2">Platforms</h3>
        <div className="space-y-2 mb-6">
          {Object.entries(config.platforms).map(([id, p]) => (
            <div key={id} className="border border-gray-200 rounded-md p-3">
              <div className="font-medium text-sm">{p.name}</div>
              <div className="text-xs text-gray-500">User config: {p.user_config_dir}</div>
              <div className="text-xs text-gray-500">Categories: {Object.keys(p.mappings).join(", ")}</div>
            </div>
          ))}
        </div>

        <button onClick={handleSave} disabled={saving}
          className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
          {saving ? "Saving..." : "Save"}
        </button>
        {message && <p className="mt-2 text-sm text-green-600">{message}</p>}
      </div>
    </div>
  );
}
