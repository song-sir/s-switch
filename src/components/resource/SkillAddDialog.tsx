import { useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../stores/appStore";
import type { SkillEntry } from "../../lib/types";

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

type Phase = "idle" | "fetching" | "selecting" | "downloading";

export function SkillAddDialog({ onClose, onSuccess }: Props) {
  const [source, setSource] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [existingSkills, setExistingSkills] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showToast = useAppStore((s) => s.showToast);

  const handleFetch = async () => {
    if (!source.trim()) return;
    setPhase("fetching");
    setError(null);

    try {
      const entries = await api.fetchRepoSkills(source.trim());
      const names = entries.map((e) => e.name);
      const existing = await api.checkSkillsExist(names);
      setExistingSkills(new Set(existing));
      const preSelected = new Set(entries.filter((e) => e.pre_selected).map((e) => e.name));
      setSelected(preSelected);
      setSkills(entries);
      setPhase("selecting");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      setError(msg);
      setPhase("idle");
    }
  };

  const toggleSkill = (name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleDownload = async () => {
    if (selected.size === 0) return;
    setPhase("downloading");
    setError(null);

    const unlisten = await listen<{ current: number; total: number; name: string }>(
      "skill-download-progress",
      (event) => setProgress(event.payload),
    );

    try {
      const results = await api.downloadSkills(source.trim(), Array.from(selected));
      unlisten();

      const failed = results.filter((r) => !r.success);
      const succeeded = results.filter((r) => r.success);

      if (failed.length > 0 && succeeded.length > 0) {
        showToast(
          `Added ${succeeded.length} skill(s). Failed: ${failed.map((f) => `${f.name} (${f.error})`).join(", ")}`,
          "error",
        );
      } else if (failed.length > 0) {
        showToast(`Download failed: ${failed.map((f) => `${f.name} (${f.error})`).join(", ")}`, "error");
      } else {
        showToast(`Added ${succeeded.length} skill(s) successfully`, "success");
      }

      onSuccess();
    } catch (e: unknown) {
      unlisten();
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Download failed: ${msg}`, "error");
      setPhase("selecting");
    }
  };

  const isDisabled = phase === "fetching" || phase === "downloading";

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4">Add from skills.sh</h2>

        <div className="mb-3">
          <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="owner/repo or skills.sh URL"
              disabled={isDisabled}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              onKeyDown={(e) => e.key === "Enter" && phase === "idle" && handleFetch()}
            />
          </div>
          <p className="mt-1 text-xs text-gray-400">
            e.g. vercel-labs/skills or https://skills.sh/vercel-labs/skills/find-skills
          </p>
        </div>

        {error && (
          <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">
            {error}
          </div>
        )}

        {phase === "selecting" && skills.length > 0 && (
          <div className="mb-3">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Found {skills.length} skill(s)
            </label>
            <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
              {skills.map((skill) => (
                <label
                  key={skill.name}
                  className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(skill.name)}
                    onChange={() => toggleSkill(skill.name)}
                    className="mt-0.5 rounded border-gray-300"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-900">{skill.name}</span>
                      {existingSkills.has(skill.name) && (
                        <span className="text-xs px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded">
                          already exists
                        </span>
                      )}
                    </div>
                    {skill.description && (
                      <p className="text-xs text-gray-500 truncate">{skill.description}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {phase === "downloading" && progress && (
          <div className="mb-3">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Downloading {progress.name}...</span>
              <span>{progress.current}/{progress.total}</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${Math.min((progress.current / Math.max(progress.total, 1)) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={onClose}
            disabled={isDisabled}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>

          {phase === "idle" || phase === "fetching" ? (
            <button
              onClick={handleFetch}
              disabled={!source.trim() || phase === "fetching"}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {phase === "fetching" ? "Fetching..." : "Fetch Skills"}
            </button>
          ) : phase === "selecting" ? (
            <button
              onClick={handleDownload}
              disabled={selected.size === 0}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              Add {selected.size} Skill{selected.size !== 1 ? "s" : ""}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
